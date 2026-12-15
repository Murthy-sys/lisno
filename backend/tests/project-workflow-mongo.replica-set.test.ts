import { seedClientSignoffEvidence } from "./fixtures/client-signoff-evidence.js";
import { seedApprovedDesignSignoff } from "./fixtures/design-signoff.js";
import { readDesignSignoff } from "../src/services/design-signoff.service.js";
import { layoutChoiceFixture, LAYOUT_AT } from "./fixtures/design-layout.js";
import { DesignerAssignmentRequestModel } from "../src/models/DesignerAssignmentRequest.js";
import { createDesignerAssignmentService } from "../src/services/designer-assignment.service.js";
import { defaultProjectManagerId, insertProjectInitiationDefault } from "./helpers/project-initiation-defaults.js";
import { EstimateClientResponseProofModel } from "../src/models/EstimateClientResponseProof.js";
import { QuotationDesignHandoffModel } from "../src/models/QuotationDesignHandoff.js";
import { newEstimationLifecycle, newQuotationLifecycle } from "../src/domain/estimation-lifecycle.js";
import { DesignWorkflowStateModel } from "../src/models/DesignWorkflowState.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import sharp from "sharp";
import { PDFDocument, rgb } from "pdf-lib";

import { sha256Hex } from "../src/domain/estimate-client-review.js";
import { quotationSnapshotDigest } from "../src/services/quotation-digest.js";
import { resolveCurrentQuotationApproval } from "../src/services/quotation-approval-state.service.js";
import type { WorkerRole } from "../src/domain/roles.js";
import { DesignPlanResponseProofModel } from "../src/models/DesignPlanResponseProof.js";
import { DesignPlanReviewRoundModel } from "../src/models/DesignPlanReviewRound.js";
import { EstimateClientReviewRoundModel } from "../src/models/EstimateClientReviewRound.js";
import { EstimateDesignDrawingModel } from "../src/models/EstimateDesignDrawing.js";
import { EstimateDesignExtractionJobModel } from "../src/models/EstimateDesignExtractionJob.js";
import { EstimateDesignRevisionModel } from "../src/models/EstimateDesignRevision.js";
import { EstimateDesignSourcePageModel } from "../src/models/EstimateDesignSourcePage.js";
import { EstimateDesignUploadModel } from "../src/models/EstimateDesignUpload.js";
import { EstimateDesignPlanDocumentModel } from "../src/models/EstimateDesignPlanDocument.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { LeadModel } from "../src/models/Lead.js";
import { ProjectAccessGrantModel } from "../src/models/ProjectAccessGrant.js";
import { ProjectModel } from "../src/models/Project.js";
import { ProjectWorkflowTaskModel } from "../src/models/ProjectWorkflowTask.js";
import { UserModel } from "../src/models/User.js";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { QuotationUnlockReceiptModel } from "../src/models/QuotationUnlockReceipt.js";
import { AuthorizationCoordinationModel } from "../src/models/AuthorizationCoordination.js";
import type { AuditService } from "../src/services/audit.service.js";
import { createAuditService } from "../src/services/audit.service.js";
import { createMongoRepository } from "../src/repositories/mongo.js";
import { createEstimateCollaborationService } from "../src/services/estimate-collaboration.service.js";
import { fenceCollaborativeEstimate } from "../src/services/estimate-collaboration-policy.service.js";
import { createEstimateDecisionService } from "../src/services/estimate-decision.service.js";
import { createEstimateDesignService } from "../src/services/estimate-design.service.js";
import { createEstimatePlanDocumentService } from "../src/services/estimate-plan-document.service.js";
import { activateCollaborativeProjectWorkflow, createProjectWorkflowService, DesignDecisionProofRetentionError, ensureCollaborativePreparationTask } from "../src/services/project-workflow.service.js";
import { ensurePendingProjectFinanceBucket } from "../src/services/project-finance.service.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

async function selected3dLayoutFixture(projectId: string, estimateId: string) {
  const choice = layoutChoiceFixture(projectId, "option_2");
  await DesignWorkflowStateModel.create({ _id: projectId, ...choice.state });
  // Fixture setup represents layouts declared before the review history being tested.
  await EstimateDesignUploadModel.updateMany({ estimateId }, { $set: { layoutType: "layout_3d", layoutClassification: {
    classifiedAt: LAYOUT_AT, classifiedById: "fixture-designer", choiceHistoryEventId: choice.record.historyEventId, choiceDefinitionVersion: 1
  } } });
}

const NOW = new Date("2026-08-25T10:00:00.000Z");
const ESTIMATE_ID = "workflow-commercial-estimate";
const LEAD_ID = "workflow-commercial-lead";

async function nativePlanPdf(width: number, height: number, label: string) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([width, height]);
  page.drawText(label, { x: 5, y: height - 15, size: 10, color: rgb(0, 0, 0) });
  return Buffer.from(await pdf.save());
}

function storedTestFiles(objects: Map<string, Buffer>) {
  return {
    read: vi.fn(async (reference: string) => {
      const bytes = objects.get(reference);
      if (!bytes) throw new Error(`Missing test object: ${reference}`);
      return Buffer.from(bytes);
    }),
    saveGenerated: vi.fn(async ({ data, extension }: { data: Buffer; extension: string }) => {
      const reference = `synthetic/generated-${objects.size}${extension}`;
      objects.set(reference, Buffer.from(data));
      return { reference };
    }),
    delete: vi.fn(async (reference: string) => { objects.delete(reference); })
  };
}

function workerUser(
  id: string,
  name: string,
  role: WorkerRole | "procurement" | "site_manager",
  active = true
) {
  const email = `${id}@example.test`;
  return {
    _id: id,
    name,
    email,
    emailNormalized: email,
    passwordHash: "unused-by-workflow-test",
    role,
    active,
    accountKind: "standard",
    version: 1,
    managerId: null,
    authorizedClientIds: [],
    createdAt: NOW,
    updatedAt: NOW
  };
}

let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;

beforeAll(async () => {
  replica = await startMongoReplicaSet("project-workflow-tests");
  await Promise.all([
    DesignerAssignmentRequestModel.syncIndexes(),
    EstimateModel.syncIndexes(),
    EstimateDesignDrawingModel.syncIndexes(),
    EstimateDesignExtractionJobModel.syncIndexes(),
    EstimateDesignRevisionModel.syncIndexes(),
    EstimateDesignSourcePageModel.syncIndexes(),
    EstimateDesignUploadModel.syncIndexes(),
    EstimateDesignPlanDocumentModel.syncIndexes(),
    DesignPlanReviewRoundModel.syncIndexes(),
    DesignWorkflowStateModel.syncIndexes(),
    DesignPlanResponseProofModel.syncIndexes(),
    EstimateClientReviewRoundModel.syncIndexes(),
    LeadModel.syncIndexes(),
    ProjectAccessGrantModel.syncIndexes(),
    ProjectModel.syncIndexes(),
    ProjectWorkflowTaskModel.syncIndexes(),
    AuditEventModel.syncIndexes(),
    QuotationUnlockReceiptModel.syncIndexes(),
    UserModel.syncIndexes()
  ]);
}, 120_000);

beforeEach(async () => {
  await replica.clear();
});

afterAll(async () => {
  await replica.stop();
});

describe("Design review email retry", () => {
  it("atomically retries one failed snapshot delivery and rejects stale or unscoped attempts", async () => {
    const projectId = "workflow-email-retry-project";
    const roundId = "workflow-email-retry-round";
    const adminId = "workflow-email-retry-admin";
    const planBytes = Buffer.from("immutable Design plan retry snapshot");
    await Promise.all([
      ProjectModel.create({
        _id: projectId,
        name: "Retry Residence",
        clientId: "workflow-email-retry-client",
        clientName: "Asha Rao",
        clientEmail: "asha@example.test",
        clientEmailNormalized: "asha@example.test",
        clientMobile: "9000000000",
        clientAddress: "Pune",
        initiatingDesignerId: null,
        assignedEstimatorId: "workflow-email-retry-estimator",
        assignedDesignerIds: ["workflow-email-retry-designer"],
        managerId: null,
        status: "planning",
        location: "Pune",
        plannedStartAt: NOW,
        plannedEndAt: new Date("2026-11-23T10:00:00.000Z"),
        actualStartAt: null,
        actualEndAt: null,
        createdAt: NOW,
        updatedAt: NOW
      }),
      ProjectAccessGrantModel.create({
        _id: "workflow-email-retry-grant",
        projectId,
        userId: adminId,
        module: "projects",
        source: "admin_initiator",
        accessRequestId: null,
        grantedById: "workflow-email-retry-super-admin",
        active: true,
        grantedAt: NOW,
        revokedAt: null,
        revokedById: null,
        revocationReason: null,
        createdAt: NOW,
        updatedAt: NOW
      }),
      DesignPlanReviewRoundModel.create({
        _id: roundId,
        estimateId: "workflow-email-retry-estimate",
        projectId,
        leadId: "workflow-email-retry-lead",
        designPlanVersion: 2,
        recipientEmail: "asha@example.test",
        clientName: "Asha Rao",
        projectName: "Retry Residence",
        submittedRevisionIds: ["workflow-email-retry-revision"],
        attachments: [{
          uploadId: "workflow-email-retry-upload",
          filename: "retry-plan.pdf",
          mimeType: "application/pdf",
          byteSize: planBytes.byteLength,
          sha256: sha256Hex(planBytes),
          storageReference: "design-plans/retry-plan.pdf"
        }],
        submittedById: "workflow-email-retry-designer",
        submittedAt: NOW,
        assignedAdminId: adminId,
        deliveryStatus: "failed",
        deliveryAttemptCount: 1,
        deliveredAt: null,
        deliveryFailureCode: "SMTP_TIMEOUT",
        status: "pending",
        decision: null,
        decisionSource: null,
        decisionNote: null,
        decidedById: null,
        decidedAt: null,
        version: 3,
        createdAt: NOW,
        updatedAt: NOW
      })
    ]);
    const sendDesignPlan = vi.fn(async () => ({ kind: "sent" as const }));
    const append = vi.fn(async () => ({ id: "audit-email-retry-delivery" }));
    const appendInMongoTransaction = vi.fn(async () => ({
      id: "audit-email-retry-request"
    }));
    const workflow = createProjectWorkflowService({
      storage: {
        read: vi.fn(async (reference: string) => {
          if (reference !== "design-plans/retry-plan.pdf") {
            throw new Error(`Unexpected storage reference ${reference}`);
          }
          return Buffer.from(planBytes);
        })
      } as never,
      mailer: { deliveryKind: "local_test", sendDesignPlan },
      portalUrl: "https://portal.example.test/client",
      audit: { append, appendInMongoTransaction } as unknown as AuditService,
      now: () => NOW
    });
    const scopedAdmin = {
      id: adminId,
      name: "Ari Admin",
      email: "ari@example.test",
      role: "admin"
    } as const;

    await expect(workflow.retryDesignReviewDelivery({
      ...scopedAdmin,
      id: "workflow-email-retry-unscoped-admin",
      email: "unscoped@example.test"
    }, roundId, 3)).rejects.toMatchObject({
      status: 409,
      code: "DESIGN_PLAN_EMAIL_NOT_RETRYABLE"
    });

    const attempts = await Promise.allSettled([
      workflow.retryDesignReviewDelivery(scopedAdmin, roundId, 3),
      workflow.retryDesignReviewDelivery(scopedAdmin, roundId, 3)
    ]);
    const completed = attempts.filter((attempt) => attempt.status === "fulfilled");
    const rejected = attempts.filter((attempt) => attempt.status === "rejected");
    expect(completed).toHaveLength(1);
    expect(completed[0]).toMatchObject({
      value: { id: roundId, deliveryStatus: "sent", version: 6 }
    });
    expect(rejected).toHaveLength(1);
    expect(rejected[0]).toMatchObject({
      reason: {
        status: 409,
        code: "DESIGN_PLAN_EMAIL_NOT_RETRYABLE"
      }
    });
    expect(sendDesignPlan).toHaveBeenCalledOnce();
    expect(sendDesignPlan).toHaveBeenCalledWith(expect.objectContaining({
      to: "asha@example.test",
      designPlanVersion: 2,
      attachments: [{
        filename: "retry-plan.pdf",
        mimeType: "application/pdf",
        bytes: planBytes
      }]
    }));
    expect(await DesignPlanReviewRoundModel.findById(roundId).lean()).toMatchObject({
      deliveryStatus: "sent",
      deliveryAttemptCount: 2,
      deliveredAt: NOW,
      deliveryFailureCode: null,
      version: 6
    });
    expect(appendInMongoTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: adminId,
        action: "design_plan_email_retry_requested",
        oldValues: {
          deliveryStatus: "failed",
          deliveryFailureCode: "SMTP_TIMEOUT"
        },
        newValues: { deliveryStatus: "queued" }
      }),
      expect.anything()
    );
    expect(append).toHaveBeenCalledWith(expect.objectContaining({
      actorId: adminId,
      action: "design_plan_email_delivery_sent"
    }));

    await expect(
      workflow.retryDesignReviewDelivery(scopedAdmin, roundId, 3)
    ).rejects.toMatchObject({
      status: 409,
      code: "DESIGN_PLAN_EMAIL_NOT_RETRYABLE"
    });
    expect(sendDesignPlan).toHaveBeenCalledOnce();
  });
});

describe("commercial approval handoff", () => {
  it.each([
    { defaultState: "ready", title: "opens unassigned Design work without drawings, a Designer team, freezing, or downstream queues" },
    { defaultState: "missing", title: "commits approval and an unassigned project when no default exists" },
    { defaultState: "unavailable", title: "commits approval and an unassigned project when the default manager is inactive" },
    { defaultState: "missing", auditFailure: true, title: "rolls back approval and unassigned handoff if the approval audit fails" }
  ])("$title", async ({ defaultState, auditFailure }) => {
    if (defaultState !== "missing") await insertProjectInitiationDefault();
    if (defaultState === "unavailable") {
      await UserModel.updateOne({ _id: defaultProjectManagerId }, { $set: { active: false } });
    }
    await LeadModel.create({
      _id: LEAD_ID,
      projectId: null,
      ownerId: "workflow-estimator",
      clientName: "Asha Rao",
      clientEmail: "asha@example.test",
      clientMobile: "9000000000",
      projectName: "Aurora Residence",
      location: "Pune",
      propertyType: "Apartment",
      source: "direct",
      stage: "estimate_sent",
      nextAction: "Client estimate decision",
      nextActionAt: NOW,
      createdAt: NOW,
      updatedAt: NOW
    });
    await EstimateModel.create({
      _id: ESTIMATE_ID,
      leadId: LEAD_ID,
      ownerId: "workflow-estimator",
      projectId: null,
      version: 3,
      designLifecycleVersion: 0,
      designFrozenAt: null,
      status: "sent_to_client",
      propertyType: "Apartment",
      rooms: [],
      scopes: ["carpentry"],
      lineItems: [{
        catalogueId: "CA02",
        roomName: "Master Bedroom",
        specification: "Wardrobe",
        unit: "sqft",
        rate: 1_000,
        quantity: 10,
        included: true,
        amount: 10_000
      }],
      subtotal: 10_000,
      gst: 1_800,
      total: 11_800,
      approvalRequired: false,
      assignedManagerId: null,
      assignedDesignerId: null,
      submittedAt: NOW,
      sentToClientAt: NOW,
      clientDecisionAt: null,
      reviews: [],
      notifications: [],
      createdAt: NOW,
      updatedAt: NOW
    });

    // Client portal decisions require the immutable proposal that was actually published.
    await EstimateClientReviewRoundModel.create({
      _id: "workflow-commercial-round",
      estimateId: ESTIMATE_ID,
      leadId: LEAD_ID,
      projectId: null,
      estimateVersion: 3,
      sendGeneration: 1,
      dedupeKey: "a".repeat(64),
      recipientEmail: "asha@example.test",
      estimateSnapshot: {
        clientName: "Asha Rao", projectName: "Aurora Residence", location: "Pune", propertyType: "Apartment",
        lineItems: [{
          catalogueId: "CA02", roomName: "Master Bedroom", specification: "Wardrobe", unit: "sqft",
          rate: 1_000, quantity: 10, included: true, amount: 10_000
        }],
        subtotal: 10_000, gst: 1_800, total: 11_800
      },
      pdfFilename: "estimate.pdf",
      pdfMimeType: "application/pdf",
      pdfByteSize: 10,
      pdfSha256: "b".repeat(64),
      pdfStorageReference: "synthetic/commercial-estimate.pdf",
      deliveryStatus: "sent",
      deliveryAttemptGeneration: 1,
      deliveryAttemptCount: 1,
      assignedAdminId: "workflow-admin",
      status: "pending",
      version: 1,
      createdAt: NOW
    });

    const drawingReadiness = vi.fn(async () => {
      throw new Error("Commercial approval must not inspect Design drawings.");
    });
    const audit = createAuditService(createMongoRepository());
    const writeAudit = audit.appendInMongoTransaction;
    const appendInMongoTransaction = vi.spyOn(audit, "appendInMongoTransaction");
    if (auditFailure) {
      appendInMongoTransaction.mockImplementation(async (event, session) => {
        if (event.action === "estimate_design_final_approved") throw new Error("Approval audit failed");
        return writeAudit(event, session);
      });
    }
    const service = createEstimateDecisionService({
      audit,
      estimateDesigns: {
        approvalReadinessForDecision: drawingReadiness
      },
      reviews: {
        requireDecisionScope: vi.fn()
      },
      now: () => NOW
    });

    const before = await Promise.all([
      EstimateModel.findById(ESTIMATE_ID).lean(),
      LeadModel.findById(LEAD_ID).lean(),
      EstimateClientReviewRoundModel.findById("workflow-commercial-round").lean()
    ]);
    const deciding = service.decide({
      estimateId: ESTIMATE_ID,
      round: { id: "workflow-commercial-round", expectedVersion: 1 },
      decision: "approve",
      note: "Approved",
      context: {
        source: "client_portal",
        actor: {
          id: "workflow-client",
          name: "Asha Rao",
          email: "asha@example.test",
          role: "client"
        },
        proof: null
      }
    });

    if (auditFailure) {
      await expect(deciding).rejects.toThrow("Approval audit failed");
      const after = await Promise.all([
        EstimateModel.findById(ESTIMATE_ID).lean(),
        LeadModel.findById(LEAD_ID).lean(),
        EstimateClientReviewRoundModel.findById("workflow-commercial-round").lean()
      ]);
      expect(after).toEqual(before);
      expect(await ProjectModel.countDocuments()).toBe(0);
      expect(await ProjectWorkflowTaskModel.countDocuments()).toBe(0);
      expect(await ProjectAccessGrantModel.countDocuments()).toBe(0);
      expect(await EstimateClientResponseProofModel.countDocuments()).toBe(0);
      expect(await AuditEventModel.countDocuments()).toBe(0);
      expect(await AuthorizationCoordinationModel.countDocuments()).toBe(0);
      expect(appendInMongoTransaction).toHaveBeenCalledWith(
        expect.objectContaining({ action: "project_created" }), expect.anything()
      );
      expect(drawingReadiness).not.toHaveBeenCalled();
      return;
    }
    const result = await deciding;

    expect(drawingReadiness).not.toHaveBeenCalled();
    expect(result.estimate).toMatchObject({
      id: ESTIMATE_ID,
      status: "client_approved",
      designPlanStatus: "pending_assignment",
      designPlanVersion: 0,
      designPlanDesignerId: null,
      designFrozenAt: null
    });

    const [estimate, lead, projects, workflowTaskCount] = await Promise.all([
      EstimateModel.findById(ESTIMATE_ID).lean(),
      LeadModel.findById(LEAD_ID).lean(),
      ProjectModel.find().lean(),
      ProjectWorkflowTaskModel.countDocuments()
    ]);
    expect(estimate).toMatchObject({
      status: "client_approved",
      designPlanStatus: "pending_assignment",
      designPlanVersion: 0,
      designPlanDesignerId: null,
      designFrozenAt: null
    });
    expect(projects).toHaveLength(1);
    const projectId = projects[0]!._id;
    const programManagerId = defaultState === "ready" ? defaultProjectManagerId : null;
    expect(estimate?.projectId).toBe(projectId);
    expect(lead).toMatchObject({ stage: "won", projectId });
    expect(await EstimateClientReviewRoundModel.findById("workflow-commercial-round").lean()).toMatchObject({
      status: "approved", decision: "approve"
    });
    expect(await ProjectAccessGrantModel.countDocuments({ projectId, userId: defaultProjectManagerId })).toBe(0);
    expect(await AuditEventModel.findOne({ entityId: projectId, action: "project_created" }).lean()).toMatchObject({
      actorId: "workflow-client",
      newValues: { programManagerId, projectManagerDefaultVersion: defaultState === "missing" ? 0 : 1 }
    });
    expect(projects[0]).toMatchObject({
      clientId: "workflow-client",
      initiatingDesignerId: null,
      assignedEstimatorId: "workflow-estimator",
      assignedDesignerIds: [],
      managerId: null,
      programManagerId,
      status: "planning"
    });
    expect(workflowTaskCount).toBe(0);
    expect(appendInMongoTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "estimate_design_final_approved",
        newValues: expect.objectContaining({
          status: "client_approved",
          designPlanStatus: "pending_assignment"
        })
      }),
      expect.anything()
    );
  });
});

