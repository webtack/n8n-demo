/**
 * Keeps the identifiers of a particular n8n instance (Data Tables, spreadsheet, credentials) out of
 * the committed workflow exports. An export `n8n/<workflow>.workflow.json` holds placeholders that
 * start with `REPLACE_WITH_YOUR_`; the values live in the local `.env` (see `.env.example`).
 *
 * Usage:
 *   node n8n/workflow-ids.js
 *       write `n8n/<workflow>.workflow.local.json` (ignored by git) for every export, with the
 *       values from `.env`; these are the files to import into n8n
 *   node n8n/workflow-ids.js --strip <downloaded.json> <workflow>
 *       replace the identifiers of an export downloaded from n8n with placeholders, drop the
 *       instance id and save it as `n8n/<workflow>.workflow.json`; needs no `.env`
 *
 * @example
 * // after editing Booking in n8n and downloading it
 * //   node n8n/workflow-ids.js --strip ~/Downloads/Booking.json booking
 * //   node n8n/sync-code-nodes.js --write
 */
const fs = require('fs');
const path = require('path');
const { parseEnv } = require('util');

/** Data Tables of the project; a workflow refers to each by id and shows its name. */
const TABLES = [
  'admins', 'clients', 'doctors', 'doctor_procedures', 'drafts', 'procedures', 'procedure_rooms',
  'rooms', 'rules', 'rule_procedures', 'work_schedule',
];

/** n8n credential type -> the name used in the variable and the placeholder. */
const CREDENTIALS = { telegramApi: 'TELEGRAM', openAiApi: 'OPENAI', googleApi: 'GOOGLE' };

const PREFIX = 'REPLACE_WITH_YOUR_';
const SPREADSHEET = `${PREFIX}SPREADSHEET_ID`;
const tablePlaceholder = (table) => `${PREFIX}${table.toUpperCase()}_TABLE`;
const credentialPlaceholder = (type) => `${PREFIX}${CREDENTIALS[type]}_CREDENTIAL`;

/** Placeholder -> name of the `.env` variable that holds its value. */
const VARIABLES = new Map([
  ...TABLES.map((t) => [tablePlaceholder(t), `N8N_TABLE_${t.toUpperCase()}`]),
  [SPREADSHEET, 'N8N_SPREADSHEET_ID'],
  ...Object.entries(CREDENTIALS).map(([type, name]) => [credentialPlaceholder(type), `N8N_CREDENTIAL_${name}`]),
]);

/** Copy of a JSON value with every string passed through `fn`. */
function mapStrings(value, fn) {
  if (typeof value === 'string') return fn(value);
  if (Array.isArray(value)) return value.map((v) => mapStrings(v, fn));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapStrings(v, fn)]));
  }
  return value;
}

/**
 * Replace every placeholder of the given exports with its configured value. The input is not changed.
 * @param {Object<string, object>} workflows parsed exports by file name
 * @param {Object<string, string>} env variables, as read from `.env`
 * @returns {Object<string, object>} filled copies under the same names
 * @throws {Error} naming every missing or empty variable and every unknown placeholder
 * @example
 * fill({ 'a.workflow.json': { id: 'REPLACE_WITH_YOUR_SPREADSHEET_ID' } }, { N8N_SPREADSHEET_ID: 'abc' });
 * // => { 'a.workflow.json': { id: 'abc' } }
 */
function fill(workflows, env) {
  const missing = new Set();
  const unknown = new Set();
  const filled = mapStrings(workflows, (s) => {
    if (!s.startsWith(PREFIX)) return s;
    const variable = VARIABLES.get(s);
    if (!variable) unknown.add(s);
    else if (!env[variable]) missing.add(variable);
    else return env[variable];
    return s;
  });
  const problems = [];
  if (missing.size) problems.push(`missing or empty in .env: ${[...missing].sort().join(', ')}`);
  if (unknown.size) problems.push(`unknown placeholders: ${[...unknown].sort().join(', ')}`);
  if (problems.length) throw new Error(problems.join('; '));
  return filled;
}

/**
 * Turn an export downloaded from n8n into placeholder form: identifiers of tables, spreadsheet and
 * credentials become placeholders; links (`cachedResultUrl`), the spreadsheet title and the id of
 * the n8n instance (`meta.instanceId`) are removed. The kind of reference is recognised by its place in the node, so no `.env` is needed. The input
 * is not changed.
 * @param {object} workflow parsed export
 * @returns {object} the stripped copy
 * @throws {Error} naming every node that refers to an unknown table or credential type
 * @example
 * const clean = strip(JSON.parse(fs.readFileSync('Booking.json', 'utf8')));
 */
