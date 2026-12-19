import { normalizeDesignRules, designRulesDigest } from "../src/domain/main-line-design-rules.js";
import { resolveCurrentMainLineDesignRules, resolveEstimatorCatalogueLines } from "../src/services/estimator-catalogue.service.js";
import { assertCurrentConfiguredPublication, assertPublishableConfiguredLines, toEstimateSnapshot } from "../src/services/estimate-publication.service.js";
import { presentClientEstimate } from "../src/services/estimate-client-presentation.js";
import { EstimateClientReviewRoundModel } from "../src/models/EstimateClientReviewRound.js";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { hasPermission } from "../src/domain/authorization.js";
import { errorHandler } from "../src/middleware/errors.js";
import { AiEstimatorKnowledgeBasketModel } from "../src/models/AiEstimatorKnowledgeBasket.js";
import { AiEstimatorKnowledgeMainLineModel } from "../src/models/AiEstimatorKnowledgeMainLine.js";
import { AiEstimatorKnowledgeRevisionModel } from "../src/models/AiEstimatorKnowledgeRevision.js";
import { AiEstimatorKnowledgeSectionModel } from "../src/models/AiEstimatorKnowledgeSection.js";
import { AiEstimatorKnowledgeSubBasketModel } from "../src/models/AiEstimatorKnowledgeSubBasket.js";
import { AiEstimatorKnowledgeUomModel } from "../src/models/AiEstimatorKnowledgeUom.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { LeadModel } from "../src/models/Lead.js";
import { ProjectModel } from "../src/models/Project.js";
import { createMongoRepository } from "../src/repositories/mongo.js";
import { createAuditService } from "../src/services/audit.service.js";
import { createEstimateCustomCostingService } from "../src/services/estimate-custom-costing.service.js";
import { UserModel } from "../src/models/User.js";
import { createEstimatorCatalogueRouter } from "../src/routes/estimator-catalogue.js";
import { proposalScopeFingerprint } from "../src/domain/estimate-proposal-scope.js";
import { createEstimateItemReviewRouter } from "../src/routes/estimate-item-reviews.js";
import { createEstimatesRouter } from "../src/routes/estimates.js";
import type { PublicUser } from "../src/services/auth.service.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

const actors = {
  estimator: { id: "estimator", name: "Estimator", email: "estimator@example.test", role: "estimator_sales" },
  otherEstimator: { id: "other-estimator", name: "Other Estimator", email: "other@example.test", role: "estimator_sales" },
  superAdmin: { id: "super-admin", name: "Super Admin", email: "admin@example.test", role: "super_admin" },
  procurement: { id: "procurement", name: "Procurement", email: "procurement@example.test", role: "procurement" },
  designer: { id: "designer", name: "Designer", email: "designer@example.test", role: "designer" },
  client: { id: "client", name: "Client", email: "client@example.test", role: "client" }
} as const satisfies Record<string, PublicUser>;
type ActorKey = keyof typeof actors;
let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;

beforeAll(async () => {
  replica = await startMongoReplicaSet("estimator-catalogue-estimate");
  await EstimateModel.syncIndexes();
}, 120_000);
beforeEach(async () => {
  await replica.clear();
  await UserModel.collection.insertMany(Object.values(actors).map((actor) => ({
    _id: actor.id, name: actor.name, email: actor.email, role: actor.role, active: true
  })) as never[]);
  await seedConfiguration();
});
afterAll(async () => { await replica?.stop(); });

function app(leadProjectIds: Record<string, string> = {}) {
  const auth = {
    authenticate: async (token: string) => actors[token as ActorKey] ?? (() => { throw new Error("Unknown test actor"); })()
  } as unknown as Parameters<typeof createEstimatorCatalogueRouter>[0];
  const leads = { get: async (actor: PublicUser, leadId: string) => {
    const projectId = leadProjectIds[leadId] ?? null;
    const lead = await LeadModel.findOneAndUpdate({ _id: leadId }, { $setOnInsert: {
      ownerId: actor.id, projectId, clientName: "Catalogue fixture", clientEmail: "catalogue@example.test",
      clientMobile: "0000000000", projectName: leadId, propertyType: "Apartment", source: "test",
      stage: "new_lead", nextAction: "Estimation", nextActionAt: new Date(), createdAt: new Date(), updatedAt: new Date()
    } }, { upsert: true, returnDocument: "after", timestamps: false }).lean();
    if (projectId) await ProjectModel.collection.updateOne({ _id: projectId }, {
      $setOnInsert: { assignedEstimatorId: lead!.ownerId }
    }, { upsert: true });
    return { ...lead, id: leadId };
  } } as unknown as Parameters<typeof createEstimatesRouter>[1];
  const reviews = {
    currentSummaryForEstimate: async () => null,
    currentClientFeedbackForEstimate: async () => null
  } as unknown as Parameters<typeof createEstimatesRouter>[7];
  const publication = { publishEstimateToClient: vi.fn(async () => ({ estimate: {}, clientReview: {} })) };
  const server = express();
  server.use(express.json());
  server.use("/api/v1", createEstimatorCatalogueRouter(auth));
  server.use("/api/v1", createEstimateItemReviewRouter(auth));
  server.use("/api/v1", createEstimatesRouter(auth, leads,
    {} as Parameters<typeof createEstimatesRouter>[2],
    {} as Parameters<typeof createEstimatesRouter>[3],
    createAuditService(createMongoRepository()),
    publication as unknown as Parameters<typeof createEstimatesRouter>[5],
    {} as Parameters<typeof createEstimatesRouter>[6], reviews));
  server.use(errorHandler);
  return { server, publication };
}

const bearer = (actor: ActorKey) => ({ Authorization: `Bearer ${actor}` });
const configuredLine = (overrides: Record<string, unknown> = {}) => ({
  source: "configuration", catalogueId: "line-a", roomId: "room-one", roomName: "Living room",
  mainBasketId: "basket-a", subBasketId: "sub-a", mainLineId: "line-a",
  revisionId: "revision-a", uomId: "uom-sq", quantity: 1.25, included: true,
  rateSource: "configuration", pricingMode: "sub_vendor", itemVersion: 1, revisionVersion: 1,
  ratePaise: 12999, ...overrides
});
const directTemporaryLine = (overrides: Record<string, unknown> = {}) => configuredLine({
  catalogueId: "line-temp-direct", mainLineId: "line-temp-direct", itemType: "temporary",
  subBasketId: null, revisionId: "revision-temp-direct", uomId: "uom-ea",
  quantity: 2, ratePaise: 1001, ...overrides
});
const groupedTemporaryLine = (overrides: Record<string, unknown> = {}) => configuredLine({
  catalogueId: "line-temp", mainLineId: "line-temp", itemType: "temporary",
  revisionId: "revision-temp", uomId: "uom-ea", quantity: 3, ratePaise: 901,
  ...overrides
});
const estimateInput = (lineItems: unknown[], selectedMainBasketIds = ["basket-a"], expectedVersion?: number) => ({
  propertyType: "apartment", rooms: [{ id: "room-one", label: "Living room" }], scopes: [],
  selectedMainBasketIds, lineItems, ...(expectedVersion === undefined ? {} : { expectedVersion })
});

/** Explicit current Configuration fixtures for tests whose subject is independent of rate entry. */
async function configureFixturePrices(lines: Record<string, any>[] = [configuredLine()]) {
  for (const line of lines) {
    const tier = line.modeTier ?? "signature";
    const key = tier === "signature" ? "payload" : `payload.tierConfigurations.${tier}.payload`;
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: `fixture-price-${line.revisionId}` as never }, {
      $setOnInsert: { mainLineId: line.mainLineId, revisionId: line.revisionId, sectionKey: "advanced", applicability: "configured" },
      $set: { [`${key}.subVendorMarginBps`]: 0, [`${key}.pmcMarginBps`]: 1500,
        [`${key}.modeCalculations.${line.pricingMode ?? "sub_vendor"}.lowQuantityLimit`]: "0",
        [`${key}.modeCalculations.${line.pricingMode ?? "sub_vendor"}.impactBps`]: 0,
        [`${key}.modeCalculations.${line.pricingMode ?? "sub_vendor"}.baseRatePaise`]: line.ratePaise,
        ...(tier === "signature" ? {} : { [`payload.tierConfigurations.${tier}.applicability`]: "configured" }) }
    }, { upsert: true });
    if (tier !== "signature") await AiEstimatorKnowledgeSectionModel.collection.updateOne({ mainLineId: line.mainLineId,
      revisionId: line.revisionId, sectionKey: "overview" }, { $set: { "payload.applicableTiers": ["signature", "premium", "functional"] } });
  }
}

/** Model-only setup for rows that really predate Configuration price ownership. */
async function seedHistoricalDraft(leadId: string, input: Record<string, any>[], metadata: Record<string, unknown> = {}) {
  const sources = await resolveEstimatorCatalogueLines(input.filter(line => line.source === "configuration").map(line => line.mainLineId));
  const commands = input.map((line, index) => ({ ...line, id: `historical-${leadId}-${index}` }));
  const lineItems = commands.map(line => {
    if (line.source !== "configuration") {
      const amount = line.included ? Math.round(line.rate * line.quantity) : 0;
      return { ...line, source: "legacy", amount, amountPaise: amount * 100 };
    }
    const source = sources.get(line.mainLineId)!;
    const amountPaise = !line.included ? 0 : line.ratePaise === null ? null : Math.round(line.ratePaise * line.quantity);
    return { ...line, itemType: line.itemType ?? "main_line", classification: line.classification ?? "standard", modeTier: line.modeTier ?? "signature",
      mainBasketName: source.mainBasketName, subBasketName: source.subBasketName, mainLineName: source.line.name,
      uomCode: source.line.uom.code, uomName: source.line.uom.name, uomDecimalScale: source.line.uom.decimalScale, unit: source.line.uom.name,
      sourceItemStatus: source.line.itemStatus, sourceRevisionStatus: source.line.revisionStatus,
      sourceItemVersion: source.line.itemVersion, sourceRevisionVersion: source.line.revisionVersion,
      clientVisible: source.line.clientVisible, designRules: source.line.designRules, designRulesDigest: source.line.designRulesDigest,
      estimateNotes: source.line.estimateNotes, dimensionsMandatory: source.line.dimensionsMandatory, dimensionRule: source.line.dimensionRule,
      rate: line.ratePaise === null ? null : line.ratePaise / 100, amountPaise, amount: amountPaise === null ? null : amountPaise / 100 };
  });
  const subtotalPaise = lineItems.reduce((sum, line) => sum + (line.amountPaise ?? 0), 0);
  const gstPaise = lineItems.some(line => line.source === "configuration") ? Math.round(subtotalPaise * .18) : Math.round(subtotalPaise / 100 * .18) * 100;
  const totalPaise = Math.round((subtotalPaise + gstPaise) / 100) * 100;
  await EstimateModel.create({ _id: `historical-${leadId}`, leadId, ownerId: actors.estimator.id, version: 1, status: "draft",
    propertyType: "apartment", rooms: [{ id: "room-one", label: "Living room" }], scopes: [],
    selectedMainBasketIds: [...new Set(input.filter(line => line.source === "configuration").map(line => line.mainBasketId))],
    lineItems, subtotalPaise, gstPaise, totalPaise, roundOffPaise: totalPaise - subtotalPaise - gstPaise,
    subtotal: subtotalPaise / 100, gst: gstPaise / 100, total: totalPaise / 100,
    isIncomplete: lineItems.some(line => line.included && line.amountPaise === null), ...metadata });
  return commands;
}

describe("Configuration-owned estimation save prices", { timeout: 30_000 }, () => {
  it.each(["active", "draft"])("uses Work pricing on the current Material %s revision without borrowing older pricing", async (status) => {
    await configureFixturePrices([configuredLine()]);
    const before = await resolveEstimatorCatalogueLines(["line-a", "line-b"]);
    expect(before.has("line-a")).toBe(true);
    expect(before.has("line-b")).toBe(true);
    let revisionId = "revision-a";
    if (status === "draft") {
      revisionId = "material-current-draft";
      const active = await AiEstimatorKnowledgeRevisionModel.collection.findOne({ _id: "revision-a" });
      await AiEstimatorKnowledgeRevisionModel.collection.insertOne({ ...active!, _id: revisionId, status: "draft" } as never);
      const sections = await AiEstimatorKnowledgeSectionModel.collection.find({ revisionId: "revision-a" }).toArray();
      await AiEstimatorKnowledgeSectionModel.collection.insertMany(sections.map(section => ({ ...section,
        _id: `material-copy-${section._id}`, revisionId })) as never[]);
      await AiEstimatorKnowledgeMainLineModel.updateOne({ _id: "line-a" }, { $set: { draftRevisionId: revisionId } });
      expect((await resolveEstimatorCatalogueLines(["line-a"])).get("line-a")?.line.revisionId).toBe(revisionId);
    }
    await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: revisionId }, { $set: { category: "material" } });
    const after = await resolveEstimatorCatalogueLines(["line-a", "line-b"]);
    expect(after.get("line-a")?.line).toMatchObject({ revisionId, hasConfiguredBasePrice: true });
    await AiEstimatorKnowledgeSectionModel.deleteMany({ revisionId, sectionKey: { $in: ["advanced", "pricing"] } });
    expect((await resolveEstimatorCatalogueLines(["line-a"])).has("line-a")).toBe(false);
    expect(after.get("line-b")).toEqual(before.get("line-b"));
  });

  async function pricedSource() {
    await AiEstimatorKnowledgeSectionModel.collection.insertOne({ _id: "owned-price" as never, mainLineId: "line-a", revisionId: "revision-a",
      sectionKey: "advanced", applicability: "configured", payload: { pmcMarginBps: 1500, subVendorMarginBps: 0,
        modeCalculations: { pmc: { baseRatePaise: 5003, lowQuantityLimit: "0", impactBps: 0 }, sub_vendor: { lowQuantityLimit: "0", impactBps: 0, baseRatePaise: 2001 } },
        tierConfigurations: { premium: { applicability: "configured", payload: { subVendorMarginBps: 0,
          modeCalculations: { sub_vendor: { lowQuantityLimit: "0", impactBps: 0, baseRatePaise: 7011 } } } } } } });
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "overview-a" }, { $set: { "payload.applicableTiers": ["signature", "premium", "functional"] } });
  }
  const line = (overrides: Record<string, unknown> = {}) => configuredLine({ classification: "standard", pricingMode: "sub_vendor",
    modeTier: "signature", rateSource: "configuration", itemVersion: 1, revisionVersion: 1, ratePaise: 2001, quantity: 1, ...overrides });

  it("saves gross-margin Standard pricing for unequal estimates and rejects compounded publication evidence", async () => {
    await pricedSource();
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "owned-price" }, { $set: {
      "payload.subVendorMarginBps": 1500,
      "payload.modeCalculations.sub_vendor": { baseRatePaise: 20000, lowQuantityLimit: "12", impactBps: 1000 }
    } });
    const { server } = app();
    for (const [leadId, quantity, amountPaise, gstPaise, totalPaise] of [
      ["base-impact-one", 1, 25882, 4659, 30500], ["base-impact-two", 2, 51765, 9318, 61100]
    ] as const) {
      const path = `/api/v1/leads/${leadId}/estimate`;
      const response = await request(server).put(path).set(bearer("estimator"))
        .send(estimateInput([line({ quantity, ratePaise: 23529 })])).expect(200);
      const stored = (await EstimateModel.findById(response.body.data.id).lean())!;
      expect(stored).toMatchObject({ subtotalPaise: amountPaise, gstPaise, totalPaise,
        lineItems: [{ ratePaise: 23529, amountPaise, quantity }] });
      await expect(assertCurrentConfiguredPublication(stored as never)).resolves.toBeUndefined();
      const historical = toEstimateSnapshot(stored as never, { clientName: "Synthetic", projectName: leadId, location: "City" } as never);
      const compounded = { ...stored, lineItems: stored.lineItems.map(row => ({ ...row, amountPaise: 25300 * quantity, amount: 253 * quantity })) };
      await expect(assertCurrentConfiguredPublication(compounded as never)).rejects.toMatchObject({ code: "ESTIMATE_CONFIGURATION_CHANGED" });
      const refreshed = (await request(server).get(path).set(bearer("estimator")).expect(200)).body.data;
      expect(refreshed.lineItems[0]).toMatchObject({ amountPaise, quantity });
      expect(historical.lineItems[0].amountPaise).toBe(amountPaise);
      expect(await EstimateModel.findById(response.body.data.id).lean()).toEqual(stored);
    }
  });

  it("keeps recorded history unchanged but blocks publication when current low-quantity policy is missing", async () => {
    await pricedSource();
    const { server } = app();
    const path = "/api/v1/leads/low-quantity-history/estimate";
    const saved = await request(server).put(path).set(bearer("estimator")).send(estimateInput([line()])).expect(200);
    const before = await EstimateModel.findById(saved.body.data.id).lean();
    const frozen = toEstimateSnapshot(before as never, { clientName: "Client", projectName: "Project", location: "City" } as never);
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "owned-price" }, { $unset: { "payload.modeCalculations.sub_vendor.lowQuantityLimit": "" } });
    await expect(assertCurrentConfiguredPublication(before as never)).rejects.toMatchObject({ code: "ESTIMATE_CONFIGURATION_CHANGED" });
    const detail = (await request(server).get(path).set(bearer("estimator")).expect(200)).body.data;
    expect(detail.isIncomplete).toBe(true);
    expect(frozen.lineItems[0]).toMatchObject({ amountPaise: 2001 });
    expect(await EstimateModel.findById(saved.body.data.id).lean()).toEqual(before);
  });

  it("keeps Custom PMC costing available when the Designer must supply the vendor base", async () => {
    await pricedSource();
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "owned-price" }, { $unset: { "payload.modeCalculations.pmc.baseRatePaise": "" } });
    const { server } = app();
    const path = "/api/v1/leads/custom-pmc-base/estimate";
    await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([line({ classification: "special", pricingMode: "pmc", customizationType: "custom", ratePaise: null })])).expect(200);
    const current = (await request(server).get(path).set(bearer("estimator")).expect(200)).body.data;
    expect(current.lineItems[0]).toMatchObject({ configurationTierUnavailable: false, amountPaise: null });
    expect(current.isIncomplete).toBe(true);
  });

  it("refreshes a historical vendor-priced PMC line in place through the Sales workspace save", async () => {
    await pricedSource();
    const [legacy] = await seedHistoricalDraft("old-pmc", [line({ classification: "special", pricingMode: "pmc", ratePaise: 5003 })]);
    const { server } = app();
    const path = "/api/v1/leads/old-pmc/estimate";
    const before = await request(server).get(path).set(bearer("estimator")).expect(200);
    expect(before.body.data.isIncomplete).toBe(true);
    const refreshed = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([{ ...legacy, ratePaise: 750 }], ["basket-a"], 1)).expect(200);
    expect(refreshed.body.data.lineItems[0]).toMatchObject({ id: legacy.id, ratePaise: 750, amountPaise: 750,
      pmcPaymentSplit: { version: 2, vendorPayablePaise: 5003 } });
    expect(refreshed.body.data.isIncomplete).toBe(false);
  });

  it("persists exact configured selling amount before GST and switches to the Signature PMC base", async () => {
    await pricedSource();
    const pmc = { baseRatePaise: 7500, lowQuantityLimit: "150", impactBps: 1000 };
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "owned-price" }, { $set: {
      "payload.modeCalculations.pmc": pmc, "payload.pmcMarginBps": 2000, "payload.subVendorMarginBps": 2500, "payload.modeCalculations.sub_vendor.baseRatePaise": 2001, "payload.modeCalculations.sub_vendor.lowQuantityLimit": "0", "payload.modeCalculations.sub_vendor.impactBps": 0
    } });
    await ProjectModel.collection.insertOne({ _id: "switch-project" as never, assignedEstimatorId: actors.estimator.id,
      estimationWorkflowVersion: 3, estimateRequirementsVersion: 0, estimationFenceEpoch: 0 });
    const { server } = app({ "switch-lead": "switch-project" });
    const catalogue = await request(server).get("/api/v1/estimation/catalogue").set(bearer("estimator")).expect(200);
    const source = catalogue.body.data.items[0].subBaskets[0].mainLines.find((entry: { mainLineId: string }) => entry.mainLineId === "line-a");
    expect(source.tierPricing.signature.pmcPricing).toEqual({ ...pmc, pmcMarginBps: 2000 });
    expect(source.tierPricing.premium.pmcPricing).toBeUndefined();
    const path = "/api/v1/leads/switch-lead/estimate";
    await request(server).put(path).set(bearer("estimator")).send(estimateInput([line({ ratePaise: 2668, quantity: 3 })])).expect(200);
    const reopened = (await request(server).get(path).set(bearer("estimator")).expect(200)).body.data;
    expect(reopened.capabilities.canChangePricingMode).toBe(true);
    expect(reopened.lineItems[0]).toMatchObject({ amountPaise: 8004, ratePaise: 2668 });
    const id = reopened.lineItems[0].id;
    const selected = line({ id, classification: "special", pricingMode: "pmc", ratePaise: 1650, quantity: 100 });
    await request(server).put(path).set(bearer("estimator")).send(estimateInput([selected], ["basket-a"], reopened.version)).expect(200);
    const saved = (await request(server).get(path).set(bearer("estimator")).expect(200)).body.data;
    expect(saved.lineItems[0]).toMatchObject({ id, modeTier: "signature", quantity: 100, pricingMode: "pmc", ratePaise: 1650,
      amountPaise: 165000, pmcVendorPayable: true, pmcMarginSnapshot: { pmcMarginBps: 2000, pmcMarginAmountPaise: 165000, vendorAmountPaise: 825000 } });
    expect(saved).toMatchObject({ subtotalPaise: 165000, gstPaise: 29700, totalPaise: 194700 });
  });

  it("rejects a saved zero-profit draft rate when a current non-PMC base is available", async () => {
    await pricedSource();
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "owned-price" }, { $set: {
      "payload.subVendorMarginBps": 0, "payload.modeCalculations.sub_vendor.baseRatePaise": 12000
    } });
    const { server } = app();
    const path = "/api/v1/leads/owned-price-new/estimate";
    const [history] = await seedHistoricalDraft("owned-price-new", [line({ ratePaise: 0 })]);
    const stale = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([history], ["basket-a"], 1)).expect(400);
    expect(stale.body.error.code).toBe("ESTIMATE_PRICE_READ_ONLY");
    await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([{ ...history, ratePaise: 12000 }], ["basket-a"], 1)).expect(200);
  });

  it("rejects new manual, omitted-origin, forged and manufactured legacy prices without writes", async () => {
    await pricedSource(); const { server } = app(); const path = "/api/v1/leads/owned-price-new/estimate";
    for (const invalid of [line({ rateSource: "manual" }), line({ rateSource: undefined }), line({ ratePaise: 5003 }),
      { catalogueId: "old", roomName: "Living room", specification: "Old", unit: "Each", rate: 20, quantity: 1, included: true },
      { source: "legacy", id: "invented", catalogueId: "old", roomName: "Living room", specification: "Old", unit: "Each", rate: 20, quantity: 1, included: true }]) {
      const response = await request(server).put(path).set(bearer("estimator")).send(estimateInput([invalid])).expect(400);
      expect(response.body.error.code).toBe("ESTIMATE_PRICE_READ_ONLY");
    }
    expect(await EstimateModel.countDocuments({ leadId: "owned-price-new" })).toBe(0);
    const saved = await request(server).put(path).set(bearer("estimator")).send(estimateInput([line()])).expect(200);
    expect(saved.body.data.lineItems[0]).toMatchObject({ ratePaise: 2001, amountPaise: 2001, rateSource: "configuration" });
  });

  it("enforces price ownership for authorized Sales and Designer edits while retaining legitimate tier choices", async () => {
    await pricedSource();
    await ProjectModel.collection.insertOne({ _id: "owned-price-project" as never, assignedEstimatorId: actors.estimator.id,
      primaryDesignerId: actors.designer.id, estimationWorkflowVersion: 3, estimateRequirementsVersion: 0, estimationFenceEpoch: 0 });
    const { server } = app({ "owned-price-staff": "owned-price-project" }); const path = "/api/v1/leads/owned-price-staff/estimate";
    const saved = await request(server).put(path).set(bearer("estimator")).send(estimateInput([line()])).expect(200);
    await EstimateModel.updateOne({ _id: saved.body.data.id }, { $set: { designPlanDesignerId: actors.designer.id, "estimation.phase": "post",
      "estimation.preApproval": { reviewRoundId: "ownership-approval", estimateVersion: 1, approvedAt: new Date().toISOString() } } });
    const before = await EstimateModel.findById(saved.body.data.id).lean();
    for (const actor of ["estimator", "designer"] as const) {
      for (const override of [{ rateSource: "manual", ratePaise: 20 }, { rateSource: undefined, ratePaise: 20 }, { ratePaise: 20 }]) {
        const result = await request(server).put(path).set(bearer(actor)).send(estimateInput([line({ id: saved.body.data.lineItems[0].id, ...override })], ["basket-a"], 1)).expect(400);
        expect(result.body.error.code).toBe("ESTIMATE_PRICE_READ_ONLY");
      }
    }
    expect(await EstimateModel.findById(saved.body.data.id).lean()).toEqual(before);
    const selected = await request(server).put(path).set(bearer("designer"))
      .send(estimateInput([line({ id: saved.body.data.lineItems[0].id, modeTier: "premium", ratePaise: 7011 })], ["basket-a"], 1)).expect(200);
    expect(selected.body.data.lineItems[0]).toMatchObject({ modeTier: "premium", ratePaise: 7011 });
  });

  it("preserves only a real unchanged saved manual snapshot and rejects identity, origin and revision bypasses", async () => {
    await pricedSource(); const { server } = app(); const path = "/api/v1/leads/owned-price-history/estimate";
    const created = await request(server).put(path).set(bearer("estimator")).send(estimateInput([line()])).expect(200);
    // Isolated historical fixture: saved before estimation stopped accepting manual prices.
    await EstimateModel.collection.updateOne({ _id: created.body.data.id }, { $set: {
      "lineItems.0.rateSource": "manual", "lineItems.0.ratePaise": 1234, "lineItems.0.rate": 12.34,
      "lineItems.0.amountPaise": 1234, "lineItems.0.amount": 12.34
    } });
    const history = line({ id: created.body.data.lineItems[0].id, rateSource: "manual", ratePaise: 1234 });
    const before = await EstimateModel.findById(created.body.data.id).lean();
    for (const change of [{ id: undefined }, { id: "fabricated" }, { ratePaise: 1235 }, { revisionId: "fabricated" },
      { itemVersion: 7 }, { revisionVersion: 7 }, { classification: "special" }, { rateSource: "configuration" }, { modeTier: "premium" }]) {
      const result = await request(server).put(path).set(bearer("estimator")).send(estimateInput([{ ...history, ...change }], ["basket-a"], 1)).expect(400);
      expect(result.body.error.code).toBe("ESTIMATE_PRICE_READ_ONLY");
    }
    await request(server).put(path).set(bearer("estimator")).send({ ...estimateInput([{ ...history, roomId: "copy", roomName: "Copy" }], ["basket-a"], 1),
      rooms: [{ id: "copy", label: "Copy" }] }).expect(400);
    await request(server).put(path).set(bearer("estimator")).send({ ...estimateInput([history, { ...history, roomId: "copy", roomName: "Copy" }], ["basket-a"], 1),
      rooms: [{ id: "room-one", label: "Living room" }, { id: "copy", label: "Copy" }] }).expect(400);
    expect(await EstimateModel.findById(created.body.data.id).lean()).toEqual(before);
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "owned-price" }, { $set: { payload: {} } });
    const retained = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([{ ...history, rateSource: undefined, quantity: 2 }], ["basket-a"], 1)).expect(200);
    expect(retained.body.data.lineItems[0]).toMatchObject({ id: history.id, rateSource: "manual", ratePaise: 1234, amountPaise: 2468 });
    const removed = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([{ ...history, included: false }], ["basket-a"], 2)).expect(200);
    expect(removed.body.data.lineItems[0]).toMatchObject({ included: false, ratePaise: 1234, amountPaise: 0 });
    await request(server).put(path).set(bearer("estimator")).send(estimateInput([history], ["basket-a"], 3)).expect(400);
  });

  it("requires the selected method and tier to be positive and exposes the complete method matrix", async () => {
    await pricedSource();
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "owned-price" }, { $set: { "payload.modeCalculations.sub_vendor.baseRatePaise": 0 } });
    const { server } = app();
    const catalogue = await request(server).get("/api/v1/estimation/catalogue").set(bearer("estimator")).expect(200);
    const source = catalogue.body.data.items[0].subBaskets[0].mainLines.find((entry: any) => entry.mainLineId === "line-a");
    expect(source.basePriceAvailability).toEqual({ default: { pmc: false, sub_vendor: false, in_house: false },
      signature: { pmc: true, sub_vendor: false, in_house: false }, premium: { pmc: false, sub_vendor: true, in_house: false },
      functional: { pmc: false, sub_vendor: false, in_house: false } });
    const path = "/api/v1/leads/owned-price-positive/estimate";
    for (const invalid of [line({ ratePaise: 0 }), line({ ratePaise: 5003 })]) {
      await request(server).put(path).set(bearer("estimator")).send(estimateInput([invalid])).expect(400);
    }
    await request(server).put(path).set(bearer("estimator")).send(estimateInput([line({ modeTier: "functional", ratePaise: null })])).expect(409);
    await request(server).put(path).set(bearer("estimator")).send(estimateInput([line({ modeTier: "premium", ratePaise: 7011 })])).expect(200);
  });
});

describe("staff pricing-mode handoff", () => {
  it("rejects post-approval Sales mode resets and replacement while preserving unrelated edits and Designer mode changes", async () => {
    await ProjectModel.collection.insertOne({ _id: "mode-handoff-project" as never, assignedEstimatorId: actors.estimator.id,
      clientId: actors.client.id, estimationWorkflowVersion: 3, estimateRequirementsVersion: 0, estimationFenceEpoch: 0 });
    const { server } = app({ "mode-handoff-lead": "mode-handoff-project" });
    const path = "/api/v1/leads/mode-handoff-lead/estimate";
    const original = configuredLine({ classification: "special", pricingMode: "pmc" });
    await configureFixturePrices([original, configuredLine()]);
    original.ratePaise = 1950;
    const created = await request(server).put(path).set(bearer("estimator")).send(estimateInput([original])).expect(200);
    expect(created.body.data.capabilities.canChangePricingMode).toBe(true);
    const id = created.body.data.id;
    await ProjectModel.updateOne({ _id: "mode-handoff-project" }, { $set: { primaryDesignerId: actors.designer.id } });
    await EstimateModel.updateOne({ _id: id }, { $set: { designPlanDesignerId: actors.designer.id, "estimation.phase": "post",
      "estimation.preApproval": { reviewRoundId: "initial-mode-proof", estimateVersion: 1, approvedAt: new Date().toISOString() } } });
    const before = await EstimateModel.findById(id).lean();
    const changed = { ...original, pricingMode: "sub_vendor", ratePaise: 12999 };
    const blocked = await request(server).put(path).set(bearer("estimator")).send(estimateInput([changed], ["basket-a"], 1)).expect(403);
    expect(blocked.body.error.code).toBe("ESTIMATE_PRICING_MODE_FORBIDDEN");
    await request(server).put(path).set(bearer("estimator")).send(estimateInput([{ ...changed, classification: "standard" }], ["basket-a"], 1)).expect(403);
    await request(server).put(path).set(bearer("estimator")).send(estimateInput([], ["basket-a"], 1)).expect(403);
    expect(await EstimateModel.findById(id).lean()).toEqual(before);
    const unchanged = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([{ ...original, quantity: 2 }], ["basket-a"], 1)).expect(200);
    expect(unchanged.body.data).toMatchObject({ version: 2, capabilities: { canChangePricingMode: false }, lineItems: [{ pricingMode: "pmc", quantity: 2 }] });
    const designerSaved = await request(server).put(path).set(bearer("designer"))
      .send(estimateInput([changed], ["basket-a"], 2)).expect(200);
    expect(designerSaved.body.data).toMatchObject({ version: 3, capabilities: { canChangePricingMode: true }, lineItems: [{ pricingMode: "sub_vendor" }] });
  });
});

function componentPreviewInput(line: Record<string, any>) {
  return { lines: [{
    key: `${line.roomId}:${line.mainLineId}`, mainLineId: line.mainLineId, roomId: line.roomId, pricingMode: "in_house", rateSource: "configuration",
    modeTier: line.modeTier ?? "signature", selectedInHouseComponentIds: line.selectedInHouseComponentIds, quantity: line.quantity,
    revisionId: line.revisionId, itemVersion: line.itemVersion, revisionVersion: line.revisionVersion, uomId: line.uomId,
    ...(line.dimensions ? { dimensions: line.dimensions, expectedDimensionRule: line.expectedDimensionRule } : {})
  }] };
}
async function previewedComponentLine(server: ReturnType<typeof app>["server"], leadId: string, line: Record<string, any>) {
  const response = await request(server).post(`/api/v1/leads/${leadId}/estimate/in-house-preview`).set(bearer("estimator"))
    .send(componentPreviewInput(line)).expect(200);
  expect(response.body.data.lines[0].state).toBe("ready");
  return { ...line, ratePaise: null, pricingBasis: "in_house_components_v1", componentPricingFingerprint: response.body.data.lines[0].componentPricing.inputFingerprint };
}

type FixtureItem = {
  id: string;
  status: "draft" | "active" | "inactive" | "archived";
  revisionStatus?: "draft" | "active";
  itemType?: "main_line" | "temporary";
  subBasketId: string | null;
  basketId?: string;
  uomId?: string;
  itemVersion?: number;
  revisionVersion?: number;
  percentage?: number;
  completeSections?: string[];
};

async function seedFixtureItem(input: FixtureItem) {
  const revisionId = `revision-${input.id}`;
  const revisionStatus = input.revisionStatus ?? (input.status === "draft" ? "draft" : "active");
  await AiEstimatorKnowledgeMainLineModel.collection.insertOne({
    _id: input.id, basketId: input.basketId ?? "basket-a", subBasketId: input.subBasketId,
    name: input.id, displayOrder: 20, itemType: input.itemType ?? "main_line",
    status: input.status, version: input.itemVersion ?? 2,
    activeRevisionId: revisionStatus === "active" ? revisionId : null,
    draftRevisionId: revisionStatus === "draft" ? revisionId : null
  } as never);
  await AiEstimatorKnowledgeRevisionModel.collection.insertOne({
    _id: revisionId, mainLineId: input.id, status: revisionStatus,
    version: input.revisionVersion ?? 3,
    completeness: {
      percentage: input.percentage ?? 75,
      sections: (input.completeSections ?? ["overview", "advanced", "recommendations"])
        .map((sectionKey) => ({ sectionKey, state: "complete" }))
    }
  } as never);
  await AiEstimatorKnowledgeSectionModel.collection.insertOne({
    _id: `overview-${input.id}`, mainLineId: input.id, revisionId,
    sectionKey: "overview", payload: { uomId: input.uomId ?? "uom-ea" }
  } as never);
  return revisionId;
}

