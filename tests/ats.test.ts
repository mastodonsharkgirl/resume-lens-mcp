import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeResume, compareAnalyses, prepareRequirements } from '../src/core/index.js';
import { fromText } from '../src/io/text.js';
import { analystResume, graduateResume, nurseResume, teacherResume } from './fixtures/ats-resumes.js';
import { summarizeAnalysis } from '../src/service.js';
import { renderHtml } from '../src/report/index.js';

function score(text: string, jd?: string) {
  return analyzeResume({ document: fromText(text), ...(jd ? { model: prepareRequirements(jd) } : {}), asOf: '2026-10-08' });
}

test('a complete resume receives a reproducible readiness score without a JD and exposes unassessed layout', () => {
  const result = score(analystResume);
  assert.ok(result.ats, 'ATS readiness must be returned without a JD');
  assert.ok(result.ats.score! >= 85 && result.ats.score! <= 100);
  assert.equal(result.ats.scope, 'text_only');
  assert.equal(result.ats.assessedWeight, 90);
  assert.equal(result.ats.checks.find(c => c.id === 'file_layout')!.earned, null);
  assert.equal(result.jobMatch.score, null);
  assert.deepEqual(score(analystResume).ats, result.ats);
  assert.equal(result.ats.score, Math.round(100 * result.ats.earnedPoints / result.ats.assessedWeight));
});

test('removing contact details, clear sections and dates loses readiness points with actionable reasons', () => {
  const good = score(analystResume).ats;
  const weak = score(analystResume.replace('maya@example.com | +1 (202) 555-0147', '').replace(/^(EXPERIENCE|PROJECTS|EDUCATION|SKILLS)$/gm, 'DETAILS').replace(/January 2022 - September 2026|March 2021 - December 2021|2021/g, '')).ats;
  assert.ok(good && weak, 'both must have ATS assessments');
  assert.ok(good.score! - weak.score! >= 25);
  assert.equal(weak.checks.find(c => c.id === 'email')!.earned, 0);
  assert.equal(weak.checks.find(c => c.id === 'phone')!.earned, 0);
  assert.ok(weak.improvements.length >= 4);
});

test('empty, tiny, blocked and non-Latin-dominant inputs do not receive a plausible numeric readiness score', () => {
  for (const text of ['', 'Python SQL AWS', '我是一名软件工程师，拥有丰富的经验。'.repeat(80)]) {
    const result = score(text);
    assert.ok(result.ats);
    assert.equal(result.ats.score, null);
    assert.ok(result.ats.reason);
  }
  const document = fromText(analystResume); document.readiness = 'blocked';
  assert.equal(analyzeResume({ document, asOf: '2026-10-08' }).ats.score, null);
});

test('duplicate bullets and corrupt characters reduce readiness instead of improving substantive coverage', () => {
  const original = score(analystResume).ats;
  const duplicated = score(analystResume + '\nEXPERIENCE\n' + '- Built Python reporting scripts for six service teams using reviewed source data, reducing weekly manual preparation by four hours.\n'.repeat(15) + '\uFFFD'.repeat(80)).ats;
  assert.ok(original && duplicated);
  assert.ok(duplicated.score! < original.score!);
  assert.ok(duplicated.checks.find(c => c.id === 'repetition')!.earned! < 5);
  assert.ok(duplicated.checks.find(c => c.id === 'character_integrity')!.earned! < 5);
});

test('projects count for a graduate and identity or date recency does not change readiness', () => {
  const graduate = score(graduateResume).ats;
  assert.ok(graduate);
  assert.ok(graduate.score! >= 75);
  const changedIdentity = analystResume.replace('Maya Example', 'Robert Example').replace('Northstar Sample Ltd', 'Prestigious Employer Ltd').replace('Example Institute', 'Prestigious University').replaceAll('2022', '1992').replaceAll('2026', '1996');
  assert.equal(score(changedIdentity).ats.score, score(analystResume).ats.score);
});

test('healthcare and teaching resumes receive credit for current-tense professional actions', () => {
  for (const text of [nurseResume, teacherResume]) {
    const result = score(text).ats;
    assert.ok(result.score! >= 80);
    assert.equal(result.checks.find(c => c.id === 'action_language')!.earned, 5);
  }
});

test('readiness is independent of the supplied JD even when a job posting copies a resume activity', () => {
  const jd = 'Required Skills\n' + analystResume.split('\n').find(line => line.startsWith('- Built'))!.slice(2);
  assert.deepEqual(score(analystResume, jd).ats, score(analystResume).ats);
});

test('empty headings earn no structure points and keyword-only lists are not a complete resume', () => {
  const emptySections = analystResume.replace(/EXPERIENCE[\s\S]*?SKILLS\n/, 'EXPERIENCE\nEDUCATION\nSKILLS\n');
  const result = score(emptySections).ats;
  assert.equal(result.checks.find(c => c.id === 'experience_section')!.earned, 0);
  assert.equal(result.checks.find(c => c.id === 'education_section')!.earned, 0);
  assert.equal(result.score, null);
  assert.equal(score('SKILLS\n' + Array.from({ length: 60 }, (_, i) => 'technology' + i).join(', ')).ats.score, null);
});

