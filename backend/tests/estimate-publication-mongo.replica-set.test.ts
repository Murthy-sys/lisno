import { buildEstimatePmcPayments } from "../src/domain/estimate-pmc-payment-split.js";
import { newQuotationLifecycle } from "../src/domain/estimation-lifecycle.js";
import { createEstimateProposal } from "../src/domain/estimate-proposal.js";
import { EstimateItemReviewModel } from "../src/models/EstimateItemReview.js";
import { customCostCurrentFields } from "../src/services/estimate-custom-costing-pricing.js";
import { estimateItemReviews } from "../src/services/estimate-item-reviews.service.js";
import { resolveEstimatorCatalogueLines } from "../src/services/estimator-catalogue.service.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { insertProjectInitiationDefault } from "./helpers/project-initiation-defaults.js";

import {
  sha256Hex,
  type EstimateClientReviewSummary,
  type StoredEstimateClientResponseProof
} from "../src/domain/estimate-client-review.js";
import { ApiError } from "../src/middleware/errors.js";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { AiEstimatorKnowledgeBasketModel } from "../src/models/AiEstimatorKnowledgeBasket.js";
import { AiEstimatorKnowledgeMainLineModel } from "../src/models/AiEstimatorKnowledgeMainLine.js";
import { AiEstimatorKnowledgeRevisionModel } from "../src/models/AiEstimatorKnowledgeRevision.js";
import { AiEstimatorKnowledgeSectionModel } from "../src/models/AiEstimatorKnowledgeSection.js";
import { AiEstimatorKnowledgeSubBasketModel } from "../src/models/AiEstimatorKnowledgeSubBasket.js";
import { AiEstimatorKnowledgeUomModel } from "../src/models/AiEstimatorKnowledgeUom.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { EstimateClientResponseProofModel } from "../src/models/EstimateClientResponseProof.js";
import { EstimateClientReviewRoundModel } from "../src/models/EstimateClientReviewRound.js";
import { LeadModel } from "../src/models/Lead.js";
import { LeadStageTransitionModel } from "../src/models/LeadStageTransition.js";
import { ProjectModel } from "../src/models/Project.js";
import { ProjectAccessGrantModel } from "../src/models/ProjectAccessGrant.js";
import { UserModel } from "../src/models/User.js";
import { createMongoRepository } from "../src/repositories/mongo.js";
import { createAuditService, type AuditService } from "../src/services/audit.service.js";
import { createAdminProjectService } from "../src/services/admin-project.service.js";
import type { PublicUser } from "../src/services/auth.service.js";
import type {
  EstimateClientReviewStorage,
  StoredEstimatePdfSnapshot
} from "../src/services/estimate-client-review-storage.js";
import { createEstimateClientReviewService } from "../src/services/estimate-client-review.service.js";
import { createEstimateDecisionService } from "../src/services/estimate-decision.service.js";
import { createEstimateDeliveryService } from "../src/services/estimate-delivery.service.js";
import type { EstimateMailer } from "../src/services/estimate-mailer.js";
import { createEstimatePublicationService } from "../src/services/estimate-publication.service.js";
import type { EstimatePdfInput } from "../src/services/estimate-pdf.service.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

const BASE_TIME = new Date("2026-08-24T10:00:00.000Z");
const ESTIMATOR: PublicUser = {
  id: "task12-estimator",
  name: "Task 12 Estimator",
  email: "task12-estimator@example.test",
  role: "estimator_sales"
};
const ADMIN: PublicUser = {
  id: "task12-admin",
  name: "Task 12 Admin",
  email: "task12-admin@example.test",
  role: "admin"
};
const CLIENT: PublicUser = {
  id: "task12-client",
  name: "Priya Shah",
  email: "client@example.test",
  role: "client"
};

let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;

beforeAll(async () => {
  replica = await startMongoReplicaSet("estimate-publication-task12");
  await Promise.all([
    UserModel.syncIndexes(),
    ProjectModel.syncIndexes(),
    ProjectAccessGrantModel.syncIndexes(),
    LeadModel.syncIndexes(),
    LeadStageTransitionModel.syncIndexes(),
    EstimateModel.syncIndexes(),
    EstimateItemReviewModel.syncIndexes(),
    EstimateClientReviewRoundModel.syncIndexes(),
    EstimateClientResponseProofModel.syncIndexes(),
    AuditEventModel.syncIndexes()
  ]);
}, 120_000);

beforeEach(async () => {
  await replica.clear();
});

afterAll(async () => {
  await replica.stop();
});

