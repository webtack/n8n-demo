# Spec Delta

## MODIFIED Requirements

### Requirement: Room rule is stated in the procedure-room list
The spreadsheet SHALL state the allowed rooms of a procedure only in the procedure-room list ("Процедури-Кабінети"), one row per procedure and room. The room of a row SHALL be either a room from the room list or empty; an empty room means that the procedure may be performed in any room. The procedure list ("Процедури") SHALL NOT carry a separate any-room flag.

#### Scenario: Specific rooms
- **WHEN** a procedure has rows only with concrete rooms
- **THEN** the procedure may be performed only in those rooms

#### Scenario: Any room
- **WHEN** a procedure has a row with an empty room
- **THEN** the procedure may be performed in any room

#### Scenario: Value offered to the administrator
- **WHEN** an administrator fills the room cell of a procedure-room row
- **THEN** the drop-down offers the rooms from the room list and the cell may be left empty

### Requirement: Booking validation honours the rule
The check of an appointment SHALL accept its room when the procedure has a row with that exact room or a row with an empty room and the room exists in the room list, and SHALL otherwise report that the procedure is not performed in this room. A room cell that the spreadsheet read returns as empty, missing or blank SHALL be read as empty.

#### Scenario: Any-room procedure in a concrete room
- **WHEN** a procedure has a row with an empty room and is booked into any room that exists in the room list
- **THEN** the room check passes

#### Scenario: Any-room procedure in an unknown room
- **WHEN** a procedure has a row with an empty room and is booked into a room that is not in the room list
- **THEN** the check reports that the procedure is not performed in this room

#### Scenario: Restricted procedure in a wrong room
- **WHEN** a procedure has only rows with other rooms
- **THEN** the check reports that the procedure is not performed in this room

#### Scenario: Procedure without any row
- **WHEN** a procedure has no row in the procedure-room list
- **THEN** the check reports that the procedure is not performed in this room

#### Scenario: Mixed rows
- **WHEN** a procedure has both a row with an empty room and rows with concrete rooms
- **THEN** the empty room prevails and every room is accepted

#### Scenario: Empty cell as read from the sheet
- **WHEN** the spreadsheet read returns the room of a row as an empty string, as a missing field or as blanks
- **THEN** the row is treated as an any-room row

## REMOVED Requirements

### Requirement: "Будь-який" is not a bookable room
**Reason**: The value "Будь-який" no longer exists in the test workbook; an empty room cell means any room, so there is no special room value that could be offered by mistake.
**Migration**: The room of an appointment is chosen only from the room list (stated in the test-workbook capability). A workbook that still holds "Будь-який" in a procedure-room row is regenerated from the updated generator.
