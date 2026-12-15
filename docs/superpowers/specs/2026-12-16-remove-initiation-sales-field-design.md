# Remove Sales selection from project initiation

## Goal

Remove the Sales field from the Initiate project side panel, including its lookup, validation and disabled-submit requirement. The user reiterated that the field must be removed after the separate Project Manager change.

## Current behavior and evidence

- `AdminProjectsPage.tsx` opens the shared `AdminProjectInitiationDialog.tsx` in its default mode, which displays the Sales search field and requires an active selection.
- `LeadDashboard.tsx` uses the Sales-user mode, which already associates creation with the signed-in Sales user.
- `backend/src/services/admin-project.service.ts` rejects Admin/Super Admin creation without `estimatorId`, then creates a project and Lead with that estimator as owner.
- Project `assignedEstimatorId` is nullable. `Lead.ownerId` is currently required in the Mongo model and repository contract. Hiding the control alone would leave creation broken.
- Initial worktree is clean. No implementation changes have been made for this request.

## Proposed behavior and scope

1. Remove the Sales control, search state, lookup requests, hints, errors, and selection-based validation/submission blockers from the shared initiation side panel.
2. New Admin/Super Admin requests omit `estimatorId`. Their projects start with no assigned Sales user; no arbitrary or default user is silently selected.
3. Sales-user initiation continues assigning the authenticated Sales user automatically, without a field. Preserve actor validation and rejection of attempts to create for another Sales user.
4. Preserve existing project and Lead assignments, idempotency receipts and replay behavior. A retry returns the existing project without resetting ownership.
5. Keep all unrelated project/client/intake validation, invitation behavior, Project Manager behavior and permissions unchanged.

## Persistence and API requirements

- Support an unassigned Lead for Admin/Super Admin initiation by making its owner nullable in the necessary persistence/repository/public contracts. Keep the project and Lead ownership consistent in the creation transaction.
- Trace owner-dependent summaries, list queries, access decisions, notifications and estimation actions. Unassigned must be explicit and must never grant access to unrelated Sales users or substitute the initiating administrator as a Sales owner.
- Admin/Super Admin can still see the created project under established access rules. Sales-owned lists continue to match the actual owner ID. Operations requiring Sales ownership must report that prerequisite rather than fail unexpectedly.
- Existing clients supplying an eligible `estimatorId` retain their behavior; invalid or unauthorized explicit assignments remain rejected. Update API descriptions to distinguish optional Admin assignment from authenticated Sales self-ownership.
- Preserve memory/Mongo parity, strict request validation, transaction coordination, audit actor IDs and receipt fingerprints. Creation audits record null ownership honestly.
- No existing data needs to be cleared or backfilled. Existing non-null Lead owners remain valid. Check indexes and null handling before implementation; do not run migrations or seeds.

## UX and permissions

- Remove the field completely rather than disabling or hiding it with CSS. Do not fetch Sales options for this form.
- Preserve accessible form labels, focus on remaining validation errors, submission feedback, uncertain-response retry, dirty-state handling and mobile layout.
- Show unassigned Sales ownership truthfully in existing project summaries/details. Do not retain success text claiming that a Sales handoff is ready when no owner exists.
- This request removes creation-time selection. A new later Sales-assignment workflow is not included or presumed to exist; it is a separate product change. No new role grants or automatic assignment rules are introduced.

## Risks and constraints

Making Lead ownership nullable affects more than the visible field. All affected consumers must be traced and tested; do not conceal missing ownership using invented IDs or names. Existing estimates and their owners are unchanged. Approval history, finances, Procurement, Project Manager assignment and the Material Configuration redesign remain outside scope.

## Acceptance criteria

1. Initiation side panels have no Sales selector, selection hint, lookup request or Sales-selection validation blocker.
2. Admin/Super Admin creation succeeds without `estimatorId`, with project and Lead explicitly unassigned and visible to the authorized initiator.
3. Sales-user creation retains self-ownership; unauthorized explicit ownership is rejected. Unassigned projects do not appear as owned work for unrelated Sales users.
4. Existing owners, older valid explicit-assignment requests and replayed requests retain their assignments. Remaining field validation, invitations and manager behavior are preserved.
5. Lists/details safely display unassigned state. Owner-dependent estimation actions give a clear prerequisite without granting access or creating falsely owned records.
6. Focused frontend rendered/keyboard tests, backend memory and replica-set creation/access tests, both typechecks/builds and diff hygiene pass. Browser-check the changed form on desktop/mobile. Report unrelated failures and unavailable checks accurately.

## Assumptions and open decisions

The repeated instruction to remove the field is interpreted as removal across the shared initiation side panel, with no automatic fallback. New Admin/Super Admin projects therefore remain unassigned. No approval for a new Sales-assignment screen or default-assignment policy is inferred.

## Rollout and rollback

Deploy compatible backend and frontend changes through the normal release process after separate authorization. No local-only flag. Existing ownership data is unchanged. Rollback must account for newly unassigned Leads; do not restore a backend that assumes every Lead has an owner without compatibility handling. No commit, push, deployment or production mutation is part of this implementation authorization.
