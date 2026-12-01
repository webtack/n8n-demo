# test-workbook Specification

## Purpose
Defines the fictional test workbook that stands in for the clinic spreadsheet while the booking flow is built: which sheets it holds, how coherent its reference data is, which sheets start empty, and how the appointment check behaves when the workbook states no procedure rules.

## Requirements

### Requirement: Sheets of the test workbook
The test workbook SHALL hold the reference sheets "Лікарі", "Кабінети", "Процедури", "Процедури-Кабінети", "Лікарі-Процедури", "Графік роботи" and "Адміни", the sheets "Клієнти", "Записи" and "Журнал", the human view "Розклад дня", the helper lists "Списки" and the note "Про таблицю". It SHALL NOT hold the sheets "Правила процедур" and "Правила-Процедури", and SHALL NOT hold the physiotherapy room or its procedures.

#### Scenario: Sheet list
- **WHEN** the workbook is generated
- **THEN** its sheets are exactly the ones listed above

#### Scenario: Rule sheets absent
- **WHEN** an administrator opens the workbook
- **THEN** there is no sheet of procedure rules and no physiotherapy example

### Requirement: Reference data is fictional, small and coherent
The reference sheets SHALL contain only invented data: a few doctors, three or four rooms and about ten procedures. Every doctor SHALL have at least one procedure in "Лікарі-Процедури" and a working-hours row in "Графік роботи". Every active procedure SHALL have at least one row in "Процедури-Кабінети", at least one doctor who performs it, and a default duration and price. Every name used in a link sheet SHALL exist in its source sheet, except that the room of a "Процедури-Кабінети" row MAY be empty. At least one procedure SHALL have a row with an empty room and at least one SHALL be restricted to concrete rooms. At least one working-hours set SHALL leave some weekdays without work (a part-time doctor).

#### Scenario: Doctor without skills
- **WHEN** the reference data is checked
- **THEN** no doctor is without a procedure or without working hours

#### Scenario: Procedure that cannot be booked
- **WHEN** the reference data is checked
- **THEN** every active procedure has an allowed room row and a doctor who performs it

#### Scenario: Names match their sources
- **WHEN** a link sheet names a doctor, procedure or room
- **THEN** that name is present in "Лікарі", "Процедури" or "Кабінети" respectively, and only the room of "Процедури-Кабінети" may be empty

#### Scenario: Both kinds of room row are shown
- **WHEN** an administrator reads "Процедури-Кабінети"
- **THEN** at least one procedure has a row with an empty room and at least one procedure has only concrete rooms

### Requirement: Appointments and the log start empty, clients are a small sample
"Записи" and "Журнал" SHALL contain only their header rows. "Клієнти" SHALL contain a few invented clients for testing, among them two clients with the same last and first name and different phones. The drop-downs, number and date formats and validation of these sheets SHALL be kept, so the first row an administrator or the bot adds is accepted and validated as in a working spreadsheet.

#### Scenario: No demonstration appointments
- **WHEN** the workbook is generated
- **THEN** "Записи" and "Журнал" have no data rows

#### Scenario: Client sample
- **WHEN** an administrator opens "Клієнти"
- **THEN** several fictional clients are listed, including two namesakes told apart by phone

#### Scenario: Drop-downs work on an empty appointment sheet
- **WHEN** an administrator starts a new row in "Записи"
- **THEN** the doctor, room, client, procedure, status and creator cells offer the values from their source sheets, and the room cell offers only rooms from "Кабінети"

### Requirement: Helper lists cover only what drop-downs use
"Списки" SHALL hold only the lists that a drop-down needs and that a data sheet must not hold. In this workbook that is the list of client display names ("Прізвище Ім'я · Телефон"). It SHALL NOT hold a room list preceded by a special value or a procedure list preceded by a special value while no sheet uses them.

#### Scenario: Client drop-down
- **WHEN** an administrator fills the client cell of an appointment
- **THEN** the drop-down offers each client as last name, first name and phone, so namesakes can be told apart

#### Scenario: Room drop-down of the procedure-room list
- **WHEN** an administrator fills the room cell of "Процедури-Кабінети"
- **THEN** the drop-down offers the rooms of "Кабінети" and the cell may be left empty

### Requirement: Appointment check without procedure rules
When the data given to the appointment check contains no procedure rules, the check SHALL still validate client, doctor, doctor skill, allowed room and working hours, and SHALL accept at most one appointment at a time in a room. It SHALL NOT report an error merely because no rules exist. The check SHALL NOT treat a doctor as busy in this case, because no rule marks any procedure as needing a specialist throughout.

#### Scenario: Room hosts one appointment at a time
- **WHEN** two non-cancelled appointments overlap in one room and no rules exist
- **THEN** the second is reported as a conflict because the room is busy

#### Scenario: Other checks still apply
- **WHEN** a booking names a doctor who does not perform the procedure, a room that the procedure does not allow, or a time outside the doctor's working hours, and no rules exist
- **THEN** the check reports the corresponding reason

#### Scenario: Doctor in two rooms without rules
- **WHEN** one doctor has overlapping appointments in two different rooms and no rules exist
- **THEN** the check does not report the doctor as busy
