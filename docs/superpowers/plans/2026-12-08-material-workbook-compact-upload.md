# Compact material workbook upload task plan

Date: 2026-12-08
Status: Complete; implemented and verified in Mode A

Approved specification: [Compact material workbook upload](../specs/2026-12-08-material-workbook-compact-upload-design.md) (approved by user).

## Scope and ownership
Primary implementer owns `frontend/src/features/procurement/MaterialWorkbookPanel.tsx` and its adjacent component test file. No backend, parser, mapping, permissions, or database changes. Capture current dirty paths and target diffs before editing; preserve pre-existing changes.

## Dependency-ordered tasks
1. Inspect the shared panel's rendering, state, and existing tests. Identify presentation-only helpers that become unused. Confirm both catalogue and Main Line paths still use automatic server validation and token-based Apply. Covers acceptance criteria 2–4.
2. Remove review count, new-master list, preview table, and field-review expanders. Keep filename, rename action to **Apply**, and adjust only instruction/status wording referring to removed review UI. Preserve validation, loading, success/failure feedback, stale-state and unsaved-editor guards. Remove helpers/imports only if unused after this change. Covers criteria 1–4.
3. Update rendered component tests to assert the compact UI and absence of removed sections. Preserve assertions on submitted values, preview token, and explicit Apply; cover Main Line/catalogue paths and relevant blocking/error states. Covers criteria 1–4.
4. Run focused tests and frontend typecheck; inspect the integrated diff and run diff hygiene. Report exact results and any limitations. Covers criterion 5.

## Verification
- `cd frontend && npm test -- src/features/procurement/MaterialWorkbookPanel.test.tsx`
- `cd frontend && npm run typecheck`
- `git diff --check`
- Inspect `git status --short` and target diffs to confirm unrelated changes were preserved.

## Execution and parallelism
Keep one parent task active at a time. The component and its tests are tightly coupled, so implementation is sequential. In Mode A, an independent read-only review may run after implementation; no overlapping writers are needed. In Mode B, the primary agent performs implementation and review inline.

## Boundaries
Do not run the pending database index migration, restart services, commit, or deploy as part of this UI task. Server validation and import behavior remain unchanged.

## Implementation evidence
- Removed review-only rendering and unused helpers; preserved validation and Apply request construction.
- Focused rendered tests: 13 passed, including catalogue routing, Main Line technical payload preservation, validation errors, stale revisions, and unsaved-editor blocking.
- Independent read-only review: no blocking findings.
- `git diff --check`: passed. No database migration, restart, commit, or deployment performed.
- Browser visual QA and full frontend suite/build were not run for this bounded removal.
- `cd frontend && npm run typecheck`: passed.
