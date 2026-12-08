# PM project inspection redesign task plan

Source: [Approved corrected specification](../specs/2026-12-08-pm-inspection-notes-layout-design.md). Image 1 is the target; image 2 is the current UI. This plan supersedes the previous borderless-layout plan.

## 1. Establish the implementation boundary
Owner: primary engineer.
- Capture current dirty paths and inspect relevant existing diffs before assigning edits.
- Trace the embedded PM form, its reset callback, shared delay/evidence components, upload constraints and established tokens/icons.
- Preserve unrelated work and existing inspection state, validation and API payloads.

Deliverable: confirmed PM-only presentation boundary and actual upload help values. Acceptance criteria: 3, 4, 5, 7.

## 2. Implement the approved reference layout
Owner: one frontend implementer; exclusive ownership of the affected form presentation files during this task.
Affected areas: `InspectionsPanel.tsx`, `DelayFields.tsx`, `LifecycleShared.tsx`, `lifecycle.css`, and `PMScheduledInspection.tsx` only if integration requires it.
- Replace the transparent PM overrides with visible controls and compact bordered sections.
- Add Project Inspection header, data-derived context and actual-inspection-time band.
- Align inspected items and notes in two desktop columns, stacking on small screens.
- Present delay state as an accessible switch and its four existing fields in a responsive row. Preserve free-text values and existing validation.
- Add an opt-in PM upload presentation with browse/drop handled by the same upload mutation. Retain progress, errors, downloads, removal and pending guards; display only verified supported types/limits.
- Align Add corrective finding left and Cancel/Submit right. Use the existing local reset callback for Cancel and disable it during pending writes/uploads.
- Preserve all non-PM shared consumers and backend behavior. Add no dependencies.

Deliverable: integrated PM form matching the approved composition. Acceptance criteria: 1–7.

## 3. Verify interactions and visual presentation
Owner: primary engineer in Mode B; independent reviewer/verifier after the writer finishes in Mode A.
- Inspect the integrated diff for PM-only scope, unchanged payloads, stale/version guards and optional evidence behavior.
- Extend focused rendered coverage only where needed: delay switch/value retention, no-image submission, upload browse/drop and pending guards, local Cancel reset, accessible labels and unchanged shared consumers.
- Run `cd frontend && npm test -- src/features/project-manager/PMScheduledInspection.test.tsx src/features/procurement/lifecycle/LifecycleWorkspace.test.tsx`.
- Run `cd frontend && npm run typecheck && npm run build`.
- Compare desktop rendering against image 1, then check narrow width, expanded delay fields, focus visibility and horizontal overflow with available browser tooling. Use isolated test data; do not submit a live inspection.
- Run `git diff --check` and review final `git status --short`.
- Fix findings within scope and rerun affected checks. Report browser limitations explicitly if tooling is unavailable.

Deliverable: evidence against all seven acceptance criteria and concise handoff with affected files, exact check results and remaining limitations.

## Dependencies and parallel work
Tasks 1 → 2 → 3 are sequential; keep one parent task in progress. The form, shared component hooks and CSS are tightly coupled, so use one writer to avoid overlapping changes. In Mode A, read-only review and verification can run independently after all edits finish. In Mode B, perform implementation and verification inline. The primary engineer owns integration and final acceptance reconciliation.

## Constraints
No backend changes, dependencies, service restart, live data mutation, database migration, commit, push or deployment. Preserve prior dirty work. Temporary verification outputs must remain ignored and must not be committed.

## Visual correction — 9 December 2026
The user rejected the first rendered result as insufficiently faithful to image 1. Continue the already approved presentation scope: correct typography, icon scale, panel proportions, date band, upload treatment and footer emphasis. Recheck the rendered desktop and mobile form; prior test results do not establish visual fidelity. No workflow or API changes.

## Previous verification
Implemented and verified in approved Mode A. The PM form now uses the reference composition with visible controls, desktop items/notes columns, delay switch, optional browse/drop evidence and aligned actions. Shared readonly evidence regression found during review was corrected and covered by a test.

Final verification:
- Frontend focused PM and lifecycle tests: 28 passed.
- `npm run typecheck && npm run build`: passed. Vite retains its large-chunk warning.
- `git diff --check`: passed.
- Actual InspectionForm rendered with isolated fixture data at 1440 px and 390 px: no horizontal overflow; expanded mobile delay section and Cancel reset checked.
- Independent integrity review: no remaining confirmed blockers.

Browser verification used an isolated harness, not an authenticated live project submission. Temporary harness and repository browser logs were removed; isolated server/browser stopped. Screenshots remain under `/tmp/lisno-inspection-desktop.png` and `/tmp/lisno-inspection-mobile.png`; build outputs are ignored. Full suites, backend/OCR checks and live workflow submission were not run for this presentation change. No dependencies, migrations, deployment, real-stack restart or commits.

## Visual correction verification — 9 December 2026
Corrected PM workspace typography overrides, control sizing, inline inspection date band, calendar/layers icons, image section/upload icon and footer action emphasis. Existing workflow and supported upload types are preserved.

- Focused PM/lifecycle tests: 28 passed; final PM-only rerun: 13 passed.
- Frontend typecheck and build passed; final post-icon typecheck passed. Existing Vite large-chunk warning remains.
- Independent integrity review found no remaining confirmed issues.
- Actual component rendered with PM styles and Poppins at 1700px and 390px, selected-item context and delay fields visible, without horizontal overflow. Primary reviewed desktop; implementation agent reviewed mobile.
- Screenshots: `/tmp/inspection-correction-desktop.png`, `/tmp/inspection-correction-mobile.png`.
- Temporary harness and task browser logs removed; isolated browser and Vite server stopped.

Verification used isolated fixture data, not an authenticated live submission. No backend changes, dependency changes, real-stack restart, deployment or commits were performed for this correction. Reference composition is reproduced within current Lisno styling constraints; existing free-text behavior and supported attachment types remain authoritative.
