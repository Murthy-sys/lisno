import type { ClientSession } from "mongoose";
import type { PublicUser } from "../auth.service.js";
import { ProcurementMilestonePaymentRequestModel as Request } from "../../models/ProcurementMilestonePaymentRequest.js";
import { lcMissing } from "../../domain/procurement-lifecycle.js";
import { requireLifecycleProject } from "../procurement-lifecycle/access.js";
import { milestoneRequestEligibility } from "./eligibility.js";
/** Scoped payment authority, independent of the retired certification workflow. */
export async function requirePaymentRequest(actor: PublicUser, projectId: string, requestId: string, session: ClientSession, mutation = false) {
  const project = await requireLifecycleProject(actor, projectId, session, mutation, ["super_admin", "finance_head"]);
  const request = await Request.findOne({ _id: requestId, projectId }).session(session).lean();
  if (!request || !(await milestoneRequestEligibility(projectId, request.orderId, session)).eligible) lcMissing();
  return { ...request, projectCompleted: project.status === "completed" };
}
