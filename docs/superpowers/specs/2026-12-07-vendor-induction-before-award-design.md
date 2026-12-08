# Vendor induction before award approval

Status: specification and task plan approved; Mode A selected. Implementation in progress.

Terms dependency resolved: user supplied the Lisno General Vendor Agreement on 2026-12-07. Use the supplied seven sections verbatim, display them to the vendor, and freeze the accepted version with the submission. No invented legal text or external terms URL is needed.

## Goal
Procurement requests vendor induction using the supplied General Vendor Onboarding Checklist. Vendor completion and Procurement verification must precede vendor award approval. PMC commercial awards remain Client-only approvals.

## Current behavior and evidence
- `backend/src/services/procurement-basket-award.service.ts` submit/decide paths check source and design readiness but do not require induction before approval. Its DTO adds an induction blocker only when ready to issue.
- `backend/src/services/vendor-induction-read.ts` already resolves submitted answers and Procurement review and fences induction against work-order release. Extend this existing source of truth.
- Existing vendor-induction contracts support text, number, yes/no and choices, but no file/date/secure banking field types or structured internal verification checklist.
- `VendorInductionStaffPanel.tsx` already supports questionnaire publishing, Procurement-requested vendor links, submitted answers, review and reopen. `ProjectVendorInduction` currently primarily links issued vendors, too late for this requirement.
- Current worktree contains completed PMC payment/approval work and unrelated changes; preserve all of it. No history rewrite.

## Requested workflow and scope
1. Procurement selects the prospective vendor from bidding and opens Vendor induction before submitting an award for approval.
2. Procurement requests the attached checklist through the existing induction request mechanism. Use the supplied checklist as the standard form, without requiring manual question creation or Excel import.
3. Vendor fills sections 1–7, uploads applicable documents and confirms declarations.
4. Procurement completes section 8: internal verification and Approve / Reject / Request More Information. This is onboarding verification, not a PMC commercial approval slot.
5. Once induction is approved, Procurement can submit the commercial award to its existing approver. For PMC that approver remains the Client.
6. Backend rechecks induction on new award approval and on issuance. Pending approvals already visible to Clients show an induction-pending explanation and cannot be approved until verification completes. Reject remains available.

Assumption: induction is vendor-level and reusable across projects, following existing architecture; do not create a per-item or per-milestone checklist. A valid existing approved induction remains accepted until explicitly reopened; do not silently revoke historical evidence. Apply the pre-award induction gate to vendor awards generally, including PMC; keep each route's commercial approvers unchanged.

## Checklist and validation
The complete supplied checklist is reproduced below as the field-level source of truth. Preserve all eight sections, required flags, options and conditional rules.
- Distinguish legal business type (Individual/Proprietorship/etc.) from existing operational vendor type (execution/supplier); never overwrite or reinterpret existing classifications.
- Vendor handles sections 1–7; only authorized internal Procurement review handles section 8. Vendor cannot set verification answers or the final decision.
- Required declarations must be checked. Required Yes/No questions require an answer; No is valid unless the supplied checklist specifically requires agreement.
- Account confirmation must match; confirmation is validation-only and not stored as a second bank account field. Mask account details by default, restrict disclosure to authorized vendor/Procurement flows, and never include bank/documents in Client award DTOs or notifications.
- Conditional documents/fields are validated server-side as well as in the form. Hidden inapplicable fields do not block submission.
- Proposed applicability defaults: registration proof for non-Individual businesses; company registration certificate for Private/Public Limited and LLP. Materials supplied for Material/Equipment Supplier; services offered for Contractor/Labour/Service Provider. Mixed categories show both. Other allows a description rather than a forced unrelated choice.
- Country/state use existing supported location options where available, with an explicit supported fallback rather than guessed location data. PIN is text to preserve formatting. Price validity uses a date; quantity/unit pairs remain where explicitly requested in this vendor checklist.
- Internal approval requires applicable verification checks to be Verified (or N/A where allowed). Rejected/Requires Clarification answers need remarks. Final Reject/Request More Information also needs remarks. More information permits revised vendor submission and a fresh review while preserving previous versions.
- Vendor terms declaration links to existing applicable terms; do not invent legal text. If no terms resource exists, record that implementation dependency explicitly instead of linking a fabricated policy.

