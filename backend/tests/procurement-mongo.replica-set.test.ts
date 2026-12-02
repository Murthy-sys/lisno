import { LeadModel } from "../src/models/Lead.js";
import { createHash } from "node:crypto";
import { newEstimationLifecycle } from "../src/domain/estimation-lifecycle.js";
import { EstimatePreparationSnapshotModel } from "../src/models/EstimatePreparationSnapshot.js";
import { Readable } from "node:stream";

import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { seedApprovedDesignSignoff } from "./fixtures/design-signoff.js";
import { DesignPlanSignoffModel } from "../src/models/DesignPlanSignoff.js";
import { DesignPlanReviewRoundModel } from "../src/models/DesignPlanReviewRound.js";
import { DesignWorkflowStateModel } from "../src/models/DesignWorkflowState.js";

import { AuditEventModel } from "../src/models/AuditEvent.js";
import { EstimateClientReviewRoundModel } from "../src/models/EstimateClientReviewRound.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { FinanceEntryDocumentModel } from "../src/models/FinanceEntryDocument.js";
import { FinanceLedgerEntryModel } from "../src/models/FinanceLedgerEntry.js";
import { ProjectFinanceBucketModel } from "../src/models/ProjectFinanceBucket.js";
import { ProjectModel } from "../src/models/Project.js";
import { ProjectPurchaseOrderModel } from "../src/models/ProjectPurchaseOrder.js";
import { ProjectPurchaseOrderRevisionModel } from "../src/models/ProjectPurchaseOrderRevision.js";
import { ProjectWorkflowTaskModel } from "../src/models/ProjectWorkflowTask.js";
import { ProcurementBasketAwardModel, ProcurementBasketAwardRevisionModel } from "../src/models/ProcurementBasketTender.js";
import { ProcurementReceiptCleanupJobModel } from "../src/models/ProcurementReceiptCleanupJob.js";
import { ProcurementReceiptReconciliationJobModel } from "../src/models/ProcurementReceiptReconciliationJob.js";
import { UserModel } from "../src/models/User.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createAuditService } from "../src/services/audit.service.js";
import {
  createProcurementService, readProcurementDashboardApprovalRounds, readProcurementDashboardPortfolioReport, procurementDashboardProjection,
  procurementItemSourceSnapshot,
  runProcurementReceiptCleanupJobs,
  runProcurementReceiptReconciliationJobs
} from "../src/services/procurement.service.js";
import { createProjectFinanceService, syncCollaborativeFinanceBaseline } from "../src/services/project-finance.service.js";
import type { FileStorage, SaveFileInput } from "../src/storage/storage.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

const NOW = new Date("2026-08-26T09:00:00.000Z");
const PROJECT_ID = "procurement-project";
const ESTIMATE_ID = "procurement-estimate";
const ROUND_ID = "procurement-estimate-round";
const PROCUREMENT_ID = "procurement-user";
const SUPER_ADMIN_ID = "procurement-super-admin";
const OTHER_PROCUREMENT_ID = "other-procurement-user";
const CARPENTRY_LINE_ID = `legacy-estimate-line:${ESTIMATE_ID}:1:0`;
const ELECTRICAL_LINE_ID = `legacy-estimate-line:${ESTIMATE_ID}:1:1`;
const RECEIPT = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);

let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;

beforeAll(async () => {
  replica = await startMongoReplicaSet("procurement-tests");
  await Promise.all([
    AuditEventModel.syncIndexes(),
    EstimateClientReviewRoundModel.syncIndexes(),
    EstimateModel.syncIndexes(),
    FinanceEntryDocumentModel.syncIndexes(),
    FinanceLedgerEntryModel.syncIndexes(),
    ProjectFinanceBucketModel.syncIndexes(),
    ProjectModel.syncIndexes(),
    ProjectWorkflowTaskModel.syncIndexes(),
    ProcurementReceiptCleanupJobModel.syncIndexes(),
    ProcurementReceiptReconciliationJobModel.syncIndexes(),
    UserModel.syncIndexes()
  ]);
}, 120_000);

beforeEach(async () => {
  await replica.clear();
  await createFixture();
  await seedApprovedDesignSignoff(PROJECT_ID, NOW);
});

afterAll(async () => {
  await replica.stop();
});

