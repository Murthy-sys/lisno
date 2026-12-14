import { paymentRequestReview } from "./procurement-milestone-payment-requests/payment-review.js";
import { prepareRequestPayment } from "./procurement-milestone-payment-requests/prepare-payment.js";
import { legacyRequestCompatible } from "./procurement-milestone-payment-requests/compatibility.js";
import { applyPaymentCommand } from "./procurement-payments/transactions.js";
import { purchaseRequestPreparation } from "./procurement-milestone-payment-requests/preparation.js";
import type { ClientSession } from "mongoose";
import type { PublicUser } from "./auth.service.js";
import type { ProcurementMilestonePaymentRequest, ProcurementMilestonePaymentRequestsPage, MilestoneRequestOpportunity, MilestoneRequestPreparation, MilestoneRequestDetail } from "../contracts/procurement-milestone-payment-requests.js";
import { milestoneRequestRecordSchema, milestoneRequestApproveRecordSchema, milestoneRequestCommandSchema, milestoneRequestDecisionSchema, milestoneRequestListSchema } from "../domain/procurement-milestone-payment-requests.js";
import { lcParse, lcConflict, lcMissing, lcNewId, lcSum, lcDigest } from "../domain/procurement-lifecycle.js";
import { ProcurementMilestonePaymentRequestModel as Request, ProcurementMilestonePaymentRequestRevisionModel as Revision, ProcurementMilestonePaymentRequestDecisionModel as Decision, ProcurementMilestonePaymentRequestSubmissionModel as Submission } from "../models/ProcurementMilestonePaymentRequest.js";
import { VendorPaymentAcknowledgementModel } from "../models/VendorPaymentAcknowledgement.js";
import { ProjectPurchaseOrderModel } from "../models/ProjectPurchaseOrder.js";
import { ProjectModel } from "../models/Project.js";
import { UserModel } from "../models/User.js";
import { lcTransaction, lcRunCommand, type LifecycleDependencies } from "./procurement-lifecycle/transaction.js";
import { requireLifecycleProject } from "./procurement-lifecycle/access.js";
import { readPaymentSource } from "./procurement-payments/source.js";
import { paymentRows, projectPaymentOrder } from "./procurement-payments/projection.js";
import { milestoneRequestEligibility } from "./procurement-milestone-payment-requests/eligibility.js";
import { activateMilestoneRequests, effectiveRequestPayments, reservedMilestoneCash } from "./procurement-milestone-payment-requests/reservations.js";
type Row = Record<string, any>;
const requestAuditValues = (row: ProcurementMilestonePaymentRequest) => ({ orderId: row.orderId, orderRevisionId: row.orderRevisionId, milestoneId: row.milestoneId, requestId: row.id, requestRevisionId: row.revisionId });
async function opportunity(projectId: string, orderId: string, milestoneId: string, session: ClientSession, at: Date, excluded?: string): Promise<MilestoneRequestOpportunity> {
  const source = await readPaymentSource(projectId, orderId, session), rows = await paymentRows(projectId, orderId, session);
  const order = await projectPaymentOrder(source, rows, session, at), milestone = order.milestones.find(row => row.id === milestoneId);
  if (!milestone) lcMissing();
  const reservedPaise = await reservedMilestoneCash(projectId, orderId, milestoneId, rows, session, excluded);
  const blockers = [...order.blockers.filter(blocker => !blocker.entityId || blocker.entityId === orderId || blocker.entityId === `${orderId}:${milestoneId}`), ...milestone.blockers].map(({ code, message }) => ({ code, message }));
  const remaining = milestone.remainingPaise;
  const available = remaining == null ? null : Math.max(0, remaining - reservedPaise);
  if (available === null || available === 0) blockers.push({ code: "MILESTONE_REQUEST_BALANCE_UNAVAILABLE", message: "Finance must authorize an available net balance before approval or payment." });
  return { orderId, orderNumber: order.orderNumber, orderRevisionId: order.orderRevisionId ?? "", vendorId: order.vendorId, vendorName: order.vendorName,
    milestoneId, milestoneName: milestone.name, basisPoints: milestone.basisPoints, grossPaise: milestone.contractGrossPaise, authorizedNetPaise: milestone.authorizedNetPaise,
    paidPaise: milestone.paidPaise, reservedPaise, availableToRequestPaise: available, dueDate: milestone.dueDate, sourceDigest: source.digest,
    canPrepare: source.available && milestone.contractGrossPaise > 0, canSubmit: source.available && blockers.length === 0 && available !== null && available > 0, blockers };
}
export async function milestoneRequestDto(actor: PublicUser, row: Row, session: ClientSession, at: Date, knownEligibility?: Awaited<ReturnType<typeof milestoneRequestEligibility>>): Promise<ProcurementMilestonePaymentRequest> {
  const revision = await Revision.findOne({ _id: row.currentRevisionId, requestId: row._id, projectId: row.projectId }).session(session).lean() as Row | null;
  if (!revision) lcConflict("The request revision is unavailable.");
  const eligibility = knownEligibility ?? await milestoneRequestEligibility(row.projectId, row.orderId, session);
  const current = await opportunity(row.projectId, row.orderId, row.milestoneId, session, at, row._id);
  const rows = await paymentRows(row.projectId, row.orderId, session), payments = effectiveRequestPayments(rows, "procurementMilestoneRequestId", row._id);
  const paidPaise = lcSum(payments.map(p => p.amountPaise));
  if (revision.amountKind && revision.amountKind !== "scheduled_gross_v1") lcConflict("This request representation is not supported by this application version.");
  const scheduled = revision.amountKind === "scheduled_gross_v1";
  const decision = await Decision.findOne({ revisionId: row.currentRevisionId, requestId: row._id }).session(session).lean() as Row | null;
  const currentCashObligation = current.authorizedNetPaise !== null && current.paidPaise !== null ? Math.max(0, current.authorizedNetPaise - Math.max(0, current.paidPaise - paidPaise)) : null;
  const payableCeilingPaise: number | null = scheduled ? decision?.payableCeilingPaise ?? currentCashObligation : revision.amountPaise;
  const payableRemainingPaise = scheduled ? currentCashObligation === null ? null : Math.max(0, currentCashObligation - paidPaise) : Math.max(0, revision.amountPaise - paidPaise);
  const remainingPaise = payableRemainingPaise ?? 0;
  const preparation = scheduled ? await purchaseRequestPreparation(await readPaymentSource(row.projectId, row.orderId, session), actor, session, at) : null;
  const acknowledgements = await VendorPaymentAcknowledgementModel.find({ projectId: row.projectId, orderId: row.orderId, vendorId: row.vendorId, transactionId: { $in: payments.map(p => p._id) } }).session(session).lean();
  const acknowledged = new Set(acknowledgements.map(a => a.transactionId));
  const acknowledgedPaise = lcSum(payments.filter(p => acknowledged.has(p._id)).map(p => p.amountPaise));
  const submissionBlockers = [...eligibility.blockers];
  if (scheduled) {
    submissionBlockers.push(...preparation!.submissionBlockers);
    if (preparation!.preparationDigest !== revision.preparationDigest || current.orderRevisionId !== row.orderRevisionId) submissionBlockers.push({ code: "PURCHASE_REQUEST_DETAILS_CHANGED", message: "Issued or vendor/bank details changed. Refresh and save a reviewed revision." });
  }
  const blockers = [...submissionBlockers, ...current.blockers.filter(blocker => !(scheduled && blocker.code === "MILESTONE_REQUEST_BALANCE_UNAVAILABLE" && current.authorizedNetPaise !== null && current.paidPaise !== null && current.authorizedNetPaise === current.paidPaise))];
  if (!scheduled && (!await legacyRequestCompatible(row, revision, await readPaymentSource(row.projectId, row.orderId, session), session))) blockers.push({ code: "MILESTONE_REQUEST_STALE", message: "The saved payment scope changed. Revise the request before approval or payment." });
  const availableToRecordPaise = Math.min(remainingPaise, Math.max(0, (payableCeilingPaise ?? 0) - paidPaise), current.availableToRequestPaise ?? 0);
  if (scheduled && decision?.decision === "approve" && currentCashObligation !== null && currentCashObligation > decision.payableCeilingPaise && availableToRecordPaise === 0) blockers.push({ code: "PURCHASE_REQUEST_CASH_REAPPROVAL_REQUIRED", message: "Additional authorized cash exceeds the reviewed ceiling. Save and submit a fresh request revision for approval." });
  const project = await ProjectModel.findById(row.projectId).select({ name: 1, status: 1 }).session(session).lean();
  const revisions = await Revision.find({ requestId: row._id, projectId: row.projectId }).sort({ createdAt: -1, _id: 1 }).session(session).lean() as Row[];
  const decisions = await Decision.find({ requestId: row._id, projectId: row.projectId }).session(session).lean() as Row[];
  const history = revisions.map(r => { const d = decisions.find(item => item.revisionId === r._id); return { revisionId: String(r._id), amountKind: r.amountKind ?? "legacy_cash_ceiling", scheduledGrossPaise: r.scheduledGrossPaise ?? null, amountPaise: r.amountKind === "scheduled_gross_v1" ? r.scheduledGrossPaise : r.amountPaise, dueDate: r.dueDate, reason: r.reason, createdById: r.createdById, createdAt: new Date(r.createdAt).toISOString(), decision: d ? { decision: d.decision, actorId: d.actorId, reason: d.reason, at: new Date(d.at).toISOString() } : null }; });
  const canSubmit = actor.role === "procurement" && project?.status !== "completed" && ["draft", "changes_requested"].includes(row.approvalStatus) && (scheduled ? !submissionBlockers.length : !blockers.length && remainingPaise <= (current.availableToRequestPaise ?? 0));
  return { amountKind: revision.amountKind ?? "legacy_cash_ceiling", scheduledGrossPaise: revision.scheduledGrossPaise ?? null, payableCeilingPaise, payableRemainingPaise, submissionBlockers: scheduled ? submissionBlockers : blockers, id: String(row._id), projectId: row.projectId, projectName: String(project?.name ?? "Project"), orderId: row.orderId, orderNumber: revision.orderNumber, orderRevisionId: row.orderRevisionId,
    vendorId: row.vendorId, vendorName: revision.vendorName, milestoneId: row.milestoneId, milestoneName: revision.milestoneName, basisPoints: revision.basisPoints,
    grossPaise: revision.grossPaise, amountPaise: scheduled ? revision.scheduledGrossPaise : revision.amountPaise, paidPaise, remainingPaise, acknowledgedPaise, availableToRecordPaise, authorizedNetPaise: current.authorizedNetPaise, reservedPaise: current.reservedPaise,
    dueDate: revision.dueDate, reason: revision.reason, approvalStatus: row.approvalStatus,
    status: scheduled && row.approvalStatus === "approved" && (payableRemainingPaise === null || current.authorizedNetPaise !== null && current.paidPaise !== null && current.authorizedNetPaise < current.paidPaise) ? paidPaise > 0 ? "partially_paid" : "approved" : scheduled && row.approvalStatus === "approved" && payableRemainingPaise === 0 && paidPaise === 0 && !blockers.length ? "no_payment_required" : row.approvalStatus === "approved" && paidPaise > 0 ? remainingPaise > 0 ? "partially_paid" : acknowledgedPaise === paidPaise ? "acknowledged" : "paid_awaiting_acknowledgement" : row.approvalStatus,
    version: row.version, revisionId: row.currentRevisionId, sourceDigest: current.sourceDigest, currentSourceDigest: current.sourceDigest, history, createdById: row.createdById, createdAt: new Date(row.createdAt).toISOString(),
    decision: decision ? { decision: decision.decision, actorId: decision.actorId, reason: decision.reason, at: new Date(decision.at).toISOString() } : null,
    canEdit: actor.role === "procurement" && project?.status !== "completed" && (row.approvalStatus !== "approved" || scheduled && payableRemainingPaise === null || remainingPaise > 0 || (current.availableToRequestPaise ?? 0) > 0) && eligibility.eligible && current.orderRevisionId === row.orderRevisionId && ["draft", "changes_requested", "rejected", "approved"].includes(row.approvalStatus), canSubmit, canDecide: eligibility.eligible && ["super_admin", "finance_head"].includes(actor.role) && row.approvalStatus === "pending" && project?.status !== "completed",
    canRecord: ["finance_head", "super_admin"].includes(actor.role) && row.approvalStatus === "approved" && !blockers.length && availableToRecordPaise > 0, blockers };
}
async function applyRequestDecision(actor: PublicUser, projectId: string, requestId: string, input: ReturnType<typeof milestoneRequestDecisionSchema.parse>, session: ClientSession, at: Date) {
  const row = await Request.findOne({ _id: requestId, projectId }).session(session).lean() as Row | null;
  if (!row || row.version !== input.expectedVersion || row.approvalStatus !== "pending") lcConflict();
  await readPaymentSource(projectId, row.orderId, session, true);
  const revision = await Revision.findById(row.currentRevisionId).session(session).lean() as Row | null;
  if (revision?.amountKind === "scheduled_gross_v1") await purchaseRequestPreparation(await readPaymentSource(projectId, row.orderId, session), actor, session, at, true);
  const dto = await milestoneRequestDto(actor, row, session, at);
  if (input.sourceDigest !== dto.sourceDigest || !dto.canDecide) lcConflict();
  if (input.decision === "approve" && (dto.blockers.length || (dto.amountKind !== "scheduled_gross_v1" && dto.remainingPaise > dto.availableToRecordPaise) || dto.authorizedNetPaise === null)) lcConflict(dto.blockers[0]?.message ?? "The available payment balance changed.");
  await Decision.create([{ _id: lcNewId("milestone-request-decision"), requestId, revisionId: row.currentRevisionId, projectId, ...(dto.amountKind === "scheduled_gross_v1" && input.decision === "approve" ? { payableCeilingPaise: dto.paidPaise + dto.availableToRecordPaise, authorizationId: (await paymentRows(projectId, row.orderId, session)).authorization?._id } : {}), decision: input.decision, reason: input.reason, actorId: actor.id, at: at }], { session });
  const approvalStatus = input.decision === "approve" ? "approved" : input.decision === "reject" ? "rejected" : "changes_requested";
  await Request.updateOne({ _id: requestId, version: input.expectedVersion, approvalStatus: "pending" }, { $set: { approvalStatus, active: approvalStatus !== "rejected" }, $inc: { version: 1 } }, { session });
  return milestoneRequestDto(actor, { ...row, approvalStatus, version: row.version + 1 }, session, at);
}
export function createProcurementMilestonePaymentRequestsService(deps: LifecycleDependencies) {
  const now = deps.now ?? (() => new Date());
  return {
    async preparation(actor: PublicUser, projectId: string, orderId: string, milestoneId: string): Promise<MilestoneRequestPreparation> {
      return lcTransaction(async session => {
        await requireLifecycleProject(actor, projectId, session);
        if (!["procurement", "finance_head", "super_admin"].includes(actor.role)) lcMissing();
        const eligible = await milestoneRequestEligibility(projectId, orderId, session);
        if (!eligible.eligible) lcConflict(eligible.blockers[0]?.message);
        const source = await readPaymentSource(projectId, orderId, session);
        const details = await purchaseRequestPreparation(source, actor, session, now());
        return { ...details, opportunity: await opportunity(projectId, orderId, milestoneId, session, now()) };
      });
    },
    async detail(actor: PublicUser, projectId: string, requestId: string): Promise<MilestoneRequestDetail> {
      return lcTransaction(async session => {
        await requireLifecycleProject(actor, projectId, session);
        if (!["procurement", "finance_head", "super_admin"].includes(actor.role)) lcMissing();
        const row = await Request.findOne({ _id: requestId, projectId }).session(session).lean() as Row | null;
        if (!row) lcMissing();
        const revision = await Revision.findOne({ _id: row.currentRevisionId, requestId, projectId }).session(session).lean() as Row | null;
        if (!revision) lcMissing();
        const request = await milestoneRequestDto(actor, row, session, now());
        const current = revision.amountKind === "scheduled_gross_v1" ? await purchaseRequestPreparation(await readPaymentSource(projectId, row.orderId, session), actor, session, now()) : null;
        const project = await ProjectModel.findById(projectId).select({ status: 1 }).session(session).lean();
        const paymentReview = await paymentRequestReview(actor, row, request, session, now(), project?.status === "completed");
        return { request, paymentReview, snapshot: revision.preparationSnapshot ?? null, preparationDigest: revision.preparationDigest ?? null, currentPreparationDigest: current?.preparationDigest ?? null, submissionBlockers: request.submissionBlockers ?? [] };
      });
    },
    async list(actor: PublicUser, projectId: string | undefined, value: unknown = {}): Promise<ProcurementMilestonePaymentRequestsPage> {
      const page = lcParse(milestoneRequestListSchema, value), scopedProjectId = projectId ?? page.projectId;
      return lcTransaction(async session => {
        if (projectId && page.projectId && page.projectId !== projectId) lcMissing();
        if (scopedProjectId) await requireLifecycleProject(actor, scopedProjectId, session);
        else if (actor.role !== "super_admin" || !await UserModel.exists({ _id: actor.id, role: "super_admin", active: true, deletedAt: null }).session(session)) lcMissing();
        const eligibilityByOrder = new Map<string, Awaited<ReturnType<typeof milestoneRequestEligibility>>>();
        const eligibilityFor = async (scopeProjectId: string, orderId: string) => {
          const key = JSON.stringify([scopeProjectId, orderId]);
          let result = eligibilityByOrder.get(key);
          if (!result) { result = await milestoneRequestEligibility(scopeProjectId, orderId, session); eligibilityByOrder.set(key, result); }
          return result;
        };
        const orders = scopedProjectId ? await ProjectPurchaseOrderModel.find({ projectId: scopedProjectId, status: "approved", cancelledAt: null,
          approvedRevisionId: { $type: "string" }, ...(page.orderId ? { _id: page.orderId } : {}) }).select({ _id: 1 }).session(session).lean() : [];
        const orderEligibility: Awaited<ReturnType<typeof milestoneRequestEligibility>>[] = [];
        for (const order of orders) orderEligibility.push(await eligibilityFor(scopedProjectId!, String(order._id)));
        const eligibility = scopedProjectId && page.orderId ? await eligibilityFor(scopedProjectId, page.orderId)
          : !scopedProjectId || orderEligibility.some(result => result.eligible) ? { eligible: true, blockers: [] }
          : { eligible: false, blockers: orderEligibility.length ? [...new Map(orderEligibility.flatMap(result => result.blockers).map(blocker => [blocker.code, blocker])).values()]
            : [{ code: "MILESTONE_CLASSIFICATION_UNAVAILABLE", message: "Issue a classified non-PMC order before preparing a milestone request." }] };
        const items: ProcurementMilestonePaymentRequest[] = [];
        let total = 0;
        // Non-approved rows retain their approval status; all settlement statuses originate from approved rows.
        const approvalStatus = page.status && (["draft", "pending", "changes_requested", "rejected"].includes(page.status) ? page.status : "approved");
        const filter = { ...(scopedProjectId ? { projectId: scopedProjectId } : {}), ...(page.orderId ? { orderId: page.orderId } : {}), ...(approvalStatus ? { approvalStatus } : {}) };
        const search = page.search?.toLowerCase();
        const projectNames = new Map<string, string>();
        const at = now();
        let after: Row | undefined;
        for (;;) {
          const cursor = after ? { $or: [{ createdAt: { $lt: after.createdAt } }, { createdAt: after.createdAt, _id: { $gt: after._id } }] } : {};
          const candidates = await Request.find({ ...filter, ...cursor }).sort({ createdAt: -1, _id: 1 }).limit(50).session(session).lean() as Row[];
          if (!candidates.length) break;
          // Search needs only public display fields, not the financial or bank-bearing preparation projection.
          const displayRevisions = search ? await Revision.find({ _id: { $in: candidates.map(row => row.currentRevisionId) } })
            .select({ requestId: 1, projectId: 1, vendorName: 1, orderNumber: 1 }).session(session).lean() as Row[] : [];
          const revisionsById = new Map(displayRevisions.map(row => [String(row._id), row]));
          if (search) {
            const missingProjectIds = [...new Set(candidates.map(row => String(row.projectId)))].filter(id => !projectNames.has(id));
            if (missingProjectIds.length) {
              const projects = await ProjectModel.find({ _id: { $in: missingProjectIds } }).select({ name: 1 }).session(session).lean();
              for (const id of missingProjectIds) projectNames.set(id, "Project");
              for (const project of projects) projectNames.set(String(project._id), String(project.name));
            }
          }
          for (const row of candidates) {
            const currentEligibility = await eligibilityFor(row.projectId, row.orderId);
            if (!currentEligibility.eligible) continue;
            if (search) {
              const revision = revisionsById.get(String(row.currentRevisionId));
              const revisionFields = revision && revision.requestId === row._id && revision.projectId === row.projectId ? [String(revision.vendorName), String(revision.orderNumber)] : [];
              const fields = [projectNames.get(String(row.projectId)) ?? "Project", ...revisionFields];
              if (!fields.some(field => field.toLowerCase().includes(search))) continue;
            }
            // Derived paid/acknowledgement statuses must be resolved before counting or slicing the result.
            // Unfiltered and approval-only lists retain the existing page-bounded DTO projection.
            const dto = approvalStatus === "approved" ? await milestoneRequestDto(actor, row, session, at, currentEligibility) : undefined;
            if (page.status && dto && dto.status !== page.status) continue;
            if (total >= page.offset && items.length < page.limit) items.push(dto ?? await milestoneRequestDto(actor, row, session, at, currentEligibility));
            total++;
          }
          after = candidates.at(-1);
          if (candidates.length < 50) break;
        }
        const opportunities: MilestoneRequestOpportunity[] = [];
        if (scopedProjectId && eligibility.eligible && actor.role === "procurement") {
          for (const order of orders) {
            if (!(await eligibilityFor(scopedProjectId, String(order._id))).eligible) continue;
            const source = await readPaymentSource(scopedProjectId, String(order._id), session);
            for (const milestone of source.milestones) {
              const existing = await Request.findOne({ projectId: scopedProjectId, orderId: String(order._id), orderRevisionId: source.order.approvedRevisionId, milestoneId: milestone.id, active: true }).session(session).lean() as Row | null;
              const option = await opportunity(scopedProjectId, String(order._id), milestone.id, session, now(), existing?._id);
              opportunities.push({ ...option, ...(existing ? { existingRequestId: String(existing._id) } : {}) });
            }
          }
        }
        return { items, opportunities, total, limit: page.limit, offset: page.offset, ...eligibility };
      });
    },
    async command(actor: PublicUser, projectId: string, value: unknown) {
      const input = lcParse(milestoneRequestCommandSchema, value);
      const commandRequestId = input.action === "create" ? `proc-milestone-request-${lcDigest([projectId, actor.id, input.idempotencyKey])}` : input.requestId;
      return lcRunCommand(deps, actor, projectId, input, `milestone_request.${input.action}`, ["procurement"], async session => {
        const old = "requestId" in input ? await Request.findOne({ _id: input.requestId, projectId }).session(session).lean() as Row | null : null;
        if (input.action !== "create" && (!old || old.version !== input.expectedVersion)) lcConflict();
        if (input.action === "create" && input.expectedVersion !== 0) lcConflict();
        const orderId = input.action === "submit" ? old!.orderId : input.orderId;
        const milestoneId = input.action === "submit" ? old!.milestoneId : input.milestoneId;
        const eligibility = await milestoneRequestEligibility(projectId, orderId, session);
        if (!eligibility.eligible) lcConflict(eligibility.blockers[0]!.message);
        await activateMilestoneRequests(projectId, session, now());
        await readPaymentSource(projectId, orderId, session, true);
        const current = await opportunity(projectId, orderId, milestoneId, session, now(), old?._id);
        if (current.sourceDigest !== input.sourceDigest || !current.canPrepare) lcConflict("Refresh the current issued payment scope before continuing.");
        const oldRevision = old ? await Revision.findById(old.currentRevisionId).session(session).lean() as Row | null : null;
        const scheduled = input.action === "create" || oldRevision?.amountKind === "scheduled_gross_v1";
        const preparation = scheduled ? await purchaseRequestPreparation(await readPaymentSource(projectId, orderId, session), actor, session, now(), true) : null;
        if (input.action !== "submit" && scheduled && (input.amountKind !== "scheduled_gross_v1" || input.preparationDigest !== preparation!.preparationDigest || input.amountPaise !== current.grossPaise)) lcConflict("Use the exact issued milestone amount and review current vendor/bank details before saving.");
        if (input.action !== "submit" && !scheduled && (input.amountKind || input.preparationDigest)) lcConflict("Historical cash-ceiling requests retain their recorded representation.");
        if (input.action === "submit") {
          if (scheduled && input.preparationDigest && input.preparationDigest !== preparation!.preparationDigest) lcConflict("Review current purchase request details before submission.");
          if (!["draft", "changes_requested"].includes(old!.approvalStatus)) lcConflict("Only a draft or revised request can be submitted.");
          const dto = await milestoneRequestDto(actor, old!, session, now());
          if (!dto.canSubmit || await Decision.exists({ revisionId: old!.currentRevisionId }).session(session)) lcConflict(dto.blockers[0]?.message ?? "Revise this request before submitting it again.");
          const paymentState = await paymentRows(projectId, orderId, session);
          await Submission.create([{ _id: lcNewId("milestone-request-submission"), requestId: old!._id, revisionId: old!.currentRevisionId, projectId, authorizationId: paymentState.authorization?._id ?? null, authorizedNetPaise: current.authorizedNetPaise, paymentVersion: paymentState.account?.version ?? 0, actorId: actor.id, at: now() }], { session });
          await Request.updateOne({ _id: old!._id, version: input.expectedVersion }, { $set: { approvalStatus: "pending", active: true }, $inc: { version: 1 } }, { session });
          return milestoneRequestDto(actor, { ...old, approvalStatus: "pending", version: old!.version + 1 }, session, now());
        }
        if (old && (!["draft", "changes_requested", "rejected", "approved"].includes(old.approvalStatus) || old.orderId !== orderId || old.milestoneId !== milestoneId || old.orderRevisionId !== current.orderRevisionId)) lcConflict("Only an unapproved draft can be revised within its original milestone.");
        const paid = old ? lcSum(effectiveRequestPayments(await paymentRows(projectId, orderId, session), "procurementMilestoneRequestId", old._id).map(p => p.amountPaise)) : 0;
        if (!scheduled && paid > 0 && input.amountPaise <= paid) lcConflict("A revised request needs an additional unpaid amount; settled approvals remain unchanged.");
        if (!scheduled && (input.amountPaise < paid || input.amountPaise > current.grossPaise || current.availableToRequestPaise !== null && input.amountPaise - paid > current.availableToRequestPaise)) lcConflict("The request exceeds the current remaining milestone balance.");
        if (scheduled && current.authorizedNetPaise !== null && current.paidPaise !== null && current.authorizedNetPaise <= current.paidPaise && (current.paidPaise > 0 || old?.approvalStatus === "approved")) lcConflict("This milestone has no outstanding cash obligation to request.");
        if (await Request.exists({ projectId, orderId, orderRevisionId: current.orderRevisionId, milestoneId, active: true, ...(old ? { _id: { $ne: old._id } } : {}) }).session(session)) lcConflict("This milestone already has an active request.");
        const id = old?._id ?? commandRequestId, revisionId = lcNewId("milestone-request-revision"), at = now();
        await Revision.create([{ _id: revisionId, requestId: id, projectId, orderId, orderRevisionId: current.orderRevisionId, vendorId: current.vendorId, sourceDigest: current.sourceDigest,
          milestoneId, milestoneName: current.milestoneName, orderNumber: current.orderNumber, vendorName: current.vendorName, basisPoints: current.basisPoints, grossPaise: current.grossPaise,
          ...(scheduled ? { amountKind: "scheduled_gross_v1", scheduledGrossPaise: current.grossPaise, preparationDigest: preparation!.preparationDigest, preparationSnapshot: preparation!.snapshot } : {}),
          amountPaise: scheduled ? 0 : input.amountPaise, dueDate: input.dueDate, reason: input.reason, createdById: actor.id, createdAt: at }], { session });
        const row = { _id: id, projectId, orderId, orderRevisionId: current.orderRevisionId, vendorId: current.vendorId, milestoneId, currentRevisionId: revisionId, approvalStatus: "draft", active: true, version: (old?.version ?? 0) + 1, createdById: old?.createdById ?? actor.id, createdAt: old?.createdAt ?? at };
        if (old) await Request.updateOne({ _id: id, version: input.expectedVersion }, { $set: { currentRevisionId: revisionId, approvalStatus: "draft", active: true }, $inc: { version: 1 } }, { session });
        else await Request.create([row], { session });
        return milestoneRequestDto(actor, row, session, now());
      }, { entityId: commandRequestId, auditValues: requestAuditValues, reason: "reason" in input ? input.reason : null });
    },
    async approveAndRecord(actor: PublicUser, projectId: string, requestId: string, value: unknown) {
      return executePaymentRequest(deps, actor, projectId, requestId, lcParse(milestoneRequestApproveRecordSchema, value), "approve_and_record");
    },
    async recordPayment(actor: PublicUser, projectId: string, requestId: string, value: unknown) {
      return executePaymentRequest(deps, actor, projectId, requestId, lcParse(milestoneRequestRecordSchema, value), "record_payment");
    },
    async decide(actor: PublicUser, projectId: string, requestId: string, value: unknown) {
      const input = lcParse(milestoneRequestDecisionSchema, value);
      if (input.decision !== "approve" && input.financialReview) lcConflict("Financial preparation does not apply to a return or rejection.");
      return lcRunCommand(deps, actor, projectId, input, "milestone_request.decision", ["super_admin", "finance_head"], async (session, project) => {
        const at = now();
        let sourceDigest = input.sourceDigest;
        if (input.decision === "approve") {
          const row = await Request.findOne({ _id: requestId, projectId, version: input.expectedVersion, approvalStatus: "pending" }).session(session).lean() as Row | null;
          if (!row) lcConflict();
          const revision = await Revision.findOne({ _id: row.currentRevisionId, requestId }).session(session).lean() as Row | null;
          if (!revision) lcConflict();
          const view = await paymentRequestReview(actor, row, await milestoneRequestDto(actor, row, session, at), session, at, project.status === "completed", true);
          if (!view.actions.approve) lcConflict(view.hardBlockers[0]?.message ?? "This request cannot be approved.");
          sourceDigest = (await prepareRequestPayment(deps, actor, projectId, row, revision, input, session, project, at)).source.digest;
        }
        return applyRequestDecision(actor, projectId, requestId, { ...input, sourceDigest }, session, at);
      }, { entityId: requestId, auditValues: requestAuditValues, reason: input.reason, requestScope: requestId });
    }
  };
}

