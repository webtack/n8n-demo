// Booking decision: normalise the tables, read the sheet rows and let handleEvent decide. Writes nothing.
// `appendRow`, `cancelRow` (the status update of a cancellation) and `logRow` are null when there is nothing
// to write; the `has*` flags drive the IF nodes after this one.
// Bundled modules (see `node n8n/sync-code-nodes.js --build`); the code below the includes is this node's own.
// @include reference-data.js buildReferenceData
// @include check-appointment.js checkAppointment
// @include book-appointment.js handleEvent
const tables = {};
for (const name of ["clients","doctors","rooms","procedures","procedure_rooms","doctor_procedures","work_schedule","rules","rule_procedures","admins"]) tables[name] = $('Get ' + name).all().map((i) => i.json);
const { data } = buildReferenceData(tables);
const trigger = $('Telegram Trigger').first().json;
const now = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Kyiv' }).slice(0, 16);
const base = {
  data,
  procedures: tables.procedures,
  admins: tables.admins,
  rows: $('Get appointments').all().map((i) => i.json),
  now,
};
let ctx;
if (trigger.callback_query) {
  const cq = trigger.callback_query;
  ctx = { ...base, chatId: cq.message.chat.id, fromId: cq.from.id, callback: cq.data, draft: $('Get draft').first().json };
} else {
  ctx = { ...base, chatId: trigger.message.chat.id, fromId: trigger.message.from.id, extracted: $('Extract booking').first().json.output || {} };
}
const out = handleEvent(ctx, checkAppointment);
return [{ json: {
  chatId: out.reply.chatId,
  text: out.reply.text,
  buttons: out.reply.buttons,
  draft: out.draft,
  appendRow: out.appendRow || null,
  cancelRow: out.cancelRow || null,
  logRow: out.logRow || null,
  hasDraft: out.draft !== null,
  isCreate: out.draft !== null && out.draft.op === 'create',
  hasAppend: Boolean(out.appendRow),
  hasCancel: Boolean(out.cancelRow),
  hasLog: Boolean(out.logRow),
} }];