# Client PMC / Non-PMC payment breakdown: task plan

Specification: [Approved design](../specs/2026-12-07-client-pmc-non-pmc-payment-breakdown-design.md).
Status: specification and plan approved; Mode A selected. Implementation, independent review and integrated verification completed. Baseline: /private/tmp/lisno-client-payment-breakdown-baseline. Backend and frontend have disjoint ownership; primary owns OpenAPI and integration.

## 1. Trace approved amounts and settle the response contract
Owner: primary. Sequential prerequisite to all changes.
- Capture initial dirty paths and per-target diffs; preserve prior payment and procurement work.
- Trace Signoff payment read, submit and review limits to the approved review round and Finance baseline, including revised approvals and furniture visit addenda.
- Establish how existing version 1 and version 2 PMC split helpers resolve Lisno charge, direct vendor portion, Non-PMC amount and rounding. Verify whether the existing total already excludes the vendor amount.
- Define the smallest additive read-response breakdown, with explicit unavailable state and source identity. Retain existing fields and permissions.
- Keep estimation amounts separate from issued vendor payment requests; settle concise source labels where the amounts differ. No new award calculation or payment workflow.
Acceptance: criteria 3, 5, 6; authoritative source and reconciliation documented before writers start.

## 2. Expose the backend breakdown
Owner: backend slice. Depends on task 1.
Affected areas: `backend/src/services/signoff-payments.service.ts`, existing approved-split helpers if needed, API inventory/types where present, and focused backend tests.
- Reuse approved snapshot amounts and established helpers; return PMC Lisno/vendor portions and Non-PMC Lisno portion in integer paise.
- Reconcile combined Lisno payable, approved rounding and applicable addenda with the collection source. If validation needs a consistency correction, use the same resolved payable in read/submit/review rather than frontend arithmetic.
- Preserve immutable approvals, Finance records and receipts. Return unavailable for inconsistent evidence; do not backfill or invent amounts.
- Keep Lisno verified/pending receipts separate from direct vendor receipts. Do not allocate historical Lisno receipts across categories.
Verification: focused split/signoff tests for PMC-only, Non-PMC-only, mixed, both split versions, GST/discount/rounding, addenda, revised approvals, missing evidence and two unequal projects. Confirm vendor receipts do not reduce Lisno balance and vendor amounts are not subtracted twice.
Acceptance: criteria 1–6 financial/API behaviour.

## 3. Present the breakdown in the existing Client payment area
Owner: frontend slice. Depends on task 1 contract; final integration depends on task 2.
Affected areas: `frontend/src/features/workflow/SignoffPaymentPanel.tsx`, `designSignoffEvidenceApi.ts`, focused tests and minimal existing styles only if required.
- Add compact PMC and Non-PMC labels/rows within the current payment area.
- PMC shows Payable to Lisno and Payable directly to vendor from the backend approved-estimation breakdown. Non-PMC shows Payable to Lisno.
- Clearly label the combined Lisno total, verified/outstanding values, receipt form and history as Lisno payments. Retain the existing direct vendor payment section.
- Hide empty PMC breakdown when no PMC scope exists; distinguish unavailable from zero. Identify estimation versus issued-request amounts without adding new cards or navigation.
- Preserve existing input controls, receipt actions, permissions, loading/error states and responsive layout. Use backend amounts only.
Verification: rendered tests for labels, mixed/no-PMC states, missing data, unchanged controls and accurate displayed paise values; desktop/mobile inspection with fixtures.
Acceptance: criteria 1, 2, 4, 5, 6 presentation.

## 4. Integrate and review financial consistency
Owner: primary. Depends on tasks 2–3.
- Inspect combined diff against baseline; reconcile API types, availability states, source/version handling and receipt limits.
- Verify Client/Finance totals agree on Lisno payable and direct vendor receipts remain excluded. Preserve published/issued history and existing vendor acknowledgement flow.
- Review mismatched estimate/award cases to ensure neither basis is silently substituted.
- In Mode A, use independent integrity reviewer after writers finish; in Mode B perform equivalent review inline. Resolve confirmed findings before final verification.
Acceptance: criteria 3–6.

