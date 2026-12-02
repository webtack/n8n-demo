# Tasks

## 1. Pure booking module

- [x] 1.1 Add `n8n/book-appointment.js` with `matchClients(clients, name, firstName)` (active clients only, by surname and optional first name) and its tests in `n8n/book-appointment.test.js` covering one match, namesakes, no match and an inactive client. Comments/JSDoc with `@example` in English. Verify: `node --test n8n/book-appointment.test.js` passes.
- [x] 1.2 Add `buildOptions(data, request)` that builds doctor x room pairs, keeps those accepted by `checkAppointment`, orders them (doctor's appointments that day, doctor order, room order), caps at 3 and returns the refusal reasons when none pass; a named doctor is never substituted. Tests: named doctor, omitted doctor, duration override, schedule refusal, more than 3 pairs, less busy doctor first. Comments/JSDoc included. Verify: `node --test n8n/book-appointment.test.js` passes.
- [x] 1.3 Add `readAppointments(rows)` (sheet rows to `data.appointments`, cancelled rows excluded, unreadable rows reported with their row number), `nextNumber(rows)` and `toAppointmentRow(...)` (price from the procedure, status "Підтверджено"). Tests: cancelled by hand, next number 13 after 12, broken start time names the row. Comments/JSDoc included. Verify: `node --test n8n/book-appointment.test.js` passes.
- [x] 1.4 Add request validation `validateRequest(request, procedures, now)` (missing fields, unknown procedure, time in the past). Tests for each case. Verify: `node --test n8n/book-appointment.test.js` passes. Existing consumers are untouched; confirm with `grep -rn "check-appointment" n8n` that nothing else needed changing.

## 2. Appointment sheets

- [x] 2.1 Create the sheets "Записи" and "Журнал" with header rows in the test spreadsheet (after the owner gives the spreadsheet id and shares it with the service account), date and time columns as plain text. Verify: reading the sheets through n8n returns the headers and no rows.
- [x] 2.2 Update `docs/decisions/data-storage.md` so the "Записи" and "Журнал" layouts match the `appointment-sheet` spec, and say that the sheets exist in the test spreadsheet. Verify: the columns in the doc equal the columns in the sheet.

## 3. Booking workflow

- [x] 3.1 Build `n8n/booking.workflow.json`: Telegram trigger -> extractor (client, first name, procedure, date, time, doctor, duration) -> read the Data Tables and "Записи" -> `validateRequest` -> `matchClients` -> client buttons if needed -> `buildOptions` -> option buttons or confirmation. The module code is embedded in the Code nodes (comments removed, as in `Reference data check`). Verify with `test_workflow` and pinned data for: complete request, missing time, unknown client, namesakes, named doctor refused.
- [x] 3.2 Add the button handlers (`cl:`, `op:`, `yes:`, `no:`) with the draft payload and single handling. Verify with `test_workflow`: "Ні" writes nothing, a second "Так" says it is already handled.
- [x] 3.3 Add the confirmation branch: read the tables and "Записи" again, run `checkAppointment`, append to "Записи" and "Журнал" on success, append a "Відхилено" row and write nothing to "Записи" on refusal. Verify with `test_workflow`: success adds one row in each sheet; an appointment added to the same doctor and room beforehand gives a refusal.
- [x] 3.4 Export the workflow to `n8n/booking.workflow.json` with placeholders for ids and no credentials. Verify: the file imports into n8n and contains no secrets (`grep -in "token\|apikey" n8n/booking.workflow.json`).

## 4. Documentation and live check

- [x] 4.1 Add `docs/booking.md` (what the bot does, a message table like the sandbox README, how to import and configure, concrete examples including the refusal and namesake cases), and link it from `docs/README.md`, updating its "Current state" and "Not documented yet" sections. Verify: following the page on a clean n8n reproduces the documented replies.
- [ ] 4.2 Live run by the owner on fictional data: a booking with a named doctor, one without, a namesake, a refusal. Verify: the rows in "Записи" and "Журнал" match what the bot said; record the results (and anything unverified live) in `docs/booking.md`.
