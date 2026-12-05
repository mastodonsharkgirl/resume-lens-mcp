import type { Quote, ResumeDocument } from '../types.js';
import { headingKind, isActivityHeader, timelineDate } from './readiness-text.js';

export interface ParseCheck {
  id: string; label: string; status: 'pass' | 'review' | 'unassessed'; message: string; evidence: Quote[];
}
export interface ParseCandidate {
  value: string; confidence: 'candidate'; requiresReview: true; source: Quote;
}
export interface ParseBlock {
  confidence: 'candidate'; requiresReview: true; source: Quote; dates: ParseCandidate[];
  activityKind?: 'experience' | 'project';
}
export interface ParseDiagnostics {
  version: 'parse-1.0.0'; scope: 'original_file' | 'text_only'; checks: ParseCheck[];
  preview: {
    requiresReview: true; truncated: boolean; names: ParseCandidate[]; emails: ParseCandidate[];
    phones: ParseCandidate[]; urls: ParseCandidate[];
    sections: { kind: SectionKind; source: Quote }[];
    activity: ParseBlock[]; education: ParseBlock[]; skills: ParseBlock[]; unplaced: Quote[];
  };
  fileInspection?: ResumeDocument['fileInspection']; limitations: string[];
}
type SectionKind = 'activity' | 'education' | 'skills' | 'other' | 'copied';
const MAX_PREVIEW_ITEMS = 200;
const bullets = /^\s*(?:[-*•▪●◦‣]|\d+[.)])\s+/u;
const datePattern = /\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+(?:19|20)\d{2}\b|\b(?:19|20)\d{2}\s*(?:[-–—]|to)\s*(?:(?:19|20)\d{2}|present|current)\b|\b(?:0?[1-9]|1[0-2])[/.](?:19|20)\d{2}\b|\b(?:present|current)\b/gi;
const projectYears = (line: string) => [...line.matchAll(/\b(?:19|20)\d{2}\b/g)].filter(match => {
  let before = match.index - 1, after = match.index + match[0].length;
  while (before >= 0 && /\s/.test(line[before]!)) before--;
  while (after < line.length && /\s/.test(line[after]!)) after++;
  return (before < 0 || '|(,'.includes(line[before]!)) && (after === line.length || '|),'.includes(line[after]!));
});

function sectionKind(value: string): SectionKind | undefined {
  if (bullets.test(value)) return undefined;
  const plain = value.trim().replace(/\s*:\s*$/, '');
  if (/^(?:education\s*(?:&|and)\s*(?:certifications?|training)|academic credentials)$/i.test(plain)) return 'education';
  if (/^(?:ai-assisted\s+)?(?:product\s*(?:&|and)\s*automation\s+)?projects$/i.test(plain)) return 'activity';
  if (/^(?:selected |independent |technical |personal )projects$/i.test(plain)) return 'activity';
  return headingKind(plain);
}

