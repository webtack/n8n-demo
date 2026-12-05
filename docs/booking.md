# Booking bot: book, find free time or cancel an appointment

A Telegram bot for the clinic administrator; nobody else can use it (see "Who may use the bot"). The administrator writes in free text who to book, and for which procedure; the day, the time, a doctor and a duration are optional. With a time, the bot finds a doctor and room that pass the appointment check; without one, it offers free time to choose from. It then shows the booking, and writes it to Google Sheets only after the administrator presses **Так**. The administrator can also ask in free text to cancel an appointment that has not started (see "Cancelling an appointment"); that too happens only after **Так**.

Only the wording of the message is understood by a language model (it extracts client, procedure, date, time, doctor, duration, a part of the day or an "after" / "before" limit, and whether the message asks to cancel). Every decision about validity and availability is made by plain code that checks the reference data and the appointments already booked. All data used so far is fictional, in a test spreadsheet.

The workflow export is `n8n/booking.workflow.json` (with placeholders instead of ids, see [Setup](#setup)); the logic lives in `n8n/book-appointment.js` (tested with `node --test n8n/`).

## Who may use the bot

Only people with an **active** record in the Data Table `admins` (matched by Telegram user id; see [reference-data.md](reference-data.md#everyday-use) for adding and deactivating one). Every message and every button press is checked before anything else, and the table is read each time, so a change applies to the next message.

Anyone else gets only this reply, with their own Telegram id; no language model is called, nothing is read about clients and nothing is written:

```
Запиши Петренко на масаж 2026-12-07 о 15:00

Доступ лише для адміністраторів. Ваш Telegram id: 123456789
```

A button pressed by such a person changes neither the draft nor the message with the buttons. If the table `admins` cannot be read, nobody gets a reply and the execution is marked failed in n8n.

## What the bot does

| You do | Bot does |
|---|---|
| Write or press a button without an active record in `admins` | Replies `Доступ лише для адміністраторів. Ваш Telegram id: …` and does nothing else |
| Send `/start` or `/help` (typed, or picked from the command menu) | Replies with a short help on how to write a request, including a cancellation (see "Examples"). No language model, no draft, nothing read or written about appointments, no `⏳ Опрацьовую…` |
| Send a complete request, e.g. `Запиши Петренко на масаж 2026-12-07 о 15:00` | Matches the client, finds doctor and room pairs that pass the check, then shows the booking (one pair) or up to 3 options as buttons |
| Send a request with something missing: no client, no procedure, or a time without a day | Replies `Розібрано: …` with the parsed fields and, for example, `Не вистачає: дата`; nothing is saved |
| Send a request without a time, e.g. `Запиши Петренко на масаж 2026-12-10` or `Запиши Петренко на масаж` | Searches free time (see "Free time search"). Asks `Коли зручно?` with a button for each part of the day that has free time |
| Name a part of the day or a limit, e.g. `ввечері`, `після 16:00`, `до 14:00` | Offers the free slots that fit, without asking about the part of the day |
| Press a part of the day | Searches that part again, with the appointments as they are now, and shows the slots |
| Press a slot button | Shows the confirmation with the slot's date, time, doctor and room; **Так** and **Ні** work as for a booking at a given time |
| Search when nothing is free | Replies `Вільного часу немає.` with no buttons, plus the cause if the named doctor is unknown, inactive or does not perform the procedure, nobody performs it, or no tried doctor works on the named day |
| Name a procedure that is not in the `procedures` table | Replies `Процедуру «…» не знайдено` |
| Ask for a time, or search a day, that is already past | Replies `Цей час уже минув` |
| Name a client that is not in `clients` (or is inactive) | Replies `Клієнта «…» не знайдено. Бот не створює клієнтів: …`; no client is created |
| Name a client's first name too, e.g. `Петренко Марію` | Only the client with that surname and first name matches, also when the language model returns both words as the surname |
| Name a surname shared by several clients | Shows one button per client, labelled with name and phone; continues after you pick one |
| Name a doctor | Only that doctor is tried. If that doctor cannot take the slot, the bot lists the reasons and never offers another doctor. The reason "процедура не виконується в цьому кабінеті" is shown only when no tried room allows the procedure |
| Leave the doctor out | Every active doctor who performs the procedure is tried; options are ordered by the doctor's number of appointments that day (fewest first), then by doctor order, then room order |
| Press an option button | Shows the confirmation: client with phone, procedure, doctor, room, date, start and end time, price, with **Так** / **Ні** |
| Press **Ні** on a new booking | Marks the draft `cancelled`; nothing is written |
| Press **Так** on a new booking | Reads the appointments again and re-runs the check. If it passes, appends a row to `Записи` and a row to `Журнал` and replies `Запис №N створено …`. If the slot was taken meanwhile, writes nothing to `Записи`, appends a `Відхилено` row to `Журнал` and replies `Не вдалося записати: місце вже недоступне.` with the reasons |
| Ask to cancel, e.g. `Скасуй запис Петренко на четвер` | Offers the client's appointments that have not started and sets `Статус` to `Скасовано` only after **Так** (see "Cancelling an appointment") |
| Press a button on a draft that is already handled | Replies `Цей запис уже оброблено (статус: …)`; no second row is written |
| A row of `Записи` for the requested day cannot be read | Replies `Не можу записати на <дата>: Рядок N аркуша «Записи» не читається (…)`; nothing is written. A search that reaches such a day replies `Не можу шукати вільний час на <дата>: …` and offers nothing |
| Send any other text message | At once shows `⏳ Опрацьовую…`. The final reply (options, confirmation, refusal) replaces that message by editing it, so one request leaves one message in the chat |
| Press any button | At once edits the message that carried the button into `⏳ Опрацьовую…` (the old buttons disappear, so the same button cannot be pressed twice), then edits it into the result |
| Telegram refuses the edit, or `⏳ Опрацьовую…` could not be sent | A failed edit is first tried again (3 attempts, 1 s apart), so a passing connection error still updates the same message. If every attempt fails, or there was no progress message, the reply is sent as a new message, so it is never lost. If it was the edit that failed, the bot then deletes the message it could not edit, so one message is left. The old message stays if Telegram refuses the deletion (for example it is older than 48 hours) |
| A step fails after `⏳ Опрацьовую…` was shown (for example a table cannot be read) | Replaces that message (or the message with the pressed button, without its buttons) with `⚠️ Не вдалося опрацювати запит. Спробуйте ще раз. (помилка №<number>)`. The number is the id of the failed execution in n8n's Executions list, where it stays marked as failed |

The duration is the procedure's default (`procedures.duration_min`) unless the message states one (for example `на 30 хвилин`). The price written to the sheet is the procedure's price at the moment of booking.

### Free time search

A search starts when the request has no start time. The client is matched first, including the choice between namesakes.

- **Which days:** the named day only; without a day, today and the 13 days after it, earliest first.
- **What is free:** a start on `:00` or `:30`, not earlier than now, for which at least one doctor and room pass the appointment check for the whole duration. A named doctor is never replaced.
- **Parts of the day** (by the start): `Зранку` before 12:00, `Після обіду` from 12:00 to 16:59, `Ввечері` from 17:00. If only one part has free time, its slots are shown without asking.
- **Limits:** `після 16:00` keeps slots that start at 16:00 or later; `до 14:00` keeps slots that end by 14:00.
- **Slots shown:** up to 8 that do not overlap each other, each with one doctor and room; the weekday and date are on the button when no day was named. A single slot goes straight to the confirmation. To see later times than the ones shown, send the request again with `після …`.
- A search writes nothing to `Записи` or `Журнал`.

### Cancelling an appointment

Ask in a message; there is no command or button for it. The client is required; a date, a start time, a doctor and a procedure narrow the choice.

- **What is offered:** rows of `Записи` that are not `Скасовано` and have not started yet. The surname (and first name, if given) is matched against the `Клієнт` cells of those rows, so an appointment of a client who has been deactivated since can still be cancelled. Past and started appointments are not offered; cancel them by hand if needed.
- **Choosing:** namesakes with appointments get one button per client first. Several appointments get one button each, earliest first, at most 8 (the reply then says to name a day). A single one goes straight to the confirmation `Скасувати запис?` with **Так** / **Ні**.
- **Ні:** the appointment stays; nothing is written to the sheets.
- **Так:** the bot reads `Записи` again. It cancels only when exactly one row has that number and the row is not cancelled, still has the same client, procedure, doctor, room, date, start and end, and has not started. It sets only `Статус` to `Скасовано`, appends a `Скасовано` row to `Журнал` and replies `Запис №N скасовано`. Otherwise `Записи` is left as it is, the reply says why and a `Відхилено` row goes to `Журнал`.
- **Unreadable rows:** a row that is not cancelled, cannot be read, is dated today or later (or has an unreadable date) and has the client's name or an empty `Клієнт` is named in the reply; the readable appointments are still offered.
- **Nothing to cancel:** `Майбутніх записів не знайдено` with the client and the conditions used. A message without a client gets `Не вистачає: клієнт`.
- Moving an appointment is not supported. A message such as `перенеси …` does not cancel anything: it is treated as a booking request, so confirming its result adds a **second** appointment and the old one stays. To move an appointment, cancel it and book again.

A cancelled appointment no longer occupies its client, doctor or room.

### Examples

Help, the same reply for `/start` and `/help`:

```
/help

Я записую клієнтів на процедури.

Напишіть, кого і на яку процедуру. Якщо знаєте час, додайте день і годину:
Запиши Петренко на масаж завтра о 15:00

Без години я запропоную вільний час. День теж можна не вказувати:
Запиши Петренко на масаж у четвер
Запиши Петренко на масаж

Можна уточнити, коли зручно (зранку, після обіду, ввечері, після або до певної години):
Запиши Петренко на масаж у четвер ввечері
Запиши Петренко на масаж після 16:00
Запиши Петренко на масаж завтра до 14:00

Можна назвати лікаря та тривалість, а якщо є однофамільці, то й ім’я клієнта:
Запиши Петренко Марію до Коваля на масаж у понеділок о 15:00 на 30 хвилин

Щоб скасувати запис, напишіть, чий він. Можна додати день, годину, лікаря чи процедуру:
Скасуй запис Петренко на четвер

Для нового запису годину вказуйте разом із днем. Замість «завтра» чи дня тижня можна написати дату.
Я перевірю лікаря та кабінет і покажу варіанти. Запис з’явиться чи скасується лише після кнопки «Так».
Клієнт уже має бути в списку клієнтів: нових я не створюю.
```

A command counts only at the start of the message (`/help`, `/Help`, `/start <anything>`, `/help@botname`). A text that merely contains `/help` further on, or another command such as `/cancel`, is treated as a booking or cancellation request.

Request with no doctor named; the bot offers options:

```
Запиши Петренко на масаж 2026-12-07 о 15:00

Оберіть варіант:
Клієнт: Петренко Марія · +380 50 000 00 03
Процедура: Масаж
Дата: 2026-12-07, 15:00-16:00
Ціна: 800 грн
[ Коваль, Кабінет 1 ]
[ Коваль, Кабінет 2 ]
[ Бондар, Кабінет 1 ]
```

No time: the bot asks for the part of the day, offers slots, then asks to confirm:

```
Запиши Петренко на масаж 2026-12-10

Коли зручно?
Клієнт: Петренко Марія · +380 50 000 00 03
Процедура: Масаж
Дата: 2026-12-10
Ціна: 800 грн
[ Зранку ]
[ Після обіду ]
[ Ввечері ]

                      <- after "Ввечері"
Оберіть час:
Клієнт: Петренко Марія · +380 50 000 00 03
Процедура: Масаж
Дата: 2026-12-10
Ціна: 800 грн
[ 17:00 · Коваль, Кабінет 1 ]
[ 18:00 · Бондар, Кабінет 1 ]
[ 19:00 · Бондар, Кабінет 1 ]

                      <- after the first slot
Підтвердити запис?
Клієнт: Петренко Марія · +380 50 000 00 03
Процедура: Масаж
Лікар: Коваль, Кабінет 1
Дата: 2026-12-10, 17:00-18:00
Ціна: 800 грн
[ Так ] [ Ні ]
```

No day and a part of the day in the message (sent on 2026-12-01 at 10:00):

```
Запиши Петренко на масаж ввечері

Оберіть час:
Клієнт: Петренко Марія · +380 50 000 00 03
Процедура: Масаж
Ціна: 800 грн
[ Вт 01.12 17:00 · Коваль, Кабінет 1 ]
[ Вт 01.12 18:00 · Бондар, Кабінет 1 ]
[ Вт 01.12 19:00 · Бондар, Кабінет 1 ]
[ Ср 02.12 17:00 · Коваль, Кабінет 1 ]
[ Ср 02.12 18:00 · Бондар, Кабінет 1 ]
[ Ср 02.12 19:00 · Бондар, Кабінет 1 ]
[ Чт 03.12 17:00 · Коваль, Кабінет 1 ]
[ Чт 03.12 18:00 · Бондар, Кабінет 1 ]
```

Nothing free (Sunday):

```
Запиши Петренко до Коваля на масаж 2026-12-06

Вільного часу немає.
Клієнт: Петренко Марія · +380 50 000 00 03
Процедура: Масаж
Дата: 2026-12-06
Ціна: 800 грн
Помилка: поза графіком роботи лікаря
```

Namesakes:

```
Запиши Іваненко на масаж 2026-12-07 о 15:00

Знайдено кілька клієнтів «Іваненко». Кого саме?
[ Іваненко Іван · +380 50 000 00 01 ]
[ Іваненко Іван · +380 67 000 00 02 ]
```

Named doctor refused (Sunday, outside the doctor's working hours):

```
Запиши Петренко до Коваля на масаж 2026-12-06 о 15:00

Не вдалося знайти варіант запису.
Клієнт: Петренко Марія · +380 50 000 00 03
Процедура: Масаж
Дата: 2026-12-06, 15:00-16:00
Ціна: 800 грн
Помилка: поза графіком роботи лікаря
```

Named doctor busy: `Коваль` already has a `Масаж` on 2026-12-07 15:00-16:00, so a second one is refused even though another room is free:

```
Запиши Петренко до Коваля на масаж 2026-12-07 о 15:00

Не вдалося знайти варіант запису.
Клієнт: Петренко Марія · +380 50 000 00 03
Процедура: Масаж
Дата: 2026-12-07, 15:00-16:00
Ціна: 800 грн
Помилка: лікар зайнятий
```

Without a doctor named, only free doctors are offered. Which procedures keep the doctor busy is set by the rules in [reference-data.md](reference-data.md#the-tables).

Client already booked: `Петренко` has a `Масаж` with `Коваль` on 2026-12-07 15:00-16:00, so an overlapping appointment is refused although another doctor and room are free:

```
Запиши Петренко до Бондар на масаж 2026-12-07 о 15:30

Не вдалося знайти варіант запису.
Клієнт: Петренко Марія · +380 50 000 00 03
Процедура: Масаж
Дата: 2026-12-07, 15:30-16:30
Ціна: 800 грн
Помилка: клієнт уже записаний на цей час
```

One client has one appointment at a time, whatever the doctor, room or procedure; one that starts when another ends is accepted. A search offers no time that overlaps the client's appointment, and **Так** is refused if such an appointment was added after the confirmation. The client is recognised by the exact text of the `Клієнт` cell (name and phone, as the bot writes it), so namesakes are different clients, and a row typed by hand with another spelling or phone is not recognised.

Progress and failure (one message, edited in place):

```
Запиши Петренко на масаж 2026-12-07 о 15:00

⏳ Опрацьовую…            <- appears at once, then is replaced by the options
⚠️ Не вдалося опрацювати запит. Спробуйте ще раз. (помилка №1234)   <- if a step failed instead
```

The failure notice covers the language model, the reference-table and `Записи` reads, the decision step, the writes to `Записи`, `Журнал` and the drafts table, and the reply builder. If sending or editing the Telegram message itself fails, the failure is only in the n8n Executions list. If no `⏳ Опрацьовую…` was shown, nothing is edited or sent.

Confirmed and written:

```
Запис №13 створено
Клієнт: Петренко Марія · +380 50 000 00 03
Процедура: Масаж
Лікар: Коваль, Кабінет 1
Дата: 2026-12-07, 15:00-16:00
Ціна: 800 грн
```

Cancelling (sent on 2026-12-01 at 10:00; `Записи` holds №1 on 2026-12-07 15:00 and №2 on 2026-12-10 18:00 for this client):

```
Скасуй запис Петренко

Який запис скасувати?
Клієнт: Петренко Марія · +380 50 000 00 03
[ Пн 07.12 15:00 · Масаж, Коваль ]
[ Чт 10.12 18:00 · Масаж, Бондар ]

                      <- after the second button
Скасувати запис?
Запис №2
Клієнт: Петренко Марія · +380 50 000 00 03
Процедура: Масаж
Лікар: Бондар, Кабінет 1
Дата: 2026-12-10, 18:00-19:00
Ціна: 800 грн
[ Так ] [ Ні ]

                      <- after "Так"
Запис №2 скасовано
Клієнт: Петренко Марія · +380 50 000 00 03
Процедура: Масаж
Лікар: Бондар, Кабінет 1
Дата: 2026-12-10, 18:00-19:00
Ціна: 800 грн
```

After **Ні** the same lines follow `Запис залишається без змін.`. If the row was cancelled by hand before **Так**:

```
Не вдалося скасувати запис №2: запис уже скасовано.
```

Nothing to cancel on that day:

```
Скасуй запис Петренко на 2026-12-08

Майбутніх записів не знайдено
Клієнт: Петренко
Дата: 2026-12-08
```

The examples above use the fictional seed data (`n8n/seed/reference-data.seed.json`) with an empty `Записи` unless an example says otherwise; the replies shown are the texts the workflow produced in the tests below, except the cancellation replies, the free time search replies, the busy-doctor reply and the client-already-booked reply, which were produced by running `n8n/book-appointment.js` locally, and the help reply, which is the text of the `Send help` node.

## How it works

```
Telegram Trigger (message + callback_query)
  -> Get access list (table "admins") -> Check access -> Allowed?
       no  -> Refused button? -- yes -> Answer refused query -> Send refusal
                              \- no  -> Send refusal
       yes -> Button?
  Button?
       yes -> Answer Query -> Edit progress -> Get draft -------+
       no  -> Has text? -> Help command?
                             yes -> Send help (end)
                             no  -> Send progress -> Extract booking (LLM)
                                                                |
                                                                v
  Get clients ... Get admins (10 Data Tables) -> Get appointments (sheet "Записи") -> Decide
  Decide -> Appointment row? -- yes -> Append appointment -> Append log -> Draft change?
                              \- no  -> Cancel row? -- yes -> Cancel appointment -> Append log -> Draft change?
                                                   \- no  -> Log row? -- yes -> Append log -> Draft change?
                                                                     \- no  -> Draft change?
  Draft change? -- yes -> New draft? -- yes -> Insert draft -> Build message
                                      \- no  -> Update draft -> Build message
                \- no  -> Build message
  Build message -> Edit?
       yes -> Edit layout -> one of the Edit nodes (changes the existing message)
                               3 attempts failed -> Already edited?
                                 yes -> end (an earlier attempt took effect)
                                 no  -> Resend as new -> Keyboard layout
       no  -> Keyboard layout
  Keyboard layout -> one of the Send nodes (plain, confirm, or 2..8 option buttons)
                  -> Resent? -- yes -> Delete progress
```

- `Answer Query` only stops the loading indicator on the pressed button, so its failure (for example a dropped connection to Telegram) does not stop the run (**On Error: Continue**): the button press is processed as usual. The nodes after it read the press from `Telegram Trigger`, not from its output.
- `Help command?` matches the message text against `^/(start|help)(@\w+)?(\s|$)`, ignoring case. It comes after the access check, so a stranger who sends `/help` gets only the refusal. The help text is in `send-help.text.txt`.
- The nine `Edit *` reply nodes have **Retry On Fail** (3 tries, 1000 ms). `Already edited?` is true when Telegram answers `message is not modified`, which means an earlier try changed the message although its answer was lost.
- `Resent?` is true only when `Resend as new` ran, and `Delete progress` runs after the new message was sent: if sending fails, nothing is deleted. A refused deletion is ignored and the execution still succeeds.
- `Extract booking` also returns `action` = `cancel` when the message asks to cancel; `handleEvent` then looks for appointments (`findCancellable`) instead of booking, with `date` and `time` meaning those of the existing appointment. The draft payload is marked `kind: 'cancel'`, keeps a copy of the chosen row to compare with after **Так**, and uses the same `cl`, `op`, `yes` and `no` buttons.
- `Cancel appointment` finds the row by `Номер` (not by its position, so sorting or deleting rows cannot redirect the write) and writes only `Статус`. Google Sheets gives no lock, as for booking.
- A request without `time` goes to the search in `handleEvent` (`findSlots`): every half-hour start is run through the same `buildOptions` and appointment check as a booking at a given time. The extractor returns the part of the day and the limits as separate fields (`day_part`, `after_time`, `before_time`); they are ignored when a time is given.
- `Check access` is a Code node built from `check-access.src.js` and the module `n8n/access.js`. `Get access list` and `Check access` stop the execution on an error, so a failed read lets nobody in. The refusal text is in `send-refusal.text.txt`.
- `Decide` is a Code node that holds `buildReferenceData`, `checkAppointment` and `handleEvent` (the files `n8n/reference-data.js`, `n8n/check-appointment.js` and `n8n/book-appointment.js` with comments removed). It writes nothing; it returns the reply, the draft change, the rows to append and the row to cancel.
- All logic of the workflow is also kept in files under `n8n/nodes/booking/`, so it can be read and debugged outside n8n (a line number in an n8n error is the line in the file):
  - `decide.js` (`Decide`) and `build-message.js` (`Build message`): exactly the code in the nodes. `decide.js` is built from `decide.src.js` plus the modules `reference-data.js`, `check-appointment.js` and `book-appointment.js` (comments kept); the `Check` node of the reference-data workflow is `n8n/nodes/reference-data-check/check.js`, built from `check.src.js`.
  - `extract-booking.prompt.txt` and `extract-booking.attributes.json`: the prompt and the fields of the `Extract booking` node.
  - `expressions.md`: every expression of the other nodes (which field each node reads), generated.
  - After editing a module run `node n8n/sync-code-nodes.js --build`, then `--apply` to put the files into the workflow exports. After editing a node in n8n run `--write` to refresh the files. `node n8n/sync-code-nodes.js` without arguments checks that everything matches (also part of `node --test n8n/`).
- The sheets are written before the draft is marked `confirmed`, so a failed write leaves the draft `pending` and the button can be pressed again.
- The draft (`drafts` table) keeps the whole state of a pending booking or cancellation in `payload`; buttons carry only the draft id and an index (`cl:<id>:<n>` client, `pd:<id>:<n>` part of the day, `op:<id>:<n>` option, free slot or appointment to cancel, `yes:<id>`, `no:<id>`).
- The Telegram node cannot build a keyboard of variable size, so `Keyboard layout` picks one of several Send nodes by the number of buttons (up to 8 client or slot buttons).
- Dates in `Записи` are plain text `YYYY-MM-DD`, times `HH:MM`. The workflow is set to the `Europe/Kyiv` time zone.

## Setup

1. In n8n create credentials: **Telegram** (bot token from `@BotFather`), **OpenAI** (API key) and **Google Service Account** (service account JSON). Share the spreadsheet with the service account's email as an editor.
2. The Data Tables listed in [reference-data.md](reference-data.md) must exist and be filled, plus a `drafts` table for bookings that wait for a button press (`chat_id` number; `text`, `status`, `payload` strings).
3. The spreadsheet needs two sheets with a header row each:
   - `Записи`: Номер, Дата, Початок, Кінець, Лікар, Кабінет, Клієнт, Процедура, Ціна, Статус, Створив, Створено. Format the date, start, end and created columns as **Plain text** (Format → Number → Plain text), or Sheets may convert a hand-typed value and the bot will report that row as unreadable.
   - `Журнал`: Час, Адміністратор, Дія, Номер запису, Опис.

   The bot cancels an appointment that has not started on request (see [Cancelling an appointment](#cancelling-an-appointment)). To cancel one by hand (for example a past one), set its `Статус` to `Скасовано`; the bot then ignores the row.
4. Give the project the ids of your n8n. The committed exports hold placeholders such as `REPLACE_WITH_YOUR_DRAFTS_TABLE`; the values live in `.env`, which git ignores. Copy the template and fill in every line:

   ```bash
   cp -n .env.example .env
   ```

   | Variable | Where to find the value |
   |---|---|
   | `N8N_TABLE_<NAME>` (eleven) | Open the table `<name>` under **Data tables**; the id is the last part of the page address (`.../datatables/<id>`). `N8N_TABLE_WORK_SCHEDULE` is the table `work_schedule`. |
   | `N8N_SPREADSHEET_ID` | The spreadsheet address: `https://docs.google.com/spreadsheets/d/<id>/edit`. |
   | `N8N_CREDENTIAL_TELEGRAM`, `N8N_CREDENTIAL_OPENAI`, `N8N_CREDENTIAL_GOOGLE` | Open the credential under **Credentials**; the id is the last part of the page address (`.../credentials/<id>`). |

   An example line (fictional id): `N8N_TABLE_DRAFTS=AbCd1234EfGh5678`.
5. Build the files to import (Node 20.12 or newer):

   ```bash
   node n8n/workflow-ids.js
   ```

   It writes `n8n/booking.workflow.local.json` and `n8n/reference-data-check.workflow.local.json` with your ids; git ignores them. If a value is missing, it names every missing variable and writes nothing. Import `n8n/booking.workflow.local.json` (not `booking.workflow.json`) into a **new** workflow (**Create workflow → Import from file**), then check that each node shows its credential and table. Importing into a workflow that already has nodes adds a second copy of every node; deactivate and delete the old Booking after the new one works (a Telegram bot has one webhook).
6. Add your own Telegram id to the table `admins` (`active` = `true`) before using the bot. The seeded ids are fictional, so without this the bot refuses you too; its refusal shows your id.
7. Activate the workflow. A Telegram bot has one webhook: if another workflow uses the same bot token, deactivate it first or give this workflow its own bot.
8. Set the bot's command menu: in `@BotFather` send `/setcommands`, choose the bot and send these two lines in one message:

   ```
   start - Почати роботу з ботом
   help - Як записати клієнта
   ```

   The menu is a setting of the bot, not of the workflow, so it stays after a re-import. Everyone who opens the bot sees it; a person who is not an administrator still gets only the refusal.

### After editing a workflow in n8n

Download the workflow (**⋯ → Download**) and put it back into placeholder form before it replaces the committed export; never copy a downloaded file over `n8n/*.workflow.json` by hand.

```bash
node n8n/workflow-ids.js --strip ~/Downloads/Booking.json booking   # writes n8n/booking.workflow.json
node n8n/sync-code-nodes.js --write                                 # refreshes the node files
node --test n8n/                                                    # fails if an id is left in an export
git diff n8n/
```

The second argument is the export name (`booking` or `reference-data-check`). `--strip` needs no `.env`: it replaces the ids of tables, the spreadsheet and credentials and removes the links that contain them, as well as the instance id (`meta.instanceId`). It stops, naming the node, if it meets a table or credential type it does not know. It leaves everything else as downloaded, so check the diff for pinned data (`pinData`) with real names before committing.

The administrator's name in `Створив` comes from the `admins` table (matched by Telegram id); an unknown id is written as the raw number.

## Not covered yet

- Rescheduling, cancelling several appointments at once or a past one, and creating clients through the bot.
- In the search: a "show more" button, a date range such as "this week", and offering other times when a given time is taken.
- Roles among administrators: in a shared chat any administrator can press the buttons of another one's request.
- Two administrators confirming the same slot at the same moment: the second check narrows the window to the gap between the read and the write, but Google Sheets gives no lock.
- Extractor quality (names in other cases, relative dates) depends on the language model; the confirmation always shows the full date and time before anything is written.

## Test results

These runs, and the live runs of 2026-12-02 and 2026-12-03 below, were made before free time search was added: a request without a time then replied `Не вистачає: час`.

Run with `test_workflow` on the real Data Tables (fictional data) with the Telegram, OpenAI and Google Sheets nodes pinned:

| Scenario | Result |
|---|---|
| Complete request, no doctor | 3 option buttons, draft created, button data carries the draft id |
| Missing time | `Не вистачає: час`, no draft |
| Unknown client | `Клієнта «…» не знайдено…`, no draft |
| Namesakes | 2 client buttons, draft created |
| Named doctor outside working hours | Reasons listed, no buttons, no other doctor offered |
| **Ні** on a pending draft | Draft `cancelled`, nothing written to the sheets |
| **Так** on a draft that is already `confirmed` | `Цей запис уже оброблено (статус: confirmed)`, nothing written |
| **Так**, slot free | One row to `Записи`, one to `Журнал`, draft `confirmed`, reply `Запис №… створено` |
| **Так**, same doctor and room taken beforehand | Nothing to `Записи`, `Відхилено` row to `Журнал`, draft `refused`, reply with the reason |

### Live run (2026-12-02)

Run by the owner in Telegram against the test spreadsheet with fictional data. The replies below were seen in the app; the sheet rows were compared with the replies by the owner.

| Scenario | Result |
|---|---|
| Named doctor (`Запиши Петренко до Коваля на масаж 2026-12-07 о 15:00`) | Two buttons, both Коваль (Кабінет 1 and 2); after the choice and **Так**: `Запис №1 створено`; the rows in `Записи` and `Журнал` match the reply |
| No doctor named (`... на масаж 2026-12-08 о 11:00`) | Only Коваль offered (Бондар works from 12:00); `Запис №2 створено`; rows match |
| Namesake (`Запиши Іваненко на масаж 2026-12-09 о 15:00`) | Two client buttons with different phones, then three options (Коваль 1, Коваль 2, Бондар 1); `Запис №3 створено` for the chosen client; rows match |
| Refusal, Sunday (`... до Коваля ... 2026-12-06 о 15:00`) | Only `Помилка: поза графіком роботи лікаря`; nothing written. Before the fix the reply also listed "процедура не виконується в цьому кабінеті" (the room check of Кабінет 3); the workflow was updated and the rerun gave the single reason |
| Refusal, slot taken (same named doctor, both rooms taken) | After `Запис №4 створено` the repeated request was refused with reasons; no other doctor was offered |
| Time in the past | `Цей час уже минув`, nothing written |

### Live run of the access check (2026-12-02)

Run by the owner in Telegram after importing the workflow; the outcomes below were read from the n8n executions (185-200).

| Scenario | Result |
|---|---|
| Active administrator: request, option, **Так** | Processed as before; appointment created, `Створив` holds the name from `admins` |
| Active administrator: request, option, **Ні** | Draft `cancelled`, nothing appended |
| Deactivated record: two text requests | Only the refusal with the sender's id; the run goes `Get access list` -> `Check access` -> `Allowed?` -> `Refused button?` -> `Send refusal`, with no language model, draft, client or sheet node |
| A second Telegram account that is not in `admins` sends `/start` | The same refusal with that account's id |
| Record activated again | The next request is processed |
| Deactivated record presses an option button | The press is answered and only the refusal is sent; no draft, client or sheet node runs; the message with the buttons is not edited |
| Record activated again, the same buttons are pressed | The option opens the confirmation and **Так** creates the appointment |

Not run live: a button press by a second person in a shared chat (the sender rule is covered by the unit tests) and a failed read of `admins`.

### Live run of the specialist rule (2026-12-03)

Run by the owner in Telegram after adding the rule rows to `rules` and `rule_procedures`; the replies below were read from the n8n executions (222-232). All requests are for 2026-12-14 15:00.

| Scenario | Result |
|---|---|
| `Запиши Петренко до Коваля на масаж …`, option, **Так** | Both rooms offered for Коваль; `Запис №10 створено` (Коваль, Кабінет 1) |
| `Запиши Гончар до Коваля на масаж …` (Кабінет 2 is free) | `Помилка: лікар зайнятий`, no buttons |
| `Запиши Гончар на масаж …`, no doctor named | Only Бондар offered (Кабінет 2) |
| `Запиши Сидоренко до Коваля на лімфодренаж …` | Коваль offered in Кабінет 2 although busy with the massage; then **Ні** |

The scenarios the first run left open were run later, see "Live run of the remaining scenarios".

### Live run of the failed edit (2026-12-03)

Run by the owner in Telegram after importing the workflow; the outcomes below were read from the n8n executions (240-245). For execution 243 "Message ID" of `Edit list 3` was set to `0` to make the edit fail.

| Scenario | Result |
|---|---|
| Edit fails on every try (243) | `Edit list 3` took 2.3 s (the three tries) and ended with `message to edit not found`; `Already edited?` passed it to `Resend as new`; `Send list 3` sent the options and `Delete progress` succeeded |
| Ordinary request and button presses (240-242, 244, 245) | The message is edited in place; `Resend as new` and `Delete progress` do not run |

Not run live: an edit that fails once and succeeds on a retry, and the `message is not modified` answer; neither can be provoked from the chat. Their wiring is covered by `n8n/resend.workflow.test.js`.

### Live run of the remaining scenarios (2026-12-03)

Run by the owner in Telegram; the replies and appended rows below were read from the n8n executions (238, 241, 245 and 247-257). The spreadsheet itself was not compared by hand. All requests of 247-257 are for 2026-12-22.

| Scenario | Result |
|---|---|
| Request without a time (247) | `Розібрано: …` and `Не вистачає: час` |
| Unknown client (248) | `Клієнта «Ткаченко» не знайдено…` |
| Custom duration, `… на 30 хвилин` (249-251) | `14:00-14:30`, `800 грн`; `Запис №11 створено`, the appended row ends at `14:30` |
| Slot taken between the confirmation and **Так** (252-257) | Two confirmations for Коваль, `Кабінет 1`, 10:00. The first **Так** created `Запис №12`; the second replied `Не вдалося записати: місце вже недоступне.` / `Помилка: лікар зайнятий`, appended only a `Відхилено` row to `Журнал` |
| **Ні** on a confirmation (238, 241, 245) | `Запис скасовано: …` in the same message |

Only the first failed condition of an appointment is reported, so the refusal above names the busy doctor and not the room.

Not run live: a second **Так** on an already handled draft. The first press removes the buttons, so it cannot normally be repeated from the chat; it is covered by the pinned test above. Two very quick presses before the buttons disappear were not tried.

### Live run of the help commands (2026-12-03)

Run by the owner in Telegram after importing the workflow and setting the command menu; the outcomes below were read from the n8n executions (258-262). The owner confirmed that the command menu lists `/start` and `/help`. The spreadsheet itself was not compared by hand.

| Scenario | Result |
|---|---|
| `/start` (258) | The help text; the run goes `Help command?` -> `Send help` and ends, with no progress message, language model, draft or appointment data node |
| `/help` (259) | The same reply by the same path |
| `Запиши Петренко на масаж завтра о 15:00`, option, **Так** (260-262) | `Help command?` passes it to `Send progress` and `Extract booking`; three options, the confirmation, then `Запис №13 створено` for 2026-12-04 |

Not run live: `/help` from a person who is not an active administrator. `Send help` can be reached only through the access check, which `n8n/help.workflow.test.js` covers.

### Live run of the free time search (2026-12-04)

Run by the owner in Telegram after importing the workflow; the replies, extracted fields and appended rows below were read from the n8n executions (263-280). The spreadsheet itself was not compared by hand. All messages ask for a massage for Петренко; "четвер" was extracted as 2026-12-10 and "неділю" as 2026-12-06.

| Scenario | Result |
|---|---|
| No day and no time (263-266) | `Коли зручно?` with three parts; `Зранку` gave 8 slots on 07.12, 08.12 and 09.12 with the date on each button; the first slot, **Так**: `Запис №14 створено` (2026-12-07 09:00-10:00) |
| Named day, no time (267-270) | `Коли зручно?`; `Після обіду` gave 12:00 to 16:00; `Запис №15 створено` (15:00-16:00, Коваль) |
| `… у четвер ввечері` (271-273) | `day_part` = `evening`; no question; 17:00, 18:00 and 19:00 with Бондар; `Запис №16 створено` (18:00-19:00) |
| `… у четвер після 16:00` (274-276) | `after_time` = `16:00`; 16:00 and 17:00 (Коваль) and 19:00 (Бондар), without the slot taken by №16; `Запис №17 створено` (19:00-20:00) |
| `… у четвер до 14:00` (277-279) | `before_time` = `14:00`; 09:00 to 13:00; `Запис №18 створено` (12:00-13:00) |
| `… до Коваля на масаж у неділю` (280) | `Вільного часу немає.` with `Помилка: поза графіком роботи лікаря`; no buttons, no draft |

After the missing-skill cause was added and the workflow imported again (executions 281-283):

| Scenario | Result |
|---|---|
| `… до Коваля на масаж у четвер після 18:00`, a working day with no time left in the limit (281, 283) | `Вільного часу немає.` with no cause; no buttons, no draft |
| `… до Шевчук на масаж`, a doctor who does not perform the procedure (282) | `Вільного часу немає.` with `Помилка: лікар не виконує цю процедуру`; no buttons, no draft |

Not run live: a fully booked day (covered by the unit tests; it replies like the 18:00 case), a button of an earlier step, an unreadable row met by a search, and the new help text.

### Live run of the extended help (2026-12-04)

| Scenario | Result |
|---|---|
| `/help` after importing the workflow (285) | The reply read from the execution is the help text of that time (before cancelling was added to it); the run ends at `Send help` |

A request with a client's first name (`Запиши Петренко Марію на масаж у четвер`) was run live on 2026-12-04: the model returned the surname alone in one run and `Петренко Марія` as the surname in another, which then got "not found". The matching now accepts both; After the fix and the narrower field description the same request ran to a pressed **Ні** (executions 292 to 294): the model returned the two names separately and the client was matched. The case where it still returns both words as the surname is covered by the unit tests only.

### Live run of the client check (2026-12-04)

Run by the owner in Telegram after importing the workflow; the replies, offered slots and appended rows below were read from the n8n executions (304, 309, 311, 313 and 314). The spreadsheet itself was not compared by hand. All requests are a massage for Петренко on 2026-12-07; `Запис №21` (13:00-14:00 with Бондар) was created first (304).

| Scenario | Result |
|---|---|
| Same time, another doctor: `… до Коваля … о 13:00` (314) | `Помилка: клієнт уже записаний на цей час`; no buttons, no draft, nothing appended. `Коваль` had no appointment at that time |
| Same time, same doctor: `… до Бондар … 13 00` (309) | The same reply: the client is checked before the doctor |
| Search without a doctor, `Після обіду` (311) | 12:00, 15:00 and 16:00 offered; no 13:00, although `Коваль` and a massage room were free then |
| Back to back: the 12:00-13:00 slot, **Так** (313) | `Запис №22 створено`, ending when №21 starts |

Not run live: an appointment of the client added between the confirmation and **Так**, a cancelled appointment and a namesake; they are covered by the unit tests.

### Live run of cancelling (2026-12-04)

Run by the owner in Telegram after importing the workflow; the replies, extracted fields and rows below were read from the n8n executions (315-328). All messages are about Петренко.

| Scenario | Result |
|---|---|
| Russian wording: `Отмени запись Петренко на четверг` (315) | `action` = `cancel`, date 2026-12-10; six appointment buttons, earliest first |
| The last button, then **Так** (316, 317) | Confirmation of №17, then `Запис №17 скасовано`; a `Скасовано` row goes to `Журнал`. In the `Записи` rows read before (317) and after (328), only `Статус` of №17 differs |
| `Перенеси запис Петренко` (318) | No `action`; treated as a booking: `Не вистачає: процедура`. Nothing cancelled |
| `Перенеси запис Петренко масаж з четверга на …` (319-323) | No `action`; treated as a booking for the new day. For `понеділок` the bot offered free time and after **Так** created `Запис №23`; the Thursday appointments stayed |
| A new booking on the day of the cancelled appointment (325-328) | `Запис №24 створено` (13:00-14:00, not the freed 19:00) |

The scenarios this run left open (**Ні**, one matching appointment, booking exactly the freed time) were run the next day, see below.

### Live run of cancelling, remaining scenarios (2026-12-05)

Run by the owner in Telegram; the replies and rows below were read from the n8n executions (329-348). The spreadsheet itself was not compared by hand.

| Scenario | Result |
|---|---|
| A day and a time that match one appointment of Петренко (329, 330) | No list: `Скасувати запис?` for №23 at once; **Так**: `Запис №23 скасовано` |
| Booking exactly the time of №17, cancelled the day before: massage on 2026-12-10 19:00 (331-333) | Бондар offered in both massage rooms; `Запис №25` created in the room №17 had held |
| **Ні** on a cancellation (334, 335; 342) | `Запис залишається без змін.`; no row to cancel and no log row |
| `Скасуй запис Мельник` with two future appointments, the first button, **Так** (343-345) | `Запис №26 скасовано`, a `Скасовано` row for `Журнал`; in the `Записи` rows read before (345) and after (346), only `Статус` of №26 differs |
| The request that created №26, repeated after its cancellation (346-348) | Both rooms offered again, including the freed one; `Запис №27 створено` for the same time, in the other room |

Not run live: a client who has only one future appointment and is asked about without a day (one appointment left after narrowing by day and time was run), and a refused **Так** on a cancellation; both are covered by the unit tests.
