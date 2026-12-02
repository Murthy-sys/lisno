# Remove the Designer kickoff checklist upload

[Approved specification](../specs/2026-12-03-remove-designer-kickoff-upload-design.md)

1. **Define the completion evidence.** Trace action metadata, action execution, Client Kick off, and project-status evidence. Use version-bound digital handoff completion evidence tied to the Internal Kick off event. Keep existing document metadata for legacy events and expose only the minimum completion reference to the Client.
2. **Backend slice.** Remove the file requirement for new Internal Kick off completions. Revalidate both acknowledgements transactionally, save the completion evidence, and let Client Kick off accept the current digital completion reference. Preserve legacy proof review and access. Update action blockers and project-status evidence checks to recognize both valid evidence paths. Verify stale, missing and unrelated evidence cannot satisfy either path.
3. **Frontend slice.** Remove the checklist upload and related copy from Designer Internal Kick off using the updated action contract. Show the simple Client confirmation for digital completions and keep legacy document review. Preserve all other action inputs and uploads.
4. **Integration and verification.** Run focused tests covering both evidence paths, missing acknowledgements, action states, document visibility, and project status. Exercise the changed transaction path with replica-set coverage. Run typechecks, builds, desktop/mobile rendered interaction checks, and git diff --check.

Backend and frontend can proceed in parallel once the completion and Client confirmation contract is settled. Each owns its respective source and tests. The primary agent owns contract alignment, integration and final verification.
