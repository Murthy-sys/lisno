# Project Manager detail execution estimate

## Goal and evidence

Show duration and an estimated finish under the Project Manager project header across all four stages without requiring a Super Admin save. The screenshot shows the missing configuration message. In project-execution-timing-read.ts, legacyDurationEstimate calls currentConfiguration(session, false), explicitly excluding the same version-zero defaults available to pre-start estimates. The earlier estimate contract also excludes start and finish. This change supersedes those two restrictions for the PM detail preview only.

## Scope and requirements

Restore Super Admin Configuration to its state immediately before the recent initial-save change. The current diff confirms that WorkflowTimelinesPage.tsx and its test added the initial-save action and PM query refresh. Reverse only that change and its test edits using the captured baseline at `/tmp/lisno-initial-timelines.diff`. Preserve earlier working-calendar, calculation explanation and unrelated edits. Verify the restored files against that baseline and run the Configuration tests. Do not undo any saved organization data.

All new behavior is limited to Project Manager detail and its authorized read projection. Leave Designer, portfolio and other screens unchanged. Preserve existing saved timelines, original deadlines, recovery, authorizations, planning gates, risk, Procurement and vendor limits. No writes, migration or configuration save.

Prefer valid recorded timing. For an open project without it, use immutable approved lines and the saved organization matrix, or the defined version-zero defaults only when no record exists. Label the source clearly. Keep the Designer selector, Execution base, tentative Custom state and applicable 30% row maximum. Show working days and calculation details. Never infer Custom costing from the header amount.

Show the verified actual start when available. Use the existing backend execution calendar and timezone calculation for an independently labelled estimated finish. Extend only the PM detail response with optional preview dates. Keep estimates separate from original timing, stored history and mutation authority. Without a valid start or calendar, show available duration and explain the missing finish. Missing or invalid inputs require specific reasons. Do not substitute defaults for read errors or malformed saved values.

## Risks and acceptance

Current previews may change when settings change. Distinguish them from original deadlines under review. Completed records retain historical behavior. No open formula decision remains.

Verify the screenshot scenario with no saved configuration, saved overrides, two unequal projects, missing start, tentative costing, invalid inputs, calendar boundaries, and unchanged recorded timing. Check that reads write nothing and no estimate affects scheduling. Test PM detail navigation, refresh, desktop/mobile and accessible disclosure. Run affected typechecks, builds and focused regressions. Report any limits on verifying the actual project.
