# Designer Cost approval history: task plan

Date: 2026-11-29
Status: Table-and-side-panel amendment implemented and verified in approved Mode A. Earlier grouped-history records and existing unrelated suite failures remain documented below.

Execution progress: T0–T6 complete. Baselines, writer handoffs and checks are under `/tmp/lisno-designer-cost-history/`. The initial 248-file capture omitted the collapsed untracked mobile directory; unchanged files were subsequently captured and the native writer reconstructed its two pre-edit originals from exact patches, verified with a reverse-patch check.

Mode A ownership refinement: the primary delegated only the native panel and its regression tests from T4 to `history_mobile`, with no overlap. Primary retained navigation, routing and native operation inventory.

Pre-final evidence: backend typecheck/build, 19 replica tests and 73 route/registry/contract checks passed. API docs has 83 passes and one verified pre-existing mode-tier assertion mismatch. Frontend owner checks passed 49 tests, typecheck and build; primary navigation/route checks passed 24 tests. Native focused checks passed 14 tests and contract drift passed 4 tests. Real registered-route browser checks passed 21 width/state combinations, keyboard drawer/expansion, synthetic request acceptance → save → approval → refreshed history, and permission-denied routing; no page errors, unexpected APIs, overflow or accessibility violations. Six console resource errors were the intentionally injected 503/403 cases. Final review and verification still govern completion.

Source of truth: [Approved specification amendment](../specs/2026-11-29-designer-cost-approval-history-design.md). The user approved the legacy-label and repeated-approval amendment on 2026-11-29. This plan amendment covers only AC9–10; the original implementation record remains unchanged.

## Outcome and constraints

Add **Cost approval history** to the Designer sidebar, show the Designer's saved decisions and prices, and remove business actions from completed costing rounds. Preserve pending invitation actions, unfinished costing, immutable financial evidence and personal access boundaries.

Use existing models, calculations, React Query and sidebar conventions. Do not add dependencies, alter pricing formulas, create a native history screen, migrate/backfill data, restart the running application backend, stage, commit, push or deploy. Tests may use isolated replica sets and disposable browser fixtures with synthetic data.

This is a financial-history and authorization change. Implementation requires the remaining repository gates: task-plan approval, then execution-mode choice. No subagents or product edits occur before that choice.

## Ownership and execution order

Only one parent milestone is in progress at a time. The parallel implementation milestone can contain independent owned slices.

| Milestone | Dependency | Owner in Mode A | Acceptance criteria |
| --- | --- | --- | --- |
| T0. Preserve baseline and confirm target contracts | Approved plan and selected mode | Primary | AC8 |
| T1. Publish shared contract and completion rules | T0 | Primary | AC2–6 |
| T2. Implement backend history and completed-round enforcement | T1 | Backend implementer | AC2–6, AC8 |
| T3. Implement web history and read-only costing display | T1 | Frontend implementer | AC1–2, AC4–5, AC7 |
| T4. Integrate navigation and native compatibility | T1; final integration after T2/T3 | Primary | AC1, AC4–5, AC7–8 |
| T5. Review integrated integrity and resolve findings | T2–T4 complete | Read-only integrity reviewer; fixes by original owners | AC2–6, AC8 |
| T6. Run final verification and record handoff | T5 complete | Verification runner and primary | AC1–8 |

T2, T3 and the independent parts of T4 can run together after the shared contract is settled. No two writers own the same file. In Mode B, the primary performs all milestones sequentially without implementation subagents. Every implementation delegate must be told that others share the worktree, to preserve their edits, and to return cross-boundary changes to the primary.

## T0. Preserve baseline

- Save initial `git status --short`, per-target tracked diffs, and copies/hashes of existing untracked target files under `/tmp/lisno-designer-cost-history/`. The existing Custom costing files are mostly untracked, so a tracked diff alone is insufficient.
- Confirm no writer is still editing these targets. Inspect existing changes before assigning ownership; preserve prior Procurement, signoff, costing and header-contrast work.
- Recheck the decision persistence, workspace capabilities, inbox counts, route registry and native consumers against the approved specification.
- Establish focused pre-change evidence where useful. Prior conversation suite counts are background, not evidence that the current tree passes.

Completion: target inventory and ownership are recorded; no unrelated files are altered.

## T1. Settle shared types and state rules

Primary owns `backend/src/contracts/estimate-custom-costing.ts` and `shared/estimation/estimateCustomCosting.ts` throughout implementation. Publish the agreed shapes to all writers before they begin.

