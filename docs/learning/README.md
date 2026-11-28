# n8n learning sandbox: from a free-text message to a confirmed draft

A small Telegram bot built to learn n8n before the real booking bot. It is not part of the clinic automation itself; it practises the chain that bot needs:

1. An LLM turns a free-text administrator message into structured booking fields.
2. A deterministic step validates the doctor against a list and checks that the booking is complete.
3. The parsed booking is saved as a draft, and the administrator confirms it with a button. Nothing is finalised before that.

All data in this sandbox is fictional (three test doctors). "Confirmed" only changes a status in the `drafts` table; nothing is written to a schedule yet.

## What the bot does

| You do | Bot does |
|---|---|
| Send a complete booking, e.g. `Запиши Іваненка на масаж завтра о 15:00 до Коваля` | Saves a `pending` draft and asks "Підтвердити запис?" with the summary and buttons **Так** / **Ні** |
| Send a booking with something missing, e.g. `масаж завтра для Іваненка` | Shows the parsed fields and "Не вистачає: час"; no draft, no buttons |
| Send a booking with a doctor that is not in the list next to a client | Shows the doctor with `⚠ немає в списку` and "Не вистачає: лікар (немає в списку)"; no draft |
| Send text with a name that is not a doctor and no client, e.g. `лазер, Сидоренко` | Treats the name as the client (then reports what is missing) |
| Press **Так** | Sets the draft to `confirmed`, replies "Запис підтверджено: …" |
| Press **Ні** | Sets the draft to `cancelled`, replies "Запис скасовано: …" |
| Press a button on an already handled draft | Replies "Цей запис уже оброблено (статус: …)"; the row is not changed |
| Press a button whose draft row no longer exists | Replies "Чернетку не знайдено" |
| Send `/start` | Demo of the button mechanism: saves a fixed draft "Масаж, 15:00" and asks to confirm it |

A booking is complete when it has client, procedure, date and time. The doctor is optional, but a doctor that is not in the `doctors` table blocks the draft.

Example confirmation message:

```
Підтвердити запис?
Іваненко, масаж, 2026-11-29 15:00, Коваль
[ Так ] [ Ні ]
```

## How it works

```
Telegram Trigger (message + callback_query)
  -> If button?  (callback_query exists)
       true  -> Answer Query -> Parse data -> Get draft -> Still pending?
                  true  -> Update draft -> Send result
                  false -> Send already processed
       false -> is start (/start?)
                  true  -> Save draft -> Send message with buttons          (demo)
                  false -> Extract booking (LLM) -> Get doctors -> Match doctor -> Complete?
                             true  -> Save parsed draft -> Send confirm
                             false -> Send parsed
```

**Parsing and doctor validation**

- `Extract booking` is an Information Extractor with an OpenAI Chat Model (`gpt-6-luna`). It returns `client_name`, `procedure`, `date` (`YYYY-MM-DD`), `time` (`HH:mm`) and `doctor`. The system prompt contains today's date, so words like "завтра" become real dates, and it requires person names in the nominative case.
- The model only parses text. `Match doctor` (a Code node) validates deterministically: it compares the extracted doctor with the names and aliases in the `doctors` table, ignoring case. A name that is not a doctor and has no client next to it is moved to the client field; a known doctor found in the client field is moved to the doctor field. It also builds the list `missing` and the flag `complete`.
- `Get doctors` and `Get draft` keep an item even when the table has no rows (`alwaysOutputData`), so the bot answers instead of staying silent.

**Draft and confirmation**

- `Save parsed draft` stores a short summary in `text`, the owner chat in `chat_id`, `status = pending` and the full fields as JSON in `payload` (for a later write to a schedule).
- The button carries only a short id: `callback_data` is `yes:<id>` or `no:<id>` (Telegram limits it to 64 bytes). The draft itself lives in the `drafts` data table.
- A button press arrives as a separate `callback_query` event, so the `callback_query` check must come first: such an event has no `message.text`.
- After `Answer Query`, `$json` holds Telegram's answer, so later nodes read event data with `$('Telegram Trigger').item.json…`.
- The status check makes a double press harmless: only a `pending` draft can be changed.

## Setup

1. In Telegram, create a bot with `@BotFather` and copy the token.
2. In n8n, create a **Telegram** credential with that token and an **OpenAI** credential with an API key (OpenAI API usage is billed separately from a ChatGPT subscription; set a monthly spending limit).
3. Create two data tables:
   - `drafts`: `chat_id` (number), `text` (string), `status` (string), `payload` (string).
   - `doctors`: `name` (string), `aliases` (string, comma-separated lowercase forms).
4. Fill `doctors` with test rows, for example:

   | name | aliases |
   |---|---|
   | Коваль | коваль, коваля, ковалю, ковалем |
   | Шевчук | шевчук, шевчука, шевчуку, шевчуком |
   | Бондар | бондар, бондаря, бондарю, бондарем |

5. Import `telegram-draft-confirm.workflow.json` (**Workflows → Import from file**).
6. Select your credentials in every Telegram node and in `OpenAI Chat Model`. Select the `drafts` table in `Save draft`, `Save parsed draft`, `Get draft` and `Update draft`, and the `doctors` table in `Get doctors` (the file holds the placeholders `REPLACE_WITH_YOUR_DRAFTS_TABLE` and `REPLACE_WITH_YOUR_DOCTORS_TABLE`).
7. Publish the workflow. n8n must be reachable over HTTPS (`WEBHOOK_URL` set) so Telegram can deliver updates.

## Check that it works

1. Send `Запиши Іваненка на масаж завтра о 15:00 до Коваля`: the bot answers "Підтвердити запис?" with the summary `Іваненко, масаж, <tomorrow> 15:00, Коваль` and two buttons, and a `pending` row appears in `drafts`.
2. Press **Так**: the bot replies "Запис підтверджено: …" and the row becomes `confirmed`.
3. Press **Так** again on the same message: the bot replies that the entry is already handled and the row stays `confirmed`.
4. Send `масаж завтра для Іваненка`: the bot shows the parsed fields and "Не вистачає: час", with no buttons and no new row.
5. Open **Executions** in n8n to see each run and the data of every node.

Do not press buttons on messages sent by an older version of the workflow: their `callback_data` may not match the current format.

## Known limits

- Model output can vary between runs, and only a few phrases have been tried. Names in forms the model does not normalise, other languages and typos are untested.
- A client whose surname equals a doctor's name in the list is treated as that doctor.
- If the `doctors` table is empty, every name is treated as a client.
- The model name `gpt-6-luna` is set by ID; if your account does not offer it, choose another model in `OpenAI Chat Model`.
- The incomplete-booking reply and the unknown-doctor reply were checked only with simulated model output, not with a live message.
