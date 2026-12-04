# Hide Production in the Designer’s execution choice

The earlier removal applied to the Client view. In `ProjectExecutionChoice.tsx`, the phase filter is conditional on `clientView`, so the Designer’s saved sequence still displays Production, as shown in the screenshot.

Apply the existing Production filter to the Designer’s execution-choice display as well. For either saved option, show the remaining phases in their original order with arrows between visible steps. Preserve the Client’s existing display and the stored choice, including its phase data and timestamp. This is a display-only change. No API, workflow stage, or database changes are needed.

Acceptance: both saved options omit the Production tile in the Designer view, the Client view continues to omit it, and existing saved choices work without re-saving. Update the Designer regression assertion that currently expects Production. No open decisions.
