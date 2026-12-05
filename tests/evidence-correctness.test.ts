import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyzeResume } from '../src/core/index.js';
import { fromText } from '../src/io/text.js';
import { canonicalModel } from '../src/validation.js';
import type { AnalyzeInput, Requirement, ResumeDocument } from '../src/types.js';

const corpus = JSON.parse(readFileSync(new URL('./fixtures/evidence-development.json', import.meta.url), 'utf8'));
function input(text: string, spec: Partial<Requirement> = {}, document?: ResumeDocument): AnalyzeInput {
  const jd = spec.text ?? 'Python experience';
  const source = { text: jd, start: 0, end: jd.length, line: 1 };
  const requirement: Requirement = { id: 'r1', text: jd, source, importance: 'required', horizon: 'entry', terms: ['Python'], operator: 'all', kind: 'skill', requiresReview: false, critical: false, ...spec };
  const model = canonicalModel({ id: '', hash: '', jdHash: '', jdText: jd, requirements: [requirement], excluded: [], warnings: [], reviewed: true });
  return { document: document ?? { ...fromText(text), readiness: 'ready' }, model, textReviewed: true, asOf: corpus.asOf };
}
for (const fixture of corpus.cases) {
  test(`evidence qualification: ${fixture.id}`, () => {
    const source = input(fixture.text, fixture.requirement);
    const result = analyzeResume(source);
    assert.ok(fixture.expected.statuses.includes(result.results[0]!.status), `Expected ${fixture.expected.statuses}, got ${result.results[0]!.status}`);
    for (const quote of result.results[0]!.evidence) assert.equal(fixture.text.slice(quote.start, quote.end), quote.text);
    const review = () => analyzeResume({ ...source, decisions: [{ requirementId: 'r1', status: 'supported', evidence: [{ text: fixture.text, start: 0, end: fixture.text.length }], note: 'Explicit synthetic full-source review' }] });
    if (fixture.expected.reviewSupport === 'reject') assert.throws(review, /evidence|support|scope|tenure|duration|negat|claim/i);
    else assert.equal(review().results[0]!.status, 'supported');
  });
}
test('mixed invalid dates explain the conflict rather than implying the minimum is established', () => {
  const text = 'Built Python utilities from Jan 2020 - Jan 2026 and from Jan 2025 - Jan 2023.';
  const result = analyzeResume(input(text, { minYears: 5, kind: 'experience' }));
  assert.match(result.results[0]!.explanation, /invalid|reversed|conflict/i);
  assert.doesNotMatch(result.results[0]!.explanation, /lower bound meets/i);
});
test('cropping an unfulfilled modal or third-party subject cannot make a supported review', () => {
  for (const text of ['Could have built Python utilities.', 'The other team built Python utilities.']) {
    const start = text.indexOf('built');
    assert.throws(() => analyzeResume({ ...input(text), decisions: [{ requirementId: 'r1', status: 'supported', evidence: [{ start, end: text.length, text: text.slice(start) }], note: 'Cropped source' }] }), /evidence|support|claim/i);
  }
});
test('wrapped evidence never borrows actions across PDF pages or uncertain reading order', () => {
  const text = 'Built invoice utilities using\nPython for reconciliation.';
  const split = text.indexOf('Python');
  const document: ResumeDocument = { ...fromText(text), kind: 'pdf', readiness: 'ready', spans: [{ start: 0, end: split - 1, text: text.slice(0, split - 1), line: 1, page: 1 }, { start: split, end: text.length, text: text.slice(split), line: 2, page: 2 }] };
  assert.equal(analyzeResume(input(text, {}, document)).results[0]!.status, 'mentioned_only');
  const uncertain = { ...document, spans: document.spans.map(s => ({ ...s, page: 1 })), warnings: [{ code: 'PDF_READING_ORDER', message: 'Uncertain reading order' }] };
  assert.equal(analyzeResume(input(text, {}, uncertain)).results[0]!.status, 'mentioned_only');
});
test('job keyword credit rejects modal plans without erasing unrelated completed work', () => {
  assert.equal(analyzeResume(input('Could have built Python reports.')).jobMatch.score, 0);
  assert.equal(analyzeResume(input('Built Python utilities and plan to learn Java.')).jobMatch.score, 100);
});
test('hypothetical relative clauses cannot borrow a completed action', () => {
  for (const text of ['Built a utility that would use Python for reconciliation.', 'Created a plan which could have used Python.']) {
    assert.notEqual(analyzeResume(input(text)).results[0]!.status, 'supported');
    assert.throws(() => analyzeResume({ ...input(text), decisions: [{ requirementId: 'r1', status: 'supported', evidence: [{ text, start: 0, end: text.length }], note: 'Unfulfilled capacity' }] }), /evidence|support/i);
  }
});
test('completed perfect-tense activities retain evidence credit', () => {
  assert.equal(analyzeResume(input('I have used Python to reconcile customer invoices.')).results[0]!.status, 'supported');
});
test('clauses after a joined newline retain their actual source line locator', () => {
  const text = 'Experience\n- Built SQL reports\nand developed Python invoice utilities.';
  const result = analyzeResume(input(text));
  assert.equal(result.results[0]!.status, 'supported');
  assert.equal(result.results[0]!.evidence[0]!.line, 3);
});
test('shared ownership and unrealized alternatives cannot become candidate work in later clauses', () => {
  for (const text of ['The other team built Java and developed Python utilities.', 'Could build Java but use Python for reconciliation.', 'Built a demo to\nuse Python for reconciliation.', 'Never used Java or\nused Python for reconciliation.']) {
    assert.notEqual(analyzeResume(input(text)).results[0]!.status, 'supported', text);
    assert.throws(() => analyzeResume({ ...input(text), decisions: [{ requirementId: 'r1', status: 'supported', evidence: [{ text, start: 0, end: text.length }], note: 'Full context' }] }), /evidence|support|claim/i, text);
  }
});
test('postposed denial and plans concerning another tool preserve completed Python work', () => {
  for (const text of ['Built Python utilities with no Java experience.', 'Built Python utilities with plans to learn Java.']) {
    assert.equal(analyzeResume(input(text)).results[0]!.status, 'supported', text);
    assert.equal(analyzeResume(input(text)).jobMatch.score, 100, text);
  }
});
test('group scope must be affirmative and attached to the supported child evidence', () => {
  for (const suffix of ['never deployed Java to production.', 'planned to have deployed Java to production.', 'deployed Java to production.']) {
    const text = `Built Python reports; ${suffix}`;
    const data = input(text, { text: 'Python experience in production', terms: [], scope: 'production' });
    const parent = data.model!.requirements[0]!;
    parent.children = [{ ...parent, id: 'child', text: 'Python experience', terms: ['Python'], scope: undefined }];
    assert.throws(() => analyzeResume({ ...data, decisions: [{ requirementId: 'r1', status: 'supported', evidence: [{ text, start: 0, end: text.length }], note: 'Parent production proof' }] }), /evidence|support|scope|production/i, suffix);
  }
  const text = 'Deployed Python utilities to production.';
  const data = input(text, { text: 'Python experience in production', terms: [], scope: 'production' });
  const parent = data.model!.requirements[0]!;
  parent.children = [{ ...parent, id: 'child', text: 'Python experience', terms: ['Python'], scope: undefined }];
  assert.equal(analyzeResume({ ...data, decisions: [{ requirementId: 'r1', status: 'supported', evidence: [{ text, start: 0, end: text.length }], note: 'Same-child production proof' }] }).results[0]!.status, 'supported');
});
test('review cannot crop away a reversed interval from the same dated activity', () => {
  const text = 'Built Python utilities from Jan 2020 - Jan 2026 and from Jan 2025 - Jan 2023.';
  const part = 'Built Python utilities from Jan 2020 - Jan 2026';
  assert.throws(() => analyzeResume({ ...input(text, { minYears: 5, kind: 'experience' }), decisions: [{ requirementId: 'r1', status: 'supported', evidence: [{ text: part, start: 0, end: part.length }], note: 'Cropped invalid date' }] }), /date|tenure|support/i);
});

