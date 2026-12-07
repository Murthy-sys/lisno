import { Readable } from "node:stream";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { createProjectDesignWorkflow } from "../src/domain/design-workflow.js";
import { newQuotationLifecycle } from "../src/domain/estimation-lifecycle.js";
import type { WorkflowEstimateRoomContext } from "../src/domain/workflow-estimate-items.js";
import { sha256Hex } from "../src/domain/estimate-client-review.js";
import { emptyDesignWorkflowState, type DesignWorkflowState } from "../src/domain/design-workflow-state.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import * as mongoRepository from "../src/repositories/mongo.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { EstimateClientReviewRoundModel } from "../src/models/EstimateClientReviewRound.js";
import { EstimateDesignDrawingModel } from "../src/models/EstimateDesignDrawing.js";
import { DesignWorkflowStateModel } from "../src/models/DesignWorkflowState.js";
import { DesignVersionModel } from "../src/models/DesignVersion.js";
import { DesignVersionSequenceModel } from "../src/models/DesignVersionSequence.js";
import { DesignExtractionJobModel } from "../src/models/DesignExtractionJob.js";
import { ProjectModel } from "../src/models/Project.js";
import { TaskModel } from "../src/models/Task.js";
import { UserModel } from "../src/models/User.js";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { demoSeedData } from "../src/seed/data.js";
import { createAuditService } from "../src/services/audit.service.js";
import type { PublicUser } from "../src/services/auth.service.js";
import { createDesignSectionService } from "../src/services/design-section.service.js";
import { createDesignVersionService } from "../src/services/design-version.service.js";
import { assertDesignWorkflowSubmissionAllowed } from "../src/services/design-workflow-state.service.js";
import { createEstimateDesignService } from "../src/services/estimate-design.service.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

const PROJECT_ID = "project-aurora-villa";
const NOW = "2026-09-11T12:00:00.000Z";
afterEach(() => vi.restoreAllMocks());
const FILE = {
  data: Buffer.from("valid-test-upload"), extension: ".pdf", originalFilename: "plan.pdf",
  mimeType: "application/pdf", sizeBytes: 17
} as const;

class TestStorage {
  readonly objects = new Map<string, Buffer>();
  readonly deleted: string[] = [];
  afterSave?: () => Promise<void>;
  async save(input: { data: Buffer; extension: string }) {
    const reference = `upload-${this.objects.size + 1}${input.extension}`;
    this.objects.set(reference, input.data);
    await this.afterSave?.();
    return { reference };
  }
  async saveGenerated(input: { data: Buffer; extension: string }) { return this.save(input); }
  async delete(reference: string) { this.deleted.push(reference); this.objects.delete(reference); }
  async read(reference: string) { return this.objects.get(reference)!; }
  async open(reference: string) { return Readable.from(await this.read(reference)); }
}

function readyState(): DesignWorkflowState {
  return {
    ...emptyDesignWorkflowState(PROJECT_ID),
    version: 1,
    initialPaymentAt: "2026-09-01T12:00:00.000Z",
    stages: {
      internal_kickoff: { completedAt: NOW },
      client_kickoff: { completedAt: NOW },
      key_collection: { handedOverAt: NOW, receivedAt: NOW, completedAt: NOW },
      site_measurement: { completedAt: NOW },
      existing_furniture_dimensions: {
        acceptedAt: NOW,
        scopeEstimateId: "gate-approved-estimate",
        scopeEstimateVersion: 3,
        rooms: [
          { id: "room-living", name: "Living room", required: true, uploadedAt: NOW, proceed: false, dimensions: { submissionEventId: "living-dimensions", revision: 1, status: "approved", items: [{ id: "sofa", name: "Sofa", length: 2, width: 1, height: 1, unit: "m" }], submittedAt: NOW, reviewedAt: NOW } },
          { id: "room-bedroom", name: "Bedroom", required: true, uploadedAt: null, proceed: false }
        ]
      }
    }
  };
}

