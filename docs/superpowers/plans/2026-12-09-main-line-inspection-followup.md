# Main Line inspection follow-up implementation plan

Date: 2026-12-09
Status: Local implementation delivered. Focused integrated verification passed; native typecheck and broader-suite limitations remain documented below. Not deployed.

Current parent phase: final handoff. Phase 1 read-only audits completed; exact vendor/PM verification and reopening sources verified. Parallel owners: followup_core (persistence/commands), followup_notifications (delivery/feed/scheduler), followup_web (web/native feature consumers); primary owns contracts, authorization, routes, evidence access and task integration. Baseline: `/tmp/lisno-followup-initial-status.txt`, `/tmp/lisno-followup-initial.patch`, `/tmp/lisno-followup-untracked-baseline/`.

Source of truth: [Approved specification](../specs/2026-12-09-main-line-inspection-followup-design.md).

## Approved outcome

Each incomplete issued Main Line occurrence requires a two-/three-day inspection schedule. Due-day and daily overdue in-app reminders continue until vendor completion is verified by the PM for the complete current execution coverage. Procurement can manually remind, escalate immediately after the deadline, and reassign to an active PM or Designer assigned to that project. Escalations notify the inspector and all active Super Admins. Preserve original deadlines, immutable history and exact Main Line/room scope.

## Execution boundaries

Follow the approved specification's calendar-day, project-timezone, manual daily cooldown, completion and reopen rules. No new order approval gate, Finance behavior, external messaging channel or completion-verification authority is introduced.

Capture `git status --short`, relevant tracked diffs and hashes/copies of existing untracked targets before implementation. The current Main Line scoping, pricing and PM work is already dirty; extend it rather than replace it. Do not stage, reset, clean, commit, push, deploy, run live migrations or send real notifications. No dependency/lockfile change is expected.

Keep only one parent phase in progress. Mode A may delegate the bounded slices identified below; Mode B executes the same sequence inline. Shared contracts and integration files belong to the primary agent.

## Phase 1: Contract and lifecycle reconciliation

**Dependency:** task-plan approval and execution-mode selection.

**Owner:** primary agent. Safe independent read-only audits in Mode A: completion lineage; recipient authorization and notification consumers. No concurrent writers yet.

1. Trace the current assignment, issued revision, vendor submission, execution round and PM verification relationship using `backend/src/services/vendor-execution.service.ts`, `vendor-execution-inventory.ts`, `vendor-execution-access.ts`, `execution-priority-deadlines.ts`, and models `VendorWorkAssignment`, `VendorExecutionState`, `VendorExecutionReview`.
2. Define one authoritative inspection-obligation resolver using the existing stable source tuple and all current execution coverage. Plan new `backend/src/services/procurement-inspection-obligation.service.ts`; share the resolver between reads, commands, tasks and scheduler. Do not copy a less strict join from another feature.
3. Reconcile project completion, source retirement, missing coverage and reopened rounds. Missing/invalid completion must not become completed. Retired scopes must not acquire new tasks. Confirm a durable reopening timestamp exists; report a contract blocker before inventing one.
4. Freeze DTOs, command schemas, event identity, recipient matrix, completion fencing and notification links. Expand only assigned inspectors' permissions.

**Primary-owned contract files:**

- `backend/src/contracts/procurement-inspections.ts`, `procurement-notifications.ts`
- `backend/src/domain/authorization.ts`, `route-operations.ts`
- `backend/src/openapi/procurement-lifecycle.ts`
- `frontend/src/api/types.ts`

**Proposed API additions:** POST commands under `/procurement/projects/:projectId/lifecycle/inspection-schedule/remind`, `/escalate`, `/reassign`, using `scopeId`, `taskId`, expected schedule version and idempotency key; escalation/reassignment require reason and reassignment requires owner ID. Add a narrow assigned-inspector read/record route usable by PM and Designer while retaining existing PM routes. Final route names and registration are reconciled here before parallel work.

**Acceptance:** spec criteria 1, 5, 6, 8; exact contract and file ownership communicated to all writers. If current completion data cannot support the approved rule, stop the dependent slice and report the specific gap.

