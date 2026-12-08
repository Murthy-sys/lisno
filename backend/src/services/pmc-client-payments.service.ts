import { readClientPmcScope } from "./pmc-client-payments/client-scope.js";
import mongoose, { type ClientSession } from "mongoose";
import { createHash } from "node:crypto";
import type { z } from "zod";
import type { PmcPaymentRequest, PmcPaymentOpportunity, PmcPaymentsPage, PmcDirectPaymentOpportunity } from "../contracts/pmc-client-payments.js";
import { createPmcRequestSchema, submitDirectPmcReceiptSchema, submitPmcReceiptSchema, acknowledgePmcReceiptSchema, decidePmcPaymentRequestSchema, pmcListSchema } from "../domain/pmc-client-payments.js";
import { lcDigest, lcParse } from "../domain/procurement-lifecycle.js";
import { PmcPaymentDecisionModel } from "../models/PmcPaymentDecision.js";
import { PmcPaymentRequestModel } from "../models/PmcPaymentRequest.js";
import { PmcPaymentReceiptModel } from "../models/PmcPaymentReceipt.js";
import { ProjectPurchaseOrderModel } from "../models/ProjectPurchaseOrder.js";
import { ProcurementBasketAwardApprovalModel, ProcurementBasketAwardRevisionModel } from "../models/ProcurementBasketTender.js";
import { UserModel } from "../models/User.js";
import { requireExecutionActor } from "./vendor-execution-access.js";
import { ProjectModel } from "../models/Project.js";
import type { PublicUser } from "./auth.service.js";
import type { AuditService } from "./audit.service.js";
import type { FileStorage } from "../storage/storage.js";
import type { ValidatedUpload } from "../middleware/upload.js";
import { assertDesignSignoffForProcurement } from "./design-signoff.service.js";
import { notifyPmcPaymentTransition } from "./pmc-payment-notifications.service.js";
import { requirePmcActor, requirePmcProject, requirePmcRequest, pmcMissing, pmcConflict, type PmcRow } from "./pmc-client-payments/access.js";
import { resolvePmcOrderRouting, pmcLegacyPaymentBlockers, type PmcOrderRouting } from "./pmc-client-payments/source.js";
export { readPmcExecutionPaymentReadiness, readPmcOrderPaymentReadiness } from "./pmc-client-payments/readiness.js";
export interface PmcPaymentDependencies {
    storage: FileStorage;
    audit: AuditService;
    now?: () => Date;
}
const hash = (data: Buffer) => createHash("sha256").update(data).digest("hex");
const iso = (value: unknown) => new Date(value as string).toISOString();
const transaction = <T>(fn: (session: ClientSession) => Promise<T>) => mongoose.connection.transaction(fn, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" }, readPreference: "primary" });
async function paymentSourceBlockers(source: PmcOrderRouting, session: ClientSession) {
    return [...source.blockers, ...await pmcLegacyPaymentBlockers(source, session)];
}
export async function readPmcPaymentRequest(actor: PublicUser, row: PmcRow, session: ClientSession, source?: PmcOrderRouting): Promise<PmcPaymentRequest> {
    const current = source ?? await resolvePmcOrderRouting(row.projectId, row.orderId, session);
    const blockers = await paymentSourceBlockers(current, session);
    if (current.orderRevisionId !== row.orderRevisionId || current.sourceDigest !== row.sourceDigest)
        blockers.push({ code: "PMC_PAYMENT_SOURCE_CHANGED", message: "The issued payment source changed. Review the current order before continuing." });
    const project = await ProjectModel.findById(row.projectId).select({ name: 1, clientId: 1, status: 1 }).session(session).lean();
    if (project?.clientId !== row.clientId)
        blockers.push({ code: "PMC_PAYMENT_CLIENT_CHANGED", message: "The project client changed. This request requires review." });
    if (project?.status === "completed")
        blockers.push({ code: "PMC_PAYMENT_PROJECT_CLOSED", message: "This project is signed off. Payment history is read-only." });
    const decision = await PmcPaymentDecisionModel.findOne({ requestId: row._id, projectId: row.projectId }).session(session).lean() as PmcRow | null;
    const approvalStatus = decision?.decision === "approve" ? "approved" : decision?.decision === "reject" ? "rejected" : "pending";
    if ((row.approvalStatus ?? "pending") !== approvalStatus || decision && (decision.sourceDigest !== row.sourceDigest || decision.actorId !== row.clientId))
        blockers.push({ code: "PMC_PAYMENT_APPROVAL_INCONSISTENT", message: "The recorded Client decision does not match this payment request. Review the request before continuing." });
    const receipts = await PmcPaymentReceiptModel.find({ requestId: row._id, projectId: row.projectId }).sort({ submittedAt: 1, _id: 1 }).session(session).lean() as PmcRow[];
    const paid = receipts.filter(r => r.acknowledgedAt).reduce((s, r) => s + r.amountPaise, 0);
    const pending = receipts.filter(r => !r.acknowledgedAt).reduce((s, r) => s + r.amountPaise, 0);
    const clientCanAct = actor.role === "client" && actor.id === row.clientId && blockers.length === 0;
    return {
        id: String(row._id), version: row.version, sourceDigest: row.sourceDigest,
        projectId: row.projectId, projectName: String(project?.name ?? "Project"),
        vendorId: row.vendorId, vendorName: row.vendorName, orderId: row.orderId, orderNumber: row.orderNumber,
        orderRevisionId: row.orderRevisionId, milestoneId: row.milestoneId, milestoneName: row.milestoneName,
        itemNames: row.itemNames, dueDate: row.dueDate, amountPaise: row.amountPaise,
        pendingPaise: pending, paidPaise: paid, remainingPaise: row.amountPaise - paid,
        availableToSubmitPaise: row.amountPaise - paid - pending,
        status: approvalStatus === "rejected" ? "rejected" : paid === row.amountPaise ? "acknowledged" : pending > 0 ? "awaiting_acknowledgement" : paid > 0 ? "partially_paid" : "requested",
        approvalStatus,
        clientDecision: decision ? { decision: decision.decision, actorId: decision.actorId, decidedAt: iso(decision.decidedAt), reason: decision.reason ?? null } : null,
        canApprove: clientCanAct && approvalStatus === "pending",
        canReject: clientCanAct && approvalStatus === "pending" && receipts.length === 0,
        canSubmit: clientCanAct && approvalStatus === "approved" && paid + pending < row.amountPaise,
        blockers,
        receipts: receipts.map(r => ({
            id: String(r._id), version: r.version, amountPaise: r.amountPaise, paidOn: r.paidOn,
            method: r.method, reference: r.reference, fileName: r.fileName, mimeType: r.mimeType,
            submittedAt: iso(r.submittedAt), acknowledgedAt: r.acknowledgedAt ? iso(r.acknowledgedAt) : null,
            acknowledgedById: r.acknowledgedById ?? null,
            // Receipt evidence submitted before Client decisions were introduced remains acknowledgeable.
            canAcknowledge: actor.role === "vendor" && actor.vendorId === row.vendorId && !r.acknowledgedAt && blockers.length === 0
        }))
    };
}
async function directOpportunitiesForOrder(actor: PublicUser, source: PmcOrderRouting, session: ClientSession): Promise<PmcDirectPaymentOpportunity[]> {
    if (!source.hasPmc) return [];
    const common = await paymentSourceBlockers(source, session);
    const vendorUsers = await UserModel.find({ vendorId: source.vendorId }).limit(2).session(session).lean();
    try {
        if (vendorUsers.length !== 1) throw pmcMissing();
        const vendorUser = vendorUsers[0]!;
        await requireExecutionActor({ id: String(vendorUser._id), role: "vendor", vendorId: source.vendorId } as PublicUser, session);
    } catch (error) {
        if ((error as { status?: number }).status !== 404) throw error;
        common.push({ code: "PMC_VENDOR_ACCESS_REQUIRED", message: "The assigned vendor needs active, unique login access before receiving payment acknowledgement tasks." });
    }
    const proposal = await ProcurementBasketAwardRevisionModel.findOne({ _id: source.proposalRevisionId, projectId: source.projectId, vendorId: source.vendorId }).session(session).lean() as PmcRow | null;
    const approved = proposal?.approvalRoute === "client" && proposal.clientId === actor.id && await ProcurementBasketAwardApprovalModel.exists({
        projectId: source.projectId, awardId: proposal.awardId, proposalRevisionId: proposal._id,
        slot: "client", actorId: actor.id, decision: "approve", proposalDigest: proposal.proposalDigest
    }).session(session);
    if (!approved) common.push({ code: "PMC_CLIENT_AWARD_APPROVAL_REQUIRED", message: "Direct payment requires your approval of this issued vendor award. Existing payment requests remain available below." });
    const project = await ProjectModel.findById(source.projectId).select({ status: 1, clientId: 1 }).session(session).lean();
    if (project?.status === "completed" || project?.clientId !== actor.id) common.push({ code: "PMC_PAYMENT_PROJECT_UNAVAILABLE", message: "This project is not available for new payments." });
    const rows = await PmcPaymentRequestModel.find({ projectId: source.projectId, orderId: source.orderId }).sort({ createdAt: 1, _id: 1 }).session(session).lean() as PmcRow[];
    const result: PmcDirectPaymentOpportunity[] = [];
    for (const milestone of source.milestones.filter(m => m.pmcAmountPaise > 0)) {
        const blockers = [...common];
        const matching = rows.filter(r => r.orderRevisionId === source.orderRevisionId && r.sourceDigest === source.sourceDigest && r.milestoneId === milestone.id);
        const dtos: PmcPaymentRequest[] = [];
        for (const row of matching) dtos.push(await readPmcPaymentRequest(actor, row, session, source));
        const reusable = dtos.find(dto => dto.canSubmit && dto.availableToSubmitPaise > 0);
        const reserved = matching.filter(r => r.approvalStatus !== "rejected").reduce((sum, r) => sum + r.amountPaise, 0);
        if (reserved > milestone.pmcAmountPaise) blockers.push({ code: "PMC_PAYMENT_RESERVATION_INVALID", message: "Existing requests exceed this milestone. Review the payment history." });
        if (!reusable && dtos.some(dto => dto.approvalStatus !== "approved" || dto.blockers.length)) blockers.push({ code: "PMC_PAYMENT_REQUEST_REVIEW_REQUIRED", message: "An existing payment request requires review. Complete its Client decision before recording a new payment." });
        const available = reusable?.availableToSubmitPaise ?? Math.max(0, milestone.pmcAmountPaise - reserved);
        result.push({ orderId: source.orderId, orderRevisionId: source.orderRevisionId, orderNumber: source.orderNumber,
            vendorId: source.vendorId, vendorName: source.vendorName, sourceDigest: source.sourceDigest,
            milestoneId: milestone.id, milestoneName: milestone.name, itemNames: source.lines.filter(l => l.route === "client_to_vendor").map(l => l.itemName),
            amountPaise: milestone.pmcAmountPaise, availableToSubmitPaise: available,
            requestId: reusable?.id ?? null, expectedVersion: reusable?.version ?? null,
            canSubmit: source.available && blockers.length === 0 && available > 0, blockers });
    }
    return result;
}
const requestDto = readPmcPaymentRequest;
export function createPmcClientPaymentsService(deps: PmcPaymentDependencies) {
    const now = deps.now ?? (() => new Date());
    async function audit(actor: PublicUser, action: string, id: string, projectId: string, session: ClientSession) {
        await deps.audit.appendInMongoTransaction({ actorId: actor.id, action: "procurement_lifecycle_action_recorded", entityType: "pmc_payment", entityId: id, occurredAt: now().toISOString(), newValues: { projectId, action } }, session);
    }
    return {
        async list(actor: PublicUser, projectId: string | undefined, query: unknown = {}): Promise<PmcPaymentsPage> {
            const page = lcParse(pmcListSchema, query), scope = projectId ?? page.projectId;
            return transaction(async (session) => {
                if (scope)
                    await requirePmcProject(actor, scope, session);
                else {
                    if (actor.role !== "vendor")
                        throw pmcMissing();
                    await requirePmcActor(actor, session);
                }
                const filter = { ...(scope ? { projectId: scope } : {}), ...(actor.role === "client" ? { clientId: actor.id } : {}), ...(actor.role === "vendor" ? { vendorId: actor.vendorId } : {}) };
                const all = await PmcPaymentRequestModel.find(filter).sort({ createdAt: -1, _id: 1 }).session(session).lean() as PmcRow[];
                const accessible: PmcRow[] = [];
                for (const row of all) {
                    try {
                        await requirePmcRequest(actor, row, session);
                        accessible.push(row);
                    }
                    catch (error) {
                        if ((error as any)?.status !== 404)
                            throw error;
                    }
                }
                const clientScope = actor.role === "client" && scope ? await readClientPmcScope(scope, actor.id, accessible, session) : undefined;
                const filtered = page.orderId ? accessible.filter(row => row.orderId === page.orderId) : accessible;
                const items: PmcPaymentRequest[] = [];
                for (const row of filtered.slice(page.offset, page.offset + page.limit)) items.push(await requestDto(actor, row, session));
                const opportunities: PmcPaymentOpportunity[] = [];
                if (actor.role === "procurement" && scope) {
                    const orders = await ProjectPurchaseOrderModel.find({ projectId: scope, status: "approved", cancelledAt: null, approvedRevisionId: { $type: "string" } }).sort({ _id: 1 }).session(session).lean() as PmcRow[];
                    for (const order of orders) {
                        const source = await resolvePmcOrderRouting(scope, String(order._id), session);
                        if (!source.hasPmc)
                            continue;
                        const issuedRequests = await PmcPaymentRequestModel.find({ projectId: scope, orderId: order._id }).session(session).lean() as PmcRow[];
                        for (const milestone of source.milestones.filter(m => m.pmcAmountPaise > 0)) {
                            const blockers = await paymentSourceBlockers(source, session);
                            if (issuedRequests.some(r => r.orderRevisionId !== source.orderRevisionId || r.sourceDigest !== source.sourceDigest))
                                blockers.push({ code: "PMC_PAYMENT_PREVIOUS_REVISION", message: "A previous order revision has payment requests. Reconcile that history before requesting more." });
                            const reserved = issuedRequests.filter(r => r.orderRevisionId === source.orderRevisionId && r.milestoneId === milestone.id && r.approvalStatus !== "rejected").reduce((s, r) => s + r.amountPaise, 0);
                            opportunities.push({ orderId: source.orderId, orderRevisionId: source.orderRevisionId, orderNumber: source.orderNumber, vendorId: source.vendorId, vendorName: source.vendorName, sourceDigest: source.sourceDigest, milestoneId: milestone.id, milestoneName: milestone.name, itemNames: source.lines.filter(l => l.route === "client_to_vendor").map(l => l.itemName), amountPaise: milestone.pmcAmountPaise, availableToRequestPaise: Math.max(0, milestone.pmcAmountPaise - reserved), canRequest: source.available && blockers.length === 0 && reserved < milestone.pmcAmountPaise, blockers });
                        }
                    }
                }
                const directOpportunities: PmcDirectPaymentOpportunity[] = [];
                if (actor.role === "client" && scope && clientScope) {
                    for (const order of clientScope.orders.filter(order => !page.orderId || order.orderId === page.orderId)) {
                        directOpportunities.push(...await directOpportunitiesForOrder(actor, await resolvePmcOrderRouting(scope, order.orderId, session), session));
                    }
                }
                return { items, total: filtered.length, limit: page.limit, offset: page.offset, opportunities, ...(clientScope ? { clientScope, directOpportunities } : {}) };
            });
        },
        async request(actor: PublicUser, projectId: string, value: unknown): Promise<PmcPaymentRequest> {
            if (actor.role !== "procurement")
                throw pmcMissing();
            const input = lcParse(createPmcRequestSchema, value), digest = lcDigest(input), id = `pmc-request-${lcDigest([projectId, actor.id, input.idempotencyKey])}`;
            return transaction(async (session) => {
                const project = await requirePmcProject(actor, projectId, session, true);
                const replay = await PmcPaymentRequestModel.findById(id).session(session).lean() as PmcRow | null;
                if (replay) {
                    if (replay.requestDigest !== digest)
                        throw pmcConflict("This request key was already used for different details.");
                    return requestDto(actor, replay, session);
                }
                await assertDesignSignoffForProcurement(projectId, session);
                const source = await resolvePmcOrderRouting(projectId, input.orderId, session, { lock: true });
                if (!source.available || source.sourceDigest !== input.sourceDigest || source.orderRevisionId !== input.orderRevisionId)
                    throw pmcConflict("The issued payment source changed. Refresh before requesting payment.");
                const milestone = source.milestones.find(m => m.id === input.milestoneId);
                if (!milestone || milestone.pmcAmountPaise === 0)
                    throw pmcConflict("This milestone has no client-to-vendor amount.");
                const blockers = await paymentSourceBlockers(source, session);
                if (blockers.length)
                    throw pmcConflict(blockers[0]!.message);
                if (!project.clientId)
                    throw pmcConflict("Assign the project client before requesting payment.");
                const prior = await PmcPaymentRequestModel.find({ projectId, orderId: input.orderId }).session(session).lean() as PmcRow[];
                if (prior.some(r => r.orderRevisionId !== source.orderRevisionId || r.sourceDigest !== source.sourceDigest))
                    throw pmcConflict("A previous order revision has payment requests. Reconcile that history first.");
                const reserved = prior.filter(r => r.milestoneId === input.milestoneId && r.approvalStatus !== "rejected").reduce((s, r) => s + r.amountPaise, 0);
                if (input.amountPaise > milestone.pmcAmountPaise - reserved)
                    throw pmcConflict("The request exceeds this milestone's unrequested amount.");
                const row: PmcRow = { _id: id, projectId, clientId: project.clientId, vendorId: source.vendorId, vendorName: source.vendorName, orderId: source.orderId, orderNumber: source.orderNumber, orderRevisionId: source.orderRevisionId, proposalRevisionId: source.proposalRevisionId, sourceDigest: source.sourceDigest, milestoneId: milestone.id, milestoneName: milestone.name, itemNames: source.lines.filter(l => l.route === "client_to_vendor").map(l => l.itemName), milestoneAllocations: milestone.allocations.filter(a => a.route === "client_to_vendor"), amountPaise: input.amountPaise, dueDate: input.dueDate, approvalStatus: "pending", version: 1, createdAt: now(), createdById: actor.id, idempotencyKey: input.idempotencyKey, requestDigest: digest };
                await PmcPaymentRequestModel.create([row], { session });
                await audit(actor, "pmc_payment_requested", id, projectId, session);
                await notifyPmcPaymentTransition(session, { kind: "requested", request: { _id: String(row._id), projectId: row.projectId, clientId: row.clientId, vendorId: row.vendorId, version: row.version }, actor, occurredAt: now().toISOString() });
                return requestDto(actor, row, session, source);
            });
        },
        async decide(actor: PublicUser, projectId: string, requestId: string, value: unknown): Promise<PmcPaymentRequest> {
            if (actor.role !== "client")
                throw pmcMissing();
            const input = lcParse(decidePmcPaymentRequestSchema, value), digest = lcDigest(input);
            return transaction(async (session) => {
                const row = await PmcPaymentRequestModel.findOne({ _id: requestId, projectId }).session(session).lean() as PmcRow | null;
                await requirePmcRequest(actor, row, session, true);
                if (!row)
                    throw pmcMissing();
                const existing = await PmcPaymentDecisionModel.findOne({ requestId }).session(session).lean() as PmcRow | null;
                if (existing) {
                    if (existing.actorId !== actor.id || existing.idempotencyKey !== input.idempotencyKey || existing.requestDigest !== digest)
                        throw pmcConflict("This payment request already has a Client decision. Ask Procurement for a new request if changes are needed.");
                    return requestDto(actor, row, session);
                }
                const source = await resolvePmcOrderRouting(projectId, row.orderId, session, { lock: true });
                const dto = await requestDto(actor, row, session, source);
                const allowed = input.decision === "approve" ? dto.canApprove : dto.canReject;
                if (!allowed || input.expectedVersion !== row.version || input.sourceDigest !== row.sourceDigest)
                    throw pmcConflict(dto.blockers[0]?.message ?? "This payment request changed or cannot accept that decision. Refresh before continuing.");
                const approvalStatus = input.decision === "approve" ? "approved" : "rejected";
                const updated = await PmcPaymentRequestModel.updateOne({ _id: requestId, version: input.expectedVersion }, {
                    $inc: { version: 1 }, $set: { approvalStatus }
                }, { session });
                if (updated.matchedCount !== 1)
                    throw pmcConflict("This payment request changed. Refresh before deciding.");
                await PmcPaymentDecisionModel.create([{
                    _id: `pmc-decision-${lcDigest(requestId)}`, requestId, projectId, sourceDigest: row.sourceDigest,
                    expectedRequestVersion: input.expectedVersion, actorId: actor.id, decision: input.decision,
                    reason: input.reason ?? null, decidedAt: now(), idempotencyKey: input.idempotencyKey, requestDigest: digest
                }], { session });
                await audit(actor, `pmc_payment_${approvalStatus}`, requestId, projectId, session);
                await notifyPmcPaymentTransition(session, {
                    kind: approvalStatus,
                    request: { _id: requestId, projectId, clientId: row.clientId, vendorId: row.vendorId, version: row.version + 1 },
                    actor, occurredAt: now().toISOString()
                });
                return requestDto(actor, { ...row, version: row.version + 1, approvalStatus }, session, source);
            });
        },
        async submit(actor: PublicUser, projectId: string, requestId: string, value: unknown, file: ValidatedUpload): Promise<PmcPaymentRequest> {
            if (actor.role !== "client")
                throw pmcMissing();
            const input = lcParse(submitPmcReceiptSchema, value);
            if (input.paidOn > new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(now()))
                throw pmcConflict("Choose a payment date on or before today.");
            const fileHash = hash(file.data), digest = lcDigest({ ...input, fileHash }), id = `pmc-receipt-${lcDigest([requestId, actor.id, input.idempotencyKey])}`;
            await transaction(async (session) => {
                const row = await PmcPaymentRequestModel.findOne({ _id: requestId, projectId }).session(session).lean();
                await requirePmcRequest(actor, row, session);
            });
            const saved = await deps.storage.save({ data: file.data, extension: file.extension });
            let keep = false;
            try {
                const result = await transaction(async (session) => {
                    const row = await PmcPaymentRequestModel.findOne({ _id: requestId, projectId }).session(session).lean() as PmcRow | null;
                    await requirePmcRequest(actor, row, session, true);
                    if (!row)
                        throw pmcMissing();
                    const replay = await PmcPaymentReceiptModel.findById(id).session(session).lean() as PmcRow | null;
                    if (replay) {
                        if (replay.requestDigest !== digest)
                            throw pmcConflict("This receipt key was already used for different details.");
                        return { dto: await requestDto(actor, row, session), replay: true };
                    }
                    const source = await resolvePmcOrderRouting(projectId, row.orderId, session, { lock: true });
                    const dto = await requestDto(actor, row, session, source);
                    if (!dto.canSubmit || row.version !== input.expectedVersion || input.sourceDigest !== row.sourceDigest)
                        throw pmcConflict(dto.blockers[0]?.message ?? "This payment request changed. Refresh before submitting.");
                    if (input.amountPaise > dto.availableToSubmitPaise)
                        throw pmcConflict("The receipt exceeds the amount available after pending and confirmed payments.");
                    const normalizedReference = input.reference.trim().toUpperCase().replace(/\s+/gu, "");
                    if (await PmcPaymentReceiptModel.exists({ projectId, $or: [{ vendorId: row.vendorId, normalizedReference }, { fileHash }] }).session(session))
                        throw pmcConflict("This transaction or receipt is already submitted.");
                    const receipt: PmcRow = { _id: id, requestId, projectId, orderId: row.orderId, orderRevisionId: row.orderRevisionId, milestoneId: row.milestoneId, clientId: actor.id, vendorId: row.vendorId, sourceDigest: row.sourceDigest, amountPaise: input.amountPaise, paidOn: input.paidOn, method: input.method, reference: input.reference, normalizedReference, fileName: file.originalFilename, mimeType: file.mimeType, fileHash, storageReference: saved.reference, submittedAt: now(), submittedById: actor.id, idempotencyKey: input.idempotencyKey, requestDigest: digest, version: 1, acknowledgedAt: null, acknowledgedById: null };
                    const updated = await PmcPaymentRequestModel.updateOne({ _id: requestId, version: input.expectedVersion }, { $inc: { version: 1 } }, { session });
                    if (updated.matchedCount !== 1)
                        throw pmcConflict("This request changed. Refresh before submitting.");
                    await PmcPaymentReceiptModel.create([receipt], { session });
                    await audit(actor, "pmc_payment_receipt_submitted", id, projectId, session);
                    await notifyPmcPaymentTransition(session, { kind: "submitted", request: { _id: String(row._id), projectId: row.projectId, clientId: row.clientId, vendorId: row.vendorId, version: row.version }, receipt: { _id: String(receipt._id) }, actor, occurredAt: now().toISOString() });
                    return { dto: await requestDto(actor, { ...row, version: row.version + 1 }, session, source), replay: false };
                });
                keep = !result.replay;
                return result.dto;
            }
            catch (error) {
                const linked = await PmcPaymentReceiptModel.exists({ _id: id, storageReference: saved.reference }).catch(() => undefined);
                keep = linked !== null;
                throw error;
            }
            finally {
                if (!keep)
                    await deps.storage.delete(saved.reference).catch(() => undefined);
            }
        },
        async submitDirect(actor: PublicUser, projectId: string, orderId: string, value: unknown, file: ValidatedUpload): Promise<PmcPaymentRequest> {
            if (actor.role !== "client") throw pmcMissing();
            const input = lcParse(submitDirectPmcReceiptSchema, value);
            if (input.paidOn > new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(now()))
                throw pmcConflict("Choose a payment date on or before today.");
            const fileHash = hash(file.data), digest = lcDigest({ ...input, fileHash });
            const id = `pmc-direct-receipt-${lcDigest([projectId, orderId, actor.id, input.idempotencyKey])}`;
            await transaction(async session => {
                await requirePmcProject(actor, projectId, session);
                if (!await ProjectPurchaseOrderModel.exists({ _id: orderId, projectId }).session(session)) throw pmcMissing();
            });
            const saved = await deps.storage.save({ data: file.data, extension: file.extension });
            let keep = false;
            try {
                const result = await transaction(async session => {
                    await requirePmcProject(actor, projectId, session, true);
                    const replay = await PmcPaymentReceiptModel.findById(id).session(session).lean() as PmcRow | null;
                    if (replay) {
                        if (replay.requestDigest !== digest) throw pmcConflict("This receipt key was already used for different details.");
                        const row = await PmcPaymentRequestModel.findOne({ _id: replay.requestId, projectId, orderId }).session(session).lean() as PmcRow | null;
                        await requirePmcRequest(actor, row, session);
                        return { dto: await requestDto(actor, row!, session), replay: true };
                    }
                    const source = await resolvePmcOrderRouting(projectId, orderId, session, { lock: true });
                    if (source.orderRevisionId !== input.orderRevisionId || source.sourceDigest !== input.sourceDigest)
                        throw pmcConflict("The issued payment source changed. Refresh before submitting.");
                    const opportunity = (await directOpportunitiesForOrder(actor, source, session)).find(o => o.milestoneId === input.milestoneId);
                    if (!opportunity?.canSubmit) throw pmcConflict(opportunity?.blockers[0]?.message ?? "This milestone is unavailable for a new payment.");
                    if (opportunity.requestId !== (input.requestId ?? null) || opportunity.expectedVersion !== (input.expectedVersion ?? null))
                        throw pmcConflict("The payment context changed. Refresh before submitting.");
                    if (input.amountPaise > opportunity.availableToSubmitPaise) throw pmcConflict("The receipt exceeds the remaining payable amount for this milestone.");
                    const normalizedReference = input.reference.trim().toUpperCase().replace(/\s+/gu, "");
                    if (await PmcPaymentReceiptModel.exists({ projectId, $or: [{ vendorId: source.vendorId, normalizedReference }, { fileHash }] }).session(session))
                        throw pmcConflict("This transaction or receipt is already submitted.");
                    let row: PmcRow;
                    if (opportunity.requestId) {
                        row = await PmcPaymentRequestModel.findOne({ _id: opportunity.requestId, projectId, orderId }).session(session).lean() as PmcRow;
                        await requirePmcRequest(actor, row, session);
                    } else {
                        await assertDesignSignoffForProcurement(projectId, session);
                        const milestone = source.milestones.find(m => m.id === input.milestoneId)!;
                        const requestId = `pmc-direct-request-${lcDigest([projectId, orderId, actor.id, input.idempotencyKey])}`;
                        const key = lcDigest([orderId, input.idempotencyKey]);
                        row = { _id: requestId, projectId, clientId: actor.id, vendorId: source.vendorId, vendorName: source.vendorName,
                            orderId, orderNumber: source.orderNumber, orderRevisionId: source.orderRevisionId, proposalRevisionId: source.proposalRevisionId,
                            sourceDigest: source.sourceDigest, milestoneId: milestone.id, milestoneName: milestone.name,
                            itemNames: opportunity.itemNames, milestoneAllocations: milestone.allocations.filter(a => a.route === "client_to_vendor"),
                            // Direct entry records an already-made payment; this context date is the paid-on date, not a contractual due date.
                            amountPaise: opportunity.availableToSubmitPaise, dueDate: input.paidOn, approvalStatus: "approved", version: 2,
                            createdAt: now(), createdById: actor.id, idempotencyKey: key, requestDigest: digest };
                        await PmcPaymentRequestModel.create([row], { session });
                        await PmcPaymentDecisionModel.create([{ _id: `pmc-decision-${lcDigest(requestId)}`, requestId, projectId,
                            sourceDigest: source.sourceDigest, expectedRequestVersion: 1, actorId: actor.id, decision: "approve",
                            reason: "Client confirmed payment by submitting a receipt against the client-approved issued vendor award.",
                            decidedAt: now(), idempotencyKey: key, requestDigest: digest }], { session });
                        await audit(actor, "pmc_direct_payment_confirmed", requestId, projectId, session);
                    }
                    const updated = await PmcPaymentRequestModel.updateOne({ _id: row._id, version: row.version }, { $inc: { version: 1 } }, { session });
                    if (updated.matchedCount !== 1) throw pmcConflict("This payment changed. Refresh before submitting.");
                    const receipt: PmcRow = { _id: id, requestId: String(row._id), projectId, orderId, orderRevisionId: row.orderRevisionId,
                        milestoneId: row.milestoneId, clientId: actor.id, vendorId: row.vendorId, sourceDigest: row.sourceDigest,
                        amountPaise: input.amountPaise, paidOn: input.paidOn, method: input.method, reference: input.reference, normalizedReference,
                        fileName: file.originalFilename, mimeType: file.mimeType, fileHash, storageReference: saved.reference,
                        submittedAt: now(), submittedById: actor.id, idempotencyKey: input.idempotencyKey, requestDigest: digest,
                        version: 1, acknowledgedAt: null, acknowledgedById: null };
                    await PmcPaymentReceiptModel.create([receipt], { session });
                    await audit(actor, "pmc_payment_receipt_submitted", id, projectId, session);
                    await notifyPmcPaymentTransition(session, { kind: "submitted", request: { _id: String(row._id), projectId,
                        clientId: actor.id, vendorId: row.vendorId, version: row.version + 1 }, receipt: { _id: id }, actor, occurredAt: now().toISOString() });
                    return { dto: await requestDto(actor, { ...row, version: row.version + 1 }, session, source), replay: false };
                });
                keep = !result.replay;
                return result.dto;
            } catch (error) {
                const linked = await PmcPaymentReceiptModel.exists({ _id: id, storageReference: saved.reference }).catch(() => undefined);
                keep = linked !== null;
                throw error;
            } finally {
                if (!keep) await deps.storage.delete(saved.reference).catch(() => undefined);
            }
        },
        async acknowledge(actor: PublicUser, receiptId: string, value: unknown): Promise<PmcPaymentRequest> {
            if (actor.role !== "vendor")
                throw pmcMissing();
            const input = lcParse(acknowledgePmcReceiptSchema, value), digest = lcDigest(input);
            return transaction(async (session) => {
                const receipt = await PmcPaymentReceiptModel.findById(receiptId).session(session).lean() as PmcRow | null;
                if (!receipt)
                    throw pmcMissing();
                const row = await PmcPaymentRequestModel.findById(receipt.requestId).session(session).lean() as PmcRow | null;
                await requirePmcRequest(actor, row, session, true);
                if (!row)
                    throw pmcMissing();
                if (receipt.acknowledgedAt) {
                    if (receipt.acknowledgedById !== actor.id || receipt.acknowledgementKey !== input.idempotencyKey || receipt.acknowledgementDigest !== digest)
                        throw pmcConflict("This receipt is already acknowledged.");
                    return requestDto(actor, row, session);
                }
                const source = await resolvePmcOrderRouting(row.projectId, row.orderId, session, { lock: true }), dto = await requestDto(actor, row, session, source);
                if (dto.blockers.length || row.version !== input.expectedRequestVersion || receipt.version !== input.expectedVersion)
                    throw pmcConflict(dto.blockers[0]?.message ?? "The payment receipt changed. Refresh before acknowledging.");
                const updated = await PmcPaymentReceiptModel.updateOne({ _id: receiptId, version: input.expectedVersion, acknowledgedAt: null }, { $inc: { version: 1 }, $set: { acknowledgedAt: now(), acknowledgedById: actor.id, acknowledgementKey: input.idempotencyKey, acknowledgementDigest: digest } }, { session });
                if (updated.matchedCount !== 1)
                    throw pmcConflict("The receipt was already changed.");
                const requestUpdated = await PmcPaymentRequestModel.updateOne({ _id: row._id, version: input.expectedRequestVersion }, { $inc: { version: 1 } }, { session });
                if (requestUpdated.matchedCount !== 1)
                    throw pmcConflict("The request changed.");
                await audit(actor, "pmc_payment_acknowledged", receiptId, row.projectId, session);
                await notifyPmcPaymentTransition(session, { kind: "acknowledged", request: { _id: String(row._id), projectId: row.projectId, clientId: row.clientId, vendorId: row.vendorId, version: row.version }, receipt: { _id: String(receipt._id) }, actor, occurredAt: now().toISOString() });
                return requestDto(actor, { ...row, version: row.version + 1 }, session, source);
            });
        },
        async file(actor: PublicUser, projectId: string, receiptId: string) {
            const receipt = await transaction(async (session) => {
                const receipt = await PmcPaymentReceiptModel.findOne({ _id: receiptId, projectId }).select("+storageReference").session(session).lean() as PmcRow | null;
                if (!receipt)
                    throw pmcMissing();
                const row = await PmcPaymentRequestModel.findById(receipt.requestId).session(session).lean();
                await requirePmcRequest(actor, row, session);
                return receipt;
            });
            const data = await deps.storage.read(receipt.storageReference);
            if (hash(data) !== receipt.fileHash)
                throw pmcMissing();
            await transaction(async (session) => {
                const row = await PmcPaymentRequestModel.findById(receipt.requestId).session(session).lean();
                await requirePmcRequest(actor, row, session);
            });
            return { bytes: data, filename: receipt.fileName as string, mimeType: receipt.mimeType as string };
        }
    };
}
export type SubmitPmcReceiptInput = z.infer<typeof submitPmcReceiptSchema>;
