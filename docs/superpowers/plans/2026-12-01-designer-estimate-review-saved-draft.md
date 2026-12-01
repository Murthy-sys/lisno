# Review a saved draft in the Designer estimate drawer

Source: [Approved specification](../specs/2026-12-01-designer-estimate-review-saved-draft-design.md).

1. **Resolve the saved view.** Trace the authorized estimate query, saved-version state, draft publication capabilities, and post-save cache update. Find the existing estimate summary and money formatters suited to a read-only view. Check eligibility on initial load, resume, successful save, stale data, and a closed revision.
2. **Add the review action and view.** Work in the Designer estimate drawer or its embedded estimate workspace. Read the saved snapshot and show its persisted values using existing summary UI. Keep the editor mounted so switching views preserves local edits. Provide accessible focus on entry and return and a clear saved-version label. Keep review navigation separate from mutation callbacks.
3. **Verify and integrate.** Cover existing drafts, save then review, saved removals, unsaved edits, failed saves, stale state, and no network mutation on review. Source and focused interaction tests can be owned independently once the action and view contract is set. Run frontend typecheck, build, focused tests, desktop and mobile interaction checks, and `git diff --check`. If executing in Mode A, review the integrated work before final verification.
