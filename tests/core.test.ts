import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { analyzeResume, compareAnalyses, prepareRequirements } from '../src/core/index.js';
import { validateRequirements } from '../src/validation.js';
import type { AnalyzeInput, Quote, Requirement, RequirementModel, ResumeDocument } from '../src/types.js';

const hash = (value: string) => createHash('sha256').update(value).digest('hex');
function document(text: string): ResumeDocument {
  return { id: `doc-${hash(text)}`, name: 'synthetic.txt', kind: 'text', hash: hash(text), text,
    spans: [], readiness: 'ready', warnings: [], stats: { bytes: Buffer.byteLength(text), characters: text.length }, origin: 'original' };
}
function quote(text: string, part = text): Quote {
  const start = text.indexOf(part); return { start, end: start + part.length, text: part };
}
function req(term: string, changes: Partial<Requirement> = {}): Requirement {
  return { id: term.toLowerCase().replace(/\W+/g, '-'), text: `${term} experience`, source: quote(`${term} experience`),
    importance: 'required', horizon: 'entry', critical: false, kind: 'skill', terms: [term], operator: 'all', requiresReview: false, ...changes };
}
function model(requirements: Requirement[], reviewed = true): RequirementModel {
  const jdText = requirements.map(r => r.text).join('\n');
  let cursor = 0;
  function anchor(r: Requirement, source: Quote): Requirement { return { ...r, source, ...(r.children ? { children: r.children.map(child => anchor(child, source)) } : {}) }; }
  const anchored = requirements.map(r => { const source = { start: cursor, end: cursor + r.text.length, text: r.text }; cursor += r.text.length + 1; return anchor(r, source); });
  return { id: 'reviewed-test', hash: hash(JSON.stringify(anchored)), jdText, jdHash: hash(jdText), requirements: anchored, excluded: [], warnings: [], reviewed };
}
function analyze(text: string, requirements?: Requirement[], extras: Partial<AnalyzeInput> = {}) {
  return analyzeResume({ document: document(text), ...(requirements ? { model: model(requirements) } : {}), asOf: '2026-10-08', textReviewed: true, ...extras });
}

test('draft preparation preserves unknown clauses and source offsets', () => {
  const jd = 'Required qualifications:\n- SQL experience\n- Make purple widgets sing\nPreferred:\n- Python experience';
  const result = prepareRequirements(jd);
  assert.equal(result.requirements.length, 3);
  assert.deepEqual(result.requirements.map(r => r.importance), ['required', 'required', 'preferred']);
  assert.ok(result.requirements[1]!.requiresReview);
  for (const r of result.requirements) assert.equal(jd.slice(r.source.start, r.source.end), r.source.text);
  assert.equal(result.reviewed, false);
});

test('long unknown JD clauses remain intact and produce service-compatible review placeholders', () => {
  const clause = 'Contribute thoughtful facilitation material for onboarding workshops, maintaining a welcoming classroom environment, adapting discussion exercises to participant needs, and documenting recurring questions for future sessions.';
  for (const content of [clause, `Professional facilitation certification covering ${clause.toLowerCase()}`]) {
    const jd = `Required:\n${content}`;
    const draft = prepareRequirements(jd);
    const requirement = draft.requirements[0]!;
    assert.deepEqual(requirement.terms, []);
    assert.equal(requirement.requiresReview, true);
    assert.equal(requirement.text, content);
    assert.equal(jd.slice(requirement.source.start, requirement.source.end), content);
    assert.ok(draft.requirements.every(r => r.terms.every(term => term.length <= 150)));
    assert.doesNotThrow(() => validateRequirements(draft.requirements, jd));
  }
});

test('future learning, examples and ambiguous grouping stay visible in the draft', () => {
  const result = prepareRequirements('Required:\nProgramming experience\nAgent frameworks (e.g., LangChain)\nSQL/Python/data analytics\nCourse Ramp & Subject Areas (within First Year):\nData Cloud\nRevenue Cloud\nBenefits:\nLunch and transport');
  const byText = (text: string) => result.requirements.find(r => r.text === text)!;
  assert.equal(byText('Programming experience').importance, 'required');
  assert.ok(!byText('Agent frameworks (e.g., LangChain)').terms.includes('LangChain'));
  assert.equal(byText('SQL/Python/data analytics').requiresReview, true);
  assert.equal(byText('Data Cloud').horizon, 'future');
  assert.equal(byText('Revenue Cloud').horizon, 'future');
  assert.equal(byText('Lunch and transport').importance, 'unclassified');
});

