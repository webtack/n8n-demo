// All ids in this file are fictional.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { parseEnv } = require('util');
const { VARIABLES, fill, strip, findIdentifiers, exportNames, buildLocal, stripFile } = require('./workflow-ids.js');

const link = 'https://docs.google.com/spreadsheets/d/fake-sheet-id/edit';

/** An export as n8n downloads it. */
const downloaded = () => ({
  name: 'Fake',
  nodes: [
    {
      name: 'Get clients',
      parameters: {
        operation: 'get',
        dataTableId: { __rl: true, mode: 'list', value: 'fakeTable1', cachedResultName: 'clients', cachedResultUrl: '/projects/p/datatables/fakeTable1' },
      },
    },
    {
      name: 'Append',
      parameters: {
        documentId: { __rl: true, mode: 'url', value: link, cachedResultName: 'Fake sheet', cachedResultUrl: link },
        sheetName: { __rl: true, mode: 'list', value: 0, cachedResultName: 'Log', cachedResultUrl: `${link}#gid=0` },
      },
      credentials: { googleApi: { id: 'fakeCred1', name: 'Google account' } },
    },
  ],
  connections: { 'Get clients': { main: [[{ node: 'Append', type: 'main', index: 0 }]] } },
  settings: { executionOrder: 'v1' },
  meta: { instanceId: 'fakeInstance', templateCredsSetupCompleted: true },
});

const env = {
  N8N_TABLE_CLIENTS: 'fakeTable1',
  N8N_SPREADSHEET_ID: 'fake-sheet-id',
  N8N_CREDENTIAL_GOOGLE: 'fakeCred1',
};

const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'workflow-ids-'));

test('strip replaces ids with placeholders and removes the links', () => {
  const input = downloaded();
  const out = strip(input);
  assert.deepStrictEqual(input, downloaded(), 'input unchanged');
  assert.strictEqual(out.nodes[0].parameters.dataTableId.value, 'REPLACE_WITH_YOUR_CLIENTS_TABLE');
  assert.strictEqual(out.nodes[0].parameters.dataTableId.cachedResultName, 'clients');
  assert.deepStrictEqual(out.nodes[1].parameters.documentId, { __rl: true, mode: 'id', value: 'REPLACE_WITH_YOUR_SPREADSHEET_ID' });
  assert.deepStrictEqual(out.nodes[1].parameters.sheetName, { __rl: true, mode: 'list', value: 0, cachedResultName: 'Log' });
  assert.deepStrictEqual(out.nodes[1].credentials.googleApi, { id: 'REPLACE_WITH_YOUR_GOOGLE_CREDENTIAL', name: 'Google account' });
  assert.deepStrictEqual(findIdentifiers(out), []);
  assert.deepStrictEqual(out.connections, input.connections);
  assert.deepStrictEqual(out.settings, input.settings);
  assert.deepStrictEqual(out.meta, { templateCredsSetupCompleted: true });
  assert.doesNotMatch(JSON.stringify(out), /fake-sheet-id|fakeTable1|fakeCred1/);
});

test('strip names the node of an unrecognised table or credential and writes no file', () => {
  const input = downloaded();
  input.nodes[0].parameters.dataTableId.cachedResultName = 'invoices';
  input.nodes[1].credentials = { slackApi: { id: 'fakeCred2' } };
  const dir = tempDir();
  fs.writeFileSync(path.join(dir, 'in.json'), JSON.stringify(input));
  assert.throws(() => stripFile(path.join(dir, 'in.json'), 'fake', dir), /Get clients.*invoices[\s\S]*Append.*slackApi/);
  assert.deepStrictEqual(fs.readdirSync(dir), ['in.json']);
});

test('fill puts the values in place of the placeholders', () => {
  const out = fill({ a: strip(downloaded()) }, env).a;
  assert.strictEqual(out.nodes[0].parameters.dataTableId.value, 'fakeTable1');
  assert.strictEqual(out.nodes[1].parameters.documentId.value, 'fake-sheet-id');
  assert.strictEqual(out.nodes[1].credentials.googleApi.id, 'fakeCred1');
  assert.doesNotMatch(JSON.stringify(out), /REPLACE_WITH_YOUR_/);
});

test('the build reports all missing variables and writes nothing', () => {
  const dir = tempDir();
  fs.writeFileSync(path.join(dir, 'a.workflow.json'), JSON.stringify(strip(downloaded())));
  fs.writeFileSync(path.join(dir, 'b.workflow.json'), JSON.stringify({ nodes: [] }));
  assert.throws(
    () => buildLocal(dir, { N8N_TABLE_CLIENTS: 'fakeTable1', N8N_SPREADSHEET_ID: '' }),
    /N8N_CREDENTIAL_GOOGLE, N8N_SPREADSHEET_ID$/,
  );
  assert.deepStrictEqual(fs.readdirSync(dir).sort(), ['a.workflow.json', 'b.workflow.json']);
});

test('the build writes a local file per export and leaves the exports as they were', () => {
  const dir = tempDir();
  const committed = JSON.stringify(strip(downloaded()));
  fs.writeFileSync(path.join(dir, 'a.workflow.json'), committed);
  buildLocal(dir, env);
  buildLocal(dir, env); // a generated file is not taken for an export
  assert.deepStrictEqual(fs.readdirSync(dir).sort(), ['a.workflow.json', 'a.workflow.local.json']);
  assert.strictEqual(fs.readFileSync(path.join(dir, 'a.workflow.json'), 'utf8'), committed);
});

test('the committed exports hold no instance identifiers', () => {
  const names = exportNames(__dirname);
  assert.ok(names.includes('booking.workflow.json'));
  const problems = names.flatMap((name) => findIdentifiers(require(path.join(__dirname, name))).map((p) => `${name}: ${p}`));
  assert.deepStrictEqual(problems, []);
});

test('every placeholder of the committed exports has a variable listed in .env.example', () => {
  const example = parseEnv(fs.readFileSync(path.join(__dirname, '..', '.env.example'), 'utf8'));
  for (const name of exportNames(__dirname)) {
    const used = JSON.stringify(require(path.join(__dirname, name))).match(/"REPLACE_WITH_YOUR_\w+"/g) ?? [];
    for (const placeholder of used.map((s) => s.slice(1, -1))) {
      assert.ok(VARIABLES.get(placeholder) in example, `${name}: ${placeholder} has no variable in .env.example`);
    }
  }
});
