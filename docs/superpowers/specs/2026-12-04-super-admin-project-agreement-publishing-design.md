# Automatically generate the Client signoff agreement

## Goal and current behavior

The current Client signoff flow requires a manually published project PDF. Generate the default agreement automatically when the current render becomes eligible for Client signoff. Reuse the existing checkbox, PDF preview, recorded acceptance, receipt and signoff flow.

## Requirements

- Keep a reusable agreement template in the repository. Use approved agreement wording and populate project-specific fields from persisted project details and the current approved estimate/design. Include the project name and ID, Client name, site details when available, and the design version and scope revision. Read any agreement amounts from the approved source.
- Save each generated PDF through the existing private agreement storage and document records. The repository contains the reusable template. Private project PDFs are stored as application artifacts.
- On the Client screen, checking the agreement acknowledgment opens the generated PDF. The Client reads it and explicitly accepts it in the preview. Record acceptance against the exact PDF and current signoff source. Keep existing receipt and final signoff requirements.
- After Client signoff, Super Admin can view or download the accepted PDF under Supporting Documents on project details with the recorded acceptance and signoff dates. Keep existing historical and manually published agreements available. An existing current approved agreement takes precedence over a generated default.
- A repeated request for the same source reuses the same document. A superseding source requires current agreement evidence while preserving earlier accepted documents. Failed generation shows a retryable status and cannot record acceptance. Use existing project permissions and authenticated document delivery.

## Dependency

No agreement PDF template was found in the repository search. Reuse approved wording if it exists in another supplied source. Otherwise the actual Terms and Conditions must be supplied before the default can be used for real Client acceptance. Use synthetic wording in verification fixtures.

## Acceptance

Two projects generate distinct PDFs from their own data. Repeated access creates no duplicate documents. The Client can open and accept the current PDF through the existing checkbox flow. Super Admin can access the exact signed-off agreement from Supporting Documents without a finance bucket. Verify stale-source, authorization, retry, and existing manual records. The user controls application backend startup.
