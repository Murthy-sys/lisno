# Keep estimating available when a Main Line changes between Material and Work

## Current behavior

The estimator's shared Configuration resolver rejects a revision solely because its category is Material. On the local Test 02 PMC estimate, the included POP false ceiling item points to an active Main Line with a valid unit and a newer Material draft. Costing sees the saved estimate line but receives no Configuration source, which disables the Designer's price input.

The Main Line workspace currently uses Material and Work radio buttons that immediately save the selected revision category. The Material editor also sends the category on save.

## Proposed behavior

Replace the Configuration type radios with **Work** and **Material** tabs on the same Main Line. Work opens the existing Work sections. Material opens the existing Material editor. Tab selection changes the view without making a save request. Keep the unsaved-change guard and keyboard navigation. Saving Material details updates only those details and preserves the saved Work settings on the same Main Line. Keep shared Material data synchronized with Procurement. In estimation and Designer costing, evaluate the current saved revision using the applicable unit, scope, pricing and workflow rules. A category change alone must not hide or invalidate an otherwise eligible estimate item. Preserve the main line's identity and use current saved Configuration. Do not fall back to stale revisions or create prices for genuinely incomplete entries.

Preserve existing Work and Material editors, authorization, version checks, pricing rules and publication safeguards. Check the consumers of the shared resolver before editing so the change does not expose material-only entries lacking usable estimating configuration or alter unrelated workflows. No Configuration data rewrite or deployment is in scope.

## Acceptance

- Switching tabs sends no write request. Material and Work settings remain available on the same Main Line after saving and reloading.
- Changing an otherwise eligible saved Main Line from Work to Material does not remove it from the estimate or disable Custom price entry.
- The Designer can save the Custom price and update the estimate through the existing workflow.
- Truly missing or invalid Configuration still blocks the affected action. A Material entry with no usable estimate pricing does not acquire a fallback price.
- Verify the Work-to-Material transition, Designer save, and applicable catalogue and submission checks with focused regressions.
