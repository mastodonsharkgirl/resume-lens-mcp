import type { Analysis, Comparison, Coverage, EvidenceStatus, Quote, RequirementResult } from '../types.js';
import { renderDiagnostics } from './diagnostics.js';

// Source content is only inserted into HTML text nodes after escaping. No source
// string becomes markup, a style, an element ID, or a resource URL.
function escape(value: unknown): string {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]!);
}

const statusLabels: Record<EvidenceStatus, string> = {
  supported: 'Supported', partial: 'Partial', mentioned_only: 'Mentioned only', adjacent: 'Adjacent',
  not_evidenced: 'Not evidenced', conflicts: 'Conflicts', needs_review: 'Needs review',
};
const statusTones: Record<EvidenceStatus, string> = {
  supported: 'positive', partial: 'review', mentioned_only: 'neutral', adjacent: 'neutral',
  not_evidenced: 'gap', conflicts: 'gap', needs_review: 'review',
};
function badge(status: EvidenceStatus): string {
  return `<span class="badge ${statusTones[status] ?? 'neutral'}">${escape(statusLabels[status] ?? status)}</span>`;
}
function number(value: number): string { return Number.isInteger(value) ? String(value) : value.toFixed(1); }
function percent(value: number | null): string {
  return value === null || !Number.isFinite(value) ? 'Unavailable' : `${number(value)}%`;
}
function quotes(items: Quote[], label: string): string {
  return items.map(item => {
    const locator = [item.page === undefined ? '' : `Page ${item.page}`, item.line === undefined ? '' : `Line ${item.line}`,
      `Characters ${item.start}–${item.end} (end exclusive)`].filter(Boolean).join(' · ');
    return `<figure class="quote"><figcaption>${escape(label)} <span>${escape(locator)}</span></figcaption><blockquote>${escape(item.text)}</blockquote></figure>`;
  }).join('');
}
function heading(kicker: string, title: string, description = ''): string {
  return `<div class="section-heading"><span class="eyebrow">${escape(kicker)}</span><h2>${escape(title)}</h2>${description ? `<p>${escape(description)}</p>` : ''}</div>`;
}
function empty(message: string): string { return `<p class="empty">${escape(message)}</p>`; }
function coverageCard(label: string, coverage: Coverage): string {
  return `<article class="metric"><h3>${escape(label)}</h3><p class="metric-value ${coverage.percent === null ? 'unavailable' : ''}">${escape(percent(coverage.percent))}</p>
    <p>${coverage.percent === null ? 'No percentage is available for this category.' : `${escape(coverage.supported)} of ${escape(coverage.total)} groups fully supported`}</p>
    ${coverage.total > 0 ? `<p class="detail">${escape(coverage.unresolved)} unresolved · partial evidence earns no completion credit</p>` : ''}</article>`;
}
function statusSummary(results: RequirementResult[]): string {
  if (!results.length) return '';
  const counts = new Map<EvidenceStatus, number>();
  for (const result of results) counts.set(result.status, (counts.get(result.status) ?? 0) + 1);
  return `<div class="status-summary" aria-label="Requirement status counts">${[...counts].map(([status, count]) =>
    `<span>${escape(statusLabels[status] ?? status)} <strong>${escape(count)}</strong></span>`).join('')}</div>`;
}
function resultCard(result: RequirementResult, nested = false): string {
  const requirement = result.requirement;
  const tags = [requirement.kind, requirement.operator === 'any' ? 'Any listed alternative' : 'All listed conditions',
    requirement.critical ? 'Critical requirement' : '', requirement.horizon === 'future' ? 'Future learning' : '',
    requirement.importance === 'unclassified' ? 'Importance unclassified' : '',
    requirement.requiresReview ? 'Interpretation needs review' : '',
    requirement.minYears === undefined ? '' : `Minimum duration: ${requirement.minYears} years`, requirement.scope ?? ''].filter(Boolean);
  return `<article class="evidence-card${nested ? ' child-card' : ''}"><div class="card-heading"><h3>${escape(requirement.text)}</h3>${badge(result.status)}</div>
    <p class="tags">${tags.map(escape).join(' · ')}</p>
    <p>${escape(result.explanation)}</p>
    <p class="provenance-label">${result.origin === 'host_model' ? 'Host model interpretation · source checked · not human confirmation' : result.origin === 'user_review' ? 'User-reviewed evidence decision' : 'Rule-derived evidence decision'} · Requirement ${escape(requirement.id)}</p>
    ${quotes([requirement.source], 'Job description source')}
    ${result.evidence.length ? quotes(result.evidence, 'Resume evidence') : empty('No supporting resume quotation is recorded for this result.')}
    ${result.children?.length ? `<div class="children"><h4>Individual conditions</h4>${result.children.map(child => resultCard(child, true)).join('')}</div>` : ''}
    </article>`;
}

