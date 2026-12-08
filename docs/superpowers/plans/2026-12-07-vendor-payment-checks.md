# Vendor payment checks: implementation plan

Approved specification: [Vendor payment checks](../specs/2026-12-07-vendor-payment-checks-design.md).
Status: approved, Mode A. Implementation, independent integrity review and focused integrated verification completed. Baseline captured at /private/tmp/lisno-vendor-payment-checks-baseline. Backend and frontend slices have disjoint ownership; primary owns authorization/API registry/app wiring and integration.

## 1. Trace payment sources and settle the integration contract
Owner: primary. Capture initial dirty paths and relevant diffs before writers start.
- Trace vendor identity authorization, existing PMC receipt acknowledgements, non-PMC transaction/reversal/correction records, evidence ownership and Finance balance calculations.
- Define the compact vendor-facing payment row, stable source ID/type, payer, amount, milestone allocations, evidence references, acknowledgement and action eligibility.
- Choose the smallest integration with existing vendor/PMC services. Keep one paginated Payment checks experience; do not fetch and merge arbitrarily limited pages in the browser.
- Define narrow vendor read/acknowledgement/file operations and exact request/response shapes before parallel writers begin.
Acceptance: spec criteria 1–5; financial source and permission boundaries explicit.

## 2. Add non-PMC acknowledgement persistence and vendor reads
Owner: backend implementer. Own bounded new vendor-payment contract/domain/model/service/routes/tests and necessary procurement-payment transaction integration. Primary owns shared registries and app wiring.
- Add immutable acknowledgement records linked to original Finance transaction, vendor, project/order and actual actor/time. Unique constraints and idempotency prevent duplicate records.
- Expose only the authenticated vendor's payment information, with authoritative PMC/non-PMC routing and safe evidence metadata.
- Reuse PMC receipts/acknowledgement instead of duplicating their state or financial ledger.
- In a transaction, recheck ownership and payment eligibility against reversal/replacement; synchronize with the established payment mutation concurrency boundary so concurrent reversal cannot create an invalid acknowledgement.
- Preserve prior acknowledgement history when a payment is later reversed. Replacement payments require their own acknowledgement.
- Protect evidence reads by the same vendor and payment association; never expose internal finance documents merely because their IDs are known.
- Keep totals, allocations and existing PMC execution gate unchanged. No new non-PMC execution blocker.
Verification: replica-set tests for two distinct vendors/projects, both payer routes, partial payments, unauthorized reads/files/actions, duplicate/concurrent acknowledgement, reversal/replacement races, immutable history and unchanged Finance balances. Criteria 1–5.

## 3. Build the compact vendor Payment checks interface
Owner: frontend implementer. Own vendor payment screen/components/API/tests and bounded integration into VendorWorkPage. Avoid unrelated execution UI edits.
- Replace the standalone PMC-only payment presentation in Assigned work with the unified Payment checks section.
- Show Client/Lisno payer, project/order/milestone, actual paid amount/date/method/reference, available evidence and pending/acknowledged status.
- Reuse receipt preview/download and confirmation controls where possible. Require explicit confirmation of receipt, then acknowledge the correct source transaction.
- Preserve pending/acknowledged history and server pagination, with loading/empty/error/refresh states. Disable actions during mutation, permission loss or stale data.
- Invalidate affected payment, PMC and existing execution queries after acknowledgement; do not manufacture updated financial totals locally.
- Match compact Lisno styling, accessible labels/keyboard controls, responsive layout and existing screen conventions.
Verification: rendered tests covering both payer labels, evidence access, confirmation, successful/pending/duplicate/error states, permission loss, pagination and query refresh. Desktop/mobile fixture checks. Criteria 1–3 and 6.

## 4. Integrate authorization, API inventory and sources
Owner: primary. Depends on task 1; integrates tasks 2–3.
- Wire service/routes/storage and synchronize route-operation registry, permission contracts, audit actions and OpenAPI.
- Keep acknowledgement personal to the owning vendor; do not grant other roles the vendor action.
- Inspect payment amount boundaries (integer paise), source IDs, cache keys and data exposure across both payment routes.
- Preserve existing Client/Finance/Procurement screens and ensure prior valid acknowledgements remain visible.
Verification: authorization/route inventory tests and cross-consumer PMC/payment regressions. Criteria 1–5.

