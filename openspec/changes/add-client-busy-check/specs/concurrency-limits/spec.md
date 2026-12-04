# Spec Delta

## ADDED Requirements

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
