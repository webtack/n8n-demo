# appointment-booking Specification

## Purpose

Defines how an administrator books an appointment at a given time through the Telegram bot: how the request is matched to a client, doctor and room, how options are offered and confirmed, and when the appointment is written.

## Requirements

### Requirement: Booking request
The bot SHALL accept a free-text message from the administrator that names a client, a procedure, a date and a start time, and MAY name a doctor and a duration. The language model SHALL only extract these fields; every decision about validity and availability SHALL be made by deterministic checks against the reference data and the appointments. A request with a missing client, procedure, date or time SHALL get a reply that lists what is missing and SHALL NOT produce options or a draft. A procedure that is not in the procedure list SHALL be reported as unknown.

#### Scenario: Complete request
- **WHEN** the administrator writes "Запиши Іваненка на масаж завтра о 15:00 до Коваля"
- **THEN** the bot proceeds to match the client and look for options

#### Scenario: Missing time
- **WHEN** the message has no time
- **THEN** the bot replies "Не вистачає: час" and offers nothing

#### Scenario: Unknown procedure
- **WHEN** the extracted procedure is not an active procedure
- **THEN** the bot reports that the procedure is unknown and offers nothing

#### Scenario: Time in the past
- **WHEN** the requested date and time are already past
- **THEN** the bot reports it and offers nothing

### Requirement: Client matching
The bot SHALL match the client among active clients by surname, and by first name when the message gives one. One match SHALL be used and shown in the confirmation with the full name and phone. Several matches SHALL be offered as buttons labelled with name and phone, and the flow SHALL continue only after the administrator picks one. No match SHALL end the flow with a reply that the client was not found; the bot SHALL NOT create a client.

#### Scenario: One match
- **WHEN** exactly one active client matches "Іваненко"
- **THEN** that client is used and the confirmation shows the name and phone

#### Scenario: Namesakes
- **WHEN** two active clients match "Іваненко"
- **THEN** the bot shows one button per client with name and phone and waits for a choice

#### Scenario: No match
- **WHEN** no active client matches
- **THEN** the bot replies that the client was not found, writes nothing and creates no client

#### Scenario: Inactive client
- **WHEN** only an inactive client matches
- **THEN** it is treated as no match

### Requirement: Candidates and options
For a request the bot SHALL build candidate pairs of doctor and room and keep those that the appointment check accepts for the requested date, time and duration. When the message names a doctor, only that doctor SHALL be tried. When it does not, every active doctor who performs the procedure SHALL be tried. Every active room SHALL be tried for each doctor. The duration SHALL be the one in the message, or else the default duration of the procedure.

#### Scenario: Doctor named
- **WHEN** the message names Коваль
- **THEN** only pairs with Коваль are tried and no other doctor is offered

#### Scenario: Doctor omitted
- **WHEN** the message names no doctor and two doctors perform the procedure
- **THEN** pairs of both doctors are tried

#### Scenario: Duration override
- **WHEN** the message asks for 30 minutes for a procedure whose default is 20
- **THEN** the options and the appointment cover 30 minutes

### Requirement: Presenting options
The bot SHALL order the accepted pairs by the number of non-cancelled appointments the doctor has that day, fewest first, then by the order of the doctors in the reference data, then by the order of the rooms. With no accepted pair the bot SHALL reply with the reasons given by the check, leaving out the reason that the procedure is not done in a room whenever the procedure is allowed in at least one tried room, and when a named doctor was refused it SHALL NOT silently substitute another doctor. With one accepted pair the bot SHALL go straight to the confirmation. With several it SHALL show at most 3 options as buttons labelled with doctor and room, and SHALL show the confirmation after the administrator picks one. The order SHALL NOT depend on the language model.

#### Scenario: No accepted pair
- **WHEN** the named doctor is outside working hours
- **THEN** the bot replies with the reason "поза графіком роботи лікаря" and offers no buttons

#### Scenario: Wrong room is not reported as a cause
- **WHEN** the named doctor does not work that day and the procedure is not allowed in one of the tried rooms but is allowed in the others
- **THEN** the reply gives the schedule reason and does not mention the room

#### Scenario: One accepted pair
- **WHEN** exactly one pair is accepted
- **THEN** the bot shows the confirmation with "Так" and "Ні"

#### Scenario: More than three pairs
- **WHEN** five pairs are accepted
- **THEN** the bot shows the first three in the defined order

#### Scenario: Less busy doctor first
- **WHEN** doctor A has two appointments that day and doctor B has none, and both are accepted
- **THEN** the option with doctor B is listed first

### Requirement: Confirmation before writing
The bot SHALL write nothing to the appointment sheet before the administrator presses the confirmation button. The confirmation SHALL show client with phone, procedure, doctor, room, date, start and end time and price. Pressing "Ні" SHALL cancel the draft without writing. A draft SHALL be handled once; a second press SHALL answer that it was already handled.

#### Scenario: Cancel
- **WHEN** the administrator presses "Ні"
- **THEN** nothing is written and the draft is marked cancelled

#### Scenario: Pressed twice
- **WHEN** the administrator presses "Так" on a draft that is already confirmed
- **THEN** the bot says it was already handled and writes no second row

### Requirement: Check again before writing
When the administrator confirms, the bot SHALL read the current appointments and run the appointment check again for the chosen pair. Only if it passes SHALL the appointment be written. If it no longer passes, for example because someone took the slot meanwhile, the bot SHALL write nothing, SHALL say so with the reasons, and SHALL record the refusal in the log.

#### Scenario: Slot taken meanwhile
- **WHEN** another appointment for the same doctor and room is added between the options and the confirmation
- **THEN** the bot writes nothing and replies that the slot is no longer available

### Requirement: Appointment is written
After a successful second check the bot SHALL append one row to "Записи" with the next appointment number, date, start, end, doctor, room, client label with phone, procedure, the price of the procedure at that moment, the status "Підтверджено", the creator and the creation time, and SHALL append a row to "Журнал". It SHALL then tell the administrator the number and the details of the appointment.

#### Scenario: Successful booking
- **WHEN** the administrator confirms a valid option
- **THEN** one row appears in "Записи" with status "Підтверджено" and the price from the procedure list, one row appears in "Журнал", and the bot confirms with the appointment number
