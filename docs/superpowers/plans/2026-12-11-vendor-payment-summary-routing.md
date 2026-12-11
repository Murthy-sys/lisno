# Vendor payment summary and routing task plan

Status: approved and executed in Mode A; integrity review resolved and focused verification complete; existing registry-manifest failures documented below.

Source of truth: [approved specification](../specs/2026-12-11-vendor-payment-summary-routing-design.md). User approved the specification on 11 December 2026, including vendor initiation of requests.

## Evidence informing the plan
- VendorPaymentChecks currently summarizes receipts, not awarded work.
- PMC request creation is restricted to Procurement; its service already supplies Client decisions, receipts and acknowledgements.
- `pmc-client-payments/source.ts` classifies issued lines as `client_to_vendor` or `lisno_finance`, and allocates issued milestones. Reuse that authoritative routing rather than frontend mode labels.
- Finance uses `ProcurementPaymentControls` -> shared `PaymentsPanel`, backed by `procurement-payments.service.ts` and `procurement-payments/{source,projection,transactions,history}.ts`.
- Current Finance command schemas allocate transactions by milestone, not by Main Line. Existing PMC `milestoneAllocations` explicitly describe full source scope, not attribution of partial requests/payments. Main Line paid amounts must therefore not be inferred from those snapshots.
- Replica-set test helpers and payment fixtures already exist. Start with those instead of introducing infrastructure.

## Ownership and execution rules
Primary owns shared contracts, permission semantics, financial attribution, integration and this plan. Keep one parent task in progress. Capture current status and relevant per-file diffs before any writer; preserve unrelated work.

Mode A, if selected: independent read-only audits of financial attribution and request authorization can run together. After contract freeze, backend implementation and frontend implementation may run in parallel on disjoint directories. Assign one backend owner for all overlapping PMC/Finance reservation and settlement files. Assign one frontend owner for shared payment UI/API/cache files. Integrity review follows completed writers; final verification follows resolved review findings.

Mode B, if selected: the primary performs the same steps sequentially. No agents before execution-mode selection. Parallel work is optional only where boundaries are independent, never for ceremony.

## Dependency-ordered tasks

### 1. Freeze source, attribution and request contract
Owner: primary; read-only specialists only in approved Mode A.
Dependencies: approved plan and execution mode.
- Trace approved order/revision/Main Line joins, issued milestone allocations, Finance authorization/net/withholding, opening reconciliation, reversals and PMC acknowledgement semantics.
- Define the vendor projection: stable scope IDs, approved total, paid, outstanding, pending receipts, open requests, eligible next amount, recipient, source version/digest and blockers. Define overview aggregation independently of pagination/search.
- Preserve existing receipt-summary fields or explicitly separate the new award summary so historical consumers do not silently change meaning.
- Freeze source-allocation records for new requests and request-linked payments. Preserve unallocated historical amounts at order level; do not spread them across Main Lines by name, proportion or guess. If unresolved history prevents a reliable row balance, show review/unavailable and prevent unsafe requests while retaining authoritative order totals/history.
- Define request states: pending decision, approved, rejected, partially settled and settled; derive payment status from canonical payment records, never write a duplicate ledger. Pending/approved requests reserve eligible amounts; rejection releases; settlement consumes once. A reversal requires reconciliation before further requests where attribution is uncertain.
- Freeze endpoint validation, recipient derivation, permissions, idempotency keys, CAS/fencing and transaction locking shared by all competing request/payment paths. No client-supplied payer override.
Deliverable: documented contract decisions and an acceptance-to-test checklist in this plan before writers start. A material deviation from the approved spec returns to approval; routine field naming does not.
Acceptance: spec requirements 1–10, financial/identity invariants and legacy compatibility are explicit.

