import { describe, expect, it } from "vitest";
import { PMC_PAYMENT_QUERIES, PMC_PAYMENT_SCHEMAS, PMC_PAYMENT_REQUESTS, PMC_PAYMENT_RESPONSES } from "../src/openapi/pmc-client-payments.js";
import { PMC_AWARD_SCHEMAS } from "../src/openapi/pmc-awards.js";
import { pmcListSchema, submitDirectPmcReceiptSchema } from "../src/domain/pmc-client-payments.js";

describe("Client PMC grouping API compatibility", () => {
  it("documents nullable order amounts independently of paginated request totals", () => {
    expect(PMC_PAYMENT_SCHEMAS.PmcClientOrderPaymentSummary.required).toEqual(expect.arrayContaining(["awardedAmountPaise", "paidPaise", "balancePaise", "nextPayableDate", "nextPayableStatus"]));
    expect(PMC_PAYMENT_SCHEMAS.PmcClientOrderPaymentSummary.properties).toHaveProperty("paidPaise", { type: ["integer", "null"], minimum: 0 });
  });
  it("documents scoped order pagination while preserving existing list defaults", () => {
    expect(pmcListSchema.parse({ orderId: "order-a", limit: "20", offset: "20" })).toMatchObject({ orderId: "order-a", limit: 20, offset: 20 });
    expect(pmcListSchema.parse({})).not.toHaveProperty("orderId");
    expect(pmcListSchema.safeParse({ orderId: "" }).success).toBe(false);
    expect(PMC_PAYMENT_QUERIES["GET /client/projects/:projectId/pmc-payments"]).toContainEqual({ name: "orderId", in: "query", schema: { type: "string" } });
  });
  it("keeps client-only scope optional on shared payment pages and exposes award linkage", () => {
    expect(PMC_PAYMENT_SCHEMAS.PmcPaymentsPage.required).not.toContain("clientScope");
    expect(PMC_PAYMENT_SCHEMAS.PmcPaymentsPage.properties).toHaveProperty("clientScope", { $ref: "#/components/schemas/PmcClientScope" });
    expect(PMC_AWARD_SCHEMAS.PmcClientAward.required).toEqual(expect.arrayContaining(["scopeLines", "issuedPurchaseOrderId"]));
    expect(PMC_PAYMENT_SCHEMAS.PmcClientScope.required).toEqual(expect.arrayContaining(["approvedLines", "orders", "sourceAvailable"]));
  });
});

describe("Client direct PMC receipt contract", () => {
  it("documents client-only opportunities and the direct multipart endpoint", () => {
    expect(PMC_PAYMENT_SCHEMAS.PmcPaymentsPage.required).not.toContain("directOpportunities");
    expect(PMC_PAYMENT_SCHEMAS.PmcPaymentsPage.properties).toHaveProperty("directOpportunities");
    const key = "POST /client/projects/:projectId/pmc-payments/orders/:orderId/receipts";
    expect(PMC_PAYMENT_RESPONSES[key]).toBe("PmcPaymentRequest");
    expect(PMC_PAYMENT_REQUESTS[key].content["multipart/form-data"].schema.required).toContain("receipt");
  });
  it("requires existing request identity/version together and rejects client-selected payee", () => {
    const command = { orderRevisionId: "revision", milestoneId: "advance", sourceDigest: "a".repeat(64), amountPaise: "123", paidOn: "2026-12-01", method: "upi", reference: "transaction", idempotencyKey: "direct-command-key" };
    expect(submitDirectPmcReceiptSchema.parse(command).amountPaise).toBe(123);
    expect(submitDirectPmcReceiptSchema.safeParse({ ...command, requestId: "request" }).success).toBe(false);
    expect(submitDirectPmcReceiptSchema.safeParse({ ...command, expectedVersion: "2" }).success).toBe(false);
    expect(submitDirectPmcReceiptSchema.safeParse({ ...command, requestId: "request", expectedVersion: "2" }).success).toBe(true);
    expect(submitDirectPmcReceiptSchema.safeParse({ ...command, vendorId: "different-vendor" }).success).toBe(false);
  });
});
