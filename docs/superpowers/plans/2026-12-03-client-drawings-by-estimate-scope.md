# Client drawings by estimate scope

[Approved specification](../specs/2026-12-03-client-drawings-by-estimate-scope-design.md)

1. Trace ClientEstimateDesignReview and ClientEstimateDrawings to the authorized published drawing and estimate sources. Verify stable room, section and item IDs and whether the response includes layout classification. Capture target diffs.
2. Where needed, extend the Client drawing response with the originating upload’s saved layout classification using the exact published drawing lineage. Keep existing access, review-round and publication rules. Cover legacy uploads and cross-project disclosure in focused tests.
3. In the Client view, use the published estimate’s included lines to form valid scope groups. Render 2D and 3D images alongside each other, stack on narrow widths, and place unmatched drawings once in Miscellaneous. Preserve preview and approval behavior. Frontend and any backend contract work can proceed in parallel once the response field is agreed.
4. Verify Kitchen-only scope, excluded rooms and items, multiple drawings, legacy or missing classifications, unmatched placement, and private drafts. Run relevant Client frontend and backend tests, affected typechecks and builds, and git diff --check. Check desktop and narrow rendering where available without starting the application backend.