describe("Procurement approved-item workspace and receipt ledger", () => {
  it("preserves saved expenses and exact receipt replay while signoff blocks new expense storage", async () => {
    const storage = new MemoryStorage(); const service = procurementService(storage);
    const first = await service.postExpense(procurementActor(), PROJECT_ID, expenseInput(), receiptUpload());
    const before = await FinanceLedgerEntryModel.find({ projectId: PROJECT_ID }).lean();
    await DesignPlanSignoffModel.deleteMany({ projectId: PROJECT_ID });
    expect((await service.listProjects(procurementActor()))[0]?.designSignoff).toMatchObject({ procurementAllowed: false });
    const replay = await service.postExpense(procurementActor(), PROJECT_ID, expenseInput(), receiptUpload());
    expect(replay).toMatchObject({ replayed: true, entry: { id: first.entry.id } });
    await expect(service.postExpense(procurementActor(), PROJECT_ID, expenseInput({ idempotencyKey: "unsigned-new-expense" }), receiptUpload()))
      .rejects.toMatchObject({ code: "CLIENT_DESIGN_SIGNOFF_REQUIRED" });
    expect(storage.files.size).toBe(1);
    expect(storage.deleted).toHaveLength(0);
    expect(await FinanceLedgerEntryModel.find({ projectId: PROJECT_ID }).lean()).toEqual(before);
  });
  it("adds live Project ID metadata without rewriting the approved procurement source", async () => {
    await LeadModel.collection.insertOne({ _id: "procurement-lead", projectId: PROJECT_ID, projectNumber: "Lisno000012" });
    const before = await EstimateClientReviewRoundModel.findById(ROUND_ID).lean();
    const service = procurementService(new MemoryStorage());
    expect(await service.listProjects(procurementActor())).toMatchObject([{ projectId: PROJECT_ID, projectNumber: "Lisno000012" }]);
    expect(await EstimateClientReviewRoundModel.findById(ROUND_ID).lean()).toEqual(before);
    await LeadModel.collection.deleteOne({ _id: "procurement-lead" });
    expect(await service.listProjects(procurementActor())).toMatchObject([{ projectNumber: null }]);
  });

  it("reads immutable pre-approval preparation while design and payment are pending, and blocks spending", async () => {
    await collaborativePreparationFixture();
    const storage = new MemoryStorage();
    const service = procurementService(storage);
    const projects = await service.listProjects(procurementActor());
    expect(projects).toHaveLength(1);
    expect(projects[0]).toMatchObject({ preparationSource: { kind: "approved_pre", sourceSnapshotId: ROUND_ID },
      issueReadiness: { required: true, canIssue: false } });
    const source = await mongoose.connection.transaction(session => procurementItemSourceSnapshot(PROJECT_ID, session));
    expect(source).toMatchObject({ estimateVersion: 1, designPlanVersion: 0, designPlanApprovedAt: null,
      preparationSource: { kind: "approved_pre" } });
    await expect(mongoose.connection.transaction(session => procurementItemSourceSnapshot(PROJECT_ID, session, true)))
      .rejects.toMatchObject({ status: 409 });
    await expect(service.postExpense(procurementActor(), PROJECT_ID, expenseInput(), receiptUpload()))
      .rejects.toMatchObject({ status: 409 });
    expect(await FinanceLedgerEntryModel.countDocuments()).toBe(0);
    expect(storage.files.size).toBe(0);
  });

  it("keeps pre-approval dashboard detail and portfolio aligned across later working versions", async () => {
    await collaborativePreparationFixture();
    await LeadModel.collection.insertOne({ _id: "procurement-lead", projectId: PROJECT_ID });
    const rounds = await readProcurementDashboardApprovalRounds([ESTIMATE_ID]);
    expect(rounds.get(ESTIMATE_ID)?.[0]).toMatchObject({ id: ROUND_ID, estimateVersion: 1 });
    const [project, estimate, task, bucket] = await Promise.all([
      ProjectModel.findById(PROJECT_ID).lean(), EstimateModel.findById(ESTIMATE_ID).lean(),
      ProjectWorkflowTaskModel.findById("procurement-task").lean(), ProjectFinanceBucketModel.findOne({ projectId: PROJECT_ID }).lean()
    ]);
    const detail = procurementDashboardProjection({ project: project!, estimate: estimate!, approvedRounds: rounds.get(ESTIMATE_ID)!,
      task, bucket, entries: [] });
    const portfolio = await readProcurementDashboardPortfolioReport();
    expect(detail).toMatchObject({ estimateVersion: 1, designPlanVersion: 0, approvedAmountPaise: 250_000, postedSpendPaise: 0 });
    expect(portfolio).toMatchObject({ eligibleProjects: 1, trackedProjects: 1, approvedAmountPaise: detail.approvedAmountPaise,
      postedSpendPaise: 0, variancePaise: detail.variancePaise });
  });

  it("uses only an explicit frozen post release until final approval replaces the preparation source", async () => {
    await collaborativePreparationFixture();
    const before = await EstimateClientReviewRoundModel.findById(ROUND_ID).lean();
    const snapshot = { ...before!.estimateSnapshot, lineItems: before!.estimateSnapshot.lineItems.map((line: any, index: number) => ({ ...line,
      id: `stable-${index}`, amount: line.amount * 2 })), subtotal: 20_000, gst: 3_600, total: 23_600 };
    await EstimatePreparationSnapshotModel.create({ _id: "released-source", projectId: PROJECT_ID,
      estimateId: ESTIMATE_ID, estimateVersion: 4, requirementsVersion: 0, designScopeRevision: 1,
      phase: "post", sourceDigest: createHash("sha256").update(JSON.stringify(snapshot)).digest("hex"), snapshot,
      releasedById: SUPER_ADMIN_ID, releasedAt: NOW });
    await EstimateModel.updateOne({ _id: ESTIMATE_ID }, { $set: { version: 5,
      "estimation.preparationSnapshotId": "released-source", subtotal: 999_999, total: 999_999 } });
    const released = await mongoose.connection.transaction(session => procurementItemSourceSnapshot(PROJECT_ID, session));
    expect(released).toMatchObject({ estimateVersion: 4, estimateReviewRoundId: null, subtotalPaise: 2_000_000,
      preparationSource: { kind: "released_post", sourceSnapshotId: "released-source" } });
    const finalRef = { reviewRoundId: "final-round", estimateVersion: 6, approvedAt: NOW.toISOString(), requirementsVersion: 0,
      designReviewRoundId: "design-final", designPlanVersion: 1, designScopeRevision: 1 };
    await EstimateClientReviewRoundModel.collection.insertOne({ ...before!, _id: "final-round", phase: "post", projectId: PROJECT_ID,
      estimateVersion: 6, sendGeneration: 2, dedupeKey: "f".repeat(64), estimateSnapshot: snapshot });
    await EstimateModel.updateOne({ _id: ESTIMATE_ID }, { $set: { version: 7,
      "estimation.finalApproval": finalRef, "estimation.status": "client_approved", "estimation.editClosedAt": NOW,
      designPlanStatus: "approved", designPlanVersion: 1, designPlanApprovedAt: NOW, designPlanApprovedById: SUPER_ADMIN_ID } });
    const final = await mongoose.connection.transaction(session => procurementItemSourceSnapshot(PROJECT_ID, session));
    expect(final).toMatchObject({ estimateVersion: 6, estimateReviewRoundId: "final-round", designPlanVersion: 1,
      preparationSource: { kind: "approved_final", sourceSnapshotId: "final-round" } });
    expect((await EstimateClientReviewRoundModel.findById(ROUND_ID).lean())!.estimateSnapshot).toEqual(before!.estimateSnapshot);
    await mongoose.connection.transaction(session => syncCollaborativeFinanceBaseline(ESTIMATE_ID, session));
    const listed = await procurementService(new MemoryStorage()).listProjects(procurementActor());
    expect(listed[0]).toMatchObject({ preparationSource: { kind: "approved_final" }, issueReadiness: { canIssue: false } });
    const [project, estimate, task, bucket, rounds] = await Promise.all([
      ProjectModel.findById(PROJECT_ID).lean(), EstimateModel.findById(ESTIMATE_ID).lean(),
      ProjectWorkflowTaskModel.findById("procurement-task").lean(), ProjectFinanceBucketModel.findOne({ projectId: PROJECT_ID }).lean(),
      readProcurementDashboardApprovalRounds([ESTIMATE_ID])
    ]);
    expect(bucket).toMatchObject({ status: "pending_design", designPlanVersion: 0, directSpendPaise: 0 });
    const dashboard = procurementDashboardProjection({ project: project!, estimate: estimate!, task, bucket,
      approvedRounds: rounds.get(ESTIMATE_ID)!, entries: [] });
    expect(dashboard.estimateVersion).toBe(6);
    await LeadModel.collection.insertOne({ _id: "procurement-lead", projectId: PROJECT_ID });
    const portfolio = await readProcurementDashboardPortfolioReport();
    expect(portfolio).toMatchObject({ trackedProjects: 1, approvedAmountPaise: dashboard.approvedAmountPaise });
  });

  it("reads each current client and signoff from the same project with bounded reads and no writes", async () => {
    await createGalleryPeerFixture();
    const storage = new MemoryStorage();
    const service = procurementService(storage);
    await service.postExpense(procurementActor(), PROJECT_ID, expenseInput(), receiptUpload());
    await service.postExpense(procurementActor(), "gallery-peer-project", expenseInput({
      sourceLineItemKey: "legacy-estimate-line:gallery-peer-estimate:1:0",
      amountPaise: 30_000,
      idempotencyKey: "gallery-peer-expense"
    }), receiptUpload());
    await ProjectModel.collection.updateOne({ _id: PROJECT_ID }, {
      $set: { clientName: "  First saved client  " }
    });

    const calls: { collection: string; method: string; query: unknown }[] = [];
    const previousDebug = mongoose.get("debug");
    mongoose.set("debug", (collection: string, method: string, query: unknown) => {
      calls.push({ collection, method, query });
    });
    let projects;
    try {
      projects = await service.listProjects(procurementActor());
    } finally {
      mongoose.set("debug", previousDebug);
    }

    expect(projects).toHaveLength(2);
    const first = projects.find(project => project.projectId === PROJECT_ID)!;
    const peer = projects.find(project => project.projectId === "gallery-peer-project")!;
    expect(first).toMatchObject({ clientName: "First saved client", estimateId: ESTIMATE_ID });
    expect(peer).toMatchObject({ clientName: "Second saved client", estimateId: "gallery-peer-estimate" });
    expect(first.sections.map(section => [section.estimatedAmountPaise, section.actualSpendPaise]))
      .toEqual([[200_000, 125_000], [50_000, 0]]);
    expect(peer.sections.map(section => [section.estimatedAmountPaise, section.actualSpendPaise]))
      .toEqual([[110_000, 30_000], [22_500, 0]]);
    expect(first).not.toHaveProperty("clientEmail");
    expect(peer).not.toHaveProperty("clientEmail");

    const counts = calls.reduce<Record<string, number>>((totals, call) => {
      const key = `${call.collection}.${call.method}`;
      totals[key] = (totals[key] ?? 0) + 1;
      return totals;
    }, {});
    expect(counts).toEqual({
      [`${LeadModel.collection.name}.find`]: 1,
      [`${UserModel.collection.name}.findOne`]: 3,
      [`${EstimateModel.collection.name}.find`]: 3,
      [`${ProjectWorkflowTaskModel.collection.name}.find`]: 1,
      [`${ProjectModel.collection.name}.findOne`]: 4,
      [`${DesignPlanReviewRoundModel.collection.name}.findOne`]: 2,
      [`${DesignPlanSignoffModel.collection.name}.findOne`]: 2,
      [`${DesignWorkflowStateModel.collection.name}.findOne`]: 2,
      [`${EstimateClientReviewRoundModel.collection.name}.find`]: 2,
      [`${ProjectFinanceBucketModel.collection.name}.findOne`]: 2,
      [`${FinanceLedgerEntryModel.collection.name}.find`]: 2,
      [`${FinanceEntryDocumentModel.collection.name}.find`]: 2
    });
    expect(calls.filter(call => call.collection === ProjectModel.collection.name).map(call => call.query))
      .toEqual(expect.arrayContaining([{ _id: PROJECT_ID }, { _id: "gallery-peer-project" }]));
    expect(storage.files.size).toBe(2);
  });

  it.each([
    ["missing", undefined],
    ["null", null],
    ["empty", ""],
    ["whitespace", " \t\n "]
  ])("returns null for a %s legacy client name without using the approved snapshot's client", async (_label, clientName) => {
    await ProjectModel.collection.updateOne({ _id: PROJECT_ID }, clientName === undefined
      ? { $unset: { clientName: "" } }
      : { $set: { clientName } });
    const projects = await procurementService(new MemoryStorage()).listProjects(procurementActor());
    expect(projects[0]).toMatchObject({ projectId: PROJECT_ID, clientName: null });
  });

  it("updates displayed client metadata without changing approved source or financial values", async () => {
    const service = procurementService(new MemoryStorage());
    const before = await service.listProjects(procurementActor());
    const sourceBefore = await mongoose.connection.transaction(session =>
      procurementItemSourceSnapshot(PROJECT_ID, session));
    await ProjectModel.updateOne({ _id: PROJECT_ID }, { $set: { clientName: "Updated saved client" } });
    const after = await service.listProjects(procurementActor());
    const sourceAfter = await mongoose.connection.transaction(session =>
      procurementItemSourceSnapshot(PROJECT_ID, session));

    expect(before[0]?.clientName).toBe("Client");
    expect(after).toEqual([{ ...before[0], clientName: "Updated saved client" }]);
    expect(sourceAfter).toEqual(sourceBefore);
    expect(await FinanceLedgerEntryModel.countDocuments()).toBe(0);
    expect(await AuditEventModel.countDocuments()).toBe(0);
  });

  it("denies a non-Procurement actor before reading project client metadata", async () => {
    const projectRead = vi.spyOn(ProjectModel, "findById");
    try {
      await expect(procurementService(new MemoryStorage()).listProjects(superAdminActor()))
        .rejects.toMatchObject({ status: 403 });
      expect(projectRead).not.toHaveBeenCalled();
    } finally {
      projectRead.mockRestore();
    }
  });

  it.each([
    { label: "legacy exact paise", subtotalPaise: 16_249, gstPaise: 2_925, totalPaise: 19_174, roundOffPaise: undefined },
    { label: "rounded up", subtotalPaise: 16_249, gstPaise: 2_925, totalPaise: 19_200, roundOffPaise: 26 },
    { label: "rounded down", subtotalPaise: 16_200, gstPaise: 2_916, totalPaise: 19_100, roundOffPaise: -16 }
  ])("uses the immutable $label baseline for existing and late-opened finance buckets", async ({ subtotalPaise, gstPaise, totalPaise, roundOffPaise }) => {
    const targetProfitPaise = Math.round(subtotalPaise / 5);
    const costBudgetPaise = subtotalPaise - targetProfitPaise;
    const approvedAdjustment = roundOffPaise === undefined ? {} : { approvedRoundOffPaise: roundOffPaise };
    const configuredLine = {
      id: "configured-line", source: "configuration", itemType: "temporary", catalogueId: "line-lower",
      roomId: "living-room", roomName: "Living Room",
      mainBasketId: "basket-lower", mainBasketName: "Approved basket",
      subBasketId: null, subBasketName: null,
      mainLineId: "line-lower", mainLineName: "Approved console",
      revisionId: "revision-lower", uomId: "square-foot", uomName: "Square foot",
      specification: null, unit: "sqft", quantity: 1, included: true,
      ratePaise: subtotalPaise, amountPaise: subtotalPaise, rate: subtotalPaise / 100, amount: subtotalPaise / 100
    };
    const approvedMoney = {
      subtotal: subtotalPaise / 100, gst: gstPaise / 100, total: totalPaise / 100,
      subtotalPaise, gstPaise, totalPaise,
      ...(roundOffPaise === undefined ? {} : { roundOffPaise })
    };
    await Promise.all([
      EstimateClientReviewRoundModel.collection.updateOne({ _id: ROUND_ID }, {
        $set: { "estimateSnapshot.lineItems": [configuredLine],
          ...Object.fromEntries(Object.entries(approvedMoney).map(([key, value]) => [`estimateSnapshot.${key}`, value])) }
      }),
      EstimateModel.collection.updateOne({ _id: ESTIMATE_ID }, {
        $set: { lineItems: [{ ...configuredLine, mainBasketName: "Later renamed basket" }], ...approvedMoney }
      }),
      ProjectFinanceBucketModel.collection.updateOne({ projectId: PROJECT_ID }, {
        $set: { approvedSubtotalPaise: subtotalPaise, approvedGstPaise: gstPaise,
          approvedContractTotalPaise: totalPaise, ...approvedAdjustment, targetProfitPaise, costBudgetPaise }
      })
    ]);
    const storage = new MemoryStorage();
    const service = procurementService(storage);
    const [project] = await service.listProjects(procurementActor());
    expect(project?.sections).toEqual([expect.objectContaining({
      id: "basket-lower", label: "Approved basket", estimatedAmountPaise: subtotalPaise,
      items: [expect.objectContaining({ key: "configured-line", itemType: "temporary",
        mainBasketName: "Approved basket", subBasketId: null, subBasketName: null,
        specification: "Approved basket · Approved console" })]
    })]);

    await ProjectFinanceBucketModel.deleteOne({ projectId: PROJECT_ID });
    const posted = await service.postExpense(procurementActor(), PROJECT_ID,
      expenseInput({ sourceLineItemKey: "configured-line", amountPaise: 1_000,
        idempotencyKey: "fractional-approved-expense" }), receiptUpload());
    expect(posted).toMatchObject({ replayed: false,
      entry: { sourceSectionId: "basket-lower", sourceLineItemKey: "configured-line", amountPaise: 1_000 },
      bucket: { approvedSubtotalPaise: subtotalPaise, approvedGstPaise: gstPaise,
        approvedContractTotalPaise: totalPaise, ...approvedAdjustment, costBudgetPaise, directSpendPaise: 1_000 }
    });
    await expect(ProjectFinanceBucketModel.findOne({ projectId: PROJECT_ID }).lean())
      .resolves.toMatchObject({ approvedSubtotalPaise: subtotalPaise, approvedGstPaise: gstPaise,
        approvedContractTotalPaise: totalPaise, ...approvedAdjustment, costBudgetPaise });
  });

  it("groups only included immutable approved-snapshot items by section", async () => {
    const storage = new MemoryStorage();
    const service = procurementService(storage);

    const projects = await service.listProjects(procurementActor());

    expect(projects).toEqual([expect.objectContaining({
      taskId: "procurement-task",
      taskVersion: 1,
      taskStatus: "open",
      taskProgress: 0,
      projectId: PROJECT_ID,
      projectName: "Procurement Residence",
      clientName: "Client",
      estimateId: ESTIMATE_ID,
      estimateVersion: 1,
      sections: [
        expect.objectContaining({
          id: "CA",
          label: "Carpentry",
          estimatedAmountPaise: 200_000,
          actualSpendPaise: 0,
          items: [expect.objectContaining({
            key: CARPENTRY_LINE_ID,
            catalogueId: "CA01",
            roomName: "Living Room",
            estimatedAmountPaise: 200_000,
            actualSpendPaise: 0,
            expenses: []
          })]
        }),
        expect.objectContaining({
          id: "EL",
          label: "Electrical",
          estimatedAmountPaise: 50_000,
          items: [expect.objectContaining({ key: ELECTRICAL_LINE_ID })]
        })
      ]
    })]);
    expect(JSON.stringify(projects)).not.toContain("PA01");
  });

  it("atomically records one paise-accurate expense, receipt, bucket update, and sanitized audit event", async () => {
    const storage = new MemoryStorage();
    const service = procurementService(storage);
    const expense = expenseInput();

    const posted = await service.postExpense(
      procurementActor(),
      PROJECT_ID,
      expense,
      receiptUpload()
    );

    expect(posted).toMatchObject({
      replayed: false,
      entry: {
        projectId: PROJECT_ID,
        type: "direct_spend",
        expenseClass: "procurement",
        amountPaise: 125_000,
        sourceSectionId: "CA",
        sourceLineItemKey: CARPENTRY_LINE_ID,
        sourceSectionLabel: "Carpentry",
        sourceLineItemLabel: "Plywood and laminate · Living Room",
        supportingDocument: {
          originalFilename: "carpentry-receipt.jpg",
          mimeType: "image/jpeg",
          sizeBytes: RECEIPT.length
        }
      },
      bucket: {
        procurementCostPaise: 125_000,
        directSpendPaise: 125_000,
        recordedCostPaise: 125_000,
        remainingBudgetPaise: 675_000
      }
    });
    expect(await FinanceLedgerEntryModel.countDocuments({ projectId: PROJECT_ID })).toBe(1);
    expect(await FinanceEntryDocumentModel.countDocuments({ projectId: PROJECT_ID })).toBe(1);
    await expect(ProcurementReceiptReconciliationJobModel.findOne()
      .select("+leaseToken")
      .lean()).resolves.toMatchObject({
        status: "committed",
        cleanupStatus: null,
        attempts: 0,
        leaseToken: null,
        leaseExpiresAt: null
      });
    await expect(ProjectFinanceBucketModel.findOne({ projectId: PROJECT_ID }).lean())
      .resolves.toMatchObject({ directSpendPaise: 125_000, version: 2 });
    const audit = await AuditEventModel.findOne({
      action: "procurement_expense_recorded"
    }).lean();
    expect(audit).toMatchObject({
      actorId: PROCUREMENT_ID,
      entityId: posted.entry.id,
      newValues: {
        projectId: PROJECT_ID,
        sourceSectionId: "CA",
        sourceLineItemKey: CARPENTRY_LINE_ID,
        supportingDocumentMimeType: "image/jpeg",
        supportingDocumentSize: RECEIPT.length
      }
    });
    expect(JSON.stringify(audit)).not.toContain("125000");
    expect(JSON.stringify(audit)).not.toContain("carpentry-receipt.jpg");
    expect(JSON.stringify(audit)).not.toContain("stored-receipt");

    const workspace = await service.listProjects(procurementActor());
    expect(workspace[0]!.sections[0]).toMatchObject({
      id: "CA",
      actualSpendPaise: 125_000,
      items: [expect.objectContaining({
        actualSpendPaise: 125_000,
        expenses: [expect.objectContaining({ id: posted.entry.id })]
      })]
    });
    const procurementDownload = await service.readEntryDocument(
      procurementActor(),
      PROJECT_ID,
      posted.entry.id
    );
    expect(procurementDownload.bytes).toEqual(RECEIPT);

    const finance = createProjectFinanceService({
      now: () => NOW,
      storage
    });
    const entries = await finance.listEntries(
      superAdminActor(),
      PROJECT_ID,
      { limit: 20, offset: 0 }
    );
    expect(entries.items).toEqual([
      expect.objectContaining({
        id: posted.entry.id,
        /*
         * The ledger keeps the opaque approved-line key for reconciliation,
         * but resolves it to approved names so no client has to show an id.
         */
        sourceLineItemKey: CARPENTRY_LINE_ID,
        sourceSectionLabel: "Carpentry",
        sourceLineItemLabel: "Plywood and laminate · Living Room",
        supportingDocument: expect.objectContaining({
          originalFilename: "carpentry-receipt.jpg"
        })
      })
    ]);
    await expect(finance.readEntryDocument(
      superAdminActor(),
      PROJECT_ID,
      posted.entry.id
    )).resolves.toMatchObject({ bytes: RECEIPT });
  });

  it("links recorded cost to an issued tender order and milestone without counting a replay twice", async () => {
    await seedIssuedTenderOrder();
    const storage = new MemoryStorage();
    const service = procurementService(storage);
    const linked = {
      ...expenseInput(),
      purchaseOrderId: "purchase-order-linked",
      paymentMilestoneId: "advance"
    };

    const posted = await service.postExpense(procurementActor(), PROJECT_ID, linked, receiptUpload());
    expect(posted).toMatchObject({ replayed: false, entry: {
      purchaseOrderId: linked.purchaseOrderId,
      paymentMilestoneId: linked.paymentMilestoneId,
      amountPaise: 125_000
    }, bucket: { directSpendPaise: 125_000, recordedCostPaise: 125_000 } });
    expect(await FinanceLedgerEntryModel.findById(posted.entry.id).lean()).toMatchObject({
      purchaseOrderId: linked.purchaseOrderId,
      paymentMilestoneId: linked.paymentMilestoneId
    });
    const replay = await service.postExpense(procurementActor(), PROJECT_ID, linked, receiptUpload());
    expect(replay).toMatchObject({ replayed: true, entry: { id: posted.entry.id,
      purchaseOrderId: linked.purchaseOrderId, paymentMilestoneId: linked.paymentMilestoneId } });
    expect(await FinanceLedgerEntryModel.countDocuments({ projectId: PROJECT_ID })).toBe(1);
    expect(await ProjectFinanceBucketModel.findOne({ projectId: PROJECT_ID }).lean())
      .toMatchObject({ directSpendPaise: 125_000 });
    const finance = createProjectFinanceService({ now: () => NOW, storage });
    expect((await finance.listEntries(superAdminActor(), PROJECT_ID, { limit: 20, offset: 0 })).items[0])
      .toMatchObject({ id: posted.entry.id, purchaseOrderId: linked.purchaseOrderId,
        paymentMilestoneId: linked.paymentMilestoneId });
    expect((await service.listProjects(procurementActor()))[0]?.sections[0]?.items[0]?.expenses[0])
      .toMatchObject({ id: posted.entry.id, purchaseOrderId: linked.purchaseOrderId });

    await expect(service.postExpense(procurementActor(), PROJECT_ID,
      { ...linked, paymentMilestoneId: "mobilisation" }, receiptUpload()))
      .rejects.toMatchObject({ code: "FINANCE_ENTRY_IDEMPOTENCY_CONFLICT" });
    await expect(service.postExpense(procurementActor(), PROJECT_ID,
      { ...linked, purchaseOrderId: null }, receiptUpload()))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(await FinanceLedgerEntryModel.countDocuments({ projectId: PROJECT_ID })).toBe(1);
  });

  it("rejects cross-project, wrong-line, and absent-milestone order links before ledger posting", async () => {
    await seedIssuedTenderOrder();
    const storage = new MemoryStorage();
    const service = procurementService(storage);
    const linked = { ...expenseInput(), purchaseOrderId: "purchase-order-linked",
      paymentMilestoneId: "advance" };
    const invalid = [
      { ...linked, purchaseOrderId: "purchase-order-other", idempotencyKey: "expense-cross-project" },
      { ...linked, purchaseOrderId: "purchase-order-manual", idempotencyKey: "expense-manual-order" },
      { ...linked, paymentMilestoneId: "unknown", idempotencyKey: "expense-unknown-milestone" },
      { ...linked, sourceLineItemKey: ELECTRICAL_LINE_ID, idempotencyKey: "expense-wrong-source-line" }
    ];
    await ProjectPurchaseOrderModel.collection.insertOne({ _id: "purchase-order-other", projectId: "other-project",
      status: "approved", cancelledAt: null, tenderAwardId: "award-other",
      approvedRevisionId: "revision-other", estimateId: ESTIMATE_ID, estimateVersion: 1,
      estimateReviewRoundId: ROUND_ID });
    await ProjectPurchaseOrderModel.collection.insertOne({ _id: "purchase-order-manual", projectId: PROJECT_ID,
      status: "approved", cancelledAt: null, tenderAwardId: null,
      approvedRevisionId: "revision-manual", estimateId: ESTIMATE_ID, estimateVersion: 1,
      estimateReviewRoundId: ROUND_ID });
    for (const expense of invalid) {
      await expect(service.postExpense(procurementActor(), PROJECT_ID, expense, receiptUpload()))
        .rejects.toMatchObject({ code: "PROCUREMENT_EXPENSE_ORDER_CONFLICT" });
    }
    expect(await FinanceLedgerEntryModel.countDocuments({ projectId: PROJECT_ID })).toBe(0);
    expect(await ProjectFinanceBucketModel.findOne({ projectId: PROJECT_ID }).lean())
      .toMatchObject({ directSpendPaise: 0 });
    expect(storage.files.size).toBe(0);

    await ProjectPurchaseOrderModel.collection.updateOne({ _id: linked.purchaseOrderId },
      { $set: { status: "cancelled", cancelledAt: NOW } });
    await expect(service.postExpense(procurementActor(), PROJECT_ID,
      { ...linked, idempotencyKey: "expense-cancelled-order" }, receiptUpload()))
      .rejects.toMatchObject({ code: "PROCUREMENT_EXPENSE_ORDER_CONFLICT" });
  });

  it.each([
    ["decisionSource", "tampered", "list"],
    ["decidedById", null, "preflight"],
    ["decidedAt", null, "post"]
  ] as const)(
    "fails closed for invalid Client approval evidence %s even with an existing bucket",
    async (field, value, operation) => {
      await EstimateClientReviewRoundModel.collection.updateOne(
        { _id: ROUND_ID },
        { $set: { [field]: value } }
      );
      const storage = new MemoryStorage();
      const service = procurementService(storage);
      const request = operation === "list"
        ? service.listProjects(procurementActor())
        : operation === "preflight"
          ? service.preflightProject(procurementActor(), PROJECT_ID)
          : service.postExpense(
              procurementActor(),
              PROJECT_ID,
              expenseInput(),
              receiptUpload()
            );

      await expect(request).rejects.toMatchObject({
        status: 409,
        code: "PROCUREMENT_APPROVAL_SOURCE_CONFLICT"
      });
      expect(await ProjectFinanceBucketModel.countDocuments({
        projectId: PROJECT_ID
      })).toBe(1);
      expect(await FinanceLedgerEntryModel.countDocuments()).toBe(0);
      expect(storage.files.size).toBe(0);
    }
  );

  it.each([
    ["designPlanApprovalSource", "tampered", "list"],
    ["designPlanApprovedById", null, "preflight"],
    ["designPlanApprovedAt", null, "post"]
  ] as const)(
    "fails closed for invalid Design approval evidence %s even with an existing bucket",
    async (field, value, operation) => {
      await EstimateModel.collection.updateOne(
        { _id: ESTIMATE_ID },
        { $set: { [field]: value } }
      );
      const storage = new MemoryStorage();
      const service = procurementService(storage);
      const request = operation === "list"
        ? service.listProjects(procurementActor())
        : operation === "preflight"
          ? service.preflightProject(procurementActor(), PROJECT_ID)
          : service.postExpense(
              procurementActor(),
              PROJECT_ID,
              expenseInput(),
              receiptUpload()
            );

      await expect(request).rejects.toMatchObject({
        status: 409,
        code: "PROCUREMENT_APPROVAL_SOURCE_CONFLICT"
      });
      expect(await ProjectFinanceBucketModel.countDocuments({
        projectId: PROJECT_ID
      })).toBe(1);
      expect(await FinanceLedgerEntryModel.countDocuments()).toBe(0);
      expect(storage.files.size).toBe(0);
    }
  );

  it("atomically creates one bucket for concurrent first purchases", async () => {
    await ProjectFinanceBucketModel.deleteOne({ projectId: PROJECT_ID });
    const storage = new MemoryStorage();
    const service = procurementService(storage);

    const [carpentry, electrical] = await Promise.all([
      service.postExpense(
        procurementActor(),
        PROJECT_ID,
        expenseInput({ idempotencyKey: "procurement-first-carpentry" }),
        receiptUpload()
      ),
      service.postExpense(
        procurementActor(),
        PROJECT_ID,
        expenseInput({
          sourceLineItemKey: ELECTRICAL_LINE_ID,
          amountPaise: 50_000,
          idempotencyKey: "procurement-first-electrical"
        }),
        receiptUpload()
      )
    ]);

    expect([carpentry.replayed, electrical.replayed]).toEqual([false, false]);
    expect(await ProjectFinanceBucketModel.countDocuments({
      projectId: PROJECT_ID
    })).toBe(1);
    await expect(ProjectFinanceBucketModel.findOne({ projectId: PROJECT_ID }).lean())
      .resolves.toMatchObject({
        status: "open",
        directSpendPaise: 175_000,
        version: 4
      });
    expect(await FinanceLedgerEntryModel.countDocuments({
      projectId: PROJECT_ID
    })).toBe(2);
    expect(await FinanceEntryDocumentModel.countDocuments({
      projectId: PROJECT_ID
    })).toBe(2);
    expect(storage.files.size).toBe(2);
  });

  it("deduplicates concurrent retries and deletes the redundant uploaded object", async () => {
    const storage = new MemoryStorage();
    const service = procurementService(storage);

    const [left, right] = await Promise.all([
      service.postExpense(
        procurementActor(),
        PROJECT_ID,
        expenseInput(),
        receiptUpload()
      ),
      service.postExpense(
        procurementActor(),
        PROJECT_ID,
        expenseInput(),
        receiptUpload()
      )
    ]);

    expect([left.replayed, right.replayed].sort()).toEqual([false, true]);
    expect(left.entry.id).toBe(right.entry.id);
    expect(await FinanceLedgerEntryModel.countDocuments({ projectId: PROJECT_ID })).toBe(1);
    expect(await FinanceEntryDocumentModel.countDocuments({ projectId: PROJECT_ID })).toBe(1);
    expect(storage.files.size).toBe(1);
    expect(storage.deleted).toHaveLength(1);
    await expect(ProjectFinanceBucketModel.findOne({ projectId: PROJECT_ID }).lean())
      .resolves.toMatchObject({ directSpendPaise: 125_000, version: 2 });
  });

  it("deletes a newly stored receipt when the finance bucket closes before posting", async () => {
    const storage = new MemoryStorage();
    const service = procurementService(storage);
    await ProjectFinanceBucketModel.updateOne(
      { projectId: PROJECT_ID },
      { $set: { status: "closed" } }
    );

    await expect(service.postExpense(
      procurementActor(),
      PROJECT_ID,
      expenseInput(),
      receiptUpload()
    )).rejects.toMatchObject({ status: 409, code: "FINANCE_BUCKET_NOT_OPEN" });

    expect(storage.files.size).toBe(0);
    expect(storage.deleted).toHaveLength(1);
    expect(await FinanceLedgerEntryModel.countDocuments()).toBe(0);
    expect(await FinanceEntryDocumentModel.countDocuments()).toBe(0);
  });

  it("durably reconciles an unknown commit after reassignment and retains the committed receipt", async () => {
    const storage = new MemoryStorage();
    let intentObservedBeforeTransaction = false;
    const service = procurementService(storage, {
      beforeTransactionStart: async () => {
        intentObservedBeforeTransaction = await ProcurementReceiptReconciliationJobModel
          .exists({
            projectId: PROJECT_ID,
            idempotencyKey: "procurement-request-0001",
            status: "pending"
          }) !== null;
      },
      afterTransactionCommit: () => {
        throw new Error("simulated response loss after commit");
      },
      beforeCommitProbe: () => {
        throw new Error("simulated probe outage");
      }
    });

    await expect(service.postExpense(
      procurementActor(),
      PROJECT_ID,
      expenseInput(),
      receiptUpload()
    )).rejects.toThrow("simulated response loss after commit");

    expect(storage.files.size).toBe(1);
    expect(storage.deleted).toHaveLength(0);
    expect(intentObservedBeforeTransaction).toBe(true);
    expect(await FinanceLedgerEntryModel.countDocuments()).toBe(1);
    await expect(ProcurementReceiptReconciliationJobModel.findOne().lean())
      .resolves.toMatchObject({
        projectId: PROJECT_ID,
        idempotencyKey: "procurement-request-0001",
        status: "committed",
        attempts: 0
      });
    await expect(runProcurementReceiptReconciliationJobs({
      storage,
      now: NOW
    })).resolves.toMatchObject({ claimed: 0 });

    await ProjectWorkflowTaskModel.updateOne(
      { _id: "procurement-task" },
      { $set: { assigneeUserId: OTHER_PROCUREMENT_ID } }
    );
    const run = await runProcurementReceiptReconciliationJobs({
      storage,
      now: new Date(NOW.getTime() + 5 * 60_000)
    });

    expect(run).toEqual({
      claimed: 0,
      completed: 0,
      retried: 0,
      deadLettered: 0
    });
    await expect(ProcurementReceiptReconciliationJobModel.findOne().lean())
      .resolves.toMatchObject({ status: "committed", attempts: 0 });
    expect(storage.files.size).toBe(1);
    expect(storage.deleted).toHaveLength(0);
  });

  it("deletes a saved receipt and never starts finance work when intent persistence fails", async () => {
    const storage = new MemoryStorage();
    const beforeTransactionStart = vi.fn();
    const intentWrite = vi.spyOn(
      ProcurementReceiptReconciliationJobModel,
      "updateOne"
    ).mockRejectedValueOnce(new Error("simulated reconciliation database outage"));
    const service = procurementService(storage, { beforeTransactionStart });

    await expect(service.postExpense(
      procurementActor(),
      PROJECT_ID,
      expenseInput(),
      receiptUpload()
    )).rejects.toMatchObject({
      status: 500,
      code: "PROCUREMENT_RECEIPT_RECONCILIATION_UNTRACKED"
    });

    expect(intentWrite).toHaveBeenCalledOnce();
    expect(beforeTransactionStart).not.toHaveBeenCalled();
    expect(await FinanceLedgerEntryModel.countDocuments()).toBe(0);
    expect(await FinanceEntryDocumentModel.countDocuments()).toBe(0);
    expect(await ProcurementReceiptReconciliationJobModel.countDocuments()).toBe(0);
    expect(storage.files.size).toBe(0);
    expect(storage.deleted).toEqual(["stored-receipt-1.jpg"]);
  });

  it("aborts finance writes when reconciliation owns an expired request intent", async () => {
    const storage = new MemoryStorage();
    let releaseTransaction!: () => void;
    let signalPaused!: () => void;
    const paused = new Promise<void>((resolve) => {
      signalPaused = resolve;
    });
    const resume = new Promise<void>((resolve) => {
      releaseTransaction = resolve;
    });
    const service = procurementService(storage, {
      beforeTransactionStart: async () => {
        signalPaused();
        await resume;
      }
    });

    const posting = service.postExpense(
      procurementActor(),
      PROJECT_ID,
      expenseInput(),
      receiptUpload()
    );
    await paused;
    const reconciliation = await runProcurementReceiptReconciliationJobs({
      storage,
      now: new Date(NOW.getTime() + 5 * 60_000)
    });
    expect(reconciliation).toMatchObject({ claimed: 1, completed: 1 });
    releaseTransaction();

    await expect(posting).rejects.toMatchObject({
      status: 409,
      code: "PROCUREMENT_RECEIPT_INTENT_LOST"
    });
    expect(await FinanceLedgerEntryModel.countDocuments()).toBe(0);
    expect(await FinanceEntryDocumentModel.countDocuments()).toBe(0);
    await expect(ProjectFinanceBucketModel.findOne({ projectId: PROJECT_ID }).lean())
      .resolves.toMatchObject({ directSpendPaise: 0, version: 1 });
    await expect(ProcurementReceiptReconciliationJobModel.findOne().lean())
      .resolves.toMatchObject({
        status: "aborted",
        cleanupStatus: "deleted",
        attempts: 1
      });
    expect(storage.files.size).toBe(0);
  });

  it("reconciles a same-content replay with a redundant storage reference as an abort", async () => {
    const storage = new MemoryStorage();
    const service = procurementService(storage);
    await service.postExpense(
      procurementActor(),
      PROJECT_ID,
      expenseInput(),
      receiptUpload()
    );
    const document = await FinanceEntryDocumentModel.findOne({
      projectId: PROJECT_ID
    }).select("+sha256").lean();
    storage.files.set("redundant-receipt.jpg", Buffer.from(RECEIPT));
    await ProcurementReceiptReconciliationJobModel.create({
      _id: "redundant-reconciliation-job",
      projectId: PROJECT_ID,
      idempotencyKey: "procurement-request-0001",
      contentSha256: String(document!.sha256),
      sizeBytes: RECEIPT.length,
      storageReference: "redundant-receipt.jpg",
      status: "pending",
      cleanupStatus: null,
      attempts: 0,
      lastErrorCode: null,
      lastAttemptAt: null,
      nextAttemptAt: NOW,
      leaseToken: null,
      leaseExpiresAt: null,
      completedAt: null,
      deadLetteredAt: null
    });

    const run = await runProcurementReceiptReconciliationJobs({
      storage,
      now: NOW
    });

    expect(run).toMatchObject({ claimed: 1, completed: 1, deadLettered: 0 });
    await expect(ProcurementReceiptReconciliationJobModel.findById(
      "redundant-reconciliation-job"
    ).lean()).resolves.toMatchObject({
      status: "aborted",
      cleanupStatus: "deleted"
    });
    expect(storage.files.has("redundant-receipt.jpg")).toBe(false);
  });

  it("durably reconciles a confirmed abort after reassignment and deletes its receipt", async () => {
    const storage = new MemoryStorage();
    const service = procurementService(storage, {
      beforeCommitProbe: () => {
        throw new Error("simulated probe outage");
      }
    });
    await ProjectFinanceBucketModel.updateOne(
      { projectId: PROJECT_ID },
      { $set: { status: "closed" } }
    );

    await expect(service.postExpense(
      procurementActor(),
      PROJECT_ID,
      expenseInput(),
      receiptUpload()
    )).rejects.toMatchObject({ status: 409, code: "FINANCE_BUCKET_NOT_OPEN" });

    expect(storage.files.size).toBe(1);
    expect(await ProcurementReceiptReconciliationJobModel.countDocuments()).toBe(1);
    await ProjectWorkflowTaskModel.updateOne(
      { _id: "procurement-task" },
      { $set: { assigneeUserId: OTHER_PROCUREMENT_ID } }
    );

    await runProcurementReceiptReconciliationJobs({
      storage,
      now: new Date(NOW.getTime() + 5 * 60_000)
    });

    await expect(ProcurementReceiptReconciliationJobModel.findOne().lean())
      .resolves.toMatchObject({
        status: "aborted",
        cleanupStatus: "deleted",
        attempts: 1
      });
    expect(storage.files.size).toBe(0);
    expect(storage.deleted).toEqual(["stored-receipt-1.jpg"]);
  });

  it("persists failed cleanup for observable retry and compensates on the next write", async () => {
    const storage = new MemoryStorage();
    storage.failDelete = true;
    const service = procurementService(storage);
    const bucket = await ProjectFinanceBucketModel.findOne({ projectId: PROJECT_ID }).lean();
    await ProjectFinanceBucketModel.updateOne(
      { projectId: PROJECT_ID },
      { $set: { status: "closed" } }
    );

    await expect(service.postExpense(
      procurementActor(),
      PROJECT_ID,
      expenseInput(),
      receiptUpload()
    )).rejects.toMatchObject({ status: 409, code: "FINANCE_BUCKET_NOT_OPEN" });

    expect(storage.files.size).toBe(1);
    await expect(ProcurementReceiptCleanupJobModel.findOne().lean())
      .resolves.toMatchObject({
        status: "pending",
        attempts: 1,
        lastErrorCode: "EIO",
        nextAttemptAt: new Date(NOW.getTime() + 60_000)
      });

    storage.failDelete = false;
    await runProcurementReceiptCleanupJobs({
      storage,
      now: new Date(NOW.getTime() + 60_000)
    });
    await ProjectFinanceBucketModel.deleteOne({ projectId: PROJECT_ID });
    await ProjectFinanceBucketModel.create(bucket!);
    await service.postExpense(
      procurementActor(),
      PROJECT_ID,
      expenseInput(),
      receiptUpload()
    );

    await expect(ProcurementReceiptCleanupJobModel.findOne().lean())
      .resolves.toMatchObject({ status: "completed", attempts: 1 });
    expect(storage.files.size).toBe(1);
    expect(storage.deleted).toContain("stored-receipt-1.jpg");
  });

  it("uses fair leased cleanup claims so ten permanent failures do not starve a later job", async () => {
    const storage = new MemoryStorage();
    const jobs = Array.from({ length: 11 }, (_, index) => {
      const suffix = String(index + 1).padStart(2, "0");
      const storageReference = `cleanup-${suffix}.jpg`;
      storage.files.set(storageReference, Buffer.from(RECEIPT));
      if (index < 10) storage.failDeleteReferences.add(storageReference);
      return {
        _id: `cleanup-job-${suffix}`,
        storageReference,
        status: "pending",
        attempts: 1,
        lastErrorCode: "EIO",
        lastAttemptAt: new Date(NOW.getTime() - 60_000),
        nextAttemptAt: NOW,
        leaseToken: null,
        leaseExpiresAt: null,
        completedAt: null,
        deadLetteredAt: null
      };
    });
    await ProcurementReceiptCleanupJobModel.create(jobs);

    const run = await runProcurementReceiptCleanupJobs({
      storage,
      now: NOW,
      limit: 11
    });

    expect(run).toEqual({
      claimed: 11,
      completed: 1,
      retried: 10,
      deadLettered: 0
    });
    await expect(ProcurementReceiptCleanupJobModel.findById("cleanup-job-11").lean())
      .resolves.toMatchObject({ status: "completed" });
    expect(storage.files.has("cleanup-11.jpg")).toBe(false);
    expect(await ProcurementReceiptCleanupJobModel.countDocuments({
      status: "pending",
      attempts: 2,
      nextAttemptAt: new Date(NOW.getTime() + 120_000)
    })).toBe(10);
  });

  it("dead-letters cleanup after bounded exponential retries and retains the object", async () => {
    const storage = new MemoryStorage();
    storage.files.set("cleanup-dead-letter.jpg", Buffer.from(RECEIPT));
    storage.failDeleteReferences.add("cleanup-dead-letter.jpg");
    await ProcurementReceiptCleanupJobModel.create({
      _id: "cleanup-dead-letter-job",
      storageReference: "cleanup-dead-letter.jpg",
      status: "pending",
      attempts: 5,
      lastErrorCode: "EIO",
      lastAttemptAt: new Date(NOW.getTime() - 60_000),
      nextAttemptAt: NOW,
      leaseToken: null,
      leaseExpiresAt: null,
      completedAt: null,
      deadLetteredAt: null
    });

    const run = await runProcurementReceiptCleanupJobs({ storage, now: NOW });

    expect(run).toMatchObject({ claimed: 1, deadLettered: 1 });
    await expect(ProcurementReceiptCleanupJobModel.findById(
      "cleanup-dead-letter-job"
    ).lean()).resolves.toMatchObject({
      status: "dead_letter",
      attempts: 6,
      lastErrorCode: "EIO",
      deadLetteredAt: NOW
    });
    expect(storage.files.has("cleanup-dead-letter.jpg")).toBe(true);
  });

  it("does not expose a supporting-document DTO with corrupted lineage", async () => {
    const storage = new MemoryStorage();
    const service = procurementService(storage);
    const posted = await service.postExpense(
      procurementActor(),
      PROJECT_ID,
      expenseInput(),
      receiptUpload()
    );
    await FinanceEntryDocumentModel.collection.updateOne(
      { entryId: posted.entry.id },
      { $set: { sourceLineItemKey: ELECTRICAL_LINE_ID } }
    );

    const workspace = await service.listProjects(procurementActor());
    expect(workspace[0]!.sections[0]!.items[0]!.expenses[0]!.supportingDocument)
      .toBeNull();
    const finance = createProjectFinanceService({ now: () => NOW, storage });
    const entries = await finance.listEntries(
      superAdminActor(),
      PROJECT_ID,
      { limit: 20, offset: 0 }
    );
    expect(entries.items[0]!.supportingDocument).toBeNull();
    await expect(finance.readEntryDocument(
      superAdminActor(),
      PROJECT_ID,
      posted.entry.id
    )).rejects.toThrow("Project finance storage is inconsistent.");
  });

  it("keeps duplicate room/catalogue rows distinct and allows spending on each", async () => {
    await EstimateClientReviewRoundModel.collection.updateOne(
      { _id: ROUND_ID },
      {
        $push: {
          "estimateSnapshot.lineItems": {
            catalogueId: "ca01",
            roomName: "Living Room",
            specification: "Duplicate approved row",
            unit: "sqft",
            rate: 100,
            quantity: 1,
            included: true,
            amount: 100
          }
        }
      }
    );
    const storage = new MemoryStorage();
    const service = procurementService(storage);

    const projects = await service.listProjects(procurementActor());
    const carpentryItems = projects[0]!.sections
      .find((section) => section.id === "CA")!.items;
    expect(carpentryItems).toHaveLength(2);
    expect(new Set(carpentryItems.map((item) => item.key)).size).toBe(2);

    await service.postExpense(
      procurementActor(),
      PROJECT_ID,
      expenseInput(),
      receiptUpload()
    );
    await service.postExpense(
      procurementActor(),
      PROJECT_ID,
      expenseInput({
        sourceLineItemKey: `legacy-estimate-line:${ESTIMATE_ID}:1:3`,
        idempotencyKey: "procurement-request-duplicate"
      }),
      receiptUpload()
    );
    expect(await FinanceLedgerEntryModel.countDocuments()).toBe(2);
    expect(storage.files.size).toBe(2);
  });

  it("shows every approved project role-wide regardless of Procurement assignment", async () => {
    await createUser(OTHER_PROCUREMENT_ID, "procurement");
    const storage = new MemoryStorage();
    const service = procurementService(storage);

    await ProjectWorkflowTaskModel.updateOne(
      { _id: "procurement-task" },
      { $set: { assigneeUserId: null } }
    );

    await expect(service.listProjects(procurementActor(OTHER_PROCUREMENT_ID)))
      .resolves.toHaveLength(1);
    await expect(service.preflightProject(
      procurementActor(OTHER_PROCUREMENT_ID),
      PROJECT_ID
    )).resolves.toBeUndefined();

    await ProjectWorkflowTaskModel.updateOne(
      { _id: "procurement-task" },
      { $set: { assigneeUserId: PROCUREMENT_ID } }
    );

    await expect(service.listProjects(procurementActor(OTHER_PROCUREMENT_ID)))
      .resolves.toHaveLength(1);
    const posted = await service.postExpense(
      procurementActor(OTHER_PROCUREMENT_ID),
      PROJECT_ID,
      expenseInput({ idempotencyKey: "procurement-role-wide-0001" }),
      receiptUpload()
    );
    await expect(service.readEntryDocument(
      procurementActor(),
      PROJECT_ID,
      posted.entry.id
    )).resolves.toMatchObject({
      filename: "carpentry-receipt.jpg",
      mimeType: "image/jpeg"
    });
  });

  it("lists historical Design approvals without tasks and opens their 80% Finance budget on first purchase", async () => {
    await Promise.all([
      ProjectWorkflowTaskModel.deleteMany({ projectId: PROJECT_ID }),
      ProjectFinanceBucketModel.deleteMany({ projectId: PROJECT_ID })
    ]);
    const storage = new MemoryStorage();
    const service = procurementService(storage);

    const projects = await service.listProjects(procurementActor());
    expect(projects).toHaveLength(1);
    expect(projects[0]).toMatchObject({
      projectId: PROJECT_ID,
      projectName: "Procurement Residence",
      taskId: `approved-procurement:${ESTIMATE_ID}`
    });

    const result = await service.postExpense(
      procurementActor(),
      PROJECT_ID,
      expenseInput({ idempotencyKey: "procurement-historical-0001" }),
      receiptUpload()
    );

    expect(result.bucket).toMatchObject({
      costBudgetPaise: 800_000,
      directSpendPaise: 125_000,
      recordedCostPaise: 125_000,
      remainingBudgetPaise: 675_000,
      overBudget: false,
      status: "open"
    });
    await expect(ProjectFinanceBucketModel.findOne({ projectId: PROJECT_ID }).lean())
      .resolves.toMatchObject({
        targetMarginBps: 2_000,
        targetProfitPaise: 200_000,
        costBudgetPaise: 800_000,
        directSpendPaise: 125_000
      });
  });
});

