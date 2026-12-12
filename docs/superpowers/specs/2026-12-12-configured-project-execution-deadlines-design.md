# Configuration-derived project execution deadlines

Status: approved by the user; task plan approved and Mode A selected. User clarified that project execution must reuse the existing Designer calculation rules and that its maximum is the applicable Execution workdays row’s 30% column. This supersedes treating an automatically generated project end date as a reliable commitment.

## Goal

Remove arbitrary project deadlines. Derive project execution duration from the same saved-estimate selection/calculation rules used for Designer completion timing, using the Execution matrix in Configuration → Design & execution timelines (`/admin/configuration/estimation/workflow-timelines`). Derive a deadline only when the execution start and calculation inputs are established. Show source-backed timing consistently in PM details and the four-stage workflow.

## Evidence and current behavior

- `admin-project.service.ts` and `estimate-project-handoff.ts` write `plannedEndAt = creation/approval time + 90 calendar days`. This value is shown as Target handover independently of the configuration-derived execution deadline. These are confirmed arbitrary-date writers.
- Designer-created projects accept an explicitly entered planned end through `project.service.ts`; this is a different provenance and must not be blindly removed.
- `calculateWorkflowCostingDuration` in `domain/designer-custom-costing-duration.ts` already serves Designer and Execution calculations. `domain/execution-timing.ts` selects `phase: execution` and snapshots approved source identity, amounts, configuration version/bases, chosen band/column, duration, timezone and start.
- `workflow-timelines` defines the matrix expansion as `ceil(baseDays × (100 + 2 × column) / 100)`, with separate Design/Execution bases per project-value band.
- The established Designer selector uses total eligible value divided by included Custom value, selects the next configured column, and caps at 30 in the assignment/execution paths. It uses column 0 without Custom scope and a tentative column 5 for pending Custom costing with usable project value. Existing tests and the December 1 Designer-assignment specification explicitly document this quotient policy.
- Configuration helper text instead describes Custom value / total value. The user clarified to reuse the Designer calculation; do not replace it with that alternative percentage formula. Reconcile explanation text with the actual selected project-calculation rule without changing the matrix values.
- Execution snapshots are created during activation. An already-active branch in `project-workflow.service.ts` returns without creating a missing snapshot. Explicit historical recovery exists but requires original approval/configuration evidence and is currently reached through an issued-work setup action. Thus the original calculation still exists; no evidence establishes that the saved configuration was overwritten.
- `Project.plannedEndAt` is currently required in persistence/contracts, and schedule constraints consume it as a separate deadline. Simply deleting the +90 assignment would break consumers or leave false schedule bounds.
- No authenticated live configuration or the screenshot project's database/audit history has been inspected. Repository code proves the defects above, not the individual project's full history.

## Confirmed calculation and source-of-truth rules

1. Reuse the existing Designer selector and matrix function, with Execution bases. Cap the selected column at 30: the maximum execution duration is the **30% Execution workdays cell for the project’s own value band**, using the applicable saved configuration revision. With the current matrix function this is `ceil(executionBaseWorkdays × 1.60)`. Lower selections retain their corresponding durations; do not assign the maximum to every project, use the largest value from another band, or add further percentage adjustments beyond this cap. No second PM formula, fabricated amount, default 90-day date or browser-side authoritative calculation.
2. Use the existing approved execution source with stable estimate/version/review-round identity, before-GST money and existing PMC valuation. Do not substitute a draft or another project's estimate. Compare Design and Execution using identical source inputs and configuration version while keeping their separate base durations and start events.
3. Missing/unpriced/unsupported inputs must remain explicit. Preserve established tentative semantics; never present tentative output as a confirmed deadline. For projects not yet executable, show a clearly labeled duration estimate only when its approved source can be established. Without a valid start, show that a deadline is not yet scheduled.
4. Calculate absolute execution dates using the established execution timing calendar/timezone semantics. Do not silently change historical dates to the newer four-stage calendar. Surface differences between original obligations and stage plans.
5. Snapshot configuration/source/calculation identity at the established activation event. Configuration edits affect future calculations; they do not rewrite accepted Designer durations, active execution baselines, original priority deadlines, approvals or published artifacts.
6. The four-stage allocation consumes the proven execution duration, retaining its six-day minimum. An incompatible configured duration is a validation/review state, never silently increased or replaced with 90 days.

## Required changes and UX

