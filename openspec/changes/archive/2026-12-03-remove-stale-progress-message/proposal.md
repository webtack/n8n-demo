# Proposal

## Why

When the final reply cannot be edited into the progress message, the bot resends it as a new message and leaves "⏳ Опрацьовую…" on the screen, so the bot looks as if it were still working. Seen live on 2026-12-03 (execution 233: `Edit list 3` failed with "The connection to the server was closed unexpectedly").

A second real failure the same day (execution 237: `Edit confirm`, same connection error) replaced a confirmation with a new message although the message should simply have been updated.

## What Changes

- A failed edit is tried again (3 attempts, 1 s apart) before the bot gives up.
- If an attempt reports "message is not modified", an earlier attempt took effect and nothing is resent.
- After a reply that was resent because the edit failed has been sent, the bot deletes the message it could not edit.
- If the deletion is refused, nothing else changes: the reply stays and the request does not fail.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `appointment-booking`: "Progress indicator" also requires retrying a failed edit and removing the message that could not be replaced.

## Impact

- `n8n/booking.workflow.json` (three new nodes, their connections and the retry settings of the nine `Edit *` nodes), `n8n/nodes/booking/expressions.md`, a workflow wiring test.
- `docs/booking.md`.
- The owner imports the workflow into n8n.
- No change to booking decisions, data or sheets.
