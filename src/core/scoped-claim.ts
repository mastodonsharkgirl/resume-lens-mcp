import { openingActivity } from './readiness-language.js';

export type PredicateKind = 'practical' | 'administration' | 'teaching' | 'study' | 'planned' | 'credential' | 'availability' | 'mention' | 'unknown';
export interface Predicate {
  kind: PredicateKind;
  verb: string;
  object: string;
  action: boolean;
  tense: 'past' | 'present' | 'unknown';
  subjectText: string;
}
export type PredicateParser = typeof parsePredicate;
/** Scratch cache for a single analysis/comparison; no private module state. */
export function createPredicateParser(): PredicateParser {
  const plain = new Map<string, Predicate>(), inherited = new Map<string, Predicate>();
  return (value, inheritedActor = false) => {
    const cache = inheritedActor ? inherited : plain;
    let result = cache.get(value);
    if (!result) { result = Object.freeze(parsePredicate(value, inheritedActor)); cache.set(value, result); }
    return result;
  };
}
const normal = (text: string) => text.trim().replace(/[\u2018\u2019]/g, "'").replace(/\bI've\b/gi, 'I have').replace(/\bI'm\b/gi, 'I am').replace(/\bWe've\b/gi, 'We have');

/** Remove bounded temporal/contrast introductions only before an explicit subject. */
export function subjectText(value: string): string {
  let text = normal(value).replace(/^(?:although|even though)\s+/i, '')
    .replace(/^(?:From|Between|During)\s+[^.;]{8,130},\s*(?=(?:I|we|my)\b)/i, '')
    .replace(/^(?:(?:Every|Each)\s+(?:[\w-]+\s+){1,4}|(?:Last|This)\s+(?:year|month|quarter|summer|winter)\s+|(?:In|During|On|At)\s+[^.;,]{1,60},?\s+)(?=(?:I|we)\b)/i, '')
    .replace(/^(?:Through|Using|With|As|Before|After|Throughout)\s+[^.;]{1,100}?,?\s+(?=(?:I|we)\b)/i, '')
    .replace(/^[^.;:]{1,100}\bwas\s+my\s+(?:contribution|work|assignment|part(?:\s+of\s+[^:]{1,70})?)\s*:\s*(?=(?:I|we)\b)/i, '')
    .replace(/^[^.;,]{1,100}\b(?:was\s+where|that)\s+(?=I\s+(?:checked|showed|used|built|created|tested|designed)\b)/i, '');
  const maintained = /^[^.;,]{1,100}\s+(?:also\s+)?(used|ran|operated|served)\s+(.{1,180}\bunder\s+my\s+(?:maintenance|management|control)\b[^\n]{0,80})$/i.exec(text);
  if (maintained) text = `${maintained[1]} ${maintained[2]}`;
  return text;
}

const nonActivity = /^(?:need\w*|want\w*|expect\w*|hope\w*|aim\w*|intend\w*|wish\w*|await\w*|desire\w*|prefer\w*|consider\w*|request\w*|require\w*|mention\w*|list\w*|interest\w*|excite\w*|surprise\w*|inspire\w*|believ\w*|observ\w*|watch\w*|attend\w*|being|dedicated|experienced|skilled|qualified|certified)$/i;
// Finite evidence vocabulary for irregular practical predicates; readiness is unchanged.
const irregular = /^(?:laid\s+out|drew|redrew|rewrote|rebuilt|put|set\s+up|cut\s+over|kept|overlaid|troubleshot|troubleshoot|troubleshooting)\b/i;
const acquisition = /^(?:buy|bought|purchas\w*|renew\w*|negotiat\w*|administer\w*|manag\w*|own\w*|(?:the\s+)?buyer\s+of)\b[^.;]{0,90}\b(?:licen[cs]es?|subscriptions?|contracts?|procurement)\b|^signed\s+off\b[^.;]{0,90}\b(?:timetable|schedule|plan|proposal)\b/i;
const instructional = /^(?:teach|teaches|teaching|taught|tutor\w*|train\w*|instruct\w*)\b[^.;]{0,90}\b(?:class(?:es)?|courses?|workshops?|training|students?|lessons?)\b/i;
const study = /^(?:stud(?:y|ies|ied|ying)|learn\w*)\b|^(?:read|reads|reading)\s+about\b|^(?:read|reads|reading|follow\w*|prepar\w*)\b[^.;]{0,90}\b(?:lessons?|manuals?|tutorials?|courses?|training|beginner|documentation|textbooks?|exam|certification)\b/i;
export function claimFrame(value: string): boolean {
  return /^(?:in|for|as)\s+(?:an?\s+)?(?:hypothetical|imagined|fictional|illustrative)\b|^(?:hypothetical|imagined|fictional|illustrative|draft)\b|^My\s+(?:(?:suggested|proposed|planned|intended|future|portfolio)\s+){1,4}(?:claim|approach|ambition|work|project)\b|^(?:I|we)\s+(?:drafted|wrote|composed)\b[^:.;]{0,100}\b(?:aspirational|hypothetical|imaginary|intended|future)\b[^:.;]{0,60}\b(?:bullet|claim|statement)\b/i.test(value.trim());
}
export function predicateRelevant(kind: PredicateKind, request: string): boolean {
  if (kind === 'administration') return /\b(?:buying|purchas\w*|procurement|renew\w*|administer\w*|negotiat\w*)\b|\b(?:manag\w*|own\w*)\b[^.;]{0,70}\b(?:licen[cs]es?|subscriptions?|contracts?)\b/i.test(request);
  if (kind === 'teaching') return /\b(?:teach\w*|taught|train\w*|instruct\w*|tutor\w*)\b/i.test(request);
  return true;
}
export function plannedPredicate(value: string): boolean {
  const text = subjectText(value);
  return claimFrame(text) || /^(?:(?:I|we)\s+)?(?:(?:currently|previously)\s+)?(?:will|would|could|may|might|should|can)\b|^(?:proposal|proposed|plans?|planned|future|intended)\b/i.test(text)
    || /^My\b[^.;]{0,100}\b(?:imaginary|hypothetical)\b[^.;]{0,65}\bproposal\b|\bis\s+still\s+(?:an?\s+)?(?:storyboard|proposal|plan)\b|\b(?:my|our)\s+study\s+schedule\b|\bis\s+the\s+next\s+step\b[^.;]{0,50}\bintend\b/i.test(text)
    || /^(?:After|Before|While)\s+(?:planning|proposing|intending|hoping)\b/i.test(text)
    || /\bplans\s+to\b/i.test(text)
    || /^(?:The|This|That)\s+(?:phrase|claim|statement)\b[^.]{0,180}\b(?:goal|intended|planned|future)\b/i.test(text)
    || /\b(?:suggested|proposed|hypothetical|imaginary|intended|future)\b[^.;]{0,75}\b(?:approach|claim|work|project|show|job|insurer)\b|\b(?:draft\s+ambition|intended\s+portfolio\s+claim)\b/i.test(text);
}

/** One predicate interpretation travels with its subject and actual object. */
export function parsePredicate(value: string, inheritedActor = false): Predicate {
  const subject = subjectText(value);
  const explicitActor = /^(?:I|we)\b/i.test(subject);
  let text = subject.replace(/^(?:I|we)\s+(?:have|had)\s+/i, '');
  const narrative = /^My\s+(?:[\w-]+\s+){0,7}(?:contribution|work|responsibility|role|task)\b[^.;]{0,40}?\s+(?:was|is|included|involved)\s+(.+)$/i.exec(text);
  const assigned = !!narrative && /^to\s+/i.test(narrative[1]!);
  if (narrative) text = narrative[1]!.replace(/^to\s+/i, '');
  const sessions = /^My\s+[^.;]{1,70}\s+(?:sessions?|work|activities)\s+([A-Za-z]+\b.+)$/i.exec(text);
  if (sessions) text = sessions[1]!;
  const maintenance = !/\b(?:course|class|lesson|training|tutorial|study|curriculum)\b/i.test(text.split(/\b(?:covered|included|involved)\b/i)[0]!)
    && /^My\s+[^.;]{1,70}\s+maintenance\s+(?:covered|included|involved)\s+(.+)$/i.exec(text);
  if (maintenance) text = `maintained ${maintenance[1]}`;
  const operated = /^My\s+[^.;]{1,70}\s+(?:endpoint|application|service|tool|pipeline)\s+(ran|operated|served)\s+(.+)$/i.exec(text);
  if (operated) text = `${operated[1]} ${operated[2]}`;
  const ongoing = /^(?:I|we)\s+(?:am|are|was|were|have\s+been|had\s+been)\s+([A-Za-z]+ing)\b/i.exec(text);
  if (ongoing) text = text.slice(ongoing[0].lastIndexOf(ongoing[1]!));
  text = text.replace(/^(?:I|we)\s+/i, '').replace(/^(?:(?:also|already|later|subsequently|personally|jointly|independently)\s+)*/i, '');
  const positive = text.replace(/^(?:(?:have|has|had)\s+)?never\s+|^(?:did|do|does|have|has|had|was|were)\s+not\s+|^(?:didn't|don't|haven't|can't|cannot)\s+/i, '');
  const opening = openingActivity(positive);
  const extra = irregular.exec(positive);
  const word = extra?.[0] ?? /^[A-Za-z]+\b/.exec(positive)?.[0] ?? '';
  const generic = (explicitActor || !!narrative || !!sessions || inheritedActor) && !nonActivity.test(word)
    && (/ed$/i.test(word) || /ing$/i.test(word) && (!!narrative || !!ongoing));
  const performed = opening.action || !!extra || generic || /^(?:paired|worked|collaborated|instrumented|written)\b/i.test(positive);
  const reportage = /^(?:describ\w*|mention\w*|list\w*|call\w*|characteriz\w*)\b[^.;]{0,80}\b(?:my\s+role|involvement|experience|claim|skills?|abilities)\b/i.test(positive)
    || /^(?:publish\w*|writ\w*|wrote|creat\w*)\b[^.;]{0,100}\b(?:handbook|manual|article|guide)\b[^.;]{0,40}\babout\b/i.test(positive);
  const assignmentPerformed = /\b(?:I|we)\s+(?:added|corrected|built|created|tested|implemented)\s+(?:it|its)\b/i.test(subject)
    || /\b(?:I|we)\s+completed\s+(?:its|the)\s+implementation\b/i.test(subject);
  const action = performed && !reportage && (!assigned || assignmentPerformed);
  const planned = plannedPredicate(subject);
  const target = positive.replace(/^(?:there\s+(?:are|were|is)\s+)?(?:no\s+)?plans?\s+to\s+/i, '');
  const kind: PredicateKind = acquisition.test(target) ? 'administration' : planned ? 'planned'
    : instructional.test(positive) ? 'teaching' : study.test(positive) ? 'study'
    : /\b(?:awarded|earned|obtained|received|certified|credential|degree|diploma)\b/i.test(positive) ? 'credential'
    : /\b(?:available|unavailable|availability|willing|authorized|authorised|eligible to work|open to relocation|work authorization)\b/i.test(positive) ? 'availability'
    : action ? 'practical' : /^My\b[^.;]{0,90}\b(?:work|project|application|service|tool|prototype|contribution)\b|\b(?:my\s+approval\s+stamp|note\s+beside\s+my\s+name)\b/i.test(subject) ? 'unknown' : 'mention';
  return { kind, verb: word, object: positive.slice(word.length).trim(), action: action && kind !== 'study' && !planned,
    tense: extra || /^written$/i.test(word) || generic && /ed$/i.test(word) ? 'past' : opening.tense, subjectText: subject };
}

export function predicateStage(value: string, predicate: Predicate): 'production' | 'prototype' | 'unknown' {
  if (/\b(?:prototype|proof[- ]of[- ]concept|poc|demo|coursework|experiment|hackathon|offline|sandbox|only on my own computer)\b/i.test(value)) return 'prototype';
  const delivery = /^(?:deploy\w*|launch\w*|releas\w*|ship\w*|roll\w*|mov\w*|promot\w*|operat\w*|maintain\w*|put|ran|run|running|serv\w*|migrat\w*|cut\s+over)$/i.test(predicate.verb)
    || /^kept$/i.test(predicate.verb) && /\b(?:running|operational|serving)\b/i.test(predicate.object);
  if (predicate.action && delivery && /\b(?:to|into|in)\s+(?:the\s+)?production\b|\b(?:for|to)\s+(?:live|paying|real)\s+(?:customers|users|members)\b/i.test(value)) return 'production';
  return 'unknown';
}
