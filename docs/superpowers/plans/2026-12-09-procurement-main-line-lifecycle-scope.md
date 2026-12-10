# Main Line-specific Procurement lifecycle implementation plan

Date: 2026-12-09
Status: local implementation delivered and focused verification passed. Repository-wide verification is not clean; backend full run incomplete. Not deployed and no live index migration executed.

Source of truth: [approved specification](../specs/2026-12-09-procurement-main-line-lifecycle-scope-design.md), approved by the user after confirming independent inspection schedules per Main Line item. The specification's original status text predates that approval.

## Outcome and boundaries

Shared Procurement tabs retain their structure and show an explicit selected Main Line occurrence and room. Item operational records, recurring inspection schedules, task completion and history remain isolated by that occurrence. Existing project inspection plans, final signoff, payments and shared order induction retain their actual project/order scope.

No pricing, Finance, estimation, component order issuance, PM assignment-policy or project-closeout expansion. No dependencies expected. Implementation authorization will cover local code and verification only; deployment, live index changes, backfills, commits and external notifications remain separate actions.

## Evidence and contract decisions

1. `ProcurementProjectPage.tsx` passes project-only identity into lifecycle and induction; basket selection is local to `ProcurementBasketWorkspace.tsx`. Move selection ownership above these consumers, without changing bidding scope or pricing.
2. `ProcurementInspectionSchedule.ts` has no `projectId` field: `_id` currently is the project ID. New item rows need explicit project/source identity and a distinct deterministic ID. Legacy reads must retain the old `_id` path rather than assume every document has new fields.
3. `procurement-lifecycle/source.ts` builds lifecycle items from issued revisions and work assignments. Use the existing `procurementItemSourceSnapshot` approved source for selectable occurrences and pre-issue configuration; resolve issued lifecycle items separately. An approved item with no issued assignment can have a configured, not-started schedule, and empty operational history.
4. Canonical occurrence identity is project ID + approved source identity (estimate ID, version and review-round identity where supplied) + `sourceLineItemKey`. Persist the structured tuple and derive a deterministic scope ID. Main Line ID, name, room and issued assignment IDs are supporting lineage/display, not substitute keys. A source change with unproven continuity requires reconciliation; do not transfer schedules automatically.
5. Retain existing routes and add validated optional item scope to read DTOs, and explicit schedule/scope identity to new item commands. Unscoped requests retain defined project/legacy semantics and never select an item implicitly. Task IDs identify exact schedules; scope mismatch is an error. Existing permissions remain authoritative.
6. The visit index `{projectId, inspectedAt}` is unique for originals. It conflicts with independent simultaneous item visits. Prepare a named replacement uniqueness strategy that separates item scope from legacy/project visits, preserves original/correction and project-slot constraints, and never deletes immutable visits. The transition must be reviewed and dry-run before any live index operation.
7. Native has no dedicated `mobile/src/features/project-manager` inspection UI in the current tree. Preserve shared API compatibility and test existing native consumers; do not create a new native inspection feature implicitly.

## Execution and ownership

Specification and task plan approved; the user selected Mode A. Maintain one parent phase in progress, with bounded subtasks inside it. Before writers begin, capture fresh `git status --short`, all target diffs, and contents/hashes of relevant untracked files outside tracked deliverables. The current dirty baseline includes bidding backend/web/native changes and the execution-cost removal. Inspect existing target edits before assigning ownership; never restore, stage or reformat unrelated work.

In Mode A the primary owns shared contracts, source identity, route/OpenAPI integration, index-transition design and reconciliation. A backend implementer owns backend service/model work after the contract is frozen; a frontend implementer owns web components and tests; native work is a separate bounded slice only if a consumer change is necessary. No two writers own the same file. Backend subphases below run sequentially when they share services. Web and backend implementations may overlap only after the primary publishes the settled DTOs and error semantics. Integrity review follows all writers; final verification follows fixes. In Mode B perform the same sequence inline.

## Phase 1: scope contracts and source resolver

Dependencies: plan approval and execution choice. Acceptance: A3, A4, A6, A8.

Primary-owned files:

