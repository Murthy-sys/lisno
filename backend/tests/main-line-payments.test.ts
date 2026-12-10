import { describe, expect, it } from "vitest";
import { calculateAwardedPaymentEligibility, type AwardedPaymentSource, type AwardedPaymentOrder } from "../src/domain/awarded-payment-eligibility.js";
import { calculateMainLinePayments, type AllocatedPaymentReceipt } from "../src/domain/main-line-payments.js";

const line = (id: string, mainLineId: string, amountPaise: number) => ({ id, mainLineId, mainLineName: "Same name", mainBasketId: "basket",
  roomName: id, source: "configuration", unit: "each", quantity: 2, included: true, pricingMode: "in_house", amountPaise });
const source: AwardedPaymentSource = { estimateId: "estimate", estimateVersion: 2, reviewRoundId: "round", snapshot: {
  subtotalPaise: 10000, gstPaise: 1800, totalPaise: 11800,
  lineItems: [line("room-a", "main-a", 2000), line("room-b", "main-a", 2000), line("room-c", "main-b", 6000)]
} };
const allocation = (sourceLineItemKey = "room-a") => ({ estimateId: "estimate", estimateVersion: 2, estimateReviewRoundId: "round", sourceLineItemKey });
const order = (keys = ["room-a", "room-c"]): AwardedPaymentOrder => ({ id: "order", revisionId: "revision", orderNumber: "WO-1",
  lines: keys.map(id => ({ id, estimateId: "estimate", estimateVersion: 2, estimateReviewRoundId: "round", sourceSectionId: "basket", sourceLineItemKey: id, uomCode: "each", quantityMilliUnits: 2000 })) });
const receipt = (status: AllocatedPaymentReceipt["status"], amountPaise: number, key?: string): AllocatedPaymentReceipt => ({ status, amountPaise, ...(key ? { allocation: allocation(key) } : {}) });
function run(receipts: AllocatedPaymentReceipt[] = [], keys?: string[]) {
  const eligibility = calculateAwardedPaymentEligibility({ source, totalPaise: 11800, orders: [order(keys)],
    paidPaise: receipts.filter(r => r.status === "verified").reduce((s, r) => s + r.amountPaise, 0),
    pendingPaise: receipts.filter(r => r.status === "pending").reduce((s, r) => s + r.amountPaise, 0) });
  return calculateMainLinePayments({ source, totalPaise: 11800, eligibility, receipts });
}

describe("Main Line receipt allocation summaries", () => {
  it("includes unawarded room totals, groups stable IDs and keeps same names distinct", () => {
    expect(run().groups).toMatchObject([
      { mainLineId: "main-a", totalPaise: 4720, paidPaise: 0, balancePaise: 4720, nextPaymentPaise: 2360,
        sources: [{ roomName: "room-a", eligiblePaise: 2360 }, { roomName: "room-b", eligiblePaise: 0, nextPaymentPaise: 0 }] },
      { mainLineId: "main-b", totalPaise: 7080, nextPaymentPaise: 7080 }
    ]);
  });
  it("counts only verified allocated payments as paid and reserves pending without counting rejected", () => {
    expect(run([receipt("verified", 500, "room-a"), receipt("pending", 700, "room-a"), receipt("rejected", 1000, "room-a")]).groups[0])
      .toMatchObject({ allocatedPaidPaise: 500, paidPaise: 500, pendingPaise: 700, balancePaise: 4220, nextPaymentPaise: 1160 });
  });
  it("caps group capacity once using raw sources and preserves unallocated historical reservations", () => {
    const result = run([receipt("pending", 9000)], ["room-a", "room-b", "room-c"]);
    expect(result).toMatchObject({ state: "available", unallocatedPendingPaise: 9000, unallocatedPaidPaise: 0 });
    expect(result.groups[0]).toMatchObject({ paidPaise: 0, balancePaise: 4720, nextPaymentPaise: 2800,
      sources: [{ nextPaymentPaise: 2360 }, { nextPaymentPaise: 2360 }] });
  });
  it("marks old-version and unknown allocations as unallocated rather than joining by source key alone", () => {
    const historical = { ...receipt("verified", 1000, "room-a"), allocation: { ...allocation(), estimateVersion: 1 } };
    const result = run([historical, receipt("verified", 500, "room-c"), receipt("pending", 300, "unknown")]);
    expect(result).toMatchObject({ unallocatedPaidPaise: 1000, unallocatedPendingPaise: 300 });
    expect(result.groups).toMatchObject([{ paidPaise: null, balancePaise: null, attribution: "unallocated", allocatedPaidPaise: 0 },
      { paidPaise: null, balancePaise: null, attribution: "unallocated", allocatedPaidPaise: 500 }]);
  });
  it("keeps positive roundoff outside source capacity and caps negative roundoff globally", () => {
    for (const adjustment of [40, -40]) {
      const gstPaise = adjustment > 0 ? 3960 : 3940;
      const gross = 22000 + gstPaise;
      const rounded: AwardedPaymentSource = { ...source, snapshot: { subtotalPaise: 22000, gstPaise,
        totalPaise: gross + adjustment, roundOffPaise: adjustment, lineItems: [line("room-a", "main-a", 22000)] } };
      const receipts = [receipt("verified", gross - 80, "room-a")];
      const eligibility = calculateAwardedPaymentEligibility({ source: rounded, totalPaise: gross + adjustment, paidPaise: gross - 80,
        pendingPaise: 0, orders: [order(["room-a"])] });
      const view = calculateMainLinePayments({ source: rounded, totalPaise: gross + adjustment, eligibility, receipts });
      expect(view.state).toBe("available");
      expect(view.groups[0]!.nextPaymentPaise).toBe(adjustment > 0 ? 80 : 40);
    }
  });
  it("fails closed for malformed or overflowing receipt money", () => {
    for (const value of [NaN, -1, Number.MAX_SAFE_INTEGER + 1]) expect(run([receipt("verified", value)]).state).toBe("unavailable");
    const eligibility = calculateAwardedPaymentEligibility({ source, totalPaise: 11800, paidPaise: 0, pendingPaise: 0, orders: [order()] });
    expect(calculateMainLinePayments({ source, totalPaise: 11800, eligibility,
      receipts: [receipt("verified", Number.MAX_SAFE_INTEGER), receipt("verified", 1)] }).state).toBe("unavailable");
  });
});
