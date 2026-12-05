import path from 'node:path';
import type { Analysis, Comparison, FilePolicy, Requirement, RequirementModel, ResumeDocument, ReviewDecision } from './types.js';
import { analyzeResume, compareAnalyses, prepareRequirements } from './core/index.js';
import { documentFromText, inspectDocument } from './io/parser.js';
import { readAllowedFile, writeExport } from './io/files.js';
import { renderHtml } from './report/index.js';
import { assertQuote, canonicalModel, checkDate, decisionSchema, hash, LensError, validateRequirements } from './validation.js';
import { summarizeDiagnostics } from './core/diagnostics.js';
import { convertResumeText } from './core/plain-text.js';
import { prepareEvidenceReview, modelReviewSchema, summarizeAssistance, type ModelReviewBatch } from './model-review.js';

type DocumentState = { document: ResumeDocument; reviewed: boolean; decisions: Map<string, ReviewDecision[]>; modelReviews: Map<string, ModelReviewBatch> };
export interface ReviewInput {
  documentId: string; requirementsId?: string; correctedText?: string;
  requirements?: unknown[]; confirmText?: boolean; confirmRequirements?: boolean; decisions?: ReviewDecision[];
  modelReview?: ModelReviewBatch; asOf?: string;
}
export class ResumeLensService {
  private documents = new Map<string, DocumentState>();
  private models = new Map<string, RequirementModel>();
  private analyses = new Map<string, Analysis>();
  constructor(readonly policy: FilePolicy) {}

