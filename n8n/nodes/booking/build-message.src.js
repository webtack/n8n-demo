// Build the Telegram message: put the draft id into the button data, pick the keyboard layout and the message to edit.
// @include message-target.js pickTarget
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