- `backend/src/contracts/procurement-lifecycle.ts`
- `backend/src/contracts/procurement-inspections.ts`
- `backend/src/contracts/procurement-progress.ts`, `procurement-handover.ts`, `material-verification.ts` in the same directory, where paginated scoped responses require additions
- `backend/src/domain/procurement-inspections.ts`
- `backend/src/services/procurement-lifecycle/source.ts`
- New `backend/src/services/procurement-lifecycle/item-scope.ts`
- `shared/procurement/inspections.ts` (currently re-exports backend types; preserve that boundary)

Define explicit project versus item scope, source tuple, schedule ID/version and task context. Resolve requested occurrences against approved source within the existing authorized transaction. Map them to zero or more legitimate issued assignment/order lines without joining by labels. Expose selectable approved occurrences and room labels without replacing issued lifecycle items or changing summary/signoff calculations. Resolve stale/removed source explicitly. Document request/response examples and old-client behavior in tests before dependent writers start.

Add `backend/tests/procurement-lifecycle-item-scope.test.ts` and transactional coverage for repeated catalog lines in different rooms, same names, different projects, pre-issue scope and changed source versions. Keep write fences and source digest checks intact.

## Phase 2: independent schedules, visits and transactional safety

Depends on Phase 1. Backend owner. Acceptance: A2, A3, A4, A6, A7.

Files:

- `backend/src/models/ProcurementInspectionSchedule.ts`
- `backend/src/models/ProcurementInspectionVisit.ts`
- `backend/src/services/procurement-inspection-schedule.service.ts`
- `backend/src/services/procurement-inspections.service.ts`
- `backend/src/domain/procurement-inspections.ts` (primary transfers ownership after Phase 1)
- `backend/tests/procurement-inspections.test.ts`
- `backend/tests/procurement-inspections.replica-set.test.ts`
- New `backend/tests/procurement-inspection-item-scope.replica-set.test.ts`

Add explicit scope metadata to new schedules and task/visit snapshots while preserving legacy documents and immutable corrections. Implement deterministic per-occurrence creation, exact-schedule CAS and idempotency, eligible-owner validation, independent next dates, and audited changes. Filter visits, findings, evidence references and changes before pagination/counting. Mixed-item historical visits retain one identity and expose only attributable portions; ambiguous evidence is not attributed to an item.

Keep `ProcurementInspectionPlan.ts` and project-wide two/three-visit completion semantics unchanged. New item completion must not accidentally satisfy project slots. Preserve legacy project schedule configuration/completion only through explicit project context. Test concurrent create/configure/complete, lost update, replay, same timestamp across items, corrections and legacy coexistence.

## Phase 3: issuance, tasks and evidence integration

Depends on Phase 2. Same backend owner, sequential with overlapping inspection services. Acceptance: A3, A6, A7, A8.

Files:

- `backend/src/services/project-purchase-order.service.ts`
- `backend/src/services/project-purchase-order-basket-issue.service.ts`
- `backend/src/services/project-purchase-order-request.service.ts`
- `backend/src/services/procurement-inspection-tasks.service.ts`
- `backend/src/services/procurement-lifecycle/evidence.ts`
- `backend/src/services/procurement-lifecycle-scheduler.service.ts`
- `backend/src/services/procurement-lifecycle-notifications.service.ts`, `backend/src/domain/procurement-lifecycle-notifications.ts` only for required scope identity/projection changes

Pass actual issued source-line identities into schedule startup inside existing order transactions. Start only matching configured schedules. Handle configuration after issue consistently using actual issue evidence. Keep project legacy scheduling explicit and do not start it as a substitute for missing item schedules. PM task titles/deep links include item/room, scope and schedule identity; completion advances only the exact assigned task. Evidence upload/read/completion authorization checks actor, project, occurrence and task, including stale tasks. Retain existing notification deduplication and test doubles; send no real notifications.

Extend issuance tests `project-purchase-order-basket-issue.replica-set.test.ts`, `project-purchase-order-request.replica-set.test.ts`, and the applicable individual issue suite; extend `procurement-lifecycle-evidence.replica-set.test.ts`, scheduler and notification replica-set suites. Test unrelated issuance, concurrent issuance/retries, two eligible owners where assignment fixtures permit, denied owner and cross-item evidence.

## Phase 4: scoped operational projections and API integration

Depends on Phases 1–3; backend services owner, with primary owning routes/contracts. Acceptance: A1, A3, A6, A8.

