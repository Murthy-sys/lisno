import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { useState, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import type { EstimateItemReview } from "../../../../backend/src/contracts/estimate-item-reviews";
import { server } from "../../test/server";
import { ConfiguredEstimateBuilder } from "./ConfiguredEstimateBuilder";
import { createConfiguredLine } from "./configuredEstimate";
import { zeroImpactTierPricingFixture } from "./configuredEstimate.test-fixture";
import type { EstimationCatalogue } from "./estimationCatalogueApi";
import { EstimateItemReviewInbox } from "./EstimateItemReviewInbox";
import { EstimateItemReviewPanel, type MissingItemDraft } from "./EstimateItemReviewPanel";
import { isTemporaryPriceApproved, priceApprovalBlocker, useEstimateItemReviews } from "./estimateItemReviewsApi";

vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: "reviewer", role: "super_admin" } }) }));

const endpoint = "/api/v1/estimate-item-reviews";
const room = { id: "living", label: "Living area", typeId: "living", sqft: 250 };
const target = { mainLineId: "trim", basketId: "ceiling", subBasketId: null };
const rates = { sub_vendor: 10000, in_house: null, pmc: null };
const catalogue: EstimationCatalogue = {
  ineligibleLineCount: 0, items: [{ id: "ceiling", name: "Ceiling", displayOrder: 1, subBaskets: [],
    directTemporaryItems: [{ ...target, id: "trim", name: "Trim", itemType: "temporary", showByDefault: true,
      displayOrder: 1, itemStatus: "active", revisionStatus: "active", revisionId: "rev",
      modeBaseRatesPaise: rates, tierPricing: zeroImpactTierPricingFixture(rates),
      uom: { id: "feet", name: "feet", code: "FT", decimalScale: 2 } }] }]
};
const line = { ...createConfiguredLine(catalogue, room, target)!, included: true, persistedId: "row", quantity: 3, temporaryPricePending: true };
const request: EstimateItemReview = {
  id: "request", leadId: "lead", estimateId: "estimate", projectId: null, estimateVersion: 4, version: 2,
  kind: "missing", description: "Trim", status: "pending", roomId: room.id, roomName: room.label, roomTypeId: room.typeId,
  quantity: 3, unit: "feet", updatedAt: "2026-12-14T00:00:00Z", createdAt: "2026-12-14T00:00:00Z"
};
const price: EstimateItemReview = { ...request, kind: "price", lineId: line.persistedId, mainLineId: line.mainLineId,
  price: { amountPaise: 30100, ratePaise: 10000, adjustmentPaise: 100, pricingMode: "sub_vendor", modeTier: "signature",
    revisionId: "rev", sourceItemVersion: 1, sourceRevisionVersion: 2 } };
const provider = (child: ReactNode) => <QueryClientProvider client={new QueryClient()}>{child}</QueryClientProvider>;
const salesReviews = (items: EstimateItemReview[], version = 4) => http.get(`${endpoint}/estimates/estimate`, () =>
  HttpResponse.json({ data: { items, total: items.length, estimateVersion: version } }));
const inbox = (item: EstimateItemReview) => http.get(`${endpoint}/inbox`, () => HttpResponse.json({ data: { items: [item], total: 1 } }));
function Sales({ draft = null, unsaved = false, withLine = false, rooms = [room], onMatch = vi.fn() }: {
  draft?: MissingItemDraft | null; unsaved?: boolean; withLine?: boolean; rooms?: typeof room[]; onMatch?: () => void;
}) {
  const reviews = useEstimateItemReviews("sales", "estimate", 4, true);
  const [missing, setMissing] = useState(draft);
  return <EstimateItemReviewPanel reviews={reviews} lines={withLine ? [line] : []} rooms={rooms} editable needsSave={unsaved}
    missingDraft={missing} onMissingDraftChange={setMissing} onReviewLine={vi.fn()} onMatch={onMatch} />;
}

