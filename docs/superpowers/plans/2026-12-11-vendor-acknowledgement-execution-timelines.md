# Vendor acknowledgement and execution timelines task plan

Status: specification and task plan approved; Mode A selected. Tasks 1–6 complete. Integrated verification passed for this change; two independently reproduced pre-existing test failures remain documented below. Baseline captured at /tmp/lisno-execution-ack-baseline; existing vendor-payment edits are preserved.

Source of truth: [approved specification](../specs/2026-12-11-vendor-acknowledgement-execution-timelines-design.md).

## Fixed scope
Combine required acknowledgement checklist and proposed start/completion dates; assigned Project Manager approves or requests revised dates. Preserve P1/P2/P3 at2/4/7working days and their existing immutable anchors. Reuse finalized Design calculation semantics exactly against the Execution matrix. Enforce authoritative priority and project boundaries on submission and approval. Preserve existing payment changes, financial gates, confirmed schedules, reporting obligations and historical evidence.

## Execution and ownership
No product edits until task-plan approval and execution-mode selection. Keep one parent task in progress.

Before writers start, capture `git status --short` and relevant per-file diffs under a task-specific temporary path. The worktree contains the prior vendor-payment implementation; understand and preserve those changes, particularly authorization, notifications, contracts and tests. No commits or staging.

In Mode A, use independent read-only audits first where useful: duration/snapshot lineage and vendor/PM state/authorization. Primary freezes the shared contract. Then backend and frontend writers may run in parallel on non-overlapping directories against that contract. One backend writer owns all timeline/activation/execution transaction changes to avoid races between writers. One frontend writer owns shared execution UI/API/query/test changes. Primary owns docs, cross-layer decisions and integration. Run integrity review after writers, then final verification after fixes. In Mode B perform these responsibilities sequentially in the primary thread.

## Dependency-ordered tasks

### 1. Freeze duration, snapshot, recovery and workflow contracts
Owner: primary; read-only audits in Mode A.
Dependencies: execution authorization.
Affected reads: `domain/designer-custom-costing-duration.ts`, `contracts/workflow-timelines.ts`, `domain/designer-workday-countdown.ts`, `services/designer-assignment.service.ts`, `services/project-workflow.service.ts`, `services/execution-priority-deadlines.ts`, execution models/services/access and project-manager consumers.

- Trace every supported execution activation path and its approved quotation/source identity. Identify repository-backed versus direct-Mongoose paths and exact current configuration reader.
- Freeze a phase-aware calculation signature preserving the Design wrapper and finalized assignment cap behavior. Define result provenance, no-custom/pending/custom boundary behavior and before-GST PMC value treatment through existing tests.
- Define Execution timing snapshot schema: project/approved review identity, calculation/schema version, configuration version and required inputs, band/column, duration/status, timezone, original activation instant, calculated dueAt, created/review actor/time and revision. Preserve existing Project plannedEndAt and original priority snapshots.
- Freeze date-only constraints DTO: earliest start date, priority identity/original deadline, calculated project due date, planned project deadline, effective latest finish date, timezone, timing status/source version and blockers. Use local dates for form comparisons and original timestamps for overdue/KPI.
- Define exact checklist IDs/version and immutable evidence; proposal revision/review status; acknowledgement payload; reasoned request-revised-dates command; event/view fields. Add proposal/timing-version checks without replacing current expectedVersion/idempotency controls.
- Resolve legacy snapshot recovery using provable activation-time records only. A missing baseline is not permission to use today's configuration as historical truth. If evidence is unavailable, define a scoped explicit setup/review operation within the approved recovery scope; preserve original deadlines and audit provenance. Do not expose a general deadline extension. Any recovery policy requiring a new baseline/override beyond the approved constraints must return for a material spec decision rather than be invented during implementation.
- Define the race fence between activation/configuration snapshot creation, proposal updates, PM decisions and source changes. Freeze authorization mapping to assigned `site_manager` (product label Project Manager), with existing operation-specific administrative access only.

Acceptance: A2–A7; written contracts and source decisions added to this plan before parallel writers. No hidden change to Design formula, priority anchors or existing deadlines.

