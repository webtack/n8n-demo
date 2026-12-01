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

if (typeof module !== 'undefined') module.exports = { buildReferenceData };
