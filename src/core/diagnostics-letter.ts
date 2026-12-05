import type { Quote, ResumeDocument } from '../types.js';
import { scanKeywords, summarizeKeywordScan, type KeywordScan } from './diagnostics-keywords.js';

export interface CoverLetterCheck {
  id: string; label: string; status: 'pass' | 'review' | 'unassessed';
  message: string; suggestion: string; evidence: Quote[];
}
export interface CoverLetterDiagnostics {
  version: 'cover-letter-1.0.0';
  stats: { words: number; bodyParagraphs: number; sentences: number; averageSentenceWords: number | null; firstPersonOpenings: number };
  checks: CoverLetterCheck[]; personalization?: CoverLetterCheck; keywordCoverage?: KeywordScan; limitations: string[];
}
export interface CoverLetterOptions { jdText?: string; targetRole?: string; company?: string }
const PLACEHOLDER = /\[(?:[^\]\r\n]{1,100})\]|\{\{[^}\r\n]{1,100}\}\}|<(?:company|your name|job title|hiring manager|insert)[^>\r\n]{0,80}>|\b(?:INSERT (?:NAME|COMPANY|ROLE)|YOUR NAME|COMPANY NAME|JOB TITLE|LOREM IPSUM|TBD|TODO)\b/gi;
const GREETING = /^(?:(?:Dear|Hello|Hi)\s+[^\r\n]{1,100}|To whom it may concern)[,:]?$/i;
const SIGNOFF = /^(?:sincerely|yours sincerely|yours faithfully|kind regards|best regards|warm regards|regards|respectfully|best|thank you)[,!]?$/i;
const CLICHES = /\b(?:results[- ]driven|proven track record|think outside (?:the )?box|hit the ground running|perfect (?:candidate|fit)|dynamic professional|go[- ]getter|hard[- ]working|team player|synergy|passion(?:ate)? for excellence)\b/gi;
const HEDGES = /\b(?:I (?:think|believe|feel|hope)|maybe|perhaps|hopefully|somewhat|sort of|kind of|I (?:may|might) (?:be|have)|I would try)\b/gi;
function quote(text: string, start: number, end: number): Quote { return { start, end, text: text.slice(start, end) }; }
function hits(text: string, pattern: RegExp): Quote[] { return [...text.matchAll(pattern)].slice(0, 30).map(match => quote(text, match.index!, match.index! + match[0].length)); }
function words(text: string): number { return (text.match(/[\p{L}\p{N}]+(?:[’'/-][\p{L}\p{N}]+)*/gu) ?? []).length; }
function textLines(text: string): Quote[] {
  return [...text.matchAll(/[^\r\n]+/g)].map(match => {
    const start = match.index! + match[0].length - match[0].trimStart().length;
    return quote(text, start, match.index! + match[0].trimEnd().length);
  }).filter(line => line.text.length);
}
function paragraphs(text: string, start: number, end: number): Quote[] {
  const result: Quote[] = [];
  for (const match of text.slice(start, end).matchAll(/\S[\s\S]*?(?=\r?\n[ \t]*\r?\n|$)/g)) {
    const part = match[0].trimEnd();
    if (part) result.push(quote(text, start + match.index!, start + match.index! + part.length));
  }
  return result;
}
function sentences(text: string, blocks: Quote[]): Quote[] {
  const result: Quote[] = [];
  for (const block of blocks) {
    let start = block.start;
    for (const match of block.text.matchAll(/[.!?](?=\s|$)/g)) {
      const absolute = block.start + match.index!;
      const before = text.slice(Math.max(start, absolute - 5), absolute + 1);
      if (/\b(?:Mr|Ms|Mrs|Dr|Prof|Sr|Jr)\.$/i.test(before)) continue;
      let begin = start; while (begin < absolute && /\s/.test(text[begin]!)) begin++;
      if (absolute + 1 > begin) result.push(quote(text, begin, absolute + 1)); start = absolute + 1;
    }
    while (start < block.end && /\s/.test(text[start]!)) start++;
    if (start < block.end) result.push(quote(text, start, block.end));
  }
  return result;
}
function normalized(value: string): string { return value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); }
function phrasePresent(text: string, value: string): boolean { return (` ${normalized(text)} `).includes(` ${normalized(value)} `); }
function quantified(text: string, blocks: Quote[]): Quote[] {
  const result: Quote[] = [];
  for (const block of blocks) {
    const textValue = block.text;
    for (const match of textValue.matchAll(/(?:[$£€₹]\s*)?\b\d+(?:[,.]\d+)*(?:\s*(?:%|percent\b|percentage points?\b|million\b|billion\b|thousand\b|[kKmM]\b|x\b|\+))?/g)) {
      const number = Number(match[0].replace(/[^\d.]/g, ''));
      const start = match.index!; const end = start + match[0].length;
      const surrounding = textValue.slice(Math.max(0, start - 24), Math.min(textValue.length, end + 28));
      if (/^(?:19|20)\d{2}$/.test(match[0].trim()) && number >= 1900 && number <= 2099) continue;
      const phoneLike = [...textValue.matchAll(/\+?\d[\d ()+.-]{5,}\d/g)].some(candidate => {
        const overlaps = candidate.index! < end && candidate.index! + candidate[0].length > start;
        return overlaps && candidate[0].replace(/\D/g, '').length >= 7;
      });
      if (phoneLike && !/[$£€₹%]|\b(?:percent|million|billion|thousand)\b/i.test(match[0])) continue;
      if (/(?:\d[\d ()+.-]{6,}\d)/.test(surrounding) && /(?:phone|mobile|tel|contact|\+\d)/i.test(surrounding)) continue;
      if (/\b\d{4}[-/]\d{1,2}[-/]\d{1,2}\b|\b\d{1,2}[-/]\d{1,2}[-/]\d{2,4}\b|\b\d{3}[- ]\d{3}[- ]\d{4}\b/.test(surrounding)) continue;
      if (new RegExp(`(?:\\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\s+${escaped(match[0].trim())}\\b|\\b${escaped(match[0].trim())}\\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\\b)`, 'i').test(surrounding)) continue;
      if (/\b(?:zip|postcode|postal|street|avenue|road)\b/i.test(surrounding) && !/%|percent/.test(match[0])) continue;
      result.push(quote(text, block.start + start, block.start + end));
      if (result.length >= 20) return result;
    }
  }
  return result;
}
function escaped(value: string): string { return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

export function checkCoverLetter(text: string, options: CoverLetterOptions = {}): CoverLetterDiagnostics {
  if (typeof text !== 'string' || text.length > 50_000) throw new Error('Cover letter must be text no longer than 50,000 characters.');
  for (const [name, value] of [['Target role', options.targetRole], ['Company', options.company]] as const) if (value !== undefined && (typeof value !== 'string' || value.length > 300)) throw new Error(`${name} must be text no longer than 300 characters.`);
  const lineList = textLines(text);
  const greeting = lineList.find((line, index) => index < 12 && GREETING.test(line.text));
  const signoffIndex = lineList.findIndex((line, index) => index > (greeting ? lineList.indexOf(greeting) : -1) && SIGNOFF.test(line.text));
  const signoff = signoffIndex >= 0 ? lineList[signoffIndex] : undefined;
  const signature = signoffIndex >= 0 ? lineList[signoffIndex + 1] : undefined;
  const start = greeting ? greeting.end : 0; const end = signoff ? signoff.start : text.length;
  const body = paragraphs(text, start, end);
  const sentenceList = sentences(text, body);
  const bodyWords = body.reduce((count, block) => count + words(block.text), 0);
  const totalWords = words(text);
  const firstPerson = sentenceList.filter(sentence => /^(?:I\b|I[’'](?:m|ve|d|ll)\b|My\b)/i.test(sentence.text));
  const average = sentenceList.length ? Math.round(10 * bodyWords / sentenceList.length) / 10 : null;
  const placeholders = hits(text, PLACEHOLDER);
  const cliches = hits(text, CLICHES); const hedges = hits(text, HEDGES);
  const numbers = quantified(text, body);
  const checks: CoverLetterCheck[] = [];
  const empty = totalWords === 0;
  function add(id: string, label: string, ok: boolean | null, message: string, suggestion: string, evidence: Quote[] = []): void {
    checks.push({ id, label, status: empty || ok === null ? 'unassessed' : ok ? 'pass' : 'review', message: empty ? 'No letter text was supplied.' : message, suggestion, evidence });
  }
  add('word_count', 'Length', totalWords >= 200 && totalWords <= 400, `${totalWords} words; the advisory range is 200–400.`, 'Use the employer’s instructions first; otherwise focus on the most relevant evidence.', []);
  add('paragraph_count', 'Body paragraphs', body.length >= 3 && body.length <= 5, `${body.length} body paragraphs detected, excluding a recognized greeting and sign-off; the advisory range is 3–5.`, 'Separate the introduction, evidence and closing with blank lines.', body.length > 5 ? body.slice(5, 8) : []);
  add('sentence_length', 'Sentence length', average === null ? null : average < 24, average === null ? 'No sentences were found.' : `${average} words per body sentence on average; the advisory target is below 24.`, 'Split complicated sentences where doing so improves clarity.', sentenceList.filter(sentence => words(sentence.text) >= 35).slice(0, 5));
  add('greeting', 'Greeting', Boolean(greeting), greeting ? 'A greeting was detected.' : 'No conventional greeting was detected.', 'Use a brief professional greeting.', greeting ? [greeting] : []);
  const validSignature = Boolean(signature && /^[\p{L}][\p{L} .’'\-]{1,80}$/u.test(signature.text) && !placeholders.some(item => item.start < signature.end && item.end > signature.start) && !/^(?:your name|name|applicant|candidate)$/i.test(signature.text));
  add('signoff', 'Sign-off and name', Boolean(signoff && validSignature), signoff && validSignature ? 'A conventional sign-off and a name-like signature were detected.' : 'The sign-off or a recognizable name beneath it is missing or unfinished.', 'Close politely and include your actual name on the following line.', [signoff, signature].filter((item): item is Quote => Boolean(item)));
  const targetRole = options.targetRole?.trim();
  const opening = body[0];
  add('role_early', 'Role in opening', targetRole ? Boolean(opening && phrasePresent(opening.text, targetRole)) : null, targetRole ? `The supplied role “${targetRole}” ${opening && phrasePresent(opening.text, targetRole) ? 'appears' : 'was not found'} in the opening paragraph.` : 'Supply the intended role to assess targeting; a role is not guessed from the letter.', 'Name the intended position naturally in the opening paragraph.', opening ? [opening] : []);
  const closing = body.slice(-2).flatMap(block => hits(block.text, /\b(?:interview|discuss|conversation|speak with|meet with|hear from|look forward to (?:speaking|discussing|hearing))\b/gi).map(match => quote(text, block.start + match.start, block.start + match.end)));
  add('closing_ask', 'Closing invitation', closing.length > 0, closing.length ? 'The closing includes wording inviting a conversation or interview.' : 'No clear conversation or interview invitation was found near the closing.', 'Briefly invite a conversation about the fit for the role.', closing);
  const named = Boolean(greeting && !/\b(?:hiring (?:manager|team|committee)|recruit(?:er|ing)|team|sir|madam|whom it may concern|human resources|selection committee)\b/i.test(greeting.text) && !placeholders.some(item => item.start < greeting.end && item.end > greeting.start));
  add('named_addressee', 'Named addressee', named, named ? 'The greeting appears to use a person’s name; the identity has not been verified.' : 'The greeting is generic or unfinished. A generic greeting is appropriate when a reliable name is unavailable.', 'Use a verified addressee if available; never guess a person’s name.', greeting ? [greeting] : []);
  add('placeholders', 'Unfinished placeholders', placeholders.length === 0, placeholders.length ? `${placeholders.length} possible placeholders remain.` : 'No known placeholder patterns were found.', 'Replace or remove unfinished template fields before sending.', placeholders);
  add('concrete_number', 'Concrete numbers', numbers.length > 0, numbers.length ? 'The body includes numeric detail beyond recognized dates and phone numbers.' : 'No numeric detail beyond recognized dates and phone numbers was detected.', 'Include relevant, defensible scope or results when available. Do not invent a number to satisfy this check.', numbers);
  add('cliches', 'Generic phrases', cliches.length === 0, cliches.length ? `${cliches.length} generic phrases were detected.` : 'No phrases from the limited generic-phrase list were found.', 'Replace generic claims with a relevant example where possible.', cliches);
  add('first_person_openings', 'Sentence openings', sentenceList.length ? firstPerson.length / sentenceList.length < 0.5 : null, `${firstPerson.length} of ${sentenceList.length} body sentences start with I or My; half or more is an advisory repetition flag.`, 'Vary sentence openings naturally while preserving clear ownership.', firstPerson.slice(0, 6));
  add('hedges', 'Hedging language', hedges.length === 0, hedges.length ? `${hedges.length} potentially hesitant phrases were detected.` : 'No phrases from the limited hedge list were found.', 'Use direct, accurate wording when the evidence supports it; uncertainty can be appropriate.', hedges);
  const result: CoverLetterDiagnostics = { version: 'cover-letter-1.0.0', stats: { words: totalWords, bodyParagraphs: body.length, sentences: sentenceList.length, averageSentenceWords: average, firstPersonOpenings: firstPerson.length }, checks,
    limitations: ['These 13 deterministic checks are writing prompts, not a readiness score or a guarantee of a successful application.', 'Pattern rules cannot verify the truth or accuracy of claims, addressee identity, company research, tone or all grammar errors.', 'Word, paragraph and sentence ranges are advisory; employer instructions and context take precedence. Line breaks and abbreviations can affect counts.', 'A number is concrete detail, not proof of an achievement. Generic greetings and carefully chosen uncertainty may be appropriate.'] };
  const company = options.company?.trim();
  if (company) result.personalization = { id: 'company_targeting', label: 'Company targeting', status: empty ? 'unassessed' : phrasePresent(text, company) ? 'pass' : 'review', message: phrasePresent(text, company) ? `The supplied company “${company}” is mentioned; the depth and accuracy of personalization need human review.` : `The supplied company “${company}” was not found.`, suggestion: 'Connect an accurate company-specific reason to your relevant experience.', evidence: lineList.filter(line => phrasePresent(line.text, company)).slice(0, 4) };
  if (options.jdText !== undefined) {
    const document: ResumeDocument = { id: 'cover-letter-text', name: 'Cover letter', hash: '', kind: 'text', text, spans: [], readiness: 'ready', warnings: [], stats: { bytes: text.length, characters: text.length }, origin: 'original' };
    result.keywordCoverage = scanKeywords(document, options.jdText, 'not_applicable');
    result.keywordCoverage.coverage.label = 'Unreviewed literal cover-letter JD term coverage';
    result.limitations.push('Optional JD coverage checks literal wording in the letter. A cover letter is not expected to repeat every resume skill or establish education and experience eligibility.');
  }
  return result;
}

/** Privacy-safe default MCP response: no letter, names, evidence or dynamic messages. */
export function summarizeCoverLetter(report: CoverLetterDiagnostics) {
  return {
    version: report.version,
    status: report.stats.words === 0 ? 'unassessed' as const : report.checks.some(check => check.status === 'review') ? 'review_needed' as const : 'assessed' as const,
    stats: { ...report.stats },
    checks: report.checks.map(check => ({ id: check.id, status: check.status })),
    counts: {
      pass: report.checks.filter(check => check.status === 'pass').length,
      review: report.checks.filter(check => check.status === 'review').length,
      unassessed: report.checks.filter(check => check.status === 'unassessed').length,
    },
    ...(report.personalization ? { personalization: { id: report.personalization.id, status: report.personalization.status } } : {}),
    ...(report.keywordCoverage ? { keywordCoverage: summarizeKeywordScan(report.keywordCoverage) } : {}),
    limitations: [
      'Deterministic advisory writing checks; not a readiness score or hiring prediction.',
      'The checks cannot verify factual accuracy, addressee identity, company research or all grammar errors.',
      'Employer instructions and context take precedence over suggested writing ranges.',
    ],
  };
}
