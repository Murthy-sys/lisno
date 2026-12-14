import { milestoneRequestEligibility } from "./procurement-milestone-payment-requests/eligibility.js";
import { activateMilestoneRequests } from "./procurement-milestone-payment-requests/reservations.js";
import { vendorPaymentCoverage } from "../domain/vendor-payment-coverage.js";
import { notifyVendorPaymentRequest } from "./vendor-payment-requests/notifications.js";
import mongoose, { type ClientSession } from "mongoose";
import type { VendorPaymentWorkspace, VendorPaymentRequest, VendorPaymentRequestsPage } from "../contracts/vendor-payment-requests.js";
import { createVendorPaymentRequestSchema, decideVendorPaymentRequestSchema } from "../domain/vendor-payment-requests.js";
import { lcDigest, lcParse, lcSum } from "../domain/procurement-lifecycle.js";
import { ApiError } from "../middleware/errors.js";
import type { PublicUser } from "./auth.service.js";
import type { AuditService } from "./audit.service.js";
import { ProjectPurchaseOrderModel } from "../models/ProjectPurchaseOrder.js";
import { VendorPaymentRequestModel } from "../models/VendorPaymentRequest.js";
import { PmcPaymentRequestModel } from "../models/PmcPaymentRequest.js";
import { requireExecutionActor } from "./vendor-execution-access.js";
import { requirePmcProject } from "./pmc-client-payments/access.js";
import { requireLifecycleProject } from "./procurement-lifecycle/access.js";
import { resolvePmcOrderRouting } from "./pmc-client-payments/source.js";
import { assertDesignSignoffForProcurement } from "./design-signoff.service.js";
import { notifyPmcPaymentTransition } from "./pmc-payment-notifications.service.js";
import { financeRequestDto, pmcVendorRequestDto, projectVendorPaymentOrder, type Row } from "./vendor-payment-requests/projection.js";
const missing = () => new ApiError(404, "VENDOR_PAYMENT_REQUEST_NOT_FOUND", "This payment request is unavailable.");
const conflict = (message: string) => new ApiError(409, "VENDOR_PAYMENT_REQUEST_CONFLICT", message);
const transaction = <T>(fn: (session: ClientSession) => Promise<T>) => mongoose.connection.transaction(fn, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" }, readPreference: "primary" });
async function requireVendor(actor: PublicUser, session: ClientSession, mutation = false) {
  if (actor.role !== "vendor" || !actor.vendorId) throw missing();
  await requireExecutionActor(actor, session, mutation);
}
async function ownOrder(actor: PublicUser, projectId: string, orderId: string, session: ClientSession) {
  if (!await ProjectPurchaseOrderModel.exists({ _id: orderId, projectId, vendorId: actor.vendorId, approvedRevisionId: { $type: "string" } }).session(session)) throw missing();
}
export function createVendorPaymentRequestsService(deps: { audit: AuditService; now?: () => Date }) {
  const now = deps.now ?? (() => new Date());
  const audit = async (actor: PublicUser, action: string, id: string, projectId: string, session: ClientSession) => deps.audit.appendInMongoTransaction({ actorId: actor.id, action: "procurement_lifecycle_action_recorded", entityType: "vendor_payment_request", entityId: id, occurredAt: now().toISOString(), newValues: { projectId, action } }, session);
  return {
    async workspace(actor: PublicUser): Promise<VendorPaymentWorkspace> {
      return transaction(async session => {
        await requireVendor(actor, session);
        const issued = await ProjectPurchaseOrderModel.find({ vendorId: actor.vendorId, approvedRevisionId: { $type: "string" } }).sort({ projectId: 1, _id: 1 }).session(session).lean();
        const orders: VendorPaymentWorkspace["orders"] = [];
        for (const order of issued) orders.push(await projectVendorPaymentOrder(actor, String(order.projectId), String(order._id), session));
        const requests: VendorPaymentRequest[] = [];
        for (const row of await VendorPaymentRequestModel.find({ vendorId: actor.vendorId }).sort({ createdAt: -1 }).session(session).lean() as Row[]) {
          await ownOrder(actor, row.projectId, row.orderId, session); requests.push(await financeRequestDto(actor, row, session));
        }
        for (const row of await PmcPaymentRequestModel.find({ vendorId: actor.vendorId, origin: "vendor" }).sort({ createdAt: -1 }).session(session).lean() as Row[]) {
          await ownOrder(actor, row.projectId, row.orderId, session); requests.push(await pmcVendorRequestDto(actor, row, session));
        }
        const sum = (key: "approvedTotalPaise" | "paidPaise" | "balancePaise") => orders.some(o => o[key] === null) ? null : lcSum(orders.map(o => o[key]!));
        return { summary: { ...vendorPaymentCoverage(orders), incompleteOrderCount: orders.filter(o => o.approvedTotalPaise === null || o.paidPaise === null || o.balancePaise === null).length, approvedTotalPaise: sum("approvedTotalPaise"), paidPaise: sum("paidPaise"), balancePaise: sum("balancePaise") }, orders, requests: requests.sort((a,b) => b.createdAt.localeCompare(a.createdAt)) };
      });
    },
    async list(actor: PublicUser, projectId: string): Promise<VendorPaymentRequestsPage> {
      return transaction(async session => {
        if (!["finance_head", "procurement"].includes(actor.role)) throw missing();
        await requireLifecycleProject(actor, projectId, session);
        const items: VendorPaymentRequest[] = [];
        for (const row of await VendorPaymentRequestModel.find({ projectId }).sort({ createdAt: -1 }).session(session).lean() as Row[]) items.push(await financeRequestDto(actor, row, session));
        if (actor.role === "procurement") for (const row of await PmcPaymentRequestModel.find({ projectId, origin: "vendor" }).sort({ createdAt: -1 }).session(session).lean() as Row[]) items.push(await pmcVendorRequestDto(actor, row, session));
        return { items: items.sort((a,b) => b.createdAt.localeCompare(a.createdAt)) };
      });
    },
    async request(actor: PublicUser, projectId: string, value: unknown): Promise<VendorPaymentRequest> {
      const input = lcParse(createVendorPaymentRequestSchema, value), digest = lcDigest(input);
      return transaction(async session => {
        await requireVendor(actor, session, true);
        await ownOrder(actor, projectId, input.orderId, session);
        const project = await requirePmcProject(actor, projectId, session, true);
        const id = `vendor-payment-${lcDigest([projectId, actor.id, input.idempotencyKey])}`;
        const replay = await VendorPaymentRequestModel.findById(id).session(session).lean() as Row | null;
        const pmcReplay = await PmcPaymentRequestModel.findById(id).session(session).lean() as Row | null;
        if (replay || pmcReplay) {
          const row = (replay ?? pmcReplay)!;
          if (row.requestDigest !== digest || row.vendorId !== actor.vendorId) throw conflict("This request key was used for different details.");
          return replay ? financeRequestDto(actor, row, session) : pmcVendorRequestDto(actor, row, session);
        }
        const eligibility = await milestoneRequestEligibility(projectId, input.orderId, session);
        if (eligibility.eligible) throw conflict("Procurement raises new non-PMC milestone payment requests.");
        if (eligibility.blockers[0]?.code !== "PMC_FLOW_UNCHANGED") throw conflict("The project payment classification is unavailable.");
        await assertDesignSignoffForProcurement(projectId, session);
        const source = await resolvePmcOrderRouting(projectId, input.orderId, session, { lock: true });
        if (!source.available || source.vendorId !== actor.vendorId || source.sourceDigest !== input.sourceDigest || source.orderRevisionId !== input.orderRevisionId) throw conflict("The issued scope changed. Refresh before requesting payment.");
        const projection = await projectVendorPaymentOrder(actor, projectId, input.orderId, session);
        const line = projection.scopes.find(r => r.orderLineId === input.orderLineId);
        const opportunity = line?.nextPayments.find(r => r.milestoneId === input.milestoneId);
        if (!line || !opportunity?.canRequest || opportunity.availableToRequestPaise === null || input.amountPaise > opportunity.availableToRequestPaise) throw conflict(opportunity?.blockers[0]?.message ?? "The request exceeds the current eligible amount. Refresh payment details.");
        const common: Row = { _id: id, projectId, vendorId: source.vendorId, vendorName: source.vendorName, orderId: source.orderId, orderNumber: source.orderNumber,
          orderRevisionId: source.orderRevisionId, sourceDigest: source.sourceDigest, milestoneId: opportunity.milestoneId, milestoneName: opportunity.milestoneName,
          amountPaise: input.amountPaise, dueDate: input.dueDate, approvalStatus: "pending", version: 1, createdAt: now(), createdById: actor.id, idempotencyKey: input.idempotencyKey, requestDigest: digest };
        if (line.route === "client_to_vendor") {
          const milestone = source.milestones.find(m => m.id === input.milestoneId)!;
          const row = { ...common, clientId: project.clientId, proposalRevisionId: source.proposalRevisionId, itemNames: [line.mainLineName],
            milestoneAllocations: milestone.allocations.filter(a => a.route === "client_to_vendor"), origin: "vendor", vendorOrderLineId: line.orderLineId,
            ...(line.mainLineId ? { vendorMainLineId: line.mainLineId } : {}), vendorMainLineName: line.mainLineName };
          await PmcPaymentRequestModel.create([row], { session });
          await audit(actor, "vendor_pmc_payment_requested", id, projectId, session);
          await notifyPmcPaymentTransition(session, { kind: "requested", request: { _id: id, projectId, clientId: project.clientId, vendorId: source.vendorId, version: 1 }, actor, occurredAt: now().toISOString() });
          return pmcVendorRequestDto(actor, row, session);
        }
        const row = { ...common, orderLineId: line.orderLineId, sourceLineItemKey: line.sourceLineItemKey, mainLineId: line.mainLineId, mainLineName: line.mainLineName };
        await VendorPaymentRequestModel.create([row], { session });
        await audit(actor, "vendor_finance_payment_requested", id, projectId, session);
        await notifyVendorPaymentRequest(session, { _id: id, projectId, vendorId: source.vendorId }, actor, "requested", now());
        return financeRequestDto(actor, row, session);
      });
    },
    async decide(actor: PublicUser, projectId: string, requestId: string, value: unknown): Promise<VendorPaymentRequest> {
      const input = lcParse(decideVendorPaymentRequestSchema, value), digest = lcDigest(input);
      return transaction(async session => {
        if (actor.role !== "finance_head") throw missing();
        await requireLifecycleProject(actor, projectId, session, true);
        const row = await VendorPaymentRequestModel.findOne({ _id: requestId, projectId }).session(session).lean() as Row | null;
        if (!row) throw missing();
        if (row.decision) {
          if (row.decision.actorId === actor.id && row.decision.idempotencyKey === input.idempotencyKey && row.decision.digest === digest) return financeRequestDto(actor, row, session);
          throw conflict("This request already has a Finance decision.");
        }
        const eligibility = await milestoneRequestEligibility(projectId, row.orderId, session);
        if (eligibility.eligible) {
          await activateMilestoneRequests(projectId, session, now());
          if (input.decision === "approve") throw conflict("Procurement must raise a new non-PMC milestone request for Super Admin approval.");
        } else if (eligibility.blockers[0]?.code !== "PMC_FLOW_UNCHANGED" && input.decision === "approve") throw conflict("The project payment classification is unavailable.");
        await resolvePmcOrderRouting(projectId, row.orderId, session, { lock: true });
        const dto = await financeRequestDto(actor, row, session);
        if (!(input.decision === "approve" ? dto.canApprove : dto.canReject) || row.version !== input.expectedVersion) throw conflict(dto.blockers[0]?.message ?? "This request changed. Refresh before deciding.");
        const approvalStatus = input.decision === "approve" ? "approved" : "rejected";
        const decision = { actorId: actor.id, at: now(), decision: input.decision, reason: input.reason ?? null, idempotencyKey: input.idempotencyKey, digest };
        const updated = await VendorPaymentRequestModel.updateOne({ _id: requestId, projectId, version: input.expectedVersion, approvalStatus: "pending" }, { $set: { approvalStatus, decision }, $inc: { version: 1 } }, { session });
        if (updated.matchedCount !== 1) throw conflict("This request changed. Refresh before deciding.");
        await audit(actor, `vendor_finance_payment_${approvalStatus}`, requestId, projectId, session);
        await notifyVendorPaymentRequest(session, { _id: requestId, projectId, vendorId: row.vendorId }, actor, approvalStatus, now());
        return financeRequestDto(actor, { ...row, approvalStatus, decision, version: row.version + 1 }, session);
      });
    }
  };
}
