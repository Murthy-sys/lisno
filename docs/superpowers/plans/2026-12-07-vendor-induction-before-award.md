# Vendor induction before award approval: implementation plan

Specification approved by the user: [Vendor induction before award approval](../specs/2026-12-07-vendor-induction-before-award-design.md).
Status: specification and plan approved; Mode A selected. Status: implementation and scoped verification complete. Backend induction, award gating and frontend induction have explicit disjoint ownership; primary owns award UI, authorization/API inventory and integration. Baseline captured at `/private/tmp/lisno-induction-baseline`. User supplied actual vendor terms during implementation, resolving the terms dependency without changing scope.

## 1. Confirm contracts and preserve current work
Owner: primary. Depends on plan approval and execution-mode selection.
- Capture dirty paths and relevant diffs before any writer starts, including untracked PMC files. Preserve completed PMC approvals/payments and unrelated changes.
- Trace induction request, submission, review, dependency fence, storage and recipient access. Confirm existing terms resource, banking protection and upload authorization mechanisms; record missing prerequisites before shipping.
- Define the standard checklist version, stable field IDs, typed answers, applicability rules, document references, internal verification answers and review decisions from the approved specification. Keep business legal type separate from operational vendor type.
- Settle frontend/backend contract and file ownership before parallel edits. Keep existing questionnaire versions readable; no automatic rewrite or migration.
Acceptance: specification criteria 1–3, 5–6; all eight sections mapped to fields and appropriate actors with explicit conditional validation.

## 2. Implement standard induction checklist and Procurement verification
Owner: backend induction implementer. Depends on task 1.
Areas: `backend/src/contracts/vendor-induction.ts`, `domain/vendor-induction.ts`, `models/VendorInduction.ts`, `services/vendor-induction.service.ts`, `routes/vendor-induction.ts`, bounded induction storage helpers and tests.
- Add the supplied standard checklist so Procurement can request it without manual authoring or workbook import. Reuse publishing/request/version mechanisms; retain legacy custom questionnaires.
- Implement all vendor sections 1–7 and conditional rules. Validate required declarations, email/phone/URL/date/number fields, account confirmation and category/business applicability on the server.
- Persist protected bank data using established mechanisms; omit account confirmation from stored answers. Restrict banking visibility and mask by default.
- Add request-scoped upload/download authorization, validated file types/signatures/limits, opaque references, attachment ownership checks and cleanup on failure. Tokens must not grant general file access; avoid sensitive logging.
- Implement internal section 8 as Procurement-only verification. Approve requires applicable checks verified; Reject/Request More Information requires remarks, and revised submissions retain prior evidence. Preserve replay/version checks and dependency fencing on review/reopen.
- Preserve delivery preflight and deterministic retry behavior. Use fake mailers in tests; do not send real requests.
Acceptance: criteria 1–3 and 6. Test every conditional rule, account mismatch, hidden fields, forged internal answers, wrong vendor/request attachment, expired token, cleanup, delivery-disabled/failure, review transitions and historical questionnaires.

## 3. Gate award submission and approval on induction
Owner: backend award implementer. Depends on task 1; integrates task 2 status contract.
Areas: `services/vendor-induction-read.ts`, `services/procurement-basket-award.service.ts`, award DTO/persistence where needed, targeted award and issuance tests. No writes to task 2 files.
- Reuse authoritative induction resolution and vendor dependency fence before new award submission and approval. Preserve existing issuance checks.
- Record the induction proof in award approval audit/history without exposing private answers. Recheck concurrent review/reopen and selected vendor changes transactionally.
- Expose safe readiness/status/blocker fields for Procurement and Client. A pending legacy proposal cannot receive a new approval without current induction; rejection stays available.
- Preserve successful decision replay, historical approvals/issued orders, Client-only PMC commercial routing and existing non-PMC approvers.
Acceptance: criteria 4–6. Replica-set tests cover missing/submitted/rejected/clarification/reopened/approved induction, concurrent reopen/approval, rollback, stale version, repeat decision and separate vendors/projects.

## 4. Build the Procurement and vendor checklist interfaces
Owner: frontend induction implementer. Depends on task 1 frozen contract; integrates task 2.
Areas: `VendorInductionStaffPanel.tsx`, `VendorInductionPublicPage.tsx`, `vendorInductionApi.ts`, `vendorInductionQuestions.ts`, `vendorInduction.css`, `WorkOrderVendorInduction.tsx`, bounded reusable field components if justified, induction frontend tests. Preserve legacy question editor/workbook behavior.
- Show the standard checklist in compact accessible expansion panels with all supplied fields, conditional visibility, clear validation, proper upload buttons and masked account controls.
- Vendor completes sections 1–7; Procurement reviews those answers/documents and completes section 8. Link applicable existing terms without inventing legal text.
- Provide Request induction / Review submission / Request More Information / Reject / Approve states with loading, delivery failure, stale version and permission-loss handling.
- Expose prospective vendor induction access before issuance; retain vendor-level reuse instead of duplicating forms per award/item.
- Invalidate relevant induction, award readiness and Client queries after mutations. Do not cache sensitive public-token responses beyond the established session boundary.
Acceptance: criteria 1–3 and 7. Rendered tests cover conditional rules, upload errors, resubmission, field/section labels, keyboard use and narrow layouts.

