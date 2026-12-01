// Tests of buildReferenceData (n8n/reference-data.js).
// Scenarios: openspec spec reference-data-store (client label, namesakes, inactive client,
// empty room as "Будь-який", empty table, link to unknown name, duplicate client, procedure that
// cannot be booked, clean data, retired doctor), plus the hand-over of the result to checkAppointment.
// Run: node --test n8n/
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildReferenceData } = require('./reference-data.js');
const { checkAppointment } = require('./check-appointment.js');

const MON = '2026-12-07'; // a Monday
const LABEL = 'Іваненко Іван · +380 50 000 00 01';

/**
 * Fresh fixture per test: a small subset of the fictional dataset, in the shape of the Data Tables
 * (rows as plain objects). Every procedure has a room row and a doctor, so the data is clean.
 * @example
 * const tables = makeTables(); tables.clients.push({ last_name: 'Тест', first_name: 'Тест', phone: '1', active: true });
 */
function makeTables() {
  return {
    clients: [
      { last_name: 'Іваненко', first_name: 'Іван', phone: '+380 50 000 00 01', note: 'Постійний клієнт', active: true },
      { last_name: 'Іваненко', first_name: 'Іван', phone: '+380 67 000 00 02', note: 'Тезка', active: true },
      { last_name: 'Петренко', first_name: 'Марія', phone: '+380 50 000 00 03', note: '', active: true },
    ],
    doctors: [
      { name: 'Коваль', aliases: 'Ковалю', active: true },
      { name: 'Лисенко', aliases: '', active: true },
    ],
    rooms: [
      { name: 'Кабінет 1', active: true },
      { name: 'Кабінет 2', active: true },
    ],
    procedures: [
      { name: 'Консультація', duration_min: 30, price: 500, active: true },
      { name: 'Масаж', duration_min: 60, price: 800, active: true },
    ],
    procedure_rooms: [
      { procedure: 'Консультація', room: '' },
      { procedure: 'Масаж', room: 'Кабінет 1' },
      { procedure: 'Масаж', room: 'Кабінет 2' },
    ],
    doctor_procedures: [
      { doctor: 'Коваль', procedure: 'Консультація' },
      { doctor: 'Коваль', procedure: 'Масаж' },
      { doctor: 'Лисенко', procedure: 'Консультація' },
    ],
    work_schedule: [
      { doctor: 'Коваль', day: 'Пн', start: '09:00', end: '18:00' },
      { doctor: 'Лисенко', day: 'Пн', start: '10:00', end: '16:00' },
    ],
    rules: [],
    rule_procedures: [],
    admins: [{ name: 'Тест Адмін А', telegram_id: 1000001, active: true }],
  };
}

const codes = (problems) => problems.map((p) => p.code);

test('clean data: no problems and the shape the check expects', () => {
  const { data, problems } = buildReferenceData(makeTables());
  assert.deepEqual(problems, []);
  assert.deepEqual(Object.keys(data).sort(),
    ['appointments', 'clients', 'doctors', 'procedureRooms', 'rooms', 'rules', 'schedule', 'skills']);
  assert.deepEqual(data.appointments, []);
  assert.deepEqual(data.doctors[0], { name: 'Коваль', active: true });
  assert.deepEqual(data.skills[0], { doctor: 'Коваль', procedure: 'Консультація' });
  assert.deepEqual(data.schedule[0], { doctor: 'Коваль', day: 'Пн', start: '09:00', end: '18:00' });
});

test('client label is "Прізвище Ім\'я · Телефон"', () => {
  const { data } = buildReferenceData(makeTables());
  assert.equal(data.clients[0], LABEL);
});

test('namesakes with different phones get two different labels', () => {
  const { data, problems } = buildReferenceData(makeTables());
  assert.equal(data.clients.filter((c) => c.startsWith('Іваненко Іван')).length, 2);
  assert.notEqual(data.clients[0], data.clients[1]);
  assert.deepEqual(problems, []);
});

test('inactive client is not offered, and a booking for it is an unknown client', () => {
  const tables = makeTables();
  tables.clients[2].active = false;
  const { data, problems } = buildReferenceData(tables);
  assert.ok(!data.clients.includes('Петренко Марія · +380 50 000 00 03'));
  assert.deepEqual(problems, []);
  const r = checkAppointment(data, { date: MON, start: '10:00', end: '10:30', doctor: 'Коваль', room: 'Кабінет 1',
    client: 'Петренко Марія · +380 50 000 00 03', procedure: 'Консультація', status: 'Підтверджено' });
  assert.equal(r.reasons[0].code, 'client');
});

test('empty, missing and blank room of a procedure-room row is read as "Будь-який"', () => {
  for (const room of ['', undefined, null, '   ']) {
    const tables = makeTables();
    const row = { procedure: 'Консультація' };
    if (room !== undefined) row.room = room;
    tables.procedure_rooms[0] = row;
    const { data, problems } = buildReferenceData(tables);
    assert.deepEqual(data.procedureRooms[0], { procedure: 'Консультація', room: 'Будь-який' }, `room ${JSON.stringify(room)}`);
    assert.deepEqual(problems, []);
  }
});

test('a table with no records, or only the empty item of an empty table, reads as an empty list', () => {
  const tables = makeTables();
  tables.work_schedule = [{}];
  tables.rules = [];
  delete tables.rule_procedures;
  const { data } = buildReferenceData(tables);
  assert.deepEqual(data.schedule, []);
  assert.deepEqual(data.rules, []);
  const none = buildReferenceData({});
  assert.deepEqual(none.data.clients, []);
  assert.deepEqual(none.problems, []);
});

