# Extended resume diagnostics (0.3.1)

Resume Lens now covers the checking categories published on [Resume Wizard's tools page](https://www.resumewizard.app/tools), using an independent offline implementation. These are comparable categories, not copied proprietary code, identical scores, or a claim of commercial-parser equivalence. Summary/skills generators and paid AI rewriting are writing products, not included diagnostic checks.

## What runs

| Capability | Local MCP | Hosted text MCP |
|---|---|---|
| Existing ATS readiness and separate JD match | `score_resume` | `score_resume_text` |
| Nine proofreading categories | Included in scoring | Included in scoring |
| Word count, sections, whole bullets, length ranges | Included in scoring | Included in scoring |
| Parser field/section preview and compatibility checks | Included in scoring | Text checks only; original layout unassessed |
| Categorized JD terms and qualification thresholds | `extract_job_keywords` | `extract_job_keywords` |
| Literal matching, negation, future learning and qualifications | `scan_resume_keywords`; also scoring with a JD | `scan_resume_keywords`; also scoring with a JD |
| Thirteen cover-letter checks | `check_cover_letter` | `check_cover_letter` |
| Exact or typography-cleaned plain text | `export_resume_text` saves a new file | `convert_resume_text` returns text inline |
| Full diagnostic report | `export_report` HTML/JSON | `render_report` HTML/JSON inline |

### Proofreading

Finite English patterns cover role tense, first person, capitalization, repeated words, articles, spacing, common misspellings, bullet punctuation and small-number style. Length, long bullets and weak phrases are additional advisory findings. A current role can correctly contain both present responsibilities and completed past accomplishments. Suggestions retain exact source quotes and never edit the resume. No grammar score is assigned.

The parser joins wrapped bullet lines for these diagnostics, including semicolon clauses, while preserving the original extracted text and existing evidence engine. Complete bullets determine punctuation and length. Punctuation, labels, dates, layout and ambiguous continuation lines still need visual checking.

### Length and balance

An explicitly selected experience band controls an advisory word range: early (0–3 years) 350–550, mid (3–10) 450–800, senior (10+) 600–1000. Omission means no career-based length verdict. No date arithmetic silently chooses a level. Word counts use documented Unicode word-like tokens and can differ from other tools. An estimated page count is a text-volume estimate at 500 words/page; actual page count is only known for an original PDF. Section shares and bullet statistics remain separate from the existing ATS score.

### File and parsing checks

The nine core compatibility categories cover readable text, recognized headings, plain email/phone, dates in candidate activity blocks, bullets, character integrity, layout signals, line integrity and obfuscated contact details. Additional checks cover letter-spaced headings, edge/header/footer contacts, Type 3 PDF fonts and Unicode mapping.

Candidate names, contacts and sections are explicitly unverified. Activity blocks keep their raw source rather than inventing employer/title pairs. Word tables, columns, text boxes and hidden text use the existing XML inspection. PDF text layers and Type 3 fonts use supported PDF.js APIs; missing glyph-map auditing stays unassessed. PDF top/bottom contact positioning is a review signal, not proof of a Word-style header layer. Corrected text loses original-file assurances. Smart punctuation alone is not deemed an ATS failure. OCR is not included.

### Keywords and qualifications

A finite vocabulary groups tools, hard skills, soft skills and qualifications. Required terms have weight 2 and other entry terms weight 1 in a separately labeled, unreviewed literal coverage measure. Future learning and qualifications are excluded from that coverage. Negated or aspirational mentions receive no literal-match credit. Unknown repeated phrases are visible as unscored suggestions.

Degrees and licenses require human review even when wording appears in education. Auditions, callbacks, target schools and study in progress are not earned degrees. A years-of-experience threshold is extracted from the JD but never satisfied by adding unreviewed dates or treating a summary claim as verified specialist tenure. The original reviewed requirement model remains authoritative for existing evidence coverage. Alternatives, examples and ambiguous job text stay reviewable.

### Cover letters and plain text

Thirteen cover-letter checks cover word/paragraph/sentence length, greeting, sign-off, early role mention, closing request, addressee, unfinished placeholders, numeric detail, generic phrases, repetitive sentence openings and hedges. A company can optionally be supplied for targeting review. JD matching is optional; a letter need not contain every resume keyword. Context and employer instructions outrank generic ranges. No letter is sent or generated.

Exact text export preserves the extracted text. Clean mode only normalizes a disclosed set of typographic quotes, dashes, ligatures, nonbreaking spaces, invisible separators and list markers. It does not rewrite facts, unwrap lines, repair OCR or reorder columns. New TXT exports retain the existing path restrictions and no-overwrite protection.

## Privacy and limits

Local processing makes no network or inference calls. Default summary responses contain counts and static check identifiers, not candidate fields or exact quotations. Evidence responses and HTML/JSON reports include private content. Source text is untrusted data. This clean snapshot contains no remote service configuration.

Detailed findings and previews are bounded and identify truncation. No findings is not proof of perfect grammar or universal ATS compatibility. ATS readiness uses `ats-1.2.0`; job-match/evidence rubrics remain unchanged. Broader action recognition is reflected in `text-diagnostics-1.1.0` and `diagnostics-1.1.0`. Numeric-marker diagnostics remain advisory and are not the readiness measurement score.

## Public feature descriptions inspected on 9 October 2026

- [ATS compatibility categories](https://www.resumewizard.app/tools/is-my-resume-ats-friendly)
- [Grammar categories](https://www.resumewizard.app/tools/resume-grammar-checker)
- [Word-count and length guidance](https://www.resumewizard.app/tools/resume-word-count-checker)
- [JD keyword extraction](https://www.resumewizard.app/tools/job-description-keyword-extractor)
- [Cover-letter categories](https://www.resumewizard.app/tools/cover-letter-checker)
