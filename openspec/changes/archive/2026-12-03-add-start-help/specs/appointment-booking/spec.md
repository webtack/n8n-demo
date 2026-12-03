# Spec Delta

## ADDED Requirements

### Requirement: Help reply
When an active administrator sends the command "/start" or "/help", the bot SHALL reply with one help message in Ukrainian that states what the bot does, which details a request needs (client, procedure, date, time), which are optional (doctor, duration), that nothing is written before "Так" is pressed, and at least one example request. The examples SHALL NOT contain a fixed calendar date. The bot SHALL NOT call the language model, create a draft or read or write appointment data for these commands. Any other text SHALL be treated as a booking request. The bot's command menu in Telegram SHALL list "/start" and "/help", each with a short Ukrainian description.

#### Scenario: Start command
- **WHEN** an active administrator sends "/start"
- **THEN** the bot sends the help message and nothing else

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

## MODIFIED Requirements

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
