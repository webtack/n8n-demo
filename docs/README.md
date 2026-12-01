# clinic-n8n

Booking automation for a clinic, built with [n8n](https://n8n.io). It is a tool for the clinic administrator, not a self-booking service for clients: the administrator writes to a Telegram bot ("book this client for a procedure at this time", "find a free slot"), the bot proposes options, and only after the administrator confirms with a button is the schedule updated.

## Current state

The real booking bot is **not built yet**. What exists today:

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
| [learning/README.md](learning/README.md) | The n8n learning sandbox: what the bot does, how to import the workflow export (`learning/telegram-draft-confirm.workflow.json`) and what it needs. |
| [proposals/admin-booking-flows.md](proposals/admin-booking-flows.md) | Options for how the administrator talks to the bot, with questions for the administrator. Written in Ukrainian for the administrator. |

## Using the sandbox

Follow [learning/README.md](learning/README.md): import the workflow export into n8n, connect the credentials (Telegram, OpenAI) and create the data tables it lists, then send a message to the bot, for example `Запиши Іваненка на масаж завтра о 15:00 до Коваля`.

## Not documented yet

Setup and everyday use of the real bot, the final spreadsheet layout, hosting of n8n and the list of integrations. They are added when those parts exist.
