import { describe, expect, it } from "vitest";
import type { VendorPaymentCheck } from "../src/contracts/vendor-payment-checks.js";
import { matchesVendorPaymentSearch, summarizeVendorPaymentChecks, vendorPaymentChecksQuery } from "../src/domain/vendor-payment-checks.js";
import { VENDOR_PAYMENT_CHECK_QUERIES, VENDOR_PAYMENT_CHECK_SCHEMAS } from "../src/openapi/vendor-payment-checks.js";
const row = (status: VendorPaymentCheck["status"], amountPaise: number) => ({ status, amountPaise, projectName: "Oak [East]", orderNumber: "PO-123", reference: "BANK.*" } as VendorPaymentCheck);
describe("vendor payment read contract", () => {
  it("bounds and trims literal search while retaining query defaults", () => {
    expect(vendorPaymentChecksQuery.parse({})).toEqual({ status: "all", limit: 20, offset: 0 });
    expect(vendorPaymentChecksQuery.parse({ search: "  Oak  " }).search).toBe("Oak");
    expect(vendorPaymentChecksQuery.safeParse({ search: "x".repeat(201) }).success).toBe(false);
    expect(vendorPaymentChecksQuery.safeParse({ search: ["Oak"] }).success).toBe(false);
  });
  it("matches each public label literally without regex interpretation", () => {
    const payment = row("pending", 1);
    for (const search of [undefined, "", "oak", "[east]", "po-123", "bank.*"]) expect(matchesVendorPaymentSearch(payment, search)).toBe(true);
    for (const search of ["oak.*", "^PO", "bank-other"]) expect(matchesVendorPaymentSearch(payment, search)).toBe(false);
  });
  it("summarizes only current pending and acknowledged integer-paise values", () => {
    expect(summarizeVendorPaymentChecks([row("pending", 12345), row("acknowledged", 98765), { ...row("reversed", 999999), acknowledgedAt: "2026-12-01" }, row("unavailable", 1000000)])).toEqual({ totalAmountPaise: 111110, acknowledged: 1, pending: 1 });
    expect(summarizeVendorPaymentChecks([])).toEqual({ totalAmountPaise: 0, acknowledged: 0, pending: 0 });
  });
  it("documents search and optional additive summary", () => {
    expect(VENDOR_PAYMENT_CHECK_SCHEMAS.VendorPaymentChecksPage.required).not.toContain("summary");
    expect(VENDOR_PAYMENT_CHECK_SCHEMAS.VendorPaymentChecksPage.properties.summary).toEqual({ $ref: "#/components/schemas/VendorPaymentChecksSummary" });
    expect(VENDOR_PAYMENT_CHECK_QUERIES["GET /vendor/payment-checks"].find(query => query.name === "search")).toMatchObject({ required: false, schema: { maxLength: 200 } });
  });
});
