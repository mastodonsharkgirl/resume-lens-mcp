import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeTextDiagnostics } from '../src/core/diagnostics-text.js';
import type { ResumeDocument } from '../src/types.js';

function document(text: string, changes: Partial<ResumeDocument> = {}): ResumeDocument {
  return { id: 'synthetic-diagnostics', name: 'synthetic.txt', kind: 'text', hash: 'test-only', text,
    spans: [], readiness: 'ready', warnings: [], stats: { bytes: Buffer.byteLength(text), characters: text.length },
    origin: 'original', ...changes };
}
const context = 'SUMMARY\nCustomer operations specialist who supports service teams through thoughtful planning, reliable delivery, clear communication, documented processes, practical training and careful analysis of customer feedback across multiple channels and working environments.\n';
const analyze = (text: string) => analyzeTextDiagnostics(document(text), { asOf: '2026-10-09' });
const codes = (text: string) => analyze(text).findings.map(finding => finding.code);

test('wrapped semicolon bullets remain whole and project/combined education headings stay separate', () => {
  const text = context + 'EXPERIENCE\nAnalyst | Example Company | Jan 2023 - Dec 2025\n' +
    '• Built support workflows; coordinated delivery across teams\n  and reduced response time by 20%.\n' +
    '• Trained 12 colleagues on practical service processes.\n' +
    'AI-ASSISTED PRODUCT DEVELOPMENT PROJECTS\n• Created a local prototype with synthetic data.\n' +
    'EDUCATION & CERTIFICATIONS\nBachelor of Arts, Example University, 2022';
  const result = analyze(text);
  assert.equal(result.bullets.length, 3);
  assert.equal(result.bullets[0]!.wordCount, 13);
  assert.equal(result.bullets[0]!.text, 'Built support workflows; coordinated delivery across teams and reduced response time by 20%.');
  assert.equal(result.bulletMetrics.quantifiedCount, 2);
  assert.equal(result.bulletMetrics.actionCount, 3);
  assert.deepEqual(result.sections.map(section => section.kind), ['summary', 'experience', 'projects', 'education']);
  for (const item of [...result.sections, ...result.bullets]) assert.equal(text.slice(item.source.start, item.source.end), item.source.text);
  assert.match(result.bullets[0]!.source.text, /workflows; coordinated[\s\S]*\n  and/);
});

test('length advice uses explicit experience level and separates original PDF pages from estimates', () => {
  const text = Array(255).fill('delivery planning').join(' ');
  const pdf = document(text, { kind: 'pdf', stats: { bytes: 4000, characters: text.length, pages: 1 } });
  const automatic = analyzeTextDiagnostics(pdf, { asOf: '2026-10-09' });
  assert.equal(automatic.length.wordCount, 510);
  assert.equal(automatic.length.actualPages, 1);
  assert.equal(automatic.length.estimatedPages, 2);
  assert.equal(automatic.length.expectedRange, null);
  assert.equal(automatic.length.assessment, 'not_selected');
  assert.equal(automatic.experienceLevel, 'unspecified');
  const early = analyzeTextDiagnostics(pdf, { asOf: '2026-10-09', experienceLevel: 'early' });
  assert.equal(early.length.assessment, 'within_range');
  const senior = analyzeTextDiagnostics(pdf, { asOf: '2026-10-09', experienceLevel: 'senior' });
  assert.equal(senior.length.assessment, 'short');
  assert.equal(senior.findings.find(f => f.code === 'LENGTH_BELOW_ADVISORY_RANGE')!.severity, 'suggestion');
  const corrected = analyzeTextDiagnostics({ ...pdf, origin: 'corrected' }, { asOf: '2026-10-09' });
  assert.equal(corrected.length.actualPages, null);
});

test('tense review distinguishes ended jobs, current responsibilities and completed current achievements', () => {
  const result = analyze(context + 'EXPERIENCE\nAnalyst | Example Company | Jan 2023 - Dec 2025\n' +
    '• Manage support operations across regional teams.\n' +
    'Manager | Example Company | Jan 2026 - Present\n• Manage daily customer support operations.\n' +
    '• Reduced average response time by 20%.\nPROJECTS\nPrototype | 2024 - 2025\n• Build a local demonstration using synthetic data.');
  const ended = result.findings.filter(f => f.code === 'ENDED_ROLE_PRESENT_TENSE');
  assert.equal(ended.length, 1);
  assert.equal(ended[0]!.severity, 'review');
  const mixed = result.findings.find(f => f.code === 'CURRENT_ROLE_MIXED_TENSE')!;
  assert.equal(mixed.severity, 'suggestion');
  assert.match(mixed.message, /appropriate/i);
  assert.equal(result.bullets.at(-1)!.rolePeriod, 'unknown');
});

