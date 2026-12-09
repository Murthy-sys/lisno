# Vendor All Projects implementation plan

Status: Specification and task plan approved; Mode A selected. Implementation, integrity review and scoped verification complete. Four pre-existing registry assertions remain failing as documented below. Not deployed.

Source: [Approved specification](../specs/2026-12-10-vendor-projects-navigation-design.md).

## Implementation contract and evidence refinements

Add All Projects alongside My work and remove the pictured Project notices section. Details contain only the selected project's accessible work belonging to the authenticated vendor. Preserve the compact execution/payment designs and all earlier dirty work.

Two implementation details established by code inspection:

- Existing web navigation uses `procurement.vendor_work.read`, but the backend execution read operation uses `execution.tracker.read`. Preserve both layers: vendor-only web routes retain the vendor-work navigation permission and require execution-read access for data; new backend operations use the existing execution read permission plus active-vendor and issued-work ownership enforcement. Do not change role grants or grant staff-project access to vendors.
- `PMNotifications.tsx` currently generates `/vendor?pm=1`, not a project ID. Redirect this legacy marker to All Projects; generate `/vendor/projects/:projectId` for new vendor project notifications. If a legacy link carries a genuine project ID, route to that detail and let backend membership validation decide access. Existing assignment notification parameters keep precedence and continue opening work. Do not interpret `1` as a project ID.

These clarify the specification's requested compatibility without expanding its scope.

Read contracts to settle in phase 1:

- `GET /vendor/projects`: bounded `q` (trimmed literal search, maximum 200 characters), `activity=all|active` default all, `limit` default20/max100, `offset` default0/max1000000. Return `{items,total,limit,offset}`. Each item contains only `projectId`, `projectName`, `projectNumber`, `workCount` and vendor-scoped execution counts.
- `GET /vendor/projects/:projectId`: validate bounded existing execution filters/pagination and return an allowlisted project identity plus this vendor's paginated accessible work and full project-scoped vendor counts. No generic staff project object, policy, unissued deadlines, other vendors or financial aggregates.
- Membership and counts derive from the same current accessible issued assignments/order revisions as My work. Group unique project IDs before project pagination. Stable project-name/ID ordering; search name/number before slicing. Active work follows the established execution open/terminal definitions; completed accessible work remains in All Projects. Reuse authoritative domain helpers rather than introducing new completion rules.
- UI project query keys live beneath `executionKeys.all` and include actor/vendor/session identity plus project/filter parameters. This reuses existing execution mutation/live invalidation. Prove invalidation in tests rather than adding parallel invalidation systems.
- Project work actions reuse existing vendor assignment/detail components. A project detail must reject an arbitrary selected assignment outside that project, even if another project also belongs to the same vendor. Validate that relationship on the backend before returning contextual detail; do not rely solely on list-page membership or UI hiding.

## Phase 1. Baseline, contract and ownership

Owner: primary. All later phases depend on this phase.

1. Capture initial dirty paths, target diffs and untracked target copies outside repository sources. Inspect the earlier changes to execution service/API/workspace, VendorWorkPage and tests before assigning any dirty target.
2. Trace current assignment visibility, terminal/open definitions, source projections, notification formats and query invalidation. Confirm the explicit project DTO cannot leak fields through a reused helper.
3. Settle exact shared TypeScript query/response shapes and assignment-context validation before parallel writers. Primary owns frontend API/query-key changes; backend owns backend contracts. Communicate the shared shape once to all writers.
4. Confirm actual imports of PMVendorCoordination and native consumers. No native navigation or contract change is expected. Do not modify the existing vendor/staff access policy.

Acceptance: approved-spec criteria1–6 are mapped to source and all dirty target ownership is explicit.

## Phase 2. Vendor-scoped backend reads

Owner: backend slice. May run alongside phase3 after phase1.

Owned files:

- `backend/src/contracts/vendor-execution.ts`
- `backend/src/domain/vendor-execution.ts`
- `backend/src/services/vendor-execution.service.ts`
- `backend/src/services/vendor-execution-access.ts` only if an explicit vendor membership helper belongs here; preserve staff `requireExecutionProject` semantics.
- `backend/src/routes/vendor-execution.ts`
- `backend/src/domain/route-operations.ts`
- `backend/src/openapi/vendor-execution.ts`
- `backend/tests/vendor-projects.replica-set.test.ts` (new)
- `backend/tests/vendor-projects.test.ts` (new bounded query/projection/OpenAPI coverage if appropriate)
- `backend/tests/fixtures/vendor-execution-route-operations.ts` and registry test expectations only as needed for the new read operations.

