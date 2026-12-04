// Tests of checkAppointment, one per scenario of the specs procedure-room-rules and concurrency-limits.
// Run: node --test n8n/
// The data is an inline fictional fixture (physiotherapy room and rules included) and is independent of the
// test workbook made by scripts/make_test_spreadsheet.py, which has no rule sheets. The tests do not read the
// workbook. For the workbook-like data without rules see check-appointment.no-rules.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const { checkAppointment } = require('./check-appointment.js');

const PHYSIO = ['ЕФ', 'СМТ', 'Міостимуляція', 'Магнітотерапія', 'Дарсонваль', 'УЗ'];
const OLD = ['Масаж', 'Лазерна епіляція', 'Консультація', 'Мезотерапія', 'Первинний огляд', 'Чистка обличчя'];
const CLIENT = 'Іваненко Іван · +380 50 000 00 01';
const MON = '2026-12-07'; // a Monday
const NAMESAKE = 'Іваненко Іван · +380 67 000 00 99'; // the same name as CLIENT, another phone
const OTHER = 'Петренко Марія · +380 50 000 00 03';
/** Label of a distinct client, so that parallel appointments do not belong to one person. */
const clientNo = (n) => `Клієнт ${n} · +380 50 100 00 00`;

/** Fresh fixture data per test, so a test may change it freely. */
function makeData() {
  return {
    clients: [CLIENT, NAMESAKE, OTHER, ...Array.from({ length: 100 }, (_, i) => clientNo(100 + i))],
    doctors: ['Коваль', 'Лисенко', 'Ткачук'].map((name) => ({ name, active: true })),
    rooms: ['Кабінет 1', 'Кабінет 2', 'Кабінет 3', 'Кабінет Фізіо'].map((name) => ({ name, active: true })),
    procedureRooms: [
      { procedure: 'Масаж', room: 'Кабінет 1' }, { procedure: 'Масаж', room: 'Кабінет 2' },
      { procedure: 'Консультація', room: 'Будь-який' },
      ...PHYSIO.map((procedure) => ({ procedure, room: 'Кабінет Фізіо' })),
    ],
    skills: [
      ...['Масаж', 'Консультація'].map((procedure) => ({ doctor: 'Коваль', procedure })),
      ...['Лисенко', 'Ткачук'].flatMap((doctor) => PHYSIO.map((procedure) => ({ doctor, procedure }))),
    ],
    schedule: [
      ...['Пн', 'Вт', 'Ср', 'Чт', 'Пт'].flatMap((day) => ['Коваль', 'Лисенко', 'Ткачук']
        .map((doctor) => ({ doctor, day, start: '09:00', end: '18:00' }))),
    ],
    rules: [
      { id: 1, room: 'Кабінет Фізіо', kind: 'Макс. одночасно', value: 3, procedures: ['Будь-яка'] },
      { id: 2, room: 'Кабінет Фізіо', kind: 'Макс. одночасно', value: 2, procedures: ['ЕФ', 'СМТ'] },
      { id: 3, room: 'Кабінет Фізіо', kind: 'Макс. одночасно', value: 1, procedures: ['СМТ'] },
      { id: 4, room: 'Будь-який', kind: 'Потрібен фахівець весь час', value: 'так', procedures: [...OLD, 'Дарсонваль', 'УЗ'] },
    ],
    appointments: [],
  };
}

let nextId = 100;
/** An appointment in the physiotherapy room (override any field); each one has its own client. */
function phys(procedure, start, end, over = {}) {
  const id = nextId++;
  return { id, date: MON, start, end, doctor: 'Лисенко', room: 'Кабінет Фізіо', client: clientNo(id),
    procedure, status: 'Підтверджено', ...over };
}
const codes = (r) => r.reasons.map((x) => x.code);

// --- procedure-room-rules --------------------------------------------------

test('specific rooms: allowed only in the listed rooms', () => {
  const d = makeData();
  const m = (room) => ({ date: MON, start: '10:00', end: '11:00', doctor: 'Коваль', room, client: CLIENT, procedure: 'Масаж', status: 'Підтверджено' });
  assert.equal(checkAppointment(d, m('Кабінет 2')).ok, true);
  assert.deepEqual(codes(checkAppointment(d, m('Кабінет 3'))), ['room-not-allowed']);
});

