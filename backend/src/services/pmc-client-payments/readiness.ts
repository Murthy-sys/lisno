import mongoose, { type ClientSession } from "mongoose";
import type { PmcExecutionPaymentReadiness, PmcPaymentBlocker } from "../../contracts/pmc-client-payments.js";
import { PmcPaymentReceiptModel } from "../../models/PmcPaymentReceipt.js";
import { resolvePmcOrderRouting, pmcLegacyPaymentBlockers } from "./source.js";
export interface PmcOrderPaymentReadiness {
    applicable: boolean;
    ready: boolean;
    requiredPaise: number;
    paidPaise: number;
    remainingPaise: number;
    blockers: PmcPaymentBlocker[];
}
export async function readPmcExecutionPaymentReadiness(projectId: string, orderId: string, session?: ClientSession, sourceLineItemKey?: string): Promise<PmcExecutionPaymentReadiness> {
    if (!session)
        return mongoose.connection.transaction(s => readPmcExecutionPaymentReadiness(projectId, orderId, s, sourceLineItemKey));
    const source = await resolvePmcOrderRouting(projectId, orderId, session);
    const line = sourceLineItemKey ? source.lines.find(l => l.sourceLineItemKey === sourceLineItemKey) : null;
    if (line?.route === "lisno_finance" || source.available && !source.hasPmc)
        return { applicable: false, ready: true, requiredAdvancePaise: 0, acknowledgedAdvancePaise: 0, advanceAcknowledgedAt: null, blockers: [] };
    const blockers = [...source.blockers, ...await pmcLegacyPaymentBlockers(source, session)];
    if (sourceLineItemKey && !line)
        blockers.push({ code: "PMC_PAYMENT_SOURCE_UNAVAILABLE", message: "The assigned work does not match the issued payment source." });
    const advance = source.milestones.find(m => m.id === "advance");
    if (!advance)
        blockers.push({ code: "PMC_ADVANCE_SETUP_REQUIRED", message: "The issued advance payment schedule is unavailable." });
    const receipts = await PmcPaymentReceiptModel.find({ projectId, orderId, orderRevisionId: source.orderRevisionId, milestoneId: "advance", sourceDigest: source.sourceDigest, acknowledgedAt: { $ne: null } }).select({ amountPaise: 1, acknowledgedAt: 1 }).sort({ acknowledgedAt: 1, _id: 1 }).session(session).lean();
    const paid = receipts.reduce((s, r) => s + r.amountPaise, 0), required = advance?.pmcAmountPaise ?? 0;
    let cumulative = 0;
    let advanceAcknowledgedAt: string | null = null;
    for (const receipt of receipts) {
        cumulative += receipt.amountPaise;
        if (required > 0 && cumulative >= required && receipt.acknowledgedAt) {
            advanceAcknowledgedAt = new Date(receipt.acknowledgedAt).toISOString();
            break;
        }
    }
    if (paid < required)
        blockers.push({ code: "PMC_ADVANCE_ACKNOWLEDGEMENT_REQUIRED", message: "The vendor must acknowledge the required client advance before execution starts." });
    return { applicable: true, ready: blockers.length === 0, requiredAdvancePaise: required, acknowledgedAdvancePaise: paid, advanceAcknowledgedAt, blockers };
}
export async function readPmcOrderPaymentReadiness(projectId: string, orderId: string, session?: ClientSession): Promise<PmcOrderPaymentReadiness> {
    if (!session)
        return mongoose.connection.transaction(s => readPmcOrderPaymentReadiness(projectId, orderId, s));
    const source = await resolvePmcOrderRouting(projectId, orderId, session);
    if (source.available && !source.hasPmc)
        return { applicable: false, ready: true, requiredPaise: 0, paidPaise: 0, remainingPaise: 0, blockers: [] };
    const blockers = [...source.blockers, ...await pmcLegacyPaymentBlockers(source, session)];
    const receipts = await PmcPaymentReceiptModel.find({ projectId, orderId, orderRevisionId: source.orderRevisionId, sourceDigest: source.sourceDigest, acknowledgedAt: { $ne: null } }).select({ amountPaise: 1 }).session(session).lean();
    const paid = receipts.reduce((s, r) => s + r.amountPaise, 0), remaining = Math.max(0, source.pmcTotalPaise - paid);
    if (remaining > 0)
        blockers.push({ code: "PMC_VENDOR_PAYMENT_PENDING", message: "Client-to-vendor payments are awaiting completion and vendor acknowledgement." });
    return { applicable: true, ready: blockers.length === 0, requiredPaise: source.pmcTotalPaise, paidPaise: paid, remainingPaise: remaining, blockers };
}
