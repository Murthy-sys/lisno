# Procurement bidding by Execution Mode

Implements the [approved specification](../specs/2026-12-04-procurement-bidding-execution-mode-design.md).

1. Capture the current status and diffs of the affected frontend files. In `ProcurementBasketWorkspace.tsx`, remove the grouping switch and its Priority state. Render the existing Execution Mode groups directly, preserving the loading, retry and basket navigation behavior.
2. Update the basket workspace, mode group, and browser fixture tests that currently click the toggle. Replace the retired Priority switch assertions with a check that the overview opens in Execution Mode and preserves its mode preferences on return from basket detail.
3. Run the affected frontend tests, typecheck, and a rendered desktop and mobile check of opening and returning from a basket. Run `git diff --check`.

One frontend owner can make the workspace and test changes together. The automated and browser checks can run in parallel once the edits are in place.
