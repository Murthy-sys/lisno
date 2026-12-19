export const PROPOSAL_WORK_CATEGORIES = [
  "carpentry", "ceiling", "electrical", "painting", "civil", "plumbing", "design", "furniture", "other"
] as const;
export type ProposalWorkCategory = typeof PROPOSAL_WORK_CATEGORIES[number];
export interface ProposalScopeConfirmation {
  scopeFingerprint: string;
  categories: ProposalWorkCategory[];
  designWorkingDays?: number | null;
  executionWorkingDays?: number | null;
}

interface ScopeLine {
  included?: boolean;
  clientVisible?: boolean;
  roomId?: string | null;
  roomName?: string;
  catalogueId?: string;
  mainLineId?: string | null;
  revisionId?: string | null;
  quantity?: number | string;
  modeTier?: string;
  pricingMode?: string;
  dimensions?: unknown;
  uomId?: string;
  specification?: string | null;
}

// Order and price changes alone do not change what is to be built. No free-text classification.
export function proposalScopeFingerprint(lines: readonly ScopeLine[]): string {
  return JSON.stringify(lines.filter(line => line.included && line.clientVisible !== false).map(line => {
    const dimensions = line.dimensions as { length?: string; width?: string; height?: string } | null;
    return JSON.stringify([line.roomId ?? line.roomName, line.mainLineId ?? line.catalogueId, line.revisionId,
      line.uomId, line.quantity, line.modeTier, line.pricingMode, dimensions?.length, dimensions?.width,
      dimensions?.height, line.specification]);
  }).sort());
}

export function currentProposalScope(lines: readonly ScopeLine[], confirmation?: ProposalScopeConfirmation | null) {
  return confirmation && confirmation.scopeFingerprint === proposalScopeFingerprint(lines) ? confirmation : undefined;
}
