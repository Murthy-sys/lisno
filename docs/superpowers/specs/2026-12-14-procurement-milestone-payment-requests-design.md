# Procurement-led milestone payment requests

Date: 2026-12-14
Status: Approved; implementation authorized in Mode A
Classification: High-risk cross-role approval, financial persistence and payment lineage.

## Goal and confirmed decision

The user selected **B: a separate approval request for each milestone payment**.

This enhancement applies **only to non-PMC projects**. The existing PMC workflow is already developed and must remain unchanged, including its initiation, approvals, payment options, routing and vendor acknowledgement behavior.

Required non-PMC flow: bidding/award approvals → Procurement raises a milestone request against the vendor purchase order → Super Admin reviews it in Purchase orders → Finance or authorized Super Admin records payment → vendor acknowledges receipt.

Keep one underlying issued purchase order/contract and its saved percentage schedule. Each milestone creates a payment approval request, not another contractual purchase order that duplicates commitments.

## Current behavior and evidence

- Basket awards have their own internal approval and issuance service. `project-purchase-order.service.ts` rejects tender-managed orders in the individual purchase-order decision path (`PURCHASE_ORDER_TENDER_MANAGED`). Simply inserting these awards into the existing PO queue would fail or bypass the established workflow.
- `SuperAdminPurchaseOrdersPage.tsx` currently handles purchase-order decisions, not Procurement-origin milestone payment requests.
- Existing procurement payment services already derive immutable issued milestones, authorize amounts and record external payments with evidence, balance checks, source/version guards and reversals.
- The recently completed Finance workspace exposes issued milestone percentages and payment controls to Finance Head/Super Admin. It is reusable, but direct payment recording alone does not implement the newly requested Procurement initiation and Super Admin gate.
- Existing `VendorPaymentRequest` records are vendor-origin and have their own recipient/decision rules and order-line attribution. `vendor-payment-requests/settlement.ts` reserves their unpaid amounts and requires linked settlement. Do not disguise a Procurement request as a vendor-origin request or bypass existing reservations.
- `vendor-payment-checks.service.ts` and `VendorPaymentChecks.tsx` already support vendor acknowledgement of canonical recorded payment transactions, including pending/acknowledged/reversed states and evidence.
- Current Finance payment projection does not expose vendor receipt acknowledgement as a milestone-request lifecycle. That linkage/status presentation must be added without another payment ledger.
- Prior task edits remain in the worktree and must be preserved. This specification supersedes the direct-recording entry flow for the new Procurement-led request process, while retaining the implemented schedule display and payment infrastructure.

## Requirements

### Non-PMC eligibility boundary

- Derive eligibility from the authoritative backend project classification, never a client-supplied flag or a guessed default. Missing or ambiguous classification must not enter the new workflow.
- New Procurement milestone requests, their Purchase orders queue and their Finance settlement gate apply only to non-PMC projects. Reject attempts to create these requests for PMC projects.
- Do not change PMC business rules, screens, approval requirements, payment routing, reservations or acknowledgement behavior. Shared infrastructure changes must preserve existing PMC behavior and be covered by regression checks.

### Procurement initiation

1. After the required bidding/award approvals, Procurement can prepare a request for a saved payment milestone using the vendor, project, order, issued revision, milestone ID, percentage, contract amount and planned due date from their authoritative sources.
2. Existing work-order issuance/release conditions remain mandatory before the request can become payable. If the order is approved but unissued, show the issuance prerequisite rather than fabricating payment scope.
3. Present milestone gross, withholding/authorized net when available, payments already recorded, existing reservations and the remaining requestable amount separately. Never treat gross as unconditional vendor cash payable.
4. Default a request to the remaining eligible milestone obligation. Request approval represents a ceiling within the frozen milestone scope; Finance payment still requires current valid net authorization. Missing financial setup is explicit and cannot produce a guessed payable amount.
5. Record requested plan/date, Procurement reason and actual requester identity. Date changes preserve original deadlines and existing reason/audit requirements.
6. Allow at most one active Procurement request for a given order revision and milestone. Duplicate clicks/retries must return the same request or a safe conflict. Existing vendor-origin requests and their reservations must be reconciled, not counted twice or silently ignored.

### Super Admin Purchase orders review

