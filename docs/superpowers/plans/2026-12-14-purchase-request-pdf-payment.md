# Phase-wise payments and purchase-order PDF implementation plan

Date: 2026-12-14
Status: Approved Mode A implementation finished; verification recorded below
Approved specification: [Phase-wise purchase-order payments](../specs/2026-12-14-purchase-request-pdf-payment-design.md)

## 1. Confirm source data and capture baseline

Owner: primary. Capture dirty paths, relevant diffs and affected untracked files before changes. Preserve previous work.

Trace the selected request to its issued order, saved phase percentage/amount, vendor/bank snapshot, existing payments and planned dates. Inspect the attached Lisno PDF visually before implementing its layout. Identify the current project's lifecycle/setup blocker and distinguish false prerequisites from genuinely unknown historical balances.

Freeze a minimal shared contract for payment submission, PDF retrieval and upcoming-payment display. Reuse existing services and query patterns; no new workflow or speculative abstraction.

## 2. Backend: submit the requested phase payment

Owner: backend implementer, exclusive payment domain/contracts/services and their tests.

- Accept the three user inputs: mode, transaction number and authenticated proof. Retain required internal request/source/version/idempotency identifiers.
- Derive the fixed amount from the reviewed request. When no deduction is recorded, apply the user-approved full-request default without requiring manual zero. Preserve existing deductions, prior payments and reservations; reject a real conflict with one specific message rather than silently changing the requested amount.
- Generate recording time and an accurate system action description server-side. Preserve compatibility for other callers that supply existing fields.
- Reuse atomic approval/payment for pending requests and record-only for approved requests. Preserve real actor identity, source/bank checks, receipt binding, concurrency and vendor acknowledgement.
- Correct false non-PMC lifecycle prerequisites using verified source provenance; do not initialize unrelated inspection/completion workflows or invent opening balances.
- Reuse existing issued schedule and financial projections for upcoming phases. Add only missing fields if necessary, keeping unknown amounts/dates distinct from zero and paid phases out of upcoming obligations.

Verify full requested amount, existing deductions/prior payments, stale requests, actor/project scope, automatic timestamps, duplicate submissions, rollback and unchanged PMC behavior. Use replica-set tests for transactional changes.

## 3. Backend: private purchase-order PDF

Owner: PDF implementer in Mode A, exclusive new PDF renderer/service and focused PDF tests. Primary/backend owner integrates route, authorization registry and OpenAPI changes to avoid overlapping edits.

- Follow the attached Lisno template's header, typography and section/table layout, using only available saved information.
- Include Lisno, vendor, vendor bank, PO/project reference, current phase purpose, percentage and requested amount. Omit sample values, blank rows, invented signatures and unnecessary sections.
- Bind the document to the selected request/order revision. Preserve frozen vendor/bank details and handle legacy requests explicitly; never silently substitute an unrelated or stale source.
- Reuse installed PDF tooling. Serve through a project/request-scoped authenticated endpoint with private caching and appropriate PDF filename/content headers. PDF reads must not mutate financial records.

Verify extracted fields, sparse/long data, amount/phase accuracy, access denial and page layout. Render synthetic PDFs for visual comparison with the supplied template.

## 4. Frontend: simple form and payment tables

Owner: frontend implementer, exclusive frontend components/API types/styles/tests.

- Remove Decision, withholding, date/time, reason and other financial-entry controls from this panel.
- Show phase/percentage, fixed requested amount, View purchase order, mode, transaction number, proof and Submit payment.
- Open the authenticated PDF with loading/error handling and download fallback; clean up object URLs. Viewing alone must not approve or pay.
- Show completed payments and upcoming scheduled phases in compact read-only tables. Use stored payment dates, references/proof and acknowledgement when available. Do not invent future dates or imply that every scheduled phase is already an approved request.
- Update both tables after successful submission. Preserve drafts/proof on failure, prevent duplicate submits and keep errors concise and actionable.
- Keep Lisno theme, 60% desktop panel, full-width mobile and keyboard/focus behavior. Preserve authorized Finance use and PMC screens.

Verify both actors, pending/approved requests, three inputs only, exact amount, PDF access, retry, completed/upcoming separation and cross-project isolation.

## 5. Integrate, review and verify

Owner: primary. Keep one parent task in progress. In Mode A, tasks 2–4 may run concurrently only after step 1 freezes contracts and explicit non-overlapping ownership. In Mode B, implement inline. No agent owns another writer's files without handoff.

Reconcile shared types, routes, authorization/OpenAPI, query invalidation and PDF/payment source consistency. Mode A uses integrity_reviewer after writers finish, then verification_runner after fixes; Mode B performs equivalent checks inline.

Run focused request/payment/PDF/backend route tests, relevant replica-set tests, frontend form/history/Finance tests, both workspace typechecks/builds and git diff --check/status. Compare relevant PMC results against the documented baseline; report pre-existing failures separately. No lint script exists.

Use synthetic browser data to verify PDF opening, three-field submission, completed/upcoming refresh, desktop/mobile layout and retained proof after failure. Inspect generated PDFs visually. Do not use real payments for testing. Remove owned QA artifacts and stop owned processes.

## Handoff and limits

Report changed behavior, affected files, exact verification results and any remaining limitations. No dependencies unless necessary; no seeds, migrations/backfills, live payments, deployment, commits, pushes or external communication. Preserve all unrelated dirty work.

Specification and plan approved; user selected Mode A.

## Mode A execution record

User approved spec and plan, then selected A. Baseline: /tmp/lisno-phase-pdf-initial-status.txt, /tmp/lisno-phase-pdf-initial.diff and /tmp/lisno-phase-pdf-untracked/. Reference PDF first page rendered and visually inspected: navy/gold Lisno header, muted metadata grid and fine bordered detail sections.