- Stop both automatic +90-day writes. Support an explicitly absent project commitment in the Project model, repository implementations, contracts, serializers and affected consumers. Preserve manually supplied commitments as distinct facts.
- Introduce or reuse explicit timing/commitment provenance so consumers distinguish configured execution deadlines, verified manually entered commitments, legacy automatic placeholders and unverified historical dates. Existing +90-looking dates alone are not sufficient evidence to classify or erase a date.
- Use a single backend deadline projection for PM Target handover/project execution presentation and stage planning. Show the configured execution estimate/deadline clearly; show a genuine separately entered commitment with its own label. Do not display an unverified legacy placeholder as a confirmed handover date.
- Remove unproven placeholder dates from vendor scheduling bounds, lateness/risk calculations and Procurement defaults. Preserve valid original priority and execution limits. Update Client/Designer/Admin consumers only where necessary for nullable/provenance-safe project dates; avoid unrelated redesigns.
- At normal activation, record the authoritative snapshot transactionally with existing source/configuration fences. Audit every creation/recovery/revision and preserve CAS/idempotency.
- Give authorized PM users a project-level route to the existing evidence-based recovery, even if no issued work is available. Recovery must retain original approval, configuration and start provenance; current configuration cannot be substituted for lost historical evidence. Do not perform recovery in GET requests or automatically rewrite existing records.
- Display calculation provenance in a concise disclosure: source version, selected value band/column, saved Execution base, calculated workdays, configuration version, start/timezone and confirmed/tentative/review status. Configuration preview and project results must reconcile for the same inputs. Do not expose internal secrets or raw private source records.

## Compatibility, risks and non-goals

This is a cross-stack timing/data-lineage change. Nullable commitments affect memory/Mongo mapping, date formatting, finance risk, scheduling and Procurement defaults; test each affected boundary. Preserve all uncommitted four-stage and retained-deadline work.

No blanket reset of projects, no historic approvals or financial recalculation, no new authority for other roles, no changes to published proposal terms, no deployment or live migration. Existing explicit Designer commitments remain valid unless separately reviewed. Historical data correction requires a separate dry-run report with evidence, conflicts, idempotency and rollback, followed by authorization for the exact live target. Existing stored values remain available for audit even when excluded from operational deadline projections.

Missing historical evidence must produce an actionable review state. It is not acceptable to fabricate dates to eliminate that state. If original configuration cannot be proven, stop recovery rather than applying today's settings retrospectively.

## Acceptance criteria

1. Neither automatic project-creation path generates a fixed 90-day end date. New projects without sufficient deadline evidence show no invented date.
2. The same approved inputs select the same band/column for Designer and Execution; each uses its own saved base. Cover 0/pending/priced Custom, quotient boundaries/cap, value-band edges, PMC, missing values and unsupported totals. Explicitly assert that selections above 30 use the applicable row’s 30% Execution cell, selections below the cap retain their own column, and neither lower-value bands nor changed configuration revisions borrow another row/revision’s maximum.
3. Two unequal projects show their own source-backed durations and deadlines; Configuration comparison reconciles against the saved revision. Unsaved configuration edits do not affect project results.
4. Normal activation persists one reproducible timing snapshot atomically. Concurrent configuration/source changes and retries cannot mix revisions.
5. Project-level historical recovery works only with provable original evidence, is authorized/audited/idempotent, and does not change an existing valid baseline. Missing evidence produces no writes.
6. PM details/all four stages use the correct saved duration/deadline, before/after reload and project switching. Pre-execution duration, confirmed deadline, tentative output and missing evidence are distinguishable.
7. Legacy automatic/unverified dates cannot silently cap vendor schedules, drive overdue KPIs or become default dispatch dates. Verified manual commitments and immutable original deadlines remain enforced.
8. Reads are write-free; nullable legacy/new values do not crash list/detail/finance/Procurement views. Approved estimate amounts, published artifacts and historical Designer/execution snapshots remain unchanged.
9. Run focused unit, rendered and replica-set tests plus affected typechecks/builds, desktop/mobile and accessibility checks, and repository hygiene. Report prior broad-suite failures separately; no false full-suite-green claim.

## Approval boundary

User's formula choice is settled: reuse the existing Designer calculation, selecting Execution configuration values, capped at the applicable row’s 30% column. No other product decision is pending. Repository AGENTS.md requires specification approval, then a separate task plan and execution-mode choice. Only this specification is written at this gate; no code or project data has been changed.
