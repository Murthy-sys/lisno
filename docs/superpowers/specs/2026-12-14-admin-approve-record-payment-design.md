# Admin approval and payment recording for non-PMC requests

Date: 2026-12-14
Status: Implemented on 2026-12-14 in approved Mode A; verification results and limitations recorded in the task plan

## Goal

Let Super Admin review a Procurement milestone request, resolve Finance prerequisites in the same view, then approve and record the completed payment with method, transaction reference, amount and receipt. The assigned vendor acknowledges that transaction under its project and issued Main Line scope. Preserve PMC behavior.

## Current behavior and evidence

- `frontend/src/features/procurement/SuperAdminMilestonePaymentRequests.tsx` disables scheduled-request approval when `snapshotReviewed` is false or `selected.blockers` is nonempty. The enclosing fieldset also blocks stale versions, missing manage permission, loading or a mutation. A decision reason alone does not enable approval.
- `backend/src/services/procurement-milestone-payment-requests.service.ts` combines snapshot/source checks with canonical payment readiness. `procurement-payments/projection.ts` adds missing opening reconciliation, missing/stale Finance authorization, certification and correction blockers. The supplied screenshot does not establish which live blocker is present; this specification does not claim live database inspection.
- The Admin view renders `PaymentOrderDetail` only after approval. This hides the existing Finance setup/payment controls while missing setup can itself prevent approval, creating a navigation gap.
- `lifecycle/paymentForms.tsx` already records mode, reference, actual payment date, allocation and uploaded evidence, but only through a separate payment form after approval. It records external completed payments, not bank transfers.
- `procurement-payments/transactions.ts` enforces current authorization, integer-paise reconciliation, receipt ownership, duplicate references, request linkage and transactional financial updates.
- `vendor-payment-checks.service.ts` already exposes recorded Lisno transactions and scoped vendor acknowledgement, with reversal protection. Its projection currently includes project/order/milestones but no explicit Main Line scope.

## Recommended approach and alternatives

Use one Admin review workspace and an atomic **Approve and record payment** backend operation reusing canonical financial validators. Expose existing Finance readiness/setup actions before approval, with explicit confirmation and actual actor audit records. This satisfies the requested combined workflow while preserving financial authorization.

An alternative is two sequential frontend calls (approve then record). It is simpler but may leave an approval without a payment if recording fails. Prefer the atomic combined operation. Existing approved-but-unpaid requests still use Record payment without duplicating approval.

## Scope and requirements

1. Non-PMC Procurement milestone requests only, including existing submitted requests. Do not alter PMC or mixed-line order routing, vendor induction, bidding or client approval rules.
2. Show concise actionable blocker explanations next to the disabled action. Distinguish loading/review failure, changed source or bank details, missing Finance authorization/opening history, certification, balance and permission issues. Refresh must not silently discard entered payment fields.
3. Make permitted Finance setup available in the selected request view before approval. Super Admin uses its existing operation-specific Finance authority. Historical opening balances require explicit confirmation (including a deliberate zero), never an assumed zero. Authorization uses the existing advance or assessed-invoice rules; never fabricate invoice assessment, certification or withholding.
4. Once ready, provide payment mode, transaction number/reference, read-only requested amount, actual payment date/time, required receipt upload and decision reason. Prefill the current milestone amount and scope. Validate all fields and expose upload progress/error/retry.
5. For a fresh unpaid request whose requested amount equals authorized payable cash, record exactly the requested amount. Never silently change that amount or authorize excess cash to make the button work. Where deductions, retention, prior payments or reservations make the cash amount different, display requested gross and authorized remaining cash separately and explain why the exact-amount combined action is unavailable. Preserve the existing authorized settlement path for these cases and historical partial requests.
6. **Approve and record payment** validates current request revision, request/account versions, Finance authorization, frozen vendor snapshot, sufficient available balance, evidence and operation permissions, then commits one immutable approval and one linked payment transaction atomically. Failure commits neither financial record. Retry returns the same outcome without duplicates.
7. Already approved/unpaid requests show **Record payment** using their existing decision and cash ceiling. Already paid requests show history and acknowledgement status, not a duplicate payment action. Return/reject remain independent decisions and require no receipt.
8. Success displays **Paid, awaiting vendor acknowledgement** with method, reference, amount and receipt. This is a record of payment completed outside Lisno, not an integrated transfer instruction.
9. Vendor payment checks show project, issued Main Line scope, PO, milestone, amount, method/reference and receipt. The assigned vendor alone acknowledges receipt; acknowledgement updates Admin/Procurement status. Admin must not acknowledge on the vendor's behalf.
10. Main Line identity is derived from immutable issued order lines using stable IDs. If an order spans multiple lines, show all applicable issued lines without inventing an allocation or assigning the whole payment to an arbitrary single line. Acknowledgement remains transaction-based with milestone allocation.

