# Client kickoff material selection: task plan

Date: 2026-11-29
Status: Specification and task plan approved; Mode A selected on 2026-11-30. Tasks 1–8 complete. Implementation and targeted verification complete; full-suite baseline failures documented below.

Source of truth: [Approved specification](../specs/2026-11-29-kickoff-material-selection-design.md).

## Outcome and invariants

Automatically surface eligible approved-estimate items at Client kickoff when both saved flags are Yes. The assigned Designer offers two distinct saved material rows from that same Main Line, with one image each. The project's Client approves exactly one option or requests changes. Preserve immutable rounds, prior approvals, same-line/room identity, authorized images, current Configuration rules and existing design-submission/deferral boundaries.

No cross-line material links, price UI, estimate repricing, native mobile screens, additional kickoff-completion gate, automatic stock ordering, migration/backfill, external email, deployment or backend restart.

## Ownership and execution

Keep one parent task in progress. Capture the current dirty-path set and target diffs before writers start. The only dirty path during plan discovery was the new specification; recheck before implementation.

| Owner | Responsibility and paths |
| --- | --- |
| Primary | Source interpretation, shared DTO/command contract, integration decisions, shared help text, specification/plan and final reconciliation |
| Backend writer | Backend domain/model/repository/service/routes/storage adapter, source projection, workflow enforcement, authorization registry/OpenAPI/app wiring and backend tests |
| Frontend writer | New workflow Material selection components/API adapter/styles/tests; Designer/Client workflow placement; Configuration contextual help integration and frontend authorization contract if required |
| Integrity reviewer | Read-only authorization, lineage, immutable history, concurrency, upload and workflow review after writers finish |
| Verification runner | Final integrated checks after findings are resolved; no product edits |

In Mode A, backend and frontend writers can run in parallel only after task 2 freezes the shared contract and identifies exact file ownership. Backend tasks 3–5 are dependent work within one owned slice. In Mode B, the primary implements all slices sequentially. Do not start agents before execution-mode selection.

## Task 1: Baseline and source trace

Owner: primary. Dependencies: plan approval and execution choice. Acceptance: AC1, AC6, AC7.

- Capture fresh status, relevant diffs and untracked target contents. Preserve prior Material features and unrelated edits.
- Trace the actual approved estimate source, stable included line/room IDs and assignment source for each supported workflow version. Do not derive customer-approved scope from mutable unapproved draft lines.
- Confirm Client kickoff availability and completed-project behavior using existing workflow predicates; avoid new frontend clock or stage inference.
- Trace current Configuration resolution through `estimator-catalogue.service.ts`, `design-requirements-mongo.ts`, `design-requirements.service.ts` and memory fixtures. Determine the narrow additive projection needed for Overview flags, same-revision Material rows and resolved labels.
- Trace every existing physical-sample mutation/submission path, including generic checklist actions and defer/reopen. Identify all enforcement points so old clients cannot bypass Client choice.
- Confirm authenticated image upload/streaming/storage cleanup patterns and existing project Client-action discovery surfaces.

Deliverable: verified sources, exact extension points, baseline and frozen ownership. Escalate only a material contradiction with the approved spec; routine implementation choices stay within scope.

## Task 2: Freeze contracts and state transitions

Owner: primary with backend/frontend agreement. Depends on task 1. Acceptance: AC1–AC8.

- Define shared public types in a narrowly scoped Material-selection module: project-item identity, room context, eligible saved row, readiness issue, round summary, role-filtered detail, image reference and allowed actions. No price or private storage paths in Client-facing shapes.
- Use a deterministic selection identity scoped by project, approved estimate line and Main Line. Round IDs, option-slot IDs and source material-row IDs are separate. Never use labels or array positions as join keys.
- Define draft, published, changes-requested, withdrawn/superseded and approved transitions. Approved rounds retain one chosen option; a replacement opens a new round rather than editing the old one. Define how the current pending replacement affects submission while the earlier approved record remains history.
- Specify the relevant source digest: inclusion/line/room identity, both flags and selected same-line material content/labels. Exclude price and unrelated configuration changes. Keep stored source revision identity for audit without making every unrelated revision bump invalidate a published choice.
- Settle list/detail, draft-save, image upload/remove/read and round-action routes under `/projects/:projectId/material-selections`. Commands carry expected aggregate/round version, current source token where applicable and idempotency key; approval carries exactly one option ID.
- Define repeat-command semantics, source/assignment conflicts, missing or unavailable media, role-filtered errors and cleanup ownership. Match existing API error and query-key conventions.
- Document whether current state is derived from events or a transactionally updated head plus immutable events; keep approval, requirement resolution and audit in the same transaction.

