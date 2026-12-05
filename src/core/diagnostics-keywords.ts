import type { Quote, ResumeDocument } from '../types.js';
import { evidenceClauses, evidenceStatements, type EvidenceClause } from './evidence-language.js';
import { asciiWordBoundaries, statements } from './text.js';
import { createPredicateParser, predicateRelevant } from './scoped-claim.js';

export type KeywordCategory = 'hard_skill' | 'soft_skill' | 'tool' | 'qualification';
export type KeywordImportance = 'required' | 'preferred' | 'unclassified';
export interface DiagnosticKeyword {
  id: string; term: string; category: KeywordCategory; aliases: string[];
  importance: KeywordImportance; horizon: 'entry' | 'future'; sources: Quote[];
  minimumYears?: number; scope?: string; requiresReview: boolean;
}
export interface KeywordExtraction {
  version: 'keywords-1.3.0'; reviewed: false; items: DiagnosticKeyword[];
  inferredTitle?: { text: string; source: Quote; reviewed: false };
  excluded: { source: Quote; reason: string }[];
  suggestions: { phrase: string; sources: Quote[]; scored: false }[];
  limitations: string[];
}
export interface KeywordScanItem {
  keyword: DiagnosticKeyword; status: 'matched' | 'missing' | 'negated' | 'needs_review';
  evidence: Quote[]; message: string; scored: boolean; weight: number;
}
export interface KeywordScan {
  version: 'keywords-1.3.0'; status: 'assessed' | 'unassessed'; reason: string | null;
  asOf: string; extraction: KeywordExtraction; items: KeywordScanItem[];
  coverage: { label: string; matchedWeight: number; totalWeight: number; percent: number | null; qualificationItemsExcluded: number };
  title: { target: string | null; source: 'unreviewed_first_line' | 'unavailable'; status: 'mentioned' | 'not_found' | 'unassessed'; evidence: Quote[] };
  limitations: string[];
}

