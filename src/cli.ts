#!/usr/bin/env node
import { parseArgs } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import pkg from '../package.json' with { type: 'json' };
import { ResumeLensService, summarizeAnalysis } from './service.js';
import { serve } from './mcp.js';
import { generateConfig } from './config.js';
import { readAllowedFile, writeExport } from './io/files.js';
import { renderComparisonHtml } from './report/index.js';
import { checkDate, LensError, safeError } from './validation.js';
import type { FilePolicy, ReviewDecision } from './types.js';

const jobSchema = z.object({ resume: z.string().min(1).max(4096), jd: z.string().min(1).max(4096).optional(),
  requirements: z.string().min(1).max(4096).optional(), decisions: z.string().min(1).max(4096).optional(),
  confirmText: z.boolean().optional(), confirmRequirements: z.boolean().optional(), asOf: z.string().optional(), experienceLevel: z.enum(['early', 'mid', 'senior']).optional() }).strict();
const modelFileSchema = z.object({ jdText: z.string().min(1).max(50_000), requirements: z.array(z.unknown()).max(200), reviewed: z.boolean().default(false) });

const help = `Resume Lens ${pkg.version} — offline evidence review, not an employer ATS score.

Commands:
  serve  [--allow-root DIR ...] [--export-root DIR]  Start stdio MCP (waits silently).
  score  --resume FILE [--jd TXT] [--requirements JSON] [--decisions JSON]
         [--confirm-text] [--confirm-requirements] [--as-of YYYY-MM-DD] [--out DIR]
         [--experience-level early|mid|senior]  Optional advisory length range.
  batch  --manifest JSON [--out DIR]  Sequential jobs; per-job errors are isolated.
  demo   [--out DIR]                 Score two fictional resumes and save reports.
  config --client codex|claude|hermes|generic [--allow-root DIR ...] [--export-root DIR]
  doctor                            Show runtime and local paths without loading private files.

All reads must stay under --allow-root (default: current folder). Exports never overwrite.
Config only prints a snippet; it never changes client settings. No network/model calls.
Scores are provisional until extraction and requirement interpretation are reviewed.
Use --as-of for a fixed review date; omission uses today's UTC date.
`;
async function main(): Promise<void> {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    'allow-root': { type: 'string', multiple: true }, 'export-root': { type: 'string' }, out: { type: 'string' },
    resume: { type: 'string' }, jd: { type: 'string' }, requirements: { type: 'string' }, decisions: { type: 'string' },
    'confirm-text': { type: 'boolean', default: false }, 'confirm-requirements': { type: 'boolean', default: false },
    'as-of': { type: 'string' }, 'experience-level': { type: 'string' }, manifest: { type: 'string' }, client: { type: 'string' }, help: { type: 'boolean', short: 'h' },
  } });
  const command = positionals[0];
  if (values.help || !command) { process.stdout.write(help); return; }
  if (positionals.length > 1) throw new LensError('INVALID_ARGUMENTS', 'Unexpected positional arguments. Use --help.');
  const policy: FilePolicy = { allowedRoots: (values['allow-root'] ?? [process.cwd()]).map(p => path.resolve(p)),
    exportRoot: path.resolve(values.out ?? values['export-root'] ?? path.join(process.cwd(), 'reports')) };
  const asOf = checkDate(values['as-of'] ?? new Date().toISOString().slice(0, 10));
  if (command === 'serve') { await serve(policy); return; }
  if (command === 'config') { process.stdout.write(generateConfig(values.client ?? 'generic', policy)); return; }
  if (command === 'doctor') {
    process.stdout.write(JSON.stringify({ version: pkg.version, node: process.version, nodeSupported: Number(process.versions.node.split('.')[0]) >= 24,
      platform: process.platform, transport: 'stdio', modelRequired: false, runtimeNetworkRequired: false, allowedRoots: policy.allowedRoots, exportRoot: policy.exportRoot }, null, 2)); return;
  }
  const service = new ResumeLensService(policy);
  async function loadJson(file: string): Promise<unknown> { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await readAllowedFile(file, policy))); }
  type Job = z.infer<typeof jobSchema>;
  async function score(job: Job, prefix?: string) {
    const document = await service.inspect(job.resume);
    let model = job.jd ? await service.prepareFile(job.jd) : undefined;
    if (job.requirements) {
      const parsedModel = modelFileSchema.safeParse(await loadJson(job.requirements));
      if (!parsedModel.success) throw new LensError('INVALID_REQUIREMENTS', 'Requirements JSON needs jdText, requirements and an optional boolean reviewed flag.');
      const candidate = parsedModel.data;
      if (model && model.jdText !== candidate.jdText) throw new LensError('JD_MISMATCH', 'The reviewed requirement file and JD file contain different source text.');
      model ??= service.prepare(candidate.jdText);
      const review = service.review({ documentId: document.id, requirementsId: model.id, requirements: candidate.requirements,
        confirmRequirements: job.confirmRequirements ?? candidate.reviewed });
      model = service.getModel(review.requirementsId!);
    }
    const decisions = job.decisions ? await loadJson(job.decisions) as ReviewDecision[] : undefined;
    if (decisions !== undefined && !Array.isArray(decisions)) throw new LensError('INVALID_EVIDENCE', 'Decisions must be a JSON array.');
    service.review({ documentId: document.id, requirementsId: model?.id, confirmText: job.confirmText ?? false,
      ...(model && job.confirmRequirements ? { confirmRequirements: true } : {}), decisions });
    const report = service.score({ documentId: document.id, requirementsId: model?.id, asOf: job.asOf ?? asOf, experienceLevel: job.experienceLevel });
    const base = prefix ?? `review-${report.id.replace(/[^a-zA-Z0-9-]/g, '').slice(0, 60)}`;
    const json = await service.export(report.id, 'json', `${base}.json`);
    const html = await service.export(report.id, 'html', `${base}.html`);
    return { report, output: { ...summarizeAnalysis(report), exports: { json, html } } };
  }
  if (command === 'score') {
    if (!values.resume) throw new LensError('INVALID_ARGUMENTS', 'score needs --resume FILE.');
    const experience = z.enum(['early', 'mid', 'senior']).optional().safeParse(values['experience-level']);
    if (!experience.success) throw new LensError('INVALID_ARGUMENTS', 'Experience level must be early, mid or senior.');
    const { output } = await score({ resume: values.resume, jd: values.jd, requirements: values.requirements, decisions: values.decisions,
      experienceLevel: experience.data,
      confirmText: values['confirm-text'], confirmRequirements: values['confirm-requirements'] || undefined });
    process.stdout.write(JSON.stringify(output, null, 2)); return;
  }
  if (command === 'batch') {
    if (!values.manifest) throw new LensError('INVALID_ARGUMENTS', 'batch needs --manifest JSON.');
    const manifest = await loadJson(values.manifest);
    if (!Array.isArray(manifest) || manifest.length > 20) throw new LensError('INVALID_MANIFEST', 'Batch manifest must contain at most 20 jobs.');
    const results = [];
    for (const [index, raw] of manifest.entries()) {
      try {
        const job = jobSchema.safeParse(raw);
        if (!job.success) throw new LensError('INVALID_JOB', 'Each job needs valid paths, boolean confirmation flags and supported fields.');
        results.push({ index, ok: true, ...(await score(job.data, `batch-${String(index + 1).padStart(3, '0')}`)).output });
      } catch (error) { results.push({ index, ok: false, error: safeError(error) }); }
    }
    process.stdout.write(JSON.stringify(results, null, 2));
    if (results.some(r => !r.ok)) process.exitCode = 1;
    return;
  }
  if (command === 'demo') {
    const exampleRoot = fileURLToPath(new URL('../examples/', import.meta.url));
    policy.allowedRoots.push(exampleRoot);
    const requirements = path.join(exampleRoot, 'reviewed-requirements.json');
    const before = await score({ resume: path.join(exampleRoot, 'resume-before.txt'), requirements, confirmText: true }, 'demo-before');
    const after = await score({ resume: path.join(exampleRoot, 'resume-after.txt'), requirements, confirmText: true }, 'demo-after');
    const comparison = service.compare(before.report.id, after.report.id);
    const comparisonPath = await writeExport('demo-comparison.html', renderComparisonHtml(comparison), policy);
    process.stdout.write(JSON.stringify({ before: before.output, after: after.output, comparison, comparisonPath }, null, 2)); return;
  }
  throw new LensError('INVALID_COMMAND', 'Unknown command. Use --help.');
}
main().catch(error => { process.stderr.write(`${JSON.stringify({ error: safeError(error) })}\n`); process.exitCode = 1; });
