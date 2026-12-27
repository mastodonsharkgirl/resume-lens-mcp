import { fork, type ForkOptions } from 'node:child_process';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FilePolicy, ResumeDocument } from '../types.js';
import { readAllowedFile } from './files.js';
import { DocumentIoError, isIoErrorCode } from './errors.js';
import { PARSE_TIMEOUT_MS, PARSER_HEAP_MIB } from './limits.js';
import { fromText } from './text.js';

export const documentFromText = fromText;
let parserActive = false;

function loaderArguments(): string[] {
  const args: string[] = [];
  for (let index = 0; index < process.execArgv.length; index++) {
    const arg = process.execArgv[index]!;
    if (['--import', '--loader', '--experimental-loader'].includes(arg)) {
      const value = process.execArgv[++index]; if (value) args.push(arg, value);
    } else if (/^--(?:import|loader|experimental-loader)=/.test(arg)) args.push(arg);
  }
  // V8's young generation occupies three semi-spaces. Bound it too, rather than
  // claiming that an old-space flag alone limits the complete JavaScript heap.
  return [...args, `--max-old-space-size=${PARSER_HEAP_MIB - 3}`, '--max-semi-space-size=1'];
}

async function isolatedParse(data: Buffer, kind: ResumeDocument['kind']): Promise<ResumeDocument> {
  const extension = import.meta.url.endsWith('.ts') ? 'ts' : 'js';
  const worker = fileURLToPath(new URL(`./parser-worker.${extension}`, import.meta.url));
  return new Promise((resolve, reject) => {
    const forkOptions: ForkOptions & { windowsHide: boolean } = {
      execArgv: loaderArguments(), serialization: 'advanced', windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
      // Avoid inherited Node options disabling or expanding the explicit parser heap cap.
      env: { ...process.env, NODE_OPTIONS: '' },
    };
    const child = fork(worker, [], forkOptions);
    // The worker exits after flushing its IPC reply. Keep the parser slot until
    // the process and its stdio streams have actually closed.
    let document: ResumeDocument | undefined;
    let failure: DocumentIoError | undefined;
    const abort = (error: DocumentIoError) => {
      failure ??= error;
      if (child.pid && !child.killed) child.kill('SIGKILL');
    };
    const timer = setTimeout(() => abort(new DocumentIoError('PARSE_TIMEOUT')), PARSE_TIMEOUT_MS);
    // PDF/library diagnostics may contain source data. Never forward either stream to the host.
    child.stdout?.resume(); child.stderr?.resume();
    child.once('error', () => abort(new DocumentIoError('PARSE_FAILED')));
    child.once('message', (message: unknown) => {
      const reply = message as { ok?: boolean; document?: ResumeDocument; code?: unknown };
      if (reply.ok && reply.document) document = reply.document;
      else failure ??= new DocumentIoError(isIoErrorCode(reply.code) ? reply.code : 'PARSE_FAILED');
    });
    child.once('close', code => {
      clearTimeout(timer);
      if (failure) reject(failure);
      else if (code === 0 && document) resolve(document);
      else reject(new DocumentIoError('PARSE_FAILED'));
    });
    child.send({ data, kind }, error => { if (error) abort(new DocumentIoError('PARSE_FAILED')); });
  });
}

export async function inspectDocument(filePath: string, policy: FilePolicy): Promise<ResumeDocument> {
  if (parserActive) throw new DocumentIoError('PARSER_BUSY');
  parserActive = true;
  try {
    const data = await readAllowedFile(filePath, policy);
    const extension = path.extname(filePath).toLowerCase();
    const kind = extension === '.pdf' ? 'pdf' : extension === '.docx' ? 'docx' : extension === '.txt' ? 'text' : undefined;
    if (!kind) throw new DocumentIoError('UNSUPPORTED_FORMAT');
    const result = await isolatedParse(data, kind);
    const hash = createHash('sha256').update(data).digest('hex');
    return { ...result, id: `doc_${hash.slice(0, 24)}`, name: path.basename(filePath), hash, stats: { ...result.stats, bytes: data.length } };
  } finally { parserActive = false; }
}
