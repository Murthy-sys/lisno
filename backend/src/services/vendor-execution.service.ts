import { readExecutionDateMode } from "./execution-date-mode.js";
import { hasVendorIssuedWorkAccess } from "../domain/vendor-issued-work-access.js";
import { projectExecutionDeadline, reportDto, reportActions, reportReviewDto } from "./execution-report-reviews.js";
import { VendorExecutionReportReviewModel } from "../models/VendorExecutionReportReview.js";
import { notifyExecutionReport } from "./execution-report-notifications.js";
import type { ExecutionReportQuery, ExecutionReportPage } from "../contracts/vendor-execution.js";
import { scheduleBoundsError } from "../domain/execution-timing.js";
import { recoverExecutionTiming } from "./execution-timing.service.js";
import { notifyExecutionSchedule } from "./execution-schedule-notifications.js";
import { readPmcExecutionPaymentReadiness } from "./pmc-client-payments/readiness.js";
import { enrollIssuedExecutionDeadlines, listUnissuedPriorityDeadlines } from "./execution-priority-deadlines.js";
import { randomUUID } from "node:crypto";
import mongoose, { type ClientSession } from "mongoose";
import type { VendorProjectsQuery, VendorProjectSummary, VendorProjectsPage, VendorProjectDetail, ExecutionCommand, ExecutionPage, ExecutionPolicy, ExecutionQuery, ExecutionHistoryPage, ExecutionPortfolio, ExecutionPortfolioQuery, ExecutionWork } from "../contracts/vendor-execution.js";
import type { ApprovedPurchaseOrderLine } from "../domain/project-purchase-order.js";
import { executionReportQuerySchema, vendorProjectsQuerySchema, vendorProjectWorkQuerySchema, executionDetailQuerySchema, defaultExecutionPolicy, executionCommandSchema, executionDigest, executionLocalDate, executionPortfolioQuerySchema, executionQuerySchema, vendorExecutionQuerySchema, vendorExecutionSummary, sortVendorExecution, nextExecutionDate } from "../domain/vendor-execution.js";
import { vendorWorkAssignmentId } from "../domain/vendor-work.js";
import { ApiError } from "../middleware/errors.js";
import { VendorExecutionStateModel } from "../models/VendorExecutionState.js";
import { VendorExecutionEventModel } from "../models/VendorExecutionEvent.js";
import { VendorExecutionReviewModel } from "../models/VendorExecutionReview.js";
import { VendorWorkAssignmentModel } from "../models/VendorWorkAssignment.js";
import { ProjectPurchaseOrderModel } from "../models/ProjectPurchaseOrder.js";
import { ProjectModel } from "../models/Project.js";
import { UserModel } from "../models/User.js";
import { AiEstimatorKnowledgeVendorModel } from "../models/AiEstimatorKnowledgeVendor.js";
import type { AuditService } from "./audit.service.js";
import type { PublicUser } from "./auth.service.js";
import { appendExecutionChange } from "./execution-change-events.js";
import { assertCompletionReviewAllowsOrderChanges } from "./site-completion-fence.js";
import { executionNotFound, executionProjectIds, requireExecutionActor, requireExecutionProject } from "./vendor-execution-access.js";
import { cacheExecutionProjectNumbers, cacheLatestVendorReports, currentExecutionImages, defaultExecutionDaily, editableExecutionStates, executionCached, executionCounts, executionWorkDto, iso, type DailyReader, type ExecutionProjectionCache, type ExecutionRow as Row } from "./vendor-execution-projection.js";
import { vendorActivation } from "./vendor-readiness.service.js";

