# Tasks

## 1. Search logic

- [x] 1.1 In `n8n/book-appointment.js` add the slot search (half-hour starts, past starts skipped, one pair per slot, non-overlapping, at most 8, named day or 14 days, part of the day and after/before bounds, unreadable rows stop it), with English JSDoc and `@example`; verify with new cases for each scenario of "What counts as a free slot", "Days searched", "Part of the day and time bounds", "Offering slots" and "Unreadable rows stop the search": `node --test n8n/book-appointment.test.js`.
- [x] 1.2 Make date and time optional in `validateRequest` as the delta of "Booking request" says (past day and bad bounds reported), update its JSDoc; verify `node --test n8n/book-appointment.test.js`.

## 2. Conversation flow

- [x] 2.1 In `handleEvent` add the search replies: the question "Коли зручно?" with stage `period` and callback `pd:`, slot buttons, direct slots for one part, direct confirmation for one slot, "Вільного часу немає" with its causes, the namesake path, and copying a picked slot into the request; comment the changes; verify with flow cases for "Asking for the part of the day", "Choosing a slot", "Nothing free" and "Search is started by a request without a time", including stale buttons and the replaced "Не вистачає: час" case: `node --test n8n/book-appointment.flow.test.js n8n/book-appointment.test.js`.
- [x] 2.2 Rebuild the node files and the export (`node n8n/sync-code-nodes.js --build`, then `--apply`); verify `node n8n/sync-code-nodes.js` reports no difference and `node --test n8n/` passes.

## 3. Extractor, help and documentation

- [x] 3.1 Add the fields `day_part`, `after_time`, `before_time` and adjust `time` and the prompt of `Extract booking` in `n8n/nodes/booking/`, apply to the export; verify `node n8n/sync-code-nodes.js` reports no difference and `node --test n8n/code-nodes.test.js` passes.
- [x] 3.2 Update `send-help.text.txt` as the delta of "Help reply" says, apply to the export; verify `node --test n8n/help.workflow.test.js n8n/code-nodes.test.js`.
- [x] 3.3 Update `docs/booking.md` (title, what the bot does, examples of the search, how it works, "Not covered yet", the help text), `docs/README.md` and the root `README.md`; verify that the example replies equal what `handleEvent` returns on the seed data and that no page still says free-slot search is not built.

## 4. Live check

- [x] 4.1 After the owner imports the workflow and runs in Telegram: a request without a time and day, a named day with a part of the day chosen by button, "ввечері", "після 16:00", "до 14:00", a full day, and a booking of a found slot with "Так"; read the n8n executions (read only) and record the results in `docs/booking.md`.
