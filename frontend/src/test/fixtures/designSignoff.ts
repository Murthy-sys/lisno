import type { DesignSignoffView } from "../../../../shared/projects/designSignoff";

/** Explicit signed source for positive workflow fixtures; negative tests override the gate. */
export function designSignoffFixture(projectId = "project-1", overrides: Partial<DesignSignoffView> = {}): DesignSignoffView {
  return {
    projectId, estimateId: "estimate-1", state: "signed_off",
    responsibleDesigner: { id: "designer-1", name: "Assigned Designer" },
    source: { reviewRoundId: "design-round-1", designPlanVersion: 1, designScopeRevision: 1,
      designLifecycleVersion: 2, sourceDigest: "a".repeat(64), assignmentDigest: "b".repeat(64) },
    clientApproval: { at: "2026-11-28T08:00:00.000Z", actorId: "client-1", actorName: "Project Client", source: "client_portal" },
    signoff: { id: "signoff-1", reviewRoundId: "design-round-1", designPlanVersion: 1, designScopeRevision: 1,
      sourceDigest: "a".repeat(64), signerId: "designer-1", signerName: "Assigned Designer", signedAt: "2026-11-28T09:00:00.000Z", declarationVersion: 1, note: null },
    canSignOff: false, procurementAllowed: true, blockers: [], ...overrides
  };
}
