# Panels inside Bidding & Awards

Implements the [approved specification](../specs/2026-12-04-procurement-bidding-panels-design.md).

1. Capture the current diff for `LifecycleWorkspace.tsx`. Move Vendor induction, Inspection schedule and visits, and Work updates into the existing Bidding & awards disclosure after the basket content. Keep the parent open for existing inspection and work-update links so their inner disclosures can open as before.
2. In the focused lifecycle test, verify all three panels are inside the parent, collapse with it, and remain individually expandable. Check an existing progress link. Run frontend typecheck, the focused lifecycle tests, and `git diff --check`.

The markup and focused test can be edited in parallel using separate file ownership. Run verification after both edits are in place.
