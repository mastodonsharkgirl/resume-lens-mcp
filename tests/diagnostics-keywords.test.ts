import test from 'node:test';
import assert from 'node:assert/strict';
import { extractKeywords, scanKeywords, summarizeKeywordScan } from '../src/core/diagnostics-keywords.js';
import type { ResumeDocument } from '../src/types.js';

function document(text: string): ResumeDocument {
  return { id: 'synthetic', name: 'synthetic.txt', kind: 'text', hash: 'synthetic', text,
    spans: [], readiness: 'ready', warnings: [], stats: { bytes: Buffer.byteLength(text), characters: text.length }, origin: 'original' };
}

test('JD extraction preserves required and preferred sources and explicit experience thresholds', () => {
  const jd = 'Applied AI Product Specialist\r\nRequired qualifications:\r\n6+ years of product management experience.\r\n1+ years of experience with artificial intelligence and SQL.\r\nA bachelor’s degree is required.\r\nPreferred:\r\nPython and stakeholder management.\r\nAfter joining, you will learn Kubernetes.';
  const extraction = extractKeywords(jd);
  assert.equal(extraction.items.find(item => item.term === 'AI')?.importance, 'required');
  assert.equal(extraction.items.find(item => item.term === 'Python')?.importance, 'preferred');
  assert.equal(extraction.items.find(item => item.term === 'Kubernetes')?.horizon, 'future');
  assert.deepEqual(extraction.items.filter(item => item.minimumYears !== undefined).map(item => item.minimumYears), [6, 1]);
  assert.ok(extraction.items.some(item => item.category === 'qualification' && /bachelor/i.test(item.term)));
  assert.equal(extraction.inferredTitle?.reviewed, false);
  for (const item of extraction.items) for (const source of item.sources) assert.equal(jd.slice(source.start, source.end), source.text);
});

test('culture, benefits, navigation, and other job cards cannot inflate extracted skills', () => {
  const jd = 'Required:\nSQL\nOur purpose\nWe champion Python communities.\nBenefits\nExcel training and free meals.\nPreferred qualifications:\nTableau\nSimilar jobs\nJava engineer\nAWS architect';
  const extraction = extractKeywords(jd);
  assert.deepEqual(extraction.items.map(item => item.term), ['SQL', 'Tableau']);
  assert.ok(extraction.excluded.length >= 4);
});

test('optional and explicitly waived requirements do not become weighted must-haves', () => {
  const extraction = extractKeywords('Required:\nSQL is essential. Python is not required.\nAWS is a plus.\nMachine learning experience.');
  assert.equal(extraction.items.find(item => item.term === 'SQL')?.importance, 'required');
  assert.equal(extraction.items.find(item => item.term === 'Python'), undefined);
  assert.equal(extraction.items.find(item => item.term === 'AWS')?.importance, 'preferred');
  assert.equal(extraction.items.find(item => item.term === 'Machine learning')?.horizon, 'entry');
});

test('literal coverage respects aliases, boundaries, negation, and learning-only mentions', () => {
  const resume = document('SKILLS\nStructured Query Language (SQL), JavaScript\nPROJECTS\nNo experience with Python.\nPlanning to learn AWS.');
  const scan = scanKeywords(resume, 'Required:\nSQL, Python, AWS, Java\nPreferred:\nRust', '2026-10-09');
  assert.equal(scan.items.find(item => item.keyword.term === 'SQL')?.status, 'matched');
  assert.equal(scan.items.find(item => item.keyword.term === 'Python')?.status, 'negated');
  assert.equal(scan.items.find(item => item.keyword.term === 'AWS')?.status, 'needs_review');
  assert.equal(scan.items.find(item => item.keyword.term === 'Java')?.status, 'missing');
  assert.equal(scan.items.find(item => item.keyword.term === 'Rust')?.status, 'missing');
  assert.equal(scan.coverage.matchedWeight, 2);
  assert.equal(scan.coverage.totalWeight, 9);
  assert.equal(scan.coverage.percent, 22);
  for (const item of scan.items) for (const quote of item.evidence) assert.equal(resume.text.slice(quote.start, quote.end), quote.text);
});

test('degree checks distinguish education from auditions, future study, and callback institutions', () => {
  const jd = 'Required:\nBachelor’s degree.\n6+ years of product management experience.';
  const callback = scanKeywords(document('PROJECTS\nFinal MFA callbacks: Yale, NYU Tisch, Juilliard.\nTarget: Bachelor’s degree in computer science.\nEXPERIENCE\nManager | 2020 - Present'), jd, '2026-10-09');
  assert.notEqual(callback.items.find(item => /bachelor/i.test(item.keyword.term))?.status, 'matched');
  assert.equal(callback.items.find(item => item.keyword.minimumYears === 6)?.status, 'needs_review');
  const earned = scanKeywords(document('EDUCATION & CERTIFICATIONS\nBachelor of Arts | Fictional University | 2017 - 2020'), jd, '2026-10-09');
  assert.equal(earned.items.find(item => /bachelor/i.test(item.keyword.term))?.status, 'matched');
  const expected = scanKeywords(document('EDUCATION\nBachelor of Arts | Expected 2028'), jd, '2026-10-09');
  assert.equal(expected.items.find(item => /bachelor/i.test(item.keyword.term))?.status, 'needs_review');
  assert.equal(earned.coverage.qualificationItemsExcluded, 2);
});