test('doctor-procedure link to an unknown procedure is reported with table and name', () => {
  const tables = makeTables();
  tables.doctor_procedures.push({ doctor: 'Коваль', procedure: 'Невідома' });
  const { problems } = buildReferenceData(tables);
  assert.equal(problems.length, 1);
  assert.equal(problems[0].table, 'doctor_procedures');
  assert.equal(problems[0].code, 'unknown-reference');
  assert.match(problems[0].message, /Невідома/);
});

test('other links to unknown doctors, rooms and rules are reported too', () => {
  const tables = makeTables();
  tables.work_schedule.push({ doctor: 'Привид', day: 'Вт', start: '09:00', end: '10:00' });
  tables.procedure_rooms.push({ procedure: 'Масаж', room: 'Кабінет 9' });
  tables.rule_procedures.push({ rule_id: 7, procedure: 'Масаж' });
  const { problems } = buildReferenceData(tables);
  assert.deepEqual(problems.map((p) => p.table).sort(), ['procedure_rooms', 'rule_procedures', 'work_schedule']);
  assert.ok(problems.every((p) => p.code === 'unknown-reference'));
});

test('duplicate active client (same last name, first name and phone) is reported', () => {
  const tables = makeTables();
  tables.clients.push({ ...tables.clients[0] });
  const { problems } = buildReferenceData(tables);
  assert.equal(problems.length, 1);
  assert.equal(problems[0].code, 'duplicate');
  assert.equal(problems[0].table, 'clients');
});

test('an inactive record does not make a duplicate', () => {
  const tables = makeTables();
  tables.clients.push({ ...tables.clients[0], active: false });
  assert.deepEqual(buildReferenceData(tables).problems, []);
});

test('active procedure without a room row or without a doctor is reported', () => {
  const tables = makeTables();
  tables.procedures.push({ name: 'Пілінг', duration_min: 45, price: 1000, active: true });
  const { problems } = buildReferenceData(tables);
  assert.deepEqual(codes(problems).sort(), ['no-doctor', 'no-room']);
  assert.ok(problems.every((p) => p.record === 'Пілінг' && p.table === 'procedures'));
});

test('an inactive procedure without rows is not reported', () => {
  const tables = makeTables();
  tables.procedures.push({ name: 'Пілінг', duration_min: 45, price: 1000, active: false });
  assert.deepEqual(buildReferenceData(tables).problems, []);
});

test('empty name and unset active flag are reported, the record is kept', () => {
  const tables = makeTables();
  tables.rooms.push({ name: '  ', active: true });
  tables.doctors.push({ name: 'Новий', aliases: '' });
  const { data, problems } = buildReferenceData(tables);
  assert.deepEqual(codes(problems).sort(), ['active-unset', 'empty-name']);
  assert.equal(data.doctors.find((d) => d.name === 'Новий').active, false);
});

test('rules carry their procedures; a maximum written as text becomes a number', () => {
  const tables = makeTables();
  tables.rooms.push({ name: 'Кабінет Фізіо', active: true });
  tables.rules = [
    { rule_id: 1, room: 'Кабінет Фізіо', kind: 'Макс. одночасно', value: '3' },
    { rule_id: 2, room: 'Будь-який', kind: 'Потрібен фахівець весь час', value: 'так' },
    { rule_id: 3, room: 'Кабінет Фізіо', kind: 'Макс. одночасно', value: 'багато' },
  ];
  tables.rule_procedures = [
    { rule_id: 1, procedure: 'Будь-яка' },
    { rule_id: 2, procedure: 'Масаж' },
    { rule_id: 2, procedure: 'Консультація' },
  ];
  const { data, problems } = buildReferenceData(tables);
  assert.deepEqual(problems, []);
  assert.deepEqual(data.rules[0], { id: 1, room: 'Кабінет Фізіо', kind: 'Макс. одночасно', value: 3, procedures: ['Будь-яка'] });
  assert.deepEqual(data.rules[1].procedures, ['Масаж', 'Консультація']);
  assert.equal(data.rules[1].value, 'так');
  assert.equal(data.rules[2].value, 'багато', 'a non-numeric maximum is left for the check to report');
});

test('retired doctor stays in the data as inactive and the check reports it', () => {
  const tables = makeTables();
  tables.doctors[1].active = false;
  const { data, problems } = buildReferenceData(tables);
  assert.deepEqual(data.doctors[1], { name: 'Лисенко', active: false });
  assert.deepEqual(problems, []);
  const r = checkAppointment(data, { date: MON, start: '11:00', end: '11:30', doctor: 'Лисенко', room: 'Кабінет 1',
    client: LABEL, procedure: 'Консультація', status: 'Підтверджено' });
  assert.equal(r.ok, false);
  assert.equal(r.reasons[0].code, 'doctor');
});

test('output is accepted by checkAppointment: a valid booking passes, a wrong room is rejected', () => {
  const { data } = buildReferenceData(makeTables());
  const base = { date: MON, start: '10:00', end: '11:00', doctor: 'Коваль', client: LABEL, procedure: 'Масаж', status: 'Підтверджено' };
  assert.deepEqual(checkAppointment(data, { ...base, room: 'Кабінет 1' }), { ok: true, reasons: [] });
  const wrong = checkAppointment(data, { ...base, room: 'Кабінет 3' });
  assert.equal(wrong.ok, false);
  assert.equal(wrong.reasons[0].code, 'room-not-allowed');
  // An any-room procedure is accepted in every room of the room list.
  assert.equal(checkAppointment(data, { ...base, procedure: 'Консультація', room: 'Кабінет 2' }).ok, true);
});
