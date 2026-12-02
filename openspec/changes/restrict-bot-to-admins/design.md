# Design

## Context

`Telegram Trigger` connects directly to `Button?`. `Button?`, `Answer Query`, `Has text?` and `Send progress` read the trigger item through `$json`; later nodes use `$('Telegram Trigger').item` or `.first()`. `Get admins` runs after the language model and is used by `Decide` only to name the creator of an appointment.

## Goals / Non-Goals

**Goals:** one gate that every update passes, with the decision in tested code.

**Non-Goals:** roles or permissions between administrators; binding a draft to the administrator who created it; rate limiting of refusals; the learning sandbox workflow.

## Decisions

1. **Gate directly after the trigger:** `Telegram Trigger` -> `Get access list` -> `Check access` -> `Allowed?`; true -> `Button?`. Checking inside `Decide` was rejected: by then the language model was called, the progress message shown and client data read.
2. **A separate `Get access list` read** (table `admins`, all rows, "Always Output Data", execute once). The existing `Get admins` stays unchanged for `Decide`; reusing it would mean reordering the whole chain.
3. **Decision in `n8n/access.js`:** a pure `checkAccess(update, adminRows)` returning `{allowed, userId, chatId, isButton}`. The sender is `callback_query.from.id` or `message.from.id`; ids are compared as strings; `active` is on for boolean true or the text "так"/"true", the same rule as `reference-data.js`, covered by a test of both. A missing sender id is not allowed.
4. **`Check access` passes the trigger item through:** it returns the trigger's JSON plus an `access` object, so the `$json` expressions downstream keep working unchanged. The three expressions that read `$('Telegram Trigger').item` (`Get draft`, `Extract booking`, `Edit progress`) read `.first()` instead: an execution holds one update, and this does not depend on item pairing through the new Data Table node.
5. **Refusal branch:** `Allowed?` false -> `Refused button?`; true -> `Answer refused query` (no text) -> `Send refusal`; false -> `Send refusal`. It sends a new message and never edits, so an administrator's buttons in a shared chat survive. The execution ends successfully.
6. **Fail closed by leaving the default error behaviour** on `Get access list` and `Check access` (stop the execution). They are not routed to `Message to replace?`: on a button press that would edit a message for a sender who was not verified.

## Risks / Trade-offs

- [The seed holds fake administrator ids, so after import everyone is refused] -> The refusal shows the sender's id; the owner adds it to `admins`. Documented in `docs/booking.md`.
- [One more table read per update] -> Small table; accepted.
- [A stranger can trigger refusal messages without limit] -> Costs no language-model call; accepted for now.

## Migration Plan

1. The owner adds their Telegram id to `admins` in n8n (or takes it from the first refusal).
2. The owner imports `n8n/booking.workflow.json` into a new workflow and deactivates the old one.
3. Rollback: reactivate the previous workflow.
