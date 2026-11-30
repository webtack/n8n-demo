# Decision: where booking data lives

Status: decided on 2026-11-30 by the owner. Only the Google service account connection exists in n8n so far; the sheet layout below is a proposal to be tried on a test spreadsheet with fictional data. The real clinic tables have not been opened and are not part of this decision.

## Decision

1. **Google Sheets is the single source of truth** for business data. The administrators view and correct data directly in the spreadsheet.
2. **One spreadsheet with several sheets (tabs)**, not several files.
3. **No second copy of the data** (no database mirror, no sync) at the start. The bot reads the sheet with one call, normalises and validates the rows in a Code node every time.
4. **Technical, short-lived data stays in n8n Data Tables**: drafts (`drafts`), idempotency markers, logs. Administrators do not need to see it.
5. **Validation has three levels**: in the sheet, in a "Check" column, and in n8n (see below).
6. **Access:** n8n connects with a Google **service account**; the spreadsheet is shared with the service account's email as an editor.

## Why

- The administrators already work in spreadsheets and must be able to correct the state by hand. This was the decisive requirement.
- The volume is small (a clinic, a few administrators), so Sheets is enough as storage.
- A database as the source of truth would take away editing in the sheet; a two-way sync would only move the dirty-data problem to the sync boundary and add conflict handling. A copy in the database does not help the slot check, which has to read the sheet itself anyway.
- A service account does not expire (an OAuth app in "Testing" status may need re-authorisation about every 7 days; this is from general knowledge, not checked in the docs) and sees only the spreadsheets shared with it. A personal OAuth login would give the bot the rights of that whole Google account.

## Spreadsheet layout (proposal)

| Sheet | Purpose |
|---|---|
| Appointments | One row per appointment: `id`, start, end, doctor, room, client, procedure, price, status, created by, created at. The bot reads and writes it. |
| Clients | Clients, if kept apart from appointments. |
| Doctors | Doctors and the procedures each one performs. |
| Procedures | Name, duration, price, allowed rooms (a specific list or an explicit "any room" flag). |
| Rooms | List of rooms. |
| Schedule (working hours) | Working hours of each doctor. |
| Admins | Allow-list of Telegram ids that may use the bot. |
| Day view | A read-only grid for people, built with formulas from Appointments. The bot never reads it. |
| Log | What the bot did. |

A visual time grid is convenient for people but poor for a machine, so the machine-readable list (Appointments) and the human view (Day view) are separate sheets. Exact columns are fixed after the layout of the real tables is known.

If different people must have different rights (for example only a manager edits prices), the reference sheets can move to a second file: sharing applies to a whole file, and protected ranges restrict editing, not viewing.

## Validation of data entered in the sheet

Validation is partial: it prevents most mistakes and detects the rest, it cannot guarantee clean data.

| Level | How | Catches | Limit |
|---|---|---|---|
| 1. In the sheet | Data validation: drop-down lists fed from Doctors, Procedures, Rooms; date and time checks with "reject input"; protected header rows | Typos in names, text instead of a date, unknown doctor | Pasting values can bypass validation (general knowledge, not checked in the docs) |
| 2. "Check" column | Formulas, or the bot, write "OK" or "Error: …" with conditional formatting | Overlapping time, doctor without the skill, room not allowed | The error is visible after the entry, not during it |
| 3. In n8n | The bot reads the sheet, normalises rows and validates them in a Code node; a broken row is reported to the administrator in Telegram instead of being ignored silently | Whatever levels 1 and 2 missed | Runs only when the bot reads the sheet |

An Apps Script `onEdit` rule that reverts a wrong edit is possible but not planned: it adds another technology, and its behaviour on multi-cell pastes was not verified.

## Several administrators

- **Same slot taken twice.** The bot re-reads the slot right before writing. After the write it reads the slot again; if another appointment overlaps, the one created later is removed and the administrator gets "slot just taken" with other options. No locks are used. (Appending a row does not overwrite other rows; this is from knowledge of the Google API, not checked here.)
- **Drafts do not reserve a slot.** Options shown to an administrator belong to nobody until **Yes** is pressed. A short "soft hold" is possible later.
- **Who did it.** Appointments store who created the row and when.
- **Who may use the bot.** An allow-list of Telegram ids (sheet Admins) is checked at the start of the workflow. A draft is bound to the chat, so one administrator cannot confirm another's draft (to be verified in the sandbox).
- **Concurrent runs in n8n** are not assumed to be serialised; the post-write check above covers it.

## Google Sheets API limits

Checked on the official [Usage limits](https://developers.google.com/workspace/sheets/api/limits) page on 2026-11-30:

| | Limit |
|---|---|
| Reads per minute per project | 300 |
| Reads per minute per user per project | 60 |
| Writes per minute per project | 300 |
| Writes per minute per user per project | 60 |
| Daily limit | none, if the per-minute limits are respected |

Exceeding a limit returns HTTP 429. The "user" here is the service account, so the practical limit is 60 reads and 60 writes per minute. Another Google page lists 300 per user for Docs, so the 60 for Sheets should be confirmed on the Quotas page of the Google Cloud project.

Consequences: read a sheet in one call and compute slots in code (never one request per slot); turn on "Retry On Fail" for the Google Sheets nodes.

## When to revisit

- Administrators grow to dozens, or requests come in a steady stream, or the 60-per-minute limit is hit: consider a database as the source of truth.
- A web page needs fast reads: consider a read-only copy in an n8n Data Table, refreshed every few minutes. Slot checks before a write still read the sheet.

## Open questions

- Layout of the real tables (a list of rows or a time grid). Not opened, by the owner's decision.
- Whether different people need different access rights (one file or two).
- How many administrators work at the same time.