Files:

- `backend/src/services/procurement-lifecycle.service.ts`
- `backend/src/services/procurement-progress.service.ts`
- `backend/src/services/procurement-handover.service.ts`
- `backend/src/services/procurement-material-verification.service.ts`
- `backend/src/services/procurement-lifecycle/material-verification-source.ts`
- `backend/src/services/procurement-lifecycle/findings-bridge.ts`
- `backend/src/services/vendor-induction-read.ts`
- `backend/src/routes/procurement-lifecycle.ts`, `backend/src/routes/vendor-induction.ts`
- `backend/src/openapi/procurement-lifecycle.ts`, `backend/src/openapi/vendor-induction.ts`
- `backend/src/domain/route-operations.ts` only if the implemented operation inventory changes

Apply scope to item operational list/detail/history queries and mutation membership checks; preserve source digests, authorization and project summary calculations. Project/order payments and final signoff remain separate. Filter induction by verified linked order/vendor without cloning its records. Extend existing Procurement/Admin/PM inspection reads and configure/record/correct commands with explicit scope semantics. Reject invalid scope rather than treating it as absent. Keep API inventory and runtime validation aligned.

Extend `procurement-lifecycle-routes.test.ts`, `procurement-lifecycle-access.replica-set.test.ts`, `procurement-progress.replica-set.test.ts`, `procurement-handover.replica-set.test.ts`, `material-verification.replica-set.test.ts`, `vendor-induction-routes.test.ts`, `vendor-induction.replica-set.test.ts`, and `api-docs.test.ts`. Verify filtered totals beyond one page and unchanged project-level readiness.

## Phase 5: web context, panels and compatibility

Depends on Phase 1 DTO freeze; can develop with fixtures alongside backend Phases 2–4. Integrated verification waits for Phase 4. Frontend owner. Acceptance: A1, A2, A5, A6, A8.

Files:

- `frontend/src/features/procurement/ProcurementProjectPage.tsx`
- `frontend/src/features/procurement/ProcurementBasketWorkspace.tsx`
- New `frontend/src/features/procurement/ProcurementMainLineContext.tsx`
- `frontend/src/features/procurement/procurementLifecycleQueries.ts`
- `frontend/src/features/procurement/lifecycle/LifecycleWorkspace.tsx`
- `frontend/src/features/procurement/lifecycle/LifecycleShared.tsx`
- `frontend/src/features/procurement/lifecycle/lifecycleApi.ts`
- `frontend/src/features/procurement/lifecycle/InspectionsPanel.tsx`
- `frontend/src/features/procurement/lifecycle/ProgressPanel.tsx`
- `frontend/src/features/procurement/lifecycle/MaterialVerificationPanel.tsx`
- `frontend/src/features/procurement/lifecycle/HandoverPanel.tsx`
- `frontend/src/features/procurement/WorkOrderVendorInduction.tsx`
- `frontend/src/features/project-manager/PMScheduledInspection.tsx`

Lift selection above basket/lifecycle/induction and use a validated URL occurrence identity. Auto-select only the single eligible item; require selection for multiple items. Show item/room context in headings and retain explicit project/legacy views. Include full scope in query keys, reset pagination and form state, prevent stale response rendering, and guard switching dirty forms. Bind pending writes to their original scope and invalidate all affected scoped/project task queries appropriately. Preserve automatic bidding radios and the removed execution-cost panel.

PM task links open exact schedule/item context and preserve project-plan UI separately. Audit existing native API types and task navigation consumers; the current tree has no dedicated native PM inspection screen. Inspect `mobile/src/features/procurement/VendorInductionStaffSection.tsx` and `VendorInductionWorkbook.ts` for shared changes. Modify those only if the additive induction contract requires it. No new native screen is in scope; unsupported item writes fail explicitly and legacy reads remain valid.

Tests: add `ProcurementMainLineContext.test.tsx`; extend `ProcurementBasketWorkspace.test.tsx`, lifecycle workspace/inspection/progress/material/handover rendered tests, `ProjectVendorInduction.test.tsx`, `PMScheduledInspection.test.tsx`, and native `VendorInductionWorkbook.test.ts` if affected. Cover keyboard selection, long names, empty/pre-issue items, errors, source revision changes, stale URLs, rapid switching, dirty forms, pending mutations and mobile width.

