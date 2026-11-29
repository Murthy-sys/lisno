# Designer Cost approval history

Date: 2026-11-29
Status: Table-and-side-panel amendment approved, implemented and verified in Mode A. Verification results are recorded in the [task plan](../plans/2026-11-29-designer-cost-approval-history.md).

## Goal

After a Designer acts on a Custom item's costing, they can find the recorded item prices and decision in **Cost approval history** in the Designer side navigation. Completed decisions are read-only. Pending assignment requests and unfinished costing remain available in the existing task workspace.

This extends the previously approved Custom Main Line costing feature. It does not change how Designer base costs, low-quantity adjustments, margins or GST are calculated.

## Current behavior and evidence

- `frontend/src/app/routeRegistry.ts:68` registers the costing queue and item workspace without side-navigation entries. `components/layout/navigation.ts` derives sidebar entries and permission visibility from that registry.
- `frontend/src/features/designer/DesignerCustomCostingPage.tsx` displays pending/accepted requests, editable costing rows and an expandable per-line decision list. That list shows actor, date and note, but no historical prices.
- `backend/src/models/EstimateCustomCostDecision.ts` already stores append-only decisions with stable estimate/line/room/Main Line IDs, Designer identity, source fingerprint, base-cost inputs, calculated selling evidence and timestamp. It also stores draft-save receipts, which must not be presented as approvals.
- Those records do not snapshot project/item/room labels, quantity, UOM, pricing mode or tier. Current Configuration and estimate values cannot reliably reconstruct those historical fields after edits or removal.
- `backend/src/services/estimate-custom-costing.service.ts`, `workspace`, exposes decision summaries without saved prices. Its `canAct` calculation does not exclude approved lines, so a valid approved line can still offer Save, Approve and Request changes.
- `lineMutation` checks assignment, source and versions, but currently allows a fresh command against a completed decision. Its existing idempotency check must continue to permit an exact retry of a successful command.
- The inbox currently counts accepted assignments even after all Custom items are approved. Request acceptance is separate from item-cost approval.

The worktree contains extensive prior uncommitted changes. This specification is the only new repository file in this stage. Capture target diffs and untracked-file contents before any later implementation writer starts; preserve the earlier features.

## Scope and interpretation

1. Add a Designer-only **Cost approval history** navigation entry and responsive web route, proposed `/designer/cost-approval-history`.
2. Show the signed-in Designer's own Custom items, one list row per stable estimate-line identity, ordered by the newest recorded decision. Opening an item shows all of its Approved and Changes requested revisions newest first. Exclude draft saves and invitation acceptance.
3. Approved costs are finished work. Accepted invitations with items still awaiting costing remain actionable. Declined/cancelled invitations remain read-only in the existing request filters; no new invitation-history screen is needed.
4. A completed decision for the current costing round offers no editable inputs or business-action controls. The restriction applies to direct workspace visits as well as history.
5. A changed source requiring a fresh review can create a new costing round through the existing workflow. Earlier history never becomes editable.

Assumption: “already acted requests” means completed item decisions or closed invitations. Merely accepting an invitation must still allow the Designer to enter and approve the requested costs.

Non-goals: redesigning assignment matching; changing pricing formulas; adding re-open, delete, export or bulk actions; changing Client publication gates; adding a native-mobile history navigation screen; starting/restarting the application backend; deployments or data backfills.

## User experience