const styles = `
:root{color-scheme:light;--ink:#172a32;--muted:#52656d;--paper:#f5f5ef;--line:#d9e0dc;--teal:#126457;--gold:#8a5915;--red:#9f3d31}
*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:var(--paper);color:var(--ink);font:15px/1.65 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
a{color:var(--teal);text-underline-offset:4px}a:focus-visible{outline:3px solid var(--gold);outline-offset:4px}h1,h2,h3,h4,p{margin:0}h1,h2,h3,h4{line-height:1.25}h1{font-size:clamp(28px,4vw,46px);letter-spacing:-1.5px;font-weight:650;overflow-wrap:anywhere}h2{font-size:26px;letter-spacing:-.7px}h3{font-size:17px}h4{font-size:14px}p+p{margin-top:10px}
.wrap{width:min(1120px,calc(100% - 64px));margin:auto}.masthead{border-bottom:1px solid var(--line);padding:25px 0;display:flex;justify-content:space-between;gap:20px;align-items:center}.brand{font-size:18px;font-weight:750;letter-spacing:-.4px}.brand-mark{display:inline-block;width:12px;height:12px;border:3px solid var(--teal);border-radius:50%;margin-right:10px}.masthead>p{font-size:12px;color:var(--muted);text-transform:uppercase;letter-spacing:1.1px}.hero{padding:46px 0 30px;display:grid;grid-template-columns:1fr auto;gap:32px;align-items:start}.eyebrow{display:block;color:var(--teal);text-transform:uppercase;font-size:11px;letter-spacing:1.7px;font-weight:750;margin-bottom:10px}.hero .subtitle{color:var(--muted);font-size:17px;max-width:720px;margin-top:16px}.hero-meta{border-left:1px solid var(--line);padding-left:25px;max-width:240px;font-size:12px;color:var(--muted);overflow-wrap:anywhere}.hero-meta strong{color:var(--ink);display:block;font-size:13px;margin-bottom:10px}.hero-meta strong:last-child{margin-bottom:0}
.banner{padding:20px 24px;border:1px solid #dfcda9;background:#fff7e8;border-radius:12px;margin-bottom:22px}.banner strong{display:block;color:#78470c;font-size:17px;margin-bottom:4px}.banner.blocked{border-color:#e0b9b2;background:#fff2ef}.banner.blocked strong{color:var(--red)}.banner p{color:#624f33;font-size:14px}.nav{display:flex;flex-wrap:wrap;gap:8px 22px;padding:0 0 30px;font-size:13px}.nav a{text-decoration:none;border-bottom:1px solid #9eb8af}
main>section{padding:32px 0;border-top:1px solid var(--line)}.section-heading{max-width:760px;margin-bottom:22px}.section-heading p{color:var(--muted);margin-top:10px}.section-heading .eyebrow{font-size:10px}.metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}.metric{background:#fff;border:1px solid var(--line);border-radius:14px;padding:26px}.metric h3{color:var(--muted);font-size:14px;font-weight:600}.metric-value{font-size:48px;letter-spacing:-2px;line-height:1.15;font-weight:650;margin:13px 0 9px;color:var(--teal)}.metric-value.unavailable{font-size:30px;letter-spacing:-1px;color:var(--muted)}.metric p:not(.metric-value){font-size:13px;color:var(--muted)}.metric .detail{font-size:12px!important;margin-top:8px}.weighted{display:flex;gap:20px;justify-content:space-between;align-items:center;padding:20px 2px 0}.weighted p{font-size:13px;color:var(--muted);max-width:760px}.weighted strong{white-space:nowrap;font-size:23px;font-weight:600}.status-summary{display:flex;flex-wrap:wrap;gap:9px;margin-bottom:18px}.status-summary>span{font-size:12px;padding:5px 10px;border:1px solid var(--line);border-radius:6px;color:var(--muted)}.status-summary strong{margin-left:5px;color:var(--ink)}
.readiness-grid{display:grid;grid-template-columns:1fr 1fr;gap:18px}.readiness-card{background:#fff;border:1px solid var(--line);border-radius:12px;padding:22px}.readiness-card h3{margin-bottom:10px}.readiness-card dl{display:grid;grid-template-columns:1fr auto;gap:8px;font-size:13px}.readiness-card dt{color:var(--muted)}.readiness-card dd{margin:0;font-weight:600}.warnings{padding-left:20px;margin:0;font-size:14px}.warnings li+li{margin-top:10px}.warning-code{font-size:11px;font-weight:700;color:var(--gold);letter-spacing:.4px;display:block}.empty{padding:18px 20px;border:1px dashed #cbd5cf;border-radius:10px;color:var(--muted);font-size:14px;background:#fafbf8}.gap-list{list-style:none;margin:0;padding:0;display:grid;gap:12px}.gap-list li{border-left:3px solid #b87d59;background:#fff;border-radius:0 10px 10px 0;padding:18px 21px}.gap-list .card-heading{margin-bottom:8px}.gap-list p{font-size:14px;color:var(--muted)}
.evidence-list{display:grid;gap:18px}.evidence-card{background:#fff;border:1px solid var(--line);border-radius:14px;padding:25px}.card-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:18px}.card-heading h3{overflow-wrap:anywhere;max-width:780px}.badge{font-size:11px;font-weight:650;border-radius:5px;padding:4px 9px;white-space:nowrap;line-height:1.6}.positive{color:#125d4f;background:#e3f2e9}.review{color:#80510c;background:#fff0d2}.neutral{color:#53636d;background:#edf1f3}.gap{color:#943c30;background:#fdece7}.tags{font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.4px;margin:11px 0 13px}.evidence-card>p:not(.tags):not(.provenance-label){font-size:14px}.provenance-label{font-size:11px;color:var(--muted);margin:13px 0}.quote{margin:14px 0 0;padding:14px 16px;background:#f4f7f4;border-left:2px solid #b9cdc3;border-radius:0 6px 6px 0}.quote figcaption{font-size:10px;letter-spacing:.4px;font-weight:700;color:var(--teal);text-transform:uppercase;margin-bottom:7px}.quote figcaption span{display:block;font-size:10px;font-weight:400;letter-spacing:0;color:var(--muted);text-transform:none;margin-top:3px}.quote blockquote{margin:0;font-size:13px;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.7}.children{border-top:1px solid var(--line);margin-top:20px;padding-top:18px}.children>h4{margin-bottom:14px;color:var(--muted)}.child-card{background:#fbfcf9;padding:18px;border-radius:8px;margin-top:12px}.child-card .card-heading h3{font-size:15px}
.writing-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-bottom:20px}.writing-metrics .metric{padding:21px}.writing-metrics .metric-value{font-size:33px;letter-spacing:-1px}.observation{border-top:1px solid var(--line);padding:20px 0}.observation:last-child{padding-bottom:0}.observation>p{font-size:14px}.subheading{margin:24px 0 14px;font-size:18px}.provenance{display:grid;grid-template-columns:minmax(130px,190px) 1fr;gap:10px 24px;font-size:13px;margin:0}.provenance dt{color:var(--muted)}.provenance dd{margin:0;overflow-wrap:anywhere}.mono{font:12px/1.6 ui-monospace,SFMono-Regular,Consolas,monospace}.limitations{padding-left:20px;color:var(--muted);font-size:14px}.limitations li+li{margin-top:8px}.footer{border-top:1px solid var(--line);margin-top:28px;padding:25px 0 35px;color:var(--muted);font-size:12px;display:flex;gap:25px;justify-content:space-between}.footer p{max-width:760px}.comparison-table-wrap{overflow-x:auto;border:1px solid var(--line);border-radius:12px;background:#fff}.comparison-table{width:100%;border-collapse:collapse;font-size:14px;text-align:left}.comparison-table th{font-size:11px;text-transform:uppercase;letter-spacing:.6px;color:var(--muted);padding:15px 18px;background:#edf2ed}.comparison-table td{padding:18px;border-top:1px solid var(--line);vertical-align:top;overflow-wrap:anywhere}.comparison-table td:first-child{min-width:180px}.small-note{font-size:12px;color:var(--muted);margin-top:14px}.metric-value .small-note{letter-spacing:normal;margin-left:8px;font-weight:400;white-space:nowrap}
@media(max-width:700px){.wrap{width:calc(100% - 32px)}.masthead{padding:19px 0}.masthead>p{font-size:10px;max-width:130px;text-align:right}.hero{grid-template-columns:1fr;padding:30px 0 24px;gap:22px}.hero-meta{display:flex;flex-wrap:wrap;gap:8px 20px;max-width:none;border-left:0;border-top:1px solid var(--line);padding:15px 0 0}.hero-meta>div{min-width:120px}.hero-meta strong{margin:0}.hero .subtitle{font-size:15px}h1{letter-spacing:-1px}h2{font-size:23px}.nav{gap:10px 18px}.metrics,.readiness-grid{grid-template-columns:1fr}.metric{padding:22px}.weighted{align-items:flex-start;flex-direction:column;gap:8px}.weighted strong{order:-1}.card-heading{flex-direction:column;gap:10px}.evidence-card{padding:20px}.writing-metrics{grid-template-columns:1fr}.writing-metrics .metric{display:grid;grid-template-columns:1fr auto;gap:6px 15px}.writing-metrics .metric-value{grid-row:1/3;grid-column:2;margin:0}.provenance{grid-template-columns:1fr;gap:2px}.provenance dd{margin-bottom:12px}.footer{flex-direction:column;gap:10px}.banner{padding:18px}main>section{padding:27px 0}.quote{padding:12px}.comparison-table th,.comparison-table td{padding:12px}}
.weighted p strong{font-size:inherit;white-space:normal}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
@media print{@page{margin:16mm}body{background:#fff;font-size:10pt}.wrap{width:100%}.masthead{padding:0 0 12px}.hero{padding:22px 0}.hero h1{font-size:28pt}.hero .subtitle{font-size:11pt}.nav{display:none}main>section{padding:22px 0}h2{font-size:17pt}h3{font-size:12pt}.metric-value{font-size:29pt}.metric,.readiness-card,.evidence-card,.gap-list li,.quote,.banner,.observation{break-inside:avoid;box-shadow:none}.section-heading{break-after:avoid}.evidence-card{padding:16px}.metric{padding:17px}.quote blockquote{font-size:9pt}.provenance{font-size:9pt}.footer{font-size:8pt}.badge,.quote,.metric,.banner{-webkit-print-color-adjust:exact;print-color-adjust:exact}.comparison-table-wrap{overflow:visible}.comparison-table th{display:table-cell}.comparison-table tr{break-inside:avoid}a{color:inherit;text-decoration:none}}
`;

