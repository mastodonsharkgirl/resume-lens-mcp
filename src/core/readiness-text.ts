import type { ResumeDocument } from '../types.js';
import { BULLET_PREFIX, type Statement } from './text.js';
import { openingActivity } from './readiness-language.js';

export type HeadingKind = 'activity' | 'education' | 'skills' | 'other' | 'copied';
const heading = (names: string) => new RegExp(`^\\s*(?:${names})\\s*(?::|$)`, 'i');
const headings: [HeadingKind, RegExp][] = [
  ['copied', /^\s*(?:job (?:description|requirements)|requirements copied|roles? (?:i am|I'm) exploring|technologies mentioned in roles|target job)\b/i],
  ['activity', heading('(?:professional |relevant |work |volunteer |research |academic |leadership |career )?(?:experience|projects)|(?:professional|career) background|employment(?: history| record)?|work history|internships|apprenticeships|volunteering')],
  ['education', heading('(?:education|academic (?:background|qualifications)|qualifications|training|certifications?|licenses?|licences?)(?:\\s*(?:and|&|/)\\s*(?:education|training|qualifications|certifications?|licenses?|licences?))*')],
  ['skills', heading('(?:technical |core |key |professional )?(?:skills|competencies)|technologies|tools(?:\\s*(?:and|&|/)\\s*technologies)?|skills and tools|skills & tools')],
  ['other', heading('(?:(?:professional|career|personal|executive) )?(?:summary|profile|objective)|interests|languages|awards|publications|references')],
];
export const timelineDate = /\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+(?:19|20)\d{2}\b|\b(?:19|20)\d{2}\s*(?:[-–—]|to)\s*(?:(?:19|20)\d{2}|present|current)\b|\b(?:0?[1-9]|1[0-2])[/.](?:19|20)\d{2}\b/i;

export function headingKind(text: string): HeadingKind | undefined {
  return headings.find(([, pattern]) => pattern.test(text))?.[0];
}

export function isActivityHeader(text: string, bullet = BULLET_PREFIX.test(text) || /^\s*[-•*]/.test(text)): boolean {
  if (bullet) return false;
  if (/[|]/.test(text)) return true;
  if (/^\s*(?:in|during|since|until|from|by|on|between)\b/.test(text)) return false;
  // Short title/company lines are headers, not sentence continuations. This
  // remains a finite presentation heuristic; ambiguous layouts need review.
  const roleTitle = /\b(?:engineer|analyst|manager|consultant|assistant|specialist|coordinator|nurse|teacher|developer|officer|director|supervisor|technician|electrician|apprentice|chef|operator|mechanic)\b/i.test(text);
  if (timelineDate.test(text) && (!openingActivity(text).action || roleTitle && !/[.!?;]$/.test(text.trim()))) return true;
  return /^\s*\p{Lu}/u.test(text) && text.trim().split(/\s+/).length <= 12 && !/[.!?;]$/.test(text.trim()) &&
    !/\b(?:for|with|using|across|within|by|of|to)\b/i.test(text) && (!openingActivity(text).action || roleTitle);
}

/** Rejoin soft-wrapped bullets only for readiness; legacy evidence stays intact. */
export function readinessStatements(document: ResumeDocument, list: Statement[]): Statement[] {
  const result: Statement[] = [];
  let lastLine = 0;
  for (const statement of list) {
    const previous = result.at(-1);
    if (previous?.bullet && !statement.bullet && statement.quote.line === lastLine + 1 &&
      !headingKind(statement.quote.text) && !isActivityHeader(statement.quote.text)) {
      previous.quote = { ...previous.quote, end: statement.quote.end, text: document.text.slice(previous.quote.start, statement.quote.end) };
    } else result.push({ ...statement, quote: { ...statement.quote } });
    lastLine = statement.quote.line ?? lastLine;
  }
  return result;
}
