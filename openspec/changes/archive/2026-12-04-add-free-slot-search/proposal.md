# Proposal

## Why

The bot books only at a time the administrator already knows. While talking to a client, the administrator usually has to find that time first, by reading the spreadsheet by hand; a request without a time is answered with "Не вистачає: час" and nothing else.

## What Changes

- A request that names a client and a procedure but no start time now searches for free time instead of reporting the time as missing. The date becomes optional for such a request.
- Without any hint about the time, the bot first asks for a part of the day with the buttons "Зранку", "Після обіду", "Ввечері", showing only the parts that have free time.
- A part of the day or bounds written in the message ("ввечері", "після 16:00", "до 14:00") skip that question.
- The bot then offers up to 8 free slots that do not overlap each other, each with a doctor and a room. Picking one leads to the usual confirmation, second check and write.
- A named day is searched alone; without a day the search covers today and the 13 days after it.
- The help message states that the time, and then also the day, may be left out.

A request with a time behaves as before, including a request with a time but no date.

Out of scope: a "show more" button, searching a date range ("this week"), offering alternatives when a given time is taken, checking whether the client is already booked at that time, creating clients.

## Capabilities

### New Capabilities
- `free-slot-search`: how the bot finds and offers free time for a request without a start time.

### Modified Capabilities
- `appointment-booking`: "Booking request" no longer requires a time (nor a date when the time is absent); "Help reply" states the new optional details.

## Impact

- `n8n/book-appointment.js` and its tests; the `Decide` node file and `n8n/booking.workflow.json` (rebuilt).
- The `Extract booking` fields and prompt (new fields for the part of the day and the time bounds).
- The help text of `Send help`.
- `docs/booking.md`, `docs/README.md`, root `README.md`.
- No new workflow nodes, tables, sheets, credentials or dependencies. The owner imports the updated workflow.
