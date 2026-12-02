// Tests of pickTarget: which message the final reply replaces (spec appointment-booking, "Progress indicator").
// Run: node --test n8n/message-target.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { pickTarget } = require('./message-target.js');

test('text request with a progress message edits that message', () => {
  assert.deepEqual(pickTarget({ placeholderId: 77 }), { messageId: 77, mode: 'edit' });
});

test('button press edits the message that carried the button', () => {
  assert.deepEqual(pickTarget({ callbackMessageId: 41 }), { messageId: 41, mode: 'edit' });
});

test('the pressed button wins over a stale progress id', () => {
  assert.deepEqual(pickTarget({ callbackMessageId: 41, placeholderId: 77 }), { messageId: 41, mode: 'edit' });
});

test('failed progress message (no id) sends a new message', () => {
  assert.deepEqual(pickTarget({ placeholderId: undefined }), { messageId: null, mode: 'send' });
  assert.deepEqual(pickTarget({ placeholderId: null }), { messageId: null, mode: 'send' });
  assert.deepEqual(pickTarget(), { messageId: null, mode: 'send' });
});

test('an id that is not a positive integer is ignored', () => {
  for (const bad of [0, -3, 1.5, 'abc', '', NaN, {}]) {
    assert.deepEqual(pickTarget({ placeholderId: bad }), { messageId: null, mode: 'send' });
  }
});

test('a numeric string id is accepted as a number', () => {
  assert.deepEqual(pickTarget({ placeholderId: '77' }), { messageId: 77, mode: 'edit' });
});
