import { matrixFixture } from "./knowledgeMarginMatrix.test-fixture";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import axe from "axe-core";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../../api/client";
import type { KnowledgeSubBasketMarginSummary } from "../../../../shared/knowledge/knowledgeSubBasketMarginTypes";
import * as authorization from "../../auth/authorization";
import { KnowledgeBaseIndexPage } from "./KnowledgeBaseIndexPage";
import { KnowledgeItemWorkspacePage } from "./KnowledgeItemWorkspacePage";
import { KnowledgeReusableValuesPage } from "./KnowledgeReusableValuesPage";
import * as knowledgeApi from "./knowledgeApi";
import { commitKnowledgeMainLineMutation } from "./knowledgeMutationSync";
import { knowledgeQueryKeys } from "./knowledgeQueryKeys";
import type {
  KnowledgeBasket,
  KnowledgeCompleteness,
  KnowledgeItemDetail,
  KnowledgeJsonObject,
  KnowledgeMaster,
  KnowledgeRevision,
  KnowledgeSectionEnvelope,
  KnowledgeSectionMutationEnvelope,
  KnowledgeSectionKey,
  KnowledgeSurface
} from "./knowledgeTypes";

vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => ({
    status: "authenticated",
    user: { id: "super-admin-1", name: "Super Admin", email: "admin@lisno.example", role: "super_admin" },
    authorization: {},
    sessionExpired: false
  })
}));
vi.mock("../../auth/authorization", () => ({ hasFrontendPermission: vi.fn(() => true) }));
vi.mock("./knowledgeApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./knowledgeApi")>();
  return {
    ...actual,
    listKnowledgeItems: vi.fn(),
    listKnowledgeBaskets: vi.fn(),
    listKnowledgeSubBaskets: vi.fn(),
    getKnowledgeMarginMatrix: vi.fn(async (basketId: string, subBasketId: string) => matrixFixture(basketId, subBasketId)),
    getKnowledgeSubBasketMargins: vi.fn(),
    applyKnowledgeSubBasketMargins: vi.fn(),
    createKnowledgeMainLine: vi.fn(),
    createKnowledgeRevision: vi.fn(),
    listKnowledgeMasters: vi.fn(),
    createKnowledgeMaster: vi.fn(),
    createKnowledgeSurface: vi.fn(),
    updateKnowledgeSurface: vi.fn(),
    getKnowledgeItem: vi.fn(),
    updateKnowledgeMainLine: vi.fn(),
    permanentlyDeleteKnowledgeMainLine: vi.fn(),
    getKnowledgeSubBasketDeletionImpact: vi.fn(),
    permanentlyDeleteKnowledgeSubBasket: vi.fn(),
    getKnowledgeHistory: vi.fn(),
    getKnowledgeSection: vi.fn(),
    getKnowledgeBasketQuality: vi.fn(),
    listKnowledgeQualityControlOptions: vi.fn(),
    createKnowledgeQualityControlOption: vi.fn(),
    updateKnowledgeBasketQuality: vi.fn(),
    updateKnowledgeSection: vi.fn(),
    initializeKnowledgeTierDescriptions: vi.fn(),
    previewKnowledge: vi.fn()
  };
});

const page = { limit: 100, offset: 0, total: 0, hasMore: false } as const;
const completeness: KnowledgeCompleteness = { percentage: 50, sections: [], blockers: [], warnings: [] };
const revision: KnowledgeRevision = {
  id: "revision-1",
  mainLineId: "line-1",
  revisionNumber: 1,
  status: "draft",
  sourceRevisionId: null,
  contentDigest: null,
  completeness,
  activatedAt: null,
  activatedById: null,
  supersededAt: null,
  supersededById: null,
  version: 1,
  createdById: "super-admin-1",
  updatedById: "super-admin-1",
  createdAt: "2026-08-28T08:00:00.000Z",
  updatedAt: "2026-08-28T08:00:00.000Z"
};
const item: KnowledgeItemDetail = {
  id: "line-1",
  completionRequired: false,
  mainLineId: "line-1",
  mainLineName: "Wall panelling",
  basketId: "basket-1",
  basketName: "Carpentry",
  description: "Wall panelling knowledge",
  status: "draft",
  activeRevisionId: null,
  draftRevisionId: "revision-1",
  revisionNumber: 1,
  uomId: null,
  priorityId: null,
  modeIds: [],
  surfaceIds: [],
  vendorIds: [],
  completeness,
  allowedActions: ["update_section", "review_and_activate", "duplicate", "archive"],
  activeRevision: null,
  draftRevision: revision,
  blockers: [],
  warnings: [],
  version: 4,
  createdById: "super-admin-1",
  updatedById: "super-admin-1",
  createdAt: "2026-08-28T08:00:00.000Z",
  updatedAt: "2026-08-28T08:00:00.000Z"
};

const squareFoot: KnowledgeMaster = {
  id: "uom-square-foot",
  masterType: "uoms",
  code: "SQFT",
  name: "Square foot",
  description: null,
  displayOrder: 0,
  status: "active",
  decimalScale: 2,
  version: 1,
  createdById: "super-admin-1",
  updatedById: "super-admin-1",
  createdAt: item.createdAt,
  updatedAt: item.updatedAt
};

const squareMetre: KnowledgeMaster = {
  ...squareFoot,
  id: "uom-square-metre",
  code: "SQM",
  name: "Square metre"
};

const wallSurface: KnowledgeMaster = {
  ...squareFoot,
  id: "surface-wall",
  masterType: "surfaces",
  code: "WALL",
  name: "Wall",
  decimalScale: undefined
};

const canonicalPriorities: readonly KnowledgeMaster[] = [
  { id: "priority-low", name: "Low", code: "LOW", semanticTier: "low" },
  { id: "priority-high", name: "High", code: "HIGH", semanticTier: "high" },
  { id: "priority-medium", name: "Medium", code: "MEDIUM", semanticTier: "medium" },
  {
    id: "priority-non-negotiable",
    name: "Non Negotiable",
    code: "NON_NEGOTIABLE",
    semanticTier: "non_negotiable"
  }
].map((priority, displayOrder) => ({
  ...squareFoot,
  ...priority,
  masterType: "priorities" as const,
  semanticTier: priority.semanticTier as KnowledgeMaster["semanticTier"],
  description: null,
  displayOrder,
  decimalScale: undefined
}));

const serverPricingSpecification = {
  id: "spec-mode-1",
  name: "Server specification"
} as const;

function configuredPricingPayload(
  specificationName: string = serverPricingSpecification.name,
  technicalDescription: string = "Server pricing",
  additionalPayload: KnowledgeJsonObject = {}
): KnowledgeJsonObject {
  return {
    technicalDescription,
    specifications: [{ ...serverPricingSpecification, name: specificationName }],
    ...additionalPayload
  };
}

function section(sectionKey: KnowledgeSectionKey, payload: KnowledgeJsonObject = {}, version = 2): KnowledgeSectionEnvelope<KnowledgeJsonObject> {
  return {
    id: `section-${sectionKey}`,
    mainLineId: "line-1",
    revisionId: "revision-1",
    sectionKey,
    applicability: "configured",
    payload,
    version,
    createdById: "super-admin-1",
    updatedById: "super-admin-1",
    createdAt: "2026-08-28T08:00:00.000Z",
    updatedAt: "2026-08-28T08:00:00.000Z"
  };
}

function mutationSection(
  sectionKey: KnowledgeSectionKey,
  payload: KnowledgeJsonObject = {},
  version = 3,
  aggregateVersion = 5
): KnowledgeSectionMutationEnvelope<KnowledgeJsonObject> {
  return {
    ...section(sectionKey, payload, version),
    aggregateVersion
  };
}

async function openSavedDetails(user: ReturnType<typeof userEvent.setup>) {
  if (screen.queryByRole("alertdialog")) return;
  const disclosure = await screen.findByText("Saved details & revision history", { selector: "summary" });
  if (!(disclosure.parentElement as HTMLDetailsElement).open) await user.click(disclosure);
}

async function doneFocusedEditing(user: ReturnType<typeof userEvent.setup>) {
  const done = screen.queryByRole("button", { name: "Done" });
  if (done) await user.click(done);
}

async function openRecommendationEditor(user: ReturnType<typeof userEvent.setup>, index = 1) {
  if (screen.queryByRole("dialog", { name: new RegExp(`^(Edit|View) scope rule ${index}$`) })) return;
  const other = await screen.findByText("Other scope rules", { selector: "summary" });
  if (!(other.parentElement as HTMLDetailsElement).open) await user.click(other);
  await user.click(await screen.findByRole("button", { name: new RegExp(`^(Edit|View) rule ${index}:`) }));
}

async function openQualityEditor(user: ReturnType<typeof userEvent.setup>, index = 1) {
  if (screen.queryByRole("dialog", { name: /^(Edit|View) quality parameter$/ })) return;
  await user.click(await screen.findByRole("button", { name: new RegExp(`^(Edit|View) parameter ${index}:`) }));
}

async function completeQualityControls(user: ReturnType<typeof userEvent.setup>) {
  await user.selectOptions(screen.getByRole("combobox", { name: "Severity" }), "major");
  await user.selectOptions(screen.getByRole("combobox", { name: "Frequency" }), "per_unit");
  await user.selectOptions(screen.getByRole("combobox", { name: "Performed by" }), "site");
}

function renderRoute(element: React.ReactElement, path: string, route: string) {
  const queryClient = new QueryClient({
    defaultOptions: {
      // Match the production cache freshness window so conflict tests prove
      // that recovery performs an explicit network refresh.
      queries: { retry: false, staleTime: 30_000 },
      mutations: { retry: false }
    }
  });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes><Route path={route} element={<main>{element}</main>} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
  return { ...view, queryClient };
}

async function expectNoAutomatedAccessibilityViolations() {
  const results = await axe.run(document.body, {
    rules: {
      // axe's color-contrast rule requires canvas layout APIs that jsdom does
      // not implement. All semantic, name, relationship, and landmark rules run.
      "color-contrast": { enabled: false }
    }
  });
  expect(results.violations).toEqual([]);
}

function setViewportWidth(width: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
  window.dispatchEvent(new Event("resize"));
}

function expectHeadingsInOrder(container: HTMLElement, names: readonly string[]) {
  const headings = within(container).getAllByRole("heading").map((heading) => heading.textContent);
  const indices = names.map((name) => headings.indexOf(name));
  expect(indices.every((index) => index >= 0)).toBe(true);
  expect(indices).toEqual([...indices].sort((left, right) => left - right));
}

function expectModeRegionsInOrder(container: HTMLElement) {
  const mode = within(container).getByRole("region", { name: "Mode configuration" });
  const specifications = within(container).getByRole("region", { name: "Specifications" });
  expect(mode.compareDocumentPosition(specifications) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  for (const name of ["Budgeting", "Vendors", "Surfaces", "Quantity & margin"]) {
    expect(within(container).queryByRole("region", { name })).not.toBeInTheDocument();
  }
  expect(within(container).queryByRole("button", { name: "Run server preview" })).not.toBeInTheDocument();
}

async function findPricingSpecificationName() {
  const specifications = await screen.findByRole("region", { name: "Specifications" });
  return within(specifications).getByRole("textbox", { name: "Item name" });
}

async function editPmcMargin(user: ReturnType<typeof userEvent.setup>) {
  const minimum = await screen.findByRole("spinbutton", { name: "Min. PMC Margin (%)" });
  const maximum = screen.getByRole("spinbutton", { name: "Max. PMC Margin (%)" });
  await user.clear(minimum);
  await user.type(minimum, "15");
  await user.clear(maximum);
  await user.type(maximum, "15");
}

function mockConfiguredModeSections(
  quantityMarginPayload: KnowledgeJsonObject = { startMarginBps: 100, gapBehavior: "no_adjustment" }
) {
  vi.mocked(knowledgeApi.listKnowledgeMasters).mockImplementation(async (type) => ({
    items: type === "uoms" ? [squareFoot, squareMetre] : type === "surfaces" ? [wallSurface] : [],
    pagination: { ...page, total: type === "uoms" ? 2 : type === "surfaces" ? 1 : 0 }
  }));
  vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_lineId, _revisionId, sectionKey) => {
    if (sectionKey === "overview") return section(sectionKey, { description: "Server overview", uomId: squareFoot.id });
    if (sectionKey === "pricing") return section(sectionKey, configuredPricingPayload());
    if (sectionKey === "quantity-margin") return section(sectionKey, quantityMarginPayload);
    return section(sectionKey);
  });
}

async function selectWorkspaceMode(user: ReturnType<typeof userEvent.setup>, name: string) {
  const parent = await screen.findByRole("tab", { name: "Mode" });
  if (parent.getAttribute("aria-selected") !== "true") {
    await user.click(parent);
    if (screen.queryByRole("alertdialog", { name: "Save changes before leaving?" })) return;
  }
  await user.click(await within(screen.getByRole("radiogroup", { name: "Mode selection" })).findByRole("radio", { name }));
}

function mockTierModeWorkspace(tiers = ["signature", "premium", "functional"]) {
  let aggregateVersion = item.version;
  let overview: KnowledgeJsonObject = { uomId: squareFoot.id, applicableTiers: tiers };
  const versions: Record<string, number> = { overview: 2, advanced: 2, pricing: 2 };
  const stored = new Map<string, KnowledgeJsonObject>([
    ["signature:advanced", { pmcMinimumMarginBps: 1000, pmcMarginBps: 1800 }],
    ["signature:pricing", { brands: [{ id: "signature-brand", name: "Signature brand" }] }]
  ]);
  vi.mocked(knowledgeApi.listKnowledgeMasters).mockImplementation(async type => ({ items: type === "uoms" ? [squareFoot] : [], pagination: page }));
  vi.mocked(knowledgeApi.getKnowledgeItem).mockImplementation(async () => ({ ...item, version: aggregateVersion }));
  vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_id, _revision, key, options) => {
    const tier = options?.modeTier ?? "signature";
    const tierSection = key === "advanced" || key === "pricing";
    return { ...section(key, key === "overview" ? overview : tierSection ? stored.get(`${tier}:${key}`) ?? {} : {}, versions[key] ?? 2),
      ...(tierSection && tier !== "signature" ? { modeTier: tier } : {}) };
  });
  vi.mocked(knowledgeApi.updateKnowledgeSection).mockImplementation(async (_id, _revision, key, input) => {
    if (input.expectedVersion !== versions[key] || input.expectedAggregateVersion !== aggregateVersion) throw new ApiError(409, "VERSION_CONFLICT", "Changed elsewhere.");
    const tier = input.modeTier ?? "signature";
    if (key === "overview") overview = input.payload; else stored.set(`${tier}:${key}`, input.payload);
    versions[key] = (versions[key] ?? 2) + 1;
    aggregateVersion++;
    return { ...mutationSection(key, input.payload, versions[key], aggregateVersion), ...(tier !== "signature" ? { modeTier: tier } : {}) };
  });
  return { stored, overview: () => overview, changeOverview(tiers: string[]) { overview = { ...overview, applicableTiers: tiers }; }, changeAdvanced(tier: string, payload: KnowledgeJsonObject) {
    stored.set(`${tier}:advanced`, payload); versions.advanced++; aggregateVersion++;
  } };
}

describe("Configuration Mode tiers", () => {
  it("keeps the default Mode open when Overview disables every optional tier", async () => {
    const user = userEvent.setup(); const storage = mockTierModeWorkspace();
    const { queryClient } = renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");
    await user.click(await screen.findByRole("tab", { name: "Mode" }));
    await screen.findByRole("checkbox", { name: "PMC" });
    storage.changeOverview([]);
    await queryClient.cancelQueries({ queryKey: knowledgeQueryKeys.section("line-1", "revision-1", "overview") });
    await act(async () => { queryClient.setQueryData(knowledgeQueryKeys.section("line-1", "revision-1", "overview"), section("overview", { uomId: squareFoot.id, applicableTiers: [] }, 3)); });
    await waitFor(() => expect(screen.queryByRole("radio", { name: "Premium Mode" })).not.toBeInTheDocument());
    expect(screen.getByRole("tab", { name: "Mode" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel", { name: "Mode" })).toBeVisible();
    expect(knowledgeApi.updateKnowledgeSection).not.toHaveBeenCalled();
  });

  it("saves Premium independently and restores it after hiding and re-enabling the tier", async () => {
    const user = userEvent.setup(); const storage = mockTierModeWorkspace();
    const view = renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");
    await selectWorkspaceMode(user, "Signature Mode");
    expect(await screen.findByRole("spinbutton", { name: "Max. PMC Margin (%)" })).toHaveValue(18);
    await selectWorkspaceMode(user, "Premium Mode");
    const pmc = await screen.findByRole("checkbox", { name: "PMC" });
    if (!(pmc as HTMLInputElement).checked) await user.click(pmc);
    expect(screen.getByRole("spinbutton", { name: "Max. PMC Margin (%)" })).toHaveValue(null);
    const pmcRegion = screen.getByRole("region", { name: "PMC calculations" });
    expect(within(pmcRegion).getByRole("textbox", { name: "Base Rate (₹)" })).toHaveValue("");
    expect(within(pmcRegion).getByRole("textbox", { name: "Low Quantity Limit" })).toHaveValue("");
    for (const [name, value] of [["Base Rate (₹)", "125"], ["Low Quantity Limit", "15"], ["Impact (%)", "10"]]) {
      fireEvent.change(within(pmcRegion).getByRole("textbox", { name }), { target: { value } });
    }
    fireEvent.change(screen.getByRole("spinbutton", { name: "Min. PMC Margin (%)" }), { target: { value: "10" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Max. PMC Margin (%)" }), { target: { value: "16" } });
    await user.click(screen.getByRole("button", { name: "Save Premium Mode" }));
    await waitFor(() => expect(storage.stored.get("premium:advanced")).toMatchObject({ pmcMinimumMarginBps: 1000, pmcMarginBps: 1600 }));
    expect(storage.stored.get("premium:advanced")).toMatchObject({ modeCalculations: { pmc: { baseRatePaise: 12500, lowQuantityLimit: "15", impactBps: 1000, minimumMarkupBps: 0, startingMarkupBps: 0 } } });
    expect(storage.stored.get("signature:advanced")).toEqual({ pmcMinimumMarginBps: 1000, pmcMarginBps: 1800 });
    expect(storage.stored.get("signature:pricing")).toEqual({ brands: [{ id: "signature-brand", name: "Signature brand" }] });
    expect(storage.stored.get("functional:advanced")).toBeUndefined();
    await user.click(screen.getByRole("tab", { name: "Overview" }));
    await user.click(screen.getByRole("checkbox", { name: "Premium" }));
    await user.click(screen.getByRole("button", { name: "Save Overview" }));
    await waitFor(() => expect(screen.queryByRole("radio", { name: "Premium Mode" })).not.toBeInTheDocument());
    expect(storage.stored.get("premium:advanced")).toMatchObject({ pmcMarginBps: 1600 });
    view.unmount();
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");
    await screen.findByRole("checkbox", { name: "Premium" });
    expect(screen.queryByRole("radio", { name: "Premium Mode" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: "Premium" }));
    await user.click(screen.getByRole("button", { name: "Save Overview" }));
    await selectWorkspaceMode(user, "Premium Mode");
    expect(await screen.findByRole("spinbutton", { name: "Max. PMC Margin (%)" })).toHaveValue(16);
    expect(storage.overview().applicableTiers).toEqual(["signature", "premium", "functional"]);
  });

  it("keeps the selected tier mounted until its save finishes", async () => {
    const user = userEvent.setup(); const storage = mockTierModeWorkspace();
    const save = vi.mocked(knowledgeApi.updateKnowledgeSection).getMockImplementation()!;
    let finishSave!: () => void;
    const gate = new Promise<void>(resolve => { finishSave = resolve; });
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockImplementation(async (...args) => { await gate; return save(...args); });
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");
    await selectWorkspaceMode(user, "Premium Mode");
    const pmc = await screen.findByRole("checkbox", { name: "PMC" });
    if (!(pmc as HTMLInputElement).checked) await user.click(pmc);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Min. PMC Margin (%)" }), { target: { value: "10" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Max. PMC Margin (%)" }), { target: { value: "16" } });
    await user.click(screen.getByRole("button", { name: "Save Premium Mode" }));
    await screen.findByRole("button", { name: "Saving Premium Mode…" });
    await selectWorkspaceMode(user, "Functional Mode");
    expect(screen.getByRole("radio", { name: "Premium Mode" })).toBeChecked();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    await act(async () => { finishSave(); });
    await waitFor(() => expect(storage.stored.get("premium:advanced")).toMatchObject({ pmcMarginBps: 1600 }));
    await selectWorkspaceMode(user, "Functional Mode");
    expect(await screen.findByRole("region", { name: "Functional Mode" })).toBeVisible();
    expect(storage.stored.get("functional:advanced")).toBeUndefined();
  });

  it("keeps a dirty tier open when a remote Overview update hides it", async () => {
    const user = userEvent.setup(); mockTierModeWorkspace();
    const { queryClient } = renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");
    await selectWorkspaceMode(user, "Premium Mode");
    const pmc = await screen.findByRole("checkbox", { name: "PMC" });
    if (!(pmc as HTMLInputElement).checked) await user.click(pmc);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Max. PMC Margin (%)" }), { target: { value: "16" } });
    await act(async () => { queryClient.setQueryData(knowledgeQueryKeys.section("line-1", "revision-1", "overview"), section("overview", { uomId: squareFoot.id, applicableTiers: [] }, 3)); });
    expect(screen.getByRole("radio", { name: "Premium Mode" })).toBeChecked();
    expect(screen.getByRole("spinbutton", { name: "Max. PMC Margin (%)" })).toHaveValue(16);
    await user.click(screen.getByRole("tab", { name: "Overview" }));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Discard changes" }));
    await waitFor(() => expect(screen.queryByRole("radio", { name: "Premium Mode" })).not.toBeInTheDocument());
    expect(screen.getByRole("tab", { name: "Mode" })).toBeVisible();
    expect(knowledgeApi.updateKnowledgeSection).not.toHaveBeenCalled();
  });

  it("recovers a shared-version conflict using only the selected tier", async () => {
    const user = userEvent.setup(); const storage = mockTierModeWorkspace();
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");
    await selectWorkspaceMode(user, "Premium Mode");
    const pmc = await screen.findByRole("checkbox", { name: "PMC" });
    if (!(pmc as HTMLInputElement).checked) await user.click(pmc);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Min. PMC Margin (%)" }), { target: { value: "10" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Max. PMC Margin (%)" }), { target: { value: "16" } });
    storage.changeAdvanced("signature", { pmcMinimumMarginBps: 1200, pmcMarginBps: 1900, modeDescription: "Another editor's Signature change" });
    await user.click(screen.getByRole("button", { name: "Save Premium Mode" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Keep editing" }));
    expect(screen.getByRole("spinbutton", { name: "Max. PMC Margin (%)" })).toHaveValue(16);
    await user.click(screen.getByRole("button", { name: "Save Premium Mode" }));
    await waitFor(() => expect(storage.stored.get("premium:advanced")).toMatchObject({ pmcMinimumMarginBps: 1000, pmcMarginBps: 1600 }));
    expect(storage.stored.get("signature:advanced")).toMatchObject({ pmcMarginBps: 1900, modeDescription: "Another editor's Signature change" });
    expect(storage.stored.get("premium:advanced")).not.toHaveProperty("modeDescription", "Another editor's Signature change");
    expect(vi.mocked(knowledgeApi.updateKnowledgeSection).mock.calls.every(call => call[3].modeTier === "premium")).toBe(true);
  });

  it("guards pending Premium edits before switching to another tier", async () => {
    const user = userEvent.setup(); const storage = mockTierModeWorkspace();
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");
    await selectWorkspaceMode(user, "Premium Mode");
    const pmc = await screen.findByRole("checkbox", { name: "PMC" });
    if (!(pmc as HTMLInputElement).checked) await user.click(pmc);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Max. PMC Margin (%)" }), { target: { value: "16" } });
    await selectWorkspaceMode(user, "Functional Mode");
    const guard = screen.getByRole("alertdialog", { name: "Save changes before leaving?" });
    expect(screen.getByRole("radio", { name: "Premium Mode" })).toBeChecked();
    await user.click(within(guard).getByRole("button", { name: "Stay here" }));
    expect(screen.getByRole("spinbutton", { name: "Max. PMC Margin (%)" })).toHaveValue(16);
    await selectWorkspaceMode(user, "Functional Mode");
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Discard changes" }));
    expect(await screen.findByRole("region", { name: "Functional Mode" })).toBeVisible();
    expect(storage.stored.get("premium:advanced")).toBeUndefined();
    expect(storage.stored.get("functional:advanced")).toBeUndefined();
    expect(knowledgeApi.updateKnowledgeSection).not.toHaveBeenCalled();
  });
});

beforeEach(() => {
  vi.mocked(knowledgeApi.initializeKnowledgeTierDescriptions).mockImplementation(async (mainLineId, revisionId, input) => ({
    mainLineId, revisionId, version: input.expectedVersion, aggregateVersion: input.expectedAggregateVersion,
    sourceTier: null, copiedTiers: []
  }));
  vi.mocked(knowledgeApi.getKnowledgeBasketQuality).mockResolvedValue({ basketId: "basket-1", basketName: "Carpentry", basketStatus: "active", version: 1, revisionId: null, revisionNumber: 0, contentDigest: null, parameters: [], updatedAt: null });

  vi.clearAllMocks();
  vi.mocked(knowledgeApi.getKnowledgeSubBasketMargins).mockImplementation(async (basketId, subBasketId, options) => {
    const empty = { ranges: [], mismatchCount: null, mismatches: [], canApply: false, unavailableReason: "No margins configured." };
    const defaults = options?.inHouseScope ? matrixFixture(basketId, subBasketId).defaults.filter(row => row.tier === options.modeTier)
      .map(row => ({ ...row, ranges: [], provenance: "unset" as const })) : undefined;
    return { basketId, subBasketId, source: null, totalMainLines: 0, versionToken: "empty", defaults, modes: { pmc: empty, sub_vendor: empty, in_house: empty } };
  });
  vi.mocked(authorization.hasFrontendPermission).mockReturnValue(true);
  vi.mocked(knowledgeApi.listKnowledgeMasters).mockResolvedValue({ items: [], pagination: page });
  vi.mocked(knowledgeApi.listKnowledgeBaskets).mockResolvedValue({ items: [], pagination: page });
  vi.mocked(knowledgeApi.listKnowledgeSubBaskets).mockResolvedValue({ items: [], pagination: page });
  vi.mocked(knowledgeApi.listKnowledgeQualityControlOptions).mockResolvedValue({ items: [] });
  vi.mocked(knowledgeApi.listKnowledgeItems).mockResolvedValue({ items: [], pagination: { ...page, limit: 20 } });
  vi.mocked(knowledgeApi.getKnowledgeItem).mockResolvedValue(item);
  vi.mocked(knowledgeApi.getKnowledgeHistory).mockResolvedValue({ items: [revision], pagination: page });
  vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_lineId, _revisionId, sectionKey) => section(sectionKey));
});

describe("In-house component basket catalog integration", () => {
  const basket: KnowledgeBasket = { ...squareFoot, id: item.basketId, name: item.basketName };
  const otherBasket: KnowledgeBasket = { ...basket, id: "unrelated-basket", name: "Metalwork", status: "inactive" };
  const child = { ...squareFoot, id: "metal-frames", basketId: otherBasket.id, name: "Metal frames" };
  const basketKey = [...knowledgeQueryKeys.basketLists(), "relationship-catalog"];

  function setupCatalogWorkspace() {
    vi.mocked(knowledgeApi.listKnowledgeMasters).mockImplementation(async type => ({ items: type === "uoms" ? [squareFoot] : [], pagination: page }));
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_id, _revision, key, options) => ({
      ...section(key, key === "overview" ? { uomId: squareFoot.id, applicableTiers: ["signature", "premium"] }
        : key === "advanced" ? { inHouseComponents: [], modeConfigurations: [{ id: "in-house", modeKind: "execution", executionSource: "in_house", fields: [] }] }
          : key === "pricing" ? configuredPricingPayload() : {}),
      ...((key === "advanced" || key === "pricing") && options?.modeTier ? { modeTier: options.modeTier } : {})
    }));
    return renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");
  }

  async function openPicker(user: ReturnType<typeof userEvent.setup>, tier = "Signature") {
    await selectWorkspaceMode(user, `${tier} Mode`);
    await user.click(await screen.findByRole("button", { name: "Add component" }));
    return screen.getByRole("dialog", { name: "Add In-house component" });
  }

  it.each(["Signature", "Premium"])("loads all basket and child pages in %s despite an unrelated Main Line catalog failure", async tier => {
    const user = userEvent.setup();
    const baskets = [basket, ...Array.from({ length: 99 }, (_, index) => ({ ...basket, id: `basket-${index + 2}`, name: `Basket ${index + 2}` })), otherBasket];
    vi.mocked(knowledgeApi.listKnowledgeBaskets).mockImplementation(async ({ offset = 0 } = {}) => ({
      items: baskets.slice(offset, offset + 100), pagination: { ...page, offset, total: 101, hasMore: offset === 0 }
    }));
    const children = [...Array.from({ length: 100 }, (_, index) => ({ ...child, id: `metal-${index}`, name: `Metal work ${index}` })), child];
    vi.mocked(knowledgeApi.listKnowledgeSubBaskets).mockImplementation(async (id, { offset = 0 } = {}) => ({
      items: id === otherBasket.id ? children.slice(offset, offset + 100) : [],
      pagination: { ...page, offset, total: id === otherBasket.id ? 101 : 0, hasMore: id === otherBasket.id && offset === 0 }
    }));
    vi.mocked(knowledgeApi.listKnowledgeItems).mockRejectedValue(new Error("Main Line catalog unavailable"));
    setupCatalogWorkspace();
    const dialog = await openPicker(user, tier);
    const main = within(dialog).getByRole("combobox", { name: "Main basket" });
    await waitFor(() => expect(within(main).getAllByRole("option")).toHaveLength(102));
    await user.selectOptions(main, otherBasket.id);
    await within(dialog).findByRole("option", { name: child.name });
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Sub-basket" }), child.id);
    expect(within(dialog).getByRole("button", { name: "Save component" })).toBeEnabled();
    expect(knowledgeApi.listKnowledgeBaskets).toHaveBeenCalledWith({ limit: 100, offset: 100 });
    expect(knowledgeApi.listKnowledgeSubBaskets).toHaveBeenCalledWith(otherBasket.id, { limit: 100, offset: 100 });
    expect(within(dialog).getByRole("button", { name: "Request a missing Sub-basket" })).toBeDisabled();
    expect(knowledgeApi.updateKnowledgeSection).not.toHaveBeenCalled();
  });

  it("recovers the Main Basket catalog independently after an initial failure", async () => {
    const user = userEvent.setup();
    vi.mocked(knowledgeApi.listKnowledgeBaskets).mockRejectedValueOnce(new Error("Basket service unavailable"))
      .mockResolvedValue({ items: [basket], pagination: { ...page, total: 1 } });
    const { queryClient } = setupCatalogWorkspace();
    const dialog = await openPicker(user);
    expect(within(dialog).getByRole("button", { name: "Save component" })).toBeDisabled();
    const unrelatedReads = vi.mocked(knowledgeApi.listKnowledgeItems).mock.calls.length;
    await user.click(within(dialog).getByRole("button", { name: "Retry Main baskets" }));
    await waitFor(() => expect(within(dialog).getByRole("combobox", { name: "Main basket" })).toBeEnabled());
    expect(within(dialog).getByRole("option", { name: basket.name })).toBeVisible();
    expect(queryClient.getQueryState(basketKey)?.status).toBe("success");
    expect(knowledgeApi.listKnowledgeItems).toHaveBeenCalledTimes(unrelatedReads);
  });

  it("blocks cached choices after failed Main Basket refresh and preserves the selection through retry", async () => {
    const user = userEvent.setup();
    vi.mocked(knowledgeApi.listKnowledgeBaskets).mockResolvedValue({ items: [basket, otherBasket], pagination: { ...page, total: 2 } });
    vi.mocked(knowledgeApi.listKnowledgeSubBaskets).mockImplementation(async id => ({ items: id === otherBasket.id ? [child] : [], pagination: { ...page, total: id === otherBasket.id ? 1 : 0 } }));
    const { queryClient } = setupCatalogWorkspace();
    const dialog = await openPicker(user);
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Main basket" }), otherBasket.id);
    await within(dialog).findByRole("option", { name: child.name });
    const sub = within(dialog).getByRole("combobox", { name: "Sub-basket" });
    await user.selectOptions(sub, child.id);
    expect(within(dialog).getByRole("button", { name: "Save component" })).toBeEnabled();
    vi.mocked(knowledgeApi.listKnowledgeBaskets).mockRejectedValueOnce(new Error("Refresh unavailable"));
    await act(async () => { await queryClient.refetchQueries({ queryKey: basketKey }); });
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Save component" })).toBeDisabled());
    expect(sub).toHaveValue(child.id);
    await user.click(within(dialog).getByRole("button", { name: "Retry Main baskets" }));
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Save component" })).toBeEnabled());
    expect(sub).toHaveValue(child.id);
    await expectNoAutomatedAccessibilityViolations();
    await user.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.getByRole("button", { name: "Add component" })).toHaveFocus();
    expect(knowledgeApi.updateKnowledgeSection).not.toHaveBeenCalled();
  });
});

