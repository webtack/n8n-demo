# Tasks

## 1. Client conflict in the appointment check

- [x] 1.1 Add tests to `n8n/check-appointment.test.js` for the scenarios of the delta spec (another doctor and room, back to back, cancelled, namesake) and give parallel appointments in the existing fixtures distinct clients (`check-appointment*.test.js`, `book-appointment*.test.js`, `seed-rules.test.js`) without changing what they assert; verify the new refusal test fails before 1.2
- [x] 1.2 Add the `client-busy` condition to `n8n/check-appointment.js` and update its comments (order of checks, JSDoc); verify `node --test n8n/` passes apart from the export comparison and the comments describe the new check
- [x] 1.3 Add tests to `n8n/book-appointment.test.js` that the search offers no overlapping slot for the client and that "Так" writes nothing but a log row when the client was booked meanwhile; verify `node --test --test-name-pattern=client n8n/book-appointment.test.js` passes
- [x] 1.4 Run `node n8n/sync-code-nodes.js --build` and `--apply`; verify `node n8n/sync-code-nodes.js` reports no difference and `node --test n8n/` passes (the check is shared by both workflows)
- [x] 1.5 Update `docs/decisions/data-storage.md` ("Appointment check": order of checks, matching by client label), `docs/booking.md` (add a refusal example, remove the "client already booked" line from "Not covered yet", state the hand-typed row limitation) and `README.md` ("Done by code"); verify the example reply is the text produced by running the module locally

## 2. Live check

- [x] 2.1 Owner: run `node n8n/workflow-ids.js`, import `n8n/booking.workflow.local.json`, then in Telegram book a client, request the same time with another doctor, and search the same day without a time; verify from the n8n executions that the request is refused and no overlapping slot is offered, and record the result in `docs/booking.md`
