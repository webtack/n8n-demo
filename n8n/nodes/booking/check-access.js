// Access gate: decide whether the sender may use the bot. Passes the trigger item through with an `access` object.
// ---- access.js (bundled by sync-code-nodes.js; edit the module, not this copy) ----
const { checkAccess } = (() => { const module = undefined;
/**
 * Who may use the booking bot: the sender of a Telegram update against the rows of the `admins` table.
 * Pure: used by the `Check access` node of the booking workflow before anything else happens.
 */

/** Whether the `active` flag of a row is on: boolean true or the text "так" / "true" (as in reference-data.js). */
function isOn(value) {
  return value === true || ['так', 'true'].includes(String(value ?? '').trim().toLowerCase());
}

/**
 * Decide whether the sender of a Telegram update may use the bot.
 * The sender is the person who sent the message or pressed the button, never the chat.
 *
 * @param {object} update The Telegram update: `message` ({from, chat}) or `callback_query` ({from, message: {chat}}).
 * @param {object[]} adminRows Rows of the table `admins` ({name, telegram_id, active}); empty objects are ignored.
 * @returns {{allowed: boolean, userId: *, chatId: *, isButton: boolean}} `allowed` is true only when an active row
 *   has the sender's id; an update without a sender id is not allowed.
 * @example
 * checkAccess({ message: { from: { id: 7 }, chat: { id: 7 } } }, [{ name: 'А', telegram_id: 7, active: true }]);
 * // { allowed: true, userId: 7, chatId: 7, isButton: false }
 */
function checkAccess(update, adminRows) {
  const isButton = Boolean(update?.callback_query);
  const event = isButton ? update.callback_query : update?.message;
  const userId = event?.from?.id;
  const chatId = isButton ? event.message?.chat?.id : event?.chat?.id;
  const allowed = userId !== undefined && userId !== null
    && (adminRows || []).some((row) => isOn(row.active) && String(row.telegram_id ?? '').trim() === String(userId));
  return { allowed, userId, chatId, isButton };
}

return { checkAccess }; })();
// ---- end of access.js ----
const update = $('Telegram Trigger').first().json;
const access = checkAccess(update, $('Get access list').all().map((i) => i.json));
return [{ json: { ...update, access }, pairedItem: { item: 0 } }];