describe("Mode sidebar compact default margins", () => {
  it("shows all three read-only margin rows only in Mode and preserves normal editing and saving", async () => {
    const user = userEvent.setup();
    const currentItem = { ...item, subBasketId: "joinery", subBasketName: "Interior joinery" };
    const calculation = { baseRatePaise: 6500, lowQuantityLimit: "10", impactBps: 1000, minimumMarkupBps: 2000, startingMarkupBps: 3000 };
    const advanced = { pmcMinimumMarginBps: 1000, pmcMarginBps: 1500,
      modeCalculations: { pmc: calculation, sub_vendor: null, in_house_labor: null, in_house_material: null } };
    const saved = { mismatchCount: 0, mismatches: [], canApply: false, unavailableReason: null };
    const pmc = [{ key: "margin" as const, minimumBps: 1200, maximumBps: 1800 }];
    const vendor = [{ key: "margin" as const, minimumBps: 2500, maximumBps: 3500 }];
    const inHouse = [{ key: "labor" as const, minimumBps: 2000, maximumBps: 3000 }, { key: "material" as const, minimumBps: 1500, maximumBps: 2500 }];
    const defaults: KnowledgeSubBasketMarginSummary = {
      basketId: "basket-1", subBasketId: "joinery", source: { mainLineId: "source", mainLineName: "Default panelling" }, versionToken: "source-token", totalMainLines: 3,
      defaults: [{ tier: "signature", mode: "pmc", ranges: pmc, provenance: "existing" },
        { tier: "signature", mode: "sub_vendor", ranges: vendor, provenance: "existing" },
        { tier: "signature", mode: "in_house", ranges: inHouse, resolution: "shared", provenance: "approved" }],
      modes: {
        pmc: { ...saved, ranges: pmc }, sub_vendor: { ...saved, ranges: vendor }, in_house: { ...saved, ranges: inHouse }
      }
    };
    vi.mocked(knowledgeApi.getKnowledgeSubBasketMargins).mockResolvedValue(defaults);
    vi.mocked(knowledgeApi.getKnowledgeItem).mockResolvedValue(currentItem);
    vi.mocked(knowledgeApi.listKnowledgeMasters).mockImplementation(async (kind) => ({ items: kind === "uoms" ? [squareFoot] : [], pagination: page }));
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_line, revisionId, key) => ({
      ...section(key, key === "advanced" ? advanced : key === "overview" ? { uomId: squareFoot.id } : key === "pricing" ? configuredPricingPayload() : {}), revisionId
    }));
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockImplementation(async (_line, revisionId, key, input) => ({
      ...mutationSection(key, input.payload), revisionId
    }));
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");
    expect(await screen.findByRole("heading", { name: "Revision history" })).toBeVisible();
    expect(knowledgeApi.getKnowledgeSubBasketMargins).not.toHaveBeenCalled();
    await selectWorkspaceMode(user, "Signature Mode");
    const panel = await screen.findByRole("region", { name: "Sub-basket defaults" });
    expect(await within(panel).findByText("12% / 18%")).toBeVisible();
    expect(within(panel).getByText("25% / 35%")).toBeVisible();
    expect(within(panel).getByText("Labour 20% / 30% · Material 15% / 25%")).toBeVisible();
    expect(within(panel).getByText("Signature · PMC")).toBeVisible();
    expect(within(panel).getByText("Signature · Sub-vendor")).toBeVisible();
    expect(within(panel).getByText("Signature · In-house")).toBeVisible();
    expect(within(panel).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(panel).queryByRole("button")).not.toBeInTheDocument();
    expect(within(panel).queryByRole("heading")).not.toBeInTheDocument();
    expect(panel).not.toHaveTextContent(/Default panelling|Base rate|Low quantity|Impact|Apply|Draft/);
    expect(screen.queryByRole("heading", { name: "Revision history" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Quick summary" })).toBeVisible();
    expect(knowledgeApi.applyKnowledgeSubBasketMargins).not.toHaveBeenCalled();
    expect(knowledgeApi.createKnowledgeRevision).not.toHaveBeenCalled();

    const base = await screen.findByRole("textbox", { name: "Base Rate (₹)" });
    expect(base).toHaveValue("65.00");
    await user.clear(base);
    await user.type(base, "66");
    expect(panel).toHaveTextContent("12% / 18%");
    await user.click(screen.getByRole("button", { name: "Save Signature Mode" }));
    await waitFor(() => expect(knowledgeApi.updateKnowledgeSection).toHaveBeenCalledWith("line-1", "revision-1", "advanced", expect.objectContaining({
      expectedVersion: 2, expectedAggregateVersion: item.version,
      payload: expect.objectContaining({ modeCalculations: expect.objectContaining({ pmc: expect.objectContaining({ baseRatePaise: 6600 }) }) })
    })));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save Signature Mode" })).toBeDisabled());
    expect(knowledgeApi.applyKnowledgeSubBasketMargins).not.toHaveBeenCalled();
    await user.click(screen.getByRole("tab", { name: "Overview" }));
    expect(await screen.findByRole("heading", { name: "Revision history" })).toBeVisible();
    expect(screen.queryByRole("region", { name: "Sub-basket defaults" })).not.toBeInTheDocument();
  });
});

describe("In-house component entry from an active revision", () => {
  const active: KnowledgeItemDetail = { ...item, status: "active", draftRevision: null, draftRevisionId: null,
    activeRevision: { ...revision, status: "active" }, activeRevisionId: revision.id, allowedActions: ["create_revision"] };
  const settings = { baseRatePaise: 3000, lowQuantityLimit: "100", impactBps: 1500, minimumMarkupBps: 1500, startingMarkupBps: 2500 };

  function setup(current: KnowledgeItemDetail = active) {
    vi.mocked(knowledgeApi.getKnowledgeItem).mockResolvedValue(current);
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_id, revisionId, key) => ({
      ...section(key, key === "advanced" ? { modeCalculations: { in_house_labor: settings, in_house_material: settings } } : {}), revisionId
    }));
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");
  }

  it("keeps Add component discoverable and uses the existing explicit draft command", async () => {
    const user = userEvent.setup();
    setup();
    const draft = { ...revision, id: "revision-2", revisionNumber: 2 };
    const updated: KnowledgeItemDetail = { ...active, draftRevision: draft, draftRevisionId: draft.id, version: 5, allowedActions: ["update_section"] };
    vi.mocked(knowledgeApi.createKnowledgeRevision).mockImplementation(async () => {
      vi.mocked(knowledgeApi.getKnowledgeItem).mockResolvedValue(updated);
      return updated;
    });
    await selectWorkspaceMode(user, "Signature Mode");
    const add = await screen.findByRole("button", { name: "Add component" });
    const inHouse = screen.getByRole("region", { name: "In-house" });
    expect(within(inHouse).getAllByRole("textbox", { name: "Base Rate (₹)" })[0]).toBeDisabled();
    await user.click(add);
    const dialog = screen.getByRole("alertdialog", { name: "Create a Draft revision?" });
    expect(knowledgeApi.createKnowledgeRevision).not.toHaveBeenCalled();
    expect(knowledgeApi.updateKnowledgeSection).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(knowledgeApi.createKnowledgeRevision).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Add component" }));
    await user.type(screen.getByRole("textbox", { name: "Reason" }), "Configure independent In-house components");
    await user.click(screen.getByRole("button", { name: "Create Draft" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(knowledgeApi.createKnowledgeRevision).toHaveBeenCalledWith("line-1", { expectedVersion: 4, reason: "Configure independent In-house components" });
    await user.click(await screen.findByRole("button", { name: "Add component" }));
    expect(await screen.findByRole("dialog", { name: "Add In-house component" })).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Main basket" })).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Sub-basket" })).toBeVisible();
    expect(knowledgeApi.updateKnowledgeSection).not.toHaveBeenCalled();
  });

  it.each(["create", "update", "backend", "archived"] as const)("does not expose draft creation without %s authorization", async (blocked) => {
    const user = userEvent.setup();
    vi.mocked(authorization.hasFrontendPermission).mockImplementation((_authorization, permission) =>
      !(["create", "update"].includes(blocked) && permission === `ai_estimator_knowledge.configuration.${blocked}`));
    setup({ ...active, ...(blocked === "backend" ? { allowedActions: [] } : {}), ...(blocked === "archived" ? { status: "archived" } : {}) });
    await selectWorkspaceMode(user, "Signature Mode");
    await screen.findByRole("region", { name: "In-house" });
    expect(screen.queryByRole("button", { name: "Add component" })).not.toBeInTheDocument();
    expect(knowledgeApi.createKnowledgeRevision).not.toHaveBeenCalled();
    expect(knowledgeApi.updateKnowledgeSection).not.toHaveBeenCalled();
  });
});

