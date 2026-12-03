# Spec Delta

## REMOVED Requirements

### Requirement: Fictional starting data
**Reason**: It required empty rule tables, which allows one doctor to be booked for two manual procedures at once. Replaced by "Fictional test data".
**Migration**: Add the specialist rule and its links to the tables `rules` and `rule_procedures`.

## ADDED Requirements

### Requirement: Fictional test data
Until the clinic's real data is provided, the tables SHALL be filled only with the fictional dataset: the same doctors, rooms, procedures, links, working hours, administrators and clients as the test workbook, including two clients with the same last and first name and different phones, plus the specialist rule below. The one exception is the administrator allow-list, which MAY additionally hold the real Telegram ids of people who test the bot; such records SHALL exist only in the n8n table and SHALL NOT be added to the repository. The rule tables SHALL hold exactly one rule, of the kind "Потрібен фахівець весь час" with the value "так" for the room "Будь-який", linked to every procedure except "Лімфодренаж"; the test workbook has no rule sheets. Every doctor SHALL have at least one procedure and working hours, and every active procedure SHALL have an allowed-room row and a doctor who performs it.

#### Scenario: Data matches the test workbook
- **WHEN** the filled tables other than the rule tables are compared with the test workbook
- **THEN** each list has the same records, apart from tester records added to the administrator allow-list

#### Scenario: One doctor, two manual procedures
- **WHEN** a doctor has a "Масаж" from 14:00 to 15:00 and another "Масаж" with the same doctor is checked for that time in a different room
- **THEN** it is reported as not allowed because the doctor is busy

#### Scenario: Procedure that does not hold the doctor
- **WHEN** a doctor has a "Лімфодренаж" and a "Масаж" with the same doctor is checked for that time in a free room
- **THEN** the doctor is not reported as busy

#### Scenario: Rooms keep their limit
- **WHEN** two appointments overlap in one room
- **THEN** the second one is reported as not allowed, as no capacity rule exists
