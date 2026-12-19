import { zeroImpactTierPricingFixture, withZeroImpactCataloguePolicies } from "./configuredEstimate.test-fixture";
import { selectPickerLine } from "./salesItemPicker.test-fixture";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, useQueryClient } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithQuery } from "../../test/render";
import { LeadEstimateWorkspace } from "./LeadEstimateWorkspace";
import { leadKeys, type ConfiguredEstimateLine, type EstimateDraft, type EstimateDraftInput } from "./leadsApi";
import { estimationCatalogueKeys, type EstimationCatalogue } from "./estimationCatalogueApi";
import { toEstimateAggregatePricing, type EstimateAggregatePricing } from "../../../../shared/estimation/estimateAggregatePricing";
import { componentPricingFixture } from "./estimateComponentPricing.testFixtures";

const authState = vi.hoisted(() => ({ role: "estimator_sales" }));
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: "staff", role: authState.role }, status: "authenticated" }) }));
vi.mock("../messages", () => ({ ProjectChatNavigation: () => null }));
vi.mock("./estimateRevisionsApi", async importOriginal => ({
  ...await importOriginal<typeof import("./estimateRevisionsApi")>(),
  getEstimateRevisions: vi.fn(async () => ({ items: [], pagination: { limit: 20, nextCursor: null } }))
}));

beforeEach(() => { authState.role = "estimator_sales"; });
const json = (data: unknown) => Response.json({ data: withZeroImpactCataloguePolicies(data) });
function setup(status: EstimateDraft["status"] = "draft", withSavedLine = false, overrides: Partial<EstimateDraft> = {}, completeRecommendations = false) {
  const rooms = [
    { id: "living", typeId: "living", label: "Living & Dining", sqft: 200, length: 20, width: 10, height: 10 },
    { id: "kitchen", typeId: "kitchen", label: "Kitchen", sqft: 80, length: 10, width: 8 }
  ];
  const catalogue: EstimationCatalogue = { ineligibleLineCount: 0, items: [
    { id: "pop", name: "POP / Gypsum", displayOrder: 1, subBaskets: [{ id: "ceilings", basketId: "pop", name: "Ceilings", displayOrder: 1, mainLines: [
      { id: "ceiling", mainLineId: "ceiling", name: "Gypsum ceiling", basketId: "pop", subBasketId: "ceilings", displayOrder: 1, showByDefault: true,
        revisionId: "ceiling-revision", uom: { id: "unit", name: "sq ft", code: "SQFT", decimalScale: 2 },
        modeBaseRatesPaise: { pmc: 1000, sub_vendor: 2000, in_house: null } }
    ] }] },
    { id: "paint", name: "Painting", displayOrder: 2, subBaskets: [{ id: "walls", basketId: "paint", name: "Wall finishes", displayOrder: 1, mainLines: [
      { id: "paint-line", mainLineId: "paint-line", name: "Wall paint", basketId: "paint", subBasketId: "walls", displayOrder: 1, showByDefault: true,
        revisionId: "paint-revision", uom: { id: "unit", name: "sq ft", code: "SQFT", decimalScale: 2 },
        modeBaseRatesPaise: { pmc: 1500, sub_vendor: 3000, in_house: null } }
    ] }] }
  ] };
  const savedLine: ConfiguredEstimateLine = {
    id: "saved-ceiling", source: "configuration", catalogueId: "ceiling", roomId: "living", roomName: rooms[0]!.label,
    mainBasketId: "pop", mainBasketName: "POP / Gypsum", subBasketId: "ceilings", subBasketName: "Ceilings",
    mainLineId: "ceiling", mainLineName: "Gypsum ceiling", revisionId: "ceiling-revision", uomId: "unit", uomName: "sq ft", uomCode: "SQFT", uomDecimalScale: 2,
    unit: "sq ft", quantity: 2, included: true, pricingMode: "sub_vendor", rateSource: "manual", classification: "standard", modeTier: "signature",
    rate: 99, ratePaise: 9900, amount: 198, amountPaise: 19800, specification: null
  };
  let stored: EstimateDraft = { id: "estimate", version: 1, propertyType: "2BHK", rooms, scopes: [],
    selectedMainBasketIds: ["pop", "paint"], lineItems: withSavedLine ? [savedLine] : [],
    subtotal: withSavedLine ? 198 : 0, gst: withSavedLine ? 35.64 : 0, total: withSavedLine ? 233.64 : 0, status, approvalRequired: false, ...overrides };
  const saves: EstimateDraftInput[] = [];
  const requests: Array<{ method: string; url: string }> = [];
  let catalogueUnavailable = false;
  let catalogueGate: Promise<void> | undefined;
  let aggregatePreview: EstimateAggregatePricing | null = null;
  const previews: unknown[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input), method = init?.method ?? "GET";
    requests.push({ method, url });
    if (url.endsWith("/leads/lead")) return json({ id: "lead", clientName: "Client", projectName: "Home", location: "Pune", propertyType: "2BHK" });
    if (url.endsWith("/leads/lead/estimate") && method === "GET") return json(stored);
    if (url.endsWith("/estimates/estimate/proposal-scope") && method === "PUT") {
      const { expectedVersion, confirmation } = JSON.parse(String(init?.body)) as {
        expectedVersion: number; confirmation: NonNullable<EstimateDraft["proposalScope"]>;
      };
      if (expectedVersion !== stored.version) return Response.json({ error: { code: "ESTIMATE_VERSION_CONFLICT" } }, { status: 409 });
      stored = { ...stored, version: expectedVersion + 1, proposalScope: confirmation };
      return json({ version: stored.version, confirmation });
    }
    if (url.includes("/estimation/catalogue?")) {
      if (catalogueGate) await catalogueGate;
      return catalogueUnavailable
        ? Response.json({ error: { code: "UNAVAILABLE", message: "Catalogue unavailable" } }, { status: 503 })
        : json({ ...catalogue, pagination: { total: 2, offset: 0, limit: 100, hasMore: false } });
    }
    if (url.includes("/estimation/catalogue/recommendations?")) return json({ sources: completeRecommendations
      ? catalogue.items.flatMap(basket => basket.subBaskets.flatMap(sub => sub.mainLines.map(line => ({ mainLineId: line.mainLineId,
        available: true, revisionId: line.revisionId, itemVersion: line.itemVersion, revisionVersion: line.revisionVersion, rules: [], guidance: [] }))))
      : [] });
    if (url.endsWith("/leads/lead/estimate/in-house-preview") && method === "POST" && aggregatePreview) {
      const body = JSON.parse(String(init?.body)) as { lines: Array<{ key: string }> };
      previews.push(body);
      return json({ lines: body.lines.map(line => ({ key: line.key, state: "ready", componentPricing: null, aggregatePricing: aggregatePreview, issues: [] })) });
    }
    if (url.endsWith("/leads/lead/estimate") && method === "PUT") {
      const body = JSON.parse(String(init?.body)) as EstimateDraftInput;
      saves.push(body);
      stored = { ...stored, ...body, version: stored.version! + 1,
        lineItems: body.lineItems.map(line => line.source === "configuration" ? { ...savedLine, ...line, id: line.id ?? `saved-${line.mainLineId}`,
          ...(line.mainLineId === "paint-line" ? { mainLineName: "Wall paint", mainBasketName: "Painting", subBasketName: "Wall finishes" } : {}),
          ...(aggregatePreview && line.pricingMode === "in_house" ? { aggregatePricing: aggregatePreview, inHouseUsage: "estimator" as const,
            inHousePricingState: "ready" as const, configurationPricingChanged: false, sourceItemVersion: aggregatePreview.sourceItemVersion,
            sourceRevisionVersion: aggregatePreview.sourceRevisionVersion, amountPaise: aggregatePreview.totalPaise, amount: aggregatePreview.totalPaise / 100 } : {}) } : line) };
      return json(stored);
    }
    throw new Error(`Unexpected request ${method} ${url}`);
  });
  const mount = () => {
    let client!: QueryClient;
    function Capture() { client = useQueryClient(); return null; }
    const view = renderWithQuery(<MemoryRouter initialEntries={["/estimator-sales/leads/lead/estimate"]}><Capture /><Routes>
      <Route path="/estimator-sales/leads/:leadId/estimate" element={<LeadEstimateWorkspace />} />
    </Routes></MemoryRouter>);
    return { ...view, client: () => client };
  };
  return { mount, saves, requests, previews, catalogue, setAggregatePreview: (pricing: EstimateAggregatePricing) => { aggregatePreview = pricing; },
    failCatalogue: (fail = true) => { catalogueUnavailable = fail; },
    pauseCatalogue: (gate: Promise<void>) => { catalogueGate = gate; },
    newerSavedRevision: () => { stored = { ...stored, version: stored.version! + 1 }; } };
}