describe("Designer assignment and task access", () => {
  it("activates an accepted Super Admin request and exposes the task only to that Designer", async () => {
    const projectId = "workflow-assignment-project";
    const leadId = "workflow-assignment-lead";
    const estimateId = "workflow-assignment-estimate";
    const designerId = "workflow-assigned-designer";
    await Promise.all([
      UserModel.create({
        _id: designerId,
        name: "Dee Designer",
        email: "dee@example.test",
        emailNormalized: "dee@example.test",
        passwordHash: "unused-by-workflow-test",
        role: "designer",
        active: true,
        accountKind: "standard",
        version: 1,
        managerId: null,
        authorizedClientIds: [],
        createdAt: NOW,
        updatedAt: NOW
      }),
      ProjectModel.create({
        _id: projectId,
        name: "Assignment Residence",
        clientId: "workflow-assignment-client",
        clientName: "Asha Rao",
        clientEmail: "asha@example.test",
        clientEmailNormalized: "asha@example.test",
        clientMobile: "9000000000",
        clientAddress: "Pune",
        initiatingDesignerId: null,
        assignedEstimatorId: "workflow-estimator",
        assignedDesignerIds: [],
        managerId: null,
        status: "planning",
        location: "Pune",
        plannedStartAt: NOW,
        plannedEndAt: new Date("2026-11-23T10:00:00.000Z"),
        createdAt: NOW,
        updatedAt: NOW
      }),
      LeadModel.create({
        _id: leadId,
        projectId,
        ownerId: "workflow-estimator",
        clientName: "Asha Rao",
        clientEmail: "asha@example.test",
        clientMobile: "9000000000",
        projectName: "Assignment Residence",
        location: "Pune",
        propertyType: "Apartment",
        source: "direct",
        stage: "won",
        nextAction: "Assign Designer",
        nextActionAt: NOW,
        createdAt: NOW,
        updatedAt: NOW
      }),
      EstimateModel.create({
        _id: estimateId,
        leadId,
        ownerId: "workflow-estimator",
        projectId,
        version: 4,
        designLifecycleVersion: 1,
        designFrozenAt: null,
        status: "client_approved",
        designPlanStatus: "pending_assignment",
        designPlanVersion: 0,
        propertyType: "Apartment",
        rooms: [{ id: "living-room", label: "Living Room" }],
        scopes: ["carpentry"],
        lineItems: [{
          catalogueId: "CA01",
          roomName: "Living Room",
          specification: "TV unit",
          unit: "nos",
          rate: 10_000,
          quantity: 1,
          included: true,
          amount: 10_000
        }],
        subtotal: 10_000,
        gst: 1_800,
        total: 11_800,
        approvalRequired: false,
        assignedManagerId: null,
        assignedDesignerId: null,
        submittedAt: NOW,
        sentToClientAt: NOW,
        clientDecisionAt: NOW,
        reviews: [],
        notifications: [],
        createdAt: NOW,
        updatedAt: NOW
      })
    ]);

    const workflow = createProjectWorkflowService({
      storage: {} as never,
      mailer: { deliveryKind: "disabled" },
      portalUrl: "https://portal.example.test/client",
      audit: {
        appendInMongoTransaction: vi.fn(async () => ({ id: "audit-assignment" }))
      } as unknown as AuditService,
      now: () => NOW
    });
    const superAdmin = {
      id: "workflow-super-admin",
      name: "Sam Super",
      email: "sam@example.test",
      role: "super_admin"
    } as const;
    const assignedDesigner = {
      id: designerId,
      name: "Dee Designer",
      email: "dee@example.test",
      role: "designer"
    } as const;

    await UserModel.create({ _id: superAdmin.id, name: superAdmin.name, email: superAdmin.email,
      emailNormalized: superAdmin.email, role: superAdmin.role, active: true, passwordHash: "unused" });
    await expect(workflow.assignDesigner(superAdmin, projectId, designerId)).rejects.toMatchObject({ code: "DESIGNER_ACCEPTANCE_REQUIRED" });
    const assignments = createDesignerAssignmentService({ audit: { appendInMongoTransaction: vi.fn(async () => ({ id: "request-audit" })) } as unknown as AuditService, now: () => NOW });
    const suggestions = await assignments.suggestions(superAdmin, projectId);
    const pending = await assignments.createRequest(superAdmin, projectId, { designerId, expectedSourceRevision: suggestions.sourceRevision!, idempotencyKey: "assignment-request" });
    await assignments.decideRequest(assignedDesigner, pending.id, { decision: "accept", expectedVersion: pending.version, idempotencyKey: "assignment-accept" });
    expect(await workflow.listDesignerTasks(assignedDesigner)).toEqual([expect.objectContaining({ estimateId, projectId, status: "assigned" })]);

    const [estimate, project, workflowTasks] = await Promise.all([
      EstimateModel.findById(estimateId).lean(),
      ProjectModel.findById(projectId).lean(),
      ProjectWorkflowTaskModel.find().lean()
    ]);
    expect(estimate).toMatchObject({
      status: "client_approved",
      designPlanStatus: "assigned",
      designPlanDesignerId: designerId,
      designPlanAssignedById: superAdmin.id,
      designPlanAssignedAt: NOW,
      designFrozenAt: null
    });
    expect(project).toMatchObject({
      assignedDesignerIds: [designerId],
      managerId: null,
      status: "planning"
    });
    expect(workflowTasks).toHaveLength(1);
    expect(workflowTasks[0]).toMatchObject({
      dedupeKey: `${estimateId}:design-plan-upload`,
      projectId,
      estimateId,
      kind: "design_plan_upload",
      assigneeRole: "designer",
      assigneeUserId: designerId,
      status: "open"
    });

    await expect(workflow.listDesignerTasks(assignedDesigner)).resolves.toEqual([
      expect.objectContaining({ estimateId, projectId, status: "assigned" })
    ]);
    await EstimateModel.updateOne(
      { _id: estimateId },
      { $set: { designPlanStatus: "approved", designPlanVersion: 1 } }
    );
    await expect(workflow.listDesignerTasks(assignedDesigner)).resolves.toEqual([
      expect.objectContaining({
        estimateId,
        projectId,
        status: "approved",
        designPlanVersion: 1
      })
    ]);
    await expect(workflow.listDesignerTasks({
      ...assignedDesigner,
      id: "workflow-foreign-designer",
      email: "foreign@example.test"
    })).resolves.toEqual([]);
    await expect(workflow.listDesignerTasks({
      id: "workflow-estimator",
      name: "Est Estimator",
      email: "est@example.test",
      role: "estimator_sales"
    })).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });
  });

  it("accepts a Super Admin request from a legacy approval and normalizes its stale handoff", async () => {
    const projectId = "workflow-legacy-assignment-project";
    const leadId = "workflow-legacy-assignment-lead";
    const estimateId = "workflow-legacy-assignment-estimate";
    const designerId = "workflow-legacy-selected-designer";
    const adminId = "workflow-legacy-admin";
    await Promise.all([
      UserModel.create({
        _id: adminId,
        name: "Ari Admin",
        email: "ari@example.test",
        emailNormalized: "ari@example.test",
        passwordHash: "unused-by-workflow-test",
        role: "admin",
        active: true,
        accountKind: "standard",
        version: 1,
        managerId: null,
        authorizedClientIds: [],
        createdAt: NOW,
        updatedAt: NOW
      }),
      UserModel.create({
        _id: designerId,
        name: "Nia Designer",
        email: "nia@example.test",
        emailNormalized: "nia@example.test",
        passwordHash: "unused-by-workflow-test",
        role: "designer",
        active: true,
        accountKind: "standard",
        version: 1,
        managerId: null,
        authorizedClientIds: [],
        createdAt: NOW,
        updatedAt: NOW
      }),
      ProjectModel.create({
        _id: projectId,
        name: "Legacy Approval Residence",
        clientId: "workflow-legacy-client",
        clientName: "Mira Rao",
        clientEmail: "mira@example.test",
        clientEmailNormalized: "mira@example.test",
        clientMobile: "9000000001",
        clientAddress: "Pune",
        initiatingDesignerId: null,
        assignedEstimatorId: "workflow-estimator",
        assignedDesignerIds: ["legacy-auto-designer"],
        managerId: "legacy-auto-manager",
        status: "planning",
        location: "Pune",
        plannedStartAt: NOW,
        plannedEndAt: new Date("2026-11-23T10:00:00.000Z"),
        createdAt: NOW,
        updatedAt: NOW
      }),
      LeadModel.create({
        _id: leadId,
        projectId,
        ownerId: "workflow-estimator",
        clientName: "Mira Rao",
        clientEmail: "mira@example.test",
        clientMobile: "9000000001",
        projectName: "Legacy Approval Residence",
        location: "Pune",
        propertyType: "Villa",
        source: "direct",
        stage: "won",
        nextAction: "project kickoff",
        nextActionAt: NOW,
        createdAt: NOW,
        updatedAt: NOW
      }),
      EstimateModel.create({
        _id: estimateId,
        leadId,
        ownerId: "workflow-estimator",
        projectId: null,
        version: 4,
        designLifecycleVersion: 1,
        designFrozenAt: NOW,
        status: "client_approved",
        propertyType: "Villa",
        rooms: [],
        scopes: ["carpentry"],
        lineItems: [],
        subtotal: 0,
        gst: 0,
        total: 278_704,
        approvalRequired: false,
        assignedManagerId: null,
        assignedDesignerId: "legacy-auto-designer",
        submittedAt: NOW,
        sentToClientAt: NOW,
        clientDecisionAt: NOW,
        reviews: [],
        notifications: [],
        createdAt: NOW,
        updatedAt: NOW
      }),
      ProjectAccessGrantModel.create({
        _id: "workflow-legacy-admin-grant",
        projectId,
        userId: adminId,
        module: "projects",
        source: "admin_initiator",
        accessRequestId: null,
        grantedById: adminId,
        active: true,
        grantedAt: NOW,
        revokedAt: null,
        revokedById: null,
        revocationReason: null
      })
    ]);
    await EstimateModel.collection.updateOne(
      { _id: estimateId },
      {
        $unset: {
          designPlanStatus: "",
          designPlanVersion: "",
          designPlanDesignerId: ""
        }
      }
    );

    const planBytes = await nativePlanPdf(1000, 700, "Legacy Designer plan");
    const storage = storedTestFiles(new Map([["design-plans/legacy-designer-plan.pdf", planBytes]]));
    const sendDesignPlan = vi.fn(async () => ({ kind: "sent" as const }));
    const append = vi.fn(async () => ({ id: "audit-legacy-delivery" }));
    const appendInMongoTransaction = vi.fn(async () => ({ id: "audit-legacy-assignment" }));
    const audit = {
      append,
      appendInMongoTransaction
    } as unknown as AuditService;
    const workflow = createProjectWorkflowService({
      storage: storage as never,
      mailer: { deliveryKind: "local_test", sendDesignPlan },
      portalUrl: "https://portal.example.test/client",
      audit,
      now: () => NOW
    });

    const proposer = { id: "legacy-request-super-admin", name: "Sam", email: "sam@example.test", role: "super_admin" as const };
    await UserModel.create({ _id: proposer.id, name: proposer.name, email: proposer.email, emailNormalized: proposer.email, role: proposer.role, active: true, passwordHash: "unused" });
    const assignments = createDesignerAssignmentService({ audit, now: () => NOW });
    const suggestions = await assignments.suggestions(proposer, projectId);
    const pending = await assignments.createRequest(proposer, projectId, { designerId, expectedSourceRevision: suggestions.sourceRevision!, idempotencyKey: "legacy-request" });
    await assignments.decideRequest({ id: designerId, name: "Nia Designer", email: "nia@example.test", role: "designer" }, pending.id,
      { decision: "accept", expectedVersion: pending.version, idempotencyKey: "legacy-accept" });

    const [estimate, project, lead, workflowTasks] = await Promise.all([
      EstimateModel.findById(estimateId).lean(),
      ProjectModel.findById(projectId).lean(),
      LeadModel.findById(leadId).lean(),
      ProjectWorkflowTaskModel.find({ projectId }).lean()
    ]);
    expect(estimate).toMatchObject({
      projectId,
      designPlanStatus: "assigned",
      designPlanVersion: 0,
      designPlanDesignerId: designerId,
      designPlanAssignedById: proposer.id,
      designFrozenAt: null
    });
    expect(project).toMatchObject({
      assignedDesignerIds: [designerId],
      managerId: null,
      status: "planning"
    });
    expect(lead).toMatchObject({
      stage: "won",
      nextAction: "Designer to upload design plan",
      nextActionAt: NOW
    });
    expect(workflowTasks).toEqual([
      expect.objectContaining({
        kind: "design_plan_upload",
        assigneeRole: "designer",
        assigneeUserId: designerId,
        status: "open"
      })
    ]);
    expect(appendInMongoTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "design_plan_designer_assigned",
        oldValues: expect.objectContaining({
          designPlanStatus: undefined,
          projectId: null,
          projectManagerId: "legacy-auto-manager",
          nextAction: "project kickoff"
        }),
        newValues: expect.objectContaining({
          designPlanStatus: "assigned",
          designerId,
          projectManagerId: null,
          nextAction: "Designer to upload design plan"
        })
      }),
      expect.anything()
    );

    const uploadId = "workflow-legacy-designer-upload";
    const pageId = "workflow-legacy-designer-page";
    const drawingId = "workflow-legacy-designer-drawing";
    const revisionId = "workflow-legacy-designer-revision";
    await Promise.all([
      EstimateDesignUploadModel.create({
        _id: uploadId,
        estimateId,
        leadId,
        originalFilename: "legacy-designer-plan.pdf",
        storedFileReference: "design-plans/legacy-designer-plan.pdf",
        mimeType: "application/pdf",
        sizeBytes: planBytes.byteLength,
        uploaderId: designerId,
        uploadedAt: NOW,
        extractionStatus: "estimator_review"
      }),
      EstimateDesignExtractionJobModel.create({
        _id: "workflow-legacy-designer-job",
        uploadId,
        status: "estimator_review",
        attemptCount: 1,
        queuedAt: NOW,
        completedAt: NOW
      }),
      EstimateDesignSourcePageModel.create({
        _id: pageId,
        uploadId,
        pageNumber: 1,
        normalizedFileReference: "design-plans/legacy-designer-page.png",
        width: 1_000,
        height: 700
      }),
      EstimateDesignDrawingModel.create({
        _id: drawingId,
        uploadId,
        sourcePageId: pageId,
        estimateId,
        active: true,
        verified: false,
        roomId: null,
        scopeSectionId: null,
        catalogueId: null,
        mappingStatus: "misc",
        detectedTitle: "Legacy drawing",
        displayTitle: "Legacy drawing",
        source: "ocr"
      }),
      EstimateDesignRevisionModel.create({
        _id: revisionId,
        drawingId,
        revisionNumber: 1,
        sourcePageId: pageId,
        crop: { x: 0, y: 0, width: 1_000, height: 700 },
        croppedFileReference: "design-plans/legacy-designer-crop.png",
        roomId: null,
        scopeSectionId: null,
        catalogueId: null,
        mappingStatus: "misc",
        label: "Legacy drawing",
        reviewStatus: "draft"
      })
    ]);
    await EstimateModel.collection.updateOne(
      { _id: estimateId },
      { $unset: { designPlanVersion: "" } }
    );
    const physicallyVersionlessEstimate = await EstimateModel.collection.findOne({
      _id: estimateId
    });
    expect(physicallyVersionlessEstimate).not.toHaveProperty("designPlanVersion");

    const estimateDesigns = createEstimateDesignService({
      storage: storage as never,
      audit,
      maxUploadBytes: 10_000_000,
      projectWorkflow: workflow,
      now: () => NOW
    });
    const designer = {
      id: designerId,
      name: "Nia Designer",
      email: "nia@example.test",
      role: "designer"
    } as const;

    await selected3dLayoutFixture(String((await EstimateModel.findById(estimateId).lean())!.projectId), estimateId);
    const submitted = await estimateDesigns.submitDrawings(designer, estimateId);

    expect(submitted).toMatchObject({
      submittedCount: 1,
      reviewRoundId: expect.stringMatching(/^design-plan-review-/),
      designPlanVersion: 1,
      deliveryStatus: "sent"
    });
    const [submittedEstimate, submittedRevision, submittedUpload, submittedJob, reviewRound, designTask] =
      await Promise.all([
        EstimateModel.findById(estimateId).lean(),
        EstimateDesignRevisionModel.findById(revisionId).lean(),
        EstimateDesignUploadModel.findById(uploadId).lean(),
        EstimateDesignExtractionJobModel.findOne({ uploadId }).lean(),
        DesignPlanReviewRoundModel.findById(submitted.reviewRoundId!).lean(),
        ProjectWorkflowTaskModel.findOne({
          dedupeKey: `${estimateId}:design-plan-upload`
        }).lean()
      ]);
    expect(submittedEstimate).toMatchObject({
      designPlanStatus: "ready_for_client",
      designPlanVersion: 1,
      designPlanSubmittedAt: NOW
    });
    expect(submittedRevision).toMatchObject({
      reviewStatus: "submitted",
      submittedAt: NOW
    });
    expect(submittedUpload).toMatchObject({ extractionStatus: "submitted" });
    expect(submittedJob).toMatchObject({ status: "submitted" });
    expect(reviewRound).toMatchObject({
      estimateId,
      designPlanVersion: 1,
      deliveryStatus: "sent",
      status: "pending"
    });
    expect(designTask).toMatchObject({
      assigneeUserId: designerId,
      status: "open",
      progress: 0,
      completedAt: null
    });
    expect(sendDesignPlan).toHaveBeenCalledOnce();
    expect(sendDesignPlan).toHaveBeenCalledWith(expect.objectContaining({
      to: "mira@example.test",
      clientName: "Mira Rao",
      projectName: "Legacy Approval Residence",
      designPlanVersion: 1,
      attachments: [{
        filename: expect.stringMatching(/^legacy-designer-plan-revised-[a-f0-9]{8}\.pdf$/),
        mimeType: "application/pdf",
        bytes: planBytes
      }]
    }));
  });
});

