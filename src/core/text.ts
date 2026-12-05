import { createHash } from 'node:crypto';
import type { Quote, ResumeDocument } from '../types.js';

export const ALIAS_VERSION = '1.1.0';
export const aliases: Record<string, readonly string[]> = {
  'sql': ['SQL', 'Structured Query Language'],
  'python': ['Python'], 'java': ['Java'], 'javascript': ['JavaScript', 'JS'],
  'typescript': ['TypeScript'], 'c++': ['C++'], 'c#': ['C#'],
  'customer relationship management': ['customer relationship management', 'CRM'],
  'crm': ['CRM', 'customer relationship management'],
  'product management': ['product management', 'product manager', 'product managers'],
  'ai': ['AI', 'artificial intelligence'],
  'artificial intelligence': ['artificial intelligence', 'AI'],
  'machine learning': ['machine learning', 'ML'],
  'rag': ['RAG', 'retrieval augmented generation', 'retrieval-augmented generation'],
  'kyc': ['KYC', 'know your customer'], 'aml': ['AML', 'anti money laundering', 'anti-money laundering'],
  'lap': ['LAP', 'loan against property'], 'data analytics': ['data analytics', 'data analysis'],
  'programming': ['programming', 'Python', 'Java', 'JavaScript', 'TypeScript', 'C++', 'C#'],
  'agent frameworks': ['agent frameworks', 'agent framework'],
  'evaluation pipelines': ['evaluation pipelines', 'evaluation pipeline'],
  'lending': ['lending'], 'kubernetes': ['Kubernetes'], 'tableau': ['Tableau'],
  'data cloud': ['Data Cloud'], 'revenue cloud': ['Revenue Cloud'], 'crm analytics': ['CRM Analytics'],
  'salesforce': ['Salesforce'], 'apac': ['APAC', 'Asia Pacific', 'Asia-Pacific'],
  'aws': ['AWS', 'Amazon Web Services'], 'azure': ['Azure'],
  'excel': ['Excel', 'Microsoft Excel'], 'power bi': ['Power BI', 'PowerBI'],
  'git': ['Git'], 'docker': ['Docker'], 'react': ['React', 'React.js'], 'node.js': ['Node.js', 'NodeJS'],
  'figma': ['Figma'], 'jira': ['Jira'], 'google analytics': ['Google Analytics'], 'seo': ['SEO', 'search engine optimization'],
  'sap': ['SAP'], 'quickbooks': ['QuickBooks'], 'bookkeeping': ['bookkeeping'], 'payroll': ['payroll'],
  'accounting': ['accounting'], 'reconciliation': ['reconciliation'], 'financial reporting': ['financial reporting'],
  'customer service': ['customer service'], 'stakeholder communication': ['stakeholder communication'],
  'project management': ['project management'], 'inventory management': ['inventory management'],
  'patient care': ['patient care'], 'lesson planning': ['lesson planning'], 'curriculum development': ['curriculum development'],
  'quality assurance': ['quality assurance'], 'software testing': ['software testing'], 'data validation': ['data validation'],
  'data visualization': ['data visualization', 'data visualisation'], 'automated reporting': ['automated reporting'],
  'attention to detail': ['attention to detail'],
};
export const digest = (value: unknown): string => createHash('sha256').update(typeof value === 'string' ? value : stableJson(value)).digest('hex');
export function stableJson(value: unknown): string {
  if (value === undefined) return 'null';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  let result = '{', separator = '';
  for (const key of Object.keys(value).sort()) {
    const child = (value as Record<string, unknown>)[key];
    if (child === undefined) continue;
    result += `${separator}${JSON.stringify(key)}:${stableJson(child)}`;
    separator = ',';
  }
  return result + '}';
}
export const normalize = (text: string): string => text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
export function asciiWordBoundaries(text: string): boolean {
  return !/[^\x00-\x7f]/.test(text) || !/[\p{L}\p{N}]/u.test(text.replace(/[\x00-\x7f]/g, ''));
}
function literalPattern(value: string, ascii = false): RegExp {
  const escaped = value.normalize('NFKC').replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  if (ascii && /^[\x00-\x7f]*$/.test(escaped)) return new RegExp(`(?<![A-Za-z0-9_+#])${escaped}(?![A-Za-z0-9_+#])`, 'i');
  return new RegExp(`(?<![\\p{L}\\p{N}_+#])${escaped}(?![\\p{L}\\p{N}_+#])`, 'iu');
}
// Only the public, fixed dictionary is retained across requests. Never retain
// caller-supplied terms, resume text, or job descriptions in module state.
const aliasPatterns = new Map(Object.entries(aliases).map(([term, variants]) =>
  [term, variants.filter(alias => alias.trim().length > 0).map(alias => {
    const pattern = literalPattern(alias);
    // V8 compiles regexes lazily. Exercise only public dictionary values at
    // module startup so the first private request does not pay that setup cost.
    pattern.test(''); pattern.test(alias.normalize('NFKC'));
    return pattern;
  })]));
