// Tests of the booking logic on the fictional seed data (n8n/seed/reference-data.seed.json).
// Scenarios: openspec change book-at-given-time (appointment-booking, appointment-sheet).
// Run: node --test n8n/book-appointment.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const seed = require('./seed/reference-data.seed.json');
const { buildReferenceData } = require('./reference-data.js');
const { checkAppointment } = require('./check-appointment.js');
const {
  matchClients, validateRequest, buildOptions, findSlots, findCancellable, readAppointments, nextNumber, toAppointmentRow, handleEvent,
} = require('./book-appointment.js');

const MON = '2026-12-07'; // a Monday
const NOW = '2026-12-01 10:00';
const IVAN1 = 'Іваненко Іван · +380 50 000 00 01';
const OTHER = 'Петренко Марія · +380 50 000 00 03'; // client of the appointments that already exist

/** Fresh reference data from the seed, with the given appointments. */
function makeData(appointments = []) {
  const { data } = buildReferenceData(JSON.parse(JSON.stringify(seed)));
  data.appointments = appointments;
  return data;
}

/** An existing appointment in the shape of the check. */
function appt(o) {
  return { id: 1, date: MON, client: OTHER, status: 'Підтверджено', ...o };
}

/** A request for the check, defaults to massage on Monday 15:00-16:00. */
function req(o = {}) {
  return { client: IVAN1, procedure: 'Масаж', date: MON, start: '15:00', end: '16:00', ...o };
}

// ---- matchClients ----

test('matchClients: one match by surname, any letter case', () => {
  const m = matchClients(makeData().clients, 'петренко');
  assert.equal(m.length, 1);
  assert.equal(m[0].label, 'Петренко Марія · +380 50 000 00 03');
  assert.equal(m[0].phone, '+380 50 000 00 03');
});

test('matchClients: namesakes give several matches', () => {
  assert.equal(matchClients(makeData().clients, 'Іваненко').length, 2);
});

test('matchClients: first name narrows the match', () => {
  const labels = ['Іваненко Іван · +380 50 000 00 01', 'Іваненко Олена · +380 67 000 00 02'];
  const m = matchClients(labels, 'Іваненко', 'олена');
  assert.deepEqual(m.map((c) => c.firstName), ['Олена']);
});

test('matchClients: a first name returned together with the surname still matches', () => {
  const labels = ['Іваненко Іван · +380 50 000 00 01', 'Іваненко Олена · +380 67 000 00 02'];
  for (const [name, first] of [['Іваненко Олена', 'Олена'], ['Іваненко Олена'], ['Олена Іваненко', 'олена']]) {
    assert.deepEqual(matchClients(labels, name, first).map((c) => c.firstName), ['Олена'], `${name} / ${first}`);
  }
});

test('matchClients: an extra word that is not the first name gives no match', () => {
  const labels = ['Іваненко Іван · +380 50 000 00 01'];
  assert.deepEqual(matchClients(labels, 'Іваненко Олена'), []);
  assert.deepEqual(matchClients(labels, 'Іваненко Іван', 'Олена'), []);
  assert.deepEqual(matchClients(labels, 'Іван'), []);
});

test('matchClients: no match, and an inactive client is not offered', () => {
  assert.deepEqual(matchClients(makeData().clients, 'Невідомий'), []);
  const { data } = buildReferenceData({ clients: [{ last_name: 'Тестовий', first_name: 'Іван', phone: '1', active: false }] });
  assert.deepEqual(matchClients(data.clients, 'Тестовий'), []);
});

// ---- validateRequest ----

const PROCS = seed.procedures;
const full = { client_name: 'Іваненко', procedure: 'масаж', date: '2026-12-08', time: '15:00' };

test('validateRequest: complete request gets the default duration and end time', () => {
  const v = validateRequest(full, PROCS, NOW);
  assert.equal(v.ok, true);
  assert.equal(v.procedure.name, 'Масаж');
  assert.deepEqual([v.start, v.end, v.duration], ['15:00', '16:00', 60]);
});

