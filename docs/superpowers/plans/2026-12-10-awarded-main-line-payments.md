# Awarded Main Line payment eligibility: task plan

Source of truth: [approved specification](../specs/2026-12-10-awarded-main-line-payments-design.md). Approved in conversation. Task plan approved; Mode A selected. Implementation, independent integrity review and final integrated verification completed.

## Evidence and settled implementation contract
- The current payment read/submit service uses project totals and has no award gate. Existing receipts have no Main Line allocations and must remain unchanged.
- `ProjectPurchaseOrder` uses `approvedRevisionId`, `approvedAt`, `cancelledAt` and status `approved`; it does not have a literal `issued` status. Tender awards separately use `issued` and `issuedPurchaseOrderId`. Eligibility follows the actual issued/approved immutable revision, not a guessed status string or submitted amendment. A pending amendment must not erase the still-valid issued revision.
- `ProjectPurchaseOrderRevision.lines` supplies project/order/estimate provenance, source section/key, UOM and quantity. Tender provenance also supplies Main Line ID. Use the complete project/approved-source/section/line identity; labels cannot join records.
- Order approval, request approval and basket issuance already increment `Project.purchaseOrderApprovalEpoch` inside their transactions. Receipt submission can use this same project write fence before eligibility reads. Audit other award-reducing paths before claiming concurrency coverage.
- `allocateEstimatePayables` allocates recorded customer tax in stable source order. PMC lines carry immutable customer/vendor split evidence. Reuse these values; never use vendor order price, live Configuration or procurement rate overrides to price customer collection.
- Receipt reads in `procurement-dashboard.service.ts` are status evidence. Existing procurement issue readiness must still be traced to rule out a receipt-before-issue cycle. An actual conflicting gate is a stop-and-report condition, not permission to weaken workflow rules.

### Money and quantity rules
Let T be the existing approved Lisno collection total, V verified Lisno receipts, P pending Lisno receipts, and E traceable awarded-scope eligibility. New receipt capacity is `max(0, min(T - V - P, E - V - P))`, all in integer paise. Rejected receipts do not reserve capacity. Existing aggregate balances/history retain their current meaning; expose E and the new capacity separately.

For each approved source line, establish its customer gross Lisno amount C using the existing approved tax/payment split, and approved source quantity Q in the matching unit. Sum only distinct issued coverage proven for that source and scope, clamp quantity q to Q, and calculate `floor(C * q / Q)` using BigInt. Full coverage yields exactly C. Do not count supply and execution as two copies of the same approved customer work; use existing allocation/provenance evidence to establish non-overlapping coverage. Where procurement quantities represent materials instead of customer scope, do not divide unlike quantities: mark that scope unavailable until existing recorded conversion/allocation evidence proves coverage. Never infer conversion from labels.

Round-off remains an explicit project adjustment: do not allocate the same adjustment to every Main Line. Release positive round-off only when all collectible baseline scope is fully eligible; apply the approved total cap at every stage, including negative round-off. On full eligible coverage E must reconcile exactly to T. Additional charges without award-to-source lineage remain excluded with an explanatory unavailable reason; do not distribute them arbitrarily.

No per-line paid/outstanding values may be fabricated from project receipts. Rows show approved and eligible customer amounts; project-level totals show paid, pending and remaining collection capacity.

### Additive DTO shape
Preserve existing totals, receipt DTOs and `canSubmit`. Add an eligibility object with state (`eligible`, `awaiting_award`, `unavailable`), safe reason, awarded eligible paise, available-to-submit paise, explicit round-off contribution, and source-keyed Main Line rows with approved/covered quantity, unit, approved/eligible Lisno paise and safe order references. Missing/incompatible eligibility must fail closed for submission. Do not expose vendor negotiated costs. Exact shared types follow established service/contracts conventions.

