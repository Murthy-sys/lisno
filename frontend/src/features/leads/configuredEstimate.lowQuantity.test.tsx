import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ConfiguredLineRow } from "./ConfiguredEstimateBuilder";
import { configuredLineAmountPaise, configuredLowQuantityImpact, updateConfiguredLinePricing, type ConfiguredLineDraft } from "./configuredEstimate";
import { componentDraftFixture } from "./estimateComponentPricing.testFixtures";
import { toEstimateAggregatePricing } from "../../../../shared/estimation/estimateAggregatePricing";

function fixture(): ConfiguredLineDraft {
  const base = componentDraftFixture();
  return { ...base, componentPricing: undefined, pricingBasis: undefined, selectedInHouseComponentIds: undefined, inHouseComponents: undefined,
    pricingMode: "sub_vendor", rateInput: "133.33", quantity: 10, applicableTiers: ["signature", "premium", "functional"],
    tierPricing: Object.fromEntries((["signature", "premium", "functional"] as const).map((tier, index) => [tier, {
      modeBaseRatesPaise: { pmc: 10000, sub_vendor: 13333, in_house: 13333 },
      pmcPricing: { baseRatePaise: 10000, lowQuantityLimit: "10", impactBps: [1500, 2000, 500][index]!, pmcMarginBps: 2000 },
      profitPricing: { sub_vendor: [{ baseRatePaise: 10000, profitBps: 2500, lowQuantity: { limit: "10", impactBps: [1500, 2000, 500][index]! } }],
        in_house: [{ baseRatePaise: 10000, profitBps: 2500, lowQuantity: { limit: "10", impactBps: [1500, 2000, 500][index]! } }] }
    }])) };
}
const money = (value: number) => `₹${(value / 100).toFixed(2)}`;
function Row({ initial = fixture(), editable = true }: { initial?: ConfiguredLineDraft; editable?: boolean }) {
  const [line, setLine] = useState(initial);
  return <ConfiguredLineRow line={line} editable={editable} tierEditable onUpdateLine={(_, update) => setLine(current => updateConfiguredLinePricing(current, update))}
    moneyPaise={money} getPmcToggleTarget={current => ({ classification: "special", pricingMode: current.pricingMode === "pmc" ? "sub_vendor" : "pmc", rateSource: "configuration" })} />;
}

