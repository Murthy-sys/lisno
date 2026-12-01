# Client Material Selection layout

[Approved specification](../specs/2026-12-01-client-material-selection-layout-design.md)

1. Trace the client disclosure from Design Flow through ProjectMaterialSelectionsPanel and MaterialSelectionDetail. Identify the recorded labels, photos, revisions and approval states available for each row.
2. The frontend owner implements the client-scoped header, Main Line context, revision disclosure and responsive option cards. Reuse the existing image preview, radio selection and approval handlers. Render historical approvals from their recorded evidence and preserve Designer behavior.
3. In parallel, the test owner covers pending, no-options, approved and mixed-revision states. Verify disclosure and photo preview keyboard controls, read-only history and approval of a single current option.
4. Run the focused tests, frontend typecheck, production build and git diff --check. Compare desktop and mobile rendering with the reference, including long names, missing images, and focus behavior. Report any interactions verified only through fixtures.
