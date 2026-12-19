import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { expect, it, vi } from "vitest";
import type { ClaudeDraftOutput, ClaudeDraftPreview } from "../../../../backend/src/contracts/estimate-claude";
import type { EstimateDraftEligibility } from "../../../../backend/src/contracts/estimate-draft-eligibility";
import type { EstimateBrief } from "../../../../shared/estimation/estimateBrief";
import { authorizationFor } from "../../test/authFixtures";
import { renderWithQuery } from "../../test/render";
import { server } from "../../test/server";
import { LeadEstimateWorkspace } from "./LeadEstimateWorkspace";
import type { ConfiguredEstimateLine, ConfiguredEstimateLineInput, EstimateDraft, EstimateDraftSaveInput } from "./leadsApi";
import type { EstimationCatalogueMainLine, EstimationRecommendationRule } from "./estimationCatalogueApi";
import { zeroImpactTierPricingFixture } from "./configuredEstimate.test-fixture";

const readMeasuredPlan = vi.hoisted(() => vi.fn());
vi.mock("./readMeasuredPlan", () => ({ readMeasuredPlan }));

vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({
  user: { id: "sales", role: "estimator_sales" }, status: "authenticated", reviewSession: { id: "sales-session" },
  authorization: authorizationFor("estimator_sales", ["estimation.estimate.save", "estimation.estimate.submit", "estimation.estimate.send_client",
    "estimation.lead_floor_plan.read", "estimation.lead_floor_plan.manage"])
}) }));

const room = { id: "living", label: "Living room", typeId: "living", sqft: 120, width: 12, length: 10, height: 8, openings: [] };
const tier = { modeTier: "signature", pricingMode: "sub_vendor" } as const;
const fingerprint = "a".repeat(64);
const jobId = "de64b015-753e-4111-9de1-90a628735dc9";
const area = { id: "sqft", name: "sq ft", code: "SQFT", decimalScale: 2 };
const count = { id: "each", name: "each", code: "NOS", decimalScale: 0 };

function source(id: string, name: string, rate: number, uom = area): EstimationCatalogueMainLine {
  const rates = { pmc: null, sub_vendor: rate, in_house: null };
  return {
    id, name, mainLineId: id, itemType: "main_line", basketId: "finishes", subBasketId: "ceiling", displayOrder: 1,
    revisionId: "revision-" + id, itemStatus: "active", revisionStatus: "active", itemVersion: 1, revisionVersion: 1,
    hasConfiguredBasePrice: true, clientVisible: true, showByDefault: true, applicableTiers: ["signature"],
    uom, modeBaseRatesPaise: rates, tierPricing: zeroImpactTierPricingFixture(rates)
  };
}
const sources = [source("lamp", "Lamp fitting", 10000, count), { ...source("paint", "Ceiling paint", 3000), applicableRoomCategories: ["kitchen", "living"] as const }, source("base", "Base coat", 1000)];
const candidates: EstimateDraftEligibility["candidates"] = sources.map(item => ({
  mainLineId: item.mainLineId, revisionId: item.revisionId, basketId: item.basketId, subBasketId: item.subBasketId,
  name: item.name, unit: item.uom.name, decimalScale: item.uom.decimalScale, dimensionsMandatory: false, choices: [tier], roomIds: [room.id]
}));
const eligibility: EstimateDraftEligibility = { candidates, manualAvailable: 3, manualUnavailable: 0, eligibleCount: 3, excluded: [], fingerprint };
const fields = { requirements: "", designBrief: "", inclusions: "", exclusions: "", preferences: "", constraints: "", notes: "" };
const brief: EstimateBrief = {
  ...fields, requirements: "Paint ceiling", estimateId: "estimate", estimateVersion: 4, version: 1,
  rooms: [{ ...fields, roomId: room.id, roomName: room.label, typeId: room.typeId, designBrief: "White paint" }],
  updatedAt: "2026-12-01T10:00:00Z", updatedBy: "Sales", floorPlan: null, scopeFingerprint: fingerprint,
  budgetBand: null, budgetMin: 4500, budgetMax: 5000, tiers: ["signature"], clientRequests: []
};
const preview: ClaudeDraftPreview = {
  available: true, planAvailable: false, fingerprint,
  inputs: {
    rooms: [{ roomId: room.id, type: room.typeId, measurements: { length: 10, width: 12, height: 8, openings: [] },
      brief: { designBrief: "White paint" } }], brief: { requirements: "Paint ceiling" },
    budgetBand: null, budgetMin: 4500, budgetMax: 5000, tiers: ["signature"], candidates
  }
};
const result: ClaudeDraftOutput = {
  suggestions: [
    { ...tier, roomId: room.id, mainLineId: "paint", quantity: 120, basis: "ceiling", unit: "sq ft", rationale: "Measured ceiling coverage" },
    { ...tier, roomId: room.id, mainLineId: "lamp", quantity: null, basis: "manual", unit: "each", rationale: "Check fixture count" }
  ], unknowns: []
};
const required: EstimationRecommendationRule = {
  id: "paint-base", requirement: "must", reason: "Prepare the ceiling surface.", targetKind: "main_line",
  targetBasketId: "finishes", targetSubBasketId: "ceiling", targetMainLineId: "base", targetRevisionId: "revision-base",
  targetItemVersion: 1, targetRevisionVersion: 1, available: true, completionRequired: false
};

function persisted(line: ConfiguredEstimateLineInput, catalogue = sources): ConfiguredEstimateLine {
  const item = catalogue.find(source => source.id === line.mainLineId)!;
  const ratePaise = item.modeBaseRatesPaise!.sub_vendor!;
  const amountPaise = Math.round(ratePaise * line.quantity);
  return {
    ...line, id: "saved-" + item.id, itemType: "main_line", mainLineName: item.name, mainBasketName: "Finishes", subBasketName: "Ceiling",
    uomName: item.uom.name, uomDecimalScale: item.uom.decimalScale, uomCode: item.uom.code, unit: item.uom.name,
    sourceItemStatus: "active", sourceRevisionStatus: "active", sourceItemVersion: 1, sourceRevisionVersion: 1,
    ratePaise, rate: ratePaise / 100, amountPaise, amount: amountPaise / 100, specification: null
  };
}

