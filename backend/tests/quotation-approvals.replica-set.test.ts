import { FURNITURE_VISIT_FEE_LINE_ID, FURNITURE_VISIT_FEE_LABEL } from "../src/contracts/furniture-visit-fee.js";
import { acknowledgedHandoffFixture } from "./helpers/sales-design-handoff.js";
import { seedApprovedDesignSignoff } from "./fixtures/design-signoff.js";
import { layoutChoiceFixture, layoutLineageFixture } from "./fixtures/design-layout.js";
import { PDFDocument } from "pdf-lib";
import { Readable } from "node:stream";
import { quotationSnapshotDigest } from "../src/services/quotation-digest.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import mongoose from "mongoose";
import request from "supertest";
import { createEstimatesRouter } from "../src/routes/estimates.js";
import { createQuotationRouter } from "../src/routes/quotation.js";
import { errorHandler } from "../src/middleware/errors.js";
import { newQuotationLifecycle, newEstimationLifecycle } from "../src/domain/estimation-lifecycle.js";
import { createProjectDesignWorkflow } from "../src/domain/design-workflow.js";
import { sha256Hex } from "../src/domain/estimate-client-review.js";
import { QuotationUnlockReceiptModel } from "../src/models/QuotationUnlockReceipt.js";
import { DesignerAssignmentRequestModel } from "../src/models/DesignerAssignmentRequest.js";
import { ProjectWorkflowTaskModel } from "../src/models/ProjectWorkflowTask.js";
import { AiEstimatorKnowledgeBasketModel as Basket } from "../src/models/AiEstimatorKnowledgeBasket.js";
import { AiEstimatorKnowledgeSubBasketModel as SubBasket } from "../src/models/AiEstimatorKnowledgeSubBasket.js";
import { AiEstimatorKnowledgeMainLineModel as MainLine } from "../src/models/AiEstimatorKnowledgeMainLine.js";
import { AiEstimatorKnowledgeRevisionModel as Revision } from "../src/models/AiEstimatorKnowledgeRevision.js";
import { AiEstimatorKnowledgeSectionModel as Section } from "../src/models/AiEstimatorKnowledgeSection.js";
import { AiEstimatorKnowledgeUomModel as Uom } from "../src/models/AiEstimatorKnowledgeUom.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { EstimateExistingItemRevisionModel } from "../src/models/EstimateExistingItemRevision.js";
import { EstimateCustomCostRequestModel } from "../src/models/EstimateCustomCostRequest.js";
import { PrivateDesignerEstimateDraftModel } from "../src/models/PrivateDesignerEstimateDraft.js";
import { EstimateClientReviewRoundModel } from "../src/models/EstimateClientReviewRound.js";
import { EstimatePreparationSnapshotModel } from "../src/models/EstimatePreparationSnapshot.js";
import { DesignPlanReviewRoundModel } from "../src/models/DesignPlanReviewRound.js";
import { DesignWorkflowStateModel } from "../src/models/DesignWorkflowState.js";
import { EstimateDesignUploadModel } from "../src/models/EstimateDesignUpload.js";
import { EstimateDesignSourcePageModel } from "../src/models/EstimateDesignSourcePage.js";
import { EstimateDesignDrawingModel } from "../src/models/EstimateDesignDrawing.js";
import { EstimateDesignRevisionModel } from "../src/models/EstimateDesignRevision.js";
import { EstimateDesignExtractionJobModel } from "../src/models/EstimateDesignExtractionJob.js";
import { ProjectFinanceBucketModel } from "../src/models/ProjectFinanceBucket.js";
import { ensurePendingProjectFinanceBucket, openProjectFinanceBucket } from "../src/services/project-finance.service.js";
import { LeadModel } from "../src/models/Lead.js";
import { ProjectModel } from "../src/models/Project.js";
import { UserModel } from "../src/models/User.js";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { createMongoRepository } from "../src/repositories/mongo.js";
import { readMongoProjectStatusEstimateEvidence } from "../src/repositories/project-status.js";
import { createAuditService } from "../src/services/audit.service.js";
import { createEstimatePublicationService, type PublishEstimateToClientResult } from "../src/services/estimate-publication.service.js";
import { decideExistingEstimateRevision, unapprovedConfiguredAdditions } from "../src/services/estimate-existing-item-revision.service.js";
import { customCostCurrentFields, customCostEstimateTotals } from "../src/services/estimate-custom-costing-pricing.js";
import { estimatorCatalogueTierPricing, resolveEstimatorCatalogueLines } from "../src/services/estimator-catalogue.service.js";
import { createEstimateDecisionService } from "../src/services/estimate-decision.service.js";
import { createEstimateClientReviewService } from "../src/services/estimate-client-review.service.js";
import { createEstimateCollaborationService, resolveEstimationPreparationSource } from "../src/services/estimate-collaboration.service.js";
import { createEstimateCustomCostingService } from "../src/services/estimate-custom-costing.service.js";
import { createQuotationService } from "../src/services/quotation.service.js";
import { approvedProcurementSnapshotFromRows, createProcurementService, readProcurementDashboardApprovalRounds, readProcurementDashboardPortfolioReport } from "../src/services/procurement.service.js";
import { resolveApprovedProcurementCustomCosts } from "../src/services/procurement-custom-cost-source.service.js";
import { createProjectWorkflowService } from "../src/services/project-workflow.service.js";
import { createEstimateDesignService } from "../src/services/estimate-design.service.js";
import { createEstimatePlanDocumentService } from "../src/services/estimate-plan-document.service.js";
import { createDesignerAssignmentService } from "../src/services/designer-assignment.service.js";
import { assertDesignWorkflowSubmissionAllowed, createDesignWorkflowStateService } from "../src/services/design-workflow-state.service.js";
import type { EstimateClientReviewStorage } from "../src/services/estimate-client-review-storage.js";
import type { Storage } from "../src/storage/storage.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

const client = { id: "collab-client", name: "Test Client", email: "collab-client@example.test", role: "client" } as const;
const sales = { id: "collab-sales", name: "Test Sales", email: "collab-sales@example.test", role: "estimator_sales" } as const;
const unrelatedSales = { ...sales, id: "unrelated-sales", email: "unrelated-sales@example.test" };
const designer = { id: "collab-designer", name: "Test Designer", email: "collab-designer@example.test", role: "designer" } as const;
const secondaryDesigner = { ...designer, id: "secondary-designer", email: "secondary-designer@example.test" };
const unrelatedDesigner = { ...designer, id: "unrelated-designer", email: "unrelated-designer@example.test" };
const superAdmin = { id: "collab-super", name: "Test Super Admin", email: "collab-super@example.test", role: "super_admin" } as const;
const buyer = { id: "collab-procurement", name: "Test Procurement", email: "collab-procurement@example.test", role: "procurement" } as const;
const now = new Date("2026-10-13T10:00:00Z");
let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
const bytes = Buffer.from("%PDF-synthetic-test");
const storage = {
  savePdfSnapshot: vi.fn(async ({ filename }: { filename: string }) => ({ filename, storageReference: `test/${crypto.randomUUID()}`,
    mimeType: "application/pdf", byteSize: bytes.length, sha256: sha256Hex(bytes) })),
  deleteQuietly: vi.fn(async () => undefined),
  read: vi.fn(async () => bytes)
} as unknown as EstimateClientReviewStorage;
const audit = createAuditService(createMongoRepository());
const reviews = createEstimateClientReviewService({ storage });
const publication = createEstimatePublicationService({ audit, storage,
  pdf: { generate: vi.fn(async () => ({ filename: "test.pdf", bytes })) } as any,
  reviews: { ...reviews, resolveReviewAssignee: async () => ({ assignedAdminId: "collab-super", source: "super_admin_fallback" }) },
  deliverInitial: async () => { throw new Error("Synthetic delivery disabled"); }, now: () => now
});
const decisions = createEstimateDecisionService({ audit, reviews,
  estimateDesigns: { approvalReadinessForDecision: vi.fn() }, now: () => now });
const collaboration = createEstimateCollaborationService(audit);
const unusedProcurementStorage = async (): Promise<never> => { throw new Error("Read-only procurement tests must not access storage"); };
const procurement = createProcurementService({ audit, now: () => now, storage: {
  save: unusedProcurementStorage, saveGenerated: unusedProcurementStorage, read: unusedProcurementStorage,
  delete: unusedProcurementStorage, open: unusedProcurementStorage
} });

beforeAll(async () => {
  replica = await startMongoReplicaSet("quotation-approvals");
  await Promise.all([DesignerAssignmentRequestModel.syncIndexes(), EstimateModel.syncIndexes(), EstimateClientReviewRoundModel.syncIndexes(), EstimatePreparationSnapshotModel.syncIndexes(), QuotationUnlockReceiptModel.syncIndexes(), ProjectWorkflowTaskModel.syncIndexes()]);
}, 120_000);
afterAll(async () => { await replica?.stop(); });
beforeEach(async () => {
  await replica.clear();
  vi.clearAllMocks();
  await UserModel.insertMany([client, sales, designer].map((user) => ({ _id: user.id, name: user.name, email: user.email,
    emailNormalized: user.email, passwordHash: "synthetic", role: user.role, active: true, accountKind: "standard", version: 1 })));
  await ProjectModel.create({ _id: "collab-project", name: "Synthetic project", clientId: client.id,
    clientName: client.name, clientEmail: client.email, clientEmailNormalized: client.email, clientMobile: "0000000000",
    clientAddress: "Test location", location: "Test location", assignedEstimatorId: sales.id, status: "planning",
    plannedStartAt: now, plannedEndAt: now, estimationWorkflowVersion: 3, estimateRequirementsVersion: 0,
    designWorkflowStages: createProjectDesignWorkflow("collab-project") });
  await LeadModel.create({ _id: "collab-lead", ownerId: sales.id, projectId: "collab-project", clientName: client.name,
    clientEmail: client.email, clientMobile: "0000000000", projectName: "Synthetic project", location: "Test location",
    propertyType: "2BHK", source: "walk_in", stage: "new_lead", nextAction: "Estimation", nextActionAt: now });
  await EstimateModel.create({ _id: "collab-estimate", leadId: "collab-lead", ownerId: sales.id, projectId: "collab-project",
    propertyType: "2BHK", rooms: [{ id: "bedroom-1", label: "Bedroom 1" }], scopes: ["interiors"],
    lineItems: [{ id: "stable-line", source: "legacy", catalogueId: "legacy-item", roomName: "Bedroom 1", specification: "Wardrobe",
      unit: "sqft", rate: 100, quantity: 10, included: true, amount: 1000, amountPaise: 100000 }],
    subtotal: 1000, gst: 180, total: 1180, subtotalPaise: 100000, gstPaise: 18000, totalPaise: 118000,
    estimation: newQuotationLifecycle(), version: 1 });
});

async function publish() {
  const estimate = await EstimateModel.findById("collab-estimate").lean();
  return publication.publishEstimateToClient({ estimateId: "collab-estimate", leadId: "collab-lead", actorId: sales.id,
    expectedEstimateVersion: estimate!.version, expectedStatus: "draft", approveSales: true });
}
async function decide(round: { id: string; version: number }, decision: "approve" | "request_changes" = "approve") {
  return decisions.decide({ estimateId: "collab-estimate", round: { id: round.id, expectedVersion: round.version },
    decision, note: decision === "approve" ? "" : "Change the wardrobe", context: { actor: client, source: "client_portal", proof: null } });
}
async function preApprove() { const pre = await publish(); await decide(pre.clientReview); return pre; }
async function assignPrimary() {
  await ProjectModel.updateOne({ _id: "collab-project" }, { $set: { primaryDesignerId: designer.id, assignedDesignerIds: [designer.id] } });
  await EstimateModel.updateOne({ _id: "collab-estimate" }, { $set: {
    designPlanDesignerId: designer.id, designPlanStatus: "assigned", designPlanAssignedAt: now
  } });
}
async function approveAndPublishAddition(proposal: { id: string; expectedVersion: number; approverRole: string }) {
  const reviewer = proposal.approverRole === "super_admin" ? superAdmin : sales;
  if (reviewer === superAdmin) {
    await UserModel.updateOne({ _id: superAdmin.id }, { $setOnInsert: {
      name: superAdmin.name, email: superAdmin.email, emailNormalized: superAdmin.email, passwordHash: "synthetic",
      role: superAdmin.role, active: true, accountKind: "standard", version: 1
    } }, { upsert: true });
  }
  let published: PublishEstimateToClientResult | undefined;
  await decideExistingEstimateRevision(reviewer, proposal.id, {
    expectedVersion: proposal.expectedVersion, decision: "approve", note: "Reviewed the exact addition"
  }, { audit, publication: { async publishEstimateToClient(input) {
    published = await publication.publishEstimateToClient(input);
    return published;
  } } });
  if (!published) throw new Error("The fixture addition did not reach Client review.");
  return published;
}

async function publishDesigner() {
  const estimate = (await EstimateModel.findById("collab-estimate").lean())!;
  if ((await unapprovedConfiguredAdditions(estimate)).length) {
    const approved = await request(submissionServer()).post("/leads/collab-lead/estimate/submit").set("Authorization", "Bearer designer")
      .send({ expectedVersion: estimate.version, revisionReason: "Review the additional work." }).expect(200);
    return approveAndPublishAddition(approved.body.data.existingItemRevision);
  }
  return publication.publishEstimateToClient({ estimateId: "collab-estimate", leadId: "collab-lead", actorId: designer.id,
    expectedEstimateVersion: estimate.version, expectedStatus: "draft" });
}

function submissionServer(pdf = {} as any, reviewReaders = reviews) {
  const app = express();
  app.use(express.json());
  const auth = { authenticate: async (token: string) => token === "designer" ? designer :
    token === "secondary" ? secondaryDesigner : token === "unrelated" ? unrelatedDesigner :
    token === "unrelated-sales" ? unrelatedSales : token === "super-admin" ? superAdmin : token === "client" ? client : sales } as any;
  const leads = { get: async (_actor: unknown, leadId: string) => {
    const lead = await LeadModel.findById(leadId).lean();
    return { id: leadId, ownerId: lead?.ownerId ?? sales.id, projectId: lead?.projectId ?? "collab-project" };
  } } as any;
  app.use(createEstimatesRouter(auth, leads, pdf, {} as any, audit, publication, decisions, reviewReaders, {} as any));
  app.use(createQuotationRouter(auth, audit, pdf));
  app.use(errorHandler);
  return app;
}

async function designerAdditionInput(quantity: number) {
  const current = await EstimateModel.findById("collab-estimate").lean();
  const line = current!.lineItems[0]!;
  const ratePaise = line.rate! * 100;
  if (!(await MainLine.exists({ _id: "wall-paint" }))) await seedPaintCatalogue(ratePaise);
  const addition = current!.lineItems.find(item => item.mainLineId === "wall-paint");
  return { expectedVersion: current!.version, propertyType: "2BHK", rooms: [{ id: "bedroom-1", label: "Bedroom 1" }], scopes: ["interiors"],
      selectedMainBasketIds: ["paint"],
      lineItems: [
        { id: "stable-line", source: "legacy", catalogueId: "legacy-item", roomName: "Bedroom 1", specification: "Wardrobe",
          unit: "sqft", rate: line.rate, quantity: line.quantity, included: true },
        { ...(addition ? { id: addition.id } : {}), source: "configuration", catalogueId: "wall-paint",
          mainLineId: "wall-paint", roomId: "bedroom-1", roomName: "Bedroom 1",
          mainBasketId: "paint", subBasketId: "walls", revisionId: "paint-revision", uomId: "sqft", itemVersion: 1,
          revisionVersion: 1, pricingMode: "sub_vendor", modeTier: "signature", rateSource: "configuration",
          quantity: quantity - line.quantity, included: true, ratePaise }
      ] };
}

/** Set up a shared draft saved before the Add approval workflow was introduced. */
async function saveDesignerAddition(quantity: number) {
  const input = await designerAdditionInput(quantity);
  const source = (await resolveEstimatorCatalogueLines(["wall-paint"])).get("wall-paint")!;
  const row = input.lineItems[1]!;
  const ratePaise = estimatorCatalogueTierPricing(source.line, "signature")!.modeBaseRatesPaise.sub_vendor!;
  const amountPaise = Math.round(row.quantity * ratePaise);
  const current = (await EstimateModel.findById("collab-estimate").lean())!;
  const addition = { ...row, ...customCostCurrentFields(source), id: row.id ?? "estimate-line-legacy-paint-addition",
    itemType: "main_line", classification: "standard", customizationType: "standard", specification: null,
    ratePaise, rate: ratePaise / 100, amountPaise, amount: amountPaise / 100 };
  const fields = customCostEstimateTotals([current.lineItems[0], addition]);
  if (fields.pmcPaymentSummary === undefined) delete fields.pmcPaymentSummary;
  await EstimateModel.updateOne({ _id: current._id }, {
    $set: { ...fields, selectedMainBasketIds: ["paint"], selectedMainBasketClassifications: [{ mainBasketId: "paint", classification: "standard" }],
      "estimation.status": "draft", "estimation.designStartedAt": current.estimation?.designStartedAt ?? now.toISOString(),
      "estimation.salesApproval": null, "estimation.pendingReviewRoundId": null },
    $inc: { version: 1, "estimation.pricedRevision": 1, ...(!row.id ? { "estimation.designScopeRevision": 1 } : {}) }
  });
  return request(submissionServer()).get("/leads/collab-lead/estimate").set("Authorization", "Bearer designer").expect(200);
}

async function setHighValueQuotation() {
  await EstimateModel.updateOne({ _id: "collab-estimate" }, { $set: {
    "lineItems.0.rate": 200_000, "lineItems.0.amount": 2_000_000, "lineItems.0.amountPaise": 200_000_000,
    subtotal: 2_000_000, gst: 360_000, total: 2_360_000,
    subtotalPaise: 200_000_000, gstPaise: 36_000_000, totalPaise: 236_000_000
  } });
}

async function createAdditionalApprovedProject(suffix: string, quantity: number) {
  const projectId = `collab-project-${suffix}`;
  const leadId = `collab-lead-${suffix}`;
  const estimateId = `collab-estimate-${suffix}`;
  const project = await ProjectModel.findById("collab-project").lean();
  const lead = await LeadModel.findById("collab-lead").lean();
  const estimate = await EstimateModel.findById("collab-estimate").lean();
  const subtotal = 100 * quantity;
  const gst = subtotal * 18 / 100;
  await ProjectModel.create({ ...project, _id: projectId, name: `Synthetic project ${suffix}` });
  await LeadModel.create({ ...lead, _id: leadId, projectId, projectName: `Synthetic project ${suffix}` });
  await EstimateModel.create({ ...estimate, _id: estimateId, leadId, projectId,
    lineItems: estimate!.lineItems.map(line => ({ ...line, id: `stable-line-${suffix}`, quantity, amount: subtotal, amountPaise: subtotal * 100 })),
    subtotal, gst, total: subtotal + gst, subtotalPaise: subtotal * 100, gstPaise: gst * 100, totalPaise: (subtotal + gst) * 100 });
  const published = await publication.publishEstimateToClient({ estimateId, leadId, actorId: sales.id,
    expectedEstimateVersion: estimate!.version, expectedStatus: "draft", approveSales: true });
  await decisions.decide({ estimateId, round: { id: published.clientReview.id, expectedVersion: published.clientReview.version },
    decision: "approve", note: "", context: { actor: client, source: "client_portal", proof: null } });
  return { projectId, estimateId, reviewRoundId: published.clientReview.id };
}

async function seedPaintCatalogue(baseRatePaise = 1600) {
  await Basket.collection.insertOne({ _id: "paint" as never, name: "Painting", status: "active", displayOrder: 1, version: 1 });
  await SubBasket.collection.insertOne({ _id: "walls" as never, basketId: "paint", name: "Walls", status: "active", displayOrder: 1, version: 1 });
  await Uom.collection.insertOne({ _id: "sqft" as never, name: "sq-ft", code: "SQFT", decimalScale: 2, status: "active", version: 1 });
  await MainLine.collection.insertOne({ _id: "wall-paint" as never, name: "Wall paint", basketId: "paint", subBasketId: "walls",
    itemType: "main_line", status: "active", version: 1, activeRevisionId: "paint-revision", displayOrder: 1 });
  await Revision.collection.insertOne({ _id: "paint-revision" as never, mainLineId: "wall-paint", status: "active", revisionNumber: 1, version: 1 });
  await Section.collection.insertMany([
    { _id: "paint-overview" as never, mainLineId: "wall-paint", revisionId: "paint-revision", sectionKey: "overview",
      applicability: "configured", version: 1, payload: { uomId: "sqft", clientVisible: true, applicableTiers: ["signature"] } },
    { _id: "paint-advanced" as never, mainLineId: "wall-paint", revisionId: "paint-revision", sectionKey: "advanced",
      applicability: "configured", version: 1, payload: { subVendorMarginBps: 0, modeCalculations: { sub_vendor: { baseRatePaise } } } }
  ]);
}

async function createProcurementReader() {
  await UserModel.create({ _id: buyer.id, name: buyer.name, email: buyer.email, emailNormalized: buyer.email,
    passwordHash: "synthetic", role: buyer.role, active: true, accountKind: "standard", version: 1 });
}