  private state(id: string): DocumentState {
    const item = this.documents.get(id);
    if (!item) throw new LensError('NOT_FOUND', 'Document ID is not in this session. Inspect it again after a server restart.');
    return item;
  }
  private model(id: string): RequirementModel {
    const item = this.models.get(id);
    if (!item) throw new LensError('NOT_FOUND', 'Requirement ID is not in this session. Prepare the job description again.');
    return item;
  }
  getDocument(id: string): ResumeDocument { return structuredClone(this.state(id).document); }
  getModel(id: string): RequirementModel { return structuredClone(this.model(id)); }
  getAnalysis(id: string): Analysis {
    const item = this.analyses.get(id);
    if (!item) throw new LensError('NOT_FOUND', 'Analysis ID is not in this session. Run the analysis again.');
    return structuredClone(item);
  }
  async inspect(file: string): Promise<ResumeDocument> {
    if (this.documents.size >= 20) throw new LensError('SESSION_FULL', 'Session has 20 documents. Export reports and start a new session.');
    const document = await inspectDocument(file, this.policy);
    if (!this.documents.has(document.id)) this.documents.set(document.id, { document, reviewed: false, decisions: new Map(), modelReviews: new Map() });
    return structuredClone(document);
  }
  prepare(text: string): RequirementModel {
    if (!text.trim() || text.length > 50_000) throw new LensError('INVALID_JD', 'Supply 1–50,000 characters of job-description text.');
    const model = canonicalModel(prepareRequirements(text));
    if (!this.models.has(model.id) && this.models.size >= 20) throw new LensError('SESSION_FULL', 'Session has 20 job models. Start a new session.');
    if (!this.models.has(model.id)) this.models.set(model.id, model);
    return this.getModel(model.id);
  }
  async prepareFile(file: string): Promise<RequirementModel> {
    if (path.extname(file).toLowerCase() !== '.txt') throw new LensError('INVALID_JD', 'Job-description files must be UTF-8 TXT; alternatively supply text directly.');
    const data = await readAllowedFile(file, this.policy);
    return this.prepare(new TextDecoder('utf-8', { fatal: true }).decode(data));
  }
  prepareEvidence(input: { documentId: string; requirementsId: string; asOf: string }) {
    return prepareEvidenceReview(this.state(input.documentId).document, this.model(input.requirementsId), checkDate(input.asOf));
  }
  review(input: ReviewInput): { documentId: string; requirementsId?: string; textReviewed: boolean; requirementsReviewed: boolean; decisions: number } {
    const old = this.state(input.documentId);
    let document = structuredClone(old.document);
    let model = input.requirementsId ? structuredClone(this.model(input.requirementsId)) : undefined;
    let decisions = new Map(old.decisions);
    let modelReviews = new Map(old.modelReviews);
    let reviewed = old.reviewed;
    if (input.correctedText !== undefined) {
      if (!input.correctedText.trim() || input.correctedText.length > 200_000) throw new LensError('INVALID_TEXT', 'Corrected text must contain 1–200,000 characters.');
      document = { ...documentFromText(input.correctedText, document.name), origin: 'corrected', originalHash: document.originalHash ?? document.hash };
      document.id = `corrected-${hash(document.text).slice(0, 20)}`;
      document.warnings.push({ code: 'CORRECTED_TEXT', message: 'Citations refer to the corrected copy; original PDF page locations do not apply.' });
      decisions = new Map(); modelReviews = new Map(); reviewed = false;
    }
    if (input.requirements !== undefined) {
      if (!model) throw new LensError('INVALID_REQUIREMENTS', 'A requirement model is needed before editing requirements.');
      const requirements: Requirement[] = validateRequirements(input.requirements, model.jdText);
      model = canonicalModel({ ...model, requirements, reviewed: false });
      decisions.delete(model.id);
      modelReviews.delete(model.id);
    }
    if (input.confirmText !== undefined) {
      if (input.confirmText && document.readiness === 'blocked') throw new LensError('EXTRACTION_BLOCKED', 'Correct the text or provide a readable file before confirming extraction.');
      reviewed = input.confirmText;
      document.readiness = reviewed ? 'ready' : 'review_needed';
    }
    if (input.confirmRequirements !== undefined) {
      if (!model) throw new LensError('INVALID_REQUIREMENTS', 'A requirement model is needed before confirming it.');
      model.reviewed = input.confirmRequirements;
    }
    if (model) {
      const unclassified = (items: Requirement[]): boolean => items.some(r => r.importance === 'unclassified' || unclassified(r.children ?? []));
      model.warnings = model.warnings.filter(w => !(w.code === 'DRAFT_REQUIREMENTS' && model.reviewed)
        && !(w.code === 'UNCLASSIFIED_JD' && !unclassified(model.requirements)));
      if (!model.reviewed && !model.warnings.some(w => w.code === 'DRAFT_REQUIREMENTS'))
        model.warnings.push({ code: 'DRAFT_REQUIREMENTS', message: 'Requirement interpretation has not been confirmed.' });
    }
    if (input.decisions !== undefined) {
      if (input.modelReview !== undefined) throw new LensError('INVALID_MODEL_REVIEW', 'Cannot mix both human decisions and a model review.');
      if (!model) throw new LensError('INVALID_EVIDENCE', 'A requirement model is needed before evidence review.');
      if (input.decisions.length > 200) throw new LensError('LIMIT_EXCEEDED', 'At most 200 evidence decisions are allowed.');
      const ids = new Set<string>();
      const collect = (items: Requirement[]) => { for (const r of items) { ids.add(r.id); if (r.children) collect(r.children); } };
      collect(model.requirements);
      const seen = new Set<string>();
      const parsed = input.decisions.map(item => {
        const check = decisionSchema.safeParse(item);
        if (!check.success || !ids.has(item.requirementId) || seen.has(item.requirementId)) throw new LensError('INVALID_EVIDENCE', 'Evidence decisions must have unique current requirement IDs and valid fields.');
        seen.add(item.requirementId);
        for (const q of check.data.evidence) assertQuote(q, document.text, document.spans);
        return check.data;
      });
      // Validate with the same engine before committing any state.
      analyzeResume({ document, model, textReviewed: reviewed, decisions: parsed, asOf: new Date().toISOString().slice(0, 10) });
      decisions.set(model.id, parsed);
      modelReviews.delete(model.id);
    }
    if (input.modelReview !== undefined) {
      if (!model || !input.asOf) throw new LensError('INVALID_MODEL_REVIEW', 'A current requirement model and fixed asOf date are required for model review.');
      const parsed = modelReviewSchema.safeParse(input.modelReview);
      if (!parsed.success) throw new LensError('INVALID_MODEL_REVIEW', 'Model review does not match the published schema.');
      analyzeResume({ document, model, textReviewed: reviewed, modelReview: parsed.data, asOf: checkDate(input.asOf) });
      modelReviews.set(model.id, parsed.data); decisions.delete(model.id);
    }
    if (!this.documents.has(document.id) && this.documents.size >= 20) throw new LensError('SESSION_FULL', 'Session document limit reached.');
    if (model && !this.models.has(model.id) && this.models.size >= 20) throw new LensError('SESSION_FULL', 'Session model limit reached.');
    this.documents.set(document.id, { document, reviewed, decisions, modelReviews });
    if (model) this.models.set(model.id, model);
    return { documentId: document.id, requirementsId: model?.id, textReviewed: reviewed,
      requirementsReviewed: model?.reviewed ?? false, decisions: model ? (modelReviews.get(model.id)?.assessments.length ?? decisions.get(model.id)?.length ?? 0) : 0 };
  }
  score(input: { documentId: string; requirementsId?: string; asOf: string; experienceLevel?: 'early' | 'mid' | 'senior' }): Analysis {
    const state = this.state(input.documentId);
    const model = input.requirementsId ? this.model(input.requirementsId) : undefined;
    const report = analyzeResume({ document: structuredClone(state.document), model: model ? structuredClone(model) : undefined,
      asOf: checkDate(input.asOf), experienceLevel: input.experienceLevel, textReviewed: state.reviewed, decisions: model ? structuredClone(state.decisions.get(model.id) ?? []) : [],
      ...(model && state.modelReviews.has(model.id) ? { modelReview: structuredClone(state.modelReviews.get(model.id)!) } : {}) });
    if (!this.analyses.has(report.id) && this.analyses.size >= 40) throw new LensError('SESSION_FULL', 'Session has 40 analyses. Export and start a new session.');
    this.analyses.set(report.id, structuredClone(report));
    return report;
  }
  compare(beforeId: string, afterId: string): Comparison { return compareAnalyses(this.getAnalysis(beforeId), this.getAnalysis(afterId)); }
  async readText(file: string, limit: number): Promise<string> {
    if (path.extname(file).toLowerCase() !== '.txt') throw new LensError('INVALID_TEXT', 'Supply a UTF-8 TXT file or text directly.');
    const data = await readAllowedFile(file, this.policy);
    let text: string;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(data); }
    catch { throw new LensError('INVALID_TEXT', 'The file must contain valid UTF-8 text.'); }
    if (!text.trim() || text.length > limit) throw new LensError('INVALID_TEXT', `Supply 1–${limit} characters of text.`);
    return text;
  }
  async exportText(documentId: string, mode: 'exact' | 'clean', filename?: string) {
    const document = this.getDocument(documentId);
    if (document.readiness === 'blocked') throw new LensError('EXTRACTION_BLOCKED', 'Resolve extraction before exporting usable resume text.');
    const converted = convertResumeText(document.text, mode);
    const name = filename ?? `${document.id}-${mode}.txt`;
    if (!name.endsWith('.txt')) throw new LensError('INVALID_EXPORT', 'Filename must end in .txt.');
    return { path: await writeExport(name, converted.text, this.policy), mode, sourceHash: document.hash,
      outputHash: hash(converted.text), characters: converted.text.length, changes: converted.changes, limitations: converted.limitations };
  }
  async export(id: string, format: 'json' | 'html', filename?: string): Promise<string> {
    const report = this.getAnalysis(id);
    const suffix = format === 'json' ? '.json' : '.html';
    const name = filename ?? `resume-lens-${report.id.replace(/[^a-zA-Z0-9-]/g, '').slice(0, 64)}${suffix}`;
    if (!name.endsWith(suffix)) throw new LensError('INVALID_EXPORT', `Filename must end in ${suffix}.`);
    return writeExport(name, format === 'json' ? JSON.stringify(report, null, 2) : renderHtml(report), this.policy);
  }
}

export function summarizeAnalysis(report: Analysis) {
  const counts: Record<string, number> = {};
  for (const r of report.results) counts[r.status] = (counts[r.status] ?? 0) + 1;
  return { analysisId: report.id, rubricVersion: report.rubricVersion, asOf: report.asOf, state: report.state,
    readiness: report.readiness, ats: report.ats, jobMatch: { ...report.jobMatch, items: [] }, diagnostics: summarizeDiagnostics(report.diagnostics), coverage: report.coverage, evidenceStatusCounts: counts,
    requiredGaps: report.results.filter(r => r.requirement.importance === 'required' && r.requirement.horizon === 'entry' && r.status !== 'supported')
      .map(r => ({ requirementId: r.requirement.id, status: r.status, critical: r.requirement.critical })),
    writing: { total: report.writing.total, actionPercent: report.writing.actionPercent, scopePercent: report.writing.scopePercent, outcomePercent: report.writing.outcomePercent },
    warningCodes: report.warnings.map(w => w.code), limitations: report.limitations, ...(report.assistance ? { assistance: summarizeAssistance(report.assistance) } : {}),
    privacy: 'Summary excludes resume text and quotations. Evidence detail sends excerpts to the harness; a cloud model may receive them. Full exports remain on disk.' };
}