## UX
- Compact Lisno expansion panels for the eight sections, clear required/conditional fields and styled upload buttons. Preserve responsive/keyboard behavior and accessible errors.
- Procurement bidding/induction area must expose selected prospective vendors before issuance, with Request induction / Review submission and a clear status.
- Client award review exposes only induction status/blocker, never private onboarding responses, PAN, bank or business proof.
- Refresh relevant award readiness, induction and Client queries after review/reopen. Handle stale version, denied access, load failure and delivery retry explicitly.

## Data/API and security
Extend existing versioned induction questionnaire/submission/review records and routes rather than adding another onboarding workflow. Keep stable field/vendor/request/submission/review IDs and immutable submitted snapshots. Add typed answers and secure document references where necessary; synchronize validators, persistence, DTOs, OpenAPI and operation authorization.

Vendor upload authorization must be scoped to the existing valid induction request/session, with server-side type/signature/size checks, opaque storage references, authorized downloads and compensating cleanup. Never expose general storage access through a public token. Reuse established secure storage/encryption mechanisms for banking data; do not add plaintext data to logs or broad DTOs.

Gate approval transactionally against induction reopen/review using the existing vendor dependency fence. Preserve idempotency: replaying an already committed decision returns its original outcome, while a new approval must meet the current gate. Freeze/reference the induction proof used for the award audit. Existing issuance gate remains.

Request delivery retains mail preflight: unavailable mail creates no usable invitation/token or misleading sent state. No real request email is sent while implementing/testing; use mocked delivery.

## Compatibility, non-goals and risks
- Preserve approved/issued awards, prior induction versions, receipts, payment schedules and the PMC Client-only flow. No backfill or retroactive approval deletion.
- Existing published questionnaires continue to render. New requests can use the standard checklist; old approved evidence remains valid until explicitly reopened by Procurement.
- No new PM/Designer/Finance onboarding approval chain, KPI redesign, payment calculation changes, general vendor-directory rewrite, dependency additions by default, live migration, restart, deployment or real communications.
- Main risks: sensitive document/account disclosure, conflating business type with operational type, stale induction approval and breaking old questionnaires. Tests must cover each.
- Rollback preserves newly recorded evidence; do not restore award approval bypass by hiding UI alone.

## Acceptance and verification
1. Procurement can request the supplied checklist for a selected vendor before award approval; no manual authoring required.
2. All attached fields and conditions work, including uploads, account confirmation, applicable sections and declarations.
3. Only the intended vendor can submit sections 1–7; only authorized Procurement can verify section 8. Reject/more-information/resubmit preserve history.
4. Missing, submitted-only, rejected, clarification-needed or reopened induction blocks new award submission/approval in API and UI. Concurrent reopen cannot race through approval. Approved induction permits the correct commercial route.
5. PMC Client approval remains sole commercial approval; Client cannot access private induction data. Non-PMC commercial routing stays intact.
6. Legacy approved/issued records remain intact; existing safe replay behavior and final issuance check remain.
7. Replica-set tests cover transactions, duplicate/stale requests, rollback and asymmetric vendors/projects. Frontend interaction tests cover Procurement/vendor/Client states, conditional fields, upload errors and keyboard/mobile use. Run affected typechecks/builds and diff hygiene.

## Open decisions
No blocking product question identified. Applicability and legacy assumptions above are explicit for approval. Any unavailable terms/storage prerequisite must be reported before shipping, not silently bypassed.

## Supplied checklist (verbatim)

# Lisno – General Vendor Onboarding Checklist

## 1. Basic Vendor Information

