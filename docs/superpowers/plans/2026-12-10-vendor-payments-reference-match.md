# Vendor Payments reference match implementation plan

Status: Specification and task plan approved; Mode A selected on 10 December 2026. Steps 1–5 complete. Integrated verification passed; implemented locally, not deployed.

Source of truth: [Approved specification](../specs/2026-12-10-vendor-payments-reference-match-design.md).

## Contract and acceptance mapping

Follow image 1's Payments composition with compact typography: 18px headings, 12–14px body/control text, summary values at most 24px, and no wide-screen enlargement. Preserve the existing execution screen and payment workflows.

The approved read extension is optional `search` (trimmed, maximum 200 characters, literal case-insensitive matching against project name, order number or reference) and optional response `summary: { totalAmountPaise, acknowledged, pending }`. Missing/empty search preserves existing behavior. Compute summary from the full authorized list before status/search filters: sum only current pending/acknowledged rows in integer paise; count those exact current statuses. Exclude reversed/unavailable rows from the amount and both counts. Existing status filter semantics stay unchanged, including historical acknowledged timestamps where currently applicable. Search and filters run before pagination and retain current deterministic ordering.

The reference project image becomes a neutral project/order icon because the existing contract has no authorized image. No new image data source, financial commitment, ledger calculation or persistence change is included.

Acceptance groups:

- A: Reference composition, compact typography, responsive/accessibility states.
- B: Correct authorized complete-list summaries, search and pagination.
- C: Read-only details plus unchanged acknowledgement, permissions, evidence and stale-data safeguards.
- D: Backward-compatible optional contracts, existing caller behavior, dirty-work preservation and no production changes.

## 1. Capture baseline and settle shared contract

Owner: primary. No implementation writers until this step finishes.

- Capture `git status --short`, target diffs and copies of applicable untracked targets in a temporary directory. Inspect the current dirty `VendorWorkPage.tsx` and its test before assigning them.
- Reconcile the approved spec with current sources and relevant tests; record the baseline of prior execution/vendor-photo work.
- Confirm frontend helper signature preserves existing callers (append optional search rather than repurpose the current signal argument). Include search in the identity-scoped query key and reset offset on search/status changes.
- Inspect current native consumers. Initial repository search finds no native vendor-payment-checks consumer; do not change native sources unless a direct dependency is discovered.
- Confirm the OpenAPI summary property remains optional; missing summaries render Unavailable rather than fabricated zero.

Acceptance: D. Primary owns this plan, shared frontend API types/helper and final integration.

## 2. Backend read support and regression coverage

Owner: backend slice. Depends on step 1; may run alongside step 3 in Mode A.

Owned files:

- `backend/src/contracts/vendor-payment-checks.ts`
- `backend/src/domain/vendor-payment-checks.ts`
- `backend/src/services/vendor-payment-checks.service.ts` (list path only)
- `backend/src/openapi/vendor-payment-checks.ts`
- `backend/tests/vendor-payment-checks.replica-set.test.ts`
- `backend/tests/vendor-payment-checks.test.ts` (new focused validation/contract test file if needed)

Work:

- Add the optional search query and summary response shape, with bounded literal matching and deterministic filtering before slicing.
- Compute aggregates after existing vendor/source authorization within the existing transaction, retaining source+ID row identities. Do not change route-operation authorization, acknowledgement logic, evidence access, models or indexes.
- Cover mixed PMC/Lisno receipts, unequal values, multiple vendors, more than 20 rows, pending/acknowledged/reversed/unavailable statuses, and reversed rows retaining historical acknowledgement dates.
- Assert summaries remain stable across search/status/page changes; matches beyond page one are found; literal metacharacters are not treated as regex; invalid/oversized query inputs are rejected.
- Check omitted search retains existing results and optional summary is accurately documented.

Acceptance: B, D. Escalate contract disagreements to primary before editing another owner's files.

## 3. Vendor Payments presentation and interactions

Owner: frontend slice. Depends on step 1; may run alongside step 2 using the settled additive contract.

Owned files:

