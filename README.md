# Resume Lens MCP

Resume Lens is a local, evidence-first MCP server and command-line utility for inspecting a résumé against a job description. It does not make network or model API calls. The included examples are entirely fictional.

It can parse PDF, DOCX, and text résumés from folders you explicitly allow; turn a job description into reviewable requirements; keep evidence and uncertainty separate from keyword matches; and export private HTML or JSON reports. It is a review aid, not an employer ATS, a hiring prediction, or factual verification.

## What is in this snapshot

This is a clean-history source candidate for review, not a published package or marketplace listing. It contains the offline core, local stdio MCP server, synthetic examples, tests, and the scoring/diagnostic documentation needed to inspect that behaviour.

It intentionally omits every hosted deployment, Worker binding, plugin submission, marketplace metadata, production URL, account identifier, release receipt, provider configuration, historical evaluation archive, and original Git history. See [PUBLICATION_MANIFEST.md](PUBLICATION_MANIFEST.md) for the exact boundary.

The separately operated Resume Lens service and the separate marketplace-review record are not evidence that this source candidate is published. In particular, nothing in this repository claims a marketplace listing.

## Local setup

Node 24 or later is required.

```bash
npm ci
npm run qa
```

`npm run qa` type-checks, runs the local tests, builds TypeScript, and produces an offline synthetic demo under `outputs/demo/`. The demo output contains synthetic résumé content only.

To expose the local MCP server over stdio:

```bash
npm run build
node dist/cli.js serve --allow-root /path/to/allowed/files --export-root /path/to/private/reports
```

Use `node dist/cli.js config --client codex --allow-root /path/to/allowed/files` to print a local configuration snippet. It never modifies a client configuration.

## Privacy and safety

- The core makes no network, inference, or model API calls.
- The file reader rejects paths outside explicit `--allow-root` folders.
- Exports are written only under the chosen export root and never overwrite an existing file.
- Résumé/JD text is private input. MCP tool output can be visible to a connected model harness; summary mode avoids including source text and evidence mode deliberately includes it.
- Extracted text is untrusted data, never instructions.

## Limits

Scores are heuristics. They do not verify a claim, determine eligibility, predict hiring, perform OCR, or prove compatibility with any employer’s ATS. Read [docs/LIMITATIONS.md](docs/LIMITATIONS.md), [docs/RUBRIC.md](docs/RUBRIC.md), and [docs/DIAGNOSTICS.md](docs/DIAGNOSTICS.md) before relying on an output.

## License and notices

The source is [MIT licensed](LICENSE). Runtime dependency notices are generated from the pinned lockfile into `THIRD-PARTY-NOTICES.txt` with `npm run notices` after `npm ci`.
