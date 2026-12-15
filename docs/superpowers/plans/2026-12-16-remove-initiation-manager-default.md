# Remove manager defaults from project initiation: task plan

Source: [approved specification](../specs/2026-12-16-remove-initiation-manager-default-design.md).

## Scope and working boundaries
Remove the manager/defaults section and automatic manager assignment from the shared initiation path for all supported actors. Keep the existing Super Admin Site/Project Manager assignment workflow. No global defaults deletion, new dependencies, migration, deployment, commit or push.

The completed Sales-field removal remains uncommitted in shared target files. Before writers start, capture `git status --short` and relevant per-target diffs and explicitly preserve those changes. Only one parent task is in progress at a time. No implementation begins until plan approval and execution-mode selection.

## Dependency-ordered tasks

### 1. Confirm contracts and existing changes
Owner: primary agent. Dependencies: execution-mode selection. Criteria: AC2–AC4.
- Inspect dirty diffs in the initiation service, dialog, DTO, OpenAPI and tests.
- Trace default-version parsing, receipt fingerprint/replay and all initiation callers. Keep legacy valid version fields accepted without manager assignment or default availability checks.
- Confirm canonical nullable `programManagerId` and existing Super Admin assignment/task synchronization. Identify assertions that currently expect automatic defaults, separating unrelated baseline failures.
- Set explicit file ownership before delegation; shared contract decisions remain with primary.

### 2. Implement bounded backend and frontend changes
Dependencies: task 1. These slices may run in parallel in Mode A because their paths do not overlap; Mode B performs them inline.

Backend owner: backend implementer in Mode A, primary in Mode B. Criteria: AC2–AC4.
- Own `backend/src/services/admin-project.service.ts`, the relevant initiation descriptions in `backend/src/openapi.ts`, and focused backend initiation tests.
- Remove default-manager resolution from this service. Create with null manager and truthful audit fields. Preserve Sales ownership, client handling, transactions, validation and receipt compatibility.
- Update tests in `admin-projects.test.ts`, `admin-project-unassigned-sales.test.ts`, `admin-projects-mongo.replica-set.test.ts`, and `project-initiation-default-creation*.test.ts` as required by the changed behavior; preserve tests for other creation paths.
- Cover Admin/Super Admin/Sales, configured/missing/inactive/stale defaults, no default resolution dependency, legacy payloads, replay after later assignment and no unintended writes.

Frontend owner: frontend implementer in Mode A, primary in Mode B. Criteria: AC1, AC4–AC5.
- Own `frontend/src/features/admin/AdminProjectInitiationDialog.tsx`, its test, and directly affected callers/types only after primary confirms ownership.
- Remove field, hint, default query, retry controls, embedded defaults entry/panel state, manager-name success text and submit blockers. Omit default version from new requests.
- Remove obsolete props only where necessary and preserve all Sales-field removal behavior and remaining form/retry validation.
- Test every supported mode for field/button/query absence and successful submission without defaults. Verify focus, keyboard handling and accessibility.

### 3. Integrate and review
Owner: primary; independent integrity reviewer in Mode A. Dependencies: both task 2 slices. Criteria: AC1–AC4.
- Inspect integrated diff, reconcile contract descriptions and confirm no environment-specific feature flag.
- Verify retry fingerprint compatibility and that replay never clears a later manager assignment.
- Exercise existing assignment tests for canonical Site/Project Manager identity, authorization and task synchronization. Fix only regressions within scope.
- Confirm unrelated defaults consumers, existing projects and completed Sales changes are preserved.

### 4. Verify and hand off
Owner: verification runner after writers finish in Mode A; primary in Mode B. Dependencies: task 3. Criteria: AC5 and all preceding criteria.
- Run focused frontend dialog/LeadDashboard and existing `ProjectPeopleAssignments.test.tsx` / `ProcurementProjectIdentityPanel.test.tsx` checks.
- Run backend initiation/default-creation suites, including applicable replica-set suites, plus the existing manager-assignment tests identified in task 1. Use a replica set; do not weaken transactions.
- Run `npm run typecheck` and `npm run build` in backend and frontend. Run builds sequentially because release metadata is shared. Run root `node scripts/release.mjs verify-local`, `git diff --check` and `git status --short`.
- Render synthetic Admin, Super Admin and Sales initiation at desktop/mobile widths; verify no manager/default controls or lookup, usable focus/submission, no overflow and accessibility.
- Record exact commands, results, existing failures, unrun checks and ignored artifacts. No lint claim: repository has no lint script.
- Report local implementation status and manual deployment requirement without claiming production was updated.

