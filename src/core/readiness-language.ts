import { aspirational, negation } from './text.js';

// Public finite vocabulary. Keep ATS writing recognition separate from the
// stricter legacy JD-evidence/tenure rules: broader writing credit is not proof
// of a credential, ownership, production delivery or a period of employment.
export const activityVerbs = [
  ['achieve','achieved'], ['administer','administered'], ['adopt','adopted'], ['advise','advised'],
  ['analyse','analysed'], ['analyze','analyzed'], ['answer','answered'], ['assemble','assembled'],
  ['assess','assessed'], ['assist','assisted'], ['audit','audited'], ['automate','automated'],
  ['build','built'], ['calibrate','calibrated'], ['care','cared'], ['coach','coached'],
  ['collaborate','collaborated'], ['collect','collected'], ['communicate','communicated'],
  ['complete','completed'], ['conduct','conducted'], ['configure','configured'], ['cook','cooked'],
  ['coordinate','coordinated'], ['counsel','counselled'], ['counsel','counseled'], ['create','created'],
  ['cut','cut'], ['decrease','decreased'], ['deliver','delivered'], ['deploy','deployed'],
  ['design','designed'], ['develop','developed'], ['diagnose','diagnosed'], ['direct','directed'],
  ['dispatch','dispatched'], ['document','documented'], ['drive','drove'], ['edit','edited'],
  ['educate','educated'], ['eliminate','eliminated'], ['enable','enabled'], ['escalate','escalated'],
  ['ensure','ensured'], ['establish','established'], ['evaluate','evaluated'], ['expand','expanded'], ['fabricate','fabricated'],
  ['facilitate','facilitated'], ['forecast','forecast'], ['generate','generated'], ['grow','grew'],
  ['illustrate','illustrated'], ['implement','implemented'], ['improve','improved'], ['increase','increased'],
  ['inspect','inspected'], ['install','installed'], ['integrate','integrated'], ['interview','interviewed'],
  ['investigate','investigated'], ['launch','launched'], ['lead','led'], ['load','loaded'],
  ['maintain','maintained'], ['manage','managed'], ['measure','measured'], ['mentor','mentored'],
  ['migrate','migrated'], ['monitor','monitored'], ['negotiate','negotiated'], ['operate','operated'],
  ['optimise','optimised'], ['optimize','optimized'], ['organise','organised'], ['organize','organized'],
  ['own','owned'], ['package','packaged'], ['perform','performed'], ['pilot','piloted'], ['plan','planned'],
  ['prepare','prepared'], ['present','presented'], ['prevent','prevented'], ['process','processed'],
  ['produce','produced'], ['program','programmed'], ['provide','provided'], ['publish','published'],
  ['read','read'], ['reconcile','reconciled'], ['recover','recovered'], ['reduce','reduced'], ['repair','repaired'],
  ['research','researched'], ['resolve','resolved'], ['restore','restored'], ['review','reviewed'],
  ['run','ran'], ['sanitize','sanitized'], ['sanitise','sanitised'], ['save','saved'],
  ['schedule','scheduled'], ['scope','scoped'], ['serve','served'], ['set','set'], ['ship','shipped'], ['shorten','shortened'],
  ['simplify','simplified'], ['sterilize','sterilized'], ['sterilise','sterilised'], ['streamline','streamlined'],
  ['supervise','supervised'], ['support','supported'], ['survey','surveyed'],
  ['synthesise','synthesised'], ['synthesize','synthesized'], ['teach','taught'], ['test','tested'],
  ['track','tracked'], ['train','trained'], ['transport','transported'], ['triage','triaged'],
  ['tutor','tutored'], ['use','used'], ['validate','validated'], ['weld','welded'], ['write','wrote'],
] as const;
const forms = new Map<string, 'past' | 'present' | 'unknown'>();
for (const [base, past] of activityVerbs) {
  forms.set(base, 'present');
  forms.set(/[^aeiou]y$/.test(base) ? base.slice(0,-1)+'ies' : /(?:s|sh|ch|x|z|o)$/.test(base) ? base+'es' : base+'s', 'present');
  forms.set(past, base === past ? 'unknown' : 'past');
  const gerund = ({ run:'running', set:'setting', cut:'cutting', program:'programming', die:'dying' } as Record<string,string>)[base] ??
    (/[^e]e$/.test(base) ? base.slice(0,-1)+'ing' : base+'ing');
  forms.set(gerund, 'unknown');
}
export function openingActivity(text: string): { action: boolean; tense: 'past' | 'present' | 'unknown'; offset: number; token: string } {
  const match = /^(?:(?:I|We)\s+)?(?:(?:successfully|currently|independently|jointly|directly|personally|actively)\s+){0,2}([A-Za-z]+)\b/i.exec(text.trimStart());
  const token = match?.[1] ?? '';
  return { action: forms.has(token.toLowerCase()), tense: forms.get(token.toLowerCase()) ?? 'unknown', token,
    offset: match ? text.length-text.trimStart().length + match[0].lastIndexOf(token) : 0 };
}