describe("version 3 two-phase quotation approvals", () => {
  it("projects the Client-accepted visit immediately without changing the issued approval or pending Designer scope", async () => {
    const pre = await preApprove();
    await assignPrimary();
    const repository = createMongoRepository();
    const before = (await EstimateClientReviewRoundModel.findById(pre.clientReview.id).lean())!;
    const workingBefore = (await EstimateModel.findById("collab-estimate").lean())!;
    const accept = (eventId: string) => repository.runInTransaction(tx =>
      tx.acceptFurnitureVisitFee("collab-project", "collab-estimate", client.id, eventId, now.toISOString()));
    await accept("visit-accepted");
    await accept("visit-retry");
    const first = (await EstimateModel.findById("collab-estimate").lean())!;
    expect(first.version).toBe(workingBefore.version);
    expect(first.estimation).toEqual(workingBefore.estimation);
    expect(first.clientFurnitureVisitFee).toMatchObject({ actorId: client.id, eventId: "visit-accepted", sourceReviewRoundId: pre.clientReview.id });
    expect(first.lineItems).toEqual(workingBefore.lineItems);
    const assertQuote = async (roundId: string, totalPaise: number) => {
      const [view] = await reviews.listClientEstimates(client);
      expect(view.totalPaise).toBe(totalPaise);
      expect(view.currentFurnitureVisitQuote).toMatchObject({ sourceReviewRoundId: roundId, snapshot: { totalPaise } });
      expect(view.lineItems.filter((line: { id: string }) => line.id === FURNITURE_VISIT_FEE_LINE_ID))
        .toEqual([expect.objectContaining({ roomName: "Services", specification: FURNITURE_VISIT_FEE_LABEL,
          quantity: 1, amount: 3000, taxInclusiveAmountPaise: 354_000 })]);
    };
    await assertQuote(pre.clientReview.id, 472_000);
    const generate = vi.fn(async () => ({ bytes, filename: "furniture-estimate.pdf" }));
    const readClientPdf = vi.fn(async () => ({ bytes, filename: "historical.pdf", mimeType: "application/pdf" as const }));
    const http = request(submissionServer({ generate }, { ...reviews, readClientPdf }));
    await http.get("/client/estimates/collab-estimate/pdf").set("Authorization", "Bearer client").expect(200);
    await http.get("/estimates/collab-estimate/pdf").set("Authorization", "Bearer sales").expect(200);
    expect(generate).toHaveBeenCalledTimes(2);
    for (const [pdfInput] of generate.mock.calls as unknown as Array<[{ totalPaise: number; lineItems: unknown[] }]>) {
      expect(pdfInput).toMatchObject({ totalPaise: 472_000,
        lineItems: expect.arrayContaining([expect.objectContaining({ id: FURNITURE_VISIT_FEE_LINE_ID, amount: 3000 })]) });
    }
    await http.get("/client/estimates/collab-estimate/pdf").query({ roundId: pre.clientReview.id })
      .set("Authorization", "Bearer client").expect(200);
    expect(readClientPdf).toHaveBeenCalledWith(client, pre.clientReview.id);
    expect(generate).toHaveBeenCalledTimes(2);
    await saveDesignerAddition(12);
    await assertQuote(pre.clientReview.id, 472_000);
    const post = await publishDesigner();
    await assertQuote(pre.clientReview.id, 472_000);
    expect((await reviews.listClientEstimates(client))[0]!.publishedReview).toMatchObject({
      id: post.clientReview.id, status: "pending", snapshot: { totalPaise: 141_600 }
    });
    expect(await EstimateClientReviewRoundModel.findById(pre.clientReview.id).lean()).toEqual(before);
    await decide(post.clientReview);
    await assertQuote(post.clientReview.id, 495_600);
  });

  it("routes the initial change request to Sales and deduplicates a retry", async () => {
    const { clientReview } = await publish();
    await Promise.all([decide(clientReview, "request_changes"), decide(clientReview, "request_changes")]);
    const estimate = await EstimateModel.findById("collab-estimate").lean();
    expect(estimate!.reviews.filter(entry => entry.reviewRoundId === clientReview.id)).toHaveLength(1);
    expect(await reviews.currentClientFeedbackForEstimate(sales, "collab-estimate")).toMatchObject({ note: "Change the wardrobe" });
    expect((await reviews.listClientEstimates(client))[0]).toMatchObject({ changeRequest: { recipientRole: "estimator_sales", status: "sent" } });
  });

  it("keeps a post-approval request for the incoming Designer and preserves the approved snapshot", async () => {
    const { clientReview } = await preApprove();
    const approved = await EstimateClientReviewRoundModel.findById(clientReview.id).lean();
    await expect(decide(clientReview, "request_changes")).rejects.toMatchObject({ code: "ESTIMATE_NOT_REVIEWABLE" });
    const target = { id: clientReview.id, version: approved!.version };
    await decide(target, "request_changes");
    await decide(target, "request_changes");
    expect((await reviews.listClientEstimates(client))[0]).toMatchObject({ changeRequest: { recipientRole: "designer", status: "awaiting_designer" } });
    expect(await reviews.currentClientFeedbackForEstimate(sales, "collab-estimate")).toBeNull();
    await assignPrimary();
    expect(await reviews.currentClientFeedbackForEstimate(designer, "collab-estimate")).toMatchObject({ note: "Change the wardrobe", reviewRoundId: clientReview.id });
    expect((await reviews.listClientEstimates(client))[0]).toMatchObject({ changeRequest: { recipientRole: "designer", status: "sent" } });
    expect(await EstimateClientReviewRoundModel.findById(clientReview.id).lean()).toEqual(approved);
    const wrongClient = { ...client, id: "unrelated-client" };
    await expect(decisions.decide({ estimateId: "collab-estimate", round: { id: target.id, expectedVersion: target.version },
      decision: "request_changes", note: "Change the wardrobe", context: { actor: wrongClient, source: "client_portal", proof: null } }))
      .rejects.toMatchObject({ code: "ESTIMATE_NOT_FOUND" });
    await saveDesignerAddition(11);
    const post = await publishDesigner();
    await expect(decide(target, "request_changes")).rejects.toMatchObject({ code: "ESTIMATE_NOT_REVIEWABLE" });
    await decide(post.clientReview, "request_changes");
    expect(await reviews.currentClientFeedbackForEstimate(designer, "collab-estimate")).toMatchObject({ reviewRoundId: post.clientReview.id });
  });

  it("opens design on unchanged initial approval and requires reapproval only after a real Designer edit", async () => {
    const repository = createMongoRepository();
    await UserModel.create({ _id: superAdmin.id, name: superAdmin.name, email: superAdmin.email,
      emailNormalized: superAdmin.email, passwordHash: "synthetic", role: superAdmin.role, active: true, accountKind: "standard", version: 1 });
    const adminActor = (await repository.findUserById(superAdmin.id))!;
    const workflow = createProjectWorkflowService({
      storage: { read: async () => bytes } as never,
      mailer: { deliveryKind: "disabled" },
      portalUrl: "https://portal.example.test/client", audit, now: () => now
    });
    const assignments = createDesignerAssignmentService({ audit, now: () => now });
    const otherProject = await ProjectModel.findById("collab-project").lean();
    const otherLead = await LeadModel.findById("collab-lead").lean();
    const otherEstimate = await EstimateModel.findById("collab-estimate").lean();
    await ProjectModel.create({ ...otherProject, _id: "other-project", name: "Separate project" });
    await LeadModel.create({ ...otherLead, _id: "other-lead", projectId: "other-project" });
    await EstimateModel.create({ ...otherEstimate, _id: "other-estimate", leadId: "other-lead", projectId: "other-project",
      subtotal: 2000, gst: 360, total: 2360, subtotalPaise: 200000, gstPaise: 36000, totalPaise: 236000 });
    const otherBefore = await EstimateModel.findById("other-estimate").lean();
    await expect(workflow.assignDesigner(superAdmin, "collab-project", designer.id)).rejects.toMatchObject({ code: "DESIGNER_ACCEPTANCE_REQUIRED" });
    expect(await assignments.suggestions(superAdmin, "collab-project")).toMatchObject({ canRequest: false, sourceRevision: null });
    await expect(assignments.createRequest(superAdmin, "collab-project", {
      designerId: designer.id, expectedSourceRevision: "0".repeat(64), idempotencyKey: "before-approval"
    })).rejects.toMatchObject({ code: "DESIGN_ASSIGNMENT_SOURCE_CHANGED" });

    const pre = await preApprove();
    const initialApprovedAt = new Date(now.getTime() - 60 * 60 * 1000);
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: pre.clientReview.id as never }, { $set: { decidedAt: initialApprovedAt } });
    await EstimateModel.updateOne({ _id: "collab-estimate" }, { $set: { "estimation.preApproval.approvedAt": initialApprovedAt.toISOString() } });
    const initialRound = await EstimateClientReviewRoundModel.findById(pre.clientReview.id).lean();
    const initiallyApproved = await EstimateModel.findById("collab-estimate").lean();
    expect(initiallyApproved).toMatchObject({ status: "client_approved", designPlanStatus: "pending_assignment",
      estimation: { phase: "post", status: "draft", preApproval: { reviewRoundId: pre.clientReview.id } } });
    expect((await repository.findAdminProject(adminActor, "collab-project"))?.estimate).toMatchObject({
      status: "draft", canAssignDesigner: true, initialEstimateApproval: { reviewRoundId: pre.clientReview.id },
      approvedBaseline: { total: 1180 }
    });
    const suggestions = await assignments.suggestions(superAdmin, "collab-project");
    const assignmentInput = { designerId: designer.id, expectedSourceRevision: suggestions.sourceRevision!, idempotencyKey: "approved-request" };
    await expect(assignments.createRequest(designer, "collab-project", assignmentInput)).rejects.toMatchObject({ code: "FORBIDDEN" });
    const pendingAssignment = await assignments.createRequest(superAdmin, "collab-project", assignmentInput);
    expect(await ProjectModel.findById("collab-project").lean()).toMatchObject({ primaryDesignerId: null, assignedDesignerIds: [] });
    expect(await ProjectWorkflowTaskModel.countDocuments({ estimateId: "collab-estimate", kind: "design_plan_upload" })).toBe(0);
    await assignments.decideRequest(designer, pendingAssignment.id, {
      expectedVersion: pendingAssignment.version, decision: "accept", idempotencyKey: "approved-accept"
    });
    expect(await ProjectModel.findById("collab-project").lean()).toMatchObject({ primaryDesignerId: designer.id, assignedDesignerIds: [designer.id] });
    expect(await workflow.listDesignerTasks(designer)).toEqual([expect.objectContaining({
      estimateId: "collab-estimate", leadId: "collab-lead", quotationApproved: true,
      quotationApprovalState: "initial_current", requiresClientReapproval: false, canEditQuotation: true,
      rooms: [expect.objectContaining({ id: "bedroom-1" })], lineItems: [expect.objectContaining({ specification: "Wardrobe" })]
    })]);
    const initialTask = await ProjectWorkflowTaskModel.findOne({ estimateId: "collab-estimate", kind: "design_plan_upload" }).lean();
    expect(initialTask).toMatchObject({ assigneeUserId: designer.id, status: "open", openedAt: now });
    expect(initialTask!.openedAt.getTime()).toBeGreaterThan(initialApprovedAt.getTime());
    await expect(publishDesigner()).rejects.toMatchObject({ code: "QUOTATION_UNCHANGED" });
    expect(await EstimateClientReviewRoundModel.countDocuments()).toBe(1);

    await saveDesignerAddition(12);
    expect(await workflow.listDesignerTasks(designer)).toEqual([expect.objectContaining({
      quotationApproved: false, quotationApprovalState: "revision_draft", requiresClientReapproval: true
    })]);
    await expect(assertDesignWorkflowSubmissionAllowed(repository, "collab-project", { phase: "upload" }))
      .rejects.toMatchObject({ code: "DESIGN_WORKFLOW_BLOCKED" });
    const sent = await publishDesigner();
    expect(await EstimateClientReviewRoundModel.findById(sent.clientReview.id).lean()).toMatchObject({
      phase: "post", submittedById: superAdmin.id, salesApproval: null,
      estimateVersion: initiallyApproved!.version + 2
    });
    await decide(sent.clientReview, "request_changes");
    expect((await EstimateModel.findById("collab-estimate").lean())!.estimation).toMatchObject({
      status: "client_changes_requested", preApproval: initiallyApproved!.estimation.preApproval, finalApproval: null
    });
    await saveDesignerAddition(15);
    const resent = await publishDesigner();
    await expect(decide(sent.clientReview)).rejects.toMatchObject({ code: "ESTIMATE_NOT_REVIEWABLE" });
    await decide(resent.clientReview);
    const completed = await EstimateModel.findById("collab-estimate").lean();
    expect(completed).toMatchObject({ total: 1770, estimation: { status: "client_approved", editClosedAt: now.toISOString(),
      preApproval: initiallyApproved!.estimation.preApproval, finalApproval: { reviewRoundId: resent.clientReview.id } } });
    const task = await ProjectWorkflowTaskModel.findOne({ estimateId: "collab-estimate", kind: "design_plan_upload" }).lean();
    expect(task).toMatchObject({ assigneeUserId: designer.id, status: "open", openedAt: initialTask!.openedAt,
      dueAt: initialTask!.dueAt });
    expect(await workflow.listDesignerTasks(designer)).toEqual([expect.objectContaining({ quotationApproved: true,
      quotationApprovalState: "revision_current", requiresClientReapproval: false, canEditQuotation: true })]);
    await expect(decide(resent.clientReview)).rejects.toMatchObject({ code: "ESTIMATE_NOT_REVIEWABLE" });
    expect(await ProjectWorkflowTaskModel.countDocuments({ estimateId: "collab-estimate", kind: "design_plan_upload" })).toBe(1);
    expect(await ProjectWorkflowTaskModel.findById(task!._id).lean()).toEqual(task);
    expect(await EstimateClientReviewRoundModel.findById(pre.clientReview.id).lean()).toEqual(initialRound);
    expect(await EstimateModel.findById("other-estimate").lean()).toEqual(otherBefore);
    expect((await repository.findAdminProject(adminActor, "other-project"))?.estimate).toMatchObject({ canAssignDesigner: false, initialEstimateApproval: null });
    expect((await ProjectModel.findById("other-project").lean())!.primaryDesignerId).toBeNull();
  });

  it("separates primary Designer submission preparation from publication of a saved revision", async () => {
    const app = submissionServer();
    const detail = async (actor: string) => (await request(app).get("/leads/collab-lead/estimate").set("Authorization", `Bearer ${actor}`).expect(200)).body.data;
    expect((await detail("sales")).capabilities).toMatchObject({ canPublishQuotation: true, canPrepareQuotationSubmission: false });
    expect(await detail("designer")).toBeNull();
    const pre = await preApprove(); await assignPrimary();
    const approvedHistory = await EstimateClientReviewRoundModel.findById(pre.clientReview.id).lean();
    expect((await detail("sales")).capabilities).toMatchObject({ canPublishQuotation: false, canPrepareQuotationSubmission: false });
    expect((await detail("designer")).capabilities).toMatchObject({ canPublishQuotation: false, canPrepareQuotationSubmission: true });
    const saved = await saveDesignerAddition(11);
    expect(saved.body.data.capabilities).toMatchObject({ canPublishQuotation: true, canPrepareQuotationSubmission: true });
    expect((await detail("designer")).capabilities).toMatchObject({ canPublishQuotation: true, canPrepareQuotationSubmission: true });
    const post = await publishDesigner();
    expect((await detail("designer")).capabilities).toMatchObject({ canPublishQuotation: false, canPrepareQuotationSubmission: false });
    await decide(post.clientReview, "request_changes");
    expect((await detail("designer")).capabilities).toMatchObject({ canPublishQuotation: true, canPrepareQuotationSubmission: true });
    await saveDesignerAddition(12);
    const resubmitted = await publishDesigner();
    await decide(resubmitted.clientReview);
    expect((await detail("designer")).capabilities).toMatchObject({ canPublishQuotation: false, canPrepareQuotationSubmission: false });
    expect(await EstimateClientReviewRoundModel.findById(pre.clientReview.id).lean()).toEqual(approvedHistory);
  });

  it("honors a historical Sales revision request and preserves immutable approval history", async () => {
    const pre = await preApprove();
    await assignPrimary();
    const approvedHistory = await EstimateClientReviewRoundModel.findById(pre.clientReview.id).lean();
    const app = submissionServer();
    const path = "/leads/collab-lead/estimate";
    const revisionPath = path + "/sales-revision-request";
    const detail = async (actor: string) => (await request(app).get(path).set("Authorization", `Bearer ${actor}`).expect(200)).body.data;
    const clientRevision = (version: number, quantity: number, scopes = ["interiors"], included = true) => request(app).put(path)
      .set("Authorization", "Bearer sales").send({ expectedVersion: version, propertyType: "2BHK",
        rooms: [{ id: "bedroom-1", label: "Bedroom 1" }], scopes, lineItems: [
          { id: "stable-line", source: "legacy", catalogueId: "legacy-item", roomName: "Bedroom 1", specification: "Wardrobe",
            unit: "sqft", rate: 100, quantity, included }
        ] });
    const initialVersion = (await detail("sales")).version;
    expect((await detail("sales")).capabilities.canSaveEstimateDraft).toBe(false);
    await clientRevision(initialVersion, 11).expect(403);
    await request(app).post(path + "/submit").set("Authorization", "Bearer sales")
      .send({ expectedVersion: initialVersion }).expect(409);
    await request(app).post(revisionPath).set("Authorization", "Bearer designer")
      .send({ expectedVersion: initialVersion, lineId: "stable-line", reason: "Measure the wardrobe again" }).expect(409);

    const fixtureHistoricalRequest = async () => {
      const estimate = (await EstimateModel.findById("collab-estimate").lean())!;
      const estimateVersion = estimate.version + 1;
      await EstimateModel.updateOne({ _id: estimate._id }, { $set: {
        version: estimateVersion,
        salesRevisionRequest: {
          lineId: "stable-line", reason: "Measure the wardrobe again",
          designerId: designer.id, salesId: sales.id, baselineRoundId: pre.clientReview.id,
          baselineVersion: pre.clientReview.estimateVersion, estimateVersion,
          requirementsVersion: estimate.estimation.requirementsVersion, requestedAt: now
        }
      } });
      return estimateVersion;
    };
    const openedVersion = await fixtureHistoricalRequest();
    expect((await detail("sales")).capabilities).toMatchObject({ canSaveEstimateDraft: true, canPublishQuotation: false });
    expect((await detail("sales")).salesRevisionRequest).toEqual({ lineId: "stable-line", reason: "Measure the wardrobe again" });
    await clientRevision(openedVersion, 12, ["Other project scope"]).expect(409);
    await clientRevision(openedVersion, 12, ["interiors"], false).expect(409);

    const withdrawn = await request(app).delete(revisionPath).set("Authorization", "Bearer designer")
      .send({ expectedVersion: openedVersion }).expect(200);
    await clientRevision(withdrawn.body.data.version, 12).expect(403);
    const reopenedVersion = await fixtureHistoricalRequest();
    await clientRevision(reopenedVersion - 1, 13).expect(409);
    await EstimateModel.updateOne({ _id: "collab-estimate" }, { $inc: { version: 1 } });
    expect((await detail("sales")).capabilities.canSaveEstimateDraft).toBe(false);
    const saved = await clientRevision(await fixtureHistoricalRequest(), 13).expect(200);
    expect(saved.body.data.capabilities).toMatchObject({ canSaveEstimateDraft: true, canPublishQuotation: true });
    const submit = () => request(app).post(path + "/submit").set("Authorization", "Bearer sales")
      .send({ expectedVersion: saved.body.data.version, revisionReason: "Client input cannot overwrite Designer evidence" });
    const submitted = await submit().expect(200);
    expect((await submit()).status).toBeGreaterThanOrEqual(400);
    const review = submitted.body.data.clientReview;
    const round = await EstimateClientReviewRoundModel.findById(review.id).lean();
    expect(round).toMatchObject({ submittedById: sales.id, revisionReason: "Measure the wardrobe again", salesRevisionRequest: {
      designerId: designer.id, salesId: sales.id, baselineRoundId: pre.clientReview.id, lineId: "stable-line", estimateVersion: saved.body.data.version
    } });
    expect((await detail("sales")).capabilities.canSaveEstimateDraft).toBe(false);
    expect((await detail("sales")).quotationApprovalState).toBe("revision_pending_client");
    const statusEvidence = await readMongoProjectStatusEstimateEvidence("collab-project");
    expect(statusEvidence.estimates[0]?.quotationApproval?.quotationApprovalState).toBe("revision_pending_client");
    expect(await EstimateClientReviewRoundModel.findById(pre.clientReview.id).lean()).toEqual(approvedHistory);
    await decide(review);
    expect((await detail("sales")).quotationApprovalState).toBe("revision_current");
    expect(await EstimateClientReviewRoundModel.findById(pre.clientReview.id).lean()).toEqual(approvedHistory);
  });

  it("keeps historical unpublished Designer draft state out of shared estimates", async () => {
    const initial = await preApprove();
    await assignPrimary();
    const app = submissionServer();
    const saved = await saveDesignerAddition(11);
    const addition = saved.body.data.lineItems.find((line: { mainLineId?: string }) => line.mainLineId === "wall-paint");
    const reason = "Legacy unpublished wall painting.";
    await EstimateModel.updateOne({ _id: "collab-estimate" }, { $set: { designerDraftContext: {
      mode: "add", reason, lineId: addition.id, actorId: designer.id, estimateVersion: saved.body.data.version
    } } });
    const privatePath = "/leads/collab-lead/estimate/designer-draft";
    const ownerRead = await request(app).get(privatePath).set("Authorization", "Bearer designer").expect(200);
    expect(ownerRead.body.data).toMatchObject({
      mode: "add", reason, estimateId: "collab-estimate", stale: true, legacyRecoveryRequired: true, input: null,
      legacyRecoveryItem: { lineId: addition.id, name: "Wall paint", quantity: 1 }
    });
    const salesPrivate = await request(app).get(privatePath).set("Authorization", "Bearer sales");
    expect([403, 404]).toContain(salesPrivate.status);
    expect(JSON.stringify(salesPrivate.body)).not.toContain(reason);
    const shared = await request(app).get("/leads/collab-lead/estimate").set("Authorization", "Bearer sales");
    expect(shared.status).toBe(200);
    expect(shared.body.data).toMatchObject({ subtotalPaise: 100_000, lineItems: [expect.objectContaining({ id: "stable-line" })] });
    expect(JSON.stringify(shared.body)).not.toContain(reason);
    expect(JSON.stringify(shared.body)).not.toContain(addition.id);
    const quotePath = "/projects/collab-project/quotation";
    const sharedQuote = await request(app).get(quotePath).set("Authorization", "Bearer sales").expect(200);
    expect(JSON.stringify(sharedQuote.body)).not.toContain(reason);
    expect(JSON.stringify(sharedQuote.body)).not.toContain(addition.id);
    await EstimateClientReviewRoundModel.collection.updateOne(
      { _id: initial.clientReview.id as never }, { $set: { projectId: "different-private-source" } }
    );
    const unavailable = await request(app).get("/leads/collab-lead/estimate").set("Authorization", "Bearer sales").expect(409);
    expect(JSON.stringify(unavailable.body)).not.toContain(addition.id);
    const unavailableQuote = await request(app).get(quotePath).set("Authorization", "Bearer sales").expect(409);
    expect(unavailableQuote.body.error.code).toBe("DESIGNER_DRAFT_RECOVERY_REQUIRED");
    expect(JSON.stringify(unavailableQuote.body)).not.toContain(addition.id);
    const ambiguous = await request(app).get(privatePath).set("Authorization", "Bearer designer").expect(200);
    expect(ambiguous.body.data).toMatchObject({ legacyRecoveryRequired: true, input: null });
    expect(ambiguous.body.data.legacyRecoveryItem).toBeUndefined();
    expect(await EstimateClientReviewRoundModel.findById(initial.clientReview.id).lean()).toMatchObject({ status: "approved" });
  });

  it("scopes removable additions, saves their removal, and protects items approved in a later round", async () => {
    const initial = await preApprove();
    await assignPrimary();
    await seedPaintCatalogue();
    const current = await EstimateModel.findById("collab-estimate").lean();
    const reference = { roomId: "bedroom-1", mainLineId: "wall-paint" };
    const app = submissionServer();
    const draft = {
      expectedVersion: current!.version, propertyType: "2BHK", rooms: [{ id: "bedroom-1", label: "Bedroom 1" }],
      scopes: ["interiors"], selectedMainBasketIds: ["paint"],
      lineItems: [
        { id: "stable-line", source: "legacy", catalogueId: "legacy-item", roomName: "Bedroom 1", specification: "Wardrobe",
          unit: "sqft", rate: 100, quantity: 10, included: true },
        { ...reference, source: "configuration", catalogueId: "wall-paint", roomName: "Bedroom 1",
          mainBasketId: "paint", subBasketId: "walls", revisionId: "paint-revision", uomId: "sqft", itemVersion: 1, revisionVersion: 1,
          pricingMode: "sub_vendor", modeTier: "signature", rateSource: "configuration", quantity: 2, included: true, ratePaise: 1600 }
      ],
      designerDraftContext: { mode: "add", reason: "Add wall paint.", line: reference }
    };
    const save = (input: Record<string, unknown>) => request(app).put("/leads/collab-lead/estimate").set("Authorization", "Bearer designer").send(input);
    const releaseAddition = async (input: typeof draft, requestId: string) => {
      const stored = await request(app).put("/leads/collab-lead/estimate/designer-draft").set("Authorization", "Bearer designer")
        .send({ expectedDraftVersion: null, sourceVersion: input.expectedVersion, mode: "add", reason: input.designerDraftContext.reason, input })
        .expect(200);
      return save({ ...input, designerDraftSubmission: { id: stored.body.data.id, expectedDraftVersion: stored.body.data.version, requestId } });
    };
    const invalid = await save({ ...draft, designerDraftContext: undefined }).expect(409);
    expect(invalid.body.error.code).toBe("ESTIMATE_ADDITION_APPROVAL_REQUIRED");
    const response = await saveDesignerAddition(12);
    await expect(publication.publishEstimateToClient({ estimateId: "collab-estimate", leadId: "collab-lead", actorId: designer.id,
      expectedEstimateVersion: response.body.data.version, expectedStatus: "draft" }))
      .rejects.toMatchObject({ code: "ESTIMATE_ADDITION_APPROVAL_REQUIRED" });
    const savedLines = response.body.data.lineItems.filter((line: { mainLineId?: string }) => line.mainLineId === "wall-paint");
    expect(savedLines).toHaveLength(1);
    expect(savedLines[0].id).toMatch(/^estimate-line-/);
    const addedId = savedLines[0].id;
    const detail = async (actor: string) => (await request(app).get("/leads/collab-lead/estimate")
      .set("Authorization", `Bearer ${actor}`).expect(200)).body.data;
    expect(response.body.data.designerRemovableLineIds).toEqual([addedId]);
    expect((await detail("designer")).designerRemovableLineIds).toEqual([addedId]);
    expect((await detail("designer")).designerDraftContext).toBeUndefined();
    expect((await detail("sales")).designerRemovableLineIds).toBeUndefined();
    expect(await detail("unrelated")).toBeNull();

    const removal = { ...draft, expectedVersion: response.body.data.version, designerDraftContext: undefined,
      lineItems: [draft.lineItems[0], { ...draft.lineItems[1], id: addedId, included: false }] };
    await save({ ...removal, expectedVersion: draft.expectedVersion }).expect(409);
    await save({ ...removal, designerDraftContext: draft.designerDraftContext }).expect(409);
    const removed = await save(removal).expect(200);
    expect(removed.body.data).toMatchObject({ designerRemovableLineIds: [addedId], totalPaise: 118_000 });
    expect(removed.body.data.lineItems).toEqual(expect.arrayContaining([expect.objectContaining({ id: addedId, included: false })]));
    expect(removed.body.data.designerDraftContext).toBeUndefined();
    expect((await detail("designer")).designerRemovableLineIds).toEqual([addedId]);
    expect(await EstimateClientReviewRoundModel.findById(initial.clientReview.id).lean()).toMatchObject({ status: "approved" });

    const readded = await releaseAddition({ ...draft, expectedVersion: removed.body.data.version }, "removable-add-submit-two");
    expect(readded.status, JSON.stringify(readded.body)).toBe(200);
    expect(readded.body.data.designerRemovableLineIds).toEqual([addedId]);
    expect(readded.body.data.existingItemRevision).toMatchObject({ changeKind: "add", status: "pending", lineId: addedId });
    const revised = await approveAndPublishAddition(readded.body.data.existingItemRevision);
    expect((await detail("designer")).designerRemovableLineIds).toBeUndefined();
    await decide(revised.clientReview);
    const approved = await EstimateModel.findById("collab-estimate").lean();
    await collaboration.unlock(sales, "collab-estimate", {
      expectedVersion: approved!.version, reviewRoundId: revised.clientReview.id,
      reason: "Review the next revision", idempotencyKey: "unlock-removal-test"
    });
    expect((await detail("designer")).designerRemovableLineIds).toEqual([]);
  });

  it("never advertises submission preparation to secondary, unrelated or removed primary Designers", async () => {
    await preApprove(); await assignPrimary();
    await ProjectModel.updateOne({ _id: "collab-project" }, { $addToSet: { assignedDesignerIds: secondaryDesigner.id } });
    const app = submissionServer();
    const detail = async (actor: string) => (await request(app).get("/leads/collab-lead/estimate").set("Authorization", `Bearer ${actor}`).expect(200)).body.data;
    expect(await detail("secondary")).toBeNull();
    expect(await detail("unrelated")).toBeNull();
    await ProjectModel.updateOne({ _id: "collab-project" }, { $set: { primaryDesignerId: secondaryDesigner.id } });
    expect((await detail("designer")).capabilities.canPrepareQuotationSubmission).toBe(false);
    expect(await detail("secondary")).toBeNull();
  });

  it("requires matching V3 project, initial approval and an editable working copy for preparation", async () => {
    await preApprove(); await assignPrimary();
    const app = submissionServer();
    const detail = async () => (await request(app).get("/leads/collab-lead/estimate").set("Authorization", "Bearer designer").expect(200)).body.data;
    const initial = await EstimateModel.findById("collab-estimate").lean();
    await EstimateModel.updateOne({ _id: "collab-estimate" }, { $set: { "estimation.status": "ready_for_client" } });
    expect((await detail()).capabilities.canPrepareQuotationSubmission).toBe(false);
    await EstimateModel.updateOne({ _id: "collab-estimate" }, { $set: { "estimation.status": "draft", "estimation.editClosedAt": now.toISOString() } });
    expect((await detail()).capabilities.canPrepareQuotationSubmission).toBe(false);
    await EstimateModel.updateOne({ _id: "collab-estimate" }, { $set: { "estimation.editClosedAt": null, "estimation.preApproval": null } });
    expect((await detail()).capabilities.canPrepareQuotationSubmission).toBe(false);
    await EstimateModel.updateOne({ _id: "collab-estimate" }, { $set: { "estimation.preApproval": initial!.estimation!.preApproval } });
    await ProjectModel.updateOne({ _id: "collab-project" }, { $set: { estimationWorkflowVersion: 2 } });
    expect((await detail()).capabilities.canPrepareQuotationSubmission).toBe(false);
  });
  it("submits both quotation phases above ₹15 lakh directly to the Client with the required actor evidence", async () => {
    await setHighValueQuotation();
    const app = submissionServer();
    const pre = await request(app).post("/leads/collab-lead/estimate/submit").set("Authorization", "Bearer sales")
      .send({ expectedVersion: 1, approveSales: true }).expect(200);
    expect(pre.body.data).toMatchObject({ status: "sent_to_client", approvalRequired: false,
      estimation: { workflowVersion: 3, phase: "pre", status: "sent_to_client" } });
    const preRound = await EstimateClientReviewRoundModel.findById(pre.body.data.clientReview.id).lean();
    expect(preRound).toMatchObject({ phase: "pre", estimateVersion: 1, submittedById: sales.id,
      salesApproval: { actorId: sales.id, sourceDigest: quotationSnapshotDigest(preRound!.estimateSnapshot) } });
    await decide(pre.body.data.clientReview);
    await assignPrimary();
    await saveDesignerAddition(11);
    const revised = await EstimateModel.findById("collab-estimate").lean();
    await request(app).post("/leads/collab-lead/estimate/submit").set("Authorization", "Bearer designer")
      .send({ expectedVersion: revised!.version, revisionReason: " " }).expect(400);
    const reason = "Client requested additional ceiling work.";
    const post = await request(app).post("/leads/collab-lead/estimate/submit").set("Authorization", "Bearer designer")
      .send({ expectedVersion: revised!.version, revisionReason: `  ${reason}  ` }).expect(200);
    expect(post.body.data.existingItemRevision).toMatchObject({ status: "pending", approverRole: "super_admin", reason });
    const sent = await approveAndPublishAddition(post.body.data.existingItemRevision);
    const postRound = await EstimateClientReviewRoundModel.findById(sent.clientReview.id).lean();
    expect(postRound).toMatchObject({ phase: "post", estimateVersion: revised!.version + 1, submittedById: superAdmin.id, salesApproval: null, revisionReason: reason });
    await decide(sent.clientReview);
    const approved = await EstimateModel.findById("collab-estimate").lean();
    expect(approved).toMatchObject({ approvalRequired: false, assignedDesignerId: null,
      designPlanVersion: 0, estimation: { editClosedAt: now.toISOString(), finalApproval: { reviewRoundId: postRound!._id } } });
    expect(approved!.reviews.some((review: any) => review.action === "designer_assigned")).toBe(false);
    expect(approved!.reviews).toEqual(expect.arrayContaining([expect.objectContaining({ action: "submitted", actorId: superAdmin.id, note: reason })]));
    expect(await EstimateClientReviewRoundModel.countDocuments()).toBe(2);
    expect(await DesignPlanReviewRoundModel.countDocuments()).toBe(0);
  });

  it("preserves the version-2 manager approval threshold on the submission route", async () => {
    await setHighValueQuotation();
    await EstimateModel.updateOne({ _id: "collab-estimate" }, { $set: { estimation: newEstimationLifecycle() } });
    await ProjectModel.updateOne({ _id: "collab-project" }, { $set: { estimationWorkflowVersion: 2 } });
    const response = await request(submissionServer()).post("/leads/collab-lead/estimate/submit").set("Authorization", "Bearer sales")
      .send({ expectedVersion: 1 }).expect(200);
    expect(response.body.data).toMatchObject({ approvalRequired: true, status: "pending_manager_assignment",
      estimation: { workflowVersion: 2, status: "pending_manager_assignment" } });
    expect(await EstimateClientReviewRoundModel.countDocuments()).toBe(0);
  });

  it("requires explicit assigned Sales approval and binds it to the immutable priced snapshot", async () => {
    await expect(publication.publishEstimateToClient({ estimateId: "collab-estimate", leadId: "collab-lead", actorId: sales.id,
      expectedEstimateVersion: 1, expectedStatus: "draft" })).rejects.toMatchObject({ code: "ESTIMATE_SALES_APPROVAL_REQUIRED" });
    expect(await EstimateClientReviewRoundModel.countDocuments()).toBe(0);
    const published = await publish();
    const round = await EstimateClientReviewRoundModel.findById(published.clientReview.id).lean();
    expect(round).toMatchObject({ workflowVersion: 3, pricedRevision: 1, submittedById: sales.id,
      estimateSnapshot: { proposal: { templateVersion: "lisno-proposal-v1", issuedAt: now.toISOString() } },
      salesApproval: { actorId: sales.id, estimateVersion: 1, pricedRevision: 1, sourceDigest: quotationSnapshotDigest(round!.estimateSnapshot) } });
    await decide(published.clientReview);
    expect((await EstimateModel.findById("collab-estimate").lean())!.estimation).toMatchObject({ phase: "post", preApproval: { reviewRoundId: published.clientReview.id } });
  });

  it("requires a material primary-Designer revision before a second quotation can be submitted", async () => {
    await preApprove();
    await assignPrimary();
    await expect(publish()).rejects.toMatchObject({ code: "QUOTATION_UNCHANGED" });
    await expect(publishDesigner()).rejects.toMatchObject({ code: "QUOTATION_UNCHANGED" });
    await saveDesignerAddition(12);
    const published = await publishDesigner();
    const frozen = await EstimateClientReviewRoundModel.findById(published.clientReview.id).lean();
    expect(frozen).toMatchObject({ workflowVersion: 3, phase: "post", submittedById: superAdmin.id });
    await decide(published.clientReview);
    const saved = await EstimateModel.findById("collab-estimate").lean();
    expect(saved).toMatchObject({ designPlanStatus: "assigned", designPlanVersion: 0,
      estimation: { status: "client_approved", editClosedAt: now.toISOString(), designApproval: null,
        finalApproval: { reviewRoundId: published.clientReview.id, designReviewRoundId: null, designPlanVersion: null } } });
    const task = await ProjectWorkflowTaskModel.findOne({ estimateId: "collab-estimate", kind: "design_plan_upload" }).lean();
    expect(task).toMatchObject({ openedAt: now, assigneeUserId: designer.id, status: "open" });
    expect(await DesignPlanReviewRoundModel.countDocuments()).toBe(0);
  });

  it("rejects missing or stale Sales evidence without changing Client approval history", async () => {
    const published = await publish();
    await EstimateModel.updateOne({ _id: "collab-estimate" }, { $set: { "estimation.salesApproval": null } });
    await expect(decide(published.clientReview)).rejects.toMatchObject({ code: "ESTIMATE_NOT_REVIEWABLE" });
    expect((await EstimateClientReviewRoundModel.findById(published.clientReview.id).lean())!.status).toBe("pending");
  });

  it("rejects a changed frozen proposal even when its financial line values are untouched", async () => {
    const published = await publish();
    const before = await EstimateModel.findById("collab-estimate").lean();
    // Bypass immutable model guards to simulate corrupt stored data, not a supported edit.
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: published.clientReview.id }, {
      $set: { "estimateSnapshot.proposal.terms.paymentDueWorkingDays": 7 }
    });
    await expect(decide(published.clientReview)).rejects.toMatchObject({ code: "ESTIMATE_NOT_REVIEWABLE" });
    expect(await EstimateModel.findById("collab-estimate").lean()).toEqual(before);
    expect((await EstimateClientReviewRoundModel.findById(published.clientReview.id).lean())!.status).toBe("pending");
  });

  it("reopens once with a reason and preserves all approved history and the prior baseline", async () => {
    await preApprove(); await assignPrimary(); await saveDesignerAddition(12);
    const published = await publishDesigner(); await decide(published.clientReview);
    const approved = await EstimateModel.findById("collab-estimate").lean();
    const frozen = await EstimateClientReviewRoundModel.findById(published.clientReview.id).lean();
    const input = { expectedVersion: approved!.version, reviewRoundId: published.clientReview.id, reason: "Client requested another room", idempotencyKey: "unlock-request-001" };
    const first = await collaboration.unlock(sales, "collab-estimate", input);
    const retry = await collaboration.unlock(sales, "collab-estimate", input);
    expect(first).toMatchObject({ version: approved!.version + 1,
      quotationApprovalState: "revision_draft", currentQuotationApproved: false, requiresClientReapproval: true,
      quotationApprovalSource: null, currentQuotationApproval: null,
      estimation: { editClosedAt: null, status: "draft", finalApproval: approved!.estimation.finalApproval } });
    expect(retry).toMatchObject({ version: first.version,
      quotationApprovalState: "revision_draft", currentQuotationApproved: false, requiresClientReapproval: true,
      quotationApprovalSource: null, currentQuotationApproval: null });
    expect(await QuotationUnlockReceiptModel.countDocuments()).toBe(1);
    expect(await EstimateClientReviewRoundModel.findById(published.clientReview.id).lean()).toEqual(frozen);
    await expect(collaboration.unlock(sales, "collab-estimate", { ...input, reason: "Different reason" })).rejects.toMatchObject({ code: "QUOTATION_UNLOCK_CONFLICT" });
  });

  it("returns the canonical approval state when a revised quotation review is withdrawn", async () => {
    await preApprove(); await assignPrimary(); await saveDesignerAddition(12);
    const pending = await publishDesigner();
    const withdrawn = await collaboration.withdraw(designer, "collab-estimate", {
      expectedVersion: pending.clientReview.estimateVersion, reviewRoundId: pending.clientReview.id,
      reviewRoundVersion: pending.clientReview.version, reason: "Recheck the revised scope"
    });
    expect(withdrawn).toMatchObject({
      quotationApprovalState: "revision_draft", currentQuotationApproved: false, requiresClientReapproval: true,
      quotationApprovalSource: null, currentQuotationApproval: null,
      estimation: { status: "draft", pendingReviewRoundId: null }
    });
  });

  it("fails current preparation and Procurement closed after a saved unapproved Designer revision", async () => {
    const published = await preApprove();
    await assignPrimary();
    const approved = await EstimateModel.findById("collab-estimate").lean();
    const round = await EstimateClientReviewRoundModel.findById(published.clientReview.id).lean();
    expect(await resolveEstimationPreparationSource(approved!))
      .toMatchObject({ source: { estimateReviewRoundId: published.clientReview.id, kind: "approved_pre" } });
    const currentRounds = await readProcurementDashboardApprovalRounds(["collab-estimate"]);
    expect(currentRounds.get("collab-estimate")?.[0]).toMatchObject({
      id: published.clientReview.id,
      currentQuotationApproval: { kind: "initial_unchanged", reviewRoundId: published.clientReview.id }
    });
    expect(approvedProcurementSnapshotFromRows(approved!, currentRounds.get("collab-estimate")!))
      .toMatchObject({ estimateReviewRoundId: published.clientReview.id,
        preparationSource: { kind: "approved_pre", estimateReviewRoundId: published.clientReview.id } });

    await EstimatePreparationSnapshotModel.create({ _id: "stale-released-source", projectId: "collab-project",
      estimateId: "collab-estimate", estimateVersion: approved!.version, requirementsVersion: approved!.estimation.requirementsVersion,
      designScopeRevision: approved!.estimation.designScopeRevision, phase: "post",
      sourceDigest: sha256Hex(JSON.stringify(round!.estimateSnapshot)), snapshot: round!.estimateSnapshot,
      releasedById: superAdmin.id, releasedAt: now });
    await EstimateModel.updateOne({ _id: "collab-estimate" }, { $set: {
      version: approved!.version + 1, status: "client_approved",
      "lineItems.0.quantity": 12, "lineItems.0.amount": 1200, "lineItems.0.amountPaise": 120000,
      subtotal: 1200, gst: 216, total: 1416, subtotalPaise: 120000, gstPaise: 21600, totalPaise: 141600,
      "estimation.phase": "post", "estimation.status": "draft",
      "estimation.pricedRevision": approved!.estimation.pricedRevision + 1,
      "estimation.preparationSnapshotId": "stale-released-source"
    } });
    const revised = await EstimateModel.findById("collab-estimate").lean();

    await expect(resolveEstimationPreparationSource(revised!))
      .rejects.toMatchObject({ code: "ESTIMATE_SOURCE_CONFLICT" });
    await expect(readProcurementDashboardApprovalRounds(["collab-estimate"]))
      .rejects.toMatchObject({ code: "PROCUREMENT_APPROVAL_SOURCE_CONFLICT" });
    await expect(readProcurementDashboardPortfolioReport())
      .rejects.toMatchObject({ code: "PROCUREMENT_APPROVAL_SOURCE_CONFLICT" });
  });

  it("keeps every current project visible while another quotation moves through normal reapproval states", async () => {
    await createProcurementReader();
    const first = await createAdditionalApprovedProject("first", 20);
    const second = await createAdditionalApprovedProject("second", 30);
    await preApprove();
    await assignPrimary();
    const expectedCurrent = [first.projectId, second.projectId].sort();
    const otherRoundsBefore = await EstimateClientReviewRoundModel.find({ _id: { $in: [first.reviewRoundId, second.reviewRoundId] } }).sort({ _id: 1 }).lean();
    expect((await procurement.listProjects(buyer)).map(project => project.projectId).sort())
      .toEqual([...expectedCurrent, "collab-project"].sort());

    const expectCurrentProjectsOnly = async () => {
      const projects = await procurement.listProjects(buyer);
      expect(projects.map(project => project.projectId).sort()).toEqual(expectedCurrent);
      for (const [expected, quantity] of [[first, 20], [second, 30]] as const) {
        expect(projects.find(project => project.projectId === expected.projectId)).toMatchObject({
          estimateId: expected.estimateId,
          preparationSource: { kind: "approved_pre", estimateReviewRoundId: expected.reviewRoundId },
          sections: [expect.objectContaining({ items: [expect.objectContaining({ quantity, estimatedAmountPaise: quantity * 10_000 })] })]
        });
      }
      await expect(procurement.preflightProject(buyer, "collab-project"))
        .rejects.toMatchObject({ code: "ESTIMATE_SOURCE_CONFLICT" });
    };

    await saveDesignerAddition(12);
    await expectCurrentProjectsOnly();
    const pending = await publishDesigner();
    await expectCurrentProjectsOnly();
    await decide(pending.clientReview, "request_changes");
    await expectCurrentProjectsOnly();

    await saveDesignerAddition(14);
    const revised = await publishDesigner();
    await decide(revised.clientReview);
    const approved = await procurement.listProjects(buyer);
    expect(approved.map(project => project.projectId).sort()).toEqual([...expectedCurrent, "collab-project"].sort());
    expect(approved.find(project => project.projectId === "collab-project")).toMatchObject({
      preparationSource: { kind: "approved_final", estimateReviewRoundId: revised.clientReview.id }
    });
    expect(approved.find(project => project.projectId === "collab-project")?.sections.flatMap(section => section.items))
      .toEqual(expect.arrayContaining([
        expect.objectContaining({ quantity: 10, estimatedAmountPaise: 100_000 }),
        expect.objectContaining({ quantity: 4, estimatedAmountPaise: 40_000 })
      ]));
    await expect(procurement.preflightProject(buyer, "collab-project")).resolves.toBeUndefined();
    expect(await EstimateClientReviewRoundModel.find({ _id: { $in: [first.reviewRoundId, second.reviewRoundId] } }).sort({ _id: 1 }).lean()).toEqual(otherRoundsBefore);
  }, 20_000);

  it("keeps an unchanged initially approved quotation available after its bound design and payment open the finance bucket", async () => {
    await createProcurementReader();
    const initial = await preApprove();
    const quotationBefore = await EstimateClientReviewRoundModel.findById(initial.clientReview.id).lean();
    expect(await procurement.listProjects(buyer)).toHaveLength(1);
    const estimate = await EstimateModel.findById("collab-estimate").lean();
    const designRoundId = "collab-approved-design";
    await EstimateModel.updateOne({ _id: "collab-estimate" }, { $set: {
      designPlanStatus: "approved", designPlanVersion: 1, designPlanApprovedAt: now, designPlanApprovedById: client.id,
      "estimation.approvedDesignScopeRevision": estimate!.estimation.designScopeRevision,
      "estimation.designApproval": { reviewRoundId: designRoundId, designPlanVersion: 1,
        designScopeRevision: estimate!.estimation.designScopeRevision, estimateReviewRoundId: initial.clientReview.id,
        approvedAt: now.toISOString() }
    } });
    await DesignPlanReviewRoundModel.create({ _id: designRoundId, projectId: "collab-project", estimateId: "collab-estimate",
      leadId: "collab-lead", designPlanVersion: 1, designScopeRevision: estimate!.estimation.designScopeRevision,
      estimateReviewRoundId: initial.clientReview.id, recipientEmail: client.email, clientName: client.name,
      projectName: "Synthetic project", submittedRevisionIds: ["synthetic-design-revision"],
      attachments: [{ uploadId: "synthetic-design-upload", filename: "design.pdf", mimeType: "application/pdf",
        byteSize: bytes.length, sha256: sha256Hex(bytes), storageReference: "synthetic/design.pdf" }],
      submittedById: designer.id, submittedAt: now, assignedAdminId: superAdmin.id,
      status: "approved", decision: "approve", decisionSource: "client_portal", decidedById: client.id,
      decidedByName: client.name, decidedByRole: client.role, decidedAt: now });
    await DesignWorkflowStateModel.updateOne({ _id: "collab-project" }, { $set: {
      initialPaymentAt: now.toISOString(), initialPaymentEstimateId: "collab-estimate",
      initialPaymentEstimateVersion: initial.clientReview.estimateVersion,
      initialPaymentReviewRoundId: initial.clientReview.id, initialPaymentDesignReviewRoundId: designRoundId
    }, $setOnInsert: { projectId: "collab-project", version: 1, estimationWorkflowVersion: 3, stages: {}, pauses: [], history: [] } },
    { upsert: true, runValidators: true });
    await ProjectModel.updateOne({ _id: "collab-project" }, { $set: { status: "active" } });
    await mongoose.connection.transaction(session => openProjectFinanceBucket({ projectId: "collab-project",
      designPlanVersion: 1, openedById: superAdmin.id, occurredAt: now }, session));
    await seedApprovedDesignSignoff("collab-project", now);
    const bucketBefore = await ProjectFinanceBucketModel.findOne({ projectId: "collab-project" }).lean();
    expect(bucketBefore).toMatchObject({ status: "open", designPlanVersion: 1,
      estimateReviewRoundId: initial.clientReview.id, approvedSubtotalPaise: 100_000 });

    expect(await procurement.listProjects(buyer)).toMatchObject([{
      projectId: "collab-project", preparationSource: { kind: "approved_pre", workflowVersion: 3,
        estimateReviewRoundId: initial.clientReview.id }, issueReadiness: { required: true, canIssue: true },
      sections: [expect.objectContaining({ items: [expect.objectContaining({ quantity: 10, estimatedAmountPaise: 100_000 })] })]
    }]);
    await expect(procurement.preflightProject(buyer, "collab-project")).resolves.toBeUndefined();
    expect(await ProjectFinanceBucketModel.findOne({ projectId: "collab-project" }).lean()).toEqual(bucketBefore);
    expect(await EstimateClientReviewRoundModel.findById(initial.clientReview.id).lean()).toEqual(quotationBefore);

    await ProjectFinanceBucketModel.updateOne({ projectId: "collab-project" }, { $set: { designPlanVersion: 2 } });
    await expect(procurement.listProjects(buyer)).rejects.toMatchObject({ code: "PROCUREMENT_APPROVAL_SOURCE_CONFLICT" });
  });

  it.each(["approved_pre", "released_post"] as const)("keeps V2 %s preparation restricted to a pending-design finance bucket", async (kind) => {
    await createProcurementReader();
    await ProjectModel.updateOne({ _id: "collab-project" }, { $set: { estimationWorkflowVersion: 2 } });
    await EstimateModel.updateOne({ _id: "collab-estimate" }, { $set: { estimation: newEstimationLifecycle() } });
    const initial = await preApprove();
    await mongoose.connection.transaction(session => ensurePendingProjectFinanceBucket({ workflowVersion: 2,
      projectId: "collab-project", estimateId: "collab-estimate", estimateVersion: initial.clientReview.estimateVersion,
      estimateReviewRoundId: initial.clientReview.id, approvedSubtotalRupees: 1000, approvedGstRupees: 180,
      approvedContractTotalRupees: 1180, approvedSubtotalPaise: 100_000, approvedGstPaise: 18_000,
      approvedContractTotalPaise: 118_000, createdById: client.id, occurredAt: now }, session));
    if (kind === "released_post") {
      const estimate = await EstimateModel.findById("collab-estimate").lean();
      await collaboration.releasePreparation(sales, "collab-estimate", estimate!.version);
    }
    expect(await procurement.listProjects(buyer)).toMatchObject([{
      projectId: "collab-project", preparationSource: { workflowVersion: 2, kind }
    }]);
    const changed = await ProjectFinanceBucketModel.updateOne({ projectId: "collab-project" },
      { $set: { status: "open", designPlanVersion: 1, openedById: superAdmin.id, openedAt: now } });
    expect(changed.modifiedCount).toBe(1);
    await expect(procurement.listProjects(buyer)).rejects.toMatchObject({ code: "PROCUREMENT_APPROVAL_SOURCE_CONFLICT" });
  });

  it("fails the procurement list closed for a corrupted approval instead of silently skipping that project", async () => {
    await createProcurementReader();
    const valid = await createAdditionalApprovedProject("valid", 20);
    const initial = await preApprove();
    expect((await procurement.listProjects(buyer)).map(project => project.projectId).sort())
      .toEqual([valid.projectId, "collab-project"].sort());
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: initial.clientReview.id as never },
      { $set: { sourceDigest: "0".repeat(64) } });
    await expect(procurement.listProjects(buyer)).rejects.toMatchObject({ code: "ESTIMATE_SOURCE_CONFLICT" });
    await expect(procurement.preflightProject(buyer, "collab-project")).rejects.toMatchObject({ code: "ESTIMATE_SOURCE_CONFLICT" });
    await expect(procurement.preflightProject(buyer, valid.projectId)).resolves.toBeUndefined();
  });

  it("denies a removed primary and unrelated Sales before any unlock write", async () => {
    await preApprove(); await assignPrimary(); await saveDesignerAddition(12);
    const published = await publishDesigner(); await decide(published.clientReview);
    const approved = await EstimateModel.findById("collab-estimate").lean();
    await ProjectModel.updateOne({ _id: "collab-project" }, { $set: { primaryDesignerId: "another-designer", assignedEstimatorId: "another-sales" } });
    const input = { expectedVersion: approved!.version, reviewRoundId: published.clientReview.id, reason: "Scope change", idempotencyKey: "unlock-request-002" };
    for (const actor of [designer, sales]) await expect(collaboration.unlock(actor, "collab-estimate", input)).rejects.toMatchObject({ code: "ESTIMATE_NOT_FOUND" });
    expect(await QuotationUnlockReceiptModel.countDocuments()).toBe(0);
    expect(await EstimateModel.findById("collab-estimate").lean()).toEqual(approved);
  });
});

