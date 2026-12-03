/**
 * Keeps the logic of the n8n workflows in files under `n8n/nodes/<workflow>/`, identical to what the
 * workflow export `n8n/<workflow>.workflow.json` holds: one file per Code node (`<node>.js`), the
 * language-model prompt and fields (`extract-booking.prompt.txt`, `.attributes.json`), the message
 * texts (`*.text.txt`) and a generated list of all other expressions (`expressions.md`).
 *
 * Each file is exactly what is pasted into the node, so a line number in an n8n error is the line
 * in the file. `Check access`, `Decide`, `Build message` and `Check` are built from a source file (`decide.src.js`, `check.src.js`):
 * a line `// @include <module>.js <exportName>` is replaced by that pure module (comments kept)
 * wrapped in `const { <exportName> } = (() => { ... })();`. The modules stay the tested source of
 * the logic.
 *
 * Usage:
 *   node n8n/sync-code-nodes.js            check: exit 1 and list every file that differs
 *   node n8n/sync-code-nodes.js --build    rebuild the bundled files from their `.src.js` and modules
 *   node n8n/sync-code-nodes.js --apply    put the code of the files into the workflow exports
 *   node n8n/sync-code-nodes.js --write    take code, prompt and fields from the workflow exports into the files and list the expressions
 *
 * @example
 * // after editing n8n/check-appointment.js
 * //   node n8n/sync-code-nodes.js --build && node n8n/sync-code-nodes.js --apply
 */
const fs = require('fs');
const path = require('path');

/** Code nodes: workflow file name (without `.workflow.json`), node name, file under `n8n/nodes/`. */
const CODE_NODES = [
  { workflow: 'booking', node: 'Check access', file: 'booking/check-access.js', src: 'booking/check-access.src.js' },
  { workflow: 'booking', node: 'Decide', file: 'booking/decide.js', src: 'booking/decide.src.js' },
  { workflow: 'booking', node: 'Build message', file: 'booking/build-message.js', src: 'booking/build-message.src.js' },
  { workflow: 'booking', node: 'Resend as new', file: 'booking/resend-as-new.js' },
  { workflow: 'reference-data-check', node: 'Check', file: 'reference-data-check/check.js', src: 'reference-data-check/check.src.js' },
];

/**
 * Non-code parameters kept as files: the language-model prompt, the extracted fields and the texts
 * of the messages that Telegram nodes send.
 * `prefix` is the n8n expression marker that the stored value starts with and the file omits.
 */
const PARAM_FILES = [
  { workflow: 'booking', node: 'Send refusal', param: ['text'], file: 'booking/send-refusal.text.txt', prefix: '=', json: false },
  { workflow: 'booking', node: 'Extract booking', param: ['options', 'systemPromptTemplate'], file: 'booking/extract-booking.prompt.txt', prefix: '=', json: false },
  { workflow: 'booking', node: 'Extract booking', param: ['attributes'], file: 'booking/extract-booking.attributes.json', prefix: '', json: true },
  { workflow: 'booking', node: 'Send help', param: ['text'], file: 'booking/send-help.text.txt', prefix: '', json: false },
  { workflow: 'booking', node: 'Send progress', param: ['text'], file: 'booking/send-progress.text.txt', prefix: '', json: false },
  { workflow: 'booking', node: 'Edit progress', param: ['text'], file: 'booking/edit-progress.text.txt', prefix: '', json: false },
  { workflow: 'booking', node: 'Failure notice', param: ['text'], file: 'booking/failure-notice.text.txt', prefix: '=', json: false },
];

/** Workflows whose expressions are listed in `nodes/<workflow>/expressions.md`. */
const EXPRESSION_LISTS = ['booking'];

const DIR = __dirname;
const workflowPath = (name) => path.join(DIR, `${name}.workflow.json`);
const filePath = (file) => path.join(DIR, 'nodes', file);

/**
 * Build the code of a node from its source file: every `// @include <module>.js <exportName>`
 * line becomes the module wrapped in an IIFE that returns `{ exportName }`. The `module.exports`
 * block at the end of the module is dropped (the wrapper has no `module`).
 * @param {string} src path of the source file under `n8n/nodes/`
 * @returns {string} the code for the node
 */
function build(src) {
  const text = fs.readFileSync(filePath(src), 'utf8');
  return text.replace(/^\/\/ @include (\S+) (\w+)$/gm, (_, mod, name) => {
    let code = fs.readFileSync(path.join(DIR, mod), 'utf8').replace(/\s+$/, '');
    code = code.replace(/\nif \(typeof module !== 'undefined'\)[\s\S]*$/, '');
    return `// ---- ${mod} (bundled by sync-code-nodes.js; edit the module, not this copy) ----\n`
      + `const { ${name} } = (() => { const module = undefined;\n${code}\nreturn { ${name} }; })();\n`
      + `// ---- end of ${mod} ----`;
  });
}

const getPath = (obj, keys) => keys.reduce((o, k) => o[k], obj);

/** Text of a parameter as stored in its file. */
function paramText(def, wf) {
  const n = wf.nodes.find((x) => x.name === def.node);
  const value = getPath(n.parameters, def.param);
  if (def.json) return `${JSON.stringify(value, null, 2)}\n`;
  return value.startsWith(def.prefix) ? `${value.slice(def.prefix.length)}\n` : `${value}\n`;
}

