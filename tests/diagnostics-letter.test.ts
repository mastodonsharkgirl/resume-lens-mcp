import test from 'node:test';
import assert from 'node:assert/strict';
import { checkCoverLetter, summarizeCoverLetter } from '../src/core/diagnostics-letter.js';

test('cover-letter structure excludes greeting and signoff from body paragraphs and preserves sources', () => {
  const text = `Dear Ms. Rivera,\n\nI am applying for the Product Analyst role at Acme. My work combines careful customer research with clear product decisions.\n\nAt a local service business, I redesigned the support workflow and reduced response time by 25%. Customer interviews helped our team identify recurring problems and prioritize useful changes.\n\nThank you for considering my application. I would welcome an interview to discuss how this experience could support your team.\n\nSincerely,\nAlex Sample`;
  const result = checkCoverLetter(text, { targetRole: 'Product Analyst', company: 'Acme' });
  assert.equal(result.stats.bodyParagraphs, 3);
  assert.equal(result.checks.find(check => check.id === 'greeting')?.status, 'pass');
  assert.equal(result.checks.find(check => check.id === 'named_addressee')?.status, 'pass');
  assert.equal(result.checks.find(check => check.id === 'signoff')?.status, 'pass');
  assert.equal(result.checks.find(check => check.id === 'role_early')?.status, 'pass');
  assert.equal(result.checks.find(check => check.id === 'closing_ask')?.status, 'pass');
  assert.equal(result.checks.find(check => check.id === 'concrete_number')?.status, 'pass');
  assert.equal(result.checks.find(check => check.id === 'word_count')?.status, 'review');
  assert.equal(result.checks.length, 13);
  for (const check of result.checks) for (const quote of check.evidence) assert.equal(text.slice(quote.start, quote.end), quote.text);
});

test('placeholders, generic greeting, cliches, hedges and repetitive I openings are review findings', () => {
  const text = 'Dear Hiring Manager,\n\nI am a results-driven professional applying for [Job Title]. I believe I may be a good fit. I have a proven track record.\n\nI can add value. I hope to maybe discuss my experience.\n\nRegards,\n[Your Name]';
  const result = checkCoverLetter(text);
  for (const id of ['named_addressee', 'placeholders', 'cliches', 'hedges', 'first_person_openings', 'signoff']) {
    assert.equal(result.checks.find(check => check.id === id)?.status, 'review', id);
  }
  assert.equal(result.checks.find(check => check.id === 'role_early')?.status, 'unassessed');
});

test('a date and a phone number alone do not count as quantified achievements', () => {
  const result = checkCoverLetter('9 October 2026\n+1 555 012 3456\n\nDear Team,\n\nI apply for the role advertised on 2026-10-09. My phone is 555-012-3456.\n\nKind regards,\nAlex Sample');
  assert.equal(result.checks.find(check => check.id === 'concrete_number')?.status, 'review');
  assert.ok(result.limitations.some(value => /truth|accuracy|proof/i.test(value)));
});

test('bare and international phone numbers are excluded but currency and measured scope remain concrete', () => {
  for (const number of ['9876543210', '+91 98765 43210', '(555) 012 3456']) {
    const result = checkCoverLetter(`Dear Team,\n\nPlease reach me at ${number}.\n\nRegards,\nAlex Sample`);
    assert.equal(result.checks.find(check => check.id === 'concrete_number')?.status, 'review', number);
  }
  const result = checkCoverLetter('Dear Team,\n\nI tracked ₹10000000 across 40 accounts.\n\nRegards,\nAlex Sample');
  assert.equal(result.checks.find(check => check.id === 'concrete_number')?.status, 'pass');
});

test('targeting is assessed against supplied role/company and optional JD terms stay lexical', () => {
  const text = 'Dear Jordan,\n\nI am applying for the Data Analyst role at Northwind. I used SQL to reconcile 40 invoices.\n\nThank you. I would welcome an interview.\n\nBest regards,\nAlex Sample';
  const result = checkCoverLetter(text, { targetRole: 'Product Manager', company: 'Contoso', jdText: 'Required:\nSQL\nPython' });
  assert.equal(result.checks.find(check => check.id === 'role_early')?.status, 'review');
  assert.equal(result.personalization?.status, 'review');
  assert.equal(result.keywordCoverage?.items.find(item => item.keyword.term === 'SQL')?.status, 'matched');
  assert.equal(result.keywordCoverage?.items.find(item => item.keyword.term === 'Python')?.status, 'missing');
});

test('empty letters remain unassessed and bounded inputs prevent unlimited diagnostics work', () => {
  const result = checkCoverLetter('  ');
  assert.equal(result.stats.words, 0);
  assert.ok(result.checks.every(check => check.status === 'unassessed'));
  assert.throws(() => checkCoverLetter('x'.repeat(50_001)), /50,?000/);
});

test('cover-letter summaries reveal neither private names nor supplied company and role', () => {
  const report = checkCoverLetter('Dear Jordan Secretperson,\n\nI apply for Confidential Manager at Privatebrand. I led 12 launches.\n\nPlease interview me.\n\nSincerely,\nAlex Confidential', { targetRole: 'Confidential Manager', company: 'Privatebrand', jdText: 'Required:\nSQL' });
  const summary = JSON.stringify(summarizeCoverLetter(report));
  for (const privateValue of ['Jordan Secretperson', 'Confidential Manager', 'Privatebrand', 'Alex Confidential', 'I led']) assert.ok(!summary.includes(privateValue));
  assert.equal(summarizeCoverLetter(report).checks.length, 13);
});
