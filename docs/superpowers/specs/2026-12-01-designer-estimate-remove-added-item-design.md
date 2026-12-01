# Remove an added item from the Designer estimate drawer

## Goal and current behavior

Give the Designer a **Remove** action for an item they added to the current quotation revision. The Add / edit estimate items drawer uses the same item rows as Estimation, but currently disables their selection controls and provides no removal action.

## Behavior

- Show Remove on eligible added rows in the drawer, including new items before Save draft and additions in a reopened draft. Keep the saved-items list and Estimation row layout.
- Remove only the selected occurrence. Recalculate the draft total using the existing estimate pricing logic. Keep the drawer open, return focus to a useful control, and make the removed item available to add again if it remains eligible in Configuration.
- Save the removal through the existing draft workflow. If the removed item was the saved resume target, clear it or move to a remaining eligible target. A failed save retains the working changes and displays the error. Removing the only addition must still allow saving the draft, and sending must continue to follow the existing quotation publication rules.
- Require a stable estimate line identity and authoritative evidence that the row was added in the current editable revision after the latest Client approval. If the origin cannot be proven for older rows, omit Remove. Keep approved lines, required recommendation dependencies, already-submitted rounds, PDFs, and approval history protected from this action.
- Keep the existing full-quotation Client review flow. This change is limited to the Designer draft drawer and the data needed to distinguish an addition from an approved line.

## Acceptance

Verify adding and removing before save, saving and reopening an addition, removing it and saving again, and re-adding it. Check that the right room instance is removed, the total updates, and approved or required items cannot be removed. Exercise removal of the last saved addition, stale and failed saves, and a closed revision. If identifying eligible saved additions requires a backend projection, scope it to the assigned Designer and current estimate, and use immutable approval lineage.