interface Lexeme { term: string; category: KeywordCategory; aliases: string[] }
const lexeme = (category: KeywordCategory, term: string, ...aliases: string[]): Lexeme => ({ category, term, aliases: [term, ...aliases] });
// This independently maintained finite vocabulary deliberately avoids equating related but different skills.
const LEXICON: Lexeme[] = [
  ...[
    ['SQL', 'Structured Query Language'], ['Python'], ['Java'], ['JavaScript', 'Javascript'], ['TypeScript'], ['Rust'], ['Go', 'Golang'], ['C++'], ['C#'],
    ['HTML', 'HTML5'], ['CSS', 'CSS3'], ['React', 'React.js', 'ReactJS'], ['Node.js', 'NodeJS'], ['Angular'], ['Vue', 'Vue.js'], ['Next.js'], ['Django'], ['Flask'], ['FastAPI'],
    ['AWS', 'Amazon Web Services'], ['Azure', 'Microsoft Azure'], ['GCP', 'Google Cloud Platform'], ['Docker'], ['Kubernetes', 'K8s'], ['Terraform'], ['Git'], ['GitHub'], ['GitLab'],
    ['Excel', 'Microsoft Excel'], ['Google Sheets'], ['Power BI', 'PowerBI'], ['Tableau'], ['Looker'], ['Snowflake'], ['Databricks'], ['BigQuery'], ['PostgreSQL', 'Postgres'], ['MySQL'], ['MongoDB'], ['Redis'],
    ['Salesforce'], ['HubSpot'], ['Zendesk'], ['Freshdesk'], ['ServiceNow'], ['Jira'], ['Confluence'], ['Notion'], ['Figma'], ['Miro'], ['Workday'], ['SAP'], ['Oracle'], ['Tally', 'TallyPrime'],
    ['TensorFlow'], ['PyTorch'], ['scikit-learn'], ['pandas'], ['NumPy'], ['LangChain'], ['LlamaIndex'], ['OpenAI API'], ['ChatGPT'], ['Copilot'], ['n8n'], ['Zapier'], ['Make.com'], ['Postman'], ['REST API', 'REST APIs'], ['GraphQL'], ['Selenium'], ['Playwright'], ['Cypress'],
  ].map(([term, ...aliases]) => lexeme('tool', term!, ...aliases)),
  ...[
    ['AI', 'artificial intelligence'], ['Generative AI', 'GenAI', 'Gen AI'], ['Machine learning', 'ML'], ['Deep learning'], ['Natural language processing', 'NLP'], ['Computer vision'],
    ['Large language models', 'large language model', 'LLMs', 'LLM'], ['Retrieval augmented generation', 'retrieval-augmented generation', 'RAG'], ['Prompt engineering'], ['AI agents', 'agentic AI'],
    ['Data analysis', 'data analytics'], ['Data visualization', 'data visualisation'], ['Statistical analysis'], ['A/B testing', 'A-B testing', 'split testing'], ['Experimentation'], ['ETL'], ['Data engineering'],
    ['Product management'], ['Product strategy'], ['Product discovery'], ['Roadmapping', 'product roadmap', 'product roadmaps'], ['User research'], ['Customer research'], ['Market research'], ['Competitive analysis'], ['Business analysis'],
    ['Requirements gathering', 'requirements elicitation'], ['User stories'], ['Acceptance criteria'], ['Agile'], ['Scrum'], ['Kanban'], ['SDLC', 'software development life cycle'], ['Quality assurance', 'QA'], ['Software testing'],
    ['Project management'], ['Program management', 'programme management'], ['Change management'], ['Risk management'], ['Process improvement'], ['Workflow automation'], ['Customer service'], ['Customer support'], ['Customer success'], ['Account management'],
    ['Financial modeling', 'financial modelling'], ['Financial analysis'], ['Reconciliation'], ['Budgeting'], ['Forecasting'], ['Revenue operations'], ['Sales operations'], ['Lead generation'], ['SEO', 'search engine optimization', 'search engine optimisation'],
    ['Cybersecurity', 'cyber security'], ['Information security'], ['Data privacy'], ['GDPR'], ['DPDP'], ['SOC 2', 'SOC2'], ['ISO 27001'], ['Accessibility'], ['WCAG'], ['CI/CD', 'continuous integration'],
  ].map(([term, ...aliases]) => lexeme('hard_skill', term!, ...aliases)),
  ...[
    ['Stakeholder management'], ['Communication', 'communication skills'], ['Collaboration'], ['Teamwork'], ['Leadership'], ['Problem solving', 'problem-solving'], ['Critical thinking'], ['Analytical thinking'],
    ['Time management'], ['Attention to detail'], ['Adaptability'], ['Negotiation'], ['Conflict resolution'], ['Presentation skills'], ['Facilitation'], ['Mentoring'], ['Coaching'], ['Empathy'],
  ].map(([term, ...aliases]) => lexeme('soft_skill', term!, ...aliases)),
  lexeme('qualification', "Bachelor's degree", 'bachelor’s degree', 'bachelors degree', 'bachelor degree', 'Bachelor of Arts', 'Bachelor of Science', 'Bachelor of Engineering', 'Bachelor of Technology', 'B.A.', 'B.S.', 'B.Sc.', 'B.Sc', 'BSc', 'B.Tech.', 'B.Tech', 'BTech', 'B.E.', 'B.Eng.', 'B.Eng', 'BEng'),
  lexeme('qualification', "Master's degree", 'master’s degree', 'masters degree', 'master degree', 'Master of Arts', 'Master of Science', 'Master of Fine Arts', 'Master of Business Administration', 'MBA', 'MFA', 'M.A.', 'M.S.', 'M.Sc.', 'M.Sc', 'MSc', 'M.Tech.', 'M.Tech', 'MTech', 'M.Eng.', 'M.Eng', 'MEng'),
  lexeme('qualification', 'Doctorate', 'doctoral degree', 'PhD', 'Ph.D.', 'Doctor of Philosophy'),
  lexeme('qualification', 'PMP', 'Project Management Professional'),
  lexeme('qualification', 'CPA', 'Certified Public Accountant'),
  lexeme('qualification', 'CFA', 'Chartered Financial Analyst'),
  lexeme('qualification', 'CISSP', 'Certified Information Systems Security Professional'),
  lexeme('qualification', 'Certified Scrum Master', 'Certified ScrumMaster', 'CSM'),
];
const MAX_JD = 50_000;
const MAX_RESUME = 200_000;
const LIMITS = [
  'An independently maintained finite vocabulary may miss unusual tools, qualifications, languages or synonyms. Review the job description and the extracted terms.',
  'Literal term coverage is not an ATS score, hiring probability or evidence of competence. Required entry terms receive weight 2; other entry terms receive weight 1. Future learning and qualifications are excluded.',
  'Alternative skills and example lists need human review. This diagnostic does not decide whether one option satisfies a grouped requirement.',
];
function bounded(text: string, max: number, name: string): void {
  if (typeof text !== 'string' || text.length > max) throw new Error(`${name} must be text no longer than ${max.toLocaleString('en-US')} characters.`);
}
function quote(text: string, start: number, end: number): Quote { return { start, end, text: text.slice(start, end) }; }
function excerpt(text: string, source: Quote, anchor: number): Quote {
  if (source.end - source.start <= 600) return source;
  const start = Math.min(Math.max(source.start, anchor - 240), source.end - 600);
  return quote(text, start, Math.min(source.end, start + 600));
}
function lines(text: string): Quote[] {
  const result: Quote[] = [];
  for (const match of text.matchAll(/[^\r\n]+/g)) {
    const value = match[0]; const leading = value.length - value.trimStart().length;
    const start = match.index! + leading; const end = match.index! + value.trimEnd().length;
    if (end > start) result.push(quote(text, start, end));
  }
  return result;
}
function clauses(line: Quote, text: string): Quote[] {
  const result: Quote[] = []; let start = line.start;
  for (const match of line.text.matchAll(/[.;]\s+(?=[A-Z])/g)) {
    const end = line.start + match.index! + 1;
    result.push(quote(text, start, end)); start = line.start + match.index! + match[0].length;
  }
  if (start < line.end) result.push(quote(text, start, line.end));
  return result;
}
function escaped(value: string): string { return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
const PATTERNS = new Map<string, RegExp>();
const publicAliases = new Set(LEXICON.flatMap(item => item.aliases));
function occurrences(text: string, aliases: string[], ascii = asciiWordBoundaries(text)): Quote[] {
  const matches: Quote[] = [];
  for (const alias of [...new Set(aliases)].sort((a, b) => b.length - a.length)) {
    const simple = ascii && /^[\x00-\x7f]*$/.test(alias);
    const key = `${simple ? 'ascii' : 'unicode'}:${alias}`;
    const boundary = simple ? 'A-Za-z0-9_' : '\\p{L}\\p{N}_';
    const pattern = PATTERNS.get(key) ?? new RegExp(`(?<![${boundary}])${escaped(alias).replace(/ /g, '[ \\t]+')}(?![${boundary}])`, simple ? 'gi' : 'giu');
    // Only finite public vocabulary survives a call; private title/term patterns do not.
    if (publicAliases.has(alias)) PATTERNS.set(key, pattern);
    for (const match of text.matchAll(pattern)) {
      // A sentence's ordinary "go" is not reliable evidence of the Go language.
      if (alias === 'Go') {
        const nearbyStart = Math.max(text.lastIndexOf('\n', match.index! - 1) + 1, text.lastIndexOf('\r', match.index! - 1) + 1, match.index! - 40);
        const nextBreak = text.slice(match.index!).search(/[\r\n]/);
        const nearby = text.slice(nearbyStart, Math.min(match.index! + 60, nextBreak < 0 ? text.length : match.index! + nextBreak));
        if (!/\b(?:golang|programming|language|backend|developer)\b|[,|/]/i.test(nearby) && text.trim() !== 'Go') continue;
      }
      if (alias === 'Excel' && /^excel\s+(?:in|at|with|by)\b/.test(text.slice(match.index!))) continue;
      const start = match.index!; const end = start + match[0].length;
      if (!matches.some(existing => start < existing.end && end > existing.start)) matches.push(quote(text, start, end));
      if (matches.length >= 100) break;
    }
  }
  return matches.sort((a, b) => a.start - b.start).slice(0, 100);
}
const FUTURE = /\b(?:will learn|you(?:'ll| will) (?:learn|be trained)|after joining|training (?:is )?provided|opportunity to learn|ramp.up|within (?:your |the )?first year|develop proficiency)\b/i;
const WAIVED = /\b(?:not required|not essential|no (?:prior )?(?:experience|knowledge|proficiency) (?:is )?(?:required|necessary))\b/i;
function importanceFor(value: string, fallback: KeywordImportance): KeywordImportance {
  if (/\b(?:preferred|desirable|nice[- ]to[- ]have|a plus|optional|ideally)\b/i.test(value)) return 'preferred';
  if (/\b(?:required|must|minimum|essential|mandatory)\b/i.test(value)) return 'required';
  return fallback;
}
function header(value: string): 'required' | 'preferred' | 'role' | 'excluded' | 'terminal' | 'future' | null {
  const clean = value.replace(/^[#*\-•\s]+|[:\s]+$/g, '').toLowerCase();
  if (/^(?:similar jobs|other jobs|jobs you may like|recommended jobs|more jobs|people also viewed|people also searched for|explore more jobs)\b/.test(clean)) return 'terminal';
  if (/^(?:about us|about (?:the )?company|our purpose|our values|our culture|benefits|perks|equal opportunity|equal employment|privacy policy|cookie policy|why join us|what we offer|our commitment)\b/.test(clean)) return 'excluded';
  if (/^(?:training provided|learning (?:opportunities|path)|course ramp(?:\s*&\s*subject areas)?(?:\s*\(within first year\))?|ramp.up|after joining)$/.test(clean)) return 'future';
  if (/^(?:(?:minimum|basic|required|essential|mandatory) (?:qualifications|requirements|skills)|required|requirements|qualifications|what you (?:need|bring)|who you are)$/.test(clean)) return 'required';
  if (/^(?:(?:preferred|desired|additional) (?:qualifications|requirements|skills)|preferred|nice[- ]to[- ]have)$/.test(clean)) return 'preferred';
  if (/^(?:responsibilities|your responsibilities|what you(?:'ll| will) do|the role|about the role|job description|the team|position overview)$/.test(clean)) return 'role';
  return null;
}
function boilerplate(value: string): boolean {
  return /^(?:sign in|join now|save job|apply(?: now| on company website)?|share|show more|show less|report this job|get notified|set alert|[\d,]+ applicants?|promoted by|actively reviewing applicants|use ai to|see how you compare)\b/i.test(value.replace(/^[•\-*\s]+/, '')) || /\b(?:visa sponsorship|authorized to work|authorised to work|work authori[sz]ation|background check|equal opportunity employer)\b/i.test(value);
}
function suggestionsFrom(accepted: Quote[], known: DiagnosticKeyword[]): KeywordExtraction['suggestions'] {
  const seen = new Map<string, Quote[]>();
  const stop = new Set('and the for with from that this your you our are will have has must into their they who what about work team years year experience skills ability required preferred excellent strong degree bachelor master'.split(' '));
  for (const line of accepted) {
    const words = [...line.text.matchAll(/[A-Za-z][A-Za-z-]{2,}/g)];
    for (let index = 0; index < words.length - 1; index++) {
      const first = words[index]!; const second = words[index + 1]!;
      if (stop.has(first[0].toLowerCase()) || stop.has(second[0].toLowerCase())) continue;
      const start = first.index!; const end = second.index! + second[0].length;
      if (!/^\s+$/.test(line.text.slice(first.index! + first[0].length, second.index!))) continue;
      const phrase = line.text.slice(start, end); const key = phrase.toLowerCase();
      if (known.some(item => item.aliases.some(alias => alias.toLowerCase().includes(key)))) continue;
      const sources = seen.get(key) ?? [];
      sources.push({ start: line.start + start, end: line.start + end, text: phrase }); seen.set(key, sources);
    }
  }
  return [...seen.entries()].filter(([, sources]) => sources.length > 1).sort((a, b) => b[1].length - a[1].length).slice(0, 20).map(([, sources]) => ({ phrase: sources[0]!.text, sources: sources.slice(0, 10), scored: false }));
}

export function extractKeywords(jdText: string): KeywordExtraction {
  bounded(jdText, MAX_JD, 'Job description');
  const result: KeywordExtraction = { version: 'keywords-1.3.0', reviewed: false, items: [], excluded: [], suggestions: [], limitations: [...LIMITS] };
  let importance: KeywordImportance = 'unclassified'; let horizon: 'entry' | 'future' = 'entry'; let excluded = false; let terminal = false;
  const accepted: Quote[] = []; const map = new Map<string, DiagnosticKeyword>();
  const jdLines = lines(jdText);
  const activeLexicon = LEXICON.filter(entry => occurrences(jdText, entry.aliases).length > 0);
  const first = jdLines.find(line => !header(line.text) && !boilerplate(line.text));
  if (first && first.text.length < 160 && !/[.!?:]$/.test(first.text) && /\b(?:analyst|manager|engineer|specialist|director|developer|designer|consultant|coordinator|lead|associate|officer|representative)\b/i.test(first.text)) {
    result.inferredTitle = { text: first.text, source: first, reviewed: false };
  }
  function add(entry: Lexeme, source: Quote, context: { importance: KeywordImportance; horizon: 'entry' | 'future' }, extra: Partial<DiagnosticKeyword> = {}): void {
    const key = `${entry.term.toLowerCase()}|${extra.minimumYears ?? ''}|${extra.scope ?? ''}`;
    const existing = map.get(key);
    const requiresReview = /\b(?:or|e\.g|such as|for example|equivalent)\b/i.test(source.text) || entry.category === 'qualification';
    if (existing) {
      if (!existing.sources.some(item => item.start === source.start && item.end === source.end)) existing.sources.push(source);
      if (context.horizon === 'entry') existing.horizon = 'entry';
      if (context.importance === 'required' || (context.importance === 'preferred' && existing.importance === 'unclassified')) existing.importance = context.importance;
      existing.requiresReview ||= requiresReview;
    } else {
      const item: DiagnosticKeyword = { id: `keyword-${map.size + 1}`, ...entry, ...context, sources: [source], requiresReview, ...extra };
      map.set(key, item); result.items.push(item);
    }
  }
  for (const line of jdLines) {
    const heading = header(line.text);
    if (terminal) { result.excluded.push({ source: line, reason: 'Page section for other jobs or navigation.' }); continue; }
    if (heading) {
      if (heading === 'terminal') terminal = true;
      else if (heading === 'excluded') excluded = true;
      else { excluded = false; horizon = heading === 'future' ? 'future' : 'entry'; importance = heading === 'required' || heading === 'preferred' ? heading : 'unclassified'; }
      result.excluded.push({ source: line, reason: heading === 'excluded' || heading === 'terminal' ? 'Non-requirement section heading.' : 'Heading supplies context, not a keyword.' });
      continue;
    }
    if (excluded || boilerplate(line.text)) { result.excluded.push({ source: line, reason: excluded ? 'Company, culture or benefits section.' : 'Navigation, administrative or eligibility language, not a skill keyword.' }); continue; }
    for (const clause of clauses(line, jdText)) {
      if (WAIVED.test(clause.text)) { result.excluded.push({ source: clause, reason: 'Explicitly waived requirement; excluded from keyword coverage.' }); continue; }
      accepted.push(clause);
      const context = { importance: importanceFor(clause.text, importance), horizon: FUTURE.test(clause.text) ? 'future' as const : horizon };
      const normalizedClause = clause.text.toLowerCase().replace(/[ \t]+/g, ' ');
      for (const entry of activeLexicon) {
        if (!entry.aliases.some(alias => normalizedClause.includes(alias.toLowerCase()))) continue;
        const matches = occurrences(clause.text, entry.aliases);
        if (matches.length) add(entry, excerpt(jdText, clause, clause.start + matches[0]!.start), context, { requiresReview: /\b(?:or|e\.g|such as|for example|equivalent)\b/i.test(clause.text) || entry.category === 'qualification' });
      }
      for (const match of clause.text.matchAll(/\b(\d{1,2})(?:\s*[-–]\s*\d{1,2})?\s*\+?\s*(?:years?|yrs?)(?:[’']s)?\b/gi)) {
        const minimumYears = Number(match[1]);
        const following = clause.text.slice(match.index! + match[0].length).replace(/^\s*(?:of\s+)?(?:experience\s+)?(?:in\s+|with\s+)?/i, '').trim().replace(/[.;]$/, '');
        const scope = following.slice(0, 300) || 'Unspecified experience scope';
        add(lexeme('qualification', `${minimumYears}+ years: ${scope}`, match[0]), excerpt(jdText, clause, clause.start + match.index!), context, { minimumYears, scope, requiresReview: true });
      }
    }
  }
  result.suggestions = suggestionsFrom(accepted, result.items);
  return result;
}

function localContext(text: string, match: Quote): Quote {
  const lineStart = Math.max(text.lastIndexOf('\n', match.start - 1), text.lastIndexOf('\r', match.start - 1)) + 1;
  let lineEnd = text.indexOf('\n', match.end); if (lineEnd < 0) lineEnd = text.length;
  // Prefer the containing clause to avoid applying one skill's negation to another sentence.
  const line = quote(text, lineStart, lineEnd);
  const containing = clauses(line, text).find(clause => clause.start <= match.start && clause.end >= match.end) ?? line;
  return excerpt(text, containing, match.start);
}
function mentionState(text: string, match: Quote, context = localContext(text, match), unit?: EvidenceClause, request = ''): 'ordinary' | 'negated' | 'future' {
  if (unit && predicateRelevant(unit.unit.predicate.kind, request) && (unit.denial === 'negative' || unit.administrativeDenial)) return 'negated';
  if (unit?.future) return 'future';
  if (unit?.denial === 'negative' && !['administration', 'teaching'].includes(unit.unit.predicate.kind)) return 'negated';
  if (unit && ['administration', 'teaching'].includes(unit.unit.predicate.kind)) return 'ordinary';
  const before = text.slice(context.start, match.start).slice(-100);
  const after = text.slice(match.end, context.end).slice(0, 80);
  if (/(?:\bno\b|\bwithout\b|\black(?:s|ing)?\b|\bnot\b(?!\s+only))[^.!?;]{0,65}$/i.test(before) || /^\s*(?:experience|knowledge|skills?|proficiency)?\s*(?:is\s+)?(?:not\s+(?:held|completed|acquired)|:?[ \t]*none\b)/i.test(after)) return 'negated';
  if (/\b(?:planning to|plan to|hope to|want to|aspir(?:e|ing)|target(?:ing)?|seeking|intend to|expected|pursuing|in progress|will learn|learning|studying)\b/i.test(before) && !/\bmachine learning\b/i.test(before)) return 'future';
  if (/\b(?:expected|in progress|pursuing|planned|audition|callback|application|applicant)\b/i.test(context.text)) return 'future';
  return 'ordinary';
}
function inEducation(text: string, match: Quote): boolean {
  let section = false;
  for (const line of lines(text)) {
    if (line.start > match.start) break;
    if (/^(?:education|academic (?:background|qualifications)|qualifications|certifications?|education\s*(?:&|and)\s*certifications?)(?:\s*[:|–-].*)?$/i.test(line.text)) section = true;
    else if ((/^[A-Z][A-Z &/()-]{3,}\s*:?$/.test(line.text) || /^(?:experience|work experience|professional experience|projects|skills|awards|interests|summary|profile)\s*:?$/i.test(line.text)) && !/education|certification|academic/i.test(line.text)) section = false;
  }
  return section;
}
export function scanKeywords(document: ResumeDocument, jdText: string, asOf: string, parsedUnits?: EvidenceClause[], suppliedExtraction?: KeywordExtraction): KeywordScan {
  bounded(document.text, MAX_RESUME, 'Resume');
  const extraction = suppliedExtraction ?? extractKeywords(jdText);
  const parse = createPredicateParser();
  const units = parsedUnits ?? evidenceStatements(document, statements(document), parse).flatMap(statement => evidenceClauses(statement, parse));
  const ascii = asciiWordBoundaries(document.text);
  const contexts = new Map<number, Quote>();
  const locate = (match: Quote) => {
    let result = contexts.get(match.start);
    if (!result) { result = localContext(document.text, match); contexts.set(match.start, result); }
    return result;
  };
  const unassessed = document.readiness === 'blocked' || !document.text.trim();
  const items: KeywordScanItem[] = extraction.items.map(keyword => {
    if (unassessed) return { keyword, status: 'needs_review', evidence: [], scored: false, weight: 0,
      message: 'Resume extraction is blocked or empty. Keyword presence and qualification evidence are unassessed; supply readable text before comparing.' };
    const scored = keyword.horizon === 'entry' && keyword.category !== 'qualification';
    const weight = scored ? keyword.importance === 'required' ? 2 : 1 : 0;
    const matches = occurrences(document.text, keyword.aliases, ascii);
    const evidence = matches.slice(0, 12).map(locate).filter((match, index, list) => list.findIndex(other => other.start === match.start && other.end === match.end) === index);
    if (keyword.minimumYears !== undefined) {
      return { keyword, status: 'needs_review', evidence, scored, weight, message: `${keyword.minimumYears}+ years is an explicit job-description threshold. Employment dates, overlapping jobs and relevance to "${keyword.scope}" require review; this diagnostic does not infer qualifying years.` };
    }
    const request = keyword.sources.map(source => source.text).join(' ');
    const states = matches.map(match => mentionState(document.text, match, locate(match), keyword.category === 'qualification' ? undefined : units.find(unit => unit.quote.start <= match.start && unit.quote.end >= match.end), request));
    const ordinary = matches.filter((match, index) => states[index] === 'ordinary');
    const negated = matches.filter((match, index) => states[index] === 'negated');
    let status: KeywordScanItem['status']; let message: string;
    if (keyword.category === 'qualification') {
      const asOfYear = /^\d{4}-\d{2}-\d{2}$/.test(asOf) ? Number(asOf.slice(0, 4)) : null;
      const credential = ordinary.some(match => {
        const context = locate(match).text;
        const futureDated = asOfYear !== null && [...context.matchAll(/\b((?:19|20)\d{2})\b/g)].some(year => Number(year[1]) > asOfYear);
        return inEducation(document.text, match) && !futureDated && !/\b(?:present|currently|candidate)\b/i.test(context);
      });
      status = credential ? 'matched' : matches.length ? 'needs_review' : 'missing';
      message = credential ? 'A matching credential is stated in the education or certification section. Award, completion, equivalence and subject requirements still need verification.' : matches.length ? 'Credential wording appears outside clear completed education/certification evidence, or appears as future study, an audition or a callback. Human verification is needed.' : 'No literal matching credential was found. Equivalent qualifications and alternative paths need human review.';
    } else if (ordinary.length && negated.length) {
      status = 'needs_review'; message = 'Both ordinary and negated mentions occur; review the conflicting contexts.';
    } else if (ordinary.length) {
      status = 'matched'; message = 'The term or a conservative alias is mentioned. This establishes literal coverage only, not demonstrated proficiency or eligibility.';
    } else if (negated.length) {
      status = 'negated'; message = 'The matching wording appears in a negated context and earns no literal coverage credit.';
    } else if (matches.length) {
      status = 'needs_review'; message = 'The term appears only in future, learning, application or target wording and earns no literal coverage credit.';
    } else { status = 'missing'; message = 'No term or listed alias was found. Review equivalent wording before adding anything to the resume.'; }
    if (keyword.horizon === 'future') message += ' The JD places this term in future learning; it is excluded from entry-term coverage.';
    return { keyword, status, evidence, message, scored, weight };
  });
  const totalWeight = items.reduce((sum, item) => sum + item.weight, 0);
  const matchedWeight = items.reduce((sum, item) => sum + (item.status === 'matched' ? item.weight : 0), 0);
  const target = extraction.inferredTitle?.text ?? null;
  const titleEvidence = target && !unassessed ? occurrences(document.text, [target]).slice(0, 4) : [];
  return { version: 'keywords-1.3.0', status: unassessed ? 'unassessed' : 'assessed', reason: unassessed ? 'Resume extraction is blocked or empty. Missing skills and a coverage score cannot be inferred.' : null, asOf, extraction, items,
    coverage: { label: 'Unreviewed literal JD term coverage', matchedWeight, totalWeight, percent: totalWeight ? Math.round(100 * matchedWeight / totalWeight) : null, qualificationItemsExcluded: items.filter(item => item.keyword.category === 'qualification').length },
    title: { target, source: target ? 'unreviewed_first_line' : 'unavailable', status: !unassessed && target ? titleEvidence.length ? 'mentioned' : 'not_found' : 'unassessed', evidence: titleEvidence },
    limitations: [...LIMITS, 'Degree wording is only treated as a stated credential in an education or certification section. Auditions, callbacks, target schools and ongoing study do not prove an earned degree.', 'Experience thresholds are extracted from the JD but are not satisfied by summing unreviewed dates or accepting a self-reported duration. Employment scope and overlap require human review.'],
  };
}

/** Privacy-safe default MCP response: no source text, term labels or dynamic messages. */
export function summarizeKeywordScan(scan: KeywordScan) {
  return {
    version: scan.version,
    status: scan.status === 'unassessed' ? 'unassessed' as const : 'unreviewed' as const,
    counts: {
      total: scan.items.length,
      matched: scan.items.filter(item => item.status === 'matched').length,
      missing: scan.items.filter(item => item.status === 'missing').length,
      negated: scan.items.filter(item => item.status === 'negated').length,
      needsReview: scan.items.filter(item => item.status === 'needs_review').length,
      future: scan.items.filter(item => item.keyword.horizon === 'future').length,
      qualification: scan.items.filter(item => item.keyword.category === 'qualification').length,
      excluded: scan.extraction.excluded.length,
    },
    coverage: { matchedWeight: scan.coverage.matchedWeight, totalWeight: scan.coverage.totalWeight, percent: scan.coverage.percent, qualificationItemsExcluded: scan.coverage.qualificationItemsExcluded },
    titleStatus: scan.title.status,
    limitations: [...LIMITS],
  };
}
