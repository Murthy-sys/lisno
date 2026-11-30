# Client material selection table implementation plan

Follow the [approved specification](../specs/2026-11-30-client-material-selection-table-design.md).

1. **Simplify the Client action cell.** The frontend owner updates the Client branch of `MaterialSelectionDetail.tsx`. Remove Request changes, its reason form, and the local state used to open that form. Keep Approve tied to the chosen photo, image readiness and existing permissions. Show the recorded status for read-only or completed rows.
2. **Update the rendered tests.** A test owner can work in parallel in `ProjectMaterialSelectionsPanel.test.tsx`. Use a pending Client row whose API response permits both decisions. Verify that only Approve appears, the reason field is absent, previewing a photo leaves the choice unchanged, and approving sends the selected option for the correct row. Retain coverage for historical change requests and Designer actions.
3. **Verify the change.** After integrating both edits, run the focused panel tests, frontend typecheck, production build and diff check. Inspect the Client action cell at desktop and mobile widths.
