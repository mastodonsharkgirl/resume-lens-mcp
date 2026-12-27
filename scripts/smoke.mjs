// Exercise the built server with a real MCP client, without a model or private files.
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import pkg from '../package.json' with { type: 'json' };

const client = new Client({ name: 'resume-lens-smoke', version: pkg.version });
const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const guard = new URL('../tests/fixtures/deny-network.mjs', import.meta.url);
const marker = 'Fictional Lens Reviewer';

async function call(name, args) {
  const result = await client.callTool({ name, arguments: args });
  assert.ok(!result.isError && result.structuredContent, `${name} failed`);
  assert.ok(!JSON.stringify(result).includes(marker), `${name} exposed the synthetic name`);
  return result.structuredContent;
}

const root = await mkdtemp(path.join(tmpdir(), 'resume-lens-smoke-'));
try {
  const resume = path.join(root, 'resume.txt');
  await writeFile(resume, `${marker}\nEXPERIENCE\nBuilt Python tools to reconcile weekly invoices.`);
  await client.connect(new StdioClientTransport({
    command: process.execPath,
    args: ['--import', guard.href, cli, 'serve', '--allow-root', root, '--export-root', root],
  }));
  assert.equal(client.getServerVersion()?.version, pkg.version, 'MCP version differs from package.json');
  const { tools } = await client.listTools();
  for (const name of ['inspect_resume', 'prepare_requirements', 'score_resume']) {
    assert.ok(tools.some(tool => tool.name === name), `Missing MCP tool: ${name}`);
  }
  const { documentId } = await call('inspect_resume', { path: resume });
  const { id: requirementsId } = await call('prepare_requirements', {
    text: 'Required qualifications\n- Experience with Python.',
  });
  assert.ok(documentId && requirementsId, 'Missing document or requirement model ID');
  const summary = await call('score_resume', { documentId, requirementsId, asOf: '2026-10-08' });
  assert.ok(summary.analysisId);
  assert.equal(summary.state, 'draft');
  console.log(`Resume Lens ${pkg.version} | stdio OK | draft analysis | synthetic name withheld`);
} finally {
  try {
    await client.close();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