describe("Designer resubmission readiness", () => {
  const designer = {
    id: "readiness-designer", name: "Designer", email: "designer@example.test", role: "designer"
  } as const;
  const estimateId = "readiness-estimate";
  const oldUploadId = "readiness-old-upload";
  const oldDrawingId = "readiness-old-drawing";
  const oldRevisionId = "readiness-old-revision";
  const newRevisionId = "readiness-new-revision";

  async function setup(options: { oldStatus?: "changes_requested" | "approved"; newDraft?: boolean } = {}) {
    const oldStatus = options.oldStatus ?? "changes_requested";
    const storageObjects = new Map<string, Buffer>();
    const audit = {
      append: vi.fn(async () => ({ id: "readiness-audit" })),
      appendInMongoTransaction: vi.fn(async () => ({ id: "readiness-audit" }))
    };
    const sendDesignPlan = vi.fn(async () => ({ kind: "sent" as const }));
    const storage = storedTestFiles(storageObjects);
    const workflow = createProjectWorkflowService({
      storage: storage as never, audit: audit as unknown as AuditService,
      mailer: { deliveryKind: "local_test", sendDesignPlan }, now: () => NOW
    });
    const service = createEstimateDesignService({
      storage: storage as never, audit: audit as unknown as AuditService,
      projectWorkflow: workflow, maxUploadBytes: 1_000_000, now: () => NOW
    });
    await Promise.all([
      UserModel.create({
        _id: designer.id, name: designer.name, email: designer.email, emailNormalized: designer.email,
        passwordHash: "unused", role: designer.role, active: true
      }),
      UserModel.create({
        _id: "readiness-admin", name: "Admin", email: "admin@example.test", emailNormalized: "admin@example.test",
        passwordHash: "unused", role: "super_admin", active: true
      }),
      ProjectModel.create({
        _id: "readiness-project", name: "Test residence", clientId: "readiness-client", clientName: "Client",
        clientEmail: "client@example.test", clientEmailNormalized: "client@example.test", clientMobile: "9000000000", clientAddress: "Pune",
        status: "planning", location: "Pune", assignedDesignerIds: [designer.id],
        plannedStartAt: NOW, plannedEndAt: new Date("2026-11-23T10:00:00.000Z")
      }),
      LeadModel.create({
        _id: "readiness-lead", projectId: "readiness-project", ownerId: "readiness-sales", clientName: "Client",
        clientEmail: "client@example.test", clientMobile: "9000000000", projectName: "Test residence",
        location: "Pune", propertyType: "Villa", source: "direct", stage: "won", nextAction: "Revise Design", nextActionAt: NOW
      }),
      EstimateModel.create({
        _id: estimateId, leadId: "readiness-lead", projectId: "readiness-project", ownerId: "readiness-sales",
        status: "client_approved", propertyType: "Villa", designPlanDesignerId: designer.id,
        designPlanStatus: "changes_requested", designPlanVersion: 1, designFrozenAt: null
      }),
      ProjectWorkflowTaskModel.create({
        _id: "readiness-task", dedupeKey: `${estimateId}:design-plan-upload`, projectId: "readiness-project", estimateId,
        designPlanVersion: 1, kind: "design_plan_upload", title: "Revise Design", assigneeRole: "designer",
        assigneeUserId: designer.id, status: "open", progress: 0, openedAt: NOW
      })
    ]);
    for (const kind of options.newDraft === false ? ["old"] : ["old", "new"]) {
      const uploadId = `readiness-${kind}-upload`;
      const pageId = `readiness-${kind}-page`;
      const drawingId = `readiness-${kind}-drawing`;
      const reference = `readiness/${kind}.pdf`;
      const bytes = await nativePlanPdf(100, 100, `${kind} plan`);
      storageObjects.set(reference, bytes);
      const extractionStatus = kind === "new" ? "estimator_review" : oldStatus;
      await Promise.all([
        EstimateDesignUploadModel.create({
          _id: uploadId, estimateId, leadId: "readiness-lead", originalFilename: `${kind}.pdf`,
          storedFileReference: reference, mimeType: "application/pdf", sizeBytes: bytes.length,
          uploaderId: designer.id, uploadedAt: NOW, extractionStatus
        }),
        EstimateDesignExtractionJobModel.create({
          _id: `readiness-${kind}-job`, uploadId, status: extractionStatus, attemptCount: 1, queuedAt: NOW, completedAt: NOW
        }),
        EstimateDesignSourcePageModel.create({
          _id: pageId, uploadId, pageNumber: 1, normalizedFileReference: `readiness/${kind}.png`, width: 100, height: 100
        }),
        EstimateDesignDrawingModel.create({
          _id: drawingId, uploadId, sourcePageId: pageId, estimateId, active: true,
          displayTitle: `${kind} drawing`, detectedTitle: `${kind} drawing`, source: "ocr", mappingStatus: "misc"
        }),
        EstimateDesignRevisionModel.create({
          _id: `readiness-${kind}-revision`, drawingId, revisionNumber: 1, sourcePageId: pageId,
          crop: { x: 0, y: 0, width: 100, height: 100 }, croppedFileReference: `readiness/${kind}-crop.png`,
          label: `${kind} drawing`, mappingStatus: "misc", reviewStatus: kind === "new" ? "draft" : oldStatus
        })
      ]);
    }
    await selected3dLayoutFixture("readiness-project", estimateId);
    await DesignPlanReviewRoundModel.create({
      _id: "readiness-old-round", estimateId, projectId: "readiness-project", leadId: "readiness-lead", designPlanVersion: 1,
      recipientEmail: "client@example.test", clientName: "Client", projectName: "Test residence",
      submittedRevisionIds: [oldRevisionId], attachments: [{
        uploadId: oldUploadId, filename: "old.pdf", mimeType: "application/pdf",
        byteSize: storageObjects.get("readiness/old.pdf")!.length,
        sha256: sha256Hex(storageObjects.get("readiness/old.pdf")!), storageReference: "readiness/old.pdf"
      }],
      submittedById: designer.id, submittedAt: NOW, assignedAdminId: "readiness-admin", deliveryStatus: "sent",
      status: "changes_requested", decision: "request_changes", decisionSource: "admin_proof",
      decidedById: "readiness-admin", decidedByName: "Admin", decidedByRole: "super_admin", decidedAt: NOW
    });
    await DesignPlanResponseProofModel.create({
      _id: "readiness-old-proof", reviewRoundId: "readiness-old-round", estimateId, storageReference: "readiness/proof.png",
      originalFilename: "proof.png", mimeType: "image/png", byteSize: 10, sha256: "a".repeat(64),
      uploadedById: "readiness-admin", uploadedAt: NOW
    });
    return { service, workflow, audit, sendDesignPlan, storage, storageObjects };
  }

  async function history() {
    return Promise.all([
      DesignPlanReviewRoundModel.findById("readiness-old-round").select("+attachments.storageReference").lean(),
      DesignPlanResponseProofModel.findById("readiness-old-proof").select("+storageReference").lean()
    ]);
  }

  it("rejects a new draft alongside an active returned drawing before any submission side effects", async () => {
    const { service, audit, sendDesignPlan, storage } = await setup();
    const snapshot = async () => Promise.all([
      EstimateModel.findById(estimateId).lean(),
      EstimateDesignRevisionModel.find({}).sort({ _id: 1 }).lean(),
      EstimateDesignUploadModel.find({}).sort({ _id: 1 }).lean(),
      EstimateDesignExtractionJobModel.find({}).sort({ _id: 1 }).lean(),
      ProjectWorkflowTaskModel.find({}).sort({ _id: 1 }).lean(),
      history()
    ]);
    const before = await snapshot();

    await expect(service.submitDrawings(designer, estimateId)).rejects.toMatchObject({
      status: 409, code: "DESIGN_PLAN_RETURNED_DRAWINGS_PENDING",
      message: expect.stringContaining("Replace every returned drawing")
    });

    expect(await snapshot()).toEqual(before);
    expect(await DesignPlanReviewRoundModel.countDocuments({ estimateId })).toBe(1);
    expect(audit.append).not.toHaveBeenCalled();
    expect(audit.appendInMongoTransaction).not.toHaveBeenCalled();
    expect(sendDesignPlan).not.toHaveBeenCalled();
    expect(storage.read).not.toHaveBeenCalled();
  });

  it("submits only the new plan after explicit deletion of an eligible returned upload, preserving earlier history", async () => {
    const { service, sendDesignPlan, storage } = await setup();
    const beforeHistory = await history();
    const beforeRevision = await EstimateDesignRevisionModel.findById(oldRevisionId).lean();
    await expect(service.deleteUpload(designer, oldUploadId)).resolves.toEqual({ id: oldUploadId, deleted: true });
    const result = await service.submitDrawings(designer, estimateId);

    expect(result).toMatchObject({ submittedCount: 1, designPlanVersion: 2, deliveryStatus: "sent" });
    expect(await DesignPlanReviewRoundModel.countDocuments({ estimateId })).toBe(2);
    expect(await DesignPlanReviewRoundModel.findById(result.reviewRoundId!).select("+attachments.storageReference").lean()).toMatchObject({
      submittedRevisionIds: [newRevisionId], attachments: [{ uploadId: "readiness-new-upload", storageReference: expect.stringMatching(/^synthetic\/generated-.*\.pdf$/) }]
    });
    expect(await history()).toEqual(beforeHistory);
    expect(await EstimateDesignRevisionModel.findById(oldRevisionId).lean()).toEqual(beforeRevision);
    expect(await EstimateDesignDrawingModel.findById(oldDrawingId).lean()).toMatchObject({ active: false, deletedById: designer.id });
    expect(sendDesignPlan).toHaveBeenCalledOnce();
    expect(storage.delete).not.toHaveBeenCalled();
  });

  it("submits a replacement while leaving the historical returned revision intact", async () => {
    const { service, sendDesignPlan } = await setup({ newDraft: false });
    const beforeHistory = await history();
    const beforeRevision = await EstimateDesignRevisionModel.findById(oldRevisionId).lean();
    const image = await sharp({ create: { width: 20, height: 20, channels: 3, background: "white" } }).png().toBuffer();
    const replacement = await service.replaceDrawing(designer, oldDrawingId, {
      version: 1, file: { data: image, originalFilename: "replacement.png", mimeType: "image/png", sizeBytes: image.length }
    });
    const replacementId = replacement.revision!.id;
    const result = await service.submitDrawings(designer, estimateId);

    expect(result).toMatchObject({ submittedCount: 1, designPlanVersion: 2, deliveryStatus: "sent" });
    const round = await DesignPlanReviewRoundModel.findById(result.reviewRoundId!).lean();
    expect(round!.submittedRevisionIds).toEqual([replacementId]);
    expect(round!.attachments.map((attachment: { uploadId: string }) => attachment.uploadId)).toEqual([oldUploadId]);
    expect(round!.attachments[0]).toMatchObject({ mimeType: "application/pdf", filename: expect.stringMatching(/^old-revised-/) });
    expect(await EstimateDesignRevisionModel.findById(replacementId).lean()).toMatchObject({
      reviewStatus: "submitted", revisionNumber: 2, replacesRevisionId: oldRevisionId
    });
    expect(await EstimateDesignRevisionModel.findById(oldRevisionId).lean()).toEqual(beforeRevision);
    expect(await history()).toEqual(beforeHistory);
    expect(await DesignPlanReviewRoundModel.countDocuments({ estimateId })).toBe(2);
    expect(sendDesignPlan).toHaveBeenCalledOnce();
  });

  it("keeps an approved current drawing unchanged when submitting an additional draft", async () => {
    const { service } = await setup({ oldStatus: "approved" });
    const beforeRevision = await EstimateDesignRevisionModel.findById(oldRevisionId).lean();
    const beforeHistory = await history();
    const result = await service.submitDrawings(designer, estimateId);
    expect(result).toMatchObject({ submittedCount: 1, designPlanVersion: 2 });
    const round = await DesignPlanReviewRoundModel.findById(result.reviewRoundId!).lean();
    expect(round!.submittedRevisionIds).toEqual([newRevisionId, oldRevisionId]);
    expect(round!.attachments).toHaveLength(2);
    expect(await EstimateDesignRevisionModel.findById(oldRevisionId).lean()).toEqual(beforeRevision);
    expect(await history()).toEqual(beforeHistory);
  });

  it("preserves the supported approved-revision resubmission after a round-level change request", async () => {
    const { service } = await setup({ oldStatus: "approved", newDraft: false });
    const beforeHistory = await history();
    const result = await service.submitDrawings(designer, estimateId);
    expect(result).toMatchObject({ submittedCount: 1, designPlanVersion: 2 });
    expect(await DesignPlanReviewRoundModel.findById(result.reviewRoundId!).lean()).toMatchObject({ submittedRevisionIds: [oldRevisionId] });
    expect(await EstimateDesignRevisionModel.findById(oldRevisionId).lean()).toMatchObject({ reviewStatus: "submitted" });
    expect(await history()).toEqual(beforeHistory);
  });

  it("keeps stale-revision errors ahead of returned-drawing readiness errors", async () => {
    const { service, audit, sendDesignPlan } = await setup();
    const oldRevision = await EstimateDesignRevisionModel.findById(oldRevisionId).lean();
    const startSession = mongoose.startSession.bind(mongoose);
    const sessionSpy = vi.spyOn(mongoose, "startSession").mockImplementationOnce(async () => {
      // Commit a concurrent revision after the request snapshot and before its transaction starts.
      await EstimateDesignRevisionModel.create({ ...oldRevision, _id: "readiness-concurrent-revision", revisionNumber: 2 });
      return startSession();
    });
    try {
      await expect(service.submitDrawings(designer, estimateId)).rejects.toMatchObject({ status: 409, code: "STALE_ESTIMATE_DRAWING" });
    } finally {
      sessionSpy.mockRestore();
    }
    expect(await EstimateDesignRevisionModel.findById(newRevisionId).lean()).toMatchObject({ reviewStatus: "draft" });
    expect(await DesignPlanReviewRoundModel.countDocuments({ estimateId })).toBe(1);
    expect(audit.appendInMongoTransaction).not.toHaveBeenCalled();
    expect(sendDesignPlan).not.toHaveBeenCalled();
  });
});

describe("Design review replacement delivery and Admin feedback", () => {
  it("emails the latest replacement snapshot and reopens both upload aggregates after proof-backed changes", async () => {
    const projectId = "workflow-replacement-project";
    const leadId = "workflow-replacement-lead";
    const estimateId = "workflow-replacement-estimate";
    const designerId = "workflow-replacement-designer";
    const originalUploadId = "workflow-original-upload";
    const replacementUploadId = "workflow-replacement-upload";
    const drawingId = "workflow-replacement-drawing";
    const originalRevisionId = "workflow-original-revision";
    const replacementRevisionId = "workflow-replacement-revision";
    const originalBytes = await nativePlanPdf(1000, 700, "Original Design plan");
    const replacementSourceBytes = await sharp({ create: { width: 600, height: 420, channels: 3, background: "#345678" } }).png().toBuffer();
    const replacementSnapshotBytes = replacementSourceBytes;

    await Promise.all([
      UserModel.create({
        _id: designerId,
        name: "Dee Designer",
        email: "replacement.designer@example.test",
        emailNormalized: "replacement.designer@example.test",
        passwordHash: "unused-by-workflow-test",
        role: "designer",
        active: true
      }),
      UserModel.create({
        _id: "workflow-review-super-admin",
        name: "Sam Super",
        email: "review.admin@example.test",
        emailNormalized: "review.admin@example.test",
        passwordHash: "unused-by-workflow-test",
        role: "super_admin",
        active: true
      }),
      ProjectModel.create({
        _id: projectId,
        name: "Replacement Residence",
        clientId: "workflow-replacement-client",
        clientName: "Asha Rao",
        clientEmail: "asha@example.test",
        clientEmailNormalized: "asha@example.test",
        clientMobile: "9000000000",
        clientAddress: "Pune",
        initiatingDesignerId: null,
        assignedEstimatorId: "workflow-estimator",
        assignedDesignerIds: [designerId],
        managerId: null,
        status: "planning",
        location: "Pune",
        plannedStartAt: NOW,
        plannedEndAt: new Date("2026-11-23T10:00:00.000Z")
      }),
      LeadModel.create({
        _id: leadId,
        projectId,
        ownerId: "workflow-estimator",
        clientName: "Asha Rao",
        clientEmail: "asha@example.test",
        clientMobile: "9000000000",
        projectName: "Replacement Residence",
        location: "Pune",
        propertyType: "Apartment",
        source: "direct",
        stage: "won",
        nextAction: "Review Design plan",
        nextActionAt: NOW
      }),
      EstimateModel.create({
        _id: estimateId,
        leadId,
        ownerId: "workflow-estimator",
        projectId,
        version: 5,
        designLifecycleVersion: 3,
        designFrozenAt: null,
        status: "client_approved",
        designPlanStatus: "in_progress",
        designPlanVersion: 0,
        designPlanDesignerId: designerId,
        designPlanAssignedById: "workflow-review-super-admin",
        designPlanAssignedAt: NOW,
        propertyType: "Apartment",
        rooms: [],
        scopes: [],
        lineItems: [],
        subtotal: 0,
        gst: 0,
        total: 0,
        approvalRequired: false,
        reviews: [],
        notifications: []
      }),
      EstimateDesignUploadModel.create({
        _id: originalUploadId,
        estimateId,
        leadId,
        originalFilename: "original-plan.pdf",
        storedFileReference: "design-plans/original-plan.pdf",
        mimeType: "application/pdf",
        sizeBytes: originalBytes.byteLength,
        uploaderId: designerId,
        uploadedAt: NOW,
        extractionStatus: "submitted"
      }),
      EstimateDesignUploadModel.create({
        _id: replacementUploadId,
        estimateId,
        leadId,
        originalFilename: "replacement.png",
        storedFileReference: "design-plans/replacement-source.png",
        mimeType: "image/png",
        sizeBytes: replacementSourceBytes.byteLength,
        uploaderId: designerId,
        uploadedAt: NOW,
        extractionStatus: "submitted",
        replacementDrawingId: drawingId,
        replacesRevisionId: originalRevisionId,
        replacementVersion: 2
      }),
      EstimateDesignExtractionJobModel.create({
        _id: "workflow-original-job",
        uploadId: originalUploadId,
        status: "submitted",
        attemptCount: 1,
        queuedAt: NOW,
        completedAt: NOW
      }),
      EstimateDesignExtractionJobModel.create({
        _id: "workflow-replacement-job",
        uploadId: replacementUploadId,
        status: "submitted",
        attemptCount: 1,
        queuedAt: NOW,
        completedAt: NOW
      }),
      EstimateDesignSourcePageModel.create({
        _id: "workflow-original-page",
        uploadId: originalUploadId,
        pageNumber: 1,
        normalizedFileReference: "design-plans/original-page.png",
        width: 1_000,
        height: 700
      }),
      EstimateDesignSourcePageModel.create({
        _id: "workflow-replacement-page",
        uploadId: replacementUploadId,
        pageNumber: 1,
        normalizedFileReference: "design-plans/replacement-source.png",
        width: 600,
        height: 420
      }),
      EstimateDesignDrawingModel.create({
        _id: drawingId,
        uploadId: originalUploadId,
        sourcePageId: "workflow-original-page",
        estimateId,
        active: true,
        verified: true,
        roomId: null,
        scopeSectionId: null,
        catalogueId: null,
        mappingStatus: "misc",
        detectedTitle: "kitchen-layout",
        displayTitle: "kitchen-layout",
        source: "manual"
      }),
      EstimateDesignRevisionModel.create({
        _id: originalRevisionId,
        drawingId,
        revisionNumber: 1,
        sourcePageId: "workflow-original-page",
        crop: { x: 0, y: 0, width: 500, height: 350 },
        croppedFileReference: "design-plans/original-crop.png",
        roomId: null,
        scopeSectionId: null,
        catalogueId: null,
        mappingStatus: "misc",
        label: "kitchen-layout",
        reviewStatus: "changes_requested",
        submittedAt: NOW
      }),
      EstimateDesignRevisionModel.create({
        _id: replacementRevisionId,
        drawingId,
        revisionNumber: 2,
        sourcePageId: "workflow-replacement-page",
        crop: { x: 0, y: 0, width: 600, height: 420 },
        croppedFileReference: "design-plans/replacement-crop.png",
        roomId: null,
        scopeSectionId: null,
        catalogueId: null,
        mappingStatus: "misc",
        label: "kitchen-layout",
        reviewStatus: "submitted",
        submittedAt: NOW,
        replacementUploadId,
        replacesRevisionId: originalRevisionId
      }),
      ProjectWorkflowTaskModel.create({
        _id: "workflow-replacement-design-task",
        dedupeKey: `${estimateId}:design-plan-upload`,
        projectId,
        estimateId,
        designPlanVersion: 0,
        kind: "design_plan_upload",
        title: "Upload Design plan",
        description: "Prepare the Design plan for Client review.",
        assigneeRole: "designer",
        assigneeUserId: designerId,
        sourceSectionId: null,
        sourceLineItemKey: null,
        roomName: null,
        status: "open",
        openedAt: NOW,
        completedAt: null
      })
    ]);

    const storedBytes = new Map<string, Buffer>([
      ["design-plans/original-plan.pdf", originalBytes],
      ["design-plans/replacement-source.png", replacementSourceBytes],
      ["design-plans/replacement-crop.png", replacementSnapshotBytes]
    ]);
    const sendDesignPlan = vi.fn(async () => ({ kind: "sent" as const }));
    const storage = storedTestFiles(storedBytes);
    const planDocuments = createEstimatePlanDocumentService({ storage: storage as never, now: () => NOW });
    const workflow = createProjectWorkflowService({
      storage: storage as never,
      mailer: { deliveryKind: "local_test", sendDesignPlan },
      portalUrl: "https://portal.example.test/client",
      audit: {
        append: vi.fn(async () => ({ id: "audit-delivery" })),
        appendInMongoTransaction: vi.fn(async () => ({ id: "audit-review" }))
      } as unknown as AuditService,
      now: () => NOW
    });
    const designer = {
      id: designerId,
      name: "Dee Designer",
      email: "replacement.designer@example.test",
      role: "designer"
    } as const;
    const superAdmin = {
      id: "workflow-review-super-admin",
      name: "Sam Super",
      email: "review.admin@example.test",
      role: "super_admin"
    } as const;

    await selected3dLayoutFixture(projectId, estimateId);
    const preparedDocuments = await planDocuments.prepareForSubmission(designer, estimateId);
    expect(preparedDocuments.documents).toHaveLength(1);
    const fullPlan = preparedDocuments.documents[0]!;
    const fullPlanBytes = storedBytes.get(fullPlan.storageReference)!;
    expect(fullPlanBytes).not.toEqual(originalBytes);
    expect((await PDFDocument.load(fullPlanBytes)).getPageCount()).toBe(1);
    expect(fullPlan.sha256).toBe(sha256Hex(fullPlanBytes));
    const prepared = await mongoose.connection.transaction((session) =>
      workflow.prepareDesignReview(
        designer,
        estimateId,
        [replacementRevisionId],
        [originalUploadId],
        NOW,
        session,
        preparedDocuments
      )
    );
    expect(prepared.designPlanVersion).toBe(1);
    await expect(createMongoRepository().findDesignWorkflowSpacePlanningSource(projectId)).resolves.toMatchObject({
      reviewStatus: "awaiting_client_layout_review", layoutSubmittedAt: NOW.toISOString(), readyForCompletion: false
    });
    const [preparedRound, preparedEstimate] = await Promise.all([
      DesignPlanReviewRoundModel.findById(prepared.roundId)
        .select("+attachments.storageReference")
        .lean(),
      EstimateModel.findById(estimateId).lean()
    ]);
    expect(preparedEstimate).toMatchObject({
      designPlanStatus: "ready_for_client",
      designPlanVersion: 1,
      designPlanSubmittedAt: NOW
    });
    expect(preparedRound?.attachments).toEqual([
      expect.objectContaining({
        uploadId: originalUploadId, filename: fullPlan.filename, mimeType: "application/pdf",
        byteSize: fullPlanBytes.length, sha256: fullPlan.sha256, storageReference: fullPlan.storageReference
      })
    ]);
    expect(preparedRound?.planDocuments).toEqual([
      expect.objectContaining({ documentId: fullPlan.documentId, manifestHash: fullPlan.manifestHash, sourceUploadId: originalUploadId })
    ]);
    await expect(workflow.readDesignReviewAttachment(superAdmin, prepared.roundId, 0)).resolves.toEqual({
      filename: fullPlan.filename, mimeType: "application/pdf", bytes: fullPlanBytes
    });
    await expect(planDocuments.readClient({ id: "workflow-replacement-client", name: "Client", email: "asha@example.test", role: "client" }, estimateId, fullPlan.documentId, prepared.roundId)).resolves.toEqual({
      filename: fullPlan.filename, mimeType: "application/pdf", bytes: fullPlanBytes
    });
    await expect(workflow.readDesignReviewAttachment({
      id: "workflow-unassigned-admin",
      name: "Una Admin",
      email: "unassigned.admin@example.test",
      role: "admin"
    }, prepared.roundId, 0)).rejects.toMatchObject({
      status: 404,
      code: "NOT_FOUND"
    });
    storedBytes.set(
      fullPlan.storageReference,
      Buffer.from("tampered Design plan")
    );
    await expect(
      workflow.readDesignReviewAttachment(superAdmin, prepared.roundId, 0)
    ).rejects.toMatchObject({
      status: 409,
      code: "DESIGN_PLAN_ATTACHMENT_CONFLICT"
    });
    storedBytes.set(fullPlan.storageReference, fullPlanBytes);
    expect(await ProjectWorkflowTaskModel.findById(
      "workflow-replacement-design-task"
    ).lean()).toMatchObject({ status: "open", completedAt: null });

    await workflow.deliverDesignReview(prepared.roundId, designer.id);

    expect(sendDesignPlan).toHaveBeenCalledOnce();
    expect(sendDesignPlan).toHaveBeenCalledWith(expect.objectContaining({
      to: "asha@example.test",
      designPlanVersion: 1,
      attachments: [{ filename: fullPlan.filename, mimeType: "application/pdf", bytes: fullPlanBytes }]
    }));
    const deliveredRound = await DesignPlanReviewRoundModel.findById(
      prepared.roundId
    ).lean();
    expect(deliveredRound).toMatchObject({ deliveryStatus: "sent" });

    await workflow.decideDesignReviewAsAdmin({
      actor: superAdmin,
      roundId: prepared.roundId,
      expectedVersion: Number(deliveredRound!.version),
      decision: "request_changes",
      note: "Please revise the kitchen layout.",
      proof: {
        storageReference: "design-plan-proofs/client-request.pdf",
        originalFilename: "client-request.pdf",
        mimeType: "application/pdf",
        byteSize: 512,
        sha256: "d".repeat(64)
      }
    });

    const [estimate, revision, uploads, jobs, reopenedTask, decidedRound] =
      await Promise.all([
        EstimateModel.findById(estimateId).lean(),
        EstimateDesignRevisionModel.findById(replacementRevisionId).lean(),
        EstimateDesignUploadModel.find({ estimateId }).sort({ _id: 1 }).lean(),
        EstimateDesignExtractionJobModel.find({
          uploadId: { $in: [originalUploadId, replacementUploadId] }
        }).sort({ uploadId: 1 }).lean(),
        ProjectWorkflowTaskModel.findById(
          "workflow-replacement-design-task"
        ).lean(),
        DesignPlanReviewRoundModel.findById(prepared.roundId).lean()
      ]);
    expect(estimate).toMatchObject({ designPlanStatus: "changes_requested" });
    expect(revision).toMatchObject({
      reviewStatus: "changes_requested",
      reviewerId: superAdmin.id,
      changeSummary: "Please revise the kitchen layout."
    });
    expect(uploads).toHaveLength(2);
    expect(uploads.every(({ extractionStatus }) =>
      extractionStatus === "changes_requested"
    )).toBe(true);
    expect(jobs).toHaveLength(2);
    expect(jobs.every(({ status }) => status === "changes_requested")).toBe(true);
    expect(reopenedTask).toMatchObject({ status: "open", completedAt: null });
    expect(decidedRound).toMatchObject({
      status: "changes_requested",
      decision: "request_changes",
      decisionSource: "admin_proof",
      decidedByName: superAdmin.name,
      decidedByRole: "super_admin"
    });
    expect(await DesignPlanResponseProofModel.countDocuments({
      reviewRoundId: prepared.roundId
    })).toBe(1);
  });
});