test('machine learning and learning mindset remain entry requirements without explicit future context', () => {
  for (const text of ['Required: machine learning experience', 'Required: deep learning experience', 'Required: continuous learning mindset']) {
    const requirement = prepareRequirements(text).requirements[0]!;
    assert.equal(requirement.importance, 'required');
    assert.equal(requirement.horizon, 'entry');
  }
  for (const text of ['You will learn Data Cloud within your first year.', 'Learning Data Cloud after joining', 'After joining, learn Data Cloud.']) {
    assert.equal(prepareRequirements(text).requirements[0]!.horizon, 'future');
  }
});

test('confirmed extraction stays ready while unresolved evidence makes the analysis a draft', () => {
  const result = analyze('Used SQL to reconcile invoices.', [req('SQL'), req('Python', { requiresReview: true })]);
  assert.equal(result.readiness, 'ready');
  assert.equal(result.state, 'draft');
  assert.equal(result.coverage.required.unresolved, 1);
  assert.equal(analyze('Used SQL to reconcile invoices.', [req('SQL')], { textReviewed: false }).readiness, 'review_needed');
  const uncertainDocument = { ...document('Used SQL to reconcile invoices.'), readiness: 'review_needed' as const };
  assert.equal(analyze(uncertainDocument.text, [req('SQL')], { document: uncertainDocument }).readiness, 'review_needed');
});

test('required coverage includes missing and unknown groups; preferred cannot compensate', () => {
  const result = analyze('Used SQL to reconcile invoices for finance.\nBuilt Python scripts for reporting.', [req('SQL'), req('Java'), req('Kubernetes', { requiresReview: true }), req('Python', { importance: 'preferred' })]);
  assert.deepEqual(result.coverage.required, { supported: 1, total: 3, percent: 100 / 3, unresolved: 1 });
  assert.equal(result.coverage.preferred.percent, 100);
  assert.equal(result.coverage.weightedPercent, 100 * 3 / 7);
  assert.notEqual(result.state, 'all_required_evidenced');
});

test('no JD and empty requirements produce null role coverage', () => {
  const noJd = analyze('Built SQL reports for finance.');
  assert.equal(noJd.state, 'no_jd');
  assert.equal(noJd.coverage.required.percent, null);
  assert.equal(noJd.coverage.weightedPercent, null);
  const empty = analyze('Built SQL reports.', []);
  assert.equal(empty.coverage.required.percent, null);
  assert.notEqual(empty.state, 'all_required_evidenced');
});

test('blocked extraction produces null coverage even with a JD', () => {
  const doc = { ...document(''), readiness: 'blocked' as const };
  const result = analyze('', [req('SQL')], { document: doc });
  assert.equal(result.state, 'blocked');
  assert.equal(result.coverage.required.percent, null);
});

test('whole-term matching keeps Java distinct from JavaScript', () => {
  const result = analyze('Built JavaScript dashboards for operations.', [req('Java'), req('JavaScript')]);
  assert.equal(result.results[0]!.status, 'not_evidenced');
  assert.equal(result.results[1]!.status, 'supported');
});

test('approved CRM alias supports literal activity with exact original evidence', () => {
  const text = 'Experience\nImplemented CRM workflows for account managers.';
  const result = analyze(text, [req('customer relationship management')]);
  assert.equal(result.results[0]!.status, 'supported');
  const evidence = result.results[0]!.evidence[0]!;
  assert.equal(text.slice(evidence.start, evidence.end), evidence.text);
  assert.equal(evidence.line, 2);
});

for (const text of ['No professional SQL experience.', 'Never used SQL for reporting.', 'I have not used SQL.', 'Built dashboards without SQL.']) {
  test(`negated evidence cannot support SQL: ${text}`, () => {
    const result = analyze(text, [req('SQL')]);
    assert.equal(result.results[0]!.status, 'conflicts');
    assert.equal(result.coverage.required.percent, 0);
  });
}

