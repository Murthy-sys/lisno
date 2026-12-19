import { buildEstimatePmcPayments } from "../src/domain/estimate-pmc-payment-split.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createClientQuotationProjectionService } from "../src/services/client-quotation-projection.service.js";
import { presentClientEstimateWithVisibility } from "../src/services/estimate-client-presentation.js";
import type { EstimateClientReviewSnapshot } from "../src/domain/estimate-client-review.js";
import { proposalScopeFingerprint } from "../src/domain/estimate-proposal-scope.js";
import { createEstimateProposal } from "../src/domain/estimate-proposal.js";
import { pdfPayableAmounts } from "../src/services/estimate-pdf-pricing.js";
import { proposalGroups, proposalTotals } from "../src/services/estimate-proposal-pdf/content.js";
import * as quotationApproval from "../src/services/quotation-approval-state.service.js";

afterEach(() => vi.restoreAllMocks());

const line = (id: string, visible?: boolean) => ({
  id, source: "configuration" as const, catalogueId: id, mainLineId: id,
  roomId: "room-a", roomName: "Living room", specification: null,
  unit: "sqft", quantity: 2, rate: 125, ratePaise: 12_500, amount: 250, amountPaise: 25_000, included: true,
  mainBasketId: `basket-${id}`, subBasketId: `sub-${id}`, revisionId: `old-${id}`, uomId: "sqft",
  mainBasketName: `Basket ${id}`, subBasketName: `Sub ${id}`, mainLineName: `Item ${id}`, uomName: "Square feet",
  ...(visible === undefined ? {} : { clientVisible: visible })
});
const snapshot = (): EstimateClientReviewSnapshot => ({
  clientName: "Test Client", projectName: "Test project", location: "Test city", propertyType: "Apartment",
  lineItems: [line("shown", true), line("hidden", false), line("newly-hidden", true), line("historical")],
  selectedMainBasketIds: ["basket-shown", "basket-hidden", "basket-newly-hidden", "basket-historical"],
  subtotal: 1_000, gst: 180, total: 1_180, subtotalPaise: 100_000, gstPaise: 18_000, totalPaise: 118_000
});
function service(options: { missing?: string; malformed?: unknown; revision?: string; visible?: boolean } = {}) {
  const current = ["shown", "hidden", "newly-hidden", "historical"].filter(id => id !== options.missing).map(id => ({
    mainLineId: id, revisionId: options.revision ?? `draft-${id}`, itemVersion: 4, revisionVersion: 7,
    clientVisible: id === "newly-hidden" ? options.visible ?? false : true
  }));
  const resolve = vi.fn(async () => new Map(current.map(row => [row.mainLineId, { line: row }])));
  const readOverviews = vi.fn(async () => current.map(row => ({ mainLineId: row.mainLineId, revisionId: row.revisionId,
    payload: row.mainLineId === "historical" ? {} : { clientVisible: row.mainLineId === "shown" && Object.hasOwn(options, "malformed") ? options.malformed : row.clientVisible } })));
  return { projection: createClientQuotationProjectionService({ resolve: resolve as never, readOverviews }), resolve, readOverviews };
}

