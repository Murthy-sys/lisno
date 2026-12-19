import type { EstimateBriefFields } from "./estimate-brief.js";
import type { DraftEligibleItem } from "./estimate-draft-eligibility.js";

export interface ClaudeDraftInputs {
  rooms: Array<{ roomId: string; type: string; measurements: {
    length: number | null; width: number | null; height: number | null;
    openings: Array<{ kind: "door" | "window"; width: number; height: number; count: number }>;
  }; brief: Partial<EstimateBriefFields> }>;
  brief: Partial<EstimateBriefFields>;
  budgetBand: string | null;
  budgetMin: number | null;
  budgetMax: number | null;
  tiers: string[];
  candidates: Array<Pick<DraftEligibleItem, "mainLineId" | "name" | "unit" | "decimalScale" | "roomIds" | "choices" | "dimensionsMandatory">>;
}
export type ClaudeDraftSuggestion = DraftEligibleItem["choices"][number] & {
  roomId: string; mainLineId: string; unit: string;
  basis: "manual" | "floor" | "ceiling" | "walls" | "perimeter";
  quantity: number | null; rationale: string;
};
export interface ClaudeDraftOutput {
  suggestions: ClaudeDraftSuggestion[];
  unknowns: Array<{ roomId: string; description: string; reason: string }>;
}
export interface ClaudeDraftPreview {
  inputs: ClaudeDraftInputs;
  fingerprint: string;
  available: boolean;
  reason?: string;
  planAvailable: boolean;
}
export interface ClaudeDraftJob {
  id: string;
  fingerprint: string;
  status: "generating" | "ready" | "cancelled" | "failed";
  result?: ClaudeDraftOutput;
  message?: string;
}
export interface ClaudeDraftSelection {
  index: number;
  quantity: number;
  modeTier: ClaudeDraftSuggestion["modeTier"];
  pricingMode: ClaudeDraftSuggestion["pricingMode"];
  basis: ClaudeDraftSuggestion["basis"];
}
