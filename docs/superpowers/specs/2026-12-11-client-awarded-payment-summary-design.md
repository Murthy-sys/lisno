# Client awarded work-order payment summary

Status: specification pending approval.

## Goal
Show the client the approved awarded total, paid amount, pending balance and next payable date for each work order, retaining clear milestone receipt details.

## Evidence and current behavior
The supplied screenshot shows an Advance request, not the complete awarded order. `frontend/src/features/client/ClientPaymentPanels.tsx` renders Requested, Awaiting acknowledgement, Confirmed paid and Remaining directly from `PmcPaymentRequest`. Thus Remaining zero means that request is settled, not that the work order is fully paid. `PmcClientOrderScope` currently carries identity and scope but no complete financial summary. Order requests are paginated; summing loaded requests would not provide reliable order totals.

The supplied project URL identifies the affected client screen. Its live database values have not been verified; screenshot amounts are not assumed to be authoritative award totals. Initial git status was clean.

## Requirements
1. Add a compact summary at work-order level: Approved awarded amount, Paid amount, Pending balance, Next payable date.
2. Source the total from the client-approved issued award/work-order revision, never from the estimate, vendor initial quote, single advance request, or a sum of loaded request pages.
3. Calculate paid from valid confirmed receipts across the complete order. Pending balance is awarded total less confirmed paid. Receipts awaiting acknowledgement remain separately identified and must not be represented as confirmed payments or allow duplicate submissions.
4. Resolve next payable date from the earliest valid outstanding scheduled milestone/payment obligation for that order. Retain overdue dates. Show Not scheduled when no authoritative date exists and Fully paid when settled; never invent a date from project deadlines.
5. Keep request-level requested/receipt details available, explicitly label their remaining amount as milestone balance, and avoid presenting it as the order balance.
6. Preserve project > Main Line/shared scope > work-order lineage. An order covering multiple lines is counted once. Separate orders in one project retain independent balances and dates.
7. Keep current compact typography and expansion styling. Present required information first; remove opaque revision identifiers from the primary summary while retaining identity internally.
8. Preserve client authorization, approved history, payment approval/acknowledgement flows, receipt access, dirty form guards and mutation refresh behavior.

## Scope and assumptions
The screenshot is the PMC client-to-vendor payment flow. This change concerns its awarded-order summary; non-PMC customer prices must not be replaced by confidential vendor procurement costs. No estimation formula or payment routing changes. No migration or live record edits.

## Data/API and failure behavior
Prefer extending the existing backend client order projection with authoritative integer-paise summary fields and a nullable next date. Reuse established approved award and receipt calculations after tracing their backend sources. Do not aggregate partial frontend pages. Missing source values remain explicitly unavailable rather than zero. Loading, errors, access loss and stale mutation states must remain visible. Approved revisions and stable order IDs control lineage; historical revision receipts must not be duplicated.

## Risks and constraints
Financial correctness requires confirming award tax basis, valid revision attribution and acknowledged receipt semantics before coding. Pending acknowledgement is different from unpaid balance. Pagination, shared-line orders and revised orders can cause double counting. Preserve existing historical prices and authorization; expose no internal vendor costs to clients outside authorized PMC awards.

## Acceptance and verification
- Approved award total appears even when only an advance request exists.
- Partial and full acknowledgement reconcile order paid and balance correctly; settled advance does not mark the order settled.
- Two unequal orders in one project and a second project remain isolated; pagination does not change totals.
- Pending receipts, rejected requests, revision changes, shared orders and missing data do not inflate totals.
- Next date handles overdue, future, unscheduled and fully paid states using authoritative schedule data.
- Rendered desktop/mobile checks confirm compact readable labels and preserved receipt/payment interactions.
- Focused backend/frontend finance regression tests, affected typechecks/builds and git diff checks run during implementation. No live data mutation or deployment.

## Open decisions
No product decision required at this gate. Exact backend projection and valid schedule source will be resolved from existing contracts during planning; material ambiguity will be surfaced before implementation.