async function seedCurrentDraftDesignSection(section: Record<string, unknown>) {
  await AiEstimatorKnowledgeRevisionModel.collection.insertOne({
    _id: "design-draft-revision", mainLineId: "line-a", status: "draft", version: 2
  } as never);
  await AiEstimatorKnowledgeMainLineModel.collection.updateOne({ _id: "line-a" }, { $set: { draftRevisionId: "design-draft-revision" } });
  // Native inserts preserve legacy missing payloads instead of applying schema defaults.
  await AiEstimatorKnowledgeSectionModel.collection.insertMany([
    { _id: "overview-design-draft", mainLineId: "line-a", revisionId: "design-draft-revision",
      sectionKey: "overview", payload: { uomId: "uom-sq" } },
    { _id: "design-active", mainLineId: "line-a", revisionId: "revision-a", sectionKey: "design",
      applicability: "configured", payload: { answers: { stockCheck: true } } },
    { _id: "design-draft", mainLineId: "line-a", revisionId: "design-draft-revision", sectionKey: "design", ...section }
  ] as never[]);
}

describe("estimator tier details", { timeout: 30_000 }, () => {
  const detailPayload = (name: string, brand: string) => ({
    specifications: [{ id: "shared-spec", name, brandId: "shared-brand", description: "PRIVATE_SPEC_DESCRIPTION", value: "PRIVATE_TYPED_VALUE" }],
    brands: [{ id: "shared-brand", name: brand, description: "PRIVATE_BRAND_DESCRIPTION" }],
    internalVendorNotes: "PRIVATE_NOTES", costPaise: 991122
  });
  const detailResult = (name: string, brand: string) => ({ specifications: [
    { id: "shared-spec", name, brands: [{ id: "shared-brand", name: brand }] }
  ] });

  it("projects root and named tier details with local-ID isolation and preserves financial values", async () => {
    await configureFixturePrices([configuredLine(), configuredLine({
      mainLineId: "line-b", revisionId: "revision-b", ratePaise: 23100
    })]);
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "overview-a" }, {
      $set: { "payload.applicableTiers": ["signature", "premium", "functional"] }
    });
    const before = await resolveEstimatorCatalogueLines(["line-a", "line-b"]);
    await AiEstimatorKnowledgeSectionModel.collection.insertMany([
      { _id: "details-a", mainLineId: "line-a", revisionId: "revision-a", sectionKey: "pricing", applicability: "configured", payload: {
        ...detailPayload("Signature board", "Brand S"), tierConfigurations: {
          premium: { applicability: "configured", payload: detailPayload("Premium board", "Brand P") },
          functional: { applicability: "configured", payload: detailPayload("Functional board", "Brand F") },
          default: { applicability: "configured", payload: detailPayload("PRIVATE_DEFAULT", "PRIVATE_DEFAULT_BRAND") }
        }
      } },
      { _id: "details-b", mainLineId: "line-b", revisionId: "revision-b", sectionKey: "pricing", applicability: "configured",
        payload: detailPayload("Other line board", "Other line brand") }
    ] as never[]);
    const { server } = app();
    const response = await request(server).get("/api/v1/estimation/catalogue").set(bearer("estimator")).expect(200);
    const lines = response.body.data.items.flatMap((basket: any) => basket.subBaskets.flatMap((sub: any) => sub.mainLines));
    const first = lines.find((line: any) => line.mainLineId === "line-a");
    const other = lines.find((line: any) => line.mainLineId === "line-b");
    expect(first.tierDetails).toEqual({ signature: detailResult("Signature board", "Brand S"),
      premium: detailResult("Premium board", "Brand P"), functional: detailResult("Functional board", "Brand F") });
    expect(other.tierDetails).toEqual({ signature: detailResult("Other line board", "Other line brand") });
    for (const line of [first, other]) {
      expect(line.modeBaseRatesPaise).toEqual(before.get(line.mainLineId)!.line.modeBaseRatesPaise);
      expect(line.revisionId).toBe(before.get(line.mainLineId)!.line.revisionId);
      expect(line.hasConfiguredBasePrice).toBe(before.get(line.mainLineId)!.line.hasConfiguredBasePrice);
      expect(JSON.stringify(line)).not.toMatch(/PRIVATE_|991122/);
    }
  });

  it("resolves empty tiers from Mode without changing prices or mixing Main Line brands", async () => {
    await configureFixturePrices([configuredLine(), configuredLine({
      mainLineId: "line-b", revisionId: "revision-b", ratePaise: 23100
    })]);
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "overview-a" }, {
      $set: { "payload.applicableTiers": ["signature", "premium", "functional"] }
    });
    const before = await resolveEstimatorCatalogueLines(["line-a", "line-b"]);
    const firstMode = detailPayload("Mode board", "Mode brand");
    await AiEstimatorKnowledgeSectionModel.collection.insertMany([
      { _id: "fallback-a", mainLineId: "line-a", revisionId: "revision-a", sectionKey: "pricing", applicability: "configured", payload: {
        specifications: [], brands: [{ id: "shared-brand", name: "Do not borrow root brand" }], tierConfigurations: {
          default: { applicability: "configured", payload: {
            ...firstMode,
            specifications: [...firstMode.specifications, { id: "second-spec", name: "Mode finish", brandId: "second-brand" }],
            brands: [...firstMode.brands, { id: "second-brand", name: "Mode finish brand" }]
          } }, functional: { applicability: "configured", payload: { specifications: [] } }
        }
      } },
      { _id: "fallback-b", mainLineId: "line-b", revisionId: "revision-b", sectionKey: "pricing", applicability: "not_configured", payload: {
        tierConfigurations: { default: { applicability: "configured", payload: detailPayload("Other Mode board", "Other Mode brand") } }
      } }
    ] as never[]);
    const { server } = app();
    const response = await request(server).get("/api/v1/estimation/catalogue").set(bearer("estimator")).expect(200);
    const lines = response.body.data.items.flatMap((basket: any) => basket.subBaskets.flatMap((sub: any) => sub.mainLines));
    const first = lines.find((line: any) => line.mainLineId === "line-a");
    const second = lines.find((line: any) => line.mainLineId === "line-b");
    const expected = { specifications: [
      ...detailResult("Mode board", "Mode brand").specifications,
      { id: "second-spec", name: "Mode finish", brands: [{ id: "second-brand", name: "Mode finish brand" }] }
    ] };
    expect(first.tierDetails).toEqual({ signature: expected, premium: expected, functional: expected });
    expect(second.tierDetails).toEqual({ signature: detailResult("Other Mode board", "Other Mode brand") });
    for (const line of [first, second]) {
      const original = before.get(line.mainLineId)!.line;
      expect(line.modeBaseRatesPaise).toEqual(original.modeBaseRatesPaise);
      expect(line.basePriceAvailability).toEqual(original.basePriceAvailability);
      expect(line.hasConfiguredBasePrice).toBe(original.hasConfiguredBasePrice);
      expect(line.revisionId).toBe(original.revisionId);
      expect(JSON.stringify(line)).not.toMatch(/PRIVATE_|991122|Do not borrow/);
    }
  });

  it("uses current draft tier and Mode details without borrowing an active payload", async () => {
    await AiEstimatorKnowledgeSectionModel.collection.insertOne({ _id: "details-active" as never,
      mainLineId: "line-a", revisionId: "revision-a", sectionKey: "pricing", applicability: "configured",
      payload: { ...detailPayload("Old active board", "Old brand"), tierConfigurations: {
        premium: { applicability: "configured", payload: detailPayload("Old premium", "Old premium brand") }
      } } });
    await AiEstimatorKnowledgeMainLineModel.updateOne({ _id: "line-a" }, { $set: { draftRevisionId: "details-draft", version: 2 } });
    await AiEstimatorKnowledgeRevisionModel.collection.insertOne({ _id: "details-draft" as never,
      mainLineId: "line-a", status: "draft", version: 2 });
    await AiEstimatorKnowledgeSectionModel.collection.insertMany([
      { _id: "details-draft-overview", mainLineId: "line-a", revisionId: "details-draft", sectionKey: "overview",
        payload: { uomId: "uom-sq", applicableTiers: ["signature", "premium", "functional"] } },
      { _id: "details-draft-pricing", mainLineId: "line-a", revisionId: "details-draft", sectionKey: "pricing", applicability: "configured",
        payload: { ...detailPayload("Draft board", "Draft brand"), tierConfigurations: {
          default: { applicability: "configured", payload: detailPayload("Default board", "Default brand") },
          functional: { applicability: "configured", payload: { specifications: [] } }
        } } }
    ] as never[]);
    const current = () => resolveEstimatorCatalogueLines(["line-a"]);
    expect((await current()).get("line-a")!.line).toMatchObject({ revisionId: "details-draft", revisionStatus: "draft",
      tierDetails: { signature: detailResult("Draft board", "Draft brand"),
        premium: detailResult("Default board", "Default brand"), functional: detailResult("Default board", "Default brand") } });
    await AiEstimatorKnowledgeSectionModel.deleteOne({ _id: "details-draft-pricing" });
    expect((await current()).get("line-a")!.line).toMatchObject({ revisionId: "details-draft",
      tierDetails: { signature: null, premium: null, functional: null } });
  });

  it("limits temporary-item Mode fallback to applicable tiers and does not hide invalid retained data", async () => {
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "overview-temp" }, {
      $set: { "payload.applicableTiers": ["signature", "premium", "functional"] }
    });
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "overview-temp-direct" }, {
      $set: { "payload.applicableTiers": ["premium"] }
    });
    await AiEstimatorKnowledgeSectionModel.collection.insertMany([
      { _id: "fallback-temp", mainLineId: "line-temp", revisionId: "revision-temp", sectionKey: "pricing", applicability: "configured", payload: {
        specifications: [], tierConfigurations: {
          default: { applicability: "configured", payload: detailPayload("Temporary Mode", "Temporary brand") },
          premium: { applicability: "configured", payload: { specifications: [{ id: "broken", name: "Broken", brandId: "a", brandIds: ["a"] }] } },
          functional: { applicability: "not_configured", payload: detailPayload("Retained tier", "Retained brand") }
        }
      } },
      { _id: "fallback-temp-direct", mainLineId: "line-temp-direct", revisionId: "revision-temp-direct", sectionKey: "pricing", applicability: "configured", payload: {
        specifications: [], tierConfigurations: {
          default: { applicability: "configured", payload: detailPayload("Direct Mode", "Direct brand") }
        }
      } }
    ] as never[]);
    const resolved = await resolveEstimatorCatalogueLines(["line-temp", "line-temp-direct"]);
    expect(resolved.get("line-temp")!.line).toMatchObject({ itemType: "temporary", tierDetails: {
      signature: detailResult("Temporary Mode", "Temporary brand"), premium: null, functional: null
    } });
    expect(resolved.get("line-temp-direct")!.line.tierDetails).toEqual({ premium: detailResult("Direct Mode", "Direct brand") });
  });

  it("keeps temporary items, configured empty lists, and unresolved brands discoverable while isolating malformed tiers", async () => {
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "overview-temp" }, {
      $set: { "payload.applicableTiers": ["signature", "premium", "functional"] }
    });
    await AiEstimatorKnowledgeSectionModel.collection.insertMany([
      { _id: "details-temp", mainLineId: "line-temp", revisionId: "revision-temp", sectionKey: "pricing", applicability: "configured", payload: {
        specifications: [{ id: "first", name: "Boards", brandIds: ["second-brand", "missing", "duplicate"] }, { id: "second", name: "Unbranded" }],
        brands: [{ id: "second-brand", name: "Known brand" }, { id: "duplicate", name: "A" }, { id: "duplicate", name: "B" }],
        tierConfigurations: {
          premium: { applicability: "configured", payload: { specifications: [{ id: "a", name: "Broken", brandId: "one", brandIds: ["two"] }] } },
          functional: { applicability: "not_configured", payload: detailPayload("Retained but unavailable", "Unused") }
        }
      } },
      { _id: "details-temp-direct", mainLineId: "line-temp-direct", revisionId: "revision-temp-direct", sectionKey: "pricing", applicability: "configured", payload: { specifications: [] } }
    ] as never[]);
    const resolved = await resolveEstimatorCatalogueLines(["line-temp", "line-temp-direct"]);
    expect(resolved.size).toBe(2);
    expect(resolved.get("line-temp")!.line).toMatchObject({ itemType: "temporary", tierDetails: {
      signature: { specifications: [
        { id: "first", name: "Boards", brands: [{ id: "second-brand", name: "Known brand" }, { id: "missing", name: null }, { id: "duplicate", name: null }] },
        { id: "second", name: "Unbranded", brands: [] }
      ] }, premium: null, functional: null
    } });
    expect(resolved.get("line-temp-direct")!.line).toMatchObject({ itemType: "temporary", subBasketId: null,
      tierDetails: { signature: { specifications: [] } } });
  });

  it("rejects a pricing section belonging to another Main Line and excludes deselected tiers", async () => {
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "overview-b" }, {
      $set: { "payload.applicableTiers": ["premium"] }
    });
    await AiEstimatorKnowledgeSectionModel.collection.insertMany([
      { _id: "details-wrong-line", mainLineId: "line-b", revisionId: "revision-a", sectionKey: "pricing", applicability: "configured", payload: detailPayload("Wrong line", "Wrong brand") },
      { _id: "details-only-premium", mainLineId: "line-b", revisionId: "revision-b", sectionKey: "pricing", applicability: "configured", payload: {
        ...detailPayload("Deselected Signature", "Hidden brand"), tierConfigurations: {
          premium: { applicability: "configured", payload: detailPayload("Selected Premium", "Right brand") }
        }
      } }
    ] as never[]);
    const resolved = await resolveEstimatorCatalogueLines(["line-a", "line-b"]);
    expect(resolved.get("line-a")!.line.tierDetails).toEqual({ signature: null });
    expect(resolved.get("line-b")!.line.tierDetails).toEqual({ premium: detailResult("Selected Premium", "Right brand") });
  });
});

describe("estimator tier description", { timeout: 30_000 }, () => {
  const scope = (payload: Record<string, unknown>, applicability = "configured") => ({ applicability, payload });
  const configuration = (name: string) => ({ id: "same-pmc", modeKind: "pmc", fields: [],
    inclusions: [{ id: "same-item", name, selected: true }], exclusions: [] });

  it("projects only selected-tier saved paragraphs without changing prices or stored data", async () => {
    await configureFixturePrices([configuredLine(), configuredLine({ mainLineId: "line-b", revisionId: "revision-b", ratePaise: 23100 })]);
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "overview-a" }, { $set: { "payload.applicableTiers": ["signature", "premium", "functional"] } });
    const before = await resolveEstimatorCatalogueLines(["line-a", "line-b"]);
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "fixture-price-revision-a" }, { $set: {
      "payload.modeDescription": "Signature wiring.\nInclusions: none.",
      "payload.modeConfigurations": [configuration("Signature transport")],
      "payload.tierConfigurations.premium": scope({ modeDescription: "Premium wiring.", modeConfigurations: [configuration("Premium installation")] }),
      "payload.tierConfigurations.default": scope({ modeDescription: "Mode wiring paragraph." }),
      "payload.internalVendorNotes": "PRIVATE_DESCRIPTION_NOTE"
    } });
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "fixture-price-revision-b" }, { $set: {
      "payload.modeConfigurations": [configuration("Cabinet delivery")]
    } });
    const stored = JSON.stringify(await AiEstimatorKnowledgeSectionModel.find({ sectionKey: "advanced" }).sort({ _id: 1 }).lean());
    const { server } = app();
    const response = await request(server).get("/api/v1/estimation/catalogue").set(bearer("estimator")).expect(200);
    const lines = response.body.data.items.flatMap((basket: any) => basket.subBaskets.flatMap((sub: any) => sub.mainLines));
    const wiring = lines.find((line: any) => line.mainLineId === "line-a");
    const cabinet = lines.find((line: any) => line.mainLineId === "line-b");
    expect(wiring.tierDescriptions).toEqual({
      signature: "Signature wiring.\nInclusions: none.",
      premium: "Premium wiring.",
      functional: null
    });
    expect(cabinet.tierDescriptions).toEqual({ signature: null });
    for (const line of [wiring, cabinet]) {
      const previous = before.get(line.mainLineId)!.line;
      expect(line.modeBaseRatesPaise).toEqual(previous.modeBaseRatesPaise);
      expect(line.basePriceAvailability).toEqual(previous.basePriceAvailability);
      expect(line.tierDetails).toEqual(previous.tierDetails);
      expect(JSON.stringify(line)).not.toMatch(/PRIVATE_DESCRIPTION_NOTE|modeConfigurations|same-pmc|same-item/);
    }
    expect(JSON.stringify(await AiEstimatorKnowledgeSectionModel.find({ sectionKey: "advanced" }).sort({ _id: 1 }).lean())).toBe(stored);
  });

  it("keeps internal specification fallback independent from selected-tier-only descriptions", async () => {
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "overview-a" }, { $set: { "payload.applicableTiers": ["signature", "premium", "functional"] } });
    await AiEstimatorKnowledgeSectionModel.collection.insertMany([
      { _id: "paragraphs", mainLineId: "line-a", revisionId: "revision-a", sectionKey: "advanced", ...scope({
        modeDescription: "Signature paragraph", tierConfigurations: { default: scope({ modeDescription: "Mode paragraph" }) }
      }) },
      { _id: "paragraph-specs", mainLineId: "line-a", revisionId: "revision-a", sectionKey: "pricing", ...scope({
        tierConfigurations: {
          default: scope({ specifications: [{ id: "mode-spec", name: "Mode board" }] }),
          premium: scope({ specifications: [{ id: "premium-spec", name: "Premium board" }] }),
          functional: scope({ specifications: "invalid" })
        }
      }) }
    ] as never[]);
    const line = (await resolveEstimatorCatalogueLines(["line-a"])).get("line-a")!.line;
    expect(line.tierDescriptions).toEqual({ signature: "Signature paragraph", premium: null, functional: null });
    expect(line.tierDetails).toEqual({ signature: { specifications: [{ id: "mode-spec", name: "Mode board", brands: [] }] },
      premium: { specifications: [{ id: "premium-spec", name: "Premium board", brands: [] }] }, functional: null });
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "paragraphs" }, { $set: { "payload.modeDescription": false } });
    const invalid = (await resolveEstimatorCatalogueLines(["line-a"])).get("line-a")!.line;
    expect(invalid.tierDescriptions?.signature).toBeNull();
    expect(invalid.tierDetails).toEqual(line.tierDetails);
  });

  it("uses current draft descriptions and never borrows the active revision when the draft loses them", async () => {
    await AiEstimatorKnowledgeSectionModel.collection.insertOne({ _id: "old-paragraph" as never,
      mainLineId: "line-a", revisionId: "revision-a", sectionKey: "advanced", ...scope({ modeDescription: "Old active paragraph" }) });
    await AiEstimatorKnowledgeMainLineModel.updateOne({ _id: "line-a" }, { $set: { draftRevisionId: "paragraph-draft", version: 2 } });
    await AiEstimatorKnowledgeRevisionModel.collection.insertOne({ _id: "paragraph-draft" as never,
      mainLineId: "line-a", status: "draft", version: 2 });
    await AiEstimatorKnowledgeSectionModel.collection.insertMany([
      { _id: "paragraph-overview", mainLineId: "line-a", revisionId: "paragraph-draft", sectionKey: "overview", payload: {
        uomId: "uom-sq", applicableTiers: ["signature", "premium", "functional"]
      } },
      { _id: "draft-paragraph", mainLineId: "line-a", revisionId: "paragraph-draft", sectionKey: "advanced", ...scope({
        modeDescription: "Current draft paragraph", tierConfigurations: { default: scope({ modeDescription: "Current draft Mode" }) }
      }) }
    ] as never[]);
    expect((await resolveEstimatorCatalogueLines(["line-a"])).get("line-a")!.line).toMatchObject({ revisionId: "paragraph-draft",
      tierDescriptions: { signature: "Current draft paragraph", premium: null, functional: null } });
    await AiEstimatorKnowledgeSectionModel.deleteOne({ _id: "draft-paragraph" });
    expect((await resolveEstimatorCatalogueLines(["line-a"])).get("line-a")!.line).toMatchObject({ revisionId: "paragraph-draft",
      tierDescriptions: { signature: null, premium: null, functional: null } });
  });

  it("filters applicable temporary tiers and keeps invalid or disabled retained paragraphs unavailable", async () => {
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "overview-temp" }, { $set: { "payload.applicableTiers": ["signature", "premium", "functional"] } });
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "overview-temp-direct" }, { $set: { "payload.applicableTiers": ["premium"] } });
    await AiEstimatorKnowledgeSectionModel.collection.insertMany([
      { _id: "temp-paragraph", mainLineId: "line-temp", revisionId: "revision-temp", sectionKey: "advanced", ...scope({ tierConfigurations: {
        default: scope({ modeDescription: "Temporary Mode paragraph" }),
        premium: scope({ modeDescription: 12 }),
        functional: scope({ modeDescription: "Retained paragraph" }, "not_configured")
      } }) },
      { _id: "temp-direct-paragraph", mainLineId: "line-temp-direct", revisionId: "revision-temp-direct", sectionKey: "advanced", ...scope({
        modeDescription: "Deselected Signature paragraph", tierConfigurations: { premium: scope({ modeDescription: "Direct Premium paragraph" }) }
      }) }
    ] as never[]);
    const rows = await resolveEstimatorCatalogueLines(["line-temp", "line-temp-direct"]);
    expect(rows.get("line-temp")!.line).toMatchObject({ itemType: "temporary", tierDescriptions: {
      signature: null, premium: null, functional: null
    } });
    expect(rows.get("line-temp-direct")!.line.tierDescriptions).toEqual({ premium: "Direct Premium paragraph" });
  });

  it("rejects a description section belonging to another Main Line", async () => {
    await AiEstimatorKnowledgeSectionModel.collection.insertOne({ _id: "wrong-paragraph" as never,
      mainLineId: "line-b", revisionId: "revision-a", sectionKey: "advanced", ...scope({ modeDescription: "Wrong line paragraph" }) });
    const line = (await resolveEstimatorCatalogueLines(["line-a"])).get("line-a")!.line;
    expect(line.tierDescriptions).toEqual({ signature: null });
    expect(line.mainLineId).toBe("line-a");
  });
});

describe("room applicability in estimation", () => {
  it("projects the current revision and treats a missing draft restriction as unrestricted", async () => {
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "overview-a" }, { $set: { "payload.applicableRoomCategories": ["bedroom", "living"] } });
    expect((await resolveEstimatorCatalogueLines(["line-a"])).get("line-a")!.line.applicableRoomCategories).toEqual(["bedroom", "living"]);
    await AiEstimatorKnowledgeRevisionModel.collection.insertOne({ _id: "rooms-draft", mainLineId: "line-a", status: "draft", version: 2 } as never);
    await AiEstimatorKnowledgeMainLineModel.updateOne({ _id: "line-a" }, { $set: { draftRevisionId: "rooms-draft" } });
    await AiEstimatorKnowledgeSectionModel.collection.insertOne({ _id: "rooms-overview", mainLineId: "line-a",
      revisionId: "rooms-draft", sectionKey: "overview", payload: { uomId: "uom-ea" } } as never);
    const response = await request(app().server).get("/api/v1/estimation/catalogue").set(bearer("estimator")).expect(200);
    const lines = response.body.data.items.flatMap((basket: any) => basket.subBaskets.flatMap((sub: any) => sub.mainLines));
    expect(lines.find((line: any) => line.mainLineId === "line-a")).toMatchObject({ revisionId: "rooms-draft", applicableRoomCategories: [] });
  });

  it("rejects a restricted room assignment and preserves a saved snapshot through narrowing and removal", async () => {
    const path = "/api/v1/leads/room-applicability/estimate";
    const { server } = app();
    await configureFixturePrices();
    const restrict = (categories: string[]) => AiEstimatorKnowledgeSectionModel.updateOne({ _id: "overview-a" },
      { $set: { "payload.applicableRoomCategories": categories } });
    const put = (line: Record<string, unknown>, typeId: string, version?: number) => request(server).put(path)
      .set(bearer("estimator")).send({ ...estimateInput([line], ["basket-a"], version), rooms: [{ id: "room-one", label: "Living room", typeId }] });
    await restrict(["bedroom", "living"]);
    const initial = configuredLine();
    const rejected = await put(initial, "kitchen").expect(400);
    expect(rejected.body.error.code).toBe("ESTIMATE_ROOM_NOT_APPLICABLE");
    const saved = (await put(initial, "living").expect(200)).body.data;
    const prior = saved.lineItems[0];
    await restrict(["kitchen"]);
    const command = { ...initial, id: prior.id };
    const reread = (await request(server).get(path).set(bearer("estimator")).expect(200)).body.data;
    expect(reread.lineItems[0]).toMatchObject({ roomMismatch: true, amountPaise: prior.amountPaise });
    const preserved = (await put(command, "living", saved.version).expect(200)).body.data;
    expect(preserved.lineItems[0]).toMatchObject({ id: prior.id, roomMismatch: true, amountPaise: prior.amountPaise });
    await expect(assertCurrentConfiguredPublication(preserved)).rejects.toMatchObject({ code: "ESTIMATE_ROOM_NOT_APPLICABLE" });
    const removed = (await put({ ...command, included: false }, "living", preserved.version).expect(200)).body.data;
    await expect(assertCurrentConfiguredPublication(removed)).resolves.toBeUndefined();
    expect(removed.lineItems[0]).toMatchObject({ id: prior.id, included: false, amountPaise: 0 });
    expect((await put(command, "living", removed.version).expect(400)).body.error.code).toBe("ESTIMATE_ROOM_NOT_APPLICABLE");
  });
});

describe("estimator default-display metadata", { timeout: 30_000 }, () => {
  it("projects explicit booleans for all item kinds without filtering non-default or unpriced sources", async () => {
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "overview-a" }, { $set: { "payload.showByDefault": true } });
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "overview-b" }, { $set: { "payload.showByDefault": false } });
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "overview-temp" }, { $set: { "payload.showByDefault": true } });
    await seedFixtureItem({ id: "malformed-default", status: "active", subBasketId: "sub-a" });
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "overview-malformed-default" }, { $set: { "payload.showByDefault": "true" } });
    const before = await AiEstimatorKnowledgeSectionModel.find({ sectionKey: "overview" }).sort({ _id: 1 }).lean();
    const response = await request(app().server).get("/api/v1/estimation/catalogue").set(bearer("estimator")).expect(200);
    const all = response.body.data.items.flatMap((basket: any) => [
      ...basket.directTemporaryItems, ...basket.subBaskets.flatMap((sub: any) => [...sub.mainLines, ...sub.temporaryItems])
    ]);
    const expected = { "line-a": true, "line-b": false, "line-temp": true, "line-temp-direct": false, "malformed-default": false };
    const resolved = await resolveEstimatorCatalogueLines(Object.keys(expected));
    for (const [mainLineId, showByDefault] of Object.entries(expected)) {
      expect(all.find((line: any) => line.mainLineId === mainLineId)).toMatchObject({ showByDefault });
      expect(resolved.get(mainLineId)?.line).toMatchObject({ showByDefault });
    }
    expect(resolved.get("line-a")?.line).toMatchObject({ showByDefault: true, hasConfiguredBasePrice: false });
    expect(await AiEstimatorKnowledgeSectionModel.find({ sectionKey: "overview" }).sort({ _id: 1 }).lean()).toEqual(before);
  });

  it.each([
    { active: true, draft: false },
    { active: true, draft: undefined },
    { active: false, draft: true }
  ])("uses draft default display $draft instead of active $active with the same current UOM", async ({ active, draft }) => {
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "overview-a" }, { $set: { "payload.showByDefault": active } });
    await AiEstimatorKnowledgeRevisionModel.collection.insertOne({ _id: "default-display-draft", mainLineId: "line-a", status: "draft", version: 2 } as never);
    await AiEstimatorKnowledgeMainLineModel.collection.updateOne({ _id: "line-a" }, { $set: { draftRevisionId: "default-display-draft" } });
    await AiEstimatorKnowledgeSectionModel.collection.insertOne({ _id: "overview-default-display-draft", mainLineId: "line-a",
      revisionId: "default-display-draft", sectionKey: "overview", payload: { uomId: "uom-ea", ...(draft === undefined ? {} : { showByDefault: draft }) } } as never);
    const projected = (await resolveEstimatorCatalogueLines(["line-a"])).get("line-a")!.line;
    expect(projected).toMatchObject({ revisionId: "default-display-draft", revisionVersion: 2,
      showByDefault: draft === true, uom: { id: "uom-ea" } });
    const response = await request(app().server).get("/api/v1/estimation/catalogue").set(bearer("estimator")).expect(200);
    const lines = response.body.data.items.flatMap((basket: any) => basket.subBaskets.flatMap((sub: any) => sub.mainLines));
    expect(lines.find((line: any) => line.mainLineId === "line-a")).toMatchObject({ revisionId: "default-display-draft", showByDefault: draft === true });
  });

  it("accepts explicit non-default additions and preserves saved rows, totals and frozen snapshots when defaults change", async () => {
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "overview-a" }, { $set: { "payload.showByDefault": true } });
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "overview-b" }, { $set: { "payload.showByDefault": false } });
    const lines = [configuredLine(), configuredLine({ catalogueId: "line-b", mainLineId: "line-b", mainBasketId: "basket-b",
      subBasketId: "sub-b", revisionId: "revision-b", uomId: "uom-ea", quantity: 2, ratePaise: 5003 })];
    await configureFixturePrices(lines);
    const { server } = app();
    const path = "/api/v1/leads/default-display-saved/estimate";
    const saved = await request(server).put(path).set(bearer("estimator")).send(estimateInput(lines, ["basket-a", "basket-b"])).expect(200);
    const stored = await EstimateModel.findById(saved.body.data.id).lean();
    const amounts = { subtotalPaise: 26255, gstPaise: 4726, totalPaise: 31000, roundOffPaise: 19 };
    expect(stored).toMatchObject(amounts);
    const frozen = toEstimateSnapshot(stored as never, { clientName: "Client", projectName: "Project", location: "City" } as never);
    expect(frozen.lineItems).toHaveLength(2);
    for (const line of frozen.lineItems) expect(line).not.toHaveProperty("showByDefault");
    for (const line of saved.body.data.lineItems) expect(line).not.toHaveProperty("showByDefault");
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "overview-a" }, { $set: { "payload.showByDefault": false } });
    const current = await request(server).get(path).set(bearer("estimator")).expect(200);
    expect(current.body.data.lineItems.map((line: any) => ({ id: line.id, mainLineId: line.mainLineId, included: line.included,
      quantity: line.quantity, amountPaise: line.amountPaise }))).toEqual(saved.body.data.lineItems.map((line: any) => ({
      id: line.id, mainLineId: line.mainLineId, included: line.included, quantity: line.quantity, amountPaise: line.amountPaise
    })));
    expect(current.body.data).toMatchObject(amounts);
    expect(await EstimateModel.findById(saved.body.data.id).lean()).toEqual(stored);
    expect(frozen).toMatchObject(amounts);
    expect((await resolveEstimatorCatalogueLines(["line-a", "line-b"])).size).toBe(2);
  });
});