test('validateRequest: duration override changes the end', () => {
  const v = validateRequest({ ...full, procedure: 'Консультація', duration_min: 20 }, PROCS, NOW);
  assert.equal(v.end, '15:20');
});

test('validateRequest: missing fields are listed', () => {
  const v = validateRequest({ time: '15:00' }, PROCS, NOW);
  assert.equal(v.ok, false);
  assert.deepEqual(v.missing, ['клієнт', 'процедура', 'дата']);
});

test('validateRequest: without a time the date is optional too', () => {
  for (const extra of [{ date: '2026-12-08' }, {}]) {
    const v = validateRequest({ client_name: 'Іваненко', procedure: 'масаж', ...extra }, PROCS, NOW);
    assert.deepEqual([v.ok, v.missing, v.start, v.end, v.duration], [true, [], '', '', 60]);
  }
});

test('validateRequest: search with a past day, today, and bad bounds', () => {
  const search = { client_name: 'Іваненко', procedure: 'масаж' };
  assert.equal(validateRequest({ ...search, date: '2026-11-30' }, PROCS, NOW).errors[0].code, 'past');
  assert.equal(validateRequest({ ...search, date: '2026-12-01' }, PROCS, NOW).ok, true);
  assert.equal(validateRequest({ ...search, after_time: '16' }, PROCS, NOW).errors[0].code, 'bad-time');
  assert.equal(validateRequest({ ...search, before_time: '25:00' }, PROCS, NOW).errors[0].code, 'bad-time');
  assert.equal(validateRequest({ ...full, after_time: 'abc' }, PROCS, NOW).ok, true);
});

test('validateRequest: unknown and inactive procedures', () => {
  assert.equal(validateRequest({ ...full, procedure: 'Танці' }, PROCS, NOW).errors[0].code, 'unknown-procedure');
  const inactive = PROCS.map((p) => (p.name === 'Масаж' ? { ...p, active: false } : p));
  assert.equal(validateRequest(full, inactive, NOW).errors[0].code, 'unknown-procedure');
});

test('validateRequest: time in the past, bad date, bad time, bad duration, after midnight', () => {
  assert.equal(validateRequest({ ...full, date: '2026-11-30' }, PROCS, NOW).errors[0].code, 'past');
  assert.equal(validateRequest({ ...full, date: '2026-02-30' }, PROCS, NOW).errors[0].code, 'bad-date');
  assert.equal(validateRequest({ ...full, time: '25:00' }, PROCS, NOW).errors[0].code, 'bad-time');
  assert.equal(validateRequest({ ...full, duration_min: 'abc' }, PROCS, NOW).errors[0].code, 'bad-duration');
  assert.equal(validateRequest({ ...full, time: '23:30' }, PROCS, NOW).errors[0].code, 'after-midnight');
});

// ---- buildOptions ----

test('buildOptions: named doctor, only that doctor is offered', () => {
  const { options } = buildOptions(makeData(), req({ doctor: 'коваль' }), checkAppointment);
  assert.deepEqual(options, [{ doctor: 'Коваль', room: 'Кабінет 1' }, { doctor: 'Коваль', room: 'Кабінет 2' }]);
});

test('buildOptions: omitted doctor, every doctor who performs the procedure is tried', () => {
  const { options } = buildOptions(makeData(), req(), checkAppointment);
  assert.deepEqual([...new Set(options.map((o) => o.doctor))].sort(), ['Бондар', 'Коваль']);
});

test('buildOptions: at most three options, in doctor and room order', () => {
  const { options } = buildOptions(makeData(), req(), checkAppointment);
  assert.equal(options.length, 3);
  assert.deepEqual(options[0], { doctor: 'Коваль', room: 'Кабінет 1' });
  assert.deepEqual(options[1], { doctor: 'Коваль', room: 'Кабінет 2' });
});