## Phase 6: index-transition preparation and rollout package

Design depends on Phases 1–2; final package depends on integrated implementation. Primary owner. Acceptance: A2, A4, A6, A8.

Prepare new `backend/scripts/procurement-inspection-item-scope-index.ts` with read-only dry-run default, explicit target identification, index inventory, duplicate/conflict reporting, idempotency and explicit write opt-in. Add `backend/tests/procurement-inspection-item-scope-index.replica-set.test.ts` for disposable test databases only. Record exact desired indexes and rollback steps in this plan during implementation.

The old project/timestamp unique index cannot remain effective for independent simultaneous item visits. Inspect deployed index definitions before proposing the exact replacement sequence. Preserve project-slot and correction uniqueness; add deterministic schedule uniqueness and scoped history/task query indexes. Do not rely on application `syncIndexes` or startup auto-index behavior for live rollout. No legacy record attribution/backfill is permitted.

Rollout sequence: obtain target-specific backup/restore evidence and dry-run reports; deploy compatible readers and guarded writers; execute separately authorized index transition with conflicting writers paused; verify indexes and integrity; enable item scheduling only after backend/web consumers are compatible. This plan does not authorize those live actions. Rollback pauses item writers and retains item-aware readers/task completion or explicitly pauses completion too; never run an older singleton writer against new records. Retain all new and historical data.

## Phase 7: integrated review and verification

Depends on all writers finishing. Primary integration owner; Mode A uses `integrity_reviewer`, fixes, then `verification_runner`. Acceptance: A1–A8.

Start with focused tests above, then run:

- `cd backend && npm run typecheck && npm test && npm run build`
- `cd frontend && npm run typecheck && npm test && npm run build`
- Native typecheck and affected tests using existing `mobile/package.json` scripts after checking the current baseline. Report unrelated baseline failures separately; do not hide them or expand scope to fix them.
- `git diff --check` and `git status --short`, reconciled against the captured initial dirty/untracked baseline.

Use replica-set fixtures for transactional paths. Include two unequal projects, multiple items/rooms and actors, legacy/new schedules, simultaneous completion, retry/CAS conflicts, unauthorized evidence, paginated histories and source changes. Verify immutable project inspection counts/signoff and unchanged order/payment behavior.

Run rendered interaction/accessibility checks and browser verification at desktop, tablet and mobile widths with synthetic local data: switch items/tabs during slow reads, failed saves and pending mutations; inspect URL/back navigation, labels, focus, overflow and network errors. Do not mutate real project records for QA. Report temporary artifact paths and remove only task-created disposable outputs.

Final handoff lists changed files, exact checks and results, unrun checks, preserved prior work, index/deployment actions not executed and remaining risks. Do not call the work complete if necessary verification remains blocked.

## Remaining blockers and approvals

No further business decision is currently required. Independent schedules and legacy/project exceptions are covered by the approved specification. Implementation is authorized in Mode A. Live rollout additionally requires target-specific index inventory, backup/rollback evidence, final dry run and separate authorization. Exact index replacement mechanics are an implementation validation item, not permission to mutate a live database.

## Implementation evidence log

- Baseline captured before writers: `/var/folders/8j/zd8v148d3qs4hdqtz2sncbjm0000gn/T/lisno-item-scope-5btnh_ym` (status, binary tracked diff, untracked hashes).
- Phase 1 implemented: optional `source.itemScopes`, deterministic approved-source tuple, independent source resolver. Source digest and project summary calculations preserved.
- Phases 2–5 in progress in non-overlapping backend schedule, backend operational and frontend ownership groups. Primary owns routes/OpenAPI, scope resolver and migration package.
- Audit found necessary additional paths: workflow task DTO/OperationalTaskQueue links and lifecycle evidence model. These are identity plumbing within approved scope, assigned explicitly to backend/frontend owners.
- Initial scope identity and index-transition tests: 2 files, 6 tests passed on disposable replica set. No live database/index actions.
- Index package uses `inspection_original_scope_time` (`projectId,scopeId,inspectedAt`, unique original visits), `inspection_scope_history` and `inspection_schedule_item_scope` (unique project/scope for item schedules). Missing scope remains the legacy null bucket. Apply verifies replacements before removing old `projectId_1_inspectedAt_1`; rollback refuses incompatible timestamps and retains additive readers/indexes/data.
- Native baseline typecheck fails at existing `mobile/src/features/design-plans/DesignSignoffPanel.tsx:62` because `awaiting_designer_renders` has no label. No native application edits have been made for this task.
- Broad API-doc suite exposed existing unrelated schema/expectation failures (Mode tiers, Design workflow, client-decision copy and stale route-count expectations). Scoped API tests are being checked separately; integrated verification will report exact results.