describe("client quotation current visibility", () => {
  it("preserves saved PMC recipient totals before filtering hidden rows and rejects partial evidence", async () => {
    const original = snapshot();
    const payment = buildEstimatePmcPayments(original.lineItems.map((row, index) => index < 2 ? {
      ...row, classification: "special" as const, pricingMode: "pmc" as const, rateSource: "configuration" as const,
      pmcVendorPayable: true, sourceItemVersion: 3, sourceRevisionVersion: 5,
      pmcMarginSnapshot: { pmcMarginBps: 2000, pmcMarginAmountPaise: 25000, vendorAmountPaise: 125000 }
    } : row), { subtotalPaise: 100000, gstPaise: 18000, totalPaise: 118000 });
    const source = { ...original, ...payment };
    const projected = await service().projection.project(source);
    expect(projected.snapshot.pmcPaymentSummary).toEqual(payment.pmcPaymentSummary);
    expect(projected.snapshot.pmcPaymentSummary).toMatchObject({ vendorPayablePaise: 250000, lisnoPayablePaise: 59000,
      pmcTotalPayablePaise: 309000, otherWorkPayablePaise: 59000, customerTotalPayablePaise: 368000 });
    expect(projected.snapshot.lineItems.map(row => row.id)).toEqual(["shown", "historical"]);
    expect(projected.snapshot.lineItems[0]).toMatchObject({ sourceItemVersion: 3, sourceRevisionVersion: 5,
      pmcPaymentSplit: { marginBps: 2000, vendorPayablePaise: 125000, lisnoPayablePaise: 29500, totalPayablePaise: 154500 } });
    expect(JSON.stringify(projected.snapshot)).not.toMatch(/pmcMarginSnapshot|pmcMarginAmountPaise|basket-hidden/);
    await expect(service().projection.project({ ...source, pmcPaymentSummary: undefined }))
      .rejects.toMatchObject({ code: "QUOTATION_SOURCE_UNAVAILABLE" });
    await expect(service().projection.project({ ...source, pmcPaymentSummary: { ...payment.pmcPaymentSummary, lisnoPayablePaise: 1 } }))
      .rejects.toMatchObject({ code: "QUOTATION_SOURCE_UNAVAILABLE" });
  });

  it("preserves frozen proposal terms and includes them in rendition cache identity", async () => {
    const source = snapshot();
    const proposalFor = (designWorkingDays: number) => createEstimateProposal({
      issuedAt: new Date("2026-11-02T18:45:00Z"), estimateId: "estimate-one", projectNumber: "Lisno000001",
      lineItems: source.lineItems, confirmation: { categories: ["design", "other"],
        scopeFingerprint: proposalScopeFingerprint(source.lineItems), designWorkingDays }
    });
    const proposal = proposalFor(12);
    const original = { ...source, proposal };
    const first = await service().projection.project(original);
    const changed = { ...original, proposal: proposalFor(34) };
    const second = await service().projection.project(changed);
    const legacy = await service().projection.project(snapshot());
    expect(first.snapshot.proposal).toEqual(proposal);
    expect(first.snapshot.proposal?.terms.designWorkingDays).toBe(12);
    expect(second.snapshot.proposal?.terms.designWorkingDays).toBe(34);
    expect(second.snapshot.proposal?.terms.workflow.find(row => row.id === "design")?.timing).toBe("34 working days");
    const inconsistent = { ...proposal, terms: { ...proposal.terms, designWorkingDays: 34 } };
    await expect(service().projection.project({ ...original, proposal: inconsistent }))
      .rejects.toMatchObject({ code: "QUOTATION_SOURCE_UNAVAILABLE" });
    expect(first.visibilityDigest).not.toBe(second.visibilityDigest);
    expect(first.visibilityDigest).not.toBe(legacy.visibilityDigest);
    expect(legacy.snapshot).not.toHaveProperty("proposal");
    expect(first.snapshot.lineItems.map(row => row.id)).toEqual(["shown", "historical"]);
    expect(first.snapshot.totalPaise).toBe(118_000);
  });
  it("rejects malformed explicit proposal metadata instead of silently using legacy defaults", async () => {
    await expect(service().projection.project({ ...snapshot(), proposal: { templateVersion: "unknown" } }))
      .rejects.toMatchObject({ code: "QUOTATION_SOURCE_UNAVAILABLE" });
  });
  it("intersects frozen and current visibility without repricing or modifying the approved source", async () => {
    const source = snapshot(); const before = structuredClone(source);
    const { projection } = service();
    const result = await projection.project(source);
    expect(result.snapshot.lineItems.map(row => row.id)).toEqual(["shown", "historical"]);
    expect(result.snapshot).toMatchObject({ totalPaise: 118_000, subtotalPaise: 100_000, gstPaise: 18_000,
      selectedMainBasketIds: ["basket-shown", "basket-historical"] });
    expect(JSON.stringify(result.snapshot)).not.toContain("newly-hidden");
    expect(JSON.stringify(result.snapshot)).not.toContain("basket-hidden");
    expect(source).toEqual(before);
  });
  it("does not fall back to a frozen visible line when the current source disappears", async () => {
    const result = await service({ missing: "shown" }).projection.project(snapshot());
    expect(result.snapshot.lineItems.map(row => row.id)).toEqual(["historical"]);
    expect(result.dependencies.find(row => row.mainLineId === "shown")).toMatchObject({ available: false, visible: false });
  });
  it.each([null, "false", 0, {}, []])("fails closed for malformed current visibility %j", async malformed => {
    await expect(service({ malformed }).projection.project(snapshot())).rejects.toMatchObject({ code: "QUOTATION_VISIBILITY_UNAVAILABLE" });
  });
  it("uses the current saved revision and invalidates its identity when visibility changes", async () => {
    const first = await service({ revision: "saved-draft" }).projection.project(snapshot());
    const second = await service({ revision: "saved-draft", visible: true }).projection.project(snapshot());
    expect(first.dependencies.every(row => row.revisionId === "saved-draft")).toBe(true);
    expect(first.visibilityDigest).not.toBe(second.visibilityDigest);
    expect(second.snapshot.totalPaise).toBe(first.snapshot.totalPaise);
  });
  it("preserves the true total when all displayed rows are hidden", async () => {
    const source = snapshot(); source.lineItems = source.lineItems.map(row => ({ ...row, clientVisible: false }));
    const result = await service().projection.project(source);
    expect(result.snapshot).toMatchObject({ lineItems: [], selectedMainBasketIds: [], totalPaise: 118_000 });
  });
  it("rejects inconsistent approved rupee and paise totals before producing a client copy", async () => {
    await expect(service().projection.project({ ...snapshot(), total: 1179 }))
      .rejects.toMatchObject({ code: "QUOTATION_SOURCE_UNAVAILABLE" });
  });
  it("reconciles a mixed saved revision across approval, summary and PDF inputs", async () => {
    const actor = { id: "client", name: "Client", email: "client@example.test", role: "client" as const };
    const original = snapshot();
    const totals = { subtotalPaise: 150_158, gstPaise: 27_028, totalPaise: 177_200, roundOffPaise: 14 };
    const fractionalLine = (id: string, visible?: boolean) => ({
      ...line(id, visible), pricingMode: "sub_vendor" as const, quantity: 0.03, ratePaise: 100, rate: 1, amount: 0.03, amountPaise: 3
    });
    const payments = buildEstimatePmcPayments([
      { ...line("shown"), mainLineName: "POP ceiling", pricingMode: "pmc", classification: "special", rateSource: "configuration",
        pmcVendorPayable: true as const, quantity: 100, rate: 15, ratePaise: 1500, amount: 1500, amountPaise: 150_000,
        pmcMarginSnapshot: { pmcMarginBps: 2000, pmcMarginAmountPaise: 150_000, vendorAmountPaise: 750_000 } },
      fractionalLine("hidden", false),
      { ...line("newly-hidden"), pricingMode: "pmc", classification: "special", rateSource: "configuration",
        pmcVendorPayable: true as const, quantity: 1, rate: 1.52, ratePaise: 152, amount: 1.52, amountPaise: 152,
        pmcMarginSnapshot: { pmcMarginBps: 2000, pmcMarginAmountPaise: 202, vendorAmountPaise: 1010, discountAmountPaise: 50 } },
      fractionalLine("historical")
    ], totals);
    const source = { ...original, ...totals, ...payments, subtotal: 1501.58, gst: 270.28, total: 1772 };
    const { projection } = service();
    const projected = await projection.project(source);
    const estimate = { _id: "estimate", version: 4, status: "sent_to_client", leadId: "lead", projectId: "project" };
    const round = { _id: "round", estimateId: "estimate", leadId: "lead", projectId: "project", estimateVersion: 4, version: 1,
      sendGeneration: 1, status: "pending", recipientEmailNormalized: actor.email, createdAt: new Date("2026-10-30T12:00:00Z"), estimateSnapshot: source };
    const presented = await presentClientEstimateWithVisibility(projection, actor, estimate,
      { _id: "lead", projectId: "project", clientEmail: actor.email }, round, { id: "project", clientId: actor.id });
    const pdf = { ...projected.snapshot, lineItems: [...projected.snapshot.lineItems], includedPayablesPaise: projected.includedPayablesPaise,
      id: "estimate", version: 4, status: "sent_to_client", lead: { ...original, clientEmail: actor.email } };
    const pdfLineAmounts = pdfPayableAmounts(pdf, pdf.lineItems.filter(row => row.included));
    expect(pdfLineAmounts).toEqual([177_000, 3]);
    expect(proposalGroups(pdf).flatMap(group => group.lines.map(row => row.amountPaise))).toEqual(pdfLineAmounts);
    expect(presented?.publishedReview.snapshot.lineItems.map((row: { taxInclusiveAmountPaise: number }) => row.taxInclusiveAmountPaise)).toEqual(pdfLineAmounts);
    expect(presented?.lineItems).toEqual(presented?.publishedReview.snapshot.lineItems);
    expect(presented).toMatchObject(totals);
    expect(proposalTotals(pdf)).toEqual({ subtotal: 150_158, gst: 27_028, total: 177_200, roundOff: 14 });
    expect(presented?.lineItems[0].pmcPaymentSplit).toMatchObject({ vendorPayablePaise: 750_000, lisnoPayablePaise: 177_000 });
    expect(presented?.pmcPaymentSummary).toEqual(payments.pmcPaymentSummary);
    expect(payments.lineItems[2]?.pmcPaymentSplit).toMatchObject({ discountAmountPaise: 50, lisnoPayablePaise: 179 });
  });
  it("does not expose hidden IDs through current/pre-approved review differences", async () => {
    // This unit exercises visibility; approval persistence has its own replica-set suite.
    vi.spyOn(quotationApproval, "resolveCurrentQuotationApproval").mockResolvedValueOnce({
      quotationApprovalState: "revision_pending_client", currentQuotationApproved: false,
      requiresClientReapproval: true, quotationApprovalSource: null, currentQuotationApproval: null
    });
    const actor = { id: "client", name: "Client", email: "client@example.test", role: "client" as const };
    const original = snapshot();
    const source = { ...original,
      lineItems: original.lineItems.map(row => ({ ...row, rate: 1, ratePaise: 100, quantity: 0.03, amount: 0.03, amountPaise: 3 })),
      subtotal: 0.12, gst: 0.02, total: 0.14, subtotalPaise: 12, gstPaise: 2, totalPaise: 14
    };
    const pre = { _id: "pre", estimateId: "estimate", leadId: "lead", projectId: "project", estimateVersion: 2,
      status: "approved", decision: "approve", recipientEmailNormalized: actor.email,
      estimateSnapshot: { ...source, gst: 0.01, total: 0.13, gstPaise: 1, totalPaise: 13 } };
    const round = { ...pre, _id: "post", estimateVersion: 4, version: 1, sendGeneration: 2, status: "pending", decision: null,
      createdAt: new Date("2026-10-30T12:00:00Z"), recipientEmailNormalized: actor.email,
      estimateSnapshot: { ...source, lineItems: source.lineItems.map(row => row.id === "newly-hidden" ? { ...row, mainLineName: "Private changed name" } : row) } };
    const estimate = { _id: "estimate", leadId: "lead", projectId: "project", version: 4, status: "client_approved",
      estimation: { workflowVersion: 3, phase: "post", status: "sent_to_client", editClosedAt: null,
        preApproval: { reviewRoundId: "pre", estimateVersion: 2 }, pendingReviewRoundId: "post" } };
    const output = await presentClientEstimateWithVisibility(service().projection, actor, estimate,
      { _id: "lead", projectId: "project", clientEmail: actor.email }, round, { id: "project", clientId: actor.id }, pre);
    expect(output?.changesFromPre).toMatchObject({ changedLineIds: [], addedLineIds: [], removedLineIds: [] });
    expect(output?.publishedReview).toMatchObject({ workflowVersion: 3, canDecide: true });
    const visiblePayables = [
      { id: "shown", taxInclusiveAmountPaise: 4, taxInclusiveRatePaise: 118 },
      { id: "historical", taxInclusiveAmountPaise: 3, taxInclusiveRatePaise: 118 }
    ];
    expect(output?.publishedReview.snapshot.lineItems).toMatchObject(visiblePayables);
    expect(output?.preApprovedReview.snapshot.lineItems).toMatchObject([
      { id: "shown", taxInclusiveAmountPaise: 3, taxInclusiveRatePaise: 108 },
      { id: "historical", taxInclusiveAmountPaise: 3, taxInclusiveRatePaise: 108 }
    ]);
    expect(output?.lineItems).toMatchObject(visiblePayables);
    expect(JSON.stringify(output)).not.toContain("Private changed name");
    expect(JSON.stringify(output)).not.toContain("newly-hidden");
  });
});
