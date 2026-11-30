import { describe, expect, it } from "vitest";
import { comparePublishedEstimateSnapshots, parseClientQuotationSource, presentClientEstimate } from "../src/services/estimate-client-presentation.js";
import { newEstimationLifecycle } from "../src/domain/estimation-lifecycle.js";
import { createEstimateProposal } from "../src/domain/estimate-proposal.js";

const actor = { id: "client-a", name: "Client A", email: "a@example.test", role: "client" } as const;
const lead = { _id: "lead-a", projectId: "project-a", clientEmail: actor.email, projectName: "Draft label" };
const snapshot = {
  clientName: "Client A", projectName: "Published project", location: "Pune", propertyType: "Apartment",
  lineItems: [{ id: "original-line", catalogueId: "removed-item", roomName: "Room A", specification: "Published specification", unit: "sqft", rate: 10, quantity: 30, included: true, amount: 300 }],
  subtotal: 300, gst: 54, total: 354
};
const estimate = { _id: "estimate-a", leadId: "lead-a", projectId: "project-a", status: "sent_to_client", version: 3, total: 99999, rooms: [{ id: "original-room", length: 3 }], scopes: ["original-scope"], reviews: [{ note: "Internal note" }] };
const round = { _id: "round-a", estimateId: "estimate-a", leadId: "lead-a", projectId: "project-a", status: "pending", estimateVersion: 3, version: 1, sendGeneration: 2, recipientEmailNormalized: actor.email, createdAt: new Date("2026-09-30T00:00:00Z"), estimateSnapshot: snapshot };
const visibilityLine = (id: string, clientVisible?: boolean, amountPaise = 10_000) => ({
  id, source: "configuration", catalogueId: id, roomId: "original-room", roomName: "Room A", specification: null,
  unit: "sqft", quantity: 1, rate: amountPaise / 100, ratePaise: amountPaise, amount: amountPaise / 100, amountPaise, included: true,
  mainBasketId: "basket", subBasketId: "sub", mainLineId: id, revisionId: `revision-${id}`, uomId: "uom",
  mainBasketName: "Published basket", subBasketName: "Published Sub-basket", mainLineName: `Name ${id}`, uomName: "Square feet",
  ...(clientVisible === undefined ? {} : { clientVisible })
});
const visibilitySnapshot = (lineItems: ReturnType<typeof visibilityLine>[]) => {
  const subtotalPaise = lineItems.filter(line => line.included).reduce((sum, line) => sum + line.amountPaise, 0);
  return { ...snapshot, lineItems, subtotal: subtotalPaise / 100, subtotalPaise, gst: 0, gstPaise: 0, total: subtotalPaise / 100, totalPaise: subtotalPaise,
    selectedMainBasketIds: ["basket"], selectedMainBasketClassifications: [{ mainBasketId: "basket", classification: "standard" }] };
};

