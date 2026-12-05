import type { ResumeDiagnostics } from '../core/diagnostics.js';
import type { Quote } from '../types.js';

const esc = (value: unknown) => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
const label = (value: string) => value.replaceAll('_', ' ');
const source = (quote: Quote) => `<figure class="quote"><figcaption>${quote.page ? `Page ${quote.page} · ` : ''}Line ${quote.line ?? '?'} · Characters ${quote.start}–${quote.end}</figcaption><blockquote>${esc(quote.text)}</blockquote></figure>`;
const jsonDetails = (title: string, value: unknown) => `<details class="readiness-card"><summary>${esc(title)}</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:560px;overflow:auto;font-size:12px">${esc(JSON.stringify(value, null, 2))}</pre></details>`;
const intro = (title: string, description: string) => `<div class="section-heading"><span class="eyebrow">Extended diagnostics</span><h2>${esc(title)}</h2><p>${esc(description)}</p></div>`;
function preview(report: ResumeDiagnostics['parsing']): string {
  const p = report.preview;
  const fields = [['Name', p.names], ['Email', p.emails], ['Phone', p.phones], ['Web address', p.urls]] as const;
  return `<h3 class="subheading">Candidate contact fields</h3><div class="comparison-table-wrap"><table class="comparison-table"><thead><tr><th>Field</th><th>Extracted candidate</th></tr></thead><tbody>${fields.map(([name, items]) => `<tr><th>${name}</th><td>${items.length ? items.map(item => esc(item.value)).join('<br>') : 'Not recognized'}</td></tr>`).join('')}</tbody></table></div>
    <p class="small-note">Candidates require review. A recognized field is not proof that its value or owner is correct.${p.truncated ? ' Preview detail was capped; inspect the original text for remaining content.' : ''}</p>
    <h3 class="subheading">Recognized section headings</h3><p>${p.sections.map(item => esc(item.source.text)).join(' · ') || 'None recognized'}</p>
    ${([['Activity blocks', p.activity], ['Education blocks', p.education], ['Skills blocks', p.skills]] as const).map(([name, blocks]) => `<details class="readiness-card"><summary>${name} · ${blocks.length} shown</summary>${blocks.length ? blocks.map(block => source(block.source)).join('') : '<p>No blocks recognized.</p>'}</details>`).join('')}
    <details class="readiness-card"><summary>Text outside those fields · ${p.unplaced.length} lines shown</summary><p class="small-note">This can include valid summary, headline or other content. It is retained for review and does not automatically indicate a parsing failure.</p>${p.unplaced.map(source).join('')}</details>`;
}
function keywords(report: NonNullable<ResumeDiagnostics['keywords']>): string {
  return `<div class="metrics"><article class="metric"><h3>Separate literal keyword coverage</h3><p class="metric-value">${report.coverage.percent === null ? 'Unassessed' : `${report.coverage.percent}%`}</p><p>${report.coverage.matchedWeight} matched weight / ${report.coverage.totalWeight} assessed weight. This is an unreviewed vocabulary check, separate from the main job-match score.</p></article><article class="metric"><h3>Qualifications kept separate</h3><p class="metric-value">${report.coverage.qualificationItemsExcluded}</p><p>Degree and experience conditions receive no keyword-coverage points. Read their source and review status below.</p></article></div>
    <div class="comparison-table-wrap"><table class="comparison-table"><thead><tr><th>Term or condition</th><th>Category</th><th>JD context</th><th>Result</th></tr></thead><tbody>${report.items.map(item => `<tr><td>${esc(item.keyword.term)}</td><td>${esc(label(item.keyword.category))}</td><td>${esc(item.keyword.importance)} · ${esc(item.keyword.horizon)}</td><td>${esc(label(item.status))}</td></tr>`).join('')}</tbody></table></div>
    <details class="readiness-card"><summary>Review exact job and resume evidence for each term</summary>${report.items.map(item => `<article class="observation"><h3>${esc(item.keyword.term)}</h3><p>${esc(item.message)}</p><h4>Job description</h4>${item.keyword.sources.map(source).join('')}${item.evidence.length ? `<h4>Resume</h4>${item.evidence.map(source).join('')}` : '<p class="small-note">No resume quotation recorded.</p>'}</article>`).join('')}</details>
    <details class="readiness-card"><summary>Excluded JD text and unscored phrase suggestions</summary>${report.extraction.excluded.map(item => `<article class="observation"><p>${esc(item.reason)}</p>${source(item.source)}</article>`).join('')}${report.extraction.suggestions.map(item => `<p>${esc(item.phrase)} · unscored suggestion</p>`).join('')}</details>
    <ul class="limitations">${report.limitations.map(item => `<li>${esc(item)}</li>`).join('')}</ul>`;
}
export function renderDiagnostics(report: ResumeDiagnostics): string {
  const text = report.text;
  return `<section id="length-balance">${intro('Length and section balance', 'Advisory writing ranges help you review emphasis. They do not change the ATS score or establish your career level.')}
    <div class="metrics"><article class="metric"><h3>Extracted words</h3><p class="metric-value">${text.length.wordCount}</p><p>${esc(label(text.length.assessment))} · Experience level: ${esc(text.experienceLevel)}</p>${text.length.expectedRange ? `<p>Suggested range: ${text.length.expectedRange.min}–${text.length.expectedRange.max} words</p>` : '<p>No experience level selected; no career-based length verdict applied.</p>'}</article>
    <article class="metric"><h3>Pages and bullets</h3><p class="metric-value">${text.length.actualPages ?? 'Unknown'} <span class="small-note">actual pages</span></p><p>${text.length.estimatedPages ?? 'Unknown'} estimated pages at 500 words/page; estimates are not layout measurements.</p><p>${text.bulletMetrics.count} bullets · ${text.bulletMetrics.averageWords ?? 'N/A'} average words · ${text.bulletMetrics.longCount} longer than 28 words</p></article></div>
    <div class="comparison-table-wrap"><table class="comparison-table"><thead><tr><th>Section</th><th>Words</th><th>Share</th><th>Bullets</th></tr></thead><tbody>${text.sections.map(s => `<tr><td>${esc(s.title)}</td><td>${s.wordCount}</td><td>${s.sharePercent}%</td><td>${s.bulletCount}</td></tr>`).join('')}</tbody></table></div>
    <p class="small-note">${esc(text.reason ?? 'Wrapped lines are joined only for these diagnostics. Source text and evidence offsets remain unchanged.')}</p>
    </section>
    <section id="proofreading">${intro('Proofreading and writing checks', 'Suggestions identify finite English patterns. Review context before editing; mixed tense in a current role may correctly distinguish ongoing work from completed achievements.')}
    <p class="small-note">Status: ${esc(text.status)} · ${text.findings.length} findings shown · ${esc(report.version)}${text.findingsTruncated ? ' · More findings detected: detailed results were capped.' : ''}</p>
    <div class="evidence-list">${text.findings.length ? text.findings.map(f => `<article class="observation"><span class="eyebrow">${esc(label(f.severity))} · ${esc(label(f.category))}</span><h3>${esc(label(f.code.toLowerCase()))}</h3><p>${esc(f.message)}</p>${f.suggestion ? `<p>${esc(f.suggestion)}</p>` : ''}${f.evidence.map(source).join('')}</article>`).join('') : '<p class="empty">No findings were recorded by the assessed patterns. This is not a full grammar or factual accuracy guarantee.</p>'}</div>
    <details class="readiness-card"><summary>Check coverage and unassessed categories</summary><ul>${text.checks.map(check => `<li>${esc(label(check.category))}: ${esc(check.status)} · ${check.findingCount} findings</li>`).join('')}</ul></details><ul class="limitations">${text.limitations.map(s => `<li>${esc(s)}</li>`).join('')}</ul>
    </section>
    <section id="parser-preview">${intro('Parser preview and compatibility', 'These are candidate fields from this parser. Compare them with the original resume before relying on their placement. Each check states its limits; text-only input cannot establish original-file compatibility.')}
    <div class="evidence-list">${report.parsing.checks.map(check => `<article class="readiness-card"><div class="card-heading"><h3>${esc(check.label)}</h3><strong>${esc(label(check.status))}</strong></div><p>${esc(check.message)}</p>${check.evidence.map(source).join('')}</article>`).join('')}</div>
    ${preview(report.parsing)}
    ${report.parsing.fileInspection ? jsonDetails('Original-file inspection details', report.parsing.fileInspection) : ''}
    <ul class="limitations">${report.parsing.limitations.map(s => `<li>${esc(s)}</li>`).join('')}</ul>
    </section>
    <section id="keyword-diagnostics">${intro('Keyword and qualification diagnostics', 'Literal term coverage is separate from the main job-match rubric and demonstrated qualifications. Required terms, future learning and ambiguous degree or duration claims remain distinguishable.')}
    ${report.keywords ? keywords(report.keywords) : '<p class="empty">No job description supplied. Keyword and qualification checks are unassessed.</p>'}
    </section>`;
}