Deliverable: implementation-ready shared contract and transition table. No new permissions beyond the spec. Any material product change returns to the affected approval gate.

## Task 3: Backend eligibility, aggregate and persistence

Owner: backend writer. Depends on task 2. Acceptance: AC1, AC2, AC5, AC7.

Affected areas: new focused Material-selection domain/model/repository modules; `estimator-catalogue.service.ts`, `design-requirements-mongo.ts`, repository types/memory/Mongo adapters and tests.

- Project eligible items from approved included scope and both current flags. Resolve Material rows only from the same Main Line's current saved revision; normalize legacy single rows without manufacturing a second option.
- Reject malformed/missing references explicitly. Keep room-specific item identities separate. Read-only list projection must not create aggregate documents, uploads, tasks or history.
- Persist an aggregate per project item with transactional CAS, immutable submitted snapshots and append-only events. Keep current draft editable while published/acted rounds are readonly.
- Implement draft save, publish, changes request, withdrawal/revision and single-option approval semantics. Distinguish a pending round invalidated by relevant source changes from an approved historical choice that remains unchanged.
- Align memory/Mongo behavior where repository contracts change. Preserve existing legacy Design-rule digests and generic requirements for unaffected lines.
- Add domain and replica-set tests for all flag combinations, approved versus unapproved scope, two rooms with the same Main Line, two unequal projects, no rows/one row/two rows, duplicate row IDs, label collisions, removed references and current draft precedence.

Deliverable: stable source projection and lifecycle with focused persistence tests.

## Task 4: Backend media, authorization and API

Owner: backend writer. Depends on task 3. Acceptance: AC2–AC5, AC8.

Affected areas: new Material-selection service/router/storage adapter, existing authenticated upload utilities, canonical route operations/authorization/OpenAPI and `app.ts` wiring.

- Enforce active assigned Designer preparation/publish permissions and active project Client decision permissions server-side. Super Admin cannot act as Client. Cross-project and wrong-round references must not disclose data.
- Accept one bounded JPEG/PNG/WebP image per option through validated storage abstractions. Reject spoofed formats, oversized files, invalid metadata and image ownership mismatches.
- Authorize before accepting upload bytes, revalidate ownership/round state at commit, and compensate stored objects on failed metadata writes. Account for cancel, retries, version conflicts, replaced draft images and shared historical references.
- Serve images through scoped authenticated endpoints with safe MIME headers and opaque references. Client access is limited to published/acted rounds; failed/missing image reads cannot silently show another image.
- Register every new endpoint in runtime authorization and OpenAPI; add route/auth inventory tests. Validate all request bodies and multipart fields.
- Test concurrent approve A versus approve B, approve versus request-changes/withdraw, duplicate idempotent requests, same key with different input, revoked assignment, deleted Client, unauthorized image reads and atomic rollback.

Deliverable: protected APIs and verified media lifecycle.

## Task 5: Integrate physical-sample requirements

Owner: backend writer. Depends on tasks 3–4. Acceptance: AC4, AC6, AC7.

Affected areas: `design-requirements.ts`, `design-requirements.service.ts`, project workflow/action projections, submission checks and focused existing tests.

- Resolve eligible physical-sample status from the material-selection decision authority. Publication alone never satisfies it.
- Prevent generic Designer approval/completion from resolving an eligible material choice, even through old clients or direct API calls. Preserve reasoned authorized deferral and its distinct pending-selection meaning.
- Retain unrelated finish/shop-drawing/stock/PO requirements and existing kickoff completion behavior. Do not add procurement price or order effects.
- Include pending selections in the existing project action surfaces and make them reachable after kickoff without duplicating rows on refresh.
- Keep old Designer approvals as history; do not manufacture Client choices or retroactively reopen completed projects/stages. Test in-progress existing projects and completed projects separately.

