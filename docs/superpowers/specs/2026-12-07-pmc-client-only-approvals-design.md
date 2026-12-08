# PMC Client-only award and payment approvals

## Goal
For PMC items, only the project Client approves the vendor award and payment milestones. PM, Designer, Procurement and Finance must not be required approval actors for this scope.

## Current behavior and evidence
- `frontend/src/features/procurement/ProcurementBasketComparison.tsx` renders PM/Design/Proc/Fin reviewer controls, assigned staff and “Submit for internal approval” using the general award route.
- `backend/src/services/procurement-basket-award.service.ts` computes and freezes internal required slots and milestone reviewers, and validates their coverage.
- `backend/src/services/project-purchase-order-basket-issue.service.ts` rechecks general amount-based approval slots and budget override on issuance.
- `backend/src/services/pmc-client-payments.service.ts` still requires an internal ProjectPaymentCertification for later milestones. The recently implemented direct-payment route changes payer but does not replace all internal approval gates.
- Existing PMC routing resolves stable lines against the approved estimate in `services/pmc-client-payments/source.ts`; use that evidence rather than mutable Configuration or labels.

## Requested scope and behavior
1. Classify PMC scope on the backend from approved source IDs. Return explicit approval routing to consumers.
2. Procurement continues bidding, selecting the vendor, completing induction and preparing the existing schedule. These are operational actions, not additional PMC approvals.
3. For a PMC award, show Client as the sole approver on the schedule and use “Send to Client for approval”. Remove internal reviewer choices and assignment warnings for this scope. Client reviews vendor, scope, quantity, rate, GST, total and payment schedule, and can approve or reject the exact proposal.
4. Client approval covers the frozen award/schedule revision. Changed vendor, commercial terms or schedule requires fresh Client approval; old approvals remain history. Client rejection prevents issuance until revised and approved.
5. For each subsequent PMC payment request, Client approval replaces internal PM/Designer/Procurement/Finance approval or certification. Provide an explicit Client approve/reject action on the current request, followed by payment evidence submission. Initial schedule approval alone must not mark later requests approved or paid.
6. Keep the existing milestone names, percentages and calculation rules. Client pays vendor directly and uploads evidence; vendor acknowledgement alone confirms paid. Required advance acknowledgement continues to gate execution.
7. Do not require an internal budget-override approval for PMC vendor amounts: present the exact vendor amount to Client. Do not alter the approved estimate or Lisno fees automatically.
8. Notify the correct Client of pending approvals using existing in-app infrastructure; Procurement can track decisions. Do not generate internal approval tasks for PMC scope.
9. Non-PMC approvals, certification and Finance payments remain unchanged. Mixed scope must not let Client approval bypass non-PMC approvals: route PMC allocations to Client and retain internal requirements only for non-PMC allocations. If existing award structure cannot separate these safely, require separate proposals rather than approving mixed scope wholesale.

## Invariants, data and API impacts
- Backend authorization restricts approval to the current project Client; staff cannot impersonate the Client through these operations. Enforce scope for read, decision and file endpoints.
- Persist route, proposal/request version or digest, actor, decision and timestamp. Decisions are immutable, auditable and idempotent. Fence competing updates and reject stale approvals.
- Extend existing award/payment contracts, validation, route-operation registry and OpenAPI as needed. Frontend renders backend routing, never infers authority from a chip.
- Keep integer-paise totals, approved quantities, GST, payment caps, receipt deduplication, source freshness and authenticated storage unchanged.
- Client approval must not imply vendor acknowledgement, payment or execution readiness.

## Compatibility and failure handling
Issued orders and historical approvals/receipts remain immutable. New proposals use Client-only routing; pending unissued proposals using the old internal route need a fresh revision submitted by Procurement, preserving old decisions. Already issued PMC orders can use Client-only approval for newly requested payments, without rewriting issued artifacts. Existing pending payment requests must obtain an explicit Client decision before receipt submission; no implicit approval or historical paid reset. Missing/ambiguous source or Client identity produces an actionable blocker. No live backfill or write migration is authorized. Rollback must not permit duplicate payments or treat Client approvals as internal approvals.

## Non-goals
No redesign beyond relevant approval controls and Client review. No change to bidding, vendor induction, design handover, execution milestones, non-PMC workflows, Configuration, estimate approval, fees or financial formulas. No real payments, outbound email, deployment or service restart.

## Assumptions and open decisions
“Only Client approval” applies to the award and its PMC payment milestones, including the screenshot’s internal reviewer controls. Procurement remains the operator that sends bids/payment requests, as previously requested. Existing design/induction prerequisites remain separate from these commercial approvals. No user decision is needed for the specification; implementation must verify mixed-scope separation before changing contracts.

## Risks
Accidental removal of non-PMC approvals; stale Client approvals surviving proposal edits; duplicate payment evidence; old internal certification blocking new Client-only payments; misleading status in Client, Vendor or Procurement screens. Tests must cover each boundary.

## Acceptance criteria
- A PMC award shows only Client approval and sends a scoped review task to the Client, with no internal reviewer requirements at preview, submit or issuance.
- Wrong-project Client and staff approval attempts are rejected; stale decisions cannot issue an order.
- Client rejection blocks award/payment progression. Revised proposals need new approval.
- Each PMC payment request can proceed through Client approval, Client receipt and vendor acknowledgement without internal certification; execution waits for acknowledged advance.
- Non-PMC and mixed non-PMC allocations retain their original approval and Finance behavior.
- Historical approvals, issued values, receipts and approved estimate/customer amounts are preserved.
- Focused transactional tests cover permissions, duplicate requests, stale versions, rejection/revision, mixed scope, financial amounts and legacy pending states. Frontend rendered checks cover reviewer visibility, Client actions, loading/error states, keyboard and compact mobile layout. Both typechecks/builds and diff hygiene pass.
