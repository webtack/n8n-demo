# clinic-n8n — working rules

These rules apply to this project. They are a local copy of the owner's global working rules (copied 2026-11-27, without the Hostinger hosting and domain mail sections), so the project carries them on its own. OpenSpec-specific rules are also encoded in `openspec/config.yaml`, which feeds them into artifact generation.

## Project

- Project: `clinic-n8n`, booking automation for a clinic. The administrator writes to a Telegram bot who to book and for which procedure; the bot offers an available doctor, room and time, and writes the appointment only after a button confirms it. Overview and documentation: [docs/README.md](docs/README.md).
- Stack: n8n workflows (`n8n/*.workflow.json`) with their logic in JavaScript modules tested by `node --test n8n/` (Node 20.12 or newer); a Python script generates the test spreadsheet and the seed.
- Integrations: Telegram (interface), OpenAI (turns a message into fields), n8n Data Tables (reference data and administrators), Google Sheets through a service account (appointments and the log).
- Hosting: the workflows run on an n8n instance; the repository does not say where it is hosted. Instance ids live in `.env` (see below).

## Language

- Chat with the owner is in Ukrainian.
- All documentation is English: `docs/`, README files, OpenSpec artifacts (proposal, design, tasks, delta and main specs), code comments and JSDoc/PHPDoc. Chat is not documentation.
- Literal strings that code or tests match verbatim keep their original form inside quotes.

## No assumptions

- Research first (the code, the project docs, the OpenSpec specs), and only then ask the owner.
- A statement about behaviour rests on code or documentation that was read; mark anything unconfirmed as such.
- Ask the owner only about decisions that cannot be derived from the code (product behaviour, priorities).

## Tests

- Run only the tests of the area you changed (a test path or a name filter); for shared code find the consumers with `grep`.
- Run the whole suite only for changes that affect the whole project (schema/migrations, shared test helpers and fixtures, test configuration, dependencies, global middleware, providers, configuration, authentication).
- At the end of a task, report which tests ran and why the rest was skipped.

## Code comments and docs

- Public code that is added or changed gets English comments and JSDoc/PHPDoc, with `@example` where usage is not obvious.
- A change to public behaviour updates its documentation in the same change, not in a later "docs" step.

## Project documentation (`docs/`)

- `docs/` describes the project and how to use it: a reader who knows nothing about it can read `docs/` and understand what the project is, what it does and how to use it.
- It holds the instructions needed to use the project (setup, configuration, running, everyday use) with concrete examples for each.
- `docs/README.md` is the entry point: a short overview of the project and links to the other documents.
- Write for the reader who uses the project, not for the one who wrote it; describe what exists and works now, not plans (plans live in OpenSpec changes).
- When a change adds or changes something a user does or sees, its `docs/` page and examples are updated in the same change.

## OpenSpec (in projects that use it)

- Behaviour is specified with OpenSpec: proposal, specs, design and tasks per change; main specs in `openspec/specs/`, archived changes in `openspec/changes/archive/`.
- Specs describe behaviour only; code-comment and documentation conventions are not spec requirements.
- Every task that adds or changes public code includes comments/JSDoc/PHPDoc and states it in its verification.
- Every task group that changes public behaviour updates the matching docs itself instead of deferring documentation to a final group.
- Before marking a task done, check that its code is commented and its docs are updated.
- On archive, sync delta specs to the main specs without asking for confirmation (equivalent to "Sync now"); still verify the main specs match the deltas. Ask only if a capability is sync-blocked.
- Archiving a change commits the result (synced specs, the moved change, refreshed history/docs) without asking for confirmation, using Conventional Commits (e.g. `docs(openspec): archive <change>`).

## n8n logic lives in files

- Everything that holds logic in an n8n workflow is also kept as files in the project, so it can be read, debugged and reviewed outside n8n: the code of every Code node, language-model prompts and extracted fields, and the expressions of the other nodes. Files live under `n8n/nodes/<workflow>/`; pure logic lives in tested modules in `n8n/` that the node files bundle.
- A new or changed node is not done until its file exists and matches the workflow export: edit the file or module, run `node n8n/sync-code-nodes.js --build` and `--apply` (or, after editing in n8n, `--strip` the download as below and run `--write`), and add any new Code node, prompt or parameter file to `n8n/sync-code-nodes.js`. `node --test n8n/` must pass, since it fails on a file that differs from its workflow export.
- Never leave logic only inside the workflow JSON. Trivial plumbing expressions (`{{ $json.text }}`) are listed in the generated `expressions.md` and need no file of their own.

## n8n workflow changes: local file, owner imports

- A workflow change is made only in the local export `n8n/<workflow>.workflow.json` (and its node files, see above). The owner imports the file into n8n; the assistant does not change the live workflow.
- Do not edit the live n8n instance through the n8n MCP server (`update_workflow`, `create_workflow_from_code`, `publish_workflow` and similar). Reading is allowed: workflow details, executions and their data, to check what happened after the owner ran a test.
- The committed export holds placeholders (`REPLACE_WITH_YOUR_...`) instead of the ids of data tables, spreadsheet and credentials; the ids live only in `.env` (listed in `.env.example`). Never write a real id into a tracked file.
- Before the owner imports a change, run `node n8n/workflow-ids.js`; the owner imports `n8n/<workflow>.workflow.local.json` (ignored by git), not the committed file. Import it into a new workflow, or empty the existing canvas first (select all, delete): importing onto existing nodes adds a second copy of every node.
- An export downloaded from n8n goes through `node n8n/workflow-ids.js --strip <downloaded.json> <workflow>`, then `node n8n/sync-code-nodes.js --write`. A new data table or credential type is added to `n8n/workflow-ids.js` and `.env.example`.

## Git

- Commit only when the owner explicitly asks. Do not stage or commit automatically. The only exception is an OpenSpec archive, which commits on its own (see above).
- Use Conventional Commits (`feat(scope): ...`, `fix(scope): ...`, `docs(openspec): ...`), matching the scopes already used in the project history.
- Never add `Co-Authored-By` or any other attribution or "Generated with" line to commit messages or pull request descriptions.
