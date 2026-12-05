import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { pdf, textAt, zip, docxEntries } from './fixtures/documents/synthetic.js';
const run = promisify(execFile);
const guard = pathToFileURL(path.resolve('tests/fixtures/deny-network.mjs')).href;

test('PDF, DOCX and text scoring runs with Node networking blocked in parent and parser workers', { timeout: 60_000 }, async () => {
  const { stdout: control } = await run(process.execPath, ['--import', guard, '--input-type=module', '-e', "try { await fetch('https://example.invalid'); } catch(e) { console.log(e.message); }"]);
  assert.match(control, /TEST_NETWORK_DISABLED/);
  const root = await mkdtemp(path.join(tmpdir(), 'lens-offline-'));
  const text = 'Built Python utilities for customer reports.';
  for (const [name, data] of [['resume.pdf', pdf([textAt(text)])], ['resume.docx', zip(docxEntries(text))], ['resume.txt', text]] as const) {
    const file = path.join(root, name); await writeFile(file, data);
    const { stdout, stderr } = await run(process.execPath, ['--import', guard, '--import', 'tsx', 'src/cli.ts', 'score', '--resume', file,
      '--allow-root', root, '--as-of', '2026-10-08', '--out', path.join(root, `${name}-reports`)]);
    assert.equal(JSON.parse(stdout).state, 'no_jd');
    assert.equal(stderr, '');
  }
});
