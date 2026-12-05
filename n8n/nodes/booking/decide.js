// Booking decision: normalise the tables, read the sheet rows and let handleEvent decide. Writes nothing.
// `appendRow`, `cancelRow` (the status update of a cancellation) and `logRow` are null when there is nothing
// to write; the `has*` flags drive the IF nodes after this one.
// Bundled modules (see `node n8n/sync-code-nodes.js --build`); the code below the includes is this node's own.
// ---- reference-data.js (bundled by sync-code-nodes.js; edit the module, not this copy) ----
const { buildReferenceData } = (() => { const module = undefined;
/**
 * Reference-data normaliser for the clinic booking bot.
 *
 * A pure function without dependencies, so the same file can be pasted into an n8n Code node
 * (next to check-appointment.js) and run locally with `node --test n8n/`. It turns the rows of
 * the n8n Data Tables that hold the reference data into the `data` object that
 * `checkAppointment` expects, and reports broken records instead of repairing or dropping them
 * silently (see docs/reference-data.md and docs/decisions/data-storage.md).
 */

/** Room value meaning "every room" and procedure value meaning "every procedure" (as in check-appointment.js). */
const ANY_ROOM = 'Будь-який';
const ANY_PROC = 'Будь-яка';
/** Rule kind whose value is a whole number. */
const KIND_MAX = 'Макс. одночасно';

/** Trimmed text of a cell; null, undefined and non-text blanks become an empty string. */
function text(value) {
  return value === undefined || value === null ? '' : String(value).trim();
}

/**
 * Rows of one table as plain objects. A missing table, a non-array and the empty objects that an
 * empty table returns from a Get-rows node with "Always Output Data" are read as no rows.
 */
function rowsOf(table) {
  return (Array.isArray(table) ? table : []).filter((row) => row && typeof row === 'object' && Object.keys(row).length > 0);
}

/** Whether the `active` flag of a row is on: boolean true or the text "так" / "true". */
function isActive(row) {
  return row.active === true || ['так', 'true'].includes(text(row.active).toLowerCase());
}

/** Whether the `active` cell of a row was left unset (null, missing or blank). */
function activeUnset(row) {
  return text(row.active) === '';
}

/**
 * Build the data for `checkAppointment` from the rows of the reference tables.
 *
 * @param {object} tables Rows of each table as arrays of plain objects (the `json` of the n8n items).
 *   Keys are the table names: `clients` ({last_name, first_name, phone, note, active}),
 *   `doctors` ({name, aliases, active}), `rooms` ({name, active}), `procedures` ({name, duration_min, price, active}),
 *   `procedure_rooms` ({procedure, room}), `doctor_procedures` ({doctor, procedure}),
 *   `work_schedule` ({doctor, day, start, end}), `rules` ({rule_id, room, kind, value}),
 *   `rule_procedures` ({rule_id, procedure}), `admins` ({name, telegram_id, active}).
 *   A missing table or a table with no rows reads as an empty list. Rows that are empty objects are dropped.
 * @returns {{data: object, problems: {table: string, record: string, code: string, message: string}[]}}
 *   `data` has the shape documented in check-appointment.js with `appointments: []`. Inactive clients are not
 *   offered; doctors and rooms keep their `active` flag; an empty, missing or blank room of a procedure-room
 *   row becomes "Будь-який"; a "Макс. одночасно" value written as whole-number text becomes a number.
 *   `problems` lists every integrity problem (codes: `empty-name`, `active-unset`, `duplicate`,
 *   `unknown-reference`, `no-room`, `no-doctor`); the function never throws on bad data and never drops a
 *   record because of a problem. Administrators are only checked for problems, they are not part of `data`.
 * @example
 * const { data, problems } = buildReferenceData({
 *   clients: [{ last_name: 'Іваненко', first_name: 'Іван', phone: '+380 50 000 00 01', active: true }],
 *   doctors: [{ name: 'Коваль', aliases: '', active: true }],
 *   rooms: [{ name: 'Кабінет 1', active: true }],
 *   procedures: [{ name: 'Масаж', duration_min: 60, price: 800, active: true }],
 *   procedure_rooms: [{ procedure: 'Масаж', room: '' }],
 *   doctor_procedures: [{ doctor: 'Коваль', procedure: 'Масаж' }],
 * });
 * // data.clients[0] === 'Іваненко Іван · +380 50 000 00 01'
 * // data.procedureRooms[0] === { procedure: 'Масаж', room: 'Будь-який' }; problems.length === 0
 */
function buildReferenceData(tables) {
  const t = tables || {};
  const problems = [];
  const report = (table, record, code, message) => problems.push({ table, record, code, message });

  const clientRows = rowsOf(t.clients);
  const doctorRows = rowsOf(t.doctors);
  const roomRows = rowsOf(t.rooms);
  const procedureRows = rowsOf(t.procedures);
  const adminRows = rowsOf(t.admins);

  /** Report empty names, unset active flags and duplicates among active records of one list. */
  const checkList = (table, rows, labelOf, partsOf) => {
    const seen = new Set();
    rows.forEach((row) => {
      const label = labelOf(row);
      if (partsOf(row).some((part) => text(part) === '')) {
        report(table, label || '(empty)', 'empty-name', `A required name in table "${table}" is empty`);
        return;
      }
      if (activeUnset(row)) {
        report(table, label, 'active-unset', `The "active" flag of "${label}" in table "${table}" is not set; it is read as inactive`);
      }
      if (!isActive(row)) return;
      if (seen.has(label)) report(table, label, 'duplicate', `"${label}" is listed more than once among active records of table "${table}"`);
      seen.add(label);
    });
  };

  const clientLabel = (c) => `${text(c.last_name)} ${text(c.first_name)} · ${text(c.phone)}`;
  checkList('clients', clientRows, clientLabel, (c) => [c.last_name, c.first_name]);
  checkList('doctors', doctorRows, (d) => text(d.name), (d) => [d.name]);
  checkList('rooms', roomRows, (r) => text(r.name), (r) => [r.name]);
  checkList('procedures', procedureRows, (p) => text(p.name), (p) => [p.name]);
  checkList('admins', adminRows, (a) => text(a.name), (a) => [a.name]);

  const doctorNames = new Set(doctorRows.map((d) => text(d.name)));
  const roomNames = new Set(roomRows.map((r) => text(r.name)));
  const procedureNames = new Set(procedureRows.map((p) => text(p.name)));

  /** Report a name that is not in its list. `allowed` are markers that are always valid. */
  const requireKnown = (table, record, kind, name, known, allowed = []) => {
    if (name === '') {
      report(table, record, 'empty-name', `The ${kind} of ${record} in table "${table}" is empty`);
    } else if (!known.has(name) && !allowed.includes(name)) {
      report(table, record, 'unknown-reference', `Table "${table}" names ${kind} "${name}" that is not in its list`);
    }
  };

  const procedureRooms = rowsOf(t.procedure_rooms).map((row) => {
    const procedure = text(row.procedure);
    const room = text(row.room) === '' ? ANY_ROOM : text(row.room);
    requireKnown('procedure_rooms', `${procedure} → ${room}`, 'procedure', procedure, procedureNames);
    requireKnown('procedure_rooms', `${procedure} → ${room}`, 'room', room, roomNames, [ANY_ROOM]);
    return { procedure, room };
  });

  const skills = rowsOf(t.doctor_procedures).map((row) => {
    const doctor = text(row.doctor);
    const procedure = text(row.procedure);
    requireKnown('doctor_procedures', `${doctor} → ${procedure}`, 'doctor', doctor, doctorNames);
    requireKnown('doctor_procedures', `${doctor} → ${procedure}`, 'procedure', procedure, procedureNames);
    return { doctor, procedure };
  });

  const schedule = rowsOf(t.work_schedule).map((row) => {
    const entry = { doctor: text(row.doctor), day: text(row.day), start: text(row.start), end: text(row.end) };
    requireKnown('work_schedule', `${entry.doctor} ${entry.day}`, 'doctor', entry.doctor, doctorNames);
    return entry;
  });

  const ruleRows = rowsOf(t.rules);
  const ruleIds = new Set(ruleRows.map((r) => text(r.rule_id)));
  const links = rowsOf(t.rule_procedures);
  const rules = ruleRows.map((row) => {
    const id = text(row.rule_id);
    const room = text(row.room);
    const kind = text(row.kind);
    const raw = text(row.value);
    requireKnown('rules', `rule ${id}`, 'room', room, roomNames, [ANY_ROOM]);
    return {
      id: /^\d+$/.test(id) ? Number(id) : id,
      room,
      kind,
      // Only the maximum is numeric; any other kind and any non-numeric text stay as written so the check reports them.
      value: kind === KIND_MAX && /^\d+$/.test(raw) ? Number(raw) : raw,
      procedures: links.filter((l) => text(l.rule_id) === id).map((l) => text(l.procedure)),
    };
  });
  links.forEach((row) => {
    const id = text(row.rule_id);
    const procedure = text(row.procedure);
    if (!ruleIds.has(id)) {
      report('rule_procedures', `rule ${id} → ${procedure}`, 'unknown-reference', `Table "rule_procedures" names rule "${id}" that is not in table "rules"`);
    }
    requireKnown('rule_procedures', `rule ${id} → ${procedure}`, 'procedure', procedure, procedureNames, [ANY_PROC]);
  });

  // An active procedure must be bookable: an allowed-room row and an active doctor who performs it.
  const activeDoctors = new Set(doctorRows.filter(isActive).map((d) => text(d.name)));
  procedureRows.filter((p) => isActive(p) && text(p.name) !== '').forEach((p) => {
    const name = text(p.name);
    if (!procedureRooms.some((pr) => pr.procedure === name)) {
      report('procedures', name, 'no-room', `Active procedure "${name}" has no row in "procedure_rooms", so it cannot be booked in any room`);
    }
    if (!skills.some((s) => s.procedure === name && activeDoctors.has(s.doctor))) {
      report('procedures', name, 'no-doctor', `Active procedure "${name}" has no active doctor in "doctor_procedures"`);
    }
  });

  const data = {
    clients: clientRows.filter((c) => isActive(c) && text(c.last_name) !== '' && text(c.first_name) !== '').map(clientLabel),
    doctors: doctorRows.map((d) => ({ name: text(d.name), active: isActive(d) })),
    rooms: roomRows.map((r) => ({ name: text(r.name), active: isActive(r) })),
    procedureRooms,
    skills,
    schedule,
    rules,
    appointments: [],
  };
  return { data, problems };
}

return { buildReferenceData }; })();
// ---- end of reference-data.js ----
// ---- check-appointment.js (bundled by sync-code-nodes.js; edit the module, not this copy) ----
const { checkAppointment } = (() => { const module = undefined;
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

return { checkAppointment }; })();
// ---- end of check-appointment.js ----
// ---- book-appointment.js (bundled by sync-code-nodes.js; edit the module, not this copy) ----
const { handleEvent } = (() => { const module = undefined;
/**
 * Booking logic for the clinic booking bot: book at a given time, search for free time first, or cancel
 * an appointment that has not started.
 *
 * Pure functions without dependencies and without I/O, so the same file can be pasted into an
 * n8n Code node and run locally with `node --test n8n/`. The language model only extracts the
 * fields of a request; everything here is deterministic. Behaviour: openspec capabilities
 * `appointment-booking`, `appointment-sheet`, `free-slot-search` and `appointment-cancellation`.
 *
 * The appointment check itself is not imported: `buildOptions` receives it as a parameter
 * (`checkAppointment` from check-appointment.js), which keeps this file self-contained for n8n.
 */

/** Status of a booked appointment and of a cancelled one in the sheet "Записи". */
const STATUS_CONFIRMED = 'Підтверджено';
const STATUS_CANCELLED = 'Скасовано';
/** Maximum number of options shown to the administrator. */
const MAX_OPTIONS = 3;
/** Code of the check's "procedure is not done in this room" refusal. */
const ROOM_NOT_ALLOWED = 'room-not-allowed';
/** Largest number of free slots offered: the longest button list the workflow can render. */
const MAX_SLOTS = 8;
/** Days searched when the request names none: today and the 13 days after it. */
const SEARCH_DAYS = 14;
/** Step between the start times that are tried, in minutes. */
const SLOT_STEP = 30;
/** Parts of the day by the start of the appointment (`from` inclusive, `to` exclusive, minutes). */
const DAY_PARTS = [
  { key: 'morning', label: 'Зранку', from: 0, to: 12 * 60 },
  { key: 'afternoon', label: 'Після обіду', from: 12 * 60, to: 17 * 60 },
  { key: 'evening', label: 'Ввечері', from: 17 * 60, to: 24 * 60 },
];
/** Weekday labels of the working-hours data, Sunday first. */
const WEEKDAYS = ['Нд', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
/** Column headers of the sheet "Записи", in order. Rows read from the sheet are keyed by them. */
const COLUMNS = ['Номер', 'Дата', 'Початок', 'Кінець', 'Лікар', 'Кабінет', 'Клієнт', 'Процедура', 'Ціна', 'Статус', 'Створив', 'Створено'];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Trimmed text of any cell value; null and undefined become an empty string. */
function text(value) {
  return value === undefined || value === null ? '' : String(value).trim();
}

/** Case-insensitive form of a name for comparisons. */
function norm(value) {
  return text(value).toLowerCase();
}

/** Whether `date` is a real calendar date written as YYYY-MM-DD. */
function isDate(date) {
  if (!DATE_RE.test(date)) return false;
  const d = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date;
}

/** "HH:MM" to minutes since midnight. */
function toMinutes(time) {
  const [h, m] = time.split(':');
  return Number(h) * 60 + Number(m);
}

/** Minutes since midnight to "HH:MM". */
function toTime(total) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

/** "YYYY-MM-DD" to the weekday label of the working-hours data. */
function weekday(date) {
  return WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()];
}

/** The date `days` days after `date` (YYYY-MM-DD). */
function addDays(date, days) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Find the active clients that match the name in a request.
 *
 * @param {string[]} labels Client labels as built by buildReferenceData: `Last First · phone`
 *   (only active clients are in this list).
 * @param {string} name Surname from the message, in any letter case. The language model sometimes returns
 *   the first name here too ("Петренко Марія" or "Марія Петренко"); it then has to match the client.
 * @param {string} [firstName] First name from the message; when given, it narrows the match.
 * @returns {{label: string, lastName: string, firstName: string, phone: string}[]} Matches in list order;
 *   an empty array means "not found", several mean namesakes.
 * @example
 * matchClients(['Іваненко Іван · +380 50 000 00 01', 'Іваненко Олена · +380 67 000 00 02'], 'іваненко');
 * // two matches (namesakes)
 * matchClients(['Іваненко Іван · +380 50 000 00 01', 'Іваненко Олена · +380 67 000 00 02'], 'Іваненко', 'Олена');
 * // one match: Іваненко Олена
 * matchClients(['Іваненко Іван · +380 50 000 00 01', 'Іваненко Олена · +380 67 000 00 02'], 'Іваненко Олена');
 * // the same one match
 */
function matchClients(labels, name, firstName) {
  const words = norm(name).split(/\s+/).filter(Boolean);
  const first = norm(firstName);
  if (words.length === 0) return [];
  return (labels || [])
    .map((label) => {
      const [name, ...phone] = String(label).split(' · ');
      const [l, ...f] = name.trim().split(/\s+/);
      return { label, lastName: l || '', firstName: f.join(' '), phone: phone.join(' · ') };
    })
    .filter((c) => {
      const at = words.indexOf(norm(c.lastName));
      if (at === -1) return false;
      // Whatever stands next to the surname has to be this client's first name.
      const rest = words.filter((_, i) => i !== at).join(' ');
      const given = norm(c.firstName);
      return (rest === '' || rest === given) && (first === '' || first === given);
    });
}

/**
 * Validate a parsed request before any lookup.
 *
 * A request without `time` is a search for free time: then the date is optional too.
 *
 * @param {object} request Fields extracted from the message: `client_name`, `procedure`; optional
 *   `date` (YYYY-MM-DD), `time` (HH:MM), `client_first_name`, `doctor`, `duration_min` and, for a search,
 *   `after_time` and `before_time` (HH:MM), which are ignored when `time` is given.
 * @param {{name: string, duration_min: number, price: number, active: boolean}[]} procedures Rows of the
 *   `procedures` table.
 * @param {string} now Current local date and time as `YYYY-MM-DD HH:MM`.
 * @returns {{ok: boolean, missing: string[], errors: {code: string, message: string}[],
 *   procedure: object|null, start: string, end: string, duration: number}}
 *   `missing` names absent fields in Ukrainian ("клієнт", "процедура", and "дата" when a time is given
 *   without it); `errors` holds codes `unknown-procedure`, `bad-date`, `bad-time` (also for a bound),
 *   `past` (a past time, or a past day of a search), `bad-duration`, `after-midnight`.
 *   `procedure` is the matched active procedure row; `end` is start plus the duration; `start` and `end`
 *   are empty for a search.
 * @example
 * validateRequest({ client_name: 'Іваненко', procedure: 'масаж', date: '2026-12-08', time: '15:00' },
 *   [{ name: 'Масаж', duration_min: 60, price: 800, active: true }], '2026-12-07 10:00');
 * // { ok: true, start: '15:00', end: '16:00', duration: 60, procedure: {name: 'Масаж', ...}, ... }
 * validateRequest({ client_name: 'Іваненко', procedure: 'масаж' },
 *   [{ name: 'Масаж', duration_min: 60, price: 800, active: true }], '2026-12-07 10:00');
 * // { ok: true, start: '', end: '', duration: 60, ... }: free time is searched
 */
function validateRequest(request, procedures, now) {
  const r = request || {};
  const missing = [];
  const errors = [];
  if (text(r.client_name) === '') missing.push('клієнт');
  if (text(r.procedure) === '') missing.push('процедура');
  const searching = text(r.time) === '';
  if (!searching && text(r.date) === '') missing.push('дата');

  const procedure = text(r.procedure) === ''
    ? null
    : (procedures || []).find((p) => p.active && norm(p.name) === norm(r.procedure)) || null;
  if (text(r.procedure) !== '' && !procedure) {
    errors.push({ code: 'unknown-procedure', message: `Процедуру «${text(r.procedure)}» не знайдено` });
  }
  if (text(r.date) !== '' && !isDate(text(r.date))) {
    errors.push({ code: 'bad-date', message: `Некоректна дата «${text(r.date)}»` });
  }
  (searching ? [r.after_time, r.before_time] : [r.time]).map(text).forEach((value) => {
    if (value !== '' && !TIME_RE.test(value)) errors.push({ code: 'bad-time', message: `Некоректний час «${value}»` });
  });

  const hasDuration = text(r.duration_min) !== '';
  const duration = hasDuration ? Number(r.duration_min) : (procedure ? Number(procedure.duration_min) : 0);
  if (hasDuration && !(Number.isInteger(duration) && duration > 0)) {
    errors.push({ code: 'bad-duration', message: `Некоректна тривалість «${text(r.duration_min)}»` });
  }

  const start = text(r.time);
  let end = '';
  if (TIME_RE.test(start) && Number.isInteger(duration) && duration > 0) {
    const total = toMinutes(start) + duration;
    if (total > 24 * 60 - 1) {
      errors.push({ code: 'after-midnight', message: 'Запис виходить за межі доби' });
    } else {
      end = toTime(total);
    }
  }

  const pastDay = searching && now && text(r.date) < now.slice(0, 10);
  const pastTime = TIME_RE.test(start) && now && `${text(r.date)} ${start}` < now;
  if (isDate(text(r.date)) && (pastDay || pastTime)) {
    errors.push({ code: 'past', message: 'Цей час уже минув' });
  }

  return { ok: missing.length === 0 && errors.length === 0, missing, errors, procedure, start, end, duration };
}

/**
 * The doctors tried for a request: the named one (never replaced), or every active doctor who performs
 * the procedure. `reason` says why there is none.
 */
function candidateDoctors(data, request) {
  const doctors = data.doctors.map((d, index) => ({ ...d, index })).filter((d) => d.active);
  const named = text(request.doctor) !== '';
  const candidates = named
    ? doctors.filter((d) => norm(d.name) === norm(request.doctor))
    : doctors.filter((d) => data.skills.some((s) => s.doctor === d.name && s.procedure === request.procedure));
  if (candidates.length > 0) return { candidates, reason: null };
  return {
    candidates,
    reason: named
      ? { code: 'doctor', message: `Помилка: лікаря «${text(request.doctor)}» немає в списку або він неактивний` }
      : { code: 'skill', message: 'Помилка: жоден лікар не виконує цю процедуру' },
  };
}

/**
 * Build the options (doctor and room pairs) the administrator can pick from.
 *
 * Every candidate pair is run through the appointment check. A named doctor is the only one tried and is
 * never replaced by another; an omitted doctor means every active doctor who performs the procedure.
 * Accepted pairs are ordered by how many non-cancelled appointments the doctor has that day (fewest first),
 * then by the doctor's position in `data.doctors`, then by the room's position in `data.rooms`, and cut to
 * three.
 *
 * @param {object} data Reference data with `appointments` filled from the sheet (shape: check-appointment.js).
 * @param {{client: string, procedure: string, date: string, start: string, end: string, doctor?: string}} request
 *   `client` is the exact client label; `doctor` is the doctor named in the message, if any.
 * @param {function(object, object): {ok: boolean, reasons: {code: string, message: string}[]}} check
 *   The appointment check, `checkAppointment`.
 * @returns {{options: {doctor: string, room: string}[], reasons: {code: string, message: string}[]}}
 *   `options` has at most 3 pairs; when it is empty, `reasons` holds the distinct reasons from the check
 *   (or `doctor` / `skill` when no doctor qualifies at all). The "procedure is not done in this room" reason
 *   is left out when the procedure is allowed in at least one tried room, so only real causes are shown.
 * @example
 * const { options } = buildOptions(data, { client, procedure: 'Масаж', date: '2026-12-07', start: '10:00',
 *   end: '11:00' }, checkAppointment);
 * // [{doctor: 'Коваль', room: 'Кабінет 1'}, ...] with at most 3 entries
 */
function buildOptions(data, request, check) {
  const reasons = [];
  const addReason = (reason) => {
    if (!reasons.some((x) => x.message === reason.message)) reasons.push(reason);
  };

  const { candidates, reason } = candidateDoctors(data, request);
  if (reason) return { options: [], reasons: [reason] };

  const rooms = data.rooms.map((r, index) => ({ ...r, index })).filter((r) => r.active);
  const load = (doctor) => data.appointments
    .filter((a) => a.status !== STATUS_CANCELLED && a.doctor === doctor && a.date === request.date).length;

  const accepted = [];
  let pairs = 0;
  let roomRefusals = 0;
  candidates.forEach((d) => {
    rooms.forEach((room) => {
      const result = check(data, {
        date: request.date, start: request.start, end: request.end, doctor: d.name, room: room.name,
        client: request.client, procedure: request.procedure, status: STATUS_CONFIRMED,
      });
      if (result.ok) accepted.push({ doctor: d.name, room: room.name, load: load(d.name), d: d.index, r: room.index });
      else {
        if (result.reasons.some((x) => x.code === ROOM_NOT_ALLOWED)) roomRefusals += 1;
        result.reasons.forEach(addReason);
      }
      pairs += 1;
    });
  });
  if (accepted.length === 0 && rooms.length === 0) {
    addReason({ code: 'room', message: 'Помилка: немає активних кабінетів' });
  }

  // A "wrong room" reason is noise when the procedure can be done in some other room: the room check runs
  // before the schedule and conflict checks, so a pair without it was refused for a different, real reason.
  const visible = accepted.length === 0 && roomRefusals > 0 && roomRefusals < pairs
    ? reasons.filter((x) => x.code !== ROOM_NOT_ALLOWED) : reasons;

  accepted.sort((a, b) => a.load - b.load || a.d - b.d || a.r - b.r);
  return {
    options: accepted.slice(0, MAX_OPTIONS).map(({ doctor, room }) => ({ doctor, room })),
    reasons: accepted.length === 0 ? visible : [],
  };
}

/** Whether every cell of a sheet row is empty. */
function isBlankRow(row) {
  return COLUMNS.every((c) => text(row[c]) === '');
}

/** Names of the cells that make a sheet row unreadable; empty for a readable row. */
function badCells(row) {
  const bad = [];
  if (!/^\d+$/.test(text(row['Номер']))) bad.push('номер');
  if (!isDate(text(row['Дата']))) bad.push('дата');
  if (!TIME_RE.test(text(row['Початок']))) bad.push('початок');
  if (!TIME_RE.test(text(row['Кінець']))) bad.push('кінець');
  ['Лікар', 'Кабінет', 'Клієнт', 'Процедура', 'Статус'].forEach((c) => {
    if (text(row[c]) === '') bad.push(c.toLowerCase());
  });
  if (bad.length === 0 && toMinutes(text(row['Початок'])) >= toMinutes(text(row['Кінець']))) bad.push('початок/кінець');
  return bad;
}

/** The report about an unreadable row. */
function problem(row, bad) {
  return { row, message: `Рядок ${row} аркуша «Записи» не читається (${bad.join(', ')})` };
}

/**
 * Turn the rows of the sheet "Записи" into the `appointments` list of the check.
 *
 * Cancelled rows and fully blank rows are left out. A row that cannot be read (number, date, times or a
 * required cell) is never skipped silently: it is reported with its sheet row number (the `row_number` field the
 * n8n Google Sheets node adds, else position + 2 because the header is row 1)
 * when its date is the requested `date` or is itself unreadable; a broken row of another day is ignored.
 *
 * @param {object[]} rows Rows keyed by COLUMNS (as the n8n Google Sheets node returns them), data rows only.
 * @param {string} date Requested date `YYYY-MM-DD`; limits which broken rows are reported.
 * @returns {{appointments: object[], problems: {row: number, message: string}[]}}
 * @example
 * readAppointments([{ Номер: '1', Дата: '2026-12-07', Початок: '10:00', Кінець: '11:00', Лікар: 'Коваль',
 *   Кабінет: 'Кабінет 1', Клієнт: 'Іваненко Іван · +380 50 000 00 01', Процедура: 'Масаж', Статус: 'Підтверджено' }],
 *   '2026-12-07');
 * // { appointments: [{id: 1, date: '2026-12-07', start: '10:00', end: '11:00', doctor: 'Коваль', ...}], problems: [] }
 */
function readAppointments(rows, date) {
  const appointments = [];
  const problems = [];
  (rows || []).forEach((row, index) => {
    if (isBlankRow(row)) return;
    const status = text(row['Статус']);
    if (status === STATUS_CANCELLED) return;
    const rowNumber = Number(row.row_number) || index + 2;
    const rowDate = text(row['Дата']);
    const bad = badCells(row);
    if (bad.length > 0) {
      if (!isDate(rowDate) || rowDate === date) {
        problems.push(problem(rowNumber, bad));
      }
      return;
    }
    appointments.push({
      id: Number(text(row['Номер'])),
      date: rowDate,
      start: text(row['Початок']),
      end: text(row['Кінець']),
      doctor: text(row['Лікар']),
      room: text(row['Кабінет']),
      client: text(row['Клієнт']),
      procedure: text(row['Процедура']),
      status,
    });
  });
  return { appointments, problems };
}

/**
 * Number for the next appointment: the highest whole number in the sheet (cancelled rows included) plus one.
 *
 * @param {object[]} rows Rows of the sheet "Записи", keyed by COLUMNS.
 * @returns {number} 1 when the sheet has no numbered rows.
 * @example
 * nextNumber([{ Номер: '11' }, { Номер: '12' }]); // 13
 */
function nextNumber(rows) {
  const numbers = (rows || []).map((r) => text(r['Номер'])).filter((n) => /^\d+$/.test(n)).map(Number);
  return numbers.length === 0 ? 1 : Math.max(...numbers) + 1;
}

/**
 * Build the row to append to "Записи".
 *
 * @param {object} a `number`, `date`, `start`, `end`, `doctor`, `room`, `client` (label), `procedure`,
 *   `price` (of the procedure at this moment), `creator` (administrator name) and `now`
 *   (creation time, `YYYY-MM-DD HH:MM`).
 * @returns {object} The row keyed by COLUMNS, with the status "Підтверджено"; dates and times stay text.
 * @example
 * toAppointmentRow({ number: 13, date: '2026-12-08', start: '15:00', end: '16:00', doctor: 'Коваль',
 *   room: 'Кабінет 1', client: 'Іваненко Іван · +380 50 000 00 01', procedure: 'Масаж', price: 800,
 *   creator: 'Тест Адмін А', now: '2026-12-07 10:00' });
 * // { Номер: 13, Дата: '2026-12-08', ..., Ціна: 800, Статус: 'Підтверджено', Створив: 'Тест Адмін А', Створено: '2026-12-07 10:00' }
 */
function toAppointmentRow(a) {
  return {
    'Номер': a.number,
    'Дата': a.date,
    'Початок': a.start,
    'Кінець': a.end,
    'Лікар': a.doctor,
    'Кабінет': a.room,
    'Клієнт': a.client,
    'Процедура': a.procedure,
    'Ціна': a.price,
    'Статус': STATUS_CONFIRMED,
    'Створив': a.creator,
    'Створено': a.now,
  };
}

/**
 * Find free slots for a procedure. A slot is a start on a half hour, not earlier than `now`, for which
 * `buildOptions` accepts at least one doctor and room; it carries the first accepted pair. Slots of a day do
 * not overlap (earliest first, the next one starts no earlier than the previous one ends), and at most 8 are
 * returned. The named day is searched alone, otherwise today and the 13 days after it.
 *
 * @param {object} data Reference data (shape: check-appointment.js); `appointments` is taken from `rows`.
 * @param {{client: string, procedure: string, duration: number, date?: string, doctor?: string,
 *   dayPart?: string, after?: string, before?: string}} request `duration` in minutes; `dayPart` is `morning`
 *   (start before 12:00), `afternoon` (12:00 up to 17:00) or `evening` (from 17:00), any other value is
 *   ignored; `after` keeps slots that start at it or later, `before` slots that end no later than it.
 * @param {function(object, object): {ok: boolean, reasons: object[]}} check The appointment check.
 * @param {object[]} rows Rows of the sheet "Записи".
 * @param {string} now Current local date and time as `YYYY-MM-DD HH:MM`.
 * @returns {{slots: {date: string, start: string, end: string, doctor: string, room: string}[],
 *   reasons: {code: string, message: string}[], date: string,
 *   problems: {row: number, message: string}[]}} `reasons` explains an empty result when no doctor can be
 *   tried, the named doctor does not perform the procedure, or none of the tried doctors works on the named day. A non-empty `problems` (unreadable rows of the day
 *   `date`) stops the search and leaves `slots` empty.
 * @example
 * findSlots(data, { client, procedure: 'Масаж', duration: 60, date: '2026-12-07', after: '16:00' },
 *   checkAppointment, [], '2026-12-01 10:00').slots;
 * // [{date: '2026-12-07', start: '16:00', end: '17:00', doctor: 'Коваль', room: 'Кабінет 1'}, ...]
 */
function findSlots(data, request, check, rows, now) {
  const result = (slots, reasons = [], problems = [], date = '') => ({ slots, reasons, problems, date });
  const { candidates, reason } = candidateDoctors(data, request);
  if (reason) return result([], [reason]);

  // Only a named doctor can lack the skill: the others are picked by it.
  if (!candidates.some((d) => data.skills.some((s) => s.doctor === d.name && s.procedure === request.procedure))) {
    return result([], [{ code: 'skill', message: 'Помилка: лікар не виконує цю процедуру' }]);
  }

  const named = text(request.date);
  const today = now.slice(0, 10);
  const days = named !== '' ? [named] : Array.from({ length: SEARCH_DAYS }, (_, n) => addDays(today, n));
  const part = DAY_PARTS.find((x) => x.key === request.dayPart);
  const after = text(request.after) === '' ? 0 : toMinutes(request.after);
  const before = text(request.before) === '' ? 24 * 60 - 1 : toMinutes(request.before);

  const slots = [];
  for (const date of days) {
    if (slots.length >= MAX_SLOTS) break;
    const starts = [];
    for (let from = 0; from < 24 * 60; from += SLOT_STEP) {
      const to = from + request.duration;
      if (`${date} ${toTime(from)}` < now || from < after || to > before) continue;
      if (part && (from < part.from || from >= part.to)) continue;
      starts.push(from);
    }
    if (starts.length === 0) continue;

    const read = readAppointments(rows, date);
    if (read.problems.length > 0) return result([], [], read.problems, date);
    const day = { ...data, appointments: read.appointments };
    let freeFrom = 0;
    for (const from of starts) {
      if (from < freeFrom || slots.length >= MAX_SLOTS) continue;
      const start = toTime(from);
      const end = toTime(from + request.duration);
      const [pair] = buildOptions(day, {
        client: request.client, procedure: request.procedure, doctor: request.doctor, date, start, end,
      }, check).options;
      if (!pair) continue;
      slots.push({ date, start, end, ...pair });
      freeFrom = from + request.duration;
    }
  }

  const works = (d) => data.schedule.some((w) => w.doctor === d.name && w.day === weekday(named));
  if (slots.length === 0 && named !== '' && !candidates.some(works)) {
    return result([], [{ code: 'schedule', message: 'Помилка: поза графіком роботи лікаря' }]);
  }
  return result(slots);
}

/**
 * The appointments of the sheet that a cancellation request can mean: not cancelled, not started before
 * `now`, of a client whose label matches the name (matched against the labels in the sheet, so a client
 * who was deactivated since is found too) and equal to every other detail the request names.
 *
 * An unreadable row that is not cancelled is reported instead of being skipped when it could be such an
 * appointment: its date is today, later or unreadable, and its client cell matches the name or is empty.
 *
 * @param {object[]} rows Rows of the sheet "Записи", keyed by COLUMNS.
 * @param {{client_name: string, client_first_name?: string, date?: string, time?: string, doctor?: string,
 *   procedure?: string}} request Fields of the message; `time` is the start of the existing appointment.
 * @param {string} now Current local date and time as `YYYY-MM-DD HH:MM`.
 * @returns {{appointments: {number: number, client: string, procedure: string, doctor: string, room: string,
 *   date: string, start: string, end: string, price: string}[], problems: {row: number, message: string}[]}}
 *   `appointments` are ordered by date and start.
 * @example
 * findCancellable(rows, { client_name: 'Петренко', date: '2026-12-10' }, '2026-12-01 10:00').appointments;
 * // [{ number: 12, client: 'Петренко Марія · +380 50 000 00 03', date: '2026-12-10', start: '15:00', ... }]
 */
function findCancellable(rows, request, now) {
  const r = request || {};
  const isClient = (label) => matchClients([label], r.client_name, r.client_first_name).length > 0;
  const wanted = [['date', r.date], ['start', r.time], ['doctor', r.doctor], ['procedure', r.procedure]]
    .filter(([, value]) => text(value) !== '');
  const appointments = [];
  const problems = [];
  (rows || []).forEach((row, index) => {
    if (isBlankRow(row) || text(row['Статус']) === STATUS_CANCELLED) return;
    const client = text(row['Клієнт']);
    const date = text(row['Дата']);
    const bad = badCells(row);
    if (bad.length > 0) {
      if ((!isDate(date) || date >= now.slice(0, 10)) && (client === '' || isClient(client))) {
        problems.push(problem(Number(row.row_number) || index + 2, bad));
      }
      return;
    }
    const a = {
      number: Number(text(row['Номер'])), client, procedure: text(row['Процедура']), doctor: text(row['Лікар']),
      room: text(row['Кабінет']), date, start: text(row['Початок']), end: text(row['Кінець']), price: text(row['Ціна']),
    };
    if (`${a.date} ${a.start}` < now || !isClient(client)) return;
    if (wanted.every(([key, value]) => norm(a[key]) === norm(value))) appointments.push(a);
  });
  appointments.sort((a, b) => `${a.date} ${a.start}`.localeCompare(`${b.date} ${b.start}`));
  return { appointments, problems };
}

/**
 * Callback data of the buttons: `cl:<draft>:<n>` client, `pd:<draft>:<n>` part of the day,
 * `op:<draft>:<n>` option or free slot (or the appointment to cancel), `yes:<draft>`, `no:<draft>`.
 */
const CALLBACK_RE = /^(cl|pd|op|yes|no):(\d+)(?::(\d+))?$/;
/** Largest number of client buttons shown for namesakes. */
const MAX_CLIENT_BUTTONS = 8;
/** Largest number of appointments offered for cancelling. */
const MAX_CANCEL_BUTTONS = 8;

/** A reply to the administrator; `buttons` is a list of rows of {text, data}; `{id}` in `data` is the draft id. */
function say(chatId, message, buttons) {
  return { chatId, text: message, buttons: buttons || [] };
}

/** Human-readable lines describing a booking (used in options and confirmation). */
function describe(p) {
  const lines = [];
  if (p.client) lines.push(`Клієнт: ${p.client}`);
  lines.push(`Процедура: ${p.request.procedure}`);
  if (p.chosen) lines.push(`Лікар: ${p.chosen.doctor}, ${p.chosen.room}`);
  // A search has no time yet, and may have no day either.
  if (p.request.start) lines.push(`Дата: ${p.request.date}, ${p.request.start}-${p.request.end}`);
  else if (p.request.date) lines.push(`Дата: ${p.request.date}`);
  lines.push(`Ціна: ${p.request.price} грн`);
  return lines.join('\n');
}

/** One-line description stored in the draft's `text` column. */
function oneLine(p) {
  if (p.kind === 'cancel') return `Скасування: ${p.chosen ? appointmentLine(p.chosen) : p.client || p.request.client_name}`;
  const when = [p.request.date, p.request.start].filter(Boolean).join(' ');
  return [p.client, p.request.procedure, when, p.chosen && p.chosen.doctor].filter(Boolean).join(', ');
}

/** Draft instruction for the workflow: create or update a row of `drafts`. */
function draftOp(op, id, status, p) {
  return { op, id, status, text: oneLine(p), payload: JSON.stringify(p) };
}

/** Reasons of a failed check as one message. */
function reasonsText(reasons) {
  return reasons.map((r) => r.message).join('\n');
}

/** The confirmation step: store the draft and ask "Так" / "Ні". `p` has `client`, `request` and `chosen`. */
function confirmStep(ctx, p, draft) {
  const next = { ...p, stage: 'confirm' };
  return {
    draft: draftOp(draft.op, draft.id, 'pending', next),
    reply: say(ctx.chatId, `Підтвердити запис?\n${describe(next)}`, [[{ text: 'Так', data: 'yes:{id}' }, { text: 'Ні', data: 'no:{id}' }]]),
  };
}

/** Take a picked option; a free slot also brings its date and time into the request. */
function choose(p, option) {
  const { date, start, end, doctor, room } = option;
  return { ...p, request: start ? { ...p.request, date, start, end } : p.request, chosen: { doctor, room } };
}

/** "Пн 07.12" for a slot button. */
function dayLabel(date) {
  const [, month, day] = date.split('-');
  return `${weekday(date)} ${day}.${month}`;
}

/**
 * Search free time for a request without a start time and decide the next step: ask for the part of the day
 * (stage `period`), offer the slots (stage `option`), confirm the only one, or say that nothing is free.
 * With no part of the day and no bound in the request, each part is searched to know which have free time.
 */
function searchStep(ctx, check, p, draft) {
  const r = p.request;
  const search = (dayPart) => findSlots(ctx.data, {
    client: p.client, procedure: r.procedure, duration: r.duration, date: r.date, doctor: r.doctor,
    dayPart, after: r.after, before: r.before,
  }, check, ctx.rows, ctx.now);

  const hinted = DAY_PARTS.some((x) => x.key === r.dayPart) || Boolean(r.after) || Boolean(r.before);
  const results = hinted ? [search(r.dayPart)] : DAY_PARTS.map((x) => ({ ...search(x.key), part: x.key }));
  const broken = results.find((x) => x.problems.length > 0);
  if (broken) {
    return { draft: null, reply: say(ctx.chatId, `Не можу шукати вільний час на ${broken.date}: ${broken.problems.map((x) => x.message).join('; ')}`) };
  }
  const free = results.filter((x) => x.slots.length > 0);
  if (free.length === 0) {
    const cause = results[0].reasons.length > 0 ? `\n${reasonsText(results[0].reasons)}` : '';
    return {
      draft: draft.op === 'update' ? draftOp('update', draft.id, 'cancelled', p) : null,
      reply: say(ctx.chatId, `Вільного часу немає.\n${describe(p)}${cause}`),
    };
  }
  if (free.length > 1) {
    const next = { ...p, stage: 'period', parts: free.map((x) => x.part) };
    return {
      draft: draftOp(draft.op, draft.id, 'pending', next),
      reply: say(ctx.chatId, `Коли зручно?\n${describe(next)}`,
        next.parts.map((key, n) => [{ text: DAY_PARTS.find((x) => x.key === key).label, data: `pd:{id}:${n}` }])),
    };
  }
  const { slots } = free[0];
  if (slots.length === 1) return confirmStep(ctx, choose({ ...p, options: slots }, slots[0]), draft);
  const next = { ...p, stage: 'option', options: slots };
  return {
    draft: draftOp(draft.op, draft.id, 'pending', next),
    reply: say(ctx.chatId, `Оберіть час:\n${describe(next)}`, slots.map((s, n) => [{
      text: `${r.date ? '' : `${dayLabel(s.date)} `}${s.start} · ${s.doctor}, ${s.room}`,
      data: `op:{id}:${n}`,
    }])),
  };
}

/**
 * Continue a request once the client is known: search free time when there is no start time, otherwise build
 * the options and decide the next step. `draft` is {op, id} for the draft row to write when a choice or
 * confirmation is needed.
 */
function afterClient(ctx, check, data, p, draft) {
  if (!p.request.start) return searchStep(ctx, check, p, draft);
  const found = buildOptions(data, {
    client: p.client, procedure: p.request.procedure, date: p.request.date,
    start: p.request.start, end: p.request.end, doctor: p.request.doctor,
  }, check);
  if (found.options.length === 0) {
    return {
      draft: draft.op === 'update' ? draftOp('update', draft.id, 'cancelled', p) : null,
      reply: say(ctx.chatId, `Не вдалося знайти варіант запису.\n${describe({ ...p, chosen: null })}\n${reasonsText(found.reasons)}`),
    };
  }
  const next = { ...p, options: found.options };
  if (found.options.length === 1) return confirmStep(ctx, choose(next, found.options[0]), draft);
  next.stage = 'option';
  return {
    draft: draftOp(draft.op, draft.id, 'pending', next),
    reply: say(ctx.chatId, `Оберіть варіант:\n${describe({ ...next, chosen: null })}`,
      found.options.map((o, n) => [{ text: `${o.doctor}, ${o.room}`, data: `op:{id}:${n}` }])),
  };
}

/** "№12, <client>, Масаж, 2026-12-07 15:00, Коваль" for the draft and the log. */
function appointmentLine(a) {
  return `№${a.number}, ${a.client}, ${a.procedure}, ${a.date} ${a.start}, ${a.doctor}`;
}

/** Human-readable lines describing an existing appointment. */
function describeAppointment(a) {
  const lines = [`Запис №${a.number}`, `Клієнт: ${a.client}`, `Процедура: ${a.procedure}`,
    `Лікар: ${a.doctor}, ${a.room}`, `Дата: ${a.date}, ${a.start}-${a.end}`];
  if (a.price !== '') lines.push(`Ціна: ${a.price} грн`);
  return lines.join('\n');
}

/** The "parsed so far" lines of a reply about an incomplete request. */
function parsedText(ex) {
  return [`Клієнт: ${text(ex.client_name) || '—'}`, `Процедура: ${text(ex.procedure) || '—'}`,
    `Дата: ${text(ex.date) || '—'}`, `Час: ${text(ex.time) || '—'}`, `Лікар: ${text(ex.doctor) || '—'}`].join('\n');
}

/** Lines naming the unreadable rows, to be added to a reply; empty when there are none. */
function problemLines(problems) {
  return problems.map((x) => `\n${x.message}`).join('');
}

/** The confirmation step of a cancellation: store the snapshot of the appointment and ask "Так" / "Ні". */
function cancelConfirmStep(ctx, p, appointment, draft, note = '') {
  const next = { ...p, stage: 'confirm', chosen: appointment };
  return {
    draft: draftOp(draft.op, draft.id, 'pending', next),
    reply: say(ctx.chatId, `Скасувати запис?\n${describeAppointment(appointment)}${note}`,
      [[{ text: 'Так', data: 'yes:{id}' }, { text: 'Ні', data: 'no:{id}' }]]),
  };
}

/**
 * Look up the appointments of a cancellation and decide the next step: say that none was found, ask which
 * client (stage `client`), which appointment (stage `option`), or confirm the only one. `p.client` is the
 * client label once one was picked.
 */
function cancelStep(ctx, p, draft) {
  const r = p.request;
  const found = findCancellable(ctx.rows, r, ctx.now);
  const appointments = p.client ? found.appointments.filter((a) => a.client === p.client) : found.appointments;
  const note = problemLines(found.problems);

  if (appointments.length === 0) {
    const used = [['Клієнт', p.client || [r.client_name, r.client_first_name].map(text).filter(Boolean).join(' ')],
      ['Дата', r.date], ['Час', r.time], ['Лікар', r.doctor], ['Процедура', r.procedure]]
      .filter(([, value]) => text(value) !== '').map(([label, value]) => `${label}: ${text(value)}`);
    return {
      draft: draft.op === 'update' ? draftOp('update', draft.id, 'cancelled', p) : null,
      reply: say(ctx.chatId, `Майбутніх записів не знайдено\n${used.join('\n')}${note}`),
    };
  }

  const clients = [...new Set(appointments.map((a) => a.client))];
  if (clients.length > 1) {
    const next = { ...p, stage: 'client', clients: clients.slice(0, MAX_CLIENT_BUTTONS) };
    return {
      draft: draftOp(draft.op, draft.id, 'pending', next),
      reply: say(ctx.chatId, `Знайдено кілька клієнтів «${text(r.client_name)}». Кого саме?${note}`,
        next.clients.map((label, n) => [{ text: label, data: `cl:{id}:${n}` }])),
    };
  }

  const one = { ...p, client: clients[0] };
  if (appointments.length === 1) return cancelConfirmStep(ctx, one, appointments[0], draft, note);
  const next = { ...one, stage: 'option', options: appointments.slice(0, MAX_CANCEL_BUTTONS) };
  const more = appointments.length > MAX_CANCEL_BUTTONS
    ? `\nПоказано лише найближчі ${MAX_CANCEL_BUTTONS}. Щоб побачити інші, назвіть день.` : '';
  return {
    draft: draftOp(draft.op, draft.id, 'pending', next),
    reply: say(ctx.chatId, `Який запис скасувати?\nКлієнт: ${next.client}${more}${note}`, next.options.map((a, n) => [{
      text: `${dayLabel(a.date)} ${a.start} · ${a.procedure}, ${a.doctor}`,
      data: `op:{id}:${n}`,
    }])),
  };
}

/** A message that asks to cancel an appointment. Writes only a draft. */
function onCancelText(ctx) {
  const ex = ctx.extracted;
  if (text(ex.client_name) === '') {
    return { draft: null, reply: say(ctx.chatId, `Розібрано:\n${parsedText(ex)}\nНе вистачає: клієнт`) };
  }
  const errors = [];
  if (text(ex.date) !== '' && !isDate(text(ex.date))) errors.push(`Некоректна дата «${text(ex.date)}»`);
  if (text(ex.time) !== '' && !TIME_RE.test(text(ex.time))) errors.push(`Некоректний час «${text(ex.time)}»`);
  if (errors.length > 0) return { draft: null, reply: say(ctx.chatId, errors.join('\n')) };

  const request = {};
  ['client_name', 'client_first_name', 'date', 'time', 'doctor', 'procedure'].forEach((key) => {
    request[key] = text(ex[key]);
  });
  return cancelStep(ctx, { kind: 'cancel', request }, { op: 'create' });
}

/** The name of the administrator who pressed the button, or the Telegram id when there is no record. */
function adminName(ctx) {
  const admin = (ctx.admins || []).find((a) => String(a.telegram_id) === String(ctx.fromId));
  return admin ? admin.name : String(ctx.fromId);
}

/** Why the confirmed appointment must not be cancelled any more; empty when it may be. */
function cancelRefusal(rows, snapshot, now) {
  const same = (rows || []).filter((row) => /^\d+$/.test(text(row['Номер'])) && Number(text(row['Номер'])) === snapshot.number);
  if (same.length === 0) return 'запису немає в таблиці';
  if (same.length > 1) return `номер ${snapshot.number} є в кількох рядках, тому незрозуміло, який скасувати`;
  const [row] = same;
  if (text(row['Статус']) === STATUS_CANCELLED) return 'запис уже скасовано';
  const cells = {
    'Клієнт': 'client', 'Процедура': 'procedure', 'Лікар': 'doctor', 'Кабінет': 'room', 'Дата': 'date',
    'Початок': 'start', 'Кінець': 'end',
  };
  const changed = Object.keys(cells).filter((column) => text(row[column]) !== snapshot[cells[column]]);
  if (changed.length > 0) return `запис змінено після підтвердження (${changed.join(', ').toLowerCase()})`;
  return `${snapshot.date} ${snapshot.start}` < now ? 'запис уже почався' : '';
}

/** A press of a button of a cancellation draft `id` with the payload `p`. */
function onCancelCallback(ctx, action, id, index, p) {
  const stale = { draft: null, reply: say(ctx.chatId, 'Ця кнопка вже не актуальна') };
  if (action === 'no') {
    const what = p.chosen ? `\n${describeAppointment(p.chosen)}` : '';
    return { draft: draftOp('update', id, 'cancelled', p), reply: say(ctx.chatId, `Запис залишається без змін.${what}`) };
  }
  if (p.stage !== { cl: 'client', op: 'option', yes: 'confirm' }[action]) return stale;
  if (action === 'cl') {
    const client = p.clients[index];
    return client ? cancelStep(ctx, { ...p, client }, { op: 'update', id }) : stale;
  }
  if (action === 'op') {
    const appointment = p.options[index];
    return appointment ? cancelConfirmStep(ctx, p, appointment, { op: 'update', id }) : stale;
  }

  const a = p.chosen;
  const reason = cancelRefusal(ctx.rows, a, ctx.now);
  const log = (what, description) => ({
    'Час': ctx.now, 'Адміністратор': adminName(ctx), 'Дія': what, 'Номер запису': a.number, 'Опис': description,
  });
  if (reason) {
    return {
      draft: draftOp('update', id, 'refused', p),
      reply: say(ctx.chatId, `Не вдалося скасувати запис №${a.number}: ${reason}.`),
      logRow: log('Відхилено', `${oneLine(p)}: ${reason}`),
    };
  }
  return {
    draft: draftOp('update', id, 'confirmed', p),
    reply: say(ctx.chatId, `Запис №${a.number} скасовано\n${describeAppointment(a).split('\n').slice(1).join('\n')}`),
    cancelRow: { 'Номер': a.number, 'Статус': STATUS_CANCELLED },
    logRow: log(STATUS_CANCELLED, oneLine(p)),
  };
}

/** A new request in free text (already extracted by the language model). */
function onText(ctx, check) {
  const ex = ctx.extracted || {};
  if (norm(ex.action) === 'cancel') return onCancelText(ctx);
  const v = validateRequest(ex, ctx.procedures, ctx.now);
  if (v.missing.length > 0) {
    return { draft: null, reply: say(ctx.chatId, `Розібрано:\n${parsedText(ex)}\nНе вистачає: ${v.missing.join(', ')}`) };
  }
  if (!v.ok) {
    return { draft: null, reply: say(ctx.chatId, v.errors.map((e) => e.message).join('\n')) };
  }
  // A search reads the sheet itself, day by day.
  const searching = v.start === '';
  const read = searching ? { appointments: [], problems: [] } : readAppointments(ctx.rows, text(ex.date));
  if (read.problems.length > 0) {
    return { draft: null, reply: say(ctx.chatId, `Не можу записати на ${text(ex.date)}: ${read.problems.map((x) => x.message).join('; ')}`) };
  }
  const data = { ...ctx.data, appointments: read.appointments };
  const matches = matchClients(data.clients, ex.client_name, ex.client_first_name);
  if (matches.length === 0) {
    return { draft: null, reply: say(ctx.chatId, `Клієнта «${text(ex.client_name)}» не знайдено. Бот не створює клієнтів: додайте клієнта в таблицю clients і повторіть запит.`) };
  }
  const p = {
    stage: 'client',
    request: { procedure: v.procedure.name, date: text(ex.date), start: v.start, end: v.end, price: v.procedure.price, doctor: text(ex.doctor) },
  };
  if (searching) {
    Object.assign(p.request, {
      duration: v.duration, dayPart: norm(ex.day_part), after: text(ex.after_time), before: text(ex.before_time),
    });
  }
  if (matches.length > 1) {
    p.clients = matches.slice(0, MAX_CLIENT_BUTTONS).map((m) => m.label);
    return {
      draft: draftOp('create', undefined, 'pending', p),
      reply: say(ctx.chatId, `Знайдено кілька клієнтів «${text(ex.client_name)}». Кого саме?`,
        p.clients.map((label, n) => [{ text: label, data: `cl:{id}:${n}` }])),
    };
  }
  return afterClient(ctx, check, data, { ...p, client: matches[0].label }, { op: 'create' });
}

/** A press of a button. */
function onCallback(ctx, check) {
  const m = CALLBACK_RE.exec(text(ctx.callback));
  if (!m) return { draft: null, reply: say(ctx.chatId, 'Невідома кнопка') };
  const [, action, idText, indexText] = m;
  const id = Number(idText);
  if (!ctx.draft || ctx.draft.id === undefined) return { draft: null, reply: say(ctx.chatId, 'Чернетку не знайдено') };
  if (ctx.draft.status !== 'pending') {
    return { draft: null, reply: say(ctx.chatId, `Цей запис уже оброблено (статус: ${ctx.draft.status})`) };
  }
  let p;
  try {
    p = JSON.parse(ctx.draft.payload);
  } catch (e) {
    return { draft: null, reply: say(ctx.chatId, 'Чернетку пошкоджено, повторіть запит') };
  }
  // Before the booking handling: "Ні" of a cancellation keeps the appointment.
  if (p.kind === 'cancel') return onCancelCallback(ctx, action, id, Number(indexText), p);
  if (action === 'no') {
    return { draft: draftOp('update', id, 'cancelled', p), reply: say(ctx.chatId, `Запис скасовано: ${oneLine(p)}`) };
  }
  const stale = { draft: null, reply: say(ctx.chatId, 'Ця кнопка вже не актуальна') };
  const stageOf = { cl: 'client', pd: 'period', op: 'option', yes: 'confirm' };
  if (p.stage !== stageOf[action]) return stale;
  const index = Number(indexText);
  const listOf = { cl: p.clients, pd: p.parts, op: p.options };
  const picked = action === 'yes' ? null : (listOf[action] || [])[index];
  if (action !== 'yes' && !picked) return stale;

  // The part of the day is searched again, from the rows as they are now.
  if (action === 'pd') {
    return searchStep(ctx, check, { ...p, request: { ...p.request, dayPart: picked } }, { op: 'update', id });
  }
  if (action === 'cl') p = { ...p, client: picked };
  if (action === 'op') p = choose(p, picked);
  // Without a start time there is no single day to read yet: the search reads the rows itself.
  if (!p.request.start) return searchStep(ctx, check, p, { op: 'update', id });

  const read = readAppointments(ctx.rows, p.request.date);
  if (read.problems.length > 0) {
    return { draft: null, reply: say(ctx.chatId, `Не можу записати на ${p.request.date}: ${read.problems.map((x) => x.message).join('; ')}`) };
  }
  const data = { ...ctx.data, appointments: read.appointments };

  if (action === 'cl') return afterClient(ctx, check, data, p, { op: 'update', id });
  if (action === 'op') return confirmStep(ctx, p, { op: 'update', id });

  const creator = adminName(ctx);
  const appt = {
    date: p.request.date, start: p.request.start, end: p.request.end, doctor: p.chosen.doctor, room: p.chosen.room,
    client: p.client, procedure: p.request.procedure, status: STATUS_CONFIRMED,
  };
  const result = check(data, appt);
  if (!result.ok) {
    return {
      draft: draftOp('update', id, 'refused', p),
      reply: say(ctx.chatId, `Не вдалося записати: місце вже недоступне.\n${reasonsText(result.reasons)}`),
      logRow: { 'Час': ctx.now, 'Адміністратор': creator, 'Дія': 'Відхилено', 'Номер запису': '', 'Опис': `${oneLine(p)}: ${reasonsText(result.reasons)}` },
    };
  }
  const number = nextNumber(ctx.rows);
  return {
    draft: draftOp('update', id, 'confirmed', p),
    reply: say(ctx.chatId, `Запис №${number} створено\n${describe(p)}`),
    appendRow: toAppointmentRow({ number, ...appt, price: p.request.price, creator, now: ctx.now }),
    logRow: { 'Час': ctx.now, 'Адміністратор': creator, 'Дія': 'Створено', 'Номер запису': number, 'Опис': oneLine(p) },
  };
}

/**
 * Decide what to do with one Telegram event. Pure: the workflow reads the inputs and performs the returned effects.
 *
 * @param {object} ctx `chatId`, `fromId` (Telegram ids), either `callback` (button data) with `draft` (the
 *   `drafts` row it names, or undefined) or `extracted` (fields from the language model for a text message;
 *   `action: 'cancel'` makes it a cancellation, where `date` and `time` are those of the existing appointment);
 *   `data` (from buildReferenceData, `appointments` replaced here), `procedures` (rows of the `procedures`
 *   table), `rows` (rows of the sheet "Записи"), `admins` (rows of `admins`), `now` (`YYYY-MM-DD HH:MM`).
 * @param {function} check The appointment check, `checkAppointment`.
 * @returns {{draft: object|null, reply: {chatId: *, text: string, buttons: object[][]},
 *   appendRow?: object, cancelRow?: object, logRow?: object}} `draft` is {op: 'create'|'update', id, status, text, payload} or null;
 *   `reply.buttons` are rows of {text, data} where `{id}` in `data` stands for the draft id; `appendRow` goes to
 *   "Записи", `cancelRow` ({'Номер', 'Статус'}) updates the row of "Записи" with that number and `logRow` goes
 *   to "Журнал" when present.
 * @example
 * const out = handleEvent({ chatId: 1, fromId: 2, extracted: { client_name: 'Петренко', procedure: 'Масаж',
 *   date: '2026-12-08', time: '15:00' }, data, procedures, rows: [], admins: [], now: '2026-12-01 10:00' }, checkAppointment);
 * // out.reply.text starts with "Оберіть варіант:" or "Підтвердити запис?"; nothing is written yet
 * // Without `time` free time is searched: "Коли зручно?", "Оберіть час:", the confirmation or
 * // "Вільного часу немає."
 * // With `action: 'cancel'`: "Який запис скасувати?", "Скасувати запис?" or "Майбутніх записів не знайдено".
 */
function handleEvent(ctx, check) {
  return ctx.callback !== undefined ? onCallback(ctx, check) : onText(ctx, check);
}

return { handleEvent }; })();
// ---- end of book-appointment.js ----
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