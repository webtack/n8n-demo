# Design

## Context

`checkAppointment` in `n8n/check-appointment.js` is the only place that decides whether an appointment is possible. `buildOptions`, `findSlots` and the second check on "Так" in `n8n/book-appointment.js` all call it. Appointments read from the sheet already carry the client label and exclude cancelled rows. Motivation: proposal.md.

## Goals / Non-Goals

**Goals:**
- One condition in the check that covers all three paths.

**Non-Goals:**
- A warning that the administrator can override.
- Travel or rest gaps between a client's appointments.
- A new cause line in the "Вільного часу немає" reply of the search.
- Matching a hand-typed client cell that differs from the label in `clients`.

## Decisions

- **Hard refusal, code `client-busy`.** Same behaviour as a busy doctor. A warning would need a new confirmation state; it is only worth it if parallel procedures for one person are normal, and no such need is known (owner agreed, 2026-12-04).
- **Place: after working hours, before the rule and room checks.** The check reports the first failure, so the reply names the client conflict instead of a busy doctor or room that would suggest choosing another one. Putting it earlier would hide doctor, skill and room errors that have nothing to do with the time.
- **Identity is the exact client label** (name and phone), as written to "Записи" by the bot. Matching by name alone would block namesakes.
- **Overlap uses the existing `overlap` helper**, so back-to-back appointments pass.
- **Not a row of the `rules` table.** It is not clinic configuration, and a rule row could be left out by mistake.

## Risks / Trade-offs

- [Many fixtures reuse one client for parallel appointments; a trial of the condition on a copy failed 21 tests, one of them only because the export was not rebuilt] → give parallel appointments in the fixtures distinct clients; keep what each test asserts.
- [A row typed by hand with a different spelling or phone is not recognised] → state it in the docs.
- [Two confirmations at the same moment can still both be written] → existing limitation, unchanged.

## Migration Plan

Build the exports, then the owner builds the local import file and imports the booking workflow. Rollback: import the previous export. Existing rows are not re-checked.