- Define a typed optional decision-context snapshot: project/estimate context, item/room labels and stable IDs, quantity, UOM, mode/tier, component labels and accepted request identity. Money remains in existing integer-paise decision evidence.
- Define an allowlisted history item/page and query for `GET /designer/custom-costing-history`: limit/offset, optional action `approved` or `changes_requested`, deterministic newest-first ordering and existing pagination conventions. Missing legacy context is nullable; draft-save receipts are excluded.
- Preserve separate mode semantics. Sub-Vendor uses stored selling prices; PMC exposes stored vendor payable and its separately recorded fee; In-house uses saved component/aggregate evidence. Consumers must not reconstruct missing prices from live Configuration.
- Preserve existing inbox shapes unless an additive field is necessary. Define the default dashboard/header/queue read as active work: unresolved pending invitations and current accepted assignments with unfinished costing. Explicit status views may retain completed/closed records as read-only records. Filtering/counting must occur before logical paging.
- Define one shared backend rule for a closed round: a valid current approval is closed regardless of assignment; a Changes requested decision is closed for the same source fingerprint and accepted assignment. A new material source or newly accepted assignment can reopen changes-requested work. Merely refreshing or issuing a new idempotency key cannot reopen a closed round.
- Exact replay is checked before closed-round rejection, with existing actor and ownership checks preserved. No new general-purpose reopen operation is added.

Completion: backend and frontend writers use the same fields, null semantics, query defaults and completed-round predicate. Material deviations from the approved specification return to the primary before implementation.

## T2. Backend implementation

Backend owner has exclusive write access to relevant `backend/` files except the canonical shared contract owned by the primary. Expected targets:

- `src/models/EstimateCustomCostDecision.ts`
- `src/services/estimate-custom-costing.service.ts`, plus a focused history/projection helper if needed to keep it manageable
- `src/domain/estimate-custom-costing.ts`, or a focused completion helper
- `src/routes/estimate-custom-costing.ts`
- `src/domain/route-operations.ts`, `src/openapi/estimate-custom-costing.ts` and necessary OpenAPI registration
- Custom-costing route/replica tests, their route-operation fixture and affected inventory tests

Work:

1. Add optional immutable snapshot fields and appropriate Designer/history ordering indexes. Capture context atomically for new final decisions; retain all existing costs/selling evidence and audit semantics.
2. Implement personal history reads scoped to the authenticated active Designer and existing `design.custom_costing.read` permission. Super Admin retains `deny_personal`. Reject unsupported query fields rather than accepting arbitrary Designer IDs.
3. Project saved decision values only. Resolve legacy request preview only through proven stable assignment lineage, otherwise return missing context explicitly. History must remain readable for its actor after reassignment or original-line removal without granting current-workspace access.
4. Share the closed-round predicate between workspace capabilities and transactional mutation enforcement. A fresh rejected command changes no costs, estimate version, prices, receipts or audit records. Existing exact retries remain idempotent.
5. Derive active accepted work using the same source validation and closure rules. Keep pending blocked reasons and unfinished sibling items visible. Do not rewrite request statuses. Use bounded database batches and reused source lookups; do not load an unbounded decision history or filter after pagination. Produce accurate active totals and `hasMore`.
6. Register/document the GET endpoint and update strict runtime validation, route inventory and fixtures. Keep NodeNext `.js` imports and direct-Mongoose transaction patterns.
7. Add focused regressions covering two unequal projects and two Designer identities, all pricing modes, old records without snapshots, removed lines, reassignment, stable historical money, current-round rejection, exact retries, changed-source re-review and task-count pagination boundaries.

Completion: focused backend checks pass for the owned slice, with exact commands/results and remaining integration dependencies reported to the primary.

## T3. Web implementation

Frontend owner has exclusive write access to:

- New `frontend/src/features/designer/DesignerCostApprovalHistoryPage.tsx` and its focused tests
- `frontend/src/features/designer/DesignerCustomCostingPage.tsx` and tests
- `frontend/src/features/leads/customCostingApi.ts`, `customCosting.css` and costing test-support fixtures
- `frontend/src/features/designer/DesignerDashboard.test.tsx` only where the embedded task expectations need updating

Do not edit route/sidebar files or native files; the primary owns those.

Work:

