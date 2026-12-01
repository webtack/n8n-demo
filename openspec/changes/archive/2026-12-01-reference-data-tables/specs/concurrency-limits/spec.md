# Spec Delta

## MODIFIED Requirements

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
