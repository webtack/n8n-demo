# Decision: where booking data lives

Status: decided on 2026-12-01 by the owner; it replaces the decision of 2026-11-30 ("Google Sheets is the single source of truth"). The reference-data tables described below are built and filled with fictional data (see [reference-data.md](../reference-data.md)), and the booking bot (see [booking.md](../booking.md)) reads and writes the sheets "Записи" and "Журнал" of a test spreadsheet. The real clinic tables have not been opened and are not part of this decision.

## Decision

1. **Reference data lives in n8n Data Tables, and they are the source of truth for it.** Reference data is: clients, doctors, rooms, procedures, the procedure-room links, the doctor-procedure links, working hours, procedure rules with their procedure links, and the administrator allow-list. One table per list. The appointment check reads this data from the tables, never from a spreadsheet.
2. **Google Sheets holds the appointments and the log**: the sheets "Записи" and "Журнал" (and the read-only day view "Розклад дня"), in one spreadsheet. The administrators view and correct appointments directly in the sheet.
3. **A read-only copy of the reference data in Google Sheets is planned for a later change.** The bot would push it after each change of the reference data, and an administrator could trigger a manual sync. It exists only so people can read the lists and so the drop-downs of "Записи" have a source; nobody edits it. It is not built yet.
4. **Technical, short-lived data stays in n8n Data Tables** as well: drafts (`drafts`). Administrators do not need to see it.
5. **Validation lives in n8n code, not in the sheet.** The check (`n8n/check-appointment.js`) validates every appointment against the reference data. Drop-down lists exist only on the appointment sheet "Записи", as a convenience for hand edits. No validation logic lives in cell formulas, because the behaviour of such formulas in Google Sheets was not verified and logic in cells is hard to test.
6. **Records are retired, not deleted, and names are the keys.** A record is switched off with its `active` flag, so old appointments keep naming a record that still exists. Renaming a record is not supported yet.
7. **Access to Google Sheets:** n8n connects with a Google **service account**; the spreadsheet is shared with the service account's email as an editor.

## Why

- The check needs the reference data on every booking. In n8n Data Tables it is read inside n8n with no external API, no per-minute limit and no dependency on a spreadsheet being available.
- The reference data is edited rarely and by few people, and the plan is to edit it through the bot (add a client by a message); the n8n Data Table editor is the interim way.
- Keeping the appointments in Google Sheets preserves the original requirement: the administrators work in spreadsheets and must be able to correct the schedule by hand.
- A second copy of the same data that people can edit would move the dirty-data problem to a sync boundary. The planned copy is therefore read-only and one-way.
- A service account does not expire (an OAuth app in "Testing" status may need re-authorisation about every 7 days; this is from general knowledge, not checked in the docs) and sees only the spreadsheets shared with it. A personal OAuth login would give the bot the rights of that whole Google account.

## Data Tables (reference data)

Names of tables and columns are technical and in English; stored values that the check matches verbatim stay Ukrainian ("Будь-який", "Будь-яка", "Макс. одночасно", "Пн"…"Нд"). Full column list and examples: [reference-data.md](../reference-data.md).

| Table | Purpose |
|---|---|
| `clients` | Last name, first name, phone, note, active flag. The check receives one label `Last First · phone` per active client; the phone tells namesakes apart. |
| `doctors` | Doctors with aliases and an active flag. |
| `rooms` | Rooms with an active flag. |
| `procedures` | Name, duration (min), price, active flag. |
| `procedure_rooms` | Allowed rooms per procedure, one row per pair. An **empty room** lets the procedure be performed in every room; an empty room prevails over concrete rooms of the same procedure, and a procedure with no row is an error (not performed in any room). |
| `doctor_procedures` | Which doctor performs which procedure, one row per pair. |
| `work_schedule` | Working hours per doctor and weekday, one row per doctor and day. |
| `rules`, `rule_procedures` | Procedure rules and the procedures each rule is linked to (see "Procedure rules"). |
| `admins` | Allow-list of administrators (name, Telegram id, active flag). |
| `drafts` | Technical: drafts of the booking bot, with their status. |