- Place the new entry alongside the existing Designer workspace/design navigation, with the same permission filtering, active state and mobile drawer behavior. Reuse existing sidebar styling and icon treatment without adding an icon dependency.
- Use a compact semantic table with one selectable row per Custom item. Columns are **Item**, **Project / room**, **Latest status**, **Latest activity**, and **Latest approved amount**. Do not render expanded details inside the table.
- Selecting a row by pointer or keyboard opens the repository's existing contextual `Drawer` as a right-side panel. The panel title is the item name; its description identifies project and room. Closing by the close control, Escape or backdrop restores focus to the row that opened it.
- The side panel shows a simple **Latest approved cost** section first. It uses the newest `approved` revision, even when a newer `changes_requested` revision exists. Show its approved date, Designer, recorded base costs and mode-correct pre-GST selling evidence. If the item has no approved revision, state **No approved cost recorded** without inventing money.
- Below the latest-approved section, show **Revision history** as a compact newest-first list of all remaining final decisions. Exclude the revision already presented as Latest approved cost to avoid duplicating it. Each revision row shows status, timestamp, repeated marker when applicable and note; its saved cost/money details may use a small native disclosure inside the panel. Keep the panel read-only and visually restrained.
- Default to all items. Replace the decision-event filter with **All items / Latest approved / Latest changes requested**. Filtering applies to each item's latest final decision; once an item is open, show all its revisions regardless of the filter. Server pagination counts and pages unique item groups, never raw decision events.
- For Sub-Vendor records, show the saved base cost, quantity/UOM where recorded, Client unit selling rate before GST and Client line amount before GST. The screenshot example remains base cost ₹1,000 and selling amount ₹1,692.31 when those are the stored values.
- For In-house records, show saved component labour/material costs and the recorded aggregate selling evidence. Do not invent a single unit rate where the stored contract intentionally has none.
- For PMC records, preserve the existing distinction between vendor payable and Lisno's PMC charge. Do not label the vendor payable alone as the complete Client selling total.
- Changes-requested records show their saved inputs if available and the reason; absent approved amounts display “Not approved”. For legacy decisions without an item/room snapshot, recover labels only from the exact current estimate line identified by the stored estimate, line and room IDs. Treat recovered labels as current display metadata, not immutable historical evidence. If that exact line no longer exists, display “Not recorded”; never fall back by name, Main Line alone or position.
- The primary count is a unique Custom-item count. Multiple approvals or change requests for one stable item identity produce one list row. Preserve every immutable event inside that row's Revision history. Equivalent consecutive approvals may be labelled **Repeated approval** within revisions, but never create another primary item row and are never deleted from history.
- History contains no Accept, Decline, Save, Approve, Request changes, reassign or edit-workspace buttons. Approved/currently closed rows in the live workspace render plain values and their decision status, with a history link if useful.
- Pending requests retain Accept/Decline. Accepted requests retain Open costing only while their current assignment has unfinished work. A partially completed estimate keeps its remaining items actionable while completed rows are read-only.
- Header/dashboard active-task totals exclude fully completed accepted work. Filtering must occur before pagination/count calculation so completed records do not produce empty pages or misleading badges.
- Include loading, empty, error/retry, permission-loss and stale-read states. Failed refresh must not expose cached data after authorization loss or leave mutation controls available on a stale page.
- On narrow screens the contextual side panel occupies the available width while preserving a minimum 44px close target and scrollable body. The history table remains horizontally usable through a labelled scroll region or an accessible stacked-row adaptation; it must not clip amounts or require hover.

## Data, API and authorization

### History source

Extend the existing decision model with an optional immutable display snapshot for newly recorded final decisions: project/estimate context, item/room/component labels, quantity, UOM, mode/tier and accepted request identity. Retain existing stable IDs, source fingerprint, base costs and selling evidence as authoritative values. Capture the snapshot within the same transaction as the decision.

Existing records remain valid and visible. Do not backfill or rewrite them. Legacy records use their saved costs/selling evidence and stable IDs; use an existing matching request's saved preview only when assignment lineage proves the match. Recover a missing item or room label from the exact current estimate line only when stored estimate/line/room identity proves the match, and expose that provenance so the UI can distinguish recovered current metadata from a recorded snapshot. Other missing historical fields remain explicitly unavailable. Never recalculate historical money, quantity, UOM, mode or tier using today's Configuration or live estimate values.

Provide a paginated personal read at `GET /designer/custom-costing-history`, with validated limit/offset and an optional latest-action filter. The response contains item groups keyed only by stable identity: Designer, estimate, line, room and Main Line IDs. Each group exposes a latest-decision summary plus an ordered allowlisted `revisions` array. Sort groups deterministically by latest decision timestamp and stable decision ID; sort revisions newest first. Pagination total and `hasMore` describe groups. Do not paginate raw decisions before grouping, leak raw model documents, or return command digests/idempotency keys. Use a bounded aggregation/query strategy and indexes appropriate to the grouped read.

Group revisions across accepted assignments when their stable estimate/line/room/Main Line identity is the same. Never group by recovered labels, item names, array position or source fingerprint. The authenticated Designer remains part of the grouping boundary, so no other Designer's revisions can enter the group.

Register the endpoint in canonical route operations and OpenAPI using the existing `design.custom_costing.read` permission and personal-operation semantics. Shared contracts and web API types must stay aligned.

### Access matrix

| Actor | History access |
| --- | --- |
| Active signed-in Designer with costing-read permission | Their own recorded item decisions, including after reassignment, through the narrow history endpoint |
| Another Designer | No access to someone else's private costs or decisions through this personal endpoint |
| Sales, Client, other staff, Super Admin | No personal Designer-history access or impersonation; existing separately authorized oversight remains unchanged |
| Inactive/deleted Designer or revoked permission | Denied; clear/hide stale private data |

Bind the query to authenticated actor identity, never a client-supplied Designer ID. Reading one's own past decision must not grant access to the current estimate, another Designer's later costs, or the project workspace. Use actor-scoped frontend query keys and invalidate history, workspace and active task queries after mutations.

## Completed-decision behavior