1. Add actor-scoped history queries with action filter and pagination. Reset pagination on filter change. Hide stale private results after permission/identity loss and invalidate history alongside workspace/inbox reads after successful decisions.
2. Build the read-only history list with accessible expandable details, project/item context, decision date/reason and mode-correct stored money. Display explicit missing-context labels for legacy records. Include loading, empty, failure/retry and permission states.
3. Render completed live costing rows as text values, without edit inputs or Save/Approve/Request changes controls. Keep open rows editable from authoritative capability flags; keep exact retry recovery for genuinely unconfirmed commands.
4. Preserve Accept/Decline only for pending invitations. Show Open costing only where the backend reports remaining work. Update default queue wording to reflect active work; completed status-filter rows remain read-only.
5. Provide a history navigation link after a saved decision if helpful, without redirecting away from remaining sibling items. Do not erase useful in-progress edits on another row.
6. Reuse existing typography, square controls and accessible contrast. Keep history CSS scoped so the previously fixed header label remains readable.
7. Test saved prices including ₹1,000 base / ₹1,692.31 selling, legacy nulls, PMC/In-house labels, no mutation controls, filtered pagination, invalidation, mixed completion and permission/error states.

Completion: the page exports the agreed component for routing; focused rendered tests pass and ownership handoff lists all changed files.

## T4. Primary integration and native compatibility

Primary owns:

- `frontend/src/app/routeRegistry.ts`, `router.tsx` and routing tests
- `frontend/src/components/layout/SidebarIcon.tsx`, navigation tests and AppShell/accessibility integration tests if affected
- Required files in `mobile/src/features/custom-costing/`, mobile contract-operation inventory and its tests
- Shared contracts, this plan and final integration notes

Work:

1. Register `/designer/cost-approval-history` with Designer presentation and costing-read permission. Add the sidebar label **Cost approval history** alongside existing Designer entries and reuse an existing repository-native sidebar drawing.
2. Verify route guarding, direct navigation, active state and mobile drawer closing/focus. Keep other role navigation unchanged.
3. Verify that native clients consume false action flags and updated inbox results correctly. Make only necessary compatibility adjustments for read-only completed rows or operation inventory. Do not add native history navigation.
4. Integrate all query invalidation, workspace, header and embedded-dashboard behavior. Resolve contract mismatches in the primary-owned files before final review.

Completion: actual registered routes, sidebar and both costing consumers agree with the backend. No owner overwrites another's prior work.

## T5. Integrity review

After all writers finish, a read-only review checks the integrated diff against AC2–6:

- Historical money is sourced from stored decisions; legacy fields are not fabricated.
- Own-history access after reassignment does not expose another actor's decisions or current costs.
- Mutation enforcement, returned capabilities and active-task completion agree.
- Approved/currently closed rows cannot be modified by new commands; exact retries and transaction races remain safe.
- Pagination/counts do not hide unfinished work, and expired permissions clear stale private views.
- Client publication, approved artifacts, Standard pricing and unrelated dirty changes are preserved.

Original owners fix confirmed findings. The reviewer rechecks those fixes before the final verification milestone. Do not treat a passing unit test as a substitute for this review.

## T6. Final verification and handoff

Run final checks after integration and review fixes. Independently runnable checks may execute concurrently, but avoid overlapping replica-set suites if resource contention would invalidate results.

### Focused commands

From `backend/`:

```sh
npm test -- tests/estimate-custom-costing-routes.test.ts tests/estimate-custom-costing.replica-set.test.ts
npm test -- tests/route-operation-registry.test.ts tests/api-docs.test.ts tests/frontend-authorization-contract.test.ts
npm run typecheck
npm run build
```

Include any new focused history test files created by T2. Use actual replica-set tests for changed transactional paths; do not weaken transaction guarantees to accommodate a test environment.

From `frontend/`:

```sh
npm test -- src/features/designer/DesignerCostApprovalHistoryPage.test.tsx src/features/designer/DesignerCustomCostingPage.test.tsx src/features/designer/DesignerDashboard.test.tsx
npm test -- src/components/layout/navigation.test.tsx src/app/router.test.tsx src/components/layout/AppShell.test.tsx
npm test -- src/features/leads/CustomCostingPanel.test.tsx
npm run typecheck
npm run build
```

From `mobile/`:

```sh
npm test -- --runInBand src/features/custom-costing/CustomCosting.test.tsx src/features/custom-costing/customCostingModel.test.ts
npm run test:contracts
npm run typecheck
```

Native Android export is needed only if native product code changes; no device build is required for this web history feature. Preserve tracked generated artifacts if an export touches them.

### Rendered checks

