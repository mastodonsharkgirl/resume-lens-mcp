import type { ResumeDiagnostics } from './core/diagnostics.js';
import type { ModelAssistance, ModelReviewBatch } from './model-review.js';
export type Readiness = 'ready' | 'review_needed' | 'blocked';
export type EvidenceStatus = 'supported' | 'partial' | 'mentioned_only' | 'adjacent' | 'not_evidenced' | 'conflicts' | 'needs_review';
export interface Quote { start: number; end: number; text: string; page?: number; line?: number }
export interface Warning { code: string; message: string }
export interface ResumeDocument {
  id: string; name: string; kind: 'pdf' | 'docx' | 'text'; hash: string;
  text: string; spans: Quote[]; readiness: Readiness; warnings: Warning[];
  stats: { bytes: number; characters: number; pages?: number; paragraphs?: number };
  origin: 'original' | 'corrected'; originalHash?: string;
  fileInspection?: {
    kind: 'pdf' | 'docx';
    textLayer?: { status: 'all_pages' | 'partial' | 'none'; pages: { page: number; characters: number; textItems: number }[] };
    fonts?: {
      type3: { status: 'assessed' | 'partial' | 'unassessed'; fontCount: number; inspectedCount: number; type3Count: number };
      unicodeMapping: { status: 'unassessed'; reason: string };
    };
    layout: { status: 'assessed'; riskCodes: string[] };
    edgeContacts?: { status: 'assessed'; items: { page: number; edge: 'top' | 'bottom'; text: string }[]; total?: number; truncated?: boolean };
  };
}
export interface FilePolicy { allowedRoots: string[]; exportRoot: string }
export interface Requirement {
  id: string; text: string; source: Quote;
  importance: 'required' | 'preferred' | 'unclassified'; horizon: 'entry' | 'future';
  critical: boolean; kind: 'skill' | 'experience' | 'credential' | 'availability' | 'domain' | 'delivery' | 'general';
  terms: string[]; operator: 'all' | 'any'; children?: Requirement[];
  minYears?: number; scope?: string; requiresReview: boolean;
}
export interface RequirementModel {
  id: string; hash: string; jdText: string; jdHash: string;
  requirements: Requirement[]; excluded: { source: Quote; reason: string }[];
  warnings: Warning[]; reviewed: boolean;
}
export interface ReviewDecision {
  requirementId: string; status: EvidenceStatus; evidence: Quote[]; note: string;
}
export interface AnalyzeInput {
  document: ResumeDocument; model?: RequirementModel; asOf: string;
  experienceLevel?: 'early' | 'mid' | 'senior';
  textReviewed?: boolean; decisions?: ReviewDecision[]; modelReview?: ModelReviewBatch;
}
export interface RequirementResult {
  requirement: Requirement; status: EvidenceStatus; evidence: Quote[];
  explanation: string; origin: 'rule' | 'user_review' | 'host_model'; children?: RequirementResult[];
}
export interface Coverage { supported: number; total: number; percent: number | null; unresolved: number }
export interface WritingObservation { code: string; message: string; evidence: Quote[] }
export interface WritingReview {
  total: number; actionPercent: number | null; scopePercent: number | null; outcomePercent: number | null;
  observations: WritingObservation[];
}
export interface AtsCheck {
  id: string; category: 'parsing' | 'contact' | 'structure' | 'content'; label: string;
  weight: number; earned: number | null; status: 'pass' | 'improve' | 'unassessed';
  observation: string; fix: string;
}
export interface AtsAssessment {
  rubricVersion: string; label: string; score: number | null;
  status: 'scored' | 'blocked' | 'insufficient_text' | 'unsupported_language';
  reason: string | null; scope: 'text_only' | 'file_inspected';
  earnedPoints: number; assessedWeight: number; totalWeight: number;
  checks: AtsCheck[]; improvements: string[]; limitations: string[];
}
export interface JobMatchAssessment {
  rubricVersion: string; label: string; score: number | null;
  status: 'scored' | 'draft' | 'no_jd' | 'blocked' | 'needs_review';
  matchedWeight: number; totalWeight: number; reviewed: boolean;
  items: { requirementId: string; weight: number; matchFraction: number; matchedTerms: string[]; missingTerms: string[]; needsReview: boolean }[];
  limitations: string[];
}
export interface Analysis {
  schemaVersion: '1.0.0'; rubricVersion: string; id: string; asOf: string;
  document: ResumeDocument; model?: RequirementModel; textReviewed: boolean;
  state: 'blocked' | 'draft' | 'required_evidence_incomplete' | 'all_required_evidenced' | 'no_jd';
  readiness: Readiness; warnings: Warning[];
  coverage: { required: Coverage; preferred: Coverage; weightedPercent: number | null };
  results: RequirementResult[]; writing: WritingReview; ats: AtsAssessment; jobMatch: JobMatchAssessment; diagnostics: ResumeDiagnostics; limitations: string[]; assistance?: ModelAssistance;
}
export interface Comparison {
  comparable: boolean; reasons: string[]; beforeId: string; afterId: string;
  requiredDelta: number | null; preferredDelta: number | null;
  atsDelta?: number | null; jobMatchDelta?: number | null;
  changes: { requirementId: string; text: string; before: EvidenceStatus; after: EvidenceStatus }[];
}
