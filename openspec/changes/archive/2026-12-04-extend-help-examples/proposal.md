# Proposal

## Why

The help message does not show everything a request may contain. It mentions only the evening as a time preference, and says nothing about morning and afternoon, about "після 16:00" and "до 14:00", about a client's first name when surnames repeat, or about writing a date.

## What Changes

- The help message adds examples with a part of the day and with "after" and "before" a time, names the three parts of the day, shows a first name for namesakes, and says a date can be written instead of "завтра" or a weekday.

No change in how requests are processed.

## Capabilities

### Modified Capabilities
- `appointment-booking`: "Help reply" states the time preferences, the first name and the date.

## Impact

- The text of `Send help` (`n8n/nodes/booking/send-help.text.txt`, `n8n/booking.workflow.json`) and `docs/booking.md`. The owner imports the updated workflow.