- Use the real registered page/sidebar and existing CSS, with synthetic API fixtures where necessary. Do not start or restart the user's application backend.
- Check 390px, 768px and 1440px widths: empty history, populated Approved/Changes requested, legacy missing context, error, permission loss and long item/project names.
- Exercise keyboard/sidebar navigation, expansion and filter/paging focus, request acceptance, partial completion and final approval. Confirm completed controls disappear and history/task counts refresh.
- Check accessibility, contrast, horizontal overflow, console errors and unexpected network failures. Include the existing header label as a regression check.

### Acceptance trace and reporting

| Criteria | Required evidence |
| --- | --- |
| AC1 | Registered-route/navigation tests plus actual desktop/sidebar and mobile-drawer checks |
| AC2–3 | Three-mode stored-price and legacy/rename/removal/reassignment backend tests plus rendered money labels |
| AC4 | Replica-set rejected-write/replay assertions and absence of mutation controls on web/native completed rows |
| AC5 | Partial completion, stale/new round and page-boundary count regressions plus dashboard/header behavior |
| AC6 | Two-identity personal read tests, rejected-role cases and cached-data permission-loss tests |
| AC7 | Query invalidation, failure/empty/filter states, keyboard checks and responsive/accessibility evidence |
| AC8 | Integrated typechecks/builds, relevant contract checks and final diff/status review |

Finish with `git diff --check` and `git status --short`, comparing against the initial snapshot. Record exact results, artifacts under `/tmp/lisno-designer-cost-history/`, unrun checks and remaining limitations. Broaden tests only for new failures, shared-contract impact or unresolved concerns. There is no repository lint script; do not claim lint passed. Preserve and clearly distinguish pre-existing suite failures.

Final handoff must describe the behavior, principal files, validation, any missing legacy context, and the fact that no migration, backend restart or external deployment was performed. Do not report completion if any approved acceptance criterion remains unresolved.

## Final implementation and verification record

- **Behavior:** Designer sidebar history uses the personal history endpoint and stored decision prices. New decisions capture immutable context. Old decisions retain stored money with explicit missing metadata. Completed rounds have no costing actions on web/native; server enforcement rejects fresh writes, preserves exact retries and leaves unfinished siblings available. Default task counts/page boundaries exclude finished accepted assignments.
- **Integrity review:** No confirmed new defects. Personal access after reassignment remains restricted to the actor's own evidence. Current prices and historical amounts stay separate. Active inbox computation uses bounded batches but performs work proportional to accepted assignments; no production-scale benchmark was run.
- **Backend final command:** `npm test -- tests/estimate-custom-costing-routes.test.ts tests/estimate-custom-costing.replica-set.test.ts tests/route-operation-registry.test.ts tests/frontend-authorization-contract.test.ts tests/api-docs.test.ts` produced **175 passed, 1 known pre-existing failure**. The failure is the existing API-docs assertion that omits the supported `default` mode tier. The targeted route/registry/contract checks and all 19 replica tests passed. Backend typecheck and build passed on the integrated source.
- **Frontend final combined command:** the seven specified history/workspace/dashboard/assignment/navigation/router/AppShell files produced **340 passed, 5 failures**. One was a missed route-count expectation and was corrected from 54 to 55; the focused post-correction navigation/router run passed **25/25**. The other four failures match the recorded pre-change baseline: two signup-restore heading expectations, configured-room item selection and an ambiguous saved-estimate money assertion. The 49-test feature/consumer slice passed. Frontend typecheck and production build passed; the existing large-chunk warning remains.
- **Native:** final costing/model/contract checks passed **18/18**, typecheck passed and Android JavaScript export passed. The export's tracked generated log was restored byte-for-byte from its pre-export copy.
- **Browser:** 21 combinations across 390/768/1440px covered populated, filtered, empty, failed, denied, long-content and paginated history. Full-document axe checks found no violations or horizontal overflow. Keyboard expansion and mobile drawer focus worked. Synthetic acceptance → saved cost → approval → refreshed history removed action controls and updated the task count to zero. There were no page errors or unexpected API requests; six resource errors correspond to intentional 503/403 scenarios. Desktop/mobile screenshots were visually inspected.
- **Evidence:** `/tmp/lisno-designer-cost-history/` contains baseline provenance, writer handoffs, integrated logs, pre-existing-failure evidence and browser reports/screenshots. Browser artifacts were moved out of the repository. The isolated browser and preview on port 4186 were stopped.
- **Runtime:** a read-only check found the user's backend reachable on port 3000 but without the new history endpoint loaded. The user must perform their previously chosen manual restart; no application backend was started or restarted by this task.
- **Not performed:** full unrelated test suites, production-scale performance benchmarking, database migration/backfill, dependency changes, commit/push or deployment. No remaining feature defect was found by the scoped integrity and verification checks.

