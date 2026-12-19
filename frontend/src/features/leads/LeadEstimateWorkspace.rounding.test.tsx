import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { renderWithQuery } from "../../test/render";
import { LeadEstimateWorkspace } from "./LeadEstimateWorkspace";

vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: "sales-rounding", role: "estimator_sales" },
  authorization: { permissions: ["estimation.estimate.save", "estimation.estimate.submit", "estimation.estimate.send_client"] },
  reviewSession: { id: "rounding-session" }, status: "authenticated" }) }));
vi.mock("./estimateRevisionsApi", async importOriginal => ({
  ...await importOriginal<typeof import("./estimateRevisionsApi")>(),
  getEstimateRevisions: vi.fn(async () => ({ items: [], pagination: { limit: 20, nextCursor: null } }))
}));

function setup(subtotalPaise: number, gstPaise: number, frozen = false, pmc = false,
  { quantity = 1, ratePaise = subtotalPaise, rateSource = "manual", inHouse = false } = {}) {
  const draft = {
    id: "estimate-rounding", version: 1, status: frozen ? "sent_to_client" : "draft", approvalRequired: false,
    propertyType: "2BHK", rooms: [{ id: "room-living", label: "Living Room", typeId: "living", sqft: 300 }],
    scopes: [], selectedMainBasketIds: ["basket"],
    subtotalPaise, gstPaise, totalPaise: subtotalPaise + gstPaise,
    subtotal: subtotalPaise / 100, gst: gstPaise / 100, total: (subtotalPaise + gstPaise) / 100,
    lineItems: [{ id: "saved-line", source: "configuration", catalogueId: "main-line", roomId: "room-living", roomName: "Living Room",
      mainBasketId: "basket", mainBasketName: "Finishes", subBasketId: "sub", subBasketName: "Walls", mainLineId: "main-line", mainLineName: "Wall finish",
      itemType: "main_line", classification: "special", pricingMode: pmc ? "pmc" : "sub_vendor", modeTier: "signature", rateSource,
      ...(inHouse ? { pricingMode: "in_house", inHouseUsage: "estimator" } : {}),
      revisionId: "revision", sourceItemVersion: 1, sourceRevisionVersion: 1,
      uomId: "uom", uomName: "sq ft", uomCode: "SQFT", uomDecimalScale: 2, unit: "sq ft", specification: null,
      quantity, ratePaise, rate: ratePaise / 100, amountPaise: subtotalPaise, amount: subtotalPaise / 100, included: true }]
  };
  vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
    const url = String(input);
    const respond = (data: unknown) => Response.json({ data });
    if (url.endsWith("/leads/lead-rounding")) return respond({ id: "lead-rounding", clientName: "Sample client", projectName: "Sample home", location: "Pune", propertyType: "2BHK" });
    if (url.endsWith("/leads/lead-rounding/estimate")) return respond(draft);
    if (url.includes("/estimation/catalogue?")) return respond({ items: [], pagination: { limit: 100, offset: 0, total: 0, hasMore: false }, ineligibleLineCount: 0 });
    if (url.includes("/estimation/catalogue/recommendations?")) return respond({ sources: [] });
    if (url.includes("/estimate-plan-change-requests?")) return respond([]);
    if (url.endsWith("/design-uploads")) return respond({ uploads: [], drawings: [] });
    throw new Error(`Unexpected rounding request: ${url}`);
  });
  renderWithQuery(<MemoryRouter initialEntries={["/estimate/lead-rounding"]}><Routes>
    <Route path="/estimate/:leadId" element={<LeadEstimateWorkspace />} />
  </Routes></MemoryRouter>);
}