## 5. Integrate award screens, authorization and API inventory
Owner: primary. Depends on task 1 and integrates tasks 2–4.
Areas: `ProcurementBasketComparison.tsx`, `ClientPmcAwards.tsx`, `procurementBasketApi.ts`, backend/frontend authorization and operation registry if changed, OpenAPI, application wiring, notification/cache integration and corresponding tests. These are primary-owned shared paths.
- Add the induction status/action in the selected-vendor award flow. Disable submission/approval with an actionable explanation while incomplete; keep draft preparation and permitted rejection available.
- Client sees only induction status, never private documents, bank account or internal review content. Preserve PMC-only Client approval and all financial values.
- Register any new operations with narrow actor/request scope and synchronize public schemas/types. Keep existing authorized staff access operation-specific; never grant vendors internal verification permissions.
- Ensure completion/reopen is reflected after refresh or mutation and that direct API calls enforce the same gate.
Acceptance: criteria 1, 4–6. Test Client/private-data isolation, staff/vendor permissions, prospective-vendor navigation and PMC/non-PMC UI paths.

## 6. Review and verify the integrated result
Owner: primary; independent integrity reviewer then verification runner in Mode A. Depends on all writers completing.
- Review sensitive data/attachments, token scope, actual actor identity, immutable evidence, transaction fencing, conditional rules and legacy compatibility. Fix confirmed findings before final verification.
- Run focused backend induction domain/routes/replica-set suites and award/issuance suites, including asymmetric vendors/Clients/projects and concurrent reopen. Run PMC payment regressions to verify commercial/payment behavior remains intact.
- Run frontend induction, WorkOrderVendorInduction, award comparison, ClientPmcAwards and affected authorization/API tests. Browser-check Procurement request/review, vendor conditional submission and blocked/unblocked Client award flow using fixtures; no real communications.
- Run backend and frontend `npm run typecheck` and `npm run build`, then `git diff --check` and `git status --short`. Expand tests only where findings justify it; there is no lint script.
- Record exact commands/results, outstanding prerequisites, browser widths, temporary artifacts and unrun checks. Do not claim live workflow verification from fixtures alone.
Acceptance: all seven specification criteria supported by evidence. No dependency/lockfile changes unless required, no live data mutation, migration/backfill, restart, commit, push or deployment.

## Dependency order and parallel ownership
One active parent task at a time. Task 1 is sequential. After contracts settle, tasks 2, 3 and 4 can run in parallel with non-overlapping ownership. Primary integrates task 5, serializing any shared contract changes. Task 6 follows completed writers and fixes.

Mode A: use native backend/frontend agents for independent slices, then independent integrity review and final verification. Every agent must preserve others’ work and report contract changes immediately. Task 3 must not edit task 2's service/model/contracts without a transferred ownership boundary.

Mode B: primary executes the same dependency order inline and performs equivalent review/verification without implementation subagents.

## Compatibility and rollout constraints
No automatic revocation of valid historical induction or issued awards. New standard checklist requests use an explicit version; existing versions remain readable. Reopening a vendor induction uses the normal audited action. No production migration is planned. Missing terms/storage prerequisites must be reported and resolved within approved scope before shipping; never invent terms or weaken attachment authorization. Any rollback must retain immutable submissions and reviews.


## Integrated verification, 7 December 2026

Independent integrity review found one optional multi-text serialization defect after clearing a field. Fixed by omitting normalized empty arrays; regression passed. No additional confirmed findings in token/document isolation, banking masking/reveal, frozen terms, standard-checklist downgrade prevention, immutable reviews or transactional award/reopen fencing.

Final verification runner, all commands exit 0:

```sh
cd backend
npm test -- tests/vendor-induction-domain.test.ts tests/vendor-induction-standard.test.ts tests/vendor-induction-routes.test.ts tests/vendor-induction.replica-set.test.ts tests/procurement-basket-tender.replica-set.test.ts tests/project-purchase-order-basket-issue.replica-set.test.ts tests/pmc-client-payments.replica-set.test.ts tests/authorization-policy.test.ts tests/route-operation-registry.test.ts tests/frontend-authorization-contract.test.ts --maxWorkers=2
npm run typecheck && npm run build
```

296 tests passed across 10 suites, including replica-set integration.

```sh
cd frontend
npm test -- src/features/procurement/VendorInductionWeb.test.tsx src/features/procurement/WorkOrderVendorInduction.test.tsx src/features/procurement/ProcurementBasketComparison.test.tsx src/features/client/ClientPmcAwards.test.tsx src/api/authorization-contract.test.ts --maxWorkers=2
npm run typecheck && npm run build
```

55 tests passed across 5 suites. Frontend build succeeded with a chunk-size warning above 500 kB. `git diff --check` passed. Full repository suites and OCR were not run; no OCR behavior changed. Ignored build outputs: backend/dist, frontend/dist and TypeScript build caches. No dependencies added, live mail/data mutations, migrations, application restarts, commits, pushes or deployments performed.

Terms supplied by the user are preserved verbatim under version `2026-12-07.v1`, frozen in each standard induction request/submission, with mandatory vendor acceptance. Existing valid legacy induction evidence remains usable until explicitly reopened; history is not rewritten.

Browser fixture QA: actual backend-generated vendor field components and Procurement StaffPanel rendered at 1280px and 390px with no horizontal overflow. Terms disclosure opened and incomplete verification remained blocked. Screenshots inspected at `/private/tmp/induction-vendor-desktop.png`, `/private/tmp/induction-vendor-mobile.png`, `/private/tmp/induction-staff-desktop.png`, `/private/tmp/induction-staff-mobile.png`. Full public-token browser fixture had a bootstrap issue; public submission, upload and mandatory terms acceptance were verified through rendered component tests instead. Temporary frontend/.induction-qa fixture removed, isolated fixture server/browser stopped. Live mail-delivery journey was not exercised.