test('buildOptions: the less busy doctor is listed first', () => {
  const busy = [
    appt({ id: 1, start: '09:00', end: '10:00', doctor: 'Коваль', room: 'Кабінет 3', procedure: 'Консультація' }),
    appt({ id: 2, start: '10:00', end: '10:30', doctor: 'Коваль', room: 'Кабінет 3', procedure: 'Консультація' }),
  ];
  const { options } = buildOptions(makeData(busy), req(), checkAppointment);
  assert.equal(options[0].doctor, 'Бондар');
});

test('buildOptions: cancelled appointments do not count as load', () => {
  const cancelled = [appt({ start: '09:00', end: '10:00', doctor: 'Коваль', room: 'Кабінет 3', procedure: 'Консультація', status: 'Скасовано' })];
  assert.equal(buildOptions(makeData(cancelled), req(), checkAppointment).options[0].doctor, 'Коваль');
});

test('buildOptions: a busy room is not offered', () => {
  const taken = [appt({ start: '15:00', end: '16:00', doctor: 'Бондар', room: 'Кабінет 1' })];
  const { options } = buildOptions(makeData(taken), req({ doctor: 'Коваль' }), checkAppointment);
  assert.deepEqual(options, [{ doctor: 'Коваль', room: 'Кабінет 2' }]);
});

test('buildOptions: named doctor outside working hours gives the reason, no substitute', () => {
  const r = buildOptions(makeData(), req({ doctor: 'Коваль', start: '19:00', end: '20:00' }), checkAppointment);
  assert.deepEqual(r.options, []);
  assert.ok(r.reasons.some((x) => x.code === 'schedule' && x.message.includes('поза графіком роботи лікаря')));
});

test('buildOptions: a wrong-room reason is hidden when another room is allowed', () => {
  // Sunday: the doctor does not work; Кабінет 3 also does not allow massage, but that is not the cause.
  const r = buildOptions(makeData(), req({ doctor: 'Коваль', date: '2026-12-06' }), checkAppointment);
  assert.deepEqual(r.options, []);
  assert.ok(r.reasons.some((x) => x.code === 'schedule'));
  assert.ok(!r.reasons.some((x) => x.code === 'room-not-allowed'));
});

test('buildOptions: the wrong-room reason stays when no room allows the procedure', () => {
  const data = makeData();
  data.procedureRooms = data.procedureRooms.filter((pr) => pr.procedure !== 'Масаж');
  const r = buildOptions(data, req({ doctor: 'Коваль' }), checkAppointment);
  assert.deepEqual(r.options, []);
  assert.ok(r.reasons.some((x) => x.code === 'room-not-allowed'));
});

test('buildOptions: named doctor who does not perform the procedure', () => {
  const r = buildOptions(makeData(), req({ doctor: 'Шевчук' }), checkAppointment);
  assert.deepEqual(r.options, []);
  assert.equal(r.reasons[0].code, 'skill');
});

test('buildOptions: unknown named doctor', () => {
  const r = buildOptions(makeData(), req({ doctor: 'Невідомий' }), checkAppointment);
  assert.equal(r.reasons[0].code, 'doctor');
});

test('buildOptions: nobody performs the procedure', () => {
  const data = makeData();
  data.skills = data.skills.filter((s) => s.procedure !== 'Масаж');
  assert.equal(buildOptions(data, req(), checkAppointment).reasons[0].code, 'skill');
});

test('buildOptions: reasons are distinct when everything is refused', () => {
  const r = buildOptions(makeData(), req({ start: '07:00', end: '08:00' }), checkAppointment);
  assert.deepEqual(r.options, []);
  assert.equal(new Set(r.reasons.map((x) => x.message)).size, r.reasons.length);
});

test('buildOptions: a single accepted pair', () => {
  const taken = [
    appt({ id: 1, start: '15:00', end: '16:00', doctor: 'Бондар', room: 'Кабінет 2' }),
  ];
  const { options } = buildOptions(makeData(taken), req({ doctor: 'Коваль' }), checkAppointment);
  assert.deepEqual(options, [{ doctor: 'Коваль', room: 'Кабінет 1' }]);
});

// ---- readAppointments / nextNumber / toAppointmentRow ----