describe("staff final estimate rounding", () => {
  it("marks aggregate overflow incomplete even when the individual amount is valid", async () => {
    setup(8_000_000_000_000_000, 1_440_000_000_000_000);
    const user = userEvent.setup();
    const rate = await screen.findByRole("textbox", { name: /Selling rate/ });
    await waitFor(() => expect(rate).toHaveValue("Too large"));
    expect(screen.getByText("Amount too large for this quantity and price.")).toBeVisible();
    expect(screen.getByText("Total incomplete")).toBeVisible();
    expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Summary" }));
    const summary = screen.getByRole("heading", { name: "Estimate summary" }).closest("section")!;
    expect(within(summary).getByText("Total payable (incl. GST)").closest("span")).toHaveTextContent("Incomplete");
    expect(within(summary).queryByText("₹0")).not.toBeInTheDocument();
    expect(within(summary).queryByText("Round off")).not.toBeInTheDocument();
  });
  it.each([
    { subtotalPaise: 8664, gstPaise: 1560, total: "₹102", adjustment: "−₹0.24" },
    { subtotalPaise: 10042, gstPaise: 1808, total: "₹118", adjustment: "−₹0.5" },
    { subtotalPaise: 8688, gstPaise: 1564, total: "₹103", adjustment: "+₹0.48" }
  ])("rounds only the final total for subtotal $subtotalPaise and GST $gstPaise", async ({ subtotalPaise, gstPaise, total, adjustment }) => {
    setup(subtotalPaise, gstPaise);
    const user = userEvent.setup();
    const rate = await screen.findByRole("textbox", { name: /Selling rate/ });
    await waitFor(() => expect(rate).toHaveValue(String((subtotalPaise + gstPaise) / 100)));
    await user.click(screen.getByRole("button", { name: "Summary" }));
    const summary = screen.getByRole("heading", { name: "Estimate summary" }).closest("section")!;
    expect(within(summary).getByText("Sub-total").closest("span")).toHaveTextContent(`₹${subtotalPaise / 100}`);
    expect(within(summary).getByText("GST (18%)").closest("span")).toHaveTextContent(`₹${gstPaise / 100}`);
    expect(within(summary).getByText("Total payable (incl. GST)").closest("span")).toHaveTextContent(total);
    expect(within(summary).getByText("Round off").closest("span")).toHaveTextContent(adjustment);
    expect(screen.getByText(`${total} total incl. GST`)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Proposal" }));
    expect(screen.getByText("Item prices and amounts include GST (18%).")).toBeVisible();
    expect(screen.queryByText(/At listed rate/)).not.toBeInTheDocument();
    expect(screen.getByText(new RegExp(`per sq ft`)).closest("div")!.querySelector("strong")).toHaveTextContent(`₹${(subtotalPaise + gstPaise) / 100}`);
    expect(screen.getByText(new RegExp(`per sq ft`))).toHaveTextContent(`₹${(subtotalPaise + gstPaise) / 100} per sq ft`);
  });

  it.each([
    { scenario: "a saved quantity adjustment", frozen: true, subtotalPaise: 460000, gstPaise: 82800,
      item: { quantity: 40, ratePaise: 10000, rateSource: "configuration" },
      rate: /40 sq ft · ₹\s*118 per sq ft/, amount: "₹5,428",
      details: /At listed rate ₹\s*4,720 \+ quantity adjustment ₹\s*708 = ₹\s*5,428/ },
    { scenario: "a saved in-house unit rate with no component pricing basis", frozen: true, subtotalPaise: 1218462, gstPaise: 219323,
      item: { quantity: 96, ratePaise: 11538, rateSource: "configuration", inHouse: true },
      rate: /96 sq ft · ₹136\.15 per sq ft/, amount: "₹14,377.85",
      details: /At listed rate ₹13,070\.40 \+ quantity adjustment ₹1,307\.45 = ₹14,377\.85/ },
    { scenario: "negative rounding on a saved rate", frozen: true, subtotalPaise: 134615, gstPaise: 24231,
      item: { quantity: 10, ratePaise: 13462, rateSource: "configuration" },
      rate: /10 sq ft · ₹\s*158\.85 per sq ft/, amount: "₹1,588.46",
      details: /At listed rate ₹\s*1,588\.50 [-−] rounding ₹\s*0\.04 = ₹\s*1,588\.46/ },
    { scenario: "positive rounding on a draft", frozen: false, subtotalPaise: 303, gstPaise: 55,
      item: { quantity: 3, ratePaise: 101, rateSource: "manual" },
      rate: /3 sq ft · ₹\s*1\.19 per sq ft/, amount: "₹3.58",
      details: /At listed rate ₹\s*3\.57 \+ rounding ₹\s*0\.01 = ₹\s*3\.58/ }
  ])("explains $scenario next to the Proposal line without changing its payable", async ({ frozen, subtotalPaise, gstPaise, item, rate, amount, details }) => {
    setup(subtotalPaise, gstPaise, frozen, false, item);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Proposal" }));
    const row = (await screen.findByText(rate)).closest("div")!;
    expect(within(row).getByText(amount, { selector: "strong" })).toBeVisible();
    expect(row).toHaveTextContent(details);
  });

  it("keeps the saved payable visible when the displayed rate times quantity exceeds safe paise", async () => {
    setup(7_632_922_242_055_642, 1_373_926_003_570_016, true, false,
      { quantity: 763_063_305_214, ratePaise: 10003, rateSource: "configuration" });
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Proposal" }));
    const row = (await screen.findByText(/₹118\.04 per sq ft/)).closest("div")!;
    expect(within(row).getByRole("strong")).toHaveTextContent("₹9,00,68,48,24,56,256.58");
    expect(row).not.toHaveTextContent("At listed rate");
  });

  it("labels an unmarked historical PMC estimate as total payable without attributing the old price to the vendor", async () => {
    setup(8688, 1564, true, true);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Summary" }));
    expect(screen.getByText("Total payable (incl. GST)").closest("span")).toHaveTextContent("₹102.52");
    expect(screen.queryByText(/payable to vendor/i)).not.toBeInTheDocument();
  });
  it("keeps frozen legacy totals exactly as saved without inventing a rounding adjustment", async () => {
    setup(8688, 1564, true);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Summary" }));
    const summary = screen.getByRole("heading", { name: "Estimate summary" }).closest("section")!;
    expect(within(summary).getByText("Total payable (incl. GST)").closest("span")).toHaveTextContent("₹102.52");
    expect(within(summary).getByText("GST (18%)").closest("span")).toHaveTextContent("₹15.64");
    expect(within(summary).queryByText("Round off")).not.toBeInTheDocument();
  });
});