## Follow-up: approved rows with outdated action flags

The user reported an approved item still showing Save, Approve and Request changes. A fresh read-only runtime check confirmed that the running backend still lacked the new history endpoint. The web and native screens had relied only on the returned action flags, allowing an older response with `state: approved` and true flags to render those controls.

Within approved AC4, both screens now give `approved` and `changes_requested` states precedence over contradictory flags. They display saved costs as text, hide fresh costing actions and guard the save/decision handlers. The web introduction now explicitly identifies a fully approved workspace as read-only. Revised `stale`/`cost_draft` rows and unfinished siblings remain actionable; existing exact-command recovery is preserved. This is a restrictive UI compatibility guard; the existing backend still needs the user's manual restart for authoritative enforcement and the history endpoint.

Changed only the web Designer costing component/tests, native costing panel/tests and this record. No backend or shared-contract change. Narrow integrity review found no new defect.

Follow-up verification under `/tmp/lisno-cost-history-followup/`:

- Web costing/history regression tests: **22/22 passed**, including legacy flags returned immediately after approval and on initially loaded completed rows.
- Native costing/model regressions: **16/16 passed**, including legacy flags and actionable revised siblings.
- Frontend and native typechecks passed; frontend production build passed with the existing chunk-size warning.
- Real-route browser checks: **8/8** combinations of mobile/desktop and Approved, Changes requested, Stale and Partial completion passed. No action inputs/buttons on completed rows, no API mutations, unexpected requests, page errors, overflow or axe violations. The approved desktop screenshot was visually inspected.
- `git diff --check` passed. Temporary browser/preview were closed and their artifacts moved outside the repository. No backend restart, migration or deployment was performed; unchanged backend/full unrelated suites and native export were not repeated for this bounded rendering guard.

## Follow-up: history route unavailable in the running backend

The user opened the history screen and saw an access-denied message. Repository inspection confirmed the personal `GET /designer/custom-costing-history` route, service method, authorization registry entry, OpenAPI contract and frontend query are already implemented. The sidebar entry also proves the current authorization snapshot includes `design.custom_costing.read`. The running backend still exposes its older route inventory, so its 404 response was the actual cause.

The history page now treats only 401/403 as access denial. A 404 or server error renders the recoverable history-load error with Retry, so an old process is no longer mislabeled as a permission problem. A regression test covers the missing-route 404. The API still requires the user's previously chosen manual backend restart before real history data can load.

## Follow-up plan: legacy label recovery and repeated approvals

### Evidence and decision

- The affected history response contains three distinct immutable approval documents for the same estimate line at `01:05:34`, `01:05:35` and `01:05:45`. They are recorded actions, not three Custom items. Their persistence predates the completed-round compatibility guard.
- Legacy decision rows have stable `estimateId`, `lineId`, `roomId` and `mainLineId`, but no context snapshot, so the UI currently renders **Item name not recorded** and **Room not recorded**.
- Approval records and audit lineage remain immutable. No deletion, rewrite, merge, migration or backfill is allowed.
- Recover display labels only through an exact current estimate-line identity match. The API will mark label provenance as `recorded`, `recovered_current` or `unavailable`; consumers must not present a recovered current label as an immutable historical snapshot.
- Equivalent recorded approvals remain individually visible and count toward the event total. The API/UI will identify repetitions by comparing immutable decision evidence, without treating timestamp, document ID, command idempotency key or payload digest as business differences.

### T7. Shared contract and backend projection

Owner: primary for shared contracts; backend implementation owner in Mode A for the bounded backend slice.

1. Extend the history context/projection with explicit item/room label provenance. Preserve nullable legacy fields and integer-paise financial evidence.
2. For decisions missing recorded item or room labels, batch-load only the referenced estimates and find the exact line by stored `lineId`, with stored `roomId` agreement when present. Require the same stored `mainLineId` as an additional lineage check. Do not use Configuration names, fuzzy matching, array position or another line.
3. Recover the item label from that exact line's saved name and the room label from that exact line. Leave either field unavailable when the corresponding exact value is absent. Do not recover quantity, UOM, mode, tier, costs or selling amounts.
4. Add an allowlisted repeated-approval indicator derived from same Designer, estimate/line/room, assignment version, action, source fingerprint, normalized saved costs, saved selling evidence and note. Only a later equivalent event is marked repeated; the earliest equivalent event remains the original. Changes-requested events and materially different approvals remain distinct and unmarked.
5. Keep deterministic newest-first pagination and the total as the immutable event count. Repetition detection must work at page boundaries without an unbounded read; query the minimum adjacent/comparison evidence necessary or use a bounded aggregation strategy.
6. Add focused service/replica regressions for exact recovery, removed/renamed/ambiguous lines, wrong room/Main Line, cross-estimate isolation, three equivalent approvals, materially changed approvals and page-boundary repetition.