## Phase 2: Persistence, obligation and commands

**Dependency:** Phase 1 contract frozen.

**Owner:** backend implementation slice; primary retains route registry and shared contracts.

**Expected files:**

- `backend/src/models/ProcurementInspectionSchedule.ts`
- New `backend/src/models/ProcurementInspectionFollowupEvent.ts`
- New `backend/src/services/procurement-inspection-obligation.service.ts`
- New `backend/src/services/procurement-inspection-followup.service.ts`
- `backend/src/services/procurement-inspection-schedule.service.ts`
- `backend/src/services/procurement-inspections.service.ts`
- `backend/src/services/procurement-inspection-tasks.service.ts`
- `backend/src/services/procurement-lifecycle/evidence.ts`
- `backend/src/domain/procurement-inspections.ts`

Implement active assigned PM/Designer eligibility, mandatory setup projection, audited commands, immutable deadline retention, daily manual-reminder cooldown and per-task/owner escalation deduplication. Preserve existing issued-work activation and recording recurrence. Reassignment does not change task identity or deadline. Record completion/reopen references without deleting historical tasks/events.

Fence completion and follow-up against source, assignment and vendor verification changes in transactions. If authoritative vendor mutations need an additional shared fence, the primary agent owns the minimal edits in `vendor-execution.service.ts`; preserve existing verification behavior. Evidence upload/recording must authorize the current assigned inspector and exact task. Inactive/unassigned inspectors are not silently replaced.

**Tests:** new `backend/tests/procurement-inspection-followup.replica-set.test.ts` and obligation-focused tests; extend `procurement-inspection-item-scope.replica-set.test.ts` and lifecycle evidence tests as needed. Exercise asymmetric projects, two rooms, partial coverage, stale rounds, Designer permission denial, reassign/record races and completion/reopen races.

**Acceptance:** spec criteria 1, 3, 5, 6, 7, 8.

## Phase 3: Reminder scheduling and scoped delivery

**Dependency:** Phase 2 obligation and command persistence stable.

**Owner:** notification/backend slice; do not overlap Phase 2 writers on schedule/services.

**Expected files:**

- `backend/src/services/procurement-lifecycle-notifications.service.ts`
- `backend/src/services/procurement-lifecycle-scheduler.service.ts`
- `backend/src/domain/procurement-lifecycle-notifications.ts`
- `backend/src/models/ProcurementLifecycleNotification.ts`
- `backend/tests/procurement-lifecycle-notifications.replica-set.test.ts`
- New `backend/tests/procurement-inspection-reminders.replica-set.test.ts`

Extend the leased scheduler to derive current item-level obligations independently of project physical-inspection slots and lifecycle setup short-circuits. Missing schedule setup alerts go to responsible Procurement. Due-day and daily overdue alerts go to the inspector; manual escalation targets inspector and active Super Admins. Read filters must allow inspector-specific notifications without exposing finance or another recipient's alerts.

The existing scheduler resolves project conditions globally and broadcasts to Procurement/Admin recipients; update resolution and recipient ownership so inspector alerts are not accidentally resolved or broadcast. Use current task/recipient/date identity, retry-safe writes, and no historical catch-up notification storm. Resolve completed/reassigned conditions without deleting audit history.

**Acceptance:** spec criteria 2, 3, 4, 7; test midnight boundaries, concurrent workers, lease recovery, cooldowns, former-owner removal, current completion and notification privacy.

## Phase 4: API, task access and compatibility integration

**Dependency:** Phases 2–3.

**Owner:** primary agent, avoiding backend slice overlap.

**Expected files:**

- `backend/src/routes/procurement-lifecycle.ts`, `project-workflow.ts`
- `backend/src/services/project-workflow.service.ts`
- Contract/authorization/OpenAPI files owned in Phase 1
- Relevant route service wiring in the existing application composition root, identified before editing
- `backend/tests/procurement-lifecycle-routes.test.ts`, `project-workflow-routes.test.ts`, `api-docs.test.ts`

