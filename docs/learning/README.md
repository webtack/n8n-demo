# n8n learning sandbox: confirming a draft with a Telegram button

A small Telegram bot built to learn n8n before the real booking bot. It is not part of the clinic automation itself; it practises the one mechanism that bot needs: the administrator confirms a proposed slot with a button, and the system writes only after that.

## What the bot does

| You do | Bot does |
|---|---|
| Send `/start` | Saves a draft row (`status = pending`) and sends "Підтвердити запис: Масаж, 15:00?" with buttons **Так** / **Ні** |
| Press **Так** | Sets the draft to `confirmed`, replies "Запис підтверджено: …" |
| Press **Ні** | Sets the draft to `cancelled`, replies "Запис скасовано: …" |
| Press a button on an already handled draft | Replies "Цей запис уже оброблено (статус: …)"; the row is not changed |
| Press a button whose draft row no longer exists | Replies "Чернетку не знайдено" |
| Send any other text | Replies "Ви писали: <text>" (echo) |

## How it works

```
Telegram Trigger (message + callback_query)
  -> If button?  (callback_query exists)
       true  -> Answer Query -> Parse data -> Get draft -> Still pending?
                  true  -> Update draft -> Send result
                  false -> Send already processed
       false -> is start (/start?)
                  true  -> Save draft -> Send message with buttons
                  false -> echo
```

- The button carries only a short id: `callback_data` is `yes:<id>` or `no:<id>` (Telegram limits it to 64 bytes). The draft itself lives in the `drafts` data table.
- A button press arrives as a separate `callback_query` event, so the `callback_query` check must come first: such an event has no `message.text`.
- After `Answer Query`, `$json` holds Telegram's answer, so later nodes read event data with `$('Telegram Trigger').item.json…`.
- The status check makes a double press harmless: only a `pending` draft can be changed.

## Setup

1. In Telegram, create a bot with `@BotFather` and copy the token.
2. In n8n, create a **Telegram** credential with that token.
3. Create a data table named `drafts` with columns `chat_id` (number), `text` (string), `status` (string).
4. Import `telegram-draft-confirm.workflow.json` (**Workflows → Import from file**).
5. Select your Telegram credential in every Telegram node, and select the `drafts` table in `Save draft`, `Get draft` and `Update draft` (the file holds the placeholder `REPLACE_WITH_YOUR_DRAFTS_TABLE`).
6. Publish the workflow. n8n must be reachable over HTTPS (`WEBHOOK_URL` set) so Telegram can deliver updates.

## Check that it works

1. Send `/start` to the bot: a message with two buttons appears and a `pending` row is added to `drafts`.
2. Press **Так**: the bot replies "Запис підтверджено: Масаж, 15:00" and the row becomes `confirmed`.
3. Press **Так** again on the same message: the bot replies that the entry is already handled and the row stays `confirmed`.
4. Open **Executions** in n8n to see each run and the data of every node.

Do not press buttons on messages sent by an older version of the workflow: their `callback_data` may not match the current format.
