# Automatically generate the Client signoff agreement

Approved specification in [Automatically generate the Client signoff agreement](../specs/2026-12-04-super-admin-project-agreement-publishing-design.md).

## Tasks

1. **Backend template and PDF generation.** Reuse the existing PDF tooling and agreement storage. Keep the reusable template in the repo and supply project fields from the authoritative signoff source. Use approved wording supplied by Lisno. While that wording is pending, implement the template integration and verify with synthetic test wording, with no default marked available for real Client acceptance.
2. **Backend agreement lifecycle.** Generate or reuse a private agreement once per current signoff source. Preserve explicitly published agreements, acceptance history, and authorization. Protect concurrent generation, retry failures safely, and bind acceptance and final signoff to the current PDF digest. Expose the exact accepted document and dates for authorized Super Admin project detail.
3. **Frontend Client and Super Admin.** Reuse the checkbox and preview acceptance controls. Show generation, retry, and missing-template states. Add the signed-off agreement to Supporting Documents on Super Admin project detail, independently of finance budget creation. Retain existing receipt and signoff gates. Implement in parallel once the response contract is agreed.
4. **Integration and verification.** Test two projects, PDF data and byte lineage, repeated and concurrent generation, stale source, historical documents, permission boundaries, acceptance, and signed-off download. Run transactional Mongo and rendered frontend checks, normal typechecks and builds, and git diff --check. The user controls application backend startup.

## Ownership

Backend owns the template integration, generation, and agreement records. Frontend owns Client and Super Admin presentation. The primary agent coordinates the contract and verifies the integrated result.
