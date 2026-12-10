# Compact Main Line payment panels: task plan

Status: specification and task plan approved in conversation; Mode A selected. Implementation, independent integrity review and final integrated verification complete.

## Scope and ownership

Deliver only the Client Payments to Lisno refinement: compact project total/balance, expandable Main Line amounts, and accurate source-linked new receipts. Preserve existing awarded-work eligibility, project history, Finance review, success feedback and direct-vendor PMC flows.

Primary owns the shared financial/API contract, integration, documentation and acceptance decisions. Backend owner owns receipt persistence, domain/service calculations, route validation and backend tests. Frontend owner owns Client payment presentation, API types, scoped CSS and frontend tests. Primary owns OpenAPI coordination unless explicitly assigned to the backend owner. No overlapping writers; existing dirty changes must be understood and preserved before assignment.

## 1. Capture baseline and settle allocation contract

Dependencies: approved plan and execution choice. Owner: primary; read-only audits may be delegated only in Mode A.

- Record current dirty paths and relevant per-file diffs. Re-run focused payment tests to distinguish existing failures from regressions.
- Trace all receipt submit consumers, route-operation registry/OpenAPI inventory, receipt identity/hash, deduplication, agreement evidence, review and Finance ledger paths. Keep the current five multipart fields in view: `signoff-payments.ts` currently sets `maxFields: 5`; any added allocation fields require matching upload limits and strict validation.
- Settle one shared allocation identity containing approved estimate ID/version/review-round ID and source-line key. Derive Main Line identity server-side. Preserve project scoping and the approved source; names are never join keys.
- Specify DTOs for source rows, Main Line summaries, allocated verified/pending totals, unallocated history, nullable paid/balance display values, current capacity and explicit project adjustments. Keep Designer's restricted receipt-presence response unchanged.
- Distinguish selected source capacity from aggregate Main Line capacity. For a multi-room Main Line, the form uses the selected source cap; its Main Line header aggregates source amounts and applies the shared project cap once.
- Treat allocated receipts that cannot be matched to the current immutable source as unmatched historical reservations, not receipts for a similarly named current line. Retain their original allocation in history, reserve their amounts globally, and expose attribution uncertainty.
- Reconcile positive round-off residuals with source-only submission. Follow the approved default: display unsupported project adjustments separately and leave them unavailable; do not attach them to a line. Negative adjustments continue to cap project collection. Any proposed alternative requires a specification decision before coding.

Acceptance: specification financial invariants and assumptions are mapped to an explicit contract; no new unresolved product decision. Keep only one parent task in progress.

## 2. Implement receipt allocation and backend summaries

Depends on task 1. Owner: backend writer.

Affected areas: `backend/src/models/ClientSignoffPaymentReceipt.ts`, `backend/src/contracts/awarded-payment-eligibility.ts`, `backend/src/domain/awarded-payment-eligibility.ts`, `backend/src/services/awarded-payment-eligibility.service.ts`, `backend/src/services/signoff-payments.service.ts`; a small pure summary helper only if needed.

- Add optional immutable persisted allocation fields for legacy compatibility. Require valid scope for new writes at the service boundary; keep no-allocation legacy replay possible before enforcing the new-write requirement.
- Calculate verified/pending allocation totals per exact approved source, approved balances and remaining awarded capacity in integer paise. Group by stable Main Line ID, retaining distinct legacy source identities. Preserve the existing approved customer pricing and PMC fee-only calculation.
- Project capacity includes all verified/pending receipts. Source capacity subtracts only matched source allocations; cap each offered submission by project capacity. Do not subtract unallocated receipts from every source or sum individually project-capped maxima.
- When unallocated/unmatched verified money prevents complete attribution, expose paid/balance as unavailable with an attribution state, plus known allocated totals. Do not substitute zero. Unallocated pending money reserves project capacity and remains visible separately.
- Include the full allocation tuple in the new receipt identity and audit evidence. Preserve the exact legacy hash path only for exact unscoped accepted replays; an allocation-bearing request must not return a legacy unallocated receipt as if allocated. Existing duplicate transaction/file checks must prevent resubmitting the same money against another line.
- Under the existing authorization and project epoch transaction fences, recheck selected source identity, effective award, source cap and project cap before persistence. Maintain upload compensation and ambiguous-commit handling.
- Keep historical verify/reject, immutable receipt attribution, ledger posting and replay unchanged in meaning. Review changes reserve/release the same project totals and update line summaries through receipt status.

