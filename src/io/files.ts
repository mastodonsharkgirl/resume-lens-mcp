import { constants } from 'node:fs';
import { open, mkdir, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import type { FilePolicy } from '../types.js';
import { DocumentIoError, safeIoError } from './errors.js';
import { MAX_FILE_BYTES } from './limits.js';

function localPath(value: string): string {
  const driveAbsolute = process.platform === 'win32' && /^[a-z]:[\\/]/i.test(value);
  const withoutDrive = driveAbsolute ? value.slice(2) : value;
  if (!value || /[\x00-\x1f]/.test(value) || /^[\\/]{2}/.test(value) || withoutDrive.includes(':') || value.split(/[\\/]/).includes('..')) {
    throw new DocumentIoError('INVALID_PATH');
  }
  if (process.platform === 'win32' && withoutDrive.split(/[\\/]/).some(part => /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))) {
    throw new DocumentIoError('INVALID_PATH');
  }
  return path.resolve(value);
}

function within(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return relative === '' || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith(`..${path.sep}`));
}

async function readRoots(policy: FilePolicy): Promise<string[]> {
  try {
    const roots = policy.allowedRoots.length ? policy.allowedRoots : [process.cwd()];
    return await Promise.all(roots.map(async root => {
      const actual = await realpath(localPath(root));
      if (!(await stat(actual)).isDirectory()) throw new DocumentIoError('INVALID_ROOT');
      return actual;
    }));
  } catch { throw new DocumentIoError('INVALID_ROOT'); }
}

export async function readAllowedFile(filePath: string, policy: FilePolicy): Promise<Buffer> {
  const requested = localPath(filePath), roots = await readRoots(policy);
  try {
    const actual = await realpath(requested);
    if (!roots.some(root => within(root, actual))) throw new DocumentIoError('PATH_NOT_ALLOWED');
    const initial = await stat(actual);
    if (!initial.isFile()) throw new DocumentIoError('NOT_REGULAR_FILE');
    if (initial.size > MAX_FILE_BYTES) throw new DocumentIoError('FILE_TOO_LARGE');
    const handle = await open(actual, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    try {
      const opened = await handle.stat(), current = await realpath(requested);
      if (!opened.isFile()) throw new DocumentIoError('NOT_REGULAR_FILE');
      if (!roots.some(root => within(root, current))) throw new DocumentIoError('PATH_NOT_ALLOWED');
      const currentStat = await stat(current);
      if (current !== actual || opened.dev !== initial.dev || opened.ino !== initial.ino || currentStat.ino !== opened.ino || currentStat.dev !== opened.dev) {
        throw new DocumentIoError('FILE_UNAVAILABLE');
      }
      if (opened.size > MAX_FILE_BYTES) throw new DocumentIoError('FILE_TOO_LARGE');
      const chunks: Buffer[] = [];
      let total = 0;
      for (;;) {
        const chunk = Buffer.allocUnsafe(Math.min(64 * 1024, MAX_FILE_BYTES + 1 - total));
        const { bytesRead } = await handle.read(chunk, 0, chunk.length, null);
        if (!bytesRead) break;
        total += bytesRead;
        if (total > MAX_FILE_BYTES) throw new DocumentIoError('FILE_TOO_LARGE');
        chunks.push(chunk.subarray(0, bytesRead));
      }
      return Buffer.concat(chunks, total);
    } finally { await handle.close(); }
  } catch (error) { throw safeIoError(error, 'FILE_UNAVAILABLE'); }
}

export async function writeExport(name: string, data: string, policy: FilePolicy): Promise<string> {
  if (!/^[a-z0-9][a-z0-9._-]{0,127}\.(?:json|html|txt)$/i.test(name) || name.length > 128 || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) {
    throw new DocumentIoError('INVALID_EXPORT_NAME');
  }
  try {
    const configured = localPath(policy.exportRoot);
    await mkdir(configured, { recursive: true });
    const root = await realpath(configured);
    if (!(await stat(root)).isDirectory()) throw new DocumentIoError('EXPORT_FAILED');
    const output = path.join(root, name);
    const handle = await open(output, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0), 0o600);
    try {
      if (await realpath(configured) !== root || await realpath(output) !== output) throw new DocumentIoError('EXPORT_FAILED');
      await handle.writeFile(data, 'utf8');
    } finally { await handle.close(); }
    return output;
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === 'EEXIST') throw new DocumentIoError('EXPORT_EXISTS');
    throw safeIoError(error, 'EXPORT_FAILED');
  }
}