describe("workspace hierarchy summary", () => {
  const route = "/admin/configuration/estimation/items/line-1";
  const pattern = "/admin/configuration/estimation/items/:itemId";
  const rule = { id: "pending-rule", trigger: "removed", action: "remove", requirement: "must", targetType: "catalog", targetBasketId: "basket-1", targetSubBasketId: null, targetMainLineId: "target-2", reason: "Saved support requirement", active: true };
  const savedPayload = { budgetAlterations: [rule], exclusions: [{ id: "untouched", name: "Untouched exclusion", reason: "Saved exclusion sentinel", active: true }] };

  function setupRecommendations() {
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_id, _revision, key) => section(key, key === "recommendations" ? savedPayload : {}));
    const target = { ...item, id: "target-2", mainLineId: "target-2", mainLineName: "Ceiling light", subBasketId: null };
    vi.mocked(knowledgeApi.listKnowledgeItems).mockResolvedValue({ items: [target], pagination: { ...page, total: 1 } });
    vi.mocked(knowledgeApi.listKnowledgeBaskets).mockResolvedValue({ items: [{ ...squareFoot, id: "basket-1", name: "Carpentry", status: "active" }], pagination: { ...page, total: 1 } });
  }

  function expectSummary() {
    const summary = screen.getByRole("region", { name: "Quick summary" });
    expect(summary).toHaveTextContent("Carpentry");
    expect(summary).toHaveTextContent("Wall panelling");
    expect(summary).toHaveTextContent("Not assigned");
    expect(screen.queryByRole("region", { name: "Now requesting" })).not.toBeInTheDocument();
    return summary;
  }

  describe("recommendation section move", () => {
    const saveLabel = "Save Recommendation & Exclusions";
    const legacyRecommendation = { id: "legacy-rec", name: "Coordinate delivery", priorityId: "priority-low", reason: "Retain this separate advice", active: false, dependency: true };

    function setupMoveWorkspace(targetKind: "main_line" | "sub_basket" = "main_line") {
      setupRecommendations();
      vi.mocked(knowledgeApi.listKnowledgeMasters).mockImplementation(async (type) => ({ items: type === "priorities" ? [...canonicalPriorities] : [], pagination: { ...page, total: type === "priorities" ? canonicalPriorities.length : 0 } }));
      const wholeGroup = targetKind === "sub_basket";
      const targetName = wholeGroup ? "Ceiling fittings" : "Ceiling light";
      const sourceRule: KnowledgeJsonObject & { reason: string } = {
        ...rule, trigger: "added", action: "add", requirement: "must", active: wholeGroup,
        ...(wholeGroup ? { targetKind: "sub_basket", targetType: null, targetSubBasketId: "fittings-group", targetMainLineId: null } : {}),
        reason: wholeGroup ? "Coordinate all ceiling fittings" : "Retain disabled ceiling guidance"
      };
      const payload: KnowledgeJsonObject = { ...savedPayload, budgetAlterations: [sourceRule], recommendations: [legacyRecommendation] };
      let confirmed = section("recommendations", payload);
      vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_id, _revision, key) => key === "recommendations" ? confirmed : section(key));
      vi.mocked(knowledgeApi.updateKnowledgeSection).mockImplementation(async (_id, _revision, key, input) => {
        const result = mutationSection(key, input.payload, confirmed.version + 1);
        confirmed = result;
        vi.mocked(knowledgeApi.getKnowledgeItem).mockResolvedValue({ ...item, version: result.aggregateVersion });
        return result;
      });
      if (wholeGroup) {
        vi.mocked(knowledgeApi.listKnowledgeSubBaskets).mockResolvedValue({ items: [{ ...squareFoot, id: "fittings-group", basketId: "basket-1", name: targetName }], pagination: { ...page, total: 1 } });
        vi.mocked(knowledgeApi.listKnowledgeItems).mockResolvedValue({ items: [{ ...item, id: "target-2", mainLineId: "target-2", mainLineName: "Ceiling light", itemType: "main_line", subBasketId: "fittings-group", subBasketName: targetName }], pagination: { ...page, total: 1 } });
      }
      return { sourceRule, payload, targetName, refresh: (next: KnowledgeSectionEnvelope<KnowledgeJsonObject>) => { confirmed = next; } };
    }

    async function showRecommendations(user: ReturnType<typeof userEvent.setup>) {
      await screen.findByRole("tab", { name: "Recommendation & Exclusions" });
      await doneFocusedEditing(user);
      await user.click(screen.getByRole("tab", { name: "Recommendation & Exclusions" }));
      await screen.findByRole("button", { name: "Add Mandatory Item" });
    }

    async function moveTo(user: ReturnType<typeof userEvent.setup>, targetName: string, destination: string) {
      const other = screen.getByText("Other scope rules", { selector: "summary" });
      if (!(other.parentElement as HTMLDetailsElement).open) await user.click(other);
      const target = screen.getByRole("button", { name: new RegExp(`^Edit rule \\d+: ${targetName}$`) });
      const row = target.closest("tr")!;
      await user.click(within(row).getByLabelText(/^Actions for rule \d+$/));
      await user.click(await within(row).findByRole("button", { name: `Move to ${destination}` }));
      expect(within(screen.getByRole("table", { name: destination })).getByRole("button", { name: new RegExp(`^Edit rule \\d+: ${targetName}$`) })).toBeVisible();
    }

    function expectNoWrites() {
      for (const mutation of [knowledgeApi.updateKnowledgeSection, knowledgeApi.createKnowledgeMainLine, knowledgeApi.createKnowledgeMaster,
        knowledgeApi.updateKnowledgeMainLine, knowledgeApi.permanentlyDeleteKnowledgeMainLine, knowledgeApi.permanentlyDeleteKnowledgeSubBasket,
        knowledgeApi.updateKnowledgeBasketQuality]) expect(mutation).not.toHaveBeenCalled();
    }

    it.each([
      { targetKind: "main_line", firstDestination: "Probable Additions", requirement: "can" },
      { targetKind: "sub_basket", firstDestination: "Exclusions", requirement: "must" }
    ] as const)("saves and reloads repeated moves of a $targetKind target without losing its identity or legacy data", async ({ targetKind, firstDestination, requirement }) => {
      const { sourceRule, payload, targetName } = setupMoveWorkspace(targetKind);
      const user = userEvent.setup();
      const view = renderRoute(<KnowledgeItemWorkspacePage />, route, pattern);
      await showRecommendations(user);
      await moveTo(user, targetName, firstDestination);
      await moveTo(user, targetName, "Other scope rules");
      await moveTo(user, targetName, "Exclusions");
      expectNoWrites();
      expect(screen.getByText("Unsaved changes")).toBeVisible();
      const expectedPayload = { ...payload, budgetAlterations: [{ ...sourceRule, targetKind, trigger: "added", action: "remove", requirement }] };
      await user.click(screen.getByRole("button", { name: saveLabel }));
      expect(await screen.findByText("Recommendation & Exclusions saved.")).toBeVisible();
      expect(knowledgeApi.updateKnowledgeSection).toHaveBeenCalledExactlyOnceWith("line-1", "revision-1", "recommendations", expect.objectContaining({ expectedVersion: 2, expectedAggregateVersion: 4, payload: expectedPayload }));
      await waitFor(() => expect(screen.getByRole("button", { name: saveLabel })).toBeDisabled());
      view.unmount();

      renderRoute(<KnowledgeItemWorkspacePage />, route, pattern);
      await showRecommendations(user);
      const exclusions = await screen.findByRole("table", { name: "Exclusions" });
      expect(exclusions).toHaveTextContent(requirement === "can" ? "Optional removal" : "Required removal");
      if (sourceRule.active === false) expect(exclusions).toHaveTextContent("Disabled");
      else expect(exclusions).not.toHaveTextContent("Disabled");
      const rowButton = within(exclusions).getByRole("button", { name: new RegExp(`^Edit rule \\d+: ${targetName}$`) });
      await user.click(rowButton);
      expect(screen.getByRole("textbox", { name: "Why is this change needed?" })).toHaveValue(sourceRule.reason);
      expect((screen.getByRole("checkbox", { name: "Enabled" }) as HTMLInputElement).checked).toBe(sourceRule.active);
      expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: saveLabel })).toBeDisabled();
      expect(knowledgeApi.updateKnowledgeSection).toHaveBeenCalledTimes(1);
    });

    it("restores the saved rule when a moved draft is discarded", async () => {
      const { targetName } = setupMoveWorkspace();
      const user = userEvent.setup();
      renderRoute(<KnowledgeItemWorkspacePage />, route, pattern);
      await showRecommendations(user);
      await moveTo(user, targetName, "Probable Additions");
      await user.click(screen.getByRole("tab", { name: "Overview" }));
      const guard = await screen.findByRole("alertdialog");
      await user.click(within(guard).getByRole("button", { name: "Discard changes" }));
      await showRecommendations(user);
      expect(await screen.findByRole("table", { name: "Non-Negotiable Additions" })).toHaveTextContent(targetName);
      expect(screen.queryByRole("table", { name: "Probable Additions" })).not.toBeInTheDocument();
      expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: saveLabel })).toBeDisabled();
      expectNoWrites();
    });

    it("retains the moved draft after a failed save and submits the same rule on retry", async () => {
      const { sourceRule, targetName } = setupMoveWorkspace();
      const user = userEvent.setup();
      renderRoute(<KnowledgeItemWorkspacePage />, route, pattern);
      await showRecommendations(user);
      await moveTo(user, targetName, "Probable Additions");
      expectNoWrites();
      vi.mocked(knowledgeApi.updateKnowledgeSection).mockRejectedValueOnce(new Error("Move save interrupted"));
      await user.click(screen.getByRole("button", { name: saveLabel }));
      expect((await screen.findAllByText("Move save interrupted")).length).toBeGreaterThan(0);
      expect(screen.getByRole("table", { name: "Probable Additions" })).toHaveTextContent(targetName);
      expect(screen.getByRole("table", { name: "Probable Additions" })).toHaveTextContent("Unsaved");
      expect(screen.getByRole("button", { name: saveLabel })).toBeEnabled();
      await user.click(screen.getByRole("button", { name: saveLabel }));
      expect(await screen.findByText("Recommendation & Exclusions saved.")).toBeVisible();
      const calls = vi.mocked(knowledgeApi.updateKnowledgeSection).mock.calls;
      expect(calls).toHaveLength(2);
      expect(calls[1]).toEqual(calls[0]);
      expect(calls[1]![3]).toMatchObject({ expectedVersion: 2, payload: { budgetAlterations: [{ ...sourceRule, targetKind: "main_line", requirement: "can" }] } });
      await waitFor(() => expect(screen.getByRole("button", { name: saveLabel })).toBeDisabled());
    });

    it("requires review of a refreshed version before saving a moved local rule", async () => {
      const { sourceRule, payload, targetName, refresh } = setupMoveWorkspace();
      const user = userEvent.setup();
      const { queryClient } = renderRoute(<KnowledgeItemWorkspacePage />, route, pattern);
      await showRecommendations(user);
      await moveTo(user, targetName, "Probable Additions");
      const newer = section("recommendations", { ...payload, budgetAlterations: [{ ...sourceRule, reason: "Another editor's saved requirement" }] }, 8);
      refresh(newer);
      await act(async () => { queryClient.setQueryData(knowledgeQueryKeys.section("line-1", "revision-1", "recommendations"), newer); });
      await user.click(screen.getByRole("button", { name: saveLabel }));
      expect(await screen.findByRole("alertdialog", { name: "This section changed elsewhere" })).toHaveTextContent("You edited version 2, while the server now has version 8");
      expectNoWrites();
      await user.click(screen.getByRole("button", { name: "Keep editing" }));
      expect(screen.getByRole("table", { name: "Probable Additions" })).toHaveTextContent(targetName);
      await user.click(screen.getByRole("button", { name: saveLabel }));
      await user.click(screen.getByRole("button", { name: "Review server version" }));
      expect(screen.getByRole("region", { name: "Latest Recommendation & Exclusions server version" })).toHaveTextContent("Another editor's saved requirement");
      await user.click(screen.getByRole("button", { name: "Use reviewed local changes" }));
      expectNoWrites();
      await user.click(screen.getByRole("button", { name: saveLabel }));
      expect(await screen.findByText("Recommendation & Exclusions saved.")).toBeVisible();
      expect(knowledgeApi.updateKnowledgeSection).toHaveBeenCalledExactlyOnceWith("line-1", "revision-1", "recommendations", expect.objectContaining({
        expectedVersion: 8, expectedAggregateVersion: 4, payload: { ...payload, budgetAlterations: [{ ...sourceRule, targetKind: "main_line", requirement: "can" }] }
      }));
    });
  });

  it("shows the current assignment on a clean workspace while history is loading", async () => {
    vi.mocked(knowledgeApi.getKnowledgeItem).mockResolvedValue({ ...item, subBasketId: "joinery", subBasketName: "Interior joinery" });
    vi.mocked(knowledgeApi.getKnowledgeHistory).mockImplementation(() => new Promise(() => {}));
    renderRoute(<KnowledgeItemWorkspacePage />, route, pattern);
    const summary = await screen.findByRole("region", { name: "Quick summary" });
    expect(summary).toHaveTextContent("Carpentry");
    expect(summary).toHaveTextContent("Interior joinery");
    expect(summary).toHaveTextContent("Wall panelling");
    expect(screen.getByRole("status", { name: "Revision history status" })).toBeVisible();
    expect(screen.getByRole("region", { name: "Revision history" }).compareDocumentPosition(summary)
      & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Now requesting" })).not.toBeInTheDocument();
  });

  it.each(["read-only", "archived"] as const)("keeps the hierarchy visible for %s items", async (state) => {
    vi.mocked(knowledgeApi.getKnowledgeItem).mockResolvedValue({
      ...item, status: state === "archived" ? "archived" : "active", allowedActions: []
    });
    renderRoute(<KnowledgeItemWorkspacePage />, route, pattern);
    await screen.findByRole("region", { name: "Quick summary" });
    expectSummary();
    expect(await screen.findByRole("combobox", { name: "Unit of measure (UOM)" })).toBeDisabled();
    expect(knowledgeApi.updateKnowledgeSection).not.toHaveBeenCalled();
  });

  it("updates authoritative names and never carries a previous hierarchy into a new item route", async () => {
    const user = userEvent.setup();
    let resolveNext!: (value: KnowledgeItemDetail) => void;
    vi.mocked(knowledgeApi.getKnowledgeItem).mockImplementation((id) => id === item.mainLineId
      ? Promise.resolve(item)
      : new Promise((resolve) => { resolveNext = resolve; }));
    const { queryClient } = renderRoute(<>
      <Link to="/admin/configuration/estimation/items/line-2">Open second item</Link>
      <KnowledgeItemWorkspacePage />
    </>, route, pattern);
    await screen.findByRole("region", { name: "Quick summary" });
    expectSummary();
    await act(async () => {
      queryClient.setQueryData(knowledgeQueryKeys.item("line-1"), {
        ...item, basketName: "Custom carpentry", subBasketId: "joinery", subBasketName: "Interior joinery"
      });
    });
    expect(screen.getByRole("region", { name: "Quick summary" })).toHaveTextContent("Custom carpentry");
    expect(screen.getByRole("region", { name: "Quick summary" })).toHaveTextContent("Interior joinery");
    await user.click(screen.getByRole("link", { name: "Open second item" }));
    await waitFor(() => expect(resolveNext).toBeTypeOf("function"));
    expect(screen.queryByRole("region", { name: "Quick summary" })).not.toBeInTheDocument();
    await act(async () => resolveNext({
      ...item, id: "line-2", mainLineId: "line-2", mainLineName: "Recessed spotlight",
      basketId: "electrical", basketName: "Electrical", subBasketId: "lighting", subBasketName: "Lighting",
      activeRevisionId: null, draftRevisionId: null, revisionNumber: null, draftRevision: null
    }));
    const summary = await screen.findByRole("region", { name: "Quick summary" });
    for (const name of ["Electrical", "Lighting", "Recessed spotlight"]) expect(summary).toHaveTextContent(name);
    for (const name of ["Custom carpentry", "Interior joinery", "Wall panelling"]) expect(summary).not.toHaveTextContent(name);
  });

  it("shows the hierarchy under history through edits, history errors and revert", async () => {
    setupRecommendations();
    vi.mocked(knowledgeApi.getKnowledgeHistory).mockRejectedValue(new Error("History unavailable"));
    const user = userEvent.setup();
    renderRoute(<KnowledgeItemWorkspacePage />, route, pattern);
    await doneFocusedEditing(user);
    await user.click(await screen.findByRole("tab", { name: "Recommendation & Exclusions" }));
    await openSavedDetails(user);
    await openRecommendationEditor(user);
    const reason = await screen.findByRole("textbox", { name: "Why is this change needed?" });
    expectSummary();
    await user.clear(reason); await user.type(reason, "Local mounting requirement");
    const card = expectSummary();
    expect(card).not.toHaveTextContent("Local mounting requirement");
    expect(screen.getByText("Unsaved changes")).toBeVisible();
    expect(card).not.toHaveTextContent("Saved support requirement");
    expect(card).not.toHaveTextContent("Saved exclusion sentinel");
    expect(card).toHaveTextContent("Untouched exclusion");
    const history = screen.getByRole("region", { name: "Revision history" });
    expect(history.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(reason).toHaveFocus();
    await doneFocusedEditing(user);
    await user.click(within(card).getByRole("button", { name: "Show Recommendation & Exclusions details" }));
    expect(card).toHaveTextContent("Saved support requirement");
    expect(card).toHaveTextContent("Saved exclusion sentinel");
    expect(card).not.toHaveTextContent("Local mounting requirement");
    await openRecommendationEditor(user);
    const restoredReason = screen.getByRole("textbox", { name: "Why is this change needed?" });
    await user.clear(restoredReason); await user.type(restoredReason, rule.reason);
    expectSummary();
  });

  it("freezes the displayed baseline during refetch and discards only through the navigation guard", async () => {
    setupRecommendations();
    const user = userEvent.setup();
    const { queryClient } = renderRoute(<KnowledgeItemWorkspacePage />, route, pattern);
    await doneFocusedEditing(user);
    await user.click(await screen.findByRole("tab", { name: "Recommendation & Exclusions" }));
    await openSavedDetails(user);
    await openRecommendationEditor(user);
    await user.type(await screen.findByRole("textbox", { name: "Why is this change needed?" }), " local edit");
    await act(async () => {
      queryClient.setQueryData(knowledgeQueryKeys.section("line-1", "revision-1", "recommendations"), section("recommendations", {
        ...savedPayload, budgetAlterations: [{ ...rule, reason: "Another editor's saved wording", action: "add" }]
      }, 8));
    });
    const card = expectSummary();
    expect(screen.getByRole("textbox", { name: "Why is this change needed?" })).toHaveValue("Saved support requirement local edit");
    expect(card).not.toHaveTextContent("Another editor's saved wording");
    expect(within(card).queryByText("Scope action")).not.toBeInTheDocument();
    await doneFocusedEditing(user);
    await user.click(screen.getByRole("tab", { name: "Overview" }));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Stay here" }));
    await openRecommendationEditor(user);
    expectSummary();
    expect(screen.getByRole("textbox", { name: "Why is this change needed?" })).toHaveValue("Saved support requirement local edit");
    await doneFocusedEditing(user);
    await user.click(screen.getByRole("tab", { name: "Overview" }));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Discard changes" }));
    expectSummary();
    await doneFocusedEditing(user);
    await user.click(screen.getByRole("tab", { name: "Recommendation & Exclusions" }));
    await openSavedDetails(user);
    await openRecommendationEditor(user);
    expect(await screen.findByRole("textbox", { name: "Why is this change needed?" })).toHaveValue("Another editor's saved wording");
    expectSummary();
  });

  it("retains a clean saved rule for explicit repair when removing its temporary target", async () => {
    setupRecommendations();
    const temporaryRule = { ...rule, targetType: "temporary" };
    const temporary = { ...item, id: "target-2", mainLineId: "target-2", mainLineName: "Temporary light", itemType: "temporary" as const, completionRequired: true, subBasketId: null };
    let removed = false;
    vi.mocked(knowledgeApi.listKnowledgeItems).mockImplementation(async () => ({ items: removed ? [] : [temporary], pagination: { ...page, total: removed ? 0 : 1 } }));
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_id, _revision, key) => section(key, key === "recommendations" ? {
      ...savedPayload, budgetAlterations: removed ? [] : [temporaryRule]
    } : {}, removed ? 3 : 2));
    vi.mocked(knowledgeApi.permanentlyDeleteKnowledgeMainLine).mockImplementation(async () => {
      removed = true;
      return { basketId: "basket-1", mainLineId: "target-2", deleted: true, deletedAt: item.updatedAt };
    });
    const user = userEvent.setup();
    const { queryClient } = renderRoute(<KnowledgeItemWorkspacePage />, route, pattern);
    await doneFocusedEditing(user);
    await user.click(await screen.findByRole("tab", { name: "Recommendation & Exclusions" }));
    await openRecommendationEditor(user);
    expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Remove item" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Remove Temporary light?" });
    await user.click(within(dialog).getByRole("button", { name: "Remove permanently" }));
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(queryClient.getQueryData<KnowledgeSectionEnvelope>(knowledgeQueryKeys.section("line-1", "revision-1", "recommendations"))?.version).toBe(3);
    expect(screen.getByRole("dialog", { name: "Edit scope rule 1" })).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Why is this change needed?" })).toHaveValue(rule.reason);
    expect(screen.getByRole("combobox", { name: "Related item" })).toHaveValue("target-2");
    expect(screen.getByText("Unsaved changes")).toBeVisible();
    await doneFocusedEditing(user);
    await user.click(screen.getByRole("button", { name: "Save Recommendation & Exclusions" }));
    expect(knowledgeApi.updateKnowledgeSection).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog", { name: "This section changed elsewhere" })).not.toBeInTheDocument();
    expect(screen.getAllByText("Choose an available related item or remove this rule before saving.").length).toBeGreaterThan(0);
    expect(screen.getByText(/Existing exclusion|Untouched exclusion/)).toBeInTheDocument();
  });

  it.each([
    { kind: "sub_basket", dirty: false, empty: false },
    { kind: "sub_basket", dirty: true, empty: true },
    { kind: "main_line", dirty: true, empty: false }
  ] as const)("preserves the $kind rule after group removal (dirty=$dirty, empty=$empty)", async ({ kind, dirty, empty }) => {
    setupRecommendations();
    const group = { ...squareFoot, id: "group-remove", basketId: "basket-1", name: "test-sub1", version: 1 };
    const groupRule = { ...rule, targetKind: kind, targetType: kind === "sub_basket" ? null : "temporary", targetSubBasketId: group.id, targetMainLineId: kind === "sub_basket" ? null : "target-2" };
    const target = { ...item, id: "target-2", mainLineId: "target-2", mainLineName: "Lights", itemType: "temporary" as const, completionRequired: true, subBasketId: group.id, subBasketName: group.name };
    let removed = false;
    vi.mocked(knowledgeApi.listKnowledgeSubBaskets).mockImplementation(async () => ({ items: removed ? [] : [group], pagination: { ...page, total: removed ? 0 : 1 } }));
    vi.mocked(knowledgeApi.listKnowledgeItems).mockImplementation(async (params) => ({ items: params?.status === "archived" ? [] : [item, ...(!removed && !empty ? [target] : [])], pagination: { ...page, total: params?.status === "archived" ? 0 : removed || empty ? 1 : 2 } }));
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_id, _revision, key) => section(key, key === "recommendations" ? { ...savedPayload, budgetAlterations: removed ? [] : [groupRule] } : {}, removed ? 3 : 2));
    vi.mocked(knowledgeApi.getKnowledgeSubBasketDeletionImpact).mockResolvedValue({ basketId: "basket-1", subBasketId: group.id, subBasketName: group.name, version: 1, mainLineCount: empty ? 0 : 1, referenceCount: 1, impactToken: "a".repeat(64) });
    vi.mocked(knowledgeApi.permanentlyDeleteKnowledgeSubBasket).mockImplementation(async () => {
      removed = true;
      return { basketId: "basket-1", subBasketId: group.id, deleted: true, deletedAt: item.updatedAt, deletedMainLineIds: empty ? [] : [target.mainLineId], deletedReferenceCount: 1 };
    });
    const user = userEvent.setup();
    const { queryClient } = renderRoute(<KnowledgeItemWorkspacePage />, route, pattern);
    await doneFocusedEditing(user);
    await user.click(await screen.findByRole("tab", { name: "Recommendation & Exclusions" }));
    await openRecommendationEditor(user);
    if (dirty) await user.type(screen.getByRole("textbox", { name: "Why is this change needed?" }), " local edit");
    else expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Remove Sub-Basket test-sub1" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Remove Sub-Basket?" });
    await user.type(await within(dialog).findByRole("textbox", { name: "Type Sub-Basket name to confirm" }), group.name);
    await user.type(within(dialog).getByRole("textbox", { name: "Reason" }), "Obsolete draft group");
    await user.click(within(dialog).getByRole("button", { name: "Remove permanently" }));
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(knowledgeApi.permanentlyDeleteKnowledgeSubBasket).toHaveBeenCalledTimes(1);
    expect(knowledgeApi.permanentlyDeleteKnowledgeSubBasket).toHaveBeenCalledWith("basket-1", group.id, expect.objectContaining({ draftOnly: true }));
    expect(queryClient.getQueryData<KnowledgeSectionEnvelope>(knowledgeQueryKeys.section("line-1", "revision-1", "recommendations"))?.version).toBe(3);
    expect(screen.getByRole("dialog", { name: "Edit scope rule 1" })).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Why is this change needed?" })).toHaveValue(`${rule.reason}${dirty ? " local edit" : ""}`);
    expect(screen.getByRole("combobox", { name: "Sub Basket" })).toHaveValue(group.id);
    if (kind === "main_line") expect(screen.getByRole("combobox", { name: "Related item" })).toHaveValue(target.mainLineId);
    expect(screen.getByText("Unsaved changes")).toBeVisible();
    await doneFocusedEditing(user);
    await user.click(screen.getByRole("button", { name: "Save Recommendation & Exclusions" }));
    expect(knowledgeApi.updateKnowledgeSection).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog", { name: "This section changed elsewhere" })).not.toBeInTheDocument();
    expect(screen.getAllByText(kind === "main_line" ? "Choose an available related item or remove this rule before saving." : "Add at least one available sub-item or remove or retarget this Whole Sub-Basket rule before saving.").length).toBeGreaterThan(0);
    expect(screen.getByText(/Existing exclusion|Untouched exclusion/)).toBeInTheDocument();
  });

  it("requires explicit review before saving a local recommendation over a refreshed section", async () => {
    setupRecommendations();
    const user = userEvent.setup();
    const { queryClient } = renderRoute(<KnowledgeItemWorkspacePage />, route, pattern);
    await doneFocusedEditing(user);
    await user.click(await screen.findByRole("tab", { name: "Recommendation & Exclusions" }));
    await openRecommendationEditor(user);
    await user.type(await screen.findByRole("textbox", { name: "Why is this change needed?" }), " local edit");
    const newer = section("recommendations", {
      ...savedPayload, budgetAlterations: [{ ...rule, reason: "Another editor's saved wording", action: "add" }]
    }, 8);
    await act(async () => {
      queryClient.setQueryData(knowledgeQueryKeys.section("line-1", "revision-1", "recommendations"), newer);
    });
    await doneFocusedEditing(user);
    const save = screen.getByRole("button", { name: "Save Recommendation & Exclusions" });
    await user.click(save);
    expect(await screen.findByRole("alertdialog", { name: "This section changed elsewhere" })).toHaveTextContent("You edited version 2, while the server now has version 8");
    expect(knowledgeApi.updateKnowledgeSection).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Keep editing" }));
    await user.click(save);
    expect(knowledgeApi.updateKnowledgeSection).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Review server version" }));
    expect(screen.getByRole("region", { name: "Latest Recommendation & Exclusions server version" })).toHaveTextContent("Another editor's saved wording");
    await user.click(save);
    expect(await screen.findByRole("alertdialog")).toBeVisible();
    expect(knowledgeApi.updateKnowledgeSection).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Review server version" }));
    await user.click(screen.getByRole("button", { name: "Use reviewed local changes" }));
    expect(knowledgeApi.updateKnowledgeSection).not.toHaveBeenCalled();
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockImplementation(async (_id, _revision, key, input) => mutationSection(key, input.payload));
    await user.click(save);
    await waitFor(() => expect(knowledgeApi.updateKnowledgeSection).toHaveBeenCalledWith("line-1", "revision-1", "recommendations", expect.objectContaining({
      expectedVersion: 8,
      payload: expect.objectContaining({
        budgetAlterations: [expect.objectContaining({ id: rule.id, action: rule.action, reason: `${rule.reason} local edit` })],
        exclusions: savedPayload.exclusions
      })
    })));
  });

  it("does not treat review of one recommendation version as approval of a later refresh", async () => {
    setupRecommendations();
    const user = userEvent.setup();
    const { queryClient } = renderRoute(<KnowledgeItemWorkspacePage />, route, pattern);
    await doneFocusedEditing(user);
    await user.click(await screen.findByRole("tab", { name: "Recommendation & Exclusions" }));
    await openRecommendationEditor(user);
    await user.type(await screen.findByRole("textbox", { name: "Why is this change needed?" }), " local edit");
    const key = knowledgeQueryKeys.section("line-1", "revision-1", "recommendations");
    await act(async () => { queryClient.setQueryData(key, section("recommendations", savedPayload, 8)); });
    await doneFocusedEditing(user);
    const save = screen.getByRole("button", { name: "Save Recommendation & Exclusions" });
    await user.click(save);
    await user.click(screen.getByRole("button", { name: "Review server version" }));
    await act(async () => { queryClient.setQueryData(key, section("recommendations", savedPayload, 9)); });
    await user.click(screen.getByRole("button", { name: "Use reviewed local changes" }));
    await user.click(save);
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("You edited version 8, while the server now has version 9");
    expect(knowledgeApi.updateKnowledgeSection).not.toHaveBeenCalled();
  });

  it("keeps the hierarchy stable and retains edits made during the save refresh", async () => {
    setupRecommendations();
    const user = userEvent.setup();
    const { queryClient } = renderRoute(<KnowledgeItemWorkspacePage />, route, pattern);
    await doneFocusedEditing(user);
    await user.click(await screen.findByRole("tab", { name: "Recommendation & Exclusions" }));
    await openSavedDetails(user);
    await openRecommendationEditor(user);
    await user.type(await screen.findByRole("textbox", { name: "Why is this change needed?" }), " confirmed");
    let releaseHistory!: () => void;
    vi.mocked(knowledgeApi.getKnowledgeHistory).mockImplementation(() => new Promise((resolve) => { releaseHistory = () => resolve({ items: [revision], pagination: page }); }));
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockImplementation(async (_id, _revision, key, input) => mutationSection(key, input.payload));
    await doneFocusedEditing(user);
    await user.click(screen.getByRole("button", { name: "Save Recommendation & Exclusions" }));
    await waitFor(() => expect(releaseHistory).toBeTypeOf("function"));
    expectSummary();
    await openRecommendationEditor(user);
    const reason = screen.getByRole("textbox", { name: "Why is this change needed?" });
    await user.type(reason, " later edit");
    expectSummary();
    await act(async () => { releaseHistory(); });
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(reason).toHaveValue(`${rule.reason} confirmed later edit`);
    expect(screen.getByText("Unsaved changes")).toBeVisible();
    expect(screen.getByRole("button", { name: "Save Recommendation & Exclusions" })).toBeEnabled();
    expectSummary();
  });

  it("retains failed saves and completes a successful retry with the summary visible", async () => {
    setupRecommendations();
    let confirmed = section("recommendations", savedPayload);
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_id, _revision, key) => key === "recommendations" ? confirmed : section(key));
    const user = userEvent.setup();
    renderRoute(<KnowledgeItemWorkspacePage />, route, pattern);
    await doneFocusedEditing(user);
    await user.click(await screen.findByRole("tab", { name: "Recommendation & Exclusions" }));
    await openSavedDetails(user);
    await doneFocusedEditing(user);
    await user.click(await screen.findByRole("button", { name: "Show Recommendation & Exclusions details" }));
    await openRecommendationEditor(user);
    await user.type(await screen.findByRole("textbox", { name: "Why is this change needed?" }), " retry me");
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockRejectedValueOnce(new Error("Save interrupted"));
    await doneFocusedEditing(user);
    await user.click(screen.getByRole("button", { name: "Save Recommendation & Exclusions" }));
    await screen.findAllByText("Save interrupted");
    await openRecommendationEditor(user);
    expect(screen.getByRole("textbox", { name: "Why is this change needed?" })).toHaveValue(`${rule.reason} retry me`);
    expectSummary();
    expect(screen.getByRole("region", { name: "Recommendation & Exclusions saved summary" })).not.toHaveTextContent("retry me");
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockImplementation(async (_id, _revision, key, input) => {
      const saved = mutationSection(key, input.payload);
      confirmed = saved;
      return saved;
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Save Recommendation & Exclusions" })).toBeEnabled());
    await doneFocusedEditing(user);
    await user.click(screen.getByRole("button", { name: "Save Recommendation & Exclusions" }));
    expect(await screen.findByText("Recommendation & Exclusions saved.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Save Recommendation & Exclusions" })).toBeDisabled());
    expectSummary();
    expect(screen.getByRole("region", { name: "Recommendation & Exclusions saved summary" })).toHaveTextContent("retry me");
  });

  it("keeps the summary unchanged while Mode edits still update save status", async () => {
    mockConfiguredModeSections();
    const user = userEvent.setup();
    renderRoute(<KnowledgeItemWorkspacePage />, route, pattern);
    await selectWorkspaceMode(user, "Signature Mode");
    const name = await findPricingSpecificationName();
    await user.click(screen.getByRole("checkbox", { name: "Execution" }));
    expectSummary();
    await user.clear(name); await user.type(name, "Moisture-resistant board");
    const card = expectSummary();
    const modeSummary = within(card).getByRole("region", { name: "Signature Mode saved summary" });
    expect(within(modeSummary).getAllByRole("term").map((term) => term.textContent)).toEqual(["PMC", "Sub-Vendor", "In-house"]);
    expect(within(modeSummary).getAllByRole("definition")).toHaveLength(3);
    expect(card).not.toHaveTextContent("Specifications");
    expect(card).not.toHaveTextContent(serverPricingSpecification.name);
    expect(card).not.toHaveTextContent("Moisture-resistant board");
    for (const status of screen.getAllByText("Unsaved changes")) expect(status).toBeVisible();
    expect(card).not.toHaveTextContent("Server pricing");
    await user.clear(name); await user.type(name, serverPricingSpecification.name);
    expect(name).toHaveValue(serverPricingSpecification.name);
    expectSummary();
  });

  it("keeps the summary unchanged while shared Quality edits retain dirty status", async () => {
    const user = userEvent.setup();
    vi.mocked(knowledgeApi.getKnowledgeBasketQuality).mockResolvedValue({ basketId: "basket-1", basketName: "Carpentry", basketStatus: "active", version: 3, revisionId: "quality-three", revisionNumber: 3, contentDigest: null, updatedAt: item.updatedAt,
      parameters: [{ id: "q-one", label: "Ceiling alignment", type: "text", acceptanceCriteria: "Saved alignment criteria" }, { id: "q-two", label: "Untouched saved question", type: "boolean" }] });
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_id, _revision, key) => section(key, key === "quality" ? { parameters: [{ label: "Historical item-only check", type: "text" }] } : {}));
    renderRoute(<KnowledgeItemWorkspacePage />, route, pattern);
    await doneFocusedEditing(user);
    await user.click(await screen.findByRole("tab", { name: "Quality Parameter" }));
    await openSavedDetails(user);
    await openQualityEditor(user);
    const criteria = (await screen.findAllByRole("textbox", { name: "Acceptance criteria" }))[0]!;
    expectSummary();
    await user.clear(criteria); await user.type(criteria, "Joints follow the approved layout");
    const card = expectSummary();
    expect(card).toHaveTextContent("Shared checklist");
    expect(card).not.toHaveTextContent("Joints follow the approved layout");
    for (const status of screen.getAllByText("Unsaved changes")) expect(status).toBeVisible();
    expect(card).toHaveTextContent("Untouched saved question");
    await doneFocusedEditing(user);
    await user.click(within(card).getByRole("button", { name: "Show Quality Parameters details" }));
    expect(card).toHaveTextContent("Saved alignment criteria");
    expect(card).not.toHaveTextContent("Historical item-only check");
    expect(card).not.toHaveTextContent("Joints follow the approved layout");
    await openQualityEditor(user);
    const restoredCriteria = screen.getByRole("textbox", { name: "Acceptance criteria" });
    await user.clear(restoredCriteria); await user.type(restoredCriteria, "Saved alignment criteria");
    expect(restoredCriteria).toHaveValue("Saved alignment criteria");
    expectSummary();
  });

  it("saves successive legacy-row edits without sending preview IDs or adding them to the summary", async () => {
    const user = userEvent.setup();
    const exclusions = [{ name: "First saved exclusion", reason: "First saved reason", active: true }, { name: "Second saved exclusion", reason: "Second saved reason", active: true }];
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_id, _revision, key) => section(key, key === "recommendations" ? { exclusions } : {}));
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockImplementation(async (_id, _revision, key, input) => mutationSection(key, input.payload));
    renderRoute(<KnowledgeItemWorkspacePage />, route, pattern);
    await user.click(await screen.findByRole("tab", { name: "Recommendation & Exclusions" }));
    const reasons = await screen.findAllByRole("textbox", { name: "Reason" });
    await user.clear(reasons[0]!); await user.type(reasons[0]!, "First pending reason");
    await user.clear(reasons[1]!); await user.type(reasons[1]!, "Second pending reason");
    const card = expectSummary();
    expect(within(card).queryByText("Updated")).not.toBeInTheDocument();
    expect(within(card).queryByText("Added")).not.toBeInTheDocument();
    expect(within(card).queryByText("Removed")).not.toBeInTheDocument();
    expect(card).not.toHaveTextContent("First saved reason");
    expect(card).not.toHaveTextContent("Second saved reason");
    await user.click(screen.getByRole("button", { name: "Save Recommendation & Exclusions" }));
    await waitFor(() => expect(knowledgeApi.updateKnowledgeSection).toHaveBeenCalled());
    const submitted = vi.mocked(knowledgeApi.updateKnowledgeSection).mock.lastCall?.[3].payload;
    expect(submitted).toEqual({ exclusions: [{ ...exclusions[0], reason: "First pending reason" }, { ...exclusions[1], reason: "Second pending reason" }] });
  });
});

