const test = require('node:test');
const assert = require('node:assert');
const wf = require('./booking.workflow.json');

const next = (name) => (wf.connections[name]?.main ?? []).flat().filter(Boolean).map((c) => c.node);
const reachable = (start) => {
  const seen = new Set();
  const queue = [...start];
  while (queue.length) {
    const name = queue.shift();
    if (seen.has(name)) continue;
    seen.add(name);
    queue.push(...next(name));
  }
  return [...seen];
};

test('every update goes through the access gate first', () => {
  assert.deepStrictEqual(next('Telegram Trigger'), ['Get access list']);
  assert.deepStrictEqual(next('Get access list'), ['Check access']);
  assert.deepStrictEqual(next('Check access'), ['Allowed?']);
  assert.deepStrictEqual(wf.connections['Allowed?'].main[0].map((c) => c.node), ['Button?']);
});

test('the refusal branch only answers the press and sends the refusal', () => {
  const refused = wf.connections['Allowed?'].main[1].map((c) => c.node);
  assert.deepStrictEqual(reachable(refused).sort(), ['Answer refused query', 'Refused button?', 'Send refusal']);
});

test('a failed read of the allow-list stops the execution', () => {
  for (const name of ['Get access list', 'Check access']) {
    assert.strictEqual(wf.nodes.find((n) => n.name === name).onError, undefined, name);
  }
});