interface Deferred<T> {
  promise: Promise<T>;
  resolve(value: T): void;
  reject(error: unknown): void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function createReviewStorage(saveGateCount = 0) {
  const objects = new Map<string, Buffer>();
  const saved: string[] = [];
  const deleted: string[] = [];
  const savesReached = deferred<void>();
  const savesReleased = deferred<void>();
  let saveCount = 0;

  const storage: EstimateClientReviewStorage = {
    async savePdfSnapshot({ bytes, filename }): Promise<StoredEstimatePdfSnapshot> {
      saveCount += 1;
      const storageReference = `task12-pdf-${saveCount}.pdf`;
      objects.set(storageReference, Buffer.from(bytes));
      saved.push(storageReference);
      if (saveGateCount > 0 && saveCount <= saveGateCount) {
        if (saveCount === saveGateCount) savesReached.resolve();
        await savesReleased.promise;
      }
      return {
        storageReference,
        filename,
        mimeType: "application/pdf",
        byteSize: bytes.byteLength,
        sha256: sha256Hex(bytes)
      };
    },
    async saveProof(): Promise<StoredEstimateClientResponseProof> {
      throw new Error("Proof storage is not used by publication races.");
    },
    async read(reference) {
      const bytes = objects.get(reference);
      if (!bytes) throw new Error("Stored object not found.");
      return Buffer.from(bytes);
    },
    async deleteQuietly(reference) {
      deleted.push(reference);
      objects.delete(reference);
    }
  };

  return {
    storage,
    objects,
    saved,
    deleted,
    savesReached: savesReached.promise,
    releaseSaves: () => savesReleased.resolve()
  };
}

type MailOutcome =
  | { kind: "sent" }
  | { kind: "failed"; failureCode: string }
  | { gate: Deferred<void>; reached: Deferred<void>; result: { kind: "sent" } };

function createSequencedMailer(outcomes: MailOutcome[] = [{ kind: "sent" }]) {
  const attachments: Buffer[] = [];
  const calls: Parameters<Extract<EstimateMailer, { deliveryKind: "local_test" }>["send"]>[0][] = [];
  const mailer: EstimateMailer = {
    deliveryKind: "local_test",
    async send(input) {
      calls.push(input);
      attachments.push(Buffer.from(input.attachment.bytes));
      const outcome = outcomes.shift() ?? { kind: "sent" as const };
      if ("gate" in outcome) {
        outcome.reached.resolve();
        await outcome.gate.promise;
        return outcome.result;
      }
      return outcome;
    }
  };
  return { mailer, calls, attachments };
}

async function insertUser(
  id: string,
  role: PublicUser["role"],
  overrides: Partial<{ active: boolean; email: string }> = {}
) {
  const email = overrides.email ?? `${id}@example.test`;
  await UserModel.create({
    _id: id,
    name: id,
    email,
    emailNormalized: email.toLowerCase(),
    passwordHash: "not-used-by-task12",
    role,
    active: overrides.active ?? true,
    accountKind: "standard",
    version: 1,
    managerId: null,
    authorizedClientIds: [],
    createdAt: BASE_TIME,
    updatedAt: BASE_TIME
  });
}

async function seedPublication(overrides: Partial<{
  estimateStatus: "draft" | "ready_for_client";
  estimateVersion: number;
  total: number;
}> = {}) {
  const projectId = "task12-project";
  const leadId = "task12-lead";
  const estimateId = "task12-estimate";
  const estimateVersion = overrides.estimateVersion ?? 3;
  const total = overrides.total ?? 1_416_000;
  await Promise.all([
    insertUser(ESTIMATOR.id, ESTIMATOR.role),
    insertUser(ADMIN.id, ADMIN.role),
    insertUser(CLIENT.id, CLIENT.role, { email: CLIENT.email }),
    insertUser("task12-super-admin", "super_admin")
  ]);
  await ProjectModel.create({
    _id: projectId,
    name: "Task 12 Villa",
    clientId: null,
    clientName: "Priya Shah",
    clientEmail: "client@example.test",
    clientEmailNormalized: "client@example.test",
    clientMobile: "9000000000",
    clientAddress: "Bengaluru",
    initiatingDesignerId: null,
    assignedEstimatorId: ESTIMATOR.id,
    assignedDesignerIds: [],
    managerId: null,
    status: "planning",
    location: "Bengaluru",
    plannedStartAt: BASE_TIME,
    plannedEndAt: new Date("2026-11-24T10:00:00.000Z"),
    createdAt: BASE_TIME,
    updatedAt: BASE_TIME
  });
  await ProjectAccessGrantModel.create({
    _id: "task12-admin-grant",
    projectId,
    userId: ADMIN.id,
    module: "projects",
    source: "admin_initiator",
    accessRequestId: null,
    grantedById: "task12-super-admin",
    active: true,
    grantedAt: BASE_TIME,
    revokedAt: null,
    revokedById: null,
    revocationReason: null,
    createdAt: BASE_TIME,
    updatedAt: BASE_TIME
  });
  await LeadModel.create({
    _id: leadId,
    projectId,
    ownerId: ESTIMATOR.id,
    clientName: "Priya Shah",
    clientEmail: "Client@Example.TEST",
    clientMobile: "9000000000",
    projectName: "Task 12 Villa",
    location: "Bengaluru",
    propertyType: "villa",
    source: "admin_project",
    stage: "qualified",
    nextAction: "prepare estimate",
    nextActionAt: BASE_TIME,
    createdAt: BASE_TIME,
    updatedAt: BASE_TIME
  });
  await EstimateModel.create({
    _id: estimateId,
    leadId,
    ownerId: ESTIMATOR.id,
    projectId,
    version: estimateVersion,
    designLifecycleVersion: 0,
    designFrozenAt: null,
    status: overrides.estimateStatus ?? "draft",
    propertyType: "villa",
    rooms: [],
    scopes: ["interiors"],
    lineItems: [{
      catalogueId: "task12-line",
      roomName: "Living Room",
      specification: "Premium finish",
      unit: "sqft",
      rate: total,
      quantity: 1,
      included: true,
      amount: total
    }],
    subtotal: total,
    gst: 0,
    total,
    approvalRequired: false,
    assignedManagerId: null,
    assignedDesignerId: null,
    submittedAt: null,
    sentToClientAt: null,
    clientDecisionAt: null,
    reviews: [],
    notifications: [],
    createdAt: BASE_TIME,
    updatedAt: BASE_TIME
  });
  return { projectId, leadId, estimateId, estimateVersion };
}

async function seedConfiguredPublication() {
  const fixture = await seedPublication({ total: 118 });
  await AiEstimatorKnowledgeBasketModel.collection.insertOne({
    _id: "publication-basket", name: "Painting", displayOrder: 1, status: "active",
    version: 1, dependencyEpoch: 0, updatedAt: BASE_TIME
  } as never);
  await AiEstimatorKnowledgeSubBasketModel.collection.insertOne({
    _id: "publication-sub-basket", basketId: "publication-basket", name: "Walls", displayOrder: 1,
    version: 1, dependencyEpoch: 0, updatedAt: BASE_TIME
  } as never);
  await AiEstimatorKnowledgeUomModel.collection.insertOne({
    _id: "publication-uom", code: "SQFT", name: "Square feet", decimalScale: 0, status: "active",
    version: 1, dependencyEpoch: 0, updatedAt: BASE_TIME
  } as never);
  await AiEstimatorKnowledgeMainLineModel.collection.insertOne({
    _id: "publication-main-line", basketId: "publication-basket", subBasketId: "publication-sub-basket",
    name: "Wall painting", displayOrder: 1, itemType: "main_line", status: "active", version: 1,
    dependencyEpoch: 0, activeRevisionId: "publication-revision", draftRevisionId: null
  } as never);
  await AiEstimatorKnowledgeRevisionModel.collection.insertOne({
    _id: "publication-revision", mainLineId: "publication-main-line", status: "active", version: 1,
    completeness: { percentage: 100, sections: [] }
  } as never);
  await AiEstimatorKnowledgeSectionModel.collection.insertOne({
    _id: "publication-overview", mainLineId: "publication-main-line", revisionId: "publication-revision",
    sectionKey: "overview", payload: { uomId: "publication-uom" }
  } as never);
  await EstimateModel.updateOne({ _id: fixture.estimateId }, { $set: {
    selectedMainBasketIds: ["publication-basket"],
    lineItems: [{
      id: "publication-estimate-line", source: "configuration", itemType: "main_line",
      classification: "standard", catalogueId: "publication-main-line", roomId: "room-one",
      roomName: "Living Room", mainBasketId: "publication-basket", subBasketId: "publication-sub-basket",
      mainLineId: "publication-main-line", revisionId: "publication-revision",
      sourceItemStatus: "active", sourceRevisionStatus: "active", sourceItemVersion: 1,
      sourceRevisionVersion: 1, uomId: "publication-uom", uomCode: "SQFT", uomDecimalScale: 0,
      mainBasketName: "Painting", subBasketName: "Walls", mainLineName: "Wall painting",
      uomName: "Square feet", specification: null, unit: "Square feet", ratePaise: 10_000,
      rate: 100, quantity: 1, included: true, amountPaise: 10_000, amount: 100
    }],
    subtotal: 100, gst: 18, total: 118,
    subtotalPaise: 10_000, gstPaise: 1_800, totalPaise: 11_800
  } });
  return fixture;
}

async function seedPmcPublication() {
  const fixture = await seedConfiguredPublication();
  await AiEstimatorKnowledgeSectionModel.collection.insertOne({
    _id: "publication-advanced", mainLineId: "publication-main-line", revisionId: "publication-revision",
    sectionKey: "advanced", applicability: "configured", payload: { pmcMarginBps: 2000,
      modeCalculations: { pmc: { baseRatePaise: 10000, lowQuantityLimit: "0", impactBps: 0 } } }
  } as never);
  await savePmcPricing(fixture.estimateId);
  return fixture;
}

async function savePmcPricing(estimateId: string) {
  const saved = (await EstimateModel.findById(estimateId).lean())!;
  const totals = { subtotal: 20, gst: 3.60, total: 24, subtotalPaise: 2000, gstPaise: 360, totalPaise: 2400, roundOffPaise: 40 };
  const payments = buildEstimatePmcPayments(saved.lineItems.map(row => ({ ...row,
    classification: "special", pricingMode: "pmc", rateSource: "configuration", pmcVendorPayable: true,
    rate: 20, ratePaise: 2000, amount: 20, amountPaise: 2000,
    pmcMarginSnapshot: { pmcMarginBps: 2000, pmcMarginAmountPaise: 2000, vendorAmountPaise: 10000 } })), totals);
  await EstimateModel.updateOne({ _id: estimateId }, { $set: { ...payments, ...totals } });
}

function createHarness(input: {
  storage: EstimateClientReviewStorage;
  mailer: EstimateMailer;
  now: () => Date;
  audit?: AuditService;
  deliverInitial?: (roundId: string) => Promise<EstimateClientReviewSummary>;
}) {
  const audit = input.audit ?? createAuditService(createMongoRepository());
  // Commercial/lease tests use synthetic PDF bytes. Projection/rendition safety has its own integration suite.
  const renditions = { async readForRound(round: { _id?: string; id?: string }) {
    const stored = await EstimateClientReviewRoundModel.findById(round._id ?? round.id).select("+pdfStorageReference").lean();
    if (!stored) throw new Error("Synthetic published fixture missing.");
    return { filename: stored.pdfFilename, mimeType: "application/pdf" as const, bytes: await input.storage.read(stored.pdfStorageReference) };
  } };
  const reviews = createEstimateClientReviewService({ storage: input.storage, renditions });
  const delivery = createEstimateDeliveryService({
    renditions,
    reviews,
    storage: input.storage,
    mailer: input.mailer,
    portalUrl: "https://lisno.example/client",
    audit,
    now: input.now
  });
  const pdfInputs: EstimatePdfInput[] = [];
  const publication = createEstimatePublicationService({
    pdf: {
      async generate(pdfInput) {
        pdfInputs.push(structuredClone(pdfInput));
        return {
          bytes: Buffer.from(
            `%PDF-1.7\nestimate=${pdfInput.id};version=${pdfInput.version};total=${pdfInput.total}\n%%EOF`
          ),
          filename: `task12-estimate-v${pdfInput.version}.pdf`
        };
      }
    },
    storage: input.storage,
    reviews,
    audit,
    deliverInitial: input.deliverInitial ?? delivery.deliverInitial,
    now: input.now
  });
  return { audit, reviews, delivery, publication, pdfInputs };
}

function publicationInput(fixture: Awaited<ReturnType<typeof seedPublication>>) {
  return {
    estimateId: fixture.estimateId,
    leadId: fixture.leadId,
    actorId: ESTIMATOR.id,
    expectedEstimateVersion: fixture.estimateVersion,
    expectedStatus: "draft" as const,
    submittedAt: BASE_TIME
  };
}

function expectApiError(error: unknown, code: string, status: number) {
  expect(error).toBeInstanceOf(ApiError);
  expect(error).toMatchObject({ code, status });
}

async function selectedRound(roundId: string) {
  return EstimateClientReviewRoundModel.findById(roundId)
    .select("+pdfStorageReference")
    .lean();
}

describe("Estimate publication and delivery on a Mongo replica set", () => {
  it("persists exactly the rendered proposal metadata and retains it through detail and delivery retries", async () => {
    const fixture = await seedPublication();
    await LeadModel.collection.updateOne({ _id: fixture.leadId }, { $set: { projectNumber: "Lisno000047" } });
    const original = (await EstimateModel.findById(fixture.estimateId).lean())!;
    const storage = createReviewStorage();
    const mail = createSequencedMailer([{ kind: "failed", failureCode: "MAIL_TEMPORARY_FAILURE" }, { kind: "sent" }]);
    let clock = new Date("2026-12-31T18:45:00Z");
    const harness = createHarness({ storage: storage.storage, mailer: mail.mailer, now: () => new Date(clock) });
    const published = await harness.publication.publishEstimateToClient(publicationInput(fixture));
    const stored = await selectedRound(published.clientReview.id);
    const expected = createEstimateProposal({ issuedAt: clock, projectNumber: "Lisno000047", estimateId: fixture.estimateId,
      lineItems: original.lineItems });
    expect(expected).toMatchObject({
      templateVersion: "lisno-proposal-v2", defaultsVersion: 2, reference: "Lisno000047", issuedAt: clock.toISOString(),
      terms: { validityDays: 15, materials: [{ area: "Living Room", specification: "Premium finish" }] }
    });
    expect(harness.pdfInputs[0].proposal).toEqual(expected);
    expect(stored!.estimateSnapshot.proposal).toEqual(expected);
    expect(expected.validUntil).toBe("2027-01-16");
    expect((await harness.reviews.detail(ADMIN, published.clientReview.id)).estimateSnapshot.proposal).toEqual(expected);
    const originalBytes = Buffer.from(storage.objects.get(stored!.pdfStorageReference)!);
    clock = new Date("2027-01-03T12:00:00Z");
    await LeadModel.collection.updateOne({ _id: fixture.leadId }, { $set: { projectNumber: "Lisno000048" } });
    await harness.delivery.retry(ESTIMATOR, { estimateId: fixture.estimateId, roundId: published.clientReview.id, version: published.clientReview.version });
    expect(harness.pdfInputs).toHaveLength(1);
    expect(await EstimateClientReviewRoundModel.countDocuments()).toBe(1);
    expect((await selectedRound(published.clientReview.id))!.estimateSnapshot.proposal).toEqual(expected);
    expect(mail.attachments).toHaveLength(2);
    expect(mail.attachments.every(bytes => bytes.equals(originalBytes))).toBe(true);
    expect(storage.objects.get(stored!.pdfStorageReference)).toEqual(originalBytes);
  });

  it("rejects a saved project reference changed after rendering and cleans only the unused PDF", async () => {
    const fixture = await seedPublication();
    await LeadModel.collection.updateOne({ _id: fixture.leadId }, { $set: { projectNumber: "Lisno000047" } });
    const storage = createReviewStorage(1);
    const mail = createSequencedMailer();
    const harness = createHarness({ storage: storage.storage, mailer: mail.mailer, now: () => new Date(BASE_TIME) });
    const pending = harness.publication.publishEstimateToClient(publicationInput(fixture)).catch((error: unknown) => error);
    await storage.savesReached;
    await LeadModel.collection.updateOne({ _id: fixture.leadId }, { $set: { projectNumber: "Lisno000048" } });
    storage.releaseSaves();
    expectApiError(await pending, "ESTIMATE_PUBLICATION_CONFLICT", 409);
    expect(await EstimateClientReviewRoundModel.countDocuments()).toBe(0);
    expect(await EstimateModel.findById(fixture.estimateId).lean()).toMatchObject({ status: "draft", version: fixture.estimateVersion });
    expect(storage.deleted).toEqual(storage.saved);
    expect(storage.objects.size).toBe(0);
    expect(mail.calls).toHaveLength(0);
  });

  it.each(["pmc", "sub_vendor", "in_house"] as const)("freezes %s mode pricing and excludes recommendation origins", async (pricingMode) => {
    const fixture = await seedConfiguredPublication();
    await AiEstimatorKnowledgeSectionModel.collection.insertOne({
      _id: "publication-advanced", mainLineId: "publication-main-line", revisionId: "publication-revision",
      sectionKey: "advanced", applicability: "configured", payload: { pmcMarginBps: 2000, subVendorMarginBps: 0, modeCalculations: {
        pmc: { baseRatePaise: 10_000, lowQuantityLimit: "0", impactBps: 0 },
        sub_vendor: { baseRatePaise: 10_000, lowQuantityLimit: "0", impactBps: 0 },
        in_house_labor: { baseRatePaise: 3001, startingMarkupBps: 0, lowQuantityLimit: "0", impactBps: 0 },
        in_house_material: { baseRatePaise: 6999, startingMarkupBps: 0, lowQuantityLimit: "0", impactBps: 0 }
      } }
    } as never);
    await EstimateModel.updateOne({ _id: fixture.estimateId }, { $set: {
      "lineItems.0.classification": "special", "lineItems.0.pricingMode": pricingMode,
      ...(pricingMode === "pmc" ? { "lineItems.0.pmcVendorPayable": true } : {}),
      "lineItems.0.rateSource": "configuration", "lineItems.0.recommendationSourceMainLineIds": ["source-line"]
    } });
    if (pricingMode === "pmc") await savePmcPricing(fixture.estimateId);
    const storage = createReviewStorage();
    const mail = createSequencedMailer();
    const harness = createHarness({ storage: storage.storage, mailer: mail.mailer, now: () => new Date(BASE_TIME) });
    const published = await harness.publication.publishEstimateToClient(publicationInput(fixture));
    const frozen = await selectedRound(published.clientReview.id);
    expect(frozen!.estimateSnapshot.lineItems[0]).toMatchObject({ pricingMode, rateSource: "configuration", ratePaise: pricingMode === "pmc" ? 2000 : 10000 });
    expect(frozen!.estimateSnapshot.lineItems[0].pmcVendorPayable).toBe(pricingMode === "pmc" ? true : undefined);
    expect(frozen!.estimateSnapshot.lineItems[0]).not.toHaveProperty("recommendationSourceMainLineIds");
    const detail = await harness.reviews.detail(ADMIN, published.clientReview.id);
    expect(detail.estimateSnapshot.lineItems[0]).toMatchObject({ pricingMode, rateSource: "configuration" });
    if (pricingMode === "pmc") {
      expect(frozen!.estimateSnapshot.pmcPaymentSummary?.customerTotalPayablePaise).toBe(12400);
      expect(detail.estimateSnapshot.pmcPaymentSummary).toEqual(frozen!.estimateSnapshot.pmcPaymentSummary);
      expect(detail.estimateSnapshot.lineItems[0]?.pmcPaymentSplit).toEqual(frozen!.estimateSnapshot.lineItems[0]?.pmcPaymentSplit);
      expect(mail.calls[0]?.total).toBe(24);
      expect(harness.pdfInputs[0]?.pmcPaymentSummary).toEqual(frozen!.estimateSnapshot.pmcPaymentSummary);
      expect(JSON.stringify(frozen!.estimateSnapshot)).not.toContain("pmcMarginSnapshot");
    }
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "publication-advanced" },
      { $set: { "payload.modeCalculations.pmc.baseRatePaise": 999_999 } });
    expect((await selectedRound(published.clientReview.id))!.estimateSnapshot.lineItems[0])
      .toMatchObject({ pricingMode, rateSource: "configuration", ratePaise: pricingMode === "pmc" ? 2000 : 10000 });
  });

