# Inspection card styling task plan

Approved specification: [Inspection card styling](../specs/2026-12-08-inspection-card-styling-design.md).

Status: completed in approved Mode A. Frontend implementation, independent integrity review and integrated verification passed.

## 1. Confirm boundaries
Owner: primary implementer.
- Capture current dirty paths and relevant diffs before editing. Preserve the existing inspection workflow changes.
- Inspect the compact form, history target navigation and shared disclosure styles.
- Limit changes to the compact Procurement view; retain legacy planned visits and PM recorder presentation.

## 2. Update the inspection layout
Owner: frontend implementer; `frontend/src/features/procurement/lifecycle/InspectionsPanel.tsx` and scoped styles in `lifecycle.css`.
Dependency: task 1.
- Add the concise heading and supporting text.
- Align interval, preselected PM and API-derived next date/status on desktop; stack on mobile.
- Place Reason and Save/Cancel actions below. Cancel resets unsaved fields without writing or cancelling the schedule. Retain the 2,000-character limit.
- Present saved interval, owner, next inspection and latest completed visit in a compact summary row.
- Apply consistent headers and content spacing to recent changes, visit history and action history disclosures. Preserve attachments, pagination, targeted-record visibility and empty states.
- Reuse theme tokens and existing components/icons; keep all new styles scoped to this view.

Acceptance: specification criteria 1–4. No backend, dependency, permission or scheduling changes.

## 3. Verify interactions and appearance
Owner: frontend implementer, then independent reviewer/verifier when Mode A is selected.
Dependency: task 2.
- Extend focused existing inspection rendering tests for Cancel without mutation, disclosure keyboard interaction, history access and preserved save behavior.
- Run `cd frontend && npm test -- src/features/procurement/lifecycle/LifecycleWorkspace.test.tsx src/features/procurement/lifecycle/ProgressPanel.test.tsx src/features/project-manager/PMOperationsPanel.test.tsx --maxWorkers=1`.
- Run frontend `npm run typecheck` and `npm run build`.
- Inspect a fixture-rendered desktop and mobile view, including saved/empty/error or missing-PM states, focus, expanded history and overflow. Do not submit a real inspection.
- Run `git diff --check`; inspect final diff for shared-style leakage and preserve unrelated edits.
- Remove temporary browser fixtures and report results, limitations and any build warnings.

Acceptance: specification criterion 5 plus confirmed preservation of existing behavior.

## Execution ownership
The layout and its styles are tightly coupled, so one implementation owner handles both. There is no useful independent parallel writing slice. In Mode A, use a bounded frontend implementation agent, then an independent review and final verification after writes finish. In Mode B, perform these steps inline. Primary agent owns integration and these documents. Do not commit, deploy, restart services or change live records.

## Verification results
- Focused frontend command in task 3: 3 files, 56 tests passed.
- Frontend typecheck and production build passed. Existing large-chunk warning remains (main JS about 4.27 MB).
- Independent integrity review: no blocking findings.
- Isolated browser fixtures at 1280×900 and 390×844: no horizontal overflow; Cancel reset, Enter disclosure toggle, and targeted visit auto-open/focus passed. Screenshots inspected at `/tmp/inspection-desktop.png` and `/tmp/inspection-mobile.png`; temporary harness/server/browser/logs removed.
- `git diff --check` passed. No backend changes for this styling task.
- Full suites and live project mutations not run; no restart, deployment, migration or commit performed. Build outputs remain ignored in frontend/dist and TypeScript caches.
