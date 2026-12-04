# Spec Delta

## MODIFIED Requirements

### Requirement: Help reply
When an active administrator sends the command "/start" or "/help", the bot SHALL reply with one help message in Ukrainian that states what the bot does, which details a request needs (client, procedure), which are optional (date, time, doctor, duration), that without a time the bot offers free time and that a time needs a date, that the free time can be narrowed to a part of the day (morning, afternoon, evening) or to after or before a time, that a first name tells namesakes apart, that a date can be written instead of a relative day, that nothing is written before "Так" is pressed, and at least one example request. The examples SHALL NOT contain a fixed calendar date. The bot SHALL NOT call the language model, create a draft or read or write appointment data for these commands. Any other text SHALL be treated as a booking request. The bot's command menu in Telegram SHALL list "/start" and "/help", each with a short Ukrainian description.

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
