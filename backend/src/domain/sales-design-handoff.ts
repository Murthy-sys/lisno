export type HandoffAnswers = Record<string, string | boolean | string[]>;
export interface HandoffAcknowledgement {
  actorId: string;
  at: string;
  version: number;
}
export interface SalesDesignHandoff {
  version: number;
  answers: HandoffAnswers;
  salesAcknowledgement: HandoffAcknowledgement | null;
  designerAcknowledgement: HandoffAcknowledgement | null;
}
export interface HandoffEstimate {
  id: string;
  leadId: string;
  projectId: string | null;
  ownerId: string | null;
  createdAt: string | null;
  handoff: SalesDesignHandoff | null;
}

export const HANDOFF_REQUIRED = "Sales and the assigned Designer must acknowledge the Sales to Design handoff before completing Internal Kick off.";

export function handoffAcknowledged(estimate: Pick<HandoffEstimate, "handoff"> | null) {
  const handoff = estimate?.handoff;
  return Boolean(handoff?.salesAcknowledgement && handoff.designerAcknowledgement &&
    handoff.salesAcknowledgement.version === handoff.designerAcknowledgement.version &&
    handoff.version === handoff.salesAcknowledgement.version + 1);
}

export interface SalesDesignHandoffTask {
  estimateId: string;
  leadId: string;
  projectId: string | null;
  projectName: string;
  clientName: string;
  version: number;
  status: "not_started" | "draft" | "awaiting_designer" | "acknowledged";
  readOnly: boolean;
}

export function handoffTaskState(handoff: SalesDesignHandoff | null, completed: boolean): Pick<SalesDesignHandoffTask, "version" | "status" | "readOnly"> {
  return {
    version: handoff?.version ?? 0,
    status: handoffAcknowledged({ handoff })
      ? "acknowledged" : handoff?.salesAcknowledgement ? "awaiting_designer" : handoff ? "draft" : "not_started",
    readOnly: completed || Boolean(handoff?.salesAcknowledgement)
  };
}
