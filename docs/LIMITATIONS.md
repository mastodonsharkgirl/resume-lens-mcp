# Limits and privacy boundaries

Model-assisted 0.4.1 uses the host model to interpret complete source contexts. The server checks references, proof consistency, dates and arithmetic. Model interpretations are labeled host_model and can still be wrong; exact quotations do not guarantee semantic correctness or factual truth. No model is embedded, and a cloud host may receive the private text it requests. Read MODEL-ASSISTED-RELEASE-2026-10-15.txt for actual tests and limitations. The finite rules described below remain the legacy path and the deterministic scoring/diagnostic layer.

Resume Lens provides ATS readiness, optional keyword job match and separate evidence coverage. Its numbers describe published rules over supplied text. They are not calibrated predictions, employer ATS scores, hiring recommendations, background checks, or guarantees of eligibility. ATS readiness is useful for reviewing supported structural and writing patterns; a high number does not establish complete parsing compatibility. Commercial score equivalence has not been validated. The finite English rules can undercount paraphrased actions/outcomes and unfamiliar credentials.

## Language and interpretation

Version 1 targets English and conservative literal matching. The alias set is finite. An unfamiliar paraphrase, specialist phrase, mixed-language document, ambiguous sentence or unusual layout can require human review or be missed. A rule-based system cannot reliably infer every implicit accomplishment, causal claim or qualification.

Negation, future intentions, requirements copied into a resume, prototype scope and skill-list mentions need different treatment from affirmative applied experience. The engine attempts those distinctions conservatively; the resulting quotation and explanation still need review. User-reviewed decisions are visibly labeled because a quotation alone does not establish that its interpretation is correct.

Unsupported evidence does not prove a person lacks the capability. Supported evidence means the resume makes a qualifying claim; it is not independent verification. Do not invent new qualifications to fill a gap.

## Dates and qualifications

Overlapping roles must not be added as separate elapsed years. Missing dates, year-only dates, ambiguous activity periods and titles without clear responsibilities limit duration conclusions. One project bullet does not prove continuous specialist work across every month of employment.

Credentials, availability, licensing and specialist production-delivery claims may need explicit applicant confirmation or independent checks outside this tool. The engine does not contact issuers, employers or applicants.

## Extraction

The supported document path covers PDF, DOCX and plain text. Scanned/image-only PDFs require OCR outside this version; the engine does not silently manufacture text. Encrypted, malformed, unsupported or oversized documents return an explicit failure. PDF reading order can differ from visual order, especially in designed multi-column documents. Not every ambiguity is detectable. DOCX text extraction does not provide authoritative printed page numbers.

Published resource limits are 10 MiB per file, 30 PDF pages, 200,000 extracted characters, 50,000 JD characters, 200 requirements, 500 DOCX archive entries and 32 MiB of actual expanded ZIP data. Parsing uses a disposable child process, a 20-second timeout, one active parser per service and a 256 MiB JavaScript heap limit. A JavaScript heap limit is not total operating-system memory containment. These are implementation boundaries to validate, not a claim that arbitrary hostile documents are harmless.

## Local engine versus agent host

The installed engine is designed to run without outbound requests, telemetry, an account or an LLM. Initial dependency installation requires network access. Its HTML report contains no scripts or external assets.

The application running the MCP server is a separate boundary. Codex, Claude Code or Hermes may use a cloud model, retain chat history, or have usage charges. Tool results and explicitly requested evidence excerpts can enter that host's model context. The MCP server cannot restrict the host's other file tools or change the host's privacy policy. “Offline engine” does not mean “offline cloud-backed conversation.”

Configure allowed read roots and a separate export root. The server's file tools enforce their own boundaries; they are not a sandbox for all applications on the computer. Reports contain excerpts and should be shared accordingly. Original files are not rewritten by scoring, and exports use new files rather than overwriting an existing report. Session limits and private-content-free logging reduce accidental retention but do not control operating-system backups, browser history or separately saved host conversations.

## Human review and reproducibility

Review extracted text, requirement importance, AND/OR grouping, future learning and examples before relying on coverage. Keep original text, corrections and user evidence decisions distinct. Changed inputs require a new analysis; comparisons require matching job description, requirement model, rubric and as-of settings.

Coverage is sensitive to the reviewed denominator. Splitting one requirement into many or misclassifying a preference can change a percentage without changing the applicant. Keep the model visible and fixed during a version comparison.

Windows is the current development environment. This document does not claim successful installation or host operation on other platforms, or successful live handshakes in every supported agent. Consult the release validation record for executed tests, host availability and unresolved issues.
