# Production Material Configuration implementation plan

Approved specification: [Production Material Configuration parity](../specs/2026-12-15-production-material-configuration-design.md).

## Working boundaries
- Specification and plan approved; user selected Mode A (parallel sub-agents).
- Initial worktree contains only the untracked approved specification. Preserve it and any subsequent unrelated work; capture status and target diffs before implementation.
- No dependencies, lockfile changes, migrations, commits, pushes, deployment, or production mutations are planned.
- Keep one parent task in progress. In Mode B, all ownership below belongs to the primary agent. In Mode A, delegate only the independent slices described below.

## 1. Establish the runtime contract and regression baseline
Owner: primary agent. Dependencies: none. Covers AC1–AC4.

- Trace every app-composition consumer of `materialEngineEnabled`: material services, Procurement baskets/enquiries, catalogue routes and estimates.
- Inspect server/app test construction and identify existing tests that depend on a disabled default. Distinguish explicit compatibility fixtures from normal runtime behavior.
- Capture focused baseline results for server, material-demand and workbook capability tests; establish replica-set test availability.
- Settle one app-level enabled default and reuse it for all consumers. Preserve explicit internal test injection only where compatibility coverage requires it.

## 2. Remove environment-dependent activation
Owner: backend implementation slice. Depends on task 1. Covers AC1, AC2, AC4.

Affected paths: `backend/src/server.ts`, `backend/src/app.ts`, `backend/src/config/env.ts`, `backend/tests/server.test.ts`, and a focused app-composition regression test if existing tests do not cover composition.

- Remove the environment/hostname condition from server startup.
- Make ordinary app construction enable the same feature set; pass the resolved value consistently to every existing consumer.
- Retire the environment-schema switch. Legacy process-environment values must not affect feature availability.
- Add meaningful regression coverage for production/development, local/remote MongoDB, and missing/legacy true/false settings, plus normal app composition. Do not connect to production databases.
- Keep backend operation permissions, service availability checks, API response shapes and historic-data handling unchanged.

## 3. Update active configuration guidance
Owner: documentation slice. Depends on task 1 contract. Covers AC5.

Affected paths: `backend/.env.example` and a focused deployment note at `docs/material-configuration-deployment.md`. Update other active references only if discovered; retain historical specs/plans as historical records.

- Remove the example opt-in requirement.
- Explain standard environment-independent availability, obsolete legacy values, unchanged workspace-wide catalogue architecture, matching frontend/backend revisions and application-revision rollback.
- Do not add the retired flag to `render.yaml` or require a manual Render setting.

Parallelism: tasks 2 and 3 may run concurrently in Mode A with these non-overlapping file boundaries. The primary agent owns shared contract decisions and integration. All workers must preserve other agents' edits.

## 4. Integrate and review behavior
Owner: primary agent; integrity reviewer in Mode A after writers finish. Depends on tasks 2 and 3. Covers AC1–AC5.

- Review the integrated diff for remaining production-only disablement, inconsistent app defaults, permission changes and historical-data regressions.
- Verify basket capability reporting remains truthful if the workbook service is absent.
- Inspect frontend capability/permission coverage in `ProcurementMaterialConfigurationPage.test.tsx` and `MaterialWorkbookPanel.test.tsx`; extend only where required to cover enabled toolbar interaction, accessible names and permission restrictions. Primary agent owns any frontend edits.
- Resolve confirmed issues before final verification. Do not change unrelated environment safeguards.

## 5. Verify integrated result and hand off
Owner: primary agent in Mode B; verification runner in Mode A after integration/review. Depends on task 4. Covers AC1–AC6.

