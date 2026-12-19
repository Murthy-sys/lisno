import mongoose from "mongoose";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { assertMeasurementQuantities } from "../src/domain/estimate-quantities.js";
import { newQuotationLifecycle } from "../src/domain/estimation-lifecycle.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { quotationMeasurementChanges } from "../src/services/quotation-measurements.js";
import { createQuotationService } from "../src/services/quotation.service.js";
import * as tiers from "../src/services/estimate-tiers.service.js";
import * as setup from "../src/services/quotation-setup.service.js";
import * as catalogue from "../src/services/estimator-catalogue.service.js";
import * as sources from "../src/services/quotation-recommendations.service.js";
import * as approvals from "../src/services/quotation-approval-state.service.js";
import * as policy from "../src/services/estimate-collaboration-policy.service.js";
import * as workflow from "../src/services/project-workflow.service.js";
import * as repository from "../src/repositories/mongo.js";

// The service and all quantity, price, GST, rounding and relationship checks run normally.
// Stub the permission context, catalogue reads and persistence boundaries only.
const actor = { id: "client", role: "client" } as const;
const room = { id: "living", typeId: "living", label: "Living", length: 25, width: 10, height: 10, sqft: 250,
  openings: [{ id: "door", kind: "door", count: 1, width: 3, height: 7 }] };
const second = { ...room, id: "other" };
const dimensionRule = { formula: "length_width", inputUnit: "ft", quantityUnit: "sq_ft", decimalScale: 2, uomId: "sq" };
function item(id: string, basis: string, quantity: number, extra = {}) {
  return { id, source: "configuration", mainLineId: id, roomId: room.id, included: true, clientVisible: true, itemType: "main_line",
    mainBasketId: "basket", subBasketId: "sub", uomName: "sq-ft", uomId: "sq", uomDecimalScale: 2, quantityBasis: basis,
    sourceRevisionVersion: 1, sourceItemVersion: 1, revisionId: "rev-" + id, pricingMode: "sub_vendor",
    classification: "standard", modeTier: "premium", rateSource: "configuration", ratePaise: 1000, amountPaise: quantity * 1000,
    quantity, ...extra };
}
const fixture = () => ({
  _id: "estimate", projectId: "project", version: 3, rooms: [room, second], estimation: newQuotationLifecycle(),
  propertyType: "2BHK", selectedMainBasketIds: ["basket"], lineItems: [
    item("finish", "parent", 250, { quantityParentId: "paint", recommendationSourceMainLineIds: ["paint"] }),
    item("paint", "parent", 250, { quantityParentId: "ceiling", recommendationSourceMainLineIds: ["ceiling"] }),
    item("ceiling", "ceiling", 250, { dimensionsMandatory: true, dimensionRule, dimensions: { length: "25", width: "10", height: "10" } }),
    item("walls", "walls", 679),
    item("trim", "perimeter", 70, { uomName: "Rft", uomId: "ft" }),
    item("manual", "manual", 87, { clientVisible: false }),
    item("floor", "floor", 250, { roomId: second.id, clientVisible: false }),
    item("excluded", "floor", 250, { included: false, amountPaise: 0 })
  ]
});
let prior: ReturnType<typeof fixture>;
const write = vi.fn();
const append = vi.fn();
const service = createQuotationService({ audit: { appendInMongoTransaction: append } as never });
const command = (length: number | null = 20, width = 10) => ({ expectedVersion: 3, operations: [
  { kind: "configure" as const, sourceToken: "a".repeat(64), propertyType: "2BHK", bedroomCount: null, selectedMainBasketIds: ["basket"],
    rooms: [room, second].map(r => ({ id: r.id, typeId: r.typeId, label: r.label, length: r.id === room.id ? length : r.length, width: r.id === room.id ? width : r.width })) }
] });
const save = (operation = command()) => service.save(actor as never, "project", operation);