### 2. Implement shared calculation and project Execution snapshot
Owner: backend implementer; backend paths only.
Dependencies: task1.
Affected areas: duration domain helper/wrapper, workflow-timeline contract, a focused execution-timing contract/domain/service/model, project workflow activation, relevant repository interfaces/adapters if repository-owned, associated OpenAPI.

- Extend the existing pure calculator to select Design or Execution matrix; retain the exported Design function/outputs and caller behavior. Do not fix the inverse custom quotient or alter configuration-page product semantics.
- Use the finalized Design selection mode including maximum-column cap. Test each supported project-value band and custom quotient edge with different Design/Execution bases so accidentally reading Design cannot pass.
- Reuse timezone-aware Design working-day logic to derive project Execution dueAt from execution activation. Do not substitute generic calendar-day addition or restart at vendor acknowledgement.
- Persist the timing snapshot atomically with new execution activation and expose it through established project/execution readers. Handle idempotent activation, replays and source/configuration races; no new snapshot on each read.
- Enforce the earlier valid planned project deadline/calculated deadline without rewriting either baseline. Recover existing baseline only through the frozen task1 rules; expose actionable unavailable/review state otherwise.
- Preserve P1/P2/P3 code, snapshot anchors and existing originalDueAt. No live backfill or historical rewrite.

Acceptance: A3–A5,A7. Focused calculation/calendar tests and transactional activation/snapshot tests.

### 3. Implement combined acknowledgement and bounded PM review
Owner: same backend implementer.
Dependencies: task2 and task1 workflow contract.
Affected areas: `contracts/vendor-execution.ts`, `domain/vendor-execution.ts`, `models/VendorExecutionState.ts`, `models/VendorExecutionEvent.ts`, `services/vendor-execution.service.ts`, `services/vendor-execution-projection.ts`, access/routes/OpenAPI/operation registry as needed, execution change events/notifications.

- Validate checklist declarations and both dates on initial acknowledge. Store acknowledgement evidence and proposed schedule in the same transaction; invalid input creates neither.
- Use one backend bounds validator for initial acknowledgement, legacy unscheduled proposal, revised proposal and PM confirmation. Reject backdated starts, reversed date order, deadline violations, missing priority/timing/source and expired windows. Do not prohibit weekend work independently of the approved working-day allowance.
- Require an explicit reason when replacing a submitted proposal or changing a confirmed schedule. Confirm only exact current vendor dates and matching proposal/timing/source version.
- Add PM request-revised-dates state/action with reason, audit and vendor next action; preserve acknowledgement. Do not reuse work-completion request_changes semantics if they require a completion submission or reset an execution round.
- Maintain current confirmed commitment until a replacement is approved; preserve reportingStartsOn, existing rounds, payment readiness and other report/start-work gates.
- Revalidate PM assignment and source availability inside the transaction, including idempotent replay authorization. Handle concurrent proposal/approve/revision requests deterministically.
- Notify the assigned PM/vendor through existing in-app execution delivery with semantic deduplication. Update all relevant API schemas and operation inventories; no live external mail.

Acceptance: A1–A3,A6–A7. Replica-set tests for atomicity, identity, version races and state transitions.

### 4. Implement compact vendor and Project Manager forms
Owner: frontend implementer; frontend paths only.
Dependencies: task1 frozen API; integration depends on tasks2–3.
Affected areas: `features/execution/ExecutionDetailPanel.tsx`, `executionApi.ts`, execution summary/presentation/CSS, `features/vendor/vendorWorkflowPresentation.ts`, vendor review/summary components and Project Manager execution consumer. Extract a focused acknowledgement/schedule component if it avoids expanding the existing shared panel excessively.

- Present the three unchecked declarations, Start date and Tentative completion date, compact deadline summary and “Acknowledge and submit dates” action.
- Remove the generic Action dropdown only where one action is available; omit initial Reason. Do not change unrelated progress/report/verification forms.
- Use backend date bounds for picker hints, validation messaging and unavailable states. Clear field errors and preserve drafts on recoverable/stale responses; do not auto-adjust entered dates silently.
- Render “Awaiting Project Manager approval”, the exact submitted checklist/dates and proposed-versus-confirmed labels.
- PM shows Approve schedule and Request revised dates with mandatory reason for revision, bounded dates and stale-proposal protection. Vendor resubmission explains the PM's request and requires change reason.
- Keep legacy acknowledgement evidence distinct from new checklist evidence; missing timeline/setup state must explain why submission is blocked.
- Extend mutation invalidation to vendor/PM assignment lists, detail, project status/operational state and notifications/timing views. Keep actor/project-scoped keys and denied-data handling.
- Use existing compact typography, spacing and controls. Verify long Main Line names, narrow widths, labels, keyboard order, focus restoration and screen-reader errors.

