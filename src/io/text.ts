import { createHash } from 'node:crypto';
import type { Quote, ResumeDocument } from '../types.js';
import { DocumentIoError } from './errors.js';
import { MAX_TEXT_CHARACTERS } from './limits.js';

export function normalizedText(text: string): string {
  if (text.length > MAX_TEXT_CHARACTERS) throw new DocumentIoError('TEXT_TOO_LARGE');
  return text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
}

export function lineSpans(text: string): Quote[] {
  const spans: Quote[] = [];
  let start = 0;
  text.split('\n').forEach((line, index) => {
    if (line.trim()) spans.push({ start, end: start + line.length, text: line, line: index + 1 });
    start += line.length + 1;
  });
  return spans;
}

export function fromText(value: string, name = 'Provided text'): ResumeDocument {
  const text = normalizedText(value), hash = createHash('sha256').update(text).digest('hex');
  const empty = !text.trim();
  return {
    id: `doc_${hash.slice(0, 24)}`, name, kind: 'text', hash, text, spans: lineSpans(text),
    readiness: empty ? 'blocked' : 'review_needed',
    warnings: empty ? [{ code: 'EMPTY_DOCUMENT', message: 'No readable document text was found.' }] : [],
    stats: { bytes: Buffer.byteLength(value), characters: text.length }, origin: 'original',
  };
}
