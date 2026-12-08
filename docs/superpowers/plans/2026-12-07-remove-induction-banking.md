# Vendor induction corrections: task plan

Approved specification: [Vendor induction corrections](../specs/2026-12-07-remove-induction-banking-design.md).
Status: approved, Mode A. Implementation and scoped verification complete. Dirty baseline captured in /private/tmp/lisno-induction-corrections-baseline. Backend agent owns induction generation/service/tests; frontend agent owns selected-vendor panel/composition/tests; primary owns integration and documentation.

## 1. Establish baseline and request compatibility
Owner: primary. Capture dirty paths and relevant diffs before assigning writers. Inspect standard-question generation, active request projection, submission replay and historical serialization. Trace selected-bid and saved-award state through ProcurementProjectPage, ProcurementBasketWorkspace and comparison components.
Deliverable: explicit ownership and stable selection identity (project/basket/enquiry/vendor), with historical snapshots preserved.

## 2. Remove duplicate banking from active standard induction
Owner: backend implementer, bounded to induction standard generation/service and focused tests.
- Remove bank fields/proof from newly generated standard questionnaires.
- Apply the same field exclusion to outstanding standard requests' public form projection and submission validation; accept otherwise valid answers without banking data.
- Remove standard account/IFSC requirements while retaining unrelated validation.
- Preserve completed submission replay, stored questionnaires/attachments/reviews, legacy custom questionnaires, vendor-profile banking and existing verification/award rules.
Acceptance: specification criteria 1–4. Test new and previously issued requests, absent banking answers, immutable history/replay, required terms and unrelated validation.

## 3. Display selected-vendor induction in bidding
Owner: frontend implementer, bounded to ProcurementProjectPage, ProcurementBasketWorkspace and its intermediate bidding components, ProcurementBasketComparison, WorkOrderVendorInduction and associated tests.
- Reuse current selected bid, falling back to the current saved award's vendor only when no transient selection exists.
- Connect that identity to the existing Vendor induction expansion panel using minimal scoped state/callbacks; clear selection on project/basket/enquiry change.
- Read authoritative induction status with existing authorized APIs/query conventions. Render vendor name, status and authorized direct induction link compactly.
- Provide explicit no-selection/loading/error states and refresh; invalidate/refetch after review and guard against stale responses from a previous vendor.
- Remove the generic directory instruction as the main content for a selected vendor.
Acceptance: selected vendor visible before issuance, correct fallback, rapid vendor switching, refresh after review, permission and empty/error behavior. Rendered interaction tests cover these cases and absence of duplicate banking inputs.

## 4. Integrate, review and verify
Owner: primary; independent reviewer and verification runner in Mode A, inline equivalents in Mode B.
- Inspect integrated diff, preserving unrelated work and existing banking/profile/payment flows.
- Run focused backend induction domain/standard/routes/replica-set tests and frontend induction/comparison/work-order induction/project composition tests, plus vendor-profile banking regression where practical.
- Run backend/frontend typechecks and builds, `git diff --check` and `git status --short`.
- Verify selected-vendor panel and banking-free form in rendered desktop/mobile fixtures; report live-browser limitations accurately.
- Record exact commands, results and generated artifacts. No live mail/data mutation, migration, restart, commit or deployment.

## Dependencies and parallel execution
Task 1 first. Tasks 2 and 3 can run in parallel with non-overlapping backend/frontend ownership after selection/read contract is confirmed. Primary owns shared contract decisions and documentation. Task 4 follows all writers and confirmed fixes. Keep only one parent task active. Mode A uses native agents; Mode B implements inline.


## Verification record
Independent integrity review: no confirmed defects. Reviewed active request banking exclusion, original submitted snapshots/replay, unchanged vendor-profile banking, mandatory terms, selected vendor scoping, query identity and stale/error handling.

Backend verification (exit 0):
```sh
cd backend
npm test -- tests/vendor-induction-domain.test.ts tests/vendor-induction-standard.test.ts tests/vendor-induction-routes.test.ts tests/vendor-induction.replica-set.test.ts --maxWorkers=2
npm run typecheck && npm run build
```
53 tests passed, including replica-set integration for outstanding links and historical replay.

Frontend focused verification:
```sh
cd frontend
npm test -- src/features/procurement/ProjectVendorInduction.test.tsx src/features/procurement/WorkOrderVendorInduction.test.tsx src/features/procurement/ProcurementBasketComparison.test.tsx src/features/procurement/ProcurementBasketWorkspace.test.tsx src/features/procurement/ProcurementBasketModeGroups.test.tsx src/features/procurement/VendorInductionWeb.test.tsx src/features/procurement/ProcurementVendorProfile.test.tsx --maxWorkers=2
npm run typecheck && npm run build
```
185 tests passed across seven files; typecheck and build passed. Frontend build retains the existing chunk-size warning above 500 kB. Total integrated tests: 238. Ignored outputs: backend/dist, frontend/dist and TypeScript caches. `git diff --check` passed. Full repository/OCR suites not run for this scoped correction. No live email/data mutations, migrations, application restart, dependency changes, commits or deployments.


Browser QA used actual selected-vendor panel and current backend-generated field components with synthetic data at 1280×900 and 390×844. Selected vendor/status rendered correctly; Banking Information was absent; no horizontal overflow or application JavaScript errors. Fixture favicon returned 404 only. Screenshots inspected at /private/tmp/induction-status-desktop.png and /private/tmp/induction-status-mobile.png. Isolated fixture server/browser stopped and temporary frontend/.induction-status-qa plus generated CLI logs/snapshots removed. No live workflow submission or mail delivery was exercised.
