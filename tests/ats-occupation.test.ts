import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeResume } from '../src/core/index.js';
import { fromText } from '../src/io/text.js';
import { validQuote } from '../src/core/text.js';
import { activityResume, occupationActivities } from './fixtures/occupation-activities.js';

const assess = (text: string) => analyzeResume({ document: fromText(text), asOf: '2026-10-11' });
const check = (text: string, id: string) => assess(text).ats.checks.find(c => c.id === id)!;

// Regression: a finite software-oriented verb set silently rejected trades,
// hospitality and clinical work. Expectations are literal textual annotations.
for (const example of occupationActivities) {
  test(`${example.occupation}: recognize the stated activity '${example.text.split(' ')[0]}'`, () => {
    const text = activityResume([example.text]);
    assert.equal(check(text, 'action_language').earned, 5);
    assert.equal(check(text, 'quantified_detail').earned, example.measurement ? 10 : 0);
    assert.equal(check(text, 'outcomes').earned, example.outcome ? 5 : 0);
  });
}

test('equivalent present, past and prefaced actions retain measurement credit', () => {
  for (const text of [
    'Install 18 circuits for client sites using approved electrical drawings.',
    'Installs 18 circuits for client sites using approved electrical drawings.',
    'Installed 18 circuits for client sites using approved electrical drawings.',
    'Successfully installed 18 circuits for client sites using approved electrical drawings.',
    'I independently installed 18 circuits for client sites using approved electrical drawings.',
  ]) {
    assert.equal(check(activityResume([text]), 'action_language').earned, 5, text);
    assert.equal(check(activityResume([text]), 'quantified_detail').earned, 10, text);
  }
});

test('conventional Unicode and numbered bullets produce the same score and valid source quotes', () => {
  const text = activityResume(['Installed 18 circuits for client sites using approved electrical drawings.']);
  const baseline = assess(text);
  for (const marker of ['●', '▪', '◦', '‣', '–', '—', '1.', '1)']) {
    const variant = assess(text.replace('- Installed', marker + ' Installed'));
    assert.equal(variant.ats.score, baseline.ats.score, marker);
    for (const finding of variant.writing.observations) for (const quote of finding.evidence) assert(validQuote(variant.document.text, quote));
  }
});

test('dotted and international phone formats are equivalent contact patterns', () => {
  const text = activityResume(['Installed 18 circuits for client sites using approved electrical drawings.']);
  for (const phone of ['202.555.0168', '202-555-0168', '+44 7700 900125', '+91 98765 43210']) {
    assert.equal(check(text.replace('+1 (202) 555-0168', phone), 'phone').earned, 5, phone);
  }
});

test('conventional combined headings preserve populated section credit', () => {
  const text = activityResume(['Installed 18 circuits for client sites using approved electrical drawings.']);
  for (const heading of ['Employment Record', 'Professional Background', 'Apprenticeships']) {
    assert.equal(check(text.replace('EXPERIENCE', heading), 'experience_section').earned, 10, heading);
  }
  for (const heading of ['Education & Certifications', 'Licenses and Training', 'Education / Qualifications']) {
    assert.equal(check(text.replace('EDUCATION', heading), 'education_section').earned, 5, heading);
  }
  assert.equal(check(text.replace('SKILLS', 'Tools & Technologies'), 'skills_section').earned, 5);
});

test('safe negated outcomes do not erase completed work', () => {
  for (const text of [
    'Installed 18 circuits for client sites without incidents during the handover.',
    'Completed 24 inspections for client sites with no recordable injuries.',
    'Maintained six machines for the workshop without unplanned downtime.',
  ]) {
    assert.equal(check(activityResume([text]), 'action_language').earned, 5, text);
    assert.equal(check(activityResume([text]), 'quantified_detail').earned, 10, text);
  }
});

