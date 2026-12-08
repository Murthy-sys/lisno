# Project-wide Designer handover checklist implementation

[Approved specification](../specs/2026-12-06-designer-project-material-checklist-design.md)

1. Trace the existing material sign-off batch, authorized project access, configurable questions, acknowledgment, and release checks. Use the current batch and audit history to store one project answer set and its submitted version. Add or extend only the commands needed to save and submit that answer set without material inputs. Validate the questions and uploads on the server. Acknowledgment continues to match the exact version.
2. Keep the checklist independent of manual material selection. Use approved source identities and quantities for any required downstream material review. Where a saved item template imposes additional requirements, preserve those checks and make the existing follow-up actionable. Historical item reviews, signatures, and ordering still use their existing rules. Verify that a project acknowledgment cannot authorize purchasing by itself.
3. In the Designer workspace, render one collapsed **Designer handover** expansion panel with the screenshot's checklist and the existing styling. Remove the material-type list, selection prompt, and selection count from the panel. In Procurement, render the exact submitted project answers once with the existing acknowledgment action. Preserve the separate review actions where they apply.
4. Run focused replica-set backend and rendered frontend tests for draft, submit, acknowledgment, a project without mapped materials, and a project with existing material approvals. Check authorization, stale versions, order guards, keyboard expansion, fields, and responsiveness. Run both typechecks and builds and `git diff --check`.

After the contract is defined, backend and frontend work can run in parallel with one owner per workspace. Verify the integrated workflow using isolated data.