## 1. Baseline and source/fence audit
Owner: primary; read-only before writers. Capture initial dirty paths and target diffs, preserving earlier milestone/vendor changes. Run focused current signoff payment tests as baseline.
- Trace canonical approved snapshot resolution and source-line identity construction through procurement source/preparation and immutable order revisions.
- Enumerate direct order, project-request, basket award/issuance, amendment, cancellation and reconciliation paths. Record which changes can reduce eligible coverage and which already write the shared project fence.
- Prove matching-unit quantity conversion and customer amount allocation using real existing fixtures, including mixed PMC lines. Unsupported/ambiguous coverage must be explicit, not a permissive fallback.
- Trace signoff/issue readiness for receipt dependencies. Stop for a specification decision if the approved gate causes a workflow deadlock.

Acceptance: approved spec lineage/concurrency invariants; contract ready for disjoint writers. Only one parent task in progress.

## 2. Implement pure eligibility calculation and Mongo reader
Depends on task1. Owner: backend writer.
Owned area: new bounded eligibility domain/service files and tests; `signoff-payments.service.ts`; shared backend eligibility DTO contract if useful. Keep `.js` relative import suffixes.
- Implement deterministic source/quantity/customer-amount reconciliation according to the contract above, with safe integer validation and BigInt intermediate arithmetic.
- Query non-cancelled issued revisions within the supplied session, honoring latest effective approved revision and explicit tender links. Do not count historical revisions alongside their replacements.
- Return clear per-scope unavailability and aggregate capacity, preserving T/V/P and immutable snapshots. If aggregate computation cannot be trusted, disable new submissions rather than display a guessed amount.
- Integrate read response and `canSubmit`, retaining current client/project/signoff/agreement/role checks. Preserve the Designer's existing restricted receiptSubmitted response.

Acceptance: no-award/one-award/multiple-award/partial-scope results reconcile; same-name or cross-project records cannot join.

## 3. Enforce transactional submission and race protection
Depends on task2. Same backend writer; primary coordinates any order-service writes to avoid overlap.
- Preserve authorization and exact replay semantics. For new receipt submissions, increment the project approval fence before reading eligibility and balances inside the transaction; validate amount against both limits.
- Add the same fence to any identified coverage-reducing transaction lacking it, using existing service conventions. No weaker non-transactional fallback.
- Reject stale/unawarded/excess requests with a specific safe conflict reason; maintain storage compensation so rejected new submissions leave no retained new receipt/file/audit event.
- Preserve verification/rejection of existing receipts and their financial reconciliation. No receipt backfill or per-line allocations.
- Add replica-set races for simultaneous receipts and eligibility changes, plus replay, unauthorized actor and failed storage/transaction compensation.

Acceptance: backend is authoritative even with stale UI or direct API requests.

## 4. Render awarded Main Lines and align API consumers
Depends on task1 contract; frontend may prepare against it in parallel with tasks2–3 in Mode A. Final integration waits for backend.
Owner: frontend writer. Owned paths: `SignoffPaymentPanel.tsx`, `designSignoffEvidenceApi.ts`, relevant payment CSS/tests and `ClientPaymentPanels.tsx` only if required. These may contain prior changes; inspect/preserve diffs first.
- Keep section visible before award with the approved locked message and no editable payment fields. Keep historical receipts readable.
- Show awarded Main Line rows with safe order references and approved eligible customer amounts. Display full approved project total separately from awarded eligible amount and capacity for new receipts; label project-level paid/pending totals accurately.
- Bound entry by backend capacity, but treat backend rejection as authoritative. Missing/error/stale eligibility cannot enable controls. Preserve upload validation, existing agreement gate, permission handling and success effects.
- Make rows responsive and accessible; use intentional table scrolling if needed. Refresh eligibility after relevant award/issue changes using established query invalidations; cross-session changes must refresh on focus/refetch and remain protected at submission.
- Update OpenAPI/shared frontend types and contract tests through primary/backend ownership coordination. No global finance-summary reinterpretation.

Acceptance: user sees only awarded payable scope; unawarded lines never become payable merely because another line was awarded.

