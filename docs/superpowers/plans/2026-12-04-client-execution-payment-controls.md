# Client Execution payment controls

Implements the [approved Execution payment controls specification](../specs/2026-12-04-client-execution-payment-controls-design.md). The frontend owns the receipt form and its scoped styles. The Initiate Project side panel supplies the field and calendar patterns.

1. Capture the current worktree status and inspect the existing receipt form, stylesheet, and focused tests before editing. Preserve the in-progress payment and signoff changes in those paths.
2. In `frontend/src/features/workflow/SignoffPaymentPanel.tsx`, use shared `Field`, `Select`, `Input`, and `FileInput` controls. Reuse the side panel's date picker. Require a date before mutation, associate feedback with the trigger, and submit the selected calendar value in the existing `paidOn` field. Clear the date after success alongside the other fields.
3. In `frontend/src/features/workflow/signoffEvidence.css`, scope layout adjustments to the receipt form. Verify the shared controls have readable labels and consistent boundaries, the calendar has room to open, and the file picker fits with a long filename at narrow widths.
4. Update the focused `SignoffPaymentPanel.test.tsx` coverage for the calendar interaction, required-date handling, the submitted date, and the successful reset. Keep the upload and existing payment checks. Run the focused payment and calendar tests, frontend typecheck and build, and `git diff --check`. Use a frontend fixture for rendered desktop and mobile checks of keyboard focus, calendar interaction, filename visibility, and successful submission feedback.

One implementation owner should handle the form and its styles because the markup and layout depend on each other. The automated checks and responsive browser checks can run independently after the edits. Acceptance requires visual parity with the side panel, accessible required-date feedback, a readable file control, and compatibility with the existing receipt submission flow.
