# Design

## Context

- n8n imports a ready JSON file and does not read this project's `.env`.
- `n8n/booking.workflow.json` refers to 11 Data Tables (`dataTableId`, with the table name in `cachedResultName`), one spreadsheet (`documentId`, three nodes) and three credentials (`telegramApi`, `openAiApi`, `googleApi`). Its `meta.note` already claims they are placeholders.
- `n8n/reference-data-check.workflow.json` already uses `REPLACE_WITH_YOUR_<NAME>_TABLE`.
- In history these identifiers occur only in versions of `n8n/booking.workflow.json`, and no version holds an identifier that the current one lacks. No remote is configured.
- `n8n/sync-code-nodes.js` rewrites exports but does not touch identifiers; no test reads them.
- Node 20.20 is used, so `util.parseEnv` is available.

## Goals / Non-Goals

**Goals:** see the specs; no new dependencies; one command in each direction.

**Non-Goals:**
- Changing the commit author or committer, the name in `LICENSE` or the git config. The owner does not want to hide their identity.
- Changing spreadsheet sharing or replacing the spreadsheet.
- Other `.gitignore` hardening (for example `data/`).
- The Telegram variables already in `.env`.

## Decisions

**Generate local import files.** The committed export holds placeholders; `n8n/<workflow>.workflow.local.json` (ignored by `n8n/*.workflow.local.json`) is generated from it and `.env`. The name does not end in `.workflow.json`, so the sync script and tests that scan for committed exports skip it. Alternative: `$env` expressions inside n8n. Rejected by the owner: it depends on instance settings that often block environment access (not verified for this instance), and does not cover credential references.

**One script, `n8n/workflow-ids.js`, with a single mapping** of variable name, placeholder and the way to find the reference:

| Variable | Placeholder | Found by |
|---|---|---|
| `N8N_TABLE_<NAME>` | `REPLACE_WITH_YOUR_<NAME>_TABLE` | `dataTableId.cachedResultName` |
| `N8N_SPREADSHEET_ID` | `REPLACE_WITH_YOUR_SPREADSHEET_ID` | `documentId` |
| `N8N_CREDENTIAL_TELEGRAM` / `_OPENAI` / `_GOOGLE` | `REPLACE_WITH_YOUR_<NAME>_CREDENTIAL` | credential type |

`<NAME>` is one of: `ADMINS`, `CLIENTS`, `DOCTORS`, `DOCTOR_PROCEDURES`, `DRAFTS`, `PROCEDURES`, `PROCEDURE_ROOMS`, `ROOMS`, `RULES`, `RULE_PROCEDURES`, `WORK_SCHEDULE`.

Usage: no argument builds the `n8n/*.workflow.local.json` files; `--strip <downloaded.json> <workflow>` writes `n8n/<workflow>.workflow.json`.

**Filling replaces placeholder values; stripping works by structure.** Stripping needs no `.env` and also catches an identifier that changed since `.env` was written (a recreated table). It removes `cachedResultUrl`, the spreadsheet's `cachedResultName` and `meta.instanceId`; table names and credential names stay.

**A variable is required only if some export uses its placeholder.** All missing ones are reported together and nothing is written.

**History rewrite with `git filter-branch --tree-filter`.** It ships with git; `git filter-repo` is not installed. The filter runs a throwaway script kept outside the repository, which replaces each real value in `n8n/booking.workflow.json` with its placeholder. Authors, committers, dates and messages stay. A `git bundle` backup is made first, outside the repository.

## Risks / Trade-offs

- [A downloaded export is copied over the committed one without `--strip`] → the tests fail; run them before committing. There is no git hook.
- [A downloaded export may carry `pinData` with real data] → not covered by this change; check it when reviewing the diff.
- [Importing the committed file by mistake] → nodes show unresolved tables; docs point to `*.workflow.local.json`.
- [History rewrite damages the repository] → restore from the bundle.
- [The spreadsheet id was visible locally for some time] → nothing was pushed; the owner can still check that link sharing is off.

## Migration Plan

1. Fill `.env` from the current export **before** replacing the values.
2. Replace the values with placeholders, generate the local files and compare them with the previous export: the identifiers must match. No re-import is needed, since n8n keeps the same ids.
3. After the owner has committed the change, rewrite the history with the owner's confirmation. This must happen before any remote is added.

Rollback: before the rewrite, revert the commit; after it, restore from the bundle.
