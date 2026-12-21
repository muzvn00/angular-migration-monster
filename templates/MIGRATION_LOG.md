# Migration log

Append-only. One line per decision, command, gate result, fix attempt, approval or exception.
Scripts append their own lines; add yours in the same format:

`- <ISO time> <phase/hop>: <what happened> — <why / who approved>`

Kinds of entries to always write:
- approvals (plan, Node/TypeScript switches, optional migrations, exceptions to the golden rules)
- each fix attempt for a failing gate (attempt 1/2/3, hypothesis, change, result)
- pre-existing failures found by the baseline
- every n/a decision that is not obvious

## Entries

