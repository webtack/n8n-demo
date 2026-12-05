## MODIFIED Requirements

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