- `frontend/src/features/vendor/VendorPaymentChecks.tsx`
- `frontend/src/features/vendor/vendorPaymentChecks.css`
- `frontend/src/features/vendor/VendorPaymentChecks.test.tsx`
- `frontend/src/features/vendor/VendorWorkPage.tsx`
- `frontend/src/features/vendor/VendorWorkPage.test.tsx`
- `frontend/src/features/vendor/VendorExecutionIcon.tsx` (add only required inline SVG variants; preserve existing variants)

Primary-owned dependency:

- `frontend/src/features/vendor/vendorPaymentChecksApi.ts`: optional summary type and compatible optional search parameter.

Work:

- Add a Payments-specific disclosure class/header, payment icon and appropriate expanded state treatment without changing other disclosures.
- Build the compact introduction/three-summary layout, then the search, Show filter and outlined Refresh Payments toolbar. Use actual aggregate data and distinct loading/unavailable states.
- Render six columns with reference-aligned metadata, milestone/status badges, neutral project/order icon, transaction evidence and separate Action column.
- Add read-only View Details for existing payment metadata/milestones/evidence. Keep an eligible pending payment's explicit acknowledgement confirmation flow. Read-only rows never gain acknowledgement controls.
- Bind details to source+ID and current query data. Failed refresh, lost access, mismatched vendor, changed data and missing current rows must block protected actions and evidence. Close/reset details appropriately on identity changes.
- Preserve the current acknowledgement idempotency/version arguments, stale conflict behavior, explicit receipt checkbox and invalidation of both payment and PMC queries.
- Preserve selected-dialog filter/page safeguards. Add filtered count and page count with correct zero/singular/plural handling and bounded Previous/Next controls.
- Use scoped CSS, compact type and practical controls; no global restyling, new dependencies, stock imagery, animations or oversized desktop spacing. Wrap summaries/toolbar and provide table-region scrolling on narrow screens.
- Extend rendered tests for summary states, search/offset reset, separate columns/actions, read-only details, evidence permissions/cleanup, accessibility labels, errors and existing payment safeguards.

Acceptance: A, B frontend behavior, C, D. Existing page changes are assigned only after step 1 baseline review. Do not edit execution workspace, work-update forms or other dirty files.

## 4. Integration and integrity review

Owner: primary. Depends on backend and frontend writers finishing.

- Verify request/query-key alignment, optional response fallback, full-list summary definitions, response freshness and pagination behavior.
- Inspect incremental diffs against baseline; confirm no earlier work overwritten and no unrelated refactoring.
- Check read-only detail behavior cannot bypass acknowledgement permissions or display stale protected evidence after failed refresh/access loss.
- Confirm report/upload workflows and the compact execution screen remain unchanged.
- In Mode A, use a read-only integrity reviewer after integration, resolve findings, then hand off final verification. In Mode B, primary performs equivalent sequential review.

Acceptance: B, C, D. Keep only one parent phase active; no shared-path concurrent writers.

## 5. Verification and visual acceptance

Owner: final verification slice after all writers stop; primary owns visual comparison.

Backend (from `backend/`):

```text
npm test -- tests/vendor-payment-checks.test.ts
npm test -- tests/vendor-payment-checks.replica-set.test.ts
npm run typecheck
npm run build
```

Run the first command only if that focused test file is created; record the actual command used. Replica-set tests use an isolated temporary test database, never live records. Include relevant OpenAPI checks if not covered by the focused tests.

Frontend (from `frontend/`):

```text
npm test -- src/features/vendor/VendorPaymentChecks.test.tsx src/features/vendor/VendorWorkPage.test.tsx src/features/vendor/VendorExecutionSummary.test.tsx src/features/execution/ExecutionWorkspace.test.tsx
npm run typecheck
npm run build
```

Browser acceptance with synthetic data and actual components:

- Inspect screenshots at 390, 768, 1440 and 2792px. Compare the same content density to image 1 while retaining compact text and gaps. Check no page overflow, readable financial values, long labels and all columns reachable.
- Exercise disclosure by keyboard, search, status filtering, refresh, pagination, View Details, protected receipt viewing and the explicit pending acknowledgement flow against mocks only.
- Check loading, no results, API error, denied access and missing summary. Verify no application console errors and appropriate focus behavior.
- Use at least two unequal project amounts and different vendor fixtures in test coverage; ensure summaries are not page totals or other-vendor data.
- Native sources are unchanged unless a direct consumer requires adjustment; if changed, run relevant native tests/typecheck and report pre-existing failures separately.
- Finish `git diff --check`, `git status --short` and preservation review. Remove only task-created temporary browser fixtures/screenshots, stop task servers and record exact test counts, warnings, unrun checks and remaining limitations. No lint claim: repository has no lint script.