function shell(title: string, body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><title>${escape(title)} · Resume Lens</title><style>${styles}</style></head><body><div class="wrap"><header class="masthead"><p class="brand"><span class="brand-mark" aria-hidden="true"></span>Resume Lens</p><p>Evidence before impressions</p></header>${body}<footer class="footer"><p>Resume Lens reviews documented evidence. Coverage is not a hiring prediction or an employer's screening score. A quotation proves what the document says, not that the statement is independently true.</p><p>Self-contained report · no scripts</p></footer></div></body></html>`;
}

export function renderHtml(analysis: Analysis): string {
  const { document, model, coverage, writing } = analysis;
  const required = analysis.results.filter(result => result.requirement.importance === 'required' && result.requirement.horizon === 'entry');
  const preferred = analysis.results.filter(result => result.requirement.importance === 'preferred' && result.requirement.horizon === 'entry');
  const outside = analysis.results.filter(result => result.requirement.horizon === 'future' || result.requirement.importance === 'unclassified');
  const gaps = required.filter(result => result.status !== 'supported');
  const draft = analysis.state === 'draft' || !analysis.textReviewed || (model !== undefined && !model.reviewed);
  const stateTitles: Record<Analysis['state'], string> = {
    blocked: 'Extraction needs attention before role coverage can be assessed.', draft: 'Review the source text and requirement interpretation before relying on these results.',
    required_evidence_incomplete: 'Some required groups do not yet have full documented support.',
    all_required_evidenced: 'All active required groups have documented support under this rubric.',
    no_jd: 'Your resume-only ATS-readiness assessment. Add a job description for a separate job-match score.',
  };
  const readinessLabels = { ready: 'Ready for evidence review', review_needed: 'Review needed', blocked: 'Blocked' };
  const warnings = [...analysis.warnings, ...document.warnings, ...(model?.warnings ?? [])]
    .filter((warning, index, all) => all.findIndex(other => other.code === warning.code && other.message === warning.message) === index);
  const sourceRows: [string, string][] = [
    ['Analysis ID', analysis.id], ['As-of date', analysis.asOf], ['Rubric', analysis.rubricVersion], ['Schema', analysis.schemaVersion],
    ['Document', document.name], ['Document kind', document.kind.toUpperCase()],
    ['Text provenance', document.origin === 'corrected' ? 'Corrected source text' : 'Original extracted text'], ['Document hash', document.hash],
    ...(document.originalHash ? [['Original document hash', document.originalHash] as [string, string]] : []),
    ['Text review', analysis.textReviewed ? 'Confirmed' : 'Not confirmed'],
    ['Requirement review', model ? model.reviewed ? 'Confirmed' : 'Not confirmed' : 'No job description'],
    ...(model ? [['Requirement model ID', model.id], ['Requirement model hash', model.hash], ['Job description hash', model.jdHash]] as [string, string][] : []),
  ];
  const body = `<div class="hero"><div><span class="eyebrow">Resume score and practical fixes</span><h1>${escape(document.name)}</h1><p class="subtitle">${escape(stateTitles[analysis.state] ?? analysis.state)}</p></div><aside class="hero-meta"><div>As of<strong>${escape(analysis.asOf)}</strong></div><div>ATS rubric<strong>${escape(analysis.ats.rubricVersion)}</strong></div></aside></div>
    ${draft ? '<div class="banner"><strong>Draft · provisional results</strong><p>Extraction, requirement interpretation or evidence still needs review. Check the unresolved items below before relying on these percentages.</p></div>' : ''}
    ${analysis.state === 'blocked' ? '<div class="banner blocked"><strong>Extraction blocked</strong><p>Resolve the document issue before assessing role coverage. Unavailable coverage is not a zero score.</p></div>' : ''}
    <nav class="nav" aria-label="Report sections"><a href="#ats-score">ATS score</a><a href="#score-checks">Score breakdown</a><a href="#length-balance">Length and balance</a><a href="#proofreading">Proofreading</a><a href="#parser-preview">Parser preview</a><a href="#keyword-diagnostics">Keywords</a><a href="#readiness">Source checks</a><a href="#coverage">Evidence coverage</a><a href="#required-gaps">Required gaps</a><a href="#provenance">Provenance</a></nav>
    <main>
    <section id="ats-score">${heading('Your scores', 'ATS readiness and job match', 'Readiness checks your resume structure, readable content and writing signals. Job match measures weighted keyword alignment to the supplied role. Neither is an employer score or a hiring prediction.')}
      <div class="metrics"><article class="metric"><h3>ATS readiness</h3><p class="metric-value${analysis.ats.score === null ? ' unavailable' : ''}">${analysis.ats.score === null ? 'Unable to score' : `${escape(analysis.ats.score)}<span class="small-note"> / 100</span>`}</p>
      <p>${analysis.ats.scope === 'text_only' ? 'Text-only assessment · original file layout unassessed' : 'Original file inspected for supported layout risks'}</p><p>${escape(analysis.ats.earnedPoints)} points earned from ${escape(analysis.ats.assessedWeight)} assessed points, normalized to 100.</p>${analysis.ats.reason ? `<p>${escape(analysis.ats.reason)}</p>` : ''}</article>
      <article class="metric"><h3>Job match</h3><p class="metric-value${analysis.jobMatch.score === null ? ' unavailable' : ''}">${analysis.jobMatch.score === null ? 'Unavailable' : `${escape(analysis.jobMatch.score)}<span class="small-note"> / 100</span>`}</p><p>${analysis.jobMatch.status === 'no_jd' ? 'Optional: add a job description to measure role alignment.' : `Status: ${escape(analysis.jobMatch.status)}. Matching keywords do not verify qualifications or experience.`}</p><p>Different commercial checkers use different scales; numerical equivalence has not been established.</p></article></div>
      <h3 style="margin-top:24px">Highest-priority fixes</h3>${analysis.ats.improvements.length ? `<ol class="warnings">${analysis.ats.improvements.slice(0, 5).map(fix => `<li>${escape(fix)}</li>`).join('')}</ol>` : '<p class="small-note">No scored deductions were recorded. Check unassessed items and limitations below.</p>'}
    </section>
    <section id="score-checks">${heading('Understand the number', 'Points earned and practical fixes', 'Every deduction follows the published rubric. Unassessed checks are excluded from the denominator rather than treated as passes.')}
      <div class="evidence-list">${analysis.ats.checks.map(check => `<article class="readiness-card"><div class="card-heading"><h3>${escape(check.label)}</h3><strong>${check.earned === null ? 'Unassessed' : `${escape(check.earned)} / ${escape(check.weight)}`}</strong></div><p>${escape(check.observation)}</p>${check.status !== 'pass' ? `<p class="small-note">${escape(check.fix)}</p>` : ''}</article>`).join('')}</div>
      <ul class="limitations">${analysis.ats.limitations.map(text => `<li>${escape(text)}</li>`).join('')}</ul>
    </section>
    ${renderDiagnostics(analysis.diagnostics)}
    <section id="readiness">${heading('01 · Source review', 'Document readiness', 'Readiness describes the input and review state. It does not contribute to coverage.')}
      <div class="readiness-grid"><article class="readiness-card"><h3>${escape(readinessLabels[analysis.readiness])}</h3><dl><dt>Source text reviewed</dt><dd>${analysis.textReviewed ? 'Yes' : 'No'}</dd><dt>Requirements reviewed</dt><dd>${model ? model.reviewed ? 'Yes' : 'No' : 'No JD'}</dd><dt>Extracted characters</dt><dd>${escape(document.stats.characters)}</dd>${document.stats.pages === undefined ? '' : `<dt>PDF pages</dt><dd>${escape(document.stats.pages)}</dd>`}</dl></article>
      <article class="readiness-card"><h3>Extraction and review notes</h3>${warnings.length ? `<ul class="warnings">${warnings.map(warning => `<li><span class="warning-code">${escape(warning.code)}</span>${escape(warning.message)}</li>`).join('')}</ul>` : '<p class="small-note">No warnings were recorded. This is not independent verification of the source claims.</p>'}</article></div>
    </section>
    <section id="coverage">${heading('02 · Role coverage', 'Required and preferred, separately', 'Only fully supported entry groups receive completion credit. A preferred qualification cannot make up for missing required evidence.')}
      <div class="metrics">${coverageCard('Required evidence coverage', coverage.required)}${coverageCard('Preferred evidence coverage', coverage.preferred)}</div>
      ${coverage.weightedPercent !== null ? `<div class="weighted"><p><strong class="small-note">Secondary weighted coverage</strong><br>Required groups carry weight 2; preferred groups carry weight 1. Read this only alongside the required gaps below.</p><strong>${escape(percent(coverage.weightedPercent))}</strong></div>` : '<p class="small-note">Secondary weighted coverage: Unavailable. It requires a reviewed requirement model and at least one active required group.</p>'}
    </section>
    <section id="required-gaps">${heading('03 · Review priorities', 'Required evidence still incomplete', 'These items remain visible regardless of preferred coverage or writing quality.')}
      ${gaps.length ? `<ul class="gap-list">${gaps.map(result => `<li><div class="card-heading"><h3>${escape(result.requirement.text)}</h3>${badge(result.status)}</div><p>${escape(result.explanation)}</p></li>`).join('')}</ul>` : empty(!model ? 'No job description: required gaps cannot be assessed.' : analysis.state === 'blocked' ? 'Extraction is blocked: required gaps cannot be assessed reliably.' : required.length ? 'No incomplete required groups were recorded. This does not verify eligibility or future hiring outcomes.' : 'No active required groups are available for assessment.')}
    </section>
    <section id="required-evidence">${heading('04 · Traceable assessment', 'Required evidence', 'Every result retains the job-description source, any resume quotation, and the origin of the decision.')}${statusSummary(required)}<div class="evidence-list">${required.length ? required.map(result => resultCard(result)).join('') : empty('No active required evidence results.')}</div></section>
    <section id="preferred-evidence">${heading('05 · Additional qualifications', 'Preferred evidence')}${statusSummary(preferred)}<div class="evidence-list">${preferred.length ? preferred.map(result => resultCard(result)).join('') : empty('No active preferred evidence results.')}</div></section>
    <section id="outside-coverage">${heading('06 · Interpretation boundaries', 'Outside entry coverage', 'Future learning and unclassified requirements stay visible but do not enter confirmed entry denominators.')}
      <div class="evidence-list">${outside.length ? outside.map(result => resultCard(result)).join('') : empty('No future or unclassified requirement results.')}</div>
      ${model?.excluded.length ? `<h3 class="subheading">Excluded job-description statements</h3>${model.excluded.map(item => `<article class="observation"><p>${escape(item.reason)}</p>${quotes([item.source], 'Excluded JD source')}</article>`).join('')}` : ''}
    </section>
    <section id="writing">${heading('07 · Communication quality', 'Writing observations', `Indicators across ${writing.total} unique substantive statements. These observations do not change requirement coverage; numerical metrics are optional.`)}
      <div class="writing-metrics">${[['Action indicator', writing.actionPercent], ['Concrete scope indicator', writing.scopePercent], ['Achieved outcome indicator', writing.outcomePercent]].map(([label, value]) => `<article class="metric"><h3>${escape(label)}</h3><p class="metric-value${value === null ? ' unavailable' : ''}">${escape(percent(value as number | null))}</p><p>Share of assessed statements</p></article>`).join('')}</div>
      ${writing.observations.length ? writing.observations.map(observation => `<article class="observation"><span class="eyebrow">${escape(observation.code)}</span><p>${escape(observation.message)}</p>${quotes(observation.evidence, 'Writing evidence')}</article>`).join('') : empty('No writing observations were recorded.')}
    </section>
    <section id="provenance">${heading('08 · Reproducibility', 'Source and review provenance', 'Character offsets refer to the frozen source text. End offsets are exclusive; page and line locations appear only when supplied by extraction.')}
      <dl class="provenance">${sourceRows.map(([label, value]) => `<dt>${escape(label)}</dt><dd${label.includes('hash') || label.includes('ID') ? ' class="mono"' : ''}>${escape(value)}</dd>`).join('')}</dl>
      <p class="small-note">This file includes source excerpts. Share it only with people who should see those excerpts. The report itself makes no network requests.</p>
    </section>
    <section id="limitations">${heading('09 · What this means', 'Limits of the assessment')}<ul class="limitations">${analysis.limitations.map(limitation => `<li>${escape(limitation)}</li>`).join('')}<li>Documented support is an assessment of the supplied text, not independent verification of a person's qualifications.</li><li>Unknown wording, ambiguous scope and incomplete dates require review. Missing evidence is not proof that a person lacks the capability.</li></ul></section>
    </main>`;
  return shell(document.name, body);
}

