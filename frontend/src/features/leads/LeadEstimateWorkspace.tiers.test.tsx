import { pmcPricingFixture, profitPricingFixture } from "./configuredEstimate.test-fixture";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { LeadEstimateWorkspace } from "./LeadEstimateWorkspace";
import { leadKeys, type ConfiguredEstimateLine, type EstimateDraft, type EstimateDraftInput } from "./leadsApi";
import { estimationCatalogueKeys } from "./estimationCatalogueApi";
import type { EstimationCatalogueMainLine } from "./estimationCatalogueApi";
import type { EstimateTierComparisonInput } from "../estimates/estimateTierComparisonApi";
import { KNOWLEDGE_MODE_TIERS, KNOWLEDGE_MODE_TIER_LABELS } from "../../../../shared/knowledge/knowledgeModeTiers";
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: "test-estimator", role: "estimator_sales" }, reviewSession: { id: "test-session" }, status: "authenticated" }) }));
vi.mock("./estimateRevisionsApi", async importOriginal => ({
  ...await importOriginal<typeof import("./estimateRevisionsApi")>(),
  getEstimateRevisions: vi.fn(async () => ({ items: [], pagination: { limit: 20, nextCursor: null } }))
}));


vi.mock("../messages", () => ({ ProjectChatNavigation: () => null }));
function fixture(withDimensions = false) {
  const dimensionRule = { formula: "length_width" as const, inputUnit: "ft" as const, quantityUnit: "sq_ft" as const, uomId: "unit", decimalScale: 2 };
  const source: EstimationCatalogueMainLine = { id: "main-line", mainLineId: "main-line", basketId: "basket", subBasketId: "sub", name: "Ceiling", displayOrder: 1,
    revisionId: "revision", itemVersion: 4, revisionVersion: 2, ...(withDimensions ? { dimensionsMandatory: true, dimensionRule } : {}), uom: { id: "unit", name: "sq ft", code: "SQFT", decimalScale: 2 },
    pmcPricing: pmcPricingFixture(1000), modeBaseRatesPaise: { pmc: 1000, sub_vendor: 2000, in_house: null }, applicableTiers: ["signature", "premium", "functional"], tierPricing: {
      signature: { profitPricing: profitPricingFixture(2000), pmcPricing: pmcPricingFixture(1000), modeBaseRatesPaise: { pmc: 1000, sub_vendor: 2000, in_house: null } },
      premium: { profitPricing: profitPricingFixture(2500), pmcPricing: pmcPricingFixture(1500), modeBaseRatesPaise: { pmc: 1500, sub_vendor: 2500, in_house: null } },
      functional: { profitPricing: profitPricingFixture(0), modeBaseRatesPaise: { pmc: 0, sub_vendor: 0, in_house: null } }
    } };
  const line: ConfiguredEstimateLine = { id: "saved-line", source: "configuration", catalogueId: "main-line", roomId: "living", roomName: "Living & Dining",
    mainBasketId: "basket", mainBasketName: "Gypsum", subBasketId: "sub", subBasketName: "Ceilings", mainLineId: "main-line", mainLineName: "Ceiling", revisionId: "revision",
    uomId: "unit", uomName: "sq ft", uomCode: "SQFT", uomDecimalScale: 2, unit: "sq ft", quantity: 2, included: true,
    ...(withDimensions ? { dimensionsMandatory: true, dimensionRule, dimensions: { length: "2", width: "1", height: "3" } } : {}),
    pricingMode: "sub_vendor", rateSource: "manual", rate: 99, ratePaise: 9900, amount: 198, amountPaise: 19800, specification: null };
  let stored: EstimateDraft = { id: "estimate", version: 7, propertyType: "Villa", bedroomCount: 2, rooms: [{ id: "living", typeId: "living", label: "Living & Dining", sqft: 100, length: 10, width: 10 }],
    scopes: [], selectedMainBasketIds: ["basket"], lineItems: [line], subtotal: 198, gst: 35.64, total: 233.64, status: "draft", approvalRequired: false };
  const saves: EstimateDraftInput[] = [];
  const comparisons: EstimateTierComparisonInput[] = [];
  let comparisonFailure: number | null = null;
  let gate: Promise<void> | null = null;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input); const method = init?.method ?? "GET";
    if (url.endsWith("/leads/lead")) return Response.json({ data: { id: "lead", clientName: "Client", projectName: "Home", location: "Pune", propertyType: "Villa" } });
    if (url.endsWith("/leads/lead/estimate") && method === "GET") return Response.json({ data: stored });
    if (url.includes("/estimation/catalogue?")) return Response.json({ data: { items: [{ id: "basket", name: "Gypsum", displayOrder: 1, subBaskets: [{ id: "sub", basketId: "basket", name: "Ceilings", displayOrder: 1, mainLines: [source] }] }], pagination: { total: 1, hasMore: false, offset: 0, limit: 100 }, ineligibleLineCount: 0 } });
    if (url.includes("/estimation/catalogue/recommendations?")) return Response.json({ data: { sources: [{
      mainLineId: source.mainLineId, available: true, revisionId: source.revisionId,
      itemVersion: source.itemVersion, revisionVersion: source.revisionVersion, rules: [], guidance: []
    }] } });
    if (url.endsWith("/leads/lead/estimate/tier-comparison") && method === "POST") {
      const request = JSON.parse(String(init?.body)) as EstimateTierComparisonInput;
      comparisons.push(request);
      if (comparisonFailure !== null) return Response.json({ error: { code: "ESTIMATE_CONFIGURATION_CHANGED", message: "Configuration changed." } }, { status: comparisonFailure });
      return Response.json({ data: { roomId: "living", roomName: "Living & Dining", mainBasketId: "basket", mainBasketName: "Gypsum", subBasketId: "sub", subBasketName: "Ceilings", estimateVersion: stored.version,
        tiers: (["current", ...KNOWLEDGE_MODE_TIERS] as const).map(modeTier => {
          const lines = request.lines.map(value => {
            const ratePaise = modeTier === "current" && value.rateSource === "manual" ? 9900
              : source.tierPricing?.[modeTier === "current" ? value.modeTier : modeTier]?.modeBaseRatesPaise[value.pricingMode] ?? null;
            return { mainLineId: value.mainLineId, name: "Ceiling", quantity: value.quantity, uomName: "sq ft", ratePaise,
              amountPaise: ratePaise === null ? null : Math.round(ratePaise * value.quantity), unavailableReason: ratePaise === null ? "Price not configured" : null };
          });
          return { modeTier, label: modeTier === "current" ? "Mode" : KNOWLEDGE_MODE_TIER_LABELS[modeTier],
            available: lines.every(line => line.amountPaise !== null),
            subtotalPaise: lines.every(line => line.amountPaise !== null) ? lines.reduce((total, line) => total + line.amountPaise!, 0) : null, lines };
        }) } });
    }
    if (url.endsWith("/leads/lead/estimate") && method === "PUT") {
      const body = JSON.parse(String(init?.body)) as EstimateDraftInput; saves.push(body); await gate;
      stored = { ...stored, ...body, version: stored.version! + 1, lineItems: body.lineItems.map(value => value.source === "configuration" ? { ...line, ...value } : value) };
      return Response.json({ data: stored });
    }
    throw new Error(`${method} ${url}`);
  });
  const mount = () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const rendered = render(<QueryClientProvider client={client}><MemoryRouter initialEntries={["/estimator-sales/leads/lead/estimate"]}><Routes><Route path="/estimator-sales/leads/:leadId/estimate" element={<LeadEstimateWorkspace />} /></Routes></MemoryRouter></QueryClientProvider>);
    return { ...rendered, client };
  };
  return { mount, saves, comparisons, source, stored: () => stored, updateStored(next: EstimateDraft) { stored = next; }, pauseSave(promise: Promise<void>) { gate = promise; }, failComparison(status: number | null) { comparisonFailure = status; } };
}

