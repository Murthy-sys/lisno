# Optional vendor reference dates

Date: 2026-12-14
Status: Implemented and verified for web/backend; existing unrelated mobile typecheck limitation recorded in plan

## Goal

Make Start date and Tentative completion date optional saved reference information on non-PMC vendor acknowledgement. The user clarified that these are retained for the vendor/KPI record and must not affect project deadlines or other workflow behavior.

## Current behavior and evidence

- `frontend/src/features/execution/ExecutionScheduleFields.tsx` marks both fields required, applies permitted execution-window bounds and displays scheduling warnings.
- `ExecutionDetailPanel.tsx` requires schedule constraints and validates both dates before acknowledgement.
- `backend/src/domain/vendor-execution.ts` requires dates/constraints for acknowledgement and schedule proposal actions.
- `vendor-execution.service.ts` validates dates against execution timing, writes proposedSchedule and moves acknowledgement into awaiting_schedule. Confirmation writes an enforceable schedule and reporting start.
- `vendor-execution-projection.ts` gates progress reporting on state.schedule and derives schedule-required/overdue flags. Domain sorting also uses proposed/confirmed finish dates.
- Shared screens/services also support PMC. Preserve that flow per the user's earlier explicit constraint.

## Requirements and UX

1. Both date fields are individually optional. Saving neither, either one, or both is supported. Empty values are stored as absent/null, never fabricated dates.
2. When supplied, dates must be valid calendar dates; if both are supplied completion cannot precede start. Past dates and dates outside official project windows are allowed as reference data.
3. Show labels `Start date (optional)` and `Tentative completion date (optional)` with one short note: `For reference only. These dates do not change project deadlines.`
4. Replace `Acknowledge and submit dates` with `Acknowledge work`. Keep scope/requirements acknowledgement; reword the resource declaration so it does not depend on dates being entered.
5. Do not show the expired scheduling-window warning as an acknowledgement blocker. Existing official deadline information elsewhere must remain truthful and distinguishable.
6. Save the supplied dates to the stable assignment/vendor/project identity, expose them read-only in vendor and internal work details, and retain audit actor/time/version for reference. Any later reference-date edit uses the same reference semantics and never becomes a formal schedule proposal.
7. Missing reference dates or PM review of them must not block acknowledgement or subsequent progress reporting. Preserve independent access, project-state, payment-readiness, evidence, completion-review and hold protections.

## Reference-only semantics

Use a separate nullable reference-date record, not proposedSchedule/schedule, as the source of truth for these inputs. Backend project/order classification determines applicability; do not trust a client flag to bypass PMC rules.

Reference dates must never:

- set or amend assignment target dates, original/approved deadlines, project commitments or execution timing;
- create a PM schedule-approval task, schedule-required flag or date-change approval requirement;
- establish reporting due dates, reminders, escalation timers or overdue flags;
- affect risk/deadline sorting, automatic lateness penalties or calculated KPI scores;
- trigger schedule-change notifications or move work into awaiting_schedule.

`For KPI` means reference information available alongside the vendor/KPI record, not a newly invented scoring formula. Existing KPI calculations continue to use their established authoritative evidence. No new KPI score, deadline or dashboard is introduced.

For eligible non-PMC work, acknowledgement progresses to the ordinary acknowledged/not-started workflow without requiring a schedule derived from these fields. Existing daily reporting policies may use actual acknowledgement/activity and their established policy; they must not use reference dates. Ensure pause/resume, rework and reporting paths handle the absence of a formal schedule without dereferencing null or inventing dates.

## Data/API impacts

Add an explicitly named reference-date shape with nullable start/completion plus audit metadata to execution state/DTOs. Keep date storage in the existing local-date format. Align runtime validation, backend contracts, frontend/mobile consumers and event records. Preserve CAS, actor identity, order revision/source identity, transactionality and idempotency. Distinguish reference edits from deadline changes in audit/history and route inventory if any operation changes.

Prefer extending existing execution commands with server-scoped semantics over introducing a parallel workflow. Settle exact action/field names and query invalidation in the task plan after source tracing. Do not weaken schema/service requirements for PMC just because shared input validation becomes optional.

## Existing data and compatibility

Do not rewrite historical acknowledgements, approved schedules, immutable original deadlines or prior events. New/updated reference dates do not amend existing official schedules. Existing non-PMC acknowledgements awaiting schedule review must not remain blocked solely because optional reference dates were previously treated as proposals; define effective projection/transition compatibility without a bulk migration. Preserve historical proposals as history and do not silently relabel an approved deadline as reference data.

Keep old clients safe: any accepted non-PMC vendor date payload is interpreted as reference-only under the new semantics; PMC keeps explicit scheduling validation. Unknown/missing project classification must not accidentally enable the non-PMC behavior.

## Non-goals and invariants

No change to PMC scheduling/payments, formal project deadline amendment authority, original deadline history, finance approval, vendor onboarding, invitations, or scoring formulas. No production migration/backfill, live vendor acknowledgement or customer notification during implementation. Preserve unrelated dirty work.

## Risks and verification

Primary risk is leaving a hidden schedule dependency in reporting, reminders or KPI projection. Trace every read of schedule/proposedSchedule/reportingStartsOn and date fields; branch only where required for non-PMC behavior. Test asymmetric PMC/non-PMC projects and vendor identities.

Acceptance checks:

- Non-PMC acknowledgement succeeds with no dates, start only, finish only and both valid dates, even if the existing project execution window expired.
- Invalid date or reversed supplied pair returns a clear validation error without partial writes.
- Saved dates round-trip and edits preserve actor/version/order lineage. Duplicate retries create one event.
- Eligible progress updates work without a PM-confirmed reference schedule; independent blockers remain enforced.
- Changing reference dates does not change deadlines, flags, KPI calculations, sort order, reporting due dates, reminder jobs or approval tasks.
- Hold/resume/rework/completion flows remain safe when schedule is null.
- Existing official schedules/history remain unchanged; existing non-PMC awaiting-schedule work follows compatible reference-only behavior.
- PMC retains its original mandatory scheduling/review behavior and deadline checks.
- Frontend optional fields, checklist, submit label, empty/error/read-only states and mobile/keyboard behavior work; shared clients and tests remain aligned.

Focused unit/replica integration tests, rendered frontend interactions, affected typechecks/builds and git diff hygiene are required. No dependency expected. Rollback must preserve additive reference records; do not promote them into enforceable dates on downgrade.

## Open decisions

None for requested behavior. Scope assumes non-PMC as previously instructed. Date values are reference data only, including for KPI display; any future calculated KPI rule needs an explicit separate requirement.