## 5. Integrated reconciliation and integrity review
Depends on tasks2–4. Primary integrates; integrity_reviewer in Mode A after writers finish.
- Reconcile read/submit math using at least two unequal Main Lines in two unequal projects, mixed PMC/Non-PMC, partial/split orders, cancelled/unissued awards, pending amendments and negative/positive round-off.
- Verify old receipts reserve global capacity without invented line allocation; full award coverage reconciles to the immutable approved Lisno total.
- Review identity leaks, transaction fences/ordering, races, storage compensation, DTO compatibility, cache updates and workflow prerequisites. Resolve findings before final verification.

## 6. Verification and handoff
Depends on task5. Owner: primary in Mode B; verification_runner in Mode A after integration.
- Backend focused: new eligibility domain/replica-set tests, `signoff-payment-breakdown.test.ts`, `signoff-payment-breakdown-openapi.test.ts`, `signoff-payments.replica-set.test.ts`; relevant order/request/basket-issue replica-set suites for every changed fence path. Extend existing helpers rather than use production data. Report unavailable replica-set tooling as a verification gap.
- Frontend focused: `SignoffPaymentPanel.test.tsx`, `ClientPaymentPanels.test.tsx` if present (otherwise actual owning suite), `ClientProject.test.tsx` and milestone regression affected by payment flow changes.
- Run backend and frontend typecheck/build; broaden test coverage to finance/authorization consumers impacted by final contracts. Run `git diff --check` and `git status --short`; no lint script exists.
- Browser QA with actual components and synthetic API/auth at desktop/390px: locked-before-award, one-of-two awarded, expanded capacity after second award, stale server rejection, old receipt history, error/unavailable data and authorized Finance review. Do not submit real payments or mutate real awards.
- Record exact command/results, allocation examples, transaction race evidence and any unrun checks. Keep temporary screenshots/build/test artifacts ignored/outside tracked source, close QA servers. No migration, seed, backfill, commit,push or deployment.

## Execution boundary and delegation
After plan approval ask A/B mode. In Mode A, independent read-only source/fence and frontend-consumer audits may precede implementation. Primary settles the shared contract; backend and frontend writers then work on disjoint paths. Backend owns all transactional fence edits unless primary explicitly assigns another non-overlapping slice. Writers must preserve others' work and share contract discoveries immediately. Review and final verification are sequential. In Mode B perform all stages inline. No implementation before the user's mode choice.

## Execution audit record
- Initial dirty status and existing payment UI/test diff saved under `/tmp/lisno-awarded-payments/`; prior success effects preserved. Backend baseline3suites16tests (including replica set) passed; frontend baseline2suites29tests passed.
- Independent lineage/fence audits found no receipt-before-issuance cycle. Effective issued coverage follows approvedRevisionId even during pending amendments. Current issued-order cancellation/reconciliation is prohibited; existing approve/request/basket transactions already share purchaseOrderApprovalEpoch. New receipt submissions will join this fence; no additional order-path mutation required by current evidence.
- Scope clarification from actual persistence: scopeType is optional commercial order terms, not customer classification. One same-unit,exact-source issued line is valid without it. Different procurement item IDs/vendor allocation caps do not prove disjoint customer scope; multi-record claims of the same customer source fail closed unless explicit disjointness evidence exists. Do not sum ambiguous quantities. This implements the approved ambiguous-scope safeguard without introducing an allocation schema.
- Agreed DTO stored in backend/contracts/awarded-payment-eligibility.ts and mirrored frontend: state/reason,awardedEligiblePaise,availableToSubmitPaise,roundOffPaise,source-keyed lines with approved/awarded quantity,approved/eligible customer Lisno amounts,and safe order IDs/numbers. Missing DTO fails closed.
- Ownership: award_backend backend calculator/reader/payment service/replica tests; award_frontend payment UI/types/tests plus bounded payment-query invalidations in PMC/procurement refresh paths. Primary owns OpenAPI/shared contract/documents and integrated reconciliation.

