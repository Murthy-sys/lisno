import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { focusManager, QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { useState } from "react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const access = vi.hoisted(() => ({ manageBaseRate: false }));
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ user: { role: "procurement" }, authorization: access.manageBaseRate
  ? { permissions: ["procurement.purchase_orders.manage"] } : null }) }));

import { server } from "../../test/server";
import { renderWithQuery } from "../../test/render";
import { ProcurementBasketBaseRateEditor } from "./ProcurementBasketBaseRateEditor";
import { formatPaise } from "../finance/ProjectFinancePanel";
import { ProcurementBasketWorkspace } from "./ProcurementBasketWorkspace";
import { getProcurementBasket, procurementBasketKeys, type BasketEnquiry, type ProcurementBasketDetail, type ProcurementBasketList } from "./procurementBasketApi";
import { purchaseOrderKeys, type PurchaseOrderModeResolution } from "./purchaseOrderApi";
import { syncKnowledgeSectionMutation } from "../ai-estimator-knowledge/knowledgeMutationSync";
import type { PMVendorSuggestion } from "../project-manager/pmEstimateTypes";

const source = { estimateId: "estimate-one", estimateVersion: 2, estimateReviewRoundId: "round-one" };
const digest = "a".repeat(64);
const basketDigest = "b".repeat(64);
const mode = {
  state: "ready", executionPolicy: { intent: "pmc", allowedModes: ["pmc"] },
  options: [{ key: "pmc", label: "PMC" }],
  decision: { id: "decision-one", version: 1, sourceLineItemKey: "room-one:paint-one", mode: "pmc", quantity: "2",
    discountBps: 0, markupBasis: "starting", exceptionReason: null, revisionId: "config-revision", revisionDigest: digest,
    updatedAt: "2026-10-05T00:00:00Z" }, issues: [],
  preview: { mode: "pmc", quantity: "2", baseCostPaise: 14_000, adjustedCostPaise: 15_000, sellingPaise: 19_000, lowQuantityImpactPaise: 1_000 },
  revision: { id: "config-revision", version: 2, status: "active", contentDigest: digest },
  uom: { id: "uom-one", code: "sq-ft", decimalScale: 2 }
} as unknown as PurchaseOrderModeResolution;
const executionMode: PurchaseOrderModeResolution = { ...mode,
  executionPolicy: { intent: "execution", allowedModes: ["sub_vendor", "in_house"] },
  options: [{ key: "sub_vendor", label: "Sub-vendor" }, { key: "in_house", label: "In-house" }],
  decision: { ...mode.decision!, mode: "sub_vendor" }, preview: { ...mode.preview!, mode: "sub_vendor" }
};
const basket = { id: "basket-painting", name: "Painting", includedLineCount: 1, readyLineCount: 1,
  classification: "special" as const, automaticSubVendor: false, boqReady: true, standardCost: null,
  approvedEstimatePaise: 30_000, baseCostPaise: 14_000, adjustedCostPaise: 15_000,
  workingTotalPaise: 19_000, workingTotalComplete: true, committedNetPaise: 0, state: "ready" };
// These legacy workflow fixtures each occupy a single explicit display group. Costs are
// supplied by the scenario rather than inferred from a Procurement mode decision.
function groupedList(baskets: ProcurementBasketList["baskets"], currentCosts: Array<number | null>, displayMode: "pmc" | "sub_vendor" = "pmc"): ProcurementBasketList {
  const subsets = baskets.map((entry, index) => ({ id: entry.id, name: entry.name,
    sourceLineItemKeys: Array.from({ length: entry.includedLineCount }, (_, lineIndex) => `${entry.id}:fixture-${lineIndex}`),
    includedLineCount: entry.includedLineCount, boqReadyLineCount: entry.boqReady ? entry.includedLineCount : 0,
    readinessPercent: entry.includedLineCount ? (entry.boqReady ? 100 : 0) : null,
    approvedEstimatePaise: entry.approvedEstimatePaise, currentCostPaise: currentCosts[index] ?? null,
    currentCostComplete: currentCosts[index] !== null, unpricedLineCount: currentCosts[index] === null ? entry.includedLineCount : 0,
    committedNetPaise: entry.committedNetPaise, modeIssueCount: 0 }));
  const included = subsets.reduce((sum, entry) => sum + entry.includedLineCount, 0);
  const ready = subsets.reduce((sum, entry) => sum + entry.boqReadyLineCount, 0);
  return { projectId: "project-one", estimateSource: source, baskets,
    modeGroups: (["in_house", "sub_vendor", "pmc"] as const).map((mode) => ({ mode,
      basketCount: mode === displayMode ? subsets.length : 0, baskets: mode === displayMode ? subsets : [],
      includedLineCount: mode === displayMode ? included : 0, boqReadyLineCount: mode === displayMode ? ready : 0,
      readinessPercent: mode === displayMode && included ? Math.round(ready / included * 100) : null,
      approvedEstimatePaise: mode === displayMode ? baskets.reduce((sum, entry) => sum + entry.approvedEstimatePaise, 0) : 0,
      currentCostPaise: mode === displayMode ? currentCosts.some((cost) => cost === null) ? null : currentCosts.reduce<number>((sum, cost) => sum + cost!, 0) : 0,
      currentCostComplete: mode !== displayMode || currentCosts.every((cost) => cost !== null),
      unpricedLineCount: mode === displayMode ? subsets.reduce((sum, entry) => sum + entry.unpricedLineCount, 0) : 0,
      committedNetPaise: mode === displayMode ? baskets.reduce((sum, entry) => sum + entry.committedNetPaise, 0) : 0, modeIssueCount: 0 })) };
}
const list = groupedList([basket, {
  ...basket, id: "basket-other", approvedEstimatePaise: 90_000, workingTotalPaise: 70_000
}], [15_000, 15_000]);
const detail: ProcurementBasketDetail = { ...basket, projectId: "project-one", estimateSource: source, preparationDigest: basketDigest,
  lines: [{ sourceLineItemKey: "room-one:paint-one", roomId: "room-one", roomName: "Living Room",
    subBasketId: "sub-one", subBasketName: "Interior paint", mainLineId: "main-one", mainLineName: "Primer coat",
    approvedQuantity: "2", approvedUnit: "sq-ft", approvedAmountPaise: 30_000, included: true, source: "configuration", mode, baseUnitRatePaise: 7_000,
    projectRate: { version: 0, overridePaise: null }, standardCost: null }] };
const vendors = [
  { vendorId: "vendor-one", code: "VEN-1", name: "Sharma Interiors", contactEmail: "vendor@example.test", kpiScoreBps: 8600, city: { name: "Bengaluru", key: "bengaluru" }, cityVersion: 1, cityMatch: "same_city", eligible: true, blockers: [] },
  { vendorId: "vendor-two", code: "VEN-2", name: "Decor Masters", contactEmail: "decor@example.test", kpiScoreBps: 7100, city: { name: "Mysuru", key: "mysuru" }, cityVersion: 1, cityMatch: "outside_city", eligible: true, blockers: [] }
];
const draftEnquiry: BasketEnquiry = { id: "enquiry-one", projectId: "project-one", mainBasketId: basket.id,
  version: 1, status: "draft", estimateSource: source, preparationDigest: basketDigest, vendorScopeCurrent: null,
  boqRevisionId: null, boqRevision: null, boqDigest: null, bidCount: 0, awardId: null, invitations: [],
  lines: [{ id: "boq-line-one", sourceLineItemKey: "room-one:paint-one", roomId: "room-one", roomName: "Living Room",
    subBasketId: "sub-one", subBasketName: "Interior paint", mainLineId: "main-one", mainLineName: "Primer coat",
    approvedQuantity: "2", approvedUnit: "sq-ft", uomId: "uom-one", uomCode: "sq-ft", uomDecimalScale: 2,
    description: "Primer coat", quantityMilliUnits: 2000 }] };

function install(initialEnquiry: BasketEnquiry | null = null) {
  let enquiry = initialEnquiry;
  const unavailableVendorIds = new Set<string>();
  const creations: unknown[] = [];
  const updates: unknown[] = [];
  const dispatches: unknown[] = [];
  server.use(
    http.get("/api/v1/procurement/projects/project-one/baskets", () => HttpResponse.json({ data: list })),
    http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting", () => HttpResponse.json({ data: detail })),
    http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting/enquiries", () => HttpResponse.json({ data: enquiry ? [enquiry] : [] })),
    http.get("/api/v1/procurement/projects/project-one/purchase-order-preparation", () => HttpResponse.json({ data: { projectId: "project-one", estimateSource: source, digest, estimateLines: [], sections: [], approvedEstimatePaise: 30_000, committedPaise: 0, committedGstPaise: 0, committedTotalPaise: 0, remainingPaise: 30_000, netPaise: null, itemCount: 0, readyItemCount: 0, blockers: [], orderDefaults: { targetDate: "2026-11-30", deliveryLocation: "Site" } } })),
    http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting/vendor-candidates", ({ request }) => {
      const params = new URL(request.url).searchParams;
      const city = params.get("city") ?? "all";
      const search = (params.get("q") ?? "").toLowerCase();
      const matched = vendors.filter((vendor) => (city === "all" || vendor.cityMatch === city) &&
        (vendor.name.toLowerCase().includes(search) || vendor.code.toLowerCase().includes(search)));
      const items = matched.filter((vendor) => !unavailableVendorIds.has(vendor.vendorId));
      const offset = Number(params.get("offset") ?? 0);
      return HttpResponse.json({ data: { projectCity: { name: "Bengaluru", key: "bengaluru" }, total: items.length,
        matchingVendorCount: matched.length, blockedReasonCounts: { vendor_inactive: matched.length - items.length },
        limit: 50, offset, items: items.slice(offset, offset + 50) } });
    }),
    http.post("/api/v1/procurement/projects/project-one/baskets/basket-painting/enquiries", async ({ request }) => {
      creations.push(await request.json());
      enquiry = { id: "enquiry-one", projectId: "project-one", mainBasketId: basket.id, version: 1, status: "draft", estimateSource: source, preparationDigest: basketDigest, vendorScopeCurrent: null, boqRevisionId: null, boqRevision: null, boqDigest: null,
        lines: [{ id: "boq-line-one", sourceLineItemKey: "room-one:paint-one", roomId: "room-one", roomName: "Living Room", subBasketId: "sub-one", subBasketName: "Interior paint", mainLineId: "main-one", mainLineName: "Primer coat", approvedQuantity: "2", approvedUnit: "sq-ft", uomId: "uom-one", uomCode: "sq-ft", uomDecimalScale: 2, description: "Primer coat", quantityMilliUnits: 2000 }], invitations: [], bidCount: 0, awardId: null };
      return HttpResponse.json({ data: enquiry });
    }),
    http.put("/api/v1/procurement/projects/project-one/baskets/basket-painting/enquiries/enquiry-one", async ({ request }) => {
      const body = await request.json() as { expectedPreparationDigest: string; lines: Array<{ sourceLineItemKey: string }> };
      updates.push(body);
      enquiry = { ...enquiry!, version: enquiry!.version + 1, status: "draft", preparationDigest: body.expectedPreparationDigest, vendorScopeCurrent: null,
        boqRevisionId: null, boqRevision: null, boqDigest: null,
        lines: enquiry!.lines.map((line) => { const { scopeType: _scopeType, targetDate: _targetDate, deliveryLocation: _deliveryLocation, ...withoutTerms } = line;
          return withoutTerms; }),
        invitations: [], bidCount: 0 };
      return HttpResponse.json({ data: enquiry });
    }),
    http.post("/api/v1/procurement/projects/project-one/baskets/basket-painting/enquiries/enquiry-one/dispatch", async ({ request }) => {
      dispatches.push(await request.json()); enquiry = { ...enquiry!, version: 2, status: "sent", vendorScopeCurrent: true, boqRevisionId: "revision-one", boqRevision: 1, boqDigest: digest,
        invitations: [{ id: "invitation-one", vendorId: "vendor-one", vendorName: "Sharma Interiors", vendorCode: "VEN-1", kind: "initial", status: "sent", sentAt: "2026-10-05T00:00:00Z", expiresAt: "2026-10-12T00:00:00Z", generation: 1 }] };
      return HttpResponse.json({ data: enquiry });
    }),
    http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting/enquiries/enquiry-one/comparison", () => HttpResponse.json({ data: { enquiryId: "enquiry-one", boqRevisionId: "revision-one", boqDigest: digest, comparisonDigest: digest, averageBidNetPaise: null, rows: [], recommendedBidId: null, awardId: null, bidHistory: [], bidHistoryHasMore: false, counteroffers: [], counteroffersHasMore: false } }))
  );
  return { creations, updates, dispatches,
    setEnquiry: (next: BasketEnquiry | null) => { enquiry = next; },
    setVendorEligible: (vendorId: string, eligible: boolean) => { if (eligible) unavailableVendorIds.delete(vendorId); else unavailableVendorIds.add(vendorId); }
  };
}

// Direct harness preserves reusable editor coverage after its removal from the bidding page.
function ReusableRateEditor() {
  const query = useQuery({ queryKey: procurementBasketKeys.detail("project-one", basket.id),
    queryFn: ({ signal }) => getProcurementBasket("project-one", basket.id, signal) });
  if (!query.data) return null;
  return <section aria-label="Reusable rate editor"><ProcurementBasketBaseRateEditor projectId="project-one" basketId={basket.id}
    estimateSource={query.data.estimateSource} preparationDigest={query.data.preparationDigest}
    line={query.data.lines[0]!} frozen={query.isFetching} />
    <output aria-label="Adjusted execution total">{formatPaise(query.data.adjustedCostPaise!)}</output></section>;
}

async function renderWorkspace(onClient?: (client: QueryClient) => void, withRateEditor = false) {
  function CaptureClient() { const client = useQueryClient(); onClient?.(client); return null; }
  const rendered = renderWithQuery(<MemoryRouter initialEntries={["/procurement/projects/project-one"]}><CaptureClient /><ProcurementBasketWorkspace projectId="project-one" projectName="Aurora Villa" projectSourceStale={false} currentEstimate={{ estimateId: "estimate-one", estimateVersion: 2 }} />{withRateEditor ? <ReusableRateEditor /> : null}</MemoryRouter>);
  await screen.findByRole("heading", { name: "Main baskets" });
  return rendered;
}

function biddingReference(rate: number, total: number, quantity = "1") {
  return { state: "ready" as const, version: 1 as const, mode: "sub_vendor" as const, sourceKind: "configuration" as const,
    unitRatePaise: rate, totalPaise: total, currency: "INR" as const, quantity, uomCode: "sq-ft",
    provenance: { sourceLineItemKey: "room-one:paint-one", mainLineId: "main-one", revisionId: "config-revision", revisionDigest: digest,
      modeDecisionId: executionMode.decision!.id, modeDecisionVersion: executionMode.decision!.version,
      components: [{ kind: "unit" as const, baseRatePaise: rate }] } };
}

