// Tests of the booking logic on the fictional seed data (n8n/seed/reference-data.seed.json).
// Scenarios: openspec change book-at-given-time (appointment-booking, appointment-sheet).
// Run: node --test n8n/book-appointment.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const seed = require('./seed/reference-data.seed.json');
const { buildReferenceData } = require('./reference-data.js');
const { checkAppointment } = require('./check-appointment.js');
const {
  matchClients, validateRequest, buildOptions, readAppointments, nextNumber, toAppointmentRow,
} = require('./book-appointment.js');

const MON = '2026-12-07'; // a Monday
const NOW = '2026-12-01 10:00';
const IVAN1 = 'Іваненко Іван · +380 50 000 00 01';

/** Fresh reference data from the seed, with the given appointments. */
function makeData(appointments = []) {
  const { data } = buildReferenceData(JSON.parse(JSON.stringify(seed)));
  data.appointments = appointments;
  return data;
}

/** An existing appointment in the shape of the check. */
function appt(o) {
  return { id: 1, date: MON, client: IVAN1, status: 'Підтверджено', ...o };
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
  const v = validateRequest({ client_name: 'Іваненко', procedure: 'масаж', date: '2026-12-08' }, PROCS, NOW);
  assert.equal(v.ok, false);
  assert.deepEqual(v.missing, ['час']);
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
  'Клієнт': IVAN1, 'Процедура': 'Масаж', 'Ціна': '800', 'Статус': 'Підтверджено', ...o,
});

test('readAppointments: reads rows into the shape of the check', () => {
  const { appointments, problems } = readAppointments([row()], MON);
  assert.deepEqual(problems, []);
  assert.deepEqual(appointments[0], {
    id: 1, date: MON, start: '10:00', end: '11:00', doctor: 'Коваль', room: 'Кабінет 1',
    client: IVAN1, procedure: 'Масаж', status: 'Підтверджено',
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
