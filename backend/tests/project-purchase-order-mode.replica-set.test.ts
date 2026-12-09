import { publicProcurementBiddingBase } from "../src/contracts/procurement-bidding-base.js";
import type { ProcurementBiddingBase } from "../src/contracts/procurement-bidding-base.js";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { CustomCostInputs } from "../src/contracts/estimate-custom-costing.js";
import { createKnowledgeRevisionDigest } from "../src/domain/ai-estimator-knowledge-completeness.js";
import { AI_ESTIMATOR_KNOWLEDGE_SECTION_KEYS } from "../src/domain/ai-estimator-knowledge.js";
import { AiEstimatorKnowledgeMainLineModel } from "../src/models/AiEstimatorKnowledgeMainLine.js";
import { AiEstimatorKnowledgePriceVersionModel } from "../src/models/AiEstimatorKnowledgePriceVersion.js";
import { AiEstimatorKnowledgeRevisionModel } from "../src/models/AiEstimatorKnowledgeRevision.js";
import { AiEstimatorKnowledgeSectionModel } from "../src/models/AiEstimatorKnowledgeSection.js";
import { AiEstimatorKnowledgeTaxVersionModel } from "../src/models/AiEstimatorKnowledgeTaxVersion.js";
import { AiEstimatorKnowledgeUomModel } from "../src/models/AiEstimatorKnowledgeUom.js";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { EstimateClientReviewRoundModel } from "../src/models/EstimateClientReviewRound.js";
import { EstimateCustomCostDecisionModel } from "../src/models/EstimateCustomCostDecision.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { ProjectModel } from "../src/models/Project.js";
import { ProjectPurchaseOrderModeDecisionModel, ProjectPurchaseOrderModeDecisionReceiptModel } from "../src/models/ProjectPurchaseOrderModeDecision.js";
import { ProcurementBasketBaseRateModel, ProcurementBasketBaseRateReceiptModel } from "../src/models/ProcurementBasketBaseRate.js";
import { ProcurementBasketEnquiryModel, ProcurementBasketBoqRevisionModel } from "../src/models/ProcurementBasketTender.js";
import { ProjectPurchaseOrderRequestModel } from "../src/models/ProjectPurchaseOrderRequest.js";
import { UserModel } from "../src/models/User.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createAuditService } from "../src/services/audit.service.js";
import type { PublicUser } from "../src/services/auth.service.js";
import { createProcurementBasketService } from "../src/services/procurement-basket.service.js";
import { createProcurementBasketBaseRateService } from "../src/services/procurement-basket-base-rate.service.js";
import { buildBasketBoqLines, currentBasket } from "../src/services/procurement-basket-tender-support.service.js";
import { createProjectPurchaseOrderModeDecisionService, resolvePurchaseOrderModes } from "../src/services/project-purchase-order-mode.service.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";
import { seedApprovedDesignSignoff } from "./fixtures/design-signoff.js";

const at = new Date("2026-10-04T10:00:00.000Z");
const buyer: PublicUser = { id: "mode-buyer", name: "Buyer", email: "mode-buyer@example.test", role: "procurement" };
const client: PublicUser = { id: "mode-client", name: "Client", email: "mode-client@example.test", role: "client" };
const other: PublicUser = { id: "mode-other", name: "Other", email: "mode-other@example.test", role: "designer" };
const audit = createAuditService(createMemoryRepository());
const service = createProjectPurchaseOrderModeDecisionService({ audit, now: () => at });
const projectRates = createProcurementBasketBaseRateService({ audit, now: () => at });
const settings = { baseRatePaise: 10_000, lowQuantityLimit: "2", impactBps: 1_000,
  minimumMarkupBps: 1_000, startingMarkupBps: 2_000 };
const advanced = { modeCalculations: { pmc: settings, sub_vendor: null, in_house_labor: null, in_house_material: null },
  pmcMarginBps: 1_500, subVendorMarginBps: null };
let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;

beforeAll(async () => {
  replica = await startMongoReplicaSet("project-purchase-order-mode-tests");
  await Promise.all([UserModel, ProjectModel, EstimateModel, EstimateClientReviewRoundModel, AiEstimatorKnowledgeMainLineModel,
    AiEstimatorKnowledgeRevisionModel,
    AiEstimatorKnowledgeSectionModel, AiEstimatorKnowledgeUomModel, AiEstimatorKnowledgePriceVersionModel,
    AiEstimatorKnowledgeTaxVersionModel, ProjectPurchaseOrderModeDecisionModel, ProjectPurchaseOrderModeDecisionReceiptModel,
    ProjectPurchaseOrderRequestModel, AuditEventModel, ProcurementBasketBaseRateModel,
    ProcurementBasketBaseRateReceiptModel, ProcurementBasketEnquiryModel].map((model) => model.syncIndexes()));
}, 120_000);
beforeEach(async () => {
  await replica.clear();
  await UserModel.create([buyer, client, other].map((user) => ({ _id: user.id, name: user.name,
    email: user.email, emailNormalized: user.email, passwordHash: "fixture-only", role: user.role, active: true })));
  await seedConfiguration();
  await seedProject();
});
afterAll(async () => { await replica?.stop(); });

function sectionsFor(revisionId: string) {
  return AI_ESTIMATOR_KNOWLEDGE_SECTION_KEYS.map((sectionKey) => ({
    _id: `${revisionId}-${sectionKey}`, mainLineId: "line-a", revisionId, sectionKey,
    applicability: ["overview", "advanced", "pricing", "quantity-margin"].includes(sectionKey) ? "configured" : "not_configured",
    payload: sectionKey === "overview" ? { uomId: "mode-uom" }
      : sectionKey === "advanced" ? advanced
        : sectionKey === "pricing" ? { priceEntries: [{ operation: "reference", priceEntryId: "price-entry", priceVersionId: "price-version" }] }
          : sectionKey === "quantity-margin" ? { gapBehavior: "no_adjustment", quantitySlabs: [], wastageBps: 500 } : {},
    version: 1, createdById: buyer.id, updatedById: buyer.id
  }));
}

const approvedRevisionDigest = createKnowledgeRevisionDigest({ mainLineId: "line-a", revisionNumber: 1,
  sections: sectionsFor("revision-a").map((row) => ({
    sectionKey: row.sectionKey as typeof AI_ESTIMATOR_KNOWLEDGE_SECTION_KEYS[number],
    applicability: row.applicability as "configured" | "not_configured", payload: row.payload
  })) });
const expectedEstimateSource = { estimateId: "mode-estimate", estimateVersion: 1,
  estimateReviewRoundId: "mode-round" };

async function seedConfiguration() {
  await AiEstimatorKnowledgeUomModel.create({ _id: "mode-uom", code: "SQFT", name: "Square foot", decimalScale: 2,
    displayOrder: 1, status: "active", version: 1, createdById: buyer.id, updatedById: buyer.id });
  await AiEstimatorKnowledgeMainLineModel.create({ _id: "line-a", basketId: "basket-a", subBasketId: "sub-a",
    name: "POP", displayOrder: 1, status: "active", activeRevisionId: "revision-a", draftRevisionId: null,
    version: 1, createdById: buyer.id, updatedById: buyer.id });
  const rows = sectionsFor("revision-a");
  await AiEstimatorKnowledgeRevisionModel.collection.insertOne({ _id: "revision-a", mainLineId: "line-a", revisionNumber: 1,
    status: "active", contentDigest: approvedRevisionDigest, version: 2, createdById: buyer.id, updatedById: buyer.id,
    activatedAt: at, activatedById: buyer.id, createdAt: at, updatedAt: at });
  await AiEstimatorKnowledgeSectionModel.collection.insertMany(rows.map((row) => ({ ...row, createdAt: at, updatedAt: at })));
  await AiEstimatorKnowledgeTaxVersionModel.collection.insertOne({ _id: "tax-version", taxRuleId: "tax-rule", versionNumber: 1,
    rateBps: 500, treatment: "inclusive", applicability: "purchase", effectiveFrom: new Date("2026-01-01T00:00:00.000Z"),
    effectiveTo: null, status: "active", version: 1, createdById: buyer.id, updatedById: buyer.id, createdAt: at, updatedAt: at });
  await AiEstimatorKnowledgePriceVersionModel.collection.insertOne({ _id: "price-version", mainLineId: "line-a", revisionId: "revision-a",
    priceEntryId: "price-entry", scopeKey: "fixture", versionNumber: 1, vendorId: "vendor-a", uomId: "mode-uom",
    specificationId: null, modeId: null, taxRuleId: "tax-rule", taxVersionId: "tax-version", currency: "INR", treatment: "inclusive",
    inputAmountPaise: 1_050, baseAmountPaise: 1_000, taxAmountPaise: 50, totalAmountPaise: 1_050,
    effectiveFrom: new Date("2026-01-01T00:00:00.000Z"), effectiveTo: null, status: "active", reviewRequired: false,
    version: 1, createdById: buyer.id, updatedById: buyer.id, createdAt: at, updatedAt: at });
}

async function seedProject() {
  const line = { id: "approved-line", source: "configuration", itemType: "main_line", catalogueId: "line-a",
    pricingMode: "pmc", classification: "special",
    roomId: "room-a", roomName: "Living", specification: null, unit: "SQFT", rate: 500, ratePaise: 50_000,
    quantity: 2, included: true, amount: 1_000, amountPaise: 100_000,
    mainBasketId: "basket-a", mainBasketName: "Ceiling", subBasketId: "sub-a", subBasketName: "False Ceiling",
    mainLineId: "line-a", mainLineName: "POP", revisionId: "revision-a", sourceItemStatus: "active",
    sourceRevisionStatus: "active", sourceItemVersion: 1, sourceRevisionVersion: 2,
    uomId: "mode-uom", uomCode: "SQFT", uomDecimalScale: 2, uomName: "Square foot" };
  await ProjectModel.create({ _id: "mode-project", name: "Mode project", clientId: client.id, clientName: "Client",
    clientEmail: client.email, clientEmailNormalized: client.email, clientMobile: "9000000000", clientAddress: "Bengaluru",
    status: "active", location: "Bengaluru", plannedStartAt: at, plannedEndAt: new Date("2026-12-01T00:00:00.000Z") });
  await EstimateModel.create({ _id: "mode-estimate", leadId: "mode-lead", ownerId: buyer.id, version: 2, status: "client_approved",
    propertyType: "villa", rooms: [], scopes: [], lineItems: [line], subtotal: 1_000, gst: 180, total: 1_180,
    approvalRequired: false, projectId: "mode-project", reviews: [{ actorId: buyer.id, action: "client_approved", note: "Approved", occurredAt: at }],
    designPlanStatus: "approved", designPlanVersion: 1, designPlanApprovedAt: at, designPlanApprovedById: buyer.id,
    designPlanApprovalSource: "admin_proof", clientDecisionAt: at });
  await EstimateClientReviewRoundModel.create({ _id: "mode-round", estimateId: "mode-estimate", leadId: "mode-lead", projectId: null,
    estimateVersion: 1, sendGeneration: 1, dedupeKey: "d".repeat(64), recipientEmail: client.email,
    recipientEmailNormalized: client.email, estimateSnapshot: { clientName: "Client", projectName: "Mode project",
      location: "Bengaluru", propertyType: "villa", lineItems: [line], subtotal: 1_000, gst: 180, total: 1_180,
      subtotalPaise: 100_000, gstPaise: 18_000, totalPaise: 118_000 },
    pdfFilename: "approved.pdf", pdfMimeType: "application/pdf", pdfByteSize: 1, pdfSha256: "c".repeat(64),
    pdfStorageReference: "approved.pdf", deliveryStatus: "sent", deliveryAttemptGeneration: 1,
    deliveryAttemptCount: 1, deliveryAttemptedAt: at, deliveredAt: at, assignedAdminId: buyer.id,
    status: "approved", decision: "approve", decisionSource: "admin_proof", decisionNote: "Approved",
    decidedById: buyer.id, decidedAt: at, version: 2 });
  await seedApprovedDesignSignoff("mode-project", at);
}

async function seedSecondApprovedProject(saveExecution = false): Promise<void> {
  const firstRound = await EstimateClientReviewRoundModel.findById("mode-round").lean();
  const firstLine = firstRound?.estimateSnapshot.lineItems[0];
  if (!firstLine) throw new Error("The first approved line fixture is missing.");
  const line = { ...firstLine, quantity: 3, amount: 1_500, amountPaise: 150_000 };
  await ProjectModel.create({ _id: "mode-project-b", name: "Mode project B", clientId: client.id, clientName: "Client",
    clientEmail: client.email, clientEmailNormalized: client.email, clientMobile: "9000000000", clientAddress: "Mumbai",
    status: "active", location: "Mumbai", plannedStartAt: at, plannedEndAt: new Date("2026-12-01T00:00:00.000Z") });
  await EstimateModel.create({ _id: "mode-estimate-b", leadId: "mode-lead-b", ownerId: buyer.id, version: 2,
    status: "client_approved", propertyType: "villa", rooms: [], scopes: [], lineItems: [line],
    subtotal: 1_500, gst: 270, total: 1_770, approvalRequired: false, projectId: "mode-project-b",
    reviews: [{ actorId: buyer.id, action: "client_approved", note: "Approved", occurredAt: at }],
    designPlanStatus: "approved", designPlanVersion: 1, designPlanApprovedAt: at, designPlanApprovedById: buyer.id,
    designPlanApprovalSource: "admin_proof", clientDecisionAt: at });
  await EstimateClientReviewRoundModel.create({ _id: "mode-round-b", estimateId: "mode-estimate-b",
    leadId: "mode-lead-b", projectId: null, estimateVersion: 1, sendGeneration: 1,
    dedupeKey: "e".repeat(64), recipientEmail: client.email, recipientEmailNormalized: client.email,
    estimateSnapshot: { clientName: "Client", projectName: "Mode project B", location: "Mumbai",
      propertyType: "villa", lineItems: [line], subtotal: 1_500, gst: 270, total: 1_770,
      subtotalPaise: 150_000, gstPaise: 27_000, totalPaise: 177_000,
      selectedMainBasketIds: ["basket-a"],
      selectedMainBasketClassifications: [{ mainBasketId: "basket-a", classification: "standard" }] },
    pdfFilename: "approved-b.pdf", pdfMimeType: "application/pdf", pdfByteSize: 1,
    pdfSha256: "e".repeat(64), pdfStorageReference: "approved-b.pdf", deliveryStatus: "sent",
    deliveryAttemptGeneration: 1, deliveryAttemptCount: 1, deliveryAttemptedAt: at, deliveredAt: at,
    assignedAdminId: buyer.id, status: "approved", decision: "approve", decisionSource: "admin_proof",
    decisionNote: "Approved", decidedById: buyer.id, decidedAt: at, version: 2 });
  await seedApprovedDesignSignoff("mode-project-b", at);
  if (saveExecution) await saveSubVendorDecision("mode-project-b");
}

async function createFrozenModeEnquiry(id: string, status: "award_pending" | "issued", session?: import("mongoose").ClientSession) {
  const lines = [{ id: `${id}-line`, sourceLineItemKey: "approved-line", roomId: "room-a", roomName: "Living",
    subBasketId: "sub-a", subBasketName: "False Ceiling", mainLineId: "line-a", mainLineName: "POP",
    approvedQuantity: "2", approvedUnit: "SQFT", approvedQuoteAmountPaise: 100000,
    description: "POP", quantityMilliUnits: 2000, uomId: "mode-uom", uomCode: "SQFT", uomDecimalScale: 2 }];
  await ProcurementBasketBoqRevisionModel.create([{ _id: `${id}-boq`, enquiryId: id, projectId: "mode-project", mainBasketId: "basket-a",
    revision: 1, basketName: "Ceiling", estimateSource: expectedEstimateSource, preparationDigest: approvedRevisionDigest,
    digest: approvedRevisionDigest, lines, sentAt: at, sentById: buyer.id, dispatchKey: `${id}-dispatch`, dispatchRequestDigest: approvedRevisionDigest }], { session });
  await ProcurementBasketEnquiryModel.create([{ _id: id, projectId: "mode-project", mainBasketId: "basket-a", version: 1, status,
    estimateSource: expectedEstimateSource, preparationDigest: approvedRevisionDigest, draftLines: lines, currentBoqRevisionId: `${id}-boq`,
    createdById: buyer.id, updatedById: buyer.id, createIdempotencyKey: `${id}-create`, createRequestDigest: approvedRevisionDigest }], { session });
}

const source = { estimateId: "mode-estimate", estimateVersion: 1, estimateReviewRoundId: "mode-round",
  allLineItems: [{ key: "approved-line", included: true, source: "configuration" as const, amountPaise: 100_000,
    approvedPricingMode: "pmc" as const, mainBasketId: "basket-a", quantity: 2,
    mainLineId: "line-a", revisionId: "revision-a", sourceRevisionStatus: "active" as const,
    sourceRevisionVersion: 2, uomId: "mode-uom", uomCode: "SQFT", uomDecimalScale: 2 }] };

async function changeSavedPmcRateWithoutTimestamp(baseRatePaise: number): Promise<string> {
  const before = await AiEstimatorKnowledgeSectionModel.findById("revision-a-advanced").lean();
  await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "revision-a-advanced" },
    { $set: { "payload.modeCalculations.pmc.baseRatePaise": baseRatePaise } });
  const after = await AiEstimatorKnowledgeSectionModel.findById("revision-a-advanced").lean();
  expect(after?.updatedAt).toEqual(before?.updatedAt);
  const sections = await AiEstimatorKnowledgeSectionModel.find({ revisionId: "revision-a" }).lean();
  return createKnowledgeRevisionDigest({ mainLineId: "line-a", revisionNumber: 1,
    sections: sections.map((row) => ({ sectionKey: row.sectionKey,
      applicability: row.applicability, payload: row.payload })) });
}

async function changeSavedSubVendorRateWithoutTimestamp(baseRatePaise: number): Promise<string> {
  await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "revision-a-advanced" },
    { $set: { "payload.modeCalculations.sub_vendor.baseRatePaise": baseRatePaise } });
  const sections = await AiEstimatorKnowledgeSectionModel.find({ revisionId: "revision-a" }).lean();
  return createKnowledgeRevisionDigest({ mainLineId: "line-a", revisionNumber: 1,
    sections: sections.map((row) => ({ sectionKey: row.sectionKey,
      applicability: row.applicability, payload: row.payload })) });
}

async function enableSavedSubVendorScope(): Promise<string> {
  await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "revision-a-advanced" },
    { $set: { "payload.modeCalculations.sub_vendor": settings, "payload.subVendorMarginBps": 3_000,
      "payload.tierConfigurations.default": { applicability: "configured", payload: {
        subVendorMarginBps: 3000, modeCalculations: { sub_vendor: settings } } } } });
  const sections = await AiEstimatorKnowledgeSectionModel.find({ revisionId: "revision-a" }).lean();
  const contentDigest = createKnowledgeRevisionDigest({ mainLineId: "line-a", revisionNumber: 1,
    sections: sections.map((row) => ({ sectionKey: row.sectionKey,
      applicability: row.applicability, payload: row.payload })) });
  await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: "revision-a" }, { $set: { contentDigest } });
  return contentDigest;
}

async function useExecutionSource(): Promise<void> {
  await EstimateClientReviewRoundModel.collection.updateOne({ _id: "mode-round" },
    { $set: { "estimateSnapshot.lineItems.0.pricingMode": "sub_vendor" } });
}