test('ambiguous negation needs review and a contradictory positive cannot erase a limitation', () => {
  assert.equal(analyze('Not only SQL but Python was used for reporting.', [req('SQL')]).results[0]!.status, 'needs_review');
  assert.equal(analyze('No SQL experience.\nUsed SQL to build reports.', [req('SQL')]).results[0]!.status, 'conflicts');
});

test('skill padding and irrelevant copied requirements do not establish experience', () => {
  const padded = analyze(`Skills: ${'SQL Python '.repeat(30)}\nJob requirements:\nUsed SQL to deliver reports.`, [req('SQL')]);
  assert.equal(padded.results[0]!.status, 'mentioned_only');
  assert.equal(padded.coverage.required.percent, 0);
  assert.equal(analyze('Technologies mentioned in roles I am exploring: SQL Python', [req('SQL')]).results[0]!.status, 'not_evidenced');
});

test('short skill mentions shared with the JD remain visible without earning credit', () => {
  for (const text of ['SKILLS\nPython', 'Python']) {
    const result = analyze(text, [req('Python')]);
    assert.equal(result.results[0]!.status, 'mentioned_only');
    assert.equal(result.results[0]!.evidence[0]!.text, 'Python');
    assert.equal(result.coverage.required.percent, 0);
  }
  const copiedActivity = analyze('Built Python reporting tools.', [req('Python', { text: 'Built Python reporting tools.' })]);
  assert.equal(copiedActivity.coverage.required.percent, 0);
  assert.equal(copiedActivity.results[0]!.status, 'not_evidenced');
});

test('learning and planned work remain incomplete', () => {
  for (const text of ['Learning SQL to build reports.', 'Plan to use SQL for reporting.', 'Hope to build Python applications.']) {
    assert.notEqual(analyze(text, [req(text.includes('Python') ? 'Python' : 'SQL')]).results[0]!.status, 'supported');
  }
});

test('completed machine learning and deep learning work remain affirmative evidence', () => {
  for (const field of ['machine learning', 'deep learning']) {
    const result = analyze(`Built ${field} models for invoice categorization.`, [req(field)]);
    assert.equal(result.results[0]!.status, 'supported');
    assert.equal(result.writing.actionPercent, 100);
  }
});

test('current learning and aspiration still cannot establish completed learning-field work', () => {
  for (const [text, term] of [
    ['Currently learning Python to build reports.', 'Python'],
    ['Aspiring to build Python applications.', 'Python'],
    ['Learning machine learning to build models.', 'machine learning'],
    ['Aspiring deep learning engineer; built plans for future models.', 'deep learning'],
  ]) {
    const result = analyze(text!, [req(term!)]);
    assert.notEqual(result.results[0]!.status, 'supported');
  }
});

test('AND and OR count once per group and preserve child proof', () => {
  const terms = [req('SQL'), req('Python')];
  const result = analyze('Used SQL to reconcile payments.', [req('AND', { terms: [], children: terms, operator: 'all' }), req('OR', { terms: [], children: terms.map(r => ({ ...r, id: `or-${r.id}` })), operator: 'any' })]);
  assert.deepEqual(result.results.map(r => r.status), ['partial', 'supported']);
  assert.equal(result.coverage.required.total, 2);
  assert.equal(result.coverage.required.percent, 50);
  assert.equal(result.results[0]!.children!.length, 2);
});

test('nested groups retain AND outside OR and future groups do not enter denominators', () => {
  const inner = req('analytics-choice', { terms: ['SQL', 'Python'], operator: 'any' });
  const group = req('nested', { terms: [], operator: 'all', children: [inner, req('lending')] });
  const result = analyze('Built Python reports for finance.', [group, req('Tableau', { horizon: 'future' })]);
  assert.equal(result.results[0]!.status, 'partial');
  assert.equal(result.coverage.required.total, 1);
});

test('simple leaf OR alternatives need only one qualifying activity', () => {
  const result = analyze('Built Python automation for the operations team.', [req('analytics', { terms: ['SQL', 'Python', 'data analytics'], operator: 'any' })]);
  assert.equal(result.results[0]!.status, 'supported');
});

