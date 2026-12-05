import assert from 'node:assert/strict';
import test from 'node:test';
import { renderHtml, renderComparisonHtml } from '../src/report/index.js';
import type { Analysis, Comparison, Requirement, RequirementResult } from '../src/types.js';
import { analyzeResume } from '../src/core/index.js';
import { fromText } from '../src/io/text.js';

function requirement(id: string, text: string, overrides: Partial<Requirement> = {}): Requirement {
  return { id, text, source: { start: 0, end: text.length, text, line: 1 }, importance: 'required',
    horizon: 'entry', critical: false, kind: 'skill', terms: ['Python'], operator: 'all', requiresReview: false, ...overrides };
}
function result(req: Requirement, status: RequirementResult['status'] = 'supported'): RequirementResult {
  return { requirement: req, status, evidence: [{ start: 4, end: 26, text: 'Built a Python service', line: 3 }],
    explanation: 'The source describes completed work.', origin: 'rule' };
}
function fixture(): Analysis {
  const required = result(requirement('python', 'Python development'));
  const preferred = result(requirement('certificate', 'Cloud certification', { importance: 'preferred', kind: 'credential' }));
  return {
    ats: analyzeResume({ document: fromText('Synthetic source'), asOf: '2026-10-08' }).ats,
    jobMatch: analyzeResume({ document: fromText('Synthetic source'), asOf: '2026-10-08' }).jobMatch,
    diagnostics: analyzeResume({ document: fromText('Synthetic source'), asOf: '2026-10-08' }).diagnostics,
    schemaVersion: '1.0.0', rubricVersion: '1.0.0', id: 'analysis-one', asOf: '2026-10-08',
    document: { id: 'resume-one', name: 'Synthetic resume.txt', kind: 'text', hash: 'doc-sha',
      text: 'Synthetic source', spans: [], readiness: 'ready', warnings: [], stats: { bytes: 20, characters: 16 }, origin: 'original' },
    model: { id: 'model-one', hash: 'model-sha', jdText: 'Python development', jdHash: 'jd-sha',
      requirements: [required.requirement, preferred.requirement], excluded: [], warnings: [], reviewed: true },
    textReviewed: true, state: 'all_required_evidenced', readiness: 'ready', warnings: [],
    coverage: { required: { supported: 1, total: 1, percent: 100, unresolved: 0 },
      preferred: { supported: 1, total: 1, percent: 100, unresolved: 0 }, weightedPercent: 100 },
    results: [required, preferred], writing: { total: 2, actionPercent: 100, scopePercent: 50, outcomePercent: 0, observations: [] },
    limitations: ['Evidence is not independently verified.'],
  };
}
function section(html: string, id: string): string {
  const match = html.match(new RegExp(`<section[^>]*id="${id}"[^>]*>([\\s\\S]*?)</section>`));
  assert.ok(match, `Expected readable ${id} section`);
  return match[1]!;
}

test('untrusted resume, JD, evidence and provenance text remains inert in the rendered report', () => {
  const data = fixture();
  const attack = '<img src=x onerror="alert(1)">&\'unsafe\'';
  data.document.name = `name ${attack}`;
  data.document.hash = `hash ${attack}`;
  data.rubricVersion = `rubric ${attack}`;
  data.asOf = `date ${attack}`;
  data.id = `analysis ${attack}`;
  data.results[0]!.requirement.text = `requirement ${attack}`;
  data.results[0]!.requirement.source.text = `job source ${attack}`;
  data.results[0]!.explanation = `explanation ${attack}`;
  data.results[0]!.evidence[0]!.text = `evidence ${attack}`;
  data.warnings.push({ code: `code ${attack}`, message: `warning ${attack}` });
  data.writing.observations.push({ code: 'scope', message: `writing ${attack}`, evidence: [{ start: 0, end: 1, text: `writing quote ${attack}` }] });
  data.limitations.push(`limitation ${attack}`);
  const html = renderHtml(data);
  assert.doesNotMatch(html, /<img\b|<script\b|<[^>]+\sonerror=/i);
  for (const label of ['name', 'hash', 'rubric', 'date', 'analysis', 'requirement', 'job source', 'explanation', 'evidence', 'warning', 'writing', 'writing quote', 'limitation']) {
    assert.ok(html.includes(`${label} &lt;img src=x onerror=&quot;alert(1)&quot;&gt;&amp;&#39;unsafe&#39;`), `${label} must be visible and escaped`);
  }
});

test('extended parser and proofreading evidence cannot introduce active HTML', () => {
  const attack = '<img src=x onerror="alert(1)">';
  const data = analyzeResume({ document: fromText(`Example Person\nEXPERIENCE\nAnalyst | Example | 2020 - 2024\n- Built built reports ${attack} for 10 teams.\nSKILLS\nPython\nEDUCATION\nBachelor of Science`), asOf: '2026-10-09' });
  const html = renderHtml(data);
  assert.doesNotMatch(html, /<img\b|<script\b|<[^>]+\sonerror=/i);
  assert.match(html, /&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/);
  assert.match(html, /Parser preview/);
});

test('unavailable role coverage is distinct from zero and blocked extraction is visible', () => {
  const data = fixture();
  data.state = 'blocked'; data.readiness = 'blocked'; data.document.readiness = 'blocked';
  data.coverage.required = { supported: 0, total: 0, percent: null, unresolved: 0 };
  data.coverage.preferred = { supported: 0, total: 0, percent: null, unresolved: 0 };
  data.coverage.weightedPercent = null;
  const html = renderHtml(data);
  assert.match(section(html, 'coverage'), /Unavailable/);
  assert.doesNotMatch(section(html, 'coverage'), /0%/);
  assert.match(section(html, 'readiness'), /Blocked/);
});

