import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";

import { renderWithQuery } from "../../test/render";
import { server } from "../../test/server";
import { VendorBoqPublicPage } from "./VendorBoqPublicPage";
import { captureVendorBoqTokenBeforeRouterMount } from "./vendorBoqTokenVault";

const token = "A".repeat(43);

describe("public vendor BOQ", () => {
  it("removes the bearer fragment and submits only complete vendor prices", async () => {
    const inspections: unknown[] = []; const submissions: unknown[] = [];
    window.history.replaceState(null, "", `/vendor-boq#token=${token}`);
    captureVendorBoqTokenBeforeRouterMount();
    expect(window.location.hash).toBe("");
    server.use(
      http.post("/api/v1/vendor-boq/inspect", async ({ request }) => { inspections.push(await request.json()); return HttpResponse.json({ data: {
        projectName: "Aurora Villa", basketName: "Painting", expiresAt: "2099-01-01T00:00:00Z",
        lines: [{ id: "boq-line-one", description: "Primer coat", quantityMilliUnits: 2000, approvedQuantity: "2", approvedUnit: "Rft", approvedQuoteAmountPaise: 30_000, uomCode: "sq-ft" }]
      } }); }),
      http.post("/api/v1/vendor-boq/submit", async ({ request }) => { submissions.push(await request.json()); return HttpResponse.json({ data: { bidId: "bid-one", submittedAt: "2026-10-05T00:00:00Z", totals: { netPaise: 24000, gstPaise: 4320, totalPaise: 28320 } } }); })
    );
    const user = userEvent.setup(); const view = renderWithQuery(<VendorBoqPublicPage />);
    expect(await screen.findByRole("heading", { name: "Primer coat" })).toBeVisible();
    expect(inspections).toEqual([{ token }]);
    expect(screen.getByText("Our quoted amount (before GST)")).toBeVisible();
    expect(screen.getByText("₹300.00")).toBeVisible();
    expect(screen.getByText("For approved quantity 2 Rft")).toBeVisible();
    expect(screen.queryByText(/Due 2026|Site|execution/u)).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: /Our quoted amount/u })).not.toBeInTheDocument();
    expect(screen.queryByText(/configured base|KPI/u)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Submit quotation" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter a valid unit rate");
    await user.type(screen.getByLabelText("Unit rate · ₹"), "120");
    await user.type(screen.getByLabelText("GST · %"), "18");
    const report = await axe.run(view.container, { rules: { "color-contrast": { enabled: false } } });
    expect(report.violations).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Submit quotation" }));
    await waitFor(() => expect(submissions).toHaveLength(1));
    expect(submissions[0]).toMatchObject({ token, lines: [{ boqLineId: "boq-line-one", unitPricePaise: 12000, gstBasisPoints: 1800 }] });
    expect(await screen.findByRole("heading", { name: "Quotation submitted" })).toBeVisible();
    expect(screen.getByText(/₹283.2/u)).toBeVisible();
  });

  it("shows the frozen bidding reference instead of the customer amount or private breakdown", async () => {
    window.history.replaceState(null, "", `/vendor-boq#token=${token}`);
    captureVendorBoqTokenBeforeRouterMount();
    server.use(http.post("/api/v1/vendor-boq/inspect", () => HttpResponse.json({ data: {
      projectName: "Example", basketName: "Painting", expiresAt: "2099-01-01T00:00:00Z",
      lines: [{ id: "line", description: "False ceiling painting", quantityMilliUnits: 1500000, approvedQuantity: "1500",
        approvedUnit: "sq-ft", approvedQuoteAmountPaise: 60000000, uomCode: "sq-ft",
        biddingReference: { version: 1, mode: "in_house", unitRatePaise: 8000, totalPaise: 12000000, quantity: "1500", uomCode: "sq-ft", currency: "INR",
          provenance: { revisionId: "private-revision", components: [{ kind: "labour", baseRatePaise: 3000 }] } } }]
    } })));
    renderWithQuery(<VendorBoqPublicPage />);
    expect(await screen.findByText("Bidding reference total")).toBeVisible();
    expect(screen.getByText("₹1,20,000.00")).toBeVisible();
    expect(screen.getByText("₹80.00 / sq-ft")).toBeVisible();
    expect(screen.queryByText("Our quoted amount (before GST)")).not.toBeInTheDocument();
    expect(screen.queryByText("₹6,00,000.00")).not.toBeInTheDocument();
    expect(screen.queryByText(/private-revision|₹30.00/u)).not.toBeInTheDocument();
  });

  it("requires a unit rate for each material listed in a bundled quotation", async () => {
    const submissions: unknown[] = [];
    window.history.replaceState(null, "", `/vendor-boq#token=${token}`);
    captureVendorBoqTokenBeforeRouterMount();
    server.use(
      http.post("/api/v1/vendor-boq/inspect", () => HttpResponse.json({ data: {
        projectName: "Aurora Villa", basketName: "Painting", expiresAt: "2099-01-01T00:00:00Z",
        lines: [{ id: "work-line", description: "Primer coat", quantityMilliUnits: 2_000, approvedQuantity: "2", uomCode: "sq-ft",
          materialRequirements: [{ quoteKey: "primer", description: "Water-based primer", materialUnit: "litre", requiredQuantity: "1" }] }]
      } })),
      http.post("/api/v1/vendor-boq/submit", async ({ request }) => {
        submissions.push(await request.json());
        return HttpResponse.json({ data: { totals: { netPaise: 24_000, gstPaise: 0, totalPaise: 24_000 } } });
      })
    );
    const user = userEvent.setup();
    renderWithQuery(<VendorBoqPublicPage />);
    await user.type(await screen.findByLabelText("Unit rate · ₹"), "120");
    await user.type(screen.getByLabelText("GST · %"), "0");
    await user.click(screen.getByRole("button", { name: "Submit quotation" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a valid rate for Water-based primer.");
    expect(submissions).toEqual([]);
    await user.type(screen.getByLabelText("Rate for Water-based primer · ₹ / litre"), "50.25");
    await user.click(screen.getByRole("button", { name: "Submit quotation" }));
    await waitFor(() => expect(submissions).toHaveLength(1));
    expect(submissions[0]).toMatchObject({ lines: [{ boqLineId: "work-line", unitPricePaise: 12_000, gstBasisPoints: 0,
      materialQuotes: [{ key: "primer", unitPricePaise: 5_025 }] }] });
  });

  it("shows an unavailable state when the invitation has expired", async () => {
    window.history.replaceState(null, "", `/vendor-boq#token=${token}`);
    captureVendorBoqTokenBeforeRouterMount();
    server.use(http.post("/api/v1/vendor-boq/inspect", () => HttpResponse.json({ error: { code: "LINK_EXPIRED", message: "Expired" } }, { status: 410 })));
    renderWithQuery(<VendorBoqPublicPage />);
    expect(await screen.findByText(/This BOQ link is unavailable/u)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Submit quotation" })).not.toBeInTheDocument();
  });

  it("labels an older BOQ quote snapshot as unavailable without filling it from current pricing", async () => {
    window.history.replaceState(null, "", `/vendor-boq#token=${token}`);
    captureVendorBoqTokenBeforeRouterMount();
    server.use(http.post("/api/v1/vendor-boq/inspect", () => HttpResponse.json({ data: {
      projectName: "Aurora Villa", basketName: "Painting", expiresAt: "2099-01-01T00:00:00Z",
      lines: [{ id: "old-line", description: "Older primer", quantityMilliUnits: 1000, approvedQuantity: "1", approvedUnit: null, approvedQuoteAmountPaise: null,
        uomCode: "sq-ft", scopeType: "execution", targetDate: "2026-11-30", deliveryLocation: "Site" }]
    } })));
    renderWithQuery(<VendorBoqPublicPage />);
    expect(await screen.findByText("Quoted amount unavailable")).toBeVisible();
    expect(screen.getByText("For approved quantity 1 (unit unavailable)")).toBeVisible();
  });
});
