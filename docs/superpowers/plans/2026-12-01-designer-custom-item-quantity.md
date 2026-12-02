# Let Designers enter Custom item quantity

[Approved specification](../specs/2026-12-01-designer-custom-item-quantity-design.md)

1. Trace existing quantity, measurement and dependent-item rules. Agree on a backwards-compatible Save price payload and a workspace capability that tells the UI whether this quantity is editable.
2. Backend ownership covers the contract, server-side validation and transaction. Verify the original fingerprint and version before applying changes, recalculate pricing from the validated quantity, bind the approval to the updated fingerprint, and keep estimate totals and audit history consistent. Preserve existing safeguards and price-only callers.
3. Frontend ownership covers the quantity field alongside price, unit and measurement guidance, preservation of edits on errors, and the existing refresh behavior after saving. Frontend and backend may proceed in parallel once the contract is agreed.
4. Review and verify the integrated changes. Cover updated and unchanged quantities, precision, measurement restrictions, stale scope and retries. Run focused backend replica-set and frontend tests, both typechecks, a desktop and mobile rendered check, and `git diff --check`. No deployment or migration is in scope.
