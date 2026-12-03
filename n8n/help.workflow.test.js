/**
 * Wiring of the help commands: "/start" and "/help" of an allowed sender are answered with a fixed
 * text before the progress message and the language model; any other text goes on as a booking request.
 */
const test = require('node:test');
const assert = require('node:assert');
const wf = require('./booking.workflow.json');

const node = (name) => wf.nodes.find((n) => n.name === name);
const outputs = (name) => (wf.connections[name]?.main ?? []).map((out) => (out ?? []).map((c) => c.node));
/** Names of the nodes that lead directly into `name`. */
const sources = (name) => Object.keys(wf.connections).filter((from) => outputs(from).flat().includes(name));

const [condition] = node('Help command?').parameters.conditions.conditions;
/** The `/pattern/flags` string of the condition as a RegExp. */
const [, body, flags] = condition.rightValue.match(/^\/(.*)\/([a-z]*)$/);
const isHelp = (text) => new RegExp(body, flags).test(text);

test('the commands are checked after the text check and before the progress message', () => {
  assert.deepStrictEqual(sources('Help command?'), ['Has text?']);
  assert.deepStrictEqual(outputs('Has text?'), [['Help command?']]);
  assert.deepStrictEqual(outputs('Help command?'), [['Send help'], ['Send progress']]);
});

test('the help can be reached only through the access check and ends the run', () => {
  assert.deepStrictEqual(sources('Send help'), ['Help command?']);
  assert.deepStrictEqual(sources('Has text?'), ['Button?']);
  assert.deepStrictEqual(sources('Button?'), ['Allowed?']);
  assert.deepStrictEqual(outputs('Send help'), []);
});

test('the condition matches the message text against the pattern', () => {
  assert.strictEqual(condition.leftValue, '={{ $json.message.text }}');
  assert.strictEqual(condition.operator.operation, 'regex');
});

test('the commands match', () => {
  for (const text of ['/start', '/help', '/Help', '/start abc', '/help@clinic_bot', '/help\nще']) {
    assert.ok(isHelp(text), text);
  }
});

test('other texts are booking requests', () => {
  for (const text of ['/starting', '/helpme', 'Запиши Петренко /help', ' /start', 'start', 'help', '/cancel']) {
    assert.ok(!isHelp(text), text);
  }
});

test('the help is sent to the chat of the command and names no fixed date', () => {
  const { chatId, text } = node('Send help').parameters;
  assert.strictEqual(chatId, '={{ $json.message.chat.id }}');
  assert.match(text, /Запиши /);
  assert.doesNotMatch(text, /\d{4}-\d{2}-\d{2}|\d{1,2}\.\d{1,2}|січня|лютого|березня|квітня|травня|червня|липня|серпня|вересня|жовтня|листопада|грудня/i);
});
