# Optional Project Manager at project initiation

15 December 2026 · Proposed

## Goal and scope

Authorized users can initiate an otherwise valid project without a Project Manager (the `site_manager` role). Apply this consistently to Admin and Sales initiation, internal Designer creation, and estimate handoff when it creates a project.

Assumption — keep automatic assignment when a valid default exists. A manual opt-out would change the existing assignment policy and require a new user choice and request contract. No new picker, changes to existing projects, later assignment rules, downstream task requirements, or permission changes are proposed.

## Current behavior and evidence

- In `frontend/src/features/admin/AdminProjectInitiationDialog.tsx`, the read-only manager field depends on the defaults query. Both the button and submit handler require a ready default. Sales copy promises an assignment. The dialog test explicitly expects both missing-default states to block submission.
- In `backend/src/services/project-initiation-default-resolution.ts`, a missing record yields `unconfigured` at version 0. A missing, inactive, deleted or wrong-role user yields `unavailable` at the saved version. The resolver turns both into HTTP 409 errors. The creation transactions in `admin-project.service.ts`, `project.service.ts` and `estimate-project-handoff.ts` share this resolver.
- `backend/src/models/Project.ts` already defaults `programManagerId` to null. The admin request accepts an optional `projectManagerDefaultVersion`. No migration or new API field is needed.

## Requirements and safeguards

| Default at creation | Stored and audited programManagerId | Initiation dialog |
| --- | --- | --- |
| Ready | Eligible manager's stable ID | Show name and automatic assignment |
| Unconfigured or unavailable | Explicit null | Show “Unassigned” and explain that assignment can happen later |

Label the field optional. Allow button and keyboard submission in both unassigned states. Keep other required fields and role-specific checks intact. Use neutral success and retry text that remains accurate if eligibility changes before commit. Keep the existing defaults settings restricted to authorized users.

The server resolves eligibility inside the existing transaction. Preserve the observed default version in audit data, including zero. Send the displayed version for every resolved state. A changed version still causes a conflict and refresh before resubmission. A failed lookup is distinct from a confirmed missing manager. Retain loading and retry behavior for unresolved reads and propagate database errors. Preserve exact retries of uncertain submissions even if defaults subsequently change.

An unassigned project must confer no manager access or manager-specific notifications. Preserve actual actor, sales ownership, estimator and design assignments, workflow generation, approval history, and existing atomicity and deduplication. Never substitute another user. Reverting the initiation change requires no data rewrite. Existing unassigned records must remain readable.

## Risks and acceptance criteria

1. **Dialog** — Render Admin and Sales flows with each missing-default state. Verify accessible optional and unassigned text, enabled submission with otherwise valid inputs, keyboard submission, version zero handling and accurate confirmation. Check loading, lookup failure, retry and unrelated validation.
2. **Creation** — Exercise each creation path without a default and with an ineligible default. Verify one project, null manager in storage and audit, correct version, intact workflow and no access for the ineligible user. Cover estimate approval and handoff in the same transaction.
3. **Compatibility** — Verify eligible defaults still assign automatically, later authorized assignment works for an unassigned project, and changing defaults leaves existing projects untouched.
4. **Concurrency and integrity** — Verify stale versions fail without partial writes, replay returns the original result after defaults change, and concurrent requests remain deduplicated. Cover memory and Mongo replica-set behavior, including existing regression tests that currently expect rejection.

## Open decisions

None outstanding under the automatic-assignment assumption above.
