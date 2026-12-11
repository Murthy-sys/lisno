import type { MainLinePayments, MainLinePaymentGroup, ReceiptAllocation } from "../contracts/main-line-payments.js";
import type { AwardedPaymentEligibility } from "../contracts/awarded-payment-eligibility.js";
import { approvedPaymentSources, type AwardedPaymentSource } from "./awarded-payment-eligibility.js";

export type AllocatedPaymentReceipt = {
  amountPaise: number;
  status: "pending" | "verified" | "rejected";
  allocation?: ReceiptAllocation | null;
};

function safeMoney(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("Invalid payment money");
  return value;
}
const sum = (a: number, b: number) => safeMoney(safeMoney(a) + safeMoney(b));

export const allocationKey = (allocation: ReceiptAllocation) => JSON.stringify([
  allocation.estimateId, allocation.estimateVersion, allocation.estimateReviewRoundId, allocation.sourceLineItemKey
]);

export function calculateMainLinePayments(input: {
  source: AwardedPaymentSource | null;
  totalPaise: number | null;
  eligibility: AwardedPaymentEligibility;
  receipts: readonly AllocatedPaymentReceipt[];
}): MainLinePayments {
  const unavailable: MainLinePayments = { state: "unavailable", unallocatedPaidPaise: 0, unallocatedPendingPaise: 0, groups: [] };
  try {
    const { source, totalPaise, eligibility, receipts } = input;
    if (!source || totalPaise === null || eligibility.state === "unavailable" || eligibility.availableToSubmitPaise === null) return unavailable;
    safeMoney(totalPaise);
    safeMoney(eligibility.availableToSubmitPaise);
    const { sourceLines } = approvedPaymentSources(source, totalPaise);
    const records = sourceLines.map(row => ({ row, allocation: { estimateId: source.estimateId, estimateVersion: source.estimateVersion,
      estimateReviewRoundId: source.reviewRoundId, sourceLineItemKey: row.key } }));
    const keys = new Set(records.map(record => allocationKey(record.allocation)));
    const totals = new Map<string, { paid: number; pending: number }>();
    let unallocatedPaidPaise = 0, unallocatedPendingPaise = 0;
    for (const receipt of receipts) {
      safeMoney(receipt.amountPaise);
      if (!["rejected", "verified", "pending"].includes(receipt.status)) throw new Error("Invalid receipt status");
      if (receipt.status === "rejected") continue;
      const key = receipt.allocation ? allocationKey(receipt.allocation) : null;
      if (!key || !keys.has(key)) {
        if (receipt.status === "verified") unallocatedPaidPaise = sum(unallocatedPaidPaise, receipt.amountPaise);
        else unallocatedPendingPaise = sum(unallocatedPendingPaise, receipt.amountPaise);
      } else {
        const value = totals.get(key) ?? { paid: 0, pending: 0 };
        if (receipt.status === "verified") value.paid = sum(value.paid, receipt.amountPaise);
        else value.pending = sum(value.pending, receipt.amountPaise);
        totals.set(key, value);
      }
    }
    const groups = new Map<string, MainLinePaymentGroup>();
    const rawGroupCapacities = new Map<string, number>();
    for (const { row, allocation } of records) {
      const mainLineId = typeof row.line.mainLineId === "string" && row.line.mainLineId.trim() ? row.line.mainLineId : null;
      const key = JSON.stringify(mainLineId ? ["main-line", mainLineId] : ["source", allocationKey(allocation)]);
      const group: MainLinePaymentGroup = groups.get(key) ?? { key, mainLineId,
        mainLineName: row.line.mainLineName ?? row.line.specification ?? row.line.catalogueId ?? "Approved Main Line",
        totalPaise: 0, allocatedPaidPaise: 0, pendingPaise: 0, paidPaise: 0, balancePaise: 0, nextPaymentPaise: 0,
        attribution: unallocatedPaidPaise > 0 ? "unallocated" : "complete", sources: [] };
      const matched = totals.get(allocationKey(allocation)) ?? { paid: 0, pending: 0 };
      const award = eligibility.lines.find(line => line.sourceLineItemKey === row.key);
      const eligiblePaise = safeMoney(award?.eligibleLisnoPaise ?? 0);
      safeMoney(row.amount);
      const rawCapacity = Math.max(0, eligiblePaise - sum(matched.paid, matched.pending));
      group.sources.push({ allocation, roomName: row.line.roomName, totalPaise: row.amount,
        allocatedPaidPaise: matched.paid, pendingPaise: matched.pending, eligiblePaise,
        nextPaymentPaise: Math.min(rawCapacity, eligibility.availableToSubmitPaise), orders: award?.orders ?? [] });
      group.totalPaise = sum(group.totalPaise, row.amount);
      group.allocatedPaidPaise = sum(group.allocatedPaidPaise, matched.paid);
      group.pendingPaise = sum(group.pendingPaise, matched.pending);
      rawGroupCapacities.set(key, sum(rawGroupCapacities.get(key) ?? 0, rawCapacity));
      groups.set(key, group);
    }
    for (const group of groups.values()) {
      group.paidPaise = unallocatedPaidPaise > 0 ? null : group.allocatedPaidPaise;
      group.balancePaise = unallocatedPaidPaise > 0 ? null : Math.max(0, group.totalPaise - group.allocatedPaidPaise);
      group.nextPaymentPaise = Math.min(rawGroupCapacities.get(group.key) ?? 0, eligibility.availableToSubmitPaise);
    }
    return { state: "available", unallocatedPaidPaise, unallocatedPendingPaise, groups: [...groups.values()] };
  } catch { return unavailable; }
}
