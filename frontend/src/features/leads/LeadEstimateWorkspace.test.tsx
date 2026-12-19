import { pmcPricingFixture, withZeroImpactCataloguePolicies } from "./configuredEstimate.test-fixture";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, useQueryClient } from "@tanstack/react-query";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: "test-estimator", role: "estimator_sales" }, authorization: { permissions: ["estimation.estimate.save", "estimation.estimate.submit", "estimation.estimate.send_client"] }, reviewSession: { id: "test-session" }, status: "authenticated" }) }));
vi.mock("./estimateRevisionsApi", async importOriginal => ({
  ...await importOriginal<typeof import("./estimateRevisionsApi")>(),
  getEstimateRevisions: vi.fn(async () => ({ items: [], pagination: { limit: 20, nextCursor: null } }))
}));


import type { EstimateClientReviewSummary } from "../../api/types";
import { renderWithQuery } from "../../test/render";
import { LeadEstimateWorkspace } from "./LeadEstimateWorkspace";
import { leadKeys, retryEstimateClientEmail, type EstimateDraft, type EstimateStatus } from "./leadsApi";
import { clientKeys } from "../client/clientApi";
import { estimateWorkflowKeys } from "../estimates/estimateWorkflowApi";
import { projectWorkflowKeys } from "../workflow/projectWorkflowApi";

async function addConfiguredItem(user: ReturnType<typeof userEvent.setup>, name: string) {
  const checkbox = await screen.findByRole("checkbox", { name: accessibleName => accessibleName.includes(name) });
  await waitFor(() => expect(checkbox).toBeEnabled());
  if (!(checkbox as HTMLInputElement).checked) await user.click(checkbox);
}

async function completeSubmissionChecklist(user: ReturnType<typeof userEvent.setup>) {
  const dialog = await screen.findByRole("dialog", { name: "Before submitting your estimate" });
  for (const checkbox of within(dialog).getAllByRole("checkbox")) await user.click(checkbox);
  await user.click(within(dialog).getByRole("button", { name: /Confirm and (submit|send)/ }));
}

const response = (data: unknown) => Response.json({ data: withZeroImpactCataloguePolicies(data) });

// The API returns a verified source even when the item has no recommendation rules.
function recommendationsWithoutRules(url: string, lines: readonly {
  mainLineId: string; revisionId: string; itemVersion: number; revisionVersion: number;
}[]) {
  const ids = new URL(url, "http://localhost").searchParams.get("mainLineIds")?.split(",") ?? [];
  return response({ sources: ids.map(mainLineId => {
    const line = lines.find(item => item.mainLineId === mainLineId);
    if (!line) throw new Error("Unknown recommendation source " + mainLineId);
    return { mainLineId, revisionId: line.revisionId, itemVersion: line.itemVersion,
      revisionVersion: line.revisionVersion, available: true, rules: [], guidance: [] };
  }) });
}

type DeliveryStatus = EstimateClientReviewSummary["deliveryStatus"];

interface EstimateFixture {
  projectNumber?: string | null;
  id: string;
  propertyType: string;
  rooms: Array<Record<string, unknown>>;
  scopes: string[];
  lineItems: Array<{
    catalogueId: string;
    roomName: string;
    specification: string;
    unit: string;
    rate: number;
    quantity: number;
    included: boolean;
  }>;
  subtotal: number;
  gst: number;
  total: number;
  status: EstimateStatus;
  approvalRequired: boolean;
  clientReview: EstimateClientReviewSummary | null;
  clientFeedback?: EstimateDraft["clientFeedback"];
}

const deliveryCopy: Record<DeliveryStatus, string> = {
  queued: "Email queued",
  sending: "Email sending",
  sent: "Email sent",
  failed: "Email delivery failed",
  disabled: "Email unavailable"
};

const reviewSummary = (
  deliveryStatus: DeliveryStatus,
  overrides: Partial<EstimateClientReviewSummary> = {}
): EstimateClientReviewSummary => ({
  id: "round-1",
  sendGeneration: 2,
  estimateVersion: 4,
  version: 3,
  deliveryStatus,
  deliveryAttemptCount: deliveryStatus === "disabled" ? 0 : 1,
  deliveredAt: deliveryStatus === "sent" ? "2026-08-24T15:30:00.000Z" : null,
  status: "pending",
  ...overrides
});

const estimateFixture = (
  status: EstimateFixture["status"],
  clientReview: EstimateClientReviewSummary | null = null
): EstimateFixture => ({
  id: "estimate-1",
  propertyType: "2BHK",
  rooms: [
    {
      id: "room-living",
      label: "Living Room",
      icon: "🛋️",
      typeId: "living",
      sqft: 200,
      length: null,
      width: null
    }
  ],
  scopes: ["FC"],
  lineItems: [
    {
      catalogueId: "FC01",
      roomName: "Living Room",
      specification: "Gypsum plain",
      unit: "sqft",
      rate: 95,
      quantity: 200,
      included: true
    }
  ],
  subtotal: 19000,
  gst: 3420,
  total: 22420,
  status,
  approvalRequired: false,
  clientReview
});

const leadFixture = {
  id: "lead-1",
  clientName: "Asha Shah",
  projectName: "Asha home",
  location: "Pune",
  propertyType: "2BHK"
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

interface WorkspaceHarnessOptions {
  initialEstimate: EstimateFixture;
  refetchedEstimate: EstimateFixture;
  savedEstimate?: EstimateFixture;
  publication?: {
    endpoint: "submit" | "send";
    result: EstimateFixture;
    response?: EstimateFixture;
    deferRefetch?: boolean;
  };
  failure?: "save" | "submit";
  refetchFailure?: boolean;
  retry?: {
    result?: EstimateClientReviewSummary;
    conflict?: boolean;
  };
}

function installWorkspaceHarness(options: WorkspaceHarnessOptions) {
  const pendingRefetch = deferred<Response>();
  const requests: Array<{ method: string; url: string; body: BodyInit | null | undefined }> = [];
  const counts = { estimateGets: 0, saves: 0, submits: 0, sends: 0, retries: 0 };

  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    requests.push({ method, url, body: init?.body });

    if (url.endsWith("/leads/lead-1/estimate") && method === "GET") {
      counts.estimateGets += 1;
      if (counts.estimateGets === 1) return response(options.initialEstimate);
      if (options.refetchFailure) return Response.json({ error: { code: "UNAVAILABLE", message: "Read failed." } }, { status: 503 });
      const published = counts.submits > 0 || counts.sends > 0;
      if (published && options.publication?.deferRefetch) return pendingRefetch.promise;
      return response(published ? options.publication?.result ?? options.refetchedEstimate : options.refetchedEstimate);
    }
    if (url.endsWith("/leads/lead-1") && method === "GET") return response(leadFixture);
    if (url.endsWith("/leads/lead-1/estimate") && method === "PUT") {
      counts.saves += 1;
      if (options.failure === "save") return Response.json({ error: { code: "CONFLICT", message: "Save failed." } }, { status: 409 });
      return response(options.savedEstimate ?? options.initialEstimate);
    }
    if (url.endsWith("/leads/lead-1/estimate/submit") && method === "POST") {
      counts.submits += 1;
      if (options.failure === "submit") return Response.json({ error: { code: "CONFLICT", message: "Submit failed." } }, { status: 409 });
      if (options.publication?.endpoint !== "submit") {
        throw new Error("Unexpected low-value submission");
      }
      return response(options.publication.response ?? options.publication.result);
    }
    if (url.endsWith("/estimates/estimate-1/send-client") && method === "POST") {
      counts.sends += 1;
      if (options.publication?.endpoint !== "send") {
        throw new Error("Unexpected high-value send");
      }
      return response(options.publication.response ?? options.publication.result);
    }
    if (url.endsWith("/estimates/estimate-1/client-email/retry") && method === "POST") {
      counts.retries += 1;
      if (!options.retry) throw new Error("Unexpected email retry");
      if (options.retry.conflict) {
        return Response.json(
          { error: { code: "VERSION_CONFLICT", message: "The delivery state changed." } },
          { status: 409 }
        );
      }
      return response(options.retry.result);
    }
    if (url.includes("/estimate-plan-change-requests?") && method === "GET") return response([]);
    if (url.endsWith("/estimates/estimate-1/design-uploads") && method === "GET") return response({ uploads: [], drawings: [] });
    throw new Error(`Unexpected request: ${method} ${url}`);
  });

  return {
    counts,
    requests,
    releaseRefetch() {
      pendingRefetch.resolve(response(options.publication?.result ?? options.refetchedEstimate));
    }
  };
}

function CaptureQueryClient({ capture }: { capture: (client: QueryClient) => void }) {
  capture(useQueryClient());
  return null;
}

function renderWorkspace(extra?: React.ReactNode) {
  let queryClient!: QueryClient;
  const view = renderWithQuery(
    <MemoryRouter initialEntries={["/estimator-sales/leads/lead-1/estimate"]}>
      <CaptureQueryClient capture={(client) => { queryClient = client; }} />
      {extra}
      <Routes>
        <Route
          path="/estimator-sales/leads/:leadId/estimate"
          element={<LeadEstimateWorkspace />}
        />
      </Routes>
    </MemoryRouter>
  );
  return { ...view, queryClient };
}

function RefetchSavedEstimate() {
  const queryClient = useQueryClient();
  return <button type="button" onClick={() => void queryClient.invalidateQueries({ queryKey: leadKeys.estimate("lead-1") })}>Refetch saved estimate</button>;
}

