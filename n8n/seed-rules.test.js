// Tests of the specialist rule of the fictional seed (n8n/seed/reference-data.seed.json):
// a doctor cannot have two manual procedures at once, "Лімфодренаж" does not hold the doctor,
// and rooms still host one appointment at a time.
// Scenarios: openspec specs reference-data-store ("Fictional test data").
// Run: node --test n8n/
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildReferenceData } = require('./reference-data.js');
const { checkAppointment } = require('./check-appointment.js');
const seed = require('./seed/reference-data.seed.json');

const MON = '2026-12-07'; // a Monday
const OTHER = 'Петренко Марія · +380 50 000 00 03'; // client of the existing appointment

/** A confirmed Monday 14:00-15:00 massage of Коваль in Кабінет 1; override any field. */
function appt(over = {}) {
  return { date: MON, start: '14:00', end: '15:00', doctor: 'Коваль', room: 'Кабінет 1',
    client: 'Іваненко Іван · +380 50 000 00 01', procedure: 'Масаж', status: 'Підтверджено', ...over };
}

/**
 * Reason codes of checking `next` against the seed data holding the appointment `existing`, which is given to
 * another client so that only the doctor and room limits are at play.
 */
function codes(existing, next) {
  const { data } = buildReferenceData(JSON.parse(JSON.stringify(seed)));
  data.appointments.push({ id: 1, ...existing, client: OTHER });
  return checkAppointment(data, next).reasons.map((r) => r.code);
}

test('seed: the reference data has no integrity problem', () => {
  assert.deepEqual(buildReferenceData(seed).problems, []);
});

test('seed: one doctor cannot have two manual procedures at once', () => {
  assert.deepEqual(codes(appt(), appt({ room: 'Кабінет 2' })), ['doctor-busy']);
});

test('seed: a procedure that does not hold the doctor can run in parallel', () => {
  const drainage = appt({ procedure: 'Лімфодренаж' });
  assert.deepEqual(codes(drainage, appt({ room: 'Кабінет 2' })), []);
  assert.deepEqual(codes(appt(), appt({ procedure: 'Лімфодренаж', room: 'Кабінет 2' })), []);
});

test('seed: a room still hosts one appointment at a time', () => {
  assert.deepEqual(codes(appt(), appt({ doctor: 'Бондар', start: '14:30', end: '15:30' })), ['room-busy']);
});
