# Tasks

## 1. Generator and test workbook

- [x] 1.1 In `scripts/make_test_spreadsheet.py` remove the "Будь-який кабінет" column from "Процедури" and update every reference to the shifted "Активна" column (find them with `grep`); comment the change. Verification: the script runs and "Процедури" has four columns.
- [x] 1.2 Add the helper column in "Кабінети" and point the room drop-down of "Процедури-Кабінети" at it; the "Записи" room drop-down stays on column A. Verification: the drop-down of "Процедури-Кабінети" offers "Будь-який", the one of "Записи" does not.
- [x] 1.3 Move Консультація, Первинний огляд and Чистка обличчя to rows with the room "Будь-який" in "Процедури-Кабінети". Verification: the three procedures have exactly one row each.

## 2. Documentation of the "Будь-який" rule

- [x] 2.1 Update `docs/decisions/data-storage.md`: replace the "any room" flag with the "Будь-який" row rule in the sheet table and in the paragraph about the test workbook, with an example row. Verification: no mention of the removed flag remains (`grep "any room"`).
- [x] 2.2 Check `docs/proposals/admin-booking-flows.md` and `docs/README.md` for statements about the flag; update only if they describe it. Verification: `grep` result reported.

## 3. Capacity and procedure rules in the workbook

- [x] 3.1 In `scripts/make_test_spreadsheet.py` add the sheets "Правила процедур" (number, room or "Будь-який", rule kind, value) and "Правила-Процедури" (rule number, procedure or "Будь-яка") with drop-downs for room, rule kind, так/ні, rule number (from "Правила процедур") and procedure (from "Процедури" plus "Будь-яка"); keep "Процедури" at four data columns (plus one helper formula column "Список для правил" that feeds the procedure drop-down) and do not add a capacity column to "Кабінети"; update every shifted column reference (find them with `grep`); comment the new code in English. Verification: the script runs, both sheets exist with their drop-downs.
- [x] 3.2 Add the fictional physiotherapy room, its procedures (20 minutes), the rule rows and link rows from design.md (capacity 3 as rule 1 linked to "Будь-яка"; "Потрібен фахівець весь час" = так for the two manual procedures and for the older procedures, so they keep tying the doctor up as before), fictional doctors with skills and working hours. Mark the assumptions of design.md Open Questions in "Про таблицю". Verification: the sheets show the rows listed in design.md.

- [x] 3.3 In `scripts/make_test_spreadsheet.py` remove the "Перевірка" column and its conditional formatting from "Записи", the sheet "Розрахунок", the formula column "Для всіх процедур" of "Правила процедур" and the demonstration appointments 12–33; keep the rules, links and physiotherapy data; update "Про таблицю". Keep the helper lists of the drop-downs. Verification: the script runs and no sheet other than the helper lists contains a formula (`grep` the generator and inspect the workbook).

## 4. Check code

- [x] 4.1 Write `n8n/check-appointment.js`: the pure function `checkAppointment(data, appointment)` of design.md, without dependencies, usable as a Code node body and exported for tests; JSDoc with `@example`; comments state the rules. Verification: the tests of 4.2 pass (`node --test n8n/`, 21 tests).
- [x] 4.2 Write `n8n/check-appointment.test.js` (`node --test`) with the fictional physiotherapy data as the fixture: one test per scenario of both specs (rule applies to every room, several procedures in a rule, several rules together, unknown rule kind, limit on one procedure, procedures counted together including a new СМТ, room capacity, room without capacity rule, specialist rules, overlaps that are not simultaneous, limit exceeded at one moment, cancelled appointment, changed duration, any room, restricted room, procedure without rows, mixed rows) and the order of checks. Verification: `node --test n8n/` passes.
- [x] 4.3 Regenerate `data/clinic-test-spreadsheet.xlsx` (backup of the previous file first; the owner closes it in Excel). Verification: sheet list and drop-downs inspected, and no check formulas remain.

## 5. Documentation

- [x] 5.1 Update `docs/decisions/data-storage.md`: the sheets "Правила процедур" and "Правила-Процедури", the rule contract, rule kinds, capacity as a rule, the specialist rule, the default of one at a time, the largest-simultaneous-count method with the physiotherapy example row set. Verification: `grep` for the new sheet name.
- [x] 5.3 Update `docs/decisions/data-storage.md`: the check is code (`n8n/check-appointment.js`) with its input and output, not a formula in the sheet; remove the sheet "Розрахунок", the "Перевірка" column and the 15-rule limit from the text; keep the rule contract. Verification: `grep` finds no "Розрахунок" and no formula-based validation in the document.
- [x] 5.2 Add the open questions of design.md to the admin questions in `docs/proposals/admin-booking-flows.md` (Ukrainian), merging with questions 16 and 18 where they overlap. Verification: new questions are numbered, not duplicated.

## 6. Helper lists in the sheet "Списки"

- [x] 6.1 In `scripts/make_test_spreadsheet.py` add the sheet "Списки" (marked "формули, не чіпати") with three lists: rooms with "Будь-який" first, procedures with "Будь-яка" first, client display names; remove the helper columns "Кабінети" C, "Процедури" E and "Клієнти" E; point the drop-downs of "Процедури-Кабінети" (room), "Правила-Процедури" (procedure) and "Записи" (client) at "Списки"; comment the code in English. This supersedes the helper columns of tasks 1.2 and 3.1. Verification: the script runs, "Процедури" has four columns and no row with only a helper cell filled, "Кабінети" has two columns, "Клієнти" four, and the three drop-downs offer the same values as before.
- [x] 6.2 Regenerate `data/clinic-test-spreadsheet.xlsx` (backup of the previous file first; the owner closes it in Excel). Verification: the sheet list shows "Списки"; the last non-empty row of every data sheet is a data row; formulas exist only in "Списки".
- [x] 6.3 Update `docs/decisions/data-storage.md`: add the sheet "Списки" to the sheet table, remove the helper column from the "Процедури" row and the "helper column C of Кабінети" reference, and state in the decisions that helper lists live in "Списки". Update "Про таблицю" text in the generator in the same task. Verification: `grep "helper column"` finds nothing about the removed columns.