describe("estimator configured catalogue and estimate", { timeout: 30_000 }, () => {

  it("projects positive base presence from any saved Configuration scope and preserves every source row", async () => {
    const fixtures = [
      { id: "price-default", scope: "default", value: 1023 },
      { id: "price-signature", scope: "signature", value: 2345 },
      { id: "price-premium", scope: "premium", value: 3456 },
      { id: "price-functional", scope: "functional", value: 1 },
      { id: "price-zero", scope: "default", value: 0 }
    ];
    for (const fixture of fixtures) {
      await AiEstimatorKnowledgeMainLineModel.collection.insertOne({ _id: fixture.id as never, name: fixture.id,
        basketId: "basket-a", subBasketId: "sub-a", itemType: "main_line", displayOrder: 20, status: "active", version: 1,
        activeRevisionId: `revision-${fixture.id}` });
      await AiEstimatorKnowledgeRevisionModel.collection.insertOne({ _id: `revision-${fixture.id}` as never,
        mainLineId: fixture.id, status: "active", version: 1 });
      const priced = { modeCalculations: { sub_vendor: { lowQuantityLimit: "0", impactBps: 0, baseRatePaise: fixture.value } } };
      await AiEstimatorKnowledgeSectionModel.collection.insertMany([
        { _id: `overview-${fixture.id}` as never, mainLineId: fixture.id, revisionId: `revision-${fixture.id}`,
          sectionKey: "overview", payload: { uomId: "uom-ea", applicableTiers: ["signature"] } },
        { _id: `advanced-${fixture.id}` as never, mainLineId: fixture.id, revisionId: `revision-${fixture.id}`,
          sectionKey: "advanced", applicability: "configured", payload: fixture.scope === "signature" ? priced :
            { tierConfigurations: { [fixture.scope]: { applicability: "configured", payload: priced } } } }
      ]);
    }
    const { server } = app();
    const response = await request(server).get("/api/v1/estimation/catalogue").set(bearer("estimator")).expect(200);
    const all = response.body.data.items.flatMap((basket: any) => [
      ...basket.directTemporaryItems, ...basket.subBaskets.flatMap((sub: any) => [...sub.mainLines, ...sub.temporaryItems])
    ]);
    expect(all.filter((line: any) => line.hasConfiguredBasePrice).map((line: any) => line.mainLineId).sort()).toEqual(fixtures.filter(fixture => fixture.value > 0).map(fixture => fixture.id).sort());
    for (const fixture of fixtures) {
      expect(all.find((line: any) => line.mainLineId === fixture.id)).toMatchObject({ hasConfiguredBasePrice: fixture.value > 0,
        applicableTiers: ["signature"], modeBaseRatesPaise: { pmc: null, sub_vendor: null, in_house: null } });
    }
    expect(all.find((line: any) => line.mainLineId === "line-temp-direct")).toMatchObject({ hasConfiguredBasePrice: false, itemType: "temporary" });
    expect(all.find((line: any) => line.mainLineId === "line-a")).toMatchObject({ hasConfiguredBasePrice: false });
    expect((await resolveEstimatorCatalogueLines(["line-a", "line-temp-direct", "price-zero"])).size).toBe(3);
  });

  it("uses an unpriced latest draft over an old priced active revision and refreshes the first and last saved base", async () => {
    await AiEstimatorKnowledgeSectionModel.collection.insertOne({ _id: "priced-active" as never, mainLineId: "line-a", revisionId: "revision-a",
      sectionKey: "advanced", applicability: "configured", payload: { subVendorMarginBps: 0, modeCalculations: { sub_vendor: { lowQuantityLimit: "0", impactBps: 0, baseRatePaise: 9876 } } } });
    expect((await resolveEstimatorCatalogueLines(["line-a"])).get("line-a")!.line.hasConfiguredBasePrice).toBe(true);
    await AiEstimatorKnowledgeMainLineModel.updateOne({ _id: "line-a" }, { $set: { draftRevisionId: "current-unpriced", version: 2 } });
    await AiEstimatorKnowledgeRevisionModel.collection.insertOne({ _id: "current-unpriced" as never, mainLineId: "line-a", status: "draft", version: 2 });
    await AiEstimatorKnowledgeSectionModel.collection.insertMany([
      { _id: "current-overview" as never, mainLineId: "line-a", revisionId: "current-unpriced", sectionKey: "overview", payload: { uomId: "uom-sq" } },
      { _id: "current-advanced" as never, mainLineId: "line-a", revisionId: "current-unpriced", sectionKey: "advanced", applicability: "configured",
        payload: { description: "Description", subVendorMarginBps: 500 } }
    ]);
    const current = () => resolveEstimatorCatalogueLines(["line-a"]);
    expect((await current()).get("line-a")!.line).toMatchObject({ revisionId: "current-unpriced", hasConfiguredBasePrice: false });
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "current-advanced" }, { $set: { "payload.modeCalculations.pmc.baseRatePaise": 0 } });
    expect((await current()).get("line-a")!.line).toMatchObject({ revisionId: "current-unpriced", hasConfiguredBasePrice: false });
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "current-advanced" }, { $set: { "payload.modeCalculations.pmc.baseRatePaise": 1 } });
    expect((await current()).get("line-a")!.line.hasConfiguredBasePrice).toBe(true);
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "current-advanced" }, { $unset: { "payload.modeCalculations": 1 } });
    expect((await current()).get("line-a")!.line.hasConfiguredBasePrice).toBe(false);
  });

  it("resolves default-only component references while preserving the financial three-tier projection", async () => {
    const settings = (baseRatePaise: number) => ({ baseRatePaise, lowQuantityLimit: "10", impactBps: 1000, minimumMarkupBps: 1000, startingMarkupBps: 2500 });
    const part = { id: "default-part", basketId: "basket-b", subBasketId: "sub-b", inclusions: [], exclusions: [], labor: settings(0), material: settings(2301) };
    await AiEstimatorKnowledgeSectionModel.collection.insertOne({ _id: "default-components" as never, mainLineId: "line-a", revisionId: "revision-a",
      sectionKey: "advanced", applicability: "not_configured", payload: { tierConfigurations: { default: { applicability: "configured", payload: { inHouseComponents: [part] } } } } });
    const current = () => resolveEstimatorCatalogueLines(["line-a"]);
    expect((await current()).get("line-a")!.line).toMatchObject({ hasConfiguredBasePrice: true, applicableTiers: ["signature"],
      modeBaseRatesPaise: { pmc: null, sub_vendor: null, in_house: null }, tierPricing: { signature: { modeBaseRatesPaise: { in_house: null } } } });
    await AiEstimatorKnowledgeBasketModel.updateOne({ _id: "basket-b" }, { $set: { status: "inactive" } });
    expect((await current()).get("line-a")!.line.hasConfiguredBasePrice).toBe(false);
    await AiEstimatorKnowledgeBasketModel.updateOne({ _id: "basket-b" }, { $set: { status: "active" } });
    await AiEstimatorKnowledgeSubBasketModel.collection.updateOne({ _id: "sub-b" }, { $set: { status: "archived" } });
    expect((await current()).get("line-a")!.line.hasConfiguredBasePrice).toBe(false);
  });

  it("keeps saved and approved snapshot identities and amounts when the last base is cleared", async () => {
    await AiEstimatorKnowledgeSectionModel.collection.insertOne({ _id: "saved-base" as never, mainLineId: "line-a", revisionId: "revision-a",
      sectionKey: "advanced", applicability: "configured", payload: { subVendorMarginBps: 0, modeCalculations: { sub_vendor: { lowQuantityLimit: "0", impactBps: 0, baseRatePaise: 12999 } } } });
    const { server } = app(); const path = "/api/v1/leads/priced-visibility-preservation/estimate";
    const saved = await request(server).put(path).set(bearer("estimator")).send(estimateInput([configuredLine({ rateSource: "configuration", pricingMode: "sub_vendor" })])).expect(200);
    await EstimateModel.updateOne({ _id: saved.body.data.id }, { $set: { "estimation.preApproval": {
      reviewRoundId: "priced-visibility-approval", estimateVersion: 1, approvedAt: new Date().toISOString()
    } } });
    const before = (await EstimateModel.findById(saved.body.data.id).lean())!;
    const snapshot = toEstimateSnapshot(before as never, { clientName: "Client", projectName: "Project", location: "City" } as never);
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "saved-base" }, { $set: { payload: {} } });
    expect((await resolveEstimatorCatalogueLines(["line-a"])).get("line-a")!.line).toMatchObject({ mainLineId: "line-a", hasConfiguredBasePrice: false });
    await request(server).get(path).set(bearer("estimator")).expect(200);
    const after = (await EstimateModel.findById(saved.body.data.id).lean())!;
    expect(after).toEqual(before);
    expect(toEstimateSnapshot(after as never, { clientName: "Client", projectName: "Project", location: "City" } as never)).toEqual(snapshot);
  });

  it("compares an owned unsaved staff group and downloads a PDF without saving the estimate", async () => {
    await AiEstimatorKnowledgeSectionModel.collection.insertOne({ _id: "comparison-advanced", mainLineId: "line-a", revisionId: "revision-a",
      sectionKey: "advanced", applicability: "configured", payload: { subVendorMarginBps: 2500, modeCalculations: { sub_vendor: { lowQuantityLimit: "0", impactBps: 0, baseRatePaise: 2000 } } } } as never);
    const { server } = app(); const path = "/api/v1/leads/comparison-unsaved/estimate/tier-comparison";
    const body = { mainBasketId: "basket-a", subBasketId: "sub-a", roomId: "room-one", lines: [{ mainLineId: "line-a", revisionId: "revision-a",
      itemVersion: 1, revisionVersion: 1, uomId: "uom-sq", quantity: 1.25, pricingMode: "sub_vendor", modeTier: "signature", rateSource: "configuration" }] };
    const result = await request(server).post(path).set(bearer("estimator")).send(body).expect(200);
    expect(result.headers["cache-control"]).toBe("private, no-store");
    expect(result.body.data.estimateVersion).toBeNull();
    expect(result.body.data.tiers[0]).toMatchObject({ modeTier: "current", available: true, subtotalPaise: 3333 });
    const pdf = await request(server).post(`${path}/pdf`).set(bearer("estimator")).send(body).expect(200);
    expect(pdf.headers["content-type"]).toContain("application/pdf");
    expect(await EstimateModel.countDocuments({ leadId: "comparison-unsaved" })).toBe(0);
    await request(server).post(path).set(bearer("client")).send(body).expect(403);
  });

  it.each([
    [8664, 1560, 10200, -24], [8688, 1564, 10300, 48], [10042, 1808, 11800, -50]
  ])("rounds only the saved grand total for subtotal %i and preserves it on reload", async (subtotalPaise, gstPaise, totalPaise, roundOffPaise) => {
    await configureFixturePrices([configuredLine({ ratePaise: subtotalPaise })]);
    const { server } = app();
    const path = "/api/v1/leads/rounding-boundary/estimate";
    const saved = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([configuredLine({ quantity: 1, ratePaise: subtotalPaise, rateSource: "configuration", pricingMode: "sub_vendor" })])).expect(200);
    const amounts = { subtotalPaise, gstPaise, totalPaise, roundOffPaise, total: totalPaise / 100,
      lineItems: [{ ratePaise: subtotalPaise, amountPaise: subtotalPaise }] };
    expect(saved.body.data).toMatchObject(amounts);
    expect((await request(server).get(path).set(bearer("estimator")).expect(200)).body.data).toMatchObject(amounts);
    expect(await EstimateModel.findById(saved.body.data.id).lean()).toMatchObject(amounts);
  });

  it("keeps screen-hidden rows internally available, freezes visibility, and preserves every amount", async () => {
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "overview-a" }, { $set: { "payload.clientVisible": false } });
    await AiEstimatorKnowledgeMainLineModel.collection.updateOne({ _id: "line-a" }, { $set: { estimationVisibility: "external" } });
    const resolved = await resolveEstimatorCatalogueLines(["line-a", "line-b"]);
    expect(resolved.get("line-a")!.line.clientVisible).toBe(false);
    expect(resolved.get("line-b")!.line.clientVisible).toBe(true);
    const { server } = app();
    const path = "/api/v1/leads/lead-client-visibility/estimate";
    const lines = [configuredLine({ rateSource: "configuration", pricingMode: "sub_vendor" }), configuredLine({
      catalogueId: "line-b", mainLineId: "line-b", mainBasketId: "basket-b", subBasketId: "sub-b", revisionId: "revision-b",
      uomId: "uom-ea", quantity: 2, ratePaise: 5003, rateSource: "configuration", pricingMode: "sub_vendor"
    })];
    await configureFixturePrices(lines);
    const saved = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput(lines, ["basket-a", "basket-b"])).expect(200);
    expect(saved.body.data.lineItems).toHaveLength(2);
    expect(saved.body.data.lineItems.map((line: { clientVisible: boolean }) => line.clientVisible)).toEqual([false, true]);
    const stored = await EstimateModel.findById(saved.body.data.id).lean();
    expect(stored).toMatchObject({ subtotalPaise: 26255, gstPaise: 4726, totalPaise: 31000, roundOffPaise: 19 });
    const frozen = toEstimateSnapshot(stored as never, { clientName: "Client", projectName: "Project", location: "City" } as never);
    expect(frozen.lineItems).toHaveLength(2);
    expect(frozen.lineItems[0]).toMatchObject({ mainLineName: "Wiring", clientVisible: false, amountPaise: 16249 });
    expect(frozen.lineItems[1]).toMatchObject({ mainLineName: "Cabinet", clientVisible: true, amountPaise: 10006 });
    expect(frozen).toMatchObject({ subtotalPaise: 26255, gstPaise: 4726, totalPaise: 31000, roundOffPaise: 19 });
    await assertCurrentConfiguredPublication(stored as never);
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "overview-a" }, { $set: { "payload.clientVisible": true } });
    await expect(assertCurrentConfiguredPublication(stored as never)).rejects.toMatchObject({ code: "ESTIMATE_CONFIGURATION_CHANGED" });
    const refreshed = await request(server).get(path).set(bearer("estimator")).expect(200);
    expect(refreshed.body.data.lineItems[0].clientVisible).toBe(true);
    expect((await EstimateModel.findById(saved.body.data.id).lean())!.lineItems[0].clientVisible).toBe(false);
    expect(frozen.lineItems[0]!.clientVisible).toBe(false);
    expect(refreshed.body.data.totalPaise).toBe(stored!.totalPaise);
  });

  it("uses the same latest saved Draft Overview for visibility and UOM and snapshots that source", async () => {
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "overview-a" }, { $set: { "payload.clientVisible": true } });
    await AiEstimatorKnowledgeRevisionModel.collection.insertOne({ _id: "visibility-draft", mainLineId: "line-a", status: "draft", version: 2 } as never);
    await AiEstimatorKnowledgeMainLineModel.collection.updateOne({ _id: "line-a" }, { $set: { draftRevisionId: "visibility-draft" } });
    await AiEstimatorKnowledgeSectionModel.collection.insertOne({ _id: "overview-visibility-draft", mainLineId: "line-a",
      revisionId: "visibility-draft", sectionKey: "overview", payload: { uomId: "uom-sq", clientVisible: false } } as never);
    expect((await resolveEstimatorCatalogueLines(["line-a"])).get("line-a")!.line)
      .toMatchObject({ revisionId: "visibility-draft", revisionVersion: 2, clientVisible: false, uom: { id: "uom-sq" } });
    await configureFixturePrices([configuredLine({ revisionId: "visibility-draft" })]);
    const saved = await request(app().server).put("/api/v1/leads/lead-visibility-draft/estimate").set(bearer("estimator"))
      .send(estimateInput([configuredLine({ revisionId: "visibility-draft", revisionVersion: 2 })])).expect(200);
    expect(saved.body.data.lineItems[0]).toMatchObject({ revisionId: "visibility-draft", sourceRevisionVersion: 2, clientVisible: false });
  });

  it("rejects caller-forged visibility and keeps absent historical flags visible without writes on read", async () => {
    await configureFixturePrices();
    const { server } = app();
    const path = "/api/v1/leads/lead-visibility-authority/estimate";
    for (const clientVisible of [false, true]) {
      await request(server).put(path).set(bearer("estimator"))
        .send(estimateInput([configuredLine({ clientVisible })])).expect(400);
    }
    expect(await EstimateModel.countDocuments({ leadId: "lead-visibility-authority" })).toBe(0);
    const saved = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([configuredLine()])).expect(200);
    await EstimateModel.collection.updateOne({ _id: saved.body.data.id }, { $unset: { "lineItems.0.clientVisible": "" } });
    const historical = await EstimateModel.findById(saved.body.data.id).lean();
    expect(historical!.lineItems[0]).not.toHaveProperty("clientVisible");
    await assertCurrentConfiguredPublication(historical as never);
    const frozen = toEstimateSnapshot(historical as never, { clientName: "Client", projectName: "Project", location: "City" } as never);
    expect(frozen.lineItems[0]).not.toHaveProperty("clientVisible");
    const refreshed = await request(server).get(path).set(bearer("estimator")).expect(200);
    expect(refreshed.body.data.lineItems[0].clientVisible).toBe(true);
    expect((await EstimateModel.findById(saved.body.data.id).lean())!.lineItems[0]).not.toHaveProperty("clientVisible");
  });

  it("requires saving a changed visibility choice before high-value submission without repricing", async () => {
    await configureFixturePrices([configuredLine({ ratePaise: 200_000_000 })]);
    const { server, publication } = app();
    const path = "/api/v1/leads/lead-visibility-submit/estimate";
    const line = configuredLine({ ratePaise: 200_000_000, quantity: 1 });
    const saved = await request(server).put(path).set(bearer("estimator")).send(estimateInput([line])).expect(200);
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "overview-a" }, { $set: { "payload.clientVisible": false } });
    const rejected = await request(server).post(`${path}/submit`).set(bearer("estimator")).expect(409);
    expect(rejected.body.error.code).toBe("ESTIMATE_CONFIGURATION_CHANGED");
    const resaved = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([line], ["basket-a"], saved.body.data.version)).expect(200);
    expect(resaved.body.data.lineItems[0]).toMatchObject({ clientVisible: false, ratePaise: 200_000_000, amountPaise: 200_000_000 });
    expect(resaved.body.data.totalPaise).toBe(saved.body.data.totalPaise);
    await request(server).post(`${path}/submit`).set(bearer("estimator")).expect(200);
    expect(publication.publishEstimateToClient).not.toHaveBeenCalled();
  });

  it("snapshots Design rules for manual-price lines and freezes public notes independently from later Configuration", async () => {
    await configureFixturePrices();
    const rules = normalizeDesignRules({ answers: { stockCheck: true, maintenanceAccess: true, vendorPreDiscussed: true },
      discussedVendorId: "internal-vendor", details: { vendorPreDiscussed: "INTERNAL DISCUSSION", maintenanceAccess: "Keep the service hatch accessible." } });
    await AiEstimatorKnowledgeSectionModel.collection.insertOne({ _id: "design-a", mainLineId: "line-a", revisionId: "revision-a", sectionKey: "design", payload: rules } as never);
    const { server } = app();
    const path = "/api/v1/leads/lead-design-rules/estimate";
    const saved = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([configuredLine({ rateSource: "configuration", pricingMode: "sub_vendor" })])).expect(200);
    const stored = await EstimateModel.findById(saved.body.data.id).lean();
    expect(stored!.lineItems[0]).toMatchObject({ designRules: rules, designRulesDigest: designRulesDigest(rules),
      estimateNotes: ["This item is subject to availability at the time of procurement.", "Keep the service hatch accessible."] });
    expect((await AiEstimatorKnowledgeMainLineModel.findById("line-a").lean())?.dependencyEpoch).toBe(1);
    const frozen = toEstimateSnapshot(stored as never, { clientName: "Fixture client", projectName: "Fixture project", location: "Fixture city" } as never);
    expect(frozen.lineItems[0]).toHaveProperty("estimateNotes", stored!.lineItems[0].estimateNotes);
    expect(frozen.lineItems[0]).not.toHaveProperty("designRules");
    expect(JSON.stringify(frozen)).not.toContain("INTERNAL DISCUSSION");
    await assertCurrentConfiguredPublication(stored as never);
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "design-a" }, { $set: { "payload.details.maintenanceAccess": "Revised safe note." } });
    await expect(assertCurrentConfiguredPublication(stored as never)).rejects.toMatchObject({ code: "ESTIMATE_CONFIGURATION_CHANGED" });
    const refreshed = await request(server).get(path).set(bearer("estimator")).expect(200);
    expect(refreshed.body.data.lineItems[0].estimateNotes).toContain("Revised safe note.");
    expect(frozen.lineItems[0]!.estimateNotes).toContain("Keep the service hatch accessible.");
    expect((await EstimateModel.findById(saved.body.data.id).lean())!.lineItems[0].estimateNotes).toContain("Keep the service hatch accessible.");
  });

  it("selects saved Draft Design rules ahead of the Active revision", async () => {
    await AiEstimatorKnowledgeRevisionModel.collection.insertOne({ _id: "design-draft-revision", mainLineId: "line-a", status: "draft", version: 2 } as never);
    await AiEstimatorKnowledgeMainLineModel.collection.updateOne({ _id: "line-a" }, { $set: { draftRevisionId: "design-draft-revision" } });
    await AiEstimatorKnowledgeSectionModel.collection.insertMany([
      { _id: "design-active", mainLineId: "line-a", revisionId: "revision-a", sectionKey: "design", payload: { answers: { stockCheck: true } } },
      { _id: "design-draft", mainLineId: "line-a", revisionId: "design-draft-revision", sectionKey: "design", payload: { answers: { physicalSampleApproval: true } } }
    ] as never[]);
    expect((await resolveCurrentMainLineDesignRules(["line-a"])).get("line-a")).toMatchObject({ revisionId: "design-draft-revision", revisionVersion: 2,
      designRules: { answers: { stockCheck: false, physicalSampleApproval: true } } });
  });

  it("resolves Design independently of missing pricing and UOM, but fails closed on malformed current rules", async () => {
    await AiEstimatorKnowledgeSectionModel.deleteMany({ revisionId: "revision-a" });
    expect((await resolveCurrentMainLineDesignRules(["line-a"])).get("line-a")).toMatchObject({ mainLineId: "line-a", revisionId: "revision-a", designRules: normalizeDesignRules() });
    await AiEstimatorKnowledgeSectionModel.collection.insertOne({ _id: "invalid-design-a", mainLineId: "line-a", revisionId: "revision-a", sectionKey: "design", payload: { answers: { stockCheck: "yes" } } } as never);
    await expect(resolveCurrentMainLineDesignRules(["line-a"])).rejects.toMatchObject({ code: "ESTIMATE_DESIGN_RULES_UNAVAILABLE" });
  });

  it.each(["catalogue", "workflow"] as const)("resolves an unconfigured Design placeholder without a payload in the latest draft for %s", async (consumer) => {
    await seedCurrentDraftDesignSection({ applicability: "not_configured" });
    const current = consumer === "catalogue"
      ? (await resolveEstimatorCatalogueLines(["line-a"])).get("line-a")?.line
      : (await resolveCurrentMainLineDesignRules(["line-a"])).get("line-a");
    const rules = normalizeDesignRules();
    expect(current).toMatchObject({ revisionId: "design-draft-revision", revisionVersion: 2,
      designRules: rules, designRulesDigest: designRulesDigest(rules) });
    expect(await AiEstimatorKnowledgeSectionModel.collection.findOne({ _id: "design-draft" }))
      .not.toHaveProperty("payload");
  });

  it.each([
    { name: "configured missing payload", section: { applicability: "configured" } },
    { name: "unspecified applicability with missing payload", section: {} },
    { name: "unconfigured null payload", section: { applicability: "not_configured", payload: null } },
    { name: "unconfigured malformed nonempty payload", section: { applicability: "not_configured", payload: { answers: { stockCheck: "yes" } } } },
    { name: "configured malformed nonempty payload", section: { applicability: "configured", payload: { answers: { stockCheck: "yes" } } } },
    { name: "mismatched placeholder Main Line", section: { applicability: "not_configured", mainLineId: "line-b" } }
  ])("rejects $name without falling back to active Design rules", async ({ section }) => {
    await seedCurrentDraftDesignSection(section);
    const resolved = await resolveEstimatorCatalogueLines(["line-a", "line-b"]);
    expect(resolved.has("line-a")).toBe(false);
    expect(resolved.has("line-b")).toBe(true);
    await expect(resolveCurrentMainLineDesignRules(["line-a"]))
      .rejects.toMatchObject({ code: "ESTIMATE_DESIGN_RULES_UNAVAILABLE" });
  });

  it("rejects an unconfigured placeholder when its current revision belongs to a different Main Line", async () => {
    await seedCurrentDraftDesignSection({ applicability: "not_configured" });
    await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: "design-draft-revision" }, { $set: { mainLineId: "line-b" } });
    expect((await resolveEstimatorCatalogueLines(["line-a"])).has("line-a")).toBe(false);
    await expect(resolveCurrentMainLineDesignRules(["line-a"]))
      .rejects.toMatchObject({ code: "ESTIMATE_DESIGN_RULES_UNAVAILABLE" });
  });

  it("projects current saved basket descriptions and null for empty or legacy descriptions", async () => {
    const description = "Electrical wiring, switches, and related installation works.";
    await AiEstimatorKnowledgeBasketModel.collection.updateOne({ _id: "basket-a" }, { $set: { description } });
    await AiEstimatorKnowledgeBasketModel.collection.updateOne({ _id: "basket-b" }, { $set: { description: null } });
    const { server } = app();
    const response = await request(server).get("/api/v1/estimation/catalogue")
      .set(bearer("estimator")).expect(200);
    expect(response.body.data.items).toMatchObject([
      { id: "basket-a", description },
      { id: "basket-b", description: null },
      { id: "basket-c", description: null }
    ]);

    const updatedDescription = "Updated electrical scope from Configuration.";
    await AiEstimatorKnowledgeBasketModel.collection.updateOne({ _id: "basket-a" },
      { $set: { description: updatedDescription } });
    const refreshed = await request(server).get("/api/v1/estimation/catalogue")
      .set(bearer("estimator")).expect(200);
    expect(refreshed.body.data.items[0]).toMatchObject({ id: "basket-a", description: updatedDescription });
  });

  it("projects the selected revision's combined In-house base rate without inventing missing prices", async () => {
    const overflowRevision = await seedFixtureItem({ id: "line-overflow", status: "active",
      itemType: "temporary", subBasketId: "sub-a" });
    await AiEstimatorKnowledgeSectionModel.collection.insertMany([
      { _id: "advanced-a", mainLineId: "line-a", revisionId: "revision-a", sectionKey: "advanced", applicability: "configured",
        payload: { pmcMarginBps: 1500, subVendorMarginBps: 0, modeCalculations: { pmc: { baseRatePaise: 11_111, lowQuantityLimit: "0", impactBps: 0 }, sub_vendor: { lowQuantityLimit: "0", impactBps: 0, baseRatePaise: 22_222 }, in_house_labor: { lowQuantityLimit: "0", impactBps: 0, baseRatePaise: 42_000, startingMarkupBps: 0 }, in_house_material: { lowQuantityLimit: "0", impactBps: 0, baseRatePaise: 63_000, startingMarkupBps: 0 } } } },
      { _id: "advanced-b", mainLineId: "line-b", revisionId: "revision-b", sectionKey: "advanced", applicability: "configured",
        payload: { pmcMarginBps: 1500, subVendorMarginBps: 0, modeCalculations: { in_house: { lowQuantityLimit: "0", impactBps: 0, baseRatePaise: 12_500, startingMarkupBps: 0 } } } },
      { _id: "advanced-temp", mainLineId: "line-temp", revisionId: "revision-temp", sectionKey: "advanced", applicability: "configured",
        payload: { pmcMarginBps: 1500, subVendorMarginBps: 0, modeCalculations: { in_house: { lowQuantityLimit: "0", impactBps: 0, baseRatePaise: 99_999, startingMarkupBps: 0 }, in_house_labor: { lowQuantityLimit: "0", impactBps: 0, baseRatePaise: 10_000, startingMarkupBps: 0 }, in_house_material: null } } },
      { _id: "advanced-temp-direct", mainLineId: "line-temp-direct", revisionId: "revision-temp-direct", sectionKey: "advanced", applicability: "configured",
        payload: { pmcMarginBps: 1500, subVendorMarginBps: 0, modeCalculations: { in_house_labor: { lowQuantityLimit: "0", impactBps: 0, baseRatePaise: 0, startingMarkupBps: 0 }, in_house_material: { lowQuantityLimit: "0", impactBps: 0, baseRatePaise: 0, startingMarkupBps: 0 } } } },
      { _id: "advanced-overflow", mainLineId: "line-overflow", revisionId: overflowRevision, sectionKey: "advanced", applicability: "configured",
        payload: { pmcMarginBps: 1500, subVendorMarginBps: 0, modeCalculations: { in_house_labor: { lowQuantityLimit: "0", impactBps: 0, baseRatePaise: Number.MAX_SAFE_INTEGER, startingMarkupBps: 0 },
          in_house_material: { lowQuantityLimit: "0", impactBps: 0, baseRatePaise: 1, startingMarkupBps: 0 } } } }
    ] as never[]);
    await AiEstimatorKnowledgeMainLineModel.collection.updateOne({ _id: "line-a" },
      { $set: { draftRevisionId: "revision-a-pending" }, $inc: { version: 1 } });
    await AiEstimatorKnowledgeRevisionModel.collection.insertOne({
      _id: "revision-a-pending", mainLineId: "line-a", status: "draft", version: 1,
      completeness: { percentage: 100, sections: [{ sectionKey: "overview", state: "complete" },
        { sectionKey: "advanced", state: "complete" }] }
    } as never);
    await AiEstimatorKnowledgeSectionModel.collection.insertOne({
      _id: "advanced-a-pending", mainLineId: "line-a", revisionId: "revision-a-pending", sectionKey: "advanced", applicability: "configured",
      payload: { pmcMarginBps: 1500, subVendorMarginBps: 0, modeCalculations: { pmc: { baseRatePaise: 33_333, lowQuantityLimit: "0", impactBps: 0 }, sub_vendor: { lowQuantityLimit: "0", impactBps: 0, baseRatePaise: 44_444 }, in_house_labor: { lowQuantityLimit: "0", impactBps: 0, baseRatePaise: 90_000, startingMarkupBps: 0 }, in_house_material: { lowQuantityLimit: "0", impactBps: 0, baseRatePaise: 90_000, startingMarkupBps: 0 } } }
    } as never);
    await AiEstimatorKnowledgeSectionModel.collection.insertOne({
      _id: "overview-a-pending", mainLineId: "line-a", revisionId: "revision-a-pending", sectionKey: "overview",
      payload: { uomId: "uom-sq" }
    } as never);

    const { server } = app();
    const response = await request(server).get("/api/v1/estimation/catalogue?limit=100&includeReadyNonActive=true")
      .set(bearer("estimator")).expect(200);
    const [electrical, joinery] = response.body.data.items;
    expect(electrical.subBaskets[0].mainLines[0]).toMatchObject({
      id: "line-a", revisionId: "revision-a-pending", revisionStatus: "draft", inHouseBaseRatePaise: 180_000,
      modeBaseRatesPaise: { pmc: 33_333, sub_vendor: 44_444, in_house: 180_000 }
    });
    expect(electrical.subBaskets[0].temporaryItems.find((line: { id: string }) => line.id === "line-temp")).toMatchObject({
      id: "line-temp", inHouseBaseRatePaise: null, modeBaseRatesPaise: { pmc: null, sub_vendor: null, in_house: null }
    });
    expect(electrical.subBaskets[0].temporaryItems.find((line: { id: string }) => line.id === "line-overflow"))
      .toMatchObject({ inHouseBaseRatePaise: null });
    expect(electrical.directTemporaryItems[0]).toMatchObject({
      id: "line-temp-direct", inHouseBaseRatePaise: 0, modeBaseRatesPaise: { pmc: null, sub_vendor: null, in_house: 0 }
    });
    expect(joinery.subBaskets[0].mainLines[0]).toMatchObject({
      id: "line-b", inHouseBaseRatePaise: 12_500
    });
    expect(JSON.stringify(response.body.data)).not.toMatch(/minimumMarkupBps|startingMarkupBps|in_house_labor|in_house_material/iu);
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "advanced-a-pending" },
      { $set: { applicability: "not_applicable" } });
    const disabled = await request(server).get("/api/v1/estimation/catalogue?limit=100&includeReadyNonActive=true")
      .set(bearer("estimator")).expect(200);
    expect(disabled.body.data.items[0].subBaskets[0].mainLines[0]).toMatchObject({
      id: "line-a", inHouseBaseRatePaise: null, modeBaseRatesPaise: { pmc: null, sub_vendor: null, in_house: null }
    });
    expect(disabled.body.data.items[1].subBaskets[0].mainLines[0]).toMatchObject({
      id: "line-b", inHouseBaseRatePaise: 12_500
    });
  });

  it("applies each current Main Line's maximum gross margin, saves the final price, and keeps margin details private", async () => {
    await AiEstimatorKnowledgeSectionModel.collection.insertOne({
      _id: "margin-active", mainLineId: "line-a", revisionId: "revision-a", sectionKey: "advanced", applicability: "configured",
      payload: { subVendorMarginBps: 1000, modeCalculations: { sub_vendor: { lowQuantityLimit: "0", impactBps: 0, baseRatePaise: 10_000 } } }
    } as never);
    await AiEstimatorKnowledgeRevisionModel.collection.insertOne({
      _id: "margin-draft", mainLineId: "line-a", status: "draft", version: 2
    } as never);
    await AiEstimatorKnowledgeMainLineModel.collection.updateOne({ _id: "line-a" }, { $set: { draftRevisionId: "margin-draft" } });
    await AiEstimatorKnowledgeSectionModel.collection.insertMany([
      { _id: "margin-overview", mainLineId: "line-a", revisionId: "margin-draft", sectionKey: "overview", payload: { uomId: "uom-sq" } },
      { _id: "margin-advanced", mainLineId: "line-a", revisionId: "margin-draft", sectionKey: "advanced", applicability: "configured",
        payload: { subVendorMinimumMarginBps: 500, subVendorMarginBps: 2500, modeCalculations: { sub_vendor: { lowQuantityLimit: "0", impactBps: 0, baseRatePaise: 20_000 } } } },
      { _id: "margin-other", mainLineId: "line-temp-direct", revisionId: "revision-temp-direct", sectionKey: "advanced", applicability: "configured",
        payload: { subVendorMarginBps: 1000, modeCalculations: { sub_vendor: { lowQuantityLimit: "0", impactBps: 0, baseRatePaise: 10_000 } } } }
    ] as never[]);
    const { server } = app({ "lead-profit": "project-profit", "lead-other-profit": "project-other-profit" });
    const catalogue = await request(server).get("/api/v1/estimation/catalogue?limit=100&includeReadyNonActive=true")
      .set(bearer("estimator")).expect(200);
    const source = catalogue.body.data.items[0].subBaskets[0].mainLines[0];
    expect(source).toMatchObject({ mainLineId: "line-a", revisionId: "margin-draft", modeBaseRatesPaise: { sub_vendor: 26_667 } });
    expect(JSON.stringify(catalogue.body.data)).not.toMatch(/subVendorMarginBps|subVendorMinimumMarginBps|modeCalculations/u);
    const line = configuredLine({ pricingMode: "sub_vendor", rateSource: "configuration", revisionId: "margin-draft",
      itemVersion: 1, revisionVersion: 2, ratePaise: 26_667, quantity: 2 });
    const path = "/api/v1/leads/lead-profit/estimate";
    const rejected = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([{ ...line, ratePaise: 20_000 }])).expect(400);
    expect(rejected.body.error.code).toBe("ESTIMATE_PRICE_READ_ONLY");
    const saved = await request(server).put(path).set(bearer("estimator")).send(estimateInput([line])).expect(200);
    expect(saved.body.data).toMatchObject({ subtotalPaise: 53_333, totalPaise: 62_900,
      lineItems: [{ ratePaise: 26_667, amountPaise: 53_333, rateSource: "configuration" }] });
    const reload = await request(server).get(path).set(bearer("estimator")).expect(200);
    expect(reload.body.data).toMatchObject({ subtotalPaise: 53_333, lineItems: [{ ratePaise: 26_667, amountPaise: 53_333 }] });
    expect(JSON.stringify(reload.body.data)).not.toMatch(/subVendorMarginBps|subVendorMinimumMarginBps|modeCalculations/u);
    const other = await request(server).put("/api/v1/leads/lead-other-profit/estimate").set(bearer("otherEstimator"))
      .send(estimateInput([directTemporaryLine({ pricingMode: "sub_vendor", rateSource: "configuration",
        itemVersion: 1, revisionVersion: 1, ratePaise: 11_111, quantity: 1 })])).expect(200);
    expect(other.body.data).toMatchObject({ subtotalPaise: 11_111, totalPaise: 13_100, roundOffPaise: -11 });
    const stored = await EstimateModel.findById(saved.body.data.id).lean();
    await assertCurrentConfiguredPublication(stored as never);
    const frozen = toEstimateSnapshot(stored as never, { clientName: "Client", projectName: "Project", location: "City" } as never);
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "margin-advanced" }, { $set: { "payload.subVendorMarginBps": 3000 } });
    expect((await resolveEstimatorCatalogueLines(["line-a"])).get("line-a")!.line.modeBaseRatesPaise.sub_vendor).toBe(28_571);
    await expect(assertCurrentConfiguredPublication(stored as never)).rejects.toMatchObject({ code: "ESTIMATE_CONFIGURATION_CHANGED" });
    expect(frozen.lineItems[0]).toMatchObject({ ratePaise: 26_667, amountPaise: 53_333 });
    expect((await request(server).get("/api/v1/leads/lead-other-profit/estimate").set(bearer("otherEstimator")).expect(200)).body.data.totalPaise).toBe(13_100);
  });

  it("saves the configured PMC split while keeping raw margin evidence private across unequal estimates", async () => {
    await AiEstimatorKnowledgeSectionModel.collection.insertOne({
      _id: "pmc-vendor", mainLineId: "line-a", revisionId: "revision-a", sectionKey: "advanced", applicability: "configured",
      payload: { pmcMarginBps: 2000, pmcMinimumMarginBps: 1000, modeCalculations: {
        pmc: { baseRatePaise: 10_000, lowQuantityLimit: "2", impactBps: 1000 }
      } }
    } as never);
    await configureFixturePrices([directTemporaryLine({ ratePaise: 1000 })]);
    const { server } = app({ "vendor-one": "project-one", "vendor-two": "project-two" });
    const path = "/api/v1/leads/vendor-one/estimate";
    const line = configuredLine({ classification: "special", pricingMode: "pmc", quantity: 10, ratePaise: 2_000 });
    const saved = await request(server).put(path).set(bearer("estimator")).send(estimateInput([line])).expect(200);
    const margin = { pmcMarginBps: 2000, pmcMarginAmountPaise: 20_000, vendorAmountPaise: 100_000 };
    expect(saved.body.data).toMatchObject({ subtotalPaise: 20_000, gstPaise: 3600, totalPaise: 23_600,
      pmcPaymentSummary: { vendorPayablePaise: 100000, lisnoPayablePaise: 23600, customerTotalPayablePaise: 123600 },
      lineItems: [{ ratePaise: 2_000, amountPaise: 20_000, pmcMarginSnapshot: margin }] });
    expect((await request(server).get(path).set(bearer("estimator")).expect(200)).body.data.lineItems[0].pmcMarginSnapshot).toEqual(margin);
    const mixed = [configuredLine({ classification: "special", pricingMode: "pmc", quantity: 1.25, ratePaise: 2_200 }),
      directTemporaryLine({ ratePaise: 1_000, quantity: 3 })];
    const other = await request(server).put("/api/v1/leads/vendor-two/estimate").set(bearer("otherEstimator")).send(estimateInput(mixed)).expect(200);
    expect(other.body.data).toMatchObject({ subtotalPaise: 5750, gstPaise: 1035, totalPaise: 6800, roundOffPaise: 15,
      pmcPaymentSummary: { vendorPayablePaise: 13750, lisnoPayablePaise: 3245, otherWorkPayablePaise: 3540, customerTotalPayablePaise: 20550 },
      lineItems: [{ ratePaise: 2200, amountPaise: 2750, pmcMarginSnapshot: { pmcMarginBps: 2000, pmcMarginAmountPaise: 2750 } }, { amountPaise: 3000 }] });
    const stored = await EstimateModel.findById(saved.body.data.id).lean();
    expect(stored!.lineItems[0]!.pmcMarginSnapshot).toBeUndefined();
    await assertCurrentConfiguredPublication(stored as never);
    const frozen = toEstimateSnapshot(stored as never, { clientName: "Client", projectName: "Project", location: "City" } as never);
    expect(frozen.lineItems[0]?.pmcVendorPayable).toBe(true);
    expect(frozen.lineItems[0]?.pmcPaymentSplit).toMatchObject({ marginBps: 2000, vendorAmountPaise: 100000, lisnoAmountPaise: 20000 });
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "pmc-vendor" }, { $set: { "payload.pmcMarginBps": 1500 } });
    await expect(assertCurrentConfiguredPublication(stored as never)).rejects.toMatchObject({ code: "ESTIMATE_CONFIGURATION_CHANGED" });
    expect(frozen.pmcPaymentSummary?.customerTotalPayablePaise).toBe(123600);
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "pmc-vendor" }, { $set: { "payload.pmcMarginBps": 2000 } });
    const legacy = structuredClone(stored!);
    delete legacy.lineItems[0]!.pmcVendorPayable;
    await expect(assertCurrentConfiguredPublication(legacy as never)).rejects.toMatchObject({ code: "ESTIMATE_CONFIGURATION_CHANGED" });
    expect(JSON.stringify(frozen)).not.toMatch(/pmcMargin|pmcPricing/);
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "pmc-vendor" }, { $unset: { "payload.modeCalculations.pmc.lowQuantityLimit": "" } });
    expect((await request(server).get(path).set(bearer("estimator")).expect(200)).body.data.isIncomplete).toBe(true);
    await expect(assertCurrentConfiguredPublication(stored as never)).rejects.toMatchObject({ code: "ESTIMATE_CONFIGURATION_CHANGED" });
    expect(frozen.totalPaise).toBe(23_600);
  });

  it("saves independent mode choices across rooms and unequal estimates and preserves older callers", async () => {
    await AiEstimatorKnowledgeSectionModel.collection.insertOne({
      _id: "mode-a", mainLineId: "line-a", revisionId: "revision-a", sectionKey: "advanced", applicability: "configured",
      payload: { pmcMarginBps: 1500, subVendorMarginBps: 0, modeCalculations: { pmc: { baseRatePaise: 1001, lowQuantityLimit: "0", impactBps: 0 }, sub_vendor: { lowQuantityLimit: "0", impactBps: 0, baseRatePaise: 2303 },
        in_house_labor: { lowQuantityLimit: "0", impactBps: 0, baseRatePaise: 700, startingMarkupBps: 0 }, in_house_material: { lowQuantityLimit: "0", impactBps: 0, baseRatePaise: 1107, startingMarkupBps: 0 } } }
    } as never);
    const { server } = app({ "lead-modes": "project-mode-a", "lead-other-modes": "project-mode-b" });
    const path = "/api/v1/leads/lead-modes/estimate";
    const rooms = [{ id: "room-one", label: "Living room" }, { id: "room-two", label: "Bedroom" }];
    const firstLine = configuredLine({ classification: "special", pricingMode: "pmc", rateSource: "configuration",
      itemVersion: 1, revisionVersion: 1, ratePaise: 150, quantity: 1.25 });
    const secondLine = configuredLine({ roomId: "room-two", roomName: "Bedroom", classification: "standard",
      pricingMode: "sub_vendor", rateSource: "configuration", itemVersion: 1, revisionVersion: 1, ratePaise: 2303, quantity: 2 });
    const input = { ...estimateInput([firstLine, secondLine]), rooms };
    const saved = await request(server).put(path).set(bearer("estimator")).send(input).expect(200);
    expect(saved.body.data).toMatchObject({ projectId: "project-mode-a", subtotalPaise: 4794, gstPaise: 863, totalPaise: 5700, roundOffPaise: 43,
      lineItems: [{ pricingMode: "pmc", rateSource: "configuration", amountPaise: 188 },
        { pricingMode: "sub_vendor", rateSource: "configuration", amountPaise: 4606 }] });
    expect((await AiEstimatorKnowledgeMainLineModel.findById("line-a").lean())?.dependencyEpoch).toBe(1);
    const inHouse = configuredLine({ classification: "special", pricingMode: "in_house", rateSource: "configuration",
      itemVersion: 1, revisionVersion: 1, ratePaise: 1807, quantity: 3 });
    const other = await request(server).put("/api/v1/leads/lead-other-modes/estimate").set(bearer("otherEstimator"))
      .send(estimateInput([inHouse])).expect(200);
    expect(other.body.data).toMatchObject({ projectId: "project-mode-b", subtotalPaise: 5421, gstPaise: 976, totalPaise: 6400, roundOffPaise: 3,
      lineItems: [{ pricingMode: "in_house", rateSource: "configuration" }] });
    const reload = await request(server).get(path).set(bearer("estimator")).expect(200);
    expect(reload.body.data.lineItems).toMatchObject(saved.body.data.lineItems);
    expect((await request(server).get(path).set(bearer("otherEstimator")).expect(200)).body.data).toBeNull();
    const oldLines = [firstLine, secondLine].map(({ pricingMode: _mode, rateSource: _origin, itemVersion: _item, revisionVersion: _revision, ...line }) => ({ ...line, id: saved.body.data.lineItems[[firstLine, secondLine].findIndex(entry => entry.roomId === line.roomId)].id }));
    const oldSave = await request(server).put(path).set(bearer("estimator"))
      .send({ ...input, lineItems: oldLines, expectedVersion: saved.body.data.version }).expect(200);
    expect(oldSave.body.data.lineItems).toMatchObject([{ pricingMode: "pmc", rateSource: "configuration" },
      { pricingMode: "sub_vendor", rateSource: "configuration" }]);
    expect((await AiEstimatorKnowledgeMainLineModel.findById("line-a").lean())?.dependencyEpoch).toBe(3);
    const edited = await request(server).put(path).set(bearer("estimator"))
      .send({ ...input, lineItems: [{ ...oldLines[0], ratePaise: 1999 }, oldLines[1]], expectedVersion: oldSave.body.data.version }).expect(400);
    expect(edited.body.error.code).toBe("ESTIMATE_PRICE_READ_ONLY");
    const unchangedOther = await request(server).get("/api/v1/leads/lead-other-modes/estimate").set(bearer("otherEstimator")).expect(200);
    expect(unchangedOther.body.data.totalPaise).toBe(6400);
  });

  it.each([false, true])("serializes mode-derived saves with Configuration writes, older caller: %s", async (olderCaller) => {
    await AiEstimatorKnowledgeSectionModel.collection.insertOne({
      _id: "mode-a", mainLineId: "line-a", revisionId: "revision-a", sectionKey: "advanced", applicability: "configured",
      payload: { pmcMarginBps: 1500, subVendorMarginBps: 0, modeCalculations: { sub_vendor: { lowQuantityLimit: "0", impactBps: 0, baseRatePaise: 2001 } } }
    } as never);
    const { server } = app();
    const path = "/api/v1/leads/lead-mode-race/estimate";
    const line = configuredLine({ pricingMode: "sub_vendor", rateSource: "configuration",
      itemVersion: 1, revisionVersion: 1, ratePaise: 2001 });
    const saved = await request(server).put(path).set(bearer("estimator")).send(estimateInput([line])).expect(200);
    const { pricingMode: _mode, rateSource: _origin, itemVersion: _item, revisionVersion: _revision, ...historicalPayload } = { ...line, id: saved.body.data.lineItems[0].id };
    const session = await AiEstimatorKnowledgeMainLineModel.db.startSession();
    let fenceReached = false;
    const originalFence = AiEstimatorKnowledgeMainLineModel.findOneAndUpdate.bind(AiEstimatorKnowledgeMainLineModel);
    const fence = vi.spyOn(AiEstimatorKnowledgeMainLineModel, "findOneAndUpdate")
      .mockImplementation((...args) => {
        fenceReached = true;
        return originalFence(...args);
      });
    try {
      session.startTransaction();
      await AiEstimatorKnowledgeMainLineModel.updateOne({ _id: "line-a" }, { $inc: { version: 1 } }, { session });
      await AiEstimatorKnowledgeRevisionModel.updateOne({ _id: "revision-a" }, { $inc: { version: 1 } }, { session });
      await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "mode-a" },
        { $set: { "payload.modeCalculations.sub_vendor.baseRatePaise": 4001 } }, { session });
      let settled = false;
      const saving = request(server).put(path).set(bearer("estimator"))
        .send(estimateInput([olderCaller ? historicalPayload : line], ["basket-a"], saved.body.data.version))
        .then((response) => { settled = true; return response; });
      await expect.poll(() => fenceReached, { timeout: 5000 }).toBe(true);
      expect(settled).toBe(false);
      await session.commitTransaction();
      const raced = await saving;
      expect(raced.status).toBe(409);
      expect(raced.body.error.code).toBe("ESTIMATE_CONFIGURATION_CHANGED");
      expect(await EstimateModel.findOne({ leadId: "lead-mode-race" }).lean()).toMatchObject({
        version: saved.body.data.version, lineItems: [{ ratePaise: 2001, rateSource: "configuration", sourceItemVersion: 1 }] });
    } finally {
      fence.mockRestore();
      if (session.inTransaction()) await session.abortTransaction();
      await session.endSession();
    }
  });

  it("saves pricing metadata for direct and grouped temporary rows and detects source changes before submission", async () => {
    await AiEstimatorKnowledgeSectionModel.collection.insertMany([
      { _id: "mode-direct", mainLineId: "line-temp-direct", revisionId: "revision-temp-direct", sectionKey: "advanced", applicability: "configured",
        payload: { pmcMarginBps: 1500, subVendorMarginBps: 0, modeCalculations: { sub_vendor: { lowQuantityLimit: "0", impactBps: 0, baseRatePaise: 307 } } } },
      { _id: "mode-grouped", mainLineId: "line-temp", revisionId: "revision-temp", sectionKey: "advanced", applicability: "configured",
        payload: { pmcMarginBps: 1500, subVendorMarginBps: 0, modeCalculations: { pmc: { baseRatePaise: 109, lowQuantityLimit: "0", impactBps: 0 } } } }
    ] as never[]);
    const { server, publication } = app();
    const path = "/api/v1/leads/lead-temporary-modes/estimate";
    const lines = [directTemporaryLine({ pricingMode: "sub_vendor", rateSource: "configuration",
      itemVersion: 1, revisionVersion: 1, ratePaise: 307 }),
    groupedTemporaryLine({ classification: "special", pricingMode: "pmc", rateSource: "configuration",
      itemVersion: 1, revisionVersion: 1, ratePaise: 16 })];
    const saved = await request(server).put(path).set(bearer("estimator")).send(estimateInput(lines)).expect(200);
    expect(saved.body.data).toMatchObject({ subtotalPaise: 663, gstPaise: 119, totalPaise: 800, roundOffPaise: 18,
      lineItems: [{ itemType: "temporary", pricingMode: "sub_vendor", amountPaise: 614 },
        { itemType: "temporary", pricingMode: "pmc", amountPaise: 49 }] });
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "mode-direct" },
      { $set: { "payload.modeCalculations.sub_vendor.baseRatePaise": 401 } });
    const stale = await request(server).post(`${path}/submit`).set(bearer("estimator")).expect(409);
    expect(stale.body.error.code).toBe("ESTIMATE_CONFIGURATION_CHANGED");
    expect(publication.publishEstimateToClient).not.toHaveBeenCalled();
    const corrected = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([{ ...lines[0], ratePaise: 401 }, lines[1]], ["basket-a"], saved.body.data.version)).expect(200);
    expect(corrected.body.data.subtotalPaise).toBe(851);
    const pending = await request(server).post(path + "/submit").set(bearer("estimator")).expect(409);
    expect(pending.body.error.code).toBe("ESTIMATE_ITEM_APPROVAL_REQUIRED");
    expect(publication.publishEstimateToClient).not.toHaveBeenCalled();
  });

  it("rejects new zero, missing and manual prices while preserving saved zero history and current version checks", async () => {
    await AiEstimatorKnowledgeSectionModel.collection.insertOne({ _id: "mode-a" as never, mainLineId: "line-a", revisionId: "revision-a",
      sectionKey: "advanced", applicability: "configured", payload: { pmcMarginBps: 1500, subVendorMarginBps: 0,
        modeCalculations: { pmc: { baseRatePaise: 0, lowQuantityLimit: "0", impactBps: 0 }, sub_vendor: { lowQuantityLimit: "0", impactBps: 0, baseRatePaise: 2001 } } } });
    const { server } = app(); const path = "/api/v1/leads/lead-mode-validation/estimate";
    const line = configuredLine({ classification: "special", pricingMode: "pmc", ratePaise: 0 });
    for (const invalid of [{ pricingMode: "other" }, { rateSource: "other" }, { pricingMode: undefined }, { classification: "standard" }])
      await request(server).put(path).set(bearer("estimator")).send(estimateInput([{ ...line, ...invalid }])).expect(400);
    for (const invalid of [{ ratePaise: 0 }, { ratePaise: 1 }, { ratePaise: null }, { rateSource: "manual", ratePaise: 7654 }]) {
      const result = await request(server).put(path).set(bearer("estimator")).send(estimateInput([{ ...line, ...invalid }])).expect(400);
      expect(result.body.error.code).toBe("ESTIMATE_PRICE_READ_ONLY");
    }
    for (const invalid of [{ itemVersion: undefined }, { revisionVersion: undefined }])
      await request(server).put(path).set(bearer("estimator")).send(estimateInput([{ ...line, ...invalid }])).expect(409);
    const [history] = await seedHistoricalDraft("lead-mode-validation", [line]);
    const retained = await request(server).put(path).set(bearer("estimator")).send(estimateInput([history], ["basket-a"], 1)).expect(200);
    expect(retained.body.data).toMatchObject({ totalPaise: 0, isIncomplete: false, lineItems: [{ ratePaise: 0 }] });
    const before = await EstimateModel.findById(retained.body.data.id).lean();
    await request(server).put(path).set(bearer("estimator")).send(estimateInput([{ ...history, pricingMode: "in_house", ratePaise: null }], ["basket-a"], 2)).expect(400);
    expect(await EstimateModel.findById(retained.body.data.id).lean()).toEqual(before);
    await AiEstimatorKnowledgeRevisionModel.updateOne({ _id: "revision-a" }, { $inc: { version: 1 } });
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "mode-a" }, { $set: { "payload.modeCalculations.pmc.baseRatePaise": 100 } });
    await request(server).put(path).set(bearer("estimator")).send(estimateInput([{ ...history, ratePaise: 100 }], ["basket-a"], 2)).expect(409);
    const corrected = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([{ ...history, revisionVersion: 2, ratePaise: 15 }], ["basket-a"], 2)).expect(200);
    expect(corrected.body.data).toMatchObject({ subtotalPaise: 19, lineItems: [{ ratePaise: 15, sourceRevisionVersion: 2 }] });
  });

  it("opts into ready Draft and Inactive items without changing the default Active-only catalogue", async () => {
    await seedFixtureItem({ id: "ready-draft-main", status: "draft", subBasketId: "sub-a",
      itemVersion: 4, revisionVersion: 7 });
    await seedFixtureItem({ id: "ready-draft-direct", status: "draft", itemType: "temporary",
      subBasketId: null, percentage: 100,
      completeSections: ["overview", "pricing", "recommendations", "quality"] });
    await seedFixtureItem({ id: "ready-inactive-grouped", status: "inactive", itemType: "temporary",
      subBasketId: "sub-a", revisionStatus: "active", percentage: 100,
      completeSections: ["overview", "advanced", "recommendations", "quality"] });
    await AiEstimatorKnowledgeMainLineModel.collection.updateOne({ _id: "line-a" },
      { $set: { draftRevisionId: "revision-active-pending" }, $inc: { version: 1 } });
    await AiEstimatorKnowledgeRevisionModel.collection.insertOne({
      _id: "revision-active-pending", mainLineId: "line-a", status: "draft", version: 3,
      completeness: { percentage: 100, sections: [
        { sectionKey: "overview", state: "complete" }, { sectionKey: "pricing", state: "complete" },
        { sectionKey: "recommendations", state: "complete" }, { sectionKey: "quality", state: "complete" }
      ] }
    } as never);
    await AiEstimatorKnowledgeSectionModel.collection.insertOne({
      _id: "overview-active-pending", mainLineId: "line-a", revisionId: "revision-active-pending",
      sectionKey: "overview", payload: { uomId: "uom-sq" }
    } as never);
    const { server } = app();
    const defaultPage = await request(server).get("/api/v1/estimation/catalogue?limit=1")
      .set(bearer("estimator")).expect(200);
    const defaultBasket = defaultPage.body.data.items[0];
    expect(defaultBasket.subBaskets[0].mainLines.map((line: { id: string }) => line.id))
      .toEqual(["line-a"]);
    expect(defaultBasket.directTemporaryItems.map((line: { id: string }) => line.id))
      .toEqual(["line-temp-direct"]);
    expect(defaultBasket.subBaskets[0].mainLines[0]).toMatchObject({
      revisionId: "revision-active-pending", itemStatus: "active", revisionStatus: "draft",
      itemVersion: 2, revisionVersion: 3
    });
    const expanded = await request(server).get("/api/v1/estimation/catalogue?limit=1&includeReadyNonActive=true")
      .set(bearer("estimator")).expect(200);
    const basket = expanded.body.data.items[0];
    expect(basket.subBaskets[0].mainLines).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "ready-draft-main", itemStatus: "draft", revisionStatus: "draft",
        itemVersion: 4, revisionVersion: 7, revisionId: "revision-ready-draft-main" })
    ]));
    expect(basket.subBaskets[0].temporaryItems).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "ready-inactive-grouped", itemStatus: "inactive",
        revisionStatus: "active", revisionId: "revision-ready-inactive-grouped" })
    ]));
    expect(basket.directTemporaryItems).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "ready-draft-direct", itemType: "temporary", subBasketId: null,
        itemStatus: "draft", revisionStatus: "draft" })
    ]));
    await request(server).get("/api/v1/estimation/catalogue?includeReadyNonActive=false")
      .set(bearer("estimator")).expect(200);
    await request(server).get("/api/v1/estimation/catalogue?includeReadyNonActive=maybe")
      .set(bearer("estimator")).expect(400);
    await request(server).get("/api/v1/estimation/catalogue?unexpected=true")
      .set(bearer("estimator")).expect(400);
  });

  it("uses an Inactive Draft revision ahead of its retained Active revision and excludes unready sources", async () => {
    const preferred = await seedFixtureItem({ id: "inactive-preferred", status: "inactive",
      revisionStatus: "draft", subBasketId: "sub-a", itemVersion: 5, revisionVersion: 4 });
    await AiEstimatorKnowledgeMainLineModel.collection.updateOne({ _id: "inactive-preferred" },
      { $set: { activeRevisionId: "revision-inactive-old" } });
    await AiEstimatorKnowledgeRevisionModel.collection.insertOne({
      _id: "revision-inactive-old", mainLineId: "inactive-preferred", status: "active", version: 1,
      completeness: { percentage: 100, sections: [{ sectionKey: "overview", state: "complete" },
        { sectionKey: "advanced", state: "complete" }] }
    } as never);
    for (const input of [
      { id: "missing-overview", status: "draft", subBasketId: "sub-a", completeSections: ["advanced"] },
      { id: "missing-mode", status: "inactive", subBasketId: "sub-a", completeSections: ["overview"] },
      { id: "wrong-parent", status: "draft", subBasketId: "sub-b" },
      { id: "archived-ready", status: "archived", subBasketId: "sub-a" },
      { id: "invalid-uom", status: "draft", subBasketId: "sub-a", uomId: "uom-archived" },
      { id: "direct-main", status: "inactive", subBasketId: null }
    ] as const) await seedFixtureItem({ ...input, completeSections: input.completeSections ? [...input.completeSections] : undefined });
    await seedFixtureItem({ id: "inactive-unready-draft", status: "inactive", revisionStatus: "draft",
      subBasketId: "sub-a", completeSections: ["overview"] });
    await AiEstimatorKnowledgeMainLineModel.collection.updateOne({ _id: "inactive-unready-draft" },
      { $set: { activeRevisionId: "revision-unready-old" } });
    await AiEstimatorKnowledgeRevisionModel.collection.insertOne({
      _id: "revision-unready-old", mainLineId: "inactive-unready-draft", status: "active", version: 1,
      completeness: { percentage: 100, sections: [{ sectionKey: "overview", state: "complete" },
        { sectionKey: "advanced", state: "complete" }] }
    } as never);
    const { server } = app();
    const response = await request(server).get("/api/v1/estimation/catalogue?limit=1&includeReadyNonActive=true")
      .set(bearer("estimator")).expect(200);
    const basket = response.body.data.items[0];
    const ids = [
      ...basket.subBaskets[0].mainLines.map((line: { id: string }) => line.id),
      ...basket.subBaskets[0].temporaryItems.map((line: { id: string }) => line.id),
      ...basket.directTemporaryItems.map((line: { id: string }) => line.id)
    ];
    expect(ids).toContain("inactive-preferred");
    expect(basket.subBaskets[0].mainLines).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "inactive-preferred", revisionId: preferred,
        revisionStatus: "draft", itemVersion: 5, revisionVersion: 4 })
    ]));
    for (const id of ["missing-overview", "missing-mode", "wrong-parent", "archived-ready",
      "invalid-uom", "direct-main", "inactive-unready-draft"]) expect(ids).not.toContain(id);
  });
  it("pages ordered active baskets with same-name Sub Baskets and filtered Overview UOMs", async () => {
    const { server } = app();
    const first = await request(server).get("/api/v1/estimation/catalogue?limit=1&offset=0")
      .set(bearer("estimator")).expect(200);
    expect(first.body.data.pagination).toEqual({ limit: 1, offset: 0, total: 3, hasMore: true });
    expect(first.body.data.items[0]).toMatchObject({ id: "basket-a", name: "Electrical", subBaskets: [{
      id: "sub-a", basketId: "basket-a", name: "Shared", temporaryItems: [{
        id: "line-temp", itemType: "temporary", subBasketId: "sub-a"
      }], mainLines: [{
        id: "line-a", mainLineId: "line-a", revisionId: "revision-a",
        itemType: "main_line",
        uom: { id: "uom-sq", code: "SQM", name: "Square metre", decimalScale: 2 }
      }]
    }], directTemporaryItems: [{
      id: "line-temp-direct", itemType: "temporary", subBasketId: null,
      revisionId: "revision-temp-direct", uom: { id: "uom-ea" }
    }] });
    expect(first.body.data.ineligibleLineCount).toBe(2);
    // Design discussion identity is an intentional internal-only workflow field; pricing vendor details stay absent.
    expect(JSON.stringify(first.body.data, (key, value) => key === "designRules" ? undefined : value)).not.toMatch(/vendorId|vendorName|vendorRates|cost|margin|pricePaise/iu);
    await AiEstimatorKnowledgeMainLineModel.collection.updateOne({ _id: "line-b" }, { $unset: { itemType: "" } });
    const second = await request(server).get("/api/v1/estimation/catalogue?limit=1&offset=1")
      .set(bearer("estimator")).expect(200);
    expect(second.body.data.items[0].subBaskets[0]).toMatchObject({
      id: "sub-b", basketId: "basket-b", name: "Shared", mainLines: [{ id: "line-b" }]
    });
    const third = await request(server).get("/api/v1/estimation/catalogue?limit=1&offset=2")
      .set(bearer("estimator")).expect(200);
    expect(third.body.data.items[0]).toMatchObject({ id: "basket-c", directTemporaryItems: [],
      subBaskets: [{ id: "sub-c", mainLines: [], temporaryItems: [] }] });
    expect(third.body.data.pagination.hasMore).toBe(false);
  });

  it("filters ineligible temporary fixtures by parent, revision, UOM, status, and active basket", async () => {
    await AiEstimatorKnowledgeUomModel.collection.insertOne({
      _id: "uom-invalid-scale", code: "BAD", name: "Invalid scale", decimalScale: 8, status: "active"
    } as never);
    await AiEstimatorKnowledgeMainLineModel.collection.insertMany([
      { _id: "temp-wrong-parent", basketId: "basket-a", subBasketId: "sub-b", name: "Wrong parent", displayOrder: 7, itemType: "temporary", status: "active", activeRevisionId: "rev-wrong-parent" },
      { _id: "temp-blank-parent", basketId: "basket-a", subBasketId: "", name: "Blank parent", displayOrder: 7, itemType: "temporary", status: "active", activeRevisionId: "rev-blank-parent" },
      { _id: "temp-bad-uom", basketId: "basket-a", subBasketId: null, name: "Archived UOM", displayOrder: 8, itemType: "temporary", status: "active", activeRevisionId: "rev-bad-uom" },
      { _id: "temp-invalid-scale", basketId: "basket-a", subBasketId: null, name: "Invalid scale", displayOrder: 8, itemType: "temporary", status: "active", activeRevisionId: "rev-invalid-scale" },
      { _id: "temp-stale-revision", basketId: "basket-a", subBasketId: null, name: "Stale revision", displayOrder: 9, itemType: "temporary", status: "active", activeRevisionId: "rev-stale" },
      { _id: "temp-mismatched-revision", basketId: "basket-a", subBasketId: null, name: "Wrong revision owner", displayOrder: 9, itemType: "temporary", status: "active", activeRevisionId: "rev-mismatched" },
      { _id: "temp-no-revision", basketId: "basket-a", subBasketId: null, name: "No revision", displayOrder: 10, itemType: "temporary", status: "active" },
      { _id: "temp-inactive", basketId: "basket-a", subBasketId: null, name: "Inactive", displayOrder: 11, itemType: "temporary", status: "inactive", activeRevisionId: "rev-inactive" },
      { _id: "temp-archived", basketId: "basket-a", subBasketId: null, name: "Archived", displayOrder: 12, itemType: "temporary", status: "archived", activeRevisionId: "rev-archived" },
      { _id: "temp-hidden-basket", basketId: "basket-hidden", subBasketId: null, name: "Hidden", displayOrder: 1, itemType: "temporary", status: "active", activeRevisionId: "rev-hidden" }
    ] as never[]);
    await AiEstimatorKnowledgeRevisionModel.collection.insertMany([
      { _id: "rev-wrong-parent", mainLineId: "temp-wrong-parent", status: "active" },
      { _id: "rev-blank-parent", mainLineId: "temp-blank-parent", status: "active" },
      { _id: "rev-bad-uom", mainLineId: "temp-bad-uom", status: "active" },
      { _id: "rev-invalid-scale", mainLineId: "temp-invalid-scale", status: "active" },
      { _id: "rev-stale", mainLineId: "temp-stale-revision", status: "draft" },
      { _id: "rev-mismatched", mainLineId: "line-a", status: "active" }
    ] as never[]);
    await AiEstimatorKnowledgeSectionModel.collection.insertMany([
      { _id: "overview-wrong-parent", mainLineId: "temp-wrong-parent", revisionId: "rev-wrong-parent", sectionKey: "overview", payload: { uomId: "uom-ea" } },
      { _id: "overview-blank-parent", mainLineId: "temp-blank-parent", revisionId: "rev-blank-parent", sectionKey: "overview", payload: { uomId: "uom-ea" } },
      { _id: "overview-bad-uom", mainLineId: "temp-bad-uom", revisionId: "rev-bad-uom", sectionKey: "overview", payload: { uomId: "uom-archived" } },
      { _id: "overview-invalid-scale", mainLineId: "temp-invalid-scale", revisionId: "rev-invalid-scale", sectionKey: "overview", payload: { uomId: "uom-invalid-scale" } },
      { _id: "overview-stale", mainLineId: "temp-stale-revision", revisionId: "rev-stale", sectionKey: "overview", payload: { uomId: "uom-ea" } }
    ] as never[]);
    const { server } = app();
    const response = await request(server).get("/api/v1/estimation/catalogue?limit=1")
      .set(bearer("estimator")).expect(200);
    expect(response.body.data.ineligibleLineCount).toBe(9);
    expect(response.body.data.items[0].directTemporaryItems.map((item: { id: string }) => item.id))
      .toEqual(["line-temp-direct"]);
    expect(response.body.data.items[0].subBaskets[0].temporaryItems.map((item: { id: string }) => item.id))
      .toEqual(["line-temp"]);
  });

  it("authorizes internal estimating roles including Designer and rechecks active actors", async () => {
    const { server } = app();
    for (const actor of ["estimator", "designer", "superAdmin"] as const) {
      await request(server).get("/api/v1/estimation/catalogue").set(bearer(actor)).expect(200);
      await request(server).get("/api/v1/estimation/catalogue?includeReadyNonActive=true")
        .set(bearer(actor)).expect(200);
      expect(hasPermission(actors[actor].role, "estimation.catalogue.read")).toBe(true);
    }
    for (const actor of ["procurement", "client"] as const) {
      await request(server).get("/api/v1/estimation/catalogue").set(bearer(actor)).expect(403);
      await request(server).get("/api/v1/estimation/catalogue?includeReadyNonActive=true")
        .set(bearer(actor)).expect(403);
      expect(hasPermission(actors[actor].role, "estimation.catalogue.read")).toBe(false);
    }
    await UserModel.updateOne({ _id: "estimator" }, { $set: { active: false } });
    await request(server).get("/api/v1/estimation/catalogue").set(bearer("estimator")).expect(403);
    await request(server).get("/api/v1/estimation/catalogue?limit=101").set(bearer("superAdmin")).expect(400);
  });

  it("saves an incomplete draft, distinguishes zero, and rebases current Configuration on the next save", async () => {
    const { server } = app();
    const path = "/api/v1/leads/lead-a/estimate";
    await seedHistoricalDraft("lead-a", [configuredLine({ ratePaise: null, rateSource: undefined, pricingMode: undefined })]);
    const incomplete = await request(server).get(path).set(bearer("estimator")).expect(200);
    expect(incomplete.body.data).toMatchObject({
      selectedMainBasketIds: ["basket-a"], isIncomplete: true,
      subtotalPaise: 0, gstPaise: 0, totalPaise: 0,
      lineItems: [{ source: "configuration", specification: null, ratePaise: null,
        amountPaise: null, rate: null, amount: null, mainBasketName: "Electrical",
        subBasketName: "Shared", mainLineName: "Wiring", uomName: "Square metre",
        uomDecimalScale: 2 }]
    });
    await request(server).get(`/api/v1/estimates/${incomplete.body.data.id}/pdf`)
      .set(bearer("estimator")).expect(409);
    await request(server).post(`${path}/submit`).set(bearer("estimator")).expect(409);
    const savedId = incomplete.body.data.lineItems[0].id;
    await request(server).put(path).set(bearer("estimator")).send(estimateInput([configuredLine({ id: savedId, ratePaise: 0 })], ["basket-a"], 1)).expect(400);
    await EstimateModel.collection.updateOne({ leadId: "lead-a" }, { $set: { "lineItems.0.ratePaise": 0, "lineItems.0.rate": 0, "lineItems.0.amountPaise": 0, "lineItems.0.amount": 0, isIncomplete: false } });
    const zero = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([configuredLine({ id: savedId, ratePaise: 0, rateSource: undefined, pricingMode: undefined })], ["basket-a"], incomplete.body.data.version)).expect(200);
    expect(zero.body.data).toMatchObject({ isIncomplete: false, subtotalPaise: 0,
      lineItems: [{ id: savedId, ratePaise: 0, amountPaise: 0, rate: 0, amount: 0 }] });
    await AiEstimatorKnowledgeBasketModel.updateOne({ _id: "basket-a" }, { $set: { name: "Renamed" } });
    await AiEstimatorKnowledgeMainLineModel.updateOne({ _id: "line-a" }, { $set: { name: "Renamed", status: "inactive" } });
    await AiEstimatorKnowledgeRevisionModel.updateOne({ _id: "revision-a" }, { $set: {
      completeness: { percentage: 75, sections: [{ sectionKey: "overview", state: "complete" },
        { sectionKey: "advanced", state: "complete" }] }
    } });
    const projected = await request(server).get(path).set(bearer("estimator")).expect(200);
    expect(projected.body.data.lineItems[0]).toMatchObject({ id: savedId,
      mainBasketName: "Renamed", mainLineName: "Renamed", ratePaise: 0 });
    const unmodified = await EstimateModel.findOne({ leadId: "lead-a" }).lean();
    expect(unmodified?.lineItems[0]).toMatchObject({ mainBasketName: "Electrical", mainLineName: "Wiring" });
    await configureFixturePrices();
    const retained = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([configuredLine({ id: savedId, ratePaise: 12999 })], ["basket-a"], zero.body.data.version)).expect(200);
    expect(retained.body.data).toMatchObject({
      subtotalPaise: 16249, gstPaise: 2925, totalPaise: 19200, roundOffPaise: 26,
      subtotal: 162.49, gst: 29.25, total: 192,
      lineItems: [{ id: savedId, revisionId: "revision-a", mainBasketName: "Renamed",
        mainLineName: "Renamed", ratePaise: 12999, amountPaise: 16249 }]
    });
    const persisted = await EstimateModel.findOne({ leadId: "lead-a" }).lean();
    expect(persisted?.lineItems[0]).toMatchObject({ id: savedId, mainLineId: "line-a", amountPaise: 16249 });
  });

  it("refreshes the same Main Line in multiple editable estimates while leaving an approved estimate historical", async () => {
    await configureFixturePrices();
    const { server, publication } = app();
    const paths = ["lead-live-one", "lead-live-two", "lead-approved"].map((leadId) =>
      `/api/v1/leads/${leadId}/estimate`);
    const saved = await Promise.all(paths.map((path) => request(server).put(path)
      .set(bearer("estimator")).send(estimateInput([configuredLine({ classification: "special" })])).expect(200)));
    await EstimateModel.collection.updateOne({ leadId: "lead-approved" }, { $set: { status: "client_approved" } });
    await AiEstimatorKnowledgeMainLineModel.collection.updateOne({ _id: "line-a" }, {
      $set: { name: "Current wiring", draftRevisionId: "revision-a-current" }, $inc: { version: 1 }
    });
    await AiEstimatorKnowledgeRevisionModel.collection.insertOne({
      _id: "revision-a-current", mainLineId: "line-a", status: "draft", version: 1,
      completeness: { percentage: 75, sections: [
        { sectionKey: "overview", state: "complete" }, { sectionKey: "advanced", state: "complete" }
      ] }
    } as never);
    await AiEstimatorKnowledgeSectionModel.collection.insertOne({
      _id: "overview-a-current", mainLineId: "line-a", revisionId: "revision-a-current",
      sectionKey: "overview", payload: { uomId: "uom-sq" }
    } as never);
    const live = await Promise.all(paths.slice(0, 2).map((path) =>
      request(server).get(path).set(bearer("estimator")).expect(200)));
    for (const item of live) {
      expect(item.body.data.lineItems[0]).toMatchObject({
        revisionId: "revision-a-current", mainLineName: "Current wiring",
        sourceRevisionStatus: "draft", classification: "special", quantity: 1.25, ratePaise: 12999
      });
    }
    const approved = await request(server).get(paths[2]!).set(bearer("estimator")).expect(200);
    expect(approved.body.data.lineItems[0]).toMatchObject({
      revisionId: "revision-a", mainLineName: "Wiring", ratePaise: 12999
    });
    const beforeSave = await EstimateModel.findOne({ leadId: "lead-live-one" }).lean();
    expect(beforeSave?.lineItems[0]).toMatchObject({ revisionId: "revision-a", mainLineName: "Wiring" });
    const staleSubmit = await request(server).post(`${paths[0]}/submit`).set(bearer("estimator")).expect(409);
    expect(staleSubmit.body.error.code).toBe("ESTIMATE_CONFIGURATION_CHANGED");
    expect(publication.publishEstimateToClient).not.toHaveBeenCalled();
    const resaved = await request(server).put(paths[0]!).set(bearer("estimator"))
      .send(estimateInput([configuredLine({ id: saved[0]!.body.data.lineItems[0].id,
        classification: "special" })], ["basket-a"], saved[0]!.body.data.version)).expect(200);
    expect(resaved.body.data.lineItems[0]).toMatchObject({
      id: saved[0]!.body.data.lineItems[0].id, revisionId: "revision-a-current",
      mainLineName: "Current wiring", classification: "special", quantity: 1.25, ratePaise: 12999
    });
    const otherSaved = await EstimateModel.findOne({ leadId: "lead-live-two" }).lean();
    expect(otherSaved?.lineItems[0]).toMatchObject({ revisionId: "revision-a", mainLineName: "Wiring" });
  });

  it("flags a changed UOM on draft read and requires a corrected quantity before saving", async () => {
    await configureFixturePrices();
    const { server } = app();
    const path = "/api/v1/leads/lead-uom-changed/estimate";
    const saved = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([configuredLine()])).expect(200);
    await AiEstimatorKnowledgeMainLineModel.collection.updateOne({ _id: "line-a" }, {
      $set: { draftRevisionId: "revision-a-each" }, $inc: { version: 1 }
    });
    await AiEstimatorKnowledgeRevisionModel.collection.insertOne({
      _id: "revision-a-each", mainLineId: "line-a", status: "draft", version: 1,
      completeness: { percentage: 75, sections: [
        { sectionKey: "overview", state: "complete" }, { sectionKey: "advanced", state: "complete" }
      ] }
    } as never);
    await AiEstimatorKnowledgeSectionModel.collection.insertOne({
      _id: "overview-a-each", mainLineId: "line-a", revisionId: "revision-a-each",
      sectionKey: "overview", payload: { uomId: "uom-ea" }
    } as never);
    await configureFixturePrices([configuredLine({ revisionId: "revision-a-each" })]);
    const projected = await request(server).get(path).set(bearer("estimator")).expect(200);
    expect(projected.body.data).toMatchObject({ isIncomplete: true,
      lineItems: [{ id: saved.body.data.lineItems[0].id, uomId: "uom-ea", uomName: "Each",
        previousUomName: "Square metre", configurationUomChanged: true,
        quantity: 1.25, ratePaise: 12999 }] });
    const stale = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([configuredLine({ id: saved.body.data.lineItems[0].id })],
        ["basket-a"], saved.body.data.version)).expect(409);
    expect(stale.body.error.code).toBe("ESTIMATE_UOM_CHANGED");
    const fractional = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([configuredLine({ id: saved.body.data.lineItems[0].id,
        revisionId: "revision-a-each", itemVersion: 2, uomId: "uom-ea" })],
        ["basket-a"], saved.body.data.version)).expect(400);
    expect(fractional.body.error.code).toBe("ESTIMATE_QUANTITY_INVALID");
    const corrected = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([configuredLine({ id: saved.body.data.lineItems[0].id,
        revisionId: "revision-a-each", itemVersion: 2, uomId: "uom-ea", quantity: 2 })],
        ["basket-a"], saved.body.data.version)).expect(200);
    expect(corrected.body.data.lineItems[0]).toMatchObject({
      id: saved.body.data.lineItems[0].id, revisionId: "revision-a-each", sourceItemVersion: 2, uomId: "uom-ea",
      quantity: 2, ratePaise: 12999, amountPaise: 25998, configurationUomChanged: false
    });
  });

  it("fences configured masters and Main Line before a high-value estimate enters approval", async () => {
    await configureFixturePrices([configuredLine({ ratePaise: 200_000_000 })]);
    const { server } = app();
    const path = "/api/v1/leads/lead-high-value-configured/estimate";
    const saved = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([configuredLine({ ratePaise: 200_000_000 })])).expect(200);
    expect(saved.body.data.total).toBeGreaterThan(1_500_000);
    const before = await AiEstimatorKnowledgeMainLineModel.findById("line-a").lean();
    const basketBefore = await AiEstimatorKnowledgeBasketModel.findById("basket-a").lean();
    const subBasketBefore = await AiEstimatorKnowledgeSubBasketModel.findById("sub-a").lean();
    const uomBefore = await AiEstimatorKnowledgeUomModel.findById("uom-sq").lean();
    const submitted = await request(server).post(`${path}/submit`).set(bearer("estimator")).expect(200);
    expect(submitted.body.data.status).toBe("pending_manager_assignment");
    const after = await AiEstimatorKnowledgeMainLineModel.findById("line-a").lean();
    expect(after?.dependencyEpoch).toBe((before?.dependencyEpoch ?? 0) + 1);
    expect(after?.version).toBe(before?.version);
    const basketAfter = await AiEstimatorKnowledgeBasketModel.findById("basket-a").lean();
    const subBasketAfter = await AiEstimatorKnowledgeSubBasketModel.findById("sub-a").lean();
    const uomAfter = await AiEstimatorKnowledgeUomModel.findById("uom-sq").lean();
    for (const [previous, current] of [
      [basketBefore, basketAfter], [subBasketBefore, subBasketAfter], [uomBefore, uomAfter]
    ] as const) {
      expect(current?.dependencyEpoch).toBe((previous?.dependencyEpoch ?? 0) + 1);
      expect(current?.version).toBe(previous?.version);
      expect(current?.updatedAt).toEqual(previous?.updatedAt);
    }
  });

  it("saves Sales scope and working days only for the current estimate and clears them after scope changes", async () => {
    await configureFixturePrices();
    const { server } = app();
    const path = "/api/v1/leads/scope-change-test/estimate";
    const saved = await request(server).put(path).set(bearer("estimator")).send(estimateInput([configuredLine()])).expect(200);
    const { id, version, lineItems } = saved.body.data;
    const scopePath = "/api/v1/estimates/" + id + "/proposal-scope";
    const confirmation = { categories: ["painting"], executionWorkingDays: 7, scopeFingerprint: proposalScopeFingerprint(lineItems) };
    const command = { expectedVersion: version, confirmation };
    await request(server).put(scopePath).set(bearer("otherEstimator")).send(command).expect(404);
    await request(server).put(scopePath).set(bearer("estimator")).send({ ...command,
      confirmation: { ...confirmation, designWorkingDays: 0 } }).expect(400);
    await request(server).put(scopePath).set(bearer("estimator")).send(command).expect(200);
    await request(server).put(scopePath).set(bearer("estimator")).send(command).expect(409);
    const current = await request(server).get(path).set(bearer("estimator")).expect(200);
    expect(current.body.data).toMatchObject({ version: version + 1, proposalScope: confirmation,
      proposalPreview: { templateVersion: "lisno-proposal-v2", terms: { executionWorkingDays: 7, designApplicable: false } } });
    const change = estimateInput([configuredLine({ id: lineItems[0].id, quantity: 9 })], ["basket-a"], version + 1);
    const updated = await request(server).put(path).set(bearer("estimator")).send(change).expect(200);
    expect(updated.body.data.proposalScope).toBeUndefined();
    expect(updated.body.data.proposalPreview.terms.executionWorkingDays).toBeNull();
  });

  it("requires individual price approvals on direct and grouped temporary items before submission", async () => {
    await configureFixturePrices([directTemporaryLine(), groupedTemporaryLine()]);
    const { server, publication } = app();
    const path = "/api/v1/leads/lead-temporary/estimate";
    await seedHistoricalDraft("lead-temporary", [directTemporaryLine({ ratePaise: null }), groupedTemporaryLine()]);
    const incomplete = await request(server).get(path).set(bearer("estimator")).expect(200);
    expect(incomplete.body.data).toMatchObject({
      isIncomplete: true, subtotalPaise: 2703, gstPaise: 487, totalPaise: 3200, roundOffPaise: 10,
      lineItems: [{ itemType: "temporary", subBasketId: null, subBasketName: null,
        mainBasketName: "Electrical", mainLineName: "Direct temporary", amountPaise: null },
      { itemType: "temporary", subBasketId: "sub-a", subBasketName: "Shared",
        mainLineName: "Temporary", amountPaise: 2703 }]
    });
    await request(server).post(`${path}/submit`).set(bearer("estimator")).expect(409);
    const directId = incomplete.body.data.lineItems[0].id;
    const groupedId = incomplete.body.data.lineItems[1].id;
    await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([directTemporaryLine({ id: directId, ratePaise: 0 }), groupedTemporaryLine({ id: groupedId })], ["basket-a"], 1)).expect(400);
    await EstimateModel.collection.updateOne({ leadId: "lead-temporary" }, { $set: {
      "lineItems.0.ratePaise": 0, "lineItems.0.rate": 0, "lineItems.0.amountPaise": 0, "lineItems.0.amount": 0, isIncomplete: false
    } });
    const zero = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([
        directTemporaryLine({ id: directId, ratePaise: 0 }),
        groupedTemporaryLine({ id: groupedId })
      ], ["basket-a"], incomplete.body.data.version)).expect(400);
    expect(zero.body.error.code).toBe("ESTIMATE_PRICE_READ_ONLY");
    const reloaded = await request(server).get(path).set(bearer("estimator")).expect(200);
    expect(reloaded.body.data.lineItems[0]).toMatchObject({
      id: directId, itemType: "temporary", subBasketId: null, subBasketName: null
    });
    await AiEstimatorKnowledgeMainLineModel.updateOne({ _id: "line-temp-direct" },
      { $set: { name: "Renamed direct", status: "inactive" } });
    await AiEstimatorKnowledgeRevisionModel.updateOne({ _id: "revision-temp-direct" }, { $set: {
      completeness: { percentage: 75, sections: [{ sectionKey: "overview", state: "complete" },
        { sectionKey: "advanced", state: "complete" }] }
    } });
    const retained = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([
        directTemporaryLine({ id: directId }), groupedTemporaryLine({ id: groupedId })
      ], ["basket-a"], incomplete.body.data.version)).expect(200);
    expect(retained.body.data).toMatchObject({
      isIncomplete: false, subtotalPaise: 4705, gstPaise: 847, totalPaise: 5600, roundOffPaise: 48,
      lineItems: [{ id: directId, itemType: "temporary", subBasketId: null,
        subBasketName: null, mainLineName: "Renamed direct", ratePaise: 1001, amountPaise: 2002 },
      { id: groupedId, itemType: "temporary", subBasketId: "sub-a", amountPaise: 2703 }]
    });
    const persisted = await EstimateModel.findOne({ leadId: "lead-temporary" }).lean();
    expect(persisted?.lineItems[0]).toMatchObject({
      id: directId, itemType: "temporary", subBasketId: null, subBasketName: null,
      mainLineName: "Renamed direct", amountPaise: 2002
    });
    const reviewsPath = "/api/v1/estimate-item-reviews";
    for (const lineId of [directId, groupedId]) {
      await request(server).post(path + "/submit").set(bearer("estimator")).expect(409);
      expect(publication.publishEstimateToClient).not.toHaveBeenCalled();
      const requested = await request(server).post(reviewsPath + "/estimates/" + retained.body.data.id + "/requests")
        .set(bearer("estimator")).send({ kind: "price", lineId,
          expectedEstimateVersion: retained.body.data.version, idempotencyKey: "test-request-" + lineId }).expect(200);
      const review = requested.body.data;
      expect(review).toMatchObject({ lineId, status: "pending" });
      expect(review).not.toHaveProperty("price");
      const queue = await request(server).get(reviewsPath + "/inbox").set(bearer("superAdmin")).expect(200);
      expect(queue.body.data.items).toContainEqual(expect.objectContaining({ id: review.id,
        price: expect.objectContaining({ amountPaise: lineId === directId ? 2002 : 2703 }) }));
      await request(server).post(reviewsPath + "/requests/" + review.id + "/decision")
        .set(bearer("superAdmin")).send({ expectedVersion: review.version,
          decision: "approve", idempotencyKey: "test-approve-" + lineId }).expect(200);
    }
    await request(server).post(`${path}/submit`).set(bearer("estimator")).expect(200);
    expect(publication.publishEstimateToClient).toHaveBeenCalledWith(expect.objectContaining({
      estimateId: retained.body.data.id, expectedEstimateVersion: retained.body.data.version
    }));
  });

  it("rejects wrong type, parent, revision, UOM, and unselected basket for new temporary items", async () => {
    const { server } = app();
    const path = "/api/v1/leads/lead-invalid-temp/estimate";
    for (const [line, baskets, status] of [
      [directTemporaryLine({ itemType: "main_line" }), ["basket-a"], 400],
      [directTemporaryLine({ subBasketId: "sub-a" }), ["basket-a"], 409],
      [groupedTemporaryLine({ subBasketId: null }), ["basket-a"], 409],
      [groupedTemporaryLine({ subBasketId: "sub-b" }), ["basket-a"], 409],
      [directTemporaryLine({ revisionId: "revision-a" }), ["basket-a"], 409],
      [directTemporaryLine({ uomId: "uom-sq" }), ["basket-a"], 409],
      [directTemporaryLine(), ["basket-b"], 400],
      [configuredLine({ itemType: "temporary" }), ["basket-a"], 409],
      [configuredLine({ subBasketId: null }), ["basket-a"], 400]
    ] as const) {
      await request(server).put(path).set(bearer("estimator"))
        .send(estimateInput([line], [...baskets])).expect(status);
    }
    expect(await EstimateModel.countDocuments({ leadId: "lead-invalid-temp" })).toBe(0);
  });

  it("rejects a temporary item that deactivates after catalogue read but before first save", async () => {
    const { server } = app();
    await request(server).get("/api/v1/estimation/catalogue").set(bearer("estimator")).expect(200);
    await AiEstimatorKnowledgeMainLineModel.updateOne({ _id: "line-temp-direct" },
      { $set: { status: "inactive" } });
    const response = await request(server).put("/api/v1/leads/lead-stale-temp/estimate")
      .set(bearer("estimator")).send(estimateInput([directTemporaryLine()])).expect(409);
    expect(response.body.error.code).toBe("ESTIMATE_CATALOGUE_CHANGED");
    expect(await EstimateModel.countDocuments({ leadId: "lead-stale-temp" })).toBe(0);
  });

  it("reads and edits a historical configured line without an item type as an ordinary Main Line", async () => {
    await configureFixturePrices();
    const { server } = app();
    const path = "/api/v1/leads/lead-historical/estimate";
    const first = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([configuredLine()])).expect(200);
    const savedId = first.body.data.lineItems[0].id;
    await EstimateModel.collection.updateOne({ _id: first.body.data.id },
      { $unset: { "lineItems.0.itemType": "", "lineItems.0.sourceItemStatus": "",
        "lineItems.0.sourceRevisionStatus": "", "lineItems.0.sourceItemVersion": "",
        "lineItems.0.sourceRevisionVersion": "" } });
    const historical = await request(server).get(path).set(bearer("estimator")).expect(200);
    expect(historical.body.data.lineItems[0]).toMatchObject({ itemType: "main_line",
      sourceItemStatus: "active", sourceRevisionStatus: "active" });
    const diskBeforeSave = await EstimateModel.findById(first.body.data.id).lean();
    expect(diskBeforeSave?.lineItems[0]).not.toHaveProperty("itemType");
    await configureFixturePrices([configuredLine({ ratePaise: 1000 })]);
    const revised = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([configuredLine({ id: savedId, ratePaise: 1000 })],
        ["basket-a"], first.body.data.version)).expect(200);
    expect(revised.body.data.lineItems[0]).toMatchObject({
      id: savedId, itemType: "main_line", subBasketId: "sub-a", subBasketName: "Shared",
      sourceItemStatus: "active"
    });
  });

  it("requires current Draft and Inactive versions on first save, then retains an archived source only in drafts", async () => {
    const draftRevision = await seedFixtureItem({ id: "save-draft", status: "draft",
      itemType: "temporary", subBasketId: null, itemVersion: 5, revisionVersion: 8 });
    const inactiveRevision = await seedFixtureItem({ id: "save-inactive", status: "inactive",
      subBasketId: "sub-a", itemVersion: 6, revisionVersion: 2 });
    const { server } = app();
    const path = "/api/v1/leads/lead-ready-save/estimate";
    const draftLine = directTemporaryLine({ catalogueId: "save-draft", mainLineId: "save-draft",
      revisionId: draftRevision, quantity: 2 });
    const inactiveLine = configuredLine({ catalogueId: "save-inactive", mainLineId: "save-inactive",
      revisionId: inactiveRevision, uomId: "uom-ea", quantity: 2 });
    for (const line of [draftLine, { ...draftLine, itemVersion: 5 },
      { ...draftLine, itemVersion: 4, revisionVersion: 8 },
      { ...inactiveLine, revisionVersion: 2 }]) {
      const rejected = await request(server).put(path).set(bearer("estimator"))
        .send(estimateInput([line])).expect(409);
      expect(rejected.body.error.code).toBe("ESTIMATE_CATALOGUE_CHANGED");
    }
    await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: draftRevision },
      { $inc: { version: 1 } });
    const stale = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([{ ...draftLine, itemVersion: 5, revisionVersion: 8 }])).expect(409);
    expect(stale.body.error.code).toBe("ESTIMATE_CATALOGUE_CHANGED");
    expect(await EstimateModel.countDocuments({ leadId: "lead-ready-save" })).toBe(0);
    await configureFixturePrices([draftLine, inactiveLine]);
    const saved = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([
        { ...draftLine, itemVersion: 5, revisionVersion: 9 },
        { ...inactiveLine, itemVersion: 6, revisionVersion: 2 }
      ])).expect(200);
    expect(saved.body.data.lineItems).toEqual([
      expect.objectContaining({ itemType: "temporary", sourceItemStatus: "draft",
        sourceRevisionStatus: "draft", sourceItemVersion: 5, sourceRevisionVersion: 9,
        revisionId: draftRevision, subBasketId: null, amountPaise: 2002 }),
      expect.objectContaining({ itemType: "main_line", sourceItemStatus: "inactive",
        sourceRevisionStatus: "active", sourceItemVersion: 6, sourceRevisionVersion: 2,
        revisionId: inactiveRevision, subBasketId: "sub-a", amountPaise: 25998 })
    ]);
    await AiEstimatorKnowledgeMainLineModel.collection.updateOne({ _id: "save-draft" },
      { $set: { name: "Changed source", status: "archived" }, $inc: { version: 1 } });
    await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: draftRevision },
      { $inc: { version: 1 } });
    const projected = await request(server).get(path).set(bearer("estimator")).expect(200);
    expect(projected.body.data.lineItems[0]).toMatchObject({ configurationSourceUnavailable: true });
    const archivedInput = { ...draftLine, id: saved.body.data.lineItems[0].id, itemVersion: 5, revisionVersion: 9 };
    const liveInput = { ...inactiveLine, id: saved.body.data.lineItems[1].id, itemVersion: 6, revisionVersion: 2, quantity: 3 };
    const requiredIds = ["basket-a"];
    const version = saved.body.data.version;
    const tampered = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([{ ...archivedInput, quantity: 99 }, liveInput], requiredIds, version)).expect(409);
    expect(tampered.body.error.code).toBe("ESTIMATE_CONFIGURATION_UNAVAILABLE");
    const retained = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([archivedInput, liveInput], requiredIds, version)).expect(200);
    expect(retained.body.data).toMatchObject({ version: version + 1, status: "draft", isIncomplete: true });
    const reloaded = await request(server).get(path).set(bearer("estimator")).expect(200);
    expect(reloaded.body.data.lineItems[0]).toMatchObject({ id: archivedInput.id, quantity: 2,
      configurationSourceUnavailable: true, amountPaise: 2002 });
    expect(reloaded.body.data.lineItems[1]).toMatchObject({ id: liveInput.id, quantity: 3 });
    const stored = await EstimateModel.findOne({ leadId: "lead-ready-save" }).lean();
    expect(stored?.lineItems[0]).toMatchObject({ sourceItemStatus: "draft",
      sourceRevisionStatus: "draft", sourceItemVersion: 5, sourceRevisionVersion: 9 });
    const staleSave = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([archivedInput, liveInput], requiredIds, version)).expect(409);
    expect(staleSave.body.error.code).toBe("ESTIMATE_VERSION_CONFLICT");
    const submit = await request(server).post(`${path}/submit`).set(bearer("estimator"))
      .send({ expectedVersion: version + 1 }).expect(409);
    expect(submit.body.error.code).toBe("ESTIMATE_CONFIGURATION_UNAVAILABLE");
  });

  it("rejects changed readiness or lifecycle between catalogue read and first save", async () => {
    const readinessRevision = await seedFixtureItem({ id: "readiness-changed", status: "draft",
      subBasketId: "sub-a", itemVersion: 2, revisionVersion: 3 });
    const lifecycleRevision = await seedFixtureItem({ id: "lifecycle-changed", status: "draft",
      subBasketId: "sub-a", itemVersion: 4, revisionVersion: 5 });
    const { server } = app();
    const catalogue = await request(server).get("/api/v1/estimation/catalogue?limit=1&includeReadyNonActive=true")
      .set(bearer("estimator")).expect(200);
    expect(catalogue.body.data.items[0].subBaskets[0].mainLines).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "readiness-changed", itemVersion: 2, revisionVersion: 3 }),
      expect.objectContaining({ id: "lifecycle-changed", itemVersion: 4, revisionVersion: 5 })
    ]));
    await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: readinessRevision },
      { $set: { "completeness.sections": [
        { sectionKey: "overview", state: "complete" },
        { sectionKey: "advanced", state: "needs_attention" }
      ] }, $inc: { version: 1 } });
    await AiEstimatorKnowledgeMainLineModel.collection.updateOne({ _id: "lifecycle-changed" },
      { $set: { status: "inactive" }, $inc: { version: 1 } });
    const readinessLine = configuredLine({ catalogueId: "readiness-changed",
      mainLineId: "readiness-changed", revisionId: readinessRevision, uomId: "uom-ea",
      quantity: 2, itemVersion: 2, revisionVersion: 3 });
    const lifecycleLine = configuredLine({ catalogueId: "lifecycle-changed",
      mainLineId: "lifecycle-changed", revisionId: lifecycleRevision, uomId: "uom-ea",
      quantity: 2, itemVersion: 4, revisionVersion: 5 });
    for (const line of [readinessLine, { ...readinessLine, revisionVersion: 4 }, lifecycleLine]) {
      const response = await request(server).put("/api/v1/leads/lead-stale-ready/estimate")
        .set(bearer("estimator")).send(estimateInput([line])).expect(409);
      expect(response.body.error.code).toBe("ESTIMATE_CATALOGUE_CHANGED");
    }
    const activeWithVersion = await request(server).put("/api/v1/leads/lead-active-version/estimate")
      .set(bearer("estimator")).send(estimateInput([configuredLine({ itemVersion: 99,
        revisionVersion: 1 })])).expect(409);
    expect(activeWithVersion.body.error.code).toBe("ESTIMATE_CATALOGUE_CHANGED");
    expect(await EstimateModel.countDocuments({ leadId: { $in: ["lead-stale-ready", "lead-active-version"] } })).toBe(0);
  });

  it("rejects stale first selection, wrong UOM precision, duplicate identity and invalid paise", async () => {
    const { server } = app();
    const path = "/api/v1/leads/lead-b/estimate";
    await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([configuredLine({ revisionId: "old-revision" })])).expect(409);
    await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([configuredLine({ subBasketId: "sub-b" })])).expect(409);
    await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([configuredLine()], ["basket-hidden"])).expect(409);
    await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([configuredLine({ quantity: 1.234 })])).expect(400);
    await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([configuredLine(), configuredLine()])).expect(400);
    await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([configuredLine({ ratePaise: 1.5 })])).expect(400);
    expect(await EstimateModel.countDocuments({ leadId: "lead-b" })).toBe(0);
  });

  it("rejects stale configured draft saves and protects basket-only selections", async () => {
    await configureFixturePrices([configuredLine({ ratePaise: 1000 })]);
    const { server } = app();
    const path = "/api/v1/leads/lead-cas/estimate";
    const first = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([configuredLine({ ratePaise: 1000 })])).expect(200);
    const savedId = first.body.data.lineItems[0].id;
    await configureFixturePrices([configuredLine({ ratePaise: 2000 })]);
    const second = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([configuredLine({ id: savedId, ratePaise: 2000 })], ["basket-a"], first.body.data.version)).expect(200);
    expect(second.body.data.version).toBe(first.body.data.version + 1);
    const stale = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([configuredLine({ id: savedId, ratePaise: 3000 })], ["basket-a"], first.body.data.version)).expect(409);
    expect(stale.body.error.code).toBe("ESTIMATE_VERSION_CONFLICT");
    await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([configuredLine({ id: savedId, ratePaise: 3000 })])).expect(409);
    const persisted = await EstimateModel.findOne({ leadId: "lead-cas" }).lean();
    expect(persisted?.lineItems[0]).toMatchObject({ id: savedId, ratePaise: 2000 });

    const selectionPath = "/api/v1/leads/lead-basket-only/estimate";
    const basketOnly = await request(server).put(selectionPath).set(bearer("estimator"))
      .send(estimateInput([], ["basket-c"])).expect(200);
    expect(basketOnly.body.data.selectedMainBasketIds).toEqual(["basket-c"]);
    const changed = await request(server).put(selectionPath).set(bearer("estimator"))
      .send({ ...estimateInput([], ["basket-c"]), expectedVersion: basketOnly.body.data.version, propertyType: "villa" }).expect(200);
    expect(changed.body.data.version).toBe(basketOnly.body.data.version + 1);
    await request(server).put(selectionPath).set(bearer("estimator"))
      .send({ ...estimateInput([], ["basket-c"]), expectedVersion: basketOnly.body.data.version, propertyType: "stale" }).expect(409);
  });

  it("persists independent basket and configured item classifications by stable IDs", async () => {
    const { server } = app();
    const path = "/api/v1/leads/lead-classified/estimate";
    const rooms = [{ id: "room-one", label: "Living room" }, { id: "room-two", label: "Bedroom" }];
    const lines = [
      configuredLine({ roomId: "room-one", roomName: "Living room", classification: "special" }),
      configuredLine({ roomId: "room-two", roomName: "Bedroom", quantity: 2,
        ratePaise: 1000, modeTier: "premium", classification: "standard" }),
      configuredLine({ catalogueId: "line-b", mainLineId: "line-b", mainBasketId: "basket-b",
        subBasketId: "sub-b", revisionId: "revision-b", uomId: "uom-ea", roomId: "room-two",
        roomName: "Bedroom", quantity: 1, ratePaise: 2000, classification: "special" }),
      directTemporaryLine({ classification: "standard" })
    ];
    await configureFixturePrices(lines);
    const basketClassifications = [
      { mainBasketId: "basket-a", classification: "special" },
      { mainBasketId: "basket-b", classification: "standard" },
      { mainBasketId: "basket-c", classification: "special" }
    ];
    const first = await request(server).put(path).set(bearer("estimator")).send({
      propertyType: "apartment", rooms, scopes: [],
      selectedMainBasketIds: ["basket-a", "basket-b", "basket-c"],
      selectedMainBasketClassifications: basketClassifications,
      lineItems: lines
    }).expect(200);
    expect(first.body.data).toMatchObject({
      selectedMainBasketClassifications: basketClassifications,
      subtotalPaise: 22_251, gstPaise: 4_005, totalPaise: 26_300, roundOffPaise: 44
    });
    expect(first.body.data.lineItems.map((line: { roomId: string; mainLineId: string;
      itemType?: string; classification: string }) => ({ roomId: line.roomId, mainLineId: line.mainLineId,
      itemType: line.itemType, classification: line.classification }))).toEqual([
      { roomId: "room-one", mainLineId: "line-a", itemType: "main_line", classification: "special" },
      { roomId: "room-two", mainLineId: "line-a", itemType: "main_line", classification: "standard" },
      { roomId: "room-two", mainLineId: "line-b", itemType: "main_line", classification: "special" },
      { roomId: "room-one", mainLineId: "line-temp-direct", itemType: "temporary", classification: "standard" }
    ]);
    const reloaded = await request(server).get(path).set(bearer("estimator")).expect(200);
    expect(reloaded.body.data.selectedMainBasketClassifications).toEqual(basketClassifications);
    const priorIds = new Map(first.body.data.lineItems.map((line: { roomId: string; mainLineId: string; id: string }) =>
      [`${line.roomId}:${line.mainLineId}`, line.id]));
    const olderClientSave = await request(server).put(path).set(bearer("estimator")).send({
      propertyType: "apartment", rooms, scopes: [], expectedVersion: first.body.data.version,
      selectedMainBasketIds: ["basket-b", "basket-a", "basket-c"],
      lineItems: [...lines].reverse().map(({ classification: _classification, ...line }) => line)
    }).expect(200);
    expect(olderClientSave.body.data.selectedMainBasketClassifications).toEqual([
      basketClassifications[1], basketClassifications[0], basketClassifications[2]
    ]);
    expect(olderClientSave.body.data.lineItems.map((line: { roomId: string; mainLineId: string;
      id: string; classification: string }) => ({
      id: line.id, classification: line.classification,
      expectedId: priorIds.get(`${line.roomId}:${line.mainLineId}`)
    }))).toEqual([
      { id: priorIds.get("room-one:line-temp-direct"), classification: "standard", expectedId: priorIds.get("room-one:line-temp-direct") },
      { id: priorIds.get("room-two:line-b"), classification: "special", expectedId: priorIds.get("room-two:line-b") },
      { id: priorIds.get("room-two:line-a"), classification: "standard", expectedId: priorIds.get("room-two:line-a") },
      { id: priorIds.get("room-one:line-a"), classification: "special", expectedId: priorIds.get("room-one:line-a") }
    ]);
    expect(olderClientSave.body.data).toMatchObject({ subtotalPaise: 22_251, totalPaise: 26_300, roundOffPaise: 44 });
    const stale = await request(server).put(path).set(bearer("estimator")).send({
      ...estimateInput([], ["basket-a"], first.body.data.version),
      selectedMainBasketClassifications: [{ mainBasketId: "basket-a", classification: "standard" }]
    }).expect(409);
    expect(stale.body.error.code).toBe("ESTIMATE_VERSION_CONFLICT");
  });

  it("rejects invalid explicit classifications and defaults historical missing values without rewriting them", async () => {
    await configureFixturePrices();
    const { server } = app();
    const path = "/api/v1/leads/lead-classification-validation/estimate";
    const input = estimateInput([configuredLine()], ["basket-a", "basket-c"]);
    for (const selectedMainBasketClassifications of [
      [{ mainBasketId: "basket-a", classification: "special" }],
      [{ mainBasketId: "basket-a", classification: "special" }, { mainBasketId: "basket-a", classification: "standard" }],
      [{ mainBasketId: "basket-a", classification: "special" }, { mainBasketId: "basket-other", classification: "standard" }],
      [{ mainBasketId: "basket-a", classification: "custom" }, { mainBasketId: "basket-c", classification: "standard" }]
    ]) {
      await request(server).put(path).set(bearer("estimator"))
        .send({ ...input, selectedMainBasketClassifications }).expect(400);
    }
    await request(server).put(path).set(bearer("estimator"))
      .send({ ...input, lineItems: [configuredLine({ classification: "custom" })] }).expect(400);
    expect(await EstimateModel.countDocuments({ leadId: "lead-classification-validation" })).toBe(0);

    const saved = await request(server).put(path).set(bearer("estimator"))
      .send({ ...input, selectedMainBasketClassifications: [
        { mainBasketId: "basket-a", classification: "special" },
        { mainBasketId: "basket-c", classification: "standard" }
      ], lineItems: [configuredLine({ classification: "special" })] }).expect(200);
    const { selectedMainBasketIds: _selectedMainBasketIds, ...withoutSelectedIds } = input;
    await request(server).put(path).set(bearer("estimator"))
      .send({ ...withoutSelectedIds, expectedVersion: saved.body.data.version,
        selectedMainBasketClassifications: [{ mainBasketId: "basket-a", classification: "special" }] })
      .expect(400);
    await EstimateModel.collection.updateOne({ leadId: "lead-classification-validation" }, {
      $unset: { selectedMainBasketClassifications: "", "lineItems.$[].classification": "" }
    });
    const historical = await request(server).get(path).set(bearer("estimator")).expect(200);
    expect(historical.body.data.selectedMainBasketClassifications).toEqual([
      { mainBasketId: "basket-a", classification: "standard" },
      { mainBasketId: "basket-c", classification: "standard" }
    ]);
    expect(historical.body.data.lineItems[0].classification).toBe("standard");
    const disk = await EstimateModel.collection.findOne({ leadId: "lead-classification-validation" });
    expect(disk).not.toHaveProperty("selectedMainBasketClassifications");
    expect(disk?.lineItems[0]).not.toHaveProperty("classification");
    const resaved = await request(server).put(path).set(bearer("estimator"))
      .send({ ...input, expectedVersion: saved.body.data.version }).expect(200);
    expect(resaved.body.data.selectedMainBasketClassifications).toEqual(historical.body.data.selectedMainBasketClassifications);
    expect(resaved.body.data.lineItems[0].classification).toBe("standard");
  });

  it("persists shared recommendation origins and cascades deselection before calculating totals", async () => {
    await seedFixtureItem({ id: "line-c", status: "active", subBasketId: "sub-a" });
    const { server } = app();
    const path = "/api/v1/leads/lead-recommended-chain/estimate";
    const sourceA = configuredLine();
    const sourceC = configuredLine({ catalogueId: "line-c", mainLineId: "line-c",
      revisionId: "revision-line-c", itemVersion: 2, revisionVersion: 3, uomId: "uom-ea", quantity: 1, ratePaise: 4000 });
    const sharedTarget = configuredLine({ catalogueId: "line-b", mainLineId: "line-b",
      mainBasketId: "basket-b", subBasketId: "sub-b", revisionId: "revision-b",
      uomId: "uom-ea", quantity: 1, ratePaise: 2000,
      recommendationSourceMainLineIds: ["line-a", "line-c"] });
    const chainedTarget = groupedTemporaryLine({ recommendationSourceMainLineIds: ["line-b"] });
    const selected = ["basket-a", "basket-b"];
    await configureFixturePrices([sourceA, sourceC, sharedTarget, chainedTarget]);
    const initial = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([sourceA, sourceC, sharedTarget, chainedTarget], selected)).expect(200);
    expect(initial.body.data).toMatchObject({ subtotalPaise: 24952, gstPaise: 4491,
      lineItems: [
        { included: true }, { included: true },
        { included: true, recommendationSourceMainLineIds: ["line-a", "line-c"] },
        { included: true, recommendationSourceMainLineIds: ["line-b"] }
      ] });
    const reloaded = await request(server).get(path).set(bearer("estimator")).expect(200);
    expect(reloaded.body.data.lineItems[2].recommendationSourceMainLineIds).toEqual(["line-a", "line-c"]);
    const lineIds = initial.body.data.lineItems.map((line: { id: string }) => line.id);

    const oneSourceRemoved = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([{ ...sourceA, included: false }, sourceC, sharedTarget, chainedTarget],
        selected, initial.body.data.version)).expect(200);
    expect(oneSourceRemoved.body.data).toMatchObject({ subtotalPaise: 8703, gstPaise: 1567,
      lineItems: [
        { included: false, amountPaise: 0 }, { included: true },
        { included: true, recommendationSourceMainLineIds: ["line-c"] },
        { included: true, recommendationSourceMainLineIds: ["line-b"] }
      ] });

    const allSourcesRemoved = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([{ ...sourceA, included: false }, { ...sourceC, included: false },
        sharedTarget, chainedTarget], selected, oneSourceRemoved.body.data.version)).expect(200);
    expect(allSourcesRemoved.body.data).toMatchObject({ subtotalPaise: 0, gstPaise: 0, totalPaise: 0,
      lineItems: [
        { included: false }, { included: false },
        { included: false, amountPaise: 0, quantity: 1, ratePaise: 2000,
          recommendationSourceMainLineIds: [] },
        { included: false, amountPaise: 0, quantity: 3, ratePaise: 901,
          recommendationSourceMainLineIds: [] }
      ] });
    expect(allSourcesRemoved.body.data.lineItems.map((line: { id: string }) => line.id)).toEqual(lineIds);
    const stored = await EstimateModel.findOne({ leadId: "lead-recommended-chain" }).lean();
    expect(stored?.lineItems[2]).toMatchObject({ included: false, amountPaise: 0,
      recommendationSourceMainLineIds: [] });
  });

  it("saves a probable addition and its required descendant with the current configured prices and origins", async () => {
    const { server } = app();
    const path = "/api/v1/leads/lead-probable-required/estimate";
    const source = configuredLine();
    const probable = configuredLine({ catalogueId: "line-b", mainLineId: "line-b", mainBasketId: "basket-b",
      subBasketId: "sub-b", revisionId: "revision-b", uomId: "uom-ea", quantity: 2,
      modeTier: "premium", ratePaise: 3001, recommendationSourceMainLineIds: ["line-a"] });
    const required = groupedTemporaryLine({ recommendationSourceMainLineIds: ["line-b"] });
    await configureFixturePrices([source, probable, required]);
    await AiEstimatorKnowledgeSectionModel.collection.insertMany([
      { _id: "probable-rule" as never, mainLineId: "line-a", revisionId: "revision-a",
        sectionKey: "recommendations", applicability: "configured", payload: { budgetAlterations: [
          { id: "optional-b", trigger: "added", action: "add", requirement: "can", active: true,
            targetKind: "main_line", targetType: "catalog", targetBasketId: "basket-b", targetSubBasketId: "sub-b", targetMainLineId: "line-b", reason: "Optional finish" }
        ] } },
      { _id: "descendant-rule" as never, mainLineId: "line-b", revisionId: "revision-b",
        sectionKey: "recommendations", applicability: "configured", payload: { budgetAlterations: [
          { id: "required-temp", trigger: "added", action: "add", requirement: "must", active: true,
            targetKind: "main_line", targetType: "temporary", targetBasketId: "basket-a", targetSubBasketId: "sub-a", targetMainLineId: "line-temp", reason: "Required preparation" }
        ] } }
    ]);
    const recommendations = await request(server).get("/api/v1/estimation/catalogue/recommendations")
      .query({ mainLineIds: "line-a,line-b" }).set(bearer("estimator")).expect(200);
    expect(recommendations.body.data.sources).toEqual(expect.arrayContaining([
      expect.objectContaining({ mainLineId: "line-a", rules: [expect.objectContaining({ requirement: "can", targetMainLineId: "line-b" })] }),
      expect.objectContaining({ mainLineId: "line-b", rules: [expect.objectContaining({ requirement: "must", targetMainLineId: "line-temp", available: true })] })
    ]));
    const saved = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([source, probable, required], ["basket-a", "basket-b"])).expect(200);
    expect(saved.body.data).toMatchObject({ subtotalPaise: 24954, gstPaise: 4492, totalPaise: 29400,
      lineItems: [{ included: true },
        { included: true, quantity: 2, modeTier: "premium", ratePaise: 3001, recommendationSourceMainLineIds: ["line-a"] },
        { included: true, quantity: 3, itemType: "temporary", recommendationSourceMainLineIds: ["line-b"] }] });
    const reloaded = await request(server).get(path).set(bearer("estimator")).expect(200);
    expect(reloaded.body.data.lineItems).toEqual(saved.body.data.lineItems);
    expect(reloaded.body.data.totalPaise).toBe(saved.body.data.totalPaise);
  });

  it("persists frontend-pruned cyclic dependencies without changing an independent selection in another room", async () => {
    const { server } = app();
    const path = "/api/v1/leads/lead-pruned-cycle/estimate";
    const source = configuredLine();
    const target = configuredLine({ catalogueId: "line-b", mainLineId: "line-b", mainBasketId: "basket-b",
      subBasketId: "sub-b", revisionId: "revision-b", uomId: "uom-ea", quantity: 1,
      ratePaise: 2000, recommendationSourceMainLineIds: ["line-a", "line-temp"] });
    const descendant = groupedTemporaryLine({ recommendationSourceMainLineIds: ["line-b"] });
    const independent = { ...target, roomId: "room-two", roomName: "Bedroom", quantity: 2, recommendationSourceMainLineIds: [] };
    const rooms = [{ id: "room-one", label: "Living room" }, { id: "room-two", label: "Bedroom" }];
    await configureFixturePrices([source, target, descendant]);
    const saved = await request(server).put(path).set(bearer("estimator"))
      .send({ ...estimateInput([source, target, descendant, independent], ["basket-a", "basket-b"]), rooms }).expect(200);
    const pruned = [source, target, descendant].map(line => ({ ...line, included: false, recommendationSourceMainLineIds: [] }));
    const removed = await request(server).put(path).set(bearer("estimator"))
      .send({ ...estimateInput([...pruned, independent], ["basket-a", "basket-b"], saved.body.data.version), rooms }).expect(200);
    expect(removed.body.data).toMatchObject({ subtotalPaise: 4000, gstPaise: 720, totalPaise: 4700,
      lineItems: [
        { included: false, amountPaise: 0, recommendationSourceMainLineIds: [] },
        { included: false, amountPaise: 0, recommendationSourceMainLineIds: [] },
        { included: false, amountPaise: 0, recommendationSourceMainLineIds: [] },
        { roomId: "room-two", included: true, quantity: 2, amountPaise: 4000, recommendationSourceMainLineIds: [] }
      ] });
    expect(removed.body.data.lineItems.map((line: { id: string }) => line.id)).toEqual(saved.body.data.lineItems.map((line: { id: string }) => line.id));
    const reloaded = await request(server).get(path).set(bearer("estimator")).expect(200);
    expect(reloaded.body.data.lineItems).toEqual(removed.body.data.lineItems);
  });

  it("retains saved origins for an older client, while explicit manual reselection stays included", async () => {
    const { server } = app();
    const path = "/api/v1/leads/lead-recommended-legacy/estimate";
    const source = configuredLine();
    const target = configuredLine({ catalogueId: "line-b", mainLineId: "line-b",
      mainBasketId: "basket-b", subBasketId: "sub-b", revisionId: "revision-b",
      uomId: "uom-ea", quantity: 1, ratePaise: 2000,
      recommendationSourceMainLineIds: ["line-a"] });
    const selected = ["basket-a", "basket-b"];
    await configureFixturePrices([source, target]);
    const first = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([source, target], selected)).expect(200);
    const { recommendationSourceMainLineIds: _ignored, ...olderTarget } = target;
    const olderSave = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([{ ...source, included: false }, olderTarget],
        selected, first.body.data.version)).expect(200);
    expect(olderSave.body.data).toMatchObject({ subtotalPaise: 0, gstPaise: 0,
      lineItems: [{ included: false }, { included: false, recommendationSourceMainLineIds: [] }] });
    const manuallyReselected = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([{ ...source, included: false },
        { ...target, recommendationSourceMainLineIds: [] }],
      selected, olderSave.body.data.version)).expect(200);
    expect(manuallyReselected.body.data).toMatchObject({ subtotalPaise: 2000, gstPaise: 360,
      lineItems: [{ included: false }, { included: true, recommendationSourceMainLineIds: [] }] });
    const manualReload = await request(server).get(path).set(bearer("estimator")).expect(200);
    expect(manualReload.body.data.lineItems[1]).toMatchObject({ included: true,
      recommendationSourceMainLineIds: [] });
    await EstimateModel.collection.updateOne({ leadId: "lead-recommended-legacy" },
      { $set: { status: "client_approved" } });
    const locked = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([source, target], selected, manuallyReselected.body.data.version)).expect(409);
    expect(locked.body.error.code).toBe("ESTIMATE_LOCKED");
  });

  it("keeps manual historical and other-room selections when a source is removed", async () => {
    const { server } = app();
    const selected = ["basket-a", "basket-b"];
    const source = configuredLine();
    const manualTarget = configuredLine({ catalogueId: "line-b", mainLineId: "line-b",
      mainBasketId: "basket-b", subBasketId: "sub-b", revisionId: "revision-b",
      uomId: "uom-ea", quantity: 1, ratePaise: 2000 });
    const historicalPath = "/api/v1/leads/lead-manual-historical/estimate";
    await configureFixturePrices([source, manualTarget]);
    const historical = await request(server).put(historicalPath).set(bearer("estimator"))
      .send(estimateInput([source, manualTarget], selected)).expect(200);
    const historicalOnDisk = await EstimateModel.findOne({ leadId: "lead-manual-historical" }).lean();
    expect(historicalOnDisk?.lineItems[1]).not.toHaveProperty("recommendationSourceMainLineIds");
    const historicalResave = await request(server).put(historicalPath).set(bearer("estimator"))
      .send(estimateInput([{ ...source, included: false }, manualTarget],
        selected, historical.body.data.version)).expect(200);
    expect(historicalResave.body.data).toMatchObject({ subtotalPaise: 2000,
      lineItems: [{ included: false }, { included: true }] });
    expect(historicalResave.body.data.lineItems[1]).not.toHaveProperty("recommendationSourceMainLineIds");

    const path = "/api/v1/leads/lead-recommended-room/estimate";
    const rooms = [{ id: "room-one", label: "Living room" }, { id: "room-two", label: "Bedroom" }];
    const otherRoom = { ...manualTarget, roomId: "room-two", roomName: "Bedroom", modeTier: "premium", ratePaise: 3000 };
    const recommended = { ...manualTarget, recommendationSourceMainLineIds: ["line-a"] };
    await configureFixturePrices([otherRoom]);
    const first = await request(server).put(path).set(bearer("estimator"))
      .send({ ...estimateInput([source, recommended, otherRoom], selected), rooms }).expect(200);
    const removed = await request(server).put(path).set(bearer("estimator"))
      .send({ ...estimateInput([{ ...source, included: false }, recommended, otherRoom],
        selected, first.body.data.version), rooms }).expect(200);
    expect(removed.body.data).toMatchObject({ subtotalPaise: 3000, gstPaise: 540,
      lineItems: [
        { roomId: "room-one", included: false },
        { roomId: "room-one", included: false, recommendationSourceMainLineIds: [] },
        { roomId: "room-two", included: true, amountPaise: 3000 }
      ] });
    expect(removed.body.data.lineItems[2]).not.toHaveProperty("recommendationSourceMainLineIds");
  });

  it("rejects duplicate, self, unknown and cross-room recommendation source IDs", async () => {
    const { server } = app();
    const path = "/api/v1/leads/lead-invalid-recommendation-origin/estimate";
    const source = configuredLine();
    const target = configuredLine({ catalogueId: "line-b", mainLineId: "line-b",
      mainBasketId: "basket-b", subBasketId: "sub-b", revisionId: "revision-b",
      uomId: "uom-ea", quantity: 1, ratePaise: 2000 });
    const selected = ["basket-a", "basket-b"];
    await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([source, { ...target,
        recommendationSourceMainLineIds: ["line-a", "line-a"] }], selected)).expect(400);
    for (const [sourceId, errorCode] of [
      ["line-b", "ESTIMATE_RECOMMENDATION_SOURCE_INVALID"],
      ["line-missing", "ESTIMATE_RECOMMENDATION_SOURCE_INVALID"]
    ]) {
      const result = await request(server).put(path).set(bearer("estimator"))
        .send(estimateInput([source, { ...target,
          recommendationSourceMainLineIds: [sourceId] }], selected)).expect(400);
      expect(result.body.error.code).toBe(errorCode);
    }
    const crossRoom = await request(server).put(path).set(bearer("estimator"))
      .send({ ...estimateInput([
        { ...source, roomId: "room-two", roomName: "Bedroom" },
        { ...target, recommendationSourceMainLineIds: ["line-a"] }
      ], selected), rooms: [{ id: "room-one", label: "Living room" },
        { id: "room-two", label: "Bedroom" }] }).expect(400);
    expect(crossRoom.body.error.code).toBe("ESTIMATE_RECOMMENDATION_SOURCE_ROOM_INVALID");
    expect(await EstimateModel.countDocuments({ leadId: "lead-invalid-recommendation-origin" })).toBe(0);
  });

  it("accepts a configured temporary source and cascades its deselection", async () => {
    const { server } = app();
    const path = "/api/v1/leads/lead-temporary-recommendation-origin/estimate";
    const temporarySource = groupedTemporaryLine();
    const target = configuredLine({ catalogueId: "line-b", mainLineId: "line-b",
      mainBasketId: "basket-b", subBasketId: "sub-b", revisionId: "revision-b",
      uomId: "uom-ea", quantity: 1, ratePaise: 2000,
      recommendationSourceMainLineIds: ["line-temp"] });
    const selected = ["basket-a", "basket-b"];
    await configureFixturePrices([temporarySource, target]);
    const first = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([temporarySource, target], selected)).expect(200);
    expect(first.body.data).toMatchObject({ subtotalPaise: 4703,
      lineItems: [{ included: true, itemType: "temporary" },
        { included: true, recommendationSourceMainLineIds: ["line-temp"] }] });
    const reloaded = await request(server).get(path).set(bearer("estimator")).expect(200);
    expect(reloaded.body.data.lineItems[1].recommendationSourceMainLineIds).toEqual(["line-temp"]);
    const removed = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([{ ...temporarySource, included: false }, target],
        selected, first.body.data.version)).expect(200);
    expect(removed.body.data).toMatchObject({ subtotalPaise: 0, gstPaise: 0, totalPaise: 0,
      lineItems: [{ included: false },
        { included: false, amountPaise: 0, recommendationSourceMainLineIds: [] }] });
  });

  it("requires unique labelled rooms and matching room names for configured lines", async () => {
    const { server } = app();
    const path = "/api/v1/leads/lead-invalid-rooms/estimate";
    await request(server).put(path).set(bearer("estimator"))
      .send({ ...estimateInput([configuredLine()]), rooms: [{ id: "room-one", label: "Living room" }, { id: "room-one", label: "Other" }] }).expect(400);
    await request(server).put(path).set(bearer("estimator"))
      .send({ ...estimateInput([configuredLine()]), rooms: [{ id: "room-one", name: "Living room" }] }).expect(400);
    await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([configuredLine({ roomName: "Wrong room" })])).expect(400);
    expect(await EstimateModel.countDocuments({ leadId: "lead-invalid-rooms" })).toBe(0);
  });

  it("keys saved lines by room and Main Line through reordering and reconciles mixed paise totals", async () => {
    const { server } = app();
    const path = "/api/v1/leads/lead-mixed/estimate";
    const rooms = [{ id: "room-one", label: "Living room" }, { id: "room-two", label: "Bedroom" }];
    const firstLine = configuredLine({ roomId: "room-one", roomName: "Living room" });
    const secondLine = configuredLine({ roomId: "room-two", roomName: "Bedroom", quantity: 2, modeTier: "premium", ratePaise: 1000 });
    const [legacyLine] = await seedHistoricalDraft("lead-mixed", [{ catalogueId: "FC01", roomName: "Living room", specification: "Gypsum",
      unit: "sqft", rate: 95, quantity: 1.25, included: true }], { rooms });
    await configureFixturePrices([firstLine, secondLine]);
    const first = await request(server).put(path).set(bearer("estimator"))
      .send({ propertyType: "apartment", rooms, scopes: ["FC"], selectedMainBasketIds: ["basket-a"], expectedVersion: 1,
        lineItems: [firstLine, legacyLine, secondLine] }).expect(200);
    expect(first.body.data).toMatchObject({ subtotalPaise: 30149, gstPaise: 5427, totalPaise: 35600, roundOffPaise: 24 });
    const firstByRoom = new Map(first.body.data.lineItems.filter((line: { source: string }) =>
      line.source === "configuration").map((line: { roomId: string; id: string }) => [line.roomId, line.id]));
    const reordered = await request(server).put(path).set(bearer("estimator"))
      .send({ propertyType: "apartment", rooms, scopes: ["FC"], selectedMainBasketIds: ["basket-a"], expectedVersion: first.body.data.version,
        lineItems: [secondLine, firstLine, legacyLine] }).expect(200);
    const secondByRoom = new Map(reordered.body.data.lineItems.filter((line: { source: string }) =>
      line.source === "configuration").map((line: { roomId: string; id: string }) => [line.roomId, line.id]));
    expect(secondByRoom).toEqual(firstByRoom);
    expect(reordered.body.data).toMatchObject({ subtotalPaise: 30149, gstPaise: 5427, totalPaise: 35600, roundOffPaise: 24 });
  });

  it("keeps the legacy whole-rupee calculation and owner filter", async () => {
    const { server } = app();
    const [line] = await seedHistoricalDraft("lead-c", [{ catalogueId: "FC01", roomName: "Living room", specification: "Gypsum",
      unit: "sqft", rate: 95, quantity: 1.25, included: true }]);
    const saved = await request(server).put("/api/v1/leads/lead-c/estimate").set(bearer("estimator"))
      .send(estimateInput([line], [])).expect(200);
    expect(saved.body.data).toMatchObject({ subtotal: 119, gst: 21, total: 140,
      subtotalPaise: 11900, gstPaise: 2100, totalPaise: 14000,
      lineItems: [{ source: "legacy", amount: 119, amountPaise: 11900 }] });
    const other = await request(server).get("/api/v1/leads/lead-c/estimate")
      .set(bearer("otherEstimator")).expect(200);
    expect(other.body.data).toBeNull();
  });
});

