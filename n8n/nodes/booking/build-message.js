// Build the Telegram message: put the draft id into the button data, pick the keyboard layout and the message to edit.
// ---- message-target.js (bundled by sync-code-nodes.js; edit the module, not this copy) ----
const { pickTarget } = (() => { const module = undefined;
/**
 * Which Telegram message the bot's final reply replaces.
 *
 * A pure function without dependencies, so the same file is bundled into the `Build message` Code
 * node (see n8n/sync-code-nodes.js) and tested locally with `node --test n8n/`. The booking logic
 * (`handleEvent`) stays free of this: the message id is workflow plumbing.
 */

/** A usable Telegram message id: a positive integer (as a number or a numeric string). */
function asMessageId(value) {
  const n = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  return Number.isInteger(n) && n > 0 ? n : null;
}

/**
 * Pick the message to edit and whether to edit it or send a new one.
 * A pressed button wins: the message that carried the button is edited. Otherwise the progress
 * message of a text request is edited. With neither (the progress message was not delivered),
 * the reply is sent as a new message.
 *
 * @param {{callbackMessageId?: *, placeholderId?: *}} ids `callbackMessageId`: `callback_query.message.message_id`
 *   of a button press; `placeholderId`: `message_id` returned by the progress message of a text request.
 * @returns {{messageId: number|null, mode: 'edit'|'send'}}
 * @example
 * pickTarget({ callbackMessageId: 41 });            // { messageId: 41, mode: 'edit' }
 * pickTarget({ placeholderId: 77 });                // { messageId: 77, mode: 'edit' }
 * pickTarget({ placeholderId: undefined });         // { messageId: null, mode: 'send' }
 */
function pickTarget({ callbackMessageId, placeholderId } = {}) {
  const messageId = asMessageId(callbackMessageId) ?? asMessageId(placeholderId);
  return { messageId, mode: messageId === null ? 'send' : 'edit' };
}

return { pickTarget }; })();
// ---- end of message-target.js ----
const d = $('Decide').first().json;
let id = null;
if (d.draft) id = d.draft.op === 'create' ? $('Insert draft').first().json.id : d.draft.id;
const buttons = d.buttons.map((row) => row.map((b) => ({ text: b.text, data: b.data.replace('{id}', String(id)) })));
let layout = 'none';
if (buttons.length === 1 && buttons[0].length === 2) layout = 'confirm';
else if (buttons.length > 1) layout = 'list' + buttons.length;
// A button press edits the message with the pressed button; a text request edits the progress message
// ("Send progress", whose output is `{ ok, result: { message_id } }`), which is missing from this run on a button press and has no id when its send failed.
const trigger = $('Telegram Trigger').first().json;
const callbackMessageId = trigger.callback_query?.message?.message_id;
let placeholderId;
if (!trigger.callback_query) {
  try { const sent = $('Send progress').first().json; placeholderId = sent.result?.message_id ?? sent.message_id; } catch (e) { placeholderId = undefined; }
}
const { messageId, mode } = pickTarget({ callbackMessageId, placeholderId });
return [{ json: { chatId: d.chatId, text: d.text, buttons, layout, messageId, mode } }];