### 2. Implement authoritative summaries and request persistence
Owner: backend implementer; backend files only.
Dependencies: task 1.
Affected areas: `contracts/vendor-payment-checks.ts` or a separate vendor payment request contract; `domain/vendor-payment-checks.ts`; new focused request domain/model/service modules where needed; `services/vendor-payment-checks.service.ts`; existing issued-source helpers and Finance/PMC projections.
- List own awarded work even with no receipts; compute paise-safe scoped and aggregate totals from canonical records.
- Add backward-compatible source allocations/origin metadata and indexes for new request records. Preserve legacy PMC requests without fabricating historical authorship or attribution.
- Reuse existing PMC requests for PMC vendor submissions; add a distinct non-PMC request record integrated with Finance rather than pretending Finance is a Client.
- Enforce scope, source freshness, amount bounds, request reservations and replay safety transactionally. Existing Procurement-originated request paths must participate in shared caps where they compete for the same balance.
- Add focused arithmetic/projection tests and replica-set race/replay tests alongside the implementation.
Acceptance: spec requirements 1–6, 9 and historical preservation.

### 3. Connect recipient actions, settlement and permissions
Owner: same backend implementer; primary owns contract review.
Dependencies: task 2.
Affected areas: `services/pmc-client-payments.service.ts`, `services/pmc-client-payments/{access,source}.ts`, `services/procurement-payments.service.ts`, `services/procurement-payments/transactions.ts`, associated routes, app service wiring, `domain/route-operations.ts`, authorization registry and OpenAPI; existing notification mechanisms.
- Add vendor request operations, Finance request listing/decision operations and Procurement read-only listing within existing authorized project scopes.
- Surface PMC requests to the linked Client through existing payment-request reading/decision flows. Preserve existing Client receipts and vendor acknowledgement.
- Connect approved non-PMC requests to existing Finance payment recording, enforcing all existing certification, authorization, evidence, retention and reconciliation gates.
- Link canonical settlements to source allocations without double counting; handle partial settlement and reversal/reconciliation explicitly.
- Enforce Procurement read-only access specifically for vendor-originated requests, including indirect settlement paths; preserve unrelated lifecycle permissions.
- Record actual actors/origin/recipient and deduplicated in-app notifications where supported. Do not send live mail or mutate real records during development.
Acceptance: spec requirements 6–10; no unauthorized direct or indirect action and no bypass of Finance controls.

### 4. Implement compact vendor and recipient UI
Owner: frontend implementer; frontend files only.
Dependencies: task 1 contract freeze; final integration depends on tasks 2–3.
Affected areas: `features/vendor/VendorPaymentChecks.tsx`, its API/CSS/tests or focused extracted components; `features/pmc-payments` request presentation/API; `features/finance/ProcurementPaymentControls.tsx`; shared procurement lifecycle payment panels/API/query invalidation.
- Display approved total, paid and pending balance clearly, with awarded Main Line details and Request next payment. Label receipt counts separately; retain receipt/history and acknowledgement behavior.
- Use compact existing vendor typography and spacing, responsive amounts, keyboard disclosure controls and nonwrapping action labels.
- Show next eligible amount and recipient; submit selected scope/milestone and bounded amount. Explain unawarded, unavailable, not-ready and already-requested states.
- Add Finance request review/settlement entry points and Procurement view-only history/status. Reuse Client request handling for vendor-originated PMC requests.
- Preserve drafts on recoverable failures and refresh stale data after conflicts. Scope cache keys to actor/vendor/project and invalidate every affected local query family after mutations.
- Test loading, empty, errors, stale data, access denial, mixed routes, legacy unavailable attribution and successful submission/decision flows.
Acceptance: spec requirements 1, 5–8, 10 and responsive/accessibility criteria.

### 5. Integrate and review financial integrity
Owner: primary; integrity_reviewer in Mode A after writers finish.
Dependencies: tasks 2–4.
- Review integrated diff and contracts against approved spec, especially customer price versus vendor award, gross/net compatibility, mixed-mode allocations, legacy history, reservation races, origin-specific Procurement denial and actor identity.
- Exercise at least two unequal projects/vendors; ensure summary/detail reconciliation and no cross-scope leakage.
- Resolve every confirmed finding before final verification. Keep payment mutations test-only.
Acceptance: all spec criteria, no unresolved correctness or access findings.

