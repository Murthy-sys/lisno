import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { tokenStorage } from "../../api/client";
import type { Lead, LeadActivity, LeadStage } from "../../api/types";
import { AuthProvider } from "../../auth/AuthProvider";
import { authorizationFor } from "../../test/authFixtures";
import { renderApp, renderWithQuery } from "../../test/render";
import type { DesignWorkflowView } from "../workflow/projectWorkflowApi";
import { LeadDetail } from "./LeadDetail";
import { leadKeys } from "./leadsApi";

const stageCases: Array<[LeadStage, string, string | null]> = [
  ["new_lead", "New lead", "Start estimate"], ["contacted", "Contacted", "Start estimate"],
  ["site_visit", "Site visit", "Start estimate"], ["design_meeting", "Design meeting", "Start estimate"],
  ["estimate_in_progress", "Estimate in progress", "Continue estimate"], ["estimate_sent", "Estimate sent", "Continue estimate"],
  ["negotiation", "Negotiation", "Continue estimate"], ["nurture", "Nurture", "Start estimate"],
  ["won", "Won", "Continue estimate"], ["lost", "Lost", null]
];

function makeLead(overrides: Partial<Lead> = {}): Lead {
  return {
    id: "lead-cedar", projectId: "project-cedar", ownerId: "sales-1", clientName: "Cedar Homes", projectName: "Cedar Loft",
    clientEmail: "cedar@example.com", clientMobile: "9000000002", stage: "new_lead", propertyType: "2BHK", location: "Mysuru",
    budgetMin: 1800000, budgetMax: 2400000, nextAction: "Review estimate", nextActionAt: "2026-10-15T09:00:00.000Z",
    source: "Referral", builder: null, areaSqft: null, targetHandoverAt: null, notes: null, latestActivityAt: null,
    createdAt: "2026-10-13T09:00:00.000Z", updatedAt: "2026-10-13T09:00:00.000Z",
    stageEnteredAt: null, lostReason: null, competitorName: null, nextActionSource: null, ...overrides
  };
}

const paymentIssue = "The project needs a confirmed approved estimate before Initial payment received can be recorded.";
const workflow: DesignWorkflowView = {
  projectId: "project-cedar", projectName: "Cedar Loft", serverNow: "2026-10-13T09:00:00.000Z", floors: [],
  estimateApprovalStatus: "awaiting_approval",
  initialPayment: { confirmedAt: null, canConfirm: false, version: 0, status: "awaiting_estimate_approval", issue: paymentIssue },
  notices: [{ id: "scope-review", stageId: "estimate", message: "Review the updated project scope before sending the estimate." }]
};

type FollowUpPayload = { type: LeadActivity["type"]; outcome: NonNullable<LeadActivity["outcome"]>; note: string | null; stage?: LeadStage; expectedStage: LeadStage; nextActionType?: LeadActivity["nextActionType"]; nextActionDate?: string | null; lostReason?: Lead["lostReason"]; competitorName?: string | null };

function mockLeadApi(leads: Lead[], { planReview = false, role = "estimator_sales" as "estimator_sales" | "designer", followUpPermissions = ["estimation.lead_activity.read", "estimation.lead_activity.create"] } = {}) {
  tokenStorage.set("sales-token");
  const api: {
    requests: Array<{ url: string; method: string }>;
    updates: Array<{ url: string; payload: { stage: LeadStage } }>;
    followUps: Array<{ url: string; payload: FollowUpPayload }>;
    activities: Record<string, LeadActivity[]>;
    read?: (lead: Lead) => Response | Promise<Response>;
    upload?: (lead: Lead) => Response;
    fetchEstimate?: () => Response | Promise<Response>;
    patch?: (lead: Lead, value: LeadStage) => Response | Promise<Response>;
    post?: (lead: Lead, payload: FollowUpPayload) => Response | Promise<Response>;
    listActivities?: (lead: Lead) => Response | Promise<Response>;
  } = { requests: [], updates: [], followUps: [], activities: {} };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    api.requests.push({ url, method });
    if (url === "/api/v1/auth/me") return Response.json({ data: { id: "sales-1", name: "Sales", email: "sales@example.com", role } });
    if (url === "/api/v1/auth/authorization") return Response.json({ data: authorizationFor(role, [
      ...authorizationFor(role).permissions, "design.plan_response_tasks.read", "projects.design_workflow.read",
      ...(planReview ? ["estimation.lead.update", "estimation.estimate.save"] as const : []),
      ...(followUpPermissions as Array<"estimation.lead_activity.read" | "estimation.lead_activity.create">)
    ]) });
    const uploadLead = method === "PUT" && leads.find(item => url === `/api/v1/leads/${item.id}/floor-plan`);
    if (uploadLead && api.upload) return api.upload(uploadLead);
    const activityLead = leads.find((item) => url.startsWith(`/api/v1/leads/${item.id}/activities`));
    if (activityLead && method === "GET") {
      if (api.listActivities) return api.listActivities(activityLead);
      const items = api.activities[activityLead.id] ?? [];
      return Response.json({ data: { items, pagination: { limit: 50, offset: 0, total: items.length, hasMore: false } } });
    }
    if (activityLead && method === "POST") {
      const payload = JSON.parse(String(init?.body)) as FollowUpPayload;
      api.followUps.push({ url, payload });
      if (api.post) return api.post(activityLead, payload);
      // Mirrors the write: the follow-up and any stage change land together.
      const stageBefore = activityLead.stage;
      const stageAfter = payload.stage ?? stageBefore;
      const occurredAt = "2026-12-17T11:00:00.000Z";
      const activity: LeadActivity = {
        id: `activity-${api.followUps.length}`, leadId: activityLead.id, actorId: "sales-1", actorName: "Sana Sales", type: payload.type,
        outcome: payload.outcome, note: payload.note, occurredAt, createdAt: occurredAt, nextActionType: payload.nextActionType ?? null,
        nextActionAt: payload.nextActionDate ? `${payload.nextActionDate}T00:00:00+05:30` : null, stageBefore, stageAfter,
        lostReason: payload.lostReason ?? null, competitorName: payload.competitorName ?? null
      };
      api.activities[activityLead.id] = [activity, ...(api.activities[activityLead.id] ?? [])];
      activityLead.stage = stageAfter;
      if (stageAfter !== stageBefore) activityLead.stageEnteredAt = occurredAt;
      activityLead.lostReason = stageAfter === "lost" ? payload.lostReason ?? null : null;
      activityLead.competitorName = stageAfter === "lost" ? payload.competitorName ?? null : null;
      return Response.json({ data: { activity, lead: activityLead } }, { status: 201 });
    }
    const lead = leads.find((item) => url === `/api/v1/leads/${item.id}`);
    if (lead) {
      if (method === "PATCH") {
        const payload = JSON.parse(String(init?.body)) as { stage: LeadStage };
        api.updates.push({ url, payload });
        if (api.patch) return api.patch(lead, payload.stage);
        // A site and scope edit carries no stage and leaves it untouched.
        if ("stage" in payload) lead.stage = payload.stage; else Object.assign(lead, payload);
      } else if (api.read) return api.read(lead);
      return Response.json({ data: lead });
    }
    if (url.startsWith("/api/v1/leads?")) return Response.json({ data: { items: leads, pagination: { limit: 20, offset: 0, total: leads.length, hasMore: false } } });
    if (url === "/api/v1/estimates") return Response.json({ data: [] });
    if (leads.some((item) => url === `/api/v1/leads/${item.id}/estimate`)) return api.fetchEstimate?.() ?? Response.json({ data: null });
    if (url === "/api/v1/projects/project-cedar/estimate-requirements") return Response.json({ data: { projectId: "project-cedar", requirementsVersion: 0, estimateVersion: null, phase: "pre", editingAllowed: true, editingBlockReason: null, canResolve: false, requirements: [], mainBaskets: [], rooms: [], indicativeTotalPaise: null, pricingComplete: false } });
    if (url.startsWith("/api/v1/estimation/catalogue?")) return Response.json({ data: {
      items: [], pagination: { limit: 100, offset: 0, total: 0, hasMore: false }, ineligibleLineCount: 0
    } });
    if (url === "/api/v1/projects/project-cedar/design-workflow") return Response.json({ data: workflow });
    if (url === "/api/v1/projects/project-cedar/status") return Response.json({ data: {
      projectId: workflow.projectId, projectName: workflow.projectName, serverNow: workflow.serverNow,
      projectStatus: "active", state: "active", currentStage: { key: "estimate_preparation", label: "Estimate preparation" }, issue: null,
      pendingActions: [{ id: "prepare-cedar", stageKey: "estimate_preparation", stageLabel: "Estimate preparation", action: "Prepare the estimate", state: "pending", responsibleRole: "estimator_sales", people: [{ id: "sales-1", name: "Cedar Sales", role: "estimator_sales" }], scheduledAt: null, deadlineAt: null, blocker: null }]
    } });
    if (url === "/api/v1/admin/design-plan-response-tasks?projectId=project-cedar") return Response.json({ data: [] });
    throw new Error(`Unhandled request: ${method} ${url}`);
  });
  return api;
}