Deliverable: one authoritative workflow result and bypass regression coverage.

## Task 6: Designer and Client web flow

Owner: frontend writer. Depends on task 2; may progress alongside backend tasks 3–5 using agreed mocked responses. Acceptance: AC1–AC5, AC8.

Affected areas: new focused Material-selection components/API/query module in `frontend/src/features/workflow`; `ProjectWorkflowPanel.tsx`, Designer/Client project consumers, `ProjectDesignRequirementsPanel.tsx`, Configuration Design contextual help and tests. Primary owns shared help/type edits to avoid overlap.

- Place Material selections at Client kickoff and retain a visible pending-selection entry afterward. Use backend eligibility and allowed actions; no client-side substitute approval logic.
- Designer list shows one row per project item with room and status. Open a focused editor with exactly two option slots, same-line saved-row dropdowns, image upload/preview and Client-visible notes. Save incomplete draft separately from publishing.
- Client sees published pairs with enlargeable images, no default radio selection and one explicit approval action. Support request changes with reason. Hide actions on acted rounds; show readonly chosen option and revisions.
- Integrate defer/status presentation with the existing requirement panel so the same item does not offer conflicting generic approval controls.
- Scope queries/forms by actor/project/item/round, preserve edits on recoverable failure, reuse uncertain command keys and refresh all impacted selection/workflow/requirements queries after mutations. On denial, remove stale protected content.
- Use existing typography, surfaces and controls; avoid prices and internal-only configuration fields. Support narrow-screen stacked comparisons, visible focus, labelled inputs, upload status and dialog focus return.
- Update Configuration help and obsolete `selectionNeeded` metadata-only documentation to describe the two-flag behavior and same-Main-Line source, without changing category navigation or auto-switching category.
- Rendered tests cover empty/source-issue/readonly/error/conflict states, two identical type labels with distinct row IDs, no draft leakage, choice of either option, no choice, project switching, upload failure and hidden acted controls.

Deliverable: tested Designer/Client UI aligned with backend contracts.

## Task 7: Integration and integrity review

Owner: primary, with read-only integrity reviewer in Mode A. Depends on tasks 3–6.

- Inspect complete diff against baseline; reconcile DTOs, route authorization, role projections, shared rules and test fixtures.
- Review approved-scope lineage, per-room identity, current versus frozen source rules, legacy digest compatibility and removed-line history.
- Review immutable approval/media evidence, transactional CAS/idempotency, compensation, assignment changes, no generic-approval bypass and deferral semantics.
- Resolve confirmed defects before final verification. No source writer continues during final tests.

Deliverable: reviewed integrated result with recorded findings and resolutions.

## Task 8: Final verification and handoff

Owner: primary; verification runner after review in Mode A. Depends on task 7. Acceptance: all criteria.

Start with focused new domain/service/API/replica-set and rendered suites, then existing affected suites:

- Backend: new Material-selection tests; `tests/design-requirements.test.ts`, `tests/design-requirements.replica-set.test.ts`, `tests/route-operation-registry.test.ts` and OpenAPI/authorization inventory tests touched by the new operations.
- Target existing workflow, design submission/signoff, Configuration Material and historical-digest regressions as needed by the actual changed call graph. Use real isolated Mongo replica sets for transactions; never point tests at user data.
- Frontend: new Material-selection tests; `ProjectDesignRequirementsPanel.test.tsx`, affected `ProjectWorkflowPanel`/Designer task/Client project tests, and Configuration Design help tests.
- Run `npm run typecheck`, `npm test` and `npm run build` in backend and frontend for this approval/upload/shared-contract change. Triage unrelated failures against the captured baseline; report exact unresolved failures instead of widening product scope. No lint script exists.
- Browser QA with synthetic fixtures: desktop/mobile Designer draft/upload/send, Client image inspection and one-of-two choice, changes request, revisions/readonly state, keyboard/dialog behavior, error retry and cross-project navigation. Inspect console/network and run accessibility checks. Do not restart the user's existing backend.
- Run `git diff --check` and compare final status to baseline. Move temporary screenshots/harness/logs outside product source; report ignored build outputs and any retained artifacts.