test('prototype and aspirational AI do not establish production delivery', () => {
  const requirement = req('AI', { kind: 'delivery', scope: 'production', critical: true, requiresReview: true });
  assert.notEqual(analyze('Built an AI prototype for lending.', [requirement]).results[0]!.status, 'supported');
  assert.notEqual(analyze('Plan to ship AI agents next year.', [requirement]).results[0]!.status, 'supported');
  assert.equal(analyze('Deployed AI agents to production for customers.', [requirement]).results[0]!.status, 'needs_review');
});

test('credentials remain reviewable even when the exact credential is listed', () => {
  const result = analyze('Certifications\nSalesforce Administrator certification', [req('Salesforce Administrator', { kind: 'credential', critical: true })]);
  assert.equal(result.results[0]!.status, 'needs_review');
  assert.equal(result.readiness, 'ready');
  assert.equal(result.state, 'draft');
});

test('scoped tenure cannot borrow years from unrelated employment', () => {
  const requirement = req('product management', { kind: 'experience', minYears: 6, critical: true });
  const result = analyze('Operations Manager | Jan 2016 - Jan 2025\nProduct Manager | Jan 2025 - Sep 2026', [requirement]);
  assert.equal(result.results[0]!.status, 'partial');
  assert.match(result.results[0]!.explanation, /1\.6|1\.7/);
});

test('overlapping qualifying intervals are unioned instead of doubled', () => {
  const requirement = req('product management', { kind: 'experience', minYears: 3 });
  const result = analyze('Product Manager | Jan 2022 - Jan 2024\nProduct Manager | Jan 2022 - Jan 2024', [requirement]);
  assert.equal(result.results[0]!.status, 'partial');
  assert.match(result.results[0]!.explanation, /2\.0/);
});

test('year-only dates use conservative bounds and missing activity dates stay unknown', () => {
  const years = analyze('Product Manager | 2020 - 2026', [req('product management', { kind: 'experience', minYears: 6 })]);
  assert.equal(years.results[0]!.status, 'needs_review');
  const noDates = analyze('Product Manager | Jan 2020 - Jan 2026\nBuilt AI agents for lending.', [req('AI', { kind: 'experience', minYears: 3 })]);
  assert.equal(noDates.results[0]!.status, 'needs_review');
  assert.match(noDates.results[0]!.explanation, /dates|dated/i);
});

test('frozen as-of applies to present roles and duration requires human review', () => {
  const result = analyze('Product Manager | Jan 2020 - Present', [req('product management', { kind: 'experience', minYears: 6 })]);
  assert.equal(result.results[0]!.status, 'needs_review');
  assert.match(result.results[0]!.explanation, /6\.7|6\.8/);
});

test('writing excludes duplicates and does not reward targets, managed money or prototypes as outcomes', () => {
  const result = analyze('Experience\n- Managed a $5 million client portfolio.\n- Targeted a 30% reduction in handling time.\n- Built an AI prototype for 500 target users.\n- Reduced handling time by 30% in a pilot.\n- Reduced handling time by 30% in a pilot.');
  assert.equal(result.writing.total, 4);
  assert.equal(result.writing.outcomePercent, 25);
  assert.ok(result.writing.observations.some(o => o.code === 'DUPLICATE_STATEMENT'));
});

test('writing recognizes qualitative achieved outcomes without inventing numbers', () => {
  const result = analyze('Eliminated duplicate invoice entry for the finance team.');
  assert.equal(result.writing.outcomePercent, 100);
});

test('reviewed evidence carries visible provenance, note, and valid exact quotation', () => {
  const text = 'Deployed AI agents to production for customers.';
  const requirement = req('AI', { kind: 'delivery', scope: 'production', critical: true, requiresReview: true });
  const result = analyze(text, [requirement], { decisions: [{ requirementId: requirement.id, status: 'supported', evidence: [quote(text)], note: 'Confirmed production statement and scope.' }] });
  assert.equal(result.results[0]!.status, 'supported');
  assert.equal(result.results[0]!.origin, 'user_review');
  assert.match(result.results[0]!.explanation, /Confirmed production statement/);
});