test('any room: a "Будь-який" row allows every room of the room list', () => {
  const d = makeData();
  const c = (room) => ({ date: MON, start: '10:00', end: '10:30', doctor: 'Коваль', room, client: CLIENT, procedure: 'Консультація', status: 'Підтверджено' });
  assert.equal(checkAppointment(d, c('Кабінет 3')).ok, true);
  assert.deepEqual(codes(checkAppointment(d, c('Кабінет X'))), ['room-not-allowed']);
});

test('a procedure without any row is allowed nowhere', () => {
  const d = makeData();
  d.procedureRooms = d.procedureRooms.filter((r) => r.procedure !== 'Масаж');
  const r = checkAppointment(d, { date: MON, start: '10:00', end: '11:00', doctor: 'Коваль', room: 'Кабінет 1', client: CLIENT, procedure: 'Масаж', status: 'Підтверджено' });
  assert.deepEqual(codes(r), ['room-not-allowed']);
});

test('mixed rows: "Будь-який" prevails over concrete rooms', () => {
  const d = makeData();
  d.procedureRooms.push({ procedure: 'Масаж', room: 'Будь-який' });
  const r = checkAppointment(d, { date: MON, start: '10:00', end: '11:00', doctor: 'Коваль', room: 'Кабінет 3', client: CLIENT, procedure: 'Масаж', status: 'Підтверджено' });
  assert.equal(r.ok, true);
});

// --- concurrency-limits: rule contract ----------------------------------------

test('a rule for room "Будь-який" applies in every room', () => {
  const d = makeData();
  const a = { id: 1, date: MON, start: '10:00', end: '11:00', doctor: 'Коваль', room: 'Кабінет 1', client: CLIENT, procedure: 'Масаж', status: 'Підтверджено' };
  d.appointments = [a];
  const b = { id: 2, date: MON, start: '10:30', end: '11:30', doctor: 'Коваль', room: 'Кабінет 2', client: OTHER, procedure: 'Масаж', status: 'Підтверджено' };
  assert.deepEqual(codes(checkAppointment(d, b)), ['doctor-busy']); // rule 4 (any room) ties the doctor up in both rooms
});

test('a rule linked to several procedures applies to each of them', () => {
  const d = makeData();
  d.appointments = [phys('ЕФ', '10:00', '10:20'), phys('СМТ', '10:00', '10:20')];
  assert.deepEqual(codes(checkAppointment(d, phys('ЕФ', '10:00', '10:20'))), ['rule-max']);
});

test('several rules apply together and every exceeded one is listed', () => {
  const d = makeData();
  // 3 appointments at once: ЕФ, ЕФ, СМТ -> rule 2 (max 2) exceeded; capacity 3 is not
  d.appointments = [phys('ЕФ', '10:00', '10:20'), phys('ЕФ', '10:00', '10:20')];
  const r = checkAppointment(d, phys('СМТ', '10:00', '10:20'));
  assert.deepEqual(r.reasons.map((x) => x.message), ['Помилка: перевищено правило №2 (максимум 2)']);
  // a second СМТ and a ЕФ at once: a new СМТ exceeds rule 2 (3 > 2) and rule 3 (2 > 1), both are listed
  const d2 = makeData();
  d2.appointments = [phys('СМТ', '10:00', '10:20'), phys('ЕФ', '10:00', '10:20')];
  const r2 = checkAppointment(d2, phys('СМТ', '10:00', '10:20'));
  assert.deepEqual(r2.reasons.map((x) => x.message), [
    'Помилка: перевищено правило №2 (максимум 2)', 'Помилка: перевищено правило №3 (максимум 1)']);
});

test('an unknown rule kind is reported, not ignored', () => {
  const d = makeData();
  d.rules.push({ id: 5, room: 'Кабінет 2', kind: 'Невідомий вид', value: 1, procedures: ['Масаж'] });
  const r = checkAppointment(d, { date: MON, start: '10:00', end: '11:00', doctor: 'Коваль', room: 'Кабінет 2', client: CLIENT, procedure: 'Масаж', status: 'Підтверджено' });
  assert.deepEqual(codes(r), ['rule-unknown']);
});