Acceptance mapping: eligibility and source tests prove AC1–AC2; end-to-end service/rendered flows prove AC3–AC5; generic-action/submission regressions prove AC6; snapshot/source/digest tests prove AC7; storage/auth/identity-failure tests prove AC8; builds, integrated suites and browser QA prove AC9.

Final handoff records outcome, affected files, exact checks/results, unrun checks, limitations, artifacts and runtime reload requirements. Do not claim completion with unresolved in-scope failures. No seed, backfill, migration, production mutation, commit, push or deployment is included.

## Execution record

- Captured baseline in `/tmp/lisno-kickoff-material-baseline/`. Initial dirty paths are only this specification and plan.
- Started separate read-only backend source/security and frontend placement audits before settling the shared contract. No product edits yet.

- Source audit found existing generic requirements read mutable estimate lines. The new feature resolves approved review snapshots and quotation-v3 lineage rather than reusing mutable scope; generic requirements integration remains additive to avoid changing unrelated historical digests.
- Shared contract frozen in `backend/src/contracts/material-selections.ts` with `shared/projects/materialSelections.ts` re-export. Primary owns these files; backend/frontend writers own separate workspace paths.
- Routes: list/detail under `/projects/:projectId/material-selections`; PUT `/:selectionId/draft`; POST `/:selectionId/rounds/:roundId/actions`; POST/DELETE `/:selectionId/rounds/:roundId/options/:optionId/image`; GET `/:selectionId/images/:imageId`. Image multipart field is `image`. Mutation responses are selection detail. Option slot IDs are `option-1` and `option-2`, distinct from material row IDs.
- Common UI entry is `ProjectWorkflowPanel`, independent of the existing `showDesignRequirements` flag because Client currently only enables that generic panel after published design documents. Kickoff anchor and persistent section keep selections reachable at the correct stage.
- A replacement round requires a new Client decision for future submission unless reasonedly deferred; the previous approved round remains readonly history. The Client sees published history, never the replacement draft. No new kickoff-completion blocker.

- Backend and frontend writers completed their owned slices. Focused frontend checks: 16 Material panel/API tests and 91 workflow/requirements/Client/Designer regressions passed. Backend focused service/domain/HTTP/requirements checks and isolated Mongo replica tests passed; exact final integrated counts will be recorded below.
- Primary review fixes completed: historical approval fallback only when no review rounds exist; v2 approval proof validation; image availability blocks approval but permits request changes; exact upload retry after publication returns prior result before storage writes; deferral binds the current round ID.
- Browser QA used real React components and authenticated API adapters with synthetic fetch/XHR fixtures, not live user data: Designer save/upload two images/publish; Client desktop and 390px comparison, radio exclusivity, image enlargement and Escape focus return; approval/reload read-only; change request/new revision/history; failed save preserves input and exact retry succeeds. No horizontal overflow at 390px/1440px. Material region axe reported zero violations. Simulated missing images disable approval while Request changes remains available.
- Browser harness and screenshots moved to `/tmp/lisno-kickoff-material-qa/`; isolated browser and port 4187 Vite process stopped. The user's backend service was not restarted. Browser fixtures verify UI integration; isolated backend HTTP and replica tests verify server enforcement.

- Independent integrity review completed with no confirmed blocker. Reviewed approved scope, current Configuration identity, Client ownership, hidden drafts, immutable media/rounds, CAS/source fencing/idempotency, generic bypass prevention and frontend cache/edit safety.
- Coverage limits recorded by review: competing Client decisions are service-tested with memory persistence; Mongo replica tests cover source, CAS and transaction rollback but not a complete concurrent HTTP/Client scenario. Assignment-revocation/deleted-Client transitions rely on existing authorization guards without a dedicated new transition test. Failed storage cleanup logs a safe warning; this feature adds no durable retry queue.

- Final focused verification: backend 112/112 tests in seven files, including isolated Mongo replicas, HTTP uploads, requirements, route registry and quotation OpenAPI; frontend 54/54 tests in four Material/requirements/workflow files. Both workspaces' typechecks and production builds passed. Frontend build reports a large-chunk warning.
- Unbounded full backend run was stopped after concurrent database fixtures caused widespread timeouts; full suites are rerunning with two workers. Existing API-documentation failures were reproduced against the captured baseline (four failures in both): stale route/Knowledge counts, Mode tier default, and an existing empty `required` schema. Current route count is baseline plus exactly seven feature operations. Full-suite results and remaining baseline comparisons pending.

