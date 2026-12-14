import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthService } from "../src/services/auth.service.js";
import type { AuditService } from "../src/services/audit.service.js";
import { createProcurementMilestonePaymentRequestsRouter } from "../src/routes/procurement-milestone-payment-requests.js";
import { adminCertificationSchema } from "../src/services/procurement-milestone-payment-requests/certification.js";
import { HUMAN_JWT_OPERATIONS, type HumanJwtOperationKey } from "../src/domain/route-operations.js";
import { requireOperation } from "../src/middleware/authorization.js";
import { errorHandler } from "../src/middleware/errors.js";
import { openApiDocument } from "../src/openapi.js";

const mocks = vi.hoisted(() => ({ certificationRead: vi.fn(async () => ({ status: "not_requested" })), certificationCommand: vi.fn(async () => ({ status: "requested" })), invoiceGet: vi.fn(async () => ({ assessment: null })), invoiceSave: vi.fn(async () => ({ version: 1 })) }));
vi.mock("../src/services/procurement-milestone-payment-requests/certification.js", async importOriginal => ({
  ...await importOriginal<typeof import("../src/services/procurement-milestone-payment-requests/certification.js")>(),
  createAdminMilestoneCertificationService: () => ({ read: mocks.certificationRead, command: mocks.certificationCommand })
}));
vi.mock("../src/services/project-purchase-order-invoice-assessment.service.js", () => ({ createProjectPurchaseOrderInvoiceAssessmentService: () => ({ get: mocks.invoiceGet, save: mocks.invoiceSave }) }));
vi.mock("../src/services/procurement-milestone-payment-requests.service.js", () => ({ createProcurementMilestonePaymentRequestsService: () => ({}) }));

const prefix = "/admin/projects/:projectId/milestone-payment-requests/:requestId";
const path = "/api/v1/admin/projects/project-alpha/milestone-payment-requests/request-beta";
const command = { action: "certify", expectedVersion: 2, sourceToken: "stored-token", currentSourceToken: "current-token", idempotencyKey: "synthetic-certify-key", reason: "Reviewed issued milestone", slot: "finance_head" };
function app() {
  const auth = { authenticate: vi.fn(async (role: string) => ({ id: `actor-${role}`, role })) } as unknown as AuthService;
  const instance = express(); instance.use(express.json());
  instance.use("/api/v1", createProcurementMilestonePaymentRequestsRouter(auth, {} as AuditService));
  instance.use(errorHandler); return instance;
}
beforeEach(() => vi.clearAllMocks());

