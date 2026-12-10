/** Common configured reference. Vendor quotations and approved customer amounts are separate. */
export interface ProcurementBiddingBaseReady {
  state: "ready";
  version: 1;
  mode: "sub_vendor" | "in_house";
  sourceKind: "configuration" | "designer_approved_base";
  unitRatePaise: number;
  totalPaise: number;
  currency: "INR";
  quantity: string;
  uomCode: string;
  provenance: {
    sourceLineItemKey: string;
    mainLineId: string;
    revisionId: string;
    revisionDigest: string;
    modeDecisionId: string;
    modeDecisionVersion: number;
    designerDecisionId?: string;
    configurationScope?: "default";
    breakdownVisibility?: "visible" | "hidden";
    components: Array<{ componentId?: string; kind: "labour" | "material" | "unit"; baseRatePaise: number }>;
  };
}
export type ProcurementBiddingBase = ProcurementBiddingBaseReady | {
  state: "unavailable";
  code: string;
  message: string;
};

/** Explicit allowlist: do not return private provenance or component costs to vendors. */
export type PublicProcurementBiddingBase = Pick<ProcurementBiddingBaseReady,
  "version" | "mode" | "unitRatePaise" | "totalPaise" | "currency" | "quantity" | "uomCode">;

export function publicProcurementBiddingBase(reference: ProcurementBiddingBaseReady): PublicProcurementBiddingBase {
  const { version, mode, unitRatePaise, totalPaise, currency, quantity, uomCode } = reference;
  return { version, mode, unitRatePaise, totalPaise, currency, quantity, uomCode };
}
