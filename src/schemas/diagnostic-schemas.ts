import { z } from 'zod';

// Output contracts are explicit projections. In particular, summaries
// reject unknown nested fields rather than silently accepting private evidence.
const count = z.number().int().nonnegative();
const nonnegative = z.number().nonnegative();
const percent = z.number().min(0).max(100).nullable();
const sourceQuote = z.object({
  start: count, end: count, text: z.string(), page: z.number().int().positive().optional(), line: z.number().int().positive().optional(),
}).strict();
const quotes = z.array(sourceQuote);
const limitations = z.array(z.string());
const checkStatus = z.enum(['pass', 'review', 'unassessed']);
const assessmentStatus = z.enum(['assessed', 'unassessed']);
const experienceLevel = z.enum(['early', 'mid', 'senior', 'unspecified']);
const diagnosticCategory = z.enum(['tense', 'first_person', 'capitalization', 'repeated_words', 'articles', 'spacing', 'spelling', 'bullet_punctuation', 'number_style', 'length', 'bullet_length', 'weak_phrases']);

const keyword = z.object({
  id: z.string(), term: z.string(), category: z.enum(['hard_skill', 'soft_skill', 'tool', 'qualification']), aliases: z.array(z.string()),
  importance: z.enum(['required', 'preferred', 'unclassified']), horizon: z.enum(['entry', 'future']), sources: quotes,
  minimumYears: nonnegative.optional(), scope: z.string().optional(), requiresReview: z.boolean(),
}).strict();
export const keywordExtractionSchema = z.object({
  version: z.literal('keywords-1.3.0'), reviewed: z.literal(false), items: z.array(keyword),
  inferredTitle: z.object({ text: z.string(), source: sourceQuote, reviewed: z.literal(false) }).strict().optional(),
  excluded: z.array(z.object({ source: sourceQuote, reason: z.string() }).strict()),
  suggestions: z.array(z.object({ phrase: z.string(), sources: quotes, scored: z.literal(false) }).strict()),
  limitations,
}).strict();
const keywordCoverage = z.object({
  matchedWeight: nonnegative, totalWeight: nonnegative, percent, qualificationItemsExcluded: count,
}).strict();
const titleStatus = z.enum(['mentioned', 'not_found', 'unassessed']);
export const keywordScanSchema = z.object({
  version: z.literal('keywords-1.3.0'), status: assessmentStatus, reason: z.string().nullable(), asOf: z.string(),
  extraction: keywordExtractionSchema,
  items: z.array(z.object({
    keyword, status: z.enum(['matched', 'missing', 'negated', 'needs_review']), evidence: quotes,
    message: z.string(), scored: z.boolean(), weight: nonnegative,
  }).strict()),
  coverage: keywordCoverage.extend({ label: z.string() }),
  title: z.object({
    target: z.string().nullable(), source: z.enum(['unreviewed_first_line', 'unavailable']), status: titleStatus, evidence: quotes,
  }).strict(),
  limitations,
}).strict();
export const keywordScanSummarySchema = z.object({
  version: z.literal('keywords-1.3.0'), status: z.enum(['unreviewed', 'unassessed']),
  counts: z.object({ total: count, matched: count, missing: count, negated: count, needsReview: count, future: count, qualification: count, excluded: count }).strict(),
  coverage: keywordCoverage, titleStatus, limitations,
}).strict();

const letterStats = z.object({
  words: count, bodyParagraphs: count, sentences: count, averageSentenceWords: nonnegative.nullable(), firstPersonOpenings: count,
}).strict();
const letterCheck = z.object({
  id: z.string(), label: z.string(), status: checkStatus, message: z.string(), suggestion: z.string(), evidence: quotes,
}).strict();
const letterCheckSummary = z.object({ id: z.string(), status: checkStatus }).strict();
export const coverLetterSchema = z.object({
  version: z.literal('cover-letter-1.0.0'), stats: letterStats, checks: z.array(letterCheck),
  personalization: letterCheck.optional(), keywordCoverage: keywordScanSchema.optional(), limitations,
}).strict();
export const coverLetterSummarySchema = z.object({
  version: z.literal('cover-letter-1.0.0'), status: z.enum(['unassessed', 'review_needed', 'assessed']),
  stats: letterStats, checks: z.array(letterCheckSummary),
  counts: z.object({ pass: count, review: count, unassessed: count }).strict(),
  personalization: letterCheckSummary.optional(), keywordCoverage: keywordScanSummarySchema.optional(), limitations,
}).strict();

