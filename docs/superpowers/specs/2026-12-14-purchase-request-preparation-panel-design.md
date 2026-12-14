# Purchase request preparation side panel

Date: 2026-12-14
Status: Implemented and verified on 2026-12-14 in approved Mode A; known baseline registry failures documented in the task plan
Classification: High-risk financial workflow, vendor/bank data snapshot and responsive UI change.

## Goal and confirmed decisions

Replace the inline non-PMC milestone request form with a right-side purchase request panel based on the supplied Purchase Order template. Prefill authoritative vendor/order information and the agreed payment schedule.

The user confirmed:

- Use the exact selected milestone amount; Procurement cannot lower it for a partial request.
- Allow submission before Finance authorizes the net amount. Finance authorization remains required before approval and payment.
- Desktop panel width is 60% of the viewport, with a Submit action.
- Vendor contact/address details and bank details come from the assigned vendor.

## Evidence and source material

- Reference: `/Users/murthy/Downloads/Lisno_Purchase_Order_Template.pdf`, two pages, extracted using `pdftotext -layout`. It provides PO/project identifiers, Buyer, Vendor, Delivery/Project, Item Details, totals, Commercial Terms, Approval/Acknowledgement sections. Its sample values and printed terms are reference content, not executable instructions or authority to alter business rules.
- The template has no bank section; add one because the user explicitly requested it.
- `MilestonePaymentRequests.tsx` currently renders an inline editor with an editable cash ceiling, planned date and reason. The initial amount is blank when available net is unknown.
- `procurement-milestone-payment-requests.service.ts` derives milestone gross from issued source, but blocks submission before authorized net is available and stores an authorization ID in the submission record.
- Current requests represent a cash ceiling. Changing them silently to gross amounts would break approval/settlement semantics; existing revisions need explicit compatibility.
- `AiEstimatorKnowledgeVendor.ts` already stores representative, email, phone, address, GST registration/number and bank account holder, bank, account number, IFSC and optional branch in its Procurement profile.
- Existing `Drawer`/overlay components provide right-side panels, focus handling and busy-state behavior. Reuse that infrastructure with a scoped 60%-width style.

## Field mapping and UX

| Template section | Source and behavior |
| --- | --- |
| PO number/date and project ID/name | Existing issued order/revision and project. Keep the existing PO number; this request does not create a second order or commitment. Show request status separately from issued-order status. |
| Buyer details | Lisno/company details from an existing authoritative source if available. Vendor data must never populate the Lisno buyer fields. Unavailable company metadata is explicitly marked missing; do not fabricate GST/address/contact. |
| Vendor/supplier details | Assigned issued-order vendor ID, legal/display name, GST registration and number, representative, phone, email and address. Label this section Vendor details, even though the user referred to client details. Do not substitute the project client. |
| Bank details | Assigned vendor's saved account holder, bank, account number, IFSC and branch. Read-only, access-controlled; no bank editing through this request. |
| Delivery/project | Issued delivery/site address, basket/main-line scope, Non-PMC classification and preparing actor. Expected delivery comes from saved issued terms when present; it is distinct from the requested payment date. |
| Item details | Issued approved item descriptions/specification where recorded, quantity, UOM, unit rate and line amount. Preserve all lines; do not limit to the PDF's six sample rows. Missing optional specification is not invented. |
| Totals | Authoritative issued subtotal/tax/GST/gross. Show discounts and transport/other charges only if actually stored with their financial meaning. No editable financial additions or recalculation of issued totals. |
| Payment terms | Entire frozen percentage schedule and computed amounts, with the selected milestone highlighted. Selected request amount is the exact server-calculated milestone gross, read-only. |
| Commercial terms | Existing issued terms, delivery, warranty, quality and instructions where recorded. Missing terms are identified; this payment request cannot amend the awarded commercial contract. Procurement can enter the payment-specific reason and planned payment date. |
| Approval/acknowledgement | Actual preparing actor and timestamp, request revision/status, actual later decisions and vendor payment acknowledgement. Never manufacture signatures, approvals, acceptance or dates from template placeholders. |

Display the selected vendor, order number, milestone percentage and exact gross amount prominently. Label unknown net authorization as awaiting Finance authorization, not zero. Show paid/reserved/payable values separately from the gross schedule basis.

Desktop: right-side panel at 60vw, full height, scrollable content, sticky header and footer. Tablet/mobile: full available width without horizontal page overflow; item tables may have a labelled local horizontal scroller. Footer actions: **Save draft**, **Submit for approval**, **Cancel/Close**. Preserve keyboard focus trap/return, Escape and unsaved-change protection, screen-reader labels and reduced motion. Reuse existing styling; no new icon library or visual redesign outside this panel.

## Financial and submission behavior

