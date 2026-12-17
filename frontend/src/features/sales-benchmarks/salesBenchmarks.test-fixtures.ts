import type { PastDeal, SalesBenchmarks } from "./salesBenchmarksApi";

/** Every figure has enough deals behind it. */
export const fullBenchmarks: SalesBenchmarks = {
  minimumSample: 5,
  closedDeals: 14,
  stages: [
    { stage: "new_lead", wonMedianDays: 1, wonSample: 8, lostMedianDays: 3.5, lostSample: 6 },
    { stage: "contacted", wonMedianDays: 4, wonSample: 8, lostMedianDays: 9, lostSample: 6 },
    { stage: "site_visit", wonMedianDays: 4.5, wonSample: 7, lostMedianDays: null, lostSample: 3 },
    { stage: "design_meeting", wonMedianDays: null, wonSample: 4, lostMedianDays: null, lostSample: 0 },
    { stage: "estimate_in_progress", wonMedianDays: 5, wonSample: 6, lostMedianDays: 6, lostSample: 5 },
    { stage: "estimate_sent", wonMedianDays: 6, wonSample: 6, lostMedianDays: 12, lostSample: 5 },
    { stage: "negotiation", wonMedianDays: 8, wonSample: 5, lostMedianDays: null, lostSample: 2 }
  ],
  stageConversion: [
    { fromStage: "new_lead", skipped: 0, insufficient: 0, toStage: "contacted", entered: 14, advanced: 12, rate: 85.7 },
    { fromStage: "site_visit", skipped: 0, insufficient: 0, toStage: "design_meeting", entered: 4, advanced: 3, rate: null },
    { fromStage: "negotiation", skipped: 0, insufficient: 0, toStage: "won", entered: 8, advanced: 6, rate: 75 }
  ],
  bySource: [
    { key: "Instagram", closed: 8, won: 5, rate: 62.5 },
    { key: "Walk-in", closed: 2, won: 1, rate: null }
  ],
  byBudgetBand: [
    { key: "20_30l", closed: 6, won: 4, rate: 66.7 },
    { key: "legacy_band", closed: 1, won: 0, rate: null }
  ],
  averageDealValueRupees: 1250000,
  dealValueSample: 6,
  averageDaysToClose: 37,
  medianDaysToClose: 34.5,
  daysToCloseSample: 8,
  lostReasonFlags: [{ stage: "estimate_sent", lostReason: "price_too_high", count: 3 }]
};

/** Closed deals exist, but too few feed the headline figures. */
export const thinBenchmarks: SalesBenchmarks = {
  ...fullBenchmarks,
  closedDeals: 3,
  averageDealValueRupees: null,
  dealValueSample: 2,
  averageDaysToClose: null,
  medianDaysToClose: null,
  daysToCloseSample: 1,
  lostReasonFlags: []
};

export const wonDeal: PastDeal = {
  id: "deal/1",
  outcome: "won",
  source: "Instagram",
  budgetBand: "20_30l",
  propertyType: "3BHK",
  stageDates: { new_lead: "2025-01-02", site_visit: "2025-01-10" },
  closedDate: "2026-12-17",
  lostReason: null,
  dealValueRupees: 1850000,
  enteredById: "user-1",
  enteredByName: "Meera Owner",
  createdAt: "2026-12-17T04:00:00.000Z",
  updatedAt: "2026-12-17T04:00:00.000Z"
};

export const lostDeal: PastDeal = {
  id: "deal-2",
  outcome: "lost",
  source: "Customer referral",
  budgetBand: null,
  propertyType: "Villa",
  stageDates: { contacted: "2025-03-01" },
  closedDate: "2025-04-05",
  lostReason: "price_too_high",
  dealValueRupees: null,
  enteredById: "user-2",
  enteredByName: null,
  createdAt: "2026-12-16T04:00:00.000Z",
  updatedAt: "2026-12-16T04:00:00.000Z"
};