Register narrow inspector read/record operations and follow-up commands; preserve old PM endpoints. Make Designer scheduled tasks visible only for their assignments. Keep old clients valid with additive optional response fields; backend remains authoritative for actions. Align route inventory, runtime schemas and error responses. Ensure schedule/notification links carry exact scope/task identity.

**Acceptance:** spec criteria 4, 5, 8, 9. Unauthorized commands and stale task/version requests fail without audit/notification side effects.

## Phase 5: Web and native consumers

**Dependency:** Phase 1 contracts. In Mode A, frontend work may run beside Phase 2 using fixed mocks; final integration waits for Phase 4.

**Owner:** frontend slice for `frontend/src/features/**`; primary owns API shared types and router integration. Separate native slice only if it has independent files and a free agent slot.

**Expected web files:**

- `frontend/src/features/procurement/lifecycle/InspectionsPanel.tsx`, `lifecycleApi.ts`, `lifecycle.css`
- `frontend/src/features/project-manager/PMScheduledInspection.tsx`
- `frontend/src/features/workflow/OperationalTaskQueue.tsx`
- `frontend/src/features/notifications/ProcurementNotifications.tsx`, `ProcurementNotificationInbox.tsx`, `procurementNotificationApi.ts`, `NotificationBell.tsx` where recipient presentation requires it
- `frontend/src/app/router.tsx` and Designer task entry integration as required by the existing task route
- Matching rendered tests, including new follow-up interaction tests

Show Main Line/room, owner role, due/overdue state, last inspection/follow-up, required setup and verified completion. Add accessible remind, escalate and reassignment actions with reason input, current eligible choices, loading/error/stale states and immutable history. Reuse the inspection recording component for Designers through narrow routes, not unrestricted PM workspace access. Invalidate schedule, tasks, history and notification queries after actions.

The notification provider currently explicitly admits only Procurement/Super Admin; update both client visibility and server access for inspector-only delivery. Deep links must work for all intended roles.

**Native compatibility targets:** inspect `mobile/src/features/notifications/NotificationsScreen.tsx`, `NotificationsWorkspace.tsx`, `notificationPresentation.ts` and existing workflow/API consumers. Update only affected DTOs, role-safe presentation and links; do not add unsupported native controls or broad access. Verify native safely handles additive fields and can reach a supported inspection destination.

**Acceptance:** spec criteria 1, 4, 5, 8, 9; rendered role/action tests and browser checks at desktop/tablet/mobile widths, keyboard operation, empty choices, errors and stale scope.

## Phase 6: Migration and rollout readiness

**Dependency:** persistence and final queries settled.

**Owner:** primary agent or explicitly bounded migration owner; no live execution.

Inspect existing `backend/src/domain/procurement-inspection-scope-index.ts`, `backend/src/migrations/procurement-inspection-item-scope-index.ts` and corresponding script. Preserve previous readiness requirements. Add a separate follow-up migration/script only if new unique/event/query indexes require deployment; anticipated new paths are `backend/src/migrations/procurement-inspection-followup-index.ts` and `backend/scripts/procurement-inspection-followup-index.ts`.

Prepare read-only dry-run/conflict reporting and test idempotent migration/rollback on disposable replica-set data. No schedule, owner or completion backfill. Document rollout order: prerequisites and reviewed indexes, compatible backend/read APIs, clients, then scheduler activation. Commands requiring missing indexes fail explicitly.

Document scheduler shutdown before rollback; retain new events/Designer assignments/completion references. Older code must not silently ignore these semantics. Application and index rollback require their own authorization and compatibility review.

**Acceptance:** spec criteria 7, 10; backup/rollback prerequisites and exact outstanding live actions recorded. No production changes.

## Phase 7: Integrity review and integrated verification

**Dependency:** all writers finished, Phases 2–6 integrated.

**Owner:** primary. In Mode A use `integrity_reviewer`, resolve findings, then `verification_runner`; in Mode B perform the equivalent sequentially inline.

Run focused replica-set tests for follow-up/obligations/reminders, existing inspection scope/evidence tests, vendor verification regressions, authorization and route inventory tests. Run focused rendered frontend tests for inspection actions, PM/Designer recording, task links and notification privacy. Map results explicitly to all ten specification acceptance criteria.

Commands:

- Backend focused: `cd backend && npm test -- tests/<relevant>.test.ts`
- Frontend focused: `cd frontend && npm test -- <path-to-test>`
- Backend: `cd backend && npm run typecheck && npm run build`
- Frontend: `cd frontend && npm run typecheck && npm run build`
- Inspect mobile scripts and run affected contract/rendered tests and typecheck where available.
- Broaden test suites according to changed shared contracts; report existing failures separately, with reproducible evidence, rather than claiming success from focused tests alone.
- `git diff --check` and `git status --short`; compare baseline preservation. No lint claim: repository has no lint script.

Use synthetic browser fixtures for notification/role/inspection flows; never send real reminders. Record temporary artifact paths and remove task-created disposable UI fixtures after checking. Final report states changed files, exact checks/results, unrun checks, remaining risks, and migration/deployment actions not performed. Do not call partially verified work complete.

## Parallel ownership summary

After mode selection and Phase 1, backend persistence/commands and frontend feature UI can proceed independently against fixed contracts. Notification implementation follows stable persistence; native compatibility may run separately from web when no shared files overlap. Primary owns contracts, authorization registry, routes, composition, integration and plan updates. Review and final verification are sequential after all writers stop. Every agent must preserve pre-existing edits and may not touch another owner's files without coordination.

## Remaining blockers

No unresolved business decision remains after specification approval. Execution requires task-plan approval and the execution-mode choice. Technical dependencies are exact completion/reopen linkage, narrow Designer authorization and notification-recipient isolation; Phase 1 resolves these before writers proceed. Live activation additionally depends on separately authorized index readiness and deployment, which are outside this implementation authorization.


## Implementation and verification handoff

### Delivered behavior

- Independent Main Line obligations use current issued execution coverage, vendor submission and matching PM verification. Vendor submission alone does not stop reminders. Verification/reopening history is preserved; genuine reopening uses the execution round timestamp.
- Existing two-/three-day calendar schedules remain. Missing required setup is visible. Due-day and daily overdue in-app reminders target the active assigned inspector.
- Procurement can remind, immediately escalate a missed deadline to the inspector and active Super Admins, or reassign to an active project-assigned PM/Designer. Original deadlines remain unchanged; retry/cooldown enforcement and audited recipient IDs are persisted.
- Narrow inspector routes/task pages support PMs and Designers, including scoped inspection evidence and findings. Designers do not receive vendor-completion verification privileges or the general PM workspace.
- Procurement/Admin notification links resolve the exact Main Line/room. The production Designer finding bridge and notification links were corrected following integrity review and covered by regression tests.
- Native reads inspection notifications and scoped context; inspection recording remains explicitly web-only. Native authorization version and new operation mirror match this feature's backend policy.

### Principal files delivered

New backend services: `assigned-inspection-access.service.ts`, `procurement-inspection-obligation.service.ts`, `procurement-inspection-followup.service.ts`, `procurement-inspection-notification-delivery.ts`; new `ProcurementInspectionFollowupEvent` model. Extended schedule/inspection/task services and models, lifecycle summary/evidence/finding bridge, notification feed/scheduler, authorization, route operations, app wiring and OpenAPI.

New web `features/inspections/AssignedInspectionPage.tsx`; extended `InspectionsPanel`, lifecycle API/workspace, notification provider/inbox/bell, routes/navigation and authorization contracts. Native adds `features/notifications/InspectionNotifications.tsx` and integrates its inbox into `NotificationsWorkspace`; contract mirrors updated. Existing pricing and PM Site work preserved.

### Final checks

| Check | Result |
| --- | --- |
| Backend focused regression, 10 files | 146/146 passed |
| Frontend rendered/contract tests, 7 files | 62/62 passed |
| Native notifications and session authorization, 3 files | 9/9 passed |
| Native operation capabilities | 6/6 passed |
| Backend typecheck/build | Passed |
| Frontend typecheck/build | Passed; existing large-chunk warning |
| Native typecheck | Blocked by existing `src/features/design-plans/DesignSignoffPanel.tsx:62` missing `awaiting_designer_renders` label |
| Integrity review | Two findings fixed; re-review found no additional material defect |
| Browser QA | Actual inspection components at 390/768/1440 px; no horizontal overflow; keyboard escalation submitted exact scope/task/version/reason |
| Repository hygiene | `git diff --check` passed; no original untracked files removed |

