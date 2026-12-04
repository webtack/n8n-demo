// Tests of checkAppointment on data shaped like the test workbook made by
// scripts/make_test_spreadsheet.py: no procedure rules (`rules: []`) and an EMPTY room cell
// in "Процедури-Кабінети" meaning "any room".
// Scenarios: openspec specs test-workbook ("Appointment check without procedure rules") and
// procedure-room-rules ("Booking validation honours the rule").
// Run: node --test n8n/
//
// Data shape (the same as in check-appointment.js):
//   clients: string[]            display names "Прізвище Ім'я · Телефон"
//   doctors / rooms: {name, active}[]
//   procedureRooms: {procedure, room}[]   room "Будь-який" is the marker for an empty cell
//   skills: {doctor, procedure}[]         schedule: {doctor, day, start, end}[]
//   rules: []                             the workbook has no rule sheets
const test = require('node:test');
const assert = require('node:assert/strict');
const { checkAppointment } = require('./check-appointment.js');

const CLIENT = 'Іваненко Іван · +380 50 000 00 01';
const MON = '2026-12-07'; // a Monday
const TUE = '2026-12-08'; // a Tuesday (the part-time doctor does not work)
const ANY = 'Будь-який'; // internal marker the function reads for an any-room row
const OTHER = 'Петренко Марія · +380 50 000 00 03'; // for a second appointment at the same time

/**
 * Build `procedureRooms` from sheet-like rows [procedure, room]. An empty string, a missing
 * field (undefined/null) or blanks in the room become the any-room marker, as the Code-node
 * normalisation of the workbook read does.
 * @example
 * toProcedureRooms([['Консультація', ''], ['Масаж', 'Кабінет 1']])
 * // [{procedure: 'Консультація', room: 'Будь-який'}, {procedure: 'Масаж', room: 'Кабінет 1'}]
 */
function toProcedureRooms(rows) {
  return rows.map(([procedure, room]) => ({
    procedure,
    room: room === undefined || room === null || String(room).trim() === '' ? ANY : room,
  }));
}

/** Fresh fixture per test: a small subset of the workbook reference data, no rules. */
function makeData() {
  const days = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт'];
  return {
    clients: [CLIENT, OTHER],
    doctors: ['Коваль', 'Шевчук', 'Лисенко'].map((name) => ({ name, active: true })),
    rooms: ['Кабінет 1', 'Кабінет 2', 'Кабінет 3'].map((name) => ({ name, active: true })),
    procedureRooms: toProcedureRooms([
      ['Консультація', ''], ['Первинний огляд', ''], ['Чистка обличчя', ''],
      ['Масаж', 'Кабінет 1'], ['Масаж', 'Кабінет 2'], ['Пілінг', 'Кабінет 3'],
    ]),
    skills: [
      ...['Консультація', 'Масаж'].map((procedure) => ({ doctor: 'Коваль', procedure })),
      ...['Консультація', 'Пілінг'].map((procedure) => ({ doctor: 'Шевчук', procedure })),
      { doctor: 'Лисенко', procedure: 'Консультація' },
    ],
    schedule: [
      ...['Коваль', 'Шевчук'].flatMap((doctor) => days.map((day) => ({ doctor, day, start: '09:00', end: '18:00' }))),
      ...['Пн', 'Ср', 'Пт'].map((day) => ({ doctor: 'Лисенко', day, start: '10:00', end: '16:00' })),
    ],
    rules: [],
    appointments: [],
  };
}

let nextId = 1;
/** A confirmed appointment; override any field. */
function appt(over = {}) {
  return { id: nextId++, date: MON, start: '10:00', end: '11:00', doctor: 'Коваль', room: 'Кабінет 1',
    client: CLIENT, procedure: 'Масаж', status: 'Підтверджено', ...over };
}
const codes = (r) => r.reasons.map((x) => x.code);

// --- test-workbook: appointment check without procedure rules -----------------

