# Save estimate drafts for Designer costing

## Current behavior

The estimate workspace disables Save draft when required-item reconciliation reports an issue or when selected lines are unavailable in current Configuration. The reported screen shows both conditions. The Custom line is awaiting its Designer price, while the Designer request requires a saved draft. The Designer duration service already uses saved before-GST estimate values and marks duration tentative while Custom costing remains outstanding.

## Scope and recommendation

- Let authorized Sales users save valid in-progress estimate edits when required-item review or a retained unavailable line is the only blocker. Preserve selected line identities, quantities and source information and surface unresolved items clearly.
- Trace draft write validation before changing the UI. Keep backend validation for permissions, version conflicts and invalid input. If a saved Configuration source genuinely cannot support Designer costing, tell Sales what must be resolved before requesting it. Saving a draft must not bypass Configuration rules.
- Keep submission and publication blocked by unresolved required items, unavailable Configuration or unfinished Custom costing where applicable.
- Keep the approved Designer duration calculation and its tentative state. Use only persisted values from the correct estimate. Leave an unknown Custom amount pending until the Designer provides an approved cost.
- Keep pricing formulas, permissions, quotation history and unrelated workflows outside this fix. No production changes or migration are in scope.

## Acceptance

- In a Sales draft with a pending Custom line, valid edits persist even when required-item review is unresolved or an existing line is unavailable. Reload retains the draft and its unresolved state.
- The Designer request becomes available after saving when Configuration supports costing. An unavailable costing source has a clear explanation.
- Verify draft versus submit behavior, required-line preservation and version checks. Confirm the Designer timeline uses the saved project values and remains tentative until the Custom cost is available.
- The screenshot establishes the visible blockers. Tests must establish the backing API behavior and confirm that publishing remains protected.
