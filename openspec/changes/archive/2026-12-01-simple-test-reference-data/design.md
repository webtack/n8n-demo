# Design

## Context

See proposal.md for motivation. The workbook is built by `scripts/make_test_spreadsheet.py` (openpyxl) and is git-ignored. The generator currently creates sheets that include the rule sheets, the physiotherapy example, 11 demonstration appointments and 6 clients, and it writes the room value "Будь-який" into "Процедури-Кабінети". `n8n/check-appointment.test.js` carries its own fixture data inline and does not read the workbook (to be confirmed by `grep` in task 3.1), so regenerating the workbook cannot break it.

`checkAppointment` takes normalised data. It knows the marker "Будь-який" as a room of a procedure-room row (any room) and reads `data.rules`. With an empty rule list no rule applies, a room hosts one appointment at a time, and the specialist check never fires (no procedure is marked as needing a specialist). In the previous workbook rule 4 tied the doctor up for all the older procedures; without the rule sheets that protection is gone.

The sibling change `procedure-room-rules` is archived and committed (99d6b59); its specs are now the main specs `procedure-room-rules` and `concurrency-limits`, and the working tree is clean for the files this change touches.

## Goals / Non-Goals

**Goals:**
- A small, coherent, fully fictional reference data set that every later flow step (parse, doctor check, slot search, confirm) can run against.
- The any-room case written as an empty room cell, with the check still correct.
- A workbook with working structure, a small client sample and no appointments.
- A pinned, tested description of how the check behaves without rules.

**Non-Goals:**
- No bot or n8n workflow changes.
- No change to `check-appointment.js`.
- No rules sheets, capacity or physiotherapy example (they return in a later change).
- No use of the real clinic tables.

## Decisions

- **Empty room cell means any room (owner decision).** The procedure-room list stays a many-to-many link sheet, one row per procedure and room; the owner chose the empty cell over the word "Будь-який". A procedure with no row is an error. Alternatives rejected: a room column inside "Процедури" (a procedure in several rooms would repeat its duration and price, or the cell would need a delimited list without a drop-down); one room per procedure on the room sheet (does not express a procedure in several rooms; offered and rejected by the owner).
- **The check function stays unchanged; the normalisation maps an empty cell to its marker.** Google Sheets reads commonly drop or blank trailing empty cells, so the Code-node normalisation treats an empty string, a missing field and blanks as "any room" and passes the internal marker "Будь-який" to `checkAppointment`. The function and its 21 tests are untouched; the tests of the any-room scenarios keep exercising behaviour that the normalisation still uses. Alternative: teach the function to read an empty room itself, rejected because it changes code and tests for no change in behaviour. The mapping is pinned by new tests (task 3.2).
- **Delta to the archived specs.** `procedure-room-rules` is modified (room list states "empty = any room"; validation requirement follows; one requirement removed, see the delta). `concurrency-limits` is untouched: its rule rows reference "Будь-який" and "Будь-яка", and the test workbook has no rule rows. When the rule sheets return, that change decides whether an empty room cell also means every room in rule rows.
- **Rebuild by editing the generator, not the xlsx.** The workbook is generated and git-ignored. A backup of the previous file is made before regenerating (the owner closes it in Excel first).
- **Remove, not empty, the rule sheets.** The owner chose to drop them for now. Keeping empty sheets would invite filling them with unconfirmed rules.
- **Doctor-busy protection is inactive in the simplified workbook (accepted).** With no "Потрібен фахівець весь час" rule, one doctor may have overlapping appointments in two rooms; the check does not report it. The room check still stops two appointments in one room. This is a scenario of the spec, a note in `data-storage.md` and a test, so the gap is visible. Alternatives considered: keep one rule sheet with the single "every procedure ties the doctor up" rule (rejected, the owner dropped the sheets); make a doctor busy by default (rejected here, it changes the check and the archived `concurrency-limits` spec).
- **Data set.** Small, internally consistent, names are the keys:

  | Sheet | Content |
  |---|---|
  | Лікарі | Коваль, Шевчук, Бондар, Лисенко, all active |
  | Кабінети | Кабінет 1, Кабінет 2, Кабінет 3, all active |
  | Процедури (min / UAH) | Консультація 30/500, Первинний огляд 20/300, Масаж 60/800, Масаж спини 30/500, Лімфодренаж 60/900, Лазерна епіляція 45/1200, Мезотерапія 60/1500, Біоревіталізація 45/2000, Чистка обличчя 60/900, Пілінг 45/1000 |
  | Процедури-Кабінети | Empty room: Консультація, Первинний огляд, Чистка обличчя. Кабінет 1 and Кабінет 2: Масаж, Масаж спини, Лімфодренаж. Кабінет 3: Лазерна епіляція, Пілінг. Кабінет 2: Мезотерапія, Біоревіталізація |
  | Лікарі-Процедури | Коваль: Консультація, Первинний огляд, Масаж, Масаж спини, Лімфодренаж. Шевчук: Консультація, Первинний огляд, Лазерна епіляція, Чистка обличчя, Пілінг. Бондар: Масаж, Мезотерапія, Біоревіталізація, Чистка обличчя, Пілінг. Лисенко: Консультація, Первинний огляд, Мезотерапія, Біоревіталізація |
  | Графік роботи | Коваль and Шевчук Пн-Пт 09:00-18:00; Бондар Пн-Пт 12:00-20:00; Лисенко Пн, Ср, Пт 10:00-16:00 (part-time, so the weekday check has a real case) |
  | Клієнти | Іваненко Іван +380 50 000 00 01 ("Постійний клієнт"), Іваненко Іван +380 67 000 00 02 ("Тезка клієнта вище"), Петренко Марія +380 50 000 00 03, Сидоренко Ольга +380 63 000 00 04, Мельник Анна +380 97 000 00 05, Гончар Петро +380 99 000 00 06 (all invented) |
  | Адміни | Тест Адмін А, Тест Адмін Б with fake Telegram ids, both active |

  Every procedure has a room row and a doctor; every doctor has skills and hours. Procedures are ordinary cosmetology and massage items with invented prices, so nothing resembles the clinic's real rules. This is the data set the apply step uses unless the owner changes it.