| # | Checklist Question | Answer Type | Required |
|---|---|---|---|
| 1 | Vendor / Company Name | Text | Yes |
| 2 | Vendor Type | Dropdown: Individual / Proprietorship / Partnership / Private Limited / Public Limited / LLP / Other | Yes |
| 3 | Contact Person Name | Text | Yes |
| 4 | Primary Mobile Number | Phone | Yes |
| 5 | Alternate Mobile Number | Phone | No |
| 6 | Email Address | Email | Yes |
| 7 | Alternate Email Address | Email | No |
| 8 | Business Address | Textarea | Yes |
| 9 | City | Text | Yes |
| 10 | State | Dropdown | Yes |
| 11 | PIN Code | Number / Text | Yes |
| 12 | Country | Dropdown | Yes |
| 13 | Years in Business | Number | No |
| 14 | Website | URL | No |
| 15 | Vendor Category | Multi-select: Material Supplier / Contractor / Labour Provider / Service Provider / Equipment Supplier / Other | Yes |

## 2. Business Documents

| # | Checklist Question | Answer Type | Required |
|---|---|---|---|
| 1 | PAN Card | File Upload | Yes |
| 2 | Business Registration Proof | File Upload | Conditional |
| 3 | GST Registered? | Radio: Yes / No | Yes |
| 4 | GST Number | Text | Conditional |
| 5 | GST Certificate | File Upload | Conditional |
| 6 | Business Address Proof | File Upload | Yes |
| 7 | Company Registration Certificate | File Upload | Conditional |
| 8 | MSME / Udyam Registration Available? | Radio: Yes / No | No |
| 9 | MSME Certificate | File Upload | Conditional |
| 10 | Other Supporting Documents | Multiple File Upload | No |

## 3. Banking Information

| # | Checklist Question | Answer Type | Required |
|---|---|---|---|
| 1 | Account Holder Name | Text | Yes |
| 2 | Bank Name | Text / Dropdown | Yes |
| 3 | Account Number | Secure Text | Yes |
| 4 | Confirm Account Number | Secure Text | Yes |
| 5 | IFSC Code | Text | Yes |
| 6 | Branch Name | Text | No |
| 7 | Account Type | Dropdown: Savings / Current / Other | Yes |
| 8 | Cancelled Cheque / Bank Proof | File Upload | Yes |

## 4. Material & Service Capabilities

| # | Checklist Question | Answer Type | Required |
|---|---|---|---|
| 1 | Materials Supplied | Multi-select | Conditional |
| 2 | Services Offered | Multi-select | Conditional |
| 3 | Supported Brands | Multi-select | No |
| 4 | Customized Materials Available? | Radio: Yes / No | No |
| 5 | Installation Services Available? | Radio: Yes / No | No |
| 6 | Transportation Available? | Radio: Yes / No | No |
| 7 | Minimum Order Quantity | Number | No |
| 8 | Average Delivery Lead Time | Number + Unit | No |
| 9 | Serviceable Locations | Multi-select / Text | Yes |
| 10 | Daily / Weekly Supply Capacity | Number + Unit | No |
| 11 | Product Catalogue / Portfolio | File Upload | No |

## 5. Commercial Information

| # | Checklist Question | Answer Type | Required |
|---|---|---|---|
| 1 | Price Quotation Submitted? | Radio: Yes / No | Yes |
| 2 | Rate Card / Price List | File Upload | Conditional |
| 3 | Standard Payment Terms | Dropdown: Advance / Immediate / 7 Days / 15 Days / 30 Days / Custom | Yes |
| 4 | Credit Facility Available? | Radio: Yes / No | No |
| 5 | Credit Period | Number – Days | Conditional |
| 6 | Transportation Charges | Radio: Included / Additional / Depends on Location or Order | Yes |
| 7 | Price Negotiable? | Radio: Yes / No | No |
| 8 | Price Validity | Date Picker / Number of Days | No |
| 9 | Minimum Order Value | Currency | No |
| 10 | Additional Commercial Terms | Textarea | No |

## 6. Quality & Delivery

