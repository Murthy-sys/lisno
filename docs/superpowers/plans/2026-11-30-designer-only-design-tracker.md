# Designer-only design tracker

Follow the [approved specification](../specs/2026-11-30-designer-only-design-tracker-design.md).

1. **Separate tracker visibility from action availability.** The frontend owner updates the shared workflow panel to show stage navigation, stage count and tracker countdown only for the authenticated Designer under existing eligibility rules. Inspect both inline and portal rendering in ProjectWorkflowProgress. For other roles, expose authorized stage actions independently of selecting a timeline stage, including actions reached through the key collection link.
2. **Clean up the Client project layout.** The same owner removes the Client timeline mount and any resulting empty space in ClientProject. Keep the Design flow container for material approvals, submitted design reviews and their deep links.
3. **Cover role-specific behavior.** A test owner can work in parallel on workflow and Client project tests. Exercise Designer views with inline and external timelines, and Client and staff views with the tracker hidden. Verify kickoff, key collection, material photo approval and design review remain reachable where authorized. Include an observer with no stage actions to check for an empty tracker container.
4. **Verify the integrated change.** Run affected frontend suites, typecheck, production build and diff check after both edits. Inspect a Designer project and a Client project at the same active stage to confirm tracker visibility and action reachability.