Acceptance: accurate Main Line paid/balance/capacity, immutable attribution, historical compatibility, concurrency and source/permission invariants.

## 3. Wire and validate the HTTP/API contract

Depends on task 2 contract; may be implemented with task 2 by the same owner. Backend owns route/model integration; primary coordinates OpenAPI.

- Extend strict multipart submission validation and `maxFields` for the exact allocation representation chosen in task 1. Accept absence at parsing only to support exact legacy replay; reject new unscoped submissions with a clear selection/refresh error in the service.
- Update receipt/read DTOs, OpenAPI request/response shapes and contract tests. Do not expand route authorization. Check registry/inventory consistency for any route signature change; prefer existing endpoints.
- Add route-level coverage for real multipart parsing, field limits, malformed allocation, missing allocation on a new request and accepted legacy replay. Unit-testing the service alone does not verify the upload middleware boundary.

Acceptance: all clients and server shapes agree; old stored records remain readable; old clients cannot create newly unallocated receipts.

## 4. Build the compact Client payment panels

Depends on task 1's settled DTO; can proceed alongside tasks 2–3 in Mode A against explicit fixtures. Owner: frontend writer.

Affected areas: `frontend/src/features/workflow/SignoffPaymentPanel.tsx`, `designSignoffEvidenceApi.ts`, `signoffEvidence.css`, `frontend/src/features/client/ClientPaymentPanels.tsx` only where its wrapper/copy needs refinement, and relevant tests. Extract a bounded Client-only child component if needed to keep staff presentation stable.

- Render one top summary strip: Total project amount (to Lisno), Balance to Lisno, and pending only when nonzero. Keep project recipient semantics explicit.
- Replace the Client awarded table with initially collapsed Main Line disclosures, using stable backend keys. Collapsed summary contains name and concise total/balance. Expanded body contains Total amount, Paid, Balance and Next payment amount; conditional pending/source/order details; scoped receipt form and receipt history.
- For multiple source/room rows, use a clearly labeled source selector inside the expanded panel. Reset or revalidate entered amounts when source/capacity changes; never silently reuse a prior allocation after switching lines. Agreement acceptance remains project-scoped and is not duplicated per panel unnecessarily.
- Use backend values exclusively for finance. Show Not allocated when required, one shared explanation and a compact project-history disclosure for legacy/unmatched receipts. Avoid repeated breakdown blocks; retain exceptional adjustments and recipient detail in a small disclosure.
- Match Vendor density: 14px headings, 12–13px content, 18px project values, 6–10px spacing, thin borders, existing colors/tokens, no decorative cards, shadows or animation. Scope CSS to this Client payment presentation.
- Preserve disabled/loading/error/stale states, permissions, upload controls, Finance review and success effects. Missing allocation DTOs fail closed. Refresh project and line data after all relevant mutations; retain award/focus invalidation already in place.
- Native or equivalent accessible disclosures support Enter/Space, focus visibility and readable names. Mobile values use two columns, forms stack, and long labels/amounts wrap without page overflow.

Acceptance: specification UX requirements 1–10, including compact styling, required content only and truthful historical states.

## 5. Reconciliation tests and integration review

Depends on tasks 2–4. Primary integrates; independent integrity reviewer in Mode A, equivalent inline review in Mode B.

