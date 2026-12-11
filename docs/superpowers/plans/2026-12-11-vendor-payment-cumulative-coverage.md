# Vendor cumulative paid and balance coverage task plan

Status: approved; Mode A implementation, integrity review, browser verification and final checks complete. Tasks 1–6 complete.

Source of truth: [approved specification](../specs/2026-12-11-vendor-payment-cumulative-coverage-design.md).

## Outcome and fixed boundaries
Show confirmed cumulative paid information and a clearly provisional balance when some work orders have unknown payment history. Preserve current styling and per-order accounting. For the reported example: awarded ₹2,12,652; Paid (confirmed) ₹37,760; Balance (provisional) ₹1,74,892; two orders pending review. These are test examples, never hardcoded UI data.

Existing fully reconciled `paidPaise`/`balancePaise`, per-order projections, source validation and all payment actions remain authoritative and unchanged. Do not replace unknown order payments with zero, use receipt totals as paid totals, allocate cumulative amounts across orders or change historical records.

## Ownership and execution
Primary owns the shared contract, baseline preservation, documentation, integration and final reconciliation. Keep one parent stage in progress.

After the execution-choice gate:
- Mode A: backend and frontend writers can work in parallel only after task 1 freezes the additive contract. Backend owns backend summary/contracts/OpenAPI/tests. Frontend owns summary presentation/types/fixtures/tests and narrowly scoped coverage styles. No overlapping writes. Integrity review follows completed writers; final verification follows fixes.
- Mode B: primary performs all stages inline, including equivalent review and verification.
- Capture fresh dirty-file snapshots; the previous tasks' uncommitted financial and UI work must be preserved. Do not stage, commit, deploy, restart the backend, backfill, seed or mutate live data.

## 1. Establish baseline and freeze display contract
Owner: primary. Depends on execution-mode selection. Acceptance: A1–A4.

- Capture current dirty paths and per-target snapshots, including untracked files, before writers. Inspect the current workspace aggregator, projections, DTO/OpenAPI, summary component, percentage helper and relevant test fixtures.
- Reproduce the mixed-completeness case using a pure/replica fixture and rendered fixture. Record which per-order values are verified and which are unknown.
- Add these summary fields without altering existing fields:
  - `knownPaidPaise: number | null`: checked sum of verified non-null paid metrics, once per distinct work order. Zero is known only when supported by verified order metrics. Null for all-unknown or empty paid coverage.
  - `paidKnownOrderCount: number`: distinct orders with verified paid values.
  - `paidUnknownOrderCount: number`: distinct orders with unknown paid values.
  - `balanceAfterKnownPaymentsPaise: number | null`: complete awarded aggregate minus `knownPaidPaise`, only when both operands are available.
- Preserve existing empty-workspace full-summary semantics and UI empty state; new known/provisional fields may be null with both coverage counts zero.
- Permit a signed, checked integer-paise provisional balance so an overpayment/reconciliation exception is not silently clamped. A negative provisional balance must carry a concise reconciliation explanation in the UI and cannot enable actions or rings.
- Frontend compatibility: absent additive fields never become guessed zero. Existing complete summary values may still render normally; incomplete older responses retain the unavailable state.
- Existing `incompleteOrderCount` remains the overall completeness signal. Paid coverage counts are independent; a missing award amount does not make a verified paid amount unknown.

Deliverable: record this contract and any evidence-based implementation details in this plan before parallel writers. No mutation or projection-completeness changes.

## 2. Add backend coverage aggregation
Owner: backend slice. Depends on task 1. May run alongside task 3 in Mode A. Acceptance: A1–A4.

Affected areas:
- `backend/src/services/vendor-payment-requests.service.ts`
- `backend/src/contracts/vendor-payment-requests.ts`
- `backend/src/openapi/vendor-payment-requests.ts`
- A focused pure summary helper if useful, in the established domain/service boundary.
- Focused summary tests and `backend/tests/vendor-payment-requests.replica-set.test.ts`.

Tasks:
- Extend only the workspace read summary. Derive coverage from existing projected order values, not receipts or a new ledger calculation.
- Retain current all-or-nothing fully reconciled fields and every order's paid/balance/source/milestone/blocker values.
- Count each stable order ID once; do not join by project or Main Line names. Reject conflicting duplicate evidence rather than choosing an arbitrary amount if a reusable helper accepts duplicate rows.
- Use checked integer-paise arithmetic. Do not let a malformed or unsafe numeric value become verified coverage. Preserve established validation/error conventions.
- Derive provisional balance only when the complete awarded aggregate and confirmed subtotal are available; preserve negative reconciliation results explicitly.
- Update contract and OpenAPI consistently, including signed provisional-balance schema and nonnegative integer coverage counts.
- Keep scopes, source digest, request/approval/settlement handlers, authorization and stored models untouched.

