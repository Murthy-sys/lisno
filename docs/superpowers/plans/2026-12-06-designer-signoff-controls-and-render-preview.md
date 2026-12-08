# Designer sign-off controls and render preview implementation plan

[Approved specification](../specs/2026-12-06-designer-signoff-controls-and-render-preview-design.md)

## 1. Set the preview contract and capture the baseline

The primary agent will review the existing diffs around Designer sign-off, the render upload component, and the authenticated render routes. Use a staff endpoint scoped to the submitted review round, `GET /design-render-rounds/:roundId/pdf`. Its success response uses the existing PDF response format. A missing, unrelated, or unauthorized round returns the existing non-disclosing result. Agree on this contract before splitting the backend and frontend work. Reproduce the disabled form and filename-only reviewed PDF with focused fixtures.

## 2. Serve the submitted render to its authorized Designer

Backend ownership covers `estimate-design.service.ts`, `estimate-designs.ts`, route-operation and OpenAPI registration, and backend tests. Reuse the current Designer estimate and project checks and the immutable submitted-round reader. Keep upload-based draft preview available. Verify that an approved or pending round returns the exact submitted bytes, including recoverable legacy records, and that unrelated Designers, mismatched projects, and missing originals cannot read the PDF. Covers acceptance criteria 2 and 3.

## 3. Restore usable sign-off and add the reviewed-file action

Frontend ownership covers `DesignSignoffSection`, its Designer workspace caller, `DesignerRenderPdfUpload`, `renderPdfApi`, and focused frontend tests. Show the current material or refresh blocker near the disabled controls, with a path to the next action. Keep the form usable during background polling while the current source and previously verified readiness still apply. Refresh the sign-off and material queries on a known conflict and handle any updated approval or assignment before another submission. Add **View render PDF** for submitted reviews using the round endpoint and the existing viewer. Preserve the draft and recovery actions. Verify readiness, load errors, background refresh, stale-source handling, and that the reviewed preview uses the round ID. Covers acceptance criteria 1–3.

Steps 2 and 3 can run in parallel after Step 1. Keep writers in their own workspaces and preserve existing edits.

## 4. Integrate and verify

Review role and file lineage checks and run the focused backend render and operation registry tests plus the frontend sign-off, material sign-off, Designer workspace, and render preview tests. Run backend and frontend typechecks and builds, `git diff --check`, and a rendered keyboard check for the blocker and PDF action using synthetic data. Report anything that could only be confirmed on the affected project separately.
