# Client decisions in the render PDF preview

Approved specification in [Client decisions in the render PDF preview](../specs/2026-12-04-render-pdf-preview-decisions-design.md).

1. Trace the pending render link to ClientRenderPdfReview and the shared PDF viewer. Keep the link pointed at the current document review and make the preview action easy to find there.
2. Add a scoped way to render decision controls in the PDF dialog around the original document. Move the existing versioned Approve and Request changes actions, note field, and feedback into that dialog. Verify readiness and existing layout blockers, loading and error states, and read-only outcomes. Reuse current mutation guards and query refresh.
3. Verify rendering for a pending PDF, approval and change-request interactions, multiple layouts pending, unavailable or stale PDFs, mobile fit, and keyboard navigation. Run focused tests, frontend typecheck, build, and git diff --check. Use an already-running local app only if the required session is available. The user controls backend startup.

The frontend writer owns the dialog and render review wiring. An independent read-only trace of navigation and existing regressions can run in parallel. The primary agent integrates and verifies the result.
