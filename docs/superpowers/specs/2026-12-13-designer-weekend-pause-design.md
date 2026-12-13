# Designer weekend pause

## Goal and evidence

Apply one weekend calendar to Designer tab timers and Design time remaining. The screenshot shows the overall clock paused while Internal Kickoff counts down. In design-workflow-timing.ts the first three stages use calendar days and furniture uses elapsed time. The overall countdown, measurement and upload use a weekday calendar that currently excludes all Saturday. Execution timing and PM previews also call that calendar, so isolate the Designer policy.

## Requirements

- Use the project timezone. Count Saturday until 13:00, freeze from Saturday 13:00 inclusive through all Sunday, and resume Monday 00:00. Preserve the existing continuous weekday hours and 24 counted hours per allocated day.
- Apply the rule to the overall Design countdown, Internal Kickoff, Client Kickoff, Key Collection, Measurement, Furniture elapsed time and Space Planning. Preserve total allowances, fractional splits, independent starts and sequential completion gates.
- A stage triggered in the pause window records its actual start and consumes no time before Monday. Waiting and completed stages stay inactive. Show “Paused for weekend” on active paused clocks. Resume automatically without reload or elapsed-time jumps. Existing manual pauses overlap only once and remain effective after Monday when applicable.
- Use backend time for elapsed and remaining values, calculated targets, overdue transitions and reminders. Keep existing overdue status visible. Preserve original recorded deadlines and completed history. Recalculate active Design countdowns from their recorded starts using the new calendar. Never persist adjustments on reads.
- Supply an authoritative project timezone even before Designer acceptance where available. Missing timezone evidence must be explicit. Preserve permissions, actual appointment obligations and action availability. Weekend pauses alone must not prevent work.

## Scope and risks

Limit changes to Designer timing projections and presentation. Keep PM and execution calendars unchanged. Reuse existing timing and transition fields where possible. No settings edits, migrations or live data changes. Risks include double-counting pauses, stale browser clocks and changing unrelated deadlines through shared calendar code. Monday midnight means the start of Monday. No open schedule decision remains.

## Acceptance

Test both clocks at Saturday 12:59:59, 13:00, Sunday end and Monday 00:00, plus a weekend start, overlapping manual pause, multiweek span, two timezones and an overdue stage. Saturday 12:30 to Monday 00:30 consumes one hour. Verify automatic transitions, reload, project switching, sequential gating, unchanged total allocation, preserved historical deadlines and unchanged execution timing. Run focused backend and rendered tests, typechecks, builds, desktop/mobile checks and repository hygiene.
