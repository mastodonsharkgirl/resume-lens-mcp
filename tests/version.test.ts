import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';

const run = promisify(execFile);
const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

test('doctor reports the public package version', async () => {
  const { stdout } = await run(process.execPath, ['--import', 'tsx', 'src/cli.ts', 'doctor']);
  assert.equal(JSON.parse(stdout).version, version);
});

test('help identifies the same public release', async () => {
  const { stdout } = await run(process.execPath, ['--import', 'tsx', 'src/cli.ts', '--help']);
  assert.ok(stdout.startsWith(`Resume Lens ${version} `), stdout.split('\n')[0]);
});
