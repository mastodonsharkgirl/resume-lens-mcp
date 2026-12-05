import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ResumeLensService, summarizeAnalysis } from '../src/service.js';

async function setup() {
  const root = await mkdtemp(path.join(tmpdir(), 'lens-service-'));
  const file = path.join(root, 'resume.txt');
  await writeFile(file, 'EXPERIENCE\nPrivate Sentinel Person\nBuilt Python utilities for weekly customer reports.');
  return { root, file, service: new ResumeLensService({ allowedRoots: [root], exportRoot: path.join(root, 'exports') }) };
}

test('summary avoids resume text while evidence detail and exported reports retain inspectable sources', async () => {
  const { service, file } = await setup();
  const doc = await service.inspect(file);
  const model = service.prepare('Required Qualifications\nPython experience');
  const report = service.score({ documentId: doc.id, requirementsId: model.id, asOf: '2026-10-08' });
  assert.equal(report.state, 'draft');
  assert.equal(JSON.stringify(summarizeAnalysis(report)).includes('Private Sentinel'), false);
  const saved = await service.export(report.id, 'json', 'review.json');
  assert.equal(JSON.parse(await readFile(saved, 'utf8')).document.text.includes('Private Sentinel'), true);
  await assert.rejects(service.export(report.id, 'json', 'review.json'));
});

test('reviewed text creates a new revision without changing an existing report', async () => {
  const { service, file } = await setup();
  const doc = await service.inspect(file);
  const original = service.score({ documentId: doc.id, asOf: '2026-10-08' });
  const changed = service.review({ documentId: doc.id, correctedText: 'EXPERIENCE\nBuilt SQL reports.', confirmText: true });
  assert.notEqual(changed.documentId, doc.id);
  assert.equal(service.getAnalysis(original.id).document.text.includes('Private Sentinel'), true);
  assert.equal(service.getDocument(changed.documentId).origin, 'corrected');
  const copy = service.getAnalysis(original.id);
  copy.document.text = 'tamper';
  assert.notEqual(service.getAnalysis(original.id).document.text, 'tamper');
});

test('JD source edits with fabricated offsets and duplicate IDs are rejected', async () => {
  const { service, file } = await setup();
  const doc = await service.inspect(file);
  const model = service.prepare('Required Qualifications\nPython experience');
  const requirement = model.requirements[0]!;
  assert.throws(() => service.review({ documentId: doc.id, requirementsId: model.id,
    requirements: [{ ...requirement, source: { start: 0, end: 3, text: 'lie' } }] }));
  assert.throws(() => service.review({ documentId: doc.id, requirementsId: model.id,
    requirements: [requirement, requirement] }));
});

test('bad dates and absent session identifiers produce controlled errors', async () => {
  const { service, file } = await setup();
  const doc = await service.inspect(file);
  assert.throws(() => service.score({ documentId: doc.id, asOf: '2026-02-30' }));
  assert.throws(() => service.score({ documentId: 'unknown', asOf: '2026-10-08' }));
  assert.throws(() => service.prepare('x'.repeat(50_001)));
});

test('no JD has no role score and a changed JD cannot claim improvement', async () => {
  const { service, file } = await setup();
  const doc = await service.inspect(file);
  const noJD = service.score({ documentId: doc.id, asOf: '2026-10-08' });
  assert.equal(noJD.coverage.required.percent, null);
  const a = service.prepare('Required Qualifications\nPython experience');
  const b = service.prepare('Required Qualifications\nSQL experience');
  const before = service.score({ documentId: doc.id, requirementsId: a.id, asOf: '2026-10-08' });
  const after = service.score({ documentId: doc.id, requirementsId: b.id, asOf: '2026-10-08' });
  assert.equal(service.compare(before.id, after.id).comparable, false);
});

test('confirmed extraction advances readiness while preserving the earlier draft', async () => {
  const { service, file } = await setup();
  const doc = await service.inspect(file);
  const earlier = service.score({ documentId: doc.id, asOf: '2026-10-08' });
  service.review({ documentId: doc.id, confirmText: true });
  const current = service.score({ documentId: doc.id, asOf: '2026-10-08' });
  assert.equal(current.readiness, 'ready');
  assert.notEqual(earlier.id, current.id);
  assert.equal(service.getAnalysis(earlier.id).textReviewed, false);
});

test('confirmed corrected requirements clear obsolete draft and unclassified warnings', async () => {
  const { service, file } = await setup();
  const doc = await service.inspect(file);
  const initial = service.prepare('Python experience');
  assert.ok(initial.warnings.some(w => w.code === 'UNCLASSIFIED_JD'));
  const review = service.review({ documentId: doc.id, requirementsId: initial.id,
    requirements: initial.requirements.map(r => ({ ...r, importance: 'required', requiresReview: false })), confirmRequirements: true });
  const model = service.getModel(review.requirementsId!);
  assert.equal(model.warnings.some(w => ['DRAFT_REQUIREMENTS', 'UNCLASSIFIED_JD'].includes(w.code)), false);
  assert.ok(service.getModel(initial.id).warnings.some(w => w.code === 'DRAFT_REQUIREMENTS'));
});

test('review rejects forged page and line locators even when the quotation matches', async () => {
  const { service, file } = await setup();
  const doc = await service.inspect(file);
  const model = service.prepare('Required Qualifications\nPython experience');
  const text = 'Built Python utilities for weekly customer reports.';
  const start = doc.text.indexOf(text);
  for (const locator of [{ page: 999 }, { line: 999 }]) assert.throws(() => service.review({ documentId: doc.id, requirementsId: model.id,
    decisions: [{ requirementId: model.requirements[0]!.id, status: 'supported', note: 'Affirmative work.', evidence: [{ start, end: start + text.length, text, ...locator }] }] }));
  assert.throws(() => service.review({ documentId: doc.id, requirementsId: model.id,
    requirements: model.requirements.map(r => ({ ...r, source: { ...r.source, line: 999 } })) }));
});
