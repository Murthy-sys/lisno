# PMC client-to-vendor payments

## Goal
For a PMC-enabled Main Line, Procurement sends the vendor payment request to the project client. The client pays the appointed vendor directly and uploads a transaction receipt. That vendor acknowledges receipt. These requests do not enter Lisno Finance's payment approval or disbursement queue.

## Current behavior and evidence
- `backend/src/services/procurement-payments.service.ts` assigns payment authorization/confirmation to Finance/Super Admin and recording to internal roles; it has no client submission or vendor acknowledgement action.
- `backend/src/services/procurement-payments/projection.ts` requires Finance authorization and opening reconciliation for current payment readiness. `transactions.ts` enforces that authorization before recording payment.
- `backend/src/services/procurement-payments/source.ts` resolves issued order revisions, awarded milestone amounts and certifications. Payment source identity is deliberately based on issued commercial records rather than mutable Configuration.
- `backend/src/domain/estimate-pmc-payment-split.ts` already separates vendor payable from Lisno payable. Preserve these approved amounts and accounting boundaries.
- `backend/src/services/signoff-payments.service.ts` provides authenticated client receipt upload patterns, but its receipt review belongs to Finance/Super Admin. It must not be reused as if a direct vendor receipt were money received by Lisno.
- Purchase order revisions and tender lines retain `sourceLineItemKey`, supporting source-line attribution rather than name matching.
- Worktree was clean when this specification was started. No implementation changes have been made.

## Requested workflow
The user clarified the sequence:
1. Procurement invites bids for the PMC Main Line.
2. Vendors submit bids through the existing bidding flow.
3. Complete the selected vendor's induction and acknowledgement.
4. Award the bid to that vendor using the existing commercial approval and order process. Induction must precede final award for this PMC flow.
5. Retain the existing payment structure, including advance and remaining milestone sections, configured amounts/percentages and due-date rules. Procurement sends the applicable PMC vendor payment request to the project client, not Lisno Finance.
6. The client pays the awarded vendor directly outside Lisno and uploads a transaction photo/receipt against the request, with payment amount, date and reference.
7. The awarded vendor views the receipt and acknowledges receiving payment.
8. Once the required advance is fully covered by vendor-acknowledged payments, the associated PMC work becomes eligible to move into execution, subject to existing non-payment release prerequisites.

Remaining payments continue at their existing milestones using the same client payment -> receipt upload -> vendor acknowledgement flow. Do not require all future remaining payments before execution starts. Receipt upload alone does not release work or count as vendor-confirmed payment. If the agreed schedule explicitly requires no advance, no artificial advance or receipt is introduced; missing/ambiguous payment setup is not treated as zero advance.

Client and Procurement see the request, awaiting-acknowledgement status, confirmed paid amount and remaining balance. Use the existing compact Lisno tables/forms and notification/task infrastructure. No new standalone task system or payment gateway.

## Source, amounts and routing
- Determine PMC from the approved source line associated with issued order scope, not the current Main Line Configuration or a frontend toggle.
- Carry stable project, approved estimate/source revision, source line, issued order/revision, milestone, request, receipt and vendor IDs throughout reads, writes and audit records.
- The request amount uses issued vendor obligations and their existing commercial approvals. It must not substitute the Lisno PMC fee or recalculate the approved customer estimate.
- Preserve the existing advance and remaining milestone definitions and applicable certification rules. An advance must not require completion of the work it funds. Later milestones retain their work/certification prerequisites. PMC routing replaces Finance payment authorization and adds the requested vendor-confirmed advance gate for execution.
- Mixed PMC/non-PMC scope must be separated by source-line allocation. Never route a whole mixed order to the client merely because one line is PMC. Block an ambiguous legacy allocation explicitly rather than guess.
- Keep integer paise. Pending submissions reserve their requested amount to prevent duplicate or excessive uploads; only vendor-acknowledged payments count as confirmed paid. Partial payments are allowed within remaining requested/issued amounts.
- Direct vendor payments do not become Lisno cash receipts, Lisno disbursements or Lisno revenue/expense ledger entries. Existing PMC fees payable to Lisno and non-PMC payments retain their current accounting and payment behavior.

