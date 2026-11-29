import type { DesignSignoffView } from "../../src/contracts/design-signoff.js";

/** Explicit signed source for memory-only projection tests. */
export function signedDesignSignoffView(projectId: string, estimateId: string, reviewRoundId: string, designPlanVersion: number): DesignSignoffView {
  const at = "2026-10-01T10:00:00.000Z";
  const sourceDigest = "a".repeat(64);
  return { projectId, estimateId, state: "signed_off", responsibleDesigner: { id: "designer-a", name: "Designer A" },
    source: { reviewRoundId, designPlanVersion, designScopeRevision: null, designLifecycleVersion: 0,
      sourceDigest, assignmentDigest: "b".repeat(64) },
    clientApproval: { at, actorId: "client-a", actorName: "Client A", source: "client_portal" },
    signoff: { id: `signoff-${projectId}`, reviewRoundId, designPlanVersion, designScopeRevision: null, sourceDigest,
      signerId: "designer-a", signerName: "Designer A", signedAt: at, declarationVersion: 1, note: null },
    canSignOff: false, procurementAllowed: true, blockers: [] };
}
