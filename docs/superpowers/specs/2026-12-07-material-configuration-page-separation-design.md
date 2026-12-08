# Separate the Material Configuration page from the Main Basket hierarchy

## Goal

The top-level Material Configuration page serves as the workspace for material categories, material types, reusable technical specification definitions and mappings, and the catalogue Excel download, export, import and validation workflow. Super Admin and Procurement retain their current permissions. Main Basket hierarchy browsing stays in the modules that own it.

## Current behavior

[ProcurementMaterialConfigurationPage](../../../frontend/src/features/procurement/ProcurementMaterialConfigurationPage.tsx) renders the configuration controls and a Main Basket grid on the same page. The grid uses `KnowledgeBasketCard`, `BasketContents` and `MainLineResults` to fetch and expand Main Baskets, their Sub Baskets and Main Lines. The first basket response also supplies the workbook availability flag. Removing the grid alone would leave an unnecessary hierarchy lookup on every page visit.

The same page can open the scoped `MaterialEditor` with a `mainLineId` deep link. The [existing Knowledge Main Line workspace](../../../frontend/src/features/ai-estimator-knowledge/KnowledgeItemWorkspacePage.tsx) uses this link for Super Admin. Procurement currently reaches scoped editing through the grid. The [workbook parser](../../../frontend/src/features/procurement/materialWorkbook.ts) already resolves the catalogue hierarchy from workbook columns and the Main Line workflow from selected-line context.

## Page and integration behavior

- Render the existing category and type, technical specification and workbook components at the top-level route using the current Lisno styles and spacing. Remove basket, Sub Basket and Main Line cards, pagination and loading/empty states tied to that grid.
- Decouple top-level feature availability from basket retrieval through a slim configuration-status read using the existing protected route pattern and feature flags. Keep current disabled and permission behavior. A failure to read availability has a retry state without loading the hierarchy.
- Continue to support the existing Main Line deep-link entry. Resolve an explicitly supplied Main Line directly for either authorized role instead of requiring access through the removed grid. Keep the editor and its workbook scoped to that line, with existing authorization and unsaved-change behavior. Keep the existing Main Line workspace link and use a context-appropriate back action.
- Preserve Main Basket, Sub Basket and Main Line names, their workbook positions and import validation. Keep the existing rules for direct lines and blank Sub Basket cells, scoped workbook metadata and older workbook versions. Update workbook guidance that currently points users to the Material Configuration page to find their hierarchy so it refers to their saved Main Line hierarchy.
- Keep the existing hierarchy APIs, models, routes in other modules, and all stored records. This change has no data migration and introduces no hierarchy manager or new operator workflow. The scoped Procurement URL preserves direct Main Line access once the line is identified. The top-level page provides no replacement browsing control.

## Acceptance and verification

- Open the top-level route as Super Admin and as Procurement. It shows the existing material category/type, technical specification and Excel controls. It displays no hierarchy cards, makes no basket/line-list requests, and works with an empty basket catalogue.
- From the existing Main Line workspace, open its Material Configuration link and verify the correct line and workbook controls. Verify the scoped Procurement route uses the same authorized line and rejects unavailable lines. Check safe return and unsaved edits.
- Verify catalogue template download, export, file preview and apply using named hierarchy paths. Verify the scoped template and import still use the opened Main Line. Parse a representative legacy workbook and confirm all three catalogue hierarchy columns remain available.
- Run focused page, route, Main Line workspace and workbook tests. Confirm existing Main Basket browsing and actions still work in their owning module. Check the existing layout at desktop and mobile widths. The main regression risks are hiding Excel when no baskets exist, losing the scoped entry point, and leaving stale directions in workbook references.
