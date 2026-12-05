import { z } from 'zod';
import type { Requirement, RequirementResult } from '../types.js';
import { assistanceSchema, assistanceSummarySchema, MODEL_WORKFLOW_VERSION } from '../model-review.js';
import {
  resumeDiagnosticsSchema, resumeDiagnosticSummarySchema, keywordExtractionSchema,
  keywordScanSchema, keywordScanSummarySchema, coverLetterSchema, coverLetterSummarySchema,
} from './diagnostic-schemas.js';

const quote = z.object({ start: z.number().int(), end: z.number().int(), text: z.string(), page: z.number().int().optional(), line: z.number().int().optional() }).strict();
const warning = z.object({ code: z.string(), message: z.string() }).strict();
const status = z.enum(['supported', 'partial', 'mentioned_only', 'adjacent', 'not_evidenced', 'conflicts', 'needs_review']);
const requirementBase = z.object({
  id: z.string(), text: z.string(), source: quote, importance: z.enum(['required', 'preferred', 'unclassified']),
  horizon: z.enum(['entry', 'future']), critical: z.boolean(), kind: z.enum(['skill', 'experience', 'credential', 'availability', 'domain', 'delivery', 'general']),
  terms: z.array(z.string()), operator: z.enum(['all', 'any']),
  minYears: z.number().optional(), scope: z.string().optional(), requiresReview: z.boolean(),
}).strict();
// Match validateRequirements: root depth is zero, deepest accepted node is five.
// Reuse each depth's public schema so discovery can reference it compactly.
const requirementDepths = new Map<number, z.ZodType<Requirement>>();
function requirementAt(depth: number): z.ZodType<Requirement> {
  const cached = requirementDepths.get(depth);
  if (cached) return cached;
  const schema = requirementBase.extend({
    children: (depth === 5 ? z.array(z.never()).max(0) : z.array(requirementAt(depth + 1)).max(50)).optional(),
  });
  requirementDepths.set(depth, schema);
  return schema;
}
const requirement = requirementBase.extend({ children: z.array(requirementAt(1)).max(50).optional() });
const model = z.object({
  id: z.string(), hash: z.string(), jdText: z.string(), jdHash: z.string(), requirements: z.array(requirement),
  excluded: z.array(z.object({ source: quote, reason: z.string() }).strict()), warnings: z.array(warning), reviewed: z.boolean(),
}).strict();
const coverageCategory = z.object({ supported: z.number().int(), total: z.number().int(), percent: z.number().nullable(), unresolved: z.number().int() }).strict();
const coverage = z.object({ required: coverageCategory, preferred: coverageCategory, weightedPercent: z.number().nullable() }).strict();
const readiness = z.enum(['ready', 'review_needed', 'blocked']);
const state = z.enum(['blocked', 'draft', 'required_evidence_incomplete', 'all_required_evidenced', 'no_jd']);
const writingSummary = z.object({ total: z.number().int(), actionPercent: z.number().nullable(), scopePercent: z.number().nullable(), outcomePercent: z.number().nullable() }).strict();
const ats = z.object({
  rubricVersion: z.string(), label: z.string(), score: z.number().int().min(0).max(100).nullable(),
  status: z.enum(['scored', 'blocked', 'insufficient_text', 'unsupported_language']), reason: z.string().nullable(),
  scope: z.enum(['text_only', 'file_inspected']), earnedPoints: z.number(), assessedWeight: z.number(), totalWeight: z.number(),
  checks: z.array(z.object({ id: z.string(), category: z.enum(['parsing', 'contact', 'structure', 'content']), label: z.string(), weight: z.number(), earned: z.number().nullable(), status: z.enum(['pass', 'improve', 'unassessed']), observation: z.string(), fix: z.string() }).strict()),
  improvements: z.array(z.string()), limitations: z.array(z.string()),
}).strict();
const jobMatch = z.object({
  rubricVersion: z.string(), label: z.string(), score: z.number().int().min(0).max(100).nullable(), status: z.enum(['scored', 'draft', 'no_jd', 'blocked', 'needs_review']), matchedWeight: z.number(), totalWeight: z.number(), reviewed: z.boolean(),
  items: z.array(z.object({ requirementId: z.string(), weight: z.number(), matchFraction: z.number(), matchedTerms: z.array(z.string()), missingTerms: z.array(z.string()), needsReview: z.boolean() }).strict()), limitations: z.array(z.string()),
}).strict();
const diagnostics = resumeDiagnosticsSchema.describe('Versioned text and parse diagnostics, with exact evidence and optional independent keyword findings.');
const diagnosticSummary = resumeDiagnosticSummarySchema.describe('Counts and static check identifiers only; no resume excerpts or parsed candidate fields.');
const common = { rubricVersion: z.string(), asOf: z.string(), state, readiness, ats, jobMatch, coverage, limitations: z.array(z.string()), assistance: assistanceSchema.optional() };
const resultBase = z.object({
  requirement, status, evidence: z.array(quote), explanation: z.string(), origin: z.enum(['rule', 'user_review', 'host_model']),
}).strict();
const resultDepths = new Map<number, z.ZodType<RequirementResult>>();
function resultAt(depth: number): z.ZodType<RequirementResult> {
  const cached = resultDepths.get(depth);
  if (cached) return cached;
  const schema = resultBase.extend({
    requirement: requirementAt(depth),
    children: (depth === 5 ? z.array(z.never()).max(0) : z.array(resultAt(depth + 1)).max(50)).optional(),
  });
  resultDepths.set(depth, schema);
  return schema;
}
const result = resultBase.extend({ children: z.array(resultAt(1)).max(50).optional() });
const summary = z.object({
  ...common, assistance: assistanceSummarySchema.optional(), diagnostics: diagnosticSummary, analysisId: z.string(), evidenceStatusCounts: z.record(z.string(), z.number().int()),
  requiredGaps: z.array(z.object({ requirementId: z.string(), status, critical: z.boolean() }).strict()),
  writing: writingSummary, warningCodes: z.array(z.string()), privacy: z.string(),
}).strict();
const analysis = z.object({
  ...common, diagnostics, schemaVersion: z.literal('1.0.0'), id: z.string(),
  document: z.object({
    id: z.string(), name: z.string(), kind: z.literal('text'), hash: z.string(), text: z.string(), spans: z.array(quote), readiness,
    warnings: z.array(warning), stats: z.object({ bytes: z.number().int(), characters: z.number().int() }).strict(), origin: z.literal('original'),
  }).strict(),
  model: model.optional(), textReviewed: z.boolean(), warnings: z.array(warning),
  results: z.array(result),
  writing: writingSummary.extend({ observations: z.array(z.object({ code: z.string(), message: z.string(), evidence: z.array(quote) }).strict()) }),
  disclosure: z.string(),
}).strict();
const review = z.union([summary, analysis]);
const comparison = z.object({
  comparable: z.boolean(), reasons: z.array(z.string()), beforeId: z.string(), afterId: z.string(), requiredDelta: z.number().nullable(), preferredDelta: z.number().nullable(),
  atsDelta: z.number().nullable().optional(), jobMatchDelta: z.number().nullable().optional(),
  changes: z.array(z.object({ requirementId: z.string(), text: z.string(), before: status, after: status }).strict()),
}).strict();
const error = z.object({ code: z.string(), message: z.string() }).strict();
export const evidencePacketSchema = z.object({
  workflowVersion: z.literal(MODEL_WORKFLOW_VERSION), packetHash: z.string(), asOf: z.string(), document: analysis.shape.document, model,
  textHash: z.string(), contexts: z.array(z.object({ id: z.string(), quote, dateCandidates: z.array(quote) }).strict()),
  instructions: z.string(), limitation: z.string(),
}).strict();

