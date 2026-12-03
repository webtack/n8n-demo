# Design

## Context

In `n8n/booking.workflow.json` every `Edit *` node has an error output to `Resend as new`, which feeds `Keyboard layout` and the nine `Send *` nodes. The `Send *` nodes have no outgoing connections. `Build message` holds `chatId` and `messageId` of the message that was to be edited. The same `Send *` nodes also serve replies that never had a message to edit.

Telegram Bot API, `deleteMessage` (https://core.telegram.org/bots/api#deletemessage, read 2026-12-03): a bot can delete its own messages, but only those sent less than 48 hours ago. The n8n Telegram node 1.2 has `resource: message`, `operation: deleteMessage` with `chatId` and `messageId`. n8n expressions offer `$("<node>").isExecuted`.

## Goals / Non-Goals

**Goals:** update the existing message in spite of a passing failure; leave one message in the chat when it cannot be updated.

**Non-Goals:** retrying a send; covering a failure of `Failure notice` or of a `Send *` node; changing why edits fail.

## Decisions

1. **Delete after sending.** All nine `Send *` nodes connect to an `If` node `Resent?` (`{{ $('Resend as new').isExecuted }}`), whose true output goes to `Delete progress`. Deleting only after a successful send means a failed send never leaves the chat empty. Deleting before the send was rejected for that reason.
2. **Ids from `Build message`.** `Delete progress` reads `$('Build message').first().json.chatId` and `.messageId`, because the item after a `Send *` node is Telegram's reply about the new message.
3. **A refused deletion is ignored** (`onError: continueRegularOutput`), for example for a button message older than 48 hours.
4. **Retry the edit first.** The nine `Edit *` reply nodes get `retryOnFail`, `maxTries: 3`, `waitBetweenTries: 1000`. n8n also retries a node whose failure goes to the error output (`packages/core/src/execution-engine/workflow-execute.ts` on `master`, `checkFailure`, read 2026-12-03; not confirmed for the owner's n8n version). A permanent refusal is retried too, which delays that reply by about 2 s.
5. **"message is not modified" counts as done.** If the connection closed after Telegram had applied the edit, the next attempt is refused with this text. An `If` node `Already edited?` between the error outputs and `Resend as new` ends the run on it (`$json.error` holds Telegram's description).

## Risks / Trade-offs

- [A pressed-button message older than 48 hours cannot be deleted] -> It stays; accepted.
- [The cause of the closed connection is not known] -> The retry may not always help; the resend and delete path remains.
- [The "message is not modified" case cannot be provoked from outside] -> Covered by the wiring test only.
- [The failure path is hard to reproduce] -> The owner breaks one `Edit *` node on purpose for a single request and then restores it.

## Migration Plan

The owner imports the workflow on an emptied canvas. Rollback: import the previous export.