Focused checks:
- `cd backend && npm test -- tests/server.test.ts tests/material-demand.test.ts` plus any added app-composition test.
- `cd backend && npm test -- tests/material-configuration-workbook.replica-set.test.ts tests/procurement-basket-tender.replica-set.test.ts tests/project-purchase-order-basket-issue.replica-set.test.ts` using the repository's replica-set test setup. Confirm tests execute rather than silently skip.
- `cd frontend && npm test -- src/features/procurement/ProcurementMaterialConfigurationPage.test.tsx src/features/procurement/MaterialWorkbookPanel.test.tsx` for rendered interaction/accessibility and capability behavior.
- Run backend typecheck, full tests and build because app composition affects multiple consumers: `cd backend && npm run typecheck && npm test && npm run build`.
- Run frontend typecheck/build; run its full suite if frontend sources change. No frontend source changes are expected.
- Run `git diff --check` and `git status --short`.

Use local/fixture data only. Record exact executed checks and distinguish failures, unavailable infrastructure and skipped integration tests. Report ignored generated output paths without retaining unnecessary artifacts. No lint script exists.

Handoff must identify changed files, default behavior, legacy flag compatibility, checks/results and remaining limitations. State explicitly that production remains unchanged until a separately authorized deployment; do not report the live issue fixed from local checks alone.

## Execution status
- Task 1 completed: identified four app-composition consumers; baseline frontend checks passed (40 tests). Backend baseline reported one existing 5-second index-initialization timeout, under investigation.
- Tasks 2–3 completed: unified enabled app default, retired environment gate, documentation delivered; 51 focused backend tests and backend typecheck passed. Repaired the pre-existing missing index mocks in the server test without changing timeouts.
- Primary added two rendered capability/permission checks; focused frontend suite now passes all 42 tests.
- Task 4 completed: independent integrity review found no defects. Clarified the specification goal to match its approved runtime behavior.
- Task 5 completed with limitations: focused verification and builds passed; full backend suite is not green. See evidence below. No implementation task remains in progress.

## Verification evidence
- Backend focused: `npm test -- tests/server.test.ts tests/material-engine-composition.test.ts tests/material-demand.test.ts`: 51 passed.
- Frontend focused: `npm test -- src/features/procurement/ProcurementMaterialConfigurationPage.test.tsx src/features/procurement/MaterialWorkbookPanel.test.tsx`: 42 passed, including keyboard interaction and capability/permission checks.
- Backend and frontend `npm run typecheck` and `npm run build`: passed. Frontend build reports large bundle chunks; no dependencies or frontend application code were added.
- Replica-set focused command from task 5: 174 passed, 2 failed. Workbook and tender suites passed. Both purchase-order failures reproduced against untouched HEAD in an isolated temporary checkout: planning collaborative approval NOT_FOUND and inspection-schedule buyer eligibility.
- A lead-save failure from the full suite also reproduced against untouched HEAD (expected 200, got 400). Full `cd backend && npm test` finished in 922.84 seconds: 392 passed / 134 failed / 3 skipped files; 9,484 passed / 326 failed / 55 skipped tests, plus one unhandled MongoNotConnected error in password-reset-mongo. Changed server/composition/material-demand tests did not fail. The remaining broad-suite failures are not fully classified; do not treat full regression verification as passed.
- Read-only triage confirmed five failing estimate/material suites construct services or routers directly and bypass the changed app/server defaults: estimator-catalogue-estimate, estimate-collaboration, ai-estimator-knowledge-material, material-vendor-pricing and project-manager-estimates. This does not classify every full-suite failure.
- Initial sandbox-only integration attempt could not bind local ports and skipped tests; the approved local replica-set retry executed the tests.
- Generated ignored build outputs: `backend/dist`, `frontend/dist`. Temporary verification logs are under `/tmp/lisno-material-*`; the isolated baseline checkout was removed after comparison.
- No production deployment, data mutation, migration, commit or push performed.

## Handoff limitations
- No full frontend suite or browser viewport matrix was run: no frontend application source or layout changed; the focused rendered tests cover the affected toolbar behavior and keyboard interactions.
- Production behavior remains unverified until deployment of this revision; no live environment or catalogue was changed.
- The full backend failures remain a repository verification limitation. No unrelated product fixes were made to force a green suite.
