# Designer sign-off and handover checklist implementation

[Approved specification](../specs/2026-12-06-designer-handover-checklist-label-design.md)

1. In `DesignSignoffSection.tsx`, render the existing handover content inside the **Designer sign-off** card, before and outside the final sign-off form. Update the Designer’s checklist link, loading, and retry copy. Keep the verified no-items state free of checklist content.
2. In `MaterialSignoffSection.tsx`, support the embedded presentation with a **Handover checklist** subheading and the existing anchor. Keep Procurement’s standalone card and current API and workflow behavior.
3. Update the rendered tests to verify checklist placement, actions and sign-off readiness, and the project without a checklist. Run the focused sign-off, checklist, and Designer workspace suites, frontend typecheck, build, and `git diff --check`. Verify heading hierarchy, anchor and keyboard access.

The two component edits share a small presentation contract and should have one implementation owner. Verification can run independently once they are integrated.
