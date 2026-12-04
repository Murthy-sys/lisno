# Hide Production in the Designer’s execution choice

[Approved specification](../specs/2026-12-03-designer-execution-choice-production-design.md)

1. Frontend owner updates the display filter in `ProjectExecutionChoice.tsx` to omit Production from the saved Designer sequence. Preserve the order of the other phases, the saved timestamp, and the Client display.
2. Update the Designer regression expectation in `ProjectWorkflowPanel.test.tsx`. Verify the remaining stage labels and absence of Production. Retain the existing Client tests for both options. The regression test update can proceed independently of the component edit.
3. After integration, run `npm test -- ProjectExecutionChoice ProjectWorkflowPanel` from `frontend/`, frontend typecheck, and `git diff --check`. Keep verification independent of the running backend.
