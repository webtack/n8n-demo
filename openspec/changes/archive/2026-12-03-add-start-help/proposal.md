# Proposal

## Why

An administrator who opens the bot sends "/start" and gets "Не вистачає: клієнт, процедура, дата, час" (seen live on 2026-12-03, execution 246). It reads as an error, and nothing tells a first-time user how to write a request.

## What Changes

- The bot answers "/start" and "/help" with a short help text that shows how to write a booking request, with examples.
- The bot's command menu in Telegram lists "/start" and "/help".
- These two commands do not go to the language model, create no draft and show no progress message.
- Anyone who is not an active administrator keeps getting only the access refusal.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `appointment-booking`: new requirement "Help reply"; "Progress indicator" no longer applies to the help commands.

## Impact

- `n8n/booking.workflow.json` (two new nodes), `n8n/nodes/booking/` (help text and expressions), `n8n/sync-code-nodes.js` (new parameter file), a workflow wiring test.
- `docs/booking.md`.
- The owner imports the workflow into n8n and sets the command menu in `@BotFather`.
- No change to booking decisions, data or sheets.
