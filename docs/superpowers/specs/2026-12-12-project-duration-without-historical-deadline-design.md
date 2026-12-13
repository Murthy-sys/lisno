# Show project duration independently of historical deadline recovery

Status: approved; task plan approved and Mode A selected. Follow-up to the approved configured-project-execution-deadlines implementation.

## Goal

Show the Configuration-derived estimated project execution duration even when an existing project's original deadline cannot be recovered. Preserve valid saved durations and deadlines. Never represent a current calculation as an original historical commitment.

## Evidence and root cause

The user's screenshot of project Lisno000013 shows a historical-review message and no working-day duration. `backend/src/services/project-execution-timing-read.ts` returns immediately for `actualStartAt` projects without an execution snapshot, before the approved-source/configuration calculation. `frontend/src/features/execution/ExecutionProjectDeadline.tsx` renders duration only for a dated baseline or an awaiting-start calculation. Consequently missing historical deadline evidence suppresses a potentially calculable duration too. The screenshot and code establish this control-flow defect; the project's individual database records have not been inspected, and no numeric duration can yet be asserted.

The previous specification permits current-configuration previews only before execution starts. This correction explicitly permits a separate nonbinding duration estimate for legacy active projects, without relaxing historical recovery requirements.

## Requirements and UX

1. A valid original snapshot remains the primary duration/deadline source and is never overwritten or recalculated by this feature.
2. When the original timeline is unavailable, independently calculate an estimated execution duration from the proven approved estimate's immutable line items and saved Workflow Timelines configuration. Reuse the Designer selection formula with Execution bases and the applicable value-band column-30 maximum.
3. Show **Estimated project duration: N working days** directly below the project header, alongside the original-deadline review state. Label it as a current configuration estimate, not the original approved timeline. Preserve tentative Custom-costing status.
4. Disclose estimate version, saved configuration revision, selected band/column, base, maximum and Design comparison. Do not infer a duration from the header total alone or invent missing Custom/PMC inputs.
5. Missing approved source, unsupported values or missing saved configuration yield a visible **Project duration unavailable** with a specific reason. Do not silently manufacture a numeric fallback.
6. No start date or absolute deadline is derived for this legacy estimate. It must not unlock stage planning, change vendor schedule bounds, drive overdue/KPI calculations, or become Procurement defaults.
7. Historical recovery remains separately authorized, reasoned, auditable and evidence-based. Its original snapshots, source/version checks and idempotency remain unchanged.
8. Existing pre-start previews and valid saved timelines retain their behavior. Completed projects without historical evidence do not acquire a new historical duration.

## Data/API and permissions

Add a distinct optional read-only duration-estimate projection to the project timing contract, with state, workdays, source/configuration identity and disclosure/reason. Keep original `executionDeadline` semantics unchanged. Propagate the additive projection through PM overview/workflow consumers so current estimates cannot be mistaken for saved scheduling authority. Reuse current project-read authorization; no new writes, permissions or persistence fields.

## Scope, non-goals and alternatives

Scope is PM project duration visibility and its backend projection, with focused contract/UI regressions. No data migration, historical backfill, changes to the formula, configuration values, financial totals, approvals or persisted schedules.

Recommended: independent nonbinding estimate plus historical-deadline review. Retaining the current all-or-nothing display does not meet the user's duration requirement. Applying today's configuration to an old start as a replacement deadline would invent historical data and is excluded.

## Assumptions, risks and failure handling

An approved immutable estimate and saved configuration may exist even when original start-time history does not. If either is missing, show the exact unavailable reason; an amount alone is insufficient. The main risk is consumers accidentally treating an estimate as a baseline; separate fields and regression tests enforce that boundary. Reads remain write-free. No live data repair is authorized. No unresolved formula choice exists.

## Acceptance criteria

- An active legacy project with proven approved inputs but unrecoverable history displays a calculated duration and maximum while its original deadline remains under review.
- A second unequal project uses its own approved inputs; no cross-project values or unsaved configuration leakage.
- Missing configuration/source and tentative costing render truthful states with no fabricated dates.
- Existing saved baselines remain byte-for-byte unchanged; completed historical records remain untouched.
- A displayed legacy estimate cannot enable stage planning or alter Procurement, vendor bounds, risk or KPI.
- Focused backend/read-projection tests, rendered PM tests, typechecks/builds, desktop/mobile inspection and `git diff --check` pass. Report any live-data validation limitations explicitly.

## Approval boundary

Only this specification is created in this stage. After approval, create the separate task plan, then obtain execution mode per AGENTS.md. No implementation or live-data mutation has been performed for this follow-up.