describe("published Client estimate presentation", () => {
  it("retains optional frozen customization metadata without inferring labels or changing historical money", () => {
    const legacy = visibilitySnapshot([visibilityLine("custom-line")]);
    expect(parseClientQuotationSource(legacy)?.lineItems[0]).not.toHaveProperty("customizationType");
    const custom = { ...legacy, lineItems: [{ ...legacy.lineItems[0], customizationType: "custom" }] };
    const frozen = structuredClone(custom);
    expect(parseClientQuotationSource(custom)?.lineItems[0]).toMatchObject({ customizationType: "custom", amountPaise: 10_000 });
    expect(custom).toEqual(frozen);
    expect(parseClientQuotationSource({ ...custom, lineItems: [{ ...custom.lineItems[0], customizationType: "special" }] })).toBeNull();
  });
  it("presents frozen rounding and rejects a manipulated adjustment while preserving historical totals", () => {
    const original = visibilitySnapshot([visibilityLine("rounded", true, 10_252)]);
    const rounded = { ...original, total: 103, totalPaise: 10_300, roundOffPaise: 48 };
    const result = presentClientEstimate(actor, estimate, lead, { ...round, estimateSnapshot: rounded });
    expect(result).toMatchObject({ subtotal: 102.52, gst: 0, total: 103, roundOffPaise: 48,
      publishedReview: { snapshot: { subtotalPaise: 10_252, gstPaise: 0, totalPaise: 10_300, roundOffPaise: 48 } } });
    expect(result?.lineItems[0]).toMatchObject({ ratePaise: 10_252, amountPaise: 10_252 });
    expect(presentClientEstimate(actor, estimate, lead, { ...round, estimateSnapshot: { ...rounded, roundOffPaise: 47 } })?.publishedReview).toBeNull();
    const legacy = presentClientEstimate(actor, estimate, lead, { ...round, estimateSnapshot: original });
    expect(legacy?.total).toBe(102.52);
    expect(legacy?.publishedReview.snapshot).not.toHaveProperty("roundOffPaise");
    expect(comparePublishedEstimateSnapshots(original, rounded).noChanges).toBe(false);
  });

  it("retains frozen proposal defaults and rejects malformed explicit metadata", () => {
    const proposal = createEstimateProposal({ issuedAt: new Date("2026-10-25T12:00:00Z"), estimateId: estimate._id, projectNumber: "Lisno000076" });
    const result = presentClientEstimate(actor, estimate, lead, { ...round, estimateSnapshot: { ...snapshot, proposal } });
    expect(result?.publishedReview?.snapshot.proposal).toEqual(proposal);
    for (const invalid of [null, {}, { ...proposal, templateVersion: "unsupported" }, { ...proposal, validUntil: "2030-01-01" }]) {
      expect(presentClientEstimate(actor, estimate, lead, { ...round, estimateSnapshot: { ...snapshot, proposal: invalid } })?.publishedReview).toBeNull();
    }
    expect(presentClientEstimate(actor, estimate, lead, round)?.publishedReview?.snapshot).not.toHaveProperty("proposal");
  });
  it("retains the frozen selected tier and detects tier-only changes without repricing history", () => {
    const full = visibilitySnapshot([{ ...visibilityLine("tier-line"), modeTier: "premium" } as ReturnType<typeof visibilityLine>]);
    const frozen = structuredClone(full);
    const result = presentClientEstimate(actor, { ...estimate, lineItems: [{ ...visibilityLine("tier-line"), modeTier: "functional" }] }, lead, { ...round, estimateSnapshot: full })!;
    expect(result.publishedReview.snapshot.lineItems[0]).toMatchObject({ modeTier: "premium", amountPaise: 10_000 });
    expect(full).toEqual(frozen);
    const legacy = visibilitySnapshot([visibilityLine("tier-line")]);
    expect(comparePublishedEstimateSnapshots(legacy, full)).toMatchObject({ changedLineIds: ["tier-line"], noChanges: false });
    expect(comparePublishedEstimateSnapshots(legacy, { ...legacy, lineItems: [{ ...legacy.lineItems[0], modeTier: "signature" }] })).toMatchObject({ changedLineIds: [], noChanges: true });
  });

  it("fails closed for malformed frozen tier values", () => {
    const full = visibilitySnapshot([{ ...visibilityLine("tier-line"), modeTier: "unsupported" } as ReturnType<typeof visibilityLine>]);
    const result = presentClientEstimate(actor, estimate, lead, { ...round, estimateSnapshot: full });
    expect(result?.publishedReview).toBeNull();
    expect(result?.lineItems).toEqual([]);
  });

  it("hides only frozen No rows from screen payloads while retaining full totals, defaults and stored rows", () => {
    const full = visibilitySnapshot([visibilityLine("visible-default"), visibilityLine("visible-yes", true), visibilityLine("hidden-no", false),
      { ...visibilityLine("hidden-unselected", false), included: false }]);
    const original = structuredClone(full);
    const result = presentClientEstimate(actor, { ...estimate, lineItems: [{ ...visibilityLine("visible-default", false) }] }, lead, { ...round, estimateSnapshot: full })!;
    expect(result.lineItems.map((line: { id: string }) => line.id)).toEqual(["visible-default", "visible-yes"]);
    expect(result.publishedReview.snapshot.lineItems).toEqual(result.lineItems);
    expect(result).toMatchObject({ subtotalPaise: 30_000, totalPaise: 30_000, publishedReview: { canDecide: true, snapshot: { totalPaise: 30_000 } },
      selectedMainBasketIds: ["basket"], selectedMainBasketClassifications: [{ mainBasketId: "basket", classification: "standard" }] });
    expect(JSON.stringify(result)).not.toContain("hidden-no");
    expect(JSON.stringify(result)).not.toContain("hidden-unselected");
    expect(full).toEqual(original);
  });

  it("keeps an all-hidden publication reviewable with its complete total and no displayed lines", () => {
    const full = visibilitySnapshot([visibilityLine("hidden-no", false)]);
    const result = presentClientEstimate(actor, estimate, lead, { ...round, estimateSnapshot: full });
    expect(result).toMatchObject({ lineItems: [], totalPaise: 10_000, reviewSourceIssue: null,
      publishedReview: { canDecide: true, snapshot: { lineItems: [], totalPaise: 10_000 } } });
  });

  it.each(["false", 0, null, {}])("fails closed for malformed frozen visibility: %j", clientVisible => {
    const full = visibilitySnapshot([visibilityLine("invalid")]);
    const invalid = { ...full, lineItems: [{ ...full.lineItems[0], clientVisible }] };
    expect(presentClientEstimate(actor, estimate, lead, { ...round, estimateSnapshot: invalid }))
      .toMatchObject({ reviewSourceIssue: "missing_snapshot", publishedReview: null, lineItems: [] });
  });

  it("projects both approved and current snapshots before comparing rows without changing their stored history", () => {
    const before = visibilitySnapshot([visibilityLine("visible"), visibilityLine("hidden-changed", false), visibilityLine("hidden-removed", false)]);
    const after = visibilitySnapshot([visibilityLine("visible"), visibilityLine("hidden-changed", false, 15_000), visibilityLine("hidden-added", false, 5_000)]);
    const beforeOriginal = structuredClone(before); const afterOriginal = structuredClone(after);
    const preRound = { ...round, _id: "pre-round", estimateVersion: 2, status: "approved", decision: "approve", estimateSnapshot: before };
    const current = { ...estimate, version: 4, estimation: { ...newEstimationLifecycle(), phase: "post", status: "sent_to_client",
      preApproval: { reviewRoundId: "pre-round", estimateVersion: 2, approvedAt: "2026-09-29T00:00:00Z" }, pendingReviewRoundId: "round-a" } };
    const result = presentClientEstimate(actor, current, lead, { ...round, estimateVersion: 4, estimateSnapshot: after }, { id: "project-a", clientId: actor.id }, preRound)!;
    expect(presentClientEstimate(actor, current, lead, { ...round, estimateVersion: 4, estimateSnapshot: after },
      { id: "project-a", clientId: actor.id }, { ...preRound, recipientEmailNormalized: "former@example.test" })?.preApprovedReview).toBeNull();
    expect(result.preApprovedReview.snapshot.lineItems.map((line: { id: string }) => line.id)).toEqual(["visible"]);
    expect(result.publishedReview.snapshot.lineItems.map((line: { id: string }) => line.id)).toEqual(["visible"]);
    expect(result.changesFromPre).toEqual({ addedLineIds: [], removedLineIds: [], changedLineIds: [], scopeChanged: false, noChanges: true, beforeTotal: 300, afterTotal: 300 });
    expect(JSON.stringify(result)).not.toContain("hidden-");
    expect(before).toEqual(beforeOriginal); expect(after).toEqual(afterOriginal);
  });

  it("reads configured labels and paise only from the immutable review snapshot", () => {
    const configured = {
      ...snapshot, subtotal: 121.25, gst: 21.83, total: 143.08,
      subtotalPaise: 12_125, gstPaise: 2_183, totalPaise: 14_308,
      selectedMainBasketIds: ["basket-lower"],
      selectedMainBasketClassifications: [{ mainBasketId: "basket-lower", classification: "special" }],
      lineItems: [{
        id: "configured-line", source: "configuration", classification: "standard", catalogueId: "main-line-lower",
        roomId: "original-room", roomName: "Room A", specification: null,
        unit: "sqft", rate: 48.5, ratePaise: 4_850, quantity: 2.5,
        included: true, amount: 121.25, amountPaise: 12_125,
        mainBasketId: "basket-lower", subBasketId: "sub-lower", mainLineId: "main-line-lower",
        revisionId: "rev-old", sourceItemStatus: "inactive", sourceRevisionStatus: "draft",
        sourceItemVersion: 7, sourceRevisionVersion: 3,
        uomId: "uom-sqft", mainBasketName: "Original basket",
        subBasketName: "Original child", mainLineName: "Original console", uomName: "Square feet",
        estimateNotes: ["Keep the service hatch accessible."], designRules: { discussedVendorId: "INTERNAL VENDOR", details: { vendorPreDiscussed: "INTERNAL DISCUSSION" } }
      }]
    };
    const result = presentClientEstimate(actor, { ...estimate, lineItems: [{ catalogueId: "changed" }] }, lead,
      { ...round, estimateSnapshot: configured });
    expect(result).toMatchObject({
      subtotalPaise: 12_125, totalPaise: 14_308,
      selectedMainBasketClassifications: [{ mainBasketId: "basket-lower", classification: "special" }],
      lineItems: [{ mainBasketName: "Original basket", mainLineName: "Original console", classification: "standard" }],
      publishedReview: { snapshot: {
        selectedMainBasketClassifications: [{ mainBasketId: "basket-lower", classification: "special" }],
        lineItems: [{ mainLineId: "main-line-lower", classification: "standard" }]
      } }
    });
    for (const field of ["sourceItemStatus", "sourceRevisionStatus", "sourceItemVersion", "sourceRevisionVersion"]) {
      expect(result?.lineItems[0]).not.toHaveProperty(field);
      expect(result?.publishedReview?.snapshot.lineItems[0]).not.toHaveProperty(field);
    }
    for (const pricingMode of ["pmc", "sub_vendor", "in_house"]) {
      const withMode = presentClientEstimate(actor, estimate, lead, { ...round, estimateSnapshot: { ...configured,
        lineItems: [{ ...configured.lineItems[0], classification: "special", pricingMode, rateSource: "configuration" }] } });
      expect(withMode).toMatchObject({ lineItems: [{ pricingMode, rateSource: "configuration" }],
        publishedReview: { snapshot: { lineItems: [{ pricingMode, rateSource: "configuration" }] } } });
    }
    for (const metadata of [{ pricingMode: "unknown" }, { rateSource: "unknown" },
      { rateSource: "configuration" }, { pricingMode: "pmc" }]) {
      expect(presentClientEstimate(actor, estimate, lead, { ...round, estimateSnapshot: { ...configured,
        lineItems: [{ ...configured.lineItems[0], ...metadata }] } })).toMatchObject({ reviewSourceIssue: "missing_snapshot", publishedReview: null });
    }
    expect(result?.lineItems[0].estimateNotes).toEqual(["Keep the service hatch accessible."]);
    expect(result?.lineItems[0]).not.toHaveProperty("designRules");
    expect(JSON.stringify(result)).not.toContain("INTERNAL DISCUSSION");
    expect(result?.lineItems[0]).not.toHaveProperty("pricingMode");
    expect(result?.lineItems[0]).not.toHaveProperty("rateSource");
    const historical = presentClientEstimate(actor, estimate, lead, { ...round,
      estimateSnapshot: {
        ...configured, selectedMainBasketClassifications: undefined,
        lineItems: [{ ...configured.lineItems[0], classification: undefined }]
      }
    });
    expect(historical).toMatchObject({
      selectedMainBasketClassifications: [{ mainBasketId: "basket-lower", classification: "standard" }],
      publishedReview: { snapshot: { lineItems: [{ classification: "standard" }] } }
    });
    expect(presentClientEstimate(actor, estimate, lead, { ...round, estimateSnapshot: {
      ...configured, selectedMainBasketClassifications: [
        { mainBasketId: "basket-lower", classification: "special" },
        { mainBasketId: "basket-lower", classification: "standard" }
      ]
    } })).toMatchObject({ reviewSourceIssue: "missing_snapshot", publishedReview: null });
  });
  it("reads a direct temporary item from its frozen basket path and rejects an ordinary null parent", () => {
    const direct = {
      ...snapshot, subtotal: 70.03, gst: 12.61, total: 82.64,
      subtotalPaise: 7_003, gstPaise: 1_261, totalPaise: 8_264,
      lineItems: [{
        id: "temporary-line", source: "configuration", itemType: "temporary",
        catalogueId: "temporary-a", roomId: "original-room", roomName: "Room A",
        specification: null, unit: "nos", rate: 70.03, ratePaise: 7_003,
        quantity: 1, included: true, amount: 70.03, amountPaise: 7_003,
        mainBasketId: "basket-a", subBasketId: null, mainLineId: "temporary-a",
        revisionId: "rev-a", uomId: "uom-nos", mainBasketName: "Painting",
        subBasketName: null, mainLineName: "Custom finish", uomName: "Number"
      }]
    };
    const result = presentClientEstimate(actor, estimate, lead, { ...round, estimateSnapshot: direct });
    expect(result).toMatchObject({
      reviewSourceIssue: null, totalPaise: 8_264,
      publishedReview: { snapshot: { lineItems: [{ itemType: "temporary", subBasketId: null, subBasketName: null }] } }
    });
    expect(presentClientEstimate(actor, estimate, lead, { ...round,
      estimateSnapshot: { ...direct, lineItems: [{ ...direct.lineItems[0], itemType: "main_line" }] }
    })).toMatchObject({ reviewSourceIssue: "missing_snapshot", publishedReview: null });
  });
  it("uses persisted submitted values and IDs without exposing internal review notes", () => {
    const result = presentClientEstimate(actor, estimate, lead, round)!;
    expect(result).toMatchObject({ total: 354, projectId: "project-a", lead: { projectName: "Published project" }, publishedReview: { canDecide: true, snapshot }, reviewSourceIssue: null });
    expect(result.lineItems[0].id).toBe("original-line");
    expect(result.rooms).toEqual([]);
    expect(JSON.stringify(result)).not.toContain("Internal note");
  });

  it("retains the submitted proposal while excluding Sales draft room dimensions and prices", () => {
    const result = presentClientEstimate(actor, { ...estimate, status: "draft", version: 5 }, lead, { ...round, status: "changes_requested", decision: "request_changes", decisionNote: "Use wood" })!;
    expect(result).toMatchObject({ status: "draft", total: 354, rooms: [], scopes: [], publishedReview: { canDecide: false, decisionNote: "Use wood" } });
  });

  it("preserves the published proposal and design mapping after design feedback leaves the commercial round pending", () => {
    const published = { ...snapshot, rooms: [{ id: "published-room" }], scopes: ["published-scope"] };
    const result = presentClientEstimate(actor, { ...estimate, status: "client_changes_requested" }, lead, { ...round, estimateSnapshot: published })!;
    expect(result).toMatchObject({ total: 354, reviewSourceIssue: null, rooms: published.rooms, scopes: published.scopes,
      publishedReview: { id: "round-a", status: "pending", canDecide: false, snapshot } });
  });

  it.each(["client_changes_requested", "draft", "pending_manager_assignment", "pending_designer_approval", "designer_changes_requested", "ready_for_client"])(
    "keeps a pending commercial proposal readable during subsequent Sales revision: %s", (status) => {
      const result = presentClientEstimate(actor, { ...estimate, status, version: 4, rooms: [{ id: "draft-room", length: 99 }], total: 777777 }, lead, round)!;
      expect(result).toMatchObject({ total: 354, reviewSourceIssue: null, rooms: [], scopes: [],
        publishedReview: { id: "round-a", status: "pending", canDecide: false, snapshot } });
    }
  );

  it.each([
    { status: "draft", version: 3 },
    { status: "client_changes_requested", version: 2 },
    { status: "sent_to_client", version: 4 },
    { status: "client_approved", version: 4 }
  ])("rejects inconsistent live state for a pending commercial round: %j", (state) => {
    expect(presentClientEstimate(actor, { ...estimate, ...state }, lead, round))
      .toMatchObject({ publishedReview: null, reviewSourceIssue: "source_conflict", rooms: [] });
  });

  it("never selects a round sent to a different Client", () => {
    expect(presentClientEstimate(actor, estimate, lead, { ...round, recipientEmailNormalized: "b@example.test" })).toBeNull();
    expect(presentClientEstimate(actor, estimate, { ...lead, clientEmail: "b@example.test" }, round)).toBeNull();
    expect(presentClientEstimate(actor, estimate, lead, round, { id: "project-a", clientId: "client-b" })).toBeNull();
  });

  it.each([
    { projectId: "project-b" }, { estimateId: "estimate-b" }, { leadId: "lead-b" }, { estimateVersion: 2 }, { version: 0 }
  ])("fails closed for conflicting published source %j", (conflict) => {
    expect(presentClientEstimate(actor, estimate, lead, { ...round, ...conflict })).toMatchObject({ publishedReview: null, reviewSourceIssue: "source_conflict", total: 0, lineItems: [], rooms: [] });
  });

  it("keeps unlinked dashboard reviews and approved postdecision project links", () => {
    expect(presentClientEstimate(actor, { ...estimate, projectId: null }, { ...lead, projectId: null }, { ...round, projectId: null })).toMatchObject({ projectId: null, publishedReview: { canDecide: true } });
    expect(presentClientEstimate(actor, { ...estimate, status: "client_approved", version: 4 }, lead, { ...round, projectId: null, status: "approved", decision: "approve" })).toMatchObject({ projectId: "project-a", publishedReview: { canDecide: false } });
  });

  it("does not manufacture a review for missing or malformed legacy snapshots", () => {
    expect(presentClientEstimate(actor, estimate, lead, null)).toMatchObject({ publishedReview: null, reviewSourceIssue: "missing_snapshot", lineItems: [], total: 0 });
    expect(presentClientEstimate(actor, estimate, lead, { ...round, estimateSnapshot: { total: 123 } })).toMatchObject({ publishedReview: null, reviewSourceIssue: "missing_snapshot" });
    expect(presentClientEstimate(actor, { ...estimate, status: "draft" }, lead, null)).toBeNull();
  });
});


