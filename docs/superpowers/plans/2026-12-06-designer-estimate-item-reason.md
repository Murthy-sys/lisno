# Move the estimate reason into the item editor

Approved specification [Reasons on Designer estimate items](../specs/2026-12-06-designer-estimate-item-reason-design.md).

1. **Drawer.** Update `DesignerEstimateChangeDrawer.tsx` and its local styles. Remove the reason field and its Continue validation from the opening chooser. Keep access checks and pass the original item identity and reason when resuming a saved draft. For an already submitted addition awaiting publication, retain its recorded reason for that handoff.
2. **Item workspace.** In `LeadEstimateWorkspace.tsx`, render the reason field within the selected line’s editor. Track reasons by the existing stable room and line identity. Restore saved reasons only for their matching item. Use the active reason for validation, the private draft payload, preview identity, and submission through the existing APIs. Ensure that reason-only changes participate in the drawer’s unsaved-change handling.
3. **Tests.** Update the Designer drawer and estimate workspace tests to cover continuing without a reason, item-specific reasons across switches, the same Main Line in different rooms, private resume, and exact reason propagation for new-item submission and existing-item preview and submission. Check that whitespace is rejected and the field is accessible by its label.
4. **Verification.** After integration, run the focused Designer and estimate workspace suites, frontend typecheck, and `git diff --check`. Check the rendered chooser and item reason interaction at desktop and narrow widths. Record any baseline errors separately.

The drawer and workspace production edits can run in parallel once the reason handoff is agreed. Separate test ownership avoids overlapping writes. The primary agent integrates and verifies both paths.
