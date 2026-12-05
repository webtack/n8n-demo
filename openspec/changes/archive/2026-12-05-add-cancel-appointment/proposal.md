# Proposal

## Why

The bot can book an appointment but cannot cancel one: an administrator has to open the spreadsheet, find the row and set `Статус` to `Скасовано` by hand. Cancelling from the same chat closes the everyday booking cycle.

## What Changes

- An administrator can ask in free text to cancel, for example "Скасуй запис Петренко на четвер". The client is required; date, start time, doctor and procedure narrow the choice.
- The bot offers the client's appointments that have not started yet, asks to confirm the chosen one, and only after "Так" sets its status to "Скасовано" in "Записи". Past and started appointments are not offered; they stay manual.
- Before writing, the bot reads "Записи" again and refuses when the row no longer is the confirmed appointment.
- Cancellations and refused cancellations are appended to "Журнал".
- The language model additionally extracts whether the message asks to cancel.
- The help reply and `docs/` describe cancelling.
- Not included: rescheduling, a "Скасувати" button under a created appointment, a `/cancel` command, cancelling several appointments at once.

## Capabilities

### New Capabilities
- `appointment-cancellation`: how a cancellation is requested, which appointments are offered, how it is confirmed, checked again and written.

### Modified Capabilities
- `appointment-booking`: a message that asks to cancel is no longer treated as a booking request; the help reply also describes cancelling.
- `appointment-sheet`: the log also records cancellations.

## Impact

- `n8n/book-appointment.js` and its tests.
- `n8n/booking.workflow.json`: new nodes that update a row of "Записи", changed `Decide` output, `Extract booking` fields and prompt, `Send help` text; files under `n8n/nodes/booking/` follow.
- `docs/booking.md`, `docs/README.md`.
- The bot now changes an existing sheet row (until now it only appended). No new credential, table or sheet column.
- The owner imports the rebuilt workflow into n8n.
