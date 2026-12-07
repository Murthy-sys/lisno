# Designer handover checklist styling

## Goal and current behavior

Match the **Designer sign-off → Handover checklist** to the existing **Sales to Design handoff** and **Client Kick off checklist**. The Designer currently sees a single column of questions in an open fieldset. The reference screens use bordered sections, tinted headings, responsive question grids, aligned response options, and a separate action row.

## Scope

Use the existing checklist visual patterns and design tokens. Give the shared Designer questions a bordered section and a tinted heading. Use the kickoff-style responsive grid, keep wide controls such as remarks and uploads full width, and align radio and checkbox choices with the existing handoff forms. For long checklists, use the kickoff-style keyboard-accessible scroll region with the draft and submit actions below it. Apply the same treatment to the Designer's submitted answers.

Keep one visible Designer checklist for the handover, with Material details collapsed separately and quantity and unit accessible there. Use the same checklist answers, validations, permissions, and submission behavior. This change applies to the Designer workspace and needs no API or data changes.

## Acceptance criteria

- Designer questions use the same section treatment, option spacing, and action alignment as the reference checklists. They open as one checklist, and the material rows stay collapsed until opened.
- On desktop the questions use the shared grid. On narrow screens they stack without horizontal overflow. Verify keyboard access to long content and test conditional fields, attachments, saved answers, and submission.
