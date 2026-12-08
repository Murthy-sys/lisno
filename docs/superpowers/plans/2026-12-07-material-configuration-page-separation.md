# Material Configuration page separation implementation plan

**Approved design** [Separate the Material Configuration page from the Main Basket hierarchy](../specs/2026-12-07-material-configuration-page-separation-design.md)

## 1. Separate availability from hierarchy

**Owner** Backend route and API contract. Capture the initial dirty paths and the existing per-file diffs before writing.

- [ ] Add a small read-only `GET /procurement/material-configuration/status` operation behind the existing Material Configuration read permission. Return `materialEngineEnabled` and `materialWorkbookEnabled` from the current engine flag and workbook service availability. Reading this resource does not query baskets or require that the engine is already enabled.
- [ ] Register the operation in the route inventory, OpenAPI and authorization fixtures. Keep existing basket and workbook API contracts intact. Test both authorized roles, a denied role, and disabled and enabled feature states.

## 2. Render the existing configuration and scoped editor

**Owner** Procurement Material Configuration frontend. The page can proceed from the status response contract while the backend work runs.

- [ ] Replace the index page’s basket query and card tree with the availability query. Remove its hierarchy-specific state, imports, helpers and handlers. Leave shared hierarchy components, owning modules and their APIs in place.
- [ ] Reuse Categories and types, Technical specifications and the catalogue Workbook panel. Apply the existing permission and availability gates. Render a concise loading or retry state when availability is pending or fails, and keep the current Lisno components and styles.
- [ ] Preserve the Main Line workspace link for Super Admin and accept an explicit `mainLineId` on the Procurement route. Fetch only that line, retain its permissions, revision, workbook and unsaved-change handling, and give the Back action a reliable destination for direct entries. Keep the guarded return flow for entries launched from the existing Main Line workspace.
- [ ] Update the page and router regression tests to exercise index and direct-entry states. Assert that the index shows the permitted controls and makes no hierarchy-list calls, including for a workspace with no baskets. Test unavailable lines and return behavior. Use distinct Main Line IDs to detect incorrect workbook scope.

## 3. Update workbook guidance and verify the integrated result

**Owner** Workbook guidance can run in parallel with the page and route changes. The primary thread owns integrated verification.

- [ ] Update the existing printable reference, workbook instructions sheet, on-screen help and PDF wherever they direct users to the configuration page for hierarchy names. Keep the current workbook layouts, hidden metadata, path rules, validation, and blank Sub Basket handling.
- [ ] Run the focused frontend page, router, Main Line workspace, Main Basket index, worksheet and panel suites. Run the backend route registry and workbook replica-set suites. Verify both builds and `git diff --check`.
- [ ] Open the catalogue and a scoped Main Line in a browser as the applicable roles. Check the catalogue controls, independent Main Basket navigation, correct scoped Excel controls, and desktop and narrow layouts. Exercise a legacy catalogue workbook with named hierarchy fields and a scoped workbook with its existing metadata. Report any checks that could not be completed.

The status contract precedes integration. The UI cleanup, workbook wording and independent route tests can proceed separately once it is agreed. No migration or hierarchy data update is required.
