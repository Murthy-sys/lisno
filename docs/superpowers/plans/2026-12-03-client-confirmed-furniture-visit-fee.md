# Apply the furniture visit fee on Client confirmation

[Approved specification](../specs/2026-12-03-client-confirmed-furniture-visit-fee-design.md)

1. Trace the current furniture confirmation, estimate, approval snapshot and PDF paths. Define the persisted fee acceptance and its link to the approved estimate. Use one server-side calculation for the updated line, GST, rounding and total.
2. In the backend, apply the fee atomically on Client confirmation. Support fee-only confirmation for earlier assistance requests that lack a recorded fee, including requests with saved measurements. Enforce linked-Client access and retry deduplication. Preserve historical snapshots and keep unrelated working-copy edits out of the updated Client estimate.
3. In the frontend, show the fee confirmation action in Existing Furniture and refresh the affected estimate views after it succeeds. Use the server-provided Services line and total in the current estimate and quotation. Keep earlier quotations available in history.
4. Verify new and earlier requests, multiple rooms, duplicate and concurrent submissions, wrong-role access, pending unrelated changes, and historical document integrity. Reconcile the estimate and PDF totals. Run focused frontend tests, backend replica-set coverage, typechecks, builds and git diff --check. Verify in an isolated browser if available without starting the user's backend.

Backend and frontend can proceed in parallel after the contract is agreed. The primary agent owns contract alignment and final verification.