describe("estimate Main Line customization metadata", { timeout: 30_000 }, () => {
  it.each(["sub_vendor", "pmc", "in_house"])("saves pending and approved Custom %s alongside unchanged Standard pricing modes", async mode => {
    const settings = (baseRatePaise: number) => ({ baseRatePaise, lowQuantityLimit: "0", impactBps: 0, minimumMarkupBps: 1000, startingMarkupBps: 2500 });
    await AiEstimatorKnowledgeSectionModel.collection.insertOne({ _id: "custom-roundtrip-pricing" as never, mainLineId: "line-a", revisionId: "revision-a",
      sectionKey: "advanced", applicability: "configured", payload: { subVendorMarginBps: 2500, pmcMarginBps: 1500,
        inHouseUsage: "estimator", inHousePresetComponentIds: ["component-electrical"],
        inHouseComponents: [{ id: "component-electrical", basketId: "basket-a", subBasketId: "sub-a", inclusions: [], exclusions: [], labor: settings(1001), material: settings(2002) }],
        modeCalculations: { sub_vendor: settings(600), pmc: settings(700), in_house: settings(3003) } } });
    const { server } = app();
    const leadId = `custom-roundtrip-${mode}`, path = `/api/v1/leads/${leadId}/estimate`;
    const modes = [mode, "sub_vendor", "pmc", "in_house"];
    const lines: Record<string, any>[] = [];
    for (const [index, pricingMode] of modes.entries()) {
      const line = configuredLine({ itemType: "main_line", classification: "special", customizationType: "standard", pricingMode,
        roomId: `room-${index}`, roomName: `Room ${index}`, quantity: 2,
        ratePaise: pricingMode === "sub_vendor" ? 800 : pricingMode === "pmc" ? 105 : null });
      if (pricingMode === "in_house") {
        const preview = (await request(server).post(`${path}/in-house-preview`).set(bearer("estimator"))
          .send(componentPreviewInput(line)).expect(200)).body.data.lines[0];
        lines.push({ ...line, pricingBasis: "in_house_components_v1", componentPricingFingerprint: preview.aggregatePricing.inputFingerprint });
      } else lines.push(line);
    }
    const command = (rows: unknown[], version?: number) => ({ ...estimateInput(rows, ["basket-a"], version),
      rooms: modes.map((_, index) => ({ id: `room-${index}`, label: `Room ${index}` })) });
    const save = async (rows: unknown[], version?: number) => {
      const result = await request(server).put(path).set(bearer("estimator")).send(command(rows, version));
      expect(result.status, JSON.stringify(result.body)).toBe(200); return result.body.data;
    };
    let saved = await save(lines);
    const ordinary = saved.lineItems.slice(1).map((line: any) => ({ id: line.id, ratePaise: line.ratePaise, amountPaise: line.amountPaise }));
    let rows = lines.map((line, index) => ({ ...line, id: saved.lineItems[index].id }));
    rows[0] = { ...rows[0], customizationType: "custom", ratePaise: null };
    saved = await save(rows, saved.version);
    expect(saved.lineItems[0]).toMatchObject({ customizationType: "custom", ratePaise: null, amountPaise: null });
    saved = await save(rows, saved.version);
    const costing = createEstimateCustomCostingService({ audit: createAuditService(createMongoRepository()) });
    let view = await costing.workspace(actors.estimator, saved.id);
    const invitation = await costing.createRequest(actors.estimator, saved.id, { designerId: actors.designer.id,
      expectedSourceRevision: view.sourceRevision, expectedAssignmentVersion: view.assignmentVersion, idempotencyKey: "request" });
    await costing.decideRequest(actors.designer, invitation.id, { expectedVersion: invitation.version, decision: "accept", idempotencyKey: "accept" });
    const itemCommand = (current: typeof view, key: string) => ({ expectedAssignmentVersion: current.assignmentVersion,
      expectedSourceFingerprint: current.lines[0]!.sourceFingerprint, expectedLineVersion: current.lines[0]!.version, idempotencyKey: key });
    view = await costing.workspace(actors.designer, saved.id);
    view = await costing.saveDraft(actors.designer, saved.id, rows[0]!.id, { ...itemCommand(view, "draft"), costs: mode === "in_house"
      ? { kind: "components", components: [{ componentId: "component-electrical", laborCostPaise: 2000, materialCostPaise: 4000 }] }
      : { kind: "unit", baseCostPaise: 2345 } });
    await costing.decideCost(actors.designer, saved.id, rows[0]!.id, { ...itemCommand(view, "approve"), decision: "approve" });
    saved = (await request(server).get(path).set(bearer("estimator")).expect(200)).body.data;
    const approved = saved.lineItems[0];
    rows[0] = { ...rows[0], rateSource: "designer_approved", ratePaise: approved.ratePaise, customCostApproval: approved.customCostApproval };
    saved = await save(rows, saved.version);
    expect(saved.lineItems[0]).toMatchObject({ customCostApproval: approved.customCostApproval, rateSource: "designer_approved", amountPaise: approved.amountPaise });
    expect(saved.lineItems.slice(1).map((line: any) => ({ id: line.id, ratePaise: line.ratePaise, amountPaise: line.amountPaise }))).toEqual(ordinary);
    rows[0] = { ...rows[0], customizationType: "standard" };
    saved = await save(rows, saved.version);
    expect(saved.lineItems[0]).toMatchObject({ customizationType: "standard", rateSource: "configuration", amountPaise: ordinary.find((_, index) => modes[index + 1] === mode)!.amountPaise });
    expect(saved.lineItems[0].customCostApproval).toBeUndefined();
    const bad = rows.map((line, index) => index === 1 ? { ...line, ratePaise: 1 } : line);
    const rejected = await request(server).put(path).set(bearer("estimator")).send(command(bad, saved.version)).expect(400);
    expect(rejected.body.error.code).toBe("ESTIMATE_PRICE_READ_ONLY");
  });

  it("requires costing for Custom occurrences, restores Standard rates and preserves omitted choices", async () => {
    const { server } = app();
    const path = "/api/v1/leads/customization-rooms/estimate";
    const rooms = [
      { id: "room-one", label: "Living room" }, { id: "room-two", label: "Bedroom" }, { id: "room-three", label: "Study" }
    ];
    const lines = [configuredLine({ quantity: 1.25 }),
      configuredLine({ roomId: "room-two", roomName: "Bedroom", classification: "special", pricingMode: "pmc", quantity: 2, ratePaise: 5003, customizationType: "custom" }),
      configuredLine({ roomId: "room-three", roomName: "Study", quantity: 3, customizationType: "standard" })];
    await configureFixturePrices(lines);
    const command = (lineItems: unknown[], expectedVersion?: number) => ({ ...estimateInput(lineItems, ["basket-a"], expectedVersion), rooms });
    const firstResponse = await request(server).put(path).set(bearer("estimator")).send(command(lines));
    expect(firstResponse.status, JSON.stringify(firstResponse.body)).toBe(200);
    const first = firstResponse.body.data;
    expect(first.lineItems.map((line: any) => line.customizationType)).toEqual(["standard", "custom", "standard"]);
    const persisted = (await EstimateModel.findById(first.id).select("+lineItems.pmcMarginSnapshot").lean())!;
    const snapshot = toEstimateSnapshot(persisted as never, { clientName: "Fixture client", projectName: "Fixture project", location: "Fixture city" } as never);
    expect(snapshot.lineItems.map(line => line.customizationType)).toEqual(["standard", "custom", "standard"]);
    const savedCommands = lines.map((line, index) => ({ ...line, id: first.lineItems[index].id }));
    const changed = (await request(server).put(path).set(bearer("estimator")).send(command(savedCommands.map((line, index) => ({ ...line, customizationType: index === 1 ? "standard" : "custom" })), first.version)).expect(200)).body.data;
    expect(first.lineItems[1]).toMatchObject({ customizationType: "custom", ratePaise: null, amountPaise: null });
    expect(changed.lineItems[0]).toMatchObject({ customizationType: "custom", ratePaise: null, amountPaise: null });
    expect(changed.lineItems[1]).toMatchObject({ customizationType: "standard", rateSource: "configuration", ratePaise: 750 });
    expect(changed.lineItems[2]).toMatchObject({ customizationType: "custom", ratePaise: null, amountPaise: null });
    expect(changed.isIncomplete).toBe(true);
    expect(changed.lineItems.map((line: any) => line.designRules)).toEqual(first.lineItems.map((line: any) => line.designRules));
    const older = (await request(server).put(path).set(bearer("estimator")).send(command([...savedCommands].reverse().map(({ customizationType: _label, ...line }) => ({ ...line, ratePaise: changed.lineItems.find((row: any) => row.id === line.id).ratePaise })), changed.version)).expect(200)).body.data;
    expect(older.lineItems.map((line: any) => [line.roomId, line.customizationType])).toEqual([
      ["room-three", "custom"], ["room-two", "standard"], ["room-one", "custom"]
    ]);
    expect((await request(server).get(path).set(bearer("estimator")).expect(200)).body.data.lineItems).toEqual(older.lineItems);
    expect(snapshot.lineItems.map(line => line.customizationType)).toEqual(["standard", "custom", "standard"]);
  });

  it("retains saved choices through deselection and rejects invalid labels, stale saves and unauthorized actors", async () => {
    await configureFixturePrices();
    const { server } = app();
    const path = "/api/v1/leads/customization-guards/estimate";
    const line = configuredLine({ customizationType: "custom" });
    const first = (await request(server).put(path).set(bearer("estimator")).send(estimateInput([line])).expect(200)).body.data;
    const command = { ...line, id: first.lineItems[0].id };
    const stored = await EstimateModel.findById(first.id).lean();
    for (const customizationType of ["special", "", null, true]) {
      await request(server).put(path).set(bearer("estimator")).send(estimateInput([{ ...command, customizationType }], ["basket-a"], first.version)).expect(400);
    }
    await request(server).put(path).set(bearer("estimator")).send(estimateInput([directTemporaryLine({ customizationType: "custom" })], ["basket-a"], first.version)).expect(400);
    await request(server).put(path).set(bearer("designer")).send(estimateInput([{ ...command, customizationType: "standard" }], ["basket-a"], first.version)).expect(404);
    await request(server).put(path).set(bearer("estimator")).send(estimateInput([{ ...command, customizationType: "standard" }], ["basket-a"], first.version + 1)).expect(409);
    expect(await EstimateModel.findById(first.id).lean()).toEqual(stored);
    const { customizationType: _label, ...older } = command;
    const excluded = (await request(server).put(path).set(bearer("estimator")).send(estimateInput([{ ...older, included: false }], ["basket-a"], first.version)).expect(200)).body.data;
    expect(excluded.lineItems[0]).toMatchObject({ customizationType: "custom", included: false, amountPaise: 0 });
    const restored = (await request(server).put(path).set(bearer("estimator")).send(estimateInput([older], ["basket-a"], excluded.version)).expect(200)).body.data;
    expect(restored.lineItems[0]).toMatchObject({ customizationType: "custom", included: true, amountPaise: first.lineItems[0].amountPaise });
  });
});

