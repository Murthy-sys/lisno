import { isFurnitureVisitFeeLine } from "../contracts/furniture-visit-fee.js";
import type { AwardedPaymentEligibility } from "../contracts/awarded-payment-eligibility.js";
import { approvedEstimateLineItemKey } from "./estimate-line-item.js";
import { allocateEstimatePayables } from "./estimate-gst-presentation.js";
import { readEstimatePmcPaymentSplit } from "./estimate-pmc-payment-split.js";
import { MAX_FINANCE_AMOUNT_PAISE } from "./project-finance.js";
import { signoffPaymentBreakdown } from "./signoff-payment-breakdown.js";

type Row = Record<string, any>;
export interface AwardedPaymentSource {
  estimateId: string;
  estimateVersion: number;
  reviewRoundId: string;
  snapshot: Row;
}
export interface AwardedPaymentOrder {
  id: string;
  orderNumber: string;
  revisionId: string;
  lines: Row[];
}
const unavailableReason = "Awarded payment scope could not be reconciled with the approved estimate. Refresh or contact your project team.";
export function unavailableAwardedPayments(reason = unavailableReason): AwardedPaymentEligibility {
  return { state: "unavailable", reason, awardedEligiblePaise: null, availableToSubmitPaise: null, roundOffPaise: null, lines: [] };
}
const money = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= MAX_FINANCE_AMOUNT_PAISE;
const text = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const unit = (v: string) => v.trim().toLocaleLowerCase("en-US");
function milli(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) throw new Error("quantity");
  const scaled = value * 1000, rounded = Math.round(scaled);
  if (!Number.isSafeInteger(rounded) || Math.abs(scaled - rounded) > 0.000001) throw new Error("quantity precision");
  return rounded;
}

/** Shared immutable customer-price extraction for awarded eligibility and line payment summaries. */
export function approvedPaymentSources(source: AwardedPaymentSource, totalPaise: number) {
    const snapshot = source.snapshot;
    const breakdown = signoffPaymentBreakdown(snapshot, totalPaise, source.reviewRoundId);
    if (!breakdown.available || !Array.isArray(snapshot.lineItems)) throw new Error("approved payment source");
    const included = snapshot.lineItems.map((line: Row, index: number) => ({ line, index })).filter(({ line }: { line: Row }) => line.included === true);
    const net = included.map(({ line }: { line: Row }) => line.amountPaise ?? (typeof line.amount === "number" ? Math.round(line.amount * 100) : null));
    if (net.some((n: unknown) => !money(n))) throw new Error("approved payment source");
    const subtotalPaise = snapshot.subtotalPaise ?? Math.round(snapshot.subtotal * 100);
    const gstPaise = snapshot.gstPaise ?? Math.round(snapshot.gst * 100);
    if (!money(subtotalPaise) || !money(gstPaise) || net.reduce((sum: number, n: number) => sum + n, 0) !== subtotalPaise) throw new Error("approved payment source");
    const gross = allocateEstimatePayables(net, { subtotalPaise, gstPaise });
    const roundOff = breakdown.roundOffPaise ?? 0;
    let excludedPaise = 0;
    const sourceLines = included.flatMap(({ line, index }: { line: Row; index: number }, i: number) => {
      if (isFurnitureVisitFeeLine(line)) { excludedPaise += gross[i]!; return []; }
      const split = line.pricingMode === "pmc" ? readEstimatePmcPaymentSplit(line.pmcPaymentSplit) : null;
      if (line.pricingMode === "pmc" && !split) throw new Error("PMC split");
      const amount = split?.lisnoPayablePaise ?? gross[i]!;
      // Included zero-value placeholders have no customer collection or award capacity.
      if (line.quantity === 0 && amount === 0) return [];
      const key = approvedEstimateLineItemKey({ id: line.id, estimateId: source.estimateId, estimateVersion: source.estimateVersion, index });
      const section = line.source === "configuration" ? line.mainBasketId : typeof line.catalogueId === "string" ? line.catalogueId.toUpperCase().slice(0, 2) : null;
      const uom = line.uomCode ?? line.unit;
      if (!text(section) || !text(uom) || !text(line.roomName)) throw new Error("source identity");
      return [{ key, section, line, uom, quantity: milli(line.quantity), amount }];
    });
    if (new Set(sourceLines.map((line: { key: string }) => line.key)).size !== sourceLines.length) throw new Error("approved payment source");
    const full = sourceLines.reduce((sum: bigint, line: { amount: number }) => sum + BigInt(line.amount), 0n) + BigInt(roundOff) + BigInt(excludedPaise);
    if (full !== BigInt(totalPaise)) throw new Error("approved payment source");
    return { sourceLines, roundOff, excludedPaise };
}