Acceptance: A1–A3,A6–A8. Focused rendered component tests and browser scenarios.

### 5. Integrate and perform independent integrity review
Owner: primary; integrity_reviewer in Mode A after writers stop.
Dependencies: tasks2–4.

- Trace every A1–A9 criterion to implementation/tests. Review shared helper for unchanged Design behavior, phase selection and correct finalization cap; confirm all activation paths persist one authoritative snapshot.
- Audit immutable dates/provenance, bounds on both submit/approve, date-only timezone comparison, legacy setup state, current assignment and direct API denial, concurrency and notification deduplication.
- Test two unequal projects with different configurations/timezones or calendar boundaries, different priorities, and distinct vendors/PMs. Include malicious cross-project identities and stale versions.
- Reconcile all writer output and resolve confirmed findings before final verification. Do not hide failure by removing gates or weakening existing tests.

Acceptance: no unresolved correctness, authorization or historical-baseline finding.

### 6. Final verification and handoff
Owner: primary; verification_runner in Mode A after review fixes.
Dependencies: task5.

Focused backend commands (plus new timing/acknowledgement tests created above):
```sh
npm test -- tests/designer-custom-costing-duration.test.ts tests/workflow-timeline-calculation.test.ts tests/workflow-timelines.test.ts tests/designer-workday-countdown.test.ts tests/execution-priority-deadline.test.ts tests/vendor-execution-reference.test.ts tests/vendor-execution.replica-set.test.ts tests/vendor-execution-integration.replica-set.test.ts tests/vendor-execution-delivery.replica-set.test.ts tests/project-workflow.test.ts tests/project-workflow-mongo.replica-set.test.ts
```
Run changed configuration/repository snapshot replica-set tests and relevant route/authorization/OpenAPI suites if touched. Explicitly include replay/race tests and legacy states; skipped server-hook tests must be rerun successfully before claiming coverage.

Focused frontend commands (plus new acknowledgement/PM component tests):
```sh
npm test -- src/features/execution/ExecutionDetailPanel.vendor-project.test.tsx src/features/vendor/vendorWorkflowPresentation.test.ts src/features/vendor/VendorWorkflowSummary.test.tsx src/features/vendor/VendorProgressForm.test.tsx src/features/vendor/VendorProjectDetailPage.test.tsx src/features/workflow-timelines/WorkflowTimelinesPage.test.tsx
```
- Run `npm run typecheck` and `npm run build` in both backend and frontend. Broaden coverage if shared workflow/API/authorization changes warrant it; do not claim full-suite coverage from focused runs.
- Render actual vendor/PM components with synthetic fixtures at1366/768/390px. Exercise checklist incomplete/complete, valid bounds, weekend boundaries, expired window, pending PM review, request revision/resubmission, stale approval, unavailable timing and retained confirmed schedule. Check keyboard/accessibility and browser errors. No real project mutation.
- Run `git diff --check`, `git status --short`; inspect final diff against captured baseline. Keep generated outputs ignored; report temporary artifact paths.
- Record exact commands, counts, warnings, failures and unrun checks. Existing unrelated route-manifest omissions from the prior task must be distinguished from any new registration regressions. There is no repository lint script.
- No dependencies anticipated; no commits, pushes, deploys, seeds, migrations/backfills, real notifications or external actions. If a new dependency or migration becomes necessary, document its specific need and follow the applicable authorization rules.

Acceptance: A1–A9 verified or any remaining limitation stated explicitly; no partially verified completion claim.