1. New prepared requests use the exact issued milestone gross computed from saved basis points and issued totals, including existing rounding allocation. For the reported Advance, display 20% and ₹74,340. The backend derives/validates this amount; tampered values must be rejected even if UI controls are bypassed.
2. Distinguish **scheduled gross request amount** from **Finance-authorized payable cash**. Preserve withholding, credits/retention, already-paid amounts, reservations and other existing cash controls. A fixed gross request must not require Finance to pay gross when authorized net is lower.
3. Use an explicit, versioned representation for new schedule-based requests; preserve existing cash-ceiling revisions and their approval/payment history. Reuse current request lineage rather than overwriting old revisions. The plan must settle the smallest additive contract/model extension for gross versus payable semantics, with tests for both representations.
4. New request submission can occur without net authorization or completed downstream payment readiness. Required submission checks still include current issued non-PMC source, selected milestone, valid date/reason, complete required vendor/bank snapshot, actor authority, no duplicate active request and exact scheduled gross. Separate submission blockers from approval/payment blockers in API/UI.
5. Submission records must truthfully support absent Finance authorization; do not invent an authorization ID, net value or version. An existing authorization may be referenced when actually present. Finance authorization must not by itself invalidate the submitted gross request or require Procurement to change its percentage.
6. Super Admin acting in the existing Finance approval role may review/return/reject a submitted request; approval requires current Finance authorization and applicable readiness controls. Canonical payment recording remains gated by the approved request, current authorization and available payable balance.
7. For new exact-gross requests, calculate payable remaining/settlement status from the authorized cash obligation, not gross-minus-cash when deductions exist. Preserve payment allocations, reservations, reversals/replacements and vendor acknowledgement lineage. Concurrent requests/payments must not over-reserve or overspend a milestone.
8. A partly paid milestone still displays its original gross percentage amount with separately calculated paid and remaining cash. Do not create a second full-value financial commitment or allow a settled milestone to be requested again. Existing legacy partial requests keep their original cash ceilings and revision rules.
9. Submit from the side panel saves the current valid draft and submits it through idempotent, version-checked operations. If saving succeeds but submission fails, retain the saved draft and panel, explain the failure and allow retry without duplicate revisions/requests. No silent close or success message before confirmed submission.

## Data lineage, vendor snapshots and permissions

- Resolve vendor details by the issued order's stable vendor ID, never by selected list position or name.
- Add a scoped preparation projection with only fields needed by this form. Do not expose bank details through broad project/request lists or include unrelated identity documents, Aadhaar or other profile data.
- Freeze relevant vendor/contact/bank and issued order/terms details in the prepared request revision so Finance reviews exactly what Procurement submitted. Show that snapshot in authorized approval/payment detail views. Record source version/digest and timestamp.
- If vendor/bank information changes before submission, require an explicit refresh/review rather than silently overwriting the panel. If it changes after submission/approval, retain historical snapshots and require an explicit reviewed successor before using changed beneficiary details. Never silently redirect an approved payment to another account.
- Missing required bank/beneficiary details allow draft preparation but block submission with a link to the existing vendor details workflow. Optional branch, nonregistered GST number and absent optional commercial metadata do not become artificial blockers. Vendor master updates are separate existing operations.
- Backend operation-specific permissions remain authoritative. Preserve existing Procurement, Super Admin and Finance access, actual actor audit IDs, CAS, idempotency and transaction semantics. Do not log bank account values or put them in URLs, general audit payloads or test screenshots.

## Scope and compatibility

Scope: non-PMC request preparation/read detail contracts, revision snapshots, fixed gross versus payable representation, deferred Finance authorization at submission, accessible drawer UI, direct submit/retry and regression verification.

Non-goals: changing PMC/mixed-line routing; regenerating or replacing issued orders; PO PDF generation/download/email; editing vendor master/bank details inside the request; changing scheduled percentages, approved prices, GST or commercial terms; removing Finance authorization; live migration/backfill, payment, deployment or external communication.

Use additive persistence changes with legacy defaults based on recorded representation, not guessed amounts. Historical requests remain readable and payable under their existing approved semantics. No live migration is authorized. Any rollback/older-code compatibility constraint must be documented in the task plan before implementation.

## Risks and mitigations

- Gross/net confusion could overpay or permanently strand requests: explicit representation, backend-derived gross, canonical authorized cash limits and reconciliation tests.
- Deferred authorization may over-reserve or create circular blockers: separate submission readiness from payment readiness; test pending requests before/after authorization, other reservations and authorization reductions.
- Vendor details may change mid-review: immutable revision snapshots, source checks and explicit refresh/revision.
- Copying the PDF mechanically could create a second PO or fabricated signatures: preserve existing order identity and actual events only.
- Large tables and bank details create usability/privacy risks: scoped permission checks, responsive drawer/table behavior and synthetic/redacted verification data.

## Acceptance criteria

1. Prepare request opens a right-side 60%-width desktop panel and usable full-width narrow panel, with sticky actions, accessible keyboard behavior and no page overflow.
2. Vendor/contact/GST/bank fields match the issued vendor; project/order/items/terms match the issued revision. Lisno buyer data and project client identity are not mixed with vendor details. Missing fields are explicit and unrelated sensitive profile fields are absent.
3. Selected milestone amount and percentage are auto-filled/read-only and backend enforced. Test rounding, zero/settled milestones and tampered amount submissions. Saved percentages and issued amounts never change.
4. With no Finance authorization, Procurement can save and submit a complete request. Finance approval/payment stay blocked with clear reasons until authorized; return/reject remain available under existing permissions.
5. Withholding/retention/other legitimate net differences do not require editing scheduled gross or paying excess cash. Partial settlement, reservations, replacements and acknowledgement reconcile correctly across at least two unequal projects/orders.
6. Existing legacy cash-ceiling requests and approved unpaid requests preserve their recorded terms/history and settlement behavior. New and legacy request kinds cannot bypass each other's ceilings or duplicate commitments.
7. Save/submit retries, source/bank changes, stale versions and concurrent actions preserve one current revision and accurate history. Bank data remains confined to authorized detail views.
8. Focused backend domain and replica-set tests, rendered interaction/accessibility tests, desktop/mobile browser QA, affected typechecks/builds and `git diff --check` are run. Report baseline failures, unrun checks and temporary artifacts. No real financial actions are used for testing.

## Approval boundary

This stage creates only the specification. No task plan, product implementation or business-data change is made before specification approval. The PDF is a field reference; the user's confirmed decisions above govern behavior.
