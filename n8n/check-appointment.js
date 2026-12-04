/**
 * Appointment check for the clinic booking bot.
 *
 * A pure function without dependencies, so the same file can be pasted into an n8n Code node
 * and run locally with `node --test n8n/`. It decides whether an appointment may be booked
 * given the reference data (see docs/decisions/data-storage.md, "Procedure rules"; the data is built from
 * the n8n Data Tables by n8n/reference-data.js).
 *
 * The first failing check is reported; the rule maximums report every exceeded rule.
 * Order of checks: client, doctor, doctor skill, room allowed, working hours, client busy (the same
 * client label has an overlapping appointment, whatever the doctor or room), unknown rule kind,
 * specialist busy, room busy (a room without a capacity rule hosts one appointment at a time),
 * rule maximums.
 */

/** Room value meaning "every room" and procedure value meaning "every procedure". */
const ANY_ROOM = 'Будь-який';
const ANY_PROC = 'Будь-яка';
/** Rule kinds. */
const KIND_MAX = 'Макс. одночасно';
const KIND_SPEC = 'Потрібен фахівець весь час';
const CANCELLED = 'Скасовано';
const YES = 'так';
const NO = 'ні';
const DAYS = ['Нд', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];

/** "HH:MM" (or "HH:MM:SS") to minutes since midnight. */
function minutes(time) {
  const [h, m] = String(time).split(':');
  return Number(h) * 60 + Number(m);
}

/** "YYYY-MM-DD" to the weekday label used in the working-hours data ("Пн"…"Нд"). */
function weekday(date) {
  return DAYS[new Date(`${date}T00:00:00Z`).getUTCDay()];
}

/** Whether a rule applies to an appointment: its room matches (or is "Будь-який") and its procedure is linked (or "Будь-яка" is). */
function applies(rule, appt) {
  return (rule.room === ANY_ROOM || rule.room === appt.room)
    && (rule.procedures.includes(ANY_PROC) || rule.procedures.includes(appt.procedure));
}

/** Whether two appointments overlap in time on the same date. */
function overlap(a, b) {
  return a.date === b.date && minutes(a.start) < minutes(b.end) && minutes(b.start) < minutes(a.end);
}

/**
 * Largest number of the given appointments running at one moment within the window of `appt`,
 * counting `appt` itself. The maximum of overlapping intervals is reached at the start of one of
 * them, so it is enough to evaluate the start of `appt` and the starts of members inside its window.
 */
function peak(appt, members) {
  const all = [appt, ...members];
  const s = minutes(appt.start);
  const e = minutes(appt.end);
  const moments = [s, ...members.map((m) => minutes(m.start)).filter((t) => t >= s && t < e)];
  return Math.max(...moments.map((t) => all.filter((x) => minutes(x.start) <= t && t < minutes(x.end)).length));
}

/**
 * Check one appointment.
 *
 * @param {object} data Normalised content of the reference data:
 *   `clients` (labels as shown in the drop-down), `doctors` ({name, active}), `rooms` ({name, active}),
 *   `procedureRooms` ({procedure, room}), `skills` ({doctor, procedure}),
 *   `schedule` ({doctor, day, start, end}), `rules` ({id, room, kind, value, procedures[]} — the rows of the
 *   rule list with their procedures from the rule-procedure link list), `appointments` (other appointments).
 *   A client is identified by the exact label, so namesakes with different phones are different clients.
 * @param {object} appt The appointment: {id?, date "YYYY-MM-DD", start "HH:MM", end "HH:MM", doctor,
 *   room, client, procedure, status}. An existing appointment is excluded from `data.appointments` by `id`.
 * @returns {{ok: boolean, reasons: {code: string, message: string}[]}}
 * @example
 * const r = checkAppointment(data, { date: '2026-12-07', start: '10:00', end: '10:20', doctor: 'Лисенко',
 *   room: 'Кабінет Фізіо', client: 'Іваненко Іван · +380 50 000 00 01', procedure: 'ЕФ', status: 'Підтверджено' });
 * // r.ok === false, r.reasons[0].code === 'rule-max' when ЕФ and СМТ together would exceed their maximum
 * // r.reasons[0].code === 'client-busy' when Іваненко already has an appointment that overlaps 10:00-10:20
 */
function checkAppointment(data, appt) {
  const fail = (code, message) => ({ ok: false, reasons: [{ code, message: `Помилка: ${message}` }] });
  if (appt.status === CANCELLED) return { ok: true, reasons: [] };

  if (!data.clients.includes(appt.client)) return fail('client', 'клієнта немає в списку');
  if (!data.doctors.some((d) => d.name === appt.doctor && d.active)) {
    return fail('doctor', 'лікаря немає в списку або він неактивний');
  }
  if (!data.skills.some((s) => s.doctor === appt.doctor && s.procedure === appt.procedure)) {
    return fail('skill', 'лікар не виконує цю процедуру');
  }
  const roomExists = data.rooms.some((r) => r.name === appt.room);
  const roomAllowed = data.procedureRooms.some((pr) => pr.procedure === appt.procedure
    && (pr.room === appt.room || (pr.room === ANY_ROOM && roomExists)));
  if (!roomAllowed) return fail('room-not-allowed', 'процедура не виконується в цьому кабінеті');
  const day = weekday(appt.date);
  if (!data.schedule.some((w) => w.doctor === appt.doctor && w.day === day
    && minutes(w.start) <= minutes(appt.start) && minutes(w.end) >= minutes(appt.end))) {
    return fail('schedule', 'поза графіком роботи лікаря');
  }

  const others = data.appointments.filter((o) => o.status !== CANCELLED && (appt.id === undefined || o.id !== appt.id));
  // One person cannot be in two places: no rule or room can allow it. Back-to-back appointments do not overlap.
  if (others.some((o) => o.client === appt.client && overlap(o, appt))) {
    return fail('client-busy', 'клієнт уже записаний на цей час');
  }
  const rules = data.rules.filter((r) => applies(r, appt));

  // A rule of a kind the check does not know, or with an invalid value, is an error, never ignored.
  const broken = rules.some((r) => {
    if (r.kind === KIND_MAX) return !(Number.isInteger(Number(r.value)) && Number(r.value) >= 1);
    if (r.kind === KIND_SPEC) return ![YES, NO].includes(r.value) || r.procedures.includes(ANY_PROC);
    return true;
  });
  if (broken) return fail('rule-unknown', 'у таблиці rules невідомий вид або некоректне значення правила');

  const needsSpecialist = (a) => data.rules.some((r) => r.kind === KIND_SPEC && r.value === YES && applies(r, a));
  if (needsSpecialist(appt) && others.some((o) => o.doctor === appt.doctor && overlap(o, appt) && needsSpecialist(o))) {
    return fail('doctor-busy', 'лікар зайнятий');
  }

  const sameRoom = others.filter((o) => o.room === appt.room && o.date === appt.date);
  const maxRules = rules.filter((r) => r.kind === KIND_MAX);
  const hasCapacity = maxRules.some((r) => r.procedures.includes(ANY_PROC));
  if (!hasCapacity && peak(appt, sameRoom) > 1) return fail('room-busy', 'кабінет зайнятий');

  const exceeded = maxRules.filter((r) => peak(appt, sameRoom.filter((o) => applies(r, o))) > Number(r.value));
  if (exceeded.length) {
    return {
      ok: false,
      reasons: exceeded.map((r) => ({
        code: 'rule-max',
        message: `Помилка: перевищено правило №${r.id} (максимум ${r.value})`,
      })),
    };
  }
  return { ok: true, reasons: [] };
}

if (typeof module !== 'undefined') module.exports = { checkAppointment };