### Integrated review and browser evidence

- All owned implementation slices integrated. Integrity review found and verified fixes for item handover-history attribution, archived evidence access and missing core index protection. Final urgent-finding evidence regression passed 9/9 tests after correcting its handover-purpose branch.
- Handover revisions now carry optional immutable command `scopeId`; unscoped/legacy project actions remain in explicit project history. Item histories filter attribution before pagination, and unrelated revision details return unavailable.
- Project inspection history preserves item visits from retired sources, with persisted item/room labels and read-only project-context presentation. Committed proof remains accessible via immutable links; new writes still require current scope.
- Scope-time transition now also validates/creates original slot and visit revision uniqueness plus history/owner query indexes. Dry-run reports original slot/revision duplicates and malformed scope data. Guard fails closed on missing/weakened core protection. Index suite: 5/5 passed on disposable replica set.
- Browser verification used a temporary synthetic fetch-intercepted harness around the actual provider and lifecycle workspace with production Procurement CSS. Distinct rooms showed 2-day and 3-day schedules, correct URL context, guarded unsaved changes, cleared discarded notes, and no horizontal overflow at 390, 768 or 1440px. Desktop/mobile screenshots were visually inspected. No real project requests or records were changed.
- Temporary QA entry, HTML, screenshots and listed Playwright session artifacts were removed; loopback Vite server 5183 and task browser were stopped. Snapshot baseline remains in the system temporary folder for preservation verification.
- Baseline preservation check: every original untracked path still present; only this task's plan content changed among baseline untracked files at that check. Other original untracked application files remained byte-identical. No staging/reset/commit occurred.

### Prepared operator commands (not executed on a live target)

Run from `backend/`, with `MONGODB_URI` supplied securely in the environment and an explicitly authorized database name. Never include the URI in a report or shell argument.

1. Read-only inventory: `npx tsx scripts/procurement-inspection-item-scope-index.ts --database=<authorized-target>`.
2. Resolve all reported conflicts, malformed scopes and duplicate groups without automatic attribution or deletion. Verify a restorable backup and pause all inspection writers. Run the read-only command again immediately before application.
3. Separately authorized application: append `--apply --backup-verified --writes-quiesced --index-metadata=/absolute/new-index-backup.json`. Metadata creation is exclusive; do not reuse an existing path. Verify `replacementsPresent: true`, `legacyPresent: false`, empty conflicts and zero invalid/duplicate counts before resuming item writes.
4. If interrupted, keep writers paused and rerun inventory; the application path is idempotent and creates/verifies replacement protection before dropping the old timestamp index.
5. Rollback requires another backup, fresh read-only report and paused writers. Append `--rollback --backup-verified --writes-quiesced --index-metadata=/absolute/new-rollback-metadata.json`. It refuses timestamps that cannot satisfy the old uniqueness rule, preserves additive indexes and every record, and makes the item write guard unavailable. Keep item-aware readers deployed; this does not authorize an older singleton writer or database restoration.

No migration command was run against the user's application database. All index writes during verification were confined to disposable test replica sets.

## Final verification and limitations

### Passing integrated checks

