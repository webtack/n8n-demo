# Proposal

## Why

Two kinds of room rule are needed in the spreadsheet: which rooms a procedure may be performed in, and how many appointments may run at the same time. Today the first is stated in two places (a "Будь-який кабінет" column in "Процедури" and the rows of "Процедури-Кабінети"), and the second does not exist: every room and every doctor is treated as "one appointment at a time". Some rooms (for example a physiotherapy room with several beds and a limited number of devices) and some procedures (manual ones that tie a specialist up, machine ones that do not) need more. The rules must be stated once, in readable sheets, and the same way for every room.

## What Changes

- Allowed rooms: the room cell of a "Процедури-Кабінети" row accepts the special value "Будь-який" besides the rooms from "Кабінети". The column "Будь-який кабінет" is removed from "Процедури".
- Procedure rules: two new sheets. "Правила процедур" holds one rule per row (number, room or "Будь-який", rule kind, value); "Правила-Процедури" links each rule to the procedures it applies to, one row per rule and procedure (a procedure from "Процедури" or "Будь-яка"). Rule kinds: "Макс. одночасно" (number) and "Потрібен фахівець весь час" (так/ні). All applicable rules apply together; there is no precedence between rules.
- Room capacity is a rule too: "Макс. одночасно" with the procedure "Будь-яка". A room with no such rule hosts one appointment at a time.
- "Процедури" keeps name, duration, price and the active flag only.
- Validation is code, not spreadsheet formulas: one pure function (`n8n/check-appointment.js`) takes the rows of the sheets and an appointment and returns "ОК" or the reasons; the same file is used in the n8n Code node. It counts the largest number of appointments running at the same moment, not the number that merely overlap the new one. The spreadsheet holds data only; the only formulas left are helper lists that feed drop-downs.
- Default procedure duration may be overridden per appointment.
- Fictional physiotherapy room as the worked example and test data; the demonstration appointments live in the tests, not in the workbook.
- `scripts/make_test_spreadsheet.py` is updated, `data/clinic-test-spreadsheet.xlsx` regenerated, `docs/decisions/data-storage.md` updated, `n8n/check-appointment.js` and its tests added.
- **BREAKING** (test workbook only): the "Будь-який кабінет" column disappears.

## Capabilities

### New Capabilities
- `procedure-room-rules`: how the spreadsheet states which rooms a procedure may use and how a booking's room is validated against it.
- `concurrency-limits`: how the spreadsheet states how many appointments may run at once in a room and for a specialist, by procedure rules, and how a booking is validated against it.

### Modified Capabilities

None. There are no main specs yet.

## Impact

- `scripts/make_test_spreadsheet.py`, `data/clinic-test-spreadsheet.xlsx` (generated, git-ignored).
- `n8n/check-appointment.js`, `n8n/check-appointment.test.js` (new).
- `docs/decisions/data-storage.md`, `docs/proposals/admin-booking-flows.md`.
- The future bot must apply the same rules; the rules live in the sheets so the bot and the sheet agree.