const row = (o = {}) => ({
  'Номер': '1', 'Дата': MON, 'Початок': '10:00', 'Кінець': '11:00', 'Лікар': 'Коваль', 'Кабінет': 'Кабінет 1',
  'Клієнт': OTHER, 'Процедура': 'Масаж', 'Ціна': '800', 'Статус': 'Підтверджено', ...o,
});

test('readAppointments: reads rows into the shape of the check', () => {
  const { appointments, problems } = readAppointments([row()], MON);
  assert.deepEqual(problems, []);
  assert.deepEqual(appointments[0], {
    id: 1, date: MON, start: '10:00', end: '11:00', doctor: 'Коваль', room: 'Кабінет 1',
    client: OTHER, procedure: 'Масаж', status: 'Підтверджено',
  });
});

test('readAppointments: a row cancelled by hand is not counted; blank rows are ignored', () => {
  const { appointments, problems } = readAppointments([row({ 'Статус': 'Скасовано' }), row({ 'Номер': '' , 'Дата': '', 'Початок': '', 'Кінець': '', 'Лікар': '', 'Кабінет': '', 'Клієнт': '', 'Процедура': '', 'Ціна': '', 'Статус': '' })], MON);
  assert.deepEqual([appointments, problems], [[], []]);
});

test('readAppointments: a broken row of the requested day is reported with its row number', () => {
  const { appointments, problems } = readAppointments([row(), row({ 'Номер': '2', 'Початок': 'зранку' })], MON);
  assert.equal(appointments.length, 1);
  assert.equal(problems.length, 1);
  assert.equal(problems[0].row, 3);
  assert.match(problems[0].message, /Рядок 3/);
});

test('readAppointments: the sheet row number comes from row_number when the sheet node gives it', () => {
  const { problems } = readAppointments([row({ 'Початок': 'зранку', row_number: 9 })], MON);
  assert.equal(problems[0].row, 9);
});

test('readAppointments: a broken row with an unreadable date is reported; a broken row of another day is not', () => {
  const r1 = readAppointments([row({ 'Дата': '7.12.2026' })], MON);
  assert.equal(r1.problems[0].row, 2);
  const r2 = readAppointments([row({ 'Дата': '2026-12-09', 'Початок': 'зранку' })], MON);
  assert.deepEqual(r2.problems, []);
});

test('readAppointments: an empty required cell and an end before the start are problems', () => {
  assert.equal(readAppointments([row({ 'Лікар': '' })], MON).problems.length, 1);
  assert.equal(readAppointments([row({ 'Початок': '12:00', 'Кінець': '11:00' })], MON).problems.length, 1);
});

test('nextNumber: highest number plus one, cancelled rows included', () => {
  assert.equal(nextNumber([row({ 'Номер': '11' }), row({ 'Номер': '12', 'Статус': 'Скасовано' })]), 13);
  assert.equal(nextNumber([]), 1);
});

test('toAppointmentRow: builds the row with price and status', () => {
  const r = toAppointmentRow({
    number: 13, date: '2026-12-08', start: '15:00', end: '16:00', doctor: 'Коваль', room: 'Кабінет 1',
    client: IVAN1, procedure: 'Масаж', price: 800, creator: 'Тест Адмін А', now: '2026-12-07 10:00',
  });
  assert.equal(r['Статус'], 'Підтверджено');
  assert.equal(r['Ціна'], 800);
  assert.equal(r['Дата'], '2026-12-08');
  assert.equal(r['Створив'], 'Тест Адмін А');
});

test('a row written by toAppointmentRow is read back by readAppointments', () => {
  const written = toAppointmentRow({
    number: 5, date: MON, start: '15:00', end: '16:00', doctor: 'Коваль', room: 'Кабінет 1',
    client: IVAN1, procedure: 'Масаж', price: 800, creator: 'А', now: NOW,
  });
  const { appointments, problems } = readAppointments([written], MON);
  assert.deepEqual(problems, []);
  assert.equal(appointments[0].id, 5);
});

// ---- findSlots ----

