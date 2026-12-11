import { expect, it } from "vitest";
import { completePaymentSum, paymentPercentages, paymentSummaryCoverage } from "./vendorAwardPaymentPresentation";

it("calculates complementary percentages from complete integer-paise totals", () => {
  expect(paymentPercentages({ incompleteOrderCount: 0, approvedTotalPaise: 18880000, paidPaise: 3776000, balancePaise: 15104000 })).toEqual({ paid: 20, balance: 80 });
  expect(paymentPercentages({ incompleteOrderCount: 0, approvedTotalPaise: 3, paidPaise: 2, balancePaise: 1 })).toEqual({ paid: 67, balance: 33 });
  expect(paymentPercentages({ incompleteOrderCount: 0, approvedTotalPaise: Number.MAX_SAFE_INTEGER, paidPaise: Number.MAX_SAFE_INTEGER - 1, balancePaise: 1 })).toEqual({ paid: 100, balance: 0 });
});
it.each([
  [null, 10, null], [100, null, null], [0, 0, 0], [100, -1, 101], [100, 101, -1], [100, 25, 80], [100, 25.5, 74.5], [Number.MAX_SAFE_INTEGER + 1, 0, Number.MAX_SAFE_INTEGER + 1]
])("omits misleading progress for invalid or incomplete totals %s/%s/%s", (approvedTotalPaise, paidPaise, balancePaise) => {
  expect(paymentPercentages({ incompleteOrderCount: 0, approvedTotalPaise, paidPaise, balancePaise })).toBeNull();
});
it("omits progress when workspace coverage is incomplete despite numeric totals", () => {
  expect(paymentPercentages({ incompleteOrderCount: 1, approvedTotalPaise: 100, paidPaise: 25, balancePaise: 75 })).toBeNull();
});
it("does not present partial or unsafe sums as complete project amounts", () => {
  expect(completePaymentSum([18880000, 2360000])).toBe(21240000);
  expect(completePaymentSum([18880000, null])).toBeNull();
  expect(completePaymentSum([18880000, undefined])).toBeNull();
  expect(completePaymentSum([Number.MAX_SAFE_INTEGER, 1])).toBeNull();
  expect(completePaymentSum([0.5, 0.5])).toBeNull();
  expect(completePaymentSum([])).toBeNull();
});

it("suppresses rings when paid coverage is unknown independently of overall metadata", () => {
  expect(paymentPercentages({ incompleteOrderCount: 0, paidUnknownOrderCount: 1, approvedTotalPaise: 100, paidPaise: 25, balancePaise: 75 })).toBeNull();
});

const mixedCoverage = { incompleteOrderCount: 2, approvedTotalPaise: 21265200, paidPaise: null, balancePaise: null,
  knownPaidPaise: 3776000, paidKnownOrderCount: 2, paidUnknownOrderCount: 2, balanceAfterKnownPaymentsPaise: 17489200 };
it("uses only backend-provided confirmed and reconciling provisional values", () => {
  expect(paymentSummaryCoverage(mixedCoverage, 4)).toEqual({ knownPaidPaise: 3776000, unknownOrderCount: 2, balanceAfterKnownPaymentsPaise: 17489200 });
  expect(paymentSummaryCoverage({ ...mixedCoverage, approvedTotalPaise: null }, 4)?.balanceAfterKnownPaymentsPaise).toBeNull();
  expect(paymentSummaryCoverage({ ...mixedCoverage, balanceAfterKnownPaymentsPaise: 123 }, 4)?.balanceAfterKnownPaymentsPaise).toBeNull();
  expect(paymentSummaryCoverage({ ...mixedCoverage, knownPaidPaise: 0, balanceAfterKnownPaymentsPaise: 21265200 }, 4)?.knownPaidPaise).toBe(0);
  expect(paymentSummaryCoverage({ ...mixedCoverage, approvedTotalPaise: 100, knownPaidPaise: 120, balanceAfterKnownPaymentsPaise: -20 }, 4)?.balanceAfterKnownPaymentsPaise).toBe(-20);
});
it.each([
  { knownPaidPaise: null }, { knownPaidPaise: -1 }, { knownPaidPaise: 0.5 }, { paidKnownOrderCount: 0 },
  { paidKnownOrderCount: undefined }, { paidUnknownOrderCount: undefined }, { paidUnknownOrderCount: 0 },
  { paidUnknownOrderCount: 3 }, { paidKnownOrderCount: 1.5 }, { paidPaise: 3776000 }
])("fails closed for incomplete or incompatible coverage metadata %j", patch => {
  expect(paymentSummaryCoverage({ ...mixedCoverage, ...patch }, 4)).toBeNull();
});
