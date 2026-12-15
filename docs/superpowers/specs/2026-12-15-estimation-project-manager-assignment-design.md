# Project Manager assignment after estimation project creation

## Goal
Remove Project Manager selection/display and its prerequisite validation from the estimation project-initiation side panel. Super Admin assigns the Project Manager to the resulting project through the existing People & assignments workflow, alongside Procurement.

## Current behavior and evidence
- Initial worktree is clean. No implementation changes have been made for this request.
- `frontend/src/features/leads/LeadDashboard.tsx` opens `AdminProjectInitiationDialog` with `assignmentMode="sales-manager"` for Estimator/Sales initiation.
- The shared dialog currently displays a disabled Project Manager input, rather than an editable dropdown, populated from `/admin/project-initiation-defaults`. Its submit checks require a ready default and send `projectManagerDefaultVersion`.
- `backend/src/services/admin-project.service.ts` resolves the default Project Manager for both Estimator/Sales and other initiation paths, assigns `programManagerId` and audits the default/version. Missing, inactive or stale defaults can therefore block estimator project creation even if the field is removed from the UI.
- `backend/src/services/estimate-project-handoff.ts` also resolves the default when approval creates a project for an older unlinked estimate.
- `frontend/src/features/admin/ProjectPeopleAssignments.tsx` already presents Procurement and Project Manager responsibilities. The Project Manager editor is `ProcurementProjectIdentityPanel`, despite its broader historical name.
- `backend/src/services/procurement-project-identity.service.ts` uses `setProjectManagerAssignment`, which updates the canonical project owner and existing site-execution task transactionally, with version checks and audit records. Eligible Project Managers use the internal `site_manager` role.

## Proposed behavior
1. The Estimator/Sales initiation side panel contains no Project Manager field, default-manager loading/error notice, retry control or default-version prerequisite.
2. Estimator/Sales can create a project/lead when the default Project Manager is absent, inactive or changed. Existing client, project, estimate-owner, scheduling and other validations remain enforced.
3. Newly created estimator projects begin with `programManagerId: null`. Do not silently select a shared default or another user. The project is visibly unassigned until an authorized assignment occurs.
4. Super Admin uses the existing project detail → People & assignments → Project Manager editor, beside Procurement, to choose an eligible active Project Manager and save the assignment. Reuse the existing stable IDs, transaction, audit and query invalidation behavior.
5. The legacy estimate-approval path must not reintroduce a default-manager requirement when it creates a previously unlinked estimator project. Existing linked projects keep their current owner.

## Scope and non-goals
- Scope: the estimation initiation presentation, its request contract/default prerequisite, estimator-specific backend creation, legacy estimation handoff, and the existing assignment workflow's unassigned state and synchronization.
- Preserve the shared dialog's non-estimator initiation modes and their current defaults unless a necessary shared-code adjustment preserves their behavior.
- Do not remove Project defaults configuration globally or alter designer-created projects as part of this change.
- Do not clear or reassign existing projects, migrate data, change Procurement assignment behavior, rewrite financial calculations or modify approval histories.
- Reuse current operation-specific permissions. Estimator/Sales cannot assign Project Managers. This request does not authorize a broad rewrite of existing scoped Sales Manager/admin assignment permissions.
- No deployment, commits, pushes, production mutation or external notifications are included.

## Data and API contract
- Continue using nullable `Project.programManagerId` as the canonical owner; do not add a second assignment field or join by display name.
- Omit `projectManagerDefaultVersion` from new estimator initiation requests. Preserve the field's compatibility for other initiation modes. For older estimator clients that still send a validly shaped version, treat it as a compatibility field and do not use it to block creation or select a manager.
- Do not accept an estimator-supplied Project Manager ID. Preserve strict payload validation and actor-scoped authorization.
- Keep initiation idempotency and retry fingerprints compatible with old receipts; retries must return the already-created project without resetting its manager, including after Super Admin assigns one.
- Audit estimator creation as initially unassigned, without claiming a default was used. Assignment continues to audit the actual actor and old/new owner through the existing assignment service.
- Update public types and OpenAPI descriptions where the estimator-specific contract changes. Keep memory and Mongo repository behavior aligned.

## UX and failure handling
- Remove only the Project Manager/default-related UI and submit blockers in the estimator side panel. Preserve focus management, accessible form labels, mobile layout, loading/error states for remaining controls and retry behavior.
- Show the unassigned Project Manager accurately in Super Admin project detail. The existing assignment editor must work before a site-execution task exists and synchronize an existing task when present.
- Preserve explicit errors for inactive/ineligible assignment choices and stale project versions. Refetch affected project/list/workflow/PM/access queries after assignment so the chosen manager receives only the correct project access.
- Operations genuinely requiring an assigned manager may continue to report that prerequisite; remove the creation prerequisite, not downstream authorization or reviewer safeguards.

## Invariants and risks
- Existing manager assignments, client identity verification, immutable approvals, issued reviewer history, financial baselines and Procurement ownership remain unchanged.
- Verify that downstream workflow generation represents an unassigned site-execution owner correctly and does not recreate a hidden default. Preserve recorded reviewers on issued approvals during later reassignment.
- The initiation form/service are shared by multiple roles; isolate estimator behavior and test the unaffected modes.
- The UI wording supplied by the user says dropdown, but the current implementation uses a default-manager display. The intended outcome is removal of that PM requirement from the estimator initiation side panel in either presentation.

## Acceptance criteria
- AC1: Estimator initiation renders without a Project Manager control or Project-default query dependency; creation succeeds with missing, unavailable and stale default-manager configurations.
- AC2: New estimator projects and new legacy-estimate handoff projects have no PM until assigned. Existing linked projects and idempotent retries preserve their current assignment.
- AC3: Super Admin can assign an active Project Manager from the existing responsibility panel, alongside the unchanged Procurement flow. Assignment updates canonical project/task ownership, access, audit and affected query caches consistently.
- AC4: Estimator requests cannot assign a manager; ineligible/inactive users and stale assignment versions remain rejected. Use two projects and asymmetric users to detect access leakage or stale ownership.
- AC5: Non-estimator initiation modes and unrelated validation still behave as before. Approval records, financial amounts and existing reviewer identities remain unchanged.
- AC6: Focused backend tests, transactional replica-set assignment/handoff coverage, rendered form and assignment interaction/accessibility checks, affected typechecks/builds and `git diff --check` pass. Record any unavailable or unrelated failing checks accurately.

## Assumptions and open decisions
The requested side panel is the Estimator/Sales project-initiation form opened from the estimation workspace. Super Admin's existing project assignment area is the intended destination; no new page or duplicate PM selector is needed. No further product decision is required for this bounded interpretation.

## Rollout and rollback
No data migration is required because project ownership is already nullable. Deploy compatible frontend/backend changes together through the normal release process after separate rollout authorization. Rollback must preserve projects created without a manager and any assignments subsequently made; never backfill or clear owners implicitly.
