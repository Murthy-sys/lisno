# Procurement shared tabs with Main Line-specific content

Date: 2026-12-09
Status: approved by the user; implementation authorized through the approved task plan and Mode A. No live database/index changes authorized.

## Goal and confirmed decision

Keep the shared Procurement tabs/disclosures, but identify the selected Main Line item clearly and show only that item's operational records. An inspection for another item must not appear as the selected item's schedule or history.

The user explicitly confirmed: **each Main Line item has its own inspection interval, owner, next date and visit history**. This extends the existing project-level schedule model; a label-only or browser-only filter cannot implement it correctly.

## Current behaviour and evidence

- `frontend/src/features/procurement/ProcurementProjectPage.tsx` supplies only project identity to `LifecycleWorkspace` and `ProjectVendorInduction`. The basket workspace is a child; its selection is not a lifecycle scope.
- `ProcurementBasketWorkspace.tsx` stores a basket URL selection, not a selected Main Line/source item.
- `lifecycle/LifecycleWorkspace.tsx` renders shared inspection/work panels using project-only props. `LifecycleShared.tsx` defines project/actor/audience query identity without a Main Line scope.
- `backend/src/services/procurement-inspections.service.ts` reads visits and counts using `{ projectId }`, reads a single project inspection plan and project schedule, and exposes the resulting history to the panel.
- `ProcurementInspectionSchedule.ts` and `procurement-inspection-schedule.service.ts` use the project ID as the schedule record identity. This is why the same interval, owner and next date appear while viewing a different item.
- Lifecycle items already carry stable `sourceLineItemKey`, `mainLineId`, room, order, revision and line IDs. Inspection visits carry item IDs and immutable item snapshots; work updates carry item identity. Names are presentation, not joins.
- Schedule start is called by individual/basket/request Work Order issue paths. PM inspection task and evidence authorization services also assume the single project schedule. These consumers must be updated together.

## Scope and user experience

1. Add one explicit selected Main Line item context shared across the Procurement workspace's item-level panels. Identify an occurrence by project plus approved source identity and source line key; do not merge same-named lines or the same catalog Main Line in different rooms.
2. Show the item name and room in a persistent context control and the applicable tab/disclosure heading, for example “Inspection schedule and visits · False Ceiling Painting in Royal Emulsion · Living room”. Keep concise shared tab names accessible and show context beside/below them where long names need wrapping.
3. When a selected basket has one eligible item, select it automatically. When it has multiple items, require an explicit item selection before showing editable item content. Switching basket clears an incompatible item selection. No silent first-item selection or project-data fallback.
4. Preserve selected item across the relevant shared tabs and supported deep links. Validate URL selections against the current authorised project/source. A stale or removed selection yields a clear unavailable/reselect state.
5. Scope inspection schedule, schedule changes, next task, latest completed visit, visit history, material verification and item-linked inspection actions to the selected item. If there are no records, show an empty state for that named item, not another item's records.
6. Scope work updates and related checks/findings/history by the same item context. Vendor induction displays only vendors/orders demonstrably linked to that item, with shared order-level induction clearly identified; do not duplicate vendor induction records per item.
7. Other shared tabs must declare their true scope. Item-linked quality/delivery/handover records are filtered to the selected item. Order-level records retain their order identity. Payments spanning multiple items and final project sign-off remain explicitly labelled project/order-level views, separated from item-only content. Do not invent item-wise payment allocation or convert final project sign-off into item sign-off.
8. Loading, errors and empty states include the selected context. On selection changes, clear old visible data and reset pagination; cache/query keys include full scope. In-flight reads, open forms and mutation results from the previous item cannot render or save under the new item. Unsaved edits require a discard/keep-editing choice before switching context.

## Inspection behaviour and persistence

- New schedules are independent per approved source-line occurrence, with stable schedule ID, version, selected scope, interval, eligible owner, start state, next task and audited change history.
- Preserve the existing owner-eligibility policy: selecting a Main Line does not grant new PM roles or assignment authority. Each item's schedule stores its owner independently within current eligibility rules.
- Configure only an item belonging to the authorised project and approved source. Validate scope on the backend for reads, writes, task completion, corrections and evidence access. Never trust UI filtering or accept a schedule/task ID from another item.
- Use version/CAS checks and idempotency scoped to the exact item schedule. Changing one schedule cannot overwrite a sibling schedule. Retain reasoned/audited changes, original due dates, existing timezone semantics and immutable completed visits/corrections.
- Starting an issued order starts only the applicable schedules for its actual source lines. Issuing unrelated work must not start all project schedules. Completing one task advances only that task's item schedule.
- PM task lists and related native/API consumers carry the Main Line/room context and stable schedule/task identity. Evidence authorization and completion resolve the exact assigned schedule. Old clients must never silently mutate an arbitrary new item schedule.
- Where one historical visit covered several items, show only the selected item's portion of the visit and linked findings/evidence that legitimately belong to it. Shared visit identity remains intact; no duplicated immutable records or inflated project completion counts.
- Keep the existing project-wide two/three-visit inspection plan and its final project-signoff rule intact. Present it only in explicit project-level context. This change introduces per-item recurring schedules, not a multiplied project-closeout requirement.
- Approved source changes require explicit reconciliation when stable lineage cannot establish the same occurrence. Do not carry a schedule to another source version by item name.

