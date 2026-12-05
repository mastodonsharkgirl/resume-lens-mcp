import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = await mkdtemp(path.join(tmpdir(), 'resume-lens-demo-'));
try {
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['dist/cli.js', 'demo', '--out', root], { stdio: 'inherit' });
    child.once('error', reject);
    child.once('exit', code => code === 0 ? resolve() : reject(new Error(`Synthetic demo exited with code ${code}.`)));
  });
} finally {
  await rm(root, { recursive: true, force: true });
}
