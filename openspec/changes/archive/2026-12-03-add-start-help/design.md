# Design

## Context

In `n8n/booking.workflow.json` a text message from an allowed sender goes `Allowed?` -> `Button?` -> `Has text?` -> `Send progress` -> `Extract booking`. Non-text updates stop at `Has text?`. Telegram sends "/start" as ordinary message text.

## Goals / Non-Goals

**Goals:** answer the two commands with a fixed text, behind the access check.

**Non-Goals:** other commands, understanding a free-text question such as "what can you do?".

## Decisions

1. **An `If` node `Help command?` between `Has text?` and `Send progress`.** True goes to a Telegram node `Send help`, false to `Send progress`. Being after `Allowed?`, it cannot answer a stranger. Handling it in `Decide` was rejected: the language model and ten table reads would run first.
2. **Match** `^/(start|help)(@\w+)?(\s|$)`, ignoring case. This covers "/start <payload>" and "/help@botname"; "/starting" and a command in the middle of a sentence do not match.
3. **The text is a parameter file** `n8n/nodes/booking/send-help.text.txt`, registered in `n8n/sync-code-nodes.js`. Text:

```
Я записую клієнтів на процедури.

Напишіть, кого, на яку процедуру, коли і о котрій, наприклад:
Запиши Петренко на масаж завтра о 15:00

Можна вказати лікаря та тривалість:
Запиши Петренко до Коваля на масаж у понеділок о 15:00 на 30 хвилин

Я перевірю лікаря та кабінет і покажу варіанти. Запис з’явиться лише після кнопки «Так».
Клієнт уже має бути в списку клієнтів: нових я не створюю.
```

4. **The command menu is set by hand in `@BotFather`** (`/setcommands`), with the lines `start - Почати роботу з ботом` and `help - Як записати клієнта`. It is a setting of the bot, not of the workflow, and stays after a re-import. Calling `setMyCommands` from n8n was rejected: it adds a workflow for a one-time action.
5. **No link to the free-slot search**, which does not exist yet; that change updates the text.

## Risks / Trade-offs

- [The menu is visible to anyone who opens the bot] -> A stranger who uses it gets only the access refusal.
- [A bot created for another installation has no menu] -> The step is written in the setup instructions.
- [The example names may not exist in real data] -> They match the fictional demo data; revisit before real data is loaded.
- [If sending the help fails, there is no notice] -> The execution is marked failed in n8n; the administrator can send the command again.

## Migration Plan

The owner imports the workflow on an emptied canvas. Rollback: import the previous export.