## State and permissions
Request progression: requested -> receipt submitted / awaiting vendor acknowledgement -> acknowledged (or partially paid with a remaining balance).
PMC work progression: bidding -> vendor induction complete -> awarded -> awaiting client advance -> awaiting vendor acknowledgement -> eligible for execution. Enforce this ordering on backend mutations as well as UI actions. Work may be visible to the vendor before payment for receipt acknowledgement, but execution-start/progress actions remain blocked until the advance gate is satisfied.
- Procurement: create requests only for its assigned project and eligible issued scope; view tracking and receipts within existing project access.
- Client: read own project's requests and submit receipts; cannot acknowledge on behalf of the vendor or change the requested vendor/source/amount ceiling.
- Vendor: read and acknowledge only receipts tied to its own issued work; cannot access other vendor/client-project payment evidence.
- Finance: no PMC vendor payment approval/disbursement action or task; existing authorized reporting may show these separately as client-to-vendor payments without including them in Lisno cash totals.
- Super Admin: existing scoped visibility remains; this change does not grant impersonation of client payment or vendor acknowledgement.
Backend authorization is authoritative. Acknowledgement records actor, timestamp and receipt/version. Existing completed payment records remain immutable.

## Persistence/API and safety requirements
Extend established payment/read/task/upload infrastructure with an explicit client-to-vendor route and receipt acknowledgement contract. Keep Finance receipt records semantically separate. Exact endpoint/model names will be settled in the task plan after tracing all affected consumers.
- Transactional request/submission/acknowledgement with expected-version checks, idempotency and audit events.
- Recheck ownership, source revision, amount ceiling and recipient at mutation time. Prevent duplicate requests/submissions and concurrent overpayment.
- Authenticated upload/download, existing signature/type/size checks, opaque storage references and cleanup on failed persistence.
- In-app notification targets: client on request, appointed vendor on receipt submission, client and Procurement on acknowledgement. Deduplicate events and use existing delivery behavior; no new mandatory email channel.
- Updated request/receipt state refreshes Client, Vendor and Procurement views, payment and execution readiness, and relevant notifications. Acknowledgement must release eligible work idempotently; retries must not create duplicate execution assignments. Stale requests must clearly explain when issued scope changed.
- No automatic conversion, deletion or rerouting of historical Finance payments. Existing paid/authorized legacy records require explicit compatibility handling so they cannot be paid twice. No live data migration is authorized.
- Rollback preserves saved records and audit history; do not discard payment evidence when disabling a UI entry point.

## Scope and non-goals
Includes Procurement request routing, client receipt UI, vendor acknowledgement UI, induction-before-award ordering for PMC, vendor-acknowledged advance gating of PMC execution, role-scoped tasks, persistence/read contracts, payment status and financial exclusion/reconciliation. Reuse existing bid submission, comparison, award approvals and advance/remaining payment calculations. Does not change approved estimates, Lisno PMC fee calculations, non-PMC payments or tax policy. No gateway, bank transfer execution, new escalation workflow, live emails, deployment, seed or backfill.

## Assumptions and open decisions
“Payment request” is raised by Procurement after induction and award against appointed/issued vendor work, using the existing advance/remaining schedule. The advance is the pre-execution payment; remaining milestone payments occur when due, not all upfront. The request is in-app; the actual bank/UPI payment happens outside Lisno. This specification does not add a rejection/refund/dispute flow. No open user decision is required to implement the requested route; historical/mixed-source incompatibilities must be reported rather than silently reclassified.

## Risks and verification
Main risks are wrong payer routing, double payment, receipt leakage, stale commercial scope and accidental inclusion in Lisno finance totals. Verify with two unequal projects, different clients/vendors and mixed PMC/non-PMC lines.

Acceptance criteria:
1. A PMC vendor payment request reaches the owning client and does not generate a Finance payment action/task.
2. The client can upload the receipt against the exact request and vendor; unauthorized users cannot read or mutate it.
3. Only the appointed vendor can acknowledge; pending upload and confirmed payment remain distinct.
4. Client, Vendor and Procurement display consistent request, receipt, acknowledgement and remaining amounts.
5. Duplicate/concurrent submissions or acknowledgements cannot double count payments; stale scope cannot silently change payment attribution.
6. Lisno cash/payment totals exclude direct vendor payments; PMC fee and non-PMC payment behavior remains unchanged.
7. Existing historical records and approved amounts remain immutable, with explicit handling of ambiguous sources.
8. PMC final award requires completed vendor induction. Client receipt upload alone cannot start execution; full vendor-acknowledged required advance enables execution without requiring future milestone payments. Explicit zero-advance schedules retain valid execution behavior.
9. Existing advance/remaining sections and calculations are reused; each later PMC payment follows client receipt and vendor acknowledgement.
10. Focused role/finance/lineage tests, replica-set mutation tests, typechecks/builds and rendered desktop/mobile interaction checks pass. Cover upload failure cleanup, task deduplication, partial payments, asymmetric identities and list/detail reconciliation.
