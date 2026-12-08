# Client PMC item payment panels

Status: Implemented in Mode A; focused integrated verification passed. See task plan for evidence and verification limits.
Date: 2026-12-07

## Goal
Organize Client Execution payments into compact PMC and Non-PMC expansion panels. Each PMC main line must show its own vendor award approval, payable vendor, payment schedule, receipt submission and vendor acknowledgement. The same vendor winning multiple main lines must not merge their payments.

## Current behavior and evidence
- `frontend/src/features/client/ClientProject.tsx` mounts ClientPmcAwards, PmcPaymentsPanel and SignoffPaymentHistory as separate sections.
- `frontend/src/features/client/ClientPmcAwards.tsx` presents award approvals independently, primarily identified by vendor name.
- `backend/src/contracts/pmc-client-payments.ts` identifies requests by project, vendor, order, order revision and milestone. Receipts belong to individual requests. It exposes item names but no explicit stable Main Line grouping metadata.
- `backend/src/services/pmc-client-payments/source.ts` resolves issued order revisions and tender awards against approved estimate source lines.
- `frontend/src/features/procurement/procurementBasketApi.ts` ClientPmcAward currently lacks the explicit award-to-order/Main Line grouping fields needed by this screen.
- The existing SignoffPaymentHistory breakdown separates PMC fees payable to Lisno, estimated direct vendor amounts, and Non-PMC amounts. Lisno receipts are project-level and are not allocated to individual PMC fees or Non-PMC items.

## Scope and user experience
1. Add a PMC expansion panel containing separate Main Line panels. Identify each by Main Line and payable vendor, with the existing status. Show unawarded lines as awaiting vendor selection.
2. Within each PMC Main Line, show only its corresponding bid/award approval details and existing approval actions. Show the approved vendor order amounts, GST and milestone schedule separately from the estimate figures.
3. Keep each order/vendor context separate if a Main Line has multiple awards. Different Main Lines remain separate even if the vendor is identical.
4. Show each payment request and its receipt form in its matching Main Line/order context. Retain amount, mode, transaction reference, payment date, document upload, receipt history and vendor acknowledgement status.
5. Form values, selected uploads, loading and errors must remain independent between requests. A submission refreshes the relevant request/history and affected totals.
6. Add one Non-PMC expansion panel with the existing Lisno payment details, receipt form and transaction history.
7. Preserve collection of PMC fees by Lisno: label the existing combined Lisno form and totals explicitly as Non-PMC charges plus PMC fees. Display that breakdown inside the Non-PMC panel and a clear reference from PMC. Do not falsely label the combined paid/outstanding values as Non-PMC-only.
8. Use existing compact Lisno expansion-panel and form styles. No unrelated redesign, additional workflow or decorative UI.

## Financial and identity invariants
- Integer paise remains authoritative on the backend. No new pricing formula or client-side allocation.
- Approved estimate amounts and issued vendor order amounts are distinct sources and must be labelled accordingly. Payment requests use the issued order/milestone values; estimated vendor amounts are not automatically collectible.
- Group using stable project, Main Line/source-line, award, order and request identifiers. Never join by vendor/item names or vendor ID alone.
- An order or request spanning multiple lines must appear once in an explicitly labelled shared order group listing its covered lines. Never duplicate its full payable amount or active form across panels or invent a split.
- Pending/unawarded PMC lines stay visible without fabricated vendors or payment requests.
- Preserve approved-source validation, version checks, idempotency, permission enforcement, vendor receipt acknowledgement and finance isolation.
- The user’s “non-mtdc” is interpreted as Non-PMC.

## Data/API impacts
Expose the minimum additive, server-resolved Main Line/source and award/order linkage needed to group existing client award and payment responses. Include approved PMC line identities for lines not yet awarded. Validate joins against the scoped project and approved/issued records. Keep existing mutation endpoints and their identity/version payloads.

Payment pagination must not silently omit groups or produce partial totals. Use a complete scoped group index with correctly scoped request pagination, or an equivalent established complete-list mechanism. Missing historical linkage must display an explicit unassigned order context with preserved identity, not guess a Main Line from labels. No history rewrite or migration is authorized.

## Permissions and transitions
Client sees only their project. Existing award approval and request approval, receipt submission, and vendor acknowledgement transitions are unchanged. No new Finance, Procurement or vendor privileges. Existing induction and approval blockers continue to apply.

## Failure handling and compatibility
Preserve loading, empty, error and stale-source states at the affected panel. Failed receipt submission keeps that form’s values available for retry. Refresh failures must not present stale amounts as confirmed current data. Existing project-level Lisno receipt history remains intact. Existing PMC/vendor consumers remain compatible with additive response fields.

## Non-goals
No changes to bidding, award routing, milestone percentages, GST, PMC fees, ledger postings, vendor acknowledgement rules, bank details, configuration or other screens. No per-item allocation of historical Lisno receipts. No live financial mutation, restart, deployment, backfill or customer messages.

## Risks
Incorrect grouping could send a receipt to the wrong vendor, duplicate amounts, or hide requests beyond a pagination boundary. Existing worktree changes must be preserved. Historical orders may lack complete grouping lineage; explicit fallback presentation is required rather than inferred identities.

## Acceptance criteria and verification
- Two PMC Main Lines with unequal amounts and different vendors show independent approval details, requests, forms and receipt history.
- Two Main Lines awarded to the same vendor remain separate and submitting one does not alter the other form/request.
- Multiple orders or milestones retain their exact IDs and payable amounts. Shared-order scope is shown once without double counting.
- Unawarded PMC lines, no-request states and partially paid/awaiting acknowledgement states are clear.
- More than one page of requests remains discoverable under the correct groups.
- One Non-PMC panel retains the current Lisno receipt workflow and clearly reconciles Non-PMC charges plus PMC fees with the existing Lisno total, paid and outstanding values.
- Two unequal projects and different client/vendor identities verify isolation and financial reconciliation.
- Rendered interaction checks cover expand/collapse, keyboard access, mobile layout, independent uploads/form state, approval and receipt refresh behavior.
- Run focused backend/frontend regression tests, typechecks and builds; replica-set tests for any changed transactional path; final diff hygiene. No new dependencies expected.

## Open decisions
No separate business decision is required before specification review. The combined Lisno receipt assumption above is explicit: this change reorganizes existing collection rather than introducing new fee allocation or accounting behavior.
