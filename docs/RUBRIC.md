# Resume Lens scoring rules

Candidate 0.4.1 uses evidence rubric 1.7.0 with an optional source-bound host-model review. ATS readiness remains ats-1.2.0, keyword job match match-1.5.0, diagnostics diagnostics-1.4.0, keyword diagnostics keywords-1.3.0, text diagnostics text-diagnostics-1.1.0, alias dictionary 1.1.0. All check weights and required/preferred coverage weights (2:1) are unchanged. The server verifies sources, contexts, date arithmetic and structured proof consistency; the host model supplies semantic judgments. A valid quote is not proof of correct interpretation or factual truth. No model review means the legacy deterministic path. Legacy human evidence decisions keep their original validation and provenance.

## ATS readiness, ats-1.2.0

Resume-only score: no job description is required. The final score is rounded `100 × earned points / assessed points`. Every check exposes its weight, points, observation and improvement. These are transparent product choices, not weights learned from hiring outcomes or commercial checker results.

| Check | Points |
|---|---:|
| Extractable text | 10 |
| Character integrity | 5 |
| Original-file layout risk patterns | 10 |
| Email and plausible phone in opening contact area | 5 each |
| Populated experience/projects section | 10 |
| Populated education/training and skills sections | 5 each |
| Dates in recognized activity-block headers | 5 |
| Substantive activities / clear actions / context / stated outcomes | 3 / 5 / 3 / 5 |
| Measurable work detail | 10 |
| Statement brevity / distinct content / overall depth and length | 4 / 3 / 7 |

Text-only input leaves the 10 layout points unassessed and normalizes the remaining 90 to 100. PDF/DOCX inspection uses 100 points. Compare scores only within the same rubric and inspection scope. A high text-only score does not establish that the original file parses correctly.

DOCX inspection flags tables, multiple columns, text boxes, hidden text and supported contact patterns in headers/footers. PDF inspection uses reading-order warnings; incomplete extraction earns reduced extraction credit. These observations indicate possible compatibility risks, not universal ATS failures. No OCR is included.

Empty/blocked extraction, fewer than 40 words or 20 distinct words, no recognizable populated activity section and fewer than two activity statements, or predominantly non-Latin text produces no overall score. The English rules may miss other languages written in Latin characters. Checks show detected patterns, not verification that supplied facts or contacts are true.

Sections need recognizable headings and content. Three distinct activity statements earn full activity-detail credit. Action/context/outcome points are proportional to recognized statements. Readiness recognizes actions at the start of a statement and substantive activity bullets; incidental action words in background prose do not create extra activities. Projects, internships and volunteering count. Current-tense healthcare and teaching actions are supported.

Version 1.2 broadens the finite action vocabulary across trades, clinical work, hospitality, logistics, manufacturing, research and creative work. Present, past and conventional action prefaces are supported. Unicode/numbered bullet markers preserve exact source spans. Recognized summary/profile and education prose does not create work blocks. Combined education/training headings and conventional employment aliases count; arbitrary headings can still be missed. Plausible dotted/international phone formats count, while conventional date patterns do not substitute for a phone.

Each activity clause is evaluated before granting measurement/outcome credit. Shared future or denial scope continues through coordinated activities; an explicit contrast or separate statement can reset it. Purpose clauses and projected savings do not establish achieved measurements. Real earlier work scale can retain credit. Absence-of-problem wording such as "without incidents" does not erase affirmative work. Outcome credit requires recognized achieved verbs or explicit causal wording, rather than an adjective such as "improved accuracy" in a purpose phrase. These are finite English rules, not full semantic interpretation.

Measurable-detail points are proportional to the share of unique activity statements with recognized affirmative quantities, reaching full credit at 50%. Both digits and English number words count. A number must describe supported work scale, a measurement, percentage or amount. Dates, bare labels, recognized software/standard identifiers, negation, targets and labeled copied job descriptions do not qualify. Work scale is distinct from an achieved outcome: managing a budget can earn scale credit without being treated as revenue generated. Qualitative outcomes still earn outcome credit. Never invent a number to raise a score. The finite English patterns miss some legitimate quantities and wording.