const plan = { fileName: "measured.pdf", mimeType: "application/pdf", sizeBytes: 4, uploadedAt: "2026-12-19T12:00:00Z" };

function mockSalesApi({ measured = false, blank = false, unsaved = false, attached = false, catalogue = sources } = {}) {
  let floorPlan: typeof plan | null = attached ? plan : null;
  const downloads: string[] = [];
  let estimate: EstimateDraft = {
    id: "estimate", version: 4, status: "draft", propertyType: "2BHK", rooms: [room], scopes: [], selectedMainBasketIds: ["finishes"],
    selectedMainBasketClassifications: [{ mainBasketId: "finishes", classification: "standard" }],
    subtotal: 200, gst: 36, total: 236, subtotalPaise: 20000, gstPaise: 3600, roundOffPaise: 0, totalPaise: 23600, approvalRequired: false,
    lineItems: [persisted({ ...tier, source: "configuration", catalogueId: "lamp", mainBasketId: "finishes",
      subBasketId: "ceiling", mainLineId: "lamp", roomId: room.id, roomName: room.label, quantity: 2, quantityBasis: "manual",
      included: true, itemVersion: 1, revisionVersion: 1, revisionId: "revision-lamp", uomId: count.id, classification: "standard",
      customizationType: "standard", ratePaise: 10000, rateSource: "configuration" })]
  };
  if (blank) estimate = { ...estimate, rooms: [], selectedMainBasketIds: [], selectedMainBasketClassifications: [],
    lineItems: [], subtotal: 0, total: 0, gst: 0, subtotalPaise: 0, gstPaise: 0, totalPaise: 0 };
  if (measured) {
    estimate.lineItems.push(persisted({ ...tier, source: "configuration", catalogueId: "base", mainBasketId: "finishes",
      subBasketId: "ceiling", mainLineId: "base", roomId: room.id, roomName: room.label, quantity: 120, quantityBasis: "ceiling",
      included: true, itemVersion: 1, revisionVersion: 1, revisionId: "revision-base", uomId: area.id, classification: "standard",
      customizationType: "standard", ratePaise: 1000, rateSource: "configuration" }));
    estimate = { ...estimate, subtotal: 1400, gst: 252, total: 1652, subtotalPaise: 140000, gstPaise: 25200, totalPaise: 165200 };
  }
  const writes: EstimateDraftSaveInput[] = [], generations: unknown[] = [], validations: unknown[] = [];
  const readRules = new Set<string>();
  const lead = "/api/v1/leads/home", path = "/api/v1/estimates/estimate", jobs = path + "/claude-drafts";
  server.use(
    http.get(lead, () => HttpResponse.json({ data: { id: "home", ownerId: "sales", clientName: "Test owner", projectName: "Test home",
      propertyType: "2BHK", stage: "estimate_in_progress", location: "Pune", budgetMin: 4500, budgetMax: 5000, floorPlan } })),
    http.get(lead + "/floor-plan", ({ request }) => {
      downloads.push(request.url);
      return new HttpResponse("%PDF", { headers: { "Content-Type": plan.mimeType } });
    }),
    http.put(lead + "/floor-plan", ({ request }) => {
      if (!request.headers.get("content-type")?.includes("multipart/form-data")) return new HttpResponse(null, { status: 400 });
      floorPlan = plan;
      return HttpResponse.json({ data: { floorPlan } });
    }),
    http.get(lead + "/estimate", () => HttpResponse.json({ data: unsaved && !writes.length ? null : estimate })),
    http.get(path + "/revisions", () => HttpResponse.json({ data: { items: [], pagination: { limit: 20, nextCursor: null } } })),
    http.get("/api/v1/estimate-item-reviews/estimates/estimate", () =>
      HttpResponse.json({ data: { items: [], total: 0, estimateVersion: estimate.version } })),
    http.get(path + "/brief", () => HttpResponse.json({ data: { ...brief, floorPlan, estimateVersion: estimate.version } })),
    http.get(path + "/draft-eligibility", () => HttpResponse.json({ data: eligibility })),
    http.get("/api/v1/estimation/catalogue", () => HttpResponse.json({ data: {
      items: [{ id: "finishes", name: "Finishes", displayOrder: 1, subBaskets: [
        { id: "ceiling", basketId: "finishes", name: "Ceiling", displayOrder: 1, mainLines: catalogue }
      ] }], pagination: { offset: 0, limit: 100, hasMore: false, total: 1 }, ineligibleLineCount: 0
    } })),
    http.get("/api/v1/estimation/catalogue/recommendations", ({ request }) => {
      const ids = new URL(request.url).searchParams.get("mainLineIds")!.split(",");
      return HttpResponse.json({ data: { sources: ids.map(mainLineId => {
        readRules.add(mainLineId);
        return { mainLineId, available: true, itemVersion: 1, revisionVersion: 1, revisionId: "revision-" + mainLineId,
          rules: mainLineId === "paint" ? [required] : [], guidance: [] };
      }) } });
    }),
    http.get(jobs + "/preview", () => HttpResponse.json({ data: preview })),
    http.post(jobs, async ({ request }) => {
      generations.push(await request.json());
      return HttpResponse.json({ data: { id: jobId, status: "generating", fingerprint } });
    }),
    http.get(jobs + "/" + jobId, () => HttpResponse.json({ data: { id: jobId, status: "ready", fingerprint, result } })),
    http.post(jobs + "/" + jobId + "/validate", async ({ request }) => {
      validations.push(await request.json());
      return HttpResponse.json({ data: { valid: true } });
    }),
    http.put(lead + "/estimate", async ({ request }) => {
      const input = await request.json() as EstimateDraftSaveInput;
      writes.push(input);
      const lineItems = input.lineItems.map(row => {
        if (row.source !== "configuration") throw new Error("Only configured rows are expected");
        return persisted(row, catalogue);
      });
      const subtotalPaise = lineItems.reduce((sum, row) => sum + row.amountPaise!, 0);
      const gstPaise = Math.round(subtotalPaise * 0.18);
      const totalPaise = Math.round((subtotalPaise + gstPaise) / 100) * 100;
      estimate = { ...estimate, version: estimate.version! + 1, rooms: input.rooms, lineItems,
        selectedMainBasketIds: input.selectedMainBasketIds, selectedMainBasketClassifications: input.selectedMainBasketClassifications,
        subtotalPaise, gstPaise, roundOffPaise: totalPaise - subtotalPaise - gstPaise, totalPaise,
        subtotal: subtotalPaise / 100, gst: gstPaise / 100, total: totalPaise / 100 };
      return HttpResponse.json({ data: estimate });
    })
  );
  return { writes, generations, validations, readRules, downloads };
}

