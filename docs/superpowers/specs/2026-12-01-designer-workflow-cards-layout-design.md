# Designer workflow cards

Update the Design Team, Key collection appointment and Execution choice sections on the Designer screen to follow image 1. Image 2 shows the current stacked text layout. DesignTeamPicker owns assignment management. ProjectWorkflowPanel renders the Designer handoff and ProjectExecutionChoice for the appointment and saved execution sequence.

- Design Team uses a pale green header, a selected-count summary, removable designer chips with initials, a Manage designers action and the onsite measurement note. Use the actual assignment count and limit. Retain primary designer information where needed and preserve assignment permissions and removal behavior.
- Key collection appointment uses a matching header and pairs the assigned designer with the recorded status. Use “Assigned to you” only when the assignee is the signed-in Designer. Keep scheduling and other actions available in their existing states.
- Execution choice displays the saved phases in order using labelled tiles and directional separators. Show the saved badge and recorded timestamp only when a choice exists. Preserve the current waiting and error states and the Client's exclusive ability to choose.

Use consistent card spacing, borders, typography and green icon accents. Let labels, chips and phases wrap or stack on mobile. Scope the change to Designer presentation and reuse existing data and handlers. Verify empty, read-only, pending and completed states, both saved execution sequences, long names, keyboard focus, team management and desktop and mobile rendering. No changes to permissions, API contracts or workflow rules are required.
