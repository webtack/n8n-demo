# Tasks

## 1. Workflow and docs

- [x] 1.1 Add `Resent?` and `Delete progress` to `n8n/booking.workflow.json` (design decisions 1-3), refresh `n8n/nodes/booking/expressions.md` with `node n8n/sync-code-nodes.js --write`, and add `n8n/resend.workflow.test.js` (with English comments) checking the wiring: every `Send *` node leads to `Resent?`, only its true output leads to `Delete progress`, the node reads the ids of `Build message` and ignores errors. Verification: `node n8n/sync-code-nodes.js` reports no difference and `node --test n8n/` passes.
- [x] 1.2 Update `docs/booking.md` (the table row about a refused edit and "How it works"). Verification: the page states that the old message is deleted and when it stays.
- [x] 1.3 Add `retryOnFail` (3 attempts, 1000 ms) to the nine `Edit *` reply nodes and the `If` node `Already edited?` before `Resend as new` (design decisions 4-5), extend `n8n/resend.workflow.test.js`, refresh `expressions.md`, update `docs/booking.md`. Verification: `node n8n/sync-code-nodes.js` reports no difference, `node --test n8n/` passes, the docs describe the retries.

## 2. Live check

- [x] 2.1 The owner imports the workflow, sets "Message ID" of `Edit list 3` to `0`, sends a request that gives 3 options (for example `Запиши Петренко на масаж 2026-12-21 о 15:00`), then restores the node by importing again. Verification: the execution shows the failed edit, `Send list 3` and a successful `Delete progress`; one message is left in the chat.
- [x] 2.2 The owner sends an ordinary request after restoring. Verification: the execution edits the progress message and does not run `Delete progress`; the results are added to "Test results" in `docs/booking.md`.
