## ADDED Requirements

### Requirement: Progress indicator
For every text message from the administrator the bot SHALL immediately show a progress message "⏳ Опрацьовую…" before the language model is called, and SHALL replace that message, by editing it, with the final reply. For a press of a button the bot SHALL immediately replace the message that carried the pressed button with the same progress message "⏳ Опрацьовую…" (removing the old buttons) and SHALL then replace it with the final reply. The press itself SHALL be answered without a notification text. One request SHALL leave one message in the chat. If the progress message could not be shown, or the edit is refused, the bot SHALL send the final reply as a new message. A failure of the progress message SHALL NOT stop the request from being processed.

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

#### Scenario: Edit refused
- **WHEN** Telegram refuses to edit the message
- **THEN** the reply is sent as a new message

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
