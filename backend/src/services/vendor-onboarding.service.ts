import { createHash, randomBytes, randomUUID } from "node:crypto";
import mongoose, { type ClientSession } from "mongoose";
import { z } from "zod";
import type { VendorKpiRequestInput, VendorOnboardingSummary } from "../contracts/vendor-kpi.js";
import { hasPermission } from "../domain/authorization.js";
import { VENDOR_KPI_RUBRIC_VERSION, type VendorKpiVendorType } from "../domain/vendor-kpi.js";
import { ApiError } from "../middleware/errors.js";
import { AiEstimatorKnowledgeVendorModel } from "../models/AiEstimatorKnowledgeVendor.js";
import { VendorKpiAssessmentModel } from "../models/VendorKpiAssessment.js";
import { VendorKpiRequestModel } from "../models/VendorKpiRequest.js";
import { VendorInductionRequestModel, VendorInductionReviewModel, VendorInductionSubmissionModel } from "../models/VendorInduction.js";
import { VendorOnboardingRequestModel } from "../models/VendorOnboardingRequest.js";
import { aiEstimatorKnowledgeVendorActorGuard } from "./ai-estimator-knowledge-actor.js";
import type { PublicUser } from "./auth.service.js";
import type { AuditService } from "./audit.service.js";
import type { VendorKpiMailer, VendorKpiMailMessage } from "./vendor-kpi-mailer.js";
import { prepareVendorInductionRequest } from "./vendor-induction-request.js";

type Row = Record<string, any>;
const LIFETIME = 24 * 60 * 60_000;
const COOLDOWN = 15 * 60_000;
const PENDING_TIMEOUT = 2 * 60_000;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const iso = (value: unknown) => new Date(value as Date).toISOString();
const vendorType = (vendor: Row): VendorKpiVendorType | null => ["execution", "supplier"].includes(vendor.procurementProfile?.vendorType) ? vendor.procurementProfile.vendorType : null;
const email = (vendor: Row) => z.string().trim().email().max(320).safeParse(vendor.procurementProfile?.email).success ? String(vendor.procurementProfile.email).trim().toLowerCase() : null;
const transaction = <T>(work: (session: ClientSession) => Promise<T>) => mongoose.connection.transaction(work, { readConcern: { level: "snapshot" }, readPreference: "primary" });
function conflict(code = "VENDOR_KPI_VERSION_CONFLICT"): never { throw new ApiError(409, code, "Vendor onboarding changed. Refresh the vendor details before requesting again."); }
async function latest(model: typeof VendorOnboardingRequestModel, vendorId: string, session?: ClientSession): Promise<Row | null> {
  const query = model.findOne({ vendorId }).sort({ version: -1 });
  if (session) query.session(session);
  return query.lean().exec() as Promise<Row | null>;
}
async function assessment(vendor: Row, source: string, session: ClientSession): Promise<boolean> {
  return !!await VendorKpiAssessmentModel.exists({ vendorId: String(vendor._id), source, vendorType: vendorType(vendor), rubricVersion: VENDOR_KPI_RUBRIC_VERSION, rubricGeneration: Number(vendor.kpiRubricGeneration ?? 0) }).session(session);
}
async function inductionState(vendor: Row, session?: ClientSession) {
  const id = String(vendor._id);
  const request = await latest(VendorInductionRequestModel, id, session);
  const review = await latest(VendorInductionReviewModel, id, session);
  let status: VendorOnboardingSummary["inductionStatus"] = "required";
  if (review?.vendorType === vendorType(vendor) && review?.decision === "approved") status = "approved";
  else if (request?.vendorType === vendorType(vendor) && request.status === "consumed") {
    const query = VendorInductionSubmissionModel.findOne({ requestId: request._id, vendorId: id, vendorType: vendorType(vendor) });
    if (session) query.session(session);
    const submission = await query.lean().exec();
    if (submission) status = !review || review.submissionId !== submission._id ? "awaiting_review"
      : ["changes_requested", "rejected", "reopened"].includes(review.decision) ? review.decision : "required";
  }
  return { request, review, status, required: status !== "approved" && status !== "awaiting_review" };
}
function requestBlock(row: Row | null, now: Date): "pending" | "cooldown" | null {
  if (row?.status === "pending" && now.getTime() - new Date(row.requestedAt).getTime() < PENDING_TIMEOUT) return "pending";
  if (row?.status === "sent" && new Date(row.expiresAt) > now && now.getTime() - new Date(row.requestedAt).getTime() < COOLDOWN) return "cooldown";
  return null;
}

