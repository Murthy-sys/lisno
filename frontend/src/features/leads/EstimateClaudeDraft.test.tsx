import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import type { ClaudeDraftInputs, ClaudeDraftJob, ClaudeDraftPreview } from "../../../../backend/src/contracts/estimate-claude";
import { server } from "../../test/server";
import { EstimateClaudeDraft, type EstimateClaudeDraftProps } from "./EstimateClaudeDraft";
import { compareClaudeBudget } from "./EstimateClaudeReview";

vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: "owner", role: "estimator_sales" } }) }));

const base = "/api/v1/estimates/one/claude-drafts";
const candidate = { mainLineId: "wall", name: "Wall paint", unit: "sq ft", decimalScale: 2, roomIds: ["room"],
  choices: [{ modeTier: "signature", pricingMode: "sub_vendor" }, { modeTier: "premium", pricingMode: "sub_vendor" }],
  dimensionsMandatory: false } satisfies ClaudeDraftInputs["candidates"][number];
const info: ClaudeDraftPreview = {
  available: true, planAvailable: true, fingerprint: "current",
  inputs: {
    budgetBand: "10_15l", budgetMin: null, budgetMax: null, brief: { designBrief: "Light paint" }, tiers: ["signature"],
    rooms: [{ roomId: "room", type: "living", brief: { requirements: "Paint walls" }, measurements: {
      length: 10, width: 12, height: 8, openings: [{ kind: "window", width: 4, height: 3, count: 1 }]
    } }], candidates: [candidate]
  }
};
const job: ClaudeDraftJob = {
  id: "job", status: "ready", fingerprint: info.fingerprint, result: {
    suggestions: [{ roomId: "room", mainLineId: "wall", quantity: 340, modeTier: "signature", pricingMode: "sub_vendor",
      basis: "walls", unit: "sq ft", rationale: "Measured walls after window deductions" }],
    unknowns: [{ roomId: "room", description: "Trim", reason: "No exact match" }]
  }
};
function mount(override: Partial<EstimateClaudeDraftProps> = {}) {
  const apply = vi.fn(() => true), missing = vi.fn();
  const props: EstimateClaudeDraftProps = {
    estimate: { id: "one", version: 4, status: "draft", rooms: [{ id: "room", label: "Living area" }],
      scopes: [], propertyType: "2BHK", lineItems: [], total: 0, subtotal: 0, gst: 0, approvalRequired: false },
    disabled: false, onRequestMissingItem: missing, onApply: apply, preview: (_result, selected) => ({
      items: [{ index: 0, ratePaise: 6000, amountPaise: 2040000, adjustmentPaise: 0, quantity: 340 }],
      totalPaise: selected.length ? 110000000 : 0, vendorPaise: selected.length ? 2000000 : 0,
      issues: [], required: selected.length ? ["Primer"] : [], probable: selected.length ? ["Wall sealer"] : []
    }), ...override
  };
  render(<QueryClientProvider client={new QueryClient()}><EstimateClaudeDraft {...props} /></QueryClientProvider>);
  fireEvent.click(screen.getByText("Review draft inputs"));
  return { apply, missing };
}
const getInputs = (data = info) => http.get(base + "/preview", () => HttpResponse.json({ data }));
const generate = (data = job) => http.post(base, () => HttpResponse.json({ data }));