  it("requires a saved complete PMC split for new publications without creating artifacts", async () => {
    const fixture = await seedPmcPublication();
    await EstimateModel.updateOne({ _id: fixture.estimateId }, { $unset: { pmcPaymentSummary: "", "lineItems.0.pmcPaymentSplit": "" } });
    const storage = createReviewStorage();
    const mail = createSequencedMailer();
    const harness = createHarness({ storage: storage.storage, mailer: mail.mailer, now: () => new Date(BASE_TIME) });
    await expect(harness.publication.publishEstimateToClient(publicationInput(fixture))).rejects.toMatchObject({ code: "ESTIMATE_INCOMPLETE" });
    expect(harness.pdfInputs).toHaveLength(0);
    expect(storage.saved).toHaveLength(0);
    expect(await EstimateClientReviewRoundModel.countDocuments()).toBe(0);
    expect(mail.calls).toHaveLength(0);
  });

  it.each(["draft", "ready_for_client"] as const)("rejects a margin-only PMC Configuration change while rendering a %s estimate and cleans the unissued artifact", async expectedStatus => {
    const fixture = await seedPmcPublication();
    await EstimateModel.updateOne({ _id: fixture.estimateId }, { $set: { status: expectedStatus } });
    const storage = createReviewStorage(1);
    const mail = createSequencedMailer();
    const harness = createHarness({ storage: storage.storage, mailer: mail.mailer, now: () => new Date(BASE_TIME) });
    const pending = harness.publication.publishEstimateToClient({ ...publicationInput(fixture), expectedStatus }).catch((error: unknown) => error);
    await storage.savesReached;
    await AiEstimatorKnowledgeSectionModel.collection.updateOne({ _id: "publication-advanced" }, { $set: { "payload.pmcMarginBps": 1500 } });
    storage.releaseSaves();
    expectApiError(await pending, "ESTIMATE_CONFIGURATION_CHANGED", 409);
    expect(await EstimateClientReviewRoundModel.countDocuments()).toBe(0);
    expect(storage.deleted).toEqual(storage.saved);
    expect(mail.calls).toHaveLength(0);
    const saved = await EstimateModel.findById(fixture.estimateId).lean();
    expect(saved).toMatchObject({ totalPaise: 2400, pmcPaymentSummary: { customerTotalPayablePaise: 12400 } });
  });

  it("rejects stale configuration-derived publication prices without replacing customer totals", async () => {
    const fixture = await seedConfiguredPublication();
    await AiEstimatorKnowledgeSectionModel.collection.insertOne({
      _id: "publication-advanced", mainLineId: "publication-main-line", revisionId: "publication-revision",
      sectionKey: "advanced", applicability: "configured", payload: { pmcMarginBps: 0, subVendorMarginBps: 0, modeCalculations: { sub_vendor: { baseRatePaise: 20_001 } } }
    } as never);
    await EstimateModel.updateOne({ _id: fixture.estimateId }, { $set: {
      "lineItems.0.pricingMode": "sub_vendor", "lineItems.0.rateSource": "configuration"
    } });
    const storage = createReviewStorage();
    const mail = createSequencedMailer();
    const harness = createHarness({ storage: storage.storage, mailer: mail.mailer, now: () => new Date(BASE_TIME) });
    await expect(harness.publication.publishEstimateToClient(publicationInput(fixture)))
      .rejects.toMatchObject({ status: 409, code: "ESTIMATE_CONFIGURATION_CHANGED" });
    expect(await EstimateClientReviewRoundModel.countDocuments({ estimateId: fixture.estimateId })).toBe(0);
    expect(await EstimateModel.findById(fixture.estimateId).lean()).toMatchObject({ status: "draft", totalPaise: 11_800 });
    expect(mail.calls).toHaveLength(0);
    await EstimateModel.updateOne({ _id: fixture.estimateId }, { $set: { "lineItems.0.rateSource": "manual" } });
    const published = await harness.publication.publishEstimateToClient(publicationInput(fixture));
    expect((await selectedRound(published.clientReview.id))!.estimateSnapshot.lineItems[0])
      .toMatchObject({ rateSource: "manual", ratePaise: 10_000 });
  });