## Data/API and compatibility impacts

Expected areas:

- Frontend project/basket context, lifecycle workspace/shared hooks and inspection/work/material-verification/handover panels; induction projection; affected API types, URL handling and query invalidation.
- Backend inspection contracts and validation; schedule/visit models and indexes; inspection reads/commands; PM task/evidence services; lifecycle source projections and related item filters.
- Order-issue call sites in `project-purchase-order.service.ts`, `project-purchase-order-basket-issue.service.ts` and `project-purchase-order-request.service.ts` need only the scope plumbing required to start the correct schedules. No order pricing or issuance expansion.
- Canonical route-operation registry/OpenAPI must remain aligned if routes or operations change. Existing project-level readers remain distinguishable from new scoped readers. Paginated filtering/counting happens server-side before pagination.
- Audit native/shared consumers and any generated tasks/deep links before rollout. Use additive DTOs where feasible; unsupported unscoped writes against item schedules return a clear validation/upgrade error rather than picking a schedule.

The separate task plan will specify exact ownership and file changes after approval and complete call-graph validation.

## Existing records, migration and rollback

Existing project-only schedules have no authoritative Main Line attribution. Retain them as explicitly labelled legacy project schedules/history. Do not copy them into every item, infer ownership from the currently open page, or rewrite visits. New item schedules start separately; existing project-level records remain accessible in a project history context.

Prepare additive persistence/index changes with deterministic item identity and uniqueness. Audit current data for missing/conflicting lineage. Any migration requires dry-run evidence, conflict reporting, idempotency and backup/rollback preparation. No migration/index creation/backfill or live data write is authorised at this specification stage.

A rollback must keep item-aware readers/task identity support for newly created records. If an older backend cannot honour those identities, pause new item scheduling/completion while retaining history; do not reinterpret item rows as the old project singleton. Deployment and live migrations require separate action/target authorisation.

## Non-goals and constraints

No Finance calculation/allocation changes, estimate changes, component orders, new PM assignment rules, final project-signoff semantics, real notifications or data cleanup. Existing permissions, source freshness, audit identity, immutable history and mail side-effect boundaries remain enforced.

Preserve all current dirty/untracked work, including the earlier bidding/automatic-mode and execution-cost-panel removal. Capture fresh baseline and per-target diffs before implementation ownership is assigned. No application edits, configuration changes, dependencies or database/index writes during specification preparation.

## Acceptance criteria and verification

A1. Shared panels visibly identify the selected Main Line occurrence and room; switching item/basket never displays another item's operational data as its own.
A2. Two different items can have different intervals, owners where eligible, next dates and histories. Changing/completing one leaves the other unchanged.
A3. Scoped backend endpoints reject wrong-project/wrong-item/task/evidence combinations, stale versions and replay conflicts. Filtering and counts are correct across paginated histories.
A4. Same-named items and the same catalog line in different rooms remain distinct. Approved-source revisions cannot silently adopt old schedules.
A5. No-record, loading, failed refresh, stale URL, rapid switching and dirty-form transitions are explicit and safe. Accessible keyboard/mobile context selection works.
A6. Old project schedules/history remain labelled and immutable; existing project inspection-plan, payment, order approval and project-signoff calculations remain unchanged.
A7. All order-issue paths, PM task completion and evidence access use correct schedule scope. Item completion cannot mark sibling/project inspections complete accidentally.
A8. Relevant native clients and API contracts remain compatible or fail explicitly without wrong-item writes; prior unrelated work is preserved.

Verification must include asymmetric two-item/two-project replica-set fixtures, repeated Main Lines in different rooms, concurrent schedule creation/configuration/completion, idempotent retries, mixed-item historical visits, source revision changes, legacy records, cross-item evidence access and rendered tab/context switching. Include focused tests, relevant builds/typechecks, route/OpenAPI checks, scoped pagination totals and proportionate regression checks for issuance and project closeout.

## Decisions

Resolved by user: independent schedule per Main Line item. No further business choice is required to prepare the implementation plan under the preservation and project-level exceptions above. If a new conflict is discovered in plan-stage validation, surface it before implementation rather than inventing an attribution or workflow rule.
