/** An immutable designer attestation is separate from the Client's design approval. */
export type DesignSignoffState =
  | "awaiting_client_approval"
  | "awaiting_designer_renders"
  | "awaiting_client_signoff"
  | "awaiting_designer_signoff"
  | "signed_off"
  | "stale"
  | "source_issue";

export interface DesignSignoffSource {
  reviewRoundId: string;
  designPlanVersion: number;
  designScopeRevision: number | null;
  /** Request freshness only; changes do not by themselves invalidate old signatures. */
  designLifecycleVersion: number;
  sourceDigest: string;
  /** Current responsible assignment identity, kept separate from approved artifact identity. */
  assignmentDigest: string;
}

export interface DesignSignoffSummary {
  id: string;
  reviewRoundId: string;
  designPlanVersion: number;
  designScopeRevision: number | null;
  sourceDigest: string;
  signerId: string;
  signerName: string;
  signedAt: string;
  declarationVersion: number;
  note: string | null;
}

export interface DesignSignoffView {
  projectId: string;
  estimateId: string | null;
  state: DesignSignoffState;
  responsibleDesigner: { id: string; name: string } | null;
  source: DesignSignoffSource | null;
  clientApproval: {
    at: string;
    actorId: string;
    actorName: string | null;
    source: "client_portal" | "admin_proof" | null;
  } | null;
  /** Latest signature, including historical evidence when state is stale. */
  signoff: DesignSignoffSummary | null;
  canSignOff: boolean;
  clientSignoff?: ClientDesignSignoffSummary | null;
  /** Designer gate only. Existing quotation, permission and operation checks still apply. */
  procurementAllowed: boolean;
  blockers: Array<{ code: string; message: string }>;
}

export interface DesignSignoffCommand {
  expectedReviewRoundId: string;
  expectedDesignPlanVersion: number;
  expectedDesignLifecycleVersion: number;
  expectedSourceDigest: string;
  expectedAssignmentDigest: string;
  confirmation: true;
  note: string | null;
  idempotencyKey: string;
}

export type ClientDesignSignoffSummary = Omit<DesignSignoffSummary, "signerName" | "declarationVersion" | "note">;
export type ClientDesignSignoffView = Pick<DesignSignoffView, "projectId" | "estimateId" | "state" | "blockers"> & {
  source: Omit<DesignSignoffSource, "assignmentDigest"> | null;
  clientSignoff: ClientDesignSignoffSummary | null;
  previousClientSignoff?: ClientDesignSignoffSummary | null;
  canClientSignOff: boolean;
};
export type ClientDesignSignoffCommand = Omit<DesignSignoffCommand, "expectedAssignmentDigest" | "note">;
