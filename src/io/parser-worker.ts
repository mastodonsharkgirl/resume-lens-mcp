import { crc32 } from 'node:zlib';
import yauzl, { type Entry } from 'yauzl';
import mammoth from 'mammoth';
import type { Quote, ResumeDocument, Warning } from '../types.js';
import { DocumentIoError, safeIoError } from './errors.js';
import { MAX_DOCX_ENTRIES, MAX_DOCX_EXPANDED_BYTES, MAX_FILE_BYTES, MAX_PDF_PAGES, MAX_TEXT_CHARACTERS } from './limits.js';
import { fromText, normalizedText } from './text.js';

// Input bytes arrive through IPC; no URL or external resource is ever an input.
globalThis.fetch = async () => { throw new Error('External resource loading is disabled.'); };

async function checkDocxArchive(data: Buffer): Promise<Warning[]> {
  const risks = new Map<string, string>();
  await new Promise<void>((resolve, reject) => {
    yauzl.fromBuffer(data, { lazyEntries: true, validateEntrySizes: true, strictFileNames: true }, (error, archive) => {
      if (error || !archive) { reject(new DocumentIoError('DOCUMENT_MALFORMED')); return; }
      let failed = false, total = 0, count = 0;
      const names = new Set<string>();
      const fail = (code: ConstructorParameters<typeof DocumentIoError>[0]) => {
        if (failed) return;
        failed = true; archive.close(); reject(new DocumentIoError(code));
      };
      archive.on('error', () => fail('DOCUMENT_MALFORMED'));
      archive.on('end', () => {
        if (failed) return;
        if (!names.has('[Content_Types].xml') || !names.has('word/document.xml')) fail('DOCUMENT_MALFORMED');
        else resolve();
      });
      if (archive.entryCount > MAX_DOCX_ENTRIES) { fail('DOCX_ENTRY_LIMIT'); return; }
      archive.on('entry', (entry: Entry) => {
        if (failed) return;
        if (++count > MAX_DOCX_ENTRIES) { fail('DOCX_ENTRY_LIMIT'); return; }
        if (entry.isEncrypted()) { fail('DOCUMENT_ENCRYPTED'); return; }
        if (names.has(entry.fileName) || entry.fileName.includes('\\') || /(^|\/)\.\.(\/|$)/.test(entry.fileName) || /^[\/]/.test(entry.fileName) || entry.fileName.includes(':')) {
          fail('DOCUMENT_MALFORMED'); return;
        }
        names.add(entry.fileName);
        archive.openReadStream(entry, (streamError, stream) => {
          if (streamError || !stream) { fail('DOCUMENT_MALFORMED'); return; }
          let size = 0, checksum = 0;
          const inspectLayout = /^word\/(?:document|header\d*|footer\d*)\.xml$/i.test(entry.fileName);
          const xmlChunks: Buffer[] = [];
          stream.on('error', () => fail('DOCUMENT_MALFORMED'));
          stream.on('data', (chunk: Buffer) => {
            if (failed) { stream.destroy(); return; }
            total += chunk.length; size += chunk.length;
            if (total > MAX_DOCX_EXPANDED_BYTES) { stream.destroy(); fail('DOCX_EXPANSION_LIMIT'); return; }
            checksum = crc32(chunk, checksum);
            if (inspectLayout) xmlChunks.push(chunk);
          });
          stream.on('end', () => {
            if (failed) return;
            if (size !== entry.uncompressedSize || checksum !== entry.crc32) { fail('DOCUMENT_MALFORMED'); return; }
            if (inspectLayout) {
              const xml = Buffer.concat(xmlChunks).toString('utf8').replace(/<!--[\s\S]*?-->/g, '');
              if (/<(?:\w+:)?tbl(?:\s|>)/.test(xml)) risks.set('DOCX_TABLES', 'Tables can complicate resume reading order; review the extracted text.');
              if (/<(?:\w+:)?cols\b[^>]*\b(?:\w+:)?num\s*=\s*["'](?:[2-9]|\d{2,})["']/.test(xml)) risks.set('DOCX_COLUMNS', 'Multiple Word columns may complicate resume reading order.');
              if (/<(?:\w+:)?(?:txbxContent|textbox)(?:\s|>)/.test(xml)) risks.set('DOCX_TEXTBOX', 'Text boxes may be omitted or reordered by resume parsers.');
              if (/<(?:\w+:)?vanish(?:\s|\/|>)/.test(xml)) risks.set('DOCX_HIDDEN_TEXT', 'Hidden text was detected; remove hidden content instead of adding invisible keywords.');
              if (/^word\/(?:header|footer)/i.test(entry.fileName)) {
                const plain = xml.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&');
                if (/\b[^\s@]+@[^\s@]+\.[A-Za-z]{2,}\b|\+\d[\d ()-]{7,}\d/.test(plain)) risks.set('DOCX_HEADER_CONTACT', 'Contact information in a header or footer may not be extracted into the main resume text.');
              }
            }
            archive.readEntry();
          });
        });
      });
      archive.readEntry();
    });
  });
  return [...risks].map(([code, message]) => ({ code, message }));
}

async function parseDocx(data: Buffer): Promise<ResumeDocument> {
  // Mammoth can also accept paths; deliberately use only the validated in-memory buffer.
  const layoutWarnings = await checkDocxArchive(data);
  const result = await mammoth.extractRawText({ buffer: data });
  const document = fromText(result.value);
  document.kind = 'docx';
  document.warnings.push(...layoutWarnings);
  document.fileInspection = { kind: 'docx', layout: { status: 'assessed', riskCodes: layoutWarnings.map(warning => warning.code) } };
  document.stats.paragraphs = document.text.split(/\n\s*\n/).filter(text => text.trim()).length;
  if (result.messages.length) document.warnings.push({ code: 'DOCX_EXTRACTION_WARNING', message: 'The Word parser reported unsupported content. Review the extracted text against the original.' });
  return document;
}

async function parsePdf(data: Buffer): Promise<ResumeDocument> {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = getDocument({
    data: new Uint8Array(data), verbosity: 0, stopAtErrors: true,
    useWorkerFetch: false, disableFontFace: true, useSystemFonts: false,
    enableXfa: false, disableRange: true, disableStream: true,
  });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > MAX_PDF_PAGES) throw new DocumentIoError('PDF_PAGE_LIMIT');
    let text = '', line = 1;
    const spans: Quote[] = [], warnings: Warning[] = [];
    const textPages: { page: number; characters: number; textItems: number }[] = [];
    const edgeContacts: { page: number; edge: 'top' | 'bottom'; text: string }[] = [];
    let edgeContactCount = 0;
    const fonts = new Map<string, boolean | undefined>();
    let ambiguous = false, emptyPages = 0;
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const viewport = page.getViewport({ scale: 1 });
      const pageFonts = new Set<string>();
      let characters = 0, textItems = 0;
      let previous: { x: number; y: number; width: number; height: number } | undefined;
      let current = '', hasText = false;
      let currentEdge: 'top' | 'bottom' | undefined;
      const flush = () => {
        if (!current.trim()) { current = ''; currentEdge = undefined; return; }
        if (text) { text += '\n'; line++; }
        const start = text.length;
        text += current;
        if (text.length > MAX_TEXT_CHARACTERS) throw new DocumentIoError('TEXT_TOO_LARGE');
        spans.push({ start, end: text.length, text: current, page: pageNumber, line });
        if (currentEdge && /\b[^\s@]+@[^\s@]+\.[A-Za-z]{2,}\b|\+\d[\d ()-]{7,}\d/.test(current)) {
          edgeContactCount++;
          if (edgeContacts.length < 200) edgeContacts.push({ page: pageNumber, edge: currentEdge, text: current });
        }
        current = ''; currentEdge = undefined;
      };
      for (const item of content.items) {
        if (!('str' in item)) continue;
        const value = item.str.replace(/\r\n?/g, '\n');
        if (value.trim()) { characters += value.trim().length; textItems++; pageFonts.add(item.fontName); }
        const [a, b, c, d, x = 0, y = 0] = item.transform as number[];
        const height = Math.abs(item.height) || 12;
        if (b || c || (a ?? 0) < 0 || (d ?? 0) < 0 || item.dir !== 'ltr') ambiguous = true;
        // PDF.js may insert a synthetic whitespace item spanning the column gutter.
        if (!value.trim() && item.width > Math.max(24, height * 2)) { ambiguous = true; flush(); }
        if (previous && value.trim()) {
          const sameLine = Math.abs(previous.y - y) < Math.max(height, previous.height) * 0.45;
          const gap = x - previous.x - previous.width;
          if (y > previous.y + height * 0.5 || (sameLine && gap < -height)) ambiguous = true;
          if (!sameLine) flush();
          else if (gap > Math.max(24, height * 2)) { ambiguous = true; flush(); }
          else if (current && gap > height * 0.15 && !/\s$/.test(current) && !/^\s/.test(value)) current += ' ';
        }
        if (value.trim()) {
          const [, screenY] = viewport.convertToViewportPoint(x, y);
          if (screenY! < viewport.height * 0.05) currentEdge = 'top';
          else if (screenY! > viewport.height * 0.95) currentEdge = 'bottom';
        }
        current += value; hasText ||= !!value.trim();
        if (text.length + current.length > MAX_TEXT_CHARACTERS) throw new DocumentIoError('TEXT_TOO_LARGE');
        previous = { x, y, width: item.width, height };
        if (item.hasEOL) flush();
      }
      flush(); if (!hasText) emptyPages++;
      textPages.push({ page: pageNumber, characters, textItems });
      for (const name of pageFonts) if (!fonts.has(name)) fonts.set(name, undefined);
      // Operator-list preparation exposes parsed font objects without rendering a
      // page or loading external fonts. Some malformed/unsupported fonts do not
      // expose a type; that is unknown, never a clean bill of health.
      if (pageFonts.size) {
        try {
          await page.getOperatorList();
          for (const name of pageFonts) {
            if (!page.commonObjs.has(name)) continue;
            const font: unknown = page.commonObjs.get(name);
            if (font && typeof font === 'object' && 'isType3Font' in font && typeof font.isType3Font === 'boolean') fonts.set(name, font.isType3Font);
          }
        } catch { /* Text extraction remains useful; font inspection stays unknown. */ }
      }
      page.cleanup();
    }
    if (ambiguous) warnings.push({ code: 'PDF_READING_ORDER', message: 'Positioned, overlapping, column, or rotated text makes reading order uncertain. Compare the extracted text with the original PDF.' });
    if (emptyPages) warnings.push({ code: 'OCR_NEEDED', message: 'One or more PDF pages contain no extractable text and may need OCR. OCR is not included.' });
    const document = fromText(text);
    const fontTypes = [...fonts.values()], inspectedCount = fontTypes.filter(value => value !== undefined).length;
    return { ...document, kind: 'pdf', spans, warnings: [...document.warnings, ...warnings], stats: { ...document.stats, pages: pdf.numPages }, fileInspection: {
      kind: 'pdf', textLayer: { status: emptyPages === pdf.numPages ? 'none' : emptyPages ? 'partial' : 'all_pages', pages: textPages },
      fonts: {
        type3: { status: !inspectedCount ? 'unassessed' : inspectedCount === fonts.size ? 'assessed' : 'partial', fontCount: fonts.size, inspectedCount, type3Count: fontTypes.filter(value => value === true).length },
        unicodeMapping: { status: 'unassessed', reason: 'PDF.js exposes extracted text but not a public, complete audit of original ToUnicode mappings; successful text extraction does not prove every glyph is mapped.' },
      },
      layout: { status: 'assessed', riskCodes: warnings.filter(warning => warning.code === 'PDF_READING_ORDER').map(warning => warning.code) },
      edgeContacts: { status: 'assessed', items: edgeContacts, total: edgeContactCount, truncated: edgeContactCount > edgeContacts.length },
    } };
  } catch (error) {
    if ((error as Error)?.name === 'PasswordException') throw new DocumentIoError('DOCUMENT_ENCRYPTED');
    throw safeIoError(error, 'DOCUMENT_MALFORMED');
  } finally { await task.destroy(); }
}

async function parse(data: Buffer, kind: ResumeDocument['kind']): Promise<ResumeDocument> {
  if (data.length > MAX_FILE_BYTES) throw new DocumentIoError('FILE_TOO_LARGE');
  if (kind === 'pdf') return parsePdf(data);
  if (kind === 'docx') return parseDocx(data);
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(data);
    if (/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text)) throw new DocumentIoError('INVALID_TEXT_ENCODING');
    return fromText(normalizedText(text));
  } catch (error) { throw safeIoError(error, 'INVALID_TEXT_ENCODING'); }
}

process.once('message', async (message: { data: Buffer; kind: ResumeDocument['kind'] }) => {
  try {
    const document = await parse(message.data, message.kind);
    process.send?.({ ok: true, document }, undefined, undefined, () => process.exit(0));
  } catch (error) {
    process.send?.({ ok: false, code: safeIoError(error, 'DOCUMENT_MALFORMED').code }, undefined, undefined, () => process.exit(0));
  }
});
