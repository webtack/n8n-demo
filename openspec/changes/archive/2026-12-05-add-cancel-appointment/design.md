# Design

## Context

`handleEvent` (`n8n/book-appointment.js`) turns one Telegram event into a reply, a draft change and rows to append; the workflow performs them. Buttons carry `cl|pd|op|yes|no:<draft>:<n>` and the state lives in `drafts.payload`. The workflow reads all of "Записи" (with `row_number`) before `Decide` and only appends to the sheets. `readAppointments` already ignores rows with status "Скасовано".

## Goals / Non-Goals

**Goals:** cancel one future appointment from the chat with the same confirm-then-check-again pattern as booking.

**Non-Goals:** rescheduling, cancelling past appointments, cancel buttons under created appointments, a `/cancel` command, locking.

## Decisions

- **Intent comes from the existing extractor.** A new field `action` (`cancel`, otherwise omitted) in `extract-booking.attributes.json`, and a prompt that mentions cancelling. `date` and `time` then mean the date and start of the existing appointment. `onText` branches on `action === 'cancel'` before `validateRequest`. A second language-model node was rejected: more cost, latency and wiring. A misread intent writes nothing, since both flows show what they will do before "Так".
- **Reuse drafts and button actions.** The payload gets `kind: 'cancel'` and stages `client`, `option`, `confirm`; `cl`, `op`, `yes`, `no` keep their meaning, so callback parsing, the `drafts` schema and the keyboards (up to 8 rows) are unchanged. The `kind` check must come before the booking handling of `no`, which replies "Запис скасовано" for an abandoned booking. A finished cancellation gets draft status `confirmed`, a refused one `refused`.
- **Clients are matched against the sheet.** `matchClients` runs on the distinct "Клієнт" labels of future appointments instead of the active `clients`. This covers deactivated clients and offers only namesakes who have something to cancel.
- **The draft stores a snapshot** (number, client, procedure, doctor, room, date, start, end, price from the row). "Так" compares it with the freshly read row.
- **Output of `handleEvent`:** a new optional `cancelRow: { 'Номер', 'Статус': 'Скасовано' }`; `Decide` adds `cancelRow` and `hasCancel`.
- **Workflow:** after the false output of `Appointment row?`, an IF `Cancel row?`; true -> Google Sheets `Cancel appointment` (operation update, matching column "Номер", writes only "Статус") -> `Append log`; false -> `Log row?`. The new Sheets node sends errors to `Message to replace?` like the other writes. As for booking, the sheet is written before the draft, so a failed write leaves the button usable.
- **Match the row by "Номер", not `row_number`:** sorting or deleting rows between the read and the write would point `row_number` at another appointment. The duplicate-number check in `handleEvent` covers the one case where "Номер" is ambiguous.

## Risks / Trade-offs

- The exact parameters of the Sheets update operation in node version 4.7 are not confirmed -> check the node definition (n8n MCP `get_node_types`, read only) before editing the export, and verify live that only "Статус" changes.
- Whether the update matches a number stored as a number against the text value is not confirmed -> covered by the same live run.
- The model may miss or invent the `action` field -> live check with Ukrainian and Russian wordings, including a "перенеси" message.
- A row edited between the read and the write can still be overwritten (no lock in Sheets) -> same known limitation as booking; only the status cell is written.

## Migration Plan

Run `node n8n/workflow-ids.js`; the owner imports `n8n/booking.workflow.local.json` into a new workflow. Rollback: re-import the previous export; no data migration.