### T8. Web presentation

Owner: frontend implementation owner in Mode A for the history page, API types and focused tests.

1. Display the recovered item and room labels in the existing summary. Use accessible supporting text such as **Current item name** only when provenance is `recovered_current`; recorded snapshots keep the normal label.
2. Explain near the total that the count represents recorded decisions. Mark equivalent later events **Repeated approval** without hiding them or changing the total.
3. Preserve read-only expansion, filtering, paging, stored-money labels, error/retry and permission behavior. Add no business actions.
4. Test recorded, recovered and unavailable names; one item with three approval events; changed approval evidence; filter/pagination; long recovered labels; and accessible repeated-event text.

### T9. Integrity review and verification

After integration, verify:

- no historical record or financial value is mutated;
- no label is borrowed across estimates, lines, rooms or Main Lines;
- recovered metadata is explicitly distinguishable from recorded snapshot data;
- repeated-event classification does not collapse legitimate later approvals;
- counts, ordering and pagination remain consistent;
- actor-scoped authorization and response allowlisting remain unchanged.

Run:

```sh
cd backend && npm test -- tests/estimate-custom-costing-routes.test.ts tests/estimate-custom-costing.replica-set.test.ts
cd backend && npm run typecheck
cd frontend && npm test -- src/features/designer/DesignerCostApprovalHistoryPage.test.tsx
cd frontend && npm run typecheck
git diff --check
git status --short
```

Perform rendered checks at 390px and 1440px for recovered, unavailable and three-event states, including keyboard expansion, overflow and accessible-name checks. Do not restart the user's backend, run a migration, alter stored decisions, commit, push or deploy.

Completion requires evidence for amended AC9–10 and a final report that distinguishes immutable recorded history from current-label recovery.

### T7–T9 completion record

- Legacy rows now recover item and room labels only from one exact current estimate line matching estimate, line, Main Line and stored room identity. The response marks those values `recovered_current`; recorded snapshots remain `recorded`, and absent/ambiguous identity remains unavailable. No financial, quantity, UOM, mode or tier value is recovered.
- All approval events remain immutable and visible. Totals explicitly count recorded actions rather than unique items. A later consecutive equivalent approval is marked **Repeated approval**; materially different or intervening decisions are not.
- Integrity review found and resolved an A → B → A edge case where source-filtered lookup could skip B. The final implementation compares the immediate preceding final event and checks source fingerprint within equivalence.
- Backend route/replica verification passed **45/45** tests; frontend history verification passed **15/15** tests. Backend and frontend typechecks passed, and `git diff --check` passed.
- Regression coverage includes pagination boundaries, source reversion, changed selling evidence, wrong room, wrong Main Line, ambiguous duplicate lines, missing/cross-estimate identity, recovered/unavailable UI labels, three visible events and read-only accessibility assertions.
- Live-browser width checks were not rerun because the Playwright CLI could not start in this environment. The focused rendered component test includes axe and interaction checks; the original feature's 390/768/1440 browser evidence remains under `/tmp/lisno-designer-cost-history/browser/` but predates this label presentation amendment.
- No backend restart, migration, stored-history rewrite, dependency change, commit, push or deployment was performed.

## Follow-up plan: table and item side panel

### Evidence and UX direction

- The grouped endpoint already supplies one item per row with `latestDecision` and complete newest-first revisions; no backend or data-contract change is required.
- Replace the inline disclosure list with a dense semantic table and reuse the existing accessible contextual `Drawer`. Keep the established square, low-shadow Lisno workspace styling and existing surface/text/border tokens.
- Table columns: Item, Project / room, Latest status, Latest activity and Latest approved amount. The amount is taken from the newest approved revision, not necessarily `latestDecision`; show **Not approved** when none exists.
- A row-level named button opens the panel. The panel promotes the newest approved revision into **Latest approved cost** and lists every other final decision exactly once under **Revision history**. A newer Changes requested event remains first in the remaining revision list.

### T14. Table and side-panel implementation

Owner in Mode A: frontend implementer, limited to the Designer history page, its focused tests and scoped history CSS.