test('required gaps stay visible even when preferred coverage is complete', () => {
  const data = fixture();
  data.state = 'required_evidence_incomplete';
  data.results[0]!.status = 'mentioned_only';
  data.results[0]!.explanation = 'A skill list does not establish hands-on use.';
  data.coverage.required = { supported: 0, total: 1, percent: 0, unresolved: 0 };
  data.coverage.weightedPercent = 33.3;
  const html = renderHtml(data);
  assert.match(section(html, 'required-gaps'), /Python development/);
  assert.match(section(html, 'required-gaps'), /Mentioned only/);
  assert.match(section(html, 'required-gaps'), /does not establish hands-on use/);
  assert.match(section(html, 'coverage'), /0%/);
  assert.match(section(html, 'coverage'), /100%/);
  assert.doesNotMatch(html, /strong fit|ATS pass|eligible for/i);
});

test('draft, corrected source and user-reviewed evidence retain visible provenance without invented pages', () => {
  const data = fixture();
  data.state = 'draft'; data.textReviewed = false; data.model!.reviewed = false;
  data.document.kind = 'docx'; data.document.origin = 'corrected'; data.document.originalHash = 'original-sha';
  data.results[0]!.origin = 'user_review';
  data.results[0]!.evidence = [{ start: 12, end: 39, text: 'Built an internal prototype.', line: 5 }];
  const html = renderHtml(data);
  assert.match(html, /Draft/);
  assert.match(html, /provisional/i);
  assert.match(html, /User-reviewed/);
  assert.match(html, /Corrected/);
  assert.match(html, /original-sha/);
  assert.match(html, /Line 5/);
  assert.match(html, /12[–-]39/);
  assert.doesNotMatch(html, /Page \d/);
});

test('a supplied PDF page locator and child evidence are retained', () => {
  const data = fixture();
  data.document.kind = 'pdf'; data.document.stats.pages = 2;
  data.results[0]!.children = [result(requirement('sql-child', 'SQL alternative'), 'needs_review')];
  data.results[0]!.children[0]!.evidence = [{ start: 50, end: 65, text: 'Wrote SQL views', page: 2, line: 8 }];
  const html = renderHtml(data);
  assert.match(section(html, 'required-evidence'), /SQL alternative/);
  assert.match(section(html, 'required-evidence'), /Needs review/);
  assert.match(section(html, 'required-evidence'), /Wrote SQL views/);
  assert.match(section(html, 'required-evidence'), /Page 2/);
});

test('future and unclassified requirements remain outside the entry gap section', () => {
  const data = fixture();
  data.results.push(result(requirement('future', 'Learn cloud fundamentals', { horizon: 'future' }), 'not_evidenced'));
  data.results.push(result(requirement('unclear', 'Some relevant exposure', { importance: 'unclassified' }), 'needs_review'));
  data.model!.excluded = [{ source: { start: 0, end: 21, text: 'Benefits include leave', line: 9 }, reason: 'Employer benefit, not a requirement.' }];
  const html = renderHtml(data);
  assert.doesNotMatch(section(html, 'required-gaps'), /Learn cloud|Some relevant exposure/);
  assert.match(section(html, 'outside-coverage'), /Learn cloud fundamentals/);
  assert.match(section(html, 'outside-coverage'), /Some relevant exposure/);
  assert.match(section(html, 'outside-coverage'), /Benefits include leave/);
});

test('no JD yields an explicit missing-role explanation and does not claim all required evidence', () => {
  const data = fixture();
  delete data.model; data.state = 'no_jd'; data.results = [];
  data.coverage.required = { supported: 0, total: 0, percent: null, unresolved: 0 };
  data.coverage.preferred = { supported: 0, total: 0, percent: null, unresolved: 0 };
  data.coverage.weightedPercent = null;
  const html = renderHtml(data);
  assert.match(html, /No job description/i);
  assert.doesNotMatch(section(html, 'required-gaps'), /All required/);
});

test('report is self-contained, deterministic and does not mutate input', () => {
  const data = fixture();
  const original = JSON.stringify(data);
  const html = renderHtml(data);
  assert.equal(html, renderHtml(data));
  assert.equal(JSON.stringify(data), original);
  assert.match(html, /<!doctype html>/i);
  assert.match(html, /name="viewport"/);
  assert.match(html, /@media print/);
  assert.doesNotMatch(html, /<script\b|<link\b|<iframe\b|<img\b|@import|url\(/i);
});

test('incomparable versions explain the reason and suppress numerical improvement deltas', () => {
  const comparison: Comparison = { comparable: false, reasons: ['Different JD <script>alert(1)</script>'],
    beforeId: 'before', afterId: 'after', requiredDelta: 50, preferredDelta: 20, changes: [] };
  const html = renderComparisonHtml(comparison);
  assert.match(html, /Not comparable/);
  assert.match(html, /Different JD &lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script\b|\+50|\+20/);
});

test('comparable report shows category deltas and unresolved status changes without fit claims', () => {
  const comparison: Comparison = { comparable: true, reasons: [], beforeId: 'before & one', afterId: 'after <two>',
    requiredDelta: 50, preferredDelta: null,
    changes: [{ requirementId: 'python', text: 'Python <practice>', before: 'mentioned_only', after: 'supported' },
      { requirementId: 'lending', text: 'Two years lending', before: 'not_evidenced', after: 'needs_review' }] };
  const html = renderComparisonHtml(comparison);
  assert.match(html, /\+50 pp/);
  assert.match(html, /Unavailable/);
  assert.match(html, /Python &lt;practice&gt;/);
  assert.match(html, /Mentioned only/);
  assert.match(html, /Needs review/);
  assert.match(html, /after &lt;two&gt;/);
  assert.doesNotMatch(html, /strong fit|ATS pass|eligible for/i);
});