async function executePaymentRequest(deps: LifecycleDependencies, actor: PublicUser, projectId: string, requestId: string,
  input: ReturnType<typeof milestoneRequestApproveRecordSchema.parse>, mode: "approve_and_record" | "record_payment") {
  return lcRunCommand(deps, actor, projectId, input, `milestone_request.${mode}`, ["super_admin", "finance_head"], async (session, project) => {
    const at = (deps.now ?? (() => new Date()))();
    const row = await Request.findOne({ _id: requestId, projectId, version: input.expectedVersion, currentRevisionId: input.requestRevisionId,
      approvalStatus: mode === "approve_and_record" ? "pending" : "approved" }).session(session).lean() as Row | null;
    if (!row) lcConflict("Review the current request before recording payment.");
    const revision = await Revision.findOne({ _id: row.currentRevisionId, requestId, projectId }).session(session).lean() as Row | null;
    if (!revision) lcConflict();
    const before = await milestoneRequestDto(actor, row, session, at);
    const view = await paymentRequestReview(actor, row, before, session, at, project.status === "completed", input.amountPaise !== undefined);
    if (!(mode === "approve_and_record" ? view.actions.approveAndRecord : view.actions.record)) lcConflict(view.hardBlockers[0]?.message ?? "The requested payment is not fully available.");
    const amountPaise = input.amountPaise ?? (mode === "approve_and_record" ? before.amountPaise : view.recordAmountPaise);
    if (amountPaise == null || amountPaise <= 0) lcConflict("No payable amount remains for this phase.");
    const paidAt = input.paidAt ?? at.toISOString();
    const reason = input.reason ?? `Payment recorded for ${before.milestoneName}`;
    const prepared = await prepareRequestPayment(deps, actor, projectId, row, revision, { ...input, reason, automaticSchedule: true }, session, project, at);
    const ready = await milestoneRequestDto(actor, row, session, at);
    if (mode === "approve_and_record") {
      if (ready.paidPaise !== 0 || ready.amountPaise !== amountPaise || ready.payableRemainingPaise !== amountPaise || ready.availableToRecordPaise !== amountPaise) lcConflict("The exact requested amount is not fully payable. Approve only, then review the net settlement amount.");
      await applyRequestDecision(actor, projectId, requestId, { expectedVersion: input.expectedVersion, sourceDigest: prepared.source.digest, idempotencyKey: input.idempotencyKey, decision: "approve", reason }, session, at);
    } else {
      const reviewed = await paymentRequestReview(actor, row, ready, session, at, project.status === "completed", input.amountPaise !== undefined);
      if (!reviewed.actions.record || reviewed.recordAmountPaise !== amountPaise || ready.availableToRecordPaise < amountPaise) lcConflict("Use the exact reviewed outstanding payable amount.");
    }
    const freshRows = await paymentRows(projectId, row.orderId, session);
    const freshSource = await readPaymentSource(projectId, row.orderId, session);
    await applyPaymentCommand(actor, projectId, {
      action: "record", expectedVersion: freshRows.account?.version ?? 0, sourceDigest: freshSource.digest, idempotencyKey: input.idempotencyKey,
      orderId: row.orderId, procurementMilestoneRequestId: requestId, procurementMilestoneRequestRevisionId: row.currentRevisionId,
      transactionId: input.transactionId, amountPaise: amountPaise, allocations: [{ milestoneId: row.milestoneId, amountPaise: amountPaise }],
      paidAt, method: input.method, reference: input.reference, evidenceIds: input.evidenceIds, note: input.note
    }, session, project, at);
    const current = await Request.findOne({ _id: requestId, projectId }).session(session).lean() as Row;
    return { request: await milestoneRequestDto(actor, current, session, at), transactionId: input.transactionId, amountPaise, paidAt };
  }, { allowCompleted: mode === "record_payment", entityId: requestId, requestScope: requestId, reason: input.reason ?? "Purchase-request phase payment submitted", auditValues: result => ({ ...requestAuditValues(result.request), transactionId: result.transactionId }) });
}
