# Vendor awarded payments simplification task plan

Status: specification and task plan approved; Mode A selected. Tasks 1–6 complete. Integrated verification passed; integrity review found no confirmed defects. Baseline captured at /tmp/lisno-award-simplification-baseline (100 dirty files, including untracked target snapshots).

Source of truth: [approved specification](../specs/2026-12-11-vendor-awarded-payments-simplification-design.md).

## Fixed scope
Accepted bid → linked issued work order → awarded payments. Render Project → Work order → Main Line. Payment accounting and requests stay scoped to each work order and its exact issued lines; projects only group orders. Preserve valid awarded amounts independently of payment-setup readiness, remove repeated content, and keep one concise status with optional details. Do not change Payment checks below this section, payment mutation gates, approved records or historical splits.

## Ownership and execution
Begin only after task-plan approval and execution-mode selection. Keep one parent task in progress.
- Primary owns product interpretation, shared contract decisions, documentation, integration and baseline preservation.
- Mode A: first use bounded read-only audits of amount provenance and vendor presentation if useful. After the shared contract is frozen, one backend writer owns backend projections/contracts/tests; one frontend writer owns vendor presentation/API types/tests. No overlapping writes. Independent integrity review follows writers; final verification follows any review fixes.
- Mode B: primary performs the same work and checks sequentially without implementation agents.
- The existing workspace contains substantial uncommitted payment and execution work. Capture current dirty paths, tracked diffs and snapshots of relevant untracked target files in a task-specific temporary directory before writers start. Understand and preserve these changes. Do not stage, commit or reformat unrelated files.

## 1. Freeze amount availability and display contract
Owner: primary, with read-only audits only in approved Mode A.
Dependencies: execution-mode selection.
Relevant areas: `services/vendor-payment-requests/projection.ts`, `vendor-payment-requests.service.ts`, `pmc-client-payments/source.ts`, `procurement-payments/projection.ts`, `ProjectPurchaseOrder` and its immutable revision, `contracts/vendor-payment-requests.ts`, `VendorAwardPayments.tsx` and existing fixtures.

- Trace current approved order/revision/vendor/project identities, accepted-award lineage, issued net/GST/total, receipt acknowledgement, Finance opening balances/reversals, previous revisions and Main Line attribution.
- Define the minimum read-only projection needed to distinguish verified award amounts, ledger completeness, request readiness and source-identity availability. Preserve existing routing `sourceAvailable`, `sourceDigest`, mutation inputs and `canRequest` semantics; display availability must not become request authority.
- Prefer additive DTO fields for vendor status/project state, availability/coverage, and read-only issued scope fallback where needed. Document exact field names and null behavior here before parallel writers. Keep any unclassified display line separate from requestable route assumptions; never default an unknown route to Finance.
- Keep known and unknown amounts distinct. Only show a full overall aggregate when authoritative; otherwise use one incomplete-coverage notice and retain valid work-order figures. Do not introduce partial totals labelled as complete.
- Define primary status precedence: completed/read-only first; source/setup/allocation review next; eligible request or current pending request next. Deduplicate diagnostic reasons and retain them in optional details. Preserve the full blocker data used by Finance.
- Define Main Line grouping by stable ID within each work order; multiple issued lines for one Main Line retain separate actionable targets. No name joins, cross-order netting or arbitrary attribution.
- Choose the next-payment display from existing eligible milestones, without summing incompatible limits or assuming a future milestone is currently payable. Where several are eligible, show the default eligible milestone with the existing explicit milestone selection in the request dialog.

Acceptance: A1–A6; evidence-backed contract written into this plan before implementation slices. No new permission, historical repair or formula choice.

## 2. Preserve independently verified financial display values
Owner: backend writer; backend only.
Dependencies: task 1.
Likely files: `backend/src/services/vendor-payment-requests/projection.ts`, `backend/src/services/vendor-payment-requests.service.ts`, `backend/src/contracts/vendor-payment-requests.ts`, `backend/src/openapi/vendor-payment-requests.ts`; a focused read helper if justified. Read shared PMC/Finance source services without weakening their validation.