function installExecutionRate(initialEnquiry: BasketEnquiry | null = null, lineName = "POP false ceiling") {
  install(initialEnquiry);
  let projectRate = { version: 0, overridePaise: null as number | null };
  let configurationBasePaise = 7_500;
  let currentDigest = basketDigest;
  const writes: Array<Record<string, unknown>> = [];
  const basePaise = () => projectRate.overridePaise ?? configurationBasePaise;
  const totalPaise = () => Math.round(basePaise() * 1.1);
  const currentBasket = () => ({ ...basket, classification: "standard" as const, automaticSubVendor: false,
    baseCostPaise: basePaise(), adjustedCostPaise: totalPaise(), workingTotalPaise: totalPaise(),
    boqReady: true, standardCost: { totalPaise: totalPaise(), complete: true, provisional: true, pricedLineCount: 1 } });
  const currentDetail = (): ProcurementBasketDetail => ({ ...detail, ...currentBasket(), preparationDigest: currentDigest,
    lines: [{ ...detail.lines[0]!, mainLineName: lineName, approvedQuantity: "1", baseUnitRatePaise: basePaise(),
      biddingReference: biddingReference(configurationBasePaise, configurationBasePaise),
      projectRate, mode: { ...executionMode, decision: { ...executionMode.decision!, quantity: "1" },
        preview: { ...executionMode.preview!, quantity: "1", baseCostPaise: basePaise(), adjustedCostPaise: totalPaise(),
          sellingPaise: totalPaise(), lowQuantityImpactPaise: totalPaise() - basePaise() } },
      standardCost: { state: "suggested", mode: "sub_vendor", calculationQuantity: "1",
        baseRates: [{ scope: "sub_vendor", ratePaise: basePaise() }], baseCostPaise: basePaise(),
        adjustedCostPaise: totalPaise(), issues: [] } }] });
  server.use(
    http.get("/api/v1/procurement/projects/project-one/baskets", () => HttpResponse.json({ data: groupedList([currentBasket()], [totalPaise()], "sub_vendor") })),
    http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting", () => HttpResponse.json({ data: currentDetail() })),
    http.put("/api/v1/procurement/projects/project-one/baskets/basket-painting/base-rate", async ({ request }) => {
      const input = await request.json() as { baseRatePaise: number | null; expectedVersion: number } & Record<string, unknown>;
      writes.push(input);
      if (input.expectedVersion !== projectRate.version) return HttpResponse.json({ error: { code: "PROJECT_RATE_VERSION_CONFLICT", message: "The base amount changed." } }, { status: 409 });
      projectRate = { version: projectRate.version + 1, overridePaise: input.baseRatePaise };
      currentDigest = String(projectRate.version).repeat(64);
      return HttpResponse.json({ data: { projectId: "project-one", mainBasketId: basket.id, estimateSource: source,
        sourceLineItemKey: detail.lines[0]!.sourceLineItemKey, projectRate } });
    })
  );
  return { writes, setConfigurationRate: (paise: number) => { configurationBasePaise = paise; currentDigest = paise.toString(16).padStart(64, "0"); } };
}

function installAutomaticMode(initial: BasketEnquiry | null = null) {
  const original = install(initial);
  let current: ProcurementBasketDetail = { ...detail, lines: [{ ...detail.lines[0]!, mode: executionMode,
    biddingReference: biddingReference(7_000, 14_000, "2") }] };
  let enquiry = initial;
  let release: (() => void) | null = null;
  let hold: Promise<void> | null = null;
  let failRefresh = false;
  let failSave = false;
  let saveApplied = false;
  const previews: unknown[] = []; const saves: unknown[] = [];
  server.use(
    http.get("/api/v1/procurement/projects/project-one/baskets", () => HttpResponse.json({ data: groupedList([basket], [15_000], "sub_vendor") })),
    http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting", () => failRefresh && saveApplied
      ? HttpResponse.json({ error: { message: "Pricing temporarily unavailable", code: "TEMPORARY" } }, { status: 503 })
      : HttpResponse.json({ data: current })),
    http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting/enquiries", () => HttpResponse.json({ data: enquiry ? [enquiry] : [] })),
    http.post("/api/v1/procurement/projects/project-one/purchase-order-mode-previews", async ({ request }) => {
      const body = await request.json() as { mode: "in_house" | "sub_vendor" }; previews.push(body);
      return HttpResponse.json({ data: { projectId: "project-one", estimateSource: source, sourceLineItemKey: "room-one:paint-one",
        decisionVersion: 1, revision: executionMode.revision, uom: executionMode.uom,
        preview: { ...executionMode.preview, mode: body.mode }, scopes: [], issues: [] } });
    }),
    http.post("/api/v1/procurement/projects/project-one/purchase-order-mode-decisions", async ({ request }) => {
      const body = await request.json() as { mode: "in_house" | "sub_vendor" }; saves.push(body);
      if (hold) await hold;
      if (failSave) return HttpResponse.json({ error: { message: "Mode changed by another user", code: "VERSION_CONFLICT" } }, { status: 409 });
      const decision = { ...executionMode.decision!, mode: body.mode, version: 2 };
      current = { ...current, preparationDigest: "c".repeat(64), lines: [{ ...current.lines[0]!,
        mode: { ...executionMode, decision, preview: { ...executionMode.preview!, mode: body.mode } },
        biddingReference: { ...biddingReference(11_000, 22_000, "2"), mode: body.mode,
          provenance: { ...biddingReference(11_000, 22_000, "2").provenance, modeDecisionVersion: 2,
            components: [{ kind: "labour", baseRatePaise: 4_000 }, { kind: "material", baseRatePaise: 7_000 }] } } }] };
      saveApplied = true;
      return HttpResponse.json({ data: decision });
    })
  );
  return { ...original, previews, saves,
    holdSave: () => { hold = new Promise<void>(resolve => { release = resolve; }); },
    releaseSave: () => release?.(), failRefresh: (value: boolean) => { failRefresh = value; },
    failSave: () => { failSave = true; },
    missingDefault: () => { current = { ...current, lines: [{ ...current.lines[0]!, biddingReference: {
      state: "unavailable", code: "DEFAULT_BASE_MISSING", message: "Default Material base cost is missing." } }] }; },
    changeEnquiry: () => { enquiry = { ...draftEnquiry, version: 2 }; }
  };
}

