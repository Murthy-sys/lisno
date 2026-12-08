# Material Configuration upload access: task plan

Status: Implemented and verified in Mode A.

Specification: [Upload access](../specs/2026-12-08-procurement-material-upload-access-design.md).

## 1. Confirm and capture baseline
Owner: primary. Capture existing dirty paths and relevant file contents before edits. Trace both workbook entry points through proposed-master planning and persistence. Preserve unrelated changes and general Configuration guards.

## 2. Correct material-specific authorization
Owner: backend implementer in Mode A; primary in Mode B.
Owned source: backend/src/services/material-workbook-masters.ts.
Replace the additional general Configuration Super Admin-only guard for new Material Names with the established material-specific active actor guard. Preserve transaction authorization coordination, actor identity, pricing restrictions and input validation. No API shape changes or general role grants.
Acceptance: both active Super Admin and Procurement can create supported new material masters via preview/Apply; unauthorized roles remain denied.

## 3. Add focused role regressions
Owner: separate backend test implementer in Mode A; primary in Mode B.
Owned tests: backend/tests/material-configuration-workbook.replica-set.test.ts and an existing relevant authorization test only if needed.
Test both roles across Main Line and catalogue imports containing new material names/category/type/brand/units. Assert preview performs no writes, Apply links records and attributes audit to actual actor, replay is idempotent. Cover inactive/unauthorized actors and role revocation between preview and Apply. Preserve automatic-ID and technical-field tests.
Tasks 2 and 3 may run in parallel after the guard contract is confirmed, with disjoint ownership. Run final tests after both writers stop.

## 4. Review and verify
Owner: primary; independent integrity reviewer then verification runner in Mode A. Sequential inline equivalents in Mode B.
Review scope of permission change and persisted actor checks. Run full workbook replica-set test file, relevant authorization/route-operation tests, backend typecheck and build, and git diff --check. Run frontend checks only if evidence requires frontend changes; no frontend edits are currently expected.
Record exact results and remaining limitations in this plan. No live imports, index migrations, restarts, commits or deployment.

## Acceptance mapping
Specification role access and import coverage: tasks 2–3. Preview/audit/retry safeguards and denied identities: task 3. Existing import and authorization regressions: task 4. No unrelated access expansion: tasks 1 and 4.

## Completed verification
- Source change limited to material-workbook-masters.ts; new-name checks use the existing material-specific actor guard.
- Independent integrity review: no blocking findings.
- Backend workbook replica-set, route-operation registry, authorization-policy and super-admin-authorization tests: 306 passed across four files.
- Backend typecheck and build passed; git diff --check passed. Dirty-path status set unchanged (324 entries).
- Logs: /private/tmp/lisno-upload-access-final-*.log.
- No live imports, migrations or restarts. Browser upload and full workspace suites not run. Frontend unchanged.
