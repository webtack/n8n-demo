# Proposal

## Why

One doctor can be booked for two manual procedures at the same time in different rooms (seen live on 2026-12-02: two massages with one doctor, 14:00-15:00). The check already prevents this for procedures marked "Потрібен фахівець весь час", but the rule tables are empty, so no procedure is marked. This is an accepted gap in `docs/decisions/data-storage.md` that looks like a bug in everyday use and in a demo.

## What Changes

- The fictional data gets one rule of the kind "Потрібен фахівець весь час" = "так" for every room, linked to every procedure except "Лімфодренаж".
- A doctor can then no longer have two such procedures at the same moment; "Лімфодренаж" can still run in parallel with another appointment of the same doctor.
- No capacity rules are added: a room still hosts one appointment at a time.
- The test workbook is unchanged (it has no rule sheets).

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `reference-data-store`: "Fictional starting data" no longer requires empty rule tables.

## Impact

- `scripts/make_test_spreadsheet.py` (seed output only) and `n8n/seed/reference-data.seed.json`.
- A test of the seed data; no change to `n8n/check-appointment.js` or the workflows.
- `docs/reference-data.md`, `docs/decisions/data-storage.md`, `docs/booking.md`.
- The owner adds the rows to the n8n Data Tables `rules` and `rule_procedures`.
- The list of procedures is an assumption about fictional data, not the clinic's rules.
