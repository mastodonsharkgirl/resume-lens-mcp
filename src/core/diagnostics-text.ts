import type { Quote, ResumeDocument } from '../types.js';
import { openingActivity } from './readiness-language.js';

export type ExperienceLevel = 'early' | 'mid' | 'senior';
export type TextDiagnosticCategory = 'tense' | 'first_person' | 'capitalization' | 'repeated_words' | 'articles' |
  'spacing' | 'spelling' | 'bullet_punctuation' | 'number_style' | 'length' | 'bullet_length' | 'weak_phrases';
export interface TextDiagnosticFinding {
  code: string; category: TextDiagnosticCategory; severity: 'suggestion' | 'review' | 'warning';
  message: string; evidence: Quote[]; suggestion?: string;
}
export interface DiagnosticSection {
  id: string; title: string; kind: 'header' | 'summary' | 'experience' | 'projects' | 'education' | 'skills' | 'other';
  source: Quote; wordCount: number; sharePercent: number; bulletCount: number;
}
export interface DiagnosticBullet {
  source: Quote; text: string; sectionId: string; wordCount: number;
  startsWithAction: boolean; quantified: boolean; tense: 'past' | 'present' | 'unknown';
  rolePeriod: 'ended' | 'current' | 'unknown';
}
export interface TextDiagnostics {
  version: 'text-diagnostics-1.1.0'; status: 'assessed' | 'unassessed'; reason: string | null;
  experienceLevel: ExperienceLevel | 'unspecified';
  length: {
    wordCount: number; actualPages: number | null; estimatedPages: number | null; estimateBasis: string;
    expectedRange: { min: number; max: number } | null;
    assessment: 'short' | 'long' | 'within_range' | 'not_selected' | 'unassessed';
  };
  sections: DiagnosticSection[]; sectionCount: number; sectionsTruncated: boolean;
  bullets: DiagnosticBullet[]; bulletsTruncated: boolean;
  bulletMetrics: {
    count: number; averageWords: number | null; longCount: number; actionCount: number; quantifiedCount: number;
    actionPercent: number | null; quantifiedPercent: number | null;
  };
  checks: { category: TextDiagnosticCategory; status: 'assessed' | 'unassessed'; findingCount: number }[];
  findings: TextDiagnosticFinding[]; findingsTruncated: boolean;
  severityCounts: { warning: number; review: number; suggestion: number }; limitations: string[];
}

interface Line { start: number; end: number; text: string; number: number }
interface BulletContext { bullet: DiagnosticBullet; roleKey: number; roleSource?: Quote }
const categories: TextDiagnosticCategory[] = ['tense', 'first_person', 'capitalization', 'repeated_words', 'articles',
  'spacing', 'spelling', 'bullet_punctuation', 'number_style', 'length', 'bullet_length', 'weak_phrases'];