### 6. Final verification and handoff
Owner: primary; verification_runner in Mode A after review fixes.
Dependencies: task 5.
- Backend focused: `npm test -- tests/vendor-payment-checks.test.ts tests/vendor-payment-checks.replica-set.test.ts tests/pmc-client-payments.replica-set.test.ts tests/procurement-payments.test.ts tests/procurement-payments.replica-set.test.ts tests/pmc-payment-allocation.test.ts` plus new request/projection/authorization/notification tests introduced above.
- Frontend focused: `npm test -- src/features/vendor/VendorPaymentChecks.test.tsx src/features/pmc-payments/PmcPaymentsPanel.test.tsx src/features/finance/ProcurementPaymentControls.test.tsx src/features/procurement/lifecycle/paymentPanels.test.tsx` plus extracted request UI tests.
- Both workspaces: `npm run typecheck` and `npm run build`. Broaden to full backend/frontend suites when shared registry/contract changes require it; report exact coverage and any limitations.
- Run replica-set tests for concurrent request submissions, cross-path reservations, payment-versus-request races, idempotent retry, stale source/CAS, partial settlements and reversal reconciliation. Skipped integration tests do not count as passes.
- Browser with synthetic data: desktop/tablet/mobile vendor summary and request, Client PMC decision/receipt, Finance non-PMC decision/settlement entry and Procurement read-only view. Check keyboard names/focus, action labels, error/retry states and console errors. No real payment submission.
- Run `git diff --check` and `git status --short`; report temporary browser artifacts, commands/results and unrun checks. No lint script exists.
- No dependencies anticipated. No seeds, migrations/backfills, commits, pushes, deployment or external messages. If migration becomes necessary, prepare its separate reviewable design and dry-run/rollback evidence before requesting live authorization.
Acceptance: all spec verification criteria traced to results; no claim of completion where required checks remain unverified.

## Execution record
- Specification and task plan approved; user selected Mode A. Parent task 1 (contract freeze) in progress.
- Initial dirty paths are only this task's two untracked documents; product sources clean. Baseline stored in `/tmp/lisno-vendor-payment-routing/initial-status.txt` and `initial.diff`.
- Independent read-only audits completed: financial source/attribution, request permissions/concurrency, and UI host/cache map.
- Settled invariants: reuse `resolvePmcOrderRouting` issued source; preserve Finance gross/net distinction and canonical effectivePaid including openings/reversals. Old full-milestone snapshots are not partial-payment attribution. Uniquely attributable history may be shown; ambiguous amounts stay order-level/unallocated with row review states. New requests select one issued source line/milestone and freeze that identity, enabling exact partial settlement attribution.
- Existing PMC and Finance writers share the order accessAuthorityEpoch fence. New request/decision/settlement paths must use the same fence and protect reservations against old direct-payment paths. Procurement's existing record permission requires origin-specific server guards, not only hidden UI controls.
- Backend ownership assigned to vendor_payments_backend; frontend contract will be frozen before frontend writers start. Primary owns documents/contracts review and integration. No live actions authorized.
- Task 1 contract freeze complete. Parent task 2–4 implementation in progress as one integrated delivery. Exact DTO in `backend/src/contracts/vendor-payment-requests.ts`; separate receipt summary retained. New APIs: vendor workspace GET `/vendor/payment-requests`, vendor create POST `/vendor/projects/:projectId/payment-requests`, recipient GET `/{finance|procurement}/projects/:projectId/vendor-payment-requests`, Finance decision POST `/finance/projects/:projectId/vendor-payment-requests/:requestId/decision`. Existing Finance record takes optional `vendorPaymentRequestId` with one matching milestone allocation. Server derives route and revalidates current amounts under the shared fence.
- Frontend ownership assigned vendor_payments_frontend; temporary rendered QA ownership vendor_payments_browser. No product path overlap. QA uses synthetic data and actual component/CSS imports, not live payment submission.