- Full-suite comparison identified five new enterprise transport UI failures caused by an unregistered synthetic Material list response. Primary added the empty response to `frontend/src/test/fixtures/enterpriseTransport.ts` through its existing loading/error pipeline. Follow-up integrity review passed; impacted tests and final typecheck rerun pending. This changes test fixtures only.
- Backend baseline comparison reproduced all 60 observed failing test identities across 15 files (711 baseline subset tests passed). No backend failure delta found at this point.

- Frontend full run (`npm test -- --maxWorkers=2`) completed: 497 files, 8,032 passed and 149 failed tests. Baseline comparisons reproduced 144 failures exactly; five new fixture failures were fixed. Final enterprise fixture rerun: 68 passed, nine failures all matching baseline. Final frontend typecheck passed. The entire frontend suite was not repeated after this fixture-only fix; no production source changed after the successful build.
- Backend assigned-project visibility suite also has a baseline-reproduced five-second setup timeout. An isolated current rerun produced follow-on duplicate-fixture failures after the timed-out asynchronous setup continued; no unrelated timeout or test-source change was made.
- Detailed commands, counts and baseline comparison logs: `/tmp/lisno-kickoff-material-verification/commands-and-results.md`. Full suites are not green; baseline failures remain outside this feature scope.

## Final handoff — 2026-11-30

Implementation and integrity review are complete. No unresolved in-scope regression remains. Full repository suites are **not green** because of verified pre-existing failures.

| Check | Result |
| --- | --- |
| Backend focused Material service/domain/routes/replicas, design requirements/replicas, registry, quotation OpenAPI | 112 passed across 7 files |
| Frontend focused Material panel/API, requirements and workflow | 54 passed across 4 files |
| Backend `npm run typecheck` and `npm run build` | Passed |
| Frontend `npm run typecheck` and `npm run build` | Passed; final typecheck after fixture fix also passed |
| Backend `npm test -- --maxWorkers=2` | 8,729 passed, 62 failed, 24 skipped; 442 files (422 passed, 17 failed, 3 skipped). All 62 failure identities reproduced against captured baseline |
| Frontend `npm test -- --maxWorkers=2` before fixture fix | 8,032 passed, 149 failed; 497 files. 144 failures reproduced baseline; 5 new missing-fixture failures fixed |
| Final `npm test -- src/test/fixtures/enterpriseTransport.test.tsx --maxWorkers=1` | 68 passed, 9 failures exactly matching baseline; all new fixture failures resolved |
| Desktop/mobile browser and Material-region axe | Passed; zero axe violations in tested region |
| Final `git diff --check` | Passed |

Exact focused commands:

```sh
cd backend
npm test -- tests/material-selections.test.ts tests/material-selections-routes.test.ts tests/material-selections.replica-set.test.ts tests/design-requirements.test.ts tests/design-requirements.replica-set.test.ts tests/route-operation-registry.test.ts tests/quotation-openapi.test.ts
cd ../frontend
npm test -- src/features/workflow/ProjectMaterialSelectionsPanel.test.tsx src/features/workflow/materialSelectionsApi.test.ts src/features/workflow/ProjectDesignRequirementsPanel.test.tsx src/features/workflow/ProjectWorkflowPanel.test.tsx
```

Verification logs and baseline command/result index remain in `/tmp/lisno-kickoff-material-verification/`; synthetic browser artifacts in `/tmp/lisno-kickoff-material-qa/`. Ignored build outputs are `backend/dist/` and `frontend/dist/` (and normal TypeScript/Vite caches). No lockfiles or dependencies changed. No lint command exists, so lint was not run. The full frontend suite was not repeated after the test-only fixture correction; the affected file and typecheck were rerun. No live backend browser session was exercised: UI browser checks used synthetic APIs, while backend tests used isolated HTTP/memory/Mongo fixtures.

Known limits: baseline test failures and visibility-fixture timeout/cascade remain; Vite large-chunk and existing Mongoose deprecation warnings remain. Review coverage limits are recorded above. No live data mutation, migration, backfill, service restart, commit, push or deployment was performed. The existing backend must be restarted by the user to load the new routes.
