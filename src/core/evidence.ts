import type { EvidenceStatus, Quote, Requirement, RequirementResult, ReviewDecision } from '../types.js';
import { createTermMatcher, hasAction, matchesTerm, normalize, uniqueQuotes, type Statement } from './text.js';
import { tenure } from './tenure.js';
import { affirmativeClause, evidenceAction, evidenceClauses, type EvidenceClause } from './evidence-language.js';
import { attainedCredential, ownsActivity } from './claim-facts.js';
import { asksForAdministration } from './evidence-predicates.js';
import { parsePredicate, predicateRelevant, type PredicateParser } from './scoped-claim.js';

const complexKind = (requirement: Requirement): boolean => ['credential', 'availability', 'domain', 'delivery'].includes(requirement.kind);
const needsProduction = (requirement: Requirement): boolean => /\b(?:production|shipped|commercial|live customers|live users)\b/i.test(`${requirement.scope ?? ''} ${requirement.text}`);
const roleTitle = (text: string): boolean => /\b(?:product manager|product management)\b/i.test(text);
const priority: EvidenceStatus[] = ['conflicts', 'needs_review', 'partial', 'mentioned_only', 'adjacent', 'not_evidenced'];
export function combineStatuses(statuses: EvidenceStatus[], operator: Requirement['operator']): EvidenceStatus {
  if (!statuses.length) return 'needs_review';
  const supported = statuses.filter(s => s === 'supported').length;
  if (operator === 'any' && supported > 0 || operator === 'all' && supported === statuses.length) return 'supported';
  if (supported > 0) return 'partial';
  return priority.find(status => statuses.includes(status)) ?? 'not_evidenced';
}
function output(requirement: Requirement, status: EvidenceStatus, evidence: Quote[], explanation: string): RequirementResult {
  return { requirement, status, evidence: uniqueQuotes(evidence), explanation, origin: 'rule' };
}
function scopeSatisfied(requirement: Requirement, unit: EvidenceClause, match = matchesTerm): boolean {
  if (!requirement.scope) return true;
  if (needsProduction(requirement)) return unit.unit.stage === 'production';
  return match(unit.quote.text, requirement.scope);
}
export function createEvidenceContext(all: Statement[], jdText: string, parse: PredicateParser = parsePredicate) {
  const normalizedJd = normalize(jdText);
  const units = all.flatMap(statement => evidenceClauses(statement, parse));
  const excluded = new Set(all.filter(statement => statement.section === 'copied'
    // Shared skill names are mentions, not proof of copied experience. Only
    // suppress a matching activity claim; explicit copied sections stay excluded.
    || !!(jdText && (hasAction(statement.quote.text) || evidenceAction(statement.quote.text, false, parse)) && normalizedJd.includes(normalize(statement.quote.text)))).map(s => s.quote));
  const eligible = units.filter(s => !excluded.has(s.unit.containing));
  const activities = new Map<Statement, EvidenceClause[]>();
  const termUnits = new Map<string, EvidenceClause[]>();
  const match = createTermMatcher();
  return { units, eligible, normalizedJd, match,
    matching(term: string) {
      let result = termUnits.get(term);
      if (!result) { result = eligible.filter(s => match(s.quote.text, term)); termUnits.set(term, result); }
      return result;
    },
    activities(statement: Statement) {
      let result = activities.get(statement);
      if (!result) {
        result = qualified(statement).filter(s => affirmativeClause(s) && s.activity);
        activities.set(statement, result);
      }
      return result;
    },
  };
}
type EvidenceContext = ReturnType<typeof createEvidenceContext>;
function qualified(statement: Statement): EvidenceClause[] {
  return 'denial' in statement ? [statement as EvidenceClause] : evidenceClauses(statement);
}
function candidatesFor(requirement: Requirement, context: EvidenceContext): EvidenceClause[] {
  const terms = requirement.terms.filter(t => t.trim().length > 0);
  return [...new Set(terms.flatMap(term => context.matching(term)))];
}
function predicateApplies(requirement: Requirement, unit: EvidenceClause): boolean {
  return predicateRelevant(unit.unit.predicate.kind, requirement.text);
}
export function evidenceDenialApplies(requirement: Requirement, unit: EvidenceClause): boolean {
  if (unit.claim.actor === 'other') return false;
  if (!predicateApplies(requirement, unit)) return false;
  if (/\bno\b[^.;]{0,40}\bwork\s+between\s+(?:those|these|the)\s+(?:assignments|roles|periods)\b/i.test(unit.quote.text)) return false;
  if (/^The\s+intervening\s+(?:years|period|months)\b[^.;]{0,90}\binvolved\s+other\s+(?:systems|work|activities)\b/i.test(unit.quote.text)
    && /\b(?:with\s+)?no\b[^.;]{0,60}\bwork\b/i.test(unit.quote.text) && !unit.unit.predicate.action) return false;
  if (!needsProduction(requirement) && requirement.kind !== 'delivery' && /^(?:deploy\w*|launch\w*|releas\w*|ship\w*)$/i.test(unit.unit.predicate.verb)) return false;
  return unit.administrativeDenial ? asksForAdministration(requirement.text) : unit.denial === 'negative' && predicateApplies(requirement, unit);
}
function atom(requirement: Requirement, term: string, candidates: EvidenceClause[], context: EvidenceContext): RequirementResult {
  const { match } = context;
  const relevant = candidates.filter(s => match(s.quote.text, term));
  const quotes = relevant.map(s => s.quote);
  if (!relevant.length) return output(requirement, requirement.requiresReview ? 'needs_review' : 'not_evidenced', [], 'No qualifying literal evidence found for this term. Missing evidence is not proof of missing experience.');
  if (relevant.some(s => evidenceDenialApplies(requirement, s))) return output(requirement, 'conflicts', quotes, 'The supplied text explicitly limits or negates the required activity; positive statements cannot erase that conflict.');
  if (relevant.some(s => s.denial === 'ambiguous')) return output(requirement, 'needs_review', quotes, 'Negation scope is ambiguous and needs human review.');
  if (requirement.kind === 'credential') {
    if (relevant.some(s => s.claim.credential.state === 'denied' || s.claim.credential.state === 'invalid')) return output(requirement, 'conflicts', quotes, 'The source denies current credential attainment or states that the credential is no longer valid.');
    return output(requirement, 'needs_review', quotes, relevant.some(s => attainedCredential(s.claim))
      ? 'A candidate-owned attained or explicitly listed credential is stated; validity still requires explicit review.'
      : 'The credential is named, but candidate ownership and attained status are not both established. A plan, course, exam or another person\'s award cannot be reviewed as the candidate\'s qualification.');
  }
  if (relevant.some(s => s.claim.attribution === 'uncertain')) return output(requirement, 'needs_review', quotes, 'The source leaves personal contribution uncertain; explicit source clarification is required.');
  const owned = relevant.filter(s => ownsActivity(s.claim));
  if (!owned.length) return output(requirement, 'needs_review', quotes, 'Another person is credited; explicit source clarification is required.');
  const affirmative = owned.filter(s => !s.future && s.denial === 'none' && predicateApplies(requirement, s));
  if (!affirmative.length && !owned.some(s => s.future)) return output(requirement, requirement.kind === 'delivery' && owned.some(s => s.unit.predicate.kind === 'administration') ? 'needs_review' : 'mentioned_only', quotes, 'The term occurs in another predicate, without affirmative work on the requested activity.');
  if (!affirmative.length) return output(requirement, 'adjacent', quotes, 'Only learning, aspirational, planned, or target statements were found; they do not establish completed experience.');
  const active = affirmative.flatMap(context.activities).filter(s => match(s.quote.text, term));
  if (requirement.kind === 'availability') return output(requirement, 'needs_review', affirmative.map(s => s.quote), 'The literal statement is a candidate; availability must be reviewed explicitly.');
  if (needsProduction(requirement) && relevant.some(s => /\b(?:migration|deployment|implementation)\s+plan\b/i.test(s.unit.predicate.object))) return output(requirement, 'needs_review', quotes, 'A plan is documented; completed implementation and production delivery require separate evidence.');
  if (!active.length) return output(requirement, relevant.some(s => s.unit.predicate.kind === 'unknown') || needsProduction(requirement) && relevant.some(s => /\b(?:documentation\s+site|handbook|manual)\b[^.;]{0,60}\babout\b/i.test(s.quote.text)) ? 'needs_review' : 'mentioned_only', quotes, 'The term is mentioned without affirmative hands-on activity; a named artifact, list or job title needs performed-work evidence before support.');
  const scoped = active.filter(s => scopeSatisfied(requirement, s as EvidenceClause, match));
  if (!scoped.length) return output(requirement, 'partial', active.map(s => s.quote), 'Related activity is stated, but the required scope or production stage is not established. Prototype, pilot, and production stages remain distinct.');
  if (requirement.requiresReview || complexKind(requirement) || requirement.critical || requirement.scope) return output(requirement, 'needs_review', scoped.map(s => s.quote), 'Affirmative literal evidence is present, but specialist, critical, or scoped interpretation requires explicit human review.');
  return output(requirement, 'supported', scoped.map(s => s.quote), 'Affirmative activity matches the whole term or a finite approved alias (dictionary 1.0.0). This establishes what the text states, not independent truth.');
}
function citedAction(s: EvidenceClause): boolean {
  return s.activity && (evidenceAction(s.quote.text, true) || !!s.unit.performer && s.quote.start <= s.unit.performer.start && s.quote.end >= s.unit.performer.end);
}
function uncertainAvailability(text: string): boolean {
  return text.split(/[.;,]|\b(?:but|whereas|and)\b/i).some(part => {
    if (!/\b(?:unknown|unclear|uncertain|unconfirmed|unspecified)\b/i.test(part)) return false;
    return /\b(?:my|our)\s+(?:(?:confirmed|working|current)\s+){0,2}availability\b|^\s*availability\b|^\s*(?:it|that)\s+(?:is|remains)\b/i.test(part)
      || /^\s*(?:I|we)\b[^.;]{0,60}\bavailable\b/i.test(part) && !/\b(?:project|timeline|deadline|preference)\b/i.test(part);
  });
}
function datedCandidates(requirement: Requirement, candidates: Statement[], match = matchesTerm): Statement[] {
  return candidates.flatMap(qualified).filter(s => s.section !== 'skills' && affirmativeClause(s)
    && (citedAction(s) || roleTitle(s.quote.text))
    && predicateApplies(requirement, s) && scopeSatisfied(requirement, s, match)
    && (requirement.operator === 'all' ? requirement.terms.every(t => match(s.quote.text, t)) : requirement.terms.some(t => match(s.quote.text, t))));
}
export function evaluateRequirement(requirement: Requirement, statements: Statement[], jdText: string, asOf: string, decisions: Map<string, ReviewDecision>, context = createEvidenceContext(statements, jdText)): RequirementResult {
  let result: RequirementResult;
  if (requirement.children?.length) {
    const children = requirement.children.map(child => evaluateRequirement(child, statements, jdText, asOf, decisions, context));
    const status = combineStatuses(children.map(c => c.status), requirement.operator);
    const proof = requirement.operator === 'any' && status === 'supported' ? children.filter(c => c.status === 'supported') : children;
    result = { ...output(requirement, status, proof.flatMap(c => c.evidence), `${requirement.operator === 'all' ? 'All child requirements must be supported' : 'One supported alternative is sufficient'}; this group counts once.`), children };
    // Parent constraints cannot be silently bypassed by a fully supported child tree.
    if (status === 'supported' && (requirement.minYears !== undefined || requirement.scope || requirement.requiresReview || requirement.critical)) {
      result.status = 'needs_review'; result.explanation += ' The parent scope or duration also needs explicit review.';
    }
  } else {
    const candidates = candidatesFor(requirement, context);
    if (!requirement.terms.length) result = output(requirement, 'needs_review', [], 'No literal terms or child requirements are defined.');
    else if (requirement.minYears !== undefined) {
      if (candidates.some(s => evidenceDenialApplies(requirement, s))) result = output(requirement, 'conflicts', candidates.map(s => s.quote), 'A relevant statement explicitly negates or limits the required experience.');
      else {
        const qualifying = datedCandidates(requirement, candidates, context.match);
        const duration = tenure(qualifying.flatMap(s => (s as EvidenceClause).unit.dates), asOf);
        const status = duration.invalid || !duration.dated ? 'needs_review' : duration.upper + 1e-8 < requirement.minYears ? 'partial' : 'needs_review';
        const threshold = duration.invalid ? ' Invalid or conflicting activity dates prevent confirmation of the minimum; correct the source before reviewing support.' : duration.dated && duration.lower + 1e-8 >= requirement.minYears ? ' The conservative lower bound meets the minimum; role/activity interpretation still requires explicit review.'
          : duration.dated && duration.upper < requirement.minYears ? ` These documented intervals do not establish the stated ${requirement.minYears}-year minimum; undisclosed prior experience remains unknown.`
          : ' The supplied dates cannot confirm the minimum.';
        result = output(requirement, status, (qualifying.length ? qualifying : candidates).map(s => s.quote), duration.explanation + threshold);
      }
    } else {
      const atoms = requirement.terms.map(term => atom(requirement, term, candidates, context));
      const status = combineStatuses(atoms.map(r => r.status), requirement.operator);
      const proof = requirement.operator === 'any' && status === 'supported' ? atoms.filter(r => r.status === 'supported') : atoms;
      result = output(requirement, status, proof.flatMap(r => r.evidence), [...new Set(proof.map(r => r.explanation))].join(' '));
    }
  }
  const decision = decisions.get(requirement.id);
  if (!decision) return result;
  if (decision.status === 'supported') validateSupport(requirement, result, decision, context.units, asOf, jdText);
  return { ...result, status: decision.status, evidence: uniqueQuotes(decision.evidence), origin: 'user_review', explanation: `User review: ${decision.note.trim()}${decision.status === 'supported' ? ' Exact cited text was checked against non-overridable evidence constraints.' : ''}` };
}
function validateSupport(requirement: Requirement, result: RequirementResult, decision: ReviewDecision, all: EvidenceClause[], asOf: string, jdText: string): void {
  if (!decision.evidence.length) throw new Error('Supported review needs exact source evidence.');
  const cited = all.filter(s => decision.evidence.some(q => s.quote.start < q.end && s.quote.end > q.start));
  // Validate the complete containing clause, so a reviewer cannot crop "not" away.
  if (!cited.length || cited.some(s => s.section === 'copied')) throw new Error('Review evidence cannot support copied or missing claims.');
  if (jdText && cited.some(s => s.activity && normalize(jdText).includes(normalize(s.quote.text)))) throw new Error('Copied requirement text cannot establish reviewed evidence.');
  const quotedParts: EvidenceClause[] = decision.evidence.flatMap(q => cited.flatMap(s => {
    const start = Math.max(q.start, s.quote.start), end = Math.min(q.end, s.quote.end);
    return end > start ? [{ ...s, quote: { start, end, text: s.quote.text.slice(start - s.quote.start, end - s.quote.start) }, unit: { ...s.unit, dates: s.unit.dates.filter(date => date.start >= start && date.end <= end) } }] : [];
  }));
  if (requirement.kind === 'availability' && quotedParts.some(s => !affirmativeClause(s))) throw new Error('Review evidence cannot support negated, ambiguous, planned, or third-party claims.');
  if (requirement.kind === 'availability' && quotedParts.some(s => uncertainAvailability(s.unit.containing.text))) throw new Error('Availability support requires a clear affirmative statement; unresolved availability cannot be confirmed by a crop.');
  if (requirement.kind === 'availability' && !quotedParts.some(s => /\b(?:available|availability|willing|authorized|authorised|eligible to work|can work|open to relocation|work authorization)\b/i.test(s.quote.text))) throw new Error('Availability support requires an explicit availability or authorization statement; regional experience is insufficient.');
  const credentialProof = quotedParts.filter(s => affirmativeClause(s) && attainedCredential(s.claim));
  if (requirement.kind === 'credential' && !credentialProof.length) throw new Error('Credential support requires candidate-owned attained or explicitly declared qualification evidence; names, plans, courses and other people\'s awards are insufficient.');
  if (result.status === 'conflicts') throw new Error('Conflicting source evidence must be resolved before support can be reviewed.');
  if (requirement.children?.length) {
    const childStatus = combineStatuses(result.children!.map(c => c.status), requirement.operator);
    if (childStatus !== 'supported') throw new Error('Support for a group requires a valid supported child proof. Review the child requirements first.');
  }
  const activeParts = quotedParts.filter(s => s.section !== 'skills' && affirmativeClause(s) && predicateApplies(requirement, s) && (citedAction(s) || requirement.minYears !== undefined && roleTitle(s.quote.text)) && scopeSatisfied(requirement, { ...s, unit: { ...s.unit, stage: s.unit.stage === 'production' && /\bproduction\b|\b(?:live|paying|real)\s+(?:customers|users|members)\b/i.test(s.quote.text) ? 'production' : s.unit.stage === 'prototype' ? 'prototype' : 'unknown' } }));
  if (!['credential', 'availability'].includes(requirement.kind) && !requirement.children?.length && !activeParts.length) throw new Error('A skill list, cropped action, or unsupported mention cannot establish activity evidence.');
  const scopedParts = requirement.kind === 'credential' ? credentialProof : requirement.kind === 'availability' ? quotedParts.filter(affirmativeClause) : activeParts;
  if (needsProduction(requirement) && !scopedParts.some(s => s.unit.stage === 'production')) throw new Error('Production support requires affirmative production activity; a prototype or unrelated claim is insufficient.');
  if (requirement.scope && !scopedParts.some(s => scopeSatisfied(requirement, s))) throw new Error('The reviewed evidence does not establish the specified scope.');
  if (requirement.children?.length && (requirement.scope || requirement.minYears !== undefined)) {
    const childProof = (node: RequirementResult): boolean => {
      if (node.status !== 'supported') return false;
      if (node.children?.length) return node.requirement.operator === 'all' ? node.children.every(childProof) : node.children.some(childProof);
      if (!node.requirement.terms.length) return false;
      if (requirement.minYears !== undefined) {
        const dated = datedCandidates({ ...node.requirement, scope: requirement.scope ?? node.requirement.scope }, quotedParts);
        const duration = tenure(dated.flatMap(s => (s as EvidenceClause).unit.dates), asOf);
        if (duration.invalid || !duration.dated || duration.lower + 1e-8 < requirement.minYears) return false;
      }
      const terms = node.requirement.terms.map(term => activeParts.some(s => matchesTerm(s.quote.text, term)));
      return node.requirement.operator === 'all' ? terms.every(Boolean) : terms.some(Boolean);
    };
    if (!(requirement.operator === 'all' ? result.children!.every(childProof) : result.children!.some(childProof))) throw new Error('Parent scope or duration support must be tied to the supported child evidence, not another activity.');
  }
  if (requirement.minYears !== undefined) {
    const containing = tenure(datedCandidates(requirement, cited).flatMap(s => (s as EvidenceClause).unit.dates), asOf);
    if (containing.invalid) throw new Error('Reviewed tenure support cannot crop invalid dates away from the containing activity evidence. Correct the source first.');
    const qualifying = datedCandidates(requirement, quotedParts);
    const duration = tenure(qualifying.flatMap(s => (s as EvidenceClause).unit.dates), asOf);
    if (duration.invalid || !duration.dated || duration.lower + 1e-8 < requirement.minYears) throw new Error('Reviewed tenure support requires qualifying dated activity whose conservative duration meets the minimum years.');
  }
  // Explicit approved aliases or a source-model edit are required to map different vocabulary.
  // Free-form notes cannot turn unrelated text into evidence for an exact requirement.
  if (requirement.terms.length) {
    const usable = requirement.kind === 'credential' ? credentialProof : requirement.kind === 'availability' ? quotedParts : activeParts;
    const present = requirement.terms.map(term => usable.some(s => matchesTerm(s.quote.text, term)
      && (requirement.kind !== 'credential' || matchesTerm(s.claim.credential.object ?? '', term))));
    if (requirement.operator === 'all' ? present.some(p => !p) : present.every(p => !p)) throw new Error('Reviewed evidence does not contain the required terms or approved aliases. Correct the requirement model for a justified paraphrase first.');
  }
}
export function unresolved(result: RequirementResult): boolean {
  if (result.origin === 'user_review') return result.status === 'needs_review';
  if (result.status === 'needs_review') return true;
  if (result.requirement.operator === 'any' && result.status === 'supported') return false;
  return result.children?.some(unresolved) ?? false;
}
