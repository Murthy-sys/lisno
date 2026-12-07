# Sales–Designer handoff task relocation plan

Approved specification: [Move handoff to Sales tasks](../specs/2026-12-07-sales-designer-handoff-task-design.md)

## 1. Confirm task context and capture baseline
Owner: primary implementer.
- Capture dirty paths and per-target diffs before editing or assigning writers.
- Trace Sales workspace list/detail data, stable project/lead/estimate IDs, ownership, and authoritative handoff status.
- Inspect existing handoff save/acknowledgement contracts, query invalidation, and side-panel unsaved-change handling.
- Confirm how eligible pending and completed handoffs can be listed with pagination without loading every checklist.
- Prefer existing authorized read APIs. If insufficient, define the smallest read-contract addition before delegating implementation.
Acceptance criteria: specification 3–5 and 7.

## 2. Provide authoritative task context, only if needed
Owner: backend implementer when a read-contract addition is required; otherwise primary implementer confirms existing API reuse and skips writes.
Depends on task 1.
- Return only the stable IDs, display context, and actual handoff state needed by Sales tasks.
- Reuse existing ownership and authorization services, pagination, and handoff source rules.
- Keep memory/Mongo paths, public types, route authorization and OpenAPI aligned if their contracts change.
- Test asymmetric owners/projects, unavailable context, and completed handoff visibility.
- Do not change writes, acknowledgement rules, notifications, eligibility, or persistence schema.
Acceptance criteria: specification 3–5 and 6.

## 3. Move the Sales entry point
Owner: frontend implementer.
Depends on task 1 and the settled read contract from task 2.
Owned areas:
- Sales workspace composition in `frontend/src/features/leads/LeadDashboard.tsx` and its scoped styles/tests.
- A bounded Sales handoff task list/panel component in the same feature, if needed.
- `frontend/src/features/leads/LeadEstimateWorkspace.tsx` for removal of the embedded Sales handoff and unused import only.
- `frontend/src/features/workflow/SalesDesignHandoff.tsx` only for task-panel integration callbacks or shared query keys when necessary.
Work:
- Add the Sales tasks section with eligible assigned handoffs, real project/client context, and authoritative status.
- Open the existing checklist independently of estimation using the established side-panel pattern.
- Preserve saved data and existing Save draft / acknowledgement actions.
- Refresh task status after successful saves/acknowledgements and retain completed handoffs for viewing.
- Remove the embedded handoff from estimation while leaving Continue estimate behavior intact.
- Preserve loading, empty, retry, revoked-access, stale-version, responsive, keyboard and unsaved-change handling.
Acceptance criteria: specification 1–7.

## 4. Integrated integrity review
Owner: primary implementer; independent read-only reviewer in Mode A.
Depends on tasks 2 and 3.
- Confirm there is no Sales handoff form left inside estimation.
- Trace project/lead/estimate identity and ownership from task listing to reads and mutations.
- Confirm acknowledgement history, draft saves, Designer-side mounting and estimation behavior are unchanged.
- Inspect query refresh, task completion visibility, panel focus and unsaved-change handling.
- Preserve unrelated work and resolve findings before final checks.
Acceptance criteria: specification 1–7.

## 5. Verify final integrated result
Owner: verification runner in Mode A; primary implementer in Mode B.
Depends on task 4 and all writers finishing.
- Run focused Sales workspace, estimate-editor and handoff tests with different owners/projects, pending/completed states, successful saves, stale versions, and access denial.
- Check rendered Sales task opening/closing, keyboard focus, mobile layout, and unsaved-change handling using safe fixtures or the running app.
- Verify Continue estimate still opens estimation and the Designer handoff remains available in its existing location.
- Run frontend typecheck/build; run focused backend tests/typecheck/build if task 2 changed a contract.
- Run `git diff --check` and reconcile status against the captured baseline.
- Report exact checks and limitations; distinguish fixture verification from live authenticated validation.
Acceptance criteria: specification 1–7.

## Parallel work and ownership
Keep only one parent task active. In Mode A, independent read-only audits of task data/authorization and frontend placement may run during task 1. After the read contract is settled, backend and frontend writers may work on separate paths; the primary agent owns shared contract decisions and prevents overlapping edits. Final review and verification run after writers finish. In Mode B, perform these tasks inline sequentially.

No dependencies, migrations, commits, deployment, external messages, or production mutations are included. This plan relocates the existing handoff rather than introducing a new task engine or approval workflow.

## Implementation contract confirmed
The existing lists do not expose authoritative handoff status. Task 2 therefore adds `GET /sales-design-handoffs?limit=25&offset=0`, returning `{ items, total, limit, offset }`. Each item contains `estimateId`, `leadId`, nullable `projectId`, `projectName`, `clientName`, handoff `version`, `status` (`not_started`, `draft`, `awaiting_designer`, `acknowledged`) and `readOnly`. Authorization and eligible identity resolution mirror existing Sales handoff reads. Checklist answers are excluded from list responses. Existing detail and mutation endpoints remain unchanged.

Implementation ownership: backend list contract/repository/route/tests and frontend task presentation/checklist integration/tests are separate writers. Browser fixtures are temporary and owned by a separate verifier.

## Completion and verification
All five tasks completed in Mode A. Independent integrity review found no confirmed defects. Sales tasks now owns the checklist entry; Continue estimate no longer mounts it. Existing write/acknowledgement contracts and Designer placement are unchanged.

Final integrated commands (2026-12-07):
- Backend: `npm test -- tests/sales-design-handoff-list.test.ts tests/sales-design-handoff-list.replica-set.test.ts tests/route-operation-registry.test.ts` — 52 passed.
- Backend: `npm test -- tests/design-workflow-state.test.ts tests/design-workflow-state.replica-set.test.ts` — 332 passed.
- Frontend: `npm test -- src/features/leads/LeadDashboard.test.tsx src/features/leads/SalesHandoffTasks.test.tsx src/features/workflow/SalesDesignHandoff.test.tsx` — 25 passed.
- Frontend: `npm test -- src/features/leads/LeadEstimateWorkspace.checklist.test.tsx -t 'shows Save draft and Submit after setup and hides them when editing Main Baskets'` — 1 passed, 33 intentionally skipped.
- Both workspaces: `npm run typecheck` and `npm run build` — passed. Frontend retains a Vite large-chunk warning.
- `git diff --check` — clean.
- Rendered actual-component fixtures at 1440px and 390px passed task identity, keyboard/focus, dirty close/navigation, acknowledged viewing, loading/empty/error and overflow checks. Scripts and screenshots remain in `/private/tmp/prepare-handoff-qa.mjs`, `/private/tmp/run-handoff-qa-fast-close.cjs` and `/private/tmp/lisno-handoff-qa/`.

Limits: full suites and live authenticated browser integration were not run. Broader estimation checklist testing found 6 failures / 28 passes, identically reproduced using temporary untouched HEAD sources; evidence `/private/tmp/handoff-checklist-baseline.log`. Those temporary source files were removed. Relocated-panel 409 refresh and displayed acknowledgement status transition lack dedicated interaction assertions; existing handling was reviewed and relevant workflow regressions passed. No lint script exists. No dependencies, migrations, seeds, production writes, stack restarts, commits or deployment. Builds produced ignored `backend/dist/` and `frontend/dist/` artifacts.
