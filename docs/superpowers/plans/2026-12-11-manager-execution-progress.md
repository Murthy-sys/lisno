# Manager execution monitoring implementation plan

Status: specification and task plan approved; Mode A selected. Implementation, integrity review and focused verification complete. Repository-wide suites remain failing; see results below.

Source of truth: [approved specification](../specs/2026-12-11-manager-execution-progress-design.md).

## Ownership and execution boundaries

The primary agent owns contract decisions, shared files, integration, acceptance-criterion reconciliation and the final handoff. Only one parent task below is in progress at a time. Mode selection occurs after plan approval.

In Mode A, delegate only the explicitly independent slices below with exclusive path ownership. In Mode B, perform every slice and review inline. No agent starts before Mode A is selected. Every writer must preserve other writers' changes and avoid unassigned paths.

Initial worktree evidence: only the specification was untracked when planning began. Before implementation, capture `git status --short` again and inspect diffs for every dirty target before assigning ownership. Preserve both planning documents and all unrelated work.

No dependency installation, lockfile changes, production operations, data migration/backfill, seeds, commits, pushes or deployment are planned.

## 1. Freeze the implementation contracts and establish regression baselines

Owner: primary agent. Dependencies: task-plan approval and execution-mode selection. Acceptance criteria: AC1, AC4–AC8.

- Trace execution list/detail projection, command journal, authorization and notifications end to end. Confirm the actual manager entry point and existing project-scoped authority rather than adding a role based on its display name.
- Capture focused baseline results for timing, manager monitoring and vendor reporting. Inspect existing transactional helpers and test prerequisites before running replica-set checks.
- Use `ExecutionVendorReport.eventId` as the stable report ID. Preserve immutable report events and keep report review separate from `VendorExecutionReview`, which is currently completion-specific and unique per assignment/round.
- Add an additive report-review model, `VendorExecutionReportReview.ts`, unique by assignment ID + execution round + report event ID. Store review revision, state and immutable decision/reply entries with actor/time/evidence lineage. Do not repurpose completion submission IDs.
- Extend commands with `approve_report`, `query_report`, and `reply_report`, using `reportId` and `expectedReportRevision` alongside existing assignment `expectedVersion` and idempotency key. Manager approval/query and vendor reply remain separate allowed operations.
- Project review states `pending`, `approved`, `queried`, `reply_pending` and historical `unreviewed` explicitly. A new review starts at revision zero; each mutation increments it atomically. Historical reports receive no fabricated review status.
- Add read projections for report-specific evidence, review history and outstanding queries. Keep the latest report plus all unresolved queries discoverable; paginate historical reports/history using existing conventions so responses do not grow without bounds.
- Require report fields according to the approved specification. Enforce trimmed, nonempty descriptions and required next steps; reject exact canned defaults formerly inserted by the UI rather than inventing subjective text-quality scoring. Preserve readable historical content.
- Settle optional/additive response fields and exhaustive action consumers in `backend/src/contracts/vendor-execution.ts`, `frontend/src/features/execution/executionApi.ts`, command validation and OpenAPI before parallel writers start. Primary owns these shared contracts until frozen.
- Trace project deadline metadata to the saved timing snapshot through the existing project execution response. Do not infer a project deadline from the first assignment or substitute its priority deadline.

Verification: contract/type checks, validation tests and a recorded permission/state matrix for new actions. Any material deviation from the approved product behavior requires a specification update; routine field details do not reopen approval.

## 2. Implement backend report review and authoritative deadline projections

Owner: backend implementer in Mode A, primary in Mode B. Depends on task 1. Acceptance criteria: AC1, AC4–AC8.

Owned areas: `backend/src/domain/vendor-execution.ts`, `backend/src/models/VendorExecutionEvent.ts`, new report-review model, applicable execution state/projection code, `backend/src/services/vendor-execution*.ts`, execution notification/change-event services, `backend/src/routes/vendor-execution.ts`, authorization registry and related backend tests. Contract amendments remain coordinated through the primary agent.