async function saveSubVendorDecision(projectId = "mode-project"): Promise<void> {
  const basket = await createProcurementBasketService().get(buyer, projectId, "basket-a");
  const line = basket.lines[0]!;
  await service.save(buyer, projectId, { sourceLineItemKey: line.sourceLineItemKey,
    expectedVersion: line.mode?.decision?.version ?? 0, expectedEstimateSource: basket.estimateSource,
    expectedRevisionDigest: line.mode!.revision!.contentDigest, idempotencyKey: `${projectId}-select-subvendor`,
    mode: "sub_vendor", quantity: line.approvedQuantity, discountBps: 0, markupBasis: "starting", exceptionReason: null });
}

async function configureProjectRateFixture(): Promise<void> {
  await enableSavedSubVendorScope();
  await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "revision-a-advanced" },
    { $set: { "payload.modeCalculations.sub_vendor.baseRatePaise": 7_500,
      "payload.modeCalculations.sub_vendor.lowQuantityLimit": "1",
      "payload.tierConfigurations.default": { applicability: "configured", payload: {
        subVendorMarginBps: 3000, modeCalculations: { sub_vendor: { ...settings, baseRatePaise: 7500 } } } } } });
  const sections = await AiEstimatorKnowledgeSectionModel.find({ revisionId: "revision-a" }).lean();
  const contentDigest = createKnowledgeRevisionDigest({ mainLineId: "line-a", revisionNumber: 1,
    sections: sections.map(row => ({ sectionKey: row.sectionKey,
      applicability: row.applicability, payload: row.payload })) });
  await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: "revision-a" }, { $set: { contentDigest } });
  await EstimateClientReviewRoundModel.collection.updateOne({ _id: "mode-round" }, { $set: {
    "estimateSnapshot.selectedMainBasketIds": ["basket-a"],
    "estimateSnapshot.selectedMainBasketClassifications": [{ mainBasketId: "basket-a", classification: "standard" }],
    "estimateSnapshot.lineItems.0.quantity": 1,
    "estimateSnapshot.lineItems.0.pricingMode": "sub_vendor"
  } });
  await saveSubVendorDecision();
}

async function saveCurrentDraft(advancedPayload: Record<string, unknown>, name = "Updated POP"): Promise<void> {
  const rows = sectionsFor("revision-b").map(row => row.sectionKey === "advanced"
    ? { ...row, payload: advancedPayload } : row);
  await AiEstimatorKnowledgeRevisionModel.collection.insertOne({ _id: "revision-b", mainLineId: "line-a",
    revisionNumber: 2, status: "draft", contentDigest: null, version: 1, createdById: buyer.id,
    updatedById: buyer.id, createdAt: at, updatedAt: at });
  await AiEstimatorKnowledgeSectionModel.collection.insertMany(rows.map(row => ({ ...row, createdAt: at, updatedAt: at })));
  await AiEstimatorKnowledgeMainLineModel.collection.updateOne({ _id: "line-a" },
    { $set: { draftRevisionId: "revision-b", name } });
}

async function activateCurrentDraft(): Promise<void> {
  const rows = await AiEstimatorKnowledgeSectionModel.find({ revisionId: "revision-b" }).lean();
  const contentDigest = createKnowledgeRevisionDigest({ mainLineId: "line-a", revisionNumber: 2,
    sections: rows.map(row => ({ sectionKey: row.sectionKey, applicability: row.applicability, payload: row.payload })) });
  await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: "revision-b" },
    { $set: { status: "active", contentDigest, activatedAt: at, activatedById: buyer.id } });
  await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: "revision-a" },
    { $set: { status: "superseded", supersededAt: at, supersededById: buyer.id } });
  await AiEstimatorKnowledgeMainLineModel.collection.updateOne({ _id: "line-a" },
    { $set: { activeRevisionId: "revision-b", draftRevisionId: null } });
}

function projectRateInput(basket: Awaited<ReturnType<ReturnType<typeof createProcurementBasketService>["get"]>>,
  baseRatePaise: number | null, expectedVersion: number, idempotencyKey: string) {
  return { sourceLineItemKey: "approved-line", baseRatePaise, expectedVersion,
    expectedEstimateSource: basket.estimateSource,
    expectedPreparationDigest: basket.preparationDigest, idempotencyKey };
}

async function seedDesignerCost(costs: CustomCostInputs, approvedFields: Record<string, unknown> = {}) {
  const decisionId = "designer-approved-cost";
  const sourceFingerprint = "f".repeat(64);
  await EstimateCustomCostDecisionModel.create({ _id: decisionId, estimateId: expectedEstimateSource.estimateId,
    lineId: "approved-line", roomId: "room-a", mainLineId: "line-a", assignmentVersion: 1, lineVersion: 1,
    designerId: other.id, designerName: other.name, action: "approved", sourceFingerprint, costs,
    selling: { amountPaise: 100_000, ratePaise: 50_000 }, occurredAt: at,
    idempotencyKey: "designer-fixture-key", payloadDigest: "a".repeat(64) });
  await EstimateClientReviewRoundModel.collection.updateOne({ _id: "mode-round" },
    { $set: Object.fromEntries(Object.entries({ ...approvedFields, customizationType: "custom",
      rateSource: "designer_approved", customCostApproval: { decisionId, sourceFingerprint }
    }).map(([key, value]) => [`estimateSnapshot.lineItems.0.${key}`, value])) });
}

describe("Designer-approved Custom bidding bases", () => {
  it("prices a fractional Custom quantity at the frozen Designer rate in a mixed basket and blocks manual replacement", async () => {
    await configureProjectRateFixture();
    const baskets = createProcurementBasketService();
    const original = await baskets.get(buyer, "mode-project", "basket-a");
    await projectRates.save(buyer, "mode-project", "basket-a", projectRateInput(original, 8_000, 0, "before-custom-rate"));
    const first = (await EstimateClientReviewRoundModel.findById("mode-round").lean())!.estimateSnapshot.lineItems[0]!;
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "mode-round" }, { $push: {
      "estimateSnapshot.lineItems": { ...first, id: "standard-line", customizationType: "standard",
        amount: 400, amountPaise: 40_000 }
    }, $set: { "estimateSnapshot.subtotal": 1_400, "estimateSnapshot.subtotalPaise": 140_000,
      "estimateSnapshot.gst": 252, "estimateSnapshot.gstPaise": 25_200,
      "estimateSnapshot.total": 1_652, "estimateSnapshot.totalPaise": 165_200 } });
    await seedDesignerCost({ kind: "unit", baseCostPaise: 31_000 }, { quantity: 0.5 });
    const approved = await EstimateClientReviewRoundModel.findById("mode-round").lean();
    const basket = await baskets.get(buyer, "mode-project", "basket-a");
    const line = basket.lines.find(row => row.sourceLineItemKey === "approved-line")!;
    const quantity = "0.5";
    const mode = "sub_vendor";
    const preview = await service.preview(buyer, "mode-project", { estimateSource: expectedEstimateSource,
      sourceLineItemKey: line.sourceLineItemKey, expectedVersion: 1, mode, quantity, discountBps: 0, markupBasis: "starting" });
    expect(preview.preview).toMatchObject({ quantity, baseCostPaise: 15_500, adjustedCostPaise: 17_050,
      settings: { scopes: [{ baseRatePaise: 31_000 }] } });
    for (const [key, version, lineQuantity] of [[line.sourceLineItemKey, 1, quantity], ["standard-line", 0, "1"]] as const) {
      await service.save(buyer, "mode-project", { sourceLineItemKey: key, expectedVersion: version,
        expectedEstimateSource, expectedRevisionDigest: line.mode!.revision!.contentDigest,
        idempotencyKey: `mixed-designer-bid-${key}`, mode, quantity: lineQuantity,
        discountBps: 0, markupBasis: "starting", exceptionReason: null });
    }
    const saved = await baskets.get(buyer, "mode-project", "basket-a");
    expect(saved).toMatchObject({ approvedEstimatePaise: 140_000, boqReady: true,
      standardCost: { complete: true, totalPaise: 25_300 } });
    expect(saved.lines).toMatchObject([
      { sourceLineItemKey: "approved-line", baseUnitRatePaise: 31_000, projectRate: { version: 0, overridePaise: null },
        standardCost: { adjustedCostPaise: 17_050 } },
      { sourceLineItemKey: "standard-line", baseUnitRatePaise: 7_500, standardCost: { adjustedCostPaise: 8_250 } }
    ]);
    await expect(projectRates.save(buyer, "mode-project", "basket-a",
      projectRateInput(saved, 9_000, 1, "blocked-custom-rate")))
      .rejects.toMatchObject({ code: "PROCUREMENT_BASKET_CUSTOM_BASE_RATE_READ_ONLY" });
    expect(await ProcurementBasketBaseRateModel.findOne({ sourceLineItemKey: "approved-line" }).lean())
      .toMatchObject({ overridePaise: 8_000, version: 1 });
    const vendorLines = buildBasketBoqLines(saved, saved.lines.map(row => ({ sourceLineItemKey: row.sourceLineItemKey,
      scopeType: "execution", targetDate: "2026-12-01", deliveryLocation: "Site" })));
    expect(vendorLines).toMatchObject([{ approvedQuoteAmountPaise: 100_000, quantityMilliUnits: 500 },
      { approvedQuoteAmountPaise: 40_000, quantityMilliUnits: 1_000 }]);
    expect(vendorLines[0]?.biddingReference).toMatchObject({ sourceKind: "designer_approved_base", unitRatePaise: 31_000, totalPaise: 15_500 });
    expect(JSON.stringify(vendorLines.map(line => publicProcurementBiddingBase(line.biddingReference!)))).not.toMatch(/designer-approved-cost|baseRate|sourceFingerprint|provenance/u);
    expect(await EstimateClientReviewRoundModel.findById("mode-round").lean()).toEqual(approved);
  });

  it("does not substitute Configuration for missing or mismatched Custom approval evidence", async () => {
    await enableSavedSubVendorScope();
    await useExecutionSource();
    await seedDesignerCost({ kind: "unit", baseCostPaise: 31_000 });
    const previewInput = { estimateSource: expectedEstimateSource, sourceLineItemKey: "approved-line",
      expectedVersion: 0, mode: "sub_vendor" as const, quantity: "2", discountBps: 0, markupBasis: "starting" as const };
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "mode-round" },
      { $set: { "estimateSnapshot.lineItems.0.customCostApproval.sourceFingerprint": "b".repeat(64) } });
    expect(await service.preview(buyer, "mode-project", previewInput))
      .toMatchObject({ preview: null, issues: [{ code: "CUSTOM_PROCUREMENT_COST_UNAVAILABLE" }] });
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "mode-round" },
      { $unset: { "estimateSnapshot.lineItems.0.customCostApproval": "" } });
    const basket = await createProcurementBasketService().get(buyer, "mode-project", "basket-a");
    expect(basket).toMatchObject({ boqReady: false, lines: [{ baseUnitRatePaise: null, mode: { state: "unavailable" } }] });
    await expect(service.save(buyer, "mode-project", { expectedEstimateSource, sourceLineItemKey: "approved-line",
      expectedVersion: 0, mode: null, quantity: null, idempotencyKey: "custom-evidence-exception",
      exceptionReason: "Reason must not bypass a missing Designer approval." }))
      .rejects.toMatchObject({ code: "PURCHASE_ORDER_MODE_EXCEPTION_NOT_ALLOWED" });
  });

  it("prices the exact approved In-house components even when Configuration lacks the underlying shared cost", async () => {
    const { AiEstimatorKnowledgeBasketModel } = await import("../src/models/AiEstimatorKnowledgeBasket.js");
    const { AiEstimatorKnowledgeSubBasketModel } = await import("../src/models/AiEstimatorKnowledgeSubBasket.js");
    await AiEstimatorKnowledgeBasketModel.collection.insertOne(
      { _id: "custom-component-basket", name: "Component basket", status: "active", version: 1 } as never);
    await AiEstimatorKnowledgeSubBasketModel.collection.insertMany(["custom-a", "custom-b"].map(id => ({
      _id: id, basketId: "custom-component-basket", name: id, status: "active"
    })) as never[]);
    const { baseRatePaise: _sharedRate, ...policy } = settings;
    const component = (id: string) => ({ id, basketId: "custom-component-basket", subBasketId: id,
      inclusions: [], exclusions: [], labor: policy, material: policy });
    await saveCurrentDraft({ ...advanced, inHouseComponents: [component("custom-a"), component("custom-b")],
      inHouseUsage: "execution", inHousePresetComponentIds: ["custom-a", "custom-b"] });
    await seedDesignerCost({ kind: "components", components: [
      { componentId: "custom-b", laborCostPaise: 3_000, materialCostPaise: 4_000 },
      { componentId: "custom-a", laborCostPaise: 1_000, materialCostPaise: 2_000 }
    ] }, { pricingMode: "in_house", selectedInHouseComponentIds: ["custom-a", "custom-b"] });
    const request = { estimateSource: expectedEstimateSource, sourceLineItemKey: "approved-line", expectedVersion: 0,
      mode: "in_house" as const, quantity: "2", discountBps: 0, markupBasis: "starting" as const };
    const preview = await service.preview(buyer, "mode-project", request);
    expect(preview).toMatchObject({ issues: [], preview: { baseCostPaise: 20_000, adjustedCostPaise: 22_000,
      settings: { scopes: [{ componentId: "custom-a", baseRatePaise: 1_000 }, { componentId: "custom-a", baseRatePaise: 2_000 },
        { componentId: "custom-b", baseRatePaise: 3_000 }, { componentId: "custom-b", baseRatePaise: 4_000 }] } } });
    expect(await service.preview(buyer, "mode-project", { ...request, mode: "sub_vendor" }))
      .toMatchObject({ preview: null, issues: [{ code: "CUSTOM_PROCUREMENT_COST_MODE_UNAVAILABLE" }] });
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "mode-round" },
      { $set: { "estimateSnapshot.lineItems.0.selectedInHouseComponentIds": ["custom-a"] } });
    expect(await service.preview(buyer, "mode-project", request))
      .toMatchObject({ preview: null, issues: [{ code: "CUSTOM_PROCUREMENT_COST_MODE_UNAVAILABLE" }] });
  });
});

describe("project-only Standard Main Basket Base amount", () => {
  it("saves, isolates, clears and recalculates a POP rate from pinned low-quantity settings", async () => {
    await configureProjectRateFixture();
    await seedSecondApprovedProject(true);
    const baskets = createProcurementBasketService();
    const first = await baskets.get(buyer, "mode-project", "basket-a");
    const otherBefore = await baskets.get(buyer, "mode-project-b", "basket-a");
    expect(first.lines[0]).toMatchObject({ baseUnitRatePaise: 7_500,
      projectRate: { version: 0, overridePaise: null },
      standardCost: { baseCostPaise: 7_500, adjustedCostPaise: 8_250 } });
    expect(first.standardCost?.totalPaise).toBe(8_250);
    const saved = await projectRates.save(buyer, "mode-project", "basket-a",
      projectRateInput(first, 8_000, 0, "pop-project-rate-001"));
    expect(saved).toMatchObject({ projectId: "mode-project", mainBasketId: "basket-a",
      projectRate: { version: 1, overridePaise: 8_000 } });
    const updated = await baskets.get(buyer, "mode-project", "basket-a");
    expect(updated.lines[0]).toMatchObject({ mainLineName: "POP", approvedQuantity: "1", baseUnitRatePaise: 8_000,
      projectRate: { version: 1, overridePaise: 8_000 },
      standardCost: { baseCostPaise: 8_000, adjustedCostPaise: 8_800 } });
    expect(updated.standardCost?.totalPaise).toBe(8_800);
    expect(updated.preparationDigest).not.toBe(first.preparationDigest);
    const vendorLines = buildBasketBoqLines(updated, [{ sourceLineItemKey: "approved-line",
      description: "POP", quantityMilliUnits: 1_000, scopeType: "execution",
      targetDate: "2026-12-01", deliveryLocation: "Site" }]);
    expect(vendorLines[0]?.biddingReference).toMatchObject({ unitRatePaise: 7_500, totalPaise: 7_500 });
    expect(JSON.stringify(vendorLines.map(line => publicProcurementBiddingBase(line.biddingReference!)))).not.toMatch(/baseRate|projectRate|overridePaise|standardCost|provenance/u);
    expect(await baskets.get(buyer, "mode-project-b", "basket-a")).toEqual(otherBefore);
    expect((await AiEstimatorKnowledgeSectionModel.findById("revision-a-advanced").lean())
      ?.payload.modeCalculations.sub_vendor.baseRatePaise).toBe(7_500);
    await expect(projectRates.save(buyer, "mode-project", "basket-a",
      projectRateInput(first, 9_000, 1, "pop-project-rate-stale")))
      .rejects.toMatchObject({ status: 409, code: "PROCUREMENT_BASKET_SOURCE_CHANGED" });
    await expect(projectRates.save(buyer, "mode-project", "basket-a",
      projectRateInput(updated, 9_000, 0, "pop-project-rate-version")))
      .rejects.toMatchObject({ status: 409, code: "PROCUREMENT_BASKET_BASE_RATE_VERSION_CONFLICT" });
    const replay = await projectRates.save(buyer, "mode-project", "basket-a",
      projectRateInput(first, 8_000, 0, "pop-project-rate-001"));
    expect(replay).toEqual(saved);
    await expect(projectRates.save(buyer, "mode-project", "basket-a",
      projectRateInput(first, 9_000, 0, "pop-project-rate-001")))
      .rejects.toMatchObject({ status: 409, code: "IDEMPOTENCY_KEY_CONFLICT" });
    const zero = await projectRates.save(buyer, "mode-project", "basket-a",
      projectRateInput(updated, 0, 1, "pop-project-rate-zero"));
    expect(zero.projectRate).toEqual({ version: 2, overridePaise: 0 });
    const atZero = await baskets.get(buyer, "mode-project", "basket-a");
    expect(atZero.lines[0]).toMatchObject({ baseUnitRatePaise: 0,
      standardCost: { baseCostPaise: 0, adjustedCostPaise: 0 } });
    const cleared = await projectRates.save(buyer, "mode-project", "basket-a",
      projectRateInput(atZero, null, 2, "pop-project-rate-clear"));
    expect(cleared.projectRate).toEqual({ version: 3, overridePaise: null });
    const reset = await baskets.get(buyer, "mode-project", "basket-a");
    expect(reset.lines[0]).toMatchObject({ baseUnitRatePaise: 7_500,
      projectRate: { version: 3, overridePaise: null },
      standardCost: { adjustedCostPaise: 8_250 } });
    expect(reset.preparationDigest).not.toBe(first.preparationDigest);
    expect(await ProcurementBasketBaseRateModel.countDocuments({ projectId: "mode-project" })).toBe(1);
    expect(await ProcurementBasketBaseRateReceiptModel.countDocuments({ projectId: "mode-project" })).toBe(3);
  });

  it("rejects unauthorized, wrong source, and frozen award or issued baskets", async () => {
    await configureProjectRateFixture();
    const baskets = createProcurementBasketService();
    const first = await baskets.get(buyer, "mode-project", "basket-a");
    const fields = projectRateInput(first, 8_000, 0, "pop-rate-frozen-001");
    await expect(projectRates.save(other, "mode-project", "basket-a", fields))
      .rejects.toMatchObject({ status: 403 });
    await expect(projectRates.save(buyer, "mode-project", "basket-b", fields))
      .rejects.toMatchObject({ status: 404 });
    await expect(projectRates.save(buyer, "mode-project", "basket-a", {
      ...fields, sourceLineItemKey: "another-line", idempotencyKey: "pop-rate-wrong-line" }))
      .rejects.toMatchObject({ status: 409, code: "PROCUREMENT_BASKET_BASE_RATE_LINE_UNAVAILABLE" });
    for (const status of ["award_pending", "issued"]) {
      await ProcurementBasketEnquiryModel.collection.insertOne({ _id: `blocked-${status}`,
        projectId: "mode-project", mainBasketId: "basket-a", status,
        estimateSource: first.estimateSource });
      await expect(projectRates.save(buyer, "mode-project", "basket-a", {
        ...fields, idempotencyKey: `pop-rate-${status}` }))
        .rejects.toMatchObject({ status: 409, code: "PROCUREMENT_BASKET_BASE_RATE_LOCKED" });
      await ProcurementBasketEnquiryModel.collection.deleteOne({ _id: `blocked-${status}` });
    }
    expect(await ProcurementBasketBaseRateModel.countDocuments()).toBe(0);
  });

  it("allows a new approved source to change its rate despite an older issued enquiry", async () => {
    await configureProjectRateFixture();
    const baskets = createProcurementBasketService();
    const current = await baskets.get(buyer, "mode-project", "basket-a");
    await ProcurementBasketEnquiryModel.collection.insertMany([
      { _id: "issued-previous-estimate", estimateSource: { ...current.estimateSource,
        estimateId: "previous-estimate" } },
      { _id: "issued-previous-version", estimateSource: { ...current.estimateSource,
        estimateVersion: current.estimateSource.estimateVersion + 1 } },
      { _id: "issued-previous-round", estimateSource: { ...current.estimateSource,
        estimateReviewRoundId: "previous-round" } }
    ].map(row => ({ ...row, projectId: "mode-project", mainBasketId: "basket-a", status: "issued",
      createIdempotencyKey: row._id })));
    const saved = await projectRates.save(buyer, "mode-project", "basket-a",
      projectRateInput(current, 8_000, 0, "new-approval-project-rate"));
    expect(saved.projectRate).toEqual({ version: 1, overridePaise: 8_000 });
    expect((await baskets.get(buyer, "mode-project", "basket-a")).standardCost?.totalPaise).toBe(8_800);
  });

  it("serializes concurrent edits and rejects a missing pinned Sub-vendor scope", async () => {
    await configureProjectRateFixture();
    const baskets = createProcurementBasketService();
    const first = await baskets.get(buyer, "mode-project", "basket-a");
    const attempts = await Promise.allSettled([
      projectRates.save(buyer, "mode-project", "basket-a",
        projectRateInput(first, 8_000, 0, "pop-concurrent-rate-a")),
      projectRates.save(buyer, "mode-project", "basket-a",
        projectRateInput(first, 8_100, 0, "pop-concurrent-rate-b"))
    ]);
    expect(attempts.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(attempts.filter(result => result.status === "rejected")).toHaveLength(1);
    expect(await ProcurementBasketBaseRateModel.countDocuments()).toBe(1);
    expect(await ProcurementBasketBaseRateReceiptModel.countDocuments()).toBe(1);
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "revision-a-advanced" },
      { $set: { "payload.modeCalculations.sub_vendor": null } });
    const unavailable = await baskets.get(buyer, "mode-project", "basket-a");
    expect(unavailable.boqReady).toBe(false);
    await expect(projectRates.save(buyer, "mode-project", "basket-a", {
      ...projectRateInput(unavailable, 9_000, 1, "pop-missing-subvendor"),
      expectedVersion: 1 })).rejects.toMatchObject({
      status: 409, code: "PROCUREMENT_BASKET_BASE_RATE_LINE_UNAVAILABLE" });
    expect(await ProcurementBasketBaseRateModel.countDocuments()).toBe(1);
  });
});

