# clinic-n8n

A short presentation of the project with an example and a diagram is in the [root README](../README.md); this page is the entry point of the documentation.

Booking automation for a clinic, built with [n8n](https://n8n.io). It is a tool for the clinic administrator, not a self-booking service for clients: the administrator writes to a Telegram bot who to book and for which procedure, optionally when, the bot offers a doctor and a room that are available (and a free time if none was given), and only after the administrator confirms with a button is the appointment written.

## What it does

1. Only people on the administrator list can use the bot.
2. The administrator writes in free text, for example `Запиши Петренко на масаж 2026-12-07 о 15:00`. A language model only turns the message into fields.
3. Plain code checks the doctor, the room and the time against the reference data and the appointments already booked. The language model does not decide availability.
4. The bot shows the booking, or up to 3 options as buttons, or says why it is not possible. Without a time, for example `Запиши Петренко на масаж у четвер`, it offers up to 8 free slots.
5. After **Так** it checks the slot again, then writes the appointment and a log entry to Google Sheets.

The bot does not reschedule, cancel or create clients.

Reference data (clients, doctors, rooms, procedures and the rest) lives in n8n Data Tables, which are its source of truth. Appointments and the log live in Google Sheets, which administrators can read and correct by hand. All data used so far is fictional, in a test spreadsheet.

## Where to start

- **Use the bot:** [booking.md](booking.md#what-the-bot-does), with examples of requests and replies.
- **Set it up:** [booking.md](booking.md#setup): credentials, data tables, spreadsheet sheets, importing `n8n/booking.workflow.json`.
- **Change the data** (a new client, doctor, procedure or administrator): [reference-data.md](reference-data.md#everyday-use).
- **Run the tests** (Node 20 or newer, no n8n needed): `node --test n8n/`.

## Documents

| Document | What it is |
|---|---|
| [decisions/data-storage.md](decisions/data-storage.md) | Where the data lives (reference data in n8n Data Tables, appointments in Google Sheets), procedure rules, the appointment check, validation of manual edits, several administrators, Google API limits. |
| [reference-data.md](reference-data.md) | The reference data tables in n8n (clients, doctors, rooms, procedures and the rest): columns, how to add, change and deactivate a record, what the integrity problems mean, and the "Reference data check" workflow (`n8n/reference-data-check.workflow.json`) that checks them. |
| [booking.md](booking.md) | The booking bot: what it does with each message, the replies, how it works, how to import `n8n/booking.workflow.json` and what it needs (credentials, Data Tables, the sheets "Записи" and "Журнал"), test results and what is not covered. |
| [learning/README.md](learning/README.md) | The n8n learning sandbox: what the bot does, how to import the workflow export (`learning/telegram-draft-confirm.workflow.json`) and what it needs. |
| [proposals/admin-booking-flows.md](proposals/admin-booking-flows.md) | Options for how the administrator talks to the bot, with questions for the administrator. Written in Ukrainian for the administrator. |