class MemoryStorage implements FileStorage {
  readonly files = new Map<string, Buffer>();
  readonly deleted: string[] = [];
  readonly failDeleteReferences = new Set<string>();
  private sequence = 0;
  failDelete = false;

  async save(input: SaveFileInput) {
    const reference = `stored-receipt-${++this.sequence}${input.extension}`;
    this.files.set(reference, Buffer.from(input.data));
    return { reference };
  }

  async saveGenerated(input: SaveFileInput) {
    return this.save(input);
  }

  async read(reference: string) {
    const value = this.files.get(reference);
    if (!value) throw new Error("Stored file missing");
    return Buffer.from(value);
  }

  async delete(reference: string) {
    if (this.failDelete || this.failDeleteReferences.has(reference)) {
      throw Object.assign(new Error("simulated storage delete failure"), {
        code: "EIO"
      });
    }
    this.deleted.push(reference);
    this.files.delete(reference);
  }

  async open(reference: string) {
    return Readable.from(await this.read(reference));
  }
}

function procurementService(
  storage: FileStorage,
  overrides: Pick<
    Parameters<typeof createProcurementService>[0],
    "beforeTransactionStart" | "afterTransactionCommit" | "beforeCommitProbe"
  > = {}
) {
  return createProcurementService({
    storage,
    audit: createAuditService(createMemoryRepository()),
    now: () => NOW,
    ...overrides
  });
}

