# Vendor proposal timing presentation task plan

Status: approved; Mode A implementation, independent review and final verification complete.

Source of truth: [approved corrected specification](../specs/2026-12-11-vendor-proposal-timing-details-design.md).

## Scope and ownership
Presentation-only change in the execution side panel. Hide Priority, priority due date and Project execution deadline from vendors; retain Project commitment and Latest permitted completion. Preserve internal timing details for Project Managers and all scheduling validation.

Primary owns baseline capture, integration and verification. One frontend implementation slice owns `frontend/src/features/execution/ExecutionScheduleFields.tsx`, `ExecutionDetailPanel.tsx` and focused execution tests. No backend, API contract, shared financial, dependency or database changes.

## 1. Capture baseline and confirm presentation paths
Owner: primary. Acceptance: all criteria. Depends on execution-mode selection.
- Capture dirty paths and per-target snapshots, including untracked ExecutionScheduleFields, preserving all prior work.
- Inspect both timing-summary render paths in ExecutionDetailPanel: active schedule form and fallback timing summary. The panel already has an explicit `vendor` boolean; use that established context.
- Inspect secondary Work details & schedule facts and validation/error rendering so the removed values or internal setup instructions do not reappear in the vendor side panel.
- Confirm manager and vendor fixtures and existing schedule validation tests before editing.

## 2. Implement audience-specific presentation
Owner: frontend slice. Depends on task 1. Acceptance: criteria 1–4.
- Pass explicit vendor/internal presentation context from ExecutionDetailPanel through ExecutionScheduleFields to ExecutionTimingSummary, including the standalone summary path.
- Vendor presentation omits Priority, priority deadline, Project execution deadline and derived project execution-days suffix. Retain available commitment/latest completion and timezone guidance without empty layout gaps.
- Keep internal-role presentation and diagnostics unchanged.
- Replace internal missing-timing setup diagnostics in vendor display with “Scheduling is pending Project Manager review.” Preserve other actionable date-validation feedback and backend error handling; do not suppress unrelated errors.
- Keep `scheduleBlocker`, `scheduleValidation`, allowed actions, date bounds, stale-version checks, checklist validation and command payloads unchanged. Presentation must not become enforcement.
- Preserve current font sizes, spacing and responsive structure; no new styling unless required to remove an empty gap.

## 3. Focused regression coverage
Owner: same frontend slice. Depends on task 2. Acceptance: criteria 1–5.
- Extend existing execution rendered tests, preferably `ExecutionWorkspace.test.tsx` and/or `ExecutionDetailPanel.vendor-project.test.tsx`; a narrowly scoped summary test is acceptable if needed.
- Vendor with complete timing: removed labels/values absent, commitment/latest completion retained, valid proposal payload unchanged.
- Vendor with incomplete timing: concise message visible, submission disabled and no internal setup text exposed.
- Cover acknowledgement, proposal and standalone-summary rendering, including secondary disclosure where applicable.
- Manager: existing priority/project deadline and detailed diagnostics remain visible.
- Verify bounded dates, checklist and stale proposal protection still operate.

## 4. Review and final verification
Owner: primary; in Mode A use independent read-only review/verification agents after the writer finishes. Depends on tasks 2–3.
- Review snapshot diff for presentation-only scope and unchanged mutation/validation logic.
- Run relevant execution suites:
  `cd frontend && npm test -- src/features/execution/ExecutionWorkspace.test.tsx src/features/execution/ExecutionDetailPanel.vendor-project.test.tsx`
  Include any newly added focused test file.
- Run `cd frontend && npm run typecheck` and `npm run build`.
- Render real components with synthetic vendor/manager fixtures at desktop and mobile widths. Check complete/missing timing, disclosures, accessible labels, disabled submission and no layout gaps/overflow. Do not submit live actions.
- Run `git diff --check` and `git status --short`; compare to captured baseline.
- No backend or full repository suite required unless implementation unexpectedly crosses the approved boundary. No lint script exists.

## Parallelism and execution mode
The component and caller changes form one coupled implementation slice; do not split overlapping writers. In Mode A a read-only regression audit may run independently of that writer, followed by integrated review and final verification. In Mode B the primary performs all work sequentially. No delegation before execution-mode selection.

## Handoff
Record changed files, exact checks/results, visual evidence, warnings and remaining limitations. No commits, deployment, dependencies, live records or historical deadline recovery are included. The change hides internal timing details but does not unlock proposals with missing timing baselines.

## Implementation evidence
Baseline: `/tmp/lisno-vendor-timing-hide-baseline` captures the four original targets and repository status. Shared component callers also include `site-manager/ManagerWorkMonitor.tsx`; its snapshot was captured before authorizing two internal-audience call-site updates. This preserves the approved manager presentation without changing scope or behavior.

Review required vendor wording to preserve unrelated issued-scope and expired-window blockers, mapping only internal timing-setup messages. Backend constraints, command inputs and validation remain unchanged.

## Final results
- Changed ExecutionScheduleFields and ExecutionDetailPanel for explicit audience presentation, two execution test files, and exactly two internal-audience call props in ManagerWorkMonitor. No CSS, backend, API, dependency or validation-rule changes.
- Independent integrity review passed after preserving unrelated source/expired-window diagnostics and explicitly retaining both manager caller presentations.
- `cd frontend && npm test -- src/features/execution/ExecutionWorkspace.test.tsx src/features/execution/ExecutionDetailPanel.vendor-project.test.tsx src/features/site-manager/ManagerWorkMonitor.test.tsx`: 67 tests across 3 suites passed.
- Frontend `npm run typecheck` and `npm run build`: passed. Build retains chunk-size warning above 500 kB.
- Browser QA: 122 assertions across 12 full-panel role/state/viewport scenarios and mixed-warning/keyboard checks passed. No console errors or overflow. Primary inspected settled desktop missing-timing and mobile complete-timing screenshots. Evidence: `/tmp/lisno-hide-timing-qa/`. Isolated services stopped.
- `git diff --check` passed. Repository status entries match the baseline; assigned snapshots confirm scoped edits, including only the two authorized manager props. Baseline does not provide content-wide snapshots of unrelated paths. Logs: `/tmp/lisno-hide-timing-final-{tests,typecheck,build,status}.log`. Generated artifacts: frontend/dist and TypeScript cache.
- Backend/full-repository suites were not run for this presentation-only change; no lint script exists. No migrations, live data changes, deployment, restart or commits performed.

Outcome: vendor panels omit internal priority/deadline details, retain practical scheduling guidance and concise setup messaging, and still enforce all existing submission restrictions. Internal manager visibility is preserved.