function openWorkspace(reviewFloorPlan?: { leadId: string; uploadedAt: string }) {
  return renderWithQuery(<MemoryRouter initialEntries={[{
    pathname: "/estimator-sales/leads/home/estimate", state: reviewFloorPlan ? { reviewFloorPlan } : null
  }]}>
    <Routes><Route path="/estimator-sales/leads/:leadId/estimate" element={<LeadEstimateWorkspace />} /></Routes>
  </MemoryRouter>);
}

it("returns focus to the empty search action on cancellation without adding work", async () => {
  const { writes } = mockSalesApi();
  const user = userEvent.setup();
  openWorkspace();
  const search = await screen.findByRole("searchbox", { name: "Search estimate items" });
  fireEvent.change(search, { target: { value: "Brass trim" } });
  const trigger = await screen.findByRole("button", { name: "Request missing item" });
  trigger.focus();
  await user.keyboard("{Enter}");
  const form = within(await screen.findByRole("form", { name: "Request missing item" }));
  expect(form.getByLabelText("Requested work")).toHaveValue("Brass trim");
  expect(form.getByLabelText("Requested work")).toHaveFocus();
  await user.click(form.getByRole("button", { name: "Cancel" }));
  expect(trigger).toHaveFocus();
  expect(search).toHaveValue("Brass trim");
  expect(writes).toHaveLength(0);
});

it("opens the measured rooms with counted furniture, edits and restores an unpriced Sales draft", async () => {
  const { writes, generations } = mockSalesApi({ blank: true, unsaved: true, catalogue: [] });
  const dimensions = [
    { label: "BED ROOM-1", length: 9.708333, width: 10.5, furniture: [{ kind: "bed", quantity: 1 }] },
    { label: "LIVING", length: 9.166667, width: 10.375, furniture: [{ kind: "sofa", quantity: 1 }, { kind: "coffeeTable", quantity: 1 }] },
    { label: "DINING", length: 12.5, width: 8.375, furniture: [{ kind: "diningTable", quantity: 1 }, { kind: "chair", quantity: 4 }] },
    { label: "M.BED ROOM", length: 11.333333, width: 12, furniture: [{ kind: "bed", quantity: 1 }] },
    { label: "KITCHEN", length: 7.541667, width: 12 }
  ].map(row => ({ ...row, page: 1, source: row.length + " × " + row.width }));
  readMeasuredPlan.mockReset().mockResolvedValue({ dimensions });
  const user = userEvent.setup();
  const workspace = openWorkspace();
  await user.click(await screen.findByText("Documents and brief"));
  await user.upload(await screen.findByLabelText("Floor plan file"), new File(["%PDF"], plan.fileName, { type: plan.mimeType }));
  const qty = (label: string) => screen.findByRole("spinbutton", { name: "Quantity (pieces) for " + label });
  const selectRoom = async (room: string) => user.click(await screen.findByRole("button", { name: new RegExp("^" + room + " .*sqft") }));
  expect(await qty("Bed in Bedroom 2")).toHaveValue(1);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByText(/9 unpriced furniture pieces/)).toBeVisible();
  await selectRoom("Bedroom 1");
  expect(await qty("Bed in Bedroom 1")).toHaveValue(1);
  await selectRoom("Living");
  expect(await qty("Sofa in Living & Dining")).toHaveValue(1);
  expect(await qty("Coffee table in Living & Dining")).toHaveValue(1);
  await user.click(screen.getByRole("button", { name: "Remove Coffee table in Living & Dining" }));
  await selectRoom("Kitchen");
  expect(screen.queryByRole("heading", { name: "Furniture from floor plan" })).toBeNull();
  await selectRoom("Dining");
  expect(await qty("Dining table in Dining")).toHaveValue(1);
  expect(await qty("Chair in Dining")).toHaveValue(4);
  fireEvent.change(await qty("Chair in Dining"), { target: { value: "3" } });
  expect(screen.getByText(/7 unpriced furniture pieces/)).toBeVisible();
  expect(writes).toHaveLength(0);
  const save = screen.getByRole("button", { name: "Save draft" });
  await waitFor(() => expect(save).toBeEnabled());
  await user.click(save);
  expect(await screen.findByText("Estimate draft saved.")).toBeVisible();
  expect(writes[0].lineItems).toEqual([]);
  expect(writes[0].rooms[2]).toMatchObject({ planFurniture: { uploadedAt: plan.uploadedAt,
    items: [{ kind: "diningTable", detected: 1, quantity: 1 }, { kind: "chair", detected: 4, quantity: 3 }] } });
  workspace.unmount();
  // Lead details (with the plan timestamp) can resolve after the saved estimate.
  server.use(http.get("/api/v1/leads/home", async () => {
    await delay(100);
    return HttpResponse.json({ data: { id: "home", ownerId: "sales", clientName: "Test owner", projectName: "Test home",
      propertyType: "2BHK", stage: "estimate_in_progress", location: "Pune", floorPlan: plan } });
  }));
  openWorkspace();
  expect(await qty("Bed in Bedroom 2")).toHaveValue(1);
  await user.click(screen.getByText("Documents and brief"));
  await user.click(await screen.findByRole("button", { name: "Read measurements" }));
  await waitFor(() => expect(readMeasuredPlan).toHaveBeenCalledTimes(2));
  await selectRoom("Living");
  expect(await qty("Coffee table in Living & Dining")).toHaveValue(0);
  await selectRoom("Dining");
  expect(await qty("Chair in Dining")).toHaveValue(3);
  await user.click(screen.getByRole("button", { name: "Draft request for Chair in Dining" }));
  const form = within(await screen.findByRole("form", { name: "Request missing item" }));
  expect(form.getByLabelText("Requested work")).toHaveValue("Chair");
  expect(form.getByLabelText("Quantity (optional)")).toHaveValue(3);
  expect(writes).toHaveLength(1);
  expect(generations).toHaveLength(0);
});

