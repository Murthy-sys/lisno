# Sequential Designer tab timers

## Goal and evidence

Keep the total Design countdown visible while showing the current step’s timer. Opening a tab, scheduling a meeting or reaching a deadline never advances the sequence.

The current workflow has six tabs. design-workflow-state.ts already checks predecessor completion and key handover evidence. design-workflow-timing.ts also has a separate appointment clock starting at confirmation. DesignerDesignPlanTasksPage.tsx reads the overall designCountdown. Verify both timer paths and rendered states before changing them. No specific premature start has yet been reproduced.

## Behavior

Start Internal Kickoff immediately when both the estimate is approved and a Designer is assigned to the same project. Use the later of the recorded approval and assignment timestamps. While either is missing, show which condition is pending. No separate Designer acceptance, payment, manual start or page visit is required for this timer. Preserve its original start across reassignment and retries. Keep this trigger separate from the overall Design clock and existing action permissions.

Each subsequent step starts at the recorded completion of all required predecessors. Use server timestamps even when the page is closed. A late completion delays the next timer and an early completion starts it immediately. Never start two tab countdowns together.

| Designer tab | Start condition | Existing allowance |
|---|---|---|
| Internal Kickoff | Estimate approved and Designer assigned, whichever happens last | 3 calendar days |
| Client Kickoff | Internal Kickoff completed | 2 calendar days |
| Key Collection | Client Kickoff completed | 2 calendar days |
| Site Measurement | Key Collection completed with handover and receipt | 15% of total Design time |
| Existing Furniture Dimensions | Measurement completed | No separate allocation |
| Space Planning and Tentative Look and Feel | Furniture step completed under current rules | Total minus 7 days and measurement allowance |

Keep the overall duration, original target, timezone, working-day rules, pauses and completion policy independent of tab changes. Preserve existing fractional allowances. Never extend or restart the total when a tab completes or overruns. Preserve overdue visibility even if a later tab still has time remaining.

Show the total and current step together across tab navigation. Future tabs say which completion they await, with no running timer, overdue status or early reminder. Completed tabs stop and retain recorded completion. Show elapsed active time for Furniture Dimensions without inventing a deadline. Keep confirmed appointment dates and obligations distinct from the Key Collection stage timer. Preserve historical evidence, existing pause behavior and permissions.

## Scope and risks

Limit changes to Designer timing presentation and necessary backend timing projections. Reuse existing fields wherever possible. No configuration, PM, allocation, audit history or stored deadline changes. No migrations or writes on reads. Missing or inconsistent prerequisites must not fabricate starts. Handle stale responses, reloads and project switches without leaking timers. No open decision on percentages.

## Acceptance

Verify both event orders, simultaneous events, either prerequisite missing, delayed Designer acceptance, reassignment and duplicate events. Confirm the three-day timer starts at the second event and the overall Design timeline keeps its existing start and target.

Verify each transition before, at and after completion, including early and overdue completion, scheduled but incomplete kickoff, missing key receipt, appointment confirmation, furniture completion, pauses, weekends, and overall expiry. Verify navigation and reload preserve the same server-derived start and total. Test two projects, existing historical records, desktop/mobile rendering, keyboard access and accessible timer labels. Run focused backend and frontend regressions, affected typechecks and builds, and repository hygiene checks.