/** Search a massage for Іваненко; `o` overrides the request. Monday: Коваль 09-18, Бондар 12-20. */
function slots(o = {}, { rows = [], now = NOW, data = makeData() } = {}) {
  return findSlots(data, { client: IVAN1, procedure: 'Масаж', duration: 60, date: MON, ...o }, checkAppointment, rows, now);
}
const starts = (r) => r.slots.map((x) => x.start);

test('findSlots: slots do not overlap and carry the first doctor and room', () => {
  const r = slots({ doctor: 'Коваль', before: '12:00' });
  assert.deepEqual(starts(r), ['09:00', '10:00', '11:00']);
  assert.deepEqual(r.slots[0], { date: MON, start: '09:00', end: '10:00', doctor: 'Коваль', room: 'Кабінет 1' });
});

test('findSlots: starts are on half hours, and a busy doctor frees up when the appointment ends', () => {
  const r = slots({ doctor: 'Коваль', before: '12:00' }, { rows: [row({ 'Початок': '09:00', 'Кінець': '10:30' })] });
  assert.deepEqual(starts(r), ['10:30']);
});

test('findSlots: nothing earlier than now', () => {
  assert.equal(slots({ doctor: 'Коваль' }, { now: `${MON} 14:10` }).slots[0].start, '14:30');
  assert.equal(slots({ doctor: 'Коваль' }, { now: `${MON} 14:00` }).slots[0].start, '14:00');
});

test('findSlots: a named doctor is never replaced', () => {
  const r = slots({ doctor: 'коваль' });
  assert.ok(r.slots.length > 0 && r.slots.every((x) => x.doctor === 'Коваль'));
});

test('findSlots: a named day that is full gives no slot of another day', () => {
  const r = slots({ doctor: 'Коваль' }, { rows: [row({ 'Початок': '09:00', 'Кінець': '18:00' })] });
  assert.deepEqual([r.slots, r.reasons, r.problems], [[], [], []]);
});

test('findSlots: without a day the nearest following days are offered, within 14 days', () => {
  const full = [row({ 'Дата': '2026-12-07', 'Початок': '09:00', 'Кінець': '18:00' })];
  const r = slots({ date: '', doctor: 'Коваль' }, { rows: full, now: `${MON} 08:00` });
  assert.ok(r.slots[0].date > MON);
  assert.equal(r.slots.length, 8);
  const none = slots({ date: '', doctor: 'Коваль' }, { data: { ...makeData(), schedule: [] } });
  assert.deepEqual([none.slots, none.reasons], [[], []]);
});

test('findSlots: the search covers today and the 13 days after it', () => {
  const days = (n) => new Date(Date.UTC(2026, 11, 1 + n)).toISOString().slice(0, 10);
  const busy = (n) => Array.from({ length: n }, (_, i) => row({ 'Номер': String(i + 1), 'Дата': days(i), 'Початок': '00:00', 'Кінець': '23:59' }));
  const data = makeData();
  data.schedule = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'].map((day) => ({ doctor: 'Коваль', day, start: '09:00', end: '18:00' }));
  assert.equal(slots({ date: '', doctor: 'Коваль' }, { data, rows: busy(13) }).slots[0].date, days(13));
  assert.deepEqual(slots({ date: '', doctor: 'Коваль' }, { data, rows: busy(14) }).slots, []);
});

test('findSlots: parts of the day are by the start of the appointment', () => {
  const of = (dayPart) => starts(slots({ dayPart }));
  assert.ok(of('morning').every((t) => t < '12:00') && of('morning').length > 0);
  assert.ok(of('afternoon').every((t) => t >= '12:00' && t < '17:00') && of('afternoon').includes('12:00'));
  assert.equal(of('evening')[0], '17:00');
  assert.deepEqual(starts(slots({ dayPart: 'night' })), starts(slots()));
});

