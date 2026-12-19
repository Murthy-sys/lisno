import { useRef, useState } from "react";
import { pmcPricingFixture, withZeroImpactCataloguePolicies, zeroImpactTierPricingFixture } from "./configuredEstimate.test-fixture";
import { selectPickerLine } from "./salesItemPicker.test-fixture";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithQuery } from "../../test/render";
import { server } from "../../test/server";
import { DesignerEstimateChangeDrawer } from "../designer/DesignerEstimateChangeDrawer";
import { LeadEstimateWorkspace } from "./LeadEstimateWorkspace";
import { leadKeys, type ConfiguredEstimateLine, type DesignerPrivateDraft, type EstimateDraft, type EstimateDraftInput, type EstimateDraftSaveInput } from "./leadsApi";
import type { EstimationCatalogue } from "./estimationCatalogueApi";
import type { EstimateRequirementsDetail } from "../client/estimateRequirementsApi";
const authState = vi.hoisted(() => ({ user: { id: "test-staff", role: "designer" }, authorization: { permissions: ["estimation.estimate.save", "estimation.estimate.submit", "estimation.estimate.send_client"] }, reviewSession: { id: "test-session" }, status: "authenticated" }));
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => authState }));
beforeEach(() => { authState.user.role = "designer"; });
vi.mock("./estimateRevisionsApi", async importOriginal => ({
  ...await importOriginal<typeof import("./estimateRevisionsApi")>(),
  getEstimateRevisions: vi.fn(async () => ({ items: [], pagination: { limit: 20, nextCursor: null } }))
}));


vi.mock("../messages", () => ({ ProjectChatNavigation: () => null }));
const estimate: EstimateDraft = {
  id: "estimate-one", projectId: "project-one", version: 7, propertyType: "2BHK", rooms: [{ id: "living", typeId: "living", label: "Living Room", sqft: 100, length: 10, width: 10, icon: "" }], scopes: ["FC"],
  lineItems: [{ id: "line-one", source: "legacy", catalogueId: "FC01", roomName: "Living Room", specification: "Gypsum plain", unit: "sqft", rate: 95, quantity: 200, included: true }],
  subtotal: 19000, gst: 3420, total: 22420, status: "draft", approvalRequired: false, designPlanStatus: "approved",
  estimation: { workflowVersion: 2, phase: "post", status: "draft", requirementsVersion: 3, editClosedAt: null, preApproval: { reviewRoundId: "pre-round", estimateVersion: 2, approvedAt: "2026-10-13T10:00:00Z" }, finalApproval: null, designScopeRevision: 2, approvedDesignScopeRevision: 2, pendingReviewRoundId: null, preparationSnapshotId: null }
};
const requirements: EstimateRequirementsDetail = { projectId: "project-one", requirementsVersion: 3, estimateVersion: 7, phase: "post", editingAllowed: true, editingBlockReason: null, canResolve: true,
  requirements: [], mainBaskets: [], rooms: [], indicativeTotalPaise: 2242000, pricingComplete: true };

function setup(value: EstimateDraft = structuredClone(estimate), requests = structuredClone(requirements), catalogue?: EstimationCatalogue, workspaceProps?: React.ComponentProps<typeof LeadEstimateWorkspace>, showDrawer = false) {
  const state = { estimate: value, requests, privateDrafts: { add: null, edit: null } as Record<DesignerPrivateDraft["mode"], DesignerPrivateDraft | null> }; let queryClient!: QueryClient;
  let saveGate: Promise<void> | undefined;
  let saveFailure: { status: number; commit: boolean } | null = null;
  function Capture() { queryClient = useQueryClient(); return null; }
  const saves: unknown[] = []; const submits: unknown[] = []; const privateSaves: unknown[] = [];
  server.use(
    http.get("/api/v1/leads/lead-one", () => HttpResponse.json({ data: { id: "lead-one", projectId: "project-one", clientName: "Sample client", projectName: "Sample project", location: "Sample city", propertyType: "2BHK", estimationWorkflowVersion: 2 } })),
    http.get("/api/v1/leads/lead-one/estimate", () => HttpResponse.json({ data: state.estimate })),
    http.get("/api/v1/leads/lead-one/estimate/designer-draft", ({ request }) => {
      const mode = new URL(request.url).searchParams.get("mode");
      expect(["add", "edit"]).toContain(mode);
      return HttpResponse.json({ data: state.privateDrafts[mode as DesignerPrivateDraft["mode"]] });
    }),
    http.put("/api/v1/leads/lead-one/estimate/designer-draft", async ({ request }) => {
      const input = await request.json() as Pick<DesignerPrivateDraft, "sourceVersion" | "mode" | "reason" | "input">;
      privateSaves.push(input);
      state.privateDrafts[input.mode] = {
        ...input, id: "private-draft", projectId: "project-one", estimateId: "estimate-one",
        version: (state.privateDrafts[input.mode]?.version ?? 0) + 1, stale: false, updatedAt: "2026-12-05T11:00:00Z"
      };
      return HttpResponse.json({ data: state.privateDrafts[input.mode] });
    }),
    http.delete("/api/v1/leads/lead-one/estimate/designer-draft", async ({ request }) => {
      const { mode, expectedDraftVersion } = await request.json() as { mode: DesignerPrivateDraft["mode"]; expectedDraftVersion: number };
      expect(["add", "edit"]).toContain(mode);
      expect(expectedDraftVersion).toEqual(state.privateDrafts[mode]?.version);
      state.privateDrafts[mode] = null;
      return HttpResponse.json({ data: null });
    }),
    http.get("/api/v1/projects/project-one/estimate-requirements", () => HttpResponse.json({ data: state.requests })),
    http.get("/api/v1/projects/project-one/quotation/revision", () => HttpResponse.json({ data: { estimateId: state.estimate.id, estimateVersion: state.estimate.version, pricedRevision: state.estimate.estimation?.pricedRevision, status: state.estimate.status, phase: state.estimate.estimation?.phase } })),
    http.get("/api/v1/estimation/catalogue", () => HttpResponse.json({ data: { ...withZeroImpactCataloguePolicies(catalogue), pagination: { total: 1, hasMore: false, offset: 0, limit: 100 } } })),
    http.get("/api/v1/estimation/catalogue/recommendations", () => HttpResponse.json({ data: { sources: catalogue?.items.flatMap(basket => [
      ...(basket.directTemporaryItems ?? []), ...basket.subBaskets.flatMap(group => [...group.mainLines, ...(group.temporaryItems ?? [])])
    ]).map(line => ({ mainLineId: line.mainLineId, available: true, revisionId: line.revisionId,
      revisionVersion: line.revisionVersion, itemVersion: line.itemVersion, rules: [], guidance: [] })) ?? [] } })),
    http.put("/api/v1/leads/lead-one/estimate", async ({ request }) => {
      const body = await request.json() as EstimateDraftSaveInput; saves.push(body);
      await saveGate;
      if (saveFailure && !saveFailure.commit) return HttpResponse.json({ error: { code: "SAVE_REJECTED", message: "Review this estimate before saving." } }, { status: saveFailure.status });
      const { designerDraftContext, existingItemRevision: _existingItemRevision, ...draftInput } = body;
      const contextLine = designerDraftContext?.line;
      const lineId = contextLine && ("lineId" in contextLine ? contextLine.lineId : body.lineItems.find(line =>
        line.source === "configuration" && line.roomId === contextLine.roomId && line.mainLineId === contextLine.mainLineId
      ) && `${contextLine.mainLineId}-${contextLine.roomId}`);
      state.estimate = { ...state.estimate, ...draftInput,
        designerDraftContext: designerDraftContext && lineId
          ? { mode: designerDraftContext.mode, reason: designerDraftContext.reason, lineId }
          : undefined,
        version: state.estimate.version! + 1,
        ...(state.estimate.estimation?.workflowVersion === 3 && state.estimate.capabilities?.canPrepareQuotationSubmission ? {
          quotationApprovalState: "revision_draft" as const, currentQuotationApproved: false, requiresClientReapproval: true,
          quotationApprovalSource: null, currentQuotationApproval: null,
          capabilities: { ...state.estimate.capabilities, canPublishQuotation: true }
        } : {}),
        lineItems: body.lineItems.map(line => line.source === "configuration"
          ? { ...state.estimate.lineItems.find(saved => saved.id === line.id), ...line, id: line.id ?? `${line.mainLineId}-${line.roomId}` } as ConfiguredEstimateLine : line) };
      return saveFailure ? HttpResponse.json({ error: { code: "UNAVAILABLE", message: "Save response unavailable." } }, { status: saveFailure.status }) : HttpResponse.json({ data: state.estimate });
    }),
    http.post("/api/v1/leads/lead-one/estimate/submit", async ({ request }) => { submits.push(await request.json()); state.estimate = { ...state.estimate, status: "sent_to_client", estimation: { ...state.estimate.estimation!, status: "sent_to_client", pendingReviewRoundId: "post-round" } }; return HttpResponse.json({ data: state.estimate }); })
  );
  function DrawerHarness() {
    const [open, setOpen] = useState(false);
    const trigger = useRef<HTMLButtonElement>(null);
    return <>
      <button ref={trigger} onClick={() => setOpen(true)}>Edit estimate</button>
      {open && <DesignerEstimateChangeDrawer leadId="lead-one" projectId="project-one" estimateId="estimate-one"
        onClose={() => setOpen(false)} returnFocusRef={trigger} />}
    </>;
  }
  const view = renderWithQuery(<MemoryRouter initialEntries={["/estimator-sales/leads/lead-one/estimate"]}><Capture /><Routes><Route path="/estimator-sales/leads/:leadId/estimate" element={showDrawer ? <DrawerHarness /> : <LeadEstimateWorkspace returnTo="/designer/design-plans" {...workspaceProps} />} /></Routes></MemoryRouter>);
  return { state, saves, submits, privateSaves, unmount: view.unmount, getClient: () => queryClient, pauseSave: (gate: Promise<void>) => { saveGate = gate; },
    failSave: (status: number, commit = false) => { saveFailure = { status, commit }; }, allowSave: () => { saveFailure = null; } };
}

function configuredFixture() {
  const rooms = [
    { id: "living", typeId: "living", label: "Living Room", sqft: 100, length: 10, width: 10, icon: "" },
    { id: "bedroom", typeId: "bedroom", label: "Bedroom", sqft: 80, length: 10, width: 8, icon: "" }
  ];
  const line = (mainLineId: string, roomIndex: number, quantity: number): ConfiguredEstimateLine => ({
    id: `${mainLineId}-${rooms[roomIndex]!.id}`, source: "configuration", catalogueId: mainLineId,
    roomId: rooms[roomIndex]!.id, roomName: rooms[roomIndex]!.label,
    mainBasketId: "basket", mainBasketName: "Interiors", subBasketId: "sub", subBasketName: "Finishes",
    mainLineId, mainLineName: mainLineId === "visible" ? "Visible finish" : "Internal finish", revisionId: `revision-${mainLineId}`,
    uomId: "unit", uomName: "units", uomCode: "NOS", uomDecimalScale: 0, unit: "units", quantity, included: true,
    pricingMode: "sub_vendor", rateSource: "configuration", rate: 20, ratePaise: 2000, amount: quantity * 20, amountPaise: quantity * 2000,
    specification: null, clientVisible: mainLineId === "visible"
  });
  const draft: EstimateDraft = { ...estimate, rooms, scopes: [], selectedMainBasketIds: ["basket"],
    lineItems: [line("visible", 0, 2), line("visible", 1, 3), line("internal", 0, 1)],
    subtotal: 120, gst: 21.6, total: 141.6,
    capabilities: { canUnlockQuotation: false, canPublishQuotation: true, canPrepareQuotationSubmission: true, canChangePricingMode: true },
    quotationApprovalState: "revision_draft", currentQuotationApproved: false, requiresClientReapproval: true,
    quotationApprovalSource: null, currentQuotationApproval: null,
    estimation: { ...estimate.estimation!, workflowVersion: 3, pricedRevision: 2 } };
  const catalogue: EstimationCatalogue = { items: [{ id: "basket", name: "Interiors", displayOrder: 1,
    subBaskets: [{ id: "sub", basketId: "basket", name: "Finishes", displayOrder: 1,
      mainLines: ["internal", "visible"].map((mainLineId, index) => ({
        id: mainLineId, mainLineId, basketId: "basket", subBasketId: "sub",
        name: mainLineId === "visible" ? "Visible finish" : "Internal finish", displayOrder: index,
        revisionId: `revision-${mainLineId}`, itemVersion: 1, revisionVersion: 1,
        uom: { id: "unit", name: "units", code: "NOS", decimalScale: 0 },
        pmcPricing: pmcPricingFixture(2000), modeBaseRatesPaise: { pmc: 2000, sub_vendor: 2000, in_house: null }
      })) }] }], ineligibleLineCount: 0 };
  return { draft, catalogue };
}

function initialDesignerQuotation(): EstimateDraft {
  const draft = structuredClone(estimate);
  return { ...draft, status: "client_approved", designPlanStatus: "assigned",
    capabilities: { canUnlockQuotation: false, canPublishQuotation: false, canPrepareQuotationSubmission: true },
    estimation: { ...draft.estimation!, workflowVersion: 3, pricedRevision: 2, approvedDesignScopeRevision: null },
    quotationApprovalState: "initial_current", currentQuotationApproved: true, requiresClientReapproval: false,
    quotationApprovalSource: "initial_unchanged",
    currentQuotationApproval: { kind: "initial_unchanged", ...draft.estimation!.preApproval! } };
}

it("shows the priced required Main Line total while other selected Sales draft lines are pending", async () => {
  authState.user.role = "estimator_sales";
  const { draft, catalogue } = configuredFixture();
  draft.estimation = { ...draft.estimation!, phase: "pre", preApproval: null };
  const group = catalogue.items[0]!.subBaskets[0]!;
  const [ceiling, lights] = group.mainLines;
  ceiling!.name = "POP false ceiling";
  lights!.name = "False Ceiling Lights";
  lights!.modeBaseRatesPaise = { pmc: null, in_house: null, sub_vendor: 24000 };
  group.mainLines.push({ ...lights!, id: "paint", mainLineId: "paint", name: "False Ceiling Painting",
    revisionId: "revision-paint", modeBaseRatesPaise: { pmc: null, in_house: null, sub_vendor: null } });
  const pricedLine = draft.lineItems[0] as ConfiguredEstimateLine;
  const ceilingLine = draft.lineItems[2] as ConfiguredEstimateLine;
  draft.lineItems = [
    { ...ceilingLine, itemType: "main_line", mainLineName: ceiling!.name, customizationType: "custom",
      rate: null, ratePaise: null, amount: null, amountPaise: null },
    { ...pricedLine, itemType: "main_line", mainLineName: lights!.name, quantity: 200,
      rate: 240, ratePaise: 24000, amount: 48000, amountPaise: 4800000 },
    { ...pricedLine, itemType: "main_line", id: "paint-living", catalogueId: "paint", mainLineId: "paint",
      mainLineName: "False Ceiling Painting", revisionId: "revision-paint", modeTier: "premium", quantity: 1,
      rate: null, ratePaise: null, amount: null, amountPaise: null }
  ] satisfies ConfiguredEstimateLine[];
  const { getClient } = setup(draft, structuredClone(requirements), catalogue);
  server.use(http.get("/api/v1/estimation/catalogue/recommendations", () => HttpResponse.json({
    data: { sources: group.mainLines.map(line => ({
      mainLineId: line.mainLineId, available: true, revisionId: line.revisionId, revisionVersion: 1, itemVersion: 1, guidance: [],
      rules: line.mainLineId === "internal" ? [{ id: "lights-required", requirement: "must", reason: "Complete the ceiling",
        targetKind: "main_line", targetBasketId: "basket", targetSubBasketId: "sub", targetMainLineId: "visible",
        targetRevisionId: "revision-visible", targetRevisionVersion: 1, targetItemVersion: 1,
        available: true, completionRequired: false }] : []
    })) }
  })));
  expect(await screen.findByText(/Required by POP false ceiling/)).toBeVisible();
  await waitFor(() => expect(getClient().isFetching()).toBe(0));
  expect(screen.getByRole("textbox", { name: /Selling rate.*False Ceiling Lights/ })).toHaveValue("283.2");
  expect(screen.getByRole("status", { name: /Amount for.*False Ceiling Lights/ })).toHaveTextContent("₹56,640");
  expect(screen.getByRole("status", { name: /Amount for.*POP false ceiling/ })).toHaveTextContent("Pending");
  expect(screen.getByRole("status", { name: /Amount for.*False Ceiling Painting/ })).toHaveTextContent("Pending");
  expect(screen.getByText("Total incomplete")).toBeVisible();
});

