# Design: show Material selection items directly

Date: 2026-11-30
Status: Approved and implemented in Mode A on 2026-11-30. Verification recorded in the [task plan](../plans/2026-11-30-direct-design-selection-items.md).

## Goal

Show physical-sample selection items directly in the Designer's existing Material selections area. Remove their duplicate Design requirements row, navigation button, and note/deferral form shown in the user's screenshot.

## Current behavior and evidence

- `ProjectWorkflowPanel.tsx` renders `ProjectDesignRequirementsPanel` and `ProjectMaterialSelectionsPanel` consecutively.
- A physical-sample requirement linked by `materialSelectionId` therefore appears twice: once as a generic requirement and once as the actual two-option Material selection task.
- The generic row offers a link to the selection and a deferral form. The Material selection area already owns saved material choices, Designer image uploads, publication, Client choice, and revision history.
- The generic panel also serves other requirements: Client finish approval, critical Designer checklists, PO approval, and stock checks. Removing that whole component unconditionally would remove unrelated functionality.

## Requested behavior

1. Omit rows with a `materialSelectionId` from the generic Design requirements presentation. Use the stable link field, never item names, to identify duplication.
2. When a successful response contains only these linked selection rows, hide the generic Design requirements panel entirely. The screenshot's extra heading, Physical Selection Sheet, duplicate item, Open material selection link, and note/deferral form disappear.
3. Keep the actual Material selections section visible at Client kickoff. The Designer opens an item there, chooses two saved materials from that Main Line, uploads images, and sends the options to the Client. Preserve current eligibility and all existing Material actions/history.
4. If unrelated requirements remain, show those requirements and their existing permitted actions. Preserve unlinked legacy physical-sample requirements rather than hiding tasks with no replacement.
5. Do not infer a new blocker count from filtered rows. Where unrelated requirements remain, retain the backend's project-wide blocker list with a clear “Project submission checks” label that explains it also includes Material selections. Do not parse blocker text to identify items. When the duplicate-only panel is hidden, the Material selection task remains the visible pending work; submission enforcement and its error messages remain unchanged.
6. Keep loading, denied/error, and retry handling explicit. Do not hide a failed fetch as though there were no requirements. Preserve outstanding mutation error/retry feedback if a refresh changes which entries are visible.

## Scope, invariants, and non-goals

Frontend presentation and focused regression tests only, primarily `ProjectDesignRequirementsPanel.tsx` and its tests, with workflow integration checks. Keep current scoped styling for unrelated requirements.

No API, Configuration flag, assignment, approval, price, upload, deadline, or submission-rule changes. The Designer does not gain authority to approve the Client's choice. Existing deferral records and backend behavior are preserved; the duplicate form is removed from this path. No replacement deferral form is added to Material selections.

No backend restart, dependencies, migration, deletion of history, deployment, or unrelated screen redesign. Preserve all current uncommitted work.

## Assumptions and risks

- The user's correction concerns duplicate physical-sample tasks, not every other checklist on the Design screen.
- Existing two-flag eligibility remains: Selection needed and physical sample approval are Yes.
- Source/Configuration problems must continue to appear through the relevant Material section and existing submission errors. Mixed projects retain project-wide submission checks.
- This presentation correction supersedes the prior UI spec's decision to prominently display the duplicate Material link and deferral area for linked items.

## Acceptance criteria

1. A project with only linked physical-sample requirements shows its Material selection items once, without the screenshot's duplicate panel/form.
2. A mixed project retains unrelated checklist rows, their actions, and clearly labelled project-wide checks.
3. A legacy unlinked requirement is still reachable; loading/errors are not mistaken for empty data.
4. Designer two-option preparation, images, Client single choice, revisions, and backend gates retain their behavior.
5. Focused panel/workflow/Material rendered tests, frontend typecheck/build, desktop/mobile browser inspection with synthetic data, and `git diff --check` pass. No full backend suite is needed for this presentation-only change.

No unresolved product decision requires clarification before planning.