## 5. Verify and report
Owner: primary; verification runner in Mode A after review fixes, inline in Mode B.
- Run focused approved PMC split, signoff payment, affected Finance reconciliation and PMC payment regressions, with replica-set tests for changed transactional paths.
- Run frontend SignoffPaymentPanel and affected Client/PMC tests plus rendered responsive checks.
- Run both workspace typechecks/builds and `git diff --check`; report exact commands/results and any unrun suites.
- Document source reconciliation, principal changed files, remaining limitations and temporary QA outputs. No lint claim because the repository has no lint script.
Acceptance: evidence recorded for all six specification criteria.

## Dependencies and execution boundaries
Keep one parent task active. Task 1 is sequential. In Mode A, backend task 2 and frontend task 3 may run concurrently only after the response contract is settled and file ownership is disjoint. Primary owns shared contract decisions and integration; backend owns backend paths, frontend owns frontend paths. Shared files receive one explicit owner. Review and final verification follow all writers. In Mode B, implement the same tasks inline without subagents.

No migration, seed/backfill, application restart, production mutation, live payment, notification, deployment, commit or push. No new dependency. If historical records cannot reconcile safely, expose the unavailable state and report it rather than modifying history.

## Implementation decisions
- Source audit confirms v2 estimate total already equals Lisno PMC fees plus Non-PMC and rounding. No additional vendor subtraction.
- Legacy v1 baseline may instead include vendor work and omit the separate Lisno fee. Known PMC evidence that does not reconcile yields an unavailable breakdown/collection source; historical Finance records are not rewritten.
- Older unclassified snapshots without line items retain their existing collection compatibility, with an unavailable category breakdown and generic total label. No PMC/non-PMC allocation is invented.
- Furniture visit addenda are represented by the existing adjusted snapshot as Non-PMC scope and are not added again.
- Backend owns the signoff service/helper/tests; frontend owns existing panel/API types/style/tests; primary owns OpenAPI documentation and integration. The additive `paymentBreakdown` fields carry approved recipient amounts, rounding, availability and review-round identity.

## Integrated review and UI verification
- Independent integrity review found no blocking defects, including follow-up review of known Non-PMC mismatch handling. Both known PMC and Non-PMC inconsistent breakdowns now block collection without changing stored Finance history; only unclassified legacy sources retain compatibility.
- Frontend uses backend amounts directly. Existing receipt controls and direct vendor request flow are preserved; category/recipient labels and minimal spacing are the UI changes.
- Actual component fixture QA at 1440px and 390px passed: no mobile document overflow, Payment mode reachable by keyboard, no runtime errors (fixture favicon404 only). Screenshots: `/private/tmp/client-breakdown-desktop.png`, `/private/tmp/client-breakdown-mobile.png`. Temporary fixture/server/browser removed/stopped.
- No actual unequal-award integration mutation was performed: breakdown deliberately reads the approved estimate only and explanatory text distinguishes the existing issued vendor requests. No customer or vendor payment was made.

## Final focused verification
- Backend: `npm test -- tests/signoff-payment-breakdown.test.ts tests/signoff-payment-breakdown-openapi.test.ts tests/signoff-payments.replica-set.test.ts tests/estimate-pmc-payment-split.test.ts tests/project-finance.test.ts tests/project-finance-rounding.test.ts tests/pmc-client-payments.replica-set.test.ts tests/route-operation-registry.test.ts --maxWorkers=2`: 8 files, 109 tests passed.
- Frontend: `npm test -- src/features/workflow/SignoffPaymentPanel.test.tsx src/features/pmc-payments/PmcPaymentsPanel.test.tsx src/features/client/ClientPmcAwards.test.tsx --maxWorkers=1`: 3 files, 26 tests passed.
- Both workspace typechecks passed. Repository whitespace check passed.
- Full workspace test suites and live customer workflow were not run. No live data mutation, migration, dependency addition or application restart.

- Backend and frontend `npm run build` passed. Vite reports chunks above500kB (main JS approximately4.17MB). Ignored generated outputs: `backend/dist/`, `frontend/dist/` and TypeScript caches.
