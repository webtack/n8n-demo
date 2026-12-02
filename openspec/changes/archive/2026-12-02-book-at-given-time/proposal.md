# Proposal

## Why

The appointment check and the reference data exist, but nothing connects them to the administrator: the learning bot only saves a draft and sets a status, and no sheet holds appointments. The first real step towards the booking bot is the shortest complete path: the administrator asks for a booking at a given time, the bot finds a valid doctor and room, the administrator confirms, and the appointment is written to a spreadsheet. Searching for free slots comes later, on top of this path.

## What Changes

- A new booking flow in n8n: a free-text message ("book Іваненко for massage tomorrow at 15:00, to Коваль") is parsed by the LLM, matched deterministically against the reference data, checked with the existing appointment check, confirmed by the administrator with buttons, checked again, and written to the appointment sheet.
- Client matching: one match is used and shown with the phone, namesakes are resolved with buttons, no match stops the flow (no client is created by the bot).
- The doctor is optional. When given, only that doctor is tried; when omitted, every active doctor who performs the procedure is tried. Candidates are doctor and room pairs that pass the check.
- Up to 3 options are shown as buttons, in a deterministic order (least busy doctor that day, then room order); one option goes straight to confirmation; none gives the reasons from the check.
- The appointment sheet "Записи" and the log sheet "Журнал" are created in a test spreadsheet, and the bot reads and writes them.
- The duration comes from the procedure and may be overridden in the message; the price is stored as it is at booking time.
- Out of scope: free-slot search, the web page, creating clients through the bot, rescheduling and cancelling, the read-only copy of the reference data in Sheets, the day view "Розклад дня", the real clinic tables.

## Capabilities

### New Capabilities
- `appointment-booking`: how a booking request is understood, matched to a client, doctor and room, offered as options, confirmed and written, including the repeated check before writing.
- `appointment-sheet`: the layout and rules of the sheets "Записи" and "Журнал" that the bot reads and writes.

### Modified Capabilities

None. The existing capabilities `procedure-room-rules` and `concurrency-limits` are used as they are.

## Impact

- New code: a pure module for matching and option building next to `n8n/check-appointment.js`, with tests; a new n8n workflow and its export under `n8n/`.
- External systems: a test Google spreadsheet shared with the service account (new sheets "Записи" and "Журнал"); the `drafts` data table holds the options of a pending booking.
- Docs: `docs/` gets a page on using the booking bot; `docs/README.md` and `docs/decisions/data-storage.md` are updated (the "Записи" layout becomes real).
- The learning sandbox workflow stays as it is.
