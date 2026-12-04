# Original render PDF review

## Goal and evidence

The assigned Designer uploads a render PDF and sends it from the render upload section. The Client opens and reviews the original PDF as a single document. Currently the render upload UI shares the drawing submission path in EstimateDesignUploads, and the review service prepares a versioned package from selected drawing revisions and generated plan documents.

## Workflow

1. In Upload renders, accept a PDF and show its filename and preview once the upload is saved. Enable **Send render to client** when a valid current render PDF is ready and the existing submission prerequisites are met. Upload saves a draft. Only sending publishes it for Client review.
2. Preserve and serve the original PDF bytes. Skip drawing extraction, OCR, page verification, and regenerated PDFs for new render uploads. Keep the 2D and 3D layout paths intact.
3. In Client Design Flow, show the submitted render PDF in the existing document viewer or equivalent authenticated PDF preview. Provide **Approve** and **Request changes** for the whole submitted document. Reuse the existing feedback entry and revision flow. A replacement PDF stays private until sent.
4. Render approval completes document review and makes the existing Client signoff flow available subject to its prerequisites. Client signoff remains the final Client design approval.

## Contract and compatibility

Use the existing private upload and immutable review-round infrastructure. Bind the decision to the exact submitted render PDF and version, using stable IDs and stored integrity metadata. Preserve existing authorization, publication delivery and retries, and historical review records. A pending extracted render round remains reviewable through its existing path. A new or revised render sent through the new path uses original PDF review. Assume one current render PDF per submission. No live migration is required.

## Acceptance

- A valid uploaded render PDF enables the Designer's **Send render to client** action without depending on extracted drawings. Failed uploads and stale versions cannot be sent.
- The linked Client can open the exact original PDF and approve or request changes once per current submission. Unauthorized users and stale decisions are rejected.
- A request for changes returns the task to the Designer and keeps final signoff gated until the revised render PDF passes review. Existing Client and Designer signoff sequencing remains in force.
- Verify PDF byte identity, role and version boundaries, retry behavior, and rendered controls. The user controls application backend startup.