Ownership: phase_backend owns backend payment contracts/services/routes/registry/OpenAPI and tests; phase_pdf owns only the new PDF service/renderer and focused tests; phase_frontend owns frontend; primary owns docs, shared integration and synthetic browser QA. Writers preserve existing dirty work.

Frozen contract: reuse approve-and-record/record-payment endpoints. Compact callers send internal version/source/request/idempotency identifiers plus mode/reference/evidence; server derives amount, timestamp and system reason. Existing explicit fields remain compatible. Responses add amountPaise/paidAt. Optional reviewedPreparationDigest binds legacy review to a successfully loaded guarded PDF. Existing PaymentMilestone adds nullable scheduledRemainingPaise for upcoming-table display; use existing phase names, percentages and due dates rather than a duplicate schedule DTO.

PDF endpoint: GET /{admin|finance}/projects/:projectId/milestone-payment-requests/:requestId/purchase-order.pdf with requestRevisionId and optional preparationDigest/sourceDigest guards. Service returns private bytes/filename and source identifiers, rejecting stale guards. Browser uses authenticated getBlob and cleans up viewer URLs. No PDF-read mutations.

Backend may add an internal schedule authorization basis for eligible non-PMC phase payments without a recorded invoice assessment. Preserve existing deductions/authorizations and prove native issuance lineage before inferring known opening history; explicit adopted/unknown history and conflicting prior-payment evidence take precedence. Do not create global lifecycle/inspection state as a payment side effect.

## Integrated review and synthetic visual checks

PDF renderer/service focused tests passed12/12. Parent inspected template plus normal/sparse synthetic PDFs (both1page) and long document lastpage; phase purpose and requested amount remain together without footer clipping. Available-data-only layout matches template navy/gold header, metadata grid and bordered sections.

Frontend writer focused64 tests and typecheck passed. Synthetic browser against frozen frontend source verified Admin pending: guarded PDF opens with download fallback; only mode/reference/proof editable; simulated503 retains proof/reference and retry key; compact payload omits amount/time/reason/financialReview; completed payment added and paid phase removed from upcoming while futurephase remains. Finance approved record-only uses scoped Finance endpoint and same compact payload. Mobile drawer390px fits390px viewport without page overflow; embedded PDF and download usable. PDF Dialog eyebrow corrected from inherited Designer workflow to Procurement.

Integrity findings resolved: compact approved payment blocks when payable net differs from requested outstanding rather than silently changing amount; existing explicit-amount legacy settlement remains compatible. Schedule authorization is internal request context only, not an externally selectable new generic command. Native opening inference checks exact issue lineage and absence of conflicting legacy/orphan records; existing unknown accounts remain unknown. No lifecycle setup or inspection/completion mutation is performed by payment.

Final verification completed below. No live project data or actual payment was used for QA.

## Final integrated verification

2026-12-14: no new product failures. Backend focused 80/80 and frontend 107/107 passed. Both workspace typechecks/builds passed. Broader backend checks passed 65 tests with 6 existing failures; isolated PMC check passed 20 with 11 existing failures. Total backend: 165 passed, 17 baseline failures. Integrity review cleared the integrated changes.

Exact commands (from backend):

```sh
npm test -- tests/procurement-milestone-payment-requests.test.ts tests/admin-payment-authority-routes.test.ts tests/procurement-milestone-payment-requests.replica-set.test.ts tests/procurement-payments.test.ts tests/procurement-payments.replica-set.test.ts tests/vendor-payment-checks.replica-set.test.ts tests/procurement-milestone-request-pdf.test.ts
npm test -- tests/route-operation-registry.test.ts tests/project-manager-openapi.test.ts tests/project-manager-vendors-quality.test.ts tests/project-manager-vendors-quality.replica-set.test.ts
npm test -- tests/pmc-client-payments.replica-set.test.ts
npm run typecheck
npm run build
```

Exact commands (from frontend):

```sh
npm test -- src/features/procurement/AdminApproveRecordPayment.test.tsx src/features/procurement/PurchaseRequestList.test.tsx src/features/procurement/PurchaseRequestPreparationPanel.test.tsx src/features/procurement/MilestonePaymentRequests.test.tsx src/features/procurement/PurchaseRequestPreviousPayments.test.tsx src/features/procurement/PurchaseRequestPdf.test.tsx src/features/finance/ProcurementPaymentControls.test.tsx src/features/procurement/lifecycle/paymentPanels.test.tsx src/features/project-manager/PMOperationsPanel.test.tsx
npm run typecheck
npm run build
```

Repository: `git diff --check` and `git status --short` succeeded. Logs: `/tmp/lisno-phase-pdf-final-{backend-focused,backend-boundaries,pmc-retry,frontend,backend-types,frontend-types,backend-build,frontend-build}.log`; final status `/tmp/lisno-phase-pdf-final-status.txt`.

Existing failures: four route-registry inspection inventory/count fixtures, one PM OpenAPI inventory fixture, one PM vendor-label fixture, eleven PMC access fixtures. Names/messages match prior baseline; the two new PDF routes increment both inventories equally, preserving the existing nine-operation discrepancy. These broader suites are not green. Frontend build retains its large-chunk warning.

Initial sandbox local-port EPERM cleared with approved local test runs; one concurrent PMC startup timeout cleared on isolated retry. No source change was made to suppress failures. Full repository/OCR suites and migration checks were not run; no OCR or migration changes are in scope. No lint script exists.

Synthetic browser/PDF QA artifacts under `output/playwright/phase-pdf/` and owned browser logs were removed; owned browser/Vite processes stopped. Builds leave ignored `backend/dist`, `frontend/dist` and TypeScript caches. No dependencies, live payments, seeds, migrations, deployments, commits or pushes. Unrelated dirty work was preserved.
