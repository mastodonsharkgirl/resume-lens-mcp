import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { documentFromText, inspectDocument } from '../src/io/parser.js';
import { analyzeParseDiagnostics } from '../src/core/diagnostics-parse.js';
import { pdf, textAt, zip, docxEntries } from './fixtures/documents/synthetic.js';

async function inspect(t: import('node:test').TestContext, name: string, data: Buffer) {
  const root = await mkdtemp(path.join(tmpdir(), 'resume-lens-diagnostics-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = path.join(root, name); await writeFile(file, data);
  return inspectDocument(file, { allowedRoots: [root], exportRoot: root });
}

test('preview preserves evidence and labels names and experience blocks as candidates, never verified identities', () => {
  const doc = documentFromText('Maya Rivera\nmaya@example.com | +1 212 555 0123 | https://example.com/maya\nCustom introduction\nEXPERIENCE\nAnalyst | Example Company | Jan 2020 - Dec 2023\n- Built reporting tools.\nEDUCATION & CERTIFICATIONS\nBA Economics, Sample University, 2019\nSKILLS\nSQL, Python');
  const result = analyzeParseDiagnostics(doc);
  assert.equal(result.preview.names[0]?.value, 'Maya Rivera');
  assert.equal(result.preview.emails[0]?.value, 'maya@example.com');
  assert.equal(result.preview.phones[0]?.value, '+1 212 555 0123');
  assert.equal(result.preview.urls[0]?.value, 'https://example.com/maya');
  assert.equal(result.preview.names[0]?.confidence, 'candidate');
  assert.equal(result.preview.activity[0]?.source.text, 'Analyst | Example Company | Jan 2020 - Dec 2023\n- Built reporting tools.');
  assert.match(result.preview.education[0]!.source.text, /BA Economics/);
  assert.equal(result.preview.skills[0]?.source.text, 'SQL, Python');
  assert.ok(result.preview.unplaced.some(q => q.text === 'Custom introduction'));
  for (const collection of [result.preview.names, result.preview.emails, result.preview.phones, result.preview.urls, result.preview.activity, result.preview.education, result.preview.skills]) {
    for (const item of collection) { assert.equal(doc.text.slice(item.source.start, item.source.end), item.source.text); assert.equal(item.requiresReview, true); }
  }
  assert.equal(result.checks.find(c => c.id === 'file_layout')?.status, 'unassessed');
});

test('first-line companies and role titles are not silently assigned as applicant names; date ranges are not phones', () => {
  for (const header of ['Example Corporation', 'Product Manager', 'EXPERIENCE']) {
    const result = analyzeParseDiagnostics(documentFromText(`${header}\n2020 - 2024\nJan 2020 - Dec 2023\nexample [at] email [dot] com`));
    assert.equal(result.preview.names.length, 0, header);
    assert.equal(result.preview.phones.length, 0);
    assert.equal(result.checks.find(c => c.id === 'unobfuscated_contact')?.status, 'review');
  }
  for (const dates of ['2020 2024 2025', '01-02-2020', '2020-01-01 - 2024-01-01', 'Jan 2020 - Dec 2023']) {
    assert.equal(analyzeParseDiagnostics(documentFromText(dates)).preview.phones.length, 0, dates);
  }
});

test('missing or mismatched original-file metadata stays unassessed, including unavailable PDF margin coordinates', () => {
  const doc = documentFromText('Maya Rivera'); doc.kind = 'pdf';
  assert.equal(analyzeParseDiagnostics(doc).checks.find(c => c.id === 'file_layout')?.status, 'unassessed');
  doc.fileInspection = { kind: 'docx', layout: { status: 'assessed', riskCodes: [] } };
  assert.equal(analyzeParseDiagnostics(doc).scope, 'text_only');
  doc.fileInspection.kind = 'pdf';
  assert.equal(analyzeParseDiagnostics(doc).checks.find(c => c.id === 'contact_position')?.status, 'unassessed');
});

test('dense maximum-size input is bounded and still preserves locators when source spans are absent', { timeout: 10_000 }, () => {
  const doc = documentFromText('A\n'.repeat(100_000)); doc.spans = [];
  const result = analyzeParseDiagnostics(doc);
  assert.equal(result.preview.truncated, true);
  assert.equal(result.preview.unplaced.length, 200);
  assert.equal(result.preview.unplaced[199]?.line, 200);
  assert.ok(result.checks.every(check => check.evidence.length <= 200));
  assert.ok(JSON.stringify(result).length < 150_000);
});

test('separate title and company/date lines stay in one activity candidate while successive dated roles split', () => {
  const result = analyzeParseDiagnostics(documentFromText('EXPERIENCE\nProduct Manager\nExample Company | Jan 2020 - Dec 2023\n- Built a service.\nAnalyst | Another Company | Jan 2018 - Dec 2019\n- Delivered reports.'));
  assert.equal(result.preview.activity.length, 2);
  assert.match(result.preview.activity[0]!.source.text, /^Product Manager\nExample Company/);
  assert.equal(result.checks.find(c => c.id === 'employment_dates')?.status, 'pass');
});

test('new role titles move with their company/date line instead of being appended to the preceding role', () => {
  const text = 'EXPERIENCE\nAnalyst\nFirst Company | Jan 2022 - Present\n- Built reliable reports\nfor managers across several offices.\nSenior Product Manager (Contract)\nSecond Company | Jan 2020 - Dec 2021\n- Delivered a project.\nCustomer Support, Training & Communications\nThird Company | Jan 2018 - Dec 2019\n- Trained a support team.\nResearch Assistant\nFourth Institute\nJan 2016 - Dec 2017\n- Prepared research materials.';
  const result = analyzeParseDiagnostics(documentFromText(text));
  assert.equal(result.preview.activity.length, 4);
  assert.equal(result.preview.activity[0]?.source.text, 'Analyst\nFirst Company | Jan 2022 - Present\n- Built reliable reports\nfor managers across several offices.');
  assert.match(result.preview.activity[1]!.source.text, /^Senior Product Manager \(Contract\)\nSecond Company/);
  assert.match(result.preview.activity[2]!.source.text, /^Customer Support, Training & Communications\nThird Company/);
  assert.match(result.preview.activity[3]!.source.text, /^Research Assistant\nFourth Institute\nJan 2016/);
  for (const block of result.preview.activity) assert.equal(text.slice(block.source.start, block.source.end), block.source.text);
});

test('a complete inline role header does not absorb a capitalized soft-wrapped achievement line above it', () => {
  const result = analyzeParseDiagnostics(documentFromText('EXPERIENCE\nAnalyst | First Company | Jan 2022 - Present\n- Built reporting for\nCloud Systems\nEngineer | Second Company | Jan 2020 - Dec 2021\n- Delivered tools.'));
  assert.equal(result.preview.activity[0]?.source.text.split('\n').at(-1), 'Cloud Systems');
  assert.match(result.preview.activity[1]!.source.text, /^Engineer \| Second Company/);
});

test('bare project years are recognized without becoming employment dates or inferred durations', () => {
  const doc = documentFromText('PROJECTS\nCommunity Garden Dashboard | 2024\n- Tracked planting and volunteer work.\nEXPERIENCE\nSupport Consultant | Sample Company | Jan 2022 - Dec 2023\n- Resolved customer queries.');
  const result = analyzeParseDiagnostics(doc);
  assert.equal(result.preview.activity[0]?.activityKind, 'project');
  assert.equal(result.preview.activity[0]?.dates[0]?.value, '2024');
  assert.equal(result.preview.activity[1]?.activityKind, 'experience');
  assert.equal(result.checks.find(check => check.id === 'project_dates')?.status, 'pass');
  assert.equal(result.checks.find(check => check.id === 'employment_dates')?.status, 'pass');
  const yearOnlyRole = analyzeParseDiagnostics(documentFromText('EXPERIENCE\nSupport Consultant | Sample Company | 2024\n- Resolved queries.'));
  assert.equal(yearOnlyRole.checks.find(check => check.id === 'employment_dates')?.status, 'review');
  const metricOnlyProject = analyzeParseDiagnostics(documentFromText('PROJECTS\nVolunteer Dashboard\n- Processed 2024 records.'));
  assert.equal(metricOnlyProject.checks.find(check => check.id === 'project_dates')?.status, 'review');
});

test('letter-spaced headings and fragmented text are findings but smart punctuation alone is not a broken character map', () => {
  const doc = documentFromText('Maya Rivera\nE X P E R I E N C E\nBuilt “reliable” tools — and reduced waste.\n\uFFFD damaged\nS\nK\nI\nL\nL\nS');
  const result = analyzeParseDiagnostics(doc);
  assert.equal(result.checks.find(c => c.id === 'letter_spaced_headings')?.status, 'review');
  assert.equal(result.checks.find(c => c.id === 'line_integrity')?.status, 'review');
  assert.equal(result.checks.find(c => c.id === 'clean_characters')?.status, 'review');
  assert.equal(analyzeParseDiagnostics(documentFromText('Maya’s “reliable” work — delivered.')).checks.find(c => c.id === 'clean_characters')?.status, 'pass');
});

test('PDF metadata distinguishes text and scanned pages and preserves unknown Unicode mapping coverage', async t => {
  const doc = await inspect(t, 'mixed.pdf', pdf([textAt('maya@example.com', 50, 775), '']));
  assert.equal(doc.fileInspection?.textLayer?.status, 'partial');
  assert.deepEqual(doc.fileInspection?.textLayer?.pages.map(p => p.characters), [16, 0]);
  assert.equal(doc.fileInspection?.fonts?.type3.status, 'assessed');
  assert.equal(doc.fileInspection?.fonts?.type3.type3Count, 0);
  assert.equal(doc.fileInspection?.fonts?.unicodeMapping.status, 'unassessed');
  assert.equal(doc.fileInspection?.edgeContacts?.items[0]?.edge, 'top');
  const result = analyzeParseDiagnostics(doc);
  assert.equal(result.scope, 'original_file');
  assert.equal(result.checks.find(c => c.id === 'readable_text')?.status, 'review');
  assert.equal(result.checks.find(c => c.id === 'contact_position')?.status, 'review');
  assert.equal(result.checks.find(c => c.id === 'unicode_mapping')?.status, 'unassessed');
});

test('corrected text cannot reuse original PDF font, margin, or layout assurances', async t => {
  const doc = await inspect(t, 'original.pdf', pdf([textAt('Maya Rivera')]));
  doc.origin = 'corrected';
  const result = analyzeParseDiagnostics(doc);
  assert.equal(result.scope, 'text_only');
  assert.equal(result.fileInspection, undefined);
  for (const id of ['file_layout', 'contact_position', 'font_type3', 'unicode_mapping']) assert.equal(result.checks.find(c => c.id === id)?.status, 'unassessed', id);
});

test('real Type 3 PDF fonts are reported as a review signal without declaring extraction failure', async t => {
  const stream = 'BT /F1 12 Tf 50 730 Td (A) Tj ET', glyph = '600 0 d0 0 0 500 700 re f';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [4 0 R] /Count 1 >>',
    '<< /Type /Font /Subtype /Type3 /FontBBox [0 0 600 700] /FontMatrix [0.001 0 0 0.001 0 0] /CharProcs << /A 6 0 R >> /Encoding << /Type /Encoding /Differences [65 /A] >> /FirstChar 65 /LastChar 65 /Widths [600] /Resources << >> >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`, `<< /Length ${glyph.length} >>\nstream\n${glyph}\nendstream`,
  ];
  let data = '%PDF-1.4\n'; const offsets: number[] = [];
  objects.forEach((object, index) => { offsets.push(Buffer.byteLength(data)); data += `${index + 1} 0 obj\n${object}\nendobj\n`; });
  const start = Buffer.byteLength(data);
  data += `xref\n0 7\n0000000000 65535 f \n${offsets.map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  const doc = await inspect(t, 'type3.pdf', Buffer.from(data));
  assert.equal(doc.text, 'A');
  assert.equal(doc.fileInspection?.fonts?.type3.type3Count, 1);
  assert.equal(analyzeParseDiagnostics(doc).checks.find(c => c.id === 'font_type3')?.status, 'review');
});

test('DOCX XML risks remain exposed without inventing page positions or font-map checks', async t => {
  const entries = docxEntries('Maya Rivera');
  entries.push({ name: 'word/header1.xml', data: '<w:hdr><w:p><w:r><w:t>maya@example.com</w:t></w:r></w:p></w:hdr>' });
  const doc = await inspect(t, 'header.docx', zip(entries));
  assert.ok(doc.fileInspection?.layout.riskCodes.includes('DOCX_HEADER_CONTACT'));
  const result = analyzeParseDiagnostics(doc);
  assert.equal(result.checks.find(c => c.id === 'contact_position')?.status, 'review');
  assert.equal(result.checks.find(c => c.id === 'font_type3')?.status, 'unassessed');
  assert.equal(result.checks.find(c => c.id === 'file_layout')?.status, 'review');
});
