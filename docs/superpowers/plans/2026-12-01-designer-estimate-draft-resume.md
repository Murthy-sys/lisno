# Resume saved Designer estimate changes

[Approved specification](../specs/2026-12-01-designer-estimate-draft-resume-design.md)

1. Trace the Designer drawer's selection, reason and save response through the versioned estimate draft contract. Identify the stable line identity for configured and older lines and where publication ends the resumable draft.
2. The backend owner adds optional draft resume context to the existing scoped save and read paths. Validate the selected line against the saved draft, persist the context atomically with the expected version, and prevent stale context from appearing after publication or replacement. Preserve compatibility with older drafts and other estimate entry points.
3. The frontend owner keeps the saved item selected after Save draft and adds Resume draft on reopen or reload. Restore mode, reason and line from the verified draft response. Provide a review path for older drafts or a missing saved line, using the existing send and approval flow. Preserve the unsaved-change guard and display save conflicts without losing local edits.
4. In parallel mode, backend and frontend owners agree on the draft context contract before independently editing their files. The root owner integrates and checks the result against the approved specification.
5. Verify Add and Edit, save and reopen, reload, retry and stale saves, legacy drafts, publication cleanup, later submission without duplicate lines, and isolation across two projects. Run focused frontend and backend tests, applicable replica-set integration, typechecks, builds, browser checks and git diff --check.