- Preserve immutable event report/evidence snapshots and create review state only for new routine reports. Completed updates stay on the existing completion-review path without a second approval gate.
- Implement pending -> approved/queried and queried -> reply_pending -> approved/queried. Require query/reply text; retain earlier cycles; reject changes to approved review history. New reports never resolve older queries implicitly.
- Recheck project scope, vendor ownership, source availability, assignment/round validity and evidence ownership inside transactional writes. Reject wrong-round replies and decisions; preserve old-round history visibly without actionable stale controls.
- Use existing transaction/idempotency receipt infrastructure for review writes, journal/audit entries, revision changes and application notifications. Deduplicated retries must return the durable result without duplicated history or notifications. Concurrent approval/query/reply commands must yield one valid transition and a conflict for stale requests.
- Preserve work status, progress, hold state, original deadlines, completion verification and Client acceptance when reviewing reports.
- Expose calculated deadline/tentative state and actionable unavailable reasons consistently at project and detail level. Reuse explicit timing recovery; never perform recovery in GET paths or overwrite invalid snapshots.
- Scope notifications to existing permitted participants; avoid external delivery for the new review events. Ensure notification links identify the relevant report/query.
- Keep route-operation registry, OpenAPI, runtime validation and permission fixtures synchronized. Preserve existing direct-Mongoose architecture and `.js` relative imports.

Verification: new `backend/tests/execution-report-review.replica-set.test.ts` covering transitions, asymmetric project/vendor authorization, report/image identity, multiple open reports, stale assignment/review revisions, concurrent commands, retries, history compatibility, and completion/finance/hold invariants. Extend timing/projection/route tests where behavior changes.

## 3. Implement the manager and vendor experiences

Owner: frontend implementer in Mode A, primary in Mode B. Depends on frozen task-1 contracts; integrate with task 2 before completion. Acceptance criteria: AC1–AC8.

Owned areas: execution components/styles/tests, manager workspace components/styles/tests, vendor progress/review components/styles/tests, and notification rendering tests. `executionApi.ts` and shared fixtures remain primary-owned unless explicitly handed off.

### Manager slice

- Add project execution deadline to the actual manager execution screen and work panel, sourced from the agreed backend projection. Show tentative status and actionable missing-timing explanations.
- Apply a scoped 60vw override from 768px upward to execution panels; below that use available width. Preserve the existing vendor width behavior and shared drawer focus/close handling.
- Implement the approved default hierarchy: identity/status, two key deadlines, current report/photos, applicable actions, collapsed timing/history. Reveal extra deadline details when needed for schedule review or a conflict.
- Render report-specific photos and actor/time context. Offer Approve update and Raise query on reviewable routine reports, with required query input and stale-version protection.
- Keep open queries discoverable independently of the latest report; allow navigation to the exact report and reply history. Preserve schedule review and completion verification as distinct controls.
- Preserve drafts on conflicts/failures and disable decisions when permissions or refreshed data are unavailable.

### Vendor slice

- Require work-performed notes and relevant next steps, removing optional generic fallback notes for new reports.
- Add explicit current-round photo selection and upload feedback; submit only the selected evidence IDs for the report. Existing photo requirements remain enforced by both client and server.
- Show each report's review status, query text and reply history. Provide a required-text reply form with optional current-round attachments and the relevant report/review revision.
- Allow later updates while earlier queries remain open; do not derive percentages or completion from approvals.

### Integration

- Invalidate/update execution list/detail, vendor work, project manager summaries, outstanding-query/history and notification caches after each mutation.
- Support loading, empty, historical unreviewed, pending, approved, queried, reply-pending, stale, error and denied states using existing design conventions.
- Add accessible names, semantic disclosures, keyboard-operable evidence selection and sensible focus after save/error. Preserve dirty-close guards and responsive controls.

Verification: extend `ManagerWorkMonitor.test.tsx`, `VendorProgressForm.test.tsx`, `ExecutionWorkspace.test.tsx`, `ExecutionDetailPanel.vendor-project.test.tsx`, manager project page tests and notification tests. Add focused report-query/reply tests if separated into new components. Assert actual interaction outcomes and evidence payloads, not implementation structure.