describe("approved Design plan operational queues", () => {
  it("freezes the reviewed plan and idempotently opens role-scoped coordination and trade work", async () => {
    const projectId = "workflow-approved-project";
    const leadId = "workflow-approved-lead";
    const estimateId = "workflow-approved-estimate";
    const roundId = "workflow-approved-round";
    const drawingId = "workflow-approved-drawing";
    const revisionId = "workflow-approved-revision";
    await Promise.all([
      UserModel.create(workerUser(
        "workflow-procurement",
        "Priya Procurement",
        "procurement"
      )),
      UserModel.create(workerUser(
        "workflow-procurement-inactive",
        "Inactive Procurement",
        "procurement",
        false
      )),
      UserModel.create(workerUser(
        "workflow-worker-carpenter",
        "Carla Carpenter",
        "worker_carpenter"
      )),
      UserModel.create(workerUser(
        "workflow-worker-carpenter-next",
        "Carmen Carpenter",
        "worker_carpenter"
      )),
      UserModel.create(workerUser(
        "workflow-worker-carpenter-inactive",
        "Inactive Carpenter",
        "worker_carpenter",
        false
      )),
      UserModel.create(workerUser(
        "workflow-worker-plumber",
        "Paulo Plumber",
        "worker_plumber"
      )),
      UserModel.create(workerUser(
        "workflow-worker-electrician",
        "Elena Electrician",
        "worker_electrician"
      )),
      ProjectWorkflowTaskModel.create({
        _id: "workflow-legacy-carpentry-task",
        dedupeKey: `${estimateId}:trade:Living%20Room%3A%3ACA01`,
        projectId,
        estimateId,
        designPlanVersion: 1,
        kind: "trade_execution",
        title: "Carpentry · Living Room",
        description: "CA01 · Legacy TV unit · 1 nos",
        assigneeRole: "worker_carpenter",
        assigneeUserId: null,
        sourceSectionId: "CA",
        sourceLineItemKey: "Living Room::CA01",
        roomName: "Living Room",
        status: "open",
        progress: 0,
        version: 1,
        openedAt: NOW,
        dueAt: new Date("2026-09-04T10:00:00.000Z"),
        plannedEffort: 6,
        completedAt: null
      }),
      ProjectModel.create({
        _id: projectId,
        name: "Approved Design Residence",
        completionAuthority: "legacy_staff",
        clientId: "workflow-approved-client",
        clientName: "Asha Rao",
        clientEmail: "asha@example.test",
        clientEmailNormalized: "asha@example.test",
        clientMobile: "9000000000",
        clientAddress: "Pune",
        initiatingDesignerId: null,
        assignedEstimatorId: "workflow-estimator",
        assignedDesignerIds: ["workflow-designer"],
        managerId: null,
        status: "planning",
        location: "Pune",
        plannedStartAt: NOW,
        plannedEndAt: new Date("2026-11-23T10:00:00.000Z"),
        actualStartAt: null,
        createdAt: NOW,
        updatedAt: NOW
      }),
      LeadModel.create({
        _id: leadId,
        projectId,
        ownerId: "workflow-estimator",
        clientName: "Asha Rao",
        clientEmail: "asha@example.test",
        clientMobile: "9000000000",
        projectName: "Approved Design Residence",
        location: "Pune",
        propertyType: "Apartment",
        source: "direct",
        stage: "won",
        nextAction: "Approve Design plan",
        nextActionAt: NOW,
        createdAt: NOW,
        updatedAt: NOW
      }),
      EstimateModel.create({
        _id: estimateId,
        leadId,
        ownerId: "workflow-estimator",
        projectId,
        version: 5,
        designLifecycleVersion: 4,
        designFrozenAt: null,
        status: "client_approved",
        designPlanStatus: "ready_for_client",
        designPlanVersion: 1,
        designPlanDesignerId: "workflow-designer",
        designPlanAssignedById: "workflow-admin",
        designPlanAssignedAt: NOW,
        designPlanSubmittedAt: NOW,
        propertyType: "Apartment",
        rooms: [],
        scopes: ["carpentry", "civil", "electrical", "painting"],
        lineItems: [
          {
            id: "approved-line-ca-original",
            catalogueId: "CA01",
            roomName: "Living Room",
            specification: "TV unit",
            unit: "nos",
            rate: 10_000,
            quantity: 1,
            included: true,
            amount: 10_000
          },
          {
            id: "approved-line-ca-duplicate",
            catalogueId: "CA01",
            roomName: "Living Room",
            specification: "Display shelves",
            unit: "nos",
            rate: 10_000,
            quantity: 1,
            included: true,
            amount: 10_000
          },
          {
            id: "approved-line-cv",
            catalogueId: "CV02",
            roomName: "Bathroom",
            specification: "Shower fittings",
            unit: "lot",
            rate: 20_000,
            quantity: 1,
            included: true,
            amount: 20_000
          },
          {
            id: "approved-line-el",
            catalogueId: "EL01",
            roomName: "Kitchen",
            specification: "Light points",
            unit: "nos",
            rate: 500,
            quantity: 4,
            included: true,
            amount: 2_000
          },
          {
            id: "approved-line-pa-excluded",
            catalogueId: "PA01",
            roomName: "Excluded Room",
            specification: "Paint",
            unit: "sqft",
            rate: 30,
            quantity: 100,
            included: false,
            amount: 0
          }
        ],
        subtotal: 42_000,
        gst: 7_560,
        total: 49_560,
        approvalRequired: false,
        assignedManagerId: null,
        assignedDesignerId: null,
        submittedAt: NOW,
        sentToClientAt: NOW,
        clientDecisionAt: NOW,
        reviews: [],
        notifications: [],
        createdAt: NOW,
        updatedAt: NOW
      }),
      DesignPlanReviewRoundModel.create({
        _id: roundId,
        estimateId,
        projectId,
        leadId,
        designPlanVersion: 1,
        recipientEmail: "asha@example.test",
        clientName: "Asha Rao",
        projectName: "Approved Design Residence",
        submittedRevisionIds: [revisionId],
        attachments: [{
          uploadId: "workflow-approved-upload",
          filename: "approved-plan.pdf",
          mimeType: "application/pdf",
          byteSize: 1_024,
          sha256: "b".repeat(64),
          storageReference: "design-plans/approved-plan.pdf"
        }],
        submittedById: "workflow-designer",
        submittedAt: NOW,
        assignedAdminId: "workflow-admin",
        deliveryStatus: "sent",
        deliveryAttemptCount: 1,
        deliveredAt: NOW,
        deliveryFailureCode: null,
        status: "pending",
        decision: null,
        decisionSource: null,
        decisionNote: null,
        decidedById: null,
        decidedAt: null,
        version: 1,
        createdAt: NOW,
        updatedAt: NOW
      }),
      EstimateDesignDrawingModel.create({
        _id: drawingId,
        uploadId: "workflow-approved-upload",
        sourcePageId: "workflow-approved-source-page",
        estimateId,
        active: true,
        verified: true,
        roomId: "living-room",
        scopeSectionId: "CA",
        catalogueId: "CA01",
        mappingStatus: "estimator_assigned",
        detectedTitle: "Living room TV unit",
        displayTitle: "Living room TV unit",
        source: "manual",
        roomConfidence: null,
        scopeConfidence: null,
        ocrConfidence: null,
        roomEvidence: [],
        scopeEvidence: [],
        createdAt: NOW,
        updatedAt: NOW
      }),
      EstimateDesignRevisionModel.create({
        _id: revisionId,
        drawingId,
        revisionNumber: 1,
        sourcePageId: "workflow-approved-source-page",
        crop: { x: 0, y: 0, width: 100, height: 100 },
        croppedFileReference: "design-plans/crop.png",
        roomId: "living-room",
        scopeSectionId: "CA",
        catalogueId: "CA01",
        mappingStatus: "estimator_assigned",
        label: "Living room TV unit",
        reviewStatus: "submitted",
        submittedAt: NOW,
        reviewerId: null,
        reviewedAt: null,
        changeSummary: null,
        annotations: null,
        createdAt: NOW,
        updatedAt: NOW
      })
    ]);

    await EstimateModel.collection.updateOne({ _id: estimateId }, { $set: {
      "lineItems.0.rate": 10_000.01,
      "lineItems.0.amount": 10_000.01,
      subtotal: 42_000.01, gst: 7_560, total: 49_560.01,
      subtotalPaise: 4_200_001, gstPaise: 756_000, totalPaise: 4_956_001
    } });
    const appendInMongoTransaction = vi.fn(async () => ({ id: "audit-approved" }));
    const openFinance = vi.fn(async () => ({ id: "finance-bucket-project-approved" }));
    const workflow = createProjectWorkflowService({
      storage: {} as never,
      mailer: { deliveryKind: "disabled" },
      portalUrl: "https://portal.example.test/client",
      audit: {
        appendInMongoTransaction
      } as unknown as AuditService,
      finance: { open: openFinance },
      now: () => NOW
    });
    const superAdmin = {
      id: "workflow-super-admin",
      name: "Sam Super",
      email: "sam@example.test",
      role: "super_admin"
    } as const;
    await UserModel.create({ _id: superAdmin.id, name: superAdmin.name, email: superAdmin.email, emailNormalized: superAdmin.email,
      role: "super_admin", active: true, passwordHash: "unused" });
    const proof = {
      storageReference: "design-plan-proofs/client-approval.pdf",
      originalFilename: "client-approval.pdf",
      mimeType: "application/pdf",
      byteSize: 512,
      sha256: "c".repeat(64)
    } as const;

    await expect(workflow.decideDesignReviewAsAdmin({
      actor: superAdmin,
      roundId,
      expectedVersion: 1,
      decision: "approve",
      note: "Approved by the Client.",
      proof
    })).resolves.toMatchObject({
      id: roundId,
      status: "approved",
      version: 2
    });

    // Client approval is durable while Procurement remains pending the responsible Designer.
    expect(await EstimateModel.findById(estimateId).lean()).toMatchObject({ designPlanStatus: "approved" });
    expect(await ProjectModel.findById(projectId).lean()).toMatchObject({ status: "planning", actualStartAt: null });
    expect(await ProjectWorkflowTaskModel.countDocuments()).toBe(1); // Existing historical task is preserved.
    expect(openFinance).not.toHaveBeenCalled();
    const designer = { id: "workflow-designer", name: "Responsible Designer", email: "designer@example.test", role: "designer" as const };
    await UserModel.collection.insertOne({ _id: designer.id, ...designer, active: true, deletedAt: null } as never);
    const client = { id: "workflow-approved-client", name: "Client", email: "client-signoff@example.test", role: "client" as const };
    await UserModel.collection.insertOne({ _id: client.id, ...client, emailNormalized: client.email, active: true, deletedAt: null } as never);
    expect(await readDesignSignoff(projectId, undefined, designer)).toMatchObject({ state: "awaiting_client_signoff", canSignOff: false, procurementAllowed: false });
    await signOffAsLinkedClient(workflow, client, projectId);
    const pendingSignoff = await readDesignSignoff(projectId, undefined, designer);
    expect(pendingSignoff).toMatchObject({ state: "awaiting_designer_signoff", canSignOff: true, procurementAllowed: false });
    const signoffCommand = commandFromSignoff(pendingSignoff);
    await expect(workflow.signOffDesign(designer, projectId, signoffCommand)).resolves.toMatchObject({ state: "signed_off", procurementAllowed: true });
    await workflow.signOffDesign(designer, projectId, signoffCommand);
    expect(openFinance).toHaveBeenCalledTimes(1);

    const [estimate, project, revision, round, proofCount, tasks] = await Promise.all([
      EstimateModel.findById(estimateId).lean(),
      ProjectModel.findById(projectId).lean(),
      EstimateDesignRevisionModel.findById(revisionId).lean(),
      DesignPlanReviewRoundModel.findById(roundId).lean(),
      DesignPlanResponseProofModel.countDocuments({ reviewRoundId: roundId }),
      ProjectWorkflowTaskModel.find().sort({ kind: 1, assigneeRole: 1 }).lean()
    ]);
    expect(estimate).toMatchObject({
      designPlanStatus: "approved",
      designPlanVersion: 1,
      designPlanApprovedAt: NOW,
      designPlanApprovedById: superAdmin.id,
      designPlanApprovalSource: "admin_proof",
      designFrozenAt: NOW
    });
    expect(project).toMatchObject({ status: "active", actualStartAt: NOW });
    expect(revision).toMatchObject({
      reviewStatus: "approved",
      reviewerId: superAdmin.id,
      reviewedAt: NOW
    });
    expect(round).toMatchObject({
      status: "approved",
      decision: "approve",
      decisionSource: "admin_proof",
      version: 2
    });
    expect(proofCount).toBe(1);
    expect(openFinance).toHaveBeenCalledWith({
      projectId,
      designPlanVersion: 1,
      openedById: designer.id,
      occurredAt: NOW,
      fallbackBaseline: {
        estimateId,
        estimateVersion: 5,
        estimateReviewRoundId: null,
        approvedSubtotalRupees: 42_000.01,
        approvedGstRupees: 7_560,
        approvedContractTotalRupees: 49_560.01,
        approvedSubtotalPaise: 4_200_001,
        approvedGstPaise: 756_000,
        approvedContractTotalPaise: 4_956_001
      }
    }, expect.anything());
    expect(tasks).toHaveLength(7);
    expect(tasks.map(({ kind, assigneeRole, sourceSectionId }) => ({
      kind,
      assigneeRole,
      sourceSectionId
    }))).toEqual(expect.arrayContaining([
      { kind: "procurement", assigneeRole: "procurement", sourceSectionId: null },
      { kind: "finance", assigneeRole: "finance_head", sourceSectionId: null },
      { kind: "site_execution", assigneeRole: "site_manager", sourceSectionId: null },
      { kind: "trade_execution", assigneeRole: "worker_carpenter", sourceSectionId: "CA" },
      { kind: "trade_execution", assigneeRole: "worker_plumber", sourceSectionId: "CV" },
      { kind: "trade_execution", assigneeRole: "worker_electrician", sourceSectionId: "EL" }
    ]));
    expect(tasks).not.toEqual(expect.arrayContaining([
      expect.objectContaining({ assigneeRole: "worker_painter" })
    ]));
    expect(tasks.filter((task) => task.sourceSectionId === "CA").map((task) =>
      task.dedupeKey
    )).toEqual(expect.arrayContaining([
      `${estimateId}:trade:Living%20Room%3A%3ACA01`,
      `${estimateId}:trade:approved-line-ca-duplicate`
    ]));

    for (const [role, expectedKind] of [["finance_head", "finance"]] as const) {
      const visible = await workflow.listOperationalTasks({
        id: `workflow-${role}`,
        name: role,
        email: `${role}@example.test`,
        role
      });
      expect(visible).toHaveLength(1);
      expect(visible[0]).toMatchObject({
        projectId,
        estimateId,
        kind: expectedKind,
        assigneeRole: role,
        status: "open",
        progress: 0,
        version: 1,
        assignedWorker: null
      });
    }

    for (const role of [
      "worker_carpenter",
      "worker_plumber",
      "worker_electrician"
    ] as const) {
      await expect(workflow.listOperationalTasks({
        id: `workflow-${role}`,
        name: role,
        email: `${role}@example.test`,
        role
      })).resolves.toEqual([]);
    }

    await expect(workflow.listAssignableWorkers(superAdmin)).resolves.toEqual([
      {
        id: "workflow-procurement",
        name: "Priya Procurement",
        email: "workflow-procurement@example.test",
        role: "procurement"
      },
      {
        id: "workflow-worker-carpenter",
        name: "Carla Carpenter",
        email: "workflow-worker-carpenter@example.test",
        role: "worker_carpenter"
      },
      {
        id: "workflow-worker-carpenter-next",
        name: "Carmen Carpenter",
        email: "workflow-worker-carpenter-next@example.test",
        role: "worker_carpenter"
      },
      {
        id: "workflow-worker-electrician",
        name: "Elena Electrician",
        email: "workflow-worker-electrician@example.test",
        role: "worker_electrician"
      },
      {
        id: "workflow-worker-plumber",
        name: "Paulo Plumber",
        email: "workflow-worker-plumber@example.test",
        role: "worker_plumber"
      }
    ]);
    const admin = {
      id: "workflow-admin",
      name: "Ari Admin",
      email: "ari@example.test",
      role: "admin"
    } as const;
    await expect(workflow.listAssignableWorkers(admin)).rejects.toMatchObject({
      status: 403,
      code: "FORBIDDEN"
    });

    const projectTasks = await workflow.listProjectWorkflowTasks(
      superAdmin,
      projectId
    );
    expect(projectTasks).toHaveLength(7);
    expect(projectTasks.filter(({ kind }) => kind === "trade_execution")).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          assigneeRole: "worker_carpenter",
          assignedWorker: null
        }),
        expect.objectContaining({
          assigneeRole: "worker_plumber",
          assignedWorker: null
        }),
        expect.objectContaining({
          assigneeRole: "worker_electrician",
          assignedWorker: null
        })
      ])
    );
    const procurementTask = projectTasks.find(({ kind }) => kind === "procurement")!;
    const procurement = {
      id: "workflow-procurement",
      name: "Priya Procurement",
      email: "workflow-procurement@example.test",
      role: "procurement"
    } as const;
    await expect(workflow.listOperationalTasks(procurement)).resolves.toEqual([]);
    await expect(workflow.overrideWorkerAssignment({
      actor: superAdmin,
      projectId,
      taskId: procurementTask.id,
      expectedVersion: procurementTask.version,
      workerId: "workflow-worker-carpenter"
    })).rejects.toMatchObject({ status: 400, code: "WORKER_NOT_ASSIGNABLE" });
    const assignedProcurement = await workflow.overrideWorkerAssignment({
      actor: superAdmin,
      projectId,
      taskId: procurementTask.id,
      expectedVersion: procurementTask.version,
      workerId: procurement.id
    });
    expect(assignedProcurement).toMatchObject({
      version: 2,
      assignedWorker: {
        id: procurement.id,
        role: "procurement",
        active: true
      }
    });
    await expect(workflow.listOperationalTasks(procurement)).resolves.toEqual([
      expect.objectContaining({
        id: procurementTask.id,
        assignedWorker: expect.objectContaining({ id: procurement.id })
      })
    ]);
    await expect(workflow.listOperationalTasks({
      ...procurement,
      id: "workflow-other-procurement"
    })).resolves.toEqual([]);
    await expect(workflow.overrideWorkerAssignment({
      actor: superAdmin,
      projectId,
      taskId: procurementTask.id,
      expectedVersion: procurementTask.version,
      workerId: null
    })).rejects.toMatchObject({ status: 409, code: "WORKFLOW_TASK_STALE" });
    await expect(
      workflow.listProjectWorkflowTasks(admin, projectId)
    ).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });

    const siteManager = {
      id: "workflow-site-manager",
      name: "Site Manager",
      email: "site.manager@example.test",
      role: "site_manager"
    } as const;
    await UserModel.create(workerUser(siteManager.id, siteManager.name, siteManager.role));
    const siteTask = projectTasks.find(({ kind }) => kind === "site_execution")!;
    await workflow.overrideWorkerAssignment({
      actor: superAdmin,
      projectId,
      taskId: siteTask.id,
      expectedVersion: siteTask.version,
      workerId: siteManager.id
    });
    const siteVisible = await workflow.listOperationalTasks(siteManager);
    expect(siteVisible).toHaveLength(5);
    expect(siteVisible).toEqual(expect.arrayContaining([
      expect.objectContaining({
        kind: "site_execution",
        assigneeRole: "site_manager",
        progress: 0
      }),
      expect.objectContaining({
        kind: "trade_execution",
        assigneeRole: "worker_carpenter",
        progress: 0,
        assignedWorker: null
      }),
      expect.objectContaining({
        kind: "trade_execution",
        assigneeRole: "worker_plumber",
        progress: 0
      }),
      expect.objectContaining({
        kind: "trade_execution",
        assigneeRole: "worker_electrician",
        progress: 0
      })
    ]));

    const carpenterTask = siteVisible.find(
      ({ assigneeRole }) => assigneeRole === "worker_carpenter"
    )!;
    const carpenter = {
      id: "workflow-worker-carpenter",
      name: "Carla Carpenter",
      email: "workflow-worker-carpenter@example.test",
      role: "worker_carpenter"
    } as const;

    await expect(workflow.overrideWorkerAssignment({
      actor: superAdmin,
      projectId,
      taskId: carpenterTask.id,
      expectedVersion: carpenterTask.version,
      workerId: "workflow-worker-plumber"
    })).rejects.toMatchObject({ status: 400, code: "WORKER_NOT_ASSIGNABLE" });
    await expect(workflow.overrideWorkerAssignment({
      actor: superAdmin,
      projectId,
      taskId: carpenterTask.id,
      expectedVersion: carpenterTask.version,
      workerId: "workflow-worker-carpenter-inactive"
    })).rejects.toMatchObject({ status: 400, code: "WORKER_NOT_ASSIGNABLE" });
    await expect(workflow.overrideWorkerAssignment({
      actor: admin,
      projectId,
      taskId: carpenterTask.id,
      expectedVersion: carpenterTask.version,
      workerId: carpenter.id
    })).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });

    const assigned = await workflow.overrideWorkerAssignment({
      actor: superAdmin,
      projectId,
      taskId: carpenterTask.id,
      expectedVersion: carpenterTask.version,
      workerId: carpenter.id
    });
    expect(assigned).toMatchObject({
      version: 2,
      progress: 0,
      assignedWorker: {
        id: carpenter.id,
        name: carpenter.name,
        email: carpenter.email,
        role: carpenter.role,
        active: true
      }
    });
    await expect(workflow.overrideWorkerAssignment({
      actor: superAdmin,
      projectId,
      taskId: carpenterTask.id,
      expectedVersion: carpenterTask.version,
      workerId: "workflow-worker-carpenter-next"
    })).rejects.toMatchObject({ status: 409, code: "WORKFLOW_TASK_STALE" });

    await expect(workflow.listOperationalTasks(carpenter)).resolves.toEqual([
      expect.objectContaining({
        id: carpenterTask.id,
        assignedWorker: expect.objectContaining({ id: carpenter.id })
      })
    ]);
    await expect(workflow.listOperationalTasks({
      id: "workflow-worker-carpenter-next",
      name: "Carmen Carpenter",
      email: "workflow-worker-carpenter-next@example.test",
      role: "worker_carpenter"
    })).resolves.toEqual([]);

    await expect(workflow.updateOperationalTask(
      carpenter,
      carpenterTask.id,
      assigned.version,
      45
    )).resolves.toMatchObject({
      status: "in_progress",
      progress: 45,
      version: 3,
      assignedWorker: { id: carpenter.id }
    });

    expect(await workflow.listOperationalTasks(siteManager)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: carpenterTask.id,
          assigneeRole: "worker_carpenter",
          status: "in_progress",
          progress: 45,
          version: 3,
          assignedWorker: expect.objectContaining({ id: carpenter.id })
        })
      ])
    );

    const reassigned = await workflow.overrideWorkerAssignment({
      actor: superAdmin,
      projectId,
      taskId: carpenterTask.id,
      expectedVersion: 3,
      workerId: "workflow-worker-carpenter-next"
    });
    expect(reassigned).toMatchObject({
      status: "in_progress",
      progress: 45,
      version: 4,
      assignedWorker: { id: "workflow-worker-carpenter-next", active: true }
    });
    await expect(workflow.updateOperationalTask(
      carpenter,
      carpenterTask.id,
      reassigned.version,
      60
    )).rejects.toMatchObject({
      status: 404,
      code: "NOT_FOUND"
    });

    const unassigned = await workflow.overrideWorkerAssignment({
      actor: superAdmin,
      projectId,
      taskId: carpenterTask.id,
      expectedVersion: reassigned.version,
      workerId: null
    });
    expect(unassigned).toMatchObject({
      progress: 45,
      version: 5,
      assignedWorker: null
    });
    const assignedAgain = await workflow.overrideWorkerAssignment({
      actor: superAdmin,
      projectId,
      taskId: carpenterTask.id,
      expectedVersion: unassigned.version,
      workerId: "workflow-worker-carpenter-next"
    });
    const completed = await workflow.updateOperationalTask({
      id: "workflow-worker-carpenter-next",
      name: "Carmen Carpenter",
      email: "workflow-worker-carpenter-next@example.test",
      role: "worker_carpenter"
    },
      carpenterTask.id,
      assignedAgain.version,
      100
    );
    expect(completed).toMatchObject({ status: "completed", version: 7 });
    await expect(workflow.overrideWorkerAssignment({
      actor: superAdmin,
      projectId,
      taskId: carpenterTask.id,
      expectedVersion: completed.version,
      workerId: carpenter.id
    })).rejects.toMatchObject({
      status: 409,
      code: "WORKFLOW_TASK_COMPLETED"
    });

    await expect(workflow.decideDesignReviewAsAdmin({
      actor: superAdmin,
      roundId,
      expectedVersion: 1,
      decision: "approve",
      note: "Duplicate approval.",
      proof
    })).rejects.toMatchObject({
      status: 409,
      code: "DESIGN_PLAN_NOT_REVIEWABLE"
    });
    expect(await ProjectWorkflowTaskModel.countDocuments()).toBe(7);
    expect(await DesignPlanResponseProofModel.countDocuments({
      reviewRoundId: roundId
    })).toBe(1);
    expect(appendInMongoTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ action: "design_plan_approved" }),
      expect.anything()
    );
    expect(appendInMongoTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "project_workflow_task_assignee_changed",
        entityId: carpenterTask.id,
        oldValues: { assigneeUserId: null, version: 1 },
        newValues: { assigneeUserId: carpenter.id, version: 2 }
      }),
      expect.anything()
    );
    expect(appendInMongoTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "project_workflow_task_progress_changed",
        entityId: carpenterTask.id,
        oldValues: { progress: 0, status: "open" },
        newValues: { progress: 45, status: "in_progress" }
      }),
      expect.anything()
    );
  });
});

