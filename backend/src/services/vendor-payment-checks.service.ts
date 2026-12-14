import { approvedEstimateLineItemKey } from "../domain/estimate-line-item.js";
import { EstimateClientReviewRoundModel } from "../models/EstimateClientReviewRound.js";
import mongoose, { type ClientSession } from "mongoose";
import { createHash } from "node:crypto";
import type { VendorPaymentCheck, VendorPaymentChecksPage } from "../contracts/vendor-payment-checks.js";
import { acknowledgeVendorPaymentInput, vendorPaymentChecksQuery, summarizeVendorPaymentChecks, matchesVendorPaymentSearch } from "../domain/vendor-payment-checks.js";
import { lcDigest, lcParse } from "../domain/procurement-lifecycle.js";
import { ApiError } from "../middleware/errors.js";
import { ProcurementPaymentAccountModel } from "../models/ProcurementPaymentAccount.js";
import { ProcurementPaymentTransactionModel } from "../models/ProcurementPaymentTransaction.js";
import { ProcurementPaymentCorrectionModel } from "../models/ProcurementPaymentCorrection.js";
import { ProcurementPaymentAuthorizationModel } from "../models/ProcurementPaymentAuthorization.js";
import { ProcurementBasketAwardRevisionModel } from "../models/ProcurementBasketTender.js";
import { ProcurementLifecycleEvidenceModel } from "../models/ProcurementLifecycleEvidence.js";
import { VendorPaymentAcknowledgementModel } from "../models/VendorPaymentAcknowledgement.js";
import { ProjectPurchaseOrderModel } from "../models/ProjectPurchaseOrder.js";
import { ProjectPurchaseOrderRevisionModel } from "../models/ProjectPurchaseOrderRevision.js";
import { ProjectModel } from "../models/Project.js";
import { PmcPaymentRequestModel } from "../models/PmcPaymentRequest.js";
import { requirePmcRequest } from "./pmc-client-payments/access.js";
import { classifyIssuedLines } from "./pmc-client-payments/source.js";
import { readPmcPaymentRequest } from "./pmc-client-payments.service.js";
import { requireExecutionActor } from "./vendor-execution-access.js";
import type { PublicUser } from "./auth.service.js";
import type { AuditService } from "./audit.service.js";
import type { FileStorage } from "../storage/storage.js";