- Backend tests: at least two unequal Main Lines, multiple room rows under one Main Line, duplicate names with different IDs, two unequal projects/clients, partial/full awards, mixed PMC/Non-PMC, GST, positive/negative round-off, excluded addenda and zero-value placeholders.
- Receipt tests: pending → verified/rejected, source selection and reload, duplicate evidence across allocations, exact legacy/new replay, missing scope, unknown/stale/cross-project/version mismatch, legacy and unmatched historical money, and historical Finance review.
- Replica tests: concurrent same-source submissions, different-source submissions sharing a constrained project cap, receipt versus award-revision reduction, and decision/submission races. Check committed receipt/audit counts and orphan-file cleanup for rejected attempts.
- Frontend tests: initial collapsed panels, stable grouping, four values and project summary, source selection changes request/cap, unallocated display, compact history, pending/rejected updates, unavailable/error/permission states and 409 refresh. Keep existing staff and milestone regression coverage.
- Review the final contract and full diff for incorrect allocation, double-counted project reservations, leaks, legacy hash changes, query invalidation gaps and unrelated styling changes. Resolve confirmed findings before final verification.

Acceptance: all specification acceptance criteria have direct evidence; no unresolved material finance or authorization finding.

## 6. Final verification and handoff

Depends on task 5 and all writers finishing. Mode A uses verification_runner; Mode B verifies inline.

- Backend focused: `npm test -- tests/awarded-payment-eligibility.test.ts tests/signoff-payments.replica-set.test.ts tests/signoff-payment-breakdown.test.ts tests/signoff-payment-breakdown-openapi.test.ts`, plus the actual new allocation/HTTP suites added in tasks 2–3.
- Frontend focused: `npm test -- src/features/workflow/SignoffPaymentPanel.test.tsx src/features/client/ClientPaymentPanels.test.tsx src/features/client/ClientProject.test.tsx`, plus extracted-component tests and relevant milestone/cache tests where affected.
- Run backend and frontend `npm run typecheck` and `npm run build`. Broaden focused tests when the final contract affects additional consumers; do not claim lint because no lint script exists.
- Render actual components at 1366px, 768px and 390px with synthetic data; inspect screenshots and exercise expansion, keyboard/source selection, receipt submission/rejection, long text, unallocated history, no-award/partial-award and error states. Prefer available real authenticated local integration without mutating real financial records; explicitly report any harness-only limitation.
- Run `git diff --check` and `git status --short`; preserve all preexisting unrelated work. Record exact results, warnings, unrun checks and temporary artifacts in this plan. No migration/backfill, seed, commit, push, deployment or live financial mutation.

## Execution mode and parallel boundaries

After this plan is approved, request the repository's A/B execution choice. No implementation before the user selects a mode. In Mode A, independent read-only allocation/replay and UX/consumer audits can run first; then backend and frontend writers can proceed on disjoint files after primary settles the DTO. OpenAPI has one explicit owner. Final integrity review and integrated verification run after writers finish, in that order. In Mode B all implementation/review/verification stays inline. Do not inherit the previous task's Mode A choice for this new task.

## Settled execution contract
- Baseline: backend3 files22 tests; frontend3 files47 tests passed. Initial dirty paths and target diff stored under `/tmp/lisno-main-line-panels/`; existing untracked eligibility sources copied there before writers.
- Use additive `mainLinePayments` alongside existing eligibility, preserving staff awarded-only rows. Shared allocation/projection contract is `backend/src/contracts/main-line-payments.ts`. All approved sources feed group totals, including unawarded room entries; customer pricing must be shared with existing eligibility calculation.
- Receipt DTO adds nullable allocation tuple; new multipart `allocation` is strict JSON with estimate ID/version/review round/source key. Six fields allowed. Missing tuple permits exact legacy replay only; allocated requests use versioned hash with no legacy fallback. Main Line names/IDs derive from approved source.
- Source next amount is min(raw source capacity, global capacity); group next amount is min(sum raw source capacities, global capacity). Unmatched historical allocations reserve globally and cannot be guessed onto current rows. Unknown verified attribution gives null paid/balance and keeps known allocated subtotal.
- Project round-off/additional charges retain project-level display; unsupported residuals stay unavailable, never silently allocated. No migration, dependency, permission change or live mutation.

