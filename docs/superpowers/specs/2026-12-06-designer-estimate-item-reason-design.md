# Reasons on Designer estimate items

## Current behavior and goal

The **Add / edit estimate items** drawer asks for a reason before the Designer can select an item. The workspace then uses that drawer-level reason for the active line’s private draft, preview, or submission. Move the reason into the selected item’s editor so it describes that specific addition or edit.

## Requirements

- The opening screen shows **Add new item**, **Edit existing item**, and **Continue**. Continue opens the item picker without requiring a reason. Existing access and loading checks still apply.
- After a Designer selects a line, show a reason field inside that item’s editor. Require a nonblank reason for that line before saving its private draft, previewing an existing-item change, or submitting the item for pricing or approval.
- Keep each reason tied to the item and room it describes. If the Designer switches items, show the reason for the new selection or an empty field. Restore the same reason when the Designer reopens an item or resumes its private draft. Use the item’s current reason in the matching submission and invalidate any preview when that reason changes.

## Scope and compatibility

Use the existing single-item submission and private draft contracts. The API already carries a line reference and reason together. Keep the existing approval thresholds, reviewer notes, and Client approval steps. Batch submissions are outside scope. Existing private drafts already store the reason with their item, so no migration is required.

The main risk is carrying a previous selection’s reason into a different item with a similar name. Use the saved line ID where available and the existing room and item identity for unsaved additions.

## Acceptance criteria

- Both modes allow the Designer to reach the item picker with zero reason text. The reason appears only inside the selected item’s editor.
- Switching between two items, including the same Main Line in different rooms, displays each item’s own reason.
- Saving and resuming a private draft restores the matching item reason. Submitting an addition or previewing and submitting an edit uses the reason for that selected line.
- An empty or whitespace-only reason prevents the relevant item action. Keyboard users can reach the field and identify the item it applies to.

No open decisions.