7. Add a clearly labeled **Milestone payment requests** queue/section within Purchase orders. Keep original PO approval and milestone payment approval distinct.
8. Show project, vendor, original PO number, milestone percentage/gross, requested ceiling, available authorized net, prior paid amount, planned date, evidence/readiness and requester details needed for the decision.
9. Super Admin can approve, reject with a reason, or return for changes with a reason. Editing a submitted request creates a new reviewable revision; old decisions remain immutable. Changed source/schedule cannot inherit an obsolete approval.
10. Only the approved current request is actionable for Finance. Rejected/returned/withdrawn/stale requests cannot be paid. One milestone approval never authorizes another milestone or increases the original order commitment.

### Finance payment and vendor acknowledgement

11. Approved requests expose payment options in the Purchase orders request detail to permitted Finance/Super Admin, and are accessible from Finance's existing payment workspace. Use audience-specific authorized routes with the actual actor identity.
12. Record payment through the canonical procurement payment transaction service, linked to the approved Procurement request and exact order revision/milestone. Require payment date, method/reference and proof. Support partial payments within the approved outstanding ceiling and current authorized net.
13. Enforce the request gate on the backend for affected new internal milestone payments; hiding a button is insufficient. Procurement raises requests, while Finance/authorized Super Admin records their settlement. Existing personal Finance/admin endpoint boundaries remain intact.
14. An approval and payment recording may be performed by the same authorized Super Admin where existing policy permits; they remain separate actions with actual actor audit. Do not relax existing whole-award or retention distinct-actor requirements.
15. Recorded payments appear in the vendor's existing payment checks. Only the authenticated matching vendor can acknowledge receipt. No staff impersonation or automatic acknowledgement.
16. Show distinct states: draft, pending approval, changes requested, rejected, approved/awaiting payment, partially paid, paid/awaiting vendor acknowledgement, and acknowledged. Keep approval, settlement and receipt states separately derivable rather than one field hiding partial/reversal history.
17. Vendor acknowledgement confirms receipt; it does not create another payment, alter paid cash totals, or automatically authorize the next milestone. Display partial acknowledgements accurately when a request is settled in multiple transactions.
18. Reversals and replacement payments preserve the original request linkage and immutable acknowledgement history. Reversed payments are not treated as current paid/acknowledged settlement; replacement receipts need their own acknowledgement.

## Data and state design

- Introduce an explicit Procurement-origin request aggregate or an explicitly origin-typed extension with independent authorization. Preserve vendor-origin semantics. Choose the smallest contract-safe reuse after implementation planning; no role or origin impersonation.
- Carry stable project/vendor/order/order-revision/milestone/request/request-revision IDs across create, queue, detail, approval, recording, evidence, acknowledgement and audit.
- Store immutable request snapshots/decisions with integer paise and saved basis points. Keep gross approval ceilings, authorized net, withholding, effective recorded cash and acknowledgement separate.
- Tie canonical payment transactions to the approved request. Derive partial paid/remaining and receipt status from effective transactions and existing vendor acknowledgements. Do not create a parallel ledger or duplicate expense entries.
- Reuse shared order/version fences for reservation, approval freshness and settlement. Coordinate Procurement-request and vendor-request reservations under the same fence; no race may spend the same remaining obligation twice.
- Apply existing API permission registry, runtime validation and OpenAPI inventory to new operations. Synchronize web/shared contracts and any actual native consumers.

## Role matrix

| Action | Procurement | Super Admin | Finance Head | Matching vendor |
| --- | --- | --- | --- | --- |
| Prepare/submit Procurement request | Yes, within existing project scope | No automatic new impersonation authority | No | No |
| Approve/reject/return request | No | Yes | No | No |
| Record approved request payment | No through this new request flow | Yes, existing admin payment authority | Yes, Finance project scope | No |
| Acknowledge receipt | No | No | No | Yes, own effective payment |

All active Super Admins share their existing workspace authority. Operations use actual actor IDs; inactive actors and unrelated projects/vendors are denied without disclosure.

## Compatibility, scope and non-goals

- Implementation clarification confirmed by the user: existing already-approved non-PMC vendor-origin requests remain payable through their established flow. Use an explicit server-owned activation boundary so new requests or later approvals cannot acquire this exception. Preserve their original Finance-only settlement permissions and immutable approval lineage. New non-PMC requests use the Procurement-led flow.

