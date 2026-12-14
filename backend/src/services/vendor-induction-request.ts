import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { ClientSession } from "mongoose";
import { GENERAL_VENDOR_TEMPLATE, INDUCTION_BANKING_FIELD_IDS, generalVendorQuestions } from "../domain/vendor-induction-standard.js";
import { VENDOR_INDUCTION_TERMS } from "../domain/vendor-induction-terms.js";
import { validateVendorInductionQuestions } from "../domain/vendor-induction.js";
import { ApiError } from "../middleware/errors.js";
import { VendorInductionDraftModel, VendorInductionQuestionnaireModel, VendorInductionRequestModel } from "../models/VendorInduction.js";
import type { AuditService } from "./audit.service.js";
import type { PublicUser } from "./auth.service.js";

type Row = Record<string, any>;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

/** Caller owns the vendor fence, eligibility/version checks and the surrounding transaction. Never sends email. */
export async function prepareVendorInductionRequest({ vendor, actor, session, audit, timestamp, idempotencyKey, previous, review, useStandardChecklist, standardIfMissing = false }: {
  vendor: Row; actor: PublicUser; session: ClientSession; audit: AuditService; timestamp: Date; idempotencyKey: string;
  previous: Row | null; review: Row | null; useStandardChecklist: boolean; standardIfMissing?: boolean;
}) {
  const vendorId = String(vendor._id); const vendorType = vendor.procurementProfile.vendorType;
  const recipientEmail = String(vendor.procurementProfile.email).trim().toLowerCase();
  let published = await VendorInductionQuestionnaireModel.findOne({ vendorId }).sort({ version: -1 }).session(session).lean().exec() as Row | null;
  const missing = !published || published.vendorType !== vendorType;
  const refreshStandard = published?.template === GENERAL_VENDOR_TEMPLATE && (published.terms?.version !== VENDOR_INDUCTION_TERMS.version || published.questions.some((q: Row) => INDUCTION_BANKING_FIELD_IDS.has(q.id)));
  if (standardIfMissing && (missing || refreshStandard) || useStandardChecklist && (missing || published?.template !== GENERAL_VENDOR_TEMPLATE || refreshStandard)) {
    const normalized = validateVendorInductionQuestions(generalVendorQuestions(), true);
    const draft = await VendorInductionDraftModel.findOne({ vendorId }).sort({ version: -1 }).session(session).lean().exec();
    const [created] = await VendorInductionQuestionnaireModel.create([{ _id: `vendor-induction-questionnaire-${randomUUID()}`, vendorId,
      version: (published?.version ?? 0) + 1, draftVersion: draft?.version ?? 1, vendorType, questions: normalized,
      questionHash: hash(JSON.stringify({ questions: normalized, terms: VENDOR_INDUCTION_TERMS })), template: GENERAL_VENDOR_TEMPLATE,
      terms: VENDOR_INDUCTION_TERMS, publishedAt: timestamp, actorId: actor.id, idempotencyKey: `standard-${idempotencyKey}` }], { session });
    published = created!.toObject() as Row;
  }
  if (!published || published.vendorType !== vendorType) throw new ApiError(409, "VENDOR_INDUCTION_NO_QUESTIONNAIRE", "Publish a questionnaire for this vendor first.");
  if (previous && ["pending", "sent"].includes(previous.status)) await VendorInductionRequestModel.updateOne({ _id: previous._id, status: previous.status }, { $set: { status: "superseded" } }, { session });
  const rawToken = randomBytes(32).toString("base64url");
  const expiresAt = new Date(timestamp.getTime() + 24 * 60 * 60_000);
  const changeNote = ["changes_requested", "rejected", "reopened"].includes(review?.decision) ? review?.reason ?? null : null;
  const [created] = await VendorInductionRequestModel.create([{ _id: `vendor-induction-request-${randomUUID()}`, vendorId,
    version: (previous?.version ?? 0) + 1, questionnaireId: String(published._id), questionnaireVersion: published.version,
    questionnairePublishedAt: published.publishedAt, questionHash: published.questionHash, questions: published.questions, vendorType,
    template: published.template ?? null, terms: published.terms ?? null, tokenHash: hash(rawToken), recipientEmailHash: hash(recipientEmail),
    status: "pending", requestedAt: timestamp, expiresAt, sentAt: null, consumedAt: null, requestedById: actor.id, idempotencyKey,
    changeNote, submissionKey: null, submissionHash: null }], { session });
  await audit.appendInMongoTransaction({ actorId: actor.id, action: "vendor_induction.requested", entityType: "vendor_induction", entityId: vendorId,
    occurredAt: timestamp.toISOString(), newValues: { requestId: String(created!._id), version: (previous?.version ?? 0) + 1, questionnaireVersion: published.version } }, session);
  return { requestId: String(created!._id), rawToken, expiresAt: expiresAt.toISOString(), changeNote, recipient: { name: String(vendor.name), email: recipientEmail } };
}