describe("section-level worker assignment", () => {
  async function approvedQuotationFixture(revised = false) {
    const f = await createSectionAssignmentFixture();
    const clientId = "section-quotation-client";
    const snapshot = (amount: number) => ({
      propertyType: "villa", bedroomCount: 2, rooms: ["Living & Dining"], scopes: ["carpentry"],
      selectedMainBasketIds: ["section-basket"],
      selectedMainBasketClassifications: [{ mainBasketId: "section-basket", classification: "standard" }],
      lineItems: [{ id: "section-quotation-line", source: "configuration", catalogueId: "section-main-line",
        mainBasketId: "section-basket", mainBasketName: "Approved Joinery", mainLineId: "section-main-line",
        roomName: "Living & Dining", specification: null, unit: "nos", rate: amount,
        ratePaise: amount * 100, quantity: 1, included: true, amount, amountPaise: amount * 100 }],
      subtotal: amount, gst: amount * .18, total: amount * 1.18,
      subtotalPaise: amount * 100, gstPaise: amount * 18, totalPaise: amount * 118
    });
    const initial = snapshot(1000), current = revised ? snapshot(2000) : initial;
    const preId = "section-quotation-pre", finalId = "section-quotation-final";
    const salesApproval = { actorId: "section-sales", estimateVersion: 1, pricedRevision: 1,
      sourceDigest: quotationSnapshotDigest(initial), approvedAt: NOW.toISOString() };
    const round = (id: string, phase: "pre" | "post", content: ReturnType<typeof snapshot>, version: number) => ({
      _id: id, dedupeKey: id, estimateId: f.estimateId, projectId: f.projectId,
      estimateVersion: version, workflowVersion: 3, phase, requirementsVersion: 0,
      pricedRevision: phase === "pre" ? 1 : 2, designScopeRevision: 1,
      sourceDigest: quotationSnapshotDigest(content), estimateSnapshot: content,
      submittedById: phase === "pre" ? "section-sales" : "section-designer",
      salesApproval: phase === "pre" ? salesApproval : null, sendGeneration: phase === "pre" ? 1 : 2,
      status: "approved", decision: "approve", decisionSource: "client_portal",
      decidedById: clientId, decidedAt: NOW, version: 2
    });
    await EstimateClientReviewRoundModel.collection.insertOne(round(preId, "pre", initial, 1) as never);
    if (revised) await EstimateClientReviewRoundModel.collection.insertOne(round(finalId, "post", current, 3) as never);
    await ProjectModel.collection.updateOne({ _id: f.projectId }, { $set: {
      estimationWorkflowVersion: 3, clientId, primaryDesignerId: "section-designer", status: "completed", actualEndAt: NOW
    } });
    await EstimateModel.collection.updateOne({ _id: f.estimateId }, { $set: {
      ...current, version: revised ? 4 : 2, internalNotes: "PRIVATE ESTIMATE NOTE",
      estimation: { ...newQuotationLifecycle(), phase: "post", status: revised ? "client_approved" : "draft",
        preApproval: { reviewRoundId: preId, estimateVersion: 1, approvedAt: NOW.toISOString() },
        salesApproval, pricedRevision: revised ? 2 : 1, editClosedAt: revised ? NOW.toISOString() : null,
        finalApproval: revised ? { reviewRoundId: finalId, estimateVersion: 3, approvedAt: NOW.toISOString(),
          requirementsVersion: 0, designScopeRevision: 1, designReviewRoundId: null, designPlanVersion: null } : null }
    } });
    await ProjectWorkflowTaskModel.deleteMany({ projectId: f.projectId, _id: { $ne: f.completedTaskId } });
    await ProjectWorkflowTaskModel.collection.updateOne({ _id: f.completedTaskId }, { $set: {
      sourceSectionId: "section-basket", sourceLineItemKey: "section-quotation-line"
    } });
    return { ...f, preId, finalId, currentRoundId: revised ? finalId : preId };
  }

  it("reads a completed project's section from its valid initial v3 quotation approval", async () => {
    const f = await approvedQuotationFixture();
    const estimate = (await EstimateModel.findById(f.estimateId).lean())!;
    expect(await resolveCurrentQuotationApproval(estimate)).toMatchObject({
      quotationApprovalState: "initial_current", currentQuotationApproved: true
    });
    const audit = vi.fn();
    const workflow = sectionAssignmentWorkflow(audit);
    const groups = await workflow.listProjectWorkflowSectionAssignments(sectionSuperAdmin(), f.projectId);
    expect(groups).toEqual([expect.objectContaining({ projectId: f.projectId, estimateId: f.estimateId,
      sourceSectionId: "section-basket", sectionLabel: "Approved Joinery", status: "completed", taskCount: 1 })]);
    expect(Object.keys(groups[0]!).sort()).toEqual(["id", "projectId", "projectName", "estimateId", "designPlanVersion",
      "sourceSectionId", "sectionLabel", "assigneeRole", "assignedWorker", "assignmentState", "status", "progress",
      "taskCount", "unfinishedTaskCount", "revision", "updatedAt"].sort());
    expect(JSON.stringify(groups)).not.toContain("PRIVATE ESTIMATE NOTE");
    await expect(workflow.overrideSectionWorkerAssignment({ actor: sectionSuperAdmin(), projectId: f.projectId,
      estimateId: f.estimateId, designPlanVersion: 3, sourceSectionId: "section-basket",
      expectedRevision: groups[0]!.revision, workerId: null })).rejects.toMatchObject({ code: "WORKFLOW_SECTION_COMPLETED" });
    expect(audit).not.toHaveBeenCalled();
    expect(await EstimateModel.findById(f.estimateId).lean()).toEqual(estimate);
    expect(await ProjectModel.findById(f.projectId).lean()).toMatchObject({ status: "completed", actualEndAt: NOW });
  });

  it("reads the approved v3 designer revision without mixing another project's tasks", async () => {
    const f = await approvedQuotationFixture(true);
    const estimate = (await EstimateModel.findById(f.estimateId).lean())!;
    expect(await resolveCurrentQuotationApproval(estimate)).toMatchObject({
      quotationApprovalState: "revision_current", currentQuotationApproved: true
    });
    await ProjectWorkflowTaskModel.create(sectionAssignmentTask({ id: "other-project-task", projectId: "other-project",
      estimateId: "other-estimate", sourceSectionId: "EL", sourceLineItemKey: "other-line", assigneeRole: "worker_electrician" }));
    const groups = await sectionAssignmentWorkflow(vi.fn()).listProjectWorkflowSectionAssignments(sectionSuperAdmin(), f.projectId);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ projectId: f.projectId, estimateId: f.estimateId, sourceSectionId: "section-basket" });
    expect(await EstimateModel.findById(f.estimateId).lean()).toEqual(estimate);
  });

  it.each(["totals", "rooms", "missing approval", "foreign approval", "decision actor", "task design version", "ambiguous estimate"])(
    "keeps genuine v3 section conflicts blocked: %s", async mismatch => {
      const f = await approvedQuotationFixture();
      if (mismatch === "totals") await EstimateModel.collection.updateOne({ _id: f.estimateId }, { $set: {
        subtotal: 2000, gst: 360, total: 2360, subtotalPaise: 200000, gstPaise: 36000, totalPaise: 236000
      } });
      if (mismatch === "rooms") await EstimateModel.collection.updateOne({ _id: f.estimateId }, { $set: { rooms: ["Bedroom"] } });
      if (mismatch === "missing approval") await EstimateClientReviewRoundModel.collection.deleteOne({ _id: f.preId });
      if (mismatch === "foreign approval") await EstimateClientReviewRoundModel.collection.updateOne({ _id: f.preId }, { $set: { projectId: "other-project" } });
      if (mismatch === "decision actor") await EstimateClientReviewRoundModel.collection.updateOne({ _id: f.preId }, { $set: { decidedById: "other-client" } });
      if (mismatch === "task design version") await ProjectWorkflowTaskModel.collection.updateOne({ _id: f.completedTaskId }, { $set: { designPlanVersion: 4 } });
      if (mismatch === "ambiguous estimate") {
        const estimate = (await EstimateModel.findById(f.estimateId).lean())!;
        await EstimateModel.collection.insertOne({ ...estimate, _id: "other-approved-estimate", leadId: "other-lead" });
      }
      const beforeTasks = await ProjectWorkflowTaskModel.find({ projectId: f.projectId }).lean();
      const audit = vi.fn();
      await expect(sectionAssignmentWorkflow(audit).listProjectWorkflowSectionAssignments(sectionSuperAdmin(), f.projectId))
        .rejects.toMatchObject({ status: 409, code: "WORKFLOW_SECTION_ASSIGNMENT_CONFLICT" });
      expect(await ProjectWorkflowTaskModel.find({ projectId: f.projectId }).lean()).toEqual(beforeTasks);
      expect(audit).not.toHaveBeenCalled();
    });

  it("preserves workflow-v2 final approval and empty-source behavior", async () => {
    const f = await approvedQuotationFixture(true);
    await ProjectModel.collection.updateOne({ _id: f.projectId }, { $set: { estimationWorkflowVersion: 2 } });
    await EstimateClientReviewRoundModel.collection.updateMany({ estimateId: f.estimateId }, { $set: { workflowVersion: 2 } });
    await EstimateModel.collection.updateOne({ _id: f.estimateId }, { $set: {
      estimation: { ...newEstimationLifecycle(), phase: "post", status: "client_approved", editClosedAt: NOW.toISOString(),
        preApproval: { reviewRoundId: f.preId, estimateVersion: 1, approvedAt: NOW.toISOString() },
        finalApproval: { reviewRoundId: f.finalId, estimateVersion: 3, approvedAt: NOW.toISOString(),
          requirementsVersion: 0, designScopeRevision: 1, designReviewRoundId: null, designPlanVersion: null } }
    } });
    const workflow = sectionAssignmentWorkflow(vi.fn());
    expect(await workflow.listProjectWorkflowSectionAssignments(sectionSuperAdmin(), f.projectId))
      .toEqual([expect.objectContaining({ sourceSectionId: "section-basket", taskCount: 1 })]);
    await EstimateModel.updateOne({ _id: f.estimateId }, { $set: { designPlanStatus: "in_progress" } });
    expect(await workflow.listProjectWorkflowSectionAssignments(sectionSuperAdmin(), f.projectId)).toEqual([]);
  });

  it("uses exact configured basket IDs and immutable approved labels after live estimate labels change", async () => {
    const fixture = await createSectionAssignmentFixture();
    const approvedLines = [
      { id: "configured-line-a", source: "configuration", catalogueId: "main-line-a",
        mainLineId: "main-line-a", mainBasketId: "basket-a", mainBasketName: "Joinery at approval",
        subBasketId: "sub-a", subBasketName: "Shared child", mainLineName: "Console",
        roomId: "room-a", roomName: "Room", specification: null, unit: "nos", rate: 10,
        ratePaise: 1_000, quantity: 1, included: true, amount: 10, amountPaise: 1_000 },
      { id: "configured-line-b", source: "configuration", catalogueId: "main-line-b",
        mainLineId: "main-line-b", mainBasketId: "basket-b", mainBasketName: "Electrical at approval",
        subBasketId: "sub-b", subBasketName: "Shared child", mainLineName: "Outlet",
        roomId: "room-a", roomName: "Room", specification: null, unit: "nos", rate: 20,
        ratePaise: 2_000, quantity: 1, included: true, amount: 20, amountPaise: 2_000 }
    ];
    await EstimateModel.collection.updateOne({ _id: fixture.estimateId }, { $set: {
      lineItems: approvedLines.map((line) => ({ ...line, mainBasketName: "Renamed later" }))
    } });
    await EstimateClientReviewRoundModel.collection.insertOne({
      _id: "configured-assignment-round", estimateId: fixture.estimateId,
      projectId: fixture.projectId, estimateVersion: 1,
      status: "approved", decision: "approve",
      estimateSnapshot: { lineItems: approvedLines }
    });
    await ProjectWorkflowTaskModel.collection.updateOne({ _id: fixture.openTaskId }, { $set: {
      sourceSectionId: "basket-a", sourceLineItemKey: "configured-line-a", assigneeRole: "worker_other"
    } });
    await ProjectWorkflowTaskModel.collection.updateOne({ _id: fixture.startedTaskId }, { $set: {
      sourceSectionId: "basket-b", sourceLineItemKey: "configured-line-b", assigneeRole: "worker_other",
      assigneeUserId: null
    } });
    const groups = await sectionAssignmentWorkflow(vi.fn(async () => ({})))
      .listProjectWorkflowSectionAssignments(sectionSuperAdmin(), fixture.projectId);
    expect(groups.filter((group) => group.sourceSectionId.startsWith("basket-")).map((group) => ({
      id: group.sourceSectionId, label: group.sectionLabel
    }))).toEqual([
      { id: "basket-b", label: "Electrical at approval" },
      { id: "basket-a", label: "Joinery at approval" }
    ]);
  });
  it("groups mixed unfinished tasks and atomically assigns all unfinished members", async () => {
    const fixture = await createSectionAssignmentFixture();
    const audit = vi.fn(async () => ({ id: "audit-section-assignment" }));
    const workflow = sectionAssignmentWorkflow(audit);

    const [before] = await workflow.listProjectWorkflowSectionAssignments(
      sectionSuperAdmin(),
      fixture.projectId
    );
    expect(before).toMatchObject({
      projectId: fixture.projectId,
      projectName: "Section Assignment Residence",
      estimateId: fixture.estimateId,
      designPlanVersion: 3,
      sourceSectionId: "CA",
      sectionLabel: "Carpentry",
      assigneeRole: "worker_carpenter",
      assignedWorker: null,
      assignmentState: "mixed",
      status: "in_progress",
      progress: 58,
      taskCount: 3,
      unfinishedTaskCount: 2,
      revision: expect.stringMatching(/^[a-f0-9]{64}$/u)
    });
    await expect(workflow.overrideSectionWorkerAssignment({
      actor: sectionSuperAdmin(),
      projectId: fixture.projectId,
      estimateId: fixture.estimateId,
      designPlanVersion: 3,
      sourceSectionId: "CA",
      expectedRevision: before!.revision,
      workerId: "section-worker-electrician"
    })).rejects.toMatchObject({ status: 400, code: "WORKER_NOT_ASSIGNABLE" });
    await expect(workflow.overrideSectionWorkerAssignment({
      actor: sectionSuperAdmin(),
      projectId: fixture.projectId,
      estimateId: fixture.estimateId,
      designPlanVersion: 3,
      sourceSectionId: "CA",
      expectedRevision: before!.revision,
      workerId: fixture.inactiveWorkerId
    })).rejects.toMatchObject({ status: 400, code: "WORKER_NOT_ASSIGNABLE" });

    const after = await workflow.overrideSectionWorkerAssignment({
      actor: sectionSuperAdmin(),
      projectId: fixture.projectId,
      estimateId: fixture.estimateId,
      designPlanVersion: 3,
      sourceSectionId: "CA",
      expectedRevision: before!.revision,
      workerId: fixture.nextWorkerId
    });

    expect(after).toMatchObject({
      assignmentState: "assigned",
      assignedWorker: {
        id: fixture.nextWorkerId,
        role: "worker_carpenter",
        active: true
      },
      taskCount: 3,
      unfinishedTaskCount: 2
    });
    expect(after.revision).not.toBe(before!.revision);
    const tasks = await ProjectWorkflowTaskModel.find({
      projectId: fixture.projectId,
      kind: "trade_execution"
    }).sort({ _id: 1 }).lean();
    expect(tasks).toEqual([
      expect.objectContaining({
        _id: fixture.completedTaskId,
        assigneeUserId: fixture.inactiveWorkerId,
        status: "completed",
        version: 3
      }),
      expect.objectContaining({
        _id: fixture.openTaskId,
        assigneeUserId: fixture.nextWorkerId,
        version: 2
      }),
      expect.objectContaining({
        _id: fixture.startedTaskId,
        assigneeUserId: fixture.nextWorkerId,
        version: 3
      })
    ]);
    expect(audit).toHaveBeenCalledOnce();
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({
      action: "project_workflow_section_assignee_changed",
      entityType: "project_workflow_section",
      oldValues: expect.objectContaining({
        assignmentState: "mixed",
        assigneeUserIds: [fixture.currentWorkerId],
        revision: before!.revision
      }),
      newValues: expect.objectContaining({
        assigneeUserId: fixture.nextWorkerId,
        affectedTaskCount: 2,
        revision: after.revision
      })
    }), expect.anything());
  });

  it("returns a no-op idempotently without changing versions or appending audit", async () => {
    const fixture = await createSectionAssignmentFixture();
    await ProjectWorkflowTaskModel.updateMany(
      {
        _id: { $in: [fixture.openTaskId, fixture.startedTaskId] }
      },
      { $set: { assigneeUserId: fixture.currentWorkerId } }
    );
    const audit = vi.fn(async () => ({ id: "unexpected-audit" }));
    const workflow = sectionAssignmentWorkflow(audit);
    const [before] = await workflow.listProjectWorkflowSectionAssignments(
      sectionSuperAdmin(),
      fixture.projectId
    );

    const result = await workflow.overrideSectionWorkerAssignment({
      actor: sectionSuperAdmin(),
      projectId: fixture.projectId,
      estimateId: fixture.estimateId,
      designPlanVersion: 3,
      sourceSectionId: "CA",
      expectedRevision: before!.revision,
      workerId: fixture.currentWorkerId
    });

    expect(result).toMatchObject({
      revision: before!.revision,
      assignmentState: "assigned",
      assignedWorker: { id: fixture.currentWorkerId, active: true }
    });
    expect(audit).not.toHaveBeenCalled();
    expect(await ProjectWorkflowTaskModel.find({
      _id: { $in: [fixture.openTaskId, fixture.startedTaskId] }
    }).sort({ _id: 1 }).distinct("version")).toEqual([1, 2]);
  });

  it("rejects stale progress or membership revisions without partial writes", async () => {
    const fixture = await createSectionAssignmentFixture();
    const audit = vi.fn(async () => ({ id: "unexpected-audit" }));
    const workflow = sectionAssignmentWorkflow(audit);
    const [beforeProgress] = await workflow.listProjectWorkflowSectionAssignments(
      sectionSuperAdmin(),
      fixture.projectId
    );
    await ProjectWorkflowTaskModel.updateOne(
      { _id: fixture.openTaskId },
      { $set: { progress: 25, status: "in_progress" }, $inc: { version: 1 } }
    );

    await expect(workflow.overrideSectionWorkerAssignment({
      actor: sectionSuperAdmin(),
      projectId: fixture.projectId,
      estimateId: fixture.estimateId,
      designPlanVersion: 3,
      sourceSectionId: "CA",
      expectedRevision: beforeProgress!.revision,
      workerId: fixture.nextWorkerId
    })).rejects.toMatchObject({
      status: 409,
      code: "WORKFLOW_SECTION_ASSIGNMENT_STALE"
    });

    const [beforeMembership] = await workflow.listProjectWorkflowSectionAssignments(
      sectionSuperAdmin(),
      fixture.projectId
    );
    await ProjectWorkflowTaskModel.create(sectionAssignmentTask({
      id: "section-task-added",
      projectId: fixture.projectId,
      estimateId: fixture.estimateId,
      sourceLineItemKey: "section-line-added",
      version: 1
    }));
    await expect(workflow.overrideSectionWorkerAssignment({
      actor: sectionSuperAdmin(),
      projectId: fixture.projectId,
      estimateId: fixture.estimateId,
      designPlanVersion: 3,
      sourceSectionId: "CA",
      expectedRevision: beforeMembership!.revision,
      workerId: fixture.nextWorkerId
    })).rejects.toMatchObject({
      status: 409,
      code: "WORKFLOW_SECTION_ASSIGNMENT_STALE"
    });
    expect(await ProjectWorkflowTaskModel.countDocuments({
      projectId: fixture.projectId,
      assigneeUserId: fixture.nextWorkerId
    })).toBe(0);
    expect(audit).not.toHaveBeenCalled();
  });

  it("rolls back every member update when audit persistence fails", async () => {
    const fixture = await createSectionAssignmentFixture();
    const workflow = sectionAssignmentWorkflow(vi.fn(async () => {
      throw new Error("simulated audit outage");
    }));
    const [before] = await workflow.listProjectWorkflowSectionAssignments(
      sectionSuperAdmin(),
      fixture.projectId
    );

    await expect(workflow.overrideSectionWorkerAssignment({
      actor: sectionSuperAdmin(),
      projectId: fixture.projectId,
      estimateId: fixture.estimateId,
      designPlanVersion: 3,
      sourceSectionId: "CA",
      expectedRevision: before!.revision,
      workerId: fixture.nextWorkerId
    })).rejects.toThrow("simulated audit outage");

    const [after] = await workflow.listProjectWorkflowSectionAssignments(
      sectionSuperAdmin(),
      fixture.projectId
    );
    expect(after!.revision).toBe(before!.revision);
    expect(after!.assignmentState).toBe("mixed");
    expect(await ProjectWorkflowTaskModel.countDocuments({
      projectId: fixture.projectId,
      assigneeUserId: fixture.nextWorkerId
    })).toBe(0);
  });

  it("preserves archived contact email in historical task and section assignments", async () => {
    const fixture = await createSectionAssignmentFixture();
    const originalEmail = `${fixture.inactiveWorkerId}@example.test`;
    const archivedKey = `deleted-user:${Buffer.from(fixture.inactiveWorkerId).toString("hex")}`;
    await UserModel.collection.updateOne({ _id: fixture.inactiveWorkerId }, { $set: {
      email: archivedKey, emailNormalized: archivedKey, archivedEmail: originalEmail,
      archivedEmailNormalized: originalEmail, deletedAt: NOW, active: false
    } });
    await ProjectWorkflowTaskModel.updateMany(
      { projectId: fixture.projectId, kind: "trade_execution" },
      { $set: { assigneeUserId: fixture.inactiveWorkerId, status: "completed", progress: 100, completedAt: NOW } }
    );
    const audit = vi.fn(async () => ({ id: "unexpected-audit" }));
    const workflow = sectionAssignmentWorkflow(audit);
    const tasks = await workflow.listProjectWorkflowTasks(sectionSuperAdmin(), fixture.projectId);
    const historicalTasks = tasks.filter(task => task.assignedWorker?.id === fixture.inactiveWorkerId);
    expect(historicalTasks.length).toBeGreaterThan(0);
    for (const task of historicalTasks) expect(task.assignedWorker).toMatchObject({
      id: fixture.inactiveWorkerId, email: originalEmail, active: false
    });
    const sections = await workflow.listProjectWorkflowSectionAssignments(sectionSuperAdmin(), fixture.projectId);
    expect(sections).toEqual(expect.arrayContaining([expect.objectContaining({
      assignedWorker: expect.objectContaining({ id: fixture.inactiveWorkerId, email: originalEmail, active: false })
    })]));
    expect(audit).not.toHaveBeenCalled();
  });

  it("preserves completed assignment history and rejects completed sections", async () => {
    const fixture = await createSectionAssignmentFixture();
    await ProjectWorkflowTaskModel.updateMany(
      { projectId: fixture.projectId, kind: "trade_execution" },
      {
        $set: {
          assigneeUserId: fixture.inactiveWorkerId,
          status: "completed",
          progress: 100,
          completedAt: NOW
        }
      }
    );
    const audit = vi.fn(async () => ({ id: "unexpected-audit" }));
    const workflow = sectionAssignmentWorkflow(audit);
    const [completed] = await workflow.listProjectWorkflowSectionAssignments(
      sectionSuperAdmin(),
      fixture.projectId
    );
    expect(completed).toMatchObject({
      status: "completed",
      unfinishedTaskCount: 0,
      assignmentState: "assigned",
      assignedWorker: {
        id: fixture.inactiveWorkerId,
        active: false
      }
    });

    await expect(workflow.overrideSectionWorkerAssignment({
      actor: sectionSuperAdmin(),
      projectId: fixture.projectId,
      estimateId: fixture.estimateId,
      designPlanVersion: 3,
      sourceSectionId: "CA",
      expectedRevision: completed!.revision,
      workerId: fixture.nextWorkerId
    })).rejects.toMatchObject({
      status: 409,
      code: "WORKFLOW_SECTION_COMPLETED"
    });
    expect(audit).not.toHaveBeenCalled();
  });

  it("fails closed for mixed Civil and Plumbing roles and non-canonical task lineage", async () => {
    const fixture = await createSectionAssignmentFixture();
    await ProjectWorkflowTaskModel.deleteMany({ projectId: fixture.projectId });
    await ProjectWorkflowTaskModel.create([
      sectionAssignmentTask({
        id: "section-cv-civil",
        projectId: fixture.projectId,
        estimateId: fixture.estimateId,
        sourceSectionId: "CV",
        sourceLineItemKey: "section-line-cv-civil",
        assigneeRole: "worker_civil"
      }),
      sectionAssignmentTask({
        id: "section-cv-plumber",
        projectId: fixture.projectId,
        estimateId: fixture.estimateId,
        sourceSectionId: "CV",
        sourceLineItemKey: "section-line-cv-plumber",
        assigneeRole: "worker_plumber"
      })
    ]);
    const workflow = sectionAssignmentWorkflow(vi.fn());
    await expect(workflow.listProjectWorkflowSectionAssignments(
      sectionSuperAdmin(),
      fixture.projectId
    )).rejects.toMatchObject({
      status: 409,
      code: "WORKFLOW_SECTION_ASSIGNMENT_CONFLICT"
    });

    await ProjectWorkflowTaskModel.deleteOne({ _id: "section-cv-plumber" });
    await ProjectWorkflowTaskModel.collection.updateOne(
      { _id: "section-cv-civil" },
      { $set: { estimateId: "historical-estimate" } }
    );
    await expect(workflow.listProjectWorkflowSectionAssignments(
      sectionSuperAdmin(),
      fixture.projectId
    )).rejects.toMatchObject({
      status: 409,
      code: "WORKFLOW_SECTION_ASSIGNMENT_CONFLICT"
    });
  });
});