describe("temporary item workspace", () => {
  it("creates a related starter, saves its real identity, reloads it, and excludes archived starters", async () => {
    const user = userEvent.setup();
    const electrical = { id: "electrical", name: "Electrical", description: null, displayOrder: 1, status: "active" as const, version: 1, createdById: "super-admin-1", updatedById: "super-admin-1", createdAt: item.createdAt, updatedAt: item.updatedAt };
    const lighting = { ...electrical, id: "ceiling-lighting", basketId: electrical.id, name: "Ceiling lighting" };
    const archived: KnowledgeItemDetail = { ...item, id: "archived-spotlight", mainLineId: "archived-spotlight", mainLineName: "Adjustable recessed spotlight", basketId: electrical.id, basketName: electrical.name, subBasketId: lighting.id, subBasketName: lighting.name, status: "archived" };
    const created: KnowledgeItemDetail = { ...item, id: "created-downlight", mainLineId: "created-downlight", mainLineName: "Recessed LED downlight", basketId: electrical.id, basketName: electrical.name, subBasketId: lighting.id, subBasketName: lighting.name, itemType: "main_line" };
    let catalog: KnowledgeItemDetail[] = [];
    let savedPayload: KnowledgeJsonObject = {};
    vi.mocked(knowledgeApi.listKnowledgeBaskets).mockResolvedValue({ items: [electrical], pagination: { ...page, total: 1 } });
    vi.mocked(knowledgeApi.listKnowledgeSubBaskets).mockResolvedValue({ items: [lighting], pagination: { ...page, total: 1 } });
    vi.mocked(knowledgeApi.listKnowledgeItems).mockImplementation(async (params) => ({ items: params?.status === "archived" ? [archived] : catalog, pagination: { ...page, total: params?.status === "archived" ? 1 : catalog.length } }));
    vi.mocked(knowledgeApi.createKnowledgeMainLine).mockImplementation(async () => { catalog = [created]; return created; });
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_lineId, _revisionId, key) => section(key, key === "recommendations" ? savedPayload : {}));
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockImplementation(async (_lineId, _revisionId, key, input) => {
      savedPayload = input.payload;
      return mutationSection(key, savedPayload);
    });
    const route = "/admin/configuration/estimation/items/line-1";
    const pattern = "/admin/configuration/estimation/items/:itemId";
    const view = renderRoute(<KnowledgeItemWorkspacePage />, route, pattern);
    await doneFocusedEditing(user);
    await user.click(await screen.findByRole("tab", { name: "Recommendation & Exclusions" }));
    await openSavedDetails(user);
    await user.click(await screen.findByText("Other scope rules", { selector: "summary" }));
    await user.click(screen.getByRole("button", { name: "Add other scope rule" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Main Basket" }), electrical.id);
    const related = screen.getByRole("combobox", { name: "Related item" });
    await waitFor(() => expect(related).toBeEnabled());
    expect(within(related).queryByRole("option", { name: /Adjustable recessed spotlight/ })).not.toBeInTheDocument();
    const starter = within(related).getByRole("option", { name: "Recessed LED downlight · Ceiling lighting" }) as HTMLOptionElement;
    await user.selectOptions(related, starter.value);
    const dialog = screen.getByRole("dialog", { name: "Add related item" });
    await within(dialog).findByRole("option", { name: lighting.name });
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Sub basket" }), lighting.id);
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Add related item" })).toBeEnabled());
    await user.click(within(dialog).getByRole("button", { name: "Add related item" }));
    await waitFor(() => expect(related).toHaveValue(created.mainLineId));
    expect(knowledgeApi.updateKnowledgeSection).not.toHaveBeenCalled();
    await user.type(screen.getByRole("textbox", { name: "Why is this change needed?" }), "Review the mounting when the supporting ceiling is removed.");
    await doneFocusedEditing(user);
    await user.click(screen.getByRole("button", { name: "Save Recommendation & Exclusions" }));
    await waitFor(() => expect(knowledgeApi.updateKnowledgeSection).toHaveBeenCalledOnce());
    expect(savedPayload.budgetAlterations).toEqual([expect.objectContaining({ targetMainLineId: created.mainLineId, targetBasketId: electrical.id, targetSubBasketId: lighting.id, targetType: "catalog" })]);
    expect(JSON.stringify(savedPayload)).not.toContain("suggestion:");
    view.unmount();
    renderRoute(<KnowledgeItemWorkspacePage />, route, pattern);
    await doneFocusedEditing(user);
    await user.click(await screen.findByRole("tab", { name: "Recommendation & Exclusions" }));
    await openSavedDetails(user);
    await openRecommendationEditor(user);
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Related item" })).toHaveDisplayValue(created.mainLineName));
    expect(knowledgeApi.createKnowledgeMainLine).toHaveBeenCalledOnce();
    expect(knowledgeApi.listKnowledgeItems).toHaveBeenCalledWith({ limit: 100, offset: 0, status: "archived" });
  });

  it("lists temporary items under their Main Basket beside regular Main Lines and opens Basket-scoped creation", async () => {
    const user = userEvent.setup();
    const temporary = { ...item, id: "temp-1", mainLineId: "temp-1", mainLineName: "Temporary pendant", itemType: "temporary" as const, completionRequired: true };
    const basket = { ...squareFoot, id: "basket-1", name: "Carpentry", status: "active" as const };
    vi.mocked(knowledgeApi.listKnowledgeItems).mockResolvedValue({ items: [item, temporary], pagination: { ...page, total: 2 } });
    vi.mocked(knowledgeApi.listKnowledgeBaskets).mockResolvedValue({ items: [basket], pagination: { ...page, total: 1 } });
    renderRoute(<KnowledgeBaseIndexPage />, "/admin/configuration/estimation", "/admin/configuration/estimation");
    expect(await screen.findByRole("link", { name: "Temporary pendant" })).toHaveAttribute("href", "/admin/configuration/estimation/items/temp-1");
    expect(screen.getByRole("link", { name: "Wall panelling" })).toBeVisible();
    const temporaryCard = screen.getByRole("link", { name: "Temporary pendant" }).closest("article")!;
    expect(temporaryCard).toHaveAttribute("data-item-type", "temporary");
    const temporaryBadge = within(temporaryCard).getByText("Temporary item");
    expect(temporaryBadge).toBeVisible();
    expect(temporaryBadge).toHaveTextContent(/^Temporary item · Must be completed$/u);
    expect(temporaryBadge).toHaveAttribute("title", "Temporary item · Must be completed");
    expect(within(temporaryCard).getByRole("link", { name: "Temporary pendant" })).toHaveAccessibleDescription("Temporary item · Must be completed");
    expect(within(temporaryCard).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "50");
    expect(within(temporaryCard).queryByRole("heading", { name: "Main Line info" })).not.toBeInTheDocument();
    expect(screen.queryByText("Overview · Mode · Quality Parameters")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add temporary item to Carpentry" }));
    const dialog = screen.getByRole("dialog", { name: "Add temporary item" });
    await waitFor(() => expect(within(dialog).getByRole("combobox", { name: "Main basket" })).toHaveValue("basket-1"));
    expect(within(dialog).getByRole("combobox", { name: "Sub basket" })).not.toBeRequired();
    expect(within(dialog).getByRole("textbox", { name: "Temporary item name" })).toBeRequired();
  });

  it("loads every related-item page and saves the rule with stable identities and section CAS", async () => {
    const user = userEvent.setup();
    const target = { ...item, id: "target-2", mainLineId: "target-2", mainLineName: "Ceiling COB Lights", subBasketId: null };
    const basket = { ...squareFoot, id: "basket-1", name: "Carpentry", status: "active" as const };
    vi.mocked(knowledgeApi.listKnowledgeBaskets).mockResolvedValue({ items: [basket], pagination: { ...page, total: 1 } });
    vi.mocked(knowledgeApi.listKnowledgeItems).mockImplementation(async (params) => params?.offset === 0
      ? { items: [item], pagination: { ...page, total: 2, hasMore: true } }
      : { items: [target], pagination: { ...page, offset: 1, total: 2 } });
    const budgetRule = { id: "budget-1", trigger: "removed", action: "remove", requirement: "must", targetType: "catalog", targetBasketId: "basket-1", targetSubBasketId: null, targetMainLineId: "target-2", reason: "Ceiling support is needed.", active: true };
    const notes = [{ id: "old-note", name: "Retained exclusion", reason: "Existing note", active: true }];
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_id, _revision, key) => section(key, key === "recommendations" ? { budgetAlterations: [budgetRule], exclusions: notes } : {}));
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockImplementation(async (_id, _revision, key, input) => mutationSection(key, input.payload, 3, 5));
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");
    await doneFocusedEditing(user);
    await user.click(await screen.findByRole("tab", { name: "Recommendation & Exclusions" }));
    await openSavedDetails(user);
    await openRecommendationEditor(user);
    expect(await screen.findByRole("option", { name: "Ceiling COB Lights" })).toBeInTheDocument();
    expect(knowledgeApi.listKnowledgeItems).toHaveBeenCalledWith({ limit: 100, offset: 1 });
    const reason = screen.getByRole("textbox", { name: "Why is this change needed?" });
    await user.clear(reason);
    await user.type(reason, "Recessed lights need the false ceiling.");
    await doneFocusedEditing(user);
    await user.click(screen.getByRole("button", { name: "Save Recommendation & Exclusions" }));
    await waitFor(() => expect(knowledgeApi.updateKnowledgeSection).toHaveBeenCalledWith("line-1", "revision-1", "recommendations", expect.objectContaining({ expectedVersion: 2, expectedAggregateVersion: 4, payload: { budgetAlterations: [{ ...budgetRule, targetKind: "main_line", reason: "Recessed lights need the false ceiling." }], exclusions: notes } })));
  });

  it("shows all temporary sections with keyboard navigation and saved summary", async () => {
    vi.mocked(knowledgeApi.getKnowledgeItem).mockResolvedValue({ ...item, itemType: "temporary" });
    const user = userEvent.setup();
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");
    await screen.findByRole("heading", { name: "Wall panelling" });
    expect(screen.getByText("Temporary item · Must be completed")).toBeVisible();
    expect(within(screen.getByRole("tablist", { name: "Configuration sections" })).getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "Overview", "Mode", "Recommendation & Exclusions", "Quality Parameter", "Design", "Basket closure priority"
    ]);
    await doneFocusedEditing(user);
    await selectWorkspaceMode(user, "Signature Mode");
    expect(await screen.findByRole("checkbox", { name: "PMC" })).toBeVisible();
    await doneFocusedEditing(user);
    screen.getByRole("tab", { name: "Mode" }).focus();
    await user.keyboard("{ArrowRight}");
    const recommendations = screen.getByRole("tab", { name: "Recommendation & Exclusions" });
    expect(recommendations).toHaveFocus();
    expect(recommendations).toHaveAttribute("aria-selected", "true");
    expect(await screen.findByRole("tabpanel", { name: "Recommendation & Exclusions" })).toBeVisible();
    await openSavedDetails(user);
    const saved = screen.getByRole("region", { name: "Recommendation & Exclusions saved summary" });
    await waitFor(() => expect(saved).toHaveTextContent("Not configured"));
    expect(saved).not.toHaveTextContent("Not applicable");
    await doneFocusedEditing(user);
    await user.click(screen.getByRole("tab", { name: "Quality Parameter" }));
    expect(await screen.findByRole("button", { name: "Add Parameter" })).toBeVisible();
    await expectNoAutomatedAccessibilityViolations();
  });

  it("saves and reloads legacy temporary exclusions without reusing not_applicable", async () => {
    const user = userEvent.setup();
    const original = { exclusions: [{ id: "legacy-exclusion", name: "Existing clearance", reason: "Keep room for access", active: true }] };
    let saved: KnowledgeSectionEnvelope<KnowledgeJsonObject> = { ...section("recommendations", original), applicability: "not_applicable" };
    const temporary = { ...item, itemType: "temporary" as const };
    vi.mocked(knowledgeApi.getKnowledgeItem).mockResolvedValue(temporary);
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_id, _revision, key) =>
      key === "recommendations" ? saved : section(key));
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockImplementation(async (_id, _revision, key, input) => {
      saved = { ...section(key, input.payload, 3), applicability: "configured" };
      return { ...saved, aggregateVersion: 5 };
    });
    const route = "/admin/configuration/estimation/items/line-1";
    const pattern = "/admin/configuration/estimation/items/:itemId";
    const view = renderRoute(<KnowledgeItemWorkspacePage />, route, pattern);
    await user.click(await screen.findByRole("tab", { name: "Recommendation & Exclusions" }));
    await openSavedDetails(user);
    const summary = screen.getByRole("region", { name: "Recommendation & Exclusions saved summary" });
    await waitFor(() => expect(summary).toHaveTextContent("Existing clearance"));
    await user.click(within(summary).getByRole("button", { name: "Show Recommendation & Exclusions details" }));
    const reason = await screen.findByRole("textbox", { name: "Reason" });
    await user.clear(reason);
    await user.type(reason, "Keep a wider access path");
    expect(summary).not.toHaveTextContent("Keep a wider access path");
    await user.click(screen.getByRole("button", { name: "Save Recommendation & Exclusions" }));
    await waitFor(() => expect(knowledgeApi.updateKnowledgeSection).toHaveBeenCalledOnce());
    const request = vi.mocked(knowledgeApi.updateKnowledgeSection).mock.lastCall?.[3];
    expect(request).toEqual({ expectedVersion: 2, expectedAggregateVersion: 4, payload: {
      exclusions: [{ ...original.exclusions[0], reason: "Keep a wider access path" }]
    } });
    await waitFor(() => expect(summary).toHaveTextContent("Keep a wider access path"));
    view.unmount();
    renderRoute(<KnowledgeItemWorkspacePage />, route, pattern);
    await user.click(await screen.findByRole("tab", { name: "Recommendation & Exclusions" }));
    expect(await screen.findByRole("textbox", { name: "Reason" })).toHaveValue("Keep a wider access path");
    await openSavedDetails(user);
    expect(screen.getByRole("region", { name: "Recommendation & Exclusions saved summary" })).toHaveTextContent("Existing clearance");
  });

  it("saves an empty temporary recommendations section without preserving legacy applicability", async () => {
    const user = userEvent.setup();
    const original = { exclusions: [{ id: "legacy-exclusion", name: "Obsolete exclusion", active: true }] };
    let saved: KnowledgeSectionEnvelope<KnowledgeJsonObject> = { ...section("recommendations", original), applicability: "not_applicable" };
    vi.mocked(knowledgeApi.getKnowledgeItem).mockResolvedValue({ ...item, itemType: "temporary" });
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_id, _revision, key) =>
      key === "recommendations" ? saved : section(key));
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockImplementation(async (_id, _revision, key, input) => {
      saved = { ...section(key, input.payload, 3), applicability: "not_configured" };
      return { ...saved, aggregateVersion: 5 };
    });
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");
    await user.click(await screen.findByRole("tab", { name: "Recommendation & Exclusions" }));
    await openSavedDetails(user);
    const summary = screen.getByRole("region", { name: "Recommendation & Exclusions saved summary" });
    await waitFor(() => expect(summary).toHaveTextContent("Obsolete exclusion"));
    await user.click(await screen.findByRole("button", { name: "Remove Exclusions entry 1" }));
    expect(summary).toHaveTextContent("Obsolete exclusion");
    await user.click(screen.getByRole("button", { name: "Save Recommendation & Exclusions" }));
    await waitFor(() => expect(knowledgeApi.updateKnowledgeSection).toHaveBeenCalledWith(
      "line-1", "revision-1", "recommendations", { expectedVersion: 2, expectedAggregateVersion: 4, payload: { exclusions: [] } }
    ));
    await waitFor(() => expect(summary).toHaveTextContent("Not configured"));
    expect(summary).not.toHaveTextContent("Obsolete exclusion");
  });

  it("shows the temporary recommendations tab without update permission but disables editing", async () => {
    vi.mocked(authorization.hasFrontendPermission).mockImplementation((_auth, permission) =>
      permission !== "ai_estimator_knowledge.configuration.update");
    vi.mocked(knowledgeApi.getKnowledgeItem).mockResolvedValue({ ...item, itemType: "temporary" });
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_id, _revision, key) =>
      section(key, key === "recommendations" ? { exclusions: [{ id: "saved", name: "Visible exclusion", active: true }] } : {}));
    const user = userEvent.setup();
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");
    await user.click(await screen.findByRole("tab", { name: "Recommendation & Exclusions" }));
    expect(await screen.findByRole("textbox", { name: "Exclusion" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Save Recommendation & Exclusions" })).not.toBeInTheDocument();
    await openSavedDetails(user);
    expect(screen.getByRole("region", { name: "Recommendation & Exclusions saved summary" })).toHaveTextContent("Visible exclusion");
    expect(knowledgeApi.updateKnowledgeSection).not.toHaveBeenCalled();
  });

  it("keeps a temporary Active revision's recommendations visible and read-only", async () => {
    vi.mocked(knowledgeApi.getKnowledgeItem).mockResolvedValue({ ...item, itemType: "temporary",
      status: "active", draftRevision: null, draftRevisionId: null,
      activeRevision: { ...revision, status: "active" }, activeRevisionId: revision.id,
      allowedActions: [] });
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_id, _revision, key) =>
      key === "recommendations" ? { ...section(key, { exclusions: [{ id: "historical", name: "Historic exclusion", active: true }] }), applicability: "not_applicable" } : section(key));
    const user = userEvent.setup();
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");
    await user.click(await screen.findByRole("tab", { name: "Recommendation & Exclusions" }));
    expect(await screen.findByRole("textbox", { name: "Exclusion" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Save Recommendation & Exclusions" })).not.toBeInTheDocument();
    await openSavedDetails(user);
    expect(screen.getByRole("region", { name: "Recommendation & Exclusions saved summary" })).toHaveTextContent("Historic exclusion");
    expect(knowledgeApi.updateKnowledgeSection).not.toHaveBeenCalled();
  });
});

