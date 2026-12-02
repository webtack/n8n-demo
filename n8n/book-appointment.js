/**
 * Booking logic for the clinic booking bot ("book at a given time").
 *
 * Pure functions without dependencies and without I/O, so the same file can be pasted into an
 * n8n Code node and run locally with `node --test n8n/`. The language model only extracts the
 * fields of a request; everything here is deterministic. Behaviour: openspec capabilities
 * `appointment-booking` and `appointment-sheet` (change `book-at-given-time`).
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

/**
 * Find the active clients that match the name in a request.
 *
 * @param {string[]} labels Client labels as built by buildReferenceData: `Last First · phone`
 *   (only active clients are in this list).
 * @param {string} lastName Surname from the message, in any letter case.
 * @param {string} [firstName] First name from the message; when given, it narrows the match.
 * @returns {{label: string, lastName: string, firstName: string, phone: string}[]} Matches in list order;
 *   an empty array means "not found", several mean namesakes.
 * @example
 * matchClients(['Іваненко Іван · +380 50 000 00 01', 'Іваненко Олена · +380 67 000 00 02'], 'іваненко');
 * // two matches (namesakes)
 * matchClients(['Іваненко Іван · +380 50 000 00 01', 'Іваненко Олена · +380 67 000 00 02'], 'Іваненко', 'Олена');
 * // one match: Іваненко Олена
 */
function matchClients(labels, lastName, firstName) {
  const last = norm(lastName);
  const first = norm(firstName);
  if (last === '') return [];
  return (labels || [])
    .map((label) => {
      const [name, ...phone] = String(label).split(' · ');
      const [l, ...f] = name.trim().split(/\s+/);
      return { label, lastName: l || '', firstName: f.join(' '), phone: phone.join(' · ') };
    })
    .filter((c) => norm(c.lastName) === last && (first === '' || norm(c.firstName) === first));
}

/**
 * Validate a parsed request before any lookup.
 *
 * @param {object} request Fields extracted from the message: `client_name`, `procedure`, `date` (YYYY-MM-DD),
 *   `time` (HH:MM); optional `client_first_name`, `doctor`, `duration_min`.
 * @param {{name: string, duration_min: number, price: number, active: boolean}[]} procedures Rows of the
 *   `procedures` table.
 * @param {string} now Current local date and time as `YYYY-MM-DD HH:MM`.
 * @returns {{ok: boolean, missing: string[], errors: {code: string, message: string}[],
 *   procedure: object|null, start: string, end: string, duration: number}}
 *   `missing` names absent fields in Ukrainian ("клієнт", "процедура", "дата", "час"); `errors` holds
 *   codes `unknown-procedure`, `bad-date`, `bad-time`, `past`, `bad-duration`, `after-midnight`.
 *   `procedure` is the matched active procedure row; `end` is start plus the duration.
 * @example
 * validateRequest({ client_name: 'Іваненко', procedure: 'масаж', date: '2026-12-08', time: '15:00' },
 *   [{ name: 'Масаж', duration_min: 60, price: 800, active: true }], '2026-12-07 10:00');
 * // { ok: true, start: '15:00', end: '16:00', duration: 60, procedure: {name: 'Масаж', ...}, ... }
 */