function strip(workflow) {
  const copy = structuredClone(workflow);
  const problems = [];
  delete copy.meta?.instanceId;
  for (const node of copy.nodes) {
    const params = node.parameters ?? {};
    for (const value of Object.values(params)) {
      if (value?.__rl) delete value.cachedResultUrl;
    }
    const table = params.dataTableId;
    if (table) {
      if (TABLES.includes(table.cachedResultName)) table.value = tablePlaceholder(table.cachedResultName);
      else if (!String(table.value).startsWith(PREFIX)) {
        problems.push(`node "${node.name}": unknown Data Table "${table.cachedResultName ?? 'without a name'}" (pick it from the list in n8n, or add it to TABLES)`);
      }
    }
    const document = params.documentId;
    if (document) {
      document.value = SPREADSHEET;
      // A link given as the value becomes a plain id once filled in.
      if (document.mode === 'url') document.mode = 'id';
      delete document.cachedResultName;
    }
    for (const [type, credential] of Object.entries(node.credentials ?? {})) {
      if (CREDENTIALS[type]) credential.id = credentialPlaceholder(type);
      else problems.push(`node "${node.name}": unknown credential type "${type}" (add it to CREDENTIALS)`);
    }
  }
  if (problems.length) throw new Error(problems.join('\n'));
  return copy;
}

/**
 * Find what a committed export must not hold: a table, spreadsheet or credential referred to by
 * anything but a placeholder, or a stored link to one.
 * @param {object} workflow parsed export
 * @returns {string[]} one message per finding, naming the node; empty when the export is clean
 */
function findIdentifiers(workflow) {
  const problems = [];
  const isPlaceholder = (v) => typeof v === 'string' && v.startsWith(PREFIX);
  for (const node of workflow.nodes) {
    const params = node.parameters ?? {};
    for (const [key, value] of Object.entries(params)) {
      if (value?.__rl && value.cachedResultUrl) problems.push(`node "${node.name}": link in ${key}`);
    }
    for (const key of ['dataTableId', 'documentId']) {
      if (params[key] && !isPlaceholder(params[key].value)) problems.push(`node "${node.name}": ${key} is not a placeholder`);
    }
    for (const [type, credential] of Object.entries(node.credentials ?? {})) {
      if (!isPlaceholder(credential.id)) problems.push(`node "${node.name}": ${type} credential id is not a placeholder`);
    }
  }
  return problems;
}

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const toJson = (value) => `${JSON.stringify(value, null, 2)}\n`;

/** File names of the committed exports in `dir`; the generated `*.local.json` files are not among them. */
const exportNames = (dir) => fs.readdirSync(dir).filter((f) => f.endsWith('.workflow.json'));

/**
 * Write the local import file of every export in `dir`. Nothing is written if a value is missing.
 * @param {string} dir directory of the exports
 * @param {Object<string, string>} env variables, as read from `.env`
 * @returns {string[]} paths of the written files
 */
function buildLocal(dir, env) {
  const workflows = Object.fromEntries(exportNames(dir).map((f) => [f, readJson(path.join(dir, f))]));
  return Object.entries(fill(workflows, env)).map(([name, wf]) => {
    const file = path.join(dir, name.replace(/\.json$/, '.local.json'));
    fs.writeFileSync(file, toJson(wf));
    return file;
  });
}

/**
 * Strip a downloaded export and save it as `<dir>/<name>.workflow.json`. Nothing is written if a
 * node cannot be stripped.
 * @param {string} downloaded path of the export downloaded from n8n
 * @param {string} name workflow name, for example `booking`
 * @param {string} dir directory of the exports
 * @returns {string} path of the written file
 */
function stripFile(downloaded, name, dir) {
  if (!/^[\w-]+$/.test(name)) throw new Error(`workflow name expected, for example "booking", not "${name}"`);
  const file = path.join(dir, `${name}.workflow.json`);
  const text = toJson(strip(readJson(downloaded)));
  fs.writeFileSync(file, text);
  return file;
}

if (require.main === module) {
  const [flag, downloaded, name] = process.argv.slice(2);
  try {
    if (!flag) {
      const envFile = path.join(__dirname, '..', '.env');
      const env = fs.existsSync(envFile) ? parseEnv(fs.readFileSync(envFile, 'utf8')) : {};
      buildLocal(__dirname, env).forEach((f) => console.log(`written ${path.relative(process.cwd(), f)}`));
    } else if (flag === '--strip' && downloaded && name) {
      console.log(`written ${path.relative(process.cwd(), stripFile(downloaded, name, __dirname))}`);
    } else {
      throw new Error('usage: node n8n/workflow-ids.js [--strip <downloaded.json> <workflow>]');
    }
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

module.exports = { VARIABLES, fill, strip, findIdentifiers, exportNames, buildLocal, stripFile };
