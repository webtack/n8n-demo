# Design

## Context

All decisions of the booking bot are made by `handleEvent` in `n8n/book-appointment.js`, bundled into the `Decide` node. `buildOptions` already answers "which doctor and room can take this exact time" by running `checkAppointment` for every pair. The workflow keeps the state of a pending booking in the `drafts` row (`payload`) and renders a reply as plain text, a Так/Ні row, or a list of 2 to 8 buttons, one per row. It has no layout for a single option button.

## Goals / Non-Goals

**Goals:**
- Search by reusing the appointment check, so a found slot and a booking at a given time follow the same rules.
- No new workflow nodes, tables or draft columns.

**Non-Goals:**
- See "Out of scope" in proposal.md. `checkAppointment` does not check whether the client is already booked; this change does not alter that.

## Decisions

**1. The missing start time is what starts a search.** No intent field is asked from the language model. A request with a time but no date stays incomplete.
Alternative: an extracted "search" intent; it adds a model judgement that changes the flow.

**2. Slots are found by calling `buildOptions` for each half-hour start of the day** (00:00 to 23:30, dropping those that end after 23:59 or lie in the past). The first pair it returns is the slot's doctor and room. Working hours, rules and busy doctors are therefore handled by the check alone.
Alternative: compute free intervals from the schedule and appointments; it would duplicate the rules of the check. The cost of the brute force is small: at most 14 days x 48 starts x doctors x rooms.

**3. Greedy non-overlap.** Per day, walk the starts in order; take a free one and continue from its end. Stop at 8, the largest button list the workflow can render.

**4. The part of the day is computed from the slots.** Run the search once per part (filtered by start time) and offer the parts that return something. One part: show its slots directly. This also avoids a one-button reply, which the workflow cannot render. One slot goes to the confirmation for the same reason.

**5. Draft stages.** A new stage `period` with callback `pd:<draft>:<n>`; the payload keeps the offered parts. Slots reuse stage `option` and callback `op:<draft>:<n>`; each option carries `date`, `start` and `end` besides `doctor` and `room`, which are copied into the request when picked. From the confirmation on, the existing code runs unchanged. The slots are searched again after the part is chosen, from freshly read rows.

**6. Hints are three extracted fields:** `day_part` (`morning`, `afternoon`, `evening`), `after_time` and `before_time` (`HH:MM`). The prompt tells the model not to put them into `time`. An unreadable bound is reported like a bad time; an unknown `day_part` is ignored. When `time` is present the hints are ignored.
Alternative: let the model turn "ввечері" into hours; then the boundaries would live in the prompt and could not be tested.

**7. The code stays in `book-appointment.js`,** so the bundle includes of `decide.src.js` do not change.

## Risks / Trade-offs

- [The model reads "після 15:00" as the time 15:00] -> the confirmation shows the exact time before anything is written; checked in the live run.
- [More than 8 non-overlapping slots in a part, e.g. a 30 minute procedure] -> the later ones are reachable with "після 16:00".
- [A broken sheet row on a day inside an open search] -> the search stops and names the row, as booking does.
- [A slot button pressed long after the search] -> the second check catches a taken slot. It does not check that the time has passed, which is already so for a booking at a given time.

## Migration Plan

The owner imports `n8n/booking.workflow.json` as described in `docs/booking.md`. Drafts of the current version stay valid. Rollback: import the previous export.
