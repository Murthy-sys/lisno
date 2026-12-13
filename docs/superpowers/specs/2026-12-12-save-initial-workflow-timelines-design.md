# Save initial workflow timeline configuration unchanged

Status: specification and task plan approved; Mode A selected. Follow-up to project-duration visibility correction.

## Goal and evidence

Allow the Super Admin to explicitly save the initial displayed Design/Execution timeline defaults without changing their values, so project duration can use an actual saved configuration.

The latest project screenshot reports “Save the Execution workdays configuration before calculating project duration.” This message is emitted only when the legacy duration reader finds no organization configuration record. Configuration's `readWorkflowTimelineConfiguration` intentionally returns `defaultWorkflowTimelines()` with version0 when no record exists. However, `WorkflowTimelinesPage.tsx` requires `dirty` both for its save button and submit handler, preventing users from saving those unchanged initial defaults. Repository and project reads use the same model/key. No direct database inspection has been performed; the screenshot identifies the branch reached, not historical deletion provenance.

## Scope and requirements

- When version is0, an authorized updater can explicitly save the currently displayed valid values unchanged via the existing expectedVersion0 API. Label the action clearly as initial save.
- Retain ordinary unchanged-save disabling once a saved revision exists. Preserve validation, pending state, read-only permissions, stale/version conflicts, and errors.
- After save, refresh affected PM project/workflow reads so unavailable duration can be recalculated from saved values. Preserve all existing snapshots and do not generate historical deadline dates.
- Keep current defaults, formula, row30 cap and backend authorization/CAS/audit behavior unchanged. Never autosave merely by viewing Configuration.

## UX/API/data impact

Frontend action enablement and query invalidation only. Existing save endpoint records an explicit configuration revision under the actual Super Admin actor when they submit. No schema or new endpoint. Saving is a user action, not a migration. The implementation itself will not save organization configuration or mutate live project data.

## Acceptance and verification

1. Version0 valid defaults can be saved unchanged by an updater; request carries the exact shown bases and expectedVersion0.
2. Saved unchanged configurations remain disabled; pending, invalid, conflict and read-only states remain protected.
3. Successful initial save refreshes relevant project duration reads; a backend calculation uses the newly saved revision without changing original timeline data.
4. Focused rendered configuration tests, affected query tests, frontend typecheck/build and whitespace checks pass. Inspect the initial-save interaction using synthetic transport; disclose live-data validation limits.

## Risks, constraints and non-goals

No fabricated project duration, default-value changes, silent persistence, historical recovery relaxation, deadline overwrite, migration, deployment or production write. Missing approved estimate inputs may still independently block calculation, with the existing explicit reason. No open product decision: this repairs the initial-save path required by the already approved saved-configuration policy.

## Approval boundary

Only this specification is created. Follow AGENTS.md task-plan and execution-choice gates before implementation.