- **"Списки" keeps one list** (client display names, "Прізвище Ім'я · Телефон"). The room list with "Будь-який" and the procedure list with "Будь-яка" are removed because nothing uses them without the rule sheets and without the special room value; the room drop-down of "Процедури-Кабінети" reads "Кабінети" directly and allows an empty cell.
- **Live sheets keep structure.** "Записи" and "Журнал" keep headers, formats, drop-downs and validation; "Розклад дня" keeps its formulas and date cell. The demonstration appointments and the "broken on purpose" comment are removed; the check scenarios live in the tests of `n8n/`.
- **"Про таблицю" is rewritten**: what each sheet is, that all data is invented, that an empty room means any room, that rule sheets are not part of the workbook yet, and that the check is done by the bot.

## Risks / Trade-offs

- [A forgotten room cell silently means any room instead of failing] → accepted by the owner; the note "Про таблицю" says so, and a procedure with no row at all still fails.
- [Doctor double-booking across rooms goes undetected in the simplified workbook] → stated in the spec, docs and a test; follow-up decision for the owner.
- [The sheet read returns a missing or blank room instead of an empty string] → the normalisation treats all three as "any room" and tests pin it.
- [Main specs change under an archived change] → the delta uses MODIFIED with full blocks and REMOVED with reason and migration; `openspec validate --strict` runs in task 5.1.
- [A hand-made xlsx in `data/` could be overwritten] → the generator writes only the test path; the backup is made before regeneration; real tables in `data/` are never opened.
- [The fictional data may be mistaken for real clinic data] → the note sheet says all data is invented; names and prices are generic.

## Open Questions

1. Should a doctor be busy by default when no rule says otherwise (one appointment at a time per doctor)? It changes the check and the archived `concurrency-limits` spec, so it belongs to a separate change, decided after the rule sheets return.
2. Should an empty room also mean "every room" in rule rows when the rule sheets return? Belongs to that later change; this change leaves `concurrency-limits` untouched.
