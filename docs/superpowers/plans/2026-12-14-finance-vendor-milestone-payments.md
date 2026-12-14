# Finance vendor milestone payments: task plan

Date: 2026-12-14
Status: Implemented; final verification recorded below
Approved specification: [Finance vendor milestone payments](../specs/2026-12-14-finance-vendor-milestone-payments-design.md)

The user approved the specification and plan, then selected Mode A. Keep one parent task in progress.

## Contract and ownership

Extend the existing payment workspace and ledger. Finance Head uses Finance endpoints; Super Admin uses admin endpoints under the real actor ID. Preserve issuance, authorization, certification, invoice, evidence, retention, idempotency and balance checks. Approval never transfers money or automatically records payment.

The primary owns product interpretation, contract coordination, shared files, integration and these documents. Capture initial dirty paths and target diffs before writers: earlier onboarding, reviewer-selection and Super Admin approval work must be preserved.

## Task 1: Freeze source, routes and navigation

Owner: Primary. Dependency: execution authorized.

- Trace issued order → immutable award revision → payment source → projection → web/mobile consumers. Confirm the canonical saved milestone basis points and existing amount-rounding behavior.
- `backend/src/contracts/procurement-payments.ts` currently exposes milestone gross but no percentage. Define a source-backed `basisPoints: number | null` on the payment milestone response if no equivalent field exists; null means historical percentage unavailable. Do not derive percentages from rounded amounts or default schedules.
- Confirm the percentage comes from the same issued revision as milestone gross. Preserve source digest compatibility: adding display metadata must not silently invalidate historical command lineage; test any necessary digest impact explicitly.
- Map existing Finance/admin payment route permissions and action sets, including evidence upload/read. Do not relax personal Finance routes or retention separation.
- Determine the existing payment-order deep-link parameter and Finance page location. Link by stable project/order ID and retain selected order through pagination/filtering or explicitly fetch the selected issued order.
- Inventory existing mobile Finance/vendor-payment consumers. Align consumers that already exist; do not introduce an unplanned full native payment workspace. Document any unavailable native journey as a limitation and leave existing contracts compatible.
- Freeze baseline examples: ₹3,71,700 with 20/15/25/25/15; a different saved schedule; an unequal second project and uneven paise rounding; historical missing percentage.

Acceptance: AC1–AC7 source/permission matrix and fixtures. Shared contract decisions are settled before parallel writers.

## Task 2: Implement bounded slices

Dependency: Task 1. In Mode A, these slices may run concurrently after explicit non-overlapping ownership is assigned. In Mode B, implement inline in dependency order.

### 2A. Backend source and projection

Owner: Backend writer.

Owned: `backend/src/contracts/procurement-payments.ts`, `backend/src/services/procurement-payments/source.ts`, `projection.ts`, and relevant procurement-payment unit/replica tests. Other payment service or OpenAPI files only after primary assigns them explicitly.

- Carry immutable saved basis points into each projected payment milestone, with explicit null for unavailable historical values. Preserve exact integer-paise amounts and all authorization/balance calculations.
- Reuse existing Finance/admin permissions and server actions; no broadened authority or new ledger.
- Ensure approved/unissued/draft awards cannot be treated as issued payment sources.
- Add focused regressions for schedule lineage, non-default percentages, rounding, unavailable metadata, distinct projects, role access, source/version conflict and current payment limits.
- Verify existing tests cover partial payment, overpayment, concurrent recording/idempotency, evidence and reversal/history. Extend only missing relevant cases rather than duplicating implementation assertions.

Acceptance: AC2–AC6.

### 2B. Finance payment workspace and approval navigation

Owner: Web writer.

Owned: `frontend/src/features/finance/ProcurementPaymentControls.tsx` and its tests; `FinanceProjectPage.tsx` if an anchor/layout change is needed; `frontend/src/features/procurement/lifecycle/PaymentsPanel.tsx`, payment presentation/types/fixtures and `paymentPanels.test.tsx`; `ProcurementBasketApprovalQueue.tsx` and its tests for navigation. Primary assigns the actual API type file before writing it. Preserve existing Super Admin approval changes in those files.

