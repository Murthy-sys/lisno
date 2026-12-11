# Vendor acknowledgement and execution timeline validation

Status: approved. Timing choices confirmed by the user on 11 December 2026; task plan approved and Mode A selected.

## Goal
Combine vendor work acknowledgement, a short checklist, proposed start date and tentative completion date into one submission. Require Project Manager approval before the proposal becomes the confirmed execution schedule. Validate both vendor submission and PM approval against the Main Line's P1/P2/P3 deadline and the project execution deadline.

## Confirmed decisions
- Preserve P1/P2/P3 limits of 2/4/7 working days; do not replace them with phase percentages.
- Copy the current finalized Design-day calculation exactly for Execution, selecting the Execution matrix instead of the Design matrix. Do not change Design arithmetic to the configuration page's percentage description.
- Keep the compact vendor UI. No separate initial “Acknowledge” then “Propose schedule” interaction is needed.

## Current behavior and evidence
- `backend/src/domain/vendor-execution.ts`: acknowledgement requires neither dates nor checklist. Schedule proposal/confirmation require valid calendar dates and finish >= start, but not priority/project bounds.
- `backend/src/services/vendor-execution.service.ts`: acknowledge records the actor/time and changes status to awaiting_schedule. propose_schedule stores dates separately; confirm_schedule confirms the exact current proposal. Revised schedules require reasons and preserve original reporting obligations.
- `backend/src/services/vendor-execution-projection.ts`: vendor actions are role/state gated; the existing Project Manager operational identity is `site_manager`. Work reporting additionally depends on confirmed schedule and existing payment readiness.
- `backend/src/domain/execution-priority-targets.ts`: p1=2, p2=4, p3=7. `execution-priority-deadline.ts` skips weekends using the project timezone and preserves the starting wall-clock time. The allowance is not restarted by vendor acknowledgement.
- `backend/src/services/execution-priority-deadlines.ts`: persisted Main Line deadlines contain startedAt, originalDueAt, priority and timezone; issuance can enroll scope later. Existing snapshots are immutable original obligations.
- `backend/src/contracts/workflow-timelines.ts`: Design and Execution matrices already exist. Both use `ceil(baseWorkdays * (100 + 2 * selectedColumn) / 100)`. Execution base days default to40/50/70/80 across project-value bands and can be configured.
- `backend/src/domain/designer-custom-costing-duration.ts`: selects project-value band and custom column from included source lines, including established PMC valuation. Its implemented ratio is total project value divided by custom value; tests explicitly cover it. Finalized Designer assignment uses the capped-column option. This differs from configuration-page explanatory copy, but the user explicitly chose current code parity.
- `backend/src/services/designer-assignment.service.ts`: stores accepted Design timing rather than recomputing accepted workdays on every read. `designer-workday-countdown.ts` provides timezone-aware weekday calculations.
- `backend/src/services/project-workflow.service.ts`: execution activation establishes actualStartAt and priority tracking; `Project` also stores plannedStartAt/plannedEndAt. No authoritative calculated Execution-duration snapshot was identified in the inspected path.
- Existing payment changes remain dirty in the worktree. Preserve them and their tests; this specification does not authorize rewriting those changes.

## UX requirements
### Vendor form
One compact form titled “Acknowledge work and propose dates” contains:
1. Required, initially unchecked checklist:
   - “I have reviewed the awarded scope, quantities and specifications.”
   - “I have reviewed the applicable drawings, material requirements and site dependencies.”
   - “I can arrange the resources needed for the dates proposed below.”
2. Required Start date and Tentative completion date.
3. A compact read-only timing summary: Main Line priority, applicable priority deadline, project execution deadline and latest permitted completion date. Show timezone/working-day basis where it affects interpretation.
4. One action: “Acknowledge and submit dates”. Hide the generic Action selector where this is the sole available action. No default checked checklist or fabricated completion date.
5. After success: “Awaiting Project Manager approval”, proposed dates and recorded acknowledgement. Do not present the proposed finish as committed until approval.
6. No Reason field for initial submission. Require a reason when replacing a submitted proposal or revising an existing confirmed commitment. Preserve drafts on recoverable errors.