/** Evaluate each activity claim without borrowing a later denied/planned number. */
export function affirmativeActivityClauses(text: string): string[] {
  const boundaries = /;\s*|(?:,\s*|\s+(?:and|but|while|whereas|then|before|after|however|in order to|to|with (?:a|the) (?:aim|goal|objective|target|intention) (?:of|to)|aiming to|with(?=\s+(?:anticipated|expected|projected|potential|planned)\b))\s+)(?=(?:(?:I|We)\s+)?(?:(?:also|then)\s+)?([A-Za-z]+))/gi;
  const cuts: { start: number; next: number; context: 'inherit' | 'reset' | 'contrast' | 'purpose' }[] = [];
  for (const match of text.matchAll(boundaries)) {
    const next = text.slice(match.index! + match[0].length).replace(/^(?:also|then)\s+/i,'');
    const explicitPurpose = /\b(?:in order to|with (?:a|the) (?:aim|goal|objective|target|intention) (?:of|to)|aiming to)\s*$/i.test(match[0]) ||
      /\bwith\s*$/i.test(match[0]) && /^(?:anticipated|expected|projected|potential|planned)\b/i.test(next);
    const purpose = explicitPurpose || /\bto\s*$/i.test(match[0]) && (openingActivity(next).action || /^(?:be|have|avoid|protect|confirm|verify)\b/i.test(next));
    if (purpose || match[0].startsWith(';') || openingActivity(next).action || /^(?:(?:I|We)\s+)?(?:never|not|no|did|do|does|will|plan|planned|planning|hope|aim|intend|want|seeking|target|expected|projected)\b/i.test(next))
      cuts.push({ start: match.index!, next: match.index! + match[0].length,
        context: purpose ? 'purpose' : match[0].startsWith(';') ? 'reset' : /^\s*(?:but|whereas|however)\b/i.test(match[0]) ? 'contrast' : 'inherit' });
  }
  // A built tool can have a stated capacity or hoped-for benefit without that
  // capacity being delivered work. Retain earlier scale, exclude modal tails.
  for (const match of text.matchAll(/\s+(?:that|which)\s+(?=(?:will|would|could|may|might|can|should)\b)/gi))
    cuts.push({ start: match.index!, next: match.index! + match[0].length, context: 'purpose' });
  cuts.sort((left, right) => left.start - right.start);
  const result: string[] = [];
  let start = 0;
  let inheritedExclusion: boolean = false;
  let inheritedPurpose: boolean = false;
  for (const cut of [...cuts, { start: text.length, next: text.length, context: 'inherit' as const }]) {
    const clause = text.slice(start,cut.start).trim().replace(/^(?:also|then)\s+/i,'');
    // These denote absence of a problem, rather than absence of the claimed work.
    const predicates = clause
      .replace(/\bwithout\s+(?:(?:any|unplanned|recordable|lost[- ]time)\s+)*(?:incidents?|accidents?|downtime|delays?|errors?|rework|interruptions?|injuries|outages)\b/gi,'safely')
      .replace(/\b(?:with\s+)?no\s+(?:(?:unplanned|recordable|lost[- ]time)\s+)*(?:incidents?|accidents?|downtime|delays?|errors?|rework|interruptions?|injuries|outages)\b/gi,'safe results')
      .replace(/\b(?:care|lesson|treatment|business|project) plan\b/gi,'document')
      .replace(/\blearning (?:goals|needs|materials|outcomes|activities)\b/gi,'education');
    const hypothetical = /^(?:(?:I|We)\s+)?(?:will|would|could|may|might|can|should|intend(?:ed)?\s+to|plan(?:ned|ning)?\s+to|hope(?:d)?\s+to|aim(?:ed|ing)?\s+to)\b/i.test(text.slice(start).trim());
    const excluded: boolean = inheritedExclusion || hypothetical || negation(predicates) !== 'none' || aspirational(predicates);
    if (openingActivity(clause).action && !excluded) result.push(clause);
    if (cut.context === 'purpose') inheritedPurpose = true;
    else if (cut.context === 'reset' || cut.context === 'contrast' && openingActivity(text.slice(cut.next)).tense === 'past') inheritedPurpose = false;
    // "to cut ... but support ..." shares a purpose; "but supported ..."
    // states a separate completed activity. Denials still reset at contrasts.
    inheritedExclusion = cut.context === 'reset' ? false : cut.context === 'contrast' ? inheritedPurpose : cut.context === 'purpose' ? true : excluded;
    start = cut.next;
  }
  return result;
}

const outcomeVerbs = 'reduced|increased|improved|eliminated|saved|resolved|achieved|grew|accelerated|shortened|prevented|enabled|restored|recovered|streamlined|simplified';
const outcomeToken = new RegExp(`^(?:${outcomeVerbs})$`,'i');
const causalOutcome = new RegExp(`\\b(?:that|which|thereby|thus)\\s+(?:(?:has|have|had)\\s+)?(?:${outcomeVerbs})\\b`,'i');
export function hasStatedOutcome(clause: string): boolean {
  return outcomeToken.test(openingActivity(clause).token) || causalOutcome.test(clause);
}
