# Client Kick off checklist scroll

[Approved specification](../specs/2026-12-03-client-kickoff-checklist-scroll-design.md)

1. In the checklist component and its scoped CSS, bound the five-section field area by viewport height. Give it a labelled, keyboard-focusable scroll region and contain vertical scroll chaining. Keep the project details, feedback and actions outside the region.
2. Verify the existing workflow tests and frontend typecheck. Inspect the scroll boundary on desktop and mobile, including keyboard access and the last field. Run git diff --check.

One owner handles the component and CSS. Tests and browser verification can run independently after the edit.
