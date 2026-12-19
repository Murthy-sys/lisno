import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import type { EstimateProposalMetadata } from "../../../../shared/estimation/estimateProposal";
import { proposalScopeFingerprint } from "../../../../shared/estimation/estimateProposalScope";
import { server } from "../../test/server";
import { EstimateProposalTerms } from "./EstimateProposalTerms";
import type { EstimateDraft } from "./leadsApi";

const preview: EstimateProposalMetadata = {
  templateVersion: "lisno-proposal-v2", defaultsVersion: 2, reference: "one", signatoryName: "Sales", preparedBy: "Sales",
  issuedAt: "2026-12-01T19:00:00.000Z", validUntil: "2026-12-17",
  terms: {
    designApplicable: false, executionApplicable: true, designWorkingDays: null, executionWorkingDays: null,
    paymentDueWorkingDays: 3, validityDays: 15,
    paymentStages: [1000, 4000, 2500, 2000, 500].map((basisPoints, index) => ({
      id: String(index), title: index === 0 ? "Booking" : "Stage " + index, trigger: "Agreed work", description: "Approved", basisPoints
    })),
    clauses: [], workflow: [], exclusions: [], materials: [], changeReasons: [],
    company: { name: "Lisno", phone: "", email: "", website: "", social: "", studioAddress: "" }
  }
};
const estimate: EstimateDraft = {
  id: "one", version: 3, propertyType: "2BHK", rooms: [], scopes: [], subtotal: 204927.48,
  gst: 36886.95, total: 241814, totalPaise: 24181400, status: "draft", approvalRequired: false, proposalPreview: preview,
  lineItems: [{ id: "paint", source: "legacy", catalogueId: "paint", roomName: "Kitchen", specification: "Walls", unit: "sq ft",
    rate: 30, quantity: 100, included: true, amount: 3000 }]
};
function renderTerms(overrides: Partial<EstimateDraft> = {}, pricesPending = false, needsSave = false) {
  const onSaved = vi.fn();
  render(<QueryClientProvider client={new QueryClient()}>
    <EstimateProposalTerms estimate={{ ...estimate, ...overrides }} editable needsSave={needsSave} pricesPending={pricesPending} onSaved={onSaved} />
  </QueryClientProvider>);
  return onSaved;
}

describe("Sales proposal terms", () => {
  it("uses India calendar dates, current applicable phases and the exact server total", () => {
    renderTerms();
    expect(screen.getByText(/Provisional issue date 2 Dec 2026.*17 Dec 2026.*15 calendar days/)).toBeVisible();
    expect(screen.getByText("To be confirmed after scope review")).toBeVisible();
    expect(screen.queryByText("Design", { selector: "dt" })).toBeNull();
    expect(screen.getByText("Booking · 10% · ₹24,181.40")).toBeInTheDocument();
    expect(screen.queryByText("Materials")).toBeNull();
  });

  it("ignores outdated work categories and confirms only applicable durations on the current saved scope", async () => {
    let payload: { confirmation: NonNullable<EstimateDraft["proposalScope"]> };
    server.use(http.put("/api/v1/estimates/one/proposal-scope", async ({ request }) => {
      payload = await request.json() as typeof payload;
      return HttpResponse.json({ data: { version: 4, confirmation: payload.confirmation } });
    }));
    const onSaved = renderTerms({ proposalScope: { categories: ["carpentry"], scopeFingerprint: "old", executionWorkingDays: 60 } });
    expect(screen.getByLabelText("Carpentry")).not.toBeChecked();
    fireEvent.click(screen.getByLabelText("Painting"));
    const duration = screen.getByLabelText("Execution working days");
    expect(duration).toHaveValue(null);
    fireEvent.change(duration, { target: { value: "12.5" } });
    expect(screen.getByText("Confirm scope and schedule").closest("button")).toBeDisabled();
    fireEvent.change(duration, { target: { value: "12" } });
    fireEvent.click(screen.getByLabelText("Design"));
    fireEvent.change(screen.getByLabelText("Design working days"), { target: { value: "9" } });
    fireEvent.click(screen.getByLabelText("Design"));
    fireEvent.click(screen.getByText("Confirm scope and schedule"));
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(onSaved).toHaveBeenCalledWith(3, { version: 4, confirmation: payload!.confirmation });
    expect(payload!).toEqual({ expectedVersion: 3, confirmation: {
      categories: ["painting"], scopeFingerprint: proposalScopeFingerprint(estimate.lineItems), designWorkingDays: null, executionWorkingDays: 12
    } });
  });

  it("keeps a confirmation locked when Sales returns to Proposal during a save", async () => {
    let finish!: () => void;
    const pending = new Promise<void>(resolve => { finish = resolve; });
    const onSaved = vi.fn();
    server.use(http.put("/api/v1/estimates/one/proposal-scope", async () => {
      await pending;
      return HttpResponse.json({ data: { version: 4, confirmation: {} } });
    }));
    const client = new QueryClient();
    const content = (open: boolean) => <QueryClientProvider client={client}>
      {open && <EstimateProposalTerms estimate={estimate} editable needsSave={false} onSaved={onSaved} />}
    </QueryClientProvider>;
    const view = render(content(true));
    fireEvent.click(screen.getByLabelText("Painting"));
    fireEvent.click(screen.getByText("Confirm scope and schedule"));
    view.rerender(content(false));
    view.rerender(content(true));
    try {
      expect(screen.getByLabelText("Painting")).toBeDisabled();
    } finally {
      finish();
    }
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    await waitFor(() => expect(screen.getByLabelText("Painting")).toBeEnabled());
  });

  it("keeps PMC recipient amounts separate and excludes pure PMC from payment stages", () => {
    renderTerms({ pmcPaymentSummary: { version: 2, vendorPayablePaise: 120000, lisnoPayablePaise: 20000,
      pmcTotalPayablePaise: 140000, customerTotalPayablePaise: 140000, nonPmcMilestoneBasisPaise: 0, roundOffPaise: 0, otherWorkPayablePaise: 0 } });
    expect(screen.getByText("₹1,200.00")).toBeVisible();
    expect(screen.getByText("₹200.00")).toBeVisible();
    expect(screen.queryByText(/Booking/)).toBeNull();
  });

  it("suppresses incomplete candidate payment amounts", () => {
    renderTerms({}, true);
    expect(screen.getByText(/Payment amounts are incomplete/)).toBeVisible();
    expect(screen.queryByText(/₹/)).toBeNull();
  });

  it("withholds outdated terms while edits remain unsaved", () => {
    renderTerms({}, false, true);
    expect(screen.getByText(/Save the current estimate/)).toBeVisible();
    expect(screen.queryByText(/Valid until/)).toBeNull();
  });

  it("keeps issued dates fixed without offering edits", () => {
    renderTerms({ status: "sent_to_client" });
    expect(screen.getByText(/Issued 2 Dec 2026.*17 Dec 2026/)).toBeVisible();
    expect(screen.queryByRole("form")).toBeNull();
  });
});
