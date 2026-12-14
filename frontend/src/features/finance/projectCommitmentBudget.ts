import type {
  FinanceCommitmentAmounts, PortfolioFinanceCommitmentBudget,
  ProjectFinanceBucket, ProjectFinanceCommitmentBudget, ProjectFinancePortfolioSummary
} from "../../api/types";

const reasons = new Set(["unlinked_procurement_expense", "invalid_order_source", "invalid_expense_linkage"]);
const statuses = new Set(["over_budget", "at_risk", "within_budget", "no_budget"]);
const nonnegative = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const signed = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value);
export const vendorExpenseWarning = "Vendor payments need reconciliation. Recorded expenses and remaining balances are unavailable.";
const unavailable = "Approved vendor commitments are unavailable. Recorded expenses remain available.";
const invalid = "Vendor commitments do not reconcile with this budget. Refresh financial details.";
const unresolved = "Vendor commitments need reconciliation before budget usage and the available balance can be shown. Recorded expenses remain available.";

const reasonDetails = {
  invalid_order_source: "The work order or assignment could not be verified.",
  invalid_expense_linkage: "The recorded payment could not be reconciled with the order.",
  unlinked_procurement_expense: "A procurement expense has no matching order."
};

interface BudgetSource { costBudgetPaise: number; recordedCostPaise: number }
interface BudgetRead<T> { budget: T | null; ready: boolean; message: string | null }

function validEnvelope(value: FinanceCommitmentAmounts, source: BudgetSource): boolean {
  if (!nonnegative(source.costBudgetPaise) || !nonnegative(source.recordedCostPaise) ||
    !value || typeof value !== "object" || !Array.isArray(value.reasonCodes) ||
    value.reasonCodes.some(reason => !reasons.has(reason)) || new Set(value.reasonCodes).size !== value.reasonCodes.length) return false;
  return true;
}

function validAmounts(value: FinanceCommitmentAmounts, source: BudgetSource): boolean {
  if (!validEnvelope(value, source)) return false;
  if (value.status === "needs_reconciliation") return value.reasonCodes.length > 0 &&
    (value.approvedVendorNetPaise === null || nonnegative(value.approvedVendorNetPaise)) &&
    value.outstandingVendorCommitmentPaise === null && value.budgetUsedPaise === null && value.availableBudgetPaise === null;
  return value.status === "ready" && value.reasonCodes.length === 0 &&
    nonnegative(value.approvedVendorNetPaise) && nonnegative(value.outstandingVendorCommitmentPaise) &&
    value.outstandingVendorCommitmentPaise <= value.approvedVendorNetPaise && nonnegative(value.budgetUsedPaise) &&
    signed(value.availableBudgetPaise) && nonnegative(source.costBudgetPaise) && nonnegative(source.recordedCostPaise) &&
    BigInt(source.recordedCostPaise) + BigInt(value.outstandingVendorCommitmentPaise) === BigInt(value.budgetUsedPaise) &&
    BigInt(source.costBudgetPaise) - BigInt(value.budgetUsedPaise) === BigInt(value.availableBudgetPaise);
}

/** Validate the additional read model without replacing the recorded-cost integrity checks. */
export function readProjectCommitmentBudget(source: ProjectFinanceBucket): BudgetRead<ProjectFinanceCommitmentBudget> {
  if (source.vendorExpenses?.unresolved) return { budget: null, ready: false, message: vendorExpenseWarning };
  const value = source.commitmentBudget;
  if (value === undefined) return { budget: null, ready: false, message: unavailable };
  if (!validAmounts(value, source)) return { budget: null, ready: false, message: invalid };
  if (value.status === "needs_reconciliation") return value.utilizationBps === null && value.budgetStatus === null && value.overBudget === null
    ? { budget: value, ready: false, message: [unresolved, ...value.reasonCodes.map(code => reasonDetails[code])].join(" ") } : { budget: null, ready: false, message: invalid };
  const usage = value.budgetUsedPaise!;
  const cost = BigInt(source.costBudgetPaise);
  const ratio = cost === 0n ? null : (BigInt(usage) * 10_000n + cost / 2n) / cost;
  const expectedUtilization = ratio === null || ratio > BigInt(Number.MAX_SAFE_INTEGER) ? null : Number(ratio);
  const utilizationValid = value.utilizationBps === expectedUtilization;
  if (!utilizationValid || !statuses.has(value.budgetStatus ?? "") || value.overBudget !== (value.availableBudgetPaise! < 0)) {
    return { budget: null, ready: false, message: invalid };
  }
  return { budget: value, ready: true, message: null };
}

export function readPortfolioCommitmentBudget(source: ProjectFinancePortfolioSummary): BudgetRead<PortfolioFinanceCommitmentBudget> {
  const value = source.commitmentBudget;
  // A partial projection has a smaller baseline than the full portfolio. Never
  // subtract its usage from the full budget or infer it from visible rows.
  if (value?.status === "needs_reconciliation" && value.budgetUsedPaise != null) {
    const { unresolvedProjectCount: excluded, budgetUsedPaise: used, availableBudgetPaise: available,
      outstandingVendorCommitmentPaise: outstanding, approvedVendorNetPaise: approved } = value;
    if (!nonnegative(source.projectCount) || !nonnegative(excluded) || excluded === 0 || excluded >= source.projectCount ||
        value.overBudgetProjectCount !== null || !nonnegative(source.costBudgetPaise) ||
        !nonnegative(used) || !signed(available) || !nonnegative(outstanding) || !nonnegative(approved) ||
        outstanding > approved || outstanding > used || used + available < 0 || used + available > source.costBudgetPaise ||
        used - outstanding > source.recordedCostPaise ||
        !validEnvelope(value, source) || value.reasonCodes.length === 0) {
      return { budget: null, ready: false, message: invalid };
    }
    const coverage = `Verified subtotals for ${source.projectCount - excluded} of ${source.projectCount} projects. ${excluded} ${excluded === 1 ? "project excluded" : "projects excluded"} pending reconciliation.`;
    return { budget: value, ready: false, message: source.vendorExpensesUnresolved ? coverage + " Vendor payments need reconciliation." : coverage };
  }
  if (source.vendorExpensesUnresolved) return { budget: null, ready: false, message: vendorExpenseWarning };
  if (value === undefined) return { budget: null, ready: false, message: unavailable };
  if (!validAmounts(value, source) || !nonnegative(source.projectCount) || !nonnegative(value.unresolvedProjectCount) ||
    value.unresolvedProjectCount > source.projectCount) return { budget: null, ready: false, message: invalid };
  if (value.status === "needs_reconciliation") return value.unresolvedProjectCount > 0 && value.overBudgetProjectCount === null
    ? { budget: value, ready: false, message: unresolved } : { budget: null, ready: false, message: invalid };
  if (value.unresolvedProjectCount !== 0 || !nonnegative(value.overBudgetProjectCount) || value.overBudgetProjectCount > source.projectCount) {
    return { budget: null, ready: false, message: invalid };
  }
  return { budget: value, ready: true, message: null };
}