Tests:
- Reported four-order fixture with confirmed ₹37,760 and two unknown orders.
- Two unequal projects and multiple orders in one project; no duplicate addition or cross-vendor inclusion.
- Complete metrics, known zero, all unknown, empty workspace, known paid with missing awarded total and negative provisional result.
- Existing reversal/opening/retention/mixed-route scenarios retain their original projected paid values and action behavior.

## 3. Render confirmed and provisional top metrics
Owner: frontend slice. Depends on task 1; final integration depends on task 2. Acceptance: A1–A5.

Affected areas:
- `frontend/src/features/vendor/vendorPaymentRequestsApi.ts`
- `VendorAwardPaymentSummary.tsx`
- `VendorAwardPayments.tsx` only if needed to deduplicate review notices.
- `vendorAwardPaymentPresentation.ts`, fixtures and corresponding tests.
- `vendorPaymentRequests.css` only for compact coverage text.

Tasks:
- Keep normal Total paid/Total balance when those fully reconciled values exist.
- When paid is incomplete and verified paid coverage exists, use backend `knownPaidPaise`, label Paid (confirmed), and show the paid-unknown order count accessibly.
- Use backend `balanceAfterKnownPaymentsPaise` for Balance (provisional) only when complete awarded total is known and paid coverage is incomplete. Add the approved short explanation; never calculate a fallback from paginated receipts or fabricate zero.
- If paid is complete but awarded/balance is unavailable, retain known Total paid and an unavailable balance rather than incorrectly calling paid partial.
- Handle negative provisional balance with a short reconciliation explanation and no percentage ring.
- Suppress rings for incomplete coverage; preserve existing complete-data percentage validation.
- Maintain one concise overall review notice and avoid duplicate long explanations. Keep current fonts, spacing, tiles and responsive hierarchy.
- Preserve project/order/Main Line displays, exact request selection and dialogs. Do not edit Payment checks behavior or Finance consumers.
- Old/missing additive fields must fail closed for the fallback while leaving valid existing complete metrics usable.

Rendered regressions:
- Exact reported numbers and labels; unknown order amounts still show dashes.
- Complete values/rings unchanged; no rings for partial/negative/unknown coverage.
- Known zero, all unknown, missing award total, older response and coverage descriptions.
- Top values unaffected by receipt search/filter or expansion; exact request payloads remain unchanged.

## 4. Integrate and review
Owner: primary; `integrity_reviewer` in Mode A after writers finish. Depends on tasks 2–3. Acceptance: A1–A4.

- Trace each new top value to the backend summary and verified order metrics.
- Check independent paid coverage versus overall completeness, signed arithmetic, uniqueness and null/zero distinctions.
- Confirm fallback never enters action scope, source digest, approval or settlement paths; review shared Finance consumers for accidental changes.
- Check old-response compatibility and incomplete/complete label selection; ensure no misleading completion ring or unqualified total.
- Compare all changes with fresh snapshots; preserve unrelated work and resolve confirmed findings before final checks.

## 5. Final verification
Owner: primary; `verification_runner` in Mode A after review fixes. Depends on task 4. Acceptance: A1–A5.

Start with focused suites; include any new summary-helper suite:
```sh
# backend
npm test -- tests/vendor-payment-requests.test.ts tests/vendor-issued-award.test.ts tests/pmc-payment-allocation.test.ts tests/procurement-payments.test.ts
npm test -- --maxWorkers=1 tests/vendor-payment-requests.replica-set.test.ts tests/pmc-client-payments.replica-set.test.ts tests/procurement-payments.replica-set.test.ts
npm run typecheck
npm run build

# frontend
npm test -- src/features/vendor/VendorAwardPayments.test.tsx src/features/vendor/vendorAwardPaymentPresentation.test.ts src/features/vendor/VendorPaymentChecks.test.tsx src/features/vendor/VendorPaymentRequestInbox.test.tsx
npm run typecheck
npm run build
```
Use serial replica suites to avoid resource contention. Broaden only for changed consumers or unresolved failures. No lint script exists.

