import { pmcPricingFixture, profitPricingFixture } from "./configuredEstimate.test-fixture";
import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ConfiguredEstimateBuilder } from "./ConfiguredEstimateBuilder";
import { buildConfiguredLines, configuredLineAmountPaise, createConfiguredLine, updateConfiguredLinePricing, type ConfiguredLineDraft } from "./configuredEstimate";
import type { EstimationCatalogue } from "./estimationCatalogueApi";
import { toEstimateAggregatePricing } from "../../../../shared/estimation/estimateAggregatePricing";
import { componentPricingFixture } from "./estimateComponentPricing.testFixtures";

const room = { id: "living", typeId: "living", label: "Living room", sqft: 100 };
const baskets = new Set(["finishes"]);
const catalogue: EstimationCatalogue = { ineligibleLineCount: 0, items: [{
  id: "finishes", name: "Finishes", displayOrder: 1, subBaskets: [{
    id: "walls", basketId: "finishes", name: "Walls", displayOrder: 1, mainLines: [{
      id: "paint", mainLineId: "paint", basketId: "finishes", subBasketId: "walls", name: "Wall painting",
      displayOrder: 1, revisionId: "paint-current", applicableTiers: ["signature", "premium"],
      pmcPricing: pmcPricingFixture(18_000), modeBaseRatesPaise: { pmc: 18_000, sub_vendor: 25_000, in_house: 27_500 },
      tierPricing: {
        signature: { profitPricing: profitPricingFixture(25_000, 27_500), pmcPricing: pmcPricingFixture(18_000), modeBaseRatesPaise: { pmc: 18_000, sub_vendor: 25_000, in_house: 27_500 } },
        premium: { profitPricing: profitPricingFixture(30_000, 35_000), pmcPricing: pmcPricingFixture(24_000), modeBaseRatesPaise: { pmc: 24_000, sub_vendor: 30_000, in_house: 35_000 } }
      },
      uom: { id: "sqft", code: "SQFT", name: "sq ft", decimalScale: 2 }
    }, {
      id: "primer", mainLineId: "primer", basketId: "finishes", subBasketId: "walls", name: "Wall primer",
      displayOrder: 2, revisionId: "primer-current", applicableTiers: ["signature", "premium"],
      tierPricing: { signature: { profitPricing: profitPricingFixture(15_000), modeBaseRatesPaise: { pmc: null, sub_vendor: 15_000, in_house: null } }, premium: { profitPricing: profitPricingFixture(20_000), modeBaseRatesPaise: { pmc: null, sub_vendor: 20_000, in_house: null } } }, modeBaseRatesPaise: { pmc: null, sub_vendor: 15_000, in_house: null },
      uom: { id: "sqft", code: "SQFT", name: "sq ft", decimalScale: 2 }
    }]
  }]
}] };

function SellingPriceBuilder({ paintClassification = "standard" }: { paintClassification?: "standard" | "special" }) {
  const [lines, setLines] = useState<ConfiguredLineDraft[]>(() => ["paint", "primer"].map((mainLineId, index) => ({
    ...createConfiguredLine(catalogue, room, { mainLineId, basketId: "finishes", subBasketId: "walls" })!,
    included: true, quantity: index + 2, classification: mainLineId === "paint" ? paintClassification : "standard" as const
  })));
  return <ConfiguredEstimateBuilder rooms={[room]} activeRoomId={room.id} onSelectRoom={vi.fn()} catalogue={catalogue}
    selectedMainBasketIds={baskets} lines={lines} editable roomIcons={{}}
    moneyPaise={amount => `₹${amount / 100}`}
    roomTotal={() => lines.reduce((total, line) => total + (configuredLineAmountPaise(line) ?? 0), 0)}
    onUpdateLine={(key, change) => setLines(current => current.map(line => line.key === key ? updateConfiguredLinePricing(line, change) : line))}
    onRefreshAvailableItems={() => setLines(current => buildConfiguredLines(catalogue, [room], baskets, current))}
    refreshingAvailableItems={false} />;
}

function paintRow() {
  return within(screen.getByText("Wall painting").closest(".configured-estimate-line") as HTMLElement);
}

