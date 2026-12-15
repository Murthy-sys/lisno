A# Material Configuration reference design

## Goal and visual source

Match the user's supplied Material Configuration screenshot for the Procurement tab in both Procurement and Super Admin workspaces. The screenshot is the visual source of truth for the catalogue: compact toolbar, nested basket accordions, olive expanded Main Basket, pale sub-basket headers and aligned Main Line table. Preserve developed features and role-specific authority.

The reference's explicit design takes precedence over general styling preferences where they conflict. Match its restrained corners, borders, spacing and icon placement; avoid adding decorative effects beyond the reference. Use existing typography/assets and simple inline SVG icons, with no new icon-library dependency.

## Current behavior and evidence

- Initial worktree is clean. No implementation changes have been made for this request.
- Both `/admin/procurement/material-configuration` (Super Admin) and `/procurement/material-configuration` (Procurement) render `frontend/src/features/procurement/ProcurementMaterialConfigurationPage.tsx`.
- The page uses shared `KnowledgeBasketCard` components, paginated basket/sub-basket queries and card-based Main Line results. Main/sub-basket count text is currently empty. Main Lines directly under a Main Basket are supported.
- `MaterialWorkbookPanel.tsx` already implements template download, saved-item export, workbook upload, help and type filtering. `MaterialWorkbookTypeFilter.tsx` supports category-aware selection of up to 20 types and published specification references; the compact redesign must retain this capability.
- Main Line selection opens the existing material editor, with unsaved-change protection, role-specific editing, spreadsheet preview/apply, consumption and vendor-price controls, and downstream query invalidation.
- `KnowledgeMainLine` contains stable ID, name, description, basket/sub-basket IDs, display order, status and revision IDs. It does not expose a human-readable Main Line code, Work/Finish classification or technical-specification summary. These screenshot values cannot be assumed from names or row positions.
- Backend permissions distinguish catalogue/material management from Super Admin specification, consumption and vendor-price management. The current Procurement catalogue adapter exposes reads and material-specific writes, not general Main Line create/delete/reorder operations.

## Scope and recommended approach

Redesign the existing shared page, with page-scoped components/styles where necessary. Avoid global changes to shared basket styling that would alter unrelated Configuration screens. Reuse the existing material editor and workbook workflows.

Scope is presentation and integration with existing authorized operations. A screenshot is not authority to expand Procurement's permissions, introduce new classification data or delete configuration records. No new feature flags or local-only behavior.

Non-goals: replacing the material editor, changing pricing/consumption calculations, changing revision semantics, seeding screenshot data, creating a new code/classification schema, broad authorization changes, data migration or deployment.

## Visual and interaction requirements

### Page and toolbar

- Prominent left-aligned “Material Configuration” heading with spacing matching the reference.
- Desktop toolbar order: Download template; Export saved items; olive Upload workbook; icon-only help; vertical divider; “Filter template by type”; compact selector defaulting to “All Types”.
- Keep genuine loading, unavailable, permission and error states. Preserve export/download scope and workbook validation/preview/apply behavior.
- The type selector filters the template, not the visible catalogue. Its compact trigger opens the existing category-aware selection capability; preserve multi-type selection and make the selected state visible. “All Types” represents the existing unfiltered template behavior, not a promise that every saved specification is embedded.

### Main Baskets

- Full-width bordered accordion groups. The expanded header is olive with light text, left chevron, existing basket image, small uppercase MAIN BASKET label, basket title, and right-aligned Sub Basket count separated by a vertical rule.
- Collapsed headers use the reference's light neutral surface, thumbnail and title layout.
- Counts come from authoritative query totals, not the number of loaded pages. Never invent sample counts. Unknown counts show a neutral loading state rather than zero.
- Preserve existing single-open-Main-Basket behavior and expand/collapse keyboard semantics. Do not hard-code POP / Gypsum or sample ordering.

### Sub Baskets and rows

- Inset sub-basket panels with pale olive expanded header, chevron, small stack icon, “Sub Basket — {name}”, Main Line count and authorized actions aligned right.
- Collapsed sub-baskets retain their count and compact row presentation.
- Expanded content becomes a semantic table with the reference's column order: order indicator, #, Main Line (Work Item), Code, Type, Technical Specification, Actions.
- Names are prominent; row numbers use small neutral badges; codes use neutral capsules; genuine type values use restrained badges. Use thin separators and olive action icons.
- Preserve direct Main Lines outside sub-baskets in the same table language and retain pagination/load-more behavior.
- Names and edit actions open the existing material editor; preserve return focus, expansion state and deep-link behavior.

### Data truth and actions

