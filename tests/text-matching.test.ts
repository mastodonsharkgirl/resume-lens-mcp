import test from 'node:test';
import assert from 'node:assert/strict';
import { createTermMatcher, matchesTerm, sourceQuote, statements } from '../src/core/text.js';
import { fromText } from '../src/io/text.js';

test('reused matching preserves Unicode, aliases, literal punctuation and whole-term boundaries', () => {
  const cases: [string, string, boolean][] = [
    ['Built Ｐｙｔｈｏｎ tools', 'Python', true],
    ['Used Structured\nQuery Language for reports', 'sql', true],
    ['Used JavaScript for reports', 'Java', false],
    ['Used Java for reports', 'Java', true],
    ['Used C++ for reports', 'C++', true],
    ['Used C+++ for reports', 'C++', false],
    ['Used C# for reports', 'C#', true],
    ['Used A[0] for reports', 'A[0]', true],
    ['Used A0 for reports', 'A[0]', false],
    ['Used prefixPython for reports', 'Python', false],
    ['Used Python工具 for reports', 'Python', false],
    ['Used CRM for reports', 'customer relationship management', true],
    ['Used Python for reports', '   ', false],
  ];
  const reused = createTermMatcher();
  for (let pass = 0; pass < 3; pass++) {
    for (const [text, term, expected] of cases) {
      assert.equal(reused(text, term), expected, `${term}: ${text}`);
      assert.equal(matchesTerm(text, term), expected);
    }
  }
});

test('one-pass statement locators preserve exact line and PDF page references', () => {
  for (const newline of ['\n', '\r\n', '\r']) {
    const text = ['EXPERIENCE', '', 'Built Python tools. Used SQL for reports;', '  - Improved support across teams.', '', 'Used Java.'].join(newline);
    const document = fromText(text);
    for (const kind of ['text', 'pdf'] as const) {
      const input = { ...document, kind, spans: [{ start: 0, end: document.text.length, text: document.text, page: 2 }] };
      for (const statement of statements(input)) {
        assert.deepEqual(statement.quote, sourceQuote(input.text, statement.quote.start, statement.quote.end, input));
      }
    }
  }
});

test('analysis-scoped matching does not reuse a previous resume or a previous requirement result', () => {
  const first = createTermMatcher(), next = createTermMatcher();
  assert.equal(first('Built Python reports.', 'Python'), true);
  assert.equal(first('Built SQL reports.', 'Python'), false);
  assert.equal(first('Built SQL reports.', 'SQL'), true);
  assert.equal(next('Built SQL reports.', 'Python'), false);
  assert.equal(next('Built Python reports.', 'SQL'), false);
});
