# Material workbook upload button plan

Implements the [approved specification](../specs/2026-12-04-material-workbook-upload-button-design.md).

1. Record the initial dirty paths and workbook panel diff. In `MaterialWorkbookPanel.tsx` and `materialWorkbook.css`, add a keyboard-accessible **Upload workbook** button using the shared Button component. Connect it to the existing file input and retain filename feedback, the operation description and the pending state.
2. Update the focused workbook panel test to verify activation of the file picker and the existing preview on file selection. Run workbook tests, a narrow-width browser check and `git diff --check`.

The change and its focused test form one slice. Verify them together after implementation.