## Data, API and permissions

- Add an Admin-scoped combined command and synchronized runtime schema, route-operation registry/OpenAPI and frontend types. Reuse existing transaction models, payment allocations and audit events; do not add a duplicate ledger or PO.
- Carry request/revision, project/order/vendor, authorization, account version, source digest, transaction ID and idempotency key across validation and commit. Reuse vendor dependency fencing for beneficiary changes.
- Upload evidence using existing authenticated storage and project/entity/purpose validation. Upload precedes the atomic command; failed commands keep safely retryable evidence or follow existing orphan cleanup. A failed receipt upload prevents payment recording.
- Derive additive Main Line scope in vendor DTOs from issued lineage. Do not join by display name or expose bank details in list responses, logs or audit metadata.
- Super Admin performs only its existing permitted Finance operations; Procurement prepares requests; assigned vendor acknowledges. Other projects/vendors and unauthorized roles cannot view/mutate the transaction or receipt.
- Invalidate request lists/detail, payment account/history, finance summaries and vendor checks after relevant mutations. Preserve actor-specific query keys.

## Invariants and compatibility

Integer paise, exact allocations, authorized cash ceilings, withholding/retention, opening balances, reservation accounting, immutable decisions, deduplication, reversal/replacement rules and actual actor identity remain authoritative. A receipt does not replace Finance authorization. No automatic PM/Designer or client approvals are added. Existing approved unpaid requests remain payable. No migration/backfill is expected; no live approvals/payments, deployment or external communication is authorized by this specification.

## Risks and failure handling

- Combined approval/payment can race with a separate approval or payment: use the existing Mongo replica-set transaction/CAS and idempotency machinery and test concurrent execution.
- Bank/source changes or net changes after review require refresh/review; never overwrite historical evidence.
- Missing Finance setup must be actionable, but setup is not silently completed by an approval click.
- File retries must not duplicate transactions or leak receipts. Reversal and acknowledgement concurrency preserves existing fencing.
- Requested gross can differ from actual authorized cash; make this explicit and preserve existing settlement controls rather than paying excess.

## Acceptance and verification

1. Each disabled action has a visible reason; the Admin can access authorized Finance setup before approval.
2. A ready exact-amount request can be approved and recorded once with all requested fields and receipt. Missing fields/evidence and tampered amounts are rejected in UI and backend.
3. Failed/stale/concurrent/replayed combined commands preserve one approval and one payment or neither; existing approved unpaid records do not gain a second approval.
4. Vendor sees the payment under the correct project and issued Main Line scope, acknowledges once, and Admin/Procurement see updated status. Test two unequal projects and unrelated vendor identities, including multi-line orders.
5. Missing authorization, changed bank details, deductions, retention, opening history and existing reservations cannot be bypassed. PMC regression behavior remains unchanged.
6. Focused replica-set finance/acknowledgement tests, rendered interaction/accessibility checks, desktop/mobile synthetic browser checks, affected typechecks/builds and repository hygiene checks run. Compare known registry failures with baseline; no live financial test mutations.

## Assumptions and open decisions

“Payment done by Admin” means recording a completed external payment, consistent with existing capabilities. The exact requested amount applies when it is fully payable; legitimate cash differences remain governed by existing Finance rules. No banking integration or removal of Finance authorization is requested. No other blocking product decision is identified.

## Approval boundary

Only this specification is created at this stage. After approval, create the separate task plan, then request execution mode under the repository workflow. No product source changes have been made for this request.