test('findSlots: "after" keeps a start at the bound, "before" keeps an end at the bound', () => {
  assert.equal(starts(slots({ after: '16:00' }))[0], '16:00');
  assert.deepEqual(starts(slots({ doctor: 'Коваль', after: '12:30', before: '14:00' })), ['12:30']);
  assert.deepEqual(starts(slots({ doctor: 'Коваль', after: '13:00', before: '14:00' })), ['13:00']);
  assert.deepEqual(starts(slots({ doctor: 'Коваль', after: '13:30', before: '14:00' })), []);
});

test('findSlots: part of the day and bounds apply together', () => {
  assert.deepEqual(starts(slots({ dayPart: 'afternoon', after: '16:30' })), ['16:30']);
});

test('findSlots: at most eight, earliest first', () => {
  const r = slots({ procedure: 'Консультація', duration: 30, doctor: 'Коваль' });
  assert.deepEqual(starts(r), ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '12:30']);
});

test('findSlots: a slot never crosses midnight', () => {
  assert.deepEqual(slots({ duration: 24 * 60 }).slots, []);
});

test('findSlots: causes of an empty result', () => {
  assert.equal(slots({ doctor: 'Невідомий' }).reasons[0].code, 'doctor');
  const noSkill = makeData();
  noSkill.skills = noSkill.skills.filter((x) => x.procedure !== 'Масаж');
  assert.equal(slots({}, { data: noSkill }).reasons[0].code, 'skill');
  assert.equal(slots({ doctor: 'Коваль', date: '2026-12-06' }).reasons[0].code, 'schedule');
  const unskilled = slots({ doctor: 'Шевчук', date: '' });
  assert.deepEqual([unskilled.slots, unskilled.reasons[0].message], [[], 'Помилка: лікар не виконує цю процедуру']);
});

test('findSlots: an unreadable row of an examined day stops the search', () => {
  const broken = row({ 'Початок': 'зранку' });
  const r = slots({}, { rows: [broken] });
  assert.deepEqual([r.slots, r.date, r.problems[0].row], [[], MON, 2]);
  // Today (2026-12-01) is full, so the search has to go on to the day with the broken row.
  const todayFull = row({ 'Дата': '2026-12-01', 'Початок': '09:00', 'Кінець': '18:00' });
  const open = slots({ date: '', doctor: 'Коваль' }, { rows: [todayFull, row({ 'Дата': '2026-12-02', 'Початок': 'зранку' })] });
  assert.deepEqual([open.slots, open.date], [[], '2026-12-02']);
});

test('findSlots: a broken row of a day that is not examined does not matter', () => {
  const later = row({ 'Дата': '2026-12-14', 'Початок': 'зранку' });
  assert.equal(slots({ date: '', doctor: 'Коваль' }, { rows: [later] }).slots.length, 8);
  assert.equal(slots({}, { rows: [later] }).problems.length, 0);
});

// ---- one appointment at a time per client (capability concurrency-limits) ----

test('findSlots: no slot overlaps an appointment of the client, whatever the doctor and room', () => {
  const own = row({ 'Клієнт': IVAN1, 'Початок': '15:00', 'Кінець': '16:00' });
  // Бондар is free all day and has other rooms, so only the client's own appointment removes slots.
  const r = slots({ doctor: 'Бондар', after: '14:00', before: '17:00' }, { rows: [own] });
  assert.deepEqual(starts(r), ['14:00', '16:00']);
  const other = slots({ doctor: 'Бондар', after: '14:00', before: '17:00' }, { rows: [{ ...own, 'Клієнт': OTHER }] });
  assert.ok(starts(other).includes('15:00'));
});

test('"Так": the client was booked meanwhile, so only a log row is written', () => {
  const p = {
    stage: 'confirm', client: IVAN1, chosen: { doctor: 'Бондар', room: 'Кабінет 2' },
    request: { procedure: 'Масаж', date: MON, start: '15:30', end: '16:30', price: 800 },
  };
  const out = handleEvent({
    chatId: 1, fromId: 2, callback: 'yes:7', draft: { id: 7, status: 'pending', payload: JSON.stringify(p) },
    data: makeData(), procedures: PROCS, admins: [], now: NOW,
    rows: [row({ 'Клієнт': IVAN1, 'Початок': '15:00', 'Кінець': '16:00' })],
  }, checkAppointment);
  assert.equal(out.appendRow, undefined);
  assert.equal(out.draft.status, 'refused');
  assert.equal(out.logRow['Дія'], 'Відхилено');
  assert.match(out.logRow['Опис'], /Помилка: клієнт уже записаний на цей час/);
  assert.match(out.reply.text, /Помилка: клієнт уже записаний на цей час/);
});

