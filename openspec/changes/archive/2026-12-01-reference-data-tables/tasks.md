# Tasks

## 1. Record the decision

- [x] 1.1 Rewrite `docs/decisions/data-storage.md` to the new decision: reference data (including clients) in n8n Data Tables as the source of truth; Google Sheets holds "Записи" and "Журнал" and, in a later change, a read-only copy of the reference data pushed after each change, with a manual sync; drafts and technical data stay in Data Tables; validation levels revisited (drop-downs only for the appointment sheet, the check in n8n for everything); keep the API limits section, noting it now applies to "Записи" reads only; list rename, backup and the copy as open. Verify by reading it: no sentence still calls Sheets the source of truth for reference data, and every table or sheet named exists in this change or is marked "later".
- [x] 1.2 Update `docs/README.md`: current state, "How it is meant to work" and the document table (add `reference-data.md` as "coming in this change" only after task 3.3 creates it, so the link is valid when added). Verify that every relative link in the file resolves.

## 2. Normaliser

- [x] 2.1 Write `n8n/reference-data.js` (`buildReferenceData(tables)` returning `{data, problems}`) with English JSDoc and an `@example`, no dependencies, same Code-node-compatible export pattern as `check-appointment.js`. Verify: file loads with `node -e "require('./n8n/reference-data.js')"`.
- [x] 2.2 Write `n8n/reference-data.test.js`, one test per scenario of the spec `reference-data-store` (client label, namesakes, inactive client, empty room as "Будь-який" for empty string / missing / blanks, empty table, link to unknown name, duplicate client, procedure that cannot be booked, clean data, retired doctor) plus one test that passes the normaliser's output into `checkAppointment` for an accepted and a rejected booking. Verify: `node --test n8n/reference-data.test.js` passes.
- [x] 2.3 Change only the wording of the JSDoc of `checkAppointment` in `n8n/check-appointment.js` ("normalised content of the reference data"), and the header comment's reference to the decision document. Verify: `node --test n8n/` passes unchanged (consumers found with `grep -rn check-appointment n8n scripts docs`).

## 3. Seed data and Data Tables

- [x] 3.1 Add a `--seed-json <path>` option to `scripts/make_test_spreadsheet.py` that writes the fictional dataset in the table shapes of design decision 1; without the option the workbook output is unchanged. Document the option in the script's docstring. Verify: run it with and without the option; the workbook is byte-for-byte unchanged apart from timestamps (compare sheet contents), and the seed lists the same doctors, rooms, procedures, links, hours, admins and clients as the workbook. Write the output to `n8n/seed/reference-data.seed.json`.
- [x] 3.2 With the owner's consent, create the nine missing Data Tables, add the `active` column to `doctors`, and load the seed (merge with the three sandbox doctors, set `active`). Verify with `get_data_table_rows` that each table's row count equals the seed and that `doctors` still has the sandbox names and aliases.
- [x] 3.3 Write `docs/reference-data.md`: what each table holds, its columns with a fictional example row, how to add, change and deactivate a record in the n8n Data Table editor (no deletion, no rename, why), what the integrity problems mean, and how the seed is regenerated. Then add its link to `docs/README.md` (completes 1.2). Verify that a reader can follow the "add a client" example in the n8n editor and that links resolve.

## 4. Proof in n8n

- [x] 4.1 With the owner's consent, create the workflow "Reference data check" (manual trigger, ten Get-rows nodes with `alwaysOutputData`, a Code node containing `reference-data.js` and `check-appointment.js`, output `{problems, result}`) and run it with `test_workflow` for a valid sample appointment from the fictional data and for one with a wrong room. Verify: `problems` is empty, the valid one returns `ok: true`, the wrong room returns `room-not-allowed`.
- [x] 4.2 Export the workflow to `docs/learning/` style placeholders (no credentials, table ids replaced) as `n8n/reference-data-check.workflow.json` and describe it in `docs/reference-data.md` ("Checking the data"). Verify that the file has no credential ids and the documented steps match the workflow. Confirm the "Clinic" bot workflow was not changed (compare its `updatedAt` before and after).