function expectLatestLayout(lead: Lead, action: string | null) {
  const heading = screen.getByRole("heading", { level: 1, name: lead.projectName });
  expect(heading).toBeVisible();
  expect(screen.queryByRole("heading", { level: 1, name: lead.clientName })).not.toBeInTheDocument();
  expect(screen.getByRole("combobox", { name: "Lead stage" })).toHaveValue(lead.stage);
  const stageLabel = stageCases.find(([value]) => value === lead.stage)![1];
  expect(within(heading.closest("header")!).getByText(stageLabel, { selector: "p" })).toBeVisible();
  const contact = screen.getByRole("list", { name: "Client contact details" });
  expect(contact).toHaveTextContent(lead.clientName);
  if (lead.clientMobile) expect(within(contact).getByRole("link", { name: lead.clientMobile })).toHaveAttribute("href", `tel:${lead.clientMobile}`);
  if (lead.clientEmail) expect(within(contact).getByRole("link", { name: lead.clientEmail })).toHaveAttribute("href", `mailto:${lead.clientEmail}`);
  if (lead.propertyType) expect(screen.getByText(lead.propertyType, { exact: true })).toBeVisible();
  if (lead.location) expect(screen.getByText(lead.location, { exact: true })).toBeVisible();
  const estimate = screen.getByRole("region", { name: "Estimate" });
  const steps = within(estimate).getByRole("list", { name: "Estimate steps" });
  expect(steps.tagName).toBe("OL");
  expect(within(steps).getAllByRole("listitem").map((step) => step.textContent)).toEqual([
    "1Rooms & Dimensions", "2Select Scope", "3Generate Estimate"
  ]);
  expect(within(steps).queryByRole("button")).not.toBeInTheDocument();
  expect(within(steps).queryByRole("link")).not.toBeInTheDocument();
  expect(steps.querySelector("[aria-current]")).toBeNull();
  if (action) {
    expect(within(estimate).getAllByRole("button")).toHaveLength(1);
    expect(within(estimate).getByRole("button", { name: action })).toBeVisible();
  } else expect(within(estimate).queryByRole("button")).not.toBeInTheDocument();
  if (lead.stage === "lost") expect(estimate).not.toHaveTextContent("Next action:");
  else expect(estimate).toHaveTextContent(`Next action: ${lead.nextAction}`);
  expect(estimate).not.toHaveTextContent(lead.clientName);
  expect(screen.queryByText("Configure rooms, dimensions and scope. Follow-ups remain available independently.")).not.toBeInTheDocument();
  const followUps = screen.getByRole("region", { name: "Follow-ups" });
  expect(within(followUps).getByRole("button", { name: "Log follow-up" })).toBeEnabled();
  expect(estimate.compareDocumentPosition(followUps) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.queryByRole("textbox", { name: "Follow-up note" })).not.toBeInTheDocument();
  expect(screen.queryByRole("combobox", { name: "Activity type" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Add follow-up" })).not.toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Initial payment status" })).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Initial payment" })).not.toBeInTheDocument();
  expect(screen.queryByText(paymentIssue)).not.toBeInTheDocument();
}

describe("Lead floor plan measurement review", () => {
  const stored = { fileName: "stored.pdf", mimeType: "application/pdf" as const, sizeBytes: 4, uploadedAt: "2026-12-16T06:00:00.000Z" };
  const replacement = { ...stored, fileName: "updated.pdf", uploadedAt: "2026-12-17T07:00:00.000Z" };
  const file = () => new File(["%PDF"], replacement.fileName, { type: replacement.mimeType });

  // Stop at the route boundary so the workspace cannot consume the one-time request.
  function Destination() {
    const { pathname, state } = useLocation();
    return <output aria-label="Estimate destination">{JSON.stringify({ pathname, state })}</output>;
  }

  async function setup(lead: Lead, access: "owner" | "read-only" | "designer" = "owner", fetchEstimate?: () => Promise<Response>) {
    const user = userEvent.setup();
    const api = mockLeadApi([lead], { role: access === "designer" ? "designer" : "estimator_sales", planReview: access === "owner" });
    api.fetchEstimate = fetchEstimate;
    api.upload = current => {
      current.floorPlan = replacement;
      return Response.json({ data: { floorPlan: replacement } });
    };
    renderWithQuery(<MemoryRouter initialEntries={[`/estimator-sales/leads/${lead.id}`]}>
      <AuthProvider><Routes>
        <Route path="/estimator-sales/leads/:leadId" element={<LeadDetail returnTo={access === "designer" ? "/designer/design-plans" : undefined} />} />
        <Route path="/estimator-sales/leads/:leadId/estimate" element={<Destination />} />
      </Routes></AuthProvider>
    </MemoryRouter>);
    const section = within(await screen.findByRole("region", { name: "Site and scope" }));
    return { api, section, user };
  }

  async function expectReview(lead: Lead, uploadedAt: string) {
    const destination = await screen.findByLabelText("Estimate destination");
    expect(JSON.parse(destination.textContent!)).toEqual({
      pathname: `/estimator-sales/leads/${lead.id}/estimate`,
      state: { reviewFloorPlan: { leadId: lead.id, uploadedAt } }
    });
  }

  it("opens a stored plan on request without writing to the in-progress lead", async () => {
    const lead = makeLead({ projectId: null, stage: "estimate_in_progress", floorPlan: stored });
    const { api, section, user } = await setup(lead);
    await user.click(section.getByRole("button", { name: "Read measurements" }));
    await expectReview(lead, stored.uploadedAt);
    expect(api.requests.filter(request => request.method !== "GET")).toEqual([]);
  });

  it.each([false, true])("opens the newly saved plan automatically on an in-progress lead (replacement %s)", async replace => {
    const lead = makeLead({ projectId: null, stage: "estimate_in_progress", floorPlan: replace ? stored : null });
    const { api, section, user } = await setup(lead);
    await user.upload(section.getByLabelText("Floor plan file"), file());
    await expectReview(lead, replacement.uploadedAt);
    expect(api.requests.filter(request => request.method !== "GET")).toEqual([
      { method: "PUT", url: `/api/v1/leads/${lead.id}/floor-plan` }
    ]);
  });

  it("waits for an in-flight estimate check before reviewing an upload", async () => {
    let release!: () => void;
    const waiting = new Promise<void>(resolve => { release = resolve; });
    const lead = makeLead({ projectId: null, stage: "estimate_in_progress", estimationWorkflowVersion: 3, floorPlan: stored });
    const { section, user } = await setup(lead, "owner", async () => {
      await waiting;
      return Response.json({ data: null });
    });
    expect(section.getByRole("button", { name: "Read measurements" })).toBeDisabled();
    await user.upload(section.getByLabelText("Floor plan file"), file());
    expect(screen.queryByLabelText("Estimate destination")).toBeNull();
    release();
    await expectReview(lead, replacement.uploadedAt);
  });

  it("keeps a post-approval quote out of measurement review", async () => {
    const lead = makeLead({ projectId: null, stage: "estimate_in_progress", estimationWorkflowVersion: 3, floorPlan: stored });
    const { section } = await setup(lead, "owner", async () =>
      Response.json({ data: { status: "draft", estimation: { phase: "post", workflowVersion: 3 } } }));
    await waitFor(() => expect(section.queryByRole("button", { name: "Read measurements" })).toBeNull());
  });

  it("stays on the lead with the previous attachment when a replacement fails", async () => {
    const lead = makeLead({ projectId: null, stage: "estimate_in_progress", floorPlan: stored });
    const { api, section, user } = await setup(lead);
    api.upload = () => Response.json({ error: { code: "INVALID_FILE", message: "Invalid file." } }, { status: 400 });
    await user.upload(section.getByLabelText("Floor plan file"), file());
    expect(await section.findByRole("button", { name: "Retry upload" })).toBeEnabled();
    expect(section.getByText(stored.fileName)).toBeVisible();
    expect(screen.queryByLabelText("Estimate destination")).toBeNull();
    expect(api.updates).toEqual([]);
  });

  it.each(["new_lead", "contacted"] as const)("starts a %s lead only when Sales explicitly requests review", async stage => {
    const lead = makeLead({ projectId: null, stage });
    const { api, section, user } = await setup(lead);
    await user.upload(section.getByLabelText("Floor plan file"), file());
    const start = await section.findByRole("button", { name: "Start estimate and review plan" });
    expect(api.updates).toEqual([]);
    expect(lead.stage).toBe(stage);
    expect(screen.queryByLabelText("Estimate destination")).toBeNull();
    await user.click(start);
    await expectReview(lead, replacement.uploadedAt);
    expect(api.updates).toEqual([{ url: `/api/v1/leads/${lead.id}`, payload: { stage: "estimate_in_progress" } }]);
  });

  it.each([
    ["lost", "owner"], ["nurture", "owner"], ["estimate_in_progress", "read-only"], ["estimate_in_progress", "designer"]
  ] as const)("does not offer review on %s for %s access", async (stage, access) => {
    const lead = makeLead({ projectId: null, stage, floorPlan: stored });
    const { api, section } = await setup(lead, access);
    expect(section.getByText(stored.fileName)).toBeVisible();
    expect(section.queryByRole("button", { name: /Read measurements|Start estimate and review plan/ })).toBeNull();
    expect(api.updates).toEqual([]);
  });
});

