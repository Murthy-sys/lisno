import { FURNITURE_VISIT_FEE_LINE_ID, FURNITURE_VISIT_FEE_LABEL } from "../src/contracts/furniture-visit-fee.js";
import { acknowledgedHandoffFixture } from "./helpers/sales-design-handoff.js";
import { seedApprovedDesignSignoff } from "./fixtures/design-signoff.js";
import { quotationSnapshotDigest } from "../src/services/quotation-digest.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import mongoose from "mongoose";
import request from "supertest";
import { createEstimatesRouter } from "../src/routes/estimates.js";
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
import { EstimateClientReviewRoundModel } from "../src/models/EstimateClientReviewRound.js";
import { EstimatePreparationSnapshotModel } from "../src/models/EstimatePreparationSnapshot.js";
import { DesignPlanReviewRoundModel } from "../src/models/DesignPlanReviewRound.js";
import { DesignWorkflowStateModel } from "../src/models/DesignWorkflowState.js";
import { ProjectFinanceBucketModel } from "../src/models/ProjectFinanceBucket.js";
import { ensurePendingProjectFinanceBucket, openProjectFinanceBucket } from "../src/services/project-finance.service.js";
import { LeadModel } from "../src/models/Lead.js";
import { ProjectModel } from "../src/models/Project.js";
import { UserModel } from "../src/models/User.js";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { createMongoRepository } from "../src/repositories/mongo.js";
import { readMongoProjectStatusEstimateEvidence } from "../src/repositories/project-status.js";
import { createAuditService } from "../src/services/audit.service.js";
import { createEstimatePublicationService } from "../src/services/estimate-publication.service.js";
import { createEstimateDecisionService } from "../src/services/estimate-decision.service.js";
import { createEstimateClientReviewService } from "../src/services/estimate-client-review.service.js";
import { createEstimateCollaborationService, resolveEstimationPreparationSource } from "../src/services/estimate-collaboration.service.js";
import { approvedProcurementSnapshotFromRows, createProcurementService, readProcurementDashboardApprovalRounds, readProcurementDashboardPortfolioReport } from "../src/services/procurement.service.js";
import { createProjectWorkflowService } from "../src/services/project-workflow.service.js";
import { createDesignerAssignmentService } from "../src/services/designer-assignment.service.js";
import { assertDesignWorkflowSubmissionAllowed, createDesignWorkflowStateService } from "../src/services/design-workflow-state.service.js";
import type { EstimateClientReviewStorage } from "../src/services/estimate-client-review-storage.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

const client = { id: "collab-client", name: "Test Client", email: "collab-client@example.test", role: "client" } as const;
const sales = { id: "collab-sales", name: "Test Sales", email: "collab-sales@example.test", role: "estimator_sales" } as const;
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
async function publishDesigner() {
  const estimate = await EstimateModel.findById("collab-estimate").lean();
  return publication.publishEstimateToClient({ estimateId: "collab-estimate", leadId: "collab-lead", actorId: designer.id,
    expectedEstimateVersion: estimate!.version, expectedStatus: "draft" });
}

function submissionServer(pdf = {} as any, reviewReaders = reviews) {
  const app = express();
  app.use(express.json());
  const auth = { authenticate: async (token: string) => token === "designer" ? designer :
    token === "secondary" ? secondaryDesigner : token === "unrelated" ? unrelatedDesigner : token === "client" ? client : sales } as any;
  const leads = { get: async () => ({ id: "collab-lead", ownerId: sales.id, projectId: "collab-project" }) } as any;
  app.use(createEstimatesRouter(auth, leads, pdf, {} as any, audit, publication, decisions, reviewReaders, {} as any));
  app.use(errorHandler);
  return app;
}

