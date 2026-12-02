# Design

## Context

Read in the repository:

- `n8n/check-appointment.js` exports `checkAppointment(data, appt)`; `data` has `clients` (labels `Last First · phone`), `doctors`, `rooms`, `procedureRooms`, `skills`, `schedule`, `rules` and `appointments`. It needs the exact client label, a doctor and a room, so it cannot search by itself.
- `n8n/reference-data.js` exports `buildReferenceData(tables)`, which builds `data` (with `appointments: []`) from the Data Table rows and reports integrity problems.
- The learning workflow "Clinic" parses text with an Information Extractor, keeps drafts in the `drafts` Data Table (`status`, `payload` JSON, `chat_id`) and uses `yes:<id>` / `no:<id>` buttons. It writes nothing to a schedule.
- `docs/decisions/data-storage.md` puts reference data in Data Tables and appointments and the log in Google Sheets, and proposes the "Записи" layout. The Google service account is connected in n8n; the "Записи" sheet is not built.
- The owner forbids opening the real clinic tables, so everything here runs on fictional data and a test spreadsheet.

See proposal.md for motivation and scope.

## Goals / Non-Goals

**Goals:**
- Booking at a given time end to end, with all decisions about validity in tested plain code.
- Reuse `checkAppointment` and `buildReferenceData` unchanged.

**Non-Goals:**
- Atomic booking across several administrators: n8n and Google Sheets give no transaction (see Risks).
- Changing the learning sandbox workflow.

## Decisions

**1. A pure module `n8n/book-appointment.js` holds all logic; n8n nodes only move data.**
It exports `matchClients`, `buildOptions` and `toAppointmentRow` (names are indicative). It takes plain objects and returns plain objects, has no I/O, and is tested with the same `node --test` style as the existing tests. The workflow's Code nodes embed it the way `Reference data check` embeds the other two files (wrapped, comments removed).
Alternative: write the logic directly in Code nodes. Rejected: untestable and drifts from the files, which is exactly the problem the existing embedding note warns about.

**2. A new workflow, not an extension of the sandbox.**
`n8n/booking.workflow.json` is a separate workflow with its own Telegram trigger path. The sandbox stays as a learning artefact and keeps working.
Alternative: grow the "Clinic" workflow. Rejected: it mixes demo branches (`/start`) with production behaviour and shares one bot, so updates would risk the sandbox.
Note: Telegram allows one webhook per bot, so the new workflow needs its own bot token (credential), or the sandbox workflow is deactivated while it is tested. Which one is the owner's choice at apply time.

**3. LLM extraction adds `duration_min` and `client_first_name`; everything else is code.**
Same Information Extractor pattern as the sandbox. The extracted procedure is matched to `procedures` ignoring case; the client surname (and first name if present) to `clients`. No fuzzy matching in this change: a typo gives "not found" and the administrator rewrites it.

**4. Draft stores the whole decision state in `drafts.payload`.**
The payload holds the extracted request, the client label, the options (up to 3), the chosen option and the computed row. Buttons carry only the draft id and an index: `cl:<id>:<n>` (client), `op:<id>:<n>` (option), `yes:<id>`, `no:<id>`, within Telegram's 64-byte limit. The draft status moves `pending` -> `confirmed` / `cancelled` / `refused`, handled once, as in the sandbox.
Alternative: put data in `callback_data`. Rejected by the 64-byte limit.

**5. Order of options is computed, not decided by the LLM.**
Sort key: appointments of the doctor that day (non-cancelled), then the doctor's position in `doctors`, then the room's position in `rooms`. Candidate pairs are every active doctor (or the named one) x every active room, filtered by `checkAppointment`. With the fictional data (4 doctors, 3 rooms) that is at most 12 checks per request, which is trivial.

**6. Reading "Записи" maps rows to `data.appointments`, strictly.**
A mapper in the pure module converts sheet rows to `{id, date, start, end, doctor, room, client, procedure, status}`. A row it cannot read yields a problem record instead of being dropped; the flow stops for that date and names the row (spec: "Unreadable rows are not ignored"). Dates and times are `YYYY-MM-DD` and `HH:MM` text in the sheet to avoid locale conversion.

**7. The second check reads "Записи" again right before the append.**
Confirmation handler: read draft -> read all tables and "Записи" -> `checkAppointment` -> if ok, compute the next number (max + 1) and append -> append to "Журнал" -> answer. The window between the read and the append is a few hundred milliseconds.

**8. The test spreadsheet gets the sheets "Записи" and "Журнал" created by the owner-approved apply step.**
Created through the Google Sheets node or API with the service account, with the header row only. Their layout is in the `appointment-sheet` spec and is documented in `docs/decisions/data-storage.md`.

## Risks / Trade-offs

- [Two administrators confirm the same slot within the same moment] -> both could pass the second check and both rows are written. Mitigation: the second check shortens the window to the read-append gap; a later change can add a lock marker in a Data Table. Accepted for the first slice, documented.
- [Someone edits "Записи" by hand into an unreadable form] -> the strict mapper refuses to book for that date and names the row, so the error is visible instead of silent.
- [Google Sheets API limits (per-minute read quota)] -> one read of "Записи" per booking request and one more on confirmation; far below the limits for a single clinic. Not measured on a real load.
- [LLM misparses a date such as "в четвер"] -> the confirmation shows the full date and time before anything is written; the extractor prompt carries today's date as in the sandbox.
- [Sheet date or time cells get converted by Sheets despite text format] -> the layout sets the column format to plain text, and the mapper rejects non-matching values.
- [The same Telegram bot cannot serve two workflows] -> see Decision 2.

## Migration Plan

Nothing existing changes. Deploy by importing the workflow export into n8n, connecting credentials, creating the two sheets in the test spreadsheet and activating the workflow. Rollback: deactivate the workflow; the sheets and the sandbox are unaffected. Nothing touches the real clinic data.

## Open Questions

- Whether to restrict the bot to the Telegram ids in the `admins` table (the table exists and is empty of real data). It does not change the booking behaviour in the specs, so it can be decided later; the first slice trusts the single test chat as the sandbox does.
- Which bot (new token or the sandbox bot) is used for the test, see Decision 2.
