# Retain project deadline timeline: implementation plan

Status: specification and task plan approved; Mode A selected. Task 1 complete. Tasks 1–4 complete for this follow-up. Independent integrity review and scoped verification passed; prior broader-suite limitations remain recorded.

Approved source: [Retain each project's original deadline timeline](../specs/2026-12-12-retain-project-deadline-timeline-design.md). Acceptance criteria below refer to AC1–AC7 in that specification.

## Scope and ownership

Preserve every project's recorded execution deadline and duration and display them above all four PM stages. Reuse `projectExecutionDeadline` and `ExecutionProjectDeadline`. Keep Target handover and revised stage dates distinct. No timing writes, migration, recovery, new permission, dependency or unrelated repair.

The worktree contains the earlier four-stage implementation. Before editing, capture current status and relevant target diffs; preserve that work. Primary owns contracts, integration, this plan and final reconciliation. Only one parent task runs at a time. No agents before the execution-mode choice. Mode B performs every task inline.

## Task 1: Confirm projection and freeze additive contract

Owner: primary. Dependency: plan approval and execution-mode selection. AC1, AC3–AC5.

- Inspect PM overview/summary, source policy timezone, existing execution-deadline DTO and projector, embedded execution callers, and current query refresh/denial behavior.
- Define additive `executionDeadline` data for PM project overview using the existing deadline DTO. Keep API compatibility with older fixtures/consumers and explicit unavailable state. If the shared PM project shape carries it through portfolio too, keep projection read-only and avoid extra per-project database queries.
- Reuse the saved timing timezone and existing validation; do not infer a deadline from stage dates or the browser timezone. Invalid timing must not present its duration as a confirmed allocation.
- Identify the smallest explicit presentation prop needed to suppress duplicate deadline blocks only when the PM parent already displays them. Standalone execution keeps its current default behavior.

Affected boundaries: backend/frontend PM contracts, `services/project-manager/workspace.ts`, `services/execution-report-reviews.ts` (reuse), `openapi/project-manager.ts`, execution components/call sites. Exit: contract and ownership settled without changing timing rules.

## Task 2: Expose and test the saved project timing

Owner: bounded backend implementer in Mode A; primary in Mode B. Depends on Task 1. AC1, AC3–AC5.

- Add the agreed PM contract/OpenAPI field and project it from the authorized source snapshot using the established projector. Preserve project-scoped access and query behavior.
- Add focused coverage in `project-manager-workspace.replica-set.test.ts` and an existing/new focused deadline-projection test as appropriate.
- Use two unequal projects to verify deadline, duration and timezone identity. Cover ready, tentative, missing/inconsistent timing, completed projects and unchanged persistence before/after reads.
- Retain regression assertions that stage-plan/calendar revisions do not alter original execution timing or actual start, extending existing workflow tests only where coverage is missing.

Exit: additive response verified with no persisted timing changes.

## Task 3: Restore persistent timeline visibility

Owner: bounded frontend implementer in Mode A; primary in Mode B. Depends on Task 1; integrates Task 2's frozen response. AC1–AC2, AC4–AC6.

- Align frontend types, then reuse/enhance `ExecutionProjectDeadline` to present the saved date and recorded working-day duration with truthful tentative/unavailable states.
- Mount the summary in `ProjectManagerWorkspace.tsx` above primary stage navigation, independent of stage-plan availability and selected stage.
- Thread the explicit duplicate-suppression option through embedded execution callers; retain standalone deadline display and all priority deadlines.
- Update relevant workspace and enterprise fixtures with project-specific timing. Keep cached project identity, denied-access clearing and stale refresh handling intact.
- Test all four stages, full detail, project switching/reload, missing stage plan, stage-plan revision, tentative/unavailable timing, date-only formatting and standalone execution. Ensure Target handover remains separately labeled.

Affected files: PM workspace/types/tests, `ExecutionProjectDeadline.tsx` and tests, `SiteManagerProjectPage.tsx` and tests, directly necessary embedding adapters and synthetic fixtures. No broad restyling.

Safe Mode A parallelism: Tasks 2 and 3 may run concurrently only after Task 1 freezes the contract. Backend owns backend files; frontend owns frontend files; primary owns shared integration. Writers must preserve existing changes and avoid overlapping paths.

## Task 4: Integrity review and integrated verification

Owner: primary; Mode A uses `integrity_reviewer`, then `verification_runner` after writers finish. Depends on Tasks 2 and 3. AC1–AC7.

Review project identity, timezone, read-only persistence, original-versus-revised deadline labels, missing-data behavior, permissions and duplicate suppression. Resolve confirmed defects before final checks.

Run focused commands, adjusting only for actual test filenames recorded during implementation:

```sh
# backend/
npm test -- tests/project-manager-workspace.replica-set.test.ts tests/project-manager-workflow.replica-set.test.ts tests/project-manager-workflow-sources.replica-set.test.ts
npm run typecheck
npm run build

# frontend/
npm test -- src/features/execution/ExecutionProjectDeadline.test.tsx src/features/site-manager/SiteManagerProjectPage.test.tsx src/features/project-manager/ProjectManagerWorkspace.test.tsx src/features/project-manager/ProjectManagerOperationalAccess.test.tsx src/features/project-manager/PMWorkflow.test.tsx
npm run typecheck
npm run build

# root
git diff --check
git status --short
```

Run focused OpenAPI contract assertions for the added field; separate known existing OpenAPI failures from regressions. Run any added projection test and directly changed fixture tests. Use bounded workers for replica-set checks if needed; never weaken assertions or transaction semantics.

Rendered browser checks at desktop and 390px verify the saved deadline/duration remains visible while switching all four stages and opening full detail, with no duplicate block or horizontal overflow. Verify two distinct project timelines and explicit missing-data state. State whether browser checks use synthetic data or a live backend.

Prior full-suite runs are known to fail broadly. Expand testing if this change exposes new concerns; do not claim baseline failures fixed or full regression clearance from focused results. No lint script exists.

## Handoff and approval boundary

Report affected files, reused projection/component, exact checks/results, any remaining failures and browser scope. No commit, push, deployment, seed, backfill or production mutation. The specification and task plan remain separate durable documents.

Task-plan approval advances to the execution-choice gate only. Ask the repository's exact Mode A/Mode B question, then implement after selection.

## Execution record

- Initial dirty status and relevant diffs saved to `/tmp/lisno-retained-deadline-initial-status.txt` and `/tmp/lisno-retained-deadline-initial.diff`; prior four-stage changes preserved.
- Frozen contract: additive optional `PMProject.executionDeadline` uses the existing execution-deadline DTO; runtime summary populates through `projectExecutionDeadline(project, source.policy.timezone)`. Source policy is already loaded, so no added query or timing write is needed.
- Backend agent owns backend PM contract, workspace projection, OpenAPI and focused tests. Frontend agent owns PM presentation/types, execution embedding props and directly relevant tests/fixtures. Primary owns documentation, integration, review and browser QA.

### Implementation and review

- Backend changes: `contracts/project-manager.ts`, `services/project-manager/workspace.ts`, `openapi/project-manager.ts`, workspace/OpenAPI tests, and an original-timing equality assertion in the workflow replica test. Reuses the existing projection and loaded source policy, with no writes or extra database queries.
- Frontend changes: PM workspace/types/tests; `ExecutionProjectDeadline` and tests; `ExecutionWorkspace`/`SiteManagerProjectPage` embedding flags and tests; a wrapping deadline-row style; project-specific enterprise fixtures. Parent shows one saved timeline above all stages; standalone execution retains its deadline by default.
- Independent integrity review found no blocker: contract fidelity, project identity/denial/stale states, timezone safety, truthful missing/tentative values, no timing mutation and duplicate suppression checked.

### Verification so far

- Backend: `npm test -- --maxWorkers=1 --hookTimeout=60000 tests/project-manager-workspace.replica-set.test.ts tests/project-manager-workflow.replica-set.test.ts tests/project-manager-workflow-sources.replica-set.test.ts`: **30 passed**.
- `npm test -- tests/project-manager-openapi.test.ts -t 'retained project deadline'`: **1 passed**.
- After strengthening timing preservation, `npm test -- --maxWorkers=1 --hookTimeout=60000 tests/project-manager-workflow.replica-set.test.ts -t 'snapshots plans'`: **1 passed**. This overlaps the 30-test run.
- Backend typecheck/build passed; frontend typecheck passed. Frontend preliminary focused runs passed; final integrated totals recorded below when finished. Initial sandbox replica-port restriction was superseded by a successful escalated run; two frontend parallel timeouts passed unchanged in the bounded rerun.
- Synthetic browser QA used the real enterprise application/router/components at 1440px and 390px. All four stages showed the same saved Cedar deadline/duration exactly once, with no horizontal page overflow. Courtyard showed its separate tentative date/duration; completed Lakeside kept its recorded values; Studio showed timeline review without a fabricated date. Full detail contained exactly one summary. Reload and keyboard stage navigation retained timing. Desktop/mobile screenshots were inspected. Axe reported zero violations on the tested full-detail page; no application render errors.
- Existing Quality-tab synthetic fixture coverage lacks two Procurement lifecycle endpoints, producing mocked 501 responses; these are outside the deadline change. Browser checks therefore establish deadline visibility, not successful end-to-end Procurement behavior or live-backend integration.
- Screenshots: `/tmp/lisno-retained-deadline-visual-20261212`. Logs: `/tmp/lisno-retained-deadline-*.log`. Local browser/dev server stopped.

No dependencies, migration, backfill, production action, deployment or commit. Previous full-suite failures remain documented in the four-stage handoff; broad suites are not repeated for this bounded follow-up. No lint script exists; OCR is unaffected.

### Final integrated verification

- Frontend: `npm test -- --maxWorkers=1 src/features/execution/ExecutionProjectDeadline.test.tsx src/features/site-manager/SiteManagerProjectPage.test.tsx src/features/project-manager/ProjectManagerWorkspace.test.tsx src/features/project-manager/ProjectManagerOperationalAccess.test.tsx src/features/project-manager/PMWorkflow.test.tsx`: **5 files, 103 passed**.
- `npm test -- --maxWorkers=1 src/test/fixtures/enterpriseTransport.test.tsx -t 'rich project|Project Manager dashboard|Project Manager fixtures'`: **5 passed, 71 intentionally filtered**.
- Both workspace typechecks and production builds passed. Frontend retains the existing chunk-size warning above 500 kB.
- Final independent verifier confirmed backend evidence and clean `git diff --check`; working tree inspected with no runtime artifacts added. Logs: `/tmp/lisno-retained-deadline-final-{frontend-tests,enterprise,frontend-build}.log`.
- All seven acceptance criteria have scoped evidence through source/replica assertions, rendered tests and synthetic browser checks described above. Full-suite failures from the prior task remain unresolved; this handoff claims scoped follow-up verification, not whole-repository regression clearance.
