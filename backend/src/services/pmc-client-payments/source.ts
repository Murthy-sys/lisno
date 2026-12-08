import mongoose, { type ClientSession } from "mongoose";
import { isDeepStrictEqual } from "node:util";
import { approvedEstimateLineItemKey } from "../../domain/estimate-line-item.js";
import { readEstimatePmcPaymentSplit } from "../../domain/estimate-pmc-payment-split.js";
import { allocateIssuedMilestones, pmcRoutingSnapshotSchema, type PmcRoutingSnapshot, type PmcRoutingLine } from "../../domain/pmc-client-payments.js";
import { MAX_FINANCE_AMOUNT_PAISE } from "../../domain/project-finance.js";
import { lcDigest } from "../../domain/procurement-lifecycle.js";
import type { PmcPaymentBlocker } from "../../contracts/pmc-client-payments.js";
import { ProjectPurchaseOrderModel } from "../../models/ProjectPurchaseOrder.js";
import { ProjectPurchaseOrderRevisionModel } from "../../models/ProjectPurchaseOrderRevision.js";
import { EstimateClientReviewRoundModel } from "../../models/EstimateClientReviewRound.js";
import { ProcurementBasketAwardModel, ProcurementBasketAwardRevisionModel } from "../../models/ProcurementBasketTender.js";
import { ProcurementPaymentAccountModel } from "../../models/ProcurementPaymentAccount.js";
import { ProcurementPaymentTransactionModel } from "../../models/ProcurementPaymentTransaction.js";
import { ProcurementPaymentAuthorizationModel } from "../../models/ProcurementPaymentAuthorization.js";
import { PmcPaymentRequestModel } from "../../models/PmcPaymentRequest.js";
import { PmcPaymentReceiptModel } from "../../models/PmcPaymentReceipt.js";
import { ApiError } from "../../middleware/errors.js";
type Row = Record<string, any>;
export interface PmcOrderRouting extends PmcRoutingSnapshot {
    projectId: string;
    orderId: string;
    orderRevisionId: string;
    proposalRevisionId: string;
    vendorId: string;
    vendorName: string;
    orderNumber: string;
    sourceDigest: string;
    available: boolean;
    classificationAvailable: boolean;
    hasPmc: boolean;
    mixed: boolean;
    pmcNetPaise: number;
    financeNetPaise: number;
    pmcTotalPaise: number;
    financeTotalPaise: number;
    blockers: PmcPaymentBlocker[];
}
export async function classifyIssuedLines(projectId: string, lines: Row[], session?: ClientSession): Promise<PmcRoutingLine[]> {
    if (!session)
        return mongoose.connection.transaction(s => classifyIssuedLines(projectId, lines, s));
    if (!lines.length || lines.some(line => typeof line.id !== "string" || !line.id || typeof line.sourceLineItemKey !== "string" || !line.sourceLineItemKey) || new Set(lines.map(line => line.id)).size !== lines.length) throw new Error("Issued payment line identity is invalid.");
    const cache = new Map<string, Row>();
    const result: PmcRoutingLine[] = [];
    for (const line of lines) {
        const identity = JSON.stringify([line.estimateId, line.estimateVersion, line.estimateReviewRoundId]);
        let round = cache.get(identity);
        if (!round) {
            round = await EstimateClientReviewRoundModel.findOne({ _id: line.estimateReviewRoundId, projectId, estimateId: line.estimateId, estimateVersion: line.estimateVersion, status: "approved" }).session(session).lean() as Row | null ?? undefined;
            if (round)
                cache.set(identity, round);
        }
        const entries: Row[] = round?.estimateSnapshot?.lineItems ?? [];
        const matches = entries.filter((entry, index) => approvedEstimateLineItemKey({ id: entry.id, estimateId: line.estimateId, estimateVersion: line.estimateVersion, index }) === line.sourceLineItemKey);
        const original = matches.length === 1 ? matches[0] : null;
        if (!original?.included)
            throw new Error("The issued line's approved estimate source is unavailable.");
        if (original.pricingMode != null && !["pmc", "sub_vendor", "in_house"].includes(original.pricingMode))
            throw new Error("The approved payment mode is invalid.");
        const pmc = original.pricingMode === "pmc";
        if (pmc && (original.pmcVendorPayable !== true || !readEstimatePmcPaymentSplit(original.pmcPaymentSplit)))
            throw new Error("The approved PMC payment split is incomplete.");
        result.push({ orderLineId: String(line.id), sourceLineItemKey: String(line.sourceLineItemKey), route: pmc ? "client_to_vendor" : "lisno_finance", itemName: String(line.itemName), netPaise: line.netPaise, gstPaise: line.gstPaise, totalPaise: line.totalPaise });
    }
    if (result.some(line => !Number.isSafeInteger(line.netPaise) || !Number.isSafeInteger(line.gstPaise) || !Number.isSafeInteger(line.totalPaise) || line.netPaise < 0 || line.gstPaise < 0 || line.totalPaise > MAX_FINANCE_AMOUNT_PAISE || line.netPaise + line.gstPaise !== line.totalPaise))
        throw new Error("Issued payment amounts are invalid.");
    return result;
}
export async function buildIssuedPmcRouting(projectId: string, lines: Row[], milestones: Row[], session: ClientSession): Promise<PmcRoutingSnapshot | undefined> {
    const classified = await classifyIssuedLines(projectId, lines, session);
    // Persist only PMC routing, leaving existing non-PMC order snapshots unchanged.
    return classified.some(l => l.route === "client_to_vendor") ? allocateIssuedMilestones(classified, milestones as any) : undefined;
}
export async function resolvePmcOrderRouting(projectId: string, orderId: string, session: ClientSession | undefined = undefined, options: {
    lock?: boolean;
} = {}): Promise<PmcOrderRouting> {
    if (!session)
        return mongoose.connection.transaction(s => resolvePmcOrderRouting(projectId, orderId, s, options));
    const order = await ProjectPurchaseOrderModel.findOne({ _id: orderId, projectId }).session(session).lean() as Row | null;
    const base: PmcOrderRouting = { version: 1, projectId, orderId, orderRevisionId: String(order?.approvedRevisionId ?? ""), proposalRevisionId: "", vendorId: String(order?.vendorId ?? ""), vendorName: String(order?.vendorName ?? ""), orderNumber: String(order?.orderNumber ?? ""), sourceDigest: "", available: false, classificationAvailable: false, hasPmc: false, mixed: false, pmcNetPaise: 0, financeNetPaise: 0, pmcTotalPaise: 0, financeTotalPaise: 0, lines: [], milestones: [], blockers: [] };
    try {
        if (!order || order.status !== "approved" || order.cancelledAt || !order.approvedRevisionId)
            throw new Error("Current issued payment scope is unavailable.");
        if (options.lock) {
            const fenced = await ProjectPurchaseOrderModel.updateOne({ _id: orderId, projectId, version: order.version, approvedRevisionId: order.approvedRevisionId }, { $inc: { accessAuthorityEpoch: 1 } }, { session, timestamps: false });
            if (fenced.matchedCount !== 1)
                throw new ApiError(409, "PMC_SOURCE_CHANGED", "The issued order changed. Refresh before continuing.");
        }
        const revision = await ProjectPurchaseOrderRevisionModel.findOne({ _id: order.approvedRevisionId, projectId, orderId, vendorId: order.vendorId, revision: order.approvedRevision }).session(session).lean() as Row | null;
        if (!revision || !Array.isArray(revision.lines) || revision.totalPaise !== order.approvedTotalPaise)
            throw new Error("Issued payment revision is inconsistent.");
        base.lines = await classifyIssuedLines(projectId, revision.lines, session);
        base.classificationAvailable = true;
        base.hasPmc = base.lines.some(l => l.route === "client_to_vendor");
        base.mixed = base.hasPmc && base.lines.some(l => l.route === "lisno_finance");
        base.pmcNetPaise = base.lines.filter(l => l.route === "client_to_vendor").reduce((s, l) => s + l.netPaise, 0);
        base.financeNetPaise = base.lines.filter(l => l.route === "lisno_finance").reduce((s, l) => s + l.netPaise, 0);
        base.pmcTotalPaise = base.lines.filter(l => l.route === "client_to_vendor").reduce((s, l) => s + l.totalPaise, 0);
        base.financeTotalPaise = base.lines.filter(l => l.route === "lisno_finance").reduce((s, l) => s + l.totalPaise, 0);
        const award = await ProcurementBasketAwardModel.findOne({ _id: order.tenderAwardId, projectId, status: "issued", issuedPurchaseOrderId: orderId }).session(session).lean() as Row | null;
        const proposal = award ? await ProcurementBasketAwardRevisionModel.findOne({ _id: award.currentProposalRevisionId, awardId: award._id, projectId, vendorId: order.vendorId }).session(session).lean() as Row | null : null;
        if (!proposal || revision.tenderAwardId !== order.tenderAwardId)
            throw new Error("The issued milestone schedule is unavailable.");
        base.proposalRevisionId = String(proposal._id);
        const expected = allocateIssuedMilestones(base.lines, proposal.milestones);
        if (base.mixed && !revision.pmcPaymentRouting)
            throw new Error("This mixed order needs an approved payment allocation before new payments.");
        if (revision.pmcPaymentRouting) {
            const saved = pmcRoutingSnapshotSchema.safeParse(revision.pmcPaymentRouting);
            if (!saved.success || !isDeepStrictEqual(saved.data, expected))
                throw new Error("The recorded payment allocation does not match issued scope.");
        }
        base.milestones = expected.milestones;
        base.available = true;
    }
    catch (error) {
        if (error instanceof ApiError)
            throw error;
        base.blockers.push({ code: "PMC_PAYMENT_SOURCE_UNAVAILABLE", message: error instanceof Error ? error.message : "Payment source is unavailable." });
    }
    base.sourceDigest = lcDigest({ projectId, orderId, orderRevisionId: base.orderRevisionId, proposalRevisionId: base.proposalRevisionId, vendorId: base.vendorId, lines: base.lines, milestones: base.milestones, blockers: base.blockers });
    return base;
}
export async function pmcLegacyPaymentBlockers(source: PmcOrderRouting, session: ClientSession): Promise<PmcPaymentBlocker[]> {
    if (!source.hasPmc)
        return [];
    const filter = { projectId: source.projectId, orderId: source.orderId };
    const previousSource = { ...filter, $or: [{orderRevisionId: {$ne: source.orderRevisionId}}, {sourceDigest: {$ne: source.sourceDigest}}] };
    const priorRequest = await PmcPaymentRequestModel.exists(previousSource).session(session);
    const priorReceipt = await PmcPaymentReceiptModel.exists(previousSource).session(session);
    if (priorRequest || priorReceipt) return [{code: "PMC_PAYMENT_PREVIOUS_SOURCE", message: "Previous issued payment requests or receipts require reconciliation before paying the changed order."}];
    const account = await ProcurementPaymentAccountModel.findOne(filter).session(session).lean() as Row | null;
    const payment = await ProcurementPaymentTransactionModel.exists(filter).session(session);
    const authorization = await ProcurementPaymentAuthorizationModel.exists(filter).session(session);
    // A mixed order's newer allocated Finance records are distinguishable by the issuance routing evidence.
    const legacy = (account?.openingBalances ?? []).some((r: Row) => r.amountPaise > 0) || (!source.mixed && Boolean(payment || authorization));
    return legacy ? [{ code: "PMC_HISTORICAL_PAYMENT_REVIEW", message: "Historical Finance payments or authorizations must be reconciled before requesting direct client payment." }] : [];
}
