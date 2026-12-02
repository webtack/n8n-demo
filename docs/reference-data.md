# Reference data (n8n Data Tables)

The clinic's reference data lives in n8n **Data Tables**, one table per list. They are the source of truth: the appointment check reads them and never reads a spreadsheet for this data. Why: [decisions/data-storage.md](decisions/data-storage.md).

All values below are **fictional** test data. The clinic's real data has not been loaded. The one exception is `admins`, which may also hold the real Telegram ids of people who test the bot: keep those only in the n8n table, never in the repository.

## The tables

Table and column names are English; stored values are Ukrainian. In every table with an `active` column, a record is switched off with `active = false` and is never deleted (see "Everyday use").

| Table | Holds | Columns | Example row |
|---|---|---|---|
| `clients` | Clients | `last_name`, `first_name`, `phone`, `note`, `active` | `Іваненко`, `Іван`, `+380 50 000 00 01`, `Постійний клієнт`, `true` |
| `doctors` | Doctors | `name`, `aliases` (lower-case forms used by the learning bot, comma separated), `active` | `Коваль`, `коваль, коваля, ковалю, ковалем`, `true` |
| `rooms` | Rooms | `name`, `active` | `Кабінет 1`, `true` |
| `procedures` | Procedures | `name`, `duration_min`, `price`, `active` | `Масаж`, `60`, `800`, `true` |
| `procedure_rooms` | Rooms where a procedure may be performed, one row per pair | `procedure`, `room` | `Масаж`, `Кабінет 1` |
| `doctor_procedures` | Which doctor performs which procedure, one row per pair | `doctor`, `procedure` | `Коваль`, `Масаж` |
| `work_schedule` | Working hours, one row per doctor and weekday | `doctor`, `day` (`Пн`…`Нд`), `start`, `end` (text `HH:MM`) | `Коваль`, `Пн`, `09:00`, `18:00` |
| `rules` | Procedure rules (empty for now) | `rule_id`, `room`, `kind`, `value` | `1`, `Кабінет Фізіо`, `Макс. одночасно`, `3` |
| `rule_procedures` | Procedures each rule is linked to (empty for now) | `rule_id`, `procedure` | `1`, `Будь-яка` |
| `admins` | Administrators allowed to use the bot | `name`, `telegram_id`, `active` | `Тест Адмін А`, `1000001`, `true` |

Things to know:

