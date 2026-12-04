# Procurement dashboard and project lifecycle task plan

Implements the [approved specification](../specs/2026-12-04-procurement-dashboard-lifecycle-design.md). Acceptance references below correspond to the five numbered criteria in that document.

## 1. Establish the shared contracts and capture the baseline

**Owner: primary thread.** Capture `git status --short` and per-target diffs, including relevant pre-existing untracked files. Trace the currently authorized project union, canonical estimation/design/payment stage reads, persisted Procurement events, and every path that commits new work orders. Verify the exact legacy automatic issuance and retry branches. Capture the Procurement Home and project lifecycle baselines with synthetic data.

Settle and own the integration edits in the backend route-operation registry, OpenAPI, app/server composition, frontend authority contracts, router and route registry, and common query invalidation. Publish the field and command contracts before assigning writers. Use the contracts below to keep all slices bounded.

| Boundary | Required contract |
| --- | --- |
| Dashboard read | Proposed `GET /procurement/dashboard`, with server time, timezone, four chronological date buckets, four ordered pipeline stages, source-health information and project rows. Scope rows and all bucket membership with the same backend project access decision. DTOs carry stable project IDs and navigation availability, plus exact totals from the authorized source. |
| Issue readiness | A stable missing/current/stale induction result for the specific vendor; current proof includes vendor, submission and review IDs. Expose safe state and a staff navigation target; persist the proof for newly issued work. Retain existing response shapes where possible and use an actionable blocker when issue is denied. |
| Inspection schedule | Add to the existing inspection surface a project-scoped schedule read and versioned configure/change command, with interval, assigned owner ID, timezone, current due date and original due date, next task ID and status, and latest visit reference. Extend the visit command with an optional task ID that can accompany the existing slot ID. Legacy callers may continue to record ordinary visits with their existing command. |
| Section navigation | Procurement selects `vendors`, `payments` or `handover` as its active tab. Normalize old `progress` and `signoff` URLs to the corresponding new tab and section, preserving `entity` and unrelated parameters on inbound links. Keep Admin oversight routing and existing backend blocker keys compatible. |

Confirm the contract recognizes dates with half-open server-side boundaries, retains the original required-visit policy, and gives every new mutation an explicit authorized operation. If evidence requires material contract changes, reconcile them against the spec before continuing.

## 2. Build the authorized dashboard read model

**Owner: dashboard backend.** Own the dashboard projection, its route module or assigned handler, and dashboard-specific backend tests. The primary thread wires shared registries and composition. Depends on task 1. Covers acceptance 1–2.

1. Resolve assigned and Procurement-ready scope using existing access rules, deduplicated by ID. Batch source reads for current stages and durable award-submitted, work-order-issued and physical-inspection events. Derive classification from current workflow authorities. Keep missing, conflicting, zero and permission-denied states distinct.
2. Build four seven-day Asia/Kolkata buckets using the server clock. Deduplicate qualifying events by project and bucket. Join rollups, visual drill-down and latest activity by ID and apply stable sort. Calculate totals over the full authorized scope, independent of any row transport limit.
3. Cover synthetic users with asymmetric assignments, duplicate event paths, dates at week and 28-day boundaries, projects in multiple weeks, varying workflow versions, revised approvals, pending or verified initial payment, and unavailable source evidence. Verify operation enforcement and minimal response fields.

## 3. Build the Dashboard and Projects navigation surfaces

**Owner: dashboard frontend.** Own the new Procurement Dashboard component, its stylesheet, table, charts, dashboard client query and feature tests. The primary thread owns `/home`, nav integration and mutation invalidation. Depends on task 1 and may develop against fixtures while task 2 runs. Covers acceptance 1–2.

1. Render the Vendor-style semantic table with sticky header for more than ten projects, bounded scrolling and visible project links. Keep the existing `/procurement` gallery. Verify a border and typography treatment consistent with Procurement tables.
2. Use the existing lazy spatial chart runtime for four weekly 3D columns and an interactive pipeline chart. Keep labels and accessible count details in semantic DOM and provide a static data view on render failure. Use stable URL or local interaction state as appropriate, with date or stage details openable by keyboard and touch.
3. Cover loading, empty, stale, denied and retry states, actor switches, long names, 10 versus 11 rows, zero counts and unavailable stages. Verify the existing Super Admin vendor dashboard remains available.

## 4. Enforce induction at vendor work-order release

**Owner: issue and induction backend.** Own the induction proof reader, its transaction fence, affected issuance and award services, issued-work proof persistence and focused tests. Assign no other writer to the issuance services. Depends on task 1. Covers acceptance 4.

1. Reuse current vendor-facing induction submission and staff approval lineage. Require the selected vendor, matching current version/type and valid review. Return safe readiness state before release and enforce it transactionally at the work-producing path. Coordinate issue with changes that invalidate proof and recheck after write-conflict retry.
2. Cover `project-purchase-order-basket-issue.service.ts`, `project-purchase-order.service.ts`, and `project-purchase-order-request.service.ts`, including the basket automatic path and multi-vendor prepared requests. Gate before new issued work, downstream vendor access and issue-mail effects. Preserve existing approval, replay and conflict handling. Persist evidence IDs with newly issued work and keep old issued records readable.
3. Update representative authorized fixtures with real current induction lineage. Verify missing, pending, stale, reopened and cross-vendor proof, approved award while blocked, valid release after induction, competing invalidation, retry, existing issued history, and zero side effects from blocked automatic and manual paths.

