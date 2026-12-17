import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { Lead } from "../../api/types";
import { tokenStorage } from "../../api/client";
import { authorizationFor } from "../../test/authFixtures";
import { renderApp } from "../../test/render";
import { adminProjectKeys } from "../admin/adminProjectsApi";
import { dashboardKeys } from "../admin/dashboard/superAdminDashboardApi";
import { leadKeys } from "./leadsApi";

const salesUser = {
  id: "sales-1",
  name: "Priya Sharma",
  email: "sales@lisno.example",
  role: "estimator_sales" as const
};

const leads: Lead[] = [
  {
    id: "lead-draft",
    projectId: null,
    ownerId: "sales-1",
    clientName: "Aurora Homes",
    clientEmail: "aurora@example.com",
    clientMobile: "9000000001",
    projectName: "Aurora Villa",
    location: "Bengaluru",
    propertyType: "3BHK",
    budgetMin: 2500000,
    budgetMax: 3500000,
    source: "Referral",
    stage: "contacted",
    nextAction: "Contact architect",
    nextActionAt: "2026-08-05T10:00:00.000Z",
    builder: "Aurora Builders",
    areaSqft: 1800,
    targetHandoverAt: "2026-12-01T00:00:00.000Z",
    notes: "Prefers natural materials.",
    latestActivityAt: "2026-08-01T10:00:00.000Z",
    createdAt: "2026-07-01T10:00:00.000Z",
    updatedAt: "2026-08-01T10:00:00.000Z",
    stageEnteredAt: "2026-08-01T10:00:00.000Z",
    lostReason: null,
    competitorName: null,
    nextActionSource: "follow_up"
  },
  {
    id: "lead-sent",
    projectId: null,
    ownerId: "sales-1",
    clientName: "Cedar Homes",
    clientEmail: "cedar@example.com",
    clientMobile: "9000000002",
    projectName: "Cedar Loft",
    location: "Mysuru",
    propertyType: "2BHK",
    budgetMin: 1800000,
    budgetMax: 2400000,
    source: "Website",
    stage: "estimate_sent",
    nextAction: "Schedule review",
    nextActionAt: "2026-08-06T10:00:00.000Z",
    builder: null,
    areaSqft: null,
    targetHandoverAt: null,
    notes: null,
    latestActivityAt: null,
    createdAt: "2026-07-02T10:00:00.000Z",
    updatedAt: "2026-08-02T10:00:00.000Z",
    stageEnteredAt: null,
    lostReason: null,
    competitorName: null,
    nextActionSource: null
  }
];

const savedEstimates = [
  {
    id: "estimate-draft",
    leadId: "lead-draft",
    propertyType: "3BHK",
    rooms: [],
    scopes: [],
    lineItems: [],
    subtotal: 100000,
    gst: 18000,
    total: 118000,
    status: "draft",
    approvalRequired: true,
    assignedDesignerId: null,
    projectId: null,
    updatedAt: "2026-07-29T10:00:00.000Z",
    lead: {
      id: "lead-draft",
      clientName: "Aurora Homes",
      clientEmail: "aurora@example.com",
      clientMobile: "9000000001",
      projectName: "Aurora Villa",
      propertyType: "3BHK",
      location: "Bengaluru"
    }
  },
  {
    id: "estimate-sent",
    leadId: "lead-sent",
    propertyType: "2BHK",
    rooms: [],
    scopes: [],
    lineItems: [],
    subtotal: 200000,
    gst: 36000,
    total: 236000,
    status: "sent_to_client",
    approvalRequired: true,
    assignedDesignerId: "designer-1",
    projectId: "project-1",
    updatedAt: "2026-07-29T11:00:00.000Z",
    lead: {
      id: "lead-sent",
      clientName: "Cedar Homes",
      clientEmail: "cedar@example.com",
      clientMobile: "9000000002",
      projectName: "Cedar Loft",
      propertyType: "2BHK",
      location: "Mysuru"
    }
  }
];

const stageFilters = [
  ["new_lead", "New lead"],
  ["contacted", "Contacted"],
  ["site_visit", "Site visit"],
  ["design_meeting", "Design meeting"],
  ["estimate_in_progress", "Estimate in progress"],
  ["estimate_sent", "Estimate sent"],
  ["negotiation", "Negotiation"],
  ["nurture", "Nurture"],
  ["won", "Won"],
  ["lost", "Lost"]
] as const;


