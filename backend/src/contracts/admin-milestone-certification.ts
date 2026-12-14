export type CertificationSlot = "program_manager" | "designer" | "procurement" | "finance_head";
export interface AdminMilestoneCertification {
  requestId: string; projectId: string; orderId: string; orderRevisionId: string; milestoneId: string;
  certificationId: string | null; version: number; generation: number;
  sourceToken: string | null; currentSourceToken: string | null; sourceAvailable: boolean;
  status: "not_requested" | "requested" | "partially_certified" | "certified" | "rejected" | "source_changed" | "unavailable";
  slots: Array<{ slot: CertificationSlot; label: string; assigneeId: string | null; assignmentIssue: string | null;
    decision: { actorId: string; outcome: "certify" | "reject"; reason: string; at: string; authority: "assigned_reviewer" | "super_admin_override" } | null; canCertify: boolean }>;
  canCreate: boolean; canReconcile: boolean; blockers: Array<{ code: string; message: string }>;
  history: Array<{ generation: number; sourceToken: string; status: string; reason: string; actorId: string; at: string }>;
}
