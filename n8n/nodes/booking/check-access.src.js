// Access gate: decide whether the sender may use the bot. Passes the trigger item through with an `access` object.
// @include access.js checkAccess
const update = $('Telegram Trigger').first().json;
const access = checkAccess(update, $('Get access list').all().map((i) => i.json));
return [{ json: { ...update, access }, pairedItem: { item: 0 } }];