  it.each([
    ["draft", []],
    ["draft", ["source-false-ceiling"]],
    ["ready_for_client", []],
    ["ready_for_client", ["source-false-ceiling"]]
  ] as const)("publishes configured %s lines with draft recommendation origins %j", async (estimateStatus, recommendationSourceMainLineIds) => {
    const fixture = await seedConfiguredPublication();
    await LeadModel.updateOne({ _id: fixture.leadId }, { $set: { location: "", budgetMin: null, budgetMax: null } });
    await ProjectModel.updateOne({ _id: fixture.projectId }, { $set: { location: "", clientAddress: "" } });
    await EstimateModel.updateOne({ _id: fixture.estimateId }, { $set: {
      status: estimateStatus, "lineItems.0.recommendationSourceMainLineIds": [...recommendationSourceMainLineIds]
    } });
    const original = await EstimateModel.findById(fixture.estimateId).lean();
    const { recommendationSourceMainLineIds: _origins, ...frozenFields } = original!.lineItems[0]!;
    const storage = createReviewStorage();
    const mail = createSequencedMailer();
    const harness = createHarness({ storage: storage.storage, mailer: mail.mailer, now: () => new Date(BASE_TIME) });
    const published = await harness.publication.publishEstimateToClient({ ...publicationInput(fixture), expectedStatus: estimateStatus });
    expect(await EstimateClientReviewRoundModel.countDocuments({ estimateId: fixture.estimateId })).toBe(1);
    const frozen = await selectedRound(published.clientReview.id);
    expect(frozen).toMatchObject({ deliveryStatus: "sent", estimateSnapshot: { location: "", subtotalPaise: 10_000, gstPaise: 1_800, totalPaise: 11_800 } });
    expect(frozen!.estimateSnapshot.lineItems).toEqual([frozenFields]);
    expect(frozen!.estimateSnapshot.lineItems[0]).not.toHaveProperty("recommendationSourceMainLineIds");
    const saved = await EstimateModel.findById(fixture.estimateId).lean();
    expect(saved).toMatchObject({ status: "sent_to_client", lineItems: [{ recommendationSourceMainLineIds: [...recommendationSourceMainLineIds] }] });
    expect(saved!.lineItems).toEqual(original!.lineItems);
    expect(storage.saved).toHaveLength(1);
    expect(storage.objects.size).toBe(1);
    expect(storage.deleted).toHaveLength(0);
    expect(mail.calls).toHaveLength(1);
    expect((await AuditEventModel.find().lean()).map(({ action }) => action).sort()).toEqual([
      "estimate_client_response_task_assigned", "estimate_client_review_published", "estimate_email_delivery_sent", "lead_updated"
    ]);
  });

  it.each(["draft", "ready_for_client"] as const)("publishes and approves a %s estimate after initiation without location or budgets", async (estimateStatus) => {
    await insertProjectInitiationDefault();
    const fixture = await seedPublication({ estimateStatus });
    const repository = createMongoRepository();
    const audit = createAuditService(repository);
    const initiated = await createAdminProjectService(repository, audit, () => new Date(BASE_TIME)).initiate(ESTIMATOR, {
      clientName: CLIENT.name, clientEmail: CLIENT.email, clientMobile: "9000000000",
      projectName: "Project without location", propertyType: "villa", leadTemperature: "warm", nextActionType: "site_visit",
      nextActionAt: BASE_TIME.toISOString(), salesManagerId: ADMIN.id
    });
    const leadId = initiated.lead!.id;
    await EstimateModel.updateOne({ _id: fixture.estimateId }, { $set: { leadId, projectId: initiated.id,
      estimation: { ...newQuotationLifecycle(), status: estimateStatus } } });
    // The publication fixture begins after this specific project invitation was accepted.
    await ProjectModel.updateOne({ _id: initiated.id }, { $set: { clientId: CLIENT.id } });
    expect(await ProjectModel.findById(initiated.id).lean()).toMatchObject({ location: "", clientAddress: "" });
    expect(await LeadModel.findById(leadId).lean()).toMatchObject({ location: "", budgetMin: null, budgetMax: null });

    const storage = createReviewStorage();
    const mail = createSequencedMailer();
    const harness = createHarness({ storage: storage.storage, mailer: mail.mailer, audit, now: () => new Date(BASE_TIME) });
    const input = { ...publicationInput(fixture), leadId, expectedStatus: estimateStatus, approveSales: true };
    const published = await harness.publication.publishEstimateToClient(input);
    await expect(harness.publication.publishEstimateToClient(input))
      .rejects.toMatchObject({ code: "ESTIMATE_PUBLICATION_CONFLICT", status: 409 });
    expect(await EstimateModel.findById(fixture.estimateId).lean()).toMatchObject({
      status: "sent_to_client", projectId: initiated.id, version: fixture.estimateVersion
    });
    expect(await EstimateClientReviewRoundModel.countDocuments({ estimateId: fixture.estimateId })).toBe(1);
    const frozen = await selectedRound(published.clientReview.id);
    expect(frozen).toMatchObject({
      projectId: initiated.id, leadId, sendGeneration: 1, deliveryStatus: "sent",
      estimateSnapshot: { location: "", projectName: "Project without location" }
    });
    expect(harness.pdfInputs).toHaveLength(1);
    expect(harness.pdfInputs[0]!.lead.location).toBe("");
    expect(storage.saved).toHaveLength(1);
    expect(storage.deleted).toHaveLength(0);
    expect(storage.objects.size).toBe(1);
    expect(mail.calls).toHaveLength(1);
    expect(mail.attachments).toEqual([storage.objects.get(String(frozen!.pdfStorageReference))]);
    for (const action of ["estimate_client_response_task_assigned", "estimate_client_review_published", "estimate_email_delivery_sent"]) {
      expect(await AuditEventModel.countDocuments({ action })).toBe(1);
    }
    const decision = createEstimateDecisionService({
      audit, reviews: harness.reviews,
      estimateDesigns: { async approvalReadinessForDecision() { throw new Error("Commercial approval does not require design readiness."); } },
      now: () => new Date(BASE_TIME)
    });
    await decision.decide({
      estimateId: fixture.estimateId, round: { id: published.clientReview.id, expectedVersion: published.clientReview.version },
      decision: "approve", note: "", context: { source: "client_portal", actor: CLIENT, proof: null }
    });
    expect(await EstimateModel.findById(fixture.estimateId).lean()).toMatchObject({ status: "client_approved", projectId: initiated.id });
    expect(await ProjectModel.countDocuments({ _id: initiated.id })).toBe(1);
    expect(await ProjectModel.findById(initiated.id).lean()).toMatchObject({ location: "", clientAddress: "" });
    expect((await selectedRound(published.clientReview.id))?.estimateSnapshot.location).toBe("");
  });

