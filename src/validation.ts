import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Quote, Requirement, RequirementModel } from './types.js';
import { DocumentIoError } from './io/errors.js';

export const hash = (value: string): string => createHash('sha256').update(value).digest('hex');
export class LensError extends Error {
  constructor(public readonly code: string, message: string) { super(message); }
}
export const quoteSchema = z.object({
  start: z.number().int().min(0), end: z.number().int().min(1), text: z.string().min(1).max(200_000),
  page: z.number().int().positive().optional(), line: z.number().int().positive().optional(),
}).strict();
export const statusSchema = z.enum(['supported', 'partial', 'mentioned_only', 'adjacent', 'not_evidenced', 'conflicts', 'needs_review']);
export const decisionSchema = z.object({ requirementId: z.string().min(1).max(100), status: statusSchema,
  evidence: z.array(quoteSchema).max(20), note: z.string().min(1).max(2000) }).strict();
const requirementSchema = z.object({
  id: z.string().min(1).max(100), text: z.string().min(1).max(5000), source: quoteSchema,
  importance: z.enum(['required', 'preferred', 'unclassified']), horizon: z.enum(['entry', 'future']),
  critical: z.boolean(), kind: z.enum(['skill', 'experience', 'credential', 'availability', 'domain', 'delivery', 'general']),
  terms: z.array(z.string().min(1).max(150)).max(30), operator: z.enum(['all', 'any']),
  children: z.array(z.unknown()).max(50).optional(), minYears: z.number().min(0).max(80).optional(),
  scope: z.string().max(500).optional(), requiresReview: z.boolean(),
}).strict();
export function assertQuote(quote: Quote, source: string, spans: Quote[] = []): void {
  if (quote.start >= quote.end || quote.end > source.length || source.slice(quote.start, quote.end) !== quote.text)
    throw new LensError('INVALID_EVIDENCE', 'A quotation does not match its source offsets. Re-read the current source before reviewing.');
  if (quote.line !== undefined && quote.line !== source.slice(0, quote.start).split('\n').length)
    throw new LensError('INVALID_EVIDENCE', 'Quotation line does not match its source location.');
  if (quote.page !== undefined && quote.page !== spans.find(s => s.start <= quote.start && s.end > quote.start)?.page)
    throw new LensError('INVALID_EVIDENCE', 'Quotation page does not match its source location.');
}
export function validateRequirements(items: unknown[], jd: string): Requirement[] {
  const ids = new Set<string>(); let count = 0;
  const parse = (item: unknown, depth: number): Requirement => {
    if (++count > 200 || depth > 5) throw new LensError('LIMIT_EXCEEDED', 'Requirement tree exceeds the 200-node or depth-5 limit.');
    const result = requirementSchema.safeParse(item);
    if (!result.success) throw new LensError('INVALID_REQUIREMENTS', 'Requirement fields do not match the published schema.');
    const r = result.data; assertQuote(r.source, jd);
    if (ids.has(r.id)) throw new LensError('INVALID_REQUIREMENTS', 'Requirement IDs must be unique.');
    ids.add(r.id);
    return { ...r, children: r.children?.map(child => parse(child, depth + 1)) };
  };
  return items.map(item => parse(item, 0));
}
export function canonicalModel(model: RequirementModel): RequirementModel {
  const requirements = validateRequirements(model.requirements, model.jdText);
  const jdHash = hash(model.jdText);
  const digest = hash(JSON.stringify({ jdHash, requirements }));
  return { ...model, requirements, jdHash, hash: digest, id: `jd-${digest.slice(0, 20)}` };
}
export function checkDate(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value)
    throw new LensError('INVALID_DATE', 'Use a real calendar date in YYYY-MM-DD format.');
  return value;
}
export function safeError(error: unknown): { code: string; message: string } {
  if (error instanceof LensError || error instanceof DocumentIoError) return { code: error.code, message: error.message };
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
  const messages: Record<string, string> = {
    PATH_NOT_ALLOWED: 'File is outside the configured read roots.', INVALID_PATH: 'Use a regular local file path inside an allowed root.',
    FILE_TOO_LARGE: 'File exceeds the 10 MiB limit.', DOCUMENT_MALFORMED: 'Document could not be read. Try a text export.',
    PARSE_TIMEOUT: 'Parsing exceeded the time limit. Try a simpler document or text export.', PARSER_BUSY: 'Another document is being read; retry after it finishes.',
    EXPORT_EXISTS: 'An export with this filename already exists. Choose a new filename.', EEXIST: 'An export with this filename already exists.',
    ENOENT: 'The selected file or directory does not exist.', UNSUPPORTED_FORMAT: 'Use PDF, DOCX, or UTF-8 TXT.',
  };
  return { code: messages[code] ? code : 'REQUEST_FAILED', message: messages[code] ?? 'The request could not be completed. Check the inputs and supported limits; private error details were withheld.' };
}
