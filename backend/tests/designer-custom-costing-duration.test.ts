import { describe, expect, it } from "vitest";
import { calculateWorkflowTimelines, defaultWorkflowTimelines } from "../src/contracts/workflow-timelines.js";
import { calculateDesignerCostingDuration } from "../src/domain/designer-custom-costing-duration.js";

const config = defaultWorkflowTimelines();
const standard = (amountPaise: number | null) => ({ included: true, amountPaise });
const custom = (amountPaise: number | null) => ({
  ...standard(amountPaise), source: "configuration", itemType: "main_line", customizationType: "custom"
});
const calculate = (...lineItems: NonNullable<Parameters<typeof calculateDesignerCostingDuration>[0]["lineItems"]>) =>
  calculateDesignerCostingDuration({ lineItems }, config);

describe("designer custom costing duration", () => {
  it("uses the 0% base without included Custom scope and ignores excluded items", () => {
    expect(calculate(standard(10_000_000), { ...custom(null), included: false }))
      .toEqual({ status: "calculated", workdays: 15 });
  });

  it("uses the project value divided by Custom value, rounding up to the next configured column", () => {
    expect(calculate(standard(9_500_000), custom(500_000))).toEqual({ status: "calculated", workdays: 21 });
    expect(calculate(standard(9_500_001), custom(500_000))).toEqual({ status: "calculated", workdays: 23 });
    expect(calculate(standard(14_500_000), custom(500_000))).toEqual({ status: "calculated", workdays: 24 });
    expect(calculate(standard(14_500_001), custom(500_000))).toEqual({ status: "unavailable", workdays: null });
  });

  it("caps the assignment policy at 30% without changing the costing policy", () => {
    const lineItems = [standard(14_500_001), custom(500_000)];
    expect(calculateDesignerCostingDuration({ lineItems }, config, { capCustomPercentage: true }))
      .toEqual({ status: "calculated", workdays: 24 });
    expect(calculate(...lineItems)).toEqual({ status: "unavailable", workdays: null });
  });

  it("uses the 5% column when Custom costing is pending and project value is known", () => {
    expect(calculate(standard(10_000_000), custom(null))).toEqual({ status: "tentative", workdays: 17 });
    expect(calculate(custom(null))).toEqual({ status: "unavailable", workdays: null });
    expect(calculate(standard(1_000), custom(0))).toEqual({ status: "unavailable", workdays: null });
    expect(calculate(standard(-1), custom(null))).toEqual({ status: "unavailable", workdays: null });
  });

  it("respects project band boundaries and reads the saved Design workdays matrix", () => {
    expect(calculate(standard(99_999_999)).workdays).toBe(15);
    expect(calculate(standard(100_000_000)).workdays).toBe(20);
    expect(calculate(standard(250_000_000)).workdays).toBe(30);
    expect(calculate(standard(250_000_001)).workdays).toBeNull();
    const bases = config.bases.map(base => ({ ...base, designWorkdays: 40 }));
    expect(calculateDesignerCostingDuration(
      { lineItems: [standard(9_500_000), custom(500_000)] },
      { ...config, bases, matrices: calculateWorkflowTimelines(bases) }
    )).toEqual({ status: "calculated", workdays: 56 });
  });

  it("includes both before-GST PMC portions for draft snapshots and recorded splits", () => {
    const pmc = { ...custom(50_000), pricingMode: "pmc" };
    const draft = { ...pmc, pmcMarginSnapshot: { vendorAmountPaise: 450_000 } };
    const published = { ...pmc, pmcPaymentSplit: {
      version: 2, marginBps: 1000, vendorAmountPaise: 500_000, lisnoAmountPaise: 50_000,
      estimatedValuePaise: 550_000, vendorPayablePaise: 500_000, lisnoPayablePaise: 59_000,
      totalPayablePaise: 559_000, taxBasis: { subtotalPaise: 50_000, gstPaise: 9_000 }
    } };
    expect(calculate(standard(9_500_000), draft)).toEqual({ status: "calculated", workdays: 21 });
    expect(calculate(standard(10_450_000), published)).toEqual({ status: "calculated", workdays: 21 });
  });
});