- Resolve the current approved immutable revision with exact project/order/vendor/revision predicates. Reconcile safe integer-paise line amounts with revision and approved-order totals. Preserve accepted-bid/award provenance and current tax treatment.
- Expose verified issued totals even when PMC classification/milestone setup prevents requests. Invalid, cancelled, stale or mismatched revisions remain unavailable as current award authority.
- Preserve paid amounts only where the existing ledger evidence proves completeness and correct scope. Respect acknowledged PMC receipts, effective Finance transactions/opening balances, reversals, withholding and prior-revision treatment. Do not guess missing Main Line allocation or substitute zero for unknown paid amounts.
- Compute balance only from compatible verified total and paid amounts. Retain source/attribution blockers and all existing request/approval/settlement controls.
- Provide read-only line identity/description fallback and concise status metadata where source classification fails. Never make fallback lines actionable or invent their PMC/non-PMC route.
- Keep aggregation and coverage authoritative, including one project with multiple unequal work orders and one unavailable order. Preserve shared Finance/Procurement consumers and existing endpoint authorization.
- Keep API types/OpenAPI consistent. No persistence schema or migration is expected; if implementation discovers a material need beyond additive read contracts, return it to primary before broadening scope.

Acceptance: A1, A2, A3, A6. Tests cover valid award plus incomplete PMC split, corrupt revision/line totals, wrong identities, partial ledger attribution, reversals, historical payments and source-unavailable mutation denial.

## 3. Implement compact project/work-order/Main Line disclosure
Owner: frontend writer; frontend only.
Dependencies: task 1 frozen contract; final integration depends on task 2.
Likely files: `frontend/src/features/vendor/VendorAwardPayments.tsx`, `vendorPaymentRequestsApi.ts`, `vendorPaymentRequests.css`, `vendorPaymentRequestFixtures.ts`, `VendorAwardPayments.test.tsx`. Extract focused grouping/status helpers or components only when they improve readability. Do not change the separate Payment checks table or Finance inbox layout.

- Render project disclosures keyed by project ID, initially collapsed, with project name and work-order count. Do not repeat project financial totals.
- Inside each project render distinct work-order sections/disclosures with order number and one Total/Paid/Balance row; inside each order render its Main Lines with stable identity and preserved issued-line targets.
- Keep Main Line Total/Paid/Balance once at its summary level; expanded content shows Next payment, short recipient label and one existing request action. Avoid repeating those metrics in the body.
- Replace large repeated “Needs review” values with compact unknown markers and one scoped accessible status. Preserve valid amounts; show one overall review notice when full totals are incomplete.
- Collapse detailed milestone limits, withheld/authorized differences, deduplicated diagnostics and request history under Payment details. Show pending requests/receipts only when nonzero or present. Remove generic explanatory paragraphs from the default view.
- Completed work shows a concise read-only status without contradictory instructions to complete design signoff. Internal diagnostic history remains optional.
- Preserve existing request amount validation, exact order-line/revision/milestone payload, recipient routing, idempotency, stale-draft review and query invalidation. Refresh or permission errors disable requests.
- Use established compact vendor styles scoped to this section; support long names, keyboard controls, meaningful accessible labels and mobile layout without horizontal overflow. Do not introduce dependencies or unrelated visual redesign.

Acceptance: A2–A5, A7. Rendered tests include multiple work orders under one project and identical Main Line names across different IDs/orders.

## 4. Integrate and review financial/workflow integrity
Owner: primary; `integrity_reviewer` after writers in Mode A.
Dependencies: tasks 2–3.

- Trace each visible figure to the correct issued work order and each request to the correct issued line/milestone. Verify no cross-project/vendor/order leakage or shared-name merging.
- Confirm display fallback does not change PMC/Finance routing or enable requests, Finance decisions or settlement with unavailable source evidence.
- Confirm full vs incomplete aggregates, acknowledged vs pending receipts, reversals, withholding, reservations, previous revisions and unallocated amounts reconcile correctly.
- Verify shared Finance/Procurement projections retain their blockers and authorization. Check closed-project status precedence and precise request payloads.
- Inspect the integrated diff against the captured dirty baseline; resolve confirmed findings before final verification.

