# Compact material workbook upload

Date: 2026-12-08
Status: Approved; implemented

## Goal
After selecting a Material Configuration Excel workbook, show its filename and an Apply button without the extra review content.

## Current behavior and evidence
`frontend/src/features/procurement/MaterialWorkbookPanel.tsx` renders the selected filename, ready-to-review count, proposed material masters, workbook preview table, expandable field review, and Apply workbook changes button. The shared panel serves Main Line and catalogue imports. Upload already requests server validation and a preview token before Apply.

## Requirements and scope
- Keep the selected workbook filename and label the action **Apply**.
- Remove the ready-to-review count, New material masters list, preview table, and expandable workbook-field review.
- Keep validation running automatically in the background and retain the existing preview-token-based Apply request.
- Keep actionable validation errors, stale-data warnings, loading feedback, success/failure messages, and unsaved-editor safeguards visible when relevant.
- Preserve existing download, export, upload, and instructions controls. Adjust instructions only where they refer to removed review UI.
- Apply the same compact presentation to both uses of this shared panel.

## Non-goals and invariants
No changes to import mapping, master creation, permissions, persistence, transactions, database indexes, or backend validation. No unrelated styling changes. This UI task does not authorize the pending local database migration.

## Acceptance criteria
1. A valid uploaded workbook shows the filename and Apply action without review counts, master lists, tables, or field expanders.
2. Apply uses the existing validated command/token and displays its result.
3. Invalid, stale, pending, or unsaved-editor states cannot bypass existing Apply safeguards; their relevant messages remain visible.
4. Both Main Line and catalogue imports retain their current mapping and submission behavior.
5. Focused rendered component tests and frontend typecheck pass; diff hygiene is checked.

## Assumptions, risks, and impacts
The user requests removal of review presentation, not server validation. No API or data contract changes are needed. The principal regression risk is accidentally removing Apply prerequisites together with their presentation; focused tests must cover those safeguards. Preserve existing unrelated work in this already-modified component.

## Open decisions
None.