type Row = Record<string, any>;
const missing = () => new ApiError(404, "VENDOR_PAYMENT_NOT_FOUND", "This payment is unavailable.");
const conflict = (message: string) => new ApiError(409, "VENDOR_PAYMENT_CONFLICT", message);
const iso = (value: unknown) => new Date(value as string).toISOString();
const transaction = <T>(fn: (session: ClientSession) => Promise<T>) => mongoose.connection.transaction(fn,
  { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" }, readPreference: "primary" });

async function requireVendor(actor: PublicUser, session: ClientSession, mutation = false) {
  if (actor.role !== "vendor" || !actor.vendorId) throw missing();
  await requireExecutionActor(actor, session, mutation);
}

async function ownedPayment(actor: PublicUser, id: string, session: ClientSession): Promise<Row> {
  const payment = await ProcurementPaymentTransactionModel.findOne({ _id: id, vendorId: actor.vendorId }).session(session).lean() as Row | null;
  if (!payment) throw missing();
  const order = await ProjectPurchaseOrderModel.exists({ _id: payment.orderId, projectId: payment.projectId, vendorId: actor.vendorId }).session(session);
  if (!order) throw missing();
  return payment;
}

async function issuedMainLineScope(projectId: string, revision: Row | null, applicableLineIds: Set<string>, session: ClientSession): Promise<NonNullable<VendorPaymentCheck["mainLineScope"]>> {
  const result: NonNullable<VendorPaymentCheck["mainLineScope"]> = [];
  for (const line of revision?.lines ?? []) {
    if (!applicableLineIds.has(String(line.id))) continue;
    const review = line.estimateReviewRoundId && line.estimateId && Number.isSafeInteger(line.estimateVersion)
      ? await EstimateClientReviewRoundModel.findOne({ _id: line.estimateReviewRoundId, projectId, estimateId: line.estimateId, estimateVersion: line.estimateVersion, status: "approved" }).session(session).lean() as Row | null : null;
    const matches = (review?.estimateSnapshot?.lineItems ?? []).filter((entry: Row, index: number) => entry.included && approvedEstimateLineItemKey({ id: entry.id, estimateId: line.estimateId, estimateVersion: line.estimateVersion, index }) === line.sourceLineItemKey);
    const source = matches.length === 1 ? matches[0] : null;
    const mainLineId = typeof source?.mainLineId === "string" && source.mainLineId.trim() ? source.mainLineId : null;
    result.push({ orderLineId: String(line.id), itemName: String(line.itemName ?? "Issued item"), mainLineId,
      mainLineName: mainLineId && typeof source?.mainLineName === "string" && source.mainLineName.trim() ? source.mainLineName : null });
  }
  return result;
}

async function lisnoRow(actor: PublicUser, payment: Row, session: ClientSession): Promise<VendorPaymentCheck | null> {
  const scope = { projectId: payment.projectId, orderId: payment.orderId };
  const order = await ProjectPurchaseOrderModel.findOne({ _id: payment.orderId, projectId: payment.projectId, vendorId: actor.vendorId }).session(session).lean() as Row | null;
  const project = await ProjectModel.findById(payment.projectId).select({ name: 1 }).session(session).lean();
  if (!order || !project || payment.vendorId !== actor.vendorId) return null;
  const revision = await ProjectPurchaseOrderRevisionModel.findOne({ _id: payment.orderRevisionId, ...scope, vendorId: actor.vendorId }).session(session).lean() as Row | null;
  const blockers: VendorPaymentCheck["blockers"] = [];
  const applicableLineIds = new Set<string>();
  try {
    if (!revision || !Array.isArray(revision.lines)) throw new Error("Missing issued revision");
    const lines = await classifyIssuedLines(payment.projectId, revision.lines, session);
    for (const line of lines) if (line.route === "lisno_finance") applicableLineIds.add(line.orderLineId);
    if (!applicableLineIds.size) throw new Error("No Lisno payment scope");
  } catch {
    blockers.push({ code: "VENDOR_PAYMENT_SOURCE_UNAVAILABLE", message: "The original issued payment scope requires review before acknowledgement." });
  }
  const account = await ProcurementPaymentAccountModel.findOne({ ...scope, vendorId: actor.vendorId }).select({ _id: 1 }).session(session).lean();
  if (!account) blockers.push({ code: "VENDOR_PAYMENT_SOURCE_UNAVAILABLE", message: "The payment record requires Finance review before acknowledgement." });
  const reversal = await ProcurementPaymentCorrectionModel.exists({ ...scope, transactionId: payment._id, kind: "reversal" }).session(session);
  const replacement = await ProcurementPaymentTransactionModel.exists({ ...scope, vendorId: actor.vendorId, replacesTransactionId: payment._id }).session(session);
  if (reversal || replacement) blockers.push({ code: "VENDOR_PAYMENT_REVERSED", message: "This payment was reversed or replaced. Check the replacement payment separately." });
  const acknowledgement = await VendorPaymentAcknowledgementModel.findOne({ transactionId: payment._id, ...scope, vendorId: actor.vendorId }).session(session).lean() as Row | null;
  const authorization = await ProcurementPaymentAuthorizationModel.findOne({ _id: payment.authorizationId, ...scope, vendorId: actor.vendorId, orderRevisionId: payment.orderRevisionId }).session(session).lean() as Row | null;
  if (!authorization) blockers.push({ code: "VENDOR_PAYMENT_SOURCE_UNAVAILABLE", message: "The original payment authorization requires Finance review before acknowledgement." });
  const proposal = authorization ? await ProcurementBasketAwardRevisionModel.findOne({ _id: authorization.proposalRevisionId, projectId: payment.projectId, vendorId: actor.vendorId }).select({ milestones: 1 }).session(session).lean() as Row | null : null;
  const files = await ProcurementLifecycleEvidenceModel.find({ _id: { $in: payment.evidenceIds }, projectId: payment.projectId, entityId: payment._id, purpose: "payment" }).session(session).lean() as Row[];
  const acknowledgedAt = acknowledgement ? iso(acknowledgement.acknowledgedAt) : null;
  return {
    id: String(payment._id), source: "lisno", payer: "lisno", projectId: payment.projectId, projectName: String(project.name),
    orderId: payment.orderId, orderNumber: String(order.orderNumber), vendorId: payment.vendorId, amountPaise: payment.amountPaise,
    paidAt: iso(payment.paidAt), recordedAt: iso(payment.recordedAt), method: payment.method, reference: payment.reference,
    mainLineScope: await issuedMainLineScope(payment.projectId, revision, applicableLineIds, session),
    milestones: (payment.allocations as Row[]).map(part => ({ id: part.milestoneId,
      name: String(proposal?.milestones?.find((milestone: Row) => milestone.id === part.milestoneId)?.name ?? part.milestoneId), amountPaise: part.amountPaise })),
    status: reversal || replacement ? "reversed" : acknowledgedAt ? "acknowledged" : blockers.length ? "unavailable" : "pending",
    acknowledgedAt, canAcknowledge: !acknowledgedAt && !blockers.length, blockers,
    evidence: files.map(file => ({ id: String(file._id), fileName: file.originalFilename, mimeType: file.mimeType })), pmc: null
  };
}

export function createVendorPaymentChecksService(deps: { storage: FileStorage; audit: AuditService; now?: () => Date }) {
  const now = deps.now ?? (() => new Date());
  return {
    async list(actor: PublicUser, query: unknown = {}): Promise<VendorPaymentChecksPage> {
      const page = lcParse(vendorPaymentChecksQuery, query);
      return transaction(async session => {
        await requireVendor(actor, session);
        const rows: VendorPaymentCheck[] = [];
        const requests = await PmcPaymentRequestModel.find({ vendorId: actor.vendorId }).session(session).lean() as Row[];
        for (const request of requests) {
          try { await requirePmcRequest(actor, request, session); }
          catch (error) { if (error instanceof ApiError && error.status === 404) continue; throw error; }
          const current = await readPmcPaymentRequest(actor, request, session);
          for (const receipt of current.receipts) rows.push({
            id: receipt.id, source: "pmc", payer: "client", projectId: current.projectId, projectName: current.projectName,
            orderId: current.orderId, orderNumber: current.orderNumber, vendorId: current.vendorId, amountPaise: receipt.amountPaise,
            paidAt: receipt.paidOn, recordedAt: receipt.submittedAt, method: receipt.method, reference: receipt.reference,
            milestones: [{ id: current.milestoneId, name: current.milestoneName, amountPaise: receipt.amountPaise }],
            status: receipt.acknowledgedAt ? "acknowledged" : receipt.canAcknowledge ? "pending" : "unavailable",
            acknowledgedAt: receipt.acknowledgedAt, canAcknowledge: receipt.canAcknowledge, blockers: current.blockers,
            evidence: [{ id: receipt.id, fileName: receipt.fileName, mimeType: receipt.mimeType }],
            pmc: { requestId: current.id, expectedVersion: receipt.version, expectedRequestVersion: current.version }
          });
        }
        const payments = await ProcurementPaymentTransactionModel.find({ vendorId: actor.vendorId }).session(session).lean() as Row[];
        for (const payment of payments) { const row = await lisnoRow(actor, payment, session); if (row) rows.push(row); }
        const summary = summarizeVendorPaymentChecks(rows);
        // Apply filtering and one deterministic ordering before slicing either source.
        const matching = rows.filter(row => page.status === "all" || page.status === "pending" && row.canAcknowledge
          || page.status === "acknowledged" && row.acknowledgedAt !== null)
          .filter(row => matchesVendorPaymentSearch(row, page.search))
          .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt) || a.source.localeCompare(b.source) || a.id.localeCompare(b.id));
        return { items: matching.slice(page.offset, page.offset + page.limit), total: matching.length, limit: page.limit, offset: page.offset, summary };
      });
    },
    async acknowledge(actor: PublicUser, transactionId: string, value: unknown): Promise<VendorPaymentCheck> {
      const input = lcParse(acknowledgeVendorPaymentInput, value);
      return transaction(async session => {
        await requireVendor(actor, session, true);
        const payment = await ownedPayment(actor, transactionId, session);
        const replay = await VendorPaymentAcknowledgementModel.findOne({ actorId: actor.id, idempotencyKey: input.idempotencyKey }).session(session).lean();
        if (replay) {
          if (replay.transactionId !== transactionId || replay.vendorId !== actor.vendorId) throw conflict("This request key was used for a different payment.");
          const row = await lisnoRow(actor, payment, session); if (!row) throw missing(); return row;
        }
        // All Finance payment mutations write this same account document. This fence
        // serializes acknowledgements with reversals without changing financial CAS versions.
        const fenced = await ProcurementPaymentAccountModel.updateOne({ projectId: payment.projectId, orderId: payment.orderId, vendorId: actor.vendorId },
          { $inc: { acknowledgementEpoch: 1 } }, { session });
        if (fenced.matchedCount !== 1) throw conflict("The payment record is unavailable. Refresh before acknowledging.");
        const row = await lisnoRow(actor, payment, session);
        if (!row) throw missing();
        if (!row.canAcknowledge) throw conflict(row.blockers[0]?.message ?? "This payment is already acknowledged.");
        const acknowledgedAt = now();
        await VendorPaymentAcknowledgementModel.create([{ _id: `vendor-payment-ack-${lcDigest([actor.id, input.idempotencyKey])}`,
          transactionId, projectId: payment.projectId, orderId: payment.orderId, vendorId: actor.vendorId,
          actorId: actor.id, idempotencyKey: input.idempotencyKey, acknowledgedAt }], { session });
        await deps.audit.appendInMongoTransaction({ actorId: actor.id, action: "vendor_payment.acknowledged", entityType: "vendor_payment", entityId: transactionId,
          occurredAt: acknowledgedAt.toISOString(), newValues: { projectId: payment.projectId, orderId: payment.orderId, vendorId: actor.vendorId } }, session);
        return { ...row, status: "acknowledged", acknowledgedAt: acknowledgedAt.toISOString(), canAcknowledge: false };
      });
    },
    async file(actor: PublicUser, transactionId: string, evidenceId: string) {
      const read = async (session: ClientSession) => {
        await requireVendor(actor, session);
        const payment = await ownedPayment(actor, transactionId, session);
        if (!payment.evidenceIds.includes(evidenceId)) throw missing();
        const evidence = await ProcurementLifecycleEvidenceModel.findOne({ _id: evidenceId, projectId: payment.projectId, entityId: transactionId, purpose: "payment" })
          .select("+storageReference +sha256").session(session).lean() as Row | null;
        if (!evidence) throw missing(); return evidence;
      };
      const file = await transaction(read);
      const bytes = await deps.storage.read(file.storageReference);
      if (bytes.length !== file.byteSize || createHash("sha256").update(bytes).digest("hex") !== file.sha256) throw missing();
      await transaction(read);
      return { bytes, filename: String(file.originalFilename), mimeType: String(file.mimeType) };
    }
  };
}
