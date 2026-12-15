# Remove initiation Sales field: implementation plan

## Authority and source of truth

The user approved the [specification](../specs/2026-12-16-remove-initiation-sales-field-design.md), this plan and Mode A execution. This plan implements AC1–AC6.

## Execution status and contract

- Task 1: nullable Lead ownership affects its model/repository/frontend DTO, Mongo mapping, project-status ownership arrays and chat-membership source IDs. Existing Admin summaries already support a null estimator. Owner-specific Sales access remains strict equality; no null-owner access is granted.
- Estimate creation for an authorized reader of an unassigned Lead must return an explicit ownership prerequisite. Estimate owners remain required. Existing Lead owner indexes are non-unique and require no backfill.
- Tasks 2–3 complete. Backend writer passed 39 memory/approval tests and 44 Mongo tests; consumer writer passed 44 chat/status tests. `sales_field_frontend` passed 65 focused tests/typecheck; browser checks for Admin/Super Admin/Sales at 1440/390px show no Sales field/lookups/overflow or axe violations and retain required-field focus.
- Tasks 4–5 complete: integrated integrity review found no remaining confirmed defects; independent verification completed with the baseline failures documented below. Root owns integration/documents. Initial dirty paths were only this plan and its specification. No new later-assignment workflow, automatic default owner, or production actions.
- AC5 clarification from verified authorization: Super Admin estimate writes remain forbidden (403); unrelated or stale Sales ownership returns 404. The new ownership-prerequisite guard is defense-in-depth and currently unreachable through authorized production route callers. Safe denial/no falsely owned Estimate is tested; a user-visible 409 prerequisite is not claimed. Existing unassigned project summaries remain explicit.
- Integrated test reconciliation: removed an obsolete omitted-estimator invalid-input case, preserved the established `PROJECT_LINK_CONFLICT` approval error code, and supplied the legitimate owner in a pre-existing owned-estimate fixture. Reviewer approved the corrections. Four remaining Lead-suite failures reproduce identically on untouched HEAD (two draft-save validation cases and two old Project Manager expectations). Baseline archive removed; comparison logs retained at `/tmp/lisno-sales-leads-{baseline,corrected}.log`. Final verifier is rerunning backend checks and builds.

Initial dirty-path set: only the untracked specification. Capture status and relevant per-target diffs again before writers begin. Preserve unrelated work. No dependencies, data backfill, migration execution, commit, push or deployment are planned.

## 1. Trace nullable ownership and settle contracts

Owner: primary agent. Dependencies: plan approval and execution-mode selection. Acceptance: AC2–AC5.

- Trace `Lead.ownerId` from Mongo model and repository types through memory/Mongo serializers, creation, summaries, list queries, access decisions, estimate creation, notifications and other owner-dependent consumers.
- Identify the exact public shapes requiring `string | null`. Preserve required ownership on existing Estimate records; do not propagate nullable ownership into unrelated records simply to silence type errors.
- Define unassigned behavior: Admin/Super Admin project and Lead owners are null when `estimatorId` is omitted; Sales-user creation uses the authenticated user; valid explicit legacy Admin assignments remain supported.
- Verify Admin initiator access and Super Admin visibility, with no automatic Sales access. Determine existing prerequisite/error conventions for operations that require an owner, without exposing unassigned records to unauthorized users.
- Check index behavior, transaction boundaries, audits, invitation independence and receipt fingerprints. Existing data remains unchanged; any newly discovered migration requirement must be surfaced before scope expansion.
- Record exact affected files and baseline focused-test results. Settle the cross-layer contract before parallel writers start.

Deliverable: evidence-backed ownership/consumer map and bounded file ownership recorded in this plan. Keep one parent task active at a time.

## 2. Implement compatible backend ownership

Owner: backend implementer in Mode A; primary agent in Mode B. Dependencies: task 1. Acceptance: AC2–AC5.

Ownership: affected `backend/` model, repository, service, contract/OpenAPI and test files. Primary agent owns shared cross-workspace contracts, if any; coordinate before editing them.

