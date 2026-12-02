# Spec Delta

## MODIFIED Requirements

### Requirement: Fictional starting data
Until the clinic's real data is provided, the tables SHALL be filled only with the fictional dataset of the test workbook: the same doctors, rooms, procedures, links, working hours, administrators and clients, including two clients with the same last and first name and different phones. The one exception is the administrator allow-list, which MAY additionally hold the real Telegram ids of people who test the bot; such records SHALL exist only in the n8n table and SHALL NOT be added to the repository. The rule tables SHALL exist and SHALL be empty, as the test workbook has no rule sheets. Every doctor SHALL have at least one procedure and working hours, and every active procedure SHALL have an allowed-room row and a doctor who performs it.

#### Scenario: Data matches the test workbook
- **WHEN** the filled tables are compared with the test workbook
- **THEN** each list has the same records, apart from tester records added to the administrator allow-list

#### Scenario: Rule tables are empty
- **WHEN** the rule tables are read
- **THEN** they hold no records and the appointment check behaves as in "Appointment check without procedure rules"
