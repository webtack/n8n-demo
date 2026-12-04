# Proposal

## Why

`n8n/booking.workflow.json` holds the author's real identifiers: the Google spreadsheet, eleven Data Tables and three credentials. The repository is being prepared for publication, so these identifiers must live only on the author's machine, both from now on and in the existing history.

## What Changes

- **BREAKING** (for the import routine): committed workflow exports hold placeholders instead of identifiers and are no longer imported directly.
- The identifiers move to `.env`; a committed `.env.example` lists every variable.
- A script generates local import files `n8n/<workflow>.workflow.local.json`, with the identifiers filled in, which git ignores.
- The same script turns an export downloaded from n8n back into the placeholder form and removes the n8n instance id from it.
- Tests fail when a committed workflow export holds a real identifier.
- Project rules and docs describe the new import routine.
- The existing git history is rewritten so that no commit holds the identifiers. There is no remote yet.

## Capabilities

### New Capabilities

- `workflow-id-config`: where the instance-specific identifiers of the n8n workflows live and how an importable workflow is produced from them.

### Modified Capabilities

None. The bot behaves as before.

## Impact

- Files: `n8n/booking.workflow.json`, a new script and test in `n8n/`, `.env.example`, `.env` (local), `.gitignore`.
- Docs and rules: `README.md`, `docs/booking.md`, `docs/reference-data.md`, `docs/README.md`, `CLAUDE.md`.
- Owner routine: run one command before importing; run one command after downloading an export from n8n.
- Git: commits get new hashes. Authors, committers and the git config stay as they are.
- No new dependencies. The live n8n instance is not touched.
