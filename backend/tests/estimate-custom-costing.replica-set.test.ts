import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";
import { UserModel } from "../src/models/User.js";
import { LeadModel } from "../src/models/Lead.js";
import { ProjectModel } from "../src/models/Project.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { EstimateClientReviewRoundModel } from "../src/models/EstimateClientReviewRound.js";
import { EstimateCustomCostingModel } from "../src/models/EstimateCustomCosting.js";
import { EstimateCustomCostRequestModel } from "../src/models/EstimateCustomCostRequest.js";
import { EstimateCustomCostDecisionModel } from "../src/models/EstimateCustomCostDecision.js";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { AuthorizationCoordinationModel } from "../src/models/AuthorizationCoordination.js";
import { AiEstimatorKnowledgeBasketModel as Basket } from "../src/models/AiEstimatorKnowledgeBasket.js";
import { AiEstimatorKnowledgeSubBasketModel as SubBasket } from "../src/models/AiEstimatorKnowledgeSubBasket.js";
import { AiEstimatorKnowledgeUomModel as Uom } from "../src/models/AiEstimatorKnowledgeUom.js";
import { AiEstimatorKnowledgeMainLineModel as MainLine } from "../src/models/AiEstimatorKnowledgeMainLine.js";
import { AiEstimatorKnowledgeRevisionModel as Revision } from "../src/models/AiEstimatorKnowledgeRevision.js";
import { AiEstimatorKnowledgeSectionModel as Section } from "../src/models/AiEstimatorKnowledgeSection.js";
import { createMongoRepository } from "../src/repositories/mongo.js";
import { createAuditService } from "../src/services/audit.service.js";
import { createEstimateCustomCostingService } from "../src/services/estimate-custom-costing.service.js";
import * as customCostDomain from "../src/domain/estimate-custom-costing.js";
import { customCostPricingContext, assertEstimateCustomCostingReady, customCostCurrentFields, normalizeCustomCostLine, customCostEstimateTotals } from "../src/services/estimate-custom-costing-pricing.js";
import { resolveEstimatorCatalogueLines } from "../src/services/estimator-catalogue.service.js";
import { createEstimatePublicationService, toEstimateSnapshot } from "../src/services/estimate-publication.service.js";
import { estimatePmcPaymentsAreValid } from "../src/domain/estimate-pmc-payment-split.js";
import { readSavedQuotationPdf } from "../src/services/quotation-draft-pdf.service.js";
import { parseClientQuotationSource } from "../src/services/estimate-client-presentation.js";
import { sha256Hex } from "../src/domain/estimate-client-review.js";
import type { PublicUser } from "../src/services/auth.service.js";

const actor = (id: string, role: PublicUser["role"]): PublicUser => ({ id, name: id, role, email: `${id}@example.test` });
const sales = actor("sales", "estimator_sales"), designer = actor("designer", "designer"), second = actor("second", "designer"), admin = actor("super", "super_admin"), outsider = actor("outside", "estimator_sales");
const NOW = new Date("2026-11-28T08:00:00Z");
const audit = createAuditService(createMongoRepository());
const service = createEstimateCustomCostingService({ audit, now: () => NOW });
let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
beforeAll(async () => {
  replica = await startMongoReplicaSet("custom-costing-regression");
  await Promise.all([EstimateCustomCostingModel, EstimateCustomCostRequestModel, EstimateCustomCostDecisionModel,
    EstimateModel, EstimateClientReviewRoundModel, UserModel, LeadModel, AuditEventModel, AuthorizationCoordinationModel].map(model => model.syncIndexes()));
}, 120_000);
beforeEach(async () => { await replica.clear(); });
afterAll(async () => { await replica?.stop(); });

async function fixture(mode: "sub_vendor" | "pmc" = "sub_vendor") {
  await UserModel.insertMany([sales, designer, second, admin, outsider].map(user => ({ _id: user.id, ...user, emailNormalized: user.email, active: true, passwordHash: "synthetic-only" })));
  await LeadModel.collection.insertOne({ _id: "lead" as never, ownerId: sales.id, projectId: null, projectName: "Synthetic residence", location: "Pune", cityName: "Pune", cityKey: "pune", preferredLanguage: "hindi", clientName: "Synthetic Client", clientEmail: "client@example.test" });
  await Basket.collection.insertOne({ _id: "basket" as never, name: "Works", status: "active", version: 1, displayOrder: 1 });
  await SubBasket.collection.insertOne({ _id: "sub" as never, name: "Custom work", basketId: "basket", version: 1, displayOrder: 1 });
  await Uom.collection.insertOne({ _id: "unit" as never, code: "NOS", name: "Nos", decimalScale: 0, version: 1, status: "active" });
  await MainLine.collection.insertOne({ _id: "main" as never, basketId: "basket", subBasketId: "sub", name: "Custom cabinet", itemType: "main_line", status: "active", version: 1, activeRevisionId: "revision", displayOrder: 1 });
  await Revision.collection.insertOne({ _id: "revision" as never, mainLineId: "main", status: "active", version: 1, revisionNumber: 1 });
  await Section.collection.insertMany([
    { _id: "overview" as never, mainLineId: "main", revisionId: "revision", sectionKey: "overview", applicability: "configured", version: 1, payload: { uomId: "unit", applicableTiers: ["signature"], clientVisible: true } },
    { _id: "advanced" as never, mainLineId: "main", revisionId: "revision", sectionKey: "advanced", applicability: "configured", version: 1,
      payload: { subVendorMarginBps: 2500, pmcMarginBps: 2000, modeCalculations: {
        sub_vendor: { baseRatePaise: 5000, lowQuantityLimit: "3", impactBps: 1000 }, pmc: { baseRatePaise: 5000, lowQuantityLimit: "3", impactBps: 1000 }
      } } }
  ]);
  const source = (await resolveEstimatorCatalogueLines(["main"])).get("main")!;
  const line = { id: "line", source: "configuration", itemType: "main_line", catalogueId: "main", roomId: "room", roomName: "Kitchen",
    mainLineId: "main", ...customCostCurrentFields(source), classification: "special", customizationType: "custom", pricingMode: mode, modeTier: "signature",
    rateSource: "configuration", specification: null, quantity: 3, included: true, ratePaise: null, rate: null, amountPaise: null, amount: null };
  await EstimateModel.collection.insertOne({ _id: "estimate" as never, leadId: "lead", ownerId: sales.id, projectId: null, version: 1, status: "draft", propertyType: "villa",
    rooms: [{ id: "room", name: "Kitchen" }], scopes: [], selectedMainBasketIds: ["basket"], lineItems: [line], subtotal: 0, gst: 0, total: 0, subtotalPaise: 0, gstPaise: 0, totalPaise: 0,
    roundOffPaise: 0, isIncomplete: true, reviews: [], notifications: [] });
  return source;
}
async function request(target = designer, key = "request") {
  const view = await service.workspace(sales, "estimate");
  return service.createRequest(sales, "estimate", { designerId: target.id, expectedSourceRevision: view.sourceRevision, expectedAssignmentVersion: view.assignmentVersion, idempotencyKey: key });
}
async function assign(target = designer) {
  const entry = await request(target);
  await service.decideRequest(target, entry.id, { expectedVersion: entry.version, decision: "accept", idempotencyKey: "accept" });
}
function lineCommand(view: Awaited<ReturnType<typeof service.workspace>>, key: string, lineId = "line") {
  const line = view.lines.find(row => row.lineId === lineId)!;
  return { expectedAssignmentVersion: view.assignmentVersion, expectedSourceFingerprint: line.sourceFingerprint,
    expectedLineVersion: line.version, idempotencyKey: key };
}
async function approve(baseCostPaise = 10001, lineId = "line") {
  const view = await service.workspace(designer, "estimate");
  const drafted = await service.saveDraft(designer, "estimate", lineId, { ...lineCommand(view, `draft-${lineId}-${baseCostPaise}`, lineId), costs: { kind: "unit", baseCostPaise } });
  return service.decideCost(designer, "estimate", lineId, { ...lineCommand(drafted, `approve-${lineId}-${baseCostPaise}`, lineId), decision: "approve" });
}