test('review cannot manufacture support from invalid offsets, negation, or prototypes', () => {
  const requirement = req('AI', { kind: 'delivery', scope: 'production', requiresReview: true });
  for (const text of ['Never deployed AI to production.', 'Built an AI prototype.']) {
    assert.throws(() => analyze(text, [requirement], { decisions: [{ requirementId: requirement.id, status: 'supported', evidence: [quote(text)], note: 'Approved' }] }), /evidence|support|prototype|negat/i);
  }
  assert.throws(() => analyze('Used SQL to build reports.', [req('SQL')], { decisions: [{ requirementId: 'sql', status: 'supported', evidence: [{ start: 99, end: 102, text: 'SQL' }], note: 'Approved' }] }), /quote|span|evidence/i);
});

test('user review cannot assert three years from two dated years', () => {
  const text = 'Product Manager | Jan 2022 - Jan 2024';
  const requirement = req('product management', { kind: 'experience', minYears: 3 });
  assert.throws(() => analyze(text, [requirement], { decisions: [{ requirementId: requirement.id, status: 'supported', evidence: [quote(text)], note: 'Approved' }] }), /duration|tenure|years|support/i);
});

test('identical frozen inputs yield identical analyses and comparisons reject settings changes', () => {
  const before = analyze('Skills: SQL', [req('SQL')]);
  const after = analyze('Used SQL to build finance reports.', [req('SQL')]);
  assert.deepEqual(after, analyze('Used SQL to build finance reports.', [req('SQL')]));
  assert.equal(compareAnalyses(before, after).requiredDelta, 100);
  const changedDate = analyze('Used SQL to build finance reports.', [req('SQL')], { asOf: '2026-10-09' });
  assert.equal(compareAnalyses(before, changedDate).comparable, false);
  assert.equal(compareAnalyses(before, changedDate).requiredDelta, null);
  const changedModel = analyze('Used SQL to build finance reports.', [req('SQL'), req('Python')]);
  assert.equal(compareAnalyses(before, changedModel).comparable, false);
});

test('keyword repetition cannot improve coverage and evidence locators stay exact', () => {
  const a = analyze('Skills: SQL', [req('SQL')]);
  const b = analyze(`Skills: ${'SQL '.repeat(100)}`, [req('SQL')]);
  assert.equal(compareAnalyses(a, b).requiredDelta, 0);
  for (const r of b.results) for (const q of r.evidence) assert.equal(b.document.text.slice(q.start, q.end), q.text);
});

test('semicolon-separated clauses retain each distinct activity and its quote', () => {
  const result = analyze('Used SQL to reconcile invoices; Built Python scripts for finance.', [req('SQL'), req('Python')]);
  assert.deepEqual(result.results.map(r => r.status), ['supported', 'supported']);
});

test('a reviewed AND mapping cannot borrow activity from another listed term', () => {
  const text = 'Skills: SQL\nExperience\nBuilt Python scripts for finance.';
  const requirement = req('tools', { terms: ['SQL', 'Python'], operator: 'all' });
  assert.throws(() => analyze(text, [requirement], { decisions: [{ requirementId: requirement.id, status: 'supported', evidence: [quote(text, 'SQL'), quote(text, 'Built Python scripts for finance.')], note: 'Confirmed both' }] }), /activity|support|evidence/i);
});

test('a reviewed quote cannot crop the entire action away or hide a negation', () => {
  for (const text of ['Used SQL to reconcile invoices.', 'Never used SQL to reconcile invoices.']) {
    assert.throws(() => analyze(text, [req('SQL')], { decisions: [{ requirementId: 'sql', status: 'supported', evidence: [quote(text, 'SQL')], note: 'Confirmed' }] }), /activity|support|evidence/i);
  }
});

test('review cannot establish a current credential from an expired or in-progress statement', () => {
  const requirement = req('Salesforce Administrator', { kind: 'credential', critical: true });
  for (const text of ['Salesforce Administrator certification expired in 2020.', 'Salesforce Administrator certification in progress.']) {
    assert.throws(() => analyze(text, [requirement], { decisions: [{ requirementId: requirement.id, status: 'supported', evidence: [quote(text)], note: 'Confirmed current' }] }), /credential|support|evidence/i);
  }
});

