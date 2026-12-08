import type { ClientSession } from "mongoose";
import type { VendorKpiVendorType } from "../domain/vendor-kpi.js";
import { ApiError } from "../middleware/errors.js";
import { AiEstimatorKnowledgeVendorModel } from "../models/AiEstimatorKnowledgeVendor.js";
import { VendorInductionRequestModel, VendorInductionReviewModel, VendorInductionSubmissionModel } from "../models/VendorInduction.js";

export const WORK_ORDER_VENDOR_INDUCTION_REQUIRED = "WORK_ORDER_VENDOR_INDUCTION_REQUIRED";

export interface WorkOrderVendorInduction {
  vendorId: string;
  vendorName: string;
  status: "awaiting_vendor" | "submitted" | "approved" | "reopened" | "changes_requested" | "rejected" | "unavailable";
  submittedAt: string | null;
  reviewedAt: string | null;
}

export interface VendorInductionProof {
  vendorId: string;
  submissionId: string;
  reviewId: string;
}

type VendorRow = Record<string, any>;
type InductionResolution = { view: WorkOrderVendorInduction; proof?: VendorInductionProof };

export function workOrderVendorInductionBlocker(vendor: WorkOrderVendorInduction): string {
  return `Complete vendor induction for ${vendor.vendorName} before releasing the work order.`;
}

async function resolveWorkOrderVendorInduction(vendorId: string, vendorName: string, vendor: VendorRow | null,
  session: ClientSession): Promise<InductionResolution> {
  const view: WorkOrderVendorInduction = { vendorId, vendorName, status: "unavailable", submittedAt: null, reviewedAt: null };
  const vendorType = vendor?.procurementProfile?.vendorType;
  if (!vendor || vendor.status === "archived" || !["execution", "supplier"].includes(vendorType)) return { view };

  const request = await VendorInductionRequestModel.findOne({ vendorId }).sort({ version: -1 })
    .select({ status: 1, vendorType: 1, questionnaireId: 1, questionnaireVersion: 1 }).session(session).lean();
  const review = await VendorInductionReviewModel.findOne({ vendorId }).sort({ version: -1 })
    .select({ decision: 1, submissionId: 1, vendorType: 1, reviewedAt: 1 }).session(session).lean();
  if (!request || request.status !== "consumed") {
    if (review?.decision !== "approved")
      view.status = review?.decision === "reopened" ? "reopened" : "awaiting_vendor";
    return { view };
  }
  const submission = await VendorInductionSubmissionModel.findOne({ requestId: request._id, vendorId })
    .select({ vendorType: 1, questionnaire: 1, questionnaireVersion: 1, submittedAt: 1 }).session(session).lean();
  if (!submission || request.vendorType !== vendorType || submission.vendorType !== vendorType ||
    submission.questionnaireVersion !== request.questionnaireVersion || submission.questionnaire?.id !== request.questionnaireId ||
    submission.questionnaire.version !== request.questionnaireVersion || submission.questionnaire.vendorType !== vendorType)
    return { view };

  if (!(submission.submittedAt instanceof Date) || !Number.isFinite(submission.submittedAt.getTime())) return { view };
  view.submittedAt = submission.submittedAt.toISOString();
  if (!review || review.submissionId !== submission._id) {
    view.status = "submitted";
    return { view };
  }
  if (review.vendorType !== vendorType || !(review.reviewedAt instanceof Date) ||
    !Number.isFinite(review.reviewedAt.getTime()) || review.reviewedAt < submission.submittedAt) return { view };
  view.reviewedAt = review.reviewedAt.toISOString();
  if (review.decision === "reopened" || review.decision === "changes_requested" || review.decision === "rejected") {
    view.status = review.decision;
    return { view };
  }
  if (review.decision !== "approved") return { view };
  view.status = "approved";
  return { view, proof: { vendorId, submissionId: String(submission._id), reviewId: String(review._id) } };
}