function setup(options: { legacy?: boolean; state?: DesignWorkflowState; quotationWorkflow?: boolean; missingQuotationStages?: "absent" | "empty" } = {}) {
  const seed = structuredClone(demoSeedData);
  const project = seed.projects.find((item) => item.id === PROJECT_ID)!;
  if (!options.legacy) project.designWorkflowStages = createProjectDesignWorkflow(project.id);
  if (options.quotationWorkflow || options.missingQuotationStages) {
    project.estimationWorkflowVersion = 3;
    if (options.missingQuotationStages === "empty") project.designWorkflowStages = [];
    if (options.missingQuotationStages === "absent") delete project.designWorkflowStages;
  }
  seed.designWorkflowStates = options.state ? [options.state] : [];
  seed.estimateSummaries = [{
    id: "gate-approved-estimate", leadId: "gate-approved-lead", projectId: PROJECT_ID,
    version: 4, status: "client_approved", subtotal: 1000, gst: 0, total: 1000,
    clientDecisionAt: NOW, clientDecisionSource: "client_portal", approvedBaseline: null,
    clientReview: null, assignedAdminId: null, createdAt: NOW, updatedAt: NOW,
    rooms: [{ id: "room-living", label: "Living room" }, { id: "room-bedroom", label: "Bedroom" }]
  }];
  seed.extractionJobs.push({
    id: "gate-job", designVersionId: "version-aurora-plan-1", status: "designer_review",
    attemptCount: 1, queuedAt: NOW, nextAttemptAt: null, claimGeneration: 1,
    startedAt: NOW, completedAt: NOW, leaseExpiresAt: null, failureCode: null,
    failureMessage: null, claimId: null, workerResultId: "gate-result", createdAt: NOW, updatedAt: NOW
  });
  seed.designSections.push({
    id: "gate-section", designVersionId: "version-aurora-plan-1", sourcePageId: "gate-page",
    label: "Furniture layout", active: true, source: "manual", ocrConfidence: null,
    createdAt: NOW, updatedAt: NOW
  });
  seed.designSectionRevisions.push({
    id: "gate-revision", sectionId: "gate-section", revisionNumber: 1, sourcePageId: "gate-page",
    crop: { x: 0, y: 0, width: 1, height: 1 }, croppedFileReference: "gate-image.png",
    label: "Furniture layout", reviewStatus: "draft", submittedAt: null, reviewerId: null,
    reviewedAt: null, rejectionComment: null, createdAt: NOW
  });
  const user = seed.users.find((item) => item.id === "user-designer-ananya")!;
  const actor: PublicUser = { id: user.id, name: user.name, email: user.email, role: user.role };
  const repository = createMemoryRepository(seed);
  const storage = new TestStorage();
  const audit = createAuditService(repository);
  return {
    repository, storage, actor,
    versions: createDesignVersionService(repository, audit, storage, () => new Date(NOW)),
    sections: createDesignSectionService(repository, audit, storage, () => new Date(NOW))
  };
}

function revisedNoFurnitureScope() {
  const state = readyState();
  const stageId = createProjectDesignWorkflow(PROJECT_ID).find(stage => stage.type === "existing_furniture_dimensions")!.id;
  const source: WorkflowEstimateRoomContext = {
    estimateId: "gate-approved-estimate", estimateVersion: 4,
    rooms: [
      { id: "room-living", name: "Living room", estimateDimensions: { lengthFt: 15, widthFt: 12 }, estimateItems: [] },
      { id: "room-bedroom", name: "Bedroom", estimateDimensions: { lengthFt: 10, widthFt: 8 }, estimateItems: [] }
    ]
  };
  state.stages.existing_furniture_dimensions = {
    acceptedAt: NOW, completedAt: NOW, noExistingFurniture: true,
    scopeEstimateId: source.estimateId, scopeEstimateVersion: 3,
    scopeRoomFingerprints: Object.fromEntries(source.rooms.map(room => [
      room.id, sha256Hex(JSON.stringify({ name: room.name, dimensions: room.estimateDimensions }))
    ])),
    rooms: source.rooms.map(room => ({ id: room.id, name: room.name, required: false, uploadedAt: null, proceed: false })),
    clientFurnitureRequest: {
      hasFurniture: false, needsAssistance: null, respondedAt: NOW, respondedById: "gate-client",
      responseEventId: "gate-furniture-confirmation", roomIds: [], assistanceFeePaise: null
    }
  };
  state.history.push({
    id: "gate-furniture-confirmation", idempotencyKey: "gate-furniture-confirmation", requestHash: "gate-confirmation-hash",
    action: "furniture_choice", stageId, actorId: "gate-client", actorName: "Client", actorRole: "client",
    onBehalfOfClient: false, at: NOW, note: "", proof: null,
    data: { hasFurniture: false, roomIds: [] }
  });
  return { state, source };
}

