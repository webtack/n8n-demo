# appointment-cancellation Specification

## Purpose

Defines how an administrator cancels a future appointment through the Telegram bot: how the request is understood, which appointments are offered, how the choice is confirmed, checked again and written.

## Requirements

### Requirement: Cancellation request
A free-text message that asks to cancel an appointment SHALL be handled as a cancellation request. It SHALL name a client and MAY name a date, a start time, a doctor and a procedure. The language model SHALL only extract these fields and the wish to cancel; which appointments qualify SHALL be decided by deterministic checks. A request without a client SHALL get the reply "Не вистачає: клієнт" with the parsed fields. A date or time that is not valid SHALL be reported as for a booking. Moving an appointment to another time SHALL NOT be treated as a cancellation. Nothing SHALL be written when the request is received.

#### Scenario: Cancel by client and day
- **WHEN** the administrator writes "Скасуй запис Петренко на четвер"
- **THEN** the bot looks for the appointments of Петренко on that day and books nothing

#### Scenario: No client
- **WHEN** the administrator writes "Скасуй запис на четвер"
- **THEN** the bot replies that the client is missing and offers nothing

### Requirement: Appointments that can be cancelled
The bot SHALL offer only appointments from "Записи" that are not cancelled and whose date and start are not earlier than the current time. The client SHALL be matched by surname, and by first name when given, against the client labels of these appointments, so that an appointment of a client who has since been deactivated can still be cancelled. A date, start time, doctor or procedure named in the message SHALL limit the appointments to those that match it. When none qualifies, the bot SHALL reply "Майбутніх записів не знайдено" with the client and the conditions it used, and SHALL create no draft.

#### Scenario: Past appointment
- **WHEN** the only appointment of the client started an hour ago
- **THEN** the bot replies that no future appointment was found

#### Scenario: Already cancelled
- **WHEN** the only future appointment of the client has the status "Скасовано"
- **THEN** it is not offered

#### Scenario: Narrowed by day
- **WHEN** the client has appointments on Monday and Thursday and the message names Thursday
- **THEN** only the Thursday appointment is offered

#### Scenario: Deactivated client
- **WHEN** a client who is no longer active has a future appointment
- **THEN** it can be cancelled

### Requirement: Choosing the appointment
When the matching appointments belong to more than one client label, the bot SHALL first show one button per client with name and phone. For one client with one matching appointment the bot SHALL go straight to the confirmation. With several it SHALL show one button per appointment, labelled with weekday, date, start time, procedure and doctor, earliest first, at most 8; when there are more, the reply SHALL say that only the nearest 8 are shown and that a day can be named.

#### Scenario: Namesakes
- **WHEN** two clients named Іваненко have future appointments
- **THEN** the bot asks which client and then offers only that client's appointments

#### Scenario: Several appointments
- **WHEN** the client has three future appointments and the message names no day
- **THEN** three buttons are shown, earliest first

### Requirement: Confirmation before cancelling
The bot SHALL show the appointment number, client with phone, procedure, doctor, room, date, start and end and price with the question "Скасувати запис?" and the buttons "Так" and "Ні". It SHALL change nothing before "Так". "Ні" SHALL leave the appointment unchanged and the reply SHALL say that the appointment stays; it SHALL NOT say that it was cancelled. A draft SHALL be handled once.

#### Scenario: Declined
- **WHEN** the administrator presses "Ні"
- **THEN** the row is unchanged and the reply says the appointment stays

#### Scenario: Pressed twice
- **WHEN** "Так" is pressed on a cancellation that is already done
- **THEN** the bot says it was already handled and writes nothing

### Requirement: Check again and cancel
After "Так" the bot SHALL read "Записи" again. It SHALL cancel only when exactly one row has the confirmed number and that row is not cancelled, still has the confirmed client, procedure, doctor, room, date, start and end, and has not started. It SHALL then set only the status of that row to "Скасовано", append a "Скасовано" row to "Журнал" and reply "Запис №<number> скасовано" with the details. Otherwise it SHALL leave "Записи" unchanged, say why, and append a "Відхилено" row to "Журнал". A cancelled appointment SHALL no longer occupy its client, doctor or room.

#### Scenario: Successful cancellation
- **WHEN** the administrator confirms and the row is unchanged
- **THEN** its status becomes "Скасовано", its other cells stay, and the log has a "Скасовано" row

#### Scenario: Changed meanwhile
- **WHEN** the row was moved to another time or cancelled by hand after the confirmation was shown
- **THEN** nothing in "Записи" changes and the reply says why

#### Scenario: Duplicate number
- **WHEN** two rows have the confirmed number
- **THEN** neither is changed and the reply names the number as ambiguous

#### Scenario: Time becomes free
- **WHEN** an appointment was cancelled and the same time is requested again
- **THEN** the cancelled appointment does not cause a refusal

### Requirement: Unreadable rows are reported
An unreadable row that is not cancelled SHALL NOT be silently left out of a cancellation request when it could be a future appointment of the named client: its date is today, later or unreadable, and its client cell matches the name or is empty. The reply SHALL name such rows by number. The readable appointments SHALL still be offered.

#### Scenario: Broken row of the client
- **WHEN** a row of the client for next week has an unreadable start time
- **THEN** the reply names that row and offers the client's other appointments