test('future or imprecise end dates do not establish an ended role', () => {
  const result = analyze(context + 'EXPERIENCE\nAnalyst | Example | 2024 - 2026\n• Manage service processes across multiple teams.\n' +
    'Consultant | Example | Jan 2026 - Dec 2027\n• Manage current service delivery and train colleagues.');
  assert.equal(result.findings.filter(f => f.code === 'ENDED_ROLE_PRESENT_TENSE').length, 0);
});

test('capitalization avoids ordinary verbs, intentional product names and URL casing', () => {
  const result = analyze(context + 'EXPERIENCE\n• managed a service queue using javascript and sql.\n' +
    '• Helped colleagues excel in customer support and react to feedback.\n' +
    '• iOS applications supported operational workflows for clients.\n' +
    'SKILLS\nTypeScript, JavaScript, SQL, https://github.com/example\n');
  assert.equal(result.findings.filter(f => f.code === 'BULLET_LOWERCASE_START').length, 1);
  const caps = result.findings.filter(f => f.code === 'TECH_CAPITALIZATION');
  assert.deepEqual(caps.map(f => f.evidence[0]!.text), ['javascript', 'sql']);
});

test('proofreading catches bounded patterns without treating phonetic exceptions or acronyms as article errors', () => {
  const result = analyze(context + 'EXPERIENCE\n' +
    '• I recieved the the report from a analyst.\n' +
    '• Built a university guide in an hour with an SQL example and a URL reference.\n' +
    '• Documented that the team had had enough time to complete the review.\n' +
    '• Created an useful handbook for colleagues and a honest assessment.');
  assert.equal(result.findings.filter(f => f.code === 'FIRST_PERSON').length, 1);
  assert.equal(result.findings.filter(f => f.code === 'REPEATED_WORD').length, 1);
  const typos = result.findings.filter(f => f.code === 'POSSIBLE_MISSPELLING');
  assert.equal(typos.length, 1);
  assert.equal(typos[0]!.suggestion, 'received');
  assert.deepEqual(result.findings.filter(f => f.code === 'ARTICLE_REVIEW').map(f => f.evidence[0]!.text), ['a analyst', 'an useful', 'a honest']);
});

test('spacing warnings target prose gaps and preserve layout alignment and sentence separation', () => {
  const result = analyze(context + 'EXPERIENCE\nAnalyst    Example Company    2023 - 2025\n' +
    '• Built  workflows for client support.\n• Improved processes , documented outcomes and trained colleagues.\n' +
    '• Managed daily operations.  Supported colleagues across regions.\n');
  assert.equal(result.findings.filter(f => f.code === 'INTERNAL_DOUBLE_SPACE').length, 1);
  assert.equal(result.findings.filter(f => f.code === 'SPACE_BEFORE_PUNCTUATION').length, 1);
});

test('punctuation consistency stays within sections and number style is advisory', () => {
  const result = analyze(context + 'EXPERIENCE\n' +
    '• Trained three colleagues in service operations.\n• Supported 2 regional teams.\n• Managed 4 support channels\n' +
    'PROJECTS\n• Built a local prototype\n• Documented synthetic test cases\n• Designed example workflows\n');
  const punctuation = result.findings.filter(f => f.code === 'BULLET_PUNCTUATION');
  assert.equal(punctuation.length, 1);
  assert.equal(punctuation[0]!.evidence.length, 1);
  assert.match(punctuation[0]!.evidence[0]!.text, /4 support channels/);
  const numbers = result.findings.filter(f => f.code === 'SMALL_NUMBER_STYLE');
  assert.equal(numbers.length, 1);
  assert.equal(numbers[0]!.severity, 'suggestion');
});

