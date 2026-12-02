A# Show the accepted Design Workdays and countdown in the Designer workspace

The assignment popup displays the invitation's Design Workdays. The workspace shows the current stage timer, and the accepted assignment evidence records when the Designer accepted. It does not currently expose an overall Design countdown.

Show **Total Design Workdays** and **Design time remaining** near the top of the assigned project's Designer workspace. Use the same verified workday value and Tentative status as the accepted invitation. Capture that value and timing basis on acceptance so refreshes and later Configuration edits cannot reset or change the countdown. For older accepted assignments, derive the countdown from their recorded acceptance time and verified invitation value when available. Show an unavailable state when the accepted source does not establish a duration.

Start at the recorded acceptance timestamp. Count Monday through Friday in the project's timezone, consistent with the existing working-day convention. Pause the displayed remaining working time on weekends, resume on Monday, and show Overdue once the allowance expires. Show Design complete once Designer signoff is recorded. Keep the existing per-stage timer separate. Do not add new holiday rules or modify stage deadlines.

Use authorized project and accepted assignment identity and a server-authoritative timing basis. Verify the accepted popup value matches the workspace, including tentative values, weekend boundaries, reload, overdue and completed states, narrow layout, and isolation between projects. No migration or deployment is in scope.
