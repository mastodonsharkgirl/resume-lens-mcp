import type { ResumeDocument } from '../types.js';
import { analyzeTextDiagnostics } from './diagnostics-text.js';
import { analyzeParseDiagnostics } from './diagnostics-parse.js';
import { scanKeywords, summarizeKeywordScan, type KeywordExtraction } from './diagnostics-keywords.js';
import type { EvidenceClause } from './evidence-language.js';

export const DIAGNOSTICS_VERSION = 'diagnostics-1.4.0';
export interface DiagnosticOptions { asOf: string; experienceLevel?: 'early' | 'mid' | 'senior'; jdText?: string; claimUnits?: EvidenceClause[]; keywordExtraction?: KeywordExtraction }
export function diagnoseResume(document: ResumeDocument, options: DiagnosticOptions) {
  return {
    version: DIAGNOSTICS_VERSION,
    text: analyzeTextDiagnostics(document, options),
    parsing: analyzeParseDiagnostics(document),
    ...(options.jdText ? { keywords: scanKeywords(document, options.jdText, options.asOf, options.claimUnits, options.keywordExtraction) } : {}),
  };
}
export type ResumeDiagnostics = ReturnType<typeof diagnoseResume>;

/** Explicit projection: no free-form finding, preview or quote enters a summary. */
export function summarizeDiagnostics(report: ResumeDiagnostics) {
  return {
    version: report.version, status: report.text.status,
    wordCount: report.text.length.wordCount,
    actualPages: report.text.length.actualPages,
    estimatedPages: report.text.length.estimatedPages,
    experienceLevel: report.text.experienceLevel,
    bulletMetrics: report.text.bulletMetrics,
    severityCounts: { ...report.text.severityCounts },
    findingsTruncated: report.text.findingsTruncated,
    bulletsTruncated: report.text.bulletsTruncated,
    sectionsTruncated: report.text.sectionsTruncated,
    sectionCount: report.text.sectionCount,
    checks: report.text.checks,
    findingCodes: [...new Set(report.text.findings.map(finding => finding.code))],
    parsing: { scope: report.parsing.scope, checks: report.parsing.checks.map(check => ({ id: check.id, status: check.status })) },
    ...(report.keywords ? { keywords: summarizeKeywordScan(report.keywords) } : {}),
  };
}