describe("estimate bedroom-count metadata", { timeout: 30_000 }, () => {
  it("round-trips independent counts without requiring selected bedrooms or changing saved rooms and prices", async () => {
    await configureFixturePrices();
    const { server } = app();
    const path = "/api/v1/leads/lead-room-count/estimate";
    const rooms = [
      { id: "room-one", typeId: "living", label: "Living room", length: 12, width: 10, sqft: 120 },
      { id: "saved-balcony", typeId: "balcony_bedroom5", label: "Bedroom 5 Balcony", length: 8, width: 4, sqft: 32 }
    ];
    const [legacyLine] = await seedHistoricalDraft("lead-room-count", [{
      catalogueId: "FC01", roomName: "Bedroom 5 Balcony", specification: "Gypsum",
      unit: "sqft", rate: 95, quantity: 2, included: true
    }], { rooms, propertyType: "Villa", bedroomCount: 5 });
    const lines = [configuredLine(), legacyLine];
    const input = { ...estimateInput(lines, ["basket-a"], 1), propertyType: "Villa", bedroomCount: 5, rooms };
    const first = await request(server).put(path).set(bearer("estimator")).send(input).expect(200);
    expect(first.body.data).toMatchObject({ propertyType: "Villa", bedroomCount: 5, rooms });
    const original = await EstimateModel.findOne({ leadId: "lead-room-count" }).lean();
    const otherPath = "/api/v1/leads/lead-other-room-count/estimate";
    await request(server).put(otherPath).set(bearer("estimator"))
      .send({ ...estimateInput([], []), propertyType: "Penthouse", bedroomCount: 9 }).expect(200);

    const reduced = await request(server).put(path).set(bearer("estimator"))
      .send({ ...input, bedroomCount: 2, expectedVersion: first.body.data.version }).expect(200);
    expect(reduced.body.data).toMatchObject({ bedroomCount: 2, rooms,
      subtotalPaise: first.body.data.subtotalPaise, gstPaise: first.body.data.gstPaise,
      totalPaise: first.body.data.totalPaise, lineItems: first.body.data.lineItems });
    const persisted = await EstimateModel.findOne({ leadId: "lead-room-count" }).lean();
    expect(persisted).toMatchObject({ bedroomCount: 2, rooms, lineItems: original!.lineItems,
      totalPaise: first.body.data.totalPaise });
    const resumed = await request(server).get(path).set(bearer("estimator")).expect(200);
    expect(resumed.body.data).toMatchObject({ bedroomCount: 2, rooms });
    const other = await request(server).get(otherPath).set(bearer("estimator")).expect(200);
    expect(other.body.data).toMatchObject({ propertyType: "Penthouse", bedroomCount: 9 });
    const unauthorized = await request(server).get(path).set(bearer("otherEstimator")).expect(200);
    expect(unauthorized.body.data).toBeNull();
  });

  it("accepts both count boundaries for every variable type", async () => {
    const { server } = app();
    for (const propertyType of ["Villa", "Duplex", "Penthouse"]) {
      for (const bedroomCount of [1, 50]) {
        const path = `/api/v1/leads/lead-${propertyType}-${bedroomCount}/estimate`;
        await request(server).put(path).set(bearer("estimator"))
          .send({ ...estimateInput([], []), propertyType, bedroomCount }).expect(200);
        const read = await request(server).get(path).set(bearer("estimator")).expect(200);
        expect(read.body.data).toMatchObject({ propertyType, bedroomCount });
        expect(await EstimateModel.findOne({ leadId: `lead-${propertyType}-${bedroomCount}` }).lean())
          .toMatchObject({ propertyType, bedroomCount });
      }
    }
  });

  it("rejects non-number, fractional and out-of-range counts without changing the saved draft", async () => {
    const { server } = app();
    const path = "/api/v1/leads/lead-invalid-room-count/estimate";
    const input = { ...estimateInput([], []), propertyType: "Duplex", bedroomCount: 3 };
    await request(server).put(path).set(bearer("estimator")).send(input).expect(200);
    const before = await EstimateModel.findOne({ leadId: "lead-invalid-room-count" }).lean();
    for (const bedroomCount of ["3", true, {}, [], 0, -1, 1.5, 51]) {
      await request(server).put(path).set(bearer("estimator"))
        .send({ ...input, bedroomCount }).expect(400);
      expect(await EstimateModel.findOne({ leadId: "lead-invalid-room-count" }).lean()).toEqual(before);
    }
  });

  it("validates the optional model field without coercing strings or requiring it on legacy documents", async () => {
    const base = { _id: "estimate-model-room-count", leadId: "lead-model-room-count",
      ownerId: "estimator", propertyType: "Villa" };
    for (const bedroomCount of ["3", true, 0, -1, 1.5, 51]) {
      const estimate = new EstimateModel({ ...base, bedroomCount });
      await expect(estimate.validate()).rejects.toThrow(/bedroomCount/u);
    }
    for (const bedroomCount of [undefined, null, 1, 50]) {
      await expect(new EstimateModel({ ...base, bedroomCount }).validate()).resolves.toBeUndefined();
    }
  });

  it("preserves same-type omitted counts and clears explicit null or omitted type changes", async () => {
    const { server } = app();
    const path = "/api/v1/leads/lead-compatible-room-count/estimate";
    const input = { ...estimateInput([], []), propertyType: "Villa" };
    await request(server).put(path).set(bearer("estimator"))
      .send({ ...input, bedroomCount: 5 }).expect(200);
    const preserved = await request(server).put(path).set(bearer("estimator"))
      .send({ ...input, propertyType: "  vILLA  " }).expect(200);
    expect(preserved.body.data).toMatchObject({ propertyType: "vILLA", bedroomCount: 5 });
    const changed = await request(server).put(path).set(bearer("estimator"))
      .send({ ...input, propertyType: "Duplex" }).expect(200);
    expect(changed.body.data).toMatchObject({ propertyType: "Duplex", bedroomCount: null });
    await request(server).put(path).set(bearer("estimator"))
      .send({ ...input, propertyType: "Penthouse", bedroomCount: 7 }).expect(200);
    const cleared = await request(server).put(path).set(bearer("estimator"))
      .send({ ...input, propertyType: "Penthouse", bedroomCount: null }).expect(200);
    expect(cleared.body.data).toMatchObject({ propertyType: "Penthouse", bedroomCount: null });
    expect(await EstimateModel.findOne({ leadId: "lead-compatible-room-count" }).lean())
      .toMatchObject({ bedroomCount: null });
  });

  it("keeps old requests and historical property strings readable without inferring or writing a count on read", async () => {
    const { server } = app();
    for (const propertyType of ["Villa", "Historic courtyard"]) {
      const leadId = propertyType === "Villa" ? "lead-old-villa" : "lead-historical-type";
      const path = `/api/v1/leads/${leadId}/estimate`;
      const rooms = [{ id: "saved-master", typeId: "master", label: "Master Bedroom", sqft: 200 }];
      const saved = await request(server).put(path).set(bearer("estimator"))
        .send({ ...estimateInput([], []), propertyType, rooms }).expect(200);
      expect(saved.body.data).toMatchObject({ propertyType, bedroomCount: null, rooms });
      // Reproduce a document saved before this optional field existed.
      await EstimateModel.collection.updateOne({ leadId }, { $unset: { bedroomCount: "" } });
      const before = await EstimateModel.collection.findOne({ leadId });
      const read = await request(server).get(path).set(bearer("estimator")).expect(200);
      expect(read.body.data).toMatchObject({ propertyType, rooms });
      expect(read.body.data).not.toHaveProperty("bedroomCount");
      expect(await EstimateModel.collection.findOne({ leadId })).toEqual(before);
    }
  });

  it("stores null for every supported fixed type even when callers supply a count", async () => {
    const { server } = app();
    for (const propertyType of ["1BHK", "2BHK", "2.5BHK", "3BHK", "3.5BHK", "4BHK", "Studio", "2 BHK"]) {
      const leadId = `lead-fixed-${propertyType.replace(/\s+/gu, "-")}`;
      const path = `/api/v1/leads/${leadId}/estimate`;
      const saved = await request(server).put(path).set(bearer("estimator"))
        .send({ ...estimateInput([], []), propertyType, bedroomCount: 7 }).expect(200);
      expect(saved.body.data).toMatchObject({ propertyType, bedroomCount: null });
      expect(await EstimateModel.findOne({ leadId }).lean()).toMatchObject({ bedroomCount: null });
    }
    const path = "/api/v1/leads/lead-fixed-transition/estimate";
    await request(server).put(path).set(bearer("estimator"))
      .send({ ...estimateInput([], []), propertyType: "Villa", bedroomCount: 6 }).expect(200);
    const changed = await request(server).put(path).set(bearer("estimator"))
      .send({ ...estimateInput([], []), propertyType: "Studio" }).expect(200);
    expect(changed.body.data).toMatchObject({ propertyType: "Studio", bedroomCount: null });
  });

  it("does not write count changes through configured version conflicts or locked saves", async () => {
    await configureFixturePrices();
    const { server } = app();
    const leadId = "lead-protected-room-count";
    const path = `/api/v1/leads/${leadId}/estimate`;
    const input = { ...estimateInput([configuredLine()]), propertyType: "Villa", bedroomCount: 5 };
    const first = await request(server).put(path).set(bearer("estimator")).send(input).expect(200);
    const second = await request(server).put(path).set(bearer("estimator"))
      .send({ ...input, bedroomCount: 4, expectedVersion: first.body.data.version }).expect(200);
    const saved = await EstimateModel.findOne({ leadId }).lean();
    for (const expectedVersion of [undefined, first.body.data.version]) {
      const rejected = await request(server).put(path).set(bearer("estimator"))
        .send({ ...input, propertyType: "Penthouse", bedroomCount: 50, expectedVersion }).expect(409);
      expect(rejected.body.error.code).toBe("ESTIMATE_VERSION_CONFLICT");
      expect(await EstimateModel.findOne({ leadId }).lean()).toEqual(saved);
    }
    for (const status of ["pending_designer_approval", "client_approved"]) {
      await EstimateModel.collection.updateOne({ leadId }, { $set: { status } });
      const locked = await EstimateModel.findOne({ leadId }).lean();
      const rejected = await request(server).put(path).set(bearer("estimator"))
        .send({ ...input, bedroomCount: 12, expectedVersion: second.body.data.version }).expect(409);
      expect(rejected.body.error.code).toBe("ESTIMATE_LOCKED");
      expect(await EstimateModel.findOne({ leadId }).lean()).toEqual(locked);
    }
  });
});

