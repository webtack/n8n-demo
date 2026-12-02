const test = require('node:test');
const assert = require('node:assert');
const { CODE_NODES, findDifferences } = require('./sync-code-nodes');

test('every Code node of the workflow exports has a file identical to its code', () => {
  assert.deepStrictEqual(findDifferences(), []);
});

test('every Code node of the workflow exports is listed', () => {
  const fs = require('fs');
  const path = require('path');
  const listed = new Set(CODE_NODES.map((c) => `${c.workflow}:${c.node}`));
  for (const f of fs.readdirSync(__dirname).filter((x) => x.endsWith('.workflow.json'))) {
    const wf = JSON.parse(fs.readFileSync(path.join(__dirname, f), 'utf8'));
    for (const n of wf.nodes.filter((x) => x.type.endsWith('.code'))) {
      assert.ok(listed.has(`${f.replace('.workflow.json', '')}:${n.name}`), `${f}: "${n.name}" is not in CODE_NODES`);
    }
  }
});
