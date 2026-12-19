import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import type { EstimateBrief, UpdateEstimateBrief } from "../../../../shared/estimation/estimateBrief";
import type { Lead } from "../../api/types";
import { authorizationFor } from "../../test/authFixtures";
import { server } from "../../test/server";
import { EstimateDesignBrief } from "./EstimateDesignBrief";
import type { EstimateDraft } from "./leadsApi";

vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({
  user: { id: "owner", role: "estimator_sales" }, authorization: authorizationFor("estimator_sales",
    ["estimation.lead_floor_plan.read", "estimation.lead_floor_plan.manage", "estimation.lead.update"])
}) }));
const floorPlan = { fileName: "Apartment.pdf", mimeType: "application/pdf" as const, sizeBytes: 100, uploadedAt: "2026-12-16T06:00:00Z" };
const lead: Lead = {
  id: "lead", projectId: null, ownerId: "owner", clientName: "Apartment", projectName: "Apartment",
  clientEmail: "test@example.com", clientMobile: "0000000000", stage: "contacted", propertyType: "2BHK", location: "Mysuru",
  budgetMin: null, budgetMax: null, nextAction: "Site visit", nextActionAt: "2026-12-18T18:30:00.000Z",
  source: "Customer referral", builder: null, areaSqft: null, targetHandoverAt: null, notes: null, latestActivityAt: null,
  createdAt: "2026-12-10T09:00:00.000Z", updatedAt: "2026-12-10T09:00:00.000Z",
  stageEnteredAt: "2026-12-10T09:00:00.000Z", lostReason: null, competitorName: null, nextActionSource: "initiation",
  budgetBand: "10_15l", floorPlan
};
const estimate: EstimateDraft = { id: "one", version: 4, status: "draft", approvalRequired: false,
  rooms: [{ id: "room", label: "Kitchen", sqft: 200 }], scopes: [], lineItems: [], propertyType: "2BHK", subtotal: 0, gst: 0, total: 0 };
const fields = { requirements: "", designBrief: "", preferences: "", constraints: "", inclusions: "", exclusions: "", notes: "" };
const brief: EstimateBrief = {
  ...fields, estimateId: "one", estimateVersion: 4, scopeFingerprint: "current", version: 2, floorPlan,
  budgetBand: "10_15l", budgetMin: null, budgetMax: null, tiers: ["signature"],
  rooms: [{ ...fields, roomId: "room", roomName: "Kitchen", typeId: "kitchen" }], updatedBy: "Estimator", updatedAt: "2026-12-16T06:00:00Z",
  clientRequests: [{ id: "r", status: "open", mainBasketId: "cabinet", mainLineId: null, roomId: "room", text: "Add soft close drawers", version: 1 }]
};
const endpoint = "/api/v1/estimates/one";
function mount(unsaved = false) {
  server.use(http.get(`${endpoint}/brief`, () => HttpResponse.json({ data: brief })),
    http.get(`${endpoint}/draft-eligibility`, () => HttpResponse.json({ data: {
      manualAvailable: 11, manualUnavailable: 2, eligibleCount: 9, fingerprint: "eligibility", candidates: [],
      excluded: [{ mainLineId: "chair", name: "Chair", reason: "Missing unit", roomId: "room" }]
    } })));
  const reviewRoom = vi.fn(), onRequest = vi.fn();
  render(<QueryClientProvider client={new QueryClient()}>
    <EstimateDesignBrief lead={lead} estimate={unsaved ? null : estimate} editable needsSave={unsaved}
      onReviewRoom={reviewRoom} onReviewSetup={vi.fn()} onRequestMissingItem={onRequest}>
      <button type="button">Generate draft</button>
    </EstimateDesignBrief>
  </QueryClientProvider>);
  fireEvent.click(screen.getByText("Documents and brief"));
  return { reviewRoom, onRequest };
}

describe("Documents and brief", () => {
  it("reuses the lead plan controls before the first saved estimate", async () => {
    mount(true);
    expect(await screen.findByText("Apartment.pdf")).toBeVisible();
    expect(screen.getByRole("button", { name: "View floor plan" })).toBeEnabled();
    expect(screen.getByText(/Save the estimate to use the latest rooms/)).toBeVisible();
    expect(screen.queryByText("Generate draft")).toBeNull();
  });

  it("keeps default area separate from measurements and links a catalogue issue to the original room", async () => {
    const { reviewRoom, onRequest } = mount();
    expect(await screen.findByText(/Manual estimation · 11 available · 2 unavailable/)).toBeVisible();
    expect(screen.getByText(/Claude draft · 9 eligible/)).toBeVisible();
    expect(screen.getByText(/Length and width needed/)).toBeVisible();
    expect(screen.queryByText(/200 sq ft/)).toBeNull();
    fireEvent.click(screen.getByText("Review Kitchen"));
    expect(reviewRoom).toHaveBeenCalledWith("room");
    fireEvent.click(screen.getByText("Review excluded items"));
    fireEvent.click(screen.getByText("Request missing item in Kitchen"));
    expect(onRequest).toHaveBeenCalledWith({ roomId: "room", description: "Chair", query: "Chair" });
  });

  it("saves versioned project and room notes and never copies private file data or client requests into editable fields", async () => {
    let payload: unknown;
    server.use(http.put(`${endpoint}/brief`, async ({ request }) => {
      const data = await request.json() as UpdateEstimateBrief;
      payload = data;
      return HttpResponse.json({ data: { ...brief, requirements: data.requirements, version: 3,
        rooms: [{ ...brief.rooms[0], constraints: data.rooms[0].constraints }] } });
    }));
    mount();
    expect(await screen.findByText(/Add soft close drawers/)).toBeVisible();
    fireEvent.change(screen.getByLabelText("Project · Requirements"), { target: { value: "Cabinets" } });
    fireEvent.click(screen.getByText("Kitchen · Room brief"));
    fireEvent.change(screen.getByLabelText("Kitchen · Constraints"), { target: { value: "Keep window open" } });
    expect(screen.queryByText("Generate draft")).toBeNull();
    fireEvent.click(screen.getByText("Save brief"));
    await waitFor(() => expect(payload).toEqual({ ...fields, expectedVersion: 2, expectedEstimateVersion: 4, scopeFingerprint: "current",
      requirements: "Cabinets", rooms: [{ ...fields, roomId: "room", constraints: "Keep window open" }] }));
    expect(await screen.findByText("Brief saved.")).toBeVisible();
    expect(screen.getByText("Generate draft")).toBeVisible();
    expect(screen.getByLabelText("Kitchen · Constraints")).toHaveValue("Keep window open");
  });
});