### Acceptance evidence checklist (pending integrated verification)
| Requirement | Required evidence |
| --- | --- |
| Award totals before receipts; scoped reconciliation | Unequal project/vendor fixtures; overview and row assertions |
| Gross/net and historical lineage | Withholding, opening, reversal, unavailable allocation cases |
| PMC recipient | Vendor create -> Client list/decision -> receipt -> acknowledgement |
| Non-PMC recipient | Vendor create -> Finance list/decision -> request-linked canonical record |
| Procurement view only | Read success; decision denial; record with request denied; omitted-ID bypass denied |
| Identity and routing | Same-project cross-vendor rejection; mixed scope routing; unrelated Client rejection |
| Concurrency and replay | Duplicate replay, key mismatch, parallel requests and legacy payment competition |
| Compatibility | Existing PMC/Finance/vendor acknowledgement focused suites |
| UX | Actual components at 1366/768/390px; keyboard, no wrapping action, stale/error/retry |
| Contract hygiene | Registry/OpenAPI, frontend authorization parity, both typechecks/builds, diff check |
- Primary owns only new `backend/tests/vendor-payment-requests.replica-set.test.ts` for independent end-to-end coverage; backend owner retains all other backend paths. Seven replica-set cases passed: unequal vendor/project summaries, same-project foreign order denial, PMC Client decision/receipt/ack lineage, Finance partial linked settlement and Procurement omission bypass, concurrent request cap/rejection release, mixed-route recipient/receipt separation, competing legacy PMC reservations/stale source, and withheld/unallocated history. Added in-app notification assertions for final rerun.
- Backend/frontend implementation complete; parent task 5 integrity review in progress. Independent reviewer vendor_payment_integrity owns read-only integrated review. Browser found dialog edge spacing and vendor palette inconsistency; frontend corrected these before final browser rerun.
- Primary final 7-case replica run (including Finance in-app notification assertions) passed, 11.43s. No live payments/files used. Existing route-operation normative manifest has nine unrelated baseline omissions; final verifier must distinguish those from this task's five new registrations rather than weaken the test.
- Integrity review found three P2 issues: current routing could hide canonical Finance paid history; completed projects hid approved retained requests; changed Finance authorization was not revalidated for old requests. Backend corrected all three. Contracts now expose `canApprove`, `canReject`, and `availableToRecordPaise`; frontend follows these separately and carries request IDs through payment-history replacements.
- Regression evidence: unavailable-history case first failed (paid0 instead of1000), then passed after correction. A retention test initially used an invalid partial grant; fixture corrected to existing policy requiring the whole authorized remaining milestone. Final ten-case replica-set run passed (14.24s), including all three review scenarios. No financial policy was weakened for the test.
- Integrity re-review confirms all three findings resolved and no further confirmed defect. Parent task 6 final verification in progress. New post-signoff reversed-payment replacement regression brings the primary suite to eleven cases; final verifier will run it with the existing suites.
- Final verifier vendor_payment_final_verify owns test/build evidence only; browser agent reruns actual UI with new decision flags/partial recording cap. Product writers stopped. Frontend focused review checks:27 tests and12 payment-panel tests passed, typecheck/diff hygiene passed.