  it("freezes configured classifications in the published round independently of item type and money", async () => {
    const fixture = await seedPublication({ total: 197 });
    await AiEstimatorKnowledgeBasketModel.collection.insertOne({
      _id: "basket-a" as never, name: "Painting", displayOrder: 1, status: "active", version: 1
    });
    await AiEstimatorKnowledgeUomModel.collection.insertOne({
      _id: "uom-nos" as never, name: "Number", code: "NOS", decimalScale: 0, status: "active", version: 1
    });
    await AiEstimatorKnowledgeMainLineModel.collection.insertOne({
      _id: "temporary-a" as never, basketId: "basket-a", subBasketId: null, name: "Special coating", displayOrder: 1,
      itemType: "temporary", status: "active", version: 1, activeRevisionId: "revision-temporary-a"
    });
    await AiEstimatorKnowledgeRevisionModel.collection.insertOne({
      _id: "revision-temporary-a" as never, mainLineId: "temporary-a", status: "active", version: 1, revisionNumber: 1
    });
    const section = { mainLineId: "temporary-a", revisionId: "revision-temporary-a", version: 1, applicability: "configured" };
    await AiEstimatorKnowledgeSectionModel.collection.insertMany([
      { ...section, _id: "temp-overview" as never, sectionKey: "overview",
        payload: { uomId: "uom-nos", applicableTiers: ["signature"], clientVisible: true } },
      { ...section, _id: "temp-pricing" as never, sectionKey: "advanced", payload: { subVendorMarginBps: 0,
        modeCalculations: { sub_vendor: { baseRatePaise: 7_003, lowQuantityLimit: "0", impactBps: 0 } } } }
    ]);
    const source = (await resolveEstimatorCatalogueLines(["temporary-a"])).get("temporary-a")!;
    const selectedMainBasketClassifications = [
      { mainBasketId: "basket-a", classification: "special" },
      { mainBasketId: "basket-b", classification: "standard" },
      { mainBasketId: "basket-c", classification: "special" }
    ];
    await EstimateModel.updateOne({ _id: fixture.estimateId }, { $set: {
      rooms: [{ id: "room-one", typeId: "living", label: "Living room" }, { id: "room-two", typeId: "master", label: "Bedroom" }],
      selectedMainBasketIds: ["basket-a", "basket-b", "basket-c"],
      selectedMainBasketClassifications,
      lineItems: [
        {
          id: "estimate-line-temporary", source: "configuration", itemType: "temporary",
          classification: "special", catalogueId: "temporary-a", roomId: "room-one",
          roomName: "Living room", specification: null, rate: 70.03,
          ratePaise: 7_003, quantity: 1, included: true, amount: 70.03, amountPaise: 7_003,
          mainLineId: "temporary-a", ...customCostCurrentFields(source), customizationType: "standard",
          modeTier: "signature", pricingMode: "sub_vendor", rateSource: "configuration"
        },
        {
          id: "estimate-line-main", source: "configuration", itemType: "main_line",
          classification: "standard", catalogueId: "main-b", roomId: "room-two",
          roomName: "Bedroom", specification: null, unit: "sqft", rate: 48.5,
          ratePaise: 4_850, quantity: 2, included: true, amount: 97, amountPaise: 9_700,
          mainBasketId: "basket-b", subBasketId: "sub-b", mainLineId: "main-b",
          revisionId: "revision-main-b", uomId: "uom-sqft", mainBasketName: "Joinery",
          subBasketName: "Cabinets", mainLineName: "Bedroom wardrobe shutters", uomName: "Square feet"
        }
      ],
      subtotal: 167.03, gst: 30.07, total: 197,
      subtotalPaise: 16_703, gstPaise: 3_007, totalPaise: 19_700, roundOffPaise: -10
    } });
    const storage = createReviewStorage();
    const mail = createSequencedMailer();
    const harness = createHarness({ storage: storage.storage, mailer: mail.mailer, now: () => new Date(BASE_TIME) });
    const review = await estimateItemReviews.request(ESTIMATOR, fixture.estimateId, {
      kind: "price", lineId: "estimate-line-temporary", expectedEstimateVersion: fixture.estimateVersion, idempotencyKey: "request-coating"
    });
    await expect(harness.publication.publishEstimateToClient(publicationInput(fixture))).rejects.toMatchObject({
      status: 409, code: "ESTIMATE_ITEM_APPROVAL_REQUIRED", fields: { lineId: "estimate-line-temporary", roomId: "room-one" }
    });
    expect(harness.pdfInputs).toHaveLength(0);
    expect(storage.saved).toHaveLength(0);
    expect(mail.calls).toHaveLength(0);
    expect(await EstimateClientReviewRoundModel.countDocuments()).toBe(0);
    const administrator: PublicUser = { id: "task12-super-admin", name: "Price reviewer",
      email: "task12-super-admin@example.test", role: "super_admin" };
    const approved = await estimateItemReviews.decide(administrator, review.id, {
      decision: "approve", expectedVersion: review.version, idempotencyKey: "approve-coating"
    });
    expect(approved).toMatchObject({ status: "approved", price: { amountPaise: 7_003, ratePaise: 7_003 } });
    await EstimateModel.updateOne({ _id: fixture.estimateId }, { $set: { status: "ready_for_client" } });
    const published = await harness.publication.publishEstimateToClient({
      ...publicationInput(fixture), expectedStatus: "ready_for_client"
    });
    const frozen = await selectedRound(published.clientReview.id);
    expect(frozen?.estimateSnapshot).toMatchObject({
      selectedMainBasketClassifications,
      lineItems: [
        { id: "estimate-line-temporary", itemType: "temporary", classification: "special", amountPaise: 7_003 },
        { id: "estimate-line-main", itemType: "main_line", mainLineName: "Bedroom wardrobe shutters",
          classification: "standard", amountPaise: 9_700 }
      ],
      subtotalPaise: 16_703, gstPaise: 3_007, totalPaise: 19_700, roundOffPaise: -10
    });
    const detail = await harness.reviews.detail(ADMIN, published.clientReview.id);
    expect(detail.estimateSnapshot).toMatchObject({ subtotalPaise: 16_703, gstPaise: 3_007, totalPaise: 19_700, roundOffPaise: -10 });
    expect(detail.estimateSnapshot.selectedMainBasketClassifications).toEqual(selectedMainBasketClassifications);
    expect(detail.estimateSnapshot.lineItems.map((line) => line.classification)).toEqual(["special", "standard"]);
    await EstimateModel.updateOne({ _id: fixture.estimateId }, { $set: {
      "selectedMainBasketClassifications.0.classification": "standard",
      "lineItems.0.classification": "standard"
    } });
    expect((await selectedRound(published.clientReview.id))?.estimateSnapshot).toMatchObject({
      selectedMainBasketClassifications,
      lineItems: [{ classification: "special" }, { classification: "standard" }]
    });
  });

  it("fences current configured masters and Main Line while publishing a draft estimate", async () => {
    const fixture = await seedConfiguredPublication();
    const storage = createReviewStorage();
    const mail = createSequencedMailer();
    const harness = createHarness({ storage: storage.storage, mailer: mail.mailer,
      now: () => new Date(BASE_TIME) });
    const published = await harness.publication.publishEstimateToClient(publicationInput(fixture));
    expect(published.estimate).toMatchObject({ status: "sent_to_client" });
    expect((await selectedRound(published.clientReview.id))?.estimateSnapshot.lineItems[0]).toMatchObject({
      mainLineId: "publication-main-line", revisionId: "publication-revision", mainLineName: "Wall painting"
    });
    const line = await AiEstimatorKnowledgeMainLineModel.findById("publication-main-line").lean();
    expect(line).toMatchObject({ version: 1, dependencyEpoch: 1 });
    for (const [model, id] of [
      [AiEstimatorKnowledgeBasketModel, "publication-basket"],
      [AiEstimatorKnowledgeSubBasketModel, "publication-sub-basket"],
      [AiEstimatorKnowledgeUomModel, "publication-uom"]
    ] as const) {
      const master = await model.findById(id).lean();
      expect(master).toMatchObject({ version: 1, dependencyEpoch: 1, updatedAt: BASE_TIME });
    }
    expect(mail.calls).toHaveLength(1);
  });

  it("rejects a Configuration edit after PDF preflight and removes the unused snapshot", async () => {
    const fixture = await seedConfiguredPublication();
    const storage = createReviewStorage(1);
    const mail = createSequencedMailer();
    const harness = createHarness({ storage: storage.storage, mailer: mail.mailer,
      now: () => new Date(BASE_TIME) });
    const pending = harness.publication.publishEstimateToClient(publicationInput(fixture))
      .catch((error: unknown) => error);
    await storage.savesReached;
    await AiEstimatorKnowledgeMainLineModel.updateOne({ _id: "publication-main-line" }, {
      $set: { name: "Updated wall painting" }, $inc: { version: 1 }
    });
    storage.releaseSaves();
    const error = await pending;
    expectApiError(error, "ESTIMATE_CONFIGURATION_CHANGED", 409);
    expect(await EstimateClientReviewRoundModel.countDocuments()).toBe(0);
    expect(await EstimateModel.findById(fixture.estimateId).lean()).toMatchObject({
      status: "draft", version: fixture.estimateVersion
    });
    expect(storage.saved).toHaveLength(1);
    expect(storage.deleted).toEqual(storage.saved);
    expect(storage.objects.size).toBe(0);
    expect(mail.calls).toHaveLength(0);
  });

  it("rejects a concurrent UOM rename after PDF preflight before freezing the review", async () => {
    const fixture = await seedConfiguredPublication();
    const storage = createReviewStorage(1);
    const mail = createSequencedMailer();
    const harness = createHarness({ storage: storage.storage, mailer: mail.mailer,
      now: () => new Date(BASE_TIME) });
    const pending = harness.publication.publishEstimateToClient(publicationInput(fixture))
      .catch((error: unknown) => error);
    await storage.savesReached;
    await AiEstimatorKnowledgeUomModel.updateOne({ _id: "publication-uom" }, {
      $set: { name: "Renamed square feet" }, $inc: { version: 1 }
    });
    storage.releaseSaves();
    const error = await pending;
    expectApiError(error, "ESTIMATE_CONFIGURATION_CHANGED", 409);
    expect(await EstimateClientReviewRoundModel.countDocuments()).toBe(0);
    expect(await EstimateModel.findById(fixture.estimateId).lean()).toMatchObject({
      status: "draft", version: fixture.estimateVersion
    });
    expect(storage.deleted).toEqual(storage.saved);
    expect(storage.objects.size).toBe(0);
    expect(mail.calls).toHaveLength(0);
  });

