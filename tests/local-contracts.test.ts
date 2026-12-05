import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Validator, type Schema } from '@cfworker/json-schema';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { docxEntries, pdf, textAt, zip } from './fixtures/documents/synthetic.js';
import { localOutputSchemas } from '../src/local-output-schemas.js';

const sentinel = 'Private Contract Sentinel';
const resume = `${sentinel}\nprivate.contract@example.test\nEXPERIENCE\nAnalyst | Example Company | Jan 2021 - Dec 2024\n- Built Python workflows for 12 customer reporting teams.\nEDUCATION\nBSc Computing | Example College | 2020\nSKILLS\nPython, SQL`;
const jd = 'Required Qualifications\nPython experience\nPreferred Qualifications\nSQL experience';
const letter = `Dear Hiring Manager,\n\nI am applying for the Analyst role at Example Company. I built Python reports for 12 teams.\n\nSincerely,\n${sentinel}`;
const names = ['check_cover_letter', 'compare_versions', 'export_report', 'export_resume_text', 'extract_job_keywords', 'inspect_resume', 'prepare_evidence_review', 'prepare_requirements', 'review_evidence', 'scan_resume_keywords', 'score_resume'];

async function session(work: (client: Client, dir: string, validators: Map<string, Validator>) => Promise<void>) {
  const dir = await mkdtemp(path.join(tmpdir(), 'lens-local-contract-'));
  await writeFile(path.join(dir, 'resume.txt'), resume);
  const client = new Client({ name: 'local-contract-tests', version: '1' });
  const transport = new StdioClientTransport({ command: process.execPath,
    args: ['--import', 'tsx', 'src/cli.ts', 'serve', '--allow-root', dir, '--export-root', path.join(dir, 'reports')], stderr: 'pipe' });
  let stderr = '';
  transport.stderr?.on('data', chunk => { stderr += chunk.toString(); });
  try {
    await client.connect(transport);
    const tools = (await client.listTools()).tools;
    assert.deepEqual(tools.map(tool => tool.name).sort(), names);
    const validators = new Map<string, Validator>();
    for (const tool of tools) {
      assert.equal(tool.outputSchema?.type, 'object', `${tool.name} must publish an object output contract`);
      const validator = new Validator(tool.outputSchema as Schema, '7');
      assert.equal(validator.validate({}).valid, false, `${tool.name} cannot promise an empty success`);
      assert.equal(validator.validate({ error: { code: 'NOT_FOUND', message: 'No such item.' } }).valid, true, `${tool.name} must describe controlled errors`);
      assert.equal(validator.validate({ error: { code: 'NOT_FOUND', message: 'No such item.', stack: 'private stack' } }).valid, false);
      validators.set(tool.name, validator);
    }
    await work(client, dir, validators);
    assert.equal(stderr.includes(sentinel), false, 'stderr must not disclose resume text');
  } finally { await client.close(); await rm(dir, { recursive: true, force: true }); }
}

async function call(client: Client, validators: Map<string, Validator>, name: string, args: Record<string, unknown>, errorCode?: string) {
  const result = await client.callTool({ name, arguments: args });
  assert.equal(result.isError, errorCode ? true : undefined, `${name}: ${JSON.stringify(result)}`);
  const data = result.structuredContent!;
  assert.ok(data, `${name} must retain structuredContent`);
  const validation = validators.get(name)!.validate(data);
  assert.equal(validation.valid, true, `${name}: ${JSON.stringify(validation.errors)}`);
  assert.deepEqual(localOutputSchemas[name as keyof typeof localOutputSchemas].parse(data), data, 'runtime validation must preserve the published result');
  assert.deepEqual(JSON.parse((result.content as { text: string }[])[0]!.text), data, 'text and structured content must agree');
  assert.equal('ok' in data, false, 'local responses must preserve their existing flat shape');
  if (errorCode) assert.equal((data.error as { code: string }).code, errorCode);
  else {
    assert.equal(validators.get(name)!.validate({ ...data, error: { code: 'NOT_FOUND', message: 'No such item.' } }).valid, false, 'success and error branches must be exclusive');
  }
  return data as Record<string, any>;
}

