import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeResume } from '../src/core/index.js';
import { fromText } from '../src/io/text.js';
import { analystResume, graduateResume } from './fixtures/ats-resumes.js';

const assess = (text: string) => analyzeResume({ document: fromText(text), asOf: '2026-10-08' }).ats;
function check(text: string, id: string) {
  const result = assess(text).checks.find(item => item.id === id);
  assert.ok(result, `Missing disclosed check: ${id}`);
  return result;
}
function activities(bullets: string[]) {
  return `Taylor Example\ntaylor@example.com | +44 7700 900125\nEXPERIENCE\nOperations Assistant | Sample Company | 2022 - Present\n${bullets.map(text => '- ' + text).join('\n')}\nEDUCATION\nDiploma in Business | Sample College | 2021\nSKILLS\nReporting, customer support, Excel\n`;
}

// Catches the former near-perfect score from a short, unquantified resume.
test('short resumes with limited measurable evidence cannot receive near-perfect readiness', () => {
  assert.ok(assess(analystResume).score! <= 90, 'allow rounding at the 90-point boundary');
  assert.ok(assess(graduateResume).score! < 85);
  assert.ok(assess(graduateResume).score! >= 75, 'projects and an international phone must still count');
});

// Catches digit-only matching and falsely lending a number to another bullet.
test('written numbers and digits receive equal measurable-detail credit', () => {
  const written = check(analystResume, 'quantified_detail');
  const digits = check(analystResume.replace('six service teams', '6 service teams').replace('four hours', '4 hours').replace('three departments', '3 departments'), 'quantified_detail');
  assert.equal(written.earned, digits.earned);
  assert.ok(written.earned! > 0 && written.earned! < written.weight);
  assert.match(written.observation, /2 of 6/);
});

test('written-number reductions receive the same achieved-outcome credit as digit reductions', () => {
  const text = activities(['Built reporting tools for service teams, reducing weekly preparation by four hours.']);
  assert.equal(check(text, 'outcomes').earned, check(text.replace('four hours', '4 hours'), 'outcomes').earned);
});

test('background wording in a profile does not create an undated activity block', () => {
  const text = activities(['Built reporting workflows for service teams using reviewed source records.']);
  const profile = text.replace('EXPERIENCE\n', 'PROFILE\nCommitted to maintaining records within established procedures for colleagues.\nEXPERIENCE\n');
  assert.equal(check(profile, 'dates').earned, check(text, 'dates').earned);
  assert.equal(check(profile, 'substantive_detail').earned, check(text, 'substantive_detail').earned);
});

test('dates, software versions, numbered labels and targets are not measurable work evidence', () => {
  const text = activities([
    'Built reporting tools using Python 3.12 for the customer support team in 2025.',
    'Maintained the spreadsheet for project 7 and documented the review process for colleagues.',
    'Planned to reduce processing time by 20 percent using a new workflow for service teams.',
    'Never managed 30 accounts for the regional sales team.',
  ]);
  assert.equal(check(text, 'quantified_detail').earned, 0);
});

test('software and standard identifiers directly preceding work nouns do not earn measurement credit', () => {
  for (const activity of [
    'Built Python 3.12 applications for the reporting team using reviewed source records.',
    'Maintained Microsoft 365 accounts for colleagues using documented support processes.',
    'Reviewed ISO 27001 reports for the compliance team using approved checklists.',
  ]) assert.equal(check(activities([activity]), 'quantified_detail').earned, 0, activity);
});

test('volunteer activities following a skills section count and retain their own missing dates', () => {
  const result = assess(graduateResume);
  assert.match(result.checks.find(c => c.id === 'substantive_detail')!.observation, /4 unique/);
  assert.match(result.checks.find(c => c.id === 'dates')!.observation, /1 of 2/);
});

test('labeled copied job descriptions do not earn measurable detail or pad the length check', () => {
  const pasted = graduateResume + '\nJOB DESCRIPTION\n' + 'Built reporting tools for 200 customers using SQL and reduced errors by 30 percent.\n'.repeat(20);
  assert.equal(check(pasted, 'quantified_detail').earned, check(graduateResume, 'quantified_detail').earned);
  assert.equal(check(pasted, 'length').earned, check(graduateResume, 'length').earned);
});

test('a full education date range cannot substitute for undated work', () => {
  const undated = analystResume.replace('January 2022 - September 2026', '').replace('March 2021 - December 2021', '').replace('Example Institute | 2021', 'Example Institute | January 2018 - December 2021');
  assert.equal(check(undated, 'dates').earned, 0);
});

test('a second undated role with ordinary title and company lines remains in the timeline denominator', () => {
  const text = activities(['Built reporting workflows for service teams using reviewed source records.'])
    .replace('EDUCATION\n', 'Reporting Assistant\nSecond Sample Company\n- Maintained reports for the operations team using checked source records.\nEDUCATION\n');
  const result = check(text, 'dates');
  assert.equal(result.earned, result.weight / 2);
  assert.match(result.observation, /1 of 2/);
});

test('action-like role titles remain headers and receive their own dates', () => {
  const text = activities(['Built reporting workflows for service teams using reviewed source records.']);
  for (const title of ['Support Engineer', 'Design Engineer', 'Process Engineer', 'Managed Services Consultant']) {
    const variant = text.replace('Operations Assistant', title);
    assert.equal(check(variant, 'dates').earned, check(text, 'dates').earned, title);
    assert.equal(check(variant, 'substantive_detail').earned, check(text, 'substantive_detail').earned, title);
  }
});

