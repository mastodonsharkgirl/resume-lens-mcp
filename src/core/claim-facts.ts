import { hasAction, type Statement } from './text.js';
import { evidenceOpening } from './evidence-predicates.js';
import { parsePredicate, type PredicateParser } from './scoped-claim.js';

/** Internal interpretation, never independent verification of a resume claim. */
export interface ClaimFacts {
  actor: 'candidate' | 'collective' | 'other' | 'unspecified';
  attribution: 'clear' | 'uncertain';
  credential: {
    owner: 'candidate' | 'other' | 'uncertain';
    state: 'attained' | 'declared' | 'proposed' | 'preparing' | 'denied' | 'invalid' | 'unspecified';
    object?: string;
  };
}
const normalized = (text: string): string => text.normalize('NFKC').replace(/[\u2018\u2019\u02bc\uff07]/g, "'");
const credentialNoun = /\b(?:certificat(?:e|ion)s?|certified|credential|degree|licen[cs]e|diploma|bachelor|master|phd)\b/i;
const otherPerson = '(?:teams?|engineers?|developers?|colleagues?|coworkers?|co-workers?|teammates?|vendors?|suppliers?|partners?|contractors?|managers?)';
const otherSubject = new RegExp(`^(?:(?:my|our|your|their|his|her|an?|the|another|other)\\s+)(?:[\\w'-]+\\s+){0,3}${otherPerson}\\b`, 'i');
const passiveOwner = new RegExp(`\\bby\\s+(?:(?:my|our|their|an?|the|another|other)\\s+)*(?:[\\w'-]+\\s+){0,2}${otherPerson}\\b`, 'i');
export const startsOtherActor = (value: string, parse: PredicateParser = parsePredicate): boolean => {
  const text = parse(value).subjectText;
  return otherSubject.test(normalized(value).trim()) || otherSubject.test(normalized(text).trim())
  || /^(?:he|she|they|you|his|her|their|teams?|colleagues?|engineers?|developers?|vendors?|suppliers?)\b/i.test(text.trim())
  || (() => {
    if (/^(?:I|we|my|our|the|this|that|if|when|while|from|between|in|during|last|next|never|not|no|will|would|could|may|might|should|can|also|later|previously|currently|skills|tools|technologies|competencies)\b/i.test(text.trim())
      || evidenceOpening(text, false, parse).action) return false;
    const subject = /^([A-Z][a-z]{1,24}(?:\s+[A-Z][a-z]{1,24})?)\s+(.+)$/.exec(text.trim());
    return !!subject && evidenceOpening(subject[2]!, true, parse).action;
  })();
};