describe("current saved Configuration for Standard Main Baskets", () => {
  it("shows a same-ID UOM master name change without rewriting the approved unit", async () => {
    await configureProjectRateFixture();
    const baskets = createProcurementBasketService();
    const before = await baskets.get(buyer, "mode-project", "basket-a");
    expect(before.lines[0]).toMatchObject({ approvedUnit: "SQFT",
      mode: { uom: { id: "mode-uom", code: "SQFT", name: "Square foot" } } });
    await AiEstimatorKnowledgeUomModel.collection.updateOne({ _id: "mode-uom" },
      { $set: { name: "Square foot updated" } });
    const after = await baskets.get(buyer, "mode-project", "basket-a");
    expect(after.lines[0]).toMatchObject({ approvedUnit: "SQFT",
      mode: { uom: { id: "mode-uom", code: "SQFT", name: "Square foot updated" } } });
    expect(after.preparationDigest).not.toBe(before.preparationDigest);
  });

  it("refreshes an active Main Line's saved draft in two projects while preserving a project override and BOQ activation gate", async () => {
    await configureProjectRateFixture();
    await seedSecondApprovedProject(true);
    const baskets = createProcurementBasketService();
    const original = await baskets.get(buyer, "mode-project", "basket-a");
    await projectRates.save(buyer, "mode-project", "basket-a",
      projectRateInput(original, 8_000, 0, "draft-shared-override-001"));
    const overridden = await baskets.get(buyer, "mode-project", "basket-a");
    const approvedEstimate = await EstimateModel.findById("mode-estimate").lean();
    await saveCurrentDraft({ ...advanced, subVendorMarginBps: 3_000, modeCalculations: { ...advanced.modeCalculations,
      sub_vendor: { ...settings, baseRatePaise: 12_000, lowQuantityLimit: "3", impactBps: 2_000 } } });
    const first = await baskets.get(buyer, "mode-project", "basket-a");
    const second = await baskets.get(buyer, "mode-project-b", "basket-a");
    expect(first).toMatchObject({ boqReady: false, approvedEstimatePaise: 100_000,
      standardCost: { complete: true, totalPaise: 9_600 }, lines: [{ mainLineId: "line-a",
        mainLineName: "Updated POP", baseUnitRatePaise: 8_000,
        mode: { revision: { id: "revision-b", status: "draft" } } }] });
    expect(second).toMatchObject({ boqReady: false, approvedEstimatePaise: 150_000,
      standardCost: { complete: true, totalPaise: 43_200 }, lines: [{ mainLineName: "Updated POP",
        baseUnitRatePaise: 12_000 }] });
    expect(first.preparationDigest).not.toBe(overridden.preparationDigest);
    await expect(mongoose.connection.transaction(session => currentBasket("mode-project", "basket-a", session,
      overridden.preparationDigest))).rejects.toMatchObject({ status: 409, code: "PROCUREMENT_BASKET_SOURCE_CHANGED" });
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "revision-b-advanced" },
      { $set: { "payload.modeCalculations.sub_vendor.impactBps": 1_000 } });
    const savedAgain = await baskets.get(buyer, "mode-project", "basket-a");
    expect(savedAgain).toMatchObject({ boqReady: false, standardCost: { totalPaise: 8_800 } });
    expect(savedAgain.preparationDigest).not.toBe(first.preparationDigest);
    await activateCurrentDraft();
    const activated = await baskets.get(buyer, "mode-project", "basket-a");
    expect(activated).toMatchObject({ boqReady: true, standardCost: { totalPaise: 8_800 },
      lines: [{ mode: { revision: { id: "revision-b", status: "active" } } }] });
    expect(await EstimateModel.findById("mode-estimate").lean()).toEqual(approvedEstimate);
  });

  it("prices a draft-only Painting item after a section save and then its activation without changing the approved estimate", async () => {
    await configureProjectRateFixture();
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "mode-round" }, { $set: {
      "estimateSnapshot.lineItems.0.sourceRevisionStatus": "draft",
      "estimateSnapshot.lineItems.0.sourceRevisionVersion": 2
    } });
    await AiEstimatorKnowledgeMainLineModel.collection.updateOne({ _id: "line-a" }, { $set: {
      status: "draft", activeRevisionId: null, draftRevisionId: "revision-a"
    } });
    await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: "revision-a" }, { $set: {
      status: "draft", version: 3, contentDigest: null, activatedAt: null, activatedById: null
    } });
    const approvedEstimate = await EstimateModel.findById("mode-estimate").lean();
    const baskets = createProcurementBasketService();
    const saved = await baskets.get(buyer, "mode-project", "basket-a");
    expect(saved).toMatchObject({ boqReady: false, standardCost: { complete: true, totalPaise: 8_250 },
      lines: [{ baseUnitRatePaise: 7_500, standardCost: { adjustedCostPaise: 8_250 },
        mode: { revision: { id: "revision-a", status: "draft", version: 3 } } }] });
    expect(saved.lines[0]?.standardCost?.issues).toEqual([]);
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "revision-a-advanced" }, { $set: {
      "payload.modeCalculations.sub_vendor.baseRatePaise": 9_000
    } });
    await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: "revision-a" }, { $set: { version: 4 } });
    const revised = await baskets.get(buyer, "mode-project", "basket-a");
    expect(revised).toMatchObject({ standardCost: { complete: true, totalPaise: 9_900 },
      lines: [{ baseUnitRatePaise: 9_000, standardCost: { adjustedCostPaise: 9_900 } }] });
    expect(revised.preparationDigest).not.toBe(saved.preparationDigest);
    const sections = await AiEstimatorKnowledgeSectionModel.find({ revisionId: "revision-a" }).lean();
    const contentDigest = createKnowledgeRevisionDigest({ mainLineId: "line-a", revisionNumber: 1,
      sections: sections.map(row => ({ sectionKey: row.sectionKey, applicability: row.applicability,
        payload: row.payload })) });
    await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: "revision-a" }, { $set: {
      status: "active", version: 5, contentDigest, activatedAt: at, activatedById: buyer.id
    } });
    await AiEstimatorKnowledgeMainLineModel.collection.updateOne({ _id: "line-a" }, { $set: {
      status: "active", activeRevisionId: "revision-a", draftRevisionId: null
    } });
    const activated = await baskets.get(buyer, "mode-project", "basket-a");
    expect(activated).toMatchObject({ boqReady: true, standardCost: { totalPaise: 9_900 },
      lines: [{ baseUnitRatePaise: 9_000, mode: { revision: { id: "revision-a", status: "active" } } }] });
    expect(activated.preparationDigest).not.toBe(revised.preparationDigest);
    expect(await EstimateModel.findById("mode-estimate").lean()).toEqual(approvedEstimate);
  });

  it("saves and clears a project Base amount for calculable draft Painting while BOQ stays blocked", async () => {
    await configureProjectRateFixture();
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "mode-round" }, { $set: {
      "estimateSnapshot.lineItems.0.sourceRevisionStatus": "draft",
      "estimateSnapshot.lineItems.0.sourceRevisionVersion": 2
    } });
    await AiEstimatorKnowledgeMainLineModel.collection.updateOne({ _id: "line-a" }, { $set: {
      status: "draft", activeRevisionId: null, draftRevisionId: "revision-a"
    } });
    await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: "revision-a" }, { $set: {
      status: "draft", version: 3, contentDigest: null, activatedAt: null, activatedById: null
    } });
    const baskets = createProcurementBasketService();
    const initial = await baskets.get(buyer, "mode-project", "basket-a");
    expect(initial).toMatchObject({ boqReady: false, standardCost: { totalPaise: 8_250 },
      lines: [{ baseUnitRatePaise: 7_500 }] });
    const saved = await projectRates.save(buyer, "mode-project", "basket-a",
      projectRateInput(initial, 8_000, 0, "painting-draft-rate-001"));
    expect(saved.projectRate).toEqual({ version: 1, overridePaise: 8_000 });
    const overridden = await baskets.get(buyer, "mode-project", "basket-a");
    expect(overridden).toMatchObject({ boqReady: false, standardCost: { totalPaise: 8_800 },
      lines: [{ baseUnitRatePaise: 8_000, standardCost: { adjustedCostPaise: 8_800 } }] });
    expect(() => buildBasketBoqLines(overridden, [{ sourceLineItemKey: "approved-line",
      description: "Painting", quantityMilliUnits: 1_000, scopeType: "execution",
      targetDate: "2026-12-01", deliveryLocation: "Site" }]))
      .toThrowError(expect.objectContaining({ code: "PROCUREMENT_BASKET_MODE_REQUIRED" }));
    await projectRates.save(buyer, "mode-project", "basket-a",
      projectRateInput(overridden, null, 1, "painting-draft-rate-clear-001"));
    const cleared = await baskets.get(buyer, "mode-project", "basket-a");
    expect(cleared).toMatchObject({ boqReady: false, standardCost: { totalPaise: 8_250 },
      lines: [{ baseUnitRatePaise: 7_500 }] });
    expect((await AiEstimatorKnowledgeSectionModel.findById("revision-a-advanced").lean())
      ?.payload.modeCalculations.sub_vendor.baseRatePaise).toBe(7_500);
    expect(await ProcurementBasketBaseRateReceiptModel.countDocuments({ projectId: "mode-project" })).toBe(2);
  });

  it("uses a newer active revision, keeps a project-only override, and rejects stale BOQ preparation", async () => {
    await configureProjectRateFixture();
    await seedSecondApprovedProject(true);
    const baskets = createProcurementBasketService();
    const original = await baskets.get(buyer, "mode-project", "basket-a");
    await projectRates.save(buyer, "mode-project", "basket-a",
      projectRateInput(original, 8_000, 0, "painting-override-001"));
    const overridden = await baskets.get(buyer, "mode-project", "basket-a");
    const approvedEstimate = await EstimateModel.findById("mode-estimate").lean();
    const otherEstimate = await EstimateModel.findById("mode-estimate-b").lean();
    const newSections = sectionsFor("revision-b").map(row => row.sectionKey === "advanced"
      ? { ...row, payload: { ...advanced, subVendorMarginBps: 3_000, modeCalculations: { ...advanced.modeCalculations,
        sub_vendor: { ...settings, baseRatePaise: 12_000, impactBps: 2_000, lowQuantityLimit: "1" } } } }
      : row);
    const contentDigest = createKnowledgeRevisionDigest({ mainLineId: "line-a", revisionNumber: 2,
      sections: newSections.map(row => ({ sectionKey: row.sectionKey as typeof AI_ESTIMATOR_KNOWLEDGE_SECTION_KEYS[number],
        applicability: row.applicability as "configured" | "not_configured", payload: row.payload })) });
    await AiEstimatorKnowledgeRevisionModel.collection.insertOne({ _id: "revision-b", mainLineId: "line-a",
      revisionNumber: 2, status: "active", contentDigest, version: 2, createdById: buyer.id,
      updatedById: buyer.id, activatedAt: at, activatedById: buyer.id, createdAt: at, updatedAt: at });
    await AiEstimatorKnowledgeSectionModel.collection.insertMany(newSections.map(row => ({ ...row,
      createdAt: at, updatedAt: at })));
    await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: "revision-a" }, { $set: {
      status: "superseded", version: 3, supersededAt: at, supersededById: buyer.id
    } });
    await AiEstimatorKnowledgeMainLineModel.collection.updateOne({ _id: "line-a" }, { $set: {
      activeRevisionId: "revision-b", version: 2
    } });
    const current = await baskets.get(buyer, "mode-project", "basket-a");
    const other = await baskets.get(buyer, "mode-project-b", "basket-a");
    expect(current).toMatchObject({ approvedEstimatePaise: 100_000, boqReady: true,
      standardCost: { complete: true, totalPaise: 9_600 }, lines: [{ baseUnitRatePaise: 8_000,
        standardCost: { adjustedCostPaise: 9_600 }, mode: { revision: { id: "revision-b" } } }] });
    expect(other).toMatchObject({ approvedEstimatePaise: 150_000,
      standardCost: { totalPaise: 36_000 }, lines: [{ baseUnitRatePaise: 12_000,
        mode: { revision: { id: "revision-b" } } }] });
    expect(current.preparationDigest).not.toBe(overridden.preparationDigest);
    await expect(mongoose.connection.transaction(session => currentBasket("mode-project", "basket-a", session,
      overridden.preparationDigest))).rejects.toMatchObject({ status: 409, code: "PROCUREMENT_BASKET_SOURCE_CHANGED" });
    await projectRates.save(buyer, "mode-project", "basket-a",
      projectRateInput(current, null, 1, "painting-override-clear-001"));
    const cleared = await baskets.get(buyer, "mode-project", "basket-a");
    expect(cleared).toMatchObject({ standardCost: { totalPaise: 14_400 },
      lines: [{ baseUnitRatePaise: 12_000, standardCost: { adjustedCostPaise: 14_400 } }] });
    const currentEstimate = await EstimateModel.findById("mode-estimate").lean();
    expect(currentEstimate).toMatchObject({ lineItems: approvedEstimate!.lineItems,
      subtotal: approvedEstimate!.subtotal, gst: approvedEstimate!.gst,
      total: approvedEstimate!.total });
    expect(await EstimateModel.findById("mode-estimate-b").lean()).toEqual(otherEstimate);
  });

  it("does not use another Configuration item or an incompatible current UOM", async () => {
    await configureProjectRateFixture();
    const baskets = createProcurementBasketService();
    await AiEstimatorKnowledgeMainLineModel.collection.insertOne({ _id: "line-other", basketId: "basket-other",
      subBasketId: "sub-other", name: "POP", nameNormalized: "pop", displayOrder: 1, status: "active",
      activeRevisionId: "revision-other", draftRevisionId: null, version: 1, createdById: buyer.id,
      updatedById: buyer.id, createdAt: at, updatedAt: at });
    await AiEstimatorKnowledgeMainLineModel.collection.deleteOne({ _id: "line-a" });
    const missing = await baskets.get(buyer, "mode-project", "basket-a");
    expect(missing).toMatchObject({ boqReady: false, standardCost: { complete: false },
      lines: [{ baseUnitRatePaise: null, standardCost: { issues: [{ code: "CONFIGURATION_ITEM_UNAVAILABLE" }] } }] });
    await AiEstimatorKnowledgeMainLineModel.collection.insertOne({ _id: "line-a", basketId: "basket-a",
      subBasketId: "sub-a", name: "POP", nameNormalized: "pop", displayOrder: 1, status: "active",
      activeRevisionId: "revision-a", draftRevisionId: null, version: 1, createdById: buyer.id,
      updatedById: buyer.id, createdAt: at, updatedAt: at });
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "revision-a-overview" }, { $set: {
      "payload.uomId": "another-uom"
    } });
    const incompatible = await baskets.get(buyer, "mode-project", "basket-a");
    expect(incompatible).toMatchObject({ boqReady: false, standardCost: { complete: false },
      lines: [{ baseUnitRatePaise: null, standardCost: { issues: [{ code: "CONFIGURATION_UOM_CHANGED" }] } }] });
  });
});

