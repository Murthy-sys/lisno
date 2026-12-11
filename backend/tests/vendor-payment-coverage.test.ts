import { describe, expect, it } from "vitest";
import { vendorPaymentCoverage } from "../src/domain/vendor-payment-coverage.js";
import { VENDOR_PAYMENT_REQUEST_SCHEMAS } from "../src/openapi/vendor-payment-requests.js";
const order = (orderId: string, awarded: number | null, paid: number | null, projectId = "project-a") => ({ orderId, projectId, vendorId: "vendor-a", orderRevisionId: `${orderId}-revision`, sourceDigest: "digest", approvedTotalPaise: awarded, paidPaise: paid, balancePaise: awarded === null || paid === null ? null : awarded - paid });
describe("vendor cumulative payment coverage", () => {
  it("keeps the confirmed subtotal and provisional balance for four unequal orders across projects", () => {
    const rows = [order("one", 18880000, 3776000), order("two", 2360000, 0), order("three", 7500, null, "project-b"), order("four", 17700, null, "project-c")];
    expect(vendorPaymentCoverage(rows)).toEqual({ knownPaidPaise: 3776000, paidKnownOrderCount: 2, paidUnknownOrderCount: 2, balanceAfterKnownPaymentsPaise: 17489200 });
    expect(rows[2]!.paidPaise).toBeNull();
  });
  it("keeps known zero distinct from all-unknown and empty coverage", () => {
    expect(vendorPaymentCoverage([order("one", 100, 0), order("two", 200, null)])).toEqual({ knownPaidPaise: 0, paidKnownOrderCount: 1, paidUnknownOrderCount: 1, balanceAfterKnownPaymentsPaise: 300 });
    expect(vendorPaymentCoverage([order("one", 100, null)])).toEqual({ knownPaidPaise: null, paidKnownOrderCount: 0, paidUnknownOrderCount: 1, balanceAfterKnownPaymentsPaise: null });
    expect(vendorPaymentCoverage([])).toEqual({ knownPaidPaise: null, paidKnownOrderCount: 0, paidUnknownOrderCount: 0, balanceAfterKnownPaymentsPaise: null });
  });
  it("preserves complete coverage and suppresses provisional balance when awarded total is unknown", () => {
    expect(vendorPaymentCoverage([order("one", 1000, 120), order("two", 2000, 300)])).toEqual({ knownPaidPaise: 420, paidKnownOrderCount: 2, paidUnknownOrderCount: 0, balanceAfterKnownPaymentsPaise: 2580 });
    expect(vendorPaymentCoverage([order("one", null, 120), order("two", 2000, null)])).toEqual({ knownPaidPaise: 120, paidKnownOrderCount: 1, paidUnknownOrderCount: 1, balanceAfterKnownPaymentsPaise: null });
  });
  it("retains a signed negative reconciliation amount and documents it in OpenAPI", () => {
    expect(vendorPaymentCoverage([order("one", 100, 300), order("two", 50, null)]).balanceAfterKnownPaymentsPaise).toBe(-150);
    const schema = VENDOR_PAYMENT_REQUEST_SCHEMAS.VendorPaymentWorkspace.properties.summary as { properties: { balanceAfterKnownPaymentsPaise: { minimum: number; maximum: number } } };
    expect(schema.properties.balanceAfterKnownPaymentsPaise).toMatchObject({ minimum: Number.MIN_SAFE_INTEGER, maximum: Number.MAX_SAFE_INTEGER });
  });
  it("counts identical duplicate work orders once and rejects conflicting identity or money", () => {
    const first = order("one", 1000, 100);
    expect(vendorPaymentCoverage([first, { ...first }])).toEqual({ knownPaidPaise: 100, paidKnownOrderCount: 1, paidUnknownOrderCount: 0, balanceAfterKnownPaymentsPaise: 900 });
    for (const patch of [{ projectId: "other" }, { vendorId: "other" }, { orderRevisionId: "other" }, { sourceDigest: "other" }, { paidPaise: 101 }, { approvedTotalPaise: 1001 }, { balancePaise: 899 }]) {
      expect(() => vendorPaymentCoverage([first, { ...first, ...patch }])).toThrow("Conflicting work-order payment coverage");
    }
  });
  it("rejects malformed, unsafe and overflowing amounts rather than claiming verified coverage", () => {
    for (const bad of [-1, 0.5, Number.NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => vendorPaymentCoverage([order("one", 100, bad)])).toThrow();
      expect(() => vendorPaymentCoverage([order("one", bad, 0)])).toThrow();
    }
    expect(() => vendorPaymentCoverage([order("one", Number.MAX_SAFE_INTEGER, 0), order("two", 1, 0)])).toThrow();
    expect(() => vendorPaymentCoverage([order("one", null, Number.MAX_SAFE_INTEGER), order("two", null, 1)])).toThrow();
  });
});