describe("Claude draft review", () => {
  it("shows the unavailable provider without a generation action", async () => {
    server.use(getInputs({ ...info, available: false, reason: "Drafting unavailable." }));
    mount();
    expect(await screen.findByText(/continue manually/)).toBeVisible();
    expect(screen.queryByText("Generate draft")).toBeNull();
  });

  it("requires explicit plan consent, polls an owned job and revalidates only confirmed changes", async () => {
    let generation: unknown, validation: unknown;
    server.use(getInputs(), http.post(base, async ({ request }) => {
      generation = await request.json();
      return HttpResponse.json({ data: { id: job.id, fingerprint: job.fingerprint, status: "generating" } });
    }), http.get(base + "/job", () => HttpResponse.json({ data: job })),
    http.post(base + "/job/validate", async ({ request }) => {
      validation = await request.json();
      return HttpResponse.json({ data: { valid: true } });
    }));
    const onSuggestions = vi.fn();
    const { apply, missing } = mount({ onSuggestions });
    const consent = await screen.findByLabelText(/Share a wall outline/);
    expect(consent).not.toBeChecked();
    expect(screen.getByText(/Length 10 · Width 12/)).toBeVisible();
    expect(screen.getByText("Light paint")).toBeVisible();
    expect(screen.getByText("Paint walls")).toBeVisible();
    expect(generation).toBeUndefined();
    fireEvent.click(consent);
    expect(screen.getByText(/Only an approximate wall outline/)).toBeVisible();
    fireEvent.click(screen.getByText("Generate draft"));
    expect(await screen.findByText("Measured walls after window deductions")).toBeVisible();
    expect(generation).toEqual({ idempotencyKey: expect.any(String), fingerprint: "current", includePlan: true });
    expect(apply).not.toHaveBeenCalled();
    expect(missing).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Request missing item"));
    expect(missing).toHaveBeenCalledWith(expect.objectContaining({ roomId: "room", description: "Trim" }));
    fireEvent.click(screen.getByText("Reject item"));
    expect(screen.getByText("Accept all eligible (0)").closest("button")).toBeDisabled();
    fireEvent.click(screen.getByText("Undo rejection"));
    fireEvent.change(screen.getByLabelText(/Quantity for Wall/), { target: { value: "320.001" } });
    expect(screen.getByText("Accept item").closest("button")).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Quantity for Wall/), { target: { value: "320.25" } });
    fireEvent.change(screen.getByLabelText(/Tier and pricing method/), { target: { value: "premium:sub_vendor" } });
    fireEvent.click(screen.getByText("Accept all eligible (1)"));
    expect(screen.getByText("Within budget")).toBeVisible();
    expect(screen.getByText(/Separate vendor amount/)).toBeVisible();
    expect(screen.getByText(/Required work · Primer/)).toBeVisible();
    expect(screen.getByText(/Optional work · Wall sealer/)).toBeVisible();
    expect(apply).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText(/Apply 1 accepted/));
    const expected = [{ index: 0, modeTier: "premium", pricingMode: "sub_vendor", quantity: 320.25, basis: "manual" }];
    await waitFor(() => expect(apply).toHaveBeenCalledWith(job, expected));
    expect(onSuggestions).toHaveBeenCalledOnce();
    expect(validation).toEqual({ fingerprint: "current", selections: expected });
    expect(screen.queryByText(/Apply 1 accepted/)).toBeNull();
  });

  it("rejects stale application after changed measurements and keeps the estimate untouched", async () => {
    server.use(getInputs(), generate(), http.post(base + "/job/validate", () =>
      HttpResponse.json({ error: { code: "CLAUDE_DRAFT_STALE", message: "Draft inputs changed." } }, { status: 409 })));
    const { apply } = mount();
    fireEvent.click(await screen.findByText("Generate draft"));
    fireEvent.click(await screen.findByText("Accept item"));
    fireEvent.click(screen.getByText(/Apply 1 accepted/));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Draft inputs changed/);
    expect(apply).not.toHaveBeenCalled();
  });

  it("keeps plan sharing off by default and allows cancellation while generating", async () => {
    const running = { id: job.id, fingerprint: job.fingerprint, status: "generating" };
    let body: unknown;
    server.use(getInputs(), http.post(base, async ({ request }) => {
      body = await request.json();
      return HttpResponse.json({ data: running });
    }), http.get(base + "/job", () => HttpResponse.json({ data: running })),
    http.post(base + "/job/cancel", () => HttpResponse.json({ data: { ...running, status: "cancelled" } })));
    const { apply } = mount();
    fireEvent.click(await screen.findByText("Generate draft"));
    fireEvent.click(await screen.findByText("Cancel generation"));
    expect(await screen.findByText(/Generation cancelled/)).toBeVisible();
    expect(body).toMatchObject({ includePlan: false });
    expect(apply).not.toHaveBeenCalled();
  });

  it("uses exact band boundaries and explicit ranges without discounts or tolerance", () => {
    expect(compareClaudeBudget(99999999, info.inputs)).toBe("Below budget");
    expect(compareClaudeBudget(100000000, info.inputs)).toBe("Within budget");
    expect(compareClaudeBudget(150000001, info.inputs)).toBe("Above budget");
    expect(compareClaudeBudget(null, info.inputs)).toBe("Incomplete estimate");
    expect(compareClaudeBudget(1000, { ...info.inputs, budgetBand: null })).toBe("No budget captured");
    expect(compareClaudeBudget(1000, { budgetMin: 10, budgetMax: 20, budgetBand: null })).toBe("Within budget");
    expect(compareClaudeBudget(100000000, { ...info.inputs, budgetBand: "under_10l" })).toBe("Above budget");
  });
});
