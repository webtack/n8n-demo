# reference-data-store Specification

## Purpose
Defines where the clinic's reference data is kept, how it is read into the form the appointment check needs, and how records are retired. It makes the n8n Data Tables the single source of truth for reference data, so the check does not depend on a spreadsheet.

## Requirements

### Requirement: Reference data lives in the n8n data store
Clients, doctors, rooms, procedures, the procedure-room links, the doctor-procedure links, the working hours, the procedure rules with their procedure links and the administrator allow-list SHALL be held in n8n Data Tables, one table per list. These tables SHALL be the source of truth: the appointment check SHALL read this data from them and SHALL NOT read it from a spreadsheet.

#### Scenario: Check reads the store
- **WHEN** an appointment is checked
- **THEN** the reference data given to the check was read from the data tables

#### Scenario: Every list has its table
- **WHEN** the data store is inspected
- **THEN** each of the lists named above has its own table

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

### Requirement: Reading produces the data for the appointment check
Reading the tables SHALL produce the data the appointment check needs. A client SHALL be offered to the check as one label "Прізвище Ім'я · Телефон", composed from last name, first name and phone, so that namesakes are told apart by phone. An inactive client SHALL NOT be offered. Doctors and rooms SHALL keep their active flag. A procedure-room row whose room is empty, missing or blank SHALL be read as the room "Будь-який". Each rule SHALL carry the list of procedures linked to it. A table with no records SHALL read as an empty list and SHALL NOT stop the reading.

#### Scenario: Client label
- **WHEN** a client has last name "Іваненко", first name "Іван" and phone "+380 50 000 00 01"
- **THEN** the check receives the label "Іваненко Іван · +380 50 000 00 01"

#### Scenario: Namesakes
- **WHEN** two clients share last and first name but have different phones
- **THEN** the check receives two different labels

#### Scenario: Inactive client
- **WHEN** a client is inactive
- **THEN** the check does not receive that client, and a booking for that label is reported as an unknown client

#### Scenario: Empty room as any room
- **WHEN** a procedure-room row has an empty, missing or blank room
- **THEN** the check receives the room "Будь-який" for that row

#### Scenario: Empty table
- **WHEN** a table has no records
- **THEN** the corresponding list is empty and reading continues

### Requirement: Broken data is reported, not ignored
Reading SHALL report every integrity problem together with the table and record it concerns, and SHALL NOT silently drop or repair the record. The problems are: a name that is empty; two active records of one list with the same name (for clients, the same label); a link or rule that names a doctor, procedure or room that does not exist in its list, except the room "Будь-який" and the procedure "Будь-яка"; and an active procedure without an allowed-room row or without a doctor who performs it.

#### Scenario: Link to an unknown name
- **WHEN** a doctor-procedure link names a procedure that is not in the procedure list
- **THEN** reading reports a problem naming the link table and the unknown procedure

#### Scenario: Duplicate client
- **WHEN** two active clients have the same last name, first name and phone
- **THEN** reading reports a duplicate client

#### Scenario: Procedure that cannot be booked
- **WHEN** an active procedure has no allowed-room row
- **THEN** reading reports it

#### Scenario: Clean data
- **WHEN** the tables hold the fictional starting data
- **THEN** reading reports no problems

### Requirement: Records are deactivated, not deleted
A record of a reference list SHALL be retired by setting its active flag to "ні", not by deleting it, so that existing appointments keep naming a record that still exists. The appointment check SHALL treat an inactive doctor as not available and an inactive room as not existing for new bookings.

#### Scenario: Retired doctor
- **WHEN** a doctor is inactive and a booking names that doctor
- **THEN** the check reports that the doctor is not available

#### Scenario: Old appointments stay valid
- **WHEN** a doctor is deactivated
- **THEN** the record of that doctor remains in the table