- **Names are the keys.** Doctors, rooms and procedures are linked by their name, and a client is identified by the label `Прізвище Ім'я · Телефон` (for example `Іваненко Іван · +380 50 000 00 01`), so namesakes are told apart by phone.
- **An empty room in `procedure_rooms` means "any room".** `Консультація` with an empty room can be performed in every room. An empty room prevails over concrete rooms of the same procedure. A procedure with no row cannot be booked at all.
- **`rules` and `rule_procedures`** hold the capacity and specialist rules described in [decisions/data-storage.md](decisions/data-storage.md#procedure-rules). They are empty, so a room hosts one appointment at a time. A rule's room may be `Будь-який`, and its procedure `Будь-яка`.
- **The rest of the code reads the tables through** `n8n/reference-data.js` (`buildReferenceData(tables)`), which builds the data for `n8n/check-appointment.js` and lists the integrity problems below.

## Everyday use

Edit the tables in n8n: **Data tables**, open the table, edit in the grid.

**Add a client** (example: Ольга Коваленко, phone `+380 50 000 00 07`):

1. Open the `clients` table and add a row.
2. `last_name` = `Коваленко`, `first_name` = `Ольга`, `phone` = `+380 50 000 00 07`, `note` empty or free text, `active` = `true` (leave nothing unset).
3. The booking check now accepts the label `Коваленко Ольга · +380 50 000 00 07`. A second client with the same name and phone is reported as a duplicate; a namesake needs a different phone.

**Add an administrator** (lets a person use the booking bot, see [booking.md](booking.md#who-may-use-the-bot)):

1. Ask the person to send the bot any message. The reply `Доступ лише для адміністраторів. Ваш Telegram id: 123456789` shows their id.
2. Open the `admins` table and add a row: `name` = how they appear in the column `Створив`, `telegram_id` = `123456789`, `active` = `true`.
3. Their next message is processed.

To take access away, set `active` to `false`.

**Add a doctor:** add a row to `doctors` (`active` = `true`), then rows in `doctor_procedures` (what they perform) and `work_schedule` (one row per weekday). A doctor without procedures or hours cannot be booked.

**Add a procedure:** add a row to `procedures`, at least one row to `procedure_rooms` (empty room for any room) and one row to `doctor_procedures`. Otherwise the check reports it as a procedure that cannot be booked.

**Change a record:** edit the cell. Do not edit a name that other tables or old appointments refer to, see the next point.

**Deactivate a record** (a doctor who left, a closed room, a client who asked to be removed): set `active` to `false`. An inactive client is no longer offered, an inactive doctor is reported as not available, an inactive room counts as not existing for new bookings, an inactive administrator can no longer use the bot.

**Do not delete and do not rename.** Appointments store names, so deleting or renaming a record would leave old appointments pointing at something that no longer exists. Rename is a planned feature (it would rewrite old appointments); until then deactivate the old record and add a new one.

## Integrity problems

The normaliser never repairs or hides a broken record; it returns a list `problems`, each with `table`, `record`, `code` and `message`. Nothing shows the list to an administrator yet; the workflow in "Checking the data" returns it.

| Code | Meaning | Fix |
|---|---|---|
| `empty-name` | A required name (client last or first name, doctor, room, procedure, admin, or a link's name) is empty | Fill it in |
| `active-unset` | The `active` cell of a record is empty; the record is read as inactive | Set `true` or `false` |
| `duplicate` | Two active records have the same name (clients: same label) | Deactivate or correct one |
| `unknown-reference` | A link or rule names a doctor, room, procedure or rule that is not in its table (`Будь-який` and `Будь-яка` are allowed) | Fix the spelling or add the record |
| `no-room` | An active procedure has no row in `procedure_rooms` | Add a row |
| `no-doctor` | An active procedure has no active doctor in `doctor_procedures` | Add a row or activate a doctor |

## Checking the data

The workflow **Reference data check** (`n8n/reference-data-check.workflow.json`) reads the ten tables, normalises them and runs the appointment check on one appointment. It only reads; it writes nothing and does not touch the learning bot "Clinic".

How to use it:

1. In n8n choose **Import from file** and select `n8n/reference-data-check.workflow.json`.
2. In each of the ten `Get <table>` nodes select the table of that name (the file holds placeholders such as `REPLACE_WITH_YOUR_CLIENTS_TABLE`).
3. Run it with **Execute workflow**. The `Check` node outputs `{problems, result}`:
   - `problems` is the integrity list from the table above; `[]` means the data is clean.
   - `result` is the check of the sample appointment (Monday 2026-12-07, 10:00–11:00, Коваль, Кабінет 1, Масаж, client `Іваненко Іван · +380 50 000 00 01`): `{"ok": true, "reasons": []}`.

To check another appointment, pin data on the `Start` node as `{"appointment": {"date": "2026-12-07", "start": "10:00", "end": "11:00", "doctor": "Коваль", "room": "Кабінет 3", "client": "Іваненко Іван · +380 50 000 00 01", "procedure": "Масаж", "status": "Підтверджено"}}`. With room `Кабінет 3` the result is `room-not-allowed`, because Масаж is performed only in Кабінет 1 and Кабінет 2.

Each `Get <table>` node returns all rows and has "Always Output Data" on, so an empty table (`rules`, `rule_procedures`) does not stop the chain. The `Check` node holds the code of `n8n/reference-data.js` and `n8n/check-appointment.js` with comments removed, each wrapped so the two files can sit in one node; when either file changes, paste it again. The pasted code is kept as its own file, `n8n/nodes/reference-data-check/check.js`, and `node n8n/sync-code-nodes.js` checks that it matches the workflow export (see [booking.md](booking.md)).

## Fictional starting data and the seed

The tables were filled from `n8n/seed/reference-data.seed.json`: 4 doctors, 3 rooms, 10 procedures, their links, working hours (one doctor is part-time), 2 administrators and 6 clients (two namesakes with different phones). The same file is generated from the same constants as the test workbook, so the two cannot drift. Regenerate it with:

```bash
python3 -m venv .venv && .venv/bin/pip install openpyxl
.venv/bin/python scripts/make_test_spreadsheet.py /tmp/test.xlsx --seed-json n8n/seed/reference-data.seed.json
```

The seed is a one-time load into new tables; it does not update tables that already hold data. The doctors `Коваль`, `Шевчук` and `Бондар` also belong to the learning bot, which reads `name` and `aliases` of `doctors`.

## Open points

Backup and restore of Data Tables, their size limits and renaming records are not settled; see [decisions/data-storage.md](decisions/data-storage.md#open-questions). Rows cannot be deleted through the n8n MCP, only in the n8n editor.
