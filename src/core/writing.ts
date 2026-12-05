import type { WritingReview } from '../types.js';
import { aspirational, hasAction, negation, normalize, prototype, type Statement } from './text.js';
import { hasMeasurableDetail, hasMeasuredReduction } from './measurable-detail.js';
import { headingKind, isActivityHeader } from './readiness-text.js';
import { affirmativeActivityClauses, openingActivity, hasStatedOutcome } from './readiness-language.js';

export function reviewWriting(statements: Statement[], jdText = '', readinessActions = false): WritingReview {
  const observations: WritingReview['observations'] = [];
  const seen = new Set<string>();
  const normalizedJd = normalize(jdText);
  let readinessSection: Statement['section'] = 'other';
  let readinessExcluded = false;
  let total = 0, actionCount = 0, scopeCount = 0, outcomeCount = 0;
  for (const statement of statements) {
    const text = readinessActions ? statement.quote.text.replace(/\s+/g, ' ') : statement.quote.text;
    if (readinessActions) {
      const heading = headingKind(text);
      if (heading) {
        readinessSection = heading === 'activity' ? 'experience' : ['copied', 'skills'].includes(heading) ? heading as 'copied' | 'skills' : 'other';
        readinessExcluded = heading !== 'activity';
      }
      if (isActivityHeader(text, statement.bullet)) continue;
    }
    const section = readinessActions ? readinessSection : statement.section;
    const action = readinessActions ? openingActivity(text).action : hasAction(text);
    const eligible = action || section === 'experience' && statement.bullet;
    if (section === 'copied' || section === 'skills' || readinessActions && (statement.section === 'copied' || readinessExcluded) || !eligible) continue;
    const contactOrDate = /\b\S+@\S+\b|https?:\/\/|\b(?:www\.|linkedin\.com)|^(?:\+?[\d ()-]{7,}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|\d{4})\b.*\b(?:\d{4}|present))\s*$/i.test(text);
    const wordCount = text.split(/\s+/).length;
    if (contactOrDate || wordCount < 4) continue;
    const normalized = normalize(text);
    if (jdText && normalizedJd.includes(normalized)) continue;
    const key = normalized.replace(/[.!]+$/, '');
    if (seen.has(key)) { observations.push({ code: 'DUPLICATE_STATEMENT', message: 'Repeated substantive statement excluded from the writing denominator.', evidence: [statement.quote] }); continue; }
    seen.add(key); total++;
    const aspirationText = readinessActions ? text.replace(/\b(?:care|lesson|treatment|business|project) plan\b/gi, 'document').replace(/\blearning (?:goals|needs|materials|outcomes|activities)\b/gi, 'education') : text;
    const aspiration = aspirational(aspirationText), isPrototype = prototype(text);
    const claims = readinessActions ? affirmativeActivityClauses(text) : [];
    const affirmative = readinessActions ? claims.length > 0 : action && negation(text) === 'none' && !aspiration;
    const scope = /\b(?:for|with|using|across|within|to|of|in|by|on)\b/i.test(text) && wordCount >= 6;
    const measuredReduction = readinessActions ? hasMeasuredReduction(text) : /\b(?:cut|cutting|reducing)\b[^.!?;\n]{0,160}\b(?:by|from|to)\s+(?:(?:approximately|about|over|nearly)\s+)?(?:[$₹£€]\s*)?\d[\d,.]*(?:\s*%|\b)/i.test(text);
    const outcome = affirmative && !isPrototype && (readinessActions ? claims.some(claim => hasMeasuredReduction(claim) || hasStatedOutcome(claim)) : measuredReduction || /\b(?:reduced|increased|improved|eliminated|saved|resolved|achieved|grew|accelerated|shortened|prevented|enabled)\b/i.test(text));
    if (affirmative) actionCount++;
    if (scope) scopeCount++;
    if (outcome) outcomeCount++;
    observations.push({ code: 'STATEMENT_INDICATORS', message: `Text indicators: completed action ${affirmative ? 'present' : 'not established'}; concrete scope ${scope ? 'present' : 'not established'}; achieved outcome ${outcome ? 'stated' : 'not established'}.`, evidence: [statement.quote] });
    if (readinessActions && claims.some(hasMeasurableDetail)) observations.push({ code: 'MEASURABLE_DETAIL', message: 'An affirmative activity clause contains a numeric or written-number pattern describing work scale, an amount or a measurement. This is not verification of the claim or an achieved outcome.', evidence: [statement.quote] });
    if (aspiration) observations.push({ code: 'TARGET_OR_PLAN', message: 'A target, learning plan, or projection is not an achieved outcome.', evidence: [statement.quote] });
    if (isPrototype) observations.push({ code: 'PROTOTYPE_SCOPE', message: 'Prototype evidence retains its stated stage and does not establish production delivery.', evidence: [statement.quote] });
    if (text.length > 350) observations.push({ code: 'LONG_STATEMENT', message: 'This statement exceeds 350 characters; review readability without inventing detail.', evidence: [statement.quote] });
  }
  return { total, actionPercent: total ? 100 * actionCount / total : null, scopePercent: total ? 100 * scopeCount / total : null, outcomePercent: total ? 100 * outcomeCount / total : null, observations };
}