A normaliser, `n8n/reference-data.js` (`buildReferenceData(tables)`), turns the rows of these tables into the `data` object the check expects and returns a list of integrity problems (an unknown doctor in a link, a duplicate client, a procedure that cannot be booked…). It never repairs or drops a record silently. An empty room cell is read as the marker `Будь-який`, which `checkAppointment` reads as "any room"; the same mapping is pinned by `n8n/check-appointment.no-rules.test.js`.

## Spreadsheet layout

The bot uses only the sheets "Записи" and "Журнал". The other sheets, the drop-downs and the protected headers described here are the intended layout; the setup in [booking.md](../booking.md#setup) does not create them.

Everything an administrator sees is in Ukrainian and readable: sheet names, headers, "так"/"ні" instead of TRUE/FALSE, statuses as words ("Підтверджено", "Скасовано"), weekdays as "Пн"…"Нд".

| Sheet | Purpose |
|---|---|
| Записи | One row per appointment: number, date, start, end, doctor, room, client, procedure, price at booking time, status, who created it, created at. Doctor, room, client, procedure, status and creator are drop-downs fed from the read-only copy of the reference data (later). The bot reads and writes it. |
| Розклад дня | A read-only grid for people: pick a date in B1 and see the busy half-hours per doctor. Built with formulas from Записи. The bot never reads it. |
| Журнал | What the bot did: one row per outcome of a confirmed booking attempt. Columns: Час, Адміністратор, Дія ("Створено" or "Відхилено"), Номер запису, Опис. The bot only appends to it. |
| Про таблицю | A short note for administrators on how the spreadsheet works. |
| Read-only copy of the reference data (later) | Lists of clients, doctors, rooms, procedures and the rest, refreshed by the bot; marked "do not edit". |

**Exact columns of "Записи"** (the bot reads and writes rows by these headers, so do not rename them): `Номер`, `Дата`, `Початок`, `Кінець`, `Лікар`, `Кабінет`, `Клієнт`, `Процедура`, `Ціна`, `Статус`, `Створив`, `Створено`. The date is written as text `YYYY-MM-DD` and times as text `HH:MM` (the bot appends with the raw cell format, so the spreadsheet cannot convert them). The client is the label `Прізвище Ім'я · телефон`. A row with status "Скасовано" is not counted; a row the bot cannot read is reported by its row number and blocks booking on that date.

The date, start, end and created columns of "Записи" should be formatted as "Plain text" (see [booking.md](../booking.md#setup)); otherwise Sheets may convert a hand-typed value to the locale format and the bot reports that row as unreadable.

A visual time grid is convenient for people but poor for a machine, so the machine-readable list (Записи) and the human view (Розклад дня) are separate sheets.

**The test workbook** is generated by `scripts/make_test_spreadsheet.py` with a small fictional set: 4 doctors, 3 rooms, 10 procedures, the links between them, working hours (one doctor is part-time), 2 admins and 6 clients (two namesakes with different phones). It still has one sheet per reference list; reworking it to the sheet set above is a later change. The same fictional data is written as a seed for the Data Tables (`n8n/seed/reference-data.seed.json`, see [reference-data.md](../reference-data.md)), so the workbook and the tables cannot drift, except for the rule tables, which the workbook does not have.

## Procedure rules

This section is the input contract of the check. The fictional data holds one rule, "Потрібен фахівець весь час" for the room "Будь-який", linked to every procedure except "Лімфодренаж" (an assumption about fictional data, not the clinic's rules), so a doctor cannot have two such procedures at once. There are no capacity rules. Without any rule (an empty `rules` list, as with the test workbook) the check treats a room as hosting one appointment at a time and does **not** detect a doctor in two rooms at once (nothing ties the doctor up); a test pins this behaviour of the check.

The example rows below show the contract with a fictional physiotherapy room; its assumptions are not confirmed by the clinic and it is not part of the fictional data.

How many appointments may run at the same time, and which procedures tie a specialist up, is stated as rules on procedures, not on rooms. A rule is one row of `rules` plus its rows in `rule_procedures`; the rules of a room are the rules that name it plus the rules that name "Будь-який".

`rules`:

| rule_id | room | kind | value |
|---|---|---|---|
| 1 | Кабінет Фізіо | Макс. одночасно | 3 |
| 2 | Кабінет Фізіо | Макс. одночасно | 2 |
| 3 | Кабінет Фізіо | Макс. одночасно | 1 |
| 4 | Будь-який | Потрібен фахівець весь час | так |

`rule_procedures`:

| rule_id | procedure |
|---|---|
| 1 | Будь-яка |
| 2 | ЕФ |
| 2 | СМТ |
| 3 | СМТ |
| 4 | Дарсонваль |
| 4 | УЗ |

- **"Макс. одночасно"** (value: a whole number) limits the appointments of all linked procedures together that run at one moment in the room. Rule 1 (linked to "Будь-яка") is the room capacity: at most 3 appointments of any procedure. Rule 2 means ЕФ and СМТ together at most 2, rule 3 means СМТ alone at most 1. So two ЕФ plus one СМТ at once are rejected, one ЕФ plus one СМТ are accepted.
- **"Потрібен фахівець весь час"** (value "так", linked to specific procedures only) means the specialist is busy for the whole appointment and cannot have two such appointments at once; a procedure without this rule leaves the specialist free.
- **A room without a capacity rule** (no "Макс. одночасно" rule linked to "Будь-яка" that applies to it) hosts one appointment at a time.
- **All applicable rules apply together.** No rule overrides another; "Будь-який" is shorthand for "every room", so a looser rule for one room is written as rules for the needed rooms only.
- **An unknown rule kind** (or a non-numeric maximum) is reported by the check for the affected appointments; it is never ignored silently.
- **Counting is by the largest number running at the same moment**, not by the number of appointments that overlap the new one. Example: appointment A 10:10–10:30, B 10:00–10:15 and C 10:20–10:40 overlap A but B and C do not overlap each other, so at most two run at once and a maximum of 2 holds. Counting overlaps pairwise would see three.
- **Where it is enforced.** In `n8n/check-appointment.js` (see "Appointment check"). "Будь-який" is read as "every room of the room list" and "Будь-яка" as "every procedure".

## Validation of data entered by hand

Validation is partial: it it detects some mistakes made by hand and cannot guarantee clean data. Level 1 is not set up in the test spreadsheet.

| Level | How | Catches | Limit |
|---|---|---|---|
| 1. In the appointment sheet | Data validation on "Записи": drop-down lists for doctor, room, client, procedure, status; date and time checks with "reject input"; protected header rows. The lists are fed from the read-only copy of the reference data (later). | Typos in names, text instead of a date, unknown doctor | Pasting values can bypass validation (general knowledge, not checked in the docs) |
| 2. In n8n | The bot reads the reference data and the appointments, normalises them and validates the appointment being booked with `n8n/check-appointment.js` in a Code node; an unreadable row of "Записи" for the requested day (or with an unreadable date) is reported to the administrator in Telegram and blocks the booking | A new booking that breaks a rule: busy client, doctor or room, doctor without the skill, room not allowed, rule maximums | Runs only when the bot runs. It does not check existing rows against each other, and the booking bot does not show the normaliser's list of broken reference records |

The reference data has no drop-downs: it is edited in the n8n Data Table editor, so the only guards there are the normaliser's integrity report (returned by the "Reference data check" workflow) and the check at booking time. An Apps Script `onEdit` rule that reverts a wrong edit in the sheet is possible but not planned: it adds another technology, and its behaviour on multi-cell pastes was not verified.

## Appointment check

`n8n/check-appointment.js` is a pure function without dependencies: `checkAppointment(data, appointment)` returns `{ok, reasons[]}`, each reason with a `code` and a Ukrainian `message` starting with "Помилка:". The same file runs in an n8n Code node and locally. `data` is the normalised reference data plus the other appointments (clients, doctors, rooms, procedure-rooms, doctor skills, schedule, rules with their linked procedures, appointments); `appointment` is `{id?, date "YYYY-MM-DD", start "HH:MM", end "HH:MM", doctor, room, client, procedure, status}`.

Order of checks, the first failing one is reported: client, doctor (exists and active), doctor skill, room allowed (an any-room row accepts every room of the room list), working hours, client busy ("Помилка: клієнт уже записаний на цей час"), unknown rule kind or invalid rule value, specialist busy, room busy (a room without a capacity rule hosts one appointment at a time), then every exceeded "Макс. одночасно" rule is listed ("Помилка: перевищено правило №2 (максимум 2)"). A cancelled appointment is always accepted and never counted.

A client is busy when an appointment with the same client label (name and phone, the text of the `Клієнт` cell) overlaps the new one, whatever the doctor, room or procedure; back-to-back appointments do not overlap. Namesakes with different phones are different clients, and a row typed by hand with another spelling or phone is not matched. This limit is part of the code, not a row of the `rules` table.

```js
const { checkAppointment } = require('./n8n/check-appointment.js');
checkAppointment(data, { date: '2026-12-07', start: '10:00', end: '11:00', doctor: 'Коваль',
  room: 'Кабінет 3', client: 'Іваненко Іван · +380 50 000 00 01', procedure: 'Масаж', status: 'Підтверджено' });
// { ok: false, reasons: [{ code: 'room-not-allowed', message: 'Помилка: процедура не виконується в цьому кабінеті' }] }
```

Run the tests, one per scenario of the specs, with `node --test n8n/` (Node 20 or newer).

## Several administrators

- **Same slot taken twice.** The bot re-reads the appointments right before writing and refuses if the slot is taken. It does not check again after the write and uses no locks, so two confirmations that run at the same moment can both be written. (Appending a row does not overwrite other rows; this is from knowledge of the Google API, not checked here.)
- **Drafts do not reserve a slot.** Options shown to an administrator belong to nobody until **Так** is pressed.
- **Who did it.** Appointments store who created the row (the administrator who pressed **Так**) and when.
- **Who may use the bot.** An allow-list of Telegram ids (table `admins`) is checked at the start of the workflow. A draft stores its chat id, but a button press is not compared with it: in a shared chat any administrator can press the buttons of another one's request.
- **Concurrent runs in n8n** are not assumed to be serialised; nothing covers the gap between the second read and the write.

## Google Sheets API limits

These limits now apply to reads and writes of "Записи" only; the reference data is read inside n8n and has no such limit. Checked on the official [Usage limits](https://developers.google.com/workspace/sheets/api/limits) page on 2026-11-30:

| | Limit |
|---|---|
| Reads per minute per project | 300 |
| Reads per minute per user per project | 60 |
| Writes per minute per project | 300 |
| Writes per minute per user per project | 60 |
| Daily limit | none, if the per-minute limits are respected |

Exceeding a limit returns HTTP 429. The "user" here is the service account, so the practical limit is 60 reads and 60 writes per minute. Another Google page lists 300 per user for Docs, so the 60 for Sheets should be confirmed on the Quotas page of the Google Cloud project.

Consequences: read the appointment sheet in one call and compute slots in code (never one request per slot); "Retry On Fail" is not turned on for the Google Sheets nodes, so a request that hits a limit fails and the administrator repeats it.

## When to revisit

- Administrators grow to dozens, or requests come in a steady stream, or the 60-per-minute limit is hit on "Записи": consider a database for the appointments.
- A web page needs fast reads of appointments: consider a read-only copy in an n8n Data Table, refreshed every few minutes. Slot checks before a write still read the sheet.

## Open questions

- Renaming a record (names are keys today, so old appointments would have to be rewritten); designed together with the bot's edit menu.
- Backup and restore of the Data Tables, and their size and row limits: not checked in the n8n documentation. To be settled before real clinic data is loaded.
- The read-only copy of the reference data in Google Sheets (layout, push after each change, the manual sync button): a later change.
- Layout of the real appointment table (a list of rows or a time grid). Not opened, by the owner's decision.
- Whether different people need different access rights to the spreadsheet.
- How many administrators work at the same time.