/** Uses customer-approved money only. Multiple commitments without disjoint source evidence are not summed. */
export function calculateAwardedPaymentEligibility(input: {
  source: AwardedPaymentSource | null; orders: AwardedPaymentOrder[];
  totalPaise: number | null; paidPaise: number; pendingPaise: number;
}): AwardedPaymentEligibility {
  try {
    const { source, orders, totalPaise, paidPaise, pendingPaise } = input;
    if (!source || !money(totalPaise) || !money(paidPaise) || !money(pendingPaise)) return unavailableAwardedPayments();
    const { sourceLines, roundOff, excludedPaise } = approvedPaymentSources(source, totalPaise);
    const keys = new Set(sourceLines.map((line: { key: string }) => line.key));
    const coverage = new Map<string, Array<{ order: AwardedPaymentOrder; line: Row }>>();
    const occurrences = new Map<string, string>();
    for (const order of orders) for (const line of order.lines) {
      const occurrence = JSON.stringify([order.id, order.revisionId, line.id]);
      const serialized = JSON.stringify(line);
      if (occurrences.has(occurrence)) {
        if (occurrences.get(occurrence) !== serialized) return unavailableAwardedPayments();
        continue;
      }
      occurrences.set(occurrence, serialized);
      if (!text(line.id) || line.estimateId !== source.estimateId || line.estimateReviewRoundId !== source.reviewRoundId ||
        line.estimateVersion !== source.estimateVersion || !keys.has(line.sourceLineItemKey)) return unavailableAwardedPayments();
      const entries = coverage.get(line.sourceLineItemKey) ?? [];
      entries.push({ order, line }); coverage.set(line.sourceLineItemKey, entries);
    }
    const rows: AwardedPaymentEligibility["lines"] = [];
    let eligible = 0n, allCovered = excludedPaise === 0;
    for (const sourceLine of sourceLines) {
      const matches = coverage.get(sourceLine.key) ?? [];
      if (!matches.length) { if (sourceLine.amount > 0) allCovered = false; continue; }
      // Different order/line IDs do not establish disjoint customer quantities.
      if (matches.length !== 1) return unavailableAwardedPayments();
      const { line, order } = matches[0]!;
      if (line.sourceSectionId !== sourceLine.section || !text(line.uomCode) || unit(line.uomCode) !== unit(sourceLine.uom) ||
        !Number.isSafeInteger(line.quantityMilliUnits) || line.quantityMilliUnits <= 0 ||
        (sourceLine.line.uomId && line.uomId !== sourceLine.line.uomId)) return unavailableAwardedPayments();
      const quantity = Math.min(sourceLine.quantity, line.quantityMilliUnits);
      const amount = Number(BigInt(sourceLine.amount) * BigInt(quantity) / BigInt(sourceLine.quantity));
      eligible += BigInt(amount);
      if (quantity < sourceLine.quantity && sourceLine.amount > 0) allCovered = false;
      rows.push({ sourceLineItemKey: sourceLine.key, mainLineId: sourceLine.line.mainLineId ?? null,
        mainLineName: sourceLine.line.mainLineName ?? sourceLine.line.specification ?? sourceLine.line.catalogueId ?? "Approved Main Line",
        roomName: sourceLine.line.roomName, uomCode: sourceLine.uom,
        approvedQuantityMilliUnits: sourceLine.quantity, awardedQuantityMilliUnits: quantity,
        approvedLisnoPaise: sourceLine.amount, eligibleLisnoPaise: amount,
        orders: [{ id: order.id, orderNumber: order.orderNumber }] });
    }
    const adjustment = allCovered ? roundOff : 0;
    eligible += BigInt(adjustment);
    const awardedEligiblePaise = Number(eligible < 0n ? 0n : eligible > BigInt(totalPaise) ? BigInt(totalPaise) : eligible);
    const reserved = BigInt(paidPaise) + BigInt(pendingPaise);
    const available = BigInt(awardedEligiblePaise) - reserved;
    return { state: rows.length ? "eligible" : "awaiting_award",
      reason: rows.length ? (excludedPaise > 0 ? "Additional charges without awarded Main Line scope are excluded from the amount available to submit." : null) : "Payments become available after a work order is awarded.",
      awardedEligiblePaise, availableToSubmitPaise: Number(available > 0n ? available : 0n), roundOffPaise: adjustment, lines: rows };
  } catch { return unavailableAwardedPayments(); }
}
