// Tests of handleEvent: the whole booking conversation on the fictional seed data, no I/O.
// Scenarios: openspec change book-at-given-time (appointment-booking).
// Run: node --test n8n/book-appointment.flow.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const seed = require('./seed/reference-data.seed.json');
const { buildReferenceData } = require('./reference-data.js');
const { checkAppointment } = require('./check-appointment.js');
const { handleEvent, toAppointmentRow } = require('./book-appointment.js');

const NOW = '2026-12-01 10:00';
const MON = '2026-12-07'; // a Monday
const IVAN1 = 'Іваненко Іван · +380 50 000 00 01';

/** Base context; `rows` are rows of the sheet "Записи". */
function ctx(extra = {}) {
  const { data } = buildReferenceData(JSON.parse(JSON.stringify(seed)));
  return { chatId: 100, fromId: 1000001, data, procedures: seed.procedures, admins: seed.admins, rows: [], now: NOW, ...extra };
}

/** Extracted fields of a message, defaults to a massage for Петренко. */
function ask(o = {}) {
  return { extracted: { client_name: 'Петренко', procedure: 'Масаж', date: MON, time: '15:00', ...o } };
}

/** Simulates the workflow storing a draft: returns the draft row as `drafts` would hold it. */
function stored(out, id = 7) {
  return { id, status: out.draft.status, text: out.draft.text, payload: out.draft.payload };
}

/**
 * A sheet row as the bot writes it. `o` overrides the fields of toAppointmentRow (number, doctor, room...);
 * `raw` overrides sheet cells by their Ukrainian header, e.g. to break a row by hand.
 */
function sheetRow(o = {}, raw = {}) {
  return {
    ...toAppointmentRow({
      number: 1, date: MON, start: '15:00', end: '16:00', doctor: 'Коваль', room: 'Кабінет 1', client: IVAN1,
      procedure: 'Масаж', price: 800, creator: 'А', now: NOW, ...o,
    }),
    ...raw,
  };
}

test('missing field: lists what is missing, no draft', () => {
  const out = handleEvent(ctx(ask({ time: '' })), checkAppointment);
  assert.equal(out.draft, null);
  assert.match(out.reply.text, /Не вистачає: час/);
  assert.deepEqual(out.reply.buttons, []);
});

test('unknown procedure and time in the past are reported', () => {
  assert.match(handleEvent(ctx(ask({ procedure: 'Танці' })), checkAppointment).reply.text, /не знайдено/);
  assert.match(handleEvent(ctx(ask({ date: '2026-11-30' })), checkAppointment).reply.text, /минув/);
});

test('client not found: no draft and no client is created', () => {
  const out = handleEvent(ctx(ask({ client_name: 'Невідомий' })), checkAppointment);
  assert.equal(out.draft, null);
  assert.match(out.reply.text, /не знайдено/);
  assert.equal(out.appendRow, undefined);
});

test('namesakes: one button per client with the phone, nothing written', () => {
  const out = handleEvent(ctx(ask({ client_name: 'Іваненко' })), checkAppointment);
  assert.equal(out.draft.op, 'create');
  assert.equal(out.reply.buttons.length, 2);
  assert.match(out.reply.buttons[0][0].text, /\+380 50 000 00 01/);
  assert.equal(out.reply.buttons[0][0].data, 'cl:{id}:0');
  assert.equal(out.appendRow, undefined);
});

test('one client, several options: up to 3 buttons, then confirmation after a pick', () => {
  const out = handleEvent(ctx(ask()), checkAppointment);
  assert.equal(out.draft.op, 'create');
  assert.match(out.reply.text, /Оберіть варіант/);
  assert.equal(out.reply.buttons.length, 3);
  assert.equal(out.reply.buttons[0][0].text, 'Коваль, Кабінет 1');

  const pick = handleEvent(ctx({ callback: 'op:7:1', draft: stored(out) }), checkAppointment);
  assert.equal(pick.draft.op, 'update');
  assert.match(pick.reply.text, /Підтвердити запис\?/);
  assert.match(pick.reply.text, /Лікар: Коваль, Кабінет 2/);
  assert.match(pick.reply.text, /Ціна: 800 грн/);
  assert.deepEqual(pick.reply.buttons[0].map((b) => b.data), ['yes:{id}', 'no:{id}']);
});

test('one option goes straight to the confirmation', () => {
  const out = handleEvent(ctx({ ...ask({ doctor: 'Коваль' }), rows: [sheetRow({ number: 1, doctor: 'Бондар', room: 'Кабінет 2' })] }), checkAppointment);
  assert.match(out.reply.text, /Підтвердити запис\?/);
  assert.match(out.reply.text, /Коваль, Кабінет 1/);
});