describe("Sales estimate tier persistence", () => {
  it("keeps a new measured item unpriced across Sales views until its tier is selected", async () => {
    const data = fixture();
    data.source.showByDefault = true;
    const stored = data.stored();
    data.updateStored({ ...stored, rooms: [...stored.rooms,
      { id: "kitchen", typeId: "kitchen", label: "Kitchen", length: 25, width: 10, height: 10, sqft: 250 }] });
    const user = userEvent.setup();
    data.mount();
    await user.click(await screen.findByRole("button", { name: /Kitchen.*250 sqft/ }));
    const include = await screen.findByRole("checkbox", { name: /Include Ceiling in Kitchen/ });
    await waitFor(() => expect(include).toBeEnabled());
    await user.click(include);
    expect(await screen.findByRole("spinbutton", { name: /Quantity .*Ceiling in Kitchen/ })).toHaveValue(250);
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("Pending");
    expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(data.saves).toHaveLength(0);
    expect(vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method && init.method !== "GET")).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Proposal" }));
    const kitchen = () => screen.getByRole("heading", { name: "Kitchen" }).closest("article")!;
    expect(kitchen()).toHaveTextContent("250 sq ft");
    expect(kitchen()).toHaveTextContent("Incomplete");
    expect(kitchen()).not.toHaveTextContent(/₹|At listed rate/);
    expect(kitchen()).toHaveTextContent(/choose a tier/i);
    expect(screen.queryByText(/correct the highlighted rate or quantity before saving/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/highlighted quantities or prices/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Summary" }));
    for (const name of ["Living & Dining", "Kitchen"]) {
      const room = screen.getByText(name, { selector: "strong" }).closest<HTMLElement>(".estimate-summary-row")!;
      expect(within(room).getByText("1 selected item")).toBeVisible();
    }
    expect(screen.queryByText(/correct the quantity or price/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Estimate Builder" }));
    await user.click(screen.getByRole("radio", { name: /Premium tier for .*Ceiling in Kitchen/ }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Proposal" }));
    expect(kitchen()).toHaveTextContent(/₹29\.50? per sq ft/);
    expect(within(kitchen()).getByText("₹7,375")).toBeVisible();
    expect(kitchen()).not.toHaveTextContent(/choose a tier|incomplete|At listed rate/i);
  });

  it("shows the vendor payable separately and reconciles the Lisno fee rate, row, room and estimate totals", async () => {
    const data = fixture();
    const tier = data.source.tierPricing!.signature!;
    tier.pmcPricing = { baseRatePaise: 10_000, pmcMarginBps: 2000, lowQuantityLimit: "5", impactBps: 1500 };
    tier.modeBaseRatesPaise.pmc = 10_000;
    const user = userEvent.setup();
    data.mount();
    const toggle = () => screen.getByRole("switch", { name: /PMC pricing mode/ });
    await waitFor(() => expect(toggle()).toBeEnabled());
    await user.click(toggle());
    fireEvent.change(screen.getByRole("spinbutton", { name: /Quantity/ }), { target: { value: "2.5" } });
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("27.14");
    expect(screen.getByText(/Tentative vendor payable amount without GST/)).toHaveTextContent("₹287.50");
    fireEvent.change(screen.getByRole("spinbutton", { name: /Quantity/ }), { target: { value: "10" } });
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("23.6");
    expect(screen.getByLabelText(/^Amount for/)).toHaveTextContent("₹236");
    expect(screen.getByText(/Tentative vendor payable amount without GST/)).toHaveTextContent("₹1,000.00");
    expect(screen.getByRole("button", { name: /Collapse Gypsum, subtotal/ })).toHaveAccessibleName(/₹236/);
    expect(screen.getByRole("button", { name: /Living & Dining.*sqft/ })).toHaveTextContent("₹236 incl. GST");
    await user.click(screen.getByRole("button", { name: "Summary" }));
    expect(screen.getByText("Total payable (incl. GST)").closest("span")).toHaveTextContent("₹236");
    expect(screen.queryByText(/Tentative vendor payable amount without GST/)).not.toBeInTheDocument();
  });

  it("can select a fractional PMC unit fee and charges the rounded line fee", async () => {
    const data = fixture();
    const tier = data.source.tierPricing!.signature!;
    tier.pmcPricing = { baseRatePaise: 1, pmcMarginBps: 1500, lowQuantityLimit: "0", impactBps: 0 };
    tier.modeBaseRatesPaise.pmc = 1;
    const user = userEvent.setup();
    data.mount();
    const toggle = () => screen.getByRole("switch", { name: /PMC pricing mode/ });
    await waitFor(() => expect(toggle()).toBeEnabled());
    await user.click(toggle());
    fireEvent.change(screen.getByRole("spinbutton", { name: /Quantity/ }), { target: { value: "100" } });
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("0");
    expect(screen.getByText(/Tentative vendor payable amount without GST/)).toHaveTextContent("₹1.00");
    expect(screen.getByLabelText(/^Amount for/)).toHaveTextContent("₹0.18");
  });

  it("enables Signature PMC for one sq ft and restores the selection and pricing after saving", async () => {
    const data = fixture();
    const user = userEvent.setup();
    const tier = data.source.tierPricing!.signature!;
    tier.pmcPricing = { baseRatePaise: 10_000, pmcMarginBps: 2000, lowQuantityLimit: "0", impactBps: 0 };
    tier.modeBaseRatesPaise.pmc = 10_000;
    data.updateStored({ ...data.stored(), lineItems: data.stored().lineItems.map(line => ({ ...line, quantity: 1 })) });
    const view = data.mount();
    const toggle = () => screen.getByRole("switch", { name: /PMC pricing mode/ });
    await waitFor(() => expect(toggle()).toBeEnabled());
    await user.click(toggle());
    expect(toggle()).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Estimate draft saved.");
    expect(data.saves[0]?.lineItems).toMatchObject([{ pricingMode: "pmc", modeTier: "signature", quantity: 1, ratePaise: 2_000 }]);
    view.unmount();
    data.mount();
    await waitFor(() => expect(toggle()).toBeChecked());
    expect(screen.getByLabelText(/^Amount for/)).toHaveTextContent("₹23.6");
    expect(screen.getByText(/Tentative vendor payable amount without GST/)).toHaveTextContent("₹100.00");
  });

  it("lets a saved excluded zero-Signature row choose Premium before inclusion and saves its configured price", async () => {
    const user = userEvent.setup(), data = fixture();
    data.source.tierPricing!.signature!.modeBaseRatesPaise.sub_vendor = 0;
    data.source.tierPricing!.signature!.profitPricing = profitPricingFixture(0);
    data.updateStored({ ...data.stored(), lineItems: data.stored().lineItems.map(line => ({ ...line, included: false })) });
    data.mount();
    const review = await screen.findByRole("region", { name: "Items without a positive base price" });
    const include = screen.getByRole("checkbox", { name: /Include Ceiling in/ });
    expect(include).not.toBeChecked();
    expect(include).toBeDisabled();
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("116.82");
    expect(screen.getByRole("radio", { name: /Signature tier for/ })).toBeEnabled();
    const premium = screen.getByRole("radio", { name: /Premium tier for/ });
    await waitFor(() => expect(premium).toBeEnabled());
    expect(review).toContainElement(premium);
    expect(data.saves).toEqual([]);
    await user.click(premium);
    expect(screen.getByRole("checkbox", { name: /Include Ceiling in/ })).not.toBeChecked();
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("29.5");
    expect(screen.getByRole("checkbox", { name: /Include Ceiling in/ })).toBeEnabled();
    await user.click(screen.getByRole("checkbox", { name: /Include Ceiling in/ }));
    expect(screen.getByRole("checkbox", { name: /Include Ceiling in/ })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(data.saves).toHaveLength(1));
    expect(data.saves[0]!.lineItems[0]).toMatchObject({ id: "saved-line", included: true, modeTier: "premium", pricingMode: "sub_vendor",
      rateSource: "configuration", ratePaise: 2500, quantity: 2 });
  });

  it.each([null, 0])("keeps an unpriced selected tier with rate %s pending, prevents save and restores a priced tier", async missingRate => {
    const user = userEvent.setup(), data = fixture();
    data.source.tierPricing!.premium!.modeBaseRatesPaise.sub_vendor = missingRate;
    data.source.tierPricing!.premium!.profitPricing = profitPricingFixture(null);
    const view = data.mount();
    await waitFor(() => expect(screen.getByRole("radio", { name: /Premium tier for/ })).toBeEnabled());
    await user.click(screen.getByRole("radio", { name: /Premium tier for/ }));
    expect(screen.getByRole("radio", { name: /Premium tier for/ })).toBeChecked();
    expect(screen.getByRole("switch", { name: /PMC pricing mode/ })).not.toBeChecked();
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("");
    expect(screen.getByLabelText(/^Amount for/)).toHaveTextContent("Pending");
    expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(data.saves).toEqual([]);
    expect(vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method && init.method !== "GET")).toEqual([]);
    await act(async () => { await view.client.refetchQueries({ queryKey: estimationCatalogueKeys.ready }); });
    expect(screen.getByRole("radio", { name: /Premium tier for/ })).toBeChecked();
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("");
    await user.click(screen.getByRole("radio", { name: /Signature tier for/ }));
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("23.6");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(data.saves).toHaveLength(1));
    expect(data.saves[0]!.lineItems[0]).toMatchObject({ modeTier: "signature", pricingMode: "sub_vendor", rateSource: "configuration", ratePaise: 2000 });
  });

  it("keeps tier choices blocked after closing stale price information and editing quantity until a current read succeeds", async () => {
    const user = userEvent.setup(); const data = fixture(); data.failComparison(409); data.mount();
    await user.click(await screen.findByRole("button", { name: /^Tier price information for/ }));
    await screen.findByRole("button", { name: /^Retry tier prices/ });
    await user.click(screen.getByRole("button", { name: "Close" }));
    screen.getAllByRole("radio", { name: /tier for/ }).forEach(option => expect(option).toBeDisabled());
    const quantity = screen.getByRole("spinbutton", { name: /^Quantity/ });
    await user.clear(quantity);
    screen.getAllByRole("radio", { name: /tier for/ }).forEach(option => expect(option).toBeDisabled());
    await user.type(quantity, "3");
    screen.getAllByRole("radio", { name: /tier for/ }).forEach(option => expect(option).toBeDisabled());
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("116.82");
    expect(data.saves).toEqual([]);
    data.failComparison(null);
    await user.click(screen.getByRole("button", { name: /^Tier price information for/ }));
    await waitFor(() => expect(screen.getByRole("group", { name: /^Tier price suggestions/ })).toHaveTextContent(/If you choose Premium:.*₹25.*₹75/));
    await user.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.getByRole("radio", { name: /Premium tier for/ })).toBeEnabled());
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("116.82");
    expect(data.saves).toEqual([]);
  });
  it("retains the implicit manual baseline without a Mode control until an explicit same-tier choice", async () => {
    const user = userEvent.setup(); const data = fixture(); data.mount();
    await waitFor(() => expect(screen.getByRole("radio", { name: /Premium tier for/ })).toBeEnabled());
    expect(screen.queryByRole("radio", { name: /^Mode for/ })).not.toBeInTheDocument();
    expect(screen.queryByText("Mode keeps current line choices.")).not.toBeInTheDocument();
    screen.getAllByRole("radio", { name: /tier for/ }).forEach(option => expect(option).not.toBeChecked());
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("116.82");
    expect(screen.queryByRole("group", { name: /^Tier price suggestions/ })).not.toBeInTheDocument();
    expect(data.comparisons).toEqual([]);
    const info = screen.getByRole("button", { name: /^Tier price information for/ });
    await user.click(info);
    const suggestions = screen.getByRole("group", { name: /^Tier price suggestions/ });
    await waitFor(() => expect(suggestions).toHaveTextContent(/If you choose Premium:.*₹25.*₹50/));
    expect(suggestions).toHaveTextContent(/If you choose Functional:.*₹0/);
    expect(data.saves).toEqual([]);
    await user.keyboard("{Escape}");
    expect(info).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(data.saves).toHaveLength(1));
    expect(data.saves[0]!.lineItems[0]).toMatchObject({ modeTier: "signature", rateSource: "manual", ratePaise: 9900 });
    await screen.findByText("Estimate draft saved.");
    await waitFor(() => expect(screen.getByRole("radio", { name: /Signature tier for/ })).toBeEnabled());
    await user.click(screen.getByRole("radio", { name: /Signature tier for/ }));
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("23.6");
    await user.click(screen.getByRole("button", { name: /^Tier price information for/ }));
    await waitFor(() => expect(screen.getByRole("group", { name: /^Tier price suggestions/ })).toHaveTextContent(/If you choose Signature:.*₹20.*₹40/));
    expect(data.comparisons.at(-1)!.lines[0]).toMatchObject({ modeTier: "signature", rateSource: "configuration", quantity: 2 });
    expect(data.saves).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(data.saves).toHaveLength(2));
    expect(data.saves[1]!.lineItems[0]).toMatchObject({ modeTier: "signature", rateSource: "configuration", ratePaise: 2000 });
  });

  it("requests comparison for current group quantities with source pins and prevents unsaved manual prices", async () => {
    const user = userEvent.setup(); const data = fixture(); data.mount();
    await waitFor(() => expect(screen.getByRole("button", { name: /^Check tier comparison for/ })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: /^Check tier comparison for/ }));
    await screen.findByRole("dialog", { name: /^Price comparison:/ });
    await waitFor(() => expect(data.comparisons.length).toBeGreaterThanOrEqual(1));
    expect(data.comparisons[0]).toMatchObject({ expectedVersion: 7, roomId: "living", mainBasketId: "basket", subBasketId: "sub",
      lines: [{ mainLineId: "main-line", lineItemId: "saved-line", revisionId: "revision", itemVersion: 4, revisionVersion: 2,
        uomId: "unit", quantity: 2, pricingMode: "sub_vendor", modeTier: "signature", rateSource: "manual", manualRateChanged: false }] });
    await user.click(screen.getByRole("button", { name: "Close" }));
    const rate = screen.getByRole("textbox", { name: /Selling rate/ });
    expect(rate).toBeDisabled();
    fireEvent.change(rate, { target: { value: "101.25" } });
    expect(rate).toHaveValue("116.82");
    await user.click(screen.getByRole("button", { name: /^Check tier comparison for/ }));
    await waitFor(() => expect(data.comparisons.at(-1)!.lines[0]).toMatchObject({ manualRateChanged: false }));
    expect(data.saves).toEqual([]);
  });

  it("refreshes the saved PMC draft from current vendor pricing and persists the selected tier", async () => {
    const user = userEvent.setup(); const data = fixture();
    data.updateStored({ ...data.stored(), lineItems: data.stored().lineItems.map(line => ({
      ...line, classification: "special" as const, pricingMode: "pmc" as const, modeTier: "premium" as const
    })) });
    const view = data.mount();
    const pmc = await screen.findByRole("switch", { name: /PMC pricing mode.*Living & Dining/ });
    await waitFor(() => expect(screen.getByRole("radio", { name: /Premium tier for/ })).toBeEnabled());
    expect(pmc).toBeChecked();
    expect(screen.queryByRole("radio", { name: /pricing mode/ })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("3.54");
    expect(screen.getByLabelText(/^Amount for/)).toHaveTextContent("₹7.08");
    expect(data.saves).toEqual([]);
    await act(async () => { await view.client.refetchQueries({ queryKey: estimationCatalogueKeys.ready }); });
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("3.54");
    expect(screen.getByRole("switch", { name: /PMC pricing mode/ })).toBeChecked(); expect(data.saves).toEqual([]);

    await user.click(screen.getByRole("switch", { name: /PMC pricing mode/ }));
    expect(screen.getByRole("switch", { name: /PMC pricing mode/ })).not.toBeChecked();
    expect(screen.queryByRole("radio", { name: /pricing mode/ })).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Premium tier for/ })).toBeChecked();
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("29.5");
    expect(screen.getByLabelText(/^Amount for/)).toHaveTextContent("₹59");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(data.saves).toHaveLength(1));
    expect(data.saves[0]).toMatchObject({ expectedVersion: 7, lineItems: [{ id: "saved-line", mainLineId: "main-line",
      classification: "standard", pricingMode: "sub_vendor", modeTier: "premium", rateSource: "configuration",
      ratePaise: 2500, quantity: 2, itemVersion: 4, revisionVersion: 2 }] });
    await screen.findByText("Estimate draft saved."); view.unmount();
    const reloaded = data.mount();
    await screen.findByRole("switch", { name: /PMC pricing mode/ });
    await waitFor(() => expect(screen.getByRole("radio", { name: /Premium tier for/ })).toBeEnabled());
    expect(screen.getByRole("switch", { name: /PMC pricing mode/ })).not.toBeChecked();
    expect(screen.queryByRole("radio", { name: /pricing mode/ })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("29.5");
    expect(data.saves).toHaveLength(1);

    await user.click(screen.getByRole("switch", { name: /PMC pricing mode/ }));
    expect(screen.getByRole("switch", { name: /PMC pricing mode/ })).toBeChecked();
    expect(screen.queryByRole("radio", { name: /pricing mode/ })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("3.54");
    expect(screen.getByLabelText(/^Amount for/)).toHaveTextContent("₹7.08");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(data.saves).toHaveLength(2));
    expect(data.saves[1]).toMatchObject({ expectedVersion: 8, lineItems: [{ pricingMode: "pmc", modeTier: "premium",
      rateSource: "configuration", ratePaise: 300, quantity: 2, itemVersion: 4, revisionVersion: 2 }] });
    await screen.findByText("Estimate draft saved."); reloaded.unmount(); data.mount();
    expect(await screen.findByRole("switch", { name: /PMC pricing mode/ })).toBeChecked();
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("3.54");
    expect(data.saves).toHaveLength(2);
  });

  it("refreshes untouched configured selections and rates after another session saves", async () => {
    const data = fixture(); const view = data.mount();
    await screen.findByRole("radio", { name: /Premium tier for/ });
    await waitFor(() => expect(screen.getByRole("radio", { name: /Premium tier for/ })).toBeEnabled());
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("116.82");
    data.updateStored({ ...data.stored(), version: 8, lineItems: data.stored().lineItems.map(line => ({ ...line, modeTier: "premium" as const, rateSource: "configuration" as const, ratePaise: 2500, rate: 25 })) });
    await act(async () => { await view.client.refetchQueries({ queryKey: leadKeys.estimate("lead") }); });
    await waitFor(() => expect(screen.getByRole("radio", { name: /Premium tier for/ })).toBeChecked());
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("29.5");
    expect(screen.queryByText(/Your local edits are preserved/)).not.toBeInTheDocument();
  });

  it("saves and reloads the selected tier with configured rates and exact estimate/source versions", async () => {
    const user = userEvent.setup(); const data = fixture(); const view = data.mount();
    await screen.findByRole("radio", { name: /Premium tier for/ });
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("116.82");
    await waitFor(() => expect(screen.getByRole("radio", { name: /Premium tier for/ })).toBeEnabled());
    await user.click(screen.getByRole("radio", { name: /Premium tier for/ })); expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("29.5");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(data.saves).toHaveLength(1));
    expect(data.saves[0]).toMatchObject({ expectedVersion: 7, lineItems: [{ id: "saved-line", mainLineId: "main-line", modeTier: "premium", rateSource: "configuration", ratePaise: 2500, quantity: 2, itemVersion: 4, revisionVersion: 2 }] });
    await screen.findByText("Estimate draft saved."); view.unmount(); data.mount();
    expect(await screen.findByRole("radio", { name: /Premium tier for/ })).toBeChecked();
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("29.5");
  });

  it("does not overwrite a later tier choice when an earlier save response arrives", async () => {
    const user = userEvent.setup(); const data = fixture();
    data.source.tierPricing!.functional!.modeBaseRatesPaise.sub_vendor = 1800;
    data.source.tierPricing!.functional!.profitPricing = profitPricingFixture(1800);
    data.mount();
    let finish!: () => void; data.pauseSave(new Promise(resolve => { finish = resolve; }));
    await screen.findByRole("radio", { name: /Premium tier for/ });
    await waitFor(() => expect(screen.getByRole("radio", { name: /Premium tier for/ })).toBeEnabled()); await user.click(screen.getByRole("radio", { name: /Premium tier for/ }));
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(data.saves).toHaveLength(1));
    await user.click(screen.getByRole("radio", { name: /Functional tier for/ }));
    await act(async () => { finish(); }); await screen.findByText("Estimate draft saved.");
    expect(screen.getByRole("radio", { name: /Functional tier for/ })).toBeChecked();
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("21.24");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(data.saves).toHaveLength(2));
    expect(data.saves[1]).toMatchObject({ expectedVersion: 8, lineItems: [{ modeTier: "functional", ratePaise: 1800 }] });
  });
});


