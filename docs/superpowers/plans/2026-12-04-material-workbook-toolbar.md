# Material Configuration workbook toolbar plan

Implements the [approved specification](../specs/2026-12-04-material-workbook-toolbar-design.md).

1. Record the initial worktree state. In `ProcurementMaterialConfigurationPage.tsx`, move the workbook component above the Main Line material editor under the page heading. Retain the existing eligibility checks and pass through the current revision and unsaved-editor state.
2. In `MaterialWorkbookPanel.tsx` and `materialWorkbook.css`, show the three actions without an outer expander. Add an accessible information button beside Upload workbook that toggles the instructions panel and move operation guidance into it. Remove the import history panel and its frontend query. Keep filename feedback, validation, preview and Apply in the component.
3. Update the focused page and workbook tests for the toolbar order, instructions toggle, absence of history, and upload preview. Run the focused tests, check keyboard use and narrow layout in a browser, and run `git diff --check`.

The Main Line placement and workbook UI are independent source changes. In parallel mode they can be assigned separately, with integrated checks after both are ready.
