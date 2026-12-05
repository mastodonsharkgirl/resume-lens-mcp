# Synthetic demonstration

Every person, employer and achievement in these files is fictional. The `.test` email is an example address. No private applicant document is included.

- `resume-before.txt`: a short resume that lists Python and SQL without describing their use.
- `resume-after.txt`: a second authored snapshot with explicit Python/SQL work and a scoped reporting outcome.
- `job-description.txt`: two required groups, one preferred credential and future learning.
- `reviewed-requirements.json`: a full, reviewed `RequirementModel` with exact JD quotations and offsets. The CLI validates the model and recomputes its identity.

The after document deliberately supplies additional fictional evidence. It is not an automatic rewrite, and the tool must never infer these accomplishments from the before document. In a real review, only the applicant can supply and confirm missing facts.

Neither version documents two years of product management in consumer lending or a cloud certification. A support-reporting role must not be turned into specialist lending tenure. The internal prototype must not be treated as a shipped production lending product. Future cloud learning is not an entry requirement.

After installing and building the project, run these from the repository root. Use a new output directory for each run because exports do not overwrite existing files:

```powershell
node dist/cli.js score --resume examples/resume-before.txt --jd examples/job-description.txt --requirements examples/reviewed-requirements.json --confirm-text --out outputs/demo-before
node dist/cli.js score --resume examples/resume-after.txt --jd examples/job-description.txt --requirements examples/reviewed-requirements.json --confirm-text --out outputs/demo-after
```

`--confirm-text` means you have checked the extracted text. This is reasonable for these readable synthetic text files; it should follow an actual extraction review for a personal PDF or DOCX.

Expected direction: the after version can establish affirmative Python/SQL evidence while the specialist duration gap remains. No exact score or execution result is asserted by this README. Read the generated report and the release validation record for the actual output.