beforeEach(() => {
  prior = fixture();
  write.mockClear();
  append.mockClear();
  vi.spyOn(mongoose, "startSession").mockResolvedValue({ withTransaction: (run: () => Promise<void>) => run(), endSession: vi.fn() } as never);
  vi.spyOn(repository, "createMongoRepository").mockReturnValue({ coordinateAuthorizationMutation: vi.fn() } as never);
  vi.spyOn(tiers, "estimateTierScope").mockResolvedValue({ estimate: prior, client: true, actor, canUpdate: true, project: { estimationWorkflowVersion: 3 } } as never);
  vi.spyOn(tiers, "presentEstimateTiers").mockResolvedValue({ lines: [], editingAllowed: true } as never);
  vi.spyOn(tiers, "fenceEstimateTierSource").mockResolvedValue(undefined);
  vi.spyOn(policy, "fenceCollaborativeEstimate").mockResolvedValue(undefined);
  vi.spyOn(workflow, "ensureQuotationDesignTask").mockResolvedValue(undefined);
  vi.spyOn(approvals, "resolveCurrentQuotationApproval").mockResolvedValue({} as never);
  vi.spyOn(setup, "configureQuotation").mockImplementation(async (_, op) => ({ rooms: op.rooms, lineItems: prior.lineItems, selectedMainBasketIds: ["basket"] }) as never);
  vi.spyOn(setup, "readQuotationSetup").mockResolvedValue({ setup: {} } as never);
  vi.spyOn(setup, "visibleQuotationSources").mockResolvedValue(new Map());
  vi.spyOn(catalogue, "resolveEstimatorCatalogueLines").mockResolvedValue(new Map());
  vi.spyOn(catalogue, "fenceEstimateInHouseComponentReferences").mockResolvedValue(undefined);
  vi.spyOn(catalogue, "readEstimatorCatalogueRecommendations").mockResolvedValue({ sources: [
    { mainLineId: "ceiling", available: true, rules: [{ targetKind: "main_line", available: true, targetMainLineId: "paint" }] },
    { mainLineId: "paint", available: true, rules: [{ targetKind: "main_line", available: true, targetMainLineId: "finish" }] }
  ] } as never);
  vi.spyOn(sources, "quotationVisibleRecommendationSources").mockResolvedValue(new Map(prior.lineItems.filter(line => line.clientVisible).map(line =>
    [line.mainLineId, { line: { mainLineId: line.id, basketId: "basket", subBasketId: "sub", clientVisible: true,
      revisionId: line.revisionId, itemVersion: 1, revisionVersion: 1, itemType: line.itemType,
      uom: { name: line.uomName, id: line.uomId, decimalScale: 2 }, dimensionsMandatory: line.id === "ceiling", dimensionRule: line.id === "ceiling" ? dimensionRule : null,
      applicableTiers: ["premium"], basePriceAvailability: { premium: { sub_vendor: true } },
      tierPricing: { premium: { modeBaseRatesPaise: { sub_vendor: 1000 }, profitPricing: { sub_vendor: [
        { baseRatePaise: 1000, profitBps: 0, lowQuantity: { limit: "200", impactBps: 1000 } }
      ] } } }
    } }])) as never);
  vi.spyOn(EstimateModel, "findOneAndUpdate").mockImplementation(((filter: unknown, update: { $set: object }) => {
    write(filter, update);
    return { lean: async () => ({ ...prior, ...update.$set, version: 4 }) };
  }) as never);
});
afterEach(() => { vi.restoreAllMocks(); });

it("updates the saved setup, reverse-ordered dependencies and low-quantity prices atomically", async () => {
  await save();
  expect(write).toHaveBeenCalledTimes(1);
  const [filter, { $set: saved }] = write.mock.calls[0]!;
  expect(filter).toMatchObject({ version: 3, "estimation.editClosedAt": null });
  expect(saved.rooms[0]).toMatchObject({ height: 10, openings: room.openings, length: 20, sqft: 200 });
  expect(saved.lineItems.map((line: { quantity: number }) => line.quantity)).toEqual([200, 200, 200, 579, 60, 87, 250, 250]);
  expect(saved.lineItems[0]).toMatchObject({ quantityBasis: "parent", quantityParentId: "paint", modeTier: "premium", amountPaise: 220000 });
  expect(saved.lineItems[2]).toMatchObject({ quantityBasis: "ceiling", dimensions: { length: "20", width: "10", height: "10" } });
  expect(saved.lineItems.slice(5)).toEqual(prior.lineItems.slice(5));
  expect(saved).toMatchObject({ subtotalPaise: 1642000, gstPaise: 295560, totalPaise: 1937600, roundOffPaise: 40 });
  expect(append).toHaveBeenCalledTimes(1);
  expect(prior.lineItems[0].quantity).toBe(250);
});

it("updates dimensions on an equal-area resize and leaves unrelated automatic prices alone", async () => {
  await save(command(10, 25));
  const saved = write.mock.calls[0]![1].$set;
  expect(saved.lineItems[2].dimensions).toEqual({ length: "10", width: "25", height: "10" });
  expect(saved.lineItems[0]).toEqual(prior.lineItems[0]);
  expect(saved.lineItems[3]).toEqual(prior.lineItems[3]);
});

