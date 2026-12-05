import { parsePredicate, type PredicateParser } from './scoped-claim.js';

/** Evidence-specific forms; readiness scoring retains its separately versioned rules. */
export function evidenceOpening(value: string, inheritedActor = false, parse: PredicateParser = parsePredicate): { action: boolean; tense: 'past' | 'present' | 'unknown' } {
  const predicate = parse(value, inheritedActor);
  return { action: predicate.action, tense: predicate.tense };
}

/** The work named by an actual collaboration can be the task, rather than a future goal. */
export function collaborativeTask(value: string): boolean {
  return /^(?:I|we)\s+(?:(?:have|had)\s+)?(?:paired|worked|collaborated)\b[^.;]{0,100}\bto\s+(?:build|configure|implement|develop|design|test|deploy|create)\b/i.test(value.trim());
}

/** Bind an explicit object reference, without borrowing another named artifact. */
export function sameEntityContinuation(antecedent: string, following: string, parse: PredicateParser = parsePredicate): boolean {
  if (!evidenceOpening(antecedent, false, parse).action || /\b(?:and|or)\b/i.test(antecedent)
    || /\b(?:another|different|separate|unrelated)\s+(?:[\w.-]+\s+){0,2}(?:application|app|service|project|system|tool)\b/i.test(antecedent)
    || /\b(?:beside|alongside|together\s+with)\s+(?:an?|the)?\s*(?:[\w.-]+\s+){0,2}(?:application|app|service|project|system|tool)\b/i.test(antecedent)) return false;
  const opening = following.trim().replace(/^(?:I|we)\s+/i, '').replace(/^(?:(?:also|later|subsequently|personally|jointly)\s+)*/i, '')
    .replace(/^(?:never|not|did\s+not|do\s+not|have\s+not|had\s+not|didn't|cannot|can't|will|would|could|might|(?:plan|planned|planning)\s+to)\s+/i, '');
  return evidenceOpening(opening, true, parse).action && /^[A-Za-z]+\s+(?:it|its|them|their|(?:this|that|the\s+same)\s+(?:application|app|service|project|system|tool|flow|pipeline|dashboard|script|automation|workflow))\b/i.test(opening);
}

export function futureTask(value: string): boolean {
  return /\b(?:next\s+(?:day|week|month|quarter|year|summer|winter)|tomorrow|upcoming|scheduled|proposed|pending|not\s+yet|will|would|might)\b|\b(?:once|when|after)\b[^.;]{0,70}\b(?:approved|approval|funded|funding)\b/i.test(value);
}
export function futureTaskQualifier(value: string): boolean {
  return /^(?:the|this|that|its|our)\s+(?:task|deployment|implementation|flow|application|project)\b/i.test(value.trim()) && futureTask(value);
}

/** These predicates concern acquiring/administering a tool, rather than using it. */
export function administrativePredicate(value: string): boolean {
  return /\b(?:buy|bought|purchas\w*|renew\w*|administer\w*|manag\w*|own\w*)\b[^.;]{0,90}\b(?:licen[cs]es?|subscription|contract|procurement)\b/i.test(value);
}
export function asksForAdministration(value: string): boolean {
  return /\b(?:buying|purchas\w*|procurement|renew\w*|administer\w*)\b|\b(?:manag\w*|own\w*)\b[^.;]{0,70}\b(?:licen[cs]es?|subscription|contract)\b/i.test(value);
}

export function directActivityDenial(value: string): boolean {
  const text = value.trim().replace(/[\u2018\u2019]/g, "'").replace(/\bI've\b/gi, 'I have').replace(/\bWe've\b/gi, 'We have');
  return /^(?:(?:I|we)\s+)?(?:(?:(?:have|has|had)\s+)?never\s+|(?:did|do|does|have|has|had|was|were)\s+not\s+|(?:didn't|don't|haven't|can't|cannot)\s+)(?:actually\s+)?(?:use[ds]?|build|built|configur\w*|develop\w*|implement\w*|operat\w*|deploy\w*|work\w*)\b/i.test(text);
}