- Existing issued contracts, approvals, payments and acknowledgements remain immutable. Do not manufacture retrospective Procurement approvals or require vendors to re-acknowledge unchanged receipts.
- Introduce an explicit server-owned rollout/source boundary for the new request gate. Newly raised requests and newly entering this workflow cannot bypass it via a legacy direct-record endpoint. Historic read, acknowledgement and reversal/replacement recovery remain supported with their original lineage.
- Planning must identify how current unpaid/part-paid issued orders enter the new flow without losing legitimate prior paid balances or enabling new ungated payments. Any migration proposal needs separate dry-run/rollback evidence and authorization; no live migration is authorized by this spec.
- The entire existing PMC workflow is out of scope and remains unchanged, not only its Client-to-vendor routing. Do not add the new Procurement request or Super Admin milestone approval gate to PMC, reroute its payments, migrate its records or alter its screens. Existing vendor-origin requests retain their established semantics.
- Reuse the milestone schedule and existing Finance UI. No new bank-transfer integration, automatic cash movement, duplicate PO commitment or automatic issuance.
- Scope is the web Procurement → Purchase orders → Finance → vendor flow. Audit existing native consumers for compatibility; do not silently build a new native payments workspace where none exists.
- No real request submission, approval, payment, customer email or production mutation is authorized during development/testing. Use synthetic data.

## Risks and safeguards

- Duplicate PO commitments: link milestone requests to the original order; no new contract/commitment for a payment tranche.
- Gross/net confusion: explicit labels and separate source-backed limits, with withholding and paid amounts reconciled in integer paise.
- Double reservation/payment: transactional shared order fence, unique active request constraints, idempotency and concurrent tests across both request origins.
- Approval bypass: direct API tests for pending/rejected/old-revision requests and unlinked recording within gated scope.
- Stale schedule/date: immutable source snapshots, version/digest checks, reasoned revisions and preserved original deadlines.
- False receipt confirmation: vendor-scoped acknowledgement of effective transactions only, separate from payment recording and reversals.
- Compatibility: preserve old history; define and test explicit rollout behavior before changing direct-record eligibility. Do not seed or backfill to conceal missing lineage.

## Acceptance criteria

1. For a non-PMC project, Procurement can raise a request for the saved 20% advance of the ₹3,71,700 contract, displaying ₹74,340 gross and its actual authorized net/remaining obligation without recreating the PO or commitment.
2. That request appears in Super Admin Purchase orders under milestone payment requests, with correct vendor/order/milestone/date/source and independent approve/reject/return actions.
3. A pending/rejected/returned/stale/unissued request cannot be paid via UI or direct API. Approval unlocks only its exact current milestone/request scope.
4. Finance and permitted Super Admin can record full or partial settlement with evidence/reference. Effective payments cannot exceed approved outstanding or authorized remaining amounts, including concurrent and cross-origin reservations.
5. The vendor sees each recorded payment and acknowledges it through the existing vendor payment checks. Procurement/Admin/Finance see paid-versus-acknowledged status without duplicated cash totals.
6. One active request per milestone, repeated submit/approve/record/acknowledge, stale versions, concurrent actors, reversals and replacement receipts behave deterministically with immutable history.
7. The entire existing PMC workflow remains unchanged. PMC projects cannot enter the new request flow through UI or direct API, do not appear in its approval queue and do not acquire its settlement gate. Regression checks cover existing PMC initiation, approvals, payments and acknowledgement. Existing payments/acknowledgements, pending vendor-origin requests, retention checks and contract amounts are preserved. Non-PMC rollout gate/legacy recovery boundaries are explicit and covered by tests.
8. Two unequal projects and distinct Procurement/Admin/Finance/vendor identities verify correct amounts and no cross-project/vendor leakage, audit identity and reconciliation.
9. Focused replica-set, route/permission, web rendered/browser and applicable compatibility/type/build checks pass or disclose baseline limitations. No real financial or external mutations occur.

## Approval boundary

Only this specification is created. The repository workflow requires approval of this specification, followed by a separate task-plan approval and execution-mode selection. No product code changes for this revised workflow are made at this stage.
