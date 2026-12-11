# Vendor payment summary and next-payment routing

Status: approved on 11 December 2026; implemented in Mode A; integrity review and focused integrated verification complete, with existing registry-manifest failures documented in the task plan.

## Goal
Show vendors their approved awarded work value, paid amount, pending balance and a next-payment request action. Route requests by the awarded Main Line payment mode: PMC to the project Client; non-PMC to Lisno Finance. Procurement can view vendor requests without deciding or paying them through this workflow.

## Evidence and current behavior
- `frontend/src/features/vendor/VendorPaymentChecks.tsx` shows Total Amount as pending plus acknowledged receipts, excluding reversed/unavailable receipts. Its Pending and Acknowledged metrics are counts, not outstanding financial balances. It currently provides receipt acknowledgement and history.
- `backend/src/contracts/vendor-payment-checks.ts` exposes receipt rows and receipt summary, not an awarded-scope financial summary or next-payment opportunity.
- `backend/src/services/pmc-client-payments.service.ts` currently restricts request creation and opportunities to Procurement. Existing PMC requests already support Client decisions, partial receipts and vendor acknowledgements.
- `backend/src/services/pmc-client-payments/access.ts` scopes Clients to their project and Vendors to their own orders/requests.
- Existing procurement lifecycle payment forms support Finance authorization, payments, reversals, reconciliation and retention. These controls must remain authoritative.
- Initial `git status --short` was clean. No product changes have been made for this request.

## Interpretation and scope
The phrase “payment request happen by client” is interpreted as a vendor initiating a request, because the requested action is on the vendor screen and the Client is a recipient in scenario 1. Approval of this specification confirms this interpretation.

Extend existing vendor payments and recipient workflows; do not create a separate ledger. Preserve receipt checking/history. Keep the compact vendor visual language and single-line action labels, using expandable Main Line details if needed. No unrelated dashboard redesign.

## Requirements
1. Show a compact financial overview and rows grouped by project, awarded order and stable Main Line identity. Each row shows approved total, paid amount, pending balance and next request/action. Include awarded scope even before any receipt exists.
2. Approved total is the vendor's effective approved/issued award value, not the customer's selling price or the receipt sum. Preserve historical revisions and approved pricing. Do not substitute current Configuration rates.
3. All calculations are backend-derived integer paise. Distinguish award total, authoritative paid amount, pending/unconfirmed receipts, open requested amount and amount currently eligible to request. Requests themselves never count as paid. Pending balance and requestable amount are distinct.
4. Reconcile net/gross, withholding, reconciled opening payments, reversals and retention using existing Finance definitions; show a compact explanatory breakdown when needed rather than silently subtracting incompatible amounts. PMC paid follows existing acknowledged-payment semantics. Non-PMC paid follows the authoritative Finance ledger; vendor acknowledgement remains a separate receipt status.
5. Request next payment selects eligible awarded scope/milestone and an amount capped by the backend's currently requestable balance. Show the recipient before submission. Unawarded, stale, unavailable or ineligible scope shows a clear reason and cannot submit.
6. Derive routing on the server from immutable approved source lineage. PMC vendor requests appear in the linked Client's payment-request workflow; non-PMC requests appear in Lisno Finance's payment workspace. Mixed-mode orders must split by eligible source allocation, never route an entire mixed order by one label.
7. Procurement can read the requests, amounts and status within its existing project scope; it cannot approve, reject, pay or alter these vendor-originated requests. Do not broadly remove unrelated Procurement capabilities.
8. Finance reviews non-PMC requests and handles approved payments using existing authorization/certification/payment recording controls. Request approval is not a payment and cannot bypass milestone, invoice or retention gates. Client approval/receipt submission and vendor receipt acknowledgement remain separate actions for PMC.
9. Preserve stable project/vendor/order/revision/Main Line/milestone references, actual actor identity, request origin, recipient, audit events, idempotency and optimistic concurrency. Concurrent requests cannot over-reserve a balance. Rejection releases request reservations; settlements consume reservations exactly once; reversed payments follow existing reconciliation policy rather than automatically enabling unsafe duplicate requests.
10. Refresh all affected vendor, Client, Finance and Procurement queries after local mutations. Route assignment or source changes fail safely with a refresh/review message. No frontend fallback to fabricated zero balances.

## Permissions
| Actor | Read | Request | Decide/pay |
| --- | --- | --- | --- |
| Vendor | Own awarded scope, requests and receipts | Own eligible scope | Existing acknowledgement only |
| Client | Own project PMC requests | No new vendor-request privilege | Existing PMC decision and receipt operations |
| Finance | Authorized non-PMC request/payment scope | No vendor impersonation | Non-PMC review and existing Finance operations |
| Procurement | Authorized project vendor requests | No vendor impersonation | Read-only for vendor-originated requests |
| Super Admin | Existing operation-specific authority | No automatic expansion | Existing operation-specific authority |

Backend route-operation registry, runtime validation and OpenAPI must agree. UI visibility is not authorization.

## Architecture, compatibility and side effects
Extend the existing PMC request service for vendor-originated requests where its invariants fit. Integrate non-PMC requests with the existing Finance lifecycle, preserving ledger ownership and avoiding duplicated payment transactions. Add an explicit backend financial projection and eligible opportunities for the vendor UI. Final endpoint/persistence design belongs in the separate task plan after approval and further focused tracing.

Existing requests, receipts, immutable decisions and transaction history remain intact; distinguish existing Procurement-originated requests from new vendor-originated requests. Do not rewrite old origins or auto-approve old records. Any new persisted records/fields must be backward compatible. No live migration, backfill, seed, real payment, external email or deployment is authorized. Use existing in-app notification mechanisms for recipient routing with semantic deduplication where available; notifications must not grant access or be the only request listing.

## Failure states and risks
Missing approved lineage, unresolved opening reconciliation or incompatible allocations must show unavailable/review states, not inferred totals. Main risks are confusing customer and vendor prices, treating requests as payments, duplicate reservations, mixed-mode misrouting, stale revisions and cross-vendor/project disclosure. Preserve drafts on recoverable errors; prevent repeated submits; refresh after version conflicts. Server audit records identify request creation and decisions without exposing secrets or private evidence URLs.

## Acceptance and verification
- Two unequal projects and at least two vendors reconcile overview and per-scope amounts; empty receipt history still shows awarded totals.
- PMC and non-PMC requests reach only their correct recipient; mixed-mode allocations route independently.
- Procurement can view but direct mutation attempts for vendor-originated requests are denied. Cross-vendor/project access is denied in both list and mutation paths.
- Partial payments, pending receipts, rejections, reversals, withholding, retention and opening balances preserve existing accounting semantics and explain requestable amounts.
- Duplicate/retried and concurrent submissions cannot create duplicate requests or exceed eligible balances; stale revision submissions fail safely.
- Existing receipt acknowledgement and existing historical request workflows continue working.
- Rendered desktop/mobile checks cover compact layout, keyboard access, readable amounts, single-line actions, empty/loading/error/stale states and recipient confirmation.
- Focused backend and frontend regression tests, typechecks/builds and diff hygiene; replica-set integration for transactional request/reservation changes. No lint claim without an actual lint command.

## Non-goals and open decisions
No changes to Client-to-Lisno collection amounts, vendor pricing, taxes, award approvals, bank transfers, general Procurement permissions or unrelated screens. No new external service/dependency is assumed. No additional product choice is required if the vendor-origin interpretation above is accepted; exact source-allocation and Finance integration details must be traced before finalizing the task plan.
