## MODIFIED Requirements

### Requirement: Log sheet
The spreadsheet SHALL have a sheet "Журнал" to which the bot appends one row per outcome of a confirmed booking or cancellation attempt: time, administrator, action ("Створено", "Скасовано" or "Відхилено"), appointment number when one exists, and a short description including the reasons for a refusal. The bot SHALL only append to it.

#### Scenario: Refusal is logged
- **WHEN** the second check refuses a confirmed booking
- **THEN** a row with the action "Відхилено" and the reasons is appended and "Записи" is unchanged

#### Scenario: Cancellation is logged
- **WHEN** a confirmed cancellation is written
- **THEN** a row with the action "Скасовано" and the appointment number is appended
