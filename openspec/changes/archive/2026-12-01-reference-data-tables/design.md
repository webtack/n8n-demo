# Design

## Context

See proposal.md for the decision. Current state, from the code and docs that were read:

- `n8n/check-appointment.js` is a pure function. Its `data` argument has `clients` (labels), `doctors` and `rooms` (`{name, active}`), `procedureRooms`, `skills`, `schedule`, `rules` (each with `procedures[]`) and `appointments`. It is documented as "normalised content of the spreadsheet"; the shape does not change.
- The n8n instance has two Data Tables, `drafts` and `doctors` (columns `name`, `aliases`; fictional Коваль, Шевчук, Бондар). The sandbox "Match doctor" node reads `doctors`. `doctors` is not the same list as the test workbook's four doctors yet.
- `scripts/make_test_spreadsheet.py` holds the fictional dataset as constants (clients, doctors, rooms, `PROCEDURES`, `PROCEDURE_ROOMS`, `SKILLS`, `HOURS`, admins).
- Lessons from the sandbox: a Get-rows node over an empty table returns no item unless `alwaysOutputData` is on; the n8n MCP can create tables, add columns and add rows but cannot delete rows; writes through the MCP need the owner's consent.

## Goals / Non-Goals

**Goals:**
- One table per reference list, readable in one pass, with a pure normaliser that is unit-tested outside n8n and pasted into a Code node.
- Integrity problems surfaced as data, so a later bot can show them to an administrator.
- Seed data derived from the existing fictional dataset, not typed twice.

**Non-Goals:**
- Anything about Google Sheets (reading "Записи", the read-only copy, the sync button); the workbook generator keeps its current sheet set.
- Editing the tables through the bot (add client, update, deactivate by message). Until then the owner edits in the n8n Data Table editor.
- Renaming a record; names stay keys (see Decisions).
- Changing the behaviour of `checkAppointment`.

## Decisions

**1. Ten tables, English snake_case names, Ukrainian values.**
`clients` (`last_name`, `first_name`, `phone`, `note`, `active`), `doctors` (existing `name`, `aliases` plus `active`), `rooms` (`name`, `active`), `procedures` (`name`, `duration_min`, `price`, `active`), `procedure_rooms` (`procedure`, `room`), `doctor_procedures` (`doctor`, `procedure`), `work_schedule` (`doctor`, `day`, `start`, `end`), `rules` (`rule_id`, `room`, `kind`, `value`), `rule_procedures` (`rule_id`, `procedure`), `admins` (`name`, `telegram_id`, `active`).
Names of tables and columns are technical and stay in English like the existing `drafts`/`doctors`; stored values that the check matches verbatim keep their Ukrainian form ("Будь-який", "Будь-яка", "Макс. одночасно", "Пн"…"Нд"). `active` is a boolean column; the check receives it as a boolean. Times are strings "HH:MM". The rule `value` is a string; the normaliser turns whole-number text into a number for "Макс. одночасно" and leaves anything else untouched so the check reports it.
Alternative: one generic key-value table. Rejected: loses column types and makes manual editing in the n8n editor unreadable.

**2. Names remain the keys.**
The check, the appointment rows in the spreadsheet and the bot all identify doctors, rooms, procedures and clients by name or label. Introducing surrogate ids now would force an id column into "Записи" and a lookup in every step. Consequence: a record is never deleted and, in this change, never renamed (non-goals); a rename would have to rewrite old appointments and is designed with the bot's edit menu later.
Alternative: ids everywhere. Deferred because the appointment sheet format is not decided yet.

**3. The normaliser is a pure function in `n8n/reference-data.js`.**
`buildReferenceData(tables)` takes the rows of each table (arrays of plain objects; items that are empty objects, as an empty table returns, are dropped) and returns `{data, problems}`. `data` has the exact shape documented in `check-appointment.js` with `appointments: []` (filled by the later "Записи" change). `problems` is a list of `{table, record, code, message}`; the function never throws on bad data. Like `check-appointment.js` it has no dependencies and is pasted into an n8n Code node; tests run with `node --test n8n/`.
Alternative: normalise inside Code nodes only. Rejected: untestable, and the logic would drift from the check.

**4. Client label is composed in code.**
`Прізвище Ім'я · Телефон` is built by the normaliser, replacing the formula of the sheet "Списки". Same display as before, no formula to trust.

**5. Reading is ten Get-rows nodes into one Code node.**
Each node has `alwaysOutputData` on and returns all rows; the Code node reads them by node name and calls `buildReferenceData`. The data tables are inside n8n, so there is no external API limit to plan around (the Google 60-reads-per-minute limit applies only to the later "Записи" reads).
Alternative: one table per call through the MCP at run time. Not applicable; the MCP is for building, not for running.

**6. Seed from the generator's constants.**
A `--seed-json` option on `scripts/make_test_spreadsheet.py` writes `n8n/seed/reference-data.seed.json` from the same constants the workbook uses, so the workbook and the tables cannot drift. The seed is loaded into the tables through the MCP once, into new or freshly emptied tables, because rows cannot be deleted through it. The sandbox doctors (Коваль, Шевчук, Бондар) stay in `doctors` for now; the seed adds the workbook doctors and sets `active` on all, and the sandbox keeps working because it only reads `name` and `aliases`.

**7. Proof in n8n is a separate small workflow.**
A manual-trigger workflow "Reference data check" reads the ten tables, normalises, and runs `checkAppointment` on a sample appointment, run with `test_workflow`. The bot workflow "Clinic" is not touched, so the live sandbox bot keeps working.

## Risks / Trade-offs

- **Data lives only in the n8n database** (no version history, no human-readable view until the Sheets copy exists) → keep the seed file and the export in git so the test data can be rebuilt; the real-data backup and restore is an open question below, to be settled before real data is loaded.
- **Names as keys** → no deletion and no rename in this change; stated in `docs/reference-data.md`.
- **Hand edits in the n8n editor can create broken links** → the normaliser reports them (spec "Broken data is reported, not ignored"); nothing runs the report automatically until the bot exists.
- **MCP cannot delete rows** → a seeding mistake is cleaned in the n8n editor by the owner, or the table is recreated.
- **Two doctor lists during the transition** (sandbox doctors and workbook doctors in one table) → the seed task merges them explicitly and states it in the docs; the sandbox "Match doctor" keeps working on `name`/`aliases`.

## Open Questions

- Backup and restore of Data Tables, and their size and row limits: not checked in the n8n documentation. To be checked before real clinic data is loaded; it does not change the specs or tasks of this change.
