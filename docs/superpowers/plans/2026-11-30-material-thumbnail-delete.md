# Designer material thumbnail deletion

Follow the [approved specification](../specs/2026-11-30-material-thumbnail-delete-design.md).

1. **Thumbnail controls.** The frontend implementation owner updates `MaterialSelectionDetail.tsx` and `material-selections.css`. Place a keyboard-accessible delete button at the top-right of each removable photo, separate from its preview button. Pass the thumbnail’s option ID to the existing remove handler. Apply existing permission and busy checks. Remove the text buttons and hide More actions when empty.
2. **Interaction coverage.** A test owner can work in parallel in `ProjectMaterialSelectionsPanel.test.tsx`. Exercise deletion from each slot, verify the other photo retains its ID, and upload a replacement into the vacancy. Check preview and delete independently, send eligibility before and after replacement, and the absence of delete controls in read-only views.
3. **Integrated verification.** After both edits, run the focused frontend tests, typecheck, build and diff check. Inspect the rendered thumbnail at desktop and mobile widths for placement, focus visibility and usable click targets.
