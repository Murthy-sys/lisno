# Remove Procurement attention from Projects

Implements the [approved specification](../specs/2026-12-04-procurement-projects-attention-design.md).

1. Remove the attention panel mount and its import from `ProcurementWorkspace.tsx`. Leave the gallery and the shared notification component in place. One frontend owner handles the edit and any focused regression coverage.
2. Verify that Projects renders without the panel for a user with Procurement alerts and still supports search and project links. Run the Projects and Procurement inbox tests, frontend typecheck, and `git diff --check`.

The workspace and inbox verification can run in parallel after the edit.