describe("Super Admin payment setup route boundary", () => {
  it.each(["invoice-assessment"])("restricts %s reads and writes to Admin, preserving URL scope", async endpoint => {
    const server = app();
    for (const role of ["procurement", "finance_head", "site_manager", "designer", "vendor", "client"]) {
      await request(server).get(`${path}/${endpoint}`).set("Authorization", `Bearer ${role}`).expect(403);
      await request(server).post(`${path}/${endpoint}`).set("Authorization", `Bearer ${role}`).send(command).expect(403);
    }
    expect(mocks.certificationRead).not.toHaveBeenCalled(); expect(mocks.invoiceGet).not.toHaveBeenCalled();
    expect(mocks.certificationCommand).not.toHaveBeenCalled(); expect(mocks.invoiceSave).not.toHaveBeenCalled();
    await request(server).get(`${path}/${endpoint}`).expect(401);
    const read = await request(server).get(`${path}/${endpoint}`).set("Authorization", "Bearer super_admin").expect(200);
    expect(read.headers["cache-control"]).toBe("private, no-store");
    await request(server).post(`${path}/${endpoint}`).set("Authorization", "Bearer super_admin").send(command).expect(200);
    const actor = { id: "actor-super_admin", role: "super_admin" };
    if (endpoint === "certification") {
      expect(mocks.certificationRead).toHaveBeenCalledExactlyOnceWith(actor, "project-alpha", "request-beta");
      expect(mocks.certificationCommand).toHaveBeenCalledExactlyOnceWith(actor, "project-alpha", "request-beta", command);
    } else {
      expect(mocks.invoiceGet).toHaveBeenCalledExactlyOnceWith(actor, "", { projectId: "project-alpha", requestId: "request-beta" });
      expect(mocks.invoiceSave).toHaveBeenCalledExactlyOnceWith(actor, "", command, { projectId: "project-alpha", requestId: "request-beta" });
    }
  });

  it("retires request certification endpoints and their public operation inventory", async () => {
    for (const method of ["get", "post"] as const) {
      await request(app())[method](`${path}/certification`).set("Authorization", "Bearer super_admin").send(command).expect(404);
      expect(HUMAN_JWT_OPERATIONS[`${method.toUpperCase()} ${prefix}/certification` as HumanJwtOperationKey]).toBeUndefined();
    }
    expect(openApiDocument.paths[`${prefix}/certification`.replace(/:([A-Za-z]+)/g, "{$1}")]).toBeUndefined();
    expect(mocks.certificationRead).not.toHaveBeenCalled();
    expect(mocks.certificationCommand).not.toHaveBeenCalled();
  });

  it("retains personal PM and Finance operation denial for Admin", async () => {
    const personal = ["POST /projects/:projectId/pm/certifications", "POST /projects/:projectId/pm/certifications/:certificationId/actions", "GET /finance/work-orders/:orderId/invoice-assessment", "POST /finance/work-orders/:orderId/invoice-assessment"] as const;
    for (const key of personal) {
      expect(HUMAN_JWT_OPERATIONS[key]).toMatchObject({ operationClass: "personal", superAdminBehavior: "deny_personal" });
      const server = express(); server.use((req, _res, next) => { req.authenticatedUser = { id: "admin-a", role: "super_admin" } as never; next(); });
      server.all("/personal", requireOperation(key), (_req, res) => res.sendStatus(200)); server.use(errorHandler);
      await request(server).post("/personal").expect(403);
    }
  });

  it("documents all scoped Admin operations and required POST bodies", () => {
    for (const suffix of ["invoice-assessment"]) for (const method of ["GET", "POST"]) {
      const key = `${method} ${prefix}/${suffix}` as HumanJwtOperationKey;
      expect(HUMAN_JWT_OPERATIONS[key]).toMatchObject({ permission: "procurement.lifecycle.admin_manage", operationClass: "admin", superAdminBehavior: "admin_override" });
      const documented = openApiDocument.paths[`${prefix}/${suffix}`.replace(/:([A-Za-z]+)/g, "{$1}")] as Record<string, any>;
      expect(documented?.[method.toLowerCase()]).toBeDefined();
      expect(documented[method.toLowerCase()].responses["2XX"]).toBeDefined();
      if (method === "POST") expect(documented.post.requestBody.required).toBe(true);
    }
  });

  it("documents direct Finance and Admin payment operations with separate authority", () => {
    for (const audience of ["finance", "admin"]) for (const suffix of ["decision", "approve-and-record", "record-payment"]) {
      const route = `/${audience}/projects/:projectId/milestone-payment-requests/:requestId/${suffix}`;
      const key = `POST ${route}` as HumanJwtOperationKey;
      expect(HUMAN_JWT_OPERATIONS[key]).toMatchObject(audience === "admin"
        ? { permission: "procurement.lifecycle.admin_manage", operationClass: "admin", superAdminBehavior: "admin_override" }
        : { permission: "finance.procurement_payments.manage", operationClass: "personal", superAdminBehavior: "deny_personal" });
      const documented = openApiDocument.paths[route.replace(/:([A-Za-z]+)/g, "{$1}")] as Record<string, any>;
      expect(documented.post.requestBody.required).toBe(true);
      expect(documented.post.responses["2XX"]).toBeDefined();
    }
  });

  it("validates explicit slot, source versions and authority without client-supplied identity", () => {
    expect(adminCertificationSchema.parse(command)).toEqual(command);
    for (const patch of [{ slot: undefined }, { slot: "super_admin" }, { slot: "client" }, { sourceToken: null }, { currentSourceToken: "" }, { expectedVersion: -1 }, { expectedVersion: 1.5 }, { reason: "" }, { actorId: "someone-else" }, { orderId: "foreign-order" }, { authority: "super_admin_override" }]) {
      expect(adminCertificationSchema.safeParse({ ...command, ...patch }).success).toBe(false);
    }
    const { slot: _slot, ...withoutSlot } = command;
    for (const action of ["create", "reconcile"]) {
      expect(adminCertificationSchema.safeParse({ ...withoutSlot, action }).success).toBe(true);
      expect(adminCertificationSchema.safeParse({ ...command, action }).success).toBe(false);
    }
  });
});