function procurementActor(id = PROCUREMENT_ID) {
  return {
    id,
    name: "Procurement User",
    email: "procurement-user@example.test",
    role: "procurement" as const
  };
}

function superAdminActor() {
  return {
    id: SUPER_ADMIN_ID,
    name: "Super Admin",
    email: "procurement-super-admin@example.test",
    role: "super_admin" as const
  };
}

function expenseInput(overrides: Partial<ReturnType<typeof baseExpenseInput>> = {}) {
  return { ...baseExpenseInput(), ...overrides };
}

function baseExpenseInput() {
  return {
    sourceLineItemKey: CARPENTRY_LINE_ID,
    amountPaise: 125_000,
    incurredAt: NOW.toISOString(),
    description: "Plywood purchase",
    vendor: "Woodworks",
    reference: "INV-101",
    idempotencyKey: "procurement-request-0001"
  };
}

function receiptUpload() {
  return {
    data: Buffer.from(RECEIPT),
    extension: ".jpg" as const,
    originalFilename: "carpentry-receipt.jpg",
    mimeType: "image/jpeg" as const,
    sizeBytes: RECEIPT.length
  };
}

async function seedIssuedTenderOrder() {
  await ProjectPurchaseOrderModel.collection.insertOne({
    _id: "purchase-order-linked", projectId: PROJECT_ID, status: "approved", cancelledAt: null,
    tenderAwardId: "award-linked", approvedRevisionId: "revision-linked", approvedRevision: 1,
    estimateId: ESTIMATE_ID, estimateVersion: 1, estimateReviewRoundId: ROUND_ID,
    vendorId: "vendor-linked"
  });
  await ProjectPurchaseOrderRevisionModel.collection.insertOne({
    _id: "revision-linked", orderId: "purchase-order-linked", projectId: PROJECT_ID,
    tenderAwardId: "award-linked", revision: 1, estimateId: ESTIMATE_ID,
    estimateVersion: 1, estimateReviewRoundId: ROUND_ID,
    lines: [{ sourceSectionId: "CA", sourceLineItemKey: CARPENTRY_LINE_ID }]
  });
  await ProcurementBasketAwardModel.collection.insertOne({
    _id: "award-linked", projectId: PROJECT_ID, status: "issued",
    issuedPurchaseOrderId: "purchase-order-linked", currentProposalRevisionId: "proposal-linked",
    boqRevisionId: "boq-linked"
  });
  await ProcurementBasketAwardRevisionModel.collection.insertOne({
    _id: "proposal-linked", awardId: "award-linked", projectId: PROJECT_ID,
    boqRevisionId: "boq-linked", vendorId: "vendor-linked",
    milestones: [{ id: "advance", name: "Advance", basisPoints: 2_000, amountPaise: 125_000 }]
  });
}

