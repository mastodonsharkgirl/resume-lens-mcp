import type { ResumeDocument } from '../types.js';
import { aspirational, hasAction, negation, type Statement } from './text.js';
import { headingKind, isActivityHeader } from './readiness-text.js';
import { claimFacts, credentialQualifier, ownershipQualifier, ownsActivity, startsOtherActor, type ClaimFacts } from './claim-facts.js';
import { collaborativeTask, directActivityDenial, evidenceOpening, futureTask, futureTaskQualifier, sameEntityContinuation } from './evidence-predicates.js';
import { claimFrame, parsePredicate, plannedPredicate, predicateStage, type Predicate, type PredicateParser } from './scoped-claim.js';
import { activityDates } from './tenure.js';

export function evidenceAction(text: string, inheritedActor = false, parse: PredicateParser = parsePredicate): boolean {
  return evidenceOpening(text, inheritedActor, parse).action;
}
type LinkedStatement = Statement & { performerText?: string; joinedStageConstraint?: boolean; joinedDateList?: boolean; bindingUncertain?: boolean };
function dateListPart(value: string): boolean {
  const quote = { start: 0, end: value.length, text: value };
  let remainder = value;
  const dates = activityDates(quote);
  for (const date of dates) remainder = remainder.replace(date.text, '');
  return dates.length > 0 && /^(?:\s|[.;,]|and|again|during)*$/i.test(remainder);
}
function linkedOwnedWork(previous: string, next: string, parse: PredicateParser): boolean {
  const predicate = parse(next);
  const direct = /^(?:it|its|(?:this|that|the\s+same)\s+(?:work|application|project|service))\b/i.test(predicate.object);
  const reviewed = /\bthat\s+review\b/i.test(next) && /\bmy\s+(?:[\w.+#-]+\s+){0,3}work\b/i.test(previous)
    && ![...predicate.object.matchAll(/\b[A-Z][A-Za-z0-9.+#-]{2,}\b/g)].some(word => !previous.includes(word[0]));
  return /\bmy\s+(?:[\w.+#-]+\s+){0,5}(?:work|assignment|contribution|project|application|service|prototype)\b/i.test(previous)
    && !/\b(?:another|different|separate|unrelated)\b|\band\b/i.test(previous)
    && (direct || reviewed)
    && /^(?:I|we)\b/i.test(predicate.subjectText) && predicate.action
    && !startsOtherActor(next, parse);
}
function linkedStageLimit(previous: string, next: string): boolean {
  return /\bhandbook\b[^.;]{0,100}\babout\b/i.test(previous) && /^The\s+handbook\b[^.;]{0,100}\bproposed\s+service\b/i.test(next)
    || /\bproposed\s+service\b/i.test(previous) && /^(?:I|we)\b[^.;]{0,30}\bnot\s+(?:built|deployed)\b[^.;]{0,60}\bthat\s+service\b/i.test(next);
}

/** Evidence-only reconstruction: never rewrite source text or borrow a role's dates. */
export function evidenceStatements(document: ResumeDocument, list: Statement[], parse: PredicateParser = parsePredicate): Statement[] {
  const result: LinkedStatement[] = [];
  const uncertain = document.warnings.some(w => ['PDF_READING_ORDER', 'DOCX_COLUMNS', 'DOCX_TABLES', 'DOCX_TEXTBOX'].includes(w.code)
    || /(?:column|reading[_ -]?order|alignment)[_ -].*(?:uncertain|ambiguous)/i.test(w.code));
  let lastLine = 0;
  let credentialHeading = false;
  for (const source of list) {
    if (/^(?:(?:professional|technical|academic)\s+)?(?:credentials?|certifications?|qualifications?|licen[cs]es?|certificates?)(?:\s+held)?\s*:?$/i.test(source.quote.text.trim())) credentialHeading = true;
    else if (headingKind(source.quote.text) || source.section !== 'other') credentialHeading = false;
    const item: LinkedStatement = { ...source, ...(credentialHeading ? { section: 'credential' as const } : {}),
      ...(uncertain && /\S[ \t]{3,}\S/.test(source.quote.text) ? { bindingUncertain: true } : {}) };
    const previous = result.at(-1);
    const samePage = document.kind !== 'pdf' || (previous?.quote.page !== undefined && previous.quote.page === item.quote.page);
    const gap = previous ? document.text.slice(previous.quote.end, item.quote.start) : '';
    const connector = previous && /\b(?:and|or|but|to|using|with|without|for|in|by|while)\s*$/i.test(previous.quote.text);
    const nearbyQualifier = previous && (previous.quote.line === item.quote.line && /^[;\s]*$/.test(gap)
      || !uncertain && !item.bullet && item.quote.line === lastLine + 1 && /^\s*\n\s*$/.test(gap));
    if (previous && samePage && previous.section === item.section && nearbyQualifier
      && (ownershipQualifier(item.quote.text, parse) || credentialQualifier(item.quote.text) || collaborativeTask(previous.quote.text) && futureTaskQualifier(item.quote.text) || linkedOwnedWork(previous.quote.text, item.quote.text, parse) || linkedStageLimit(previous.quote.text, item.quote.text) || evidenceAction(previous.quote.text, false, parse) && dateListPart(item.quote.text))) {
      if (linkedOwnedWork(previous.quote.text, item.quote.text, parse)) previous.performerText = item.quote.text;
      if (linkedStageLimit(previous.quote.text, item.quote.text)) previous.joinedStageConstraint = true;
      if (dateListPart(item.quote.text)) previous.joinedDateList = true;
      previous.bindingUncertain ||= item.bindingUncertain;
      previous.quote = { ...previous.quote, end: item.quote.end, text: document.text.slice(previous.quote.start, item.quote.end) };
    } else if (!uncertain && previous && samePage && previous.section === item.section && previous.section !== 'skills' && previous.section !== 'copied'
      && (evidenceAction(previous.quote.text, false, parse) || connector && hasAction(previous.quote.text)) && !/[.!?;:]$/.test(previous.quote.text.trim())
      && !item.bullet && item.quote.line === lastLine + 1 && /^\s*\n\s*$/.test(gap)
      && !startsOtherActor(item.quote.text, parse) && !headingKind(item.quote.text) && !isActivityHeader(item.quote.text) && (connector || !evidenceAction(item.quote.text, false, parse))) {
      previous.quote = { ...previous.quote, end: item.quote.end, text: document.text.slice(previous.quote.start, item.quote.end) };
    } else result.push({ ...item, quote: { ...item.quote } });
    lastLine = item.quote.line ?? lastLine;
  }
  return result;
}

export interface EvidenceClause extends Statement {
  denial: ReturnType<typeof negation>;
  administrativeDenial: boolean;
  future: boolean;
  claim: ClaimFacts;
  activity: boolean;
  unit: {
    source: Statement['quote'];
    containing: Statement['quote'];
    predicate: Predicate;
    state: 'performed' | 'planned' | 'denied' | 'ambiguous' | 'mentioned';
    stage: 'production' | 'prototype' | 'unknown';
    dates: Statement['quote'][];
    performer?: Statement['quote'];
  };
}
function predicates(text: string): string {
  return text.replace(/\bwithout\s+(?:(?:any|unplanned|recordable|lost[- ]time)\s+)*(?:incidents?|accidents?|downtime|delays?|errors?|rework|interruptions?|injuries|outages)\b/gi, 'safely')
    .replace(/\b(?:with\s+)?no\s+(?:(?:unplanned|recordable|lost[- ]time)\s+)*(?:incidents?|accidents?|downtime|delays?|errors?|rework|interruptions?|injuries|outages)\b/gi, 'safe results');
}
function hypothetical(text: string): boolean {
  return plannedPredicate(text) || /\bplans\s+to\b/i.test(text) || aspirational(text) || collaborativeTask(text) && futureTask(text);
}
/** Clause facts carry shared denial/future scope. Quotes always remain original slices. */
export function evidenceClauses(statement: Statement, parse: PredicateParser = parsePredicate): EvidenceClause[] {
  const text = statement.quote.text;
  const framed = claimFrame(text);
  // A stated uncertainty about the candidate's contribution qualifies the whole
  // containing activity, including a shorter quotation of its opening claim.
  const unresolvedOwnership = ownershipQualifier(text, parse);
  const credentialQualification = credentialQualifier(text) ? text : undefined;
  const cuts: { end: number; next: number; reset: boolean; purpose: boolean }[] = [];
  const mainSubject = parse(text).subjectText, mainStart = text.indexOf(mainSubject);
  const linkedPerformer = (statement as LinkedStatement).performerText;
  const linkedStart = linkedPerformer ? text.indexOf(linkedPerformer) : -1;
  const boundaries = /;\s*|:\s+(?=(?:I|we)\b)|,\s*(?:(?:then|but|whereas|however)\s+)?|\s+(?=without\b)|\s+with\s+(?=(?:no|plans?|planned|intention|hopes?)\b)|\s+(?:that|which)\s+(?=(?:will|would|could|may|might|should|can)\b)|\s+(?:and|or|but|whereas|however|while|then|before|after|in order to|to)\s+/gi;
  for (const boundary of text.matchAll(boundaries)) {
    if ((statement as LinkedStatement).joinedStageConstraint) break;
    if ((statement as LinkedStatement).joinedDateList && boundary[0].startsWith(';')) continue;
    if (linkedStart >= 0 && boundary.index! < linkedStart) continue;
    if (mainStart > 0 && boundary.index! < mainStart && /^(?:I|we|my)\b/i.test(mainSubject) && !plannedPredicate(text.slice(0, mainStart))) continue;
    const rest = text.slice(boundary.index! + boundary[0].length);
    // A leading written interval dates the following explicitly owned action;
    // separating at its comma would discard the source's activity/date binding.
    if (boundary[0].startsWith(',') && /^(?:From|Between|During)\b[^.;]{8,130}$/i.test(text.slice(0, boundary.index)) && /^(?:I|we|my)\b/i.test(rest)) continue;
    const antecedent = text.slice(Math.max(cuts.at(-1)?.next ?? 0, linkedStart), boundary.index).trim();
    if (boundary[0].startsWith(',') && /^(?:I|we)\b/i.test(rest) && mainSubject.startsWith(rest) && !plannedPredicate(text.slice(0, mainStart))) continue;
    if (boundary[0].startsWith(',') && /^Credential\s+status\s*:/i.test(antecedent) && /^expired\b/i.test(rest)) continue;
    if (/\bto\s*$/i.test(boundary[0]) && /^My\s+(?:task|role|contribution)\s+was$/i.test(antecedent)) continue;
    if (/^My\s+task\s+was\s+to\b/i.test(antecedent) && /^(?:I\s+)?[\w]+\s+its\b/i.test(rest) && evidenceAction(rest, true, parse)) continue;
    // The recipient belongs to a passive award claim, not a new activity.
    if (/\bto\s*$/i.test(boundary[0]) && /\bawarded\b/i.test(antecedent)) continue;
    if (!startsOtherActor(rest, parse) && sameEntityContinuation(antecedent, rest, parse)) continue;
    if (/\bto\s*$/i.test(boundary[0]) && /^(?:I|we)\s+(?:(?:have|had)\s+)?(?:paired|worked|collaborated)\b[^.;]{0,100}$/i.test(antecedent)
      && collaborativeTask(text)) continue;
    const cue = /^(?:(?:I|we)\s+)?(?:(?:also|later|subsequently)\s+)?(?:never|not|no|did|do|does|will|would|could|may|might|should|can|plan|planned|planning|hope|aim|intend|want|learning|studying)\b/i.test(rest);
    const passive = /^[^,.;]{1,60}\b(?:was|were|is|are)\s+(?:used|built|developed|deployed|managed)\b/i.test(rest);
    const independent = /\b(?:but|whereas|however|while)\b/i.test(boundary[0]);
    const purpose = /\b(?:to|that|which)\s*$/i.test(boundary[0]);
    const nextPredicate = parse(rest, true);
    if (independent || startsOtherActor(rest, parse) || /^without\b/i.test(rest) || boundary[0].startsWith(';') || nextPredicate.action || nextPredicate.kind === 'planned' || nextPredicate.kind === 'study' || cue || passive)
      cuts.push({ end: boundary.index!, next: boundary.index! + boundary[0].length, reset: /\b(?:but|whereas|however)\b/.test(boundary[0]) || boundary[0].startsWith(';') || /^(?:I|we)\b/i.test(rest), purpose });
  }
  const result: EvidenceClause[] = [];
  let start = 0, inheritedDenial: EvidenceClause['denial'] = 'none', inheritedFuture = false, inheritedOwnership = false;
  const ambiguous = negation(predicates(text)) === 'ambiguous';
  for (const cut of [...cuts, { end: text.length, next: text.length, reset: false, purpose: false }]) {
    const raw = text.slice(start, cut.end);
    const leading = raw.length - raw.trimStart().length;
    const fragment = raw.trim();
    if (fragment) {
      const inspected = predicates(fragment);
      const performerStart = linkedStart >= 0 && start <= linkedStart && cut.end > linkedStart ? linkedStart : -1;
      const performer = performerStart >= 0 ? text.slice(performerStart, cut.end).trimEnd() : fragment;
      const predicate = parse(performer, result.length > 0);
      const rawDenial = /\bunavailable\b/i.test(inspected) && predicate.kind === 'availability' ? 'negative' : negation(inspected);
      const administrativeDenial = rawDenial === 'negative' && predicate.kind === 'administration' && !directActivityDenial(inspected);
      const ownershipOnly = rawDenial !== 'none' && (unresolvedOwnership || ownershipQualifier(inspected, parse)) && !directActivityDenial(inspected);
      const ownDenial = administrativeDenial || ownershipOnly ? 'none' : rawDenial;
      const denial: EvidenceClause['denial'] = ambiguous && !ownershipOnly ? 'ambiguous' : ownDenial !== 'none' ? ownDenial : inheritedDenial;
      const future: boolean = framed || inheritedFuture || hypothetical(inspected) || predicate.kind === 'study';
      const claim = claimFacts(performer, statement.section, { uncertainOwnership: unresolvedOwnership || inheritedOwnership || (statement as LinkedStatement).bindingUncertain, credentialQualification, future, parse });
      const quote = { ...statement.quote, start: statement.quote.start + start + leading, end: statement.quote.start + start + leading + fragment.length, text: fragment,
        ...(statement.quote.line !== undefined ? { line: statement.quote.line + (text.slice(0, start + leading).match(/\n/g)?.length ?? 0) } : {}) };
      result.push({ ...statement, quote,
        denial, administrativeDenial, future, claim, activity: statement.section !== 'skills' && predicate.action && ownsActivity(claim),
        unit: { source: quote, containing: statement.quote, predicate,
          state: denial === 'ambiguous' || claim.attribution === 'uncertain' ? 'ambiguous' : denial === 'negative' ? 'denied' : future ? 'planned' : predicate.action ? 'performed' : 'mentioned',
          stage: predicateStage(fragment, predicate), dates: activityDates(quote),
          ...(performerStart >= 0 ? { performer: { start: statement.quote.start + performerStart, end: statement.quote.start + performerStart + performer.length, text: performer } } : {}) } });
      inheritedDenial = cut.reset ? 'none' : denial;
      const next = text.slice(cut.next).trim();
      // A contrast alone does not turn a future alternative into completed work.
      inheritedFuture = cut.reset ? future && evidenceOpening(next, true, parse).tense !== 'past' : future || cut.purpose;
      inheritedOwnership = /^(?:I|we)\b/i.test(next) ? false : !ownsActivity(claim);
    }
    start = cut.next;
  }
  return result;
}
export const affirmativeClause = (clause: EvidenceClause): boolean => clause.denial === 'none' && !clause.future && ownsActivity(clause.claim);
