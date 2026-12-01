# Material and Work tabs with estimating compatibility

[Approved specification](../specs/2026-12-01-material-work-estimation-compatibility-design.md)

1. Trace revision selection, Material writes from Configuration and Procurement, and category checks in estimating and costing. Establish how each editor saves to the same Main Line without changing the other editor's settings.
2. Backend ownership covers shared Material writes and estimation eligibility. Preserve permissions, version checks, revision identity and current pricing validation. Keep valid estimating configuration usable regardless of the saved category, and retain existing blockers for incomplete configuration.
3. Frontend ownership covers replacing the Configuration type radios with Work and Material tabs. Keep tab selection local, reuse both editors, preserve the unsaved-change guard and keyboard navigation, and verify that switching tabs sends no write. Coordinate the Material save payload with the backend before editing that path.
4. Verify both tabs and settings after save and reload, shared Material data through Procurement, and an existing Custom estimate that remains priceable after opening or saving Material settings. Run focused frontend and backend tests, typechecks, browser checks for tabs and the unsaved-change guard, and `git diff --check`. Review the integrated changes before final verification.

Backend and frontend work may run in parallel after the Material save contract is agreed. No deployment or data migration is in scope.
