import type { AnalyzeInput, Analysis, Comparison, Coverage, Requirement, RequirementResult, ReviewDecision } from '../types.js';
import { ALIAS_VERSION, digest, sourceQuote, statements, validQuote } from './text.js';
import { createEvidenceContext, evaluateRequirement, unresolved } from './evidence.js';
import { reviewWriting } from './writing.js';
import { assessAts, assessJobMatch, ATS_RUBRIC, MATCH_RUBRIC } from './ats.js';
import { readinessStatements } from './readiness-text.js';
import { diagnoseResume, DIAGNOSTICS_VERSION } from './diagnostics.js';
import { evidenceStatements } from './evidence-language.js';
import { extractKeywords, type KeywordExtraction } from './diagnostics-keywords.js';
import { createPredicateParser, type PredicateParser } from './scoped-claim.js';
import { evaluateModelReview, modelAssistance, MODEL_REVIEW_LIMITATION, prepareEvidenceReview } from '../model-review.js';
export { prepareRequirements } from './requirements.js';

const RUBRIC_VERSION = '1.7.0';
const limitations = [
  'Deterministic English evidence review using literal terms and a finite alias dictionary. Unknown paraphrases require a corrected requirement model or review.',
  'This is not an employer ATS score, an assessment of ability, eligibility, or a hiring probability. Missing evidence does not prove missing experience.',
  'Exact quotes establish what the supplied text says, not whether claims are independently true. Negation and specialist scope may need human interpretation.',
  'Role/activity tenure uses qualifying dated statements only, merges overlaps, and freezes present roles at the stated as-of date. Month dates use first-of-month boundaries; year-only dates use conservative bounds.',
  'The engine does not infer tenure from undated bullets or infer availability, credentials, or specialist experience from names, locations, seniority, or keyword counts.',
  'Writing percentages indicate textual action, scope, and achieved-outcome patterns, not writing quality or recruitment outcomes. Plans, targets, and prototypes retain their stated scope.',
];
function coverage(results: RequirementResult[], blocked: boolean): Coverage {
  const supported = results.filter(r => r.status === 'supported').length;
  return { supported, total: results.length, percent: !blocked && results.length ? 100 * supported / results.length : null, unresolved: results.filter(unresolved).length };
}
function validate(input: AnalyzeInput): Map<string, ReviewDecision> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.asOf) || !Number.isFinite(Date.parse(`${input.asOf}T00:00:00Z`)) || new Date(`${input.asOf}T00:00:00Z`).toISOString().slice(0, 10) !== input.asOf) throw new Error('As-of must be a valid ISO calendar date (YYYY-MM-DD).');
  if (input.document.text.length > 200_000) throw new Error('Resume text exceeds the 200,000-character limit.');
  const ids = new Set<string>();
  let count = 0;
  const visit = (requirement: Requirement, depth: number) => {
    if (++count > 200 || depth > 5) throw new Error('Requirement model exceeds the size or nesting limit.');
    if (!requirement.id || ids.has(requirement.id)) throw new Error('Requirement IDs must be nonempty and unique across the proof tree.');
    ids.add(requirement.id);
    if (!validQuote(input.model!.jdText, requirement.source)) throw new Error('Requirement source quote is stale or has invalid offsets.');
    if (requirement.source.line !== undefined && requirement.source.line !== sourceQuote(input.model!.jdText, requirement.source.start, requirement.source.end).line) throw new Error('Requirement source line locator does not match the JD text.');
    if (requirement.source.page !== undefined) throw new Error('JD text sources do not have a verified page locator.');
    if (requirement.minYears !== undefined && (!Number.isFinite(requirement.minYears) || requirement.minYears < 0 || requirement.minYears > 100)) throw new Error('Minimum years must be a finite value between 0 and 100.');
    if (requirement.terms.some(t => !t.trim() || t.length > 500)) throw new Error('Requirement terms must be nonempty and at most 500 characters.');
    for (const child of requirement.children ?? []) visit(child, depth + 1);
  };
  if (input.model) {
    if (input.model.jdText.length > 50_000) throw new Error('JD text exceeds the 50,000-character limit.');
    for (const requirement of input.model.requirements) visit(requirement, 0);
  }
  const decisions = new Map<string, ReviewDecision>();
  for (const decision of input.decisions ?? []) {
    if (!ids.has(decision.requirementId) || decisions.has(decision.requirementId)) throw new Error('Review decisions must reference unique current requirement IDs.');
    if (!decision.note.trim()) throw new Error('Review decisions require a note explaining the mapping.');
    if (decision.evidence.some(quote => !validQuote(input.document.text, quote))) throw new Error('Review evidence contains an invalid or stale source quote/span.');
    for (const quote of decision.evidence) {
      const actual = sourceQuote(input.document.text, quote.start, quote.end, input.document);
      if (quote.line !== undefined && quote.line !== actual.line) throw new Error('Review quote line locator does not match its source offset.');
      if (quote.page !== undefined && quote.page !== actual.page) throw new Error('Review quote page locator is not verified by the source document.');
    }
    decisions.set(decision.requirementId, decision);
  }
  return decisions;
}
/** Optional private cache owned by one comparison call, never module state. */
export interface AnalysisReuse { keywords: Map<string, KeywordExtraction>; parse: PredicateParser }
export const createAnalysisReuse = (): AnalysisReuse => ({ keywords: new Map(), parse: createPredicateParser() });
export function analyzeResume(input: AnalyzeInput, reuse?: AnalysisReuse): Analysis {
  // Copy all frozen inputs: callers cannot mutate previously returned analyses through shared references.
  const frozen = structuredClone(input);
  if (frozen.modelReview && frozen.decisions?.length) throw new Error('Cannot mix both human decisions and model review in one analysis.');
  if (frozen.modelReview && !frozen.model) throw new Error('Model review requires a current requirement model.');
  const decisions = validate(frozen);
  const list = statements(frozen.document);
  const parse = reuse?.parse ?? createPredicateParser();
  const evidenceList = evidenceStatements(frozen.document, list, parse);
  const context = createEvidenceContext(evidenceList, frozen.model?.jdText ?? '', parse);
  const results = frozen.modelReview ? evaluateModelReview(prepareEvidenceReview(frozen.document, frozen.model!, frozen.asOf), frozen.modelReview)
    : frozen.model?.requirements.map(requirement => evaluateRequirement(requirement, evidenceList, frozen.model!.jdText, frozen.asOf, decisions, context)) ?? [];
  const blocked = frozen.document.readiness === 'blocked' || !frozen.document.text.trim();
  const active = results.filter(r => r.requirement.horizon === 'entry');
  const required = coverage(active.filter(r => r.requirement.importance === 'required'), blocked);
  const preferred = coverage(active.filter(r => r.requirement.importance === 'preferred'), blocked);
  const classificationUnknown = active.some(r => r.requirement.importance === 'unclassified');
  const extractionNeedsReview = !frozen.textReviewed || frozen.document.readiness !== 'ready';
  const interpretationNeedsReview = !!frozen.model && (!frozen.model.reviewed || !results.length || classificationUnknown || active.some(unresolved));
  const readiness = blocked ? 'blocked' : extractionNeedsReview ? 'review_needed' : 'ready';
  const state: Analysis['state'] = blocked ? 'blocked' : !frozen.model ? 'no_jd' : extractionNeedsReview || interpretationNeedsReview ? 'draft'
    : required.total === 0 || required.supported < required.total ? 'required_evidence_incomplete' : 'all_required_evidenced';
  const weightedPercent = !blocked && frozen.model?.reviewed && required.total > 0 && !classificationUnknown ? 100 * (2 * required.supported + preferred.supported) / (2 * required.total + preferred.total) : null;
  const warnings = [...frozen.document.warnings, ...(frozen.model?.warnings ?? []),
    ...(!frozen.textReviewed ? [{ code: 'TEXT_UNREVIEWED', message: 'Resume completeness and reading order have not been confirmed; results are provisional.' }] : []),
    ...(classificationUnknown ? [{ code: 'UNCLASSIFIED_REQUIREMENTS', message: 'Unclassified entry clauses remain excluded from confirmed denominators and need review.' }] : []),
    ...(!frozen.model ? [{ code: 'NO_JOB_DESCRIPTION', message: 'No JD supplied; role coverage is null.' }] : []),
    ...(frozen.model && !required.total ? [{ code: 'NO_REQUIRED_GROUPS', message: 'No confirmed entry required groups identified; required coverage is null.' }] : [])];
  const writing = reviewWriting(list, frozen.model?.jdText);
  const ats = assessAts(frozen.document, list, reviewWriting(readinessStatements(frozen.document, list), '', true));
  const jobMatch = assessJobMatch(frozen.model, context, blocked);
  const jd = frozen.model?.jdText;
  let keywordExtraction: KeywordExtraction | undefined;
  if (jd && reuse) {
    const cached = reuse.keywords.get(jd) ?? extractKeywords(jd);
    reuse.keywords.set(jd, cached); keywordExtraction = structuredClone(cached);
  }
  const diagnostics = diagnoseResume(frozen.document, { asOf: frozen.asOf, experienceLevel: frozen.experienceLevel, jdText: jd, claimUnits: context.units, keywordExtraction });
  const id = `analysis-${digest({ rubric: RUBRIC_VERSION, ats: ATS_RUBRIC, match: MATCH_RUBRIC, diagnostics: DIAGNOSTICS_VERSION, aliases: ALIAS_VERSION, ...frozen }).slice(0, 24)}`;
  return { schemaVersion: '1.0.0', rubricVersion: RUBRIC_VERSION, id, asOf: frozen.asOf, document: frozen.document,
    ...(frozen.model ? { model: frozen.model } : {}), textReviewed: frozen.textReviewed ?? false, state, readiness, warnings,
    coverage: { required, preferred, weightedPercent }, results, writing, ats, jobMatch, diagnostics,
    limitations: frozen.modelReview ? [MODEL_REVIEW_LIMITATION, ...limitations.slice(1)] : [...limitations],
    ...(frozen.modelReview ? { assistance: modelAssistance(frozen.modelReview) } : {}) };
}
export function compareAnalyses(before: Analysis, after: Analysis): Comparison {
  const reasons: string[] = [];
  if (before.rubricVersion !== after.rubricVersion || before.schemaVersion !== after.schemaVersion) reasons.push('Rubric or schema versions differ.');
  if (before.assistance?.workflowVersion !== after.assistance?.workflowVersion || before.assistance?.modelId !== after.assistance?.modelId) reasons.push('Evidence assistance mode, workflow or host model identity differs.');
  if (before.asOf !== after.asOf) reasons.push('As-of dates differ; present-role tenure is not comparable.');
  if (before.model?.jdHash !== after.model?.jdHash || before.model?.jdText !== after.model?.jdText) reasons.push('Job description revisions differ.');
  if (before.model?.hash !== after.model?.hash || digest(before.model?.requirements) !== digest(after.model?.requirements)) reasons.push('Requirement models or denominators differ.');
  if (before.readiness === 'blocked' || after.readiness === 'blocked') reasons.push('At least one analysis has blocked extraction.');
  const comparable = reasons.length === 0;
  const delta = (a: number | null, b: number | null) => comparable && a !== null && b !== null ? b - a : null;
  const previous = new Map(before.results.map(result => [result.requirement.id, result]));
  return { comparable, reasons, beforeId: before.id, afterId: after.id,
    atsDelta: before.ats.rubricVersion === after.ats.rubricVersion && before.ats.scope === after.ats.scope && before.ats.assessedWeight === after.ats.assessedWeight ? delta(before.ats.score, after.ats.score) : null,
    jobMatchDelta: before.jobMatch.rubricVersion === after.jobMatch.rubricVersion ? delta(before.jobMatch.score, after.jobMatch.score) : null,
    requiredDelta: delta(before.coverage.required.percent, after.coverage.required.percent), preferredDelta: delta(before.coverage.preferred.percent, after.coverage.preferred.percent),
    changes: comparable ? after.results.flatMap(result => { const old = previous.get(result.requirement.id); return old && old.status !== result.status ? [{ requirementId: result.requirement.id, text: result.requirement.text, before: old.status, after: result.status }] : []; }) : [] };
}