test('review-state and decision changes produce different immutable analysis IDs', () => {
  const text = 'Used SQL to reconcile invoices.';
  const unreviewed = analyze(text, [req('SQL')], { textReviewed: false });
  const reviewed = analyze(text, [req('SQL')]);
  assert.notEqual(unreviewed.id, reviewed.id);
  const inputModel = model([req('SQL')]);
  const frozen = analyze(text, undefined, { model: inputModel });
  inputModel.requirements[0]!.terms[0] = 'Java';
  assert.equal(frozen.model!.requirements[0]!.terms[0], 'SQL');
});

test('unknown inside an incomplete AND remains in the unresolved count', () => {
  const requirement = req('group', { terms: [], children: [req('SQL'), req('Python', { requiresReview: true })] });
  const result = analyze('Used SQL to reconcile invoices.', [requirement]);
  assert.equal(result.results[0]!.status, 'partial');
  assert.equal(result.coverage.required.unresolved, 1);
});

test('reviewed tenure can support adequate separate intervals but rejects impossible dates', () => {
  const text = 'Product Manager | Jan 2020 - Jan 2022\nProduct Manager | Jan 2023 - Jan 2025';
  const requirement = req('product management', { minYears: 3, kind: 'experience' });
  const result = analyze(text, [requirement], { decisions: [{ requirementId: requirement.id, status: 'supported', evidence: [quote(text, 'Product Manager | Jan 2020 - Jan 2022'), quote(text, 'Product Manager | Jan 2023 - Jan 2025')], note: 'Confirmed qualifying role dates' }] });
  assert.equal(result.results[0]!.status, 'supported');
  const impossible = 'Product Manager | Jan 2025 - Jan 2020';
  assert.throws(() => analyze(impossible, [requirement], { decisions: [{ requirementId: requirement.id, status: 'supported', evidence: [quote(impossible)], note: 'Confirmed' }] }), /duration|tenure|years|support/i);
});

test('page locators use half-open source spans and DOCX never invents pages', () => {
  const text = 'Experience\nUsed SQL to reconcile invoices.';
  const secondPage = text.indexOf('Used');
  const doc = { ...document(text), kind: 'pdf' as const, spans: [{ start: 0, end: secondPage, text: text.slice(0, secondPage), page: 1 }, { start: secondPage, end: text.length, text: text.slice(secondPage), page: 2 }] };
  const pdf = analyze(text, [req('SQL')], { document: doc });
  assert.equal(pdf.results[0]!.evidence[0]!.page, 2);
  const docx = analyze(text, [req('SQL')], { document: { ...doc, kind: 'docx' } });
  assert.equal(docx.results[0]!.evidence[0]!.page, undefined);
});

test('draft credentials preserve the named qualification rather than only the vendor', () => {
  const result = prepareRequirements('Required:\nSalesforce Administrator certification');
  const requirement = result.requirements[0]!;
  assert.ok(requirement.terms.some(term => /administrator/i.test(term)));
  const text = 'Salesforce Developer certification';
  assert.throws(() => analyze(text, undefined, { model: { ...result, reviewed: true }, decisions: [{ requirementId: requirement.id, status: 'supported', evidence: [quote(text)], note: 'Approved' }] }), /terms|aliases|evidence/i);
});

test('availability review cannot infer willingness from regional work experience', () => {
  const requirement = req('APAC', { kind: 'availability', text: 'Available for APAC business hours', requiresReview: true });
  const text = 'Managed APAC customer operations.';
  assert.throws(() => analyze(text, [requirement], { decisions: [{ requirementId: requirement.id, status: 'supported', evidence: [quote(text)], note: 'Confirmed' }] }), /availability|available|evidence/i);
  const available = 'Available to work APAC business hours.';
  assert.equal(analyze(available, [requirement], { decisions: [{ requirementId: requirement.id, status: 'supported', evidence: [quote(available)], note: 'Confirmed availability' }] }).results[0]!.status, 'supported');
});

test('credential review cannot turn a job title into a certification', () => {
  const requirement = req('Salesforce Administrator', { kind: 'credential' });
  const text = 'Worked with a Salesforce Administrator on customer operations.';
  assert.throws(() => analyze(text, [requirement], { decisions: [{ requirementId: requirement.id, status: 'supported', evidence: [quote(text)], note: 'Confirmed' }] }), /credential|certifi|evidence/i);
});

