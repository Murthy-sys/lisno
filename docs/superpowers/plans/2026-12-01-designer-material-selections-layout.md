# Designer Material Selections layout

[Approved specification](../specs/2026-12-01-designer-material-selections-layout-design.md)

1. Trace the Designer-only rendering in ProjectMaterialSelectionsPanel and MaterialSelectionDetail. Identify existing brand selection, upload, thumbnail, send and history controls and capture the relevant working-tree diffs.
2. The frontend owner implements the compact green disclosure header, Add Main Line toolbar, aligned table, upload and thumbnail treatments, row actions and revision count. Keep current permission checks, photo limits, request handlers and revision records. Use labelled stacked rows on narrow screens and scope styles to the Designer view.
3. In parallel mode, the test owner covers Designer rows with and without photos, brand selection, upload and send eligibility, revision counts, and Client presentation. The frontend owner handles product code. The root owner checks the integrated UI and resolves contract or styling issues.
4. Run focused Designer and material-selection tests, frontend typecheck, production build and git diff --check. Compare desktop and mobile rendering with image 1 using representative fixture photos and long labels. Check keyboard operation of the disclosure, picker, previews and row actions, and report any live interactions covered only by tests.