Checklist items are declarations of review/planning, not proof that payment was received, materials delivered, or site access already granted. Keep those separate workflow gates intact.

### Project Manager review
- Use the existing assigned Project Manager permission and execution review location.
- Show checklist answers, vendor identity, submission time, proposed dates and all applicable bounds.
- Approve the exact current proposal; the PM does not silently edit the vendor's proposed dates. Provide a reasoned “Request revised dates” path so an unsuitable proposal can return to the vendor without losing acknowledgement/history.
- Revalidate bounds, source revisions, actor assignment and proposal version on approval. If the proposal has become stale or expired, require revised dates rather than approve an obsolete commitment.
- After approval, show Confirmed start/finish and allow only the existing downstream actions whose other gates are satisfied.

## Duration calculation and timeline source
1. Extend/reuse the existing calculation through a phase parameter/shared pure helper. Keep Design outputs byte-for-byte equivalent for the existing regression fixtures; avoid a second independently maintained formula.
2. Execution uses exactly the finalized Design path's project-value bands, included-item/custom classification, PMC valuation, null/invalid handling, column rounding and maximum-column cap; only the selected matrix is `matrices.execution`.
3. Preserve calculated/tentative/unavailable status. Tentative results are visibly labelled and recorded as tentative when reviewed; unavailable results never become guessed zero/default deadlines.
4. Capture the approved estimate/review identity, effective configuration version/base inputs, selected band/column, calculated duration/status, timezone, execution start anchor and resulting due date in a versioned project Execution timing snapshot. Snapshot the approved execution scope when execution activates; later configuration edits do not silently reschedule projects.
5. Use the existing execution activation actualStartAt as the project duration anchor, not each vendor acknowledgement. Reuse Design working-day/calendar semantics for adding the calculated Execution duration. P1/P2/P3 retain their existing original deadline semantics and anchors.
6. Keep plannedEndAt as the existing project commitment. The enforceable project completion boundary is the earlier of that commitment and the calculated Execution due date, where both are valid. Display which bound constrains the vendor. Do not overwrite original project or priority deadlines to make a proposal fit.
7. Date fields represent local project calendar dates. Compare them to local date boundaries from the authoritative timestamp deadlines; retain original timestamps for existing overdue/KPI calculations. Do not introduce browser-timezone shifts or an accidental one-day reduction by treating a date-only completion value as midnight UTC.

## Backend validation and state transitions
- Initial acknowledge command atomically stores checklist version/answers, actor/time, source/timeline version and both proposed dates. No partially acknowledged record if date validation fails.
- Require all checklist declarations, real dates, start <= finish, start not before the current local day or execution start, and finish no later than both applicable priority and project boundaries. Preserve working-day deadline calculations; do not introduce a new rule prohibiting weekend site work merely because the allowance skips weekends.
- Missing priority, missing/unavailable timeline or invalid source produces an explicit setup/review blocker. If the deadline is already past, show that no valid future proposal is available; do not reset the original clock or allow backdated acknowledgement to bypass it.
- Acknowledgement plus proposal -> awaiting PM review. PM approval -> confirmed schedule; PM request for revision -> vendor resubmission with reason. A replacement proposal must not authorize work against unapproved new dates.
- Existing confirmed schedule remains the active commitment while a change awaits review; retain original reportingStartsOn and original deadlines. The new approved schedule creates a revision and audit event.
- Reuse transactions, idempotency keys, expected-version checks, immutable actor identity, issued-order freshness and assignment/project authorization. Concurrent approval/revision cannot confirm a superseded proposal. Exact replay must not duplicate checklist/acknowledgement or notifications.
- PM approval has no bypass for deadline violations. An already expired/infeasible timeline requires an authorized, separately audited timeline correction process; this feature does not grant vendors or PMs a silent deadline-extension power.

