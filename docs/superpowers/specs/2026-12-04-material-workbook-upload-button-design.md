# material workbook upload button

## Goal and current behavior

Make the upload control in **Procurement → Material Configuration → Excel workbook** look and behave like the workbook buttons next to it. The visible native input currently renders “Choose file” and “No file chosen” as plain text. Download Template and Export Saved Items already use the shared Button component.

## Requirements

- Keep the workbook actions in the existing Excel workbook panel. Present **Upload workbook** as a real button beside **Download template** and **Export saved items**. Use the existing button styling and allow the actions to wrap at narrow widths.
- Clicking the upload button or activating it with the keyboard opens the Excel file picker. Keep the existing selected filename and upload status feedback. Keep the visible operation guidance associated with the upload control for screen readers.
- The selected file still opens the existing preview, with a separate Apply action. Keep the current file format, permission checks, and disabled states during workbook activity.

## Scope and acceptance

This is a local frontend presentation change. Use the existing Button and file input. Verify that users can identify and activate the upload button, that selecting a workbook opens the preview, and that the buttons remain visible and usable on a narrow screen. The screenshot provides the placement and styling reference. There are no open decisions.
