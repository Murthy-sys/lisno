# Configuration: Multiple Material items and saved-items table

Date: 2026-11-29
Status: Approved. Mode A implementation and local verification complete; evidence tracked in the [task plan](../plans/2026-11-29-configuration-material-entries.md).

## Goal

Allow a Configuration Main Line in Material mode to contain multiple independently saved items. Each item has its own description, brand, pack size and MOQ, as explicitly clarified by the user. Each also retains its own material type, price and existing delivery/check settings. Show saved items in a simple table below the entry form.

Example: one Main Line can contain Laminate / Brand ABC / Pack of 10 / MOQ 2, and Laminate / Brand XYZ / 20 sheets / MOQ 5, with different descriptions and prices. Adding the second item must preserve the first.

This supersedes the single-Material-entry limitation of [the original Material/Work specification](2026-11-29-configuration-material-work-design.md). Its remaining permissions, pricing units, revision lifecycle, Work preservation and scope constraints remain applicable.

## Current behavior and evidence

- `KnowledgeMaterialModePanel.tsx` initializes one form from `revision.material` and submits that single payload. It has no saved-items collection or table.
- `shared/knowledge/knowledgeTypes.ts` defines `KnowledgeMaterialConfiguration` as one set of fields; `KnowledgeRevision.material` holds one object.
- `backend/src/domain/ai-estimator-knowledge-material.ts` validates one Material object and calculates completeness for that object.
- `updateMaterialConfiguration` in `backend/src/services/ai-estimator-knowledge-item.service.ts` replaces the saved Material object using aggregate/revision version checks and a transaction. Simply repeating its current save would overwrite the earlier item.
- Material options already support reusable brands, material types and arbitrary-text pack suggestions. Reuse those mechanisms.
- Current Configuration reads select the saved draft before the active revision; activation, cloning, audit and digest logic now include Material data. Collection changes must extend all of these paths consistently.
- The local backend was previously confirmed to predate the new endpoint. This extension does not authorize restarting that service or claim a runtime deployment.

## Scope and non-goals

Change Material Configuration backend contracts/persistence and the Material Mode frontend, with compatibility guards and focused tests. Keep existing Work Overview/Mode/tier behavior and saved Work payloads unchanged.

No new Estimation or Procurement selection/pricing workflow, live stock lookup, automatic purchase orders, payments, notifications, Designer changes, bulk import, or new dependencies. Material remains unavailable as Work pricing. Existing Material sync restrictions remain explicit; this task does not add export/import support.

## Per-item fields

Every row owns all of the following; none becomes a single shared value for the Main Line:

| Field | Behavior |
| --- | --- |
| Description | Item-specific text |
| Brand | Existing reusable dropdown with authorized Add item |
| Pack size | Editable dropdown; arbitrary bounded text, including numbers and letters |
| MOQ | Positive whole-number pack quantity |
| Material type | Reusable dropdown with Add item inside it |
| Price | INR per selected pack, before GST; integer paise on the backend |
| Before-delivery physical verification | Explicit Yes / No |
| After-delivery physical verification | Explicit Yes / No |
| Lead time | Existing `<1 day`, `<3 days`, `<7 days`, `15 days` choices |
| Stock check before ordering | Explicit Yes / No requirement flag |

Description, brand, pack size and MOQ are required to add a new item from this UI, matching the latest clarification. Require material type as well so each table row is identifiable. Existing incomplete legacy drafts remain viewable/editable. Other unset fields remain explicit draft omissions; activation requires at least one item and all required fields completed for every item. No unset value is silently converted to No, zero or a fabricated label.

## Interaction and table

1. Material Mode shows a reusable item-entry form followed by a **Saved items** table and saved item count.
2. **Add item** validates and persists the new row. Only after success does it appear in the saved table; reset the form for the next entry. Failures retain all entered values and leave the table unchanged.
3. Selecting **Edit** on a saved row loads that row into the same form. The primary action becomes **Save changes**, with **Cancel editing**. Saving updates that stable row only; it never creates a second copy or replaces its neighbours.
4. Keep the existing save/discard protection when leaving a dirty form, switching categories or selecting another row. Workspace save controls use the current add/edit action, avoiding an ambiguous second save stage.
5. Table columns: Description, Brand, Material type, Pack size, MOQ, Price per pack before GST, and Actions. Use the existing table styles. Long descriptions wrap without forcing the page wider.
6. Provide a compact **Details** expander per row for lead time and the three verification/stock requirements. This keeps the table readable while making every saved field inspectable. Editing exposes the complete form.
7. Allow **Remove** only for draft rows, with a local confirmation naming the item. Remove the row only after a successful versioned response. Active/historical revisions remain read-only and offer no mutation actions.
8. Empty state: “No material items added yet.” Existing single Material records appear as one saved row, including incomplete records with an explicit completion state.
9. On narrow screens, keep a semantic table in its own horizontally scrollable region; the rest of the page must not overflow. Controls and detail toggles need accessible names and keyboard focus handling.

