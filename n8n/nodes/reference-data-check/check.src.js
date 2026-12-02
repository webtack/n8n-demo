// Reference data check: normalise the Data Tables and run the appointment check.
// Bundled modules (see `node n8n/sync-code-nodes.js --build`); the code below the includes is this node's own.
// @include reference-data.js buildReferenceData
// @include check-appointment.js checkAppointment
const tables = {};
for (const name of ["clients","doctors","rooms","procedures","procedure_rooms","doctor_procedures","work_schedule","rules","rule_procedures","admins"]) tables[name] = $('Get ' + name).all().map((i) => i.json);
const { data, problems } = buildReferenceData(tables);
const sample = { date: '2026-12-07', start: '10:00', end: '11:00', doctor: 'Коваль', room: 'Кабінет 1',
  client: 'Іваненко Іван · +380 50 000 00 01', procedure: 'Масаж', status: 'Підтверджено' };
const appointment = $('Start').first().json.appointment || sample;
return [{ json: { problems, result: checkAppointment(data, appointment) } }];