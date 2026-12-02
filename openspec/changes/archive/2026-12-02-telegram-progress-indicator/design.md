## Context

The booking workflow (`n8n/booking.workflow.json`) starts at `Telegram Trigger`. A text message goes `Has text?` -> `Extract booking` (language model) -> `Get clients` -> table reads -> `Get appointments` -> `Decide` -> optional writes -> `Build message` -> `Keyboard layout` -> one of eight `Send *` nodes (`Send plain`, `Send confirm`, `Send list 2` ... `Send list 8`), all `sendMessage`. A button press goes `Button?` -> `Answer Query` -> `Get draft` -> `Get clients` -> the same chain. `Build message` (`n8n/nodes/booking/build-message.js`) returns `chatId, text, buttons, layout`; `handleEvent` in `n8n/book-appointment.js` builds replies with `say(chatId, text, buttons)` and does no I/O.

## Confirmed platform rules

Read on 2026-12-02 from the Telegram Bot API page (https://core.telegram.org/bots/api) and the n8n Telegram node type definitions (version 1.2, via the n8n MCP server).

- `editMessageText` takes `chat_id` + `message_id`, `text` (1-4096 characters after entity parsing) and an optional `reply_markup` (inline keyboard). On success it returns the edited message. The n8n node (`resource: message`, `operation: editMessageText`, `messageType: message`) has `chatId`, `messageId`, `text`, `replyMarkup` (`none` / `inlineKeyboard`) and the same inline keyboard rows as `sendMessage`, so one `Edit *` node per keyboard layout is possible. It has no `appendAttribution` option (only `parse_mode` and `disable_web_page_preview`).
- `answerCallbackQuery` takes an optional `text` (0-200 characters) shown as a notification at the top of the chat; without it nothing is shown. The n8n node (`resource: callback`, `operation: answerQuery`) has `additionalFields.text`.
- Observed in execution 163 (2026-12-02): the `Send progress` node (`sendMessage`, v1.2) outputs `{ ok, result: { message_id, chat, ... } }`, so the progress message id is `result.message_id`, not a top-level `message_id`. `Build message`, `Message to replace?` and `Failure notice` read `result?.message_id ?? message_id`.
- Observed in 3.4, not stated on the Bot API page: Telegram rejects an edit whose text and keyboard are identical to the current ones ("message is not modified"), and an edit without `reply_markup` removes the old keyboard. Decision 4 (fallback) and Decision 5 (old buttons disappear) rely on these two; 3.4 checks both in Telegram and corrects this design if they do not hold.

## Expressions that read the previous node's item after `Has text?`

Checked against `n8n/nodes/booking/expressions.md` and the Code node files (task 1.2):

- `Extract booking` -> `text`: `{{ $json.message.text }}`. This is the only one; it changes to `{{ $('Telegram Trigger').item.json.message.text }}`.
- `Decide` already reads `$('Telegram Trigger')`, `$('Extract booking')`, `$('Get ...')`; `Build message` reads `$('Decide')`; the table reads and writes use `$('Decide')` or `$('Telegram Trigger')`. None of them is affected by the new node.

## Goals / Non-Goals

**Goals:**
- Visible progress for text requests and button presses, lasting until the reply arrives.
- One message per request in the chat; the reply replaces the progress message.
- A failed indicator or edit never loses the reply.

**Non-Goals:**
- Step-by-step progress text (e.g. "reading tables"); a single fixed text is used.
- A `typing` chat action or message reactions.
- Changing any booking decision, data or the appointment sheet.

## Decisions

1. **Placeholder first, in the chain.** `Has text?` -> `Send progress` (`sendMessage`, "⏳ Опрацьовую…", `onError: continueRegularOutput`) -> `Extract booking`. It is not a parallel branch because `message_id` must exist before `Build message`, and n8n runs parallel branches one after another in no guaranteed order. Cost: one Telegram call (about 0.2-0.4 s) before the model call. Alternative rejected: a parallel branch, which could not hand over the message id reliably.
2. **Downstream nodes read the trigger explicitly.** After `Send progress` the item holds Telegram's reply for the placeholder, so `Extract booking` text and any node that used the previous item's message fields read `$('Telegram Trigger').item.json.message...`; the placeholder id is read as `$('Send progress').item.json.message_id` when it exists. The affected expressions are found by reading the workflow before editing.
3. **Message id in `Build message`.** `Build message` outputs `messageId`: for a callback `callback_query.message.message_id` (the message with the buttons), for text the placeholder id, or `null` when the placeholder failed. It outputs `mode: 'edit'` when `messageId` is set, otherwise `'send'`. `handleEvent` is unchanged; the id is workflow plumbing, so the pure booking logic and its tests stay as they are. The id selection is a small tested function in `n8n/` that the node file bundles.
4. **Edit with fallback.** After `Build message` an `Edit?` check on `mode` sends `edit` items to `Edit layout` (a copy of the `Keyboard layout` switch) and the nine `Edit *` nodes (`editMessageText`, same text and keyboard as the matching `Send *` node, `onError: continueErrorOutput`); other items go to the unchanged `Keyboard layout` and `Send *` nodes. Edit nodes exist per layout because the inline keyboard rows are fixed per node. The Telegram node's error item carries only the error text, not the reply fields, so every `Edit *` error output goes to one Code node `Resend as new`, which rebuilds the reply from `Build message` with `mode: 'send'` and feeds `Keyboard layout`. A refused edit, for example "message is not modified" when the text is identical, therefore falls back to a new message. (Replaces the earlier idea of wiring each error output straight to its `Send *` node and of a first `edit` rule inside `Keyboard layout`.)
5. **Buttons.** `Answer Query` has no text (it only stops the button's loading spinner): a toast disappears within seconds and may go unnoticed. After it, `Edit progress` (`editMessageText`, `onError: continueRegularOutput`) edits the message that carried the pressed button into "⏳ Опрацьовую…" without `reply_markup`, which also removes the old keyboard and prevents a second press of the same button. The result edit then replaces that text. The ids come from `$('Telegram Trigger')`, because after `Answer Query` the item holds Telegram's answer. A refused progress edit does not stop the request.
6. **Fixed texts live in one place.** The progress and answer texts are kept in the workflow node parameters and listed in `expressions.md` by the sync script, not duplicated in code.
7. **Failure is handled inside Booking.** Nodes that can fail get `onError: continueErrorOutput`: `Get draft`, `Get clients`, `Extract booking`, the nine reference-table reads (`Get doctors`, `Get rooms`, `Get procedures`, `Get procedure_rooms`, `Get doctor_procedures`, `Get work_schedule`, `Get rules`, `Get rule_procedures`, `Get admins`), `Get appointments`, `Decide`, `Append appointment`, `Append log`, `Insert draft`, `Update draft` and `Build message`. Every error output goes to `Message to replace?` (`If`), which passes only runs that have a message id. It reads the same execution, so no API is needed: for a text request chat id from `$('Telegram Trigger')` and message id from `$('Send progress')`; for a button press `callback_query.message`. A true result goes to `Failure notice` (`editMessageText`, no keyboard, so a button message loses its buttons; text with `$execution.id` as the error number), and both branches end in `Stop and Error`, so the execution stays failed in the n8n list. Nothing to replace (no `Send progress` result) ends in `Stop and Error` without an edit. The selection of ids is a node expression listed in `expressions.md`, the notice text is a node parameter kept in a file. Rejected alternative: a separate error workflow (Error Trigger + `Get an execution` with an `n8nApi` credential), because the Error Trigger starts a new run without access to the failed run's nodes and would need the n8n REST API and saved executions.

## Risks / Trade-offs

- Placeholder and edit nodes roughly double the number of Telegram nodes (nine `Edit *` nodes beside the nine `Send *` nodes, plus `Resend as new`): accepted to keep the fallback; a later change can drop the `Send *` nodes if the edit proves reliable.
- Two Telegram behaviours are not stated on the Bot API page (identical-text edit rejected, edit without `reply_markup` clears the keyboard); they are checked in 3.4 and this design is corrected if they do not hold.
- An old button on a message that was already replaced would edit a message that no longer has buttons; Telegram then refuses the press earlier, and the fallback sends a new message in the worst case.
- Only the wired nodes are covered: a failure in a node without an error output (or in `Send *`, `Edit *`, `Resend as new` and `Failure notice` themselves) leaves the progress message on the screen; the failure is then only in the n8n execution list. The nodes listed in decision 7 cover every step between the progress message and the reply.
- After a failed button press the draft may be in any state; the notice removes the buttons and the administrator repeats the request.
- Verified live (2026-12-02): progress and in-place edit for a text request and for a button press, refusal, an already handled button, and the failure notice for a text request. Not verified live (skipped by the owner): fallback to a new message when the progress message or the edit fails, the failure notice for a button press, and "Nothing to replace"; these rest on the node wiring and the pure `pickTarget` tests.
