# Sequential Designer timers

[Approved specification](../specs/2026-12-13-designer-sequential-tab-timers-design.md). Approved. Mode A selected.

## 1. Trace the two start events and establish regression cases

Primary owns integration and shared contracts. Capture dirty paths and target diffs. In estimate-decision.service.ts and the Designer assignment service, trace final approved decisions and successful assignments through persisted history, including automatic and manual assignment. Match by stable project and estimate IDs. Check what the assigned Designer can read before acceptance and how workflow initialization affects that read.

Reproduce both event orders, a missing prerequisite, delayed acceptance and reassignment. Establish the earliest time both conditions held together. Use the later timestamp of that qualifying pair. Never pair a superseded assignment with an unrelated approval. Preserve an established start across retries and reassignment. Missing historical evidence must remain explicit.

## 2. Derive sequential stage timing

Backend owner after step 1. Update design-workflow-state.ts, design-workflow-timing.ts and design-workflow-state.service.ts where needed. Separate timing eligibility from action permissions because workflowStageStartAt also gates writes. Avoid changing the overall Design start or accepting assignments implicitly. Use existing timing fields, with any necessary additive read fields coordinated by primary.

- Start the three-calendar-day Internal Kickoff clock immediately at the qualifying event, independently of payment, acceptance and page visits.
- Start Client Kickoff only on Internal Kickoff completion, then Key Collection on Client Kickoff completion. Preserve the two-day allowances. Keep appointment deadlines separate.
- Start Measurement after key completion, handover and receipt. Keep 15% of total Design time. Show elapsed time for Furniture Dimensions after Measurement. Start Space Planning after the furniture requirement is satisfied, with the existing remainder.
- Stop completed clocks. Suppress premature targets, reminders and overdue states. Preserve pause, timezone, workday, attribution and historical rules. No read-time writes or changes to stored deadlines.

Verify with design-workflow-state, projection, initialization, assignment and replica-set tests. Include completion before and after target, appointment confirmation, weekends, duplicate events, missing evidence, historical records and unchanged authorization.

## 3. Display both timers

Frontend owner after step 1 freezes the read contract. Update DesignerDesignPlanTasksPage, its stage timing presentation and related rendered tests. Reuse DesignerAssignmentCountdown for the overall clock. Keep it visible alongside the current stage across navigation. Show waiting prerequisites, active time, pause, completion and overdue states with accessible labels. Keep the active timer running when viewing another tab. Refresh from authoritative responses after transitions and prevent stale or cross-project values.

Verify all six tabs, delayed acceptance within existing read access, project switching, reload, overall expiry during an active stage and unchanged total targets.

## 4. Integrate and verify

Primary after steps 2 and 3. Verify that only one stage runs, that the second qualifying event starts kickoff, and that no stage transition shifts the overall deadline. Review permissions, reminder delivery conditions and history. Run focused backend and frontend suites, both typechecks and builds, desktop and mobile keyboard checks, git diff --check and status inspection. Record exact results and any unverified states. No migration, live data changes, deployment or unrelated screen edits.

In Mode A, backend and frontend can proceed in parallel after step 1 with separate ownership. Primary coordinates contracts, then runs independent integrity review and final verification sequentially. In Mode B the primary completes the same work inline.

## Implementation record

The Designer read path uses initial approval evidence and the first qualifying assignment in the recorded assignment chain. Pending proposals are excluded. Direct assignment requires no separate acceptance. Stage timing is independent of payment, write permissions and the overall countdown. Key appointments retain their own deadline. The existing nested Furniture Dimensions step shows elapsed time without a separate allocation. Upload preparation retains its existing permissions while its timer waits for furniture completion.

Initial worktree files were recorded in /tmp/designer-seq-status and /tmp/designer-seq-diff. Independent review found no confirmed defect. Browser verification used a synthetic workflow in the enterprise harness. Both 1440px and 390px showed two timers without horizontal overflow. Keyboard navigation to Client Kickoff left the timers unchanged. Axe reported zero violations. Screenshots are in /tmp/designer-seq-1440.png and /tmp/designer-seq-390.png. No live records were accessed or changed.
