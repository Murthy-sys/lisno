import type { VendorKpiVendorType } from "../../src/domain/vendor-kpi.js";
import { VendorInductionRequestModel, VendorInductionReviewModel, VendorInductionSubmissionModel } from "../../src/models/VendorInduction.js";

/** A consumed vendor response and its matching immutable Procurement approval. */
export async function seedApprovedWorkOrderInduction(vendorId: string, vendorType: VendorKpiVendorType, buyerId: string, approvedAt: Date) {
  const questionnaireId = `questionnaire-${vendorId}`;
  const requestId = `induction-request-${vendorId}`;
  const submissionId = `induction-submission-${vendorId}`;
  const reviewId = `induction-review-${vendorId}`;
  const publishedAt = new Date(approvedAt.getTime() - 86_400_000);
  const submittedAt = new Date(approvedAt.getTime() - 60_000);
  await VendorInductionRequestModel.create({
    _id: requestId, vendorId, version: 1, questionnaireId, questionnaireVersion: 1, questionnairePublishedAt: publishedAt,
    questionHash: "a".repeat(64), questions: [], vendorType, tokenHash: `fixture-token-hash-${vendorId}`,
    recipientEmailHash: "b".repeat(64), status: "consumed", requestedAt: publishedAt, expiresAt: approvedAt,
    sentAt: publishedAt, consumedAt: submittedAt, requestedById: buyerId, idempotencyKey: "fixture-induction-request"
  });
  await VendorInductionSubmissionModel.create({
    _id: submissionId, vendorId, requestId, questionnaireVersion: 1, vendorType,
    questionnaire: { id: questionnaireId, version: 1, vendorType, questions: [], publishedAt: publishedAt.toISOString() },
    answers: [], submittedAt, idempotencyKey: "fixture-induction-response", payloadHash: "c".repeat(64)
  });
  await VendorInductionReviewModel.create({
    _id: reviewId, vendorId, version: 1, submissionId, vendorType, decision: "approved", actorId: buyerId,
    reviewedAt: approvedAt, idempotencyKey: "fixture-induction-review", payloadHash: "d".repeat(64)
  });
  return { vendorId, submissionId, reviewId };
}
