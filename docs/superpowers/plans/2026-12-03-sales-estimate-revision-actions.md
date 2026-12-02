# Sales estimate revision actions

[Approved specification](../specs/2026-12-03-sales-estimate-revision-actions-design.md)

1. **Confirm the contract.** Trace approved quotation identity, saved draft versions, and Sales and Designer ownership through the estimate workspace, Designer drawer, and publication service. Define the request lifecycle and capability fields together so both workspaces rely on server eligibility.
2. **Backend.** Persist an explicit Designer request for an existing-item revision against the approved quotation identity. Validate the assigned Designer and responsible Sales person from current project records. Return actionable eligibility to the two workspaces. Enforce it at draft save and submission, with version checks and atomic request consumption on submission. Keep the approved baseline and existing Designer publication path intact. Synchronize request operations with authorization and OpenAPI.
3. **Frontend.** Add the explicit request action to the existing-item flow in the Designer drawer. Hide Sales Save draft and Submit after initial Client approval and restore them when the API reports a current request. Refresh affected workspace queries after mutations. Keep quotation PDF and kickoff handoff available.
4. **Integrate and verify.** Test before and after initial approval, ordinary Designer draft saves, valid and stale requests, wrong actors and projects, duplicate submission, and approved baseline preservation. Run focused backend and frontend tests, replica-set coverage for transactional writes, typechecks and builds. Check the rendered Sales footer and Designer action, then run git diff --check.

Backend and frontend implementation can proceed in parallel once the API contract is fixed. Each owns its own source and tests. The primary agent owns the shared contract, integration, and final verification.
