# Clinic booking bot (n8n + Telegram)

A Telegram bot that lets a clinic administrator book or cancel an appointment by writing one sentence. The bot finds a doctor and a room that are really available, shows the booking, and writes it to Google Sheets only after the administrator confirms it.

It is a tool for the administrator, not self-booking for clients. **All names, phones and appointments in this repository are fictional.**

## Example

The bot speaks Ukrainian. The administrator writes "Book Petrenko with Koval for a massage on 7 December at 15:00":

```
Запиши Петренко до Коваля на масаж 2026-12-07 о 15:00

Оберіть варіант:                                  (choose an option)
Клієнт: Петренко Марія · +380 50 000 00 03        (client)
Процедура: Масаж                                  (procedure: massage)
Дата: 2026-12-07, 15:00-16:00                     (date and time)
Ціна: 800 грн                                     (price)
[ Коваль, Кабінет 1 ]  [ Коваль, Кабінет 2 ]      (doctor, room)
```

After a button is picked the bot asks for **Так** (yes) or **Ні** (no), checks the slot again and writes the appointment. If the doctor is already taken, it says why instead:

```
Помилка: лікар зайнятий                           (error: the doctor is busy)
```

When the time is not known yet, the administrator leaves it out ("Book Petrenko for a massage on 10 December"). The bot asks for a part of the day and offers free slots:

```
Запиши Петренко на масаж 2026-12-10

Коли зручно?                                      (which part of the day)
Клієнт: Петренко Марія · +380 50 000 00 03        (client)
Процедура: Масаж                                  (procedure: massage)
Дата: 2026-12-10                                  (date)
Ціна: 800 грн                                     (price)
[ Зранку ]  [ Після обіду ]  [ Ввечері ]          (morning, afternoon, evening)
```

An appointment that has not started can be cancelled the same way ("Cancel Petrenko's appointment on Thursday"); the bot shows it and cancels only after **Так**:

```
Скасуй запис Петренко на четвер
```

## The model reads, the code decides

A language model only turns the message into fields: client, procedure, date, time (or a part of the day), doctor, duration and whether it asks to cancel. Whether the appointment is possible is decided by plain JavaScript with tests.

| Done by the language model | Done by code |
|---|---|
| Understands free text in Ukrainian | Finds the client; asks which one when namesakes match |
| Resolves "tomorrow" or a weekday name to a date | Checks doctor skill, working hours, room and procedure rules |
| Returns names in their base form | Rejects a busy doctor or room, a client already booked at that time, and a time in the past |
| | Offers only options that pass the check, and searches free time when none is given |
| | Checks again before writing, so a slot taken meanwhile is refused |

## How it works

```mermaid
flowchart LR
    A[Administrator in Telegram] --> B{Active administrator?}
    B -- no --> R[Refusal]
    B -- yes --> C[Language model: text to fields]
    C --> D[Code: check data and availability]
    D --> E[Options as buttons]
    E --> F{Confirmed?}
    F -- yes --> G[Check again]
    G --> H[(Google Sheets: appointments and log)]
    T[(n8n Data Tables: doctors, rooms, procedures, rules)] --> D
    H --> D
```

- **n8n** runs the workflow; **Telegram** is the interface; an **OpenAI** model extracts the fields.
- **n8n Data Tables** hold the reference data and the list of administrators.
- **Google Sheets** holds appointments and an action log that people can read and correct by hand.
- Drafts waiting for confirmation are stored between messages, so a button works after the execution that showed it has ended.

## Engineering notes

- **Logic lives in files, not only in the workflow.** The code of the Code nodes, the prompt and the other expressions are kept under [`n8n/`](n8n/). A script builds them into the workflow export, and a test fails when a file and the export differ.
- **The rules are data.** Which procedures keep a doctor busy, and how many appointments a room can hold, are rows in two tables rather than `if` statements.
- **Access is closed by default.** Every message and button press is checked against the administrator list before anything else; a stranger's text never reaches the language model.
- **Failures are visible.** The reply shows progress at once and turns into an error notice with the execution number if a step fails.
- **Specified before built.** Behaviour is described in [OpenSpec](openspec/specs/), with the history of changes in [`openspec/changes/archive/`](openspec/changes/archive/).

## Run the tests

The booking logic runs without n8n, Telegram or Google. With Node 20 or newer:

```bash
node --test n8n/
```

## Set it up

You need an n8n instance, a Telegram bot token, an OpenAI API key and a Google service account. The steps are in [docs/booking.md](docs/booking.md#setup), and the data tables are described in [docs/reference-data.md](docs/reference-data.md). All documentation starts at [docs/README.md](docs/README.md).

The committed workflow exports hold placeholders instead of ids. Fill your ids into `.env`, then build the files to import:

```bash
cp -n .env.example .env   # then fill in the values
node n8n/workflow-ids.js  # writes n8n/*.workflow.local.json
```

## Known limitations

- Rescheduling and creating clients through the bot are not built.
- Google Sheets gives no lock: two confirmations at the same moment can still both be written.
- The message text, including the client's name, is sent to the language model provider. This needs a decision before real client data is used.
- The model can misread a message. The confirmation shows the full date and time before anything is written.

## License

[MIT](LICENSE)
