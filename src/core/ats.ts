import type { AtsAssessment, AtsCheck, JobMatchAssessment, Requirement, RequirementModel, ResumeDocument, WritingReview } from '../types.js';
import type { createEvidenceContext } from './evidence.js';
import { evidenceDenialApplies } from './evidence.js';
import { predicateRelevant } from './scoped-claim.js';
import { BULLET_PREFIX, normalize, type Statement } from './text.js';
import { headingKind, isActivityHeader, timelineDate, type HeadingKind } from './readiness-text.js';

export const ATS_RUBRIC = 'ats-1.2.0';
export const MATCH_RUBRIC = 'match-1.5.0';
const ratio = (value: number | null) => Math.max(0, Math.min(1, (value ?? 0) / 100));
const round = (value: number) => Math.round(value * 100) / 100;
const email = /\b[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9.-]*[A-Z0-9])?\.[A-Z]{2,}\b/i;
interface Line { text: string; kind: HeadingKind | undefined }
function sectionContents(lines: Line[]) {
  const collected = { activity: [] as string[], education: [] as string[], skills: [] as string[] };
  let active: keyof typeof collected | undefined;
  for (const line of lines) {
    if (line.kind) {
      active = line.kind in collected ? line.kind as keyof typeof collected : undefined;
      if (active && line.text.includes(':')) collected[active].push(line.text.slice(line.text.indexOf(':') + 1));
    } else if (active) collected[active].push(line.text);
  }
  return { activity: collected.activity.join('\n'), education: collected.education.join('\n'), skills: collected.skills.join('\n') };
}

function activityTimelines(lines: Line[], writing: WritingReview): { total: number; dated: number } {
  const activityLines = new Set(writing.observations.filter(o => o.code === 'STATEMENT_INDICATORS').flatMap(o => o.evidence.flatMap(q =>
    q.line === undefined ? [] : q.text.split(/\r?\n/).map((_, index) => q.line! + index))));
  let total = 0, dated = 0, active = false, excluded = false, blank = false;
  let header: string[] = [];
  for (const [index, entry] of lines.entries()) {
    const line = entry.text;
    if (entry.kind) {
      active = false; header = []; blank = false;
      excluded = ['education', 'skills', 'copied'].includes(entry.kind);
      continue;
    }
    if (excluded) continue;
    if (!line.trim()) { blank = true; continue; }
    if (activityLines.has(index + 1)) {
      if (!active) { total++; if (timelineDate.test(header.join(' '))) dated++; }
      active = true; header = []; blank = false;
    } else if (!active || isActivityHeader(line) || blank) {
      // A role/project header may occupy several lines. A date inside a bullet
      // never dates unrelated bullets; education/skills/copied sections reset it.
      active = false; header.push(line); header = header.slice(-3); blank = false;
    }
  }
  return { total, dated };
}