const ranges: Record<ExperienceLevel, { min: number; max: number }> = {
  early: { min: 350, max: 550 }, mid: { min: 450, max: 800 }, senior: { min: 600, max: 1000 },
};
const marker = /^\s*(?:[-*•▪‣◦●]|\d{1,2}[.)])\s+/;
const words = (text: string): number => (text.match(/[\p{L}\p{N}]+(?:['’+.#@:/%\-][\p{L}\p{N}]+)*/gu) ?? []).length;
const percent = (part: number, total: number): number | null => total ? Math.round(part / total * 1000) / 10 : null;
const verbPairs = [
  ['achieve', 'achieved'], ['analyse', 'analysed'], ['analyze', 'analyzed'], ['automate', 'automated'],
  ['build', 'built'], ['coach', 'coached'], ['collaborate', 'collaborated'], ['conduct', 'conducted'],
  ['coordinate', 'coordinated'], ['create', 'created'], ['decrease', 'decreased'], ['deliver', 'delivered'],
  ['deploy', 'deployed'], ['design', 'designed'], ['develop', 'developed'], ['direct', 'directed'],
  ['document', 'documented'], ['drive', 'drove'], ['enable', 'enabled'], ['establish', 'established'],
  ['evaluate', 'evaluated'], ['expand', 'expanded'], ['facilitate', 'facilitated'], ['generate', 'generated'],
  ['grow', 'grew'], ['implement', 'implemented'], ['improve', 'improved'], ['increase', 'increased'],
  ['integrate', 'integrated'], ['launch', 'launched'], ['lead', 'led'], ['maintain', 'maintained'],
  ['manage', 'managed'], ['mentor', 'mentored'], ['migrate', 'migrated'], ['negotiate', 'negotiated'],
  ['operate', 'operated'], ['optimise', 'optimised'], ['optimize', 'optimized'], ['organise', 'organised'],
  ['organize', 'organized'], ['own', 'owned'], ['pilot', 'piloted'], ['plan', 'planned'], ['prepare', 'prepared'],
  ['process', 'processed'], ['produce', 'produced'], ['provide', 'provided'], ['reconcile', 'reconciled'],
  ['reduce', 'reduced'], ['research', 'researched'], ['resolve', 'resolved'], ['review', 'reviewed'],
  ['run', 'ran'], ['save', 'saved'], ['scope', 'scoped'], ['ship', 'shipped'], ['simplify', 'simplified'],
  ['streamline', 'streamlined'], ['support', 'supported'], ['synthesise', 'synthesised'], ['synthesize', 'synthesized'],
  ['teach', 'taught'], ['test', 'tested'], ['track', 'tracked'], ['train', 'trained'], ['use', 'used'], ['write', 'wrote'],
] as const;
const presentVerbs = new Set<string>();
const pastVerbs = new Set<string>();
for (const [present, past] of verbPairs) {
  presentVerbs.add(present);
  presentVerbs.add(/[^aeiou]y$/.test(present) ? `${present.slice(0, -1)}ies` : /(?:s|sh|ch|x|z|o)$/.test(present) ? `${present}es` : `${present}s`);
  pastVerbs.add(past);
}
function opening(text: string): { action: boolean; tense: DiagnosticBullet['tense']; offset: number; token: string } {
  const recognized = openingActivity(text);
  // Preserve legacy diagnostic tense labels for unchanged spellings.
  return { ...recognized, tense: pastVerbs.has(recognized.token.toLowerCase()) ? 'past' : presentVerbs.has(recognized.token.toLowerCase()) ? 'present' : recognized.tense };
}
function sectionKind(text: string): DiagnosticSection['kind'] | undefined {
  const heading = text.trim().replace(/\s*:\s*$/, '');
  if (/^(?:(?:professional|career|personal|executive)\s+)?(?:summary|profile|objective)$/i.test(heading)) return 'summary';
  if (/^(?:(?:professional|relevant|work|employment|career|volunteer|research|leadership)\s+)*(?:experience|history)$|^employment$/i.test(heading) && words(heading) <= 7) return 'experience';
  if (/\bprojects$/i.test(heading) && words(heading) <= 10) return 'projects';
  if (/^(?:education|academic (?:background|qualifications)|qualifications|certifications?|training)(?:\s*(?:&|and|\/)\s*(?:education|certifications?|training|qualifications))*$/i.test(heading)) return 'education';
  if (/^(?:(?:technical|core|key|professional)\s+)?(?:skills|competencies|technologies|tools)(?:\s*(?:&|and|\/)\s*(?:skills|competencies|technologies|tools))*$/i.test(heading)) return 'skills';
  if (/^(?:awards|interests|languages|publications|references|volunteering|additional information)$/i.test(heading)) return 'other';
  return undefined;
}
function linesOf(text: string): Line[] {
  const lines: Line[] = [];
  for (const match of text.matchAll(/[^\r\n]+|\r\n|\r|\n/g)) {
    if (/^[\r\n]/.test(match[0])) {
      if (!lines.length || lines.at(-1)!.end !== match.index) lines.push({ start: match.index, end: match.index, text: '', number: 0 });
    } else lines.push({ start: match.index, end: match.index + match[0].length, text: match[0], number: 0 });
  }
  for (let i = 0; i < lines.length; i++) lines[i]!.number = i + 1;
  return lines;
}
/** Build locators once: no repeated scanning of source prefixes per finding. */
function quoteFactory(document: ResumeDocument, lines: Line[]): (start: number, end: number) => Quote {
  const pageSpans = document.kind === 'pdf' ? document.spans.filter(span => span.page !== undefined).sort((a, b) => a.start - b.start) : [];
  const floorIndex = <T extends { start: number }>(entries: T[], start: number): number => {
    let low = 0, high = entries.length - 1, result = -1;
    while (low <= high) {
      const mid = (low + high) >>> 1;
      if (entries[mid]!.start <= start) { result = mid; low = mid + 1; } else high = mid - 1;
    }
    return result;
  };
  return (start, end) => {
    const quote: Quote = { start, end, text: document.text.slice(start, end) };
    const line = lines[floorIndex(lines, start)];
    if (line) quote.line = line.number;
    const page = pageSpans[floorIndex(pageSpans, start)];
    if (page && page.end > start) quote.page = page.page;
    return quote;
  };
}
const monthNames = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const monthPattern = '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';
const rangePattern = new RegExp(`\\b(?:(?:\\d{1,2}\\s+)?${monthPattern}\\.?\\s+)?(?:19|20)\\d{2}\\s*(?:[-–—]|to)\\s*((?:(?:\\d{1,2}\\s+)?${monthPattern}\\.?\\s+)?(?:19|20)\\d{2}|present|current|now)\\b`, 'i');
function rolePeriod(text: string, asOf: string): DiagnosticBullet['rolePeriod'] {
  const end = rangePattern.exec(text)?.[1];
  if (!end) return 'unknown';
  if (/^(?:present|current|now)$/i.test(end)) return 'current';
  const year = Number(end.match(/(?:19|20)\d{2}/)?.[0]);
  const month = monthNames.indexOf(end.match(/[A-Za-z]+/)?.[0].slice(0, 3).toLowerCase() ?? '');
  const day = end.match(/^(\d{1,2})\s+[A-Za-z]/)?.[1];
  // A year-only end date establishes an ended job only after that year ends.
  const upperBound = month < 0 ? Date.UTC(year, 11, 31, 23, 59, 59) : day ? Date.UTC(year, month, Number(day), 23, 59, 59) : Date.UTC(year, month + 1, 0, 23, 59, 59);
  const reference = Date.parse(`${asOf}T23:59:59Z`);
  return Number.isFinite(reference) && upperBound < reference ? 'ended' : 'unknown';
}
function isRoleHeader(text: string): boolean {
  const trimmed = text.trim();
  if (rangePattern.test(trimmed) && /\||\b(?:manager|analyst|consultant|engineer|specialist|coordinator|director|officer|developer|supervisor|associate|intern)\b/i.test(trimmed)) return true;
  if (opening(trimmed).action || /[.!?;]$/.test(trimmed)) return false;
  if (rangePattern.test(trimmed)) return true;
  if (words(trimmed) > 16) return false;
  return /\|/.test(trimmed) || /^\p{Lu}/u.test(trimmed) && /\b(?:manager|analyst|consultant|engineer|specialist|coordinator|director|officer|developer|supervisor|associate|intern|technical support|customer service|executive communications|inc\.?|ltd\.?|corporation)\b/i.test(trimmed) &&
    !/\b(?:for|with|using|across|within|by|to)\b/i.test(trimmed);
}
function containsQuantity(text: string): boolean {
  const cleaned = text.replace(/https?:\/\/\S+|\bwww\.\S+/gi, '').replace(/\bv\d+(?:\.\d+)*\b/gi, '').replace(/\b(?:19|20)\d{2}\b/g, '');
  return /\d/.test(cleaned);
}
const typos: Record<string, string> = {
  recieve: 'receive', recieved: 'received', acheived: 'achieved', acheivement: 'achievement', accomodate: 'accommodate',
  responsibilites: 'responsibilities', managment: 'management', succesful: 'successful', sucessfully: 'successfully',
  seperate: 'separate', proffesional: 'professional', experiance: 'experience', analaysis: 'analysis',
  communciation: 'communication', liason: 'liaison', maintanance: 'maintenance', privelege: 'privilege',
  enviroment: 'environment', developement: 'development', consistant: 'consistent', efficency: 'efficiency',
  implimented: 'implemented', orignal: 'original', opertions: 'operations', acheive: 'achieve',
};
const techNames = ['JavaScript', 'TypeScript', 'PostgreSQL', 'Power BI', 'Node.js', 'GitHub', 'AWS', 'SQL'];
const techPattern = new RegExp(`\\b(?:${techNames.map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'gi');

/** Independent, finite English writing checks. These never rewrite text or alter ATS/evidence scores. */
export function analyzeTextDiagnostics(document: ResumeDocument, options: { asOf: string; experienceLevel?: ExperienceLevel }): TextDiagnostics {
  const text = document.text;
  const lines = linesOf(text);
  const quote = quoteFactory(document, lines);
  const wordCount = words(text);
  const letters = (text.match(/\p{L}/gu) ?? []).length;
  const latinLetters = (text.match(/[A-Za-z]/g) ?? []).length;
  const reason = document.readiness === 'blocked' ? 'Extraction is blocked; proofreading cannot establish a clean result.' :
    wordCount < 30 ? 'Fewer than 30 word tokens were extracted; there is insufficient resume text for a writing review.' :
    letters >= 40 && latinLetters / letters < 0.6 ? 'These finite English patterns do not support the predominant script in this extraction.' : null;
  const status = reason ? 'unassessed' as const : 'assessed' as const;
  const experienceLevel = options.experienceLevel ?? 'unspecified';
  const expectedRange = options.experienceLevel ? { ...ranges[options.experienceLevel] } : null;
  const sections: DiagnosticSection[] = [];
  const boundaries: { start: number; title: string; kind: DiagnosticSection['kind'] }[] = [{ start: 0, title: 'Header / unlabelled text', kind: 'header' }];
  for (const line of lines) {
    const kind = sectionKind(line.text);
    if (kind) boundaries.push({ start: line.start, title: line.text.trim(), kind });
  }
  for (let i = 0; i < boundaries.length; i++) {
    const boundary = boundaries[i]!;
    const end = boundaries[i + 1]?.start ?? text.length;
    const content = text.slice(boundary.start, end);
    if (!content.trim()) continue;
    const count = words(content);
    sections.push({ id: `section-${sections.length + 1}`, title: boundary.title, kind: boundary.kind,
      source: quote(boundary.start, end), wordCount: count, sharePercent: percent(count, wordCount) ?? 0, bulletCount: 0 });
  }
  const contexts: BulletContext[] = [];
  const consumedLines = new Set<number>();
  let sectionIndex = 0, roleKey = 0, roleHasBullet = false;
  let period: DiagnosticBullet['rolePeriod'] = 'unknown';
  let roleSource: Quote | undefined;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    while (sectionIndex + 1 < sections.length && line.start >= sections[sectionIndex + 1]!.source.start) {
      sectionIndex++; period = 'unknown'; roleSource = undefined; roleKey++; roleHasBullet = false;
    }
    const section = sections[sectionIndex];
    if (!section) continue;
    const prefix = marker.exec(line.text);
    if (!prefix) {
      if (section.kind === 'experience' && isRoleHeader(line.text) && rangePattern.test(line.text)) {
        period = rolePeriod(line.text, options.asOf); roleSource = quote(line.start, line.end); roleKey++; roleHasBullet = false;
      } else if (section.kind === 'experience' && isRoleHeader(line.text) && roleSource && roleHasBullet && !rangePattern.test(line.text)) {
        // A new undated role header must not inherit the preceding job's dates.
        period = 'unknown'; roleSource = undefined; roleKey++; roleHasBullet = false;
      }
      continue;
    }
    const start = line.start + prefix[0].length;
    let end = line.start + line.text.trimEnd().length;
    consumedLines.add(i);
    while (i + 1 < lines.length) {
      const next = lines[i + 1]!;
      if (!next.text.trim() || marker.test(next.text) || sectionKind(next.text) || isRoleHeader(next.text)) break;
      end = next.start + next.text.trimEnd().length; i++; consumedLines.add(i);
    }
    if (end <= start) continue;
    const source = quote(start, end);
    const normalized = source.text.replace(/\s+/g, ' ').trim();
    const verb = opening(normalized);
    const bullet: DiagnosticBullet = { source, text: normalized, sectionId: section.id, wordCount: words(normalized),
      startsWithAction: verb.action, quantified: containsQuantity(normalized), tense: verb.tense,
      rolePeriod: section.kind === 'experience' ? period : 'unknown' };
    contexts.push({ bullet, roleKey, roleSource }); section.bulletCount++; roleHasBullet = true;
  }
  const bullets = contexts.map(context => context.bullet);
  const actionCount = bullets.filter(bullet => bullet.startsWithAction).length;
  const quantifiedCount = bullets.filter(bullet => bullet.quantified).length;
  const longCount = bullets.filter(bullet => bullet.wordCount > 28).length;
  const findings: TextDiagnosticFinding[] = [];
  const severityCounts = { warning: 0, review: 0, suggestion: 0 };
  const counts = new Map<TextDiagnosticCategory, number>(categories.map(category => [category, 0]));
  let findingTotal = 0;
  function add(finding: TextDiagnosticFinding): void {
    if (status === 'unassessed') return;
    findingTotal++; severityCounts[finding.severity]++; counts.set(finding.category, counts.get(finding.category)! + 1);
    if (findings.length < 200) findings.push({ ...finding, evidence: finding.evidence.slice(0, 4).map(source =>
      source.text.length <= 240 ? source : quote(source.start, source.start + 240)) });
  }
  const units: Quote[] = bullets.map(bullet => bullet.source);
  sectionIndex = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    while (sectionIndex + 1 < sections.length && line.start >= sections[sectionIndex + 1]!.source.start) sectionIndex++;
    const section = sections[sectionIndex];
    if (consumedLines.has(i) || !section || ['skills', 'education'].includes(section.kind) || sectionKind(line.text) || isRoleHeader(line.text) || words(line.text) < 8) continue;
    units.push(quote(line.start, line.end));
  }
  const localQuote = (unit: Quote, index: number, value: string): Quote => quote(unit.start + index, unit.start + index + value.length);
  if (status === 'assessed') {
    for (const context of contexts) {
      const { bullet } = context;
      const verb = opening(bullet.source.text);
      if (bullet.rolePeriod === 'ended' && bullet.tense === 'present') add({ code: 'ENDED_ROLE_PRESENT_TENSE', category: 'tense', severity: 'review',
        message: 'This bullet opens with a present-tense verb under a role whose stated end date has passed. Check whether the activity should be described in the past.',
        evidence: [quote(bullet.source.start + verb.offset, bullet.source.start + verb.offset + verb.token.length), ...(context.roleSource ? [context.roleSource] : [])] });
      if (/^[a-z]/.test(bullet.text) && !/^(?:iOS|macOS|iPadOS|eBay|npm|ffmpeg|d3\.js)\b/.test(bullet.text)) add({ code: 'BULLET_LOWERCASE_START', category: 'capitalization', severity: 'suggestion',
        message: 'This bullet starts with a lowercase letter. Check whether sentence-style capitalization is intended.', evidence: [quote(bullet.source.start, bullet.source.start + (bullet.text.match(/^\S+/)?.[0].length ?? 1))] });
      if (bullet.wordCount > 28) add({ code: 'LONG_BULLET', category: 'bullet_length', severity: 'suggestion',
        message: `This bullet contains ${bullet.wordCount} word tokens. The 28-word review threshold is an editing aid; retain necessary context and factual qualifications.`, evidence: [bullet.source] });
    }
    const currentGroups = new Map<number, DiagnosticBullet[]>();
    for (const { bullet, roleKey } of contexts) if (bullet.rolePeriod === 'current') {
      const group = currentGroups.get(roleKey) ?? []; group.push(bullet); currentGroups.set(roleKey, group);
    }
    for (const group of currentGroups.values()) {
      const present = group.find(bullet => bullet.tense === 'present'), past = group.find(bullet => bullet.tense === 'past');
      if (present && past) add({ code: 'CURRENT_ROLE_MIXED_TENSE', category: 'tense', severity: 'suggestion',
        message: 'Current-role bullets mix ongoing responsibilities and completed achievements, which can be appropriate. Review tense only where the timing is unclear.', evidence: [present.source, past.source] });
    }
    for (const unit of units) {
      for (const match of unit.text.matchAll(/\b(?:I(?:['’](?:m|ve|d|ll))?|[Mm]e|[Mm]y|[Mm]yself|[Ww]e(?:['’](?:re|ve|d|ll))?|[Oo]ur|[Oo]urselves)\b/g)) add({ code: 'FIRST_PERSON', category: 'first_person', severity: 'suggestion',
        message: 'Resume bullets commonly omit first-person pronouns. Review the wording while preserving who actually performed the work.', evidence: [localQuote(unit, match.index, match[0])] });
      for (const match of unit.text.matchAll(/\b([\p{L}]{2,})\s+\1\b/giu)) {
        if (/^(?:had|that)$/i.test(match[1]!)) continue;
        add({ code: 'REPEATED_WORD', category: 'repeated_words', severity: 'review', message: 'The same word appears twice consecutively. Check whether this is accidental.', evidence: [localQuote(unit, match.index, match[0])] });
      }
      for (const match of unit.text.matchAll(/\b(a|an)\s+([A-Za-z][A-Za-z'-]*)\b/gi)) {
        const following = match[2]!;
        if (/^[A-Z]{2}|^[A-Z](?:[a-z]?[A-Z]|$)/.test(following) || /^herb/i.test(following)) continue;
        const vowelSound = /^(?:honest|honou?r|hour|heir)/i.test(following) || /^[aeiou]/i.test(following) &&
          !/^(?:uni(?:vers|form|que|corn|t|later|cyc|on)|use|user|usual|util|euro|ewe|one|once|ubiquit)/i.test(following);
        const expected = vowelSound ? 'an' : 'a';
        if (match[1]!.toLowerCase() !== expected) add({ code: 'ARTICLE_REVIEW', category: 'articles', severity: 'review',
          message: 'The article may not match the following word’s usual pronunciation. Pronunciation and dialect can change the choice.', evidence: [localQuote(unit, match.index, match[0])], suggestion: expected });
      }
      for (const match of unit.text.matchAll(/[a-z,] {2}(?=[a-z])/g)) add({ code: 'INTERNAL_DOUBLE_SPACE', category: 'spacing', severity: 'suggestion',
        message: 'Two spaces appear inside prose. Check the original layout before changing extracted spacing.', evidence: [localQuote(unit, match.index, match[0])] });
      for (const match of unit.text.matchAll(/[A-Za-z0-9][ \t]+[,;:.!?]/g)) add({ code: 'SPACE_BEFORE_PUNCTUATION', category: 'spacing', severity: 'review',
        message: 'A space precedes punctuation within prose. This can be an extraction artifact; check the original.', evidence: [localQuote(unit, match.index, match[0])] });
      for (const match of unit.text.matchAll(/\b(?:responsible for|duties included|helped with|worked on|various tasks|hard[- ]working|results[- ]oriented|go[- ]getter|team player|think outside the box)\b/gi)) add({ code: 'WEAK_PHRASE', category: 'weak_phrases', severity: 'suggestion',
        message: 'Consider replacing this general phrase with the specific contribution or outcome, if supported by your experience.', evidence: [localQuote(unit, match.index, match[0])] });
    }
    const isAddressToken = (start: number): boolean => {
      let left = start, right = start;
      while (left > 0 && !/\s/.test(text[left - 1]!)) left--;
      while (right < text.length && !/\s/.test(text[right]!)) right++;
      return /@|https?:\/\/|www\./i.test(text.slice(left, right));
    };
    for (const match of text.matchAll(techPattern)) {
      if (isAddressToken(match.index)) continue;
      const canonical = techNames.find(name => name.toLowerCase() === match[0].toLowerCase())!;
      if (match[0] !== canonical) add({ code: 'TECH_CAPITALIZATION', category: 'capitalization', severity: 'suggestion',
        message: 'Check the conventional capitalization of this technical name.', evidence: [quote(match.index, match.index + match[0].length)], suggestion: canonical });
    }
    const lowercaseMonth = new RegExp(`\\b${monthPattern.toLowerCase()}\\.?\\s+(?:\\d{1,2},?\\s+)?(?:19|20)\\d{2}\\b`, 'g');
    for (const match of text.matchAll(lowercaseMonth)) add({ code: 'MONTH_CAPITALIZATION', category: 'capitalization', severity: 'suggestion',
      message: 'English month names conventionally start with a capital letter.', evidence: [quote(match.index, match.index + match[0].length)] });
    for (const match of text.matchAll(/\b[A-Za-z]+\b/g)) {
      const replacement = typos[match[0].toLowerCase()];
      if (replacement && !isAddressToken(match.index)) add({ code: 'POSSIBLE_MISSPELLING', category: 'spelling', severity: 'review',
        message: 'This word matches a limited list of common spelling errors. Confirm the intended word; names and specialist terminology may differ.',
        evidence: [quote(match.index, match.index + match[0].length)], suggestion: /^[A-Z]/.test(match[0]) ? replacement[0]!.toUpperCase() + replacement.slice(1) : replacement });
    }
    const sectionBullets = new Map<string, DiagnosticBullet[]>();
    for (const bullet of bullets) { const group = sectionBullets.get(bullet.sectionId) ?? []; group.push(bullet); sectionBullets.set(bullet.sectionId, group); }
    for (const group of sectionBullets.values()) {
      if (group.length < 3) continue;
      const punctuated = group.filter(bullet => /[.!?]["'’”)]?$/.test(bullet.text));
      if (punctuated.length === 0 || punctuated.length === group.length || punctuated.length === group.length / 2) continue;
      const punctuatedSet = new Set(punctuated);
      const minority = punctuated.length < group.length / 2 ? punctuated : group.filter(bullet => !punctuatedSet.has(bullet));
      if (minority.length / group.length > 1 / 3) continue;
      add({ code: 'BULLET_PUNCTUATION', category: 'bullet_punctuation', severity: 'suggestion',
        message: 'A minority of bullets in this section use a different terminal-punctuation style. Consistency is optional; fragments and full sentences can reasonably differ.', evidence: minority.map(bullet => bullet.source) });
    }
    const digits: Quote[] = [], spelled: Quote[] = [];
    for (const unit of units) for (const match of unit.text.matchAll(/\b(one|two|three|four|five|six|seven|eight|nine|[1-9])\s+([A-Za-z][A-Za-z-]*)\b/gi)) {
      const number = match[1]!, noun = match[2]!;
      if (/^(?:of|to|and|or|in|on|with|for|million|billion|thousand|percent|per|am|pm|jan\w*|feb\w*|mar\w*|apr\w*|may|jun\w*|jul\w*|aug\w*|sep\w*|oct\w*|nov\w*|dec\w*)$/i.test(noun)) continue;
      if (/\d/.test(number) && /[\d.$£€₹/#v]/i.test(unit.text[match.index - 1] ?? '')) continue;
      (/\d/.test(number) ? digits : spelled).push(localQuote(unit, match.index, match[0]));
    }
    if (digits.length && spelled.length) add({ code: 'SMALL_NUMBER_STYLE', category: 'number_style', severity: 'suggestion',
      message: 'Small counts use both digits and spelled-out numbers. This is a style review only; context, measurements and readability can justify different choices.', evidence: [spelled[0]!, digits[0]!] });
  }
  const lengthAssessment = status === 'unassessed' ? 'unassessed' : !expectedRange ? 'not_selected' : wordCount < expectedRange.min ? 'short' : wordCount > expectedRange.max ? 'long' : 'within_range';
  if (lengthAssessment === 'short' || lengthAssessment === 'long') add({ code: lengthAssessment === 'short' ? 'LENGTH_BELOW_ADVISORY_RANGE' : 'LENGTH_ABOVE_ADVISORY_RANGE', category: 'length', severity: 'suggestion',
    message: `${wordCount} word tokens fall ${lengthAssessment === 'short' ? 'below' : 'above'} the ${expectedRange!.min}–${expectedRange!.max} advisory range for the selected ${experienceLevel} experience band. Role expectations and useful evidence matter more than this range.`, evidence: [] });
  return {
    version: 'text-diagnostics-1.1.0', status, reason, experienceLevel,
    length: { wordCount, actualPages: document.kind === 'pdf' && document.origin === 'original' && Number.isInteger(document.stats.pages) && document.stats.pages! > 0 ? document.stats.pages! : null,
      estimatedPages: wordCount ? Math.ceil(wordCount / 500) : null, estimateBasis: 'Ceiling of word tokens / 500; rough text-volume estimate, not measured pagination.', expectedRange, assessment: lengthAssessment },
    sections: sections.slice(0, 100), sectionCount: sections.length, sectionsTruncated: sections.length > 100,
    bullets: bullets.slice(0, 500), bulletsTruncated: bullets.length > 500,
    bulletMetrics: { count: bullets.length, averageWords: bullets.length ? Math.round(bullets.reduce((sum, bullet) => sum + bullet.wordCount, 0) / bullets.length * 10) / 10 : null,
      longCount, actionCount, quantifiedCount, actionPercent: status === 'assessed' ? percent(actionCount, bullets.length) : null,
      quantifiedPercent: status === 'assessed' ? percent(quantifiedCount, bullets.length) : null },
    checks: categories.map(category => ({ category, status, findingCount: counts.get(category)! })), findings, findingsTruncated: findingTotal > findings.length, severityCounts,
    limitations: [
      'Finite English patterns are suggestions for human review, not a comprehensive grammar or spelling check. No grammar score is assigned.',
      'No finding proves that a sentence is wrong; no findings does not establish that the resume is error-free. Suggestions never change source text.',
      'Section boundaries, bullet wrapping, role dates and opening-verb tense are presentation heuristics. Check ambiguous layouts in the original file.',
      'Current responsibilities and completed accomplishments may correctly use different tenses within a current role. Project dates are not treated as employment dates.',
      'Word counts use Unicode word-like tokens. Numeric markers indicate specificity, not verified outcomes, ownership, adoption or revenue.',
      'Experience bands apply only when explicitly selected. Estimated pages do not describe actual typography or pagination; actual pages are reported only for an original PDF.',
      'Detailed findings are capped at 200, with at most four source excerpts of 240 characters each. Check counts include all detected findings.',
      'Bullet detail is capped at 500 and section detail at 100. Counts and aggregate metrics still cover the full extraction; truncation is explicitly flagged.',
    ],
  };
}