## 4. Integrate and perform integrity review

Owner: primary agent, with `integrity_reviewer` in Mode A after all writers finish. Depends on tasks 2 and 3. Acceptance criteria: AC1–AC8.

- Inspect the complete diff and reconcile every producer/consumer against the frozen contract.
- Review transactional ordering, version checks, idempotency, notification deduplication, source/evidence lineage, scoped permissions, old-round handling and additive schema compatibility.
- Confirm historical records remain readable without backfill and completion reviews cannot be confused with progress approval.
- Verify open queries cannot disappear when a newer report arrives, and all relevant caches refresh.
- Review timing provenance and ensure missing/invalid snapshots remain explicit. No live-data repair is part of verification.
- Fix confirmed issues, then rerun affected focused checks. Review is sequential with writers; never accept transient shared-worktree results as final evidence.

## 5. Final verification and handoff

Owner: primary agent, with `verification_runner` in Mode A after integrity fixes. Depends on task 4. Acceptance criteria: AC1–AC9.

Run focused checks first:

```sh
cd backend && npm test -- tests/execution-report-review.replica-set.test.ts tests/vendor-execution.replica-set.test.ts tests/execution-timing.test.ts tests/execution-timing.replica-set.test.ts tests/route-operation-registry.test.ts
cd frontend && npm test -- src/features/site-manager/ManagerWorkMonitor.test.tsx src/features/vendor/VendorProgressForm.test.tsx src/features/execution/ExecutionWorkspace.test.tsx src/features/execution/ExecutionDetailPanel.vendor-project.test.tsx
```

Include any newly added focused UI/contract/notification test paths in the actual verification record. Use the existing replica-set helper; a skipped or unavailable Mongo suite is not a pass.

Then run the approved full verification:

```sh
cd backend && npm run typecheck && npm test && npm run build
cd frontend && npm run typecheck && npm test && npm run build
git diff --check
git status --short
```

- Perform rendered interaction checks at 1440, 1024, 768 and 390px. Verify computed width, overflow, keyboard access, focus restoration, unsaved changes, report evidence, query/reply interactions and console/network errors. Use isolated test data; do not seed or mutate live projects. Read the applicable browser QA skill before using its workflow.
- Check deadline ready/tentative/unavailable states, long notes, empty photos, outstanding older queries, permission denial, failed refresh and mutation conflict states.
- Confirm no new dependencies or unrelated shared drawer changes. Report exact commands/results, any skipped/unrun checks, remaining limitations and ignored output paths. Remove disposable test/browser artifacts when no longer needed; do not retain private screenshots or runtime data.
- No lint script exists. Do not claim lint passed. No migration or external action is required or authorized.

## Parallelism and dependency map

Task 1 is sequential. After its contract is frozen, task 2 backend work and task 3 frontend work may run concurrently as child slices of one implementation parent task in Mode A. They own disjoint directories and use the same frozen contract; the primary owns shared-contract coordination. Task 3 can use fixtures while backend work proceeds, but cannot be declared integrated until task 2 is complete.

Tasks 4 and 5 are sequential after every writer finishes. In Mode B all tasks run inline. Do not split manager and vendor frontend writers across shared execution components without an explicit narrower ownership handoff.

## Acceptance traceability

| Specification criterion | Implementation | Evidence |
| --- | --- | --- |
| AC1: authoritative deadlines | Tasks 1–3 | Timing/projection tests; rendered ready/tentative/unavailable states |
| AC2: 60% responsive panel | Task 3 | Computed widths and interaction at four viewports |
| AC3: simple panel hierarchy | Task 3 | Rendered assertions; timing/history disclosures |
| AC4: meaningful reports/evidence | Tasks 1–3 | Server validation, report evidence identity and vendor form tests |
| AC5: approval/query/reply | Tasks 2–3 | Transactional state transitions and end-to-end rendered interactions |
| AC6: completion/deadline invariants | Tasks 2 and 4 | Existing workflow regressions and explicit no-side-effect assertions |
| AC7: authorization/concurrency | Tasks 2 and 4 | Asymmetric replica-set tests, stale/retry/race cases |
| AC8: cache and UI states | Task 3 | Query invalidation and failure/permission/draft tests |
| AC9: integrated verification | Task 5 | Exact focused/full commands, browser evidence and hygiene results |