it("keeps local furniture edits until Sales refreshes a replaced plan", async () => {
  const { writes } = mockSalesApi({ blank: true, unsaved: true, attached: true, catalogue: [] });
  readMeasuredPlan.mockReset().mockResolvedValue({ dimensions: [
    { label: "Living", length: 8, width: 12, page: 1, source: "8 × 12 ft", furniture: [{ kind: "sofa", quantity: 1 }] }
  ] });
  const user = userEvent.setup();
  openWorkspace();
  const sofa = () => screen.queryByRole("spinbutton", { name: /Quantity.*Sofa in Living/ });
  await waitFor(() => expect(sofa()).toHaveValue(1));
  fireEvent.change(sofa()!, { target: { value: "2" } });
  server.use(
    http.put("/api/v1/leads/home/estimate", () => HttpResponse.json({
      error: { code: "STALE_FLOOR_PLAN", message: "Plan changed." }
    }, { status: 409 })),
    http.get("/api/v1/leads/home", () => HttpResponse.json({ data: { id: "home", ownerId: "sales", clientName: "Test owner",
      propertyType: "2BHK", stage: "estimate_in_progress", location: "Pune", floorPlan: null } }))
  );
  await user.click(screen.getByRole("button", { name: "Save draft" }));
  const refresh = await screen.findByRole("button", { name: "Refresh floor plan" });
  expect(sofa()).toHaveValue(2);
  await user.click(refresh);
  await waitFor(() => expect(sofa()).toBeNull());
  expect(writes).toHaveLength(0);
});

it("uses matched per-piece furniture in the existing priced rows and keeps edited counts when reading again", async () => {
  const { writes } = mockSalesApi({ blank: true, unsaved: true, attached: true,
    catalogue: [{ ...source("chair", "Chair", 30000, count), applicableRoomCategories: ["living"] },
      source("light", "Lights Supply and Installation", 500)] });
  readMeasuredPlan.mockReset().mockResolvedValue({ dimensions: [
    { label: "DINING", length: 12, width: 10, page: 1, source: "12 × 10 ft",
      furniture: [{ kind: "chair", quantity: 4 }, { kind: "diningTable", quantity: 1 }] }
  ] });
  const user = userEvent.setup();
  openWorkspace();
  const chair = () => screen.findByRole("spinbutton", { name: /Quantity.*Chair in Dining/ });
  expect(await chair()).toHaveValue(4);
  expect(screen.getByRole("spinbutton", { name: "Quantity (pieces) for Dining table in Dining" })).toHaveValue(1);
  fireEvent.change(await chair(), { target: { value: "6" } });
  await user.click(screen.getByText("Documents and brief"));
  await user.click(await screen.findByRole("button", { name: "Read measurements" }));
  await waitFor(() => expect(readMeasuredPlan).toHaveBeenCalledTimes(2));
  expect(await chair()).toHaveValue(6);
  const save = screen.getByRole("button", { name: "Save draft" });
  await waitFor(() => expect(save).toBeEnabled());
  await user.click(save);
  expect(await screen.findByText("Estimate draft saved.")).toBeVisible();
  expect(writes[0].lineItems).toMatchObject([{ mainLineId: "chair", quantityBasis: "manual", quantity: 6, included: true }]);
});

it("uses each configured room assignment for measured work alongside furniture and keeps unrestricted work optional", async () => {
  const pop = { ...source("pop", "POP false ceiling", 2000), applicableRoomCategories: ["kitchen"] as const };
  const lighting = { ...source("lights", "Lights Supply and Installation", 500), applicableRoomCategories: ["living", "bedroom"] as const };
  const { writes } = mockSalesApi({ blank: true, unsaved: true, attached: true, catalogue: [pop, lighting,
    source("floor", "Floor tiles", 600), { ...source("bed", "Bed", 50000, count), applicableRoomCategories: ["bedroom"] }] });
  readMeasuredPlan.mockReset().mockResolvedValue({ dimensions: [
    { label: "Living", length: 10, width: 10, furniture: [{ kind: "sofa", quantity: 1 }] },
    { label: "M.BED ROOM", length: 12, width: 11, furniture: [{ kind: "bed", quantity: 1 }] },
    { label: "BED ROOM-1", length: 11, width: 9, furniture: [{ kind: "bed", quantity: 1 }] },
    { label: "Kitchen", length: 12, width: 8 },
    { label: "TOILET", length: 6, width: 4 }
  ].map(row => ({ ...row, page: 1, source: row.length + " × " + row.width })) });
  const user = userEvent.setup();
  openWorkspace();
  expect(await screen.findByRole("spinbutton", { name: /Quantity.*Sofa in Living/ })).toHaveValue(1);
  expect(await screen.findByRole("spinbutton", { name: /Quantity.*Lights Supply and Installation in Living/ })).toHaveValue(100);
  expect(screen.queryByRole("checkbox", { name: /Include POP/ })).toBeNull();
  await user.click(screen.getByRole("button", { name: /^Bedroom 1 .*sqft/ }));
  expect(await screen.findByRole("spinbutton", { name: /Quantity.*Bed in Bedroom 1/ })).toHaveValue(1);
  expect(screen.getByRole("spinbutton", { name: /Quantity.*Lights Supply and Installation in Bedroom 1/ })).toHaveValue(132);
  await user.click(screen.getByRole("button", { name: /^Bedroom 2 .*sqft/ }));
  expect(await screen.findByRole("spinbutton", { name: /Quantity.*Lights Supply and Installation in Bedroom 2/ })).toHaveValue(99);
  await user.click(screen.getByRole("button", { name: /^Kitchen .*sqft/ }));
  expect(await screen.findByRole("spinbutton", { name: /Quantity.*POP false ceiling in Kitchen/ })).toHaveValue(96);
  expect(screen.queryByRole("checkbox", { name: /Include Lights Supply/ })).toBeNull();
  await user.click(screen.getByRole("button", { name: /^Toilet .*sqft/ }));
  expect(screen.queryByRole("checkbox", { name: /Include (POP|Lights Supply|Bed)/ })).toBeNull();
  const save = screen.getByRole("button", { name: "Save draft" });
  await waitFor(() => expect(save).toBeEnabled());
  await user.click(save);
  expect(await screen.findByText("Estimate draft saved.")).toBeVisible();
  expect(writes[0].lineItems).toHaveLength(6);
  expect(writes[0].lineItems.some(line => line.catalogueId === "floor")).toBe(false);
});