test('a non-numeric maximum and a specialist rule linked to "Будь-яка" are reported', () => {
  const d = makeData();
  d.rules[1].value = 'два';
  assert.deepEqual(codes(checkAppointment(d, phys('ЕФ', '10:00', '10:20'))), ['rule-unknown']);
  const d2 = makeData();
  d2.rules[3].procedures.push('Будь-яка');
  assert.deepEqual(codes(checkAppointment(d2, phys('ЕФ', '10:00', '10:20'))), ['rule-unknown']);
});

// --- concurrency-limits: maximum of simultaneous appointments ------------------

test('limit on one procedure: a second СМТ at the same time is rejected', () => {
  const d = makeData();
  d.appointments = [phys('СМТ', '10:00', '10:20')];
  const r = checkAppointment(d, phys('СМТ', '10:10', '10:30'));
  assert.deepEqual(codes(r), ['rule-max']);
  assert.match(r.reasons[0].message, /№3/);
});

test('procedures counted together: one ЕФ + one СМТ accepted, two ЕФ + СМТ rejected, also when the new one is СМТ', () => {
  const d = makeData();
  d.appointments = [phys('ЕФ', '10:00', '10:20')];
  assert.equal(checkAppointment(d, phys('СМТ', '10:00', '10:20')).ok, true);
  d.appointments.push(phys('ЕФ', '10:00', '10:20'));
  assert.deepEqual(codes(checkAppointment(d, phys('СМТ', '10:00', '10:20'))), ['rule-max']); // the new one is СМТ
  assert.deepEqual(codes(checkAppointment(d, phys('ЕФ', '10:00', '10:20'))), ['rule-max']); // the new one is ЕФ
});

test('room capacity: a fourth appointment of any procedure is rejected', () => {
  const d = makeData();
  d.appointments = [phys('Міостимуляція', '11:00', '11:20'), phys('Магнітотерапія', '11:00', '11:20'), phys('ЕФ', '11:00', '11:20')];
  const r = checkAppointment(d, phys('Міостимуляція', '11:00', '11:20', { doctor: 'Ткачук' }));
  assert.deepEqual(codes(r), ['rule-max']);
  assert.match(r.reasons[0].message, /№1/);
  d.appointments.pop();
  assert.equal(checkAppointment(d, phys('Міостимуляція', '11:00', '11:20', { doctor: 'Ткачук' })).ok, true);
});

test('a room without a capacity rule hosts one appointment at a time', () => {
  const d = makeData();
  d.appointments = [{ id: 1, date: MON, start: '09:00', end: '09:45', doctor: 'Коваль', room: 'Кабінет 3', client: CLIENT, procedure: 'Консультація', status: 'Підтверджено' }];
  const r = checkAppointment(d, { date: MON, start: '09:20', end: '09:40', doctor: 'Коваль', room: 'Кабінет 3', client: OTHER, procedure: 'Консультація', status: 'Підтверджено' });
  assert.deepEqual(codes(r), ['doctor-busy']); // the same doctor, and "Консультація" ties the doctor up (rule 4)
  d.skills.push({ doctor: 'Лисенко', procedure: 'Консультація' });
  const r2 = checkAppointment(d, { date: MON, start: '09:20', end: '09:40', doctor: 'Лисенко', room: 'Кабінет 3', client: OTHER, procedure: 'Консультація', status: 'Підтверджено' });
  assert.deepEqual(codes(r2), ['room-busy']);
});

// --- concurrency-limits: specialist -------------------------------------------

test('machine procedure frees the specialist', () => {
  const d = makeData();
  d.appointments = [phys('ЕФ', '10:00', '10:20')];
  assert.equal(checkAppointment(d, phys('Міостимуляція', '10:00', '10:20')).ok, true); // same doctor, no specialist needed
});

test('two manual procedures of one specialist overlap: rejected; of two specialists: accepted', () => {
  const d = makeData();
  d.appointments = [phys('Дарсонваль', '13:00', '13:20')];
  assert.deepEqual(codes(checkAppointment(d, phys('УЗ', '13:10', '13:30'))), ['doctor-busy']);
  assert.equal(checkAppointment(d, phys('УЗ', '13:10', '13:30', { doctor: 'Ткачук' })).ok, true);
});

// --- concurrency-limits: counting ---------------------------------------------

test('overlaps that are not simultaneous are not counted together', () => {
  const d = makeData();
  // B 12:00-12:15 and C 12:20-12:40 each overlap A 12:10-12:30 but not each other: at most 2 at once
  d.appointments = [phys('ЕФ', '12:00', '12:15'), phys('ЕФ', '12:20', '12:40')];
  assert.equal(checkAppointment(d, phys('ЕФ', '12:10', '12:30')).ok, true);
});