describe("Procurement basket workspace", () => {
  beforeEach(() => {
    access.manageBaseRate = false;
    server.use(http.get("/api/v1/procurement/projects/:projectId/baskets/:basketId/vendor-suggestions", () => HttpResponse.json({ data: { items: [], total: 0, offset: 0, limit: 20, mainLines: [] } })));
  });

  function recommendedVendor(id: string, mainLineId: string, mainLineName: string): PMVendorSuggestion {
    return { id, projectId: "project-one", source: { ...source, phase: "legacy", designPlanVersion: 1, sourceSnapshotId: null, sourceDigest: null },
      storedSource: { ...source, designPlanVersion: 1 }, scope: "main_line", mainLine: { mainLineId, mainLineName, mainBasketId: "basket-painting", mainBasketName: "Painting",
        occurrences: [{ sourceLineItemKey: "room-one:paint-one", sectionId: "room-one", roomId: "room-one", roomName: "Living Room" }], scopeDigest: digest, canSuggest: true, unavailableReason: null },
      vendor: { id: "vendor-recommended", code: "VEN-51", name: "Recommended Specialist" }, note: "Reviewed the approved room scope.", status: "suggested", version: 1,
      suggestedBy: { id: "pm-one", name: "Project Manager One" }, updatedBy: { id: "pm-one", name: "Project Manager One" }, createdAt: "2026-10-28T10:00:00Z", updatedAt: "2026-10-28T10:00:00Z",
      sourceState: "current", canEdit: false, editUnavailableReason: null, bidEligible: true, readinessReasons: [], activity: { availability: "available", items: [], truncated: false } };
  }

  it("selects recommended vendors beyond the first directory page and deduplicates two Main Line recommendations", async () => {
    const { dispatches } = install(draftEnquiry);
    const suggestions = [recommendedVendor("suggestion-one", "main-one", "Primer coat"), recommendedVendor("suggestion-two", "main-two", "Finishing coat")];
    server.use(
      http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting/vendor-candidates", () => HttpResponse.json({ data: {
        items: vendors, total: 52, matchingVendorCount: 52, blockedReasonCounts: {}, limit: 50, offset: 0, projectCity: null
      } })),
      http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting/vendor-suggestions", () => HttpResponse.json({ data: {
        items: suggestions, total: 2, limit: 20, offset: 0, mainLines: [{ id: "main-one", name: "Primer coat" }, { id: "main-two", name: "Finishing coat" }]
      } }))
    );
    const user = userEvent.setup(); await renderWorkspace();
    await user.click((await screen.findAllByRole("button", { name: /Open Painting in /i }))[0]!);
    const first = await screen.findByRole("checkbox", { name: /Recommended Specialist Suggested for Primer coat/ });
    const second = screen.getByRole("checkbox", { name: /Recommended Specialist Suggested for Finishing coat/ });
    expect(first).not.toBeChecked(); expect(second).not.toBeChecked(); expect(dispatches).toHaveLength(0);
    expect(screen.getByText(/Invitations cover the basket BOQ/)).toBeVisible();
    await user.click(first);
    expect(first).toBeChecked(); expect(second).toBeChecked();
    expect(screen.getByText("Selected: Recommended Specialist")).toBeVisible();
    expect(screen.getByText("1 vendor selected")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Send bid invitations" }));
    await waitFor(() => expect(dispatches).toHaveLength(1));
    expect(dispatches[0]).toMatchObject({ vendorIds: ["vendor-recommended"] });
  });

  it("preserves select-all exclusions from a Main Line recommendation", async () => {
    const { dispatches } = install(draftEnquiry);
    const recommendation = recommendedVendor("suggestion-one", "main-one", "Primer coat");
    recommendation.vendor = { id: "vendor-one", name: "Sharma Interiors", code: "VEN-1" };
    server.use(http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting/vendor-suggestions", () => HttpResponse.json({ data: { items: [recommendation], total: 1, offset: 0, limit: 20, mainLines: [{ id: "main-one", name: "Primer coat" }] } })));
    const user = userEvent.setup(); await renderWorkspace();
    await user.click((await screen.findAllByRole("button", { name: /Open Painting in /i }))[0]!);
    const recommended = await screen.findByRole("checkbox", { name: /Sharma Interiors Suggested for Primer coat/ });
    await user.click(screen.getByRole("button", { name: "Select all eligible (2)" }));
    expect(recommended).toBeChecked();
    await user.click(recommended);
    expect(screen.getByRole("checkbox", { name: /Sharma Interiors VEN-1/ })).not.toBeChecked();
    await user.click(screen.getByRole("button", { name: "Send bid invitations" }));
    await waitFor(() => expect(dispatches).toHaveLength(1));
    expect(dispatches[0]).toMatchObject({ selection: { kind: "all_eligible", excludedVendorIds: ["vendor-one"] } });
  });

  it("keeps ordinary directory selection available when recommendations fail", async () => {
    const { dispatches } = install(draftEnquiry);
    server.use(http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting/vendor-suggestions", () => HttpResponse.json({ error: { code: "UNAVAILABLE", message: "Suggestion lookup failed." } }, { status: 503 })));
    const user = userEvent.setup(); await renderWorkspace();
    await user.click((await screen.findAllByRole("button", { name: /Open Painting in /i }))[0]!);
    expect(await screen.findByText("The vendor directory remains available below.")).toBeVisible();
    await user.click(screen.getByRole("checkbox", { name: /Sharma Interiors/ }));
    await user.click(screen.getByRole("button", { name: "Send bid invitations" }));
    await waitFor(() => expect(dispatches).toHaveLength(1));
    expect(dispatches[0]).toMatchObject({ vendorIds: ["vendor-one"] });
  });
  it("shows the current Configuration unit name for an approved line", async () => {
    install();
    server.use(http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting", () => HttpResponse.json({ data: {
      ...detail,
      lines: [{ ...detail.lines[0]!, mode: { ...mode, uom: { ...mode.uom!, name: "Square feet" } } }]
    } })));
    const user = userEvent.setup();
    await renderWorkspace();
    await user.click((await screen.findAllByRole("button", { name: /Open Painting in /i }))[0]!);
    const table = await screen.findByRole("table", { name: "Included approved source lines for Painting" });
    const row = within(table).getByRole("rowheader", { name: /Primer coat/u }).closest("tr")!;
    expect(within(row).getByText("Square feet")).toBeVisible();
    expect(within(row).queryByText("sq-ft")).not.toBeInTheDocument();
  });
  it("shows a newly saved Painting Configuration amount after local save and another session's change on focus", async () => {
    const { setConfigurationRate } = installExecutionRate(null, "False Ceiling Painting in Royal Emulsion");
    let client!: QueryClient;
    const user = userEvent.setup();
    await renderWorkspace((current) => { client = current; });
    await user.click(await screen.findByRole("button", { name: /Open Painting in /i }));
    const table = await screen.findByRole("table", { name: "Included approved source lines for Painting" });
    const row = within(table).getByRole("rowheader", { name: /^False Ceiling Painting in Royal Emulsion Execution source: Sub-vendor/ }).closest("tr")!;
    expect(within(table).getAllByRole("columnheader").map((heading) => heading.textContent)).toEqual(["Item / description", "Unit", "Qty", "Bidding base per unit", "Bidding reference total"]);
    expect(within(row).getAllByText("₹75.00")[0]!).toBeVisible();

    setConfigurationRate(8_000);
    await act(async () => {
      await syncKnowledgeSectionMutation(client, {
        id: "pricing-section", mainLineId: "main-one", revisionId: "config-revision", sectionKey: "pricing",
        applicability: "configured", version: 3, aggregateVersion: 4, payload: {},
        createdById: "super-admin-one", updatedById: "super-admin-one",
        createdAt: "2026-10-05T00:00:00Z", updatedAt: "2026-10-05T00:00:00Z"
      });
    });
    await waitFor(() => expect(within(row).getAllByText("₹80.00")[0]!).toBeVisible());
    expect(screen.getByText("₹300.00", { selector: ".procurement-basket__scope-total strong" })).toBeVisible();
    expect(screen.queryByText(/revision no longer matches|activation differs/u)).not.toBeInTheDocument();

    setConfigurationRate(9_000);
    try {
      act(() => focusManager.setFocused(false));
      act(() => focusManager.setFocused(true));
      await waitFor(() => expect(within(row).getAllByText("₹90.00")[0]!).toBeVisible());
      expect(screen.getByText("₹300.00", { selector: ".procurement-basket__scope-total strong" })).toBeVisible();
      await user.click(screen.getByRole("button", { name: "Projects" }));
      expect(within(await screen.findByRole("button", { name: /Open Painting in /i })).getByText("₹99.00")).toBeVisible();
    } finally {
      act(() => focusManager.setFocused(undefined));
    }
  });

  it("reloads an opened Painting basket on return even while its cached amount is fresh", async () => {
    const { setConfigurationRate } = installExecutionRate(null, "False Ceiling Painting in Royal Emulsion");
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000, refetchOnWindowFocus: false } } });
    function ProjectReturn() {
      const [open, setOpen] = useState(true);
      return <><button type="button" onClick={() => setOpen((current) => !current)}>{open ? "Leave project" : "Return to project"}</button>
        {open ? <ProcurementBasketWorkspace projectId="project-one" projectName="Aurora Villa" projectSourceStale={false}
          currentEstimate={{ estimateId: "estimate-one", estimateVersion: 2 }} /> : null}</>;
    }
    const user = userEvent.setup();
    try {
      render(<QueryClientProvider client={client}><MemoryRouter><ProjectReturn /></MemoryRouter></QueryClientProvider>);
      await user.click(await screen.findByRole("button", { name: /Open Painting in /i }));
      expect((await screen.findAllByText("₹75.00"))[0]).toBeVisible();
      await user.click(screen.getByRole("button", { name: "Leave project" }));
      setConfigurationRate(8_500);
      await user.click(screen.getByRole("button", { name: "Return to project" }));
      const table = await screen.findByRole("table", { name: "Included approved source lines for Painting" });
      await waitFor(() => expect(within(table).getAllByText("₹85.00")[0]!).toBeVisible());
      await user.click(screen.getByRole("button", { name: "Projects" }));
      expect(within(await screen.findByRole("button", { name: /Open Painting in /i })).getByText("₹93.50")).toBeVisible();
    } finally {
      client.clear();
    }
  });

  it("shows the server issue and an incomplete total for invalid Painting Configuration", async () => {
    installExecutionRate(null, "False Ceiling Painting in Royal Emulsion");
    const issue = { code: "SUB_VENDOR_RATE_MISSING", message: "Sub-vendor Base amount is not configured for this item." };
    server.use(
      http.get("/api/v1/procurement/projects/project-one/baskets", () => HttpResponse.json({ data: groupedList([{ ...basket,
        classification: "standard", automaticSubVendor: false, boqReady: false, workingTotalComplete: false,
        standardCost: { totalPaise: null, complete: false, provisional: false, pricedLineCount: 0 } }], [null], "sub_vendor") })),
      http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting", () => HttpResponse.json({ data: { ...detail,
        classification: "standard", automaticSubVendor: false, boqReady: false, workingTotalComplete: false,
        standardCost: { totalPaise: null, complete: false, provisional: false, pricedLineCount: 0 },
        lines: [{ ...detail.lines[0]!, mainLineName: "False Ceiling Painting in Royal Emulsion", approvedQuantity: "1",
          baseUnitRatePaise: null, mode: { ...executionMode, state: "unavailable", preview: null, issues: [issue] },
          standardCost: { state: "unavailable", mode: "sub_vendor", calculationQuantity: null,
            baseRates: [], baseCostPaise: null, adjustedCostPaise: null, issues: [issue] } }] } }))
    );
    const user = userEvent.setup(); await renderWorkspace();
    await user.click(await screen.findByRole("button", { name: /Open Painting in /i }));
    const table = await screen.findByRole("table", { name: "Included approved source lines for Painting" });
    expect(within(table).getByText(issue.message)).toBeVisible();
    expect(within(table).getAllByText("Unavailable")).toHaveLength(2);
    expect(screen.getByText("₹300.00", { selector: ".procurement-basket__scope-total strong" })).toBeVisible();
    expect(screen.getByRole("radio", { name: "Sub-vendor" })).toBeDisabled();
    expect(screen.getByRole("radio", { name: "In-house" })).toBeDisabled();
  });
  it("shows Designer bases and removes execution-cost editing for Custom and Standard lines", async () => {
    access.manageBaseRate = true;
    install();
    const standard = { ...detail.lines[0]!, mode: executionMode };
    const custom = { ...standard, sourceLineItemKey: "room-one:custom-one", mainLineName: "Custom ceiling",
      customizationType: "custom" as const, baseUnitRatePaise: 200_000,
      biddingReference: { ...biddingReference(200_000, 400_000, "2"), sourceKind: "designer_approved_base" as const },
      mode: { ...executionMode, decision: { ...executionMode.decision!, sourceLineItemKey: "room-one:custom-one" },
        preview: { ...executionMode.preview!, baseCostPaise: 400_000, adjustedCostPaise: 440_000 } } };
    const missing = { ...custom, sourceLineItemKey: "room-one:custom-two", mainLineName: "Custom panel", baseUnitRatePaise: null,
      mode: { ...executionMode, state: "unavailable" as const, decision: null, preview: null,
        options: [], issues: [{ code: "CUSTOM_COST_APPROVAL_REQUIRED", message: "Designer cost approval is unavailable." }] } };
    const mixedDetail = { ...detail, includedLineCount: 3, readyLineCount: 2, boqReady: false, workingTotalComplete: false,
      lines: [standard, custom, missing] };
    server.use(
      http.get("/api/v1/procurement/projects/project-one/baskets", () => HttpResponse.json({ data: groupedList([mixedDetail], [null], "sub_vendor") })),
      http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting", () => HttpResponse.json({ data: mixedDetail }))
    );

    const user = userEvent.setup();
    await renderWorkspace();
    await user.click(await screen.findByRole("button", { name: /Open Painting in Sub-vendor/i }));
    const table = await screen.findByRole("table", { name: "Included approved source lines for Painting" });
    const customRow = within(table).getByRole("rowheader", { name: /^Custom ceiling Custom/u }).closest("tr")!;
    const missingRow = within(table).getByRole("rowheader", { name: /^Custom panel Custom/u }).closest("tr")!;
    expect(within(customRow).getByRole("cell", { name: "₹2,000.00" })).toBeVisible();
    expect(within(customRow).getByText("₹4,000.00")).toBeVisible();
    expect(within(customRow).queryByRole("button", { name: /Edit base amount/iu })).not.toBeInTheDocument();
    expect(within(missingRow).getAllByRole("cell", { name: "Unavailable" })).toHaveLength(2);
    expect(within(missingRow).getByText("Designer cost approval is unavailable.")).toBeVisible();
    expect(within(missingRow).queryByText("Designer-approved")).not.toBeInTheDocument();
    expect(within(missingRow).queryByRole("button", { name: /Edit base amount/iu })).not.toBeInTheDocument();
    expect(within(table).queryByRole("button", { name: /Edit base amount/ })).not.toBeInTheDocument();
    expect(within(table).queryByText("Project-only execution cost")).not.toBeInTheDocument();
    expect(within(table).queryByText(/Adjusted execution total/)).not.toBeInTheDocument();
    expect(within(table).getAllByRole("radio", { name: "Sub-vendor" })).toHaveLength(3);
  });

  it("saves, updates, and clears a project Base amount with server-refreshed totals", async () => {
    access.manageBaseRate = true;
    const { writes } = installExecutionRate();
    let client!: QueryClient;
    const user = userEvent.setup();
    await renderWorkspace((current) => { client = current; }, true);
    const card = await screen.findByRole("button", { name: /Open Painting in /i });
    expect(within(card).getByText("₹82.50")).toBeVisible();
    await user.click(card);
    const table = await screen.findByRole("table", { name: "Included approved source lines for Painting" });
    expect(within(table).getAllByRole("columnheader").map((heading) => heading.textContent)).toEqual(["Item / description", "Unit", "Qty", "Bidding base per unit", "Bidding reference total"]);
    const row = await screen.findByRole("region", { name: "Reusable rate editor" });
    expect(within(row).getAllByText("₹75.00")[0]!).toBeVisible();
    expect(within(row).getAllByText("₹82.50")[0]!).toBeVisible();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    await user.click(within(row).getByRole("button", { name: "Edit base amount for POP false ceiling" }));
    const input = within(row).getByRole("textbox", { name: "Base amount for POP false ceiling (₹/sq-ft)" });
    expect(input).toHaveFocus();
    await user.clear(input);
    await user.type(input, "80.00");
    await user.click(within(row).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(within(row).getAllByText("₹80.00")[0]!).toBeVisible());
    expect(within(row).getAllByText("₹88.00")[0]!).toBeVisible();
    expect(screen.getByText("₹300.00", { selector: ".procurement-basket__scope-total strong" })).toBeVisible();
    expect(writes[0]).toMatchObject({ sourceLineItemKey: "room-one:paint-one", baseRatePaise: 8_000,
      expectedVersion: 0, expectedEstimateSource: source, expectedPreparationDigest: basketDigest });
    expect(writes[0]).toHaveProperty("idempotencyKey");
    expect(writes[0]).not.toHaveProperty("adjustedCostPaise");
    for (const queryKey of [procurementBasketKeys.list("project-one"), procurementBasketKeys.detail("project-one", basket.id),
      procurementBasketKeys.enquiries("project-one", basket.id), purchaseOrderKeys.preparation("project-one")]) {
      expect(invalidate).toHaveBeenCalledWith(expect.objectContaining({ queryKey }));
    }
    await waitFor(() => expect(within(row).getByRole("button", { name: "Edit base amount for POP false ceiling" })).toHaveFocus());
    await user.click(within(row).getByRole("button", { name: "Edit base amount for POP false ceiling" }));
    expect(within(row).getByRole("button", { name: "Use Configuration price for POP false ceiling" })).toBeVisible();
    await user.clear(within(row).getByRole("textbox", { name: /Base amount for POP false ceiling/u }));
    await user.type(within(row).getByRole("textbox", { name: /Base amount for POP false ceiling/u }), "85");
    await user.click(within(row).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(within(row).getAllByText("₹85.00")[0]!).toBeVisible());
    expect(writes[1]).toMatchObject({ baseRatePaise: 8_500, expectedVersion: 1 });
    await user.click(within(row).getByRole("button", { name: "Edit base amount for POP false ceiling" }));
    await user.click(within(row).getByRole("button", { name: "Use Configuration price for POP false ceiling" }));
    await waitFor(() => expect(within(row).getAllByText("₹75.00")[0]!).toBeVisible());
    expect(within(row).getAllByText("₹82.50")[0]!).toBeVisible();
    expect(writes[2]).toMatchObject({ baseRatePaise: null, expectedVersion: 2 });
    await user.click(screen.getByRole("button", { name: "Projects" }));
    expect(within(await screen.findByRole("button", { name: /Open Painting in /i })).getByText("₹82.50")).toBeVisible();
  });

  it("validates nonnegative paise precision and permits a zero project amount", async () => {
    access.manageBaseRate = true;
    const { writes } = installExecutionRate();
    const user = userEvent.setup(); await renderWorkspace(undefined, true);
    await user.click(await screen.findByRole("button", { name: /Open Painting in /i }));
    const table = await screen.findByRole("region", { name: "Reusable rate editor" });
    await user.click(within(table).getByRole("button", { name: "Edit base amount for POP false ceiling" }));
    const input = within(table).getByRole("textbox", { name: /Base amount for POP false ceiling/u });
    for (const amount of ["-1", "1.234", "90000000000.01", ""]) {
      await user.clear(input);
      if (amount) await user.type(input, amount);
      await user.click(within(table).getByRole("button", { name: "Save" }));
      expect(within(table).getByRole("alert")).toHaveTextContent("Enter a nonnegative amount");
      expect(input).toHaveAttribute("aria-invalid", "true");
      expect(writes).toHaveLength(0);
    }
    await user.type(input, "0");
    await user.click(within(table).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(within(table).getAllByText("₹0.00")).toHaveLength(2));
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ baseRatePaise: 0, expectedVersion: 0 });
  });

  it("keeps the saved amount on a conflict and restores focus on Cancel", async () => {
    access.manageBaseRate = true;
    installExecutionRate();
    server.use(http.put("/api/v1/procurement/projects/project-one/baskets/basket-painting/base-rate", () =>
      HttpResponse.json({ error: { code: "PROJECT_RATE_VERSION_CONFLICT", message: "The project rate changed. Refresh the basket." } }, { status: 409 })));
    const user = userEvent.setup(); await renderWorkspace(undefined, true);
    await user.click(await screen.findByRole("button", { name: /Open Painting in /i }));
    const table = await screen.findByRole("region", { name: "Reusable rate editor" });
    await user.click(within(table).getByRole("button", { name: "Edit base amount for POP false ceiling" }));
    const input = within(table).getByRole("textbox", { name: /Base amount for POP false ceiling/u });
    await user.clear(input);
    await user.type(input, "80");
    await user.click(within(table).getByRole("button", { name: "Save" }));
    expect(await within(table).findByRole("alert")).toHaveTextContent("The project rate changed. Refresh the basket.");
    expect(within(table).getAllByText("₹82.50")[0]!).toBeVisible();
    await user.click(within(table).getByRole("button", { name: "Cancel" }));
    expect(within(table).getAllByText("₹75.00")[0]!).toBeVisible();
    expect(within(table).getByRole("button", { name: "Edit base amount for POP false ceiling" })).toHaveFocus();
  });

  it("keeps execution controls locked without permission and hides project price editing", async () => {
    access.manageBaseRate = false;
    installExecutionRate();
    const user = userEvent.setup(); await renderWorkspace();
    await user.click(await screen.findByRole("button", { name: /Open Painting in /i }));
    expect(await screen.findByRole("table", { name: "Included approved source lines for Painting" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Edit base amount for POP false ceiling" })).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Sub-vendor" })).toBeDisabled();
    expect(screen.getByRole("radio", { name: "In-house" })).toBeDisabled();
  });

  it("keeps execution controls locked while an award is pending", async () => {
    access.manageBaseRate = true;
    installExecutionRate({ ...draftEnquiry, status: "award_pending" });
    const user = userEvent.setup(); await renderWorkspace();
    await user.click(await screen.findByRole("button", { name: /Open Painting in /i }));
    expect(await screen.findByRole("table", { name: "Included approved source lines for Painting" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Edit base amount for POP false ceiling" })).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Sub-vendor" })).toBeDisabled();
    expect(screen.getByRole("radio", { name: "In-house" })).toBeDisabled();
  });

  it("keeps execution controls available for a sent BOQ revision without exposing project costs", async () => {
    access.manageBaseRate = true;
    installExecutionRate({ ...draftEnquiry, status: "sent", boqRevisionId: "revision-one", boqRevision: 1, boqDigest: digest });
    const user = userEvent.setup(); await renderWorkspace();
    await user.click(await screen.findByRole("button", { name: /Open Painting in /i }));
    expect(await screen.findByText("Revise sent BOQ", { selector: "summary" })).toBeVisible();
    expect(await screen.findByRole("radio", { name: "In-house" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: /Edit base amount/ })).not.toBeInTheDocument();
  });

  it("keeps frozen bid responses visible but read-only after a base rate save", async () => {
    access.manageBaseRate = true;
    const sent: BasketEnquiry = { ...draftEnquiry, version: 3, status: "sent", vendorScopeCurrent: true, boqRevisionId: "revision-one",
      boqRevision: 1, boqDigest: digest, bidCount: 1,
      invitations: [{ id: "invitation-one", vendorId: "vendor-one", vendorName: "Sharma Interiors", vendorCode: "VEN-1",
        kind: "initial", status: "failed", sentAt: "2026-10-05T00:00:00Z", expiresAt: "2026-10-12T00:00:00Z", generation: 1 }] };
    installExecutionRate(sent);
    server.use(http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting/enquiries/enquiry-one/comparison", () =>
      HttpResponse.json({ data: { enquiryId: "enquiry-one", boqRevisionId: "revision-one", boqDigest: digest,
        comparisonDigest: digest, averageBidNetPaise: 10_000, recommendedBidId: "bid-one", awardId: null,
        rows: [{ bidId: "bid-one", vendorId: "vendor-one", vendorName: "Sharma Interiors", officialKpiScoreBps: 8600,
          quoteNetPaise: 10_000, quoteGstPaise: 1_800, quoteGrossPaise: 11_800, priceScoreBps: 10_000,
          comparisonScoreBps: 9_300, eligible: true, blockers: [], recommended: true, priorityRank: 1, bidRevision: 1, lines: [] }],
        bidHistory: [], bidHistoryHasMore: false, counteroffers: [], counteroffersHasMore: false } })));
    let client!: QueryClient;
    const user = userEvent.setup(); await renderWorkspace((current) => { client = current; }, true);
    await user.click(await screen.findByRole("button", { name: /Open Painting in /i }));
    await user.click(await screen.findByText("Invitation status and WhatsApp", { selector: "summary" }));
    expect(await screen.findByRole("button", { name: "Resend invitation to Sharma Interiors" })).toBeVisible();
    expect(await screen.findByRole("button", { name: "Counteroffer" })).toBeVisible();
    expect(screen.getByRole("button", { name: /^Award$/u })).toBeVisible();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    await user.click(await screen.findByRole("button", { name: "Edit base amount for POP false ceiling" }));
    const input = screen.getByRole("textbox", { name: /Base amount for POP false ceiling/u });
    await user.clear(input);
    await user.type(input, "80");
    await user.click(screen.getByRole("button", { name: /^Save$/u }));
    await user.click(await screen.findByText("Revise sent BOQ", { selector: "summary" }));
    expect(await screen.findByText(/Internal basket pricing changed. Existing vendor links remain valid/u)).toBeVisible();
    expect(screen.getByRole("button", { name: "Resend invitation to Sharma Interiors" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Resend invitation to Sharma Interiors" }))
      .toHaveAccessibleDescription("The saved execution choice or pricing changed. Revise and resend the BOQ before sending further invitations.");
    expect(await screen.findByRole("heading", { name: "Compare bids" })).toBeVisible();
    expect(screen.getByText(/These responses belong to the previous frozen BOQ/u)).toBeVisible();
    expect(screen.getByRole("button", { name: "Counteroffer" })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^Award$/u })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: /Sharma Interiors/u })).toBeEnabled();
    expect(screen.getByText("Average bid price (before GST)").parentElement).toHaveTextContent("₹100.00");
    expect(screen.queryByText("Prior BOQ revisions")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Bids" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Comparison" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Bids" }));
    expect(screen.getByRole("heading", { name: "Invitation delivery" }).closest(".procurement-basket__stage-content")).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Comparison" }));
    expect(screen.getByRole("heading", { name: "Compare bids" }).closest(".procurement-basket__stage-content")).toHaveFocus();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["procurement", "basket-comparison", "project-one", basket.id], refetchType: "none" });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["procurement", "basket-award", "project-one", basket.id], refetchType: "none" });
    expect(screen.getByRole("button", { name: "Start BOQ revision" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Start BOQ revision" }));
    expect(screen.getByRole("button", { name: "Cancel revision" })).toBeVisible();
    await user.click(await screen.findByRole("checkbox", { name: /Decor Masters/u }));
    expect(screen.getByRole("button", { name: "Send bid invitations" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Resend invitation to Sharma Interiors" })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^Award$/u })).toBeDisabled();
  });

  it("does not let an older issued estimate lock the current approved source", async () => {
    access.manageBaseRate = true;
    installExecutionRate();
    server.use(http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting/enquiries", () =>
      HttpResponse.json({ data: [draftEnquiry, { ...draftEnquiry, id: "old-issued", status: "issued",
        estimateSource: { ...source, estimateVersion: 1 } }] })));
    const user = userEvent.setup(); await renderWorkspace();
    await user.click(await screen.findByRole("button", { name: /Open Painting in /i }));
    expect(await screen.findByRole("radio", { name: "In-house" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: /Edit base amount/ })).not.toBeInTheDocument();
  });

  it.each(["award_pending", "issued"] as const)("locks only carried source lines after final-source reconciliation of an older %s enquiry", async status => {
    access.manageBaseRate = true;
    const { writes } = installExecutionRate();
    const finalSource = { workflowVersion: 2 as const, phase: "post" as const, kind: "approved_final" as const,
      ...source, sourceSnapshotId: "final-snapshot", sourceDigest: "final-source-digest" };
    const carried = { ...detail.lines[0]!, mainLineName: "POP false ceiling", mode: executionMode };
    const added = { ...carried, sourceLineItemKey: "room-two:paint-one", roomId: "room-two", roomName: "Bedroom",
      mainLineName: "New ceiling line", mode: { ...executionMode,
        decision: { ...executionMode.decision!, id: "decision-two", sourceLineItemKey: "room-two:paint-one" } } };
    const currentBasket = { ...basket, includedLineCount: 2, readyLineCount: 2, approvedEstimatePaise: 60_000,
      baseCostPaise: 28_000, adjustedCostPaise: 30_000, workingTotalPaise: 38_000 };
    const locked: BasketEnquiry = { ...draftEnquiry, id: "older-locked-enquiry", status,
      estimateSource: { ...source, estimateVersion: 1, estimateReviewRoundId: "older-round" },
      boqRevisionId: "older-boq", boqRevision: 1, boqDigest: digest,
      sourceReconciliation: { id: "reconciliation-one", preparationSource: finalSource, preparationDigest: basketDigest,
        unchangedLineKeys: [carried.sourceLineItemKey] } };
    server.use(
      http.get("/api/v1/procurement/projects/project-one/baskets", () => HttpResponse.json({ data: groupedList([currentBasket], [30_000], "sub_vendor") })),
      http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting", () => HttpResponse.json({ data: {
        ...detail, ...currentBasket, preparationSource: finalSource, lines: [carried, added]
      } })),
      http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting/enquiries", () =>
        HttpResponse.json({ data: [draftEnquiry, locked] }))
    );
    const user = userEvent.setup(); await renderWorkspace();
    await user.click(await screen.findByRole("button", { name: "Open Painting in Sub-vendor" }));
    const lockedModes = await screen.findByRole("group", { name: "Execution source for POP false ceiling" });
    const newModes = await screen.findByRole("group", { name: "Execution source for New ceiling line" });
    await waitFor(() => expect(within(newModes).getByRole("radio", { name: "In-house" })).toBeEnabled());
    const modeAction = within(lockedModes).getByRole("radio", { name: "In-house" });
    expect(modeAction).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Edit base amount for POP false ceiling" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit base amount for New ceiling line" })).not.toBeInTheDocument();
    await user.click(modeAction);
    expect(within(lockedModes).getByRole("radio", { name: "Sub-vendor" })).toBeChecked();
    expect(writes).toEqual([]);
  });

  it.each<{ label: string; resolution: PurchaseOrderModeResolution }>([
    { label: "PMC without a saved decision", resolution: { ...mode, decision: null } },
    { label: "PMC with an execution preview", resolution: { ...mode, preview: { ...mode.preview!, mode: "sub_vendor" } } },
    { label: "PMC with a stale quantity", resolution: { ...mode, preview: { ...mode.preview!, quantity: "3" } } },
    { label: "Sub-vendor with an In-house preview", resolution: { ...executionMode, preview: { ...executionMode.preview!, mode: "in_house" } } },
    { label: "Sub-vendor with a stale quantity", resolution: { ...executionMode, preview: { ...executionMode.preview!, quantity: "3" } } }
  ])("blocks $label despite a ready basket flag", async ({ resolution }) => {
    const { creations, dispatches } = install();
    server.use(http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting", () => HttpResponse.json({ data: {
      ...detail, lines: [{ ...detail.lines[0]!, mode: resolution }]
    } })));
    const user = userEvent.setup(); await renderWorkspace();
    await user.click((await screen.findAllByRole("button", { name: /Open Painting in /i }))[0]!);
    const scope = await screen.findByRole("table", { name: "Included approved source lines for Painting" });
    const row = within(scope).getByRole("rowheader", { name: /Primer coat/u }).closest("tr")!;
    expect(within(row).getAllByRole("cell", { name: "Unavailable" })).toHaveLength(resolution.executionPolicy?.intent === "execution" ? 2 : 1);
    expect(within(row).queryByText("₹150.00")).not.toBeInTheDocument();
    await user.click(await screen.findByRole("checkbox", { name: /Sharma Interiors/u }));
    const send = screen.getByRole("button", { name: "Send bid invitations" });
    expect(send).toBeDisabled();
    expect(send).toHaveAccessibleDescription("Primer coat: Resolve this line’s saved Configuration mode and pricing before sending bid invitations.");
    expect(creations).toHaveLength(0); expect(dispatches).toHaveLength(0);
  });

  it("requires a saved execution choice despite a legacy automatic Sub-vendor suggestion", async () => {
    access.manageBaseRate = true;
    const { creations, dispatches } = install();
    let modeWrites = 0;
    const pendingBasket = { ...basket, classification: "standard" as const, automaticSubVendor: true, boqReady: true,
      standardCost: { totalPaise: 15_000, complete: true, provisional: true, pricedLineCount: 1 },
      readyLineCount: 0, workingTotalPaise: 0, workingTotalComplete: false, state: "partial" };
    const pendingDetail: ProcurementBasketDetail = { ...detail, ...pendingBasket,
      lines: [{ ...detail.lines[0]!, mode: { ...executionMode, state: "selection_required", decision: null, preview: null },
        standardCost: { state: "suggested", mode: "sub_vendor", calculationQuantity: "2",
          baseRates: [{ scope: "sub_vendor", ratePaise: 7_000 }], baseCostPaise: 14_000,
          adjustedCostPaise: 15_000, issues: [] } }] };
    server.use(
      http.get("/api/v1/procurement/projects/project-one/baskets", () => HttpResponse.json({ data: groupedList([pendingBasket], [null], "sub_vendor") })),
      http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting", () => HttpResponse.json({ data: pendingDetail })),
      http.post("/api/v1/procurement/projects/project-one/purchase-order-mode-decisions", () => { modeWrites += 1; return HttpResponse.json({ data: {} }); })
    );
    const user = userEvent.setup();
    const view = await renderWorkspace();
    const card = await screen.findByRole("button", { name: /Open Painting in /i });
    expect(within(card).getByText("Current cost")).toBeVisible();
    expect(within(card).getByText("Incomplete")).toBeVisible();
    await user.click(card);
    const scope = await screen.findByRole("table", { name: "Included approved source lines for Painting" });
    expect(within(scope).getAllByRole("columnheader").map((heading) => heading.textContent)).toEqual(["Item / description", "Unit", "Qty", "Bidding base per unit", "Bidding reference total"]);
    expect(within(scope).getByText("Execution selection pending")).toBeVisible();
    expect(within(scope).getAllByRole("cell", { name: "Unavailable" })).toHaveLength(2);
    expect(within(scope).queryByText("₹150.00")).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Sub-vendor" })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: "In-house" })).not.toBeChecked();
    await user.click(await screen.findByRole("checkbox", { name: /Sharma Interiors/u }));
    const send = screen.getByRole("button", { name: "Send bid invitations" });
    expect(send).toBeDisabled();
    expect(send).toHaveAccessibleDescription("Primer coat: Choose and save Sub-vendor or In-house before sending bid invitations.");
    expect(modeWrites).toBe(0); expect(creations).toHaveLength(0); expect(dispatches).toHaveLength(0);
    expect((await axe.run(view.container, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
  });

  it("keeps the approved quantity visible when a stale calculation uses a different quantity", async () => {
    install();
    const savedBasket = { ...basket, classification: "standard" as const, automaticSubVendor: true,
      adjustedCostPaise: 22_500,
      standardCost: { totalPaise: 15_000, complete: true, provisional: true, pricedLineCount: 1 } };
    const savedDetail: ProcurementBasketDetail = { ...detail, ...savedBasket,
      lines: [{ ...detail.lines[0]!, mode: { ...mode, decision: { ...mode.decision!, quantity: "3" },
        preview: { ...mode.preview!, quantity: "3", adjustedCostPaise: 22_500 } },
        standardCost: { state: "suggested", mode: "sub_vendor", calculationQuantity: "2",
          baseRates: [{ scope: "sub_vendor", ratePaise: 7_000 }], baseCostPaise: 14_000,
          adjustedCostPaise: 15_000, issues: [] } }] };
    server.use(
      http.get("/api/v1/procurement/projects/project-one/baskets", () => HttpResponse.json({ data: groupedList([savedBasket], [22_500]) })),
      http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting", () => HttpResponse.json({ data: savedDetail }))
    );
    const user = userEvent.setup(); await renderWorkspace();
    const card = await screen.findByRole("button", { name: /Open Painting in /i });
    expect(within(card).getByText("₹225.00")).toBeVisible();
    await user.click(card);
    const scope = await screen.findByRole("table", { name: "Included approved source lines for Painting" });
    const lineRow = within(scope).getByRole("rowheader", { name: /Primer coat/u }).closest("tr")!;
    expect(within(lineRow).getByText("PMC · Vendor handoff")).toBeVisible();
    expect(within(lineRow).getByText("2")).toBeVisible();
    expect(within(lineRow).queryByText("3")).not.toBeInTheDocument();
    expect(within(lineRow).queryByText("₹225.00")).not.toBeInTheDocument();
    expect(within(lineRow).queryByText("₹150.00")).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Sub-vendor" })).not.toBeInTheDocument();
  });

  it("shows an execution pricing blocker without a fabricated complete cost", async () => {
    const { creations, dispatches } = install();
    const blockedBasket = { ...basket, classification: "standard" as const, automaticSubVendor: true, boqReady: false,
      standardCost: { totalPaise: null, complete: false, provisional: false, pricedLineCount: 0 },
      readyLineCount: 0, workingTotalComplete: false };
    server.use(
      http.get("/api/v1/procurement/projects/project-one/baskets", () => HttpResponse.json({ data: groupedList([blockedBasket], [null], "sub_vendor") })),
      http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting", () => HttpResponse.json({ data: {
        ...detail, ...blockedBasket, lines: [{ ...detail.lines[0]!, baseUnitRatePaise: null, mode: { ...executionMode, state: "unavailable", preview: null,
          revision: { ...mode.revision!, status: "draft" },
          issues: [{ code: "MISSING_SCOPE", message: "Pinned Sub-vendor scope is missing." }] },
          standardCost: { state: "unavailable", mode: null, calculationQuantity: null, baseRates: [],
            baseCostPaise: null, adjustedCostPaise: null, issues: [{ code: "MISSING_SCOPE", message: "Pinned Sub-vendor scope is missing." }] } }]
      } }))
    );
    const user = userEvent.setup(); await renderWorkspace();
    const card = await screen.findByRole("button", { name: /Open Painting in /i });
    expect(within(card).getByText("Incomplete")).toBeVisible();
    await user.click(card);
    const scope = await screen.findByRole("table", { name: "Included approved source lines for Painting" });
    expect(within(scope).getAllByText("Unavailable")).toHaveLength(2);
    expect(within(scope).getByText("Pinned Sub-vendor scope is missing.")).toBeVisible();
    expect(screen.getAllByText("Pinned Sub-vendor scope is missing.")).toHaveLength(1);
    expect(screen.getByText("₹300.00", { selector: ".procurement-basket__scope-summary dd" })).toBeVisible();
    expect(screen.getByText("₹300.00", { selector: ".procurement-basket__scope-total strong" })).toBeVisible();
    expect(screen.getByRole("radio", { name: "Sub-vendor" })).toBeDisabled();
    await user.click(await screen.findByRole("checkbox", { name: /Sharma Interiors/u }));
    await user.click(screen.getByRole("checkbox", { name: /Decor Masters/u }));
    const send = screen.getByRole("button", { name: "Send bid invitations" });
    expect(screen.getByText("2 vendors selected")).toBeVisible();
    expect(send).toBeDisabled();
    expect(send).toHaveAccessibleDescription("Primer coat: Pinned Sub-vendor scope is missing.");
    expect(creations).toHaveLength(0);
    expect(dispatches).toHaveLength(0);
    expect(screen.queryByRole("heading", { name: "Bill of quantities" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: /Scope/u })).not.toBeInTheDocument();
  });

  it("lets Procurement shortlist vendors while a priced draft Configuration waits for activation", async () => {
    const { creations, dispatches } = install();
    const draftBasket = { ...basket, classification: "standard" as const, automaticSubVendor: true, boqReady: false,
      standardCost: { totalPaise: 15_000, complete: true, provisional: true, pricedLineCount: 1 },
      readyLineCount: 0, workingTotalComplete: false };
    const draftDetail: ProcurementBasketDetail = { ...detail, ...draftBasket,
      lines: [{ ...detail.lines[0]!, mode: { ...executionMode, state: "unavailable", preview: null,
        revision: { ...mode.revision!, status: "draft" } },
        standardCost: { state: "suggested", mode: "sub_vendor", calculationQuantity: "2",
          baseRates: [{ scope: "sub_vendor", ratePaise: 7_000 }], baseCostPaise: 14_000,
          adjustedCostPaise: 15_000, issues: [] } }] };
    server.use(
      http.get("/api/v1/procurement/projects/project-one/baskets", () => HttpResponse.json({ data: groupedList([draftBasket], [15_000], "sub_vendor") })),
      http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting", () => HttpResponse.json({ data: draftDetail }))
    );
    const user = userEvent.setup(); const view = await renderWorkspace();
    await user.click(await screen.findByRole("button", { name: /Open Painting in /i }));
    const search = await screen.findByRole("searchbox", { name: "Search vendors" });
    expect(search).toBeEnabled();
    await user.type(search, "Sharma");
    await user.click(await screen.findByRole("checkbox", { name: /Sharma Interiors/u }));
    await user.clear(search);
    await user.type(search, "Decor");
    await user.click(await screen.findByRole("checkbox", { name: /Decor Masters/u }));
    expect(screen.getByText("2 vendors selected")).toBeVisible();
    const send = screen.getByRole("button", { name: "Send bid invitations" });
    expect(send).toBeDisabled();
    expect(send).toHaveAccessibleDescription("Primer coat: The current saved Configuration revision needs Super Admin activation before bid invitations can be sent.");
    expect(creations).toHaveLength(0);
    expect(dispatches).toHaveLength(0);
    expect((await axe.run(view.container, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
  });

  it("blocks an observed unverified price until an execution choice is saved", async () => {
    const { creations, dispatches } = install();
    const mismatch = { code: "PINNED_DIGEST_MISMATCH", message: "The saved Configuration content does not match its activated digest." };
    const observedDigest = "c".repeat(64);
    const observedBasket = { ...basket, classification: "standard" as const, automaticSubVendor: false, boqReady: false,
      standardCost: { totalPaise: 15_000, complete: true, provisional: true, pricedLineCount: 1 },
      readyLineCount: 0, workingTotalPaise: 0, workingTotalComplete: false, state: "partial" };
    const observedMode = { ...executionMode, state: "unavailable", decision: null, preview: null,
      options: [{ key: "sub_vendor", label: "Sub-vendor" }], issues: [mismatch],
      integrity: { status: "mismatch", activatedDigest: digest, observedDigest,
        candidateAvailability: [{ key: "sub_vendor", label: "Sub-vendor", available: true, issues: [] }] } } as PurchaseOrderModeResolution;
    const observedDetail: ProcurementBasketDetail = { ...detail, ...observedBasket,
      lines: [{ ...detail.lines[0]!, mode: observedMode,
        standardCost: { state: "observed_unverified", mode: "sub_vendor", calculationQuantity: "2",
          baseRates: [{ scope: "sub_vendor", ratePaise: 7_000 }], baseCostPaise: 14_000,
          adjustedCostPaise: 15_000, issues: [mismatch] } }] };
    server.use(
      http.get("/api/v1/procurement/projects/project-one/baskets", () => HttpResponse.json({ data: groupedList([observedBasket], [null], "sub_vendor") })),
      http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting", () => HttpResponse.json({ data: observedDetail }))
    );
    const user = userEvent.setup();
    const view = await renderWorkspace();
    await user.click(await screen.findByRole("button", { name: /Open Painting in /i }));
    const scope = await screen.findByRole("table", { name: "Included approved source lines for Painting" });
    const row = within(scope).getByRole("rowheader", { name: /Primer coat/u }).closest("tr")!;
    expect(within(row).queryByRole("cell", { name: "₹70.00" })).not.toBeInTheDocument();
    expect(within(row).getAllByRole("cell", { name: "Unavailable" })).toHaveLength(2);
    expect(within(row).queryByText("₹150.00")).not.toBeInTheDocument();
    expect(within(row).getByText(mismatch.message)).toBeVisible();
    expect(screen.getByRole("button", { name: "Review mode for Primer coat" })).toBeDisabled();
    await user.click(await screen.findByRole("checkbox", { name: /Sharma Interiors/u }));
    const send = screen.getByRole("button", { name: "Send bid invitations" });
    expect(send).toBeDisabled();
    expect(send).toHaveAccessibleDescription("Primer coat: Choose and save Sub-vendor or In-house before sending bid invitations.");
    expect(creations).toHaveLength(0); expect(dispatches).toHaveLength(0);
    expect((await axe.run(view.container, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
  });

  it.each(["missing", "unrecorded"] as const)("distinguishes %s execution details while keeping historical prices read-only", async status => {
    access.manageBaseRate = true;
    install();
    const historicalBasket = { ...basket, classification: "standard" as const, automaticSubVendor: false, boqReady: false,
      standardCost: { totalPaise: 15_000, complete: true, provisional: true, pricedLineCount: 1 },
      readyLineCount: 0, workingTotalComplete: false };
    const historicalDetail: ProcurementBasketDetail = { ...detail, ...historicalBasket,
      lines: [{ ...detail.lines[0]!,
        ...(status === "missing" ? { estimateMode: { approvedClassification: "standard" as const, approvedPricingMode: "sub_vendor" as const,
          mode: "sub_vendor" as const, provenance: "line" as const, issues: [] } } : {}),
        mode: { ...mode, executionPolicy: status === "unrecorded" ? { intent: "unrecorded", allowedModes: [] } : undefined,
          state: "unavailable", decision: null, preview: null },
        standardCost: { state: "suggested", mode: "sub_vendor", calculationQuantity: "2",
          baseRates: [{ scope: "sub_vendor", ratePaise: 7_000 }], baseCostPaise: 14_000,
          adjustedCostPaise: 15_000, issues: [] } }] };
    server.use(
      http.get("/api/v1/procurement/projects/project-one/baskets", () => HttpResponse.json({ data: groupedList([historicalBasket], [15_000], "sub_vendor") })),
      http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting", () => HttpResponse.json({ data: historicalDetail }))
    );
    const user = userEvent.setup(); await renderWorkspace();
    await user.click(await screen.findByRole("button", { name: /Open Painting in /i }));
    expect(screen.getByRole("button", { name: "Choose mode for Primer coat" })).toBeDisabled();
    expect(screen.getByText(status === "missing" ? "Execution details unavailable" : "Mode not recorded")).toBeVisible();
    expect(screen.queryByText(status === "missing" ? "Mode not recorded" : "Execution details unavailable")).not.toBeInTheDocument();
    expect(screen.getByText(status === "missing"
      ? "Execution details are unavailable. Refresh this page before choosing a mode."
      : "The approved estimate has no recorded execution choice. Review the approved estimate before choosing a mode.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Edit base amount for Primer coat" })).not.toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Send bid invitations" })).toBeDisabled();
    expect(screen.getByText("Primer coat: The approved execution path is unavailable. Refresh the source before sending invitations.")).toBeVisible();
  });

  it("keeps PMC mode review and respects backend BOQ readiness", async () => {
    install();
    const blockedSpecial = { ...basket, boqReady: false };
    server.use(
      http.get("/api/v1/procurement/projects/project-one/baskets", () => HttpResponse.json({ data: groupedList([blockedSpecial], [15_000]) })),
      http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting", () => HttpResponse.json({ data: { ...detail, ...blockedSpecial } }))
    );
    const user = userEvent.setup(); await renderWorkspace();
    await user.click(await screen.findByRole("button", { name: /Open Painting in /i }));
    expect(screen.getByRole("button", { name: "Review mode for Primer coat" })).toBeVisible();
    expect(await screen.findByRole("button", { name: "Send bid invitations" })).toBeDisabled();
    expect(screen.getByText("Review the current basket readiness before sending bid invitations.")).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Bill of quantities" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: /Scope/u })).not.toBeInTheDocument();
  });

  it("names an unready second manual line while keeping vendors selectable and legacy invitation actions blocked", async () => {
    const issue = "Save the current Configuration mode for this line.";
    const blockedBasket = { ...basket, includedLineCount: 2, readyLineCount: 1, boqReady: false };
    const secondLine = { ...detail.lines[0]!, sourceLineItemKey: "room-one:cove-one", mainLineId: "main-two",
      mainLineName: "Cove in Gypsum", approvedAmountPaise: 6_500,
      mode: { ...mode, state: "selection_required" as const, preview: null,
        issues: [{ code: "MODE_NOT_SAVED", message: issue }] } };
    const sent: BasketEnquiry = { ...draftEnquiry, status: "sent", version: 3, boqRevisionId: "revision-one",
      boqRevision: 1, boqDigest: digest, vendorScopeCurrent: true, bidCount: 1,
      lines: [...draftEnquiry.lines, { ...draftEnquiry.lines[0]!, id: "boq-line-two",
        sourceLineItemKey: secondLine.sourceLineItemKey, mainLineId: secondLine.mainLineId,
        mainLineName: secondLine.mainLineName, description: "Cove in Gypsum" }],
      invitations: [
        { id: "invitation-one", vendorId: "vendor-one", vendorName: "Sharma Interiors", vendorCode: "VEN-1",
          kind: "initial", status: "failed", sentAt: null, expiresAt: "2026-10-12T00:00:00Z", generation: 1 },
        { id: "invitation-two", vendorId: "vendor-two", vendorName: "Decor Masters", vendorCode: "VEN-2",
          kind: "initial", status: "consumed", sentAt: "2026-10-05T00:00:00Z", expiresAt: "2026-10-12T00:00:00Z", generation: 1 }
      ] };
    install(sent);
    server.use(
      http.get("/api/v1/procurement/projects/project-one/baskets", () => HttpResponse.json({ data: groupedList([blockedBasket], [null]) })),
      http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting", () => HttpResponse.json({ data: {
        ...detail, ...blockedBasket, lines: [detail.lines[0], secondLine]
      } })),
      http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting/enquiries/enquiry-one/comparison", () =>
        HttpResponse.json({ data: { enquiryId: sent.id, boqRevisionId: "revision-one", boqDigest: digest,
          comparisonDigest: digest, averageBidNetPaise: 5_000, recommendedBidId: "bid-two", awardId: null,
          rows: [{ bidId: "bid-two", vendorId: "vendor-two", vendorName: "Decor Masters",
            officialKpiScoreBps: 7100, quoteNetPaise: 5_000, quoteGstPaise: 0, quoteGrossPaise: 5_000,
            priceScoreBps: 10_000, comparisonScoreBps: 8_500, eligible: true, blockers: [],
            recommended: true, priorityRank: 1, bidRevision: 1, lines: [] }],
          bidHistory: [], bidHistoryHasMore: false, counteroffers: [], counteroffersHasMore: false } }))
    );
    const user = userEvent.setup(); await renderWorkspace();
    await user.click(await screen.findByRole("button", { name: /Open Painting in /i }));
    const first = await screen.findByRole("checkbox", { name: /Sharma Interiors/u });
    const second = await screen.findByRole("checkbox", { name: /Decor Masters/u });
    expect(first).toBeEnabled(); expect(second).toBeEnabled();
    await user.click(first); await user.click(second);
    const reason = `Cove in Gypsum: ${issue}`;
    const send = screen.getByRole("button", { name: "Send selected requests" });
    expect(send).toBeDisabled();
    expect(send).toHaveAccessibleDescription(reason);
    await user.click(screen.getByText("Invitation status and WhatsApp", { selector: "summary" }));
    const resend = screen.getByRole("button", { name: "Resend invitation to Sharma Interiors" });
    expect(resend).toBeDisabled(); expect(resend).toHaveAccessibleDescription(reason);
    expect(await screen.findByRole("heading", { name: "Compare bids" })).toBeVisible();
    const counteroffer = screen.getByRole("button", { name: "Counteroffer" });
    expect(counteroffer).toBeDisabled();
    expect(counteroffer).toHaveAccessibleDescription(`Updated bid requests are paused: ${reason}`);
    expect(screen.getByRole("button", { name: "Award" })).toBeEnabled();
  });

  it("omits zero-value source lines that the basket total excludes", async () => {
    install();
    server.use(http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting", () => HttpResponse.json({ data: {
      ...detail, includedLineCount: 0, readyLineCount: 0, baseCostPaise: 0, adjustedCostPaise: 0,
      workingTotalPaise: 0, workingTotalComplete: true,
      lines: [{ ...detail.lines[0]!, approvedAmountPaise: 0 }]
    } })));
    const user = userEvent.setup(); await renderWorkspace();
    await user.click((await screen.findAllByRole("button", { name: /Open Painting in /i }))[0]!);
    expect(await screen.findByText("No priced approved source lines are available in this basket.")).toBeVisible();
    expect(screen.queryByRole("table", { name: "Included approved source lines for Painting" })).not.toBeInTheDocument();
    expect(screen.getByText("₹0.00", { selector: ".procurement-basket__scope-summary dd" })).toBeVisible();
    expect(screen.getByText("₹0.00", { selector: ".procurement-basket__scope-total strong" })).toBeVisible();
  });

  it("keeps same-named baskets separate by ID and drills into one approved source", async () => {
    install(); const user = userEvent.setup(); const view = await renderWorkspace();
    const paintingCards = await screen.findAllByRole("button", { name: /Open Painting in /i });
    expect(paintingCards).toHaveLength(2);
    await user.click(paintingCards[0]!);
    expect(await screen.findByRole("heading", { name: "Painting" })).toBeVisible();
    expect(screen.getByRole("navigation", { name: "Procurement breadcrumb" })).toHaveTextContent(/Aurora Villa.*Painting/u);
    const scope = screen.getByRole("table", { name: "Included approved source lines for Painting" });
    const line = within(scope).getByRole("rowheader", { name: /Primer coat/u }).closest("tr");
    expect(line).not.toBeNull();
    expect(within(line!).getByText(/₹70/u)).toBeVisible();
    expect(within(line!).getByText(/₹150/u)).toBeVisible();
    expect(screen.queryByText(/₹190/u)).not.toBeInTheDocument();
    const enquiryStage = screen.getByRole("button", { name: "Enquiry" });
    expect(enquiryStage).toHaveAttribute("aria-current", "step");
    enquiryStage.focus();
    await user.keyboard("{Enter}");
    expect(document.activeElement).toHaveClass("procurement-basket__stage-content");
    expect(enquiryStage).toHaveAttribute("aria-current", "step");
    const report = await axe.run(view.container, { rules: { "color-contrast": { enabled: false } } });
    expect(report.violations).toEqual([]);
  });

  it("shows an incomplete total without inventing a line amount", async () => {
    install();
    server.use(http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting", () => HttpResponse.json({ data: {
      ...detail, readyLineCount: 0, workingTotalPaise: 0, workingTotalComplete: false,
      lines: [{ ...detail.lines[0]!, mode: null, baseUnitRatePaise: null }]
    } })));
    const user = userEvent.setup();
    await renderWorkspace();
    await user.click((await screen.findAllByRole("button", { name: /Open Painting in /i }))[0]!);
    const scope = await screen.findByRole("table", { name: "Included approved source lines for Painting" });
    expect(within(scope).getAllByText("Unavailable")).toHaveLength(2);
    expect(screen.getAllByText("Incomplete").length).toBeGreaterThan(0);
  });

  it("sends every included approved line on one click without requesting BOQ details", async () => {
    const { creations, dispatches } = install(); const user = userEvent.setup(); await renderWorkspace();
    await user.click((await screen.findAllByRole("button", { name: /Open Painting in /i }))[0]!);
    expect(await screen.findByRole("navigation", { name: "Vendor enquiry progress" })).toBeVisible();
    expect(await screen.findByRole("searchbox", { name: "Search vendors" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Bill of quantities" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "City" })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("checkbox", { name: /Sharma Interiors/u }));
    await user.click(screen.getByRole("button", { name: "Send bid invitations" }));
    await waitFor(() => expect(creations).toHaveLength(1));
    expect(screen.queryByRole("heading", { name: "Complete BOQ details" })).not.toBeInTheDocument();
    expect(creations[0]).toMatchObject({ expectedPreparationDigest: basketDigest, lines: [{ sourceLineItemKey: "room-one:paint-one" }] });
    expect((creations[0] as { lines: unknown[] }).lines[0]).toEqual({ sourceLineItemKey: "room-one:paint-one" });
    expect(JSON.stringify(creations[0])).not.toMatch(/baseCostPaise|workingTotalPaise|sellingPaise/u);
    await waitFor(() => expect(dispatches).toHaveLength(1));
    expect(dispatches[0]).toMatchObject({ expectedPreparationDigest: basketDigest, vendorIds: ["vendor-one"] });
  });

  it("refreshes a saved draft when the approved line amount changes before sending", async () => {
    const currentDigest = "c".repeat(64);
    const { updates, dispatches } = install(draftEnquiry);
    server.use(http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting", () => HttpResponse.json({
      data: { ...detail, preparationDigest: currentDigest,
        lines: [{ ...detail.lines[0]!, approvedAmountPaise: 42_000 }] }
    })));
    const user = userEvent.setup(); await renderWorkspace();
    await user.click((await screen.findAllByRole("button", { name: /Open Painting in /i }))[0]!);
    await user.click(await screen.findByRole("checkbox", { name: /Sharma Interiors/u }));
    await user.click(screen.getByRole("button", { name: "Send bid invitations" }));
    await waitFor(() => expect(updates).toHaveLength(1));
    expect(updates[0]).toMatchObject({ expectedPreparationDigest: currentDigest });
    await waitFor(() => expect(dispatches).toHaveLength(1));
    expect(dispatches[0]).toMatchObject({ expectedPreparationDigest: currentDigest, vendorIds: ["vendor-one"] });
  });

  it("keeps vendor selections across searches in the visible enquiry panel", async () => {
    const { dispatches } = install(draftEnquiry);
    const user = userEvent.setup(); const view = await renderWorkspace();
    await user.click((await screen.findAllByRole("button", { name: /Open Painting in /i }))[0]!);
    const vendorPanel = await screen.findByRole("region", { name: "Choose vendors" });
    expect((await axe.run(view.container, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
    await user.type(screen.getByRole("searchbox", { name: "Search vendors" }), "Sharma");
    await user.click(await screen.findByRole("checkbox", { name: /Sharma Interiors/u }));
    expect(screen.queryByRole("checkbox", { name: /Decor Masters/u })).not.toBeInTheDocument();
    await user.clear(screen.getByRole("searchbox", { name: "Search vendors" }));
    await user.type(screen.getByRole("searchbox", { name: "Search vendors" }), "Decor");
    await user.click(await screen.findByRole("checkbox", { name: /Decor Masters/u }));
    expect(vendorPanel).toHaveTextContent("2 vendors selected");
    expect(screen.getByText("Selected: Sharma Interiors, Decor Masters")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Send bid invitations" }));
    await waitFor(() => expect(dispatches).toHaveLength(1));
    expect(dispatches[0]).toMatchObject({ vendorIds: ["vendor-one", "vendor-two"] });
  });

  it("keeps both prior bidders selectable on a two-line sent BOQ and requests updated bids without revising it", async () => {
    const secondLine = { ...detail.lines[0]!, sourceLineItemKey: "room-one:cove-one", mainLineId: "main-two",
      mainLineName: "Cove in Gypsum", approvedQuantity: "1", approvedUnit: "Rft", approvedAmountPaise: 6_500 };
    const sent: BasketEnquiry = { ...draftEnquiry, version: 3, status: "sent", boqRevisionId: "revision-one",
      boqRevision: 1, boqDigest: digest, vendorScopeCurrent: true, bidCount: 2,
      lines: [...draftEnquiry.lines, { ...draftEnquiry.lines[0]!, id: "boq-line-two",
        sourceLineItemKey: secondLine.sourceLineItemKey, mainLineId: secondLine.mainLineId,
        mainLineName: secondLine.mainLineName, description: "Cove in Gypsum", approvedUnit: "Rft", uomCode: "Rft" }],
      invitations: vendors.map((vendor, index) => ({ id: `invitation-${index}`, vendorId: vendor.vendorId,
        vendorName: vendor.name, vendorCode: vendor.code, kind: "initial" as const, status: "consumed",
        sentAt: "2026-10-05T00:00:00Z", expiresAt: "2026-10-12T00:00:00Z", generation: 1 })) };
    const { updates, dispatches, setEnquiry } = install(sent);
    const previews: unknown[] = [];
    const batches: unknown[] = [];
    server.use(
      http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting", () => HttpResponse.json({ data: {
        ...detail, name: "POP / Gypsum", lines: [detail.lines[0], secondLine], includedLineCount: 2, readyLineCount: 2
      } })),
      http.post("/api/v1/procurement/projects/project-one/baskets/basket-painting/enquiries/enquiry-one/invitation-batches/preview", async ({ request }) => {
        const body = await request.json() as { selection: { vendorIds: string[] } };
        previews.push(body);
        const ids = body.selection.vendorIds;
        return HttpResponse.json({ data: { enquiryId: sent.id, enquiryVersion: sent.version,
          boqRevisionId: sent.boqRevisionId, boqDigest: sent.boqDigest, selectedCount: ids.length,
          requiresReason: true, actions: ids.map((vendorId) => ({ vendorId,
            vendorName: vendors.find((vendor) => vendor.vendorId === vendorId)!.name,
            action: "updated_bid_request", invitationStatus: "consumed", priorBidId: `bid-${vendorId}` })) } });
      }),
      http.post("/api/v1/procurement/projects/project-one/baskets/basket-painting/enquiries/enquiry-one/invitation-batches", async ({ request }) => {
        const body = await request.json() as { selection: { vendorIds: string[] } };
        batches.push(body);
        const updated = { ...sent, version: 4 };
        setEnquiry(updated);
        return HttpResponse.json({ data: { enquiry: updated, selectedCount: body.selection.vendorIds.length,
          results: body.selection.vendorIds.map((vendorId) => ({ vendorId, action: "updated_bid_request",
            status: "sent", invitationId: `updated-${vendorId}` })) } });
      })
    );
    const user = userEvent.setup(); const view = await renderWorkspace();
    await user.click((await screen.findAllByRole("button", { name: /Open Painting in /i }))[0]!);
    expect(await screen.findByText("Cove in Gypsum")).toBeVisible();
    expect(await screen.findByRole("button", { name: "Comparison" })).toHaveAttribute("aria-current", "step");
    const first = await screen.findByRole("checkbox", { name: /Sharma Interiors/u });
    const second = await screen.findByRole("checkbox", { name: /Decor Masters/u });
    expect(first).toBeEnabled(); expect(second).toBeEnabled();
    expect(screen.getAllByText("Bid received")).toHaveLength(2);
    await user.click(first); await user.click(second);
    expect(await screen.findByRole("region", { name: "Planned invitation actions" })).toHaveTextContent("2 vendors");
    expect(screen.getByRole("button", { name: "Send selected requests" })).toBeDisabled();
    await user.type(screen.getByRole("textbox", { name: "Reason for requesting updated bids" }), "Please quote the revised timing.");
    expect(screen.getByRole("button", { name: "Send selected requests" })).toBeEnabled();
    expect((await axe.run(view.container, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Send selected requests" }));
    await waitFor(() => expect(batches).toHaveLength(1));
    expect(batches[0]).toMatchObject({ expectedVersion: 3, boqRevisionId: "revision-one", boqDigest: digest,
      selection: { kind: "vendors", vendorIds: ["vendor-one", "vendor-two"] },
      counterofferReason: "Please quote the revised timing." });
    expect(previews.length).toBeGreaterThan(0);
    expect(updates).toHaveLength(0); expect(dispatches).toHaveLength(0);
    expect(await screen.findByRole("status", { name: "Invitation results" })).toHaveTextContent("Email sent");
  });

  it("selects the whole Main Basket beyond one page and keeps exclusions across search before draft dispatch", async () => {
    const { dispatches } = install(draftEnquiry);
    const manyVendors = Array.from({ length: 52 }, (_, index) => ({ ...vendors[0]!, vendorId: `vendor-${index + 1}`,
      code: `VEN-${index + 1}`, name: `Vendor ${index + 1}` }));
    server.use(http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting/vendor-candidates", ({ request }) => {
      const params = new URL(request.url).searchParams;
      const matched = manyVendors.filter((vendor) => vendor.name.toLowerCase().includes((params.get("q") ?? "").toLowerCase()));
      const offset = Number(params.get("offset") ?? 0);
      return HttpResponse.json({ data: { projectCity: null, items: matched.slice(offset, offset + 50), total: matched.length,
        matchingVendorCount: matched.length, blockedReasonCounts: {}, limit: 50, offset } });
    }));
    const user = userEvent.setup(); await renderWorkspace();
    await user.click((await screen.findAllByRole("button", { name: /Open Painting in /i }))[0]!);
    await user.click(await screen.findByRole("button", { name: "Select all eligible (52)" }));
    expect(screen.getByText("52 vendors selected")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Next" }));
    const vendor51 = await screen.findByRole("checkbox", { name: /Vendor 51/u });
    expect(vendor51).toBeChecked();
    await user.click(vendor51);
    expect(screen.getByText("51 vendors selected")).toBeVisible();
    await user.type(screen.getByRole("searchbox", { name: "Search vendors" }), "Vendor 1");
    expect(await screen.findByRole("checkbox", { name: /^Vendor 1 VEN-1/u })).toBeChecked();
    expect(screen.getByText("51 vendors selected")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Send bid invitations" }));
    await waitFor(() => expect(dispatches).toHaveLength(1));
    expect(dispatches[0]).toMatchObject({ selection: { kind: "all_eligible", excludedVendorIds: ["vendor-51"] } });
  });

  it("keeps vendor selection available but requires a new BOQ before invitations after internal pricing drift", async () => {
    const sent: BasketEnquiry = { ...draftEnquiry, status: "sent", version: 3, boqRevisionId: "revision-one",
      boqRevision: 1, boqDigest: digest, vendorScopeCurrent: true, bidCount: 0,
      invitations: [{ id: "invitation-one", vendorId: "vendor-one", vendorName: "Sharma Interiors", vendorCode: "VEN-1",
        kind: "initial", status: "sent", sentAt: "2026-10-05T00:00:00Z", expiresAt: "2099-01-01T00:00:00Z", generation: 1 }] };
    const { updates, dispatches } = install(sent);
    const previews: unknown[] = [];
    const changedDigest = "c".repeat(64);
    server.use(
      http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting", () => HttpResponse.json({ data: {
        ...detail, preparationDigest: changedDigest
      } })),
      http.post("/api/v1/procurement/projects/project-one/baskets/basket-painting/enquiries/enquiry-one/invitation-batches/preview", async ({ request }) => {
        previews.push(await request.json());
        return HttpResponse.json({ data: { enquiryId: sent.id, enquiryVersion: sent.version, boqRevisionId: sent.boqRevisionId,
          boqDigest: sent.boqDigest, selectedCount: 1, requiresReason: false,
          actions: [{ vendorId: "vendor-two", vendorName: "Decor Masters", action: "first_invitation",
            invitationStatus: null, priorBidId: null }] } });
      })
    );
    const user = userEvent.setup(); await renderWorkspace();
    await user.click((await screen.findAllByRole("button", { name: /Open Painting in /i }))[0]!);
    const newVendor = await screen.findByRole("checkbox", { name: /Decor Masters/u });
    expect(newVendor).toBeEnabled();
    await user.click(newVendor);
    expect(newVendor).toBeChecked();
    expect(screen.queryByRole("region", { name: "Planned invitation actions" })).not.toBeInTheDocument();
    const send = screen.getByRole("button", { name: "Send selected requests" });
    expect(send).toBeDisabled();
    expect(send).toHaveAccessibleDescription("The saved execution choice or pricing changed. Revise and resend the BOQ before sending further invitations.");
    await user.click(send);
    expect(previews).toEqual([]); expect(updates).toEqual([]); expect(dispatches).toEqual([]);
    await user.click(screen.getByText("Revise sent BOQ", { selector: "summary" }));
    await user.click(screen.getByRole("button", { name: "Start BOQ revision" }));
    await user.click(await screen.findByRole("checkbox", { name: /Decor Masters/u }));
    expect(screen.getByRole("button", { name: "Send bid invitations" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Send bid invitations" }));
    await waitFor(() => expect(dispatches).toHaveLength(1));
    expect(updates).toEqual([expect.objectContaining({ expectedVersion: 3, expectedPreparationDigest: changedDigest,
      lines: [{ sourceLineItemKey: "room-one:paint-one" }] })]);
    expect(dispatches[0]).toMatchObject({ expectedPreparationDigest: changedDigest, vendorIds: ["vendor-two"] });
    expect(previews).toEqual([]);
  });

  it("shows authoritative mixed actions and per-vendor delivery outcomes for basket-wide selection", async () => {
    const mixedVendors = [...vendors, { ...vendors[0]!, vendorId: "vendor-three", code: "VEN-3", name: "Third Vendor" },
      { ...vendors[0]!, vendorId: "vendor-four", code: "VEN-4", name: "Fourth Vendor" }];
    const sent: BasketEnquiry = { ...draftEnquiry, status: "sent", version: 3, boqRevisionId: "revision-one",
      boqRevision: 1, boqDigest: digest, vendorScopeCurrent: true, bidCount: 1,
      invitations: [
        { id: "invitation-one", vendorId: "vendor-one", vendorName: "Sharma Interiors", vendorCode: "VEN-1",
          kind: "initial", status: "consumed", sentAt: "2026-10-05T00:00:00Z", expiresAt: "2026-10-12T00:00:00Z", generation: 1 },
        { id: "invitation-two", vendorId: "vendor-two", vendorName: "Decor Masters", vendorCode: "VEN-2",
          kind: "initial", status: "sent", sentAt: "2026-10-05T00:00:00Z", expiresAt: "2099-01-01T00:00:00Z", generation: 1 },
        { id: "invitation-three", vendorId: "vendor-three", vendorName: "Third Vendor", vendorCode: "VEN-3",
          kind: "initial", status: "failed", sentAt: null, expiresAt: "2026-10-12T00:00:00Z", generation: 1 }
      ] };
    const { setEnquiry } = install(sent);
    const actions = [
      { vendorId: "vendor-one", vendorName: "Sharma Interiors", action: "updated_bid_request", invitationStatus: "consumed", priorBidId: "bid-one" },
      { vendorId: "vendor-two", vendorName: "Decor Masters", action: "already_invited", invitationStatus: "sent", priorBidId: null },
      { vendorId: "vendor-three", vendorName: "Third Vendor", action: "retry", invitationStatus: "failed", priorBidId: null },
      { vendorId: "vendor-four", vendorName: "Fourth Vendor", action: "first_invitation", invitationStatus: null, priorBidId: null }
    ];
    const batches: unknown[] = [];
    server.use(
      http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting/vendor-candidates", ({ request }) => {
        const query = new URL(request.url).searchParams.get("q")?.toLowerCase() ?? "";
        const items = mixedVendors.filter((vendor) => vendor.name.toLowerCase().includes(query));
        return HttpResponse.json({ data: { projectCity: null, items, total: items.length,
          matchingVendorCount: items.length, blockedReasonCounts: {}, limit: 50, offset: 0 } });
      }),
      http.post("/api/v1/procurement/projects/project-one/baskets/basket-painting/enquiries/enquiry-one/invitation-batches/preview", () =>
        HttpResponse.json({ data: { enquiryId: sent.id, enquiryVersion: 3, boqRevisionId: "revision-one",
          boqDigest: digest, selectedCount: 4, requiresReason: true, actions } })),
      http.post("/api/v1/procurement/projects/project-one/baskets/basket-painting/enquiries/enquiry-one/invitation-batches", async ({ request }) => {
        batches.push(await request.json()); const updated = { ...sent, version: 4 }; setEnquiry(updated);
        return HttpResponse.json({ data: { enquiry: updated, selectedCount: 4,
          results: actions.map((item) => ({ vendorId: item.vendorId, action: item.action,
            status: item.action === "retry" ? "failed" : item.action === "already_invited" ? "already_invited" :
              item.action === "first_invitation" ? "pending" : "sent", invitationId: null })) } });
      })
    );
    const user = userEvent.setup(); await renderWorkspace();
    await user.click((await screen.findAllByRole("button", { name: /Open Painting in /i }))[0]!);
    await user.click(await screen.findByRole("button", { name: "Select all eligible (4)" }));
    const plan = await screen.findByRole("region", { name: "Planned invitation actions" });
    await waitFor(() => expect(plan).toHaveTextContent("Already invited — no new message"));
    expect(plan).toHaveTextContent("Retry delivery");
    expect(plan).toHaveTextContent("First invitation");
    expect(plan).toHaveTextContent("Request updated bid");
    await user.type(screen.getByRole("textbox", { name: "Reason for requesting updated bids" }), "Please provide an updated quote.");
    await user.click(screen.getByRole("button", { name: "Send selected requests" }));
    await waitFor(() => expect(batches).toHaveLength(1));
    expect(batches[0]).toMatchObject({ selection: { kind: "all_eligible" }, counterofferReason: "Please provide an updated quote." });
    const results = await screen.findByRole("status", { name: "Invitation results" });
    expect(results).toHaveTextContent("Delivery failed; retry is available");
    expect(results).toHaveTextContent("No new message");
    expect(results).toHaveTextContent("Delivery pending");
    expect(results).toHaveTextContent("Email sent");
  });

  it("uses explicit final-source reconciliation to retain unchanged vendor bids despite the original digest", async () => {
    const finalSource = { workflowVersion: 2 as const, phase: "post" as const, kind: "approved_final" as const,
      ...source, sourceSnapshotId: "final-snapshot", sourceDigest: "final-digest" };
    install({ ...draftEnquiry, status: "sent", boqRevisionId: "revision-one", boqRevision: 1, boqDigest: digest,
      preparationDigest: "original-digest", vendorScopeCurrent: true, bidCount: 1,
      sourceReconciliation: { id: "reconciliation-one", preparationSource: finalSource, preparationDigest: basketDigest,
        unchangedLineKeys: ["room-one:paint-one"] } });
    server.use(http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting", () => HttpResponse.json({ data: { ...detail, preparationSource: finalSource } })));
    const user = userEvent.setup(); await renderWorkspace();
    await user.click((await screen.findAllByRole("button", { name: /Open Painting in /i }))[0]!);
    expect(await screen.findByText("Enquiry reconciled with the final estimate")).toBeVisible();
    expect(screen.queryByText(/These responses belong to the previous frozen BOQ/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reconcile enquiry with final estimate" })).not.toBeInTheDocument();
  });

  it.each(["later-drift", "missing-reconciliation-digest"])("keeps reconciled bid history readable but blocks stale commercial actions: %s", async (scenario) => {
    const finalSource = { workflowVersion: 2 as const, phase: "post" as const, kind: "approved_final" as const,
      ...source, sourceSnapshotId: "final-snapshot", sourceDigest: "final-digest" };
    const sent: BasketEnquiry = { ...draftEnquiry, status: "sent", version: 3, boqRevisionId: "revision-one",
      boqRevision: 1, boqDigest: digest, preparationDigest: "original-digest", vendorScopeCurrent: true, bidCount: 1,
      sourceReconciliation: { id: "reconciliation-one", preparationSource: finalSource,
        ...(scenario === "later-drift" ? { preparationDigest: basketDigest } : {}), unchangedLineKeys: ["room-one:paint-one"] },
      invitations: [{ id: "invitation-one", vendorId: "vendor-one", vendorName: "Sharma Interiors", vendorCode: "VEN-1",
        kind: "initial", status: "failed", sentAt: null, expiresAt: "2099-01-01T00:00:00Z", generation: 1 }] };
    const { updates, dispatches } = install(sent);
    let currentDigest = basketDigest;
    const attemptedWrites: string[] = [];
    server.use(
      http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting", () => HttpResponse.json({ data: {
        ...detail, preparationSource: finalSource, preparationDigest: currentDigest
      } })),
      http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting/enquiries/enquiry-one/comparison", () =>
        HttpResponse.json({ data: { enquiryId: "enquiry-one", boqRevisionId: "revision-one", boqDigest: digest,
          comparisonDigest: digest, averageBidNetPaise: 10_000, recommendedBidId: "bid-one", awardId: null,
          rows: [{ bidId: "bid-one", vendorId: "vendor-one", vendorName: "Sharma Interiors", officialKpiScoreBps: 8600,
            quoteNetPaise: 10_000, quoteGstPaise: 1_800, quoteGrossPaise: 11_800, priceScoreBps: 10_000,
            comparisonScoreBps: 9_300, eligible: true, blockers: [], recommended: true, priorityRank: 1, bidRevision: 1, lines: [] }],
          bidHistory: [], bidHistoryHasMore: false, counteroffers: [], counteroffersHasMore: false } })),
      ...["invitation-batches", "resend-invitation", "awards"].map(action =>
        http.post(`/api/v1/procurement/projects/project-one/baskets/basket-painting/enquiries/enquiry-one/${action}`, () => {
          attemptedWrites.push(action);
          return HttpResponse.json({ error: { message: "Stale mutation must not be submitted." } }, { status: 409 });
        }))
    );
    let client!: QueryClient;
    const user = userEvent.setup(); await renderWorkspace(value => { client = value; });
    await user.click((await screen.findAllByRole("button", { name: /Open Painting in /i }))[0]!);
    await user.click(await screen.findByText("Invitation status and WhatsApp", { selector: "summary" }));
    const resend = await screen.findByRole("button", { name: "Resend invitation to Sharma Interiors" });
    const award = await screen.findByRole("button", { name: /^Award$/u });
    if (scenario === "later-drift") {
      await waitFor(() => { expect(resend).toBeEnabled(); expect(award).toBeEnabled(); });
      expect(screen.queryByText(/These responses belong to the previous frozen BOQ/)).not.toBeInTheDocument();
      currentDigest = "c".repeat(64);
      await act(async () => { await client.invalidateQueries({ queryKey: procurementBasketKeys.detail("project-one", basket.id) }); });
    }
    expect(await screen.findByText("Enquiry reconciled with the final estimate")).toBeVisible();
    expect(screen.getByText(/These responses belong to the previous frozen BOQ/)).toBeVisible();
    expect(resend).toBeDisabled();
    expect(resend).toHaveAccessibleDescription("The saved execution choice or pricing changed. Revise and resend the BOQ before sending further invitations.");
    expect(award).toBeDisabled();
    expect(screen.getByRole("button", { name: "Counteroffer" })).toBeDisabled();
    const vendor = screen.getByRole("checkbox", { name: /Decor Masters/u });
    expect(vendor).toBeEnabled();
    await user.click(vendor);
    expect(vendor).toBeChecked();
    const send = screen.getByRole("button", { name: "Send selected requests" });
    expect(send).toBeDisabled();
    expect(send).toHaveAccessibleDescription("The saved execution choice or pricing changed. Revise and resend the BOQ before sending further invitations.");
    expect(screen.queryByRole("region", { name: "Planned invitation actions" })).not.toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Vendor bid comparison" })).toHaveTextContent("Sharma Interiors");
    expect(screen.getByText("Average bid price (before GST)").parentElement).toHaveTextContent("₹100.00");
    await user.click(send); await user.click(resend); await user.click(award);
    expect(attemptedWrites).toEqual([]); expect(updates).toEqual([]); expect(dispatches).toEqual([]);
  });

  it("pauses a stale BOQ send until the current revision is loaded", async () => {
    const { dispatches, setEnquiry } = install(draftEnquiry);
    let client!: QueryClient;
    const user = userEvent.setup(); await renderWorkspace((value) => { client = value; });
    await user.click((await screen.findAllByRole("button", { name: /Open Painting in /i }))[0]!);
    await user.click(await screen.findByRole("checkbox", { name: /Sharma Interiors/u }));
    setEnquiry({ ...draftEnquiry, version: 2, lines: [{ ...draftEnquiry.lines[0]!, deliveryLocation: "Remote site" }] });
    await act(async () => { await client.invalidateQueries({ queryKey: procurementBasketKeys.enquiries("project-one", basket.id) }); });
    expect(await screen.findByText(/The BOQ changed while you were editing/u)).toBeVisible();
    expect(screen.getByRole("button", { name: "Send bid invitations" })).toBeDisabled();
    expect(dispatches).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Load current BOQ" }));
    expect(screen.getByRole("button", { name: "Send bid invitations" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Send bid invitations" }));
    await waitFor(() => expect(dispatches).toHaveLength(1));
    expect(dispatches[0]).toMatchObject({ expectedVersion: 3 });
  });

  it("removes a selected vendor when refreshed eligibility is revoked", async () => {
    const { dispatches, setVendorEligible } = install(draftEnquiry);
    let client!: QueryClient;
    const user = userEvent.setup(); await renderWorkspace((value) => { client = value; });
    await user.click((await screen.findAllByRole("button", { name: /Open Painting in /i }))[0]!);
    await user.click(await screen.findByRole("checkbox", { name: /Sharma Interiors/u }));
    await user.click(screen.getByRole("checkbox", { name: /Decor Masters/u }));
    setVendorEligible("vendor-one", false);
    await act(async () => { await client.invalidateQueries({ queryKey: ["procurement", "basket-vendors", "project-one", basket.id] }); });
    expect(await screen.findByText(/A selected vendor is no longer eligible and was removed/u)).toBeVisible();
    expect(screen.queryByRole("checkbox", { name: /Sharma Interiors/u })).not.toBeInTheDocument();
    expect(screen.getByText("Selected: Decor Masters")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Send bid invitations" }));
    await waitFor(() => expect(dispatches).toHaveLength(1));
    expect(dispatches[0]).toMatchObject({ vendorIds: ["vendor-two"] });
  });

  it("recovers from a vendor directory error and explains an empty result", async () => {
    install(draftEnquiry);
    let fail = true;
    server.use(http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting/vendor-candidates", () => fail ?
      HttpResponse.json({ error: { code: "DIRECTORY_UNAVAILABLE", message: "Directory temporarily unavailable" } }, { status: 503 }) :
      HttpResponse.json({ data: { projectCity: { name: "Bengaluru", key: "bengaluru" }, total: 0,
        matchingVendorCount: 1, blockedReasonCounts: { contact_missing: 1 }, limit: 50, offset: 0, items: [] } })));
    const user = userEvent.setup(); await renderWorkspace();
    await user.click((await screen.findAllByRole("button", { name: /Open Painting in /i }))[0]!);
    expect(await screen.findByRole("button", { name: "Try again" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Send bid invitations" })).toBeDisabled();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No active vendors are ready for this main basket.")).toBeVisible();
    expect(screen.getByText("Missing contact email: 1")).toBeVisible();
    expect(screen.getByRole("link", { name: "Manage vendors" })).toBeVisible();
  });

  it("retries a failed vendor link without changing the frozen BOQ revision", async () => {
    const failedEnquiry: BasketEnquiry = { id: "enquiry-one", projectId: "project-one", mainBasketId: basket.id,
      version: 3, status: "sent", estimateSource: source, preparationDigest: basketDigest, vendorScopeCurrent: true, boqRevisionId: "revision-one",
      boqRevision: 1, boqDigest: digest, lines: [], bidCount: 0, awardId: null,
      invitations: [{ id: "invitation-one", vendorId: "vendor-one", vendorName: "Sharma Interiors", vendorCode: "VEN-1",
        kind: "initial", status: "failed", sentAt: null, expiresAt: "2026-10-12T00:00:00Z", generation: 1 }] };
    install(failedEnquiry);
    const retries: unknown[] = [];
    server.use(http.post("/api/v1/procurement/projects/project-one/baskets/basket-painting/enquiries/enquiry-one/resend-invitation", async ({ request }) => {
      retries.push(await request.json());
      return HttpResponse.json({ data: { ...failedEnquiry, version: 4,
        invitations: [{ ...failedEnquiry.invitations[0], id: "invitation-two", kind: "resend", status: "sent", generation: 2 }] } });
    }));
    const user = userEvent.setup(); await renderWorkspace();
    await user.click((await screen.findAllByRole("button", { name: /Open Painting in /i }))[0]!);
    expect(await screen.findByRole("button", { name: "Bids" })).toHaveAttribute("aria-current", "step");
    await user.click(await screen.findByText("Invitation status and WhatsApp", { selector: "summary" }));
    await user.click(await screen.findByRole("button", { name: "Resend invitation to Sharma Interiors" }));
    await waitFor(() => expect(retries).toHaveLength(1));
    expect(retries[0]).toMatchObject({ expectedVersion: 3, vendorId: "vendor-one" });
    expect(JSON.stringify(retries[0])).not.toMatch(/boqRevisionId|lines|unitPricePaise/u);
  });

  it("prepares each delivered vendor's WhatsApp invitation without claiming it was sent", async () => {
    const sent: BasketEnquiry = { ...draftEnquiry, status: "sent", version: 3, boqRevisionId: "revision-one",
      boqRevision: 1, boqDigest: digest, vendorScopeCurrent: true,
      invitations: vendors.map((vendor, index) => ({ id: `invitation-${index}`, vendorId: vendor.vendorId,
        vendorName: vendor.name, vendorCode: vendor.code, kind: "initial" as const, status: "sent",
        sentAt: "2026-10-05T00:00:00Z", expiresAt: "2099-01-01T00:00:00Z", generation: 1 })) };
    const { setEnquiry } = install(sent);
    let client!: QueryClient;
    const shared: string[] = [];
    server.use(http.post("/api/v1/procurement/projects/project-one/baskets/basket-painting/enquiries/enquiry-one/invitations/:vendorId/whatsapp-share-intent", ({ params }) => {
      shared.push(String(params.vendorId));
      return HttpResponse.json({ data: params.vendorId === "vendor-one"
        ? { available: true, shareUrl: "https://wa.me/919999999999?text=BOQ", blocker: null, expiresAt: "2099-01-01T00:00:00Z" }
        : { available: false, shareUrl: null, blocker: "No usable phone number", expiresAt: null } });
    }));
    const user = userEvent.setup(); await renderWorkspace((current) => { client = current; });
    await user.click((await screen.findAllByRole("button", { name: /Open Painting in /i }))[0]!);
    expect(screen.queryByRole("link", { name: /Open WhatsApp message/u })).not.toBeInTheDocument();
    await user.click(await screen.findByText("Invitation status and WhatsApp", { selector: "summary" }));
    await user.click(screen.getByRole("button", { name: "Prepare WhatsApp for Sharma Interiors" }));
    const ready = await screen.findByRole("link", { name: "Open WhatsApp message for Sharma Interiors" });
    expect(ready).toHaveAttribute("href", "https://wa.me/919999999999?text=BOQ");
    expect(ready).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByText("WhatsApp: Ready to send")).toBeVisible();
    expect(screen.queryByText("WhatsApp: Sent")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Prepare WhatsApp for Decor Masters" }));
    expect(await screen.findByText("WhatsApp: Unavailable · No usable phone number")).toBeVisible();
    expect(shared).toEqual(["vendor-one", "vendor-two"]);
    setEnquiry({ ...sent, version: 4, invitations: sent.invitations.map((invitation) => invitation.vendorId === "vendor-one"
      ? { ...invitation, id: "new-invitation-one", generation: 2 } : invitation) });
    await act(async () => { await client.invalidateQueries({ queryKey: procurementBasketKeys.enquiries("project-one", basket.id) }); });
    await waitFor(() => expect(screen.queryByRole("link", { name: "Open WhatsApp message for Sharma Interiors" })).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Prepare WhatsApp for Sharma Interiors" })).toBeVisible();
  });

  it("removes an expired WhatsApp link from an open enquiry and prepares a new one", async () => {
    const sent: BasketEnquiry = { ...draftEnquiry, status: "sent", version: 3, boqRevisionId: "revision-one",
      boqRevision: 1, boqDigest: digest, vendorScopeCurrent: true,
      invitations: [{ id: "invitation-one", vendorId: "vendor-one", vendorName: "Sharma Interiors", vendorCode: "VEN-1",
        kind: "initial", status: "sent", sentAt: "2026-10-05T00:00:00Z", expiresAt: "2099-01-01T00:00:00Z", generation: 1 }] };
    install(sent);
    let now = Date.now();
    const clock = vi.spyOn(Date, "now").mockImplementation(() => now);
    let preparations = 0;
    server.use(http.post("/api/v1/procurement/projects/project-one/baskets/basket-painting/enquiries/enquiry-one/invitations/vendor-one/whatsapp-share-intent", () => {
      preparations += 1;
      return HttpResponse.json({ data: { available: true, shareUrl: `https://wa.me/919999999999?text=BOQ${preparations}`,
        blocker: null, expiresAt: new Date(now + 60_000).toISOString() } });
    }));
    try {
      const user = userEvent.setup(); await renderWorkspace();
      await user.click((await screen.findAllByRole("button", { name: /Open Painting in /i }))[0]!);
      await user.click(await screen.findByText("Invitation status and WhatsApp", { selector: "summary" }));
      await user.click(screen.getByRole("button", { name: "Prepare WhatsApp for Sharma Interiors" }));
      expect(await screen.findByRole("link", { name: "Open WhatsApp message for Sharma Interiors" })).toHaveAttribute("href", "https://wa.me/919999999999?text=BOQ1");
      now += 60_001;
      act(() => { document.dispatchEvent(new Event("visibilitychange")); });
      await waitFor(() => expect(screen.queryByRole("link", { name: "Open WhatsApp message for Sharma Interiors" })).not.toBeInTheDocument());
      expect(screen.getByText("WhatsApp: Link expired")).toBeVisible();
      await user.click(screen.getByRole("button", { name: "Prepare new WhatsApp link for Sharma Interiors" }));
      expect(await screen.findByRole("link", { name: "Open WhatsApp message for Sharma Interiors" })).toHaveAttribute("href", "https://wa.me/919999999999?text=BOQ2");
      expect(preparations).toBe(2);
    } finally { clock.mockRestore(); }
  });

  it("keeps an all-failed BOQ draft retryable without dispatching a second revision", async () => {
    const failedDraft: BasketEnquiry = { ...draftEnquiry, version: 3, status: "draft", vendorScopeCurrent: true,
      boqRevisionId: "revision-one", boqRevision: 1, boqDigest: digest,
      invitations: [{ id: "invitation-one", vendorId: "vendor-one", vendorName: "Sharma Interiors", vendorCode: "VEN-1",
        kind: "initial", status: "failed", sentAt: null, expiresAt: "2026-10-12T00:00:00Z", generation: 1 }] };
    const { setEnquiry, dispatches } = install(failedDraft);
    const retries: unknown[] = [];
    server.use(http.post("/api/v1/procurement/projects/project-one/baskets/basket-painting/enquiries/enquiry-one/resend-invitation", async ({ request }) => {
      retries.push(await request.json());
      const sent = { ...failedDraft, version: 4, status: "sent" as const,
        invitations: [{ ...failedDraft.invitations[0]!, id: "invitation-two", kind: "resend" as const, status: "sent", generation: 2 }] };
      setEnquiry(sent);
      return HttpResponse.json({ data: sent });
    }));
    const user = userEvent.setup(); await renderWorkspace();
    await user.click((await screen.findAllByRole("button", { name: /Open Painting in /i }))[0]!);
    expect(await screen.findByText("Revise saved BOQ", { selector: "summary" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Send bid invitations" })).toBeDisabled();
    await user.click(screen.getByText("Invitation status and WhatsApp", { selector: "summary" }));
    await user.click(screen.getByRole("button", { name: "Resend invitation to Sharma Interiors" }));
    await waitFor(() => expect(retries).toHaveLength(1));
    expect(retries[0]).toMatchObject({ expectedVersion: 3, vendorId: "vendor-one" });
    expect(dispatches).toHaveLength(0);
    expect(await screen.findByText("Revise sent BOQ", { selector: "summary" })).toBeVisible();
  });

  it("keeps sent BOQ revision behind a secondary disclosure and resends with a new revision", async () => {
    const sentEnquiry: BasketEnquiry = { id: "enquiry-one", projectId: "project-one", mainBasketId: basket.id,
      version: 3, status: "sent", estimateSource: source, preparationDigest: basketDigest, vendorScopeCurrent: true, boqRevisionId: "revision-one",
      boqRevision: 1, boqDigest: digest, bidCount: 1, awardId: null,
      lines: [{ id: "boq-line-one", sourceLineItemKey: "room-one:paint-one", roomId: "room-one", roomName: "Living Room", subBasketId: "sub-one", subBasketName: "Interior paint", mainLineId: "main-one", mainLineName: "Primer coat", approvedQuantity: "2", approvedUnit: "sq-ft", uomId: "uom-one", uomCode: "sq-ft", uomDecimalScale: 2, description: "Primer coat", quantityMilliUnits: 2000, scopeType: "execution", targetDate: "2026-11-30", deliveryLocation: "Site" }],
      invitations: [{ id: "invitation-one", vendorId: "vendor-one", vendorName: "Sharma Interiors", vendorCode: "VEN-1", kind: "initial", status: "sent", sentAt: "2026-10-05T00:00:00Z", expiresAt: "2026-10-12T00:00:00Z", generation: 1 }] };
    const { updates, dispatches } = install(sentEnquiry);
    const user = userEvent.setup(); await renderWorkspace();
    await user.click((await screen.findAllByRole("button", { name: /Open Painting in /i }))[0]!);
    expect(await screen.findByRole("button", { name: "Comparison" })).toHaveAttribute("aria-current", "step");
    expect(await screen.findByText("Revise sent BOQ", { selector: "summary" })).toBeVisible();
    expect(screen.queryByLabelText("Delivery location")).not.toBeInTheDocument();
    await user.click(screen.getByText("Revise sent BOQ", { selector: "summary" }));
    expect(screen.getByText(/supersedes current vendor links and bids/u)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Start BOQ revision" }));
    await user.click(await screen.findByRole("checkbox", { name: /Decor Masters/u }));
    await user.click(screen.getByRole("button", { name: "Send bid invitations" }));
    await waitFor(() => expect(updates).toHaveLength(1));
    expect(updates[0]).toMatchObject({ expectedVersion: 3, expectedPreparationDigest: basketDigest,
      lines: [{ sourceLineItemKey: "room-one:paint-one" }] });
    await waitFor(() => expect(dispatches).toHaveLength(1));
    expect(dispatches[0]).toMatchObject({ vendorIds: ["vendor-two"] });
  });

  it("shows the issued stage only for an issued enquiry", async () => {
    const issued: BasketEnquiry = { id: "enquiry-issued", projectId: "project-one", mainBasketId: basket.id,
      version: 5, status: "issued", estimateSource: source, preparationDigest: basketDigest, vendorScopeCurrent: true,
      boqRevisionId: "boq-issued", boqRevision: 1, boqDigest: digest, bidCount: 1,
      awardId: "award-issued", lines: [], invitations: [] };
    install(issued);
    server.use(http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting/awards/award-issued/monitor", () => HttpResponse.json({ data: {
      award: { id: "award-issued", status: "issued", vendorId: "vendor-one" },
      order: { id: "order-issued", orderNumber: "WO-ISSUED", status: "approved", revision: 1,
        terms: "Complete painting scope.", vendor: { name: "Sharma Interiors" }, lines: [],
        totals: { netPaise: 40_000, gstPaise: 0, totalPaise: 40_000 } },
      boqLines: [], site: { status: "awaiting_vendor", progressPercent: null, tasks: [] },
      finance: { assessmentStatus: "pending", invoiceTotalPaise: null, tdsPaise: null, netPayablePaise: null,
        recordedCostPaise: null, paidPaise: null, gstRegistration: { registered: null, gstin: null }, paymentSchedule: [] },
      vendorAlerts: []
    } })));
    const user = userEvent.setup(); await renderWorkspace();
    await user.click((await screen.findAllByRole("button", { name: /Open Painting in /i }))[0]!);
    const awardedStage = await screen.findByRole("button", { name: "Awarded" });
    expect(awardedStage).toHaveAttribute("aria-current", "step");
    expect(await screen.findByRole("heading", { name: "Sharma Interiors · WO-ISSUED" })).toBeVisible();
  });

  it("opens an earlier issued package for read-only monitoring and PDF access", async () => {
    install();
    const current: BasketEnquiry = { id: "enquiry-current", projectId: "project-one", mainBasketId: basket.id, vendorScopeCurrent: true,
      version: 1, status: "draft", estimateSource: source, preparationDigest: basketDigest,
      boqRevisionId: null, boqRevision: null, boqDigest: null, lines: [], invitations: [], bidCount: 0, awardId: null };
    const earlier: BasketEnquiry = { ...current, id: "older-issued", version: 5, status: "issued",
      boqRevisionId: "boq-old", boqRevision: 1, boqDigest: digest, awardId: "award-old" };
    server.use(
      http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting/enquiries", () => HttpResponse.json({ data: [current, earlier] })),
      http.get("/api/v1/procurement/projects/project-one/baskets/basket-painting/awards/award-old/monitor", () => HttpResponse.json({ data: {
        award: { id: "award-old", status: "issued", vendorId: "vendor-one" },
        order: { id: "order-old", orderNumber: "WO-OLD", status: "approved", revision: 1, terms: "Complete prior painting scope.",
          vendor: { name: "Sharma Interiors" }, lines: [], totals: { netPaise: 40000, gstPaise: 0, totalPaise: 40000 } },
        boqLines: [], site: { status: "awaiting_vendor", progressPercent: null, tasks: [] },
        finance: { assessmentStatus: "pending", invoiceTotalPaise: null, tdsPaise: null, netPayablePaise: null,
          recordedCostPaise: null, paidPaise: null, gstRegistration: { registered: null, gstin: null }, paymentSchedule: [] },
        vendorAlerts: [] } }))
    );
    const user = userEvent.setup(); await renderWorkspace();
    await user.click((await screen.findAllByRole("button", { name: /Open Painting in /i }))[0]!);
    await user.click(await screen.findByText("Earlier enquiries (1)"));
    await user.click(screen.getByText(/Enquiry older-is/u));
    expect(await screen.findByRole("heading", { name: "Sharma Interiors · WO-OLD" })).toBeVisible();
    expect(screen.queryByText("Prior BOQ revisions")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download work order PDF" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Prepare WhatsApp work order" })).not.toBeInTheDocument();
  });
  it.each(["new", "untouched"] as const)("automatically saves a radio, pauses stale prices and refreshes the %s BOQ without losing vendors", async (kind) => {
    access.manageBaseRate = true;
    const flow = installAutomaticMode(kind === "untouched" ? draftEnquiry : null);
    flow.holdSave();
    const user = userEvent.setup(); await renderWorkspace();
    await user.click(await screen.findByRole("button", { name: /Open Painting in /i }));
    const vendor = await screen.findByRole("checkbox", { name: /Sharma Interiors/u });
    await user.click(vendor);
    const inHouse = screen.getByRole("radio", { name: "In-house" });
    await waitFor(() => expect(inHouse).toBeEnabled());
    expect(screen.getByRole("cell", { name: "₹70.00" })).toBeVisible();
    await user.click(inHouse);
    await waitFor(() => expect(flow.saves).toHaveLength(1));
    expect(inHouse).toBeDisabled();
    expect(screen.getByRole("radio", { name: "Sub-vendor" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Send bid invitations" })).toBeDisabled();
    expect(screen.getAllByRole("cell", { name: "Updating…" })).toHaveLength(2);
    expect(screen.queryByRole("cell", { name: "₹70.00" })).not.toBeInTheDocument();
    flow.releaseSave();
    await waitFor(() => expect(screen.getByRole("button", { name: "Send bid invitations" })).toBeEnabled());
    expect(inHouse).toBeChecked();
    expect(screen.getByRole("cell", { name: "₹110.00" })).toBeVisible();
    expect(screen.getByRole("cell", { name: "₹220.00" })).toBeVisible();
    expect(screen.getByText("₹300.00", { selector: ".procurement-basket__scope-total strong" })).toBeVisible();
    expect(vendor).toBeChecked();
    expect(screen.queryByRole("button", { name: "Load current BOQ" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Preview calculation" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save mode" })).not.toBeInTheDocument();
    expect(flow.creations).toHaveLength(0); expect(flow.updates).toHaveLength(0); expect(flow.dispatches).toHaveLength(0);
  });

  it.each(["edited", "concurrent"] as const)("retains BOQ conflict protection for %s enquiries after an automatic mode change", async (kind) => {
    access.manageBaseRate = true;
    const initial = kind === "edited" ? { ...draftEnquiry, lines: [{ ...draftEnquiry.lines[0]!, deliveryLocation: "Special site entrance" }] } : draftEnquiry;
    const flow = installAutomaticMode(initial); flow.holdSave();
    const user = userEvent.setup(); await renderWorkspace();
    await user.click(await screen.findByRole("button", { name: /Open Painting in /i }));
    const inHouse = await screen.findByRole("radio", { name: "In-house" });
    await waitFor(() => expect(inHouse).toBeEnabled());
    await user.click(inHouse);
    await waitFor(() => expect(flow.saves).toHaveLength(1));
    if (kind === "concurrent") flow.changeEnquiry();
    flow.releaseSave();
    await waitFor(() => expect(inHouse).toBeEnabled());
    expect(await screen.findByRole("button", { name: "Load current BOQ" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Send bid invitations" })).toBeDisabled();
    expect(flow.updates).toHaveLength(0); expect(flow.dispatches).toHaveLength(0);
  });

  it("keeps invitations blocked after a saved mode until a failed price refresh is retried", async () => {
    access.manageBaseRate = true;
    const flow = installAutomaticMode(); flow.failRefresh(true);
    const user = userEvent.setup(); await renderWorkspace();
    await user.click(await screen.findByRole("button", { name: /Open Painting in /i }));
    await user.click(await screen.findByRole("checkbox", { name: /Sharma Interiors/u }));
    const inHouse = screen.getByRole("radio", { name: "In-house" });
    await waitFor(() => expect(inHouse).toBeEnabled());
    await user.click(inHouse);
    const retry = await screen.findByRole("button", { name: "Refresh current pricing" });
    expect(screen.getByRole("button", { name: "Send bid invitations" })).toBeDisabled();
    expect(screen.getAllByRole("cell", { name: "Updating…" })).toHaveLength(2);
    flow.failRefresh(false);
    await user.click(retry);
    await waitFor(() => expect(screen.getByRole("button", { name: "Send bid invitations" })).toBeEnabled());
    expect(flow.saves).toHaveLength(1);
    expect(screen.getByRole("cell", { name: "₹110.00" })).toBeVisible();
  });

  it("restores the saved choice and price after a rejected automatic mode save", async () => {
    access.manageBaseRate = true;
    const flow = installAutomaticMode(); flow.failSave();
    const user = userEvent.setup(); await renderWorkspace();
    await user.click(await screen.findByRole("button", { name: /Open Painting in /i }));
    const inHouse = await screen.findByRole("radio", { name: "In-house" });
    await waitFor(() => expect(inHouse).toBeEnabled());
    await user.click(inHouse);
    expect(await screen.findByRole("alert")).toHaveTextContent("Mode changed by another user");
    expect(screen.getByRole("radio", { name: "Sub-vendor" })).toBeChecked();
    expect(screen.getByRole("cell", { name: "₹70.00" })).toBeVisible();
    expect(flow.dispatches).toHaveLength(0);
  });

  it("blocks new invitations when ordinary mode pricing is ready but Default bidding costs are unavailable", async () => {
    access.manageBaseRate = true;
    const flow = installAutomaticMode(); flow.missingDefault();
    const user = userEvent.setup(); await renderWorkspace();
    await user.click(await screen.findByRole("button", { name: /Open Painting in /i }));
    await user.click(await screen.findByRole("checkbox", { name: /Sharma Interiors/u }));
    const send = screen.getByRole("button", { name: "Send bid invitations" });
    expect(send).toBeDisabled();
    expect(send).toHaveAccessibleDescription("Primer coat: Default Material base cost is missing.");
    expect(screen.getAllByRole("cell", { name: "Unavailable" })).toHaveLength(2);
    expect(flow.dispatches).toHaveLength(0);
  });

});
