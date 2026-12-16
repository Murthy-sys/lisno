import type { LeadLostReason } from "../../../../shared/leads/leadFollowUp";
import type { HistoricalDealOutcome, SalesBenchmarks, ScoredLeadStage } from "../../../../shared/leads/leadHealth";
import type { LeadBudgetBand } from "../../../../shared/projects/projectInitiation";
import { apiClient } from "../../api/client";

export type { SalesBenchmarks };

/** A past deal as the API returns it: whole rupees, never paise. */
export interface PastDeal {
  id: string;
  outcome: HistoricalDealOutcome;
  source: string;
  budgetBand: LeadBudgetBand | null;
  propertyType: string;
  /** Asia/Kolkata calendar dates (YYYY-MM-DD), keyed by the stage the deal entered. */
  stageDates: Partial<Record<ScoredLeadStage, string>>;
  closedDate: string;
  lostReason: LeadLostReason | null;
  dealValueRupees: number | null;
  enteredById: string;
  enteredByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PastDealInput {
  outcome: HistoricalDealOutcome;
  source: string;
  propertyType: string;
  budgetBand: LeadBudgetBand | null;
  stageDates: Partial<Record<ScoredLeadStage, string>>;
  closedDate: string;
  lostReason: LeadLostReason | null;
  /** Whole rupees; the server converts to paise. */
  dealValueRupees: number | null;
}

export const salesBenchmarkKeys = {
  all: ["sales-benchmarks"] as const,
  figures: () => [...salesBenchmarkKeys.all, "figures"] as const,
  pastDeals: () => [...salesBenchmarkKeys.all, "past-deals"] as const
};

const quiet = { showGlobalLoader: false } as const;

export const getSalesBenchmarks = (signal?: AbortSignal) =>
  apiClient.get<SalesBenchmarks>("/sales-benchmarks", { ...quiet, signal });
export const getPastDeals = (signal?: AbortSignal) =>
  apiClient.get<{ items: PastDeal[] }>("/historical-deals", { ...quiet, signal });
export const createPastDeal = (input: PastDealInput) =>
  apiClient.post<PastDeal>("/historical-deals", input);
export const updatePastDeal = (id: string, input: PastDealInput) =>
  apiClient.patch<PastDeal>(`/historical-deals/${encodeURIComponent(id)}`, input);
export const deletePastDeal = (id: string) =>
  apiClient.delete<{ deleted: true }>(`/historical-deals/${encodeURIComponent(id)}`);
