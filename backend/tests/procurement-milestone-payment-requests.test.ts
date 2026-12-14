import { describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import { milestoneRequestRecordSchema, financialReviewSchema, milestoneRequestApproveRecordSchema, milestoneRequestCommandSchema, milestoneRequestDecisionSchema, milestoneRequestListSchema } from "../src/domain/procurement-milestone-payment-requests.js";
import { createProcurementMilestonePaymentRequestsRouter } from "../src/routes/procurement-milestone-payment-requests.js";
import { MILESTONE_REQUEST_QUERIES } from "../src/openapi/procurement-milestone-payment-requests.js";
import { errorHandler } from "../src/middleware/errors.js";
import type { AuthService } from "../src/services/auth.service.js";
import type { AuditService } from "../src/services/audit.service.js";
const service = vi.hoisted(() => ({ list: vi.fn(async () => ({ items: [], opportunities: [], eligible: true, blockers: [], total: 0, offset: 0, limit: 30 })), preparation: vi.fn(async () => ({ snapshot: { bank: { accountNumber: "synthetic" } } })), detail: vi.fn(async () => ({ snapshot: { bank: { accountNumber: "synthetic" } } })), command: vi.fn(async () => ({})), decide: vi.fn(async () => ({})), approveAndRecord: vi.fn(async () => ({})), recordPayment: vi.fn(async () => ({})) }));
vi.mock("../src/services/procurement-milestone-payment-requests.service.js", () => ({ createProcurementMilestonePaymentRequestsService: () => service }));
const pdf = vi.hoisted(() => vi.fn(async () => ({ bytes: Buffer.from("%PDF-1.4"), filename: "purchase-order.pdf", requestRevisionId: "revision", preparationDigest: "b".repeat(64), sourceDigest: "a".repeat(64) })));
vi.mock("../src/services/procurement-milestone-request-pdf.service.js", () => ({ createProcurementMilestoneRequestPdfService: () => ({ pdf }) }));
const base = { expectedVersion: 0, sourceDigest: "a".repeat(64), idempotencyKey: "safe-command-key" };
describe("Procurement milestone request boundary", () => {
  it("validates additive literal search and canonical status filters without changing pagination defaults", () => {
    expect(milestoneRequestListSchema.parse({})).toEqual({ limit: 30, offset: 0 });
    expect(milestoneRequestListSchema.parse({ search: "  PO.[12]  ", status: "paid_awaiting_acknowledgement", limit: "25", offset: "50" })).toEqual({ search: "PO.[12]", status: "paid_awaiting_acknowledgement", limit: 25, offset: 50 });
    expect(milestoneRequestListSchema.parse({ search: "   " }).search).toBe("");
    for (const [operation, parameters] of Object.entries(MILESTONE_REQUEST_QUERIES)) {
      if (operation.endsWith("purchase-order.pdf")) continue;
      expect(parameters.map(parameter => parameter.name)).toEqual(["projectId", "orderId", "search", "status", "limit", "offset"]);
      expect(parameters.find(parameter => parameter.name === "status")!.schema.enum).toContain("acknowledged");
    }
    for (const query of [{ status: "all" }, { status: "paid" }, { search: "x".repeat(201) }, { search: ["a", "b"] }, { limit: 101 }, { offset: -1 }, { extra: true }]) expect(milestoneRequestListSchema.safeParse(query).success).toBe(false);
  });
  it("requires exact payment evidence and separate request/account versions", () => {
    const input = { ...base, requestRevisionId: "revision", expectedPaymentVersion: 3, transactionId: "transaction", amountPaise: 7434000, paidAt: "2026-12-14T09:00:00.000Z", method: "bank_transfer", reference: "UTR-123", evidenceIds: ["receipt"], reason: "Reviewed completed payment" };
    expect(milestoneRequestApproveRecordSchema.safeParse(input).success).toBe(true);
    expect(milestoneRequestRecordSchema.safeParse(input).success).toBe(true);
    const { amountPaise, paidAt, reason, ...compact } = input;
    expect(milestoneRequestRecordSchema.safeParse(compact).success).toBe(true);
    expect(milestoneRequestApproveRecordSchema.safeParse({ ...compact, reviewedPreparationDigest: "b".repeat(64) }).success).toBe(true);
    for (const patch of [{ evidenceIds: [] }, { amountPaise: 0 }, { amountPaise: 1.2 }, { expectedPaymentVersion: -1 }, { requestRevisionId: undefined }, { reference: "" }, { allocations: [] }]) expect(milestoneRequestApproveRecordSchema.safeParse({ ...input, ...patch }).success).toBe(false);
  });
  it("accepts explicit financial review while rejecting forged identities and invalid paise", () => {
    const review = { opening: { confirmed: true, reconciliationId: "reconciliation", evidenceIds: ["proof"], balances: [{ milestoneId: "advance", amountPaise: 0 }] }, advanceWithholdingPaise: 1200, invoiceAllocations: [{ milestoneId: "advance", grossPaise: 7434000, withholdingPaise: 1200 }] };
    expect(financialReviewSchema.safeParse(review).success).toBe(true);
    for (const patch of [{ advanceWithholdingPaise: -1 }, { advanceWithholdingPaise: 0.5 }, { actorId: "another-user" }, { certificationRequired: false }, { opening: { ...review.opening, confirmed: false } }, { invoiceAllocations: [{ milestoneId: "advance", grossPaise: 1.5, withholdingPaise: 0 }] }]) {
      expect(financialReviewSchema.safeParse({ ...review, ...patch }).success).toBe(false);
    }
    for (const decision of ["reject", "return"]) expect(milestoneRequestDecisionSchema.safeParse({ ...base, decision, reason: "Needs correction" }).success).toBe(true);
  });
  it("validates integer paise, dates, reason and immutable source guards", () => {
    const input = { ...base, action: "create", orderId: "order", milestoneId: "advance", amountPaise: 7434000, dueDate: "2026-12-14", reason: "Saved milestone plan" };
    expect(milestoneRequestCommandSchema.safeParse(input).success).toBe(true);
    for (const extra of [{ amountPaise: 1.5 }, { amountPaise: -1 }, { dueDate: "2026-02-30" }, { actorId: "admin" }, { legacy: true }, { sourceDigest: "stale" }]) expect(milestoneRequestCommandSchema.safeParse({ ...input, ...extra }).success).toBe(false);
    expect(milestoneRequestDecisionSchema.safeParse({ ...base, decision: "return", reason: "" }).success).toBe(false);
    expect(milestoneRequestDecisionSchema.safeParse({ ...base, decision: "approve", reason: "Reviewed schedule" }).success).toBe(true);
  });
  it("keeps Procurement initiation and Super Admin decision routes separate", async () => {
    const auth = { authenticate: vi.fn(async (role: string) => ({ id: role, role })) } as unknown as AuthService;
    const app = express(); app.use(express.json()); app.use("/api/v1", createProcurementMilestonePaymentRequestsRouter(auth, {} as AuditService)); app.use(errorHandler);
    const create = "/api/v1/procurement/projects/a/milestone-payment-requests", decide = "/api/v1/admin/projects/a/milestone-payment-requests/r/decision";
    for (const role of ["finance_head", "super_admin", "vendor", "client"]) await request(app).post(create).set("Authorization", `Bearer ${role}`).send({}).expect(403);
    await request(app).post(create).set("Authorization", "Bearer procurement").send({}).expect(200);
    for (const role of ["procurement", "finance_head", "vendor", "client"]) await request(app).post(decide).set("Authorization", `Bearer ${role}`).send({}).expect(403);
    await request(app).post(decide).set("Authorization", "Bearer super_admin").send({}).expect(200);
    const combined = decide.replace("/decision", "/approve-and-record");
    for (const role of ["procurement", "finance_head", "vendor", "client"]) await request(app).post(combined).set("Authorization", `Bearer ${role}`).send({}).expect(403);
    await request(app).post(combined).set("Authorization", "Bearer super_admin").send({}).expect(200);

    for (const suffix of ["decision", "approve-and-record", "record-payment"]) {
      const financePath = `/api/v1/finance/projects/project-b/milestone-payment-requests/request-c/${suffix}`;
      for (const role of ["procurement", "super_admin", "site_manager", "designer", "vendor", "client"]) await request(app).post(financePath).set("Authorization", `Bearer ${role}`).send({}).expect(403);
      await request(app).post(financePath).expect(401);
      await request(app).post(financePath).set("Authorization", "Bearer finance_head").send({ scope: "unchanged" }).expect(200);
      const method = suffix === "decision" ? service.decide : suffix === "approve-and-record" ? service.approveAndRecord : service.recordPayment;
      expect(method).toHaveBeenLastCalledWith({ id: "finance_head", role: "finance_head" }, "project-b", "request-c", { scope: "unchanged" });
    }
    const record = decide.replace("/decision", "/record-payment");
    await request(app).post(record).set("Authorization", "Bearer super_admin").send({}).expect(200);
    await request(app).post(record).set("Authorization", "Bearer finance_head").send({}).expect(403);
    await request(app).get("/api/v1/finance/milestone-payment-requests").set("Authorization", "Bearer finance_head").expect(404);
    await request(app).get("/api/v1/admin/milestone-payment-requests").set("Authorization", "Bearer finance_head").expect(403);

    await request(app).get("/api/v1/admin/milestone-payment-requests").set("Authorization", "Bearer super_admin").expect(200);
    await request(app).get("/api/v1/admin/milestone-payment-requests").set("Authorization", "Bearer procurement").expect(403);
    for (const audience of ["procurement", "finance", "admin"]) {
      for (const suffix of ["preparation?orderId=order&milestoneId=advance", "request-one"]) {
        const path = `/api/v1/${audience}/projects/a/milestone-payment-requests/${suffix}`;
        for (const role of ["client", "vendor", "designer"]) await request(app).get(path).set("Authorization", `Bearer ${role}`).expect(403);
        const role = audience === "admin" ? "super_admin" : audience === "finance" ? "finance_head" : "procurement";
        const result = await request(app).get(path).set("Authorization", `Bearer ${role}`).expect(200);
        expect(result.headers["cache-control"]).toBe("private, no-store");
      }
    }
  });
  it("returns private revision-guarded purchase order PDFs only to the scoped audience", async () => {
    const auth = { authenticate: vi.fn(async (role: string) => ({ id: role, role })) } as unknown as AuthService;
    const app = express(); app.use("/api/v1", createProcurementMilestonePaymentRequestsRouter(auth, {} as AuditService)); app.use(errorHandler);
    for (const [audience, role] of [["admin", "super_admin"], ["finance", "finance_head"]]) {
      const path = `/api/v1/${audience}/projects/project-a/milestone-payment-requests/request-a/purchase-order.pdf`;
      await request(app).get(path).expect(401);
      for (const denied of ["procurement", "vendor", "client", audience === "admin" ? "finance_head" : "super_admin"]) await request(app).get(path).set("Authorization", `Bearer ${denied}`).expect(403);
      await request(app).get(path).set("Authorization", `Bearer ${role}`).expect(400);
      const res = await request(app).get(path).query({ requestRevisionId: "revision", preparationDigest: "b".repeat(64), sourceDigest: "a".repeat(64) }).set("Authorization", `Bearer ${role}`).expect(200);
      expect(res.headers["content-type"]).toContain("application/pdf");
      expect(res.headers["cache-control"]).toBe("private, no-store");
      expect(res.headers["x-content-type-options"]).toBe("nosniff");
      expect(pdf).toHaveBeenLastCalledWith({ id: role, role }, "project-a", "request-a", { requestRevisionId: "revision", preparationDigest: "b".repeat(64), sourceDigest: "a".repeat(64) });
    }
  });

});
