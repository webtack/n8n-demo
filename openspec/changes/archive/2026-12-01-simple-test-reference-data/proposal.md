# Proposal

## Why

The test workbook has grown by accretion: demonstration appointments, a fictional physiotherapy room with rules whose assumptions the clinic has not confirmed, and rule sheets that the simplest booking flow does not need yet. The next step is the simplest flow (Google Sheets is the single source of truth, no database, no sync, see `docs/decisions/data-storage.md`), and it needs a small, coherent set of fictional reference data to build on. The owner also wants the any-room case written the simple way: an empty room cell, not a special word.

## What Changes

- `data/clinic-test-spreadsheet.xlsx` is regenerated from scratch by `scripts/make_test_spreadsheet.py` (the owner allowed deleting everything in this fictional test file).
- Reference sheets are kept and filled with a small coherent set of fictional data: "Лікарі", "Кабінети", "Процедури", "Процедури-Кабінети", "Лікарі-Процедури", "Графік роботи", "Адміни".
- In "Процедури-Кабінети" (many procedures to many rooms, one row per pair) an **empty room cell means the procedure may be performed in any room**. The special value "Будь-який" is dropped from the workbook. A procedure with no row at all is an error ("not performed in this room").
- The sheets "Правила процедур" and "Правила-Процедури" are removed from the test workbook for now, together with the physiotherapy example and its unconfirmed assumptions. They return in a later change together with room capacity.
- "Записи" and "Журнал" are emptied to headers only (drop-downs, formats and validation stay). "Клієнти" keeps a few fictional clients for testing, including two namesakes with different phones.
- "Списки" keeps only the client display-name list (the room list with "Будь-який" and the procedure list with "Будь-яка" are no longer used). "Розклад дня" and "Про таблицю" stay; the note is rewritten.
- `n8n/check-appointment.js` is not changed. The Code-node normalisation turns an empty, missing or blank room cell into the function's internal any-room marker. New tests pin that normalisation and the behaviour with absent or empty rules (room hosts one appointment at a time; the specialist check is inactive because no rule ties a doctor up, see design.md).
- The archived specs of `procedure-room-rules` are changed: the room list states "empty room = any room" instead of "Будь-який", the requirement about "Будь-який" not being a bookable room is removed, and the validation requirement follows.
- `docs/decisions/data-storage.md` is updated in the same change.
- **BREAKING** (test workbook and spec only): "Будь-який" disappears as a room value; a workbook that still holds it would be read as an unknown room.

## Capabilities

### New Capabilities
- `test-workbook`: which sheets the fictional test workbook holds, what the reference and client sheets contain, that appointments and the log start empty, and how the appointment check behaves when the workbook has no procedure rules.

### Modified Capabilities
- `procedure-room-rules`: the room of a procedure-room row may be empty meaning any room (instead of "Будь-який"); the requirement that "Будь-який" is not a bookable room is removed; booking validation accepts the room through a row with that room or a row with an empty room.

`concurrency-limits` is not changed: its requirements describe rule rows, and the test workbook has none. Whether an empty room also means "every room" in rule rows is left to the change that brings the rule sheets back (design.md, Open Questions).

## Impact

- `scripts/make_test_spreadsheet.py` (reference data, empty room cell, removed rule sheets, client sample, empty live sheets, rewritten note).
- `data/clinic-test-spreadsheet.xlsx` (generated, git-ignored; a backup of the previous file is made first).
- `n8n/check-appointment.no-rules.test.js` (new tests; the code under test is not changed).
- `openspec/specs/procedure-room-rules` (through the delta in this change, applied at archive).
- `docs/decisions/data-storage.md`.
- No effect on the n8n sandbox workflow; the real clinic tables are not touched.
