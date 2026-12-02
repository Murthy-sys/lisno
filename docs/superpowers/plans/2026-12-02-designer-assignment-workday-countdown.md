# Show the accepted Design Workdays and countdown in the Designer workspace

[Approved specification](../specs/2026-12-02-designer-assignment-workday-countdown-design.md)

1. Trace the accepted invitation, assignment evidence, project timezone, Designer signoff and workspace read path. Define a timing response based on the verified accepted invitation. Keep existing stage timers separate.
2. Backend ownership covers freezing the accepted workday value and timing basis, exposing it through authorized workspace reads, and safely resolving supported historical assignments. Reuse the existing weekday convention. Test tentative and unavailable values, weekends and timezone, retry and reload, signoff, and isolation between projects.
3. Frontend ownership covers Total Design Workdays and Design time remaining in the workspace summary. Use server timing evidence for the live display and show paused, overdue and complete states. Preserve current stage timers. Backend and frontend can proceed in parallel once the response contract is agreed.
4. Verify the popup and accepted workspace agree. Run focused backend and frontend tests, typechecks, desktop and mobile rendered checks, and `git diff --check`. Review the integrated changes before final verification. No migration or deployment is in scope.
