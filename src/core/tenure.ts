import type { Quote } from '../types.js';

interface Range { earliest: number; latest: number }
interface Interval { start: Range; end: Range }
export interface Tenure { lower: number; upper: number; dated: number; invalid: boolean; explanation: string }
const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const unit = '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';
const token = `(?:\\d{1,2}(?:st|nd|rd|th)?\\s+${unit}\\.?\\s+\\d{4}|${unit}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}|${unit}\\.?\\s+\\d{4}|\\d{4}-\\d{2}(?:-\\d{2})?|\\d{4}|Present|Current|Now)`;
const datePattern = new RegExp(`(${token})\\s*(?:[-–—]|to|through)\\s*(${token})`, 'gi');
const YEAR_MS = 365.2425 * 24 * 60 * 60 * 1000;
/** Date objects are exact source slices; dates of records are not work intervals. */
export function activityDates(quote: Quote): Quote[] {
  return [...quote.text.matchAll(datePattern)].filter(match => {
    const before = quote.text.slice(0, match.index).slice(-100);
    return !/\b(?:records?|data|documents?|invoices?|transactions?|results?|logs?|entries|samples?)\s+(?:dated|from|for|covering|between|spanning)\s*$/i.test(before);
  }).map(match => ({ ...quote, start: quote.start + match.index!, end: quote.start + match.index! + match[0].length, text: match[0] }));
}
function dateRange(value: string, asOf: number): Range | undefined {
  if (/^(?:present|current|now)$/i.test(value)) return { earliest: asOf, latest: asOf };
  if (/^\d{4}$/.test(value)) {
    const year = Number(value); return { earliest: Date.UTC(year, 0, 1), latest: Date.UTC(year, 11, 31) };
  }
  const iso = value.match(/^(\d{4})-(\d{2})(?:-(\d{2}))?$/);
  if (iso) {
    const year = Number(iso[1]), month = Number(iso[2]) - 1, day = Number(iso[3] ?? 1);
    if (month < 0 || month > 11 || day < 1 || day > new Date(Date.UTC(year, month + 1, 0)).getUTCDate()) return undefined;
    const point = Date.UTC(year, month, day); return { earliest: point, latest: point };
  }
  const written = value.match(/^(?:(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+)\.?|([A-Za-z]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?)\s+(\d{4})$/i);
  if (written) {
    const day = Number(written[1] ?? written[4]);
    const month = months.indexOf((written[2] ?? written[3])!.slice(0, 3).toLowerCase());
    const year = Number(written[5]);
    if (month < 0 || day < 1 || day > new Date(Date.UTC(year, month + 1, 0)).getUTCDate()) return undefined;
    const point = Date.UTC(year, month, day); return { earliest: point, latest: point };
  }
  const named = value.match(/^([A-Za-z]+)\.?\s+(\d{4})$/);
  if (!named) return undefined;
  const month = months.indexOf(named[1]!.slice(0, 3).toLowerCase());
  if (month < 0) return undefined;
  // Month-precision dates use elapsed first-of-month boundaries, disclosed in the explanation.
  const point = Date.UTC(Number(named[2]), month, 1); return { earliest: point, latest: point };
}
function union(intervals: [number, number][]): number {
  const sorted = intervals.filter(([s, e]) => e > s).sort((a, b) => a[0] - b[0]);
  let result = 0, start = 0, end = 0;
  for (const [s, e] of sorted) {
    if (s > end) { result += end - start; start = s; end = e; } else end = Math.max(end, e);
  }
  return (result + end - start) / YEAR_MS;
}
export function tenure(quotes: Quote[], asOf: string): Tenure {
  const now = Date.parse(`${asOf}T00:00:00.000Z`);
  const intervals: Interval[] = [];
  let invalid = false;
  for (const quote of quotes) {
    for (const match of quote.text.matchAll(datePattern)) {
      const start = dateRange(match[1]!, now), end = dateRange(match[2]!, now);
      if (!start || !end || start.earliest > end.latest || start.earliest > now || end.earliest > now) { invalid = true; continue; }
      intervals.push({ start, end: { earliest: Math.min(end.earliest, now), latest: Math.min(end.latest, now) } });
    }
  }
  const lower = union(intervals.map(i => [i.start.latest, i.end.earliest]));
  const upper = union(intervals.map(i => [i.start.earliest, i.end.latest]));
  return { lower, upper, dated: intervals.length, invalid,
    explanation: intervals.length ? `${invalid ? 'Invalid, reversed, or future activity date ranges were also found and require correction. Remaining valid intervals alone: ' : ''}Qualifying dated statements document ${lower.toFixed(1)}–${upper.toFixed(1)} elapsed years after merging overlaps. Month dates use first-of-month boundaries; year-only dates retain conservative bounds. Present is frozen at ${asOf}.`
      : 'Activity dates are missing or invalid; total employment dates are not assigned to undated activities.' };
}