async function seedConfiguration() {
  await AiEstimatorKnowledgeBasketModel.collection.insertMany([
    { _id: "basket-a", name: "Electrical", displayOrder: 1, status: "active" },
    { _id: "basket-b", name: "Joinery", displayOrder: 2, status: "active" },
    { _id: "basket-c", name: "Empty", displayOrder: 3, status: "active" },
    { _id: "basket-hidden", name: "Hidden", displayOrder: 0, status: "inactive" }
  ] as never[]);
  await AiEstimatorKnowledgeSubBasketModel.collection.insertMany([
    { _id: "sub-a", basketId: "basket-a", name: "Shared", displayOrder: 1 },
    { _id: "sub-b", basketId: "basket-b", name: "Shared", displayOrder: 1 },
    { _id: "sub-c", basketId: "basket-c", name: "Unused", displayOrder: 1 }
  ] as never[]);
  await AiEstimatorKnowledgeUomModel.collection.insertMany([
    { _id: "uom-sq", code: "SQM", name: "Square metre", decimalScale: 2, status: "inactive" },
    { _id: "uom-ea", code: "EA", name: "Each", decimalScale: 0, status: "active" },
    { _id: "uom-archived", code: "OLD", name: "Old", decimalScale: 0, status: "archived" }
  ] as never[]);
  await AiEstimatorKnowledgeMainLineModel.collection.insertMany([
    { _id: "line-a", basketId: "basket-a", subBasketId: "sub-a", name: "Wiring", displayOrder: 2, itemType: "main_line", status: "active", activeRevisionId: "revision-a" },
    { _id: "line-b", basketId: "basket-b", subBasketId: "sub-b", name: "Cabinet", displayOrder: 1, itemType: "main_line", status: "active", activeRevisionId: "revision-b" },
    { _id: "line-bad", basketId: "basket-a", subBasketId: "sub-a", name: "Bad UOM", displayOrder: 3, itemType: "main_line", status: "active", activeRevisionId: "revision-bad" },
    { _id: "line-direct", basketId: "basket-a", subBasketId: null, name: "Direct", displayOrder: 4, itemType: "main_line", status: "active", activeRevisionId: "revision-direct" },
    { _id: "line-temp", basketId: "basket-a", subBasketId: "sub-a", name: "Temporary", displayOrder: 5, itemType: "temporary", status: "active", activeRevisionId: "revision-temp" },
    { _id: "line-temp-direct", basketId: "basket-a", subBasketId: null, name: "Direct temporary", displayOrder: 6, itemType: "temporary", status: "active", activeRevisionId: "revision-temp-direct" },
    { _id: "line-draft", basketId: "basket-a", subBasketId: "sub-a", name: "Draft", displayOrder: 6, itemType: "main_line", status: "draft", activeRevisionId: "revision-draft" }
  ].map((line) => ({ ...line, version: 1 })) as never[]);
  await AiEstimatorKnowledgeRevisionModel.collection.insertMany([
    "a", "b", "bad", "direct", "temp", "temp-direct", "draft"
  ].map((suffix) => ({ _id: `revision-${suffix}`, mainLineId: `line-${suffix}`, status: "active",
    version: 1, completeness: { percentage: 25, sections: [{ sectionKey: "overview", state: "complete" }] }
  })) as never[]);
  await AiEstimatorKnowledgeSectionModel.collection.insertMany([
    { _id: "overview-a", mainLineId: "line-a", revisionId: "revision-a", sectionKey: "overview", applicability: "not_configured", payload: { uomId: "uom-sq" } },
    { _id: "overview-b", mainLineId: "line-b", revisionId: "revision-b", sectionKey: "overview", applicability: "applicable", payload: { uomId: "uom-ea" } },
    { _id: "overview-bad", mainLineId: "line-bad", revisionId: "revision-bad", sectionKey: "overview", applicability: "applicable", payload: { uomId: "uom-archived" } },
    { _id: "overview-direct", mainLineId: "line-direct", revisionId: "revision-direct", sectionKey: "overview", applicability: "applicable", payload: { uomId: "uom-ea" } },
    { _id: "overview-temp", mainLineId: "line-temp", revisionId: "revision-temp", sectionKey: "overview", applicability: "applicable", payload: { uomId: "uom-ea" } },
    { _id: "overview-temp-direct", mainLineId: "line-temp-direct", revisionId: "revision-temp-direct", sectionKey: "overview", applicability: "applicable", payload: { uomId: "uom-ea" } }
  ] as never[]);
}

