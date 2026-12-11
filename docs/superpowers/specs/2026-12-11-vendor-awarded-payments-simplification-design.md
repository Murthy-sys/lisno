# Vendor awarded payments: reliable amounts and compact hierarchy

Status: implemented and verified after specification/task-plan approvals and Mode A selection. Final evidence is recorded in the corresponding task plan.

## Goal
Simplify Vendor → Awarded payments → Project → Work order → Main Line so the vendor can see the awarded total, paid amount, balance and next payment without repeated figures, long explanations or contradictory status messages. Explain genuine unavailable amounts accurately and preserve independently verifiable amounts.

## Current behavior and evidence
- The supplied screenshot shows two valid orders and two orders with “The approved PMC payment split is incomplete.” All three overall totals become “Needs review”; project and Main Line rows repeat totals; multiple request blockers are printed together.
- `backend/src/services/pmc-client-payments/source.ts::classifyIssuedLines` rejects a PMC source unless `pmcVendorPayable === true` and the approved split validates. A thrown classification error leaves the routing result without classified lines. This safeguards request routing, but currently also removes displayable awarded amounts.
- `vendor-payment-requests/projection.ts::projectVendorPaymentOrder` makes approved total depend on `source.available`; paid can also become null when routing is unavailable. It appends both design-signoff and project-closed blockers, explaining the contradictory instructions visible in the screenshot.
- `vendor-payment-requests.service.ts::vendorWorkspace` nulls each portfolio metric if any order has a null metric. It does not distinguish a complete total from a known subtotal.
- `VendorAwardPayments.tsx` prints the summary, order totals, Main Line totals, generic explanation, every order blocker and every milestone blocker. All orders are expanded sections, rather than project disclosures.
- `ProjectPurchaseOrderRevision` retains immutable issued totals, lines and stable source identifiers. These can support a read-only awarded amount independently of payment-request eligibility, only after validating project/vendor/order/revision consistency.
- These are code/screenshot findings. No live database records were inspected or repaired. The underlying cause of the older records' incomplete split is not yet proven.

## Confirmed workflow clarification
The user confirmed that the work order comes after the bid is successfully accepted. Preserve that sequence: accepted bid → linked work order → awarded-payment display. This task does not change bid acceptance or work-order creation.
- Use the linked current issued work order as the awarded-amount authority, preserving its accepted-bid/award lineage and existing tax/total treatment. Do not substitute the client estimate or a live/unaccepted vendor quote.
- A missing PMC split is a payment-setup blocker, not proof that the awarded work-order amount is unknown. Display the independently validated work-order amount while keeping requests blocked where required.
- Bid acceptance alone must not manufacture a work-order record or enable payment before the existing award/issuance gates are met.

## Recommended scope and behavior
### Information hierarchy
The user confirmed that payment is divided by work order and a project may contain multiple work orders. Work order is the payment boundary; project is an organizational grouping.
1. Keep “Awarded payments” and one compact “Refresh” control.
2. Keep one compact overall Total / Paid / Balance row only when those full totals are authoritative. Where aggregation is incomplete, use one short overall notice (for example, “2 orders need payment review”); retain valid project-level figures. Never display a partial sum as the complete total or substitute zero for an unknown value.
3. Group by stable project ID. Projects are collapsed expansion rows showing project name and work-order count. Inside each project, list its work orders by order number, each with its own authoritative Total / Paid / Balance. Do not repeat financial totals at the project header.
4. Inside each work order, show compact Main Line expansion rows. Show Main Line name and Total / Paid / Balance once, then Next payment and one “Request next payment” action in the expanded body. Use existing compact vendor typography and spacing, separators and keyboard-accessible disclosure controls; avoid additional card grids.
5. Keep routing as a short label: “To Client” for PMC, “To Lisno Finance” for non-PMC. Do not repeat routing paragraphs.
6. Show pending requests/receipt acknowledgement only when present. Keep request history and detailed milestone/authorization information collapsed under “Payment details”; preserve relevant withholding information when it explains the next request limit.
7. A Main Line appearing in multiple work orders remains separate under each work order. Never group it across work orders or transfer paid amounts, balances, reservations, milestones or requests between orders. Each request remains tied to its exact issued order line/revision. Do not double-count amounts when rendering grouped views.