  it("keeps one publication, task, snapshot, compatibility effect, and mail under a simultaneous duplicate submit", async () => {
    const fixture = await seedPublication();
    const storage = createReviewStorage(2);
    const mail = createSequencedMailer();
    const harness = createHarness({
      storage: storage.storage,
      mailer: mail.mailer,
      now: () => new Date(BASE_TIME)
    });
    const input = publicationInput(fixture);

    const attempts = [
      harness.publication.publishEstimateToClient(input),
      harness.publication.publishEstimateToClient(input)
    ];
    const settledPromise = Promise.allSettled(attempts);
    await storage.savesReached;
    storage.releaseSaves();
    const settled = await settledPromise;

    const fulfilled = settled.filter(
      (result): result is PromiseFulfilledResult<
        Awaited<(typeof attempts)[number]>
      > => result.status === "fulfilled"
    );
    expect(fulfilled).toHaveLength(2);
    expect(new Set(fulfilled.map(({ value }) => value.clientReview.id)).size)
      .toBe(1);
    expect(await EstimateClientReviewRoundModel.countDocuments({
      estimateId: fixture.estimateId
    })).toBe(1);
    const [round] = await EstimateClientReviewRoundModel.find({
      estimateId: fixture.estimateId
    }).select("+pdfStorageReference").lean();
    expect(round).toMatchObject({
      sendGeneration: 1,
      estimateVersion: fixture.estimateVersion,
      assignedAdminId: ADMIN.id,
      status: "pending",
      deliveryStatus: "sent",
      estimateSnapshot: { location: "Bengaluru" }
    });
    expect(storage.saved).toHaveLength(2);
    expect(storage.deleted).toHaveLength(1);
    expect(storage.objects.size).toBe(1);
    expect(storage.objects.has(String(round!.pdfStorageReference))).toBe(true);
    expect(mail.calls).toHaveLength(1);
    expect(mail.attachments).toEqual([
      storage.objects.get(String(round!.pdfStorageReference))
    ]);

    const estimate = await EstimateModel.findById(fixture.estimateId).lean();
    expect(estimate).toMatchObject({ status: "sent_to_client", version: 3 });
    expect(estimate!.reviews).toHaveLength(1);
    expect(estimate!.notifications).toHaveLength(1);
    const lead = await LeadModel.findById(fixture.leadId).lean();
    expect(lead).toMatchObject({
      stage: "estimate_sent",
      nextAction: "client estimate decision",
      nextActionSource: "workflow",
      stageEnteredAt: BASE_TIME, health: { calculatedAt: expect.any(Date) }
    });
    // One stage change, one row; the fixture's unlisted legacy stage is recorded as no previous stage.
    expect(await LeadStageTransitionModel.find().lean()).toMatchObject([{
      _id: expect.stringMatching(/^lead-stage-/), leadId: fixture.leadId, fromStage: null, toStage: "estimate_sent",
      occurredAt: BASE_TIME, actorId: ESTIMATOR.id, salesOwnerId: ESTIMATOR.id, source: "estimate_published", activityId: null
    }]);
    expect(await LeadStageTransitionModel.countDocuments()).toBe(1);
    const auditActions = (await AuditEventModel.find().lean())
      .map(({ action }) => action)
      .sort();
    expect(auditActions).toEqual([
      "estimate_client_response_task_assigned",
      "estimate_client_review_published",
      "estimate_email_delivery_sent", "lead_updated"
    ]);
  });

  it("completes initial delivery when the Client decides before the first lease is acquired", async () => {
    const fixture = await seedPublication();
    const storage = createReviewStorage();
    const mail = createSequencedMailer();
    const initialDeliveryReached = deferred<string>();
    const releaseInitialDelivery = deferred<void>();
    let harness!: ReturnType<typeof createHarness>;
    harness = createHarness({
      storage: storage.storage,
      mailer: mail.mailer,
      now: () => new Date(BASE_TIME),
      deliverInitial: async (roundId) => {
        initialDeliveryReached.resolve(roundId);
        await releaseInitialDelivery.promise;
        return harness.delivery.deliverInitial(roundId, ESTIMATOR.id);
      }
    });
    const publication = harness.publication.publishEstimateToClient(
      publicationInput(fixture)
    );
    const roundId = await initialDeliveryReached.promise;
    const publishedRound = await EstimateClientReviewRoundModel.findById(roundId)
      .lean();
    const decision = createEstimateDecisionService({
      audit: harness.audit,
      reviews: harness.reviews,
      estimateDesigns: {
        async approvalReadinessForDecision() {
          throw new Error("Request changes does not inspect approval readiness.");
        }
      },
      now: () => new Date(BASE_TIME)
    });

    await decision.decide({
      estimateId: fixture.estimateId,
      round: {
        id: roundId,
        expectedVersion: publishedRound!.version
      },
      decision: "request_changes",
      note: "Please revise.",
      context: { source: "client_portal", actor: CLIENT, proof: null }
    });
    expect(await EstimateClientReviewRoundModel.findById(roundId).lean())
      .toMatchObject({
        status: "changes_requested",
        deliveryStatus: "queued",
        deliveryAttemptGeneration: 1,
        deliveryAttemptCount: 0
      });

    releaseInitialDelivery.resolve();
    const result = await publication;
    const completedRound = await EstimateClientReviewRoundModel.findById(roundId)
      .select("+pdfStorageReference")
      .lean();

    expect(result.clientReview).toMatchObject({
      id: roundId,
      status: "changes_requested",
      deliveryStatus: "sent",
      deliveryAttemptCount: 1
    });
    expect(completedRound).toMatchObject({
      status: "changes_requested",
      deliveryStatus: "sent",
      deliveryAttemptGeneration: 1,
      deliveryAttemptCount: 1,
      deliveryLeaseExpiresAt: null
    });
    expect(mail.calls).toHaveLength(1);
    expect(mail.attachments).toEqual([
      storage.objects.get(String(completedRound!.pdfStorageReference))
    ]);
    expect(await AuditEventModel.countDocuments({
      action: "estimate_email_delivery_sent"
    })).toBe(1);
  });

  it("marks initial delivery disabled when the Client decides before the status update", async () => {
    const fixture = await seedPublication();
    const storage = createReviewStorage();
    const initialDeliveryReached = deferred<string>();
    const releaseInitialDelivery = deferred<void>();
    let harness!: ReturnType<typeof createHarness>;
    harness = createHarness({
      storage: storage.storage,
      mailer: { deliveryKind: "disabled" },
      now: () => new Date(BASE_TIME),
      deliverInitial: async (roundId) => {
        initialDeliveryReached.resolve(roundId);
        await releaseInitialDelivery.promise;
        return harness.delivery.deliverInitial(roundId, ESTIMATOR.id);
      }
    });
    const publication = harness.publication.publishEstimateToClient(
      publicationInput(fixture)
    );
    const roundId = await initialDeliveryReached.promise;
    const publishedRound = await EstimateClientReviewRoundModel.findById(roundId)
      .lean();
    const decision = createEstimateDecisionService({
      audit: harness.audit,
      reviews: harness.reviews,
      estimateDesigns: {
        async approvalReadinessForDecision() {
          throw new Error("Request changes does not inspect approval readiness.");
        }
      },
      now: () => new Date(BASE_TIME)
    });

    await decision.decide({
      estimateId: fixture.estimateId,
      round: {
        id: roundId,
        expectedVersion: publishedRound!.version
      },
      decision: "request_changes",
      note: "Please revise.",
      context: { source: "client_portal", actor: CLIENT, proof: null }
    });
    expect(await EstimateClientReviewRoundModel.findById(roundId).lean())
      .toMatchObject({
        status: "changes_requested",
        deliveryStatus: "queued",
        deliveryAttemptGeneration: 1,
        deliveryAttemptCount: 0
      });

    releaseInitialDelivery.resolve();
    const result = await publication;
    const completedRound = await EstimateClientReviewRoundModel.findById(roundId)
      .lean();

    expect(result.clientReview).toMatchObject({
      id: roundId,
      status: "changes_requested",
      deliveryStatus: "disabled",
      deliveryAttemptCount: 0
    });
    expect(completedRound).toMatchObject({
      portalAvailableAt: expect.any(Date),
      status: "changes_requested",
      deliveryStatus: "disabled",
      deliveryAttemptGeneration: 1,
      deliveryAttemptCount: 0,
      deliveryAttemptedAt: null,
      deliveryLeaseExpiresAt: null,
      deliveredAt: null,
      deliveryFailureCode: null
    });
    expect(await AuditEventModel.countDocuments({
      action: { $in: [
        "estimate_email_delivery_sent",
        "estimate_email_delivery_failed",
        "estimate_email_retry_requested"
      ] }
    })).toBe(0);
  });

