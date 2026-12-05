# Public-source candidate manifest

## Status

**Offline source snapshot.** This repository has a new, clean Git history. It is not a mirror of, or a release from, an existing repository.

## Provenance

The offline core was deliberately extracted from local source version `0.4.3` on 2026-12-05. That private revision is retained separately and is not included here. This candidate starts at version `0.1.0` to avoid implying that it is the same thing as any independently operated service or review package.

## Included

- TypeScript implementation for local parsing, evidence review, scoring, diagnostics, report rendering, CLI, and stdio MCP transport.
- Synthetic text examples and synthetic document fixtures.
- Local unit, integration, CLI, parser, MCP, filesystem-boundary, and no-network tests.
- Offline rubric, diagnostic, and limitation documentation.
- MIT license and a reproducible runtime third-party-notices generator.

## Intentionally excluded

- Original Git history and private source-tree metadata.
- Hosted server/Worker adapters, deployment configuration, container files, service routes, and provider-specific scripts.
- Plugin/submission packages, marketplace metadata, application identifiers, ownership information, approval records, receipts, and account URLs.
- Production or preview URLs, allowed origins, webhook configuration, and deployment credentials.
- Private logs, recovery archives, local outputs, commercial planning material, and historical release/evaluation records.
- Any real résumé, job description, applicant data, or customer data.

## Reproducibility and release boundary

Install with `npm ci`, then run `npm run qa`. The standard demonstration is fully offline and uses only the bundled fictional inputs. This snapshot has no default network operation and no remote write path. Before any publication, a maintainer must repeat dependency/secret/license review, run the recorded checks from a fresh clone, independently review every link, and decide the publication target explicitly.