### Amount reliability
- Separate read-only amount availability from ability to request payment. An incomplete PMC split must continue to block a payment request, but must not blank an otherwise validated immutable issued total.
- Validate the current approved revision against its owning project, vendor, order and revision, and reconcile its integer-paise line totals with the approved order amount before exposing read-only totals. Cancelled/superseded/inconsistent revisions cannot be treated as current award authority.
- Paid amounts remain based on existing acknowledged PMC receipts and effective Finance transactions/opening balances, preserving reversal and prior-revision treatment. Only show an authoritative paid total where ledger completeness is established. Missing Main Line attribution must not be guessed or allocated proportionally.
- Calculate balance only from compatible authoritative total and paid amounts. A valid amount remains visible even if another metric is unknown. Use a compact dash plus one scoped review status for unknown values, with an accessible explanation; do not render three large “Needs review” headings.
- Stable approved source IDs must establish Main Line identity. If unavailable, retain the issued item description in a clearly identified order-details fallback instead of joining by name or concealing the affected order.
- Use backend-derived availability/coverage metadata if the existing DTO cannot distinguish complete figures, partial coverage and request blockers. Never make the frontend invent a financial fallback.

### Clear status and actions
- Replace raw blocker lists with one concise vendor-facing primary status per affected order/line, based on blocker codes and current project state. Keep deduplicated reasons available in collapsed Payment details for diagnosis.
- For a completed project, show “Completed · Payments read-only”; do not simultaneously instruct the vendor to complete design signoff. Keep source-review evidence accessible separately.
- For incomplete payment setup, show “Payment details need review by Lisno.” The request stays disabled; verified award amounts/history remain readable.
- Preserve every backend request gate: PMC routes to Client, non-PMC to Finance, Procurement read-only; exact source and milestone, net authorization, retention, reservations, current identity, version checks and idempotency remain authoritative.
- Preserve loading, empty, denied, stale/error and draft states. Refresh failure must disable mutation without presenting stale information as current.

## Scope boundaries
Included: vendor awarded-payment display, project/work-order/Main Line grouping, deduplicated status, and narrowly scoped read projection/DTO changes needed to preserve authoritative amounts independently of eligibility.
Excluded: redesigning Payment checks/receipt history below this section, changing payment arithmetic or approval flows, editing approved PMC splits, guessing/reconstructing historical splits, live backfill/migration, unrelated vendor pages, dependencies, commits or deployment. Preserve all prior dirty payment and execution changes.

## Data, permissions and compatibility
- Prefer additive availability metadata and existing stable identifiers; do not change mutation authorization or reinterpret existing routing/sourceDigest checks.
- If projection changes are shared with Finance, preserve its full blocker evidence and settlement behavior; vendor-only presentation must not hide reasons from internal decision makers.
- No stored-data migration is expected. Any legacy repair needing source mutation is a separate explicitly authorized task. This UI cannot guarantee every historical amount becomes available when authoritative evidence is absent.

## Risks and assumptions
- A current payment source may be unavailable while an immutable award remains valid; confusing these creates either blank information or an unsafe request bypass.
- Mixed PMC/non-PMC orders, multiple Main Lines, prior revisions, withholding and unallocated payments need independent availability checks. No partial amounts labelled as full project totals.
- Project grouping must not merge similarly named projects or lines from different sources.
- Default collapsed projects and optional details are the recommended interpretation of “simple and required content.” No material open decision requires clarification before spec approval.

## Acceptance criteria
A1. Valid issued totals remain visible when only payment routing/split setup is incomplete; invalid/cross-project/revision evidence does not produce amounts or enable requests.
A2. Mixed valid/unavailable orders retain valid figures without claiming a complete aggregate; unknown paid/balance remain explicit, never zero or fabricated.
A3. Project → Work order → Main Line grouping uses stable IDs; one project with multiple unequal work orders maintains separate totals, paid amounts, balances, milestones and exact order-line request targets; no duplicated metrics within a single disclosure level or name-based merges.
A4. One concise primary status replaces repeated blocker paragraphs; completed projects do not display contradictory design-signoff instructions. Full relevant reasons/history remain accessible on demand.
A5. Expanded Main Line shows the required Total/Paid/Balance/Next payment and existing request action, while detailed milestones/history are secondary. Other payment-check UI remains unchanged.
A6. PMC/Finance routing, Procurement visibility, net/retention/reservation controls, identity/CAS/idempotency, reversals and financial reconciliation are unchanged and regression-tested with unequal projects and multiple sources.
A7. Focused backend projection/replica-set tests where persistence reads change, frontend interaction tests, 1366/768/390px rendered and keyboard checks, typechecks/builds and diff hygiene recorded. Verify current dirty baseline before writers. No new data mutation or deployment.