describe("priced Designer proposals for approved estimate items", () => {
  const path = "/leads/collab-lead/estimate";
  const reviewPath = "/estimate-revision-approvals";
  const reason = "Update the approved wardrobe area after remeasurement.";
  const reviewerNote = "Checked the measurement and approved the revised amount.";

  beforeEach(async () => {
    await UserModel.insertMany([superAdmin, unrelatedSales, secondaryDesigner].map(user => ({
      _id: user.id, name: user.name, email: user.email, emailNormalized: user.email,
      passwordHash: "synthetic", role: user.role, active: true, accountKind: "standard", version: 1
    })));
  });

  function estimateEdit(version: number, quantity: number) {
    return {
      expectedVersion: version,
      propertyType: "2BHK",
      rooms: [{ id: "bedroom-1", label: "Bedroom 1" }],
      scopes: ["interiors"],
      lineItems: [{
        id: "stable-line", source: "legacy", catalogueId: "legacy-item", roomName: "Bedroom 1",
        specification: "Wardrobe", unit: "sqft", rate: 100, quantity, included: true
      }]
    };
  }

  function propose(app: ReturnType<typeof submissionServer>, actor: string, edit: ReturnType<typeof estimateEdit>, input: {
    action: "preview" | "submit"; lineId?: string; reason?: string; proposalDigest?: string
  }) {
    return request(app).put(path).set("Authorization", `Bearer ${actor}`).send({
      ...edit, existingItemRevision: { lineId: "stable-line", reason, ...input }
    });
  }

  function reviewQueue(app: ReturnType<typeof submissionServer>, actor: string) {
    return request(app).get(reviewPath).set("Authorization", `Bearer ${actor}`);
  }

  function reviewProposal(app: ReturnType<typeof submissionServer>, id: string, actor: string, input: {
    expectedVersion: number; decision?: "approve" | "return"; note?: string
  }) {
    return request(app).post(`${reviewPath}/${id}/decision`).set("Authorization", `Bearer ${actor}`)
      .send({ decision: "approve", note: reviewerNote, ...input });
  }

  it.each([
    { scenario: "the Client reported no existing furniture", hasFurniture: false },
    { scenario: "the Client reconfirms existing furniture", hasFurniture: true }
  ])("submits the first design after Client approval of an item edit when $scenario", async ({ hasFurniture }) => {
    const projectId = "collab-project";
    const estimateId = "collab-estimate";
    const room = { id: "bedroom-1", label: "Bedroom 1" };
    const initial = await preApprove();
    await assignPrimary();
    const repository = createMongoRepository();
    const source = (await repository.findDesignWorkflowRoomContext(projectId, true))!;
    const stages = createProjectDesignWorkflow(projectId);
    const furnitureStageId = stages.find(stage => stage.type === "existing_furniture_dimensions")!.id;
    const keyStageId = stages.find(stage => stage.type === "key_collection")!.id;
    const { state, record } = layoutChoiceFixture(projectId, "option_2");
    const at = now.toISOString();
    Object.assign(record, { selectedById: client.id, keyCollectionStageId: keyStageId, selectedAt: at });
    Object.assign(state.history[0]!, { actorId: client.id, stageId: keyStageId, at,
      data: { ...record, acknowledgedIrreversible: true } });
    const items = [{ id: "existing-desk", name: "Existing desk", unit: "cm", length: 100, width: 60 }];
    const dimensions = {
      submissionEventId: "existing-furniture-measurement", revision: 1, status: "approved" as const, items,
      submittedAt: at, reviewedAt: at, clientConfirmedAt: at, provenance: "client_self" as const, submittedById: client.id
    };
    const roomIds = hasFurniture ? [room.id] : [];
    const furniture = {
      acceptedAt: at, noExistingFurniture: !hasFurniture,
      scopeEstimateId: estimateId, scopeEstimateVersion: source.estimateVersion,
      scopeRoomFingerprints: { [room.id]: sha256Hex(Buffer.from(JSON.stringify({
        name: room.label, dimensions: null
      }))) },
      rooms: [{ id: room.id, name: room.label, required: hasFurniture, uploadedAt: hasFurniture ? at : null, proceed: false,
        ...(hasFurniture ? { dimensions } : {}) }],
      clientFurnitureRequest: { roomIds, hasFurniture, needsAssistance: hasFurniture ? false : null, assistanceFeePaise: null,
        respondedById: client.id, respondedAt: at, responseEventId: "existing-furniture-choice" }
    };
    const choiceInput = { roomIds, hasFurniture, needsAssistance: hasFurniture ? false : null, assistanceFeePaise: null };
    const response = {
      id: furniture.clientFurnitureRequest.responseEventId, stageId: furnitureStageId, action: "furniture_choice" as const,
      idempotencyKey: "initial-furniture-response", requestHash: sha256Hex(Buffer.from(JSON.stringify(choiceInput))),
      actorId: client.id, actorName: client.name, actorRole: client.role, onBehalfOfClient: false,
      at, note: "", proof: null, mediaFiles: [], data: choiceInput
    };
    state.history.push(response);
    const measurement = {
      ...response, id: dimensions.submissionEventId, action: "furniture_upload" as const,
      idempotencyKey: "initial-furniture-measurement", requestHash: sha256Hex(dimensions.submissionEventId),
      data: { rooms: [{ roomId: room.id, items }], responseEventId: response.id, provenance: "client_self", confirmed: true }
    };
    if (hasFurniture) state.history.push(measurement);
    state.stages = {
      internal_kickoff: { completedAt: at }, client_kickoff: { completedAt: at },
      key_collection: { handedOverAt: at, receivedAt: at }, site_measurement: { completedAt: at },
      existing_furniture_dimensions: furniture
    };
    await DesignWorkflowStateModel.create({ _id: projectId, ...state });
    await assertDesignWorkflowSubmissionAllowed(repository, projectId, { roomIds: [room.id] });

    const app = submissionServer();
    const before = (await EstimateModel.findById(estimateId).lean())!;
    const edit = { ...estimateEdit(before.version, 10.04), rooms: [room] };
    const preview = await propose(app, "designer", edit, { action: "preview" }).expect(200);
    const { proposalDigest } = preview.body.data.existingItemRevision;
    const submitted = await propose(app, "designer", edit, { action: "submit", proposalDigest }).expect(200);
    const proposal = submitted.body.data.existingItemRevision;
    await reviewProposal(app, proposal.id, "sales", { expectedVersion: proposal.expectedVersion }).expect(200);
    await expect(assertDesignWorkflowSubmissionAllowed(repository, projectId, { roomIds: [room.id] }))
      .rejects.toMatchObject({ code: "DESIGN_REQUIREMENTS_BLOCKED", message: expect.stringContaining("current quotation requires") });
    const round = (await EstimateClientReviewRoundModel.findOne({ estimateId, phase: "post" }).lean())!;
    await decide({ id: String(round._id), version: round.version });
    const revisedSource = (await repository.findDesignWorkflowRoomContext(projectId, true))!;
    expect(revisedSource.estimateVersion).toBeGreaterThan(source.estimateVersion);
    expect(source.rooms[0]?.estimateDimensions).toBeUndefined();
    expect(revisedSource.rooms[0]?.estimateDimensions).toBeUndefined();
    expect(await DesignPlanReviewRoundModel.countDocuments({ estimateId })).toBe(0);

    const lineage = layoutLineageFixture(["layout_3d"]);
    await EstimateDesignUploadModel.insertMany(lineage.uploads.map(upload => ({
      ...upload, estimateId, leadId: "collab-lead", uploaderId: designer.id,
      layoutClassification: { classifiedAt: at, classifiedById: designer.id,
        choiceHistoryEventId: record.historyEventId, choiceDefinitionVersion: record.definitionVersion }
    })));
    await EstimateDesignSourcePageModel.insertMany(lineage.pages);
    await EstimateDesignDrawingModel.insertMany(lineage.drawings.map(drawing => ({ ...drawing, estimateId, roomId: room.id })));
    await EstimateDesignRevisionModel.insertMany(lineage.revisions.map(revision => ({ ...revision, roomId: room.id })));
    await EstimateDesignExtractionJobModel.insertMany(lineage.uploads.map(upload => ({
      _id: `job-${upload._id}`, uploadId: upload._id, status: "estimator_review", attemptCount: 1, queuedAt: now
    })));
    const pdf = await PDFDocument.create();
    pdf.addPage([100, 80]);
    const pdfBytes = Buffer.from(await pdf.save());
    const objects = new Map([[lineage.uploads[0]!.storedFileReference, pdfBytes]]);
    const save: Storage["save"] = async ({ data, extension }) => {
      const reference = `synthetic/${crypto.randomUUID()}${extension}`;
      objects.set(reference, data);
      return { reference };
    };
    const read: Storage["read"] = async reference => {
      const data = objects.get(reference);
      if (!data) throw new Error(`Missing synthetic file ${reference}`);
      return data;
    };
    const designStorage: Storage = {
      save, saveGenerated: save, read,
      open: async reference => Readable.from(await read(reference)),
      delete: async reference => { objects.delete(reference); }
    };
    const planDocuments = createEstimatePlanDocumentService({ storage: designStorage, render: async () => pdfBytes });
    const projectWorkflow = createProjectWorkflowService({ storage: designStorage, mailer: { deliveryKind: "disabled" }, audit });
    const designs = createEstimateDesignService({ storage: designStorage, audit, maxUploadBytes: 1_000_000, projectWorkflow, planDocuments });
    if (hasFurniture) {
      await expect(designs.submitDrawings(designer, estimateId)).rejects.toMatchObject({
        code: "DESIGN_WORKFLOW_BLOCKED", message: expect.stringMatching(/furniture/i)
      });
      expect(await DesignPlanReviewRoundModel.countDocuments({ estimateId })).toBe(0);
      const workflow = await repository.findDesignWorkflowState(projectId);
      const review = createDesignWorkflowStateService(repository, audit, () => now);
      await review.act(client, projectId, { stageId: furnitureStageId, action: "furniture_scope_review",
        expectedVersion: workflow!.version, idempotencyKey: "client-furniture-review", note: "",
        data: { mode: "confirm_saved", expectedScopeRevision: revisedSource.estimateVersion } }, null);
    }
    const design = await designs.submitDrawings(designer, estimateId);
    expect(design).toMatchObject({ submittedCount: 1, designPlanVersion: 1, deliveryStatus: "disabled" });
    expect(await DesignPlanReviewRoundModel.findById(design.reviewRoundId).lean()).toMatchObject({
      estimateReviewRoundId: String(round._id), designScopeRevision: revisedSource.estimateVersion, status: "pending"
    });
    const after = (await repository.findDesignWorkflowState(projectId))!;
    expect(after.stages.existing_furniture_dimensions).toEqual(hasFurniture
      ? { ...furniture, scopeEstimateVersion: revisedSource.estimateVersion }
      : furniture);
    expect(after.history).toContainEqual(response);
    if (hasFurniture) {
      expect(after.history).toContainEqual(measurement);
      expect(after.history).toContainEqual(expect.objectContaining({
        action: "furniture_scope_review", actorId: client.id, actorRole: client.role,
        data: expect.objectContaining({ mode: "confirm_saved", approvedScopeRevision: revisedSource.estimateVersion,
          previousResponseEventId: response.id })
      }));
    }
    expect((await EstimateClientReviewRoundModel.findById(initial.clientReview.id).lean())?.status).toBe("approved");
  }, 20_000);

  it("prices previews without editing the estimate or publishing a new Client review", async () => {
    await preApprove();
    await assignPrimary();
    const app = submissionServer();
    const before = (await EstimateModel.findById("collab-estimate").lean())!;
    const projectBefore = await ProjectModel.findById("collab-project").lean();
    const reviewCount = await EstimateClientReviewRoundModel.countDocuments();
    const cases = [
      { quantity: 10.0001, subtotal: 100_000, role: "estimator_sales" },
      { quantity: 10.04, subtotal: 100_400, role: "estimator_sales" },
      { quantity: 9.96, subtotal: 99_600, role: "estimator_sales" },
      { quantity: 10.05, subtotal: 100_500, role: "super_admin" },
      { quantity: 9.95, subtotal: 99_500, role: "super_admin" },
      { quantity: 10.06, subtotal: 100_600, role: "super_admin" },
      { quantity: 9.94, subtotal: 99_400, role: "super_admin" }
    ];
    for (const { quantity, subtotal, role } of cases) {
      const response = await propose(app, "designer", estimateEdit(before.version, quantity), { action: "preview" }).expect(200);
      expect(response.body.data.existingItemRevision).toMatchObject({
        projectId: "collab-project", estimateId: "collab-estimate", lineId: "stable-line", status: "preview",
        originalLinePaise: 100_000, proposedLinePaise: subtotal,
        originalSubtotalPaise: 100_000, proposedSubtotalPaise: subtotal, approverRole: role, reason,
        proposalDigest: expect.stringMatching(/^[a-f0-9]{64}$/)
      });
    }
    await propose(app, "designer", estimateEdit(before.version, 10), { action: "preview" }).expect(400);
    await propose(app, "designer", estimateEdit(before.version, 10.04), { action: "preview", reason: " " }).expect(400);
    await propose(app, "designer", estimateEdit(before.version - 1, 10.04), { action: "preview" }).expect(409);
    await propose(app, "secondary", estimateEdit(before.version, 10.04), { action: "preview" }).expect(404);
    await request(app).put(path).set("Authorization", "Bearer designer").send(estimateEdit(before.version, 10.04)).expect(409);
    expect(await EstimateModel.findById("collab-estimate").lean()).toEqual(before);
    expect(await ProjectModel.findById("collab-project").lean()).toEqual(projectBefore);
    expect(await EstimateClientReviewRoundModel.countDocuments()).toBe(reviewCount);
    expect((await reviewQueue(app, "sales").expect(200)).body.data).toEqual([]);
    expect((await reviewQueue(app, "super-admin").expect(200)).body.data).toEqual([]);
  });

  it("also blocks direct Designer edits to an approved line through the quotation API", async () => {
    await seedPaintCatalogue(10_000);
    const app = submissionServer();
    const configured = {
      expectedVersion: 1, propertyType: "2BHK", rooms: [{ id: "bedroom-1", label: "Bedroom 1" }],
      scopes: ["interiors"], selectedMainBasketIds: ["paint"], lineItems: [{
        source: "configuration", catalogueId: "wall-paint", mainLineId: "wall-paint", roomId: "bedroom-1",
        roomName: "Bedroom 1", mainBasketId: "paint", subBasketId: "walls", revisionId: "paint-revision",
        uomId: "sqft", itemVersion: 1, revisionVersion: 1, pricingMode: "sub_vendor", modeTier: "signature",
        rateSource: "configuration", quantity: 10, included: true, ratePaise: 10_000
      }]
    };
    const saved = await request(app).put(path).set("Authorization", "Bearer sales").send(configured).expect(200);
    await preApprove();
    await assignPrimary();
    const before = (await EstimateModel.findById("collab-estimate").lean())!;
    const lineItemId = saved.body.data.lineItems[0].id;
    const quotations = createQuotationService({ audit });
    await expect(quotations.save(designer, "collab-project", {
      expectedVersion: before.version,
      operations: [{ kind: "update", lineItemId, quantity: 11,
        source: { revisionId: "paint-revision", itemVersion: 1, revisionVersion: 1, uomId: "sqft" } }]
    })).rejects.toMatchObject({ code: "ESTIMATE_EXISTING_ITEM_APPROVAL_REQUIRED" });
    expect(await EstimateModel.findById("collab-estimate").lean()).toEqual(before);
    const preview = await request(app).put(path).set("Authorization", "Bearer designer").send({
      ...configured, expectedVersion: before.version,
      lineItems: [{ ...configured.lineItems[0], id: lineItemId, quantity: 11 }],
      existingItemRevision: { action: "preview", lineId: lineItemId, reason: "Revised the wall area." }
    }).expect(200);
    expect(preview.body.data.existingItemRevision).toMatchObject({
      originalSubtotalPaise: 100_000, proposedSubtotalPaise: 110_000, approverRole: "super_admin"
    });
  });

  it.each([
    { pricingMode: "sub_vendor", quantity: 10.01, proposedUnitRate: 10_030, sellingUnitRate: 10_030,
      subtotal: 100_400, reviewer: "sales", approverRole: "estimator_sales", wrongReviewer: "super-admin" },
    { pricingMode: "sub_vendor", quantity: 10, proposedUnitRate: 10_050, sellingUnitRate: 10_050,
      subtotal: 100_500, reviewer: "super-admin", approverRole: "super_admin", wrongReviewer: "sales" },
    { pricingMode: "in_house", quantity: 10, proposedUnitRate: 10_040, sellingUnitRate: 10_040,
      subtotal: 100_400, reviewer: "sales", approverRole: "estimator_sales", wrongReviewer: "super-admin" },
    { pricingMode: "pmc", quantity: 10, proposedUnitRate: 50_250, sellingUnitRate: 10_050,
      subtotal: 100_500, reviewer: "super-admin", approverRole: "super_admin", wrongReviewer: "sales" }
  ])("publishes the exact Standard-to-Custom proposal after $reviewer review ($pricingMode, $quantity units)",
    async ({ pricingMode, quantity, proposedUnitRate, sellingUnitRate, subtotal, reviewer, approverRole, wrongReviewer }) => {
      await seedPaintCatalogue(10_000);
      await Section.collection.updateOne({ _id: "paint-advanced" as never }, { $set: {
        "payload.modeCalculations.sub_vendor.lowQuantityLimit": "0",
        "payload.modeCalculations.sub_vendor.impactBps": 0,
        "payload.modeCalculations.in_house_labor": { baseRatePaise: 3000, startingMarkupBps: 0 },
        "payload.modeCalculations.in_house_material": { baseRatePaise: 7000, startingMarkupBps: 0 },
        "payload.modeCalculations.pmc": { baseRatePaise: 50_000, lowQuantityLimit: "0", impactBps: 0 },
        "payload.pmcMarginBps": 2000
      } });
      const app = submissionServer();
      const standard = {
        source: "configuration", catalogueId: "wall-paint", mainLineId: "wall-paint", roomId: "bedroom-1",
        roomName: "Bedroom 1", mainBasketId: "paint", subBasketId: "walls", revisionId: "paint-revision",
        uomId: "sqft", itemVersion: 1, revisionVersion: 1, pricingMode, modeTier: "signature",
        classification: pricingMode === "sub_vendor" ? "standard" : "special", customizationType: "standard",
        rateSource: "configuration", quantity: 10, included: true, ratePaise: 10_000
      };
      const configured = {
        expectedVersion: 1, propertyType: "2BHK", rooms: [{ id: "bedroom-1", label: "Bedroom 1" }],
        scopes: ["interiors"], selectedMainBasketIds: ["paint"], lineItems: [standard]
      };
      const save = (actor: string, input: Record<string, unknown>) => request(app).put(path)
        .set("Authorization", `Bearer ${actor}`).send(input);
      const initialSave = await save("sales", configured).expect(200);
      const lineId = initialSave.body.data.lineItems[0].id as string;
      const initial = await preApprove();
      await assignPrimary();
      const frozen = await EstimateClientReviewRoundModel.findById(initial.clientReview.id).lean();
      const before = (await EstimateModel.findById("collab-estimate").lean())!;
      const reason = "A Custom finish is necessary for the measured room.";
      const line = { ...standard, id: lineId, quantity, customizationType: "custom", ratePaise: proposedUnitRate };
      const input = { ...configured, expectedVersion: before.version, lineItems: [line] };
      const previewCommand = { action: "preview", lineId, reason, proposedCustomUnitRatePaise: proposedUnitRate };

      const mismatchedPrice = await save("designer", { ...input,
        existingItemRevision: { ...previewCommand, proposedCustomUnitRatePaise: proposedUnitRate + 1 } }).expect(400);
      expect(mismatchedPrice.body.error.code).toBe("ESTIMATE_REVISION_CUSTOM_PRICE_INVALID");
      const missingPrice = await save("designer", { ...input,
        existingItemRevision: { action: "preview", lineId, reason } }).expect(400);
      expect(missingPrice.body.error.code).toBe("ESTIMATE_REVISION_CUSTOM_PRICE_INVALID");
      await save("designer", { ...input, expectedVersion: before.version - 1, existingItemRevision: previewCommand }).expect(409);
      await save("secondary", { ...input, existingItemRevision: previewCommand }).expect(404);
      await save("designer", input).expect(409);
      await save("designer", { ...input, lineItems: [{ ...line, rateSource: "designer_approved",
        customCostApproval: { decisionId: "estimate-revision-forged", sourceFingerprint: "a".repeat(64) } }] }).expect(409);
      await save("designer", { ...input, lineItems: [{ ...line, quantity: quantity + 0.001 }],
        existingItemRevision: previewCommand }).expect(400);
      const privateInput = { ...input, designerDraftContext: { mode: "edit", reason, line: { lineId } } };
      const savedDraft = await request(app).put(`${path}/designer-draft`).set("Authorization", "Bearer designer")
        .send({ input: privateInput, sourceVersion: before.version, expectedDraftVersion: null, mode: "edit", reason }).expect(200);
      const draft = savedDraft.body.data;
      expect((await request(app).get(`${path}/designer-draft`).query({ mode: "edit" })
        .set("Authorization", "Bearer designer").expect(200)).body.data.input.lineItems[0])
        .toMatchObject({ customizationType: "custom", quantity, ratePaise: proposedUnitRate });
      expect(await EstimateModel.findById("collab-estimate").lean()).toEqual(before);
      expect(await EstimateClientReviewRoundModel.findById(initial.clientReview.id).lean()).toEqual(frozen);

      const preview = await save("designer", { ...input, existingItemRevision: previewCommand });
      expect(preview.status, JSON.stringify(preview.body.error)).toBe(200);
      expect(preview.body.data.existingItemRevision).toMatchObject({
        status: "preview", originalSubtotalPaise: 100_000, proposedSubtotalPaise: subtotal,
        originalLinePaise: 100_000, proposedLinePaise: subtotal, approverRole,
        changes: expect.arrayContaining([
          expect.objectContaining({ label: "Customization", approved: "standard", proposed: "custom" }),
          expect.objectContaining({
            label: pricingMode === "pmc" ? "Proposed vendor base unit rate before GST" : "Proposed unit rate before GST",
            proposed: `₹${(proposedUnitRate / 100).toFixed(2)} / sq-ft`
          })
        ])
      });
      const proposalDigest = preview.body.data.existingItemRevision.proposalDigest;
      const changedPrivateInput = { ...privateInput, lineItems: [{ ...line, ratePaise: proposedUnitRate + 1 }] };
      const updatePrivateDraft = (input: typeof privateInput, expectedDraftVersion: number) =>
        request(app).put(`${path}/designer-draft`).set("Authorization", "Bearer designer")
          .send({ input, sourceVersion: before.version, expectedDraftVersion, mode: "edit", reason }).expect(200);
      const changedDraft = (await updatePrivateDraft(changedPrivateInput, draft.version)).body.data;
      const release = (saved: typeof draft) => ({
        id: saved.id, expectedDraftVersion: saved.version, requestId: "custom-conversion-release"
      });
      const stalePreview = await save("designer", { ...changedPrivateInput,
        existingItemRevision: { ...previewCommand, action: "submit", proposedCustomUnitRatePaise: proposedUnitRate + 1, proposalDigest },
        designerDraftSubmission: release(changedDraft) }).expect(409);
      expect(stalePreview.body.error.code).toBe("ESTIMATE_REVISION_PREVIEW_CHANGED");
      const restoredDraft = (await updatePrivateDraft(privateInput, changedDraft.version)).body.data;
      const submit = { ...privateInput,
        existingItemRevision: { ...previewCommand, action: "submit", proposalDigest },
        designerDraftSubmission: release(restoredDraft)
      };
      const tampered = await save("designer", { ...submit,
        existingItemRevision: { ...submit.existingItemRevision, proposedCustomUnitRatePaise: proposedUnitRate + 1 } });
      expect([400, 409]).toContain(tampered.status);
      const proposal = (await save("designer", submit).expect(200)).body.data.existingItemRevision;
      expect(proposal).toMatchObject({ status: "pending", approverRole, proposedSubtotalPaise: subtotal });
      expect((await save("designer", submit).expect(200)).body.data.existingItemRevision.id).toBe(proposal.id);
      expect(await EstimateModel.findById("collab-estimate").lean()).toEqual(before);
      expect(await EstimateCustomCostRequestModel.countDocuments({ estimateId: "collab-estimate" })).toBe(0);
      expect((await reviewQueue(app, reviewer).expect(200)).body.data).toEqual([expect.objectContaining({ id: proposal.id })]);
      expect((await reviewQueue(app, wrongReviewer).expect(200)).body.data).toEqual([]);
      for (const actor of ["designer", wrongReviewer]) {
        const rejected = await reviewProposal(app, proposal.id, actor, { expectedVersion: proposal.expectedVersion });
        expect([403, 404]).toContain(rejected.status);
      }
      await reviewProposal(app, proposal.id, reviewer, { expectedVersion: proposal.expectedVersion, note: " " }).expect(400);
      const approvals = await Promise.all([1, 2].map(() =>
        reviewProposal(app, proposal.id, reviewer, { expectedVersion: proposal.expectedVersion })));
      expect(approvals.some(result => result.status === 200)).toBe(true);
      const [round, ...duplicates] = await EstimateClientReviewRoundModel.find({ estimateId: "collab-estimate", phase: "post" }).lean();
      expect(duplicates).toHaveLength(0);
      expect(round).toMatchObject({ status: "pending", estimateSnapshot: {
        subtotalPaise: subtotal, gstPaise: subtotal * 18 / 100, totalPaise: subtotal === 100_400 ? 118_500 : 118_600,
        lineItems: [expect.objectContaining({
        id: lineId, customizationType: "custom", pricingMode, quantity, ratePaise: sellingUnitRate, amountPaise: subtotal,
        ...(pricingMode === "pmc" ? { pmcPaymentSplit: expect.objectContaining({ vendorAmountPaise: 502_500, lisnoAmountPaise: 100_500 }) } : {})
      })] } });
      expect((await EstimateModel.findById("collab-estimate").lean())!.estimation.finalApproval).toBeNull();
      expect(await EstimateClientReviewRoundModel.findById(initial.clientReview.id).lean()).toEqual(frozen);
      expect(await EstimateCustomCostRequestModel.countDocuments({ estimateId: "collab-estimate" })).toBe(0);
      expect((await readMongoProjectStatusEstimateEvidence("collab-project")).estimates)
        .toEqual([expect.objectContaining({ quotationApproval: expect.objectContaining({
          quotationApprovalState: "revision_pending_client", currentQuotationApproved: false, requiresClientReapproval: true
        }) })]);
      expect((await reviews.listClientEstimates(client))[0]?.publishedReview).toMatchObject({
        id: String(round!._id), status: "pending", snapshot: { lineItems: [expect.objectContaining({
          id: lineId, customizationType: "custom", quantity, ratePaise: sellingUnitRate, amountPaise: subtotal
        })] }
      });
      const pendingLine = round!.estimateSnapshot.lineItems[0]!;
      const readProcurementCosts = (source: Parameters<typeof resolveApprovedProcurementCustomCosts>[0]) =>
        mongoose.connection.transaction(session => resolveApprovedProcurementCustomCosts(source, session));
      expect(await readProcurementCosts({ estimateId: "collab-estimate", allLineItems: [{
        key: lineId, roomId: pendingLine.roomId, mainLineId: pendingLine.mainLineId,
        customizationType: "custom", approvedPricingMode: pendingLine.pricingMode, customCostApproval: pendingLine.customCostApproval
      }] })).toEqual(new Map());
      await decide({ id: String(round!._id), version: round!.version });
      const approved = (await EstimateModel.findById("collab-estimate").lean())!;
      expect(approved.estimation.finalApproval).toMatchObject({ reviewRoundId: String(round!._id) });
      const rounds = await readProcurementDashboardApprovalRounds(["collab-estimate"]);
      const procurementSource = approvedProcurementSnapshotFromRows(approved, rounds.get("collab-estimate")!);
      expect(procurementSource.estimateReviewRoundId).toBe(String(round!._id));
      expect(await readProcurementCosts(procurementSource)).toEqual(pricingMode === "pmc"
        ? new Map([[lineId, { kind: "unit", baseCostPaise: proposedUnitRate }]])
        : new Map());
      if (pricingMode === "pmc") {
        const frozenLine = procurementSource.allLineItems[0]!;
        const reference = frozenLine.customCostApproval!;
        const fingerprint = reference.sourceFingerprint;
        const tamperedFingerprint = `${fingerprint.startsWith("a") ? "b" : "a"}${fingerprint.slice(1)}`;
        expect(await readProcurementCosts({ ...procurementSource, allLineItems: [{
          ...frozenLine, customCostApproval: { ...reference, sourceFingerprint: tamperedFingerprint }
        }] })).toEqual(new Map());
      }
      expect(await EstimateClientReviewRoundModel.findById(initial.clientReview.id).lean()).toEqual(frozen);
    }, 20_000);

  it("loads only approved items for the Designer and protects a separate saved draft", async () => {
    await preApprove();
    await assignPrimary();
    await saveDesignerAddition(12);
    const app = submissionServer();
    const detail = await request(app).get(path).set("Authorization", "Bearer designer").expect(200);
    expect(detail.body.data.lineItems).toHaveLength(2);
    expect(detail.body.data.existingItemRevisionBaseline.lineItems).toEqual([
      expect.objectContaining({ id: "stable-line", quantity: 10, amountPaise: 100_000 })
    ]);
    const salesDetail = await request(app).get(path).set("Authorization", "Bearer sales").expect(200);
    expect(salesDetail.body.data.existingItemRevisionBaseline).toBeUndefined();
    const preview = await propose(app, "designer", estimateEdit(detail.body.data.version, 10.04), { action: "preview" }).expect(409);
    expect(preview.body.error.code).toBe("ESTIMATE_REVISION_WORKING_DRAFT_CHANGED");
    expect((await EstimateModel.findById("collab-estimate").lean())!.lineItems).toHaveLength(2);
    expect(await EstimateClientReviewRoundModel.countDocuments()).toBe(1);
  });

  it("lists the shared saved items for the primary Designer without including private Add items", async () => {
    await preApprove();
    await assignPrimary();
    await ProjectModel.updateOne({ _id: "collab-project" }, { $addToSet: { assignedDesignerIds: secondaryDesigner.id } });
    const app = submissionServer();
    const version = (await EstimateModel.findById("collab-estimate").lean())!.version;
    const add = await designerAdditionInput(12);
    const additionReason = "A private painting addition.";
    await request(app).put(`${path}/designer-draft`).set("Authorization", "Bearer designer").send({
      input: { ...add, designerDraftContext: { mode: "add", reason: additionReason,
        line: { roomId: "bedroom-1", mainLineId: "wall-paint" } } },
      sourceVersion: version, expectedDraftVersion: null, mode: "add", reason: additionReason
    }).expect(200);
    const get = (actor: string) => request(app).get(path).set("Authorization", `Bearer ${actor}`);
    const initialDetail = (await get("designer").expect(200)).body.data;
    expect(initialDetail.existingItemRevisionBaseline.lineItems).toEqual([
      expect.objectContaining({ id: "stable-line", quantity: 10 })
    ]);
    expect(initialDetail.existingItemRevisionInventory.lineItems).toEqual([
      expect.objectContaining({ id: "stable-line", quantity: 10 })
    ]);
    // Simulate a saved excluded instance whose Configuration record is no longer present.
    const standard = add.lineItems[0]!;
    await EstimateModel.collection.updateOne({ _id: "collab-estimate" as never }, { $push: { lineItems: { $each: [
      { ...standard, id: "retired-custom-line", source: "configuration", catalogueId: "retired-wardrobe",
        mainLineId: "retired-wardrobe", mainLineName: "Wardrobe", roomId: "bedroom-2", roomName: "Bedroom 2",
        customizationType: "custom", pricingMode: "sub_vendor", modeTier: "premium", quantity: 3,
        ratePaise: 2700, rate: 27, included: false },
      { id: FURNITURE_VISIT_FEE_LINE_ID, source: "legacy", catalogueId: FURNITURE_VISIT_FEE_LINE_ID,
        roomName: "Services", specification: FURNITURE_VISIT_FEE_LABEL, unit: "visit", rate: 3000, quantity: 1,
        included: false }
    ] } } } as never);

    const detail = (await get("designer").expect(200)).body.data;
    expect(detail.existingItemRevisionInventory.lineItems).toEqual([
      expect.objectContaining({ id: "stable-line", roomName: "Bedroom 1", quantity: 10, included: true }),
      expect.objectContaining({ id: "retired-custom-line", roomId: "bedroom-2", roomName: "Bedroom 2",
        customizationType: "custom", pricingMode: "sub_vendor", modeTier: "premium", quantity: 3,
        ratePaise: 2700, included: false })
    ]);
    expect(detail.quotationApprovalState).toBe("source_issue");
    expect(detail.existingItemRevisionBaseline).toBeUndefined();
    for (const actor of ["sales", "super-admin", "secondary"]) {
      const response = await get(actor);
      expect([200, 403, 404]).toContain(response.status);
      expect(response.body.data?.existingItemRevisionInventory).toBeUndefined();
    }
    const unchanged = estimateEdit(version, 10);
    const tryToInclude = { ...unchanged, lineItems: [...unchanged.lineItems,
      { ...standard, id: "retired-custom-line", roomName: "Bedroom 2", included: true }] };
    const invalid = await propose(app, "designer", tryToInclude,
      { action: "preview", lineId: "retired-custom-line" });
    expect(invalid.status).toBeGreaterThanOrEqual(400);
    expect(await EstimateClientReviewRoundModel.countDocuments()).toBe(1);
  });

  it("reprices saved Custom estimates across PMC and tier changes and restores the current Standard rate", async () => {
    await seedPaintCatalogue(10_000);
    await Section.collection.updateOne({ _id: "paint-overview" as never },
      { $set: { "payload.applicableTiers": ["signature", "premium", "functional"] } });
    await Section.collection.updateOne({ _id: "paint-advanced" as never }, { $set: {
      "payload.subVendorMarginBps": 0,
      "payload.modeCalculations.pmc": { baseRatePaise: 50_000, lowQuantityLimit: "0", impactBps: 0 },
      "payload.pmcMarginBps": 2000,
      "payload.tierConfigurations.premium": { applicability: "configured", payload: {
        subVendorMarginBps: 0, pmcMarginBps: 2000, modeCalculations: {
          sub_vendor: { baseRatePaise: 12_000, lowQuantityLimit: "0", impactBps: 0 },
          pmc: { baseRatePaise: 50_000, lowQuantityLimit: "0", impactBps: 0 }
        }
      } },
      "payload.tierConfigurations.functional": { applicability: "configured", payload: {
        subVendorMarginBps: 0, modeCalculations: { sub_vendor: { baseRatePaise: 7_500, lowQuantityLimit: "0", impactBps: 0 } }
      } }
    } });
    const app = submissionServer();
    const save = (actor: string, input: Record<string, unknown>) => request(app).put(path)
      .set("Authorization", `Bearer ${actor}`).send(input);
    const configured = {
      propertyType: "2BHK", rooms: [{ id: "bedroom-1", label: "Bedroom 1" }], scopes: ["interiors"],
      selectedMainBasketIds: ["paint"]
    };
    const standard = {
      source: "configuration", catalogueId: "wall-paint", mainLineId: "wall-paint", roomId: "bedroom-1",
      roomName: "Bedroom 1", mainBasketId: "paint", subBasketId: "walls", revisionId: "paint-revision",
      uomId: "sqft", itemVersion: 1, revisionVersion: 1, pricingMode: "sub_vendor", modeTier: "signature",
      classification: "special", customizationType: "standard", rateSource: "configuration",
      quantity: 10, included: true, ratePaise: 10_000
    };
    const initialSave = await save("sales", { ...configured, expectedVersion: 1, lineItems: [standard] }).expect(200);
    const lineId = initialSave.body.data.lineItems[0].id as string;
    const initial = await preApprove();
    await assignPrimary();
    const originalApproval = await EstimateClientReviewRoundModel.findById(initial.clientReview.id).lean();
    const pricingReason = "Update the measured quantity and wall finish.";
    const cases = [
      { changes: { customizationType: "custom" }, enteredRate: 10_040, rate: 10_040,
        original: 100_000, subtotal: 100_400, reviewer: "sales", role: "estimator_sales" },
      { changes: { customizationType: "custom", quantity: 12, pricingMode: "pmc", modeTier: "premium" },
        enteredRate: 60_000, rate: 12_000, original: 100_400, subtotal: 144_000,
        reviewer: "super-admin", role: "super_admin" },
      { changes: { customizationType: "custom", quantity: 12, modeTier: "functional" },
        enteredRate: 9_000, rate: 9_000, original: 144_000, subtotal: 108_000,
        reviewer: "super-admin", role: "super_admin" },
      { changes: { modeTier: "premium", quantity: 12 },
        enteredRate: undefined, rate: 12_000, original: 108_000, subtotal: 144_000,
        reviewer: "super-admin", role: "super_admin" }
    ];
    for (const [index, { changes, enteredRate, rate, original, subtotal, reviewer, role }] of cases.entries()) {
      const before = (await EstimateModel.findById("collab-estimate").lean())!;
      const input = { ...configured, expectedVersion: before.version,
        lineItems: [{ ...standard, id: lineId, ...changes, ratePaise: enteredRate ?? 10_000 }],
        designerDraftContext: { mode: "edit", reason: pricingReason, line: { lineId } }
      };
      const previewCommand = { action: "preview", lineId, reason: pricingReason, proposedCustomUnitRatePaise: enteredRate };
      const previewInput = { ...input, existingItemRevision: previewCommand };
      if (index === 1) {
        await save("secondary", previewInput).expect(404);
        await save("designer", input).expect(409);
        const badPrice = await save("designer", { ...previewInput,
          existingItemRevision: { ...previewCommand, proposedCustomUnitRatePaise: enteredRate! + 1 } });
        expect(badPrice.status, JSON.stringify(badPrice.body.error)).toBe(400);
        expect(badPrice.body.error.code).toBe("ESTIMATE_REVISION_CUSTOM_PRICE_INVALID");
      }
      const preview = await save("designer", previewInput);
      expect(preview.status, JSON.stringify(preview.body.error)).toBe(200);
      expect(preview.body.data.existingItemRevision).toMatchObject({ status: "preview", approverRole: role,
        originalSubtotalPaise: original, proposedSubtotalPaise: subtotal, originalLinePaise: original, proposedLinePaise: subtotal });
      const privateDraft = (await request(app).put(`${path}/designer-draft`).set("Authorization", "Bearer designer").send({
        input, sourceVersion: before.version, expectedDraftVersion: null, mode: "edit", reason: pricingReason
      }).expect(200)).body.data;
      const proposal = (await save("designer", { ...input, existingItemRevision: {
        ...previewCommand, action: "submit", proposalDigest: preview.body.data.existingItemRevision.proposalDigest
      }, designerDraftSubmission: { id: privateDraft.id, expectedDraftVersion: privateDraft.version,
        requestId: `saved-item-edit-${index}` } }).expect(200)).body.data.existingItemRevision;
      expect(await EstimateModel.findById("collab-estimate").lean()).toEqual(before);
      const reviewed = await reviewProposal(app, proposal.id, reviewer, { expectedVersion: proposal.expectedVersion }).expect(200);
      expect(reviewed.body.data.status).toBe("awaiting_client");
      const round = await EstimateClientReviewRoundModel.findOne({ estimateId: "collab-estimate", phase: "post", status: "pending" }).lean();
      expect(round).toMatchObject({ estimateSnapshot: { subtotalPaise: subtotal,
        lineItems: [expect.objectContaining({ id: lineId, customizationType: changes.customizationType ?? "standard",
          pricingMode: "pricingMode" in changes ? changes.pricingMode : "sub_vendor",
          modeTier: changes.modeTier ?? "signature", quantity: changes.quantity ?? 10, ratePaise: rate, amountPaise: subtotal })]
      } });
      if (index === 1) {
        expect(round!.estimateSnapshot.lineItems[0]!.pmcPaymentSplit)
          .toMatchObject({ vendorAmountPaise: 720_000, lisnoAmountPaise: 144_000 });
        const detail = (await request(app).get(path).set("Authorization", "Bearer designer").expect(200)).body.data;
        const [saved] = detail.existingItemRevisionInventory.lineItems;
        expect(saved).toMatchObject({ id: lineId, customizationType: "custom", pricingMode: "pmc",
          quantity: 12, modeTier: "premium", ratePaise: 12_000,
          pmcPaymentSplit: { vendorAmountPaise: 720_000, lisnoAmountPaise: 144_000 } });
        expect(saved.pmcMarginSnapshot).toBeUndefined();
      }
      if (index === 2) {
        expect(round!.estimateSnapshot.pmcPaymentSummary).toBeUndefined();
        expect(round!.estimateSnapshot.lineItems[0]!.pmcPaymentSplit).toBeUndefined();
      }
      if (index === 3) expect(round!.estimateSnapshot.lineItems[0]!.customCostApproval).toBeFalsy();
      await decide({ id: String(round!._id), version: round!.version });
      if (index < cases.length - 1) {
        const approved = (await EstimateModel.findById("collab-estimate").lean())!;
        await collaboration.unlock(sales, "collab-estimate", { expectedVersion: approved.version,
          reviewRoundId: String(round!._id), reason: "Prepare another requested wall finish revision.",
          idempotencyKey: `unlock-saved-item-edit-${index}` });
      }
    }
    expect(await EstimateClientReviewRoundModel.findById(initial.clientReview.id).lean()).toEqual(originalApproval);
    expect(await EstimateCustomCostRequestModel.countDocuments({ estimateId: "collab-estimate" })).toBe(0);
  }, 30_000);

  it("uses saved neighbor prices for scoped revisions and retains an excluded retired line through approval", async () => {
    await seedPaintCatalogue(10_000);
    const otherLines = [
      { id: "wall-primer", name: "Wall primer", ratePaise: 4000 },
      { id: "wall-sealer", name: "Wall sealer", ratePaise: 2000 }
    ];
    for (const { id, name, ratePaise } of otherLines) {
      await MainLine.collection.insertOne({ _id: id as never, name, basketId: "paint", subBasketId: "walls",
        itemType: "main_line", status: "active", version: 1, activeRevisionId: `${id}-revision`, displayOrder: 2 });
      await Revision.collection.insertOne({ _id: `${id}-revision` as never, mainLineId: id, status: "active", revisionNumber: 1, version: 1 });
      await Section.collection.insertMany([
        { _id: `${id}-overview` as never, mainLineId: id, revisionId: `${id}-revision`, sectionKey: "overview",
          applicability: "configured", version: 1, payload: { uomId: "sqft", clientVisible: true, applicableTiers: ["signature"] } },
        { _id: `${id}-advanced` as never, mainLineId: id, revisionId: `${id}-revision`, sectionKey: "advanced",
          applicability: "configured", version: 1, payload: { subVendorMarginBps: 0, modeCalculations: { sub_vendor: { baseRatePaise: ratePaise } } } }
      ]);
    }
    const app = submissionServer();
    const save = (actor: string, input: Record<string, unknown>) => request(app).put(path)
      .set("Authorization", `Bearer ${actor}`).send(input);
    const configured = { propertyType: "2BHK", rooms: [{ id: "bedroom-1", label: "Bedroom 1" }],
      scopes: ["interiors"], selectedMainBasketIds: ["paint"] };
    const makeLine = (id: string, ratePaise: number, quantity: number, included = true, revisionId = `${id}-revision`) => ({
      source: "configuration", catalogueId: id, mainLineId: id, roomId: "bedroom-1", roomName: "Bedroom 1",
      mainBasketId: "paint", subBasketId: "walls", revisionId, uomId: "sqft", itemVersion: 1, revisionVersion: 1,
      pricingMode: "sub_vendor", modeTier: "signature", rateSource: "configuration", quantity, included, ratePaise
    });
    const rows = [makeLine("wall-paint", 10_000, 10, true, "paint-revision"), makeLine("wall-primer", 4000, 5),
      makeLine("wall-sealer", 2000, 3, false)];
    const initialSave = await save("sales", { ...configured, expectedVersion: 1, lineItems: rows }).expect(200);
    const [target, neighbor, retired] = rows.map((line, index) => ({ ...line, id: initialSave.body.data.lineItems[index].id as string }));
    await preApprove();
    await assignPrimary();
    const before = (await EstimateModel.findById("collab-estimate").lean())!;
    await MainLine.collection.deleteOne({ _id: "wall-sealer" as never });
    const setRate = (id: string, baseRatePaise: number) => Section.collection.updateOne({ _id: id as never },
      { $set: { "payload.modeCalculations.sub_vendor.baseRatePaise": baseRatePaise } });
    await setRate("wall-primer-advanced", 6000);

    const edit = { ...configured, expectedVersion: before.version,
      lineItems: [{ ...target!, quantity: 11 }, neighbor!, retired!] };
    const command = { lineId: target!.id, reason };
    const tryPreview = (lineItems: typeof edit.lineItems) => save("designer", { ...edit, lineItems,
      existingItemRevision: { ...command, action: "preview" } });
    for (const tampered of [[edit.lineItems[0]!, { ...neighbor!, quantity: 6 }, retired!],
      [edit.lineItems[0]!, { ...neighbor!, ratePaise: 6000 }, retired!], [edit.lineItems[0]!, retired!],
      [neighbor!, retired!], [{ ...edit.lineItems[0]!, included: false }, neighbor!, retired!]]) {
      const rejected = await tryPreview(tampered).expect(409);
      expect(rejected.body.error.code).toBe("ESTIMATE_SALES_REVISION_SCOPE_CHANGED");
    }
    await tryPreview([...edit.lineItems, edit.lineItems[0]!]).expect(400);
    await tryPreview([...edit.lineItems, neighbor!]).expect(400);
    const preview = await tryPreview(edit.lineItems).expect(200);
    expect(preview.body.data.existingItemRevision).toMatchObject({ originalSubtotalPaise: 120_000, proposedSubtotalPaise: 130_000 });
    const omitted = await tryPreview(edit.lineItems.slice(0, 2)).expect(200);
    expect(omitted.body.data.existingItemRevision.proposalDigest).toBe(preview.body.data.existingItemRevision.proposalDigest);
    await MainLine.collection.deleteOne({ _id: "wall-primer" as never });
    const missing = await tryPreview(edit.lineItems).expect(200);
    expect(missing.body.data.existingItemRevision.proposalDigest).toBe(preview.body.data.existingItemRevision.proposalDigest);
    await MainLine.collection.insertOne({ _id: "wall-primer" as never, name: "Wall primer", basketId: "paint", subBasketId: "walls",
      itemType: "main_line", status: "active", version: 1, activeRevisionId: "wall-primer-revision", displayOrder: 2 });
    const input = { ...edit, designerDraftContext: { mode: "edit", reason, line: { lineId: target!.id } } };
    const privateDraft = (await request(app).put(`${path}/designer-draft`).set("Authorization", "Bearer designer").send({
      input, sourceVersion: before.version, expectedDraftVersion: null, mode: "edit", reason
    }).expect(200)).body.data;
    const proposal = (await save("designer", { ...input,
      existingItemRevision: { ...command, action: "submit", proposalDigest: preview.body.data.existingItemRevision.proposalDigest },
      designerDraftSubmission: { id: privateDraft.id, expectedDraftVersion: privateDraft.version, requestId: "saved-neighbor-review" }
    }).expect(200)).body.data.existingItemRevision;
    expect(await EstimateModel.findById("collab-estimate").lean()).toEqual(before);
    await setRate("wall-primer-advanced", 4000);
    await setRate("paint-advanced", 9500);
    const stale = await reviewProposal(app, proposal.id, "super-admin", { expectedVersion: proposal.expectedVersion }).expect(409);
    expect(stale.body.error.code).toBe("ESTIMATE_REVISION_STALE");
    expect(await EstimateModel.findById("collab-estimate").lean()).toEqual(before);
    await setRate("paint-advanced", 10_000);
    const reviewed = await reviewProposal(app, proposal.id, "super-admin", { expectedVersion: proposal.expectedVersion }).expect(200);
    expect(reviewed.body.data.status).toBe("awaiting_client");
    const post = await EstimateClientReviewRoundModel.findOne({ estimateId: "collab-estimate", phase: "post" }).lean();
    expect(post?.estimateSnapshot.lineItems).toEqual([
      expect.objectContaining({ id: target!.id, quantity: 11, ratePaise: 10_000, amountPaise: 110_000 }),
      expect.objectContaining({ id: neighbor!.id, quantity: 5, ratePaise: 4000, amountPaise: 20_000 }),
      expect.objectContaining({ id: retired!.id, quantity: 3, included: false })
    ]);
    await decide({ id: String(post!._id), version: post!.version });
  }, 30_000);

  it("routes to assigned Sales, requires a note, and publishes exactly the reviewed values before Client approval", async () => {
    const initial = await preApprove();
    await assignPrimary();
    const app = submissionServer();
    const before = (await EstimateModel.findById("collab-estimate").lean())!;
    const frozen = await EstimateClientReviewRoundModel.findById(initial.clientReview.id).lean();
    const edit = estimateEdit(before.version, 10.04);
    const preview = await propose(app, "designer", edit, { action: "preview" }).expect(200);
    const { proposalDigest } = preview.body.data.existingItemRevision;
    await propose(app, "designer", estimateEdit(before.version, 10.03), { action: "submit", proposalDigest }).expect(409);
    const result = await propose(app, "designer", edit, { action: "submit", proposalDigest }).expect(200);
    const proposal = result.body.data.existingItemRevision;
    expect(proposal).toMatchObject({
      id: expect.any(String), approverRole: "estimator_sales", status: "pending",
      originalSubtotalPaise: 100_000, proposedSubtotalPaise: 100_400,
      changes: [expect.objectContaining({ label: "Quantity", approved: "10 sqft", proposed: "10.04 sqft" })]
    });
    const retry = await propose(app, "designer", edit, { action: "submit", proposalDigest }).expect(200);
    expect(retry.body.data.existingItemRevision).toMatchObject({ id: proposal.id, expectedVersion: proposal.expectedVersion });
    expect((await EstimateModel.findById("collab-estimate").lean())!.subtotalPaise).toBe(100_000);
    expect(await EstimateClientReviewRoundModel.countDocuments()).toBe(1);
    expect((await reviewQueue(app, "sales").expect(200)).body.data).toEqual([
      expect.objectContaining({ id: proposal.id, projectId: "collab-project", itemName: "Wardrobe" })
    ]);
    expect((await reviewQueue(app, "unrelated-sales").expect(200)).body.data).toEqual([]);
    expect((await reviewQueue(app, "super-admin").expect(200)).body.data).toEqual([]);
    for (const actor of ["unrelated-sales", "super-admin"]) {
      const wrongReviewer = await reviewProposal(app, proposal.id, actor, { expectedVersion: proposal.expectedVersion });
      expect([403, 404]).toContain(wrongReviewer.status);
    }
    await reviewProposal(app, proposal.id, "sales", { expectedVersion: proposal.expectedVersion, note: " " }).expect(400);

    const commands = await Promise.all([
      reviewProposal(app, proposal.id, "sales", { expectedVersion: proposal.expectedVersion }),
      reviewProposal(app, proposal.id, "sales", { expectedVersion: proposal.expectedVersion })
    ]);
    expect(commands.some(response => response.status === 200)).toBe(true);
    const clientRounds = await EstimateClientReviewRoundModel.find({ estimateId: "collab-estimate", phase: "post" }).lean();
    expect(clientRounds).toHaveLength(1);
    const [round] = clientRounds;
    expect(round).toMatchObject({ status: "pending", estimateSnapshot: { subtotalPaise: 100_400,
      lineItems: [expect.objectContaining({ id: "stable-line", quantity: 10.04, amountPaise: 100_400 })]
    } });
    const getClientReview = async () => (await request(app).get("/client/estimates").set("Authorization", "Bearer client")
      .expect(200)).body.data[0].publishedReview;
    // Historical Edit requests predate the explicit kind.
    await EstimateExistingItemRevisionModel.collection.updateOne({ _id: proposal.id }, { $unset: { changeKind: "" } });
    expect((await getClientReview()).requestedItemChange).toEqual({ lineId: "stable-line", kind: "edit" });
    const [staffView] = await reviews.listClientEstimates(superAdmin);
    expect(staffView?.publishedReview).toMatchObject({ id: String(round!._id), canDecide: false });
    expect(staffView?.publishedReview).not.toHaveProperty("requestedItemChange");
    expect((await EstimateModel.findById("collab-estimate").lean())!.estimation.finalApproval).toBeNull();
    expect(await EstimateClientReviewRoundModel.findById(initial.clientReview.id).lean()).toEqual(frozen);
    await decide({ id: String(round!._id), version: round!.version });
    expect(await getClientReview()).not.toHaveProperty("requestedItemChange");
    expect((await EstimateModel.findById("collab-estimate").lean())!.estimation.finalApproval)
      .toMatchObject({ reviewRoundId: String(round!._id) });
    expect(await EstimateClientReviewRoundModel.findById(initial.clientReview.id).lean()).toEqual(frozen);
    const detail = await request(app).get(path).set("Authorization", "Bearer designer").expect(200);
    expect(detail.body.data.existingItemRevision).toMatchObject({
      id: proposal.id, status: "client_approved", reviewerNote
    });
  }, 20_000);

  it("routes the exact threshold to Super Admin, preserves returns, and requires new review after Client feedback", async () => {
    await preApprove();
    await assignPrimary();
    const app = submissionServer();
    const before = (await EstimateModel.findById("collab-estimate").lean())!;
    const edit = estimateEdit(before.version, 9.95);
    const preview = await propose(app, "designer", edit, { action: "preview" }).expect(200);
    const { proposalDigest } = preview.body.data.existingItemRevision;
    const result = await propose(app, "designer", edit, { action: "submit", proposalDigest }).expect(200);
    const proposal = result.body.data.existingItemRevision;
    expect(proposal).toMatchObject({ approverRole: "super_admin", status: "pending" });
    expect((await reviewQueue(app, "sales").expect(200)).body.data).toEqual([]);
    expect((await reviewQueue(app, "super-admin").expect(200)).body.data).toEqual([expect.objectContaining({ id: proposal.id })]);
    const wrongReviewer = await reviewProposal(app, proposal.id, "sales", { expectedVersion: proposal.expectedVersion });
    expect([403, 404]).toContain(wrongReviewer.status);
    const note = "Please include the signed measurement in the change reason.";
    await reviewProposal(app, proposal.id, "super-admin", { expectedVersion: proposal.expectedVersion, decision: "return", note }).expect(200);
    const detail = await request(app).get(path).set("Authorization", "Bearer designer").expect(200);
    expect(detail.body.data.existingItemRevision).toMatchObject({ id: proposal.id, status: "returned", reviewerNote: note });
    expect((await EstimateModel.findById("collab-estimate").lean())!.subtotalPaise).toBe(100_000);
    expect(await EstimateClientReviewRoundModel.countDocuments()).toBe(1);

    const correctedReason = "Confirmed the revised wardrobe area against the signed measurements.";
    const corrected = await propose(app, "designer", edit, { action: "preview", reason: correctedReason }).expect(200);
    const resubmitted = await propose(app, "designer", edit, { action: "submit", reason: correctedReason,
      proposalDigest: corrected.body.data.existingItemRevision.proposalDigest }).expect(200);
    const nextProposal = resubmitted.body.data.existingItemRevision;
    expect(nextProposal.id).not.toBe(proposal.id);
    expect(nextProposal).toMatchObject({ status: "pending", approverRole: "super_admin", reason: correctedReason });
    await reviewProposal(app, nextProposal.id, "super-admin", { expectedVersion: nextProposal.expectedVersion }).expect(200);
    const round = await EstimateClientReviewRoundModel.findOne({ estimateId: "collab-estimate", phase: "post" }).lean();
    expect(round).toMatchObject({ status: "pending", submittedById: superAdmin.id, estimateSnapshot: { subtotalPaise: 99_500 } });
    await decide({ id: String(round!._id), version: round!.version }, "request_changes");
    const response = await request(app).get(path).set("Authorization", "Bearer designer").expect(200);
    expect(response.body.data.existingItemRevision).toMatchObject({ id: nextProposal.id, status: "client_changes_requested" });
    expect((await EstimateModel.findById("collab-estimate").lean())!.estimation.finalApproval).toBeNull();
    const followup = estimateEdit(response.body.data.version, 10.01);
    const followupPreview = await propose(app, "designer", followup, { action: "preview" }).expect(200);
    const followupResponse = await propose(app, "designer", followup, { action: "submit",
      proposalDigest: followupPreview.body.data.existingItemRevision.proposalDigest }).expect(200);
    expect(followupResponse.body.data.existingItemRevision).toMatchObject({
      status: "pending", approverRole: "estimator_sales", originalSubtotalPaise: 100_000, proposedSubtotalPaise: 100_100
    });
    expect(await EstimateClientReviewRoundModel.countDocuments()).toBe(2);
  }, 20_000);
});