// ---- findCancellable (capability appointment-cancellation) ----

/** A row of Іваненко; `o` overrides sheet cells. */
const own = (o = {}) => row({ 'Клієнт': IVAN1, ...o });
const cancellable = (rows, o = {}, now = NOW) => findCancellable(rows, { client_name: 'Іваненко', ...o }, now);
const numbers = (r) => r.appointments.map((a) => a.number);

test('findCancellable: past and cancelled appointments are left out, a start equal to now is kept', () => {
  const rows = [
    own({ 'Номер': '1', 'Дата': '2026-12-01', 'Початок': '09:00' }),
    own({ 'Номер': '2', 'Дата': '2026-12-01', 'Початок': '10:00' }),
    own({ 'Номер': '3', 'Статус': 'Скасовано' }),
    row({ 'Номер': '4' }),
  ];
  assert.deepEqual(numbers(cancellable(rows)), [2]);
});

test('findCancellable: snapshot of the row, earliest first', () => {
  const r = cancellable([own({ 'Номер': '2', 'Дата': '2026-12-10' }), own({ 'Номер': '1' })]);
  assert.deepEqual(numbers(r), [1, 2]);
  assert.deepEqual(r.appointments[0], {
    number: 1, client: IVAN1, procedure: 'Масаж', doctor: 'Коваль', room: 'Кабінет 1', date: MON,
    start: '10:00', end: '11:00', price: '800',
  });
});

test('findCancellable: date, time, doctor and procedure narrow the choice', () => {
  const rows = [
    own({ 'Номер': '1' }),
    own({ 'Номер': '2', 'Дата': '2026-12-10' }),
    own({ 'Номер': '3', 'Початок': '15:00', 'Кінець': '16:00' }),
    own({ 'Номер': '4', 'Лікар': 'Бондар' }),
    own({ 'Номер': '5', 'Процедура': 'Пілінг' }),
  ];
  assert.deepEqual(numbers(cancellable(rows, { date: '2026-12-10' })), [2]);
  assert.deepEqual(numbers(cancellable(rows, { time: '15:00' })), [3]);
  assert.deepEqual(numbers(cancellable(rows, { doctor: 'бондар' })), [4]);
  assert.deepEqual(numbers(cancellable(rows, { procedure: 'пілінг' })), [5]);
});

test('findCancellable: the client is matched against the sheet, so a deactivated one is found', () => {
  const label = 'Тестовий Іван · +380 50 000 00 99';
  const rows = [row({ 'Клієнт': label })];
  assert.equal(findCancellable(rows, { client_name: 'тестовий' }, NOW).appointments[0].client, label);
  assert.deepEqual(findCancellable(rows, { client_name: 'Тестовий', client_first_name: 'Олена' }, NOW).appointments, []);
});

test('findCancellable: unreadable rows that could be the client\'s are reported, others are not', () => {
  const rows = [
    own({ 'Номер': '1' }),
    own({ 'Номер': '2', 'Початок': 'зранку' }), // row 3
    own({ 'Номер': '3', 'Дата': '7.12' }), // row 4
    row({ 'Номер': '4', 'Клієнт': '' }), // row 5
    row({ 'Номер': '5', 'Початок': 'зранку' }), // another client
    own({ 'Номер': '6', 'Дата': '2026-11-30', 'Початок': 'зранку' }), // past day
    own({ 'Номер': '7', 'Початок': 'зранку', 'Статус': 'Скасовано' }),
  ];
  const r = cancellable(rows);
  assert.deepEqual(numbers(r), [1]);
  assert.deepEqual(r.problems.map((x) => x.row), [3, 4, 5]);
});