async function createGalleryPeerFixture() {
  const [project, estimate, round, task, bucket] = await Promise.all([
    ProjectModel.findById(PROJECT_ID).lean(),
    EstimateModel.findById(ESTIMATE_ID).lean(),
    EstimateClientReviewRoundModel.findById(ROUND_ID).lean(),
    ProjectWorkflowTaskModel.findById("procurement-task").lean(),
    ProjectFinanceBucketModel.findOne({ projectId: PROJECT_ID }).lean()
  ]);
  const projectId = "gallery-peer-project";
  const estimateId = "gallery-peer-estimate";
  const roundId = "gallery-peer-round";
  const approvedLines = [
    { catalogueId: "CA01", roomName: "Bedroom", specification: "Peer carpentry", unit: "sqft",
      rate: 550, quantity: 2, included: true, amount: 1_100 },
    { catalogueId: "EL01", roomName: "Kitchen", specification: "Peer electrical", unit: "point",
      rate: 225, quantity: 1, included: true, amount: 225 }
  ];
  const money = { subtotal: 5_000, gst: 900, total: 5_900 };
  await Promise.all([
    ProjectModel.collection.insertOne({ ...project!, _id: projectId, name: "Procurement Residence",
      clientName: "Second saved client", clientEmail: "second-client@example.test",
      clientEmailNormalized: "second-client@example.test" }),
    EstimateModel.collection.insertOne({ ...estimate!, _id: estimateId, projectId,
      leadId: "gallery-peer-lead", lineItems: approvedLines, ...money }),
    EstimateClientReviewRoundModel.collection.insertOne({ ...round!, _id: roundId, estimateId,
      leadId: "gallery-peer-lead", dedupeKey: "e".repeat(64), recipientEmail: "second-client@example.test",
      recipientEmailNormalized: "second-client@example.test",
      estimateSnapshot: { ...round!.estimateSnapshot, clientName: "Snapshot client, not current client",
        lineItems: approvedLines, ...money } }),
    ProjectWorkflowTaskModel.collection.insertOne({ ...task!, _id: "gallery-peer-task", projectId,
      estimateId, dedupeKey: `${estimateId}:procurement` }),
    ProjectFinanceBucketModel.collection.insertOne({ ...bucket!, _id: `finance-bucket-${projectId}`,
      projectId, estimateId, estimateReviewRoundId: roundId, approvedSubtotalPaise: 500_000,
      approvedGstPaise: 90_000, approvedContractTotalPaise: 590_000,
      targetProfitPaise: 100_000, costBudgetPaise: 400_000 })
  ]);
  await seedApprovedDesignSignoff(projectId, NOW);
}