test('curly apostrophes and negative be-contractions cannot establish SQL experience', () => {
  for (const text of ['I haven’t used SQL in my work.', 'SQL isn’t used in my work.', "SQL isn't used in my work.", 'SQL wasn’t used in my work.', 'I couldn’t use SQL and built reports in Excel.']) {
    const result = analyze(text, [req('SQL')]);
    assert.equal(result.results[0]!.status, 'conflicts');
    assert.equal(result.coverage.required.percent, 0);
    assert.throws(() => analyze(text, [req('SQL')], { decisions: [{ requirementId: 'sql', status: 'supported', evidence: [quote(text)], note: 'Confirmed' }] }), /negat|conflict|evidence/i);
  }
});

test('tools-used lists stay within the skills section until an explicit experience heading', () => {
  const result = analyze('Skills\n- Tools used: SQL, Python\n- Technologies used: JavaScript\nExperience\n- Built Java reports for the finance team.', [req('SQL'), req('JavaScript'), req('Java')]);
  assert.deepEqual(result.results.map(r => r.status), ['mentioned_only', 'mentioned_only', 'supported']);
  assert.equal(result.writing.total, 1);
});

test('review cannot borrow a coworkers certification even by cropping the source quote', () => {
  const requirement = req('Salesforce Administrator', { kind: 'credential', critical: true });
  for (const text of ['Worked with a certified Salesforce Administrator on customer operations.', 'Collaborated with a certified Salesforce Administrator.', 'Managed a team of certified Salesforce Administrators.']) {
    for (const part of [text, 'certified Salesforce Administrator']) {
      assert.throws(() => analyze(text, [requirement], { decisions: [{ requirementId: requirement.id, status: 'supported', evidence: [quote(text, part)], note: 'Confirmed' }] }), /credential|certifi|evidence/i);
    }
  }
  const owned = 'I am a certified Salesforce Administrator.';
  assert.equal(analyze(owned, [requirement], { decisions: [{ requirementId: requirement.id, status: 'supported', evidence: [quote(owned)], note: 'Confirmed candidate credential' }] }).results[0]!.status, 'supported');
});

test('tenure cannot cross an activity boundary within the same sentence', () => {
  const requirement = req('Python', { kind: 'experience', minYears: 3 });
  for (const text of [
    'Managed operations from Jan 2020 - Jan 2026 and built a Python dashboard in Jan 2026.',
    'Managed operations from Jan 2020 - Jan 2026, then built a Python dashboard in Jan 2026.',
    'Built a Python dashboard in Jan 2026 while managing operations from Jan 2020 - Jan 2026.',
  ]) {
    const result = analyze(text, [requirement]);
    assert.equal(result.results[0]!.status, 'needs_review');
    assert.match(result.results[0]!.explanation, /dates are missing|dates.*invalid/i);
    assert.throws(() => analyze(text, [requirement], { decisions: [{ requirementId: requirement.id, status: 'supported', evidence: [quote(text)], note: 'Confirmed scope' }] }), /duration|tenure|years/i);
  }
  const dated = 'Built Python dashboards from Jan 2020 - Jan 2026 and managed operations in Jan 2026.';
  assert.equal(analyze(dated, [requirement], { decisions: [{ requirementId: requirement.id, status: 'supported', evidence: [quote(dated)], note: 'Confirmed explicit activity interval' }] }).results[0]!.status, 'supported');
});

test('review quotation locators must match the actual source type and offsets', () => {
  const text = 'Experience\nUsed SQL to reconcile invoices.';
  const evidence = quote(text, 'Used SQL to reconcile invoices.');
  for (const locator of [{ line: 999 }, { page: 999 }, { line: 1 }]) {
    assert.throws(() => analyze(text, [req('SQL')], { decisions: [{ requirementId: 'sql', status: 'supported', evidence: [{ ...evidence, ...locator }], note: 'Confirmed' }] }), /locator|page|line|quote/i);
  }
  const pdf = { ...document(text), kind: 'pdf' as const, spans: [{ ...quote(text), page: 2 }] };
  assert.throws(() => analyze(text, [req('SQL')], { document: pdf, decisions: [{ requirementId: 'sql', status: 'supported', evidence: [{ ...evidence, page: 3 }], note: 'Confirmed' }] }), /locator|page|quote/i);
  assert.equal(analyze(text, [req('SQL')], { document: pdf, decisions: [{ requirementId: 'sql', status: 'supported', evidence: [{ ...evidence, page: 2, line: 2 }], note: 'Confirmed' }] }).results[0]!.status, 'supported');
});