it("inherits resized mandatory dimensions across the parent chain", () => {
  Object.assign(prior.lineItems[1], { dimensionsMandatory: true, dimensionRule, dimensions: { length: "25", width: "10", height: "10" } });
  const changes = quotationMeasurementChanges(prior.rooms, [{ ...room, length: 20 }], prior.lineItems);
  expect(changes.get(prior.lineItems[1]!)).toEqual({ quantity: 200, dimensions: { length: "20", width: "10", height: "10" } });
  expect(changes.get(prior.lineItems[0]!)).toEqual({ quantity: 200 });
});

it("rounds a measured child from the resized rectangle even if the parent rounds to whole units", () => {
  Object.assign(prior.lineItems[2], { uomDecimalScale: 0, dimensionRule: { ...dimensionRule, decimalScale: 0 } });
  Object.assign(prior.lineItems[1], { dimensionsMandatory: true, dimensionRule, dimensions: { length: "25", width: "10", height: "10" } });
  const resized = [{ ...room, length: 20.024 }, second];
  const changes = quotationMeasurementChanges(prior.rooms, resized, prior.lineItems);
  const next = prior.lineItems.map(line => ({ ...line, ...changes.get(line) }));
  expect(next.slice(0, 3).map(row => row.quantity)).toEqual([200.24, 200.24, 200]);
  expect(assertMeasurementQuantities(resized, next)).toHaveLength(2);
});

it("preserves a partial manual ceiling and its dependent quantities while remeasuring walls", async () => {
  Object.assign(prior.lineItems[2], { quantityBasis: "manual", dimensions: { length: "17", width: "10", height: "10" } });
  for (const line of prior.lineItems.slice(0, 3)) Object.assign(line, { quantity: 170, amountPaise: 187000 });
  await save();
  const saved = write.mock.calls[0]![1].$set;
  expect(saved.lineItems.slice(0, 3)).toEqual(prior.lineItems.slice(0, 3));
  expect(saved.lineItems[3].quantity).toBe(579);
});

it("preserves access and edit locks and never reprices a no-op room change", async () => {
  await save(command(25));
  expect(sources.quotationVisibleRecommendationSources).not.toHaveBeenCalled();
  expect(tiers.fenceEstimateTierSource).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled();
  Object.assign(prior.estimation, { editClosedAt: new Date() });
  await expect(save()).rejects.toMatchObject({ code: "ESTIMATE_LOCKED" });
  vi.mocked(tiers.estimateTierScope).mockResolvedValue({ estimate: prior, client: true, actor, canUpdate: false,
    project: { estimationWorkflowVersion: 3 } } as never);
  await expect(save()).rejects.toMatchObject({ code: "QUOTATION_NOT_FOUND" });
  expect(write).not.toHaveBeenCalled();
});

it("refuses to reprice a linked item when the current visible source disappears", async () => {
  vi.mocked(sources.quotationVisibleRecommendationSources).mockResolvedValue(new Map());
  await expect(save()).rejects.toMatchObject({ code: "ESTIMATE_QUANTITY_CONFLICT" });
  expect(write).not.toHaveBeenCalled();
});

it.each([{ clientVisible: false }, { customizationType: "custom" }, { rateSource: "manual" },
  { rateSource: "designer_approved" }, { sourceItemVersion: 2 }, { sourceRevisionVersion: 2 }])(
  "rejects stale or restricted linked work without saving any row (%j)", async overrides => {
    Object.assign(prior.lineItems[0], overrides);
    await expect(save()).rejects.toMatchObject({ status: 409 });
    expect(write).not.toHaveBeenCalled();
    expect(append).not.toHaveBeenCalled();
  });

it("rejects cleared measurements, missing relationships and stale versions before writing", async () => {
  await expect(save(command(null))).rejects.toMatchObject({ code: "ESTIMATE_QUANTITY_CONFLICT" });
  await expect(save({ ...command(), expectedVersion: 2 })).rejects.toMatchObject({ code: "ESTIMATE_VERSION_CONFLICT" });
  vi.mocked(catalogue.readEstimatorCatalogueRecommendations).mockResolvedValue({ sources: [] } as never);
  await expect(save()).rejects.toMatchObject({ code: "ESTIMATE_QUANTITY_PARENT_INVALID" });
  expect(write).not.toHaveBeenCalled();
});
