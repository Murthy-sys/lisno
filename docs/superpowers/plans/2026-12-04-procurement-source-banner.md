# Simplify the Procurement source banner

Implements the [approved specification](../specs/2026-12-04-procurement-source-banner-design.md).

1. Capture the current diff. In `ProcurementEstimateSource.tsx`, keep the source/version line and show concise readiness beneath it. Remove the redundant heading and paragraphs from this banner. Preserve release blockers, refresh messaging, and the guidance rendered by separate order-level controls.
2. Update the affected banner test expectations. Verify ready, blocked, and refreshing states with the focused tests, run frontend typecheck, and use `git diff --check`.

The component and test edits can run in parallel with separate ownership. Run the checks after both edits are in place.