  it("rejects stale and above-threshold draft publication while allowing the exact approved send once", async () => {
    const fixture = await seedPublication({
      estimateStatus: "ready_for_client",
      total: 1_500_001
    });
    const storage = createReviewStorage();
    const mail = createSequencedMailer();
    const harness = createHarness({
      storage: storage.storage,
      mailer: mail.mailer,
      now: () => new Date(BASE_TIME)
    });

    const settled = await Promise.allSettled([
      harness.publication.publishEstimateToClient({
        ...publicationInput(fixture),
        expectedStatus: "ready_for_client"
      }),
      harness.publication.publishEstimateToClient({
        ...publicationInput(fixture),
        expectedEstimateVersion: fixture.estimateVersion - 1,
        expectedStatus: "ready_for_client"
      })
    ]);

    expect(settled.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    expect(settled.filter(({ status }) => status === "rejected")).toHaveLength(1);
    expect(await EstimateClientReviewRoundModel.countDocuments()).toBe(1);
    expect(await EstimateModel.countDocuments({ status: "sent_to_client" })).toBe(1);
    expect(mail.calls).toHaveLength(1);
    expect(storage.objects.size).toBe(1);
  });

  it("preserves generation one bytes and metadata when an edited Estimate publishes generation two", async () => {
    const fixture = await seedPublication();
    await LeadModel.collection.updateOne({ _id: fixture.leadId }, { $set: { stage: "estimate_in_progress" } });
    const storage = createReviewStorage();
    const mail = createSequencedMailer();
    let clock = new Date(BASE_TIME);
    const harness = createHarness({
      storage: storage.storage,
      mailer: mail.mailer,
      now: () => new Date(clock)
    });
    const stageHistory = () => LeadStageTransitionModel.find({ leadId: fixture.leadId }).sort({ occurredAt: 1, _id: 1 }).lean();
    const firstTransition = {
      _id: expect.stringMatching(/^lead-stage-/), leadId: fixture.leadId, fromStage: "estimate_in_progress",
      toStage: "estimate_sent", occurredAt: BASE_TIME, actorId: ESTIMATOR.id, salesOwnerId: ESTIMATOR.id, source: "estimate_published", activityId: null
    };

    const first = await harness.publication.publishEstimateToClient(
      publicationInput(fixture)
    );
    expect(await stageHistory()).toMatchObject([firstTransition]);
    expect(await stageHistory()).toHaveLength(1);
    expect(await LeadModel.findById(fixture.leadId).lean()).toMatchObject({
      stage: "estimate_sent", stageEnteredAt: BASE_TIME, nextActionSource: "workflow"
    });
    const republishedAt = new Date("2026-08-26T10:00:00.000Z");
    const decidedAt = new Date("2026-08-27T10:00:00.000Z");
    const firstRound = await selectedRound(first.clientReview.id);
    const firstReference = String(firstRound!.pdfStorageReference);
    const firstBytes = Buffer.from(storage.objects.get(firstReference)!);
    const firstMetadata = {
      sendGeneration: firstRound!.sendGeneration,
      estimateVersion: firstRound!.estimateVersion,
      pdfFilename: firstRound!.pdfFilename,
      pdfByteSize: firstRound!.pdfByteSize,
      pdfSha256: firstRound!.pdfSha256,
      pdfStorageReference: firstReference
    };

    const decision = createEstimateDecisionService({
      audit: harness.audit,
      reviews: harness.reviews,
      estimateDesigns: {
        async approvalReadinessForDecision() {
          throw new Error("Request changes does not inspect approval readiness.");
        }
      },
      now: () => new Date(BASE_TIME)
    });
    await decision.decide({
      estimateId: fixture.estimateId,
      round: {
        id: first.clientReview.id,
        expectedVersion: first.clientReview.version
      },
      decision: "request_changes",
      note: "Please revise.",
      context: { source: "client_portal", actor: CLIENT, proof: null }
    });
    await EstimateModel.updateOne(
      {
        _id: fixture.estimateId,
        status: "client_changes_requested",
        version: 4
      },
      {
        $set: {
          status: "draft",
          total: 1_475_000,
          subtotal: 1_475_000,
          "lineItems.0.rate": 1_475_000,
          "lineItems.0.amount": 1_475_000
        },
        $inc: { version: 1 }
      }
    );

    const duringRevision = await harness.reviews.listClientEstimates(CLIENT, fixture.estimateId);
    expect(duringRevision).toHaveLength(1);
    expect(duringRevision[0]).toMatchObject({
      status: "draft", total: firstRound!.estimateSnapshot.total, rooms: [], scopes: firstRound!.estimateSnapshot.scopes,
      publishedReview: { id: first.clientReview.id, status: "changes_requested", canDecide: false, decisionNote: "Please revise." }
    });
    await expect(harness.reviews.currentClientFeedbackForEstimate(ESTIMATOR, fixture.estimateId))
      .resolves.toMatchObject({ note: "Please revise.", reviewRoundId: first.clientReview.id });

    clock = republishedAt;
    const second = await harness.publication.publishEstimateToClient({
      ...publicationInput(fixture),
      expectedEstimateVersion: 5
    });
    clock = new Date(BASE_TIME);
    // Republishing at the same stage refreshes the next action but adds no history and keeps the stage date.
    expect(await stageHistory()).toHaveLength(1);
    expect(await LeadModel.findById(fixture.leadId).lean()).toMatchObject({
      stage: "estimate_sent", stageEnteredAt: BASE_TIME, nextActionAt: republishedAt, nextActionSource: "workflow"
    });
    const secondRound = await selectedRound(second.clientReview.id);
    const reloadedFirst = await selectedRound(first.clientReview.id);
    const secondReference = String(secondRound!.pdfStorageReference);
    const expectedSecondBytes = Buffer.from(
      `%PDF-1.7\nestimate=${fixture.estimateId};version=5;total=1475000\n%%EOF`
    );

    expect(reloadedFirst).toMatchObject(firstMetadata);
    await expect(storage.storage.read(firstReference)).resolves.toEqual(firstBytes);
    expect(secondRound).toMatchObject({
      sendGeneration: 2,
      estimateVersion: 5,
      pdfStorageReference: secondReference,
      pdfByteSize: expectedSecondBytes.byteLength,
      pdfSha256: sha256Hex(expectedSecondBytes)
    });
    expect(secondReference).not.toBe(firstReference);
    expect(secondRound!.pdfSha256).not.toBe(firstRound!.pdfSha256);
    expect(storage.objects.has(secondReference)).toBe(true);
    await expect(storage.storage.read(secondReference)).resolves.toEqual(
      expectedSecondBytes
    );
    expect(storage.objects.get(secondReference)).not.toEqual(firstBytes);
    expect([...storage.objects.keys()].sort()).toEqual(
      [firstReference, secondReference].sort()
    );
    expect(storage.saved).toHaveLength(2);
    expect(storage.deleted).toHaveLength(0);
    expect(await EstimateClientReviewRoundModel.countDocuments()).toBe(2);
    expect(mail.calls).toHaveLength(2);
    expect(mail.attachments).toEqual([firstBytes, expectedSecondBytes]);
    const submittedAgain = await harness.reviews.listClientEstimates(CLIENT, fixture.estimateId);
    expect(submittedAgain[0]).toMatchObject({ total: 1_475_000, publishedReview: { id: second.clientReview.id, canDecide: true, estimateVersion: 5 } });
    await expect(harness.reviews.currentClientFeedbackForEstimate(ESTIMATOR, fixture.estimateId)).resolves.toBeNull();
    await expect(decision.decide({
      estimateId: fixture.estimateId,
      round: { id: first.clientReview.id, expectedVersion: first.clientReview.version },
      decision: "approve", note: "", context: { source: "client_portal", actor: CLIENT, proof: null }
    })).rejects.toMatchObject({ code: "ESTIMATE_NOT_REVIEWABLE", status: 409 });
    expect(await stageHistory()).toHaveLength(1);
    const approving = createEstimateDecisionService({
      audit: harness.audit,
      reviews: harness.reviews,
      estimateDesigns: { async approvalReadinessForDecision() { throw new Error("Not inspected by this approval."); } },
      now: () => new Date(decidedAt)
    });
    await approving.decide({
      estimateId: fixture.estimateId,
      round: { id: second.clientReview.id, expectedVersion: second.clientReview.version },
      decision: "approve", note: "", context: { source: "client_portal", actor: CLIENT, proof: null }
    });
    expect(await stageHistory()).toMatchObject([firstTransition, {
      _id: expect.stringMatching(/^lead-stage-/), leadId: fixture.leadId, fromStage: "estimate_sent", toStage: "won",
      occurredAt: decidedAt, actorId: CLIENT.id, source: "estimate_decision", activityId: null
    }]);
    expect(await stageHistory()).toHaveLength(2);
    expect(await LeadModel.findById(fixture.leadId).lean()).toMatchObject({
      stage: "won", stageEnteredAt: decidedAt, nextActionSource: "workflow"
    });
    expect((await harness.reviews.listClientEstimates(CLIENT, fixture.estimateId))[0])
      .toMatchObject({ status: "client_approved", total: 1_475_000, publishedReview: { id: second.clientReview.id, canDecide: false } });
  });

  it("rolls back publication and deletes the saved snapshot when a transactional audit fails", async () => {
    const fixture = await seedPublication();
    const storage = createReviewStorage();
    const mail = createSequencedMailer();
    const baseAudit = createAuditService(createMongoRepository());
    const audit: AuditService = {
      ...baseAudit,
      async appendInMongoTransaction(event, session) {
        if (event.action === "estimate_client_response_task_assigned") {
          throw new Error("injected publication audit failure");
        }
        return baseAudit.appendInMongoTransaction(event, session);
      }
    };
    const harness = createHarness({
      storage: storage.storage,
      mailer: mail.mailer,
      audit,
      now: () => new Date(BASE_TIME)
    });

    const error = await harness.publication
      .publishEstimateToClient(publicationInput(fixture))
      .catch((caught) => caught);

    expectApiError(error, "ESTIMATE_PUBLICATION_RECOVERY_FAILED", 500);
    expect(await EstimateClientReviewRoundModel.countDocuments()).toBe(0);
    expect(await AuditEventModel.countDocuments()).toBe(0);
    expect(await EstimateModel.findById(fixture.estimateId).lean()).toMatchObject({
      status: "draft",
      version: 3,
      reviews: [],
      notifications: []
    });
    expect(await LeadModel.findById(fixture.leadId).lean()).toMatchObject({
      stage: "qualified",
      nextAction: "prepare estimate",
      stageEnteredAt: null,
      nextActionSource: null
    });
    expect(await LeadStageTransitionModel.countDocuments()).toBe(0);
    expect(storage.saved).toHaveLength(1);
    expect(storage.deleted).toEqual(storage.saved);
    expect(storage.objects.size).toBe(0);
    expect(mail.calls).toHaveLength(0);
  });

  it("allows only one concurrent retry lease and one exact stored-byte SMTP attempt", async () => {
    const fixture = await seedPublication();
    const storage = createReviewStorage();
    const retryGate = deferred<void>();
    const retryReached = deferred<void>();
    const mail = createSequencedMailer([
      { kind: "failed", failureCode: "SMTP_REJECTED" },
      { gate: retryGate, reached: retryReached, result: { kind: "sent" } }
    ]);
    const harness = createHarness({
      storage: storage.storage,
      mailer: mail.mailer,
      now: () => new Date(BASE_TIME)
    });
    const published = await harness.publication.publishEstimateToClient(
      publicationInput(fixture)
    );
    const failed = await EstimateClientReviewRoundModel.findById(
      published.clientReview.id
    ).lean();

    const attempts = [
      harness.delivery.retry(ESTIMATOR, {
        estimateId: fixture.estimateId,
        roundId: published.clientReview.id,
        version: failed!.version
      }),
      harness.delivery.retry(ESTIMATOR, {
        estimateId: fixture.estimateId,
        roundId: published.clientReview.id,
        version: failed!.version
      })
    ];
    const settledPromise = Promise.allSettled(attempts);
    await retryReached.promise;
    retryGate.resolve();
    const settled = await settledPromise;

    const fulfilled = settled.filter(({ status }) => status === "fulfilled");
    const rejected = settled.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected"
    );
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expectApiError(rejected[0]!.reason, "ESTIMATE_EMAIL_RETRY_CONFLICT", 409);
    expect((rejected[0]!.reason as Error).message).toBe(
      "Email delivery state changed. Refresh and try again."
    );
    const round = await EstimateClientReviewRoundModel.findById(
      published.clientReview.id
    ).select("+pdfStorageReference").lean();
    expect(round).toMatchObject({
      deliveryStatus: "sent",
      deliveryAttemptGeneration: 2,
      deliveryAttemptCount: 2
    });
    expect(mail.calls).toHaveLength(2);
    expect(mail.attachments[1]).toEqual(
      storage.objects.get(String(round!.pdfStorageReference))
    );
    expect(await AuditEventModel.countDocuments({
      action: "estimate_email_retry_requested"
    })).toBe(1);
    expect(await AuditEventModel.countDocuments({
      action: "estimate_email_delivery_sent"
    })).toBe(1);
    expect((await EstimateModel.findById(fixture.estimateId).lean())!.version)
      .toBe(fixture.estimateVersion);
  });