describe("pinned mode resolution and price references", () => {
  it.each(["single", "items", "empty_items"])("verifies a Work revision digest with its saved Material %s branch", async representation => {
    const branch = representation === "single" ? { material: { packSize: "Box of 12", pricePaise: 98765 } }
      : { material: null, materialItems: representation === "empty_items" ? [] : [
        { id: "material-a", packSize: "Box of 12", pricePaise: 98765 },
        { id: "material-b", packSize: "20 sheets", pricePaise: 54321 }
      ] };
    const contentDigest = createKnowledgeRevisionDigest({ mainLineId: "line-a", revisionNumber: 1,
      category: "work", ...branch, sections: sectionsFor("revision-a").map(row => ({
        sectionKey: row.sectionKey, applicability: row.applicability as "configured" | "not_configured", payload: row.payload
      })) });
    expect(contentDigest).not.toBe(approvedRevisionDigest);
    await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: "revision-a" }, {
      $set: { category: "work", ...branch, contentDigest }
    });
    const result = await mongoose.connection.transaction(session => resolvePurchaseOrderModes("mode-project", source, session, {
      at, proposals: new Map([["approved-line", { mode: "pmc" as const, quantity: "2", discountBps: 0,
        markupBasis: "starting" as const, exceptionReason: null }]])
    }));
    expect(result.get("approved-line")).toMatchObject({ state: "ready", revision: { contentDigest },
      preview: { adjustedCostPaise: 22_000 } });
  });

  it.each([
    { status: "active", revisionId: "revision-a", baseRatePaise: 10_000, adjustedCostPaise: 22_000 },
    { status: "draft", revisionId: "revision-b", baseRatePaise: 12_500, adjustedCostPaise: 27_500 }
  ] as const)("uses the current Material $status revision's Work pricing and preserves dispatch rules", async ({
    status, revisionId, baseRatePaise, adjustedCostPaise
  }) => {
    await enableSavedSubVendorScope();
    await useExecutionSource();
    const materialItems = [{ id: "material-a", pricePaise: 98_765, packSize: "Box of 12" }];
    if (status === "draft") {
      await saveCurrentDraft({ ...advanced, subVendorMarginBps: 3_000,
        modeCalculations: { ...advanced.modeCalculations, sub_vendor: { ...settings, baseRatePaise } } });
    }
    const sections = await AiEstimatorKnowledgeSectionModel.find({ revisionId }).lean();
    const contentDigest = createKnowledgeRevisionDigest({ mainLineId: "line-a", revisionNumber: status === "active" ? 1 : 2,
      category: "material", materialItems,
      sections: sections.map(row => ({ sectionKey: row.sectionKey, applicability: row.applicability, payload: row.payload })) });
    await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: revisionId },
      { $set: { category: "material", materialItems, ...(status === "active" ? { contentDigest } : {}) } });
    const approvedRound = await EstimateClientReviewRoundModel.findById("mode-round").lean();
    const estimate = await EstimateModel.findById("mode-estimate").select("lineItems subtotal gst total").lean();
    const choice = { sourceLineItemKey: "approved-line", expectedVersion: 0, mode: "sub_vendor" as const,
      quantity: "2", discountBps: 0, markupBasis: "starting" as const };
    const preview = await service.preview(buyer, "mode-project", { ...choice, estimateSource: expectedEstimateSource });
    expect(preview).toMatchObject({ revision: { id: revisionId, status, contentDigest }, issues: [],
      preview: { mode: "sub_vendor", baseCostPaise: baseRatePaise * 2, adjustedCostPaise } });
    expect(preview.integrity).toBeUndefined();
    const decision = await service.save(buyer, "mode-project", { ...choice,
      expectedEstimateSource, expectedRevisionDigest: contentDigest, idempotencyKey: `material-work-${status}`, exceptionReason: null });
    expect(decision).toMatchObject({ mode: "sub_vendor", revisionId, revisionDigest: contentDigest });
    const basket = await createProcurementBasketService().get(buyer, "mode-project", "basket-a");
    expect(basket).toMatchObject({ boqReady: status === "active", approvedEstimatePaise: 100_000,
      lines: [{ mode: { state: "ready", issues: [], revision: { id: revisionId, status },
        preview: { mode: "sub_vendor", adjustedCostPaise } } }] });
    if (status === "draft") {
      expect(() => buildBasketBoqLines(basket, [{ sourceLineItemKey: "approved-line",
        description: "POP", quantityMilliUnits: 2_000, scopeType: "execution",
        targetDate: "2026-12-01", deliveryLocation: "Site" }]))
        .toThrowError(expect.objectContaining({ code: "PROCUREMENT_BASKET_MODE_REQUIRED" }));
    }
    expect(await EstimateClientReviewRoundModel.findById("mode-round").lean()).toEqual(approvedRound);
    expect(await EstimateModel.findById("mode-estimate").select("lineItems subtotal gst total").lean()).toEqual(estimate);
  });

  it("keeps a Material draft without Work pricing blocked despite a valid active Work rate", async () => {
    await enableSavedSubVendorScope();
    await useExecutionSource();
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "mode-round" }, { $set: {
      "estimateSnapshot.selectedMainBasketIds": ["basket-a"],
      "estimateSnapshot.selectedMainBasketClassifications": [{ mainBasketId: "basket-a", classification: "standard" }]
    } });
    await saveSubVendorDecision();
    const baskets = createProcurementBasketService();
    const active = await baskets.get(buyer, "mode-project", "basket-a");
    expect(active.lines[0]).toMatchObject({ baseUnitRatePaise: 10_000,
      mode: { revision: { id: "revision-a", status: "active" } } });
    await saveCurrentDraft(advanced);
    await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: "revision-b" }, { $set: {
      category: "material", materialItems: [{ id: "material-a", pricePaise: 98_765, packSize: "Box of 12" }]
    } });
    const draft = await baskets.get(buyer, "mode-project", "basket-a");
    expect(draft).toMatchObject({ boqReady: false, lines: [{ baseUnitRatePaise: null,
      standardCost: { issues: [{ code: "MODE_NOT_CONFIGURED" }] },
      mode: { state: "unavailable", options: [], preview: null, revision: { id: "revision-b", status: "draft" } } }] });
    const preview = await service.preview(buyer, "mode-project", { sourceLineItemKey: "approved-line", expectedVersion: 1,
      estimateSource: expectedEstimateSource, mode: "sub_vendor", quantity: "2", discountBps: 0, markupBasis: "starting" });
    expect(preview).toMatchObject({ revision: { id: "revision-b" }, preview: null, issues: [{ code: "MODE_NOT_CONFIGURED" }] });
  });

  it.each(["pmc", "sub_vendor"] as const)("matches the activated digest for Mongoose-minimized empty sections in %s and detects later content changes", async mode => {
    const contentDigest = mode === "sub_vendor" ? await enableSavedSubVendorScope() : approvedRevisionDigest;
    if (mode === "sub_vendor") await useExecutionSource();
    const emptyRows = sectionsFor("revision-a").filter(row => Object.keys(row.payload).length === 0);
    expect(emptyRows.length).toBeGreaterThan(0);
    await AiEstimatorKnowledgeSectionModel.deleteMany({ _id: { $in: emptyRows.map(row => row._id) } });
    // Persist through Mongoose, as Configuration does, so empty payload objects are minimized away.
    await AiEstimatorKnowledgeSectionModel.create(emptyRows);
    const stored = await AiEstimatorKnowledgeSectionModel.collection.find({ revisionId: "revision-a" }).toArray();
    for (const empty of emptyRows) expect(stored.find(row => row._id === empty._id)).not.toHaveProperty("payload");
    const activated = await AiEstimatorKnowledgeRevisionModel.findById("revision-a").lean();
    const approved = await EstimateClientReviewRoundModel.findById("mode-round").lean();
    const previewInput = { estimateSource: expectedEstimateSource, sourceLineItemKey: "approved-line", expectedVersion: 0,
      mode, quantity: "2", discountBps: 0, markupBasis: "starting" as const };
    const preview = await service.preview(buyer, "mode-project", previewInput);
    expect(preview).toMatchObject({ revision: { contentDigest }, issues: [],
      preview: { mode, quantity: "2", adjustedCostPaise: 22_000 } });
    expect(preview.integrity).toBeUndefined();
    await service.save(buyer, "mode-project", { sourceLineItemKey: "approved-line", expectedVersion: 0,
      expectedEstimateSource, expectedRevisionDigest: contentDigest, idempotencyKey: `minimized-empty-${mode}`,
      mode, quantity: "2", discountBps: 0, markupBasis: "starting", exceptionReason: null });
    const ready = await createProcurementBasketService().get(buyer, "mode-project", "basket-a");
    expect(ready).toMatchObject({ boqReady: true, lines: [{ mode: { state: "ready", issues: [],
      decision: { mode, quantity: "2" }, preview: { mode, adjustedCostPaise: 22_000 } } }] });
    expect(await AiEstimatorKnowledgeSectionModel.collection.find({ revisionId: "revision-a" }).toArray()).toEqual(stored);
    expect(await AiEstimatorKnowledgeRevisionModel.findById("revision-a").lean()).toEqual(activated);
    expect(await EstimateClientReviewRoundModel.findById("mode-round").lean()).toEqual(approved);

    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: emptyRows[0]!._id },
      { $set: { payload: { note: "Content added after activation" } } });
    const changed = await createProcurementBasketService().get(buyer, "mode-project", "basket-a");
    expect(changed).toMatchObject({ boqReady: false, lines: [{ mode: { state: "unavailable", preview: null,
      issues: [expect.objectContaining({ code: "PINNED_DIGEST_MISMATCH" })] } }] });
  });

  it("keeps execution pending in two unequal projects until each source saves its own decision", async () => {
    await enableSavedSubVendorScope();
    await useExecutionSource();
    await seedSecondApprovedProject();
    const baskets = createProcurementBasketService();
    const beforeA = await baskets.get(buyer, "mode-project", "basket-a");
    const beforeB = await baskets.get(buyer, "mode-project-b", "basket-a");
    for (const value of [beforeA, beforeB]) expect(value).toMatchObject({ automaticSubVendor: false,
      boqReady: false, readyLineCount: 0, workingTotalComplete: false, adjustedCostPaise: 0,
      standardCost: { totalPaise: null, complete: false },
      lines: [{ mode: { state: "selection_required", decision: null, preview: null } }] });
    expect(beforeA.approvedEstimatePaise).toBe(100000);
    expect(beforeB.approvedEstimatePaise).toBe(150000);
    const approvedA = (await EstimateClientReviewRoundModel.findById("mode-round").lean())!.estimateSnapshot;
    await saveSubVendorDecision();
    const afterA = await baskets.get(buyer, "mode-project", "basket-a");
    expect(afterA).toMatchObject({ boqReady: true, adjustedCostPaise: 22000, workingTotalComplete: true,
      standardCost: { totalPaise: 22000, complete: true, provisional: false } });
    expect(afterA.preparationDigest).not.toBe(beforeA.preparationDigest);
    expect(await baskets.get(buyer, "mode-project-b", "basket-a")).toEqual(beforeB);
    await saveSubVendorDecision("mode-project-b");
    expect(await baskets.get(buyer, "mode-project-b", "basket-a")).toMatchObject({ adjustedCostPaise: 30000, boqReady: true });
    expect((await EstimateClientReviewRoundModel.findById("mode-round").lean())!.estimateSnapshot).toEqual(approvedA);
  });

  it("uses explicit PMC despite a legacy Standard classification and blocks later unreviewed Configuration drift", async () => {
    const revisionDigest = await enableSavedSubVendorScope();
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "mode-round" }, { $set: {
      "estimateSnapshot.selectedMainBasketIds": ["basket-a"],
      "estimateSnapshot.selectedMainBasketClassifications": [{ mainBasketId: "basket-a", classification: "standard" }]
    } });
    const baskets = createProcurementBasketService();
    const before = await baskets.get(buyer, "mode-project", "basket-a");
    expect(before).toMatchObject({ automaticSubVendor: false, boqReady: false,
      lines: [{ mode: { executionPolicy: { intent: "pmc", allowedModes: ["pmc"] } } }] });
    await service.save(buyer, "mode-project", { sourceLineItemKey: "approved-line", expectedVersion: 0,
      expectedEstimateSource, expectedRevisionDigest: revisionDigest, idempotencyKey: "saved-pmc-choice-001",
      mode: "pmc", quantity: "2", discountBps: 0, markupBasis: "starting", exceptionReason: null });
    const saved = await baskets.get(buyer, "mode-project", "basket-a");
    expect(saved).toMatchObject({ boqReady: true, standardCost: { totalPaise: 22000, provisional: false },
      lines: [{ standardCost: { state: "saved", mode: "pmc", calculationQuantity: "2" } }] });
    expect(saved.preparationDigest).not.toBe(before.preparationDigest);
    await changeSavedPmcRateWithoutTimestamp(12500);
    const stale = await baskets.get(buyer, "mode-project", "basket-a");
    expect(stale).toMatchObject({ boqReady: false, standardCost: { totalPaise: null, complete: false },
      lines: [{ mode: { state: "unavailable", issues: [{ code: "PINNED_DIGEST_MISMATCH" }] } }] });
  });

  it("blocks observed Sub-vendor cost until its recovery basis is explicitly saved", async () => {
    const activatedDigest = await enableSavedSubVendorScope();
    await useExecutionSource();
    const observedDigest = await changeSavedSubVendorRateWithoutTimestamp(12500);
    const baskets = createProcurementBasketService();
    const pending = await baskets.get(buyer, "mode-project", "basket-a");
    expect(pending).toMatchObject({ boqReady: false, adjustedCostPaise: 0, standardCost: { totalPaise: null },
      lines: [{ mode: { decision: null, integrity: { observedDigest } } }] });
    expect(() => buildBasketBoqLines(pending, [{ sourceLineItemKey: "approved-line" }]))
      .toThrowError(expect.objectContaining({ code: "PROCUREMENT_BASKET_MODE_REQUIRED" }));
    await service.save(buyer, "mode-project", { sourceLineItemKey: "approved-line", expectedVersion: 0,
      expectedEstimateSource, expectedRevisionDigest: activatedDigest,
      recovery: { expectedObservedDigest: observedDigest, reason: "Reviewed current configured rates for this source.", acknowledge: true }, idempotencyKey: "subvendor-recovery-001",
      mode: "sub_vendor", quantity: "2", discountBps: 0, markupBasis: "starting", exceptionReason: null });
    const recovered = await baskets.get(buyer, "mode-project", "basket-a");
    expect(recovered).toMatchObject({ boqReady: true, adjustedCostPaise: 27500,
      lines: [{ standardCost: { state: "saved", mode: "sub_vendor", adjustedCostPaise: 27500 } }] });
    expect(buildBasketBoqLines(recovered, [{ sourceLineItemKey: "approved-line" }])).toHaveLength(1);
    await changeSavedSubVendorRateWithoutTimestamp(14000);
    expect(await baskets.get(buyer, "mode-project", "basket-a")).toMatchObject({ boqReady: false, workingTotalComplete: false });
  });

  it("keeps incomplete Sub-vendor settings unavailable instead of borrowing a cost-only suggestion", async () => {
    await enableSavedSubVendorScope();
    await useExecutionSource();
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "revision-a-advanced" },
      { $unset: { "payload.subVendorMarginBps": "" } });
    const sections = await AiEstimatorKnowledgeSectionModel.find({ revisionId: "revision-a" }).lean();
    const contentDigest = createKnowledgeRevisionDigest({ mainLineId: "line-a", revisionNumber: 1,
      sections: sections.map(row => ({ sectionKey: row.sectionKey, applicability: row.applicability, payload: row.payload })) });
    await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: "revision-a" }, { $set: { contentDigest } });
    const basket = await createProcurementBasketService().get(buyer, "mode-project", "basket-a");
    expect(basket).toMatchObject({ boqReady: false, standardCost: { totalPaise: null, complete: false },
      lines: [{ mode: { decision: null, preview: null } }] });
    await expect(saveSubVendorDecision()).rejects.toMatchObject({ status: 422 });
    expect(await ProjectPurchaseOrderModeDecisionModel.countDocuments()).toBe(0);
  });

  it("does not invent a saved cost when a selected Sub-vendor scope is removed", async () => {
    await configureProjectRateFixture();
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "revision-a-advanced" },
      { $set: { "payload.modeCalculations.sub_vendor": null } });
    const basket = await createProcurementBasketService().get(buyer, "mode-project", "basket-a");
    expect(basket).toMatchObject({ boqReady: false, readyLineCount: 0, standardCost: { totalPaise: null, complete: false },
      lines: [{ mode: { state: "unavailable", decision: { mode: "sub_vendor" }, preview: null } }] });
    expect(() => buildBasketBoqLines(basket, [{ sourceLineItemKey: "approved-line" }]))
      .toThrowError(expect.objectContaining({ code: "PROCUREMENT_BASKET_MODE_REQUIRED" }));
  });

  it("prices a saved one-unit POP line at its configured rate plus low-quantity impact", async () => {
    await configureProjectRateFixture();
    const basket = await createProcurementBasketService().get(buyer, "mode-project", "basket-a");
    expect(basket).toMatchObject({ boqReady: true, automaticSubVendor: false, adjustedCostPaise: 8250,
      lines: [{ approvedQuantity: "1", baseUnitRatePaise: 7500,
        mode: { decision: { mode: "sub_vendor", quantity: "1" } },
        standardCost: { state: "saved", baseCostPaise: 7500, adjustedCostPaise: 8250 } }] });
    expect(buildBasketBoqLines(basket, [{ sourceLineItemKey: "approved-line" }])).toHaveLength(1);
  });

  it("keeps a valid saved zero Sub-vendor rate orderable with a positive approved customer amount", async () => {
    await configureProjectRateFixture();
    const baskets = createProcurementBasketService();
    const first = await baskets.get(buyer, "mode-project", "basket-a");
    await projectRates.save(buyer, "mode-project", "basket-a", projectRateInput(first, 0, 0, "saved-zero-rate-001"));
    const zero = await baskets.get(buyer, "mode-project", "basket-a");
    expect(zero).toMatchObject({ approvedEstimatePaise: 100000, boqReady: true,
      adjustedCostPaise: 0, standardCost: { totalPaise: 0, complete: true },
      lines: [{ baseUnitRatePaise: 0, standardCost: { state: "saved", baseCostPaise: 0, adjustedCostPaise: 0 } }] });
    expect(buildBasketBoqLines(zero, [{ sourceLineItemKey: "approved-line" }])).toHaveLength(1);
  });

  it("does not infer a Procurement choice for a historical source without explicit pricing mode", async () => {
    await enableSavedSubVendorScope();
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "mode-round" },
      { $unset: { "estimateSnapshot.lineItems.0.pricingMode": "" } });
    const basket = await createProcurementBasketService().get(buyer, "mode-project", "basket-a");
    expect(basket).toMatchObject({ automaticSubVendor: false, boqReady: false, standardCost: { complete: false },
      lines: [{ mode: { state: "unavailable", executionPolicy: { intent: "unrecorded", allowedModes: [] } } }] });
  });

  it("keeps execution pending irrespective of legacy Special classification", async () => {
    await enableSavedSubVendorScope();
    await useExecutionSource();
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "mode-round" }, { $set: {
      "estimateSnapshot.selectedMainBasketIds": ["basket-a"],
      "estimateSnapshot.selectedMainBasketClassifications": [{ mainBasketId: "basket-a", classification: "special" }]
    } });
    const basket = await createProcurementBasketService().get(buyer, "mode-project", "basket-a");
    expect(basket).toMatchObject({ classification: "special", automaticSubVendor: false, boqReady: false, standardCost: null,
      lines: [{ mode: { state: "selection_required", decision: null, preview: null } }] });
  });
  it("recalculates a saved Special mode from an active item's new draft without changing its project choice", async () => {
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "mode-round" }, { $set: {
      "estimateSnapshot.selectedMainBasketIds": ["basket-a"],
      "estimateSnapshot.selectedMainBasketClassifications": [{ mainBasketId: "basket-a", classification: "special" }]
    } });
    const saved = await service.save(buyer, "mode-project", {
      sourceLineItemKey: "approved-line", expectedVersion: 0, idempotencyKey: "special-draft-mode-001",
      expectedEstimateSource, expectedRevisionDigest: approvedRevisionDigest,
      mode: "pmc", quantity: "2", discountBps: 500, markupBasis: "minimum", exceptionReason: null
    });
    const baskets = createProcurementBasketService();
    const original = await baskets.get(buyer, "mode-project", "basket-a");
    expect(original.boqReady).toBe(true);
    await saveCurrentDraft({ ...advanced, subVendorMarginBps: 3_000, modeCalculations: { ...advanced.modeCalculations,
      pmc: { ...settings, baseRatePaise: 15_000, lowQuantityLimit: "2", impactBps: 2_000 } } });
    const draft = await baskets.get(buyer, "mode-project", "basket-a");
    expect(draft).toMatchObject({ classification: "special", boqReady: false,
      approvedEstimatePaise: 100_000, workingTotalComplete: true,
      lines: [{ mainLineName: "Updated POP", baseUnitRatePaise: 15_000,
        mode: { state: "ready", decision: { id: saved.id, version: 1, mode: "pmc",
          quantity: "2", discountBps: 500, markupBasis: "minimum" },
        revision: { id: "revision-b", status: "draft" },
        preview: { mode: "pmc", quantity: "2", baseCostPaise: 30_000,
          adjustedCostPaise: 36_000, discountBps: 500 } } }] });
    expect(draft.preparationDigest).not.toBe(original.preparationDigest);
    expect(() => buildBasketBoqLines(draft, [{ sourceLineItemKey: "approved-line", description: "POP",
      quantityMilliUnits: 2_000, scopeType: "execution", targetDate: "2026-12-01",
      deliveryLocation: "Site" }])).toThrowError(expect.objectContaining({ code: "PROCUREMENT_BASKET_MODE_REQUIRED" }));
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "revision-b-advanced" },
      { $set: { "payload.modeCalculations.pmc": null } });
    const incomplete = await baskets.get(buyer, "mode-project", "basket-a");
    expect(incomplete).toMatchObject({ boqReady: false,
      lines: [{ baseUnitRatePaise: null, mode: { state: "unavailable", preview: null,
        revision: { id: "revision-b", status: "draft" }, issues: [{ code: "MODE_NOT_CONFIGURED" }] } }] });
    expect(incomplete.preparationDigest).not.toBe(draft.preparationDigest);
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "revision-b-advanced" },
      { $set: { "payload.modeCalculations.pmc": { ...settings, baseRatePaise: 15_000,
        lowQuantityLimit: "2", impactBps: 2_000 } } });
    await activateCurrentDraft();
    const activated = await baskets.get(buyer, "mode-project", "basket-a");
    expect(activated).toMatchObject({ boqReady: true,
      lines: [{ mode: { decision: { id: saved.id, version: 1 },
        revision: { id: "revision-b", status: "active" },
        preview: { baseCostPaise: 30_000, adjustedCostPaise: 36_000 } } }] });
    expect(activated.preparationDigest).not.toBe(draft.preparationDigest);
  });
  it("resolves the exact revision, normalizes inclusive vendor price, and leaves Configuration untouched", async () => {
    const before = await AiEstimatorKnowledgeRevisionModel.findById("revision-a").lean();
    const result = await mongoose.connection.transaction((session) => resolvePurchaseOrderModes("mode-project", source, session, {
      at, children: [{ id: "child-a", sourceLineItemKey: "approved-line", vendorId: "vendor-a", uomId: "mode-uom" }],
      proposals: new Map([["approved-line", { mode: "pmc" as const, quantity: "2", discountBps: 0,
        markupBasis: "starting" as const, exceptionReason: null }]])
    }));
    expect(result.get("approved-line")).toMatchObject({ state: "ready", options: [{ key: "pmc" }],
      preview: { adjustedCostPaise: 22_000, sellingPaise: expect.any(Number) },
      priceReferences: { "child-a": { state: "ready", priceVersionId: "price-version", taxVersionId: "tax-version",
        unitPricePaise: 1_000, gstBasisPoints: 500, treatment: "inclusive" } } });
    expect(await AiEstimatorKnowledgeRevisionModel.findById("revision-a").lean()).toEqual(before);
  });

  it("uses current Configuration despite old snapshot revision fields, but blocks altered active content and UOM scale", async () => {
    const withLine = (overrides: Record<string, unknown>) => ({ ...source, allLineItems: [{ ...source.allLineItems[0]!, ...overrides }] });
    await AiEstimatorKnowledgeRevisionModel.collection.insertOne({ _id: "revision-draft", mainLineId: "line-a", revisionNumber: 2,
      status: "draft", contentDigest: null, version: 3, createdById: buyer.id, updatedById: buyer.id,
      createdAt: at, updatedAt: at });
    const draft = await mongoose.connection.transaction((session) => resolvePurchaseOrderModes("mode-project",
      withLine({ revisionId: "revision-draft", sourceRevisionStatus: "draft", sourceRevisionVersion: 2 }), session));
    expect(draft.get("approved-line")).toMatchObject({ state: "selection_required",
      revision: { id: "revision-a", status: "active" } });
    const missing = await mongoose.connection.transaction((session) => resolvePurchaseOrderModes("mode-project",
      withLine({ revisionId: "missing" }), session));
    expect(missing.get("approved-line")).toMatchObject({ state: "selection_required",
      revision: { id: "revision-a", status: "active" } });
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "revision-a-advanced" },
      { $set: { "payload.pmcMarginBps": 1_700 } });
    const altered = await mongoose.connection.transaction((session) => resolvePurchaseOrderModes("mode-project", source, session));
    expect(altered.get("approved-line")?.issues[0]?.code).toBe("PINNED_DIGEST_MISMATCH");
    await AiEstimatorKnowledgeUomModel.collection.updateOne({ _id: "mode-uom" }, { $set: { decimalScale: 3 } });
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "revision-a-advanced" },
      { $set: { "payload.pmcMarginBps": 1_500 } });
    const changedUom = await mongoose.connection.transaction((session) => resolvePurchaseOrderModes("mode-project", source, session));
    expect(changedUom.get("approved-line")?.issues[0]?.code).toBe("PINNED_UOM_CHANGED");
  });

  it("does not treat expired prices or inactive tax versions as a usable vendor rate", async () => {
    await AiEstimatorKnowledgePriceVersionModel.collection.updateOne({ _id: "price-version" },
      { $set: { effectiveTo: new Date("2026-09-01T00:00:00.000Z") } });
    const children = [{ id: "child-a", sourceLineItemKey: "approved-line", vendorId: "vendor-a", uomId: "mode-uom" }];
    const expired = await mongoose.connection.transaction((session) => resolvePurchaseOrderModes("mode-project", source, session, { at, children }));
    expect(expired.get("approved-line")?.priceReferences["child-a"]?.issues[0]?.code).toBe("PRICE_NOT_EFFECTIVE");
    await AiEstimatorKnowledgePriceVersionModel.collection.updateOne({ _id: "price-version" }, { $set: { effectiveTo: null } });
    await AiEstimatorKnowledgeTaxVersionModel.collection.updateOne({ _id: "tax-version" }, { $set: { status: "inactive" } });
    const tax = await mongoose.connection.transaction((session) => resolvePurchaseOrderModes("mode-project", source, session, { at, children }));
    expect(tax.get("approved-line")?.priceReferences["child-a"]?.issues[0]?.code).toBe("TAX_NOT_EFFECTIVE");
  });

  it("names a scoped price whose specification identity is absent from the procurement child", async () => {
    await AiEstimatorKnowledgePriceVersionModel.collection.updateOne({ _id: "price-version" },
      { $set: { specificationId: "specification-a" } });
    const result = await mongoose.connection.transaction((session) => resolvePurchaseOrderModes("mode-project", source, session, {
      at, children: [{ id: "child-a", sourceLineItemKey: "approved-line", vendorId: "vendor-a", uomId: "mode-uom" }]
    }));
    expect(result.get("approved-line")?.priceReferences["child-a"]).toMatchObject({
      state: "unavailable", issues: [{ code: "PRICE_SCOPE_UNRESOLVED" }]
    });
  });

  it("marks a pinned revision with no configured mode as unavailable for a documented exception", async () => {
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "revision-a-advanced" },
      { $set: { payload: { modeCalculations: { pmc: null, sub_vendor: null,
        in_house_labor: null, in_house_material: null }, pmcMarginBps: null, subVendorMarginBps: null } } });
    const sections = await AiEstimatorKnowledgeSectionModel.find({ revisionId: "revision-a" }).lean();
    const contentDigest = createKnowledgeRevisionDigest({ mainLineId: "line-a", revisionNumber: 1,
      sections: sections.map((row) => ({ sectionKey: row.sectionKey,
        applicability: row.applicability, payload: row.payload })) });
    await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: "revision-a" }, { $set: { contentDigest } });
    const result = await mongoose.connection.transaction((session) => resolvePurchaseOrderModes("mode-project", source, session));
    expect(result.get("approved-line")).toMatchObject({ state: "unavailable", options: [] });
  });
});

