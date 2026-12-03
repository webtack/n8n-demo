# Tasks

## 1. Workflow and docs

- [x] 1.1 Add `Help command?` and `Send help` to `n8n/booking.workflow.json` (design decisions 1-3), add `send-help.text.txt` to `n8n/sync-code-nodes.js` with its comments kept current, refresh the node files with `node n8n/sync-code-nodes.js --write`, and add `n8n/help.workflow.test.js` (with English comments) checking the wiring, the pattern on matching and non-matching texts, and that the help text has no fixed date. Verification: `node n8n/sync-code-nodes.js` reports no difference and `node --test n8n/` passes.
- [x] 1.2 Update `docs/booking.md` (the table "What the bot does", an example of the help reply, "How it works", and a setup step for the command menu with the two `@BotFather` lines of design decision 4). Verification: the page shows the commands, the exact help text and the menu step.

## 2. Live check

- [x] 2.1 The owner imports the workflow, sets the command menu in `@BotFather` (`/setcommands`), then picks "/start" and "/help" from the menu and sends one ordinary request. Verification: the menu lists both commands; the first two executions end at `Send help` without `Extract booking`; the third is processed as before; the results are added to "Test results" in `docs/booking.md`.