describe("estimation low quantity impact", () => {
  it.each([
    { base: 20000, profit: 1500, limit: "12", rate: "277.64", impact: "₹20.00", total: "₹305.41", net: 25882 },
    { base: 7500, profit: 3500, limit: "150", rate: "136.15", impact: "₹7.50", total: "₹149.77", net: 12692 }
  ])("applies gross margin to impact-adjusted base $base", ({ base, profit, limit, rate, impact, total, net }) => {
    const line = fixture();
    line.quantity = 1;
    line.tierPricing!.signature!.profitPricing!.sub_vendor = [{ baseRatePaise: base, profitBps: profit, lowQuantity: { limit, impactBps: 1000 } }];
    expect(configuredLineAmountPaise(line)).toBe(net);
    render(<Row initial={line} />);
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue(rate);
    expect(screen.getByText(`Low quantity impact included: ${impact} before GST.`)).toBeVisible();
    expect(screen.getByLabelText(/Amount for/)).toHaveTextContent(total);
  });

  it.each(["signature", "premium", "functional"] as const)("keeps %s non-PMC delivery modes on their own base-only impact policy", tier => {
    const line = fixture();
    const expected = { signature: 153333, premium: 160000, functional: 140000 }[tier];
    for (const pricingMode of ["sub_vendor", "in_house"] as const) {
      const selected = { ...line, modeTier: tier, pricingMode };
      expect(configuredLineAmountPaise(selected)).toBe(expected);
      expect(configuredLineAmountPaise({ ...selected, quantity: 11 })).toBe(146667);
    }
  });

  it("uses measured quantity inclusively and keeps the standard rate stable across the limit", () => {
    render(<Row />);
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("157.33");
    expect(screen.getByText("Standard rate")).toBeVisible();
    expect(screen.getByText("Low quantity impact included: ₹150.00 before GST.")).toBeVisible();
    expect(screen.getByLabelText(/Amount for/)).toHaveTextContent("₹1809.33");
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "11" } });
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("157.33");
    expect(screen.queryByText(/Low quantity impact included:/)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Amount for/)).toHaveTextContent("₹1730.67");
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "9" } });
    expect(screen.getByText("Low quantity impact included: ₹135.00 before GST.")).toBeVisible();
    expect(screen.getByLabelText(/Amount for/)).toHaveTextContent("₹1628.40");
  });

  it("selects the exact tier policy and updates PMC fee impact without adding vendor tax", () => {
    render(<Row />);
    fireEvent.click(screen.getByRole("radio", { name: /Premium tier/ }));
    expect(screen.getByText("Low quantity impact included: ₹200.00 before GST.")).toBeVisible();
    fireEvent.click(screen.getByRole("radio", { name: /Functional tier/ }));
    expect(screen.getByText("Low quantity impact included: ₹50.00 before GST.")).toBeVisible();
    fireEvent.click(screen.getByRole("switch", { name: /PMC pricing mode/ }));
    expect(screen.getByText("Low quantity impact included in Lisno fee: ₹10.00 before GST.")).toBeVisible();
    expect(screen.getByLabelText(/Amount for/)).toHaveTextContent("₹247.80");
    expect(screen.getByText(/Tentative vendor payable/)).toHaveTextContent("₹1,050.00");
  });

  it("uses exact fractional thresholds and treats zero configured impact as no charge", () => {
    const line = fixture();
    const policy = line.tierPricing!.signature!.profitPricing!.sub_vendor![0]!;
    policy.lowQuantity = { limit: "2.50", impactBps: 1500 };
    expect(configuredLineAmountPaise({ ...line, quantity: 2.5 })).toBe(38333);
    expect(configuredLineAmountPaise({ ...line, quantity: 2.51 })).toBe(33467);
    policy.lowQuantity.impactBps = 0;
    expect(configuredLineAmountPaise({ ...line, quantity: 2.5 })).toBe(33333);
    expect(configuredLowQuantityImpact({ ...line, quantity: 2.5 })?.amountPaise).toBe(0);
  });

  it("matches Configuration adjusted-unit rounding for a fractional quantity", () => {
    const line = fixture();
    line.tierPricing!.signature!.profitPricing!.sub_vendor = [{ baseRatePaise: 101, profitBps: 2500,
      lowQuantity: { limit: "2.50", impactBps: 1500 } }];
    // Adjusted unit 116 paise × 1.25 = 145; 145 / 0.75 rounds to 193.
    const fractional = { ...line, quantity: 1.25 };
    expect(configuredLineAmountPaise(fractional)).toBe(193);
    expect(configuredLowQuantityImpact(fractional)?.amountPaise).toBe(19);
    render(<Row initial={fractional} />);
    expect(screen.getByText("Low quantity impact included: ₹0.19 before GST.")).toBeVisible();
    expect(screen.getByLabelText(/Amount for/)).toHaveTextContent("₹2.28");
  });

  it("keeps unequal in-house scopes on independent gross margins and impact limits", () => {
    const line = fixture();
    line.tierPricing!.signature!.profitPricing!.in_house = [
      { baseRatePaise: 10000, profitBps: 2000, lowQuantity: { limit: "2", impactBps: 1000 } },
      { baseRatePaise: 20000, profitBps: 2500, lowQuantity: { limit: "1", impactBps: 3000 } }
    ];
    const inHouse = { ...line, pricingMode: "in_house" as const, quantity: 1 };
    expect(configuredLineAmountPaise(inHouse)).toBe(48417);
    expect(configuredLowQuantityImpact(inHouse)?.amountPaise).toBe(7000);
    expect(configuredLineAmountPaise({ ...inHouse, quantity: 2 })).toBe(80833);
    expect(configuredLowQuantityImpact({ ...inHouse, quantity: 2 })?.amountPaise).toBe(2000);
  });

  it.each(["missing", "scope_missing", "limit_invalid"])("fails closed for %s policy instead of showing a plain rate total", kind => {
    const line = fixture();
    if (kind === "missing") delete line.tierPricing!.signature!.profitPricing;
    else if (kind === "scope_missing") delete line.tierPricing!.signature!.profitPricing!.sub_vendor![0]!.lowQuantity;
    else line.tierPricing!.signature!.profitPricing!.sub_vendor![0]!.lowQuantity!.limit = "2.001";
    expect(configuredLineAmountPaise(line)).toBeNull();
    render(<Row initial={line} />);
    expect(screen.getByText(/Low quantity pricing needs review/)).toBeVisible();
    expect(screen.getByLabelText(/Amount for/)).toHaveTextContent("Pending");
    expect(screen.queryByText("Too large")).not.toBeInTheDocument();
  });

  it("preserves recorded historical totals without inferring an impact from current policy", () => {
    const line = { ...fixture(), savedStandardAmountPaise: 100001 };
    expect(configuredLineAmountPaise(line)).toBe(100001);
    expect(configuredLowQuantityImpact(line)).toBeNull();
    render(<Row initial={line} editable={false} />);
    expect(screen.queryByText(/Low quantity impact included/)).not.toBeInTheDocument();
  });

  it("uses only recorded impact on component and aggregate evidence", () => {
    const line = componentDraftFixture();
    expect(configuredLowQuantityImpact(line)).toBeNull();
    line.componentPricing!.lowQuantityImpactPaise = 3333;
    expect(configuredLowQuantityImpact(line)?.amountPaise).toBe(3333);
    const aggregate = { ...line, aggregatePricing: toEstimateAggregatePricing(line.componentPricing!), componentPricing: undefined,
      selectedInHouseComponentIds: undefined, inHouseComponents: undefined, inHouseUsage: "estimator" as const, inHousePricingState: "ready" as const };
    expect(configuredLowQuantityImpact(aggregate)?.amountPaise).toBe(3333);
    expect(configuredLowQuantityImpact(updateConfiguredLinePricing(aggregate, { quantity: 3 }))).toBeNull();
  });
});
