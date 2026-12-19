import type { LeadBudgetBand, LeadFloorPlanSummary } from "./project-initiation.js";

export const ESTIMATE_BRIEF_TEXT_FIELDS = ["requirements", "designBrief", "preferences", "inclusions", "exclusions", "constraints", "notes"] as const;
export const ESTIMATE_BRIEF_FIELD_LIMIT = 4000;
export const ESTIMATE_ROOM_BRIEF_FIELD_LIMIT = 1000;

export type EstimateBriefFields = Record<typeof ESTIMATE_BRIEF_TEXT_FIELDS[number], string>;
export interface EstimateBrief extends EstimateBriefFields {
  estimateId: string;
  estimateVersion: number;
  version: number;
  scopeFingerprint: string;
  updatedAt: string | null;
  updatedBy: string | null;
  rooms: Array<EstimateBriefFields & { roomId: string; roomName: string; typeId: string | null }>;
  floorPlan: LeadFloorPlanSummary | null;
  budgetBand: LeadBudgetBand | null;
  budgetMin: number | null;
  budgetMax: number | null;
  tiers: string[];
  clientRequests: Array<{
    id: string;
    version: number;
    roomId: string | null;
    mainBasketId: string;
    mainLineId: string | null;
    text: string;
    status: "open" | "included";
  }>;
}

export interface UpdateEstimateBrief extends EstimateBriefFields {
  expectedEstimateVersion: number;
  expectedVersion: number;
  scopeFingerprint: string;
  rooms: Array<EstimateBriefFields & { roomId: string }>;
}