1. Render the grouped items in a semantic table with column headers and one row per stable item. Use an explicit row button with an accessible name such as **View cost history for {item}**; do not make a non-interactive `<tr>` impersonate a button.
2. Track the selected item and trigger reference. Open the repository `Drawer` on row-button activation using contextual, right-side presentation. Supply the item name as title and project/room as description; close/backdrop/Escape must restore focus to the originating button.
3. Compute the newest approved revision from the already ordered revisions. Present it first with its own context, saved base costs and mode-correct stored selling evidence. Never borrow metadata from another revision. Render an explicit empty state if no approved revision exists.
4. Render all remaining revisions newest first as a compact list. Each summary shows status/date, note and repeated marker. A native disclosure may reveal revision-specific saved costs and amounts. Exclude only the exact revision promoted to Latest approved cost.
5. Preserve group filtering, paging, actor-scoped caching, permission-loss clearing, recovered item/room labels, loading/error/empty states and read-only behavior.
6. Add scoped table/panel styling with responsive overflow or stacked behavior at the failure breakpoint. Reuse theme variables, no new dependency, icon family or competing design system. Ensure 44px controls, visible focus, long-label wrapping and scrollable panel body.

### T15. Focused tests and visual verification

Cover:

- one table row for three revisions;
- correct headers and unique-item count;
- pointer and Enter/Space row-button activation;
- latest approved selection when latest overall is Changes requested;
- no-approved empty state;
- promoted approval excluded from remaining revisions;
- per-revision context isolation and stored money;
- recovered/unavailable labels;
- filter/pagination/error/permission behavior;
- Drawer accessible name, close/Escape/backdrop behavior and focus restoration;
- no mutation controls;
- long item/project names and responsive overflow/accessibility.

Run at minimum:

```sh
cd frontend && npm test -- src/features/designer/DesignerCostApprovalHistoryPage.test.tsx src/components/ui/Drawer.test.tsx
cd frontend && npm run typecheck
cd frontend && npm run build
git diff --check
git status --short
```

After implementation, run an integrity review focused on latest-approved financial lineage, revision completeness and focus behavior, then an independent verification pass. Use real-browser checks at mobile and desktop widths when the browser controller is available; otherwise record the limitation and retain rendered axe/interaction coverage. No backend restart, migration, history rewrite, dependency change, commit, push or deployment is authorized.

### T14–T15 completion record

- Cost approval history now renders a semantic five-column table with one row per grouped Custom item. An explicitly named row button opens the existing contextual right-side Drawer; the table retains unique-item filters, counts and pagination.
- The Drawer promotes the newest approved revision into Latest approved cost even when the newest overall activity is Changes requested. The exact promoted revision is excluded once from the compact remaining Revision history. Items with no approval show **No approved cost recorded**.
- Revision details remain read-only and use only their own recorded context and stored financial evidence. Recovered item/room presentation remains limited to group display metadata.
- Drawer title/description, focus trap, close/Escape/backdrop behavior and originating-row focus restoration use the shared Drawer contract. The table uses a labelled horizontal scroll region; mobile uses a full-width panel and 44px controls.
- Integrity review found and resolved a stale financial-panel issue: selection now stores the stable item ID and derives current panel content from the latest query data. A successful refresh updates an open Drawer in place; removal or permission loss closes it safely.
- Final verification passed **39/39 focused tests**, frontend typecheck, frontend production build and `git diff --check`. The build retained the existing chunk-size warnings.
- Real-browser mobile/desktop visual inspection and the full unrelated frontend suite were not run. Focused axe, keyboard, pointer, Drawer close/focus and responsive-structure coverage passed. The ignored `frontend/dist/` output was refreshed by the production build.
- No backend/API/shared change, backend restart, migration, history rewrite, dependency change, commit, push or deployment was performed.

## Follow-up plan: one item row with revision history

### Evidence and contract

- The current endpoint returns raw final decision events. The visible example therefore renders three rows for one stable estimate line.
- Storage remains append-only. The change is a read projection only: group the signed-in Designer's decisions by `estimateId + lineId + roomId + mainLineId`, with Designer identity already enforced by the personal endpoint.
- Each response item becomes a group containing stable identity, recovered/recorded display context, `latestDecision`, latest saved costs/selling evidence and a newest-first `revisions` array containing every immutable final decision for that item.
- Group ordering uses the latest decision timestamp plus stable decision ID. Pagination and totals apply after grouping. The optional filter applies to the group's latest action; expanded groups still contain all revisions.
- Grouping never uses labels, Configuration names, source fingerprint or array position. Same label with a different stable line/room identity remains a separate item.

### T10. Shared grouped-history contract

Owner: primary.

