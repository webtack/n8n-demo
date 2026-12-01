# Proposal

## Why

The owner decided on 2026-12-01 that reference data (clients, doctors, rooms, procedures, their links, working hours, rules, administrators) lives in n8n Data Tables, and that Google Sheets keeps only the appointments and the log plus, later, a read-only copy of the reference data. This reverses decision 1 of `docs/decisions/data-storage.md` ("Google Sheets is the single source of truth"). The appointment check (`n8n/check-appointment.js`) already exists but nothing feeds it real data yet; the Data Tables are the first place it can read from, without needing a Google spreadsheet.

## What Changes

- Create Data Tables for all reference data and fill them with the fictional test dataset (same data as the test workbook).
- Add a pure normaliser that turns the rows of those tables into the `data` object the appointment check expects, and reports broken references and duplicates instead of ignoring them.
- Record that records are deactivated (an `active` flag), not deleted.
- Prove the chain in n8n: read the tables, normalise, run the check on a sample appointment.
- Rewrite `docs/decisions/data-storage.md` and the `docs/` entry point to the new decision; add a `docs/` page for the reference data tables.
- Rewrite the wording of two existing specs that name "the spreadsheet" as the place where rules are held.

Not in this change (later changes, in this order): reading and writing "Записи" in Google Sheets; adding a client by text or voice message; the read-only copy of reference data in Sheets, pushed after each change, with a manual "sync" button; renaming records; reworking the test workbook and `scripts/make_test_spreadsheet.py` to the new sheet set.

## Capabilities

### New Capabilities
- `reference-data-store`: where reference data lives (Data Tables as the source of truth), how it is read into the form the appointment check needs, integrity reporting, and deactivation instead of deletion.

### Modified Capabilities
- `procedure-room-rules`: the procedure-room list and the empty-room reading are stated for the reference data store instead of the spreadsheet.
- `concurrency-limits`: the rule list and its link list are held in the reference data store instead of the spreadsheet.

## Impact

- New code: `n8n/reference-data.js` with tests; a seed file generated from the fictional data in `scripts/make_test_spreadsheet.py`.
- n8n instance: new Data Tables, a new `active` column on the existing `doctors` table, one small workflow for the end-to-end proof. Written through the n8n MCP only with the owner's consent.
- Docs: `docs/decisions/data-storage.md`, `docs/README.md`, new `docs/reference-data.md`.
- Unchanged: `test-workbook` spec and the workbook generator (reworked in a later change), `check-appointment.js` behaviour (only its JSDoc wording).