test('a full JD can score recognized qualifications while explicitly disclosing unclassified context', () => {
  const result = score('SKILLS\nTableau, Excel', 'Data Analyst\nAbout us\nWe serve customers.\nRequired Skills\nTableau and Excel\nPreferred Skills\nPower BI').jobMatch;
  assert.equal(result.status, 'draft');
  assert.equal(result.score, 67);
  assert.ok(result.limitations.some(value => /2 unclassified/.test(value)));
  assert.deepEqual(result.items[0]!.matchedTerms.sort(), ['excel', 'tableau']);
});

test('job match credits keyword presence separately from demonstrated evidence and respects whole words', () => {
  const jd = 'Required Skills\nPython\nSQL';
  const result = score('SKILLS\nPython', jd);
  assert.ok(result.jobMatch, 'job match must be separate from evidence coverage');
  assert.equal(result.jobMatch.score, 50);
  assert.equal(result.coverage.required.percent, 0);
  assert.equal(score('SKILLS\nJavaScript', 'Required Skills\nJava').jobMatch.score, 0);
  assert.equal(score('SKILLS\nStructured Query Language', 'Required Skills\nSQL').jobMatch.score, 100);
});

test('job match does not reward negation, aspirations, copied requirements or keyword repetition', () => {
  const jd = 'Required Skills\nPython';
  for (const text of ['EXPERIENCE\nI have never used Python.', 'EXPERIENCE\nI plan to learn Python.', 'JOB DESCRIPTION\nPython']) {
    assert.equal(score(text, jd).jobMatch?.score, 0);
  }
  assert.equal(score('SKILLS\nPython\n'.repeat(15), jd).jobMatch.score, score('SKILLS\nPython', jd).jobMatch.score);
});

test('AND earns proportional matching, OR accepts an alternative and unclassified JDs stay unresolved', () => {
  assert.equal(score('SKILLS\nSQL', 'Required Skills\nSQL and Python').jobMatch?.score, 50);
  assert.equal(score('SKILLS\nSQL', 'Required Skills\nSQL or Python').jobMatch?.score, 100);
  assert.equal(score('SKILLS\nSQL', 'SQL and purple widgets').jobMatch?.score, null);
  assert.equal(score(analystResume).jobMatch?.status, 'no_jd');
});

test('confirming a JD changes review status without changing keyword terms or numerical score', () => {
  const document = fromText('SKILLS\nTableau'), model = prepareRequirements('Required Skills\nTableau and Excel');
  const before = analyzeResume({ document, model, asOf: '2026-10-08' });
  model.reviewed = true;
  const after = analyzeResume({ document, model, asOf: '2026-10-08' });
  assert.equal(after.jobMatch.score, before.jobMatch.score);
  assert.deepEqual(after.jobMatch.items, before.jobMatch.items);
});

test('an unfamiliar mandatory conjunct stays in the denominator instead of silently disappearing', () => {
  const match = score('SKILLS\nPython', 'Required Skills\nPython and Rust').jobMatch;
  assert.equal(match.score, 50);
  assert.ok(match.items[0]!.missingTerms.includes('rust'));
});

test('job-match negation applies to the relevant term, preserving affirmative skills in the sentence', () => {
  assert.equal(score('Built SQL reporting pipelines with no downtime.', 'Required Skills\nSQL').jobMatch.score, 100);
  const mixed = score('Built Python pipelines without using Java.', 'Required Skills\nPython\nJava').jobMatch;
  assert.equal(mixed.score, 50);
  assert.deepEqual(mixed.items[0]!.matchedTerms, ['python']);
  assert.deepEqual(mixed.items[1]!.missingTerms, ['java']);
  assert.equal(score('Never used SQL.', 'Required Skills\nSQL').jobMatch.score, 0);
});

test('score comparison returns readiness and job-match deltas only under compatible scope and inputs', () => {
  const first = score(analystResume.replace('maya@example.com', ''));
  const second = score(analystResume);
  const result = compareAnalyses(first, second);
  assert.ok(result.atsDelta! > 0);
  assert.equal(result.jobMatchDelta, null);
  const pdf = fromText(analystResume); pdf.kind = 'pdf';
  assert.equal(compareAnalyses(second, analyzeResume({ document: pdf, asOf: '2026-10-08' })).atsDelta, null);
});

test('the normal summary and exported HTML lead with ATS score, deductions and input scope without exposing contact text in summary', () => {
  const report = score(analystResume);
  const summary = summarizeAnalysis(report);
  assert.equal(summary.ats?.score, report.ats.score);
  assert.equal(summary.jobMatch?.score, null);
  assert.ok(!JSON.stringify(summary).includes('maya@example.com'));
  const html = renderHtml(report);
  assert.match(html, /id="ats-score"/);
  assert.match(html, /ATS readiness/);
  assert.match(html, /Text-only assessment/);
  assert.match(html, /Points earned/);
  assert.ok(html.indexOf('id="ats-score"') < html.indexOf('id="coverage"'));
});