function publicationHarness(afterGenerate?: () => Promise<void>) {
  const stored = new Map<string, Buffer>();
  const generate = vi.fn(async () => { await afterGenerate?.(); return { filename: "synthetic.pdf", bytes: Buffer.from("%PDF-1.7 synthetic costing test") }; });
  const deleteQuietly = vi.fn(async (reference: string) => { stored.delete(reference); });
  const storage = { async savePdfSnapshot({ bytes, filename }: { bytes: Buffer; filename: string }) {
    const storageReference = `synthetic-${stored.size}`; stored.set(storageReference, bytes);
    return { storageReference, filename, mimeType: "application/pdf", byteSize: bytes.length, sha256: sha256Hex(bytes) };
  }, deleteQuietly };
  const service = createEstimatePublicationService({ pdf: { generate }, storage: storage as any,
    reviews: { resolveReviewAssignee: async () => ({ assignedAdminId: admin.id, source: "fallback" }), currentSummaryForEstimate: async () => null } as any,
    audit, deliverInitial: async () => { throw new Error("Synthetic mail disabled"); } });
  return { service, generate, stored, deleteQuietly };
}

describe("Custom item costing before Client publication", () => {
  it.each(["sub_vendor", "pmc"] as const)("versions the changed impact formula while preserving %s fingerprint compatibility", async mode => {
    const source = await fixture(mode);
    const estimate = (await EstimateModel.findById("estimate").lean())!;
    const digest = vi.spyOn(customCostDomain, "customCostDigest");
    const context = await customCostPricingContext("estimate", estimate.lineItems[0], source);
    const inputs = digest.mock.calls.find(([value]) => typeof value === "object" && value !== null && "lowQuantityFormula" in value)![0] as Record<string, unknown>;
    digest.mockRestore();
    const priorFingerprint = customCostDomain.customCostDigest({ ...inputs, lowQuantityFormula: mode === "pmc" ? "selling_impact_v1" : "base_impact_v2" });
    if (mode === "pmc") expect(context.fingerprint).toBe(priorFingerprint);
    else expect(context.fingerprint).not.toBe(priorFingerprint);
    expect(inputs.lowQuantityFormula).toBe(mode === "pmc" ? "selling_impact_v1" : "configuration_margin_v3");
  });

  it("persists and publishes gross margin on impact-adjusted base cost", async () => {
    await fixture();
    await Section.collection.updateOne({ _id: "advanced" as never }, { $set: { "payload.subVendorMarginBps": 1500 } });
    await EstimateModel.updateOne({ _id: "estimate" }, { $set: { "lineItems.0.quantity": 1 } });
    await assign(); await approve(20000);
    const estimate = (await EstimateModel.findById("estimate").lean())!;
    expect(estimate).toMatchObject({ subtotalPaise: 25882, gstPaise: 4659, totalPaise: 30500,
      lineItems: [{ ratePaise: 23529, amountPaise: 25882 }] });
    const harness = publicationHarness();
    await harness.service.publishEstimateToClient({ estimateId: "estimate", leadId: "lead", actorId: sales.id,
      expectedEstimateVersion: estimate.version, expectedStatus: "draft" });
    const round = (await EstimateClientReviewRoundModel.findOne({ estimateId: "estimate" }).lean())!;
    expect(round.estimateSnapshot).toMatchObject({ subtotalPaise: 25882, gstPaise: 4659, totalPaise: 30500,
      lineItems: [{ amountPaise: 25882 }] });
  });

  it.each([["selling_impact_v1", 41254], ["base_impact_v2", 40504]] as const)("rejects prior %s approval as current while retaining its immutable history and snapshot", async (oldFormula, historicalAmountPaise) => {
    const source = await fixture(); await assign(); await approve();
    const estimate = (await EstimateModel.findById("estimate").lean())!;
    const digest = vi.spyOn(customCostDomain, "customCostDigest");
    await customCostPricingContext("estimate", estimate.lineItems[0], source);
    const inputs = digest.mock.calls.find(([value]) => typeof value === "object" && value !== null && "lowQuantityFormula" in value)![0] as Record<string, unknown>;
    digest.mockRestore();
    const oldFingerprint = customCostDomain.customCostDigest({ ...inputs, lowQuantityFormula: oldFormula });
    await EstimateCustomCostDecisionModel.collection.updateOne({ _id: estimate.lineItems[0].customCostApproval.decisionId },
      { $set: { sourceFingerprint: oldFingerprint, "selling.amountPaise": historicalAmountPaise, "selling.amount": historicalAmountPaise / 100 } });
    await EstimateModel.updateOne({ _id: "estimate" }, { $set: {
      "lineItems.0.customCostApproval.sourceFingerprint": oldFingerprint, "lineItems.0.amountPaise": historicalAmountPaise, "lineItems.0.amount": historicalAmountPaise / 100
    } });
    const historical = (await EstimateModel.findById("estimate").lean())!;
    const decisionBefore = await EstimateCustomCostDecisionModel.findOne({ action: "approved" }).lean();
    const snapshot = toEstimateSnapshot(historical as any, { clientName: "Synthetic", projectName: "Synthetic", location: "Pune" } as any);
    expect(snapshot.lineItems[0]).toMatchObject({ amountPaise: historicalAmountPaise, customCostApproval: { sourceFingerprint: oldFingerprint } });
    expect((await service.history(designer)).items[0]!.latestDecision).toMatchObject({ selling: { amountPaise: historicalAmountPaise } });
    await expect(assertEstimateCustomCostingReady(historical)).rejects.toMatchObject({ code: "CUSTOM_COST_APPROVAL_REQUIRED" });
    const normalized = await normalizeCustomCostLine("estimate", historical.lineItems[0], historical.lineItems[0], source);
    expect(normalized.amountPaise).toBeNull();
    const harness = publicationHarness();
    await expect(harness.service.publishEstimateToClient({ estimateId: "estimate", leadId: "lead", actorId: sales.id,
      expectedEstimateVersion: historical.version, expectedStatus: "draft" })).rejects.toMatchObject({ code: "CUSTOM_COST_APPROVAL_REQUIRED" });
    expect(harness.generate).not.toHaveBeenCalled();
    expect(await EstimateClientReviewRoundModel.countDocuments()).toBe(0);
    expect(await EstimateCustomCostDecisionModel.findOne({ action: "approved" }).lean()).toEqual(decisionBefore);
    expect((await EstimateModel.findById("estimate").lean())!.lineItems[0].amountPaise).toBe(historicalAmountPaise);
  });
  it("requests before Client approval, keeps preview private and grants no project Design assignment", async () => {
    await fixture();
    await expect(service.workspace(outsider, "estimate")).rejects.toMatchObject({ status: 404 });
    const entry = await request();
    const inbox = await service.inbox(designer);
    expect(inbox.items[0]).toMatchObject({ id: entry.id, canDecide: true, canOpenWorkspace: false, scopeSummary: { itemCount: 1, roomCount: 1 } });
    expect(inbox.items[0]).toMatchObject({
      projectLocation: "Pune", preferredLanguage: "hindi",
      projectDuration: { status: "unavailable", workdays: null },
      mainLines: [{ name: "Custom cabinet", quantity: 3 }]
    });
    expect((await service.inbox(second)).items).toEqual([]);
    expect(JSON.stringify(inbox)).not.toMatch(/clientEmail|baseCost|lineItems|password/u);
    await expect(service.workspace(designer, "estimate")).rejects.toMatchObject({ status: 404 });
    await expect(service.decideRequest(admin, entry.id, { expectedVersion: 1, decision: "accept", idempotencyKey: "bad" })).rejects.toMatchObject({ status: 403 });
    await service.decideRequest(designer, entry.id, { expectedVersion: 1, decision: "accept", idempotencyKey: "yes" });
    expect((await service.inbox(designer)).items[0]).toMatchObject({ canOpenWorkspace: true, status: "accepted" });
    expect(await ProjectModel.countDocuments()).toBe(0);
    expect(await EstimateModel.findById("estimate").lean()).toMatchObject({ status: "draft", projectId: null });
  });

  it("reads saved costing details after the accepted estimate gains a project link", async () => {
    await fixture();
    const entry = await request();
    await service.decideRequest(designer, entry.id, { expectedVersion: entry.version, decision: "accept", idempotencyKey: "accept" });
    const estimate = (await EstimateModel.findById("estimate").lean())!;
    await ProjectModel.collection.insertOne({ _id: "linked-project" as never, name: "Linked residence", location: " " });
    await LeadModel.updateOne({ _id: "lead" }, { $set: { projectId: "linked-project", location: "Bengaluru", preferredLanguage: "kannada" } });
    await EstimateModel.updateOne({ _id: "estimate" }, {
      $set: { projectId: "linked-project" },
      $push: { lineItems: { ...estimate.lineItems[0], id: "other-room", roomId: "other-room",
        mainLineName: null, customizationType: "standard", quantity: 5, amountPaise: 100_000 } }
    });

    const details = {
      canOpenWorkspace: true, projectLocation: "Bengaluru", preferredLanguage: "kannada",
      projectDuration: { status: "tentative", workdays: 17 },
      mainLines: [{ name: "Custom cabinet", quantity: 3 }, { name: "Custom cabinet", quantity: 5 }]
    };
    expect((await service.inbox(designer)).items[0]).toMatchObject(details);
    expect((await service.inbox(second)).items).toEqual([]);

    await EstimateCustomCostRequestModel.collection.updateOne({ _id: entry.id as never }, { $set: { projectId: "linked-project" } });
    expect((await service.inbox(designer)).items[0]).toMatchObject(details);
    await EstimateCustomCostRequestModel.collection.updateOne({ _id: entry.id as never }, { $set: { projectId: "different-project" } });
    const mismatched = (await service.inbox(designer, { status: "accepted" })).items[0];
    expect(mismatched).not.toHaveProperty("mainLines");
    expect(mismatched).not.toHaveProperty("projectDuration");

    await EstimateCustomCostRequestModel.collection.updateOne({ _id: entry.id as never }, { $set: { projectId: null } });
    await EstimateCustomCostingModel.updateOne({ _id: "estimate" }, { $set: { requestId: "replacement-request" } });
    const stale = (await service.inbox(designer, { status: "accepted" })).items[0];
    expect(stale).toMatchObject({ canOpenWorkspace: false });
    expect(stale).not.toHaveProperty("mainLines");
  });

  it("explains an unavailable Custom source and rejects new Designer costing requests", async () => {
    await fixture();
    const available = await service.suggestions(sales, "estimate");
    expect(available.canRequest).toBe(true);
    await MainLine.collection.updateOne({ _id: "main" as never }, { $set: { status: "archived" } });
    const unavailable = await service.suggestions(sales, "estimate");
    expect(unavailable).toMatchObject({ canRequest: false, blockedReason: expect.stringContaining("Restore current Configuration") });
    expect((await service.workspace(sales, "estimate")).canRequestDesigner).toBe(false);
    await expect(service.createRequest(sales, "estimate", {
      designerId: designer.id, expectedSourceRevision: available.sourceRevision,
      expectedAssignmentVersion: available.assignmentVersion, idempotencyKey: "unavailable"
    })).rejects.toMatchObject({ status: 409, message: expect.stringContaining("Restore current Configuration") });
    expect(await EstimateCustomCostRequestModel.countDocuments()).toBe(0);
  });

  it("applies configured maximum profit to the base cost in paise, requires explicit approval and hides private input", async () => {
    const source = await fixture(); await assign();
    const approved = await approve();
    expect(approved).toMatchObject({ requiredCount: 1, approvedCount: 1, readyToSend: true });
    expect(approved.lines[0]).toMatchObject({ state: "approved", unitRatePaise: 13335, amountPaise: 44004, draft: { kind: "unit", baseCostPaise: 10001 } });
    const saved = await EstimateModel.findById("estimate").lean();
    expect(saved).toMatchObject({ subtotalPaise: 44004, gstPaise: 7921, totalPaise: 51900, isIncomplete: false });
    await expect(assertEstimateCustomCostingReady(saved!)).resolves.toBeUndefined();
    expect((await service.workspace(sales, "estimate")).lines[0]!.draft).toBeNull();
    expect(JSON.stringify(saved)).not.toMatch(/baseCostPaise|laborCostPaise|materialCostPaise/u);
    expect(JSON.stringify(await AuditEventModel.find().lean())).not.toMatch(/baseCostPaise/u);
    expect((await Section.findById("advanced").lean())!.payload.modeCalculations.sub_vendor.baseRatePaise).toBe(5000);
    const normalized = await normalizeCustomCostLine("estimate", { ...saved!.lineItems[0], roomName: "Renamed kitchen" }, saved!.lineItems[0], source);
    expect(normalized).toMatchObject({ rateSource: "designer_approved", amountPaise: 44004 });
    const changed = await normalizeCustomCostLine("estimate", { ...saved!.lineItems[0], quantity: 4 }, saved!.lineItems[0], source);
    expect(changed).toMatchObject({ rateSource: "configuration", amountPaise: null });
    expect(changed.customCostApproval).toBeUndefined();
    const copy = await normalizeCustomCostLine("other-estimate", { ...saved!.lineItems[0] }, saved!.lineItems[0], source);
    expect(copy.amountPaise).toBeNull();
  });

  it("saves and approves a newly entered price atomically, with ownership, source and retry checks", async () => {
    await fixture();
    await assign();
    const active = (await Revision.collection.findOne({ _id: "revision" }))!;
    await Revision.collection.insertOne({ ...active, _id: "material-draft", category: "material", status: "draft" } as never);
    const workSections = await Section.collection.find({ revisionId: "revision" }).toArray();
    await Section.collection.insertMany(workSections.map(section => ({ ...section, _id: `material-${section._id}`, revisionId: "material-draft" })) as never[]);
    await MainLine.updateOne({ _id: "main" }, { $set: { draftRevisionId: "material-draft" } });
    const before = await service.workspace(designer, "estimate");
    expect(before.lines[0]?.canSave).toBe(true);
    const command = { ...lineCommand(before, "save-price"), decision: "approve" as const,
      costs: { kind: "unit" as const, baseCostPaise: 10001 }, note: "  Confirmed with supplier.  " };

    await expect(service.decideCost(second, "estimate", "line", command)).rejects.toMatchObject({ status: 404 });
    await expect(service.decideCost(designer, "estimate", "line", { ...command, expectedSourceFingerprint: "0".repeat(64) }))
      .rejects.toMatchObject({ status: 409 });
    await expect(service.decideCost(designer, "estimate", "line", { ...command, costs: { ...command.costs, baseCostPaise: 0 } }))
      .rejects.toMatchObject({ message: expect.stringContaining("positive base cost") });
    expect(await EstimateCustomCostDecisionModel.countDocuments()).toBe(0);
    expect(await EstimateModel.findById("estimate").lean()).toMatchObject({
      version: before.estimateVersion, subtotalPaise: 0, lineItems: [{ amountPaise: null }]
    });

    const approved = await service.decideCost(designer, "estimate", "line", command);
    expect(approved).toMatchObject({ approvedCount: 1, readyToSend: true, estimateVersion: before.estimateVersion + 1,
      lines: [{ state: "approved", version: 1, amountPaise: 44004, latestDecision: { action: "approved" } }] });
    expect(await EstimateModel.findById("estimate").lean()).toMatchObject({
      subtotalPaise: 44004, gstPaise: 7921, totalPaise: 51900, isIncomplete: false,
      lineItems: [{ rateSource: "designer_approved", amountPaise: 44004 }]
    });
    expect(await EstimateCustomCostDecisionModel.find().lean()).toMatchObject([{ action: "approved", costs: command.costs, note: "Confirmed with supplier." }]);
    expect(await service.decideCost(designer, "estimate", "line", command)).toMatchObject({ estimateVersion: approved.estimateVersion });
    await expect(service.decideCost(designer, "estimate", "line", { ...command, costs: { ...command.costs, baseCostPaise: 20000 } }))
      .rejects.toMatchObject({ status: 409 });
    expect(await EstimateCustomCostDecisionModel.countDocuments()).toBe(1);
  });

  it("saves quantity and price together, reprices across the PMC low-quantity threshold, and replays safely", async () => {
    await fixture("pmc");
    await EstimateModel.updateOne({ _id: "estimate" }, { $set: { "lineItems.0.quantity": 2 } });
    await assign();
    const before = await service.workspace(designer, "estimate");
    expect(before.lines[0]).toMatchObject({ canEditQuantity: true, quantity: 2, quantityDecimalScale: 0 });
    const command = { ...lineCommand(before, "save-quantity"), decision: "approve" as const,
      costs: { kind: "unit" as const, baseCostPaise: 10000 }, quantity: 4 };

    for (const quantity of [0, 4.5, Number.MAX_SAFE_INTEGER + 1]) {
      await expect(service.decideCost(designer, "estimate", "line", { ...command, quantity }))
        .rejects.toMatchObject({ code: "ESTIMATE_QUANTITY_INVALID" });
    }
    expect(await EstimateCustomCostDecisionModel.countDocuments()).toBe(0);
    expect(await EstimateModel.findById("estimate").lean()).toMatchObject({ version: before.estimateVersion, lineItems: [{ quantity: 2 }] });

    const approved = await service.decideCost(designer, "estimate", "line", command);
    const saved = (await EstimateModel.findById("estimate").lean())!;
    expect(approved).toMatchObject({ readyToSend: true, lines: [{ state: "approved", quantity: 4, canEditQuantity: false }] });
    expect(approved.lines[0]?.sourceFingerprint).not.toBe(before.lines[0]?.sourceFingerprint);
    expect(saved).toMatchObject({ subtotalPaise: 8000, gstPaise: 1440, totalPaise: 9400,
      lineItems: [{ quantity: 4, amountPaise: 8000, pmcPaymentSplit: { vendorAmountPaise: 40000 },
        customCostApproval: { sourceFingerprint: approved.lines[0]?.sourceFingerprint } }] });
    expect(await EstimateCustomCostDecisionModel.find().lean()).toMatchObject([
      { action: "approved", sourceFingerprint: approved.lines[0]?.sourceFingerprint, context: { quantity: 4 } }
    ]);
    expect(await service.decideCost(designer, "estimate", "line", command)).toMatchObject({ estimateVersion: approved.estimateVersion });
    await expect(service.decideCost(designer, "estimate", "line", { ...command, quantity: 5 })).rejects.toMatchObject({ status: 409 });
    await expect(assertEstimateCustomCostingReady(saved)).resolves.toBeUndefined();
  });

  it("preserves measurement-derived quantity and still accepts price without a quantity edit", async () => {
    await fixture();
    await Uom.collection.updateOne({ _id: "unit" }, { $set: { code: "SQFT", name: "sq ft" } });
    await Section.collection.updateOne({ _id: "overview" }, { $set: { "payload.dimensionsMandatory": true } });
    const source = (await resolveEstimatorCatalogueLines(["main"])).get("main")!;
    await EstimateModel.updateOne({ _id: "estimate" }, { $set: {
      "lineItems.0.dimensionsMandatory": true, "lineItems.0.dimensionRule": source.line.dimensionRule,
      "lineItems.0.dimensions": { length: "3", width: "1", height: "1" }
    } });
    await assign();
    const before = await service.workspace(designer, "estimate");
    expect(before.lines[0]).toMatchObject({ canSave: true, canEditQuantity: false, quantity: 3,
      quantityEditBlocker: expect.stringContaining("calculated from measurements") });
    const command = { ...lineCommand(before, "save-measured-cost"), decision: "approve" as const,
      costs: { kind: "unit" as const, baseCostPaise: 10000 } };
    await expect(service.decideCost(designer, "estimate", "line", { ...command, quantity: 4 }))
      .rejects.toMatchObject({ status: 409, message: expect.stringContaining("calculated from measurements") });
    expect(await service.decideCost(designer, "estimate", "line", command)).toMatchObject({
      readyToSend: true, lines: [{ quantity: 3, state: "approved" }]
    });
  });

  it("reconciles Custom PMC vendor and Lisno amounts without changing the configured base", async () => {
    await fixture("pmc"); await assign(); await approve();
    const saved = await EstimateModel.findById("estimate").lean();
    expect(saved!.lineItems[0]).toMatchObject({ ratePaise: 2200, amountPaise: 6601, pmcPaymentSplit: { version: 2, vendorAmountPaise: 33003, vendorPayablePaise: 33003, lisnoAmountPaise: 6601, estimatedValuePaise: 39604 } });
    expect(estimatePmcPaymentsAreValid(saved as any, { requirePmcSplit: true })).toBe(true);
    await expect(assertEstimateCustomCostingReady(saved!)).resolves.toBeUndefined();
    expect((await service.history(designer)).items[0]!.latestDecision).toMatchObject({ context: { pricingMode: "pmc", quantity: 3 },
      costs: { kind: "unit", baseCostPaise: 10001 }, selling: { ratePaise: 11001, amountPaise: 33003, pmcMarginAmountPaise: 6601, components: [] } });
    // A completed review is read-only. A real quantity revision requires fresh costing.
    await EstimateModel.updateOne({ _id: "estimate" }, { $set: { "lineItems.0.quantity": 4 }, $inc: { version: 1 } });
    const view = await service.workspace(designer, "estimate");
    await service.saveDraft(designer, "estimate", "line", { ...lineCommand(view, "revise-pmc"), costs: { kind: "unit", baseCostPaise: 12000 } });
    const pending = await EstimateModel.findById("estimate").lean();
    expect(pending!.isIncomplete).toBe(true);
    expect(pending!.pmcPaymentSummary).toBeUndefined();
    expect(pending!.lineItems[0]!.pmcPaymentSplit).toBeUndefined();
  });

  it("serializes competing requests and approvals, supports exact retry and rejects changed keys", async () => {
    await fixture();
    const first = await request(designer, "first"), other = await request(second, "second");
    const choices = await Promise.allSettled([[designer, first], [second, other]].map(([who, entry]: any) => service.decideRequest(who, entry.id, { expectedVersion: 1, decision: "accept", idempotencyKey: "choice" })));
    expect(choices.filter(row => row.status === "fulfilled")).toHaveLength(1);
    const state = await EstimateCustomCostingModel.findById("estimate").lean();
    const winner = state!.designerId === designer.id ? designer : second;
    let view = await service.workspace(winner, "estimate");
    const draft = { ...lineCommand(view, "draft"), costs: { kind: "unit" as const, baseCostPaise: 10001 } };
    view = await service.saveDraft(winner, "estimate", "line", draft);
    await service.saveDraft(winner, "estimate", "line", draft);
    await expect(service.saveDraft(winner, "estimate", "line", { ...draft, costs: { kind: "unit", baseCostPaise: 9000 } })).rejects.toMatchObject({ status: 409 });
    const decision = { ...lineCommand(view, "approve"), decision: "approve" as const };
    await Promise.all([service.decideCost(winner, "estimate", "line", decision), service.decideCost(winner, "estimate", "line", decision)]);
    expect(await EstimateCustomCostDecisionModel.countDocuments({ action: "approved" })).toBe(1);
    expect(await EstimateCustomCostDecisionModel.countDocuments({ action: "draft_saved" })).toBe(1);
  });

  it("isolates unequal project costs and assignments even when their line IDs are identical", async () => {
    await fixture();
    const original = (await EstimateModel.findById("estimate").lean())!;
    await ProjectModel.collection.insertMany([
      { _id: "project-one" as never, name: "First residence", status: "estimation" },
      { _id: "project-two" as never, name: "Second residence", status: "estimation" }
    ]);
    await EstimateModel.updateOne({ _id: "estimate" }, { $set: { projectId: "project-one" } });
    await LeadModel.updateOne({ _id: "lead" }, { $set: { projectId: "project-one" } });
    await LeadModel.collection.insertOne({ _id: "lead-two" as never, ownerId: outsider.id, projectId: "project-two", projectName: "Second residence", location: "Chennai" });
    await EstimateModel.collection.insertOne({ ...original, _id: "estimate-two", leadId: "lead-two", projectId: "project-two", ownerId: outsider.id,
      lineItems: [{ ...original.lineItems[0], quantity: 5 }] } as never);
    await assign(); await approve();
    let other = await service.workspace(outsider, "estimate-two");
    const invitation = await service.createRequest(outsider, "estimate-two", { designerId: second.id, expectedSourceRevision: other.sourceRevision,
      expectedAssignmentVersion: other.assignmentVersion, idempotencyKey: "other-project" });
    await service.decideRequest(second, invitation.id, { expectedVersion: invitation.version, decision: "accept", idempotencyKey: "other-accept" });
    other = await service.workspace(second, "estimate-two");
    other = await service.saveDraft(second, "estimate-two", "line", { ...lineCommand(other, "other-draft"), costs: { kind: "unit", baseCostPaise: 20000 } });
    await service.decideCost(second, "estimate-two", "line", { ...lineCommand(other, "other-approve"), decision: "approve" });
    const first = (await EstimateModel.findById("estimate").lean())!, next = (await EstimateModel.findById("estimate-two").lean())!;
    expect(first.subtotalPaise).toBe(44004); expect(next.subtotalPaise).toBe(133333);
    expect(first.lineItems[0].customCostApproval!.decisionId).not.toBe(next.lineItems[0].customCostApproval!.decisionId);
    await expect(assertEstimateCustomCostingReady(first)).resolves.toBeUndefined();
    await expect(assertEstimateCustomCostingReady(next)).resolves.toBeUndefined();
    await expect(service.workspace(sales, "estimate-two")).rejects.toMatchObject({ status: 404 });
    await expect(service.workspace(designer, "estimate-two")).rejects.toMatchObject({ status: 404 });
    await expect(service.workspace(second, "estimate")).rejects.toMatchObject({ status: 404 });
    expect((await service.workspace(outsider, "estimate-two")).lines[0]!.draft).toBeNull();
    const firstHistory = await service.history(designer), secondHistory = await service.history(second);
    expect(firstHistory.items).toHaveLength(1); expect(secondHistory.items).toHaveLength(1);
    expect(firstHistory.items[0]).toMatchObject({ estimateId: "estimate", lineId: "line", latestDecision: { context: { projectName: "First residence", quantity: 3 }, selling: { amountPaise: 44004 } } });
    expect(secondHistory.items[0]).toMatchObject({ estimateId: "estimate-two", lineId: "line", latestDecision: { context: { projectName: "Second residence", quantity: 5 }, selling: { amountPaise: 133333 } } });
  });

  it("retains immutable approvals after reassignment but denies old or inactive assignees", async () => {
    await fixture(); await assign(); await approve();
    const old = await service.workspace(designer, "estimate");
    const replacement = await request(second, "replacement");
    await service.decideRequest(second, replacement.id, { expectedVersion: 1, decision: "accept", idempotencyKey: "replacement-accept" });
    await expect(service.saveDraft(designer, "estimate", "line", { ...lineCommand(old, "old"), costs: { kind: "unit", baseCostPaise: 9000 } })).rejects.toMatchObject({ status: 404 });
    await expect(assertEstimateCustomCostingReady((await EstimateModel.findById("estimate").lean())!)).resolves.toBeUndefined();
    const current = await service.workspace(second, "estimate");
    await UserModel.updateOne({ _id: second.id }, { $set: { active: false } });
    await expect(service.decideCost(second, "estimate", "line", { ...lineCommand(current, "inactive"), decision: "approve" })).rejects.toMatchObject({ status: 403 });
    expect(await EstimateCustomCostDecisionModel.countDocuments({ action: "approved" })).toBe(1);
  });

  it("blocks missing approval before PDF generation and rechecks changed policy on publication", async () => {
    await fixture();
    const generate = vi.fn(), savePdfSnapshot = vi.fn();
    const publish = createEstimatePublicationService({ pdf: { generate }, storage: { savePdfSnapshot } as any, reviews: {} as any, audit, deliverInitial: vi.fn() });
    await expect(publish.publishEstimateToClient({ estimateId: "estimate", leadId: "lead", actorId: sales.id, expectedEstimateVersion: 1, expectedStatus: "draft" })).rejects.toMatchObject({ status: 409 });
    expect(generate).not.toHaveBeenCalled(); expect(savePdfSnapshot).not.toHaveBeenCalled();
    await assign(); await approve();
    const before = await EstimateModel.findById("estimate").lean();
    await Section.collection.updateOne({ _id: "advanced" as never }, { $set: { "payload.subVendorMarginBps": 3000 } });
    await expect(assertEstimateCustomCostingReady(before!)).rejects.toMatchObject({ code: "CUSTOM_COST_APPROVAL_REQUIRED" });
    expect((await service.workspace(designer, "estimate")).lines[0]!.state).toBe("stale");
    await expect(readSavedQuotationPdf(sales, null, "estimate", before!.version, { generate })).rejects.toMatchObject({ status: 409 });
    expect(generate).not.toHaveBeenCalled();
  });

  it("invalidates only changed occurrences and preserves source identity across different projects", async () => {
    const source = await fixture();
    const existing = await EstimateModel.findById("estimate").lean();
    const otherLine = { ...existing!.lineItems[0], id: "line-two", roomId: "room-two", roomName: "Bedroom", quantity: 7 };
    await EstimateModel.updateOne({ _id: "estimate" }, { $push: { lineItems: otherLine } });
    await assign(); await approve(10001); await approve(23003, "line-two");
    const saved = await EstimateModel.findById("estimate").lean();
    expect(saved!.lineItems.map((line: any) => line.amountPaise)).toEqual([44004, 214695]);
    const first = await normalizeCustomCostLine("estimate", { ...saved!.lineItems[0], quantity: 4 }, saved!.lineItems[0], source);
    const secondLine = await normalizeCustomCostLine("estimate", saved!.lineItems[1], saved!.lineItems[1], source);
    expect(first.amountPaise).toBeNull(); expect(secondLine.amountPaise).toBe(214695);
    const snapshot = toEstimateSnapshot(saved as any, { clientName: "Synthetic", projectName: "Synthetic", location: "Pune" } as any);
    expect(snapshot.lineItems[0]!.customCostApproval).toEqual(saved!.lineItems[0].customCostApproval);
    expect(JSON.stringify(snapshot)).not.toMatch(/baseCostPaise|laborCostPaise|materialCostPaise/u);
  });

  it("uses separately rounded In-house labour and material costs and keeps component evidence valid", async () => {
    await fixture();
    const component = { id: "component", basketId: "basket", subBasketId: "sub", inclusions: [], exclusions: [],
      labor: { baseRatePaise: 500, lowQuantityLimit: "0", impactBps: 0, minimumMarkupBps: 1000, startingMarkupBps: 2000 },
      material: { baseRatePaise: 600, lowQuantityLimit: "3", impactBps: 1000, minimumMarkupBps: 1000, startingMarkupBps: 2500 } };
    await Section.collection.updateOne({ _id: "advanced" as never }, { $set: { "payload.inHouseComponents": [component] } });
    await EstimateModel.updateOne({ _id: "estimate" }, { $set: { "lineItems.0.pricingMode": "in_house", "lineItems.0.selectedInHouseComponentIds": ["component"] } });
    await assign();
    const before = await service.workspace(designer, "estimate");
    expect(before.lines[0]!.components).toHaveLength(1);
    const approved = await service.decideCost(designer, "estimate", "line", { ...lineCommand(before, "inhouse-approve"), decision: "approve",
      costs: { kind: "components", components: [{ componentId: "component", laborCostPaise: 101, materialCostPaise: 301 }] } });
    // Labour: round(101*3/.8)=379; material: round(round(301*1.1)*3/.75)=1324.
    expect(approved.lines[0]).toMatchObject({ amountPaise: 1703, unitRatePaise: null, state: "approved" });
    const saved = (await EstimateModel.findById("estimate").lean())!;
    expect(saved.lineItems[0].componentPricing.components[0]).toMatchObject({ laborSellingPaise: 379, materialSellingPaise: 1324 });
    expect((await service.history(designer)).items[0]!.latestDecision).toMatchObject({ context: { pricingMode: "in_house", components: [{ id: "component", name: "Works" }] },
      costs: { kind: "components", components: [{ componentId: "component", laborCostPaise: 101, materialCostPaise: 301 }] },
      selling: { ratePaise: null, amountPaise: 1703, pmcMarginAmountPaise: null,
        components: [{ id: "component", name: "Works", laborSellingPaise: 379, materialSellingPaise: 1324, totalPaise: 1703 }] } });
    await expect(assertEstimateCustomCostingReady(saved)).resolves.toBeUndefined();
    expect(JSON.stringify(toEstimateSnapshot(saved as any, { clientName: "Synthetic", projectName: "Synthetic", location: "Pune" } as any))).not.toMatch(/laborCostPaise|materialCostPaise/u);
    const harness = publicationHarness();
    const published = await harness.service.publishEstimateToClient({ estimateId: "estimate", leadId: "lead", actorId: sales.id,
      expectedEstimateVersion: saved.version, expectedStatus: "draft" });
    expect(published.estimate.status).toBe("sent_to_client");
    const round = (await EstimateClientReviewRoundModel.findOne({ estimateId: "estimate" }).lean())!;
    expect(parseClientQuotationSource(round.estimateSnapshot)).not.toBeNull();
    expect(round.estimateSnapshot.lineItems[0]).toMatchObject({ customizationType: "custom", rateSource: "designer_approved", amountPaise: 1703 });
  });

  it("rejects new costing on completed projects and never publishes a concurrently changed source", async () => {
    await fixture(); await assign();
    let view = await service.workspace(designer, "estimate");
    view = await service.saveDraft(designer, "estimate", "line", { ...lineCommand(view, "draft-race"), costs: { kind: "unit", baseCostPaise: 10001 } });
    const [decision] = await Promise.allSettled([
      service.decideCost(designer, "estimate", "line", { ...lineCommand(view, "approve-race"), decision: "approve" }),
      EstimateModel.updateOne({ _id: "estimate" }, { $set: { "lineItems.0.quantity": 4 }, $inc: { version: 1 } })
    ]);
    if (decision.status === "rejected") expect(decision.reason).toMatchObject({ status: 409 });
    await expect(assertEstimateCustomCostingReady((await EstimateModel.findById("estimate").lean())!)).rejects.toMatchObject({ status: 409 });
    await ProjectModel.collection.insertOne({ _id: "completed" as never, name: "Complete", status: "completed" });
    await EstimateModel.updateOne({ _id: "estimate" }, { $set: { projectId: "completed" } });
    await LeadModel.updateOne({ _id: "lead" }, { $set: { projectId: "completed" } });
    view = await service.workspace(designer, "estimate");
    expect(view.lines[0]!.canSave).toBe(false);
    await expect(service.saveDraft(designer, "estimate", "line", { ...lineCommand(view, "complete"), costs: { kind: "unit", baseCostPaise: 10001 } })).rejects.toMatchObject({ status: 409 });
  });

  it.each(["sub_vendor", "pmc"] as const)("publishes an approved %s Custom item with usable immutable selling provenance", async mode => {
    await fixture(mode); await assign(); await approve();
    const estimate = (await EstimateModel.findById("estimate").lean())!;
    const harness = publicationHarness();
    const result = await harness.service.publishEstimateToClient({ estimateId: "estimate", leadId: "lead", actorId: sales.id,
      expectedEstimateVersion: estimate.version, expectedStatus: "draft" });
    expect(result.estimate.status).toBe("sent_to_client");
    const round = (await EstimateClientReviewRoundModel.findOne({ estimateId: "estimate" }).select("+pdfStorageReference").lean())!;
    expect(round.estimateSnapshot.lineItems[0]).toMatchObject({ customizationType: "custom", rateSource: "designer_approved",
      customCostApproval: estimate.lineItems[0].customCostApproval });
    expect(parseClientQuotationSource(round.estimateSnapshot)).not.toBeNull();
    expect(JSON.stringify(round.estimateSnapshot)).not.toMatch(/baseCostPaise|laborCostPaise|materialCostPaise/u);
    const bytes = harness.stored.get(round.pdfStorageReference)!;
    await Section.collection.updateOne({ _id: "advanced" as never }, { $set: { "payload.subVendorMarginBps": 3000 } });
    expect(harness.stored.get(round.pdfStorageReference)).toEqual(bytes);
    expect(harness.generate).toHaveBeenCalledTimes(1);
    expect(await EstimateClientReviewRoundModel.countDocuments()).toBe(1);
  });

  it("rolls back publication and removes its stored artifact when scope changes after PDF preflight", async () => {
    await fixture(); await assign(); await approve();
    const estimate = (await EstimateModel.findById("estimate").lean())!;
    const harness = publicationHarness(async () => {
      await EstimateModel.updateOne({ _id: "estimate" }, { $set: { "lineItems.0.quantity": 4 }, $inc: { version: 1 } });
    });
    await expect(harness.service.publishEstimateToClient({ estimateId: "estimate", leadId: "lead", actorId: sales.id,
      expectedEstimateVersion: estimate.version, expectedStatus: "draft" })).rejects.toMatchObject({ status: 409 });
    expect(harness.generate).toHaveBeenCalledTimes(1); expect(harness.deleteQuietly).toHaveBeenCalledTimes(1);
    expect(harness.stored.size).toBe(0); expect(await EstimateClientReviewRoundModel.countDocuments()).toBe(0);
    expect((await EstimateModel.findById("estimate").lean())!.status).toBe("draft");
  });

  it("keeps a completed review read-only while exact successful retries remain idempotent", async () => {
    await fixture(); await assign();
    const initial = await service.workspace(designer, "estimate");
    const draftCommand = { ...lineCommand(initial, "locked-draft"), costs: { kind: "unit" as const, baseCostPaise: 10001 } };
    const draft = await service.saveDraft(designer, "estimate", "line", draftCommand);
    const approvalCommand = { ...lineCommand(draft, "locked-approval"), decision: "approve" as const };
    const approved = await service.decideCost(designer, "estimate", "line", approvalCommand);
    expect(approved.lines[0]).toMatchObject({ state: "approved", canSave: false, canApprove: false, canRequestChanges: false });
    const before = await EstimateModel.findById("estimate").lean();
    const beforeState = await EstimateCustomCostingModel.findById("estimate").lean();
    const beforeAudit = await AuditEventModel.countDocuments(), beforeDecisions = await EstimateCustomCostDecisionModel.countDocuments();
    await expect(service.saveDraft(designer, "estimate", "line", { ...lineCommand(approved, "fresh-save"), costs: { kind: "unit", baseCostPaise: 99999 } })).rejects.toMatchObject({ status: 409 });
    for (const decision of ["approve", "request_changes"] as const) {
      await expect(service.decideCost(designer, "estimate", "line", { ...lineCommand(approved, `fresh-${decision}`), decision, note: "Try again" })).rejects.toMatchObject({ status: 409 });
    }
    await service.saveDraft(designer, "estimate", "line", draftCommand);
    await service.decideCost(designer, "estimate", "line", approvalCommand);
    expect(await EstimateModel.findById("estimate").lean()).toEqual(before);
    expect(await EstimateCustomCostingModel.findById("estimate").lean()).toEqual(beforeState);
    expect(await AuditEventModel.countDocuments()).toBe(beforeAudit);
    expect(await EstimateCustomCostDecisionModel.countDocuments()).toBe(beforeDecisions);
    const replacement = await request(second, "closed-reassignment");
    await service.decideRequest(second, replacement.id, { expectedVersion: 1, decision: "accept", idempotencyKey: "closed-reassignment-accept" });
    const reassigned = await service.workspace(second, "estimate");
    expect(reassigned.lines[0]).toMatchObject({ state: "approved", canSave: false, canApprove: false, canRequestChanges: false });
    await expect(service.saveDraft(second, "estimate", "line", { ...lineCommand(reassigned, "after-reassign"), costs: { kind: "unit", baseCostPaise: 100 } })).rejects.toMatchObject({ status: 409 });
  });

  it("retains own historical evidence after rename, repricing, reassignment and removal without workspace access", async () => {
    await fixture(); await assign(); await approve();
    const original = await service.history(designer);
    expect(original.items).toHaveLength(1);
    expect(original.items[0]).toMatchObject({ estimateId: "estimate", lineId: "line", roomId: "room", mainLineId: "main",
      latestDecision: { action: "approved",
        context: { projectName: "Synthetic residence", itemName: "Custom cabinet", roomName: "Kitchen", quantity: 3, unit: "Nos", pricingMode: "sub_vendor", modeTier: "signature" },
        costs: { kind: "unit", baseCostPaise: 10001 }, selling: { ratePaise: 13335, amountPaise: 44004, pmcMarginAmountPaise: null } },
      revisions: [{ action: "approved" }] });
    expect(JSON.stringify(original)).not.toMatch(/idempotencyKey|payloadDigest|passwordHash|clientEmail|createIdempotencyKey/u);
    await LeadModel.updateOne({ _id: "lead" }, { $set: { projectName: "Later name" } });
    await MainLine.updateOne({ _id: "main" }, { $set: { name: "Different cabinet" } });
    await Section.collection.updateOne({ _id: "advanced" as never }, { $set: { "payload.subVendorMarginBps": 4000 } });
    await EstimateModel.updateOne({ _id: "estimate" }, { $set: { "lineItems.0.quantity": 9, "lineItems.0.roomName": "Later room" }, $inc: { version: 1 } });
    const replacement = await request(second, "history-reassign");
    await service.decideRequest(second, replacement.id, { expectedVersion: 1, decision: "accept", idempotencyKey: "history-accept" });
    await expect(service.workspace(designer, "estimate")).rejects.toMatchObject({ status: 404 });
    await EstimateModel.updateOne({ _id: "estimate" }, { $set: { lineItems: [] } });
    expect(await service.history(designer)).toEqual(original);
    expect((await service.history(second)).items).toEqual([]);
    for (const who of [sales, admin, outsider]) await expect(service.history(who)).rejects.toMatchObject({ status: 403 });
    await UserModel.updateOne({ _id: designer.id }, { $set: { active: false } });
    await expect(service.history(designer)).rejects.toMatchObject({ status: 403 });
  });

  it("recovers exact current labels for legacy decisions without changing old prices", async () => {
    await fixture(); await assign(); await approve();
    await EstimateCustomCostDecisionModel.collection.updateMany({ action: "approved" }, { $unset: { context: "" }, $set: { "selling.unrelatedSecret": "hidden" } });
    await LeadModel.updateOne({ _id: "lead" }, { $set: { projectName: "Not the old name" } });
    await EstimateModel.updateOne({ _id: "estimate" }, { $set: { "lineItems.0.quantity": 77 } });
    const history = await service.history(designer);
    expect(history.items).toHaveLength(1);
    expect(history.pagination).toMatchObject({ total: 1, hasMore: false });
    expect(history.items[0]).toMatchObject({ context: { projectName: "Synthetic residence", itemName: "Custom cabinet", roomName: "Kitchen",
      itemNameProvenance: "recovered_current", roomNameProvenance: "recovered_current", quantity: null, unit: null, pricingMode: null },
      latestDecision: { costs: { kind: "unit", baseCostPaise: 10001 }, selling: { ratePaise: 13335, amountPaise: 44004 } } });
    expect(JSON.stringify(history)).not.toContain("unrelatedSecret");
    const savedDecision = (await EstimateCustomCostDecisionModel.findOne({ action: "approved" }).lean())!;
    await EstimateCustomCostDecisionModel.collection.insertOne({ ...savedDecision, _id: "other-estimate-decision", estimateId: "other-estimate",
      idempotencyKey: "other-estimate-decision", occurredAt: new Date("2026-11-29T02:00:00Z") } as never);
    expect((await service.history(designer)).items.find(item => item.estimateId === "other-estimate")!.context).toBeNull();
    await EstimateCustomCostDecisionModel.deleteOne({ _id: "other-estimate-decision" });
    await EstimateCustomCostRequestModel.deleteMany({});
    expect((await service.history(designer)).items[0]!.context).toMatchObject({ itemName: "Custom cabinet", roomName: "Kitchen",
      itemNameProvenance: "recovered_current", roomNameProvenance: "recovered_current", projectName: null });
    await EstimateModel.updateOne({ _id: "estimate" }, { $set: { "lineItems.0.roomId": "different-room" } });
    expect((await service.history(designer)).items[0]!.context).toBeNull();
    await EstimateModel.updateOne({ _id: "estimate" }, { $set: { "lineItems.0.roomId": "room" } });
    const estimate = (await EstimateModel.findById("estimate").lean())!;
    await EstimateModel.collection.updateOne({ _id: "estimate" as never }, { $push: { lineItems: estimate.lineItems[0] } } as never);
    expect((await service.history(designer)).items[0]!.context).toBeNull();
    await EstimateModel.collection.updateOne({ _id: "estimate" as never }, { $pop: { lineItems: 1 } } as never);
    await EstimateModel.updateOne({ _id: "estimate" }, { $set: { "lineItems.0.mainLineId": "different-main" } });
    expect((await service.history(designer)).items[0]!.context).toBeNull();
  });

  it("groups immutable revisions by stable item identity and keeps repeated approvals inside the item", async () => {
    await fixture(); await assign(); await approve();
    const original = (await EstimateCustomCostDecisionModel.findOne({ action: "approved" }).lean())!;
    await EstimateCustomCostDecisionModel.updateOne({ _id: original._id }, { $set: { occurredAt: new Date("2026-11-29T01:05:34Z") } });
    const clone = (id: string, occurredAt: string, idempotencyKey: string) => ({ ...original, _id: id, occurredAt: new Date(occurredAt), idempotencyKey });
    await EstimateCustomCostDecisionModel.collection.insertMany([
      clone("repeated-35", "2026-11-29T01:05:35Z", "repeated-35"),
      clone("repeated-45", "2026-11-29T01:05:45Z", "repeated-45")
    ] as never);
    const grouped = await service.history(designer, { action: "approved", limit: 1 });
    expect(grouped.pagination).toEqual({ limit: 1, offset: 0, total: 1, hasMore: false });
    expect(grouped.items).toHaveLength(1);
    expect(grouped.items[0]!.revisions.map(revision => [revision.id, revision.repeatedApproval])).toEqual([
      ["repeated-45", true], ["repeated-35", true], [String(original._id), false]
    ]);
    expect(grouped.items[0]!.latestDecision).toEqual(grouped.items[0]!.revisions[0]);
    await EstimateCustomCostDecisionModel.collection.updateOne({ _id: "repeated-35" as never }, { $set: { sourceFingerprint: "b".repeat(64) } });
    expect((await service.history(designer, { action: "approved", limit: 1 })).items[0]!.latestDecision).toMatchObject({ id: "repeated-45", repeatedApproval: false });
    await EstimateCustomCostDecisionModel.collection.updateOne({ _id: "repeated-35" as never }, { $set: { sourceFingerprint: original.sourceFingerprint } });
    await EstimateCustomCostDecisionModel.collection.updateOne({ _id: "repeated-45" as never }, { $set: { "selling.amountPaise": 44005 } });
    expect((await service.history(designer, { action: "approved", limit: 1 })).items[0]!.latestDecision).toMatchObject({ id: "repeated-45", repeatedApproval: false });
    await EstimateCustomCostDecisionModel.collection.insertOne({ ...original, _id: "later-assignment", assignmentVersion: original.assignmentVersion + 1,
      occurredAt: new Date("2026-11-29T01:05:55Z"), idempotencyKey: "later-assignment" } as never);
    const acrossAssignments = await service.history(designer, { action: "approved" });
    expect(acrossAssignments.items).toHaveLength(1);
    expect(acrossAssignments.items[0]!.revisions).toHaveLength(4);
    expect(acrossAssignments.items[0]!.latestDecision).toMatchObject({ id: "later-assignment", repeatedApproval: false });
  });

  it("filters and paginates stable item groups by their latest decision", async () => {
    await fixture(); await assign(); await approve();
    const original = (await EstimateCustomCostDecisionModel.findOne({ action: "approved" }).lean())!;
    await EstimateCustomCostDecisionModel.updateOne({ _id: original._id }, { $set: { occurredAt: new Date("2026-11-29T01:05:34Z") } });
    await EstimateCustomCostDecisionModel.collection.insertOne({ ...original, _id: "second-line-change", lineId: "line-two", roomId: "room-two",
      action: "changes_requested", selling: null, note: "Revise second item", occurredAt: new Date("2026-11-29T01:05:45Z"), idempotencyKey: "second-line-change" } as never);
    const first = await service.history(designer, { limit: 1 });
    const secondPage = await service.history(designer, { limit: 1, offset: 1 });
    expect(first.pagination).toEqual({ limit: 1, offset: 0, total: 2, hasMore: true });
    expect(secondPage.pagination).toEqual({ limit: 1, offset: 1, total: 2, hasMore: false });
    expect(first.items[0]).toMatchObject({ lineId: "line-two", roomId: "room-two", latestDecision: { action: "changes_requested" } });
    expect(secondPage.items[0]).toMatchObject({ lineId: "line", roomId: "room", latestDecision: { action: "approved" } });
    expect(first.items[0]!.context?.itemName).toBe(secondPage.items[0]!.context?.itemName);
    const approved = await service.history(designer, { action: "approved" });
    const changes = await service.history(designer, { action: "changes_requested" });
    expect(approved.pagination.total).toBe(1); expect(approved.items[0]!.lineId).toBe("line");
    expect(changes.pagination.total).toBe(1); expect(changes.items[0]!.lineId).toBe("line-two");
  });

  it("orders equal-time item groups and revisions by stable decision ID", async () => {
    await fixture(); await assign(); await approve();
    const original = (await EstimateCustomCostDecisionModel.findOne({ action: "approved" }).lean())!;
    const at = new Date("2026-11-29T03:00:00Z");
    await EstimateCustomCostDecisionModel.updateOne({ _id: original._id }, { $set: { occurredAt: at } });
    await EstimateCustomCostDecisionModel.collection.insertMany([
      { ...original, _id: "aaa-same-item", occurredAt: at, idempotencyKey: "aaa-same-item" },
      { ...original, _id: "bbb-other-item", lineId: "line-two", roomId: "room-two", occurredAt: at, idempotencyKey: "bbb-other-item" }
    ] as never);
    const history = await service.history(designer);
    expect(history.pagination.total).toBe(2);
    expect(history.items.map(item => item.lineId)).toEqual(["line", "line-two"]);
    expect(history.items[0]!.revisions.map(revision => revision.id)).toEqual(["aaa-same-item", String(original._id)]);
    expect(history.items[0]!.latestDecision).toEqual(history.items[0]!.revisions[0]);
    expect(history.items[1]!.latestDecision.id).toBe("bbb-other-item");
  });

  it("closes a changes-requested round until revised scope or a new accepted assignment", async () => {
    await fixture(); await assign();
    let view = await service.workspace(designer, "estimate");
    const command = { ...lineCommand(view, "change-first"), decision: "request_changes" as const, note: "Confirm thickness" };
    view = await service.decideCost(designer, "estimate", "line", command);
    expect(view.lines[0]).toMatchObject({ state: "changes_requested", canSave: false, canApprove: false, canRequestChanges: false });
    expect((await service.inbox(designer)).pagination.total).toBe(0);
    await expect(service.saveDraft(designer, "estimate", "line", { ...lineCommand(view, "without-scope"), costs: { kind: "unit", baseCostPaise: 1234 } })).rejects.toMatchObject({ status: 409 });
    await service.decideCost(designer, "estimate", "line", command);
    await EstimateModel.updateOne({ _id: "estimate" }, { $set: { "lineItems.0.specification": "Confirmed thickness" }, $inc: { version: 1 } });
    view = await service.workspace(designer, "estimate");
    expect(view.lines[0]).toMatchObject({ state: "stale", canSave: true, canRequestChanges: true });
    expect((await service.inbox(designer)).pagination.total).toBe(1);
    view = await service.decideCost(designer, "estimate", "line", { ...lineCommand(view, "change-again"), decision: "request_changes", note: "Confirm edge" });
    const replacement = await request(second, "changes-reassign");
    await service.decideRequest(second, replacement.id, { expectedVersion: 1, decision: "accept", idempotencyKey: "changes-reassign-accept" });
    expect((await service.workspace(second, "estimate")).lines[0]!.canSave).toBe(true);
    const history = await service.history(designer, { action: "changes_requested", limit: 1 });
    expect(history.pagination).toMatchObject({ total: 1, hasMore: false });
    expect(history.items[0]!.latestDecision).toMatchObject({ action: "changes_requested", selling: null });
    expect(history.items[0]!.revisions).toHaveLength(2);
    expect((await service.history(designer, { action: "approved" })).items).toEqual([]);
  });

  it("keeps unfinished sibling items active and only closes the assignment when all rounds are finished", async () => {
    await fixture();
    const before = (await EstimateModel.findById("estimate").lean())!;
    await EstimateModel.updateOne({ _id: "estimate" }, { $push: { lineItems: { $each: [
      { ...before.lineItems[0], id: "line-two", roomId: "room-two", quantity: 7 },
      { ...before.lineItems[0], id: "standard", customizationType: "standard", mainLineName: "Standard work", quantity: 1,
        amountPaise: 9_500_000, amount: 95_000 },
      { ...before.lineItems[0], id: "excluded", customizationType: "standard", included: false }
    ] } } });
    await assign(); await approve();
    const mixed = await service.workspace(designer, "estimate");
    expect(mixed.lines.map(line => line.canSave)).toEqual([false, true]);
    expect((await service.inbox(designer)).pagination.total).toBe(1);
    await approve(23456, "line-two");
    expect((await service.inbox(designer)).items).toEqual([]);
    expect((await service.inbox(designer, { status: "accepted" })).items[0]).toMatchObject({ status: "accepted", canDecide: false, canOpenWorkspace: false });
    await Section.collection.updateOne({ _id: "advanced" as never }, { $set: { "payload.subVendorMarginBps": 3500 } });
    expect((await service.inbox(designer)).pagination.total).toBe(1);
    expect((await service.inbox(designer)).items[0]).toMatchObject({
      projectDuration: { status: "tentative", workdays: 17 },
      mainLines: [{ name: "Custom cabinet", quantity: 3 }, { name: "Custom cabinet", quantity: 7 }, { name: "Standard work", quantity: 1 }]
    });
    expect((await service.workspace(designer, "estimate")).lines.every(line => line.canSave)).toBe(true);
  });

  it("counts and pages active requests after skipping more than one batch of completed assignments", async () => {
    await fixture(); await assign(); await approve();
    const original = (await EstimateCustomCostRequestModel.findOne({ status: "accepted" }).lean())!;
    await EstimateCustomCostRequestModel.collection.insertMany(Array.from({ length: 52 }, (_, index) => ({ ...original,
      _id: `old-${String(index).padStart(3, "0")}`, estimateId: `removed-estimate-${index}`, createdAt: new Date(NOW.getTime() + 2000),
      createIdempotencyKey: `old-${index}` })) as never);
    await EstimateCustomCostRequestModel.collection.insertMany([1, 2].map(index => ({ ...original, _id: `pending-${index}`,
      estimateId: `pending-estimate-${index}`, status: "pending", createdAt: new Date(NOW.getTime() - 1000), createIdempotencyKey: `pending-${index}` })) as never);
    const first = await service.inbox(designer, { limit: 1 }), next = await service.inbox(designer, { limit: 1, offset: 1 });
    expect(first.pagination).toEqual({ limit: 1, offset: 0, total: 2, hasMore: true });
    expect(next.pagination).toEqual({ limit: 1, offset: 1, total: 2, hasMore: false });
    expect(first.items[0]!.id).toBe("pending-1"); expect(next.items[0]!.id).toBe("pending-2");
  });
});