| # | Checklist Question | Answer Type | Required |
|---|---|---|---|
| 1 | Quality Certifications Available? | Radio: Yes / No / N/A | No |
| 2 | Quality Certificates | Multiple File Upload | Conditional |
| 3 | Product Samples Available? | Radio: Yes / No | No |
| 4 | Quality Inspection Supported? | Radio: Yes / No | No |
| 5 | Replacement for Damaged Materials? | Radio: Yes / No | Yes |
| 6 | Return Policy Available? | Radio: Yes / No | No |
| 7 | Warranty Provided? | Radio: Yes / No / N/A | No |
| 8 | Warranty Details | Textarea | Conditional |
| 9 | On-time Delivery Commitment? | Radio: Yes / No | Yes |
| 10 | Delivery Capacity | Number + Unit | No |
| 11 | Additional Quality / Delivery Remarks | Textarea | No |

## 7. Vendor Declarations

| # | Checklist Declaration | Answer Type | Required |
|---|---|---|---|
| 1 | I confirm that the submitted business information is accurate. | Checkbox | Yes |
| 2 | I agree to applicable Lisno vendor terms and conditions. | Checkbox | Yes |
| 3 | I agree to follow project-specific quality requirements. | Checkbox | Yes |
| 4 | I agree to comply with agreed delivery commitments. | Checkbox | Yes |
| 5 | I agree to provide supporting documents when requested. | Checkbox | Yes |
| 6 | Any legal or compliance issues to disclose? | Radio: Yes / No | Yes |
| 7 | Additional Declarations / Remarks | Textarea | Conditional |

## 8. Internal Verification Checklist

*To be completed by the authorized Lisno internal team.*

| # | Verification Question | Answer Type | Required |
|---|---|---|---|
| 1 | Business Identity Verified? | Radio: Verified / Rejected / Requires Clarification | Yes |
| 2 | PAN Details Verified? | Radio: Verified / Rejected / Requires Clarification | Yes |
| 3 | GST Details Verified? | Radio: Verified / Rejected / Requires Clarification / N/A | Conditional |
| 4 | Business Registration Verified? | Radio: Verified / Rejected / Requires Clarification / N/A | Conditional |
| 5 | Address Proof Verified? | Radio: Verified / Rejected / Requires Clarification | Yes |
| 6 | Banking Details Verified? | Radio: Verified / Rejected / Requires Clarification | Yes |
| 7 | Vendor Capabilities Reviewed? | Radio: Verified / Rejected / Requires Clarification | Yes |
| 8 | Commercial Details Reviewed? | Radio: Verified / Rejected / Requires Clarification | Yes |
| 9 | Quality Certificates Reviewed? | Radio: Verified / Rejected / Requires Clarification / N/A | Yes |
| 10 | Reference Check Completed? | Radio: Yes / No / N/A | No |
| 11 | Physical Office / Warehouse Verified? | Radio: Yes / No / N/A | No |
| 12 | Internal Verification Remarks | Textarea | No |
| 13 | Final Onboarding Decision | Dropdown: Approve / Reject / Request More Information | Yes |

## Conditional Checklist Rules

1. GST Registered = Yes → GST Number and GST Certificate become mandatory.
2. Vendor Type determines applicable business registration documents.
3. MSME Registration = Yes → MSME Certificate becomes mandatory.
4. Credit Facility = Yes → Credit Period becomes mandatory.
5. Price Quotation Submitted = Yes → Rate Card becomes mandatory.
6. Quality Certifications = Yes → Quality Certificates become mandatory.
7. Warranty Provided = Yes → Warranty Details become mandatory.
8. Legal / Compliance Issues = Yes → Additional Remarks become mandatory.
9. Verification Rejected → Internal Remarks become mandatory.
10. Requires Clarification → Clarification remarks become mandatory.

**Note:** Questions that are not applicable to a vendor's category or business type should be hidden or marked Not Applicable, rather than unnecessarily blocking onboarding.