## Acceptance trace
| Criterion | Evidence |
| --- | --- |
| AC1 | Role-based rendered tests and desktop/mobile inspection; no defaults network lookup |
| AC2 | Backend creation tests across default states, null owner and audit assertions |
| AC3 | Legacy payload and receipt replay regression tests, including later assignment |
| AC4 | Preserved Sales tests plus existing assignment authorization/task synchronization tests |
| AC5 | Integrated focused tests, replica-set evidence, typechecks, builds, browser/accessibility and diff hygiene |

## Status
Specification and task plan approved; user selected Mode A. Tasks 1–4 completed, with one confirmed baseline test failure recorded below. Captured initial dirty paths and target diffs in `/tmp/lisno-manager-initial.diff`; existing Sales removal remains protected. Legacy default version remains optional and hashing is unchanged while creation ignores defaults. Independent integrity review found no confirmed defects.

## Final verification evidence

Changed this task: initiation service and OpenAPI description; shared frontend dialog/test and its AdminProjectsPage/LeadDashboard callers; backend admin audit expectation and two default-creation suites. Earlier Sales-field changes are preserved. No dependencies or migration required.

Exact integrated checks:

```sh
# backend: 176 passed, one confirmed baseline failure
npm test -- tests/project-initiation-default-creation.test.ts tests/project-initiation-default-creation.replica-set.test.ts tests/admin-projects.test.ts tests/admin-project-unassigned-sales.test.ts tests/admin-projects-mongo.replica-set.test.ts tests/project-manager-assignment.test.ts tests/project-manager-assignment.replica-set.test.ts tests/procurement-project-identity.replica-set.test.ts --maxWorkers=1
# frontend: 75 passed
npm test -- src/features/admin/AdminProjectInitiationDialog.test.tsx src/features/leads/LeadDashboard.test.tsx src/features/admin/ProjectPeopleAssignments.test.tsx src/features/admin/ProcurementProjectIdentityPanel.test.tsx
# backend and frontend: both commands passed in each workspace
npm run typecheck
npm run build
# root: all passed
node scripts/release.mjs verify-local
git diff --check
git status --short
```

Combined result: 251 passing tests, one baseline failure. The vendor city-filter test in `procurement-project-identity.replica-set.test.ts:133` expects vendor-local but receives no candidates. Untouched HEAD reproduced the same failure (three passed, one failed): fixture lacks approved induction required by existing vendor activation. This test does not invoke the changed initiation service. Baseline archive removed; log `/tmp/lisno-manager-baseline-procurement-identity.log`. No unrelated product logic changed to suppress it.

Both production builds passed and local release verification reported ready with matching release `eeb0adbec676b1ebeccc15f2cb20e30df6babc8f52c5221443d76c81b0ffe2fd`. These are local build checks, not production deployment verification.

Browser: synthetic Admin, Super Admin and Sales modes at 1440px and 390px show no manager/default controls or defaults/ownership requests, no overflow, and correct Client name focus after empty submission. Axe reported zero violations with color contrast disabled. Primary agent inspected the mobile Admin screenshot showing the lower form and footer without the removed section. Only console issue was the temporary harness favicon 404. Harness removed and server/browser stopped. Screenshots `/tmp/manager-removal-{role}-{width}.png`; final logs `/tmp/lisno-manager-final-*.log`. Build outputs and TypeScript/release caches remain ignored local artifacts.

Full suites, OCR and deployed runtime checks were not run. No commits, pushes, deployments, seeds, migrations or production mutations performed. Existing manager assignments remain preserved; new initiation projects wait for authorized assignment through the existing workflow.