## Next gate

After task-plan approval, ask for the required execution-mode choice. Do not begin implementation before the user selects a mode.

## Execution record

- Task 1 completed: read-only backend/frontend audits confirmed scoped `site_manager` ownership, stable report event IDs, separate completion-review persistence, and independent project timing projection. Shared backend/frontend contracts frozen before writers started.
- Baseline: frontend ManagerWorkMonitor + VendorProgressForm, 26 tests passed; backend execution-timing, 11 tests passed.
- Implementation parent (tasks 2 and 3) in progress: backend writer owns backend except shared contract; frontend writer owns frontend except shared API contract/fixture. Primary owns shared contracts and synthetic browser harness.
- New review actions are assigned-Project-Manager only; no implicit Super Admin review authority. Project deadline readiness is independent of line scheduling blockers.

### Browser verification in progress

Synthetic component harness uses the real ExecutionDetailPanel and application styles, localhost port 4187, Chromium 158 headless, DPR 1, development build, no CPU/network throttling. No live accounts/data are used.

- Widths: 1440 -> 864px; 1024 -> 614.39px; 768 -> 460.80px; 390 -> 390px. No page, panel or drawer-body horizontal overflow at these widths. Desktop/mobile screenshots inspected.
- Manager query writes the exact report ID, assignment version and report revision. Escape opens discard confirmation; Keep editing retains the query text.
- Vendor reply writes the selected report/review revision and presents Reply awaiting review.
- Simulated HTTP 409 preserves the query draft and shows the server error.
- Tentative and missing execution deadline states render explicitly. Focused axe scan of the manager panel found zero violations.
- Temporary harness/screenshots: `output/playwright/manager-execution-progress/`; CLI snapshots/logs: `.playwright-cli/`. These will be removed after final inspection; checks are recorded here.

### Integrity review

Independent integrity review found no confirmed backend authorization, evidence-lineage, financial-state or deadline mutation defect. Two frontend findings require regression-tested fixes: scoped vendor uploads must invalidate the actual vendor-detail query; same-assignment notification navigation must select the requested report while protecting drafts. Backend tests are being extended for repeated query cycles and upload/reply races before final verification.

Final synthetic browser recheck with complete application styles confirmed the same four widths and no overflow, automatic focus into the query textarea, approval success, zero axe panel violations, reduced-motion dismissal and focus restoration to the opening button.

### Review closure and final verification

- Independent follow-up review closed both frontend findings. Scoped vendor upload selection and same-assignment report navigation now have regression tests, including dirty-response confirmation.
- Added backend regressions passed 12 tests covering repeated query cycles, same-assignment report isolation and a paused upload losing to reply/approval with compensating file cleanup.
- Final browser check also confirmed unsaved response protection when the URL selects another report.
- Task-owned synthetic browser/server stopped and `output/playwright/manager-execution-progress/` plus generated CLI snapshots/logs removed. No screenshot/runtime artifacts retained as deliverables.
- Final verification runner is checking both complete workspaces; exact results follow below.

### Integrated results received

