# Designer workflow cards

[Approved specification](../specs/2026-12-01-designer-workflow-cards-layout-design.md)

1. Trace the selected Designer project and identify the existing Designer-only rendering paths for DesignTeamPicker, DesignerHandoff and ProjectExecutionChoice. Capture existing diffs before editing shared components.
2. Implement the Design Team card with the real selection count and capacity, removable initials chips, Manage designers control and measurement note. Preserve selection, removal and read-only behavior.
3. Implement the Designer key collection and execution choice cards with matching green headers, recorded assignee and status, and the saved sequence and timestamp. Keep pending, error and unavailable states usable. In parallel mode, assign the team card and workflow cards to separate owners with non-overlapping files. The root owner coordinates shared styling and integration.
4. Run focused team, handoff, choice and Designer workspace tests, frontend typecheck and build, and git diff --check. Inspect desktop and mobile in a browser using representative project data. Exercise focus, assignment actions, long names and both saved sequences, and verify Client presentation is unaffected.