Work:

- Add strict query validation, additive allowlisted contracts, two read routes and operation/OpenAPI registrations.
- Reuse active user/vendor binding and current issued assignment/order checks. Reject missing, inactive, mismatched or foreign vendor/project access with non-disclosing responses.
- Group accessible assignments into unique projects before search/filter/pagination. Count only that vendor's work; return paginated project work without fetching a staff project response.
- Reuse existing projection/lineage logic with a focused helper extraction if necessary. Do not duplicate or weaken authorization or transaction semantics. Keep existing list/detail/mutation contracts compatible.
- Ensure project-context selected assignment validation on the read path. If adding an optional project context to existing assignment detail, validate it strictly and preserve omitted-context behavior for My work.
- Test two vendors sharing one project with asymmetric counts and distinct work/evidence markers; another project owned only by one vendor; a third unrelated vendor; >one assignment page; duplicate assignments in one project; cancellation/supersession/inactive access; completed history; strict search/limits; and mismatched project/assignment IDs.
- Assert response serialization excludes other-vendor/private-commercial data and staff-only policy/unissued fields, not merely that the UI hides them.

Acceptance: spec2–5 and backend part of1/8. No model/index/migration/configuration or write workflow changes.

## Phase 3. Dedicated vendor project screens

Owner: frontend screen slice. May run alongside backend after shared contract settlement.

Owned new files:

- `frontend/src/features/vendor/VendorProjectsPage.tsx`
- `frontend/src/features/vendor/VendorProjectDetailPage.tsx`
- `frontend/src/features/vendor/vendorProjects.css`
- `frontend/src/features/vendor/VendorProjectsPage.test.tsx`
- `frontend/src/features/vendor/VendorProjectDetailPage.test.tsx`

Work:

- Build compact All Projects list with project name/number, Your work counts, activity filter, search, refresh, pagination and View Details links.
- Build project detail with project identity, vendor-only work counts and existing `VendorAssignmentList`/work detail presentation as appropriate. Reuse current acknowledgement/photo/update workflows without copying business logic.
- Use primary-provided identity-scoped API/query keys and project-context validation. Never use staff project/PM panels or broad project-status responses.
- Prevent cached prior-project/identity details flashing while a new project loads. Handle loading, empty, denied, missing, offline/stale and error states; block mutation entry on stale/denied context.
- Support compact responsive layout, readable names/numbers, keyboard links/controls and visible focus. Keep no new decorative libraries or unrelated global styles.
- Test list uniqueness/rendering, filters and offset resets, empty/denied states, navigation, same-project selection boundaries, other-project response rejection and current work actions. Do not hardcode screenshot values or financial totals.

Acceptance: spec1–5/7. Owner does not edit router, shared execution components/API, VendorWorkPage or PM components; request required integration changes from primary.

## Phase 4. Navigation, removal and integration

Owner: primary. Shared contracts may be prepared in phase1; final integration waits for phases2/3.

Owned files:

- `frontend/src/features/execution/executionApi.ts`: additive project DTOs, API methods, identity-scoped query keys beneath execution root.
- `frontend/src/app/routeRegistry.ts`, `frontend/src/app/router.tsx`
- `frontend/src/components/layout/navigation.test.tsx` and existing route tests if applicable.
- `frontend/src/features/vendor/VendorWorkPage.tsx` and `VendorWorkPage.test.tsx`
- `frontend/src/features/project-manager/PMCounterpartPanel.tsx`: remove obsolete vendor-only wrapper only if unused; keep shared counterpart behavior.
- `frontend/src/features/project-manager/PMNotifications.tsx` and relevant existing/new notification link tests.
- `frontend/src/features/execution/ExecutionDetailPanel.tsx` and focused tests only if needed to enforce project context while reusing vendor details. Keep the staff branch unchanged.
- `ExecutionLiveProvider.test.tsx` or `ExecutionWorkspace.test.tsx` for integration regression; change provider/workspace source only if existing invalidation/routing cannot satisfy approved behavior.

Work:

- Register vendor-only All Projects list/detail and sidebar entry; preserve My work and existing payments behavior.
- Remove Project notices from VendorWorkPage; remove tests expecting that section and replace with absence/compatibility coverage. Keep Procurement/Designer/PM counterpart tests.
- Update vendor notification links to explicit project detail. Route legacy `pm=1` to list and real project IDs to scoped detail; retain assignment deep links.
- Confirm selected project/assignment context cannot open another project through a query string. Reuse existing work actions with scope verification rather than weakening its API.
- Verify mutation/live refresh invalidates all project summaries through existing execution root keys. Add focused regression; avoid unnecessary mutation edits.
- Review incremental target diffs against baseline and recheck other roles' navigation.

Acceptance: spec1/4–8. Primary reconciles all contracts and shared files.

## Phase 5. Integrity review

Owner: read-only integrity reviewer in Mode A, primary inline in Mode B. Depends on all product writers stopping.

Review server-side vendor/project/assignment lineage, allowlisted responses, direct URL authorization, multi-page grouping, count meanings, stale query isolation, cache invalidation, legacy notifications and removal scope. Check compatibility with current work/payment/photo and staff PM behavior. Resolve confirmed findings and verify fixes before final tests. No production calls or mutations.

Acceptance: no unresolved authorization, cross-vendor leakage, workflow or preservation defects.

## Phase 6. Verification and handoff

Owner: final verification runner in Mode A; primary in Mode B. Primary owns final visual acceptance.

Backend commands from `backend/` (include the new unit file if created):

```text
npm test -- tests/vendor-projects.test.ts tests/route-operation-registry.test.ts tests/project-vendor-workflow-inventory.test.ts
npm test -- tests/vendor-projects.replica-set.test.ts tests/vendor-execution.replica-set.test.ts tests/vendor-execution-integration.replica-set.test.ts
npm run typecheck
npm run build
```

Use an isolated replica set for transactional tests. Update only accurate route inventory fixtures, never loosen authorization assertions to pass tests.

Frontend commands from `frontend/`:

```text
npm test -- src/features/vendor/VendorProjectsPage.test.tsx src/features/vendor/VendorProjectDetailPage.test.tsx src/features/vendor/VendorWorkPage.test.tsx src/features/vendor/VendorPaymentChecks.test.tsx src/features/execution/ExecutionWorkspace.test.tsx src/features/execution/ExecutionLiveProvider.test.tsx src/components/layout/navigation.test.tsx
npm run typecheck
npm run build
```

Also run affected notification/deep-link tests and shared detail regressions. Report exact additional files/commands in the final evidence section. No lint script exists. Native source is unchanged unless a direct consumer is discovered; report any resulting native checks separately.

Browser checks with synthetic data:

- Sidebar All Projects → unique project list → View Details → correct vendor-only work → existing action/detail → back navigation.
- Multiple projects/rooms and long names; search/active filter/pagination; direct URL denial and stale/failed refresh; legacy pm marker and assignment links; work mutation refresh.
- Project notices absent, Payments and My work unchanged; check other-role counterpart panels through focused regressions.
- Inspect screenshots at390/768/1440 and wide desktop. Compact fonts and spacing, no page overflow, keyboard operation and correct focus.
- Never use real customer submissions/uploads or live database writes for browser QA.

Finish `git diff --check`, `git status --short` and baseline preservation review. Remove only task-created temporary QA fixtures/artifacts, stop task browsers/servers and record results, warnings, unrun checks and remaining limitations. No claim of complete verification if a required check is blocked.

## Dependencies, risks and rollback

Sequence: phase1 → parallel phases2/3 → phase4 → phase5 → phase6. Only one parent implementation phase is active; parallel slices have non-overlapping ownership. Primary alone owns shared integration. Mode A agents must preserve other writers' changes and notify primary of contract adjustments. Mode B uses the same sequence inline.

Principal risks are broad project response reuse, grouping after assignment pagination, mismatched selected assignment IDs, stale identity/project caches and legacy notice routing. Explicit DTOs, server membership validation, project-before-pagination grouping and asymmetric regression fixtures address these.

No database/index migration or dependency change planned. New read routes should deploy before new frontend pages in a future separately authorized deployment. Rollback restores only this task's incremental edits against the captured baseline; prior execution/Payments/PM work stays intact. No staging, commit, push, deployment, seeds, live migrations or customer communication is authorized.

## Open decisions and approval boundary

No new business blocker is identified. The approved scope includes completed accessible vendor work under All Projects, with optional Active work filtering. All Projects remains alongside My work; payment details remain unchanged. After task-plan approval, ask the required execution-mode question once. Do not implement before that selection.