it("uses one observed piece only once when Sales selects a configured variant", async () => {
  mockSalesApi({ blank: true, unsaved: true, attached: true, catalogue: [
    { ...source("king", "King bed", 18000, count), applicableRoomCategories: ["bedroom"] },
    { ...source("queen", "Queen bed", 14000, count), applicableRoomCategories: ["bedroom"] }
  ] });
  readMeasuredPlan.mockReset().mockResolvedValue({ dimensions: [
    { label: "Bedroom 1", length: 12, width: 10, page: 1, source: "12 × 10 ft", furniture: [{ kind: "bed", quantity: 1 }] }
  ] });
  const user = userEvent.setup();
  openWorkspace();
  const queen = () => screen.findByRole("spinbutton", { name: /Quantity.*Queen bed in Bedroom 1/ });
  expect(await queen()).toHaveValue(1);
  await user.click(screen.getByRole("checkbox", { name: /Include King bed in Bedroom 1/ }));
  expect(screen.getByRole("spinbutton", { name: /Quantity.*King bed in Bedroom 1/ })).toHaveValue(1);
  expect(await queen()).toHaveValue(null);
  expect(screen.queryByText("Furniture from floor plan")).toBeNull();
});

it("previews configured room items in the old editor and accepts a quantity before inclusion", async () => {
  const { writes } = mockSalesApi({ blank: true, unsaved: true, attached: true, catalogue: [
    { ...source("shelf", "Oak shelf", 800, count), showByDefault: false, applicableRoomCategories: ["living"] },
    { ...source("vanity", "Vanity", 3000, count), applicableRoomCategories: ["bathroom"] },
    { ...source("extra", "Unrestricted", 600, count), applicableRoomCategories: [] }
  ] });
  readMeasuredPlan.mockReset().mockResolvedValue({ dimensions: [
    { label: "Living", length: 11, width: 8, page: 1, source: "11 × 8 ft" }
  ] });
  const user = userEvent.setup();
  openWorkspace();
  const quantity = () => screen.findByRole("spinbutton", { name: /Quantity.*Oak shelf in Living/ });
  const include = () => screen.getByRole("checkbox", { name: /Include Oak shelf in Living/ });
  expect(await quantity()).toHaveValue(null);
  expect(include()).not.toBeChecked();
  expect(screen.queryByRole("checkbox", { name: /Include (Vanity|Unrestricted)/ })).toBeNull();
  fireEvent.change(await quantity(), { target: { value: "3" } });
  expect(await quantity()).toHaveValue(3);
  expect(include()).not.toBeChecked();
  expect(screen.queryByRole("checkbox", { name: /Include Unrestricted/ })).toBeNull();
  await user.click(include());
  expect(include()).toBeChecked();
  expect(screen.queryByRole("checkbox", { name: /Include Unrestricted/ })).toBeNull();
  expect(await quantity()).toHaveValue(3);
  const save = screen.getByRole("button", { name: "Save draft" });
  await waitFor(() => expect(save).toBeEnabled());
  await user.click(save);
  expect(await screen.findByText("Estimate draft saved.")).toBeVisible();
  expect(screen.queryByRole("checkbox", { name: /Include Unrestricted/ })).toBeNull();
  expect(writes[0].lineItems).toMatchObject([{ mainLineId: "shelf", quantity: 3, included: true }]);
  expect(writes[0].selectedMainBasketIds).toEqual(["finishes"]);
});

it("opens the existing quantity editor directly with all nine plan rooms ahead of the approval list", async () => {
  const { writes, generations } = mockSalesApi({ blank: true, unsaved: true, attached: true });
  const dimensions = [
    ["BED ROOM-1", 9.708333, 10.5], ["LIVING", 9.166667, 10.375], ["TOILET", 6.333333, 4],
    ["DINING", 12.5, 8.375], ["TOILET", 6.333333, 4], ["M.BED ROOM", 11.333333, 12],
    ["KITCHEN", 7.541667, 12], ["BALCONY", 12.75, 5], ["UTILITY", 9.125, 5]
  ].map(([label, length, width]) => ({ label, length, width, page: 1, source: length + " × " + width }));
  readMeasuredPlan.mockReset().mockResolvedValue({ dimensions });
  const measured = { ...area, decimalScale: 1 };
  const lighting = { ...source("light", "Lights Supply and Installation", 500, measured), itemType: "temporary", applicableRoomCategories: ["living", "bedroom", "bathroom", "kitchen", "balcony"] };
  const painting = { ...source("finish", "False Ceiling Painting in Royal Emulsion", 700, measured), itemType: "temporary" };
  const pop = { ...source("pop", "POP false ceiling", 2000, measured), applicableRoomCategories: ["kitchen"] };
  server.use(http.get("/api/v1/estimation/catalogue", () => HttpResponse.json({ data: {
    items: [{ id: "finishes", name: "Finishes", displayOrder: 1, subBaskets: [
      { id: "ceiling", basketId: "finishes", name: "Ceiling", displayOrder: 1, mainLines: [pop], temporaryItems: [lighting, painting] }
    ] }], pagination: { offset: 0, limit: 100, hasMore: false, total: 1 }, ineligibleLineCount: 0
  } })));
  const user = userEvent.setup();
  openWorkspace();
  expect(await screen.findByText(/9 selected line items across 9 rooms/)).toBeVisible();
  const quantity = await screen.findByRole("spinbutton", { name: /Quantity.*Lights Supply and Installation in Bedroom 2/ });
  expect(quantity).toHaveValue(101.9);
  expect(quantity).toBeEnabled();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByText("Edit room measurements").closest("details")).not.toHaveAttribute("open");
  const editor = quantity.closest(".estimate-workspace__builder-area")!;
  const prices = screen.getByRole("region", { name: "Estimate item reviews" });
  expect(editor).not.toContainElement(prices);
  expect(editor.compareDocumentPosition(prices) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(editor).not.toContainElement(screen.getByText("Other measured work · Bedroom 2"));
  await user.click(screen.getByRole("button", { name: /^Toilet 2 .*sqft/ }));
  expect(await screen.findByRole("spinbutton", { name: /Quantity.*Lights Supply and Installation in Toilet 2/ })).toHaveValue(25.3);
  await user.click(screen.getByRole("button", { name: /^Kitchen .*sqft/ }));
  expect(await screen.findByRole("spinbutton", { name: /Quantity.*POP false ceiling in Kitchen/ })).toHaveValue(90.5);
  await user.click(screen.getByRole("button", { name: /^Bedroom 2 .*sqft/ }));
  await user.click(screen.getByText("Edit room measurements"));
  fireEvent.change(screen.getByLabelText("Bedroom 2 height (ft)"), { target: { value: "10" } });
  await user.click(screen.getByText("Edit room measurements"));
  await user.click(screen.getByText("Other measured work · Bedroom 2"));
  expect(screen.getByRole("button", { name: "Draft request for Wall painting in Bedroom 2" })).toBeEnabled();
  await user.click(screen.getByRole("button", { name: "Draft request for Flooring in Bedroom 2" }));
  const form = within(await screen.findByRole("form", { name: "Request missing item" }));
  expect(form.getByLabelText("Quantity (optional)")).toHaveValue(101.937);
  expect(writes).toHaveLength(0);
  expect(generations).toHaveLength(0);
});