- Show Vendor payments for permitted Finance Head and Super Admin, selecting `finance` or `admin` audience consistently for reads, commands and evidence. Keep existing role-specific actions.
- Add the saved percentage beside each milestone, with explicit unavailable text for null historical metadata. Show contract gross separately from authorized net/remaining amounts.
- Add an accessible action from eligible issued award details to the Finance project/order payment section. Pending approvals and approved/unissued states explain the prerequisite without offering payment recording.
- Preserve payment-order selection across deep linking, list pagination and refresh. Do not silently select another order when the target is missing or inaccessible.
- Reuse existing authorization/record forms and transaction proof requirements. Do not auto-authorize or auto-record payments on navigation or award approval.
- Preserve partial payments, readiness/blockers, loading/error/empty/stale states, unsaved edits and affected query invalidation.
- Add rendered tests for both audiences and exact routes, issued-only navigation, saved schedule display, null percentages, selected order identity, partial-payment balance refresh and inaccessible/missing targets.

Acceptance: AC1–AC7.

### 2C. Existing mobile consumer alignment

Owner: Mobile writer if Task 1 identifies affected consumers; otherwise primary performs a documented compatibility audit.

Ownership: only the specific existing Finance/payment consumers, API types and focused tests identified in Task 1. Do not edit shared web/backend files or build a new mobile payment module without a scope decision.

- Preserve existing milestone display and role-specific API audience behavior; consume the source-backed percentage where an existing payment schedule view exists.
- Update applicable approval-to-payment navigation only when a supported native destination already exists. Do not expose a dead-end or unauthorized route.
- Add focused rendered/contract coverage for any changed native consumer. If none exists, document that web Finance is the available payment-entry journey; verify additive backend response compatibility.

Acceptance: AC1, AC3, AC5, AC7 as applicable.

## Task 3: Integrate and review financial integrity

Owner: Primary; independent integrity reviewer in Mode A after all writers finish.

- Verify percentages, issued gross, authorized net, cash paid and remaining balances share stable order/revision/milestone IDs. Confirm no ratio-derived defaults or amount drift.
- Verify a different project/order cannot be selected or paid through a stale deep link or cache entry.
- Audit Finance/admin route selection, evidence access and actual actor audit. Retain certification and retention separation; do not grant payment authority based only on UI visibility.
- Verify approved/unissued states, missing historical metadata, partial payments, stale source/version, duplicate/concurrent recording and evidence failures.
- Confirm no automatic financial mutations, history rewrites, dependencies or migrations. Resolve findings before final verification.

Acceptance: AC1–AC6.

## Task 4: Verify integrated result and hand off

Owner: Primary; verification runner after review in Mode A. Mode B performs equivalent review and verification inline.

Run scoped checks with bounded workers:

- Backend: `npm test -- tests/procurement-payments.test.ts --maxWorkers=2`.
- Backend replica: `npm test -- tests/procurement-payments.replica-set.test.ts --maxWorkers=1`.
- Frontend: `npm test -- src/features/finance/ProcurementPaymentControls.test.tsx src/features/procurement/lifecycle/paymentPanels.test.tsx src/features/procurement/lifecycle/paymentValues.test.ts src/features/procurement/ProcurementBasketApprovalQueue.test.tsx --maxWorkers=2`.
- Add relevant FinanceProjectPage/deep-link, route authorization and native tests when those paths change. Run replica tests for changed transactional paths; broaden suites only for affected contracts or unresolved risk.
- Backend/frontend: `npm run typecheck` and `npm run build` independently.
- Mobile: `npm run typecheck`; changed native consumer tests with `--runInBand`, and offline Android export if native source changes. Report known unrelated DesignSignoffPanel baseline errors without modifying unrelated code.
- Browser QA with synthetic mocked APIs at desktop and narrow widths: Finance and Super Admin navigation, percentage/amount table, readiness blockers, selected order, recording form/reference/evidence states, keyboard access, overflow and console errors. Do not submit a real payment.
- `git diff --check`, `git status --short`, initial/final dirty-path and ownership reconciliation. Restore only generated tracked logs to captured prior bytes; remove temporary QA harnesses/screenshots and stop test servers.

Acceptance mapping:

| Criterion | Verification |
| --- | --- |
| AC1 | Both roles rendered with correct audience/permissions and endpoint calls |
| AC2 | Draft/pending/unissued/issued state matrix and direct server rejection |
| AC3 | Exact example, non-default/uneven-paise schedule, null historical percentage |
| AC4 | Partial payment, over-limit, duplicate/concurrent, stale-source tests |
| AC5 | Reviewer/invoice/evidence/retention blockers and role restrictions |
| AC6 | Real actor audit/history and unequal-project reconciliation/isolation |
| AC7 | Focused suites, builds, browser checks, mobile compatibility and hygiene |