async function createFixture() {
  await Promise.all([
    createUser(PROCUREMENT_ID, "procurement"),
    createUser(SUPER_ADMIN_ID, "super_admin"),
    ProjectModel.create({
      _id: PROJECT_ID,
      name: "Procurement Residence",
      clientId: null,
      clientName: "Client",
      clientEmail: "client@example.test",
      clientEmailNormalized: "client@example.test",
      clientMobile: "9000000000",
      clientAddress: "Bengaluru",
      initiatingDesignerId: null,
      assignedEstimatorId: null,
      assignedDesignerIds: [],
      managerId: null,
      status: "active",
      location: "Bengaluru",
      plannedStartAt: NOW,
      plannedEndAt: new Date("2026-11-26T09:00:00.000Z"),
      actualStartAt: NOW,
      actualEndAt: null
    })
  ]);
  const approvedLines = [
    {
      catalogueId: "CA01",
      roomName: "Living Room",
      specification: "Plywood and laminate",
      unit: "sqft",
      rate: 1_000,
      quantity: 2,
      included: true,
      amount: 2_000
    },
    {
      catalogueId: "EL01",
      roomName: "Kitchen",
      specification: "Electrical points",
      unit: "point",
      rate: 500,
      quantity: 1,
      included: true,
      amount: 500
    },
    {
      catalogueId: "PA01",
      roomName: "Bedroom",
      specification: "Excluded paint",
      unit: "sqft",
      rate: 100,
      quantity: 5,
      included: false,
      amount: 500
    }
  ];
  await EstimateModel.create({
    _id: ESTIMATE_ID,
    leadId: "procurement-lead",
    ownerId: SUPER_ADMIN_ID,
    version: 2,
    status: "client_approved",
    propertyType: "villa",
    rooms: [],
    scopes: [],
    lineItems: approvedLines,
    subtotal: 10_000,
    gst: 1_800,
    total: 11_800,
    approvalRequired: false,
    projectId: PROJECT_ID,
    reviews: [{
      actorId: SUPER_ADMIN_ID,
      action: "client_approved",
      note: "Approved",
      occurredAt: NOW
    }],
    designPlanStatus: "approved",
    designPlanVersion: 1,
    designPlanApprovedAt: NOW,
    designPlanApprovedById: SUPER_ADMIN_ID,
    designPlanApprovalSource: "admin_proof",
    clientDecisionAt: NOW
  });
  await EstimateClientReviewRoundModel.create({
    _id: ROUND_ID,
    estimateId: ESTIMATE_ID,
    leadId: "procurement-lead",
    projectId: null,
    estimateVersion: 1,
    sendGeneration: 1,
    dedupeKey: "c".repeat(64),
    recipientEmail: "client@example.test",
    recipientEmailNormalized: "client@example.test",
    estimateSnapshot: {
      clientName: "Client",
      projectName: "Procurement Residence",
      location: "Bengaluru",
      propertyType: "villa",
      lineItems: approvedLines,
      subtotal: 10_000,
      gst: 1_800,
      total: 11_800
    },
    pdfFilename: "approved-estimate.pdf",
    pdfMimeType: "application/pdf",
    pdfByteSize: 1,
    pdfSha256: "d".repeat(64),
    pdfStorageReference: "approved-estimate.pdf",
    deliveryStatus: "sent",
    deliveryAttemptGeneration: 1,
    deliveryAttemptCount: 1,
    deliveryAttemptedAt: NOW,
    deliveryLeaseExpiresAt: null,
    deliveredAt: NOW,
    deliveryFailureCode: null,
    assignedAdminId: SUPER_ADMIN_ID,
    status: "approved",
    decision: "approve",
    decisionSource: "admin_proof",
    decisionNote: "Approved",
    decidedById: SUPER_ADMIN_ID,
    decidedAt: NOW,
    version: 2
  });
  await Promise.all([
    ProjectWorkflowTaskModel.create({
      _id: "procurement-task",
      dedupeKey: `${ESTIMATE_ID}:procurement`,
      projectId: PROJECT_ID,
      estimateId: ESTIMATE_ID,
      designPlanVersion: 1,
      kind: "procurement",
      title: "Prepare procurement plan",
      description: "Carpentry, Electrical",
      assigneeRole: "procurement",
      assigneeUserId: PROCUREMENT_ID,
      sourceSectionId: null,
      sourceLineItemKey: null,
      roomName: null,
      status: "open",
      progress: 0,
      version: 1,
      openedAt: NOW,
      completedAt: null
    }),
    ProjectFinanceBucketModel.create({
      _id: `finance-bucket-${PROJECT_ID}`,
      projectId: PROJECT_ID,
      estimateId: ESTIMATE_ID,
      estimateVersion: 1,
      estimateReviewRoundId: ROUND_ID,
      designPlanVersion: 1,
      currency: "INR",
      approvedSubtotalPaise: 1_000_000,
      approvedGstPaise: 180_000,
      approvedContractTotalPaise: 1_180_000,
      targetMarginBps: 2_000,
      targetProfitPaise: 200_000,
      costBudgetPaise: 800_000,
      directSpendPaise: 0,
      overheadPaise: 0,
      status: "open",
      version: 1,
      createdById: SUPER_ADMIN_ID,
      openedAt: NOW,
      openedById: SUPER_ADMIN_ID,
      closedAt: null,
      closedById: null
    })
  ]);
}