## Frozen implementation contract (Mode A)
- `ExecutionAction` adds `request_schedule_revision`; existing routes and role checks remain authoritative.
- Command adds `checklist?: {version:1, scopeReviewed:true, requirementsReviewed:true, resourcesPlanned:true}`, `constraintsVersion?: string`, `proposalRevision?: number`. Initial acknowledgement requires checklist, dates and constraints token. Legacy proposals collect missing checklist evidence.
- Work adds `acknowledgementChecklist` (nullable evidence with checklist fields, actorId, acknowledgedAt, orderId/orderRevision/sourceLineItemKey and constraintsVersion), `scheduleConstraints`, and additive proposal metadata.
- `scheduleConstraints`: `{version:string, status:"ready"|"tentative"|"unavailable", timezone:string, earliestStartDate:string|null, priorityDueDate:string|null, calculatedProjectDueDate:string|null, plannedProjectDueDate:string|null, latestFinishDate:string|null, workdays:number|null, blockers:string[]}`. Stable version hashes authoritative snapshot/source/order/priority/planned-bound/policy identities; excludes the rolling current date. Validate the rolling date again at submission/approval.
- Proposal retains startDate/finishDate/reason and adds revision, submittedAt, submittedById, constraintsVersion, status (`pending`/`revision_requested`), revisionRequest (`{actorId,requestedAt,reason}` or null). Legacy metadata is nullable/optional when absent, never fabricated. State expectedVersion remains required. PM decisions require proposalRevision and constraintsVersion; confirmation binds exact dates. Requested revisions preserve proposal evidence and the previous confirmed schedule.
- Shared calculator selects phase while preserving Design wrapper; Execution uses finalized normalization (`included !== false` mapped to true) and cap option. Freeze config/approved source, band/column, duration/status, timezone, actualStartAt and dueAt at activation; never refresh an existing snapshot from current configuration.
- All Mongo collaborative activations converge on `activateCollaborativeProjectWorkflow`; cover separate legacy sign-off and repository-memory activation too. Preserve current transaction boundaries.
- Legacy explicit existing `setup` action may attempt timing recovery for tracked work, authorized for current assigned PM/existing operation-specific Super Admin. Recovery must prove historical source plus configuration via validated immutable evidence; read never writes. Unprovable baseline returns actionable setup/review state, without introducing any deadline override. Do not perform a backfill.
- Schedule notices use existing daily recipient/project feed with new explicit schedule kinds, semantic assignment/version deduplication and in-app-only suppressed delivery. Do not send these through the escalation email dispatcher.
- Backend writer owns backend implementation/tests, including dirty shared files only after inspecting their captured diffs. Frontend writer owns frontend implementation/tests. Primary owns these contracts/docs and integration. No dependencies or live mutations.


## Implementation evidence before final review
- Backend and frontend owned slices finished. Shared Design wrapper preserved; new phase calculator, Project snapshot/recovery, combined acknowledgement, PM revision loop and in-app schedule notices implemented.
- Browser QA: 33 rendered states at 1366/768/390 px and 23 interaction checks, no overflow/targeted axe violations/JS errors. Real components with synthetic APIs; evidence at `/tmp/lisno-execution-ack-qa/`.
- Backend focused logs at `/tmp/execution-backend-*.log`; frontend logs at `/tmp/execution-frontend-*.log`. Final integrated verification still required after independent review.
- Baseline investigation: `npm test -- tests/project-workflow-mongo.replica-set.test.ts -t 'permits actual design approval after a locked v3 quotation'` fails identically on a clean HEAD archive at `/tmp/lisno-execution-head-baseline`, before the new activation path, because the existing fixture lacks Procurement handover acknowledgement. Log `/tmp/execution-head-baseline-test.log`. Do not weaken that gate or call the failing assertion a pass.


## Independent integrity review
No unresolved correctness, authorization or historical-baseline finding. Reviewer traced calculation parity, activation/recovery, snapshot persistence, bounded exact proposal review, role/CAS fences, immutable evidence and suppressed in-app notices. One UI correction was made: generic PM detail defaults to approval, retaining explicit initial-action and draft precedence; a rendered regression uses backend action ordering. Final verifier additionally exercises actual purchase-order activation callers.