### Implementation ownership record
- Backend writer owns receipt model, route, service, shared approved-source extraction and new main-line summary helper/tests. Frontend writer owns Client-only presentation and scoped CSS, API mirror and focused tests. Primary owns `main-line-payments.ts` contract, OpenAPI request/response shapes and contract regression.
- Browser QA runs an actual-component temporary Vite harness with synthetic API/auth at port4202; no real payment or award mutations.
- OpenAPI focused check after additive contract: `cd backend && npm test -- tests/signoff-payment-breakdown-openapi.test.ts` passed2 tests. New route request uses JSON allocation sixth field; response keeps Designer presence-only and documents null attribution.

### Writer and rendered verification
- Backend writer:33 focused tests passed (20 replica/HTTP,7 awarded eligibility,6 Main Line summary); typecheck and diff hygiene passed. New multipart coverage exercises the real router/upload parser, malformed and absent allocations, accepted allocation and legacy replay.
- Frontend writer:54 tests passed across SignoffPaymentPanel, ClientPaymentPanels and ClientProject; typecheck and diff hygiene passed. Staff review/success effects preserved.
- Browser command: `node /tmp/lisno-main-line-panels/qa/run.mjs`. Final40 checks passed at1366px,768px,390px and coarse-pointer mobile. Actual payment component and API client exercised with synthetic auth/network; no live financial writes. Covered collapsed disclosures, same-name separate groups/history, explicit room selection, source cap and draft reset, allocation multipart submission, keyboard/calendar Escape and focus, old unallocated history, missing/noaward/residual states,409 refresh, retry and long-name overflow. No JavaScript errors.
- Primary inspected collapsed desktop and expanded desktop/mobile screenshots. Bounded visual findings fixed before final run: desktop input alignment, inherited download-button shadows, mobile disclosure marker alignment. Artifacts under `/tmp/lisno-main-line-panels/qa/`; browser and server closed. This is component-level browser validation, not full authenticated route/backend integration.

### Independent integrity review
No confirmed defects found after writers finished. Reviewed immutable full-tuple attribution, legacy/new replay separation, duplicate evidence, scoped source/group/global limits, pending and historical reservations, transaction fences, storage cleanup, audit identity, Finance review, strict multipart contract, stale Client handling and regression coverage. Shared approved-price extraction preserves earlier financial behavior. Final integrated tests/builds remain the handoff gate. Positive project-adjustment residuals stay unavailable through source-scoped forms as approved; no migration or inferred allocation is introduced.

### Final integrated verification results
All commands exited0 after the final product changes:

- Backend: `npm test -- tests/main-line-payments.test.ts tests/awarded-payment-eligibility.test.ts tests/signoff-payments.replica-set.test.ts tests/signoff-payment-breakdown.test.ts tests/signoff-payment-breakdown-openapi.test.ts tests/procurement-dashboard.replica-set.test.ts tests/collaborative-finance-issue.replica-set.test.ts` —7 files,59 tests passed, including replica/HTTP and legacy Finance/procurement consumers.
- Frontend: `npm test -- src/features/workflow/SignoffPaymentPanel.test.tsx src/features/client/ClientPaymentPanels.test.tsx src/features/client/ClientProject.test.tsx src/components/feedback/MilestoneFeedback.test.tsx src/components/feedback/MilestoneViewport.test.tsx src/components/feedback/MilestoneOverlay.test.tsx src/features/procurement/procurementLifecycleQueries.test.ts` —7 files,76 tests passed.
- Backend and frontend, each: `npm run typecheck && npm run build` —passed. Frontend build warns about chunks exceeding500kB; no new dependencies were added.
- Repository: `git diff --check`, `git status --short` and `git check-ignore backend/dist frontend/dist frontend/node_modules/.tmp` —passed. Existing unrelated dirty work preserved. Build/cache outputs are ignored.
- Limits: full suites, OCR, migrations and full live authenticated browser integration were not run. The separate40-check browser run used actual components/API client with synthetic auth/network. No lint script exists. No seeds, backfills, dependency changes, live financial mutations, commits, pushes or deployment.

Outcome: compact Client project summary and expandable Main Line panels, accurate new receipt attribution with source/project capacity enforcement, explicit historical attribution limits, preserved staff review and milestone effects. Historical receipts were not backfilled; unsupported positive project-adjustment residuals remain separately displayed and unavailable through source-scoped forms.
