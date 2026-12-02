# Tasks

## 1. Access decision

- [x] 1.1 Add `n8n/access.js` with `checkAccess(update, adminRows)` (design decision 3), with English comments, JSDoc and `@example`, and `n8n/access.test.js` covering: active, unknown, inactive, unset flag, empty list, "так"/"true", number and text ids, button press by another user in the same chat, missing sender. Verification: `node --test n8n/access.test.js` passes; code is commented.

## 2. Workflow gate

- [x] 2.1 In `n8n/booking.workflow.json` add `Get access list`, `Check access` and `Allowed?` between `Telegram Trigger` and `Button?` (decisions 1, 2, 4, 6); put the node code in `n8n/nodes/booking/check-access.src.js` / `check-access.js` and list it in `CODE_NODES` of `n8n/sync-code-nodes.js`. Verification: after `node n8n/sync-code-nodes.js --build`, `--apply` and `--write` the check reports no difference; the new expressions are in `n8n/nodes/booking/expressions.md`; node code is commented.
- [x] 2.2 Add `Refused button?`, `Answer refused query` and `Send refusal` (decision 5); keep the refusal text in a parameter file listed in `PARAM_FILES`. Verification: `node n8n/sync-code-nodes.js` reports no difference and the text equals the one in the `bot-access` spec.
- [x] 2.3 Add a test of the workflow export: `Telegram Trigger` leads only to `Get access list`, and from the refusal branch no language-model, draft, client or sheet node is reachable. Verification: `node --test n8n/` passes.
- [x] 2.4 Update `docs/booking.md` (the "What the bot does" table, an example of the refusal, "How it works", Setup: add your Telegram id to `admins` before use; remove the restriction from "Not covered yet") and `docs/reference-data.md` (what `admins` controls, how to add or deactivate an administrator, real ids stay out of the repository). Verification: the pages match the `bot-access` spec and `docs/README.md` needs no new link.

## 3. Check in n8n

- [x] 3.1 The owner adds their id to `admins` and imports the workflow. Verification: the owner confirms the import opens without credential or table errors.
- [x] 3.2 Run live: an administrator's request and button press; a refusal for a deactivated record (text and button press). Verification: executions are read in n8n, replies match the spec, a refused execution runs no language-model, draft or sheet node; results are added to "Test results" in `docs/booking.md`, with anything not run stated as such.
