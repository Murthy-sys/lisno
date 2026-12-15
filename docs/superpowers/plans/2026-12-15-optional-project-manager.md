# Optional Project Manager at project initiation

[Approved specification](../specs/2026-12-15-optional-project-manager-design.md) · 15 December 2026

The acceptance criteria (AC1–AC4) below follow the numbering in the approved specification. Execution awaits plan approval and mode selection.

## 1. Confirm the baseline and contract — primary owner, AC1–AC4

- Before editing, capture the current dirty paths and per-target diffs. Preserve the approved specification, this plan and unrelated work. Identify the existing rejection assertions in the suites below.
- Keep the three defaults response states and request schema unchanged. A resolved default yields the eligible ID or null plus the observed version. A supplied stale version still conflicts. A failed read remains an error. Existing receipts take precedence on exact replay.

## 2. Allow unassigned creation — backend owner, AC2–AC4

Depends on 1. Own only backend services and backend regression tests.

- First change the missing and ineligible cases in `project-initiation-default-repository.test.ts` and `project-initiation-default-creation.test.ts` to expect successful unassigned resolution and creation. Keep separate rejection tests for stale versions and read failures. Confirm the new cases fail against the baseline.
- In `backend/src/services/project-initiation-default-resolution.ts`, return a nullable manager ID after version validation. Trace the result through `admin-project.service.ts`, `project.service.ts` and `estimate-project-handoff.ts`. Adjust consumers only where needed to persist and audit explicit null and the observed version, including zero. Preserve transactional checks, actor identity, ownership, grants and workflow creation.
- Update `estimate-client-decision.test.ts`, `project-initiation-default-creation.replica-set.test.ts` and `project-workflow-mongo.replica-set.test.ts`. Verify approval and handoff commit together. Retain rollback coverage with genuine failures. Distinguish manager deactivation at the same version from a conflicting defaults replacement.
- Exercise Admin, Sales, Designer and handoff creation with absent, ineligible and valid defaults. Cover missing, inactive, deleted and wrong-role users at resolver level. Check stored projects, audit, assignment-specific access and notification recipients. Verify later authorized assignment in the project-manager assignment suites, no retroactive default changes, exact replay, concurrent deduplication and no partial writes on conflict.

## 3. Remove the dialog block — frontend owner, AC1, AC3, AC4

Depends on 1. Own only `frontend/src/features/admin/AdminProjectInitiationDialog.tsx`, its test, and affected assertions in `features/leads/LeadDashboard.test.tsx` and `test/accessibility.test.tsx` under `frontend/src`.

- Replace the blocking test with rendered Admin and Sales cases for both unassigned states. Confirm the new cases fail before changing the dialog.
- Use the same resolved-state condition for button and form submission. Send the displayed version even when zero. Keep required fields, defaults permissions, pending and failed reads, conflict refresh and exact retry payloads intact.
- Label the read-only field optional. Show the eligible name or “Unassigned” with later-assignment guidance. Remove unconditional assignment claims from introduction, retry and confirmation copy.
- Verify mouse and keyboard submission, accessible labels and status announcements, narrow and desktop layouts, validation, loading, lookup retry, stale refresh, successful automatic assignment and replay after a changed default.

## 4. Integrate and verify — primary owner, AC1–AC4

Tasks 2 and 3 may run in parallel after 1 in Mode A. In Mode B perform them sequentially inline. Wait for both before integrated review. The primary owner resolves contract questions. No migration, dependency change, default settings rewrite or deployment is planned.

- Review the integrated diff for null handling, unintended grants or notifications, stale-version bypasses and misleading UI. In Mode A use the integrity reviewer followed by the verification runner. Perform equivalent checks inline in Mode B.
- Run `npm test --` with the named test paths relative to each workspace, including backend `tests/project-manager-assignment.test.ts` and `tests/project-manager-assignment.replica-set.test.ts`. Confirm Mongo tests actually run on a local replica set. Check AC1 with rendered interactions, AC2 with persisted and audited results, AC3 with both assignment paths and AC4 with transaction and replay assertions.
- In each workspace run `npm run typecheck`, `npm test` and `npm run build`. Finish with `git diff --check` and `git status --short`. Report outcomes, skipped checks, generated artifacts and residual risks. Rollback requires only reverting the scoped application change while retaining unassigned records.