// Reuse stable shapes in the local adapter without changing its contracts.
export { requirement, model, summary, analysis, comparison };

function envelope<T extends z.ZodType>(data: T) {
  return z.object({
    ok: z.boolean().describe('True for a successful result. False means the complete result is unavailable; do not infer a zero score.'),
    data: data.nullable().describe('Typed success data when ok is true; null on failure.'),
    error: error.nullable().describe('A private-content-free error when ok is false; null on success.'),
  }).strict();
}

export const remoteOutputSchemas = {
  prepare_evidence_review_text: envelope(evidencePacketSchema.extend({ disclosure: z.string() })),
  extract_job_keywords: envelope(keywordExtractionSchema.extend({ disclosure: z.string() })),
  scan_resume_keywords: envelope(z.union([keywordScanSchema.extend({ disclosure: z.string() }), keywordScanSummarySchema.extend({ disclosure: z.string() })])),
  check_cover_letter: envelope(z.union([coverLetterSchema.extend({ disclosure: z.string() }), coverLetterSummarySchema.extend({ disclosure: z.string() })])),
  convert_resume_text: envelope(z.object({ mode: z.enum(['exact', 'clean']), text: z.string(), changes: z.array(z.object({ code: z.string(), count: z.number() }).strict()), limitations: z.array(z.string()), disclosure: z.string() }).strict()),
  prepare_requirements: envelope(model.extend({ disclosure: z.string() })),
  score_resume_text: envelope(review),
  compare_resume_texts: envelope(z.object({ comparison, before: review, after: review, disclosure: z.string() }).strict()),
  render_report: envelope(z.object({ mimeType: z.enum(['text/html', 'application/json']), report: z.string(), disclosure: z.string() }).strict()),
};
