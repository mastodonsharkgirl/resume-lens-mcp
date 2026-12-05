import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { inspectDocument, documentFromText } from '../src/io/parser.js';
import { pdf, textAt, zip, docxEntries } from './fixtures/documents/synthetic.js';
import { analyzeResume } from '../src/core/index.js';
import { analystResume } from './fixtures/ats-resumes.js';

async function input(t: import('node:test').TestContext, name: string, data: Buffer | string) {
  const root = await mkdtemp(path.join(tmpdir(), 'resume-lens-parser-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = path.join(root, name); await writeFile(file, data);
  return { file, policy: { allowedRoots: [root], exportRoot: path.join(root, 'exports') } };
}

test('plain-text evidence preserves exact offsets and line numbers and stays provisional', () => {
  const doc = documentFromText('Synthetic Person\r\nBuilt a service.\n');
  assert.equal(doc.text, 'Synthetic Person\nBuilt a service.\n');
  assert.equal(doc.readiness, 'review_needed');
  assert.equal(doc.spans[1]?.text, 'Built a service.');
  assert.equal(doc.spans[1]?.line, 2);
  for (const span of doc.spans) assert.equal(doc.text.slice(span.start, span.end), span.text);
  assert.equal(documentFromText(doc.text).hash, doc.hash);
  assert.equal(doc.origin, 'original');
});

test('blank text is blocked and overlong text is rejected', () => {
  assert.equal(documentFromText('  \n').readiness, 'blocked');
  assert.throws(() => documentFromText('x'.repeat(200001)), { code: 'TEXT_TOO_LARGE' });
});

test('reads UTF-8 text files and rejects invalid binary text', async t => {
  const first = await input(t, 'resume.txt', 'Synthetic resume.');
  assert.equal((await inspectDocument(first.file, first.policy)).text, 'Synthetic resume.');
  const second = await input(t, 'binary.txt', Buffer.from([0xff, 0xfe, 0, 0]));
  await assert.rejects(inspectDocument(second.file, second.policy), { code: 'INVALID_TEXT_ENCODING' });
});

test('extracts actual PDF pages with matching quotations and locators', async t => {
  const { file, policy } = await input(t, 'synthetic.pdf', pdf([textAt('Built reporting tools.'), textAt('Led a fictional project.')]));
  const doc = await inspectDocument(file, policy);
  assert.match(doc.text, /Built reporting tools\./);
  assert.match(doc.text, /Led a fictional project\./);
  assert.equal(doc.stats.pages, 2);
  assert.equal(doc.kind, 'pdf');
  assert.equal(doc.spans.find(s => s.text.includes('Led'))?.page, 2);
  for (const span of doc.spans) assert.equal(doc.text.slice(span.start, span.end), span.text);
});

test('image-only PDF blocks scoring with an explicit OCR-needed warning', async t => {
  const { file, policy } = await input(t, 'scan.pdf', pdf(['q 200 0 0 100 50 500 cm BI /W 2 /H 2 /CS /RGB /BPC 8 /F /AHx ID ff000000ff000000ffffffff> EI Q']));
  const doc = await inspectDocument(file, policy);
  assert.equal(doc.readiness, 'blocked');
  assert.equal(doc.text, '');
  assert.ok(doc.warnings.some(w => w.code === 'OCR_NEEDED'));
});

test('flags observable PDF column ambiguity instead of silently promising reading order', async t => {
  const content = [textAt('First column alpha.', 40, 730), textAt('Second column gamma.', 350, 730), textAt('First column beta.', 40, 710), textAt('Second column delta.', 350, 710)].join('\n');
  const { file, policy } = await input(t, 'columns.pdf', pdf([content]));
  const doc = await inspectDocument(file, policy);
  assert.ok(doc.warnings.some(w => w.code === 'PDF_READING_ORDER'));
  assert.equal(doc.readiness, 'review_needed');
});

test('rejects corrupt PDFs and PDFs above thirty pages with safe codes', async t => {
  const corrupt = await input(t, 'corrupt.pdf', '%PDF-1.7\nnot a document');
  await assert.rejects(inspectDocument(corrupt.file, corrupt.policy), { code: 'DOCUMENT_MALFORMED' });
  const large = await input(t, 'long.pdf', pdf(Array.from({ length: 31 }, () => textAt('Synthetic.'))));
  await assert.rejects(inspectDocument(large.file, large.policy), { code: 'PDF_PAGE_LIMIT' });
});

test('extracts DOCX raw text with line locators and no invented page numbers', async t => {
  const { file, policy } = await input(t, 'synthetic.docx', zip(docxEntries()));
  const doc = await inspectDocument(file, policy);
  assert.match(doc.text, /Built a fictional reporting service\./);
  assert.equal(doc.kind, 'docx');
  assert.ok(doc.spans.every(s => s.page === undefined && s.line !== undefined));
  assert.equal(doc.stats.pages, undefined);
});

test('DOCX tables, columns, text boxes and header contact are exposed as actual file layout risks', async t => {
  const entries = docxEntries();
  entries[2]!.data = '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
    '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Table content</w:t></w:r></w:p></w:tc></w:tr></w:tbl>' +
    '<w:p><w:r><w:pict><w:txbxContent><w:p><w:r><w:t>Textbox</w:t></w:r></w:p></w:txbxContent></w:pict></w:r></w:p>' +
    analystResume.split('\n').map(line => `<w:p><w:r><w:t>${line}</w:t></w:r></w:p>`).join('') +
    '<w:sectPr><w:cols w:num="2"/></w:sectPr></w:body></w:document>';
  entries.push({ name: 'word/header1.xml', data: '<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>maya@example.com</w:t></w:r></w:p></w:hdr>' });
  const { file, policy } = await input(t, 'layout.docx', zip(entries));
  const doc = await inspectDocument(file, policy);
  for (const code of ['DOCX_TABLES', 'DOCX_COLUMNS', 'DOCX_TEXTBOX', 'DOCX_HEADER_CONTACT']) assert.ok(doc.warnings.some(w => w.code === code), code);
  const result = analyzeResume({ document: doc, asOf: '2026-10-08' });
  assert.equal(result.ats.scope, 'file_inspected');
  assert.equal(result.ats.assessedWeight, 100);
  assert.equal(result.ats.checks.find(c => c.id === 'file_layout')!.earned, 0);
});

test('plain DOCX body is assessed without inventing a layout error', async t => {
  const entries = docxEntries();
  entries[2]!.data = '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
    analystResume.split('\n').map(line => `<w:p><w:r><w:t>${line}</w:t></w:r></w:p>`).join('') + '</w:body></w:document>';
  const { file, policy } = await input(t, 'plain.docx', zip(entries));
  const result = analyzeResume({ document: await inspectDocument(file, policy), asOf: '2026-10-08' });
  assert.equal(result.ats.checks.find(c => c.id === 'file_layout')!.earned, 10);
  assert.ok(result.ats.score! >= 85);
});

test('rejects DOCX archives with more than 500 entries', async t => {
  const entries = [...docxEntries(), ...Array.from({ length: 498 }, (_, i) => ({ name: `unused/${i}.txt`, data: '' }))];
  const { file, policy } = await input(t, 'entries.docx', zip(entries));
  await assert.rejects(inspectDocument(file, policy), { code: 'DOCX_ENTRY_LIMIT' });
});

test('rejects DOCX actual decompressed data above 32 MiB', async t => {
  const data = zip([...docxEntries(), { name: 'unused/padding.bin', data: Buffer.alloc(32 * 1024 * 1024 + 1, 65) }]);
  assert.ok(data.length < 10 * 1024 * 1024);
  const { file, policy } = await input(t, 'expanded.docx', data);
  await assert.rejects(inspectDocument(file, policy), { code: 'DOCX_EXPANSION_LIMIT' });
});

test('rejects forged DOCX ZIP size declarations and corrupt archives', async t => {
  const forged = await input(t, 'forged.docx', zip([...docxEntries(), { name: 'unused/padding.bin', data: Buffer.alloc(1024, 65), claimedSize: 1 }]));
  await assert.rejects(inspectDocument(forged.file, forged.policy), { code: 'DOCUMENT_MALFORMED' });
  const corrupt = await input(t, 'corrupt.docx', 'not a ZIP archive');
  await assert.rejects(inspectDocument(corrupt.file, corrupt.policy), { code: 'DOCUMENT_MALFORMED' });
});

test('rejects extracted DOCX text above 200000 characters', async t => {
  const { file, policy } = await input(t, 'text-limit.docx', zip(docxEntries('x'.repeat(200001))));
  await assert.rejects(inspectDocument(file, policy), { code: 'TEXT_TOO_LARGE' });
});

test('unsupported file types are rejected without echoing private paths', async t => {
  const { file, policy } = await input(t, 'confidential.rtf', 'Unsupported.');
  await assert.rejects(inspectDocument(file, policy), (error: Error & { code?: string }) => {
    assert.equal(error.code, 'UNSUPPORTED_FORMAT'); assert.ok(!error.message.includes(file)); return true;
  });
});

test('encrypted PDFs explicitly reject password-protected content', async t => {
  const encrypted = pdf(['']).toString().replace('/Root 1 0 R', `/Root 1 0 R /Encrypt << /Filter /Standard /V 1 /R 2 /O <${'00'.repeat(32)}> /U <${'00'.repeat(32)}> /P -4 >> /ID [<${'11'.repeat(16)}> <${'11'.repeat(16)}>]`);
  const { file, policy } = await input(t, 'locked.pdf', encrypted);
  await assert.rejects(inspectDocument(file, policy), { code: 'DOCUMENT_ENCRYPTED' });
});

test('concurrent document requests reject excess parsing work and recover after completion', async t => {
  const { file, policy } = await input(t, 'resume.txt', 'Synthetic.');
  const first = inspectDocument(file, policy);
  await assert.rejects(inspectDocument(file, policy), { code: 'PARSER_BUSY' });
  assert.equal((await first).text, 'Synthetic.');
  assert.equal((await inspectDocument(file, policy)).text, 'Synthetic.');
});

async function isolationProbe(file: string, fault?: string, heapRecord?: string) {
  const hook = new URL('./fixtures/documents/isolation-hook.mjs', import.meta.url);
  const parser = new URL('../src/io/parser.ts', import.meta.url).href;
  const program = `import {inspectDocument} from ${JSON.stringify(parser)};
    import path from 'node:path';
    import {readFileSync} from 'node:fs';
    const file=process.argv[1]; const policy={allowedRoots:[path.dirname(file)],exportRoot:path.dirname(file)};
    try {const document=await inspectDocument(file,policy);
      let workerExited;
      if (process.env.RESUME_LENS_TEST_HEAP_RECORD) {
        const record=JSON.parse(readFileSync(process.env.RESUME_LENS_TEST_HEAP_RECORD,'utf8'));
        try {process.kill(record.pid,0); workerExited=false;} catch {workerExited=true;}
      }
      console.log(JSON.stringify({text:document.text,workerExited}));}
    catch(error) {console.log(JSON.stringify({code:error.code,message:error.message}));}`;
  return await new Promise<{ stdout: string; stderr: string; code: number | null }>((resolve, reject) => {
    const child = spawn(process.execPath, ['--import', 'tsx', '--import', hook.href, '--input-type=module', '-e', program, file], {
      windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, RESUME_LENS_TEST_FAULT: fault ?? '', RESUME_LENS_TEST_HEAP_RECORD: heapRecord ?? '' },
    });
    let stdout = '', stderr = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('Isolation probe exceeded its outer test deadline.')); }, 30_000);
    child.stdout.on('data', data => { stdout += data; }); child.stderr.on('data', data => { stderr += data; });
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('exit', code => { clearTimeout(timer); resolve({ stdout, stderr, code }); });
  });
}

