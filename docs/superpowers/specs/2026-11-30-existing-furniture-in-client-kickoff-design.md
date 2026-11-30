# Existing furniture in Client kickoff

## Goal and current behavior

Move existing furniture collection into the Client kickoff screen on the web. ProjectWorkflowPanel currently gives the Designer a separate furniture stage in ProjectWorkflowProgress and can render a separate furniture action section for the Client. WorkflowStageActions uses the furniture stage to load the appropriate controls for the project’s workflow version.

## Interaction

Remove the separate furniture tab from project workflow navigation. Inside Client kickoff, show one collapsed, keyboard-accessible panel titled **Existing furniture**. Opening it shows the existing furniture information and the actions available to the signed-in person. Use the existing expansion control styling. Keep the rest of the kickoff screen as it is.

## Behavior and compatibility

This is a change to where people work. Keep using the original furniture stage ID, version and permissions when displaying records or submitting actions. Preserve the current request, Client response, assistance, room dimensions, evidence, review and approval flows wherever supported. Existing workflow prerequisites still determine when each action becomes available. Furniture collection does not become a new condition for completing kickoff.

A project whose current work is furniture must open at Client kickoff with a reachable furniture panel. The Client must also be able to reach the panel after kickoff is complete when furniture work becomes eligible. Resolve existing furniture navigation targets to this panel. Keep saved history, timing, evidence and in-progress projects intact. Scope is the web project workflow presentation. No API, schema or migration is required.

## Acceptance

- On Designer and Client screens, furniture appears once inside Client kickoff. The Designer tracker has no separate furniture tab and the Client has no separate furniture action section.
- A user can expand the panel with a pointer or keyboard, distinguish its open and closed states, and reach the controls available to their role.
- Verify both a current project and an older workflow. A furniture action submits against the furniture stage and refreshes the panel. A completed kickoff still provides access to pending furniture work and previously recorded details.
- Verify a project currently at the furniture stage, a project awaiting prerequisites, and read-only access. Preserve other stage navigation, the execution choice and material selections.

The assumption is that moving the controls changes their location only. No outstanding product decisions.
