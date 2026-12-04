# Proposal

## Why

The appointment check rejects a busy doctor or room but never looks at the client's other appointments, so the bot can book the same client with two doctors in two rooms at the same time. This is an obvious gap in a booking flow and shows in any demo of it.

## What Changes

- The appointment check refuses an appointment when the same client already has a non-cancelled appointment that overlaps it, whatever the doctor, room or procedure.
- The refusal reads "Помилка: клієнт уже записаний на цей час". It is a hard refusal, not a warning.
- Because every path uses the same check, this applies to a booking at a given time, to the free time search (such times are no longer offered) and to the second check after "Так".

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `concurrency-limits`: adds the limit of one appointment at a time per client.

## Impact

- `n8n/check-appointment.js` and the Code nodes built from it (`Decide` in the booking workflow, `Check` in the reference data check workflow), so both workflow exports change. The owner imports the booking workflow.
- Test fixtures that put the same client into overlapping appointments.
- `docs/booking.md`, `docs/decisions/data-storage.md`, `README.md`.
- No change to data tables or spreadsheet columns.
