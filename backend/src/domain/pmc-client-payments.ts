import { z } from "zod";
import { MAX_FINANCE_AMOUNT_PAISE } from "./project-finance.js";
import { lcDate, lcId, lcPage, lcVersion } from "./procurement-lifecycle.js";
export type PmcPaymentRoute = "client_to_vendor" | "lisno_finance";
export interface PmcRoutingLine {
    orderLineId: string;
    sourceLineItemKey: string;
    route: PmcPaymentRoute;
    itemName: string;
    netPaise: number;
    gstPaise: number;
    totalPaise: number;
}
export interface PmcMilestoneAllocation {
    orderLineId: string;
    sourceLineItemKey: string;
    route: PmcPaymentRoute;
    amountPaise: number;
}
export interface PmcRoutingMilestone {
    id: string;
    name: string;
    amountPaise: number;
    basisPoints: number;
    allocations: PmcMilestoneAllocation[];
    pmcAmountPaise: number;
    financeAmountPaise: number;
}
export interface PmcRoutingSnapshot {
    version: 1;
    lines: PmcRoutingLine[];
    milestones: PmcRoutingMilestone[];
}
const amount = z.number().int().min(0).max(MAX_FINANCE_AMOUNT_PAISE);
const route = z.enum(["client_to_vendor", "lisno_finance"]);
export const pmcRoutingSnapshotSchema = z.object({ version: z.literal(1), lines: z.array(z.object({ orderLineId: lcId, sourceLineItemKey: lcId, route, itemName: lcId, netPaise: amount, gstPaise: amount, totalPaise: amount }).strict()).min(1).max(100), milestones: z.array(z.object({ id: lcId, name: lcId, amountPaise: amount, basisPoints: z.number().int().min(0).max(10000), allocations: z.array(z.object({ orderLineId: lcId, sourceLineItemKey: lcId, route, amountPaise: amount }).strict()).max(100), pmcAmountPaise: amount, financeAmountPaise: amount }).strict()).min(1).max(100) }).strict();
/** Sequential largest remainders preserve every issued milestone and every line balance. */
export function allocateIssuedMilestones(lines: PmcRoutingLine[], milestones: Array<{
    id: string;
    name: string;
    amountPaise: number;
    basisPoints: number;
}>): PmcRoutingSnapshot {
    const sorted = [...lines].sort((a, b) => a.orderLineId.localeCompare(b.orderLineId));
    if (!sorted.length || new Set(sorted.map(l => l.orderLineId)).size !== sorted.length || new Set(milestones.map(m => m.id)).size !== milestones.length)
        throw new RangeError("Duplicate or missing issued payment scope.");
    const safe = (n: number) => Number.isSafeInteger(n) && n >= 0 && n <= MAX_FINANCE_AMOUNT_PAISE;
    if (sorted.some(l => !safe(l.totalPaise) || !safe(l.netPaise) || !safe(l.gstPaise) || l.netPaise + l.gstPaise !== l.totalPaise) || milestones.some(m => !safe(m.amountPaise)))
        throw new RangeError("Invalid issued payment amounts.");
    const remaining = sorted.map(l => BigInt(l.totalPaise));
    if (remaining.reduce((a, b) => a + b, 0n) !== milestones.reduce((a, b) => a + BigInt(b.amountPaise), 0n))
        throw new RangeError("Issued lines and milestones do not reconcile.");
    const allocated = milestones.map(m => {
        const total = remaining.reduce((a, b) => a + b, 0n), requested = BigInt(m.amountPaise);
        if (requested > total)
            throw new RangeError("Milestone exceeds remaining issued scope.");
        const parts = remaining.map((balance, index) => ({ index, amount: total ? requested * balance / total : 0n, remainder: total ? requested * balance % total : 0n }));
        let spare = requested - parts.reduce((sum, p) => sum + p.amount, 0n);
        for (const part of [...parts].sort((a, b) => a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1))
            if (spare > 0n && part.amount < remaining[part.index]!) {
                part.amount++;
                spare--;
            }
        const allocations = parts.map(p => {
            remaining[p.index]! -= (p.amount);
            const line = sorted[p.index]!;
            return { orderLineId: line.orderLineId, sourceLineItemKey: line.sourceLineItemKey, route: line.route, amountPaise: Number(p.amount) };
        });
        return { id: m.id, name: m.name, amountPaise: m.amountPaise, basisPoints: m.basisPoints, allocations, pmcAmountPaise: allocations.filter(a => a.route === "client_to_vendor").reduce((s, a) => s + a.amountPaise, 0), financeAmountPaise: allocations.filter(a => a.route === "lisno_finance").reduce((s, a) => s + a.amountPaise, 0) };
    });
    return pmcRoutingSnapshotSchema.parse({ version: 1, lines: sorted, milestones: allocated });
}
export const pmcIdempotencyKey = z.string().regex(/^[A-Za-z0-9_-]{8,128}$/u);
export const createPmcRequestSchema = z.object({ orderId: lcId, orderRevisionId: lcId, milestoneId: lcId, sourceDigest: z.string().regex(/^[a-f0-9]{64}$/u), amountPaise: amount.positive(), dueDate: lcDate, idempotencyKey: pmcIdempotencyKey }).strict();
export const pmcListSchema = lcPage.extend({ projectId: lcId.optional(), orderId: lcId.optional() }).strict();
export const submitPmcReceiptSchema = z.object({ expectedVersion: z.coerce.number().pipe(lcVersion), sourceDigest: z.string().regex(/^[a-f0-9]{64}$/u), amountPaise: z.coerce.number().pipe(amount.positive()), paidOn: lcDate, method: z.enum(["online", "upi"]), reference: z.string().trim().min(1).max(160), idempotencyKey: pmcIdempotencyKey }).strict();
export const acknowledgePmcReceiptSchema = z.object({ expectedVersion: lcVersion, expectedRequestVersion: lcVersion, idempotencyKey: pmcIdempotencyKey }).strict();

export const decidePmcPaymentRequestSchema = z.object({
    expectedVersion: lcVersion,
    sourceDigest: z.string().regex(/^[a-f0-9]{64}$/u),
    decision: z.enum(["approve", "reject"]),
    reason: z.string().trim().min(1).max(2000).optional(),
    idempotencyKey: pmcIdempotencyKey
}).strict();

export const submitDirectPmcReceiptSchema = submitPmcReceiptSchema.omit({ expectedVersion: true }).extend({
    orderRevisionId: lcId, milestoneId: lcId, requestId: lcId.optional(),
    expectedVersion: z.coerce.number().pipe(lcVersion).optional()
}).strict().refine(value => (value.requestId === undefined) === (value.expectedVersion === undefined), {
    message: "Request identity and version must be supplied together."
});
