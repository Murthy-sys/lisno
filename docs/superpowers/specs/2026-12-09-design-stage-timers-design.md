# Design timeline by stage

Date 2026-12-09

## Goal

Give each of the five Design tabs its own server-backed timer and divide the accepted project Design duration into clear stage allowances.

## Current behavior

- The assignment flow saves the project's Design Workdays and time zone. The Designer workspace uses that source for its overall weekday countdown.
- The operational workflow uses fixed calendar-day thresholds for Internal Kick Off, Client Kick Off, and On Site Actual Measurement. Their current target allowances are 3, 4, and 6 days respectively.
- Key Collection has an independent appointment countdown. The default appointment is due 48 hours after confirmation, and a Client can select a specific date and time. The workflow stage itself has no SLA countdown.
- The Designer upload stage has no stage timer. Some older projects still derive their progress from saved floor tasks.
- The web workflow shows one current-stage timer above the stage tabs. The mobile workflow exposes timing dates in expanded stages.

## Proposed allocation and start rules

| Design tab | Planned allowance | Starts when | Stops when |
| --- | --- | --- | --- |
| Internal Kick Off | Existing 3 calendar days | The workflow's recorded Design start is effective | Internal Kick Off is completed |
| Client Kick Off | 2 calendar days | Internal Kick Off is completed | Client Kick Off is completed |
| Key Collection | 2 calendar days in the allocation | Client Kick Off is completed for the stage fallback. A confirmed appointment supplies its own saved start and deadline. | Both key confirmations are recorded |
| On Site Actual Measurement | 15% of the accepted total Design Workdays | Both key confirmations are recorded and existing prerequisites are met | Measurement completion is recorded |
| Designer Uploading Space Planning with Tentative Look and Feel | Accepted Design Workdays minus the three fixed allocations and the measurement allocation | Measurement is complete and the Designer becomes eligible to start upload | The existing workflow recognizes the required Designer submission as complete |

The fixed allowances consume 7 nominal day units in the allocation. Preserve fractions for the 15% calculation and round only to the nearest millisecond. For a 20-day Design duration, the planned allowances are 3, 2, 2, 3, and 10 days respectively. Early or late completion changes the next stage's actual start. The allocation stays based on the accepted Design duration.

## Assumptions and decisions

- Retain the existing Internal Kick Off allowance because the request gives no replacement. Interpret “15%” as 15% of the total accepted Design Workdays.
- Fixed kickoff and key allowances count calendar time under their established conventions. Measurement and Design upload count weekdays in the accepted assignment time zone, consistent with the Design Workdays source. Site-access pauses exclude paused time from affected operational clocks. The saved Key Collection appointment continues on calendar time.
- A saved Key Collection appointment is authoritative in the Key Collection tab as soon as that appointment is available. When the stage is eligible and no appointment exists, show its 48-hour stage allowance from Client Kick Off completion. Appointment dates and reminder delivery retain their existing meaning.
- Existing Furniture Dimensions stays within the Client Kick Off disclosure on web. It receives no separate budget. Its submission prerequisites continue to apply. Start the upload timer at the existing upload gate rather than waiting for furniture review to finish, because the Designer can start upload at that gate.
- If the accepted duration or time zone is missing or invalid, the fixed timers remain available. Measurement and upload show timing unavailable. If the configured total cannot give upload a positive allowance, show its timing as unavailable and surface the allocation issue. Keep existing accepted duration lineage and completed workflow history.
- Continue to display the overall Design countdown where users already see it. The overall countdown begins at assignment acceptance and tracks the broader Design lifecycle. Stage clocks measure time available for the listed activities.

## Scope and contract

- Derive the five allowances and effective targets in the backend using accepted assignment timing and recorded workflow events. Reuse server-time anchoring and weekday math. Keep the calculation within the authorized Design workflow read path.
- Reuse the operational stage timing fields for allowance, state, start, due date and remaining time. Add a clock transition field only if needed for weekday-aware rendering between refreshes. Align visible stage instructions, urgency bands and kickoff communications with the effective allowance.
- Give every web tab a visible stage-timing indicator. The running stage shows a countdown with due-now, overdue and paused states. Future stages show their allowance and waiting state. Finished stages show completion. Use the same timing in the mobile workflow stage rows. A confirmed Key Collection appointment and its dedicated handoff display must agree.
- Keep existing actions, authorization, evidence, reminder scheduling, saved floor-task deadlines, and recorded appointment targets. The implementation is a derived read change with no data migration. Historical stage targets should retain their recorded or reconstructible timing basis where available.

## Acceptance criteria

1. Two projects with intentionally different accepted Design durations receive the same fixed allowances and correctly scaled measurement and upload allowances. A fractional 15% calculation preserves the total.
2. The Client Kick Off clock starts when Internal Kick Off finishes and reaches due now exactly after two calendar days. The Key Collection tab agrees with existing default and custom appointment deadlines, including before the stage opens when the appointment is already confirmed.
3. The measurement and upload clocks respect prerequisites, the assignment time zone, weekend boundaries and recorded access pauses. Upload timing stops at the existing recognized Designer submission event. Completed stages do not resume ticking on refresh.
4. Each of the five web tabs and corresponding mobile workflow rows presents meaningful timing. Switching tabs, reloading or refreshing does not reset remaining time. Pending, paused, completed, overdue and unavailable states are distinguishable without relying on color.
5. Missing, tentative, legacy and undersized duration inputs have explicit behavior. Existing appointments, role access, task deadlines and progress transitions remain valid.
6. Verify the allocation and stage transitions with focused backend coverage, tab rendering and countdown behavior with frontend and mobile tests, and the relevant Designer workflow with responsive keyboard and rendered browser checks.

## Open decisions

The assumptions above are the proposed defaults for allocation, stage starts, and how the project workday calendar applies. No additional product decision is required if those defaults are accepted.