describe("Estimate item reviews", () => {
  it("keeps required rows selected, hides pending prices and carries unmatched search text into the request", () => {
    const onRequest = vi.fn();
    render(<ConfiguredEstimateBuilder rooms={[room]} activeRoomId={room.id} onSelectRoom={vi.fn()} catalogue={catalogue}
      selectedMainBasketIds={new Set([target.basketId])} lines={[line]} salesMeasurements editable roomIcons={{}}
      requiredBy={new Map([[line.key, ["Cornice"]]])} moneyPaise={value => "EXPOSED " + value} roomTotal={() => 30100}
      payables={new Map([[line.key, 30100]])} savedGrossRates={new Map([[line.persistedId, 11800]])}
      onUpdateLine={vi.fn()} onRefreshAvailableItems={vi.fn()} refreshingAvailableItems={false} onRequestMissingItem={onRequest} />);
    expect(screen.getAllByText("To be confirmed")).toHaveLength(2);
    expect(screen.queryByText(/EXPOSED/)).toBeNull();
    expect(screen.getByLabelText(/Include Trim in Living area/)).toBeDisabled();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Rattan stem" } });
    fireEvent.click(screen.getByRole("button", { name: "Request missing item" }));
    expect(onRequest).toHaveBeenCalledWith(expect.objectContaining({ roomId: room.id, query: "Rattan stem", description: "Rattan stem" }));
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Add items" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Main Basket" }), { target: { value: "ceiling" } });
    fireEvent.click(screen.getByRole("button", { name: "Request missing item" }));
    expect(onRequest).toHaveBeenLastCalledWith(expect.objectContaining({ roomId: room.id, category: "Ceiling" }));
  });

  it("keeps an unpriced request across a draft save and a conflict, reusing its retry key", async () => {
    const bodies: unknown[] = [];
    server.use(salesReviews([]), http.post(`${endpoint}/estimates/estimate/requests`, async ({ request: call }) => {
      bodies.push(await call.json());
      if (bodies.length === 1) return HttpResponse.json({ error: { code: "CONFLICT", message: "Conflict" } }, { status: 409 });
      return HttpResponse.json({ data: request });
    }));
    const client = new QueryClient();
    const content = (unsaved: boolean) => <QueryClientProvider client={client}>
      <Sales draft={{ roomId: room.id, description: "Trim", query: "Tr" }} unsaved={unsaved} />
    </QueryClientProvider>;
    const view = render(content(true));
    const send = screen.getByRole("button", { name: "Send request" });
    expect(send).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Requested work"), { target: { value: "Trim in rosewood" } });
    view.rerender(content(false));
    await waitFor(() => expect(send).toBeEnabled());
    fireEvent.click(send);
    expect(await screen.findByRole("alert")).toHaveTextContent(/changed/);
    expect(screen.getByLabelText("Requested work")).toHaveValue("Trim in rosewood");
    fireEvent.click(send);
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[0]).toEqual({ kind: "missing", expectedEstimateVersion: 4, idempotencyKey: expect.any(String),
      roomId: room.id, description: "Trim in rosewood", query: "Tr" });
    expect(bodies[1]).toEqual(bodies[0]);
    await waitFor(() => expect(screen.queryByLabelText("Requested work")).toBeNull());
  });

  it("requires explicit acceptance of a returned source and preserves room and revision identity", async () => {
    const match = { ...target, revisionId: "rev", mainLineName: "Trim" };
    server.use(salesReviews([{ ...request, status: "matched", match }]));
    const onMatch = vi.fn();
    render(provider(<Sales onMatch={onMatch} />));
    const add = await screen.findByRole("button", { name: "Add Trim to Living area" });
    expect(onMatch).not.toHaveBeenCalled();
    fireEvent.click(add);
    expect(onMatch).toHaveBeenCalledWith(match, room.id);
  });

  it("does not silently move a match when the original room has been removed", async () => {
    server.use(salesReviews([{ ...request, status: "matched", match: { ...target, revisionId: "rev", mainLineName: "Trim" } }]));
    render(provider(<Sales rooms={[]} />));
    expect(await screen.findByText(/original room is unavailable/)).toBeVisible();
    expect(screen.queryByRole("button", { name: /Add Trim/ })).toBeNull();
  });

  it("reports already requested prices separately from prices that still need action", async () => {
    const reviews = { data: { items: [price], total: 1, estimateVersion: 4 }, isError: false };
    const other = { ...line, persistedId: "row2", roomId: "other", roomName: "Office" };
    const waiting = "Living area · Trim is awaiting price approval.";
    expect(priceApprovalBlocker([line], reviews, false)).toBe(waiting);
    expect(priceApprovalBlocker([line, other], reviews, false)).toBe(
      waiting + " Office · Trim needs price approval. Request it in Estimate Builder.");
    expect(priceApprovalBlocker([other, line], reviews, false)).toContain(waiting);
    expect(priceApprovalBlocker([line], reviews, true)).toContain("Save the draft");
    expect(priceApprovalBlocker([{ ...line, revisionId: "new" }], reviews, false)).toContain("needs price approval");
    expect(priceApprovalBlocker([line], { isError: true, data: undefined }, false)).toContain("Refresh reviews");
    expect(priceApprovalBlocker([line], { isError: false, data: undefined }, false)).toContain("Checking price approvals");
    server.use(salesReviews([price]));
    render(provider(<Sales withLine />));
    expect(await screen.findByText("Pending review")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Request price approval" })).toBeNull();
  });

  it("requires a current server review for the persisted row and requests by ID only", async () => {
    const approved = { ...price, status: "approved" } as const;
    expect(isTemporaryPriceApproved(line, [approved])).toBe(true);
    expect(isTemporaryPriceApproved(line, [{ ...price, status: "stale" }, approved])).toBe(false);
    expect(isTemporaryPriceApproved({ ...line, persistedId: "copy" }, [approved])).toBe(false);
    expect(isTemporaryPriceApproved({ ...line, revisionId: "new" }, [approved])).toBe(false);
    let body: unknown;
    server.use(salesReviews([{ ...price, status: "rejected", reason: "Check quantity" }]),
      http.post(`${endpoint}/estimates/estimate/requests`, async ({ request: call }) => {
        body = await call.json();
        return HttpResponse.json({ data: price });
      }));
    render(provider(<Sales withLine />));
    expect(await screen.findByText(/Check quantity/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Request price approval" }));
    await waitFor(() => expect(body).toEqual({ kind: "price", expectedEstimateVersion: 4, lineId: line.persistedId, idempotencyKey: expect.any(String) }));
  });

  it("fails closed if the loaded estimate version differs from the current server review", async () => {
    server.use(salesReviews([{ ...price, status: "approved" }], 5));
    render(provider(<Sales withLine />));
    expect(await screen.findByRole("alert")).toHaveTextContent(/version/);
    expect(screen.getByRole("button", { name: "Request price approval" })).toBeDisabled();
  });

  it("exposes evidence to the reviewer without accepting replacement prices and requires rejection reasons", async () => {
    let body: unknown;
    server.use(inbox(price), http.post(`${endpoint}/requests/request/decision`, async ({ request: call }) => {
      body = await call.json();
      return HttpResponse.json({ data: { ...price, status: "rejected" } });
    }));
    render(provider(<EstimateItemReviewInbox />));
    fireEvent.click(await screen.findByRole("button", { name: "Review" }));
    expect(screen.getByText("₹301.00")).toBeVisible();
    expect(screen.getByText("₹1.00")).toBeVisible();
    expect(screen.getByText(/Source revision rev/)).toBeVisible();
    expect(screen.getAllByRole("textbox")).toHaveLength(1);
    const reject = screen.getByRole("button", { name: "Reject price" });
    expect(reject).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Check quantity" } });
    fireEvent.click(reject);
    await waitFor(() => expect(body).toEqual({ decision: "reject", expectedVersion: 2, reason: "Check quantity", idempotencyKey: expect.any(String) }));
  });

  it("withholds decisions for a stale source", async () => {
    server.use(inbox({ ...price, status: "stale", price: undefined }));
    render(provider(<EstimateItemReviewInbox />));
    expect(await screen.findByText(/Needs fresh review/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Review" })).toBeNull();
  });

  it("keeps unmatched units out of the reviewer's catalogue choices", async () => {
    server.use(inbox({ ...request, unit: "litre" }),
      http.get("/api/v1/estimation/catalogue", () => HttpResponse.json({ data: { ...catalogue, pagination: { hasMore: false } } })));
    render(provider(<EstimateItemReviewInbox />));
    fireEvent.click(await screen.findByRole("button", { name: "Review" }));
    expect(await screen.findByText(/No eligible match found/)).toBeVisible();
    expect(screen.getByText("Return match to Sales").closest("button")).toBeDisabled();
    expect(screen.getByText("Wait for catalogue").closest("button")).toBeEnabled();
  });

  it("links an eligible catalogue item to a waiting request by source ID", async () => {
    let body: unknown;
    server.use(inbox({ ...request, status: "waiting" }),
      http.get("/api/v1/estimation/catalogue", () => HttpResponse.json({ data: { ...catalogue, pagination: { hasMore: false } } })),
      http.post(`${endpoint}/requests/request/decision`, async ({ request: call }) => {
        body = await call.json();
        return HttpResponse.json({ data: { ...request, status: "matched" } });
      }));
    render(provider(<EstimateItemReviewInbox />));
    fireEvent.click(await screen.findByRole("button", { name: "Review" }));
    await screen.findByRole("option", { name: /Trim/ });
    fireEvent.change(screen.getByRole("combobox", { name: "Eligible item" }), { target: { value: target.mainLineId } });
    fireEvent.click(screen.getByRole("button", { name: "Return match to Sales" }));
    await waitFor(() => expect(body).toEqual({ decision: "match", mainLineId: "trim", expectedVersion: 2, idempotencyKey: expect.any(String) }));
  });
});
