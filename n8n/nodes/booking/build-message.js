// Build the Telegram message: put the draft id into the button data and pick the keyboard layout.
const d = $('Decide').first().json;
let id = null;
if (d.draft) id = d.draft.op === 'create' ? $('Insert draft').first().json.id : d.draft.id;
const buttons = d.buttons.map((row) => row.map((b) => ({ text: b.text, data: b.data.replace('{id}', String(id)) })));
let layout = 'none';
if (buttons.length === 1 && buttons[0].length === 2) layout = 'confirm';
else if (buttons.length > 1) layout = 'list' + buttons.length;
return [{ json: { chatId: d.chatId, text: d.text, buttons, layout } }];