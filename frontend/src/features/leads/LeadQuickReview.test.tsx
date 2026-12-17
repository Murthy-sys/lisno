import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { tokenStorage } from "../../api/client";
import type { Lead, LeadActivity } from "../../api/types";
import { LeadQuickReview } from "./LeadQuickReview";

const auth = vi.hoisted(() => ({ authorization: { permissions: [] as string[] } }));
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => auth }));

const DAY_MS = 24 * 60 * 60 * 1000;
const allPermissions = ["estimation.lead.read", "estimation.lead_activity.read", "estimation.lead_activity.create"];

function makeLead(overrides: Partial<Lead> = {}): Lead {
  return {
    id: "lead-cedar", projectId: null, ownerId: "sales-1", clientName: "Cedar Homes", projectName: "Cedar Loft",
    clientEmail: "cedar@example.com", clientMobile: "9000000002", stage: "estimate_sent", propertyType: "2BHK", location: "Mysuru",
    budgetMin: 1800000, budgetMax: 2400000, nextAction: "Site visit", nextActionAt: "2026-12-16T18:30:00.000Z",
    source: "Referral", builder: null, areaSqft: null, targetHandoverAt: null, notes: null, latestActivityAt: null,
    createdAt: "2026-10-13T09:00:00.000Z", updatedAt: "2026-10-13T09:00:00.000Z",
    stageEnteredAt: new Date(Date.now() - 2 * DAY_MS - 60_000).toISOString(), lostReason: null, competitorName: null, nextActionSource: "follow_up",
    ...overrides
  };
}

const richFollowUp: LeadActivity = {
  id: "activity-rich", leadId: "lead-cedar", actorId: "sales-1", actorName: "Sana Sales", type: "site_visit", outcome: "asked_for_time",
  note: "Wants the kitchen re-measured", occurredAt: "2026-12-17T11:00:00.000Z", createdAt: "2026-12-17T11:00:00.000Z",
  nextActionType: "design_meeting", nextActionAt: "2026-12-19T18:30:00.000Z", stageBefore: "contacted", stageAfter: "site_visit",
  lostReason: null, competitorName: null
};
// Shape of a row saved before the follow-up log existed.
const legacyFollowUp = { id: "activity-legacy", leadId: "lead-cedar", actorId: "sales-1", type: "email", note: "Sent the brochure.", occurredAt: "2026-10-12T04:35:00.000Z", createdAt: "2026-10-12T04:35:00.000Z" } as LeadActivity;

function setup({ lead = makeLead(), activities = [legacyFollowUp, richFollowUp], permissions = allPermissions }: { lead?: Lead; activities?: LeadActivity[]; permissions?: string[] } = {}) {
  auth.authorization.permissions = permissions;
  tokenStorage.set("sales-token");
  const requests: Array<{ method: string; url: string; payload?: Record<string, unknown> }> = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const payload = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : undefined;
    requests.push({ method, url, payload });
    if (url === `/api/v1/leads/${lead.id}`) return Response.json({ data: lead });
    if (url === `/api/v1/leads/${lead.id}/activities?limit=50&offset=0`) return Response.json({ data: { items: activities, pagination: { limit: 50, offset: 0, total: activities.length, hasMore: false } } });
    if (url === `/api/v1/leads/${lead.id}/activities` && method === "POST" && payload) {
      const activity = { id: "activity-new", leadId: lead.id, actorId: "sales-1", actorName: "Sana Sales", type: payload.type, outcome: payload.outcome, note: payload.note, occurredAt: "2026-12-18T05:15:00.000Z", createdAt: "2026-12-18T05:15:00.000Z", nextActionType: payload.nextActionType, nextActionAt: `${String(payload.nextActionDate)}T00:00:00+05:30`, stageBefore: lead.stage, stageAfter: lead.stage, lostReason: null, competitorName: null } as LeadActivity;
      activities.unshift(activity);
      return Response.json({ data: { activity, lead } }, { status: 201 });
    }
    throw new Error(`Unhandled request: ${method} ${url}`);
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(<QueryClientProvider client={queryClient}><MemoryRouter><LeadQuickReview leadId={lead.id} onClose={vi.fn()} /></MemoryRouter></QueryClientProvider>);
  return { requests, user: userEvent.setup() };
}

beforeEach(() => { auth.authorization.permissions = []; });

