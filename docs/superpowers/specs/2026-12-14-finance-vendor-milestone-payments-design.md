# Finance vendor payments from the issued milestone schedule

Date: 2026-12-14
Status: Approved by user on 2026-12-14
Classification: Substantial/high-risk Finance workflow and authorization integration.

## Goal

After required award approvals and work-order issuance, Finance or Super Admin can open the vendor's payment schedule from Finance and record payments according to the saved milestone percentages. Reuse existing payment services and history.

## Evidence and current behavior

- `frontend/src/features/finance/FinanceProjectPage.tsx` mounts `ProcurementPaymentControls`.
- `ProcurementPaymentControls.tsx` explicitly returns nothing unless the actor is Finance Head, hiding it from Super Admin even though Super Admin can open the Finance project page.
- `frontend/src/features/procurement/lifecycle/PaymentsPanel.tsx` already lists issued vendor orders and milestone gross, authorized net, paid and remaining amounts. Its table does not display the saved percentage.
- Existing payment forms support authorization, payment dates, records and evidence. Records require a transaction reference and evidence; amounts must reconcile with milestone allocations.
- `backend/src/services/procurement-payments/source.ts` derives payment scope from issued orders and the corresponding issued award. Approved but unissued awards are not payable.
- Existing services support Finance Head and Super Admin through audience-specific routes. Finance personal routes explicitly deny Super Admin; admin routes must be used with the actual admin identity rather than bypassing that policy.
- Existing authorization/certification, withholding, payment-source digest, retention, transaction history and reversal logic must remain authoritative.
- Prior read-only diagnosis found the reported award still Draft. This feature must not automatically approve, submit or issue that real award.

## Requirements and proposed experience

1. Keep the sequence: all required approvals, explicit work-order issue, then payment setup and recording. Approval alone does not bypass issuance or release conditions.
2. Expose Vendor payments in the Finance project page to permitted Finance Heads and Super Admins. Use the existing Finance audience for Finance Head and admin audience for Super Admin, with their existing route permissions and action sets.
3. Provide a clear navigation action from award approval details to the relevant project's vendor payments when issued and accessible. Before issue, explain that Procurement must issue the order; before all approvals, show the existing pending state.
4. Display vendor/order identity and each issued milestone's saved percentage, gross amount, authorized net, paid amount, remaining amount and readiness/blocker. Use stable order and milestone IDs. Select the relevant order via existing payment-order navigation state where available.
5. Carry saved basis points from the immutable issued schedule through the backend payment projection if not already present. Do not recompute schedule percentages from rounded amounts or use new defaults to replace saved values. Missing historical percentages must be explicit.
6. Reuse existing authorize/record actions. Eligible payment amounts are bounded by authorized remaining balances and milestone limits; preserve partial-payment support and do not demand the full gross amount when withholding or prior payments reduce the amount payable.
7. Preserve existing row reviewer/certification, invoice, design signoff, retention and release gates. Explain blockers rather than marking all milestones payable immediately after award approval.
8. Record external payments with the required date, transaction reference and proof; retain immutable history, audit actor identity, reversals and reconciliation. This task does not initiate a bank transfer or mark an order paid automatically.
9. Refresh payment detail/list, affected Finance balances and related order views after mutations. Preserve pending/error/empty/stale/permission states, keyboard access and responsive layout. Keep applicable mobile Finance/payment views aligned with the same backend source and role boundary.

## Example acceptance fixture

For gross ₹3,71,700 and saved shares 20%, 15%, 25%, 25%, 15%:

| Milestone | Share | Contract gross |
| --- | --- | --- |
| Advance | 20% | ₹74,340 |
| Mobilisation | 15% | ₹55,755 |
| Progress 50% | 25% | ₹92,925 |
| Progress 85% | 25% | ₹92,925 |
| Final | 15% | ₹55,755 |

These are schedule gross amounts, not unconditional bank-transfer amounts. The current authorized net and remaining balance govern recording.

## Scope, non-goals and assumptions

- Extend existing Finance payment workspace and navigation; do not create a second payment ledger or parallel payment workflow.
- The user's earlier requirement that Super Admin handles Finance applies here, within the already established admin payment operations. Do not change personal Finance routes to generic admin access.
- No automatic payment, banking integration, live payment/data mutation, backfill or migration is authorized.
- Do not change contract percentages, amounts, tax rules, deduction policy, required reviewers, approval authority, retention separation or issued artifacts.
- Preserve existing customer payment flows and unrelated onboarding/reviewer worktree changes.
- Recording an external payment is the established application behavior. Real money movement remains outside this task.

## Data, API and permissions

- Keep immutable issued order/proposal identity and integer paise/basis points. Add only a source-backed percentage field to payment DTOs if necessary; synchronize backend, web and mobile types and tests.
- Finance Head uses existing permitted Finance endpoints; Super Admin uses existing admin endpoints. Other roles retain their current view/action restrictions.
- If a desired action is not currently authorized for admin, report the concrete operation before expanding scope; do not silently add a broad override.
- Server validates balances, evidence, current version/source digest, idempotency and concurrent requests. UI suggestions are not authorization.
- No stored schedule rewrite. Historical missing data stays visible as unavailable/setup required.

## Risks and failure handling

- Paying an unissued award: retain server issuance/source requirements and test direct endpoint bypass attempts.
- Overpayment/double recording: preserve transactional balance checks, idempotency, source/version validation and exact integer amounts.
- Incorrect amount from stale or rounded percentages: source percentages and amounts from the same immutable issued revision; test uneven amounts and a second unequal project.
- Super Admin invoking personal Finance routes: explicitly test audience routing and deny unrelated access without exposing another project's payment details.
- Partial payment/evidence failure: preserve existing compensating cleanup, retries and immutable history; no fabricated successful payment status.
- Rollback is code rollback; no migration expected and existing payment history remains intact.

## Acceptance criteria

1. Finance Head and permitted Super Admin can see Vendor payments on the Finance project screen using their correct endpoint audiences.
2. An approved but unissued award shows the issue prerequisite; an issued order opens its saved payment schedule. A draft/pending award cannot be paid.
3. The example five percentages/amounts display exactly. A non-default saved schedule and uneven rounding case also remain correct; missing historical percentages are not invented.
4. Eligible payment records follow authorized remaining milestone amounts; partial payment reduces the correct row balance. Over-limit, duplicate/concurrent and stale-source attempts are safely rejected or replayed without double recording.
5. Missing reviewer/certification/invoice/evidence/retention requirements remain enforced. Super Admin does not gain unrelated permissions or bypass distinct-actor requirements.
6. Actual actor identity, payment evidence, immutable history and Finance reconciliation are verified with two unequal projects; no cross-project leakage.
7. Relevant backend transaction/route tests, web/mobile rendered tests, applicable builds/typechecks and responsive browser checks pass or report exact baseline limitations. Existing unrelated edits are preserved.

## Approval boundary

The user approved this specification and the separate task plan, then selected Mode A. Local implementation and verification results are recorded in the plan. Live payment recording, money transfer, deployment and production mutation remain outside scope.