Acceptance: A1–A7; no unresolved financial, identity or request-authority regression.

## 5. Verify integrated behavior
Owner: primary; `verification_runner` after review fixes in Mode A.
Dependencies: task 4.

Start with relevant tests, running Mongo suites serially or with one worker to avoid resource-related hook failures:
```sh
# backend
npm test -- tests/vendor-payment-requests.test.ts tests/pmc-payment-allocation.test.ts tests/procurement-payments.test.ts
npm test -- --maxWorkers=1 tests/vendor-payment-requests.replica-set.test.ts tests/pmc-client-payments.replica-set.test.ts tests/procurement-payments.replica-set.test.ts
npm run typecheck
npm run build

# frontend
npm test -- src/features/vendor/VendorAwardPayments.test.tsx src/features/vendor/VendorPaymentRequestInbox.test.tsx src/features/vendor/VendorPaymentChecks.test.tsx src/features/finance/ProcurementPaymentControls.test.tsx src/features/procurement/lifecycle/paymentPanels.test.tsx
npm run typecheck
npm run build
```
Add new focused tests created by this task and broaden only for changed shared contracts or unresolved failures. If route definitions change unexpectedly, verify canonical operation and OpenAPI coverage; do not claim unrelated registry failures pass. No lint script currently exists.

Browser/interaction matrix at 1366, 768 and 390 px, using synthetic fixtures and real components:
- Collapsed projects; multiple unequal work orders; repeated Main Line names with different IDs.
- Known awarded amount with incomplete PMC split; missing attribution; fully unavailable revision; incomplete aggregate notice.
- Completed/read-only; one concise actionable blocker; optional details/history.
- PMC and non-PMC requests target the selected order and line; multiple eligible milestones require explicit selection where applicable.
- Loading, empty, error, refresh failure, permission denial, stale dialog and preserved draft.
- Keyboard disclosure/form navigation, accessible unknown amounts and errors, long labels, no overflow or console errors.

Use at least two unequal projects and multiple vendors/orders for financial/permission tests. Check request blocking server-side, not only disabled buttons. No live project updates, payments or notifications.

Run `git diff --check`, `git status --short`, and baseline-preservation checks. Keep screenshots, logs, coverage and builds temporary/ignored. Record exact commands/counts, warnings and independently established baseline failures; do not report skipped tests as passing.

Acceptance: A1–A7 verified with explicit evidence or remaining limitations stated.

## 6. Handoff
Owner: primary.
Dependencies: task 5.

Record outcome, principal files, financial authority decisions, exact validation and any remaining unavailable historical records in this plan. Explain that missing data may still need separate authorized repair. Report unrun checks, temporary artifact paths and that no dependencies, commits, migrations/backfills, deployment or external actions occurred. Do not describe partially verified work as complete.

## Frozen read contract (2026-12-11)

Add to VendorPaymentOrder: `projectStatus` (Project status or null), `awardAvailable: boolean`, and `issuedLines: { orderLineId: string; sourceLineItemKey: string; mainLineId: string | null; mainLineName: string | null; itemName: string; roomName: string; approvedTotalPaise: number }[]`. All validated issued lines are included. Join scopes only by exact orderLineId. Unmatched issued lines are read-only with unknown paid/balance and no inferred route. Add `summary.incompleteOrderCount: number`, counting orders with any unknown summary monetary metric.

Award validation requires approved uncancelled order, exact approved revision project/order/vendor/revision binding and issued award linkage, unique nonempty lines, safe nonnegative integer paise, line net+GST reconciliation, and aggregate revision/order reconciliation. Resolve optional Main Line identity only from the exact approved review and source key. Approved total derives from this independent validation. Paid retains existing conservative completeness logic; balance requires known total and paid.

Existing scopes, sourceAvailable, sourceDigest, canRequest and mutation payload semantics remain unchanged. Finance consumes scopes for authorization, so fallback display lines must never enter that collection. No migration or permission changes. Backend writer owns backend only; frontend writer owns frontend only; primary owns docs and integration. Both preserve initial snapshots in /tmp/lisno-award-simplification-baseline.