test('negative or future clauses cannot lend quantities to affirmative work', () => {
  for (const text of [
    'Installed circuits for client sites but never supervised 20 apprentices.',
    'Installed circuits for client sites and plan to train 20 apprentices.',
    'Installed circuits for client sites; did not complete 24 inspections.',
    'Never installed 18 circuits for client sites using electrical drawings.',
    'Planning to install 18 circuits for client sites using electrical drawings.',
  ]) assert.equal(check(activityResume([text]), 'quantified_detail').earned, 0, text);
});

test('trade model numbers, certification identifiers and reporting years do not earn measurement credit', () => {
  for (const text of [
    'Installed model 240 circuits for client sites using approved electrical drawings.',
    'Completed BS 7671 inspections for client sites using the approved safety checklist.',
    'Completed 2025 annual inspections for client sites using approved safety records.',
    'Calibrated version 2 machines for the workshop using the approved test procedure.',
  ]) assert.equal(check(activityResume([text]), 'quantified_detail').earned, 0, text);
});

test('measurement patterns accept scale qualifiers without rewarding an unsupported number', () => {
  for (const phrase of ['120+ circuits', 'over 120 circuits', 'one hundred circuits', 'twenty-four circuits', '1.5 km of cable']) {
    assert.equal(check(activityResume([`Installed ${phrase} for client sites using approved electrical drawings.`]), 'quantified_detail').earned, 10, phrase);
  }
});

test('action-like profile and education prose cannot create extra undated work blocks', () => {
  const text = activityResume(['Installed 18 circuits for client sites using approved electrical drawings.']);
  const variant = text.replace('Practical experience working with colleagues through documented processes and reviewed source records.',
    'Uses practical examples and reviewed source records to communicate clearly with colleagues.')
    .replace('Diploma in Professional Practice | Fictional College | 2021',
      'Completed twenty training workshops through the professional diploma at Fictional College in 2021.');
  for (const id of ['dates', 'substantive_detail', 'action_language', 'quantified_detail'])
    assert.equal(check(variant,id).earned,check(text,id).earned,id);
});

test('proofreading recognizes the same trade actions as the score', () => {
  const analysis = assess(activityResume(['Installed 18 circuits for client sites using approved electrical drawings.']));
  assert.equal(analysis.diagnostics.text.bullets[0]!.startsWithAction,true);
  assert.equal(analysis.diagnostics.text.bullets[0]!.tense,'past');
});

test('shared future and denied scope persists across coordinated activities', () => {
  for (const activity of [
    'Will install circuits for client sites and train 20 apprentices.',
    'Plan to install circuits for client sites and train 20 apprentices.',
    'Never installed circuits for client sites and supervised 20 apprentices.',
    'Did not install circuits for client sites and supervised 20 apprentices.',
    'Installed circuits for client sites but never supervised apprentices and managed 20 projects.',
  ]) {
    assert.equal(check(activityResume([activity]),'quantified_detail').earned,0,activity);
    assert.equal(check(activityResume([activity]),'outcomes').earned,0,activity);
    if (!activity.startsWith('Installed')) assert.equal(check(activityResume([activity]),'action_language').earned,0,activity);
  }
});

test('a separate affirmative contrast can establish work after a denied claim', () => {
  const text = activityResume(['Never installed circuits for client sites but supervised two apprentices in the workshop.']);
  assert.equal(check(text,'action_language').earned,5);
  assert.equal(check(text,'quantified_detail').earned,10);
});

test('purpose quantities and adjective-only improvements are not achieved results', () => {
  for (const activity of [
    'Built reporting tools to cut preparation by 20 percent for the operations team.',
    'Installed circuits to reduce downtime by two hours for the workshop.',
    'Created a checklist with a goal to save 30 hours for the operations team.',
    'Installed circuits for client sites with the aim of training 20 apprentices.',
    'Installed circuits for client sites with a goal of training 20 apprentices.',
    'Installed circuits for client sites with the intention of training 20 apprentices.',
    'Installed circuits for client sites with anticipated savings of 20 percent.',
    'Installed circuits for client sites to ensure service was restored for 20 customers.',
  ]) {
    assert.equal(check(activityResume([activity]),'action_language').earned,5,activity);
    assert.equal(check(activityResume([activity]),'outcomes').earned,0,activity);
    assert.equal(check(activityResume([activity]),'quantified_detail').earned,0,activity);
  }
  assert.equal(check(activityResume(['Reviewed records for improved accuracy in the finance reporting process.']),'outcomes').earned,0);
});