export async function vendorOnboardingSummary(vendor: Row, now: Date, selfComplete: boolean, staffComplete: boolean, session?: ClientSession): Promise<VendorOnboardingSummary> {
  const id = String(vendor._id);
  const combined = await latest(VendorOnboardingRequestModel, id, session);
  const kpi = await latest(VendorKpiRequestModel, id, session);
  const induction = await inductionState(vendor, session);
  const outstanding = [!selfComplete ? kpi : null, induction.required ? induction.request : null];
  const blocks = outstanding.map(row => requestBlock(row, now));
  let requestEligibility: VendorOnboardingSummary["requestEligibility"] = "ready";
  if (vendor.status === "archived") requestEligibility = "archived";
  else if (selfComplete && !induction.required) requestEligibility = staffComplete && induction.status === "approved" ? "complete" : "awaiting_procurement";
  else if (!vendorType(vendor) || !email(vendor)) requestEligibility = "missing_profile";
  else if (requestBlock(combined, now) === "pending" || blocks.includes("pending")) requestEligibility = "pending";
  else if (blocks.includes("cooldown")) requestEligibility = "cooldown";
  // Include an independently sent child cooldown in the combined view, so clients can explain it.
  const resendTimes = outstanding.filter(row => requestBlock(row, now) === "cooldown").map(row => new Date(row!.requestedAt).getTime() + COOLDOWN);
  let request: VendorOnboardingSummary["request"] = null;
  if (combined) {
    const superseded = combined.status === "sent" && ((combined.kpiRequestId && kpi?._id !== combined.kpiRequestId) || (combined.inductionRequestId && induction.request?._id !== combined.inductionRequestId));
    request = { version: Number(combined.version), status: superseded ? "superseded" : combined.status === "sent" && new Date(combined.expiresAt) <= now ? "expired" : combined.status,
      requestedAt: iso(combined.requestedAt), expiresAt: iso(combined.expiresAt), sentAt: combined.sentAt ? iso(combined.sentAt) : null,
      canResendAt: resendTimes.length ? new Date(Math.max(...resendTimes)).toISOString() : null };
  }
  return { request, requestEligibility, kpiStatus: selfComplete ? "submitted" : "required", inductionStatus: induction.status,
    expectedInductionRequestVersion: induction.request?.version ?? null, expectedOnboardingRequestVersion: combined?.version ?? null };
}

async function auditDelivery(audit: AuditService, row: Row, status: "sent" | "failed", timestamp: Date, session: ClientSession) {
  await audit.appendInMongoTransaction({ actorId: row.requestedById, action: `vendor_onboarding.delivery_${status}`,
    entityType: "vendor_onboarding", entityId: row.vendorId, occurredAt: timestamp.toISOString(), newValues: { requestId: row._id, version: row.version, status } }, session);
}
async function failPending(audit: AuditService, row: Row, timestamp: Date, session: ClientSession) {
  if (row.status !== "pending") return;
  if (row.kpiRequestId) await VendorKpiRequestModel.updateOne({ _id: row.kpiRequestId, status: "pending" }, { $set: { status: "failed" } }, { session });
  if (row.inductionRequestId) await VendorInductionRequestModel.updateOne({ _id: row.inductionRequestId, status: "pending" }, { $set: { status: "failed" } }, { session });
  await VendorOnboardingRequestModel.updateOne({ _id: row._id, status: "pending" }, { $set: { status: "failed" } }, { session });
  await auditDelivery(audit, row, "failed", timestamp, session);
}

