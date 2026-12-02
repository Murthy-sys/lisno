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

export function handoffAcknowledged(estimate: HandoffEstimate | null) {
  const handoff = estimate?.handoff;
  return Boolean(handoff?.salesAcknowledgement && handoff.designerAcknowledgement &&
    handoff.salesAcknowledgement.version === handoff.designerAcknowledgement.version &&
    handoff.version === handoff.salesAcknowledgement.version + 1);
}