## Data and API behavior

- Use a revision-scoped ordered collection with stable per-item IDs. Join/edit/remove by ID, never array position, description, brand name or material type label.
- Preserve the existing versioned Configuration endpoint boundary, actor authorization, transaction, aggregate/revision CAS and audit rules. Extend its contract for explicit row operations or a versioned collection command; settle exact request shapes in the task plan.
- Generate a row ID once per add attempt and retain it across retries. A retried submission must not append a duplicate. Distinct IDs can represent legitimate variants using the same brand/type with different packs or descriptions; no grouping or uniqueness by display name.
- Reads of legacy single objects expose one deterministically identified entry without a database backfill or historical mutation. Category switching preserves the entire saved collection and saved Work branch.
- Explicit collection state is authoritative, including an empty collection after removing the final item. Do not resurrect a legacy object as a fallback after collection conversion.
- Reject mixed/ambiguous writes. A stale legacy client must never overwrite a multi-item collection with one single-object payload; return an explicit compatibility error instead.
- Validate every row and bound collection size. Reject duplicate IDs, unknown fields, invalid option references, invalid enums, unsafe/negative paise or fractional/nonpositive MOQ. Row validation errors identify the affected item and field.
- Reuse current option ownership checks and pack suggestion persistence. Audit which stable item changed and preserve all neighbouring rows.
- Copy all rows through new drafts and duplication; include collection changes in newly saved revision digests. Preserve verification of previously activated single-object digests exactly; do not rewrite active history to the new shape.
- Completeness describes incomplete items individually. Material activation requires a nonempty collection with every item complete, without introducing Work-only requirements.
- Synchronize frontend/backend/shared types, OpenAPI and authorization inventory for any contract additions. Invalidate item/detail/completeness and affected option queries after confirmed mutations.

## Assumptions, risks and failure handling

All existing Material fields are per item; no shared defaults or bulk editing are introduced. Price is not summed across alternative brand rows because they represent available choices, not a purchase quantity. Keep brands/types reusable independently of the number of saved items.

Main risks: replacing earlier rows during add, saving changes to the wrong row, duplicating an item on retry, resurrecting legacy data after removal, stale-client data loss and changing historical digests. Test stable IDs, unequal prices/pack sizes, two Main Lines, concurrent writers and active historical revisions.

Loading and option errors retain existing retry behavior. Stale versions retain edits and require reviewing current saved values. Do not report a failed or uncertain request as saved, clear its form, or silently rebase a mutation onto newer data.

No unresolved product decision blocks this specification; exact endpoint commands and collection limits are implementation details to settle in planning.

## Acceptance criteria

1. Add two items with different brands under one Material Main Line; both remain separate saved rows after reload.
2. Each row retains its own description, brand, pack size, MOQ, material type, exact price, lead time and three verification/stock flags.
3. Edit or remove one draft row without changing another; stable IDs survive reload and draft cloning. Retry does not duplicate an addition.
4. Legacy single records display as one item with original values; conversion preserves data, empty collections stay empty, stale single-object writes cannot discard multiple rows, and historical digests remain valid.
5. Server validation, denied access, stale writes, incomplete activation and active-history mutation are tested. Missing draft values remain explicit.
6. Work flow and pricing-isolation regressions pass; switching Work/Material preserves both saved branches.
7. Rendered tests cover add/edit/remove, dirty navigation, failure retention, count/table/detail states and keyboard interactions. Browser checks cover desktop/mobile layout and accessibility.
8. Focused backend/frontend tests, applicable replica-set transactions, typechecks/builds and diff hygiene pass, with unrelated pre-existing failures reported separately.

## Operational constraints

Capture current per-target diffs before implementation because the worktree contains earlier features and this Material implementation. Preserve unrelated edits. No live migration/backfill, seed, restart, deployment, commit or push is included. Specification approval is followed by a separate task plan and execution-mode selection under the repository workflow.