it("freezes dimensions, rejects forged quantities, and detects geometry-only review changes", () => {
  const measured = { ...visibilityLine("measured"), uomDecimalScale: 2, dimensionsMandatory: true,
    dimensions: { length: "2", width: "0.5", height: "9" },
    dimensionRule: { formula: "length_width", inputUnit: "ft", quantityUnit: "sq_ft", uomId: "uom", decimalScale: 2 } };
  const full = visibilitySnapshot([measured]);
  const current = { ...estimate, lineItems: [{ ...measured, dimensions: { length: "1", width: "1", height: "8" } }] };
  const result = presentClientEstimate(actor, current, lead, { ...round, estimateSnapshot: full });
  expect(result?.publishedReview?.snapshot.lineItems[0]).toMatchObject({ quantity: 1, dimensions: measured.dimensions, dimensionRule: measured.dimensionRule });
  expect(comparePublishedEstimateSnapshots(full, { ...full, lineItems: current.lineItems })).toMatchObject({ changedLineIds: ["measured"] });
  const invalid = { ...full, lineItems: [{ ...measured, quantity: 9 }] };
  expect(presentClientEstimate(actor, estimate, lead, { ...round, estimateSnapshot: invalid })?.publishedReview).toBeNull();
  expect(presentClientEstimate(actor, estimate, lead, { ...round, estimateSnapshot: { ...full, lineItems: [{ ...measured, included: false, dimensions: undefined, quantity: 0 }] } })?.publishedReview).not.toBeNull();
  const inactive = { ...full, lineItems: [{ ...measured, dimensionsMandatory: false, quantity: 9 }] };
  expect(presentClientEstimate(actor, estimate, lead, { ...round, estimateSnapshot: inactive })?.publishedReview).not.toBeNull();
});
