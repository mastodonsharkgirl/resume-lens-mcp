import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
const run = promisify(execFile);
test('CLI scoring stays usable offline and prints machine-readable summary', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'lens-cli-'));
  await writeFile(path.join(root, 'r.txt'), 'EXPERIENCE\nBuilt Python invoice reports for finance.');
  const { stdout } = await run(process.execPath, ['--import', 'tsx', 'src/cli.ts', 'score', '--resume', path.join(root, 'r.txt'), '--allow-root', root, '--as-of', '2026-10-08', '--out', path.join(root, 'out')]);
  const result = JSON.parse(stdout);
  assert.equal(result.state, 'no_jd');
  assert.equal(result.coverage.required.percent, null);
  assert.equal((await readdir(path.join(root, 'out'))).length, 2);
});
test('config generation uses executable argument arrays and does not change client settings', async () => {
  const { stdout } = await run(process.execPath, ['--import', 'tsx', 'src/cli.ts', 'config', '--client', 'claude', '--allow-root', process.cwd()]);
  const config = JSON.parse(stdout);
  assert.equal(config.mcpServers['resume-lens'].command, process.execPath);
  assert.ok(config.mcpServers['resume-lens'].args.includes('--allow-root'));
});

test('batch isolates an invalid boolean and continues scoring valid jobs', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'lens-batch-'));
  const resume = path.join(root, 'r.txt');
  await writeFile(resume, 'EXPERIENCE\nBuilt Python invoice reports for finance.');
  const manifest = path.join(root, 'batch.json');
  await writeFile(manifest, JSON.stringify([{ resume, confirmText: 'false' }, { resume, confirmText: false }]));
  let output = '';
  await assert.rejects(run(process.execPath, ['--import', 'tsx', 'src/cli.ts', 'batch', '--manifest', manifest, '--allow-root', root, '--out', path.join(root, 'out')]), (error: unknown) => {
    output = (error as { stdout: string }).stdout; return true;
  });
  const results = JSON.parse(output);
  assert.equal(results[0].ok, false);
  assert.equal(results[0].error.code, 'INVALID_JOB');
  assert.equal(results[1].ok, true);
});

test('reviewed model files reject non-boolean review flags', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'lens-model-'));
  const resume = path.join(root, 'r.txt');
  await writeFile(resume, 'EXPERIENCE\nBuilt Python invoice reports for finance.');
  const model = path.join(root, 'model.json');
  await writeFile(model, JSON.stringify({ jdText: 'Required Python', requirements: [], reviewed: 'false' }));
  await assert.rejects(run(process.execPath, ['--import', 'tsx', 'src/cli.ts', 'score', '--resume', resume, '--requirements', model, '--allow-root', root, '--out', path.join(root, 'out')]), (e: unknown) => {
    assert.match((e as { stderr: string }).stderr, /INVALID_REQUIREMENTS/); return true;
  });
});
