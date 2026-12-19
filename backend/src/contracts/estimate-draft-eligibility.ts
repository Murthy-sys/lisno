import type { KnowledgeModeTier } from "../domain/ai-estimator-knowledge-mode-tiers.js";
import type { EstimatePricingMode } from "../domain/estimate-mode-pricing.js";

export interface DraftEligibleItem {
  mainLineId: string;
  name: string;
  basketId: string;
  subBasketId: string | null;
  revisionId: string;
  unit: string;
  decimalScale: number;
  dimensionsMandatory: boolean;
  roomIds: string[];
  choices: { modeTier: KnowledgeModeTier; pricingMode: EstimatePricingMode }[];
}

export interface EstimateDraftEligibility {
  manualUnavailable: number;
  manualAvailable: number;
  eligibleCount: number;
  excluded: { mainLineId: string; name: string; reason: string; roomId?: string }[];
  candidates: DraftEligibleItem[];
  fingerprint: string;
}
