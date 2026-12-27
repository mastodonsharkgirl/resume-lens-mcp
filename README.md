# Resume Lens MCP

[![Verify](https://github.com/mastodonsharkgirl/resume-lens-mcp/actions/workflows/verify.yml/badge.svg?branch=main)](https://github.com/mastodonsharkgirl/resume-lens-mcp/actions/workflows/verify.yml) · [Releases](https://github.com/mastodonsharkgirl/resume-lens-mcp/releases) · [MIT](LICENSE)

Resume Lens compares a résumé with a job description and shows which claims the text supports. It reads PDF, DOCX and text files locally. Use the CLI for private HTML or JSON reports, or connect an MCP client over stdio. The server needs no API key or model.

## Try a fictional review

Start with Node.js 24 or later. Installing dependencies may require network access. The checks and demo run locally.

```bash
git clone https://github.com/mastodonsharkgirl/resume-lens-mcp.git
cd resume-lens-mcp
npm ci
npm run build
npm run smoke
```

The smoke test starts the compiled server, checks its version, discovers tools and calls `inspect_resume`, `prepare_requirements` and `score_resume` through the MCP SDK. It uses a fixed review date and a temporary fictional résumé. The test blocks common Node networking APIs in both processes and checks responses for the fictional name. A successful run ends with this line.

```text
Resume Lens 0.1.1 | stdio OK | draft analysis | synthetic name withheld
```

A draft means the extraction and proposed requirements still need review. To see how evidence changes a report, run the bundled comparison.

```bash
node dist/cli.js demo --as-of 2026-10-08 --out outputs/review
```

Open `outputs/review/demo-comparison.html`. In the [first résumé](examples/resume-before.txt), Python and SQL appear in a skills list. The [second résumé](examples/resume-after.txt) describes how the applicant used them. Check the [job description](examples/job-description.txt) alongside both reports. Neither résumé establishes two years of product management in consumer lending. Both versions are fictional and separately authored.

Choose a new output directory on each run. Exports never overwrite existing files. For the full set of checks, use `npm run qa`. It type-checks, runs tests, builds, runs the smoke test and removes its temporary demo after completion.

## Connect an MCP client

From the project root, print a configuration snippet for your client using an absolute path to the examples directory. Replace the example paths with your own.

```bash
node dist/cli.js config --client codex --allow-root /absolute/path/to/examples --export-root /absolute/path/to/reports
```

The command prints settings without modifying them. Other client options include `claude`, `hermes` and `generic`. To launch the server directly, run this command. It waits silently for a stdio client.

```bash
node dist/cli.js serve --allow-root /absolute/path/to/examples --export-root /absolute/path/to/reports
```

Keep these calls in the same server session.

| Tool | Input | What to check |
| --- | --- | --- |
| `inspect_resume` | Absolute résumé `path` | Check parsing warnings and save `documentId`. |
| `prepare_requirements` | Job description `text` or absolute TXT `path` | Review quoted requirements and save `id`. |
| `score_resume` | `documentId`, the saved `id` as `requirementsId`, and `asOf` in YYYY-MM-DD format | Read the draft and distinguish evidence gaps from keyword matches. |

The [smoke script](scripts/smoke.mjs) is a runnable client example. For direct CLI options, run `node dist/cli.js --help`.

## Privacy and limits

- Set a narrow `--allow-root`. If omitted, the CLI allows the current directory. Keep the export folder private.
- A connected host may forward tool output to its model provider. Default résumé inspection and scoring omit résumé excerpts. Requirement preparation returns job text. Evidence mode, text extraction and review packets can disclose private source material.
- Treat document text as untrusted data. Confirm extraction or requirements only after checking them yourself.
- Scores are heuristics. They cannot verify facts, predict hiring or reproduce an employer's ATS. Scanned images require separate OCR.

See the [rubric](docs/RUBRIC.md), [diagnostics](docs/DIAGNOSTICS.md) and [limitations](docs/LIMITATIONS.md) for interpretation.

## Project

This repository distributes the offline source. See the [publication manifest](PUBLICATION_MANIFEST.md) for scope and provenance. The package remains private in npm metadata. No hosted service or marketplace listing is included.

[Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Changes](CHANGELOG.md) · [MIT license](LICENSE) · [Third-party notices](THIRD-PARTY-NOTICES.txt)