describe("LeadEstimateWorkspace", () => {
  it("refreshes proposal terms after confirming scope without blocking the next draft save", async () => {
    let version = 4;
    let confirmation: EstimateDraft["proposalScope"];
    const initial = estimateFixture("draft");
    const saveVersions: number[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/leads/lead-1")) return response(leadFixture);
      if (url.endsWith("/estimates/estimate-1/proposal-scope") && method === "PUT") {
        const body = JSON.parse(String(init?.body));
        saveVersions.push(body.expectedVersion);
        confirmation = body.confirmation;
        return response({ confirmation, version: ++version });
      }
      if (url.endsWith("/estimate-item-reviews/estimates/estimate-1")) return response({ estimateVersion: version, items: [], total: 0 });
      if (url.endsWith("/leads/lead-1/estimate") && method === "GET") return response({
        ...initial, version, proposalScope: confirmation, proposalPreview: {
          templateVersion: "lisno-proposal-v2", issuedAt: "2026-12-01T19:00:00.000Z", validUntil: "2026-12-17",
          terms: { validityDays: 15, categories: confirmation?.categories ?? [],
            executionWorkingDays: confirmation?.executionWorkingDays ?? null, designApplicable: false,
            materials: [], workflow: [], clauses: [], exclusions: [] }
        }
      });
      if (url.endsWith("/leads/lead-1/estimate") && method === "PUT") {
        const body = JSON.parse(String(init?.body));
        saveVersions.push(body.expectedVersion);
        return response({ ...initial, ...body, proposalScope: confirmation, version: ++version });
      }
      throw new Error("Unexpected estimate request " + method + " " + url);
    });
    const user = userEvent.setup();
    renderWorkspace();
    await user.click(await screen.findByRole("button", { name: "Proposal" }));
    const scope = await screen.findByRole("form", { name: "Confirm proposal scope" });
    expect(screen.getByText(/Provisional issue date 2 Dec 2026.*17 Dec 2026/)).toBeVisible();
    await user.click(within(scope).getByLabelText("Ceiling"));
    await user.type(within(scope).getByLabelText("Execution working days"), "12");
    await user.click(within(scope).getByRole("button", { name: "Confirm scope and schedule" }));
    expect(await screen.findByText("12 working days")).toBeVisible();
    await waitFor(() => expect(screen.getByLabelText("Ceiling")).toBeChecked());
    expect(screen.queryByText(/Reload the latest saved estimate/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(saveVersions).toEqual([4, 5]));
  });

  it.each([false, true])("refreshes the committed project number when submission fails: %s", async (submit) => {
    const unnumbered = { ...estimateFixture("draft"), projectId: "project-numbered" };
    const numbered = { ...unnumbered, projectNumber: "Lisno000021" };
    const harness = installWorkspaceHarness({ initialEstimate: unnumbered, refetchedEstimate: numbered, savedEstimate: numbered, failure: "submit" });
    const { queryClient } = renderWorkspace();
    const invalidations = vi.spyOn(queryClient, "invalidateQueries");
    queryClient.setQueryData(leadKeys.detail("lead-other"), { id: "lead-other", projectNumber: "Lisno000087" });
    const searchedPage = leadKeys.page("estimate", "all");
    queryClient.setQueryData(searchedPage, { items: [], pagination: { total: 0 } });
    expect(queryClient.getQueryState(searchedPage)?.isInvalidated).toBe(false);
    await screen.findByRole("button", { name: "Save draft" });
    expect(screen.queryByText("Project ID not assigned")).not.toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: submit ? "Submit" : "Save draft" }));
    if (submit) await completeSubmissionChecklist(user);
    await waitFor(() => expect(queryClient.getQueryData(leadKeys.estimate("lead-1"))).toMatchObject({ projectNumber: "Lisno000021" }));
    if (submit) expect(await screen.findByText("Submit failed.")).toBeVisible();
    expect(harness.counts.saves).toBe(1);
    expect(queryClient.getQueryData(leadKeys.estimate("lead-1"))).toMatchObject({ projectNumber: "Lisno000021" });
    expect(queryClient.getQueryState(searchedPage)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(leadKeys.estimate("lead-1"))?.isInvalidated).toBe(false);
    expect(harness.counts.estimateGets).toBe(submit ? 2 : 1);
    expect(queryClient.getQueryData(leadKeys.detail("lead-other"))).toMatchObject({ projectNumber: "Lisno000087" });
    for (const key of [["leads"], ["admin-projects"], ["projects"], ["assigned-projects"], ["super-admin-dashboard"]]) {
      expect(invalidations).toHaveBeenCalledWith(expect.objectContaining({ queryKey: key }));
    }
    for (const key of [["quotation", "project-numbered", "detail"], ["estimate-tiers", "project-numbered"], ["procurement", "projects"], ["project-finance", "bucket", "project-numbered"], ["project-manager"], ["execution"], ["project-chat"]]) {
      expect(invalidations).toHaveBeenCalledWith(expect.objectContaining({ queryKey: key }));
    }
    const payload = JSON.parse(String(harness.requests.find(request => request.method === "PUT")?.body));
    expect(payload).not.toHaveProperty("projectNumber");
  });

  it("does not invent a number on failed save and shows the committed value after retry", async () => {
    const unnumbered = estimateFixture("draft");
    const numbered = { ...unnumbered, projectNumber: "Lisno1000000" };
    const options: WorkspaceHarnessOptions = { initialEstimate: unnumbered, refetchedEstimate: numbered, savedEstimate: numbered, failure: "save" };
    installWorkspaceHarness(options);
    const { queryClient } = renderWorkspace();
    await screen.findByRole("button", { name: "Save draft" });
    expect(screen.queryByText("Project ID not assigned")).not.toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByText("Save failed.")).toBeVisible();
    expect(screen.queryByText("Project ID not assigned")).not.toBeInTheDocument();
    expect(screen.queryByText("Project ID: Lisno1000000")).not.toBeInTheDocument();
    options.failure = undefined;
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(queryClient.getQueryData(leadKeys.estimate("lead-1"))).toMatchObject({ projectNumber: "Lisno1000000" }));
    await user.click(screen.getByRole("button", { name: /^(?:Save and edit|Edit|View) baskets$/ }));
    expect(screen.getByText("Project ID: Lisno1000000")).toBeVisible();
  });

  it("retains the saved number when publication and older read responses omit it", async () => {
    const unnumbered = estimateFixture("draft");
    const numbered = { ...unnumbered, projectNumber: "Lisno000032" };
    const published = estimateFixture("sent_to_client");
    const harness = installWorkspaceHarness({ initialEstimate: unnumbered, refetchedEstimate: unnumbered, savedEstimate: numbered,
      publication: { endpoint: "submit", result: published } });
    const { queryClient } = renderWorkspace(<RefetchSavedEstimate />);
    await screen.findByRole("button", { name: "Save draft" });
    expect(screen.queryByText("Project ID not assigned")).not.toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Submit" }));
    await completeSubmissionChecklist(user);
    await waitFor(() => expect(harness.counts.estimateGets).toBeGreaterThan(1));
    expect(queryClient.getQueryData(leadKeys.estimate("lead-1"))).toMatchObject({ projectNumber: "Lisno000032" });
    await user.click(screen.getByRole("button", { name: "Refetch saved estimate" }));
    await waitFor(() => expect(harness.counts.estimateGets).toBeGreaterThan(2));
    expect(queryClient.getQueryData(leadKeys.estimate("lead-1"))).toMatchObject({ projectNumber: "Lisno000032" });
    expect(screen.queryByText("Project ID: Lisno000032")).not.toBeInTheDocument();
  });

  it("shows the current submit failure after a previously failed draft save succeeds", async () => {
    const unnumbered = estimateFixture("draft");
    const numbered = { ...unnumbered, projectNumber: "Lisno000002" };
    const options: WorkspaceHarnessOptions = { initialEstimate: unnumbered, refetchedEstimate: numbered, savedEstimate: numbered, failure: "save" };
    const harness = installWorkspaceHarness(options);
    const { queryClient } = renderWorkspace();
    const user = userEvent.setup();
    await waitFor(() => expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByText("Save failed.")).toBeVisible();
    expect(screen.queryByText("Project ID not assigned")).not.toBeInTheDocument();
    options.failure = "submit";
    await user.click(screen.getByRole("button", { name: "Submit" }));
    await completeSubmissionChecklist(user);
    expect(await screen.findByText("Submit failed.")).toBeVisible();
    expect(screen.queryByText("Save failed.")).not.toBeInTheDocument();
    expect(queryClient.getQueryData(leadKeys.estimate("lead-1"))).toMatchObject({ projectNumber: "Lisno000002" });
    expect(harness.counts.saves).toBe(2);
    expect(harness.counts.submits).toBe(1);
  });

  it("keeps a late draft-save number on the submitted lead after navigation", async () => {
    const pendingSave = deferred<Response>();
    const original = estimateFixture("draft");
    const other = { ...original, id: "estimate-other", projectNumber: "Lisno000087" };
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/leads/lead-1/estimate") && init?.method === "PUT") return pendingSave.promise;
      if (url.endsWith("/leads/lead-1/estimate")) return response(original);
      if (url.endsWith("/leads/lead-other/estimate")) return response(other);
      if (url.endsWith("/leads/lead-1")) return response(leadFixture);
      if (url.endsWith("/leads/lead-other")) return response({ ...leadFixture, id: "lead-other", clientName: "Cedar", projectName: "Cedar Loft", projectNumber: other.projectNumber });
      throw new Error(`Unexpected request: ${url}`);
    });
    let queryClient!: QueryClient;
    renderWithQuery(<MemoryRouter initialEntries={["/estimator-sales/leads/lead-1/estimate"]}>
      <CaptureQueryClient capture={(client) => { queryClient = client; }} />
      <Link to="/estimator-sales/leads/lead-other/estimate">Next lead</Link>
      <Routes><Route path="/estimator-sales/leads/:leadId/estimate" element={<LeadEstimateWorkspace />} /></Routes>
    </MemoryRouter>);
    const user = userEvent.setup();
    await waitFor(() => expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await user.click(screen.getByRole("link", { name: "Next lead" }));
    await waitFor(() => expect(queryClient.getQueryData(leadKeys.estimate("lead-other"))).toMatchObject({ projectNumber: "Lisno000087" }));
    pendingSave.resolve(response({ ...original, projectNumber: "Lisno000021" }));
    await waitFor(() => expect(queryClient.getQueryData(leadKeys.estimate("lead-1"))).toMatchObject({ projectNumber: "Lisno000021" }));
    expect(queryClient.getQueryData(leadKeys.estimate("lead-other"))).toMatchObject({ projectNumber: "Lisno000087" });
    expect(screen.getByRole("button", { name: /^(?:Save and edit|Edit|View) baskets$/ })).toBeVisible();
    expect(screen.queryByText("Project ID: Lisno000021")).not.toBeInTheDocument();
  });

  it("keeps photo-card controls usable after image failure, omits descriptions and counts, and preserves independent keyboard toggles and disclosures", async () => {
    const basketName = "Functional Lights Supply and Installation";
    const description = "Prepare surfaces and apply the specified finishes.\nProtect adjoining furniture during execution.";
    let failRefresh = false;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/leads/lead-1")) return response(leadFixture);
      if (url.endsWith("/leads/lead-1/estimate")) return response(null);
      if (url.includes("/estimation/catalogue?")) {
        if (failRefresh) return Response.json({ error: { code: "UNAVAILABLE", message: "Read failed" } }, { status: 503 });
        return response({ items: [
          { id: "basket-finishes", name: basketName, description, displayOrder: 1, subBaskets: [
            { id: "sub-wall", basketId: "basket-finishes", name: "Wall finish", displayOrder: 1, mainLines: [], temporaryItems: [] }
          ], directTemporaryItems: [] },
          { id: "basket-empty", name: "Electrical Works", description: null, displayOrder: 2, subBaskets: [], directTemporaryItems: [] },
          { id: "basket-legacy", name: "Legacy Description", displayOrder: 3, subBaskets: [], directTemporaryItems: [] }
        ], pagination: { limit: 100, offset: 0, total: 3, hasMore: false }, ineligibleLineCount: 0 });
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    const user = userEvent.setup();
    renderWorkspace();
    const card = await screen.findByRole("article", { name: basketName });
    expect(within(card).getByRole("heading", { name: basketName })).toBeVisible();
    const photo = card.querySelector("img");
    expect(photo).toHaveAttribute("alt", "");
    expect(photo).toHaveAttribute("loading", "lazy");
    expect(photo).toHaveAttribute("width");
    expect(photo).toHaveAttribute("height");
    expect(photo?.getAttribute("src")).not.toMatch(/^https?:/);
    fireEvent.error(photo!);
    expect(card.querySelector("img")).toBeNull();
    expect(within(card).getByRole("heading", { name: basketName })).toBeVisible();
    expect(within(card).queryByText(/Prepare surfaces and apply the specified finishes/)).not.toBeInTheDocument();
    expect(card.querySelector(".configured-estimate-chooser__description")).toBeNull();
    expect(card.querySelector(".configured-estimate-chooser__counts")).toBeNull();
    expect(within(card).queryByText("1 Sub Basket")).not.toBeInTheDocument();
    const add = within(card).getByRole("button", { name: `Add ${basketName}` });
    expect(add).toHaveAttribute("aria-pressed", "false");
    expect(add).toHaveTextContent("Add");
    expect(add).not.toHaveAccessibleDescription();
    expect(add).not.toHaveAttribute("aria-describedby");
    const disclosure = within(card).getByRole("button", { name: `Show ${basketName} details` });
    await user.click(disclosure);
    expect(disclosure).toHaveAttribute("aria-expanded", "true");
    expect(within(card).getByText("Wall finish")).toBeVisible();
    expect(within(card).getByText("0 default Main Lines · 0 default Temporary Items")).toBeVisible();
    expect(add).toHaveAttribute("aria-pressed", "false");
    add.focus();
    await user.keyboard(" ");
    const added = within(card).getByRole("button", { name: `Added ${basketName}` });
    expect(added).toHaveFocus();
    expect(added).toHaveAttribute("aria-pressed", "true");
    expect(added).toHaveTextContent("Added");
    expect(card).toHaveClass("configured-estimate-chooser__item--selected");
    await user.keyboard("{Enter}");
    expect(add).toHaveAttribute("aria-pressed", "false");
    expect(card).not.toHaveClass("configured-estimate-chooser__item--selected");
    expect(disclosure).toHaveAttribute("aria-expanded", "true");
    for (const name of ["Electrical Works", "Legacy Description"]) {
      const undescribed = screen.getByRole("article", { name });
      expect(undescribed.querySelector(".configured-estimate-chooser__description")).toBeNull();
      expect(undescribed.querySelector(".configured-estimate-chooser__counts")).toBeNull();
      expect(within(undescribed).getByRole("button", { name: `Add ${name}` })).toHaveAttribute("aria-pressed", "false");
    }
    const unknownCard = screen.getByRole("article", { name: "Legacy Description" });
    expect(unknownCard.querySelector("img")).toBeNull();
    expect(unknownCard.querySelector('[aria-busy="true"]')).toBeNull();
    expect(within(unknownCard).queryByRole("status")).not.toBeInTheDocument();
    expect(within(unknownCard).queryByText(/loading/i)).not.toBeInTheDocument();
    await user.click(within(unknownCard).getByRole("button", { name: "Add Legacy Description" }));
    expect(within(unknownCard).getByRole("button", { name: "Added Legacy Description" })).toHaveAttribute("aria-pressed", "true");
    await user.click(within(unknownCard).getByRole("button", { name: "Added Legacy Description" }));
    await user.click(within(unknownCard).getByRole("button", { name: "Show Legacy Description details" }));
    expect(within(unknownCard).getByText("No default items in this basket.")).toBeVisible();
    expect(within(unknownCard).getByRole("button", { name: "Add Legacy Description" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByRole("radio", { name: /item type for Main Basket/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    await user.click(add);
    failRefresh = true;
    await user.click(screen.getByRole("button", { name: "Refresh available items" }));
    await screen.findByText("The catalogue refresh failed. The last loaded baskets are shown; retry before adding items.");
    expect(within(card).getByRole("button", { name: `Added ${basketName}` })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Add Electrical Works" })).toBeDisabled();
    const selection = screen.getByRole("region", { name: "Basket selection" });
    expect(within(selection).getByRole("status")).toHaveTextContent("1 selected");
    expect(within(selection).getByRole("button", { name: "Clear all" })).toBeDisabled();
    expect(within(selection).getByRole("button", { name: "Continue to item selection" })).toBeDisabled();
    expect(screen.getByRole("searchbox", { name: "Search baskets" })).toBeEnabled();
    expect(disclosure).toBeEnabled();
    await user.click(disclosure);
    expect(disclosure).toHaveAttribute("aria-expanded", "false");
    expect(within(card).getByRole("button", { name: `Added ${basketName}` })).toHaveAttribute("aria-pressed", "true");
    const search = screen.getByRole("searchbox", { name: "Search baskets" });
    await user.type(search, "functional");
    failRefresh = false;
    await user.click(screen.getByRole("button", { name: "Refresh available items" }));
    await waitFor(() => expect(screen.getByRole("button", { name: `Added ${basketName}` })).toBeEnabled());
    expect(search).toHaveValue("functional");
    expect(screen.queryByRole("article", { name: "Electrical Works" })).not.toBeInTheDocument();
    expect(within(selection).getByRole("status")).toHaveTextContent("1 selected");
    expect(within(selection).getByRole("button", { name: "Clear all" })).toBeEnabled();
  });

  it("searches loaded basket names in configured order without requests and continues with selections hidden by the filter", async () => {
    const requests: Array<{ url: string; method: string }> = [];
    const baskets = [
      { id: "basket-zinc", name: "Zinc finishes", displayOrder: 1, subBaskets: [], directTemporaryItems: [] },
      { id: "basket-paint", name: "Painting", displayOrder: 2, subBaskets: [], directTemporaryItems: [] },
      { id: "basket-ceiling", name: "Ceiling finishes", displayOrder: 3, subBaskets: [], directTemporaryItems: [] }
    ];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      requests.push({ url, method: init?.method ?? "GET" });
      if (url.endsWith("/leads/lead-1")) return response(leadFixture);
      if (url.endsWith("/leads/lead-1/estimate")) return response(null);
      if (url.includes("/estimation/catalogue?")) return response({ items: baskets,
        pagination: { limit: 100, offset: 0, total: 3, hasMore: false }, ineligibleLineCount: 0 });
      throw new Error(`Unexpected request: ${url}`);
    });
    const user = userEvent.setup();
    renderWorkspace();
    await screen.findByRole("article", { name: "Zinc finishes" });
    const selection = screen.getByRole("region", { name: "Basket selection" });
    const count = within(selection).getByRole("status");
    const continueButton = within(selection).getByRole("button", { name: "Continue to item selection" });
    expect(count).toHaveTextContent("0 selected");
    expect(within(selection).getByRole("button", { name: "Clear all" })).toBeDisabled();
    expect(continueButton).toBeDisabled();
    expect(screen.getAllByRole("button", { name: "Continue to item selection" })).toHaveLength(1);
    expect(screen.getAllByRole("article").map((card) => within(card).getByRole("heading").textContent)).toEqual(baskets.map((basket) => basket.name));
    await user.click(screen.getByRole("button", { name: "Add Zinc finishes" }));
    await user.click(screen.getByRole("button", { name: "Add Painting" }));
    expect(count).toHaveTextContent("2 selected");
    expect(continueButton).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Select rooms" }));
    await user.click(screen.getByRole("checkbox", { name: "Living & Dining" }));
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(continueButton).toBeEnabled();

    const search = screen.getByRole("searchbox", { name: "Search baskets" });
    expect(search).toHaveAttribute("placeholder", "Search baskets...");
    const readsBeforeSearch = requests.length;
    await user.type(search, "  FiNiShEs  ");
    expect(screen.getAllByRole("article").map((card) => within(card).getByRole("heading").textContent)).toEqual(["Zinc finishes", "Ceiling finishes"]);
    expect(screen.queryByRole("article", { name: "Painting" })).not.toBeInTheDocument();
    expect(count).toHaveTextContent("2 selected");
    expect(screen.getByRole("button", { name: "Added Zinc finishes" })).toHaveAttribute("aria-pressed", "true");
    expect(continueButton).toBeEnabled();
    await user.clear(search);
    await user.type(search, "not-in-this-catalogue");
    expect(screen.getByText("No baskets match your search.")).toBeVisible();
    expect(screen.queryByText("No active Main Baskets are available in the estimator catalogue.")).not.toBeInTheDocument();
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
    expect(count).toHaveTextContent("2 selected");
    expect(continueButton).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Clear search" }));
    expect(search).toHaveValue("");
    expect(screen.getAllByRole("article").map((card) => within(card).getByRole("heading").textContent)).toEqual(baskets.map((basket) => basket.name));
    expect(screen.getByRole("button", { name: "Added Painting" })).toHaveAttribute("aria-pressed", "true");
    await user.type(search, "ceiling");
    expect(screen.queryByRole("article", { name: "Zinc finishes" })).not.toBeInTheDocument();
    expect(screen.queryByRole("article", { name: "Painting" })).not.toBeInTheDocument();
    expect(requests).toHaveLength(readsBeforeSearch);
    await user.click(continueButton);
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add items" })).toBeEnabled();
    expect(screen.queryByRole("region", { name: "Zinc finishes" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Painting" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Ceiling finishes" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Basket selection" })).not.toBeInTheDocument();
    expect(requests.every((request) => request.method === "GET")).toBe(true);
  });

  it("blocks editing when the saved estimate read fails", async () => {
    const requests: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      requests.push(url);
      if (url.endsWith("/leads/lead-1")) return response(leadFixture);
      if (url.endsWith("/leads/lead-1/estimate")) return Response.json({ error: { code: "UNAVAILABLE", message: "Read failed." } }, { status: 503 });
      throw new Error(`Unexpected request: ${url}`);
    });
    renderWorkspace();
    expect(await screen.findByText("We couldn't load the saved estimate. Retry before making changes.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Retry estimate" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Save draft" })).not.toBeInTheDocument();
    expect(requests.some((url) => url.includes("/estimation/catalogue?"))).toBe(false);
  });

  it("clears rooms and configured line state when the mounted route changes leads", async () => {
    const savedA = {
      id: "estimate-a", version: 2, propertyType: "Villa", bedroomCount: 5, rooms: [{ id: "room-a", label: "Master Bedroom", icon: "", typeId: "master", sqft: 200, length: null, width: null }],
      scopes: [], selectedMainBasketIds: ["basket-a"], status: "draft", approvalRequired: false,
      lineItems: [{ id: "saved-line-a", source: "configuration", catalogueId: "line-a", roomId: "room-a", roomName: "Master Bedroom", mainBasketId: "basket-a", mainBasketName: "Joinery", subBasketId: "sub-a", subBasketName: "Wardrobes", mainLineId: "line-a", mainLineName: "Wardrobe carcass", revisionId: "revision-a", uomId: "uom-a", uomCode: "SQFT", uomName: "sq ft", uomDecimalScale: 2, unit: "sq ft", specification: null, rate: 80, ratePaise: 8000, amount: 80, amountPaise: 8000, quantity: 1, included: true }],
      subtotal: 80, gst: 14.4, total: 94.4
    };
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/leads/lead-a/estimate")) return response(savedA);
      if (url.endsWith("/leads/lead-b/estimate")) return response(null);
      if (url.endsWith("/leads/lead-a") || url.endsWith("/leads/lead-b")) return response({ ...leadFixture, propertyType: url.endsWith("lead-a") ? "Villa" : "Penthouse", clientName: url.endsWith("lead-a") ? "Asha Shah" : "Rhea Kapoor" });
      if (url.includes("/estimation/catalogue?")) return response({ items: [], pagination: { limit: 100, offset: 0, total: 0, hasMore: false }, ineligibleLineCount: 0 });
      throw new Error(`Unexpected request: ${url}`);
    });
    const user = userEvent.setup();
    renderWithQuery(<MemoryRouter initialEntries={["/estimator-sales/leads/lead-a/estimate"]}>
      <Link to="/estimator-sales/leads/lead-b/estimate">Next lead</Link>
      <Routes><Route path="/estimator-sales/leads/:leadId/estimate" element={<LeadEstimateWorkspace />} /></Routes>
    </MemoryRouter>);
    const unavailableSaved = await screen.findByRole("region", { name: "Saved items unavailable in current Configuration" });
    expect(within(unavailableSaved).getByText("Wardrobe carcass")).toBeVisible();
    await user.click(screen.getByRole("button", { name: /^(?:Save and edit|Edit|View) baskets$/ }));
    expect(screen.getByRole("spinbutton", { name: "Number of bedrooms" })).toHaveValue(5);
    await user.click(screen.getByRole("link", { name: "Next lead" }));
    expect(await screen.findByRole("heading", { name: "Configure estimate" })).toBeVisible();
    expect(screen.queryByText("Wardrobe carcass")).not.toBeInTheDocument();
    expect(screen.queryByText("Master Bedroom")).not.toBeInTheDocument();
    expect(screen.getByRole("spinbutton", { name: "Number of bedrooms" })).toHaveValue(null);
    expect(screen.getByRole("button", { name: "Property type: Penthouse" })).toBeVisible();
  });

  it("refreshes a saved Main Line from Configuration without losing estimate inputs", async () => {
    const storedLine = {
      id: "saved-paint", source: "configuration", catalogueId: "line-paint", roomId: "room-living", roomName: "Living & Dining",
      mainBasketId: "basket-paint", mainBasketName: "Painting", subBasketId: "sub-paint", subBasketName: "Interior",
      mainLineId: "line-paint", mainLineName: "Old painting", revisionId: "revision-one", uomId: "uom-sqft", uomCode: "SQFT",
      uomName: "sq ft", uomDecimalScale: 2, unit: "sq ft", specification: null, rate: 80, ratePaise: 8000,
      quantity: 2, included: true, amount: 160, amountPaise: 16000, classification: "special"
    };
    const stored = {
      id: "estimate-paint", version: 2, propertyType: "2BHK", rooms: [{ id: "room-living", label: "Living & Dining", typeId: "living", icon: "", sqft: 200, length: null, width: null }],
      scopes: [], selectedMainBasketIds: ["basket-paint"], selectedMainBasketClassifications: [{ mainBasketId: "basket-paint", classification: "special" }],
      lineItems: [storedLine], subtotal: 160, gst: 28.8, total: 188.8, status: "draft", approvalRequired: false
    };
    let catalogueVersion = 1;
    let savedReads = 0;
    const saves: Array<Record<string, unknown>> = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/leads/lead-1") && method === "GET") return response(leadFixture);
      if (url.endsWith("/leads/lead-1/estimate") && method === "GET") {
        savedReads += 1;
        return response(catalogueVersion === 1 ? stored : { ...stored, lineItems: [{ ...storedLine,
          mainLineName: "Updated painting", revisionId: "revision-two" }] });
      }
      if (url.includes("/estimation/catalogue?") && method === "GET") return response({
        items: [{ id: "basket-paint", name: "Painting", displayOrder: 1, subBaskets: [{ id: "sub-paint", basketId: "basket-paint", name: "Interior", displayOrder: 1,
          mainLines: [{ id: "line-paint", mainLineId: "line-paint", basketId: "basket-paint", subBasketId: "sub-paint", name: catalogueVersion === 1 ? "Old painting" : "Updated painting", displayOrder: 1,
            revisionId: catalogueVersion === 1 ? "revision-one" : "revision-two", inHouseBaseRatePaise: catalogueVersion === 1 ? 7500 : 9500,
            modeBaseRatesPaise: { pmc: 7000, sub_vendor: catalogueVersion === 1 ? 7500 : 9500, in_house: 10000 },
            uom: { id: "uom-sqft", code: "SQFT", name: "sq ft", decimalScale: 2 } }] }] }],
        pagination: { limit: 100, offset: 0, total: 1, hasMore: false }, ineligibleLineCount: 0
      });
      if (url.endsWith("/leads/lead-1/estimate") && method === "PUT") {
        saves.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
        return response({ ...stored, version: 3 });
      }
      throw new Error(`Unexpected request: ${method} ${url}`);
    });
    const user = userEvent.setup();
    renderWorkspace(<RefetchSavedEstimate />);
    expect(await screen.findByRole("checkbox", { name: /Old painting/ })).toBeChecked();
    expect(screen.getByRole("textbox", { name: /Selling rate.*Old painting/ })).toBeDisabled();
    await user.clear(screen.getByRole("spinbutton", { name: /Quantity.*Old painting/ }));
    await user.type(screen.getByRole("spinbutton", { name: /Quantity.*Old painting/ }), "2.5");
    catalogueVersion = 2;
    await user.click(screen.getByRole("button", { name: "Refetch saved estimate" }));
    await waitFor(() => expect(savedReads).toBe(2));
    expect(screen.getByRole("textbox", { name: /Selling rate.*Old painting/ })).toHaveValue("94.4");
    await user.click(screen.getAllByRole("button", { name: "Refresh available items" })[0]!);
    expect(await screen.findByRole("checkbox", { name: /Updated painting/ })).toBeChecked();
    expect(screen.getByRole("textbox", { name: /Selling rate.*Updated painting/ })).toHaveValue("94.4");
    expect(screen.getByRole("spinbutton", { name: /Quantity.*Updated painting/ })).toHaveValue(2.5);
    expect(screen.queryByRole("radio", { name: /Special item type/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(saves).toHaveLength(1));
    expect(saves[0]!.lineItems).toEqual(expect.arrayContaining([expect.objectContaining({
      id: "saved-paint", mainLineId: "line-paint", revisionId: "revision-two", quantity: 2.5,
      classification: "special", ratePaise: 8000
    })]));
    expect(saves[0]!.selectedMainBasketClassifications).toEqual([{ mainBasketId: "basket-paint", classification: "special" }]);
    await user.click(screen.getByRole("button", { name: /^(?:Save and edit|Edit|View) baskets$/ }));
    expect(screen.queryByRole("radio", { name: /item type for Main Basket/ })).not.toBeInTheDocument();
    expect(screen.queryByText("Item type:")).not.toBeInTheDocument();
  });

  it("builds a new estimate from configured baskets with read-only prices and saves exact paise", async () => {
    const catalogue = {
      items: [{ id: "basket-joinery", name: "Joinery", displayOrder: 1, subBaskets: [{
        id: "sub-wardrobes", basketId: "basket-joinery", name: "Wardrobes", displayOrder: 1,
        mainLines: [{ id: "line-carcass", showByDefault: true, mainLineId: "line-carcass", basketId: "basket-joinery", subBasketId: "sub-wardrobes", name: "Wardrobe carcass", displayOrder: 1, revisionId: "revision-3", itemVersion: 5, revisionVersion: 3,
          pmcPricing: pmcPricingFixture(9000), modeBaseRatesPaise: { pmc: 9000, sub_vendor: 8005, in_house: 10000 }, uom: { id: "uom-sqft", code: "SQFT", name: "sq ft", decimalScale: 2 } }]
      }] }],
      pagination: { limit: 100, offset: 0, total: 1, hasMore: false }, ineligibleLineCount: 0
    };
    const saves: Array<Record<string, unknown>> = [];
    let savedEstimate: Record<string, unknown> | null = null;
    let savedVersion = 0;
    let estimateGets = 0;
    let conflictOnNextSave = false;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/leads/lead-1") && method === "GET") return response(leadFixture);
      if (url.endsWith("/leads/lead-1/estimate") && method === "GET") {
        estimateGets += 1;
        return response(savedEstimate);
      }
      if (url.includes("/estimation/catalogue?") && method === "GET") return response(catalogue);
      if (url.includes("/estimation/catalogue/recommendations?") && method === "GET")
        return recommendationsWithoutRules(url, catalogue.items[0].subBaskets[0].mainLines);
      if (url.endsWith("/leads/lead-1/estimate") && method === "PUT") {
        const payload = JSON.parse(String(init?.body)) as Record<string, unknown>;
        saves.push(payload);
        if (conflictOnNextSave) return Response.json({ error: {
          code: "ESTIMATE_VERSION_CONFLICT", message: "This estimate changed. Refresh it before saving again."
        } }, { status: 409 });
        savedVersion += 1;
        const line = (payload.lineItems as Array<Record<string, unknown>>)[0]!;
        const ratePaise = line.ratePaise as number | null;
        const amountPaise = ratePaise === null ? null : Math.round(ratePaise * (line.quantity as number));
        const subtotalPaise = amountPaise ?? 0;
        savedEstimate = {
          id: "estimate-configured", version: savedVersion, ...payload, projectNumber: "Lisno000001",
          lineItems: [{ ...line, id: "estimate-line-stable", sourceItemVersion: line.itemVersion, sourceRevisionVersion: line.revisionVersion,
            mainBasketName: "Joinery", subBasketName: "Wardrobes", mainLineName: "Wardrobe carcass", uomName: "sq ft", uomCode: "SQFT", uomDecimalScale: 2, unit: "sq ft", specification: null, rate: ratePaise === null ? null : ratePaise / 100, amount: amountPaise === null ? null : amountPaise / 100, amountPaise }],
          subtotalPaise, gstPaise: Math.round(subtotalPaise * .18), totalPaise: subtotalPaise + Math.round(subtotalPaise * .18),
          subtotal: subtotalPaise / 100, gst: Math.round(subtotalPaise * .18) / 100, total: (subtotalPaise + Math.round(subtotalPaise * .18)) / 100,
          status: "draft", approvalRequired: false
        };
        return response(savedEstimate);
      }
      if (url.endsWith("/leads/lead-1/estimate/submit") && method === "POST") {
        return Response.json({ error: { code: "ESTIMATE_LOCKED", message: "Submission failed." } }, { status: 409 });
      }
      throw new Error(`Unexpected request: ${method} ${url}`);
    });
    const user = userEvent.setup();
    renderWorkspace();

    expect(await screen.findByRole("heading", { name: "Main Baskets" })).toBeVisible();
    const configureHeader = screen.getByRole("heading", { name: "Configure estimate" }).closest("header")!;
    expect(configureHeader).not.toContainElement(screen.getByRole("link", { name: "Back to Asha Shah" }));
    await user.click(screen.getByRole("button", { name: "Select rooms" }));
    await user.click(screen.getByRole("checkbox", { name: "Living & Dining" }));
    await user.click(screen.getByRole("button", { name: "Done" }));
    await user.click(screen.getByRole("button", { name: /^(?:Add|Added) Joinery$/ }));
    expect(screen.queryByRole("radio", { name: /item type for Main Basket/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Continue to item selection" }));

    await addConfiguredItem(user, "Wardrobe carcass");
    await user.type(screen.getByRole("spinbutton", { name: /Quantity.*Wardrobe carcass/ }), "1");
    expect(screen.getByRole("region", { name: "Joinery" })).toBeVisible();
    expect(screen.getByRole("region", { name: "Wardrobes" })).toBeVisible();
    expect(screen.getByRole("textbox", { name: /Selling rate.*Wardrobe carcass/ })).toHaveAccessibleName(/sq ft/);
    expect(screen.queryByText("False ceiling")).not.toBeInTheDocument();
    const builderHeader = screen.getByRole("button", { name: /^(?:Save and edit|Edit|View) baskets$/ }).parentElement!;
    expect(within(builderHeader).getByRole("button", { name: /^(?:Save and edit|Edit|View) baskets$/ })).toBeEnabled();
    expect(screen.getAllByRole("button", { name: /^(?:Save and edit|Edit|View) baskets$/ })).toHaveLength(1);
    expect(screen.queryByText("Project ID not assigned")).not.toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.queryByRole("radio", { name: /Special item type/ })).not.toBeInTheDocument();
    for (const view of ["Summary", "Proposal"]) {
      await user.click(screen.getByRole("button", { name: view }));
      const header = screen.getByRole("button", { name: /^(?:Save and edit|Edit|View) baskets$/ }).parentElement!;
      expect(header).toContainElement(screen.getByRole("navigation", { name: "Estimate views" }));
      expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
      expect(screen.queryByText("Project ID not assigned")).not.toBeInTheDocument();
    }
    await user.click(screen.getByRole("button", { name: "Estimate Builder" }));
    expect(screen.queryByRole("radio", { name: /Special item type/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^(?:Save and edit|Edit|View) baskets$/ })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: /^(?:Save and edit|Edit|View) baskets$/ }));
    expect((await screen.findByRole("heading", { name: "Configure estimate" })).closest("header")).not.toContainElement(screen.getByRole("link", { name: "Back to Asha Shah" }));
    expect(screen.queryByRole("radio", { name: /item type for Main Basket/ })).not.toBeInTheDocument();
    expect(saves).toHaveLength(1);
    expect(saves[0]!.lineItems).toEqual([expect.objectContaining({ mainLineId: "line-carcass", ratePaise: 8005, included: true })]);
    await user.click(screen.getByRole("button", { name: "Continue to item selection" }));
    expect(screen.queryByRole("radio", { name: /Special item type/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: /Wardrobe carcass/ }));
    expect(screen.queryByRole("radio", { name: /Special item type for Joinery, Wardrobes, Wardrobe carcass in Living & Dining/ })).not.toBeInTheDocument();
    await addConfiguredItem(user, "Wardrobe carcass");
    expect(screen.queryByRole("radio", { name: /Special item type/ })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /Selling rate.*Wardrobe carcass/ })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: /Selling rate.*Wardrobe carcass/ })).toHaveValue("94.46");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(saves).toHaveLength(2));
    expect((saves[1]!.lineItems as Array<Record<string, unknown>>)[0]).toMatchObject({
      source: "configuration", catalogueId: "line-carcass", mainBasketId: "basket-joinery",
      subBasketId: "sub-wardrobes", mainLineId: "line-carcass", revisionId: "revision-3",
      uomId: "uom-sqft", ratePaise: 8005, quantity: 1, included: true, classification: "standard", itemVersion: 5, revisionVersion: 3
    });
    expect(saves[1]!.selectedMainBasketIds).toEqual(["basket-joinery"]);
    expect(saves[1]!.selectedMainBasketClassifications).toEqual([{ mainBasketId: "basket-joinery", classification: "standard" }]);
    expect(await screen.findByText("Estimate draft saved.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: /^(?:Save and edit|Edit|View) baskets$/ }));
    expect(screen.getByText("Project ID: Lisno000001")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Return to saved items" }));
    expect(saves[1]).not.toHaveProperty("projectNumber");
    expect(estimateGets).toBe(1);

    const quantity = await screen.findByRole("spinbutton", { name: /Quantity.*Wardrobe carcass/ });
    await user.clear(quantity);
    await user.type(quantity, "1.25");
    const rate = screen.getByRole("textbox", { name: /Selling rate.*Wardrobe carcass/ });
    expect(rate).toBeDisabled();
    expect(rate).toHaveValue("94.46");
    expect(screen.getByRole("button", { name: "Submit" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(saves).toHaveLength(3));
    expect((saves[2]!.lineItems as Array<Record<string, unknown>>)[0]).toMatchObject({
      id: "estimate-line-stable", quantity: 1.25, ratePaise: 8005
    });
    expect(saves[2]!.expectedVersion).toBe(2);

    await waitFor(() => expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled());
    conflictOnNextSave = true;
    await user.clear(quantity);
    await user.type(quantity, "2");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByText("This estimate changed elsewhere. Reload the latest saved estimate before editing it again.")).toBeVisible();
    expect(screen.getByRole("textbox", { name: /Selling rate.*Wardrobe carcass/ })).toHaveValue("94.46");
    expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Reload saved estimate (discard edits)" }));
    await waitFor(() => expect(screen.getByRole("textbox", { name: /Selling rate.*Wardrobe carcass/ })).toHaveValue("94.46"));
    expect(screen.queryByRole("radio", { name: /Special item type/ })).not.toBeInTheDocument();
    expect(estimateGets).toBe(2);

    conflictOnNextSave = false;
    await waitFor(() => expect(screen.getByRole("button", { name: "Submit" })).not.toHaveAttribute("aria-describedby"));
    await user.click(screen.getByRole("button", { name: "Submit" }));
    await completeSubmissionChecklist(user);
    expect(await screen.findByText("Your changes are saved, but submission could not be confirmed. Check the latest estimate and retry Submit if it is still editable.")).toBeVisible();
    expect(saves[4]!.expectedVersion).toBe(3);
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(saves).toHaveLength(6));
    expect(saves[5]!.expectedVersion).toBe(4);
    await waitFor(() => expect(screen.queryByText("The estimate action could not be completed. Check the current workflow state and try again.")).not.toBeInTheDocument());
  });

  it("starts a new configured estimate line at its Sub-Vendor base rate", async () => {
    const catalogue = { items: [{ id: "basket-pop", name: "POP / Gypsum", displayOrder: 1,
      subBaskets: [{ id: "sub-na", basketId: "basket-pop", name: "NA", displayOrder: 1,
        mainLines: [{ id: "line-pop", showByDefault: true, mainLineId: "line-pop", basketId: "basket-pop", subBasketId: "sub-na",
          name: "POP false ceiling", displayOrder: 1, revisionId: "revision-pop", inHouseBaseRatePaise: 115_000,
          pmcPricing: pmcPricingFixture(95_000), modeBaseRatesPaise: { pmc: 95_000, sub_vendor: 105_000, in_house: 115_000 },
          uom: { id: "uom-sq", code: "SQFT", name: "sq ft", decimalScale: 2 } }] }] }],
      pagination: { limit: 100, offset: 0, total: 1, hasMore: false }, ineligibleLineCount: 0 };
    let savedInput: Record<string, unknown> | null = null;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/leads/lead-1") && method === "GET") return response(leadFixture);
      if (url.endsWith("/leads/lead-1/estimate") && method === "GET") return response(null);
      if (url.includes("/estimation/catalogue?") && method === "GET") return response(catalogue);
      if (url.endsWith("/leads/lead-1/estimate") && method === "PUT") {
        savedInput = JSON.parse(String(init?.body)) as Record<string, unknown>;
        const submittedLine = (savedInput.lineItems as Array<Record<string, unknown>>)[0]!;
        return response({ ...savedInput, lineItems: [{ ...submittedLine, id: "saved-pop",
          mainBasketName: "POP / Gypsum", subBasketName: "NA", mainLineName: "POP false ceiling",
          uomCode: "SQFT", uomName: "sq ft", uomDecimalScale: 2, unit: "sq ft",
          rate: 1050, amount: 1050, amountPaise: 105_000 }],
          id: "estimate-pop", version: 1, status: "draft",
          approvalRequired: false, subtotal: 1050, gst: 189, total: 1239 });
      }
      throw new Error(`Unexpected request: ${method} ${url}`);
    });
    const user = userEvent.setup();
    renderWorkspace();
    await screen.findByRole("heading", { name: "Main Baskets" });
    await user.click(screen.getByRole("button", { name: "Select rooms" }));
    await user.click(screen.getByRole("checkbox", { name: "Living & Dining" }));
    await user.click(screen.getByRole("button", { name: "Done" }));
    await user.click(screen.getByRole("button", { name: /^(?:Add|Added) POP \/ Gypsum$/ }));
    await user.click(screen.getByRole("button", { name: "Continue to item selection" }));
    await addConfiguredItem(user, "POP false ceiling");
    const rate = screen.getByRole("textbox", { name: /Selling rate.*POP false ceiling/ });
    expect(rate).toHaveValue("1239");
    const quantity = screen.getByRole("spinbutton", { name: /Quantity.*POP false ceiling/ });
    expect(quantity).toHaveValue(null);
    await user.type(quantity, "1");
    expect(screen.getByRole("button", { name: "Submit" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(savedInput).not.toBeNull());
    expect((savedInput!.lineItems as Array<Record<string, unknown>>)[0]).toMatchObject({
      mainLineId: "line-pop", ratePaise: 105_000, quantity: 1, included: true, pricingMode: "sub_vendor", rateSource: "configuration"
    });
  });

  it("shows modes only after inclusion and preserves choices across hiding, basket reselection and save/reload", async () => {
    const user = userEvent.setup();
    const catalogue = { items: [{ id: "basket-pop", name: "POP / Gypsum", displayOrder: 1,
      subBaskets: [{ id: "sub-na", basketId: "basket-pop", name: "NA", displayOrder: 1,
        mainLines: [
          { id: "line-pop", showByDefault: true, mainLineId: "line-pop", basketId: "basket-pop", subBasketId: "sub-na", name: "POP false ceiling",
            displayOrder: 1, revisionId: "revision-pop", itemVersion: 1, revisionVersion: 1,
            pmcPricing: pmcPricingFixture(12000), modeBaseRatesPaise: { pmc: 12000, sub_vendor: 15000, in_house: 18000 },
            uom: { id: "uom-sq", code: "SQFT", name: "sq ft", decimalScale: 2 } },
          { id: "line-cove", showByDefault: true, mainLineId: "line-cove", basketId: "basket-pop", subBasketId: "sub-na", name: "Cove in Gypsum",
            displayOrder: 2, revisionId: "revision-cove", itemVersion: 1, revisionVersion: 1,
            pmcPricing: pmcPricingFixture(5050), modeBaseRatesPaise: { pmc: 5050, sub_vendor: 7550, in_house: 10550 },
            uom: { id: "uom-rft", code: "RFT", name: "Rft", decimalScale: 1 } }
        ] }] }], pagination: { limit: 100, offset: 0, total: 1, hasMore: false }, ineligibleLineCount: 0 };
    let savedEstimate: Record<string, unknown> | null = {
      id: "estimate-preview", version: 1, propertyType: "2BHK", status: "draft", approvalRequired: false,
      rooms: [{ id: "room-living", label: "Living & Dining", typeId: "living", sqft: 300 },
        { id: "room-bedroom", label: "Bedroom 1", typeId: "bedroom", sqft: 150 }],
      scopes: [], selectedMainBasketIds: ["basket-pop"], subtotal: 150, gst: 27, total: 177,
      lineItems: [{ id: "saved-room-living-line-pop", source: "configuration", itemType: "main_line", catalogueId: "line-pop",
        mainLineId: "line-pop", roomId: "room-living", roomName: "Living & Dining", mainBasketId: "basket-pop", mainBasketName: "POP / Gypsum",
        subBasketId: "sub-na", subBasketName: "NA", mainLineName: "POP false ceiling", revisionId: "revision-pop", sourceItemVersion: 1, sourceRevisionVersion: 1,
        uomId: "uom-sq", uomCode: "SQFT", uomName: "sq ft", uomDecimalScale: 2, unit: "sq ft", specification: null,
        classification: "special", pricingMode: "sub_vendor", rateSource: "configuration", modeTier: "signature",
        included: true, quantity: 1, rate: 150, ratePaise: 15000, amount: 150, amountPaise: 15000 }]
    };
    const saves: Array<Record<string, unknown>> = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/leads/lead-1") && method === "GET") return response(leadFixture);
      if (url.endsWith("/leads/lead-1/estimate") && method === "GET") return response(savedEstimate);
      if (url.includes("/estimation/catalogue?")) return response(catalogue);
      if (url.includes("/estimation/catalogue/recommendations?")) return response({ sources:
        catalogue.items[0].subBaskets[0].mainLines.map(line => ({ mainLineId: line.mainLineId, revisionId: line.revisionId,
          itemVersion: line.itemVersion, revisionVersion: line.revisionVersion, available: true, rules: [], guidance: [] })) });
      if (url.endsWith("/leads/lead-1/estimate") && method === "PUT") {
        const payload = JSON.parse(String(init?.body)) as Record<string, unknown>;
        saves.push(payload);
        savedEstimate = { ...payload, id: "estimate-preview", version: saves.length, status: "draft", approvalRequired: false,
          subtotal: 225.5, gst: 40.59, total: 266.09,
          lineItems: (payload.lineItems as Array<Record<string, unknown>>).map((line) => {
            const source = catalogue.items[0]!.subBaskets[0]!.mainLines.find((entry) => entry.mainLineId === line.mainLineId)!;
            const amountPaise = line.included ? Math.round(Number(line.ratePaise) * Number(line.quantity)) : 0;
            return { ...line, id: `saved-${line.roomId}-${line.mainLineId}`, mainBasketName: "POP / Gypsum", subBasketName: "NA",
              mainLineName: source.name, sourceItemVersion: 1, sourceRevisionVersion: 1, uomCode: source.uom.code,
              uomName: source.uom.name, uomDecimalScale: source.uom.decimalScale, unit: source.uom.name, specification: null,
              rate: Number(line.ratePaise) / 100, amountPaise, amount: amountPaise / 100 };
          }) };
        return response(savedEstimate);
      }
      throw new Error(`Unexpected request: ${method} ${url}`);
    });
    const view = renderWorkspace();
    const initialSelection = await screen.findByRole("checkbox", { name: /POP false ceiling/ });
    await waitFor(() => {
      expect(initialSelection).toBeEnabled();
      expect(initialSelection).toBeChecked();
      expect(screen.getByRole("switch", { name: /PMC pricing mode/ })).toBeEnabled();
    });
    await user.click(screen.getByRole("checkbox", { name: /POP false ceiling/ }));
    expect(screen.queryByRole("radio", { name: /Special item type/ })).not.toBeInTheDocument();
    const row = () => screen.getByText("POP false ceiling").closest(".configured-estimate-line") as HTMLElement;
    expect(screen.getAllByRole("checkbox").every(checkbox => !(checkbox as HTMLInputElement).checked)).toBe(true);
    await addConfiguredItem(user, "POP false ceiling");
    expect(within(row()).queryByRole("radio", { name: /Special item type/ })).not.toBeInTheDocument();
    await user.click(within(row()).getByRole("switch", { name: /PMC pricing mode/ }));
    const rate = within(row()).getByRole("textbox", { name: /Selling rate/ });
    expect(rate).toHaveValue("28.32");
    expect(rate).toBeDisabled();
    fireEvent.change(rate, { target: { value: "177.35" } });
    expect(rate).toHaveValue("28.32");
    await user.clear(within(row()).getByRole("spinbutton", { name: /Quantity/ }));
    await user.type(within(row()).getByRole("spinbutton", { name: /Quantity/ }), "1.25");
    await user.click(within(row()).getByRole("checkbox"));
    expect(screen.getByRole("checkbox", { name: /POP false ceiling/ })).not.toBeChecked();

    expect(screen.getByText("₹0 total incl. GST")).toBeVisible();
    await user.click(screen.getByRole("button", { name: /^(?:Save and edit|Edit|View) baskets$/ }));
    await screen.findByRole("heading", { name: "Configure estimate" });
    expect(saves).toHaveLength(1);
    expect(saves[0]!.lineItems).toEqual([expect.objectContaining({ mainLineId: "line-pop", classification: "special", pricingMode: "pmc", included: false })]);
    expect(screen.queryByRole("radio", { name: /item type for Main Basket/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^(?:Add|Added) POP \/ Gypsum$/ }));
    await user.click(screen.getByRole("button", { name: /^(?:Add|Added) POP \/ Gypsum$/ }));
    await user.click(screen.getByRole("button", { name: "Continue to item selection" }));
    expect(screen.getByRole("checkbox", { name: /POP false ceiling/ })).not.toBeChecked();
    await addConfiguredItem(user, "POP false ceiling");
    expect(within(row()).queryByRole("radio", { name: /Special item type/ })).not.toBeInTheDocument();
    expect(within(row()).getByRole("switch", { name: /PMC pricing mode/ })).toBeChecked();
    expect(within(row()).getByRole("textbox", { name: /Selling rate/ })).toHaveValue("28.32");
    expect(screen.getByRole("checkbox", { name: /Cove in Gypsum/ })).not.toBeChecked();
    await user.click(within(row()).getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /Bedroom 1.*₹0/ }));
    expect(screen.getAllByRole("checkbox").every(checkbox => !(checkbox as HTMLInputElement).checked)).toBe(true);
    await addConfiguredItem(user, "POP false ceiling");
    expect(within(row()).getByRole("textbox", { name: /Selling rate/ })).toHaveValue("177");
    await user.click(within(row()).getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /Living & Dining.*₹0/ }));
    await addConfiguredItem(user, "POP false ceiling");
    await addConfiguredItem(user, "Cove in Gypsum");
    const coveQuantity = screen.getByRole("spinbutton", { name: /Quantity.*Cove in Gypsum/ });
    expect(coveQuantity).toHaveValue(null);
    expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
    await user.type(coveQuantity, "1");
    expect(screen.getByText("₹124 total incl. GST")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Estimate draft saved.");
    expect(saves[1]!.lineItems).toHaveLength(2);
    expect(saves[1]!.lineItems).toEqual(expect.arrayContaining([
      expect.objectContaining({ mainLineId: "line-pop", classification: "special", pricingMode: "pmc", rateSource: "configuration", ratePaise: 2400, quantity: 1.25, included: true }),
      expect.objectContaining({ mainLineId: "line-cove", classification: "standard", pricingMode: "sub_vendor", rateSource: "configuration", ratePaise: 7550, included: true })
    ]));
    view.unmount();
    renderWorkspace();
    await screen.findByText("POP false ceiling");
    await waitFor(() => expect(within(row()).getByRole("switch", { name: /PMC pricing mode/ })).toBeChecked());
    expect(within(row()).queryByRole("radio", { name: /pricing mode/ })).not.toBeInTheDocument();
    expect(within(row()).getByRole("textbox", { name: /Selling rate/ })).toHaveValue("28.32");
    expect(saves).toHaveLength(2);
    await user.click(within(row()).getByRole("checkbox"));
    expect(screen.getByRole("checkbox", { name: /POP false ceiling/ })).not.toBeChecked();
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Estimate draft saved.");
    expect(saves[2]!.lineItems).toEqual(expect.arrayContaining([
      expect.objectContaining({ mainLineId: "line-pop", classification: "special", pricingMode: "pmc", rateSource: "configuration", ratePaise: 2400, included: false })
    ]));
  });

  it.each(["new", "saved"])("freezes a %s configured line through submission and hydrates the authoritative published snapshot", async (kind) => {
    const user = userEvent.setup();
    const saveGate = deferred<void>();
    const publishGate = deferred<void>();
    let catalogueVersion = 1;
    let catalogueReads = 0;
    let posts = 0;
    let submittedInput: Record<string, unknown> | undefined;
    const line = {
      id: "saved-pop", source: "configuration", itemType: "main_line", classification: kind === "new" ? "standard" : "special", pricingMode: kind === "new" ? "sub_vendor" : "pmc", rateSource: "configuration",
      catalogueId: "line-pop", mainLineId: "line-pop", roomId: "room-living", roomName: "Living & Dining",
      mainBasketId: "basket-pop", mainBasketName: "POP / Gypsum", subBasketId: "sub-na", subBasketName: "NA",
      mainLineName: "POP false ceiling", revisionId: "revision-pop-1", sourceItemVersion: 1, sourceRevisionVersion: 1,
      uomId: "uom-sq", uomName: "sq ft", uomCode: "SQFT", uomDecimalScale: 2, unit: "sq ft", specification: null,
      quantity: 1, ratePaise: 12025, rate: 120.25, amountPaise: 12025, amount: 120.25, included: true
    };
    let estimate: Record<string, unknown> = {
      id: "estimate-publishing", version: 1, status: "draft", approvalRequired: false, propertyType: "2BHK",
      rooms: [{ id: "room-living", label: "Living & Dining", typeId: "living", sqft: 300 }],
      scopes: [], selectedMainBasketIds: ["basket-pop"], lineItems: kind === "saved" ? [line] : [],
      subtotalPaise: 12025, gstPaise: 2165, totalPaise: 14190, subtotal: 120.25, gst: 21.65, total: 141.9
    };
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/leads/lead-1") && method === "GET") return response(leadFixture);
      if (url.endsWith("/leads/lead-1/estimate") && method === "GET") return response(estimate);
      if (url.includes("/estimation/catalogue?")) {
        catalogueReads += 1;
        return response({ items: [{ id: "basket-pop", name: "POP / Gypsum", displayOrder: 1,
          subBaskets: [{ id: "sub-na", basketId: "basket-pop", name: "NA", displayOrder: 1, mainLines: [{
            id: "line-pop", showByDefault: true, mainLineId: "line-pop", basketId: "basket-pop", subBasketId: "sub-na", name: "POP false ceiling",
            displayOrder: 1, revisionId: `revision-pop-${catalogueVersion}`, itemVersion: catalogueVersion, revisionVersion: catalogueVersion,
            pmcPricing: pmcPricingFixture(catalogueVersion === 1 ? 12025 : 22025), modeBaseRatesPaise: { pmc: catalogueVersion === 1 ? 12025 : 22025, sub_vendor: kind === "new" ? (catalogueVersion === 1 ? 12025 : 22025) : 16000, in_house: 19050 },
            uom: { id: "uom-sq", code: "SQFT", name: "sq ft", decimalScale: 2 }
          }] }] }], pagination: { limit: 100, offset: 0, total: 1, hasMore: false }, ineligibleLineCount: 0 });
      }
      if (url.includes("/estimation/catalogue/recommendations?")) return response({ sources: [{ mainLineId: "line-pop",
        available: true, revisionId: `revision-pop-${catalogueVersion}`, itemVersion: catalogueVersion, revisionVersion: catalogueVersion, rules: [], guidance: [] }] });
      if (url.endsWith("/leads/lead-1/estimate") && method === "PUT") {
        submittedInput = JSON.parse(String(init?.body)) as Record<string, unknown>;
        await saveGate.promise;
        estimate = { ...estimate, ...submittedInput, version: 2, lineItems: [line] };
        return response(estimate);
      }
      if (url.endsWith("/leads/lead-1/estimate/submit") && method === "POST") {
        posts += 1;
        await publishGate.promise;
        estimate = { ...estimate, status: "sent_to_client", version: 3,
          lineItems: [{ ...line, mainLineName: "Published POP false ceiling" }], clientReview: reviewSummary("disabled") };
        return response(estimate);
      }
      throw new Error(`Unexpected request: ${method} ${url}`);
    });
    renderWorkspace();
    if (kind === "new") {
      await user.click(await screen.findByRole("button", { name: "Continue to item selection" }));
      await addConfiguredItem(user, "POP false ceiling");
      await user.type(screen.getByRole("spinbutton", { name: /Quantity.*POP false ceiling/ }), "1");
    }
    await waitFor(() => {
      expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue(kind === "new" ? "141.9" : "28.38");
      expect(screen.getByRole("radio", { name: /Signature tier/ })).toBeEnabled();
    });
    await user.click(screen.getByRole("button", { name: "Submit" }));
    await completeSubmissionChecklist(user);
    await waitFor(() => expect(submittedInput).toBeDefined());
    expect(screen.queryByRole("radio", { name: /In-house pricing mode/ })).not.toBeInTheDocument();
    const price = screen.getByRole("textbox", { name: /Selling rate/ });
    expect(price).toBeDisabled();
    expect(screen.getByRole("spinbutton", { name: /Quantity/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^(?:Save and edit|Edit|View) baskets$/ })).toBeDisabled();
    for (const button of screen.getAllByRole("button", { name: "Submitting…" })) expect(button).toBeEnabled();
    await user.type(price, "900");
    await user.click(screen.getByRole("checkbox", { name: /POP false ceiling/ }));
    expect(price).toHaveValue(kind === "new" ? "141.9" : "28.38");
    expect(screen.getByRole("checkbox", { name: /POP false ceiling/ })).toBeChecked();
    catalogueVersion = 2;
    await user.click(screen.getByRole("button", { name: "Refresh available items" }));
    await waitFor(() => expect(catalogueReads).toBe(2));
    expect(price).toHaveValue(kind === "new" ? "141.9" : "28.38");
    expect(screen.getByText(kind === "new" ? "₹142 total incl. GST" : "₹28 total incl. GST")).toBeVisible();
    saveGate.resolve();
    await waitFor(() => expect(posts).toBe(1));
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue(kind === "new" ? "141.9" : "28.38");
    expect(screen.queryByRole("radio", { name: /pricing mode/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Summary" }));
    expect(screen.getByText(kind === "new" ? "₹142 total incl. GST" : "₹28 total incl. GST")).toBeVisible();
    publishGate.resolve();
    await screen.findByText(/Submitted for approval. Portal access is unconfirmed/);
    expect(screen.getByRole("heading", { name: "Estimate summary" })).toBeVisible();
    expect(screen.getByText("₹141.9 total incl. GST")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Estimate Builder" }));
    expect(screen.getByText("Published POP false ceiling")).toBeVisible();
    if (kind === "saved") expect(screen.getByText("PMC")).toBeVisible();
    expect(screen.queryByRole("radio", { name: /Special item type/ })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("141.9");
    expect(screen.queryByRole("radio", { name: /pricing mode/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Submit" })).not.toBeInTheDocument();
    expect((submittedInput!.lineItems as Array<Record<string, unknown>>)[0]).toMatchObject({ classification: kind === "new" ? "standard" : "special", pricingMode: kind === "new" ? "sub_vendor" : "pmc", rateSource: "configuration", ratePaise: kind === "new" ? 12025 : 2405, revisionId: "revision-pop-1" });
  });

  it.each([
    { label: "Standard round trip", classification: "standard", mode: "sub_vendor", pmcRate: 12000 },
    { label: "historical In-house switched to Sub-vendor", classification: "special", mode: "in_house", pmcRate: 12000 },
    { label: "saved PMC fallback", classification: "special", mode: "pmc", pmcRate: 12000 },
    { label: "zero PMC price", classification: "standard", mode: "sub_vendor", pmcRate: 0 },
    { label: "missing PMC price", classification: "standard", mode: "sub_vendor", pmcRate: null }
  ] as const)("saves valid PMC toggle metadata for $label", async ({ classification, mode, pmcRate }) => {
    const rates = { pmc: pmcRate, sub_vendor: 15000, in_house: 18000 };
    const initialRate = rates[mode]!;
    const savedLine = {
      id: "saved-pmc", source: "configuration", itemType: "main_line", catalogueId: "line-pmc", mainLineId: "line-pmc",
      roomId: "room-living", roomName: "Living & Dining", mainBasketId: "basket-pmc", mainBasketName: "Ceilings",
      subBasketId: "sub-pmc", subBasketName: "Finish", mainLineName: "Ceiling finish", revisionId: "revision-pmc",
      sourceItemVersion: 1, sourceRevisionVersion: 1, uomId: "uom-sq", uomCode: "SQFT", uomName: "sq ft", uomDecimalScale: 2,
      unit: "sq ft", specification: null, classification, pricingMode: mode, rateSource: "configuration", modeTier: "signature",
      quantity: 2, included: true, ratePaise: initialRate, rate: initialRate / 100, amountPaise: initialRate * 2, amount: initialRate / 50
    };
    let stored: Record<string, unknown> = {
      id: "estimate-pmc-toggle", version: 1, propertyType: "2BHK", status: "draft", approvalRequired: false,
      rooms: [{ id: "room-living", label: "Living & Dining", typeId: "living", sqft: 300 }], scopes: [], selectedMainBasketIds: ["basket-pmc"],
      subtotal: initialRate / 50, gst: 0, total: initialRate / 50, lineItems: [savedLine]
    };
    const saves: Array<Record<string, unknown>> = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input), method = init?.method ?? "GET";
      if (url.endsWith("/leads/lead-1") && method === "GET") return response(leadFixture);
      if (url.endsWith("/leads/lead-1/estimate") && method === "GET") return response(stored);
      if (url.includes("/estimation/catalogue?")) return response({ items: [{ id: "basket-pmc", name: "Ceilings", displayOrder: 1,
        subBaskets: [{ id: "sub-pmc", basketId: "basket-pmc", name: "Finish", displayOrder: 1, mainLines: [{
          id: "line-pmc", mainLineId: "line-pmc", basketId: "basket-pmc", subBasketId: "sub-pmc", name: "Ceiling finish",
          displayOrder: 1, revisionId: "revision-pmc", itemVersion: 1, revisionVersion: 1, pmcPricing: pmcPricingFixture(rates.pmc), modeBaseRatesPaise: rates,
          uom: { id: "uom-sq", code: "SQFT", name: "sq ft", decimalScale: 2 }
        }] }] }], pagination: { limit: 100, offset: 0, total: 1, hasMore: false }, ineligibleLineCount: 0 });
      if (url.includes("/estimation/catalogue/recommendations?")) return response({ sources: [{
        mainLineId: "line-pmc", available: true, revisionId: "revision-pmc", itemVersion: 1, revisionVersion: 1, rules: [], guidance: []
      }] });
      if (url.endsWith("/leads/lead-1/estimate") && method === "PUT") {
        const payload = JSON.parse(String(init?.body)) as Record<string, unknown>;
        saves.push(payload);
        stored = { ...stored, ...payload, version: saves.length + 1,
          lineItems: (payload.lineItems as Array<Record<string, unknown>>).map(line => ({ ...savedLine, ...line,
            rate: Number(line.ratePaise) / 100, amountPaise: Number(line.ratePaise) * 2, amount: Number(line.ratePaise) / 50 })) };
        return response(stored);
      }
      throw new Error(`Unexpected request: ${method} ${url}`);
    });
    const user = userEvent.setup();
    renderWorkspace();
    await screen.findByRole("switch", { name: /PMC pricing mode.*Ceiling finish/ });
    await waitFor(() => expect(screen.getByRole("radio", { name: /Signature tier.*Ceiling finish/ })).toBeEnabled());
    const toggle = screen.getByRole("switch", { name: /PMC pricing mode.*Ceiling finish/ });
    const rate = screen.getByRole("textbox", { name: /Selling rate.*Ceiling finish/ });
    expect(rate).toBeDisabled();
    expect(rate).toHaveValue(mode === "pmc" ? "28.32" : String((initialRate + Math.round(initialRate * 0.18)) / 100));
    expect(saves).toEqual([]);
    expect(screen.queryByRole("radio", { name: /Special item type|pricing mode/ })).not.toBeInTheDocument();
    const persist = async (expected: Record<string, unknown>) => {
      const count = saves.length + 1;
      await user.click(screen.getByRole("button", { name: "Save draft" }));
      await waitFor(() => expect(saves).toHaveLength(count));
      expect((saves[count - 1]!.lineItems as Array<Record<string, unknown>>)[0]).toMatchObject({
        mainLineId: "line-pmc", quantity: 2, included: true, rateSource: "configuration", ...expected
      });
      await waitFor(() => expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled());
    };
    if (!pmcRate) {
      expect(toggle).toBeDisabled();
      expect(toggle).toHaveAccessibleDescription();
      await user.click(toggle);
      expect(toggle).not.toBeChecked();
      expect(rate).toHaveValue("177");
      await persist({ classification: "standard", pricingMode: "sub_vendor", ratePaise: 15000 });
      return;
    }
    expect(toggle).toBeEnabled();
    await user.click(toggle);
    const startsPmc = mode === "pmc";
    expect(rate).toHaveValue(startsPmc ? "177" : "28.32");
    if (!startsPmc) {
      // Every explicit PMC-off edit adopts the configured Sub-vendor estimate basis.
      await user.click(toggle);
      expect(rate).toHaveValue("177");
    }
    await persist({ classification: "standard", pricingMode: "sub_vendor", ratePaise: 15000 });
    await user.click(toggle);
    expect(rate).toHaveValue("28.32");
    await persist({ classification: "special", pricingMode: "pmc", ratePaise: 2400 });
  });

  it("preserves newer mode choices and refreshed prices during a pending save, then saves and restores both rooms", async () => {
    const user = userEvent.setup();
    let version = 1;
    let failRefresh = false;
    const pendingSave = deferred<void>();
    const rooms = [
      { id: "room-living", label: "Living & Dining", typeId: "living", sqft: 300 },
      { id: "room-bedroom", label: "Master Bedroom", typeId: "master", sqft: 150 }
    ];
    const configuredLine = {
      source: "configuration", itemType: "main_line", catalogueId: "line-pop", mainLineId: "line-pop",
      mainBasketId: "basket-pop", mainBasketName: "POP / Gypsum", subBasketId: "sub-na", subBasketName: "NA",
      mainLineName: "POP false ceiling", revisionId: "revision-pop-1", sourceItemVersion: 1, sourceRevisionVersion: 1,
      uomId: "uom-sq", uomName: "sq ft", uomCode: "SQFT", uomDecimalScale: 2, unit: "sq ft", specification: null,
      classification: "special", included: true
    };
    let savedEstimate: Record<string, unknown> = {
      id: "estimate-pricing", version: 1, status: "draft", approvalRequired: false, propertyType: "2BHK", rooms,
      selectedMainBasketIds: ["basket-pop"], scopes: [], subtotal: 493.97, gst: 88.91, total: 582.88,
      lineItems: rooms.map((room, index) => ({ ...configuredLine, id: `saved-${room.id}`, roomId: room.id,
        roomName: room.label, quantity: index ? 2 : 1.25, pricingMode: index ? "in_house" : "pmc",
        rateSource: index ? "manual" : "configuration", ratePaise: index ? 17183 : 12025,
        rate: index ? 171.83 : 120.25, amountPaise: index ? 34366 : 15031, amount: index ? 343.66 : 150.31 }))
    };
    const saves: Array<Record<string, unknown>> = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/leads/lead-1") && method === "GET") return response(leadFixture);
      if (url.endsWith("/leads/lead-1/estimate") && method === "GET") return response(savedEstimate);
      if (url.includes("/estimation/catalogue?") && method === "GET") {
        if (failRefresh) return Response.json({ error: { code: "UNAVAILABLE", message: "Try again" } }, { status: 503 });
        return response({ items: [{ id: "basket-pop", name: "POP / Gypsum", displayOrder: 1,
          subBaskets: [{ id: "sub-na", basketId: "basket-pop", name: "NA", displayOrder: 1,
            mainLines: [{ id: "line-pop", mainLineId: "line-pop", basketId: "basket-pop", subBasketId: "sub-na",
              name: "POP false ceiling", displayOrder: 1, revisionId: `revision-pop-${version}`, itemVersion: version,
              revisionVersion: version, pmcPricing: pmcPricingFixture(12025), modeBaseRatesPaise: { pmc: 12025, sub_vendor: version === 1 ? 12540 : 22540, in_house: version === 1 ? 18050 : 28050 },
              uom: { id: "uom-sq", code: "SQFT", name: "sq ft", decimalScale: 2 } }] }] }],
          pagination: { limit: 100, offset: 0, total: 1, hasMore: false }, ineligibleLineCount: 0 });
      }
      if (url.includes("/estimation/catalogue/recommendations?")) return response({ sources: [{ mainLineId: "line-pop",
        available: true, revisionId: `revision-pop-${version}`, itemVersion: version, revisionVersion: version, rules: [], guidance: [] }] });
      if (url.endsWith("/leads/lead-1/estimate") && method === "PUT") {
        const payload = JSON.parse(String(init?.body)) as Record<string, unknown>;
        saves.push(payload);
        const submittedVersion = version;
        if (saves.length === 1) await pendingSave.promise;
        savedEstimate = { ...savedEstimate, ...payload, version: saves.length + 1,
          lineItems: (payload.lineItems as Array<Record<string, unknown>>).map((line) => ({
            ...configuredLine, ...line, id: `saved-${line.roomId}`, sourceItemVersion: submittedVersion,
            sourceRevisionVersion: submittedVersion, rate: line.ratePaise === null ? null : Number(line.ratePaise) / 100,
            amountPaise: line.ratePaise === null ? null : Math.round(Number(line.ratePaise) * Number(line.quantity)),
            amount: line.ratePaise === null ? null : Math.round(Number(line.ratePaise) * Number(line.quantity)) / 100
          })) };
        return response(savedEstimate);
      }
      throw new Error(`Unexpected request: ${method} ${url}`);
    });
    const view = renderWorkspace();
    await screen.findByRole("textbox", { name: /Selling rate.*Living & Dining/ });
    await waitFor(() => {
      expect(screen.getByRole("textbox", { name: /Selling rate.*Living & Dining/ })).toHaveValue("28.38");
      expect(screen.getByRole("radio", { name: /Signature tier.*Living & Dining/ })).toBeEnabled();
    });
    const rate = screen.getByRole("textbox", { name: /Selling rate.*Living & Dining/ });
    expect(rate).toHaveValue("28.38");
    await user.click(screen.getByRole("radio", { name: /^Custom item type.*Living & Dining/ }));
    // A new Custom scope must await Designer pricing, including while an earlier save is pending.
    expect(rate).toHaveValue("");
    await waitFor(() => expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(saves).toHaveLength(1));
    expect((saves[0]!.lineItems as Array<Record<string, unknown>>)[0]).toMatchObject({ customizationType: "custom", pricingMode: "pmc", rateSource: "configuration", ratePaise: null, itemVersion: 1, revisionVersion: 1 });
    await user.click(screen.getByRole("radio", { name: /^Standard item type.*Living & Dining/ }));
    await user.click(screen.getByRole("switch", { name: /PMC pricing mode.*Living & Dining/ }));
    expect(rate).toHaveValue("147.97");
    expect(screen.getByRole("switch", { name: /PMC pricing mode.*Living & Dining/ })).not.toBeChecked();
    expect(screen.queryByRole("radio", { name: /pricing mode/ })).not.toBeInTheDocument();
    version = 2;
    await user.click(screen.getByRole("button", { name: "Refresh available items" }));
    await waitFor(() => expect(rate).toHaveValue("265.97"));
    pendingSave.resolve();
    await screen.findByText("Estimate draft saved.");
    expect(screen.getByRole("radio", { name: /^Standard item type.*Living & Dining/ })).toBeChecked();
    expect(screen.getByRole("switch", { name: /PMC pricing mode.*Living & Dining/ })).not.toBeChecked();
    expect(rate).toHaveValue("265.97");
    // GST is allocated in line order. The two gross amounts must sum to ₹737.98.
    expect(screen.getByRole("button", { name: /Living & Dining.*₹332\.47 incl\. GST/ })).toBeVisible();
    await user.click(screen.getByRole("button", { name: /Master Bedroom.*₹405\.51 incl\. GST/ }));
    expect(screen.getByRole("spinbutton", { name: /Quantity.*POP false ceiling.*Master Bedroom/ })).toHaveValue(2);
    const manualRate = screen.getByRole("textbox", { name: /Selling rate.*Master Bedroom/ });
    expect(manualRate).toHaveValue("202.76");
    expect(screen.getByRole("radio", { name: /^Standard item type.*Master Bedroom/ })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: /^Custom item type.*Master Bedroom/ }));
    expect(manualRate).toHaveValue("");
    expect(screen.getByRole("switch", { name: /PMC pricing mode.*Master Bedroom/ })).not.toBeChecked();
    expect(screen.queryByRole("radio", { name: /pricing mode/ })).not.toBeInTheDocument();
    expect(screen.getByLabelText(/^Amount for.*POP false ceiling in Master Bedroom, including 18% GST$/)).toHaveTextContent("Pending");
    failRefresh = true;
    await user.click(screen.getByRole("button", { name: "Refresh available items" }));
    await screen.findByText("Available items could not be refreshed. The last loaded catalogue is shown. Try again.");
    expect(manualRate).toHaveValue("");
    failRefresh = false;
    await user.click(screen.getByRole("button", { name: "Refresh available items" }));
    await waitFor(() => expect(screen.queryByText("Available items could not be refreshed. The last loaded catalogue is shown. Try again.")).not.toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(saves).toHaveLength(2));
    const persisted = saves[1]!.lineItems as Array<Record<string, unknown>>;
    expect(persisted[0]).toMatchObject({ customizationType: "standard", classification: "standard", pricingMode: "sub_vendor", rateSource: "configuration", ratePaise: 22540,
      revisionId: "revision-pop-2", itemVersion: 2, revisionVersion: 2 });
    expect(persisted[1]).toMatchObject({ customizationType: "custom", classification: "special", pricingMode: "in_house", rateSource: "configuration", ratePaise: null, revisionId: "revision-pop-2" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Summary" }));
    expect(screen.getByText("Total incomplete")).toBeVisible();
    expect(screen.getByText("₹332.47")).toBeVisible();
    expect(screen.queryByText("₹405.51")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Proposal" }));
    expect(screen.getByText("Total incomplete")).toBeVisible();
    expect(screen.getByText(/₹265.97 per sq ft/)).toBeVisible();
    expect(screen.getByText(/Rate required/)).toBeVisible();
    expect(screen.queryByText(/₹202.76 per sq ft/)).not.toBeInTheDocument();
    view.unmount();
    renderWorkspace();
    expect(await screen.findByRole("textbox", { name: /Selling rate.*Living & Dining/ })).toHaveValue("265.97");
    expect(screen.getByRole("radio", { name: /^Standard item type.*Living & Dining/ })).toBeChecked();
    expect(screen.getByRole("switch", { name: /PMC pricing mode.*Living & Dining/ })).not.toBeChecked();
    await user.click(screen.getByRole("button", { name: /Master Bedroom.*Incomplete incl\. GST/ }));
    expect(screen.getByRole("textbox", { name: /Selling rate.*Master Bedroom/ })).toHaveValue("");
    expect(screen.getByRole("radio", { name: /^Custom item type.*Master Bedroom/ })).toBeChecked();
    expect(screen.getByRole("switch", { name: /PMC pricing mode.*Master Bedroom/ })).not.toBeChecked();
    expect(screen.queryByRole("radio", { name: /pricing mode/ })).not.toBeInTheDocument();
  });

  it("previews quantity times unit price and includes checked temporary amounts only after approval", async () => {
    const catalogue = { readyNonActiveSupported: true, ineligibleLineCount: 0,
      pagination: { limit: 100, offset: 0, total: 1, hasMore: false },
      items: [{ id: "basket-pop", name: "POP / Gypsum", displayOrder: 1, directTemporaryItems: [],
        subBaskets: [{ id: "sub-na", basketId: "basket-pop", name: "NA", displayOrder: 1,
          mainLines: [{ id: "line-pop", showByDefault: true, mainLineId: "line-pop", basketId: "basket-pop", subBasketId: "sub-na",
            name: "POP false ceiling", displayOrder: 1, revisionId: "revision-pop", itemVersion: 1, revisionVersion: 1, itemType: "main_line", modeBaseRatesPaise: { pmc: 1000, sub_vendor: 6000, in_house: 9000 },
            uom: { id: "uom-sq", code: "SQFT", name: "sq ft", decimalScale: 2 } }],
          temporaryItems: [{ id: "line-cove", showByDefault: true, mainLineId: "line-cove", basketId: "basket-pop", subBasketId: "sub-na",
            name: "Cove in Gypsum", displayOrder: 2, revisionId: "revision-cove", itemVersion: 2, revisionVersion: 1, itemType: "temporary", modeBaseRatesPaise: { pmc: 1500, sub_vendor: 2550, in_house: 3000 },
            uom: { id: "uom-rft", code: "RFT", name: "Rft", decimalScale: 1 } }]
        }] }]
    };
    const savedInputs: Array<Record<string, unknown>> = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/leads/lead-1") && method === "GET") return response(leadFixture);
      if (url.endsWith("/leads/lead-1/estimate") && method === "GET") return response(null);
      if (url.includes("/estimation/catalogue?") && method === "GET") return response(catalogue);
      if (url.includes("/estimation/catalogue/recommendations?") && method === "GET") {
        const group = catalogue.items[0].subBaskets[0];
        return recommendationsWithoutRules(url, [...group.mainLines, ...group.temporaryItems]);
      }
      if (url.endsWith("/estimate-item-reviews/estimates/estimate-preview")) {
        const saved = (savedInputs[0]!.lineItems as Array<Record<string, unknown>>)[0]!;
        return response({ estimateVersion: 1, total: 1, items: [{ estimateId: "estimate-preview", lineId: "saved-cove",
          roomId: saved.roomId, kind: "price", status: "approved" }] });
      }
      if (url.endsWith("/leads/lead-1/estimate") && method === "PUT") {
        const payload = JSON.parse(String(init?.body)) as Record<string, unknown>;
        savedInputs.push(payload);
        return response({ ...payload, id: "estimate-preview", version: 1, status: "draft", approvalRequired: false,
          subtotal: 38.25, gst: 6.89, total: 45, subtotalPaise: 3825, gstPaise: 689, roundOffPaise: -14, totalPaise: 4500,
          lineItems: (payload.lineItems as Array<Record<string, unknown>>).map((line) => ({ ...line,
            sourceItemVersion: line.itemVersion, sourceRevisionVersion: line.revisionVersion,
            id: "saved-cove", mainBasketName: "POP / Gypsum", subBasketName: "NA", mainLineName: "Cove in Gypsum",
            uomCode: "RFT", uomName: "Rft", uomDecimalScale: 1, unit: "Rft", specification: null,
            rate: 25.5, amount: 38.25, amountPaise: 3825 })) });
      }
      throw new Error(`Unexpected request: ${method} ${url}`);
    });

    const user = userEvent.setup();
    renderWorkspace();
    await screen.findByRole("heading", { name: "Main Baskets" });
    await user.click(screen.getByRole("button", { name: "Select rooms" }));
    await user.click(screen.getByRole("checkbox", { name: "Living & Dining" }));
    await user.click(screen.getByRole("checkbox", { name: "Bedroom 1" }));
    await user.click(screen.getByRole("button", { name: "Done" }));
    await user.click(screen.getByRole("button", { name: /^(?:Add|Added) POP \/ Gypsum$/ }));
    await user.click(screen.getByRole("button", { name: "Continue to item selection" }));

    await addConfiguredItem(user, "POP false ceiling");
    let popRow = screen.getByText("POP false ceiling").closest(".configured-estimate-line") as HTMLElement;
    const popQuantity = within(popRow).getByRole("spinbutton", { name: /Quantity.*POP false ceiling/ });
    let popRate = within(popRow).getByRole("textbox", { name: /Selling rate.*POP false ceiling/ });
    await user.clear(popQuantity);
    await user.type(popQuantity, "100");
    expect(popRate).toBeDisabled();
    expect(popRate).toHaveValue("70.8");
    expect(within(popRow).getByRole("status", { name: /amount for/i })).toHaveTextContent("₹7,080");
    expect(screen.getByRole("button", { name: "Collapse POP / Gypsum, subtotal ₹7,080" })).toBeVisible();
    expect(screen.getByText("₹7,080 total incl. GST")).toBeVisible();
    expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled();
    await user.clear(popQuantity);
    await user.type(popQuantity, "10000000000000");
    expect(within(popRow).getByRole("status", { name: /amount for/i })).toHaveTextContent("Too large");
    expect(within(popRow).getByText("Amount too large for this quantity and price.")).toBeVisible();
    expect(screen.getByRole("button", { name: /Collapse POP \/ Gypsum, subtotal Incomplete/ })).toBeVisible();
    expect(within(screen.getByRole("navigation", { name: "Rooms" })).getByRole("button", { name: /Living & Dining.*Incomplete/ })).toBeVisible();
    expect(screen.getByText("Total incomplete")).toBeVisible();
    expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Submit" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(screen.queryByRole("dialog", { name: "Before submitting your estimate" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Summary" }));
    const overflowSummary = screen.getByRole("heading", { name: "Estimate summary" }).closest("section") as HTMLElement;
    expect(within(overflowSummary).getByText("Sub-total").closest("span")).toHaveTextContent("Incomplete");
    expect(within(overflowSummary).getByText("GST").closest("span")).toHaveTextContent("Incomplete");
    expect(within(overflowSummary).getByText("Total payable (incl. GST)").closest("span")).toHaveTextContent("Incomplete");
    expect(within(overflowSummary).getByText(/Total incomplete: correct the quantity or price/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Estimate Builder" }));
    popRow = screen.getByText("POP false ceiling").closest(".configured-estimate-line") as HTMLElement;
    popRate = within(popRow).getByRole("textbox", { name: /Selling rate.*POP false ceiling/ });
    await user.clear(within(popRow).getByRole("spinbutton", { name: /Quantity/ }));
    await user.type(within(popRow).getByRole("spinbutton", { name: /Quantity/ }), "100");
    expect(popRate).toBeDisabled();
    expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled();
    await user.click(within(popRow).getByRole("checkbox", { name: /POP false ceiling/ }));
    expect(screen.getByRole("checkbox", { name: /POP false ceiling/ })).not.toBeChecked();
    expect(screen.getByText("₹0 total incl. GST")).toBeVisible();

    await user.click(within(screen.getByRole("navigation", { name: "Rooms" })).getByRole("button", { name: /Bedroom 1/ }));
    await addConfiguredItem(user, "Cove in Gypsum");
    const coveRow = screen.getByText("Cove in Gypsum").closest(".configured-estimate-line") as HTMLElement;
    const coveQuantity = within(coveRow).getByRole("spinbutton", { name: /Quantity.*Cove in Gypsum/ });
    await user.clear(coveQuantity);
    await user.type(coveQuantity, "1.5");
    expect(within(coveRow).getByRole("status", { name: /Selling rate.*Cove in Gypsum/ })).toHaveTextContent("To be confirmed");
    expect(within(coveRow).getByRole("status", { name: /amount for/i })).toHaveTextContent("To be confirmed");
    expect(screen.getByRole("button", { name: /Collapse POP \/ Gypsum, subtotal Incomplete/ })).toBeVisible();
    expect(screen.getByText("Total incomplete")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(savedInputs).toHaveLength(1));
    expect(savedInputs[0]!.lineItems).toEqual([expect.objectContaining({
      source: "configuration", itemType: "temporary", roomName: "Bedroom 1", mainLineId: "line-cove",
      uomId: "uom-rft", quantity: 1.5, quantityBasis: "manual", ratePaise: 2550, included: true
    })]);
    const coveRate = await screen.findByRole("textbox", { name: /Selling rate.*Cove in Gypsum/ });
    expect(coveRate).toBeDisabled();
    expect(coveRate).toHaveValue("30.09");
    expect(screen.getByRole("status", { name: /Amount for.*Cove in Gypsum/ })).toHaveTextContent("₹45.14");

    expect(screen.getByRole("button", { name: "Collapse POP / Gypsum, subtotal ₹45.14" })).toBeVisible();
    expect(screen.getByText("₹45 total incl. GST")).toBeVisible();
    const roomNavigation = screen.getByRole("navigation", { name: "Rooms" });
    expect(within(roomNavigation).getByRole("button", { name: /Living & Dining.*₹0/ })).toBeVisible();
    expect(within(roomNavigation).getByRole("button", { name: /Bedroom 1.*₹45\.14 incl\. GST/ })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Summary" }));
    const summary = screen.getByRole("heading", { name: "Estimate summary" }).closest("section") as HTMLElement;
    expect(within(summary).getByText("Sub-total").closest("span")).toHaveTextContent("₹38.25");
    expect(within(summary).getByText("GST (18%)").closest("span")).toHaveTextContent("₹6.89");
    expect(within(summary).getByText("Total payable (incl. GST)").closest("span")).toHaveTextContent(/₹45$/);
    expect(within(summary).getByText("Round off").closest("span")).toHaveTextContent("−₹0.14");
  });

  it("selects empty baskets and saves direct and grouped temporary items with real parent IDs", async () => {
    const catalogue = {
      items: [
        { id: "basket-empty", name: "General Items", displayOrder: 1, subBaskets: [{ id: "sub-empty", basketId: "basket-empty", name: "Miscellaneous", displayOrder: 1, mainLines: [], temporaryItems: [] }], directTemporaryItems: [] },
        { id: "basket-paint", name: "Painting", displayOrder: 2, directTemporaryItems: [
          { id: "temporary-direct", showByDefault: true, mainLineId: "temporary-direct", itemType: "temporary", basketId: "basket-paint", subBasketId: null, name: "Site protection", displayOrder: 1, revisionId: "revision-direct", itemStatus: "draft", revisionStatus: "draft", itemVersion: 9, revisionVersion: 4, modeBaseRatesPaise: { pmc: null, sub_vendor: 8005, in_house: null }, uom: { id: "uom-sqft", code: "SQFT", name: "sq ft", decimalScale: 2 } }
        ], subBaskets: [{
          id: "sub-paint", basketId: "basket-paint", name: "Decorative paints", displayOrder: 1, mainLines: [], temporaryItems: [
            { id: "temporary-grouped", showByDefault: true, mainLineId: "temporary-grouped", itemType: "temporary", basketId: "basket-paint", subBasketId: "sub-paint", name: "Finish sample", displayOrder: 1, revisionId: "revision-grouped", itemStatus: "inactive", revisionStatus: "active", itemVersion: 11, revisionVersion: 8, modeBaseRatesPaise: { pmc: null, sub_vendor: 1100, in_house: null }, uom: { id: "uom-each", code: "NOS", name: "each", decimalScale: 0 } }
          ]
        }] }
      ], pagination: { limit: 100, offset: 0, total: 2, hasMore: false }, ineligibleLineCount: 0
    };
    const saves: Array<Record<string, unknown>> = [];
    let savedEstimate: Record<string, unknown> | null = null;
    let pricesApproved = false;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/leads/lead-1") && method === "GET") return response(leadFixture);
      if (url.endsWith("/leads/lead-1/estimate") && method === "GET") return response(savedEstimate);
      if (url.includes("/estimation/catalogue?") && method === "GET") return response(catalogue);
      if (url.includes("/estimation/catalogue/recommendations?") && method === "GET") {
        const paint = catalogue.items[1];
        return recommendationsWithoutRules(url, [...paint.directTemporaryItems, ...paint.subBaskets[0].temporaryItems]);
      }
      if (url.endsWith("/estimate-item-reviews/estimates/estimate-temporary")) {
        const items = (savedEstimate!.lineItems as Array<Record<string, unknown>>).filter(line => line.included)
          .map(line => ({ estimateId: "estimate-temporary", lineId: line.id, roomId: line.roomId, kind: "price",
            status: pricesApproved ? "approved" : "pending" }));
        return response({ estimateVersion: savedEstimate!.version, total: items.length, items });
      }
      if (url.endsWith("/leads/lead-1/estimate") && method === "PUT") {
        const payload = JSON.parse(String(init?.body)) as Record<string, unknown>;
        saves.push(payload);
        const lineItems = (payload.lineItems as Array<Record<string, unknown>>).map((line, index) => {
          const amountPaise = !line.included ? 0 : line.ratePaise === null ? null : Math.round(Number(line.ratePaise) * Number(line.quantity));
          return { ...line, id: `saved-${index}`, mainBasketName: "Painting", subBasketName: line.subBasketId === null ? null : "Decorative paints", mainLineName: line.mainLineId === "temporary-direct" ? "Site protection" : "Finish sample", sourceItemStatus: line.mainLineId === "temporary-direct" ? "draft" : "inactive", sourceRevisionStatus: line.mainLineId === "temporary-direct" ? "draft" : "active", sourceItemVersion: line.mainLineId === "temporary-direct" ? 9 : 11, sourceRevisionVersion: line.mainLineId === "temporary-direct" ? 4 : 8, uomCode: line.mainLineId === "temporary-direct" ? "SQFT" : "NOS", uomName: line.mainLineId === "temporary-direct" ? "sq ft" : "each", uomDecimalScale: line.mainLineId === "temporary-direct" ? 2 : 0, unit: line.mainLineId === "temporary-direct" ? "sq ft" : "each", specification: null, rate: line.ratePaise === null ? null : Number(line.ratePaise) / 100, amount: amountPaise === null ? null : amountPaise / 100, amountPaise };
        });
        const subtotalPaise = lineItems.reduce((sum, line) => sum + (line.amountPaise ?? 0), 0);
        savedEstimate = { ...payload, id: "estimate-temporary", version: saves.length, lineItems, subtotalPaise, gstPaise: Math.round(subtotalPaise * .18), totalPaise: subtotalPaise + Math.round(subtotalPaise * .18), subtotal: subtotalPaise / 100, gst: Math.round(subtotalPaise * .18) / 100, total: (subtotalPaise + Math.round(subtotalPaise * .18)) / 100, status: "draft", approvalRequired: false };
        return response(savedEstimate);
      }
      throw new Error(`Unexpected request: ${method} ${url}`);
    });
    const user = userEvent.setup();
    const view = renderWorkspace();
    expect(await screen.findByRole("heading", { name: "Project details" })).toBeVisible();
    expect(screen.getByRole("group", { name: "Property type" })).toBeVisible();
    expect(screen.getByRole("group", { name: "Rooms" })).toBeVisible();
    expect(await screen.findByRole("button", { name: /^(?:Add|Added) General Items$/ })).toBeEnabled();
    expect(screen.getByRole("button", { name: /^(?:Add|Added) General Items$/ })).not.toHaveAccessibleDescription();
    expect(screen.getByRole("button", { name: /^(?:Add|Added) Painting$/ })).not.toHaveAccessibleDescription();
    const paintDetails = screen.getByRole("button", { name: "Show Painting details" });
    await user.click(paintDetails);
    expect(screen.getByRole("button", { name: /^(?:Add|Added) Painting$/ })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("Directly under Main Basket")).toBeVisible();
    expect(screen.getByText("Decorative paints")).toBeVisible();
    expect(paintDetails).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Continue to item selection" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Select rooms" }));
    await user.click(screen.getByRole("checkbox", { name: "Living & Dining" }));
    expect(screen.getByRole("spinbutton", { name: "Living & Dining length" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("region", { name: /Living & Dining dimensions/ })).not.toBeInTheDocument();
    screen.getByRole("button", { name: /^(?:Add|Added) General Items$/ }).focus();
    await user.keyboard(" ");
    expect(screen.getByRole("button", { name: /^(?:Add|Added) General Items$/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("radio", { name: /item type for Main Basket/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Continue to item selection" }));
    expect(screen.queryByRole("region", { name: "Miscellaneous" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "General Items" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("navigation", { name: "Jump to Main Basket" })).queryByRole("button", { name: /General Items/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Submit" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(screen.queryByRole("dialog", { name: "Before submitting your estimate" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(saves).toHaveLength(1));
    expect(saves[0]!.selectedMainBasketIds).toEqual(["basket-empty"]);
    expect(saves[0]!.selectedMainBasketClassifications).toEqual([{ mainBasketId: "basket-empty", classification: "standard" }]);
    expect(saves[0]!.lineItems).toEqual([]);

    await user.click(screen.getByRole("button", { name: /^(?:Save and edit|Edit|View) baskets$/ }));
    expect(screen.getByRole("button", { name: /^(?:Add|Added) General Items$/ })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: /^(?:Add|Added) Painting$/ }));
    expect(screen.queryByRole("radio", { name: /item type for Main Basket/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Continue to item selection" }));
    await addConfiguredItem(user, "Site protection");
    await user.type(screen.getByRole("spinbutton", { name: /Quantity.*Site protection/ }), "1");
    await addConfiguredItem(user, "Finish sample");
    await user.type(screen.getByRole("spinbutton", { name: /Quantity.*Finish sample/ }), "1");
    expect(screen.getByRole("region", { name: "Direct items in Painting" })).toBeVisible();
    expect(screen.getByRole("region", { name: "Decorative paints" })).toBeVisible();
    expect(screen.queryByText(/Temporary item ·/)).not.toBeInTheDocument();
    expect(screen.getByText(/Draft source$/)).toBeVisible();
    expect(screen.getByText(/Inactive source$/)).toBeVisible();
    expect(screen.queryByRole("radio", { name: /item type/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Submit" })).toBeEnabled();
    await waitFor(() => expect(screen.getByRole("button", { name: "Submit" })).toHaveAccessibleDescription(/needs price approval/));
    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(screen.queryByRole("dialog", { name: "Before submitting your estimate" })).not.toBeInTheDocument();
    expect(screen.getByRole("status", { name: /Selling rate.*Site protection/ })).toHaveTextContent("To be confirmed");
    expect(screen.getByRole("status", { name: /Selling rate.*Finish sample/ })).toHaveTextContent("To be confirmed");
    await user.clear(screen.getByRole("spinbutton", { name: /Quantity.*Site protection/ }));
    await user.type(screen.getByRole("spinbutton", { name: /Quantity.*Site protection/ }), "1.25");
    expect(screen.getByRole("button", { name: "Submit" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(saves).toHaveLength(2));
    expect(saves[1]!.selectedMainBasketIds).toEqual(["basket-empty", "basket-paint"]);
    expect(saves[1]!.selectedMainBasketClassifications).toEqual([
      { mainBasketId: "basket-empty", classification: "standard" },
      { mainBasketId: "basket-paint", classification: "standard" }
    ]);
    expect(saves[1]!.lineItems).toEqual(expect.arrayContaining([
      expect.objectContaining({ source: "configuration", itemType: "temporary", classification: "standard", mainLineId: "temporary-direct", subBasketId: null, revisionId: "revision-direct", itemVersion: 9, revisionVersion: 4, uomId: "uom-sqft", ratePaise: 8005, quantity: 1.25 }),
      expect.objectContaining({ source: "configuration", itemType: "temporary", classification: "standard", mainLineId: "temporary-grouped", subBasketId: "sub-paint", revisionId: "revision-grouped", itemVersion: 11, revisionVersion: 8, uomId: "uom-each", ratePaise: 1100, quantity: 1 })
    ]));
    expect(await screen.findByText(/^Draft source$/)).toBeVisible();
    expect(screen.getByText(/^Inactive source$/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Proposal" }));
    expect(screen.getByText(/Painting · signature · 1.25 sq ft · To be confirmed/)).toBeVisible();
    expect(screen.getByText(/Painting \/ Decorative paints · signature · 1 each · To be confirmed/)).toBeVisible();
    expect(screen.queryByText(/Temporary item/i)).not.toBeInTheDocument();
    expect(screen.getAllByText("To be confirmed")).toHaveLength(2);

    view.unmount();
    pricesApproved = true;
    renderWorkspace();
    expect(await screen.findByRole("checkbox", { name: /Site protection/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Finish sample/ })).toBeChecked();
    expect(await screen.findByRole("textbox", { name: /Selling rate.*Site protection/ })).toHaveValue("94.46");
    expect(screen.getByRole("textbox", { name: /Selling rate.*Finish sample/ })).toHaveValue("12.98");
    await waitFor(() => expect(screen.getByRole("button", { name: "Submit" })).not.toHaveAttribute("aria-describedby"));
    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(screen.getByRole("dialog", { name: "Before submitting your estimate" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("radio", { name: /item type/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^(?:Save and edit|Edit|View) baskets$/ }));
    expect(screen.getByRole("button", { name: /^(?:Add|Added) Painting$/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /^(?:Add|Added) General Items$/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("radio", { name: /item type for Main Basket/ })).not.toBeInTheDocument();
    expect(screen.queryByText("Item type:")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^(?:Add|Added) Painting$/ }));
    const removal = await screen.findByRole("alertdialog", { name: "Remove Painting?" });
    await user.click(within(removal).getByRole("button", { name: "Remove from estimate" }));
    await user.click(screen.getByRole("button", { name: "Continue to item selection" }));
    expect(screen.queryByRole("region", { name: "Saved items from unselected Main Baskets" })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Saved items unavailable in current Configuration" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(saves).toHaveLength(3));
    expect(saves[2]!.selectedMainBasketIds).toEqual(["basket-empty"]);
    expect(saves[2]!.lineItems).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "saved-0", itemType: "temporary", classification: "standard", subBasketId: null, included: false, ratePaise: 8005 }),
      expect.objectContaining({ id: "saved-1", itemType: "temporary", classification: "standard", subBasketId: "sub-paint", included: false, ratePaise: 1100 })
    ]));
    expect(saves[2]!.lineItems).toEqual(expect.arrayContaining([
      expect.objectContaining({ mainLineId: "temporary-direct", itemVersion: 9, revisionVersion: 4 }),
      expect.objectContaining({ mainLineId: "temporary-grouped", itemVersion: 11, revisionVersion: 8 })
    ]));

    await user.click(screen.getByRole("button", { name: /^(?:Save and edit|Edit|View) baskets$/ }));
    await user.click(screen.getByRole("button", { name: /^(?:Add|Added) Painting$/ }));
    await user.click(screen.getByRole("button", { name: "Continue to item selection" }));
    expect(screen.getByRole("checkbox", { name: /Site protection/ })).not.toBeChecked();
    await addConfiguredItem(user, "Site protection");
    expect(screen.getByRole("status", { name: /Selling rate.*Site protection/ })).toHaveTextContent("To be confirmed");
    expect(screen.queryByRole("radio", { name: /item type/ })).not.toBeInTheDocument();
  });

  it("distinguishes a denied catalogue from a failed request that can be retried", async () => {
    let catalogueReads = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/leads/lead-1")) return response(leadFixture);
      if (url.endsWith("/leads/lead-1/estimate")) return response(null);
      if (url.includes("/estimation/catalogue?")) {
        catalogueReads += 1;
        return catalogueReads === 1
          ? Response.json({ error: { code: "UNAVAILABLE", message: "Read failed" } }, { status: 503 })
          : response({ items: [{ id: "basket-empty", name: "General Items", displayOrder: 1, subBaskets: [] }], pagination: { limit: 100, offset: 0, total: 1, hasMore: false }, ineligibleLineCount: 0 });
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    const user = userEvent.setup();
    renderWorkspace();
    expect(await screen.findByRole("alert")).toHaveTextContent("Configured baskets could not be loaded");
    expect(screen.getByRole("button", { name: "Clear all" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Continue to item selection" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /^(?:Add|Added) General Items$/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry catalogue" }));
    expect(await screen.findByRole("button", { name: /^(?:Add|Added) General Items$/ })).toBeEnabled();
    expect(catalogueReads).toBe(2);
  });

  it.each(["sent_to_client", "pending_manager_assignment"] as const)("keeps configured basket selection read-only for %s and counts missing saved selections", async (status) => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/leads/lead-1")) return response(leadFixture);
      if (url.endsWith("/leads/lead-1/estimate")) return response({ ...estimateFixture(status), lineItems: [], selectedMainBasketIds: ["basket-1", "basket-no-longer-available"], selectedMainBasketClassifications: [{ mainBasketId: "basket-1", classification: "special" }] });
      if (url.includes("/estimation/catalogue?")) return response({ items: [{ id: "basket-1", name: "Painting", displayOrder: 1, subBaskets: [] }], pagination: { limit: 100, offset: 0, total: 1, hasMore: false }, ineligibleLineCount: 0 });
      throw new Error(`Unexpected request: ${url}`);
    });
    renderWorkspace();
    expect(await screen.findByRole("button", { name: /^(?:Add|Added) Painting$/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /^(?:Add|Added) Painting$/ })).toBeDisabled();
    expect(screen.queryByText("Item type:")).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /item type for Main Basket Painting/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue to item selection" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Clear all" })).toBeDisabled();
    const selection = screen.getByRole("region", { name: "Basket selection" });
    expect(within(selection).getByRole("status")).toHaveTextContent("2 selected");
    expect(screen.getByRole("searchbox", { name: "Search baskets" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Show Painting details" })).toBeEnabled();
  });

  it("shows denied catalogue access without an empty-basket message or retry control", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/leads/lead-1")) return response(leadFixture);
      if (url.endsWith("/leads/lead-1/estimate")) return response(null);
      if (url.includes("/estimation/catalogue?")) return Response.json({ error: { code: "FORBIDDEN", message: "Denied" } }, { status: 403 });
      throw new Error(`Unexpected request: ${url}`);
    });
    renderWorkspace();
    expect(await screen.findByRole("alert")).toHaveTextContent("You do not have permission to read the estimator catalogue.");
    expect(screen.queryByText("No active Main Baskets are available in the estimator catalogue.")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry catalogue" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Clear all" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Continue to item selection" })).toBeDisabled();
  });

  it("uses the legacy save shape after an older catalogue service rejects the ready flag", async () => {
    const readyFlags: Array<string | null> = [];
    const saves: Array<Record<string, unknown>> = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/leads/lead-1") && method === "GET") return response(leadFixture);
      if (url.endsWith("/leads/lead-1/estimate") && method === "GET") return response(null);
      if (url.includes("/estimation/catalogue?")) {
        const readyFlag = new URL(url, "http://localhost").searchParams.get("includeReadyNonActive");
        readyFlags.push(readyFlag);
        return readyFlag
          ? Response.json({ error: { code: "VALIDATION_ERROR", message: "Request validation failed.", fields: { includeReadyNonActive: "Unrecognized field" } } }, { status: 400 })
          : response({ items: [{ id: "basket-active", name: "Active basket", displayOrder: 1, subBaskets: [{ id: "sub-active", basketId: "basket-active", name: "Painting", displayOrder: 1, mainLines: [{ id: "line-active", showByDefault: true, mainLineId: "line-active", basketId: "basket-active", subBasketId: "sub-active", name: "Wall paint", displayOrder: 1, revisionId: "revision-active", modeBaseRatesPaise: { pmc: null, sub_vendor: 2000, in_house: null }, uom: { id: "uom-sqft", code: "SQFT", name: "Square foot", decimalScale: 2 } }] }] }], pagination: { limit: 100, offset: 0, total: 1, hasMore: false }, ineligibleLineCount: 0 });
      }
      if (url.endsWith("/leads/lead-1/estimate") && method === "PUT") {
        const payload = JSON.parse(String(init?.body)) as Record<string, unknown>;
        saves.push(payload);
        const line = (payload.lineItems as Array<Record<string, unknown>>)[0]!;
        if ("itemType" in line || "itemVersion" in line || "revisionVersion" in line || line.subBasketId === null) {
          return Response.json({ error: { code: "VALIDATION_ERROR", message: "Older save schema rejected the configured line." } }, { status: 400 });
        }
        return response({ ...payload, id: "legacy-compatible-estimate", version: saves.length, lineItems: [{ ...line, id: "saved-active", mainBasketName: "Active basket", subBasketName: "Painting", mainLineName: "Wall paint", uomCode: "SQFT", uomName: "Square foot", uomDecimalScale: 2, unit: "Square foot", specification: null, rate: 20, amount: 20, amountPaise: 2000 }], subtotal: 20, gst: 3.6, total: 23.6, status: "draft", approvalRequired: false });
      }
      throw new Error(`Unexpected request: ${method} ${url}`);
    });
    const user = userEvent.setup();
    renderWorkspace();
    expect(await screen.findByRole("button", { name: /^(?:Add|Added) Active basket$/ })).toBeEnabled();
    expect(screen.getByText(/This catalogue currently shows Active items only/)).toBeVisible();
    expect(readyFlags).toEqual(["true", null]);
    await user.click(screen.getByRole("button", { name: "Select rooms" }));
    await user.click(screen.getByRole("checkbox", { name: "Living & Dining" }));
    await user.click(screen.getByRole("button", { name: "Done" }));
    await user.click(screen.getByRole("button", { name: /^(?:Add|Added) Active basket$/ }));
    await user.click(screen.getByRole("button", { name: "Continue to item selection" }));
    await addConfiguredItem(user, "Wall paint");
    await user.type(screen.getByRole("spinbutton", { name: /Quantity.*Wall paint/ }), "1");
    expect(screen.getByRole("textbox", { name: /Selling rate.*Wall paint/ })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByText("Estimate draft saved.")).toBeVisible();
    expect(saves).toHaveLength(1);
    expect((saves[0]!.lineItems as Array<Record<string, unknown>>)[0]).toMatchObject({ source: "configuration", mainBasketId: "basket-active", subBasketId: "sub-active", mainLineId: "line-active", ratePaise: 2000 });
    const rate = screen.getByRole("textbox", { name: /Selling rate.*Wall paint/ });
    expect(rate).toBeDisabled();
    await user.clear(screen.getByRole("spinbutton", { name: /Quantity.*Wall paint/ }));
    await user.type(screen.getByRole("spinbutton", { name: /Quantity.*Wall paint/ }), "1.25");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(saves).toHaveLength(2));
    expect((saves[1]!.lineItems as Array<Record<string, unknown>>)[0]).toMatchObject({ id: "saved-active", ratePaise: 2000, quantity: 1.25 });
    expect((saves[1]!.lineItems as Array<Record<string, unknown>>)[0]).not.toHaveProperty("itemType");
    expect((saves[1]!.lineItems as Array<Record<string, unknown>>)[0]).not.toHaveProperty("itemVersion");
    expect((saves[1]!.lineItems as Array<Record<string, unknown>>)[0]).not.toHaveProperty("revisionVersion");
  });

  it("does not send a temporary saved line to an older backend that cannot accept it", async () => {
    const savedEstimate = {
      id: "estimate-temporary", version: 1, propertyType: "2BHK",
      rooms: [{ id: "room-a", label: "Living & Dining", typeId: "living", icon: "", sqft: 300, length: null, width: null }],
      scopes: [], selectedMainBasketIds: ["basket-active"], status: "draft", approvalRequired: false,
      lineItems: [{ id: "saved-temporary", source: "configuration", itemType: "temporary", catalogueId: "temporary-direct", roomId: "room-a", roomName: "Living & Dining", mainBasketId: "basket-active", mainBasketName: "Active basket", subBasketId: null, subBasketName: null, mainLineId: "temporary-direct", mainLineName: "Site protection", revisionId: "revision-direct", sourceItemStatus: "active", sourceRevisionStatus: "active", sourceItemVersion: 2, sourceRevisionVersion: 1, uomId: "uom-each", uomCode: "NOS", uomName: "Each", uomDecimalScale: 0, unit: "Each", specification: null, rate: 10, ratePaise: 1000, quantity: 1, included: true, amount: 10, amountPaise: 1000 }],
      subtotal: 10, gst: 1.8, total: 11.8
    };
    let saveRequests = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/leads/lead-1") && method === "GET") return response(leadFixture);
      if (url.endsWith("/leads/lead-1/estimate") && method === "GET") return response(savedEstimate);
      if (url.includes("/estimation/catalogue?") && method === "GET") {
        const readyFlag = new URL(url, "http://localhost").searchParams.get("includeReadyNonActive");
        return readyFlag
          ? Response.json({ error: { code: "VALIDATION_ERROR", message: "Request validation failed.", fields: { includeReadyNonActive: "Unrecognized field" } } }, { status: 400 })
          : response({ items: [{ id: "basket-active", name: "Active basket", displayOrder: 1, subBaskets: [], directTemporaryItems: [] }], pagination: { limit: 100, offset: 0, total: 1, hasMore: false }, ineligibleLineCount: 0 });
      }
      if (url.endsWith("/leads/lead-1/estimate") && method === "PUT") {
        saveRequests += 1;
        throw new Error("Temporary line must not reach the older save schema");
      }
      throw new Error(`Unexpected request: ${method} ${url}`);
    });
    const user = userEvent.setup();
    renderWorkspace();
    expect(await screen.findByRole("region", { name: "Saved items unavailable in current Configuration" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
    expect(screen.getByText(/This catalogue service cannot save temporary items yet/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    expect(saveRequests).toBe(0);
  });

  it("refreshes changed Draft source versions before retrying a rejected first save", async () => {
    const basket = (revisionVersion: number) => ({
      id: "basket-pop", name: "POP / Gypsum", displayOrder: 1, directTemporaryItems: [],
      subBaskets: [{ id: "sub-na", basketId: "basket-pop", name: "NA", displayOrder: 1, mainLines: [], temporaryItems: [{
        id: "temporary-cove", showByDefault: true, mainLineId: "temporary-cove", itemType: "temporary", basketId: "basket-pop", subBasketId: "sub-na", name: "Cove in Gypsum", displayOrder: 1,
        revisionId: revisionVersion === 2 ? "revision-cove" : "revision-cove-next", itemStatus: "draft", revisionStatus: "draft", itemVersion: 5, revisionVersion, modeBaseRatesPaise: { pmc: null, sub_vendor: 2000, in_house: null },
        uom: revisionVersion === 2
          ? { id: "uom-rft", code: "RFT", name: "Running foot", decimalScale: 2 }
          : { id: "uom-sqft", code: "SQFT", name: "Square foot", decimalScale: 2 }
      }] }]
    });
    const saves: Array<Record<string, unknown>> = [];
    let catalogueReads = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/leads/lead-1") && method === "GET") return response(leadFixture);
      if (url.endsWith("/leads/lead-1/estimate") && method === "GET") return response(null);
      if (url.includes("/estimation/catalogue?") && method === "GET") {
        catalogueReads += 1;
        return response({ items: [basket(catalogueReads === 1 ? 2 : 3)], pagination: { limit: 100, offset: 0, total: 1, hasMore: false }, ineligibleLineCount: 0 });
      }
      if (url.endsWith("/leads/lead-1/estimate") && method === "PUT") {
        const payload = JSON.parse(String(init?.body)) as Record<string, unknown>;
        saves.push(payload);
        if (saves.length === 1) return Response.json({ error: { code: "ESTIMATE_CATALOGUE_CHANGED", message: "Source changed." } }, { status: 409 });
        const line = (payload.lineItems as Array<Record<string, unknown>>)[0]!;
        return response({ ...payload, id: "estimate-1", version: 1, lineItems: [{ ...line, id: "saved-cove", mainBasketName: "POP / Gypsum", subBasketName: "NA", mainLineName: "Cove in Gypsum", sourceItemStatus: "draft", sourceRevisionStatus: "draft", sourceItemVersion: 5, sourceRevisionVersion: 3, uomCode: "SQFT", uomName: "Square foot", uomDecimalScale: 2, unit: "Square foot", specification: null, rate: 20, amount: 20, amountPaise: 2000 }], subtotal: 20, gst: 3.6, total: 23.6, status: "draft", approvalRequired: false });
      }
      throw new Error(`Unexpected request: ${method} ${url}`);
    });
    const user = userEvent.setup();
    renderWorkspace();
    expect(await screen.findByRole("button", { name: /^(?:Add|Added) POP \/ Gypsum$/ })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Select rooms" }));
    await user.click(screen.getByRole("checkbox", { name: "Living & Dining" }));
    await user.click(screen.getByRole("button", { name: "Done" }));
    await user.click(screen.getByRole("button", { name: /^(?:Add|Added) POP \/ Gypsum$/ }));
    await user.click(screen.getByRole("button", { name: "Continue to item selection" }));
    await addConfiguredItem(user, "Cove in Gypsum");
    expect(screen.getByRole("status", { name: /Selling rate.*Cove in Gypsum/ })).toHaveTextContent("To be confirmed");
    await user.type(screen.getByRole("spinbutton", { name: /Quantity.*Cove in Gypsum/ }), "1");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByText(/Configuration changed since you opened this estimate/)).toBeVisible();
    expect((saves[0]!.lineItems as Array<Record<string, unknown>>)[0]).toMatchObject({ itemVersion: 5, revisionVersion: 2 });
    await user.click(screen.getByRole("button", { name: "Refresh catalogue" }));
    await waitFor(() => expect(catalogueReads).toBe(2));
    await waitFor(() => expect(screen.queryByText(/Configuration changed since you opened this estimate/)).not.toBeInTheDocument());
    expect(screen.getByRole("checkbox", { name: /Cove in Gypsum/ })).toBeChecked();
    expect(screen.getByRole("status", { name: /Selling rate.*Cove in Gypsum/ })).toHaveTextContent("To be confirmed");
    expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
    expect(screen.getByText(/Unit changed from Running foot to Square foot/)).toBeVisible();
    await user.clear(screen.getByRole("spinbutton", { name: /Quantity \(Square foot\).*Cove in Gypsum/ }));
    await user.type(screen.getByRole("spinbutton", { name: /Quantity \(Square foot\).*Cove in Gypsum/ }), "1");
    expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(saves).toHaveLength(2));
    expect((saves[1]!.lineItems as Array<Record<string, unknown>>)[0]).toMatchObject({ revisionId: "revision-cove-next", itemVersion: 5, revisionVersion: 3, uomId: "uom-sqft", ratePaise: 2000 });
    expect(await screen.findByText(/^Draft source$/)).toBeVisible();
  });

  it("separates a missing new selection from saved unavailable items and blocks its first save", async () => {
    const temporaryItem = { id: "temporary-cove", showByDefault: true, mainLineId: "temporary-cove", itemType: "temporary", basketId: "basket-pop", subBasketId: "sub-na", name: "Cove in Gypsum", displayOrder: 1,
      revisionId: "revision-cove", itemStatus: "inactive", revisionStatus: "active", itemVersion: 5, revisionVersion: 2, modeBaseRatesPaise: { pmc: null, sub_vendor: 2000, in_house: null },
      uom: { id: "uom-rft", code: "RFT", name: "Running foot", decimalScale: 2 } };
    let catalogueReads = 0;
    let saveRequests = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/leads/lead-1") && method === "GET") return response(leadFixture);
      if (url.endsWith("/leads/lead-1/estimate") && method === "GET") return response(null);
      if (url.includes("/estimation/catalogue?") && method === "GET") {
        catalogueReads += 1;
        return response({ items: [{ id: "basket-pop", name: "POP / Gypsum", displayOrder: 1, directTemporaryItems: [], subBaskets: [{ id: "sub-na", basketId: "basket-pop", name: "NA", displayOrder: 1, mainLines: [], temporaryItems: catalogueReads === 1 ? [temporaryItem] : [] }] }], pagination: { limit: 100, offset: 0, total: 1, hasMore: false }, ineligibleLineCount: 0 });
      }
      if (url.endsWith("/leads/lead-1/estimate") && method === "PUT") {
        saveRequests += 1;
        throw new Error("Unavailable first save should be blocked in the builder");
      }
      throw new Error(`Unexpected request: ${method} ${url}`);
    });
    const user = userEvent.setup();
    renderWorkspace();
    expect(await screen.findByRole("button", { name: /^(?:Add|Added) POP \/ Gypsum$/ })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Select rooms" }));
    await user.click(screen.getByRole("checkbox", { name: "Living & Dining" }));
    await user.click(screen.getByRole("button", { name: "Done" }));
    await user.click(screen.getByRole("button", { name: /^(?:Add|Added) POP \/ Gypsum$/ }));
    await user.click(screen.getByRole("button", { name: "Continue to item selection" }));
    await addConfiguredItem(user, "Cove in Gypsum");
    expect(screen.getByRole("status", { name: /Selling rate.*Cove in Gypsum/ })).toHaveTextContent("To be confirmed");
    await user.click(screen.getAllByRole("button", { name: "Refresh available items" })[0]!);
    const unavailable = await screen.findByRole("region", { name: "Unavailable new selections" });
    expect(within(unavailable).getByRole("checkbox", { name: /Cove in Gypsum/ })).toBeChecked();
    expect(screen.queryByRole("region", { name: "Saved items unavailable in current Configuration" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
    expect(screen.getByText(/A Main Line is no longer available in Configuration/)).toBeVisible();
    await user.click(within(unavailable).getByRole("checkbox", { name: /Cove in Gypsum/ }));
    expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled();
    expect(saveRequests).toBe(0);
  });

  it("refreshes a successful empty catalogue in place and reveals new grouped and direct items", async () => {
    const emptyBasket = { id: "basket-pop", name: "POP / Gypsum", displayOrder: 1, directTemporaryItems: [], subBaskets: [
      { id: "sub-na", basketId: "basket-pop", name: "NA", displayOrder: 1, mainLines: [], temporaryItems: [] }
    ] };
    const populatedBasket = { ...emptyBasket,
      directTemporaryItems: [{ id: "direct-protection", showByDefault: true, mainLineId: "direct-protection", basketId: "basket-pop", subBasketId: null, itemType: "temporary", name: "Site protection", displayOrder: 1, revisionId: "revision-direct", modeBaseRatesPaise: { pmc: null, sub_vendor: 1100, in_house: null }, uom: { id: "uom-each", code: "NOS", name: "each", decimalScale: 0 } }],
      subBaskets: [{ ...emptyBasket.subBaskets[0]!, mainLines: [
        { id: "line-gypsum", showByDefault: true, mainLineId: "line-gypsum", basketId: "basket-pop", subBasketId: "sub-na", itemType: "main_line", name: "Gypsum finishing", displayOrder: 1, revisionId: "revision-line", modeBaseRatesPaise: { pmc: null, sub_vendor: 2000, in_house: null }, uom: { id: "uom-sqft", code: "SQFT", name: "sq ft", decimalScale: 2 } }
      ] }]
    };
    const pendingRefresh = deferred<Response>();
    let catalogueReads = 0;
    let stored: Record<string, unknown> | null = null;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/leads/lead-1")) return response(leadFixture);
      if (url.endsWith("/leads/lead-1/estimate") && init?.method === "PUT") {
        stored = { ...estimateFixture("draft"), ...JSON.parse(String(init.body)), id: "saved-empty", version: 1 };
        return response(stored);
      }
      if (url.endsWith("/leads/lead-1/estimate")) return response(stored);
      if (url.includes("/estimation/catalogue?")) {
        catalogueReads += 1;
        if (catalogueReads === 3) return pendingRefresh.promise;
        if (catalogueReads === 4) return Response.json({ error: { code: "UNAVAILABLE", message: "Read failed" } }, { status: 503 });
        if (catalogueReads === 5) return response({ items: [populatedBasket], pagination: { limit: 100, offset: 0, total: 1, hasMore: false }, ineligibleLineCount: 0 });
        return response({ items: [emptyBasket], pagination: { limit: 100, offset: 0, total: 1, hasMore: false }, ineligibleLineCount: 0 });
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    const user = userEvent.setup();
    renderWorkspace();
    expect(await screen.findByRole("button", { name: /^(?:Add|Added) POP \/ Gypsum$/ })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Select rooms" }));
    await user.click(screen.getByRole("checkbox", { name: "Living & Dining" }));
    await user.click(screen.getByRole("button", { name: "Done" }));
    await user.click(screen.getByRole("button", { name: /^(?:Add|Added) POP \/ Gypsum$/ }));
    await user.click(screen.getByRole("button", { name: "Refresh available items" }));
    await waitFor(() => expect(catalogueReads).toBe(2));
    expect(screen.getByRole("button", { name: /^(?:Add|Added) POP \/ Gypsum$/ })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "Continue to item selection" }));
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Refresh available items" })[0]!);
    await waitFor(() => expect(catalogueReads).toBe(3));
    expect(screen.getByText("Refreshing…")).toBeVisible();
    for (const button of screen.getAllByRole("button", { name: "Refresh available items" })) expect(button).toBeDisabled();
    pendingRefresh.resolve(response({ items: [populatedBasket], pagination: { limit: 100, offset: 0, total: 1, hasMore: false }, ineligibleLineCount: 0 }));
    await waitFor(() => expect(screen.getByRole("checkbox", { name: /Gypsum finishing/ })).toBeEnabled());
    expect(screen.getByRole("button", { name: "Add items" })).toBeEnabled();
    expect(screen.getByRole("checkbox", { name: /Site protection/ })).toBeEnabled();
    expect(screen.queryByText(/No available items in this Main Basket/)).not.toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Rooms" })).toHaveTextContent("Living & Dining");
    await user.click(screen.getByRole("button", { name: "Refresh available items" }));
    expect((await screen.findAllByRole("alert"))[0]).toHaveTextContent("Available items could not be refreshed. The last loaded catalogue is shown. Try again.");
    expect(screen.getByRole("checkbox", { name: /Gypsum finishing/ })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Refresh available items" }));
    await waitFor(() => expect(catalogueReads).toBe(5));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: /^(?:Save and edit|Edit|View) baskets$/ }));
    await screen.findByRole("heading", { name: "Configure estimate" });
    expect(screen.getByRole("button", { name: /^(?:Add|Added) POP \/ Gypsum$/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /^(?:Add|Added) POP \/ Gypsum$/ })).not.toHaveAccessibleDescription();
  });

  const clientFeedback = {
    note: "Reduce the false ceiling to 120 sqft. Keep the current finish.",
    occurredAt: "2026-09-30T10:15:00.000Z",
    reviewRoundId: "round-1"
  };

  it("keeps Client feedback through editing and draft save, then clears it after the new submitted round is confirmed", async () => {
    const initial = { ...estimateFixture("client_changes_requested"), clientFeedback };
    const revisedDraft = {
      ...initial,
      status: "draft" as const,
      lineItems: initial.lineItems.map((line) => ({ ...line, quantity: 120 }))
    };
    const published = {
      ...revisedDraft,
      status: "sent_to_client" as const,
      clientReview: reviewSummary("disabled", { id: "round-2", estimateVersion: 6 }),
      clientFeedback: null
    };
    const harness = installWorkspaceHarness({
      initialEstimate: initial,
      refetchedEstimate: revisedDraft,
      publication: { endpoint: "submit", result: published, response: { ...published, clientFeedback: undefined }, deferRefetch: true }
    });
    const invalidate = vi.spyOn(QueryClient.prototype, "invalidateQueries");
    const user = userEvent.setup();
    renderWorkspace();

    const feedback = await screen.findByRole("region", { name: "Changes requested" });
    expect(within(feedback).getByText(clientFeedback.note)).toBeVisible();
    expect(feedback.querySelector("time")).toHaveAttribute("datetime", clientFeedback.occurredAt);
    const quantity = await screen.findByRole("spinbutton", { name: /false ceiling.*quantity/i });
    await user.clear(quantity);
    await user.type(quantity, "120");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Estimate draft saved.");
    expect(harness.counts.estimateGets).toBe(1);
    expect(screen.getByText(clientFeedback.note)).toBeVisible();
    expect(screen.getByRole("spinbutton", { name: /false ceiling.*quantity/i })).toHaveValue(120);
    const saveRequest = harness.requests.find((request) => request.method === "PUT");
    expect(JSON.parse(String(saveRequest?.body)).lineItems[0].quantity).toBe(120);

    await user.click(screen.getByRole("button", { name: "Submit" }));
    await completeSubmissionChecklist(user);
    await screen.findByText(/Submitted for approval. Portal access is unconfirmed/);
    expect(screen.getByText(clientFeedback.note)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Submit" })).not.toBeInTheDocument();
    harness.releaseRefetch();
    await waitFor(() => expect(screen.queryByRole("region", { name: "Changes requested" })).not.toBeInTheDocument());
    expect(harness.counts.submits).toBe(1);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: estimateWorkflowKeys.client });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: clientKeys.projects });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: projectWorkflowKeys.all });
    expect(screen.queryByRole("button", { name: "Submit" })).not.toBeInTheDocument();
  });

  it("labels retained feedback as stale and prevents repeat submission when publication succeeds but refresh fails", async () => {
    const initial = { ...estimateFixture("draft"), clientFeedback };
    const published = { ...estimateFixture("sent_to_client", reviewSummary("disabled")), clientFeedback: null };
    const options: WorkspaceHarnessOptions = {
      initialEstimate: initial,
      refetchedEstimate: published,
      publication: { endpoint: "submit", result: published, response: { ...published, clientFeedback: undefined } },
      refetchFailure: true
    };
    const harness = installWorkspaceHarness(options);
    const user = userEvent.setup();
    renderWorkspace();
    await user.click(await screen.findByRole("button", { name: "Submit" }));
    await completeSubmissionChecklist(user);

    const feedback = screen.getByRole("region", { name: "Changes requested" });
    expect(await within(feedback).findByRole("alert")).toHaveTextContent("The latest feedback could not be loaded.");
    expect(screen.getByText(clientFeedback.note)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Submit" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save draft" })).not.toBeInTheDocument();
    options.refetchFailure = false;
    await user.click(screen.getByRole("button", { name: "Refresh feedback" }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Changes requested" })).not.toBeInTheDocument());
    expect(harness.counts.submits).toBe(1);
  });

  it.each(["save", "submit"] as const)("retains the Client request and edited values when %s fails", async (failure) => {
    const initial = { ...estimateFixture("client_changes_requested"), clientFeedback };
    const harness = installWorkspaceHarness({ initialEstimate: initial, refetchedEstimate: initial, failure });
    const user = userEvent.setup();
    renderWorkspace();
    const quantity = await screen.findByRole("spinbutton", { name: /false ceiling.*quantity/i });
    await user.clear(quantity);
    await user.type(quantity, "120");
    await user.click(screen.getByRole("button", { name: failure === "save" ? "Save draft" : "Submit" }));
    if (failure !== "save") await completeSubmissionChecklist(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(failure === "submit"
      ? "Your changes are saved, but submission could not be confirmed."
      : "The estimate action could not be completed.");
    expect(screen.getByText(clientFeedback.note)).toBeVisible();
    expect(quantity).toHaveValue(120);
    expect(screen.getByRole("button", { name: "Submit" })).toBeEnabled();
    expect(harness.counts.submits).toBe(failure === "save" ? 0 : 1);
  });

  it("retains Client feedback while a revised estimate awaits design approval", async () => {
    const initial = { ...estimateFixture("draft"), clientFeedback };
    const awaitingDesign = { ...initial, status: "pending_manager_assignment" as const, approvalRequired: true };
    installWorkspaceHarness({
      initialEstimate: initial,
      refetchedEstimate: awaitingDesign,
      publication: { endpoint: "submit", result: awaitingDesign }
    });
    const user = userEvent.setup();
    renderWorkspace();
    await user.click(await screen.findByRole("button", { name: "Submit" }));
    await completeSubmissionChecklist(user);
    await screen.findByText("Submitted. A design manager must now assign a designer for approval.");
    expect(screen.getByText(clientFeedback.note)).toBeVisible();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Submit" })).not.toBeInTheDocument());
  });

  it("shows useful legacy empty-note feedback separately from design requests", async () => {
    const initial = { ...estimateFixture("client_changes_requested"), clientFeedback: { ...clientFeedback, note: "  ", reviewRoundId: null } };
    installWorkspaceHarness({ initialEstimate: initial, refetchedEstimate: initial });
    renderWorkspace();
    const feedback = await screen.findByRole("region", { name: "Changes requested" });
    expect(within(feedback).getByText(/The client requested changes without an explanation/)).toBeVisible();
    expect(await screen.findByRole("heading", { name: "Plan change requests" })).toBeVisible();
    expect(within(feedback).queryByText("No open plan requests.")).not.toBeInTheDocument();
  });

  it("does not carry feedback into another project's estimate after navigation", async () => {
    const first = { ...estimateFixture("draft"), clientFeedback };
    const second = {
      ...estimateFixture("client_approved"), id: "estimate-2", subtotal: 60000, gst: 10800, total: 70800,
      lineItems: first.lineItems.map((line) => ({ ...line, rate: 120, quantity: 500 })), clientFeedback: null
    };
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/leads/lead-1/estimate")) return response(first);
      if (url.endsWith("/leads/lead-2/estimate")) return response(second);
      if (url.endsWith("/leads/lead-1")) return response(leadFixture);
      if (url.endsWith("/leads/lead-2")) return response({ ...leadFixture, id: "lead-2", projectName: "Neel villa", clientName: "Neel Roy" });
      throw new Error(`Unexpected request: ${url}`);
    });
    const user = userEvent.setup();
    renderWithQuery(
      <MemoryRouter initialEntries={["/estimator-sales/leads/lead-1/estimate"]}>
        <Link to="/estimator-sales/leads/lead-2/estimate">Open Neel villa</Link>
        <Routes><Route path="/estimator-sales/leads/:leadId/estimate" element={<LeadEstimateWorkspace />} /></Routes>
      </MemoryRouter>
    );
    expect(await screen.findByText(clientFeedback.note)).toBeVisible();
    await user.click(screen.getByRole("link", { name: "Open Neel villa" }));
    await screen.findByRole("button", { name: /^(?:Save and edit|Edit|View) baskets$/ });
    expect(await screen.findByLabelText("Estimate amount including GST: ₹70,800")).toBeVisible();
    expect(screen.queryByRole("region", { name: "Changes requested" })).not.toBeInTheDocument();
    expect(screen.queryByText(clientFeedback.note)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Submit" })).not.toBeInTheDocument();
  });

  it("keeps a delayed submission attached to its originating lead after navigation", async () => {
    const initial = { ...estimateFixture("draft"), clientFeedback };
    const published = { ...estimateFixture("sent_to_client"), clientFeedback: null };
    const second = {
      ...estimateFixture("draft"), id: "estimate-2", subtotal: 60000, gst: 10800, total: 70800,
      lineItems: initial.lineItems.map((line) => ({ ...line, rate: 120, quantity: 500 })),
      clientFeedback: { ...clientFeedback, note: "Use oak finish in the villa.", reviewRoundId: "round-8" }
    };
    const pendingSubmission = deferred<Response>();
    let publishedFirst = false;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/leads/lead-1/estimate/submit")) return pendingSubmission.promise;
      if (url.endsWith("/leads/lead-1/estimate") && init?.method === "PUT") return response(initial);
      if (url.endsWith("/leads/lead-1/estimate")) return response(publishedFirst ? published : initial);
      if (url.endsWith("/leads/lead-2/estimate")) return response(second);
      if (url.endsWith("/leads/lead-1")) return response(leadFixture);
      if (url.endsWith("/leads/lead-2")) return response({ ...leadFixture, id: "lead-2", projectName: "Neel villa", clientName: "Neel Roy" });
      throw new Error(`Unexpected request: ${url}`);
    });
    const user = userEvent.setup();
    renderWithQuery(
      <MemoryRouter initialEntries={["/estimator-sales/leads/lead-1/estimate"]}>
        <Link to="/estimator-sales/leads/lead-2/estimate">Open Neel villa</Link>
        <Routes><Route path="/estimator-sales/leads/:leadId/estimate" element={<LeadEstimateWorkspace />} /></Routes>
      </MemoryRouter>
    );
    await user.click(await screen.findByRole("button", { name: "Submit" }));
    await completeSubmissionChecklist(user);
    await user.click(screen.getByRole("link", { name: "Open Neel villa" }));
    expect(await screen.findByText(second.clientFeedback.note)).toBeVisible();
    publishedFirst = true;
    pendingSubmission.resolve(response(published));
    await waitFor(() => expect(screen.getByRole("button", { name: "Submit" })).toBeEnabled());
    expect(screen.getByText(second.clientFeedback.note)).toBeVisible();
    expect(screen.getByLabelText("Estimate amount including GST: ₹70,800")).toBeVisible();
    expect(screen.queryByText(/Submitted for approval. Portal access is unconfirmed/)).not.toBeInTheDocument();
  });

  it("posts the exact current round and version to the encoded email-retry endpoint", async () => {
    const requests: Array<{ url: string; init?: RequestInit }> = [];
    const summary = reviewSummary("sent");
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      requests.push({ url: String(input), init });
      return response(summary);
    });
    await expect(
      retryEstimateClientEmail("estimate-1", { roundId: "round-1", version: 3 })
    ).resolves.toEqual(summary);
    expect(requests).toHaveLength(1);
    expect(requests[0]?.url).toBe("/api/v1/estimates/estimate-1/client-email/retry");
    expect(requests[0]?.init?.method).toBe("POST");
    expect(requests[0]?.init?.body).toBe('{"roundId":"round-1","version":3}');
  });

  it.each(["queued", "sent", "failed", "disabled"] as const)(
    "uses the low-value %s publication result for notice copy and retains it after the immediate refetch",
    async (deliveryStatus) => {
      const initial = estimateFixture("draft");
      const published = estimateFixture("sent_to_client", reviewSummary(deliveryStatus));
      const harness = installWorkspaceHarness({
        initialEstimate: initial,
        refetchedEstimate: published,
        publication: { endpoint: "submit", result: published, deferRefetch: true }
      });
      const user = userEvent.setup();
      renderWorkspace();

      await user.click(await screen.findByRole("button", { name: "Submit" }));
      await completeSubmissionChecklist(user);
      const notice = await screen.findByText(/Submitted for approval. Portal access is unconfirmed/i);
      expect(notice).toHaveAttribute("role", "status");
      expect(notice).toHaveTextContent(deliveryCopy[deliveryStatus]);
      expect(harness.counts.submits).toBe(1);
      expect(harness.counts.sends).toBe(0);
      expect(harness.counts.estimateGets).toBe(2);

      harness.releaseRefetch();
      const delivery = await screen.findByRole("region", { name: "Estimate email delivery" });
      expect(within(delivery).getByText(deliveryCopy[deliveryStatus])).toBeVisible();
      expect(harness.counts.submits).toBe(1);
      expect(harness.counts.sends).toBe(0);
    }
  );

  it.each(["queued", "sent", "failed", "disabled"] as const)(
    "uses the high-value %s send result for notice copy and retains it after the immediate refetch",
    async (deliveryStatus) => {
      const initial = estimateFixture("ready_for_client");
      const published = estimateFixture("sent_to_client", reviewSummary(deliveryStatus));
      const harness = installWorkspaceHarness({
        initialEstimate: initial,
        refetchedEstimate: published,
        publication: { endpoint: "send", result: published, deferRefetch: true }
      });
      const user = userEvent.setup();
      renderWorkspace();

      await user.click(await screen.findByRole("button", { name: "Send to client" }));
      await completeSubmissionChecklist(user);
      const notice = await screen.findByText(/Portal access is unconfirmed/i);
      expect(notice).toHaveAttribute("role", "status");
      expect(notice).toHaveTextContent(deliveryCopy[deliveryStatus]);
      expect(harness.counts.saves).toBe(0);
      expect(harness.counts.submits).toBe(0);
      expect(harness.counts.sends).toBe(1);
      expect(harness.counts.estimateGets).toBe(2);

      harness.releaseRefetch();
      const delivery = await screen.findByRole("region", { name: "Estimate email delivery" });
      expect(within(delivery).getByText(deliveryCopy[deliveryStatus])).toBeVisible();
      expect(harness.counts.submits).toBe(0);
      expect(harness.counts.sends).toBe(1);
    }
  );

  it("retries only the exact failed round, refetches its updated state, and never replays Submit or Send", async () => {
    const failed = reviewSummary("failed");
    const sent = reviewSummary("sent", { version: 4, deliveryAttemptCount: 2 });
    const harness = installWorkspaceHarness({
      initialEstimate: estimateFixture("sent_to_client", failed),
      refetchedEstimate: estimateFixture("sent_to_client", sent),
      retry: { result: sent }
    });
    const user = userEvent.setup();
    renderWorkspace();

    const delivery = await screen.findByRole("region", { name: "Estimate email delivery" });
    await user.click(within(delivery).getByRole("button", { name: "Retry email" }));

    expect(await screen.findByText("Estimate email delivery updated.")).toHaveAttribute(
      "role",
      "status"
    );
    await waitFor(() => expect(harness.counts.estimateGets).toBe(2));
    expect(
      within(screen.getByRole("region", { name: "Estimate email delivery" })).getByText(
        "Email sent"
      )
    ).toBeVisible();
    expect(harness.counts).toEqual({
      estimateGets: 2,
      saves: 0,
      submits: 0,
      sends: 0,
      retries: 1
    });
    const posts = harness.requests.filter((request) => request.method === "POST");
    expect(posts).toEqual([
      expect.objectContaining({
        url: "/api/v1/estimates/estimate-1/client-email/retry",
        body: '{"roundId":"round-1","version":3}'
      })
    ]);
  });

  it("announces a 409 as stale, refetches once, and does not replay retry, Submit, or Send", async () => {
    const failed = reviewSummary("failed");
    const queued = reviewSummary("queued", { version: 4, deliveryAttemptCount: 2 });
    const harness = installWorkspaceHarness({
      initialEstimate: estimateFixture("sent_to_client", failed),
      refetchedEstimate: estimateFixture("sent_to_client", queued),
      retry: { conflict: true }
    });
    const user = userEvent.setup();
    renderWorkspace();

    const delivery = await screen.findByRole("region", { name: "Estimate email delivery" });
    await user.click(within(delivery).getByRole("button", { name: "Retry email" }));

    expect(
      await screen.findByText("Email delivery changed. Refreshed the latest status.")
    ).toHaveAttribute("role", "alert");
    await waitFor(() => expect(harness.counts.estimateGets).toBe(2));
    expect(
      within(screen.getByRole("region", { name: "Estimate email delivery" })).getByText(
        "Email queued"
      )
    ).toBeVisible();
    expect(harness.counts).toEqual({
      estimateGets: 2,
      saves: 0,
      submits: 0,
      sends: 0,
      retries: 1
    });
    const posts = harness.requests.filter((request) => request.method === "POST");
    expect(posts).toEqual([
      expect.objectContaining({
        url: "/api/v1/estimates/estimate-1/client-email/retry",
        body: '{"roundId":"round-1","version":3}'
      })
    ]);
  });

  it("does not render or request the design upload workspace for an estimator", async () => {
    const requests: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      requests.push(url);
      if (url.endsWith("/leads/lead-1")) {
        return response({ id: "lead-1", clientName: "Asha Shah", projectName: "Asha home", location: "Pune", propertyType: "2BHK" });
      }
      if (url.endsWith("/leads/lead-1/estimate")) {
        return response({ id: "estimate-1", propertyType: "2BHK", rooms: [{ id: "room-living", label: "Living Room", icon: "🛋️", typeId: "living", sqft: 200, length: null, width: null }], scopes: ["FC"], lineItems: [], subtotal: 0, gst: 0, total: 0, status: "draft", approvalRequired: false });
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    renderWithQuery(
      <MemoryRouter initialEntries={["/estimator-sales/leads/lead-1/estimate"]}>
        <Routes><Route path="/estimator-sales/leads/:leadId/estimate" element={<LeadEstimateWorkspace />} /></Routes>
      </MemoryRouter>
    );

    expect(await screen.findByRole("heading", { name: "Configure estimate" })).toBeVisible();
    expect(
      screen.queryByRole("heading", { name: "Upload design plans" })
    ).not.toBeInTheDocument();
    expect(
      requests.some((url) => url.endsWith("/estimates/estimate-1/design-uploads"))
    ).toBe(false);
  });
});