const asciiAliasPatterns = new Map(Object.entries(aliases).map(([term, variants]) => [term, variants.filter(alias => alias.trim().length > 0).map(alias => literalPattern(alias, true))]));
function patternsFor(term: string, ascii = false): RegExp[] {
  return (ascii ? asciiAliasPatterns : aliasPatterns).get(normalize(term)) ?? (term.trim() ? [literalPattern(term, ascii)] : []);
}
export function matchesTerm(text: string, term: string): boolean {
  const normalizedText = text.normalize('NFKC');
  const patterns = patternsFor(term, asciiWordBoundaries(normalizedText));
  return patterns.some(pattern => pattern.test(normalizedText));
}
/** Private input caches belong to one synchronous analysis, never module state. */
export function createTermMatcher(): typeof matchesTerm {
  const terms = new Map<string, { patterns: RegExp[]; asciiPatterns: RegExp[]; results: Map<string, boolean> }>();
  const texts = new Map<string, { normalized: string; ascii: boolean }>();
  return (text, term) => {
    let entry = terms.get(term);
    if (!entry) { entry = { patterns: patternsFor(term), asciiPatterns: patternsFor(term, true), results: new Map() }; terms.set(term, entry); }
    const previous = entry.results.get(text);
    if (previous !== undefined) return previous;
    let parsed = texts.get(text);
    if (parsed === undefined) { const normalized = text.normalize('NFKC'); parsed = { normalized, ascii: asciiWordBoundaries(normalized) }; texts.set(text, parsed); }
    const result = (parsed.ascii ? entry.asciiPatterns : entry.patterns).some(pattern => pattern.test(parsed.normalized));
    entry.results.set(text, result);
    return result;
  };
}
export function sourceQuote(text: string, start: number, end: number, document?: ResumeDocument): Quote {
  const result: Quote = { start, end, text: text.slice(start, end), line: text.slice(0, start).split('\n').length };
  if (document?.kind === 'pdf') {
    const locator = document.spans.find(span => span.start <= start && span.end > start && span.page !== undefined);
    if (locator?.page !== undefined) result.page = locator.page;
  }
  return result;
}
export function validQuote(text: string, quote: Quote): boolean {
  return Number.isInteger(quote.start) && Number.isInteger(quote.end) && quote.start >= 0 && quote.end > quote.start && quote.end <= text.length && text.slice(quote.start, quote.end) === quote.text;
}
export interface Statement { quote: Quote; section: 'experience' | 'skills' | 'copied' | 'credential' | 'other'; bullet: boolean }
export const BULLET_PREFIX = /^\s*(?:[-•*●▪◦‣⁃–—]|\d{1,2}[.)])\s+/;
export function statements(document: ResumeDocument): Statement[] {
  const result: Statement[] = [];
  let section: Statement['section'] = 'other';
  // Advance the source line once through the document. Rescanning every prefix
  // for every sentence otherwise makes many-line resumes quadratic to locate.
  let sourceLine = 1, scannedTo = 0;
  const lines = document.text.matchAll(/[^\r\n]+/g);
  for (const line of lines) {
    for (; scannedTo < line.index!; scannedTo++) if (document.text.charCodeAt(scannedTo) === 10) sourceLine++;
    const raw = line[0];
    const trimmed = raw.trim();
    if (/^(?:job (?:description|requirements)|requirements copied|roles? (?:i am|I'm) exploring|technologies mentioned in roles|target job)\b/i.test(trimmed)) section = 'copied';
    else if (/^(?:skills|technical skills|technologies|tools|competencies)(?:\s*(?:&|\/|and)\s*(?:skills|technical skills|technologies|tools|competencies))*\s*(?::|$)/i.test(trimmed)) section = 'skills';
    else if (/^(?:experience|work experience|professional experience|employment|projects|professional projects|education|certifications)\s*:?$/i.test(trimmed)) section = /certifications/i.test(trimmed) ? 'credential' : /education/i.test(trimmed) ? 'other' : 'experience';
    const pieces = raw.matchAll(/[^;]+?(?:[.!?](?=\s+[A-Z]|$)|(?=;|$))/g);
    for (const piece of pieces) {
      const body = piece[0];
      const leading = BULLET_PREFIX.exec(body)?.[0].length ?? body.match(/^\s*(?:[-•*]\s*)?/)![0].length;
      const start = line.index! + piece.index! + leading;
      const end = line.index! + piece.index! + body.trimEnd().length;
      if (end <= start) continue;
      const quote: Quote = { start, end, text: document.text.slice(start, end), line: sourceLine };
      if (document.kind === 'pdf') {
        const locator = document.spans.find(span => span.start <= start && span.end > start && span.page !== undefined);
        if (locator?.page !== undefined) quote.page = locator.page;
      }
      result.push({ quote, section, bullet: BULLET_PREFIX.test(raw) || /^\s*[-•*]/.test(raw) });
    }
  }
  return result;
}
export const hasAction = (text: string): boolean => /\b(?:used|built|developed|implemented|created|delivered|managed|owned|launched|deployed|shipped|designed|automated|analyzed|analysed|trained|taught|reconciled|cut|reduced|increased|improved|eliminated|saved|processed|supported|integrated|maintained|optimized|optimised|operated|ran|achieved|resolved|enabled|established|conducted|tested|evaluated|targeted|planned|piloted|adopted|migrated|programmed|wrote)\b|(?<![-\u2010-\u2015\u2212])\bled\b/i.test(text);
export function activityClauses(statement: Statement): Statement[] {
  const text = statement.quote.text;
  const cuts: { end: number; next: number }[] = [];
  // Do not lend one activity's dates or deployment stage to a later coordinated activity.
  const boundaries = /(?:,\s*(?:then\s+)?|\s+(?:and|while|then|whereas|before|after|but)\s+)(?:(?:i|we)\s+)?(?:(?:also|later|subsequently)\s+)?([a-z]+)\b/gi;
  for (const boundary of text.matchAll(boundaries)) {
    const word = boundary[1]!;
    if (hasAction(word) || /ing$/i.test(word)) cuts.push({ end: boundary.index!, next: boundary.index! + boundary[0].lastIndexOf(word) });
  }
  const result: Statement[] = [];
  let start = 0;
  for (const cut of [...cuts, { end: text.length, next: text.length }]) {
    const fragment = text.slice(start, cut.end).trimEnd();
    if (fragment.trim()) result.push({ ...statement, quote: { ...statement.quote, start: statement.quote.start + start, end: statement.quote.start + start + fragment.length, text: fragment } });
    start = cut.next;
  }
  return result;
}
export function negation(text: string): 'none' | 'negative' | 'ambiguous' {
  const normalized = text.normalize('NFKC').replace(/[\u2018\u2019\u02bc\uff07]/g, "'");
  if (/\bnot only\b|\bnot (?:unfamiliar|without|inexperienced)|\b(?:can't|cannot) say\b/i.test(normalized)) return 'ambiguous';
  if (/\b(?:no|never|without|lack(?:s|ed|ing)?|not|unable|neither|cannot)\b|\b[a-z]+n't\b/i.test(normalized)) return 'negative';
  return 'none';
}
export function aspirational(text: string): boolean {
  // These established field names contain a noun, not a claim of ongoing study.
  // A separate verb still remains in phrases such as "learning machine learning".
  const predicates = text.replace(/\b(?:machine|deep)\s+learning\b/gi, '').replace(/\blearning\s+(?:teams?|assets?|communit(?:y|ies))\b/gi, '');
  return /\b(?:learn(?:ing)?|studying|plan(?:ned|ning)? to|hope to|aim(?:ing)? to|aspir(?:e|ing)|intend(?:ed)? to|will (?:build|use|ship|deploy|learn)|want to|seeking|target(?:ed|ing)?|projected|expected (?:to|savings)|potential savings)\b/i.test(predicates);
}
export const prototype = (text: string): boolean => /\b(?:prototype|proof[- ]of[- ]concept|poc|demo|coursework|experiment|hackathon)\b/i.test(text);
export const production = (text: string): boolean => /\b(?:deployed|launched|released|shipped|rolled out|moved|promoted|operated|maintained|ran)\b[^.;\n]{0,160}\b(?:to|into|in)\s+(?:the\s+)?production\b|\b(?:deployed|launched|released|shipped|rolled out|served)\b[^.;\n]{0,160}\b(?:to|for)\s+(?:live|paying|real)\s+(?:customers|users)\b/i.test(text);
export const uniqueQuotes = (quotes: Quote[]): Quote[] => [...new Map(quotes.map(q => [`${q.start}:${q.end}`, q])).values()].slice(0, 30);
