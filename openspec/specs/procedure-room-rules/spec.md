# procedure-room-rules Specification

## Purpose
Defines how the clinic spreadsheet states which rooms a procedure may be performed in, and how a booking's room is validated against that rule.

## Requirements

### Requirement: Room rule is stated in the procedure-room list
The spreadsheet SHALL state the allowed rooms of a procedure only in the procedure-room list ("Процедури-Кабінети"), one row per procedure and room. The room of a row SHALL be either a room from the room list or the special value "Будь-який". The procedure list ("Процедури") SHALL NOT carry a separate any-room flag.

#### Scenario: Specific rooms
- **WHEN** a procedure has rows only with concrete rooms
- **THEN** the procedure may be performed only in those rooms

#### Scenario: Any room
- **WHEN** a procedure has a row with the room "Будь-який"
- **THEN** the procedure may be performed in any room

#### Scenario: Value offered to the administrator
- **WHEN** an administrator fills the room cell of a procedure-room row
- **THEN** the drop-down offers "Будь-який" and the rooms from the room list

### Requirement: "Будь-який" is not a bookable room
The value "Будь-який" SHALL NOT be offered as the room of an appointment.

#### Scenario: Appointment room drop-down
- **WHEN** an administrator fills the room of an appointment
- **THEN** only rooms from the room list are offered

### Requirement: Booking validation honours the rule
The check of an appointment SHALL accept its room when the procedure has a row with that exact room or a row with "Будь-який", and SHALL otherwise report that the procedure is not performed in this room.

#### Scenario: Any-room procedure in a concrete room
- **WHEN** a procedure has a "Будь-який" row and is booked into any room that exists in the room list
- **THEN** the room check passes

#### Scenario: Restricted procedure in a wrong room
- **WHEN** a procedure has only rows with other rooms
- **THEN** the check reports that the procedure is not performed in this room

#### Scenario: Procedure without any row
- **WHEN** a procedure has no row in the procedure-room list
- **THEN** the check reports that the procedure is not performed in this room

#### Scenario: Mixed rows
- **WHEN** a procedure has both a "Будь-який" row and rows with concrete rooms
- **THEN** "Будь-який" prevails and every room is accepted