test('genuine earlier scale and an explicit causal achieved outcome retain credit', () => {
  const text = activityResume(['Built dashboards for twenty teams to cut preparation time by 20 percent.']);
  assert.equal(check(text,'quantified_detail').earned,10);
  assert.equal(check(text,'outcomes').earned,0);
  assert.equal(check(activityResume(['Built a reporting tool that reduced errors for the finance team.']),'outcomes').earned,5);
});

test('coordinated purposes and subordinate modal results cannot lend measurement credit', () => {
  for (const activity of [
    'Built reporting tools to cut preparation time by 20 percent but support 30 clients.',
    'Designed a tool that could support 20 clients through the approved workflow.',
    'Designed a tool that will support 20 clients through the approved workflow.',
    'Built a tool that would save 20 hours for the reporting team.',
  ]) {
    assert.equal(check(activityResume([activity]),'action_language').earned,5,activity);
    assert.equal(check(activityResume([activity]),'quantified_detail').earned,0,activity);
    assert.equal(check(activityResume([activity]),'outcomes').earned,0,activity);
  }
  assert.equal(check(activityResume(['Built tools for twenty teams that could support additional clients.']),'quantified_detail').earned,10);
  assert.equal(check(activityResume(['Built reporting tools to cut preparation time but supported 30 clients through the existing process.']),'quantified_detail').earned,10);
});

test('academic background remains education instead of measurable work experience', () => {
  const text = activityResume(['Installed circuits for client sites using approved electrical drawings.']);
  const variant = text.replace('EDUCATION','Academic Background').replace('Diploma in Professional Practice | Fictional College | 2021',
    'Completed twenty training workshops through the professional diploma at Fictional College in 2021.');
  assert.equal(check(variant,'education_section').earned,5);
  assert.equal(check(variant,'dates').earned,5);
  assert.equal(check(variant,'quantified_detail').earned,0);
  assert.match(check(variant,'substantive_detail').observation,/1 unique/);
});

test('network generations, screen resolution and month-year labels are not quantities of work', () => {
  for (const activity of [
    'Installed 5G devices for customer sites using approved technical procedures.',
    'Installed 4K panels for customer sites using approved technical procedures.',
    'Completed March 2025 safety inspections for client sites using approved records.',
    'Completed 2025 safety inspections for client sites using approved records.',
  ]) assert.equal(check(activityResume([activity]),'quantified_detail').earned,0,activity);
  assert.equal(check(activityResume(['Installed 120m of cable for client sites using approved electrical drawings.']),'quantified_detail').earned,10);
});

test('expanded diagnostics preserve already recognized scope and reading actions', () => {
  for (const activity of ['Scoped two projects for the community team using the agreed delivery brief.',
    'Read technical drawings for the workshop using the approved review checklist.'])
    assert.equal(assess(activityResume([activity])).diagnostics.text.bullets[0]!.startsWithAction,true,activity);
  assert.equal(assess(activityResume(['Read technical drawings for the workshop using the approved review checklist.'])).diagnostics.text.bullets[0]!.tense,'unknown');
});

test('birth dates and calendar dates in the opening area cannot substitute for a phone', () => {
  const text = activityResume(['Installed 18 circuits for client sites using approved electrical drawings.']);
  for (const candidate of ['Date of birth 12.05.1997','DOB: 12-05-1997','12/05/1997','2022 - 2026','Date of birth 1997.12.21','DOB: 1997-12-21'])
    assert.equal(check(text.replace('+1 (202) 555-0168',candidate),'phone').earned,0,candidate);
});