async function fillSalesInitiation(dialog: HTMLElement, user: ReturnType<typeof userEvent.setup>) {
  for (const [label, value] of Object.entries({
    "Client name": "Aurora Homes", "Client email": "aurora@example.com", Mobile: "9000000001",
    "Project / property name": "Aurora Villa", "Project city": "Bengaluru"
  })) {
    await user.type(within(dialog).getByLabelText(new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\*?$`)), value);
  }
  await user.selectOptions(within(dialog).getByRole("combobox", { name: "Property type" }), "3BHK");
  await user.selectOptions(within(dialog).getByRole("combobox", { name: "Source" }), "Customer referral");
  await user.selectOptions(within(dialog).getByRole("combobox", { name: "Lead temperature" }), "warm");
  await user.selectOptions(within(dialog).getByRole("combobox", { name: "Next action" }), "site_visit");
  await user.click(within(dialog).getByRole("button", { name: "Next action date" }));
  await user.click(within(dialog).getByRole("button", { name: "Today" }));
  expect(within(dialog).queryByRole("textbox", { name: "Project Manager" })).not.toBeInTheDocument();
}

function mockDashboardReads(getLeads: (url: URL) => Lead[]) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const path = String(input);
    if (path === "/api/v1/auth/me") return Response.json({ data: salesUser });
    if (path === "/api/v1/auth/authorization") return Response.json({ data: authorizationFor(salesUser.role) });
    if (path.startsWith("/api/v1/leads?")) {
      const items = getLeads(new URL(path, "http://localhost"));
      return Response.json({ data: {
        items,
        pagination: { limit: 20, offset: 0, total: items.length, hasMore: false }
      } });
    }
    if (path === "/api/v1/estimates") return Response.json({ data: savedEstimates });
    throw new Error(`Unhandled request: ${path}`);
  });
}

describe("LeadDashboard", () => {
  it("keeps different project numbers attached to their own lead rows", async () => {
    tokenStorage.set("sales-token");
    mockDashboardReads(() => [
      { ...leads[0], projectNumber: "Lisno000021" },
      { ...leads[1], projectNumber: "Lisno1000000" }
    ]);
    renderApp(["/estimator-sales"]);
    const first = await screen.findByRole("article", { name: "Aurora Villa" });
    const second = screen.getByRole("article", { name: "Cedar Loft" });
    expect(within(first).getByText("Project ID: Lisno000021")).toBeVisible();
    expect(within(first).queryByText("Project ID: Lisno1000000")).not.toBeInTheDocument();
    expect(within(second).getByText("Project ID: Lisno1000000")).toBeVisible();
  });

  it("shows truthful metrics, lead details, next actions, and the existing estimate routes", async () => {
    tokenStorage.set("sales-token");
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith("/api/v1/sales-design-handoffs?")) return Response.json({ data: { items: [], total: 0, limit: 25, offset: 0 } });
      if (url === "/api/v1/auth/me") return Response.json({ data: salesUser });
      if (url === "/api/v1/auth/authorization") return Response.json({ data: authorizationFor(salesUser.role) });
      if (url.startsWith("/api/v1/leads?")) {
        return Response.json({
          data: {
            items: leads,
            pagination: { limit: 20, offset: 0, total: 42, hasMore: true }
          }
        });
      }
      if (url === "/api/v1/estimates") return Response.json({ data: savedEstimates });
      throw new Error(`Unhandled request: ${url}`);
    });
    renderApp(["/estimator-sales"]);

    expect(await screen.findByRole("heading", { name: "Lead workspace" })).toBeVisible();
    expect(screen.getByRole("tab", { name: "Handover Tasks" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Sales tasks" })).not.toBeInTheDocument();
    const overview = await screen.findByRole("region", { name: "Pipeline overview" });
    expect(within(overview).getByText("Visible leads")).toBeVisible();
    expect(within(within(overview).getByText("Visible leads").parentElement!).getByText("2", { selector: "dd" })).toBeVisible();
    expect(screen.getByText("2 shown of 42")).toBeVisible();
    expect(within(overview).getByText("Saved estimates")).toBeVisible();
    expect(within(overview).getByText("Draft estimates")).toBeVisible();
    expect(within(overview).getByText("1", { selector: "dd" })).toBeVisible();
    expect(within(overview).getByText("Saved value")).toBeVisible();
    expect(within(overview).getByText("₹3,54,000", { selector: "dd" })).toBeVisible();
    for (const helper of [
      "Shown on this page",
      "Includes draft estimates",
      "Of your saved estimates",
      "Sum of saved estimates, including drafts"
    ]) {
      expect(within(overview).getByText(helper)).toBeVisible();
    }
    expect(screen.getByRole("heading", { name: "Leads", level: 2 })).toBeVisible();
    // Saved estimates live in the lead list only: the duplicate card grid is gone.
    expect(
      screen.queryByRole("region", { name: "Saved estimates" })
    ).not.toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: "Export as PDF" })
    ).toHaveLength(1);
    expect(within(screen.getByRole("article", { name: "Aurora Villa" })).queryByRole("button", { name: "Export as PDF" })).not.toBeInTheDocument();
    expect(screen.getAllByText("Created on")[0]).toBeVisible();
    expect(screen.getAllByText("Next action")[0]).toBeVisible();
    const draftRow = screen.getByRole("article", { name: "Aurora Villa" });
    expect(within(draftRow).getByText("Contact architect")).toBeVisible();
    expect(within(draftRow).getByText("01 Jul 2026")).toBeVisible();
    expect(within(draftRow).getByText("05 Aug 2026")).toBeVisible();
    expect(within(draftRow).getByRole("link", { name: "Continue estimate" })).toHaveAttribute(
      "href", "/estimator-sales/leads/lead-draft/estimate"
    );
    expect(within(screen.getByRole("article", { name: "Cedar Loft" })).getByRole("link", { name: "View details" })).toHaveAttribute(
      "href", "/estimator-sales/leads/lead-sent/estimate"
    );
    expect(screen.getByRole("button", { name: "Initiate project" })).toBeVisible();
  });

  it("requests each exact lead stage and marks the selected filter", async () => {
    tokenStorage.set("sales-token");
    const requests: URL[] = [];
    mockDashboardReads((url) => {
      requests.push(url);
      return [];
    });
    const user = userEvent.setup();
    renderApp(["/estimator-sales"]);

    expect(await screen.findByRole("heading", { name: "No leads yet" })).toBeVisible();
    const filters = screen.getByRole("group", { name: "Lead stage" });
    expect(within(filters).getByRole("button", { name: "All stages" })).toHaveAttribute("aria-pressed", "true");
    expect(requests[0]?.searchParams.get("stage")).toBeNull();
    // Nurture is offered after Negotiation and before the closed stages.
    expect(within(filters).getAllByRole("button").map((button) => button.textContent)).toEqual(["All stages", ...stageFilters.map(([, label]) => label)]);

    for (const [value, label] of stageFilters) {
      const button = within(filters).getByRole("button", { name: label });
      await user.click(button);
      await waitFor(() => expect(requests.at(-1)?.searchParams.get("stage")).toBe(value));
      expect(button).toHaveAttribute("aria-pressed", "true");
      expect(requests.at(-1)?.searchParams.get("limit")).toBe("20");
      expect(requests.at(-1)?.searchParams.get("offset")).toBe("0");
      expect([...requests.at(-1)!.searchParams.keys()].sort()).toEqual(["limit", "offset", "sort", "stage"]);
    }

    await user.click(within(filters).getByRole("button", { name: "All stages" }));
    expect(within(filters).getByRole("button", { name: "All stages" })).toHaveAttribute("aria-pressed", "true");
  });

  it("sends supported search terms and keeps search independent of the stage filter", async () => {
    tokenStorage.set("sales-token");
    const requests: URL[] = [];
    mockDashboardReads((url) => {
      requests.push(url);
      const search = url.searchParams.get("search")?.toLowerCase() ?? "";
      return leads.filter((lead) => [
        lead.clientName, lead.clientEmail, lead.clientMobile, lead.projectName
      ].some((field) => field.toLowerCase().includes(search)));
    });
    const user = userEvent.setup();
    renderApp(["/estimator-sales"]);

    const search = await screen.findByRole("searchbox", { name: "Search leads" });
    expect(search).toHaveAttribute("placeholder", "Search client name, email, mobile or project");
    for (const term of ["Aurora Homes", "aurora@example.com", "9000000001", "Aurora Villa"]) {
      await user.clear(search);
      await user.type(search, term);
      await waitFor(() => expect(requests.some((url) => url.searchParams.get("search") === term)).toBe(true));
      expect(await screen.findByRole("article", { name: "Aurora Villa" })).toBeVisible();
    }

    await user.click(within(screen.getByRole("group", { name: "Lead stage" })).getByRole("button", { name: "Contacted" }));
    await waitFor(() => expect(requests.some((url) =>
      url.searchParams.get("search") === "Aurora Villa" && url.searchParams.get("stage") === "contacted"
    )).toBe(true));
    expect(search).toHaveValue("Aurora Villa");
  });

  it("hides the previous page during a filter refresh and distinguishes no matches", async () => {
    tokenStorage.set("sales-token");
    let resolveFiltered!: (response: Response) => void;
    const filteredPage = new Promise<Response>((resolve) => { resolveFiltered = resolve; });
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const path = String(input);
      if (path === "/api/v1/auth/me") return Response.json({ data: salesUser });
      if (path === "/api/v1/auth/authorization") return Response.json({ data: authorizationFor(salesUser.role) });
      if (path.startsWith("/api/v1/leads?")) {
        if (new URL(path, "http://localhost").searchParams.get("stage") === "lost") return filteredPage;
        return Response.json({ data: { items: leads, pagination: { limit: 20, offset: 0, total: 2, hasMore: false } } });
      }
      if (path === "/api/v1/estimates") return Response.json({ data: savedEstimates });
      throw new Error(`Unhandled request: ${path}`);
    });
    const user = userEvent.setup();
    renderApp(["/estimator-sales"]);

    expect(await screen.findByRole("article", { name: "Aurora Villa" })).toBeVisible();
    await user.click(within(screen.getByRole("group", { name: "Lead stage" })).getByRole("button", { name: "Lost" }));
    expect(await screen.findByText("Updating leads…")).toBeVisible();
    expect(screen.queryByRole("article", { name: "Aurora Villa" })).not.toBeInTheDocument();
    resolveFiltered(Response.json({ data: { items: [], pagination: { limit: 20, offset: 0, total: 0, hasMore: false } } }));
    expect(await screen.findByRole("heading", { name: "No matching leads" })).toBeVisible();
    expect(screen.getByText("Try a different search or stage.")).toBeVisible();
    expect(screen.queryByRole("heading", { name: "No leads yet" })).not.toBeInTheDocument();
  });

  it("uses explicit fallbacks for invalid or missing action dates", async () => {
    tokenStorage.set("sales-token");
    mockDashboardReads(() => [
      { ...leads[0]!, createdAt: "invalid-date", nextAction: "Email client", nextActionAt: "invalid-date" },
      { ...leads[1]!, nextAction: "", nextActionAt: "" }
    ]);
    renderApp(["/estimator-sales"]);

    const invalid = await screen.findByRole("article", { name: "Aurora Villa" });
    expect(within(invalid).getByText("Email client")).toBeVisible();
    expect(within(invalid).getByText("Date unavailable")).toBeVisible();
    expect(within(invalid).getByText("Date not set")).toBeVisible();
    expect(within(invalid).queryByText(/Overdue|Due today|Upcoming|Invalid Date/)).not.toBeInTheDocument();
    const missing = screen.getByRole("article", { name: "Cedar Loft" });
    expect(within(missing).getByText("No next action set")).toBeVisible();
    expect(within(missing).getByText("Date not set")).toBeVisible();
  });

  it("labels the temperature in words beside the stage and shows nothing when it was not captured", async () => {
    tokenStorage.set("sales-token");
    mockDashboardReads(() => [{ ...leads[0]!, leadTemperature: "hot" }, { ...leads[1]!, leadTemperature: null }]);
    renderApp(["/estimator-sales"]);
    const hot = await screen.findByRole("article", { name: "Aurora Villa" });
    const badge = within(hot).getByText("Contacted", { selector: ".lead-stage-badge" });
    const temperature = within(hot).getByText("Hot");
    expect(temperature.parentElement).toBe(badge.parentElement);
    expect(temperature).toHaveTextContent("Temperature: Hot");
    const unknown = screen.getByRole("article", { name: "Cedar Loft" });
    expect(within(unknown).queryByText(/Hot|Warm|Cold|Temperature|Not captured/)).not.toBeInTheDocument();
    expect(within(unknown).getByText("Estimate sent", { selector: ".lead-stage-badge" })).toBeVisible();
  });

  it("shows no next action or timing on a Lost lead's row, and leaves a Won lead's as it is", async () => {
    tokenStorage.set("sales-token");
    mockDashboardReads(() => [
      { ...leads[0]!, stage: "lost", lostReason: "price_too_high", nextAction: "Contact architect", nextActionAt: "2020-01-05T10:00:00.000Z" },
      { ...leads[1]!, stage: "won", nextAction: "Schedule review", nextActionAt: "2020-01-06T10:00:00.000Z" }
    ]);
    renderApp(["/estimator-sales"]);
    const lost = await screen.findByRole("article", { name: "Aurora Villa" });
    const cell = within(lost).getAllByText("Next action").at(-1)!.parentElement!;
    expect(cell).toHaveTextContent(/^Next action—$/);
    expect(within(lost).queryByText(/Contact architect|05 Jan 2020|Overdue|Due today|Upcoming|No next action set|Date not set/)).not.toBeInTheDocument();
    const won = screen.getByRole("article", { name: "Cedar Loft" });
    expect(within(won).getByText("Schedule review")).toBeVisible();
    expect(within(won).getByText("06 Jan 2020")).toBeVisible();
    expect(within(won).getByText("Overdue")).toBeVisible();
  });

  it("keeps the lead list loading and retry states usable", async () => {
    tokenStorage.set("sales-token");
    let resolveInitial!: (response: Response) => void;
    const initialPage = new Promise<Response>((resolve) => { resolveInitial = resolve; });
    let attempts = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const path = String(input);
      if (path === "/api/v1/auth/me") return Response.json({ data: salesUser });
      if (path === "/api/v1/auth/authorization") return Response.json({ data: authorizationFor(salesUser.role) });
      if (path.startsWith("/api/v1/leads?")) {
        attempts += 1;
        return attempts === 1 ? initialPage : Response.json({ data: {
          items: leads,
          pagination: { limit: 20, offset: 0, total: 2, hasMore: false }
        } });
      }
      if (path === "/api/v1/estimates") return Response.json({ data: savedEstimates });
      throw new Error(`Unhandled request: ${path}`);
    });
    const user = userEvent.setup();
    renderApp(["/estimator-sales"]);

    expect(await screen.findByText("Loading your leads…")).toBeVisible();
    resolveInitial(Response.json({ error: { code: "LEADS_FAILED", message: "Unavailable" } }, { status: 500 }));
    expect(await screen.findByText("We couldn't load your leads.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("article", { name: "Aurora Villa" })).toBeVisible();
    expect(attempts).toBe(2);
  });

  it("keeps leads usable when saved estimates fail", async () => {
    tokenStorage.set("sales-token");
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith("/api/v1/sales-design-handoffs?")) return Response.json({ data: { items: [], total: 0, limit: 25, offset: 0 } });
      if (url === "/api/v1/auth/me") return Response.json({ data: salesUser });
      if (url === "/api/v1/auth/authorization") return Response.json({ data: authorizationFor(salesUser.role) });
      if (url.startsWith("/api/v1/leads?")) {
        return Response.json({
          data: {
            items: leads,
            pagination: { limit: 20, offset: 0, total: 2, hasMore: false }
          }
        });
      }
      if (url === "/api/v1/estimates") {
        return Response.json(
          { error: { code: "ESTIMATES_FAILED", message: "Unavailable" } },
          { status: 500 }
        );
      }
      throw new Error("Unhandled request: " + url);
    });

    renderApp(["/estimator-sales"]);

    expect(
      await screen.findByRole("heading", { name: "Aurora Villa", level: 3 })
    ).toBeVisible();
    expect(screen.getByText(/Saved estimates are unavailable/)).toHaveAttribute("role", "alert");
    const overview = await screen.findByRole("region", { name: "Pipeline overview" });
    for (const label of ["Saved estimates", "Draft estimates", "Saved value"]) {
      const metric = within(overview).getByText(label).parentElement!;
      expect(within(metric).getByText("—", { selector: "dd" })).toBeVisible();
      expect(within(metric).queryByText("0", { selector: "dd" })).not.toBeInTheDocument();
      expect(within(metric).queryByText("₹0", { selector: "dd" })).not.toBeInTheDocument();
    }
    expect(screen.getAllByText("Unavailable")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled();
  });
  it("hides initiation when the backend permission snapshot does not grant it", async () => {
    tokenStorage.set("sales-token");
    const authorization = authorizationFor(salesUser.role);
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith("/api/v1/sales-design-handoffs?")) return Response.json({ data: { items: [], total: 0, limit: 25, offset: 0 } });
      if (url === "/api/v1/auth/me") return Response.json({ data: salesUser });
      if (url === "/api/v1/auth/authorization") return Response.json({ data: {
        ...authorization,
        permissions: authorization.permissions.filter((permission) => permission !== "projects.initiate")
      } });
      if (url.startsWith("/api/v1/leads?")) return Response.json({ data: {
        items: [], pagination: { limit: 20, offset: 0, total: 0, hasMore: false }
      } });
      if (url === "/api/v1/estimates") return Response.json({ data: [] });
      throw new Error(`Unhandled request: ${url}`);
    });
    renderApp(["/estimator-sales"]);
    expect(await screen.findByRole("heading", { name: "No leads yet" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Initiate project" })).not.toBeInTheDocument();
    expect(screen.getByText("Assigned project leads appear here.")).toBeVisible();
  });

  it.each(["empty", "existing"] as const)("opens the returned new lead from an %s pipeline and keeps both list routes reopenable", async (pipeline) => {
    tokenStorage.set("sales-token");
    const createdLead: Lead = {
      ...leads[0]!, id: "lead-created", projectId: "project-created", stage: "new_lead", nextAction: "Site visit"
    };
    const existingLead: Lead = { ...leads[1]!, projectId: "project-existing" };
    const existingItems = pipeline === "existing" ? [existingLead] : [];
    let initiated = false;
    let refreshed = false;
    let payload: Record<string, unknown> | undefined;
    const writes: Array<{ url: string; method: string }> = [];
    const detailReads: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.startsWith("/api/v1/sales-design-handoffs?")) return Response.json({ data: { items: [], total: 0, limit: 25, offset: 0 } });
      const method = init?.method ?? "GET";
      if (method !== "GET") writes.push({ url, method });
      if (url === "/api/v1/auth/me") return Response.json({ data: salesUser });
      if (url === "/api/v1/auth/authorization") return Response.json({ data: authorizationFor(salesUser.role) });
      if (url.startsWith("/api/v1/leads?")) {
        if (initiated) refreshed = true;
        const items = initiated ? [...existingItems, createdLead] : existingItems;
        return Response.json({ data: {
          items,
          pagination: { limit: 20, offset: 0, total: items.length, hasMore: false }
        } });
      }
      if (url === "/api/v1/estimates") return Response.json({ data: [] });
      if (url === "/api/v1/admin/project-initiation-defaults") return Response.json({ data: { version: 1, status: "ready", projectManager: { id: "pm-default", name: "Default Project Manager" } } });
      if (url === "/api/v1/admin/projects" && init?.method === "POST") {
        payload = JSON.parse(String(init.body)) as Record<string, unknown>;
        initiated = true;
        return Response.json({ data: {
          id: "project-created", name: "Aurora Villa", status: "planning", location: "Bengaluru",
          client: { name: "Aurora Homes", email: "aurora@example.com", mobile: "9000000001" },
          propertyType: "3BHK", budgetMin: 2500000, budgetMax: 3500000,
          estimator: { id: salesUser.id, name: salesUser.name, email: salesUser.email },
          lead: { id: "lead-created", stage: "new_lead", nextAction: "Site visit", nextActionAt: "2026-10-01T05:00:00.000Z" },
          estimate: null, createdAt: "2026-09-09T10:00:00.000Z"
        } }, { status: 201 });
      }
      const detail = [createdLead, existingLead].find((item) => url === `/api/v1/leads/${item.id}`);
      if (detail) {
        detailReads.push(detail.id);
        return Response.json({ data: detail });
      }
      if (url === "/api/v1/projects/project-created/design-workflow") return Response.json({ data: {
        projectId: createdLead.projectId, projectName: createdLead.projectName, serverNow: "2026-10-13T10:00:00.000Z",
        floors: [], estimateApprovalStatus: "awaiting_approval",
        initialPayment: { confirmedAt: null, canConfirm: false, version: 0, status: "awaiting_estimate_approval" }
      } });
      if (url === "/api/v1/projects/project-created/status") return Response.json({ data: {
        projectId: createdLead.projectId, projectName: createdLead.projectName, serverNow: "2026-10-13T10:00:00.000Z",
        state: "no_pending", currentStage: null, pendingActions: []
      } });
      throw new Error(`Unhandled request: ${url}`);
    });
    const user = userEvent.setup();
    const { router, queryClient } = renderApp(["/estimator-sales"]);
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    if (pipeline === "empty") {
      expect(await screen.findByText("Initiate a project to create your first lead.")).toBeVisible();
    } else {
      expect(await screen.findByRole("article", { name: existingLead.projectName })).toBeVisible();
    }
    await user.click(screen.getByRole("button", { name: "Initiate project" }));
    const dialog = screen.getByRole("dialog", { name: "Initiate project" });
    await fillSalesInitiation(dialog, user);
    await user.click(within(dialog).getByRole("button", { name: "Initiate project" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/estimator-sales/leads/lead-created"));
    const expectCreatedLanding = async () => {
      expect(await screen.findByRole("heading", { name: createdLead.projectName, level: 1 })).toBeVisible();
      const contacts = screen.getByRole("list", { name: "Client contact details" });
      expect(contacts).toHaveTextContent(createdLead.clientName);
      expect(within(contacts).getByRole("link", { name: createdLead.clientEmail })).toHaveAttribute("href", `mailto:${createdLead.clientEmail}`);
      expect(within(contacts).getByRole("link", { name: createdLead.clientMobile })).toHaveAttribute("href", `tel:${createdLead.clientMobile}`);
      expect(screen.getByRole("combobox", { name: "Lead stage" })).toHaveValue("new_lead");
      expect(screen.getByRole("option", { name: "New lead", selected: true })).toBeInTheDocument();
      expect(screen.getByText("New lead", { selector: "p" })).toBeVisible();
      const estimate = screen.getByRole("region", { name: "Estimate" });
      expect(within(estimate).getByRole("button", { name: "Start estimate" })).toBeEnabled();
      const steps = within(estimate).getByRole("list", { name: "Estimate steps" });
      expect(within(steps).getAllByRole("listitem").map((step) => step.textContent?.replace(/^\d/, ""))).toEqual([
        "Rooms & Dimensions", "Select Scope", "Generate Estimate"
      ]);
      expect(screen.queryByRole("heading", { name: createdLead.clientName })).not.toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Follow-ups" })).not.toBeInTheDocument();
      expect(screen.queryByRole("region", { name: "Initial payment status" })).not.toBeInTheDocument();
      expect(screen.queryByText(/Configure rooms, dimensions and scope/)).not.toBeInTheDocument();
    };
    await expectCreatedLanding();
    expect(refreshed).toBe(true);
    for (const queryKey of [adminProjectKeys.all, dashboardKeys.all, leadKeys.all]) {
      expect(invalidate).toHaveBeenCalledWith({ queryKey });
    }
    expect(payload).toMatchObject({ projectName: "Aurora Villa", cityName: "Bengaluru", propertyType: "3BHK", source: "Customer referral" });
    expect(payload).not.toHaveProperty("projectManagerDefaultVersion");
    expect(payload).not.toHaveProperty("location");
    expect(payload).not.toHaveProperty("budgetMin");
    expect(payload).not.toHaveProperty("budgetMax");
    expect(payload).not.toHaveProperty("estimatorId");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "All leads" }));
    expect(await screen.findByRole("heading", { name: "Lead workspace" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/estimator-sales");
    const createdRow = await screen.findByRole("article", { name: createdLead.projectName });
    expect(within(createdRow).getByText("New lead")).toBeVisible();
    if (pipeline === "existing") {
      const existingRow = screen.getByRole("article", { name: existingLead.projectName });
      expect(within(existingRow).getByText("Estimate sent")).toBeVisible();
      expect(within(existingRow).getByRole("link", { name: "Open lead" })).toHaveAttribute("href", `/estimator-sales/leads/${existingLead.id}`);
    }
    await user.click(within(createdRow).getByRole("link", { name: "Open lead" }));
    await expectCreatedLanding();
    expect(router.state.location.pathname).toBe("/estimator-sales/leads/lead-created");
    const navigation = screen.getByRole("navigation", { name: "Primary navigation" });
    await user.click(within(navigation).getByRole("link", { name: "Leads & estimates" }));
    expect(await screen.findByRole("heading", { name: "Lead workspace" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/estimator-sales");
    expect(await screen.findByRole("article", { name: createdLead.projectName })).toBeVisible();
    expect(detailReads.length).toBeGreaterThanOrEqual(2);
    expect(new Set(detailReads)).toEqual(new Set([createdLead.id]));
    expect(writes).toEqual([{ url: "/api/v1/admin/projects", method: "POST" }]);
  });

  it("keeps the initiation form and list route when project creation fails", async () => {
    tokenStorage.set("sales-token");
    const writes: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.startsWith("/api/v1/sales-design-handoffs?")) return Response.json({ data: { items: [], total: 0, limit: 25, offset: 0 } });
      if (init?.method && init.method !== "GET") writes.push(url);
      if (url === "/api/v1/auth/me") return Response.json({ data: salesUser });
      if (url === "/api/v1/auth/authorization") return Response.json({ data: authorizationFor(salesUser.role) });
      if (url.startsWith("/api/v1/leads?")) return Response.json({ data: {
        items: [], pagination: { limit: 20, offset: 0, total: 0, hasMore: false }
      } });
      if (url === "/api/v1/estimates") return Response.json({ data: [] });
      if (url === "/api/v1/admin/project-initiation-defaults") return Response.json({ data: { version: 1, status: "ready", projectManager: { id: "pm-default", name: "Default Project Manager" } } });
      if (url === "/api/v1/admin/projects" && init?.method === "POST") return Response.json({
        error: { code: "PROJECT_CREATION_FAILED", message: "Project creation is unavailable. Try again." }
      }, { status: 503 });
      throw new Error(`Unhandled request: ${url}`);
    });
    const user = userEvent.setup();
    const { router, queryClient } = renderApp(["/estimator-sales"]);
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    await user.click(await screen.findByRole("button", { name: "Initiate project" }));
    const dialog = screen.getByRole("dialog", { name: "Initiate project" });
    await fillSalesInitiation(dialog, user);
    await user.click(within(dialog).getByRole("button", { name: "Initiate project" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Project creation is unavailable. Try again.");
    expect(within(dialog).getByRole("textbox", { name: "Project / property name" })).toHaveValue("Aurora Villa");
    expect(within(dialog).getByRole("button", { name: "Retry initiation" })).toBeEnabled();
    expect(router.state.location.pathname).toBe("/estimator-sales");
    expect(invalidate).not.toHaveBeenCalled();
    expect(writes).toEqual(["/api/v1/admin/projects"]);
    expect(screen.queryByRole("list", { name: "Estimate steps" })).not.toBeInTheDocument();
  });

  it("keeps quick-review history and list context while isolating a late response from another lead", async () => {
    tokenStorage.set("sales-token");
    let resolveFirst!: (response: Response) => void;
    const firstDetail = new Promise<Response>((resolve) => { resolveFirst = resolve; });
    const requests: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith("/api/v1/sales-design-handoffs?")) return Response.json({ data: { items: [], total: 0, limit: 25, offset: 0 } });
      requests.push(url);
      if (url === "/api/v1/auth/me") return Response.json({ data: salesUser });
      if (url === "/api/v1/auth/authorization") return Response.json({ data: authorizationFor(salesUser.role, [
        ...authorizationFor(salesUser.role).permissions, "estimation.lead_activity.read"
      ]) });
      if (url.startsWith("/api/v1/leads?")) return Response.json({ data: { items: leads, pagination: { limit: 20, offset: 0, total: 2, hasMore: false } } });
      if (url === "/api/v1/estimates") return Response.json({ data: savedEstimates });
      if (url === "/api/v1/leads/lead-draft") return firstDetail;
      if (url === "/api/v1/leads/lead-sent") return Response.json({ data: leads[1] });
      if (url.includes("/activities?")) return Response.json({ data: {
        items: [{
          id: url.includes("lead-sent") ? "activity-cedar" : "activity-aurora", type: "meeting",
          note: url.includes("lead-sent") ? "Cedar client reviewed the kitchen scope." : "Aurora client requested a site visit.",
          occurredAt: "2026-10-12T10:00:00.000Z"
        }], pagination: { limit: 50, offset: 0, total: 1, hasMore: false }
      } });
      throw new Error(`Unhandled request: ${url}`);
    });
    const user = userEvent.setup();
    const { router, queryClient } = renderApp(["/estimator-sales"]);
    await user.type(await screen.findByRole("searchbox", { name: "Search leads" }), "Homes");
    const firstTrigger = await screen.findByRole("button", { name: "Review Aurora Villa" });
    await user.click(firstTrigger);
    expect(screen.getByRole("dialog", { name: "Lead review" })).toHaveTextContent("Loading lead details");
    await user.click(within(screen.getByRole("dialog", { name: "Lead review" })).getByRole("button", { name: "Close lead review" }));
    await waitFor(() => expect(firstTrigger).toHaveFocus());
    await user.click(screen.getByRole("button", { name: "Review Cedar Loft" }));
    const panel = screen.getByRole("dialog", { name: "Lead review" });
    expect(await within(panel).findByText("Cedar Homes")).toBeVisible();
    const history = within(panel).getByRole("region", { name: "Recent follow-ups" });
    expect(await within(history).findByText("Cedar client reviewed the kitchen scope.")).toBeVisible();
    resolveFirst(Response.json({ data: leads[0] }));
    await waitFor(() => expect(queryClient.getQueryData(["leads", "lead-draft"])).toMatchObject({ id: "lead-draft" }));
    await waitFor(() => expect(within(panel).queryByText("Aurora Homes")).not.toBeInTheDocument());
    expect(within(history).queryByText("Aurora client requested a site visit.")).not.toBeInTheDocument();
    expect(within(panel).getByRole("link", { name: "Open lead workspace" })).toHaveAttribute("href", "/estimator-sales/leads/lead-sent");
    expect(requests).toContain("/api/v1/leads/lead-draft");
    expect(requests).toContain("/api/v1/leads/lead-sent");
    await user.keyboard("{Escape}");
    expect(screen.getByRole("searchbox", { name: "Search leads" })).toHaveValue("Homes");
    expect(router.state.location.pathname).toBe("/estimator-sales");
  });

  it("shows time in the current stage under each stage badge, and says when no stage date was recorded", async () => {
    tokenStorage.set("sales-token");
    const threeDaysAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000 - 60_000).toISOString();
    const rows = [{ ...leads[0]!, stageEnteredAt: threeDaysAgo, benchmark: {
      stage: "contacted", daysInStage: 3, wonMedianDays: 2, wonSample: 6, lostMedianDays: null, lostSample: 4, minimumSample: 5, suggestion: null
    } }, { ...leads[1]!, stageEnteredAt: null }];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith("/api/v1/sales-design-handoffs?")) return Response.json({ data: { items: [], total: 0, limit: 25, offset: 0 } });
      if (url === "/api/v1/auth/me") return Response.json({ data: salesUser });
      if (url === "/api/v1/auth/authorization") return Response.json({ data: authorizationFor(salesUser.role) });
      if (url.startsWith("/api/v1/leads?")) return Response.json({ data: { items: rows, pagination: { limit: 20, offset: 0, total: 2, hasMore: false } } });
      if (url === "/api/v1/estimates") return Response.json({ data: [] });
      throw new Error(`Unhandled request: ${url}`);
    });
    renderApp(["/estimator-sales"]);
    const recorded = (await screen.findByRole("heading", { name: "Aurora Villa" })).closest("article")!;
    const legacy = screen.getByRole("heading", { name: "Cedar Loft" }).closest("article")!;
    const badge = within(recorded).getByText("Contacted");
    const comparison = within(recorded).getByRole("complementary", { name: "Stage comparison" });
    expect(comparison).toHaveTextContent("Won median 2 days (6 deals)");
    expect(comparison).toHaveTextContent("Lost median Not enough deals (4 of 5)");
    expect(within(comparison).getByRole("link", { name: "Compare Aurora Villa with closed deals" })).toHaveAttribute("href", "/estimator-sales/leads/" + leads[0]!.id);
    const age = within(recorded).getByText("3 days in stage");
    expect(badge.compareDocumentPosition(age) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(legacy).getByText(/Estimated from creation/)).toBeVisible();
    expect(within(legacy).queryByText(/days? in stage/)).not.toBeInTheDocument();
  });

  it("does not expose quick review or fetch detail without the read grant", async () => {
    tokenStorage.set("sales-token");
    const requests: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith("/api/v1/sales-design-handoffs?")) return Response.json({ data: { items: [], total: 0, limit: 25, offset: 0 } });
      requests.push(url);
      if (url === "/api/v1/auth/me") return Response.json({ data: salesUser });
      if (url === "/api/v1/auth/authorization") {
        const authorization = authorizationFor(salesUser.role);
        return Response.json({ data: { ...authorization, permissions: authorization.permissions.filter((permission) => permission !== "estimation.lead.read") } });
      }
      if (url.startsWith("/api/v1/leads?")) return Response.json({ data: { items: leads, pagination: { limit: 20, offset: 0, total: 2, hasMore: false } } });
      if (url === "/api/v1/estimates") return Response.json({ data: [] });
      throw new Error(`Unhandled request: ${url}`);
    });
    renderApp(["/estimator-sales"]);
    expect(await screen.findByRole("heading", { name: "Aurora Villa" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /Review Aurora/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Open lead" })[0]).toHaveAttribute("href", "/estimator-sales/leads/lead-draft");
    expect(requests.some((url) => url.startsWith("/api/v1/leads/"))).toBe(false);
  });

  const health = (band: "green" | "amber" | "red", score: number): NonNullable<Lead["health"]> => ({
    score, band, factors: { sla: 20, frequency: 10, interactionType: 8, progress: 8 },
    bandSince: "2026-12-10T03:30:00.000Z", progressBasis: "default", calculatedAt: "2026-12-17T03:30:00.000Z"
  });

  it("shows the band in words with the score, “No score yet” for an unscored active lead, and nothing for Nurture and closed leads", async () => {
    tokenStorage.set("sales-token");
    mockDashboardReads(() => [
      { ...leads[0]!, id: "lead-red", projectName: "Red Row", health: health("red", 22) },
      { ...leads[0]!, id: "lead-amber", projectName: "Amber Row", health: health("amber", 46) },
      { ...leads[0]!, id: "lead-green", projectName: "Green Row", health: health("green", 88) },
      { ...leads[1]!, id: "lead-unscored", projectName: "Unscored Row", health: null },
      { ...leads[1]!, id: "lead-legacy", projectName: "Legacy Row" },
      { ...leads[1]!, id: "lead-nurture", projectName: "Nurture Row", stage: "nurture", health: null },
      { ...leads[1]!, id: "lead-won", projectName: "Won Row", stage: "won", health: null },
      { ...leads[1]!, id: "lead-lost", projectName: "Lost Row", stage: "lost", lostReason: "price_too_high", health: null }
    ]);
    renderApp(["/estimator-sales"]);
    const row = (name: string) => screen.getByRole("article", { name });
    await screen.findByRole("article", { name: "Red Row" });
    for (const [name, label, band] of [["Red Row", "Red 22", "red"], ["Amber Row", "Amber 46", "amber"], ["Green Row", "Green 88", "green"]] as const) {
      const badge = within(row(name)).getByText(label);
      // The band is readable without color: the word is in the text, and announced as the lead's health.
      expect(badge).toBeVisible();
      expect(badge).toHaveTextContent(`Health: ${label}`);
      expect(badge).toHaveClass(`lead-health--${band}`);
    }
    for (const name of ["Unscored Row", "Legacy Row"]) {
      expect(within(row(name)).getByText("No score yet")).toBeVisible();
      expect(within(row(name)).queryByText(/^(Green|Amber|Red) \d+$/)).not.toBeInTheDocument();
    }
    for (const name of ["Nurture Row", "Won Row", "Lost Row"]) {
      expect(within(row(name)).queryByText(/No score yet|Health:|^(Green|Amber|Red) \d+$/)).not.toBeInTheDocument();
    }
    const nurtureBadge = within(row("Nurture Row")).getByText("Nurture", { selector: ".lead-stage-badge" });
    expect(nurtureBadge).toHaveClass("lead-stage-badge--nurture");
    // A Nurture lead still carries its next action.
    expect(within(row("Nurture Row")).getByText("Schedule review")).toBeVisible();
  });

  it("asks for the needs-attention order by default and for recent updates when the user switches", async () => {
    tokenStorage.set("sales-token");
    const requests: URL[] = [];
    mockDashboardReads((url) => {
      requests.push(url);
      return leads;
    });
    const user = userEvent.setup();
    renderApp(["/estimator-sales"]);
    await screen.findByRole("article", { name: "Aurora Villa" });
    expect(requests).toHaveLength(1);
    expect(requests[0]!.searchParams.get("sort")).toBe("health");

    const sort = screen.getByRole("combobox", { name: "Sort leads" });
    expect(sort).toHaveValue("health");
    expect(within(sort).getAllByRole("option").map((option) => option.textContent)).toEqual(["Needs attention first", "Recently updated"]);
    // A native select: reachable and operable from the keyboard.
    expect(sort.tagName).toBe("SELECT");
    sort.focus();
    expect(sort).toHaveFocus();

    await user.selectOptions(sort, "Recently updated");
    await waitFor(() => expect(requests.at(-1)?.searchParams.get("sort")).toBe("updated"));
    expect(sort).toHaveValue("updated");
    expect(await screen.findByRole("article", { name: "Aurora Villa" })).toBeVisible();

    // The order is kept when the stage filter and the search change.
    await user.click(within(screen.getByRole("group", { name: "Lead stage" })).getByRole("button", { name: "Nurture" }));
    await waitFor(() => expect(requests.at(-1)?.searchParams.get("stage")).toBe("nurture"));
    expect(requests.at(-1)?.searchParams.get("sort")).toBe("updated");
    await user.type(screen.getByRole("searchbox", { name: "Search leads" }), "Cedar");
    await waitFor(() => expect(requests.at(-1)?.searchParams.get("search")).toBe("Cedar"));
    expect(requests.at(-1)?.searchParams.get("sort")).toBe("updated");

    await user.selectOptions(sort, "health");
    await waitFor(() => expect(requests.at(-1)?.searchParams.get("sort")).toBe("health"));
  });

  it("shows the property type alone when the lead has no location, with no dangling separator", async () => {
    tokenStorage.set("sales-token");
    mockDashboardReads(() => [{ ...leads[0]!, propertyType: "1BHK", location: "" }, leads[1]!]);
    renderApp(["/estimator-sales"]);
    const bare = await screen.findByRole("article", { name: "Aurora Villa" });
    expect(within(bare).getByText("1BHK")).toBeVisible();
    expect(bare).not.toHaveTextContent("·");
    expect(within(screen.getByRole("article", { name: "Cedar Loft" })).getByText("2BHK · Mysuru")).toBeVisible();
  });
});
