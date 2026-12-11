import { describe, expect, it } from "vitest";
import { createVendorPaymentRequestSchema, decideVendorPaymentRequestSchema } from "../src/domain/vendor-payment-requests.js";
import { canReadVendorPaymentNotification } from "../src/domain/pmc-payment-notification-access.js";
const request = { orderId: "order-a", orderRevisionId: "revision-a", orderLineId: "line-a", milestoneId: "advance", sourceDigest: "a".repeat(64), amountPaise: 12501, dueDate: "2026-12-12", idempotencyKey: "request-a" };
describe("vendor payment request boundary", () => {
  it("accepts integer paise and rejects caller-controlled recipient and unsafe amounts", () => {
    expect(createVendorPaymentRequestSchema.parse(request).amountPaise).toBe(12501);
    for (const amountPaise of [0, -1, 1.5, Number.MAX_SAFE_INTEGER]) expect(createVendorPaymentRequestSchema.safeParse({ ...request, amountPaise }).success).toBe(false);
    expect(createVendorPaymentRequestSchema.safeParse({ ...request, recipient: "client" }).success).toBe(false);
    expect(createVendorPaymentRequestSchema.safeParse({ ...request, sourceDigest: "stale" }).success).toBe(false);
  });
  it("requires versioned decisions and rejects extra payment fields", () => {
    expect(decideVendorPaymentRequestSchema.safeParse({ expectedVersion: 1, decision: "approve", idempotencyKey: "decision-a" }).success).toBe(true);
    expect(decideVendorPaymentRequestSchema.safeParse({ decision: "approve", idempotencyKey: "decision-a" }).success).toBe(false);
    expect(decideVendorPaymentRequestSchema.safeParse({ expectedVersion: 1, decision: "approve", idempotencyKey: "decision-a", amountPaise: 10 }).success).toBe(false);
  });
});
describe("vendor payment notification access", () => {
  const base = { actor: { id: "finance-a", role: "finance_head" }, notification: { projectId: "project-a", vendorPayment: { requestId: "request-a", vendorId: "vendor-a", recipientRole: "finance_head" } }, request: { id: "request-a", projectId: "project-a", vendorId: "vendor-a" }, financeOwnerIds: ["finance-a"], vendorActive: false };
  it("requires the unique current Finance assignment and matching request lineage", () => {
    expect(canReadVendorPaymentNotification(base)).toBe(true);
    expect(canReadVendorPaymentNotification({ ...base, financeOwnerIds: ["finance-b"] })).toBe(false);
    expect(canReadVendorPaymentNotification({ ...base, financeOwnerIds: ["finance-a", "finance-b"] })).toBe(false);
    expect(canReadVendorPaymentNotification({ ...base, request: { ...base.request, projectId: "project-b" } })).toBe(false);
    expect(canReadVendorPaymentNotification({ ...base, actor: { id: "procurement", role: "procurement" } })).toBe(false);
  });
  it("limits vendor decisions alerts to the active owning vendor", () => {
    const input = { ...base, actor: { id: "vendor-user", role: "vendor", vendorId: "vendor-a" }, notification: { ...base.notification, vendorPayment: { ...base.notification.vendorPayment, recipientRole: "vendor" } }, vendorActive: true };
    expect(canReadVendorPaymentNotification(input)).toBe(true);
    expect(canReadVendorPaymentNotification({ ...input, vendorActive: false })).toBe(false);
    expect(canReadVendorPaymentNotification({ ...input, actor: { ...input.actor, vendorId: "vendor-b" } })).toBe(false);
  });
});
