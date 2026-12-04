# Original render PDF review

Approved specification in [Original render PDF review](../specs/2026-12-04-original-render-pdf-review-design.md).

## Tasks and ownership

1. **Backend PDF upload and publication.** Trace and reuse the private upload, storage validation, and versioned review-round paths. Save the original render PDF as a draft without queuing extraction. Publish exactly the selected current PDF through the existing review infrastructure, binding its upload ID, digest, and version to the immutable round. Preserve publication retry and delivery tracking. Cover invalid files, failed publication, stale drafts, duplicate sends, and primary Designer authorization.
2. **Backend document review and signoff.** Use the existing authenticated document access and decision paths for whole-PDF approval and change requests. Verify exact round and PDF lineage, enforce linked Client authorization, and keep signoff gated on approval of the current PDF. Preserve pending extracted render reviews and historical records. Coordinate response types, route authorization, and OpenAPI with the frontend owner.
3. **Frontend upload and review.** In the Designer's render upload section, show the draft PDF and **Send render to client** with loading and failure feedback. In the Client's Design Flow, preview the submitted original PDF and offer **Approve** and **Request changes** for the document. Reuse existing preview, feedback, and signoff controls. Refresh affected queries after upload, send, and Client decisions. This work can run in parallel once the API contract is agreed.
4. **Integration and verification.** Check exact PDF bytes and project/version authorization using synthetic fixtures. Exercise upload, send, approve, request changes, and resubmit, including failure and retry paths. Run focused frontend and transactional backend tests, typechecks, builds, and git diff --check. The user controls application backend startup.

## Acceptance trace

- Upload saves the render draft and enables Send render to client without waiting for drawing extraction.
- The Client sees the exact submitted PDF, can approve or request changes for the full document, and cannot review a draft or superseded submission.
- Render approval gates the existing signoff sequence. Existing layout and historical render review paths remain usable.
