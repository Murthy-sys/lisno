# Material Configuration workbook toolbar

## Goal and current behavior

Put workbook actions at the top of the selected Main Line in **Procurement → Material Configuration**. The actions currently sit in an **Excel workbook** expansion panel below the material editor. Instructions and import history have separate expanders, and the operation guidance is always visible while the workbook panel is open.

## Requirements

- Show **Download template**, **Export saved items**, and **Upload workbook** directly below the Main Line heading and above the material editor. Keep the existing button styles. A Main Line must be selected because the workbook targets that line and its saved revision.
- Remove the surrounding **Excel workbook** expander. Place a keyboard-accessible information icon beside **Upload workbook** that expands or collapses **Workbook instructions**. Move the existing add, update and no-change guidance into that panel.
- Remove the **Workbook import history** expander and its page-level request. Preserve the stored audit records and history API.
- Show filename, progress, validation, preview and **Apply workbook changes** feedback when relevant. Preserve the existing permissions, Excel format and explicit Apply step.

## Acceptance

On an eligible Main Line, the three actions appear at the top without opening an expander. The icon opens instructions without opening the file picker. History is absent from the screen. Keyboard and narrow layouts remain usable, and selecting an Excel file still opens the preview. This is a frontend-only layout change with no open decisions.
