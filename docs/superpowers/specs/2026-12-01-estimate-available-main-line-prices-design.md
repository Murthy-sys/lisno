# Show available Main Line prices in incomplete Sales estimates

## Current behavior

The Sales estimate workspace uses shared GST allocation for included lines. When a selected Custom item awaits costing or another item has no usable configured rate, the allocation is unavailable and priced rows also display Pending.

## Required behavior

- Show the existing rate and calculated line total for each Main Line with valid pricing and quantity, even when another selected item is pending. Apply this to required recommendation items too.
- Keep Pending on the individual row whose amount cannot be calculated. Keep its existing reason or costing action visible.
- Use the existing per-line GST calculation while a draft is incomplete, preserving the current PMC and non-PMC pricing bases. Once all lines reconcile, use the existing full-estimate allocation. Keep recorded quotation values authoritative in saved, published, and approval views where those values are already used.
- Keep the overall estimate marked Incomplete while required pricing is missing. Preserve publication validation. Do not substitute a Standard price for an unapproved Custom item or infer a price for an unpriced tier.

## Acceptance

In a Sales draft with a pending Custom ceiling, priced False Ceiling Lights at ₹283.20 including GST × 200 show ₹56,640. Unpriced Premium painting remains Pending, and the estimate remains Incomplete. Verify the complete-estimate path still reconciles with saved totals, including PMC and rounding. This is a Sales estimate display change with no pricing formula or approval workflow change.
