import { buildEstimatePmcPayments } from "../src/domain/estimate-pmc-payment-split.js";
import { describe, expect, it } from "vitest";
import { calculateAwardedPaymentEligibility as calculate, type AwardedPaymentOrder, type AwardedPaymentSource } from "../src/domain/awarded-payment-eligibility.js";
import { FURNITURE_VISIT_FEE_LINE_ID } from "../src/contracts/furniture-visit-fee.js";
const source: AwardedPaymentSource = { estimateId: "estimate", estimateVersion: 3, reviewRoundId: "round", snapshot: {
  subtotalPaise: 10000, gstPaise: 1800, totalPaise: 11800,
  lineItems: [{ id: "line", source: "configuration", mainBasketId: "basket", mainLineId: "main", mainLineName: "Work", roomName: "Room", unit: "sqft", quantity: 3, included: true, pricingMode: "in_house", amountPaise: 10000 }]
} };
const order = (quantity = 3000): AwardedPaymentOrder => ({ id: "order", orderNumber: "WO-1", revisionId: "revision", lines: [{ id: "line", estimateId: "estimate", estimateVersion: 3, estimateReviewRoundId: "round", sourceSectionId: "basket", sourceLineItemKey: "line", uomCode: "sqft", quantityMilliUnits: quantity, totalPaise: 1 }] });
const run = (orders: AwardedPaymentOrder[] = [], override: Partial<Parameters<typeof calculate>[0]> = {}) => calculate({ source, orders, totalPaise: 11800, paidPaise: 0, pendingPaise: 0, ...override });
describe("awarded customer payment capacity", () => {
  it("awaits award and uses customer gross with floor rounding rather than vendor price", () => {
    expect(run()).toMatchObject({ state: "awaiting_award", awardedEligiblePaise: 0 });
    expect(run([order(1000)])).toMatchObject({ state: "eligible", awardedEligiblePaise: 3933, availableToSubmitPaise: 3933 });
    expect(run([order(9000)])).toMatchObject({ awardedEligiblePaise: 11800 });
    expect(run([order(1000)], { paidPaise: 2000, pendingPaise: 2000 })).toMatchObject({ availableToSubmitPaise: 0 });
  });
  it("rejects overlapping commitments, mismatched versions and units, but dedupes identical occurrences", () => {
    const first = order();
    expect(run([first, first]).state).toBe("eligible");
    for (const second of [{ ...order(), id: "other" }, order(1000)]) expect(run([first, second]).state).toBe("unavailable");
    for (const patch of [{ estimateVersion: 4 }, { uomCode: "each" }, { sourceSectionId: "other" }]) {
      const value = order(); Object.assign(value.lines[0]!, patch); expect(run([value]).state).toBe("unavailable");
    }
  });
  it("applies roundoff once at full coverage and excludes known furniture addenda", () => {
    const rounded = structuredClone(source); rounded.snapshot.totalPaise = 11840; rounded.snapshot.roundOffPaise = 40;
    expect(run([order(1000)], { source: rounded, totalPaise: 11840 })).toMatchObject({ awardedEligiblePaise: 3933, roundOffPaise: 0 });
    expect(run([order()], { source: rounded, totalPaise: 11840 })).toMatchObject({ awardedEligiblePaise: 11840, roundOffPaise: 40 });
    const fee = structuredClone(source); fee.snapshot.lineItems.push({ id: FURNITURE_VISIT_FEE_LINE_ID, included: true, pricingMode: "in_house", amountPaise: 1000 });
    Object.assign(fee.snapshot, { subtotalPaise: 11000, gstPaise: 1980, totalPaise: 12980 });
    expect(run([order()], { source: fee, totalPaise: 12980 })).toMatchObject({ state: "eligible", awardedEligiblePaise: 11800, roundOffPaise: 0 });
  });
  it("collects only the approved PMC fee and its tax, excluding vendor principal", () => {
    const pmc = structuredClone(source);
    const totals = { subtotalPaise: 2000, gstPaise: 360, totalPaise: 2360, roundOffPaise: 0 };
    const split = buildEstimatePmcPayments([{ ...pmc.snapshot.lineItems[0], pricingMode: "pmc", amountPaise: 2000, pmcVendorPayable: true,
      pmcMarginSnapshot: { pmcMarginBps: 2000, pmcMarginAmountPaise: 2000, vendorAmountPaise: 10000 } }], totals);
    pmc.snapshot = { ...totals, ...split };
    expect(run([order()], { source: pmc, totalPaise: 2360 })).toMatchObject({ awardedEligiblePaise: 2360 });
    expect(run([order(1000)], { source: pmc, totalPaise: 2360 })).toMatchObject({ awardedEligiblePaise: 786 });
  });
  it("reconciles unequal mixed Main Lines and applies a negative roundoff only once", () => {
    const mixed = structuredClone(source);
    const totals = { subtotalPaise: 22000, gstPaise: 3960, totalPaise: 25920, roundOffPaise: -40 };
    const base = mixed.snapshot.lineItems[0];
    mixed.snapshot = { ...totals, ...buildEstimatePmcPayments([
      { ...base, pricingMode: "pmc", amountPaise: 2000, pmcVendorPayable: true,
        pmcMarginSnapshot: { pmcMarginBps: 2000, pmcMarginAmountPaise: 2000, vendorAmountPaise: 10000 } },
      { ...base, id: "second", mainLineId: "second-main", quantity: 2, amountPaise: 20000 }
    ], totals) };
    expect(run([order()], { source: mixed, totalPaise: 25920, paidPaise: 1000, pendingPaise: 500 }))
      .toMatchObject({ awardedEligiblePaise: 2360, availableToSubmitPaise: 860, roundOffPaise: 0 });
    const second = order(2000); second.id = "second-order"; second.lines[0]!.sourceLineItemKey = "second";
    expect(run([order(), second], { source: mixed, totalPaise: 25920, paidPaise: 1000, pendingPaise: 500 }))
      .toMatchObject({ awardedEligiblePaise: 25920, availableToSubmitPaise: 24420, roundOffPaise: -40,
        lines: [{ eligibleLisnoPaise: 2360 }, { eligibleLisnoPaise: 23600 }] });
  });
  it("ignores zero-quantity zero-money placeholders but blocks positive money without quantity", () => {
    const placeholder = structuredClone(source);
    placeholder.snapshot.lineItems.push({ included: true, pricingMode: "in_house", quantity: 0, amountPaise: 0 });
    expect(run([order()], { source: placeholder })).toMatchObject({ state: "eligible", awardedEligiblePaise: 11800 });
    const invalid = structuredClone(source); invalid.snapshot.lineItems[0].quantity = 0;
    expect(run([order()], { source: invalid }).state).toBe("unavailable");
  });
  it("fails closed for missing immutable source and invalid quantity precision", () => {
    expect(run([order()], { source: null }).state).toBe("unavailable");
    const invalid = structuredClone(source); invalid.snapshot.lineItems[0].quantity = 0.0001;
    expect(run([order()], { source: invalid }).state).toBe("unavailable");
  });
});
