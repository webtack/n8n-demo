# free-slot-search Specification

## Purpose

Defines how the Telegram bot finds free time for a client and a procedure when the administrator does not give a start time, and how the found slots are offered and chosen.

## Requirements

### Requirement: Search is started by a request without a time
When a request names a client and a procedure and no start time, the bot SHALL search for free time. The client SHALL be matched as for a booking at a given time, including the choice between namesakes, before anything about time is asked or offered. The date, a doctor and a duration SHALL be optional. A part of the day, "after" a time or "before" a time SHALL NOT count as a start time. The search SHALL write nothing to the appointment sheet or the log.

#### Scenario: No time
- **WHEN** the administrator writes "Запиши Петренко на масаж у четвер"
- **THEN** the bot searches that day instead of reporting a missing time

#### Scenario: Unknown client
- **WHEN** a request without a time names a client who is not found
- **THEN** the bot replies as for any unknown client and offers no time

#### Scenario: Namesakes
- **WHEN** a request without a time names a surname shared by two clients
- **THEN** the bot asks which client first and continues the search after the choice

#### Scenario: Day already past
- **WHEN** the request names a day before today
- **THEN** the bot replies "Цей час уже минув" and offers nothing

### Requirement: What counts as a free slot
A free slot SHALL be a start time on a half-hour boundary (":00" or ":30") that is not earlier than the current time and for which the appointment check accepts at least one doctor and room for the whole duration. The doctors and rooms tried SHALL be the same as for a booking at that time: a named doctor is never replaced. Each slot SHALL carry one doctor and room, the first one in the order used for options of a booking at a given time.

#### Scenario: Doctor busy
- **WHEN** the only tried doctor has an appointment that makes 10:00 impossible
- **THEN** 10:00 is not offered

#### Scenario: Past time today
- **WHEN** the search covers today and it is 14:10
- **THEN** no slot earlier than 14:30 is offered

#### Scenario: Named doctor
- **WHEN** the request names a doctor
- **THEN** every offered slot is with that doctor

### Requirement: Days searched
When the request names a day, only that day SHALL be searched. Otherwise the bot SHALL search today and the 13 days after it, earliest first.

#### Scenario: Named day is full
- **WHEN** the named day has no free slot
- **THEN** the bot says so and offers no slot of another day

#### Scenario: No day named
- **WHEN** the request names no day and today has no free slot
- **THEN** slots of the nearest following days are offered

### Requirement: Part of the day and time bounds
Parts of the day SHALL be defined by the start of the appointment: morning ("Зранку") before 12:00, afternoon ("Після обіду") from 12:00 and before 17:00, evening ("Ввечері") from 17:00. "After T" SHALL keep slots that start at T or later. "Before T" SHALL keep slots that end no later than T. When the message gives a part of the day or a bound, the bot SHALL apply all that are given and SHALL NOT ask for the part of the day.

#### Scenario: Evening in the message
- **WHEN** the administrator writes "Запиши Петренко на масаж у четвер ввечері"
- **THEN** the bot offers slots that start at 17:00 or later without asking anything about the time

#### Scenario: After
- **WHEN** the message says "після 16:00"
- **THEN** a slot that starts at 16:00 may be offered and one that starts at 15:30 is not

#### Scenario: Before
- **WHEN** the message says "до 14:00" for a 60 minute procedure
- **THEN** a slot that starts at 13:00 may be offered and one that starts at 13:30 is not

### Requirement: Asking for the part of the day
When the message gives neither a part of the day nor a bound, and at least two parts of the day have a free slot in the days searched, the bot SHALL ask "Коли зручно?" with one button for each part that has a free slot, and for no other part. After a part is chosen, the bot SHALL search that part with the appointments as they are at that moment. When only one part has a free slot, the bot SHALL offer its slots without asking.

#### Scenario: Three parts free
- **WHEN** a request without a time hint finds free slots in the morning, afternoon and evening
- **THEN** the bot shows "Зранку", "Після обіду" and "Ввечері" and waits

#### Scenario: Morning full
- **WHEN** only the afternoon and evening have free slots
- **THEN** only "Після обіду" and "Ввечері" are shown

#### Scenario: One part only
- **WHEN** only the evening has free slots
- **THEN** the evening slots are offered directly

### Requirement: Offering slots
The bot SHALL offer slots that do not overlap each other: the earliest free slot, then the earliest free slot of the same day that starts no earlier than the previous one ends, and so on through the following days, at most 8 in total. Each slot SHALL be a button that shows the time, the doctor and the room, and also the weekday and date when the request named no day. When exactly one slot is offered the bot SHALL go straight to the confirmation. The order SHALL NOT depend on the language model.

#### Scenario: Slots do not overlap
- **WHEN** a 60 minute procedure is free at every half hour from 09:00 to 11:00
- **THEN** the offered starts are 09:00, 10:00 and 11:00

#### Scenario: More than eight
- **WHEN** ten non-overlapping slots are free
- **THEN** the earliest eight are offered

#### Scenario: One slot
- **WHEN** exactly one slot is found
- **THEN** the bot shows the confirmation with "Так" and "Ні"

### Requirement: Choosing a slot
Choosing a slot SHALL show the same confirmation as a booking at a given time, with the date, start, end, doctor and room of the slot. From there the confirmation, the second check, the write and the log SHALL behave as for a booking at a given time. A button of a draft that is already handled, or of an earlier step of the same draft, SHALL NOT change anything.

#### Scenario: Book a found slot
- **WHEN** the administrator picks a slot and presses "Так"
- **THEN** the appointment with that date, time, doctor and room is checked again and written

#### Scenario: Slot taken meanwhile
- **WHEN** the chosen slot is booked by someone else before "Так" is pressed
- **THEN** nothing is written and the refusal is logged

### Requirement: Nothing free
When no slot is found, the bot SHALL say "Вільного часу немає" and offer no buttons. It SHALL add the cause when the named doctor is unknown or inactive, when the named doctor does not perform the procedure, when no doctor performs the procedure, or when none of the tried doctors works on the named day.

#### Scenario: Doctor does not perform the procedure
- **WHEN** the named doctor does not perform the requested procedure
- **THEN** the reply says there is no free time and that the doctor does not perform the procedure

#### Scenario: Doctor does not work that day
- **WHEN** the named day is outside the working days of the named doctor
- **THEN** the reply says there is no free time and gives the schedule reason

#### Scenario: Fully booked
- **WHEN** the doctor works that day but every slot is taken
- **THEN** the reply says there is no free time

### Requirement: Unreadable rows stop the search
When the appointment sheet has an unreadable row for a day that the search has to examine, the bot SHALL offer no slots and SHALL name the row.

#### Scenario: Broken row on the searched day
- **WHEN** the named day has a row with an unparsable start time
- **THEN** the bot names the row and offers nothing
