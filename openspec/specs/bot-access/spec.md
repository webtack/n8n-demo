# bot-access Specification

## Purpose
Defines who may use the booking bot, based on the administrator allow-list, and what anyone else gets in response.

## Requirements

### Requirement: Only active administrators use the bot
The bot SHALL check the sender of every message and every button press against the administrator allow-list before processing it. The sender SHALL be allowed only when their Telegram user id equals the id of at least one active record of the list. The check SHALL use the id of the person who sent the message or pressed the button, not the id of the chat. The list SHALL be read for each update, so a change applies to the next message.

#### Scenario: Active administrator
- **WHEN** a person whose id belongs to an active record sends a booking request
- **THEN** the request is processed as usual

#### Scenario: Unknown sender
- **WHEN** a person whose id is not in the list sends a message
- **THEN** the request is not processed

#### Scenario: Deactivated administrator
- **WHEN** the record with the sender's id is inactive or its active flag is not set
- **THEN** the sender is treated as unknown

#### Scenario: Empty list
- **WHEN** the list has no active records
- **THEN** nobody is allowed

#### Scenario: Stranger presses an administrator's button
- **WHEN** a person who is not an administrator presses a button in a chat where an administrator made the request
- **THEN** the draft and the message with the buttons stay unchanged and nothing is written

### Requirement: Refusal reply
For a sender who is not allowed, the bot SHALL send one message "Доступ лише для адміністраторів. Ваш Telegram id: <id>", where <id> is the sender's Telegram user id. It SHALL NOT call the language model, SHALL NOT read clients, drafts or appointments, SHALL NOT write anything and SHALL NOT show the progress message. A button press SHALL also be answered without a notification text.

#### Scenario: Stranger writes
- **WHEN** a person who is not an administrator sends "Запиши Петренко на масаж завтра о 15:00"
- **THEN** the only reply is the refusal with their id, and no draft or row is created

#### Scenario: Stranger sends a non-text message
- **WHEN** a person who is not an administrator sends a sticker or a photo
- **THEN** the reply is the same refusal

### Requirement: Closed when the list cannot be read
When the allow-list cannot be read, the bot SHALL NOT process the update for anyone, SHALL NOT edit or send any message, and the failure SHALL remain a failed execution in the n8n execution list.

#### Scenario: List unavailable
- **WHEN** reading the allow-list fails
- **THEN** nothing is processed or sent and the execution is marked failed
