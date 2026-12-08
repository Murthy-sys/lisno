# Remove the Client key collection checklist

Specification [Client key collection checklist](../specs/2026-12-05-client-key-collection-checklist-design.md).

1. In `frontend/src/features/workflow/ClientDesignerCard.tsx`, remove the **Before key collection** section, its blocker list, and its deadline note. Remove the associated selectors in `clientDesignerCard.css`. Keep the existing card identity, scheduling slot, due date, and timer.
2. In `frontend/src/features/workflow/DesignerHandoff.test.tsx`, update the Client tests for both scheduling states. Keep fixtures with actual blockers, assert that the checklist and note are absent, and retain checks for the schedule form and due date. Retain the staff blocker assertion. These test edits can run in parallel with the component and stylesheet edits.
3. After both edits are integrated, run `npm test -- src/features/workflow/DesignerHandoff.test.tsx` and `npm run typecheck` in `frontend/`. Run `git diff --check` at the repository root. The focused tests render the Client card before and after scheduling and check the staff view against the same blocker data.
