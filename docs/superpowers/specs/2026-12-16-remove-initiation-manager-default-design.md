# Remove manager defaults from project initiation

## Goal
Remove the Project Manager section from the Initiate project side panel for every supported role. Site Manager and Project Manager are the same responsibility. Super Admin assigns it later through the existing project assignment workflow.

## Current behavior and evidence
- `AdminProjectInitiationDialog.tsx` already omits the manager section for Sales initiation, but other modes still query defaults, display Project Manager (optional), show automatic-assignment help and a Project defaults button, and depend on loading defaults before submission.
- `admin-project.service.ts` still resolves and assigns the default manager for non-Sales initiation. Hiding the field alone would retain hidden assignment.
- `procurement-project-identity.service.ts` selects active `site_manager` users and delegates to `setProjectManagerAssignment`. Reuse this canonical assignment; do not create a second Site Manager field.
- The worktree contains the completed Sales-field removal and its tests/docs. Preserve these changes, including nullable Sales ownership and existing assignment/replay protections.

## Requirements and scope
1. Remove the manager input, automatic-assignment hint, defaults button/panel entry, manager retry UI, defaults lookup and defaults-related submit dependency from the shared initiation panel.
2. All newly created projects through this initiation service start with `programManagerId: null`, regardless of a configured default. Remove automatic default resolution from this creation path and its audit claims.
3. New frontend requests omit `projectManagerDefaultVersion`. Retain compatibility with valid legacy requests containing that field without using it to assign or block creation. Preserve receipt fingerprints and idempotent replay; replay must never clear a manager assigned later.
4. Super Admin continues to assign Project Manager through existing project People & assignments controls. Preserve current operation-specific authorization, stable IDs, task synchronization, version checks and audits. No new assignment workflow or permission expansion.
5. Preserve remaining form validation, client handling, Sales self-assignment/unassigned Admin behavior, retry handling and existing project owners.

## Non-goals
No global removal of Project defaults configuration or changes to other creation services, designer workflows, financial rules or approval history. No role/schema rename, new dependencies, backfill, migration, commit, push or deployment.

## Data, API and UX impacts
Use the existing nullable Project.programManagerId; no database migration. Update relevant API descriptions to describe this service's unassigned creation behavior. Remove obsolete manager-name success messages and report creation accurately. Existing downstream actions that require an assigned manager retain their safeguards. No environment flag: local and production execute the same behavior after deployment of the same source.

## Assumptions, constraints and risks
The requested removal covers the entire screenshot section, including Project defaults, and hidden automatic assignment. The existing Super Admin assignment workflow is the intended replacement, consistent with the user's earlier direction. Global configuration may still serve other consumers and must not be removed indiscriminately. Shared dirty files require per-target diff review before edits. Legacy retry compatibility and default-related tests need focused regression coverage. Existing baseline test failures must be reported separately.

## Acceptance criteria
- AC1: Admin, Super Admin and Sales initiation render no manager field, defaults button, defaults loading/error/retry UI or defaults network request.
- AC2: Creation succeeds independently of missing, inactive, changed or unavailable manager defaults; newly created projects have no assigned manager or misleading default-assignment audit.
- AC3: Legacy version-shaped requests remain compatible; replay preserves existing projects and later manager assignments.
- AC4: Existing Super Admin assignment can assign the same canonical Site/Project Manager, with current authorization and task synchronization preserved; Sales changes remain intact.
- AC5: Focused rendered interaction/accessibility tests, backend creation/replay tests including relevant replica-set coverage, affected typechecks/builds and diff hygiene are recorded. Validate desktop/mobile form rendering and clearly identify baseline failures.

## Rollout and rollback
Deploy compatible frontend/backend source together through the normal manual Render process. No production action is authorized by this specification. Rollback must tolerate existing null manager values and preserve subsequent assignments; never backfill owners automatically.

## Open decisions
None under the stated scope.
