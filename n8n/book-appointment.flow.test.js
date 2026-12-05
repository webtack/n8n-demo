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
  const out = handleEvent(ctx(ask({ date: '' })), checkAppointment);
  assert.equal(out.draft, null);
  assert.match(out.reply.text, /Не вистачає: дата/);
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

// ---- search for free time (capability free-slot-search) ----

/** A request without a time. */
const search = (o = {}) => ask({ time: '', ...o });
const run = (extra) => handleEvent(ctx(extra), checkAppointment);
const labels = (out) => out.reply.buttons.map((r) => r[0].text);
/** Press a button of the reply stored in `out`; `extra` overrides the context. */
const press = (out, callback, extra = {}) => run({ callback, draft: stored(out), ...extra });

test('search: without a hint the parts of the day are asked, nothing written', () => {
  const out = run(search());
  assert.equal(out.draft.op, 'create');
  assert.match(out.reply.text, /^Коли зручно\?\nКлієнт: Петренко/);
  assert.match(out.reply.text, /Дата: 2026-12-07\n/);
  assert.deepEqual(labels(out), ['Зранку', 'Після обіду', 'Ввечері']);
  assert.deepEqual(out.reply.buttons.map((r) => r[0].data), ['pd:{id}:0', 'pd:{id}:1', 'pd:{id}:2']);
  assert.equal(out.appendRow, undefined);
  assert.equal(out.logRow, undefined);
});

test('search: only the parts with free time are shown', () => {
  const morningBusy = [sheetRow({ doctor: 'Коваль', start: '09:00', end: '12:00' })];
  const out = run({ ...search({ doctor: 'Коваль' }), rows: morningBusy });
  assert.deepEqual(labels(out), ['Після обіду', 'Ввечері']);
});

test('search: one part only offers its slots without asking', () => {
  const out = run({ ...search({ doctor: 'Коваль' }), rows: [sheetRow({ start: '09:00', end: '17:00' })] });
  // Коваль works until 18:00, so the evening has one slot: straight to the confirmation.
  assert.match(out.reply.text, /Підтвердити запис\?/);
  assert.match(out.reply.text, /Дата: 2026-12-07, 17:00-18:00/);
  assert.equal(JSON.parse(out.draft.payload).stage, 'confirm');
  const several = run({ ...search({ procedure: 'Консультація', doctor: 'Коваль' }), rows: [sheetRow({ start: '09:00', end: '17:00' })] });
  assert.match(several.reply.text, /^Оберіть час:/);
  assert.deepEqual(labels(several), ['17:00 · Коваль, Кабінет 1', '17:30 · Коваль, Кабінет 1']);
});

test('search: a chosen part is searched with the rows of that moment, then a slot is booked', () => {
  const asked = run(search());
  const meanwhile = [sheetRow({ number: 4, doctor: 'Коваль', start: '12:00', end: '13:00' })];
  const offered = press(asked, 'pd:7:1', { rows: meanwhile });
  assert.equal(offered.draft.op, 'update');
  assert.match(offered.reply.text, /^Оберіть час:/);
  assert.equal(labels(offered)[0], '12:00 · Бондар, Кабінет 2');
  assert.equal(offered.reply.buttons[0][0].data, 'op:{id}:0');

  const confirm = press(offered, 'op:7:1');
  assert.match(confirm.reply.text, /Підтвердити запис\?/);
  assert.match(confirm.reply.text, /Дата: 2026-12-07, 13:00-14:00/);
  assert.match(confirm.draft.text, /2026-12-07 13:00/);

  const done = press(confirm, 'yes:7');
  assert.equal(done.draft.status, 'confirmed');
  assert.deepEqual(['Дата', 'Початок', 'Кінець', 'Ціна'].map((c) => done.appendRow[c]), [MON, '13:00', '14:00', 800]);
  assert.equal(done.logRow['Дія'], 'Створено');
});

test('search: hints in the message skip the question', () => {
  const evening = run(search({ day_part: 'evening' }));
  assert.match(evening.reply.text, /^Оберіть час:/);
  assert.ok(labels(evening).every((t) => t >= '17:00'));
  assert.match(labels(run(search({ after_time: '16:00' })))[0], /^16:00 /);
  assert.match(labels(run(search({ before_time: '14:00' }))).at(-1), /^13:00 /);
  assert.deepEqual(labels(run(search({ day_part: 'noon' }))), ['Зранку', 'Після обіду', 'Ввечері']);
});