test('named doctor outside working hours: reason, no draft, no substitute', () => {
  const out = handleEvent(ctx(ask({ doctor: 'Коваль', time: '19:00' })), checkAppointment);
  assert.equal(out.draft, null);
  assert.match(out.reply.text, /поза графіком роботи лікаря/);
  assert.deepEqual(out.reply.buttons, []);
});

test('duration override is used for the end time', () => {
  const out = handleEvent(ctx(ask({ procedure: 'Консультація', duration_min: 20, doctor: 'Коваль' })), checkAppointment);
  assert.match(out.reply.text, /15:00-15:20/);
});

test('client pick continues to the options', () => {
  const first = handleEvent(ctx(ask({ client_name: 'Іваненко' })), checkAppointment);
  const out = handleEvent(ctx({ callback: 'cl:7:1', draft: stored(first) }), checkAppointment);
  assert.equal(out.draft.op, 'update');
  assert.match(JSON.parse(out.draft.payload).client, /\+380 67 000 00 02/);
  assert.match(out.reply.text, /Оберіть варіант/);
});

/** A draft at the confirmation step for Коваль, Кабінет 1. */
function confirmDraft() {
  const first = handleEvent(ctx(ask()), checkAppointment);
  const pick = handleEvent(ctx({ callback: 'op:7:0', draft: stored(first) }), checkAppointment);
  return stored(pick);
}

test('"Так": second check passes, row and log are produced with number, price and status', () => {
  const out = handleEvent(ctx({ callback: 'yes:7', draft: confirmDraft(), rows: [sheetRow({ number: 12, doctor: 'Шевчук', procedure: 'Пілінг', room: 'Кабінет 3' })] }), checkAppointment);
  assert.equal(out.draft.status, 'confirmed');
  assert.equal(out.appendRow['Номер'], 13);
  assert.equal(out.appendRow['Ціна'], 800);
  assert.equal(out.appendRow['Статус'], 'Підтверджено');
  assert.equal(out.appendRow['Створив'], 'Тест Адмін А');
  assert.equal(out.logRow['Дія'], 'Створено');
  assert.match(out.reply.text, /Запис №13/);
});

test('"Так" when the slot was taken meanwhile: nothing appended, refusal logged', () => {
  const taken = sheetRow({ number: 5, doctor: 'Бондар', room: 'Кабінет 1' });
  const out = handleEvent(ctx({ callback: 'yes:7', draft: confirmDraft(), rows: [taken] }), checkAppointment);
  assert.equal(out.appendRow, undefined);
  assert.equal(out.draft.status, 'refused');
  assert.equal(out.logRow['Дія'], 'Відхилено');
  assert.match(out.reply.text, /місце вже недоступне/);
});

test('"Ні": cancelled without writing', () => {
  const out = handleEvent(ctx({ callback: 'no:7', draft: confirmDraft() }), checkAppointment);
  assert.equal(out.draft.status, 'cancelled');
  assert.equal(out.appendRow, undefined);
  assert.match(out.reply.text, /скасовано/);
});

test('a second press on a handled draft writes nothing', () => {
  const handled = { ...confirmDraft(), status: 'confirmed' };
  const out = handleEvent(ctx({ callback: 'yes:7', draft: handled }), checkAppointment);
  assert.equal(out.draft, null);
  assert.equal(out.appendRow, undefined);
  assert.match(out.reply.text, /уже оброблено \(статус: confirmed\)/);
});

test('missing draft and stale buttons', () => {
  assert.match(handleEvent(ctx({ callback: 'yes:7', draft: undefined }), checkAppointment).reply.text, /Чернетку не знайдено/);
  assert.match(handleEvent(ctx({ callback: 'op:7:0', draft: confirmDraft() }), checkAppointment).reply.text, /не актуальна/);
  assert.match(handleEvent(ctx({ callback: 'zzz', draft: confirmDraft() }), checkAppointment).reply.text, /Невідома кнопка/);
});

test('an unreadable row on the requested date blocks booking and names the row', () => {
  const broken = sheetRow({}, { 'Початок': 'зранку' });
  const asked = handleEvent(ctx({ ...ask(), rows: [broken] }), checkAppointment);
  assert.equal(asked.draft, null);
  assert.match(asked.reply.text, /Рядок 2/);
  const confirmed = handleEvent(ctx({ callback: 'yes:7', draft: confirmDraft(), rows: [broken] }), checkAppointment);
  assert.equal(confirmed.appendRow, undefined);
  assert.match(confirmed.reply.text, /Рядок 2/);
});

test('creator falls back to the Telegram id when the administrator is unknown', () => {
  const out = handleEvent(ctx({ callback: 'yes:7', draft: confirmDraft(), fromId: 555 }), checkAppointment);
  assert.equal(out.appendRow['Створив'], '555');
});