Browser checks with real components and synthetic responses at 1366/768/390px:
- Mixed-coverage screenshot example: correct confirmed/provisional figures, short explanations, no misleading rings.
- Complete, zero/all-unknown, missing award and negative reconciliation states.
- Work-order details preserve unknown values and blocked requests; unchanged exact target selection for eligible work.
- Receipt filtering and project expansion do not change cumulative values.
- Accessible coverage labels, focus/keyboard behavior, current compact typography and no page overflow.

Run `git diff --check`, `git status --short` and snapshot reconciliation. Keep screenshots/logs/build outputs ignored or temporary. No live database repair or payment submissions.

## 6. Handoff
Owner: primary. Depends on task 5.

Record affected files, contract and display semantics, exact checks/counts, visual evidence, baseline preservation and limitations. State that pending-review work orders remain unresolved and the provisional figure is not a fully reconciled payable amount. Report unrun checks and warnings. No dependencies, migrations, live changes, backend restarts, commits or deployment are included.

## Frozen implementation contract and baseline
Fresh baseline `/tmp/lisno-payment-coverage-baseline` captures all dirty targets including untracked prior work. Four additive summary fields are frozen exactly as task1: knownPaidPaise (nullable), paidKnownOrderCount, paidUnknownOrderCount, balanceAfterKnownPaymentsPaise (nullable signed integer). Existing full-summary metrics and per-order projections remain unchanged. Empty coverage: knownPaidPaise/balanceAfterKnownPaymentsPaise null, counts0. Backend owns backend only; frontend owns frontend only; primary owns docs/integration. Frontend must runtime-check absent coverage fields for older servers; no numeric fallback guessed from unknown orders. Provisional negative balance retains sign and a reconciliation explanation. No changes to mutation inputs, authority or ledger interpretation.

## Writer verification
Backend coverage helper/contracts/OpenAPI/workspace summary implemented;24 focused tests passed including replica-set integration, backend typecheck and diff hygiene passed. No per-order projection or mutation changes. Frontend summary helper/labels/coverage description implemented;49 focused tests (26 rendered,23 helper) passed, frontend typecheck and diff hygiene passed. Older response fields are optional at the frontend boundary and runtime checked; backend emits all four required additive fields. Primary inspected `/tmp/lisno-payment-coverage-qa/mixed-1366.png` and `mixed-390.png`: exact approved figures visible with confirmed/provisional labels; per-order unknowns remain explicit.

## Final verification and handoff

- Independent integrity review: no confirmed defects. Existing vendor scoping, snapshot transaction, order projections and payment mutations preserved.
- Backend focused command from task 5, plus `tests/vendor-payment-coverage.test.ts`: 18 tests passed across 5 files.
- Serial replica command from task 5: 52 tests passed across 3 files. Initial sandbox port-binding failure was resolved by an authorized retry; the successful run exercised all tests.
- Frontend four-suite command from task 5: 76 tests passed across 4 files. Total integrated regression count: 146 tests.
- Both workspaces: `npm run typecheck` and `npm run build` passed. Frontend build retains the warning for chunks larger than 500 kB. No lint script exists.
- Browser QA: 44 assertions passed (39 state/viewport checks and 5 accessibility/keyboard checks), using synthetic responses and real components at 1366, 768 and 390px. No console errors or page overflow; compact typography unchanged. Mixed, complete, unknown, known-zero, missing-award, negative and older-response cases verified. Receipt filtering and disclosure expansion preserve cumulative values. Isolated browser/server stopped.
- Evidence: `/tmp/lisno-payment-coverage-final-*.log`, `/tmp/lisno-payment-coverage-final-baseline.json`, `/tmp/lisno-payment-coverage-qa/`. Primary visually inspected desktop and mobile mixed-coverage screenshots.
- Snapshot reconciliation: 98 of 111 prior dirty files unchanged; the 13 changed files are the 4 assigned existing backend files, 7 assigned frontend files and this task's specification/plan. Only 2 new files: backend coverage helper and regression tests. `git diff --check` and `git status --short` passed.

The top summary now displays confirmed cumulative paid and provisional remaining balance while preserving unknown work-order values. For the approved fixture, those figures are ₹37,760 and ₹1,74,892. Pending-review history remains unresolved; provisional balance does not authorize payment requests. No dependencies, data migrations, live payment actions, backend restart, commits or deployment performed. Full repository and OCR suites were not run; verification was focused on the affected payment paths.
