import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

test('real stdio protocol exposes bounded analysis, resources and prompts with summary privacy', { timeout: 30_000 }, async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'lens-mcp-'));
  await writeFile(path.join(dir, 'resume.txt'), 'EXPERIENCE\nSensitive Person Token\nBuilt Python workflows for customer reporting.');
  const client = new Client({ name: 'lens-integration-test', version: '1' });
  const transport = new StdioClientTransport({ command: process.execPath,
    args: ['--import', 'tsx', 'src/cli.ts', 'serve', '--allow-root', dir, '--export-root', path.join(dir, 'reports')], stderr: 'pipe' });
  let stderr = ''; transport.stderr?.on('data', chunk => { stderr += chunk.toString(); });
  try {
    await client.connect(transport);
    const tools = (await client.listTools()).tools;
    assert.deepEqual(tools.map(t => t.name).sort(), ['check_cover_letter', 'compare_versions', 'export_report', 'export_resume_text', 'extract_job_keywords', 'inspect_resume', 'prepare_evidence_review', 'prepare_requirements', 'review_evidence', 'scan_resume_keywords', 'score_resume']);
    assert.equal(tools.find(t => t.name === 'review_evidence')?.annotations?.readOnlyHint, false);
    assert.equal(tools.find(t => t.name === 'score_resume')?.annotations?.readOnlyHint, true);
    assert.ok((await client.listResources()).resources.some(r => r.uri === 'resume-lens://rubric'));
    assert.match(JSON.stringify(await client.readResource({ uri: 'resume-lens://rubric' })), /required/i);
    const prompt = await client.getPrompt({ name: 'review_resume' });
    assert.ok(prompt.messages.length > 0);
    const docResult = await client.callTool({ name: 'inspect_resume', arguments: { path: path.join(dir, 'resume.txt') } });
    assert.equal(JSON.stringify(docResult).includes('Sensitive Person'), false);
    const doc = docResult.structuredContent as { documentId: string };
    assert.ok(doc.documentId);
    const jdResult = await client.callTool({ name: 'prepare_requirements', arguments: { text: 'Required Qualifications\nPython experience' } });
    const jd = jdResult.structuredContent as { id: string };
    const result = await client.callTool({ name: 'score_resume', arguments: { documentId: doc.documentId, requirementsId: jd.id, asOf: '2026-10-08' } });
    assert.equal(result.isError, undefined);
    assert.equal(JSON.stringify(result).includes('Sensitive Person'), false);
    const summary = result.structuredContent as { analysisId: string; state: string };
    assert.equal(summary.state, 'draft');
    await client.callTool({ name: 'review_evidence', arguments: { documentId: doc.documentId, requirementsId: jd.id, confirmText: true, confirmRequirements: true } });
    const reviewed = await client.callTool({ name: 'score_resume', arguments: { documentId: doc.documentId, requirementsId: jd.id, asOf: '2026-10-08', detail: 'evidence' } });
    assert.match(JSON.stringify(reviewed), /Sensitive Person/);
    const analysis = reviewed.structuredContent as { id: string; readiness: string; coverage: { required: { percent: number } } };
    assert.equal(analysis.readiness, 'ready');
    assert.equal(analysis.coverage.required.percent, 100);
    await writeFile(path.join(dir, 'job.txt'), 'Required Qualifications\nPython experience');
    const cli = await promisify(execFile)(process.execPath, ['--import', 'tsx', 'src/cli.ts', 'score', '--resume', path.join(dir, 'resume.txt'),
      '--jd', path.join(dir, 'job.txt'), '--allow-root', dir, '--out', path.join(dir, 'cli-reports'), '--confirm-text', '--confirm-requirements', '--as-of', '2026-10-08']);
    assert.deepEqual(JSON.parse(cli.stdout).coverage, analysis.coverage);
    const comparison = await client.callTool({ name: 'compare_versions', arguments: { beforeAnalysisId: summary.analysisId, afterAnalysisId: analysis.id } });
    assert.equal((comparison.structuredContent as { comparable: boolean }).comparable, true);
    const exported = await client.callTool({ name: 'export_report', arguments: { analysisId: summary.analysisId, format: 'json', filename: 'result.json' } });
    const saved = exported.structuredContent as { path: string };
    assert.match(await readFile(saved.path, 'utf8'), /Sensitive Person/);
    const rejected = await client.callTool({ name: 'inspect_resume', arguments: { path: path.join(process.cwd(), 'package.json') } });
    assert.equal(rejected.isError, true);
    assert.equal(JSON.stringify(rejected).includes('stack'), false);
    assert.equal(stderr.includes('Sensitive Person'), false);
  } finally { await client.close(); }
});
