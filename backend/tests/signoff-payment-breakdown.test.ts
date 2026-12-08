import { projectFurnitureVisitFee, FURNITURE_VISIT_GROSS_PAISE } from "../src/domain/furniture-visit-fee.js";
import { describe, expect, it } from "vitest";
import { buildEstimatePmcPayments } from "../src/domain/estimate-pmc-payment-split.js";
import { signoffPaymentBreakdown } from "../src/domain/signoff-payment-breakdown.js";

function snapshot(version: 1 | 2 = 2, nonPmc = 20_000, roundOffPaise = 0) {
  const fee = version === 1 ? 2_500 : 2_000;
  const pmc = { included: true, pricingMode: "pmc", pmcVendorPayable: true, amountPaise: version === 1 ? 10_000 : fee,
    pmcMarginSnapshot: { pmcMarginBps: 2_000, pmcMarginAmountPaise: fee, vendorAmountPaise: 10_000 } };
  const lineItems = [pmc, ...(nonPmc ? [{ included: true, pricingMode: "sub_vendor", amountPaise: nonPmc }] : [])];
  const subtotalPaise = pmc.amountPaise + nonPmc;
  const totals = { subtotalPaise, gstPaise: subtotalPaise * 18 / 100, totalPaise: subtotalPaise * 118 / 100 + roundOffPaise, roundOffPaise };
  return { ...totals, ...buildEstimatePmcPayments(lineItems, totals, version) };
}

describe("approved client payment breakdown", () => {
  it("separates mixed v2 amounts without subtracting vendor cost twice", () => {
    const source = snapshot();
    expect(signoffPaymentBreakdown(source, source.totalPaise, "round-a")).toEqual({ available: true, hasPmc: true,
      pmcLisnoPayablePaise: 2360, pmcVendorPayablePaise: 10000, nonPmcLisnoPayablePaise: 23600,
      roundOffPaise: 0, additionalLisnoPayablePaise: 0, lisnoTotalPayablePaise: 25960, estimateReviewRoundId: "round-a" });
  });
  it("handles PMC-only and no-PMC totals with signed approved round-off", () => {
    const pmc = snapshot(2, 0, -10);
    expect(signoffPaymentBreakdown(pmc, pmc.totalPaise, "round-b")).toMatchObject({ available: true, nonPmcLisnoPayablePaise: 0, roundOffPaise: -10, lisnoTotalPayablePaise: 2350 });
    expect(signoffPaymentBreakdown({ totalPaise: 37015, roundOffPaise: 15, lineItems: [{ included: true, pricingMode: "in_house" }] }, 37015, "round-c"))
      .toMatchObject({ available: true, hasPmc: false, nonPmcLisnoPayablePaise: 37000, roundOffPaise: 15, lisnoTotalPayablePaise: 37015 });
  });
  it("validates legacy v1 split but will not substitute it for a different collection baseline", () => {
    const source = snapshot(1);
    expect(signoffPaymentBreakdown(source, source.totalPaise, "legacy")).toMatchObject({ available: false, hasPmc: true, lisnoTotalPayablePaise: null });
    const correctLisnoTotal = source.pmcPaymentSummary!.lisnoPayablePaise + source.pmcPaymentSummary!.otherWorkPayablePaise;
    expect(signoffPaymentBreakdown(source, correctLisnoTotal, "legacy")).toMatchObject({ available: true, pmcVendorPayablePaise: 11800, pmcLisnoPayablePaise: 2950, lisnoTotalPayablePaise: 26550 });
  });
  it("rejects missing or inconsistent PMC evidence and mismatched collection amounts", () => {
    const source = snapshot();
    expect(signoffPaymentBreakdown({ ...source, pmcPaymentSummary: undefined }, source.totalPaise, "a")).toMatchObject({ available: false, hasPmc: true });
    expect(signoffPaymentBreakdown({ ...source, pmcPaymentSummary: { ...source.pmcPaymentSummary, vendorPayablePaise: 1 } }, source.totalPaise, "a")).toMatchObject({ available: false });
    expect(signoffPaymentBreakdown(source, source.totalPaise + 1, "a")).toMatchObject({ available: false });
    expect(signoffPaymentBreakdown({ totalPaise: 999 }, 999, "legacy")).toMatchObject({ available: false, hasPmc: null });
  });
  it("includes approved added Non-PMC scope exactly once", () => {
    const original = snapshot(2, 20000), adjusted = snapshot(2, 30000);
    const first = signoffPaymentBreakdown(original, original.totalPaise, "base"), second = signoffPaymentBreakdown(adjusted, adjusted.totalPaise, "base");
    expect(second.nonPmcLisnoPayablePaise! - first.nonPmcLisnoPayablePaise!).toBe(11800);
    expect(second.additionalLisnoPayablePaise).toBe(0);
    expect(second.lisnoTotalPayablePaise! - first.lisnoTotalPayablePaise!).toBe(11800);
  });
  it("projects the actual furniture visit addendum once into Non-PMC", () => {
    const source = snapshot(2);
    const adjusted = projectFurnitureVisitFee(source);
    const breakdown = signoffPaymentBreakdown(adjusted, adjusted.totalPaise, "approved-round");
    expect(breakdown.available).toBe(true);
    expect(breakdown.nonPmcLisnoPayablePaise).toBe(23600 + FURNITURE_VISIT_GROSS_PAISE);
    expect(breakdown.additionalLisnoPayablePaise).toBe(0);
    expect(breakdown.lisnoTotalPayablePaise).toBe(breakdown.pmcLisnoPayablePaise! + breakdown.nonPmcLisnoPayablePaise! + breakdown.roundOffPaise!);
    expect(signoffPaymentBreakdown(projectFurnitureVisitFee(adjusted), adjusted.totalPaise, "approved-round")).toEqual(breakdown);
  });

});