- Backend: `npm run typecheck` and `npm run build`, exit 0.
- Frontend: `npm run typecheck` and `npm run build`, exit 0; existing large-chunk warnings retained.
- Backend focused: `npm test -- tests/procurement-inspection-item-scope.replica-set.test.ts tests/procurement-inspection-item-scope-index.replica-set.test.ts tests/procurement-lifecycle-item-scope.test.ts tests/procurement-inspections.test.ts tests/procurement-inspections.replica-set.test.ts tests/procurement-lifecycle-evidence.replica-set.test.ts tests/procurement-progress.replica-set.test.ts tests/procurement-handover.replica-set.test.ts tests/material-verification.replica-set.test.ts tests/procurement-lifecycle-routes.test.ts --fileParallelism=false --hookTimeout=60000 --testTimeout=60000`: 10 files, 74 tests passed.
- Frontend focused: `npm test -- src/features/procurement/ProcurementMainLineContext.test.tsx src/features/procurement/lifecycle/LifecycleWorkspace.test.tsx src/features/procurement/lifecycle/ProgressPanel.test.tsx src/features/procurement/lifecycle/MaterialVerificationPanel.test.tsx src/features/procurement/ProjectVendorInduction.test.tsx src/features/project-manager/PMScheduledInspection.test.tsx src/features/workflow/OperationalTaskQueue.test.tsx src/features/procurement/ProcurementBasketWorkspace.test.tsx --fileParallelism=false`: 8 files, 158 tests passed.
- After a broad-run-only refresh-error timeout, `npm test -- src/features/procurement/lifecycle/ProgressPanel.test.tsx --maxWorkers=1`: 32/32 passed in 6.21 seconds. No code or test weakening was needed. This does not erase the broad-run failure.
- New item-scope API documentation assertion passed independently. Native `npm test -- VendorInductionWorkbook.test.ts --runInBand`: 2/2 passed.
- Final integrity review: no remaining confirmed implementation blocker. Reviewed exact source identity, issuance, schedule CAS, evidence privacy/replay/archive links, scoped pagination, project readiness preservation and index transitions. Final evidence commit-time source fence was verified in existing Design signoff coordination; no redundant fence added.
- Browser results are described above; synthetic local verification only.

### Broad checks and unresolved limitations

- Full frontend `npm test -- --maxWorkers=2`: exit 1; 486 files passed, 34 failed; 8,442 tests passed, 177 failed; 3 worker errors. Includes a progress refresh-error timeout that passed in both focused verification and the isolated final rerun. Not every broad failure was classified.
- Full backend `npm test -- --fileParallelism=false --hookTimeout=60000 --testTimeout=60000`: terminated with Ctrl-C (exit 130) after prolonged timeouts and unrelated failures. No final total; full backend verification remains incomplete. The server index-initialization test had a very long timeout; a bounded baseline timeout does not conclusively classify that failure.
- Isolated pre-change copy reconstructed from HEAD plus the captured initial dirty patch and original untracked application files confirmed: six API-doc failures (82 passed), the active-PM basket fixture failure, three individual issuance completion failures, and ten enterprise frontend fixture failures (66 passed). These comparisons did not reset or modify the shared worktree. Baseline issuance also had a concurrency timeout.
- Native `npm run typecheck` remains blocked by the existing missing `awaiting_designer_renders` label at `mobile/src/features/design-plans/DesignSignoffPanel.tsx:62`. No new native screen was introduced.
- This is not a clean full-repository verification result. Focused scope behavior is verified; broad-suite failures/instability remain separately reported.

### Preservation, artifacts and rollout

- `git diff --check` passed. Final status was recorded in `/tmp/lisno-scope-final-status.txt`; the worktree intentionally contains prior and current uncommitted changes.
- Test logs retained for diagnosis: `/tmp/lisno-scope-backend-focused.log`, `/tmp/lisno-scope-frontend-focused.log`, `/tmp/lisno-scope-backend-build.log`, `/tmp/lisno-scope-frontend-build.log`, `/tmp/lisno-scope-backend-full.log`, `/tmp/lisno-scope-frontend-full.log`, and `/tmp/lisno-scope-baseline-*.log`.
- Isolated baseline copy: `/tmp/lisno-scope-baseline-h9jgacjx`. Build outputs under `backend/dist` and `frontend/dist` are ignored artifacts. Temporary browser harness/screenshots were removed; task-created browser and development server stopped. No verification commands remain running.
- No dependencies or lockfiles changed for this task. No commits, staging, production data/configuration changes, notifications, deployment, seed/backfill or live index migration occurred.
- Activation requires separately authorized database preparation using the guarded migration package above. The application fails closed for item schedule writes until required indexes are verified; legacy history remains intact. Deployment and full-suite remediation are not represented as completed.