describe("Sales measurement persistence", () => {
  it("saves dimensions and their calculated quantity with source pins while retaining the manual rate", async () => {
    const data = fixture(true); const view = data.mount();
    await screen.findByRole("textbox", { name: /^Length/ });
    await waitFor(() => expect(screen.getByRole("textbox", { name: /^Length/ })).toBeEnabled());
    fireEvent.change(screen.getByRole("textbox", { name: /^Length/ }), { target: { value: "2.50" } });
    fireEvent.change(screen.getByRole("textbox", { name: /^Width/ }), { target: { value: "3" } });
    fireEvent.change(screen.getByRole("textbox", { name: /^Height/ }), { target: { value: "9" } });
    expect(screen.getByLabelText(/Calculated quantity for/)).toHaveTextContent("7.5");
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("116.82");
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(data.saves).toHaveLength(1));
    expect(data.saves[0]).toMatchObject({ expectedVersion: 7, lineItems: [{ quantity: 7.5, expectedDimensionRule: { formula: "length_width", inputUnit: "ft", quantityUnit: "sq_ft", uomId: "unit", decimalScale: 2 }, dimensions: { length: "2.5", width: "3", height: "9" }, itemVersion: 4, revisionVersion: 2, ratePaise: 9900, rateSource: "manual" }] });
    await screen.findByText("Estimate draft saved."); view.unmount(); data.mount();
    expect(await screen.findByRole("textbox", { name: /^Length/ })).toHaveValue("2.5");
    expect(screen.getByLabelText(/Calculated quantity for/)).toHaveTextContent("7.5");
  });
  it("preserves a later raw measurement edit when an earlier save completes and blocks incomplete height", async () => {
    const data = fixture(true); data.mount();
    let finish!: () => void; data.pauseSave(new Promise(resolve => { finish = resolve; }));
    await screen.findByRole("textbox", { name: /^Length/ });
    await waitFor(() => expect(screen.getByRole("textbox", { name: /^Length/ })).toBeEnabled());
    fireEvent.change(screen.getByRole("textbox", { name: /^Length/ }), { target: { value: "4" } });
    await userEvent.click(screen.getByRole("button", { name: "Save draft" })); await waitFor(() => expect(data.saves).toHaveLength(1));
    fireEvent.change(screen.getByRole("textbox", { name: /^Length/ }), { target: { value: "5.50" } });
    await act(async () => finish()); await screen.findByText("Estimate draft saved.");
    expect(screen.getByRole("textbox", { name: /^Length/ })).toHaveValue("5.50"); expect(screen.getByLabelText(/Calculated quantity for/)).toHaveTextContent("5.5");
    fireEvent.change(screen.getByRole("textbox", { name: /^Height/ }), { target: { value: "" } });
    expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: /^Height/ }), { target: { value: "8" } });
    await userEvent.click(screen.getByRole("button", { name: "Save draft" })); await waitFor(() => expect(data.saves).toHaveLength(2));
    expect(data.saves[1]).toMatchObject({ expectedVersion: 8, lineItems: [{ quantity: 5.5, dimensions: { length: "5.5", width: "1", height: "8" } }] });
  });
});