export async function readWorkOrderVendorInduction(vendorId: string, vendorName: string, session: ClientSession): Promise<WorkOrderVendorInduction> {
  const vendor = await AiEstimatorKnowledgeVendorModel.findById(vendorId)
    .select({ status: 1, "procurementProfile.vendorType": 1 }).session(session).lean();
  return (await resolveWorkOrderVendorInduction(vendorId, vendorName, vendor, session)).view;
}

/** The issuing path has already written this vendor's dependency epoch inside the issue transaction. */
export async function requireFencedWorkOrderVendorInduction(vendor: VendorRow, vendorName: string, session: ClientSession): Promise<VendorInductionProof> {
  const { view, proof } = await resolveWorkOrderVendorInduction(String(vendor._id), vendorName, vendor, session);
  if (!proof) throw new ApiError(409, WORK_ORDER_VENDOR_INDUCTION_REQUIRED, workOrderVendorInductionBlocker(view));
  return proof;
}

/** Basket eligibility is read-only. Fence it against induction and vendor-profile writes at release. */
export async function fenceAndRequireWorkOrderVendorInduction(vendorId: string, vendorName: string, session: ClientSession): Promise<VendorInductionProof> {
  const vendor = await AiEstimatorKnowledgeVendorModel.findOneAndUpdate({ _id: vendorId, status: "active", archivedAt: null },
    { $inc: { dependencyEpoch: 1 } }, { session, returnDocument: "after", timestamps: false, runValidators: true })
    .select({ status: 1, "procurementProfile.vendorType": 1 }).lean();
  if (!vendor) throw new ApiError(409, WORK_ORDER_VENDOR_INDUCTION_REQUIRED, `Vendor induction for ${vendorName} is unavailable. Refresh before issuing.`);
  return requireFencedWorkOrderVendorInduction(vendor, vendorName, session);
}

/** The newest immutable decision is authoritative; publishing a later draft does not revoke it. */
export async function currentVendorInductionApproval(vendorId: string, vendorType: VendorKpiVendorType | null, session?: ClientSession): Promise<boolean> {
  if (!vendorType) return false;
  const query = VendorInductionReviewModel.findOne({ vendorId }).sort({ version: -1 }).select({ decision: 1, vendorType: 1 });
  if (session) query.session(session);
  const review = await query.lean().exec();
  return review?.decision === "approved" && review.vendorType === vendorType;
}

export async function vendorInductionApprovals(
  vendors: readonly Record<string, any>[], session?: ClientSession
): Promise<Map<string, boolean>> {
  const ids = vendors.map(vendor => String(vendor._id));
  const result = new Map(ids.map(id => [id, false]));
  if (!ids.length) return result;
  const query = VendorInductionReviewModel.find({ vendorId: { $in: ids } }).sort({ vendorId: 1, version: -1 })
    .select({ vendorId: 1, version: 1, decision: 1, vendorType: 1 });
  if (session) query.session(session);
  const rows = await query.lean().exec();
  const latest = new Map<string, { decision: string; vendorType: string }>();
  for (const row of rows) if (!latest.has(String(row.vendorId))) latest.set(String(row.vendorId), row);
  for (const vendor of vendors) {
    const row = latest.get(String(vendor._id));
    result.set(String(vendor._id), !!row && row.decision === "approved" && row.vendorType === vendor.procurementProfile?.vendorType);
  }
  return result;
}

/** The award gate uses the same vendor write fence as induction review/reopen and issuance. */
export const VENDOR_AWARD_INDUCTION_REQUIRED = "VENDOR_AWARD_INDUCTION_REQUIRED";
export function vendorAwardInductionBlocker(vendor: Pick<WorkOrderVendorInduction, "vendorName">): string {
  return `Complete vendor induction and Procurement verification for ${vendor.vendorName} before award approval.`;
}
export async function fenceAndRequireAwardVendorInduction(vendorId: string, vendorName: string,
  session: ClientSession): Promise<VendorInductionProof> {
  try {
    return await fenceAndRequireWorkOrderVendorInduction(vendorId, vendorName, session);
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== WORK_ORDER_VENDOR_INDUCTION_REQUIRED) throw error;
    throw new ApiError(409, VENDOR_AWARD_INDUCTION_REQUIRED,
      vendorAwardInductionBlocker({ vendorName }));
  }
}
