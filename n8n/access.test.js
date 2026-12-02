const test = require('node:test');
const assert = require('node:assert');
const { checkAccess } = require('./access');
const { buildReferenceData } = require('./reference-data');

const admin = (over) => ({ name: 'Тест Адмін А', telegram_id: 1000001, active: true, ...over });
const message = (id, chat = id) => ({ message: { from: { id }, chat: { id: chat }, text: 'привіт' } });
const press = (id, chat) => ({ callback_query: { id: 'q', from: { id }, message: { chat: { id: chat }, message_id: 5 }, data: 'yes:1' } });

test('an active administrator is allowed', () => {
  assert.deepStrictEqual(checkAccess(message(1000001), [admin()]), { allowed: true, userId: 1000001, chatId: 1000001, isButton: false });
});

test('unknown, inactive, unset and an empty list are refused', () => {
  assert.strictEqual(checkAccess(message(5), [admin()]).allowed, false);
  assert.strictEqual(checkAccess(message(1000001), [admin({ active: false })]).allowed, false);
  assert.strictEqual(checkAccess(message(1000001), [admin({ active: null })]).allowed, false);
  assert.strictEqual(checkAccess(message(1000001), []).allowed, false);
  assert.strictEqual(checkAccess(message(1000001), [{}]).allowed, false);
});

test('one active record among several for the same id is enough', () => {
  assert.strictEqual(checkAccess(message(1000001), [admin({ active: false }), admin()]).allowed, true);
});

test('number and text ids match', () => {
  assert.strictEqual(checkAccess(message(1000001), [admin({ telegram_id: '1000001' })]).allowed, true);
});

test('the active flag is read as in reference-data.js', () => {
  for (const active of [true, 'так', 'Так', 'true', false, 'ні', '', null, 1]) {
    const row = { last_name: 'А', first_name: 'Б', phone: '1', active };
    const offered = buildReferenceData({ clients: [row] }).data.clients.length === 1;
    assert.strictEqual(checkAccess(message(1000001), [admin({ active })]).allowed, offered, `active = ${active}`);
  }
});

test('a button press is judged by who pressed it, not by the chat', () => {
  assert.deepStrictEqual(checkAccess(press(5, 1000001), [admin()]), { allowed: false, userId: 5, chatId: 1000001, isButton: true });
  assert.strictEqual(checkAccess(press(1000001, -100), [admin()]).allowed, true);
});

test('an update without a sender is refused', () => {
  assert.strictEqual(checkAccess({ message: { chat: { id: 1 } } }, [admin({ telegram_id: undefined })]).allowed, false);
  assert.strictEqual(checkAccess({}, [admin()]).allowed, false);
});