describe("private Designer estimate drafts", () => {
  const estimatePath = "/leads/collab-lead/estimate";
  const draftPath = `${estimatePath}/designer-draft`;
  const reason = "Private note about a corrected measurement.";

  beforeEach(async () => {
    await UserModel.insertMany([superAdmin, unrelatedSales, secondaryDesigner, unrelatedDesigner].map(user => ({
      _id: user.id, name: user.name, email: user.email, emailNormalized: user.email,
      passwordHash: "synthetic", role: user.role, active: true, accountKind: "standard", version: 1
    })));
  });

  const readDraft = (app: ReturnType<typeof submissionServer>, actor = "designer", path = draftPath) =>
    request(app).get(path).set("Authorization", `Bearer ${actor}`);

  const editInput = (version: number, quantity: number) => ({
    expectedVersion: version, propertyType: "2BHK", rooms: [{ id: "bedroom-1", label: "Bedroom 1" }], scopes: ["interiors"],
    designerDraftContext: { mode: "edit", reason, line: { lineId: "stable-line" } },
    lineItems: [{ id: "stable-line", source: "legacy", catalogueId: "legacy-item", roomName: "Bedroom 1",
      specification: "Wardrobe", unit: "sqft", rate: 100, quantity, included: true }]
  });

  const putDraft = (app: ReturnType<typeof submissionServer>, input: Record<string, unknown>,
    sourceVersion: number, expectedDraftVersion: number | null, mode: "add" | "edit" = "edit", actor = "designer") =>
    request(app).put(draftPath).set("Authorization", `Bearer ${actor}`)
      .send({ input, sourceVersion, expectedDraftVersion, mode, reason });

  const discard = (app: ReturnType<typeof submissionServer>, expectedDraftVersion: number, actor = "designer") =>
    request(app).delete(draftPath).set("Authorization", `Bearer ${actor}`).send({ expectedDraftVersion });

  it("keeps private values out of shared reads, exports and tasks before save and after discard", async () => {
    const otherProject = await createAdditionalApprovedProject("other-private", 23);
    await ProjectModel.updateOne({ _id: otherProject.projectId }, { $set: { primaryDesignerId: unrelatedDesigner.id, assignedDesignerIds: [unrelatedDesigner.id] } });
    await EstimateModel.updateOne({ _id: otherProject.estimateId }, { $set: { designPlanDesignerId: unrelatedDesigner.id } });
    const originalApproval = await preApprove();
    await assignPrimary();
    await ProjectModel.updateOne({ _id: "collab-project" }, { $addToSet: { assignedDesignerIds: secondaryDesigner.id } });
    const exportPdf = vi.fn(async (_input: unknown) => ({ filename: "fixture.pdf", bytes }));
    const app = submissionServer({ generate: exportPdf });
    const originalEstimate = (await EstimateModel.findById("collab-estimate").lean())!;
    const noStore = await readDraft(app).expect(200);
    expect(noStore.body.data).toBeNull();
    expect(noStore.headers["cache-control"]).toContain("no-store");
    const sharedReads = [
      [estimatePath, "sales"],
      [estimatePath, "super-admin"],
      ["/estimates", "sales"],
      ["/estimates", "super-admin"],
      ["/client/estimates", "client"],
      ["/estimate-revision-approvals", "sales"],
      ["/estimate-revision-approvals", "super-admin"]
    ] as const;
    const readShared = (path: string, actor: string) =>
      request(app).get(path).set("Authorization", `Bearer ${actor}`).expect(200);
    const before = await Promise.all(sharedReads.map(([path, actor]) => readShared(path, actor)));
    expect(before[0]!.body.data).toMatchObject({ subtotalPaise: 100_000 });
    expect(before[1]!.body.data).toMatchObject({ subtotalPaise: 100_000 });
    expect(before[4]!.body.data).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "collab-estimate", subtotalPaise: 100_000 }),
      expect.objectContaining({ id: otherProject.estimateId, subtotalPaise: 230_000 })
    ]));
    const approvalBefore = await EstimateClientReviewRoundModel.findById(originalApproval.clientReview.id).lean();
    const tasksBefore = await ProjectWorkflowTaskModel.find().sort({ _id: 1 }).lean();
    await request(app).get("/estimates/collab-estimate/pdf").set("Authorization", "Bearer sales").expect(200);
    const pdfInputBefore = exportPdf.mock.calls.at(-1)?.[0] as { lineItems: unknown };
    const input = editInput(originalEstimate.version, 13.37);
    const privateDraft = (await putDraft(app, input, originalEstimate.version, null).expect(200)).body.data;
    expect(privateDraft).toMatchObject({
      id: expect.any(String), projectId: "collab-project", estimateId: "collab-estimate", mode: "edit",
      sourceVersion: originalEstimate.version, version: 1, stale: false, reason,
      input: { lineItems: [expect.objectContaining({ id: "stable-line", quantity: 13.37 })] }
    });
    expect((await readDraft(submissionServer()).expect(200)).body.data).toEqual(privateDraft);
    for (const actor of ["sales", "unrelated-sales", "super-admin", "client", "secondary", "unrelated"]) {
      for (const response of [
        await readDraft(app, actor),
        await putDraft(app, input, originalEstimate.version, privateDraft.version, "edit", actor),
        await discard(app, privateDraft.version, actor)
      ]) {
        expect([403, 404]).toContain(response.status);
        expect(JSON.stringify(response.body)).not.toContain(reason);
        expect(JSON.stringify(response.body)).not.toContain(privateDraft.id);
      }
    }
    const otherDraft = await readDraft(app, "unrelated", "/leads/collab-lead-other-private/estimate/designer-draft").expect(200);
    expect(otherDraft.body.data).toBeNull();
    const after = await Promise.all(sharedReads.map(([path, actor]) => readShared(path, actor)));
    expect(after.map(response => response.body.data)).toEqual(before.map(response => response.body.data));
    await request(app).get("/estimates/collab-estimate/pdf").set("Authorization", "Bearer sales").expect(200);
    expect(pdfInputBefore.lineItems).toBeDefined();
    expect(exportPdf.mock.calls.at(-1)?.[0]).toMatchObject({ lineItems: pdfInputBefore.lineItems });
    expect((await discard(app, privateDraft.version).expect(200)).body.data).toBeNull();
    expect((await readDraft(app).expect(200)).body.data).toBeNull();
    expect(await EstimateModel.findById("collab-estimate").lean()).toEqual(originalEstimate);
    expect(await EstimateClientReviewRoundModel.findById(originalApproval.clientReview.id).lean()).toEqual(approvalBefore);
    expect(await EstimateClientReviewRoundModel.countDocuments()).toBe(2);
    expect(await ProjectWorkflowTaskModel.find().sort({ _id: 1 }).lean()).toEqual(tasksBefore);
    expect(JSON.stringify(await AuditEventModel.find().lean())).not.toContain(reason);
  });

  it("enforces draft compare-and-swap and denies private content after reassignment", async () => {
    await preApprove();
    await assignPrimary();
    const app = submissionServer();
    const version = (await EstimateModel.findById("collab-estimate").lean())!.version;
    const initial = (await putDraft(app, editInput(version, 11), version, null).expect(200)).body.data;
    const contenders = await Promise.all([
      putDraft(app, editInput(version, 12), version, initial.version),
      putDraft(app, editInput(version, 14), version, initial.version)
    ]);
    expect(contenders.map(response => response.status).sort()).toEqual([200, 409]);
    const updated = contenders.find(response => response.status === 200)!.body.data;
    expect(updated.version).toBeGreaterThan(initial.version);
    await discard(app, initial.version).expect(409);
    await EstimateModel.updateOne({ _id: "collab-estimate" }, { $inc: { version: 1 } });
    const stale = await readDraft(app).expect(200);
    expect(stale.body.data).toMatchObject({ id: initial.id, stale: true, input: updated.input });
    await putDraft(app, editInput(version, 15), version, updated.version).expect(409);
    await ProjectModel.updateOne({ _id: "collab-project" }, { $set: { primaryDesignerId: secondaryDesigner.id, assignedDesignerIds: [secondaryDesigner.id] } });
    await EstimateModel.updateOne({ _id: "collab-estimate" }, { $set: { designPlanDesignerId: secondaryDesigner.id } });
    const lostAccess = await readDraft(app);
    expect([403, 404]).toContain(lostAccess.status);
    expect(JSON.stringify(lostAccess.body)).not.toContain(reason);
    const replacement = await readDraft(app, "secondary").expect(200);
    expect(replacement.body.data).toBeNull();
  });

  it("keeps an earlier Add draft and a new Edit draft independent by mode", async () => {
    await preApprove();
    await assignPrimary();
    const app = submissionServer();
    const base = await designerAdditionInput(12);
    const addition = { ...base, designerDraftContext: { mode: "add", reason, line: { roomId: "bedroom-1", mainLineId: "wall-paint" } } };
    const original = (await putDraft(app, addition, base.expectedVersion, null, "add").expect(200)).body.data;
    const saved = await PrivateDesignerEstimateDraftModel.findById(original.id).select("+input").lean();
    const legacyId = `designer-draft-${quotationSnapshotDigest({
      leadId: saved!.leadId, projectId: saved!.projectId, estimateId: saved!.estimateId, authorId: saved!.authorId
    })}`;
    await PrivateDesignerEstimateDraftModel.deleteOne({ _id: original.id });
    await PrivateDesignerEstimateDraftModel.collection.insertOne({ ...saved!, _id: legacyId });
    const readMode = (mode: string, actor = "designer") => readDraft(app, actor).query({ mode });
    await readMode("other").expect(400);
    expect((await readMode("add").expect(200)).body.data).toMatchObject({ id: legacyId, mode: "add" });
    expect((await readMode("edit").expect(200)).body.data).toBeNull();
    const input = editInput(base.expectedVersion, 10.04);
    const edit = (await putDraft(app, input, base.expectedVersion, null).expect(200)).body.data;
    expect(edit).toMatchObject({ mode: "edit", version: 1, input });
    expect(edit.id).not.toBe(legacyId);
    const updatedAdd = (await putDraft(app, addition, base.expectedVersion, original.version, "add").expect(200)).body.data;
    expect(updatedAdd).toMatchObject({ id: legacyId, mode: "add", version: original.version + 1 });
    for (const mode of ["add", "edit"]) {
      const denied = await readMode(mode, "sales");
      expect([403, 404]).toContain(denied.status);
      expect(JSON.stringify(denied.body)).not.toContain(reason);
    }
    const release = (body: Record<string, unknown>) =>
      request(app).put(estimatePath).set("Authorization", "Bearer designer").send(body);
    const preview = await release({ ...input, designerDraftContext: undefined,
      existingItemRevision: { action: "preview", lineId: "stable-line", reason } }).expect(200);
    const revision = { action: "submit", lineId: "stable-line", reason, proposalDigest: preview.body.data.existingItemRevision.proposalDigest };
    const wrongRelease = await release({ ...input, existingItemRevision: revision,
      designerDraftSubmission: { id: legacyId, expectedDraftVersion: updatedAdd.version, requestId: "cross-mode-release" } });
    expect([404, 409]).toContain(wrongRelease.status);
    expect((await readMode("add").expect(200)).body.data.input).toEqual(original.input);
    expect((await readMode("edit").expect(200)).body.data.input).toEqual(edit.input);
    await discard(app, edit.version).expect(409);
    const command = { ...input, existingItemRevision: revision,
      designerDraftSubmission: { id: edit.id, expectedDraftVersion: edit.version, requestId: "mode-edit-release" } };
    const released = await release(command).expect(200);
    expect((await release(command).expect(200)).body.data.existingItemRevision.id).toBe(released.body.data.existingItemRevision.id);
    expect((await readMode("edit").expect(200)).body.data).toBeNull();
    expect((await readMode("add").expect(200)).body.data.input).toEqual(original.input);
    await discard(app, edit.version).expect(409);
    await request(app).delete(draftPath).set("Authorization", "Bearer designer").send({ mode: "add", expectedDraftVersion: updatedAdd.version }).expect(200);
    expect((await readMode("add").expect(200)).body.data).toBeNull();
  });

  it("hands the exact saved edit to the routed reviewer only once", async () => {
    await preApprove();
    await assignPrimary();
    const app = submissionServer();
    const before = (await EstimateModel.findById("collab-estimate").lean())!;
    const input = editInput(before.version, 10.04);
    const draft = (await putDraft(app, input, before.version, null).expect(200)).body.data;
    const stage = (body: Record<string, unknown>) =>
      request(app).put(estimatePath).set("Authorization", "Bearer designer").send(body);
    const preview = await stage({ ...input, designerDraftContext: undefined,
      existingItemRevision: { action: "preview", lineId: "stable-line", reason } }).expect(200);
    const proposalDigest = preview.body.data.existingItemRevision.proposalDigest;
    const command = {
      ...input, existingItemRevision: { action: "submit", lineId: "stable-line", reason, proposalDigest },
      designerDraftSubmission: { id: draft.id, expectedDraftVersion: draft.version, requestId: "private-edit-submit-one" }
    };
    await stage({ ...command, lineItems: [{ ...input.lineItems[0], quantity: 10.03 }] }).expect(409);
    expect((await readDraft(app).expect(200)).body.data.id).toBe(draft.id);
    const [submitted, retried] = await Promise.all([stage(command), stage(command)]);
    expect([submitted.status, retried.status]).toEqual([200, 200]);
    const requestId = submitted.body.data.existingItemRevision.id;
    expect(retried.body.data.existingItemRevision.id).toBe(requestId);
    await stage({ ...command, lineItems: [{ ...input.lineItems[0], quantity: 10.07 }] }).expect(409);
    const salesQueue = await request(app).get("/estimate-revision-approvals").set("Authorization", "Bearer sales").expect(200);
    expect(salesQueue.body.data).toEqual([expect.objectContaining({
      id: requestId, status: "pending", reason, proposedSubtotalPaise: 100_400
    })]);
    const adminQueue = await request(app).get("/estimate-revision-approvals").set("Authorization", "Bearer super-admin").expect(200);
    expect(adminQueue.body.data).toEqual([]);
    const reviewerEstimate = await request(app).get(estimatePath).set("Authorization", "Bearer sales").expect(200);
    expect(reviewerEstimate.body.data.existingItemRevision).toMatchObject({ id: requestId, reason, proposedSubtotalPaise: 100_400 });
    const adminEstimate = await request(app).get(estimatePath).set("Authorization", "Bearer super-admin").expect(200);
    expect(adminEstimate.body.data.existingItemRevision).toBeUndefined();
    expect(JSON.stringify(adminEstimate.body)).not.toContain(reason);
    expect((await readDraft(app).expect(200)).body.data).toBeNull();
    expect(await EstimateModel.findById("collab-estimate").lean()).toEqual(before);
  });

  it.each([
    { qty: 0.04, delta: 400, approver: "estimator_sales", reviewer: "sales", wrongReviewer: "super-admin" },
    { qty: 0.05, delta: 500, approver: "super_admin", reviewer: "super-admin", wrongReviewer: "sales" },
    { qty: 2, delta: 20_000, approver: "super_admin", reviewer: "super-admin", wrongReviewer: "sales" }
  ])("routes a private Add at $delta paise through $approver and one Client review", async ({ qty, delta, approver, reviewer, wrongReviewer }) => {
    const initial = await preApprove();
    await assignPrimary();
    if (qty === 2) await mongoose.connection.transaction(session => ensurePendingProjectFinanceBucket({
      workflowVersion: 3, projectId: "collab-project", estimateId: "collab-estimate", estimateVersion: initial.clientReview.estimateVersion,
      estimateReviewRoundId: initial.clientReview.id, approvedSubtotalRupees: 1000, approvedGstRupees: 180,
      approvedContractTotalRupees: 1180, approvedSubtotalPaise: 100_000, approvedGstPaise: 18_000,
      approvedContractTotalPaise: 118_000, createdById: client.id, occurredAt: now
    }, session));
    const app = submissionServer();
    const base = await designerAdditionInput(12);
    const input = { ...base, lineItems: base.lineItems.map(line => line.catalogueId === "wall-paint" ? { ...line, quantity: qty } : line),
      designerDraftContext: { mode: "add", reason, line: { roomId: "bedroom-1", mainLineId: "wall-paint" } } };
    const before = await EstimateModel.findById("collab-estimate").lean();
    const privateDraft = (await putDraft(app, input, base.expectedVersion, null, "add").expect(200)).body.data;
    expect((await readDraft(app).expect(200)).body.data.input.lineItems).toHaveLength(2);
    expect(await EstimateExistingItemRevisionModel.countDocuments()).toBe(0);
    const release = (body: Record<string, unknown>) =>
      request(app).put(estimatePath).set("Authorization", "Bearer designer").send(body);
    await release(input).expect(409);
    const quoted = (await release({ ...input, designerAdditionPreview: true }).expect(200)).body.data.existingItemRevision;
    expect(quoted).toMatchObject({ changeKind: "add", status: "preview", approverRole: approver,
      originalLinePaise: 0, proposedLinePaise: delta, originalSubtotalPaise: 100_000, proposedSubtotalPaise: 100_000 + delta });
    expect(await EstimateExistingItemRevisionModel.countDocuments()).toBe(0);
    expect(await EstimateModel.findById("collab-estimate").lean()).toEqual(before);
    const command = { ...input, designerAdditionProposalDigest: quoted.proposalDigest,
      designerDraftSubmission: { id: privateDraft.id, expectedDraftVersion: privateDraft.version, requestId: "private-add-submit-one" } };
    await release({ ...command, designerAdditionProposalDigest: "a".repeat(64) }).expect(409);
    const released = (await release(command).expect(200)).body.data;
    expect(released.existingItemRevision).toMatchObject({ lineId: quoted.lineId, changeKind: "add", status: "pending", approverRole: approver });
    expect(await EstimateModel.findById("collab-estimate").lean()).toEqual(before);
    const replay = (await release(command).expect(200)).body.data;
    expect(replay.existingItemRevision.id).toBe(released.existingItemRevision.id);
    expect(await EstimateExistingItemRevisionModel.countDocuments()).toBe(1);
    expect((await readDraft(app).expect(200)).body.data).toBeNull();
    expect(await EstimateClientReviewRoundModel.countDocuments({ estimateId: "collab-estimate", phase: "post" })).toBe(0);

    const { id, expectedVersion } = released.existingItemRevision;
    const decideReview = (actor: string, note = "Confirm the priced addition") =>
      request(app).post(`/estimate-revision-approvals/${id}/decision`).set("Authorization", `Bearer ${actor}`)
        .send({ expectedVersion, decision: "approve", note });
    await decideReview(wrongReviewer).expect(404);
    await decideReview(reviewer, " ").expect(400);
    const pendingClient = (await decideReview(reviewer).expect(200)).body.data;
    expect(pendingClient).toMatchObject({ id, status: "awaiting_client", changeKind: "add" });
    const rounds = await EstimateClientReviewRoundModel.find({ estimateId: "collab-estimate", phase: "post" }).lean();
    expect(rounds).toHaveLength(1);
    const round = rounds[0]!;
    expect(round.estimateSnapshot.lineItems).toEqual([
      expect.objectContaining({ id: "stable-line", amountPaise: 100_000 }),
      expect.objectContaining({ id: quoted.lineId, amountPaise: delta })
    ]);
    const getClientReview = async () => (await request(app).get("/client/estimates").set("Authorization", "Bearer client")
      .expect(200)).body.data[0].publishedReview;
    expect((await getClientReview()).requestedItemChange).toEqual({ lineId: quoted.lineId, kind: "add" });
    if (qty === 0.04) {
      const proposal = (await EstimateExistingItemRevisionModel.findById(id).lean())!;
      await EstimateExistingItemRevisionModel.collection.updateOne({ _id: id }, { $set: { proposalDigest: "f".repeat(64) } });
      const unbound = await getClientReview();
      expect(unbound).toMatchObject({ id: String(round._id), canDecide: true });
      expect(unbound).not.toHaveProperty("requestedItemChange");
      await EstimateExistingItemRevisionModel.collection.updateOne({ _id: id }, { $set: { proposalDigest: proposal.proposalDigest } });
      await EstimateExistingItemRevisionModel.collection.updateOne({ _id: id }, { $set: { clientReviewRoundId: initial.clientReview.id } });
      expect(await getClientReview()).not.toHaveProperty("requestedItemChange");
      await EstimateExistingItemRevisionModel.collection.updateOne({ _id: id }, { $set: { clientReviewRoundId: String(round._id) } });

      // Current Configuration can hide a row that was visible at publication.
      await Section.collection.updateOne({ _id: "paint-overview" as never }, { $set: { "payload.clientVisible": false } });
      const hidden = await getClientReview();
      expect(hidden).not.toHaveProperty("requestedItemChange");
      expect(hidden.snapshot.lineItems.map((line: { id: string }) => line.id)).toEqual(["stable-line"]);
      await Section.collection.updateOne({ _id: "paint-overview" as never }, { $set: { "payload.clientVisible": true } });
    }
    if (qty === 2) {
      expect(await ProjectFinanceBucketModel.findOne({ projectId: "collab-project" }).lean()).toMatchObject({
        estimateReviewRoundId: initial.clientReview.id, approvedContractTotalPaise: 118_000, effectiveBaseline: null
      });
      const financeDecision = createEstimateDecisionService({ audit, reviews,
        estimateDesigns: { approvalReadinessForDecision: vi.fn() }, now: () => now,
        finance: { ensurePending: ensurePendingProjectFinanceBucket } });
      await financeDecision.decide({ estimateId: "collab-estimate", round: { id: String(round._id), expectedVersion: round.version },
        decision: "approve", note: "", context: { actor: client, source: "client_portal", proof: null } });
      expect(await ProjectFinanceBucketModel.findOne({ projectId: "collab-project" }).lean()).toMatchObject({
        estimateReviewRoundId: initial.clientReview.id, approvedContractTotalPaise: 118_000,
        effectiveBaseline: { estimateReviewRoundId: String(round._id), approvedContractTotalPaise: 141_600 }
      });
    } else await decide({ id: String(round._id), version: round.version });
    expect((await EstimateModel.findById("collab-estimate").lean())!.estimation?.finalApproval?.reviewRoundId).toBe(String(round._id));
  }, 30_000);

  it("queues a Custom Add only after costing, with the server-bound item and reason", async () => {
    await preApprove();
    await assignPrimary();
    const app = submissionServer();
    const base = await designerAdditionInput(12);
    await Section.collection.updateOne({ _id: "paint-advanced" as never },
      { $set: { "payload.modeCalculations.sub_vendor.lowQuantityLimit": "1" } });
    const input = { ...base, lineItems: base.lineItems.map(line => line.catalogueId === "wall-paint" ?
      { ...line, customizationType: "custom", ratePaise: null } : line),
      designerDraftContext: { mode: "add", reason, line: { roomId: "bedroom-1", mainLineId: "wall-paint" } } };
    const draft = (await putDraft(app, input, base.expectedVersion, null, "add").expect(200)).body.data;
    const released = (await request(app).put(estimatePath).set("Authorization", "Bearer designer").send({
      ...input, designerDraftSubmission: { id: draft.id, expectedDraftVersion: draft.version, requestId: "costed-add-release-one" }
    }).expect(200)).body.data;
    expect(released.capabilities).toMatchObject({ designerAdditionCostingPending: true, canPreviewCostedDesignerAddition: false });
    expect(released.pendingDesignerAddition).toBeUndefined();
    expect(await EstimateExistingItemRevisionModel.countDocuments()).toBe(0);
    const submit = (body: Record<string, unknown>) => request(app).post(`${estimatePath}/submit`)
      .set("Authorization", "Bearer designer").send(body);
    await submit({ expectedVersion: released.version }).expect(409);

    const costing = createEstimateCustomCostingService({ audit, now: () => now });
    const current = await costing.workspace(designer, "collab-estimate");
    const entry = await costing.createRequest(designer, "collab-estimate", { designerId: designer.id,
      expectedSourceRevision: current.sourceRevision, expectedAssignmentVersion: current.assignmentVersion, idempotencyKey: "custom-add-request" });
    await costing.decideRequest(designer, entry.id, { expectedVersion: entry.version, decision: "accept", idempotencyKey: "custom-add-accept" });
    const workspace = await costing.workspace(designer, "collab-estimate");
    const line = workspace.lines[0]!;
    const costed = await costing.decideCost(designer, "collab-estimate", line.lineId, {
      expectedAssignmentVersion: workspace.assignmentVersion, expectedSourceFingerprint: line.sourceFingerprint!,
      expectedLineVersion: line.version, idempotencyKey: "custom-add-cost-decision", decision: "approve",
      costs: { kind: "unit", baseCostPaise: 8031 }, note: "Confirmed Custom cost"
    });
    const detail = (await request(app).get(estimatePath).set("Authorization", "Bearer designer").expect(200)).body.data;
    expect(detail.capabilities).toMatchObject({ designerAdditionCostingPending: false, canPreviewCostedDesignerAddition: true });
    const preview = (await submit({ expectedVersion: costed.estimateVersion, designerAdditionPreview: true }).expect(200)).body.data.existingItemRevision;
    expect(preview).toMatchObject({ changeKind: "add", status: "preview", lineId: line.lineId, reason, approverRole: "super_admin",
      proposedLinePaise: 16_062, proposedSubtotalPaise: 116_062 });
    expect(await EstimateExistingItemRevisionModel.countDocuments()).toBe(0);
    const submitted = (await submit({ expectedVersion: costed.estimateVersion, designerAdditionProposalDigest: preview.proposalDigest }).expect(200)).body.data.existingItemRevision;
    expect(submitted).toMatchObject({ changeKind: "add", status: "pending", lineId: line.lineId, reason, approverRole: "super_admin" });
    expect(await EstimateClientReviewRoundModel.countDocuments({ phase: "post" })).toBe(0);
    await expect(publication.publishEstimateToClient({ estimateId: "collab-estimate", leadId: "collab-lead",
      actorId: designer.id, expectedEstimateVersion: costed.estimateVersion, expectedStatus: "draft", revisionReason: reason }))
      .rejects.toMatchObject({ code: "ESTIMATE_ADDITION_APPROVAL_REQUIRED" });
    await request(app).post(`/estimate-revision-approvals/${submitted.id}/decision`).set("Authorization", "Bearer super-admin")
      .send({ expectedVersion: submitted.expectedVersion, decision: "approve", note: "Review exact Custom addition" }).expect(200);
    const round = await EstimateClientReviewRoundModel.findOne({ estimateId: "collab-estimate", phase: "post" }).lean();
    expect(round?.estimateSnapshot.lineItems).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: line.lineId, customizationType: "custom", amountPaise: 16_062 })
    ]));
    await decide({ id: String(round!._id), version: round!.version });
    expect((await EstimateModel.findById("collab-estimate").select("+pendingDesignerAddition").lean())!.pendingDesignerAddition).toBeUndefined();
  }, 30_000);
});

