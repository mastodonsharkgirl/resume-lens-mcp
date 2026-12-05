import test from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { fromText } from '../src/io/text.js';
import { diagnoseResume, summarizeDiagnostics } from '../src/core/diagnostics.js';
import { extractKeywords, scanKeywords, summarizeKeywordScan } from '../src/core/diagnostics-keywords.js';
import { checkCoverLetter, summarizeCoverLetter } from '../src/core/diagnostics-letter.js';
import {
  resumeDiagnosticsSchema, resumeDiagnosticSummarySchema, keywordExtractionSchema,
  keywordScanSchema, keywordScanSummarySchema, coverLetterSchema, coverLetterSummarySchema,
} from '../src/schemas/diagnostic-schemas.js';

const text = 'Alex Example\nalex@example.test | +1 212 555 0100\nEXPERIENCE\nAnalyst | Sample Company | Jan 2021 - Dec 2024\n- Led led SQL reporting for 12 teams.\n- Reduced manual work by 20%.\nPROJECTS\nPlanner | 2025\n- Built a local Python prototype.\nEDUCATION & CERTIFICATIONS\nB.Tech, Information Systems | Example College | 2020\nSKILLS\nSQL, Python';
const jd = 'Product Analyst\nRequired qualifications:\nSQL and a bachelor’s degree\n6+ years of product management experience\nPreferred:\nPython\nAfter joining, you will learn Kubernetes.';
const letter = 'Dear Jordan,\n\nI apply for the Product Analyst role at Sample Company. I used SQL to reconcile 40 invoices.\n\nThe project reduced response times by 20%. I would welcome an interview.\n\nSincerely,\nAlex Example';

test('strict hosted diagnostic schemas accept real core reports and retain optional nested data', () => {
  const document = fromText(text);
  const diagnostics = diagnoseResume(document, { asOf: '2026-10-09', experienceLevel: 'mid', jdText: jd });
  const extraction = extractKeywords(jd);
  const scan = scanKeywords(document, jd, '2026-10-09');
  const cover = checkCoverLetter(letter, { jdText: jd, company: 'Sample Company', targetRole: 'Product Analyst' });
  assert.deepEqual(resumeDiagnosticsSchema.parse(diagnostics), diagnostics);
  assert.deepEqual(resumeDiagnosticSummarySchema.parse(summarizeDiagnostics(diagnostics)), summarizeDiagnostics(diagnostics));
  assert.deepEqual(keywordExtractionSchema.parse(extraction), extraction);
  assert.deepEqual(keywordScanSchema.parse(scan), scan);
  assert.deepEqual(keywordScanSummarySchema.parse(summarizeKeywordScan(scan)), summarizeKeywordScan(scan));
  assert.deepEqual(coverLetterSchema.parse(cover), cover);
  assert.deepEqual(coverLetterSummarySchema.parse(summarizeCoverLetter(cover)), summarizeCoverLetter(cover));
});

test('hosted schemas accept empty/unassessed branches without inventing required evidence', () => {
  const document = fromText('');
  const diagnostics = diagnoseResume(document, { asOf: '2026-10-09' });
  const scan = scanKeywords(document, jd, '2026-10-09');
  const cover = checkCoverLetter('');
  assert.ok(resumeDiagnosticsSchema.safeParse(diagnostics).success);
  assert.ok(resumeDiagnosticSummarySchema.safeParse(summarizeDiagnostics(diagnostics)).success);
  assert.ok(keywordScanSchema.safeParse(scan).success);
  assert.ok(keywordScanSummarySchema.safeParse(summarizeKeywordScan(scan)).success);
  assert.ok(coverLetterSchema.safeParse(cover).success);
  assert.ok(coverLetterSummarySchema.safeParse(summarizeCoverLetter(cover)).success);
});

test('summaries reject source quotations and private fields at every nested public projection', () => {
  const diagnostics = diagnoseResume(fromText(text), { asOf: '2026-10-09', jdText: jd });
  const summary = summarizeDiagnostics(diagnostics);
  assert.equal(resumeDiagnosticSummarySchema.safeParse({ ...summary, resumeText: text }).success, false);
  assert.equal(resumeDiagnosticSummarySchema.safeParse({ ...summary, parsing: { ...summary.parsing, preview: diagnostics.parsing.preview } }).success, false);
  assert.equal(resumeDiagnosticSummarySchema.safeParse({ ...summary, bulletMetrics: { ...summary.bulletMetrics, evidence: [{ text }] } }).success, false);
  assert.equal(resumeDiagnosticSummarySchema.safeParse({ ...summary, checks: [{ ...summary.checks[0], evidence: [{ text }] }] }).success, false);
  const keywordSummary = summarizeKeywordScan(diagnostics.keywords!);
  assert.equal(keywordScanSummarySchema.safeParse({ ...keywordSummary, evidence: [{ text }] }).success, false);
  assert.equal(keywordScanSummarySchema.safeParse({ ...keywordSummary, coverage: { ...keywordSummary.coverage, source: text } }).success, false);
  const coverSummary = summarizeCoverLetter(checkCoverLetter(letter, { company: 'Sample Company', jdText: jd }));
  assert.equal(coverLetterSummarySchema.safeParse({ ...coverSummary, checks: [{ ...coverSummary.checks[0], message: letter }] }).success, false);
  assert.equal(coverLetterSummarySchema.safeParse({ ...coverSummary, personalization: { ...coverSummary.personalization!, company: 'Sample Company' } }).success, false);
});

test('full schemas reject unknown nested evidence fields and invalid statuses instead of accepting opaque records', () => {
  const extraction = extractKeywords(jd);
  const malformed = structuredClone(extraction) as any;
  malformed.items[0].sources[0].html = '<script>private</script>';
  assert.equal(keywordExtractionSchema.safeParse(malformed).success, false);
  assert.equal(keywordExtractionSchema.safeParse({ ...extraction, items: [{ ...extraction.items[0], category: 'invented' }] }).success, false);
  const diagnostics = diagnoseResume(fromText(text), { asOf: '2026-10-09' });
  assert.equal(resumeDiagnosticsSchema.safeParse({ ...diagnostics, parsing: { ...diagnostics.parsing, fileInspection: {} } }).success, false);
  assert.equal(resumeDiagnosticsSchema.safeParse({ ...diagnostics, text: { ...diagnostics.text, bulletMetrics: { ...diagnostics.text.bulletMetrics, count: 'two' } } }).success, false);
  const cover = checkCoverLetter(letter);
  assert.equal(coverLetterSchema.safeParse({ ...cover, checks: [{ ...cover.checks[0], status: 'approved' }] }).success, false);
});

test('all diagnostic contracts produce draft-7 JSON schemas for hosted discovery and allow root disclosure extension', () => {
  for (const schema of [resumeDiagnosticsSchema, resumeDiagnosticSummarySchema, keywordExtractionSchema, keywordScanSchema, keywordScanSummarySchema, coverLetterSchema, coverLetterSummarySchema]) {
    const json = z.toJSONSchema(schema, { target: 'draft-7', io: 'output' });
    assert.equal(json.type, 'object');
    assert.equal(json.additionalProperties, false);
    assert.ok(Object.keys(json.properties ?? {}).length > 2);
    assert.equal(z.toJSONSchema(schema.extend({ disclosure: z.string() }), { target: 'draft-7', io: 'output' }).type, 'object');
  }
});