/**
 * Every n8n expression (`={{ ... }}`) of the non-Code nodes of a workflow, as a Markdown list in
 * node order: where a value comes from. Generated; edit expressions in n8n, then run `--write`.
 * @param {object} wf parsed workflow export
 * @returns {string}
 */
function expressionList(wf) {
  const lines = ['# Expressions', '', 'Generated by `node n8n/sync-code-nodes.js --write`; do not edit.', ''];
  const walk = (o, p, out) => {
    if (typeof o === 'string') { if (o.startsWith('=') && o.includes('{{')) out.push([p, o.slice(1)]); }
    else if (o && typeof o === 'object') for (const k of Object.keys(o)) walk(o[k], p ? `${p}.${k}` : k, out);
  };
  for (const n of wf.nodes.filter((x) => !x.type.endsWith('.code'))) {
    const out = [];
    walk(n.parameters, '', out);
    if (!out.length) continue;
    lines.push(`## ${n.name} (${n.type.split('.').pop()})`, '');
    out.forEach(([p, v]) => lines.push(`- \`${p}\`: \`${v.replace(/\n/g, ' ')}\``));
    lines.push('');
  }
  return lines.join('\n');
}

/**
 * Compare every Code node file with its workflow node.
 * @returns {string[]} one message per difference; empty when everything is in sync
 */
function findDifferences() {
  const problems = [];
  for (const { workflow, node, file, src } of CODE_NODES) {
    if (src && fs.existsSync(filePath(src)) && fs.readFileSync(filePath(file), 'utf8') !== build(src)) {
      problems.push(`nodes/${file} is not what nodes/${src} builds to (run --build)`);
    }
    const wf = JSON.parse(fs.readFileSync(workflowPath(workflow), 'utf8'));
    const n = wf.nodes.find((x) => x.name === node && x.type.endsWith('.code'));
    if (!n) { problems.push(`${workflow}: Code node "${node}" not found`); continue; }
    if (!fs.existsSync(filePath(file))) { problems.push(`nodes/${file}: file is missing`); continue; }
    if (fs.readFileSync(filePath(file), 'utf8') !== n.parameters.jsCode) {
      problems.push(`nodes/${file} differs from "${node}" in ${workflow}.workflow.json`);
    }
  }
  for (const def of PARAM_FILES) {
    const wf = JSON.parse(fs.readFileSync(workflowPath(def.workflow), 'utf8'));
    if (!fs.existsSync(filePath(def.file)) || fs.readFileSync(filePath(def.file), 'utf8') !== paramText(def, wf)) {
      problems.push(`nodes/${def.file} differs from "${def.node}" in ${def.workflow}.workflow.json`);
    }
  }
  for (const name of EXPRESSION_LISTS) {
    const wf = JSON.parse(fs.readFileSync(workflowPath(name), 'utf8'));
    const f = path.join('nodes', name, 'expressions.md');
    if (!fs.existsSync(path.join(DIR, f)) || fs.readFileSync(path.join(DIR, f), 'utf8') !== expressionList(wf)) {
      problems.push(`${f} is out of date (run --write)`);
    }
  }
  return problems;
}

/**
 * Copy code between files and workflow exports.
 * @param {'write'|'apply'} mode `write`: workflow -> files; `apply`: files -> workflow
 */
function sync(mode) {
  const names = [...new Set([...CODE_NODES, ...PARAM_FILES].map((x) => x.workflow))];
  for (const name of names) {
    const wfFile = workflowPath(name);
    const wf = JSON.parse(fs.readFileSync(wfFile, 'utf8'));
    for (const { node, file } of CODE_NODES.filter((c) => c.workflow === name)) {
      const n = wf.nodes.find((x) => x.name === node && x.type.endsWith('.code'));
      if (mode === 'write') {
        fs.mkdirSync(path.dirname(filePath(file)), { recursive: true });
        fs.writeFileSync(filePath(file), n.parameters.jsCode);
      } else {
        n.parameters.jsCode = fs.readFileSync(filePath(file), 'utf8');
      }
    }
    for (const def of PARAM_FILES.filter((p) => p.workflow === name)) {
      const n = wf.nodes.find((x) => x.name === def.node);
      if (mode === 'write') {
        fs.mkdirSync(path.dirname(filePath(def.file)), { recursive: true });
        fs.writeFileSync(filePath(def.file), paramText(def, wf));
      } else {
        const text = fs.readFileSync(filePath(def.file), 'utf8');
        const parent = getPath(n.parameters, def.param.slice(0, -1));
        const key = def.param[def.param.length - 1];
        parent[key] = def.json ? JSON.parse(text) : def.prefix + text.replace(/\n$/, '');
      }
    }
    if (mode === 'write' && EXPRESSION_LISTS.includes(name)) {
      fs.writeFileSync(path.join(DIR, 'nodes', name, 'expressions.md'), expressionList(wf));
    }
    if (mode === 'apply') fs.writeFileSync(wfFile, `${JSON.stringify(wf, null, 2)}\n`);
  }
}

if (require.main === module) {
  const arg = process.argv[2];
  if (arg === '--build') {
    CODE_NODES.filter((c) => c.src).forEach((c) => fs.writeFileSync(filePath(c.file), build(c.src)));
  } else if (arg === '--write') sync('write');
  else if (arg === '--apply') sync('apply');
  else {
    const problems = findDifferences();
    problems.forEach((p) => console.error(p));
    process.exit(problems.length ? 1 : 0);
  }
}

module.exports = { CODE_NODES, findDifferences, build };
