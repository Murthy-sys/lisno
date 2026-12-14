import { z } from "zod";
import type { ClientSession } from "mongoose";
import type { PublicUser } from "../auth.service.js";
import type { AdminMilestoneCertification, CertificationSlot } from "../../contracts/admin-milestone-certification.js";
import { ProcurementMilestonePaymentRequestModel as Request } from "../../models/ProcurementMilestonePaymentRequest.js";
import { ProjectPaymentCertificationModel as Certification } from "../../models/ProjectPaymentCertification.js";
import { certificationSource, effectiveCertification, certificationDecisionUpdate, type CertificationSource } from "../project-manager/certification-source.js";
import { certificationStatus } from "../../domain/project-manager/vendors.js";
import { lcConflict, lcMissing, lcNewId, lcParse, lcReason } from "../../domain/procurement-lifecycle.js";
import { lcRunCommand, lcTransaction, type LifecycleDependencies } from "../procurement-lifecycle/transaction.js";
import { requireLifecycleProject } from "../procurement-lifecycle/access.js";
import { milestoneRequestEligibility } from "./eligibility.js";
import { ApiError } from "../../middleware/errors.js";

type Row = Record<string, any>;
const labels: Record<CertificationSlot, string> = { program_manager: "Project Manager", designer: "Designer", procurement: "Procurement", finance_head: "Finance" };
const base = { idempotencyKey: z.string().trim().min(8).max(128), expectedVersion: z.number().int().min(0), sourceToken: z.string().min(1).max(160), currentSourceToken: z.string().min(1).max(160), reason: lcReason };
export const adminCertificationSchema = z.discriminatedUnion("action", [
  z.object({ ...base, action: z.literal("create") }).strict(), z.object({ ...base, action: z.literal("reconcile") }).strict(),
  z.object({ ...base, action: z.literal("certify"), slot: z.enum(["program_manager", "designer", "procurement", "finance_head"]) }).strict()
]);
export async function requireAdminRequest(actor: PublicUser, projectId: string, requestId: string, session: ClientSession, mutation = false): Promise<Row> {
  const project = await requireLifecycleProject(actor, projectId, session, mutation, ["super_admin"]);
  const request = await Request.findOne({ _id: requestId, projectId }).session(session).lean();
  if (!request || !(await milestoneRequestEligibility(projectId, request.orderId, session)).eligible) lcMissing();
  return { ...request, projectCompleted: project.status === "completed" };
}
function sameCommercial(row: Row, source: CertificationSource): boolean {
  return row.orderRevisionId === source.order.approvedRevisionId && row.proposalRevisionId === source.proposal._id && row.amountPaise === source.milestone.amountPaise && JSON.stringify(row.requiredSlots) === JSON.stringify(source.milestone.reviewerSlots);
}
async function state(request: Row, session: ClientSession, lock = false) {
  let source: CertificationSource | null = null, issue: string | null = null;
  try { source = await certificationSource(request.projectId, request.orderId, request.milestoneId, session, lock); }
  catch (error) { if (!(error instanceof ApiError) || error.status !== 409) throw error; issue = error.message; }
  const stored = await Certification.findOne({ projectId: request.projectId, orderId: request.orderId, orderRevisionId: request.orderRevisionId, milestoneId: request.milestoneId }).session(session).lean();
  if (source && source.order.approvedRevisionId !== request.orderRevisionId) { source = null; issue = "The purchase request belongs to an earlier issued order revision."; }
  return { source, stored, effective: stored ? effectiveCertification(stored) : null, issue };
}
async function dto(request: Row, session: ClientSession): Promise<AdminMilestoneCertification> {
  const { source, stored, effective, issue } = await state(request, session);
  const current = Boolean(source && (!effective || source.token === effective.sourceToken));
  const mutable = false; // Request approval replaces non-PMC certification; history remains read-only.
  const status = !source ? "unavailable" : !effective ? "not_requested" : !current ? "source_changed" : effective.status;
  const slots = (source?.milestone.reviewerSlots ?? effective?.requiredSlots ?? []) as CertificationSlot[];
  return { requestId: String(request._id), projectId: request.projectId, orderId: request.orderId, orderRevisionId: request.orderRevisionId, milestoneId: request.milestoneId,
    certificationId: stored ? String(stored._id) : null, version: stored?.version ?? 0, generation: effective?.generation ?? 0,
    sourceToken: effective?.sourceToken ?? source?.token ?? null, currentSourceToken: source?.token ?? null, sourceAvailable: Boolean(source), status,
    slots: slots.map(slot => { const decision = effective?.decisions?.find((row: Row) => row.slot === slot); return { slot, label: labels[slot], assigneeId: source?.reviewerIds[slot] ?? null, assignmentIssue: source?.assignmentIssues[slot] ?? null,
      decision: decision ? { actorId: decision.actorId, outcome: decision.outcome, reason: decision.reason, at: new Date(decision.at).toISOString(), authority: decision.authority ?? "assigned_reviewer" } : null,
      canCertify: mutable && current && Boolean(effective) && !["certified", "rejected"].includes(effective?.status) && !decision }; }),
    canCreate: mutable && Boolean(source) && !stored,
    canReconcile: mutable && Boolean(source && stored && effective && !current && effective.status !== "rejected" && sameCommercial(stored, source)),
    blockers: issue ? [{ code: "CERTIFICATION_SOURCE_UNAVAILABLE", message: issue }] : [],
    history: stored ? [stored, ...(stored.generations ?? [])].map((row: Row, index: number) => ({ generation: index, sourceToken: row.sourceToken, status: row.status, reason: row.reason, actorId: row.createdById, at: new Date(row.createdAt).toISOString() })) : [] };
}
export function createAdminMilestoneCertificationService(deps: LifecycleDependencies) {
  return {
    read(actor: PublicUser, projectId: string, requestId: string) { return lcTransaction(async session => dto(await requireAdminRequest(actor, projectId, requestId, session), session)); },
    command(actor: PublicUser, projectId: string, requestId: string, value: unknown) {
      lcParse(adminCertificationSchema, value);
      return lcTransaction(async session => {
        await requireAdminRequest(actor, projectId, requestId, session);
        lcConflict("Non-PMC purchase requests use direct payment approval; certification actions are retired.");
      });
    }
  };
}
