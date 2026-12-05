# Security policy

## Supported boundary

This candidate is intentionally local-first. It accepts untrusted document text but should never interpret it as instructions. It has no hosted endpoint, authentication flow, telemetry, or network operation.

## Reporting

Do not include résumé or job-description content in a public report. Report a reproducible issue with synthetic inputs and the affected source path. Until a public repository exists, use the private project contact channel rather than opening a public issue.

## Safety expectations

- Keep reads inside explicit allowed roots.
- Keep exports private and do not overwrite existing files.
- Do not add a remote transport, provider credentials, or deployment configuration without a dedicated security and privacy review.
- Re-run the no-network and filesystem-boundary tests after parser, transport, or IO changes.