describe("Lead details", () => {
  it("shows one status-and-owner chip in the linked lead header without opening the drawer", async () => {
    const lead = makeLead();
    const api = mockLeadApi([lead]);
    renderApp([`/estimator-sales/leads/${lead.id}`]);
    const chip = await screen.findByRole("button", { name: "Project status" });
    expect(chip).toHaveTextContent("Estimate preparation");
    expect(chip).toHaveTextContent("Cedar Sales");
    expect(chip.closest("header")).toContainElement(screen.getByRole("heading", { name: lead.projectName }));
    expect(screen.getAllByRole("button", { name: "Project status" })).toHaveLength(1);
    expect(screen.queryByRole("dialog", { name: "Project status" })).not.toBeInTheDocument();
    expect(api.updates).toEqual([]);
  });

  it.each([undefined, null, "Lisno000042"])("shows the saved project reference %s without allocating on entry", async (projectNumber) => {
    const lead = makeLead({ projectNumber });
    const api = mockLeadApi([lead]);
    renderApp([`/estimator-sales/leads/${lead.id}`]);
    expect(await screen.findByText(projectNumber ? `Project ID: ${projectNumber}` : "Project ID not assigned")).toBeVisible();
    expect(screen.getByRole("heading", { name: lead.projectName })).toBeVisible();
    expect(api.updates).toEqual([]);
  });

  it("loads quotation collaboration and client requirements for a v3 lead", async () => {
    const lead = makeLead({ estimationWorkflowVersion: 3 }); const api = mockLeadApi([lead]);
    renderApp([`/estimator-sales/leads/${lead.id}`]);
    expect(await screen.findByText("Pre-design quotation · Start the estimate and collect the client’s requirements.")).toBeVisible();
    await waitFor(() => expect(api.requests).toContainEqual({ method: "GET", url: `/api/v1/leads/${lead.id}/estimate` }));
    expect(api.requests).toContainEqual({ method: "GET", url: "/api/v1/projects/project-cedar/estimate-requirements" });
    expect(api.updates).toEqual([]);
  });
  it.each(stageCases.filter(([stage]) => stage !== "nurture"))("uses the latest layout and saved %s stage without writing on direct entry", async (value, _label, action) => {
    const lead = makeLead({ stage: value });
    const api = mockLeadApi([lead]);
    renderApp([`/estimator-sales/leads/${lead.id}`]);
    await screen.findByRole("heading", { level: 1, name: lead.projectName });
    expect(await screen.findByRole("region", { name: "Project notifications" })).toHaveTextContent(workflow.notices![0]!.message);
    expect(await screen.findByText("No design reviews are awaiting a response.")).toBeVisible();
    expectLatestLayout(lead, action);
    expect(screen.getByRole("region", { name: "Estimate" }).compareDocumentPosition(screen.getByRole("region", { name: "Project notifications" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(api.requests.every(({ method }) => method === "GET")).toBe(true);
    expect(api.requests.some(({ url }) => url.endsWith("/estimate"))).toBe(false);
  });

  it("keeps the same saved presentation on remount without creating an estimate", async () => {
    const lead = makeLead({ projectId: null });
    const api = mockLeadApi([lead]);
    const first = renderApp([`/estimator-sales/leads/${lead.id}`]);
    await screen.findByRole("heading", { level: 1, name: lead.projectName });
    expectLatestLayout(lead, "Start estimate");
    first.unmount();
    renderApp([`/estimator-sales/leads/${lead.id}`]);
    await screen.findByRole("heading", { level: 1, name: lead.projectName });
    expectLatestLayout(lead, "Start estimate");
    expect(api.requests.filter(({ url }) => url === `/api/v1/leads/${lead.id}`)).toHaveLength(2);
    expect(api.requests.every(({ method }) => method === "GET")).toBe(true);
    expect(api.requests.some(({ url }) => url.endsWith("/estimate"))).toBe(false);
  });

  it("supports standalone leads and absent optional metadata without project controls", async () => {
    const lead = makeLead({ projectId: null, stage: "contacted", clientEmail: "", clientMobile: "", propertyType: "", location: "" });
    mockLeadApi([lead]);
    renderApp([`/estimator-sales/leads/${lead.id}`]);
    await screen.findByRole("heading", { level: 1, name: lead.projectName });
    expectLatestLayout(lead, "Start estimate");
    expect(within(screen.getByRole("list", { name: "Client contact details" })).getAllByRole("listitem")).toHaveLength(1);
    expect(screen.queryByRole("navigation", { name: "Project sections" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Project status/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Critical/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Project notifications" })).not.toBeInTheDocument();
  });

  it("opens the follow-up form for a picked stage without writing, and cancel restores the saved stage", async () => {
    const user = userEvent.setup();
    const lead = makeLead({ stage: "contacted" });
    const api = mockLeadApi([lead]);
    renderApp([`/estimator-sales/leads/${lead.id}`]);
    await screen.findByRole("region", { name: "Project notifications" });
    const select = screen.getByRole("combobox", { name: "Lead stage" });
    await user.selectOptions(select, "site_visit");
    const dialog = await screen.findByRole("dialog", { name: "Log follow-up" });
    expect(within(dialog).getByText(/Contacted → Site visit/)).toBeVisible();
    // The control keeps the saved stage until the follow-up is saved.
    expect(select).toHaveValue("contacted");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Log follow-up" })).not.toBeInTheDocument());
    expect(screen.getByRole("combobox", { name: "Lead stage" })).toHaveValue("contacted");
    expect(screen.getByRole("combobox", { name: "Lead stage" })).toBeEnabled();
    expectLatestLayout(lead, "Start estimate");
    expect(screen.getByRole("region", { name: "Project notifications" })).toHaveTextContent(workflow.notices![0]!.message);
    expect(api.updates).toEqual([]);
    expect(api.followUps).toEqual([]);
    expect(lead.stage).toBe("contacted");
    expect(api.requests.every(({ method }) => method === "GET")).toBe(true);
  });

  it("saves a picked stage only with its follow-up and shows it at the top of the timeline", async () => {
    const user = userEvent.setup();
    const lead = makeLead({ projectId: null, stage: "contacted", stageEnteredAt: "2026-10-13T09:00:00.000Z" });
    const api = mockLeadApi([lead]);
    api.activities[lead.id] = [{ id: "activity-old", leadId: lead.id, actorId: "sales-1", type: "note", note: "Imported enquiry from the website.", occurredAt: "2026-10-13T10:00:00.000Z", createdAt: "2026-10-13T10:00:00.000Z" }];
    renderApp([`/estimator-sales/leads/${lead.id}`]);
    const timeline = await screen.findByRole("list", { name: "Follow-up timeline" });
    expect(within(timeline).getAllByRole("listitem")).toHaveLength(1);
    await user.selectOptions(screen.getByRole("combobox", { name: "Lead stage" }), "site_visit");
    const dialog = await screen.findByRole("dialog", { name: "Log follow-up" });
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Type" }), "call");
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Outcome" }), "asked_for_time");
    await user.type(within(dialog).getByRole("textbox", { name: "Client said" }), "Visit after the weekend");
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Next action" }), "site_visit");
    await user.click(within(dialog).getByRole("button", { name: "Next action date" }));
    await user.click(screen.getByRole("button", { name: "Today" }));
    await user.click(within(dialog).getByRole("button", { name: "Save follow-up" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Log follow-up" })).not.toBeInTheDocument());

    expect(api.updates).toEqual([]);
    expect(api.followUps).toHaveLength(1);
    expect(api.followUps[0]!.payload).toMatchObject({ type: "call", outcome: "asked_for_time", note: "Visit after the weekend", stage: "site_visit", expectedStage: "contacted", nextActionType: "site_visit" });
    expect(api.followUps[0]!.payload.nextActionDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Lead stage" })).toHaveValue("site_visit"));
    const entries = within(screen.getByRole("list", { name: "Follow-up timeline" })).getAllByRole("listitem");
    expect(entries).toHaveLength(2);
    expect(entries[0]).toHaveTextContent("Call");
    expect(entries[0]).toHaveTextContent("Asked for time");
    expect(entries[0]).toHaveTextContent("Sana Sales");
    expect(entries[0]).toHaveTextContent("17 Dec 2026, 4:30 pm");
    expect(entries[0]).toHaveTextContent("Client said: Visit after the weekend");
    expect(entries[0]).toHaveTextContent("Next action: Site visit");
    expect(entries[0]).toHaveTextContent("Stage: Contacted → Site visit");
    // A row recorded before the follow-up log shows only what it has.
    expect(entries[1]).toHaveTextContent("Note");
    expect(entries[1]).toHaveTextContent("Imported enquiry from the website.");
    expect(entries[1]).not.toHaveTextContent("Client said");
    expect(entries[1]).not.toHaveTextContent("Next action");
    expect(entries[1]).not.toHaveTextContent("Stage:");
  });

  it("logs a follow-up from the button without changing the stage", async () => {
    const user = userEvent.setup();
    const lead = makeLead({ projectId: null, stage: "negotiation" });
    const api = mockLeadApi([lead]);
    renderApp([`/estimator-sales/leads/${lead.id}`]);
    expect(await screen.findByText("No follow-ups recorded.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Log follow-up" }));
    const dialog = await screen.findByRole("dialog", { name: "Log follow-up" });
    expect(within(dialog).getByText("Stage unchanged")).toBeVisible();
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Type" }), "whatsapp");
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Outcome" }), "no_answer");
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Next action" }), "call");
    await user.click(within(dialog).getByRole("button", { name: "Next action date" }));
    await user.click(screen.getByRole("button", { name: "Today" }));
    await user.click(within(dialog).getByRole("button", { name: "Save follow-up" }));
    const timeline = await screen.findByRole("list", { name: "Follow-up timeline" });
    expect(within(timeline).getByRole("listitem")).toHaveTextContent("WhatsApp");
    expect(within(timeline).getByRole("listitem")).not.toHaveTextContent("Stage:");
    expect(api.followUps[0]!.payload).not.toHaveProperty("stage");
    expect(api.followUps[0]!.payload.expectedStage).toBe("negotiation");
    expect(screen.getByRole("combobox", { name: "Lead stage" })).toHaveValue("negotiation");
    expect(api.updates).toEqual([]);
  });

  it("merges system stage changes into the timeline, newest first, without repeating follow-up transitions", async () => {
    const lead = makeLead({ projectId: null, stage: "estimate_sent", stageEnteredAt: "2026-12-16T05:00:00.000Z", stageHistory: [
      { id: "transition-1", fromStage: null, toStage: "new_lead", occurredAt: "2026-12-10T04:00:00.000Z", source: "initiation", actorId: "sales-1", actorName: "Sana Sales", activityId: null },
      { id: "transition-2", fromStage: "new_lead", toStage: "contacted", occurredAt: "2026-12-12T06:30:00.000Z", source: "follow_up", actorId: "sales-1", actorName: "Sana Sales", activityId: "activity-call" },
      { id: "transition-3", fromStage: "contacted", toStage: "estimate_in_progress", occurredAt: "2026-12-14T05:00:00.000Z", source: "estimate_started", actorId: "sales-1", actorName: "Sana Sales", activityId: null },
      { id: "transition-4", fromStage: "estimate_in_progress", toStage: "estimate_sent", occurredAt: "2026-12-16T05:00:00.000Z", source: "estimate_published", actorId: "admin-1", actorName: null, activityId: null }
    ] });
    const api = mockLeadApi([lead]);
    api.activities[lead.id] = [{
      id: "activity-call", leadId: lead.id, actorId: "sales-1", actorName: "Sana Sales", type: "call", outcome: "reached", note: "Happy to proceed",
      occurredAt: "2026-12-12T06:30:00.000Z", createdAt: "2026-12-12T06:30:00.000Z", nextActionType: "send_estimate", nextActionAt: "2026-12-14T18:30:00.000Z",
      stageBefore: "new_lead", stageAfter: "contacted", lostReason: null, competitorName: null
    }];
    renderApp([`/estimator-sales/leads/${lead.id}`]);
    const entries = within(await screen.findByRole("list", { name: "Follow-up timeline" })).getAllByRole("listitem");
    expect(entries.map((entry) => entry.querySelector("strong")?.textContent)).toEqual(["Stage change", "Stage change", "Call", "Stage change"]);
    expect(entries[0]).toHaveTextContent("Estimate sent to client");
    expect(entries[0]).toHaveTextContent("Stage: Estimate in progress → Estimate sent");
    expect(entries[0]).toHaveTextContent("16 Dec 2026, 10:30 am");
    expect(entries[1]).toHaveTextContent("Estimate started");
    expect(entries[1]).toHaveTextContent("Sana Sales");
    expect(entries[2]).toHaveTextContent("Next action: Send estimate · 15 Dec 2026");
    expect(entries[2]).toHaveTextContent("Stage: New lead → Contacted");
    expect(entries[3]).toHaveTextContent("Lead created");
    expect(entries[3]).toHaveTextContent("Stage: New lead");
  });

  it("shows time in stage from the recorded entry date and says when none was recorded", async () => {
    const recorded = makeLead({ id: "lead-recorded", projectId: null, stageEnteredAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000 - 60_000).toISOString() });
    const fresh = makeLead({ id: "lead-fresh", projectId: null, stageEnteredAt: new Date().toISOString() });
    const legacy = makeLead({ id: "lead-legacy", projectId: null, stageEnteredAt: null });
    mockLeadApi([recorded, fresh, legacy]);
    const first = renderApp([`/estimator-sales/leads/${recorded.id}`]);
    const heading = await screen.findByRole("heading", { level: 1, name: recorded.projectName });
    expect(within(heading.closest("header")!).getByText("In this stage 3 days")).toBeVisible();
    first.unmount();
    const second = renderApp([`/estimator-sales/leads/${fresh.id}`]);
    expect(await screen.findByText("In this stage 0 days")).toBeVisible();
    second.unmount();
    renderApp([`/estimator-sales/leads/${legacy.id}`]);
    expect(await screen.findByText(/Estimated from creation/)).toBeVisible();
    expect(screen.queryByText(/In this stage/)).not.toBeInTheDocument();
  });

  it("shows why a Lost lead was lost in place of the estimate button and restores the button when it is reopened", async () => {
    const user = userEvent.setup();
    const lead = makeLead({ projectId: null, stage: "lost", lostReason: "chose_competitor", competitorName: "Acme Interiors" });
    const api = mockLeadApi([lead]);
    renderApp([`/estimator-sales/leads/${lead.id}`]);
    const estimate = await screen.findByRole("region", { name: "Estimate" });
    expect(within(estimate).queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /estimate/i })).not.toBeInTheDocument();
    const summary = within(estimate).getByLabelText("Lost lead");
    expect(summary).toHaveTextContent("Lost reasonChose a competitor");
    expect(summary).toHaveTextContent("CompetitorAcme Interiors");
    // A Lost lead shows no next action; the last one stays in the follow-up history only.
    expect(within(estimate).queryByText(/Next action:/)).not.toBeInTheDocument();

    await user.selectOptions(screen.getByRole("combobox", { name: "Lead stage" }), "negotiation");
    const dialog = await screen.findByRole("dialog", { name: "Log follow-up" });
    expect(within(dialog).getByText(/Lost → Negotiation/)).toBeVisible();
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Type" }), "call");
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Outcome" }), "reached");
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Next action" }), "meeting");
    await user.click(within(dialog).getByRole("button", { name: "Next action date" }));
    await user.click(screen.getByRole("button", { name: "Today" }));
    await user.click(within(dialog).getByRole("button", { name: "Save follow-up" }));
    expect(await within(screen.getByRole("region", { name: "Estimate" })).findByRole("button", { name: "Continue estimate" })).toBeEnabled();
    expect(screen.queryByLabelText("Lost lead")).not.toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Estimate" })).getByText(/Next action:/)).toBeVisible();
    expect(api.updates).toEqual([]);
  });

  it("does not invent a lost reason for a lead closed before reasons were recorded", async () => {
    const lead = makeLead({ projectId: null, stage: "lost" });
    mockLeadApi([lead]);
    renderApp([`/estimator-sales/leads/${lead.id}`]);
    const summary = await screen.findByLabelText("Lost lead");
    expect(summary).toHaveTextContent("Lost reasonNot recorded");
    expect(summary).not.toHaveTextContent("Competitor");
  });

  it("keeps the picked stage unsaved when the follow-up is rejected as stale, then shows the refreshed stage", async () => {
    const user = userEvent.setup();
    const lead = makeLead({ projectId: null, stage: "contacted" });
    const api = mockLeadApi([lead]);
    api.post = (current) => {
      current.stage = "site_visit";
      return Response.json({ error: { code: "LEAD_STAGE_CONFLICT", message: "The lead stage changed." } }, { status: 409 });
    };
    renderApp([`/estimator-sales/leads/${lead.id}`]);
    await user.selectOptions(await screen.findByRole("combobox", { name: "Lead stage" }), "design_meeting");
    const dialog = await screen.findByRole("dialog", { name: "Log follow-up" });
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Type" }), "call");
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Outcome" }), "reached");
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Next action" }), "meeting");
    await user.click(within(dialog).getByRole("button", { name: "Next action date" }));
    await user.click(screen.getByRole("button", { name: "Today" }));
    await user.click(within(dialog).getByRole("button", { name: "Save follow-up" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("This lead's stage was changed elsewhere.");
    expect(await within(dialog).findByText(/Site visit → Design meeting/)).toBeVisible();
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Lead stage" })).toHaveValue("site_visit"));
    expect(api.updates).toEqual([]);
  });

  it("reports a failed follow-up load with a retry and keeps logging available", async () => {
    const user = userEvent.setup();
    const lead = makeLead({ projectId: null });
    const api = mockLeadApi([lead]);
    api.listActivities = () => Response.json({ error: { code: "FAILED", message: "Try again" } }, { status: 500 });
    renderApp([`/estimator-sales/leads/${lead.id}`]);
    const section = await screen.findByRole("region", { name: "Follow-ups" });
    expect(await within(section).findByText("Follow-ups are unavailable.")).toBeVisible();
    expect(within(section).getByRole("button", { name: "Log follow-up" })).toBeEnabled();
    api.listActivities = undefined;
    await user.click(within(section).getByRole("button", { name: "Retry follow-ups" }));
    expect(await within(section).findByText("No follow-ups recorded.")).toBeVisible();
  });

  it("hides follow-up logging and locks the stage control without the follow-up grants", async () => {
    const lead = makeLead({ projectId: null });
    const api = mockLeadApi([lead], { followUpPermissions: [] });
    renderApp([`/estimator-sales/leads/${lead.id}`]);
    await screen.findByRole("heading", { level: 1, name: lead.projectName });
    expect(screen.getByRole("combobox", { name: "Lead stage" })).toBeDisabled();
    expect(screen.queryByRole("region", { name: "Follow-ups" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Log follow-up" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start estimate" })).toBeEnabled();
    expect(api.requests.some(({ url }) => url.includes("/activities"))).toBe(false);
  });

  it("shows a read-only viewer the stage and time in stage without follow-ups or a stage control", async () => {
    const lead = makeLead({ projectId: null, stage: "won", stageEnteredAt: null });
    const api = mockLeadApi([lead]);
    renderWithQuery(<MemoryRouter initialEntries={[`/designer/leads/${lead.id}`]}>
      <AuthProvider><Routes><Route path="/designer/leads/:leadId" element={<LeadDetail returnTo="/designer/design-plans" />} /></Routes></AuthProvider>
    </MemoryRouter>);
    await screen.findByRole("heading", { level: 1, name: lead.projectName });
    expect(screen.getByText(/Estimated from creation/)).toBeVisible();
    expect(screen.queryByRole("combobox", { name: "Lead stage" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Follow-ups" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Log follow-up" })).not.toBeInTheDocument();
    expect(api.requests.some(({ url }) => url.includes("/activities"))).toBe(false);
    expect(api.requests.every(({ method }) => method === "GET")).toBe(true);
  });

  it("keeps Start pending and retryable, refreshes lead queries, and opens only the current lead after success", async () => {
    const user = userEvent.setup();
    const lead = makeLead({ id: "lead-river", projectId: null, projectName: "River House" });
    const api = mockLeadApi([lead]);
    let completeUpdate!: (response: Response) => void;
    api.patch = () => new Promise<Response>((resolve) => { completeUpdate = resolve; });
    const { router, queryClient } = renderApp([`/estimator-sales/leads/${lead.id}`]);
    await screen.findByRole("button", { name: "Start estimate" });
    const listKey = leadKeys.page("", "all");
    queryClient.setQueryData(listKey, { items: [lead] });
    await user.click(screen.getByRole("button", { name: "Start estimate" }));
    const opening = await screen.findByRole("button", { name: "Opening…" });
    expect(opening).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "Lead stage" })).toBeDisabled();
    await user.click(opening);
    expect(api.updates).toEqual([{ url: "/api/v1/leads/lead-river", payload: { stage: "estimate_in_progress" } }]);
    expect(router.state.location.pathname).toBe("/estimator-sales/leads/lead-river");

    await act(async () => completeUpdate(Response.json({ error: { code: "UNAVAILABLE", message: "Try again" } }, { status: 503 })));
    expect(await screen.findByRole("alert")).toHaveTextContent("The lead could not be updated. Try again.");
    expect(screen.getByRole("combobox", { name: "Lead stage" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Start estimate" })).toBeEnabled();
    expectLatestLayout(lead, "Start estimate");
    expect(router.state.location.pathname).toBe("/estimator-sales/leads/lead-river");

    await user.click(screen.getByRole("button", { name: "Start estimate" }));
    expect(await screen.findByRole("button", { name: "Opening…" })).toBeDisabled();
    expect(api.updates).toHaveLength(2);
    expect(api.updates[1]).toEqual(api.updates[0]);
    let completeRefresh!: (response: Response) => void;
    api.read = () => new Promise<Response>((resolve) => { completeRefresh = resolve; });
    lead.stage = "estimate_in_progress";
    await act(async () => completeUpdate(Response.json({ data: lead })));
    await waitFor(() => expect(completeRefresh).toBeTypeOf("function"));
    expect(screen.getByRole("button", { name: "Opening…" })).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "Lead stage" })).toBeDisabled();
    expect(router.state.location.pathname).toBe("/estimator-sales/leads/lead-river");
    expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true);
    api.read = undefined;
    await act(async () => completeRefresh(Response.json({ data: lead })));
    await waitFor(() => expect(router.state.location.pathname).toBe("/estimator-sales/leads/lead-river/estimate"));
    expect(await screen.findByRole("heading", { name: "Configure estimate", level: 1 })).toBeVisible();
    expect(screen.queryByText("The lead could not be updated. Try again.")).not.toBeInTheDocument();
  });

  it.each(stageCases.filter(([stage]) => ["estimate_in_progress", "estimate_sent", "negotiation", "won"].includes(stage)))(
    "continues the current %s lead without resetting its saved stage", async (value) => {
      const user = userEvent.setup();
      const lead = makeLead({ id: `lead-${value}`, projectId: null, stage: value });
      const otherLead = makeLead({ id: "lead-other", projectId: null });
      const api = mockLeadApi([otherLead, lead]);
      const { router } = renderApp([`/estimator-sales/leads/${lead.id}`]);
      await user.click(await screen.findByRole("button", { name: "Continue estimate" }));
      await waitFor(() => expect(router.state.location.pathname).toBe(`/estimator-sales/leads/${lead.id}/estimate`));
      expect(await screen.findByRole("heading", { name: "Configure estimate", level: 1 })).toBeVisible();
      expect(api.updates).toEqual([]);
      expect(lead.stage).toBe(value);
      expect(api.requests.some(({ url }) => url === `/api/v1/leads/${lead.id}/estimate`)).toBe(true);
      expect(api.requests.some(({ url }) => url.includes("lead-other"))).toBe(false);
    }
  );

  it("keeps the saved stage when a follow-up save fails and lets the same form be retried", async () => {
    const user = userEvent.setup();
    const lead = makeLead({ projectId: null });
    const api = mockLeadApi([lead]);
    let completeSave!: (response: Response) => void;
    api.post = () => new Promise<Response>((resolve) => { completeSave = resolve; });
    const { router } = renderApp([`/estimator-sales/leads/${lead.id}`]);
    const select = await screen.findByRole("combobox", { name: "Lead stage" });
    await user.selectOptions(select, "estimate_sent");
    const dialog = await screen.findByRole("dialog", { name: "Log follow-up" });
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Type" }), "meeting");
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Outcome" }), "reached");
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Next action" }), "call");
    await user.click(within(dialog).getByRole("button", { name: "Next action date" }));
    await user.click(screen.getByRole("button", { name: "Today" }));
    await user.click(within(dialog).getByRole("button", { name: "Save follow-up" }));
    await waitFor(() => expect(within(dialog).getByRole("combobox", { name: "Type" })).toBeDisabled());
    await act(async () => completeSave(Response.json({ error: { code: "FAILED", message: "Try again" } }, { status: 500 })));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("The follow-up could not be saved. Try again.");
    expect(select).toHaveValue("new_lead");
    expect(lead.stage).toBe("new_lead");
    api.post = undefined;
    await user.click(within(dialog).getByRole("button", { name: "Save follow-up" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Log follow-up" })).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Lead stage" })).toHaveValue("estimate_sent"));
    expectLatestLayout(lead, "Continue estimate");
    expect(api.followUps.map(({ payload }) => payload.stage)).toEqual(["estimate_sent", "estimate_sent"]);
    expect(api.updates).toEqual([]);
    expect(router.state.location.pathname).toBe(`/estimator-sales/leads/${lead.id}`);
  });

  it("shows Site and scope after Follow-ups and lets the owning Sales user edit it without a reload", async () => {
    const user = userEvent.setup();
    const lead = makeLead({
      projectId: null, stage: "contacted", siteAddress: "Flat 402, Lake View Residency", areaSqft: 1450, possessionDate: "2027-03-31",
      roomsInScope: ["kitchen", "foyer"], leadTemperature: "hot", budgetBand: "15_20l",
      floorPlan: { fileName: "cedar-plan.pdf", mimeType: "application/pdf", sizeBytes: 204800, uploadedAt: "2026-12-16T06:00:00.000Z" }
    });
    const api = mockLeadApi([lead], { followUpPermissions: [
      "estimation.lead_activity.read", "estimation.lead_activity.create", "estimation.lead.update"
    ] });
    renderApp([`/estimator-sales/leads/${lead.id}`]);
    const section = await screen.findByRole("region", { name: "Site and scope" });
    const followUps = screen.getByRole("region", { name: "Follow-ups" });
    expect(followUps.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(section).getByRole("heading", { level: 2, name: "Site and scope" })).toBeVisible();
    expect(within(section).getByText("Carpet area", { selector: "dt" }).nextElementSibling).toHaveTextContent("1,450 sq ft");
    expect(within(section).getByText("Budget", { selector: "dt" }).nextElementSibling).toHaveTextContent("₹15–20 L");
    expect(within(section).getByText("Builder / project", { selector: "dt" }).nextElementSibling).toHaveTextContent("Not captured");
    // Sales holds both floor plan grants by default.
    for (const name of ["View floor plan", "Replace floor plan", "Remove floor plan"]) expect(within(section).getByRole("button", { name })).toBeEnabled();

    await user.click(within(section).getByRole("button", { name: "Edit site and scope" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit site and scope" });
    await user.type(within(dialog).getByRole("textbox", { name: "Builder / project" }), "Lake View Residency");
    await user.selectOptions(within(dialog).getByRole("combobox", { name: /^Lead temperature/ }), "cold");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Edit site and scope" })).not.toBeInTheDocument());
    expect(api.updates).toEqual([{ url: `/api/v1/leads/${lead.id}`, payload: { builder: "Lake View Residency", leadTemperature: "cold" } }]);
    const refreshed = screen.getByRole("region", { name: "Site and scope" });
    await waitFor(() => expect(within(refreshed).getByText("Builder / project", { selector: "dt" }).nextElementSibling).toHaveTextContent("Lake View Residency"));
    expect(within(refreshed).getByText("Lead temperature", { selector: "dt" }).nextElementSibling).toHaveTextContent("Cold");
    // The stage and next action are untouched by a site and scope edit.
    expect(screen.getByRole("combobox", { name: "Lead stage" })).toHaveValue("contacted");
    expect(api.followUps).toEqual([]);
  });

  it("keeps Site and scope read-only without the lead update grant and for another user's lead", async () => {
    const withoutGrant = makeLead({ projectId: null, siteAddress: "Flat 402" });
    mockLeadApi([withoutGrant]);
    const first = renderApp([`/estimator-sales/leads/${withoutGrant.id}`]);
    const section = await screen.findByRole("region", { name: "Site and scope" });
    expect(within(section).getByText("Flat 402")).toBeVisible();
    expect(within(section).queryByRole("button", { name: "Edit site and scope" })).not.toBeInTheDocument();
    first.unmount();
    vi.restoreAllMocks();

    const notOwned = makeLead({ projectId: null, ownerId: "sales-2", floorPlan: { fileName: "plan.png", mimeType: "image/png", sizeBytes: 1024, uploadedAt: "2026-12-16T06:00:00.000Z" } });
    mockLeadApi([notOwned], { followUpPermissions: ["estimation.lead.update"] });
    renderApp([`/estimator-sales/leads/${notOwned.id}`]);
    const other = await screen.findByRole("region", { name: "Site and scope" });
    expect(within(other).queryByRole("button", { name: "Edit site and scope" })).not.toBeInTheDocument();
    expect(within(other).queryByRole("button", { name: /Replace|Remove|Upload/ })).not.toBeInTheDocument();
  });

  it("shows a designer the Site and scope values read-only, with no edit or floor plan actions", async () => {
    const lead = makeLead({
      projectId: null, siteAddress: "Flat 402, Lake View Residency", leadTemperature: "warm",
      floorPlan: { fileName: "cedar-plan.pdf", mimeType: "application/pdf", sizeBytes: 204800, uploadedAt: "2026-12-16T06:00:00.000Z" }
    });
    const api = mockLeadApi([lead], { role: "designer", followUpPermissions: [] });
    renderWithQuery(<MemoryRouter initialEntries={[`/designer/leads/${lead.id}`]}>
      <AuthProvider><Routes><Route path="/designer/leads/:leadId" element={<LeadDetail returnTo="/designer/design-plans" />} /></Routes></AuthProvider>
    </MemoryRouter>);
    const section = await screen.findByRole("region", { name: "Site and scope" });
    expect(within(section).getByText("Flat 402, Lake View Residency")).toBeVisible();
    expect(within(section).getByText("Floor plan", { selector: "dt" }).nextElementSibling).toHaveTextContent("cedar-plan.pdf 200 KB");
    expect(within(section).queryByRole("button")).not.toBeInTheDocument();
    expect(within(section).queryByLabelText("Floor plan file")).not.toBeInTheDocument();
    expect(api.requests.some(({ url }) => url.includes("/floor-plan"))).toBe(false);
    expect(api.updates).toEqual([]);
  });

  it("retries a failed lead load before reading its follow-ups", async () => {
    const user = userEvent.setup();
    const lead = makeLead({ projectId: null });
    const api = mockLeadApi([lead]);
    let completeLoad!: (response: Response) => void;
    api.read = () => new Promise<Response>((resolve) => { completeLoad = resolve; });
    renderApp([`/estimator-sales/leads/${lead.id}`]);
    expect(await screen.findByText("Loading lead details…")).toBeVisible();
    await act(async () => completeLoad(Response.json({ error: { code: "FAILED", message: "Try again" } }, { status: 500 })));
    expect(await screen.findByText("We couldn't load this lead.")).toBeVisible();
    api.read = undefined;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByRole("heading", { level: 1, name: lead.projectName });
    expectLatestLayout(lead, "Start estimate");
    expect(api.requests.filter(({ url }) => url.includes("/activities"))).toHaveLength(1);
    expect(api.updates).toEqual([]);
  });

  it("does not let a delayed Start redirect or block a different lead after the route identity changes", async () => {
    const user = userEvent.setup();
    const first = makeLead({ id: "lead-first", projectId: null });
    const second = makeLead({ id: "lead-second", projectId: null, projectName: "Willow House", clientName: "Willow Client", stage: "estimate_sent" });
    const api = mockLeadApi([first, second]);
    let completeUpdate!: (response: Response) => void;
    api.patch = () => new Promise<Response>((resolve) => { completeUpdate = resolve; });
    function CurrentPath() { return <p data-testid="current-path">{useLocation().pathname}</p>; }
    renderWithQuery(<MemoryRouter initialEntries={[`/estimator-sales/leads/${first.id}`]}>
      <AuthProvider>
        <Link to={`/estimator-sales/leads/${second.id}`}>Switch lead</Link>
        <Routes>
          <Route path="/estimator-sales/leads/:leadId" element={<LeadDetail />} />
          <Route path="/estimator-sales/leads/:leadId/estimate" element={<h1>Estimate builder</h1>} />
        </Routes>
        <CurrentPath />
      </AuthProvider>
    </MemoryRouter>);
    await user.click(await screen.findByRole("button", { name: "Start estimate" }));
    expect(await screen.findByRole("button", { name: "Opening…" })).toBeDisabled();
    await user.click(screen.getByRole("link", { name: "Switch lead" }));
    await screen.findByRole("heading", { level: 1, name: second.projectName });
    expectLatestLayout(second, "Continue estimate");
    expect(screen.getByRole("button", { name: "Continue estimate" })).toBeEnabled();
    expect(screen.getByRole("combobox", { name: "Lead stage" })).toBeEnabled();
    first.stage = "estimate_in_progress";
    await act(async () => completeUpdate(Response.json({ data: first })));
    await waitFor(() => expect(api.requests.filter(({ url }) => url === "/api/v1/leads/lead-second")).toHaveLength(2));
    expect(screen.getByTestId("current-path")).toHaveTextContent(/^\/estimator-sales\/leads\/lead-second$/);
    expectLatestLayout(second, "Continue estimate");
    await user.click(screen.getByRole("button", { name: "Continue estimate" }));
    expect(await screen.findByRole("heading", { name: "Estimate builder" })).toBeVisible();
    expect(screen.getByTestId("current-path")).toHaveTextContent("/estimator-sales/leads/lead-second/estimate");
    expect(api.updates).toEqual([{ url: "/api/v1/leads/lead-first", payload: { stage: "estimate_in_progress" } }]);
  });

  const DAY_MS = 24 * 60 * 60 * 1000;
  const daysAgo = (days: number, extraMs = 60_000) => new Date(Date.now() - days * DAY_MS - extraMs).toISOString();
  function makeHealth(overrides: Partial<NonNullable<Lead["health"]>> = {}): NonNullable<Lead["health"]> {
    return {
      score: 46, band: "amber", factors: { sla: 24, frequency: 12.5, interactionType: 8, progress: 1.5 },
      bandSince: "2026-12-15T03:30:00.000Z", progressBasis: "benchmark", calculatedAt: "2026-12-17T03:30:00.000Z", ...overrides
    };
  }
  function makeBenchmark(overrides: Partial<NonNullable<Lead["benchmark"]>> = {}): NonNullable<Lead["benchmark"]> {
    return {
      stage: "site_visit", daysInStage: 9, wonMedianDays: 4, wonSample: 7, lostMedianDays: 12, lostSample: 6, minimumSample: 5,
      suggestion: { rule: "site_visit_stalled", text: "Book the design meeting and share 2 matching case studies." }, ...overrides
    };
  }
  const fact = (container: HTMLElement, label: string) => within(container).getByText(label, { selector: "dt" }).nextElementSibling as HTMLElement;
  const renderDesignerView = (lead: Lead) => renderWithQuery(<MemoryRouter initialEntries={[`/designer/leads/${lead.id}`]}>
    <AuthProvider><Routes><Route path="/designer/leads/:leadId" element={<LeadDetail returnTo="/designer/design-plans" />} /></Routes></AuthProvider>
  </MemoryRouter>);

  it("shows the score, band, four factors and calculation time after the header and before the estimate", async () => {
    const lead = makeLead({ projectId: null, stage: "site_visit", health: makeHealth() });
    mockLeadApi([lead]);
    renderApp([`/estimator-sales/leads/${lead.id}`]);
    const panel = await screen.findByRole("region", { name: "Lead health" });
    // The band is named in words, so it does not depend on color.
    expect(within(panel).getByText("Amber 46")).toBeVisible();
    expect(within(panel).getByText("Amber 46")).toHaveClass("lead-health--amber");
    expect(fact(panel, "SLA adherence")).toHaveTextContent(/^24 \/ 30$/);
    expect(fact(panel, "Interaction frequency")).toHaveTextContent(/^12\.5 \/ 25$/);
    expect(fact(panel, "Interaction type")).toHaveTextContent(/^8 \/ 20$/);
    expect(fact(panel, "Progress")).toHaveTextContent(/^1\.5 \/ 25$/);
    expect(within(panel).getAllByRole("term").map((term) => term.textContent)).toEqual(["SLA adherence", "Interaction frequency", "Interaction type", "Progress"]);
    expect(panel).toHaveTextContent("Calculated 17 Dec 2026, 9:00 am");
    expect(within(panel).getByText("17 Dec 2026, 9:00 am")).toHaveAttribute("datetime", "2026-12-17T03:30:00.000Z");
    expect(panel).not.toHaveTextContent("default stage targets");
    const heading = screen.getByRole("heading", { level: 1, name: lead.projectName });
    expect(heading.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(panel.compareDocumentPosition(screen.getByRole("region", { name: "Estimate" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Amber raises no prompt.
    expect(screen.queryByText(/Move it to Nurture or Lost/)).not.toBeInTheDocument();
  });

  it("says when Progress used default stage targets", async () => {
    const lead = makeLead({ projectId: null, stage: "contacted", health: makeHealth({ score: 71, band: "green", progressBasis: "default" }) });
    mockLeadApi([lead]);
    renderApp([`/estimator-sales/leads/${lead.id}`]);
    const panel = await screen.findByRole("region", { name: "Lead health" });
    expect(within(panel).getByText("Green 71")).toBeVisible();
    expect(within(panel).getByText("Progress uses default stage targets until 5 won deals are recorded.")).toBeVisible();
  });

  it.each([
    ["an active lead with nothing recorded", { stage: "contacted", health: null }, "The score will appear after the next health calculation."],
    ["a lead saved before scores existed", { stage: "negotiation" }, "The score will appear after the next health calculation."],
    ["a Nurture lead", { stage: "nurture", health: null }, "Leads in Nurture are not scored. Scoring restarts when the lead moves back to an active stage."],
    ["a Won lead", { stage: "won", health: null }, "Won and Lost leads are not scored."],
    ["a Lost lead", { stage: "lost", lostReason: "price_too_high", health: null }, "Won and Lost leads are not scored."]
  ] as const)("shows “No score yet” and why for %s", async (_name, overrides, reason) => {
    const lead = makeLead({ projectId: null, ...(overrides as Partial<Lead>) });
    mockLeadApi([lead]);
    renderApp([`/estimator-sales/leads/${lead.id}`]);
    const panel = await screen.findByRole("region", { name: "Lead health" });
    expect(within(panel).getByText("No score yet")).toBeVisible();
    expect(within(panel).getByText(reason)).toBeVisible();
    expect(panel).not.toHaveTextContent(/Calculated|\/ 30|Green|Amber|Red \d/);
    expect(screen.queryByText(/Move it to Nurture or Lost/)).not.toBeInTheDocument();
  });

  it("prompts a decision above the stage control once a lead has been Red for 14 days, without moving it", async () => {
    const lead = makeLead({ projectId: null, stage: "negotiation", health: makeHealth({ score: 22, band: "red", bandSince: daysAgo(14) }) });
    const api = mockLeadApi([lead]);
    renderApp([`/estimator-sales/leads/${lead.id}`]);
    const prompt = await screen.findByText("This lead has been Red for 14 days. Move it to Nurture or Lost.");
    expect(prompt).toBeVisible();
    expect(prompt).toHaveAttribute("role", "status");
    const control = screen.getByRole("combobox", { name: "Lead stage" });
    expect(prompt.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(control).toHaveValue("negotiation");
    expect(within(screen.getByRole("region", { name: "Lead health" })).getByText("Red 22")).toBeVisible();
    expect(api.requests.every(({ method }) => method === "GET")).toBe(true);
  });

  it("counts the days the lead has been Red in the prompt", async () => {
    const lead = makeLead({ projectId: null, stage: "contacted", health: makeHealth({ score: 5, band: "red", bandSince: daysAgo(21) }) });
    mockLeadApi([lead]);
    renderApp([`/estimator-sales/leads/${lead.id}`]);
    expect(await screen.findByText("This lead has been Red for 21 days. Move it to Nurture or Lost.")).toBeVisible();
  });

  it.each([
    ["Red for 13 days", { score: 22, band: "red", bandSince: daysAgo(13, 23 * 60 * 60 * 1000) }, "Red 22"],
    ["Amber for 30 days", { score: 46, band: "amber", bandSince: daysAgo(30) }, "Amber 46"]
  ] as const)("shows no decision prompt for a lead that is %s", async (_name, overrides, label) => {
    const lead = makeLead({ projectId: null, stage: "negotiation", health: makeHealth(overrides) });
    mockLeadApi([lead]);
    renderApp([`/estimator-sales/leads/${lead.id}`]);
    expect(await within(await screen.findByRole("region", { name: "Lead health" })).findByText(label)).toBeVisible();
    expect(screen.queryByText(/Move it to Nurture or Lost/)).not.toBeInTheDocument();
  });

  it("compares the lead with won and lost deals for its stage and suggests the next step", async () => {
    const lead = makeLead({ projectId: null, stage: "site_visit", health: makeHealth(), benchmark: makeBenchmark() });
    mockLeadApi([lead]);
    renderApp([`/estimator-sales/leads/${lead.id}`]);
    const card = await screen.findByRole("region", { name: "Compared with closed deals" });
    expect(within(card).getByText("Days in Site visit")).toBeVisible();
    expect(fact(card, "This lead")).toHaveTextContent(/^9 days$/);
    expect(fact(card, "Won deals (median)")).toHaveTextContent(/^4 days$/);
    expect(fact(card, "Lost deals (median)")).toHaveTextContent(/^12 days$/);
    // The bars are decorative and scale to the largest figure; the numbers are in the text.
    const bars = [...card.querySelectorAll<HTMLElement>(".lead-benchmark__bar")];
    expect(bars.map((bar) => bar.style.inlineSize)).toEqual(["75%", "33%", "100%"]);
    for (const bar of bars) expect(bar.closest("[aria-hidden='true']")).not.toBeNull();
    expect(within(card).getByRole("heading", { name: "Suggested next step" })).toBeVisible();
    expect(within(card).getByText("Book the design meeting and share 2 matching case studies.")).toBeVisible();
    const panel = screen.getByRole("region", { name: "Lead health" });
    expect(panel.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(card.compareDocumentPosition(screen.getByRole("region", { name: "Estimate" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("says how many closed deals are still needed instead of drawing a bar, and shows no suggestion when no rule matched", async () => {
    const lead = makeLead({ projectId: null, stage: "negotiation", health: makeHealth(), benchmark: makeBenchmark({
      stage: "negotiation", daysInStage: 1, wonMedianDays: null, wonSample: 3, lostMedianDays: null, lostSample: 0, suggestion: null
    }) });
    mockLeadApi([lead]);
    renderApp([`/estimator-sales/leads/${lead.id}`]);
    const card = await screen.findByRole("region", { name: "Compared with closed deals" });
    expect(within(card).getByText("Days in Negotiation")).toBeVisible();
    expect(fact(card, "This lead")).toHaveTextContent(/^1 day$/);
    expect(fact(card, "Won deals (median)")).toHaveTextContent(/^Not enough closed deals yet \(3 of 5\)$/);
    expect(fact(card, "Lost deals (median)")).toHaveTextContent(/^Not enough closed deals yet \(0 of 5\)$/);
    expect(card.querySelectorAll(".lead-benchmark__bar")).toHaveLength(1);
    expect(card.querySelector<HTMLElement>(".lead-benchmark__bar")!.style.inlineSize).toBe("100%");
    expect(within(card).queryByText("Suggested next step")).not.toBeInTheDocument();
  });

  it("shows a half-day median as given and says when the lead's own stage date is missing", async () => {
    const lead = makeLead({ projectId: null, stage: "contacted", health: makeHealth(), benchmark: makeBenchmark({
      stage: "contacted", daysInStage: null, wonMedianDays: 4.5, lostMedianDays: 9, suggestion: null
    }) });
    mockLeadApi([lead]);
    renderApp([`/estimator-sales/leads/${lead.id}`]);
    const card = await screen.findByRole("region", { name: "Compared with closed deals" });
    expect(fact(card, "This lead")).toHaveTextContent(/^Stage date not recorded$/);
    expect(fact(card, "Won deals (median)")).toHaveTextContent(/^4\.5 days$/);
    expect(fact(card, "Lost deals (median)")).toHaveTextContent(/^9 days$/);
  });

  it.each([["null", null], ["absent", undefined]])("leaves the comparison card out when the benchmark is %s", async (_name, benchmark) => {
    const lead = makeLead({ projectId: null, stage: "won", health: null, benchmark });
    mockLeadApi([lead]);
    renderApp([`/estimator-sales/leads/${lead.id}`]);
    await screen.findByRole("region", { name: "Lead health" });
    expect(screen.queryByRole("region", { name: "Compared with closed deals" })).not.toBeInTheDocument();
    expect(screen.queryByText("Suggested next step")).not.toBeInTheDocument();
  });

  it("hides lead health, the comparison and the decision prompt in a designer's read-only view", async () => {
    const lead = makeLead({ projectId: null, stage: "negotiation", health: makeHealth({ score: 22, band: "red", bandSince: daysAgo(20) }), benchmark: makeBenchmark({ stage: "negotiation" }) });
    mockLeadApi([lead], { role: "designer", followUpPermissions: [] });
    renderDesignerView(lead);
    await screen.findByRole("heading", { level: 1, name: lead.projectName });
    await screen.findByRole("region", { name: "Site and scope" });
    expect(screen.queryByRole("region", { name: "Lead health" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Compared with closed deals" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Move it to Nurture or Lost|Red 22|No score yet|Suggested next step/)).not.toBeInTheDocument();
  });

  it("offers Nurture after Negotiation in the stage control and moves a lead there only with its follow-up", async () => {
    const user = userEvent.setup();
    const lead = makeLead({ projectId: null, stage: "negotiation", health: makeHealth() });
    const api = mockLeadApi([lead]);
    renderApp([`/estimator-sales/leads/${lead.id}`]);
    const select = await screen.findByRole("combobox", { name: "Lead stage" });
    expect(within(select).getAllByRole("option").map((option) => option.textContent)).toEqual(stageCases.map(([, label]) => label));
    expect(within(select).getAllByRole("option").map((option) => (option as HTMLOptionElement).value)).toEqual(stageCases.map(([value]) => value));
    await user.selectOptions(select, "nurture");
    const dialog = await screen.findByRole("dialog", { name: "Log follow-up" });
    expect(within(dialog).getByText(/Negotiation → Nurture/)).toBeVisible();
    expect(within(dialog).getByRole("textbox", { name: "Client said" })).toBeRequired();
    expect(select).toHaveValue("negotiation");
    expect(api.updates).toEqual([]);
    expect(api.followUps).toEqual([]);
  });

  it("labels a Nurture lead in the header, the stage control and the timeline", async () => {
    const lead = makeLead({
      projectId: null, stage: "nurture", health: null, stageEnteredAt: "2026-12-16T05:00:00.000Z",
      stageHistory: [
        { id: "transition-1", fromStage: "estimate_sent", toStage: "nurture", source: "estimate_decision", actorId: "sales-1", actorName: "Sana Sales", occurredAt: "2026-12-10T05:00:00.000Z" }
      ] as Lead["stageHistory"]
    });
    const api = mockLeadApi([lead]);
    api.activities[lead.id] = [{
      id: "activity-nurture", leadId: lead.id, actorId: "sales-1", actorName: "Sana Sales", type: "call", outcome: "asked_for_time",
      note: "Moving abroad until March", occurredAt: "2026-12-16T05:00:00.000Z", createdAt: "2026-12-16T05:00:00.000Z",
      nextActionType: "call", nextActionAt: "2027-01-10T18:30:00.000Z", stageBefore: "negotiation", stageAfter: "nurture", lostReason: null, competitorName: null
    }];
    renderApp([`/estimator-sales/leads/${lead.id}`]);
    const heading = await screen.findByRole("heading", { level: 1, name: lead.projectName });
    expect(within(heading.closest("header")!).getByText("Nurture", { selector: "p" })).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Lead stage" })).toHaveValue("nurture");
    const timeline = await screen.findByRole("list", { name: "Follow-up timeline" });
    const entries = within(timeline).getAllByRole("listitem");
    expect(entries[0]).toHaveTextContent("Stage: Negotiation → Nurture");
    expect(entries[1]).toHaveTextContent("Stage: Estimate sent → Nurture");
    expect(timeline).not.toHaveTextContent("nurture");
  });

  it("offers Start estimate on a Nurture lead without a saved estimate and opens it without changing the stage", async () => {
    const user = userEvent.setup();
    const lead = makeLead({ id: "lead-parked", projectId: null, stage: "nurture", health: null });
    const api = mockLeadApi([lead]);
    const { router } = renderApp([`/estimator-sales/leads/${lead.id}`]);
    await user.click(await screen.findByRole("button", { name: "Start estimate" }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/estimator-sales/leads/${lead.id}/estimate`));
    expect(api.updates).toEqual([]);
    expect(lead.stage).toBe("nurture");
  });

  it("offers Continue estimate on a Nurture lead that already has a saved estimate", async () => {
    const lead = makeLead({ id: "lead-parked", projectId: null, stage: "nurture", health: null });
    const api = mockLeadApi([lead]);
    const base = vi.mocked(globalThis.fetch).getMockImplementation()!;
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => String(input) === `/api/v1/leads/${lead.id}/estimate`
      ? Response.json({ data: { id: "estimate-parked", leadId: lead.id, status: "draft" } })
      : base(input, init));
    renderApp([`/estimator-sales/leads/${lead.id}`]);
    expect(await screen.findByRole("button", { name: "Continue estimate" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Start estimate" })).not.toBeInTheDocument();
    expect(api.updates).toEqual([]);
  });
});