## Final verification commands
Executed from `backend/`:
```sh
npm test -- tests/execution-timing.test.ts tests/designer-custom-costing-duration.test.ts tests/workflow-timeline-calculation.test.ts tests/designer-workday-countdown.test.ts tests/execution-priority-deadline.test.ts tests/vendor-execution-reference.test.ts tests/project-workflow.test.ts
npm test -- --maxWorkers=1 tests/workflow-timelines.test.ts tests/workflow-timelines-mongo.replica-set.test.ts tests/execution-timing.replica-set.test.ts tests/vendor-execution.replica-set.test.ts tests/vendor-execution-integration.replica-set.test.ts tests/vendor-execution-delivery.replica-set.test.ts tests/project-workflow-mongo.replica-set.test.ts tests/project-purchase-order.replica-set.test.ts tests/project-purchase-order-request.replica-set.test.ts tests/project-purchase-order-basket-issue.replica-set.test.ts
npm test -- tests/project-purchase-order.replica-set.test.ts tests/vendor-work.replica-set.test.ts tests/site-manager-workspace.replica-set.test.ts --maxWorkers=1
npm run typecheck
npm run build
```
Executed from `frontend/`:
```sh
npm test -- src/features/execution/ExecutionDetailPanel.vendor-project.test.tsx src/features/execution/ExecutionWorkspace.test.tsx src/features/site-manager/ManagerWorkMonitor.test.tsx src/features/site-manager/SiteManagerProjectPage.test.tsx src/features/vendor/vendorWorkflowPresentation.test.ts src/features/vendor/VendorWorkflowSummary.test.tsx src/features/vendor/VendorProgressForm.test.tsx src/features/vendor/VendorProjectDetailPage.test.tsx src/features/workflow-timelines/WorkflowTimelinesPage.test.tsx
npm run typecheck
npm run build
```
Broader tests exposed old execution helpers missing the new command payload and previously masked source-fixture gaps. Updated only test fixtures to provide truthful approved source/project binding, explicit non-PMC mode, bounded timing, checklist and proposal revision. Independent follow-up review confirmed preserved isolation/completion assertions and no relaxed production validation. All 41 tests in the three affected suites passed before the final independent rerun.

Two unrelated failures were reproduced on the clean HEAD archive:
- `project-workflow-mongo.replica-set.test.ts`: existing Designer sign-off fixture lacks Procurement handover acknowledgement.
- `project-purchase-order-basket-issue.replica-set.test.ts`: existing induction/award fixture lacks an active assigned inspector.
Evidence: `/tmp/execution-head-baseline-test.log`, `/tmp/execution-final-basket-head-baseline.log`. These remain reported failures, not skipped or relabelled passes.


## Final result
- Backend: 354 unique passing tests across 19 files; 2 unrelated baseline failures listed above. Counts reconcile as 82 pure + 254 passing original integration + 18 additional caller tests; repeated runs are not double-counted. Final affected callers 41/41 pass.
- Frontend: 142 tests across 9 files pass. Both backend/frontend typechecks and production builds pass. Existing frontend chunk-size warning remains; no repository lint script.
- Static audit: existing two execution command routes retain authentication/operation checks; runtime/OpenAPI command fields/actions, returned schedule fields and notification kinds aligned. No new route or role expansion.
- Browser: 33 viewport/state cases and 23 interaction checks pass; no overflow, targeted accessibility violations or JavaScript errors. Uses real components with synthetic responses, not live-project mutation.
- Integrity review and final fixture follow-up approved. `git diff --check` passes; all 36 pre-existing tracked dirty diffs remain byte-for-byte unchanged. Ignored build outputs remain ignored.
- No dependencies, commits, pushes, deployments, seeds, backfills, live migrations or external communication. Full repository/backend/frontend suites and OCR were not run; verification is the risk-based scope above. Historical projects without provable timing evidence remain explicitly blocked for review; no invented deadline or override.
- Principal implementation: backend `domain/designer-custom-costing-duration.ts`, `domain/execution-timing.ts`, `contracts/execution-timing.ts`, `services/execution-timing.service.ts`, `services/vendor-execution.service.ts`, `services/vendor-execution-projection.ts`, `services/execution-schedule-notifications.ts`, Project/execution models and repository/activation mappings; frontend `ExecutionScheduleFields.tsx`, `ExecutionDetailPanel.tsx`, `ManagerWorkMonitor.tsx`, API/presentation and focused tests.
- Final evidence: `/tmp/execution-final-backend-pure.log`, `/tmp/execution-final-backend-integration.log`, `/tmp/execution-final-affected-retry.log`, `/tmp/execution-final-frontend-tests.log`, baseline logs above and browser `/tmp/lisno-execution-ack-qa/`. Temporary test/build artifacts were not committed.
