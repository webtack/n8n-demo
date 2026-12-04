/**
 * Wiring of a failed edit: it is tried again first; only if that does not help is the reply resent as
 * a new message, and the message that still shows the progress indicator is removed after that send.
 */
const test = require('node:test');
const assert = require('node:assert');
const wf = require('./booking.workflow.json');

const node = (name) => wf.nodes.find((n) => n.name === name);
const outputs = (name) => (wf.connections[name]?.main ?? []).map((out) => (out ?? []).map((c) => c.node));
/** The nodes that send a reply as a new message: every target of `Keyboard layout`. */
const senders = outputs('Keyboard layout').flat();

test('every reply sender leads to the resend check', () => {
  assert.strictEqual(senders.length, 9);
  for (const name of senders) assert.deepStrictEqual(outputs(name), [['Resent?']], name);
});

test('a failed send stops the run before anything is deleted', () => {
  for (const name of senders) assert.strictEqual(node(name).onError, undefined, name);
});

test('only a resent reply deletes the old message', () => {
  const [condition] = node('Resent?').parameters.conditions.conditions;
  assert.strictEqual(condition.leftValue, "={{ $('Resend as new').isExecuted }}");
  assert.strictEqual(condition.operator.operation, 'true');
  assert.deepStrictEqual(outputs('Resent?'), [['Delete progress'], []]);
});

test('the deletion targets the message that could not be edited and may be refused', () => {
  const del = node('Delete progress');
  assert.strictEqual(del.parameters.operation, 'deleteMessage');
  assert.strictEqual(del.parameters.chatId, "={{ $('Build message').first().json.chatId }}");
  assert.strictEqual(del.parameters.messageId, "={{ $('Build message').first().json.messageId }}");
  assert.strictEqual(del.onError, 'continueRegularOutput');
});

/** The nodes that edit the reply into an existing message: every target of `Edit layout`. */
const editors = outputs('Edit layout').flat();

test('a failed edit is tried three times before the error output is used', () => {
  assert.strictEqual(editors.length, 9);
  for (const name of editors) {
    const { retryOnFail, maxTries, waitBetweenTries, onError } = node(name);
    assert.deepStrictEqual({ retryOnFail, maxTries, waitBetweenTries, onError },
      { retryOnFail: true, maxTries: 3, waitBetweenTries: 1000, onError: 'continueErrorOutput' }, name);
    assert.deepStrictEqual(outputs(name), [[], ['Already edited?']], name);
  }
});

test('an edit that was already applied is not resent', () => {
  const [condition] = node('Already edited?').parameters.conditions.conditions;
  assert.strictEqual(condition.leftValue, "={{ String($json.error).includes('message is not modified') }}");
  assert.strictEqual(condition.operator.operation, 'true');
  assert.deepStrictEqual(outputs('Already edited?'), [[], ['Resend as new']]);
});

// Acknowledging a button press is cosmetic: a dropped connection there must not lose the press.
test('a failed acknowledgement of a button press does not stop it', () => {
  assert.strictEqual(node('Answer Query').onError, 'continueRegularOutput');
  assert.deepStrictEqual(outputs('Answer Query'), [['Edit progress']]);
});