test('limit exceeded at one moment inside the window is rejected', () => {
  const d = makeData();
  d.appointments = [phys('ЕФ', '12:00', '12:30'), phys('ЕФ', '12:20', '12:50')];
  assert.deepEqual(codes(checkAppointment(d, phys('ЕФ', '12:10', '12:40'))), ['rule-max']); // all three run 12:20-12:30
});

test('a cancelled appointment is not counted and not checked', () => {
  const d = makeData();
  d.appointments = [phys('ЕФ', '15:00', '15:20'), phys('ЕФ', '15:00', '15:20'), phys('ЕФ', '15:00', '15:20', { status: 'Скасовано' })];
  assert.equal(checkAppointment(d, phys('СМТ', '15:00', '15:20', { status: 'Скасовано' })).ok, true);
  d.appointments.pop();
  d.appointments.pop();
  assert.equal(checkAppointment(d, phys('ЕФ', '15:00', '15:20')).ok, true);
});

test('a changed duration is evaluated over its whole window', () => {
  const d = makeData();
  d.appointments = [phys('СМТ', '10:25', '10:45')];
  assert.equal(checkAppointment(d, phys('СМТ', '10:00', '10:20')).ok, true);
  assert.deepEqual(codes(checkAppointment(d, phys('СМТ', '10:00', '10:30'))), ['rule-max']); // 30 min instead of 20
});

test('an existing appointment is not counted against itself', () => {
  const d = makeData();
  const a = phys('СМТ', '10:00', '10:20');
  d.appointments = [a];
  assert.equal(checkAppointment(d, a).ok, true);
});

// --- concurrency-limits: one appointment at a time per client ------------------

/** Data where CLIENT has a massage 15:00-16:00 with Коваль in Кабінет 1; `over` changes that appointment. */
function booked(over = {}) {
  const d = makeData();
  d.appointments = [{ id: 1, date: MON, start: '15:00', end: '16:00', doctor: 'Коваль', room: 'Кабінет 1',
    client: CLIENT, procedure: 'Масаж', status: 'Підтверджено', ...over }];
  return d;
}

test('client busy: another doctor and room at an overlapping time is refused', () => {
  const r = checkAppointment(booked(), phys('ЕФ', '15:30', '15:50', { client: CLIENT }));
  assert.deepEqual(r.reasons, [{ code: 'client-busy', message: 'Помилка: клієнт уже записаний на цей час' }]);
});

test('client busy: back to back is accepted', () => {
  assert.equal(checkAppointment(booked(), phys('ЕФ', '16:00', '16:20', { client: CLIENT })).ok, true);
  assert.equal(checkAppointment(booked(), phys('ЕФ', '14:40', '15:00', { client: CLIENT })).ok, true);
});

test('client busy: a cancelled appointment does not count', () => {
  const d = booked({ status: 'Скасовано' });
  assert.equal(checkAppointment(d, phys('ЕФ', '15:30', '15:50', { client: CLIENT })).ok, true);
});

test('client busy: a namesake with another phone is another client', () => {
  assert.equal(checkAppointment(booked(), phys('ЕФ', '15:30', '15:50', { client: NAMESAKE })).ok, true);
});

// --- order of checks ------------------------------------------------------------

test('order of checks: the first failing check is reported', () => {
  const d = makeData();
  const base = phys('ЕФ', '10:00', '10:20');
  assert.deepEqual(codes(checkAppointment(d, { ...base, client: 'Невідомий' })), ['client']);
  assert.deepEqual(codes(checkAppointment(d, { ...base, doctor: 'Невідомий' })), ['doctor']);
  assert.deepEqual(codes(checkAppointment(d, { ...base, doctor: 'Коваль' })), ['skill']);
  assert.deepEqual(codes(checkAppointment(d, { ...base, room: 'Кабінет 1' })), ['room-not-allowed']);
  assert.deepEqual(codes(checkAppointment(d, { ...base, start: '06:00', end: '06:20' })), ['schedule']);
  assert.deepEqual(codes(checkAppointment(d, { ...base, date: '2026-12-06' })), ['schedule']); // Sunday
});