test('soft-wrapped bullet endings are inspected at the complete bullet end', () => {
  const result = analyze(context + 'EXPERIENCE\n' +
    '• Built support workflows; coordinated delivery\n  and reduced response time by 20%.\n' +
    '• Trained 12 colleagues on service processes; reviewed\n  follow-up questions and documented the answers.\n' +
    '• Improved client reporting and maintained quality\n  across regional customer service teams.\n');
  assert.equal(result.bullets.length, 3);
  assert.equal(result.bulletMetrics.averageWords, 11.7);
  assert.equal(result.findings.filter(f => f.code === 'BULLET_PUNCTUATION').length, 0);
});

test('long bullets and weak phrases are suggestions and preserve exact CRLF Unicode evidence', () => {
  const text = context.replaceAll('\n', '\r\n') + 'EXPERIENCE\r\n• Responsible for ensuring that colleagues have access to clear guidance for handling customer enquiries across multiple service channels while supporting quality reviews, documenting recurring issues and sharing practical recommendations for further improvement.\r\n';
  const result = analyze(text);
  assert.equal(result.bulletMetrics.longCount, 1);
  assert.ok(result.findings.some(f => f.code === 'WEAK_PHRASE'));
  assert.equal(result.findings.find(f => f.code === 'LONG_BULLET')!.severity, 'suggestion');
  for (const finding of result.findings) for (const evidence of finding.evidence) {
    assert.ok(evidence.start >= 0 && evidence.end > evidence.start);
    assert.equal(text.slice(evidence.start, evidence.end), evidence.text);
  }
});

test('blocked and insufficient extraction are unassessed rather than clean proofreading passes', () => {
  for (const source of [document(context, { readiness: 'blocked' }), document('No extractable resume text')]) {
    const result = analyzeTextDiagnostics(source, { asOf: '2026-10-09' });
    assert.equal(result.status, 'unassessed');
    assert.ok(result.reason);
    assert.equal(result.findings.length, 0);
    assert.ok(result.checks.every(check => check.status === 'unassessed'));
    assert.equal(result.length.assessment, 'unassessed');
  }
});

test('repeated findings are bounded without concealing the total finding count', () => {
  const result = analyze(context + 'EXPERIENCE\n' + Array(250).fill('• I recieved the the report.').join('\n'));
  assert.ok(result.findings.length <= 200);
  assert.equal(result.findingsTruncated, true);
  assert.equal(result.checks.find(check => check.category === 'spelling')!.findingCount, 250);
  assert.deepEqual(result.severityCounts, { warning: 0, review: 500, suggestion: 250 });
});

test('large line-dense inputs bound detail while retaining full section and bullet metrics', () => {
  const text = context + Array(120).fill('PROJECTS\n' + Array(6).fill('• Built a local prototype.').join('\n')).join('\n');
  const result = analyze(text);
  assert.equal(result.bulletMetrics.count, 720);
  assert.equal(result.sectionCount, 121);
  assert.equal(result.bullets.length, 500);
  assert.equal(result.sections.length, 100);
  assert.equal(result.bulletsTruncated, true);
  assert.equal(result.sectionsTruncated, true);
});

test('doubled words across a soft wrap remain detectable with exact original evidence', () => {
  const text = context + 'EXPERIENCE\n• Reviewed the\n  the report and documented the findings.';
  const result = analyze(text);
  const repeated = result.findings.find(f => f.code === 'REPEATED_WORD')!;
  assert.equal(repeated.evidence[0]!.text, 'the\n  the');
  assert.equal(text.slice(repeated.evidence[0]!.start, repeated.evidence[0]!.end), 'the\n  the');
});

test('an undated support title after a wrapped bullet does not become part of its punctuation evidence', () => {
  const text = context + 'EXPERIENCE\nSupport Consultant | Example | 2021 - 2023\n' +
    '• Trained colleagues and created learning materials; helped\n  expand regional support coverage.\n' +
    'Technical Support, L&D & Executive Communications\nExample Company | 2017 - 2021\n' +
    '• Led practical onboarding programmes across multiple teams.\n• Documented customer questions and improved service guidance.\n';
  const result = analyze(text);
  assert.equal(result.bullets[0]!.text, 'Trained colleagues and created learning materials; helped expand regional support coverage.');
  assert.equal(result.bullets[0]!.rolePeriod, 'ended');
  assert.equal(result.findings.filter(f => f.code === 'BULLET_PUNCTUATION').length, 0);
});
