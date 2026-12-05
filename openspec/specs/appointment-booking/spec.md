# appointment-booking Specification

## Purpose

Defines how an administrator books an appointment at a given time through the Telegram bot: how the request is matched to a client, doctor and room, how options are offered and confirmed, and when the appointment is written.

## Requirements

### Requirement: Booking request
A message that asks to cancel an appointment SHALL be handled by the capability `appointment-cancellation` and not as a booking. Otherwise the bot SHALL accept a free-text message from the administrator that names a client and a procedure, and MAY name a date, a start time, a doctor and a duration. A request without a start time SHALL be handled as a search for free time (capability `free-slot-search`). The language model SHALL only extract these fields; every decision about validity and availability SHALL be made by deterministic checks against the reference data and the appointments. A request with a missing client or procedure, or with a start time but no date, SHALL get a reply that lists what is missing and SHALL NOT produce options or a draft. A procedure that is not in the procedure list SHALL be reported as unknown.

#### Scenario: Complete request
- **WHEN** the administrator writes "Запиши Іваненка на масаж завтра о 15:00 до Коваля"
- **THEN** the bot proceeds to match the client and look for options

#### Scenario: Missing time
- **WHEN** the message names a client and a procedure but no time
- **THEN** the bot searches for free time

#### Scenario: Time without a date
- **WHEN** the message has a start time but no date
- **THEN** the bot replies "Не вистачає: дата" and offers nothing

#### Scenario: Unknown procedure
- **WHEN** the extracted procedure is not an active procedure
- **THEN** the bot reports that the procedure is unknown and offers nothing

#### Scenario: Time in the past
- **WHEN** the requested date and time are already past
- **THEN** the bot reports it and offers nothing

#### Scenario: Cancellation is not a booking
- **WHEN** the message asks to cancel an appointment
- **THEN** no options for a new appointment are offered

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

### Requirement: Progress indicator
For every text message from the administrator, except the help commands of "Help reply", the bot SHALL immediately show a progress message "⏳ Опрацьовую…" before the language model is called, and SHALL replace that message, by editing it, with the final reply. For a press of a button the bot SHALL immediately replace the message that carried the pressed button with the same progress message "⏳ Опрацьовую…" (removing the old buttons) and SHALL then replace it with the final reply. The press itself SHALL be answered without a notification text. One request SHALL leave one message in the chat. A failed edit SHALL be attempted again, up to 3 attempts in total. If an attempt is refused because the message already shows that content, the bot SHALL treat the edit as done and send nothing more. If the progress message could not be shown, or all attempts of the edit fail, the bot SHALL send the final reply as a new message. After a reply was sent as a new message because the edit did not succeed, the bot SHALL delete the message it tried to edit. If that deletion is refused, the reply SHALL stay and the request SHALL NOT fail. A failure of the progress message SHALL NOT stop the request from being processed.

#### Scenario: Text request
- **WHEN** the administrator sends a booking request
- **THEN** the bot shows "⏳ Опрацьовую…" at once and later replaces it with the options or the confirmation

#### Scenario: Request refused
- **WHEN** the request cannot be fulfilled, for example the client is not found
- **THEN** the progress message is replaced with the refusal text and no extra message remains

#### Scenario: Button pressed
- **WHEN** the administrator presses "Так" on a confirmation
- **THEN** the confirmation message at once becomes "⏳ Опрацьовую…" without buttons and is then edited into the result

#### Scenario: Progress message not delivered
- **WHEN** sending the progress message fails
- **THEN** the request is still processed and the reply arrives as a new message

#### Scenario: Edit fails once
- **WHEN** an attempt to edit fails and a later attempt succeeds
- **THEN** the existing message shows the reply and no message is sent or deleted

#### Scenario: Edit already applied
- **WHEN** a repeated attempt is refused because the message already shows the reply
- **THEN** no message is sent or deleted

#### Scenario: Edit refused
- **WHEN** every attempt to edit the message fails
- **THEN** the reply is sent as a new message and the message that was to be edited is deleted

#### Scenario: Old message cannot be deleted
- **WHEN** the reply was sent as a new message and Telegram refuses the deletion
- **THEN** the reply stays in the chat and the execution is not marked failed

#### Scenario: New message not delivered
- **WHEN** the edit fails and sending the new message also fails
- **THEN** nothing is deleted

### Requirement: Failure notice
When a request fails after the progress message was shown, the bot SHALL replace that message with the failure notice "⚠️ Не вдалося опрацювати запит. Спробуйте ще раз. (помилка №<execution id>)", so a progress message never stays on the screen. When the failed request came from a button press, the message that carried the button SHALL be replaced with the same notice, without buttons. When there is no message to replace (the progress message was not shown), the bot SHALL do nothing visible. In every case the failed request SHALL remain a failed execution in the n8n execution list.

#### Scenario: Text request fails
- **WHEN** a step after the progress message fails, for example a table cannot be read
- **THEN** "⏳ Опрацьовую…" is replaced with the failure notice and no other message is sent

#### Scenario: Button request fails
- **WHEN** processing of a pressed button fails
- **THEN** the message that carried the button is replaced with the failure notice and its buttons disappear

#### Scenario: Nothing to replace
- **WHEN** the request fails before any progress message was shown
- **THEN** no message is edited or sent and the failure is only in the n8n execution list, marked as failed

### Requirement: Help reply
When an active administrator sends the command "/start" or "/help", the bot SHALL reply with one help message in Ukrainian that states what the bot does, which details a request needs (client, procedure), which are optional (date, time, doctor, duration), that without a time the bot offers free time and that a time needs a date, that the free time can be narrowed to a part of the day (morning, afternoon, evening) or to after or before a time, that a first name tells namesakes apart, that a date can be written instead of a relative day, that an appointment can be cancelled by asking in a message (with an example), that nothing is written before "Так" is pressed, and at least one example request. The examples SHALL NOT contain a fixed calendar date. The bot SHALL NOT call the language model, create a draft or read or write appointment data for these commands. Any other text SHALL be treated as a booking or cancellation request. The bot's command menu in Telegram SHALL list "/start" and "/help", each with a short Ukrainian description.

#### Scenario: Start command
- **WHEN** an active administrator sends "/start"
- **THEN** the bot sends the help message and nothing else

#### Scenario: Time preferences are shown
- **WHEN** an active administrator reads the help message
- **THEN** it names the morning, afternoon and evening and has examples with a part of the day, "після" a time and "до" a time

#### Scenario: Help command
- **WHEN** an active administrator sends "/help"
- **THEN** the bot sends the same help message

#### Scenario: Command menu
- **WHEN** the administrator opens the command menu in the chat with the bot
- **THEN** "/start" and "/help" are listed, and choosing one sends it and gets the help message

#### Scenario: Not an administrator
- **WHEN** a person without an active record sends "/start"
- **THEN** the bot sends only the access refusal

#### Scenario: Text that only mentions a command
- **WHEN** the administrator sends a booking request that contains "/help" after other words
- **THEN** it is processed as a booking request

#### Scenario: Cancelling is shown
- **WHEN** an active administrator reads the help message
- **THEN** it has an example of a cancellation request