test('future JD learning and negated resume mentions remain visible without earning coverage', () => {
  const scan = scanKeywords(document('SKILLS\nPython\nNo SQL experience.'), 'Required:\nSQL\nTraining provided:\nPython', '2026-10-09');
  assert.equal(scan.coverage.totalWeight, 2);
  assert.equal(scan.coverage.matchedWeight, 0);
  assert.equal(scan.items.find(item => item.keyword.term === 'Python')?.scored, false);
});

test('keyword core enforces bounded inputs and returns no fabricated score without entry terms', () => {
  assert.throws(() => extractKeywords('x'.repeat(50_001)), /50,?000/);
  assert.throws(() => scanKeywords(document('x'.repeat(200_001)), 'SQL', '2026-10-09'), /200,?000/);
  assert.equal(scanKeywords(document('A resume'), 'Benefits:\nFree lunch', '2026-10-09').coverage.percent, null);
});

test('keyword summaries remove private text and source excerpts stay bounded on long unbroken lines', () => {
  const text = `PRIVATE-CANDIDATE-732 ${'general experience '.repeat(200)} SQL ${'further detail '.repeat(200)}`;
  const jd = `Required: ${'important background '.repeat(100)} SQL ${'additional context '.repeat(100)}`;
  const scan = scanKeywords(document(text), jd, '2026-10-09');
  assert.ok(scan.items.every(item => item.evidence.every(source => source.text.length <= 600)));
  assert.ok(scan.extraction.items.every(item => item.sources.every(source => source.text.length <= 600)));
  for (const item of scan.items) for (const source of item.evidence) assert.equal(text.slice(source.start, source.end), source.text);
  const summary = JSON.stringify(summarizeKeywordScan(scan));
  assert.ok(!summary.includes('PRIVATE-CANDIDATE-732'));
  assert.ok(!summary.includes('general experience'));
  assert.ok(!summary.includes('important background'));
});

test('future-dated credentials and ordinary verbs do not become earned qualifications or tools', () => {
  const scan = scanKeywords(document('Education\nBachelor of Arts | 2028\nProfessional Experience\nGo to customers and excel in service.'), 'Required:\nBachelor’s degree\nGo, Excel', '2026-10-09');
  assert.equal(scan.items.find(item => /bachelor/i.test(item.keyword.term))?.status, 'needs_review');
  assert.equal(scan.items.find(item => item.keyword.term === 'Go')?.status, 'missing');
  assert.equal(scan.items.find(item => item.keyword.term === 'Excel')?.status, 'missing');
});

test('common degree abbreviations match only stated completed education, not callbacks or ongoing study', () => {
  for (const abbreviation of ['B.Tech', 'BTech', 'B.Sc', 'BSc', 'B.Eng', 'BEng']) {
    const earned = scanKeywords(document(`EDUCATION\n${abbreviation}, Information Systems | Example Institute | 2020`), 'Required:\nBachelor’s degree', '2026-10-09');
    assert.equal(earned.items[0]?.status, 'matched', abbreviation);
    const planned = scanKeywords(document(`EDUCATION\n${abbreviation}, Information Systems | In progress, expected 2028`), 'Required:\nBachelor’s degree', '2026-10-09');
    assert.equal(planned.items[0]?.status, 'needs_review', abbreviation);
    const callback = scanKeywords(document(`AWARDS\n${abbreviation} admission callbacks at Example Institute`), 'Required:\nBachelor’s degree', '2026-10-09');
    assert.equal(callback.items[0]?.status, 'needs_review', abbreviation);
  }
});

test('blocked or empty extraction cannot imply missing skills or a zero keyword score', () => {
  for (const resume of [document(''), { ...document('SQL'), readiness: 'blocked' as const }]) {
    const report = scanKeywords(resume, 'Required:\nSQL', '2026-10-09');
    assert.equal(report.status, 'unassessed');
    assert.equal(report.coverage.percent, null);
    assert.equal(report.items[0]?.status, 'needs_review');
    assert.equal(report.items[0]?.evidence.length, 0);
    const summary = summarizeKeywordScan(report);
    assert.equal(summary.status, 'unassessed');
    assert.equal(summary.counts.missing, 0);
  }
});
