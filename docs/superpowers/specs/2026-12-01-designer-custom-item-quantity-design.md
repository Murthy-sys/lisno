# Let Designers enter Custom item quantity

The costing panel lets the assigned Designer enter price. The estimate's saved quantity is currently used in the pricing calculation and is part of the approval fingerprint.

Add a quantity input beside the price, prefilled from the saved estimate and labeled with the item's unit. For editable Custom items, Save price saves the quantity and entered price together, recalculates the line and estimate totals using existing pricing and GST rules, and records the saved quantity in the approval history. Existing price-only callers retain the saved quantity.

Validate positive quantities using the current unit's precision and existing estimate limits. Where Configuration requires quantity to be derived from measurements, show the calculated quantity and explain that measurements must be updated in the estimate. Preserve any configured dependency rules. Keep current assignment, source fingerprint, version and retry protections. Validate against the current saved scope before saving, then bind the approval to the new saved quantity and pricing context. Keep entered values available if saving fails.

Verify changed and unchanged quantity, unit precision and invalid input, dimension-derived quantities, stale scope or assignment, and retry. Confirm the saved line, approval history, and estimate totals use the same quantity. No migration or deployment is in scope.
