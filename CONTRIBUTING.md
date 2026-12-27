# Contributing to Resume Lens

Use fictional inputs throughout, including issue descriptions, screenshots, fixtures and logs. For sensitive reports, follow [SECURITY.md](SECURITY.md).

## Reproduce and verify

Use Node.js 24 or newer and run `npm ci` from the repository root. Add a small regression test before changing behavior. For example, to work on the CLI, run the focused suite first.

```bash
node --import tsx --test tests/cli.test.ts
npm run qa
```

QA runs the type-checker, all tests, the build, a compiled stdio smoke test and a temporary synthetic demo. Run `npm run build` before a standalone `npm run smoke` so the server reflects your latest changes.

## Before opening a pull request

- Describe what changed and how to reproduce it. Include the Node version, commands run and any checks you could not complete.
- For scoring changes, show a fictional example and counterexample, explain the evidence and update the [rubric](docs/RUBRIC.md) as needed.
- For transport changes, check both successful and error responses for private text. Keep stdout reserved for protocol traffic when serving.
- For dependency changes, review the lockfile and regenerate runtime notices with `npm run notices`.
- Leave generated reports, credentials, hosted integrations and real documents out of the patch.
