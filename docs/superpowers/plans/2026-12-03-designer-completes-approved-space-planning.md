# Designer completes approved space planning

[Approved specification](../specs/2026-12-03-designer-completes-approved-space-planning-design.md)

1. Trace space-planning submission, current approved design resolution, existing completion projection, role capabilities, and signoff/release dependencies. Capture relevant target diffs.
2. In backend workflow code, expose the existing completion action to the assigned Designer after approval and enforce actor and source checks transactionally. Preserve valid Client-authored historical completion and existing deadlines, reconciliation and signoff behavior. Update status ownership and tests as needed.
3. In the Designer workspace, show the completion action and its pending prerequisites. Remove the action from the Client view while retaining design approval and signoff. Backend and frontend can proceed in parallel using the existing action ID and payload.
4. Verify upload before approval, post-approval completion by the assigned Designer, denial for Client and unassigned Designer, stale or duplicate requests, historical visibility, and existing signoff sequence. Run focused backend replica-set and frontend checks, affected builds/typechecks and git diff --check. Leave the application backend under the user's control.