describe("operational workflow project completion", () => {
  it("keeps vendor-owned projects active after legacy coordination tasks reach 100%", async () => {
    const projectId = "workflow-completion-vendor-project";
    const taskId = "workflow-completion-vendor-finance";
    await createOperationalCompletionFixture(
      projectId,
      [{ id: taskId, kind: "finance", role: "finance_head" }],
      { status: "active", actualEndAt: null, completionAuthority: "vendor_client" }
    );
    const workflow = completionWorkflow(vi.fn(async () => ({ id: "audit-vendor-coordination" })));
    await workflow.updateOperationalTask(operationalActor("finance_head"), taskId, 1, 100);
    expect(await ProjectModel.findById(projectId).lean()).toMatchObject({
      status: "active",
      actualEndAt: null,
      completionAuthority: "vendor_client"
    });
  });

  it("keeps the project active until the last execution task completes and keeps completion terminal", async () => {
    const projectId = "workflow-completion-sequential-project";
    const procurementTaskId = "workflow-completion-procurement";
    const financeTaskId = "workflow-completion-finance";
    await createOperationalCompletionFixture(projectId, [
      {
        id: procurementTaskId,
        kind: "procurement",
        role: "procurement"
      },
      {
        id: financeTaskId,
        kind: "finance",
        role: "finance_head"
      }
    ]);
    const appendInMongoTransaction = vi.fn(async () => ({
      id: "audit-workflow-project-completion"
    }));
    const workflow = completionWorkflow(appendInMongoTransaction);

    const first = await workflow.updateOperationalTask(
      operationalActor("procurement"),
      procurementTaskId,
      1,
      100
    );
    expect(first).toMatchObject({ status: "completed", progress: 100, version: 2 });
    expect(await ProjectModel.findById(projectId).lean()).toMatchObject({
      status: "active",
      actualEndAt: null
    });

    const last = await workflow.updateOperationalTask(
      operationalActor("finance_head"),
      financeTaskId,
      1,
      100
    );
    expect(last).toMatchObject({ status: "completed", progress: 100, version: 2 });
    expect(await ProjectModel.findById(projectId).lean()).toMatchObject({
      status: "completed",
      actualEndAt: NOW
    });
    expect(appendInMongoTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "project_workflow_task_progress_changed",
        entityId: financeTaskId,
        oldValues: {
          progress: 0,
          status: "open",
          projectStatus: "active",
          projectActualEndAt: null
        },
        newValues: {
          progress: 100,
          status: "completed",
          projectStatus: "completed",
          projectActualEndAt: NOW.toISOString()
        }
      }),
      expect.anything()
    );

    await expect(workflow.updateOperationalTask(
      operationalActor("finance_head"),
      financeTaskId,
      last.version,
      50
    )).rejects.toMatchObject({
      status: 409,
      code: "WORKFLOW_TASK_COMPLETED"
    });
    expect(await ProjectWorkflowTaskModel.findById(financeTaskId).lean()).toMatchObject({
      status: "completed",
      progress: 100,
      version: 2,
      completedAt: NOW
    });
    expect(await ProjectModel.findById(projectId).lean()).toMatchObject({
      status: "completed",
      actualEndAt: NOW
    });
  });

  it("serializes two concurrent final task completions so one transaction closes the project", async () => {
    const projectId = "workflow-completion-concurrent-project";
    const procurementTaskId = "workflow-completion-concurrent-procurement";
    const financeTaskId = "workflow-completion-concurrent-finance";
    await createOperationalCompletionFixture(projectId, [
      {
        id: procurementTaskId,
        kind: "procurement",
        role: "procurement"
      },
      {
        id: financeTaskId,
        kind: "finance",
        role: "finance_head"
      }
    ]);
    const workflow = completionWorkflow(vi.fn(async () => ({
      id: "audit-workflow-concurrent-completion"
    })));

    const results = await Promise.all([
      workflow.updateOperationalTask(
        operationalActor("procurement"),
        procurementTaskId,
        1,
        100
      ),
      workflow.updateOperationalTask(
        operationalActor("finance_head"),
        financeTaskId,
        1,
        100
      )
    ]);

    expect(results).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: procurementTaskId, status: "completed" }),
      expect.objectContaining({ id: financeTaskId, status: "completed" })
    ]));
    expect(await ProjectWorkflowTaskModel.countDocuments({
      projectId,
      status: { $ne: "completed" }
    })).toBe(0);
    expect(await ProjectModel.findById(projectId).lean()).toMatchObject({
      status: "completed",
      actualEndAt: NOW
    });
  });

  it("preserves an already completed project's original completion timestamp", async () => {
    const projectId = "workflow-completion-existing-project";
    const taskId = "workflow-completion-existing-finance";
    const originalCompletion = new Date("2026-08-20T10:00:00.000Z");
    await createOperationalCompletionFixture(
      projectId,
      [{ id: taskId, kind: "finance", role: "finance_head" }],
      { status: "completed", actualEndAt: originalCompletion }
    );
    const workflow = completionWorkflow(vi.fn(async () => ({
      id: "audit-workflow-existing-completion"
    })));

    await expect(workflow.updateOperationalTask(
      operationalActor("finance_head"),
      taskId,
      1,
      100
    )).resolves.toMatchObject({ status: "completed", progress: 100 });
    expect(await ProjectModel.findById(projectId).lean()).toMatchObject({
      status: "completed",
      actualEndAt: originalCompletion
    });
  });
});

function sectionAssignmentWorkflow(
  appendInMongoTransaction: ReturnType<typeof vi.fn>
) {
  return createProjectWorkflowService({
    storage: {} as never,
    mailer: { deliveryKind: "disabled" },
    portalUrl: "https://portal.example.test/client",
    audit: { appendInMongoTransaction } as unknown as AuditService,
    now: () => NOW
  });
}

function sectionSuperAdmin() {
  return {
    id: "section-super-admin",
    name: "Section Super Admin",
    email: "section-super-admin@example.test",
    role: "super_admin" as const
  };
}

async function createSectionAssignmentFixture() {
  const projectId = "section-assignment-project";
  const estimateId = "section-assignment-estimate";
  const currentWorkerId = "section-worker-current";
  const nextWorkerId = "section-worker-next";
  const inactiveWorkerId = "section-worker-inactive";
  const completedTaskId = "section-task-completed";
  const openTaskId = "section-task-open";
  const startedTaskId = "section-task-started";
  const createdAt = new Date(NOW.getTime() - 60_000);
  await Promise.all([
    ProjectModel.create({
      _id: projectId,
      name: "Section Assignment Residence",
      clientId: null,
      clientName: "Client",
      clientEmail: "section-client@example.test",
      clientEmailNormalized: "section-client@example.test",
      clientMobile: "9000000000",
      clientAddress: "Pune",
      initiatingDesignerId: null,
      assignedEstimatorId: null,
      assignedDesignerIds: [],
      managerId: null,
      status: "active",
      location: "Pune",
      plannedStartAt: createdAt,
      plannedEndAt: new Date("2026-11-27T10:00:00.000Z"),
      actualStartAt: createdAt,
      actualEndAt: null,
      createdAt,
      updatedAt: createdAt
    }),
    EstimateModel.create({
      _id: estimateId,
      leadId: "section-assignment-lead",
      ownerId: sectionSuperAdmin().id,
      version: 2,
      status: "client_approved",
      propertyType: "villa",
      rooms: [],
      scopes: ["carpentry"],
      lineItems: [],
      subtotal: 1_000,
      gst: 180,
      total: 1_180,
      approvalRequired: false,
      projectId,
      reviews: [{
        actorId: sectionSuperAdmin().id,
        action: "client_approved",
        note: "Approved",
        occurredAt: createdAt
      }],
      designPlanStatus: "approved",
      designPlanVersion: 3,
      designPlanApprovedAt: createdAt,
      designPlanApprovedById: sectionSuperAdmin().id,
      designPlanApprovalSource: "admin_proof",
      clientDecisionAt: createdAt,
      createdAt,
      updatedAt: createdAt
    }),
    UserModel.create(workerUser(
      currentWorkerId,
      "Current Carpenter",
      "worker_carpenter"
    )),
    UserModel.create(workerUser(
      nextWorkerId,
      "Next Carpenter",
      "worker_carpenter"
    )),
    UserModel.create(workerUser(
      inactiveWorkerId,
      "Inactive Carpenter",
      "worker_carpenter",
      false
    )),
    UserModel.create(workerUser(
      "section-worker-electrician",
      "Wrong Role Worker",
      "worker_electrician"
    ))
  ]);
  await ProjectWorkflowTaskModel.create([
    sectionAssignmentTask({
      id: completedTaskId,
      projectId,
      estimateId,
      sourceLineItemKey: "section-line-completed",
      assigneeUserId: inactiveWorkerId,
      status: "completed",
      progress: 100,
      version: 3,
      plannedEffort: 2,
      completedAt: createdAt,
      updatedAt: createdAt
    }),
    sectionAssignmentTask({
      id: openTaskId,
      projectId,
      estimateId,
      sourceLineItemKey: "section-line-open",
      assigneeUserId: null,
      status: "open",
      progress: 0,
      version: 1,
      plannedEffort: 1,
      updatedAt: createdAt
    }),
    sectionAssignmentTask({
      id: startedTaskId,
      projectId,
      estimateId,
      sourceLineItemKey: "section-line-started",
      assigneeUserId: currentWorkerId,
      status: "in_progress",
      progress: 50,
      version: 2,
      plannedEffort: 3,
      updatedAt: createdAt
    })
  ]);
  return {
    projectId,
    estimateId,
    currentWorkerId,
    nextWorkerId,
    inactiveWorkerId,
    completedTaskId,
    openTaskId,
    startedTaskId
  };
}