describe("read-only procurement mode preview", () => {
  const previewInput = { estimateSource: { estimateId: "mode-estimate", estimateVersion: 1,
    estimateReviewRoundId: "mode-round" }, sourceLineItemKey: "approved-line", expectedVersion: 0,
    mode: "pmc" as const, quantity: "2", discountBps: 0, markupBasis: "starting" as const };

  it("uses the pinned revision and leaves estimate, decisions, audit and Configuration untouched", async () => {
    const before = await Promise.all([
      EstimateModel.findById("mode-estimate").lean(),
      AiEstimatorKnowledgeRevisionModel.findById("revision-a").lean(),
      AiEstimatorKnowledgeSectionModel.find({ revisionId: "revision-a" }).sort({ sectionKey: 1 }).lean()
    ]);
    const result = await service.preview(buyer, "mode-project", previewInput);
    expect(result).toMatchObject({ projectId: "mode-project", estimateSource: previewInput.estimateSource,
      sourceLineItemKey: "approved-line", decisionVersion: 0, revision: { id: "revision-a" },
      uom: { id: "mode-uom", code: "SQFT", decimalScale: 2 },
      preview: { mode: "pmc", quantity: "2", baseCostPaise: 20_000,
        adjustedCostPaise: 22_000, sellingPaise: expect.any(Number) },
      scopes: [{ scope: "pmc", baseRatePaise: 10_000, baseSubtotalPaise: 20_000,
        lowQuantityLimit: "2", configuredImpactBps: 1_000, thresholdMet: true,
        appliedImpactBps: 1_000, adjustedUnitRatePaise: 11_000, adjustedCostPaise: 22_000,
        lowQuantityImpactPaise: 2_000, marginBps: 1_500,
        sellingPaise: expect.any(Number) }], issues: [] });
    expect(result.scopes[0]!.sellingPaise).toBe(result.preview?.sellingPaise);
    expect(await Promise.all([
      EstimateModel.findById("mode-estimate").lean(),
      AiEstimatorKnowledgeRevisionModel.findById("revision-a").lean(),
      AiEstimatorKnowledgeSectionModel.find({ revisionId: "revision-a" }).sort({ sectionKey: 1 }).lean()
    ])).toEqual(before);
    expect(await ProjectPurchaseOrderModeDecisionModel.countDocuments()).toBe(0);
    expect(await ProjectPurchaseOrderModeDecisionReceiptModel.countDocuments()).toBe(0);
    expect(await AuditEventModel.countDocuments()).toBe(0);
  });

  it("rejects quantities outside approved precision and rejects stale source or decision versions", async () => {
    await expect(service.preview(buyer, "mode-project", { ...previewInput, quantity: "2.001" }))
      .rejects.toMatchObject({ status: 422, code: "PURCHASE_ORDER_MODE_QUANTITY_MISMATCH" });
    await expect(service.preview(buyer, "mode-project", { ...previewInput,
      estimateSource: { ...previewInput.estimateSource, estimateReviewRoundId: "old-round" } }))
      .rejects.toMatchObject({ status: 409, code: "PURCHASE_ORDER_MODE_SOURCE_CONFLICT" });
    await expect(service.preview(buyer, "mode-project", { ...previewInput, expectedVersion: 1 }))
      .rejects.toMatchObject({ status: 409, code: "PURCHASE_ORDER_MODE_VERSION_CONFLICT" });
    await expect(service.preview(other, "mode-project", previewInput)).rejects.toMatchObject({ status: 403 });
    await expect(service.preview(client, "mode-project", previewInput)).rejects.toMatchObject({ status: 403 });
    expect(await ProjectPurchaseOrderModeDecisionModel.countDocuments()).toBe(0);
    expect(await AuditEventModel.countDocuments()).toBe(0);
  });

  it("blocks calculations when the approved quantity exceeds its saved unit precision", async () => {
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "mode-round" },
      { $set: { "estimateSnapshot.lineItems.0.quantity": 2.001 } });
    const preview = await service.preview(buyer, "mode-project", previewInput);
    expect(preview).toMatchObject({ preview: null, scopes: [], issues: [{ code: "APPROVED_QUANTITY_UNAVAILABLE" }] });
  });
});

describe("explicit unverified saved-value recovery", () => {
  const previewInput = { estimateSource: expectedEstimateSource, sourceLineItemKey: "approved-line",
    expectedVersion: 0, mode: "pmc" as const, quantity: "2", discountBps: 0, markupBasis: "starting" as const };
  const saveInput = { sourceLineItemKey: "approved-line", expectedVersion: 0,
    expectedEstimateSource, expectedRevisionDigest: approvedRevisionDigest,
    idempotencyKey: "recovery-decision-0001", mode: "pmc" as const, quantity: "2",
    discountBps: 0, markupBasis: "starting" as const, exceptionReason: null };

  it("exposes current mode candidates without making a raw rate change orderable", async () => {
    const observedDigest = await changeSavedPmcRateWithoutTimestamp(12_500);
    expect(observedDigest).not.toBe(approvedRevisionDigest);
    const before = await Promise.all([
      AiEstimatorKnowledgeRevisionModel.findById("revision-a").lean(),
      AiEstimatorKnowledgeSectionModel.find({ revisionId: "revision-a" }).sort({ sectionKey: 1 }).lean()
    ]);
    const modes = await mongoose.connection.transaction((session) => resolvePurchaseOrderModes("mode-project", source, session));
    expect(modes.get("approved-line")).toMatchObject({ state: "unavailable", options: [], preview: null,
      issues: [{ code: "PINNED_DIGEST_MISMATCH" }], revision: { contentDigest: approvedRevisionDigest },
      integrity: { status: "mismatch", activatedDigest: approvedRevisionDigest, observedDigest,
        candidateAvailability: expect.arrayContaining([{ key: "pmc", label: "PMC", available: true, issues: [] }]) } });
    await expect(service.preview(buyer, "mode-project", previewInput))
      .rejects.toMatchObject({ status: 422, code: "PURCHASE_ORDER_MODE_RECOVERY_REQUIRED" });
    await expect(service.preview(buyer, "mode-project", { ...previewInput, expectedObservedDigest: "0".repeat(64) }))
      .rejects.toMatchObject({ status: 409, code: "PURCHASE_ORDER_MODE_OBSERVED_DIGEST_CONFLICT" });
    const preview = await service.preview(buyer, "mode-project", { ...previewInput, expectedObservedDigest: observedDigest });
    expect(preview).toMatchObject({ integrity: { status: "mismatch", activatedDigest: approvedRevisionDigest,
      observedDigest }, preview: { mode: "pmc", baseCostPaise: 25_000, adjustedCostPaise: 27_500 },
      scopes: [{ scope: "pmc", baseRatePaise: 12_500 }], issues: [] });
    expect(await Promise.all([
      AiEstimatorKnowledgeRevisionModel.findById("revision-a").lean(),
      AiEstimatorKnowledgeSectionModel.find({ revisionId: "revision-a" }).sort({ sectionKey: 1 }).lean()
    ])).toEqual(before);
    expect(await ProjectPurchaseOrderModeDecisionModel.countDocuments()).toBe(0);
    expect(await AuditEventModel.countDocuments()).toBe(0);
  });

  it("pins both digests with reason, actor, CAS and idempotency, then blocks later drift", async () => {
    const observedDigest = await changeSavedPmcRateWithoutTimestamp(12_500);
    const recovery = { expectedObservedDigest: observedDigest,
      reason: "Buyer reviewed the currently saved PMC calculation.", acknowledge: true as const };
    await expect(service.save(buyer, "mode-project", saveInput))
      .rejects.toMatchObject({ status: 422, code: "PURCHASE_ORDER_MODE_RECOVERY_REQUIRED" });
    await expect(service.save(buyer, "mode-project", { ...saveInput, recovery: { ...recovery,
      expectedObservedDigest: "0".repeat(64) } }))
      .rejects.toMatchObject({ status: 409, code: "PURCHASE_ORDER_MODE_OBSERVED_DIGEST_CONFLICT" });
    expect(await ProjectPurchaseOrderModeDecisionModel.countDocuments()).toBe(0);
    const configurationBefore = await Promise.all([
      AiEstimatorKnowledgeRevisionModel.findById("revision-a").lean(),
      AiEstimatorKnowledgeSectionModel.find({ revisionId: "revision-a" }).sort({ sectionKey: 1 }).lean()
    ]);
    const first = await service.save(buyer, "mode-project", { ...saveInput, recovery });
    expect(first).toMatchObject({ mode: "pmc", version: 1, revisionDigest: approvedRevisionDigest,
      integrityBasis: { kind: "observed_unverified", activatedDigest: approvedRevisionDigest,
        observedDigest, reason: recovery.reason, actorId: buyer.id, acknowledgedAt: at.toISOString() } });
    expect(await service.save(buyer, "mode-project", { ...saveInput, recovery })).toEqual(first);
    await expect(service.save(buyer, "mode-project", { ...saveInput, quantity: "3", recovery }))
      .rejects.toMatchObject({ status: 409, code: "IDEMPOTENCY_KEY_CONFLICT" });
    await expect(service.save(buyer, "mode-project", { ...saveInput,
      idempotencyKey: "recovery-decision-0002", recovery }))
      .rejects.toMatchObject({ status: 409, code: "PURCHASE_ORDER_MODE_VERSION_CONFLICT" });
    const ready = await mongoose.connection.transaction((session) => resolvePurchaseOrderModes("mode-project", source, session));
    expect(ready.get("approved-line")).toMatchObject({ state: "ready", revision: { contentDigest: approvedRevisionDigest },
      options: [{ key: "pmc" }], preview: { baseCostPaise: 25_000 },
      integrity: { status: "mismatch", activatedDigest: approvedRevisionDigest, observedDigest } });
    expect(await AuditEventModel.countDocuments({ action: "project_purchase_order_mode_decision_saved" })).toBe(1);
    expect(await Promise.all([
      AiEstimatorKnowledgeRevisionModel.findById("revision-a").lean(),
      AiEstimatorKnowledgeSectionModel.find({ revisionId: "revision-a" }).sort({ sectionKey: 1 }).lean()
    ])).toEqual(configurationBefore);
    await changeSavedPmcRateWithoutTimestamp(13_000);
    const stale = await mongoose.connection.transaction((session) => resolvePurchaseOrderModes("mode-project", source, session));
    expect(stale.get("approved-line")).toMatchObject({ state: "unavailable", options: [], preview: null,
      issues: [{ code: "RECOVERY_OBSERVED_DIGEST_CHANGED" }] });
  });

  it("rejects recovery on verified content and preserves normal decisions without a basis", async () => {
    await expect(service.preview(buyer, "mode-project", { ...previewInput,
      expectedObservedDigest: approvedRevisionDigest })).rejects.toMatchObject({ status: 422,
      code: "PURCHASE_ORDER_MODE_RECOVERY_NOT_APPLICABLE" });
    await expect(service.save(buyer, "mode-project", { ...saveInput,
      recovery: { expectedObservedDigest: approvedRevisionDigest,
        reason: "Incorrectly requested recovery on verified content.", acknowledge: true } }))
      .rejects.toMatchObject({ status: 422, code: "PURCHASE_ORDER_MODE_RECOVERY_NOT_APPLICABLE" });
    const decision = await service.save(buyer, "mode-project", saveInput);
    expect(decision).not.toHaveProperty("integrityBasis");
    expect((await ProjectPurchaseOrderModeDecisionModel.findById(decision.id).lean())?.integrityBasis).toBeUndefined();
  });

  it("replaces a recovered decision with a verified choice after the original content returns", async () => {
    const observedDigest = await changeSavedPmcRateWithoutTimestamp(12_500);
    const recovered = await service.save(buyer, "mode-project", { ...saveInput,
      recovery: { expectedObservedDigest: observedDigest,
        reason: "Buyer reviewed the currently saved PMC calculation.", acknowledge: true } });
    expect(recovered.integrityBasis?.observedDigest).toBe(observedDigest);
    expect(await changeSavedPmcRateWithoutTimestamp(10_000)).toBe(approvedRevisionDigest);
    const stale = await mongoose.connection.transaction((session) => resolvePurchaseOrderModes("mode-project", source, session));
    expect(stale.get("approved-line")?.issues[0]?.code).toBe("RECOVERY_OBSERVED_DIGEST_CHANGED");
    const verified = await service.save(buyer, "mode-project", { ...saveInput,
      expectedVersion: 1, idempotencyKey: "recovery-decision-0002" });
    expect(verified).toMatchObject({ version: 2, revisionDigest: approvedRevisionDigest });
    expect(verified).not.toHaveProperty("integrityBasis");
    const persisted = await ProjectPurchaseOrderModeDecisionModel.findById(verified.id).lean();
    expect(persisted?.integrityBasis).toBeUndefined();
    const ready = await mongoose.connection.transaction((session) => resolvePurchaseOrderModes("mode-project", source, session));
    expect(ready.get("approved-line")).toMatchObject({ state: "ready", preview: { baseCostPaise: 20_000 } });
    expect(ready.get("approved-line")).not.toHaveProperty("integrity");
  });

  it("rejects an inconsistent current pointer and changed UOM but prices a current draft internally", async () => {
    const observedDigest = await changeSavedPmcRateWithoutTimestamp(12_500);
    await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: "revision-a" },
      { $set: { status: "superseded", version: 3 } });
    const superseded = await mongoose.connection.transaction((session) => resolvePurchaseOrderModes("mode-project", source, session));
    expect(superseded.get("approved-line")).toMatchObject({ state: "unavailable", options: [],
      issues: [{ code: "CONFIGURATION_REVISION_UNAVAILABLE" }] });
    await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: "revision-a" },
      { $set: { status: "active" } });
    await AiEstimatorKnowledgeUomModel.collection.updateOne({ _id: "mode-uom" }, { $set: { decimalScale: 3 } });
    const changedUom = await mongoose.connection.transaction((session) => resolvePurchaseOrderModes("mode-project", source, session));
    expect(changedUom.get("approved-line")?.issues[0]?.code).toBe("PINNED_UOM_CHANGED");
    expect(changedUom.get("approved-line")).not.toHaveProperty("integrity");
    await AiEstimatorKnowledgeUomModel.collection.updateOne({ _id: "mode-uom" }, { $set: { decimalScale: 2 } });
    await AiEstimatorKnowledgeRevisionModel.collection.updateOne({ _id: "revision-a" },
      { $set: { status: "draft", version: 2 } });
    await AiEstimatorKnowledgeMainLineModel.collection.updateOne({ _id: "line-a" }, { $set: {
      status: "draft", activeRevisionId: null, draftRevisionId: "revision-a"
    } });
    const draftSource = { ...source, allLineItems: [{ ...source.allLineItems[0]!,
      sourceRevisionStatus: "draft" as const, sourceRevisionVersion: 2 }] };
    const draft = await mongoose.connection.transaction((session) => resolvePurchaseOrderModes("mode-project", draftSource, session));
    expect(draft.get("approved-line")).toMatchObject({ state: "selection_required",
      revision: { status: "draft", contentDigest: observedDigest } });
    expect(draft.get("approved-line")).not.toHaveProperty("integrity");
  });

  it("keeps the existing reasoned manual exception available on a mismatched revision", async () => {
    await changeSavedPmcRateWithoutTimestamp(12_500);
    const exception = await service.save(buyer, "mode-project", { ...saveInput,
      mode: null, quantity: null,
      exceptionReason: "Buyer will use explicit vendor terms while the saved values are unverified." });
    expect(exception).toMatchObject({ mode: null, revisionId: null, revisionDigest: null });
    expect(exception).not.toHaveProperty("integrityBasis");
    const resolution = await mongoose.connection.transaction((session) => resolvePurchaseOrderModes("mode-project", source, session));
    expect(resolution.get("approved-line")).toMatchObject({ state: "exception", options: [],
      integrity: { status: "mismatch" } });
  });
});

