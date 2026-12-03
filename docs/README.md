# clinic-n8n

A short presentation of the project with an example and a diagram is in the [root README](../README.md); this page is the entry point of the documentation.

Booking automation for a clinic, built with [n8n](https://n8n.io). It is a tool for the clinic administrator, not a self-booking service for clients: the administrator writes to a Telegram bot ("book this client for a procedure at this time", "find a free slot"), the bot proposes options, and only after the administrator confirms with a button is the schedule updated.

## Current state

The booking bot covers one path so far: **book an appointment at a given time** (see [booking.md](booking.md)). Searching for free slots, rescheduling and cancelling through the bot are not built yet. What exists today:

- the booking bot: a Telegram bot in n8n that turns a free-text request into a checked booking, offers doctor and room options, and writes the confirmed appointment to the sheets "Записи" and "Журнал" of a test spreadsheet (fictional data; tested with pinned Telegram, OpenAI and Google Sheets nodes and run live in Telegram on the test spreadsheet, see the test results in booking.md);
- a learning sandbox: a Telegram bot in n8n that turns a free-text message into a draft booking and confirms it with a button (fictional data, nothing is written to a schedule);
- a connected Google service account in n8n, ready to read and write a spreadsheet;
- the clinic's reference data (clients, doctors, rooms, procedures, their links, working hours, administrators) kept in n8n Data Tables, filled with fictional data, with a normaliser that feeds the appointment check and reports broken records;
- decisions on how the data is stored and what is still open.

## How it is meant to work

1. The administrator writes to a Telegram bot in free text (an LLM only parses the message into fields).
2. Deterministic code checks the doctor, room and time and calculates free slots. The LLM does not decide availability.
3. The bot shows options (doctor, room, time). The administrator picks one with a button.
4. Before writing, the bot checks again that the slot is still free, then writes the appointment to Google Sheets.

Reference data (clients, doctors, rooms, procedures and the rest) lives in n8n Data Tables, which are its source of truth. Appointments and the log live in Google Sheets, which the administrators read and correct by hand. A read-only copy of the reference data in Sheets is planned for a later change. See [data storage decision](decisions/data-storage.md).

## Documents

| Document | What it is |
|---|---|
| [decisions/data-storage.md](decisions/data-storage.md) | Where the data lives (reference data in n8n Data Tables, appointments in Google Sheets), procedure rules, the appointment check, validation of manual edits, several administrators, Google API limits. |
| [reference-data.md](reference-data.md) | The reference data tables in n8n (clients, doctors, rooms, procedures and the rest): columns, how to add, change and deactivate a record, what the integrity problems mean, and the "Reference data check" workflow (`n8n/reference-data-check.workflow.json`) that checks them. |
| [booking.md](booking.md) | The booking bot: what it does with each message, the replies, how it works, how to import `n8n/booking.workflow.json` and what it needs (credentials, Data Tables, the sheets "Записи" and "Журнал"), test results and what is not covered. |
| [learning/README.md](learning/README.md) | The n8n learning sandbox: what the bot does, how to import the workflow export (`learning/telegram-draft-confirm.workflow.json`) and what it needs. |
| [proposals/admin-booking-flows.md](proposals/admin-booking-flows.md) | Options for how the administrator talks to the bot, with questions for the administrator. Written in Ukrainian for the administrator. |

## Using the sandbox

Follow [learning/README.md](learning/README.md): import the workflow export into n8n, connect the credentials (Telegram, OpenAI) and create the data tables it lists, then send a message to the bot, for example `Запиши Іваненка на масаж завтра о 15:00 до Коваля`.

## Not documented yet

Free-slot search and the other bot features, the final (real clinic) spreadsheet layout, hosting of n8n and the list of integrations. They are added when those parts exist.