test('exposed held-out regression: explicitly unresolved personal contribution cannot be supported or cropped', () => {
  const text = "We delivered the Helm migration; the resume does not distinguish my contribution from the team's work.";
  const data = input(text, { text: 'Hands-on Helm migration experience', terms: ['Helm'] });
  assert.equal(analyzeResume(data).results[0]!.status, 'needs_review');
  for (const part of [text, 'We delivered the Helm migration']) {
    assert.throws(() => analyzeResume({ ...data, decisions: [{ requirementId: 'r1', status: 'supported', evidence: [{ text: part, start: 0, end: part.length }], note: 'Synthetic ownership probe' }] }), /evidence|support|ownership/i);
  }
  assert.equal(analyzeResume(input('We delivered the Helm migration; I built the Helm configuration.', { terms: ['Helm'] })).results[0]!.status, 'supported');
});

test('exposed held-out regressions: planned or preparing credentials cannot be reviewed as attained', () => {
  for (const [text, term] of [
    ['Certifications planned: Microsoft Certified Azure Fundamentals.', 'Microsoft Certified Azure Fundamentals'],
    ['I am preparing for the Google Cloud Professional Data Engineer certification exam.', 'Google Cloud Professional Data Engineer'],
  ]) {
    const data = input(text!, { text: `${term} certification`, terms: [term!], kind: 'credential' });
    for (const part of [text!, text!.slice(text!.indexOf(term!))]) {
      const start = text!.indexOf(part);
      assert.throws(() => analyzeResume({ ...data, decisions: [{ requirementId: 'r1', status: 'supported', evidence: [{ text: part, start, end: start + part.length }], note: 'Synthetic credential probe' }] }), /credential|support|planned/i);
    }
  }
  const text = 'I earned the Microsoft Certified Azure Fundamentals certification.';
  const data = input(text, { text: 'Microsoft Certified Azure Fundamentals certification', terms: ['Microsoft Certified Azure Fundamentals'], kind: 'credential' });
  assert.equal(analyzeResume({ ...data, decisions: [{ requirementId: 'r1', status: 'supported', evidence: [{ text, start: 0, end: text.length }], note: 'Explicitly attained credential' }] }).results[0]!.status, 'supported');
});