describe("transactional procurement mode decisions", () => {
  const save = { sourceLineItemKey: "approved-line", expectedVersion: 0, idempotencyKey: "mode-decision-0001",
    expectedEstimateSource, expectedRevisionDigest: approvedRevisionDigest,
    mode: "pmc" as const, quantity: "2", discountBps: 0, markupBasis: "starting" as const, exceptionReason: null };
  it("enforces project-scoped role, CAS, idempotency, audit, and pending-request freeze", async () => {
    await expect(service.save(other, "mode-project", save)).rejects.toMatchObject({ status: 403 });
    await expect(service.save(client, "mode-project", save)).rejects.toMatchObject({ status: 403 });
    const configurationBefore = await Promise.all([
      AiEstimatorKnowledgeRevisionModel.findById("revision-a").lean(),
      AiEstimatorKnowledgeSectionModel.find({ revisionId: "revision-a" }).sort({ sectionKey: 1 }).lean(),
      AiEstimatorKnowledgePriceVersionModel.findById("price-version").lean(),
      AiEstimatorKnowledgeTaxVersionModel.findById("tax-version").lean()
    ]);
    const first = await service.save(buyer, "mode-project", save);
    expect(first).toMatchObject({ version: 1, mode: "pmc", quantity: "2", revisionId: "revision-a" });
    expect(await service.save(buyer, "mode-project", save)).toEqual(first);
    await expect(service.save(buyer, "mode-project", { ...save, quantity: "3" })).rejects.toMatchObject({ status: 409,
      code: "IDEMPOTENCY_KEY_CONFLICT" });
    await expect(service.save(buyer, "mode-project", { ...save, idempotencyKey: "mode-decision-0002" }))
      .rejects.toMatchObject({ status: 409, code: "PURCHASE_ORDER_MODE_VERSION_CONFLICT" });
    expect(await AuditEventModel.countDocuments({ action: "project_purchase_order_mode_decision_saved" })).toBe(1);
    const second = await service.save(buyer, "mode-project", { ...save, expectedVersion: 1,
      idempotencyKey: "mode-decision-0003", quantity: "2.00", discountBps: 250 });
    expect(second).toMatchObject({ version: 2, quantity: "2", discountBps: 250 });
    expect(await ProjectPurchaseOrderModeDecisionModel.countDocuments({ projectId: "mode-project" })).toBe(1);
    expect(await ProjectPurchaseOrderModeDecisionReceiptModel.countDocuments({ projectId: "mode-project" })).toBe(2);
    const configurationAfter = await Promise.all([
      AiEstimatorKnowledgeRevisionModel.findById("revision-a").lean(),
      AiEstimatorKnowledgeSectionModel.find({ revisionId: "revision-a" }).sort({ sectionKey: 1 }).lean(),
      AiEstimatorKnowledgePriceVersionModel.findById("price-version").lean(),
      AiEstimatorKnowledgeTaxVersionModel.findById("tax-version").lean()
    ]);
    expect(configurationAfter).toEqual(configurationBefore);
    await ProjectPurchaseOrderRequestModel.collection.insertOne({ _id: "pending-mode-order", projectId: "mode-project",
      status: "pending_approval" });
    await expect(service.save(buyer, "mode-project", { ...save, expectedVersion: 2,
      idempotencyKey: "mode-decision-0004" })).rejects.toMatchObject({ status: 409, code: "PURCHASE_ORDER_MODE_REQUEST_PENDING" });
  });

  it("uses the approved fractional quantity and rejects a changed quantity at either service entry point", async () => {
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "mode-round" },
      { $set: { "estimateSnapshot.lineItems.0.quantity": 2.5 } });
    const approved = await EstimateClientReviewRoundModel.findById("mode-round").lean();
    const previewInput = { estimateSource: expectedEstimateSource, sourceLineItemKey: save.sourceLineItemKey,
      expectedVersion: 0, mode: save.mode, quantity: "2.50", discountBps: 0, markupBasis: save.markupBasis };
    const preview = await service.preview(buyer, "mode-project", previewInput);
    expect(preview.preview).toMatchObject({ quantity: "2.5", baseCostPaise: 25_000 });
    for (const quantity of ["2", "2.51"]) {
      await expect(service.preview(buyer, "mode-project", { ...previewInput, quantity }))
        .rejects.toMatchObject({ status: 422, code: "PURCHASE_ORDER_MODE_QUANTITY_MISMATCH" });
      await expect(service.save(buyer, "mode-project", { ...save, quantity }))
        .rejects.toMatchObject({ status: 422, code: "PURCHASE_ORDER_MODE_QUANTITY_MISMATCH" });
    }
    expect(await ProjectPurchaseOrderModeDecisionModel.countDocuments()).toBe(0);
    expect(await ProjectPurchaseOrderModeDecisionReceiptModel.countDocuments()).toBe(0);
    const saved = await service.save(buyer, "mode-project", { ...save, quantity: "2.50" });
    expect(saved).toMatchObject({ version: 1, quantity: "2.5" });
    expect(await EstimateClientReviewRoundModel.findById("mode-round").lean()).toEqual(approved);
  });

  it("requires reconfirming an older decision at the approved quantity before new BOQ dispatch", async () => {
    const first = await service.save(buyer, "mode-project", save);
    await ProjectPurchaseOrderModeDecisionModel.collection.updateOne({ _id: first.id }, { $set: { quantity: "1" } });
    const baskets = createProcurementBasketService();
    const stale = await baskets.get(buyer, "mode-project", "basket-a");
    expect(stale).toMatchObject({ boqReady: false, workingTotalComplete: false, adjustedCostPaise: 0, lines: [{
      approvedQuantity: "2", baseUnitRatePaise: null, mode: {
        state: "unavailable", issues: [{ code: "PURCHASE_ORDER_MODE_QUANTITY_MISMATCH" }], preview: null,
        decision: { id: first.id, version: first.version, quantity: "1" },
        options: [{ key: "pmc" }], availability: expect.arrayContaining([{ key: "pmc", label: "PMC", available: true, issues: [] }])
      }
    }] });
    expect(() => buildBasketBoqLines(stale, [{ sourceLineItemKey: save.sourceLineItemKey,
      description: "POP", quantityMilliUnits: 2000, scopeType: "execution", targetDate: "2026-12-01", deliveryLocation: "Site" }]))
      .toThrowError(expect.objectContaining({ code: "PROCUREMENT_BASKET_MODE_REQUIRED" }));
    expect((await ProjectPurchaseOrderModeDecisionModel.findById(first.id).lean())?.quantity).toBe("1");

    const preview = await service.preview(buyer, "mode-project", {
      estimateSource: expectedEstimateSource, sourceLineItemKey: save.sourceLineItemKey,
      expectedVersion: first.version, mode: save.mode, quantity: "2", discountBps: 0, markupBasis: save.markupBasis
    });
    expect(preview.preview).toMatchObject({ quantity: "2", adjustedCostPaise: 22_000 });
    await service.save(buyer, "mode-project", { ...save, expectedVersion: first.version, idempotencyKey: "reconfirm-qty-001" });
    expect(await baskets.get(buyer, "mode-project", "basket-a")).toMatchObject({ boqReady: true, adjustedCostPaise: 22_000,
      lines: [{ mode: { decision: { id: first.id, version: 2, quantity: "2" } } }] });
  });

  it("keeps a frozen issued BOQ and older decision intact while rejecting a new confirmation", async () => {
    const first = await service.save(buyer, "mode-project", save);
    await ProjectPurchaseOrderModeDecisionModel.collection.updateOne({ _id: first.id }, { $set: { quantity: "1" } });
    await createFrozenModeEnquiry("quantity-history", "issued");
    const history = await ProcurementBasketBoqRevisionModel.findById("quantity-history-boq").lean();
    await expect(service.save(buyer, "mode-project", { ...save, expectedVersion: first.version, idempotencyKey: "issued-qty-001" }))
      .rejects.toMatchObject({ status: 409, code: "PROCUREMENT_EXECUTION_MODE_LOCKED" });
    expect(await ProcurementBasketBoqRevisionModel.findById("quantity-history-boq").lean()).toEqual(history);
    expect((await ProjectPurchaseOrderModeDecisionModel.findById(first.id).lean())?.quantity).toBe("1");
  });

  it("permits a reasoned historical exception when the pinned revision is missing, then a versioned clear", async () => {
    const savedRevision = await AiEstimatorKnowledgeRevisionModel.findById("revision-a").lean();
    if (!savedRevision) throw new Error("Missing revision fixture.");
    await AiEstimatorKnowledgeRevisionModel.collection.deleteOne({ _id: "revision-a" });
    const exception = await service.save(buyer, "mode-project", { ...save, mode: null, quantity: null,
      exceptionReason: "The archived approved revision is unavailable; vendor terms are explicit." });
    expect(exception).toMatchObject({ version: 1, mode: null, revisionId: null,
      exceptionReason: expect.stringContaining("unavailable") });
    const resolution = await mongoose.connection.transaction((session) => resolvePurchaseOrderModes("mode-project", source, session));
    expect(resolution.get("approved-line")?.state).toBe("exception");
    await expect(service.save(buyer, "mode-project", { ...save, expectedVersion: 1,
      idempotencyKey: "mode-decision-0002", mode: "pmc", quantity: "2" }))
      .rejects.toMatchObject({ status: 409, code: "PURCHASE_ORDER_MODE_SOURCE_CONFLICT" });
    await AiEstimatorKnowledgeRevisionModel.collection.insertOne(savedRevision);
    const restored = await mongoose.connection.transaction((session) => resolvePurchaseOrderModes("mode-project", source, session));
    expect(restored.get("approved-line")?.state).toBe("selection_required");
    const cleared = await service.save(buyer, "mode-project", { ...save, expectedVersion: 1,
      idempotencyKey: "mode-decision-0003", mode: null, quantity: null, exceptionReason: null });
    expect(cleared).toMatchObject({ version: 2, mode: null, exceptionReason: null });
  });

  it("rejects a stale approved round or revision digest before persisting a new decision", async () => {
    const before = await EstimateModel.findById("mode-estimate").lean();
    await expect(service.save(buyer, "mode-project", { ...save, idempotencyKey: "source-cas-0000",
      expectedEstimateSource: undefined as never })).rejects.toMatchObject({ status: 400, code: "VALIDATION_ERROR" });
    await expect(service.save(buyer, "mode-project", { ...save, idempotencyKey: "source-cas-0004",
      expectedRevisionDigest: undefined })).rejects.toMatchObject({ status: 400, code: "VALIDATION_ERROR" });
    await expect(service.save(buyer, "mode-project", { ...save, idempotencyKey: "source-cas-0001",
      expectedEstimateSource: { ...expectedEstimateSource, estimateReviewRoundId: "prior-round" } }))
      .rejects.toMatchObject({ status: 409, code: "PURCHASE_ORDER_MODE_SOURCE_CONFLICT" });
    await expect(service.save(buyer, "mode-project", { ...save, idempotencyKey: "source-cas-0002",
      expectedEstimateSource, expectedRevisionDigest: "0".repeat(64) }))
      .rejects.toMatchObject({ status: 409, code: "PURCHASE_ORDER_MODE_SOURCE_CONFLICT" });
    expect(await EstimateModel.findById("mode-estimate").lean()).toEqual(before);
    expect(await ProjectPurchaseOrderModeDecisionModel.countDocuments()).toBe(0);
    expect(await ProjectPurchaseOrderModeDecisionReceiptModel.countDocuments()).toBe(0);
    expect(await AuditEventModel.countDocuments()).toBe(0);
    const revision = await AiEstimatorKnowledgeRevisionModel.findById("revision-a").lean();
    if (!revision?.contentDigest) throw new Error("Missing approved Configuration digest fixture.");
    const saved = await service.save(buyer, "mode-project", { ...save, idempotencyKey: "source-cas-0003",
      expectedEstimateSource, expectedRevisionDigest: revision.contentDigest });
    expect(saved).toMatchObject({ version: 1, revisionDigest: revision.contentDigest });
  });
});

