import type { Requirement, RequirementModel } from '../types.js';
import { aliases, createTermMatcher, digest, normalize, sourceQuote } from './text.js';

const preferred = /\b(?:preferred|nice[- ]to[- ]have|desirable|bonus|a plus|advantage)\b/i;
const required = /\b(?:required|must|minimum|essential|mandatory|need to have|qualifications)\b/i;
const future = /\b(?:course ramp|you will learn|(?:within|during|in|over)\s+(?:(?:your|the)\s+)?(?:first[- ]year|year one)|(?:first[- ]year|year one)\s+(?:learning|training|ramp|curriculum|topics)|(?:learn(?:ing)?|training)\b[^.\n]*\bafter (?:joining|hire|being hired)|after (?:joining|hire|being hired)\b[^.\n]*\b(?:learn(?:ing)?|training))\b/i;
const specialist = /\b(?:lending|kyc|aml|lap|rag|evaluation pipelines?|production|shipped|agent frameworks?)\b/i;

export function prepareRequirements(text: string): RequirementModel {
  if (typeof text !== 'string' || text.length > 50_000) throw new Error('JD text must contain at most 50,000 characters.');
  const requirements: Requirement[] = [];
  const excluded: RequirementModel['excluded'] = [];
  const matchesTerm = createTermMatcher();
  let importance: Requirement['importance'] = 'unclassified';
  let horizon: Requirement['horizon'] = 'entry';
  for (const match of text.matchAll(/[^\r\n]+/g)) {
    const raw = match[0];
    const leading = raw.match(/^\s*(?:[-•*]\s*)?/)![0].length;
    const content = raw.slice(leading).trimEnd();
    if (!content) continue;
    const source = sourceQuote(text, match.index! + leading, match.index! + leading + content.length);
    const heading = /^(?:required(?: qualifications| skills| experience)?|minimum qualifications|qualifications|requirements|preferred(?: qualifications| skills| experience)?|nice[- ]to[- ]have|benefits|responsibilities|about (?:us|the role)|course ramp.*|subject areas.*)\s*:?$/i.test(content);
    if (heading) {
      importance = preferred.test(content) ? 'preferred' : required.test(content) && !future.test(content) ? 'required' : 'unclassified';
      horizon = future.test(content) ? 'future' : 'entry';
      excluded.push({ source, reason: 'Section heading retained as context for the proposed clauses.' });
      continue;
    }
    const clauseImportance = preferred.test(content) ? 'preferred' : required.test(content) ? 'required' : importance;
    const clauseHorizon = future.test(content) ? 'future' : horizon;
    // Examples are kept in the source but never silently converted into exact-brand gates.
    const predicate = content.replace(/\([^)]*\b(?:e\.g\.|such as|for example|including examples)[^)]*\)/gi, '').split(/\b(?:e\.g\.|such as|for example)\s*[:,]?/i)[0]!;
    let terms = Object.keys(aliases).filter(term => matchesTerm(predicate, term));
    const normalized = normalize(predicate);
    // Prefer the requested category to the example language or an overlapping alias name.
    if (terms.includes('programming') && !/\bprogramming\b/i.test(predicate)) terms = terms.filter(t => t !== 'programming');
    if (terms.includes('customer relationship management')) terms = terms.filter(t => t !== 'crm');
    if (terms.includes('artificial intelligence')) terms = terms.filter(t => t !== 'ai');
    if (terms.includes('crm analytics')) terms = terms.filter(t => !['crm', 'customer relationship management'].includes(t));
    const uniqueTerms = [...new Set(terms.map(term => aliases[term]?.[0] ?? term))];
    // A known term must not swallow an unfamiliar conjunct (Python AND Rust).
    // Keep the literal remainder reviewable instead of inventing an equivalence.
    const unfamiliar: string[] = [];
    if (uniqueTerms.length && /\b(?:and|or)\b/i.test(predicate)) {
      for (const part of predicate.split(/\b(?:and|or)\b/i)) {
        if (uniqueTerms.some(term => matchesTerm(part, term))) continue;
        const literal = normalize(part).replace(/^(?:(?:required|preferred|must|have|using|with|in|experience|working|knowledge|of|proficiency)\s+)+/i, '').replace(/[.,:;]+$/, '').trim();
        if (literal) unfamiliar.push(literal);
      }
      uniqueTerms.push(...unfamiliar);
    }
    const duration = predicate.match(/(\d+(?:\.\d+)?)(?:\s*[-–]\s*\d+(?:\.\d+)?)?\s*\+?\s*(years?|months?)\b/i);
    const minYears = duration ? Number(duration[1]) / (/month/i.test(duration[2]!) ? 12 : 1) : undefined;
    const kind: Requirement['kind'] = /\b(?:certifi(?:cation|ed)|degree|licen[cs]e)\b/i.test(predicate) ? 'credential'
      : /\b(?:available|availability|relocat|work authorization|visa|time zone|timezone|apac)\b/i.test(predicate) ? 'availability'
      : /\b(?:production|shipped|deploy|launch)\b/i.test(predicate) ? 'delivery'
      : /\b(?:lending|kyc|aml|lap)\b/i.test(predicate) ? 'domain'
      : minYears !== undefined || /\b(?:experience|management|manager)\b/i.test(predicate) ? 'experience'
      : uniqueTerms.length ? 'skill' : 'general';
    const ambiguousGrouping = /\//.test(predicate) || (/\band\b/i.test(predicate) && /\bor\b/i.test(predicate)) || uniqueTerms.length > 1 && !/\b(?:and|or)\b/i.test(predicate);
    const complex = specialist.test(predicate) || minYears !== undefined || ['credential', 'availability', 'delivery', 'domain'].includes(kind);
    const credentialTerm = predicate.replace(/\b(?:required|preferred|must have|mandatory|desirable|a plus|nice[- ]to[- ]have)\b/gi, '').replace(/\s+/g, ' ').trim().replace(/[.,:;]+$/, '');
    const proposedTerms = kind === 'credential' ? [credentialTerm || content] : uniqueTerms.length ? uniqueTerms : [normalized.replace(/\b(?:required|preferred|must|experience|in|with|and|the|a|an)\b/g, ' ').replace(/\s+/g, ' ').trim() || content];
    // Preserve unfamiliar long clauses for review without emitting invalid or truncated literals.
    const literalTooLong = proposedTerms.some(term => term.length > 150);
    const id = `req-${digest({ start: source.start, text: content }).slice(0, 16)}`;
    requirements.push({ id, text: content, source, importance: clauseImportance, horizon: clauseHorizon,
      critical: clauseImportance === 'required' && complex, kind,
      terms: literalTooLong ? [] : proposedTerms,
      operator: /\bor\b/i.test(predicate) && !/\band\b/i.test(predicate) ? 'any' : 'all',
      ...(minYears !== undefined ? { minYears } : {}),
      ...(/\b(?:production|shipped)\b/i.test(predicate) ? { scope: 'production' } : {}),
      requiresReview: literalTooLong || complex || ambiguousGrouping || unfamiliar.length > 0 || uniqueTerms.length === 0 || clauseImportance === 'unclassified' });
    if (requirements.length > 200) throw new Error('A requirement model may contain at most 200 requirements. Split or select the JD before review.');
  }
  const jdHash = digest(text);
  const modelHash = digest({ jdHash, requirements, excluded });
  return { id: `model-${modelHash.slice(0, 16)}`, hash: modelHash, jdText: text, jdHash, requirements, excluded, reviewed: false,
    warnings: [{ code: 'DRAFT_REQUIREMENTS', message: 'Proposed English literal requirements need source, importance, grouping, examples, and scope review.' },
      ...(requirements.some(r => r.importance === 'unclassified') ? [{ code: 'UNCLASSIFIED_JD', message: 'Unclassified clauses remain visible and do not enter confirmed entry denominators.' }] : [])] };
}