describe("Lead quick review", () => {
  it("shows the current comparison and suggested action in Quick review", async () => {
    setup({ lead: makeLead({ benchmark: {
      stage: "estimate_sent", daysInStage: 6, wonMedianDays: 3, wonSample: 6,
      lostMedianDays: 11, lostSample: 7, minimumSample: 5,
      suggestion: { rule: "estimate_no_reply", text: "Review the estimate by phone." }
    } }) });
    expect(await screen.findByText("Review the estimate by phone.")).toBeVisible();
    expect(screen.getByText("Won deals (median)")).toBeVisible();
    expect(screen.getByText("11 days")).toBeVisible();
  });

  it("shows the stage label, time in stage and dates in the agreed formats", async () => {
    setup();
    const review = await screen.findByRole("dialog", { name: "Lead review" });
    expect(await within(review).findByText("Estimate sent")).toBeVisible();
    expect(within(review).queryByText("estimate sent")).not.toBeInTheDocument();
    expect(within(review).getByText("In this stage 2 days")).toBeVisible();
    const nextAction = within(review).getByText("Next action", { selector: "dt" }).nextElementSibling!;
    expect(nextAction).toHaveTextContent("Site visit17 Dec 2026");
    expect(within(nextAction as HTMLElement).getByText("17 Dec 2026")).toHaveAttribute("datetime", "2026-12-16T18:30:00.000Z");

    const history = within(review).getByRole("region", { name: "Recent follow-ups" });
    const entries = await within(history).findAllByRole("listitem");
    expect(entries).toHaveLength(2);
    // Newest first, whatever order the server page arrives in.
    expect(entries[0]).toHaveTextContent("Site visit");
    expect(entries[0]).toHaveTextContent("Asked for time");
    expect(entries[0]).toHaveTextContent("Sana Sales");
    expect(within(entries[0]!).getByText("17 Dec 2026, 4:30 pm")).toHaveAttribute("datetime", "2026-12-17T11:00:00.000Z");
    expect(entries[0]).toHaveTextContent("Client said: Wants the kitchen re-measured");
    expect(entries[0]).toHaveTextContent("Next action: Design meeting · 20 Dec 2026");
    expect(entries[0]).toHaveTextContent("Stage: Contacted → Site visit");
    expect(review).not.toHaveTextContent(/\d{1,2}\/\d{1,2}\/\d{4}/);
  });

  const fact = (review: HTMLElement, label: string) => within(review).getByText(label, { selector: "dt" }).nextElementSibling as HTMLElement;

  it("shows temperature, carpet area, possession date and rooms read-only", async () => {
    const { requests } = setup({ lead: makeLead({ leadTemperature: "warm", areaSqft: 1450, possessionDate: "2027-03-31", roomsInScope: ["full_home", "balcony_utility"], budgetBand: "20_30l" }) });
    const review = await screen.findByRole("dialog", { name: "Lead review" });
    await within(review).findByText("Cedar Homes");
    expect(fact(review, "Temperature")).toHaveTextContent(/^Warm$/);
    expect(fact(review, "Carpet area")).toHaveTextContent(/^1,450 sq ft$/);
    expect(fact(review, "Possession date")).toHaveTextContent(/^31 Mar 2027$/);
    expect(within(review).getByText("31 Mar 2027")).toHaveAttribute("datetime", "2027-03-31");
    expect(fact(review, "Rooms in scope")).toHaveTextContent(/^Full home, Balcony \/ utility$/);
    expect(fact(review, "Budget")).toHaveTextContent(/^₹20–30 L$/);
    expect(within(review).queryByRole("button", { name: /edit|floor plan/i })).not.toBeInTheDocument();
    expect(requests.every(({ method }) => method === "GET")).toBe(true);
  });

  it("shows “Not captured” for a lead saved before these values existed and never a dash range", async () => {
    setup({ lead: makeLead({ budgetMin: null, budgetMax: null }) });
    const review = await screen.findByRole("dialog", { name: "Lead review" });
    await within(review).findByText("Cedar Homes");
    for (const label of ["Temperature", "Carpet area", "Possession date", "Rooms in scope", "Budget"]) expect(fact(review, label)).toHaveTextContent(/^Not captured$/);
    expect(review).not.toHaveTextContent("₹");
  });

  it.each([
    ["the band label when a band is set", { budgetBand: "50l_1cr", tentativeBudget: "About 60 lakh" }, "₹50 L–1 Cr"],
    ["the text entered before bands existed", { budgetBand: null, tentativeBudget: "About 60 lakh, flexible" }, "About 60 lakh, flexible"],
    ["a range only when both saved figures are real", { budgetBand: null, tentativeBudget: null }, "₹18,00,000 – ₹24,00,000"],
    ["“Not captured” when only one figure was saved", { budgetMax: null }, "Not captured"]
  ] as const)("shows %s as the budget", async (_name, overrides, expected) => {
    setup({ lead: makeLead(overrides as Partial<Lead>) });
    const review = await screen.findByRole("dialog", { name: "Lead review" });
    await within(review).findByText("Cedar Homes");
    expect(fact(review, "Budget").textContent).toBe(expected);
    expect(fact(review, "Budget")).not.toHaveTextContent("₹—");
  });

  it("shows no next action for a Lost lead", async () => {
    setup({ lead: makeLead({ stage: "lost", lostReason: "price_too_high", nextAction: "Site visit", nextActionAt: "2026-12-16T18:30:00.000Z" }), activities: [] });
    const review = await screen.findByRole("dialog", { name: "Lead review" });
    await within(review).findByText("Cedar Homes");
    expect(fact(review, "Next action").textContent).toBe("—");
    expect(within(review).queryByText("Site visit")).not.toBeInTheDocument();
    expect(within(review).queryByText(/Date not set|No next action set/)).not.toBeInTheDocument();
  });

  it("still shows the next action of a Won lead", async () => {
    setup({ lead: makeLead({ stage: "won" }), activities: [] });
    const review = await screen.findByRole("dialog", { name: "Lead review" });
    await within(review).findByText("Cedar Homes");
    expect(fact(review, "Next action")).toHaveTextContent("Site visit17 Dec 2026");
  });

  it("renders a follow-up recorded before the log with only the fields it has", async () => {
    setup({ activities: [legacyFollowUp] });
    const entry = await within(await screen.findByRole("region", { name: "Recent follow-ups" })).findByRole("listitem");
    expect(entry).toHaveTextContent("Email");
    expect(entry).toHaveTextContent("Sent the brochure.");
    expect(entry).toHaveTextContent("12 Oct 2026, 10:05 am");
    for (const absent of ["Client said", "Next action", "Stage:", "Lost reason", "undefined", "null"]) expect(entry).not.toHaveTextContent(absent);
  });

  it("says when the stage date was not recorded and when nothing has been logged", async () => {
    setup({ lead: makeLead({ stageEnteredAt: null }), activities: [] });
    expect(await screen.findByText(/Estimated from creation/)).toBeVisible();
    expect(await screen.findByText("No follow-ups recorded.")).toBeVisible();
    expect(screen.queryByText(/In this stage/)).not.toBeInTheDocument();
  });

  it("logs a follow-up from the review and shows it first without a reload", async () => {
    const { user, requests } = setup({ activities: [richFollowUp] });
    const history = await screen.findByRole("region", { name: "Recent follow-ups" });
    await within(history).findByRole("listitem");
    const button = within(history).getByRole("button", { name: "Log follow-up" });
    expect(button.compareDocumentPosition(within(history).getByRole("list")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await user.click(button);
    const form = await screen.findByRole("dialog", { name: "Log follow-up" });
    expect(within(form).getByText("Stage unchanged")).toBeVisible();
    await user.selectOptions(within(form).getByRole("combobox", { name: "Type" }), "whatsapp");
    await user.selectOptions(within(form).getByRole("combobox", { name: "Outcome" }), "reached");
    await user.selectOptions(within(form).getByRole("combobox", { name: "Next action" }), "send_estimate");
    await user.click(within(form).getByRole("button", { name: "Next action date" }));
    await user.click(screen.getByRole("button", { name: "Today" }));
    await user.click(within(form).getByRole("button", { name: "Save follow-up" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Log follow-up" })).not.toBeInTheDocument());
    const entries = await within(screen.getByRole("region", { name: "Recent follow-ups" })).findAllByRole("listitem");
    expect(entries).toHaveLength(2);
    expect(entries[0]).toHaveTextContent("WhatsApp");
    expect(entries[0]).toHaveTextContent("Sana Sales");
    expect(entries[0]).toHaveTextContent("18 Dec 2026, 10:45 am");
    const post = requests.find(({ method }) => method === "POST")!;
    expect(post.payload).toMatchObject({ type: "whatsapp", outcome: "reached", expectedStage: "estimate_sent", nextActionType: "send_estimate" });
    expect(post.payload).not.toHaveProperty("stage");
    expect(screen.getByRole("dialog", { name: "Lead review" })).toBeVisible();
  });

  it("offers logging only with the create grant and the list only with the read grant", async () => {
    const readOnly = setup({ permissions: ["estimation.lead.read", "estimation.lead_activity.read"] });
    await within(await screen.findByRole("region", { name: "Recent follow-ups" })).findAllByRole("listitem");
    expect(screen.queryByRole("button", { name: "Log follow-up" })).not.toBeInTheDocument();
    expect(readOnly.requests.every(({ method }) => method === "GET")).toBe(true);
  });

  it("does not read follow-ups without the read grant", async () => {
    const { requests } = setup({ permissions: ["estimation.lead.read"] });
    expect(await screen.findByText("Cedar Homes")).toBeVisible();
    expect(screen.queryByRole("region", { name: "Recent follow-ups" })).not.toBeInTheDocument();
    expect(requests.some(({ url }) => url.includes("/activities"))).toBe(false);
  });

  it("shows the band, score, four factors and calculation time near the stage", async () => {
    setup({ lead: makeLead({ health: {
      score: 82, band: "green", factors: { sla: 30, frequency: 12.5, interactionType: 20, progress: 19.5 },
      bandSince: "2026-12-10T03:30:00.000Z", progressBasis: "benchmark", calculatedAt: "2026-12-17T03:30:00.000Z"
    } }), activities: [] });
    const review = await screen.findByRole("dialog", { name: "Lead review" });
    const panel = await within(review).findByRole("region", { name: "Lead health" });
    // The band is named in words, so it does not depend on color.
    expect(within(panel).getByText("Green 82")).toBeVisible();
    expect(fact(panel, "SLA adherence")).toHaveTextContent(/^30 \/ 30$/);
    expect(fact(panel, "Interaction frequency")).toHaveTextContent(/^12\.5 \/ 25$/);
    expect(fact(panel, "Interaction type")).toHaveTextContent(/^20 \/ 20$/);
    expect(fact(panel, "Progress")).toHaveTextContent(/^19\.5 \/ 25$/);
    expect(panel).toHaveTextContent("Calculated 17 Dec 2026, 9:00 am");
    expect(within(panel).getByText("17 Dec 2026, 9:00 am")).toHaveAttribute("datetime", "2026-12-17T03:30:00.000Z");
    expect(panel).not.toHaveTextContent("default stage targets");
    const stage = within(review).getByText("Estimate sent");
    expect(stage.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(panel.compareDocumentPosition(within(review).getByText("Project", { selector: "dt" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("says when Progress used default targets", async () => {
    setup({ lead: makeLead({ health: {
      score: 31, band: "red", factors: { sla: 10, frequency: 6, interactionType: 0, progress: 15 },
      bandSince: "2026-12-10T03:30:00.000Z", progressBasis: "default", calculatedAt: "2026-12-17T03:30:00.000Z"
    } }), activities: [] });
    const panel = await screen.findByRole("region", { name: "Lead health" });
    expect(within(panel).getByText("Red 31")).toBeVisible();
    expect(within(panel).getByText("Progress uses default stage targets until 5 won deals are recorded.")).toBeVisible();
  });

  it.each([
    ["an active lead with nothing recorded", { stage: "contacted", health: null }, "The score will appear after the next health calculation."],
    ["a lead saved before scores existed", { stage: "estimate_sent" }, "The score will appear after the next health calculation."],
    ["a Nurture lead", { stage: "nurture", health: null }, "Leads in Nurture are not scored. Scoring restarts when the lead moves back to an active stage."],
    ["a Won lead", { stage: "won", health: null }, "Won and Lost leads are not scored."]
  ] as const)("shows “No score yet” and why for %s", async (_name, overrides, reason) => {
    setup({ lead: makeLead(overrides as Partial<Lead>), activities: [] });
    const panel = await screen.findByRole("region", { name: "Lead health" });
    expect(within(panel).getByText("No score yet")).toBeVisible();
    expect(within(panel).getByText(reason)).toBeVisible();
    expect(panel).not.toHaveTextContent(/Calculated|\/ 30|Green|Amber|Red \d/);
  });

  it("labels a Nurture lead's stage", async () => {
    setup({ lead: makeLead({ stage: "nurture" }), activities: [] });
    const review = await screen.findByRole("dialog", { name: "Lead review" });
    expect(await within(review).findByText("Nurture", { selector: "header p" })).toBeVisible();
  });

  it("shows the property type alone when the lead has no location, with no dangling separator", async () => {
    setup({ lead: makeLead({ propertyType: "1BHK", location: "" }), activities: [] });
    const review = await screen.findByRole("dialog", { name: "Lead review" });
    await within(review).findByText("Cedar Homes");
    expect(fact(review, "Property").textContent).toBe("1BHK");
  });

  it("keeps the separator when both property type and location are present", async () => {
    setup({ activities: [] });
    const review = await screen.findByRole("dialog", { name: "Lead review" });
    await within(review).findByText("Cedar Homes");
    expect(fact(review, "Property").textContent).toBe("2BHK · Mysuru");
  });
});