function distinctWordCount(lines: Line[]): number {
  const seen = new Set<string>();
  let count = 0, copied = false;
  for (const { text: line, kind } of lines) {
    if (kind === 'copied') { copied = true; continue; }
    if (kind) copied = false;
    if (copied) continue;
    const key = normalize(line).replace(BULLET_PREFIX, '').replace(/^[-•*]\s*/, '').replace(/[.!]+$/, '');
    if (!key || seen.has(key)) continue;
    seen.add(key);
    count += (key.match(/[\p{L}\p{N}][\p{L}\p{N}+#'-]*/gu) ?? []).length;
  }
  return count;
}

/** Transparent product rubric; no inference provider and no applicant identity attributes. */
export function assessAts(document: ResumeDocument, _list: Statement[], writing: WritingReview): AtsAssessment {
  const text = document.text.normalize('NFKC');
  const lines = text.split(/\r?\n/).map(text => ({ text, kind: headingKind(text) }));
  const words = text.match(/[\p{L}\p{N}][\p{L}\p{N}+#'-]*/gu) ?? [];
  const letters = text.match(/\p{L}/gu) ?? [];
  const latin = text.match(/\p{Script=Latin}/gu)?.length ?? 0;
  const scope = document.kind !== 'text' && document.origin === 'original' ? 'file_inspected' : 'text_only';
  const checks: AtsCheck[] = [];
  const add = (id: string, category: AtsCheck['category'], label: string, weight: number, fraction: number | null, observation: string, fix: string) => {
    const earned = fraction === null ? null : round(weight * Math.max(0, Math.min(1, fraction)));
    checks.push({ id, category, label, weight, earned, status: earned === null ? 'unassessed' : earned === weight ? 'pass' : 'improve', observation, fix });
  };
  const warningCodes = new Set(document.warnings.map(w => w.code));
  const partialExtraction = warningCodes.has('OCR_NEEDED') || warningCodes.has('DOCX_EXTRACTION_WARNING');
  add('readable_text', 'parsing', 'Extractable text', 10, document.readiness === 'blocked' ? 0 : partialExtraction ? 0.5 : 1,
    partialExtraction ? 'Some source content may not have been extracted.' : 'Readable text is available to this parser.', 'Export a text-based PDF or DOCX and compare the extracted text with the original; use OCR for scanned pages.');
  const corrupt = text.match(/[\uFFFD\u0000-\u0008\u000b\u000c\u000e-\u001f]|Ã[\u0080-\u00bf]|â€|Â[\u0080-\u00bf]/g)?.length ?? 0;
  const spaced = /\b(?:[A-Za-z] ){5,}[A-Za-z]\b/.test(text);
  add('character_integrity', 'parsing', 'Readable characters', 5, corrupt || spaced ? 0 : 1,
    corrupt || spaced ? 'Replacement, encoding or widely spaced letter patterns were detected.' : 'No supported text-corruption patterns were detected.', 'Replace corrupted characters and decorative letter spacing; re-export and check the extracted text.');
  const layoutRisk = ['PDF_READING_ORDER', 'DOCX_TABLES', 'DOCX_COLUMNS', 'DOCX_TEXTBOX', 'DOCX_HEADER_CONTACT', 'DOCX_HIDDEN_TEXT'].filter(code => warningCodes.has(code));
  add('file_layout', 'parsing', 'File layout risks', 10, scope === 'text_only' ? null : layoutRisk.length ? 0 : 1,
    scope === 'text_only' ? 'The original file was not inspected; columns, tables and headers cannot be assessed from text.' : layoutRisk.length ? `Detected layout warnings: ${layoutRisk.join(', ')}.` : 'No supported layout-risk pattern was detected in the original file.',
    scope === 'text_only' ? 'Use the local PDF/DOCX edition to inspect the original file.' : 'Use a simple reading order, move contact details into the main body, and replace tables or text boxes with ordinary paragraphs.');
  // Contact candidates precede the first major section. Do not mistake outcome numbers for a phone.
  const headingStart = [...text.matchAll(/[^\r\n]+/g)].find(line => headingKind(line[0]))?.index ?? -1;
  const contact = text.slice(0, headingStart >= 0 ? headingStart : Math.min(text.length, 700));
  const hasPhone = (contact.match(/(?:\+?\d[\d ().\u2010-\u2015-]{5,}\d)/g) ?? []).some(value => {
    const digits = value.replace(/\D/g, '');
    const calendarDate = /^(?:(?:0?[1-9]|[12]\d|3[01])[./-](?:0?[1-9]|1[0-2])[./-](?:19|20)\d{2}|(?:19|20)\d{2}[./-](?:0?[1-9]|1[0-2])[./-](?:0?[1-9]|[12]\d|3[01]))$/.test(value.trim());
    return digits.length >= 7 && digits.length <= 15 && !calendarDate && !/^\d{4}\s*[-–—.]\s*\d{4}$/.test(value) && (/[+(). \u2010-\u2015-]/.test(value) || digits.length >= 10);
  });
  add('email', 'contact', 'Contact email', 5, email.test(contact) ? 1 : 0, email.test(contact) ? 'An email address was found in the opening contact area.' : 'No recognizable email was found in the opening contact area.', 'Include a readable professional email in the main body at the top.');
  add('phone', 'contact', 'Contact phone', 5, hasPhone ? 1 : 0, hasPhone ? 'A plausible phone-number pattern was found in the opening contact area.' : 'No plausible phone-number pattern was found in the opening contact area.', 'Include a contact phone with country code or conventional spacing; this checks the pattern, not whether the number works.');
  const { activity, education, skills } = sectionContents(lines);
  const populated = (value: string, minimum: number) => (value.match(/\p{L}+/gu)?.length ?? 0) >= minimum;
  const hasActivity = populated(activity, 12), hasEducation = populated(education, 3), hasSkills = populated(skills, 2);
  add('experience_section', 'structure', 'Experience or projects section', 10, hasActivity ? 1 : 0, hasActivity ? 'A recognizable populated experience, projects or equivalent section was found.' : 'No recognizable populated experience or projects section was found.', 'Use a clear Experience, Projects, Internships or equivalent heading and include the work underneath.');
  add('education_section', 'structure', 'Education or training section', 5, hasEducation ? 1 : 0, hasEducation ? 'A populated education, qualification or training section was found.' : 'No recognizable populated education or training section was found.', 'Use an Education, Training or Certifications heading for your actual qualifications. No particular degree or institution is required by this check.');
  add('skills_section', 'structure', 'Skills section', 5, hasSkills ? 1 : 0, hasSkills ? 'A populated skills or equivalent section was found.' : 'No recognizable populated skills section was found.', 'Add a Skills section listing relevant skills you actually have, without repetitions or hidden keywords.');
  const timelines = activityTimelines(lines, writing);
  add('dates', 'structure', 'Dated activity blocks', 5, timelines.total ? timelines.dated / timelines.total : 0, `${timelines.dated} of ${timelines.total} recognized activity blocks have a month/year or year-range date in their preceding header.`, 'Put consistent dates beside each experience, project or volunteering entry. Education dates do not date your work; age, gaps and recency are not graded.');
  add('substantive_detail', 'content', 'Substantive activity descriptions', 3, Math.min(writing.total / 3, 1), `${writing.total} unique substantive activity statements were recognized.`, 'Describe at least three actual tasks or project contributions with concrete context; projects and volunteering count.');
  add('action_language', 'content', 'Clear actions', 5, ratio(writing.actionPercent), 'Checks recognized activity statements for affirmative actions.', 'Start relevant statements with a clear action describing what you did; avoid filling the resume with plans or responsibilities alone.');
  add('specificity', 'content', 'Concrete context', 3, ratio(writing.scopePercent), 'Checks recognized activity statements for task context or scope.', 'Explain what you worked on, for whom, or using which methods.');
  add('outcomes', 'content', 'Stated outcomes', 5, ratio(writing.outcomePercent), 'Checks for stated achieved outcomes; numbers are optional.', 'Where true, explain what changed or what your work enabled. Do not invent metrics or treat a target as an achieved result.');
  const quantified = writing.observations.filter(o => o.code === 'MEASURABLE_DETAIL').length;
  add('quantified_detail', 'content', 'Measurable work detail', 10, writing.total ? Math.min(1, 2 * quantified / writing.total) : 0, `${quantified} of ${writing.total} unique activity statements contain recognized affirmative measurements or work scale. Digits and written numbers count; full credit starts at half of statements.`, 'Where accurate, add measurable scale or results, such as patients served, users supported, time saved or a budget. Some work is qualitative; this editorial check does not require a number in every bullet. Never invent metrics.');
  const long = writing.observations.filter(o => o.code === 'LONG_STATEMENT').length;
  add('brevity', 'content', 'Readable statement length', 4, writing.total ? 1 - long / writing.total : 0, `${long} recognized statements exceed 350 characters.`, 'Split long activity descriptions into focused, readable statements without removing relevant facts.');
  const duplicates = writing.observations.filter(o => o.code === 'DUPLICATE_STATEMENT').length;
  add('repetition', 'content', 'Distinct content', 3, writing.total ? writing.total / (writing.total + duplicates) : 0, `${duplicates} duplicate substantive statements were detected.`, 'Remove repeated bullets. Repeating skills or the job description does not create extra credit.');
  // A broad, disclosed editorial range, not a vendor upload limit or seniority inference.
  const distinctWords = distinctWordCount(lines);
  const lengthCredit = distinctWords >= 300 && distinctWords <= 1100 ? 1 : distinctWords >= 150 && distinctWords < 300 ? 0.5 : distinctWords > 1100 && distinctWords <= 1500 ? 0.7 : distinctWords > 1500 && distinctWords <= 2000 ? 0.4 : distinctWords >= 60 && distinctWords < 150 ? 0.25 : 0;
  add('length', 'content', 'Resume depth and length', 7, lengthCredit, `${words.length} total words; ${distinctWords} words after excluding repeated lines and labeled copied job descriptions. This general-resume rubric gives full length credit at 300–1,100 words.`, 'Explain relevant responsibilities, methods and contributions without padding. Concise graduate resumes, academic CVs and some regional formats may appropriately fall outside this editorial range.');
  const earnedPoints = round(checks.reduce((sum, check) => sum + (check.earned ?? 0), 0));
  const assessedWeight = checks.reduce((sum, check) => sum + (check.earned === null ? 0 : check.weight), 0);
  let status: AtsAssessment['status'] = 'scored', reason: string | null = null;
  if (document.readiness === 'blocked' || !text.trim()) { status = 'blocked'; reason = 'Readable resume text is unavailable; repair extraction before scoring.'; }
  else if (letters.length > 20 && latin / letters.length < 0.6) { status = 'unsupported_language'; reason = 'This English rubric cannot reliably assess predominantly non-Latin text.'; }
  else if (words.length < 40 || new Set(words.map(word => word.toLowerCase())).size < 20) { status = 'insufficient_text'; reason = 'Too little distinct resume content for a meaningful overall score; supply the complete resume.'; }
  else if (!hasActivity && writing.total < 2) { status = 'insufficient_text'; reason = 'No populated experience/projects section or sufficient activity descriptions were recognized; supply the complete resume.'; }
  return { rubricVersion: ATS_RUBRIC, label: 'ATS readiness', score: status === 'scored' ? Math.round(100 * earnedPoints / assessedWeight) : null,
    status, reason, scope, earnedPoints, assessedWeight, totalWeight: 100, checks,
    improvements: checks.filter(check => check.status === 'improve').sort((a, b) => (b.weight - b.earned!) - (a.weight - a.earned!)).map(check => check.fix),
    limitations: ['Resume Lens readiness is a disclosed heuristic, not an employer ATS result or a hiring probability.',
      'Weights and score bands are product choices; equivalence to Jobscan or Resume Worded has not been established.',
      'English rules can miss wording, headings and layout problems. Review deductions against the actual document.',
      scope === 'text_only' ? 'Text-only score: 90 of 100 rubric points can be assessed and are normalized to 100. Original-file formatting remains unassessed.' : 'File inspection covers supported PDF/DOCX risk patterns, not every commercial ATS parser.'] };
}

export function assessJobMatch(model: RequirementModel | undefined, context: ReturnType<typeof createEvidenceContext>, blocked: boolean): JobMatchAssessment {
  const weights: Record<Requirement['kind'], number> = { skill: 4, credential: 3, experience: 3, domain: 2, delivery: 2, availability: 1, general: 1 };
  const termCredit = (term: string, requirement: Requirement) => {
    const mentions = context.matching(term);
    const applicable = mentions.filter(statement => statement.claim.actor !== 'other' && predicateRelevant(statement.unit.predicate.kind, requirement.text));
    if (applicable.some(statement => statement.denial === 'ambiguous' || evidenceDenialApplies(requirement, statement))) return false;
    return applicable.some(statement => !statement.future && statement.denial === 'none');
  };
  const evaluate = (requirement: Requirement): { fraction: number; matched: string[]; missing: string[]; review: boolean } => {
    if (requirement.children?.length) {
      const children = requirement.children.map(evaluate);
      return { fraction: requirement.operator === 'any' ? Math.max(...children.map(c => c.fraction)) : children.reduce((sum, c) => sum + c.fraction, 0) / children.length,
        matched: children.flatMap(c => c.matched), missing: children.flatMap(c => c.missing), review: requirement.requiresReview || children.some(c => c.review) };
    }
    const terms = [...new Set(requirement.terms.filter(term => term.trim()).map(term => normalize(term)))];
    const matched = terms.filter(term => termCredit(term, requirement)), missing = terms.filter(term => !matched.includes(term));
    return { fraction: !terms.length ? 0 : requirement.operator === 'any' ? Number(matched.length > 0) : matched.length / terms.length,
      matched, missing, review: requirement.requiresReview || !terms.length || requirement.minYears !== undefined || !!requirement.scope };
  };
  const active = model?.requirements.filter(r => r.horizon === 'entry') ?? [];
  const items = active.filter(r => r.importance !== 'unclassified').map(requirement => {
    const match = evaluate(requirement);
    return { requirementId: requirement.id, weight: weights[requirement.kind] * (requirement.importance === 'required' ? 2 : 1), matchFraction: match.fraction,
      matchedTerms: match.matched, missingTerms: match.missing, needsReview: match.review };
  });
  const totalWeight = items.reduce((sum, item) => sum + item.weight, 0);
  const matchedWeight = items.reduce((sum, item) => sum + item.weight * item.matchFraction, 0);
  const unclassified = active.filter(r => r.importance === 'unclassified').length;
  const status: JobMatchAssessment['status'] = blocked ? 'blocked' : !model ? 'no_jd' : !totalWeight ? 'needs_review' : model.reviewed && !unclassified && !items.some(i => i.needsReview) ? 'scored' : 'draft';
  return { rubricVersion: MATCH_RUBRIC, label: 'Job match', score: ['scored', 'draft'].includes(status) ? Math.round(100 * matchedWeight / totalWeight) : null,
    status, matchedWeight: round(matchedWeight), totalWeight, reviewed: model?.reviewed ?? false, items,
    limitations: ['Weighted keyword alignment to classified JD qualifications, distinct from demonstrated evidence coverage and readiness.',
      ...(unclassified ? [`${unclassified} unclassified JD clauses are excluded from this draft score; review them to distinguish background text from additional requirements.`] : []),
      'A matching keyword does not verify duration, credentials or specialist scope. Read the evidence gaps before relying on the match.',
      'Required/preferred interpretation and unfamiliar phrases need review. Future-learning clauses do not contribute.',
      'This published heuristic is not calibrated to an employer or commercial checker.'] };
}
