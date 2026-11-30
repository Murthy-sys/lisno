import { describe, expect, it } from "vitest";
import { calculateEstimatePmcPayable } from "../src/domain/estimate-pmc-payable.js";
import { allocateEstimatePayables } from "../src/domain/estimate-gst-presentation.js";
import { buildEstimatePmcPayments, estimatePmcPaymentsAreValid, readEstimatePmcPaymentSplit, readEstimatePmcPaymentSummary } from "../src/domain/estimate-pmc-payment-split.js";

function pmc(vendor: number, marginBps = 2000) {
  const calculation = calculateEstimatePmcPayable({ baseRatePaise: vendor, lowQuantityLimit: "0", impactBps: 0, pmcMarginBps: marginBps }, 1, 0)!;
  return { included: true, pricingMode: "pmc", pmcVendorPayable: true, amountPaise: calculation.lisnoFeePaise,
    pmcMarginSnapshot: { pmcMarginBps: marginBps, pmcMarginAmountPaise: calculation.pmcMarginAmountPaise, vendorAmountPaise: vendor } };
}
function totals(subtotalPaise: number, gstPaise = Math.round(subtotalPaise * .18), roundOffPaise = 0) {
  return { subtotalPaise, gstPaise, totalPaise: subtotalPaise + gstPaise + roundOffPaise, roundOffPaise };
}