Exact final commands, from their workspaces:

```text
backend:
npm test -- tests/procurement-inspection-followup.replica-set.test.ts tests/procurement-inspection-reminders.replica-set.test.ts tests/procurement-inspection-item-scope.replica-set.test.ts tests/procurement-lifecycle-evidence.replica-set.test.ts tests/vendor-execution.replica-set.test.ts tests/assigned-inspection-routes.test.ts tests/procurement-lifecycle-routes.test.ts tests/inspection-followup-openapi.test.ts tests/frontend-authorization-contract.test.ts tests/authorization-policy.test.ts
npm run typecheck
npm run build

frontend:
npm test -- src/features/procurement/lifecycle/InspectionFollowup.test.tsx src/features/inspections/AssignedInspectionPage.test.tsx src/features/notifications/ProcurementNotifications.test.tsx src/features/procurement/ProcurementMainLineContext.test.tsx src/features/procurement/lifecycle/LifecycleWorkspace.test.tsx src/features/project-manager/PMScheduledInspection.test.tsx src/api/authorization-contract.test.ts
npm run typecheck
npm run build

mobile:
npm test -- --runInBand src/features/notifications/InspectionNotifications.test.tsx src/features/notifications/NotificationsWorkspace.test.tsx src/core/session/authorization.test.ts
npm test -- --runInBand src/core/session/operationCapabilities.test.ts
npm run typecheck
```

The verifier's first native command additionally contained a nonexistent operations-test path; Jest ran the other three files successfully. The correct operations test was then run separately and passed. A final documentation-only OpenAPI adjustment describes the task-list response as an array rather than the generic lifecycle object; the focused OpenAPI test was rerun afterward.

### Acceptance trace and limits

Criteria 1–5 and 8–9: scope/isolation, setup, timing, recipients, role permissions, exact task identity, cooldowns, history, web controls and native read compatibility covered by the focused suites and browser checks. Criteria 6–7: exact coverage, vendor-only pending state, current-round verification, invalidated evidence, reopening, real reminder deduplication and real reassignment-versus-recording transactions covered. Verification-versus-reminder uses an explicitly simulated verification transition under the actual common transaction fences, not the full vendor verification command; the separate existing vendor-execution suite passed. Criterion 10: builds/typechecks and final checks above, with the native limitation disclosed.

Browser QA used synthetic fetch fixtures and actual components, not the full authenticated application shell. Six screenshots were captured and viewed, then task-created screenshots and temporary harness files were removed. Admin/Procurement click-through is covered by rendered tests; Admin full-shell browser navigation was not tested. No application console errors were found; the synthetic harness had a missing favicon 404.

Full repository suites, OCR, native app build and live end-to-end notifications were not run. Broad OpenAPI tests retain six previously observed unrelated failures; the legacy notification suite's four tests fail during payment fixture authorization before notification behavior (approved estimate source unavailable). Those failures are not claimed to be resolved by this task.

### Rollout and preservation

No new unique index migration is required for follow-up events: deterministic Mongo `_id` enforces event deduplication; existing notification uniqueness remains unchanged. The earlier Main Line schedule/visit index readiness prerequisite still applies, and no live migration was run. Deploy compatible backend and clients together; stop the new scheduler before rolling back to code that cannot interpret Designer assignments or completion references. Preserve additive events/closure records on rollback. No seed, backfill, commit, push, dependency change, production mutation or deployment was performed.

Logs: `/tmp/lisno-followup-final-*.log`, `/tmp/lisno-followup-core-races.log`; final status `/tmp/lisno-followup-final-status.txt`. Initial dirty snapshot and untracked copies are recorded at the top of this plan. Existing unrelated untracked application files remain byte-identical; the existing MainLineContext test was intentionally extended for notification navigation. Standard builds generated ignored `backend/dist` and `frontend/dist`. Temporary browser harness/server/session were cleaned up.