## 5. Implement recurring inspection scheduling and visit linkage

**Owner: inspection backend.** Own recurring schedule persistence, inspection contracts, service, its route handlers and inspection backend tests. The primary thread coordinates the issue-to-start integration with task 4 and owns common operation registration. Depends on task 1. Covers acceptance 5.

1. Use an additive schedule record with stable task IDs, version, original and current due dates, timezone and an eligible assigned owner. Enforce project scope and owner eligibility server-side. Plan the first due date from the first effective issue timestamp after setup or the configuration time for already active work. Start the task through an in-session helper on first issue, idempotently across all issue paths. Existing immutable issued evidence supplies adoption timing.
2. Extend the existing visit transaction to complete a matched open task and create exactly one successor from the actual visit local date. Use existing concurrency and replay conventions. Preserve capture of actual inspector, existing visit correction semantics and any compatible required slot in the same visit. Keep the original required-slot and final sign-off readiness rules.
3. Verify both intervals, scheduling across midnight, pre-issue setup, adoption, eligible and revoked owner, late visit, reassignment and reasons, original deadlines, stale versions, concurrent completion, replay, corrected visits and completed projects. Verify duplicate issues cannot start two tasks and visit failures roll back both task and visit changes.

## 6. Reorganize project panels and connect the release and inspection controls

**Owner: project lifecycle frontend.** Own the Procurement project page and affected lifecycle UI, API adapter, project-local styles, and tests. The primary thread owns notification destination and shared cache integration. Depends on task 1 for rendering and tasks 4–5 for integration. Covers acceptance 3–5.

1. Use Designer-style disclosure controls for Bidding & awards, Vendor induction, Inspection schedule and visits, Work updates, the current Payments sections, Quality, Delivery & handover, and Project sign-off. Keep one set of rendered controls and a predictable focus order. Preserve active and visited section behavior, permission/stale gating, same-project identity and browser navigation.
2. Place the current induction status and next authorized action beside the selected vendor and work-order release. Render server blockers after stale/conflict responses and allow release to be retried when the current state permits it. Preserve bidding and approval actions throughout.
3. Add interval and owner selectors, next due state, visit entry and history. Reuse existing physical visit form, evidence controls, and required-slot logic. Restore contextual focus after saves or presentation of errors. Show reassignment, setup, pending-first-issue and completed-project states.
4. Test three Procurement tabs, keyboard and touch disclosure, legacy progress/sign-off URLs, issue blockers, schedule update after visit and retained payment/closeout actions. Check the shared Admin audience and its established links separately.

## 7. Integrate, review and verify

Tasks 2, 3, 4 and 5 can progress in parallel after contract agreement with separate ownership. Task 6 can run independently against those contracts while the backend slices proceed. The primary thread owns cross-slice wiring, including the inspection start hook at issuance and route, authorization and cache integration. Use no more than the available agent slots. In parallel mode, finish writers before the integrity review and run final verification after review fixes. In inline mode, run the same review and verification in sequence.

| Coverage | Verification |
| --- | --- |
| Dashboard data and navigation, acceptance 1–2 | Focused backend projection and route tests, frontend dashboard and `router.test.tsx`, existing `ProcurementWorkspace.test.tsx`, actor-change fixtures and a rendered 0/10/11-row matrix. Compare chart and table drill-down values by ID. |
| Lifecycle presentation, acceptance 3 | `LifecycleWorkspace.test.tsx`, `ProgressPanel.test.tsx`, `paymentPanels.test.tsx`, and affected project gallery and Admin oversight tests. Render desktop, tablet and 375 px mobile; exercise touch-equivalent controls, keyboard order, focus restoration, legacy links and a chart fallback. |
| Induction and issuance, acceptance 4 | `vendor-induction.replica-set.test.ts`, `project-purchase-order-basket-issue.replica-set.test.ts`, `project-purchase-order.replica-set.test.ts`, `project-purchase-order-request.replica-set.test.ts`, and relevant approval/automatic issue tests. Assert evidence lineage and persisted order, assignment and mail-intent counts. |
| Inspection lifecycle, acceptance 5 | `procurement-inspections.test.ts`, `procurement-inspections.replica-set.test.ts`, `procurement-lifecycle-access.replica-set.test.ts`, applicable sign-off, scheduler and notification tests, and rendered configured, pending, overdue, completed and reassignment states. |
| Integrated contracts and hygiene | Run backend and frontend `npm run typecheck`, `npm test`, and `npm run build`, including operation-registry and OpenAPI tests. Review `git diff --check`, new-file whitespace, and `git status --short` against the captured baseline. |

Use local synthetic projects and a replica-set test harness for transactional checks. Build and browser artifacts are temporary. Deployment, migration or backfill execution, live release, customer communication, commits and pushes are outside this plan.