test('search: hints are ignored when a time is given', () => {
  assert.match(run(ask({ day_part: 'morning', before_time: '10:00' })).reply.text, /15:00-16:00/);
});

test('search: without a day the buttons show the weekday and date, and the slot sets the date', () => {
  const out = run(search({ date: '', day_part: 'evening' }));
  assert.doesNotMatch(out.reply.text, /Дата:/);
  assert.equal(labels(out).length, 8);
  assert.match(labels(out)[0], /^[А-Я][а-я] \d\d\.\d\d 17:00 · /u);
  assert.doesNotMatch(out.draft.text, /  |, ,/);
  const confirm = press(out, 'op:7:0');
  assert.match(confirm.reply.text, /Дата: 2026-12-0\d, 17:00-18:00/);
});

test('search: unknown client, past day', () => {
  const unknown = run(search({ client_name: 'Невідомий' }));
  assert.equal(unknown.draft, null);
  assert.match(unknown.reply.text, /не знайдено/);
  assert.match(run(search({ date: '2026-11-30' })).reply.text, /Цей час уже минув/);
});

test('search: namesakes are asked first, then the search continues', () => {
  const first = run(search({ client_name: 'Іваненко', date: '' }));
  assert.match(first.reply.text, /Кого саме\?/);
  const out = press(first, 'cl:7:1');
  assert.equal(out.draft.op, 'update');
  assert.match(out.reply.text, /^Коли зручно\?\nКлієнт: Іваненко Іван · \+380 67 000 00 02/);
});

test('search: nothing free, with and without a cause', () => {
  const offDay = run(search({ doctor: 'Коваль', date: '2026-12-06' }));
  assert.equal(offDay.draft, null);
  assert.match(offDay.reply.text, /^Вільного часу немає/);
  assert.match(offDay.reply.text, /поза графіком роботи лікаря/);
  assert.deepEqual(offDay.reply.buttons, []);
  const booked = run({ ...search({ doctor: 'Коваль' }), rows: [sheetRow({ start: '09:00', end: '18:00' })] });
  assert.match(booked.reply.text, /^Вільного часу немає/);
  assert.doesNotMatch(booked.reply.text, /Помилка/);
  assert.match(run(search({ doctor: 'Невідомий' })).reply.text, /немає в списку або він неактивний/);
  assert.match(run(search({ doctor: 'Шевчук' })).reply.text, /^Вільного часу немає[\s\S]*лікар не виконує цю процедуру$/);
});

test('search: nothing left after the part is chosen cancels the draft', () => {
  const asked = run(search({ doctor: 'Коваль' }));
  const out = press(asked, 'pd:7:0', { rows: [sheetRow({ start: '09:00', end: '18:00' })] });
  assert.equal(out.draft.status, 'cancelled');
  assert.match(out.reply.text, /^Вільного часу немає/);
});

test('search: a found slot taken meanwhile is refused and logged', () => {
  const offered = run(search({ doctor: 'Коваль', day_part: 'morning' }));
  const confirm = press(offered, 'op:7:0');
  const out = press(confirm, 'yes:7', { rows: [sheetRow({ start: '09:00', end: '10:00' })] });
  assert.equal(out.appendRow, undefined);
  assert.equal(out.draft.status, 'refused');
  assert.equal(out.logRow['Дія'], 'Відхилено');
});

test('search: stale and unknown buttons change nothing', () => {
  const asked = run(search());
  const offered = press(asked, 'pd:7:0');
  for (const [from, callback] of [[offered, 'pd:7:0'], [asked, 'op:7:0'], [asked, 'pd:7:9'], [offered, 'op:7:99']]) {
    const out = press(from, callback);
    assert.equal(out.draft, null);
    assert.match(out.reply.text, /не актуальна/);
  }
  const handled = { ...stored(asked), status: 'cancelled' };
  assert.match(run({ callback: 'pd:7:0', draft: handled }).reply.text, /уже оброблено/);
});

test('search: an unreadable row names the row and offers nothing', () => {
  const broken = [sheetRow({}, { 'Початок': 'зранку' })];
  const out = run({ ...search(), rows: broken });
  assert.equal(out.draft, null);
  assert.match(out.reply.text, /2026-12-07: Рядок 2/);
  assert.deepEqual(out.reply.buttons, []);
  const later = press(run(search()), 'pd:7:0', { rows: broken });
  assert.equal(later.draft, null);
  assert.match(later.reply.text, /Рядок 2/);
});

