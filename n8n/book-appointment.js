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

if (typeof module !== 'undefined') {
  module.exports = { matchClients, validateRequest, buildOptions, findSlots, findCancellable, readAppointments, nextNumber, toAppointmentRow, handleEvent, COLUMNS };
}