## Data/API and notification impacts
- Extend Execution command/view/event/state contracts with versioned checklist evidence, proposal review status/revision and authoritative schedule constraints. Maintain stable project, assignment, issued order/revision and source Main Line identities.
- Add a project Execution-timing snapshot through established persistence boundaries; keep repository-backed memory/Mongo paths aligned where the contract is repository-owned. Do not force direct-Mongoose execution services into a new repository abstraction.
- Keep frontend/backend types, runtime schema, canonical route-operation registry and OpenAPI synchronized. Add only operation-specific permissions if the existing execution command cannot safely express revised-date requests.
- Reuse existing execution in-app routing to notify the assigned PM on submission and the vendor on approval/revision request, deduplicated by semantic event. No external mail or real customer communication during implementation/testing.
- Refresh vendor and PM detail/list/status queries after mutations. Error/stale/permission/loading states must be visible; frontend date restrictions are convenience only, backend validation is authoritative.

## Compatibility and history
- Do not manufacture checklist attestations for old acknowledgements or require completed work to be acknowledged again.
- Already acknowledged but unscheduled work can submit proposed dates through a recovery path; collect new checklist evidence when missing, clearly dated now rather than backdated.
- Keep existing confirmed schedules and audit history readable. Apply new bound checks to new/revised commitments, without retroactively rewriting historical confirmations or KPI baselines.
- Existing active projects lacking an Execution timing snapshot need a traceable initialization path. Recover activation-time source/configuration evidence where available. If it cannot be established, present an explicit authorized setup/review state; do not silently calculate an allegedly original deadline using today's configuration. Define the exact versioned setup/recovery command in the task plan after approval.
- No automatic database backfill, migration execution, seed, deadline reset or production update is included.

## Scope and non-goals
Included: combined acknowledgement UX, checklist evidence, PM schedule approval/revision loop, Execution-duration parity with Design, authoritative priority/project date bounds, snapshot/recovery handling and focused verification.
Excluded: changing Design calculation semantics, changing P1/P2/P3 durations or original anchors, new phase-window percentages, vendor payment behavior, quotation pricing, holiday administration, broad dashboard redesign, deployment and live migrations. The configuration description mismatch is recorded here; changing its product meaning or Design arithmetic is outside this scope.

## Risks and acceptance criteria
A1. An eligible vendor can submit all checklist answers and two valid dates once; missing declarations/invalid dates produce no acknowledgement/proposal write.
A2. The assigned PM sees the exact proposal and can approve or request revised dates. Vendors/other project managers cannot approve it. Repeated and concurrent actions preserve one authoritative version and actor history.
A3. P1/P2/P3 remain2/4/7 working days. Test weekend/timezone boundaries, same-day dates, last permitted date, one day late, expired priority deadlines and project deadline shorter than priority deadline. No new acknowledgement resets originalDueAt.
A4. Execution workdays exactly match finalized Design selection logic applied to the Execution matrix: value-band edges, custom quotient edges,30-column cap, pending custom/default5 column, PMC source values and unsupported/invalid values. Existing Design results remain unchanged.
A5. Project timing is frozen with source/configuration provenance; changed configuration does not shift an existing deadline. Current project commitment and calculated due date are enforced consistently in vendor and PM screens/APIs.
A6. Changed source/timeline/assignment or delayed PM approval forces safe refresh/revision when necessary. No stale or direct API path bypasses constraints.
A7. Existing acknowledged, confirmed, completed, superseded and legacy records retain accurate history; missing snapshots show recovery rather than guessed dates/checklists. Existing payment/reporting gates and original obligations remain intact.
A8. Rendered desktop/mobile and keyboard checks confirm compact layout, clear bounds/errors, pending-review/revision states, no unnecessary initial reason/action dropdown, and preserved drafts.
A9. Focused backend tests, replica-set tests for changed transactional flows, frontend tests, typechecks/builds, route/OpenAPI checks and diff hygiene are recorded. Use asymmetric projects/vendors/PMs. Do not claim unrelated baseline registry failures passed.

## Open decisions
The two material timing choices and this specification are approved. Exact contracts, implementation ownership and verification evidence are recorded in the separate approved task plan. No open product decision remains; insufficient historical evidence intentionally blocks recovery rather than allowing a deadline override.
