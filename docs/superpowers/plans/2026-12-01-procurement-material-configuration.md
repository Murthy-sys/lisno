# Procurement Material Configuration

[Approved specification](../specs/2026-12-01-procurement-material-configuration-design.md)

1. Trace the Super Admin hierarchy and Material Mode editor, existing material revisions and Designer selection reads. Establish the shared record identifiers and the narrow authorization contract before wiring Procurement saves.
2. The backend owner provides Procurement-scoped hierarchy reads and material writes using existing validation, revision checks and storage. Cover material lookup creation where required by the existing editor. Reject Procurement writes to other configuration areas. Verify both roles read each other's saves and eligible Designer selections resolve the same items.
3. The frontend owner adds a Procurement side-navigation entry and a dedicated screen with the Super Admin hierarchy and Main Line list presentation. Opening a row on that list loads only Material Mode. Reuse existing UI through additive composition. Keep the Super Admin screen, controls, navigation and behavior as they are, except for reflecting shared material saves. Reset stale editor state when switching baskets or lines.
4. Backend and frontend can implement in parallel after the contract is settled. The root owner integrates the contracts and verifies authorization, conflict handling, cross-role saves and Designer linkage. Run focused tests, typechecks, builds and desktop and mobile interaction checks, including a Super Admin regression check and git diff --check.
ApeoA