async function createUser(
  id: string,
  role: "procurement" | "super_admin"
) {
  await UserModel.create({
    _id: id,
    name: id,
    email: `${id}@example.test`,
    emailNormalized: `${id}@example.test`,
    passwordHash: "unused-by-procurement-test",
    role,
    active: true,
    accountKind: "standard",
    version: 1,
    managerId: null,
    authorizedClientIds: []
  });
}

async function collaborativePreparationFixture() {
  const estimation = { ...newEstimationLifecycle(), phase: "post" as const,
    preApproval: { reviewRoundId: ROUND_ID, estimateVersion: 1, approvedAt: NOW.toISOString() } };
  await ProjectModel.updateOne({ _id: PROJECT_ID }, { $set: { status: "planning", estimationWorkflowVersion: 2 } });
  await EstimateModel.updateOne({ _id: ESTIMATE_ID }, { $set: { estimation, version: 4,
    designPlanStatus: "draft", designPlanVersion: 0, designPlanApprovedAt: null,
    designPlanApprovedById: null, designPlanApprovalSource: null } });
  await EstimateClientReviewRoundModel.collection.updateOne({ _id: ROUND_ID }, { $set: { phase: "pre", projectId: PROJECT_ID } });
  await ProjectWorkflowTaskModel.updateOne({ _id: "procurement-task" }, { $set: { designPlanVersion: 0 } });
  await ProjectFinanceBucketModel.updateOne({ projectId: PROJECT_ID }, { $set: { status: "pending_design",
    designPlanVersion: 0, openedAt: null, openedById: null } });
}