it("does not restore an old dimension policy when Configuration is refreshed during a save", async () => {
  const data = fixture(true); const view = data.mount();
  let finish!: () => void; data.pauseSave(new Promise(resolve => { finish = resolve; }));
  await screen.findByRole("textbox", { name: /^Length/ });
  await waitFor(() => expect(screen.getByRole("textbox", { name: /^Length/ })).toBeEnabled());
  fireEvent.change(screen.getByRole("textbox", { name: /^Length/ }), { target: { value: "4" } });
  await userEvent.click(screen.getByRole("button", { name: "Save draft" })); await waitFor(() => expect(data.saves).toHaveLength(1));
  Object.assign(data.source, { dimensionsMandatory: false, dimensionRule: null, itemVersion: 5, revisionVersion: 3 });
  await act(async () => { await view.client.refetchQueries({ queryKey: estimationCatalogueKeys.ready }); });
  await waitFor(() => expect(screen.queryByRole("textbox", { name: /^Length/ })).not.toBeInTheDocument());
  expect(screen.getByRole("spinbutton", { name: /Quantity/ })).toHaveValue(4);
  await act(async () => finish()); await screen.findByText("Estimate draft saved.");
  expect(screen.queryByRole("textbox", { name: /^Length/ })).not.toBeInTheDocument();
  expect(screen.getByRole("spinbutton", { name: /Quantity/ })).toHaveValue(4);
  fireEvent.change(screen.getByRole("spinbutton", { name: /Quantity/ }), { target: { value: "8" } });
  await userEvent.click(screen.getByRole("button", { name: "Save draft" })); await waitFor(() => expect(data.saves).toHaveLength(2));
  expect(data.saves[1]!.lineItems[0]).toMatchObject({ quantity: 8, dimensions: { length: "4", width: "1", height: "3" } });
  expect(data.saves[1]!.lineItems[0]).not.toHaveProperty("expectedDimensionRule");
});
