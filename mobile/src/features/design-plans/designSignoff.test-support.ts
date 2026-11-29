import type { DesignSignoffView } from "../../../../shared/projects/designSignoff";

export const pendingDesignSignoff: DesignSignoffView = {
  projectId: "project-a", estimateId: "estimate-a", state: "awaiting_designer_signoff",
  responsibleDesigner: { id: "designer-a", name: "Responsible Designer" },
  source: { reviewRoundId: "design-review-a", designPlanVersion: 3, designScopeRevision: 2,
    designLifecycleVersion: 8, sourceDigest: "approved-design-source-a", assignmentDigest: "assignment-a" },
  clientApproval: { at: "2026-11-28T05:00:00.000Z", actorId: "client-a", actorName: "Client A", source: "client_portal" },
  signoff: null, canSignOff: true, procurementAllowed: false,
  blockers: [{ code: "DESIGN_SIGNOFF_REQUIRED", message: "The responsible Designer must sign off before Procurement continues." }]
};
export const signedDesignSignoff: DesignSignoffView = {
  ...pendingDesignSignoff, state: "signed_off", procurementAllowed: true, canSignOff: false, blockers: [],
  signoff: { id: "signature-a", reviewRoundId: "design-review-a", designPlanVersion: 3, designScopeRevision: 2,
    sourceDigest: "approved-design-source-a", signerId: "designer-a", signerName: "Responsible Designer",
    signedAt: "2026-11-28T05:05:00.000Z", declarationVersion: 1, note: "Ready for sourcing" }
};