- Backend and frontend `npm run typecheck`: passed.
- Backend and frontend `npm run build`: passed. Frontend reports an existing large-chunk warning; no new dependency was added. Build outputs are ignored `backend/dist/` and `frontend/dist/`.
- Frontend full `npm test`: 527 files passed, 28 failed; 8,760 tests passed, 227 failed. This includes obsolete vendor-page expectations subsequently updated for the approved required notes/explicit photo selection.
- Final bounded frontend affected checks: 11 feature files, 137 tests passed, including all 23 VendorWorkPage tests. An additionally included unchanged VendorAssignmentList file had 14 pass and one failure.
- Isolated unchanged HEAD verification reproduced the VendorAssignmentList legacy acknowledgement-label failure and all six LeadEstimateWorkspace checklist accessibility-attribute failures (42 passed, 7 failed in the representative baseline check). Other full-suite failures outside this feature remain unresolved; do not describe the repository-wide suite as passing.
- Backend full `npm test`: 377 files passed, 120 failed, 3 skipped; 9,192 tests passed, 239 failed, 55 skipped, with 4 worker errors. The run also reported worker-start/termination timeouts. A partial-progress fixture in `vendor-work.replica-set.test.ts` was subsequently updated to supply the newly required next step. The execution aggregation case exceeded its 5-second timeout under full-suite load. Both are included in the final reduced-concurrency rerun. Remaining repository-wide failures are not all classified or resolved.

### Final handoff, 2026-12-12

- Final backend reduced-concurrency check: **9 files, 114 tests passed**, exit 0, 56.90 seconds. This includes the updated vendor-work fixture, execution aggregation, deadline provenance, report transitions, authorization, concurrency, delivery, site-manager and upload-cleanup regressions.
- Final frontend feature check: **11 files, 137 tests passed**. The additionally selected unchanged VendorAssignmentList test retains one independently reproduced HEAD failure.
- Both typechecks and builds passed. `git diff --check` passed. Full suites are not green, as detailed above; other repository failures were not silently fixed or classified as baseline without evidence.
- All approved feature acceptance areas have focused and/or rendered evidence. Browser QA used synthetic data; live project timing recovery and live end-to-end deployment were not tested. Projects without proven saved execution timing continue to show an actionable review state and retain the existing explicit recovery path.
- No dependencies, lockfiles, production data, seeds, migrations, commits, pushes, external messages or deployments were changed/performed. No lint command exists or was claimed.
- Verification logs remain temporarily under `/private/tmp/lisno-execution-verification-*`; the synthetic browser harness and isolated baseline checkout were removed. Build outputs are ignored `backend/dist/` and `frontend/dist/`.
- The verification agent's session expired before the final backend rerun. Primary resumed after the session recovered; the first sandboxed attempt could not bind Mongo ports (13 unit tests passed, 101 integration tests skipped). The authorized local-port retry is the successful 114-test result above.

Exact final affected-test commands:

```sh
cd backend && npm test -- --maxWorkers=2 tests/execution-project-deadline.test.ts tests/execution-report-review.replica-set.test.ts tests/vendor-execution.replica-set.test.ts tests/vendor-execution-integration.replica-set.test.ts tests/execution-timing.test.ts tests/execution-timing.replica-set.test.ts tests/vendor-execution-delivery.replica-set.test.ts tests/site-manager-workspace.replica-set.test.ts tests/vendor-work.replica-set.test.ts
cd frontend && npm test -- --maxWorkers=2 src/features/execution/ExecutionReportReview.test.tsx src/features/execution/ExecutionReplyPhotoUpload.test.tsx src/features/execution/ExecutionProjectDeadline.test.tsx src/features/execution/ExecutionDetailPanel.vendor-project.test.tsx src/features/execution/ExecutionWorkspace.test.tsx src/features/vendor/VendorProgressForm.test.tsx src/features/vendor/VendorWorkPage.test.tsx src/features/vendor/VendorAssignmentList.test.tsx src/features/site-manager/ManagerWorkMonitor.test.tsx src/features/site-manager/SiteManagerProjectPage.test.tsx src/features/site-manager/SiteManagerNavigationGuard.test.tsx src/features/notifications/ExecutionNotifications.test.tsx
```

Principal affected areas: backend execution contracts/domain/models/projection/commands/notifications and scoped vendor evidence uploads; frontend manager project page/detail panel, vendor progress/photo form, report review/reply panel and notification navigation. New report persistence is additive and separate from completion review.