## Implementation and review progress

Backend: independent issued-award display validation, additive DTO/OpenAPI and coverage count implemented. Focused writer checks: 20 tests passed and backend typecheck. Frontend: compact disclosure hierarchy, exact work-item selection, read-only identity fallback and stale-dialog guards implemented. Writer checks: 17 awarded-payment tests and 26 inbox/payment-check tests passed; frontend typecheck passed. These counts are provisional focused evidence; final integrated checks follow below.

Independent integrity review compared the baseline and found no confirmed defects. Verified unchanged action scopes, routing/digests and Finance consumption; unknown amounts and work-order boundaries remain intact. Product sources frozen for final verification. Desktop and mobile synthetic real-component screenshots inspected by primary; layout compact with no boxed cards.

### Browser verification
70 assertions passed against real components with synthetic API responses at 1366/768/390 px and coarse-touch mobile. Covered hierarchy and unequal work orders, exact selected work-item request payload, both recipients, unknown/invalid identity fallback, completed state, loading/empty/permission/mismatch, stale draft and refresh failures, keyboard/focus restoration and 44px touch targets. No horizontal overflow or JavaScript errors. Network errors were deliberately injected cases. Screenshots visually inspected by QA and primary. Evidence: `/tmp/lisno-award-simplification-qa/results.json` and screenshots in the same temporary directory. Isolated server/browser stopped. Live authenticated application and live database records were not exercised.

## Final handoff (2026-12-11)

Implemented and verified the approved scope. Awarded payments now use compact Project → Work order → Main Line disclosures. Independent validated issued totals survive unavailable payment setup; missing paid/balance remains explicit. Exact work-item identity is retained for requests; invalid awards and unidentified description fallbacks remain read-only. Full routing/request/Finance controls remain unchanged.

Principal files: `backend/src/services/vendor-payment-requests/issued-award.ts`, vendor projection/service/contracts/OpenAPI and their tests; `frontend/src/features/vendor/VendorAwardPayments.tsx`, `VendorAwardPaymentHierarchy.tsx`, API types, scoped CSS, fixtures and tests. Separate Payment checks and Finance layouts unchanged.

### Final checks
- Backend `npm test -- tests/vendor-issued-award.test.ts tests/vendor-payment-requests.test.ts tests/pmc-payment-allocation.test.ts tests/procurement-payments.test.ts`: 4 files, 12 passed.
- Backend `npm test -- --maxWorkers=1 tests/vendor-payment-requests.replica-set.test.ts tests/pmc-client-payments.replica-set.test.ts tests/procurement-payments.replica-set.test.ts`: 3 files, 51 passed. Initial sandbox attempt could not bind a local Mongo port (EPERM); authorized escalation retry passed.
- Frontend `npm test -- src/features/vendor/VendorAwardPayments.test.tsx src/features/vendor/VendorPaymentRequestInbox.test.tsx src/features/vendor/VendorPaymentChecks.test.tsx src/features/finance/ProcurementPaymentControls.test.tsx src/features/procurement/lifecycle/paymentPanels.test.tsx`: 5 files, 57 passed.
- Both workspaces: `npm run typecheck` and `npm run build` passed.
- `git diff --check` passed; `git status --short` recorded.
- 120 total regression tests, plus 70 browser assertions above.
- All 100 baseline snapshots reconciled: only 12 intended existing target/document paths changed; 88 unrelated files byte-identical. New helper/component/test paths are task-owned.

Logs: `/tmp/lisno-award-final-*.log`; status `/tmp/lisno-award-final-status.txt`. Ignored build outputs: backend/dist, frontend/dist and frontend TypeScript cache. Frontend build retains existing >500 kB chunk warning.

Limits: full repository suites, lint (no script), live authenticated project data and production were not exercised. No dependencies, persistence migrations/backfills, historical record repairs, commits, deployment or external communications. Historical records with genuinely missing payment evidence still show unknown paid/balance and require a separately authorized data correction; no values were invented.
