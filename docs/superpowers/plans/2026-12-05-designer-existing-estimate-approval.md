# Designer edits to existing estimates

Approved specification [Approval for Designer edits to existing estimate items](../specs/2026-12-05-designer-existing-estimate-approval-design.md).

## Task 1. Define the revision contract

**Owner** Primary agent. Settle the public API, permissions and shared types before parallel implementation.

- Trace the workflow v3 estimate editor, existing Sales revision request, canonical approved snapshot, pricing path, and Client publication and decision services.
- Define the proposed edit, preview, submission, task decision, and publication states. Bind each proposal to project, estimate, included line, immutable approval round and source versions. Distinguish old Sales requests from priced proposals.
- Define dedicated server capabilities for the assigned Designer, assigned Sales estimate owner, and authorized Super Admin. Document route operations, version conflicts, reviewer note validation, and task and publication deduplication.

Done when the backend and frontend can work against agreed response shapes and transitions, including the user-visible result of a stale source, return, or delivery failure.

## Task 2. Implement backend pricing, review and publication

**Owner** Backend implementer. Own the estimate routes, services, model changes, task persistence, authorization registry, OpenAPI, and backend tests.

- Load the approved line and price permitted changes through the existing estimator policy. Compare the absolute subtotal delta against 50 basis points of the approved pre-GST subtotal with integer-safe arithmetic. Validate the reason and reject unchanged proposals. Persist the reviewed values and create one task in the same transaction.
- Enforce one unresolved proposal and one authorized reviewer decision. Store the note and audit evidence. Return requests to the Designer with a reason. Fence the source, assignment, requested line, and exact proposal so concurrent or stale actions cannot approve new values under an earlier request. Keep the legacy request and add-item flows compatible while preventing bypass of the new gate for edits in scope.
- On approval, use the existing quotation publication lifecycle to create one Client review from the exact internally approved values. Any persisted working revision must remain distinct from the active approved baseline. Preserve commit-independent delivery, exact-round retry, immutable approval history and normal downstream activation on Client approval. Retain pending proposals and review evidence across recoverable failures.

Done when the rule is enforced from server entry points and improper roles, stale versions, duplicate requests, and payload tampering are rejected.

## Task 3. Implement the Designer and reviewer screens

**Owner** Frontend implementer. Own the Designer drawer, the scoped estimate editor, reviewer task UI, frontend API consumers, cache invalidation and frontend tests.

- Keep **Add new item** intact. In **Edit existing item**, load included approved lines and prefill the selected values. Show server-calculated original and proposed line and estimate amounts, percentage, required reason, assigned reviewer role, and request status.
- Use the existing task surfaces for assigned Sales and Super Admin. Show the proposal, reason, exact old and new values, and a required note for approval or return. Reuse the Client quotation review for the published revision.
- Handle empty, pending, stale, returned, retry and forbidden states and preserve accessible labels, focus and responsive layout. Refresh the related Designer, reviewer, estimate and Client views after transitions.

Done when each actor can perform their part through the normal entry point, including review and return through the reviewer’s task.

Tasks 2 and 3 can run in parallel after Task 1 settles the contract. The primary agent owns shared contract changes and end-to-end integration.

## Task 4. Verify the integrated workflow

**Owner** Primary agent, followed by independent integrity review and verification in Mode A.

- Run focused backend tests for increase and decrease just below, exactly at, and just above 0.50%, zero baseline, same-price edits, rejected no-ops, missing notes, unauthorized actors, and unequal projects. Use replica-set tests for transaction races, immutable baseline reconciliation, exact approved publication, duplicate retries, and successful Client approval.
- Run frontend coverage for selection and prefill, existing add-item behavior, amount and route presentation, errors, required notes, and pending, returned and approved states. Verify rendered desktop and narrow layouts, keyboard focus, and the Designer, reviewer and Client journeys with local fixtures.
- Run frontend and backend typecheck and build plus relevant tests and `git diff --check`. Record pre-existing failures separately with evidence. No deployment, backfill, or live Client delivery is part of verification.