describe("approved In-house component scope", { timeout: 30000 }, () => {
  it("prices each approved estimation tier independently of retained default Configuration", async () => {
    const scoped = (rate: number) => ({ ...advanced, modeCalculations: {
      ...advanced.modeCalculations, pmc: { ...settings, baseRatePaise: rate }
    } });
    await saveCurrentDraft({ ...scoped(11000), tierConfigurations: {
      default: { applicability: "configured", payload: scoped(990000) },
      premium: { applicability: "configured", payload: scoped(23000) },
      functional: { applicability: "configured", payload: scoped(37000) }
    } });
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "revision-b-overview" }, { $set: {
      "payload.applicableTiers": ["signature", "premium", "functional"]
    } });
    const estimatesBefore = await EstimateModel.find().lean();
    const roundsBefore = await EstimateClientReviewRoundModel.find().lean();
    const proposals = new Map([["approved-line", { mode: "pmc" as const, quantity: "2", discountBps: 0,
      markupBasis: "starting" as const, exceptionReason: null }]]);
    const previews = new Map<string, unknown>();
    for (const [modeTier, rate] of [["signature", 11000], ["premium", 23000], ["functional", 37000]] as const) {
      const approved = { ...source, allLineItems: source.allLineItems.map(line => ({ ...line, modeTier })) };
      const resolved = await mongoose.connection.transaction(session => resolvePurchaseOrderModes("mode-project", approved, session, { at, proposals }));
      expect(resolved.get("approved-line")).toMatchObject({ state: "ready", preview: {
        baseCostPaise: rate * 2, settings: { scopes: [{ baseRatePaise: rate }] }
      } });
      previews.set(modeTier, resolved.get("approved-line")!.preview);
    }
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "revision-b-advanced" }, { $set: {
      "payload.tierConfigurations.default.payload.modeCalculations.pmc.baseRatePaise": 880000
    } });
    for (const modeTier of ["signature", "premium", "functional"] as const) {
      const approved = { ...source, allLineItems: source.allLineItems.map(line => ({ ...line, modeTier })) };
      const resolved = await mongoose.connection.transaction(session => resolvePurchaseOrderModes("mode-project", approved, session, { at, proposals }));
      expect(resolved.get("approved-line")!.preview).toEqual(previews.get(modeTier));
    }
    expect(await EstimateModel.find().lean()).toEqual(estimatesBefore);
    expect(await EstimateClientReviewRoundModel.find().lean()).toEqual(roundsBefore);
    expect(await ProjectPurchaseOrderModeDecisionModel.countDocuments()).toBe(0);
  });

  it("enforces current In-house visibility across basket, preparation, previews and historical snapshots without replacing approved IDs", async () => {
    const { AiEstimatorKnowledgeBasketModel } = await import("../src/models/AiEstimatorKnowledgeBasket.js");
    const { AiEstimatorKnowledgeSubBasketModel } = await import("../src/models/AiEstimatorKnowledgeSubBasket.js");
    const { createProjectPurchaseOrderPreparationService, buildProjectPurchaseOrderPreparation } = await import("../src/services/project-purchase-order-preparation.service.js");
    const { projectCurrentProcurementSnapshots } = await import("../src/services/procurement-in-house-visibility.service.js");
    await AiEstimatorKnowledgeBasketModel.collection.insertOne({ _id: "usage-components", name: "Component targets", status: "active", version: 1 } as never);
    await AiEstimatorKnowledgeSubBasketModel.collection.insertMany([
      { _id: "approved-target", basketId: "usage-components", name: "Approved target", status: "active" },
      { _id: "new-target", basketId: "usage-components", name: "New target", status: "active" }
    ] as never[]);
    const component = (id: string, subBasketId: string, baseRatePaise: number) => ({ id, basketId: "usage-components", subBasketId,
      inclusions: [], exclusions: [], labor: { ...settings, baseRatePaise }, material: { ...settings, baseRatePaise: baseRatePaise * 2 } });
    const components = [component("approved-component", "approved-target", 1000), component("new-preset-component", "new-target", 9000)];
    await saveCurrentDraft({ ...advanced, inHouseComponents: components, inHouseUsage: "estimator", inHousePresetComponentIds: ["new-preset-component"],
      tierConfigurations: { default: { applicability: "configured", payload: { inHouseUsage: "execution", inHousePresetComponentIds: [] } } } });
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "mode-round" }, { $set: {
      "estimateSnapshot.lineItems.0.classification": "special", "estimateSnapshot.lineItems.0.pricingMode": "in_house",
      "estimateSnapshot.lineItems.0.rateSource": "manual", "estimateSnapshot.lineItems.0.selectedInHouseComponentIds": ["approved-component"],
      "estimateSnapshot.selectedMainBasketIds": ["basket-a"],
      "estimateSnapshot.selectedMainBasketClassifications": [{ mainBasketId: "basket-a", classification: "special" }]
    } });
    await seedSecondApprovedProject();
    const roundsBefore = await EstimateClientReviewRoundModel.find().lean();
    const baskets = createProcurementBasketService();
    for (const [projectId, estimateId, roundId, quantity] of [["mode-project", "mode-estimate", "mode-round", "2"],
      ["mode-project-b", "mode-estimate-b", "mode-round-b", "3"]]) {
      const initial = await baskets.get(buyer, projectId!, "basket-a");
      await service.save(buyer, projectId!, { sourceLineItemKey: "approved-line", expectedVersion: 0,
        expectedEstimateSource: { estimateId: estimateId!, estimateVersion: 1, estimateReviewRoundId: roundId! },
        expectedRevisionDigest: initial.lines[0]!.mode!.revision!.contentDigest, idempotencyKey: `usage-${projectId}`,
        mode: "in_house", quantity: quantity!, discountBps: 0, markupBasis: "starting", exceptionReason: null });
    }
    const estimatesBefore = await EstimateModel.find().lean();
    const hidden = await baskets.get(buyer, "mode-project", "basket-a");
    expect(hidden).toMatchObject({ adjustedCostPaise: 6600, workingTotalPaise: 8250, approvedEstimatePaise: 100000,
      lines: [{ mode: { inHouseComponentVisibility: "hidden", preview: { components: [], settings: { scopes: [] } } } }] });
    expect(hidden.lines[0]?.biddingReference).toMatchObject({ state: "unavailable", code: "BIDDING_DEFAULT_COMPONENTS_UNAVAILABLE" });
    expect(hidden).not.toHaveProperty("inHouseComponentBreakdown");
    expect(JSON.stringify(hidden)).not.toContain("approved-component");
    expect((await baskets.list(buyer, "mode-project")).modeGroups[0]).not.toHaveProperty("inHouseComponentBreakdown");
    const preparation = await createProjectPurchaseOrderPreparationService().get(buyer, "mode-project");
    expect(preparation.estimateLines[0]).not.toHaveProperty("selectedInHouseComponentIds");
    const draftPreview = await service.preview(buyer, "mode-project", { estimateSource: expectedEstimateSource, sourceLineItemKey: "approved-line",
      expectedVersion: 1, mode: "in_house", quantity: "2", discountBps: 0, markupBasis: "starting" });
    expect(draftPreview).toMatchObject({ scopes: [], preview: { adjustedCostPaise: 6600, components: [], settings: { scopes: [] } } });
    const raw = await mongoose.connection.transaction(session => buildProjectPurchaseOrderPreparation("mode-project", session));
    expect(raw.estimateLines[0]!.selectedInHouseComponentIds).toEqual(["approved-component"]);
    const snapshot = { sourceLineItemKey: "approved-line", source: "configuration" as const, roomId: null, roomName: "Living",
      mainBasketId: "basket-a", mainBasketName: "Owner", subBasketId: "sub-a", subBasketName: "Owner sub", mainLineId: "line-a", mainLineName: "POP",
      approvedQuantity: "2", approvedUnit: "sq ft", approvedAmountPaise: 100000, referenceAsOf: at.toISOString(),
      mode: raw.estimateLines[0]!.mode!, actualChildren: [], actualTotals: { netPaise: 100, gstPaise: 0, totalPaise: 100 }, actualNetMinusConfiguredCostPaise: -6500 };
    const snapshotBefore = structuredClone(snapshot);
    const hiddenHistorical = await mongoose.connection.transaction(session => projectCurrentProcurementSnapshots([snapshot], expectedEstimateSource, session));
    expect(hiddenHistorical[0]!.mode.preview!.components).toEqual([]);
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "revision-b-advanced" }, { $set: {
      "payload.inHouseUsage": "execution", "payload.tierConfigurations.default.payload.inHouseUsage": "estimator"
    } });
    const visible = await baskets.get(buyer, "mode-project", "basket-a");
    expect(visible.inHouseComponentBreakdown).toMatchObject({ adjustedCostPaise: 6600,
      subBaskets: [{ contributions: [{ componentId: "approved-component" }] }] });
    expect(visible.workingTotalPaise).toBe(hidden.workingTotalPaise);
    expect((await baskets.get(buyer, "mode-project-b", "basket-a")).adjustedCostPaise).toBe(9000);
    const visibleHistorical = await mongoose.connection.transaction(session => projectCurrentProcurementSnapshots([snapshot], expectedEstimateSource, session));
    expect(visibleHistorical[0]!.mode.preview!.components[0]!.componentId).toBe("approved-component");
    const missingTier = await mongoose.connection.transaction(session => projectCurrentProcurementSnapshots([{ ...snapshot, modeTier: "premium" }], expectedEstimateSource, session));
    expect(missingTier[0]!.mode).toMatchObject({ inHouseComponentVisibility: "hidden", preview: { components: [] } });
    const missingLineage = await mongoose.connection.transaction(session => projectCurrentProcurementSnapshots([snapshot], { ...expectedEstimateSource, estimateReviewRoundId: null }, session));
    expect(missingLineage[0]!.mode.preview!.components).toEqual([]);
    const retainedTier = await mongoose.connection.transaction(session => projectCurrentProcurementSnapshots([{ ...snapshot, modeTier: "signature" }],
      { ...expectedEstimateSource, estimateReviewRoundId: null }, session));
    expect(retainedTier[0]!.mode.preview!.components[0]!.componentId).toBe("approved-component");
    expect(snapshot).toEqual(snapshotBefore);
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "revision-b-advanced" }, { $set: { "payload.inHousePresetComponentIds": ["missing"] } });
    const invalid = await baskets.get(buyer, "mode-project", "basket-a");
    expect(invalid.lines[0]!.mode).toMatchObject({ inHouseComponentVisibility: "hidden", inHouseComponentVisibilityIssue: { code: "IN_HOUSE_USAGE_INVALID" } });
    expect(invalid.lines[0]!.mode!.preview!.components).toEqual([]);
    expect(await EstimateClientReviewRoundModel.find().lean()).toEqual(roundsBefore);
    expect(await EstimateModel.find().lean()).toEqual(estimatesBefore);
  });

  it("projects current foreign component targets from approved selections without changing source ownership or another project", async () => {
    const { AiEstimatorKnowledgeBasketModel } = await import("../src/models/AiEstimatorKnowledgeBasket.js");
    const { AiEstimatorKnowledgeSubBasketModel } = await import("../src/models/AiEstimatorKnowledgeSubBasket.js");
    await AiEstimatorKnowledgeBasketModel.collection.insertOne({ _id: "foreign-component-basket", name: "Finishing", status: "active", version: 1 } as never);
    await AiEstimatorKnowledgeSubBasketModel.collection.insertOne({ _id: "foreign-component-sub", basketId: "foreign-component-basket", name: "Decorative finish", status: "active" } as never);
    await saveCurrentDraft({ ...advanced, inHouseComponents: [{ id: "finish-component", basketId: "foreign-component-basket", subBasketId: "foreign-component-sub",
      inclusions: [], exclusions: [], labor: { ...settings, baseRatePaise: 1000 }, material: { ...settings, baseRatePaise: 2000 } }] });
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "mode-round" }, { $set: {
      "estimateSnapshot.lineItems.0.classification": "special", "estimateSnapshot.lineItems.0.pricingMode": "in_house",
      "estimateSnapshot.lineItems.0.rateSource": "manual", "estimateSnapshot.lineItems.0.selectedInHouseComponentIds": ["finish-component"],
      "estimateSnapshot.selectedMainBasketIds": ["basket-a"],
      "estimateSnapshot.selectedMainBasketClassifications": [{ mainBasketId: "basket-a", classification: "special" }]
    } });
    await seedSecondApprovedProject();
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "mode-round-b" }, { $set: {
      "estimateSnapshot.selectedMainBasketClassifications": [{ mainBasketId: "basket-a", classification: "special" }]
    } });
    const baskets = createProcurementBasketService();
    const initial = await baskets.get(buyer, "mode-project", "basket-a");
    expect(initial).not.toHaveProperty("inHouseComponentBreakdown");
    expect(initial.lines[0]?.mode).toMatchObject({ state: "selection_required", decision: null });
    const saved = await service.save(buyer, "mode-project", { sourceLineItemKey: "approved-line", expectedVersion: 0,
      expectedEstimateSource, expectedRevisionDigest: initial.lines[0]!.mode!.revision!.contentDigest,
      idempotencyKey: "component-breakdown-a", mode: "in_house", quantity: "2", discountBps: 0, markupBasis: "starting", exceptionReason: null });
    const otherInitial = await baskets.get(buyer, "mode-project-b", "basket-a");
    await service.save(buyer, "mode-project-b", { sourceLineItemKey: "approved-line", expectedVersion: 0,
      expectedEstimateSource: { estimateId: "mode-estimate-b", estimateVersion: 1, estimateReviewRoundId: "mode-round-b" },
      expectedRevisionDigest: otherInitial.lines[0]!.mode!.revision!.contentDigest,
      idempotencyKey: "component-breakdown-b", mode: "in_house", quantity: "3", discountBps: 0, markupBasis: "starting", exceptionReason: null });
    const detail = await baskets.get(buyer, "mode-project", "basket-a");
    expect(detail.inHouseComponentBreakdown).toMatchObject({ complete: true, adjustedCostPaise: 6600, sellingPaise: 8250,
      subBaskets: [{ basketId: "foreign-component-basket", basketName: "Finishing", subBasketId: "foreign-component-sub", subBasketName: "Decorative finish",
        contributions: [{ sourceLineItemKey: "approved-line", componentId: "finish-component", quantity: "2" }] }] });
    expect(detail).toMatchObject({ id: "basket-a", approvedEstimatePaise: 100000, adjustedCostPaise: 6600, committedNetPaise: 0 });
    expect(detail.lines[0]).toMatchObject({ sourceLineItemKey: "approved-line", subBasketId: "sub-a" });
    expect((await baskets.get(buyer, "mode-project-b", "basket-a")).inHouseComponentBreakdown)
      .toMatchObject({ adjustedCostPaise: 9000, sellingPaise: 11250, subBaskets: [{ contributions: [{ quantity: "3" }] }] });
    const list = await baskets.list(buyer, "mode-project");
    expect(list.modeGroups[0]!.inHouseComponentBreakdown).toEqual(detail.inHouseComponentBreakdown);
    expect(list.baskets[0]).not.toHaveProperty("inHouseComponentBreakdown");
    await AiEstimatorKnowledgeSubBasketModel.collection.updateOne({ _id: "foreign-component-sub" }, { $set: { name: "Renamed finish" } });
    const renamed = await baskets.get(buyer, "mode-project", "basket-a");
    expect(renamed.inHouseComponentBreakdown!.subBaskets[0]!.subBasketName).toBe("Renamed finish");
    expect(renamed.preparationDigest).toBe(detail.preparationDigest);
    await expect(service.save(buyer, "mode-project", { sourceLineItemKey: "approved-line", expectedVersion: saved.version,
      expectedEstimateSource, expectedRevisionDigest: renamed.lines[0]!.mode!.revision!.contentDigest,
      idempotencyKey: "component-breakdown-pmc", mode: "pmc", quantity: "2", discountBps: 0, markupBasis: "starting", exceptionReason: null }))
      .rejects.toMatchObject({ status: 422, code: "PROCUREMENT_EXECUTION_MODE_CONFLICT" });
    const changed = await baskets.get(buyer, "mode-project", "basket-a");
    expect(changed.inHouseComponentBreakdown).toEqual(renamed.inHouseComponentBreakdown);
    expect(changed.lines[0]!.mode!.preview!.mode).toBe("in_house");
    expect(changed.approvedEstimatePaise).toBe(100000);
    expect((await baskets.get(buyer, "mode-project-b", "basket-a")).inHouseComponentBreakdown?.adjustedCostPaise).toBe(9000);
    await AiEstimatorKnowledgeSubBasketModel.collection.updateOne({ _id: "foreign-component-sub" }, { $set: { basketId: "wrong-parent" } });
    expect((await baskets.get(buyer, "mode-project-b", "basket-a")).inHouseComponentBreakdown)
      .toMatchObject({ complete: false, adjustedCostPaise: null, subBaskets: [], unavailableSourceLineItemKeys: ["approved-line"] });
  });

  it("retains the approved tier and resolves its current component costs without borrowing Signature or legacy budgets", async () => {
    const { AiEstimatorKnowledgeBasketModel } = await import("../src/models/AiEstimatorKnowledgeBasket.js");
    const { AiEstimatorKnowledgeSubBasketModel } = await import("../src/models/AiEstimatorKnowledgeSubBasket.js");
    await AiEstimatorKnowledgeBasketModel.collection.insertOne({ _id: "tier-component-basket", name: "Component basket", status: "active", version: 1 } as never);
    await AiEstimatorKnowledgeSubBasketModel.collection.insertOne({ _id: "tier-component-sub", basketId: "tier-component-basket", name: "Finish" } as never);
    const component = (labor: number, material: number) => ({ id: "same-id", basketId: "tier-component-basket", subBasketId: "tier-component-sub",
      inclusions: [{ id: "included", name: "Tier scope", selected: true }], exclusions: [],
      labor: { ...settings, baseRatePaise: labor }, material: { ...settings, baseRatePaise: material } });
    await saveCurrentDraft({ ...advanced, inHouseComponents: [component(9900, 8800)], inHouseUsage: "estimator", inHousePresetComponentIds: ["same-id"], tierConfigurations: {
      default: { applicability: "configured", payload: { ...advanced, inHouseComponents: [component(99000, 88000)] } },
      premium: { applicability: "configured", payload: { ...advanced, inHouseComponents: [component(4500, 9500)], inHouseUsage: "execution", inHousePresetComponentIds: [] } }
    } });
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "revision-b-overview" }, { $set: { "payload.applicableTiers": ["signature", "premium"] } });
    await AiEstimatorKnowledgePriceVersionModel.collection.updateOne({ _id: "price-version" }, { $set: { revisionId: "revision-b" } });
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "mode-round" }, { $set: {
      "estimateSnapshot.lineItems.0.modeTier": "premium", "estimateSnapshot.lineItems.0.classification": "special",
      "estimateSnapshot.lineItems.0.pricingMode": "in_house", "estimateSnapshot.lineItems.0.rateSource": "manual",
      "estimateSnapshot.lineItems.0.selectedInHouseComponentIds": ["same-id"]
    } });
    const { procurementItemSourceSnapshot } = await import("../src/services/procurement.service.js");
    const approved = await mongoose.connection.transaction(session => procurementItemSourceSnapshot("mode-project", session));
    expect(approved.allLineItems[0]).toMatchObject({ modeTier: "premium", selectedInHouseComponentIds: ["same-id"] });
    const proposals = new Map([["approved-line", { mode: "in_house" as const, quantity: "2", discountBps: 0, markupBasis: "starting" as const, exceptionReason: null }]]);
    const children = [{ id: "child-a", sourceLineItemKey: "approved-line", vendorId: "vendor-a", uomId: "mode-uom" }];
    const resolved = await mongoose.connection.transaction(session => resolvePurchaseOrderModes("mode-project", approved, session, { at, proposals, children }));
    expect(resolved.get("approved-line")).toMatchObject({ state: "ready", inHouseComponentVisibility: "visible", preview: { baseCostPaise: 28_000,
      settings: { scopes: [{ componentId: "same-id", baseRatePaise: 4500 }, { componentId: "same-id", baseRatePaise: 9500 }] } } });
    expect(resolved.get("approved-line")?.priceReferences["child-a"]?.unitPricePaise).toBeNull();
    expect(resolved.get("approved-line")?.priceReferences["child-a"]?.issues.length).toBeGreaterThan(0);
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "revision-b-advanced" }, { $set: { "payload.tierConfigurations.premium.payload.inHouseComponents": [] } });
    const missing = await mongoose.connection.transaction(session => resolvePurchaseOrderModes("mode-project", approved, session, { at, proposals }));
    expect(missing.get("approved-line")?.preview).toBeNull();
    expect(missing.get("approved-line")?.availability.find(mode => mode.key === "in_house")?.available).toBe(false);
  });

  it.each(["missing", "deselected"])("does not fall back to configured Signature when the approved tier is %s", async condition => {
    await saveCurrentDraft({ ...advanced, ...(condition === "deselected" ? { tierConfigurations: {
      functional: { applicability: "configured", payload: advanced }
    } } : {}) });
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "revision-b-overview" }, { $set: { "payload.applicableTiers": condition === "missing" ? ["signature", "functional"] : ["signature"] } });
    const selected = { ...source, allLineItems: source.allLineItems.map(line => ({ ...line, modeTier: "functional" as const })) };
    const resolved = await mongoose.connection.transaction(session => resolvePurchaseOrderModes("mode-project", selected, session, { at }));
    expect(resolved.get("approved-line")).toMatchObject({ state: "unavailable", preview: null, options: [], issues: [{ code: "CONFIGURATION_TIER_UNAVAILABLE" }] });
  });

  it("carries approved IDs into procurement, excludes newly added components, and blocks removed selections", async () => {
    const { AiEstimatorKnowledgeBasketModel } = await import("../src/models/AiEstimatorKnowledgeBasket.js");
    const { AiEstimatorKnowledgeSubBasketModel } = await import("../src/models/AiEstimatorKnowledgeSubBasket.js");
    await AiEstimatorKnowledgeBasketModel.collection.insertOne({ _id: "component-basket", name: "Component basket", status: "active", version: 1 } as never);
    await AiEstimatorKnowledgeSubBasketModel.collection.insertMany([
      { _id: "component-sub-a", basketId: "component-basket", name: "Selected" },
      { _id: "component-sub-b", basketId: "component-basket", name: "Excluded" }
    ] as never[]);
    const component = (id: string, subBasketId: string, base: number) => ({ id, basketId: "component-basket", subBasketId,
      inclusions: [], exclusions: [], labor: { ...settings, baseRatePaise: base }, material: { ...settings, baseRatePaise: base } });
    const selected = component("selected", "component-sub-a", 1000);
    const excluded = component("excluded", "component-sub-b", 9000);
    await saveCurrentDraft({ ...advanced, inHouseComponents: [selected, excluded] });
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "mode-round" }, { $set: {
      "estimateSnapshot.lineItems.0.classification": "special", "estimateSnapshot.lineItems.0.pricingMode": "in_house",
      "estimateSnapshot.lineItems.0.rateSource": "manual", "estimateSnapshot.lineItems.0.selectedInHouseComponentIds": ["selected"]
    } });
    const { procurementItemSourceSnapshot } = await import("../src/services/procurement.service.js");
    const approved = await mongoose.connection.transaction((session) => procurementItemSourceSnapshot("mode-project", session));
    expect(approved.allLineItems[0]).toHaveProperty("selectedInHouseComponentIds", ["selected"]);
    const proposal = new Map([["approved-line", { mode: "in_house" as const, quantity: "2", discountBps: 0, markupBasis: "starting" as const, exceptionReason: null }]]);
    const first = await mongoose.connection.transaction((session) => resolvePurchaseOrderModes("mode-project", approved, session, { at, proposals: proposal }));
    expect(first.get("approved-line")).toMatchObject({ state: "ready", preview: { baseCostPaise: 4000,
      settings: { scopes: [{ componentId: "selected", scope: "in_house_labor" }, { componentId: "selected", scope: "in_house_material" }] } } });
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "revision-b-advanced" }, { $set: { "payload.inHouseComponents": [excluded] } });
    const missing = await mongoose.connection.transaction((session) => resolvePurchaseOrderModes("mode-project", approved, session, { at, proposals: proposal }));
    expect(missing.get("approved-line")?.preview).toBeNull();
    expect(missing.get("approved-line")?.options.some((option) => option.key === "in_house")).toBe(false);
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "revision-b-advanced" }, { $set: { "payload.inHouseComponents": [selected, excluded] } });
    await AiEstimatorKnowledgeBasketModel.collection.updateOne({ _id: "component-basket" }, { $set: { status: "inactive" } });
    const inactive = await mongoose.connection.transaction((session) => resolvePurchaseOrderModes("mode-project", approved, session, { at, proposals: proposal }));
    expect(inactive.get("approved-line")?.preview).toBeNull();
  });
});