function rejects(validators: Map<string, Validator>, name: keyof typeof localOutputSchemas, data: unknown) {
  assert.equal(validators.get(name)!.validate(data).valid, false, `${name}: published schema must reject the malformed result`);
  assert.equal(localOutputSchemas[name].safeParse(data).success, false, `${name}: runtime schema must reject the same malformed result`);
}

test('local discovery contracts validate every success tool through a real stdio client', { timeout: 30_000 }, async () => {
  await session(async (client, dir, validators) => {
    const doc = await call(client, validators, 'inspect_resume', { path: path.join(dir, 'resume.txt') });
    assert.equal(JSON.stringify(doc).includes(sentinel), false);
    assert.equal('text' in doc, false);
    const model = await call(client, validators, 'prepare_requirements', { text: jd });
    await call(client, validators, 'review_evidence', { documentId: doc.documentId, requirementsId: model.id, confirmText: true, confirmRequirements: true });
    const summary = await call(client, validators, 'score_resume', { documentId: doc.documentId, requirementsId: model.id, asOf: '2026-10-13' });
    assert.equal(JSON.stringify(summary).includes(sentinel), false);
    assert.equal(JSON.stringify(summary).includes('private.contract@example.test'), false);
    rejects(validators, 'score_resume', { ...summary, diagnostics: { ...summary.diagnostics, resumeText: resume } });
    const evidence = await call(client, validators, 'score_resume', { documentId: doc.documentId, requirementsId: model.id, asOf: '2026-10-13', detail: 'evidence' });
    assert.equal(evidence.document.text, resume);
    await call(client, validators, 'extract_job_keywords', { text: jd });
    for (const detail of ['summary', 'evidence']) {
      const scan = await call(client, validators, 'scan_resume_keywords', { documentId: doc.documentId, requirementsId: model.id, asOf: '2026-10-13', detail });
      const cover = await call(client, validators, 'check_cover_letter', { text: letter, jdText: jd, targetRole: 'Analyst', company: 'Example Company', detail });
      if (detail === 'summary') {
        assert.equal(JSON.stringify([scan, cover]).includes(sentinel), false);
        rejects(validators, 'scan_resume_keywords', { ...scan, evidence: [{ text: resume }] });
        rejects(validators, 'check_cover_letter', { ...cover, text: letter });
      }
    }
    const exportedText = await call(client, validators, 'export_resume_text', { documentId: doc.documentId, filename: 'exact.txt' });
    assert.equal(await readFile(exportedText.path, 'utf8'), resume);
    const comparison = await call(client, validators, 'compare_versions', { beforeAnalysisId: summary.analysisId, afterAnalysisId: evidence.id });
    assert.equal(comparison.comparable, true);
    const report = await call(client, validators, 'export_report', { analysisId: evidence.id, format: 'json', filename: 'report.json' });
    assert.equal(JSON.parse(await readFile(report.path, 'utf8')).document.text, resume);
  });
});

test('local contracts retain PDF, DOCX and corrected-document evidence without leaking metadata summaries', { timeout: 30_000 }, async () => {
  await session(async (client, dir, validators) => {
    await writeFile(path.join(dir, 'resume.pdf'), pdf([textAt(sentinel) + '\n' + textAt('Built Python reports for 12 teams.', 50, 700)]));
    await writeFile(path.join(dir, 'resume.docx'), zip(docxEntries(`${sentinel}. Built Python reports for 12 teams.`)));
    for (const kind of ['pdf', 'docx']) {
      const doc = await call(client, validators, 'inspect_resume', { path: path.join(dir, `resume.${kind}`), includeText: true });
      assert.equal(doc.kind, kind);
      assert.ok(doc.text.includes(sentinel));
      const evidence = await call(client, validators, 'score_resume', { documentId: doc.documentId, asOf: '2026-10-13', detail: 'evidence' });
      assert.equal(evidence.document.fileInspection.kind, kind);
      assert.equal(evidence.diagnostics.parsing.scope, 'original_file');
      const summary = await call(client, validators, 'score_resume', { documentId: doc.documentId, asOf: '2026-10-13' });
      assert.equal(JSON.stringify(summary).includes(sentinel), false);
      assert.equal(summary.diagnostics.parsing.scope, 'original_file');
      const correction = await call(client, validators, 'review_evidence', { documentId: doc.documentId, correctedText: resume, confirmText: true });
      const corrected = await call(client, validators, 'score_resume', { documentId: correction.documentId, asOf: '2026-10-13', detail: 'evidence' });
      assert.equal(corrected.document.origin, 'corrected');
      assert.equal(corrected.document.originalHash, evidence.document.hash);
      assert.equal(corrected.diagnostics.parsing.scope, 'text_only');
    }
  });
});