export function renderComparisonHtml(comparison: Comparison): string {
  const delta = (value: number | null): string => value === null || !Number.isFinite(value) ? 'Unavailable' : `${value > 0 ? '+' : ''}${number(value)} pp`;
  return shell('Version comparison', `<div class="hero"><div><span class="eyebrow">Version comparison</span><h1>What changed in the resume?</h1><p class="subtitle">${comparison.comparable ? 'Comparable analysis inputs. Readiness deltas also require the same file-inspection scope. These scores do not predict hiring.' : 'Not comparable. The analysis settings differ, so an improvement delta would be misleading.'}</p></div></div>
    <main><section id="comparison-context">${heading('01 · Comparison scope', comparison.comparable ? 'Comparable versions' : 'Not comparable')}
    <dl class="provenance"><dt>Before analysis</dt><dd class="mono">${escape(comparison.beforeId)}</dd><dt>After analysis</dt><dd class="mono">${escape(comparison.afterId)}</dd></dl>
    ${comparison.reasons.length ? `<ul class="limitations">${comparison.reasons.map(reason => `<li>${escape(reason)}</li>`).join('')}</ul>` : ''}</section>
    ${comparison.comparable ? `<section id="comparison-deltas">${heading('02 · Score changes', 'Readiness and job match', 'Changes are points on a 100-point scale. Unavailable values are not zero; readiness requires matching assessment scopes.')}
      <div class="metrics"><article class="metric"><h3>ATS readiness change</h3><p class="metric-value">${escape(delta(comparison.atsDelta ?? null))}</p></article><article class="metric"><h3>Job match change</h3><p class="metric-value">${escape(delta(comparison.jobMatchDelta ?? null))}</p></article></div>
      <div class="metrics"><article class="metric"><h3>Required coverage change</h3><p class="metric-value${comparison.requiredDelta === null ? ' unavailable' : ''}">${escape(delta(comparison.requiredDelta))}</p></article><article class="metric"><h3>Preferred coverage change</h3><p class="metric-value${comparison.preferredDelta === null ? ' unavailable' : ''}">${escape(delta(comparison.preferredDelta))}</p></article></div></section>
      <section id="comparison-changes">${heading('03 · Requirement detail', 'Changed evidence statuses', 'A change in one requirement does not resolve other gaps. Read the full after report for all remaining required evidence.')}
      ${comparison.changes.length ? `<div class="comparison-table-wrap"><table class="comparison-table"><thead><tr><th scope="col">Requirement</th><th scope="col">Before</th><th scope="col">After</th></tr></thead><tbody>${comparison.changes.map(change => `<tr><td>${escape(change.text)}<p class="small-note">${escape(change.requirementId)}</p></td><td>${badge(change.before)}</td><td>${badge(change.after)}</td></tr>`).join('')}</tbody></table></div>` : empty('No requirement status changes were recorded.')}</section>` : '<section id="comparison-unavailable"><p class="empty">Coverage deltas and status-change claims are unavailable for incompatible analyses. Re-run both versions with identical job description, requirement model, rubric and as-of settings.</p></section>'}
    </main>`);
}
