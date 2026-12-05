# Tasks

## 1. Cancellation logic

- [x] 1.1 In `n8n/book-appointment.js` find the cancellable appointments (future, not cancelled, client matched against sheet labels, filters by date, time, doctor, procedure; unreadable rows that could be among them reported); English comments and JSDoc with `@example`. Verify: new tests in `n8n/book-appointment.test.js` for past, cancelled, filters, deactivated client and broken rows pass.
- [x] 1.2 Add the conversation to `handleEvent` for `action: 'cancel'`: missing client, bad date or time, not found, client choice, appointment buttons (8 at most), confirmation, "Ні"; comments and JSDoc updated. Verify: flow tests in `n8n/book-appointment.flow.test.js` for each reply, and booking tests unchanged and passing.
- [x] 1.3 Add "Так" for a cancellation: compare the re-read row with the snapshot, return `cancelRow` and the log row, or refuse (changed, already cancelled, started, missing, duplicate number); comments and JSDoc updated. Verify: flow tests for each case, including that the cancelled time can be booked again; `node --test n8n/book-appointment.test.js n8n/book-appointment.flow.test.js`.

## 2. Workflow

- [x] 2.1 Add the field `action` to `n8n/nodes/booking/extract-booking.attributes.json` and cancelling to `extract-booking.prompt.txt`; add `cancelRow` and `hasCancel` to `decide.src.js` with comments. Verify: `node n8n/sync-code-nodes.js --build` and `--apply`, then `node n8n/sync-code-nodes.js` reports no difference.
- [x] 2.2 In `n8n/booking.workflow.json` add `Cancel row?` and `Cancel appointment` (parameters checked against the node definition), connect them as in design.md with the error output; refresh `expressions.md` with `--write`. Verify: a new `n8n/cancel.workflow.test.js` checks the wiring, matching column and written columns; `node --test n8n/` passes (the exports and node files are shared by its tests) and no real id is in the export.
- [x] 2.3 Add a cancellation example to `send-help.text.txt` and apply it. Verify: `node --test n8n/help.workflow.test.js n8n/code-nodes.test.js`.

## 3. Documentation

- [x] 3.1 Update `docs/booking.md` (title and intro, behaviour table, a cancellation example with replies produced by the code, help text, "How it works" diagram and notes, the manual-cancel note in Setup, "Not covered yet") and `docs/README.md`. Verify: the example texts match a local run of `handleEvent`, and no page still says cancelling through the bot is not covered.

## 4. Live check

- [x] 4.1 Run `node n8n/workflow-ids.js`; the owner imports `n8n/booking.workflow.local.json` and tries in Telegram: cancel with one and with several appointments, "Ні", a Russian wording, a "перенеси" message, and booking the freed time again. Read the executions and record the results in `docs/booking.md`; confirm with the owner that only "Статус" changed in the row.