### Implementation evidence
- Backend calculator/reader now derives awarded customer capacity from effective approved revisions; receipt submission writes the shared project epoch before reading capacity inside its transaction. No schema migration or additional order mutation path was needed. Known furniture visit fees remain excluded with an explanation; ambiguous overlapping commitments fail closed.
- Frontend shows awarded quantities, approved customer amounts, eligible amounts and order references. Full approved totals are labeled separately from available payment capacity. Missing eligibility locks submission; award mutations invalidate payment data, with mount/focus refresh and authoritative stale-submit rejection. Existing success effects and receipt review/history remain intact.
- Writer verification: backend domain6/6 and replica13/13 tests, backend typecheck/build; frontend80/80 focused payment/client/procurement/cache tests and typecheck. Final integrated runs recorded below when complete.
- Browser command: `node /tmp/lisno-awarded-payments/qa/run.mjs`;51 checks passed at1366px/390px with actual component and synthetic auth/API. Covered locked/missing/unavailable states, unequal awarded scope expansion, historical receipts, keyboard/calendar Escape, mobile table scrolling, native/manual amount limits, stale409 refresh, read retry and Finance review. No JS errors or page overflow. Evidence under `/tmp/lisno-awarded-payments/qa/`; browser/server closed. This is a component harness, not full authenticated route/backend browser integration. A subsequent text-only change relabeled breakdown amounts as approved amounts.

### Integrity review resolution
- Independent reviewer found one availability defect: supported included zero-quantity/zero-customer-value placeholders could block otherwise eligible awarded work. The calculator now skips only those zero/zero rows; positive-value rows still require positive quantity. Regression added and reviewer confirmed resolution.
- Added two real unequal projects under separate clients: independent awarded limits and verified/pending reservations, excess rejection and cross-client denial. Reviewer confirmed the isolation coverage. No remaining confirmed findings.
- Final writer checks after review:7 domain tests and14 replica tests passed; backend typecheck and diff hygiene passed. Integrated verification resumes after user interruption.
- Prior browser QA was completed before interruption; its temporary `/tmp/lisno-awarded-payments/qa/` artifacts are no longer present in the resumed environment. The recorded51-check result is historical execution evidence, not a claim that screenshots remain available.

### Final integrated verification
All commands below exited0 on the integrated worktree after review fixes:

- Backend: `npm test -- tests/awarded-payment-eligibility.test.ts tests/signoff-payments.replica-set.test.ts tests/signoff-payment-breakdown.test.ts tests/signoff-payment-breakdown-openapi.test.ts` —4 files,28 tests passed, including local replica-set races.
- Frontend: `npm test -- src/features/workflow/SignoffPaymentPanel.test.tsx src/features/client/ClientPaymentPanels.test.tsx src/features/client/ClientProject.test.tsx src/features/procurement/procurementLifecycleQueries.test.ts src/features/procurement/PurchaseOrdersPanel.test.tsx src/components/feedback/MilestoneFeedback.test.tsx src/components/feedback/MilestoneViewport.test.tsx src/components/feedback/MilestoneOverlay.test.tsx` —8 files,100 tests passed.
- Backend and frontend, each: `npm run typecheck && npm run build` —passed. Frontend Vite warns about chunks exceeding500kB; this task did not add dependencies.
- Repository: `git diff --check` and `git status --short` —passed; unrelated dirty work preserved.
- Generated ignored verification outputs: `backend/dist`, `frontend/dist`, frontend TypeScript cache under `node_modules/.tmp`. No commits or retained tracked runtime artifacts.
- Limits: full suites, live authenticated browser-to-backend workflow and OCR were not run. Earlier51 responsive browser checks used synthetic auth/API. No lint script exists. No migrations, seeds, live data changes, commits, pushes or deployment performed.

Primary affected files: backend awarded-payment eligibility contract/domain/reader, signoff payment service and OpenAPI; frontend SignoffPaymentPanel, payment DTO/CSS and award-related query invalidations; focused domain/replica/UI/cache tests.
