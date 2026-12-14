# Direct non-PMC purchase-request approval and payment

Date: 2026-12-14
Status: Implemented; verification evidence recorded in the task plan
Supersedes the separate non-PMC milestone-certification requirements in [Super Admin payment authority](2026-12-14-super-admin-payment-authority-design.md).

## Goal and corrected user requirement

Procurement submits a purchase request for an issued milestone. Super Admin OR the authorized Finance user opens it, approves and records payment, and the vendor acknowledges receipt under the project's Main Line. Do not require Procurement certification, Finance certification, Admin certification overrides or another reviewer round before payment. Previously completed bidding/award approvals remain valid.

The user explicitly rejected the duplicate certification controls. Their removal must be a backend workflow correction, not merely hiding buttons while payment remains blocked.

## Current evidence

- `PurchaseRequestReviewPanel.tsx` embeds `PurchaseRequestCertification`, exposing separate Procurement/Finance certification actions before Finance setup.
- `procurement-payments/source.ts` resolves certification/reviewer bindings for payable milestones, including non-PMC requests.
- `procurement-payments/projection.ts` requires certification and binds authorization allocations to certificate IDs/tokens. Missing reviewers and changed certificates can therefore block payments even after the purchase request arrives.
- `procurement-milestone-payment-requests.service.ts` restricts `canDecide`, decision and combined approval/payment to Super Admin. Finance can record an already-approved request but cannot currently perform the same approval/payment action.
- The combined payment service already provides transactional approval plus payment recording. Existing canonical services handle amounts, dates, opening history, authorization, receipts, audit and acknowledgement.

## Scope and user experience

Only explicitly classified non-PMC issued orders and their Procurement purchase requests. PMC and mixed-order workflows remain unchanged.

1. Keep the purchase-request list and existing detail side panel. Show the submitted vendor, bank details, Main Line, milestone percentage and requested amount.
2. Remove the Internal milestone reviews section and all Procurement/Finance certification prompts for this flow, including missing-reviewer messages and reconciliation actions.
3. Super Admin and authorized Finance staff can perform the same request actions: Approve and record payment, Approve only, Return for changes and Reject. Either role can finish the request; do not require sequential Admin and Finance approvals.
4. Make Approve and record payment the primary action. Keep payment amount at the requested milestone amount; capture payment mode, transaction number, actual payment date, receipt and reason. Reuse known values rather than asking users to re-enter milestone allocations or planned dates.
5. Approval is the explicit payment authorization in this flow. Do not make the user separately certify or press an additional authorization button to enable the primary action. Persist any necessary financial authorization through the canonical service as part of the approval transaction.
6. Show additional financial inputs inline only when genuinely missing: historical opening-payment confirmation or required invoice/withholding information. Explain a specific missing field next to the action. Never assume unknown opening payments are zero or manufacture invoice data. Existing valid setup is reused.
7. If prior payments, withholding, reservations or retention mean the exact requested cash is unavailable, show the actual discrepancy and existing correction/review path. Do not silently change the amount, ignore deductions, or pay twice.
8. After success, show payment recorded and awaiting vendor acknowledgement. Keep acknowledgement attached to the actual vendor, issued order, project and Main Line. No automatic vendor acknowledgement.
9. Already-approved unpaid requests offer Record payment without demanding approval again. Failed submissions preserve payment fields, receipt and retry identity. Read-only, stale and inaccessible records have clear states.

## Backend and authority requirements

- Define one explicit non-PMC request payment policy shared by source projection, authorization, approval and recording. Use immutable issued classification (`milestoneRequestEligibility` or equivalent), never project name, a sibling order, actor role alone or missing historical classification.
- For that policy, certification is not required. Do not synthesize certificates or mark unperformed reviews certified. Do not evaluate reviewer assignment availability as a payment prerequisite.
- Bind new payment authority to the current issued order/proposal, selected milestone, request revision, reviewed bank details and actual financial state, independently of reviewer/certificate generations.
- Preserve genuine award approvals and source-version checks. Removing payment certification does not bypass an unissued or unapproved order.
- Extend Finance request decisions/combined recording through explicit Finance operations and existing project assignment/access rules. Preserve active-user checks. Super Admin retains operation-specific workspace authority. Procurement, vendors, clients and unrelated staff cannot approve or record these payments.
- Synchronize backend permission registry, schemas/OpenAPI, DTO actions, Finance entry point, panel audience/API paths and cache invalidation. Do not route Finance through Admin-only endpoints or grant Finance global Admin access.
- Reuse canonical calculations in integer paise, financial authorization records, opening reconciliation, planned-date history, invoice/withholding validation, evidence ownership and ledger/payment logic. Approval plus any necessary authorization and payment must commit atomically. A failed step creates no partial approval or payment.
- Use version/CAS checks and idempotency across concurrent Admin/Finance attempts. One request/payment cannot be paid twice. Audit every real action under the actual actor.

## Existing records and compatibility

Preserve historical certification records and audit history, but do not require their completion or reconciliation for eligible non-PMC request payments. Retire the newly introduced certification actions for this request flow rather than retaining hidden prerequisite APIs.

Do not invalidate an existing legitimate financial authorization solely because certification ceases to be required. Compare commercial/financial lineage explicitly; retain bank/source checks and detect actual changes. Existing pending and approved-unpaid requests must be able to proceed without recreating the PO or backfilling fake approvals. Historical payments, reversals, reservations and vendor acknowledgements retain their original meaning.

No live migration or backfill is authorized. Compatibility must work on read and through explicit, audited payment actions. If implementation evidence requires data migration, document it separately before any execution. Code rollback must not reclassify an already-recorded payment as unpaid.

## Non-goals

No PMC changes, new Client approval, new reviewer workflow, changes to milestone percentages, arbitrary partial payments, automatic bank transfers, real payment execution, vendor communications, deployment, commits or unrelated test repairs.

## Acceptance criteria

1. A pending non-PMC request with no certification record and no dedicated reviewer assignments can be approved/paid by Super Admin or the authorized Finance user; certification is neither displayed nor enforced.
2. A request with unfinished/stale historical Procurement/Finance certifications follows the same direct payment path without changing that history.
3. Only one approval actor is needed. Finance cannot use Admin routes, access another project's request without existing authority, or override unrelated operations.
4. The primary payment form captures the requested amount, mode, transaction number, date and receipt. Any genuinely necessary financial information is collected in the same interaction, without duplicate certification/authorization stages.
5. Approval/payment is atomic and idempotent; concurrent Admin/Finance actions produce one payment and one accurate audit trail. Prior payments and withholding prevent overpayment.
6. Existing valid authorization, approved-unpaid requests, bank snapshots, original dates and vendor acknowledgement remain usable; actual source changes still require review.
7. PMC/mixed routing, approvals, payments and vendor acknowledgement remain unchanged.
8. Rendered tests cover both actors, absent certification controls, validation, enabled positive actions, negative actions, stale data, preserved drafts/receipts and keyboard/mobile behavior. Replica-set tests cover authorization, concurrency, monetary reconciliation and compatibility with two unequal projects/identities.
9. Run affected typechecks/builds, focused payment/permission/PMC tests, browser verification and diff hygiene. Report pre-existing failures separately; no real project payment is used to test.

## Risks, assumptions and approval boundary

The main risk is leaving a hidden certification or standalone authorization prerequisite after removing the controls, or invalidating existing financial records when source tokens change. Trace every payment readiness and settlement consumer before implementation. The user's requirement is clear; no additional product question is needed.

This is a material correction to the previous approved specification. Only this specification is written at this stage. The repository's required task-plan and execution-choice stages follow specification approval.
