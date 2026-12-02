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

if (typeof module !== 'undefined') module.exports = { pickTarget };