it.each(["new", "empty", "requested"])("opens the builder once on attachment entry (%s), with explicit room review still available", async entry => {
  const { writes, generations, downloads } = mockSalesApi({ attached: true, blank: entry !== "requested", unsaved: entry === "new" });
  readMeasuredPlan.mockReset().mockResolvedValue({
    dimensions: [{ label: "Kitchen", length: 7.541667, width: 12, page: 1, source: "7 ft 6 1/2 in x 12 ft" }]
  });
  const user = userEvent.setup();
  openWorkspace(entry === "requested" ? { leadId: "home", uploadedAt: plan.uploadedAt } : undefined);
  expect(await screen.findByRole("spinbutton", { name: /Quantity.*Ceiling paint in Kitchen/ })).toHaveValue(90.5);
  expect(await screen.findByRole("spinbutton", { name: /Quantity.*Base coat in Kitchen/ })).toHaveValue(90.5);
  expect(downloads).toHaveLength(1);
  expect(readMeasuredPlan.mock.calls[0][0]).toMatchObject({ name: plan.fileName, type: plan.mimeType, size: 4 });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByText("Documents and brief").closest("details")).not.toHaveAttribute("open");
  await user.click(screen.getByText("Documents and brief"));
  expect(readMeasuredPlan).toHaveBeenCalledOnce();
  expect(writes).toHaveLength(0);
  expect(generations).toHaveLength(0);
  await user.click(screen.getByRole("button", { name: "Review room matches" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Review floor plan measurements" }));
  expect(await dialog.findByText("1 of 1 rooms · 0 new items")).toBeVisible();
  await user.click(dialog.getByRole("button", { name: "Cancel" }));
  expect(screen.getByText("Documents and brief").closest("details")).toHaveAttribute("open");
  expect(downloads).toHaveLength(2);
  expect(writes).toHaveLength(0);
});

it.each([true, false])("requires a fresh selection if the requested attachment changed or disappeared (attached %s)", async attached => {
  const { downloads } = mockSalesApi({ attached, blank: true });
  readMeasuredPlan.mockReset();
  openWorkspace({ leadId: "home", uploadedAt: "2026-12-18T12:00:00Z" });
  expect(await screen.findByText(/attached plan changed/i)).toBeVisible();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(readMeasuredPlan).not.toHaveBeenCalled();
  expect(downloads).toHaveLength(0);
});

it.each([undefined, "different-lead"])("leaves an existing estimate alone without a matching request (%s)", async id => {
  const { downloads } = mockSalesApi({ attached: true });
  readMeasuredPlan.mockReset();
  openWorkspace(id ? { leadId: id, uploadedAt: plan.uploadedAt } : undefined);
  expect(await screen.findByRole("spinbutton", { name: /Quantity.*Lamp fitting/ })).toHaveValue(2);
  await userEvent.setup().click(screen.getByText("Documents and brief"));
  expect(await screen.findByRole("button", { name: "Read measurements" })).toBeEnabled();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(downloads).toHaveLength(0);
});

it.each(["new", "empty draft"])("adds measured items and required work, saves and reopens without duplicates (%s)", async state => {
  const { writes, generations } = mockSalesApi({ blank: true, unsaved: state === "new" });
  readMeasuredPlan.mockReset().mockResolvedValue({
    dimensions: [{ label: "Kitchen", length: 7.541667, width: 12, page: 1, source: "7 ft 6 1/2 in x 12 ft" }]
  });
  const user = userEvent.setup();
  const workspace = openWorkspace();
  await user.click(await screen.findByText("Documents and brief"));
  await user.upload(await screen.findByLabelText("Floor plan file"), new File(["%PDF"], plan.fileName, { type: plan.mimeType }));
  expect(await screen.findByRole("spinbutton", { name: /Quantity.*Ceiling paint in Kitchen/ })).toHaveValue(90.5);
  expect(screen.queryByRole("dialog")).toBeNull();
  await user.click(screen.getByText("Edit room measurements"));
  fireEvent.change(screen.getByLabelText("Kitchen length (ft)"), { target: { value: "8" } });
  await user.click(screen.getByText("Edit room measurements"));
  const verify = async () => {
    expect(await screen.findByRole("spinbutton", { name: /Quantity.*Ceiling paint in Kitchen/ })).toHaveValue(96);
    expect(await screen.findByRole("checkbox", { name: /Include Base coat.*required by Ceiling paint/ })).toBeChecked();
    expect(screen.getByRole("spinbutton", { name: /Quantity.*Base coat in Kitchen/ })).toHaveValue(96);
  };
  await verify();
  expect(writes).toHaveLength(0);
  expect(generations).toHaveLength(0);
  const save = screen.getByRole("button", { name: "Save draft" });
  await waitFor(() => expect(save).toBeEnabled());
  await user.click(save);
  expect(await screen.findByText("Estimate draft saved.")).toBeVisible();
  expect(writes).toHaveLength(1);
  const saved = writes[0];
  expect(saved.selectedMainBasketIds).toEqual(["finishes"]);
  expect(saved.rooms).toMatchObject([{ typeId: "kitchen", length: 8, width: 12, sqft: 96 }]);
  expect(saved.lineItems).toHaveLength(2);
  expect(saved.lineItems).toEqual(expect.arrayContaining([
    expect.objectContaining({ mainLineId: "paint", roomId: saved.rooms[0].id, quantityBasis: "ceiling", quantity: 96, included: true }),
    expect.objectContaining({ mainLineId: "base", roomId: saved.rooms[0].id, quantityBasis: "parent", quantityParentId: "paint", quantity: 96, included: true })
  ]));
  workspace.unmount();
  openWorkspace();
  await verify();
  await user.click(screen.getByText("Documents and brief"));
  await user.upload(await screen.findByLabelText("Floor plan file"), new File(["%PDF"], plan.fileName, { type: plan.mimeType }));
  expect(await screen.findByText(/1 of 1 rooms · 0 new items/)).toBeVisible();
  expect(screen.queryByRole("checkbox", { name: "Add Ceiling paint in Kitchen" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Apply measurements" }));
  await waitFor(() => expect(screen.getByRole("spinbutton", { name: /Quantity.*Ceiling paint in Kitchen/ })).toHaveValue(90.5));
  expect(screen.getByRole("spinbutton", { name: /Quantity.*Base coat in Kitchen/ })).toHaveValue(90.5);
  expect(writes).toHaveLength(1);
});

it.each(["Estimate Builder", "Setup"])("reviews a plan uploaded from %s and saves only confirmed quantities", async from => {
  const { writes, generations } = mockSalesApi({ measured: true });
  readMeasuredPlan.mockReset().mockResolvedValue({
    dimensions: [{ label: "Living room", length: 15, width: 10, page: 1, source: "15 x 10 ft" }]
  });
  const user = userEvent.setup();
  const workspace = openWorkspace();
  const ceiling = () => screen.getByRole("spinbutton", { name: /Quantity.*Base coat/ });
  const manual = () => screen.getByRole("spinbutton", { name: /Quantity.*Lamp fitting/ });
  expect(await screen.findByRole("spinbutton", { name: /Quantity.*Base coat/ })).toHaveValue(120);
  if (from === "Setup") {
    await user.click(screen.getByRole("button", { name: "Edit baskets" }));
    expect(await screen.findByRole("heading", { name: "Configure estimate" })).toBeVisible();
  }
  await user.click(screen.getByText("Documents and brief"));
  const file = new File(["%PDF"], plan.fileName, { type: plan.mimeType });
  await user.upload(await screen.findByLabelText("Floor plan file"), file);
  expect(await screen.findByRole("heading", { name: "Review floor plan measurements" })).toBeVisible();
  const length = await screen.findByRole("spinbutton", { name: "Living room length (ft) from plan" });
  expect(length).toHaveValue(15);
  expect(readMeasuredPlan).toHaveBeenCalledOnce();
  const apply = screen.getByRole("button", { name: "Apply measurements" });
  fireEvent.change(length, { target: { value: "0" } });
  expect(apply).toBeDisabled();
  fireEvent.change(length, { target: { value: "14" } });
  expect(screen.getByLabelText("Living room length (ft)")).toHaveValue(10);
  await user.click(apply);
  expect(screen.getByRole("button", { name: "Estimate Builder", pressed: true })).toBeVisible();
  expect(screen.getByText("Edit room measurements").closest("details")).not.toHaveAttribute("open");
  expect(ceiling()).toHaveValue(140);
  expect(manual()).toHaveValue(2);
  await user.click(screen.getByText("Edit room measurements"));
  const appliedLength = await screen.findByRole("spinbutton", { name: "Living room length (ft)" });
  expect(appliedLength).toBeVisible();
  expect(appliedLength).toHaveValue(14);
  expect(screen.getByLabelText("Living room width (ft)")).toHaveValue(10);
  expect(screen.getByLabelText("Living room height (ft)")).toHaveValue(8);
  expect(generations).toHaveLength(0);
  expect(writes).toHaveLength(0);
  const save = screen.getByRole("button", { name: "Save draft" });
  await waitFor(() => expect(save).toBeEnabled());
  await user.click(save);
  expect(await screen.findByText("Estimate draft saved.")).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(writes[0].rooms).toMatchObject([{ id: room.id, length: 14, width: 10, height: 8, sqft: 140 }]);
  expect(writes[0].lineItems).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: "saved-base", quantityBasis: "ceiling", quantity: 140 }),
    expect.objectContaining({ id: "saved-lamp", quantityBasis: "manual", quantity: 2 })
  ]));
  workspace.unmount();
  openWorkspace();
  await waitFor(() => expect(ceiling()).toHaveValue(140));
  expect(manual()).toHaveValue(2);
  expect(readMeasuredPlan).toHaveBeenCalledOnce();
});