// ---- cancelling (capability appointment-cancellation) ----

const PETRENKO = 'Петренко Марія · +380 50 000 00 03';
const IVAN2 = 'Іваненко Іван · +380 67 000 00 02';
const THU = '2026-12-10';
/** A request to cancel, by default only the client is named. */
const cancel = (o = {}) => ({ extracted: { action: 'cancel', client_name: 'Петренко', ...o } });
/** A sheet row of Петренко. */
const booked = (o = {}, raw = {}) => sheetRow({ client: PETRENKO, ...o }, raw);

test('cancel: without a client or with a bad date or time nothing is offered', () => {
  const noClient = run({ ...cancel({ client_name: '', date: THU }), rows: [booked()] });
  assert.equal(noClient.draft, null);
  assert.match(noClient.reply.text, /^Розібрано:[\s\S]*Дата: 2026-12-10[\s\S]*Не вистачає: клієнт$/);
  assert.equal(run(cancel({ date: '2026-02-30' })).reply.text, 'Некоректна дата «2026-02-30»');
  assert.equal(run(cancel({ time: '25:00' })).reply.text, 'Некоректний час «25:00»');
});

test('cancel: nothing found names the client and the conditions, no draft', () => {
  const out = run({ ...cancel({ date: THU }), rows: [booked(), booked({ number: 2, date: THU }, { 'Статус': 'Скасовано' })] });
  assert.equal(out.draft, null);
  assert.equal(out.reply.text, 'Майбутніх записів не знайдено\nКлієнт: Петренко\nДата: 2026-12-10');
});

test('cancel: one appointment goes to the confirmation, nothing written', () => {
  const out = run({ ...cancel({ date: THU }), rows: [booked(), booked({ number: 2, date: THU })] });
  assert.equal(out.draft.op, 'create');
  assert.equal(out.reply.text, [
    'Скасувати запис?', 'Запис №2', `Клієнт: ${PETRENKO}`, 'Процедура: Масаж', 'Лікар: Коваль, Кабінет 1',
    'Дата: 2026-12-10, 15:00-16:00', 'Ціна: 800 грн',
  ].join('\n'));
  assert.deepEqual(out.reply.buttons[0].map((b) => b.data), ['yes:{id}', 'no:{id}']);
  assert.equal(out.appendRow, undefined);
  assert.equal(out.cancelRow, undefined);
  assert.equal(out.logRow, undefined);
});

test('cancel: several appointments give buttons, earliest first, then the confirmation', () => {
  const rows = [booked({ number: 3, date: THU }), booked({ number: 1 }), booked({ number: 2, date: '2026-12-08' })];
  const out = run({ ...cancel(), rows });
  assert.match(out.reply.text, /^Який запис скасувати\?\nКлієнт: Петренко/);
  assert.deepEqual(labels(out), [
    'Пн 07.12 15:00 · Масаж, Коваль', 'Вт 08.12 15:00 · Масаж, Коваль', 'Чт 10.12 15:00 · Масаж, Коваль',
  ]);
  const confirm = press(out, 'op:7:1', { rows });
  assert.equal(confirm.draft.op, 'update');
  assert.match(confirm.reply.text, /^Скасувати запис\?\nЗапис №2\n/);
  assert.match(press(out, 'op:7:9').reply.text, /не актуальна/);
  assert.match(press(out, 'yes:7').reply.text, /не актуальна/);
  assert.match(press(out, 'pd:7:0').reply.text, /не актуальна/);
});

test('cancel: more than eight appointments, only the nearest are shown', () => {
  const rows = Array.from({ length: 9 }, (_, n) => booked({ number: n + 1, date: `2026-12-${String(n + 10)}` }));
  const out = run({ ...cancel(), rows });
  assert.equal(out.reply.buttons.length, 8);
  assert.match(out.reply.text, /Показано лише найближчі 8\. Щоб побачити інші, назвіть день\./);
});

test('cancel: namesakes with appointments are asked first', () => {
  const rows = [sheetRow({ number: 1 }), sheetRow({ number: 2, client: IVAN2, date: THU })];
  const out = run({ ...cancel({ client_name: 'Іваненко' }), rows });
  assert.match(out.reply.text, /Кого саме\?/);
  assert.deepEqual(labels(out), [IVAN1, IVAN2]);
  const picked = press(out, 'cl:7:1', { rows });
  assert.match(picked.reply.text, /Запис №2/);
  const gone = press(out, 'cl:7:1', { rows: [sheetRow({ number: 1 })] });
  assert.equal(gone.draft.status, 'cancelled');
  assert.match(gone.reply.text, /^Майбутніх записів не знайдено/);
  assert.match(press(out, 'cl:7:5', { rows }).reply.text, /не актуальна/);
});

