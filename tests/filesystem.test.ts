import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { readAllowedFile, writeExport } from '../src/io/files.js';

async function environment(t: import('node:test').TestContext) {
  const base = await mkdtemp(path.join(tmpdir(), 'resume-lens-io-'));
  t.after(() => rm(base, { recursive: true, force: true }));
  const root = path.join(base, 'input'), outside = path.join(base, 'outside'), exportRoot = path.join(base, 'exports');
  await Promise.all([mkdir(root), mkdir(outside)]);
  return { base, root, outside, policy: { allowedRoots: [root], exportRoot } };
}

test('reads only regular local files within an explicitly allowed root', async t => {
  const { root, outside, policy } = await environment(t);
  const file = path.join(root, 'resume.txt'); await writeFile(file, 'Synthetic resume.');
  assert.equal((await readAllowedFile(file, policy)).toString(), 'Synthetic resume.');
  const secret = path.join(outside, 'other.txt'); await writeFile(secret, 'Outside.');
  await assert.rejects(readAllowedFile(secret, policy), { code: 'PATH_NOT_ALLOWED' });
  await assert.rejects(readAllowedFile(root, policy), { code: 'NOT_REGULAR_FILE' });
});

test('rejects remote, device, alternate-stream and traversal input paths', async t => {
  const { root, policy } = await environment(t);
  for (const input of ['https://example.invalid/a.pdf', 'file:///a.pdf', '\\\\server\\share\\a.pdf', '//server/share/a.pdf', '\\\\?\\C:\\a.pdf', 'C:resume.txt', path.join(root, 'resume.txt:stream'), `${root}${path.sep}..${path.sep}outside${path.sep}a.txt`]) {
    await assert.rejects(readAllowedFile(input, policy), { code: 'INVALID_PATH' });
  }
});

test('rejects symlink and junction escapes from an allowed root', async t => {
  const { root, outside, policy } = await environment(t);
  await writeFile(path.join(outside, 'resume.txt'), 'Outside.');
  await symlink(outside, path.join(root, 'linked'), process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(readAllowedFile(path.join(root, 'linked', 'resume.txt'), policy), { code: 'PATH_NOT_ALLOWED' });
});

test('enforces ten MiB before returning file content', async t => {
  const { root, policy } = await environment(t);
  const file = path.join(root, 'large.txt'); await writeFile(file, Buffer.alloc(10 * 1024 * 1024 + 1));
  await assert.rejects(readAllowedFile(file, policy), { code: 'FILE_TOO_LARGE' });
});

test('exports exclusively into the export root and preserves existing content', async t => {
  const { policy } = await environment(t);
  const output = await writeExport('analysis.json', '{"synthetic":true}', policy);
  assert.equal(output, path.join(policy.exportRoot, 'analysis.json'));
  await assert.rejects(writeExport('analysis.json', 'replaced', policy), { code: 'EXPORT_EXISTS' });
  assert.equal(await readFile(output, 'utf8'), '{"synthetic":true}');
  for (const name of ['../outside.json', '..\\outside.json', '/outside.json', 'report.json:stream', 'CON.json', 'report.json.', 'nested/report.html']) {
    await assert.rejects(writeExport(name, 'invalid', policy), { code: 'INVALID_EXPORT_NAME' });
  }
});

test('exclusive export refuses an existing symlink or junction target', async t => {
  const { outside, policy } = await environment(t);
  await mkdir(policy.exportRoot);
  await symlink(outside, path.join(policy.exportRoot, 'analysis.json'), process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(writeExport('analysis.json', 'invalid', policy), { code: 'EXPORT_EXISTS' });
});