export async function requestVendorOnboarding(deps: { audit: AuditService; mailer: VendorKpiMailer; now: () => Date }, actor: PublicUser, vendorId: string, input: VendorKpiRequestInput): Promise<void> {
  const { audit, mailer, now } = deps;
  await aiEstimatorKnowledgeVendorActorGuard.requireReadActor(actor);
  if (!hasPermission(actor.role, "procurement.vendor_kpi.request")) throw new ApiError(403, "FORBIDDEN", "You are not authorized to request vendor onboarding.");
  if (mailer.deliveryKind === "disabled") throw new ApiError(503, "VENDOR_KPI_MAIL_UNAVAILABLE", "Vendor KPI and induction email delivery is unavailable.");
  const payloadHash = hash(JSON.stringify({ expectedRequestVersion: input.expectedRequestVersion,
    expectedInductionRequestVersion: input.expectedInductionRequestVersion, expectedOnboardingRequestVersion: input.expectedOnboardingRequestVersion }));
  const prepared = await transaction(async session => {
    await aiEstimatorKnowledgeVendorActorGuard.requireMutationActor(actor, session);
    const vendor = await AiEstimatorKnowledgeVendorModel.findOneAndUpdate({ _id: vendorId, status: { $ne: "archived" } }, { $inc: { dependencyEpoch: 1 } }, { session, returnDocument: "after", timestamps: false }).lean().exec() as Row | null;
    if (!vendor) throw new ApiError(409, "VENDOR_KPI_VENDOR_UNAVAILABLE", "This vendor is archived or unavailable.");
    const replay = await VendorOnboardingRequestModel.findOne({ vendorId, idempotencyKey: input.idempotencyKey }).session(session).lean().exec() as Row | null;
    if (replay) {
      if (replay.requestedById !== actor.id || replay.payloadHash !== payloadHash) conflict("VENDOR_KPI_IDEMPOTENCY_CONFLICT");
      if (replay.status === "pending" && now().getTime() - new Date(replay.requestedAt).getTime() >= PENDING_TIMEOUT) await failPending(audit, replay, now(), session);
      return null;
    }
    const type = vendorType(vendor); const recipientEmail = email(vendor);
    if (!type || !recipientEmail) throw new ApiError(409, "VENDOR_KPI_PROFILE_REQUIRED", "Complete the vendor type and email before requesting KPI and induction.");
    const previous = await latest(VendorOnboardingRequestModel, vendorId, session);
    const kpi = await latest(VendorKpiRequestModel, vendorId, session);
    const induction = await inductionState(vendor, session);
    if ((kpi?.version ?? null) !== input.expectedRequestVersion ||
      input.expectedOnboardingRequestVersion !== undefined && (previous?.version ?? null) !== input.expectedOnboardingRequestVersion ||
      input.expectedInductionRequestVersion !== undefined && (induction.request?.version ?? null) !== input.expectedInductionRequestVersion) conflict();
    const kpiRequired = !await assessment(vendor, "vendor_self", session);
    if (!kpiRequired && !induction.required) throw new ApiError(409, "VENDOR_ONBOARDING_SUBMITTED", "The vendor has submitted the required forms. Complete Procurement scoring and induction review.");
    if (induction.required && !hasPermission(actor.role, "procurement.vendor_induction.request")) throw new ApiError(403, "FORBIDDEN", "You are not authorized to request vendor induction.");
    const timestamp = now();
    const blocked = [previous?.status === "pending" ? previous : null, kpiRequired ? kpi : null, induction.required ? induction.request : null].map(row => requestBlock(row, timestamp));
    if (blocked.includes("pending")) throw new ApiError(409, "VENDOR_KPI_REQUEST_PENDING", "A vendor onboarding request is already being sent.");
    if (blocked.includes("cooldown")) throw new ApiError(429, "VENDOR_KPI_REQUEST_COOLDOWN", "Please wait before resending the vendor onboarding request.");
    if (previous?.status === "pending") await failPending(audit, previous, timestamp, session);
    if (previous?.status === "sent") await VendorOnboardingRequestModel.updateOne({ _id: previous._id, status: "sent" }, { $set: { status: "superseded" } }, { session });
    const requestId = `vendor-onboarding-${randomUUID()}`;
    const expiresAt = new Date(timestamp.getTime() + LIFETIME);
    const message: VendorKpiMailMessage = { recipient: { name: String(vendor.name), email: recipientEmail }, kpi: null, induction: null, inductionStatus: induction.status };
    let kpiRequestId: string | null = null; let inductionRequestId: string | null = null;
    let kpiMessage: VendorKpiMailMessage["kpi"] = null;
    if (kpiRequired) {
      if (kpi && ["sent", "pending"].includes(kpi.status)) await VendorKpiRequestModel.updateOne({ _id: kpi._id, status: kpi.status }, { $set: { status: "superseded" } }, { session });
      const rawToken = randomBytes(32).toString("base64url");
      kpiRequestId = `vendor-kpi-request-${randomUUID()}`;
      await VendorKpiRequestModel.create([{ _id: kpiRequestId, vendorId, version: (kpi?.version ?? 0) + 1,
        tokenHash: hash(rawToken), recipientEmailHash: hash(recipientEmail), vendorType: type, rubricVersion: VENDOR_KPI_RUBRIC_VERSION,
        rubricGeneration: Number(vendor.kpiRubricGeneration ?? 0), status: "pending", requestedAt: timestamp, expiresAt,
        requestedById: actor.id, idempotencyKey: requestId }], { session });
      kpiMessage = { rawToken, expiresAt: expiresAt.toISOString() };
      await audit.appendInMongoTransaction({ actorId: actor.id, action: "vendor_kpi.requested", entityType: "vendor_kpi", entityId: vendorId,
        occurredAt: timestamp.toISOString(), newValues: { requestId: kpiRequestId, onboardingRequestId: requestId, version: (kpi?.version ?? 0) + 1 } }, session);
    }
    let inductionMessage: VendorKpiMailMessage["induction"] = null;
    if (induction.required) {
      const child = await prepareVendorInductionRequest({ vendor, actor, session, audit, timestamp, idempotencyKey: requestId,
        previous: induction.request, review: induction.review, useStandardChecklist: false, standardIfMissing: true });
      inductionRequestId = child.requestId;
      inductionMessage = { rawToken: child.rawToken, expiresAt: child.expiresAt, changeNote: child.changeNote };
    }
    await VendorOnboardingRequestModel.create([{ _id: requestId, vendorId, version: (previous?.version ?? 0) + 1,
      requestedById: actor.id, idempotencyKey: input.idempotencyKey, payloadHash, recipientEmailHash: hash(recipientEmail), vendorType: type,
      kpiRequestId, inductionRequestId, status: "pending", requestedAt: timestamp, expiresAt }], { session });
    await audit.appendInMongoTransaction({ actorId: actor.id, action: "vendor_onboarding.requested", entityType: "vendor_onboarding", entityId: vendorId,
      occurredAt: timestamp.toISOString(), newValues: { requestId, version: (previous?.version ?? 0) + 1, kpiRequestId, inductionRequestId } }, session);
    return { requestId, message: { ...message, kpi: kpiMessage, induction: inductionMessage } };
  });
  if (!prepared) return;
  let delivered = false;
  try { await mailer.sendRequest(prepared.message); delivered = true; } catch { /* Only the safe delivery state is persisted. */ }
  await transaction(async session => {
    // Serialize finalization against standalone induction sends, profile edits and public submissions.
    const vendor = await AiEstimatorKnowledgeVendorModel.findOneAndUpdate({ _id: vendorId }, { $inc: { dependencyEpoch: 1 } }, { session, returnDocument: "after", timestamps: false }).lean().exec() as Row | null;
    const row = await VendorOnboardingRequestModel.findById(prepared.requestId).session(session).lean().exec() as Row | null;
    if (!row || row.status !== "pending") return;
    const current = await latest(VendorOnboardingRequestModel, vendorId, session);
    const kpi = row.kpiRequestId ? await latest(VendorKpiRequestModel, vendorId, session) : null;
    const induction = row.inductionRequestId ? await latest(VendorInductionRequestModel, vendorId, session) : null;
    const safe = delivered && !!vendor && vendor.status !== "archived" && current?._id === row._id && row.vendorType === vendorType(vendor) &&
      row.recipientEmailHash === hash(email(vendor) ?? "") && new Date(row.expiresAt) > now() &&
      (!row.kpiRequestId || !!kpi && kpi._id === row.kpiRequestId && kpi.status === "pending" && kpi.rubricGeneration === Number(vendor.kpiRubricGeneration ?? 0) && !await assessment(vendor, "vendor_self", session)) &&
      (!row.inductionRequestId || !!induction && induction._id === row.inductionRequestId && induction.status === "pending");
    const status = safe ? "sent" : "failed"; const timestamp = now();
    if (row.kpiRequestId) await VendorKpiRequestModel.updateOne({ _id: row.kpiRequestId, status: "pending" }, { $set: { status, sentAt: safe ? timestamp : null } }, { session });
    if (row.inductionRequestId) await VendorInductionRequestModel.updateOne({ _id: row.inductionRequestId, status: "pending" }, { $set: { status, sentAt: safe ? timestamp : null } }, { session });
    await VendorOnboardingRequestModel.updateOne({ _id: row._id, status: "pending" }, { $set: { status, sentAt: safe ? timestamp : null } }, { session });
    await auditDelivery(audit, row, status, timestamp, session);
  });
}