## 5. Review and final verification
Owner: primary, with independent integrity reviewer then verification runner in Mode A; equivalent sequential checks in Mode B.
- Review final integrated code for financial duplication, identity leakage, unsafe attachment access, races, retries and historical mutations. Fix confirmed findings before final verification.
- Run focused new payment-check suites, existing PMC payment suites and affected Finance/procurement payment reconciliation suites. Use two unequal projects/vendors for reconciliation coverage.
- Run frontend vendor payment/work and PMC regression suites; backend/frontend typechecks and builds; `git diff --check` and status.
- Inspect desktop/mobile fixtures and error/pending states without real payments or mail. Document exact commands/results, limits and temporary artifacts.
Acceptance: all six spec criteria supported; report unrun checks explicitly.

## Dependencies and ownership
Task 1 is sequential. Backend task 2 and frontend task 3 can run in parallel only after the shared contract is fixed. Primary owns task 4 shared files and resolves cross-layer changes. Task 5 starts after writers finish. Keep one parent task active. All writers inspect and preserve existing dirty changes; no overlapping ownership.

Mode A uses native agents for independent slices followed by independent review/verification. Mode B implements inline.

## Rollout boundaries
No deployment, application restart, commit/push, seed, backfill, production mutation or customer communications. Additive acknowledgement records require no historical payment rewrite. No new dependency unless implementation evidence establishes a need. Rollback must preserve immutable acknowledgements and existing payment history.

## Integrated implementation and review
- Vendor Assigned work now includes one Payment checks section for Client/PMC and Lisno/non-PMC payments, with protected evidence and explicit receipt confirmation.
- Non-PMC acknowledgements use a separate immutable record and audit event. An account acknowledgement counter coordinates with existing Finance writes without changing financial amounts or financial CAS versions. PMC acknowledgement and execution rules are reused.
- Personal vendor operations, permission contracts, policy version, app wiring and OpenAPI are synchronized. No dependencies added.
- Independent integrity review found no blocking defects. Ownership, evidence isolation, financial preservation, reversal/replacement races, immutable history and stale UI states were reviewed.
- Browser fixture QA passed at 1440px and 390px: no document overflow, locally scrollable table, keyboard access and explicit confirmation gating. Temporary fixture/server were removed; screenshots: `/private/tmp/vendor-payment-desktop.png`, `/private/tmp/vendor-payment-mobile.png`, `/private/tmp/vendor-payment-mobile-confirm.png`.
- Known limitation: the combined list loads the vendor-scoped history before sorting/pagination. Correct combined pagination is preserved; very large histories may need query optimization later.
- No live payments, external communications, migration, deployment, application restart or commit performed. Browser QA used fixtures rather than live customer payments.

## Final verification evidence
All commands completed successfully on the integrated worktree:
- Backend: `npm test -- tests/vendor-payment-checks.replica-set.test.ts tests/pmc-client-payments.replica-set.test.ts tests/procurement-payments.replica-set.test.ts tests/project-finance.test.ts tests/project-finance-rounding.test.ts tests/pmc-execution-payment-gate.test.ts tests/authorization-policy.test.ts tests/frontend-authorization-contract.test.ts tests/route-operation-registry.test.ts --maxWorkers=2`: 9 files, 171 tests passed.
- Frontend: `npm test -- src/features/vendor/VendorPaymentChecks.test.tsx src/features/vendor/VendorWorkPage.test.tsx src/features/pmc-payments/PmcPaymentsPanel.test.tsx src/api/authorization-contract.test.ts --maxWorkers=1`: 47 passed. After two test-only additions, `npm test -- src/features/vendor/VendorPaymentChecks.test.tsx --maxWorkers=1`: 11 passed; 49 unique tests across the four suites.
- Backend and frontend: `npm run typecheck` and `npm run build` passed.
- `git diff --check` passed. Existing dirty work preserved.
- Frontend build reports large chunks (>500 kB, main JS approximately 4.17 MB). Ignored build outputs: `backend/dist/`, `frontend/dist/` and TypeScript cache.
- Full workspace test suites and live customer-payment workflow were not run. No lint script exists. Rendered interaction tests and desktop/mobile fixture QA cover this UI.

Acceptance evidence: criteria 1–2 are covered by mixed-source pagination, payment amount, preview and acknowledgement tests; criterion 3 by asymmetric vendor/evidence identity tests and personal route registry; criterion 4 by reversal/replacement/concurrency tests; criterion 5 by Finance preservation/reconciliation and PMC execution tests; criterion 6 by rendered state tests and responsive fixture QA.
