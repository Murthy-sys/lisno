# Review a saved draft in the Designer estimate drawer

The Add / edit estimate items drawer currently lets Designers resume a saved draft from the opening screen. Once they enter the editor, they can save the working copy or send the quotation to the Client. There is no explicit action to review the saved version from inside the editor.

## Proposed behavior

- Add a **Review saved draft** action inside the drawer once an editable Designer revision has been saved. Make it available on reopen and immediately after a successful Save draft.
- Open a read-only review in the same drawer with saved item names, rooms, quantities, rates, line totals, and the estimate total including GST. Use the saved version and existing estimate summary presentation and pricing rules.
- Keep unsaved edits in the editor. If edits are pending, indicate that the review reflects the last save. Provide a return action that restores the editor with those edits intact.
- Keep **Save draft**, **Resume draft**, **Remove**, and **Send to Client** on their existing paths. Opening the review must not save, publish, email, or change approval state.
- Use the already authorized estimate read. Scope the review to the current project and estimate. Handle unavailable or stale data explicitly.

## Acceptance

Verify an existing saved revision and a newly saved revision can be reviewed without closing the drawer. Verify the saved total and rows reflect the same persisted version, including saved removals. Verify unsaved edits survive entry and return, failed saves do not replace the reviewed version, and the review works with keyboard navigation and on a narrow screen.