test('requirement source line numbers cannot fabricate JD locators', () => {
  const target = model([req('SQL')]);
  target.requirements[0]!.source.line = 999;
  assert.throws(() => analyze('Used SQL to reconcile invoices.', undefined, { model: target }), /locator|line|source/i);
});

test('production reviews need actual deployment rather than nearby production environment words', () => {
  const requirement = req('AI', { kind: 'delivery', scope: 'production', requiresReview: true });
  for (const text of ['Built an AI tool while supporting production incident reports.', 'Built an AI model using production data.', 'Built an AI prototype using production data.']) {
    assert.notEqual(analyze(text, [requirement]).results[0]!.status, 'supported');
    assert.throws(() => analyze(text, [requirement], { decisions: [{ requirementId: requirement.id, status: 'supported', evidence: [quote(text)], note: 'Confirmed production' }] }), /production|scope|evidence/i);
  }
  for (const text of ['Deployed AI agents to production for customers.', 'Shipped AI agents to live users.']) {
    assert.equal(analyze(text, [requirement], { decisions: [{ requirementId: requirement.id, status: 'supported', evidence: [quote(text)], note: 'Confirmed production deployment' }] }).results[0]!.status, 'supported');
  }
});

test('writing denominator includes substantive experience bullets without action verbs', () => {
  const text = 'Experience\nJan 2020 - Jan 2026\n- Responsible for weekly finance reporting.\n- Customer operations and account escalations.\n- Used SQL to reconcile invoices for finance.';
  const result = analyze(text);
  assert.equal(result.writing.total, 3);
  assert.equal(result.writing.actionPercent, 100 / 3);
});

test('writing recognizes stated cuts and reducing or cutting metric improvements without rewarding targets', () => {
  for (const text of [
    'Cut handling time by 30% for the support team.',
    'Automated weekly reports, cutting preparation time by 30%.',
    'Built invoice workflows, reducing turnaround from 10 minutes to 4 minutes.',
  ]) assert.equal(analyze(text).writing.outcomePercent, 100);
  for (const text of [
    'Planned to cut handling time by 30% for the support team.',
    'Built a prototype targeting a 30% reduction in handling time.',
    'Managed 30 users who are reducing manual reporting.',
  ]) assert.equal(analyze(text).writing.outcomePercent, 0);
});

test('learning team assets and community are noun contexts rather than learning plans', () => {
  for (const text of [
    'Led a learning team delivering workshops for customer support.',
    'Built learning assets for instructor training.',
    'Managed a learning community for new employees.',
  ]) {
    const result = analyze(text);
    assert.equal(result.writing.actionPercent, 100);
    assert.ok(!result.writing.observations.some(o => o.code === 'TARGET_OR_PLAN'));
  }
  assert.notEqual(analyze('Currently learning Python to build reports.', [req('Python')]).results[0]!.status, 'supported');
});

test('combined skills and tools headings retain list mentions instead of activity evidence', () => {
  const result = analyze('SKILLS & TOOLS\n- Tools used: SQL, Python\nEXPERIENCE\n- Used Java to build account reports.', [req('SQL'), req('Java')]);
  assert.deepEqual(result.results.map(r => r.status), ['mentioned_only', 'supported']);
  assert.equal(result.writing.total, 1);
});

test('instructor-led is a modifier while a direct led predicate is an action', () => {
  const text = 'Experience\n- Instructor-led SQL workshops for the finance team.\n- Led Java workshops for the customer success team.';
  const result = analyze(text, [req('SQL'), req('Java')]);
  assert.deepEqual(result.results.map(r => r.status), ['mentioned_only', 'supported']);
  assert.equal(result.writing.total, 2);
  assert.equal(result.writing.actionPercent, 50);
});
