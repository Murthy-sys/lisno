# Scheduled installments and independent verification: task plan

Status: specification and task plan approved; Mode A implementation and integrated verification complete.

Source of truth: [approved specification](../specs/2026-12-11-lisno-payment-duplicate-verification-design.md).

## 1. Establish transaction and balance evidence
Owner: primary. Capture dirty paths and per-target diffs, preserving prior client awarded-summary work. Trace the supplied receipt read-only using local application database access when available. Return only safe match classification (reference/file/both), receipt state and route; never print secrets or receipt evidence. Do not mutate application records. If access is unavailable, report that limitation and reproduce using isolated fixtures.

Trace client-to-Lisno `signoff-payments.service.ts`, client-to-vendor PMC service, Lisno-to-vendor procurement payment transactions and vendor acknowledgement paths. Establish how each route calculates confirmed, pending/reserved and available amounts, how repeat installments are offered, and which identities define duplicates. Explicitly verify that vendor advance and a distinct Lisno fee do not share duplicate-credit state.

Deliverable: evidence-backed defect list and settled minimal contract. No speculative rewrite: behavior already correct receives regression coverage. A genuine duplicate remains blocked; data repair and transaction splitting remain excluded. If evidence requires changing duplicate policy or approved scope, update the specification at its gate before that change.

Acceptance: spec 1–7, exact conflict identified or marked unverified.

## 2. Correct bounded payment behavior and add regression coverage
Depends on task 1. Backend ownership may be split after confirming non-overlapping files:

- Lisno slice: signoff payment service and its focused tests; independent Lisno fee verification, safe actionable duplicate errors, receipt replay, pending reservation and partial-payment behavior.
- Vendor slice: PMC client payment service, procurement payment transactions/projections, vendor payment checks and related tests only where a confirmed defect exists; preserve Finance authorization and vendor recipient identity.

Primary owns shared contracts and integration. Changes to a shared helper must have one writer. All routes must retain integer-paise arithmetic, immutable historical records, transaction fencing, audit identity, compensating file cleanup and backend authorization. Do not weaken duplicate checks or auto-correct live data.

Required regression matrix: two unequal orders/projects; multiple partial receipts within one milestone; later milestone after advance; pending receipt reservation; acknowledgement/verification of each receipt; distinct vendor advance plus Lisno fee; duplicate reference/file; exact replay; concurrency; rejected/reversed evidence; unauthorized recipient/project access. Preserve existing accounting meaning of recorded versus acknowledged procurement payments.

Acceptance: all financial, lifecycle and isolation criteria in spec.

## 3. Update only affected UI flows
Depends on task 1 settled contract; may run beside task 2 with explicit frontend-only ownership. Inspect client payment panels, workflow SignoffPaymentPanel, Finance review consumers and VendorPaymentChecks. Correct confirmed closed/disabled-action or refresh defects. Display safe actionable server errors, preserve valid drafts and ensure subsequent eligible installments remain accessible. Keep compact existing styling. If UI already behaves correctly, add meaningful regression tests without cosmetic changes.

Verify per-receipt review and mutation invalidation across client, Finance and vendor views. Never derive false balances in the browser or hide missing backend source data.

Acceptance: spec UI/refresh criteria and existing keyboard/permission behavior.

## 4. Integrate and review
Depends on completed writers. Primary reconciles the final diff against baseline. In Mode A run independent integrity review of financial lineage, duplicate semantics, pending reservations, recipient authorization, idempotency/concurrency and cleanup. In Mode B perform equivalent review inline. Fix confirmed issues before final verification.

## 5. Final verification and handoff
Depends on task 4. Mode A verification runner, otherwise primary. Start with affected suites, using isolated Mongo replica sets rather than application data:

```sh
cd backend
npm test -- tests/signoff-payments.replica-set.test.ts tests/pmc-client-payments.replica-set.test.ts tests/procurement-payments.replica-set.test.ts tests/vendor-payment-checks.replica-set.test.ts --fileParallelism=false
npm test -- tests/signoff-payment-breakdown.test.ts tests/procurement-payments.test.ts tests/vendor-payment-checks.test.ts
npm run typecheck
npm run build
```

```sh
cd frontend
npm test -- src/features/workflow/SignoffPaymentPanel.test.tsx src/features/pmc-payments/PmcPaymentsPanel.test.tsx src/features/vendor/VendorPaymentChecks.test.tsx src/features/client/ClientPaymentPanels.test.tsx
npm run typecheck
npm run build
```

Add related request/allocation suites if touched. Run rendered desktop/mobile checks for changed submission/review/error behavior using synthetic data; no real payment actions. Run `git diff --check` and `git status --short`. No lint script exists.

Report exact results, source evidence versus fixture evidence, affected files, unrun checks and remaining limits. If supplied receipt is genuinely duplicated, clearly explain that it remains unverified and requires explicit Finance review rather than claiming it was fixed. Log QA artifacts under temporary/ignored paths and stop QA-only services. No deployment, commit, migration, seed, record repair or live approval is included.

## Mode and ownership boundaries
Keep one parent task in progress. Mode A may parallelize independent read-only route audits in task 1 and non-overlapping backend/frontend slices after the contract settles. Assign explicit files before writers begin. Mode B performs all work inline. Review and final verification are sequential after writers finish. Rollback affects only this task's edits, never prior work or application data.

## Execution evidence

- Baseline status/diffs captured at `/tmp/lisno-installment-baseline/`; earlier client-summary edits preserved.
- Read-only local diagnosis: supplied receipt is pending, amount 944000 paise. One verified Lisno receipt in another project has the identical file hash but a different normalized reference. Vendor advance was not the duplicate source. No records changed; no identifying details of the matching receipt disclosed.
- Route audits confirm multiple installments already supported. Scope is safe actionable duplicate-reference/proof messaging plus explicit installment/independent review regression coverage. Existing rejected-request policy remains unchanged.
- Backend writer owns signoff service/tests; frontend writer owns SignoffPaymentPanel/tests; vendor regression writer owns PMC and vendor-payment-check replica tests, preserving prior changes.

## Final outcome and verification

- Existing multiple-installment behavior confirmed on all three routes. No payment policy/schema change was needed. Signoff verification now distinguishes duplicate reference, proof, or both without disclosing other customer details. Corrected stale Main Line allocation copy.
- Changed production: backend signoff-payments.service.ts; frontend SignoffPaymentPanel.tsx. Tests: signoff-payments.replica-set, pmc-client-payments.replica-set, vendor-payment-checks.replica-set, SignoffPaymentPanel.test.tsx. Prior client-summary edits preserved.
- Independent integrity review: no confirmed defects.
- Final commands above: backend replica 72 passed/4 suites; backend unit 13 passed/3 suites; frontend rendered 85 passed/4 suites. Total 170 passed, zero failures. Both workspace typechecks/builds passed. Git diff check passed.
- Frontend retains large-chunk advisory (main JS 4,399.13 kB). Logs `/tmp/installment-final-*.log`; status `/tmp/installment-final-status.txt`. Ignored dist and TypeScript incremental outputs generated.
- Full repository/OCR suites and separate viewport QA not run; rendered interactions cover changed error/copy and installment flows. No lint script exists.
- Supplied pending receipt remains blocked due to identical proof already verified in another project, with different reference. Read-only diagnosis performed; no live receipts approved, rejected, edited or credited. No migration, seed, install, deployment or commit. Correct transaction evidence must be reviewed through the existing explicit rejection/resubmission flow if the pending proof is incorrect.