const bulletMetrics = z.object({
  count, averageWords: nonnegative.nullable(), longCount: count, actionCount: count, quantifiedCount: count,
  actionPercent: percent, quantifiedPercent: percent,
}).strict();
const severityCounts = z.object({ warning: count, review: count, suggestion: count }).strict();
const textChecks = z.array(z.object({ category: diagnosticCategory, status: assessmentStatus, findingCount: count }).strict());
const textDiagnostics = z.object({
  version: z.literal('text-diagnostics-1.1.0'), status: assessmentStatus, reason: z.string().nullable(), experienceLevel,
  length: z.object({
    wordCount: count, actualPages: count.nullable(), estimatedPages: count.nullable(), estimateBasis: z.string(),
    expectedRange: z.object({ min: count, max: count }).strict().nullable(),
    assessment: z.enum(['short', 'long', 'within_range', 'not_selected', 'unassessed']),
  }).strict(),
  sections: z.array(z.object({
    id: z.string(), title: z.string(), kind: z.enum(['header', 'summary', 'experience', 'projects', 'education', 'skills', 'other']),
    source: sourceQuote, wordCount: count, sharePercent: z.number().min(0).max(100), bulletCount: count,
  }).strict()),
  sectionCount: count, sectionsTruncated: z.boolean(),
  bullets: z.array(z.object({
    source: sourceQuote, text: z.string(), sectionId: z.string(), wordCount: count,
    startsWithAction: z.boolean(), quantified: z.boolean(), tense: z.enum(['past', 'present', 'unknown']),
    rolePeriod: z.enum(['ended', 'current', 'unknown']),
  }).strict()),
  bulletsTruncated: z.boolean(), bulletMetrics, checks: textChecks,
  findings: z.array(z.object({
    code: z.string(), category: diagnosticCategory, severity: z.enum(['suggestion', 'review', 'warning']),
    message: z.string(), evidence: quotes, suggestion: z.string().optional(),
  }).strict()),
  findingsTruncated: z.boolean(), severityCounts, limitations,
}).strict();

const parseCandidate = z.object({ value: z.string(), confidence: z.literal('candidate'), requiresReview: z.literal(true), source: sourceQuote }).strict();
const parseBlock = z.object({
  confidence: z.literal('candidate'), requiresReview: z.literal(true), source: sourceQuote, dates: z.array(parseCandidate),
  activityKind: z.enum(['experience', 'project']).optional(),
}).strict();
const parseDiagnostics = z.object({
  version: z.literal('parse-1.0.0'), scope: z.literal('text_only'),
  checks: z.array(z.object({ id: z.string(), label: z.string(), status: checkStatus, message: z.string(), evidence: quotes }).strict()),
  preview: z.object({
    requiresReview: z.literal(true), truncated: z.boolean(), names: z.array(parseCandidate), emails: z.array(parseCandidate),
    phones: z.array(parseCandidate), urls: z.array(parseCandidate),
    sections: z.array(z.object({ kind: z.enum(['activity', 'education', 'skills', 'other', 'copied']), source: sourceQuote }).strict()),
    activity: z.array(parseBlock), education: z.array(parseBlock), skills: z.array(parseBlock), unplaced: quotes,
  }).strict(),
  limitations,
}).strict();

/** Text-only processing excludes original-file metadata. */
export const resumeDiagnosticsSchema = z.object({
  version: z.literal('diagnostics-1.4.0'), text: textDiagnostics, parsing: parseDiagnostics, keywords: keywordScanSchema.optional(),
}).strict();
export const resumeDiagnosticSummarySchema = z.object({
  version: z.literal('diagnostics-1.4.0'), status: assessmentStatus,
  wordCount: count, actualPages: count.nullable(), estimatedPages: count.nullable(), experienceLevel,
  bulletMetrics, severityCounts, findingsTruncated: z.boolean(), bulletsTruncated: z.boolean(),
  sectionsTruncated: z.boolean(), sectionCount: count, checks: textChecks, findingCodes: z.array(z.string()),
  parsing: z.object({ scope: z.literal('text_only'), checks: z.array(z.object({ id: z.string(), status: checkStatus }).strict()) }).strict(),
  keywords: keywordScanSummarySchema.optional(),
}).strict();
