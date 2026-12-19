import userEvent from "@testing-library/user-event";
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { apiClient } from "../../api/client";
import { renderWithQuery } from "../../test/render";
import { ClientPublishedEstimate } from "./ClientPublishedEstimate";
import { ClientQuotationSubmittedView } from "../client/ClientQuotationSubmittedView";
import type { EstimateQueueItem } from "./estimateWorkflowApi";
import { componentPricingFixture } from "../leads/estimateComponentPricing.testFixtures";
import { toEstimateAggregatePricing } from "../../../../shared/estimation/estimateAggregatePricing";

function projectedEstimate(showLine: boolean): EstimateQueueItem {
  return {
    id: "estimate-visibility", version: 2, propertyType: "Villa", rooms: [], scopes: [],
    lineItems: [], subtotal: 350, gst: 63, total: 413, status: "sent_to_client", approvalRequired: false,
    lead: { _id: "lead-visibility", clientName: "Sample client", projectName: "Sample home", location: "Pune" },
    publishedReview: {
      id: "round-visibility", version: 1, estimateVersion: 2, sendGeneration: 1, status: "pending",
      submittedAt: "2026-10-26T08:00:00.000Z", decidedAt: null, decisionNote: null, canDecide: true,
      snapshot: {
        clientName: "Sample client", projectName: "Sample home", location: "Pune", propertyType: "Villa",
        lineItems: showLine ? [{ id: "visible-line", source: "configuration", catalogueId: "paint", mainBasketId: "painting",
          mainBasketName: "Painting", subBasketId: "wall", subBasketName: "Wall finishes", mainLineName: "Wall painting",
          roomName: "Living room", specification: null, unit: "sq ft", rate: 100, ratePaise: 10000,
          quantity: 1, included: true, amount: 100, amountPaise: 10000 }] : [],
        subtotal: 350, gst: 63, total: 413, subtotalPaise: 35000, gstPaise: 6300, totalPaise: 41300
      }
    }
  };
}

function estimateWithRequestedChange(kind: "add" | "edit"): EstimateQueueItem {
  const estimate = projectedEstimate(true);
  const review = estimate.publishedReview!;
  const earlierItem = review.snapshot.lineItems[0]!;
  const requestedItem = { ...earlierItem, id: "requested-line", roomName: "Bedroom" };
  estimate.preApprovedReview = {
    reviewRoundId: "approved-pre-round", estimateVersion: 1,
    snapshot: { ...review.snapshot, lineItems: [{ ...earlierItem, quantity: 2 }] }
  };
  estimate.changesFromPre = {
    addedLineIds: ["requested-line"], removedLineIds: [], changedLineIds: ["visible-line"],
    scopeChanged: false, noChanges: false, beforeTotal: 413, afterTotal: 413
  };
  Object.assign(review, {
    workflowVersion: 3, phase: "post", requirementsVersion: 1, requestedItemChange: { lineId: "requested-line", kind },
    snapshot: { ...review.snapshot, lineItems: [earlierItem, requestedItem] }
  });
  return {
    ...estimate, quotationApprovalState: "revision_pending_client", currentQuotationApproved: false,
    requiresClientReapproval: true, quotationApprovalSource: null, currentQuotationApproval: null,
    changeRequest: { recipientRole: "designer", status: "available", note: null },
    estimation: {
      workflowVersion: 3, phase: "post", status: "sent_to_client", requirementsVersion: 1, editClosedAt: null,
      preApproval: null, finalApproval: null, designScopeRevision: 1, approvedDesignScopeRevision: null,
      pendingReviewRoundId: review.id, preparationSnapshotId: null
    }
  };
}

