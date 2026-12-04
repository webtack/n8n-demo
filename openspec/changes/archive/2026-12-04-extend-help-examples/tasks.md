# Tasks

## 1. Help text

- [x] 1.1 Update `send-help.text.txt` as the delta of "Help reply" says, apply it to the export and update the help example in `docs/booking.md`; verify `node n8n/sync-code-nodes.js` reports no difference, the docs block equals the file and `node --test n8n/help.workflow.test.js n8n/code-nodes.test.js` passes.

## 2. Live check

- [x] 2.1 After the owner imports the workflow and sends "/help": read the n8n execution (read only) and record the result in `docs/booking.md`.
