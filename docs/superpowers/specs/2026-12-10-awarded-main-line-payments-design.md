# Enable Lisno payments only for awarded Main Lines

Status: specification and separate task plan approved; Mode A implementation underway.

## Goal and interpretation
The user requests the Non-PMC Payments to Lisno section to enable only after work-order award, clarified as “show as per awarded mail line.” Interpret this as Main Line: show payable scope for awarded Main Lines, rather than enabling collection of the entire project estimate after the first award.

## Current evidence
- `ClientPaymentPanels.tsx` renders the Non-PMC disclosure with `SignoffPaymentHistory` and `lisnoCollection`.
- `SignoffPaymentPanel.tsx` displays project-level approved totals and renders the form when backend `canSubmit` permits it.
- `signoff-payments.service.ts` derives eligibility from current quotation/signoff source, agreement evidence, project status and remaining balance. It does not currently require awarded scope in either read or submit.
- `signoff-payment-breakdown.ts` uses immutable approved estimate amounts; replacing those with vendor purchase-order rates would incorrectly change customer pricing.
- Purchase-order revisions contain stable `estimateId`, `estimateReviewRoundId`, `sourceSectionId`, `sourceLineItemKey` and quantities. Tender BOQ provenance also carries `mainLineId`. Join on these identities, never display names.
- Awards distinguish draft, pending approvals, ready-to-issue and issued. Approved-but-unissued awards can still carry issuance blockers.
- Existing payment receipts are project-level records without Main Line allocation. Their historical amounts and verification decisions must remain intact.

## Proposed behavior
1. Before any qualifying award, keep this section visible with “Payments become available after a work order is awarded.” Do not offer receipt submission or present the full estimate as currently payable. Preserve visible historical receipts.
2. Qualifying award means a successfully issued, non-cancelled work order with traceable approved source scope. Drafts, rejected awards, pending approvals and ready-to-issue awards without an issued order do not unlock payment. No vendor acknowledgement requirement is added.
3. Show awarded Main Lines with approved customer amount eligible for payment and work-order reference. Unawarded scope remains excluded from the collection limit; adding another qualifying award expands eligible scope only for its source lines.
4. Keep an explicit distinction between the full approved project amount and the awarded-scope amount currently eligible for collection. Preserve the existing project receipt form/history; this change does not invent per-line allocations for historical receipts.
5. For partial awarded quantity, expose only the corresponding approved customer scope, capped at its approved quantity/amount. Deduplicate overlapping/split vendor orders by stable source identity and scope so the same customer work cannot unlock twice. Incompatible units, missing lineage or ambiguous scope must block the affected collection calculation rather than assume full eligibility.
6. Use approved customer pricing and its GST/PMC split, not vendor negotiated rates or current Configuration. This Lisno collection section includes eligible Non-PMC charges and eligible PMC fees only; direct vendor payables remain in their existing PMC workflow.
7. Reserve existing verified and pending project-level receipts against eligible collection conservatively: available for new receipts cannot exceed either overall project outstanding after pending receipts or awarded-scope eligible amount minus already verified/pending Lisno receipts. Never attribute an old receipt to a Main Line without evidence. If historic payments exceed eligible scope, show no amount available for further submission and preserve the history unchanged.
8. Keep original aggregate paise totals and rounding evidence immutable. Allocate any collection-level rounding deterministically in integer paise without exceeding the approved total; do not release untraceable addenda just because an unrelated Main Line is awarded. Specify the exact existing scope/rounding mapping in the task plan after tracing its source contracts.

## Backend, state and UX requirements
- One backend eligibility calculation must supply both the read DTO and submit validation. Return eligible Main Line rows, awarded-scope total, amount available for new receipts and a safe blocked reason; align frontend types/OpenAPI.
- Enforce the gate on new submission inside the existing transaction, rechecking current project/client authority, approved source, awarded scope, pending receipts and balances. Preserve exact accepted-request replay behavior and file cleanup/idempotency.
- Fence relevant concurrent changes so award cancellation/amendment or another receipt cannot race the check and allow excess collection. Preserve immutable issued revision lineage and current authorization rules.
- Receipt verification/rejection and authenticated receipt viewing remain available to their current authorized roles even when no new collection is eligible.
- On award/issuance changes refresh affected payment views; stale data cannot enable submission. Display loading/error/unavailable states explicitly, preserve keyboard access and responsive layout.
- Trace payment prerequisites in signoff/procurement to prevent a circular dependency where issuance needs a receipt that cannot be submitted before issuance. Do not silently relax another workflow gate; report any actual conflicting requirement before implementation.

## Non-goals and compatibility
No repricing, customer approved-total changes, vendor amount exposure, permission expansion, automatic receipt verification, backfill or production mutation. Existing receipt records/history remain readable. No per-Main-Line receipt-allocation schema is introduced by this specification; any such expansion requires a separate decision. Apply the new collection restriction consistently, including historical projects with insufficient award lineage: preserve history but show eligibility unavailable rather than guess.

## Risks and acceptance criteria
- No award: form unavailable and direct API submission rejected without retained new file/receipt/audit writes.
- Two unequal Main Lines: awarding only one unlocks only its eligible approved scope; awarding the second expands the limit correctly. An unrelated project's award or same-name Main Line never unlocks this project.
- Test partial quantities, split/duplicate orders, draft/pending/rejected/unissued/cancelled awards, amendment lineage, incompatible units and missing references.
- Reconcile mixed PMC/Non-PMC, GST and paise rounding with the full approved baseline. Keep direct vendor money excluded and test old pending/verified/rejected receipts without fabricated allocations.
- Test stale UI, award cancellation/concurrent receipt submission, exact replay, upload compensation and Finance review of existing receipts. Use replica-set tests for transactional Mongo changes.
- Verify client/staff UI at desktop/mobile, then focused frontend/backend tests, typecheck/build and repository hygiene. No live payments or real customer files in tests.

## Assumptions and approval boundary
The approved interpretation will be awarded Main Line scope with project-level receipt collection, using issued work orders as the authoritative award boundary. Detailed lineage, rounding and concurrency contracts must be evidence-backed in the separate task plan. If investigation reveals an incompatible business rule, update this spec rather than invent financial behavior. Create the task plan only after specification approval, then obtain execution mode before code changes.

## Implementation status
Implemented and verified against this specification. See the [task plan](../plans/2026-12-10-awarded-main-line-payments.md) for integrity-review resolution, exact verification commands, results and limitations.
