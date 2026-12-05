import { z } from 'zod';
import type { Requirement, RequirementResult } from './types.js';
import { requirement, model, summary, analysis, comparison, evidencePacketSchema } from './schemas/output-schemas.js';
import {
  resumeDiagnosticsSchema, resumeDiagnosticSummarySchema, keywordExtractionSchema,
  keywordScanSchema, keywordScanSummarySchema, coverLetterSchema, coverLetterSummarySchema,
} from './schemas/diagnostic-schemas.js';

const count = z.number().int().nonnegative();
const error = z.object({ error: z.object({ code: z.string(), message: z.string() }).strict() }).strict();
const quote = analysis.shape.document.shape.spans.element;
const warning = analysis.shape.warnings.element;
const readiness = analysis.shape.readiness;
const stats = z.object({ bytes: count, characters: count, pages: count.optional(), paragraphs: count.optional() }).strict();

const fileInspection = z.object({
  kind: z.enum(['pdf', 'docx']),
  textLayer: z.object({
    status: z.enum(['all_pages', 'partial', 'none']),
    pages: z.array(z.object({ page: count, characters: count, textItems: count }).strict()),
  }).strict().optional(),
  fonts: z.object({
    type3: z.object({ status: z.enum(['assessed', 'partial', 'unassessed']), fontCount: count, inspectedCount: count, type3Count: count }).strict(),
    unicodeMapping: z.object({ status: z.literal('unassessed'), reason: z.string() }).strict(),
  }).strict().optional(),
  layout: z.object({ status: z.literal('assessed'), riskCodes: z.array(z.string()) }).strict(),
  edgeContacts: z.object({
    status: z.literal('assessed'),
    items: z.array(z.object({ page: count, edge: z.enum(['top', 'bottom']), text: z.string() }).strict()),
    total: count.optional(), truncated: z.boolean().optional(),
  }).strict().optional(),
}).strict();
const parsingScope = z.enum(['original_file', 'text_only']);
const diagnostics = resumeDiagnosticsSchema.extend({
  parsing: resumeDiagnosticsSchema.shape.parsing.extend({ scope: parsingScope, fileInspection: fileInspection.optional() }),
});
const diagnosticSummary = resumeDiagnosticSummarySchema.extend({
  parsing: resumeDiagnosticSummarySchema.shape.parsing.extend({ scope: parsingScope }),
});

// validateRequirements starts roots at depth zero and accepts depth <= 5.
// Unroll that same bound so JSON discovery describes every nested field without
// arbitrary-object children or a recursive schema that accepts unlimited depth.
function requirementAt(depth: number): z.ZodType<Requirement> {
  return requirement.omit({ children: true }).extend({
    children: (depth === 5 ? z.array(z.never()).max(0) : z.array(requirementAt(depth + 1)).max(50)).optional(),
  });
}
function resultAt(depth: number): z.ZodType<RequirementResult> {
  return analysis.shape.results.element.omit({ requirement: true, children: true }).extend({
    requirement: requirementAt(depth),
    children: (depth === 5 ? z.array(z.never()).max(0) : z.array(resultAt(depth + 1)).max(50)).optional(),
  });
}
const localModel = model.extend({ requirements: z.array(requirementAt(0)).max(200) });
const localAnalysis = analysis.extend({
  document: analysis.shape.document.extend({
    kind: z.enum(['pdf', 'docx', 'text']), stats,
    origin: z.enum(['original', 'corrected']), originalHash: z.string().optional(), fileInspection: fileInspection.optional(),
  }),
  model: localModel.optional(), results: z.array(resultAt(0)).max(200), diagnostics,
});
const localSummary = summary.extend({
  diagnostics: diagnosticSummary,
  jobMatch: summary.shape.jobMatch.extend({ items: z.array(summary.shape.jobMatch.shape.items.element).max(0) }),
});
const inspection = z.object({
  documentId: z.string(), kind: z.enum(['pdf', 'docx', 'text']), readiness, stats,
  warningCodes: z.array(z.string()), privacy: z.string(),
}).strict();
const inspectionEvidence = inspection.extend({ text: z.string(), spans: z.array(quote), warnings: z.array(warning), disclosure: z.string() });

/**
 * SDK 1.32 requires a Zod object at the tool boundary. Local results use flat
 * success / {error} shapes. The object
 * bridge checks a strict union at runtime and publishes that exact same union
 * as draft-7 anyOf; neither path accepts arbitrary nested data. MCP input errors
 * have no structuredContent and are outside this structured output contract.
 */
function output(...success: [z.ZodType, ...z.ZodType[]]) {
  const variants = z.union([...success, error]);
  const json = z.toJSONSchema(variants, { target: 'draft-7', io: 'output' });
  return z.looseObject({}).superRefine((value, context) => {
    if (!variants.safeParse(value).success) context.addIssue({ code: 'custom', message: 'Structured output does not match its published result contract.' });
  }).meta({ ...json, type: 'object' });
}

export const localOutputSchemas = {
  prepare_evidence_review: output(evidencePacketSchema.extend({ document: localAnalysis.shape.document, model: localModel })),
  inspect_resume: output(inspection, inspectionEvidence),
  prepare_requirements: output(localModel),
  review_evidence: output(z.object({
    documentId: z.string(), requirementsId: z.string().optional(), textReviewed: z.boolean(), requirementsReviewed: z.boolean(), decisions: count,
  }).strict()),
  score_resume: output(localSummary, localAnalysis),
  extract_job_keywords: output(keywordExtractionSchema),
  scan_resume_keywords: output(keywordScanSummarySchema, keywordScanSchema),
  check_cover_letter: output(coverLetterSummarySchema, coverLetterSchema),
  export_resume_text: output(z.object({
    path: z.string(), mode: z.enum(['exact', 'clean']), sourceHash: z.string(), outputHash: z.string(), characters: count,
    changes: z.array(z.object({ code: z.string(), count }).strict()), limitations: z.array(z.string()),
  }).strict()),
  compare_versions: output(comparison),
  export_report: output(z.object({ path: z.string(), privacy: z.string() }).strict()),
};