describe("estimate In-house component selections", { timeout: 30_000 }, () => {
  const settings = (baseRatePaise: number) => ({ baseRatePaise, lowQuantityLimit: "10", impactBps: 1000, minimumMarkupBps: 1000, startingMarkupBps: 2500 });
  const components = () => [{ id: "component-electrical", basketId: "basket-a", subBasketId: "sub-a", inclusions: [], exclusions: [], labor: settings(1001), material: settings(2002) },
    { id: "component-joinery", basketId: "basket-b", subBasketId: "sub-b", inclusions: [], exclusions: [], labor: settings(3003), material: settings(4004) }];
  async function configure(inHouseComponents: unknown = components()) {
    await AiEstimatorKnowledgeSectionModel.collection.insertOne({ _id: "component-mode", mainLineId: "line-a", revisionId: "revision-a", sectionKey: "advanced", applicability: "configured",
      payload: { pmcMarginBps: 1500, subVendorMarginBps: 0, inHouseComponents, modeCalculations: { pmc: settings(700), sub_vendor: settings(800), in_house: settings(99999) } } } as never);
  }
  const line = (overrides: Record<string, unknown> = {}) => configuredLine({ classification: "special", pricingMode: "in_house", rateSource: "configuration", ratePaise: 3003,
    selectedInHouseComponentIds: ["component-electrical"], itemVersion: 1, revisionVersion: 1, ...overrides });

  it("requires Designer costing when an In-house line becomes Custom and preserves its selected components", async () => {
    await configure();
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "component-mode" }, { $set: { "payload.inHouseUsage": "estimator", "payload.inHousePresetComponentIds": ["component-electrical"] } });
    const { server } = app();
    const path = "/api/v1/leads/customization-components/estimate";
    const input = line({ selectedInHouseComponentIds: undefined, ratePaise: null, quantity: 2 });
    const preview = (await request(server).post(`${path}/in-house-preview`).set(bearer("estimator")).send(componentPreviewInput(input)).expect(200)).body.data.lines[0];
    const priced = { ...input, pricingBasis: "in_house_components_v1", componentPricingFingerprint: preview.aggregatePricing.inputFingerprint };
    const first = (await request(server).put(path).set(bearer("estimator")).send(estimateInput([priced])).expect(200)).body.data;
    const stored = (await EstimateModel.findById(first.id).lean())!;
    const changed = (await request(server).put(path).set(bearer("estimator")).send(estimateInput([{ ...priced, id: first.lineItems[0].id, customizationType: "custom" }], ["basket-a"], first.version)).expect(200)).body.data;
    const after = (await EstimateModel.findById(first.id).lean())!;
    expect(changed.lineItems[0]).toMatchObject({ customizationType: "custom", ratePaise: null, amountPaise: null });
    expect(after.lineItems[0].componentPricing).toBeUndefined();
    expect(after.lineItems[0].selectedInHouseComponentIds).toEqual(stored.lineItems[0].selectedInHouseComponentIds);
    expect(after.totalPaise).toBe(0);
    expect(after.isIncomplete).toBe(true);
  });

  it("uses the saved subset for two unequal projects and returns only combined prices across preview, save, read and catalogue", async () => {
    const cost = (baseRatePaise: number, startingMarkupBps: number) => ({ ...settings(baseRatePaise), lowQuantityLimit: "0", impactBps: 0, startingMarkupBps });
    await configure([
      { ...components()[0], labor: cost(10000, 2000), material: cost(20000, 2500) },
      components()[1],
      { ...components()[0], id: "component-third", basketId: "basket-c", subBasketId: "sub-c", labor: cost(7000, 2000), material: cost(3000, 2500) }
    ]);
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "component-mode" }, { $set: {
      "payload.inHouseUsage": "estimator", "payload.inHousePresetComponentIds": ["component-electrical", "component-third"]
    } });
    const { server } = app({ "govern-one": "project-one", "govern-two": "project-two" });
    for (const [leadId, quantity, expected] of [["govern-one", 2, 103833], ["govern-two", 3, 155750]] as const) {
      const input = line({ selectedInHouseComponentIds: undefined, ratePaise: null, quantity });
      const preview = await request(server).post(`/api/v1/leads/${leadId}/estimate/in-house-preview`).set(bearer("estimator")).send(componentPreviewInput(input)).expect(200);
      expect(preview.body.data.lines[0]).toMatchObject({ state: "ready", componentPricing: null, aggregatePricing: { visibility: "aggregate", totalPaise: expected } });
      const priced = { ...input, pricingBasis: "in_house_components_v1", componentPricingFingerprint: preview.body.data.lines[0].aggregatePricing.inputFingerprint };
      const saved = await request(server).put(`/api/v1/leads/${leadId}/estimate`).set(bearer("estimator")).send(estimateInput([priced])).expect(200);
      expect(saved.body.data.lineItems[0]).toMatchObject({ amountPaise: expected, aggregatePricing: { totalPaise: expected }, inHouseUsage: "estimator" });
      expect(JSON.stringify(saved.body.data)).not.toMatch(/component-electrical|component-third|selectedInHouseComponentIds|laborSellingPaise|materialSellingPaise/);
      const persisted = await EstimateModel.findById(saved.body.data.id).lean();
      expect(persisted!.lineItems[0]).toMatchObject({ selectedInHouseComponentIds: ["component-electrical", "component-third"], componentPricing: { totalPaise: expected } });
      const read = await request(server).get(`/api/v1/leads/${leadId}/estimate`).set(bearer("estimator")).expect(200);
      expect(read.body.data.lineItems[0].aggregatePricing.totalPaise).toBe(expected);
      expect(JSON.stringify(read.body.data)).not.toMatch(/component-electrical|component-third|selectedInHouseComponentIds|laborSellingPaise/);
      const rejected = await request(server).put(`/api/v1/leads/${leadId}/estimate`).set(bearer("estimator")).send(estimateInput([{ ...priced, selectedInHouseComponentIds: ["component-joinery"] }], ["basket-a"], saved.body.data.version)).expect(409);
      expect(rejected.body.error.code).toBe("ESTIMATE_IN_HOUSE_PRESET_READ_ONLY");
      expect(await EstimateModel.findById(saved.body.data.id).lean()).toEqual(persisted);
    }
    const catalogue = await request(server).get("/api/v1/estimation/catalogue?limit=100").set(bearer("estimator")).expect(200);
    expect(JSON.stringify(catalogue.body.data)).not.toMatch(/component-electrical|component-third|component-joinery|inHousePolicy|inHousePresetComponentIds/);
    const row = catalogue.body.data.items.flatMap((basket: any) => basket.subBaskets.flatMap((sub: any) => sub.mainLines)).find((row: any) => row.id === "line-a");
    expect(row).toMatchObject({ inHouseUsage: "estimator", inHousePricingState: "ready" });
    expect(row).not.toHaveProperty("inHouseComponents");
    expect(row.tierPricing.signature).not.toHaveProperty("inHouseComponents");
  });

  it("keeps radio arithmetic unchanged, flags changed presets, and requires fresh pricing before saving", async () => {
    await configure();
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "component-mode" }, { $set: { "payload.inHouseUsage": "estimator", "payload.inHousePresetComponentIds": ["component-electrical"] } });
    const { server } = app();
    const path = "/api/v1/leads/govern-refresh/estimate";
    const input = line({ selectedInHouseComponentIds: undefined, ratePaise: null });
    const preview = () => request(server).post(`${path}/in-house-preview`).set(bearer("estimator")).send(componentPreviewInput(input)).expect(200);
    const before = (await preview()).body.data.lines[0].aggregatePricing;
    const priced = { ...input, pricingBasis: "in_house_components_v1", componentPricingFingerprint: before.inputFingerprint };
    const saved = await request(server).put(path).set(bearer("estimator")).send(estimateInput([priced])).expect(200);
    const original = await EstimateModel.findById(saved.body.data.id).lean();
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "component-mode" }, { $set: { "payload.inHouseUsage": "execution" } });
    const switched = (await preview()).body.data.lines[0].aggregatePricing;
    expect(switched.totalPaise).toBe(before.totalPaise);
    expect(switched.inputFingerprint).not.toBe(before.inputFingerprint);
    await request(server).put(path).set(bearer("estimator")).send(estimateInput([priced], ["basket-a"], saved.body.data.version)).expect(409);
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "component-mode" }, { $set: { "payload.inHousePresetComponentIds": ["component-joinery"] } });
    const read = await request(server).get(path).set(bearer("estimator")).expect(200);
    expect(read.body.data.lineItems[0]).toMatchObject({ configurationPricingChanged: true, configurationPricingIssue: "Configuration changed. Refresh price.", aggregatePricing: { totalPaise: before.totalPaise } });
    expect(await EstimateModel.findById(saved.body.data.id).lean()).toEqual(original);
    const refreshed = (await preview()).body.data.lines[0].aggregatePricing;
    expect(refreshed.totalPaise).not.toBe(before.totalPaise);
    const updated = await request(server).put(path).set(bearer("estimator")).send(estimateInput([{ ...priced, componentPricingFingerprint: refreshed.inputFingerprint }], ["basket-a"], saved.body.data.version)).expect(200);
    expect(updated.body.data.lineItems[0].aggregatePricing.totalPaise).toBe(refreshed.totalPaise);
    expect((await EstimateModel.findById(saved.body.data.id).lean())!.lineItems[0].selectedInHouseComponentIds).toEqual(["component-joinery"]);
  });

  it.each(["estimator", "execution"])("keeps current and approved %s component evidence private after its Premium tier is removed", async usage => {
    await configure();
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "overview-a" }, { $set: { "payload.applicableTiers": ["signature", "premium"] } });
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "component-mode" }, { $set: {
      "payload.tierConfigurations.premium": { applicability: "configured", payload: {
        inHouseUsage: usage, inHousePresetComponentIds: ["component-joinery"], inHouseComponents: components()
      } }
    } });
    const { server } = app();
    const path = `/api/v1/leads/govern-tier-removed-${usage}/estimate`;
    const input = line({ modeTier: "premium", quantity: 2, selectedInHouseComponentIds: undefined, ratePaise: null });
    const preview = await request(server).post(`${path}/in-house-preview`).set(bearer("estimator")).send(componentPreviewInput(input)).expect(200);
    const aggregate = preview.body.data.lines[0].aggregatePricing;
    const saved = await request(server).put(path).set(bearer("estimator")).send(estimateInput([
      { ...input, pricingBasis: "in_house_components_v1", componentPricingFingerprint: aggregate.inputFingerprint }
    ])).expect(200);
    const persisted = (await EstimateModel.findById(saved.body.data.id).lean())!;
    const frozen = toEstimateSnapshot(persisted as never, { clientName: "Fixture client", projectName: "Fixture project", location: "Fixture city" } as never);
    const reviewId = `govern-tier-removed-round-${usage}`;
    // A frozen approved fixture isolates recipient projection from the approval workflow.
    await EstimateClientReviewRoundModel.collection.insertOne({ _id: reviewId, estimateId: persisted._id,
      projectId: persisted.projectId ?? null, estimateVersion: persisted.version, status: "approved", decision: "approve",
      estimateSnapshot: frozen } as never);
    await EstimateModel.collection.updateOne({ _id: persisted._id }, { $set: { estimation: { workflowVersion: 2,
      phase: "post", status: "draft", preApproval: { reviewRoundId: reviewId, estimateVersion: persisted.version } } } });
    const before = await EstimateModel.findById(persisted._id).lean();
    const reviewBefore = await EstimateClientReviewRoundModel.findById(reviewId).lean();
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "overview-a" }, { $set: { "payload.applicableTiers": ["signature"] } });
    const current = (await resolveEstimatorCatalogueLines(["line-a"])).get("line-a")!.line;
    expect(current.tierPricing.signature?.inHousePolicy).toBeUndefined();
    expect(current.tierPricing.premium).toBeUndefined();
    const read = await request(server).get(path).set(bearer("estimator")).expect(200);
    for (const projected of [read.body.data.lineItems[0], read.body.data.preApprovedReview.snapshot.lineItems[0]]) {
      expect(projected).toMatchObject({ modeTier: "premium", amountPaise: aggregate.totalPaise,
        aggregatePricing: { modeTier: "premium", totalPaise: aggregate.totalPaise }, inHousePricingState: "invalid",
        configurationPricingChanged: true, configurationPricingIssue: "Configuration changed. Refresh price." });
      expect(projected).not.toHaveProperty("componentPricing");
      expect(projected).not.toHaveProperty("selectedInHouseComponentIds");
    }
    expect(read.body.data.lineItems[0].configurationTierUnavailable).toBe(true);
    expect(read.body.data.totalPaise).toBe(persisted.totalPaise);
    expect(read.body.data.preApprovedReview.snapshot.totalPaise).toBe(frozen.totalPaise);
    expect(JSON.stringify(read.body.data)).not.toMatch(/component-electrical|component-joinery|selectedComponentIds|selectedInHouseComponentIds|laborSellingPaise|materialSellingPaise/);
    expect(await EstimateModel.findById(persisted._id).lean()).toEqual(before);
    expect(await EstimateClientReviewRoundModel.findById(reviewId).lean()).toEqual(reviewBefore);
  });

  it("preserves exact excluded governed evidence after its preset becomes incomplete and rejects manual downgrade", async () => {
    await configure();
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "component-mode" }, { $set: { "payload.inHouseUsage": "estimator", "payload.inHousePresetComponentIds": ["component-electrical"] } });
    const { server } = app();
    const path = "/api/v1/leads/govern-exclusion/estimate";
    const input = line({ selectedInHouseComponentIds: undefined, ratePaise: null });
    const preview = await request(server).post(`${path}/in-house-preview`).set(bearer("estimator")).send(componentPreviewInput(input)).expect(200);
    const priced = { ...input, pricingBasis: "in_house_components_v1", componentPricingFingerprint: preview.body.data.lines[0].aggregatePricing.inputFingerprint };
    const saved = await request(server).put(path).set(bearer("estimator")).send(estimateInput([priced])).expect(200);
    const persisted = (await EstimateModel.findById(saved.body.data.id).lean())!;
    await request(server).put(path).set(bearer("estimator")).send(estimateInput([{ ...priced, id: saved.body.data.lineItems[0].id, rateSource: "manual", pricingBasis: undefined, ratePaise: 1 }], ["basket-a"], saved.body.data.version)).expect(400);
    expect(await EstimateModel.findById(saved.body.data.id).lean()).toEqual(persisted);
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "component-mode" }, { $set: { "payload.inHousePresetComponentIds": [] } });
    await request(server).put(path).set(bearer("estimator")).send(estimateInput([{ ...priced, id: saved.body.data.lineItems[0].id, included: false }], ["basket-a"], saved.body.data.version)).expect(200);
    const excluded = (await EstimateModel.findById(saved.body.data.id).lean())!;
    expect(excluded.lineItems[0]).toMatchObject({ included: false, amountPaise: 0, selectedInHouseComponentIds: ["component-electrical"] });
    expect(excluded.lineItems[0].componentPricing).toEqual(persisted.lineItems[0].componentPricing);
  });

  it.each([[], ["missing"], ["component-electrical", "component-electrical"]])("fails closed for an incomplete or invalid explicit preset %j", async ids => {
    await configure();
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "component-mode" }, { $set: { "payload.inHouseUsage": "estimator", "payload.inHousePresetComponentIds": ids } });
    const { server } = app();
    const preview = await request(server).post("/api/v1/leads/govern-invalid/estimate/in-house-preview").set(bearer("estimator")).send(componentPreviewInput(line({ selectedInHouseComponentIds: undefined }))).expect(200);
    expect(preview.body.data.lines[0]).toMatchObject({ state: "incomplete", componentPricing: null });
    expect(preview.body.data.lines[0]).not.toHaveProperty("aggregatePricing");
    const catalogue = await request(server).get("/api/v1/estimation/catalogue?limit=100").set(bearer("estimator")).expect(200);
    expect(JSON.stringify(catalogue.body.data)).not.toMatch(/component-electrical|component-joinery|inHousePresetComponentIds/);
  });

  it("requires a positive selected component base while preserving a rounded zero amount", async () => {
    await configure([{ ...components()[0], labor: settings(0), material: settings(0) },
      { ...components()[1], labor: settings(1), material: settings(0) }]);
    const { server } = app(); const path = "/api/v1/leads/components-positive-base/estimate";
    const zero = await previewedComponentLine(server, "components-positive-base", line({ quantity: .01 }));
    const rejected = await request(server).put(path).set(bearer("estimator")).send(estimateInput([zero])).expect(400);
    expect(rejected.body.error.code).toBe("ESTIMATE_PRICE_READ_ONLY");
    const positive = await previewedComponentLine(server, "components-positive-base", line({ quantity: .01, selectedInHouseComponentIds: ["component-joinery"] }));
    const saved = await request(server).put(path).set(bearer("estimator")).send(estimateInput([positive])).expect(200);
    expect(saved.body.data.lineItems[0]).toMatchObject({ ratePaise: null, quantity: .01, amountPaise: 0, pricingBasis: "in_house_components_v1" });
    const savedLine = { ...positive, id: saved.body.data.lineItems[0].id };
    const removed = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([{ ...savedLine, included: false }], ["basket-a"], 1)).expect(200);
    expect(removed.body.data.lineItems[0]).toMatchObject({ included: false, ratePaise: null, amountPaise: 0, pricingBasis: "in_house_components_v1" });
    await request(server).put(path).set(bearer("estimator")).send(estimateInput([savedLine], ["basket-a"], 2)).expect(200);
  });

  it.each(["removed", "deactivated"])("removes an exact saved component snapshot after its current component is %s and rejects re-inclusion", async unavailable => {
    await configure();
    const { server } = app(); const path = `/api/v1/leads/components-remove-${unavailable}/estimate`;
    const priced = await previewedComponentLine(server, `components-remove-${unavailable}`, line({ selectedInHouseComponentIds: ["component-joinery"] }));
    const saved = await request(server).put(path).set(bearer("estimator")).send(estimateInput([priced])).expect(200);
    const savedLine = { ...priced, id: saved.body.data.lineItems[0].id };
    const evidence = (await EstimateModel.findById(saved.body.data.id).lean())!.lineItems[0].componentPricing;
    if (unavailable === "removed") await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "component-mode" }, { $set: { "payload.inHouseComponents": [components()[0]] } });
    else await AiEstimatorKnowledgeBasketModel.updateOne({ _id: "basket-b" }, { $set: { status: "inactive" } });
    await AiEstimatorKnowledgeMainLineModel.updateOne({ _id: "line-a" }, { $inc: { version: 1 } });
    await AiEstimatorKnowledgeRevisionModel.updateOne({ _id: "revision-a" }, { $inc: { version: 1 } });
    // Active and altered excluded requests still validate their current components.
    await request(server).put(path).set(bearer("estimator")).send(estimateInput([savedLine], ["basket-a"], 1)).expect(409);
    await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([{ ...savedLine, included: false, quantity: 2 }], ["basket-a"], 1)).expect(409);
    const removed = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([{ ...savedLine, included: false }], ["basket-a"], 1)).expect(200);
    expect(removed.body.data.lineItems[0]).toMatchObject({ id: savedLine.id, included: false, ratePaise: null, amountPaise: 0,
      pricingBasis: "in_house_components_v1", selectedInHouseComponentIds: ["component-joinery"] });
    const afterRemoval = await EstimateModel.findById(saved.body.data.id).lean();
    expect(afterRemoval!.lineItems[0].componentPricing).toEqual(evidence);
    await request(server).put(path).set(bearer("estimator")).send(estimateInput([savedLine], ["basket-a"], 2)).expect(409);
    expect(await EstimateModel.findById(saved.body.data.id).lean()).toEqual(afterRemoval);
  });

  it("keeps previews read-only and rejects unauthorized or foreign-estimate actors", async () => {
    await configure();
    const { server } = app();
    const path = "/api/v1/leads/components-private-preview/estimate";
    const priced = await previewedComponentLine(server, "components-private-preview", line());
    await request(server).put(path).set(bearer("estimator")).send(estimateInput([priced])).expect(200);
    const capture = async () => {
      const db = EstimateModel.db.db!;
      const collections = (await db.listCollections().toArray()).map(row => row.name).sort();
      return Promise.all(collections.map(async name => ({ name, rows: await db.collection(name).find({}).sort({ _id: 1 }).toArray() })));
    };
    const before = await capture();
    const preview = await request(server).post(`${path}/in-house-preview`).set(bearer("estimator"))
      .send(componentPreviewInput(line())).expect(200);
    expect(preview.body.data.lines[0]).toMatchObject({ state: "ready", componentPricing: { totalPaise: 5506 } });
    expect(preview.headers["cache-control"]).toBe("no-store");
    await request(server).post(`${path}/in-house-preview`).send(componentPreviewInput(line())).expect(401);
    for (const actor of ["procurement", "client"] as const) {
      await request(server).post(`${path}/in-house-preview`).set(bearer(actor)).send(componentPreviewInput(line())).expect(403);
    }
    await request(server).post(`${path}/in-house-preview`).set(bearer("otherEstimator")).send(componentPreviewInput(line())).expect(404);
    expect(await capture()).toEqual(before);
  });

  it("rejects stale or quantity-mismatched fingerprints without changing the saved estimate", async () => {
    await configure();
    const { server } = app();
    const path = "/api/v1/leads/components-stale-preview/estimate";
    const priced = await previewedComponentLine(server, "components-stale-preview", line());
    const saved = await request(server).put(path).set(bearer("estimator")).send(estimateInput([priced])).expect(200);
    const before = await EstimateModel.findById(saved.body.data.id).lean();
    const changedQuantity = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([{ ...priced, quantity: 2 }], ["basket-a"], saved.body.data.version)).expect(409);
    expect(changedQuantity.body.error.code).toBe("ESTIMATE_COMPONENT_PRICING_CHANGED");
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "component-mode" }, { $set: { "payload.inHouseComponents.0.labor.impactBps": 1500 } });
    const stale = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([priced], ["basket-a"], saved.body.data.version)).expect(409);
    expect(stale.body.error.code).toBe("ESTIMATE_COMPONENT_PRICING_CHANGED");
    expect(await EstimateModel.findById(saved.body.data.id).lean()).toEqual(before);
    const refreshed = await previewedComponentLine(server, "components-stale-preview", line());
    expect(refreshed.componentPricingFingerprint).not.toBe(priced.componentPricingFingerprint);
    await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([refreshed], ["basket-a"], saved.body.data.version)).expect(200);
  });

  it("freezes an exact null-rate total and exposes only its saved selling breakdown to clients", async () => {
    const selected = components()[0];
    await configure([{ ...selected, labor: { ...settings(10000), lowQuantityLimit: "0", startingMarkupBps: 2000 },
      material: { ...settings(20000), lowQuantityLimit: "0", startingMarkupBps: 2500 } }]);
    const { server } = app();
    const priced = await previewedComponentLine(server, "components-frozen-selling", line({ quantity: 2 }));
    const saved = await request(server).put("/api/v1/leads/components-frozen-selling/estimate").set(bearer("estimator"))
      .send(estimateInput([priced])).expect(200);
    const stored = (await EstimateModel.findById(saved.body.data.id).lean())!;
    expect(stored.lineItems[0]).toMatchObject({ rate: null, ratePaise: null, amountPaise: 78333,
      componentPricing: { totalPaise: 78333, components: [{ laborSellingPaise: 25000, materialSellingPaise: 53333 }] } });
    expect(() => assertPublishableConfiguredLines(stored as never)).not.toThrow();
    await assertCurrentConfiguredPublication(stored as never);
    const lead = { _id: stored.leadId, clientName: "Fixture client", clientEmail: actors.client.email, projectName: "Fixture project", location: "Fixture city" };
    const frozen = toEstimateSnapshot(stored as never, lead as never);
    const round = new EstimateClientReviewRoundModel({ _id: "components-frozen-round", estimateId: stored._id,
      leadId: stored.leadId, projectId: null, estimateVersion: stored.version, sendGeneration: 1, dedupeKey: "a".repeat(64),
      recipientEmail: actors.client.email, recipientEmailNormalized: actors.client.email, estimateSnapshot: frozen,
      pdfFilename: "component-estimate.pdf", pdfMimeType: "application/pdf", pdfByteSize: 100,
      pdfSha256: "b".repeat(64), pdfStorageReference: "synthetic/components-frozen-round.pdf", deliveryStatus: "disabled",
      deliveryAttemptGeneration: 1, deliveryAttemptCount: 0, assignedAdminId: "synthetic-admin", status: "pending", version: 1,
      createdAt: new Date("2026-10-26T00:00:00Z") });
    await expect(round.validate()).resolves.toBeUndefined();
    const before = structuredClone(frozen);
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "component-mode" }, { $set: { "payload.inHouseComponents.0.labor.baseRatePaise": 90000 } });
    const client = presentClientEstimate(actors.client, { ...stored, status: "sent_to_client" }, lead, round.toObject());
    expect(client).toMatchObject({ reviewSourceIssue: null, publishedReview: { snapshot: { lineItems: [{
      ratePaise: null, amountPaise: 78333, sourceItemVersion: 1, sourceRevisionVersion: 1,
      componentPricing: { totalPaise: 78333, components: [{ laborSellingPaise: 25000, materialSellingPaise: 53333 }] }
    }] } } });
    expect(JSON.stringify(client)).not.toMatch(/baseRatePaise|startingMarkupBps|minimumMarkupBps|impactBps|lowQuantityLimit/);
    expect(frozen).toEqual(before);
  });

  it("does not accept preview commands for other estimate pricing modes", async () => {
    await configure();
    const { server } = app();
    for (const pricingMode of ["pmc", "sub_vendor"]) {
      const input = componentPreviewInput(line());
      input.lines[0].pricingMode = pricingMode;
      await request(server).post("/api/v1/leads/components-mode-guard/estimate/in-house-preview")
        .set(bearer("estimator")).send(input).expect(400);
    }
    expect(await EstimateModel.countDocuments()).toBe(0);
  });

  it("projects cross-catalogue component labels and only each component's base sum", async () => {
    await configure();
    const response = await request(app().server).get("/api/v1/estimation/catalogue?limit=100").set(bearer("estimator")).expect(200);
    const projected = response.body.data.items.flatMap((basket: any) => basket.subBaskets.flatMap((sub: any) => sub.mainLines)).find((entry: any) => entry.id === "line-a");
    expect(projected).toMatchObject({ inHouseBaseRatePaise: null, modeBaseRatesPaise: { in_house: null }, inHouseComponents: [
      { id: "component-electrical", basketName: "Electrical", subBasketName: "Shared", baseRatePaise: 3003 },
      { id: "component-joinery", basketName: "Joinery", subBasketName: "Shared", baseRatePaise: 7007 }
    ] });
    expect(projected.inHouseComponents[0]).not.toHaveProperty("labor");
  });
  it("requires deliberate IDs, persists them, and freezes the selection in client snapshots", async () => {
    await configure();
    const { server } = app();
    for (const ids of [undefined, [], ["missing"], ["component-electrical", "component-electrical"]]) {
      const response = await request(server).put("/api/v1/leads/components-invalid/estimate").set(bearer("estimator"))
        .send(estimateInput([line({ selectedInHouseComponentIds: ids })]));
      expect([400, 409]).toContain(response.status);
    }
    const saved = await request(server).put("/api/v1/leads/components-valid/estimate").set(bearer("estimator"))
      .send(estimateInput([await previewedComponentLine(server, "components-valid", line())])).expect(200);
    expect(saved.body.data.lineItems[0]).toMatchObject({ selectedInHouseComponentIds: ["component-electrical"], ratePaise: null, pricingBasis: "in_house_components_v1" });
    const stored = await EstimateModel.findById(saved.body.data.id).lean();
    const frozen = toEstimateSnapshot(stored as never, { clientName: "Fixture client", projectName: "Fixture project", location: "Fixture city" } as never);
    expect(frozen.lineItems[0]).toHaveProperty("selectedInHouseComponentIds", ["component-electrical"]);
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "component-mode" }, { $set: { "payload.inHouseComponents": [components()[1]] } });
    await expect(assertCurrentConfiguredPublication(stored as never)).rejects.toMatchObject({ code: "ESTIMATE_CONFIGURATION_CHANGED" });
    expect(frozen.lineItems[0]).toHaveProperty("selectedInHouseComponentIds", ["component-electrical"]);
  });
  it("validates exact selected sum and rejects a deactivated component parent even for manual rates", async () => {
    await configure();
    const { server } = app();
    await request(server).put("/api/v1/leads/components-sum/estimate").set(bearer("estimator"))
      .send(estimateInput([line({ selectedInHouseComponentIds: ["component-joinery"], ratePaise: 3003 })])).expect(400);
    const saved = await request(server).put("/api/v1/leads/components-sum/estimate").set(bearer("estimator"))
      .send(estimateInput([await previewedComponentLine(server, "components-sum", line({ selectedInHouseComponentIds: ["component-joinery", "component-electrical"] }))])).expect(200);
    expect(saved.body.data.lineItems[0].selectedInHouseComponentIds).toEqual(["component-joinery", "component-electrical"]);
    await AiEstimatorKnowledgeBasketModel.collection.updateOne({ _id: "basket-b" }, { $set: { status: "inactive" } });
    await request(server).put("/api/v1/leads/components-unavailable/estimate").set(bearer("estimator"))
      .send(estimateInput([line({ selectedInHouseComponentIds: ["component-joinery"], rateSource: "manual", ratePaise: 500 })])).expect(400);
  });
  it("serializes high-value submission with selected component basket deactivation", async () => {
    await configure();
    await AiEstimatorKnowledgeSectionModel.updateOne({ _id: "component-mode" }, { $set: { "payload.inHouseComponents.1.material.baseRatePaise": 800_000_000 } });
    const { server, publication } = app();
    const path = "/api/v1/leads/components-submit-race/estimate";
    const saved = await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([await previewedComponentLine(server, "components-submit-race", line({ selectedInHouseComponentIds: ["component-joinery"], quantity: 1 }))])).expect(200);
    const session = await AiEstimatorKnowledgeBasketModel.db.startSession();
    let componentFenceReached = false;
    const originalFence = AiEstimatorKnowledgeBasketModel.findOneAndUpdate.bind(AiEstimatorKnowledgeBasketModel);
    const fence = vi.spyOn(AiEstimatorKnowledgeBasketModel, "findOneAndUpdate").mockImplementation((...args) => {
      if ((args[0] as { _id?: string })._id === "basket-b") componentFenceReached = true;
      return originalFence(...args);
    });
    try {
      session.startTransaction();
      await AiEstimatorKnowledgeBasketModel.collection.updateOne({ _id: "basket-b" }, { $set: { status: "inactive" } }, { session });
      let settled = false;
      const submitting = request(server).post(`${path}/submit`).set(bearer("estimator"))
        .then((response) => { settled = true; return response; });
      await expect.poll(() => componentFenceReached, { timeout: 5000 }).toBe(true);
      expect(settled).toBe(false);
      await session.commitTransaction();
      const result = await submitting;
      expect(result.status).toBe(409);
      expect(result.body.error.code).toBe("ESTIMATE_COMPONENT_SELECTION_INVALID");
      expect(await EstimateModel.findById(saved.body.data.id).lean()).toMatchObject({ status: "draft", version: saved.body.data.version });
      expect(publication.publishEstimateToClient).not.toHaveBeenCalled();
    } finally {
      fence.mockRestore();
      if (session.inTransaction()) await session.abortTransaction();
      await session.endSession();
    }
  });
  it("does not price retained components in a not-applicable section", async () => {
    await configure();
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "component-mode" }, { $set: { applicability: "not_applicable" } });
    await request(app().server).put("/api/v1/leads/components-not-applicable/estimate").set(bearer("estimator"))
      .send(estimateInput([line()])).expect(409);
  });
  it("rejects new manual prices for known components with blank settings without deriving a cost", async () => {
    await configure([{ ...components()[0], material: null }]);
    const { server } = app();
    await request(server).put("/api/v1/leads/components-blank-config/estimate").set(bearer("estimator"))
      .send(estimateInput([line({ ratePaise: null })])).expect(400);
    const saved = await request(server).put("/api/v1/leads/components-blank-manual/estimate").set(bearer("estimator"))
      .send(estimateInput([line({ rateSource: "manual", ratePaise: 500 })])).expect(400);
    expect(saved.body.error.code).toBe("ESTIMATE_PRICE_READ_ONLY");
    expect(await EstimateModel.countDocuments()).toBe(0);
  });
});

