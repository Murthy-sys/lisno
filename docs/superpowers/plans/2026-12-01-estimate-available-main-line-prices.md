# Show available Main Line prices in incomplete Sales estimates

Source: [Approved specification](../specs/2026-12-01-estimate-available-main-line-prices-design.md).

1. **Trace display values.** In the Sales estimate workspace, confirm how an incomplete draft affects the line payable map, recommendation rows, and the aggregate estimate. Identify the existing line-level GST preview and its handling of missing, invalid, and PMC prices.
2. **Enable per-line display for incomplete Sales drafts.** Wire the line-level preview only when an included line has a valid price and the editable Sales estimate is incomplete. Preserve unavailable row states, aggregate Incomplete, and the exact allocation path for complete or recorded estimates. Keep the change frontend-only.
3. **Verify.** Add a focused mixed-draft regression with a pending Custom line, a priced required Main Line, and an unpriced tier. Assert the priced row total, pending rows and incomplete estimate. Run existing financial display tests for complete, PMC, and rounding cases, frontend typecheck and build, and `git diff --check`. Verify the rendered Sales row. In Mode A, the production change and regression test can proceed in parallel after agreeing on the fixture and expected display. Use separate file ownership.