Final handoff records exact checks/results, affected files, native limitations, known baseline failures, unrun broader checks and generated artifact paths. No bank transfer, live payment recording, migration, seed/backfill, commit, push, deployment or external communication is included.

## Execution ledger

- Task 1 complete. Initial dirty paths/diff captured in `/tmp/lisno-milestone-payments-initial-status.txt` and `/tmp/lisno-milestone-payments-initial.diff`; existing approved work preserved.
- Frozen additive contract: `PaymentMilestone.basisPoints: number | null` from the same immutable award milestone as its amount. `shared/procurement/payments.ts` reexports the backend type, so no duplicate shared schema write is needed.
- Payment-source digest currently hashes milestones. Explicitly exclude only the new display percentage from that historical hash shape to preserve existing authorization/source compatibility.
- Admin payment reads use `procurement.lifecycle.oversight`, writes `procurement.lifecycle.admin_manage`, and existing evidence permissions. Finance personal routes are unchanged.
- Mobile audit found no native consumer of the lifecycle payment DTO or recording endpoints; native Finance has ledger and invoice assessments, not vendor milestone recording. Existing award/package basis-point types remain unchanged. Task 2C is a compatibility audit, with web Finance as the payment-entry journey; no unsupported native link is added.
- Task 2A/2B complete with separate backend/web ownership. Backend targeted tests 17/17 passed; frontend focused tests 43/43 passed, including both role-specific partial-payment/evidence routes and balance refresh.
- Task 3 complete: independent integrity review found no confirmed defects. Task 4 verification results below.
- Primary browser QA used synthetic data with production styles at 1440×1000 and 390×844. Verified saved 20/15/25/25/15 shares and corresponding gross amounts, admin-only payment endpoints, readiness display and Record payment form/reference. Document width stayed 390px; zero browser errors/warnings. No payment submitted. Temporary harness/screenshots removed; QA browser/server stopped.


## Final integrated verification

- Backend `npm test -- tests/procurement-payments.test.ts tests/procurement-payments.replica-set.test.ts --maxWorkers=1`: 17 passed. Initial sandbox listener denial resolved with authorized local-test escalation.
- Frontend `npm test -- src/features/finance/ProcurementPaymentControls.test.tsx src/features/procurement/lifecycle/paymentPanels.test.tsx src/features/procurement/lifecycle/paymentValues.test.ts src/features/procurement/ProcurementBasketApprovalQueue.test.tsx --maxWorkers=2`: 43 passed.
- Total: **60 targeted tests passed**.
- Backend and frontend `npm run typecheck` and `npm run build`: passed. Frontend retains the standard chunk-size advisory.
- Mobile `npm run typecheck`: reports the known unrelated `src/features/design-plans/DesignSignoffPanel.tsx:62` TS7053 missing `awaiting_designer_renders` mapping.
- Primary final `git diff --check`: passed. Verification before/after dirty-path lists matched exactly; previous task edits preserved. Mobile typecheck completed with exit 2 for the baseline error; no verification processes remain pending.

## Handoff and limitations

- Backend payment contract/source/projection and focused tests changed; web Finance payment controls, milestone schedule/fixture, approval navigation and rendered tests changed. No new ledger, payment authorization rule, dependency or migration.
- Finance → project → Vendor payments supports Finance Head and Super Admin through their existing endpoint audiences. Issued award detail links to the exact payment order. Approved/unissued awards show the issuance prerequisite.
- Saved milestone percentages, gross, authorized net, paid and remaining values stay separate. Existing eligibility/evidence/partial-payment and reconciliation checks remain authoritative. Source-digest compatibility is preserved.
- Mobile has no vendor-payment entry workspace; no native source changes or Android export/device test were needed. Use web Finance for payment entry.
- Full repository suites were not rerun. Focused tests cover relevant role, evidence, retention, concurrency and unequal-project payment paths; unchanged route authorization was inspected.
- Ignored build outputs: `backend/dist`, `frontend/dist`. Logs: `/tmp/lisno-milestone-final-*.log`. Temporary browser harness/screenshots removed and QA processes stopped.
- No real payment recorded or transferred, no production mutation, commit, push, migration or deployment performed.