describe("estimate per-line Mode tiers", { timeout: 30_000 }, () => {
  const settings = (baseRatePaise: number) => ({ baseRatePaise, lowQuantityLimit: "10", impactBps: 0, minimumMarkupBps: 1000, startingMarkupBps: 2500 });
  const mode = (rate: number) => ({ pmcMarginBps: 1500, subVendorMarginBps: 0, modeCalculations: { pmc: settings(rate + 10), sub_vendor: settings(rate), in_house_labor: settings(rate + 20), in_house_material: settings(rate + 30) } });
  async function configure() {
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "overview-a" }, { $set: { "payload.applicableTiers": ["signature", "premium", "functional"] } });
    await AiEstimatorKnowledgeSectionModel.collection.insertOne({ _id: "tier-mode", mainLineId: "line-a", revisionId: "revision-a", sectionKey: "advanced", applicability: "configured", payload: {
      ...mode(1101), tierConfigurations: { premium: { applicability: "configured", payload: mode(2102) }, functional: { applicability: "configured", payload: mode(3103) } }
    } } as never);
  }
  const line = (overrides: Record<string, unknown> = {}) => configuredLine({ pricingMode: "sub_vendor", rateSource: "configuration", itemVersion: 1, revisionVersion: 1, modeTier: "premium", ratePaise: 2102, ...overrides });

  it("keeps default Configuration values out of three-tier catalogue pricing and saved estimates across unequal Main Lines", async () => {
    await configure();
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "overview-b" }, { $set: { "payload.applicableTiers": ["signature", "premium", "functional"] } });
    await AiEstimatorKnowledgeSectionModel.collection.insertOne({ _id: "tier-mode-b", mainLineId: "line-b", revisionId: "revision-b", sectionKey: "advanced", applicability: "configured", payload: {
      ...mode(8008), tierConfigurations: { premium: { applicability: "configured", payload: mode(9009) }, functional: { applicability: "configured", payload: mode(10010) } }
    } } as never);
    const before = await resolveEstimatorCatalogueLines(["line-a", "line-b"]);
    for (const [sectionId, defaultRate] of [["tier-mode", 700701], ["tier-mode-b", 900901]] as const) {
      await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: sectionId }, { $set: {
        "payload.tierConfigurations.default": { applicability: "configured", payload: mode(defaultRate) }
      } });
    }
    const after = await resolveEstimatorCatalogueLines(["line-a", "line-b"]);
    for (const id of ["line-a", "line-b"]) {
      const { basePriceAvailability: _beforeAvailability, ...beforeFinancial } = before.get(id)!.line;
      const { basePriceAvailability, ...afterFinancial } = after.get(id)!.line;
      expect(afterFinancial).toEqual(beforeFinancial);
      expect(basePriceAvailability.default).toEqual({ pmc: true, sub_vendor: true, in_house: true });
      expect(Object.keys(after.get(id)!.line.tierPricing)).toEqual(["signature", "premium", "functional"]);
    }
    expect(after.get("line-a")!.line.modeBaseRatesPaise.sub_vendor).toBe(1101);
    expect(after.get("line-b")!.line.tierPricing.functional?.modeBaseRatesPaise.sub_vendor).toBe(10010);

    const { server } = app(); const path = "/api/v1/leads/default-mode-isolation/estimate";
    const first = line({ modeTier: "signature", ratePaise: 1101, quantity: 2 });
    const second = line({ catalogueId: "line-b", mainLineId: "line-b", mainBasketId: "basket-b", subBasketId: "sub-b",
      revisionId: "revision-b", uomId: "uom-ea", modeTier: "functional", ratePaise: 10010, quantity: 3 });
    const saved = await request(server).put(path).set(bearer("estimator")).send(estimateInput([first, second], ["basket-a", "basket-b"])).expect(200);
    expect(saved.body.data).toMatchObject({ subtotalPaise: 32232, lineItems: [
      { mainLineId: "line-a", modeTier: "signature", ratePaise: 1101, amountPaise: 2202 },
      { mainLineId: "line-b", modeTier: "functional", ratePaise: 10010, amountPaise: 30030 }
    ] });
    const persisted = await EstimateModel.findById(saved.body.data.id).lean();
    await request(server).put(path).set(bearer("estimator"))
      .send(estimateInput([{ ...first, modeTier: "default", ratePaise: 700701 }, second], ["basket-a", "basket-b"], saved.body.data.version)).expect(400);
    expect(await EstimateModel.findById(saved.body.data.id).lean()).toEqual(persisted);
  });

  it("projects asymmetric configured prices without falling back to Signature for a missing or deselected tier", async () => {
    await configure();
    const source = (await resolveEstimatorCatalogueLines(["line-a"])).get("line-a")!.line;
    expect(source.applicableTiers).toEqual(["signature", "premium", "functional"]);
    expect(source.modeBaseRatesPaise).toEqual({ pmc: 1111, sub_vendor: 1101, in_house: 3003 });
    expect(source.tierPricing.premium?.modeBaseRatesPaise).toEqual({ pmc: 2112, sub_vendor: 2102, in_house: 5672 });
    expect(source.tierPricing.functional?.modeBaseRatesPaise.sub_vendor).toBe(3103);
    const { estimatorCatalogueTierPricing } = await import("../src/services/estimator-catalogue.service.js");
    expect(estimatorCatalogueTierPricing(source, "premium")?.modeBaseRatesPaise.sub_vendor).toBe(2102);
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "tier-mode" }, { $unset: { "payload.tierConfigurations.premium": "" } });
    const missing = (await resolveEstimatorCatalogueLines(["line-a"])).get("line-a")!.line;
    expect(estimatorCatalogueTierPricing(missing, "premium")).toBeNull();
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "overview-a" }, { $set: { "payload.applicableTiers": [] } });
    const deselected = (await resolveEstimatorCatalogueLines(["line-a"])).get("line-a")!.line;
    expect(deselected.modeBaseRatesPaise.sub_vendor).toBe(1101);
    expect(deselected.tierPricing).toEqual({});
    expect(estimatorCatalogueTierPricing(deselected)).toBeNull();
  });

  it("saves different tiers for the same Main Line in different rooms and preserves omitted tiers on older-client updates", async () => {
    await configure();
    const { server } = app(); const path = "/api/v1/leads/per-room-tiers/estimate";
    const lines = [line(), line({ roomId: "room-two", roomName: "Bedroom", modeTier: "functional", ratePaise: 3103, quantity: 2 })];
    const rooms = [{ id: "room-one", label: "Living room" }, { id: "room-two", label: "Bedroom" }];
    const saved = await request(server).put(path).set(bearer("estimator")).send({ ...estimateInput(lines), rooms }).expect(200);
    expect(saved.body.data).toMatchObject({ subtotalPaise: 8834, gstPaise: 1590, totalPaise: 10400, roundOffPaise: -24,
      lineItems: [{ modeTier: "premium", ratePaise: 2102, amountPaise: 2628 }, { modeTier: "functional", ratePaise: 3103, amountPaise: 6206 }] });
    expect(new Set(saved.body.data.lineItems.map((entry: { id: string }) => entry.id)).size).toBe(2);
    const olderInput = lines.map(({ modeTier: _tier, ...entry }) => entry);
    const retained = await request(server).put(path).set(bearer("estimator")).send({ ...estimateInput(olderInput, ["basket-a"], saved.body.data.version), rooms }).expect(200);
    expect(retained.body.data.lineItems.map((entry: { modeTier: string }) => entry.modeTier)).toEqual(["premium", "functional"]);
    const reloaded = await request(server).get(path).set(bearer("estimator")).expect(200);
    expect(reloaded.body.data.lineItems.map((entry: { modeTier: string }) => entry.modeTier)).toEqual(["premium", "functional"]);
    const stored = await EstimateModel.findById(saved.body.data.id).lean();
    await assertCurrentConfiguredPublication(stored as never);
    const snapshot = toEstimateSnapshot(stored as never, { clientName: "Client", projectName: "Project", location: "City" } as never);
    expect(snapshot.lineItems.map(entry => entry.modeTier)).toEqual(["premium", "functional"]);
  });

  it("rejects forged rates, invalid tiers and deselected tier saves and submission without mutating the estimate", async () => {
    await configure();
    const { server } = app(); const path = "/api/v1/leads/forged-tier-price/estimate";
    await request(server).put(path).set(bearer("estimator")).send(estimateInput([line({ modeTier: "unknown" })])).expect(400);
    await request(server).put(path).set(bearer("estimator")).send(estimateInput([line({ ratePaise: 1101 })])).expect(400);
    const saved = await request(server).put(path).set(bearer("estimator")).send(estimateInput([line()])).expect(200);
    const before = await EstimateModel.findById(saved.body.data.id).lean();
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "overview-a" }, { $set: { "payload.applicableTiers": ["signature"] } });
    const rejected = await request(server).put(path).set(bearer("estimator")).send(estimateInput([line()], ["basket-a"], saved.body.data.version)).expect(409);
    expect(rejected.body.error.code).toBe("ESTIMATE_MODE_TIER_UNAVAILABLE");
    await request(server).post(`${path}/submit`).set(bearer("estimator")).expect(409);
    expect(await EstimateModel.findById(saved.body.data.id).lean()).toEqual(before);
    const reloaded = await request(server).get(path).set(bearer("estimator")).expect(200);
    expect(reloaded.body.data.lineItems[0]).toMatchObject({ modeTier: "premium", ratePaise: 2102, configurationTierUnavailable: true });
  });

  it("requires explicit destination components on tier changes even when component IDs collide", async () => {
    await configure();
    const component = (basketId: string, subBasketId: string, labor: number, material: number) => ({ id: "shared-component", basketId, subBasketId, inclusions: [], exclusions: [], labor: settings(labor), material: settings(material) });
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "tier-mode" }, { $set: {
      "payload.inHouseComponents": [component("basket-a", "sub-a", 1001, 2002)],
      "payload.tierConfigurations.premium.payload.inHouseComponents": [component("basket-b", "sub-b", 3003, 4004)]
    } });
    const { server } = app(); const path = "/api/v1/leads/tier-components/estimate";
    const signature = line({ classification: "special", pricingMode: "in_house", modeTier: "signature", ratePaise: 3003, selectedInHouseComponentIds: ["shared-component"] });
    const saved = await request(server).put(path).set(bearer("estimator")).send(estimateInput([await previewedComponentLine(server, "tier-components", signature)])).expect(200);
    const { selectedInHouseComponentIds: _ids, ...withoutSelection } = signature;
    const missing = await request(server).put(path).set(bearer("estimator")).send(estimateInput([{ ...withoutSelection, modeTier: "premium", ratePaise: 7007 }], ["basket-a"], saved.body.data.version)).expect(409);
    expect(missing.body.error.code).toBe("ESTIMATE_COMPONENT_SELECTION_INVALID");
    const changed = await request(server).put(path).set(bearer("estimator")).send(estimateInput([await previewedComponentLine(server, "tier-components", { ...signature, modeTier: "premium" })], ["basket-a"], saved.body.data.version)).expect(200);
    expect(changed.body.data.lineItems[0]).toMatchObject({ modeTier: "premium", ratePaise: null, pricingBasis: "in_house_components_v1", selectedInHouseComponentIds: ["shared-component"] });
    expect((await AiEstimatorKnowledgeBasketModel.findById("basket-b").lean())?.dependencyEpoch).toBeGreaterThan(0);
    await AiEstimatorKnowledgeBasketModel.collection.updateOne({ _id: "basket-b" }, { $set: { status: "inactive" } });
    await request(server).put(path).set(bearer("estimator")).send(estimateInput([{ ...signature, modeTier: "premium", rateSource: "manual", ratePaise: 9999 }], ["basket-a"], changed.body.data.version)).expect(400);
  });

  it("includes Premium-only ready Drafts while retaining the existing missing-UOM exclusion", async () => {
    const revisionId = await seedFixtureItem({ id: "premium-only", status: "draft", subBasketId: "sub-a", completeSections: ["overview"] });
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "overview-premium-only" }, { $set: { "payload.applicableTiers": ["premium"] } });
    await AiEstimatorKnowledgeSectionModel.collection.insertOne({ _id: "premium-only-mode", mainLineId: "premium-only", revisionId, sectionKey: "advanced", applicability: "not_configured",
      payload: { tierConfigurations: { premium: { applicability: "configured", payload: mode(2102) } } } } as never);
    const source = (await resolveEstimatorCatalogueLines(["premium-only"])).get("premium-only")!.line;
    expect(source).toMatchObject({ applicableTiers: ["premium"], modeBaseRatesPaise: { pmc: null, sub_vendor: null, in_house: null }, tierPricing: { premium: { modeBaseRatesPaise: { sub_vendor: 2102 } } } });
    const { server } = app();
    const payload = line({ mainLineId: "premium-only", catalogueId: "premium-only", revisionId, uomId: "uom-ea", quantity: 2, itemVersion: 2, revisionVersion: 3 });
    await request(server).put("/api/v1/leads/premium-draft/estimate").set(bearer("estimator")).send(estimateInput([payload])).expect(200);
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "overview-premium-only" }, { $set: { "payload.uomId": null } });
    expect((await resolveEstimatorCatalogueLines(["premium-only"])).has("premium-only")).toBe(false);
  });
});

describe("estimate Main Line dimensions", { timeout: 30_000 }, () => {
  beforeEach(async () => { await configureFixturePrices(); });
  const dimensions = { length: "2.50", width: "3.002", height: "50" };
  const expectedDimensionRule = { formula: "length_width", inputUnit: "m", quantityUnit: "sq_m", uomId: "uom-sq", decimalScale: 2 };
  const measuredLine = (overrides: Record<string, unknown> = {}) => configuredLine({ itemVersion: 1, revisionVersion: 1, rateSource: "configuration", dimensions, expectedDimensionRule, quantity: 999, ...overrides });
  async function requireDimensions(value = true) {
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "overview-a" }, { $set: { "payload.dimensionsMandatory": value } });
  }
  it("defaults legacy configuration to manual quantity and derives mandatory quantities from the saved UOM", async () => {
    expect((await resolveEstimatorCatalogueLines(["line-a"])).get("line-a")!.line).toMatchObject({ dimensionsMandatory: false, dimensionRule: null });
    await requireDimensions();
    expect((await resolveEstimatorCatalogueLines(["line-a"])).get("line-a")!.line).toMatchObject({ dimensionsMandatory: true,
      dimensionRule: { formula: "length_width", inputUnit: "m", quantityUnit: "sq_m", uomId: "uom-sq", decimalScale: 2 } });
    const { server } = app(); const path = "/api/v1/leads/dimension-derived/estimate";
    const saved = await request(server).put(path).set(bearer("estimator")).send(estimateInput([measuredLine()])).expect(200);
    expect(saved.body.data.lineItems[0]).toMatchObject({ quantity: 7.51, amountPaise: 97622, rateSource: "configuration", dimensionsMandatory: true,
      dimensions: { length: "2.5", width: "3.002", height: "50" }, dimensionRule: { inputUnit: "m", quantityUnit: "sq_m" } });
    expect((await request(server).get(path).set(bearer("estimator")).expect(200)).body.data.lineItems[0]).toMatchObject({ quantity: 7.51, configurationDimensionsChanged: false });
    const { dimensions: _measurements, ...older } = measuredLine({ quantity: 7.51 });
    const inherited = await request(server).put(path).set(bearer("estimator")).send(estimateInput([older], ["basket-a"], saved.body.data.version)).expect(200);
    expect(inherited.body.data.lineItems[0].dimensions).toEqual({ length: "2.5", width: "3.002", height: "50" });
    await request(server).put(path).set(bearer("estimator")).send(estimateInput([{ ...older, quantity: 40 }], ["basket-a"], inherited.body.data.version)).expect(400);
    expect((await EstimateModel.findById(saved.body.data.id).lean())!.version).toBe(inherited.body.data.version);
  });
  it("requires all three positive measurements and current source pins even for manual rates", async () => {
    await requireDimensions(); const { server } = app(); const path = "/api/v1/leads/dimension-required/estimate";
    for (const dimensions of [undefined, { length: "1", width: "2" }, { length: "1", width: "2", height: "0" }, { length: "1", width: "2.1234567", height: "3" }]) {
      await request(server).put(path).set(bearer("estimator")).send(estimateInput([measuredLine({ dimensions })])).expect(400);
    }
    await request(server).put(path).set(bearer("estimator")).send(estimateInput([measuredLine({ itemVersion: undefined })])).expect(409);
    await request(server).put(path).set(bearer("estimator")).send(estimateInput([measuredLine({ revisionVersion: 2 })])).expect(409);
    for (const forbidden of [{ dimensionRule: { formula: "length_width" } }, { dimensionsMandatory: false }]) await request(server).put(path)
      .set(bearer("estimator")).send(estimateInput([measuredLine(forbidden)])).expect(400);
    expect(await EstimateModel.countDocuments()).toBe(0);
  });
  it("keeps measurements independent for the same Main Line in different rooms and permits excluded incomplete rows", async () => {
    await requireDimensions(); const { server } = app();
    const saved = await request(server).put("/api/v1/leads/dimension-rooms/estimate").set(bearer("estimator")).send({ ...estimateInput([
      measuredLine(), measuredLine({ roomId: "room-two", roomName: "Bedroom", dimensions: { length: "3", width: "4", height: "9" } }),
      measuredLine({ roomId: "room-three", roomName: "Study", included: false, dimensions: undefined, quantity: 0 })
    ]), rooms: [{ id: "room-one", label: "Living room" }, { id: "room-two", label: "Bedroom" }, { id: "room-three", label: "Study" }] }).expect(200);
    expect(saved.body.data.lineItems.map((line: { quantity: number }) => line.quantity)).toEqual([7.51, 12, 0]);
    expect(saved.body.data.lineItems[2]).toMatchObject({ dimensionsMandatory: true, amountPaise: 0 });
    expect(saved.body.data.lineItems[2]).not.toHaveProperty("dimensions");
  });
  it("requires explicit measurement review when UOM rules change and keeps saved quantities untouched on read", async () => {
    await requireDimensions(); const { server } = app(); const path = "/api/v1/leads/dimension-rule-change/estimate";
    const saved = await request(server).put(path).set(bearer("estimator")).send(estimateInput([measuredLine()])).expect(200);
    await AiEstimatorKnowledgeUomModel.collection.updateOne({ _id: "uom-sq" }, { $set: { decimalScale: 1 } });
    const refreshed = await request(server).get(path).set(bearer("estimator")).expect(200);
    expect(refreshed.body.data).toMatchObject({ isIncomplete: true, lineItems: [{ quantity: 7.51, configurationDimensionsChanged: true, dimensionRule: { decimalScale: 1 } }] });
    expect((await EstimateModel.findById(saved.body.data.id).lean())!.lineItems[0]).toMatchObject({ quantity: 7.51, dimensionRule: { decimalScale: 2 } });
    const { dimensions: _measurements, ...older } = measuredLine({ quantity: 7.51 });
    await request(server).put(path).set(bearer("estimator")).send(estimateInput([older], ["basket-a"], saved.body.data.version)).expect(400);
    const reviewed = await request(server).put(path).set(bearer("estimator")).send(estimateInput([measuredLine({ expectedDimensionRule: { ...expectedDimensionRule, decimalScale: 1 } })], ["basket-a"], saved.body.data.version)).expect(200);
    expect(reviewed.body.data.lineItems[0]).toMatchObject({ quantity: 7.5, dimensionRule: { decimalScale: 1 } });
  });
  it("retains measurement unit history after switching No while returning quantity to manual control", async () => {
    await requireDimensions(); const { server } = app(); const path = "/api/v1/leads/dimension-inactive-history/estimate";
    const saved = await request(server).put(path).set(bearer("estimator")).send(estimateInput([measuredLine()])).expect(200);
    await requireDimensions(false);
    const { dimensions: _measurements, ...manual } = measuredLine({ quantity: 17 });
    const inactive = await request(server).put(path).set(bearer("estimator")).send(estimateInput([manual], ["basket-a"], saved.body.data.version)).expect(200);
    expect(inactive.body.data.lineItems[0]).toMatchObject({ quantity: 17, dimensionsMandatory: false, dimensionRule: { inputUnit: "m" }, dimensions: { length: "2.5", width: "3.002", height: "50" } });
    expect((await request(server).get(path).set(bearer("estimator")).expect(200)).body.data.lineItems[0]).toMatchObject({ quantity: 17, configurationDimensionsChanged: false, dimensionRule: { inputUnit: "m" } });
    await assertCurrentConfiguredPublication(await EstimateModel.findById(saved.body.data.id).lean() as never);
  });
  it("rejects a same-ID UOM unit rename until explicit measurement inputs acknowledge the new rule", async () => {
    await requireDimensions(); const { server } = app(); const path = "/api/v1/leads/dimension-unit-race/estimate";
    await request(server).put(path).set(bearer("estimator")).send(estimateInput([measuredLine({ expectedDimensionRule: undefined })])).expect(409);
    await AiEstimatorKnowledgeUomModel.collection.updateOne({ _id: "uom-sq" }, { $set: { code: "SQFT", name: "Square foot" } });
    const stale = await request(server).put(path).set(bearer("estimator")).send(estimateInput([measuredLine()])).expect(409);
    expect(stale.body.error.code).toBe("ESTIMATE_DIMENSIONS_CONFIGURATION_CHANGED");
    expect(await EstimateModel.countDocuments()).toBe(0);
    const saved = await request(server).put(path).set(bearer("estimator")).send(estimateInput([measuredLine({
      expectedDimensionRule: { ...expectedDimensionRule, inputUnit: "ft", quantityUnit: "sq_ft" }
    })])).expect(200);
    expect(saved.body.data.lineItems[0]).toMatchObject({ quantity: 7.51, dimensionRule: { inputUnit: "ft", quantityUnit: "sq_ft" } });
    expect(saved.body.data.lineItems[0]).not.toHaveProperty("expectedDimensionRule");
  });
  it("fails closed for an unsupported current required UOM and invalidated source versions", async () => {
    await requireDimensions(); const { server } = app(); const path = "/api/v1/leads/dimension-unavailable/estimate";
    await AiEstimatorKnowledgeUomModel.collection.updateOne({ _id: "uom-sq" }, { $set: { code: "EA", name: "Each" } });
    expect((await resolveEstimatorCatalogueLines(["line-a"])).get("line-a")!.line).toMatchObject({ dimensionsMandatory: true, dimensionRule: null });
    const failed = await request(server).put(path).set(bearer("estimator")).send(estimateInput([measuredLine()])).expect(409);
    expect(failed.body.error.code).toBe("ESTIMATE_DIMENSIONS_UOM_UNSUPPORTED");
    await AiEstimatorKnowledgeUomModel.collection.updateOne({ _id: "uom-sq" }, { $set: { code: "SQM", name: "Square metre" } });
    await AiEstimatorKnowledgeMainLineModel.collection.updateOne({ _id: "line-a" }, { $inc: { version: 1 } });
    await request(server).put(path).set(bearer("estimator")).send(estimateInput([measuredLine()])).expect(409);
    expect(await EstimateModel.countDocuments()).toBe(0);
  });
});