it.each(["fails", "is removed before the lead refresh"])("ignores a floor-plan upload that %s", async outcome => {
  const { writes } = mockSalesApi();
  // The second response acknowledges the upload while the refreshed lead no longer has a plan.
  server.use(http.put("/api/v1/leads/home/floor-plan", () => outcome === "fails"
    ? HttpResponse.json({ error: { code: "INVALID_FILE", message: "Unreadable file." } }, { status: 400 })
    : HttpResponse.json({ data: { floorPlan: plan } })));
  readMeasuredPlan.mockReset();
  const user = userEvent.setup();
  openWorkspace();
  await user.click(await screen.findByText("Documents and brief"));
  await user.upload(await screen.findByLabelText("Floor plan file"), new File(["%PDF"], plan.fileName, { type: plan.mimeType }));
  if (outcome === "fails") expect(await screen.findByRole("button", { name: "Retry upload" })).toBeVisible();
  else expect(await screen.findByText(/attached plan changed/i)).toBeVisible();
  expect(screen.queryByRole("heading", { name: "Review floor plan measurements" })).toBeNull();
  expect(screen.getByLabelText("Living room length (ft)")).toHaveValue(10);
  expect(readMeasuredPlan).not.toHaveBeenCalled();
  expect(writes).toHaveLength(0);
});