describe("Client Add/Edit review highlight", () => {
  it.each([
    { kind: "add", summaryLayout: true, label: "Added for approval" },
    { kind: "edit", summaryLayout: false, label: "Edited for approval" }
  ] as const)("marks only the requested $kind row when summary layout is $summaryLayout", ({ kind, summaryLayout, label }) => {
    const { container } = renderWithQuery(<ClientPublishedEstimate estimate={estimateWithRequestedChange(kind)} summaryLayout={summaryLayout} />);
    const callout = screen.getByRole("note", { name: "Item awaiting your approval" });
    expect(callout).toHaveTextContent(label);
    expect(callout).toHaveTextContent("Wall painting · Bedroom");

    const submitted = within(container.querySelector<HTMLElement>(".client-commercial-review > .client-commercial-details")!);
    const requestedRow = submitted.getByText(label).closest(".client-commercial-line");
    const earlierRow = submitted.getByText("Wall finishes · Living room").closest(".client-commercial-line");
    expect(requestedRow).toHaveClass("client-commercial-line--requested");
    expect(requestedRow).toHaveTextContent("Wall finishes · Bedroom");
    expect(earlierRow).not.toHaveClass("client-commercial-line--requested");
    expect(earlierRow).toBeVisible();
    expect(screen.getByText(/Updated: Wall painting · Living room/)).toBeVisible();
    expect(submitted.getByText("Total including GST").nextElementSibling).toHaveTextContent("₹413");
    expect(screen.getByRole("button", { name: "Approve designer-revised quotation" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Request changes" })).toBeEnabled();
  });

  it("keeps the identified item visible while a refresh temporarily blocks decisions", () => {
    renderWithQuery(<ClientPublishedEstimate estimate={estimateWithRequestedChange("edit")} decisionBlocked />);
    expect(screen.getByRole("note", { name: "Item awaiting your approval" })).toHaveTextContent("Wall painting · Bedroom");
    expect(screen.queryByRole("button", { name: "Approve designer-revised quotation" })).not.toBeInTheDocument();
  });

  it.each(["hidden", "excluded", "unknown", "duplicate", "ordinary", "completed", "stale"] as const)(
    "omits the callout and row badge when the request target is %s", condition => {
      const estimate = estimateWithRequestedChange("edit");
      const review = estimate.publishedReview!;
      const target = review.snapshot.lineItems[1]!;
      if (condition === "hidden") target.clientVisible = false;
      if (condition === "excluded") target.included = false;
      if (condition === "unknown") review.requestedItemChange = { lineId: "missing-line", kind: "edit" };
      if (condition === "duplicate") review.snapshot.lineItems[0]!.id = target.id;
      if (condition === "ordinary") delete review.requestedItemChange;
      if (condition === "completed") review.status = "approved";
      if (condition === "stale") estimate.estimation!.pendingReviewRoundId = "another-round";

      const { container } = renderWithQuery(<ClientPublishedEstimate estimate={estimate} />);
      expect(screen.queryByRole("note", { name: "Item awaiting your approval" })).not.toBeInTheDocument();
      expect(container.querySelector(".client-commercial-line--requested")).not.toBeInTheDocument();
      if (condition === "hidden" || condition === "excluded") expect(screen.queryByText("Wall finishes · Bedroom")).not.toBeInTheDocument();
    });
});

describe("client screen visibility projection", () => {
  it("shows the recorded furniture measurement visit under Services", () => {
    const estimate = projectedEstimate(false);
    const snapshot = estimate.publishedReview!.snapshot;
    snapshot.lineItems = [{
      id: "lisno-furniture-measurement-visit", source: "legacy", catalogueId: "lisno-furniture-measurement-visit",
      roomName: "Services", specification: "Lisno furniture measurement visit", unit: "visit",
      quantity: 1, rate: 3_000, included: true, amount: 3_000,
      amountPaise: 300_000, taxInclusiveRatePaise: 354_000, taxInclusiveAmountPaise: 354_000
    }];
    Object.assign(snapshot, { subtotal: 3_000, gst: 540, total: 3_540, subtotalPaise: 300_000, gstPaise: 54_000, totalPaise: 354_000 });
    renderWithQuery(<ClientPublishedEstimate estimate={estimate} />);
    expect(screen.getByText("Lisno furniture measurement visit")).toBeVisible();
    expect(screen.getByText("1 visit × ₹3,540")).toBeVisible();
  });

  it.each(["approved", "pending"] as const)("shows the server-adjusted estimate and preserves the %s submission document", async status => {
    const estimate = projectedEstimate(true);
    const review = estimate.publishedReview!;
    review.status = status;
    estimate.currentFurnitureVisitQuote = {
      sourceReviewRoundId: status === "approved" ? review.id : "previously-approved-round",
      estimateVersion: review.estimateVersion,
      snapshot: {
        ...review.snapshot,
        lineItems: [...review.snapshot.lineItems, {
          id: "lisno-furniture-measurement-visit", source: "legacy", catalogueId: "lisno-furniture-measurement-visit",
          roomName: "Services", specification: "Lisno furniture measurement visit", unit: "visit",
          quantity: 1, rate: 3_000, included: true, amount: 3_000, amountPaise: 300_000,
          taxInclusiveRatePaise: 354_000, taxInclusiveAmountPaise: 354_000
        }],
        subtotal: 3_350, gst: 603, total: 3_953, subtotalPaise: 335_000, gstPaise: 60_300, totalPaise: 395_300
      }
    };
    const pdf = vi.spyOn(apiClient, "getBlob").mockRejectedValue(new Error("Test PDF"));
    try {
      renderWithQuery(<ClientPublishedEstimate estimate={estimate} />);
      const current = status === "approved" ? screen.getByRole("region", { name: "Submitted estimate" })
        : screen.getByRole("region", { name: "Current estimate including furniture visit" });
      const user = userEvent.setup();
      expect(within(current).getByText("Lisno furniture measurement visit")).toBeVisible();
      expect(within(current).getByText("₹3,953")).toBeVisible();
      if (status === "pending") expect(screen.getByText("₹413")).toBeVisible();
      await user.click(within(current).getByRole("button", { name: status === "approved" ? "View quotation" : "View current quotation" }));
      await waitFor(() => expect(pdf).toHaveBeenCalledWith("/client/estimates/estimate-visibility/pdf", expect.anything()));
      await user.keyboard("{Escape}");
      await user.click(screen.getByRole("button", { name: status === "approved" ? "View original approved quotation" : "View quotation" }));
      await waitFor(() => expect(pdf).toHaveBeenCalledWith("/client/estimates/estimate-visibility/pdf?roundId=round-visibility", expect.anything()));
    } finally { pdf.mockRestore(); }
  });

  it("renders the frozen gross rate and allocated line amount in client approval", () => {
    const estimate = projectedEstimate(true);
    Object.assign(estimate.publishedReview!.snapshot.lineItems[0]!, {
      taxInclusiveRatePaise: 11800, taxInclusiveAmountPaise: 11801
    });
    renderWithQuery(<ClientPublishedEstimate estimate={estimate} />);
    expect(screen.getByText("Item amounts and section subtotals include GST.")).toBeVisible();
    expect(screen.getByText("1 sq ft × ₹118")).toBeVisible();
    expect(screen.getAllByText("₹118.01")).toHaveLength(2);
  });

  it("displays the immutable aggregate price without stale component details or a missing-rate warning", () => {
    const estimate = projectedEstimate(true);
    const evidence = componentPricingFixture("paint");
    Object.assign(estimate.publishedReview!.snapshot.lineItems[0]!, { mainLineId: "paint", pricingMode: "in_house", modeTier: "signature",
      rateSource: "configuration", pricingBasis: evidence.formulaVersion, aggregatePricing: toEstimateAggregatePricing(evidence), componentPricing: evidence,
      rate: null, ratePaise: null, quantity: 2, amount: 783.33, amountPaise: 78333 });
    renderWithQuery(<ClientPublishedEstimate estimate={estimate} />);
    expect(screen.getByText("Price including margin")).toBeVisible();
    expect(screen.getByText("2 sq ft · ₹783.33")).toBeVisible();
    expect(screen.queryByText(/Rate unavailable|Component selling amounts|Finishes/)).not.toBeInTheDocument();
  });

  it("includes saved GST and rounding in the single submitted total without changing line amounts", () => {
    const estimate = projectedEstimate(true);
    Object.assign(estimate.publishedReview!.snapshot, { subtotal: 86.64, subtotalPaise: 8664, gst: 15.6, gstPaise: 1560,
      total: 102, totalPaise: 10200, roundOffPaise: -24 });
    renderWithQuery(<ClientQuotationSubmittedView estimate={estimate} workspace={false} canDecide={false}
      refreshing={false} onEdit={() => {}} onRefresh={async () => true} />);
    expect(screen.getByText("Submitted total including GST").nextElementSibling).toHaveTextContent("₹102.00");
    expect(screen.getByText("Total payable inclusive of all charges").nextElementSibling).toHaveTextContent("₹102.00");
    const summary = screen.getByRole("region", { name: "Price summary" });
    expect(within(summary).getByText("GST (18%)").nextElementSibling).toHaveTextContent("₹15.60");
    expect(within(summary).getByText("Round off").nextElementSibling).toHaveTextContent("−₹0.24");
    expect(summary.querySelectorAll("dd")).toHaveLength(4);
    expect(screen.getByText("Rate").nextElementSibling).toHaveTextContent("₹100.00");
  });
  it.each([undefined, 48])("preserves published totals and only displays recorded round off (%s)", roundOffPaise => {
    const estimate = projectedEstimate(true);
    Object.assign(estimate.publishedReview!.snapshot, {
      subtotal: 86.88, subtotalPaise: 8688, gst: 15.64, gstPaise: 1564,
      total: roundOffPaise === undefined ? 102.52 : 103,
      totalPaise: roundOffPaise === undefined ? 10252 : 10300,
      ...(roundOffPaise === undefined ? {} : { roundOffPaise })
    });
    renderWithQuery(<ClientPublishedEstimate estimate={estimate} />);
    expect(screen.getByText(roundOffPaise === undefined ? "₹102.52" : "₹103")).toBeVisible();
    expect(screen.getByText("₹15.64")).toBeVisible();
    expect(screen.getByText("1 sq ft × ₹100")).toBeVisible();
    if (roundOffPaise === undefined) expect(screen.queryByText("Round off")).not.toBeInTheDocument();
    else expect(screen.getByText("+₹0.48")).toBeVisible();
  });
  it("displays a frozen component amount with no rate and does not use working values", () => {
    const estimate = projectedEstimate(true);
    const line = estimate.publishedReview!.snapshot.lineItems[0]!;
    Object.assign(line, { pricingMode: "in_house", rateSource: "configuration", pricingBasis: "in_house_components_v1",
      rate: null, ratePaise: null, quantity: 2, amount: 783.33, amountPaise: 78333, componentPricing: componentPricingFixture() });
    estimate.lineItems = [{ ...line, rate: 5, ratePaise: 500, amount: 10, amountPaise: 1000 }] as EstimateQueueItem["lineItems"];
    renderWithQuery(<ClientPublishedEstimate estimate={estimate} />);
    expect(screen.getByText("2 sq ft × Calculated from components")).toBeVisible();
    expect(screen.getByText("Component selling amounts for Wall painting · ₹783.33 before GST")).toBeVisible();
    expect(screen.queryByText(/Rate unavailable/)).not.toBeInTheDocument();
  });

  it("labels the frozen tier without repricing from the working estimate", () => {
    const estimate = projectedEstimate(true);
    estimate.publishedReview!.snapshot.lineItems[0]!.modeTier = "premium";
    estimate.lineItems = [{ ...estimate.publishedReview!.snapshot.lineItems[0]!, modeTier: "functional", rate: 1, ratePaise: 100, amount: 1, amountPaise: 100 }] as EstimateQueueItem["lineItems"];
    renderWithQuery(<ClientPublishedEstimate estimate={estimate} />);
    expect(screen.getByText("Configuration tier: Premium")).toBeVisible();
    expect(screen.queryByText("Configuration tier: Functional")).not.toBeInTheDocument();
    expect(screen.getByText("1 sq ft × ₹100")).toBeVisible();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  });

  it("keeps the published total when the server sends only part of the quotation breakdown", () => {
    renderWithQuery(<ClientPublishedEstimate estimate={projectedEstimate(true)} />);
    const review = screen.getByRole("region", { name: "Submitted estimate" });
    expect(within(review).getByText("Wall painting")).toBeVisible();
    expect(within(review).getByText("1 item shown · GST included")).toBeVisible();
    expect(within(review).getByText("₹350")).toBeVisible();
    expect(within(review).getByText("₹413")).toBeVisible();
    expect(within(review).getByRole("button", { name: "Approve estimate" })).toBeEnabled();
  });

  it("keeps totals and approval available when every line is omitted from the screen", () => {
    renderWithQuery(<ClientPublishedEstimate estimate={projectedEstimate(false)} />);
    expect(screen.getByText("No item details are available for this quotation.")).toBeVisible();
    expect(screen.getByText("GST included")).toBeVisible();
    expect(screen.queryByText(/0 items/)).not.toBeInTheDocument();
    expect(screen.getByText("₹350")).toBeVisible();
    expect(screen.getByText("₹413")).toBeVisible();
    expect(screen.getByRole("button", { name: "Approve estimate" })).toBeEnabled();
  });
});

it("distinguishes the v3 quotation approval from the later drawing approval", () => {
  const estimate = projectedEstimate(true);
  estimate.workflowVersion = 3;
  estimate.publishedReview = { ...estimate.publishedReview!, workflowVersion: 3, phase: "post", status: "approved", canDecide: false };
  estimate.preApprovedReview = { reviewRoundId: "initial-round", estimateVersion: 1, snapshot: estimate.publishedReview.snapshot };
  estimate.changesFromPre = { addedLineIds: [], removedLineIds: [], changedLineIds: [], scopeChanged: false, noChanges: true, beforeTotal: 413, afterTotal: 413 };
  renderWithQuery(<ClientPublishedEstimate estimate={estimate} />);
  expect(screen.getByText("Post-design approval: Designer-revised quotation")).toBeVisible();
  expect(screen.getByText("Your revised quotation approval is recorded. Design work can continue.")).toBeVisible();
  expect(screen.queryByText(/Design and procurement preparation can continue/)).not.toBeInTheDocument();
});

it("explains v2 final approval without making initial payment a release prerequisite", () => {
  const estimate = projectedEstimate(true);
  estimate.workflowVersion = 2;
  estimate.publishedReview = { ...estimate.publishedReview!, workflowVersion: 2, phase: "post", status: "approved", canDecide: false };
  renderWithQuery(<ClientPublishedEstimate estimate={estimate} />);
  expect(screen.getByText(/Your final approval is recorded for this estimate version/)).toHaveTextContent("Work orders can be issued after design approval and the required procurement checks.");
  expect(screen.getByText(/Your final approval is recorded for this estimate version/)).toHaveTextContent("Initial payment confirmation is optional for release.");
  expect(screen.queryByText(/confirm the initial payment before issuing/)).not.toBeInTheDocument();
});

it("explains that initial approval remains current until a material revision", () => {
  const estimate = projectedEstimate(true);
  estimate.workflowVersion = 3;
  estimate.status = "client_approved";
  estimate.publishedReview = { ...estimate.publishedReview!, workflowVersion: 3, phase: "pre", status: "approved", canDecide: false };
  renderWithQuery(<ClientPublishedEstimate estimate={estimate} />);
  expect(screen.getByText(/Your approval remains current while the quotation is unchanged/)).toBeVisible();
  expect(screen.queryByText(/before design tasks begin/)).not.toBeInTheDocument();
});

it("does not expose a post-quotation decision while the unchanged initial approval is current", () => {
  const estimate = projectedEstimate(true);
  estimate.workflowVersion = 3;
  estimate.publishedReview = { ...estimate.publishedReview!, workflowVersion: 3, phase: "post" };
  estimate.preApprovedReview = { reviewRoundId: "initial-round", estimateVersion: 1, snapshot: estimate.publishedReview.snapshot };
  estimate.changesFromPre = { addedLineIds: ["visible-line"], removedLineIds: [], changedLineIds: [], scopeChanged: false, noChanges: false, beforeTotal: 300, afterTotal: 413 };
  estimate.quotationApprovalState = "initial_current";
  estimate.currentQuotationApproved = true;
  estimate.requiresClientReapproval = false;
  estimate.quotationApprovalSource = "initial_unchanged";
  estimate.currentQuotationApproval = { kind: "initial_unchanged", reviewRoundId: "initial-round", estimateVersion: 1, approvedAt: "2026-11-04T08:00:00.000Z" };
  renderWithQuery(<ClientPublishedEstimate estimate={estimate} />);
  expect(screen.getByText("Review status unavailable")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Approve designer-revised quotation" })).not.toBeInTheDocument();
});

it("displays recorded dimensions from the frozen snapshot without adopting working measurements", () => {
  const estimate = projectedEstimate(true);
  Object.assign(estimate.publishedReview!.snapshot.lineItems[0]!, { dimensionsMandatory: true, dimensions: { length: "2", width: "3", height: "4" },
    dimensionRule: { formula: "length_width", inputUnit: "ft", quantityUnit: "sq_ft", uomId: "unit", decimalScale: 2 } });
  estimate.lineItems = [{ ...estimate.publishedReview!.snapshot.lineItems[0]!, dimensions: { length: "9", width: "9", height: "9" } }] as EstimateQueueItem["lineItems"];
  renderWithQuery(<ClientPublishedEstimate estimate={estimate} />);
  expect(screen.getByText("Dimensions: 2 × 3 × 4 ft (L × W × H) · Quantity = L × W")).toBeVisible();
  expect(screen.queryByText(/9 × 9 × 9/)).not.toBeInTheDocument();
});

function splitEstimate(otherWorkPayablePaise = 29500): EstimateQueueItem {
  const estimate = projectedEstimate(true);
  const snapshot = estimate.publishedReview!.snapshot;
  const subtotalPaise = 10000 + (otherWorkPayablePaise ? 25000 : 0);
  Object.assign(snapshot, {
    subtotalPaise, gstPaise: subtotalPaise * 0.18, totalPaise: subtotalPaise * 1.18,
    subtotal: subtotalPaise / 100, gst: subtotalPaise * 0.18 / 100, total: subtotalPaise * 1.18 / 100,
    pmcPaymentSummary: { version: 1, vendorPayablePaise: 11800, lisnoPayablePaise: 2950,
      pmcTotalPayablePaise: 14750, otherWorkPayablePaise, roundOffPaise: 0,
      customerTotalPayablePaise: 14750 + otherWorkPayablePaise, nonPmcMilestoneBasisPaise: otherWorkPayablePaise }
  });
  Object.assign(snapshot.lineItems[0]!, { pricingMode: "pmc", pmcVendorPayable: true,
    pmcPaymentSplit: { version: 1, marginBps: 2000, vendorAmountPaise: 10000, lisnoAmountPaise: 2500,
      estimatedValuePaise: 12500, vendorPayablePaise: 11800, lisnoPayablePaise: 2950,
      totalPayablePaise: 14750, taxBasis: { subtotalPaise, gstPaise: subtotalPaise * 0.18 } } });
  return estimate;
}

it.each([0, 29500])("shows the frozen PMC obligation and recipients in approval confirmation, other work %s", async otherWork => {
  const estimate = splitEstimate(otherWork);
  renderWithQuery(<ClientPublishedEstimate estimate={estimate} />);
  expect(screen.getByText("PMC payable to Lisno").nextElementSibling).toHaveTextContent("₹29.5");
  expect(screen.getByText("PMC payable to vendors").nextElementSibling).toHaveTextContent("₹118");
  expect(screen.getByText("Payable to Lisno · 20% of estimated value before tax").nextElementSibling).toHaveTextContent("₹29.5");
  expect(screen.getByText("Total including GST").nextElementSibling).toHaveTextContent(otherWork ? "₹442.5" : "₹147.5");
  await userEvent.click(screen.getByRole("button", { name: "Approve estimate" }));
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByText("Total including GST").nextElementSibling).toHaveTextContent(otherWork ? "₹442.5" : "₹147.5");
  expect(dialog.getByText("PMC payable to Lisno").nextElementSibling).toHaveTextContent("₹29.5");
  expect(dialog.getByRole("button", { name: "Confirm approval" })).toBeEnabled();
});

it("retains the authorized total including PMC charges when all item details are hidden", () => {
  const estimate = splitEstimate();
  estimate.publishedReview!.snapshot.lineItems = [];
  renderWithQuery(<ClientQuotationSubmittedView estimate={estimate} workspace={false} canDecide refreshing={false}
    onEdit={() => {}} onRefresh={async () => true} />);
  expect(screen.getByText("Submitted total including GST").nextElementSibling).toHaveTextContent("₹442.50");
  expect(screen.getByText("Total payable inclusive of all charges").nextElementSibling).toHaveTextContent("₹442.50");
  const summary = screen.getByRole("region", { name: "Price summary" });
  expect(within(summary).queryByText(/PMC payable to/)).not.toBeInTheDocument();
  expect(summary.querySelectorAll("dd")).toHaveLength(1);
  expect(screen.queryByText("Wall painting")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Approve quotation" })).toBeEnabled();
});

it.each(["malformed-summary", "missing-summary", "missing-split"])("does not approve a vendor-only fallback for %s", condition => {
  const estimate = splitEstimate();
  const snapshot = estimate.publishedReview!.snapshot;
  if (condition === "malformed-summary") snapshot.pmcPaymentSummary!.customerTotalPayablePaise = 1;
  if (condition === "missing-summary") delete snapshot.pmcPaymentSummary;
  if (condition === "missing-split") delete snapshot.lineItems[0]!.pmcPaymentSplit;
  renderWithQuery(<ClientPublishedEstimate estimate={estimate} />);
  expect(screen.getByText("Total including GST").nextElementSibling).toHaveTextContent("Estimate unavailable");
  expect(screen.queryByRole("button", { name: "Approve estimate" })).not.toBeInTheDocument();
});

it("keeps a legacy approved amount separate from a later split-bearing revision", () => {
  const estimate = splitEstimate();
  estimate.publishedReview!.phase = "post";
  estimate.preApprovedReview = { reviewRoundId: "historic-round", estimateVersion: 1, snapshot: projectedEstimate(false).publishedReview!.snapshot };
  estimate.changesFromPre = { addedLineIds: [], removedLineIds: [], changedLineIds: ["visible-line"], scopeChanged: false, noChanges: false, beforeTotal: 413, afterTotal: 442.5 };
  renderWithQuery(<ClientPublishedEstimate estimate={estimate} />);
  expect(screen.getByText("Pre-estimate ₹413 · Final submitted estimate ₹442.5")).toBeVisible();
  expect(within(screen.getByLabelText("Changes from pre-estimate")).getByText("₹413")).toBeInTheDocument();
});

it("shows separate vendor prices and charges only the two saved Lisno fees in the quotation and approval", async () => {
  const estimate = projectedEstimate(true);
  const snapshot = estimate.publishedReview!.snapshot;
  const original = snapshot.lineItems[0]!;
  const taxBasis = { subtotalPaise: 3500, gstPaise: 630 };
  snapshot.lineItems = [1500, 2000].map((fee, index) => ({
    ...original, id: `line-${index}`, catalogueId: `catalogue-${index}`, pricingMode: "pmc", pmcVendorPayable: true,
    mainLineName: index === 0 ? "Ceiling" : "Custom trim", rate: fee / 100, amount: fee / 100,
    ratePaise: fee, amountPaise: fee,
    pmcPaymentSplit: { version: 2, marginBps: fee, vendorAmountPaise: 10000, vendorPayablePaise: 10000,
      lisnoAmountPaise: fee, lisnoPayablePaise: fee * 118 / 100, estimatedValuePaise: 10000 + fee,
      totalPayablePaise: 10000 + fee * 118 / 100, taxBasis }
  }));
  Object.assign(snapshot, taxBasis, { subtotal: 35, gst: 6.3, total: 41, totalPaise: 4100, roundOffPaise: -30,
    pmcPaymentSummary: { version: 2, vendorPayablePaise: 20000, lisnoPayablePaise: 4130, pmcTotalPayablePaise: 24130,
      customerTotalPayablePaise: 24100, otherWorkPayablePaise: 0, roundOffPaise: -30, nonPmcMilestoneBasisPaise: 0 } });

  renderWithQuery(<ClientPublishedEstimate estimate={estimate} />);
  const items = screen.getAllByRole("definition").filter(el => el.previousElementSibling?.textContent === "PMC Maximum");
  expect(items.map(el => el.textContent)).toEqual(["15%", "20%"]);
  const summary = within(screen.getByLabelText("PMC payment breakdown"));
  expect(summary.getByText("Tentative vendor price (no GST)").nextElementSibling).toHaveTextContent("₹200");
  expect(screen.getByText("Subtotal before GST").nextElementSibling).toHaveTextContent("₹35");
  expect(screen.getByText("Total including GST").nextElementSibling).toHaveTextContent(/^₹41$/);
  await userEvent.click(screen.getByRole("button", { name: "Approve estimate" }));
  expect(within(screen.getByRole("dialog")).getByText("Total including GST").nextElementSibling).toHaveTextContent(/^₹41$/);
});


it.each([true, false])("celebrates only a confirmed estimate approval, success=%s", async success => {
  const estimate = projectedEstimate(true);
  const post = vi.spyOn(apiClient, "post");
  if (success) post.mockResolvedValue(estimate);
  else post.mockRejectedValue(new Error("Approval unavailable"));
  renderWithQuery(<ClientPublishedEstimate estimate={estimate} />);
  const user = userEvent.setup();
  expect(screen.queryByRole("button", { name: "Dismiss Estimate approved" })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Approve estimate" }));
  await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
  expect(post).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Approve estimate" }));
  await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Confirm approval" }));
  await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
  if (success) expect(await screen.findByRole("button", { name: "Dismiss Estimate approved" })).toBeVisible();
  else {
    await screen.findByText("Your decision could not be saved");
    expect(screen.queryByRole("button", { name: "Dismiss Estimate approved" })).not.toBeInTheDocument();
  }
});
