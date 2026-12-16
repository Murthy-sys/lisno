import { describe, expect, it } from "vitest";

import {
  closedDealFromHistorical, closedDealFromLead, computeSalesBenchmarks, leadBenchmarkComparison, median, suggestLeadNextStep,
  wonStageMedians, type ClosedDealFacts
} from "../src/domain/lead-benchmarks.js";

const at = (india: string) => new Date(`${india}+05:30`);
const iso = (india: string) => at(india).toISOString();
const deal = (outcome: "won" | "lost", stageDays: ClosedDealFacts["stageDays"], extra: Partial<ClosedDealFacts> = {}): ClosedDealFacts =>
  ({ outcome, source: "Instagram", budgetBand: "20_30l", stageDays, lostAtStage: null, lostReason: null, daysToClose: null, dealValuePaise: null, ...extra });

describe("closed deal facts", () => {
  it("reads stage time, loss point and days to close from a lead's transitions", () => {
    const transitions = [
      { fromStage: null, toStage: "new_lead" as const, occurredAt: iso("2026-11-01T10:00:00") },
      { fromStage: "new_lead" as const, toStage: "site_visit" as const, occurredAt: iso("2026-11-03T10:00:00") },
      { fromStage: "site_visit" as const, toStage: "nurture" as const, occurredAt: iso("2026-11-07T10:00:00") },
      { fromStage: "nurture" as const, toStage: "site_visit" as const, occurredAt: iso("2026-11-17T10:00:00") },
      { fromStage: "site_visit" as const, toStage: "won" as const, occurredAt: iso("2026-11-18T22:00:00") }
    ];
    const won = closedDealFromLead({ lead: { stage: "won", source: "Website", budgetBand: "15_20l", createdAt: iso("2026-11-01T10:00:00") }, transitions, dealValuePaise: 1_250_000_00 });
    // Site visit twice: 4 days + 1.5 days. Nurture time is not a pipeline stage.
    expect(won).toEqual({ outcome: "won", source: "Website", budgetBand: "15_20l", stageDays: { new_lead: 2, site_visit: 5.5 },
      lostAtStage: null, lostReason: null, daysToClose: 17.5, dealValuePaise: 1_250_000_00 });
    const lost = closedDealFromLead({ lead: { stage: "lost", source: "Website", lostReason: "price_too_high", createdAt: iso("2026-11-01T10:00:00") },
      transitions: [...transitions.slice(0, 2), { fromStage: "site_visit", toStage: "lost", occurredAt: iso("2026-11-09T10:00:00") }], dealValuePaise: 5 });
    expect(lost).toMatchObject({ outcome: "lost", stageDays: { new_lead: 2, site_visit: 6 }, lostAtStage: "site_visit", lostReason: "price_too_high", daysToClose: null, dealValuePaise: null });
    expect(closedDealFromLead({ lead: { stage: "negotiation", source: "x", createdAt: iso("2026-11-01T10:00:00") }, transitions })).toBeNull();
    expect(closedDealFromLead({ lead: { stage: "won", source: "x", createdAt: iso("2026-11-01T10:00:00") }, transitions: [] })).toBeNull();
  });

  it("reads the same facts from a hand-entered past deal", () => {
    const facts = closedDealFromHistorical({ outcome: "lost", source: "Walk-in", budgetBand: null,
      stageDates: { new_lead: "2026-06-01", site_visit: "2026-06-04", estimate_sent: "2026-06-10" }, closedDate: "2026-06-22", lostReason: "chose_competitor", dealValuePaise: 99 });
    expect(facts).toEqual({ outcome: "lost", source: "Walk-in", budgetBand: null, stageDays: { new_lead: 3, site_visit: 6, estimate_sent: 12 },
      lostAtStage: "estimate_sent", lostReason: "chose_competitor", daysToClose: null, dealValuePaise: null });
    expect(closedDealFromHistorical({ outcome: "won", source: "Walk-in", budgetBand: "30_50l", stageDates: { contacted: "2026-06-02" }, closedDate: "2026-06-30",
      lostReason: null, dealValuePaise: 3_000_000_00 })).toMatchObject({ stageDays: { contacted: 28 }, daysToClose: 28, dealValuePaise: 3_000_000_00 });
  });
});

