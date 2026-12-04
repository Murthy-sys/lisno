# Material specification discoverability implementation plan

The [approved specification](../specs/2026-12-04-material-specification-discoverability-design.md) is the source of truth.

1. **Specification editor and saved details.** Capture the initial diff before editing. In `KnowledgeMaterialModePanel.tsx` and `KnowledgeMaterialSpecifications.tsx`, reuse the selected type’s specification query to show active fields and draft state before brand selection. Surface **Add specification** for a new definition and **Manage specifications** for a saved one. Make the add-field, save-draft and activation steps clear in the existing dialog. In `KnowledgeMaterialItemsTable.tsx`, show the pinned values and their version or an explicit empty state. Keep edition and activation permission checks. Covers acceptance criteria 1 and 2.
2. **Workbook guidance.** In `MaterialWorkbookPanel.tsx`, place concise `add` and `update` instructions near the download and upload controls. Label the preview column **Operation**, retain the three existing operation labels and preserve explicit Apply confirmation. Covers acceptance criterion 3.
3. **Integration and verification.** Run the focused editor, saved item and workbook tests. Exercise the visible states with keyboard interactions and narrow widths, and run typecheck and `git diff --check`. Confirm that saved versions, access, and upload behavior still match the approved spec. Covers acceptance criterion 4.

Tasks 1 and 2 can run independently. In parallel mode, assign each a writer who owns only its listed frontend files and focused tests. Run integration checks after both changes are present.
