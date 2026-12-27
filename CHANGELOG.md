# Changelog

## 0.1.1

- Parsing now waits for the isolated worker to close before releasing its slot, preventing a second review from starting during shutdown.
- Updated the transitive Hono dependency to 4.13.28 and refreshed runtime notices.
- CLI help, `doctor` and the MCP handshake now read the public version from `package.json`. They previously reported the upstream snapshot's version.
- `npm run smoke` exercises the compiled stdio server with a synthetic draft review and a check for name disclosure. It runs as part of `npm run qa`.
- The quickstart shows how to keep a fictional comparison report and interpret its remaining evidence gap.

## 0.1.0

- Initial offline source snapshot with the local CLI, stdio server, synthetic examples and scoring documentation.
