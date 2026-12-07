# Designer handover checklist styling implementation

[Approved specification](../specs/2026-12-06-designer-handover-checklist-styling-design.md)

1. Review `salesDesignHandoff.css` and `clientKickoffChecklist.css` for the bordered sections, tinted headers, grid, compact option rows, action row, and keyboard-accessible scroll region. Reuse their existing styles or promote a small shared style only where it removes duplication without changing the reference screens.
2. In `MaterialSignoffSection.tsx`, `MaterialQuestionFields.tsx`, and the relevant stylesheet, apply the reference treatment to the editable and submitted Designer checklist. Keep a single checklist visible on entry with Material details separate and collapsed. Keep options grouped, and give remarks and uploads full grid width. Keep current question rules and workflow controls.
3. Verify both editable and submitted states at desktop and mobile widths. Check scroll and keyboard focus, conditional options, attachments, draft and submit interactions, and the separate Material details controls. Run focused frontend suites, typecheck, production build, and `git diff --check`.

One frontend owner handles the coupled layout and styles. Rendered and code verification can proceed independently once those edits are integrated.
