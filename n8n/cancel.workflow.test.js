/**
 * Wiring of a cancellation: after the decision, a row to cancel sets only the status of the "Записи" row
 * with the same number, then the log is written like for a booking.
 */
const test = require('node:test');
const assert = require('node:assert');
const wf = require('./booking.workflow.json');

const node = (name) => wf.nodes.find((n) => n.name === name);
const outputs = (name) => (wf.connections[name]?.main ?? []).map((out) => (out ?? []).map((c) => c.node));
/** Names of the nodes that lead directly into `name`. */
const sources = (name) => Object.keys(wf.connections).filter((from) => outputs(from).flat().includes(name));

test('a cancellation is looked for only when there is no appointment to append', () => {
  assert.deepStrictEqual(sources('Cancel row?'), ['Appointment row?']);
  assert.deepStrictEqual(outputs('Appointment row?'), [['Append appointment'], ['Cancel row?']]);
  assert.deepStrictEqual(outputs('Cancel row?'), [['Cancel appointment'], ['Log row?']]);
  const [condition] = node('Cancel row?').parameters.conditions.conditions;
  assert.strictEqual(condition.leftValue, '={{ $json.hasCancel }}');
  assert.strictEqual(condition.operator.operation, 'true');
});

test('the sheet is written before the log, and a failure is reported', () => {
  assert.deepStrictEqual(sources('Cancel appointment'), ['Cancel row?']);
  assert.deepStrictEqual(outputs('Cancel appointment'), [['Append log'], ['Message to replace?']]);
  assert.strictEqual(node('Cancel appointment').onError, 'continueErrorOutput');
});

test('only "Статус" of the row with the same "Номер" is written to "Записи"', () => {
  const { operation, documentId, sheetName, columns, options } = node('Cancel appointment').parameters;
  assert.strictEqual(operation, 'update');
  assert.deepStrictEqual(documentId, node('Get appointments').parameters.documentId);
  assert.strictEqual(sheetName.value, 'Записи');
  assert.deepStrictEqual(columns.matchingColumns, ['Номер']);
  assert.deepStrictEqual(columns.value, {
    'Номер': '={{ $("Decide").first().json.cancelRow["Номер"] }}',
    'Статус': '={{ $("Decide").first().json.cancelRow["Статус"] }}',
  });
  assert.strictEqual(options.cellFormat, 'RAW');
});

test('the decision hands the row to cancel to the workflow', () => {
  const code = node('Decide').parameters.jsCode;
  assert.match(code, /cancelRow: out\.cancelRow \|\| null/);
  assert.match(code, /hasCancel: Boolean\(out\.cancelRow\)/);
});

test('the language model is asked whether the message cancels', () => {
  const names = node('Extract booking').parameters.attributes.attributes.map((a) => a.name);
  assert.ok(names.includes('action'));
});