describe("Designer estimate change drawer workspace", () => {
  it("selects an eligible new item for the room and sends the full revision with its reason", async () => {
    const { draft, catalogue } = configuredFixture();
    const subBasket = catalogue.items[0].subBaskets[0];
    subBasket.mainLines.push({ ...subBasket.mainLines[0], id: "new-finish", mainLineId: "new-finish", name: "New finish", revisionId: "revision-new" });
    const { saves, submits, getClient } = setup(draft, structuredClone(requirements), catalogue, {
      leadId: "lead-one", designerChange: { mode: "add", reason: "", estimateId: draft.id, projectId: draft.projectId! }
    });
    const user = userEvent.setup();
    await user.selectOptions(await screen.findByRole("combobox", { name: "Room" }), "living");
    await waitFor(() => expect(getClient().isFetching()).toBe(0));
    await user.selectOptions(screen.getByRole("combobox", { name: "Main Basket" }), "basket");
    await user.selectOptions(screen.getByRole("combobox", { name: "Sub Basket" }), "sub");
    expect(screen.queryByRole("option", { name: "Visible finish" })).not.toBeInTheDocument();
    await user.selectOptions(screen.getByRole("combobox", { name: "Main Line" }), "new-finish");
    await user.click(screen.getByRole("button", { name: "Add item" }));
    expect(await screen.findByRole("spinbutton", { name: /Quantity.*New finish.*Living Room/ })).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "Reason for this item" }), "  Add the requested finish  ");
    const savedQuantities = screen.getAllByRole("spinbutton", { name: /Quantity.*Visible finish/ });
    expect(savedQuantities).toHaveLength(2);
    savedQuantities.forEach(quantity => expect(quantity).toBeDisabled());
    await waitFor(() => expect(getClient().isFetching()).toBe(0));
    await user.click(screen.getByRole("button", { name: "Send to Client" }));
    await waitFor(() => expect(submits).toEqual([{ expectedVersion: 8, revisionReason: "Add the requested finish" }]));
    expect(saves).toHaveLength(1);
    expect(saves[0]).toMatchObject({ designerDraftContext: {
      mode: "add", reason: "Add the requested finish", line: { roomId: "living", mainLineId: "new-finish" }
    } });
    expect((saves[0] as EstimateDraftInput).lineItems).toHaveLength(4);
  });

  it("removes an unsaved addition, restores the total, and offers the same occurrence again", async () => {
    const { draft, catalogue } = configuredFixture();
    const subBasket = catalogue.items[0].subBaskets[0];
    subBasket.mainLines.push({ ...subBasket.mainLines[0], id: "new-finish", mainLineId: "new-finish", name: "New finish", revisionId: "revision-new" });
    const { saves, getClient } = setup(draft, structuredClone(requirements), catalogue, {
      designerChange: { mode: "add", reason: "Find a suitable finish", estimateId: draft.id, projectId: draft.projectId! }
    });
    const user = userEvent.setup();
    const addFinish = async () => {
      await user.selectOptions(await screen.findByRole("combobox", { name: "Room" }), "living");
      await user.selectOptions(screen.getByRole("combobox", { name: "Main Basket" }), "basket");
      await user.selectOptions(screen.getByRole("combobox", { name: "Sub Basket" }), "sub");
      await user.selectOptions(screen.getByRole("combobox", { name: "Main Line" }), "new-finish");
      await user.click(screen.getByRole("button", { name: "Add item" }));
    };
    await screen.findByRole("heading", { name: "Saved estimate items" });
    await waitFor(() => expect(getClient().isFetching()).toBe(0));
    const baseline = screen.getByText(/total incl\. GST/i).textContent;
    expect(screen.queryByRole("button", { name: "Remove Visible finish in Living Room" })).not.toBeInTheDocument();

    await addFinish();
    const remove = await screen.findByRole("button", { name: "Remove New finish in Living Room" });
    expect(screen.getByText(/total incl\. GST/i).textContent).not.toBe(baseline);
    await waitFor(() => expect(remove).toBeEnabled());
    await user.click(remove);

    expect(screen.queryByRole("spinbutton", { name: /Quantity.*New finish/ })).not.toBeInTheDocument();
    expect(screen.getByText(/total incl\. GST/i)).toHaveTextContent(baseline!);
    expect(screen.getByRole("combobox", { name: "Room" })).toHaveFocus();
    expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
    expect(saves).toHaveLength(0);

    await addFinish();
    expect(await screen.findByRole("button", { name: "Remove New finish in Living Room" })).toBeInTheDocument();
  });

  it("removes the last saved addition in a resumed draft and retries a failed save without losing the removal", async () => {
    const { draft, catalogue } = configuredFixture();
    const reason = "Update the finish";
    draft.designerRemovableLineIds = ["visible-bedroom"];
    draft.designerDraftContext = { mode: "add", reason, lineId: "visible-bedroom" };
    const { saves, state, failSave, allowSave } = setup(draft, structuredClone(requirements), catalogue, {
      designerChange: { mode: "add", reason, resume: true, resumeLineId: "visible-bedroom", resumeVersion: draft.version,
        projectId: draft.projectId!, estimateId: draft.id }
    });
    const user = userEvent.setup();
    const remove = await screen.findByRole("button", { name: "Remove Visible finish in Bedroom" });
    expect(screen.queryByRole("button", { name: "Remove Visible finish in Living Room" })).not.toBeInTheDocument();
    await waitFor(() => expect(remove).toBeEnabled());
    await user.click(remove);
    expect(screen.queryByRole("button", { name: "Edit Visible finish in Bedroom" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit Visible finish in Living Room" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Room" })).toHaveFocus();

    failSave(422);
    const save = screen.getByRole("button", { name: "Save draft" });
    await waitFor(() => expect(save).toBeEnabled());
    await user.click(save);
    await screen.findByText("Review this estimate before saving.");
    expect(state.estimate.lineItems.find(line => line.id === "visible-bedroom")?.included).toBe(true);
    expect(screen.queryByRole("button", { name: "Edit Visible finish in Bedroom" })).not.toBeInTheDocument();

    allowSave();
    await user.click(save);
    await screen.findByText("Estimate draft saved.");
    expect(saves).toHaveLength(2);
    expect(saves[1]).not.toHaveProperty("designerDraftContext");
    expect(state.estimate.designerDraftContext).toBeUndefined();
    expect(state.estimate.lineItems.find(line => line.id === "visible-bedroom")?.included).toBe(false);
    expect(state.estimate.lineItems.find(line => line.id === "visible-living")?.included).toBe(true);
    expect(screen.getByRole("combobox", { name: "Room" })).toBeEnabled();
  });

  it("reviews the persisted draft without saving or losing unsaved editor changes", async () => {
    const { draft, catalogue } = configuredFixture();
    const { saves, submits, getClient } = setup(draft, structuredClone(requirements), catalogue, {
      designerChange: { mode: "edit", reason: "Review the saved draft", estimateId: draft.id, projectId: draft.projectId! }
    });
    const user = userEvent.setup();
    const picker = await screen.findByRole("combobox", { name: "Existing item" });
    await waitFor(() => expect(getClient().isFetching()).toBe(0));
    await user.selectOptions(picker, screen.getByRole("option", { name: "Visible finish · Bedroom" }) as HTMLOptionElement);
    const quantity = screen.getByRole("spinbutton", { name: /Quantity.*Visible finish.*Bedroom/ });
    await user.clear(quantity);
    await user.type(quantity, "9");
    screen.getByRole("button", { name: "Review saved draft" }).focus();
    await user.keyboard("{Enter}");
    const review = await screen.findByRole("region", { name: "Saved draft review" });
    expect(within(review).getByRole("heading", { name: "Saved draft review" })).toHaveFocus();
    expect(review).toHaveTextContent("Saved version 7");
    expect(review).toHaveTextContent("This review reflects the last save.");
    expect(review).toHaveTextContent("Visible finish");
    expect(review).toHaveTextContent("Bedroom");
    const bedroom = within(review).getByRole("row", { name: /Visible finish.*Bedroom/ });
    expect(within(bedroom).getByRole("cell", { name: "3 units" })).toBeInTheDocument();
    expect(bedroom).toHaveTextContent("₹20");
    expect(bedroom).toHaveTextContent("₹60");
    expect(review).toHaveTextContent("₹141.6");
    expect(saves).toEqual([]);
    expect(submits).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Back to editing" }));
    expect(screen.getByRole("spinbutton", { name: /Quantity.*Visible finish.*Bedroom/ })).toHaveValue(9);
    expect(screen.getByRole("button", { name: "Review saved draft" })).toHaveFocus();
  });

  it("reviews the previous save after failure and the new saved revision after removal is saved", async () => {
    const { draft, catalogue } = configuredFixture();
    draft.designerRemovableLineIds = ["visible-bedroom"];
    const { saves, submits, failSave, allowSave } = setup(draft, structuredClone(requirements), catalogue, {
      designerChange: { mode: "edit", reason: "Remove the extra finish", estimateId: draft.id, projectId: draft.projectId! }
    });
    const user = userEvent.setup();
    const remove = await screen.findByRole("button", { name: "Remove Visible finish in Bedroom" });
    await waitFor(() => expect(remove).toBeEnabled());
    await user.click(remove);

    failSave(422);
    const save = screen.getByRole("button", { name: "Save draft" });
    await waitFor(() => expect(save).toBeEnabled());
    await user.click(save);
    await screen.findByText("Review this estimate before saving.");
    await user.click(screen.getByRole("button", { name: "Review saved draft" }));
    const oldReview = await screen.findByRole("region", { name: "Saved draft review" });
    expect(oldReview).toHaveTextContent("Saved version 7");
    expect(oldReview).toHaveTextContent("Bedroom");
    await user.click(screen.getByRole("button", { name: "Back to editing" }));

    allowSave();
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Estimate draft saved.");
    await user.click(screen.getByRole("button", { name: "Review saved draft" }));
    const updatedReview = await screen.findByRole("region", { name: "Saved draft review" });
    expect(updatedReview).toHaveTextContent("Saved version 8");
    expect(updatedReview).toHaveTextContent("Living Room");
    expect(updatedReview).not.toHaveTextContent("Bedroom");
    expect(saves).toHaveLength(2);
    expect(submits).toEqual([]);
  });

  it("enables review after the first save and stops showing a version that changes while open", async () => {
    const { draft, catalogue } = configuredFixture();
    draft.quotationApprovalState = "initial_current";
    draft.currentQuotationApproved = true;
    draft.requiresClientReapproval = false;
    draft.quotationApprovalSource = "initial_unchanged";
    draft.currentQuotationApproval = { kind: "initial_unchanged", ...draft.estimation!.preApproval! };
    draft.capabilities!.canPublishQuotation = false;
    const { getClient, state, saves, submits } = setup(draft, structuredClone(requirements), catalogue, {
      designerChange: { mode: "edit", reason: "", estimateId: draft.id, projectId: draft.projectId! }
    });
    const user = userEvent.setup();
    const picker = await screen.findByRole("combobox", { name: "Existing item" });
    await waitFor(() => expect(getClient().isFetching()).toBe(0));
    expect(screen.queryByRole("button", { name: "Review saved draft" })).not.toBeInTheDocument();
    await user.selectOptions(picker, screen.getByRole("option", { name: "Visible finish · Bedroom" }) as HTMLOptionElement);
    await user.type(screen.getByRole("textbox", { name: "Reason for this item" }), "Set the finish quantities");
    const quantity = screen.getByRole("spinbutton", { name: /Quantity.*Visible finish.*Bedroom/ });
    await user.clear(quantity);
    await user.type(quantity, "4");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Estimate draft saved.");
    const reviewButton = await screen.findByRole("button", { name: "Review saved draft" });
    await waitFor(() => expect(reviewButton).toBeEnabled());
    await user.click(reviewButton);
    expect(await screen.findByText("Saved version 8")).toBeInTheDocument();

    await waitFor(() => expect(getClient().isFetching()).toBe(0));
    act(() => {
      state.estimate = { ...state.estimate, version: 9 };
      getClient().setQueryData(leadKeys.estimate("lead-one"), state.estimate);
    });
    expect(await screen.findByText(/saved draft is unavailable for review/i)).toBeInTheDocument();
    expect(screen.queryByText("Saved version 9")).not.toBeInTheDocument();
    expect(saves).toHaveLength(1);
    expect(submits).toEqual([]);
  });

  it("protects required rows and blocks removal that would also drop a selected recommendation", async () => {
    const { draft, catalogue } = configuredFixture();
    draft.designerRemovableLineIds = ["internal-living", "visible-living"];
    draft.lineItems[0] = { ...draft.lineItems[0], recommendationSourceMainLineIds: ["internal"] } as ConfiguredEstimateLine;
    const { getClient } = setup(draft, structuredClone(requirements), catalogue, {
      designerChange: { mode: "edit", reason: "Review the finishes" }
    });
    server.use(http.get("/api/v1/estimation/catalogue/recommendations", () => HttpResponse.json({
      data: { sources: ["internal", "visible"].map(mainLineId => ({
        mainLineId, available: true, revisionId: `revision-${mainLineId}`, revisionVersion: 1, itemVersion: 1, guidance: [],
        rules: mainLineId === "internal" ? [{ id: "finish-required", requirement: "must", reason: "Complete the surface",
          targetKind: "main_line", targetBasketId: "basket", targetSubBasketId: "sub", targetMainLineId: "visible",
          targetRevisionId: "revision-visible", targetRevisionVersion: 1, targetItemVersion: 1,
          available: true, completionRequired: false }] : []
      })) }
    })));
    await screen.findByText(/Required by Internal finish/);
    await waitFor(() => expect(getClient().isFetching()).toBe(0));
    expect(screen.queryByRole("button", { name: "Remove Visible finish in Living Room" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove Internal finish in Living Room" })).not.toBeInTheDocument();
  });

  it("hides saved removal actions when the revision is closed", async () => {
    const { draft, catalogue } = configuredFixture();
    draft.designerRemovableLineIds = ["visible-bedroom"];
    draft.estimation = { ...draft.estimation!, editClosedAt: "2026-12-01T00:00:00Z" };
    setup(draft, structuredClone(requirements), catalogue, {
      designerChange: { mode: "edit", reason: "Review the finishes" }
    });
    await screen.findByRole("heading", { name: "Saved estimate items" });
    expect(screen.queryByRole("button", { name: "Remove Visible finish in Bedroom" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save draft" })).not.toBeInTheDocument();
  });

  it("lists saved items in Add new item mode and opens the selected room instance", async () => {
    const { draft, catalogue } = configuredFixture();
    setup(draft, structuredClone(requirements), catalogue, {
      designerChange: { mode: "add", reason: "Review the saved draft", estimateId: draft.id, projectId: draft.projectId! }
    });
    const user = userEvent.setup();
    expect(await screen.findByRole("heading", { name: "Saved estimate items" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Main Line" })).toBeInTheDocument();
    const savedBedroom = screen.getByRole("button", { name: "Edit Visible finish in Bedroom" });
    await user.click(savedBedroom);
    expect(savedBedroom).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("spinbutton", { name: /Quantity.*Visible finish.*Bedroom/ })).toHaveValue(3);
    await user.click(screen.getByRole("button", { name: "Choose another new item" }));
    expect(screen.getByRole("combobox", { name: "Main Line" })).toBeInTheDocument();
  });

  it("edits the selected room instance and guards closing with a changed quantity", async () => {
    const { draft, catalogue } = configuredFixture();
    let requestExit: (() => Promise<boolean>) | null = null;
    const { saves, getClient } = setup(draft, structuredClone(requirements), catalogue, {
      designerChange: { mode: "edit", reason: "" },
      onExitGuardChange: guard => { requestExit = guard; }
    });
    const user = userEvent.setup();
    const picker = await screen.findByRole("combobox", { name: "Existing item" });
    await waitFor(() => expect(getClient().isFetching()).toBe(0));
    await user.selectOptions(picker, screen.getByRole("option", { name: "Visible finish · Bedroom" }) as HTMLOptionElement);
    const quantity = screen.getByRole("spinbutton", { name: /Quantity.*Visible finish.*Bedroom/ });
    expect(quantity).toHaveValue(3);
    expect(screen.getByRole("spinbutton", { name: /Quantity.*Visible finish.*Living Room/ })).toBeDisabled();
    await user.type(screen.getByRole("textbox", { name: "Reason for this item" }), "Update the bedroom quantity");
    await user.clear(quantity);
    await user.type(quantity, "8");
    let decision!: Promise<boolean>;
    act(() => { decision = requestExit!(); });
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Keep editing" }));
    await expect(decision).resolves.toBe(false);
    expect(quantity).toHaveValue(8);
    act(() => { decision = requestExit!(); });
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Save and close" }));
    await expect(decision).resolves.toBe(true);
    const updated = (saves[0] as EstimateDraftInput).lineItems;
    expect(updated.find(line => line.id === "visible-bedroom")?.quantity).toBe(8);
    expect(updated.find(line => line.id === "visible-living")?.quantity).toBe(2);
  });

  it.each(["add", "edit"] as const)("resumes a saved %s by stable line ID and submits without duplicating it", async mode => {
    const { draft, catalogue } = configuredFixture();
    const reason = "Use the requested finish";
    draft.designerDraftContext = { mode, reason, lineId: "visible-bedroom" };
    const { saves, submits, getClient } = setup(draft, structuredClone(requirements), catalogue, {
      designerChange: { mode, reason, resume: true, resumeLineId: "visible-bedroom", resumeVersion: draft.version,
        projectId: draft.projectId!, estimateId: draft.id }
    });
    const user = userEvent.setup();
    expect(await screen.findByRole("spinbutton", { name: /Quantity.*Visible finish.*Bedroom/ })).toHaveValue(3);
    expect(screen.queryByRole("combobox", { name: "Main Line" })).not.toBeInTheDocument();
    await waitFor(() => expect(getClient().isFetching()).toBe(0));
    await user.click(screen.getByRole("button", { name: "Send to Client" }));
    await waitFor(() => expect(submits).toEqual([{ expectedVersion: 8, revisionReason: reason }]));
    expect(saves[0]).toMatchObject({ designerDraftContext: { mode, reason, line: { lineId: "visible-bedroom" } } });
    expect((saves[0] as EstimateDraftInput).lineItems).toHaveLength(3);
  });

  it("reviews a saved revision without a selected line and submits the existing items", async () => {
    const { draft, catalogue } = configuredFixture();
    const { saves, submits, getClient } = setup(draft, structuredClone(requirements), catalogue, {
      designerChange: { mode: "edit", reason: "Confirm saved changes", resume: true }
    });
    const user = userEvent.setup();
    expect(await screen.findByRole("heading", { name: "Saved estimate items" })).toBeInTheDocument();
    await waitFor(() => expect(getClient().isFetching()).toBe(0));
    await user.click(screen.getByRole("button", { name: "Send to Client" }));
    await waitFor(() => expect(submits).toEqual([{ expectedVersion: 8, revisionReason: "Confirm saved changes" }]));
    expect((saves[0] as EstimateDraftInput).lineItems).toHaveLength(3);
  });

  it.each(["added", "removed"] as const)("resumes the saved revision when the server-owned furniture fee was %s", async (change) => {
    const { draft, catalogue } = configuredFixture();
    const feeId = "lisno-furniture-measurement-visit";
    draft.furnitureVisitFeeChange = change;
    if (change === "added") draft.lineItems.push({ id: feeId, source: "legacy", catalogueId: feeId, roomName: "Services",
      specification: "Lisno furniture measurement visit", unit: "visit", rate: 3_000, quantity: 1,
      included: true, amount: 3_000, amountPaise: 300_000 });
    const { saves, submits, getClient } = setup(draft, structuredClone(requirements), catalogue, undefined, true);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Edit estimate" }));
    expect(screen.queryByRole("textbox", { name: /reason/i })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Resume draft" }));
    await screen.findByRole("combobox", { name: "Existing item" });
    if (change === "added") {
      const services = screen.getByRole("region", { name: "Services" });
      expect(within(services).getByText("Lisno furniture measurement visit")).toBeVisible();
    } else {
      expect(screen.queryByRole("region", { name: "Services" })).not.toBeInTheDocument();
    }
    expect(screen.queryByRole("option", { name: /furniture measurement visit/i })).not.toBeInTheDocument();
    await waitFor(() => expect(getClient().isFetching()).toBe(0));
    await user.click(screen.getByRole("button", { name: "Send to Client" }));
    await waitFor(() => expect(submits).toEqual([{ expectedVersion: 7, revisionReason: change === "added"
      ? "Client requested Lisno furniture measurement assistance." : "Client withdrew Lisno furniture measurement assistance." }]));
    expect(saves).toEqual([]);
  });

  it("opens a saved draft from the chooser without entering a change reason", async () => {
    const { draft, catalogue } = configuredFixture();
    const { saves, submits } = setup(draft, structuredClone(requirements), catalogue, undefined, true);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Edit estimate" }));
    expect(screen.queryByRole("textbox", { name: /reason/i })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled());
    const reviewButton = await screen.findByRole("button", { name: "Review saved draft" });
    expect(reviewButton).toBeEnabled();
    await user.click(reviewButton);
    const review = screen.getByRole("region", { name: "Saved draft review" });
    expect(within(review).getByRole("heading")).toHaveFocus();
    expect(within(review).getByText(`Saved version ${draft.version}`)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send to Client" })).not.toBeInTheDocument();
    await user.click(within(review).getByRole("button", { name: "Back to change options" }));
    expect(screen.getByRole("button", { name: "Review saved draft" })).toHaveFocus();
    expect(saves).toEqual([]);
    expect(submits).toEqual([]);
  });

  it("restores a private item and reason across drawer sessions without changing the shared estimate", async () => {
    const { draft, catalogue } = configuredFixture();
    draft.capabilities!.canRequestExistingItemRevision = true;
    draft.existingItemRevisionBaseline = { lineItems: draft.lineItems };
    const { state, saves, privateSaves, getClient } = setup(draft, structuredClone(requirements), catalogue, undefined, true);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Edit estimate" }));
    await user.click(screen.getByRole("radio", { name: "Edit existing item" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Continue" }));
    const picker = await screen.findByRole("combobox", { name: "Existing item" });
    await waitFor(() => expect(getClient().isFetching()).toBe(0));
    expect(screen.queryByRole("textbox", { name: "Reason for this item" })).not.toBeInTheDocument();
    const livingRoom = screen.getByRole("option", { name: "Visible finish · Living Room" });
    const bedroom = screen.getByRole("option", { name: "Visible finish · Bedroom" });
    await user.selectOptions(picker, livingRoom);
    await user.type(screen.getByRole("textbox", { name: "Reason for this item" }), "Confirm living room scope");
    await user.selectOptions(picker, bedroom);
    expect(screen.getByRole("textbox", { name: "Reason for this item" })).toHaveValue("");
    await user.type(screen.getByRole("textbox", { name: "Reason for this item" }), "Confirm bedroom quantity");
    await user.selectOptions(picker, livingRoom);
    expect(screen.getByRole("textbox", { name: "Reason for this item" })).toHaveValue("Confirm living room scope");
    await user.clear(screen.getByRole("textbox", { name: "Reason for this item" }));
    await user.selectOptions(picker, bedroom);
    expect(screen.getByRole("textbox", { name: "Reason for this item" })).toHaveValue("Confirm bedroom quantity");
    const quantity = screen.getByRole("spinbutton", { name: /Quantity.*Visible finish.*Bedroom/ });
    await user.clear(quantity);
    await user.type(quantity, "9");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Private draft saved.");
    expect(quantity).toHaveValue(9);
    await user.click(within(screen.getByRole("dialog", { name: "Add / edit estimate items" }))
      .getByRole("button", { name: "Close add / edit estimate items" }));
    await user.click(screen.getByRole("button", { name: "Edit estimate" }));
    await user.click(screen.getByRole("radio", { name: "Edit existing item" }));
    await user.click(await screen.findByRole("button", { name: "Resume draft" }));
    expect(await screen.findByRole("spinbutton", { name: /Quantity.*Visible finish.*Bedroom/ })).toHaveValue(9);
    expect(screen.getByRole("textbox", { name: "Reason for this item" })).toHaveValue("Confirm bedroom quantity");
    expect(privateSaves).toHaveLength(1);
    expect(saves).toEqual([]);
    expect(state.estimate.lineItems.find(line => line.id === "visible-bedroom")?.quantity).toBe(3);
    expect(getClient().getQueryData<EstimateDraft>(leadKeys.estimate("lead-one"))?.lineItems.find(line => line.id === "visible-bedroom")?.quantity).toBe(3);
    await user.click(screen.getByRole("button", { name: "Back to change options" }));
    await user.click(await screen.findByRole("button", { name: "Discard draft" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Discard this private draft?" })).getByRole("button", { name: "Discard saved draft" }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Private saved draft" })).not.toBeInTheDocument());
    expect(state.privateDrafts.edit).toBeNull();
  });

  it("previews a priced Add item and submits the reviewed proposal for internal approval", async () => {
    const { draft, catalogue } = configuredFixture();
    draft.capabilities!.canRequestDesignerAdditionApproval = true;
    const data = setup(draft, structuredClone(requirements), catalogue, undefined, true);
    const commands: EstimateDraftSaveInput[] = [];
    const addedReason = "Add a priced bedroom finish";
    server.use(http.put("/api/v1/leads/lead-one/estimate", async ({ request }) => {
      const input = await request.json() as EstimateDraftSaveInput;
      commands.push(input);
      const proposed = (input.lineItems.find(line => line.source === "configuration" && line.roomId === "bedroom" && line.mainLineId === "internal")?.quantity ?? 0) * 2_000;
      const approval = {
        id: "add-request", changeKind: "add" as const, estimateId: draft.id, projectId: "project-one", lineId: "internal-bedroom",
        reason: addedReason, approverRole: "super_admin" as const, originalSubtotalPaise: 12_000,
        proposedSubtotalPaise: 12_000 + proposed, expectedVersion: 1,
        originalLinePaise: 0, proposedLinePaise: proposed, proposalDigest: `add-${proposed}`
      };
      if (input.designerAdditionPreview) return HttpResponse.json({ data: { ...draft, existingItemRevision: { ...approval, status: "preview" } } });
      data.state.estimate = { ...draft, existingItemRevision: { ...approval, status: "pending" } };
      return HttpResponse.json({ data: data.state.estimate });
    }));
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Edit estimate" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.selectOptions(await screen.findByRole("combobox", { name: "Room" }), "bedroom");
    await user.selectOptions(screen.getByRole("combobox", { name: "Main Basket" }), "basket");
    await user.selectOptions(screen.getByRole("combobox", { name: "Sub Basket" }), "sub");
    await user.selectOptions(screen.getByRole("combobox", { name: "Main Line" }), "internal");
    await user.click(screen.getByRole("button", { name: "Add item" }));
    await user.type(await screen.findByRole("textbox", { name: "Reason for this item" }), addedReason);
    const quantity = screen.getByRole("spinbutton", { name: /Quantity.*Internal finish.*Bedroom/ });
    const preview = screen.getByRole("button", { name: "Preview estimate change" });
    await waitFor(() => expect(preview).toBeEnabled());
    expect(screen.queryByRole("button", { name: "Send to Client" })).not.toBeInTheDocument();
    await user.click(preview);
    await screen.findByRole("button", { name: "Submit for approval" });
    expect(data.privateSaves).toHaveLength(0);
    await user.clear(quantity);
    await user.type(quantity, "5");
    expect(screen.queryByRole("button", { name: "Submit for approval" })).not.toBeInTheDocument();
    await user.click(preview);
    await user.click(await screen.findByRole("button", { name: "Submit for approval" }));
    expect(await screen.findByText("Awaiting internal approval")).toBeVisible();
    expect(screen.getByText("Reviewer: Super Admin")).toBeVisible();
    expect(commands).toHaveLength(3);
    expect(commands[2]).toMatchObject({ designerAdditionProposalDigest: "add-10000",
      designerDraftSubmission: { id: "private-draft", requestId: expect.any(String) } });
    expect(data.state.estimate.lineItems).toHaveLength(3);
    expect(data.submits).toHaveLength(0);
  });

  it("submits the saved costing version for internal approval", async () => {
    const { draft, catalogue } = configuredFixture();
    draft.capabilities!.canPreviewCostedDesignerAddition = true;
    const data = setup(draft, structuredClone(requirements), catalogue, undefined, true);
    const requests: unknown[] = [];
    server.use(http.post("/api/v1/leads/lead-one/estimate/submit", async ({ request }) => {
      const command = await request.json() as { designerAdditionPreview?: boolean };
      requests.push(command);
      const revision = {
        id: "costed-add", changeKind: "add" as const, estimateId: draft.id, projectId: "project-one", lineId: "visible-living",
        reason: "Designer costing approved", approverRole: "estimator_sales" as const, originalSubtotalPaise: 12_000,
        proposedSubtotalPaise: 12_040, expectedVersion: 1, originalLinePaise: 0, proposedLinePaise: 40,
        proposalDigest: "costed-digest", status: command.designerAdditionPreview ? "preview" as const : "pending" as const
      };
      if (revision.status === "pending") data.state.estimate = { ...draft, existingItemRevision: revision };
      return HttpResponse.json({ data: { ...draft, existingItemRevision: revision } });
    }));
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Edit estimate" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Continue" }));
    const preview = await screen.findByRole("button", { name: "Preview estimate change" });
    await waitFor(() => expect(preview).toBeEnabled());
    await user.click(preview);
    await user.click(await screen.findByRole("button", { name: "Submit for approval" }));
    expect(await screen.findByText("Reviewer: Sales")).toBeVisible();
    expect(requests).toEqual([
      { expectedVersion: draft.version, designerAdditionPreview: true },
      { expectedVersion: draft.version, designerAdditionProposalDigest: "costed-digest" }
    ]);
    expect(data.privateSaves).toHaveLength(0);
    expect(data.saves).toHaveLength(0);
  });

  it("discards only the identified saved addition after explicit confirmation", async () => {
    const { draft, catalogue } = configuredFixture();
    draft.capabilities!.designerAdditionCostingPending = true;
    draft.capabilities!.designerAdditionLineId = "visible-bedroom";
    draft.existingItemRevisionInventory = { lineItems: draft.lineItems };
    const data = setup(draft, structuredClone(requirements), catalogue, undefined, true);
    server.use(http.put("/api/v1/leads/lead-one/estimate", async ({ request }) => {
      const input = await request.json() as EstimateDraftSaveInput;
      data.saves.push(input);
      data.state.estimate = { ...draft, version: draft.version! + 1,
        lineItems: draft.lineItems.filter(line => line.id !== "visible-bedroom"),
        capabilities: { ...draft.capabilities!, designerAdditionLineId: undefined, designerAdditionCostingPending: false, canRequestDesignerAdditionApproval: true } };
      return HttpResponse.json({ data: data.state.estimate });
    }));
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Edit estimate" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(await screen.findByRole("button", { name: "Discard saved addition" }));
    expect(data.saves).toHaveLength(0);
    const confirmation = within(screen.getByRole("dialog", { name: "Discard this saved addition?" }));
    await user.click(confirmation.getByRole("button", { name: "Discard addition" }));
    await screen.findByText("Saved addition discarded.");
    const input = data.saves[0] as EstimateDraftSaveInput;
    expect(input.lineItems.map(line => line.id)).toEqual(["visible-living", "internal-living"]);
    expect(input.designerDraftContext).toBeUndefined();
  });

  it.each([false, true])("keeps a new line private until the Designer submits it, custom=%s", async custom => {
    const { draft, catalogue } = configuredFixture();
    const data = setup(draft, structuredClone(requirements), catalogue, undefined, true);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Edit estimate" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.selectOptions(await screen.findByRole("combobox", { name: "Room" }), "bedroom");
    await user.selectOptions(screen.getByRole("combobox", { name: "Main Basket" }), "basket");
    await user.selectOptions(screen.getByRole("combobox", { name: "Sub Basket" }), "sub");
    await user.selectOptions(screen.getByRole("combobox", { name: "Main Line" }), "internal");
    await user.click(screen.getByRole("button", { name: "Add item" }));
    const quantity = await screen.findByRole("spinbutton", { name: /Quantity.*Internal finish.*Bedroom/ });
    if (custom) await user.click(screen.getByRole("radio", { name: /Custom item type.*Internal finish.*Bedroom/ }));
    await user.clear(quantity);
    await user.type(quantity, "5");
    const saveDraft = screen.getByRole("button", { name: "Save draft" });
    const reason = screen.getByRole("textbox", { name: "Reason for this item" });
    await user.type(reason, "   ");
    expect(saveDraft).toBeDisabled();
    await user.clear(reason);
    await user.type(reason, "Add a bedroom finish");
    await waitFor(() => expect(saveDraft).toBeEnabled());
    await user.click(saveDraft);
    await screen.findByText("Private draft saved.");
    expect(data.state.estimate.lineItems).toHaveLength(3);
    expect(data.saves).toEqual([]);
    expect(data.submits).toEqual([]);
    await user.click(within(screen.getByRole("dialog", { name: "Add / edit estimate items" }))
      .getByRole("button", { name: "Close add / edit estimate items" }));
    await user.click(screen.getByRole("button", { name: "Edit estimate" }));
    await user.click(await screen.findByRole("button", { name: "Resume draft" }));
    expect(await screen.findByRole("spinbutton", { name: /Quantity.*Internal finish.*Bedroom/ })).toHaveValue(5);
    expect(screen.getByRole("textbox", { name: "Reason for this item" })).toHaveValue("Add a bedroom finish");
    await waitFor(() => expect(data.getClient().isFetching()).toBe(0));
    const submit = screen.getByRole("button", { name: custom ? "Submit for Designer costing" : "Send to Client" });
    await waitFor(() => expect(submit).toBeEnabled());
    await user.click(submit);
    await screen.findByText(custom ? "Item submitted for Designer costing. Open its costing controls to continue."
      : "Submitted for approval. Portal access is unconfirmed.");
    expect(data.saves).toHaveLength(1);
    expect(data.saves[0]).toMatchObject({ designerDraftSubmission: { id: "private-draft", requestId: expect.any(String) } });
    expect((data.saves[0] as EstimateDraftSaveInput).lineItems).toEqual(expect.arrayContaining([
      expect.objectContaining({ mainLineId: "internal", roomId: "bedroom", quantity: 5 })
    ]));
    expect(data.submits).toEqual(custom ? [] : [{ expectedVersion: 8, revisionReason: "Add a bedroom finish" }]);
  });

  it("keeps a saved addition separate while previewing, saving, and discarding an existing-item draft", async () => {
    const { draft, catalogue } = configuredFixture();
    draft.capabilities!.canRequestExistingItemRevision = true;
    draft.existingItemRevisionBaseline = { lineItems: draft.lineItems };
    const { state, getClient, saves } = setup(draft, structuredClone(requirements), catalogue, undefined, true);
    const previews: EstimateDraftSaveInput[] = [];
    server.use(http.put("/api/v1/leads/lead-one/estimate", async ({ request }) => {
      previews.push(await request.json() as EstimateDraftSaveInput);
      return HttpResponse.json({ data: { ...draft, existingItemRevision: {
        projectId: draft.projectId, estimateId: draft.id, lineId: "visible-bedroom", status: "preview",
        reason: "Use the verified quantity", originalLinePaise: 6000, proposedLinePaise: 14000,
        originalSubtotalPaise: 12000, proposedSubtotalPaise: 20000, approverRole: "super_admin",
        expectedVersion: 1, proposalDigest: "test-preview-digest"
      } } });
    }));
    const user = userEvent.setup();
    const continueEditing = async () => {
      const next = screen.getByRole("button", { name: "Continue" });
      await waitFor(() => expect(next).toBeEnabled());
      await user.click(next);
    };
    const itemReason = () => screen.getByRole("textbox", { name: "Reason for this item" });
    await user.click(screen.getByRole("button", { name: "Edit estimate" }));
    await continueEditing();
    await user.selectOptions(await screen.findByRole("combobox", { name: "Room" }), "bedroom");
    await user.selectOptions(screen.getByRole("combobox", { name: "Main Basket" }), "basket");
    await user.selectOptions(screen.getByRole("combobox", { name: "Sub Basket" }), "sub");
    await user.selectOptions(screen.getByRole("combobox", { name: "Main Line" }), "internal");
    await user.click(screen.getByRole("button", { name: "Add item" }));
    await user.type(itemReason(), "Add a private bedroom finish");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Private draft saved.");
    await user.click(screen.getByRole("button", { name: "Back to change options" }));
    await user.click(screen.getByRole("radio", { name: "Edit existing item" }));
    await continueEditing();
    const picker = await screen.findByRole("combobox", { name: "Existing item" });
    await waitFor(() => expect(picker).toBeEnabled());
    expect(screen.queryByRole("option", { name: "Internal finish · Bedroom" })).not.toBeInTheDocument();
    await user.selectOptions(picker, screen.getByRole("option", { name: "Visible finish · Bedroom" }));
    expect(itemReason()).toHaveValue("");
    await user.type(itemReason(), "Use the verified quantity");
    const quantity = screen.getByRole("spinbutton", { name: /Quantity.*Visible finish.*Bedroom/ });
    await user.clear(quantity);
    await user.type(quantity, "7");
    expect(picker).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Preview estimate change" }));
    await screen.findByRole("button", { name: "Submit for approval" });
    expect(previews).toHaveLength(1);
    expect(previews[0]?.existingItemRevision).toMatchObject({ action: "preview", lineId: "visible-bedroom", reason: "Use the verified quantity" });
    expect(previews[0]?.lineItems).not.toEqual(expect.arrayContaining([expect.objectContaining({ mainLineId: "internal", roomId: "bedroom" })]));
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Private draft saved.");
    expect(state.privateDrafts.edit?.reason).toBe("Use the verified quantity");
    expect(state.privateDrafts.add?.reason).toBe("Add a private bedroom finish");
    await user.click(screen.getByRole("button", { name: "Back to change options" }));
    await user.click(await screen.findByRole("button", { name: "Discard draft" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Discard this private draft?" })).getByRole("button", { name: "Discard saved draft" }));
    await waitFor(() => expect(state.privateDrafts.edit).toBeNull());
    await user.click(screen.getByRole("radio", { name: "Add new item" }));
    const privateAdd = within(await screen.findByRole("region", { name: "Private saved draft" }));
    await user.click(privateAdd.getByRole("button", { name: "Resume draft" }));
    expect(await screen.findByRole("textbox", { name: "Reason for this item" })).toHaveValue("Add a private bedroom finish");
    expect(getClient().getQueryData<EstimateDraft>(leadKeys.estimate("lead-one"))?.lineItems).toEqual(draft.lineItems);
    expect(saves).toEqual([]);
  });

  it("allows initial selection when a stored bedroom count is normalized for a fixed property type", async () => {
    const { draft, catalogue } = configuredFixture();
    draft.bedroomCount = 5;
    draft.capabilities!.canRequestExistingItemRevision = true;
    draft.existingItemRevisionBaseline = { lineItems: draft.lineItems };
    const { getClient } = setup(draft, structuredClone(requirements), catalogue, {
      designerChange: { mode: "edit", reason: "", estimateId: draft.id, projectId: draft.projectId! }
    });
    const user = userEvent.setup();
    const picker = await screen.findByRole("combobox", { name: "Existing item" });
    await waitFor(() => expect(getClient().isFetching()).toBe(0));
    expect(picker).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Discard item changes" })).not.toBeInTheDocument();
    await user.selectOptions(picker, screen.getByRole("option", { name: "Visible finish · Bedroom" }));
    const quantity = screen.getByRole("spinbutton", { name: /Quantity.*Visible finish.*Bedroom/ });
    expect(quantity).toHaveValue(3);
    await user.clear(quantity);
    await user.type(quantity, "5");
    expect(picker).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Discard item changes" }));
    expect(picker).toBeEnabled();
    expect(quantity).toHaveValue(3);
  });

  it("opens Edit after the Designer discards unsaved Add changes", async () => {
    const { draft, catalogue } = configuredFixture();
    draft.capabilities!.canRequestExistingItemRevision = true;
    draft.existingItemRevisionBaseline = { lineItems: draft.lineItems };
    const { privateSaves, saves } = setup(draft, structuredClone(requirements), catalogue, undefined, true);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Edit estimate" }));
    const next = screen.getByRole("button", { name: "Continue" });
    await waitFor(() => expect(next).toBeEnabled());
    await user.click(next);
    await user.selectOptions(await screen.findByRole("combobox", { name: "Room" }), "bedroom");
    await user.selectOptions(screen.getByRole("combobox", { name: "Main Basket" }), "basket");
    await user.selectOptions(screen.getByRole("combobox", { name: "Sub Basket" }), "sub");
    await user.selectOptions(screen.getByRole("combobox", { name: "Main Line" }), "internal");
    await user.click(screen.getByRole("button", { name: "Add item" }));
    await user.type(screen.getByRole("textbox", { name: "Reason for this item" }), "An unsaved addition");
    await user.click(screen.getByRole("button", { name: "Back to change options" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Discard changes" }));
    await user.click(await screen.findByRole("radio", { name: "Edit existing item" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    const picker = await screen.findByRole("combobox", { name: "Existing item" });
    await waitFor(() => expect(picker).toBeEnabled());
    await user.selectOptions(picker, screen.getByRole("option", { name: "Visible finish · Bedroom" }));
    expect(screen.getByRole("textbox", { name: "Reason for this item" })).toHaveValue("");
    expect(screen.queryByRole("option", { name: "Internal finish · Bedroom" })).not.toBeInTheDocument();
    expect(privateSaves).toEqual([]);
    expect(saves).toEqual([]);
  });

  it("hides a resumed draft immediately when the Designer loses access", async () => {
    const { draft, catalogue } = configuredFixture();
    const { state, getClient } = setup(draft, structuredClone(requirements), catalogue, undefined, true);
    state.privateDrafts.edit = {
      id: "private-draft", projectId: "project-one", estimateId: "estimate-one", version: 1, sourceVersion: 7,
      mode: "edit", reason: "Private finish decision", stale: false, updatedAt: "2026-12-05T11:00:00Z",
      input: { ...draft, lineItems: draft.lineItems, designerDraftContext: {
        mode: "edit", reason: "Private finish decision", line: { lineId: "visible-bedroom" }
      } }
    };
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Edit estimate" }));
    await user.click(screen.getByRole("radio", { name: "Edit existing item" }));
    await user.click(await screen.findByRole("button", { name: "Resume draft" }));
    expect(await screen.findByRole("textbox", { name: "Reason for this item" })).toHaveValue("Private finish decision");
    server.use(http.get("/api/v1/leads/lead-one/estimate/designer-draft", () =>
      HttpResponse.json({ error: { code: "ESTIMATE_NOT_FOUND", message: "Estimate not found." } }, { status: 404 })));
    await act(async () => { await getClient().invalidateQueries({ queryKey: ["designer-estimate-draft"] }); });
    expect(await screen.findByText("Your access to this Designer draft could not be verified.")).toBeVisible();
    expect(screen.queryByDisplayValue("Private finish decision")).not.toBeInTheDocument();
  });

  it("stops a resumed draft when the server returns a newer version", async () => {
    const { draft, catalogue } = configuredFixture();
    draft.designerDraftContext = { mode: "edit", reason: "Older reason", lineId: "visible-bedroom" };
    const { saves, submits } = setup(draft, structuredClone(requirements), catalogue, {
      designerChange: { mode: "edit", reason: "Older reason", resume: true, resumeLineId: "visible-bedroom",
        resumeVersion: draft.version! - 1, projectId: draft.projectId!, estimateId: draft.id }
    });
    expect(await screen.findByText(/saved draft changed/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send to Client" })).not.toBeInTheDocument();
    expect(saves).toEqual([]);
    expect(submits).toEqual([]);
  });

  it("blocks editing when the estimate does not match the project that opened the drawer", async () => {
    const { draft, catalogue } = configuredFixture();
    const { saves, submits } = setup(draft, structuredClone(requirements), catalogue, {
      designerChange: { mode: "edit", reason: "Update quantity", projectId: "different-project", estimateId: draft.id }
    });
    expect(await screen.findByText(/estimate no longer matches this project/i)).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Existing item" })).not.toBeInTheDocument();
    expect(saves).toEqual([]);
    expect(submits).toEqual([]);
  });
});

describe("Collaborative estimate workspace", () => {
  it.each([
    { role: "estimator_sales", phase: "pre" },
    { role: "designer", phase: "post" }
  ] as const)("refreshes missing mode capability for $role without discarding local item edits", async ({ role, phase }) => {
    authState.user.role = role;
    const { draft, catalogue } = configuredFixture();
    draft.estimation = { ...draft.estimation!, phase, ...(phase === "pre" ? { preApproval: null } : {}) };
    draft.capabilities = { ...draft.capabilities!, canChangePricingMode: undefined };
    draft.lineItems = draft.lineItems.map(line => line.id === "visible-living"
      ? { ...line, classification: "special" as const, rateSource: "manual" as const, rate: 97.25, ratePaise: 9725 }
      : line);
    const data = setup(draft, { ...structuredClone(requirements), phase }, catalogue);
    const user = userEvent.setup();
    await screen.findByRole("spinbutton", { name: /Quantity.*Visible finish.*Living Room/ });
    await waitFor(() => expect(data.getClient().isFetching()).toBe(0));
    const row = () => screen.getByRole("spinbutton", { name: /Quantity.*Visible finish.*Living Room/ }).closest(".configured-estimate-line") as HTMLElement;
    const expectStandardItem = () => {
      const item = within(row());
      expect(item.getByRole("radio", { name: /^Standard item type/ })).toBeChecked();
      expect(item.getByRole("radio", { name: /^Custom item type/ })).not.toBeChecked();
      expect(item.queryByRole("radio", { name: /^Special item type/ })).not.toBeInTheDocument();
    };
    expectStandardItem();
    await user.clear(within(row()).getByRole("spinbutton"));
    await user.type(within(row()).getByRole("spinbutton"), "19");
    expect(within(row()).getByRole("textbox", { name: /Selling rate/ })).toBeDisabled();
    expect(within(row()).getByRole("switch", { name: /PMC pricing mode/ })).toBeDisabled();
    data.state.estimate = { ...data.state.estimate, capabilities: { ...data.state.estimate.capabilities!, canChangePricingMode: true } };
    await user.click(screen.getByRole("button", { name: "Refresh available items" }));
    await waitFor(() => expect(within(row()).getByRole("switch", { name: /PMC pricing mode/ })).toBeEnabled());
    expectStandardItem();
    expect(within(row()).getByRole("switch", { name: /PMC pricing mode/ })).not.toBeChecked();
    expect(within(row()).getByRole("spinbutton")).toHaveValue(19);
    expect(within(row()).getByRole("textbox", { name: /Selling rate/ })).toHaveValue("114.76");
    expect(data.saves).toEqual([]);
  });

  it("keeps mode read-only when refreshing returns an explicit denial", async () => {
    const { draft, catalogue } = configuredFixture();
    draft.capabilities = { ...draft.capabilities!, canChangePricingMode: undefined };
    draft.lineItems = draft.lineItems.map(line => ({ ...line, classification: "special" as const }));
    const data = setup(draft, structuredClone(requirements), catalogue);
    const user = userEvent.setup();
    await screen.findByRole("spinbutton", { name: /Quantity.*Visible finish.*Living Room/ });
    await waitFor(() => expect(data.getClient().isFetching()).toBe(0));
    data.state.estimate = { ...data.state.estimate, capabilities: { ...data.state.estimate.capabilities!, canChangePricingMode: false } };
    await user.click(screen.getByRole("button", { name: "Refresh available items" }));
    await waitFor(() => expect(data.getClient().getQueryData<EstimateDraft>(leadKeys.estimate("lead-one"))?.capabilities?.canChangePricingMode).toBe(false));
    const toggle = screen.getByRole("switch", { name: /PMC pricing mode.*Visible finish.*Living Room/ });
    expect(toggle).toBeDisabled();
    await user.click(toggle);
    expect(toggle).not.toBeChecked();
    expect(screen.getByRole("spinbutton", { name: /Quantity.*Visible finish.*Living Room/ })).toBeEnabled();
    expect(data.saves).toEqual([]);
  });

  it("preserves local changes and the version conflict when item refresh finds a newer estimate", async () => {
    authState.user.role = "estimator_sales";
    const { draft, catalogue } = configuredFixture();
    draft.estimation = { ...draft.estimation!, phase: "pre", preApproval: null };
    draft.capabilities = { ...draft.capabilities!, canChangePricingMode: undefined };
    const data = setup(draft, structuredClone(requirements), catalogue);
    const user = userEvent.setup();
    await screen.findByRole("spinbutton", { name: /Quantity.*Visible finish.*Living Room/ });
    await waitFor(() => expect(data.getClient().isFetching()).toBe(0));
    const quantity = () => screen.getByRole("spinbutton", { name: /Quantity.*Visible finish.*Living Room/ });
    await user.clear(quantity()); await user.type(quantity(), "19");
    data.state.estimate = { ...data.state.estimate, version: draft.version! + 1,
      lineItems: data.state.estimate.lineItems.map(line => line.id === "visible-living" ? { ...line, quantity: 99 } : line),
      capabilities: { ...data.state.estimate.capabilities!, canChangePricingMode: false } };
    await user.click(screen.getByRole("button", { name: "Refresh available items" }));
    await screen.findByText("This estimate changed elsewhere. Reload the latest saved estimate before editing it again.");
    expect(quantity()).toHaveValue(19);
    expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Reload saved estimate (discard edits)" })).toBeVisible();
    expect(data.saves).toEqual([]);
  });

  it.each([
    { role: "estimator_sales", phase: "pre", capability: true },
    { role: "designer", phase: "post", capability: true },
    { role: "estimator_sales", phase: "post", capability: false },
    { role: "designer", phase: "post", capability: undefined }
  ] as const)("uses the server mode capability for $role in $phase (capability $capability)", async ({ role, phase, capability }) => {
    const user = userEvent.setup();
    authState.user.role = role;
    const { draft, catalogue } = configuredFixture();
    draft.estimation = { ...draft.estimation!, phase, ...(phase === "pre" ? { preApproval: null } : {}) };
    draft.capabilities = { ...draft.capabilities!, canChangePricingMode: capability };
    draft.lineItems = draft.lineItems.map(line => ({ ...line, classification: "special" as const }));
    const data = setup(draft, { ...structuredClone(requirements), phase }, catalogue);
    await screen.findByRole("spinbutton", { name: /Quantity.*Visible finish.*Living Room/ });
    await waitFor(() => expect(data.getClient().isFetching()).toBe(0));
    const quantity = screen.getByRole("spinbutton", { name: /Quantity.*Visible finish.*Living Room/ });
    const row = quantity.closest(".configured-estimate-line") as HTMLElement;
    if (capability) {
      const toggle = within(row).getByRole("switch", { name: /PMC pricing mode/ });
      await user.click(toggle);
      expect(toggle).toBeChecked();
    } else {
      const toggle = within(row).getByRole("switch", { name: /PMC pricing mode/ });
      expect(toggle).toBeDisabled();
      await user.click(toggle);
      expect(toggle).not.toBeChecked();
      expect(within(row).queryByText("Vendor")).not.toBeInTheDocument();
    }
    if (role === "estimator_sales" && phase === "post") expect(quantity).toBeDisabled();
    else expect(quantity).toBeEnabled();
    expect(data.saves).toEqual([]);
  });

  it("saves a requested Sales quantity edit with the configured PMC fee and read-only PMC mode", async () => {
    const user = userEvent.setup();
    authState.user.role = "estimator_sales";
    const { draft, catalogue } = configuredFixture();
    draft.capabilities = { ...draft.capabilities!, canSaveEstimateDraft: true, canChangePricingMode: false };
    draft.salesRevisionRequest = { lineId: "visible-living", reason: "Confirm the updated quantity" };
    draft.lineItems = draft.lineItems.map(line => line.id === "visible-living"
      ? { ...line, classification: "special" as const, pricingMode: "pmc" as const, rateSource: "manual" as const, rate: 42, ratePaise: 4200 }
      : line);
    const data = setup(draft, structuredClone(requirements), catalogue);
    const request = await screen.findByRole("region", { name: "Designer change request" });
    await waitFor(() => expect(data.getClient().isFetching()).toBe(0));
    const quantity = within(request).getByRole("spinbutton", { name: /Quantity.*Visible finish.*Living Room/ });
    const row = quantity.closest(".configured-estimate-line") as HTMLElement;
    expect(within(row).getByText("PMC")).toBeVisible();
    const toggle = within(row).getByRole("switch", { name: /PMC pricing mode/ });
    expect(toggle).toBeDisabled();
    expect(toggle).toBeChecked();
    await user.click(toggle);
    expect(toggle).toBeChecked();
    expect(within(row).getByRole("textbox", { name: /Selling rate/ })).toBeDisabled();
    await user.clear(quantity);
    await user.type(quantity, "4");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(data.saves).toHaveLength(1));
    expect((data.saves[0] as EstimateDraftInput).lineItems).toContainEqual(expect.objectContaining({
      id: "visible-living", quantity: 4, classification: "special", pricingMode: "pmc", rateSource: "configuration", ratePaise: 400
    }));
    expect(within(row).getByText("PMC")).toBeVisible();
  });

  it("identifies the configured item and focuses validation without writing on an invalid Submit", async () => {
    const { draft, catalogue } = configuredFixture();
    const data = setup(draft, structuredClone(requirements), catalogue); const user = userEvent.setup();
    const quantity = () => screen.getByRole("spinbutton", { name: /Quantity.*Visible finish.*Living Room/i });
    await waitFor(() => expect(quantity()).toBeEnabled());
    await user.clear(quantity());
    const submit = screen.getByRole("button", { name: "Submit" });
    expect(submit).toBeEnabled(); submit.focus(); await user.keyboard("{Enter}");
    expect(submit).toHaveAccessibleDescription(/Correct the highlighted quantities or prices.*Visible finish \(Living Room\)/);
    expect(document.getElementById(submit.getAttribute("aria-describedby")!)).toHaveFocus();
    expect(data.saves).toEqual([]); expect(data.submits).toEqual([]);
  });

  it.each(["missing", "denied"] as const)("explains %s Designer access without claiming an assignment issue and preserves edits on refresh", async kind => {
    const { draft, catalogue } = configuredFixture();
    draft.capabilities = kind === "missing" ? undefined : { canUnlockQuotation: false, canPublishQuotation: false, canPrepareQuotationSubmission: false };
    const data = setup(draft, structuredClone(requirements), catalogue); const user = userEvent.setup();
    const quantity = () => screen.getByRole("spinbutton", { name: /Quantity.*Visible finish.*Living Room/i });
    await waitFor(() => expect(quantity()).toBeEnabled());
    await user.clear(quantity()); await user.type(quantity(), "19");
    const submit = screen.getByRole("button", { name: "Submit" });
    await user.click(submit);
    expect(submit).toHaveAccessibleDescription(kind === "missing" ? /Submission access could not be verified/ : /current access and workflow state/);
    expect(submit).not.toHaveAccessibleDescription(/current assignment/);
    await user.click(screen.getByRole("button", { name: "Refresh estimate access" }));
    await waitFor(() => expect(submit).toHaveAccessibleDescription(kind === "missing" ? /Submission access could not be verified/ : /current access and workflow state/));
    expect(quantity()).toHaveValue(19); expect(data.saves).toEqual([]); expect(data.submits).toEqual([]);
  });

  it("does not retain busy feedback after repeated Submit clicks and a failed save", async () => {
    const data = setup(initialDesignerQuotation()); const user = userEvent.setup();
    const quantity = await screen.findByRole("spinbutton", { name: /false ceiling.*quantity/i });
    await user.clear(quantity); await user.type(quantity, "245");
    let finish!: () => void; data.pauseSave(new Promise(resolve => { finish = resolve; })); data.failSave(422);
    await user.click(screen.getByRole("button", { name: "Submit" }));
    await user.click(screen.getByRole("button", { name: "Submitting…" }));
    expect(screen.getByRole("button", { name: "Submitting…" })).toBeEnabled();
    expect(screen.getByText("Wait for the current estimate action to finish.")).toBeVisible();
    await act(async () => finish());
    await screen.findByText("Review this estimate before saving.");
    expect(screen.queryByText("Wait for the current estimate action to finish.")).not.toBeInTheDocument();
    expect(quantity).toHaveValue(245); expect(data.saves).toHaveLength(1); expect(data.submits).toEqual([]);
  });

  it("keeps initial approval current until an edit and submits an existing-item edit once", async () => {
    const data = setup(initialDesignerQuotation()), user = userEvent.setup();
    const quantity = await screen.findByRole("spinbutton", { name: /false ceiling.*quantity/i });
    const initialSubmit = screen.getByRole("button", { name: "Submit" });
    expect(initialSubmit).toBeEnabled();
    await user.click(initialSubmit);
    expect(initialSubmit).toHaveAccessibleDescription("Your initial approval is current. There are no quotation changes to submit for Client review.");
    expect(document.getElementById(initialSubmit.getAttribute("aria-describedby")!)).toHaveFocus();
    expect(data.saves).toEqual([]); expect(data.submits).toEqual([]);
    expect(screen.queryByRole("button", { name: "Save draft" })).not.toBeInTheDocument();
    await user.clear(quantity); await user.type(quantity, "230");
    expect(screen.getByText("The saved estimate has initial approval. Submit your unsaved changes for Client review.")).toBeVisible();
    expect(screen.queryByText("Initial estimate approved. No quotation changes require Client review.")).not.toBeInTheDocument();
    let finish!: () => void;
    data.pauseSave(new Promise(resolve => { finish = resolve; }));
    await user.dblClick(screen.getByRole("button", { name: "Submit" }));
    await waitFor(() => expect(data.saves).toHaveLength(1));
    expect(data.submits).toEqual([]);
    expect(quantity).toBeDisabled();
    expect(screen.getByRole("button", { name: "Submitting…" })).toBeEnabled();
    await act(async () => finish());
    await waitFor(() => expect(data.submits).toEqual([{ expectedVersion: 8 }]));
    expect(data.state.estimate.estimation!.preApproval).toEqual(estimate.estimation!.preApproval);
  });

  it("preserves Designer edits after a rejected save and retries Submit without publishing the failed save", async () => {
    const data = setup(initialDesignerQuotation()), user = userEvent.setup();
    const quantity = await screen.findByRole("spinbutton", { name: /false ceiling.*quantity/i });
    await user.clear(quantity); await user.type(quantity, "240");
    data.failSave(422);
    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText("Review this estimate before saving.")).toBeVisible();
    expect(quantity).toHaveValue(240); expect(data.submits).toEqual([]);
    data.allowSave();
    await user.click(screen.getByRole("button", { name: "Submit" }));
    await waitFor(() => expect(data.submits).toEqual([{ expectedVersion: 8 }]));
    expect(data.saves).toHaveLength(2);
  });

  it("verifies an unknown Designer save before allowing a new submission attempt", async () => {
    const data = setup(initialDesignerQuotation()), user = userEvent.setup();
    const quantity = await screen.findByRole("spinbutton", { name: /false ceiling.*quantity/i });
    await user.clear(quantity); await user.type(quantity, "250");
    data.failSave(503, true);
    await user.click(screen.getByRole("button", { name: "Submit" }));
    await user.click(await screen.findByRole("button", { name: "Verify saved estimate" }));
    await screen.findByText("Estimate save confirmed. You can continue editing.");
    expect(data.submits).toEqual([]);
    data.allowSave();
    await waitFor(() => expect(screen.getByRole("button", { name: "Submit" })).not.toHaveAttribute("aria-describedby"));
    await user.click(screen.getByRole("button", { name: "Submit" }));
    await waitFor(() => expect(data.submits).toEqual([{ expectedVersion: 9 }]));
    expect(data.saves).toHaveLength(2);
  });

  it("keeps the committed Designer revision after publication failure and safely retries the latest version", async () => {
    const data = setup(initialDesignerQuotation()), user = userEvent.setup();
    const quantity = await screen.findByRole("spinbutton", { name: /false ceiling.*quantity/i });
    await user.clear(quantity); await user.type(quantity, "260");
    let fail = true;
    server.use(http.post("/api/v1/leads/lead-one/estimate/submit", async ({ request }) => {
      data.submits.push(await request.json());
      if (fail) return HttpResponse.json({ error: { code: "PUBLICATION_UNAVAILABLE", message: "Publication temporarily unavailable." } }, { status: 503 });
      data.state.estimate = { ...data.state.estimate, status: "sent_to_client", estimation: { ...data.state.estimate.estimation!, status: "sent_to_client", pendingReviewRoundId: "retry-round" } };
      return HttpResponse.json({ data: data.state.estimate });
    }));
    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText(/Your changes are saved, but submission could not be confirmed/)).toBeVisible();
    expect(quantity).toHaveValue(260); expect(data.state.estimate.version).toBe(8);
    expect(screen.queryByText("Submitted for approval. Portal access is unconfirmed.")).not.toBeInTheDocument();
    fail = false;
    await waitFor(() => expect(screen.getByRole("button", { name: "Submit" })).not.toHaveAttribute("aria-describedby"));
    await user.click(screen.getByRole("button", { name: "Submit" }));
    await waitFor(() => expect(data.submits).toEqual([{ expectedVersion: 8 }, { expectedVersion: 9 }]));
    expect(await screen.findByText("Submitted for approval. Portal access is unconfirmed.")).toBeVisible();
  });

  it.each(["identity", "version", "publication"] as const)("does not publish when the saved Designer response fails %s validation", async failure => {
    const data = setup(initialDesignerQuotation()), user = userEvent.setup();
    const quantity = await screen.findByRole("spinbutton", { name: /false ceiling.*quantity/i });
    await user.clear(quantity); await user.type(quantity, "270");
    server.use(http.put("/api/v1/leads/lead-one/estimate", async ({ request }) => {
      const body = await request.json() as EstimateDraftInput; data.saves.push(body);
      const result = { ...data.state.estimate, ...body, version: failure === "version" ? 7 : 8,
        id: failure === "identity" ? "another-estimate" : data.state.estimate.id,
        quotationApprovalState: "revision_draft", currentQuotationApproved: false, requiresClientReapproval: true,
        quotationApprovalSource: null, currentQuotationApproval: null,
        capabilities: { canUnlockQuotation: false, canPublishQuotation: failure !== "publication", canPrepareQuotationSubmission: false } };
      return HttpResponse.json({ data: result });
    }));
    await user.click(screen.getByRole("button", { name: "Submit" }));
    await screen.findByText(failure === "publication"
      ? "Publication is unavailable for the saved revision. Refresh the estimate to check your current assignment and access."
      : "The saved revision could not be verified. Refresh the estimate before submitting.");
    expect(data.saves).toHaveLength(1); expect(data.submits).toEqual([]);
  });

  it("does not create a review when the saved response confirms no material quotation change", async () => {
    const data = setup(initialDesignerQuotation()), user = userEvent.setup();
    const quantity = await screen.findByRole("spinbutton", { name: /false ceiling.*quantity/i });
    await user.clear(quantity); await user.type(quantity, "280");
    server.use(http.put("/api/v1/leads/lead-one/estimate", async ({ request }) => {
      const body = await request.json() as EstimateDraftInput; data.saves.push(body);
      data.state.estimate = { ...data.state.estimate, ...body, version: 8 } as EstimateDraft;
      return HttpResponse.json({ data: data.state.estimate });
    }));
    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText("No quotation changes need Client review. Your initial approval remains current.")).toBeVisible();
    expect(data.submits).toEqual([]); expect(screen.getByRole("button", { name: "Submit" })).toBeEnabled();
  });

  it("lets the Designer add one item from a new basket after initial approval and submit it in one click", async () => {
    const { draft, catalogue } = configuredFixture();
    const source = catalogue.items[0]!.subBaskets[0]!.mainLines[0]!;
    catalogue.items.push({ id: "new-basket", name: "Woodwork", displayOrder: 2,
      subBaskets: [{ id: "new-sub", basketId: "new-basket", name: "Doors", displayOrder: 1, mainLines: [
        { ...source, basketId: "new-basket", subBasketId: "new-sub", id: "addition", mainLineId: "addition", name: "Additional finish", revisionId: "revision-addition" },
        { ...source, basketId: "new-basket", subBasketId: "new-sub", id: "unrelated", mainLineId: "unrelated", name: "Unrelated finish", revisionId: "revision-unrelated" }
      ] }] });
    Object.assign(draft, { status: "client_approved", designPlanStatus: "assigned", capabilities: { ...draft.capabilities, canPublishQuotation: false }, quotationApprovalState: "initial_current",
      currentQuotationApproved: true, requiresClientReapproval: false, quotationApprovalSource: "initial_unchanged",
      currentQuotationApproval: { kind: "initial_unchanged", ...draft.estimation!.preApproval } });
    const approved = structuredClone(draft.estimation!.preApproval);
    const existing = draft.lineItems.map(line => ({ id: line.id, roomName: line.roomName, quantity: line.quantity, included: line.included }));
    const first = setup(draft, structuredClone(requirements), catalogue);
    server.use(http.put("/api/v1/leads/lead-one/estimate", async ({ request }) => {
      const body = await request.json() as EstimateDraftInput;
      first.saves.push(body);
      first.state.estimate = { ...first.state.estimate, ...body, version: first.state.estimate.version! + 1,
        quotationApprovalState: "revision_draft", currentQuotationApproved: false, requiresClientReapproval: true,
        quotationApprovalSource: null, currentQuotationApproval: null,
        capabilities: { canUnlockQuotation: false, canPublishQuotation: true, canPrepareQuotationSubmission: true },
        lineItems: body.lineItems.map(line => line.source === "configuration"
          ? { mainLineName: line.mainLineId === "addition" ? "Additional finish" : line.mainLineId, mainBasketName: line.mainBasketId === "new-basket" ? "Woodwork" : "Interiors", subBasketName: line.subBasketId === "new-sub" ? "Doors" : "Finishes", uomName: "units", uomDecimalScale: 0, ...first.state.estimate.lineItems.find(saved => saved.id === line.id), ...line, id: line.id ?? `${line.mainLineId}-${line.roomId}` } as ConfiguredEstimateLine : line) };
      return HttpResponse.json({ data: first.state.estimate });
    }));
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Add items" }));
    await user.click(await selectPickerLine(user, "Woodwork", "Doors", "Additional finish"));
    expect(screen.getByRole("spinbutton", { name: /Quantity.*Additional finish.*Living Room/i })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Submit" }));
    await screen.findByText("Submitted for approval. Portal access is unconfirmed.");
    expect(first.saves).toHaveLength(1);
    expect(first.state.estimate.selectedMainBasketIds).toEqual(["basket", "new-basket"]);
    expect(first.state.estimate.selectedMainBasketClassifications).toContainEqual({ mainBasketId: "new-basket", classification: "standard" });
    const added = first.state.estimate.lineItems.filter(line => !existing.some(saved => saved.id === line.id));
    expect(added).toEqual([expect.objectContaining({ mainLineId: "addition", roomId: "living", included: true })]);
    for (const line of existing) expect(first.state.estimate.lineItems).toContainEqual(expect.objectContaining(line));
    expect(first.state.estimate.estimation!.preApproval).toEqual(approved);
    expect(first.submits).toEqual([{ expectedVersion: 8 }]);
    const saved = structuredClone(first.state.estimate);
    first.unmount();

    const reloaded = setup(saved, structuredClone(requirements), catalogue);
    await waitFor(() => expect(screen.getByText("Additional finish")).toBeVisible());
    expect(screen.queryByText("Unrelated finish")).not.toBeInTheDocument();
    await user.click(within(screen.getByRole("navigation", { name: "Rooms" })).getByRole("button", { name: /Bedroom/ }));
    expect(screen.queryByText("Additional finish")).not.toBeInTheDocument();
    expect(reloaded.state.estimate.lineItems).toContainEqual(expect.objectContaining({ id: "visible-bedroom", quantity: 3 }));
    expect(screen.queryByRole("button", { name: "Submit" })).not.toBeInTheDocument();
    expect(reloaded.submits).toEqual([]);
    expect(reloaded.saves).toEqual([]);
    expect(reloaded.state.estimate.estimation).toMatchObject({ preApproval: approved, status: "sent_to_client", pendingReviewRoundId: "post-round" });
    expect(reloaded.state.estimate.lineItems.filter(line => line.source === "configuration" && line.mainLineId === "addition")).toHaveLength(1);
  });

  it.each([false, true])("undoes a new-basket addition without losing explicit parent selection (%s)", async explicitlySelected => {
    const { draft, catalogue } = configuredFixture();
    const source = catalogue.items[0]!.subBaskets[0]!.mainLines[0]!;
    catalogue.items.push({ id: "new-basket", name: "Woodwork", displayOrder: 2,
      subBaskets: [{ id: "new-sub", basketId: "new-basket", name: "Doors", displayOrder: 1,
        mainLines: [{ ...source, basketId: "new-basket", subBasketId: "new-sub", id: "addition", mainLineId: "addition", name: "Additional finish", revisionId: "revision-addition" }] }] });
    if (explicitlySelected) draft.selectedMainBasketIds!.push("new-basket");
    const expectedBaskets = [...draft.selectedMainBasketIds!];
    const { saves } = setup(draft, structuredClone(requirements), catalogue);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Add items" }));
    await user.click(await selectPickerLine(user, "Woodwork", "Doors", "Additional finish"));
    await user.click(screen.getByRole("checkbox", { name: /Additional finish/ }));
    expect(screen.queryByRole("spinbutton", { name: /Additional finish/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Submit" }));
    await screen.findByText("Submitted for approval. Portal access is unconfirmed.");
    expect(saves).toHaveLength(1);
    expect(saves[0]).toMatchObject({ selectedMainBasketIds: expectedBaskets });
    expect((saves[0] as EstimateDraftInput).lineItems).not.toContainEqual(expect.objectContaining({ mainLineId: "addition" }));
  });

  it("keeps both rapid additions from different new baskets and ignores a repeated Add", async () => {
    const { draft, catalogue } = configuredFixture();
    const source = catalogue.items[0]!.subBaskets[0]!.mainLines[0]!;
    for (const suffix of ["A", "B"]) catalogue.items.push({ id: `basket-${suffix}`, name: `Extra ${suffix}`, displayOrder: 2,
      subBaskets: [{ id: `sub-${suffix}`, basketId: `basket-${suffix}`, name: `Sub ${suffix}`, displayOrder: 1,
        mainLines: [{ ...source, basketId: `basket-${suffix}`, subBasketId: `sub-${suffix}`, id: `addition-${suffix}`, mainLineId: `addition-${suffix}`, name: `Additional ${suffix}`, revisionId: `revision-${suffix}` }] }] });
    const { saves } = setup(draft, structuredClone(requirements), catalogue);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Add items" }));
    const first = await selectPickerLine(user, "Extra A", "Sub A", "Additional A");
    act(() => { first.click(); first.click(); });
    await user.click(screen.getByRole("button", { name: "Add items" }));
    await user.click(await selectPickerLine(user, "Extra B", "Sub B", "Additional B"));
    await user.click(screen.getByRole("button", { name: "Submit" }));
    await screen.findByText("Submitted for approval. Portal access is unconfirmed.");
    const saved = saves[0] as EstimateDraftInput;
    expect(saved.selectedMainBasketIds).toEqual(["basket", "basket-A", "basket-B"]);
    expect(saved.lineItems.filter(line => line.source === "configuration" && line.mainLineId.startsWith("addition")))
      .toEqual([expect.objectContaining({ mainLineId: "addition-A", roomId: "living", included: true }),
        expect.objectContaining({ mainLineId: "addition-B", roomId: "living", included: true })]);
  });

  it("recovers an invalid quantity after excluding a saved item without including it again", async () => {
    const { draft, catalogue } = configuredFixture();
    const { saves } = setup(draft, structuredClone(requirements), catalogue);
    const user = userEvent.setup();
    await screen.findByRole("spinbutton", { name: /Quantity.*Visible finish.*Living Room/i });
    await waitFor(() => expect(screen.getByRole("button", { name: "Submit" })).not.toHaveAttribute("aria-describedby"));
    await user.clear(screen.getByRole("spinbutton", { name: /Quantity.*Visible finish.*Living Room/i }));
    await user.click(screen.getByRole("checkbox", { name: /Visible finish/ }));
    const recovery = await screen.findByRole("region", { name: "Excluded items needing review" });
    expect(within(recovery).getByRole("checkbox", { name: /Visible finish/ })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Submit" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(saves).toEqual([]);
    const excludedQuantity = within(recovery).getByRole("spinbutton", { name: /Quantity.*Visible finish.*Living Room/i });
    await user.type(excludedQuantity, "23");
    expect(excludedQuantity).toHaveValue(23);
    expect(screen.getByRole("button", { name: "Submit" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Submit" }));
    await screen.findByText("Submitted for approval. Portal access is unconfirmed.");
    expect((saves[0] as EstimateDraftInput).lineItems).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "visible-living", quantity: 23, included: false }),
      expect.objectContaining({ id: "visible-bedroom", quantity: 3, included: true })
    ]));
    expect(screen.queryByRole("region", { name: "Excluded items needing review" })).not.toBeInTheDocument();
  });

  it("exposes an excluded saved item's changed unit for explicit quantity review before saving", async () => {
    const { draft, catalogue } = configuredFixture();
    draft.lineItems = draft.lineItems.map(line => line.id === "internal-living" ? { ...line, included: false } : line);
    const item = catalogue.items[0]!.subBaskets[0]!.mainLines.find(line => line.mainLineId === "internal")!;
    item.uom = { id: "new-unit", code: "SQFT", name: "sq ft", decimalScale: 2 };
    const { saves } = setup(draft, structuredClone(requirements), catalogue);
    const user = userEvent.setup();
    const recovery = await screen.findByRole("region", { name: "Excluded items needing review" });
    expect(within(recovery).getByText(/Unit changed from units to sq ft/)).toBeVisible();
    expect(within(recovery).getByRole("checkbox", { name: /Internal finish/ })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Submit" })).toBeEnabled();
    const quantity = within(recovery).getByRole("spinbutton", { name: /Quantity.*Internal finish.*Living Room/i });
    await user.clear(quantity); await user.type(quantity, "3.5");
    expect(quantity).toHaveValue(3.5);
    expect(screen.getByRole("button", { name: "Submit" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Finish reviewing excluded items" }));
    expect(screen.queryByRole("region", { name: "Excluded items needing review" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add items" })).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Submit" }));
    await screen.findByText("Submitted for approval. Portal access is unconfirmed.");
    expect((saves[0] as EstimateDraftInput).lineItems).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "internal-living", uomId: "new-unit", quantity: 3.5, included: false })
    ]));
  });

  it.each([403, 503])("preserves dirty exit protection and input after lead refresh failure %s", async status => {
    const { draft, catalogue } = configuredFixture();
    const data = setup(draft, structuredClone(requirements), catalogue);
    const user = userEvent.setup();
    const quantity = () => screen.getByRole("spinbutton", { name: /Quantity.*Visible finish.*Living Room/i });
    await waitFor(() => expect(quantity()).toBeEnabled());
    await user.clear(quantity()); await user.type(quantity(), "8");
    let unavailable = true;
    server.use(http.get("/api/v1/leads/lead-one", () => unavailable
      ? HttpResponse.json({ error: { code: "LEAD_UNAVAILABLE", message: "Lead unavailable" } }, { status })
      : HttpResponse.json({ data: { id: "lead-one", projectId: "project-one", clientName: "Sample client", projectName: "Sample project", propertyType: "2BHK", estimationWorkflowVersion: 2 } })));
    await act(async () => { await data.getClient().invalidateQueries({ queryKey: leadKeys.detail("lead-one") }); });
    await screen.findByText(/We couldn't load this lead/);
    expect(screen.queryByRole("spinbutton", { name: /Quantity.*Visible finish/ })).not.toBeInTheDocument();
    const unload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
    unavailable = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(quantity()).toHaveValue(8));
    expect(data.saves).toEqual([]);
  });

  it("saves once before returning to baskets, keeps the selected room, and restores the edited quantity", async () => {
    const { draft, catalogue } = configuredFixture();
    const data = setup(draft, structuredClone(requirements), catalogue);
    const user = userEvent.setup();
    await screen.findByRole("spinbutton", { name: /Quantity.*Visible finish.*Living Room/i });
    await user.click(screen.getByRole("button", { name: /Bedroom.*sqft/i }));
    const quantity = screen.getByRole("spinbutton", { name: /Quantity.*Visible finish.*Bedroom/i });
    await user.clear(quantity); await user.type(quantity, "9");
    let finish!: () => void;
    data.pauseSave(new Promise<void>(resolve => { finish = resolve; }));
    await user.dblClick(screen.getByRole("button", { name: "Save and edit baskets" }));
    await waitFor(() => expect(data.saves).toHaveLength(1));
    expect(screen.queryByRole("heading", { name: "Configure estimate" })).not.toBeInTheDocument();
    expect(quantity).toBeDisabled();
    await act(async () => finish());
    expect(await screen.findByRole("heading", { name: "Configure estimate" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Save draft" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Continue to item selection" }));
    expect(screen.getByRole("region", { name: "Estimate items for Bedroom" })).toBeVisible();
    expect(screen.getByRole("spinbutton", { name: /Quantity.*Visible finish.*Bedroom/i })).toHaveValue(9);
    expect((data.saves[0] as EstimateDraftInput).lineItems).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "visible-bedroom", quantity: 9 }), expect.objectContaining({ id: "visible-living", quantity: 2 })
    ]));
    expect(data.submits).toEqual([]);
  });

  it("confirms a Sub Basket removal for the full current room despite search, saves from setup, and keeps the other room", async () => {
    const { draft, catalogue } = configuredFixture();
    const data = setup(draft, structuredClone(requirements), catalogue);
    const user = userEvent.setup();
    await screen.findByRole("spinbutton", { name: /Quantity.*Visible finish.*Living Room/i });
    await user.type(screen.getByRole("searchbox", { name: "Search estimate items" }), "Visible");
    expect(screen.queryByText("Internal finish")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Remove Finishes Sub Basket from Living Room" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Remove Finishes in Living Room?" });
    expect(dialog).toHaveTextContent("All selected items in this Sub Basket will be removed from this room");
    await user.click(within(dialog).getByRole("button", { name: "Remove from estimate" }));
    expect(screen.queryByRole("checkbox", { name: /Visible finish/ })).not.toBeInTheDocument();
    await user.clear(screen.getByRole("searchbox", { name: "Search estimate items" }));
    expect(screen.queryByRole("checkbox", { name: /Internal finish/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save and edit baskets" }));
    await screen.findByRole("heading", { name: "Configure estimate" });
    expect(screen.queryByRole("button", { name: "Save draft" })).not.toBeInTheDocument();
    expect(data.saves).toHaveLength(1);
    const savedLines = (data.saves[0] as EstimateDraftInput).lineItems;
    expect(savedLines).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "visible-living", included: false, quantity: 2 }),
      expect.objectContaining({ id: "internal-living", included: false, quantity: 1 }),
      expect.objectContaining({ id: "visible-bedroom", included: true, quantity: 3 })
    ]));
    const stored = structuredClone(data.state.estimate);
    data.unmount();
    setup(stored, structuredClone(requirements), catalogue);
    await screen.findByRole("button", { name: "Add items" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Submit" })).not.toHaveAttribute("aria-describedby"));
    expect(screen.queryByRole("checkbox", { name: /Visible finish/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /Internal finish/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Bedroom.*sqft/i }));
    expect(screen.getByRole("checkbox", { name: /Visible finish/ })).toBeChecked();
    expect(screen.getByRole("spinbutton", { name: /Quantity.*Visible finish.*Bedroom/i })).toHaveValue(3);
    expect(data.submits).toEqual([]);
  });

  it("stays in item selection after a rejected navigation save and retries the preserved input", async () => {
    const { draft, catalogue } = configuredFixture();
    const data = setup(draft, structuredClone(requirements), catalogue);
    const user = userEvent.setup();
    const quantity = () => screen.getByRole("spinbutton", { name: /Quantity.*Visible finish.*Living Room/i });
    await waitFor(() => expect(quantity()).toBeEnabled());
    await user.clear(quantity()); await user.type(quantity(), "8");
    data.failSave(422);
    await user.click(screen.getByRole("button", { name: "Save and edit baskets" }));
    expect(await screen.findByText("Review this estimate before saving.")).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Configure estimate" })).not.toBeInTheDocument();
    expect(quantity()).toHaveValue(8);
    expect(quantity()).toBeEnabled();
    data.allowSave();
    await user.click(screen.getByRole("button", { name: "Save and edit baskets" }));
    await screen.findByRole("heading", { name: "Configure estimate" });
    expect(data.saves).toHaveLength(2);
    expect((data.saves[1] as EstimateDraftInput).lineItems).toEqual(expect.arrayContaining([expect.objectContaining({ id: "visible-living", quantity: 8 })]));
  });

  it("verifies an unknown committed save before permitting navigation without resubmitting", async () => {
    const { draft, catalogue } = configuredFixture();
    const data = setup(draft, structuredClone(requirements), catalogue);
    const user = userEvent.setup();
    const quantity = () => screen.getByRole("spinbutton", { name: /Quantity.*Visible finish.*Living Room/i });
    await waitFor(() => expect(quantity()).toBeEnabled());
    await user.clear(quantity()); await user.type(quantity(), "6");
    data.failSave(503, true);
    await user.click(screen.getByRole("button", { name: "Save and edit baskets" }));
    await screen.findByRole("button", { name: "Verify saved estimate" });
    expect(screen.queryByRole("heading", { name: "Configure estimate" })).not.toBeInTheDocument();
    expect(quantity()).toHaveValue(6);
    expect(screen.getByRole("button", { name: "Submit" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(data.submits).toEqual([]); expect(data.saves).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Verify saved estimate" }));
    expect(await screen.findByText("Estimate save confirmed. You can continue editing.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Edit baskets" }));
    await screen.findByRole("heading", { name: "Configure estimate" });
    expect(data.saves).toHaveLength(1);
    expect(data.submits).toEqual([]);
  });

  it("preserves a local quantity edit when the saved manual price remains incomplete", async () => {
    const { draft, catalogue } = configuredFixture();
    draft.lineItems = draft.lineItems.map(line => line.id === "visible-living"
      ? { ...line, rateSource: "manual" as const, ratePaise: null, rate: null, amountPaise: null, amount: null } as ConfiguredEstimateLine : line);
    const { state, getClient } = setup(draft, structuredClone(requirements), catalogue);
    const rate = () => screen.getByRole("textbox", { name: /selling rate.*visible finish.*living room/i });
    const quantity = () => screen.getByRole("spinbutton", { name: /quantity.*visible finish.*living room/i });
    await waitFor(() => expect(quantity()).toBeEnabled());
    expect(rate()).toBeDisabled();
    expect(rate()).toHaveValue("");
    await userEvent.clear(quantity()); await userEvent.type(quantity(), "12");
    state.estimate = { ...state.estimate, version: 8 };
    await act(async () => { await getClient().refetchQueries({ queryKey: leadKeys.estimate("lead-one") }); await getClient().refetchQueries({ queryKey: ["quotation", "project-one"] }); });
    expect((await screen.findAllByText(/Your local edits are preserved/))[0]).toBeVisible();
    expect(rate()).toHaveValue("");
    expect(quantity()).toHaveValue(12);
    expect(screen.getByRole("button", { name: "Submit" })).toBeEnabled();
  });

  it("preserves editable rows excluded from the save payload, including after saving selected items", async () => {
    authState.user.role = "estimator_sales";
    const { draft, catalogue } = configuredFixture();
    draft.estimation = { ...draft.estimation!, phase: "pre", preApproval: null };
    catalogue.items[0]!.subBaskets[0]!.mainLines.find(line => line.mainLineId === "internal")!.showByDefault = true;
    draft.lineItems = draft.lineItems.filter(line => line.id !== "internal-living");
    const { state, getClient, saves } = setup(draft, structuredClone(requirements), catalogue);
    const quantity = () => screen.getByRole("spinbutton", { name: /quantity.*internal finish.*living room/i });
    await userEvent.click(await screen.findByRole("checkbox", { name: /Internal finish/ }));
    expect(quantity()).toHaveValue(null);
    expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
    await userEvent.type(quantity(), "7");
    await waitFor(() => expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled());
    await userEvent.click(screen.getByRole("checkbox", { name: /Internal finish/ }));
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Estimate draft saved.");
    expect((saves[0] as EstimateDraftInput).lineItems.some(line => line.source === "configuration" && line.mainLineId === "internal")).toBe(false);
    state.estimate = { ...state.estimate, version: 9 };
    await act(async () => { await getClient().refetchQueries({ queryKey: leadKeys.estimate("lead-one") }); await getClient().refetchQueries({ queryKey: ["quotation", "project-one"] }); });
    expect((await screen.findAllByText(/Your local edits are preserved/))[0]).toBeVisible();
    expect(screen.getByRole("checkbox", { name: /Internal finish/ })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
  });

  it("retains a later quantity edit while an earlier save with an incomplete price is in flight", async () => {
    authState.user.role = "estimator_sales";
    const { draft, catalogue } = configuredFixture();
    draft.estimation = { ...draft.estimation!, phase: "pre", preApproval: null };
    draft.lineItems = draft.lineItems.map(line => line.id === "visible-living"
      ? { ...line, rateSource: "manual" as const, ratePaise: null, rate: null, amountPaise: null, amount: null } as ConfiguredEstimateLine : line);
    const { state, getClient, saves, pauseSave } = setup(draft, structuredClone(requirements), catalogue);
    let finish!: () => void;
    pauseSave(new Promise(resolve => { finish = resolve; }));
    const rate = () => screen.getByRole("textbox", { name: /selling rate.*visible finish.*living room/i });
    const quantity = () => screen.getByRole("spinbutton", { name: /quantity.*visible finish.*living room/i });
    await screen.findByRole("textbox", { name: /selling rate.*visible finish.*living room/i });
    expect(rate()).toBeDisabled();
    await waitFor(() => expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled());
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(saves).toHaveLength(1));
    await userEvent.clear(quantity()); await userEvent.type(quantity(), "12");
    await act(async () => finish());
    await screen.findByText("Estimate draft saved.");
    expect(rate()).toHaveValue("");
    expect(quantity()).toHaveValue(12);
    expect((saves[0] as EstimateDraftInput).lineItems.find(line => line.id === "visible-living")?.quantity).toBe(2);
    state.estimate = { ...state.estimate, version: 9 };
    await act(async () => { await getClient().refetchQueries({ queryKey: leadKeys.estimate("lead-one") }); await getClient().refetchQueries({ queryKey: ["quotation", "project-one"] }); });
    expect((await screen.findAllByText(/Your local edits are preserved/))[0]).toBeVisible();
    expect(rate()).toHaveValue("");
    expect(quantity()).toHaveValue(12);
  });

  it("refreshes after the actual configured edits have been saved", async () => {
    authState.user.role = "estimator_sales";
    const { draft, catalogue } = configuredFixture();
    draft.estimation = { ...draft.estimation!, phase: "pre", preApproval: null };
    const { state, getClient } = setup(draft, structuredClone(requirements), catalogue);
    const quantity = () => screen.getByRole("spinbutton", { name: /quantity.*visible finish.*living room/i });
    await screen.findByRole("spinbutton", { name: /quantity.*visible finish.*living room/i });
    await waitFor(() => expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled());
    await userEvent.clear(quantity()); await userEvent.type(quantity(), "7");
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Estimate draft saved.");
    state.estimate = { ...state.estimate, version: 9,
      lineItems: state.estimate.lineItems.map(line => line.id === "visible-living" ? { ...line, quantity: 5 } : line) };
    await act(async () => { await getClient().refetchQueries({ queryKey: leadKeys.estimate("lead-one") }); await getClient().refetchQueries({ queryKey: ["quotation", "project-one"] }); });
    await waitFor(() => expect(quantity()).toHaveValue(5));
    expect(screen.queryByText("Your local edits are preserved. Review or copy them before reloading.")).not.toBeInTheDocument();
  });

  it("refreshes untouched configured rows across rooms when catalogue order differs from saved order", async () => {
    const { draft, catalogue } = configuredFixture();
    const { state, getClient } = setup(draft, structuredClone(requirements), catalogue);
    await screen.findByRole("spinbutton", { name: /quantity.*visible finish.*living room/i });
    const quantity = () => screen.getByRole("spinbutton", { name: /quantity.*visible finish.*living room/i });
    await waitFor(() => expect(screen.getByRole("button", { name: "Submit" })).not.toHaveAttribute("aria-describedby"));
    expect(quantity()).toHaveValue(2);
    for (const nextQuantity of [4, 5]) {
      state.estimate = { ...state.estimate, version: state.estimate.version! + 1,
        lineItems: state.estimate.lineItems.map(line => line.id === "visible-living" ? { ...line, quantity: nextQuantity } : line) };
      await act(async () => { await getClient().refetchQueries({ queryKey: leadKeys.estimate("lead-one") }); await getClient().refetchQueries({ queryKey: ["quotation", "project-one"] }); });
      await waitFor(() => expect(quantity()).toHaveValue(nextQuantity));
      expect(screen.queryByText("Your local edits are preserved. Review or copy them before reloading.")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Submit" })).toBeEnabled();
    }
  });

  it("preserves edited configured rows and rejects a silent rebase when another session saves", async () => {
    const { draft, catalogue } = configuredFixture();
    const { state, getClient, saves } = setup(draft, structuredClone(requirements), catalogue);
    await screen.findByRole("spinbutton", { name: /quantity.*visible finish.*living room/i });
    const quantity = () => screen.getByRole("spinbutton", { name: /quantity.*visible finish.*living room/i });
    await waitFor(() => expect(screen.getByRole("button", { name: "Submit" })).not.toHaveAttribute("aria-describedby"));
    await userEvent.clear(quantity()); await userEvent.type(quantity(), "9");
    state.estimate = { ...state.estimate, version: 8,
      lineItems: state.estimate.lineItems.map(line => line.id === "visible-living" ? { ...line, quantity: 4 } : line) };
    await act(async () => { await getClient().refetchQueries({ queryKey: leadKeys.estimate("lead-one") }); await getClient().refetchQueries({ queryKey: ["quotation", "project-one"] }); });
    expect(quantity()).toHaveValue(9);
    expect((await screen.findAllByText(/Your local edits are preserved/))[0]).toBeVisible();
    expect(screen.getByRole("button", { name: "Submit" })).toBeEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Submit" })); expect(saves).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Reload saved estimate (discard edits)" }));
    await waitFor(() => expect(quantity()).toHaveValue(4));
  });

  it("refreshes an untouched form when a newer saved revision arrives", async () => {
    const { state, getClient } = setup();
    const quantity = await screen.findByRole("spinbutton", { name: /false ceiling.*quantity/i });
    expect(quantity).toHaveValue(200);
    state.estimate = { ...state.estimate, version: 8, lineItems: state.estimate.lineItems.map(line => ({ ...line, quantity: 300 })) };
    await act(async () => { await getClient().refetchQueries({ queryKey: leadKeys.estimate("lead-one") }); await getClient().refetchQueries({ queryKey: ["quotation", "project-one"] }); });
    await waitFor(() => expect(quantity).toHaveValue(300));
    expect(screen.queryByText("Your local edits are preserved. Review or copy them before reloading.")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Submit" })).toBeEnabled();
  });

  it("allows the server-authorized primary Designer to send a v3 post quotation before drawing approval", async () => {
    const { saves, submits } = setup({ ...estimate, quotationApprovalState: "revision_draft", currentQuotationApproved: false,
      requiresClientReapproval: true, quotationApprovalSource: null, currentQuotationApproval: null,
      capabilities: { canUnlockQuotation: false, canPublishQuotation: true }, designPlanStatus: "assigned", estimation: { ...estimate.estimation!, workflowVersion: 3, pricedRevision: 2, approvedDesignScopeRevision: null } });
    await waitFor(() => expect(screen.getByRole("button", { name: "Submit" })).not.toHaveAttribute("aria-describedby"));
    expect(screen.queryByText(/Final submission is waiting/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Submit" }));
    await waitFor(() => expect(submits).toEqual([{ expectedVersion: 8 }]));
    expect(saves).toHaveLength(1);
  });

  it("does not offer a second Client submission while the unchanged initial approval is current", async () => {
    const current = { kind: "initial_unchanged" as const, reviewRoundId: "pre-round", estimateVersion: 7, approvedAt: "2026-11-04T08:00:00Z" };
    const { submits } = setup({ ...estimate, quotationApprovalState: "initial_current", currentQuotationApproved: true,
      requiresClientReapproval: false, quotationApprovalSource: "initial_unchanged", currentQuotationApproval: current,
      capabilities: { canUnlockQuotation: false, canPublishQuotation: true, canPrepareQuotationSubmission: true }, designPlanStatus: "assigned",
      estimation: { ...estimate.estimation!, workflowVersion: 3, pricedRevision: 2, approvedDesignScopeRevision: null } });
    expect(await screen.findByText("Initial estimate approved. No quotation changes require Client review.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Save draft" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Submit" })).toBeEnabled();
    expect(submits).toEqual([]);
  });

  it("keeps Sales post-quotation read-only without a Designer change request", async () => {
    authState.user.role = "estimator_sales";
    const { saves, submits } = setup({ ...estimate, capabilities: { canUnlockQuotation: false, canPublishQuotation: false }, estimation: { ...estimate.estimation!, workflowVersion: 3, pricedRevision: 2 } });
    const quantity = await screen.findByRole("spinbutton", { name: /false ceiling.*quantity/i });
    expect(quantity).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Submit" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save draft" })).not.toBeInTheDocument();
    expect(saves).toEqual([]);
    expect(submits).toEqual([]);
  });

  it("hides the ready-for-client shortcut when the backend denies v3 publication", async () => {
    setup({ ...estimate, status: "ready_for_client", capabilities: { canUnlockQuotation: false, canPublishQuotation: false }, estimation: { ...estimate.estimation!, workflowVersion: 3, pricedRevision: 2, status: "ready_for_client" } });
    await screen.findByRole("spinbutton", { name: /false ceiling.*quantity/i });
    expect(screen.queryByRole("button", { name: "Send to client" })).not.toBeInTheDocument();
  });

  it("requires an explicit Sales approve-and-send action for the first v3 quotation", async () => {
    authState.user.role = "estimator_sales";
    const { submits } = setup({ ...estimate, capabilities: { canUnlockQuotation: false, canPublishQuotation: true }, designPlanStatus: "pending_assignment", estimation: { ...estimate.estimation!, workflowVersion: 3, phase: "pre", pricedRevision: 1, preApproval: null, approvedDesignScopeRevision: null } });
    await userEvent.click(await screen.findByRole("button", { name: "Submit" }));
    const checklist = await screen.findByRole("dialog", { name: "Before submitting your estimate" });
    for (const checkbox of within(checklist).getAllByRole("checkbox")) await userEvent.click(checkbox);
    await userEvent.click(within(checklist).getByRole("button", { name: "Confirm and submit" }));
    await waitFor(() => expect(submits).toEqual([{ expectedVersion: 8, approveSales: true }]));
  });

  it("submits the just-saved version and retains the assigned designer workspace", async () => {
    const { saves, submits } = setup(); const user = userEvent.setup();
    const quantity = await screen.findByRole("spinbutton", { name: /false ceiling.*quantity/i });
    await user.clear(quantity); await user.type(quantity, "120");
    await user.click(screen.getByRole("button", { name: "Submit" }));
    await waitFor(() => expect(submits).toEqual([{ expectedVersion: 8 }]));
    expect(saves[0]).toMatchObject({ expectedVersion: 7, lineItems: [expect.objectContaining({ quantity: 120 })] });
    expect(screen.queryByRole("button", { name: "Submit" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^(?:Save and edit|Edit|View) baskets$/ }));
    expect(screen.getByRole("link", { name: "Back to design plans" })).toHaveAttribute("href", "/designer/design-plans");
  });

  it("preserves unsaved values and blocks rebasing silently after a background version update", async () => {
    const { state, getClient, saves } = setup(); const user = userEvent.setup();
    const quantity = await screen.findByRole("spinbutton", { name: /false ceiling.*quantity/i });
    await user.clear(quantity); await user.type(quantity, "123");
    state.estimate = { ...state.estimate, version: 8, lineItems: state.estimate.lineItems.map((line) => ({ ...line, quantity: 300 })) };
    await act(async () => { await getClient().refetchQueries({ queryKey: leadKeys.estimate("lead-one") }); await getClient().refetchQueries({ queryKey: ["quotation", "project-one"] }); });
    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(screen.getByRole("button", { name: "Submit" })).toHaveAccessibleDescription(/Reload the latest saved estimate/);
    expect(quantity).toHaveValue(123); expect(saves).toEqual([]);
    expect(screen.getAllByText(/Your local edits are preserved/)[0]).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Reload saved estimate (discard edits)" }));
    await waitFor(() => expect(quantity).toHaveValue(300)); expect(screen.getByRole("button", { name: "Submit" })).toBeEnabled();
  });

  it("keeps final-closed estimates readonly despite an editable physical status", async () => {
    setup({ ...estimate, estimation: { ...estimate.estimation!, editClosedAt: "2026-10-13T12:00:00Z" } });
    expect(await screen.findByRole("spinbutton", { name: /false ceiling.*quantity/i })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Submit" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Submit" })).not.toBeInTheDocument();
  });

  it("blocks final publication when design has not approved the current scope", async () => {
    const data = setup({ ...estimate, estimation: { ...estimate.estimation!, approvedDesignScopeRevision: 1 } });
    const submit = await screen.findByRole("button", { name: "Submit" });
    expect(submit).toBeEnabled(); await userEvent.click(submit);
    expect(submit).toHaveAccessibleDescription(/Revised design approval is required/);
    expect(data.saves).toEqual([]); expect(data.submits).toEqual([]);
    expect(screen.queryByRole("button", { name: "Save draft" })).not.toBeInTheDocument();
  });
});

it("keeps approved Sales estimates read-only until the Designer requests a saved item change", async () => {
  authState.user.role = "estimator_sales";
  const { draft, catalogue } = configuredFixture();
  const data = setup(draft, structuredClone(requirements), catalogue);
  const approval = draft.estimation!.preApproval!;
  await act(async () => {
    data.state.estimate = {
      ...draft, quotationApprovalState: "initial_current", quotationApprovalSource: "initial_unchanged",
      currentQuotationApproved: true, requiresClientReapproval: false,
      currentQuotationApproval: { ...approval, kind: "initial_unchanged" },
      capabilities: { canUnlockQuotation: false, canPublishQuotation: false, canSaveEstimateDraft: false }
    };
    await data.getClient().invalidateQueries({ queryKey: leadKeys.estimate("lead-one") });
  });
  expect(await screen.findByRole("button", { name: "View quotation PDF" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Save draft" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Submit" })).not.toBeInTheDocument();

  await act(async () => {
    data.state.estimate = {
      ...data.state.estimate, version: 8,
      salesRevisionRequest: { lineId: "visible-living", reason: "Update the confirmed quantity" },
      capabilities: { canUnlockQuotation: false, canPrepareQuotationSubmission: true, canPublishQuotation: false, canSaveEstimateDraft: true }
    };
    await data.getClient().invalidateQueries();
  });
  const request = await screen.findByRole("region", { name: "Designer change request" });
  expect(within(request).getByText("Update the confirmed quantity")).toBeVisible();
  expect(within(request).queryByText("Internal finish")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Submit" })).toBeVisible();

  const user = userEvent.setup();
  const quantity = within(request).getByRole("spinbutton", { name: /Quantity.*Visible finish.*Living Room/ });
  expect(screen.getAllByRole("spinbutton", { name: /Quantity.*Visible finish.*Living Room/ }).filter(element => element !== quantity).every(element => element.hasAttribute("disabled"))).toBe(true);
  await user.clear(quantity);
  await user.type(quantity, "4");
  const submit = screen.getByRole("button", { name: "Submit" });
  await waitFor(() => expect(submit).not.toHaveAttribute("aria-describedby"));
  await user.click(submit);
  const checklist = await screen.findByRole("dialog", { name: "Before submitting your estimate" });
  for (const checkbox of within(checklist).getAllByRole("checkbox")) await user.click(checkbox);
  await user.click(within(checklist).getByRole("button", { name: "Confirm and submit" }));
  await waitFor(() => expect(data.submits).toEqual([{ expectedVersion: 9, revisionReason: "Update the confirmed quantity" }]));
  expect((data.saves[0] as EstimateDraftSaveInput).lineItems.map(({ id, quantity }) => [id, quantity]))
    .toEqual([["visible-living", 4], ["visible-bedroom", 3], ["internal-living", 1]]);
  await waitFor(() => expect(screen.queryByRole("button", { name: "Submit" })).not.toBeInTheDocument());
  expect(screen.queryByRole("button", { name: "Save draft" })).not.toBeInTheDocument();
});

it("sends and withdraws a Sales change request for the Designer's selected existing item", async () => {
  const { draft, catalogue } = configuredFixture();
  draft.capabilities!.canRequestSalesEstimateRevision = true;
  const data = setup(draft, structuredClone(requirements), catalogue, {
    leadId: "lead-one",
    designerChange: { mode: "edit", reason: "", estimateId: draft.id, projectId: draft.projectId! }
  });
  const writes: unknown[] = [];
  server.use(
    http.post("/api/v1/leads/lead-one/estimate/sales-revision-request", async ({ request }) => {
      const body = await request.json() as { lineId: string; reason: string };
      writes.push(body);
      data.state.estimate = { ...data.state.estimate, version: 8, salesRevisionRequest: { lineId: body.lineId, reason: body.reason } };
      return HttpResponse.json({ data: data.state.estimate });
    }),
    http.delete("/api/v1/leads/lead-one/estimate/sales-revision-request", async ({ request }) => {
      writes.push(await request.json());
      data.state.estimate = { ...data.state.estimate, version: 9, salesRevisionRequest: undefined };
      return HttpResponse.json({ data: data.state.estimate });
    })
  );
  const user = userEvent.setup();
  const send = await screen.findByRole("button", { name: "Request change from Sales" });
  expect(send).toBeDisabled();
  await user.selectOptions(screen.getByLabelText("Existing item"), await screen.findByRole("option", { name: "Visible finish · Living Room" }));
  await user.type(screen.getByRole("textbox", { name: "Reason for this item" }), "Confirm the ceiling quantity");
  await waitFor(() => expect(send).toBeEnabled());
  await user.click(send);
  await screen.findByText("Sales change requested. Confirm the ceiling quantity");
  const withdraw = screen.getByRole("button", { name: "Withdraw Sales request" });
  await waitFor(() => expect(withdraw).toBeEnabled());
  await user.click(withdraw);
  await screen.findByRole("button", { name: "Request change from Sales" });
  expect(writes).toEqual([{ expectedVersion: 7, lineId: "visible-living", reason: "Confirm the ceiling quantity" }, { expectedVersion: 8 }]);
  expect(data.saves).toEqual([]);
  expect(data.submits).toEqual([]);
});

it("prefills an approved line, previews the priced change and submits the reviewed proposal for approval", async () => {
  const { draft, catalogue } = configuredFixture();
  draft.capabilities!.canRequestExistingItemRevision = true;
  const originalQuantity = draft.lineItems.find(line => line.id === "visible-living")?.quantity;
  draft.existingItemRevisionBaseline = { lineItems: structuredClone(draft.lineItems.filter(line => line.id !== "visible-bedroom")) };
  const workingItem = draft.lineItems.find(line => line.id === "visible-living");
  if (!workingItem) throw new Error("The working item fixture is missing.");
  workingItem.quantity = 9;
  draft.quotationApprovalState = "initial_current";
  draft.currentQuotationApproved = true;
  draft.requiresClientReapproval = false;
  draft.quotationApprovalSource = "initial_unchanged";
  draft.currentQuotationApproval = { kind: "initial_unchanged", ...draft.estimation!.preApproval! };
  const data = setup(draft, structuredClone(requirements), catalogue, undefined, true);
  const requests: EstimateDraftSaveInput[] = [];
  const preview = {
    projectId: draft.projectId, estimateId: draft.id, lineId: "visible-living",
    reason: "Correct the approved quantity after measuring", status: "preview",
    originalLinePaise: 20000, proposedLinePaise: 40000, originalSubtotalPaise: 80000,
    proposedSubtotalPaise: 100000, approverRole: "super_admin", expectedVersion: 1, proposalDigest: "server-preview-digest"
  };
  server.use(http.put("/api/v1/leads/lead-one/estimate", async ({ request }) => {
    const input = await request.json() as EstimateDraftSaveInput;
    requests.push(input);
    if (input.existingItemRevision?.action === "submit") {
      data.state.estimate = {
        ...draft,
        existingItemRevision: { ...preview, projectId: draft.projectId!, status: "pending", approverRole: "super_admin", id: "revision-1" }
      };
      return HttpResponse.json({ data: data.state.estimate });
    }
    return HttpResponse.json({ data: { ...draft, existingItemRevision: preview } });
  }));
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Edit estimate" }));
  await user.click(screen.getByRole("radio", { name: "Edit existing item" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled());
  await user.click(screen.getByRole("button", { name: "Continue" }));
  await user.selectOptions(await screen.findByLabelText("Existing item"), await screen.findByRole("option", { name: "Visible finish · Living Room" }));
  expect(screen.getByRole("option", { name: "Visible finish · Bedroom" })).toHaveValue("visible-bedroom");
  const quantity = await screen.findByRole("spinbutton", { name: /Quantity.*Visible finish.*Living Room/ });
  expect(quantity).toHaveValue(originalQuantity);
  expect(screen.queryByRole("button", { name: "Send to Client" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Preview estimate change" })).toBeDisabled();
  await user.clear(quantity);
  await user.type(quantity, "4");
  expect(screen.getByRole("button", { name: "Preview estimate change" })).toBeDisabled();
  const reason = screen.getByRole("textbox", { name: "Reason for this item" });
  await user.type(reason, preview.reason);
  await user.click(screen.getByRole("button", { name: "Preview estimate change" }));
  expect(await screen.findByText("25.00%")).toBeVisible();
  expect(screen.getByText("Super Admin")).toBeVisible();
  await user.clear(quantity);
  await user.type(quantity, "5");
  expect(screen.queryByRole("button", { name: "Submit for approval" })).not.toBeInTheDocument();
  await user.clear(quantity);
  await user.type(quantity, "4");
  await user.clear(reason);
  await user.type(reason, preview.reason);
  expect(screen.queryByRole("button", { name: "Submit for approval" })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Preview estimate change" }));
  await user.click(await screen.findByRole("button", { name: "Submit for approval" }));
  expect(await screen.findByText("Awaiting internal approval")).toBeVisible();
  expect(requests.map(input => input.existingItemRevision)).toEqual([
    { action: "preview", lineId: "visible-living", reason: preview.reason },
    { action: "preview", lineId: "visible-living", reason: preview.reason },
    { action: "submit", lineId: "visible-living", reason: preview.reason, proposalDigest: preview.proposalDigest }
  ]);
  expect(requests.every(input => input.expectedVersion === 7)).toBe(true);
  expect(requests[0]?.designerDraftSubmission).toBeUndefined();
  expect(requests[1]?.designerDraftSubmission).toBeUndefined();
  expect(requests.at(-1)?.designerDraftSubmission).toMatchObject({ id: "private-draft", expectedDraftVersion: 1, requestId: expect.any(String) });
  expect(data.privateSaves).toHaveLength(1);
  expect(requests.at(-1)?.lineItems.find(line => line.id === "visible-living")?.quantity).toBe(4);
  expect(data.submits).toEqual([]);
});

it("converts a selected Standard item to Custom and submits the privately saved proposed rate", async () => {
  const { draft, catalogue } = configuredFixture();
  draft.capabilities!.canRequestExistingItemRevision = true;
  draft.existingItemRevisionBaseline = { lineItems: structuredClone(draft.lineItems) };
  const data = setup(draft, structuredClone(requirements), catalogue, undefined, true);
  const requests: EstimateDraftSaveInput[] = [];
  const why = "A custom finish is needed for the saved scope";
  server.use(http.put("/api/v1/leads/lead-one/estimate", async ({ request }) => {
    const input = await request.json() as EstimateDraftSaveInput;
    requests.push(input);
    const amountPaise = (input.existingItemRevision?.proposedCustomUnitRatePaise ?? 0) * 4;
    const revision = {
      projectId: draft.projectId!, estimateId: draft.id, lineId: "visible-living",
      reason: why, originalLinePaise: 4000, proposedLinePaise: amountPaise,
      originalSubtotalPaise: 12000, proposedSubtotalPaise: 8000 + amountPaise,
      approverRole: "super_admin" as const, expectedVersion: 1,
      proposalDigest: `price-${amountPaise}`
    };
    if (input.existingItemRevision?.action === "submit") {
      data.state.estimate = { ...draft, existingItemRevision: { ...revision, status: "pending", id: "custom-revision" } };
      return HttpResponse.json({ data: data.state.estimate });
    }
    return HttpResponse.json({ data: { ...draft, existingItemRevision: { ...revision, status: "preview" } } });
  }));
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Edit estimate" }));
  await user.click(screen.getByRole("radio", { name: "Edit existing item" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled());
  await user.click(screen.getByRole("button", { name: "Continue" }));
  await user.selectOptions(await screen.findByLabelText("Existing item"), await screen.findByRole("option", { name: "Visible finish · Living Room" }));
  const custom = screen.getByRole("radio", { name: /Custom item type.*Visible finish.*Living Room/ });
  await waitFor(() => expect(custom).toBeEnabled());
  await user.click(custom);
  const rateLabel = /Proposed Custom selling rate before GST.*Visible finish.*Living Room/;
  const rate = screen.getByRole("textbox", { name: rateLabel });
  const reason = screen.getByRole("textbox", { name: "Reason for this item" });
  await user.type(reason, why);
  expect(screen.getByText("Enter a proposed Custom unit rate to calculate the total.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Preview estimate change" })).toBeDisabled();
  await user.type(rate, "0");
  expect(screen.getByText("Enter a positive unit rate with up to two decimal places.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Preview estimate change" })).toBeDisabled();
  await user.clear(rate);
  await user.type(rate, "30.25");
  const quantity = screen.getByRole("spinbutton", { name: /Quantity.*Visible finish.*Living Room/ });
  await user.clear(quantity);
  await user.type(quantity, "4");
  expect(rate).toHaveValue("30.25");
  expect(screen.getByLabelText(/Amount for.*Visible finish.*Living Room/)).toHaveTextContent("₹142.78");
  await user.click(screen.getByRole("button", { name: "Save draft" }));
  await screen.findByText("Private draft saved.");
  expect(data.state.estimate.lineItems.find(line => line.id === "visible-living")).toMatchObject({ quantity: 2, ratePaise: 2000 });
  expect(data.privateSaves[0]).toMatchObject({
    input: { lineItems: expect.arrayContaining([expect.objectContaining({
      id: "visible-living", customizationType: "custom", quantity: 4, ratePaise: 3025
    })]) }
  });
  await user.click(screen.getByRole("button", { name: "Back to change options" }));
  await user.click(await screen.findByRole("button", { name: "Resume draft" }));
  const restoredRate = await screen.findByRole("textbox", { name: rateLabel });
  expect(restoredRate).toHaveValue("30.25");
  expect(screen.getByRole("textbox", { name: "Reason for this item" })).toHaveValue(why);
  const previewButton = screen.getByRole("button", { name: "Preview estimate change" });
  await waitFor(() => expect(previewButton).toBeEnabled());
  await user.click(previewButton);
  await screen.findByRole("button", { name: "Submit for approval" });
  await user.clear(restoredRate);
  await user.type(restoredRate, "32");
  expect(screen.queryByRole("button", { name: "Submit for approval" })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Preview estimate change" }));
  await user.click(await screen.findByRole("button", { name: "Submit for approval" }));
  expect(await screen.findByText("Awaiting internal approval")).toBeVisible();
  expect(requests.map(input => input.existingItemRevision)).toEqual([
    { action: "preview", lineId: "visible-living", reason: why, proposedCustomUnitRatePaise: 3025 },
    { action: "preview", lineId: "visible-living", reason: why, proposedCustomUnitRatePaise: 3200 },
    { action: "submit", lineId: "visible-living", reason: why, proposedCustomUnitRatePaise: 3200, proposalDigest: "price-12800" }
  ]);
  expect(requests.at(-1)?.lineItems.find(line => line.id === "visible-living")).toMatchObject({
    customizationType: "custom", quantity: 4, ratePaise: 3200
  });
  expect(data.submits).toEqual([]);
});

it("shows a valid Standard line total while another line's pricing is pending", async () => {
  const { draft, catalogue } = configuredFixture();
  const pending = draft.lineItems.find((line): line is ConfiguredEstimateLine =>
    line.source === "configuration" && line.id === "internal-living");
  if (!pending) throw new Error("The pending line fixture is missing.");
  Object.assign(pending, { customizationType: "custom", ratePaise: null, rate: null, amountPaise: null });
  draft.capabilities!.canRequestExistingItemRevision = true;
  draft.existingItemRevisionBaseline = { lineItems: structuredClone(draft.lineItems) };
  const { getClient } = setup(draft, structuredClone(requirements), catalogue, {
    leadId: "lead-one",
    designerChange: { mode: "edit", reason: "", estimateId: draft.id, projectId: draft.projectId! }
  });
  const user = userEvent.setup();
  const picker = await screen.findByRole("combobox", { name: "Existing item" });
  await waitFor(() => expect(getClient().isFetching()).toBe(0));
  await user.selectOptions(picker, screen.getByRole("option", { name: "Visible finish · Living Room" }));
  expect(screen.getByLabelText(/Amount for.*Visible finish.*Living Room/)).toHaveTextContent(/^₹47\.2$/);
  await user.selectOptions(picker, screen.getByRole("option", { name: "Internal finish · Living Room" }));
  expect(screen.getByLabelText(/Amount for.*Internal finish.*Living Room/)).toHaveTextContent("Pending");
  expect(screen.getByRole("textbox", { name: /Proposed Custom.*rate/ })).toHaveValue("");
});

it("opens saved items by line ID and keeps excluded and unavailable items visible", async () => {
  const { draft, catalogue } = configuredFixture();
  draft.capabilities!.canRequestExistingItemRevision = true;
  const [living, bedroom, internal] = draft.lineItems as ConfiguredEstimateLine[];
  const bedroomDraft = { ...bedroom!, customizationType: "custom" as const, quantity: 7, rate: 35, ratePaise: 3500, amount: 245, amountPaise: 24500 };
  const unavailable = { ...internal!, id: "retired-bedroom", roomId: "bedroom", roomName: "Bedroom", mainLineId: "retired",
    mainLineName: "Retired finish", catalogueId: "retired", revisionId: "revision-retired" };
  draft.lineItems = [living!, bedroomDraft, { ...internal!, included: false }, unavailable];
  draft.existingItemRevisionBaseline = { lineItems: [structuredClone(living!)] };
  draft.existingItemRevisionInventory = { lineItems: structuredClone(draft.lineItems) };
  const { privateSaves, saves } = setup(draft, structuredClone(requirements), catalogue, undefined, true);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Edit estimate" }));
  await user.click(screen.getByRole("radio", { name: "Edit existing item" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled());
  await user.click(screen.getByRole("button", { name: "Continue" }));
  const picker = await screen.findByRole("combobox", { name: "Existing item" });
  expect(within(picker).getByRole("option", { name: "Visible finish · Living Room · Standard" })).toHaveValue("visible-living");
  expect(within(picker).getByRole("option", { name: "Visible finish · Bedroom · Custom" })).toHaveValue("visible-bedroom");
  await user.selectOptions(picker, "internal-living");
  expect(screen.getByText(/This saved item was excluded/)).toBeVisible();
  expect(screen.queryByRole("textbox", { name: "Reason for this item" })).not.toBeInTheDocument();
  await user.selectOptions(picker, "retired-bedroom");
  const details = screen.getByRole("region", { name: "Saved item details" });
  expect(within(details).getByText("Retired finish")).toBeVisible();
  expect(within(details).getByText("Bedroom · Standard · Sub-Vendor")).toBeVisible();
  expect(await within(details).findByText(/Current Configuration is unavailable/)).toBeVisible();
  await user.selectOptions(picker, "visible-bedroom");
  expect(screen.getByText(/outside the approved scope/)).toBeVisible();
  const quantity = await screen.findByRole("spinbutton", { name: /Quantity.*Visible finish.*Bedroom/ });
  expect(quantity).toHaveValue(7);
  const standard = screen.getByRole("radio", { name: /Standard item type.*Visible finish.*Bedroom/ });
  await user.click(standard);
  expect(standard).toBeChecked();
  expect(screen.getByLabelText(/Amount for.*Visible finish.*Bedroom/)).toHaveTextContent("₹165.2");
  await user.click(screen.getByRole("radio", { name: /Custom item type.*Visible finish.*Bedroom/ }));
  await user.type(screen.getByRole("textbox", { name: /Proposed Custom selling rate.*Visible finish.*Bedroom/ }), "40");
  await user.click(screen.getByRole("button", { name: /Increase quantity for .*Visible finish.*Bedroom/ }));
  await user.type(screen.getByRole("textbox", { name: "Reason for this item" }), "Correct the recorded bedroom measurements");
  expect(screen.getByRole("button", { name: "Preview estimate change" })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "Save draft" }));
  expect(await screen.findByText("Private draft saved.")).toBeVisible();
  expect(privateSaves).toEqual([expect.objectContaining({ input: expect.objectContaining({
    designerDraftContext: expect.objectContaining({ line: { lineId: "visible-bedroom" } }),
    lineItems: expect.arrayContaining([
      expect.objectContaining({ id: "visible-bedroom", customizationType: "custom", ratePaise: 4000, quantity: 8 }),
      expect.objectContaining({ id: "internal-living", included: false }),
      expect.objectContaining({ id: "retired-bedroom", revisionId: "revision-retired", ratePaise: 2000 })
    ])
  }) })]);
  expect(saves).toEqual([]);
});

it("keeps a saved Custom amount before edits and reprices a Standard change through both PMC directions", async () => {
  const { draft, catalogue } = configuredFixture();
  draft.capabilities!.canRequestExistingItemRevision = true;
  const living = draft.lineItems[0] as ConfiguredEstimateLine;
  Object.assign(living, { customizationType: "custom", rateSource: "designer_approved", rate: 31, ratePaise: 3100,
    amount: 62, amountPaise: 6200, sourceItemVersion: 1, sourceRevisionVersion: 1,
    customCostApproval: { decisionId: "decision-one", sourceFingerprint: "saved-custom-price" } });
  const mainLine = catalogue.items[0]!.subBaskets[0]!.mainLines.find(line => line.mainLineId === "visible")!;
  mainLine.applicableTiers = ["signature", "premium"];
  mainLine.tierPricing = {
    signature: zeroImpactTierPricingFixture({ pmc: 2000, sub_vendor: 2000, in_house: null }).signature,
    premium: zeroImpactTierPricingFixture({ pmc: 3000, sub_vendor: 4500, in_house: null }).signature,
  };
  draft.existingItemRevisionBaseline = { lineItems: structuredClone(draft.lineItems) };
  draft.existingItemRevisionInventory = { lineItems: structuredClone(draft.lineItems) };
  const { getClient } = setup(draft, structuredClone(requirements), catalogue, {
    leadId: "lead-one", designerChange: { mode: "edit", reason: "", estimateId: draft.id, projectId: draft.projectId! }
  });
  const user = userEvent.setup();
  const picker = await screen.findByRole("combobox", { name: "Existing item" });
  await waitFor(() => expect(getClient().isFetching()).toBe(0));
  await user.selectOptions(picker, "visible-living");
  expect(screen.getByRole("textbox", { name: /Proposed Custom selling rate/ })).toHaveValue("31");
  expect(screen.getByLabelText(/Amount for.*Visible finish.*Living Room/)).toHaveTextContent("₹73.16");
  expect(picker).toBeEnabled();
  await user.click(screen.getByRole("radio", { name: /Standard item type.*Visible finish.*Living Room/ }));
  expect(screen.getByLabelText(/Amount for.*Visible finish.*Living Room/)).toHaveTextContent("₹47.2");
  const pmc = screen.getByRole("switch", { name: /PMC pricing mode.*Visible finish.*Living Room/ });
  await user.click(pmc);
  expect(pmc).toBeChecked();
  expect(screen.getByLabelText(/Amount for.*Visible finish.*Living Room/)).toHaveTextContent(/^₹9\.44$/);
  expect(screen.getByRole("radio", { name: /^Functional/ })).toBeDisabled();
  await user.click(screen.getByRole("radio", { name: /^Premium/ }));
  expect(screen.getByRole("radio", { name: /^Premium/ })).toBeChecked();
  expect(screen.getByLabelText(/Amount for.*Visible finish.*Living Room/)).toHaveTextContent(/^₹14\.16$/);
  await user.click(pmc);
  expect(pmc).not.toBeChecked();
  expect(screen.getByLabelText(/Amount for.*Visible finish.*Living Room/)).toHaveTextContent("₹106.2");
  expect(picker).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "Discard item changes" }));
  expect(picker).toBeEnabled();
  expect(screen.getByLabelText(/Amount for.*Visible finish.*Living Room/)).toHaveTextContent("₹73.16");
});

it("previews only the selected edit when a different approved line has unavailable Configuration", async () => {
  const { draft, catalogue } = configuredFixture();
  draft.capabilities!.canRequestExistingItemRevision = true;
  const retired = draft.lineItems[2] as ConfiguredEstimateLine;
  Object.assign(retired, { quantity: 13, rate: 77, ratePaise: 7700, amount: 1001, amountPaise: 100100 });
  const otherLine = catalogue.items[0]!.subBaskets[0]!.mainLines.findIndex(line => line.mainLineId === retired.mainLineId);
  catalogue.items[0]!.subBaskets[0]!.mainLines.splice(otherLine, 1);
  const unselected = draft.lineItems[1] as ConfiguredEstimateLine;
  Object.assign(unselected, { rate: 91, ratePaise: 9100, amount: 273, amountPaise: 27300 });
  draft.existingItemRevisionBaseline = { lineItems: structuredClone(draft.lineItems) };
  draft.existingItemRevisionInventory = { lineItems: structuredClone(draft.lineItems) };
  const { getClient } = setup(draft, structuredClone(requirements), catalogue, {
    leadId: "lead-one", designerChange: { mode: "edit", reason: "", estimateId: draft.id, projectId: draft.projectId! }
  });
  const requests: EstimateDraftSaveInput[] = [];
  server.use(http.put("/api/v1/leads/lead-one/estimate", async ({ request }) => {
    requests.push(await request.json() as EstimateDraftSaveInput);
    return HttpResponse.json({ data: { ...draft, existingItemRevision: {
      projectId: draft.projectId, estimateId: draft.id, lineId: "visible-living",
      reason: "Use the nonstandard finish approved for this room", status: "preview", originalLinePaise: 4000,
      proposedLinePaise: 6000, originalSubtotalPaise: 131400, proposedSubtotalPaise: 133400,
      approverRole: "super_admin", expectedVersion: 1, proposalDigest: "tested-scope"
    } } });
  }));
  const user = userEvent.setup();
  const picker = await screen.findByRole("combobox", { name: "Existing item" });
  await waitFor(() => expect(getClient().isFetching()).toBe(0));
  await user.selectOptions(picker, "visible-living");
  await user.click(screen.getByRole("radio", { name: /Custom item type.*Visible finish.*Living Room/ }));
  await user.type(screen.getByRole("textbox", { name: /Proposed Custom selling rate/ }), "30");
  await user.type(screen.getByRole("textbox", { name: "Reason for this item" }), "Use the nonstandard finish approved for this room");
  const preview = screen.getByRole("button", { name: "Preview estimate change" });
  expect(preview).toBeEnabled();
  await user.click(preview);
  await screen.findByRole("button", { name: "Submit for approval" });
  expect(requests[0]?.lineItems).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: "visible-living", customizationType: "custom", ratePaise: 3000 }),
    expect.objectContaining({ id: "visible-bedroom", revisionId: unselected.revisionId, ratePaise: 9100 }),
    expect.objectContaining({ id: "internal-living", revisionId: retired.revisionId, roomName: retired.roomName, ratePaise: 7700, quantity: 13 })
  ]));
});

it("requires a new vendor base rate when the quantity of a saved Custom PMC item changes", async () => {
  const { draft, catalogue } = configuredFixture();
  draft.capabilities!.canRequestExistingItemRevision = true;
  Object.assign(draft.lineItems[0]!, { customizationType: "custom", pricingMode: "pmc", classification: "special",
    rateSource: "designer_approved", rate: 3, ratePaise: 300, amount: 6, amountPaise: 600,
    sourceItemVersion: 1, sourceRevisionVersion: 1,
    customCostApproval: { decisionId: "decision-pmc", sourceFingerprint: "saved-pmc-price" } });
  draft.existingItemRevisionBaseline = { lineItems: structuredClone(draft.lineItems) };
  draft.existingItemRevisionInventory = { lineItems: structuredClone(draft.lineItems) };
  const { getClient } = setup(draft, structuredClone(requirements), catalogue, {
    leadId: "lead-one", designerChange: { mode: "edit", reason: "", estimateId: draft.id, projectId: draft.projectId! }
  });
  const user = userEvent.setup();
  const picker = await screen.findByRole("combobox", { name: "Existing item" });
  await waitFor(() => expect(getClient().isFetching()).toBe(0));
  await user.selectOptions(picker, "visible-living");
  const vendorRate = screen.getByRole("textbox", { name: /Proposed Custom vendor rate before GST/ });
  expect(vendorRate).toHaveValue("");
  expect(screen.getByText(/Saved Lisno rate before GST ₹3 per units/)).toBeVisible();
  expect(screen.getByLabelText(/Amount for.*Visible finish.*Living Room/)).toHaveTextContent("₹7.08");
  await user.click(screen.getByRole("button", { name: /Increase quantity for .*Visible finish.*Living Room/ }));
  await user.type(screen.getByRole("textbox", { name: "Reason for this item" }), "Add one more measured unit");
  expect(vendorRate).toHaveValue("");
  expect(screen.getByRole("button", { name: "Preview estimate change" })).toBeDisabled();
  await user.type(vendorRate, "28.55");
  expect(screen.getByRole("button", { name: "Preview estimate change" })).toBeEnabled();
});

it("shows the quotation unlock action in the existing item editor when the approved estimate is locked", async () => {
  const { draft, catalogue } = configuredFixture();
  draft.capabilities = { ...draft.capabilities!, canUnlockQuotation: true, canRequestExistingItemRevision: false };
  draft.estimation = {
    ...draft.estimation!, status: "client_approved", editClosedAt: "2026-10-20T10:00:00Z",
    finalApproval: {
      reviewRoundId: "approved-review", estimateVersion: 6, approvedAt: "2026-10-20T10:00:00Z",
      requirementsVersion: 3, designReviewRoundId: null, designPlanVersion: null, designScopeRevision: 2
    }
  };
  setup(draft, structuredClone(requirements), catalogue, {
    leadId: "lead-one",
    designerChange: { mode: "edit", reason: "Update measurement", estimateId: draft.id, projectId: draft.projectId! }
  });
  expect(await screen.findByText("Open Actions and choose Unlock quotation to request an edit.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Preview estimate change" })).toBeDisabled();
  expect(screen.queryByRole("button", { name: "Send to Client" })).not.toBeInTheDocument();
  await userEvent.click(screen.getByText("Actions", { selector: "summary" }));
  expect(screen.getByRole("button", { name: "Unlock quotation" })).toBeEnabled();
});

it("opens the latest approved PDF for Sales while the Designer has an unsent draft", async () => {
  authState.user.role = "estimator_sales";
  const { draft, catalogue } = configuredFixture();
  draft.estimation!.finalApproval = {
    reviewRoundId: "approved-revision", estimateVersion: 5, approvedAt: "2026-10-14T10:00:00Z",
    requirementsVersion: 3, designReviewRoundId: null, designPlanVersion: null, designScopeRevision: 2
  };
  let audience: string | null = null;
  server.use(http.get("/api/v1/estimates/estimate-one/revisions/approved-revision/pdf", ({ request }) => {
    audience = new URL(request.url).searchParams.get("audience");
    return new HttpResponse("%PDF-1.4", { headers: { "content-type": "application/pdf" } });
  }));
  setup(draft, structuredClone(requirements), catalogue);
  await userEvent.click(await screen.findByRole("button", { name: "View quotation PDF" }));
  expect(await screen.findByRole("dialog", { name: "Submitted quotation · Version 5" })).toBeVisible();
  await waitFor(() => expect(audience).toBe("client"));
});