Acceptance: A–D. Report evidence in this document after implementation.

## Dependencies, execution modes and rollout

Sequence: baseline/contract → backend and frontend slices → integration/integrity review → final verification. Backend and frontend are independent only after primary settles the shared frontend API contract. Primary owns shared files and coordinates any contract change. Every agent must preserve other writers' work and remain inside its assigned boundary.

This plan does not begin implementation. After plan approval, request the repository execution-mode choice once. Mode A uses native subagents for the two non-overlapping implementation slices and sequential review/verification. Mode B performs the same work inline.

No database/index migration, configuration change or dependency installation is planned. Future deployment must deliver additive backend read support before new frontend search controls; deployment itself is not authorized. Rollback restores only this task's incremental changes to the captured baseline. No commit, push, seed, production mutation or customer communication.

## Remaining decisions and blockers

The approved specification resolves the summary scope and neutral project icon. No new business decision or technical blocker is currently identified. Task-plan approval and execution-mode selection remain the repository's required gates.


## Implementation evidence

Implemented the compact reference composition in the Payments disclosure, summary tiles, search/filter toolbar, six-column table, status/milestone badges, read-only details and pagination footer. Project imagery uses the approved neutral icon. The existing acknowledgement confirmation and authenticated receipt access remain separate from read-only details. Backend changes are limited to the additive read contract, validation, full authorized-list summary and literal search before pagination.

Integrity review confirmed aggregate ownership/status semantics, optional contracts, search ordering and receipt/acknowledgement protections. It identified an out-of-range page after results shrink; the fix waits for a settled successful matching-offset response with no open dialog before returning to the last valid page. A regression covers acknowledging the sole pending row on page two. No remaining integrity findings.

Verification evidence:

- Backend: `npm test -- tests/vendor-payment-checks.test.ts` passed 4 tests; `npm test -- tests/vendor-payment-checks.replica-set.test.ts` passed 6 tests against an isolated temporary replica set. `npm run typecheck` and `npm run build` passed. Coverage includes unequal PMC/Lisno amounts, multiple vendors, more than 20 receipts, unavailable rows and reversed rows with historical acknowledgement timestamps.
- Frontend integrated focused command from step 5 passed 70 tests across four files. Final typecheck initially identified an unsupported test locator option; it was replaced with an anchored accessible-name expression. No product behavior changed in that correction. Final rerun results are recorded below.
- Browser QA used actual components with synthetic APIs at 390, 768, 1440 and 2792px. Screenshots were inspected. Heading 18px, table/body 13px, summary 22px mobile/24px elsewhere; no page overflow. Action fit, mobile filter readability and a large formatted amount were checked. Search, empty state, status filtering, full-list summaries, keyboard disclosure, read-only details, protected blob receipt preview, explicit acknowledgement, missing summary, failed refresh and page recovery after shrinking results passed. No application console errors remained.
- Prior dirty/untracked baseline files outside the assigned overlap paths were byte-compared with no unexpected changes. Assigned page/icon changes were reviewed incrementally. Task fixtures, screenshots and browser logs were removed; task browser/server stopped. Diagnostic logs and baseline copies remain under `/tmp/lisno-payments-*`.

No full repository suite or native build was run; no native payment consumer was found and native sources were unchanged by this task. There is no lint script. No dependency, configuration, database schema/index or migration change was made. No production mutation, deployment, commit, push or customer communication occurred. Backend read support must precede the new frontend controls in a future authorized deployment.

Final verification: frontend `npm run typecheck` and `npm run build` passed. After the test-only correction, `npm test -- src/features/vendor/VendorPaymentChecks.test.tsx` passed all 18 payment tests; the integrated four-file run passed 70 tests. Vite retains its large-chunk warning (main bundle approximately 4,323kB); bundle optimization was outside this scoped change. Final `git diff --check` passed, temporary QA artifacts are absent, and unrelated baseline preservation checks passed.
