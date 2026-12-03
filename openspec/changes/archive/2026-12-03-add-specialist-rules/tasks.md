# Tasks

## 1. Seed data

- [x] 1.1 In `scripts/make_test_spreadsheet.py` make `seed_tables()` produce the rule and its links (design decisions 2, 3) with English comments and an updated docstring, and regenerate `n8n/seed/reference-data.seed.json` (needs `openpyxl` in a temporary virtual environment). Verification: the diff of the seed changes only `rules` and `rule_procedures`; code is commented.
- [x] 1.2 Add `n8n/seed-rules.test.js`: build the data from the seed with `buildReferenceData` and check the three scenarios of the spec delta that concern booking, and that no integrity problem is reported. Verification: `node --test n8n/` passes.
- [x] 1.3 Update `docs/reference-data.md` (the rule tables, the "Add a procedure" steps, the seed section), `docs/decisions/data-storage.md` (the accepted gap is closed for the fictional data) and `docs/booking.md` (a doctor-busy refusal in the examples or table). Verification: `grep -rn -i "empty" docs/` shows no statement that the rule tables are empty.

## 2. Live data

- [x] 2.1 The owner adds the rows of the seed to the n8n tables `rules` and `rule_procedures` and runs "Reference data check". Verification: the check reports no problems. Done 2026-12-03: the owner had removed that workflow from n8n, so instead the live rows of `rules`, `rule_procedures` and `procedures` were read and found equal to the seed rows, for which `buildReferenceData` reports no problems.
- [x] 2.2 Run live: a second massage with a busy doctor named is refused; without a doctor named only free doctors are offered; a "Лімфодренаж" does not hold the doctor. Verification: executions are read in n8n and the results added to "Test results" in `docs/booking.md`.
