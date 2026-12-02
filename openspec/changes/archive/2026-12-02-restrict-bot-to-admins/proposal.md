# Proposal

## Why

Any Telegram chat that can reach the booking bot can currently read client names and phones and write appointments (`docs/booking.md`, "Not covered yet"). The bot is a tool for the clinic administrator, and this must hold before it is shown as a demo. The allow-list already exists (Data Table `admins`) and the data storage decision says it is checked at the start of the workflow, but nothing checks it.

## What Changes

- Every update the booking bot receives (text, other messages, button presses) is checked against the active Telegram ids in `admins` before anything else happens.
- **BREAKING**: a sender who is not an active administrator gets the reply "Доступ лише для адміністраторів. Ваш Telegram id: <id>" and nothing else: no language-model call, no read of clients, drafts or appointments, no write. Whoever tests the bot must first be added to `admins`.
- If the allow-list cannot be read, nobody is let in.
- The `admins` table may hold real Telegram ids of people who test the bot, kept only in n8n and never in the repository.

## Capabilities

### New Capabilities
- `bot-access`: who may use the booking bot and what everyone else sees.

### Modified Capabilities
- `reference-data-store`: "Fictional starting data" allows real Telegram ids of testers in `admins`.

## Impact

- `n8n/booking.workflow.json`: new nodes between `Telegram Trigger` and `Button?`.
- New module `n8n/access.js` with tests, a Code node file under `n8n/nodes/booking/`, `n8n/sync-code-nodes.js` lists.
- `docs/booking.md`, `docs/reference-data.md`.
- The owner adds their own Telegram id to `admins` in n8n and imports the workflow.
- No change to booking logic, the sheets or credentials. The learning sandbox workflow is not touched.
