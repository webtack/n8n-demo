# workflow-id-config Specification

## Purpose

Keeps the identifiers of a particular n8n instance out of the repository while the workflows stay importable on that instance with one command.

## Requirements

### Requirement: Committed exports hold no instance identifiers
Every committed workflow export SHALL hold a placeholder, starting with "REPLACE_WITH_YOUR_", wherever it refers to a Data Table, a spreadsheet or a credential, and SHALL NOT hold a link that contains such an identifier. The automated tests SHALL fail otherwise, without needing any local configuration.

#### Scenario: Clean exports
- **WHEN** the tests run on a fresh clone that has no `.env`
- **THEN** the identifier check passes

#### Scenario: A real identifier slips in
- **WHEN** a committed export refers to a Data Table, spreadsheet or credential by anything but a placeholder
- **THEN** the tests fail and name the file and the node

### Requirement: Identifiers are configured locally
The identifiers SHALL be read from the local `.env` file, which git ignores. A committed `.env.example` SHALL list every variable that the exports need, without values.

#### Scenario: Setting up another instance
- **WHEN** a user copies `.env.example` to `.env`
- **THEN** every identifier the user has to provide is listed there by name

### Requirement: Importable workflows are generated
One command SHALL produce, for every committed export, a copy with all placeholders replaced by the configured identifiers, in a location that git ignores. It SHALL NOT change the committed exports.

#### Scenario: All variables set
- **WHEN** every needed variable has a value and the command runs
- **THEN** the generated files hold no placeholder and can be imported into n8n

#### Scenario: A variable is missing
- **WHEN** a needed variable is absent or empty
- **THEN** the command fails, names every such variable and writes no file

### Requirement: Downloaded exports are returned to placeholder form
One command SHALL replace the identifiers in an export downloaded from n8n with placeholders, remove the links that contain them and remove the n8n instance id (`meta.instanceId`), so that it can replace the committed export.

#### Scenario: Export downloaded after editing in n8n
- **WHEN** the command processes a downloaded export
- **THEN** the result passes the identifier check, holds no instance id, and its nodes, connections and settings are otherwise unchanged

#### Scenario: A table that cannot be recognised
- **WHEN** a downloaded export refers to a Data Table or credential for which no placeholder is known
- **THEN** the command fails, names the node and writes no file