function setupRevisedFurnitureSubmission(state: DesignWorkflowState, source: WorkflowEstimateRoomContext, approved = true) {
  const { repository } = setup({ state, quotationWorkflow: true });
  vi.spyOn(repository, "findDesignWorkflowRoomContext").mockResolvedValue(source);
  vi.spyOn(repository, "findProjectEstimationContext").mockResolvedValue({
    estimateId: source.estimateId, workflowVersion: 3, preApprovedAt: NOW, quotationApprovedAt: approved ? NOW : null,
    designStartedAt: NOW, designApproval: null, quotationLocked: approved, designScopeRevision: source.estimateVersion,
    approvedDesignScopeRevision: null, finalApproval: null, currentQuotationApproved: approved,
    currentQuotationApproval: approved ? {
      kind: "designer_revision", reviewRoundId: "gate-revised-approval", estimateVersion: 5,
      approvedAt: NOW, requirementsVersion: 0, pricedRevision: 2, designScopeRevision: source.estimateVersion
    } : null
  });
  return repository;
}

describe("Design workflow upload and submission gates", () => {
  it.each(["absent", "empty"] as const)("fails closed for v3 %s stages before reading approval sources or storing files", async missingQuotationStages => {
    const { repository, versions, actor, storage } = setup({ missingQuotationStages, state: readyState() });
    const context = vi.spyOn(repository, "findProjectEstimationContext");
    for (const phase of ["upload", "submission"] as const) {
      await expect(assertDesignWorkflowSubmissionAllowed(repository, PROJECT_ID, { phase })).rejects.toMatchObject({
        code: "DESIGN_WORKFLOW_BLOCKED", message: expect.stringContaining("missing its configured design stages")
      });
    }
    await expect(versions.upload(actor, "task-furniture-layout", FILE)).rejects.toMatchObject({ code: "DESIGN_WORKFLOW_BLOCKED" });
    expect(context).not.toHaveBeenCalled();
    expect(storage.objects.size).toBe(0);
  });
  it("gates approved-estimate Designer uploads before any file is saved", async () => {
    const { repository, storage, actor } = setup();
    vi.spyOn(mongoRepository, "createMongoRepository").mockReturnValue(repository);
    vi.spyOn(EstimateModel, "findOne").mockReturnValue({ lean: async () => ({
      _id: "gate-estimate", projectId: PROJECT_ID, status: "client_approved",
      designPlanDesignerId: actor.id, designPlanStatus: "assigned"
    }) } as never);
    const service = createEstimateDesignService({ storage, audit: createAuditService(repository), maxUploadBytes: 1_000 });
    await expect(service.upload(actor, "gate-estimate", FILE)).rejects.toMatchObject({ code: "DESIGN_WORKFLOW_BLOCKED" });
    expect(storage.objects.size).toBe(0);
  });

  it("uses the persisted drawing room IDs to reject pending-room estimate submission", async () => {
    const { repository, storage, actor } = setup({ state: readyState() });
    vi.spyOn(mongoRepository, "createMongoRepository").mockReturnValue(repository);
    vi.spyOn(EstimateModel, "findOne").mockReturnValue({ lean: async () => ({
      _id: "gate-estimate", projectId: PROJECT_ID, status: "client_approved",
      designPlanDesignerId: actor.id, designPlanStatus: "in_progress"
    }) } as never);
    vi.spyOn(EstimateDesignDrawingModel, "find").mockReturnValue({
      sort: () => ({ lean: async () => [{ _id: "bedroom-drawing", roomId: "room-bedroom" }] })
    } as never);
    const service = createEstimateDesignService({ storage, audit: createAuditService(repository), maxUploadBytes: 1_000 });
    await expect(service.submitDrawings(actor, "gate-estimate")).rejects.toMatchObject({ code: "DESIGN_WORKFLOW_BLOCKED" });
    expect((await repository.findDesignWorkflowState(PROJECT_ID))!.version).toBe(1);
  });

  it("rejects uploads before initial payment and stage completion without storing a file", async () => {
    const { versions, actor, storage, repository } = setup();
    await expect(versions.upload(actor, "task-furniture-layout", FILE)).rejects.toMatchObject({
      status: 409, code: "DESIGN_WORKFLOW_BLOCKED"
    });
    expect(storage.objects.size).toBe(0);
    expect(await repository.findDesignWorkflowState(PROJECT_ID)).toBeNull();
  });

  it("still requires Internal Kick off when Client Kick off and measurement are complete", async () => {
    const state = readyState();
    delete state.stages.internal_kickoff;
    const { versions, actor, storage } = setup({ state });
    await expect(versions.upload(actor, "task-furniture-layout", FILE)).rejects.toMatchObject({ code: "DESIGN_WORKFLOW_BLOCKED" });
    expect(storage.objects.size).toBe(0);
  });

  it.each(["handedOverAt", "receivedAt"] as const)("requires the %s key confirmation independently", async (confirmation) => {
    const state = readyState();
    delete state.stages.key_collection![confirmation];
    const { versions, actor, storage } = setup({ state });
    await expect(versions.upload(actor, "task-furniture-layout", FILE)).rejects.toMatchObject({ code: "DESIGN_WORKFLOW_BLOCKED" });
    expect(storage.objects.size).toBe(0);
  });

  it("allows preparation after universal prerequisites while furniture rooms remain pending", async () => {
    const { versions, actor, storage, repository } = setup({ state: readyState() });
    const uploaded = await versions.upload(actor, "task-furniture-layout", FILE);
    expect(uploaded.approvalStatus).toBe("draft");
    expect(storage.objects.size).toBe(1);
    expect((await repository.findDesignWorkflowState(PROJECT_ID))!.version).toBe(2);
  });

  it("rechecks an access pause after storage and compensates the uncommitted upload", async () => {
    const { versions, actor, storage, repository } = setup({ state: readyState() });
    storage.afterSave = async () => {
      const state = (await repository.findDesignWorkflowState(PROJECT_ID))!;
      await repository.saveDesignWorkflowState(PROJECT_ID, state.version, {
        ...state, pauses: [{ startedAt: NOW, endedAt: null }]
      });
    };
    await expect(versions.upload(actor, "task-furniture-layout", FILE)).rejects.toMatchObject({ code: "DESIGN_WORKFLOW_BLOCKED" });
    expect(storage.objects.size).toBe(0);
    expect(storage.deleted).toHaveLength(1);
    expect(await repository.listDesignVersions(PROJECT_ID)).toHaveLength(1);
  });

  it("preserves upload behavior for legacy projects without a configured workflow", async () => {
    const { versions, actor, repository } = setup({ legacy: true });
    await expect(versions.upload(actor, "task-furniture-layout", FILE)).resolves.toMatchObject({ approvalStatus: "draft" });
    expect(await repository.findDesignWorkflowState(PROJECT_ID)).toBeNull();
  });

  it("prevents broad section submission while an affected furniture room is pending", async () => {
    const { sections, actor, repository } = setup({ state: readyState() });
    await expect(sections.submit(actor, "version-aurora-plan-1")).rejects.toMatchObject({ code: "DESIGN_WORKFLOW_BLOCKED" });
    expect((await repository.listSectionRevisions("gate-section"))[0]!.reviewStatus).toBe("draft");
    expect((await repository.findExtractionJobByVersionId("version-aurora-plan-1"))!.status).toBe("designer_review");
  });

  it("submits sections when all affected furniture rooms have Client-approved dimensions", async () => {
    const state = readyState();
    state.stages.existing_furniture_dimensions!.rooms![1]!.dimensions = { ...state.stages.existing_furniture_dimensions!.rooms![0]!.dimensions!, submissionEventId: "bedroom-dimensions" };
    const { sections, actor, repository } = setup({ state });
    await expect(sections.submit(actor, "version-aurora-plan-1")).resolves.toMatchObject({ submittedCount: 1 });
    expect((await repository.listSectionRevisions("gate-section"))[0]!.reviewStatus).toBe("submitted");
    expect((await repository.findDesignWorkflowState(PROJECT_ID))!.version).toBe(2);
  });

  it("allows a mapped room with approved dimensions while another room remains pending", async () => {
    const { repository } = setup({ state: readyState() });
    await expect(assertDesignWorkflowSubmissionAllowed(repository, PROJECT_ID, { roomIds: ["room-living"] })).resolves.toBeUndefined();
    await expect(assertDesignWorkflowSubmissionAllowed(repository, PROJECT_ID, { roomIds: ["room-bedroom"] })).rejects.toMatchObject({ code: "DESIGN_WORKFLOW_BLOCKED" });
  });

  it("rejects an incomplete legacy room with permission to proceed but no explicit dimensions approval", async () => {
    const state = readyState();
    state.stages.existing_furniture_dimensions!.rooms![1]!.proceed = true;
    const { repository } = setup({ state });
    await expect(assertDesignWorkflowSubmissionAllowed(repository, PROJECT_ID, { roomIds: ["room-bedroom"] })).rejects.toMatchObject({ code: "DESIGN_WORKFLOW_BLOCKED" });
  });

  it.each(["pending", "changes_requested"] as const)("blocks %s dimensions even when uploadedAt is set", async status => {
    const state = readyState(); state.stages.existing_furniture_dimensions!.rooms![0]!.dimensions!.status = status;
    const { repository } = setup({ state });
    await expect(assertDesignWorkflowSubmissionAllowed(repository, PROJECT_ID, { roomIds: ["room-living"] })).rejects.toMatchObject({ code: "DESIGN_WORKFLOW_BLOCKED" });
  });
  it("preserves a valid completed legacy stage without manufacturing revision approvals", async () => {
    const state = readyState(); const furniture = state.stages.existing_furniture_dimensions!;
    delete furniture.rooms![0]!.dimensions; furniture.rooms![1]!.proceed = true; furniture.completedAt = NOW;
    const { repository } = setup({ state });
    await expect(assertDesignWorkflowSubmissionAllowed(repository, PROJECT_ID)).resolves.toBeUndefined();
    expect((await repository.findDesignWorkflowState(PROJECT_ID))!.stages.existing_furniture_dimensions).toEqual(furniture);
  });

  it("rejects a different room identifier even when it has the same room name", async () => {
    const { repository } = setup({ state: readyState() });
    await expect(assertDesignWorkflowSubmissionAllowed(repository, PROJECT_ID, { roomIds: ["another-project-living"] })).rejects.toMatchObject({ code: "DESIGN_WORKFLOW_BLOCKED" });
  });

  it.each(["scopeEstimateId", "scopeEstimateVersion"] as const)("rejects a stale furniture %s even when the room ID still exists", async (field) => {
    const state = readyState();
    if (field === "scopeEstimateId") state.stages.existing_furniture_dimensions!.scopeEstimateId = "different-estimate";
    else state.stages.existing_furniture_dimensions!.scopeEstimateVersion = 4;
    const { repository } = setup({ state });
    await expect(assertDesignWorkflowSubmissionAllowed(repository, PROJECT_ID, { roomIds: ["room-living"] })).rejects.toMatchObject({ code: "DESIGN_WORKFLOW_BLOCKED" });
  });
  it.each(["scopeEstimateId", "scopeEstimateVersion"] as const)("requires the accepted no-furniture %s to match the approved source before final submission", async field => {
    const state = readyState();
    state.stages.existing_furniture_dimensions = { ...state.stages.existing_furniture_dimensions, noExistingFurniture: true, completedAt: NOW, rooms: [] };
    const { repository } = setup({ state });
    await expect(assertDesignWorkflowSubmissionAllowed(repository, PROJECT_ID)).resolves.toBeUndefined();
    const changedSource = { ...(await repository.findDesignWorkflowRoomContext(PROJECT_ID))! };
    if (field === "scopeEstimateId") changedSource.estimateId = "replacement-approved-estimate";
    else changedSource.estimateVersion = 4;
    vi.spyOn(repository, "findDesignWorkflowRoomContext").mockResolvedValue(changedSource);
    const before = await repository.findDesignWorkflowState(PROJECT_ID);
    const auditBefore = await repository.listAuditEvents({});
    await expect(assertDesignWorkflowSubmissionAllowed(repository, PROJECT_ID, { lock: true })).rejects.toMatchObject({ code: "DESIGN_WORKFLOW_BLOCKED" });
    await expect(assertDesignWorkflowSubmissionAllowed(repository, PROJECT_ID, { phase: "upload" })).resolves.toBeUndefined();
    expect(await repository.findDesignWorkflowState(PROJECT_ID)).toEqual(before);
    expect(await repository.listAuditEvents({})).toEqual(auditBefore);
  });

  it("retains verified no-furniture confirmation after a Client-approved item edit with unchanged room geometry", async () => {
    const { state, source } = revisedNoFurnitureScope();
    source.rooms.reverse(); // Ordering changes do not change which rooms were confirmed.
    const repository = setupRevisedFurnitureSubmission(state, source);
    const before = await repository.findDesignWorkflowState(PROJECT_ID);
    await expect(assertDesignWorkflowSubmissionAllowed(repository, PROJECT_ID)).resolves.toBeUndefined();
    expect(await repository.findDesignWorkflowState(PROJECT_ID)).toEqual(before);
  });

  it.each([
    "added room", "removed room", "changed dimensions", "removed dimensions", "newly recorded dimensions", "different estimate",
    "duplicate room", "duplicate saved room", "missing fingerprint", "invalid Client evidence",
    "unapproved quotation", "earlier quotation", "existing furniture"
  ] as const)("requires reconciliation for %s after an estimate revision", async condition => {
    const { state, source } = revisedNoFurnitureScope();
    const furniture = state.stages.existing_furniture_dimensions!;
    if (condition === "added room") source.rooms.push({ ...source.rooms[0]!, id: "room-office", name: "Office" });
    if (condition === "removed room") source.rooms.pop();
    if (condition === "changed dimensions") source.rooms[0]!.estimateDimensions!.lengthFt += 1;
    if (condition === "removed dimensions") delete source.rooms[0]!.estimateDimensions;
    if (condition === "newly recorded dimensions") {
      const room = source.rooms[0]!;
      furniture.scopeRoomFingerprints![room.id] = sha256Hex(JSON.stringify({ name: room.name, dimensions: null }));
    }
    if (condition === "different estimate") source.estimateId = "replacement-estimate";
    if (condition === "duplicate room") source.rooms[1]!.id = source.rooms[0]!.id;
    if (condition === "duplicate saved room") furniture.rooms![1]!.id = furniture.rooms![0]!.id;
    if (condition === "missing fingerprint") delete furniture.scopeRoomFingerprints!["room-living"];
    if (condition === "invalid Client evidence") state.history[0]!.onBehalfOfClient = true;
    if (condition === "earlier quotation") source.estimateVersion = 2;
    if (condition === "existing furniture") {
      furniture.noExistingFurniture = false;
      furniture.clientFurnitureRequest = { ...furniture.clientFurnitureRequest!, hasFurniture: true,
        needsAssistance: false, roomIds: ["room-living"] };
      furniture.rooms![0]!.required = true;
      state.history[0]!.data = { hasFurniture: true, needsAssistance: false, roomIds: ["room-living"] };
    }
    const repository = setupRevisedFurnitureSubmission(state, source, condition !== "unapproved quotation");
    const sourceIssue = ["different estimate", "duplicate room", "unapproved quotation", "earlier quotation"].includes(condition);
    await expect(assertDesignWorkflowSubmissionAllowed(repository, PROJECT_ID, { lock: true })).rejects.toMatchObject({
      code: "DESIGN_WORKFLOW_BLOCKED", message: expect.stringContaining(sourceIssue
        ? "The approved estimate no longer matches this furniture confirmation." : "Awaiting Client furniture confirmation.")
    });
    expect((await repository.findDesignWorkflowState(PROJECT_ID))?.version).toBe(state.version);
  });
});