function sectionAssignmentTask(input: {
  id: string;
  projectId: string;
  estimateId: string;
  sourceSectionId?: string;
  sourceLineItemKey: string;
  assigneeRole?: WorkerRole;
  assigneeUserId?: string | null;
  status?: "open" | "in_progress" | "completed";
  progress?: number;
  version?: number;
  plannedEffort?: number | null;
  completedAt?: Date | null;
  updatedAt?: Date;
}) {
  const createdAt = new Date(NOW.getTime() - 60_000);
  return {
    _id: input.id,
    dedupeKey: `section-assignment:${input.id}`,
    projectId: input.projectId,
    estimateId: input.estimateId,
    designPlanVersion: 3,
    kind: "trade_execution" as const,
    title: `${input.sourceSectionId ?? "CA"} task`,
    description: "Section assignment test task",
    assigneeRole: input.assigneeRole ?? "worker_carpenter",
    assigneeUserId: input.assigneeUserId ?? null,
    sourceSectionId: input.sourceSectionId ?? "CA",
    sourceLineItemKey: input.sourceLineItemKey,
    roomName: "Room",
    status: input.status ?? "open",
    progress: input.progress ?? 0,
    version: input.version ?? 1,
    openedAt: createdAt,
    dueAt: new Date("2026-09-27T10:00:00.000Z"),
    plannedEffort: input.plannedEffort ?? null,
    completedAt: input.completedAt ?? null,
    createdAt,
    updatedAt: input.updatedAt ?? createdAt
  };
}

function completionWorkflow(
  appendInMongoTransaction: ReturnType<typeof vi.fn>
) {
  return createProjectWorkflowService({
    storage: {} as never,
    mailer: { deliveryKind: "disabled" },
    portalUrl: "https://portal.example.test/client",
    audit: { appendInMongoTransaction } as unknown as AuditService,
    now: () => NOW
  });
}

function operationalActor(role: "procurement" | "finance_head") {
  return {
    id: `workflow-completion-${role}`,
    name: role,
    email: `${role}@example.test`,
    role
  } as const;
}

async function createOperationalCompletionFixture(
  projectId: string,
  tasks: Array<{
    id: string;
    kind: "procurement" | "finance";
    role: "procurement" | "finance_head";
  }>,
  projectState: {
    status: "active" | "completed";
    actualEndAt: Date | null;
    completionAuthority?: "legacy_staff" | "vendor_client";
  } = { status: "active", actualEndAt: null }
) {
  const createdAt = new Date(NOW.getTime() - 60_000);
  await ProjectModel.create({
    _id: projectId,
    name: "Workflow Completion Residence",
    clientId: null,
    clientName: "Client",
    clientEmail: `${projectId}@client.example.test`,
    clientEmailNormalized: `${projectId}@client.example.test`,
    clientMobile: "9000000000",
    clientAddress: "Pune",
    initiatingDesignerId: null,
    assignedEstimatorId: "workflow-completion-estimator",
    assignedDesignerIds: ["workflow-completion-designer"],
    managerId: null,
    completionAuthority: projectState.completionAuthority ?? "legacy_staff",
    status: projectState.status,
    location: "Pune",
    plannedStartAt: createdAt,
    plannedEndAt: new Date("2026-11-23T10:00:00.000Z"),
    actualStartAt: createdAt,
    actualEndAt: projectState.actualEndAt,
    createdAt,
    updatedAt: createdAt
  });
  await EstimateModel.collection.insertOne({ _id: `estimate-${projectId}`, projectId,
    status: "client_approved", designPlanStatus: "approved", designPlanVersion: 1,
    designPlanDesignerId: "workflow-completion-designer" } as never);
  if (projectState.status !== "completed") await seedApprovedDesignSignoff(projectId, createdAt);
  await ProjectWorkflowTaskModel.create(tasks.map((task) => ({
    _id: task.id,
    dedupeKey: `${task.id}:dedupe`,
    projectId,
    estimateId: `estimate-${projectId}`,
    designPlanVersion: 1,
    kind: task.kind,
    title: `${task.kind} task`,
    description: "Completion boundary test",
    assigneeRole: task.role,
    assigneeUserId: task.role === "procurement"
      ? "workflow-completion-procurement"
      : null,
    sourceSectionId: null,
    sourceLineItemKey: null,
    roomName: null,
    status: "open",
    progress: 0,
    version: 1,
    openedAt: createdAt,
    dueAt: NOW,
    plannedEffort: 1,
    completedAt: null,
    createdAt,
    updatedAt: createdAt
  })));
}


describe("scoped Design review history and evidence", () => {
  it("filters within the project before the inbox limit and keeps legacy snapshots nullable", async () => {
    const { workflow, admin, client, designer } = await createReviewEvidenceFixture();
    await DesignPlanReviewRoundModel.collection.insertMany(Array.from({ length: 105 }, (_, i) => ({
      _id: `foreign-${i}`, estimateId: "foreign-estimate", projectId: "foreign-project", leadId: "foreign-lead",
      projectName: "Foreign project", clientName: "Foreign client", designPlanVersion: i + 1,
      assignedAdminId: admin.id, status: "pending", deliveryStatus: "sent", submittedAt: new Date(NOW.getTime() + i + 1), version: 1, attachments: []
    })));
    for (const actor of [admin, client, designer]) {
      const result = await workflow.listDesignReviewTasks(actor, undefined, "evidence-project");
      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({ id: "evidence-round", decision: null, canDecide: actor.role === "admin" });
    }
    await expect(workflow.listDesignReviewTasks(client)).rejects.toMatchObject({ status: 400 });
    await expect(workflow.listDesignReviewTasks(designer, undefined, "foreign-project")).rejects.toMatchObject({ status: 404 });
    await expect(workflow.listDesignReviewTasks({ ...client, id: "other-client" }, undefined, "evidence-project")).rejects.toMatchObject({ status: 404 });
    await DesignPlanReviewRoundModel.updateOne({ _id: "evidence-round" }, { $set: { status: "approved", decision: "approve", decisionSource: "client_portal", decidedById: client.id, decidedAt: NOW } });
    const legacy = (await workflow.listDesignReviewTasks(client, undefined, "evidence-project"))[0]!;
    expect(legacy.decision).toMatchObject({ performedByName: null, performedByRole: null, proof: null, onBehalfOfClient: false });
  });

  it.each([{ active: false }, { role: "designer" }, { deletedAt: NOW }])(
    "rechecks the Super Admin identity after opening a shared design review (%o)", async revoked => {
      const { workflow, proof } = await createReviewEvidenceFixture();
      const reviewer = { id: "design-review-peer", name: "Review peer", email: "review-peer@example.test", role: "super_admin" as const };
      await UserModel.create({ _id: reviewer.id, ...reviewer, emailNormalized: reviewer.email, passwordHash: "unused", active: true, superAdminSeat: 2 });
      await workflow.requireDesignReviewDecisionScope(reviewer, "evidence-round");
      await UserModel.updateOne({ _id: reviewer.id }, { $set: revoked });
      await expect(workflow.listDesignReviewTasks(reviewer)).rejects.toMatchObject({ status: 404 });
      await expect(workflow.decideDesignReviewAsAdmin({
        actor: reviewer, roundId: "evidence-round", expectedVersion: 1, decision: "approve", note: "", proof
      })).rejects.toMatchObject({ status: 404 });
      await DesignPlanReviewRoundModel.updateOne({ _id: "evidence-round" }, { $set: { deliveryStatus: "failed" } });
      await expect(workflow.retryDesignReviewDelivery(reviewer, "evidence-round", 1)).rejects.toMatchObject({ status: 404 });
      expect(await DesignPlanReviewRoundModel.findById("evidence-round").lean()).toMatchObject({ status: "pending", version: 1, deliveryStatus: "failed" });
      expect(await DesignPlanResponseProofModel.countDocuments({ reviewRoundId: "evidence-round" })).toBe(0);
    }
  );

  it("stores actual performer snapshots and immutable evidence, scopes downloads and verifies bytes", async () => {
    const { workflow, admin, client, designer, proof, read } = await createReviewEvidenceFixture();
    const outcome = await workflow.decideDesignReviewAsAdmin({ actor: admin, roundId: "evidence-round", expectedVersion: 1, decision: "request_changes", note: "Client requested a revision.", proof });
    expect(outcome).toMatchObject({ canDecide: false, decision: {
      action: "request_changes", performedById: admin.id, performedByName: admin.name, performedByRole: "admin",
      performedAt: NOW.toISOString(), onBehalfOfClient: true,
      proof: { filename: "approval.pdf", mimeType: "application/pdf", byteSize: proof.byteSize }
    } });
    for (const actor of [admin, client, designer]) {
      expect((await workflow.listDesignReviewTasks(actor, undefined, "evidence-project"))[0]!.decision).toEqual(outcome.decision);
      expect((await workflow.readDesignReviewProof(actor, "evidence-round")).bytes).toEqual(Buffer.from("proof evidence"));
    }
    await expect(workflow.decideDesignReviewAsAdmin({ actor: admin, roundId: "evidence-round", expectedVersion: 1, decision: "approve", note: "", proof })).rejects.toMatchObject({ status: 409 });
    await expect(workflow.readDesignReviewProof({ ...client, id: "other-client" }, "evidence-round")).rejects.toMatchObject({ status: 404 });
    await ProjectAccessGrantModel.updateOne({ _id: "evidence-grant" }, { $set: { active: false } });
    await expect(workflow.readDesignReviewProof(admin, "evidence-round")).rejects.toMatchObject({ status: 404 });
    await expect(workflow.requireDesignReviewDecisionScope(admin, "evidence-round")).rejects.toMatchObject({ status: 404 });
    read.mockResolvedValueOnce(Buffer.from("tampered evidence"));
    await expect(workflow.readDesignReviewProof(client, "evidence-round")).rejects.toMatchObject({ status: 409, code: "DESIGN_PLAN_PROOF_UNAVAILABLE" });
    expect(await DesignPlanResponseProofModel.countDocuments({ reviewRoundId: "evidence-round" })).toBe(1);
  });

  it("recovers an acknowledged-late committed decision without discarding its proof", async () => {
    const { workflow, admin, proof } = await createReviewEvidenceFixture();
    const session = await mongoose.startSession();
    const originalTransaction = session.withTransaction.bind(session);
    const transactionSpy = vi.spyOn(session, "withTransaction").mockImplementation(async (...args: any[]) => {
      await originalTransaction(args[0], args[1]);
      throw new Error("Commit reply unavailable after successful commit");
    });
    const startSpy = vi.spyOn(mongoose, "startSession").mockResolvedValueOnce(session);
    try {
      const result = await workflow.decideDesignReviewAsAdmin({ actor: admin, roundId: "evidence-round", expectedVersion: 1, decision: "request_changes", note: "Client requested changes.", proof });
      expect(result.status).toBe("changes_requested");
      expect(result.decision?.proof?.filename).toBe("approval.pdf");
      expect(await DesignPlanResponseProofModel.countDocuments({ reviewRoundId: "evidence-round" })).toBe(1);
    } finally { startSpy.mockRestore(); transactionSpy.mockRestore(); }
  });

  it.each([false, true])("handles an aborted transaction after the callback with unknown commit label=%s", async (unknownCommit) => {
    const { workflow, admin, proof } = await createReviewEvidenceFixture();
    const failure = Object.assign(new Error("Transaction failed after callback"), {
      errorLabels: unknownCommit ? ["UnknownTransactionCommitResult"] : []
    });
    const session = await mongoose.startSession();
    const transactionSpy = vi.spyOn(session, "withTransaction").mockImplementation(async (callback: any) => {
      session.startTransaction();
      await callback(session);
      await session.abortTransaction();
      // Models and audit writes from the completed callback have been rolled back.
      throw new Error("Transaction operation failed", { cause: failure });
    });
    const startSpy = vi.spyOn(mongoose, "startSession").mockResolvedValueOnce(session);
    let caught: unknown;
    try {
      await workflow.decideDesignReviewAsAdmin({ actor: admin, roundId: "evidence-round", expectedVersion: 1, decision: "request_changes", note: "Please revise.", proof });
    } catch (error) { caught = error; }
    finally { startSpy.mockRestore(); transactionSpy.mockRestore(); }
    expect(caught).toBeInstanceOf(Error);
    expect(caught instanceof DesignDecisionProofRetentionError).toBe(unknownCommit);
    if (!unknownCommit) expect((caught as Error).cause).toBe(failure);
    expect(await DesignPlanResponseProofModel.countDocuments({ reviewRoundId: "evidence-round" })).toBe(0);
    expect(await DesignPlanReviewRoundModel.findById("evidence-round").lean()).toMatchObject({ status: "pending", version: 1 });
  });

  it("serializes competing decisions to one round and one evidence record", async () => {
    const { workflow, admin, proof } = await createReviewEvidenceFixture();
    const outcomes = await Promise.allSettled(["first", "second"].map((label) => workflow.decideDesignReviewAsAdmin({
      actor: admin, roundId: "evidence-round", expectedVersion: 1, decision: "request_changes", note: label,
      proof: { ...proof, storageReference: `proof/${label}.pdf` }
    })));
    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    expect(outcomes.filter((outcome) => outcome.status === "rejected")).toHaveLength(1);
    expect(await DesignPlanResponseProofModel.countDocuments({ reviewRoundId: "evidence-round" })).toBe(1);
    expect(await DesignPlanReviewRoundModel.findById("evidence-round").lean()).toMatchObject({ version: 2 });
  });

  it("keeps Client portal decisions in the same round with the actual Client snapshot", async () => {
    const { workflow, client } = await createReviewEvidenceFixture();
    const session = await mongoose.startSession();
    try { await session.withTransaction(async () => workflow.recordClientDrawingDecision("evidence-estimate", client, "request_changes", "Client portal revision", NOW, session)); }
    finally { await session.endSession(); }
    const [round] = await workflow.listDesignReviewTasks(client, undefined, "evidence-project");
    expect(round?.decision).toMatchObject({ source: "client_portal", performedByName: client.name, performedByRole: "client", onBehalfOfClient: false, proof: null });
  });
});

async function createReviewEvidenceFixture() {
  const admin = { id: "evidence-admin", name: "Sales Manager at decision", role: "admin", email: "manager@example.test" } as const;
  const client = { id: "evidence-client", name: "Client at decision", role: "client", email: "client@example.test" } as const;
  const designer = { id: "evidence-designer", name: "Designer", role: "designer", email: "designer@example.test" } as const;
  const bytes = Buffer.from("proof evidence");
  const read = vi.fn(async () => bytes);
  await Promise.all([
    ProjectModel.collection.insertOne({ _id: "evidence-project", clientId: client.id, assignedDesignerIds: [designer.id], name: "Evidence project" } as never),
    ProjectAccessGrantModel.collection.insertOne({ _id: "evidence-grant", projectId: "evidence-project", userId: admin.id, module: "projects", source: "admin_initiator", active: true } as never),
    EstimateModel.collection.insertOne({ _id: "evidence-estimate", projectId: "evidence-project", status: "client_approved", designPlanStatus: "ready_for_client", designPlanVersion: 1, designFrozenAt: null } as never),
    EstimateDesignDrawingModel.collection.insertOne({ _id: "evidence-drawing", estimateId: "evidence-estimate", uploadId: "evidence-upload", active: true } as never),
    EstimateDesignRevisionModel.collection.insertOne({ _id: "evidence-revision", drawingId: "evidence-drawing", sourcePageId: "evidence-page", revisionNumber: 1, reviewStatus: "submitted" } as never),
    DesignPlanReviewRoundModel.create({ _id: "evidence-round", estimateId: "evidence-estimate", projectId: "evidence-project", leadId: "evidence-lead", projectName: "Evidence project", clientName: client.name, recipientEmail: client.email, designPlanVersion: 1, submittedRevisionIds: ["evidence-revision"], attachments: [{ uploadId: "evidence-upload", filename: "plan.pdf", mimeType: "application/pdf", byteSize: bytes.length, sha256: sha256Hex(bytes), storageReference: "plan/source.pdf" }], submittedById: designer.id, submittedAt: NOW, assignedAdminId: admin.id, deliveryStatus: "sent", status: "pending", version: 1 })
  ]);
  const workflow = createProjectWorkflowService({ storage: { read } as never, mailer: { deliveryKind: "disabled" }, portalUrl: "https://portal.example.test/client", audit: { appendInMongoTransaction: vi.fn(async () => ({ id: "evidence-audit" })) } as never, now: () => NOW });
  return { workflow, admin, client, designer, read, proof: { storageReference: "proof/approval.pdf", originalFilename: "approval.pdf", mimeType: "application/pdf" as const, byteSize: bytes.length, sha256: sha256Hex(bytes) } };
}