test('existing copied-section labels with descriptive suffixes stay excluded from readiness', () => {
  const copied = 'Built reporting tools for 200 customers using SQL and reduced errors by 30 percent.';
  const base = graduateResume + '\nJOB DESCRIPTION\n- ' + copied;
  for (const heading of ['JOB DESCRIPTION FOR DATA ANALYST', 'Roles I am exploring', 'Technologies mentioned in roles']) {
    const variant = base.replace('JOB DESCRIPTION\n', heading + '\n');
    assert.equal(check(variant, 'quantified_detail').earned, check(base, 'quantified_detail').earned, heading);
    assert.equal(check(variant, 'length').earned, check(base, 'length').earned, heading);
  }
});

test('calendar reporting labels do not masquerade as quantities of work', () => {
  assert.equal(check(activities(['Prepared 2025 annual reports for customers using approved financial records.']), 'quantified_detail').earned, 0);
});

test('soft-wrapped activity text preserves measurable detail and the activity denominator', () => {
  const before = activities(['Built reporting workflows for six service teams using reviewed source records, reducing preparation by four hours.']);
  const wrapped = before.replace('six service teams', 'six\nservice teams').replace('preparation by', 'preparation\nby');
  for (const id of ['quantified_detail', 'outcomes', 'substantive_detail', 'dates']) assert.equal(check(wrapped, id).earned, check(before, id).earned, id);
});

test('a dated plain activity sentence is still scored as work instead of a role header', () => {
  const text = activities(['Built reporting tools for six service teams using reviewed source data in January 2025.']).replace('\n- Built', '\nBuilt');
  assert.equal(check(text, 'quantified_detail').earned, check(text, 'quantified_detail').weight);
});

test('a date in a soft-wrapped bullet cannot supply dates to the next activity', () => {
  const text = activities([
    'Built reporting tools for six service teams using reviewed source records in January 2025.',
    'Prepared weekly reporting templates for colleagues using documented definitions.',
  ]).replace(' | 2022 - Present', '');
  const wrapped = text.replace('source records in', 'source records\nin');
  assert.equal(check(wrapped, 'dates').earned, 0);
  assert.equal(check(wrapped, 'dates').earned, check(text, 'dates').earned);
});

test('measurable detail supports professions, word numbers, percentages and amounts', () => {
  for (const text of [
    'Administer prescribed treatments for twenty patients per shift using established clinical checks.',
    'Teach literacy lessons for a class of 28 pupils using practical examples and structured discussion.',
    'Reduced invoice errors by 15% using validation checks for the finance team.',
    'Saved £2,500 annually by reconciling subscriptions for the operations team.',
    'Reduced weekly preparation by four hours using shared templates for the teaching team.',
  ]) {
    const result = check(activities([text]), 'quantified_detail');
    assert.equal(result.earned, result.weight, text);
  }
});

test('education dates do not conceal undated experience and partial role timelines earn partial credit', () => {
  const undated = analystResume.replace('January 2022 - September 2026', '').replace('March 2021 - December 2021', '');
  assert.equal(check(undated, 'dates').earned, 0);
  const mixed = analystResume.replace('March 2021 - December 2021', '');
  const partial = check(mixed, 'dates');
  assert.equal(partial.earned, partial.weight / 2);
  assert.match(partial.observation, /1 of 2/);
  const full = check(analystResume, 'dates');
  assert.equal(full.earned, full.weight);
});

test('a role date on the following line counts but a date inside a bullet cannot date the whole role', () => {
  const text = activities(['Built reporting workflows for service teams using reviewed source records.']);
  assert.equal(check(text.replace(' | 2022 - Present', '\n2022 - Present'), 'dates').earned, check(text, 'dates').weight);
  assert.equal(check(text.replace(' | 2022 - Present', '').replace('reviewed source records.', 'reviewed source records in January 2025.'), 'dates').earned, 0);
});

test('repeated bullets cannot pad a short resume into full length credit', () => {
  const line = '- Built a Python application for a volunteer library using SQLite to organize book loans and identify overdue returns.\n';
  const padded = graduateResume.replace('EDUCATION\n', line.repeat(15) + 'EDUCATION\n');
  assert.equal(check(padded, 'length').earned, check(graduateResume, 'length').earned);
  assert.ok(assess(padded).score! < assess(graduateResume).score!);
});

test('adding real quantified detail improves its check without altering contact or parsing checks', () => {
  const before = activities([
    'Managed customer accounts for the regional service team using reviewed support records.',
    'Prepared reporting templates for colleagues using documented definitions and source data.',
    'Resolved recurring invoice discrepancies with finance colleagues through reviewed reconciliation checks.',
  ]);
  const after = before.replace('customer accounts', 'twenty customer accounts').replace('recurring invoice discrepancies', 'twelve recurring invoice discrepancies');
  assert.ok(check(after, 'quantified_detail').earned! > check(before, 'quantified_detail').earned!);
  assert.ok(assess(after).score! > assess(before).score!);
  for (const id of ['email', 'phone', 'readable_text', 'file_layout']) assert.deepEqual(check(after, id), check(before, id));
});