## Final handoff
- Integrity review: all three confirmed findings corrected and re-reviewed; no remaining confirmed correctness/authorization defect.
- Backend focused integrated verification:209 passed;4 route-operation registry assertions remain failing due to nine pre-existing inspector/follow-up manifest omissions. Those nine route definitions were verified byte-equal to HEAD. The PMC suite initially timed out in test-server hooks under parallel load; isolated rerun passed all26, replacing the skipped run as evidence.
- Independent mounted-route audit: all five new routes have authentication before operation authorization and matching OpenAPI registration.
- Frontend focused integrated verification:132 tests passed across10files.
- Backend and frontend `npm run typecheck` and `npm run build`: passed. Frontend retains existing >500kB chunk warning.
- Rendered verification: `node /tmp/lisno-vendor-payment-routing/qa/run.mjs` passed48checks, zero JavaScript errors, desktop1366/tablet768/mobile390 actual role components with synthetic auth/API. Includes vendor submissions, Client approval/receipt, Finance decisions/linked records, reject-only stale requests, partial retained cap/no-submit on overage, zero-cap action hiding, Procurement read-only, keyboard and unavailable/history states. Targeted axe scan of new vendor section:0violations. Primary inspected desktop/mobile vendor layouts, request modal and retained-cap error screenshot. Browser/preview closed.
- Repository: `git diff --check` passed. Temporary QA and verification evidence under `/tmp/lisno-vendor-payment-routing/`; ignored build/cache outputs remain local. No dependencies, migrations, seeds, backfills, commits, pushes, deployment, real payments or external messages.
- Limits: full backend/frontend suites, OCR and live authenticated production integration were not run. No lint script exists. Historical ambiguous Main Line allocation remains explicitly unavailable for review, while canonical order payment totals are preserved. The unrelated existing registry manifest failures remain unresolved and are not reported as passing.

### Exact integrated commands and logs
Backend working directory:
```sh
npm test -- tests/vendor-payment-requests.test.ts tests/vendor-payment-requests.replica-set.test.ts tests/vendor-payment-checks.test.ts tests/vendor-payment-checks.replica-set.test.ts tests/procurement-payments.test.ts tests/procurement-payments.replica-set.test.ts tests/pmc-client-payments.replica-set.test.ts tests/pmc-payment-notifications.test.ts tests/pmc-payment-notifications.replica-set.test.ts tests/pmc-payment-allocation.test.ts tests/authorization-policy.test.ts tests/frontend-authorization-contract.test.ts tests/route-operation-registry.test.ts tests/notifications.test.ts tests/notifications-mongo.replica-set.test.ts tests/notifications-routes.test.ts
npm test -- tests/pmc-client-payments.replica-set.test.ts
npm run typecheck && npm run build
```
Frontend working directory:
```sh
npm test -- src/features/vendor/VendorAwardPayments.test.tsx src/features/vendor/VendorPaymentRequestInbox.test.tsx src/features/vendor/VendorPaymentChecks.test.tsx src/features/client/ClientPaymentPanels.test.tsx src/features/pmc-payments/PmcPaymentsPanel.test.tsx src/features/finance/ProcurementPaymentControls.test.tsx src/features/procurement/lifecycle/paymentPanels.test.tsx src/features/notifications/notificationApi.test.ts src/features/vendor/VendorWorkPage.test.tsx src/auth/authorization.test.ts
npm run typecheck && npm run build
```
Logs: `/tmp/vendor-payment-final-backend-tests-escalated.log` (183pass,4baseline failures,26hook-skipped), `/tmp/vendor-payment-final-pmc-retry.log` (26pass), `/tmp/vendor-payment-final-frontend-tests.log` (132pass), `/tmp/vendor-payment-final-backend-build.log`, `/tmp/vendor-payment-final-frontend-build.log`. Initial sandbox `listen EPERM` was resolved by allowed local test execution; no test semantics changed. Independent node/tsx audit checked new route mount/guard/OpenAPI2XX conventions and compared baseline definitions to HEAD.

The baseline manifest omits six Inspector operations (task list and project lifecycle/read evidence/read inspections/upload evidence/submit inspections) plus Procurement inspection-schedule escalate/reassign/remind. These cause the four existing normative rows, workflow metadata, mounted manifest and permission-count assertions to fail; this task added only its own five new rows.
