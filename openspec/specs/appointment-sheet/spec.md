# appointment-sheet Specification

## Purpose

Defines the sheets of the appointment spreadsheet that the bot reads and writes, so that administrators can read and correct appointments by hand and the bot can rely on their content.

## Requirements

### Requirement: Appointment sheet layout
The spreadsheet SHALL have a sheet "Записи" with one row per appointment and the columns number, date, start, end, doctor, room, client, procedure, price, status, created by, created at. Headers and statuses SHALL be Ukrainian words. Dates SHALL be stored as `YYYY-MM-DD` text and times as `HH:MM` text, so that the spreadsheet locale cannot change them. The client SHALL be stored as the label the appointment check uses (name and phone). The appointment number SHALL be unique and increase with each new row.

#### Scenario: Reading appointments
- **WHEN** the bot reads "Записи"
- **THEN** every row with a status other than "Скасовано" is passed to the check as an existing appointment with its number, date, times, doctor, room, client and procedure

#### Scenario: Cancelled by hand
- **WHEN** an administrator sets the status of a row to "Скасовано"
- **THEN** the bot no longer counts that appointment

#### Scenario: Next number
- **WHEN** the highest number in "Записи" is 12
- **THEN** the next appointment gets number 13

### Requirement: Log sheet
The spreadsheet SHALL have a sheet "Журнал" to which the bot appends one row per outcome of a confirmed booking or cancellation attempt: time, administrator, action ("Створено", "Скасовано" or "Відхилено"), appointment number when one exists, and a short description including the reasons for a refusal. The bot SHALL only append to it.

#### Scenario: Refusal is logged
- **WHEN** the second check refuses a confirmed booking
- **THEN** a row with the action "Відхилено" and the reasons is appended and "Записи" is unchanged

#### Scenario: Cancellation is logged
- **WHEN** a confirmed cancellation is written
- **THEN** a row with the action "Скасовано" and the appointment number is appended

### Requirement: Unreadable rows are not ignored
A row of "Записи" that cannot be read (an unparsable date or time, an empty required cell) SHALL NOT be skipped silently. The bot SHALL refuse to write a booking while such rows exist for the requested date and SHALL tell the administrator which row is unreadable.

#### Scenario: Broken row on the requested day
- **WHEN** a row for the requested date has an unparsable start time
- **THEN** the bot writes nothing and names the row number