  it("recovers a committed queued publication that was never leased with one exact stored-byte retry", async () => {
    const fixture = await seedPublication();
    const storage = createReviewStorage();
    const mail = createSequencedMailer();
    const harness = createHarness({
      storage: storage.storage,
      mailer: mail.mailer,
      now: () => new Date(BASE_TIME),
      deliverInitial: async (roundId) => ({
        id: roundId,
        sendGeneration: 1,
        estimateVersion: fixture.estimateVersion,
        version: 1,
        deliveryStatus: "queued",
        deliveryAttemptCount: 0,
        deliveredAt: null,
        status: "pending"
      })
    });
    const published = await harness.publication.publishEstimateToClient(
      publicationInput(fixture)
    );
    const queued = await EstimateClientReviewRoundModel.findById(
      published.clientReview.id
    ).select("+pdfStorageReference").lean();
    expect(queued).toMatchObject({
      deliveryStatus: "queued",
      deliveryAttemptGeneration: 1,
      deliveryAttemptCount: 0,
      deliveryAttemptedAt: null,
      deliveryLeaseExpiresAt: null,
      version: 1,
      status: "pending"
    });
    expect(mail.calls).toHaveLength(0);

    const attempts = [
      harness.delivery.retry(ESTIMATOR, {
        estimateId: fixture.estimateId,
        roundId: published.clientReview.id,
        version: queued!.version
      }),
      harness.delivery.retry(ESTIMATOR, {
        estimateId: fixture.estimateId,
        roundId: published.clientReview.id,
        version: queued!.version
      })
    ];
    const settled = await Promise.allSettled(attempts);

    const fulfilled = settled.filter(({ status }) => status === "fulfilled");
    const rejected = settled.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected"
    );
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expectApiError(rejected[0]!.reason, "ESTIMATE_EMAIL_RETRY_CONFLICT", 409);
    const recovered = await EstimateClientReviewRoundModel.findById(
      published.clientReview.id
    ).select("+pdfStorageReference").lean();
    expect(recovered).toMatchObject({
      deliveryStatus: "sent",
      deliveryAttemptGeneration: 2,
      deliveryAttemptCount: 1,
      deliveryLeaseExpiresAt: null,
      version: 3,
      status: "pending"
    });
    expect(mail.calls).toHaveLength(1);
    expect(mail.attachments).toEqual([
      storage.objects.get(String(recovered!.pdfStorageReference))
    ]);
    expect(await AuditEventModel.countDocuments({
      action: "estimate_email_retry_requested"
    })).toBe(1);
    expect(await AuditEventModel.countDocuments({
      action: "estimate_email_delivery_sent"
    })).toBe(1);
  });

  it("completes the exact in-flight generation after the review resolves", async () => {
    const fixture = await seedPublication();
    const storage = createReviewStorage();
    const retryGate = deferred<void>();
    const retryReached = deferred<void>();
    const mail = createSequencedMailer([
      { kind: "failed", failureCode: "SMTP_REJECTED" },
      { gate: retryGate, reached: retryReached, result: { kind: "sent" } }
    ]);
    const harness = createHarness({
      storage: storage.storage,
      mailer: mail.mailer,
      now: () => new Date(BASE_TIME)
    });
    const published = await harness.publication.publishEstimateToClient(
      publicationInput(fixture)
    );
    const failed = await EstimateClientReviewRoundModel.findById(
      published.clientReview.id
    ).lean();
    const retry = harness.delivery.retry(ESTIMATOR, {
      estimateId: fixture.estimateId,
      roundId: published.clientReview.id,
      version: failed!.version
    });

    await retryReached.promise;
    await EstimateClientReviewRoundModel.updateOne(
      { _id: published.clientReview.id, status: "pending" },
      {
        $set: {
          status: "approved",
          decision: "approve",
          decisionSource: "client_portal",
          decisionNote: "",
          decidedById: "task12-client",
          decidedAt: BASE_TIME
        },
        $inc: { version: 1 }
      }
    );
    retryGate.resolve();
    await retry;

    const round = await EstimateClientReviewRoundModel.findById(
      published.clientReview.id
    ).lean();
    expect(round).toMatchObject({
      status: "approved",
      deliveryStatus: "sent",
      deliveryAttemptGeneration: 2
    });
    expect(await AuditEventModel.countDocuments({
      action: "estimate_email_delivery_sent"
    })).toBe(1);
  });

  it("makes an older in-flight completion a telemetry and audit no-op after a newer generation finishes", async () => {
    const fixture = await seedPublication();
    const storage = createReviewStorage();
    const oldGate = deferred<void>();
    const oldReached = deferred<void>();
    const mail = createSequencedMailer([
      { kind: "failed", failureCode: "SMTP_REJECTED" },
      { gate: oldGate, reached: oldReached, result: { kind: "sent" } },
      { kind: "sent" }
    ]);
    let currentTime = new Date(BASE_TIME);
    const harness = createHarness({
      storage: storage.storage,
      mailer: mail.mailer,
      now: () => new Date(currentTime)
    });
    const published = await harness.publication.publishEstimateToClient(
      publicationInput(fixture)
    );
    const failed = await EstimateClientReviewRoundModel.findById(
      published.clientReview.id
    ).lean();
    const oldRetry = harness.delivery.retry(ESTIMATOR, {
      estimateId: fixture.estimateId,
      roundId: published.clientReview.id,
      version: failed!.version
    });

    await oldReached.promise;
    currentTime = new Date(BASE_TIME.getTime() + 31_000);
    const oldLease = await EstimateClientReviewRoundModel.findById(
      published.clientReview.id
    ).lean();
    const newer = await harness.delivery.retry(ESTIMATOR, {
      estimateId: fixture.estimateId,
      roundId: published.clientReview.id,
      version: oldLease!.version
    });
    expect(newer).toMatchObject({ deliveryStatus: "sent" });
    const roundBeforeOldCompletion = await EstimateClientReviewRoundModel.findById(
      published.clientReview.id
    ).select("+pdfStorageReference").lean();
    const auditsBeforeOldCompletion = await AuditEventModel.find()
      .sort({ _id: 1 })
      .lean();
    oldGate.resolve();
    await oldRetry;

    const roundAfterOldCompletion = await EstimateClientReviewRoundModel.findById(
      published.clientReview.id
    ).select("+pdfStorageReference").lean();
    const auditsAfterOldCompletion = await AuditEventModel.find()
      .sort({ _id: 1 })
      .lean();
    expect(roundBeforeOldCompletion).toMatchObject({
      deliveryStatus: "sent",
      deliveryAttemptGeneration: 3,
      deliveryAttemptCount: 3
    });
    expect(roundAfterOldCompletion).toEqual(roundBeforeOldCompletion);
    expect(auditsAfterOldCompletion).toEqual(auditsBeforeOldCompletion);
    expect(auditsBeforeOldCompletion.map(({ action }) => action)).toEqual(
      expect.arrayContaining([
        "estimate_email_retry_requested",
        "estimate_email_delivery_sent"
      ])
    );
    expect(auditsBeforeOldCompletion.filter(
      ({ action }) => action === "estimate_email_retry_requested"
    )).toHaveLength(2);
    expect(auditsBeforeOldCompletion.filter(
      ({ action }) => action === "estimate_email_delivery_sent"
    )).toHaveLength(1);
  });
});