test('no rules: a room hosts one appointment at a time', () => {
  const d = makeData();
  d.appointments.push(appt({ doctor: 'Коваль', start: '10:00', end: '11:00' }));
  const r = checkAppointment(d, appt({ client: OTHER, doctor: 'Шевчук', procedure: 'Консультація', room: 'Кабінет 1', start: '10:30', end: '11:00' }));
  assert.deepEqual(codes(r), ['room-busy']);
});

test('no rules: back-to-back appointments in one room are fine', () => {
  const d = makeData();
  d.appointments.push(appt({ start: '10:00', end: '11:00' }));
  assert.equal(checkAppointment(d, appt({ doctor: 'Шевчук', procedure: 'Консультація', start: '11:00', end: '11:30' })).ok, true);
});

test('no rules: doctor without the skill is reported', () => {
  const r = checkAppointment(makeData(), appt({ doctor: 'Шевчук', procedure: 'Масаж', room: 'Кабінет 1' }));
  assert.deepEqual(codes(r), ['skill']);
});

test('no rules: a room the procedure does not allow is reported', () => {
  assert.deepEqual(codes(checkAppointment(makeData(), appt({ room: 'Кабінет 3' }))), ['room-not-allowed']);
});

test('no rules: time outside the working hours or on a day off is reported', () => {
  const d = makeData();
  assert.deepEqual(codes(checkAppointment(d, appt({ start: '08:00', end: '09:00' }))), ['schedule']);
  assert.deepEqual(codes(checkAppointment(d, appt({ doctor: 'Лисенко', procedure: 'Консультація', date: TUE, start: '11:00', end: '11:30' }))), ['schedule']);
});

test('no rules: one doctor in two rooms is NOT reported as busy (accepted gap)', () => {
  // Accepted gap, see design.md ("Doctor-busy protection is inactive in the simplified workbook"):
  // without a "Потрібен фахівець весь час" rule nothing ties the doctor up.
  const d = makeData();
  d.appointments.push(appt({ doctor: 'Коваль', room: 'Кабінет 1', start: '10:00', end: '11:00' }));
  const r = checkAppointment(d, appt({ client: OTHER, doctor: 'Коваль', room: 'Кабінет 2', start: '10:00', end: '11:00' }));
  assert.equal(r.ok, true);
});

// --- procedure-room-rules: empty room cell = any room --------------------------

test('empty, missing, null and blank room cells all mean any room', () => {
  for (const cell of ['', undefined, null, '   ']) {
    const d = makeData();
    d.procedureRooms = toProcedureRooms([['Консультація', cell]]);
    assert.deepEqual(d.procedureRooms, [{ procedure: 'Консультація', room: ANY }]);
    const r = checkAppointment(d, appt({ procedure: 'Консультація', room: 'Кабінет 3', start: '10:00', end: '10:30' }));
    assert.equal(r.ok, true, `cell ${JSON.stringify(cell)}`);
  }
  // a row that has no room field at all
  assert.deepEqual(toProcedureRooms([['Консультація']]), [{ procedure: 'Консультація', room: ANY }]);
});

test('any-room procedure is accepted in every room of the room list', () => {
  const d = makeData();
  for (const room of ['Кабінет 1', 'Кабінет 2', 'Кабінет 3']) {
    assert.equal(checkAppointment(d, appt({ procedure: 'Консультація', room, start: '10:00', end: '10:30' })).ok, true, room);
  }
});

test('any-room procedure in an unknown room is reported', () => {
  const r = checkAppointment(makeData(), appt({ procedure: 'Консультація', room: 'Кабінет X', start: '10:00', end: '10:30' }));
  assert.deepEqual(codes(r), ['room-not-allowed']);
});

test('a procedure without a row is reported', () => {
  const d = makeData();
  d.procedureRooms = d.procedureRooms.filter((r) => r.procedure !== 'Масаж');
  assert.deepEqual(codes(checkAppointment(d, appt())), ['room-not-allowed']);
});

test('mixed rows: an empty room prevails and every room is accepted', () => {
  const d = makeData();
  d.procedureRooms.push(...toProcedureRooms([['Масаж', '']]));
  assert.equal(checkAppointment(d, appt({ room: 'Кабінет 3' })).ok, true);
});