- Keep invitation status and costing completion separate; do not rewrite accepted requests as declined/cancelled to hide them from active tasks.
- A valid approved current line is read-only, including after assignment changes, until the existing source-validation rules require new costing.
- A Changes requested decision closes that review round. A material source revision or a newly accepted assignment can create a new round. Display the recorded reason and explain that revised scope is awaited.
- Server capability flags and mutation enforcement must use the same current-round rule. Hide action controls, rather than merely disabling them on completed rows.
- Reject fresh save/approve/request-changes commands against a closed round before financial writes. Preserve exact-key idempotent replay by checking existing receipts before applying the new closed-round rejection.
- Preserve version/CAS checks, concurrent-command handling, actor identity, immutable decisions, audit events, publication freshness and transaction semantics. A rejected command must not alter stored costs, approved prices, estimate version or audit history.
- Existing mobile clients consume the tightened capability flags and server enforcement. Verify this compatibility without introducing a native history screen in this scope.

## Compatibility, risks and recovery

- Additive optional snapshots avoid a data migration. Historical price evidence is retained even if the original line is removed, renamed or later reapproved.
- Own-history access after reassignment is a deliberate narrow read extension. Test identity isolation with two Designers and unequal projects; do not route it through the currently assigned workspace read.
- Be explicit about incomplete legacy context. Historical quantity/UOM cannot be inferred from price ratios or current catalogue values.
- A completed request must not hide unfinished sibling items. Test mixed approval states and newly stale sources.
- Earlier clients could submit several fresh approval commands before the completed-round guard was deployed. Those rows remain immutable revision events in storage and in the expanded item history, while the primary list presents only one item instance.
- Do not introduce unbounded history reads or paginate first and filter afterward. Source-dependent task completion must be derived consistently on the backend.
- No migration, seed, live record rewrite, commit, deployment or application-server restart is authorized. Rollback is a code rollback; optional snapshots and existing decisions can remain stored.

## Acceptance criteria and verification

1. **Navigation:** An authorized Designer can open Cost approval history from desktop sidebar and mobile drawer; other roles cannot see/use the personal page. Verify registry, route and rendered navigation.
2. **Prices:** History shows stored base costs and mode-correct pre-GST amounts. Test Sub-Vendor, PMC and In-house with unequal quantities/amounts, null unit rates and unavailable legacy metadata.
3. **Immutability:** Renaming, repricing, quantity changes, line removal and reassignment do not alter an earlier decision's displayed saved money. No draft receipt appears as an approval.
4. **No repeated actions:** After a decision, history and completed workspace rows have no business-action controls. Direct new mutation commands are rejected without writes; exact successful retries remain idempotent. Cover with real replica-set transactions.
5. **Unfinished work:** Pending invitation actions and accepted unfinished costing still work. Partial completion keeps unresolved items available; fully completed work is removed from active totals before pagination; new required review appears without modifying history.
6. **Privacy:** Two asymmetric Designer identities cannot read each other's history, even after reassignment; inactive/unauthorized actors and direct URL access fail safely. Existing Client/Sales cost redaction remains intact.
7. **Refresh and accessibility:** Successful approval refreshes history and task totals. Test failed refresh, permission loss, empty history, filtering/pagination, keyboard expansion and readable mobile/desktop layouts with rendered interaction/accessibility checks.
8. **Integration:** Run focused backend route/service/replica tests, frontend history/workspace/navigation tests, affected native capability checks, workspace typechecks/builds and `git diff --check`. Broaden only where shared-contract failures or unresolved concerns justify it; do not claim the repository's pre-existing full-suite failures are fixed.
9. **Legacy identity recovery:** A legacy decision with no snapshot shows its item/room labels when and only when the stored stable IDs match an exact current estimate line. The response marks those labels as recovered; removed or ambiguous lines remain “Not recorded”. Stored historical prices and quantities are never replaced.
10. **Grouped item history:** Three equivalent approval events for one stable item identity produce one primary item row and a unique-item total of one. Expanding the row shows all three immutable revisions, newest first, with repeated approvals identified. Two different line or room identities remain two rows even when their labels match.
11. **Grouped filtering and pagination:** All / Latest approved / Latest changes requested filters operate on each group's latest decision. Pagination totals, page boundaries and ordering operate on unique item groups before response slicing, including groups whose revisions span assignments or raw-decision page boundaries.
12. **Table interaction:** History renders one semantic table row per item group with the approved columns. Pointer selection and Enter/Space keyboard activation open the matching item panel; Escape/close restores focus to the originating row. Pagination/filter/loading/error and permission-loss behavior remain intact.
13. **Side-panel hierarchy:** The panel shows the newest approved revision as Latest approved cost and lists every other final decision once in Revision history. A newer Changes requested event remains visible in the list and does not replace the approved-cost summary. Items with no approval show an explicit empty approved-cost state. No costing mutation action appears.
14. **Responsive accessibility:** Table headers, selected-row control, panel name/description, close control, focus trap/restoration and revision disclosures have accessible names and keyboard behavior. Verify long names and amounts without clipping at mobile and desktop widths.

## Open decisions

No unanswered product choice is required to approve this specification. The completed-round interpretation above is explicit for review. Implementation details and bounded ownership will be captured in a separate task plan only after specification approval, following the repository's required gates.
