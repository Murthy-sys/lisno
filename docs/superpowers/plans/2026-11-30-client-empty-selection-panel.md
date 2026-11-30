# Hide the empty Client selections panel

Follow the [approved specification](../specs/2026-11-30-client-empty-selection-panel-design.md).

1. The frontend owner updates the visibility check in `ProjectDesignRequirementsPanel.tsx`. After a successful Client query, render the panel only for selection entries visible to the Client and handled outside the material table, or for active operation feedback. Preserve loading, error and retry feedback and the existing internal view.
2. In parallel, the test owner updates the requirements panel, workflow and Client project tests. Cover an empty response, material-only entries, and a mixed response with a separate design decision. Verify the empty section occupies no space, the separate decision remains accessible, and the Material selections table still offers photo approval. Where existing tests use the empty heading as a loading signal, wait for the relevant data or visible project content instead.
3. After integration, run the affected frontend suites, typecheck, build and diff check. Inspect the Client view with a pending material and zero separate design requirements to confirm the actionable table appears without an empty panel.