test('worker diagnostics do not leak into stdout or stderr, and the child uses the bounded heap', async t => {
  const { file } = await input(t, 'resume.txt', 'Synthetic.');
  const heapRecord = path.join(path.dirname(file), 'heap.txt');
  const result = await isolationProbe(file, undefined, heapRecord);
  assert.equal(result.code, 0);
  assert.deepEqual(JSON.parse(result.stdout), { text: 'Synthetic.', workerExited: true });
  assert.equal(result.stderr, '');
  assert.ok(JSON.parse(await readFile(heapRecord, 'utf8')).heap <= 256 * 1024 * 1024);
});

test('an exhausted worker heap fails safely without terminating the main process', async t => {
  const { file } = await input(t, 'resume.txt', 'Synthetic.');
  const result = await isolationProbe(file, 'heap');
  assert.equal(result.code, 0);
  assert.equal(JSON.parse(result.stdout).code, 'PARSE_FAILED');
  assert.equal(result.stderr, '');
});

test('an unresponsive parser is terminated after twenty seconds', { timeout: 30_000 }, async t => {
  const { file } = await input(t, 'resume.txt', 'Synthetic.');
  const started = Date.now(), result = await isolationProbe(file, 'hang');
  assert.equal(result.code, 0);
  assert.equal(JSON.parse(result.stdout).code, 'PARSE_TIMEOUT');
  assert.ok(Date.now() - started >= 19_000);
  assert.ok(Date.now() - started < 27_000);
  assert.equal(result.stderr, '');
});