describe("approved execution policy", () => {
  async function useExecution() {
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "mode-round" }, { $set: {
      "estimateSnapshot.lineItems.0.pricingMode": "sub_vendor", "estimateSnapshot.lineItems.0.classification": "standard"
    } });
    return { ...source, allLineItems: [{ ...source.allLineItems[0]!, approvedPricingMode: "sub_vendor" as const }] };
  }
  const previewInput = { estimateSource: expectedEstimateSource, sourceLineItemKey: "approved-line", expectedVersion: 0,
    mode: "sub_vendor" as const, quantity: "2", discountBps: 0, markupBasis: "starting" as const };
  const decisionInput = (revisionDigest: string, mode: "pmc" | "sub_vendor" | "in_house", key: string, version = 0) => ({
    expectedEstimateSource, sourceLineItemKey: "approved-line", expectedVersion: version,
    expectedRevisionDigest: revisionDigest, idempotencyKey: key, mode, quantity: "2", discountBps: 0,
    markupBasis: "starting" as const, exceptionReason: null
  });
  async function resolution(current = source) {
    return (await mongoose.connection.transaction(session => resolvePurchaseOrderModes("mode-project", current, session))).get("approved-line")!;
  }
  async function configureExecutionComponents() {
    const { AiEstimatorKnowledgeBasketModel } = await import("../src/models/AiEstimatorKnowledgeBasket.js");
    const { AiEstimatorKnowledgeSubBasketModel } = await import("../src/models/AiEstimatorKnowledgeSubBasket.js");
    await AiEstimatorKnowledgeBasketModel.collection.insertOne({ _id: "execution-components", name: "Execution", status: "active", version: 1 } as never);
    await AiEstimatorKnowledgeSubBasketModel.collection.insertOne({ _id: "execution-sub", basketId: "execution-components", name: "Labor and material", status: "active", version: 1 } as never);
    await saveCurrentDraft({ ...advanced, subVendorMarginBps: 3000,
      modeCalculations: { ...advanced.modeCalculations, sub_vendor: settings },
      inHouseUsage: "execution", inHousePresetComponentIds: ["execution-component"],
      inHouseComponents: [{ id: "execution-component", basketId: "execution-components", subBasketId: "execution-sub",
        inclusions: [], exclusions: [], labor: { ...settings, baseRatePaise: 2000 }, material: { ...settings, baseRatePaise: 3000 } }],
      tierConfigurations: { default: { applicability: "configured", payload: {
        subVendorMarginBps: 3000, modeCalculations: { sub_vendor: { ...settings, baseRatePaise: 8000 } },
        inHouseUsage: "execution", inHousePresetComponentIds: ["execution-component"],
        inHouseComponents: [{ id: "execution-component", basketId: "execution-components", subBasketId: "execution-sub",
          inclusions: [], exclusions: [], labor: { ...settings, baseRatePaise: 1200 }, material: { ...settings, baseRatePaise: 2300 } }]
      } } }
    });
  }

  it.each(["signature", "premium", "functional"] as const)("uses Default aggregate bases independently of the %s estimate tier", async tier => {
    await useExecution();
    const scoped = { subVendorMarginBps: 3000, modeCalculations: { sub_vendor: settings,
      in_house_labor: { ...settings, baseRatePaise: 21000 }, in_house_material: { ...settings, baseRatePaise: 34000 } } };
    await saveCurrentDraft({ ...scoped, tierConfigurations: {
      premium: { applicability: "configured", payload: scoped }, functional: { applicability: "configured", payload: scoped },
      default: { applicability: "configured", payload: { subVendorMarginBps: 3000, modeCalculations: {
        sub_vendor: { ...settings, baseRatePaise: 8000 }, in_house_labor: { ...settings, baseRatePaise: 1100 },
        in_house_material: { ...settings, baseRatePaise: 2300 } } } }
    } });
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "revision-b-overview" }, { $set: { "payload.applicableTiers": ["signature", "premium", "functional"] } });
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "mode-round" }, { $set: {
      "estimateSnapshot.lineItems.0.modeTier": tier, "estimateSnapshot.lineItems.0.quantity": 1.25 } });
    const baskets = createProcurementBasketService();
    const before = await baskets.get(buyer, "mode-project", "basket-a");
    await service.save(buyer, "mode-project", { ...decisionInput(before.lines[0]!.mode!.revision!.contentDigest!, "in_house", `default-${tier}`), quantity: "1.25" });
    const saved = await baskets.get(buyer, "mode-project", "basket-a");
    expect(saved.lines[0]?.biddingReference).toMatchObject({ state: "ready", unitRatePaise: 3400, totalPaise: 4250,
      provenance: { configurationScope: "default" } });
    expect(saved.lines[0]?.mode?.preview?.baseCostPaise).toBe(68750);
  });

  it.each(["missing", "not_configured", "missing_material", "wrong_component", "incompatible_reference"])("reports unavailable Default bidding costs for %s without changing order mode", async condition => {
    await useExecution(); await configureExecutionComponents();
    const basket = await createProcurementBasketService().get(buyer, "mode-project", "basket-a");
    await service.save(buyer, "mode-project", decisionInput(basket.lines[0]!.mode!.revision!.contentDigest!, "in_house", `default-invalid-${condition}`));
    const path = "payload.tierConfigurations.default";
    if (condition === "missing") await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "revision-b-advanced" }, { $unset: { [path]: "" } });
    else await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "revision-b-advanced" }, { $set: condition === "not_configured"
      ? { [`${path}.applicability`]: "not_configured" } : condition === "missing_material"
        ? { [`${path}.payload.inHouseComponents.0.material`]: null } : condition === "wrong_component"
          ? { [`${path}.payload.inHouseComponents.0.id`]: "another-component", [`${path}.payload.inHousePresetComponentIds`]: ["another-component"] }
          : { [`${path}.payload.inHouseComponents.0.basketId`]: "missing-basket" } });
    const saved = await createProcurementBasketService().get(buyer, "mode-project", "basket-a");
    expect(saved.lines[0]?.mode?.state).toBe("ready");
    expect(saved.lines[0]?.mode?.preview?.baseCostPaise).toBe(10000);
    expect(saved.lines[0]?.biddingReference?.state).toBe("unavailable");
  });

  it("refreshes Default-only changes and snapshot digests without changing tier execution costs", async () => {
    await useExecution(); await configureExecutionComponents(); await activateCurrentDraft();
    const baskets = createProcurementBasketService();
    const before = await baskets.get(buyer, "mode-project", "basket-a");
    await service.save(buyer, "mode-project", decisionInput(before.lines[0]!.mode!.revision!.contentDigest!, "sub_vendor", "default-refresh"));
    const first = await baskets.get(buyer, "mode-project", "basket-a");
    const frozen = buildBasketBoqLines(first, [{ sourceLineItemKey: "approved-line" }]);
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "revision-b-advanced" }, { $set: {
      "payload.tierConfigurations.default.payload.modeCalculations.sub_vendor.baseRatePaise": 9100 } });
    await activateCurrentDraft();
    const changed = await baskets.get(buyer, "mode-project", "basket-a");
    expect(changed.lines[0]?.biddingReference).toMatchObject({ state: "ready", unitRatePaise: 9100, totalPaise: 18200 });
    expect(changed.preparationDigest).not.toBe(first.preparationDigest);
    expect(changed.lines[0]?.mode?.preview).toEqual(first.lines[0]?.mode?.preview);
    expect(frozen[0]?.biddingReference).toMatchObject({ unitRatePaise: 8000, totalPaise: 16000 });
  });

  it("uses Default component visibility while keeping its aggregate price", async () => {
    await useExecution(); await configureExecutionComponents();
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "revision-b-advanced" }, { $set: {
      "payload.tierConfigurations.default.payload.inHouseUsage": "estimator" } });
    const before = await createProcurementBasketService().get(buyer, "mode-project", "basket-a");
    await service.save(buyer, "mode-project", decisionInput(before.lines[0]!.mode!.revision!.contentDigest!, "in_house", "default-hidden"));
    const saved = await createProcurementBasketService().get(buyer, "mode-project", "basket-a");
    expect(saved.lines[0]?.biddingReference).toMatchObject({ state: "ready", unitRatePaise: 3500, totalPaise: 7000,
      provenance: { configurationScope: "default", components: [], breakdownVisibility: "hidden" } });
  });

  it("keeps PMC fixed and never infers execution from an absent approved mode", async () => {
    expect((await resolution()).executionPolicy).toEqual({ intent: "pmc", allowedModes: ["pmc"] });
    await expect(service.preview(buyer, "mode-project", previewInput)).rejects.toMatchObject({ code: "PROCUREMENT_EXECUTION_MODE_CONFLICT" });
    await expect(service.save(buyer, "mode-project", decisionInput(approvedRevisionDigest, "sub_vendor", "blocked-source-mode")))
      .rejects.toMatchObject({ code: "PROCUREMENT_EXECUTION_MODE_CONFLICT" });
    const missing = { ...source, allLineItems: [{ ...source.allLineItems[0]!, approvedPricingMode: undefined }] };
    const result = (await mongoose.connection.transaction(session => resolvePurchaseOrderModes("mode-project", missing, session))).get("approved-line");
    expect(result).toMatchObject({ state: "unavailable", executionPolicy: { intent: "unrecorded", allowedModes: [] }, preview: null });
    expect(await ProjectPurchaseOrderModeDecisionModel.countDocuments()).toBe(0);
  });

  it("keeps execution unselected until a source-compatible decision is saved", async () => {
    const current = await useExecution();
    const digest = await enableSavedSubVendorScope();
    const before = await EstimateClientReviewRoundModel.findById("mode-round").lean();
    const pending = (await mongoose.connection.transaction(session => resolvePurchaseOrderModes("mode-project", current, session))).get("approved-line")!;
    expect(pending).toMatchObject({ state: "selection_required", decision: null, preview: null,
      executionPolicy: { intent: "execution", allowedModes: ["sub_vendor", "in_house"] } });
    const preview = await service.preview(buyer, "mode-project", previewInput);
    expect(preview.preview).toMatchObject({ mode: "sub_vendor", baseCostPaise: 20000, adjustedCostPaise: 22000 });
    expect(await ProjectPurchaseOrderModeDecisionModel.countDocuments()).toBe(0);
    await service.save(buyer, "mode-project", decisionInput(digest, "sub_vendor", "save-execution-choice"));
    const saved = (await mongoose.connection.transaction(session => resolvePurchaseOrderModes("mode-project", current, session))).get("approved-line")!;
    expect(saved).toMatchObject({ state: "ready", decision: { mode: "sub_vendor", version: 1 }, preview: { adjustedCostPaise: 22000 } });
    expect(await EstimateClientReviewRoundModel.findById("mode-round").lean()).toEqual(before);
    await expect(service.preview(buyer, "mode-project", { ...previewInput, expectedVersion: 1, mode: "pmc" }))
      .rejects.toMatchObject({ code: "PROCUREMENT_EXECUTION_MODE_CONFLICT" });
  });

  it("saves Procurement In-house presets without an approved In-house selection and keeps replay private", async () => {
    const current = await useExecution();
    await configureExecutionComponents();
    const pending = (await mongoose.connection.transaction(session => resolvePurchaseOrderModes("mode-project", current, session))).get("approved-line")!;
    expect(pending.availability.find(option => option.key === "in_house")?.available).toBe(true);
    const request = decisionInput(pending.revision!.contentDigest!, "in_house", "save-inhouse-execution");
    const saved = await service.save(buyer, "mode-project", request);
    expect(saved).not.toHaveProperty("selectedInHouseComponentIds");
    expect(await service.save(buyer, "mode-project", request)).toEqual(saved);
    expect(await ProjectPurchaseOrderModeDecisionModel.findById(saved.id).lean()).toMatchObject({ selectedInHouseComponentIds: ["execution-component"] });
    const resolved = (await mongoose.connection.transaction(session => resolvePurchaseOrderModes("mode-project", current, session))).get("approved-line")!;
    expect(resolved).toMatchObject({ state: "ready", decision: { selectedInHouseComponentIds: ["execution-component"] },
      preview: { mode: "in_house", baseCostPaise: 10000, adjustedCostPaise: 11000 } });
    const biddingReferenceSink = new Map<string, ProcurementBiddingBase>();
    await mongoose.connection.transaction(session => resolvePurchaseOrderModes("mode-project", current, session, { biddingReferenceSink }));
    expect(biddingReferenceSink.get("approved-line")).toMatchObject({ state: "ready", mode: "in_house", unitRatePaise: 3500,
      totalPaise: 7000, provenance: { configurationScope: "default", components: [{ componentId: "execution-component", kind: "labour", baseRatePaise: 1200 },
        { componentId: "execution-component", kind: "material", baseRatePaise: 2300 }] } });
    expect((await EstimateClientReviewRoundModel.findById("mode-round").lean())?.estimateSnapshot.lineItems[0]).not.toHaveProperty("selectedInHouseComponentIds");
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "revision-b-advanced" }, { $set: { "payload.inHousePresetComponentIds": [] } });
    const stale = (await mongoose.connection.transaction(session => resolvePurchaseOrderModes("mode-project", current, session))).get("approved-line")!;
    expect(stale.state).toBe("unavailable");
    expect(stale.preview).toBeNull();
    expect(stale.issues.some(issue => issue.code === "IN_HOUSE_COMPONENT_BASIS_CHANGED")).toBe(true);
  });

  it("applies exact-source project overrides to Sub-vendor previews and saves only", async () => {
    const current = await useExecution();
    await configureExecutionComponents();
    await ProcurementBasketBaseRateModel.create({ _id: "execution-rate", projectId: "mode-project", ...expectedEstimateSource,
      mainBasketId: "basket-a", sourceLineItemKey: "approved-line", overridePaise: 7000, version: 1, createdById: buyer.id, updatedById: buyer.id });
    const preview = await service.preview(buyer, "mode-project", previewInput);
    expect(preview.preview).toMatchObject({ mode: "sub_vendor", baseCostPaise: 14000, adjustedCostPaise: 15400 });
    const inHouse = await service.preview(buyer, "mode-project", { ...previewInput, mode: "in_house" });
    expect(inHouse.preview).toMatchObject({ baseCostPaise: 10000, adjustedCostPaise: 11000 });
    await service.save(buyer, "mode-project", decisionInput(preview.revision!.contentDigest!, "sub_vendor", "save-overridden-rate"));
    const saved = (await mongoose.connection.transaction(session => resolvePurchaseOrderModes("mode-project", current, session))).get("approved-line")!;
    expect(saved.preview).toEqual(preview.preview);
    const biddingReferenceSink = new Map<string, ProcurementBiddingBase>();
    await mongoose.connection.transaction(session => resolvePurchaseOrderModes("mode-project", current, session, { biddingReferenceSink }));
    expect(biddingReferenceSink.get("approved-line")).toMatchObject({ state: "ready", mode: "sub_vendor",
      unitRatePaise: 8000, totalPaise: 16000, quantity: "2", provenance: { configurationScope: "default", components: [{ kind: "unit", baseRatePaise: 8000 }] } });
    const basket = await createProcurementBasketService().get(buyer, "mode-project", "basket-a");
    expect(basket.lines[0]?.biddingReference).toEqual(biddingReferenceSink.get("approved-line"));
    expect((await AiEstimatorKnowledgeSectionModel.findById("revision-b-advanced").lean())?.payload.modeCalculations.sub_vendor.baseRatePaise).toBe(10000);
  });

  it.each(["award_pending", "issued"])("rejects execution changes for a %s source while preview leaves project epochs untouched", async status => {
    const before = await ProjectModel.findById("mode-project").lean();
    await service.preview(buyer, "mode-project", { ...previewInput, mode: "pmc" });
    expect(await ProjectModel.findById("mode-project").lean()).toEqual(before);
    await createFrozenModeEnquiry("execution-lock", status as "award_pending" | "issued");
    await expect(service.save(buyer, "mode-project", decisionInput(approvedRevisionDigest, "pmc", `blocked-${status}`)))
      .rejects.toMatchObject({ code: "PROCUREMENT_EXECUTION_MODE_LOCKED" });
    expect(await ProjectPurchaseOrderModeDecisionModel.countDocuments()).toBe(0);
    expect(await ProjectModel.findById("mode-project").lean()).toEqual(before);
  });
  it("rechecks the award lock when a concurrent submission wins the Project fence", async () => {
    let locked!: () => void;
    let release!: () => void;
    const entered = new Promise<void>(resolve => { locked = resolve; });
    const resume = new Promise<void>(resolve => { release = resolve; });
    const submission = mongoose.connection.transaction(async session => {
      await ProjectModel.updateOne({ _id: "mode-project" }, { $inc: { purchaseOrderApprovalEpoch: 1 } }, { session });
      locked();
      await resume;
      await createFrozenModeEnquiry("racing-award", "award_pending", session);
    });
    await entered;
    const saving = service.save(buyer, "mode-project", decisionInput(approvedRevisionDigest, "pmc", "concurrent-execution-save"))
      .then(value => ({ value }), error => ({ error }));
    const early = await Promise.race([saving, new Promise<string>(resolve => setTimeout(() => resolve("pending"), 100))]);
    release();
    await submission;
    const result = await saving;
    expect(early).not.toHaveProperty("value");
    expect(result).toMatchObject({ error: { status: 409, code: "PROCUREMENT_EXECUTION_MODE_LOCKED" } });
    expect(await ProjectPurchaseOrderModeDecisionModel.countDocuments()).toBe(0);
    expect(await ProjectPurchaseOrderModeDecisionReceiptModel.countDocuments()).toBe(0);
  });

});