describe("property-aware estimate setup", () => {
  const setupCatalogue = {
    items: [{ id: "basket-finish", name: "Room finishes", displayOrder: 1, subBaskets: [{
      id: "sub-finish", basketId: "basket-finish", name: "Finish", displayOrder: 1,
      mainLines: [{ id: "line-finish", mainLineId: "line-finish", basketId: "basket-finish", subBasketId: "sub-finish", name: "Configured finish", displayOrder: 1,
        revisionId: "revision-finish", inHouseBaseRatePaise: 7500, uom: { id: "uom-sqft", code: "SQFT", name: "sq ft", decimalScale: 2 } }]
    }] }], pagination: { limit: 100, offset: 0, total: 1, hasMore: false }, ineligibleLineCount: 0
  };
  const setupRooms = [
    { id: "stable-master", typeId: "master", label: "Master Bedroom", icon: "", sqft: 120, length: 12, width: 10 },
    { id: "stable-3", typeId: "bedroom3", label: "Bedroom 3", icon: "", sqft: 160, length: 16, width: 10 },
    { id: "stable-music", typeId: "music-room", label: "Music Room", icon: "", sqft: 60, length: 10, width: 6 }
  ];
  const configuredFinish = {
    id: "saved-finish", source: "configuration", catalogueId: "line-finish", roomId: "stable-3", roomName: "Bedroom 3",
    mainBasketId: "basket-finish", mainBasketName: "Room finishes", subBasketId: "sub-finish", subBasketName: "Finish",
    mainLineId: "line-finish", mainLineName: "Configured finish", revisionId: "revision-finish", uomId: "uom-sqft", uomCode: "SQFT",
    uomName: "sq ft", uomDecimalScale: 2, unit: "sq ft", specification: null, rate: 80, ratePaise: 8000,
    quantity: 2, included: true, amount: 160, amountPaise: 16000
  };
  const legacySetup = () => ({ ...estimateFixture("draft"), propertyType: "Villa", rooms: setupRooms,
    lineItems: [{ ...estimateFixture("draft").lineItems[0], roomName: "Master Bedroom" }] });

  function installSetupHarness(initial: Record<string, unknown> | null = null, propertyType = "Villa") {
    let stored = initial;
    let failure = false;
    let deferredSave: ReturnType<typeof deferred<Response>> | null = null;
    const inputs: Array<Record<string, unknown>> = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/leads/lead-1") && method === "GET") return response({ ...leadFixture, propertyType });
      if (url.endsWith("/leads/lead-1/estimate") && method === "GET") return response(stored);
      if (url.includes("/estimation/catalogue?") && method === "GET") return response(setupCatalogue);
      if (url.includes("/estimation/recommendations?") && method === "GET") return response({ sources: [] });
      if (url.endsWith("/leads/lead-1/estimate") && method === "PUT") {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        inputs.push(body);
        if (deferredSave) return deferredSave.promise;
        if (failure) return Response.json({ error: { code: "UNAVAILABLE", message: "Save unavailable" } }, { status: 503 });
        stored = { ...estimateFixture("draft"), ...stored, ...body };
        return response(stored);
      }
      throw new Error(`Unexpected request: ${method} ${url}`);
    });
    return {
      inputs,
      failSave() { failure = true; },
      allowSave() { failure = false; },
      holdSave() { deferredSave = deferred<Response>(); },
      rejectHeldSave() { deferredSave?.resolve(Response.json({ error: { code: "SAVE_REJECTED", message: "Review the estimate before saving." } }, { status: 422 })); deferredSave = null; }
    };
  }

  async function chooseProperty(user: ReturnType<typeof userEvent.setup>, type: string) {
    await user.click(screen.getByRole("button", { name: /^Property type:/ }));
    await user.click(screen.getByRole("option", { name: type }));
  }

  it("saves inline dimensions by stable room ID and reloads unequal retained values", async () => {
    const harness = installSetupHarness({ ...legacySetup(), propertyType: "1BHK", bedroomCount: null });
    const user = userEvent.setup();
    const view = renderWorkspace();
    await screen.findByRole("heading", { name: "Estimate workspace" });
    await user.click(screen.getByRole("button", { name: /^(?:Save and edit|Edit|View) baskets$/ }));
    await user.click(screen.getByRole("button", { name: "Select rooms" }));
    expect(screen.getByRole("spinbutton", { name: "Master Bedroom length" })).toHaveValue(12);
    expect(screen.getByRole("spinbutton", { name: "Bedroom 3 length" })).toHaveValue(16);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Bedroom 3 width" }), { target: { value: "7" } });
    await user.type(screen.getByRole("textbox", { name: "Search rooms" }), "Music");
    expect(screen.queryByRole("spinbutton", { name: "Bedroom 3 width" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("spinbutton", { name: "Music Room length" }), { target: { value: "9" } });
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(harness.inputs).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Select rooms" }));
    await user.clear(screen.getByRole("textbox", { name: "Search rooms" }));
    expect(screen.getByRole("spinbutton", { name: "Bedroom 3 width" })).toHaveValue(7);
    expect(screen.getByRole("checkbox", { name: "Bedroom 3" })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Done" }));
    await user.click(screen.getByRole("button", { name: "Return to saved items" }));
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Estimate draft saved.");
    expect(harness.inputs[0].rooms).toEqual([
      setupRooms[0],
      { ...setupRooms[1], width: 7, sqft: 112 },
      { ...setupRooms[2], length: 9, sqft: 54 }
    ]);
    view.unmount();
    renderWorkspace();
    await screen.findByRole("heading", { name: "Estimate workspace" });
    await user.click(screen.getByRole("button", { name: /^(?:Save and edit|Edit|View) baskets$/ }));
    await user.click(screen.getByRole("button", { name: "Select rooms" }));
    expect(screen.getByRole("spinbutton", { name: "Master Bedroom length" })).toHaveValue(12);
    expect(screen.getByRole("spinbutton", { name: "Bedroom 3 width" })).toHaveValue(7);
    expect(screen.getByRole("spinbutton", { name: "Music Room length" })).toHaveValue(9);
    expect(harness.inputs).toHaveLength(1);
  });

  it("validates variable counts, keeps counts between variable types, and resets them across fixed types", async () => {
    installSetupHarness();
    const user = userEvent.setup();
    renderWorkspace();
    const count = await screen.findByRole("spinbutton", { name: "Number of bedrooms" });
    expect(count).toHaveValue(null);
    expect(count).toHaveAccessibleDescription(/Enter the number of bedrooms to continue/);
    await user.click(screen.getByRole("button", { name: "Select rooms" }));
    expect(screen.queryByRole("group", { name: "Bedrooms" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: "Living & Dining" }));
    await user.click(screen.getByRole("button", { name: "Done" }));
    await user.click(screen.getByRole("button", { name: "Add Room finishes" }));
    const continueButton = screen.getByRole("button", { name: "Continue to item selection" });
    for (const value of ["0", "-1", "1.5", "51"]) {
      fireEvent.change(count, { target: { value } });
      expect(count).toHaveAttribute("aria-invalid", "true");
      expect(count).toHaveAccessibleDescription(/Enter a whole number from 1 to 50/);
      expect(continueButton).toBeDisabled();
    }
    fireEvent.change(count, { target: { value: "5" } });
    expect(continueButton).toBeEnabled();
    await chooseProperty(user, "Duplex");
    expect(count).toHaveValue(5);
    await chooseProperty(user, "Penthouse");
    expect(count).toHaveValue(5);
    await user.click(screen.getByRole("button", { name: "Select rooms" }));
    expect(screen.getByRole("checkbox", { name: "Bedroom 5 Balcony" })).toBeVisible();
    expect(screen.queryByRole("checkbox", { name: "Bedroom 6" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Done" }));
    await chooseProperty(user, "4BHK");
    expect(screen.queryByRole("spinbutton", { name: "Number of bedrooms" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Select rooms" }));
    expect(screen.getByRole("checkbox", { name: "Bedroom 4" })).toBeVisible();
    expect(screen.queryByRole("checkbox", { name: "Bedroom 5" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Done" }));
    await chooseProperty(user, "Villa");
    expect(screen.getByRole("spinbutton", { name: "Number of bedrooms" })).toHaveValue(null);
    expect(continueButton).toBeDisabled();
  });

  it("saves and reloads count five with only common/accessory rooms and preserves local setup after a rejected pending save", async () => {
    const harness = installSetupHarness();
    const user = userEvent.setup();
    const view = renderWorkspace();
    fireEvent.change(await screen.findByRole("spinbutton", { name: "Number of bedrooms" }), { target: { value: "5" } });
    await user.click(screen.getByRole("button", { name: "Select rooms" }));
    await user.click(screen.getByRole("checkbox", { name: "Living & Dining" }));
    await user.click(screen.getByRole("checkbox", { name: "Bedroom 5 Balcony" }));
    expect(screen.getByRole("checkbox", { name: "Bedroom 5" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Bedroom 5 Bathroom" })).not.toBeChecked();
    await user.click(screen.getByRole("button", { name: "Done" }));
    await user.click(screen.getByRole("button", { name: "Add Room finishes" }));
    await user.click(screen.getByRole("button", { name: "Continue to item selection" }));
    harness.holdSave();
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    const editBaskets = screen.getByRole("button", { name: /^(?:Save and edit|Edit|View) baskets$/ });
    expect(editBaskets).toBeDisabled();
    await user.click(editBaskets);
    expect(screen.queryByRole("spinbutton", { name: "Number of bedrooms" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Estimate items for Living & Dining" })).toBeVisible();
    harness.rejectHeldSave();
    expect(await screen.findByRole("alert")).toHaveTextContent("The estimate action could not be completed");
    expect(editBaskets).toBeEnabled();
    await user.click(editBaskets);
    const count = await screen.findByRole("spinbutton", { name: "Number of bedrooms" });
    expect(count).toBeEnabled();
    expect(count).toHaveValue(5);
    expect(screen.getByRole("button", { name: "Remove Bedroom 5 Balcony from selected rooms" })).toBeVisible();
    expect(await screen.findByText("Estimate draft saved.")).toBeVisible();
    expect(harness.inputs[1]).toMatchObject({ propertyType: "Villa", bedroomCount: 5 });
    expect(harness.inputs[1].rooms).toEqual(harness.inputs[0].rooms);
    expect((harness.inputs[1].rooms as Array<{ typeId: string }>).map((room) => room.typeId)).toEqual(["living", "balcony_bedroom5"]);
    view.unmount();
    renderWorkspace();
    expect(await screen.findByRole("spinbutton", { name: "Number of bedrooms" })).toHaveValue(5);
    expect(screen.getByRole("button", { name: "Remove Bedroom 5 Balcony from selected rooms" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Remove Bedroom 5 from selected rooms" })).not.toBeInTheDocument();
  });

  it("retains legacy labels, IDs, dimensions and configured/legacy items when the profile shrinks", async () => {
    const initial = { ...legacySetup(), bedroomCount: 5, selectedMainBasketIds: ["basket-finish"],
      lineItems: [...legacySetup().lineItems, configuredFinish] };
    const harness = installSetupHarness(initial);
    const user = userEvent.setup();
    renderWorkspace();
    await screen.findByRole("heading", { name: "Estimate workspace" });
    await user.click(screen.getByRole("button", { name: /^(?:Save and edit|Edit|View) baskets$/ }));
    fireEvent.change(screen.getByRole("spinbutton", { name: "Number of bedrooms" }), { target: { value: "1" } });
    await chooseProperty(user, "1BHK");
    expect(screen.getByText(/Previously selected rooms are kept/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Select rooms" }));
    expect(screen.getByRole("spinbutton", { name: "Bedroom 3 length" })).toHaveValue(16);
    expect(screen.getByRole("checkbox", { name: "Master Bedroom" })).toBeChecked();
    expect(screen.queryByRole("checkbox", { name: "Bedroom 1" })).not.toBeInTheDocument();
    const retained = screen.getByRole("group", { name: "Previously selected" });
    expect(within(retained).getByRole("checkbox", { name: "Bedroom 3" })).toBeChecked();
    expect(within(retained).getByRole("checkbox", { name: "Music Room" })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Done" }));
    await user.click(screen.getByRole("button", { name: "Return to saved items" }));
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Estimate draft saved.");
    expect(harness.inputs[0]).toMatchObject({ propertyType: "1BHK", bedroomCount: null, rooms: setupRooms });
    expect(harness.inputs[0].lineItems).toEqual(expect.arrayContaining([
      expect.objectContaining({ source: "legacy", roomName: "Master Bedroom", quantity: 200, rate: 95 }),
      expect.objectContaining({ source: "configuration", roomId: "stable-3", roomName: "Bedroom 3", quantity: 2, ratePaise: 8000, included: true })
    ]));
    await user.click(screen.getByRole("button", { name: /^(?:Save and edit|Edit|View) baskets$/ }));
    await user.click(screen.getByRole("button", { name: "Select rooms" }));
    await user.click(screen.getByRole("checkbox", { name: "Bedroom 3" }));
    expect(screen.queryByRole("spinbutton", { name: "Bedroom 3 length" })).not.toBeInTheDocument();
    expect(screen.getByRole("spinbutton", { name: "Master Bedroom length" })).toHaveValue(12);
    await user.click(screen.getByRole("button", { name: "Return to saved items" }));
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(harness.inputs).toHaveLength(2));
    expect(harness.inputs[1].lineItems).toEqual([expect.objectContaining({ source: "legacy", roomName: "Master Bedroom" })]);
  });

  it("shows saved items without inferring a missing count and gives an accessible Configure route before saving", async () => {
    const harness = installSetupHarness(legacySetup());
    const user = userEvent.setup();
    renderWorkspace();
    expect(await screen.findByRole("button", { name: "Configure bedrooms" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Submit" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(screen.queryByRole("dialog", { name: "Before submitting your estimate" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Earlier catalogue items" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Configure bedrooms" }));
    const count = screen.getByRole("spinbutton", { name: "Number of bedrooms" });
    await waitFor(() => expect(count).toHaveFocus());
    expect(count).toHaveValue(null);
    expect(harness.inputs).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Select rooms" }));
    expect(screen.queryByRole("group", { name: "Bedrooms" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "Previously selected" })).getAllByRole("checkbox")).toHaveLength(3);
    await user.click(screen.getByRole("button", { name: "Done" }));
    fireEvent.change(count, { target: { value: "4" } });
    await user.click(screen.getByRole("button", { name: "Return to saved items" }));
    expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled();
  });

  it("keeps a locked old Penthouse readable with disabled setup controls and no blocking requirement", async () => {
    installSetupHarness({ ...legacySetup(), propertyType: "Penthouse", status: "client_approved" });
    const user = userEvent.setup();
    renderWorkspace();
    await screen.findByRole("heading", { name: "Estimate workspace" });
    expect(screen.queryByRole("button", { name: "Configure bedrooms" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save draft" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^(?:Save and edit|Edit|View) baskets$/ }));
    expect(screen.getByRole("button", { name: "Property type: Penthouse" })).toBeDisabled();
    expect(screen.getByRole("spinbutton", { name: "Number of bedrooms" })).toBeDisabled();
    expect(screen.getByRole("spinbutton", { name: "Number of bedrooms" })).not.toHaveAttribute("aria-invalid");
    expect(screen.getByRole("button", { name: "Select rooms" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Select rooms" }));
    expect(screen.getByRole("checkbox", { name: "Master Bedroom" })).toBeDisabled();
    expect(screen.getByRole("spinbutton", { name: "Master Bedroom length" })).toBeDisabled();
    expect(screen.getByRole("spinbutton", { name: "Master Bedroom length" })).toHaveValue(12);
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("spinbutton", { name: "Master Bedroom length" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Return to saved items" }));
    expect(screen.getByRole("region", { name: "Earlier catalogue items" })).toBeVisible();
  });

  it("creates the Studio combined living area without bedroom options", async () => {
    installSetupHarness(null, "Studio");
    const user = userEvent.setup();
    renderWorkspace();
    await user.click(await screen.findByRole("button", { name: "Select rooms" }));
    expect(screen.queryByRole("group", { name: "Bedrooms" })).not.toBeInTheDocument();
    expect(screen.queryByRole("spinbutton", { name: "Number of bedrooms" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: "Living / Sleeping Area" }));
    await user.click(screen.getByRole("checkbox", { name: "Common Bathroom" }));
    expect(screen.getByRole("spinbutton", { name: "Living / Sleeping Area length" })).toBeVisible();
    expect(screen.getByRole("spinbutton", { name: "Common Bathroom length" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Done" }));
  });
});

it.each([false, true])("preserves explicitly saved In-house components on reload and Remove despite unsaved PMC edits, with refresh: %s", async refreshBeforeRemove => {
  const components = [
    { id: "base", basketId: "basket-pop", basketName: "Ceilings", subBasketId: "sub-na", subBasketName: "Framework", baseRatePaise: 1200 },
    { id: "paint", basketId: "basket-paint", basketName: "Painting", subBasketId: "sub-paint", subBasketName: "Finish", baseRatePaise: 800 }
  ];
  const catalogue = { items: [{ id: "basket-pop", name: "POP / Gypsum", displayOrder: 1, subBaskets: [{ id: "sub-na", basketId: "basket-pop", name: "NA", displayOrder: 1,
    mainLines: [{ id: "line-pop", mainLineId: "line-pop", basketId: "basket-pop", subBasketId: "sub-na", name: "POP false ceiling", displayOrder: 1, revisionId: "revision-pop", itemVersion: 1, revisionVersion: 1,
      pmcPricing: pmcPricingFixture(5000), modeBaseRatesPaise: { pmc: 5000, sub_vendor: 10000, in_house: null }, inHouseComponents: components,
      uom: { id: "uom-sq", code: "SQFT", name: "sq ft", decimalScale: 2 } }] }] }], pagination: { limit: 100, offset: 0, total: 1, hasMore: false }, ineligibleLineCount: 0 };
  const pricingFor = (line: Record<string, unknown>) => ({ formulaVersion: "in_house_components_v1", mainLineId: "line-pop", revisionId: "revision-pop", sourceItemVersion: 1, sourceRevisionVersion: 1,
    modeTier: "signature", quantity: String(line.quantity), uom: { id: "uom-sq", code: "SQFT", name: "sq ft", decimalScale: 2 }, selectedComponentIds: ["base"],
    components: [{ id: "base", basketId: "basket-pop", subBasketId: "sub-na", basketName: "Ceilings", subBasketName: "Framework", laborSellingPaise: 500, materialSellingPaise: 1001, totalPaise: 1501 }], totalPaise: 1501, inputFingerprint: "a".repeat(64) });
  let savedEstimate: Record<string, unknown> | null = {
    id: "estimate-components", version: 1, propertyType: "2BHK", status: "draft", approvalRequired: false,
    rooms: [{ id: "room-living", label: "Living & Dining", typeId: "living", sqft: 300 }], scopes: [], selectedMainBasketIds: ["basket-pop"],
    subtotal: 100, gst: 18, total: 118,
    lineItems: [{ id: "saved-pop", source: "configuration", itemType: "main_line", catalogueId: "line-pop", mainLineId: "line-pop",
      roomId: "room-living", roomName: "Living & Dining", mainBasketId: "basket-pop", mainBasketName: "POP / Gypsum", subBasketId: "sub-na", subBasketName: "NA",
      mainLineName: "POP false ceiling", revisionId: "revision-pop", sourceItemVersion: 1, sourceRevisionVersion: 1,
      uomId: "uom-sq", uomCode: "SQFT", uomName: "sq ft", uomDecimalScale: 2, unit: "sq ft", specification: null,
      classification: "special", pricingMode: "in_house", rateSource: "configuration", modeTier: "signature", selectedInHouseComponentIds: [],
      quantity: 1, included: true, rate: null, ratePaise: null, amount: 0, amountPaise: 0 }]
  };
  const saves: Array<Record<string, unknown>> = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input), method = init?.method ?? "GET";
    if (url.endsWith("/leads/lead-1") && method === "GET") return response(leadFixture);
    if (url.endsWith("/leads/lead-1/estimate") && method === "GET") return response(savedEstimate);
    if (url.includes("/estimation/catalogue?")) return response(catalogue);
    if (url.includes("/estimation/catalogue/recommendations?")) return response({ sources: [{ mainLineId: "line-pop",
      available: true, revisionId: "revision-pop", itemVersion: catalogue.items[0].subBaskets[0].mainLines[0].itemVersion,
      revisionVersion: catalogue.items[0].subBaskets[0].mainLines[0].revisionVersion, rules: [], guidance: [] }] });
    if (url.endsWith("/leads/lead-1/estimate/in-house-preview") && method === "POST") {
      const request = JSON.parse(String(init?.body));
      return response({ lines: request.lines.map((line: Record<string, unknown>) => ({ key: line.key, state: "ready", componentPricing: pricingFor(line), issues: [] })) });
    }
    if (url.endsWith("/leads/lead-1/estimate") && method === "PUT") {
      const payload = JSON.parse(String(init?.body)) as Record<string, unknown>;
      saves.push(payload);
      savedEstimate = { ...payload, id: "estimate-components", version: saves.length, status: "draft", approvalRequired: false, subtotal: (payload.lineItems as Array<Record<string, unknown>>).some(line => line.included) ? 15.01 : 0, gst: (payload.lineItems as Array<Record<string, unknown>>).some(line => line.included) ? 2.70 : 0, total: (payload.lineItems as Array<Record<string, unknown>>).some(line => line.included) ? 17.71 : 0,
        lineItems: (payload.lineItems as Array<Record<string, unknown>>).map((line) => ({ ...line, id: "saved-pop", mainBasketName: "POP / Gypsum", subBasketName: "NA", mainLineName: "POP false ceiling", uomCode: "SQFT", uomName: "sq ft", uomDecimalScale: 2, unit: "sq ft", rate: null, ratePaise: null, amountPaise: line.included ? 1501 : 0, amount: line.included ? 15.01 : 0, sourceItemVersion: 1, sourceRevisionVersion: 1, componentPricing: pricingFor(line) })) };
      return response(savedEstimate);
    }
    throw new Error(`Unexpected request: ${method} ${url}`);
  });
  const user = userEvent.setup(); const view = renderWorkspace();
  await screen.findByRole("checkbox", { name: /POP false ceiling/ });
  expect(screen.queryByRole("radio", { name: /Special item type/ })).not.toBeInTheDocument();
  expect(screen.queryByRole("radio", { name: /pricing mode/ })).not.toBeInTheDocument();
  const choices = screen.getByRole("group", { name: /In-house components for/ });
  expect(within(choices).getByRole("checkbox", { name: /Ceilings \/ Framework/ })).not.toBeChecked();
  expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
  await user.click(within(choices).getByRole("checkbox", { name: /Ceilings \/ Framework/ }));
  expect(screen.getByRole("textbox", { name: /Selling rate.*POP false ceiling/ })).toBeDisabled();
  await waitFor(() => expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled());
  expect(screen.getByLabelText(/Amount for.*POP false ceiling/)).toHaveTextContent("₹17.71");
  expect(screen.getByRole("checkbox", { name: /Ceilings \/ Framework/ })).toBeChecked();
  expect(screen.getByRole("checkbox", { name: /Painting \/ Finish/ })).not.toBeChecked();
  await user.click(screen.getByRole("button", { name: "Save draft" }));
  await screen.findByText("Estimate draft saved.");
  expect((saves[0]!.lineItems as unknown[])[0]).toMatchObject({ selectedInHouseComponentIds: ["base"], pricingMode: "in_house",
    ratePaise: null, rateSource: "configuration", pricingBasis: "in_house_components_v1", componentPricingFingerprint: "a".repeat(64) });
  await waitFor(() => expect(screen.getByRole("switch", { name: /PMC pricing mode/ })).toBeEnabled());
  await user.click(screen.getByRole("switch", { name: /PMC pricing mode/ }));
  expect(screen.getByRole("textbox", { name: /Selling rate.*POP false ceiling/ })).toHaveValue("11.8");
  await user.click(screen.getByRole("switch", { name: /PMC pricing mode/ }));
  expect(screen.queryByRole("group", { name: /In-house components for/ })).not.toBeInTheDocument();
  expect(screen.getByRole("textbox", { name: /Selling rate.*POP false ceiling/ })).toHaveValue("118");
  expect(screen.getByLabelText(/Amount for.*POP false ceiling/)).toHaveTextContent(/^₹118$/u);
  expect(saves).toHaveLength(1);
  view.unmount();
  components.push({ ...components[1]!, id: "new", subBasketName: "Added later" });
  renderWorkspace();
  const restored = await screen.findByRole("group", { name: /In-house components for/ });
  expect(within(restored).getByRole("checkbox", { name: /Ceilings \/ Framework/ })).toBeChecked();
  expect(within(restored).getByRole("checkbox", { name: /Painting \/ Finish/ })).not.toBeChecked();
  expect(within(restored).getByRole("checkbox", { name: /Painting \/ Added later/ })).not.toBeChecked();
  if (refreshBeforeRemove) {
    const source = catalogue.items[0]!.subBaskets[0]!.mainLines[0]!;
    source.itemVersion = 2; source.revisionVersion = 2;
    Object.assign(components[0]!, { unavailableReason: "Unavailable after Configuration refresh" });
    await user.click(screen.getByRole("button", { name: "Refresh available items" }));
    await screen.findByText("Review unavailable selected In-house components.");
  }
  await user.click(screen.getByRole("checkbox", { name: /Include POP false ceiling in/ }));
  expect(screen.getByRole("checkbox", { name: /Include POP false ceiling in/ })).not.toBeChecked();
  await user.click(screen.getByRole("button", { name: "Save draft" }));
  await waitFor(() => expect(saves).toHaveLength(2));
  expect((saves[1]!.lineItems as unknown[])[0]).toMatchObject({ id: "saved-pop", mainLineId: "line-pop", included: false,
    selectedInHouseComponentIds: ["base"], pricingMode: "in_house", modeTier: "signature", ratePaise: null,
    rateSource: "configuration", pricingBasis: "in_house_components_v1", componentPricingFingerprint: "a".repeat(64) });

  if (refreshBeforeRemove) expect((saves[1]!.lineItems as unknown[])[0]).toMatchObject({ itemVersion: 2, revisionVersion: 2 });

});


it("saves the real legacy row ID through edits, save-response merge and reload without substituting its UI key", async () => {
  const base = estimateFixture("draft");
  let stored = { ...base, version: 4, lineItems: base.lineItems.map(line => ({ ...line, id: "legacy-real-saved-id" })) };
  const saves: Array<Record<string, unknown>> = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input), method = init?.method ?? "GET";
    if (url.endsWith("/leads/lead-1")) return response(leadFixture);
    if (url.endsWith("/leads/lead-1/estimate") && method === "GET") return response(stored);
    if (url.endsWith("/leads/lead-1/estimate") && method === "PUT") {
      const body = JSON.parse(String(init?.body));
      saves.push(body);
      stored = { ...stored, ...body, version: stored.version + 1 };
      return response(stored);
    }
    throw new Error(`Unexpected request: ${method} ${url}`);
  });
  const user = userEvent.setup(), view = renderWorkspace();
  const quantity = await screen.findByRole("spinbutton", { name: /quantity/i });
  await user.clear(quantity); await user.type(quantity, "201");
  await user.click(screen.getByRole("button", { name: "Save draft" }));
  await screen.findByText("Estimate draft saved.");
  expect(saves[0]!.lineItems).toEqual([expect.objectContaining({ source: "legacy", id: "legacy-real-saved-id", catalogueId: "FC01", quantity: 201, rate: 95 })]);
  await waitFor(() => expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled());
  await user.click(screen.getByRole("button", { name: "Save draft" }));
  await waitFor(() => expect(saves).toHaveLength(2));
  expect((saves[1]!.lineItems as Array<Record<string, unknown>>)[0]!.id).toBe("legacy-real-saved-id");
  view.unmount(); renderWorkspace();
  expect(await screen.findByRole("spinbutton", { name: /quantity/i })).toHaveValue(201);
  await user.click(screen.getByRole("button", { name: "Save draft" }));
  await waitFor(() => expect(saves).toHaveLength(3));
  expect((saves[2]!.lineItems as Array<Record<string, unknown>>)[0]!.id).toBe("legacy-real-saved-id");
});