function validateRequest(request, procedures, now) {
  const r = request || {};
  const missing = [];
  const errors = [];
  if (text(r.client_name) === '') missing.push('клієнт');
  if (text(r.procedure) === '') missing.push('процедура');
  if (text(r.date) === '') missing.push('дата');
  if (text(r.time) === '') missing.push('час');

  const procedure = text(r.procedure) === ''
    ? null
    : (procedures || []).find((p) => p.active && norm(p.name) === norm(r.procedure)) || null;
  if (text(r.procedure) !== '' && !procedure) {
    errors.push({ code: 'unknown-procedure', message: `Процедуру «${text(r.procedure)}» не знайдено` });
  }
  if (text(r.date) !== '' && !isDate(text(r.date))) {
    errors.push({ code: 'bad-date', message: `Некоректна дата «${text(r.date)}»` });
  }
  if (text(r.time) !== '' && !TIME_RE.test(text(r.time))) {
    errors.push({ code: 'bad-time', message: `Некоректний час «${text(r.time)}»` });
  }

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

  if (isDate(text(r.date)) && TIME_RE.test(start) && now && `${text(r.date)} ${start}` < now) {
    errors.push({ code: 'past', message: 'Цей час уже минув' });
  }

  return { ok: missing.length === 0 && errors.length === 0, missing, errors, procedure, start, end, duration };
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

  const doctors = data.doctors.map((d, index) => ({ ...d, index })).filter((d) => d.active);
  let candidates;
  if (text(request.doctor) !== '') {
    candidates = doctors.filter((d) => norm(d.name) === norm(request.doctor));
    if (candidates.length === 0) {
      return { options: [], reasons: [{ code: 'doctor', message: `Помилка: лікаря «${text(request.doctor)}» немає в списку або він неактивний` }] };
    }
  } else {
    candidates = doctors.filter((d) => data.skills.some((s) => s.doctor === d.name && s.procedure === request.procedure));
    if (candidates.length === 0) {
      return { options: [], reasons: [{ code: 'skill', message: 'Помилка: жоден лікар не виконує цю процедуру' }] };
    }
  }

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
    const bad = [];
    if (!/^\d+$/.test(text(row['Номер']))) bad.push('номер');
    if (!isDate(rowDate)) bad.push('дата');
    if (!TIME_RE.test(text(row['Початок']))) bad.push('початок');
    if (!TIME_RE.test(text(row['Кінець']))) bad.push('кінець');
    ['Лікар', 'Кабінет', 'Клієнт', 'Процедура', 'Статус'].forEach((c) => {
      if (text(row[c]) === '') bad.push(c.toLowerCase());
    });
    if (bad.length === 0 && toMinutes(text(row['Початок'])) >= toMinutes(text(row['Кінець']))) bad.push('початок/кінець');
    if (bad.length > 0) {
      if (!isDate(rowDate) || rowDate === date) {
        problems.push({ row: rowNumber, message: `Рядок ${rowNumber} аркуша «Записи» не читається (${bad.join(', ')})` });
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


/** Callback data of the buttons: `cl:<draft>:<n>` client, `op:<draft>:<n>` option, `yes:<draft>`, `no:<draft>`. */
const CALLBACK_RE = /^(cl|op|yes|no):(\d+)(?::(\d+))?$/;
/** Largest number of client buttons shown for namesakes. */
const MAX_CLIENT_BUTTONS = 8;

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
  lines.push(`Дата: ${p.request.date}, ${p.request.start}-${p.request.end}`);
  lines.push(`Ціна: ${p.request.price} грн`);
  return lines.join('\n');
}

/** One-line description stored in the draft's `text` column. */
function oneLine(p) {
  return [p.client, p.request.procedure, `${p.request.date} ${p.request.start}`, p.chosen && p.chosen.doctor]
    .filter(Boolean).join(', ');
}

/** Draft instruction for the workflow: create or update a row of `drafts`. */
function draftOp(op, id, status, p) {
  return { op, id, status, text: oneLine(p), payload: JSON.stringify(p) };
}

/** Reasons of a failed check as one message. */
function reasonsText(reasons) {
  return reasons.map((r) => r.message).join('\n');
}

/**
 * Continue a request once the client is known: build the options and decide the next step.
 * `draft` is {op, id} for the draft row to write when a choice or confirmation is needed.
 */
function afterClient(ctx, check, data, p, draft) {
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
  if (found.options.length === 1) {
    next.stage = 'confirm';
    next.chosen = found.options[0];
    return {
      draft: draftOp(draft.op, draft.id, 'pending', next),
      reply: say(ctx.chatId, `Підтвердити запис?\n${describe(next)}`, [[{ text: 'Так', data: 'yes:{id}' }, { text: 'Ні', data: 'no:{id}' }]]),
    };
  }
  next.stage = 'option';
  return {
    draft: draftOp(draft.op, draft.id, 'pending', next),
    reply: say(ctx.chatId, `Оберіть варіант:\n${describe({ ...next, chosen: null })}`,
      found.options.map((o, n) => [{ text: `${o.doctor}, ${o.room}`, data: `op:{id}:${n}` }])),
  };
}

/** A new request in free text (already extracted by the language model). */
function onText(ctx, check) {
  const ex = ctx.extracted || {};
  const v = validateRequest(ex, ctx.procedures, ctx.now);
  const parsed = [`Клієнт: ${text(ex.client_name) || '—'}`, `Процедура: ${text(ex.procedure) || '—'}`,
    `Дата: ${text(ex.date) || '—'}`, `Час: ${text(ex.time) || '—'}`, `Лікар: ${text(ex.doctor) || '—'}`].join('\n');
  if (v.missing.length > 0) {
    return { draft: null, reply: say(ctx.chatId, `Розібрано:\n${parsed}\nНе вистачає: ${v.missing.join(', ')}`) };
  }
  if (!v.ok) {
    return { draft: null, reply: say(ctx.chatId, v.errors.map((e) => e.message).join('\n')) };
  }
  const read = readAppointments(ctx.rows, text(ex.date));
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
  if (action === 'no') {
    return { draft: draftOp('update', id, 'cancelled', p), reply: say(ctx.chatId, `Запис скасовано: ${oneLine(p)}`) };
  }
  const stageOf = { cl: 'client', op: 'option', yes: 'confirm' };
  if (p.stage !== stageOf[action]) return { draft: null, reply: say(ctx.chatId, 'Ця кнопка вже не актуальна') };

  const read = readAppointments(ctx.rows, p.request.date);
  if (read.problems.length > 0) {
    return { draft: null, reply: say(ctx.chatId, `Не можу записати на ${p.request.date}: ${read.problems.map((x) => x.message).join('; ')}`) };
  }
  const data = { ...ctx.data, appointments: read.appointments };
  const index = Number(indexText);

  if (action === 'cl') {
    if (!p.clients || !p.clients[index]) return { draft: null, reply: say(ctx.chatId, 'Ця кнопка вже не актуальна') };
    return afterClient(ctx, check, data, { ...p, client: p.clients[index] }, { op: 'update', id });
  }
  if (action === 'op') {
    if (!p.options || !p.options[index]) return { draft: null, reply: say(ctx.chatId, 'Ця кнопка вже не актуальна') };
    const next = { ...p, stage: 'confirm', chosen: p.options[index] };
    return {
      draft: draftOp('update', id, 'pending', next),
      reply: say(ctx.chatId, `Підтвердити запис?\n${describe(next)}`, [[{ text: 'Так', data: 'yes:{id}' }, { text: 'Ні', data: 'no:{id}' }]]),
    };
  }

  const admin = (ctx.admins || []).find((a) => String(a.telegram_id) === String(ctx.fromId));
  const creator = admin ? admin.name : String(ctx.fromId);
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
 *   `drafts` row it names, or undefined) or `extracted` (fields from the language model for a text message);
 *   `data` (from buildReferenceData, `appointments` replaced here), `procedures` (rows of the `procedures`
 *   table), `rows` (rows of the sheet "Записи"), `admins` (rows of `admins`), `now` (`YYYY-MM-DD HH:MM`).
 * @param {function} check The appointment check, `checkAppointment`.
 * @returns {{draft: object|null, reply: {chatId: *, text: string, buttons: object[][]},
 *   appendRow?: object, logRow?: object}} `draft` is {op: 'create'|'update', id, status, text, payload} or null;
 *   `reply.buttons` are rows of {text, data} where `{id}` in `data` stands for the draft id; `appendRow` goes to
 *   "Записи" and `logRow` to "Журнал" when present.
 * @example
 * const out = handleEvent({ chatId: 1, fromId: 2, extracted: { client_name: 'Петренко', procedure: 'Масаж',
 *   date: '2026-12-08', time: '15:00' }, data, procedures, rows: [], admins: [], now: '2026-12-01 10:00' }, checkAppointment);
 * // out.reply.text starts with "Оберіть варіант:" or "Підтвердити запис?"; nothing is written yet
 */
function handleEvent(ctx, check) {
  return ctx.callback !== undefined ? onCallback(ctx, check) : onText(ctx, check);
}

if (typeof module !== 'undefined') {
  module.exports = { matchClients, validateRequest, buildOptions, readAppointments, nextNumber, toAppointmentRow, handleEvent, COLUMNS };
}
