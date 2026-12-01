# Save Designer prices directly to the estimate

[Approved specification](../specs/2026-12-01-designer-save-custom-price-design.md)

1. Trace the existing cost draft and approval commands, their guards, the estimate update transaction and client cache refresh. Define a single save-price command that takes the entered costs and retains current version, fingerprint and idempotency checks. Preserve compatibility with existing command callers.
2. Backend ownership covers the command contract, validation and transaction. Reuse existing approval calculations and history. Verify invalid input, stale Configuration, unauthorized Designer, repeated command, and In-house costs with focused API and replica-set coverage.
3. Frontend ownership covers the Designer popup, request list and price entry workspace. Remove duration and the full Main Line table. Replace the two-step price action with Save price. Preserve entered values on failure and refresh affected estimate and costing views after success. Once the contract is agreed, frontend and backend work can run independently.
4. Review the integrated diff and run focused frontend and backend tests, typechecks, builds and a rendered check for the one-step save and error state. Confirm stored line and estimate totals and the approval record. No deployment or migration is in scope.