async function saveDesignerQuantity(quantity: number, options: {
  designerDraftContext?: { mode: "add" | "edit"; reason: string; line: { lineId: string } };
  expectedVersion?: number;
  status?: number;
} = {}) {
  const current = await EstimateModel.findById("collab-estimate").lean();
  const line = current!.lineItems[0]!;
  const response = await request(submissionServer()).put("/leads/collab-lead/estimate").set("Authorization", "Bearer designer")
    .send({ expectedVersion: options.expectedVersion ?? current!.version, designerDraftContext: options.designerDraftContext, propertyType: "2BHK", rooms: [{ id: "bedroom-1", label: "Bedroom 1" }], scopes: ["interiors"],
      lineItems: [{ id: "stable-line", source: "legacy", catalogueId: "legacy-item", roomName: "Bedroom 1", specification: "Wardrobe",
        unit: "sqft", rate: line.rate, quantity, included: true }] });
  if (response.status !== (options.status ?? 200)) throw new Error(`Designer save failed (${response.status}): ${JSON.stringify(response.body)}`);
  return response;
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

async function seedPaintCatalogue() {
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
      applicability: "configured", version: 1, payload: { subVendorMarginBps: 0, modeCalculations: { sub_vendor: { baseRatePaise: 1600 } } } }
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
    await saveDesignerQuantity(12);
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
    await saveDesignerQuantity(11);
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

    await saveDesignerQuantity(12);
    expect(await workflow.listDesignerTasks(designer)).toEqual([expect.objectContaining({
      quotationApproved: false, quotationApprovalState: "revision_draft", requiresClientReapproval: true
    })]);
    await expect(assertDesignWorkflowSubmissionAllowed(repository, "collab-project", { phase: "upload" }))
      .rejects.toMatchObject({ code: "DESIGN_WORKFLOW_BLOCKED" });
    const sent = await publishDesigner();
    expect(await EstimateClientReviewRoundModel.findById(sent.clientReview.id).lean()).toMatchObject({
      phase: "post", submittedById: designer.id, salesApproval: null,
      estimateVersion: initiallyApproved!.version + 1
    });
    await decide(sent.clientReview, "request_changes");
    expect((await EstimateModel.findById("collab-estimate").lean())!.estimation).toMatchObject({
      status: "client_changes_requested", preApproval: initiallyApproved!.estimation.preApproval, finalApproval: null
    });
    await saveDesignerQuantity(15);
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
    const saved = await saveDesignerQuantity(11);
    expect(saved.body.data.capabilities).toMatchObject({ canPublishQuotation: true, canPrepareQuotationSubmission: true });
    expect((await detail("designer")).capabilities).toMatchObject({ canPublishQuotation: true, canPrepareQuotationSubmission: true });
    const post = await publishDesigner();
    expect((await detail("designer")).capabilities).toMatchObject({ canPublishQuotation: false, canPrepareQuotationSubmission: false });
    await decide(post.clientReview, "request_changes");
    expect((await detail("designer")).capabilities).toMatchObject({ canPublishQuotation: true, canPrepareQuotationSubmission: true });
    await saveDesignerQuantity(12);
    const resubmitted = await publishDesigner();
    await decide(resubmitted.clientReview);
    expect((await detail("designer")).capabilities).toMatchObject({ canPublishQuotation: false, canPrepareQuotationSubmission: false });
    expect(await EstimateClientReviewRoundModel.findById(pre.clientReview.id).lean()).toEqual(approvedHistory);
  });

  it("authorizes only a requested existing-item revision and preserves immutable approval history", async () => {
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
    await request(app).post(revisionPath).set("Authorization", "Bearer unrelated")
      .send({ expectedVersion: initialVersion, lineId: "stable-line", reason: "Measure the wardrobe again" }).expect(404);

    const draft = await saveDesignerQuantity(11);
    expect((await detail("sales")).capabilities.canSaveEstimateDraft).toBe(false);
    await request(app).post(path + "/submit").set("Authorization", "Bearer sales")
      .send({ expectedVersion: draft.body.data.version }).expect(403);
    const createRequest = (expectedVersion: number) => request(app).post(revisionPath).set("Authorization", "Bearer designer")
      .send({ expectedVersion, lineId: "stable-line", reason: "Measure the wardrobe again" });
    await createRequest(initialVersion).expect(409);
    let opened = await createRequest(draft.body.data.version).expect(200);
    expect((await detail("sales")).capabilities).toMatchObject({ canSaveEstimateDraft: true, canPublishQuotation: true });
    expect((await detail("sales")).salesRevisionRequest).toEqual({ lineId: "stable-line", reason: "Measure the wardrobe again" });
    await clientRevision(opened.body.data.version, 12, ["Other project scope"]).expect(409);
    await clientRevision(opened.body.data.version, 12, ["interiors"], false).expect(409);

    const withdrawn = await request(app).delete(revisionPath).set("Authorization", "Bearer designer")
      .send({ expectedVersion: opened.body.data.version }).expect(200);
    await clientRevision(withdrawn.body.data.version, 12).expect(403);
    opened = await createRequest(withdrawn.body.data.version).expect(200);
    await saveDesignerQuantity(12);
    expect((await detail("sales")).capabilities.canSaveEstimateDraft).toBe(false);
    opened = await createRequest((await detail("designer")).version).expect(200);
    const saved = await clientRevision(opened.body.data.version, 13).expect(200);
    expect(saved.body.data.capabilities.canSaveEstimateDraft).toBe(true);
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

  it("persists scoped Designer draft context and clears it on replacement or publication", async () => {
    const initial = await preApprove();
    await assignPrimary();
    const app = submissionServer();
    const detail = async (actor: string) => (await request(app).get("/leads/collab-lead/estimate")
      .set("Authorization", `Bearer ${actor}`).expect(200)).body.data;
    const designerDraftContext = { mode: "edit" as const, reason: "  Update wardrobe area.  ", line: { lineId: "stable-line" } };
    const expectedContext = { mode: "edit", reason: "Update wardrobe area.", lineId: "stable-line" };
    const saved = await saveDesignerQuantity(11, { designerDraftContext });
    expect(saved.body.data.designerDraftContext).toEqual(expectedContext);
    expect((await detail("designer")).designerDraftContext).toEqual(expectedContext);
    expect((await detail("sales")).designerDraftContext).toBeUndefined();
    expect(await detail("unrelated")).toBeNull();

    await saveDesignerQuantity(12, { designerDraftContext, expectedVersion: saved.body.data.version - 1, status: 409 });
    await saveDesignerQuantity(12, { designerDraftContext: { ...designerDraftContext, line: { lineId: "other-line" } }, status: 400 });
    expect((await detail("designer")).designerDraftContext).toEqual(expectedContext);

    await saveDesignerQuantity(12);
    expect((await detail("designer")).designerDraftContext).toBeUndefined();
    const replacement = await saveDesignerQuantity(13, { designerDraftContext });
    const published = await request(app).post("/leads/collab-lead/estimate/submit").set("Authorization", "Bearer designer")
      .send({ expectedVersion: replacement.body.data.version, revisionReason: expectedContext.reason }).expect(200);
    expect(published.body.data.designerDraftContext).toBeUndefined();
    expect((await EstimateModel.findById("collab-estimate").select("+designerDraftContext").lean())!.designerDraftContext).toBeUndefined();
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
    const response = await save(draft);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    const savedLines = response.body.data.lineItems.filter((line: { mainLineId?: string }) => line.mainLineId === "wall-paint");
    expect(savedLines).toHaveLength(1);
    expect(savedLines[0].id).toMatch(/^estimate-line-/);
    const addedId = savedLines[0].id;
    const detail = async (actor: string) => (await request(app).get("/leads/collab-lead/estimate")
      .set("Authorization", `Bearer ${actor}`).expect(200)).body.data;
    expect(response.body.data.designerRemovableLineIds).toEqual([addedId]);
    expect((await detail("designer")).designerRemovableLineIds).toEqual([addedId]);
    expect((await detail("designer")).designerDraftContext).toEqual({ mode: "add", reason: "Add wall paint.", lineId: addedId });
    expect((await detail("sales")).designerRemovableLineIds).toBeUndefined();
    expect(await detail("unrelated")).toBeNull();

    const removal = { ...draft, expectedVersion: response.body.data.version, designerDraftContext: undefined,
      lineItems: [draft.lineItems[0], { ...draft.lineItems[1], id: addedId, included: false }] };
    await save({ ...removal, expectedVersion: draft.expectedVersion }).expect(409);
    await save({ ...removal, designerDraftContext: draft.designerDraftContext }).expect(400);
    const removed = await save(removal).expect(200);
    expect(removed.body.data).toMatchObject({ designerRemovableLineIds: [addedId], totalPaise: 118_000 });
    expect(removed.body.data.lineItems).toEqual(expect.arrayContaining([expect.objectContaining({ id: addedId, included: false })]));
    expect(removed.body.data.designerDraftContext).toBeUndefined();
    expect((await detail("designer")).designerRemovableLineIds).toEqual([addedId]);
    expect(await EstimateClientReviewRoundModel.findById(initial.clientReview.id).lean()).toMatchObject({ status: "approved" });

    const readded = await save({ ...draft, expectedVersion: removed.body.data.version }).expect(200);
    expect(readded.body.data.designerRemovableLineIds).toEqual([addedId]);
    const revised = await publishDesigner();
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
    await saveDesignerQuantity(11);
    const revised = await EstimateModel.findById("collab-estimate").lean();
    await request(app).post("/leads/collab-lead/estimate/submit").set("Authorization", "Bearer designer")
      .send({ expectedVersion: revised!.version, revisionReason: " " }).expect(400);
    const reason = "Client requested additional ceiling work.";
    const post = await request(app).post("/leads/collab-lead/estimate/submit").set("Authorization", "Bearer designer")
      .send({ expectedVersion: revised!.version, revisionReason: `  ${reason}  ` }).expect(200);
    expect(post.body.data).toMatchObject({ status: "sent_to_client", approvalRequired: false,
      estimation: { workflowVersion: 3, phase: "post", status: "sent_to_client" } });
    const postRound = await EstimateClientReviewRoundModel.findById(post.body.data.clientReview.id).lean();
    expect(postRound).toMatchObject({ phase: "post", estimateVersion: revised!.version, submittedById: designer.id, salesApproval: null, revisionReason: reason });
    await decide(post.body.data.clientReview);
    const approved = await EstimateModel.findById("collab-estimate").lean();
    expect(approved).toMatchObject({ approvalRequired: false, assignedDesignerId: null,
      designPlanVersion: 0, estimation: { editClosedAt: now.toISOString(), finalApproval: { reviewRoundId: postRound!._id } } });
    expect(approved!.reviews.some((review: any) => review.action === "designer_assigned")).toBe(false);
    expect(approved!.reviews).toEqual(expect.arrayContaining([expect.objectContaining({ action: "submitted", actorId: designer.id, note: reason })]));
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
    await saveDesignerQuantity(12);
    const published = await publishDesigner();
    const frozen = await EstimateClientReviewRoundModel.findById(published.clientReview.id).lean();
    expect(frozen).toMatchObject({ workflowVersion: 3, phase: "post", submittedById: designer.id });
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
    await preApprove(); await assignPrimary(); await saveDesignerQuantity(12);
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
    await preApprove(); await assignPrimary(); await saveDesignerQuantity(12);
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

    await saveDesignerQuantity(12);
    await expectCurrentProjectsOnly();
    const pending = await publishDesigner();
    await expectCurrentProjectsOnly();
    await decide(pending.clientReview, "request_changes");
    await expectCurrentProjectsOnly();

    await saveDesignerQuantity(14);
    const revised = await publishDesigner();
    await decide(revised.clientReview);
    const approved = await procurement.listProjects(buyer);
    expect(approved.map(project => project.projectId).sort()).toEqual([...expectedCurrent, "collab-project"].sort());
    expect(approved.find(project => project.projectId === "collab-project")).toMatchObject({
      preparationSource: { kind: "approved_final", estimateReviewRoundId: revised.clientReview.id },
      sections: [expect.objectContaining({ items: [expect.objectContaining({ quantity: 14, estimatedAmountPaise: 140_000 })] })]
    });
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
    await preApprove(); await assignPrimary(); await saveDesignerQuantity(12);
    const published = await publishDesigner(); await decide(published.clientReview);
    const approved = await EstimateModel.findById("collab-estimate").lean();
    await ProjectModel.updateOne({ _id: "collab-project" }, { $set: { primaryDesignerId: "another-designer", assignedEstimatorId: "another-sales" } });
    const input = { expectedVersion: approved!.version, reviewRoundId: published.clientReview.id, reason: "Scope change", idempotencyKey: "unlock-request-002" };
    for (const actor of [designer, sales]) await expect(collaboration.unlock(actor, "collab-estimate", input)).rejects.toMatchObject({ code: "ESTIMATE_NOT_FOUND" });
    expect(await QuotationUnlockReceiptModel.countDocuments()).toBe(0);
    expect(await EstimateModel.findById("collab-estimate").lean()).toEqual(approved);
  });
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

