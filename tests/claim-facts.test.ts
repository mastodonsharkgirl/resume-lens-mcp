import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeResume } from '../src/core/index.js';
import { fromText } from '../src/io/text.js';
import { canonicalModel } from '../src/validation.js';
import type { AnalyzeInput, Requirement } from '../src/types.js';

function input(text: string, term: string, kind: Requirement['kind'] = 'skill'): AnalyzeInput {
  const jd = `${term} ${kind === 'credential' ? 'certification' : 'experience'}`;
  const requirement: Requirement = { id: 'r1', text: jd, source: { text: jd, start: 0, end: jd.length, line: 1 }, importance: 'required', horizon: 'entry', terms: [term], operator: 'all', kind, critical: false, requiresReview: false };
  return { document: { ...fromText(text), readiness: 'ready' }, model: canonicalModel({ id: '', hash: '', jdHash: '', jdText: jd, requirements: [requirement], excluded: [], warnings: [], reviewed: true }), textReviewed: true, asOf: '2026-10-14' };
}
function reviewed(data: AnalyzeInput, part = data.document.text) {
  const start = data.document.text.indexOf(part);
  assert.ok(start >= 0);
  return analyzeResume({ ...data, decisions: [{ requirementId: 'r1', status: 'supported', evidence: [{ text: part, start, end: start + part.length }], note: 'Synthetic ownership and attainment check' }] });
}

for (const [name, text, term] of [
  ['v2 personal contribution unknown', 'We implemented Flink in the reporting stack; which parts I personally handled is unknown.', 'Flink'],
  ['unrecorded personal duties', 'We deployed Redis to production; my implementation responsibilities were not recorded.', 'Redis'],
  ['unclear role', 'We built RabbitMQ integrations; my role remains unclear.', 'RabbitMQ'],
  ['unassigned collective work', 'We delivered a Druid pipeline; the record does not identify who performed the work.', 'Druid'],
]) {
  test(`ownership facts: ${name}`, () => {
    const data = input(text!, term!);
    assert.equal(analyzeResume(data).results[0]!.status, 'needs_review');
    assert.throws(() => reviewed(data), /evidence|ownership|support/i);
    assert.throws(() => reviewed(data, text!.split(';')[0]), /evidence|ownership|support/i);
  });
}

for (const [name, text, term] of [
  ['v2 future study plan', 'My study plan includes earning the ITIL Foundation certification next year.', 'ITIL Foundation'],
  ['v2 colleague earned credential', "My colleague earned the Certified Kubernetes Administrator certification; I organised the team's celebration.", 'Certified Kubernetes Administrator'],
  ['possessive coworker credential', "My coworker’s AWS Solutions Architect certification was renewed this month.", 'AWS Solutions Architect'],
  ['third-party credential subject', 'Our teammate holds the PRINCE2 Practitioner certification.', 'PRINCE2 Practitioner'],
  ['future award', 'I will receive the Azure Administrator certification next month.', 'Azure Administrator'],
  ['exam registration', 'I registered for the Salesforce Administrator certification exam.', 'Salesforce Administrator'],
  ['preparation course', 'I completed a preparation course for the Scrum Master certification.', 'Scrum Master'],
  ['credential declaration limited afterward', 'I earned the Azure Fundamentals certification; the certification has since expired.', 'Azure Fundamentals'],
  ['credential denied afterward', 'I attended a PRINCE2 Practitioner preparation class, but I have not earned the credential.', 'PRINCE2 Practitioner'],
]) {
  test(`credential facts reject: ${name}`, () => {
    const data = input(text!, term!, 'credential');
    assert.notEqual(analyzeResume(data).results[0]!.status, 'supported');
    assert.throws(() => reviewed(data), /credential|evidence|support|conflict/i);
    assert.throws(() => reviewed(data, term!), /credential|evidence|support|conflict/i);
  });
}

for (const text of [
  'I earned the Salesforce Administrator certification.',
  'Earned the Salesforce Administrator certification in 2024.',
  'I am a certified Salesforce Administrator.',
  'Certifications\nSalesforce Administrator certification',
  'I hold the Salesforce Administrator certification; I plan to study Java next year.',
  'My colleague earned an Azure certification. I earned the Salesforce Administrator certification.',
]) {
  test(`credential positive control: ${text}`, () => {
    const data = input(text, 'Salesforce Administrator', 'credential');
    assert.equal(analyzeResume(data).results[0]!.status, 'needs_review');
    assert.equal(reviewed(data).results[0]!.status, 'supported');
  });
}

test('unresolved collective work does not poison a separate personally owned activity', () => {
  const text = 'We built a Redis service; my role remains unclear. I built Python reconciliation scripts.';
  assert.equal(analyzeResume(input(text, 'Python')).results[0]!.status, 'supported');
  assert.equal(reviewed(input(text, 'Python')).results[0]!.status, 'supported');
});
test('ordinary collective activity remains usable when no individual-ownership disclaimer is supplied', () => {
  assert.equal(analyzeResume(input('We built Python reconciliation scripts.', 'Python')).results[0]!.status, 'supported');
});

test('changed actor in coordinated credential claims cannot borrow earlier candidate attainment', () => {
  const text = 'I earned an Azure certification and my colleague earned the Salesforce Administrator certification.';
  const data = input(text, 'Salesforce Administrator', 'credential');
  assert.throws(() => reviewed(data), /credential|support|evidence/i);
  assert.throws(() => reviewed(data, 'Salesforce Administrator'), /credential|support|evidence/i);
  assert.equal(reviewed(input(text, 'Azure', 'credential')).results[0]!.status, 'supported');
});
test('an explicit credential validity qualifier on the next line governs the named claim', () => {
  const text = 'I earned the Salesforce Administrator certification.\nThe certification has expired.';
  const data = input(text, 'Salesforce Administrator', 'credential');
  assert.equal(analyzeResume(data).results[0]!.status, 'conflicts');
  assert.throws(() => reviewed(data), /credential|support|conflict/i);
  assert.throws(() => reviewed(data, text.split('\n')[0]), /credential|support|conflict/i);
});
test('expected award in a credential section is not a current credential declaration', () => {
  const text = 'Certifications\nSalesforce Administrator certification (expected 2027)';
  const data = input(text, 'Salesforce Administrator', 'credential');
  assert.throws(() => reviewed(data), /credential|support|evidence/i);
});
test('a limitation on a coworkers role does not erase explicit personal activity', () => {
  const text = 'I built Python reports. My colleague’s role is unclear.';
  assert.equal(analyzeResume(input(text, 'Python')).results[0]!.status, 'supported');
  assert.equal(reviewed(input(text, 'Python')).results[0]!.status, 'supported');
});