Supported scale now includes apprentices, referrals, meals, shipments, vehicles, samples, circuits, machines and other listed occupation units, along with physical measures and `120+` quantities. Attached generation/resolution identifiers such as `5G` and `4K` do not count as populations. Recognized model/standard identifiers and month/year or reporting-period labels are excluded. Ambiguous abbreviations and unfamiliar units may remain unrecognized. Scores across versions 1.1 and 1.2 are regression comparisons, not compatible improvement deltas for the same candidate.

Date points are the fraction of recognized activity blocks with month/year dates or year ranges in their preceding header (up to three lines). A date inside a bullet does not date the entire role; an education date does not date work. Headings reset blocks; pipe-separated or dated role headers and blank-separated entries identify subsequent blocks. This checks recognized presentation, not chronology or duration. Unusual headers and soft-wrapped files can be misclassified; inspect the deduction. Age, employment gaps, names and institutional prestige are not graded.

Statements above 350 characters lose brevity credit; duplicate statements lose repetition credit. Length counts words after excluding repeated normalized lines and labeled copied job descriptions. It earns 7 points at 300–1,100 words; 3.5 at 150–299; 1.75 at 60–149; 4.9 at 1,101–1,500; 2.8 at 1,501–2,000; otherwise zero. These are editorial depth/length preferences, not ATS upload limits. Concise graduate resumes and academic/regional formats can appropriately fall outside the range. Padding, repeated keywords and fabricated detail are not useful improvements.

Version 1.1 deliberately shifts five points from the coarse any-date check to more discriminating content checks. Scores from ats-1.0.0 are not comparable improvement deltas. The weights were selected transparently; the observed commercial comparison set is small and was used to identify weaknesses, so subsequent results on those same examples are not independent calibration.

## Job match, match-1.1.0

Optional, separate keyword alignment to classified entry requirements. Required weights are twice preferred weights. Base weights: skill 4; credential/experience 3; domain/delivery 2; availability/general 1. Known skill phrases supplement the draft parser's fixed aliases; reviewed terms remain authoritative. Each AND group earns the fraction of terms matched; OR earns credit for an alternative. Nested groups combine the same way. Repeating terms does not increase credit.

Score = rounded `100 × matched weight / total weight`. Skills mentions can earn match credit without demonstrating work experience. Negated, aspirational and labeled copied-JD statements do not earn credit. Duration, credentials and specialist scope need review and are not verified by keywords.

Unclassified clauses remain visible and are excluded with their count disclosed. A numeric score over classified requirements stays draft until interpretation is resolved. No classified entry requirements means unavailable. This is a limited literal/alias matcher: unfamiliar paraphrases and credentials may be undercounted. It is not calibrated to Jobscan, Resume Worded or employer systems.

## Evidence coverage, 1.4.0

Resume Lens evaluates the evidence in supplied resume text against a reviewed interpretation of a job description. It does not estimate an employer's screening score, predict a hiring outcome, verify a credential, or certify eligibility. The original scoring logic is deterministic; no language model is required by the engine.

## Readiness and review

Readiness is separate from coverage:

| State | Meaning |
|---|---|
| `ready` | Input is available for evidence assessment. |
| `review_needed` | Extraction or interpretation needs attention. |
| `blocked` | A document problem prevents meaningful coverage assessment. |

Blocked extraction yields unavailable coverage, not zero job fit. With no job description, role coverage is unavailable. An empty requirement category also has an unavailable percentage. Zero means a nonempty assessed category has no fully supported groups.

Results remain provisional while the extracted text or requirement model is unreviewed. Review confirms that the source and interpretation are appropriate; it does not independently verify the applicant's claims. Corrections and explicit evidence decisions remain distinguishable from the original extraction and automatic rules.

## Requirement model

Each requirement retains its exact job-description quotation, source offsets and available line location. It also records:

- Required, preferred or unclassified importance.
- Entry qualification or future-learning horizon.
- Requirement kind, terms or approved aliases, and any explicit scope or minimum duration.
- An AND group (`all`) or OR group (`any`), with nested groups when needed.
- Critical and interpretation-review flags.

An AND group needs all its conditions supported. An OR group can be supported through a qualifying alternative. Count active top-level groups in coverage; children explain those groups and must not become duplicate denominator entries.

Future-learning and unclassified clauses stay visible outside confirmed entry coverage. Employer benefits, illustrative examples and other exclusions retain their source and exclusion reason. Ambiguous wording requires review instead of silent interpretation. A technology presented as an example is not automatically an additional mandatory skill.

## Evidence statuses

| Status | Meaning | Full coverage credit |
|---|---|---|
| `supported` | Affirmative evidence meets the requirement and its documented scope. | Yes |
| `partial` | Some conditions have support; the whole group is incomplete. | No |
| `mentioned_only` | A term appears without sufficient evidence of application. | No |
| `adjacent` | Related evidence exists but does not establish the requested scope. | No |
| `not_evidenced` | No qualifying evidence is found in the supplied text. | No |
| `conflicts` | Source wording conflicts with the proposed affirmative claim. | No |
| `needs_review` | Wording, dates, scope or interpretation cannot safely be resolved. | No |

Each result includes an explanation and available quotations. Evidence uses exact start/end offsets into the frozen source text; the end offset is exclusive. Page and line locations are supplied only when available. DOCX paragraph extraction does not invent printed page numbers.

A skills list establishes a mention, not hands-on experience. Keyword repetition does not create experience. Negation, aspiration, copied requirements and planned work do not establish completed work. A prototype does not establish production deployment. Unknown paraphrases remain a review issue rather than receiving speculative credit.

## Coverage

Calculate required and preferred coverage separately:

```text
coverage = 100 × fully supported active groups / all active groups in the category
```

Active groups are entry requirements classified as required or preferred. Partial, missing and unresolved groups stay in their category's denominator with no full-completion credit. Their distinct statuses remain visible in the report. If the category has no groups, the percentage is `null` / unavailable.

An optional secondary weighted percentage uses weight 2 for each required group and weight 1 for each preferred group. It is available only with a reviewed requirement model and at least one required group:

```text
weighted coverage = 100 × (2 × supported required + supported preferred)
                         / (2 × total required + total preferred)
```

Readiness and writing indicators never enter this calculation. Preferred evidence cannot erase a required gap. Critical flags make an issue visible; they do not authorize an undocumented change to the published weights. These weights are an explicit product rubric, not a measured model of an employer's decisions.

## Duration and scope

Duration comes from qualifying dated activity, with overlapping intervals merged. Use the saved as-of date for current roles. Missing dates mean unknown. Year-only dates require conservative bounds.

Total employment duration is not automatically product-management, AI-delivery or lending duration. A role title does not establish that every bullet happened throughout the entire role. Ambiguous activity dates remain unresolved. Short documented duration is a statement about the supplied evidence, not proof that the applicant has no other relevant history.

## Writing observations

Writing examines unique substantive experience/project statements for action, concrete scope and achieved-outcome indicators. It also surfaces duplicate and length observations. Quotations let the reader judge whether the indicators fit the actual statement.

Metrics are optional. A number can describe a team, budget, target population or planned saving without proving an achieved outcome. A clearer explanation can improve communication without changing qualification coverage. Never fabricate a result, expand a prototype into a deployment, or change managed money into generated revenue to raise an indicator.

## Comparing versions

Both analyses must use the same job description, requirement model, rubric and as-of settings. Incompatible analyses have no improvement delta. Comparable changes use percentage points and preserve each changed requirement's before/after status. An unavailable category is not zero.

Keep the full after report alongside the comparison: a higher percentage does not establish that every required condition is supported. Repeating an analysis with the same frozen inputs and settings is intended to reproduce the same analysis data. Actual verification evidence belongs in the release validation record, not in the rubric definition.