## Implementation and review evidence

Implemented vendor-only All Projects navigation, unique project list and scoped project detail. Project detail reuses the vendor assignment/actions panel and adds own order reference and reported progress through an optional list presentation flag; My work keeps its existing display. Removed the obsolete vendor Project notices wrapper while retaining shared staff PM counterpart functionality. New vendor notices link to project details; legacy pm markers route to the project list or scoped detail, with assignment links retaining precedence.

Backend reads group authorized current issued assignments by project before pagination and expose explicit vendor project summaries. Contextual assignment reads validate project ownership before projection. Frontend project/detail query keys include actor/vendor/session identity beneath the existing execution root. The shared panel uses server project context and omits the broad Project Status action in this view. Transient project refresh failures disable updates/protected previews while preserving drafts; denied or mismatched access removes the view.

Integrity review found no confirmed defects. The additional real-panel regression verifies retained draft text and disabled saving while project context is unavailable. Prior dirty files outside owned overlap paths were byte-compared against `/tmp/lisno-projects-baseline` with no unexpected changes.

Backend verification:

- `npm test -- tests/vendor-projects.test.ts`: 4 passed.
- `npm test -- tests/vendor-projects.replica-set.test.ts tests/vendor-execution.replica-set.test.ts tests/vendor-execution-integration.replica-set.test.ts tests/project-vendor-workflow-inventory.test.ts`: 39 passed against an isolated replica set.
- `npm run typecheck` and `npm run build`: passed.
- Broad route-operation registry suite: 46 passed, 4 failed due to existing inspection-operation inventory drift. The failing assertions are normative operation rows, project-workflow operation inventory, mounted manifest and routed permission cardinality (expected 283, actual 285). Baseline/current permission cardinality is 285; the only new operation keys for this task are its two vendor project reads, correctly included in the task's fixture. Nine earlier inspection operation rows remain missing from the unrelated normative inventory. These failures were not hidden or repaired as part of this task.
- Evidence logs: `/tmp/lisno-projects-backend-{replica,registry,build}.log`.

Frontend integrated command:

```text
npm test -- src/features/vendor/VendorProjectsPage.test.tsx src/features/vendor/VendorProjectDetailPage.test.tsx src/features/vendor/VendorWorkPage.test.tsx src/features/vendor/VendorPaymentChecks.test.tsx src/features/execution/ExecutionWorkspace.test.tsx src/features/execution/ExecutionLiveProvider.test.tsx src/components/layout/navigation.test.tsx src/features/execution/ExecutionDetailPanel.vendor-project.test.tsx src/features/project-manager/PMNotifications.vendor-project.test.tsx src/features/vendor/VendorAssignmentList.test.tsx
```

Result: 225 tests passed across 10 files, including real-panel draft preservation, identity/project mismatch, query invalidation, legacy routes and previous work/Payments regressions. Final typecheck/build and browser outcomes are recorded below when finished.

No full repository suite or native build is claimed. No native consumer changes, dependencies, model/index migration, configuration changes, live data mutation, deployment, commit or push were performed. New backend routes must precede frontend deployment in any separately authorized rollout. Existing registry failures remain a repository verification limitation.


Final frontend `npm run typecheck` and `npm run build` passed. Vite retained its existing large-chunk warning (main bundle approximately 4,332.60kB); bundle optimization is outside this change. Final verification logs are `/tmp/lisno-projects-final-{tests,typecheck,build}.log`; build output is ignored `frontend/dist/`.

Browser verification used synthetic data and actual AuthProvider/project components and Sidebar. Screenshots were visually inspected at 390, 768, 1440 and 2792px: compact 22–24px page headings, 13px body text and no page overflow; narrow work tables remain horizontally accessible. Project search, activity filtering, pagination, empty states, View Details and own-work opening passed. Assignment detail requests carry the selected project ID and omit the broad Project Status action. A simulated failed project refresh retained the real work dialog and disabled its action. Foreign-project access displayed unavailable, and the legacy `pm=1` link opened All Projects. No live customer data or mutations were used.

Browser QA also verified a legacy real project ID link, keyboard back navigation and absence of Project notices. Browser submissions/uploads were not performed; rendered tests cover draft and mutation behavior. Task-created fixtures/screenshots/logs were removed and the task browser/server stopped. Browser report: `/tmp/lisno-projects-visual-qa.txt`. Final diff hygiene and unrelated baseline preservation checks passed.