test('cancel: unreadable rows are named and the readable ones still offered', () => {
  const broken = booked({ number: 2, date: THU }, { 'Початок': 'зранку' });
  const one = run({ ...cancel(), rows: [booked(), broken] });
  assert.match(one.reply.text, /^Скасувати запис\?[\s\S]*\nРядок 3 аркуша «Записи» не читається \(початок\)$/);
  const none = run({ ...cancel(), rows: [broken] });
  assert.equal(none.draft, null);
  assert.match(none.reply.text, /не знайдено[\s\S]*Рядок 2/);
});

/** The draft at the confirmation of cancelling appointment №2 of Петренко. */
function cancelDraft() {
  return stored(run({ ...cancel(), rows: [booked({ number: 2 })] }));
}
const yes = (rows, extra = {}) => run({ callback: 'yes:7', draft: cancelDraft(), rows, ...extra });

test('cancel: "Ні" keeps the appointment and does not say it was cancelled', () => {
  const out = run({ callback: 'no:7', draft: cancelDraft(), rows: [booked({ number: 2 })] });
  assert.equal(out.draft.status, 'cancelled');
  assert.match(out.reply.text, /^Запис залишається без змін\.\nЗапис №2/);
  assert.doesNotMatch(out.reply.text, /скасовано/i);
  assert.equal(out.cancelRow, undefined);
  assert.equal(out.logRow, undefined);
});

test('cancel: "Так" sets only the status and logs it', () => {
  const out = yes([booked({ number: 1, date: THU }), booked({ number: 2 })]);
  assert.equal(out.draft.status, 'confirmed');
  assert.deepEqual(out.cancelRow, { 'Номер': 2, 'Статус': 'Скасовано' });
  assert.equal(out.appendRow, undefined);
  assert.deepEqual(out.logRow, {
    'Час': NOW, 'Адміністратор': 'Тест Адмін А', 'Дія': 'Скасовано', 'Номер запису': 2,
    'Опис': `Скасування: №2, ${PETRENKO}, Масаж, ${MON} 15:00, Коваль`,
  });
  assert.match(out.reply.text, /^Запис №2 скасовано\nКлієнт: Петренко/);
});

test('cancel: "Так" is refused and logged when the row is not the confirmed one any more', () => {
  const cases = [
    [[booked({ number: 2, start: '16:00', end: '17:00' })], {}, /запис змінено після підтвердження \(початок, кінець\)/],
    [[booked({ number: 2, doctor: 'Бондар' })], {}, /змінено після підтвердження \(лікар\)/],
    [[booked({ number: 2 }, { 'Статус': 'Скасовано' })], {}, /уже скасовано/],
    [[booked({ number: 2 })], { now: `${MON} 15:01` }, /уже почався/],
    [[booked({ number: 3 })], {}, /немає в таблиці/],
    [[booked({ number: 2 }), booked({ number: 2, date: THU })], {}, /номер 2 є в кількох рядках/],
  ];
  for (const [rows, extra, reason] of cases) {
    const out = yes(rows, extra);
    assert.equal(out.cancelRow, undefined, String(reason));
    assert.equal(out.draft.status, 'refused');
    assert.equal(out.logRow['Дія'], 'Відхилено');
    assert.equal(out.logRow['Номер запису'], 2);
    assert.match(out.logRow['Опис'], reason);
    assert.match(out.reply.text, /^Не вдалося скасувати запис №2: /);
    assert.match(out.reply.text, reason);
  }
});

test('cancel: a handled draft writes nothing again', () => {
  const out = run({ callback: 'yes:7', draft: { ...cancelDraft(), status: 'confirmed' }, rows: [booked({ number: 2 })] });
  assert.equal(out.cancelRow, undefined);
  assert.equal(out.draft, null);
  assert.match(out.reply.text, /уже оброблено/);
});

test('cancel: the cancelled time can be booked again', () => {
  const row = booked({ number: 2 });
  const done = yes([row]);
  const out = run({ ...ask({ doctor: 'Коваль' }), rows: [{ ...row, ...done.cancelRow }] });
  assert.match(out.reply.text, /Оберіть варіант/);
});