test('local controlled errors and invalid identifiers remain safe and conform to discovery contracts', { timeout: 30_000 }, async () => {
  await session(async (client, dir, validators) => {
    const cases: [string, Record<string, unknown>, string][] = [
      ['inspect_resume', { path: path.join(process.cwd(), 'package.json') }, 'PATH_NOT_ALLOWED'],
      ['prepare_requirements', { text: ' ' }, 'INVALID_JD'],
      ['review_evidence', { documentId: 'missing-document' }, 'NOT_FOUND'],
      ['score_resume', { documentId: 'missing-document', asOf: '2026-10-13' }, 'NOT_FOUND'],
      ['extract_job_keywords', { path: path.join(dir, 'missing.txt') }, 'FILE_UNAVAILABLE'],
      ['scan_resume_keywords', { documentId: 'missing-document', text: jd }, 'NOT_FOUND'],
      ['check_cover_letter', { path: path.join(dir, 'missing.txt') }, 'FILE_UNAVAILABLE'],
      ['export_resume_text', { documentId: 'missing-document' }, 'NOT_FOUND'],
      ['compare_versions', { beforeAnalysisId: 'missing-analysis', afterAnalysisId: 'missing-analysis' }, 'NOT_FOUND'],
      ['export_report', { analysisId: 'missing-analysis', format: 'json' }, 'NOT_FOUND'],
    ];
    for (const [name, args, code] of cases) {
      const error = await call(client, validators, name, args, code);
      assert.deepEqual(Object.keys(error), ['error']);
      assert.equal(JSON.stringify(error).includes(sentinel), false);
      assert.equal(JSON.stringify(error).includes('stack'), false);
    }
    // Input validation is an MCP transport error, not a guarded service result.
    const invalid = await client.callTool({ name: 'score_resume', arguments: { documentId: '' } });
    assert.equal(invalid.isError, true);
    assert.equal(invalid.structuredContent, undefined);
  });
});

test('nested requirement contracts describe every allowed level and reject malformed or excessive depth', { timeout: 30_000 }, async () => {
  await session(async (client, dir, validators) => {
    const doc = await call(client, validators, 'inspect_resume', { path: path.join(dir, 'resume.txt') });
    const model = await call(client, validators, 'prepare_requirements', { text: jd });
    const root = structuredClone(model.requirements[0]);
    let leaf = root;
    for (let depth = 1; depth <= 5; depth++) {
      leaf.children = [{ ...structuredClone(model.requirements[0]), id: `nested-${depth}` }];
      leaf = leaf.children[0];
    }
    // The service's root is depth zero: five child edges are accepted.
    const reviewed = await call(client, validators, 'review_evidence', { documentId: doc.documentId, requirementsId: model.id, requirements: [root], confirmText: true, confirmRequirements: true });
    const evidence = await call(client, validators, 'score_resume', { documentId: doc.documentId, requirementsId: reviewed.requirementsId, asOf: '2026-10-13', detail: 'evidence' });
    const malformed = structuredClone(evidence);
    let nested = malformed.results[0];
    for (let depth = 1; depth <= 5; depth++) nested = nested.children[0];
    nested.privateUnknownField = 'unexpected';
    rejects(validators, 'score_resume', malformed);
    const invalidModel = structuredClone(evidence.model);
    invalidModel.requirements[0].children[0].importance = 'invented';
    rejects(validators, 'prepare_requirements', invalidModel);
    leaf.children = [{ ...structuredClone(model.requirements[0]), id: 'too-deep' }];
    rejects(validators, 'prepare_requirements', { ...model, requirements: [root] });
    await call(client, validators, 'review_evidence', { documentId: doc.documentId, requirementsId: model.id, requirements: [root] }, 'LIMIT_EXCEEDED');
  });
});
