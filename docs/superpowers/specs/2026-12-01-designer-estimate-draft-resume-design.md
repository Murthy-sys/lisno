# Resume saved Designer estimate changes

The Designer drawer saves the quotation draft, but its selected line and reason are held in component state. When the drawer remounts, it can return to the item picker and require another selection before Send to Client, even though the draft already includes the change.

After Save draft succeeds, keep the saved item and reason visible in the drawer. When the Designer closes and later reopens the drawer or refreshes the page, offer to resume the saved draft with its line selection, change mode and reason. Store this context with the same versioned draft save, scoped to the project and estimate. Resolve the saved line by stable identity from the current draft. For a draft saved before this change, provide a way to review and submit its existing changes with a reason, without adding the same item again.

Send to Client uses the existing complete revised quotation, PDF and approval flow. Save draft leaves the revision editable and keeps the approved project value in effect. Clear or supersede resume context when the corresponding draft is published or replaced. Preserve permissions, version checks and existing unsaved edits handling. If the stored line is no longer available, show the latest saved draft and allow review without claiming the old selection is current.

Verify add and edit paths, save and reopen, reload, saved reason, no duplicate item, later submission, stale revisions, failed saves and project isolation. No change to basket eligibility is in scope.
