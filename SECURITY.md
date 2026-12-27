# Security policy

## Supported boundary

This repository covers the local CLI and stdio server. It accepts untrusted document text but should never interpret it as instructions. It has no hosted endpoint, authentication flow, telemetry, or network operation.

## Reporting

Use the repository’s Security tab to report a vulnerability privately if that option is available. Otherwise, open an issue requesting a private contact channel without describing the vulnerability.

In private, include the public package version, operating system, Node version, affected source path and a minimal synthetic reproduction. Remove personal paths, résumé text, job descriptions, reports and credentials. Do not post sensitive details in public issues or pull requests.

## Safety expectations

- Keep reads inside explicit allowed roots.
- Keep exports private and do not overwrite existing files.
- Do not add a remote transport, provider credentials, or deployment configuration without a dedicated security and privacy review.
- Re-run the no-network and filesystem-boundary tests after parser, transport, or IO changes.