it("keeps unsaved brief text on a round trip through Summary", async () => {
  const { writes, generations } = mockSalesApi();
  const user = userEvent.setup();
  openWorkspace();
  await user.click(await screen.findByText("Documents and brief"));
  const brief = await screen.findByLabelText("Project · Design brief");
  fireEvent.change(brief, { target: { value: "Keep the existing lights" } });
  await user.click(screen.getByRole("button", { name: "Summary" }));
  expect(brief).not.toBeVisible();
  await user.click(screen.getByRole("button", { name: "Estimate Builder" }));
  expect(screen.getByLabelText("Project · Design brief")).toHaveValue("Keep the existing lights");
  expect(screen.getByRole("button", { name: "Save brief" })).toBeEnabled();
  expect(writes).toHaveLength(0);
  expect(generations).toHaveLength(0);
});

it("reviews a generated ceiling finish, preserves manual work, prices required items and reloads the saved selection", async () => {
  const { writes, generations, validations, readRules } = mockSalesApi();
  const user = userEvent.setup();
  const workspace = openWorkspace();
  expect(await screen.findByRole("checkbox", { name: /Include Lamp fitting in/ })).toBeChecked();
  await user.click(screen.getByText("Documents and brief"));
  const review = await screen.findByText("Review draft inputs");
  await waitFor(() => expect(review.closest("button")).toBeEnabled());
  await user.click(review);
  await user.click(await screen.findByText("Generate draft"));
  const panel = within(await screen.findByRole("region", { name: "Review Claude suggestions" }));
  expect(generations).toEqual([{ fingerprint, includePlan: false, idempotencyKey: expect.any(String) }]);
  await waitFor(() => expect(panel.getByLabelText("Quantity for Ceiling paint in Living room")).toBeEnabled());
  expect(panel.getByLabelText("Quantity for Ceiling paint in Living room")).toHaveValue(120);
  expect(panel.getByText(/Rate ₹35.40 · Amount ₹4,248.00/)).toBeVisible();
  fireEvent.change(panel.getByLabelText("Quantity for Lamp fitting in Living room"), { target: { value: "7" } });
  expect(panel.getByText(/Already in this room/)).toBeVisible();
  expect(panel.getByText("Accept all eligible (1)")).toBeVisible();
  fireEvent.change(panel.getByLabelText("Quantity for Ceiling paint in Living room"), { target: { value: "100" } });
  await user.click(panel.getByText("Accept all eligible (1)"));
  expect(readRules).toEqual(new Set(["paint", "base", "lamp"]));
  expect(panel.getByText(/Required work · Living room · Base coat/)).toBeVisible();
  expect(panel.getByText("₹4,956.00")).toBeVisible();
  expect(panel.getByText("Within budget")).toBeVisible();
  expect(writes).toHaveLength(0);
  await user.click(panel.getByText("Apply 1 accepted item"));
  expect(await screen.findByText(/reviewed items added to Builder/)).toBeVisible();
  expect(screen.getByLabelText("Living room length (ft)")).toBeDisabled();
  const selections = [{ ...tier, index: 0, quantity: 100, basis: "manual" }];
  expect(validations).toEqual([{ fingerprint, selections }]);
  expect(writes).toHaveLength(0);
  const checkBuilder = async () => {
    await waitFor(() => expect(screen.getByRole("checkbox", { name: /Include Base coat.*required by Ceiling paint/ })).toBeChecked());
    expect(screen.getByRole("checkbox", { name: /Include Base coat.*required by Ceiling paint/ })).toBeDisabled();
    expect(screen.getByRole("spinbutton", { name: /Quantity.*Lamp fitting/ })).toHaveValue(2);
    expect(screen.getByRole("spinbutton", { name: /Quantity.*Ceiling paint/ })).toHaveValue(100);
    expect(screen.getByRole("spinbutton", { name: /Quantity.*Base coat/ })).toHaveValue(100);
    expect(screen.getByText("₹4,956 total incl. GST")).toBeVisible();
  };
  await checkBuilder();
  await waitFor(() => expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled());
  await user.click(screen.getByRole("button", { name: "Save draft" }));
  expect(await screen.findByText("Estimate draft saved.")).toBeVisible();
  expect(screen.getByLabelText("Living room length (ft)")).toBeEnabled();
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({ expectedVersion: 4, claudeReview: { jobId, fingerprint, selections } });
  expect(writes[0].lineItems).toHaveLength(3);
  expect(writes[0].lineItems).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: "saved-lamp", mainLineId: "lamp", quantity: 2, quantityBasis: "manual", ratePaise: 10000 }),
    expect.objectContaining({ ...tier, roomId: room.id, mainLineId: "paint", included: true, quantity: 100, quantityBasis: "manual", ratePaise: 3000 }),
    expect.objectContaining({ roomId: room.id, mainLineId: "base", included: true, quantity: 100, quantityBasis: "parent",
      recommendationSourceMainLineIds: ["paint"], quantityParentId: "paint", ratePaise: 1000 })
  ]));
  workspace.unmount();
  openWorkspace();
  await checkBuilder();
  await user.click(screen.getByRole("button", { name: "Summary" }));
  const summary = within(screen.getByRole("heading", { name: "Estimate summary" }).closest("section")!);
  expect(summary.getByText("₹4,200")).toBeVisible();
  expect(summary.getByText("₹756")).toBeVisible();
  expect(summary.getAllByText("₹4,956").length).toBeGreaterThan(0);
  expect(writes).toHaveLength(1);
});