describe("collaborative Design approval boundary", () => {
  async function fixture(designPlanVersion = 1) {
    const f = await createReviewEvidenceFixture();
    const lifecycle = { ...newEstimationLifecycle(), phase: "post" as const, preApproval: { reviewRoundId: "collaborative-pre-round", estimateVersion: 1, approvedAt: NOW.toISOString() } };
    await ProjectModel.collection.updateOne({ _id: "evidence-project" } as never, { $set: { estimationWorkflowVersion: 2, estimateRequirementsVersion: 0, estimationFenceEpoch: 0, status: "planning", clientName: "Client", clientEmail: f.client.email, clientEmailNormalized: f.client.email, clientMobile: "9000000000", clientAddress: "Synthetic", location: "Pune", assignedEstimatorId: "evidence-sales", assignedDesignerIds: [f.designer.id], plannedStartAt: NOW, plannedEndAt: NOW, createdAt: NOW, updatedAt: NOW } });
    await EstimateModel.collection.updateOne({ _id: "evidence-estimate" } as never, { $set: { estimation: lifecycle, leadId: "evidence-lead", designPlanDesignerId: f.designer.id, designPlanVersion, version: 2, rooms: [], lineItems: [] } });
    await EstimateClientReviewRoundModel.collection.insertOne({ _id: "collaborative-pre-round", estimateId: "evidence-estimate", projectId: "evidence-project", estimateVersion: 1, status: "approved", decision: "approve", decidedAt: NOW } as never);
    await DesignPlanReviewRoundModel.collection.updateOne({ _id: "evidence-round" } as never, { $set: { designScopeRevision: 1 } });
    await UserModel.create({ _id: f.designer.id, name: f.designer.name, email: f.designer.email, emailNormalized: f.designer.email, passwordHash: "unused", role: "designer", active: true, accountKind: "standard", version: 1, sessionVersion: 1, managerId: null, authorizedClientIds: [] });
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const estimate = await EstimateModel.findById("evidence-estimate").session(session).lean();
        await ensureCollaborativePreparationTask(estimate!, NOW, session);
        await ensureCollaborativePreparationTask(estimate!, new Date(NOW.getTime() + 60_000), session);
      });
    } finally { await session.endSession(); }
    return f;
  }
  const preparationSiteActor = { id: "preparation-site-manager", name: "Site Manager", email: "preparation-site@example.test", role: "site_manager" as const };
  const preparationAdminActor = { id: "preparation-super-admin", name: "Super Admin", email: "preparation-admin@example.test", role: "super_admin" as const };
  const executionAt = new Date(NOW.getTime() + 10 * 86_400_000);
  async function assignPreparationSite(f: Awaited<ReturnType<typeof fixture>>) {
    await UserModel.create({ _id: preparationAdminActor.id, name: preparationAdminActor.name, email: preparationAdminActor.email,
      emailNormalized: preparationAdminActor.email, role: "super_admin", active: true, passwordHash: "unused" });
    await UserModel.create({ _id: preparationSiteActor.id, name: preparationSiteActor.name, email: preparationSiteActor.email, emailNormalized: preparationSiteActor.email, passwordHash: "unused", role: preparationSiteActor.role, active: true, accountKind: "standard", version: 1, sessionVersion: 1, managerId: null, authorizedClientIds: [] });
    const site = await ProjectWorkflowTaskModel.findOne({ kind: "site_execution" }).lean();
    await f.workflow.overrideWorkerAssignment({ actor: preparationAdminActor, projectId: "evidence-project", taskId: String(site!._id), expectedVersion: 1, workerId: preparationSiteActor.id });
    return ProjectWorkflowTaskModel.findById(site!._id).lean();
  }
  async function recordFinalApprovalWithoutPayment() {
    const finalApproval = { reviewRoundId: "collaborative-final-round", estimateVersion: 7, approvedAt: executionAt.toISOString(), requirementsVersion: 0, designReviewRoundId: "evidence-round", designPlanVersion: 3, designScopeRevision: 1 };
    await EstimateModel.updateOne({ _id: "evidence-estimate" }, { $set: { designPlanStatus: "approved", designPlanVersion: 3, "estimation.finalApproval": finalApproval, "estimation.approvedDesignScopeRevision": 1, "estimation.editClosedAt": executionAt.toISOString() } });
    await EstimateClientReviewRoundModel.collection.insertOne({ _id: finalApproval.reviewRoundId, dedupeKey: "collaborative-final-round", sendGeneration: 2, estimateId: "evidence-estimate", projectId: "evidence-project", estimateVersion: 7, phase: "post", status: "approved", decision: "approve", decidedById: "evidence-client", decisionSource: "client_portal", decidedAt: executionAt, estimateSnapshot: { lineItems: [], subtotal: 0, gst: 0, total: 0, subtotalPaise: 0, gstPaise: 0, totalPaise: 0 } } as never);
    await DesignPlanReviewRoundModel.collection.updateOne({ _id: "evidence-round" }, { $set: { designPlanVersion: 3, status: "approved", decision: "approve", decidedAt: executionAt, decidedById: "evidence-client", decisionSource: "client_portal" } });
    await seedApprovedDesignSignoff("evidence-project", executionAt);
    await mongoose.connection.transaction(session => ensurePendingProjectFinanceBucket({ workflowVersion: 2, projectId: "evidence-project", estimateId: "evidence-estimate", estimateVersion: 7, estimateReviewRoundId: finalApproval.reviewRoundId, approvedSubtotalRupees: 0, approvedGstRupees: 0, approvedContractTotalRupees: 0, createdById: "evidence-client", occurredAt: executionAt }, session));
  }
  it("keeps early Site assignments outside execution queues and KPI after ten days", async () => {
    const f = await fixture(0);
    const site = await assignPreparationSite(f);
    expect(site).toMatchObject({ preparationOnly: true, designPlanVersion: 0, dueAt: null, plannedEffort: null, progress: 0, version: 2, assigneeUserId: preparationSiteActor.id });
    expect(await f.workflow.listOperationalTasks(preparationSiteActor)).toEqual([]);
    const assignments = await f.workflow.listProjectWorkflowTasks(preparationAdminActor, "evidence-project");
    expect(assignments.find(task => task.id === site!._id)).toMatchObject({ preparationOnly: true, assignedWorker: { id: preparationSiteActor.id } });
    const kpiTasks = await createMongoRepository().listWorkflowKpiTasksForPeriod([preparationSiteActor.id], NOW.toISOString(), executionAt.toISOString());
    expect(kpiTasks).toEqual([]);
  });
  it("activates the same Site task without payment with final design and stable replay dates", async () => {
    const f = await fixture(0);
    const before = await assignPreparationSite(f);
    await recordFinalApprovalWithoutPayment();
    await Promise.all(["first", "retry"].map(() => mongoose.connection.transaction(session => activateCollaborativeProjectWorkflow("evidence-project", "super-admin", executionAt, session))));
    const activated = await ProjectWorkflowTaskModel.findById(before!._id).lean();
    expect(activated).toMatchObject({ preparationOnly: false, designPlanVersion: 3, openedAt: executionAt, dueAt: new Date(executionAt.getTime() + 7 * 86_400_000), plannedEffort: 12, assigneeUserId: preparationSiteActor.id, version: 3, status: "open", progress: 0, createdAt: before!.createdAt });
    expect(await ProjectModel.findById("evidence-project").lean()).toMatchObject({ status: "active", actualStartAt: executionAt });
    expect((await f.workflow.listOperationalTasks(preparationSiteActor)).map(task => task.id)).toEqual([before!._id]);
    const kpiTasks = await createMongoRepository().listWorkflowKpiTasksForPeriod([preparationSiteActor.id], NOW.toISOString(), executionAt.toISOString());
    expect(kpiTasks).toHaveLength(1);
    expect(kpiTasks[0]).toMatchObject({ plannedStartAt: executionAt.toISOString(), currentDeadlineAt: new Date(executionAt.getTime() + 7 * 86_400_000).toISOString(), plannedEffort: 12 });
    await mongoose.connection.transaction(session => activateCollaborativeProjectWorkflow("evidence-project", "super-admin", new Date(executionAt.getTime() + 86_400_000), session));
    expect(await ProjectWorkflowTaskModel.findById(before!._id).lean()).toEqual(activated);
    await ProjectWorkflowTaskModel.updateOne({ _id: before!._id }, { $set: { preparationOnly: true, designPlanVersion: 99 } });
    expect(await ProjectWorkflowTaskModel.findById(before!._id).lean()).toMatchObject({ preparationOnly: false, designPlanVersion: 3 });
  });
  it("rejects malformed preparation timing without partially activating execution", async () => {
    const f = await fixture(0);
    const site = await assignPreparationSite(f);
    await recordFinalApprovalWithoutPayment();
    await ProjectWorkflowTaskModel.updateOne({ _id: site!._id }, { $set: { plannedEffort: 1 } });
    await expect(mongoose.connection.transaction(session => activateCollaborativeProjectWorkflow("evidence-project", "super-admin", executionAt, session))).rejects.toMatchObject({ code: "WORKFLOW_TASK_ACTIVATION_CONFLICT" });
    expect(await ProjectWorkflowTaskModel.findById(site!._id).lean()).toMatchObject({ preparationOnly: true, designPlanVersion: 0, version: 2, assigneeUserId: preparationSiteActor.id });
    expect(await ProjectModel.findById("evidence-project").lean()).toMatchObject({ status: "planning" });
  });
  async function quotationFixture(locked = true) {
    const f = await fixture();
    const prior = (await EstimateModel.findById("evidence-estimate").lean())!;
    const snapshot = { propertyType: null, bedroomCount: null, rooms: [], scopes: [], selectedMainBasketIds: [],
      selectedMainBasketClassifications: [], lineItems: [], subtotal: 0, gst: 0, total: 0,
      subtotalPaise: 0, gstPaise: 0, totalPaise: 0 };
    const sourceDigest = quotationSnapshotDigest(snapshot);
    const salesApproval = { actorId: "evidence-sales", estimateVersion: 1, pricedRevision: 1,
      sourceDigest, approvedAt: NOW.toISOString() };
    const estimation = { ...newQuotationLifecycle(), phase: "post", status: locked ? "client_approved" : "draft",
      preApproval: prior.estimation.preApproval, editClosedAt: locked ? NOW.toISOString() : null,
      pricedRevision: 2, designScopeRevision: 1, salesApproval,
      finalApproval: locked ? { reviewRoundId: "quotation-final", estimateVersion: 4, approvedAt: NOW.toISOString(),
        requirementsVersion: 0, designReviewRoundId: null, designPlanVersion: null, designScopeRevision: 1 } : null };
    await ProjectModel.updateOne({ _id: "evidence-project" }, { $set: { estimationWorkflowVersion: 3, primaryDesignerId: f.designer.id } });
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "collaborative-pre-round" } as never, { $set: {
      workflowVersion: 3, phase: "pre", requirementsVersion: 0, designScopeRevision: 1, pricedRevision: 1,
      sourceDigest, submittedById: "evidence-sales", estimateSnapshot: snapshot, decisionSource: "client_portal",
      decidedById: f.client.id, salesApproval
    } });
    if (locked) await EstimateClientReviewRoundModel.collection.insertOne({ _id: "quotation-final", dedupeKey: "quotation-final",
      estimateId: "evidence-estimate", leadId: "evidence-lead", projectId: "evidence-project", estimateVersion: 4,
      workflowVersion: 3, phase: "post", requirementsVersion: 0, designScopeRevision: 1, pricedRevision: 2,
      sourceDigest, submittedById: f.designer.id, estimateSnapshot: snapshot, sendGeneration: 2,
      recipientEmail: f.client.email, recipientEmailNormalized: f.client.email, pdfFilename: "quotation.pdf",
      pdfMimeType: "application/pdf", pdfByteSize: 1, pdfSha256: sha256Hex("quotation"), pdfStorageReference: "quotation/final.pdf",
      deliveryStatus: "sent", deliveryAttemptGeneration: 1, deliveryAttemptCount: 1, assignedAdminId: f.admin.id,
      status: "approved", decision: "approve", decisionSource: "client_portal", decisionNote: "Approved",
      decidedById: f.client.id, decidedAt: NOW, version: 2 } as never);
    await EstimateModel.updateOne({ _id: "evidence-estimate" }, { $set: { ...snapshot, estimation, version: 5,
      designPlanDesignerId: f.designer.id, designPlanAssignedAt: NOW } });
    await DesignPlanReviewRoundModel.collection.updateOne({ _id: "evidence-round" } as never, { $set: { estimateReviewRoundId: "quotation-final" } });
    return f;
  }
  it("offers Admin design review for the unchanged initial quotation and hides it after a material revision", async () => {
    const f = await quotationFixture(false);
    await EstimateModel.updateOne({ _id: "evidence-estimate" }, { $set: { "estimation.pricedRevision": 1 } });
    await DesignPlanReviewRoundModel.collection.updateOne({ _id: "evidence-round" } as never, {
      $set: { estimateReviewRoundId: "collaborative-pre-round" }
    });
    expect((await f.workflow.listDesignReviewTasks(f.admin, undefined, "evidence-project"))[0])
      .toMatchObject({ id: "evidence-round", canDecide: true });

    await EstimateModel.updateOne({ _id: "evidence-estimate" }, { $set: { "estimation.pricedRevision": 2 } });
    expect((await f.workflow.listDesignReviewTasks(f.admin, undefined, "evidence-project"))[0])
      .toMatchObject({ id: "evidence-round", canDecide: false });
  });
  it("permits actual design approval after a locked v3 quotation and records a separate procurement handoff", async () => {
    const f = await quotationFixture();
    await f.workflow.decideDesignReviewAsAdmin({ actor: f.admin, roundId: "evidence-round", expectedVersion: 1, decision: "approve", note: "Client proof", proof: f.proof });
    expect(await EstimateModel.findById("evidence-estimate").lean()).toMatchObject({ designPlanStatus: "approved", estimation: {
      editClosedAt: NOW.toISOString(), finalApproval: { reviewRoundId: "quotation-final", designReviewRoundId: null, designPlanVersion: null },
      designApproval: { reviewRoundId: "evidence-round", estimateReviewRoundId: "quotation-final", designScopeRevision: 1 } } });
    expect(await QuotationDesignHandoffModel.countDocuments({ estimateId: "evidence-estimate" })).toBe(0);
    expect(await ProjectModel.findById("evidence-project").lean()).toMatchObject({ status: "planning" });
    await UserModel.collection.insertOne({ _id: f.client.id, ...f.client, emailNormalized: f.client.email, active: true, deletedAt: null } as never);
    await signOffAsLinkedClient(f.workflow, f.client, "evidence-project");
    const signoff = await readDesignSignoff("evidence-project", undefined, f.designer);
    await f.workflow.signOffDesign(f.designer, "evidence-project", commandFromSignoff(signoff));
    expect(await QuotationDesignHandoffModel.countDocuments({ estimateId: "evidence-estimate" })).toBe(1);
    expect(await ProjectModel.findById("evidence-project").lean()).toMatchObject({ status: "active", actualStartAt: NOW });
    expect(await DesignWorkflowStateModel.findById("evidence-project").lean()).toBeNull();
    expect(await ProjectWorkflowTaskModel.countDocuments({ kind: "trade_execution" })).toBe(0);
  });
  it("blocks v3 operational approval before the second quote or after that quote is superseded", async () => {
    const f = await quotationFixture(false);
    await expect(f.workflow.decideDesignReviewAsAdmin({ actor: f.admin, roundId: "evidence-round", expectedVersion: 1, decision: "approve", note: "", proof: f.proof }))
      .rejects.toMatchObject({ code: "QUOTATION_APPROVAL_REQUIRED" });
    expect(await DesignPlanReviewRoundModel.findById("evidence-round").lean()).toMatchObject({ status: "pending" });
    expect(await QuotationDesignHandoffModel.countDocuments()).toBe(0);
  });
  it("pins design approval to scope and leaves execution and finance unopened", async () => {
    const f = await fixture();
    await f.workflow.decideDesignReviewAsAdmin({ actor: f.admin, roundId: "evidence-round", expectedVersion: 1, decision: "approve", note: "Client approved design", proof: f.proof });
    expect(await EstimateModel.findById("evidence-estimate").lean()).toMatchObject({ designPlanStatus: "approved", estimation: { approvedDesignScopeRevision: 1, designScopeRevision: 1, finalApproval: null } });
    const tasks = await ProjectWorkflowTaskModel.find().sort({ kind: 1 }).lean();
    expect(tasks.map(({ kind }) => kind)).toEqual(["finance", "procurement", "site_execution"]);
    expect(tasks.every(({ openedAt, progress }) => openedAt.getTime() === NOW.getTime() && progress === 0)).toBe(true);
    expect(await ProjectModel.findById("evidence-project").lean()).toMatchObject({ status: "planning" });
    expect(await DesignWorkflowStateModel.countDocuments()).toBe(0);
  });
  it("allows finance preparation while blocking site progress before final quotation and design approval", async () => {
    const f = await fixture();
    const finance = await ProjectWorkflowTaskModel.findOne({ kind: "finance" }).lean();
    const site = await ProjectWorkflowTaskModel.findOne({ kind: "site_execution" }).lean();
    const siteActor = { id: "planning-site-manager", name: "Project Manager", email: "site@example.test", role: "site_manager" as const };
    await UserModel.create(workerUser(siteActor.id, siteActor.name, "site_manager"));
    await ProjectModel.updateOne({ _id: "evidence-project" }, { $set: { programManagerId: siteActor.id } });
    await ProjectWorkflowTaskModel.updateOne({ _id: site!._id }, { $set: { assigneeUserId: siteActor.id } });
    await expect(f.workflow.updateOperationalTask(siteActor, String(site!._id), 1, 10)).rejects.toMatchObject({ code: "WORK_ORDER_NOT_READY" });
    expect(await ProjectWorkflowTaskModel.findById(site!._id).lean()).toMatchObject({ progress: 0, version: 1 });
    await f.workflow.updateOperationalTask(operationalActor("finance_head"), String(finance!._id), 1, 100);
    expect(await ProjectModel.findById("evidence-project").lean()).toMatchObject({ status: "planning" });
  });
  it("rejects design approval after a concurrent scope edit without changing drawings or review", async () => {
    const f = await fixture();
    await EstimateModel.updateOne({ _id: "evidence-estimate" }, { $set: { "estimation.designScopeRevision": 2 } });
    await expect(f.workflow.decideDesignReviewAsAdmin({ actor: f.admin, roundId: "evidence-round", expectedVersion: 1, decision: "approve", note: "", proof: f.proof })).rejects.toMatchObject({ code: "DESIGN_SCOPE_CHANGED" });
    expect(await DesignPlanReviewRoundModel.findById("evidence-round").lean()).toMatchObject({ status: "pending" });
    expect(await EstimateDesignRevisionModel.findById("evidence-revision").lean()).toMatchObject({ reviewStatus: "submitted" });
    expect(await DesignPlanResponseProofModel.countDocuments()).toBe(0);
  });
  it.each([2, 3] as const)("serializes v%s drawing approval behind a winning scope change without approving stale drawings", async workflowVersion => {
    const f = workflowVersion === 3 ? await quotationFixture() : await fixture();
    const initial = (await EstimateModel.findById("evidence-estimate").lean())!;
    const history = await EstimateClientReviewRoundModel.find({ estimateId: "evidence-estimate" }).sort({ _id: 1 }).lean();
    const round = await DesignPlanReviewRoundModel.findById("evidence-round").lean();
    const drawing = await EstimateDesignRevisionModel.findById("evidence-revision").lean();
    let paused = false;
    let release!: () => void;
    const resumed = new Promise<void>(resolve => { release = resolve; });
    const pauseFirstFence = (query: any) => {
      if (!paused) {
        const execute = query.exec.bind(query);
        query.exec = async () => { paused = true; await resumed; return execute(); };
      }
      return query;
    };
    const originalProjectFence = ProjectModel.findOneAndUpdate.bind(ProjectModel);
    const originalAuthorizationFence = AuthorizationCoordinationModel.updateOne.bind(AuthorizationCoordinationModel);
    // V3 unlock and approval serialize first on authorization, so the winning unlock must precede that write.
    const fenceSpy = workflowVersion === 3
      ? vi.spyOn(AuthorizationCoordinationModel, "updateOne").mockImplementation((filter: any, update: any, options: any) =>
          pauseFirstFence(originalAuthorizationFence(filter, update, options)))
      : vi.spyOn(ProjectModel, "findOneAndUpdate").mockImplementation((filter: any, update: any, options: any) =>
          pauseFirstFence(originalProjectFence(filter, update, options)));
    const approval = f.workflow.decideDesignReviewAsAdmin({ actor: f.admin, roundId: "evidence-round", expectedVersion: 1,
      decision: "approve", note: "Client approved the submitted drawings", proof: f.proof }).then(() => null, error => error);
    try {
      await vi.waitFor(() => expect(paused).toBe(true));
      if (workflowVersion === 3) {
        await createEstimateCollaborationService(createAuditService(createMongoRepository())).unlock(f.designer, "evidence-estimate", {
          expectedVersion: initial.version, reviewRoundId: "quotation-final", reason: "Client added another room",
          idempotencyKey: "scope-change-before-drawing-approval"
        });
      }
      // Scope writers and the approval command use the same project fence inside their transactions.
      await mongoose.connection.transaction(async session => {
        const current = (await EstimateModel.findById("evidence-estimate").session(session).lean())!;
        expect(current.estimation.editClosedAt).toBeNull();
        await fenceCollaborativeEstimate(current, session);
        const changed = await EstimateModel.updateOne({ _id: current._id, version: current.version, "estimation.designScopeRevision": 1 }, {
          $set: { rooms: [{ id: "added-study", label: "Study" }] },
          $inc: { version: 1, "estimation.designScopeRevision": 1, ...(workflowVersion === 3 ? { "estimation.pricedRevision": 1 } : {}) }
        }, { session, runValidators: true });
        expect(changed.modifiedCount).toBe(1);
      });
      release();
      expect(await approval).toMatchObject({ code: workflowVersion === 3 ? "QUOTATION_APPROVAL_REQUIRED" : "DESIGN_SCOPE_CHANGED" });
    } finally { release(); await approval; fenceSpy.mockRestore(); }
    expect(await EstimateModel.findById("evidence-estimate").lean()).toMatchObject({
      designPlanStatus: "ready_for_client", rooms: [{ id: "added-study", label: "Study" }],
      estimation: { designScopeRevision: 2, approvedDesignScopeRevision: null, finalApproval: initial.estimation.finalApproval }
    });
    expect(await EstimateClientReviewRoundModel.find({ estimateId: "evidence-estimate" }).sort({ _id: 1 }).lean()).toEqual(history);
    expect(await DesignPlanReviewRoundModel.findById("evidence-round").lean()).toEqual(round);
    expect(await EstimateDesignRevisionModel.findById("evidence-revision").lean()).toEqual(drawing);
    expect(await DesignPlanResponseProofModel.countDocuments()).toBe(0);
    expect(await QuotationDesignHandoffModel.countDocuments()).toBe(0);
    expect(await ProjectWorkflowTaskModel.countDocuments({ kind: "trade_execution" })).toBe(0);
  });
  it("reopens changed scope while preserving approved history and blocks reconciliation after final closure", async () => {
    const f = await fixture();
    await f.workflow.decideDesignReviewAsAdmin({ actor: f.admin, roundId: "evidence-round", expectedVersion: 1, decision: "approve", note: "", proof: f.proof });
    await EstimateModel.updateOne({ _id: "evidence-estimate" }, { $set: { "estimation.designScopeRevision": 2 } });
    await f.workflow.reconcileDesignScope(f.designer, "evidence-project", 1, 2);
    expect(await EstimateModel.findById("evidence-estimate").lean()).toMatchObject({ designPlanStatus: "changes_requested", designFrozenAt: null, estimation: { approvedDesignScopeRevision: 1 } });
    expect(await DesignPlanReviewRoundModel.findById("evidence-round").lean()).toMatchObject({ status: "approved", designScopeRevision: 1 });
    expect(await EstimateDesignRevisionModel.findById("evidence-revision").lean()).toMatchObject({ reviewStatus: "approved" });
    await EstimateModel.updateOne({ _id: "evidence-estimate" }, { $set: { "estimation.editClosedAt": NOW.toISOString() } });
    await expect(f.workflow.reconcileDesignScope(f.designer, "evidence-project", 1, 2)).rejects.toMatchObject({ code: "ESTIMATE_EDIT_WINDOW_CLOSED" });
  });
});

function commandFromSignoff(view: Awaited<ReturnType<typeof readDesignSignoff>>) {
  if (!view.source) throw new Error(`Missing approved source: ${view.blockers.map(blocker => blocker.code).join(", ")}`);
  return { expectedReviewRoundId: view.source.reviewRoundId, expectedDesignPlanVersion: view.source.designPlanVersion,
    expectedDesignLifecycleVersion: view.source.designLifecycleVersion, expectedSourceDigest: view.source.sourceDigest,
    expectedAssignmentDigest: view.source.assignmentDigest, confirmation: true as const, note: null,
    idempotencyKey: `workflow-signoff-${view.projectId}` };
}

async function signOffAsLinkedClient(workflow: ReturnType<typeof createProjectWorkflowService>, actor: Parameters<typeof workflow.readClientDesignSignoff>[0], projectId: string) {
  const { source } = await workflow.readClientDesignSignoff(actor, projectId);
  if (!source) throw new Error("Missing Client-approved design.");
  await seedClientSignoffEvidence(projectId, actor.id, source);
  await workflow.signOffClientDesign(actor, projectId, {
    expectedReviewRoundId: source.reviewRoundId, expectedDesignPlanVersion: source.designPlanVersion,
    expectedDesignLifecycleVersion: source.designLifecycleVersion, expectedSourceDigest: source.sourceDigest,
    confirmation: true, idempotencyKey: `client-signoff-${projectId}`
  });
}
