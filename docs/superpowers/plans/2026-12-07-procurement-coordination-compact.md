# Compact Procurement coordination task plan

Approved specification: [Specification](../specs/2026-12-07-procurement-coordination-compact-design.md)

## 1. Inspect and capture baseline
Owner: primary implementer.
- Capture dirty paths and the current target stylesheet before editing.
- Inspect coordination section markup, shared styles, and existing relevant tests.
- Confirm selectors can scope the change to Procurement without changing shared behavior.

## 2. Apply compact presentation
Owner: one frontend implementer, exclusively owning `frontend/src/features/procurement/procurementProjectPage.css` for this task.
Depends on task 1.
- Add consistent inner insets and compact section spacing.
- Align headings, descriptions, and actions with existing Lisno tokens.
- Reduce empty-state padding and align populated records and pagination.
- Wrap headings and controls on narrow screens while preserving focus visibility.
- Keep the two sections stacked and preserve all current content and behavior.
Acceptance criteria: specification 1, 2, 4, 5.

## 3. Verify integrated result
Owner: primary implementer or verification agent after the writer finishes.
Depends on task 2.
- Inspect rendered empty and populated panels at desktop and mobile widths.
- Check loading/error readability, disclosure keyboard operation, focus, and horizontal overflow.
- Run existing relevant Procurement/coordination tests for refresh, actions, and pagination where covered.
- Run frontend typecheck and `git diff --check`.
- Review the final diff for Procurement-only scope and preservation of unrelated edits.
- Report exact checks and any unavailable live-screen validation.
Acceptance criteria: specification 1–5.

## Parallel work and boundaries
This is a small, single-stylesheet change. Implementation is sequential. If Mode A is selected, an independent read-only review of shared style interactions may run alongside the writer; final rendered verification waits for the completed edits. No backend, API, data, dependency, or shared component behavior changes are assigned.