- Make Lead ownership nullable in the model and repository contract, and align memory/Mongo serialization and create/read behavior. Normalize genuinely absent legacy ownership explicitly where necessary, never into a fabricated ID.
- Update `admin-project.service.ts` to allow omitted Sales ownership for Admin/Super Admin, while rejecting invalid explicit IDs and preserving Sales self-ownership enforcement.
- Persist matching project/Lead ownership and honest null-owner audit values in the existing transaction. Preserve existing manager behavior, client validation, grants and invitation handling.
- Preserve receipt/fingerprint compatibility and exact retry semantics; replay must not reset an existing owner or duplicate project/Lead/invitation side effects.
- Update affected owner-dependent services to handle unassigned records safely. Require a valid owner before creating estimation work that needs one; preserve existing authorization and error-disclosure boundaries.
- Update API descriptions and response schemas where needed. Do not introduce a new Sales assignment endpoint or default-assignment rule.
- Add memory/HTTP and replica-set regressions for both administrative roles, Sales self-ownership, explicit legacy assignment, invalid assignments, unassigned visibility, two asymmetric Sales users, replay, and transaction rollback.

## 3. Remove the field and adapt presentation

Owner: frontend implementer in Mode A; primary agent in Mode B. Dependencies: task 1 contract; final integration depends on task 2. Acceptance: AC1, AC4–AC6.

Ownership: affected `frontend/` sources and tests, principally `AdminProjectInitiationDialog.tsx`, its tests, `LeadDashboard.test.tsx`, relevant API types and project summary/detail consumers. Do not edit backend or shared-contract files independently.

- Remove Sales search/selection controls, query, debounce state, selection errors/hints, validation, dirty-state contributions and submission blockers.
- Omit `estimatorId` in new UI requests. Preserve retry payload identity and all remaining required-field checks, focus handling and submission feedback.
- Preserve the existing Sales-user initiation path and Project Manager controls/behavior for applicable modes. Do not remove manager functionality while simplifying Sales logic.
- Replace handoff-success copy where no Sales owner exists. Render existing summary/detail ownership as explicitly unassigned with no invented user name or ID.
- Align frontend types only where backend contracts become nullable. Guard affected owner-dependent display/actions according to the settled contract.
- Add rendered tests for Admin, Super Admin and Sales-user paths: no Sales selector or lookup, successful submission, remaining validation, uncertain-response retries, unassigned summaries and accessible focus.

In Mode A, tasks 2 and 3 may run as two non-overlapping slices of one implementation parent task after task 1. Writers are not alone in the codebase: preserve others' changes, stay within assigned paths and share contract changes immediately. In Mode B, execute sequentially in the primary thread.

## 4. Integrate and review integrity

Owner: primary agent. Dependencies: both writers complete. Acceptance: AC1–AC5.

- Review the integrated diff and reconcile all nullable-owner consumers. Verify no fallback silently assigns an administrator/default user, no broad access check treats null as permission, and no Estimate owner is weakened.
- Confirm existing assignments and explicit older-client payloads remain valid. Preserve project/client identity, transaction guarantees, grants, audit actors, invitation behavior, manager assignment and immutable financial/approval history.
- In Mode A run `integrity_reviewer` on the completed worktree, resolve confirmed findings, then run `verification_runner`. In Mode B perform the equivalent review and verification sequentially.

## 5. Final verification and handoff

Dependencies: task 4 findings resolved. Acceptance: AC1–AC6.

| Criteria | Evidence |
| --- | --- |
| AC1 | All initiation modes render without Sales controls/requests; no selection-based submit blocker. |
| AC2 | Admin/Super Admin create project and Lead with null owners; authorized initiator can read the result. |
| AC3 | Sales self-ownership and explicit assignment rejection; two distinct Sales identities cannot access unassigned work. |
| AC4 | Existing-owner and legacy explicit-assignment compatibility; replay preserves owner; other validations/invitations/manager behavior pass. |
| AC5 | Null-safe summaries and clear authorized owner prerequisites; no falsely owned estimate or notification. |
| AC6 | Focused regression suites, replica-set integration, rendered/accessibility/browser checks, typechecks/builds and hygiene recorded. |

Start with the relevant cases in these existing suites, adding focused consumer tests identified in task 1:

```sh
# backend/
npm test -- tests/admin-projects.test.ts tests/admin-project-summary.test.ts tests/leads.test.ts tests/project-initiation-default-creation.test.ts
npm test -- tests/admin-projects-mongo.replica-set.test.ts tests/project-initiation-default-creation.replica-set.test.ts --maxWorkers=1
npm run typecheck
npm run build
# frontend/
npm test -- src/features/admin/AdminProjectInitiationDialog.test.tsx src/features/leads/LeadDashboard.test.tsx
npm run typecheck
npm run build
# repository root
git diff --check
git status --short
```

