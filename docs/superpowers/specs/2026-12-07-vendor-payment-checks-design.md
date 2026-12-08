# Vendor payment checks for PMC and non-PMC work

Status: specification and task plan approved; Mode A selected.

## Goal
Give the vendor one clear Payment checks section to review payments received and acknowledge receipt: Client pays for PMC work; Lisno pays for non-PMC work.

## Current behavior and evidence
- `frontend/src/features/vendor/VendorWorkPage.tsx` embeds `MyPmcPayments` in Assigned work.
- `PmcPaymentsPanel.tsx` already displays Client receipts, protected receipt previews and an Acknowledge payment received action. The PMC backend persists acknowledgement and enforces its existing advance execution gate.
- `ProcurementPaymentTransaction` records immutable non-PMC payments with vendor/project/order IDs, integer-paise amounts, milestone allocations, paid date, method, transaction reference and evidence IDs.
- The non-PMC payment contract/service supports Finance recording, reversals and corrections, but does not expose a vendor receipt-acknowledgement operation.

## Scope and user experience
1. Add a compact Payment checks section in the vendor workspace, reusing existing navigation/layout. Show PMC and non-PMC payments together with an explicit payer label: Client or Lisno.
2. Show project, order, milestone(s), amount actually paid, payment date, method, reference, transaction evidence when available, and acknowledgement status. Reuse existing receipt viewing/download controls.
3. A submitted Client receipt for PMC appears as Awaiting your acknowledgement. Preserve existing PMC acknowledgement semantics.
4. A recorded Lisno payment for non-PMC appears as Awaiting your acknowledgement. The vendor checks the details, confirms receipt and selects Acknowledge payment received. Display acknowledgement date after success; disable repeated action.
5. Include pending and acknowledged history, with compact pagination and clear loading, empty, error and refresh states. Only payments belonging to the signed-in vendor are visible.
6. A vendor who has not received a payment leaves it unacknowledged. A new rejection/dispute workflow is outside this request.

## Source of truth and state transitions
- Determine PMC/non-PMC and vendor ownership from the issued order's authoritative routing and stable IDs; never infer them from labels or frontend selection.
- PMC: existing Client receipt -> existing vendor acknowledgement. Reuse the current service and evidence records, with no duplicate payment ledger.
- Non-PMC: existing Finance payment transaction -> separate immutable vendor acknowledgement linked to that exact transaction, vendor, order and project, recording actual actor/time and audit event.
- Persist acknowledgements atomically with source/ownership validation and idempotent retries. A reversed or replaced transaction is not eligible for a new acknowledgement. Preserve earlier acknowledgement as history; never transfer it to a replacement payment.
- Do not require historical Finance payments to be re-recorded. Existing unreversed recorded payments can be acknowledged through the same screen.

## Invariants and non-goals
- Preserve payment schedules, Finance authorizations, Client approvals, amounts, withholding, GST, allocations and financial totals. Non-PMC vendor acknowledgement confirms receipt; it does not post a second payment or delay recognition of Finance's recorded disbursement.
- Preserve the existing PMC advance execution gate. Do not add a new non-PMC execution gate or new internal approval chain.
- Do not route PMC payments through Lisno Finance. Do not expose other vendors' payments, internal finance assessments, bank details or unrelated attachments.
- No new email campaign, reminder system, dispute flow, automatic payment, vendor bank collection or payment editing.

## API, permissions and compatibility
Extend the vendor-facing read model to include safe non-PMC transaction details and acknowledgement state, reusing the established PMC read/action path where appropriate. Add only the necessary non-PMC acknowledgement and protected evidence access operations; synchronize route-operation registry, frontend permission contract and OpenAPI. Backend ownership checks remain authoritative for lists, actions and files.

No live backfill or historical payment mutation. New acknowledgement records are additive. Old clients and existing PMC consumers remain compatible. On stale/reversed source or access changes, fail clearly and refresh rather than showing success. Use existing audited/idempotent transaction conventions.

## Risks and verification
Main risks are cross-vendor disclosure, confusing recorded versus acknowledged money, acknowledging a reversed payment, and duplicate acknowledgement on retry. Test two asymmetric vendors/projects, PMC and non-PMC routing, receipt access, duplicate/concurrent requests, reversal/replacement races, partial payments and unchanged financial totals. Run replica-set tests for transactional paths, frontend interaction/permission tests, typechecks/builds and desktop/mobile visual checks.

## Acceptance criteria
1. Vendor sees own Client-paid PMC and Lisno-paid non-PMC transactions in Payment checks with correct payer and source amounts.
2. Vendor can view authorized evidence and acknowledge each eligible payment; acknowledgement persists across refresh and cannot duplicate payment value.
3. Other vendors cannot list, view files or acknowledge those payments.
4. Reversed/replaced non-PMC transactions cannot be newly acknowledged; historical acknowledgements remain attributable to the original transaction.
5. Existing PMC acknowledgement/execution and Finance payment totals remain unchanged.
6. Pending, acknowledged, empty, loading and error states work in the compact vendor layout on desktop/mobile.

## Assumptions and open decisions
“Approve payment” means confirming that money was received, not approving a future payment request. Existing Finance recording is the trigger for non-PMC. No unresolved product decision is required for this scope.

Implementation approval does not authorize deployment, production mutation, live communications, migration, restart or commits.