describe("saved PMC payment disclosure", () => {
  it("uses each configured maximum and charges GST only on the Lisno fees", () => {
    const basis = totals(3500);
    const result = buildEstimatePmcPayments([pmc(10_000, 1500), pmc(10_000, 2000)], basis);
    expect(result.lineItems[0].pmcPaymentSplit).toEqual({ version: 2, marginBps: 1500, vendorAmountPaise: 10_000, lisnoAmountPaise: 1500,
      estimatedValuePaise: 11_500, vendorPayablePaise: 10_000, lisnoPayablePaise: 1770, totalPayablePaise: 11_770,
      taxBasis: { subtotalPaise: 3500, gstPaise: 630 } });
    expect(result.lineItems[1].pmcPaymentSplit).toMatchObject({ vendorPayablePaise: 10_000, lisnoAmountPaise: 2000 });
    expect(result.pmcPaymentSummary).toMatchObject({ version: 2, vendorPayablePaise: 20_000, lisnoPayablePaise: 4130, customerTotalPayablePaise: 24_130 });
    expect(estimatePmcPaymentsAreValid({ ...basis, ...result }, { requirePmcSplit: true })).toBe(true);
  });

  it("retains historical selling-price evidence and rejects a tax-bearing vendor price marked as version 2", () => {
    const basis = totals(100_000);
    const split = { version: 1, marginBps: 2000, vendorAmountPaise: 100_000, lisnoAmountPaise: 25_000,
      estimatedValuePaise: 125_000, vendorPayablePaise: 118_000, lisnoPayablePaise: 29_500, totalPayablePaise: 147_500,
      taxBasis: { subtotalPaise: 100_000, gstPaise: 18_000 } };
    const summary = { version: 1, vendorPayablePaise: 118_000, lisnoPayablePaise: 29_500, customerTotalPayablePaise: 147_500,
      pmcTotalPayablePaise: 147_500, otherWorkPayablePaise: 0, nonPmcMilestoneBasisPaise: 0, roundOffPaise: 0 };
    const lineItems = [{ included: true, pricingMode: "pmc", pmcVendorPayable: true, amountPaise: 100_000, pmcPaymentSplit: split }];
    expect(estimatePmcPaymentsAreValid({ ...basis, lineItems, pmcPaymentSummary: summary })).toBe(true);
    expect(readEstimatePmcPaymentSplit({ ...split, version: 2 })).toBeNull();
  });

  it("calculates the Signature PMC amount on the configured base before GST", () => {
    const calculation = calculateEstimatePmcPayable({
      baseRatePaise: 7500, lowQuantityLimit: "150", impactBps: 1000, pmcMarginBps: 2000
    }, 100, 0)!;
    expect(calculation).toMatchObject({ finalVendorChargesPaise: 750000, lisnoFeePaise: 150000 });
    expect(allocateEstimatePayables([calculation.lisnoFeePaise], totals(150000, 27000))).toEqual([177000]);
  });

  it("uses the configured vendor base and rounds a fractional maximum before fee discount", () => {
    const calculation = calculateEstimatePmcPayable({ baseRatePaise: 997, lowQuantityLimit: "2.75", impactBps: 1250, pmcMarginBps: 1525 }, 2.75, 2, 400)!;
    expect(calculation).toMatchObject({ finalVendorChargesPaise: 2742, pmcMarginAmountPaise: 418, lisnoFeePaise: 401, discount: { amountPaise: 17 } });
    const source = { ...pmc(2742, 1525), amountPaise: 401, pmcMarginSnapshot: { pmcMarginBps: 1525, pmcMarginAmountPaise: 418, discountAmountPaise: 17, vendorAmountPaise: 2742 } };
    const basis = totals(401), result = buildEstimatePmcPayments([source], basis);
    expect(result.lineItems[0].pmcPaymentSplit).toMatchObject({ vendorAmountPaise: 2742, lisnoAmountPaise: 401 });
    expect(estimatePmcPaymentsAreValid({ ...basis, ...result })).toBe(true);
  });

  it("allocates recorded tax across fees and other work in source order", () => {
    const lines = [pmc(109, 1500), { included: true, pricingMode: "sub_vendor", amountPaise: 317 }, pmc(203)];
    const basis = totals(374, 66, -40);
    const result = buildEstimatePmcPayments(lines, basis);
    const gross = allocateEstimatePayables([16, 317, 41], basis);
    expect(result.pmcPaymentSummary?.vendorPayablePaise).toBe(312);
    expect(result.pmcPaymentSummary?.nonPmcMilestoneBasisPaise).toBe(gross[1]);
    expect(result.pmcPaymentSummary?.customerTotalPayablePaise).toBe(basis.totalPaise + 312);
    expect(result.pmcPaymentSummary?.roundOffPaise).toBe(-40);
    expect(estimatePmcPaymentsAreValid({ ...basis, ...result })).toBe(true);
  });

  it("clears stale splits after exclusions or mode changes without mutating source rows", () => {
    const source = buildEstimatePmcPayments([pmc(100_000)], totals(20_000)).lineItems[0];
    const result = buildEstimatePmcPayments([{ ...source, included: false }, { ...source, pricingMode: "sub_vendor" }], totals(20_000));
    expect(result.lineItems.every(line => line.pmcPaymentSplit === undefined)).toBe(true);
    expect(result.pmcPaymentSummary).toBeUndefined();
    expect(source.pmcPaymentSplit).toBeDefined();
  });

  it("allows a zero PMC scope and incomplete non-PMC draft row without inventing a fee", () => {
    const basis = totals(0), result = buildEstimatePmcPayments([pmc(0), { included: true, amountPaise: null }], basis);
    expect(result.pmcPaymentSummary?.customerTotalPayablePaise).toBe(0);
    expect(result.lineItems[0].pmcPaymentSplit?.marginBps).toBe(2000);
    expect(estimatePmcPaymentsAreValid({ ...basis, ...result })).toBe(false);
    expect(estimatePmcPaymentsAreValid({ ...basis, ...result, lineItems: [result.lineItems[0]] })).toBe(true);
  });

  it("requires fresh evidence for new PMC drafts, while preserving wholly absent historical fields", () => {
    const source = { ...pmc(100_000), pmcMarginSnapshot: undefined };
    expect(() => buildEstimatePmcPayments([source], totals(20_000))).toThrow(/Refresh and save/);
    expect(estimatePmcPaymentsAreValid({ lineItems: [source] })).toBe(true);
    expect(estimatePmcPaymentsAreValid({ lineItems: [source] }, { requirePmcSplit: true })).toBe(false);
    expect(() => buildEstimatePmcPayments([{ ...source, pmcMarginSnapshot: { pmcMarginBps: 1500, pmcMarginAmountPaise: 25000 } }], totals(20_000))).toThrow();
  });

  it("rejects partial, malformed, tax-mismatched and unreconciled disclosures", () => {
    const basis = totals(20_000), result = buildEstimatePmcPayments([pmc(100_000)], basis);
    const split = result.lineItems[0].pmcPaymentSplit!, summary = result.pmcPaymentSummary!;
    expect(readEstimatePmcPaymentSplit({ ...split, marginBps: 999 })).toBeNull();
    expect(readEstimatePmcPaymentSplit({ ...split, lisnoAmountPaise: 25_000 })).toBeNull();
    expect(readEstimatePmcPaymentSummary({ ...summary, customerTotalPayablePaise: basis.totalPaise })).toBeNull();
    expect(estimatePmcPaymentsAreValid({ ...basis, lineItems: result.lineItems })).toBe(false);
    expect(estimatePmcPaymentsAreValid({ ...basis, ...result, lineItems: [{ ...result.lineItems[0], pmcPaymentSplit: { ...split, taxBasis: { subtotalPaise: 1, gstPaise: 0 } } }] })).toBe(false);
    expect(estimatePmcPaymentsAreValid({ ...basis, ...result, lineItems: [{ ...result.lineItems[0], pmcPaymentSplit: { ...split, vendorPayablePaise: 118_001, totalPayablePaise: 147_501 } }] })).toBe(false);
  });

  it("retains full authorized totals when every detail row is hidden", () => {
    const basis = totals(20_000), result = buildEstimatePmcPayments([pmc(100_000)], basis);
    expect(estimatePmcPaymentsAreValid({ ...basis, ...result, lineItems: [] }, { projected: true })).toBe(true);
    expect(estimatePmcPaymentsAreValid({ ...basis, ...result, lineItems: [] })).toBe(false);
    expect(readEstimatePmcPaymentSplit({ ...result.lineItems[0].pmcPaymentSplit, private: "must-strip" })).not.toHaveProperty("private");
    expect(readEstimatePmcPaymentSummary({ ...result.pmcPaymentSummary, private: "must-strip" })).not.toHaveProperty("private");
  });

  it("rejects unsafe totals and overflows rather than rounding them", () => {
    expect(() => buildEstimatePmcPayments([pmc(100_000)], totals(Number.MAX_SAFE_INTEGER, 1))).toThrow();
    expect(() => buildEstimatePmcPayments([{ ...pmc(0), amountPaise: Number.MAX_SAFE_INTEGER }], totals(Number.MAX_SAFE_INTEGER, 0))).toThrow();
    expect(readEstimatePmcPaymentSummary({ version: 1, vendorPayablePaise: Number.MAX_SAFE_INTEGER, lisnoPayablePaise: 1,
      pmcTotalPayablePaise: Number.MAX_SAFE_INTEGER + 1, otherWorkPayablePaise: 0, roundOffPaise: 0,
      customerTotalPayablePaise: Number.MAX_SAFE_INTEGER + 1, nonPmcMilestoneBasisPaise: 0 })).toBeNull();
  });
});
