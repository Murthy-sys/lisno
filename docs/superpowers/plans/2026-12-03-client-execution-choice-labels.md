# Client execution choice labels

[Approved specification](../specs/2026-12-03-client-execution-choice-labels-design.md)

1. In `frontend/src/features/workflow/ProjectExecutionChoice.tsx`, identify the Client role boundary and filter out Production from the displayed sequences in the options, confirmation, and saved choice. Use the existing phase identifier. Preserve the option submitted to the API and all internal sequences.
2. In `ProjectExecutionChoice.test.tsx`, verify both Client option descriptions, the confirmation, and the saved display, plus continued Designer visibility of Production.
3. Run the focused component suite, frontend typecheck, and `git diff --check`. The component and its tests are one bounded frontend slice. Verification can proceed once that slice is ready.