/** A limitation on attribution, rather than a denial of doing a named activity. */
export function ownershipQualifier(value: string, parse: PredicateParser = parsePredicate): boolean {
  return normalized(value).split(/[.;]|\b(?:and|but|whereas|while)\b/i).some(fragment => {
    const text = fragment.trim();
    if (startsOtherActor(text, parse)) return false;
    const personalReference = /\b(?:my|our|personal|individual|candidate's)\s+(?:(?:actual|own|personal|individual|implementation|specific)\s+){0,3}(?:contribution|ownership|role|work|actions?|changes?|responsibilit\w*|tasks?|parts?|handled|performed)\b|\b(?:who|which|whether|that)\b[^.;]{0,90}\b(?:handled|performed|completed|executed|did|worked|applied|adjusted|mine)\b|\b(?:contribution|ownership)\b|\ballocation\b[^.;]{0,65}\bto\s+me\b/i.test(text);
    const uncertain = /\b(?:unknown|unclear|undocumented|unresolved|uncertain|unspecified|incomplete)\b|\bnot\s+(?:(?:been|clearly|yet|explicitly)\s+)*(?:recorded|documented|specified|identified|clear|distinguish|identify|separate|establish|say|show)\b|\b(?:cannot|can't)\s+(?:confirm|identify|determine|establish|separate|distinguish|reconstruct|rule\s+out)\b|\b(?:neither|does\s+not)\b[^.;]{0,65}\b(?:explain|show|task|whether)\b|\bno\s+(?:individual|personal)\s+(?:tasks?|contributions?|work)\b|\bno\s+allocation\b|\bonly\s+(?:observ(?:ed|ing)|watch(?:ed|ing)|attend(?:ed|ing))\b/i.test(text);
    return personalReference && uncertain;
  });
}

/** Explicit anaphoric qualification can refer back across a sentence/semicolon. */
export function credentialQualifier(value: string): boolean {
  const text = normalized(value);
  return /\b(?:the|this|that|my|its)\s+(?:credential|certification|certificate|degree|licen[cs]e)\b/i.test(text)
    && /\b(?:expired|revoked|pending|planned|proposed|not\s+(?:yet\s+)?(?:earned|obtained|received|awarded))\b/i.test(text);
}

export function claimFacts(value: string, section: Statement['section'], context: { uncertainOwnership?: boolean; credentialQualification?: string; future?: boolean; parse?: PredicateParser } = {}): ClaimFacts {
  const parse = context.parse ?? parsePredicate;
  const text = parse(normalized(value)).subjectText;
  const candidateAward = /^(?:I\s+)?(?:(?:was|have\s+been|had\s+been)\s+awarded\b|(?:(?:have|had)\s+)?(?:passed|completed)\b[^.;]{0,120}\band\s+(?:(?:I\s+)?(?:was|have\s+been|had\s+been)\s+)?(?:awarded|received|obtained)\b)/i.test(text);
  const actor: ClaimFacts['actor'] = startsOtherActor(value, parse) || !candidateAward && passiveOwner.test(text)
    || /\b(?:team|engineers?|developers?|colleagues?|vendors?)\s+(?:who|whose|that|which)\b/i.test(text)
    ? 'other' : /^we\b/i.test(text) ? 'collective' : /^(?:I|my)\b/i.test(text)
      || /^(?:earned|obtained|received|awarded|hold|held|completed|graduated)\b/i.test(text) ? 'candidate' : 'unspecified';
  const attribution = context.uncertainOwnership || ownershipQualifier(text, parse) ? 'uncertain' : 'clear';
  const coworkerCredential = /\b(?:with|alongside|from)\s+(?:(?:an?|the|our|their)\s+)?(?:certified|licensed|qualified)\b|\b(?:team|group|staff|colleagues?)\s+of\s+(?:certified|licensed|qualified)\b/i.test(text);
  let owner: ClaimFacts['credential']['owner'] = actor === 'other' || coworkerCredential ? 'other' : attribution === 'uncertain' || actor === 'collective' ? 'uncertain' : 'candidate';
  // Bind attainment to the actual awarded object, rather than a qualification
  // mentioned as the purpose of a grant, course or preparation activity.
  const direct = /^(?:I\s+(?:(?:have|had)\s+)?)?(?:earned|obtained|received|awarded|hold|holds|held|possess|completed|graduated)\s+(.+)$/i.exec(text);
  const passiveCandidate = /^(?:I\s+)?(?:was|have\s+been|had\s+been)\s+awarded\s+(.+)$/i.exec(text);
  const coordinated = /^(?:I\s+(?:(?:have|had)\s+)?)?(?:passed|completed)\b[^.;]{0,120}\band\s+(?:(?:I\s+)?(?:was|have\s+been|had\s+been)\s+)?(?:awarded|received|obtained)\s+(.+)$/i.exec(text);
  const passiveSubject = /^(.+?)\s+(?:was|has\s+been|had\s+been|is)\s+awarded(?:\s+(.+))?[.!]?$/i.exec(text);
  const passiveObject = passiveSubject && credentialNoun.test(passiveSubject[1]!) ? passiveSubject : undefined;
  const certified = /^I\s+(?:am|was)\s+(?:an?\s+)?((?:certified|licensed|qualified)\b.+)$/i.exec(text);
  const granted = /^(?:[^.;]{1,100}\b)?(?:granted|awarded)\s+me\s+(?:the\s+)?(.+)$/i.exec(text);
  let awardedObject = coordinated?.[1] ?? passiveCandidate?.[1] ?? direct?.[1] ?? passiveObject?.[1] ?? certified?.[1] ?? granted?.[1];
  if (granted) owner = attribution === 'clear' ? 'candidate' : 'uncertain';
  if (passiveObject) {
    const recipient = /\bto\s+(.+)/i.exec(passiveObject[2] ?? '')?.[1];
    owner = recipient && /^me\b/i.test(recipient) ? (attribution === 'clear' ? 'candidate' : 'uncertain') : recipient ? 'other' : 'uncertain';
  }
  if (/^I\s+(?:(?:have|had)\s+)?awarded\b/i.test(text)) owner = 'uncertain';
  if (awardedObject) awardedObject = awardedObject.split(/\b(?:for|towards?|after|following|by|to\s+(?:prepare|earn)|in\s+preparation\s+for)\b/i)[0]!.trim();
  const relatedObject = /\b(?:funding|funds?|grant|scholarship|prize|course|class|training|tutorial|exam|voucher|coupon|brochure|manual|textbook|guide|application|registration|invitation|permission|authority|authori[sz]ation|rights?|eligibility)\b/i;
  const objectIsCredential = !!awardedObject && !relatedObject.test(awardedObject) && (credentialNoun.test(awardedObject) || section === 'credential');
  const qualification = normalized(context.credentialQualification ?? '');
  const scope = `${text} ${qualification}`;
  let state: ClaimFacts['credential']['state'] = 'unspecified';
  if (credentialNoun.test(text) || section === 'credential') {
    if (/\b(?:expired|revoked|lapsed|invalid)\b/i.test(scope)) state = 'invalid';
    else if (/\b(?:not|never)\s+(?:(?:yet|been|actually)\s+)*(?:earned|obtained|received|awarded|certified|qualified)\b|\bno\s+(?:credential|certification|degree)\b/i.test(scope)) state = 'denied';
    else if (context.future || /\b(?:plans?|planned|planning|proposed|expected|anticipated|intend\w*|hope\w*|aim\w*|will|would|could|might|next\s+(?:year|month|summer)|future)\b/i.test(scope)) state = 'proposed';
    else if (objectIsCredential && !/\b(?:stud(?:y|ying)|prepar\w*|pending|in progress|registered|registration|scheduled|enrolled|course|class|training|tutorial|exam)\b/i.test(awardedObject!)) state = 'attained';
    else if (/\b(?:stud(?:y|ying)|prepar\w*|pending|in progress|candidate|registered|registration|scheduled|enrolled)\b|\b(?:course|class|training|tutorial|exam)\b/i.test(scope)) state = 'preparing';
    else if (section === 'credential' && !awardedObject && !hasAction(text) && !/\b(?:was|were|is|are|has been|had been)\b/i.test(text) && !/^\w+\s+(?:a|the|my|our)\b/i.test(text)) state = 'declared';
  }
  return { actor, attribution, credential: { owner, state, ...(state === 'attained' ? { object: awardedObject } : state === 'declared' ? { object: text } : {}) } };
}

export const ownsActivity = (facts: ClaimFacts): boolean => facts.attribution === 'clear' && facts.actor !== 'other';
export const attainedCredential = (facts: ClaimFacts): boolean => facts.credential.owner === 'candidate'
  && (facts.credential.state === 'attained' || facts.credential.state === 'declared');