- Display real persisted codes/types/specification summaries only where an existing authoritative field supports their meaning. Until available, show an explicit “Not configured” or equivalent neutral value; never generate `ML-POP-001`, infer Work/Finish from names, or confuse a material type with a Main Line classification.
- Technical summaries, if derived from saved configuration, use latest saved draft when present, otherwise active revision, joined by stable Main Line ID. Use actual configured field labels, deduplicated and bounded; missing/incompatible configuration remains explicit. Avoid per-row unbounded detail requests.
- Derive counts efficiently from existing pagination totals or narrowly scoped read-only summaries; do not download all pages just to count. Any necessary response extension must preserve existing consumers and authorization.
- Edit remains available according to existing capabilities. Add Main Line, delete, overflow actions and order controls may be connected only to established operations the actor is already authorized to use. Retain existing confirmation, impact checks, version checks and audit behavior.
- Do not render clickable no-op upload, add, delete or drag controls merely to imitate the screenshot. Unsupported or unauthorized actions are omitted. Both roles share the design, while available actions reflect their permissions.
- A sub-basket Upload action must have a genuine supported scope and preview; if current workbook contracts cannot constrain that scope safely, retain the working page-level upload rather than silently uploading across the catalogue from a scoped-looking button.
- If persisted reorder exists, provide keyboard move controls alongside drag interaction. Otherwise omit the drag handle; no temporary visual-only reorder.

## Role and state requirements

| Area | Super Admin | Procurement |
| --- | --- | --- |
| Catalogue layout, hierarchy, table | Same reference layout | Same reference layout |
| Reads/download/export | Existing backend-authorized capabilities | Existing backend-authorized capabilities |
| Material edits and workbook operations | Existing operation permissions | Existing operation permissions |
| Shared configuration, specification, consumption, vendor-price and structural writes | Only where already authorized | Existing restricted permissions preserved |

Backend enforcement remains authoritative. Hide restricted controls without making unauthorized fetches. Preserve stale/error/permission-loss states, retries, mutation cache invalidation and unsaved changes.

## Responsive design and accessibility

- Validate at reference-like wide desktop, standard desktop, tablet and 390px mobile widths. Toolbar wraps in the same order; basket titles wrap without clipping; counts/actions remain usable.
- Keep horizontal scrolling confined to the table on narrow screens with an accessible scroll region. No page-level horizontal overflow. Maintain readable column widths rather than squeezing all columns into a phone viewport.
- Separate accordion toggles from actions; no nested buttons. Use `aria-expanded`, stable panel IDs, semantic headers, visible focus and accessible names for icon-only controls.
- Loading is announced with status text; empty, error and unavailable states are visible. Validate contrast for olive/light surfaces and do not use color alone for types or selection. Respect reduced motion.

## Preservation and risks

- Shared Configuration remains the source of truth. Approved customer amounts, issued artifacts, vendor history and immutable approvals are unchanged.
- Shared CSS and workbook UI are used elsewhere: scope new styles/presentation options and verify existing editor behavior.
- Reference imagery is illustrative; use existing basket assets and actual saved names/counts. Missing Code/Type fields mean the production contents may differ from sample text even when the layout matches.
- No migration or new dependency is expected. Any newly discovered write contract or permission requirement must be resolved explicitly before extending scope.

## Acceptance criteria

1. Both role routes use the reference hierarchy, toolbar and table styling, verified with rendered screenshots at wide desktop and mobile sizes.
2. Expanded/collapsed basket and sub-basket states match the reference, use real totals and handle pagination, empty groups, long names and direct Main Lines correctly.
3. Main Line table columns follow the reference; missing data is explicit, never fabricated. Opening/editing/returning preserves current behavior and focus.
4. All visible actions perform an existing authorized operation with correct scope. Workbook selection, validation, preview, apply, export and help remain functional; restricted actions stay restricted.
5. No unrelated Configuration/editor styling or business-rule regressions, no new local/production flag, no data mutation outside user-triggered existing flows.
6. Role-specific interaction tests, pagination/error states, workbook regressions, accessibility checks, frontend typecheck/build and `git diff --check` pass. Any backend read-summary changes receive focused contract/authorization tests and backend typecheck/build. Report unavailable checks accurately.

## Assumptions and open decisions

This specification treats “exact design” as the screenshot's visual layout using real data and existing authority. Screenshot sample codes/types/counts do not authorize new persisted fields, role grants or demo data. The action layout is reproduced where supported; unavailable actions are omitted. No additional decision is needed for this scope. New editable Work/Finish classification, generated codes, expanded Procurement structural authority or new scoped import/reorder APIs would require a separate explicit scope decision.

## Rollout and rollback

Use the same shared screen in local and production builds. No production change is performed during implementation. Deploy through the existing release process after separate authorization. Rollback restores the previous presentation without changing saved configuration or imported data.
