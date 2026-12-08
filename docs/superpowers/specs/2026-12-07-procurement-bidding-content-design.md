# Procurement bidding content redesign

## Goal
Apply the supplied reference layout to the content inside Bidding & awards, using compact Lisno styling and existing project functionality.

## Current behavior and evidence
- `ProcurementProjectPage.tsx` renders execution navigation, `ProcurementEstimateSource`, `VendorAccessPanel`, and `ProcurementBasketWorkspace` inside the bidding disclosure.
- `LifecycleWorkspace.tsx` follows these with Vendor induction, Inspection schedule and visits, and Work updates.
- `procurementBasket.css` currently uses a 62% scope / 38% enquiry split above a 1060px container width.
- `ProcurementBasketEnquiry.tsx` already provides vendor suggestions, name/code search, eligibility selection, pagination, and invitations. Vendor rows currently display eligibility and KPI, not the example vendor rates shown in the reference.

## Recommended presentation
Reuse the existing components and state. Scope visual changes to the Procurement bidding area.
- Retain one outer Bidding & awards expansion panel; avoid duplicating it inside itself. Add the reference's concise descriptive subtitle to its header.
- Present existing approval/source and order readiness information in a compact disclosure above the basket workspace. Group existing variation/rework content where already available; do not create a new approval workflow or misleading empty status panel.
- Present Vendor login access as a compact disclosure with its existing refresh and access information.
- Keep breadcrumb navigation above the basket detail.
- At wide widths, show the approved item table on the left and vendor bidding on the right, approximately 58% / 42%, adapting to actual content width.
- Style the item header, amount summary, table headings, specification text, chips, and total row as a coherent compact section, using existing images when available.
- Keep the Enquiry / Bids / Comparison / Awarded step indicator above vendor controls. Align suggestions, filters already supported, search, vendor rows, pagination, and invitation actions to the reference hierarchy.
- Retain Vendor induction and Inspection schedule and visits below the workspace with matching compact disclosure styling. Preserve Work updates and its access.
- Stack item and bidding sections on narrow screens. Allow table-local horizontal scrolling where needed, with no page overflow.

## Scope boundaries and invariants
This is a frontend presentation change. Preserve approved quantities, prices and their source, standard/custom identification, execution-mode controls, existing rate-override permissions, and all bidding/award actions. Keep current labels where changing them would imply different financial meaning.
The reference's amounts, vendors, alternative selector, vendor rates, filter count, AI description, and Restricted Access badge are illustrative. Display only data and controls supported by current functionality. Do not fabricate prices, claims, permission states, or add alternative-selection functionality.
No backend/API changes, dependencies, data migrations, external invitations, production writes, or permission changes. Preserve loading, empty, error, stale-source, and disabled states and their explanations.

## Theme and accessibility
Use Lisno typography, green emphasis, existing icons and tokens, restrained borders, and compact spacing. Do not add decorative shadows, gradients, sparkle icons, or large empty-height cards. Native disclosure interaction, visible keyboard focus, meaningful labels, and touch targets must remain available.

## Risks
Shared basket styles may affect other consumers; scope overrides to this page. Layout must accommodate long item/vendor names, multiple rows, expanded execution editors, and later bidding stages. Disclosure wrappers must not change mounting, queries, or action availability unintentionally.

## Acceptance criteria
1. The expanded bidding area follows the supplied composition with compact disclosures, breadcrumbs, item table, and adjacent bidding controls.
2. Existing real data, amounts, permissions, controls, and workflows are preserved.
3. Induction, inspections, and work updates remain reachable below the bidding workspace.
4. Desktop, tablet, and mobile layouts have readable content and no unintended page overflow.
5. Keyboard navigation, disclosure toggling, search, selection, pagination, and existing bidding-stage transitions continue working.
6. No illustrative reference values or unsupported functionality is introduced.

## Verification
Review rendered empty and populated basket states at desktop/tablet/mobile widths, including long text and expanded controls. Exercise keyboard disclosures and relevant vendor interactions with safe fixtures. Run focused basket, suggestions, lifecycle, and vendor-access tests, frontend typecheck/build, and diff hygiene. Disclose if the live app remains unavailable.

## Assumptions and open decisions
The screenshot is the visual direction, while current product data and behavior remain authoritative. No open decision requires a backend or workflow change.