/** Conservative parser preview: candidates remain source text, not verified entities. */
export function analyzeParseDiagnostics(document: ResumeDocument): ParseDiagnostics {
  const spanIndex = [...document.spans].sort((left, right) => left.start - right.start);
  const lineStarts = [0];
  for (let index = document.text.indexOf('\n'); index >= 0; index = document.text.indexOf('\n', index + 1)) lineStarts.push(index + 1);
  let truncated = false;
  const source = (start: number, end: number): Quote => {
    let low = 0, high = spanIndex.length - 1, found = -1;
    while (low <= high) { const middle = (low + high) >>> 1; if (spanIndex[middle]!.start <= start) { found = middle; low = middle + 1; } else high = middle - 1; }
    const item = spanIndex[found], span = item && item.end > start ? item : undefined;
    let line = span?.line;
    if (line === undefined) {
      low = 0; high = lineStarts.length - 1;
      while (low <= high) { const middle = (low + high) >>> 1; if (lineStarts[middle]! <= start) low = middle + 1; else high = middle - 1; }
      line = low;
    }
    return { start, end, text: document.text.slice(start, end), ...(span?.page !== undefined ? { page: span.page } : {}), line };
  };
  const candidate = (quote: Quote): ParseCandidate => ({ value: quote.text, confidence: 'candidate', requiresReview: true, source: quote });
  const lines: Quote[] = [];
  for (const match of document.text.matchAll(/[^\n]+/g)) {
    const leading = match[0].length - match[0].trimStart().length, trimmed = match[0].trim();
    if (trimmed) lines.push(source(match.index + leading, match.index + leading + trimmed.length));
  }
  const fields = (pattern: RegExp, accept: (value: string) => boolean = () => true): ParseCandidate[] => {
    const result: ParseCandidate[] = [];
    for (const match of document.text.matchAll(pattern)) {
      const value = match[0].replace(/[),.;]+$/, '');
      if (accept(value)) {
        if (result.length >= MAX_PREVIEW_ITEMS) { truncated = true; break; }
        result.push(candidate(source(match.index, match.index + value.length)));
      }
    }
    return result;
  };
  const emails = fields(/\b[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9.-]*[A-Z0-9])?\.[A-Z]{2,}\b/gi);
  const phones = fields(/(?:\+\d{1,3}[\s.-]*)?(?:\(\d{2,4}\)|\d{2,4})[\d ()-]{5,}\d/g, value => {
    const count = value.replace(/\D/g, '').length;
    return count >= 10 && count <= 15 && !timelineDate.test(value) && !/^(?:19|20)\d{2}(?:\s+(?:19|20)\d{2})+$/.test(value) && !/^(?:19|20)\d{2}\s*[-–—]\s*(?:19|20)\d{2}$/.test(value);
  });
  const urls = fields(/(?:https?:\/\/|www\.|(?:linkedin|github)\.com\/)[^\s<>"']+/gi);
  const names: ParseCandidate[] = [];
  const first = lines[0];
  if (first && !sectionKind(first.text) && /^\p{L}[\p{L}'’.-]*(?: +\p{L}[\p{L}'’.-]*){1,4}$/u.test(first.text) &&
    !/\b(?:resume|curriculum|vitae|corporation|company|limited|ltd|inc|llc|university|college|engineer|analyst|manager|director|consultant|specialist|developer|officer|assistant|coordinator|experience|skills|profile|summary)\b/i.test(first.text)) names.push(candidate(first));
  const sections = lines.flatMap((line, index) => { const kind = sectionKind(line.text); return kind ? [{ kind, source: line, index }] : []; });
  const activity: ParseBlock[] = [], education: ParseBlock[] = [], skills: ParseBlock[] = [];
  const activityLines = new Set<number>();
  const assigned = new Set<number>();
  for (const field of [...names, ...emails, ...phones, ...urls]) {
    const index = lines.findIndex(line => line.start <= field.source.start && line.end >= field.source.end);
    if (index >= 0) assigned.add(index);
  }
  for (let s = 0; s < sections.length; s++) {
    const section = sections[s]!, end = sections[s + 1]?.index ?? lines.length;
    const isProject = section.kind === 'activity' && /\bprojects?\b/i.test(section.source.text);
    assigned.add(section.index);
    if (section.kind !== 'activity' && section.kind !== 'education' && section.kind !== 'skills') continue;
    const indices = Array.from({ length: end - section.index - 1 }, (_, index) => index + section.index + 1);
    if (!indices.length) continue;
    const starts = [indices[0]!];
    let priorHasBoundaryEvidence = false;
    if (section.kind === 'activity') for (const index of indices.slice(1)) {
      const line = lines[index]!;
      // Dated headers delimit candidates. A short title immediately above a
      // company/date line belongs with that new role, not the preceding bullet.
      // At most two undated lines are moved for title/company/date layouts.
      const prior = lines[index - 1]!;
      priorHasBoundaryEvidence ||= timelineDate.test(prior.text) || bullets.test(prior.text) || isProject && projectYears(prior.text).length > 0;
      const hasDate = timelineDate.test(line.text) || isProject && projectYears(line.text).length > 0;
      const dateOnly = hasDate && !line.text.replace(datePattern, '').replace(/[\s\d\-–—.,/|()]/g, '');
      if (priorHasBoundaryEvidence && hasDate && !bullets.test(line.text) && line.text.length <= 200 && (isActivityHeader(line.text) || dateOnly)) {
        let boundary = index;
        const inlineRole = /\b(?:engineer|analyst|manager|consultant|director|specialist|developer|officer|assistant|coordinator|nurse|teacher|supervisor)\b/i.test(line.text);
        for (let offset = 1; offset <= (dateOnly ? 2 : inlineRole ? 0 : 1); offset++) {
          const precedingIndex = index - offset, preceding = lines[precedingIndex];
          if (precedingIndex <= starts.at(-1)! || !preceding || preceding.text.length > 120 || bullets.test(preceding.text) || timelineDate.test(preceding.text) || isProject && projectYears(preceding.text).length > 0 || !isActivityHeader(preceding.text) || sectionKind(preceding.text)) break;
          boundary = precedingIndex;
        }
        starts.push(boundary); priorHasBoundaryEvidence = false;
      }
    }
    for (let b = 0; b < starts.length; b++) {
      const startIndex = starts[b]!, endIndex = (starts[b + 1] ?? end) - 1;
      const quote = source(lines[startIndex]!.start, lines[endIndex]!.end);
      const dateMatches = [...quote.text.matchAll(datePattern)];
      truncated ||= dateMatches.length > MAX_PREVIEW_ITEMS;
      const dates = dateMatches.slice(0, MAX_PREVIEW_ITEMS).map(match => candidate(source(quote.start + match.index, quote.start + match.index + match[0].length)));
      if (isProject) for (let index = startIndex; index <= Math.min(endIndex, startIndex + 1); index++) {
        const header = lines[index]!;
        if (bullets.test(header.text)) break;
        for (const match of projectYears(header.text)) {
          if (dates.length >= MAX_PREVIEW_ITEMS) { truncated = true; break; }
          const start = header.start + match.index, finish = start + match[0].length;
          if (!dates.some(date => date.source.start <= start && date.source.end >= finish)) dates.push(candidate(source(start, finish)));
        }
      }
      dates.sort((left, right) => left.source.start - right.source.start);
      const block: ParseBlock = { confidence: 'candidate', requiresReview: true, source: quote, dates, ...(section.kind === 'activity' ? { activityKind: isProject ? 'project' as const : 'experience' as const } : {}) };
      (section.kind === 'activity' ? activity : section.kind === 'education' ? education : skills).push(block);
      for (let index = startIndex; index <= endIndex; index++) { assigned.add(index); if (section.kind === 'activity') activityLines.add(index); }
    }
  }
  const unplaced = lines.filter((_, index) => !assigned.has(index));
  const original = document.origin === 'original' && document.kind !== 'text' && document.fileInspection?.kind === document.kind;
  const fileInspection = original ? document.fileInspection : undefined;
  const checks: ParseCheck[] = [];
  const add = (id: string, label: string, status: ParseCheck['status'], message: string, evidence: Quote[] = []) => checks.push({ id, label, status, message, evidence: evidence.slice(0, MAX_PREVIEW_ITEMS) });
  const words = document.text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
  const partialText = fileInspection?.textLayer && fileInspection.textLayer.status !== 'all_pages';
  add('readable_text', 'Readable extracted text', words >= 50 && !partialText ? 'pass' : 'review', partialText ? 'At least one original PDF page has no extractable text. Compare every page; OCR is not included.' : words >= 50 ? 'A substantive text layer is available; verify the preview against the original.' : 'Little extracted text is available. A short document or missing text layer needs review.');
  const kinds = new Set(sections.map(section => section.kind));
  add('standard_sections', 'Recognizable section headings', ['activity', 'education', 'skills'].every(kind => kinds.has(kind as SectionKind)) ? 'pass' : 'review', 'Checks for explicit experience/projects, education and skills headings. Missing headings do not prove a section is absent.', sections.map(section => section.source));
  add('plain_contact', 'Plain-text email and phone', emails.length && phones.length ? 'pass' : 'review', emails.length && phones.length ? 'Email and phone candidates are extractable in plain text. Confirm they are yours.' : 'No complete email-plus-phone pair was recognized. Inspect the contact line before adding or changing information.', [...emails, ...phones].map(field => field.source));
  const experience = activity.filter(block => block.activityKind === 'experience'), projects = activity.filter(block => block.activityKind === 'project');
  const undated = experience.filter(block => !timelineDate.test(block.source.text));
  add('employment_dates', 'Dates in experience blocks', !experience.length ? 'unassessed' : undated.length ? 'review' : 'pass', !experience.length ? 'No experience section was recognized, so employment dates could not be checked.' : undated.length ? 'At least one candidate experience block lacks a recognized month/year or year-range date. Inspect role boundaries and dates.' : 'Each recognized experience block contains a date pattern. Role boundaries and employment duration remain unverified.', undated.map(block => block.source));
  const undatedProjects = projects.filter(block => !block.dates.length);
  add('project_dates', 'Dates in project blocks', !projects.length ? 'unassessed' : undatedProjects.length ? 'review' : 'pass', !projects.length ? 'No project section was recognized.' : undatedProjects.length ? 'At least one candidate project block has no recognized date. A clearly labeled project year may be sufficient; employment dates are checked separately.' : 'Each project block contains a date candidate, including isolated years in project headers. Project years do not establish employment or a duration.', undatedProjects.map(block => block.source));
  const activityBullets = lines.filter((line, index) => activityLines.has(index) && bullets.test(line.text));
  add('bulleted_experience', 'Bulleted experience', !activity.length ? 'unassessed' : activityBullets.length ? 'pass' : 'review', !activity.length ? 'No activity section was recognized.' : activityBullets.length ? 'List markers were found in activity text.' : 'No conventional bullet markers were recognized in activity text. Paragraph formats may still parse.', activityBullets);
  const damaged = lines.filter(line => /[\uFFFD\u0000-\u0008\u000B\u000C\u000E-\u001F\uE000-\uF8FF]/u.test(line.text));
  add('clean_characters', 'Extracted character integrity', damaged.length ? 'review' : 'pass', damaged.length ? 'Replacement, control or private-use characters may indicate missing glyph mappings. Inspect the cited text.' : 'No replacement, control or private-use characters were found. Smart punctuation is accepted; this does not audit every glyph map.', damaged);
  const layoutCodes = fileInspection?.layout.riskCodes ?? [];
  add('file_layout', 'Single-column and layout signals', !fileInspection ? 'unassessed' : layoutCodes.length ? 'review' : 'pass', !fileInspection ? 'Original file positioning and Word XML were not inspected for this text version.' : layoutCodes.length ? `Original-file layout signals need review: ${layoutCodes.join(', ')}. These signals do not prove an ATS failure.` : 'No supported layout risk was observed. Positioned text and unsupported drawing objects may still need visual comparison.');
  const fragments = lines.filter((line, index) => /^[\p{L}\p{N}]$/u.test(line.text) && [index - 1, index + 1].some(other => other >= 0 && other < lines.length && /^[\p{L}\p{N}]$/u.test(lines[other]!.text)));
  const longLines = lines.filter(line => line.text.length > 600);
  add('line_integrity', 'Extracted line integrity', fragments.length || longLines.length ? 'review' : 'pass', fragments.length || longLines.length ? 'Isolated characters or very long extracted lines may indicate fragmentation or joined columns. Compare with the original.' : 'No repeated single-character lines or unusually long extracted lines were detected.', [...fragments, ...longLines]);
  const obfuscated = lines.filter(line => /\S\s*(?:\[at\]|\(at\))\s*\S|\S\s+(?:at)\s+\S+\s+(?:dot)\s+\S|\S\s*(?:\[dot\]|\(dot\))\s*\S/i.test(line.text));
  add('unobfuscated_contact', 'Unobfuscated contact text', obfuscated.length ? 'review' : 'pass', obfuscated.length ? 'Contact-like text uses [at], (at), or dot substitutions that some parsers miss.' : 'No supported email-obfuscation pattern was found. This does not verify an address or destination.', obfuscated);
  const spacedHeadings = lines.filter(line => /^(?:[A-Za-z]\s+){3,}[A-Za-z]\s*:?$/.test(line.text) && sectionKind(line.text.replace(/\s/g, '')));
  add('letter_spaced_headings', 'Letter-spaced headings', spacedHeadings.length ? 'review' : 'pass', spacedHeadings.length ? 'Letter-spaced section headings may be extracted as separate characters.' : 'No recognized heading was split into individually spaced letters.', spacedHeadings);
  const edgeItems = fileInspection?.edgeContacts?.items ?? [];
  const headerContact = layoutCodes.includes('DOCX_HEADER_CONTACT');
  const edgeSourceIndex = new Map(document.spans.map(span => [`${span.page ?? 0}|${span.text}`, span]));
  const edgeEvidence = edgeItems.slice(0, MAX_PREVIEW_ITEMS).flatMap(item => { const quote = edgeSourceIndex.get(`${item.page}|${item.text}`); return quote ? [quote] : []; });
  const contactPositionAssessed = fileInspection?.kind === 'docx' || !!fileInspection?.edgeContacts;
  add('contact_position', 'Contact in page margins or Word headers', !contactPositionAssessed ? 'unassessed' : headerContact || edgeItems.length ? 'review' : 'pass', !contactPositionAssessed ? 'Contact positioning requires original PDF page coordinates or DOCX header/footer inspection; these are unavailable for this input.' : headerContact ? 'Contact-like text is present in a Word header/footer XML part and may be omitted from the extracted body.' : edgeItems.length ? 'Contact-like text lies within 5% of a PDF page edge. This is a margin signal, not proof of a header/footer layer or parsing failure.' : 'No supported header/footer or PDF edge-contact signal was detected.', edgeEvidence);
  const font = fileInspection?.fonts?.type3;
  add('font_type3', 'PDF Type 3 font signals', !font || font.status === 'unassessed' ? 'unassessed' : font.type3Count || font.status === 'partial' ? 'review' : 'pass', !font ? 'Font inspection is only available for original PDFs.' : font.status === 'unassessed' ? 'Font types were unavailable from the public PDF parser objects.' : `${font.inspectedCount} of ${font.fontCount} text fonts inspected; ${font.type3Count} Type 3 fonts observed. Type 3 fonts merit extraction review but do not inherently prevent parsing.`);
  add('unicode_mapping', 'Original font Unicode mapping', 'unassessed', fileInspection?.fonts?.unicodeMapping.reason ?? 'Original font-to-Unicode mapping is not inspected for this input. Extracted-character checks cannot certify the complete mapping.');
  const collections = [names, emails, phones, urls, sections, activity, education, skills, unplaced];
  return { version: 'parse-1.0.0', scope: original ? 'original_file' : 'text_only', checks,
    preview: { requiresReview: true, truncated: truncated || collections.some(items => items.length > MAX_PREVIEW_ITEMS), names: names.slice(0, MAX_PREVIEW_ITEMS), emails: emails.slice(0, MAX_PREVIEW_ITEMS), phones: phones.slice(0, MAX_PREVIEW_ITEMS), urls: urls.slice(0, MAX_PREVIEW_ITEMS), sections: sections.slice(0, MAX_PREVIEW_ITEMS).map(({ kind, source }) => ({ kind, source })), activity: activity.slice(0, MAX_PREVIEW_ITEMS), education: education.slice(0, MAX_PREVIEW_ITEMS), skills: skills.slice(0, MAX_PREVIEW_ITEMS), unplaced: unplaced.slice(0, MAX_PREVIEW_ITEMS) },
    ...(fileInspection ? { fileInspection } : {}),
    limitations: ['This is a deterministic candidate preview, not a simulation of a specific hiring-system parser.', 'Names, contacts, section boundaries, role dates and fields require human review. Employer and title are kept together when ambiguous.', 'No OCR, complete font mapping audit, identity verification or proof of ATS compatibility is provided.', 'Corrected or plain text cannot inherit original-file font, layout or page-position assurances.'],
  };
}