Include tests for every additional changed owner-dependent path and summary/detail component. Broaden according to the final contract impact; do not claim a full-suite pass from focused tests. Replica tests must use a replica set without weakening transactions. Run builds sequentially where release metadata is shared. There is no repository lint script.

Browser-check the changed form at desktop and mobile widths using synthetic data: field absence, remaining validation, keyboard submission, focus and no overflow. Run rendered accessibility checks. Verify actual submission behavior through backend integration tests rather than relying only on mocks.

Handoff includes affected files, exact commands/results, unrun checks, unrelated failures, remaining risks and temporary artifact paths. No new dependencies or local-only flags. No production mutation, migration, commit, push or deployment. Existing ownership remains intact; newly unassigned Leads require null-compatible application code during rollback. A later Sales assignment workflow is outside this approved scope.

## Final verification evidence

### Outcome and affected areas

Removed Sales selection, lookup, validation and payload ownership from `AdminProjectInitiationDialog.tsx`. Updated its tests and frontend Lead DTO. Existing Project Manager behavior is retained.

Backend changes cover the Lead model, repository type and memory/Mongo mapping, Admin initiation, OpenAPI descriptions, safe chat/status ownership handling, estimate creation guard and approval lineage validation. Estimate owners remain required. Existing assignments and valid legacy explicit assignments are retained; tests cover replay after a later assignment and asymmetric Sales access. No shared schema, dependency or migration execution was required.

### Integrated commands

```sh
# backend: exit 1; 253 passed, 4 baseline failures
npm test -- tests/admin-project-unassigned-sales.test.ts tests/admin-projects.test.ts tests/admin-projects-mongo.replica-set.test.ts tests/estimate-client-decision.test.ts tests/leads.test.ts tests/project-chat-membership.test.ts tests/project-status-service.test.ts tests/admin-project-summary.test.ts --maxWorkers=1
# frontend: exit 0; 65 passed
npm test -- src/features/admin/AdminProjectInitiationDialog.test.tsx src/features/leads/LeadDashboard.test.tsx
# backend and frontend, respectively: each exit 0
npm run typecheck
npm run build
# root: exit 0
node scripts/release.mjs verify-local
git diff --check
git status --short
```

Combined focused result: 318 passed, four pre-existing failures. Both builds and typechecks passed; release verification reported matching frontend/backend source release `79b5d5e6d16e121973c8cde70f393f1c20acc02029231a8930af63e70a796137`. The frontend build retains the existing large-chunk warning.

The four Lead failures were reproduced on untouched HEAD using an isolated temporary archive: two draft-save requests expect 200 but receive 400, and two commercial-approval tests expect an older default Project Manager value instead of null. The corrected worktree and baseline both yielded 44 passing and four failing Lead tests. Earlier baseline checks also found two untouched missing/inactive-PM-default tests inconsistent with the current optional-default resolver; these were not included in the final eight-suite run. No failures were concealed or waived as passing.

### Browser and review evidence

Synthetic browser validation covered Admin, Super Admin and Sales-user initiation at 1440px and 390px: no Sales selector, ownership lookup or page overflow; zero axe violations; empty submission focuses Client name. Existing Project Manager controls remain appropriate to each mode. Root inspected the mobile Admin screenshot. Screenshots: `/tmp/lisno-sales-field-{role}-{width}.png`. The synthetic Sales dashboard has an unrelated approval-refresh fixture alert; initiation checks passed. Temporary preview server stopped, no harness source changes retained.

Independent integrity review completed after correcting approval error-code compatibility; no remaining confirmed defects. Current permissions still deny Super Admin estimate writes with 403 and unassigned/unrelated Sales writes with 404. The internal 409 guard is defense-in-depth, not a verified user-visible prerequisite. No later Sales-assignment workflow was introduced.

### Limitations and artifacts

Full backend/frontend suites, OCR tests and production/deployed checks were not run. No commit, push, deployment, seed, migration or production mutation occurred. Builds are local verification artifacts; frontend currently targets the local API and production must use its normal build environment. Saved records were not backfilled or reassigned.

Logs: `/tmp/lisno-sales-final-*.log`, `/tmp/lisno-sales-leads-{baseline,corrected}.log`, `/tmp/lisno-sales-contract-corrected.log`. Temporary baseline archive removed. Ignored outputs include `backend/dist`, `frontend/dist`, TypeScript cache and `.release` metadata.