describe("configured estimate selling prices", () => {
  it.each([
    { netRate: 3, quantity: 3, rate: "0.04", amount: "₹0.11" },
    { netRate: 100, quantity: 2.5, rate: "1.18", amount: "₹2.95" }
  ])("keeps net pricing intact when displaying GST at $quantity units", ({ netRate, quantity, rate, amount }) => {
    const current = structuredClone(catalogue);
    const source = current.items[0]!.subBaskets[0]!.mainLines[0]!;
    source.modeBaseRatesPaise!.sub_vendor = netRate;
    source.tierPricing!.signature!.modeBaseRatesPaise.sub_vendor = netRate;
    source.tierPricing!.signature!.profitPricing = profitPricingFixture(netRate);
    const line = { ...createConfiguredLine(current, room, { mainLineId: "paint", basketId: "finishes", subBasketId: "walls" })!, included: true, quantity };
    const onUpdateLine = vi.fn();
    render(<ConfiguredEstimateBuilder rooms={[room]} activeRoomId={room.id} onSelectRoom={vi.fn()} catalogue={current}
      selectedMainBasketIds={baskets} lines={[line]} editable roomIcons={{}} moneyPaise={value => `₹${value / 100}`}
      roomTotal={() => netRate * quantity} onUpdateLine={onUpdateLine} onRefreshAvailableItems={vi.fn()} refreshingAvailableItems={false} />);
    expect(screen.getByRole("textbox", { name: /Selling rate.*including 18% GST/ })).toHaveValue(rate);
    expect(screen.getByLabelText(/Amount for.*including 18% GST/)).toHaveTextContent(amount);
    expect(configuredLineAmountPaise(line)).toBe(netRate * quantity);
    expect(line.rateInput).toBe(String(netRate / 100));
    expect(onUpdateLine).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "4" } });
    expect(onUpdateLine).toHaveBeenCalledWith(line.key, { quantity: 4 });
  });

  it("shows a combined margin-inclusive rate and exact aggregate amount without a component selector", () => {
    const current = structuredClone(catalogue);
    const source = current.items[0]!.subBaskets[0]!.mainLines[0]!;
    source.itemVersion = 2; source.revisionVersion = 3;
    source.tierPricing!.signature = { pmcPricing: pmcPricingFixture(18000), modeBaseRatesPaise: { pmc: 18000, sub_vendor: 25000, in_house: null }, inHouseUsage: "estimator", inHousePricingState: "ready" };
    const evidence = { ...componentPricingFixture("paint", 3, 78334), revisionId: "paint-current", uom: source.uom };
    const line: ConfiguredLineDraft = { ...createConfiguredLine(current, room, { mainLineId: "paint", basketId: "finishes", subBasketId: "walls" })!,
      included: true, classification: "special", pricingMode: "in_house", quantity: 3, pricingBasis: "in_house_components_v1",
      inHouseUsage: "estimator", inHousePricingState: "ready", aggregatePricing: toEstimateAggregatePricing(evidence) };
    render(<ConfiguredEstimateBuilder rooms={[room]} activeRoomId={room.id} onSelectRoom={vi.fn()} catalogue={current}
      selectedMainBasketIds={baskets} lines={[line]} editable roomIcons={{}} moneyPaise={amount => `₹${amount / 100}`}
      roomTotal={() => 78334} onUpdateLine={vi.fn()} onRefreshAvailableItems={vi.fn()} refreshingAvailableItems={false} />);
    expect(screen.getByRole("textbox", { name: /Price including margin/ })).toHaveValue("308.11");
    expect(screen.getByLabelText(/Amount for Finishes, Walls, Wall painting/)).toHaveTextContent("₹924.34");
    expect(screen.queryByText("Calculated from configured components.")).not.toBeInTheDocument();
    expect(screen.queryByText("Ceiling")).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: /In-house components/ })).not.toBeInTheDocument();
  });
  it("keeps compact row controls in reading order and exposes unavailable-tier guidance", async () => {
    const user = userEvent.setup();
    render(<SellingPriceBuilder paintClassification="special" />);
    const paint = paintRow();
    expect(paint.getByRole("group", { name: /Item type/ })).toBeVisible();
    expect(paint.getByRole("radio", { name: /Signature tier for/ })).toBeChecked();
    expect(paint.getByRole("radio", { name: /Functional tier/ })).toBeDisabled();
    const inclusion = paint.getByRole("checkbox", { name: "Include Wall painting in Living room" });
    inclusion.focus();
    const controls = [
      paint.getByRole("radio", { name: /Signature tier for/ }),
      paint.getByRole("switch", { name: /PMC pricing mode/ }),
      paint.getByRole("radio", { name: /^Standard item type/ }),
      paint.getByRole("button", { name: /Decrease quantity/ }),
      paint.getByRole("spinbutton", { name: /Quantity/ }),
      paint.getByRole("button", { name: /Increase quantity/ }),
      paint.getByRole("button", { name: "More options for Wall painting" })
    ];
    for (const control of controls) {
      await user.tab();
      expect(control).toHaveFocus();
    }
    await user.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "Remove from estimate" })).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(controls.at(-1)).toHaveFocus();
    expect(paint.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("295");
    expect(paint.getByRole("status", { name: /Amount for/ })).toHaveTextContent("₹590");
  });

  it("shows the final price and quantity total without margin calculations", () => {
    const { container } = render(<SellingPriceBuilder />);
    const paint = paintRow();
    expect(paint.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("295");
    expect(paint.getByRole("status", { name: /Amount for/ })).toHaveTextContent("₹590");
    expect(paint.queryByText(/Configured price|Base price/)).not.toBeInTheDocument();
    const primer = within(screen.getByText("Wall primer").closest(".configured-estimate-line") as HTMLElement);
    expect(primer.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("177");
    expect(primer.getByRole("status", { name: /Amount for/ })).toHaveTextContent("₹531");
    expect(screen.getByRole("button", { name: /Collapse Finishes, subtotal ₹950/ })).toBeVisible();
    expect(container).not.toHaveTextContent(/margin|profit|25%|base price|configured price|200 \+/i);
  });

  it.each([
    { quantity: 100, vendorAmountPaise: 825_000, feePaise: 165_000, expected: "₹8,250.00", total: "₹1,947" },
    { vendorAmountPaise: 8250, feePaise: 1650, expected: "₹82.50", total: "₹19.47" },
    { vendorAmountPaise: 0, feePaise: 0, expected: "₹0.00", total: "₹0" },
    { vendorAmountPaise: undefined, feePaise: 1650, expected: "Unavailable", total: "₹19.47" }
  ])("displays the saved Custom PMC vendor amount as $expected", ({ quantity = 1, vendorAmountPaise, feePaise, expected, total }) => {
    const line: ConfiguredLineDraft = {
      ...createConfiguredLine(catalogue, room, { mainLineId: "paint", basketId: "finishes", subBasketId: "walls" })!,
      included: true, quantity, pricingMode: "pmc", itemType: "main_line", customizationType: "custom",
      customCostHistorical: true, savedCustomAmountPaise: feePaise,
      pmcMarginSnapshot: { pmcMarginBps: 2000, pmcMarginAmountPaise: feePaise, vendorAmountPaise }
    };
    render(<ConfiguredEstimateBuilder rooms={[room]} activeRoomId={room.id} onSelectRoom={vi.fn()} catalogue={catalogue}
      selectedMainBasketIds={baskets} lines={[line]} editable roomIcons={{}} moneyPaise={amount => `₹${(amount / 100).toLocaleString("en-IN")}`}
      roomTotal={() => feePaise} onUpdateLine={vi.fn()} onRefreshAvailableItems={vi.fn()} refreshingAvailableItems={false} />);
    const row = paintRow();
    expect(row.getByText("Lisno total incl. GST")).toBeVisible();
    expect(row.getByText(/Tentative vendor payable amount without GST/)).toHaveTextContent(expected);
    expect(row.queryByText(/Maximum Lisno margin/)).not.toBeInTheDocument();
    expect(row.getByRole("status", { name: /Amount for/ })).toHaveTextContent(total);
  });

  it.each([[12_000, 1, 16_000, "188.8", "₹188.8"], [101, 3, 404, "1.59", "₹4.77"]])("applies non-PMC gross margin before adding GST for base %s", (baseRatePaise, quantity, expectedAmount, rate, total) => {
    const current = structuredClone(catalogue);
    const source = current.items[0]!.subBaskets[0]!.mainLines[0]!;
    source.tierPricing!.signature!.modeBaseRatesPaise.sub_vendor = Math.round(baseRatePaise / 0.75);
    source.tierPricing!.signature!.profitPricing = { sub_vendor: [{ baseRatePaise, profitBps: 2_500, lowQuantity: { limit: "0", impactBps: 0 } }] };
    const line = {
      ...createConfiguredLine(current, room, { mainLineId: "paint", basketId: "finishes", subBasketId: "walls" })!,
      included: true, quantity, rateInput: "26.25"
    };
    render(<ConfiguredEstimateBuilder rooms={[room]} activeRoomId={room.id} onSelectRoom={vi.fn()} catalogue={current}
      selectedMainBasketIds={baskets} lines={[line]} editable roomIcons={{}} moneyPaise={amount => `₹${amount / 100}`}
      roomTotal={() => configuredLineAmountPaise(line) ?? 0} onUpdateLine={vi.fn()} onRefreshAvailableItems={vi.fn()} refreshingAvailableItems={false} />);
    const row = paintRow();
    expect(row.getByRole("textbox", { name: /Selling rate/ })).toHaveValue(rate);
    expect(configuredLineAmountPaise(line)).toBe(expectedAmount);
    expect(row.getByRole("status", { name: /Amount for/ })).toHaveTextContent(total);
  });

  it("uses the configured PMC base for the vendor and applies GST only to the Lisno fee", () => {
    const current = structuredClone(catalogue);
    const source = current.items[0]!.subBaskets[0]!.mainLines[0]!;
    source.tierPricing!.signature!.pmcPricing = {
      baseRatePaise: 7_500, pmcMarginBps: 2_000, lowQuantityLimit: "150", impactBps: 1_000
    };
    const line: ConfiguredLineDraft = {
      ...createConfiguredLine(current, room, { mainLineId: "paint", basketId: "finishes", subBasketId: "walls" })!,
      included: true, quantity: 100, pricingMode: "pmc", itemType: "main_line"
    };
    const update = updateConfiguredLinePricing(line, { quantity: 100 });
    render(<ConfiguredEstimateBuilder rooms={[room]} activeRoomId={room.id} onSelectRoom={vi.fn()} catalogue={current}
      selectedMainBasketIds={baskets} lines={[update]} editable roomIcons={{}}
      moneyPaise={amount => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(amount / 100)}
      roomTotal={() => configuredLineAmountPaise(update) ?? 0} onUpdateLine={vi.fn()} onRefreshAvailableItems={vi.fn()} refreshingAvailableItems={false} />);
    const row = paintRow();
    expect(row.getByText("Lisno total incl. GST")).toBeVisible();
    expect(row.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("19.47");
    expect(row.getByRole("status", { name: /Amount for/ })).toHaveTextContent("₹1,947");
    expect(row.getByText(/Tentative vendor payable amount without GST/)).toHaveTextContent("₹8,250.00");
  });

  it("blocks manual selling prices and adopts the final price on mode and tier changes", async () => {
    const user = userEvent.setup();
    render(<SellingPriceBuilder paintClassification="special" />);
    const paint = paintRow();
    const rate = paint.getByRole("textbox", { name: /Selling rate/ });
    expect(rate).toBeDisabled();
    fireEvent.change(rate, { target: { value: "225" } });
    await user.type(rate, "225");
    await user.click(paint.getByRole("button", { name: /Increase quantity/ }));
    expect(rate).toHaveValue("295");
    expect(paint.getByRole("status", { name: /Amount for/ })).toHaveTextContent("₹885");
    await user.click(screen.getByRole("button", { name: /Refresh available items/ }));
    expect(rate).toHaveValue("295");
    const pmc = paint.getByRole("switch", { name: /PMC pricing mode/ });
    pmc.focus();
    await user.keyboard(" ");
    expect(pmc).toBeChecked();
    expect(paint.getByText("Lisno total incl. GST")).toBeVisible();
    expect(paint.queryByRole("radio", { name: /Sub-Vendor pricing mode/ })).not.toBeInTheDocument();
    expect(rate).toHaveValue("42.48");
    expect(paint.getByRole("status", { name: /Amount for/ })).toHaveTextContent("₹127.44");
    await user.click(paint.getByRole("radio", { name: /Premium tier/ }));
    expect(rate).toHaveValue("56.64");
    await user.click(pmc);
    expect(pmc).not.toBeChecked();
    expect(paint.getByText("Total")).toBeVisible();
    expect(paint.queryByText("Lisno total incl. GST")).not.toBeInTheDocument();
    expect(paint.queryByText(/Tentative vendor payable amount without GST/)).not.toBeInTheDocument();
    expect(rate).toHaveValue("354");
    expect(paint.getByRole("status", { name: /Amount for/ })).toHaveTextContent("₹1062");
    await user.click(pmc);
    expect(rate).toHaveValue("56.64");
    expect(paint.queryByText(/Configured price|Base price/)).not.toBeInTheDocument();
    expect(paint.getByRole("status", { name: /Amount for/ })).toHaveTextContent("₹169.92");
    expect(paint.getByText(/Tentative vendor payable amount without GST/)).toHaveTextContent("₹720.00");
    expect(paint.queryByText(/Maximum Lisno margin/)).not.toBeInTheDocument();
  });
});