describe("AI estimator knowledge screens", () => {
  const stockAnswer = (answer: "Yes" | "No") => within(screen.getByRole("group", {
    name: /Does designer need to check stock before selection/
  })).getByRole("radio", { name: answer });

  it("saves closure priority on the current revision and restores it when reopening the tab", async () => {
    const user = userEvent.setup();
    let current = item;
    let overview = section("overview", { showByDefault: true });
    vi.mocked(knowledgeApi.getKnowledgeItem).mockImplementation(async () => current);
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_line, _revision, key) => key === "overview" ? overview : section(key));
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockImplementation(async (_line, _revision, key, input) => {
      current = { ...current, version: current.version + 1 };
      const saved = mutationSection(key, input.payload, overview.version + 1, current.version);
      overview = saved;
      return saved;
    });
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");
    await screen.findByRole("heading", { name: "Wall panelling" });
    for (const choice of ["P1", "P2", "P3"]) {
      await user.click(screen.getByRole("tab", { name: "Basket closure priority" }));
      await user.click(await screen.findByRole("radio", { name: choice }));
      await user.click(screen.getByRole("button", { name: "Save closure priority" }));
      expect(await screen.findByText("Closure priority saved.")).toBeVisible();
      expect(overview.payload).toEqual({ showByDefault: true, closurePriority: choice });
      await user.click(screen.getByRole("tab", { name: "Overview" }));
    }
    await user.click(screen.getByRole("tab", { name: "Basket closure priority" }));
    expect(await screen.findByRole("radio", { name: "P3" })).toBeChecked();
  });

  it.each(["pending edit", "unknown write"] as const)("pins the original closure priority revision across a draft switch (%s)", async scenario => {
    const user = userEvent.setup();
    let current = item;
    vi.mocked(knowledgeApi.getKnowledgeItem).mockImplementation(async () => current);
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_line, id, key) => ({
      ...section(key, key === "overview" ? { closurePriority: id === "revision-1" ? "P1" : "P3" } : {}), revisionId: id
    }));
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockRejectedValue(new Error("Lost response"));
    const { queryClient } = renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");
    await screen.findByRole("heading", { name: "Wall panelling" });
    await user.click(screen.getByRole("tab", { name: "Basket closure priority" }));
    await user.click(await screen.findByRole("radio", { name: "P2" }));
    if (scenario === "unknown write") {
      await user.click(screen.getByRole("button", { name: "Save closure priority" }));
      await screen.findByRole("button", { name: "Load current closure priority" });
    }
    current = { ...item, version: 5, draftRevisionId: "revision-2", draftRevision: { ...item.draftRevision!, id: "revision-2" } };
    await act(async () => { queryClient.setQueryData(knowledgeQueryKeys.item("line-1"), current); });
    const discard = await screen.findByRole("button", { name: "Discard choice and load current revision" });
    expect(screen.getByRole("radio", { name: "P2" })).toBeChecked();
    expect(screen.queryByRole("button", { name: "Save closure priority" })).not.toBeInTheDocument();
    if (scenario === "unknown write") {
      expect(discard).toBeDisabled();
      await user.click(screen.getByRole("button", { name: "Load current closure priority" }));
      expect(await screen.findByText("Saved closure priority on the previous revision: P1.")).toBeVisible();
      expect(knowledgeApi.getKnowledgeSection).toHaveBeenLastCalledWith("line-1", "revision-1", "overview");
    }
    await user.click(discard);
    expect(await screen.findByRole("radio", { name: "P3", checked: true })).toBeVisible();
    expect(knowledgeApi.updateKnowledgeSection).toHaveBeenCalledTimes(scenario === "unknown write" ? 1 : 0);
  });

  it("blocks discarding Design while a direct rules save is still in flight", async () => {
    const user = userEvent.setup();
    let current = item;
    let currentSection = section("design");
    let pendingPayload: KnowledgeJsonObject = {};
    let finish!: (value: KnowledgeSectionMutationEnvelope) => void;
    vi.mocked(knowledgeApi.getKnowledgeItem).mockImplementation(async () => current);
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_id, _revision, key) =>
      key === "design" ? currentSection : section(key));
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockImplementation((_id, _revision, _key, input) => {
      pendingPayload = input.payload;
      return new Promise((resolve) => { finish = resolve; });
    });
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");
    await screen.findByRole("heading", { name: "Wall panelling" });
    await user.click(screen.getByRole("tab", { name: "Design" }));
    await screen.findByRole("radio", { name: "Standard" });
    await user.click(stockAnswer("Yes"));
    await user.click(screen.getByRole("button", { name: "Save Design rules" }));
    await user.click(screen.getByRole("tab", { name: "Basket closure priority" }));
    const guard = screen.getByRole("alertdialog", { name: "Save changes before leaving?" });
    expect(within(guard).getByRole("button", { name: "Discard changes" })).toBeDisabled();
    expect(within(guard).getByRole("button", { name: "Save changes" })).toBeDisabled();
    expect(screen.getByRole("tabpanel", { name: "Design", hidden: true })).toBeInTheDocument();
    await act(async () => {
      current = { ...item, version: item.version + 1 };
      const saved = mutationSection("design", pendingPayload);
      currentSection = saved;
      finish(saved);
    });
    await waitFor(() => expect(within(guard).getByRole("button", { name: "Stay here" })).toBeEnabled());
    await user.click(within(guard).getByRole("button", { name: "Stay here" }));
    expect(stockAnswer("Yes")).toBeChecked();
    expect(knowledgeApi.updateKnowledgeSection).toHaveBeenCalledExactlyOnceWith("line-1", "revision-1", "design", {
      expectedVersion: 2, expectedAggregateVersion: 4, applicability: "configured", payload: pendingPayload
    });
    expect(knowledgeApi.updateKnowledgeMainLine).not.toHaveBeenCalled();
  });

  it("does not allow unknown Design save outcome to be discarded before reconciliation", async () => {
    const user = userEvent.setup();
    let readUnavailable = false;
    let current = item;
    let currentSection = section("design");
    vi.mocked(knowledgeApi.getKnowledgeItem).mockImplementation(async () => {
      if (readUnavailable) throw new Error("offline");
      return current;
    });
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_id, _revision, key) => {
      if (key !== "design") return section(key);
      if (readUnavailable) throw new Error("offline");
      return currentSection;
    });
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockImplementationOnce(async (_id, _revision, _key, input) => {
      current = { ...item, version: item.version + 1 };
      currentSection = section("design", input.payload, 3);
      readUnavailable = true;
      throw new Error("response lost after commit");
    }).mockImplementation(async (_id, _revision, key, input) => {
      current = { ...current, version: current.version + 1 };
      const saved = mutationSection(key, input.payload, currentSection.version + 1, current.version);
      currentSection = saved;
      return saved;
    });
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");
    await screen.findByRole("heading", { name: "Wall panelling" });
    await user.click(screen.getByRole("tab", { name: "Design" }));
    await screen.findByRole("radio", { name: "Standard" });
    await user.click(stockAnswer("Yes"));
    await user.click(screen.getByRole("button", { name: "Save Design rules" }));
    expect(await screen.findByText("Saved rules are unconfirmed")).toBeVisible();
    await user.click(screen.getByRole("tab", { name: "Basket closure priority" }));
    const guard = screen.getByRole("alertdialog", { name: "Save changes before leaving?" });
    expect(within(guard).getByRole("button", { name: "Discard changes" })).toBeDisabled();
    expect(within(guard).getByRole("button", { name: "Save changes" })).toBeDisabled();
    expect(guard).toHaveTextContent("A Design save is unconfirmed");
    await user.click(within(guard).getByRole("button", { name: "Stay here" }));
    readUnavailable = false;
    await user.click(screen.getByRole("button", { name: "Load current rules" }));
    await waitFor(() => expect(stockAnswer("No")).toBeEnabled());
    expect(stockAnswer("Yes")).toBeChecked();
    await user.click(stockAnswer("No"));
    await user.click(screen.getByRole("button", { name: "Save Design rules" }));
    await waitFor(() => expect(knowledgeApi.updateKnowledgeSection).toHaveBeenLastCalledWith("line-1", "revision-1", "design", {
      expectedVersion: 3, expectedAggregateVersion: 5, applicability: "configured", payload: expect.objectContaining({ answers: expect.objectContaining({ stockCheck: false }) })
    }));
    expect(await screen.findByText("Design rules saved.")).toBeVisible();
    expect(knowledgeApi.updateKnowledgeMainLine).not.toHaveBeenCalled();
  });

  it("protects unsaved Design rules with stay, discard and save navigation", async () => {
    const user = userEvent.setup();
    let current = item;
    let currentSection = section("design");
    vi.mocked(knowledgeApi.getKnowledgeItem).mockImplementation(async () => current);
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_id, _revision, key) =>
      key === "design" ? currentSection : section(key));
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockImplementation(async (_id, _revision, key, input) => {
      current = { ...current, version: current.version + 1 };
      const saved = mutationSection(key, input.payload, currentSection.version + 1, current.version);
      currentSection = saved;
      return saved;
    });
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");
    await screen.findByRole("heading", { name: "Wall panelling" });
    await user.click(screen.getByRole("tab", { name: "Design" }));
    await screen.findByRole("radio", { name: "Standard" });
    await user.click(stockAnswer("Yes"));
    await user.click(screen.getByRole("tab", { name: "Basket closure priority" }));
    let guard = screen.getByRole("alertdialog", { name: "Save changes before leaving?" });
    await user.click(within(guard).getByRole("button", { name: "Stay here" }));
    expect(stockAnswer("Yes")).toBeChecked();
    await user.click(screen.getByRole("tab", { name: "Basket closure priority" }));
    guard = screen.getByRole("alertdialog", { name: "Save changes before leaving?" });
    await user.click(within(guard).getByRole("button", { name: "Discard changes" }));
    expect(knowledgeApi.updateKnowledgeSection).not.toHaveBeenCalled();
    await user.click(screen.getByRole("tab", { name: "Design" }));
    await screen.findByRole("radio", { name: "Standard" });
    expect(stockAnswer("No")).toBeChecked();
    await user.click(stockAnswer("Yes"));
    await user.click(screen.getByRole("tab", { name: "Basket closure priority" }));
    guard = screen.getByRole("alertdialog", { name: "Save changes before leaving?" });
    await user.click(within(guard).getByRole("button", { name: "Save changes" }));
    expect(await screen.findByRole("tabpanel", { name: "Basket closure priority" })).toBeVisible();
    expect(knowledgeApi.updateKnowledgeSection).toHaveBeenCalledExactlyOnceWith("line-1", "revision-1", "design", {
      expectedVersion: 2, expectedAggregateVersion: 4, applicability: "configured", payload: expect.objectContaining({ answers: expect.objectContaining({ stockCheck: true }) })
    });
    await user.click(screen.getByRole("tab", { name: "Design" }));
    await screen.findByRole("radio", { name: "Standard" });
    expect(stockAnswer("Yes")).toBeChecked();
    expect(knowledgeApi.updateKnowledgeMainLine).not.toHaveBeenCalled();
  });

  it.each(["draft", "read-only", "no revision"] as const)("opens Design rules without estimation visibility and preserves Basket closure priority and completeness (%s)", async (state) => {
    if (state === "read-only") {
      vi.mocked(authorization.hasFrontendPermission).mockImplementation((_auth, permission) =>
        permission !== "ai_estimator_knowledge.configuration.update");
    } else if (state === "no revision") {
      vi.mocked(knowledgeApi.getKnowledgeItem).mockResolvedValue({ ...item, draftRevision: null, draftRevisionId: null });
    }
    const user = userEvent.setup();
    const { queryClient } = renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");
    await screen.findByRole("heading", { name: "Wall panelling" });
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    vi.mocked(knowledgeApi.getKnowledgeSection).mockClear();
    vi.mocked(knowledgeApi.getKnowledgeBasketQuality).mockClear();

    await user.click(screen.getByRole("tab", { name: "Design" }));
    const design = screen.getByRole("tabpanel", { name: "Design" });
    expect(design).not.toHaveAttribute("aria-busy");
    expect(within(design).queryByRole("heading", { name: "Estimation visibility" })).not.toBeInTheDocument();
    expect(within(design).queryByRole("radio", { name: /^Internal/ })).not.toBeInTheDocument();
    expect(within(design).queryByRole("radio", { name: /^External/ })).not.toBeInTheDocument();
    expect(within(design).queryByRole("button", { name: "Save visibility" })).not.toBeInTheDocument();
    if (state === "no revision") {
      expect(design).toHaveTextContent("Create a draft revision to configure Design rules.");
      expect(within(design).queryByRole("radio")).not.toBeInTheDocument();
      expect(knowledgeApi.getKnowledgeSection).not.toHaveBeenCalled();
    } else {
      await within(design).findByRole("radio", { name: "Standard" });
      expect(within(design).getByRole("heading", { name: "Design requirements", level: 2 })).toBeVisible();
      expect(within(design).getAllByRole("radio", { name: "Yes" })).toHaveLength(14);
      expect(within(design).getAllByRole("radio", { name: "No", checked: true })).toHaveLength(14);
      if (state === "read-only") {
        expect(stockAnswer("Yes")).toBeDisabled();
        expect(within(design).queryByRole("button", { name: "Save Design rules" })).not.toBeInTheDocument();
      } else {
        expect(stockAnswer("Yes")).toBeEnabled();
        expect(within(design).getByRole("button", { name: "Save Design rules" })).toBeDisabled();
      }
      expect(knowledgeApi.getKnowledgeSection).toHaveBeenCalledExactlyOnceWith("line-1", "revision-1", "design");
    }
    expect(screen.getByRole("region", { name: "Workspace status" })).toHaveTextContent("0 of 4 tabs configured");
    await expectNoAutomatedAccessibilityViolations();
    const sectionReads = vi.mocked(knowledgeApi.getKnowledgeSection).mock.calls.length;
    await user.click(screen.getByRole("tab", { name: "Basket closure priority" }));
    const closure = screen.getByRole("tabpanel", { name: "Basket closure priority" });
    expect(within(closure).getByRole("heading", { name: "Basket closure priority", level: 2 })).toBeVisible();
    if (state === "no revision") {
      expect(closure).toHaveTextContent("Create a draft revision to configure closure priority.");
    } else {
      expect(within(closure).getAllByRole("radio")).toHaveLength(3);
      expect(closure).toHaveTextContent("No closure priority selected.");
      if (state === "draft") expect(within(closure).getByRole("button", { name: "Save closure priority" })).toBeDisabled();
      else expect(within(closure).getByRole("radio", { name: "P2" })).toBeDisabled();
    }
    expect(screen.getByRole("region", { name: "Workspace status" })).toHaveTextContent("0 of 4 tabs configured");
    expect(knowledgeApi.getKnowledgeSection).toHaveBeenCalledTimes(sectionReads);
    expect(knowledgeApi.getKnowledgeBasketQuality).not.toHaveBeenCalled();
    expect(knowledgeApi.updateKnowledgeSection).not.toHaveBeenCalled();
    expect(knowledgeApi.updateKnowledgeMainLine).not.toHaveBeenCalled();
    expect(knowledgeApi.updateKnowledgeBasketQuality).not.toHaveBeenCalled();
  });

  it("retains stay, discard and save protection when leaving an edited section for the new tabs", async () => {
    const user = userEvent.setup();
    let savedOverview: KnowledgeJsonObject = { uomId: squareFoot.id };
    vi.mocked(knowledgeApi.listKnowledgeMasters).mockImplementation(async (type) => ({
      items: type === "uoms" ? [squareFoot, squareMetre] : [], pagination: page
    }));
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_line, _revision, key) =>
      section(key, key === "overview" ? savedOverview : {}));
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockImplementation(async (_line, _revision, key, input) => {
      savedOverview = input.payload;
      return mutationSection(key, input.payload);
    });
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");
    const uom = await screen.findByRole("combobox", { name: "Unit of measure (UOM)" });
    await user.selectOptions(uom, squareMetre.id);
    const overview = screen.getByRole("tab", { name: "Overview" });
    overview.focus();
    await user.keyboard("{End}");
    let guard = screen.getByRole("alertdialog", { name: "Save changes before leaving?" });
    await user.click(within(guard).getByRole("button", { name: "Stay here" }));
    await waitFor(() => expect(overview).toHaveFocus());
    expect(overview).toHaveAttribute("aria-selected", "true");
    expect(uom).toHaveValue(squareMetre.id);

    await user.click(screen.getByRole("tab", { name: "Design" }));
    guard = screen.getByRole("alertdialog", { name: "Save changes before leaving?" });
    await user.click(within(guard).getByRole("button", { name: "Discard changes" }));
    expect(screen.getByRole("tabpanel", { name: "Design" })).toBeVisible();
    expect(knowledgeApi.updateKnowledgeSection).not.toHaveBeenCalled();

    await user.click(overview);
    await user.selectOptions(await screen.findByRole("combobox", { name: "Unit of measure (UOM)" }), squareMetre.id);
    await user.selectOptions(screen.getByRole("combobox", { name: "Configuration section" }), "basket-closure-priority");
    guard = screen.getByRole("alertdialog", { name: "Save changes before leaving?" });
    await user.click(within(guard).getByRole("button", { name: "Save changes" }));
    expect(await screen.findByRole("tabpanel", { name: "Basket closure priority" })).toBeVisible();
    expect(knowledgeApi.updateKnowledgeSection).toHaveBeenCalledExactlyOnceWith("line-1", "revision-1", "overview", expect.objectContaining({
      payload: { uomId: squareMetre.id }
    }));
    expect(screen.getByRole("button", { name: "Save closure priority" })).toBeDisabled();
  });

  it("edits a reusable Surface from Overview without replacing the pending Main Line selection", async () => {
    const user = userEvent.setup();
    let currentSurface = wallSurface;
    const overview = { uomId: squareFoot.id, surfaceIds: [wallSurface.id], hiddenCompatibility: { keep: true } };
    vi.mocked(knowledgeApi.listKnowledgeMasters).mockImplementation(async (type) => ({
      items: type === "surfaces" ? [currentSurface] : type === "uoms" ? [squareFoot, squareMetre] : [],
      pagination: page
    }));
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_line, _revision, key) => section(key, key === "overview" ? overview : {}));
    vi.mocked(knowledgeApi.updateKnowledgeSurface).mockImplementation(async (_id, input) => {
      currentSurface = { ...currentSurface, ...input, version: 2 };
      return { ...currentSurface, masterType: "surfaces" };
    });
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockImplementation(async (_line, _revision, key, input) => ({ ...section(key, input.payload, 2), aggregateVersion: 2 }));
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    await user.selectOptions(await screen.findByRole("combobox", { name: "Unit of measure (UOM)" }), squareMetre.id);
    await user.click(await screen.findByRole("button", { name: "Edit reusable surface Wall" }));
    const editor = screen.getByRole("dialog", { name: "Edit Surface" });
    expect(within(editor).getByText("Changes update this reusable Surface wherever it is used.")).toBeVisible();
    await user.clear(within(editor).getByRole("textbox", { name: "Surface name" }));
    await user.type(within(editor).getByRole("textbox", { name: "Surface name" }), "Shared wall");
    await user.click(within(editor).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(knowledgeApi.updateKnowledgeSurface).toHaveBeenCalledWith(wallSurface.id, {
      name: "Shared wall", description: null, expectedVersion: wallSurface.version
    }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Edit Surface" })).not.toBeInTheDocument());
    expect(await screen.findByRole("button", { name: "Edit reusable surface Shared wall" })).toBeVisible();
    expect(knowledgeApi.updateKnowledgeSection).not.toHaveBeenCalled();
    expect(screen.getByRole("combobox", { name: "Unit of measure (UOM)" })).toHaveValue(squareMetre.id);
    await user.click(screen.getByRole("button", { name: "Save Overview" }));
    await waitFor(() => expect(knowledgeApi.updateKnowledgeSection).toHaveBeenCalledWith("line-1", "revision-1", "overview", expect.objectContaining({
      payload: { ...overview, uomId: squareMetre.id }
    })));
  });

  it.each([true, false])("gates Overview reusable Surface editing by update permission (allowed=%s)", async (canUpdate) => {
    vi.mocked(authorization.hasFrontendPermission).mockImplementation((_auth, permission) =>
      permission === "ai_estimator_knowledge.configuration.create" ? false : permission === "ai_estimator_knowledge.configuration.update" ? canUpdate : true
    );
    vi.mocked(knowledgeApi.listKnowledgeMasters).mockImplementation(async (type) => ({ items: type === "surfaces" ? [wallSurface] : [], pagination: page }));
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_line, _revision, key) => section(key, key === "overview" ? { surfaceIds: [wallSurface.id] } : {}));
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");
    await screen.findByRole("button", { name: "Applicable surfaces" });
    if (canUpdate) expect(await screen.findByRole("button", { name: "Edit reusable surface Wall" })).toBeVisible();
    else expect(screen.queryByRole("button", { name: "Edit reusable surface Wall" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add Surface" })).not.toBeInTheDocument();
    expect(knowledgeApi.updateKnowledgeSurface).not.toHaveBeenCalled();
  });

  it.each(["masters", "relationships"] as const)("hides cached %s names in the summary after access is denied", async (catalog) => {
    const target = { ...item, id: "related-line", mainLineId: "related-line", mainLineName: "Protected ceiling light", subBasketId: null };
    vi.mocked(knowledgeApi.listKnowledgeMasters).mockImplementation(async (type) => ({
      items: type === "uoms" ? [squareFoot] : [], pagination: { ...page, total: type === "uoms" ? 1 : 0 }
    }));
    vi.mocked(knowledgeApi.listKnowledgeItems).mockResolvedValue({ items: [target], pagination: { ...page, total: 1 } });
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_id, _revision, key) => section(key,
      key === "overview" ? { uomId: squareFoot.id } : key === "recommendations" ? { budgetAlterations: [{
        id: "rule", trigger: "added", action: "add", requirement: "must", targetType: "catalog",
        targetBasketId: target.basketId, targetMainLineId: target.mainLineId, active: true
      }] } : {}));
    const { queryClient } = renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");
    const summary = await screen.findByRole("region", { name: "Quick summary" });
    await waitFor(() => expect(summary).toHaveTextContent("Protected ceiling light"));
    expect(summary).toHaveTextContent("Square foot");
    const denial = new ApiError(403, "FORBIDDEN", "Catalog access denied");
    if (catalog === "masters") vi.mocked(knowledgeApi.listKnowledgeMasters).mockRejectedValue(denial);
    else vi.mocked(knowledgeApi.listKnowledgeItems).mockRejectedValue(denial);
    await act(async () => { await queryClient.refetchQueries({ queryKey: catalog === "masters"
      ? knowledgeQueryKeys.masterCatalog("uoms") : [...knowledgeQueryKeys.itemLists(), "relationship-catalog"] }); });
    await waitFor(() => expect(summary).not.toHaveTextContent(catalog === "masters" ? "Square foot" : "Protected ceiling light"));
    expect(summary).toHaveTextContent("access unavailable");
    expect(summary).toHaveTextContent(catalog === "masters" ? "Protected ceiling light" : "Square foot");
    expect(knowledgeApi.getKnowledgeItem).not.toHaveBeenCalledWith(target.mainLineId);
  });

  it("has no automated accessibility violations on the populated index", async () => {
    vi.mocked(knowledgeApi.listKnowledgeBaskets).mockResolvedValue({ items: [{ id: "basket-1", name: "Carpentry", description: null, displayOrder: 0, status: "active", version: 1, createdById: "super-admin-1", updatedById: "super-admin-1", createdAt: item.createdAt, updatedAt: item.updatedAt }], pagination: { ...page, total: 1 } });
    vi.mocked(knowledgeApi.listKnowledgeItems).mockResolvedValue({ items: [item], pagination: { ...page, limit: 20, total: 1 } });
    renderRoute(<KnowledgeBaseIndexPage />, "/admin/configuration/estimation", "/admin/configuration/estimation");

    await screen.findByRole("heading", { name: "Carpentry" });
    await expectNoAutomatedAccessibilityViolations();
  });

  it("has no automated accessibility violations on reusable values", async () => {
    vi.mocked(knowledgeApi.listKnowledgeMasters).mockResolvedValue({ items: [{ id: "uom-1", masterType: "uoms", code: "SQFT", name: "Square foot", description: null, displayOrder: 0, status: "active", decimalScale: 2, version: 1, createdById: "super-admin-1", updatedById: "super-admin-1", createdAt: item.createdAt, updatedAt: item.updatedAt }], pagination: { ...page, total: 1 } });
    renderRoute(<KnowledgeReusableValuesPage />, "/admin/configuration/estimation/reusable-values", "/admin/configuration/estimation/reusable-values");

    await screen.findAllByText("Square foot");
    await expectNoAutomatedAccessibilityViolations();
  });

  it("has no automated accessibility violations on the editable workspace", async () => {
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    await screen.findByRole("heading", { name: "UOM" });
    expect(screen.queryByText(/by super-admin-1/u)).not.toBeInTheDocument();
    await expectNoAutomatedAccessibilityViolations();
  });

  it("renders one Main Line identity, backend-owned workspace status, and main-before-history structure", async () => {
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    await screen.findByRole("heading", { name: "UOM" });
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Wall panelling", level: 1 })).toBeVisible();
    expect(screen.getByRole("button", { name: "Back to Main Baskets" })).toBeVisible();
    expect(screen.getByText("Main Basket · Carpentry")).toBeVisible();

    const status = screen.getByRole("region", { name: "Workspace status" });
    expect(within(status).getByText("Configuration completeness")).toBeVisible();
    expect(within(status).getByText("50%")).toBeVisible();
    /* Completeness is the only status here. Revision numbers and activation
       readiness belong to the section header and the activation dialog. */
    expect(status).not.toHaveTextContent(/revision/iu);
    expect(status).not.toHaveTextContent(/Ready|Blocked|Archived|Inactive/u);

    const pageActions = screen.getByRole("group", { name: "Page actions" });
    expect(within(pageActions).queryByRole("button", { name: /^Save /u })).not.toBeInTheDocument();
    const main = document.querySelector(".knowledge-workspace-main");
    const history = document.querySelector(".knowledge-workspace-history-rail");
    expect(main).not.toBeNull();
    expect(history).not.toBeNull();
    expect(main!.compareDocumentPosition(history!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("lets a Super Admin rename the Main Line from the workspace header", async () => {
    const user = userEvent.setup();
    const renamed = {
      ...item,
      mainLineName: "TV Console",
      version: item.version + 1,
      updatedAt: "2026-09-19T12:00:00.000Z"
    };
    vi.mocked(knowledgeApi.getKnowledgeItem)
      .mockResolvedValueOnce(item)
      .mockResolvedValue(renamed);
    vi.mocked(knowledgeApi.updateKnowledgeMainLine).mockResolvedValue(renamed);
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    const editButton = await screen.findByRole("button", { name: "Edit Main Line" });
    expect(editButton).toHaveClass("knowledge-main-line-edit");
    await user.click(editButton);
    const dialog = screen.getByRole("dialog", { name: "Edit Main Line" });
    const name = within(dialog).getByRole("textbox", { name: "Main Line name" });
    expect(name).toHaveValue("Wall panelling");
    await user.clear(name);
    await user.type(name, "TV Console");
    await user.click(within(dialog).getByRole("button", { name: "Save Main Line" }));

    await waitFor(() => expect(knowledgeApi.updateKnowledgeMainLine).toHaveBeenCalledWith("line-1", {
      expectedVersion: item.version,
      name: "TV Console"
    }));
    expect(await screen.findByRole("heading", { name: "TV Console", level: 1 })).toBeVisible();
    expect(screen.queryByRole("dialog", { name: "Edit Main Line" })).not.toBeInTheDocument();
    expect(screen.getByText("Main Line renamed to “TV Console”.")).toBeInTheDocument();
  });

  it("keeps cached workspace data visible when an inline catalog refresh fails and retries in place", async () => {
    const user = userEvent.setup();
    const linkedChild = {
      mainLineId: "lights-line",
      mainLineName: "Functional Lights Supply",
      basketId: "basket-lights",
      basketName: "Electrical",
      subBasketId: "sub-lights",
      subBasketName: "Functional Lights",
      status: "draft" as const,
      revisionId: "revision-lights",
      revisionStatus: "draft" as const,
      rules: [{
        id: "rule-lights",
        trigger: "removed" as const,
        action: "remove" as const,
        requirement: "must" as const,
        reason: "Remove false ceiling lights with the ceiling",
        active: true
      }]
    };
    const source = { ...item, itemType: "temporary" as const, linkedMainLines: [linkedChild] };
    const renamedChild = {
      ...item,
      id: linkedChild.mainLineId,
      mainLineId: linkedChild.mainLineId,
      mainLineName: "False Ceiling Lights",
      basketId: linkedChild.basketId,
      basketName: linkedChild.basketName,
      subBasketId: linkedChild.subBasketId,
      subBasketName: linkedChild.subBasketName,
      version: 2
    };
    const refreshedSource = {
      ...source,
      linkedMainLines: [{ ...linkedChild, mainLineName: "Current False Ceiling Lights" }]
    };
    let sourceReads = 0;
    vi.mocked(knowledgeApi.getKnowledgeItem).mockImplementation(async (mainLineId) => {
      if (mainLineId !== source.mainLineId) return renamedChild;
      sourceReads += 1;
      if (sourceReads === 1) return source;
      if (sourceReads === 2) {
        throw new ApiError(503, "UPSTREAM_UNAVAILABLE", "Item detail refresh unavailable.");
      }
      return refreshedSource;
    });
    const { queryClient } = renderRoute(
      <KnowledgeItemWorkspacePage />,
      "/admin/configuration/estimation/items/line-1",
      "/admin/configuration/estimation/items/:itemId"
    );

    expect(await screen.findByRole("link", { name: "Functional Lights Supply" })).toBeVisible();
    act(() => commitKnowledgeMainLineMutation(queryClient, renamedChild));
    expect(await screen.findByRole("link", { name: "False Ceiling Lights" })).toBeVisible();

    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: knowledgeQueryKeys.items() });
    });

    const warning = await screen.findByRole("status", { name: "Item refresh warning" });
    expect(warning).toHaveTextContent("Latest item details unavailable");
    expect(warning).toHaveTextContent("showing the last available item details");
    expect(screen.getByRole("heading", { name: "Wall panelling", level: 1 })).toBeVisible();
    expect(screen.getByRole("link", { name: "False Ceiling Lights" })).toBeVisible();
    expect(screen.queryByText("Item detail refresh unavailable.")).not.toBeInTheDocument();
    await expectNoAutomatedAccessibilityViolations();

    await user.click(within(warning).getByRole("button", { name: "Retry" }));

    expect(await screen.findByRole("link", { name: "Current False Ceiling Lights" })).toBeVisible();
    await waitFor(() => expect(screen.queryByRole("status", { name: "Item refresh warning" })).not.toBeInTheDocument());
    expect(sourceReads).toBe(3);
  });

  it.each([
    { status: 401, code: "UNAUTHORIZED" },
    { status: 403, code: "FORBIDDEN" },
    { status: 404, code: "NOT_FOUND" }
  ])("removes cached editable workspace data after a terminal $status refetch", async ({ status, code }) => {
    let reads = 0;
    vi.mocked(knowledgeApi.getKnowledgeItem).mockImplementation(async () => {
      reads += 1;
      if (reads === 1) return item;
      throw new ApiError(status, code, "Sensitive server detail");
    });
    const { queryClient } = renderRoute(
      <KnowledgeItemWorkspacePage />,
      "/admin/configuration/estimation/items/line-1",
      "/admin/configuration/estimation/items/:itemId"
    );

    expect(await screen.findByRole("heading", { name: "Wall panelling", level: 1 })).toBeVisible();
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: knowledgeQueryKeys.item("line-1") });
    });

    expect(await screen.findByText("This estimation item is unavailable.")).toBeVisible();
    expect(screen.queryByText("Sensitive server detail")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Wall panelling", level: 1 })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit Main Line" })).not.toBeInTheDocument();
    expect(screen.queryByRole("status", { name: "Item refresh warning" })).not.toBeInTheDocument();
  });

  it("shows the terminal item error only when no cached workspace is available", async () => {
    vi.mocked(knowledgeApi.getKnowledgeItem).mockRejectedValue(
      new ApiError(503, "UPSTREAM_UNAVAILABLE", "Item workspace unavailable.")
    );

    renderRoute(
      <KnowledgeItemWorkspacePage />,
      "/admin/configuration/estimation/items/line-1",
      "/admin/configuration/estimation/items/:itemId"
    );

    expect(await screen.findByText("Item workspace unavailable.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Wall panelling", level: 1 })).not.toBeInTheDocument();
    expect(screen.queryByRole("status", { name: "Item refresh warning" })).not.toBeInTheDocument();
  });

  it("shows a terminal empty state with no Save when the item has no revision", async () => {
    vi.mocked(knowledgeApi.getKnowledgeItem).mockResolvedValue({
      ...item,
      activeRevisionId: null,
      draftRevisionId: null,
      activeRevision: null,
      draftRevision: null
    });
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    expect(await screen.findByText("This item has no revision to display.")).toBeVisible();
    expect(screen.queryByRole("button", { name: /^Save /u })).not.toBeInTheDocument();
    expect(screen.queryByText("Loading Overview…")).not.toBeInTheDocument();
    expect(screen.queryByText("Active history is read-only")).not.toBeInTheDocument();
    expect(screen.queryByText(/active revision remains available/u)).not.toBeInTheDocument();
    expect(knowledgeApi.getKnowledgeSection).not.toHaveBeenCalled();
    await expectNoAutomatedAccessibilityViolations();
  });

  it("keeps hidden-section backend blockers visible in activation status and review", async () => {
    const user = userEvent.setup();
    const blocker = { code: "EXECUTION_REQUIRED", sectionKey: "execution" as const, message: "Execution steps are required.", blocking: true };
    vi.mocked(knowledgeApi.getKnowledgeItem).mockResolvedValue({
      ...item,
      blockers: [blocker, { ...blocker, code: "UOM_REQUIRED", sectionKey: "overview", message: "UOM is required." }],
      warnings: [{ ...blocker, code: "QUALITY_RECOMMENDED", sectionKey: "quality", message: "Quality is recommended.", blocking: false }],
      allowedActions: ["update_section", "review_and_activate", "create_revision", "duplicate", "deactivate", "archive"]
    });
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    await screen.findByRole("heading", { name: "UOM" });
    const actions = screen.getByRole("group", { name: "Page actions" });
    expect(within(actions).getAllByRole("button")).toEqual([
      within(actions).getByRole("button", { name: "Client view" }),
      within(actions).getByRole("button", { name: "Review activation" }),
      within(actions).getByRole("button", { name: "Create revision" }),
      within(actions).getByRole("button", { name: "Duplicate" }),
      within(actions).getByRole("button", { name: "Deactivate" }),
      within(actions).getByRole("button", { name: "Delete" })
    ]);
    expect(screen.queryByRole("button", { name: "Review and activate" })).not.toBeInTheDocument();
    expect(within(actions).getByRole("button", { name: "Review activation" })).toHaveClass("ui-button--secondary");
    await user.click(within(actions).getByRole("button", { name: "Review activation" }));
    const activationReview = screen.getByRole("alertdialog", { name: "Activate this revision?" });
    expect(within(activationReview).getByText("Execution steps are required.")).toBeVisible();
    expect(within(activationReview).getByRole("button", { name: "Activate revision" })).toBeDisabled();
    await expectNoAutomatedAccessibilityViolations();
  });

  it("shows warning-only readiness without inventing an activation blocker", async () => {
    const warning = { code: "QUALITY_RECOMMENDED", sectionKey: "quality" as const, message: "Quality is recommended.", blocking: false };
    vi.mocked(knowledgeApi.getKnowledgeItem).mockResolvedValue({
      ...item,
      blockers: [],
      warnings: [warning, { ...warning, code: "EXECUTION_RECOMMENDED", sectionKey: "execution" }]
    });
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    /* Warnings do not block, so the action still reads as a plain activation. */
    expect(await screen.findByRole("button", { name: "Review and activate" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Review activation" })).not.toBeInTheDocument();
  });

  it("requires both frontend permission and backend allowed actions for workspace mutations", async () => {
    vi.mocked(authorization.hasFrontendPermission).mockImplementation((_authorization, permission) =>
      permission === "ai_estimator_knowledge.configuration.create"
    );
    vi.mocked(knowledgeApi.getKnowledgeItem).mockResolvedValue({
      ...item,
      allowedActions: ["update_section", "review_and_activate", "duplicate", "archive"]
    });
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    await screen.findByRole("heading", { name: "UOM" });
    expect(screen.queryByRole("button", { name: "Review and activate" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit Main Line" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Duplicate" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Save Overview" })).not.toBeInTheDocument();
    expect(screen.getAllByText("Read-only revision")[0]).toBeVisible();
  });

  it("keeps revision-history loading local and retries a failed history request", async () => {
    const user = userEvent.setup();
    let historyReads = 0;
    vi.mocked(knowledgeApi.getKnowledgeHistory).mockImplementation(async () => {
      historyReads += 1;
      if (historyReads === 1) {
        throw new ApiError(503, "UPSTREAM_UNAVAILABLE", "Revision history is temporarily unavailable.");
      }
      return { items: [revision], pagination: { ...page, total: 1 } };
    });
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    expect(await screen.findByRole("heading", { name: "UOM" })).toBeVisible();
    const history = screen.getByRole("region", { name: "Revision history" });
    expect(within(history).getByRole("alert")).toHaveTextContent("Revision history is temporarily unavailable.");
    await expectNoAutomatedAccessibilityViolations();
    await user.click(within(history).getByRole("button", { name: "Try again" }));

    expect(await within(history).findByText("Revision 1")).toBeVisible();
    expect(historyReads).toBe(2);
    expect(within(history).queryByText("Revision history is temporarily unavailable.")).not.toBeInTheDocument();
  });

  it("shows Revision history loading without replacing the editable workspace", async () => {
    let resolveHistory!: (history: Awaited<ReturnType<typeof knowledgeApi.getKnowledgeHistory>>) => void;
    vi.mocked(knowledgeApi.getKnowledgeHistory).mockImplementation(() => new Promise((resolve) => {
      resolveHistory = resolve;
    }));
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    expect(await screen.findByRole("heading", { name: "UOM" })).toBeVisible();
    expect(screen.getByRole("status", { name: "Revision history status" })).toHaveTextContent("Loading revision history…");
    await expectNoAutomatedAccessibilityViolations();
    resolveHistory({ items: [revision], pagination: { ...page, total: 1 } });
    expect(await screen.findByText("Revision 1")).toBeVisible();
  });

  it("renders an explicit empty Revision history state", async () => {
    vi.mocked(knowledgeApi.getKnowledgeHistory).mockResolvedValue({ items: [], pagination: page });
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    const history = await screen.findByRole("region", { name: "Revision history" });
    expect(within(history).getByText("No revision history is available.")).toBeVisible();
  });

  it("saves shared quality through the unsaved-navigation guard without editing the item revision", async () => {
    const user = userEvent.setup();
    vi.mocked(knowledgeApi.updateKnowledgeBasketQuality).mockImplementation(async (basketId, input) => ({ basketId, basketName: "Carpentry", basketStatus: "active", version: 2, revisionId: "shared-v1", revisionNumber: 1, contentDigest: "shared-digest", parameters: input.parameters, updatedAt: item.updatedAt }));
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");
    await doneFocusedEditing(user);
    await user.click(await screen.findByRole("tab", { name: "Quality Parameter" }));
    await openSavedDetails(user);
    await user.click(await screen.findByRole("button", { name: "Add Parameter" }));
    await user.type(screen.getByRole("textbox", { name: "Question / check" }), "Check the completed finish");
    expect(screen.getByRole("region", { name: "Quality Parameters saved summary" })).not.toHaveTextContent("Check the completed finish");
    await user.selectOptions(screen.getByRole("combobox", { name: "Answer type" }), "boolean");
    await completeQualityControls(user);
    await doneFocusedEditing(user);
    await user.click(screen.getByRole("tab", { name: "Overview" }));
    const guard = screen.getByRole("alertdialog", { name: "Save changes before leaving?" });
    await user.click(within(guard).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(knowledgeApi.updateKnowledgeBasketQuality).toHaveBeenCalledWith("basket-1", expect.objectContaining({ expectedVersion: 1, parameters: [expect.objectContaining({ label: "Check the completed finish" })] })));
    expect(knowledgeApi.updateKnowledgeSection).not.toHaveBeenCalled();
    expect(await screen.findByRole("heading", { name: "UOM" })).toBeVisible();
    expect(screen.getByRole("region", { name: "Quality Parameters saved summary" })).toHaveTextContent("Check the completed finish");
    expect(screen.queryByRole("heading", { name: "Shared quality checklist" })).not.toBeInTheDocument();
  });

  it("retains the shared quality checklist when refresh fails in its own tab and retries there", async () => {
    const user = userEvent.setup();
    const saved = { basketId: "basket-1", basketName: "Carpentry", basketStatus: "active" as const, version: 2, revisionId: "shared-v1", revisionNumber: 1, contentDigest: "shared-digest", parameters: [{ id: "shared-check", type: "text", label: "Saved finish check" }], updatedAt: item.updatedAt };
    vi.mocked(knowledgeApi.getKnowledgeBasketQuality).mockResolvedValue(saved);
    const { queryClient } = renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");
    await doneFocusedEditing(user);
    await user.click(await screen.findByRole("tab", { name: "Quality Parameter" }));
    await openSavedDetails(user);
    await openQualityEditor(user);
    expect(await screen.findByRole("textbox", { name: "Question / check" })).toHaveValue("Saved finish check");
    vi.mocked(knowledgeApi.getKnowledgeBasketQuality).mockRejectedValue(new ApiError(503, "UPSTREAM_UNAVAILABLE", "Shared checklist refresh unavailable."));
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: knowledgeQueryKeys.basketQuality("basket-1") });
    });
    expect(await screen.findByText("The latest shared checklist could not be refreshed.")).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Question / check" })).toHaveValue("Saved finish check");
    expect(screen.getByRole("region", { name: "Quality Parameters saved summary" })).toHaveTextContent("Saved finish check");
    vi.mocked(knowledgeApi.getKnowledgeBasketQuality).mockResolvedValue({ ...saved, version: 3, parameters: [{ ...saved.parameters[0]!, label: "Current shared finish check" }] });
    await doneFocusedEditing(user);
    await user.click(screen.getByRole("button", { name: "Retry refresh" }));
    await openQualityEditor(user);
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Question / check" })).toHaveValue("Current shared finish check"));
    expect(screen.queryByText("The latest shared checklist could not be refreshed.")).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Quality Parameters saved summary" })).toHaveTextContent("Current shared finish check");
  });

  it("retains saved Quality in the summary when a checklist edit fails to save", async () => {
    const user = userEvent.setup();
    vi.mocked(knowledgeApi.getKnowledgeBasketQuality).mockResolvedValue({ basketId: item.basketId, basketName: item.basketName,
      basketStatus: "active", version: 2, revisionId: "shared-v1", revisionNumber: 1, contentDigest: null, updatedAt: null,
      parameters: [{ id: "check", type: "text", label: "Saved finish check" }] });
    vi.mocked(knowledgeApi.updateKnowledgeBasketQuality).mockRejectedValue(new ApiError(503, "UNAVAILABLE", "Checklist save unavailable"));
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");
    await doneFocusedEditing(user);
    await user.click(await screen.findByRole("tab", { name: "Quality Parameter" }));
    await openSavedDetails(user);
    await openQualityEditor(user);
    const question = await screen.findByRole("textbox", { name: "Question / check" });
    await user.clear(question);
    await user.type(question, "Unsaved finish check");
    await completeQualityControls(user);
    await doneFocusedEditing(user);
    await user.click(screen.getByRole("button", { name: "Save shared checklist" }));
    expect(await screen.findByText("Checklist save unavailable")).toBeVisible();
    const summary = screen.getByRole("region", { name: "Quality Parameters saved summary" });
    expect(summary).toHaveTextContent("Saved finish check");
    expect(summary).not.toHaveTextContent("Unsaved finish check");
    await openQualityEditor(user);
    expect(screen.getByRole("textbox", { name: "Question / check" })).toHaveValue("Unsaved finish check");
  });

  it("renders minimal item cards with a linked heading and direct rename and delete actions", async () => {
    const user = userEvent.setup();
    vi.mocked(knowledgeApi.listKnowledgeBaskets).mockResolvedValue({ items: [{ id: "basket-1", name: "Carpentry", description: null, displayOrder: 0, status: "active", version: 1, createdById: "super-admin-1", updatedById: "super-admin-1", createdAt: item.createdAt, updatedAt: item.updatedAt }], pagination: { ...page, total: 1 } });
    vi.mocked(knowledgeApi.listKnowledgeItems).mockResolvedValue({ items: [item], pagination: { ...page, limit: 20, total: 1 } });
    renderRoute(<KnowledgeBaseIndexPage />, "/admin/configuration/estimation", "/admin/configuration/estimation");

    expect(await screen.findByRole("heading", { name: "AI Estimator Knowledge Base" })).toBeVisible();
    expect(await screen.findByRole("heading", { name: "Carpentry" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Carpentry" }));
    expect(screen.getByText("50% complete")).toBeVisible();
    const title = screen.getByRole("link", { name: "Wall panelling" });
    expect(title).toHaveAttribute("href", "/admin/configuration/estimation/items/line-1");
    const card = title.closest("article")!;
    expect(within(card).getAllByRole("heading")).toHaveLength(1);
    expect(within(card).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "50");
    const rename = within(card).getByRole("button", { name: "Edit Main Line name for Wall panelling" });
    const remove = within(card).getByRole("button", { name: "Delete Main Line Wall panelling permanently" });
    const more = within(card).getByRole("button", { name: "More actions for Wall panelling" });
    expect(rename).toHaveClass("knowledge-rename-pen");
    expect(rename.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(within(card).getAllByRole("button")).toEqual([rename, remove, more]);
    expect(card.querySelector("dl")).toBeNull();
    expect(within(card).queryByText("Draft")).not.toBeInTheDocument();
    expect(within(card).queryByText(item.description!)).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Knowledge base isolation notice" })).toBeVisible();
  });

  it("renders reusable values and opens an accessible guided create dialog", async () => {
    const user = userEvent.setup();
    vi.mocked(knowledgeApi.listKnowledgeMasters).mockResolvedValue({ items: [{ id: "uom-1", masterType: "uoms", code: "SQFT", name: "Square foot", description: null, displayOrder: 0, status: "active", decimalScale: 2, version: 1, createdById: "super-admin-1", updatedById: "super-admin-1", createdAt: item.createdAt, updatedAt: item.updatedAt }], pagination: { ...page, total: 1 } });
    renderRoute(<KnowledgeReusableValuesPage />, "/admin/configuration/estimation/reusable-values", "/admin/configuration/estimation/reusable-values");

    expect(await screen.findByRole("heading", { name: "Reusable estimation values" })).toBeVisible();
    expect((await screen.findAllByText("Square foot"))[0]).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Add UOM" }));
    const dialog = screen.getByRole("dialog", { name: "Add UOM" });
    expect(within(dialog).queryByRole("textbox", { name: /code/i })).not.toBeInTheDocument();
    expect(within(dialog).getByRole("combobox", { name: /quantity decimal places/i })).toBeVisible();
  });

  it("opens a reusable-value dialog from the keyboard and restores focus on close", async () => {
    const user = userEvent.setup();
    renderRoute(<KnowledgeReusableValuesPage />, "/admin/configuration/estimation/reusable-values", "/admin/configuration/estimation/reusable-values");
    const opener = await screen.findByRole("button", { name: "Add UOM" });
    opener.focus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("dialog", { name: "Add UOM" })).toBeVisible();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it("shows immutable tax-version history with effective windows", async () => {
    const user = userEvent.setup();
    vi.mocked(knowledgeApi.listKnowledgeMasters).mockImplementation(async (type) => type === "taxes" ? {
      items: [{ id: "tax-1", masterType: "taxes", code: "GST18", name: "GST 18%", description: null, displayOrder: 0, status: "active", taxVersions: [{ id: "tax-version-1", taxRuleId: "tax-1", versionNumber: 1, rateBps: 1800, treatment: "exclusive", applicability: "materials", effectiveFrom: "2026-08-01T00:00:00.000Z", effectiveTo: null, status: "active", version: 1, createdById: "super-admin-1", updatedById: "super-admin-1", createdAt: item.createdAt, updatedAt: item.updatedAt }], version: 1, createdById: "super-admin-1", updatedById: "super-admin-1", createdAt: item.createdAt, updatedAt: item.updatedAt }],
      pagination: { ...page, total: 1 }
    } : { items: [], pagination: page });
    renderRoute(<KnowledgeReusableValuesPage />, "/admin/configuration/estimation/reusable-values", "/admin/configuration/estimation/reusable-values");

    await user.click(await screen.findByRole("tab", { name: "Taxes" }));
    const summary = await screen.findByText("1 immutable tax version");
    await user.click(summary);
    expect(screen.getByText(/Version 1 · 18% · exclusive/u)).toBeVisible();
    expect(screen.getByText(/Open ended/u)).toBeVisible();
  });

  it("offers only active baskets when creating an estimation item", async () => {
    const user = userEvent.setup();
    const basketBase = { description: null, displayOrder: 0, version: 1, createdById: "super-admin-1", updatedById: "super-admin-1", createdAt: item.createdAt, updatedAt: item.updatedAt } as const;
    vi.mocked(knowledgeApi.listKnowledgeBaskets).mockResolvedValue({ items: [{ ...basketBase, id: "basket-active", name: "Carpentry", status: "active" }, { ...basketBase, id: "basket-inactive", name: "Legacy painting", status: "inactive" }], pagination: { ...page, total: 2 } });
    renderRoute(<KnowledgeBaseIndexPage />, "/admin/configuration/estimation", "/admin/configuration/estimation");

    await user.click(await screen.findByRole("button", { name: "Add estimation item" }));
    const dialog = screen.getByRole("dialog", { name: "Add estimation item" });
    expect(within(dialog).getByRole("option", { name: "Carpentry" })).toBeVisible();
    expect(within(dialog).queryByRole("option", { name: "Legacy painting" })).not.toBeInTheDocument();
  });

  it("omits the section-envelope state control from every standalone workspace tab", async () => {
    const user = userEvent.setup();
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    await screen.findByRole("heading", { name: "UOM", level: 2 });
    expect(screen.queryByRole("combobox", { name: "Section state" })).not.toBeInTheDocument();

    for (const sectionName of ["Recommendation & Exclusions", "Quality Parameter"]) {
      await doneFocusedEditing(user);
      await user.click(screen.getByRole("tab", { name: sectionName }));
      await screen.findByRole("heading", { name: sectionName === "Quality Parameter" ? "Quality Parameters" : sectionName, level: 2 });
      expect(screen.queryByRole("combobox", { name: "Section state" })).not.toBeInTheDocument();
    }
  });

  it("saves one independent Draft section with the loaded applicability and exact CAS versions", async () => {
    const user = userEvent.setup();
    const hiddenPayload = {
      description: "Stored description",
      uomId: squareFoot.id,
      priorityId: "priority-hidden",
      modeIds: ["mode-hidden"],
      surfaceIds: ["surface-hidden"],
      sectionApplicability: [{ id: "rule-hidden", sectionKey: "pricing", applicability: "configured" }],
      unknownCompatibilityValue: { preserve: true }
    } as const;
    let loaded = { ...section("overview", hiddenPayload), applicability: "not_applicable" as const };
    const saved = { ...mutationSection("overview", { ...hiddenPayload, uomId: squareMetre.id }, 3), applicability: "not_applicable" as const };
    vi.mocked(knowledgeApi.listKnowledgeMasters).mockImplementation(async (type) => ({
      items: type === "uoms" ? [squareFoot, squareMetre] : [],
      pagination: { ...page, total: type === "uoms" ? 2 : 0 }
    }));
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_lineId, _revisionId, sectionKey) =>
      sectionKey === "overview" ? loaded : section(sectionKey)
    );
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockImplementation(async () => { loaded = saved; return saved; });
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    const uom = await screen.findByRole("combobox", { name: "Unit of measure (UOM)" });
    expect(screen.queryByRole("combobox", { name: "Section state" })).not.toBeInTheDocument();
    await user.selectOptions(uom, squareMetre.id);
    await user.click(screen.getByRole("button", { name: "Save Overview" }));
    await waitFor(() => expect(knowledgeApi.updateKnowledgeSection).toHaveBeenCalledWith("line-1", "revision-1", "overview", {
      expectedVersion: 2,
      expectedAggregateVersion: 4,
      applicability: "not_applicable",
      payload: { ...hiddenPayload, uomId: squareMetre.id }
    }));
    await waitFor(() => expect(screen.getByRole("region", { name: "Overview saved summary" })).toHaveTextContent("Square metre"));
    expect(screen.getByRole("region", { name: "Overview saved summary" })).not.toHaveTextContent("Square foot");
  });

  it("saves room applicability across a failed save, reopens it, and clears it while preserving closure priority", async () => {
    const user = userEvent.setup();
    const otherFields = { closurePriority: "P2", uomId: squareFoot.id, showByDefault: true };
    let loaded = section("overview", otherFields);
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_line, _revision, key) =>
      key === "overview" ? loaded : section(key));
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockRejectedValueOnce(new Error("Room save failed"))
      .mockImplementation(async (_line, _revision, key, input) => {
        const saved = mutationSection(key, input.payload, loaded.version + 1);
        loaded = saved;
        return saved;
      });
    const path = "/admin/configuration/estimation/items/line-1";
    const route = "/admin/configuration/estimation/items/:itemId";
    const view = renderRoute(<KnowledgeItemWorkspacePage />, path, route);
    const picker = await screen.findByRole("button", { name: "Applicable rooms / places" });
    expect(picker).toHaveTextContent("All rooms and places");
    await user.click(picker);
    await user.click(screen.getByRole("checkbox", { name: "Bedroom" }));
    await user.click(screen.getByRole("checkbox", { name: "Living & Dining" }));
    await user.keyboard("{Escape}");
    expect(picker).toHaveFocus();
    expect(picker).toHaveTextContent("Bedroom, Living & Dining");
    await user.click(screen.getByRole("button", { name: "Save Overview" }));
    await screen.findByText("Room save failed");
    expect(picker).toHaveTextContent("Bedroom, Living & Dining");
    await user.click(screen.getByRole("button", { name: "Save Overview" }));
    await waitFor(() => expect(loaded.payload).toEqual({ ...otherFields, applicableRoomCategories: ["bedroom", "living"] }));
    view.unmount();
    view.queryClient.clear();
    renderRoute(<KnowledgeItemWorkspacePage />, path, route);
    const reopened = await screen.findByRole("button", { name: "Applicable rooms / places" });
    expect(reopened).toHaveTextContent("Bedroom, Living & Dining");
    await user.click(reopened);
    await user.click(screen.getByRole("checkbox", { name: "Living & Dining", checked: true }));
    await user.click(screen.getByRole("checkbox", { name: "Bedroom", checked: true }));
    await user.click(screen.getByRole("button", { name: "Save Overview" }));
    await waitFor(() => expect(loaded.payload).toEqual({ ...otherFields, applicableRoomCategories: [] }));
    expect(reopened).toHaveTextContent("All rooms and places");
  });

  it.each([
    ["main_line", false], ["main_line", true], ["temporary", false], ["temporary", true]
  ] as const)("saves and reopens the %s default-display setting from %s without replacing other Overview fields", async (itemType, initial) => {
    const user = userEvent.setup();
    const otherFields = { uomId: squareFoot.id, clientVisible: false, applicableTiers: ["premium"], surfaceIds: [wallSurface.id] };
    let loaded = section("overview", { ...otherFields, showByDefault: initial });
    vi.mocked(knowledgeApi.getKnowledgeItem).mockResolvedValue({ ...item, itemType });
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_line, _revision, key) =>
      key === "overview" ? loaded : section(key));
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockImplementation(async (_line, _revision, key, input) => {
      const saved = mutationSection(key, input.payload, loaded.version + 1);
      loaded = saved;
      return saved;
    });
    const path = "/admin/configuration/estimation/items/line-1";
    const route = "/admin/configuration/estimation/items/:itemId";
    const view = renderRoute(<KnowledgeItemWorkspacePage />, path, route);
    const group = await screen.findByRole("radiogroup", { name: "Show this Main Line by default?" });
    expect(within(group).getByRole("radio", { name: initial ? "Yes" : "No" })).toBeChecked();
    expect(knowledgeApi.updateKnowledgeSection).not.toHaveBeenCalled();
    await user.click(within(group).getByRole("radio", { name: initial ? "No" : "Yes" }));
    await user.click(screen.getByRole("button", { name: "Save Overview" }));
    await waitFor(() => expect(knowledgeApi.updateKnowledgeSection).toHaveBeenCalledExactlyOnceWith("line-1", "revision-1", "overview", {
      expectedVersion: 2, expectedAggregateVersion: 4, applicability: "configured",
      payload: { ...otherFields, showByDefault: !initial }
    }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save Overview" })).toBeDisabled());
    view.unmount();
    view.queryClient.clear();
    renderRoute(<KnowledgeItemWorkspacePage />, path, route);
    const reopened = await screen.findByRole("radiogroup", { name: "Show this Main Line by default?" });
    expect(within(reopened).getByRole("radio", { name: initial ? "No" : "Yes" })).toBeChecked();
    expect(loaded.payload).toEqual({ ...otherFields, showByDefault: !initial });
  });

  it("keeps exactly one contextual Overview Save across clean, dirty, and saving states", async () => {
    const user = userEvent.setup();
    let resolveSave!: (saved: KnowledgeSectionMutationEnvelope<KnowledgeJsonObject>) => void;
    vi.mocked(knowledgeApi.listKnowledgeMasters).mockImplementation(async (type) => ({
      items: type === "uoms" ? [squareFoot, squareMetre] : [],
      pagination: { ...page, total: type === "uoms" ? 2 : 0 }
    }));
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_lineId, _revisionId, sectionKey) =>
      section(sectionKey, sectionKey === "overview" ? { uomId: squareFoot.id } : {})
    );
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockImplementation(() => new Promise((resolve) => {
      resolveSave = resolve;
    }));
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    const uom = await screen.findByRole("combobox", { name: "Unit of measure (UOM)" });
    expect(screen.getAllByRole("button", { name: "Save Overview" })).toHaveLength(1);
    expect(screen.getByLabelText("Overview commands")).toHaveTextContent("Version 2");
    expect(screen.getByLabelText("Overview commands")).not.toHaveTextContent("Section version");
    expect(screen.getByRole("button", { name: "Save Overview" })).toBeDisabled();
    expect(screen.getByText("All changes saved")).toBeVisible();

    await user.selectOptions(uom, squareMetre.id);
    expect(screen.getByRole("button", { name: "Save Overview" })).toBeEnabled();
    expect(screen.getByText("Unsaved changes")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Save Overview" }));
    expect(await screen.findByRole("button", { name: "Saving Overview…" })).toHaveAttribute("aria-busy", "true");
    expect(screen.getAllByRole("button", { name: "Saving Overview…" })).toHaveLength(1);
    expect(uom).toBeDisabled();
    expect(screen.getByRole("button", { name: "Applicable surfaces" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Add Surface" })).toBeDisabled();

    resolveSave(mutationSection("overview", { uomId: squareMetre.id }, 3, 5));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save Overview" })).toBeDisabled());
    expect(screen.getByText("All changes saved")).toBeVisible();
  });

  it("retains dirty Overview values and exposes retry after a failed contextual save", async () => {
    const user = userEvent.setup();
    vi.mocked(knowledgeApi.listKnowledgeMasters).mockImplementation(async (type) => ({
      items: type === "uoms" ? [squareFoot, squareMetre] : [],
      pagination: { ...page, total: type === "uoms" ? 2 : 0 }
    }));
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_lineId, _revisionId, sectionKey) =>
      section(sectionKey, sectionKey === "overview" ? { uomId: squareFoot.id } : {})
    );
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockRejectedValue(
      new ApiError(503, "UPSTREAM_UNAVAILABLE", "Save service unavailable.")
    );
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    const uom = await screen.findByRole("combobox", { name: "Unit of measure (UOM)" });
    await user.selectOptions(uom, squareMetre.id);
    await user.click(screen.getByRole("button", { name: "Save Overview" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Save service unavailable.");
    expect(screen.getByText("Save failed. Review the message below and try again.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Save Overview" })).toBeEnabled();
    expect(uom).toHaveValue(squareMetre.id);
    expect(screen.getByRole("region", { name: "Overview saved summary" })).toHaveTextContent("Square foot");
    expect(screen.getByRole("region", { name: "Overview saved summary" })).not.toHaveTextContent("Square metre");
  });

  it("retains local section input after a CAS conflict and never replays automatically", async () => {
    const user = userEvent.setup();
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockRejectedValue(new ApiError(409, "VERSION_CONFLICT", "Changed elsewhere."));
    vi.mocked(knowledgeApi.listKnowledgeMasters).mockImplementation(async (type) => ({
      items: type === "uoms" ? [squareFoot, squareMetre] : [],
      pagination: { ...page, total: type === "uoms" ? 2 : 0 }
    }));
    let overviewReads = 0;
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_lineId, _revisionId, sectionKey) => {
      if (sectionKey !== "overview") return section(sectionKey);
      overviewReads += 1;
      return overviewReads === 1
        ? section("overview", { description: "Stored", uomId: squareFoot.id }, 2)
        : section("overview", { description: "Latest stored", uomId: squareFoot.id }, 3);
    });
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    const uom = await screen.findByRole("combobox", { name: "Unit of measure (UOM)" });
    await user.selectOptions(uom, squareMetre.id);
    await user.click(screen.getByRole("button", { name: "Save Overview" }));
    expect(await screen.findByRole("alertdialog", { name: "This section changed elsewhere" })).toBeVisible();
    expect(uom).toHaveValue(squareMetre.id);
    expect(knowledgeApi.updateKnowledgeSection).toHaveBeenCalledTimes(1);
    expect(knowledgeApi.getKnowledgeItem).toHaveBeenCalledTimes(2);
  });

  it("reviews an Overview conflict with resolved labels and no compatibility IDs or raw JSON", async () => {
    const user = userEvent.setup();
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockRejectedValue(new ApiError(409, "VERSION_CONFLICT", "Changed elsewhere."));
    vi.mocked(knowledgeApi.listKnowledgeMasters).mockImplementation(async (type) => ({
      items: type === "uoms" ? [squareFoot, squareMetre] : type === "surfaces" ? [wallSurface] : [],
      pagination: { ...page, total: type === "uoms" ? 2 : type === "surfaces" ? 1 : 0 }
    }));
    let overviewReads = 0;
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_lineId, _revisionId, sectionKey) => {
      if (sectionKey !== "overview") return section(sectionKey);
      overviewReads += 1;
      return overviewReads === 1
        ? section("overview", { uomId: squareFoot.id }, 2)
        : section("overview", {
            uomId: squareFoot.id,
            surfaceIds: [wallSurface.id, "private-surface-id"],
            priorityId: "private-priority-id",
            unknownCompatibilityValue: { privateId: "private-compatibility-id" }
          }, 3);
    });
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    const uom = await screen.findByRole("combobox", { name: "Unit of measure (UOM)" });
    await user.selectOptions(uom, squareMetre.id);
    await user.click(screen.getByRole("button", { name: "Save Overview" }));
    const dialog = await screen.findByRole("alertdialog", { name: "This section changed elsewhere" });
    await user.click(within(dialog).getByRole("button", { name: "Review server version" }));

    const review = screen.getByRole("region", { name: "Latest Overview server version" });
    expect(review).toHaveTextContent("Local version 2 · Latest server version 3");
    expect(review).toHaveTextContent("Unit of measure (UOM)");
    expect(review).toHaveTextContent("Square foot");
    expect(review).toHaveTextContent("Wall, Unavailable value");
    expect(review).not.toHaveTextContent("private-surface-id");
    expect(review).not.toHaveTextContent("private-priority-id");
    expect(review).not.toHaveTextContent("private-compatibility-id");
    expect(review.querySelector("pre")).toBeNull();
    expect(uom).toHaveValue(squareMetre.id);
    await expectNoAutomatedAccessibilityViolations();
  });

  it("rebases only edited Overview fields onto the latest payload after a conflict", async () => {
    const user = userEvent.setup();
    const initialPayload = {
      description: "Initial hidden description",
      uomId: squareFoot.id,
      surfaceIds: ["surface-initial"],
      priorityId: "priority-initial",
      modeIds: ["mode-initial"],
      sectionApplicability: [{ id: "rule-initial", sectionKey: "pricing" }],
      unknownCompatibilityValue: { source: "initial" }
    } as const;
    const latestPayload = {
      description: "Latest hidden description",
      uomId: squareFoot.id,
      surfaceIds: ["surface-concurrent"],
      priorityId: "priority-concurrent",
      modeIds: ["mode-concurrent"],
      sectionApplicability: [{ id: "rule-concurrent", sectionKey: "quality" }],
      unknownCompatibilityValue: { source: "concurrent" }
    } as const;
    vi.mocked(knowledgeApi.listKnowledgeMasters).mockImplementation(async (type) => ({
      items: type === "uoms" ? [squareFoot, squareMetre] : [],
      pagination: { ...page, total: type === "uoms" ? 2 : 0 }
    }));
    let overviewReads = 0;
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_lineId, _revisionId, sectionKey) => {
      if (sectionKey !== "overview") return section(sectionKey);
      overviewReads += 1;
      return overviewReads === 1
        ? section("overview", initialPayload, 2)
        : { ...section("overview", latestPayload, 3), applicability: "not_applicable" as const };
    });
    let updateAttempts = 0;
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockImplementation(async (_lineId, _revisionId, sectionKey, input) => {
      updateAttempts += 1;
      if (updateAttempts === 1) throw new ApiError(409, "VERSION_CONFLICT", "Changed elsewhere.");
      return mutationSection(sectionKey, input.payload, 4, 5);
    });
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    await user.selectOptions(await screen.findByRole("combobox", { name: "Unit of measure (UOM)" }), squareMetre.id);
    await user.click(screen.getByRole("button", { name: "Save Overview" }));
    const conflict = await screen.findByRole("alertdialog", { name: "This section changed elsewhere" });
    await user.click(within(conflict).getByRole("button", { name: "Keep editing" }));
    expect(screen.getByRole("combobox", { name: "Unit of measure (UOM)" })).toHaveValue(squareMetre.id);

    await user.click(screen.getByRole("button", { name: "Save Overview" }));
    await waitFor(() => expect(knowledgeApi.updateKnowledgeSection).toHaveBeenCalledTimes(2));
    expect(knowledgeApi.updateKnowledgeSection).toHaveBeenLastCalledWith(
      "line-1",
      "revision-1",
      "overview",
      {
        expectedVersion: 3,
        expectedAggregateVersion: 4,
        applicability: "not_applicable",
        payload: { ...latestPayload, uomId: squareMetre.id }
      }
    );
  });

  it("rebases moved Surface edits onto the latest Overview without overwriting UOM or hidden fields", async () => {
    const user = userEvent.setup();
    const initialPayload = {
      description: "Initial hidden description",
      uomId: squareFoot.id,
      surfaceIds: [],
      priorityId: "priority-initial",
      modeIds: ["mode-initial"],
      sectionApplicability: [{ id: "rule-initial", sectionKey: "pricing" }],
      unknownCompatibilityValue: { source: "initial" }
    } as const;
    const latestPayload = {
      description: "Latest hidden description",
      uomId: squareFoot.id,
      surfaceIds: ["surface-concurrent"],
      priorityId: "priority-concurrent",
      modeIds: ["mode-concurrent"],
      sectionApplicability: [{ id: "rule-concurrent", sectionKey: "quality" }],
      unknownCompatibilityValue: { source: "concurrent" }
    } as const;
    vi.mocked(knowledgeApi.listKnowledgeMasters).mockImplementation(async (type) => ({
      items: type === "uoms" ? [squareFoot, squareMetre] : type === "surfaces" ? [wallSurface] : [],
      pagination: { ...page, total: type === "uoms" ? 2 : 0 }
    }));
    let overviewReads = 0;
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_lineId, _revisionId, sectionKey) => {
      if (sectionKey !== "overview") return section(sectionKey);
      overviewReads += 1;
      return overviewReads === 1
        ? section("overview", initialPayload, 2)
        : { ...section("overview", latestPayload, 3), applicability: "not_applicable" as const };
    });
    let updateAttempts = 0;
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockImplementation(async (_lineId, _revisionId, sectionKey, input) => {
      updateAttempts += 1;
      if (updateAttempts === 1) throw new ApiError(409, "VERSION_CONFLICT", "Changed elsewhere.");
      return mutationSection(sectionKey, input.payload, 4, 5);
    });
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    await user.click(await screen.findByRole("button", { name: "Applicable surfaces" }));
    await user.click(screen.getByRole("option", { name: "Wall" }));
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Save Overview" }));
    const conflict = await screen.findByRole("alertdialog", { name: "This section changed elsewhere" });
    await user.click(within(conflict).getByRole("button", { name: "Keep editing" }));
    expect(screen.getByRole("button", { name: "Applicable surfaces" })).toHaveAccessibleDescription("Wall");

    await user.click(screen.getByRole("button", { name: "Save Overview" }));
    await waitFor(() => expect(knowledgeApi.updateKnowledgeSection).toHaveBeenCalledTimes(2));
    expect(knowledgeApi.updateKnowledgeSection).toHaveBeenLastCalledWith(
      "line-1",
      "revision-1",
      "overview",
      {
        expectedVersion: 3,
        expectedAggregateVersion: 4,
        applicability: "configured",
        payload: { ...latestPayload, surfaceIds: [wallSurface.id] }
      }
    );
  });

  it("guards Back and lifecycle exits while the Draft section is dirty", async () => {
    const user = userEvent.setup();
    vi.mocked(knowledgeApi.listKnowledgeMasters).mockImplementation(async (type) => ({
      items: type === "uoms" ? [squareFoot, squareMetre] : [],
      pagination: { ...page, total: type === "uoms" ? 2 : 0 }
    }));
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_lineId, _revisionId, sectionKey) =>
      section(sectionKey, sectionKey === "overview" ? { uomId: squareFoot.id } : {})
    );
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/admin/configuration/estimation/items/line-1"]}>
          <Routes>
            <Route path="/admin/configuration/estimation/items/:itemId" element={<KnowledgeItemWorkspacePage />} />
            <Route path="/admin/configuration/estimation" element={<h1>Knowledge home</h1>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    await user.selectOptions(await screen.findByRole("combobox", { name: "Unit of measure (UOM)" }), squareMetre.id);
    await user.click(screen.getByRole("button", { name: "Review and activate" }));
    expect(screen.getByRole("alertdialog", { name: "Save changes before leaving?" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Stay here" }));
    expect(screen.queryByRole("dialog", { name: /Review and activate/u })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Back to Main Baskets/u }));
    expect(screen.getByRole("alertdialog", { name: "Save changes before leaving?" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Discard changes" }));
    expect(await screen.findByRole("heading", { name: "Knowledge home" })).toBeVisible();
  });

  it("guards Mode tab navigation while Overview UOM changes are unsaved", async () => {
    const user = userEvent.setup();
    vi.mocked(knowledgeApi.listKnowledgeMasters).mockImplementation(async (type) => ({
      items: type === "uoms" ? [squareFoot, squareMetre] : [],
      pagination: { ...page, total: type === "uoms" ? 2 : 0 }
    }));
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_lineId, _revisionId, sectionKey) => {
      if (sectionKey === "overview") return section(sectionKey, { uomId: squareFoot.id });
      if (sectionKey === "pricing") {
        return section(sectionKey, {
          specifications: [{ id: "spec-guard", name: "Guarded specification" }],
          priceEntries: []
        });
      }
      return section(sectionKey);
    });
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    await user.selectOptions(await screen.findByRole("combobox", { name: "Unit of measure (UOM)" }), squareMetre.id);
    await selectWorkspaceMode(user, "Signature Mode");
    const guard = screen.getByRole("alertdialog", { name: "Save changes before leaving?" });
    await user.click(within(guard).getByRole("button", { name: "Stay here" }));
    expect(screen.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");

    await selectWorkspaceMode(user, "Signature Mode");
    await user.click(within(screen.getByRole("alertdialog", { name: "Save changes before leaving?" })).getByRole("button", { name: "Discard changes" }));
    expect(await screen.findByRole("tabpanel", { name: "Mode" })).toBeVisible();
  });

  it("shows only UOM and Surface configuration for an empty Overview", async () => {
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_lineId, _revisionId, sectionKey) =>
      section(sectionKey)
    );
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    expect(await screen.findByRole("heading", { name: "UOM" })).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Unit of measure (UOM)" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Add Unit" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Add unit of measure" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Surfaces" })).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole("radiogroup", { name: "Modes" })).not.toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Selected Mode details" })).not.toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Shared calculation values" })).not.toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Specifications" })).not.toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Budgeting" })).not.toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Recommendation & Exclusions", level: 2 })).not.toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Quality Parameter", level: 2 })).not.toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "All section summaries" })).not.toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /^Open /u })).not.toBeInTheDocument();
    expect(screen.queryByText(/No .* configured/u)).not.toBeInTheDocument();
  });

  it("keeps descriptive Specifications separate from a business-only saved Budget", async () => {
    const user = userEvent.setup();
    const vendor = { ...squareFoot, id: "vendor-1", masterType: "vendors", code: "ACME", name: "Acme Vendor" } as const;
    const tax = { id: "tax-1", masterType: "taxes", code: "GST18", name: "GST 18%", description: null, displayOrder: 0, status: "active", taxVersions: [{ id: "tax-version-1", taxRuleId: "tax-1", versionNumber: 1, rateBps: 1800, treatment: "exclusive", applicability: "materials", effectiveFrom: "2026-08-01T00:00:00.000Z", effectiveTo: null, status: "active", version: 1, createdById: "super-admin-1", updatedById: "super-admin-1", createdAt: item.createdAt, updatedAt: item.updatedAt }], version: 1, createdById: "super-admin-1", updatedById: "super-admin-1", createdAt: item.createdAt, updatedAt: item.updatedAt } as const;
    vi.mocked(knowledgeApi.listKnowledgeMasters).mockImplementation(async (type) => {
      const items = type === "taxes" ? [tax] : type === "vendors" ? [vendor] : type === "uoms" ? [squareFoot] : [];
      return { items, pagination: { ...page, total: items.length } };
    });
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_lineId, _revisionId, sectionKey) => section(sectionKey, sectionKey === "pricing" ? {
      specifications: [{ id: "spec-1", name: "Premium ply" }],
      priceEntries: [{
        operation: "reference",
        priceEntryId: "price-entry-1",
        priceVersionId: "price-version-1",
        priceVersion: {
          id: "price-version-1",
          priceEntryId: "price-entry-1",
          versionNumber: 1,
          vendorId: vendor.id,
          uomId: squareFoot.id,
          taxRuleId: tax.id,
          taxVersionId: "tax-version-1",
          inputAmountPaise: 12_000,
          baseAmountPaise: 12_000,
          taxAmountPaise: 2_160,
          totalAmountPaise: 14_160,
          treatment: "exclusive",
          effectiveFrom: "2026-08-01T00:00:00.000Z",
          effectiveTo: null,
          status: "active"
        }
      }]
    } : {}));
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    await selectWorkspaceMode(user, "Signature Mode");
    expect(await findPricingSpecificationName()).toHaveValue("Premium ply");
    expect(screen.queryByRole("combobox", { name: "Specification" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Budgeting" })).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Saved budget details" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add Specification" })).toBeEnabled();
  });

  it("saves Overview Surfaces with UOM, clears them, and preserves hidden configuration", async () => {
    const user = userEvent.setup();
    mockConfiguredModeSections();
    let overview = section("overview", { uomId: squareFoot.id, priorityId: "priority-kept", hidden: { preserve: true } }, 8);
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_line, _revision, key) => key === "overview" ? overview : section(key));
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockImplementation(async (_line, _revision, key, input) => {
      const saved = mutationSection(key, input.payload, input.expectedVersion + 1, (input.expectedAggregateVersion ?? 4) + 1);
      overview = saved;
      return saved;
    });
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");
    const surfaces = await screen.findByRole("button", { name: "Applicable surfaces" });
    await user.click(surfaces);
    await user.click(screen.getByRole("option", { name: "Wall" }));
    await user.keyboard("{Escape}");
    await user.selectOptions(screen.getByRole("combobox", { name: "Unit of measure (UOM)" }), squareMetre.id);
    await user.click(screen.getByRole("button", { name: "Save Overview" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save Overview" })).toBeDisabled());
    expect(knowledgeApi.updateKnowledgeSection).toHaveBeenCalledWith("line-1", "revision-1", "overview", {
      expectedVersion: 8, expectedAggregateVersion: 4, applicability: "configured",
      payload: { uomId: squareMetre.id, priorityId: "priority-kept", hidden: { preserve: true }, surfaceIds: [wallSurface.id] }
    });
    await user.click(surfaces);
    await user.click(screen.getByRole("option", { name: "Wall" }));
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Save Overview" }));
    await waitFor(() => expect(knowledgeApi.updateKnowledgeSection).toHaveBeenCalledTimes(2));
    expect(vi.mocked(knowledgeApi.updateKnowledgeSection).mock.calls[1]?.[3]).toMatchObject({
      expectedVersion: 9,
      payload: { uomId: squareMetre.id, priorityId: "priority-kept", hidden: { preserve: true }, surfaceIds: [] }
    });
    await expectNoAutomatedAccessibilityViolations();
  });

  it("retains Overview UOM after saving Mode and keeps the Sub-Vendor simulator usable", async () => {
    const user = userEvent.setup();
    mockConfiguredModeSections();
    const overview = section("overview", { description: "Saved Overview", uomId: squareFoot.id }, 8);
    let advanced = section("advanced", {
      subVendorMinimumMarginBps: 1_000, subVendorMarginBps: 2_000,
      modeCalculations: {
        pmc: null, in_house_labor: null, in_house_material: null,
        sub_vendor: { baseRatePaise: 20_000, lowQuantityLimit: "0", impactBps: 0,
          minimumMarkupBps: 2_500, startingMarkupBps: 3_500 }
      }
    });
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_line, _revision, key) => {
      if (key == null) throw new ApiError(400, "INVALID_SECTION", "Section is required.");
      if (key === "overview") return overview;
      if (key === "advanced") return advanced;
      return section(key);
    });
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockImplementation(async (_line, _revision, key, input) => {
      const saved = mutationSection(key, input.payload, input.expectedVersion + 1, (input.expectedAggregateVersion ?? 4) + 1);
      if (key === "advanced") advanced = saved;
      return saved;
    });
    vi.mocked(knowledgeApi.previewKnowledge).mockResolvedValue({
      formulaVersion: "knowledge-preview-v1", effectivePriceVersionId: null, taxVersionId: null,
      effectiveUnitRatePaise: null, adjustedUnitRate: null, requiredQuantity: "1", procurementQuantity: null,
      vendorPreTax: null, vendorTax: null, vendorTotal: null, startMargin: null, bottomMargin: null,
      pmcMarkup: null, duration: null,
      subVendorCalculation: { baseAmountPaise: 20_000, lowQuantityImpactAmountPaise: 0,
        revisedUnitRatePaise: 20_000, revisedAmountPaise: 20_000, appliedImpactBps: 0,
        subVendorMarginBps: 3_500, subVendorMarginAmountPaise: 10_769,
        totalBeforeDiscountPaise: 30_769, totalPaise: 30_769, finalVendorChargesPaise: 20_000 }
    });
    const { queryClient } = renderRoute(<KnowledgeItemWorkspacePage />,
      "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");
    expect(await screen.findByRole("combobox", { name: "Unit of measure (UOM)" })).toHaveValue(squareFoot.id);
    await selectWorkspaceMode(user, "Signature Mode");
    expect(await screen.findByRole("checkbox", { name: "Execution" })).toBeChecked();
    const calculations = await screen.findByRole("region", { name: "Sub-Vendor calculations" });
    expect(await within(calculations).findByText("Square foot")).toBeVisible();
    const maximum = within(calculations).getByRole("spinbutton", { name: "Max. Lisno Margin (%)" });
    await user.clear(maximum);
    await user.type(maximum, "35");
    await user.click(screen.getAllByRole("button", { name: "Save Signature Mode" })[0]!);
    await waitFor(() => expect(knowledgeApi.updateKnowledgeSection).toHaveBeenCalledOnce());
    await waitFor(() => expect(screen.getByRole("button", { name: "Save Signature Mode" })).toBeDisabled());
    await waitFor(() => expect(queryClient.isFetching({ queryKey: knowledgeQueryKeys.item("line-1") })).toBe(0));
    expect(advanced.payload).toMatchObject({ subVendorMinimumMarginBps: 1_000, subVendorMarginBps: 3_500 });
    const requestedSections = vi.mocked(knowledgeApi.getKnowledgeSection).mock.calls.map(([, , key]) => key);
    expect(requestedSections).not.toContain(null);
    expect(requestedSections).not.toContain(undefined);
    expect(requestedSections.filter((key) => key === "overview").length).toBeGreaterThan(1);
    expect(queryClient.getQueryState(knowledgeQueryKeys.section("line-1", "revision-1", "overview"))?.status).toBe("success");
    expect(queryClient.getQueryData(knowledgeQueryKeys.section("line-1", "revision-1", "overview"))).toEqual(overview);
    expect(within(calculations).getByText("Square foot")).toBeVisible();
    expect(screen.queryByText("Could not load the UOM saved in Overview.")).not.toBeInTheDocument();
    await user.click(within(calculations).getByRole("button", { name: "Test calculations" }));
    const simulator = within(screen.getByRole("dialog", { name: "Test calculations" }));
    expect(simulator.getByRole("textbox", { name: "UOM" })).toHaveValue("Square foot");
    expect(simulator.getByRole("textbox", { name: "Max. Lisno Margin (%)" })).toHaveValue("35.00");
    expect(simulator.queryByRole("button", { name: "Calculate" })).not.toBeInTheDocument();
    await waitFor(() => expect(simulator.getByLabelText("Final total")).toHaveTextContent("₹307.69"));
    expect(knowledgeApi.previewKnowledge).toHaveBeenLastCalledWith({ quantity: "1", quantityScale: 2,
      subVendorCalculation: { baseRatePaise: 20_000, lowQuantityLimit: "0", impactBps: 0, subVendorMarginBps: 3_500 } }, { signal: expect.any(AbortSignal), showGlobalLoader: false });
  });

  it("keeps Specifications usable when unrelated Tax and Vendor catalogs fail", async () => {
    const user = userEvent.setup();
    mockConfiguredModeSections();
    vi.mocked(knowledgeApi.listKnowledgeMasters).mockImplementation(async (type) => {
      if (type === "taxes" || type === "vendors") throw new ApiError(503, "UPSTREAM_UNAVAILABLE", "Catalog unavailable.");
      return { items: [], pagination: page };
    });
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockImplementation(async (_line, _revision, key, input) => mutationSection(key, input.payload, 3, 5));
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");
    await selectWorkspaceMode(user, "Signature Mode");
    const name = await findPricingSpecificationName();
    await user.type(name, " updated");
    await user.click(screen.getByRole("button", { name: "Save Signature Mode" }));
    await waitFor(() => expect(knowledgeApi.updateKnowledgeSection).toHaveBeenCalledOnce());
    expect(vi.mocked(knowledgeApi.updateKnowledgeSection).mock.calls[0]?.[2]).toBe("pricing");
  });

  it("keeps fixed Mode kinds independent from paginated reusable Mode records", async () => {
    const user = userEvent.setup();
    const decoys: readonly KnowledgeMaster[] = Array.from({ length: 100 }, (_, index) => ({
      id: `mode-decoy-${index + 1}`,
      masterType: "modes",
      code: `MODE_${index + 1}`,
      name: `Mode ${index + 1}`,
      description: null,
      displayOrder: index,
      status: "active",
      version: 1,
      createdById: "super-admin-1",
      updatedById: "super-admin-1",
      createdAt: item.createdAt,
      updatedAt: item.updatedAt
    }));
    const canonicalModes: readonly KnowledgeMaster[] = [
      {
        ...decoys[0]!,
        id: "mode-pmc-after-page-one",
        code: "ＰＭＣ",
        name: "Project management"
      },
      {
        ...decoys[0]!,
        id: "mode-execution-after-page-one",
        code: "ＥＸＥＣＵＴＩＯＮ",
        name: "Delivery"
      }
    ];
    vi.mocked(knowledgeApi.listKnowledgeMasters).mockImplementation(async (type, params = {}) => {
      if (type !== "modes") return { items: [], pagination: page };
      const offset = params.offset ?? 0;
      return offset === 0
        ? {
            items: decoys,
            pagination: { limit: 100, offset: 0, total: 102, hasMore: true }
          }
        : {
            items: canonicalModes,
            pagination: { limit: 100, offset: 100, total: 102, hasMore: false }
          };
    });
    renderRoute(
      <KnowledgeItemWorkspacePage />,
      "/admin/configuration/estimation/items/line-1",
      "/admin/configuration/estimation/items/:itemId"
    );

    await selectWorkspaceMode(user, "Signature Mode");

    const selector = await screen.findByRole("group", { name: "Mode" });
    expect(within(selector).getByRole("checkbox", { name: "PMC" })).toBeChecked();
    expect(within(selector).getByRole("checkbox", { name: "Execution" })).not.toBeChecked();
    expect(vi.mocked(knowledgeApi.listKnowledgeMasters).mock.calls
      .filter(([type]) => type === "modes")
      .map(([, params]) => params?.offset ?? 0)).toEqual([0, 100]);
  });

  it("collects every Surface page for the Overview selector", async () => {
    const user = userEvent.setup();
    const firstPageSurfaces: readonly KnowledgeSurface[] = Array.from(
      { length: 100 },
      (_, index) => ({
        ...wallSurface,
        id: `surface-decoy-${index + 1}`,
        masterType: "surfaces" as const,
        code: `SURFACE_DECOY_${index + 1}`,
        name: `Surface decoy ${index + 1}`
      })
    );
    const pageTwoSurface: KnowledgeSurface = {
      ...wallSurface,
      id: "surface-page-101",
      masterType: "surfaces",
      code: "SURFACE_PAGE_101",
      name: "Zellige surface"
    };
    vi.mocked(knowledgeApi.listKnowledgeMasters).mockImplementation(async (type, params = {}) => {
      if (type === "uoms") {
        return {
          items: [squareFoot, squareMetre],
          pagination: { ...page, total: 2 }
        };
      }
      if (type !== "surfaces") return { items: [], pagination: page };
      return (params.offset ?? 0) === 0
        ? {
            items: firstPageSurfaces,
            pagination: { limit: 100, offset: 0, total: 101, hasMore: true }
          }
        : {
            items: [pageTwoSurface],
            pagination: { limit: 100, offset: 100, total: 101, hasMore: false }
          };
    });
    renderRoute(
      <KnowledgeItemWorkspacePage />,
      "/admin/configuration/estimation/items/line-1",
      "/admin/configuration/estimation/items/:itemId"
    );

    await user.click(await screen.findByRole("button", { name: "Applicable surfaces" }));
    await user.type(screen.getByRole("searchbox", { name: "Search surfaces" }), "Zellige");
    expect(screen.getByRole("option", { name: "Zellige surface" })).toBeVisible();
    const surfaceCalls = vi.mocked(knowledgeApi.listKnowledgeMasters).mock.calls
      .filter(([type]) => type === "surfaces");
    expect(surfaceCalls.map(([, params]) => params?.offset ?? 0)).toEqual([0, 100]);
    expect(surfaceCalls.every(([, params]) => params?.includeArchived === true)).toBe(true);
  });

  it("collects every Surface page for the Main Line filter", async () => {
    const user = userEvent.setup();
    const firstPageSurfaces: readonly KnowledgeMaster[] = Array.from(
      { length: 100 },
      (_, index) => ({
        ...wallSurface,
        id: `surface-filter-decoy-${index + 1}`,
        code: `SURFACE_FILTER_DECOY_${index + 1}`,
        name: `Filter surface ${index + 1}`
      })
    );
    const pageTwoSurface = {
      ...wallSurface,
      id: "surface-filter-101",
      code: "SURFACE_FILTER_101",
      name: "Zellige filter surface"
    };
    vi.mocked(knowledgeApi.listKnowledgeMasters).mockImplementation(async (type, params = {}) => {
      if (type !== "surfaces") return { items: [], pagination: page };
      return (params.offset ?? 0) === 0
        ? {
            items: firstPageSurfaces,
            pagination: { limit: 100, offset: 0, total: 101, hasMore: true }
          }
        : {
            items: [pageTwoSurface],
            pagination: { limit: 100, offset: 100, total: 101, hasMore: false }
          };
    });
    renderRoute(
      <KnowledgeBaseIndexPage />,
      "/admin/configuration/estimation",
      "/admin/configuration/estimation"
    );

    await user.click(await screen.findByRole("button", { name: "Filters" }));
    const filter = screen.getByRole("combobox", { name: "Surface" });
    expect(within(filter).getByRole("option", { name: "Zellige filter surface" })).toHaveValue(
      pageTwoSurface.id
    );
    const surfaceCalls = vi.mocked(knowledgeApi.listKnowledgeMasters).mock.calls
      .filter(([type]) => type === "surfaces");
    expect(surfaceCalls.map(([, params]) => params?.offset ?? 0)).toEqual([0, 100]);
    expect(surfaceCalls.every(([, params]) => params?.includeArchived === true)).toBe(true);
  });

  it("renders six guided sections with saved summaries in the rail while preserving Overview and Mode behavior", async () => {
    vi.mocked(knowledgeApi.getKnowledgeBasketQuality).mockResolvedValue({ basketId: "basket-1", basketName: "Carpentry", basketStatus: "active", version: 3, revisionId: "basket-quality-1", revisionNumber: 1, contentDigest: "quality-digest", parameters: [{ id: "shared-quality-1", type: "number", label: "Thickness", unit: "mm", required: true, active: true }], updatedAt: item.updatedAt });

    const user = userEvent.setup();
    const relatedItem: KnowledgeItemDetail = { ...item, id: "line-2", mainLineId: "line-2", mainLineName: "Related panel", draftRevisionId: null, draftRevision: null, activeRevisionId: "revision-2" };
    vi.mocked(knowledgeApi.listKnowledgeBaskets).mockResolvedValue({ items: [{ id: "basket-1", name: "Carpentry", description: null, displayOrder: 0, status: "active", version: 1, createdById: "super-admin-1", updatedById: "super-admin-1", createdAt: item.createdAt, updatedAt: item.updatedAt }], pagination: { ...page, total: 1 } });
    vi.mocked(knowledgeApi.listKnowledgeItems).mockResolvedValue({ items: [relatedItem], pagination: { ...page, total: 1 } });
    vi.mocked(knowledgeApi.listKnowledgeMasters).mockImplementation(async (type) => ({
      items: type === "uoms" ? [squareFoot, squareMetre] : [],
      pagination: { ...page, total: type === "uoms" ? 2 : 0 }
    }));
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_lineId, _revisionId, sectionKey) => {
      if (sectionKey === "overview") return section(sectionKey, { description: "Stored description", uomId: squareFoot.id, sectionApplicability: [{ id: "applicability-1", sectionKey: "pricing", applicability: "configured" }] });
      if (sectionKey === "scope") return section(sectionKey, { exclusions: [{ id: "exclusion-1", reason: "Protect finished flooring" }] });
      if (sectionKey === "recommendations") return section(sectionKey, { recommendations: [{ id: "recommendation-1", name: "Related panel", priorityId: "priority-1", reason: "Use matching panel", dependency: false, active: true }] });
      if (sectionKey === "quality") return section(sectionKey, { parameters: [{ id: "quality-1", type: "number", label: "Thickness", unit: "mm", required: true, active: true }] });
      if (sectionKey === "execution") return section(sectionKey, { steps: [{ id: "step-1", order: 1, name: "Measure", dependencyStepIds: [], active: true }, { id: "step-2", order: 2, name: "Install", dependencyStepIds: ["step-1"], active: true }] });
      if (sectionKey === "advanced") return section(sectionKey, { dependencies: [{ id: "dependency-1", targetMainLineId: "line-2" }] });
      return section(sectionKey);
    });
    vi.mocked(knowledgeApi.previewKnowledge).mockResolvedValue({ formulaVersion: "knowledge-preview-v1", effectivePriceVersionId: null, taxVersionId: null, effectiveUnitRatePaise: 0, adjustedUnitRate: null, requiredQuantity: "0", procurementQuantity: "0", vendorPreTax: null, vendorTax: null, vendorTotal: null, startMargin: null, bottomMargin: null, pmcMarkup: null, duration: null });
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    const tablist = await screen.findByRole("tablist", { name: "Configuration sections" });
    expect(within(tablist).getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "Overview",
      "Mode",
      "Recommendation & Exclusions",
      "Quality Parameter",
      "Design",
      "Basket closure priority"
    ]);
    expect(within(tablist).queryByRole("tab", { name: "Scope" })).not.toBeInTheDocument();
    expect(within(tablist).queryByRole("tab", { name: "Execution" })).not.toBeInTheDocument();
    expect(within(tablist).queryByRole("tab", { name: "Advanced" })).not.toBeInTheDocument();
    expect(within(tablist).queryByRole("tab", { name: "Pricing" })).not.toBeInTheDocument();
    expect(within(tablist).queryByRole("tab", { name: "Quantity & margin" })).not.toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "UOM" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Section applicability rules" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Section key" })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Description" })).not.toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Unit of measure (UOM)" })).toHaveDisplayValue("Square foot");
    expect(screen.getByRole("button", { name: "Add Unit" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Add unit of measure" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Applicable surfaces" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Recommendation & Exclusions", level: 2 })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Quality Parameter", level: 2 })).not.toBeInTheDocument();
    expect(screen.queryByText("Use matching panel")).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Quality Parameters saved summary" })).toHaveTextContent("Thickness");
    const overview = document.querySelector(".knowledge-overview");
    expect(overview).not.toBeNull();
    expect(document.querySelector(".knowledge-page--item-workspace")).not.toHaveAttribute("data-reference-section");
    expect(within(overview as HTMLElement).queryByRole("heading", { name: "All section summaries" })).not.toBeInTheDocument();
    expect(within(overview as HTMLElement).queryByRole("heading", { name: "Scope", level: 3 })).not.toBeInTheDocument();
    expect(within(overview as HTMLElement).queryByRole("heading", { name: "Execution", level: 3 })).not.toBeInTheDocument();
    expect(within(overview as HTMLElement).queryByRole("heading", { name: "Advanced", level: 3 })).not.toBeInTheDocument();
    expect(overview?.querySelectorAll("article.knowledge-overview-card")).toHaveLength(0);
    await user.selectOptions(screen.getByRole("combobox", { name: "Unit of measure (UOM)" }), squareMetre.id);
    await doneFocusedEditing(user);
    await selectWorkspaceMode(user, "Signature Mode");
    expect(screen.getByRole("alertdialog", { name: "Save changes before leaving?" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Discard changes" }));
    await selectWorkspaceMode(user, "Signature Mode");
    const modePanel = await screen.findByRole("region", { name: "Signature Mode" });
    expect(document.querySelector(".knowledge-page--item-workspace")).not.toHaveAttribute("data-reference-section");
    expectModeRegionsInOrder(modePanel);
    expect(within(modePanel).getByRole("region", { name: "Specifications" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Add Specification" })).toBeVisible();

    await doneFocusedEditing(user);
    await user.click(screen.getByRole("tab", { name: "Recommendation & Exclusions" }));
    await openSavedDetails(user);
    /* Recommendation is free text now; the Basket is context above the section
       rather than anything selectable inside a row. */
    expect(await screen.findByRole("textbox", { name: "Recommendation" })).toHaveValue("Related panel");
    expect(screen.queryByRole("combobox", { name: "Recommendation" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Target Basket" })).not.toBeInTheDocument();
    const recommendationSection = document.querySelector(".knowledge-section-editor");
    expect(recommendationSection).not.toBeNull();
    expect(screen.getByRole("region", { name: "Quick Info" })).toHaveTextContent("Carpentry");
    expect(screen.getByRole("textbox", { name: "Reason" })).toHaveValue("Use matching panel");

    await doneFocusedEditing(user);
    await user.click(screen.getByRole("tab", { name: "Quality Parameter" }));
    await openSavedDetails(user);
    await openQualityEditor(user);
    expect(await screen.findByRole("combobox", { name: "Answer type" })).toHaveValue("number");
    expect(screen.getByRole("textbox", { name: "Question / check" })).toHaveValue("Thickness");

  });

  it("saves dirty Mode blocks in backend-section order with independent CAS versions", async () => {
    const user = userEvent.setup();
    mockConfiguredModeSections();
    let aggregateVersion = 4;
    vi.mocked(knowledgeApi.getKnowledgeItem).mockImplementation(async () => ({ ...item, version: aggregateVersion }));
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockImplementation(async (_lineId, _revisionId, sectionKey, input) => {
      aggregateVersion += 1;
      return mutationSection(sectionKey, input.payload, 3, aggregateVersion);
    });
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    await selectWorkspaceMode(user, "Signature Mode");
    const specificationName = await findPricingSpecificationName();
    await user.clear(specificationName);
    await user.type(specificationName, "Updated specification");
    await editPmcMargin(user);
    await user.click(screen.getAllByRole("button", { name: "Save Signature Mode" })[0]);

    await waitFor(() => expect(knowledgeApi.updateKnowledgeSection).toHaveBeenCalledTimes(2));
    expect(vi.mocked(knowledgeApi.updateKnowledgeSection).mock.calls.map((call) => call[2])).toEqual(["advanced", "pricing"]);
    expect(knowledgeApi.updateKnowledgeSection).toHaveBeenNthCalledWith(1, "line-1", "revision-1", "advanced", expect.objectContaining({
      expectedVersion: 2, expectedAggregateVersion: 4, applicability: "configured",
      payload: { pmcMinimumMarginBps: 1500, pmcMarginBps: 1500 }
    }));
    expect(knowledgeApi.updateKnowledgeSection).toHaveBeenNthCalledWith(2, "line-1", "revision-1", "pricing", {
      expectedVersion: 2, expectedAggregateVersion: 5, applicability: "configured",
      payload: configuredPricingPayload("Updated specification")
    });
  });

  it("keeps one contextual Mode Save across clean, dirty, and saving states", async () => {
    const user = userEvent.setup();
    mockConfiguredModeSections();
    let resolveSave!: (saved: KnowledgeSectionMutationEnvelope<KnowledgeJsonObject>) => void;
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockImplementation(() => new Promise((resolve) => {
      resolveSave = resolve;
    }));
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    await selectWorkspaceMode(user, "Signature Mode");
    expect(screen.getAllByRole("button", { name: "Save Signature Mode" })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Save Signature Mode" })).toBeDisabled();
    expect(screen.getByText("All changes saved")).toBeVisible();

    const specificationName = await findPricingSpecificationName();
    await user.clear(specificationName);
    await user.type(specificationName, "Updated specification");
    expect(screen.getByRole("button", { name: "Save Signature Mode" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Save Signature Mode" }));
    expect(await screen.findByRole("button", { name: "Saving Mode…" })).toHaveAttribute("aria-busy", "true");
    expect(screen.getAllByRole("button", { name: "Saving Mode…" })).toHaveLength(1);

    resolveSave(mutationSection("pricing", configuredPricingPayload("Updated specification"), 3, 5));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save Signature Mode" })).toBeDisabled());
    expect(screen.getByText("All changes saved")).toBeVisible();
  });

  it("stops a Mode save on partial failure and retries only the still-dirty blocks", async () => {
    const user = userEvent.setup();
    mockConfiguredModeSections();
    const loadSection = vi.mocked(knowledgeApi.getKnowledgeSection).getMockImplementation()!;
    const confirmed: Partial<Record<KnowledgeSectionKey, KnowledgeSectionEnvelope<KnowledgeJsonObject>>> = {};
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (id, revision, key) => confirmed[key] ?? loadSection(id, revision, key));
    let aggregateVersion = 4;
    let pricingAttempts = 0;
    vi.mocked(knowledgeApi.getKnowledgeItem).mockImplementation(async () => ({ ...item, version: aggregateVersion }));
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockImplementation(async (_lineId, _revisionId, sectionKey, input) => {
      if (sectionKey === "pricing" && pricingAttempts++ === 0) throw new ApiError(503, "UPSTREAM_UNAVAILABLE", "Service unavailable.");
      aggregateVersion += 1;
      const saved = mutationSection(sectionKey, input.payload, 3, aggregateVersion);
      confirmed[sectionKey] = saved;
      return saved;
    });
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    await selectWorkspaceMode(user, "Signature Mode");
    const specificationName = await findPricingSpecificationName();
    await user.clear(specificationName);
    await user.type(specificationName, "Unsaved specification");
    await editPmcMargin(user);
    await user.click(screen.getAllByRole("button", { name: "Save Signature Mode" })[0]);

    const partialFailure = await screen.findByRole("alert");
    expect(partialFailure).toHaveTextContent("Specifications");
    expect(partialFailure).toHaveTextContent("Service unavailable.");
    expect(screen.getByText("Save failed. Review the message below and try again.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Save Signature Mode" })).toBeEnabled();
    expect(vi.mocked(knowledgeApi.updateKnowledgeSection).mock.calls.map((call) => call[2])).toEqual(["advanced", "pricing"]);
    const summary = screen.getByRole("region", { name: "Signature Mode saved summary" });
    expect(within(summary).getAllByRole("definition").map((definition) => definition.textContent))
      .toEqual(["Not configured", "Not configured", "Not configured"]);
    expect(summary).not.toHaveTextContent(serverPricingSpecification.name);
    expect(summary).not.toHaveTextContent("Unsaved specification");

    await user.click(screen.getAllByRole("button", { name: "Save Signature Mode" })[0]);
    await waitFor(() => expect(knowledgeApi.updateKnowledgeSection).toHaveBeenCalledTimes(3));
    expect(vi.mocked(knowledgeApi.updateKnowledgeSection).mock.calls.map((call) => call[2])).toEqual([
      "advanced",
      "pricing",
      "pricing"
    ]);
    expect(vi.mocked(knowledgeApi.updateKnowledgeSection).mock.calls.map((call) => call[3].expectedAggregateVersion)).toEqual([4, 5, 5]);
    await waitFor(() => expect(screen.getByRole("button", { name: "Save Signature Mode" })).toBeDisabled());
    expect(summary).not.toHaveTextContent("Unsaved specification");
  });

  it("attributes a Specifications conflict without discarding the acknowledged Mode change", async () => {
    const user = userEvent.setup();
    vi.mocked(knowledgeApi.listKnowledgeMasters).mockImplementation(async (type) => ({
      items: type === "uoms" ? [squareFoot, squareMetre] : [],
      pagination: { ...page, total: type === "uoms" ? 2 : 0 }
    }));
    let aggregateVersion = 4;
    let pricingReads = 0;
    vi.mocked(knowledgeApi.getKnowledgeItem).mockImplementation(async () => ({ ...item, version: aggregateVersion }));
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_lineId, _revisionId, sectionKey) => {
      if (sectionKey === "overview") return section(sectionKey, { description: "Server overview", uomId: squareFoot.id });
      if (sectionKey === "pricing") {
        pricingReads += 1;
        return pricingReads === 1
          ? section(sectionKey, configuredPricingPayload(), 2)
          : section(sectionKey, configuredPricingPayload("Latest server specification", "Latest server pricing"), 3);
      }
      if (sectionKey === "quantity-margin") return section(sectionKey, { startMarginBps: 100 });
      return section(sectionKey);
    });
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockImplementation(async (_lineId, _revisionId, sectionKey, input) => {
      if (sectionKey === "pricing") throw new ApiError(409, "VERSION_CONFLICT", "Changed elsewhere.");
      aggregateVersion += 1;
      return mutationSection(sectionKey, input.payload, 3, aggregateVersion);
    });
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    await selectWorkspaceMode(user, "Signature Mode");
    const specificationName = await findPricingSpecificationName();
    await user.clear(specificationName);
    await user.type(specificationName, "My local specification");
    await editPmcMargin(user);
    await user.click(screen.getAllByRole("button", { name: "Save Signature Mode" })[0]);

    const conflict = await screen.findByRole("alertdialog", { name: "This section changed elsewhere" });
    expect(conflict).toHaveTextContent("Specifications");
    expect(conflict).toHaveTextContent(/version 2/iu);
    expect(conflict).toHaveTextContent(/version 3/iu);
    expect(pricingReads).toBeGreaterThan(1);
    expect(knowledgeApi.getKnowledgeItem).toHaveBeenCalled();
    expect(specificationName).toHaveValue("My local specification");
    expect(screen.getByRole("spinbutton", { name: "Max. PMC Margin (%)" })).toHaveValue(15);

    await user.click(within(conflict).getByRole("button", { name: "Discard local changes" }));
    expect(await findPricingSpecificationName()).toHaveValue("Latest server specification");
    expect(screen.getByRole("spinbutton", { name: "Max. PMC Margin (%)" })).toHaveValue(15);

    expect(screen.getByRole("button", { name: "Save Signature Mode" })).toBeDisabled();
    expect(knowledgeApi.updateKnowledgeSection).toHaveBeenCalledTimes(2);
    expect(vi.mocked(knowledgeApi.updateKnowledgeSection).mock.calls.map((call) => call[2])).toEqual([
      "advanced",
      "pricing"
    ]);
    expect(vi.mocked(knowledgeApi.updateKnowledgeSection).mock.calls.map((call) => call[3].expectedAggregateVersion)).toEqual([4, 5]);
  });

  it("reviews a Mode conflict as labelled values without raw price or vendor IDs", async () => {
    const user = userEvent.setup();
    let pricingReads = 0;
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_lineId, _revisionId, sectionKey) => {
      if (sectionKey === "pricing") {
        pricingReads += 1;
        return pricingReads === 1
          ? section(sectionKey, configuredPricingPayload("Server specification", "Initial server pricing"), 2)
          : section(sectionKey, {
              technicalDescription: "Latest server pricing",
              specifications: [{ ...serverPricingSpecification, name: "Latest server specification" }],
              priceEntries: [{
                operation: "reference",
                priceEntryId: "private-price-entry-id",
                priceVersionId: "private-price-version-id",
                priceVersion: {
                  versionNumber: 7,
                  vendorId: "private-vendor-id",
                  inputAmountPaise: 12_345,
                  baseAmountPaise: 12_345,
                  taxAmountPaise: 2_222,
                  totalAmountPaise: 14_567,
                  reviewRequired: false
                }
              }]
            }, 3);
      }
      return section(sectionKey);
    });
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockRejectedValue(
      new ApiError(409, "VERSION_CONFLICT", "Changed elsewhere.")
    );
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    await selectWorkspaceMode(user, "Signature Mode");
    const specificationName = await findPricingSpecificationName();
    await user.clear(specificationName);
    await user.type(specificationName, "My local specification");
    await user.click(screen.getByRole("button", { name: "Save Signature Mode" }));
    const dialog = await screen.findByRole("alertdialog", { name: "This section changed elsewhere" });
    await user.click(within(dialog).getByRole("button", { name: "Review server version" }));

    const review = screen.getByRole("region", { name: "Latest Specifications server version" });
    expect(review).toHaveTextContent("Local version 2 · Latest server version 3");
    expect(review).toHaveTextContent("Latest server specification");
    expect(review).not.toHaveTextContent("Budget 1");
    expect(review).not.toHaveTextContent(/₹\s?123\.45/u);
    expect(review).not.toHaveTextContent("Reference");
    expect(review).not.toHaveTextContent("Review Required");
    expect(review).not.toHaveTextContent("private-price-entry-id");
    expect(review).not.toHaveTextContent("private-price-version-id");
    expect(review).not.toHaveTextContent("private-vendor-id");
    expect(review.querySelector("pre")).toBeNull();
    expect(specificationName).toHaveValue("My local specification");
    await expectNoAutomatedAccessibilityViolations();
  });

  it("keeps a conflicted Mode block dirty when the latest server version cannot be loaded", async () => {
    const user = userEvent.setup();
    let pricingReads = 0;
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_lineId, _revisionId, sectionKey) => {
      if (sectionKey === "pricing") {
        pricingReads += 1;
        if (pricingReads > 1) {
          throw new ApiError(503, "UPSTREAM_UNAVAILABLE", "Conflict refresh unavailable.");
        }
        return section(sectionKey, configuredPricingPayload(), 2);
      }
      return section(sectionKey);
    });
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockRejectedValue(
      new ApiError(409, "VERSION_CONFLICT", "Changed elsewhere.")
    );
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    await selectWorkspaceMode(user, "Signature Mode");
    const specificationName = await findPricingSpecificationName();
    await user.clear(specificationName);
    await user.type(specificationName, "My unsaved specification");
    await user.click(screen.getAllByRole("button", { name: "Save Signature Mode" })[0]);

    const error = await screen.findByRole("alert");
    expect(error).toHaveTextContent("Specifications");
    expect(error).toHaveTextContent(/latest server version could not be loaded/iu);
    expect(error).toHaveTextContent("Conflict refresh unavailable.");
    expect(specificationName).toHaveValue("My unsaved specification");
    expect(screen.getByRole("button", { name: "Save Signature Mode" })).toBeEnabled();
    expect(screen.queryByRole("alertdialog", { name: "This section changed elsewhere" })).not.toBeInTheDocument();
  });

  it("discards every dirty Mode buffer before navigating to another section", async () => {
    const user = userEvent.setup();
    mockConfiguredModeSections();
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    await selectWorkspaceMode(user, "Signature Mode");
    const specificationName = await findPricingSpecificationName();
    await user.clear(specificationName);
    await user.type(specificationName, "Local specification");
    await editPmcMargin(user);
    await user.click(screen.getByRole("tab", { name: "Recommendation & Exclusions" }));
    const guard = screen.getByRole("alertdialog", { name: "Save changes before leaving?" });
    await user.click(within(guard).getByRole("button", { name: "Discard changes" }));

    expect(await screen.findByRole("tabpanel", { name: "Recommendation & Exclusions" })).toBeVisible();
    await selectWorkspaceMode(user, "Signature Mode");
    expect(await findPricingSpecificationName()).toHaveValue("Server specification");
    expect(screen.getByRole("spinbutton", { name: "Max. PMC Margin (%)" })).toHaveValue(null);
    expect(knowledgeApi.updateKnowledgeSection).not.toHaveBeenCalled();
  });

  it("loads saved sources once for the rail without inserting summaries into the Overview editor", async () => {
    mockConfiguredModeSections();
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_lineId, _revisionId, sectionKey) => {
      if (sectionKey === "overview") return section(sectionKey, { uomId: squareFoot.id, description: "Hidden saved description", priorityId: "hidden-priority", modeIds: ["hidden-mode"], surfaceIds: [wallSurface.id] });
      return section(sectionKey);
    });
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    expect(await screen.findByRole("combobox", { name: "Unit of measure (UOM)" })).toHaveDisplayValue("Square foot");
    expect(screen.getByRole("button", { name: "Applicable surfaces" })).toHaveAccessibleDescription("Wall");
    const overview = document.querySelector(".knowledge-overview") as HTMLElement;
    expect(within(overview).getAllByRole("heading").map((heading) => heading.textContent)).toEqual(["UOM", "Surfaces"]);
    expect(overview).not.toHaveTextContent("Hidden saved description");
    expect(overview).not.toHaveTextContent("Main Basket");
    expect(within(overview).queryByRole("button", { name: /^Open /u })).not.toBeInTheDocument();
    expect(vi.mocked(knowledgeApi.getKnowledgeSection).mock.calls.map(([, , sectionKey]) => sectionKey).sort()).toEqual(["advanced", "overview", "recommendations"]);
    expect(knowledgeApi.getKnowledgeBasketQuality).toHaveBeenCalledExactlyOnceWith("basket-1");
    expect(screen.getByRole("region", { name: "Revision history" })).toBeVisible();
    await expectNoAutomatedAccessibilityViolations();
  });

  it("keeps all Mode blocks visible and non-mutable for an active read-only revision", async () => {
    const user = userEvent.setup();
    const activeRevision: KnowledgeRevision = { ...revision, status: "active", activatedAt: revision.updatedAt, activatedById: "super-admin-1" };
    vi.mocked(knowledgeApi.getKnowledgeItem).mockResolvedValue({
      ...item,
      status: "active",
      activeRevisionId: activeRevision.id,
      activeRevision,
      draftRevisionId: null,
      draftRevision: null,
      allowedActions: ["create_revision", "duplicate", "deactivate", "archive"]
    });
    mockConfiguredModeSections();
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    expect(await screen.findByRole("combobox", { name: "Unit of measure (UOM)" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Add Unit" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add unit of measure" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save Overview" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Applicable surfaces" }));
    expect(screen.getByRole("listbox", { name: "Surface options" })).toHaveAttribute("aria-readonly", "true");
    await user.click(screen.getByRole("option", { name: "Wall" }));
    expect(screen.getByRole("option", { name: "Wall" })).toHaveAttribute("aria-selected", "false");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("button", { name: "Add Surface" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Surfaces" })).not.toBeInTheDocument();
    expect(screen.queryByRole("listbox", { name: "Surface options" })).not.toBeInTheDocument();

    await selectWorkspaceMode(user, "Signature Mode");
    const panel = await screen.findByRole("region", { name: "Signature Mode" });
    expectModeRegionsInOrder(panel);
    expect(screen.queryByRole("combobox", { name: "UOM" })).not.toBeInTheDocument();
    expect(await findPricingSpecificationName()).toBeDisabled();
    expect(screen.queryByRole("combobox", { name: "Priority" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Specifications" })).queryByRole("textbox", { name: "Technical description" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add component" })).not.toBeInTheDocument();
    expect(screen.getByRole("spinbutton", { name: "Max. PMC Margin (%)" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Add UOM" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save Signature Mode" })).not.toBeInTheDocument();
    await expectNoAutomatedAccessibilityViolations();
  });

  it("keeps an archived workspace and every active section non-mutable", async () => {
    const user = userEvent.setup();
    vi.mocked(knowledgeApi.getKnowledgeItem).mockResolvedValue({
      ...item,
      status: "archived",
      allowedActions: ["duplicate"]
    });
    mockConfiguredModeSections();
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    expect(await screen.findByText("Archived configuration")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Save Overview" })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Applicable surfaces" }));
    expect(screen.getByRole("listbox", { name: "Surface options" })).toHaveAttribute("aria-readonly", "true");
    await user.click(screen.getByRole("option", { name: "Wall" }));
    expect(screen.getByRole("option", { name: "Wall" })).toHaveAttribute("aria-selected", "false");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("button", { name: "Add Surface" })).not.toBeInTheDocument();
    await selectWorkspaceMode(user, "Signature Mode");
    expect(await findPricingSpecificationName()).toBeDisabled();
    expect(screen.queryByRole("combobox", { name: "Priority" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Specifications" })).queryByRole("textbox", { name: "Technical description" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save Signature Mode" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Review and activate" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit Main Line" })).not.toBeInTheDocument();
    expect(knowledgeApi.updateKnowledgeSection).not.toHaveBeenCalled();
    await expectNoAutomatedAccessibilityViolations();
  });

  it("quick-adds and saves a stable primary UOM ID from Overview", async () => {
    const user = userEvent.setup();
    let created = false;
    vi.mocked(knowledgeApi.listKnowledgeMasters).mockImplementation(async (type) => ({
      items: type === "uoms" ? (created ? [squareFoot, squareMetre] : [squareFoot]) : [],
      pagination: { ...page, total: type === "uoms" ? (created ? 2 : 1) : 0 }
    }));
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_lineId, _revisionId, sectionKey) =>
      section(sectionKey, sectionKey === "overview" ? {
        description: "Server overview",
        uomId: squareFoot.id,
        surfaceIds: [wallSurface.id]
      } : {})
    );
    vi.mocked(knowledgeApi.createKnowledgeMaster).mockImplementation(async () => {
      created = true;
      return squareMetre;
    });
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockImplementation(async (_lineId, _revisionId, sectionKey, input) =>
      mutationSection(sectionKey, input.payload, 3, (input.expectedAggregateVersion ?? item.version) + 1)
    );
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    expect(screen.queryByRole("button", { name: "Add unit of measure" })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Add Unit" }));
    const dialog = screen.getByRole("dialog", { name: "Quick add UOM" });
    expect(within(dialog).queryByRole("textbox", { name: "Code" })).not.toBeInTheDocument();
    await user.type(within(dialog).getByRole("textbox", { name: "Name" }), "Square metre");
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Quantity decimal places" }), "2");
    await user.click(within(dialog).getByRole("button", { name: "Add UOM" }));

    await waitFor(() => expect(knowledgeApi.createKnowledgeMaster).toHaveBeenCalledWith("uoms", {
      name: "Square metre",
      description: null,
      decimalScale: 2
    }));
    expect(await screen.findByRole("combobox", { name: "Unit of measure (UOM)" })).toHaveDisplayValue("Square metre");
    await user.click(screen.getByRole("button", { name: "Save Overview" }));
    await waitFor(() => expect(knowledgeApi.updateKnowledgeSection).toHaveBeenCalledWith(
      "line-1",
      "revision-1",
      "overview",
      expect.objectContaining({
        payload: {
          description: "Server overview",
          uomId: squareMetre.id,
          surfaceIds: [wallSurface.id]
        }
      })
    ));
  });

  it("quick-adds by returned Surface ID, preserves the failed Overview draft, and keeps the Surface after discard", async () => {
    const user = userEvent.setup();
    let created = false;
    const counterSurface: KnowledgeSurface = {
      ...wallSurface,
      id: "surface-counter-returned",
      masterType: "surfaces",
      code: "GENERATED_SURFACE_CODE",
      name: "Counter surface",
      description: "Granite, quartz, marble",
      version: 1
    };
    vi.mocked(knowledgeApi.listKnowledgeMasters).mockImplementation(async (type) => ({
      items: type === "uoms"
        ? [squareFoot]
        : type === "surfaces" && created
          ? [counterSurface]
          : [],
      pagination: {
        ...page,
        total: type === "uoms" || (type === "surfaces" && created) ? 1 : 0
      }
    }));
    vi.mocked(knowledgeApi.getKnowledgeSection).mockImplementation(async (_lineId, _revisionId, sectionKey) =>
      section(sectionKey, sectionKey === "overview" ? {
        priorityId: "priority-preserved",
        hiddenCompatibility: { preserve: true }
      } : {})
    );
    vi.mocked(knowledgeApi.createKnowledgeSurface).mockImplementation(async () => {
      created = true;
      return counterSurface;
    });
    vi.mocked(knowledgeApi.updateKnowledgeSection).mockRejectedValue(
      new ApiError(503, "UPSTREAM_UNAVAILABLE", "Surface assignment unavailable.")
    );
    renderRoute(
      <KnowledgeItemWorkspacePage />,
      "/admin/configuration/estimation/items/line-1",
      "/admin/configuration/estimation/items/:itemId"
    );

    await user.click(await screen.findByRole("button", { name: "Add Surface" }));
    const dialog = screen.getByRole("dialog", { name: "Add Surface" });
    await user.type(within(dialog).getByRole("textbox", { name: "Surface name" }), "Counter surface");
    await user.type(
      within(dialog).getByRole("textbox", { name: "Examples / components" }),
      "Granite, quartz, marble"
    );
    await user.click(within(dialog).getByRole("button", { name: "Add Surface" }));

    await waitFor(() => expect(knowledgeApi.createKnowledgeSurface).toHaveBeenCalledWith({
      name: "Counter surface",
      description: "Granite, quartz, marble"
    }));
    expect(knowledgeApi.createKnowledgeSurface).toHaveBeenCalledWith(
      expect.not.objectContaining({ code: expect.anything() })
    );
    expect(await screen.findByText("Counter surface added. Save Overview to apply it.")).toBeInTheDocument();
    const selector = screen.getByRole("button", { name: "Applicable surfaces" });
    expect(selector).toHaveAccessibleDescription("Counter surface");

    await user.click(screen.getByRole("button", { name: "Save Overview" }));
    await waitFor(() => expect(knowledgeApi.updateKnowledgeSection).toHaveBeenCalledWith(
      item.mainLineId,
      revision.id,
      "overview",
      expect.objectContaining({
        payload: {
          priorityId: "priority-preserved",
          hiddenCompatibility: { preserve: true },
          surfaceIds: [counterSurface.id]
        }
      })
    ));
    expect(await screen.findByText("Surface assignment unavailable.")).toBeVisible();
    expect(selector).toHaveAccessibleDescription(
      "Counter surface"
    );

    await selectWorkspaceMode(user, "Signature Mode");
    const unsaved = screen.getByRole("alertdialog", { name: "Save changes before leaving?" });
    await user.click(within(unsaved).getByRole("button", { name: "Discard changes" }));
    await user.click(await screen.findByRole("tab", { name: "Overview" }));
    const restoredSelector = await screen.findByRole("button", { name: "Applicable surfaces" });
    expect(restoredSelector).toHaveAccessibleDescription("Select a surface");
    await user.click(restoredSelector);
    expect(screen.getByRole("option", { name: "Counter surface" })).toBeVisible();
  });

  it("preserves arrow, Home, End, and wraparound order across top-level workspace tabs", async () => {
    const user = userEvent.setup();
    setViewportWidth(1024);
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");
    await screen.findByRole("heading", { name: "UOM" });
    const overview = screen.getByRole("tab", { name: "Overview" });
    overview.focus();

    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Mode" })).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Recommendation & Exclusions" })).toHaveFocus();
    await user.keyboard("{End}");
    expect(screen.getByRole("tab", { name: "Basket closure priority" })).toHaveFocus();
    await user.keyboard("{Home}");
    expect(overview).toHaveFocus();
    await user.keyboard("{ArrowLeft}");
    expect(screen.getByRole("tab", { name: "Basket closure priority" })).toHaveFocus();
  });

  it("keeps focus on the selected Mode tab when dirty keyboard navigation is declined", async () => {
    const user = userEvent.setup();
    mockConfiguredModeSections();
    renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");

    await selectWorkspaceMode(user, "Signature Mode");
    const mode = screen.getByRole("tab", { name: "Mode" });
    const specificationName = await findPricingSpecificationName();
    await user.clear(specificationName);
    await user.type(specificationName, "Unsaved specification");
    mode.focus();

    await user.keyboard("{ArrowRight}");
    const guard = screen.getByRole("alertdialog", { name: "Save changes before leaving?" });
    expect(mode).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Recommendation & Exclusions" })).toHaveAttribute("aria-selected", "false");
    await user.click(within(guard).getByRole("button", { name: "Stay here" }));

    await waitFor(() => expect(mode).toHaveFocus());
    expect(mode).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("tab", { name: "Recommendation & Exclusions" })).toHaveAttribute("tabindex", "-1");
  });

  it.each([1440, 1024, 768, 390, 320])("keeps section and category navigation operable at %ipx", async (width) => {
    const user = userEvent.setup();
    setViewportWidth(width);
    const workspace = renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");
    await screen.findByRole("heading", { name: "UOM" });

    if (width <= 640) {
      const selector = screen.getByRole("combobox", { name: "Configuration section" });
      expect(within(selector).getAllByRole("option").map((option) => option.textContent)).toEqual([
        "Overview",
        "Mode",
        "Recommendation & Exclusions",
        "Quality Parameter",
        "Design",
        "Basket closure priority"
      ]);
      await user.selectOptions(selector, "mode");
      const tiers = screen.getByRole("radiogroup", { name: "Mode selection" });
      expect(within(tiers).queryByRole("radio", { checked: true })).not.toBeInTheDocument();
      expect(screen.queryByRole("combobox", { name: "Configuration mode" })).not.toBeInTheDocument();
      expect(within(tiers).queryByRole("radio", { name: "Default Mode" })).not.toBeInTheDocument();
      await user.click(within(tiers).getByRole("radio", { name: "Signature Mode" }));
      expect(await screen.findByRole("region", { name: "Signature Mode" })).toBeVisible();
      expectModeRegionsInOrder(screen.getByRole("region", { name: "Signature Mode" }));
      expect(screen.queryByRole("combobox", { name: "UOM" })).not.toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Return to Mode" }));
      expect(screen.getByRole("tabpanel", { name: "Mode" })).toBeVisible();
      expect(within(tiers).queryByRole("radio", { checked: true })).not.toBeInTheDocument();
      expect(screen.queryByRole("region", { name: "Signature Mode" })).not.toBeInTheDocument();
    } else {
      const overview = screen.getByRole("tab", { name: "Overview" });
      overview.focus();
      await user.keyboard("{ArrowRight}");
      expect(screen.getByRole("tab", { name: "Mode" })).toHaveFocus();
    }
    expect(screen.getByRole("radiogroup", { name: "Mode selection" })).toBeVisible();
    expect(screen.queryByRole("tablist", { name: "Mode selection" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Configuration mode" })).not.toBeInTheDocument();
    workspace.unmount();

    renderRoute(<KnowledgeReusableValuesPage />, "/admin/configuration/estimation/reusable-values", "/admin/configuration/estimation/reusable-values");
    await screen.findByRole("heading", { name: "Reusable estimation values" });
    if (width <= 640) {
      const selector = screen.getByRole("combobox", { name: "Reusable value category" });
      await user.selectOptions(selector, "taxes");
      expect(screen.getByRole("tab", { name: "Taxes" })).toHaveAttribute("aria-selected", "true");
    } else {
      const uomTab = screen.getByRole("tab", { name: "UOMs" });
      uomTab.focus();
      await user.keyboard("{End}");
      const surfaceTab = screen.getByRole("tab", { name: "Surfaces" });
      expect(surfaceTab).toHaveFocus();
      expect(surfaceTab).toHaveAttribute("aria-selected", "true");
      expect(surfaceTab).toHaveAttribute("aria-controls");
      expect(screen.queryByRole("tab", { name: "Modes" })).not.toBeInTheDocument();
    }
  });

  it("keeps mobile selectors keyboard-operable when reduced motion is requested", async () => {
    vi.stubGlobal("matchMedia", vi.fn((query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)",
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn()
    })));
    setViewportWidth(320);
    const user = userEvent.setup();
    try {
      renderRoute(<KnowledgeItemWorkspacePage />, "/admin/configuration/estimation/items/line-1", "/admin/configuration/estimation/items/:itemId");
      const selector = await screen.findByRole("combobox", { name: "Configuration section" });
      selector.focus();
      await user.selectOptions(selector, "quality");
      expect(selector).toHaveFocus();
      expect(await screen.findByRole("heading", { name: "Quality Parameters", level: 2 })).toBeVisible();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
