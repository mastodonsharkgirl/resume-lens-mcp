import test from 'node:test';
import assert from 'node:assert/strict';
import { convertResumeText } from '../src/core/plain-text.js';

test('plain-text cleaning normalizes only typography and keeps claims, numbers, technical tokens and line order', () => {
  const input = 'Zoë — Engineer\n• Built C++/C# tooling for 39 students; target: 80+.\n“Ofﬁce” costs €1,200; x−y = 5.\nScholarship\u00a0review\u200b';
  const result = convertResumeText(input, 'clean');
  assert.equal(result.text, 'Zoë - Engineer\n- Built C++/C# tooling for 39 students; target: 80+.\n"Office" costs €1,200; x−y = 5.\nScholarship review');
  assert.ok(result.changes.length);
  assert.equal(convertResumeText(input, 'exact').text, input);
  assert.equal(convertResumeText(input, 'exact').changes.length, 0);
});

test('typographic cleaning never rewrites or unwraps resume content', () => {
  const input = 'EXPERIENCE\nBuilt a local MVP;\nnot a production deployment.\n- A/B testing is not evidenced.';
  assert.equal(convertResumeText(input, 'clean').text, input);
  assert.equal(convertResumeText('•\n\nEDUCATION\nBachelor of Arts', 'clean').text, '- \n\nEDUCATION\nBachelor of Arts');
});