1. Replace the flat history-page item contract with an item-group contract and an allowlisted revision contract. Reuse the existing stored-cost, selling-evidence, provenance and repeated-approval fields without duplicating financial formulas.
2. Keep query compatibility for `action`, but define it as latest-action filtering. Keep limit/offset bounds and actor-scoped frontend query keys.
3. Update OpenAPI/schema inventory only where the existing history response is explicitly described.

Completion: backend and frontend compile against one group-first contract; no raw command metadata or another Designer's history is exposed.

### T11. Backend grouped read

Owner in Mode A: backend implementer, limited to the history projection and focused backend tests.

1. Build a bounded group-first read for the authenticated Designer. Derive each group's latest final decision, apply latest-action filtering, sort groups, then paginate groups.
2. Return all revisions for only the selected page's groups, newest first. Reuse exact legacy-label recovery and immediate-predecessor repeated-approval classification. Avoid N+1 reads where a batch query/aggregation is available.
3. Ensure revisions spanning assignments remain in one stable item group. Keep different room/line identities separate even with equal labels.
4. Preserve immutable stored paise, notes, actor and timestamp for every revision. No database write, backfill or migration.
5. Add replica regressions for three decisions → one group/three revisions; two stable identities with the same label; latest-action filters; group pagination boundaries; revisions across assignments; actor isolation; legacy recovered labels; and deterministic same-time ordering.

Completion: group totals/order/filter/page boundaries and revision completeness pass focused route/replica tests.

### T12. Expandable item and revision UI

Owner in Mode A: frontend implementer, limited to the Designer history page, focused tests and scoped history styles if required.

1. Render one collapsed row per returned item group with item/project/room, latest status/date and latest recorded amount.
2. Opening the row renders a clearly labelled **Revision history**. Each revision shows decision status/date, repeated marker when applicable, note, base costs and mode-correct stored amounts. No actions appear.
3. Rename filter options to **All items / Latest approved / Latest changes requested** and show a unique-item count. Remove wording that totals recorded actions.
4. Preserve recovered-label disclosure, unavailable fallbacks, loading/error/permission handling, actor cache isolation, keyboard-native expansion and responsive behavior.
5. Add rendered tests for one row/three revisions, collapsed latest summary, filter semantics, two same-name stable items, money per revision, keyboard expansion, mobile width and accessibility.

Completion: the screenshot scenario presents one item instance and exposes all three decisions only after expansion.

### T13. Integrity review and final verification

Review group identity, privacy, financial lineage, group-first pagination, filter semantics, revision ordering, API compatibility and query invalidation. Resolve confirmed findings before final verification.

Run at minimum:

```sh
cd backend && npm test -- tests/estimate-custom-costing-routes.test.ts tests/estimate-custom-costing.replica-set.test.ts
cd backend && npm run typecheck
cd frontend && npm test -- src/features/designer/DesignerCostApprovalHistoryPage.test.tsx
cd frontend && npm run typecheck
git diff --check
git status --short
```

Perform rendered interaction/accessibility checks for one-item/three-revision and multiple-item states at mobile and desktop widths when browser tooling is available. Record any unavailable visual check explicitly. Do not restart the user's backend, mutate stored history, migrate, commit, push or deploy.

### T10–T13 completion record

- The personal history endpoint now groups by stable estimate, line, room and Main Line identity. Three decisions for one item return one item group with three newest-first immutable revisions; revisions across assignments remain in that group.
- Latest-action filtering, deterministic ordering, totals, offsets and `hasMore` operate on item groups. Same-name lines/rooms with different stable identities remain separate. Equal-time groups and revisions use stable decision-ID ordering.
- The web page shows one expandable item row with latest status/date/amount. Expansion shows the complete read-only Revision history, including repeated markers, notes, stored costs and mode-correct stored amounts. The filter is All items / Latest approved / Latest changes requested.
- Integrity review found and resolved a high-severity lineage issue: legacy revisions with no context no longer borrow a newer revision's quantity, UOM, pricing mode, tier or components. Missing historical context stays unavailable with generic stored-amount labels.
- Final verification passed **47/47 backend focused tests** and **14/14 frontend focused tests**. Backend and frontend typechecks and `git diff --check` passed. Focused frontend coverage includes axe and keyboard disclosure.
- Full unrelated suites, production builds and live-browser width checks were not rerun. A pathological item with exceptionally many revisions can produce a large response because the approved UX requires all revisions for each selected group; nested revision pagination remains a future contract change if needed.
- No backend restart, migration, stored-history rewrite, dependency change, commit, push or deployment was performed.