describe("Mongo submission gate transaction", () => {
  let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
  beforeAll(async () => {
    replica = await startMongoReplicaSet("design-workflow-submission-gates");
    await Promise.all([
      ProjectModel.syncIndexes(), UserModel.syncIndexes(), TaskModel.syncIndexes(),
      DesignWorkflowStateModel.syncIndexes(), DesignVersionModel.syncIndexes(),
      DesignVersionSequenceModel.syncIndexes(), DesignExtractionJobModel.syncIndexes(), AuditEventModel.syncIndexes()
    ]);
  }, 120_000);
  afterAll(async () => replica?.stop());

  it("rejects a secondary removed while upload storage is pending and cleans the file", async () => {
    const project = demoSeedData.projects.find(item => item.id === PROJECT_ID)!;
    const user = { ...demoSeedData.users.find(item => item.id === "user-designer-ananya")!, id: "secondary-upload-user", email: "secondary-upload@synthetic.invalid", emailNormalized: "secondary-upload@synthetic.invalid" };
    const task = demoSeedData.tasks.find(item => item.id === "task-furniture-layout")!;
    const projectId = "removed-secondary-project";
    await ProjectModel.create({ ...project, _id: projectId, clientMobile: "9000000000", clientAddress: "Test",
      designWorkflowStages: createProjectDesignWorkflow(projectId), estimationWorkflowVersion: 3, primaryDesignerId: "primary",
      secondaryDesignerIds: [user.id], assignedDesignerIds: ["primary", user.id] });
    await UserModel.create({ ...user, _id: user.id });
    await TaskModel.create({ ...task, _id: "secondary-upload-task", ownerId: user.id, projectId });
    const estimateId = "secondary-upload-estimate";
    const snapshot = { clientName: "Synthetic Client", projectName: "Synthetic project", location: "Test city", propertyType: "2BHK",
      rooms: [{ id: "room-living", label: "Living room" }], scopes: ["interiors"],
      lineItems: [{ id: "synthetic-line", catalogueId: "CUSTOM", roomName: "Living room", specification: "Synthetic work", unit: "nos", rate: 1000, ratePaise: 100000, quantity: 1, included: true, amount: 1000, amountPaise: 100000,
        roomId: null, mainBasketId: null, subBasketId: null, mainLineId: null, revisionId: null, uomId: null, uomCode: null, uomDecimalScale: null,
        mainBasketName: null, subBasketName: null, mainLineName: null, uomName: null }],
      subtotal: 1000, gst: 0, total: 1000, subtotalPaise: 100000, gstPaise: 0, totalPaise: 100000 };
    const sourceDigest = quotationSnapshotDigest(snapshot);
    const salesApproval = { actorId: "synthetic-sales", estimateVersion: 2, pricedRevision: 1, sourceDigest, approvedAt: NOW };
    await EstimateClientReviewRoundModel.create([2, 4].map(version => ({
      _id: `secondary-quotation-${version}`, estimateId, leadId: "secondary-upload-lead", projectId,
      workflowVersion: 3, phase: version === 2 ? "pre" : "post", requirementsVersion: 0, designScopeRevision: 1, pricedRevision: version / 2,
      sourceDigest, submittedById: version === 2 ? "synthetic-sales" : "primary", salesApproval: version === 2 ? salesApproval : null,
      estimateVersion: version, sendGeneration: version / 2, dedupeKey: sha256Hex(`secondary-quotation-${version}`),
      recipientEmail: "synthetic-client@example.test", recipientEmailNormalized: "synthetic-client@example.test", estimateSnapshot: snapshot,
      pdfFilename: "synthetic.pdf", pdfMimeType: "application/pdf", pdfByteSize: 5, pdfSha256: sha256Hex("proof"), pdfStorageReference: "synthetic-quotation",
      deliveryStatus: "disabled", deliveryAttemptGeneration: 1, deliveryAttemptCount: 0, assignedAdminId: "synthetic-super",
      status: "approved", decision: "approve", decisionSource: "client_portal", decisionNote: "Approved", decidedById: project.clientId, decidedAt: new Date(NOW), version: 2
    })));
    await EstimateModel.create({ _id: estimateId, leadId: "secondary-upload-lead", ownerId: "synthetic-sales", projectId,
      propertyType: "2BHK", rooms: [{ id: "room-living", label: "Living room" }], scopes: ["interiors"],
      lineItems: snapshot.lineItems, subtotal: 1000, gst: 0, total: 1000, subtotalPaise: 100000, gstPaise: 0, totalPaise: 100000, status: "client_approved", version: 5,
      estimation: { ...newQuotationLifecycle(), phase: "post", status: "client_approved", editClosedAt: NOW, designStartedAt: NOW,
        salesApproval, pricedRevision: 2,
        preApproval: { reviewRoundId: "secondary-quotation-2", estimateVersion: 2, approvedAt: NOW },
        finalApproval: { reviewRoundId: "secondary-quotation-4", estimateVersion: 4, approvedAt: NOW, requirementsVersion: 0,
          designReviewRoundId: null, designPlanVersion: null, designScopeRevision: 1 } } });
    const repository = mongoRepository.createMongoRepository();
    const operational = readyState();
    operational.projectId = projectId; operational.estimationWorkflowVersion = 3; operational.initialPaymentAt = null;
    operational.designStartedAt = NOW; delete operational.stages.existing_furniture_dimensions;
    await repository.saveDesignWorkflowState(projectId, 0, operational);
    for (const round of await EstimateClientReviewRoundModel.find({ estimateId }).lean()) expect(quotationSnapshotDigest(round.estimateSnapshot)).toBe(sourceDigest);
    await expect(assertDesignWorkflowSubmissionAllowed(repository, projectId, { phase: "upload" })).resolves.toBeUndefined();
    const storage = new TestStorage();
    storage.afterSave = async () => {
      await repository.runInTransaction(async tx => {
        await tx.coordinateAuthorizationMutation();
        await ProjectModel.updateOne({ _id: projectId }, { $set: { secondaryDesignerIds: [], assignedDesignerIds: ["primary"] } });
      });
    };
    const actor: PublicUser = { id: user.id, name: user.name, email: user.email, role: user.role };
    const service = createDesignVersionService(repository, createAuditService(repository), storage, () => new Date(NOW));
    await expect(service.upload(actor, "secondary-upload-task", FILE)).rejects.toMatchObject({ status: 403 });
    expect(storage.objects.size).toBe(0);
    expect(storage.deleted).toHaveLength(1);
    expect(await DesignVersionModel.countDocuments({ projectId })).toBe(0);
    expect(await DesignExtractionJobModel.countDocuments()).toBe(0);
    expect(await AuditEventModel.countDocuments({ entityType: "design_version" })).toBe(0);
  });

  it("commits the stage lock with the upload and rolls both back on persistence failure", async () => {
    const project = demoSeedData.projects.find((item) => item.id === PROJECT_ID)!;
    const user = demoSeedData.users.find((item) => item.id === "user-designer-ananya")!;
    const task = demoSeedData.tasks.find((item) => item.id === "task-furniture-layout")!;
    await ProjectModel.create({
      ...project, _id: project.id, clientMobile: "9000000000", clientAddress: "Test address",
      designWorkflowStages: createProjectDesignWorkflow(project.id)
    });
    await UserModel.create({ ...user, _id: user.id });
    await TaskModel.create({ ...task, _id: task.id });
    const repository = mongoRepository.createMongoRepository();
    await repository.saveDesignWorkflowState(PROJECT_ID, 0, readyState());
    const actor: PublicUser = { id: user.id, name: user.name, email: user.email, role: user.role };
    const storage = new TestStorage();
    const audit = createAuditService(repository);
    const failingService = createDesignVersionService(repository, {
      ...audit, append: async () => { throw new Error("Audit persistence failed"); }
    }, storage, () => new Date(NOW));
    await expect(failingService.upload(actor, task.id, FILE)).rejects.toThrow("Audit persistence failed");
    expect((await repository.findDesignWorkflowState(PROJECT_ID))!.version).toBe(1);
    expect(await DesignVersionModel.countDocuments()).toBe(0);
    expect(await DesignExtractionJobModel.countDocuments()).toBe(0);
    expect(storage.objects.size).toBe(0);
    const service = createDesignVersionService(repository, audit, storage, () => new Date(NOW));
    await expect(service.upload(actor, task.id, FILE)).resolves.toMatchObject({ versionNumber: 1 });
    expect((await repository.findDesignWorkflowState(PROJECT_ID))!.version).toBe(2);
    expect(await DesignVersionModel.countDocuments()).toBe(1);
    expect(await DesignExtractionJobModel.countDocuments()).toBe(1);
    expect(storage.objects.size).toBe(1);
  });
});
import { quotationSnapshotDigest } from "../src/services/quotation-digest.js";