function conflict(message = "This work has changed. Refresh it before trying again."): never { throw new ApiError(409, "EXECUTION_VERSION_CONFLICT", message); }
function invalid(message: string): never { throw new ApiError(400, "VALIDATION_ERROR", message); }
const transaction = <T>(run: (session: ClientSession) => Promise<T>): Promise<T> => mongoose.connection.transaction(run, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" }, readPreference: "primary" });
function newState(assignment: Row, at: Date, accessAvailableAt: Date | null): Row { return { _id: String(assignment._id), assignmentId: String(assignment._id), projectId: assignment.projectId, vendorId: assignment.vendorId, workflowVersion: 1, version: 1, executionRound: 1,
  acknowledgementChecklist: null, proposalRevision: 0, status: "assigned", progress: assignment.progress ?? 0, latestNote: assignment.note ?? "", latestReportAt: null, acknowledgedAt: null, accessAvailableAt, proposedSchedule: null, schedule: null, reportingStartsOn: null,
  hold: null, evidenceExemption: null, submissionId: null, verificationId: null, roundStartedAt: at, createdAt: at, updatedAt: at }; }

export interface ExecutionVerificationSnapshot { assignmentId: string; verificationId: string; executionRound: number; submissionVersion: number; imageIds: string[] }
export async function currentExecutionVerification(assignment: Row, session: ClientSession): Promise<ExecutionVerificationSnapshot | null> {
  const state = await VendorExecutionStateModel.findById(assignment._id).session(session).lean() as Row | null;
  if (!state || state.status !== "site_verified" || !state.verificationId || !state.submissionId) return null;
  const review = await VendorExecutionReviewModel.findOne({ _id: state.submissionId, assignmentId: assignment._id, executionRound: state.executionRound, "decision.outcome": "verified" }).session(session).lean() as Row | null;
  if (!review || state.verificationId !== review._id) return null;
  const images = await currentExecutionImages(assignment, state, session);
  if (review.imageIds.some((id: string) => !images.includes(id))) return null;
  return { assignmentId: String(assignment._id), verificationId: state.verificationId, executionRound: state.executionRound, submissionVersion: review.submissionVersion, imageIds: [...review.imageIds] };
}
export async function assertExecutionEditable(assignment: Row, session: ClientSession): Promise<void> {
  const payment = await readPmcExecutionPaymentReadiness(assignment.projectId, assignment.orderId, session, assignment.sourceLineItemKey);
  if (!payment.ready) throw new ApiError(409, "PMC_ADVANCE_ACKNOWLEDGEMENT_REQUIRED", payment.blockers[0]?.message ?? "The vendor must acknowledge the client advance before execution starts.");
  const state = await VendorExecutionStateModel.findById(assignment._id).session(session).lean() as Row | null;
  if (state && (!editableExecutionStates.includes(state.status) || state.hold)) throw new ApiError(409, "EXECUTION_LOCKED", "This execution round is on hold or already submitted for review.");
}
/** Explicit query evidence does not authorize work reporting or change a manager hold. */
export async function assertExecutionReportEvidenceEditable(assignment: Row, actor: PublicUser, reportId: string, expectedReportRevision: number, session: ClientSession): Promise<void> {
  await requireExecutionActor(actor, session, true);
  const state = await VendorExecutionStateModel.findById(assignment._id).session(session).lean() as Row | null;
  const work = await executionWorkDto(assignment, state, actor, defaultExecutionPolicy(assignment.projectId), new Date(), session, defaultExecutionDaily);
  if (!work.allowedActions.includes("reply_report")) throw new ApiError(403, "EXECUTION_ACTION_NOT_ALLOWED", "Query evidence is not available for this work.");
  const fenced = await VendorExecutionReportReviewModel.updateOne({ assignmentId: assignment._id, projectId: assignment.projectId, vendorId: actor.vendorId, reportId, executionRound: state?.executionRound, state: "queried", revision: expectedReportRevision }, { $inc: { evidenceEpoch: 1 } }, { session });
  if (fenced.matchedCount !== 1) conflict("The query changed. Refresh it before adding evidence.");
}
export async function assertExecutionVerified(assignment: Row, session: ClientSession): Promise<void> {
  const state = await VendorExecutionStateModel.exists({ _id: assignment._id }).session(session);
  if (!state) {
    if (["submitted_for_client", "client_approved"].includes(assignment.status)) return;
    throw new ApiError(409, "EXECUTION_SETUP_REQUIRED", "Set up execution tracking and complete Site Manager verification first.");
  }
  const payment = await readPmcExecutionPaymentReadiness(assignment.projectId, assignment.orderId, session, assignment.sourceLineItemKey);
  if (!payment.ready) throw new ApiError(409, "PMC_ADVANCE_ACKNOWLEDGEMENT_REQUIRED", payment.blockers[0]?.message ?? "The vendor must acknowledge the client advance before execution starts.");
  if (!(await currentExecutionVerification(assignment, session))) throw new ApiError(409, "EXECUTION_VERIFICATION_REQUIRED", "The assigned Site Manager must verify the current completion submission first.");
}
export async function assertNoExecutionActivityForAmendment(assignmentIds: string[], session: ClientSession): Promise<void> {
  if (!assignmentIds.length) return;
  const activity = await VendorExecutionEventModel.exists({ assignmentId: { $in: assignmentIds }, action: { $nin: ["issued", "setup"] } }).session(session);
  const state = await VendorExecutionStateModel.exists({ _id: { $in: assignmentIds }, $or: [{ acknowledgedAt: { $ne: null } }, { latestReportAt: { $ne: null } }, { submissionId: { $ne: null } }, { schedule: { $ne: null } }] }).session(session);
  if (activity || state) throw new ApiError(409, "VENDOR_WORK_AMENDMENT_RECONCILIATION_REQUIRED", "The vendor has acknowledged or updated this work. Reconcile execution before amending the order.");
}
export async function invalidateExecutionVerificationForClientChanges(assignmentId: string, actorId: string, reason: string, session: ClientSession, at: Date, policy = defaultExecutionPolicy("", at)): Promise<void> {
  let state = await VendorExecutionStateModel.findById(assignmentId).session(session).lean() as Row | null;
  if (!state) {
    const assignment = await VendorWorkAssignmentModel.findById(assignmentId).session(session).lean() as Row | null;
    if (!assignment) throw new ApiError(409, "EXECUTION_SOURCE_CONFLICT", "The Client decision has no corresponding vendor assignment.");
    state = newState(assignment, at, null);
    // Explicit Client rework enables tracking prospectively; the old approval round stays untouched.
    state.version = 0; state.executionRound = 0;
    await VendorExecutionStateModel.create([{ ...state, version: 1, executionRound: 1 }], { session });
    state.version = 1; state.executionRound = 0;
  }
  const sourceAssignment = await VendorWorkAssignmentModel.findById(assignmentId).session(session).lean();
  const referenceMode = !!sourceAssignment && await readExecutionDateMode(sourceAssignment.projectId, sourceAssignment.orderId, sourceAssignment.sourceLineItemKey, session) === "reference";
  const version = state.version + 1; const executionRound = state.executionRound + 1;
  await VendorExecutionStateModel.updateOne({ _id: assignmentId, version: state.version }, { $set: { status: "changes_requested", version, executionRound, submissionId: null, verificationId: null, evidenceExemption: null, latestReportAt: null, roundStartedAt: at, latestNote: reason, updatedAt: at,
    reportingStartsOn: state.schedule ? [state.schedule.startDate, nextExecutionDate(executionLocalDate(at, policy.timezone))].sort().at(-1) : referenceMode && state.acknowledgedAt ? nextExecutionDate(executionLocalDate(at, policy.timezone)) : null } }, { session });
  await VendorExecutionEventModel.create([{ _id: `execution-event-${randomUUID()}`, assignmentId, projectId: state.projectId, vendorId: state.vendorId, actorId, action: "client_changes_requested", occurredAt: at,
    localDate: executionLocalDate(at, policy.timezone), timezone: policy.timezone, executionRound, version, idempotencyKey: `client-rework:${version}`, requestDigest: executionDigest({ reason, version }), reason, note: reason, progress: state.progress, status: "changes_requested" }], { session });
  await appendExecutionChange({ assignmentId, projectId: state.projectId, vendorId: state.vendorId, version, kind: "client_changes_requested", occurredAt: at }, session);
}

/** Trusted approval hook, called after assignment insertion but potentially before the order header changes. */
export async function initializeIssuedExecution(approval: { orderId: string; projectId: string; vendorId: string; revision: number; lines: readonly ApprovedPurchaseOrderLine[]; actorId?: string; occurredAt?: Date; approvedRevisionId?: string }, session: ClientSession): Promise<void> {
  const at = approval.occurredAt ?? new Date();
  await enrollIssuedExecutionDeadlines(approval.projectId, approval.lines, at, session);
  const member = await UserModel.exists({ role: "vendor", vendorId: approval.vendorId, active: true }).session(session);
  const vendor = member ? await AiEstimatorKnowledgeVendorModel.findById(approval.vendorId).session(session).lean() : null;
  const accessAvailableAt = vendor && hasVendorIssuedWorkAccess(await vendorActivation(vendor, session)) ? at : null;
  for (const line of approval.lines) {
    const id = vendorWorkAssignmentId(approval.orderId, approval.revision, line.id);
    const assignment = await VendorWorkAssignmentModel.findOne({ _id: id, projectId: approval.projectId, vendorId: approval.vendorId, orderId: approval.orderId, orderRevision: approval.revision }).session(session).lean() as Row | null;
    if (!assignment) throw new ApiError(409, "EXECUTION_SOURCE_CONFLICT", "Issued work is missing its stable vendor assignment.");
    const state = await VendorExecutionStateModel.findById(id).session(session).lean();
    if (state) continue;
    await VendorExecutionStateModel.create([newState(assignment, at, accessAvailableAt)], { session });
    await VendorExecutionEventModel.create([{ _id: `execution-issued:${id}`, assignmentId: id, projectId: approval.projectId, vendorId: approval.vendorId, actorId: approval.actorId ?? "system:work-order", action: "issued", occurredAt: at,
      localDate: executionLocalDate(at), timezone: "Asia/Kolkata", executionRound: 1, version: 1, idempotencyKey: "issued-order", requestDigest: executionDigest({ orderId: approval.orderId, revision: approval.revision, lineId: line.id }), status: "assigned", progress: assignment.progress ?? 0 }], { session });
    await appendExecutionChange({ projectId: approval.projectId, vendorId: approval.vendorId, assignmentId: id, version: 1, kind: "issued", occurredAt: at }, session);
  }
}

export interface VendorExecutionService {
  listMine(actor: PublicUser, query?: ExecutionQuery): Promise<ExecutionPage>;
  project(actor: PublicUser, projectId: string, query?: ExecutionQuery): Promise<ExecutionPage>;
  portfolio(actor: PublicUser, query?: ExecutionPortfolioQuery): Promise<ExecutionPortfolio>;
  vendorProjects(actor: PublicUser, query?: VendorProjectsQuery): Promise<VendorProjectsPage>;
  vendorProject(actor: PublicUser, projectId: string, query?: ExecutionQuery): Promise<VendorProjectDetail>;
  detail(actor: PublicUser, assignmentId: string, projectId?: string): Promise<ExecutionWork>;
  reports(actor: PublicUser, assignmentId: string, query?: ExecutionReportQuery): Promise<ExecutionReportPage>;
  history(actor: PublicUser, assignmentId: string, query?: ExecutionQuery): Promise<ExecutionHistoryPage>;
  command(actor: PublicUser, assignmentId: string, command: ExecutionCommand, projectId?: string): Promise<ExecutionWork>;
  /** Composes an authorized execution command into an existing transaction. */
  commandInSession(actor: PublicUser, assignmentId: string, command: ExecutionCommand, projectId: string | undefined, session: ClientSession): Promise<ExecutionWork>;
}
export function createVendorExecutionService(input: { audit: AuditService; now?: () => Date;
  readPolicy?: (projectId: string, session: ClientSession) => Promise<ExecutionPolicy>;
  readDaily?: DailyReader;
  readDeliveryHealth?: () => Promise<import("../contracts/vendor-execution.js").ExecutionDeliveryHealth>;
  onChangeInTransaction?: (event: { projectId: string; assignmentId: string; vendorId: string; version: number; kind: string; occurredAt: Date }, session: ClientSession) => Promise<void>
}): VendorExecutionService {
  const now = input.now ?? (() => new Date());
  const readPolicy = input.readPolicy ?? (async projectId => defaultExecutionPolicy(projectId, now()));
  const readDaily = input.readDaily ?? defaultExecutionDaily;
  const change = input.onChangeInTransaction ?? appendExecutionChange;
  async function assignmentFor(actor: PublicUser, assignmentId: string, session: ClientSession, mutation = false): Promise<Row> {
    await requireExecutionActor(actor, session, mutation);
    const row = await VendorWorkAssignmentModel.findById(assignmentId).session(session).lean() as Row | null;
    if (!row) executionNotFound();
    if (actor.role === "vendor") { if (row.vendorId !== actor.vendorId) executionNotFound(); }
    else await requireExecutionProject(actor, row.projectId, session);
    const order = await ProjectPurchaseOrderModel.exists({ _id: row.orderId, projectId: row.projectId, vendorId: row.vendorId, approvedRevision: row.orderRevision, approvedRevisionId: { $ne: null }, cancelledAt: null }).session(session);
    if ((mutation || actor.role === "vendor") && (!order || row.status === "superseded")) executionNotFound();
    return row;
  }
  const dto = async (actor: PublicUser, row: Row, session: ClientSession, cache: ExecutionProjectionCache = new Map()): Promise<ExecutionWork> => executionWorkDto(row,
    await executionCached(cache, `state:${row._id}`, async () => VendorExecutionStateModel.findById(row._id).session(session).lean()) as Row | null,
    actor, await executionCached(cache, `policy:${row.projectId}`, () => readPolicy(row.projectId, session)), now(), session, readDaily, cache);
  async function page(actor: PublicUser, filter: Row, query: ExecutionQuery, session: ClientSession, project?: Row, cache: ExecutionProjectionCache = new Map()): Promise<ExecutionPage> {
    const vendorList = actor.role === "vendor" && !project;
    const parsed = (vendorList ? vendorExecutionQuerySchema : executionQuerySchema).safeParse(query); if (!parsed.success) invalid("Execution filters are invalid.");
    const { limit, offset, q, vendorId, status, flag } = parsed.data;
    const rows = await VendorWorkAssignmentModel.find({ ...filter, status: { $ne: "superseded" } }).sort({ targetDate: 1, _id: 1 }).session(session).lean() as Row[];
    await cacheExecutionProjectNumbers([...rows.map(row => String(row.projectId)), ...(project ? [String(project._id)] : [])], session, cache);
    if (project) cache.set(`project:${project._id}`, Promise.resolve(project));
    const states = await VendorExecutionStateModel.find({ _id: { $in: rows.map(row => row._id) } }).session(session).lean() as Row[];
    const stateById = new Map(states.map(state => [String(state._id), state]));
    for (const row of rows) cache.set(`state:${row._id}`, Promise.resolve(stateById.get(String(row._id)) ?? null));
    await cacheLatestVendorReports(rows, stateById, session, cache);
    const items: ExecutionWork[] = [];
    const projectItems: ExecutionWork[] = [];
    const issuedKeys = new Set<string>();
    for (const row of rows) {
      const item = await dto(actor, row, session, cache); if (item.status === "superseded") continue;
      projectItems.push(item);
      if (item.priorityDeadline) issuedKeys.add(JSON.stringify([row.estimateId, row.sourceLineItemKey]));
      if (vendorId && item.vendorId !== vendorId) continue;
      if (status && item.status !== status || flag && !item.flags.includes(flag)) continue;
      if (q && ![item.itemName, item.roomName, item.vendorName, item.orderNumber, item.mainBasketName ?? "", item.subBasketName ?? ""].join(" ").toLocaleLowerCase().includes(q.toLocaleLowerCase())) continue;
      items.push(item);
    }
    const sortedItems = vendorList ? sortVendorExecution(items, query.sort) : items;
    return { ...(vendorList ? { vendorSummary: vendorExecutionSummary(projectItems) } : {}), project: project ? { id: String(project._id), name: project.name, projectNumber: await cache.get(`project-number:${project._id}`) as string | null, status: project.status, completionAuthority: project.completionAuthority ?? "legacy_staff", executionDeadline: projectExecutionDeadline(project, (await readPolicy(String(project._id), session)).timezone) } : null,
      projectCounts: project ? executionCounts(projectItems) : null, items: sortedItems.slice(offset, offset + limit), total: items.length, limit, offset, counts: executionCounts(items), policy: project ? await readPolicy(String(project._id), session) : null,
      ...(project ? { unissuedPriorityDeadlines: await listUnissuedPriorityDeadlines(String(project._id), issuedKeys, now(), session) } : {}),
      canManagePolicy: Boolean(project && ["site_manager", "super_admin"].includes(actor.role)) };
  }
  // Reuse the execution projection and issued-order visibility, without staff project DTOs.
  async function vendorProjectWork(actor: PublicUser, session: ClientSession, projectId?: string): Promise<ExecutionWork[]> {
    await requireExecutionActor(actor, session);
    if (actor.role !== "vendor") executionNotFound();
    const rows = await VendorWorkAssignmentModel.find({ vendorId: actor.vendorId, ...(projectId ? { projectId } : {}), status: { $ne: "superseded" } }).sort({ targetDate: 1, _id: 1 }).session(session).lean() as Row[];
    const cache: ExecutionProjectionCache = new Map();
    const projectIds = [...new Set(rows.map(row => String(row.projectId)))];
    const projects = await ProjectModel.find({ _id: { $in: projectIds } }).session(session).lean() as Row[];
    const existing = new Set(projects.map(project => String(project._id)));
    for (const project of projects) cache.set(`project:${project._id}`, Promise.resolve(project));
    await cacheExecutionProjectNumbers(projectIds, session, cache);
    const states = await VendorExecutionStateModel.find({ _id: { $in: rows.map(row => row._id) } }).session(session).lean() as Row[];
    const stateById = new Map(states.map(state => [String(state._id), state]));
    for (const row of rows) cache.set(`state:${row._id}`, Promise.resolve(stateById.get(String(row._id)) ?? null));
    await cacheLatestVendorReports(rows, stateById, session, cache);
    const items: ExecutionWork[] = [];
    for (const row of rows) {
      if (!existing.has(String(row.projectId))) continue;
      const item = await dto(actor, row, session, cache);
      if (item.status !== "superseded") items.push(item);
    }
    return items;
  }
  function vendorProjectSummary(items: ExecutionWork[]): VendorProjectSummary {
    const first = items[0]!;
    return { projectId: first.projectId, projectName: first.projectName, projectNumber: first.projectNumber ?? null, workCount: items.length, counts: executionCounts(items) };
  }
  async function commandInSession(actor: PublicUser, assignmentId: string, value: ExecutionCommand, projectId: string | undefined, session: ClientSession): Promise<ExecutionWork> {
    if (!session.inTransaction()) throw new Error("Execution commands require an active transaction.");
      const parsed = executionCommandSchema.safeParse(value); if (!parsed.success) invalid(parsed.error.issues.map(issue => issue.message).join(" "));
      const fields = parsed.data; const assignment = await assignmentFor(actor, assignmentId, session, true);
      if (projectId && assignment.projectId !== projectId) executionNotFound();
      if (fields.action === "exempt_evidence") throw new ApiError(409, "EXECUTION_EVIDENCE_EXEMPTION_DISABLED", "Photo exemptions are no longer available. Add current-round photos before submitting completion.");
      const requestDigest = executionDigest(fields);
      const receipt = await VendorExecutionEventModel.findOne({ assignmentId, actorId: actor.id, idempotencyKey: fields.idempotencyKey }).session(session).lean();
      if (receipt) { if (receipt.requestDigest !== requestDigest) conflict("This request key was already used for a different execution update."); return dto(actor, assignment, session); }
      // Fence project commitments/source changes as well as assignment/order state.
      if (["acknowledge", "propose_schedule", "confirm_schedule", "request_schedule_revision", "setup"].includes(fields.action)) {
        await ProjectModel.updateOne({ _id: assignment.projectId }, { $inc: { estimationFenceEpoch: 1 } }, { session });
        const orderFence = await ProjectPurchaseOrderModel.updateOne({ _id: assignment.orderId, approvedRevision: assignment.orderRevision, cancelledAt: null }, { $inc: { accessAuthorityEpoch: 1 } }, { session });
        if (orderFence.matchedCount !== 1) conflict();
      }
      await assertCompletionReviewAllowsOrderChanges(assignment.projectId, session);
      let state = await VendorExecutionStateModel.findById(assignmentId).session(session).lean() as Row | null;
      const at = now();
      const current = await executionWorkDto(assignment, state, actor, await readPolicy(assignment.projectId, session), at, session, readDaily);
      if (!current.allowedActions.includes(fields.action)) throw new ApiError(403, "EXECUTION_ACTION_NOT_ALLOWED", "This execution action is not available to your role in the current work state.");
      if ((state?.version ?? 0) !== fields.expectedVersion) conflict();
      const policy = await readPolicy(assignment.projectId, session); const localDate = executionLocalDate(at, policy.timezone);
      const initializing = !state;
      if (!state) state = newState(assignment, at, null);
      const eventId = `execution-event-${randomUUID()}`;
      const referenceMode = current.dateMode === "reference";
      const referenceAction = referenceMode && ["acknowledge", "propose_schedule"].includes(fields.action);
      const next: Row = { ...state, updatedAt: at, version: initializing ? 1 : state.version + 1 };
      if (referenceMode && state.acknowledgedAt && state.status === "awaiting_schedule") next.status = "not_started";
      if (!referenceAction && ["acknowledge", "propose_schedule", "confirm_schedule", "request_schedule_revision"].includes(fields.action)) {
        if (!current.scheduleConstraints || fields.constraintsVersion !== current.scheduleConstraints.version) conflict("Execution timing or issued scope changed. Refresh before submitting dates.");
        if (["acknowledge", "propose_schedule", "confirm_schedule"].includes(fields.action)) {
          if (typeof fields.startDate !== "string" || typeof fields.finishDate !== "string") invalid("Choose a start date and a completion date.");
          const problem = scheduleBoundsError(current.scheduleConstraints, fields.startDate, fields.finishDate);
          if (problem) throw new ApiError(409, "EXECUTION_SCHEDULE_OUTSIDE_TIMELINE", problem);
        }
        if (["confirm_schedule", "request_schedule_revision"].includes(fields.action) &&
          (!state.proposedSchedule || state.proposedSchedule.status === "revision_requested" ||
            fields.proposalRevision !== (state.proposedSchedule.revision ?? 1))) conflict("The vendor proposal changed. Review the current dates before deciding.");
      }
      const imageIds = fields.imageIds ?? [];
      if (imageIds.length) { const available = await currentExecutionImages(assignment, state, session); if (imageIds.some(id => !available.includes(id))) throw new ApiError(409, "EXECUTION_EVIDENCE_INVALID", "Completion evidence must belong to this assignment and current execution round."); }
      const submitForVerification = async () => {
        const images = fields.imageIds ?? (fields.updateType === "completed" ? [] : await currentExecutionImages(assignment, next, session));
        if (!images.length) throw new ApiError(409, "EXECUTION_EVIDENCE_REQUIRED", "Add at least one current-round photo before submitting completion.");
        const id = `execution-review:${assignmentId}:${next.executionRound}`;
        await VendorExecutionReviewModel.create([{ _id: id, assignmentId, projectId: assignment.projectId, vendorId: assignment.vendorId, executionRound: next.executionRound, submissionVersion: next.version, submittedById: actor.id,
          submittedAt: at, note: fields.note, imageIds: images, evidenceExemptionReason: null, evidenceExemptionGrantedById: null }], { session });
        next.submissionId = id; next.status = "awaiting_verification"; next.latestNote = fields.note;
      };
      switch (fields.action) {
        case "setup":
          await recoverExecutionTiming(assignment.projectId, actor.id, at, session); break;
        case "acknowledge": case "propose_schedule": {
          if (referenceAction) {
            const startDate = fields.startDate === undefined ? state.referenceDates?.startDate ?? null : fields.startDate;
            const finishDate = fields.finishDate === undefined ? state.referenceDates?.finishDate ?? null : fields.finishDate;
            if (startDate && finishDate && finishDate < startDate) invalid("Finish date cannot precede start date.");
            next.referenceDates = { startDate, finishDate, updatedAt: at, updatedById: actor.id };
            if (!state.acknowledgementChecklist) {
              if (!fields.checklist) invalid("Complete all acknowledgement checklist declarations.");
              next.acknowledgementChecklist = { ...fields.checklist, actorId: actor.id, acknowledgedAt: at.toISOString(),
                orderId: assignment.orderId, orderRevision: assignment.orderRevision, sourceLineItemKey: assignment.sourceLineItemKey,
                constraintsVersion: current.scheduleConstraints!.version };
            }
            if (fields.action === "acknowledge") {
              next.acknowledgedAt = at; next.accessAvailableAt = state.accessAvailableAt ?? at; next.status = "not_started";
              next.reportingStartsOn = state.reportingStartsOn ?? nextExecutionDate(localDate);
            }
            break;
          }
          if ((state.schedule || state.proposedSchedule) && !fields.reason) invalid("A replacement proposal or schedule change needs a reason.");
          if (!state.acknowledgementChecklist) {
            if (!fields.checklist) invalid("Complete all acknowledgement checklist declarations.");
            next.acknowledgementChecklist = { ...fields.checklist, actorId: actor.id, acknowledgedAt: at.toISOString(),
              orderId: assignment.orderId, orderRevision: assignment.orderRevision, sourceLineItemKey: assignment.sourceLineItemKey,
              constraintsVersion: fields.constraintsVersion };
          }
          if (fields.action === "acknowledge") { next.acknowledgedAt = at; next.accessAvailableAt = state.accessAvailableAt ?? at; next.status = "awaiting_schedule"; }
          next.proposalRevision = (state.proposalRevision ?? state.proposedSchedule?.revision ?? 0) + 1;
          next.proposedSchedule = { startDate: fields.startDate, finishDate: fields.finishDate, reason: fields.reason ?? null,
            revision: next.proposalRevision, submittedAt: at, submittedById: actor.id, constraintsVersion: fields.constraintsVersion,
            status: "pending", revisionRequest: null }; break;
        }
        case "request_schedule_revision":
          next.proposedSchedule = { ...state.proposedSchedule, status: "revision_requested",
            revisionRequest: { actorId: actor.id, requestedAt: at, reason: fields.reason } }; break;
        case "confirm_schedule":
          if (!state.acknowledgementChecklist || state.proposedSchedule?.constraintsVersion !== fields.constraintsVersion) conflict("The proposed timeline is stale. Request revised dates from the vendor.");
          if (state.schedule && !fields.reason) invalid("A schedule change needs a reason.");
          if (!state.proposedSchedule || fields.startDate !== state.proposedSchedule.startDate || fields.finishDate !== state.proposedSchedule.finishDate) invalid("Confirm the vendor's current proposed start and finish dates.");
          next.schedule = { startDate: fields.startDate, finishDate: fields.finishDate, revision: (state.schedule?.revision ?? 0) + 1, confirmedAt: at, confirmedById: actor.id };
          next.proposedSchedule = null;
          // A revised schedule does not erase obligations already established by the original commitment.
          next.reportingStartsOn = state.reportingStartsOn ?? [fields.startDate!, nextExecutionDate(localDate)].sort().at(-1);
          if (["assigned", "awaiting_schedule"].includes(state.status)) next.status = "not_started";
          break;
        case "approve_report": case "query_report": case "reply_report": {
          const review = await VendorExecutionReportReviewModel.findOne({ assignmentId, reportId: fields.reportId, projectId: assignment.projectId, vendorId: assignment.vendorId, executionRound: state.executionRound }).session(session).lean() as Row | null;
          if (!review || review.revision !== fields.expectedReportRevision) conflict("The report review changed. Refresh the report before deciding.");
          const report = await VendorExecutionEventModel.findOne({ _id: fields.reportId, assignmentId, projectId: assignment.projectId, vendorId: assignment.vendorId, executionRound: state.executionRound, action: "report" }).session(session).lean();
          if (!report || !reportActions(reportReviewDto(review), actor, true).includes(fields.action)) throw new ApiError(403, "EXECUTION_ACTION_NOT_ALLOWED", "This report action is not available.");
          const available = await currentExecutionImages(assignment, state, session);
          if ([...(report.imageIds ?? []), ...review.history.flatMap((entry: Row) => entry.imageIds ?? [])].some(id => !available.includes(id))) throw new ApiError(409, "EXECUTION_EVIDENCE_INVALID", "Report evidence is no longer available for this round.");
          const revision = review.revision + 1;
          const updated = await VendorExecutionReportReviewModel.updateOne({ _id: review._id, revision: fields.expectedReportRevision, state: review.state }, {
            $set: { state: fields.action === "approve_report" ? "approved" : fields.action === "query_report" ? "queried" : "reply_pending", revision },
            $push: { history: { action: fields.action, actorId: actor.id, occurredAt: at, note: fields.note ?? "Update approved.", imageIds, revision } }
          }, { session, runValidators: true });
          if (updated.matchedCount !== 1) conflict();
          break;
        }
        case "report":
          if (fields.updateType === "started" && (next.status !== "not_started" || state.progress !== 0)) invalid("Started working is available only before work has begun.");
          if (fields.updateType === "hold" && fields.progress !== state.progress) invalid("An on-hold update must preserve the current progress.");
          if ((fields.progress! < state.progress || !fields.updateType && fields.progress === state.progress) && !fields.reason) invalid("No progress or a downward correction needs a reason.");
          if (fields.status === "not_started" && fields.progress !== 0) invalid("Not started work must have zero percent progress.");
          next.progress = fields.progress; next.latestNote = fields.note; next.latestReportAt = at; next.status = fields.status;
          await VendorWorkAssignmentModel.updateOne({ _id: assignmentId, version: assignment.version }, { $inc: { version: 1 }, $set: { progress: fields.progress, note: fields.note, lastUpdatedById: actor.id, updatedAt: at,
            ...(["awaiting_vendor_access", "ready", "in_progress", "changes_requested"].includes(assignment.status) ? { status: "in_progress" } : {}) } }, { session, timestamps: false });
          if (fields.updateType === "completed") await submitForVerification();
          else await VendorExecutionReportReviewModel.create([{ _id: `report-review:${eventId}`, reportId: eventId, assignmentId, projectId: assignment.projectId, vendorId: assignment.vendorId, executionRound: state.executionRound, state: "pending", revision: 0, history: [] }], { session });
          break;
        case "submit": {
          await submitForVerification(); break;
        }
        case "verify": case "request_changes": {
          if (fields.submissionId !== state.submissionId) conflict("Review the current completion submission before deciding.");
          if (fields.action === "verify") {
            const submitted = await VendorExecutionReviewModel.findById(fields.submissionId).session(session).lean() as Row | null;
            const available = await currentExecutionImages(assignment, state, session);
            if (!submitted || !submitted.imageIds.length || submitted.imageIds.some((id: string) => !available.includes(id))) throw new ApiError(409, "EXECUTION_EVIDENCE_INVALID", "The submitted completion evidence is no longer valid.");
          }
          const review = await VendorExecutionReviewModel.findOneAndUpdate({ _id: fields.submissionId, assignmentId, executionRound: state.executionRound, decision: null }, { $set: { decision: { outcome: fields.action === "verify" ? "verified" : "changes_requested", actorId: actor.id, decidedAt: at, reason: fields.reason ?? null, idempotencyKey: fields.idempotencyKey } } }, { session, returnDocument: "after", runValidators: true }).lean();
          if (!review) conflict();
          if (fields.action === "verify") { next.status = "site_verified"; next.verificationId = fields.submissionId; }
          else { next.status = "changes_requested"; next.executionRound = state.executionRound + 1; next.roundStartedAt = at; next.submissionId = null; next.verificationId = null; next.evidenceExemption = null; next.latestReportAt = null; next.latestNote = fields.reason; next.reportingStartsOn = state.schedule ? [state.schedule.startDate, nextExecutionDate(localDate)].sort().at(-1) : referenceMode ? nextExecutionDate(localDate) : null; }
          break;
        }
        case "hold":
          if (fields.reviewDate! <= localDate) invalid("A hold needs a future review date.");
          next.hold = { reason: fields.reason, startedAt: at, reviewDate: fields.reviewDate, grantedById: actor.id }; break;
        case "resume": next.hold = null; next.reportingStartsOn = state.schedule ? [state.schedule.startDate, nextExecutionDate(localDate)].sort().at(-1) : referenceMode && state.acknowledgedAt ? nextExecutionDate(localDate) : null; break;
      }
      if (initializing) await VendorExecutionStateModel.create([next], { session });
      else {
        const { _id, assignmentId: ignoredAssignment, projectId: ignoredProject, vendorId: ignoredVendor, workflowVersion: ignoredWorkflow, createdAt: ignoredCreated, ...updates } = next;
        const updated = await VendorExecutionStateModel.updateOne({ _id: assignmentId, version: fields.expectedVersion }, { $set: updates }, { session, runValidators: true }); if (updated.matchedCount !== 1) conflict();
      }
      await VendorExecutionEventModel.create([{ _id: eventId, reportId: fields.reportId ?? null, reportRevision: fields.expectedReportRevision === undefined ? null : fields.expectedReportRevision + 1, assignmentId, projectId: assignment.projectId, vendorId: assignment.vendorId, actorId: actor.id, action: fields.action, occurredAt: at,
        localDate, timezone: policy.timezone, executionRound: next.executionRound, version: next.version, idempotencyKey: fields.idempotencyKey, requestDigest, note: fields.note ?? "", reason: fields.reason ?? null,
        ...(fields.updateType ? { updateType: fields.updateType } : {}),
        dateMode: current.dateMode, ...(referenceAction ? { referenceDates: next.referenceDates } : {}),
        acknowledgementChecklist: ["acknowledge", "propose_schedule"].includes(fields.action) ? next.acknowledgementChecklist : null,
        proposalRevision: next.proposedSchedule?.revision ?? fields.proposalRevision ?? null, constraintsVersion: fields.constraintsVersion ?? null,
        nextAction: fields.nextAction ?? null, progress: next.progress, status: fields.action === "report" ? fields.status : next.status, imageIds, startDate: fields.startDate ?? null, finishDate: fields.finishDate ?? null, reviewDate: fields.reviewDate ?? null, submissionId: fields.updateType === "completed" ? next.submissionId : fields.submissionId ?? next.submissionId }], { session });
      await input.audit.appendInMongoTransaction({ actorId: actor.id, action: ["verify", "request_changes"].includes(fields.action) ? "vendor_execution_decided" : "vendor_execution_updated", entityType: "vendor_work", entityId: assignmentId,
        occurredAt: at.toISOString(), newValues: { projectId: assignment.projectId, action: fields.action, ...(fields.reportId ? { reportId: fields.reportId, reportRevision: fields.expectedReportRevision! + 1 } : {}), ...(fields.updateType ? { updateType: fields.updateType } : {}), executionRound: next.executionRound, version: next.version, status: next.status }, reason: fields.reason ?? null }, session);
      await notifyExecutionReport(assignment, fields.action, fields.action === "report" ? eventId : fields.reportId, fields.updateType === "completed", next.version, at, policy.timezone, session);
      if (!referenceAction) await notifyExecutionSchedule(assignment, fields.action, next.version, at, current.scheduleConstraints?.timezone ?? policy.timezone, session);
      await change({ projectId: assignment.projectId, vendorId: assignment.vendorId, assignmentId, version: next.version, kind: fields.action, occurredAt: at }, session);
      return dto(actor, await VendorWorkAssignmentModel.findById(assignmentId).session(session).lean() as Row, session);
  }

  return {
    listMine(actor, query = {}) { return transaction(async session => { await requireExecutionActor(actor, session); if (actor.role !== "vendor") executionNotFound(); return page(actor, { vendorId: actor.vendorId }, query, session); }); },
    vendorProjects(actor, query = {}) { return transaction(async session => {
      const parsed = vendorProjectsQuerySchema.safeParse(query); if (!parsed.success) invalid("Project filters are invalid.");
      const { q, activity, limit, offset } = parsed.data;
      const work = await vendorProjectWork(actor, session);
      const groups = new Map<string, ExecutionWork[]>();
      for (const item of work) { const group = groups.get(item.projectId) ?? []; group.push(item); groups.set(item.projectId, group); }
      const needle = q?.toLocaleLowerCase("en-IN");
      const items = [...groups.values()].map(vendorProjectSummary).filter(project =>
        (activity !== "active" || project.counts.open > 0) && (!needle || [project.projectName, project.projectNumber ?? ""].some(value => value.toLocaleLowerCase("en-IN").includes(needle))))
        .sort((a, b) => a.projectName.localeCompare(b.projectName, "en-IN") || a.projectId.localeCompare(b.projectId));
      return { items: items.slice(offset, offset + limit), total: items.length, limit, offset };
    }); },
    vendorProject(actor, projectId, query = {}) { return transaction(async session => {
      const parsed = vendorProjectWorkQuerySchema.safeParse(query); if (!parsed.success) invalid("Execution filters are invalid.");
      const { limit, offset, q, status, flag, sort } = parsed.data;
      const work = await vendorProjectWork(actor, session, projectId);
      if (!work.length) executionNotFound();
      const matching = work.filter(item => (!status || item.status === status) && (!flag || item.flags.includes(flag)) && (!q || [item.itemName, item.roomName, item.orderNumber, item.mainBasketName ?? "", item.subBasketName ?? ""].join(" ").toLocaleLowerCase().includes(q.toLocaleLowerCase())));
      return { project: vendorProjectSummary(work), items: sortVendorExecution(matching, sort).slice(offset, offset + limit), total: matching.length, limit, offset };
    }); },
    project(actor, projectId, query = {}) { return transaction(async session => { const project = await requireExecutionProject(actor, projectId, session); return page(actor, { projectId }, query, session, project); }); },
    portfolio(actor, query = {}) { return transaction(async session => {
      if (actor.role === "vendor") executionNotFound(); const ids = await executionProjectIds(actor, session);
      const parsed = executionPortfolioQuerySchema.safeParse(query); if (!parsed.success) invalid("Execution filters are invalid.");
      const { limit, offset, q, projectScope, ...workFilters } = parsed.data;
      const projects = await ProjectModel.find({ ...(ids === null ? {} : { _id: { $in: ids } }), ...(projectScope === "current" ? { status: { $in: ["planning", "active", "on_hold"] } } : {}) }).sort({ name: 1, _id: 1 }).session(session).lean() as Row[];
      const matching = projects.filter(project => !q || String(project.name).toLowerCase().includes(q.toLowerCase()));
      const pageProjects = matching.slice(offset, offset + limit);
      const cache: ExecutionProjectionCache = new Map();
      await cacheExecutionProjectNumbers(pageProjects.map(project => String(project._id)), session, cache);
      const items = [];
      for (const project of pageProjects) { const work = await page(actor, { projectId: project._id }, { ...workFilters, offset: 0, limit: 1 }, session, project, cache); items.push({ id: String(project._id), name: project.name, projectNumber: await cache.get(`project-number:${project._id}`) as string | null, status: project.status, counts: work.counts }); }
      return { items, total: matching.length, limit, offset, deliveryHealth: actor.role === "super_admin" ? await input.readDeliveryHealth?.() ?? null : null };
    }); },
    detail(actor, assignmentId, projectId) { return transaction(async session => {
      const context = executionDetailQuerySchema.safeParse({ projectId }); if (!context.success) invalid("Project context is invalid.");
      const assignment = await assignmentFor(actor, assignmentId, session);
      if (context.data.projectId && assignment.projectId !== context.data.projectId) executionNotFound();
      return dto(actor, assignment, session);
    }); },
    reports(actor, assignmentId, query = {}) { return transaction(async session => {
      const assignment = await assignmentFor(actor, assignmentId, session);
      const parsed = executionReportQuerySchema.safeParse(query); if (!parsed.success) invalid("Report filters are invalid.");
      const { limit, offset, state: filterState, reportId } = parsed.data;
      const work = await dto(actor, assignment, session);
      const match: Row = { assignmentId, projectId: assignment.projectId, vendorId: assignment.vendorId, action: "report", ...(["open", "pending", "queried", "reply_pending"].includes(filterState ?? "") ? { executionRound: work.executionRound } : {}), ...(reportId ? { _id: reportId } : {}) };
      const pipeline: any[] = [{ $match: match }, { $lookup: { from: "vendorExecutionReportReviews", localField: "_id", foreignField: "reportId", as: "reviews" } }, { $set: { review: { $arrayElemAt: ["$reviews", 0] } } }];
      if (filterState) pipeline.push({ $match: filterState === "unreviewed" ? { review: { $exists: false } } : { "review.state": filterState === "open" ? { $in: ["pending", "queried", "reply_pending"] } : filterState } });
      const [result] = await VendorExecutionEventModel.aggregate([...pipeline, { $facet: { items: [{ $sort: { occurredAt: -1, version: -1, _id: -1 } }, { $skip: offset }, { $limit: limit }], total: [{ $count: "value" }] } }]).session(session);
      return { items: (result?.items ?? []).map((row: Row) => reportDto(row, row.review ?? null, actor, row.executionRound === work.executionRound && work.allowedActions.some(action => ["approve_report", "query_report", "reply_report"].includes(action)))), total: result?.total[0]?.value ?? 0, limit, offset };
    }); },
    history(actor, assignmentId, query = {}) { return transaction(async session => {
      await assignmentFor(actor, assignmentId, session); const parsed = executionQuerySchema.safeParse(query); if (!parsed.success) invalid("History pagination is invalid.");
      const { limit, offset } = parsed.data;
      const rows = await VendorExecutionEventModel.find({ assignmentId }).sort({ occurredAt: -1, version: -1, _id: -1 }).skip(offset).limit(limit).session(session).lean() as Row[];
      return { items: rows.map(row => ({ id: String(row._id), assignmentId, action: row.action, actorId: row.actorId, occurredAt: iso(row.occurredAt)!, executionRound: row.executionRound, localDate: row.localDate,
        ...(row.dateMode ? { dateMode: row.dateMode } : {}),
        ...(row.referenceDates ? { referenceDates: { ...row.referenceDates, updatedAt: iso(row.referenceDates.updatedAt)! } } : {}),
        acknowledgementChecklist: row.acknowledgementChecklist ?? null, proposalRevision: row.proposalRevision ?? null, constraintsVersion: row.constraintsVersion ?? null,
        ...(row.updateType ? { updateType: row.updateType } : {}), note: row.note, reason: row.reason ?? null, nextAction: row.nextAction ?? null, startDate: row.startDate ?? null, finishDate: row.finishDate ?? null, reviewDate: row.reviewDate ?? null, progress: row.progress ?? null, status: row.status ?? null })), total: await VendorExecutionEventModel.countDocuments({ assignmentId }).session(session), limit, offset };
    }); },
    command(actor, assignmentId, value, projectId) { return transaction(session => commandInSession(actor, assignmentId, value, projectId, session)); },
    commandInSession
  };
}
