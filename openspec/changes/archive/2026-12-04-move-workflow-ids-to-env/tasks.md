# Tasks

## 1. Script and configuration

- [x] 1.1 Add the 15 variables to the local `.env`, taking the values from the current `n8n/booking.workflow.json` before it is changed; add `.env.example` with the same names and no values. Verify: `git check-ignore .env` succeeds, `.env.example` is not ignored and holds no values.
- [x] 1.2 Add `n8n/workflow-ids.js` (mapping, fill, strip; English comments and JSDoc with `@example`) and `n8n/*.workflow.local.json` to `.gitignore`. Add `n8n/workflow-ids.test.js` with fictional ids covering: fill, all missing variables reported with nothing written, strip (including removed links and an unrecognised table or credential). Verify: `node --test n8n/workflow-ids.test.js` passes.

## 2. Placeholders in the exports

- [x] 2.1 Strip `n8n/booking.workflow.json` and make `meta.note` match; add the test that every committed `n8n/*.workflow.json` refers to tables, spreadsheet and credentials only by placeholders and has no links with ids. Verify: `node n8n/sync-code-nodes.js` reports no difference and `node --test n8n/` passes; the test fails when one value is temporarily replaced by a fake id.
- [x] 2.2 Run the build and compare `n8n/booking.workflow.local.json` with the export of `HEAD`. Verify: every table, spreadsheet and credential id is identical, and `git status` does not list the local files.
- [x] 2.3 Update `README.md`, `docs/booking.md` (setup: filling `.env`, where to find each id, building, importing `n8n/booking.workflow.local.json`, `--strip` after editing in n8n), `docs/reference-data.md` (check workflow import) and `docs/README.md`, with command examples. Verify: the documented commands run as written.
- [x] 2.4 Update the sections of `CLAUDE.md` about workflow files and imports to the new routine, and the matching memory note. Verify: no statement left that the committed export carries the project's ids or imports as is.
- [x] 2.5 Ask the owner to import `n8n/booking.workflow.local.json` into a new workflow and confirm that tables and credentials resolve. Verify: the owner's confirmation (or record that it was skipped).

## 3. Git history

- [x] 3.1 Wait until the owner asks to commit and the working tree is clean; confirm no remote is configured. Verify: `git status --porcelain` and `git remote` are empty.
- [x] 3.2 Get the owner's explicit confirmation, create a `git bundle` backup outside the repository, then rewrite all commits with `git filter-branch` as in the design (identifiers only). Verify: the bundle passes `git bundle verify`; the commit count, authors, committers, dates and messages are unchanged; the working tree equals the one before the rewrite.
- [x] 3.3 Remove `refs/original`, expire the reflog and prune. Verify: a search of all objects and commit messages finds none of the 15 values, no document refers to an old commit hash, and `node --test n8n/` passes. Tell the owner where the backup is, as it still holds the ids.