async function openEmptyBuilder(user: ReturnType<typeof userEvent.setup>) {
  const continueButton = await screen.findByRole("button", { name: "Continue to item selection" });
  await waitFor(() => expect(continueButton).toBeEnabled());
  await user.click(continueButton);
}

describe("Sales direct catalogue browsing", () => {
  it("waits for the first catalogue read before reporting any missing prices on a saved Sales draft", async () => {
    const fixture = setup("draft", true, {}, true);
    let release!: () => void;
    fixture.pauseCatalogue(new Promise<void>(resolve => { release = resolve; }));
    fixture.mount();
    await waitFor(() => expect(fixture.requests.some(({ url }) => url.includes("/estimation/catalogue?"))).toBe(true));
    expect(screen.queryAllByText(/unavailable|temporary items|Refresh available items|could not be loaded/i)).toHaveLength(0);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("Loading estimate…")).toBeVisible();
    expect(screen.queryByRole("textbox", { name: /Selling rate/ })).not.toBeInTheDocument();
    await act(async () => { release(); });
    expect(await screen.findByRole("checkbox", { name: /Include Gypsum ceiling/ })).toBeChecked();
    expect(screen.getByRole("textbox", { name: /Selling rate .*Gypsum ceiling/ })).toHaveValue("116.82");
    expect(screen.queryByText("Loading estimate…")).not.toBeInTheDocument();
  });

  it("lets Sales retry the first catalogue read after a failure while reopening a saved draft", async () => {
    const fixture = setup("draft", true, {}, true);
    const user = userEvent.setup();
    fixture.failCatalogue();
    fixture.mount();
    expect(await screen.findByText(/Available items could not be loaded/)).toBeVisible();
    expect(screen.queryByText("Loading estimate…")).not.toBeInTheDocument();
    fixture.failCatalogue(false);
    await user.click(screen.getByRole("button", { name: "Refresh available items" }));
    await waitFor(() => expect(screen.queryByText(/Available items could not be loaded/)).not.toBeInTheDocument());
    expect(await screen.findByRole("checkbox", { name: /Include Gypsum ceiling/ })).toBeChecked();
    expect(screen.getByRole("textbox", { name: /Selling rate .*Gypsum ceiling/ })).toHaveValue("116.82");
    expect(fixture.saves).toHaveLength(0);
  });

  it("resets a saved measured item and keeps later excluded manual edits through reload", async () => {
    const user = userEvent.setup();
    const fixture = setup("draft", true, {}, true);
    const view = fixture.mount();
    const quantity = () => screen.getByRole("spinbutton", { name: /Quantity .*Gypsum ceiling/ });
    const include = () => screen.getByRole("checkbox", { name: /Include Gypsum ceiling/ });
    await waitFor(() => expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "More options for Gypsum ceiling" }));
    await user.click(screen.getByRole("button", { name: "Reset quantity" }));
    expect(quantity()).toHaveValue(200);
    const save = async (index: number) => {
      const button = screen.getByRole("button", { name: "Save draft" });
      await waitFor(() => expect(button).toBeEnabled());
      await user.click(button);
      await waitFor(() => expect(fixture.saves).toHaveLength(index));
      await waitFor(() => expect(include()).toBeEnabled());
    };
    await save(1);
    expect(fixture.saves[0]!.lineItems[0]).toMatchObject({ quantityBasis: "ceiling", quantity: 200 });
    await user.click(screen.getByRole("checkbox", { name: /Include Wall paint/ }));
    await user.click(include());
    fireEvent.change(quantity(), { target: { value: "175" } });
    await save(2);
    expect(fixture.saves[1]!.lineItems[0]).toMatchObject({ included: false, quantityBasis: "manual", quantity: 175 });
    view.unmount();
    fixture.mount();
    await user.click(await screen.findByRole("button", { name: "Add items" }));
    await user.click(await selectPickerLine(user, "POP / Gypsum", "Ceilings", "Gypsum ceiling"));
    expect(include()).toBeChecked();
    expect(quantity()).toHaveValue(175);
    expect(screen.getByRole("combobox", { name: /Quantity source for Gypsum ceiling/ })).toHaveValue("manual");
  });

  it("waits for a real tier selection before pricing a new measured item", async () => {
    const user = userEvent.setup();
    const fixture = setup("draft", true, {}, true);
    const wall = fixture.catalogue.items[1]!.subBaskets[0]!.mainLines[0]!;
    const pricing = zeroImpactTierPricingFixture({ pmc: null, sub_vendor: 3000, in_house: null });
    Object.assign(wall, { applicableTiers: ["signature", "premium"], itemVersion: 1, revisionVersion: 1,
      tierPricing: { ...pricing, premium: pricing.signature } });
    fixture.mount();
    const include = await screen.findByRole("checkbox", { name: /Include Wall paint/ });
    await waitFor(() => expect(include).toBeEnabled());
    await user.click(include);
    expect(await screen.findByText("Choose a tier to see the price.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
    expect(screen.getByRole("radio", { name: /Signature tier for .*Wall paint/ })).not.toBeChecked();
    await user.click(screen.getByRole("radio", { name: /Premium tier for .*Wall paint/ }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(fixture.saves[0]?.lineItems).toContainEqual(expect.objectContaining({
      mainLineId: "paint-line", modeTier: "premium", quantityBasis: "walls", quantity: 600
    })));
  });

  it("clears excluded preview edits on save but guards subsequent edits", async () => {
    const user = userEvent.setup();
    const fixture = setup("draft", true, {}, true);
    const wall = fixture.catalogue.items[1]!.subBaskets[0]!.mainLines[0]!;
    const pricing = zeroImpactTierPricingFixture({ pmc: null, sub_vendor: 3000, in_house: null });
    Object.assign(wall, { showByDefault: false, applicableTiers: ["signature", "premium"],
      tierPricing: { ...pricing, premium: pricing.signature }, itemVersion: 1, revisionVersion: 1 });
    fixture.mount();
    await user.click(await screen.findByRole("button", { name: "Add items" }));
    await user.click(await selectPickerLine(user, "Painting", "Wall finishes", "Wall paint"));
    await user.click(await screen.findByRole("checkbox", { name: /Include Wall paint/ }));
    expect(screen.getByRole("button", { name: "Save and edit baskets" })).toBeVisible();
    const save = screen.getByRole("button", { name: "Save draft" });
    await waitFor(() => expect(save).toBeEnabled());
    await user.click(save);
    await screen.findByText("Estimate draft saved.");
    expect(fixture.saves[0]?.lineItems).toEqual([expect.objectContaining({ mainLineId: "ceiling" })]);
    expect(await screen.findByRole("button", { name: "Edit baskets" })).toBeVisible();
    fireEvent.change(screen.getByRole("spinbutton", { name: /Quantity.*Gypsum ceiling/ }), { target: { value: "12" } });
    expect(screen.getByRole("button", { name: "Save and edit baskets" })).toBeVisible();
  });

  it("saves independent Main Line labels, preserves them on refresh and removal, and restores them on reload", async () => {
    const user = userEvent.setup();
    const fixture = setup("draft", true, {}, true);
    for (const basket of fixture.catalogue.items) for (const sub of basket.subBaskets) for (const line of sub.mainLines) {
      line.itemVersion = 1; line.revisionVersion = 1;
    }
    const view = fixture.mount();
    const custom = () => screen.getByRole("radio", { name: /^Custom item type.*Gypsum ceiling in Living/ });
    await waitFor(() => expect(custom()).toBeEnabled());
    const rate = screen.getByRole("textbox", { name: /Selling rate.*Gypsum ceiling/ });
    const initialRate = (rate as HTMLInputElement).value;
    expect(screen.getByRole("radio", { name: /^Standard item type.*Gypsum ceiling/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: /^Custom item type.*Wall paint/ })).toBeDisabled();
    await user.click(custom());
    expect(custom()).toBeChecked();
    expect(initialRate).not.toBe("");
    expect(rate).toHaveValue("");
    await waitFor(() => expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(fixture.saves).toHaveLength(1));
    expect(fixture.saves[0]!.lineItems).toEqual([expect.objectContaining({ mainLineId: "ceiling", customizationType: "custom",
      classification: "standard", pricingMode: "sub_vendor", ratePaise: null, quantity: 2 })]);
    await screen.findByText("Estimate draft saved.");
    await user.click(screen.getByRole("button", { name: "Refresh available items" }));
    await waitFor(() => expect(custom()).toBeEnabled());
    expect(custom()).toBeChecked();
    await user.click(screen.getByRole("checkbox", { name: /Include Gypsum ceiling/ }));
    expect(custom()).toBeDisabled();
    expect(custom()).toBeChecked();
    await user.click(screen.getByRole("checkbox", { name: /Include Gypsum ceiling/ }));
    expect(custom()).toBeEnabled();
    expect(custom()).toBeChecked();
    await user.click(screen.getByRole("checkbox", { name: /Include Wall paint/ }));
    expect(screen.getByRole("radio", { name: /^Standard item type.*Wall paint/ })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(fixture.saves).toHaveLength(2));
    expect(fixture.saves[1]!.lineItems).toEqual(expect.arrayContaining([
      expect.objectContaining({ mainLineId: "ceiling", customizationType: "custom" }),
      expect.objectContaining({ mainLineId: "paint-line", customizationType: "standard", quantity: 600, quantityBasis: "walls" })
    ]));
    await screen.findByText("Estimate draft saved.");
    view.unmount();
    fixture.mount();
    expect(await screen.findByRole("radio", { name: /^Custom item type.*Gypsum ceiling/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: /^Standard item type.*Wall paint/ })).toBeChecked();
  });

  it("shows the configured description on a selected line in the authenticated Sales workspace", async () => {
    const user = userEvent.setup();
    const fixture = setup("draft", true);
    const paint = fixture.catalogue.items[1]!.subBaskets[0]!.mainLines[0]!;
    paint.tierDescriptions = { signature: "Washable wall finish." };
    paint.tierDetails = { signature: { specifications: [{ id: "spec", name: "Private coating", brands: [{ id: "brand", name: "Private brand" }] }] } };
    fixture.mount();
    await user.click(await screen.findByRole("checkbox", { name: /Include Wall paint/ }));
    expect(await screen.findByRole("region", { name: /Signature description for .*Wall paint/ })).toHaveTextContent("Washable wall finish.");
    expect(screen.queryByText(/Private coating|Private brand/)).not.toBeInTheDocument();
  });

  it("adds a Balcony item from an unselected basket and restores its edited quantity after reopening", async () => {
    const fixture = setup("draft", true, { selectedMainBasketIds: ["pop"], rooms: [
      { id: "living", typeId: "living", label: "Living & Dining", sqft: 200, length: 20, width: 10 },
      { id: "balcony", typeId: "balcony", label: "Balcony / Utility", sqft: 60, length: 10, width: 6 }
    ] });
    fixture.catalogue.items[0]!.subBaskets[0]!.mainLines[0]!.showByDefault = false;
    delete fixture.catalogue.items[1]!.subBaskets[0]!.mainLines[0]!.showByDefault;
    fixture.catalogue.items[1]!.subBaskets[0]!.mainLines[0]!.applicableRoomCategories = ["balcony"];
    const view = fixture.mount(); const user = userEvent.setup();
    expect(await screen.findByRole("checkbox", { name: /Gypsum ceiling/ })).toBeChecked();
    expect(screen.queryByRole("checkbox", { name: /Wall paint/ })).not.toBeInTheDocument();
    const balcony = () => within(screen.getByRole("navigation", { name: "Rooms" })).getByRole("button", { name: /Balcony/ });
    await user.click(balcony());
    await user.click(screen.getByRole("button", { name: "Add items" }));
    await user.click(await selectPickerLine(user, "Painting", "Wall finishes", "Wall paint"));
    expect(screen.getByRole("checkbox", { name: /Wall paint/ })).toBeChecked();
    fireEvent.change(screen.getByRole("spinbutton", { name: /Quantity.*Wall paint/ }), { target: { value: "7" } });
    expect(fixture.saves).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Estimate draft saved.");
    expect(fixture.saves[0]!.selectedMainBasketIds).toEqual(expect.arrayContaining(["pop", "paint"]));
    expect(fixture.saves[0]!.lineItems).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "saved-ceiling", mainLineId: "ceiling", quantity: 2, ratePaise: 9900, included: true }),
      expect.objectContaining({ mainLineId: "paint-line", mainBasketId: "paint", roomId: "balcony", quantity: 7, included: true })
    ]));
    view.unmount();
    fixture.mount();
    expect(await screen.findByRole("spinbutton", { name: /Quantity.*Gypsum ceiling/ })).toHaveValue(2);
    await user.click(balcony());
    expect(screen.getByRole("spinbutton", { name: /Quantity.*Wall paint/ })).toHaveValue(7);
    expect(screen.getByRole("checkbox", { name: /Wall paint/ })).toBeChecked();
  });

  it.each(["changed", "missing", "unavailable"])("keeps approved aggregate prices visible when current Configuration is %s", async state => {
    const aggregate = { ...toEstimateAggregatePricing(componentPricingFixture("ceiling")), revisionId: "ceiling-revision", uom: { id: "unit", name: "sq ft", code: "SQFT", decimalScale: 2 } };
    const line: ConfiguredEstimateLine = { source: "configuration", id: "saved-ceiling", catalogueId: "ceiling", roomId: "living", roomName: "Living & Dining",
      mainBasketId: "pop", mainBasketName: "POP / Gypsum", subBasketId: "ceilings", subBasketName: "Ceilings", mainLineId: "ceiling", mainLineName: "Gypsum ceiling",
      revisionId: "ceiling-revision", uomId: "unit", uomName: "sq ft", uomCode: "SQFT", uomDecimalScale: 2, unit: "sq ft", quantity: 2,
      included: true, classification: "special", pricingMode: "in_house", rateSource: "configuration", modeTier: "signature", pricingBasis: "in_house_components_v1",
      aggregatePricing: aggregate, inHouseUsage: "estimator", inHousePricingState: "ready", configurationPricingChanged: true,
      sourceItemVersion: 2, sourceRevisionVersion: 3, rate: null, ratePaise: null, amountPaise: aggregate.totalPaise, amount: aggregate.totalPaise / 100, specification: null };
    const fixture = setup("client_approved", true, {
      lineItems: [line], subtotalPaise: aggregate.totalPaise, gstPaise: 14100, roundOffPaise: -33, totalPaise: 92400,
      subtotal: aggregate.totalPaise / 100, gst: 141, total: 924
    });
    Object.assign(fixture.catalogue.items[0]!.subBaskets[0]!.mainLines[0]!, { itemVersion: 2, revisionVersion: 4, inHouseUsage: "estimator", inHousePricingState: "ready" });
    if (state === "missing") fixture.catalogue.items[0]!.subBaskets[0]!.mainLines = [];
    if (state === "unavailable") fixture.failCatalogue();
    fixture.mount();
    const amount = await screen.findByLabelText(/Amount for POP \/ Gypsum, Ceilings, Gypsum ceiling/);
    await waitFor(() => expect(amount).toHaveTextContent(/^₹924\.33$/));
    expect(screen.queryByRole("button", { name: "Refresh price for Gypsum ceiling" })).not.toBeInTheDocument();
    expect(fixture.previews).toHaveLength(0);
    expect(fixture.saves).toHaveLength(0);
  });
  it("requires explicit refresh for a changed governed price and saves its fingerprint without component IDs", async () => {
    const aggregate = { ...toEstimateAggregatePricing(componentPricingFixture("ceiling")), revisionId: "ceiling-revision", uom: { id: "unit", name: "sq ft", code: "SQFT", decimalScale: 2 } };
    const line: ConfiguredEstimateLine = { source: "configuration", id: "saved-ceiling", catalogueId: "ceiling", roomId: "living", roomName: "Living & Dining",
      mainBasketId: "pop", mainBasketName: "POP / Gypsum", subBasketId: "ceilings", subBasketName: "Ceilings", mainLineId: "ceiling", mainLineName: "Gypsum ceiling",
      revisionId: "ceiling-revision", uomId: "unit", uomName: "sq ft", uomCode: "SQFT", uomDecimalScale: 2, unit: "sq ft", quantity: 2,
      included: true, classification: "special", pricingMode: "in_house", rateSource: "configuration", modeTier: "signature", pricingBasis: "in_house_components_v1",
      aggregatePricing: aggregate, inHouseUsage: "estimator", inHousePricingState: "ready", configurationPricingChanged: true,
      sourceItemVersion: 2, sourceRevisionVersion: 3, rate: null, ratePaise: null, amountPaise: aggregate.totalPaise, amount: aggregate.totalPaise / 100, specification: null };
    const fixture = setup("draft", true, { lineItems: [line] });
    const source = fixture.catalogue.items[0]!.subBaskets[0]!.mainLines[0]!;
    fixture.catalogue.readyNonActiveSupported = true;
    Object.assign(source, { itemVersion: 2, revisionVersion: 4, inHouseUsage: "estimator", inHousePricingState: "ready", hasConfiguredBasePrice: true });
    fixture.setAggregatePreview({ ...aggregate, sourceRevisionVersion: 4, totalPaise: 90234, inputFingerprint: "b".repeat(64) });
    const view = fixture.mount(); const user = userEvent.setup();
    await screen.findByRole("checkbox", { name: /Wall paint/ });
    await screen.findByRole("button", { name: "Refresh price for Gypsum ceiling" });
    expect(fixture.previews).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Refresh price for Gypsum ceiling" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled());
    expect(screen.getByLabelText("Price including margin for Gypsum ceiling in Living & Dining, including 18% GST")).toHaveTextContent("₹1,064.76");
    await act(async () => { await view.client().refetchQueries({ queryKey: estimationCatalogueKeys.ready }); });
    await waitFor(() => expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled());
    expect(screen.queryByRole("button", { name: "Refresh price for Gypsum ceiling" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Estimate draft saved.");
    expect(fixture.saves[0]?.lineItems[0]).toMatchObject({ pricingBasis: "in_house_components_v1", componentPricingFingerprint: "b".repeat(64), ratePaise: null });
    expect(fixture.saves[0]?.lineItems[0]).not.toHaveProperty("selectedInHouseComponentIds");
    expect(fixture.previews[0]).toEqual({ lines: [expect.not.objectContaining({ selectedInHouseComponentIds: expect.anything() })] });
    source.revisionVersion = 5;
    await act(async () => { await view.client().refetchQueries({ queryKey: estimationCatalogueKeys.ready }); });
    expect(await screen.findByRole("button", { name: "Refresh price for Gypsum ceiling" })).toBeVisible();
  });

  it("uses first and last saved base metadata on refresh across rooms without saving hidden previews", async () => {
    const fixture = setup();
    const source = fixture.catalogue.items[0]!.subBaskets[0]!.mainLines[0]!;
    source.hasConfiguredBasePrice = false;
    fixture.catalogue.items[1]!.subBaskets[0]!.mainLines[0]!.hasConfiguredBasePrice = true;
    const view = fixture.mount(), user = userEvent.setup();
    await openEmptyBuilder(user);
    expect(screen.queryByRole("checkbox", { name: /Gypsum ceiling/ })).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Wall paint/ })).toBeVisible();
    await user.type(screen.getByRole("searchbox", { name: "Search estimate items" }), "Gypsum ceiling");
    expect(screen.getByText(/No available items match/)).toBeVisible();
    source.hasConfiguredBasePrice = true;
    await act(async () => { await view.client().refetchQueries({ queryKey: estimationCatalogueKeys.ready }); });
    expect(await screen.findByRole("checkbox", { name: /Gypsum ceiling/ })).not.toBeChecked();
    await user.click(within(screen.getByRole("navigation", { name: "Rooms" })).getByRole("button", { name: /Kitchen/ }));
    expect(screen.getByRole("checkbox", { name: /Gypsum ceiling/ })).not.toBeChecked();
    source.hasConfiguredBasePrice = false;
    await act(async () => { await view.client().refetchQueries({ queryKey: estimationCatalogueKeys.ready }); });
    await waitFor(() => expect(screen.queryByRole("checkbox", { name: /Gypsum ceiling/ })).not.toBeInTheDocument());
    expect(fixture.saves).toEqual([]);
    expect(fixture.requests.every(request => request.method === "GET")).toBe(true);
  });

  it("keeps a saved unpriced selection and amount reviewable after a failed current read without a write", async () => {
    const fixture = setup("draft", true), source = fixture.catalogue.items[0]!.subBaskets[0]!.mainLines[0]!;
    source.hasConfiguredBasePrice = false;
    const view = fixture.mount();
    const review = await screen.findByRole("region", { name: "Items without a positive base price" });
    expect(within(review).getByRole("checkbox", { name: /Gypsum ceiling/ })).toBeChecked();
    expect(within(review).getByRole("textbox", { name: /Selling rate.*Gypsum ceiling/ })).toHaveValue("116.82");
    expect(within(review).getByRole("spinbutton", { name: /Quantity.*Gypsum ceiling/ })).toHaveValue(2);
    expect(screen.getByLabelText("Estimate amount including GST: ₹234")).toBeVisible();
    fixture.failCatalogue();
    await act(async () => { await view.client().refetchQueries({ queryKey: estimationCatalogueKeys.ready }); });
    expect(await screen.findByText("Available items could not be refreshed. The last loaded catalogue is shown. Try again.")).toBeVisible();
    expect(within(screen.getByRole("region", { name: "Items without a positive base price" })).getByRole("checkbox", { name: /Gypsum ceiling/ })).toBeChecked();
    expect(screen.getByLabelText("Estimate amount including GST: ₹234")).toBeVisible();
    expect(fixture.saves).toEqual([]);
    expect(fixture.requests.every(request => request.method === "GET")).toBe(true);
  });

  it("shows both selected baskets immediately without changing dirty state or saving previews", async () => {
    const fixture = setup(); fixture.mount(); const user = userEvent.setup();
    await openEmptyBuilder(user);
    expect(screen.getByRole("heading", { name: /^Ceilings / })).toBeVisible();
    expect(screen.getByRole("heading", { name: /^Wall finishes / })).toBeVisible();
    expect(screen.getByRole("checkbox", { name: /Gypsum ceiling/ })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Wall paint/ })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Add items" })).toBeVisible();
    expect(screen.getByText("0 selected items")).toBeVisible();
    await user.type(screen.getByRole("searchbox", { name: "Search estimate items" }), "paint");
    expect(screen.getByRole("checkbox", { name: /Wall paint/ })).toBeVisible();
    await user.click(within(screen.getByRole("navigation", { name: "Rooms" })).getByRole("button", { name: /Kitchen/ }));
    await user.click(screen.getByRole("button", { name: "Edit baskets" }));
    await screen.findByRole("heading", { name: "Configure estimate" });
    expect(fixture.saves).toHaveLength(0);
    expect(fixture.requests.every(request => request.method === "GET")).toBe(true);
    expect(fixture.requests.some(request => /component-pricing/.test(request.url))).toBe(false);
  });

  it("retains excluded local edits across rooms and filtering, then saves only the selected row", async () => {
    const fixture = setup(); const view = fixture.mount(); const user = userEvent.setup();
    await openEmptyBuilder(user);
    fireEvent.change(screen.getByRole("spinbutton", { name: /Quantity.*Gypsum ceiling/ }), { target: { value: "7" } });
    fireEvent.change(screen.getByRole("textbox", { name: /Selling rate.*Gypsum ceiling/ }), { target: { value: "123.45" } });
    expect(screen.getByRole("textbox", { name: /Selling rate.*Gypsum ceiling/ })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: /Gypsum ceiling/ })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Save and edit baskets" })).toBeVisible();
    await user.click(within(screen.getByRole("navigation", { name: "Rooms" })).getByRole("button", { name: /Kitchen/ }));
    expect(screen.getByRole("spinbutton", { name: /Quantity.*Gypsum ceiling/ })).toHaveValue(1);
    await user.click(within(screen.getByRole("navigation", { name: "Rooms" })).getByRole("button", { name: /Living/ }));
    const search = screen.getByRole("searchbox", { name: "Search estimate items" });
    await user.type(search, "paint"); await user.clear(search);
    expect(screen.getByRole("spinbutton", { name: /Quantity.*Gypsum ceiling/ })).toHaveValue(7);
    expect(screen.getByRole("textbox", { name: /Selling rate.*Gypsum ceiling/ })).toHaveValue("23.6");
    await user.click(screen.getByRole("checkbox", { name: /Gypsum ceiling/ }));
    expect(screen.getByRole("checkbox", { name: /Wall paint/ })).not.toBeChecked();
    await user.click(screen.getByRole("checkbox", { name: /Gypsum ceiling/ }));
    expect(screen.getByRole("spinbutton", { name: /Quantity.*Gypsum ceiling/ })).toHaveValue(7);
    await user.click(screen.getByRole("checkbox", { name: /Gypsum ceiling/ }));
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Estimate draft saved.");
    expect(fixture.saves).toHaveLength(1);
    expect(fixture.saves[0]!.lineItems).toEqual([expect.objectContaining({ roomId: "living", mainLineId: "ceiling", quantity: 7, ratePaise: 2000, included: true, rateSource: "configuration" })]);
    view.unmount(); fixture.mount();
    expect(await screen.findByRole("spinbutton", { name: /Quantity.*Gypsum ceiling/ })).toHaveValue(7);
    expect(screen.getByRole("textbox", { name: /Selling rate.*Gypsum ceiling/ })).toHaveValue("23.6");
    expect(screen.getByRole("checkbox", { name: /Wall paint/ })).not.toBeChecked();
  });

  it.each([
    { external: false, outcome: "uses the confirmed version on the next save" },
    { external: true, outcome: "blocks a subsequent external version" }
  ])("preserves excluded previews after scope confirmation and $outcome", async ({ external }) => {
    const fixture = setup("draft", true, {}, true);
    const view = fixture.mount();
    const user = userEvent.setup();
    fireEvent.change(await screen.findByRole("spinbutton", { name: /Quantity.*Wall paint/ }), { target: { value: "9" } });
    const save = () => screen.getByRole("button", { name: "Save draft" });
    await user.click(save());
    await screen.findByText("Estimate draft saved.");
    expect(fixture.saves[0]).toMatchObject({ expectedVersion: 1, lineItems: [{ mainLineId: "ceiling" }] });
    await user.click(screen.getByRole("button", { name: "Proposal" }));
    await user.click(await screen.findByLabelText("Ceiling"));
    await user.type(screen.getByLabelText("Execution working days"), "8");
    await user.click(screen.getByRole("button", { name: "Confirm scope and schedule" }));
    const key = leadKeys.estimate("lead");
    await waitFor(() => expect(view.client().getQueryData<EstimateDraft>(key)).toMatchObject({
      version: 3, proposalScope: { categories: ["ceiling"], executionWorkingDays: 8 }
    }));
    expect(await screen.findByLabelText("Execution working days")).toHaveValue(8);
    expect(screen.queryByText(/This estimate changed elsewhere/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Estimate Builder" }));
    expect(screen.getByRole("spinbutton", { name: /Quantity.*Wall paint/ })).toHaveValue(9);
    expect(save()).toBeEnabled();
    if (external) {
      fixture.newerSavedRevision();
      await act(async () => { await view.client().refetchQueries({ queryKey: key, exact: true }); });
      expect(await screen.findByText(/This estimate changed elsewhere/)).toBeVisible();
      expect(save()).toBeDisabled();
      expect(screen.getByRole("spinbutton", { name: /Quantity.*Wall paint/ })).toHaveValue(9);
      expect(fixture.saves).toHaveLength(1);
    } else {
      await user.click(save());
      await waitFor(() => expect(fixture.saves[1]).toMatchObject({
        expectedVersion: 3, lineItems: [{ mainLineId: "ceiling" }]
      }));
    }
  });

  it("protects excluded preview edits from a newer server revision", async () => {
    const fixture = setup(); const view = fixture.mount(); const user = userEvent.setup();
    await openEmptyBuilder(user);
    fireEvent.change(screen.getByRole("spinbutton", { name: /Quantity.*Gypsum ceiling/ }), { target: { value: "7" } });
    fixture.newerSavedRevision();
    await act(async () => { await view.client().refetchQueries({ queryKey: leadKeys.estimate("lead") }); });
    expect(screen.getByRole("spinbutton", { name: /Quantity.*Gypsum ceiling/ })).toHaveValue(7);
    expect(screen.getByRole("checkbox", { name: /Gypsum ceiling/ })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Save and edit baskets" })).toBeVisible();
    expect(fixture.saves).toHaveLength(0);
  });

  it("does not serialize a deliberately edited but excluded new item", async () => {
    const fixture = setup("draft", true); fixture.mount(); const user = userEvent.setup();
    fireEvent.change(await screen.findByRole("spinbutton", { name: /Quantity.*Wall paint/ }), { target: { value: "9" } });
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Estimate draft saved.");
    expect(fixture.saves[0]!.lineItems).toHaveLength(1);
    expect(fixture.saves[0]!.lineItems[0]).toMatchObject({ mainLineId: "ceiling", quantity: 2, ratePaise: 9900 });
    expect(screen.getByRole("spinbutton", { name: /Quantity.*Wall paint/ })).toHaveValue(9);
  });

  it("keeps Designer on the existing selected-item presentation", async () => {
    authState.role = "designer";
    setup("draft", true).mount();
    expect(await screen.findByRole("checkbox", { name: /Gypsum ceiling/ })).toBeChecked();
    expect(screen.queryByRole("checkbox", { name: /Wall paint/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add items" })).toBeVisible();
  });

  it.each(["pending_designer_approval", "sent_to_client", "client_approved"] as const)("keeps %s Sales estimates limited to saved rows", async status => {
    setup(status, true).mount();
    expect(await screen.findByRole("checkbox", { name: /Gypsum ceiling/ })).toBeDisabled();
    expect(screen.queryByRole("checkbox", { name: /Wall paint/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add items" })).not.toBeInTheDocument();
  });

  it.each([
    { role: "estimator_sales", closed: false, editable: false },
    { role: "estimator_sales", closed: true, editable: false },
    { role: "designer", closed: false, editable: true },
    { role: "designer", closed: true, editable: false }
  ])("respects $role access with editClosed=$closed on a v3 draft retaining its previous approval", async ({ role, closed, editable }) => {
    authState.role = role;
    setup("draft", true, { version: 3, estimation: {
      workflowVersion: 3, phase: "post", status: "draft", requirementsVersion: 1,
      editClosedAt: closed ? "2026-11-05T06:00:00Z" : null,
      preApproval: { reviewRoundId: "initial-round", estimateVersion: 1, approvedAt: "2026-11-02T06:00:00Z" },
      finalApproval: { reviewRoundId: "approved-round", estimateVersion: 2, approvedAt: "2026-11-04T06:00:00Z",
        requirementsVersion: 1, designReviewRoundId: null, designPlanVersion: null, designScopeRevision: 1 },
      designScopeRevision: 1, approvedDesignScopeRevision: 1, pendingReviewRoundId: null, preparationSnapshotId: null
    } }).mount();
    const ceiling = await screen.findByRole("checkbox", { name: /Include Gypsum ceiling/ });
    const quantity = screen.getByRole("spinbutton", { name: /Quantity.*Gypsum ceiling/ });
    expect(ceiling).toBeChecked();
    expect(screen.queryByRole("checkbox", { name: /Wall paint/ })).not.toBeInTheDocument();
    if (editable) {
      expect(ceiling).toBeEnabled();
      expect(quantity).toBeEnabled();
      expect(screen.getByRole("button", { name: "Add items" })).toBeVisible();
    } else {
      expect(ceiling).toBeDisabled();
      expect(quantity).toBeDisabled();
      expect(screen.queryByRole("button", { name: "Add items" })).not.toBeInTheDocument();
    }
  });
});