describe("explicit version 3 transition", () => {
  beforeEach(async () => {
    await EstimateModel.updateOne({ _id: "collab-estimate" }, { $set: { estimation: newEstimationLifecycle() } });
    await ProjectModel.updateOne({ _id: "collab-project" }, { $set: { estimationWorkflowVersion: 2 } });
  });

  it("previews without writes, enables a clean draft, and replays the same transition once", async () => {
    const beforeEstimate = await EstimateModel.findById("collab-estimate").lean();
    const beforeProject = await ProjectModel.findById("collab-project").lean();
    const preview = await collaboration.preview(sales, "collab-estimate");
    expect(preview).toMatchObject({ eligible: true, currentWorkflowVersion: 2, targetVersion: 3, estimateVersion: 1, blockers: [] });
    expect(await EstimateModel.findById("collab-estimate").lean()).toEqual(beforeEstimate);
    expect(await ProjectModel.findById("collab-project").lean()).toEqual(beforeProject);
    expect(await AuditEventModel.countDocuments()).toBe(0);
    const input = { expectedVersion: 1, targetVersion: 3 as const, reason: "Enable the revised quotation workflow", previewFingerprint: preview.previewFingerprint };
    const enabled = await collaboration.enableQuotation(sales, "collab-estimate", input);
    expect(enabled).toMatchObject({ version: 2,
      quotationApprovalState: "source_issue", currentQuotationApproved: false, requiresClientReapproval: false,
      quotationApprovalSource: null, currentQuotationApproval: null,
      estimation: { workflowVersion: 3, phase: "pre", pricedRevision: 1, preApproval: null, salesApproval: null } });
    expect((await ProjectModel.findById("collab-project").lean())!.estimationWorkflowVersion).toBe(3);
    expect((await ProjectModel.findById("collab-project").lean())!.designWorkflowStages).toEqual(createProjectDesignWorkflow("collab-project"));
    expect(await collaboration.enableQuotation(sales, "collab-estimate", input)).toMatchObject({ version: 2,
      quotationApprovalState: "source_issue", currentQuotationApproved: false, requiresClientReapproval: false,
      quotationApprovalSource: null, currentQuotationApproval: null });
    expect(await AuditEventModel.countDocuments({ action: "estimate_collaboration_enabled" })).toBe(1);
  });

  it("reconciles an existing assignment task on the first authorized design write without resetting its deadline", async () => {
    await ProjectModel.updateOne({ _id: "collab-project" }, { $set: { designWorkflowStages: [] } });
    const preview = await collaboration.preview(sales, "collab-estimate");
    await collaboration.enableQuotation(sales, "collab-estimate", { expectedVersion: 1, targetVersion: 3,
      reason: "Enable operational quotation handoff", previewFingerprint: preview.previewFingerprint });
    const repository = createMongoRepository();
    await expect(assertDesignWorkflowSubmissionAllowed(repository, "collab-project", { phase: "upload" })).rejects.toMatchObject({
      code: "DESIGN_WORKFLOW_BLOCKED", message: expect.stringContaining("Client must approve the current Designer-revised quotation")
    });
    await preApprove(); await assignPrimary();
    expect(await ProjectWorkflowTaskModel.countDocuments({ estimateId: "collab-estimate", kind: "design_plan_upload" })).toBe(0);
    const workflow = createDesignWorkflowStateService(repository, audit, () => now);
    await EstimateModel.updateOne({ _id: "collab-estimate" }, { $set: {
      salesDesignHandoff: acknowledgedHandoffFixture(sales.id, designer.id, now.toISOString())
    } });
    const input = { action: "internal_kickoff_complete" as const, stageId: createProjectDesignWorkflow("collab-project")[0].id,
      expectedVersion: 0, idempotencyKey: "transition-kickoff-check", note: "Record handover", data: { meetingAt: now.toISOString(), designHandoverAcknowledged: true } };
    const proof = { storageReference: "synthetic-kickoff", originalFilename: "kickoff.pdf", mimeType: "application/pdf" as const, byteSize: bytes.length, sha256: sha256Hex(bytes) };
    await expect(workflow.act(designer, "collab-project", input, proof)).resolves.toMatchObject({ version: 1, replayed: false });
    const task = await ProjectWorkflowTaskModel.findOne({ estimateId: "collab-estimate", kind: "design_plan_upload" }).lean();
    expect(task).toMatchObject({ openedAt: now, assigneeUserId: designer.id, status: "open" });
    await expect(workflow.act(designer, "collab-project", input, proof)).resolves.toMatchObject({ version: 1, replayed: true });
    expect(await ProjectWorkflowTaskModel.countDocuments({ estimateId: "collab-estimate", kind: "design_plan_upload" })).toBe(1);
    expect(await ProjectWorkflowTaskModel.findById(task!._id).lean()).toEqual(task);
    expect((await repository.findDesignWorkflowState("collab-project"))!.stages.internal_kickoff?.completedAt).toBe(now.toISOString());
  });

  it("preserves valid configured stage identities and labels", async () => {
    const stages = createProjectDesignWorkflow("collab-project").map((stage, index) => ({ ...stage, id: `configured-stage-${index}`, name: `Configured ${stage.name}` }));
    await ProjectModel.updateOne({ _id: "collab-project" }, { $set: { designWorkflowStages: stages } });
    const preview = await collaboration.preview(sales, "collab-estimate");
    expect(preview.eligible).toBe(true);
    await collaboration.enableQuotation(sales, "collab-estimate", { expectedVersion: 1, targetVersion: 3,
      reason: "Preserve configured operations", previewFingerprint: preview.previewFingerprint });
    expect((await ProjectModel.findById("collab-project").lean())!.designWorkflowStages).toEqual(stages);
  });

  it.each(["duplicate ID", "blank ID", "duplicate order", "wrong order", "fractional order", "legacy type", "missing stage"])("blocks incompatible configured stages: %s", async invalid => {
    const stages = createProjectDesignWorkflow("collab-project");
    if (invalid === "duplicate ID") stages[1].id = stages[0].id;
    if (invalid === "blank ID") stages[1].id = " ";
    if (invalid === "duplicate order") stages[1].order = 0;
    if (invalid === "wrong order") { stages[0].order = 1; stages[1].order = 0; }
    if (invalid === "fractional order") stages[1].order = 1.5;
    if (invalid === "legacy type") stages[1].type = "concept_mood_board";
    if (invalid === "missing stage") stages.pop();
    await ProjectModel.collection.updateOne({ _id: "collab-project" }, { $set: { designWorkflowStages: stages } });
    const preview = await collaboration.preview(sales, "collab-estimate");
    expect(preview.eligible).toBe(false);
    expect(preview.blockers.join(" ")).toContain("Reconcile the configured design stages");
    await expect(collaboration.enableQuotation(sales, "collab-estimate", { expectedVersion: 1, targetVersion: 3,
      reason: "Invalid stage configuration", previewFingerprint: preview.previewFingerprint })).rejects.toMatchObject({ code: "ESTIMATE_TRANSITION_CONFLICT" });
    expect((await ProjectModel.findById("collab-project").lean())!.estimationWorkflowVersion).toBe(2);
    expect(await AuditEventModel.countDocuments({ action: "estimate_collaboration_enabled" })).toBe(0);
  });

  it("invalidates preview when configured stages change even without a timestamp update", async () => {
    await ProjectModel.updateOne({ _id: "collab-project" }, { $set: { designWorkflowStages: createProjectDesignWorkflow("collab-project") } });
    const before = await ProjectModel.findById("collab-project").lean();
    const preview = await collaboration.preview(sales, "collab-estimate");
    await ProjectModel.collection.updateOne({ _id: "collab-project" }, { $set: { "designWorkflowStages.0.name": "Updated handover" } });
    expect((await ProjectModel.findById("collab-project").lean())!.updatedAt).toEqual(before!.updatedAt);
    const updated = await collaboration.preview(sales, "collab-estimate");
    expect(updated.eligible).toBe(true);
    expect(updated.previewFingerprint).not.toBe(preview.previewFingerprint);
    await expect(collaboration.enableQuotation(sales, "collab-estimate", { expectedVersion: 1, targetVersion: 3,
      reason: "Stale stage preview", previewFingerprint: preview.previewFingerprint })).rejects.toMatchObject({ code: "ESTIMATE_TRANSITION_CONFLICT" });
  });

  it("requires a fresh fingerprint and leaves both project and estimate unchanged on conflicts", async () => {
    const preview = await collaboration.preview(sales, "collab-estimate");
    await ProjectModel.updateOne({ _id: "collab-project" }, { $inc: { estimateRequirementsVersion: 1 } });
    const before = await EstimateModel.findById("collab-estimate").lean();
    await expect(collaboration.enableQuotation(sales, "collab-estimate", { expectedVersion: 1, targetVersion: 3,
      reason: "New flow", previewFingerprint: preview.previewFingerprint })).rejects.toMatchObject({ code: "ESTIMATE_TRANSITION_CONFLICT" });
    expect(await EstimateModel.findById("collab-estimate").lean()).toEqual(before);
    expect((await ProjectModel.findById("collab-project").lean())!.estimationWorkflowVersion).toBe(2);
  });

  it("blocks undecided and approved history instead of manufacturing Sales evidence", async () => {
    const pending = await publish();
    const preview = await collaboration.preview(sales, "collab-estimate");
    expect(preview.eligible).toBe(false);
    expect(preview.blockers.join(" ")).toContain("Withdraw the pending Client review");
    await decide(pending.clientReview);
    const approved = await collaboration.preview(sales, "collab-estimate");
    expect(approved.eligible).toBe(false);
    expect(approved.blockers.join(" ")).toContain("Sales approval evidence");
    expect((await EstimateModel.findById("collab-estimate").lean())!.estimation.workflowVersion).toBe(2);
  });

  it("supports an eligible unversioned draft without inventing primary assignment", async () => {
    await EstimateModel.updateOne({ _id: "collab-estimate" }, { $unset: { estimation: 1 } });
    await ProjectModel.updateOne({ _id: "collab-project" }, { $unset: { estimationWorkflowVersion: 1 } });
    const preview = await collaboration.preview(sales, "collab-estimate");
    expect(preview).toMatchObject({ eligible: true, currentWorkflowVersion: null });
    await collaboration.enableQuotation(sales, "collab-estimate", { expectedVersion: 1, targetVersion: 3,
      reason: "Enable current workflow", previewFingerprint: preview.previewFingerprint });
    expect((await ProjectModel.findById("collab-project").lean())!.primaryDesignerId).toBeNull();
  });

  it("blocks mismatched project and quotation lifecycle versions", async () => {
    await ProjectModel.updateOne({ _id: "collab-project" }, { $unset: { estimationWorkflowVersion: 1 } });
    const preview = await collaboration.preview(sales, "collab-estimate");
    expect(preview.eligible).toBe(false);
    expect(preview.blockers.join(" ")).toContain("workflow versions must be reconciled");
  });
});