describe("sales benchmarks", () => {
  it("takes medians", () => {
    expect(median([])).toBeNull();
    expect(median([7])).toBe(7);
    expect(median([9, 1, 5])).toBe(5);
    expect(median([1, 2, 10, 20])).toBe(6);
  });

  // Five won and three lost deals with unequal times, so a won/lost mix-up cannot pass.
  const won = [2, 3, 4, 6, 10].map((days, index) => deal("won", { new_lead: 1, site_visit: days, negotiation: 4 },
    { daysToClose: 20 + index * 2, dealValuePaise: (10 + index) * 100_000_00, source: index < 3 ? "Instagram" : "Customer referral" }));
  const lost = [9, 12, 15].map((days) => deal("lost", { new_lead: 2, site_visit: days }, { lostAtStage: "site_visit", lostReason: "price_too_high", budgetBand: "10_15l" }));
  const all = [...won, ...lost];

  it("shows a figure only from five deals and keeps won and lost apart", () => {
    const result = computeSalesBenchmarks(all);
    const siteVisit = result.stages.find((row) => row.stage === "site_visit")!;
    expect(siteVisit).toEqual({ stage: "site_visit", wonMedianDays: 4, wonSample: 5, lostMedianDays: null, lostSample: 3 });
    expect(result.stages.find((row) => row.stage === "contacted")).toEqual({ stage: "contacted", wonMedianDays: null, wonSample: 0, lostMedianDays: null, lostSample: 0 });
    expect(result).toMatchObject({ closedDeals: 8, minimumSample: 5, medianDaysToClose: 24, daysToCloseSample: 5, averageDealValueRupees: 1_200_000, dealValueSample: 5 });
    expect(computeSalesBenchmarks(all, 3).stages.find((row) => row.stage === "site_visit")).toMatchObject({ lostMedianDays: 12 });
    expect(computeSalesBenchmarks(won.slice(0, 4))).toMatchObject({ medianDaysToClose: null, averageDealValueRupees: null, dealValueSample: 4 });
  });

  it("computes conversion along the pipeline, by source and by budget band", () => {
    const result = computeSalesBenchmarks(all);
    // All eight entered New lead and reached a later stage; of eight in Site visit only the five won went on.
    expect(result.stageConversion.find((row) => row.fromStage === "new_lead")).toEqual({ fromStage: "new_lead", toStage: "contacted", entered: 8, advanced: 8, rate: 100 });
    expect(result.stageConversion.find((row) => row.fromStage === "site_visit")).toMatchObject({ entered: 8, advanced: 5, rate: 62.5 });
    expect(result.stageConversion.find((row) => row.fromStage === "negotiation")).toMatchObject({ entered: 5, advanced: 5, rate: 100 });
    expect(result.bySource).toEqual([
      { key: "Customer referral", closed: 2, won: 2, rate: null },
      { key: "Instagram", closed: 6, won: 3, rate: 50 }
    ]);
    expect(result.byBudgetBand).toEqual([{ key: "10_15l", closed: 3, won: 0, rate: null }, { key: "20_30l", closed: 5, won: 5, rate: 100 }]);
  });

  it("flags a lost reason at three at one stage, not at two", () => {
    expect(computeSalesBenchmarks(all).lostReasonFlags).toEqual([{ stage: "site_visit", lostReason: "price_too_high", count: 3 }]);
    expect(computeSalesBenchmarks([...won, ...lost.slice(0, 2)]).lostReasonFlags).toEqual([]);
    const elsewhere = deal("lost", { estimate_sent: 3 }, { lostAtStage: "estimate_sent", lostReason: "price_too_high" });
    expect(computeSalesBenchmarks([...won, ...lost.slice(0, 2), elsewhere]).lostReasonFlags).toEqual([]);
  });

  it("gives the score its won medians with their sample sizes", () => {
    expect(wonStageMedians(all)).toEqual({ new_lead: { medianDays: 1, sample: 5 }, site_visit: { medianDays: 4, sample: 5 }, negotiation: { medianDays: 4, sample: 5 } });
  });

  it("suggests the first matching next step", () => {
    const now = at("2026-12-16T12:00:00");
    const none = { activities: [], now, stageEnteredAt: iso("2026-12-01T12:00:00") };
    expect(suggestLeadNextStep({ ...none, stage: "site_visit", daysInStage: 8, siteVisitWonMedianDays: 4 })).toBe("site_visit_stalled");
    expect(suggestLeadNextStep({ ...none, stage: "site_visit", daysInStage: 7, siteVisitWonMedianDays: 4 })).toBeNull();
    expect(suggestLeadNextStep({ ...none, stage: "site_visit", daysInStage: 30, siteVisitWonMedianDays: null })).toBeNull();
    expect(suggestLeadNextStep({ ...none, stage: "estimate_sent", daysInStage: 15, siteVisitWonMedianDays: 4 })).toBe("estimate_no_reply");
    const heard = [{ type: "call" as const, outcome: "reached" as const, occurredAt: iso("2026-12-13T12:00:00") }];
    expect(suggestLeadNextStep({ ...none, stage: "estimate_sent", daysInStage: 15, siteVisitWonMedianDays: 4, activities: heard })).toBeNull();
    const unanswered = [{ type: "call" as const, outcome: "no_answer" as const, occurredAt: iso("2026-12-15T12:00:00") }];
    expect(suggestLeadNextStep({ ...none, stage: "estimate_sent", daysInStage: 15, siteVisitWonMedianDays: 4, activities: unanswered })).toBe("estimate_no_reply");
    expect(suggestLeadNextStep({ ...none, stage: "negotiation", daysInStage: 11, siteVisitWonMedianDays: 4 })).toBe("negotiation_long");
    expect(suggestLeadNextStep({ ...none, stage: "negotiation", daysInStage: 10, siteVisitWonMedianDays: 4 })).toBeNull();
    expect(suggestLeadNextStep({ ...none, stage: "contacted", daysInStage: 90, siteVisitWonMedianDays: 4 })).toBeNull();
  });

  it("builds the lead comparison card and gives none for an unscored stage", () => {
    const benchmarks = computeSalesBenchmarks(all);
    const now = at("2026-12-16T12:00:00");
    expect(leadBenchmarkComparison({ stage: "site_visit", daysInStage: 9, activities: [], benchmarks, now })).toEqual({
      stage: "site_visit", daysInStage: 9, wonMedianDays: 4, wonSample: 5, lostMedianDays: null, lostSample: 3, minimumSample: 5,
      suggestion: { rule: "site_visit_stalled", text: "Book the design meeting and share 2 matching case studies." } });
    expect(leadBenchmarkComparison({ stage: "contacted", daysInStage: 1, activities: [], benchmarks, now })).toMatchObject({ wonMedianDays: null, suggestion: null });
    for (const stage of ["nurture", "won", "lost"] as const) expect(leadBenchmarkComparison({ stage, daysInStage: 1, activities: [], benchmarks, now })).toBeNull();
  });
});
