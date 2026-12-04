# concurrency-limits Specification

## Purpose
Defines how the clinic states how many appointments may run at the same time in a room and for a specialist, and how a booking is validated against those limits.

## Requirements

### Requirement: Rule contract
The reference data SHALL hold each procedure rule as a row of a rule list with a number, a room or "Будь-який", a rule kind and a value, and SHALL link it to the procedures it applies to in a separate link list with one row per rule and procedure. A linked procedure SHALL be a procedure from the procedure list or "Будь-яка". A rule SHALL apply to an appointment when its room is the appointment's room or "Будь-який" and the appointment's procedure is linked to it or "Будь-яка" is. An unknown rule kind SHALL be reported as an error and SHALL NOT be ignored silently.

#### Scenario: Rule for every room
- **WHEN** a rule names the room "Будь-який"
- **THEN** it applies in every room

#### Scenario: Rule linked to several procedures
- **WHEN** a rule is linked to the procedures ЕФ and СМТ
- **THEN** it applies to an appointment of either procedure

#### Scenario: Several rules apply
- **WHEN** more than one rule applies to an appointment
- **THEN** the appointment must satisfy all of them; no rule overrides another

#### Scenario: Unknown rule kind
- **WHEN** a rule has a kind the check does not know
- **THEN** the check reports an error for the affected appointments

### Requirement: Maximum of simultaneous appointments
A rule of the kind "Макс. одночасно" SHALL limit the number of appointments running at the same moment in the room. The appointments counted SHALL be those of all procedures linked to the rule together, or of every procedure when "Будь-яка" is linked. A room with no applicable rule of this kind linked to "Будь-яка" SHALL host at most one appointment at a time.

#### Scenario: Limit on one procedure
- **WHEN** a rule with the maximum 1 is linked to "СМТ" in a room
- **THEN** no moment may have more than one СМТ appointment in that room

#### Scenario: Procedures counted together
- **WHEN** a rule with the maximum 2 is linked to "ЕФ" and "СМТ"
- **THEN** ЕФ and СМТ appointments together may not exceed 2 at any moment, so two ЕФ plus one СМТ is rejected, one ЕФ plus one СМТ is accepted, and the rule also applies when the new booking is СМТ

#### Scenario: Room capacity
- **WHEN** a rule with the maximum 3 is linked to "Будь-яка" in a room
- **THEN** a fourth appointment of any procedure running at the same moment in that room is reported as a conflict

#### Scenario: Room without a capacity rule
- **WHEN** two appointments overlap in a room with no capacity rule
- **THEN** the second one is reported as a conflict

### Requirement: Procedures that need a specialist throughout
A rule of the kind "Потрібен фахівець весь час" with the value "так" SHALL mark the procedures linked to it as needing a specialist for the whole visit, and SHALL NOT be linked to "Будь-яка"; a procedure without such a rule does not. A specialist SHALL be busy only during appointments of such procedures and SHALL NOT have two of them at the same moment.

#### Scenario: Machine procedure frees the specialist
- **WHEN** a specialist starts a procedure that does not need a specialist throughout
- **THEN** the same specialist may take another appointment at that time, subject to the other rules

#### Scenario: Manual procedures of one specialist
- **WHEN** a specialist has a procedure that needs them throughout
- **THEN** the same specialist cannot have another such procedure at the same time, while a different specialist can

### Requirement: Validation uses the largest simultaneous count
A booking SHALL be accepted only if, at every moment of its duration, the number of non-cancelled appointments running at that moment, including the new one, does not exceed the room capacity or the maximum of any applicable rule. Appointments that overlap the new one but not each other SHALL NOT be counted together.

#### Scenario: Overlaps that are not simultaneous
- **WHEN** appointments B and C each overlap the new appointment A, but B ends before C starts
- **THEN** at most two appointments run at any moment, and a limit of 2 is not exceeded

#### Scenario: Limit exceeded at one moment
- **WHEN** adding a booking would exceed the capacity or a rule maximum at any single moment of its duration
- **THEN** the booking is reported as not allowed and the reason names the exceeded rule

#### Scenario: Cancelled appointments
- **WHEN** an appointment is cancelled
- **THEN** it is not counted

### Requirement: Default duration of a procedure can be overridden
Each procedure SHALL have a default duration, and an administrator SHALL be able to book an appointment with a different duration.

#### Scenario: Changed duration
- **WHEN** an administrator books a 20-minute procedure for 30 minutes
- **THEN** the appointment occupies 30 minutes and the limits are evaluated over those 30 minutes

### Requirement: One appointment at a time per client
A booking SHALL NOT be accepted when the same client already has a non-cancelled appointment on that date whose time overlaps it, regardless of the doctor, room, procedure or rules. The client SHALL be the same when the client label (name and phone) is the same. Appointments where one ends at the moment the other starts SHALL NOT count as overlapping. The refusal SHALL be reported as "Помилка: клієнт уже записаний на цей час".

#### Scenario: Another doctor and room
- **WHEN** a client has an appointment 15:00-16:00 and a booking for the same client at 15:30 with another free doctor and room is checked
- **THEN** the booking is refused with "Помилка: клієнт уже записаний на цей час"

#### Scenario: Back to back
- **WHEN** a client has an appointment 15:00-16:00 and a booking for the same client starts at 16:00
- **THEN** the client's appointment does not prevent it

#### Scenario: Cancelled appointment
- **WHEN** the client's overlapping appointment is cancelled
- **THEN** it does not prevent the booking

#### Scenario: Namesake
- **WHEN** a client with the same name and a different phone has an appointment at that time
- **THEN** it does not prevent the booking

#### Scenario: Search for free time
- **WHEN** free time is searched for a client who has an appointment 15:00-16:00
- **THEN** no slot that overlaps it is offered

#### Scenario: Booked between confirmation and "Так"
- **WHEN** an overlapping appointment of the client is added after the confirmation was shown and "Так" is pressed
- **THEN** nothing is written to the appointment sheet and the refusal is logged
