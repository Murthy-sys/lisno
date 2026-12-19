import { createEstimateProposal } from "../src/domain/estimate-proposal.js";
import { AuthorizationCoordinationModel } from "../src/models/AuthorizationCoordination.js";
import express from "express";
import request from "supertest";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";

// These route doubles have no Mongo session. Real transaction writes are covered by replica tests.
vi.mock("../src/services/lead-stage-history.js", async importOriginal => ({
  ...await importOriginal<typeof import("../src/services/lead-stage-history.js")>(),
  refreshWorkflowHealth: vi.fn().mockResolvedValue(undefined)
}));

import { createApp as createApplication } from "../src/app.js";
import { ApiError, errorHandler } from "../src/middleware/errors.js";
import { EstimateDesignDrawingModel } from "../src/models/EstimateDesignDrawing.js";
import { EstimateDesignRevisionModel } from "../src/models/EstimateDesignRevision.js";
import { EstimateClientReviewRoundModel } from "../src/models/EstimateClientReviewRound.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { LeadStageTransitionModel } from "../src/models/LeadStageTransition.js";
import { LeadModel } from "../src/models/Lead.js";
import { ProjectModel } from "../src/models/Project.js";
import { ProjectInitiationDefaultsModel } from "../src/models/ProjectInitiationDefaults.js";
import { ProjectAccessGrantModel } from "../src/models/ProjectAccessGrant.js";
import { UserModel } from "../src/models/User.js";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createEstimatesRouter } from "../src/routes/estimates.js";
import { newEstimationLifecycle, newQuotationLifecycle } from "../src/domain/estimation-lifecycle.js";
import * as projectNumbers from "../src/services/project-number.service.js";
import { createLeadService } from "../src/services/lead.service.js";
import { createAuditService } from "../src/services/audit.service.js";
import { demoSeedData } from "../src/seed/data.js";
import { developmentDemoAuthentication } from "./helpers/development-demo-authentication.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

const createApp = (dependencies: Parameters<typeof createApplication>[0]) =>
  createApplication({
    ...dependencies,
    developmentDemoAuthorization: developmentDemoAuthentication()
  });

const LEAD_SECRET = "lead-test-secret-with-enough-entropy";
const app = createApp({ repository: createMemoryRepository(demoSeedData), auth: { jwtSecret: LEAD_SECRET, jwtExpiresInSeconds: 900 } });

async function salesToken() {
  const response = await request(app).post("/api/v1/auth/login").send({ email: "sales@lisno.example", password: "LisnoDemo2026!" });
  return response.body.data.token as string;
}

const lead = { clientName: "Ramesh Nair", clientEmail: "ramesh@example.com", clientMobile: "9876500000", projectName: "Prestige Lakeside", location: "Bengaluru", propertyType: "3BHK", budgetMin: 1000000, budgetMax: 1400000, source: "Referral", nextAction: "Call client", nextActionAt: "2026-08-01T10:00:00.000Z" };

const CHARACTERIZATION_NOW = "2026-08-17T12:00:00.000Z";
const CHARACTERIZATION_INTAKE = { projectNumber: null, nativePlace: null, tentativeBudget: null, closureTentativeDate: null, category: null, languagesKnown: [], preferredLanguage: null,
  siteAddress: null, possessionDate: null, roomsInScope: [], decisionMakers: null, referredByName: null, leadTemperature: null, budgetBand: null, floorPlan: null };
const CHARACTERIZATION_LEAD = {
  ...CHARACTERIZATION_INTAKE,
  id: "lead-aurora",
  ownerId: "user-estimator-sales",
  projectId: null,
  clientName: "Rhea Kapoor",
  clientEmail: "client@aurora.example",
  clientMobile: "+91 90000 00000",
  projectName: "Aurora",
  location: "Pune",
  propertyType: "villa",
  budgetMin: null,
  budgetMax: null,
  source: "referral",
  stage: "new_lead" as const,
  nextAction: "site visit",
  nextActionAt: "2026-09-01T10:00:00.000Z",
  builder: null,
  areaSqft: null,
  targetHandoverAt: null,
  notes: null,
  latestActivityAt: null,
  stageEnteredAt: null,
  lostReason: null,
  competitorName: null,
  nextActionSource: null,
  // No stage date and no follow-up: the lead carries no score yet.
  health: null,
  createdAt: "2026-07-30T12:00:00.000Z",
  updatedAt: "2026-07-30T12:00:00.000Z"
};
/** The comparison card before any closed deal exists. */
const CHARACTERIZATION_BENCHMARK = { stage: "new_lead", daysInStage: 18, wonMedianDays: null, wonSample: 0,
  lostMedianDays: null, lostSample: 0, minimumSample: 5, suggestion: null };
const characterizationHealth = (score: number, band: string, factors: object) =>
  ({ score, band, factors, bandSince: CHARACTERIZATION_NOW, progressBasis: "default", calculatedAt: CHARACTERIZATION_NOW });
const CHARACTERIZATION_LEAD_BODY = {
  clientName: "Asha Rao",
  clientEmail: "asha@example.com",
  clientMobile: "9999999999",
  projectName: "Aurora",
  location: "Pune",
  propertyType: "villa",
  source: "referral",
  nextAction: "site visit",
  nextActionAt: "2026-09-01T10:00:00.000Z"
};
const CHARACTERIZATION_ESTIMATE_BODY = {
  propertyType: "villa",
  rooms: [],
  scopes: ["interiors"],
  lineItems: [{
    catalogueId: "cat-paint",
    roomName: "Living",
    specification: "Primer and paint",
    unit: "sqft",
    rate: 10,
    quantity: 100,
    included: true
  }]
};

function setupLeadCharacterization(
  leadOverrides: Partial<typeof CHARACTERIZATION_LEAD> = {}
) {
  const seed = structuredClone(demoSeedData);
  seed.leads = [{ ...structuredClone(CHARACTERIZATION_LEAD), ...leadOverrides }];
  seed.leadActivities = [];
  const repository = createMemoryRepository(seed);
  const runInTransaction = vi.spyOn(repository, "runInTransaction");
  const projectGrantSpies = [
    vi.spyOn(repository, "findActiveProjectAccessGrant"),
    vi.spyOn(repository, "listProjectsForUserInModule"),
    vi.spyOn(repository, "pageProjectsForUserInModule")
  ] as const;
  const app = createApp({
    repository,
    auth: { jwtSecret: LEAD_SECRET, jwtExpiresInSeconds: 900 },
    clock: () => new Date(CHARACTERIZATION_NOW)
  });
  const authorization = `Bearer ${jwt.sign(
    { id: "user-estimator-sales", role: "estimator_sales" },
    LEAD_SECRET,
    { expiresIn: 900 }
  )}`;
  const superAdminAuthorization = `Bearer ${jwt.sign(
    { id: "user-super-admin", role: "super_admin" },
    LEAD_SECRET,
    { expiresIn: 900 }
  )}`;
  return { app, authorization, superAdminAuthorization, repository, runInTransaction, projectGrantSpies };
}

function estimateFixture(overrides: Record<string, unknown> = {}) {
  return {
    _id: "estimate-draft",
    leadId: "lead-aurora",
    ownerId: "user-estimator-sales",
    version: 1,
    designLifecycleVersion: 0,
    designFrozenAt: null,
    status: "draft",
    propertyType: "villa",
    rooms: [],
    scopes: ["interiors"],
    lineItems: [],
    subtotal: 0,
    gst: 0,
    total: 0,
    approvalRequired: false,
    assignedManagerId: null,
    assignedDesignerId: null,
    submittedAt: null,
    sentToClientAt: null,
    clientDecisionAt: null,
    projectId: null,
    reviews: [],
    notifications: [],
    ...overrides
  } as Record<string, any>;
}

function estimateDocument(overrides: Record<string, unknown> = {}) {
  const document = estimateFixture(overrides);
  Object.defineProperty(document, "set", {
    value: vi.fn((fields: Record<string, unknown>) => Object.assign(document, fields)),
    enumerable: false
  });
  document.save = vi.fn(async () => document);
  document.toObject = () => Object.fromEntries(
    Object.entries(document).filter(([key]) => key !== "save" && key !== "toObject")
  );
  return document;
}

function plainEstimateRecord(record: Record<string, any>) {
  return Object.fromEntries(
    Object.entries(record).filter(([key]) => key !== "save" && key !== "toObject")
  );
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const nested of Object.values(value as Record<string, unknown>)) {
      deepFreeze(nested);
    }
    Object.freeze(value);
  }
  return value;
}

function immutableEstimateSnapshot(record: Record<string, any>) {
  return deepFreeze(structuredClone(plainEstimateRecord(record)));
}

function estimateDto(record: Record<string, any>) {
  const { _id, ...plain } = plainEstimateRecord(record);
  return JSON.parse(JSON.stringify({ selectedMainBasketClassifications: [], projectNumber: null, ...plain, id: _id }));
}

const CLIENT_REVIEW_SUMMARY = {
  id: "estimate-client-review-round-1",
  sendGeneration: 1,
  estimateVersion: 1,
  version: 2,
  deliveryStatus: "disabled" as const,
  deliveryAttemptCount: 0,
  deliveredAt: null,
  status: "pending" as const
};

function setupEstimateRouteCollaborators(actorOverride: Record<string, unknown> = {}) {
  const actor = {
    id: "user-estimator-sales",
    name: "Sales User",
    email: "sales@lisno.example",
    role: "estimator_sales" as const,
    ...actorOverride
  };
  const publication = {
    publishEstimateToClient: vi.fn()
  };
  const reviews = {
    listClientEstimates: vi.fn(async () => []),
    currentClientFeedbackForEstimate: vi.fn(async () => null),
    currentSummaryForEstimate: vi.fn(async () => null),
    currentRoundForClientEstimate: vi.fn(async () => null),
    readClientPdf: vi.fn()
  };
  const decisions = {
    decide: vi.fn()
  };
  const app = express();
  app.use(express.json());
  app.use(
    "/api/v1",
    createEstimatesRouter(
      {
        authenticate: vi.fn(async () => actor)
      } as never,
      {
        get: vi.fn(async () => structuredClone(CHARACTERIZATION_LEAD))
      } as never,
      { generate: vi.fn() } as never,
      {} as never,
      {} as never,
      publication as never,
      decisions as never,
      reviews as never
    )
  );
  app.use(errorHandler);
  return { app, publication, decisions, reviews };
}

describe("lead API", () => {
  it("stores Estimator-confirmed city separately from free-text location and permits correction before project linkage", async () => {
    const token = await salesToken();
    const created = await request(app).post("/api/v1/leads").set("Authorization", `Bearer ${token}`)
      .send({ ...lead, clientEmail: "city-lead@example.test", cityName: "  Pune  " }).expect(201);
    expect(created.body.data).toMatchObject({ location: "Bengaluru", cityName: "Pune", cityKey: "pune" });
    const id = created.body.data.id as string;
    const changed = await request(app).patch(`/api/v1/leads/${id}`).set("Authorization", `Bearer ${token}`)
      .send({ cityName: "Mumbai" }).expect(200);
    expect(changed.body.data).toMatchObject({ cityName: "Mumbai", cityKey: "mumbai" });
  });

  it("creates, lists, updates and logs an owner activity", async () => {
    const token = await salesToken();
    const created = await request(app).post("/api/v1/leads").set("Authorization", `Bearer ${token}`).send(lead).expect(201);
    expect(created.body.data).toMatchObject({ ownerId: "user-estimator-sales", stage: "new_lead", clientName: "Ramesh Nair" });
    const id = created.body.data.id as string;
    const fetched = await request(app).get(`/api/v1/leads/${id}`).set("Authorization", `Bearer ${token}`).expect(200);
    expect(fetched.body.data).toMatchObject({ id, ownerId: "user-estimator-sales", clientName: "Ramesh Nair" });
    const nextActionDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
    await request(app).post(`/api/v1/leads/${id}/activities`).set("Authorization", `Bearer ${token}`).send({ type: "call", outcome: "reached", note: "Confirmed site visit", nextActionType: "meeting", nextActionDate, stage: "negotiation", expectedStage: "new_lead" }).expect(201);
    const listed = await request(app).get("/api/v1/leads?search=nair&stage=negotiation&limit=20&offset=0").set("Authorization", `Bearer ${token}`).expect(200);
    expect(listed.body.data.items).toHaveLength(1);
    const activities = await request(app).get(`/api/v1/leads/${id}/activities`).set("Authorization", `Bearer ${token}`).expect(200);
    expect(activities.body.data.items[0]).toMatchObject({ note: "Confirmed site visit" });
  });
});

describe("lead and owner-estimate route characterizations", () => {
  it("publishes a low-value draft through the shared immutable publication service", async () => {
    const { app, publication } = setupEstimateRouteCollaborators();
    const estimate = estimateDocument({
      lineItems: [{ ...CHARACTERIZATION_ESTIMATE_BODY.lineItems[0], amount: 1000 }],
      subtotal: 1000,
      gst: 180,
      total: 1180
    });
    vi.spyOn(EstimateModel, "findOne").mockReturnValue(query(estimate) as never);
    vi.spyOn(LeadModel, "updateOne").mockResolvedValue({
      matchedCount: 1,
      modifiedCount: 1
    } as never);
    const publishedEstimate = {
      ...estimateDto(estimate),
      approvalRequired: false,
      status: "sent_to_client",
      submittedAt: CHARACTERIZATION_NOW,
      sentToClientAt: CHARACTERIZATION_NOW
    };
    publication.publishEstimateToClient.mockResolvedValue({
      estimate: publishedEstimate,
      clientReview: CLIENT_REVIEW_SUMMARY
    });

    const response = await request(app)
      .post("/api/v1/leads/lead-aurora/estimate/submit")
      .set("Authorization", "Bearer route-test")
      .expect(200);

    expect(publication.publishEstimateToClient).toHaveBeenCalledOnce();
    expect(publication.publishEstimateToClient).toHaveBeenCalledWith({
      estimateId: "estimate-draft",
      leadId: "lead-aurora",
      actorId: "user-estimator-sales",
      expectedEstimateVersion: 1,
      expectedStatus: "draft",
      approveSales: false,
      submittedAt: expect.any(Date)
    });
    expect(response.body).toEqual({
      data: { ...publishedEstimate, clientReview: CLIENT_REVIEW_SUMMARY }
    });
    expect(estimate.save).not.toHaveBeenCalled();
  });

  it.each([
    [2, "/api/v1/leads/lead-aurora/estimate/submit"],
    [2, "/api/v1/estimates/estimate-draft/send-client"],
    [3, "/api/v1/leads/lead-aurora/estimate/submit"],
    [3, "/api/v1/estimates/estimate-draft/send-client"]
  ] as const)("rejects body-less version %i publication at %s without side effects", async (version, endpoint) => {
    const { app, publication } = setupEstimateRouteCollaborators();
    const estimation = version === 3 ? newQuotationLifecycle() : newEstimationLifecycle();
    const estimate = estimateDocument({ estimation, projectId: "project-aurora" });
    vi.spyOn(EstimateModel, "findOne").mockReturnValue(query(estimate) as never);

    const response = await request(app).post(endpoint)
      .set("Authorization", "Bearer route-test").expect(409);

    expect(response.body.error.code).toBe("ESTIMATE_VERSION_CONFLICT");
    expect(publication.publishEstimateToClient).not.toHaveBeenCalled();
    expect(estimate.save).not.toHaveBeenCalled();
  });

  it("publishes a ready high-value estimate through the same publication service", async () => {
    const { app, publication } = setupEstimateRouteCollaborators();
    const estimate = estimateDocument({
      _id: "estimate-ready",
      version: 7,
      status: "ready_for_client",
      total: 1_800_000
    });
    vi.spyOn(EstimateModel, "findOne").mockReturnValue(query(estimate) as never);
    vi.spyOn(LeadModel, "findById").mockReturnValue(query(CHARACTERIZATION_LEAD) as never);
    const updateLead = vi.spyOn(LeadModel, "updateOne").mockResolvedValue({
      matchedCount: 1,
      modifiedCount: 1
    } as never);
    const publishedEstimate = {
      ...estimateDto(estimate),
      status: "sent_to_client",
      sentToClientAt: CHARACTERIZATION_NOW
    };
    publication.publishEstimateToClient.mockResolvedValue({
      estimate: publishedEstimate,
      clientReview: CLIENT_REVIEW_SUMMARY
    });

    const response = await request(app)
      .post("/api/v1/estimates/estimate-ready/send-client")
      .set("Authorization", "Bearer route-test")
      .expect(200);

    expect(publication.publishEstimateToClient).toHaveBeenCalledWith({
      estimateId: "estimate-ready",
      leadId: "lead-aurora",
      actorId: "user-estimator-sales",
      expectedEstimateVersion: 7,
      expectedStatus: "ready_for_client",
      approveSales: false
    });
    expect(response.body).toEqual({
      data: { ...publishedEstimate, clientReview: CLIENT_REVIEW_SUMMARY }
    });
    expect(estimate.save).not.toHaveBeenCalled();
    expect(updateLead).not.toHaveBeenCalled();
  });

  it("attaches only the safe current client-review summary to an estimator read", async () => {
    const { app, reviews } = setupEstimateRouteCollaborators();
    const estimate = estimateFixture();
    vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-31T18:45:00Z"));
    vi.spyOn(EstimateModel, "findOne").mockReturnValue(query(estimate) as never);
    reviews.currentSummaryForEstimate.mockResolvedValue(CLIENT_REVIEW_SUMMARY);

    const response = await request(app)
      .get("/api/v1/leads/lead-aurora/estimate")
      .set("Authorization", "Bearer route-test")
      .expect(200);

    expect(reviews.currentSummaryForEstimate).toHaveBeenCalledWith(
      expect.objectContaining({ id: "user-estimator-sales" }),
      "estimate-draft"
    );
    expect(response.body).toEqual({
      data: { ...estimateDto(estimate), isIncomplete: false, clientReview: CLIENT_REVIEW_SUMMARY,
        proposalPreview: createEstimateProposal({ issuedAt: new Date("2026-12-31T18:30:00Z"),
          estimateId: estimate._id, projectNumber: null, lineItems: estimate.lineItems }) }
    });
    expect(JSON.stringify(response.body)).not.toMatch(
      /recipient|decisionNote|storageReference|filename|proof/i
    );
  });

  it.each([
    { decision: "approve", note: "" },
    { decision: "approve", note: "", reviewRoundId: "round", reviewRoundVersion: 0 },
    { decision: "request_changes", note: "   ", reviewRoundId: "round", reviewRoundVersion: 1 },
    { decision: "request_changes", note: "x".repeat(1001), reviewRoundId: "round", reviewRoundVersion: 1 }
  ])("rejects invalid Client review input before any decision write", async (body) => {
    const { app, decisions } = setupEstimateRouteCollaborators({ role: "client", id: "client-a" });
    await request(app).post("/api/v1/client/estimates/estimate-client-visible/decision")
      .set("Authorization", "Bearer route-test").send(body).expect(400);
    expect(decisions.decide).not.toHaveBeenCalled();
  });

  it.each([
    {
      label: "current immutable round",
      currentRound: { id: "estimate-client-review-round-1", version: 4 }
    }
  ])("binds the Client decision to the displayed $label", async ({ currentRound }) => {
    const { app, decisions, reviews } = setupEstimateRouteCollaborators({
      id: "user-client-aurora",
      name: "Aurora Client",
      email: "client@aurora.example",
      role: "client"
    });
    reviews.listClientEstimates.mockResolvedValue([{
      id: "estimate-client-visible", status: "client_changes_requested", version: 2,
      publishedReview: { id: currentRound.id, canDecide: false }
    }] as never);
    decisions.decide.mockResolvedValue({
      estimate: {
        ...estimateFixture({
          _id: "estimate-client-visible",
          status: "client_changes_requested",
          version: 2
        })
      },
      clientReview: currentRound ? {
        ...CLIENT_REVIEW_SUMMARY,
        status: "changes_requested",
        version: 5
      } : null
    });
    const session = {
      withTransaction: vi.fn(async (operation: () => Promise<unknown>) => operation()),
      endSession: vi.fn(async () => undefined)
    };
    vi.spyOn(mongoose, "startSession").mockResolvedValue(session as never);
    mockAuthorizationFence(session);
    vi.spyOn(EstimateModel, "findOne").mockReturnValue(query({
      _id: "estimate-client-visible",
      leadId: "lead-aurora",
      status: "sent_to_client"
    }) as never);
    vi.spyOn(LeadModel, "findById").mockReturnValue(query({
      _id: "lead-aurora",
      clientEmail: " CLIENT@AURORA.EXAMPLE "
    }) as never);

    const response = await request(app)
      .post("/api/v1/client/estimates/estimate-client-visible/decision")
      .set("Authorization", "Bearer route-test")
      .send({ reviewRoundId: "estimate-client-review-round-1", reviewRoundVersion: 4, decision: "request_changes", note: "Move the island." })
      .expect(200);

    expect(reviews.currentRoundForClientEstimate).not.toHaveBeenCalled();
    expect(reviews.listClientEstimates).toHaveBeenCalledWith(
      expect.objectContaining({ id: "user-client-aurora" }), "estimate-client-visible"
    );
    expect(decisions.decide).toHaveBeenCalledWith({
      estimateId: "estimate-client-visible",
      round: currentRound
        ? { id: currentRound.id, expectedVersion: currentRound.version }
        : null,
      decision: "request_changes",
      note: "Move the island.",
      context: {
        source: "client_portal",
        actor: expect.objectContaining({ id: "user-client-aurora" }),
        proof: null
      }
    });
    expect(response.body).toEqual({
      data: expect.objectContaining({
        id: "estimate-client-visible",
        status: "client_changes_requested",
        version: 2
      })
    });
    expect(response.body.data).not.toHaveProperty("clientReview");
  });

  it.each([
    {
      label: "missing estimate",
      estimate: null,
      lead: null
    },
    {
      label: "foreign Client email",
      estimate: {
        _id: "estimate-client-visible",
        leadId: "lead-foreign",
        status: "sent_to_client"
      },
      lead: {
        _id: "lead-foreign",
        clientEmail: "someone-else@example.com"
      }
    }
  ])("preserves the exact legacy not-found envelope for a $label before round lookup", async ({ estimate, lead }) => {
    const { app, decisions, reviews } = setupEstimateRouteCollaborators({
      id: "user-client-aurora",
      name: "Aurora Client",
      email: "client@aurora.example",
      role: "client"
    });
    const findEstimate = vi.spyOn(EstimateModel, "findOne").mockReturnValue(
      query(estimate) as never
    );
    const findLead = vi.spyOn(LeadModel, "findById").mockReturnValue(
      query(lead) as never
    );
    reviews.currentRoundForClientEstimate.mockRejectedValue(
      new ApiError(404, "NOT_FOUND", "The requested resource was not found.")
    );

    const response = await request(app)
      .post("/api/v1/client/estimates/estimate-client-visible/decision")
      .set("Authorization", "Bearer route-test")
      .send({ reviewRoundId: "estimate-client-review-round-1", reviewRoundVersion: 4, decision: "approve", note: "Approved." })
      .expect(404);

    expect(response.body).toEqual({
      error: { code: "ESTIMATE_NOT_FOUND", message: "Estimate not found." }
    });
    expect(findEstimate).toHaveBeenCalledWith({ _id: "estimate-client-visible" });
    if (estimate) {
      expect(findLead).toHaveBeenCalledWith("lead-foreign");
    } else {
      expect(findLead).not.toHaveBeenCalled();
    }
    expect(reviews.currentRoundForClientEstimate).not.toHaveBeenCalled();
    expect(decisions.decide).not.toHaveBeenCalled();
  });

  it("delegates a same-Client non-reviewable estimate so the shared 409 remains unchanged", async () => {
    const { app, decisions, reviews } = setupEstimateRouteCollaborators({
      id: "user-client-aurora",
      name: "Aurora Client",
      email: "client@aurora.example",
      role: "client"
    });
    vi.spyOn(EstimateModel, "findOne").mockReturnValue(query({
      _id: "estimate-client-visible",
      leadId: "lead-aurora",
      status: "client_approved"
    }) as never);
    vi.spyOn(LeadModel, "findById").mockReturnValue(query({
      _id: "lead-aurora",
      clientEmail: " Client@Aurora.Example "
    }) as never);
    reviews.currentRoundForClientEstimate.mockResolvedValue(null);
    decisions.decide.mockRejectedValue(new ApiError(
      409,
      "ESTIMATE_NOT_REVIEWABLE",
      "This estimate is no longer awaiting your review."
    ));

    const response = await request(app)
      .post("/api/v1/client/estimates/estimate-client-visible/decision")
      .set("Authorization", "Bearer route-test")
      .send({ reviewRoundId: "estimate-client-review-round-1", reviewRoundVersion: 4, decision: "approve", note: "Approved." })
      .expect(409);

    expect(response.body).toEqual({
      error: {
        code: "ESTIMATE_NOT_REVIEWABLE",
        message: "This estimate is no longer awaiting your review."
      }
    });
    expect(decisions.decide).toHaveBeenCalledOnce();
  });

  it.each([
    "clientName",
    "clientEmail",
    "clientMobile",
    "projectName",
    "location",
    "source"
  ] as const)("rejects linked Lead identity mutation for %s", async (field) => {
    const { app, authorization, runInTransaction } = setupLeadCharacterization({
      projectId: "project-admin-1"
    });
    const value = field === "clientEmail" ? "changed@example.com" : "changed";

    const response = await request(app)
      .patch("/api/v1/leads/lead-aurora")
      .set("Authorization", authorization)
      .send({ [field]: value })
      .expect(409);

    expect(response.body.error).toMatchObject({
      code: "LINKED_LEAD_IDENTITY_IMMUTABLE",
      fields: { [field]: "This field is managed by the linked project." }
    });
    expect(runInTransaction).not.toHaveBeenCalled();
  });

  it("rejects public projectId and ownerId Lead changes as unknown fields", async () => {
    const { app, authorization, runInTransaction } = setupLeadCharacterization({
      projectId: "project-admin-1"
    });

    for (const body of [
      { projectId: "project-other" },
      { ownerId: "user-other-estimator" }
    ]) {
      const response = await request(app)
        .patch("/api/v1/leads/lead-aurora")
        .set("Authorization", authorization)
        .send(body)
        .expect(400);
      expect(response.body.error.code).toBe("VALIDATION_ERROR");
    }
    expect(runInTransaction).not.toHaveBeenCalled();
  });

  it("allows live workflow fields to change on a linked Lead", async () => {
    const { app, authorization } = setupLeadCharacterization({
      projectId: "project-admin-1"
    });

    const response = await request(app)
      .patch("/api/v1/leads/lead-aurora")
      .set("Authorization", authorization)
      .send({
        propertyType: "4BHK",
        budgetMin: 1_000_000,
        budgetMax: 1_500_000,
        notes: "Prefers weekend visits"
      })
      .expect(200);

    expect(response.body.data).toMatchObject({
      projectId: "project-admin-1",
      propertyType: "4BHK",
      budgetMin: 1_000_000,
      budgetMax: 1_500_000,
      notes: "Prefers weekend visits",
      stage: "new_lead"
    });
  });

  it("copies, backfills, and protects a linked Lead project on draft save", async () => {
    const mongoSession = mockAuthorizationTransaction();
    mockNoClientReviewSummary();
    const { app, authorization } = setupLeadCharacterization({
      projectId: "project-admin-1"
    });
    vi.spyOn(LeadModel, "findById").mockReturnValue(query({ ...CHARACTERIZATION_LEAD, _id: CHARACTERIZATION_LEAD.id, projectId: "project-admin-1" }) as never);
    vi.spyOn(projectNumbers, "assignProjectNumber").mockResolvedValue("Lisno000001");
    const findProject = vi.spyOn(ProjectModel, "findById").mockReturnValue(
      query({ _id: "project-admin-1", status: "planning", assignedEstimatorId: "user-estimator-sales" }) as never
    );
    vi.spyOn(UserModel, "findOne").mockReturnValue(query({ _id: "user-estimator-sales", active: true, role: "estimator_sales" }) as never);
    const findEstimate = vi.spyOn(EstimateModel, "findOne");
    const modelSave = vi
      .spyOn(EstimateModel.prototype, "save")
      .mockImplementation(async function () { return this; });

    findEstimate.mockReturnValueOnce(query(null) as never);
    const firstSave = await request(app)
      .put("/api/v1/leads/lead-aurora/estimate")
      .set("Authorization", authorization)
      .send(CHARACTERIZATION_ESTIMATE_BODY)
      .expect(200);
    expect(firstSave.body.data.projectId).toBe("project-admin-1");

    const legacyDraft = estimateDocument({ projectId: null });
    findEstimate.mockReturnValueOnce(query(legacyDraft) as never);
    const backfilledSave = await request(app)
      .put("/api/v1/leads/lead-aurora/estimate")
      .set("Authorization", authorization)
      .send(CHARACTERIZATION_ESTIMATE_BODY)
      .expect(200);
    expect(backfilledSave.body.data.projectId).toBe("project-admin-1");

    const conflictingDraft = estimateDocument({ projectId: "project-other" });
    const conflictingBefore = immutableEstimateSnapshot(conflictingDraft);
    findEstimate.mockReturnValueOnce(query(conflictingDraft) as never);
    const conflictingSave = await request(app)
      .put("/api/v1/leads/lead-aurora/estimate")
      .set("Authorization", authorization)
      .send(CHARACTERIZATION_ESTIMATE_BODY)
      .expect(409);
    expect(conflictingSave.body.error.code).toBe("ESTIMATE_PROJECT_CONFLICT");
    expect(conflictingDraft.save).not.toHaveBeenCalled();
    expect(plainEstimateRecord(conflictingDraft)).toEqual(conflictingBefore);
    expect(modelSave).toHaveBeenCalledOnce();
    expect(modelSave).toHaveBeenCalledWith({ session: mongoSession });
    // Conflicting Lead/Estimate lineage is rejected before another Project lookup.
    expect(findProject).toHaveBeenCalledTimes(2);
    expect(findProject).toHaveBeenCalledWith("project-admin-1");
  });

  it("allows Super Admin global Lead reads and denies personal mutations before service entry", async () => {
    const { app, superAdminAuthorization, runInTransaction, projectGrantSpies } = setupLeadCharacterization();

    await request(app)
      .get("/api/v1/leads?limit=20&offset=0")
      .set("Authorization", superAdminAuthorization)
      .expect(200, {
        data: {
          items: [CHARACTERIZATION_LEAD],
          pagination: { limit: 20, offset: 0, total: 1, hasMore: false }
        }
      });
    await request(app)
      .get("/api/v1/leads/lead-aurora")
      .set("Authorization", superAdminAuthorization)
      .expect(200, { data: { ...CHARACTERIZATION_LEAD, stageHistory: [], benchmark: CHARACTERIZATION_BENCHMARK } });
    await request(app)
      .get("/api/v1/leads/lead-aurora/activities?limit=20&offset=0")
      .set("Authorization", superAdminAuthorization)
      .expect(200);

    await request(app).post("/api/v1/leads").set("Authorization", superAdminAuthorization).send({}).expect(403);
    await request(app).patch("/api/v1/leads/lead-aurora").set("Authorization", superAdminAuthorization).send({}).expect(403);
    await request(app).post("/api/v1/leads/lead-aurora/activities").set("Authorization", superAdminAuthorization).send({}).expect(403);

    expect(runInTransaction).not.toHaveBeenCalled();
    for (const spy of projectGrantSpies) expect(spy).not.toHaveBeenCalled();
  });

  it("row 66 returns the exact paginated owner lead envelope without writes", async () => {
    const { app, authorization, runInTransaction } = setupLeadCharacterization();

    const response = await request(app)
      .get("/api/v1/leads?limit=20&offset=0")
      .set("Authorization", authorization)
      .expect(200);

    expect(response.body).toEqual({
      data: {
        items: [{ ...CHARACTERIZATION_LEAD, benchmark: CHARACTERIZATION_BENCHMARK }],
        pagination: { limit: 20, offset: 0, total: 1, hasMore: false }
      }
    });
    expect(runInTransaction).not.toHaveBeenCalled();
  });

  it("row 67 creates exactly one actor-owned lead with the exact DTO", async () => {
    const { app, authorization, repository, runInTransaction } = setupLeadCharacterization();

    const response = await request(app)
      .post("/api/v1/leads")
      .set("Authorization", authorization)
      .send(CHARACTERIZATION_LEAD_BODY)
      .expect(201);
    const createdId = response.body.data.id as string;

    expect(response.body).toEqual({
      data: {
        id: expect.stringMatching(/^lead-/),
        ownerId: "user-estimator-sales",
        projectId: null,
        ...CHARACTERIZATION_LEAD_BODY,
        ...CHARACTERIZATION_INTAKE,
        cityName: null,
        cityKey: null,
        budgetMin: null,
        budgetMax: null,
        builder: null,
        areaSqft: null,
        targetHandoverAt: null,
        notes: null,
        stage: "new_lead",
        latestActivityAt: null,
        stageEnteredAt: CHARACTERIZATION_NOW,
        lostReason: null,
        competitorName: null,
        nextActionSource: "initiation",
        // A lead created this minute: first-call window open, nothing due, no contact yet.
        health: characterizationHealth(80, "green", { sla: 30, frequency: 25, interactionType: 0, progress: 25 }),
        createdAt: CHARACTERIZATION_NOW,
        updatedAt: CHARACTERIZATION_NOW
      }
    });
    const page = await repository.pageLeadsForOwner(
      "user-estimator-sales",
      {},
      { limit: 20, offset: 0 }
    );
    // The response adds the floor plan summary; the stored record has no floor plan yet.
    const { floorPlan: createdFloorPlan, ...storedLead } = response.body.data;
    expect(createdFloorPlan).toBeNull();
    expect(page.items.filter((item) => item.id === createdId)).toEqual([storedLead]);
    expect(page.total).toBe(2);
    expect(runInTransaction).toHaveBeenCalledOnce();
  });

  it("row 68 returns the exact owner lead DTO without writes", async () => {
    const { app, authorization, runInTransaction } = setupLeadCharacterization();

    const response = await request(app)
      .get("/api/v1/leads/lead-aurora")
      .set("Authorization", authorization)
      .expect(200);

    expect(response.body).toEqual({ data: { ...CHARACTERIZATION_LEAD, stageHistory: [], benchmark: CHARACTERIZATION_BENCHMARK } });
    expect(runInTransaction).not.toHaveBeenCalled();
  });

  it("row 69 starts the estimate stage exactly once and returns the exact DTO", async () => {
    const { app, authorization, repository, runInTransaction } = setupLeadCharacterization();

    const response = await request(app)
      .patch("/api/v1/leads/lead-aurora")
      .set("Authorization", authorization)
      .send({ stage: "estimate_in_progress" })
      .expect(200);
    const expected = {
      ...CHARACTERIZATION_LEAD,
      stage: "estimate_in_progress",
      stageEnteredAt: CHARACTERIZATION_NOW,
      // An 18-day-old lead with no follow-up, entering the stage now.
      health: characterizationHealth(45, "amber", { sla: 20, frequency: 0, interactionType: 0, progress: 25 }),
      updatedAt: CHARACTERIZATION_NOW
    };

    expect(response.body).toEqual({ data: expected });
    expect(await repository.findLeadById("lead-aurora")).toEqual(expected);
    expect(runInTransaction).toHaveBeenCalledOnce();
  });

  it("row 70 returns the exact empty activity page without writes", async () => {
    const { app, authorization, runInTransaction } = setupLeadCharacterization();

    const response = await request(app)
      .get("/api/v1/leads/lead-aurora/activities?limit=20&offset=0")
      .set("Authorization", authorization)
      .expect(200);

    expect(response.body).toEqual({
      data: {
        items: [],
        pagination: { limit: 20, offset: 0, total: 0, hasMore: false }
      }
    });
    expect(runInTransaction).not.toHaveBeenCalled();
  });

  it("row 71 appends one exact follow-up and updates the lead once", async () => {
    const { app, authorization, repository, runInTransaction } = setupLeadCharacterization();

    const response = await request(app)
      .post("/api/v1/leads/lead-aurora/activities")
      .set("Authorization", authorization)
      .send({ type: "call", outcome: "reached", note: " Confirmed site visit ", nextActionType: "site_visit", nextActionDate: "2026-08-18", expectedStage: "new_lead" })
      .expect(201);
    const activity = {
      id: expect.stringMatching(/^lead-activity-/),
      leadId: "lead-aurora",
      actorId: "user-estimator-sales",
      type: "call",
      note: "Confirmed site visit",
      occurredAt: CHARACTERIZATION_NOW,
      createdAt: CHARACTERIZATION_NOW,
      outcome: "reached",
      nextActionType: "site_visit",
      nextActionAt: "2026-08-17T18:30:00.000Z",
      stageBefore: null,
      stageAfter: null,
      lostReason: null,
      competitorName: null
    };
    const expectedLead = {
      ...CHARACTERIZATION_LEAD,
      nextAction: "Site visit",
      nextActionAt: "2026-08-17T18:30:00.000Z",
      nextActionSource: "follow_up",
      latestActivityAt: CHARACTERIZATION_NOW,
      // One reached call this week on a lead that needs two; 18 days since creation leaves no progress points.
      health: characterizationHealth(47, "amber", { sla: 20, frequency: 12.5, interactionType: 14, progress: 0 }),
      updatedAt: CHARACTERIZATION_NOW
    };

    expect(response.body).toEqual({
      data: { activity: { ...activity, actorName: expect.any(String) }, lead: expectedLead }
    });
    expect(await repository.listLeadActivities("lead-aurora")).toEqual([activity]);
    expect(await repository.listLeadStageTransitions("lead-aurora")).toEqual([]);
    expect(await repository.findLeadById("lead-aurora")).toEqual(expectedLead);
    expect(runInTransaction).toHaveBeenCalledOnce();
  });

  it("row 72 returns the fixture null estimate without writes", async () => {
    const { app, authorization, runInTransaction } = setupLeadCharacterization();
    const findEstimate = vi
      .spyOn(EstimateModel, "findOne")
      .mockReturnValue(query(null) as never);
    const updateEstimate = vi.spyOn(EstimateModel, "updateOne");
    const updateLead = vi.spyOn(LeadModel, "updateOne");

    const response = await request(app)
      .get("/api/v1/leads/lead-aurora/estimate")
      .set("Authorization", authorization)
      .expect(200);

    expect(response.body).toEqual({ data: null });
    expect(findEstimate).toHaveBeenCalledOnce();
    expect(findEstimate).toHaveBeenCalledWith({
      leadId: "lead-aurora",
      ownerId: "user-estimator-sales"
    });
    expect(updateEstimate).not.toHaveBeenCalled();
    expect(updateLead).not.toHaveBeenCalled();
    expect(runInTransaction).not.toHaveBeenCalled();
  });

  it("row 73 returns the exact owner estimate list without writes", async () => {
    mockNoClientReviewSummary();
    const { app, authorization, runInTransaction } = setupLeadCharacterization();
    const estimate = estimateFixture();
    const mongoLead = {
      _id: "lead-aurora",
      ownerId: "user-estimator-sales",
      clientName: "Rhea Kapoor",
      clientEmail: "client@aurora.example",
      projectName: "Aurora",
      location: "Pune"
    };
    const findEstimates = vi
      .spyOn(EstimateModel, "find")
      .mockReturnValue(query([estimate]) as never);
    const findLeads = vi
      .spyOn(LeadModel, "find")
      .mockReturnValue(query([mongoLead]) as never);
    const updateEstimate = vi.spyOn(EstimateModel, "updateOne");
    const updateLead = vi.spyOn(LeadModel, "updateOne");

    const response = await request(app)
      .get("/api/v1/estimates")
      .set("Authorization", authorization)
      .expect(200);

    expect(response.body).toEqual({
      data: [{
        ...estimateDto(estimate),
        isIncomplete: false,
        lead: {
          ownerId: "user-estimator-sales",
          clientName: "Rhea Kapoor",
          clientEmail: "client@aurora.example",
          projectName: "Aurora",
          location: "Pune",
          projectNumber: null,
          id: "lead-aurora"
        }
      }]
    });
    expect(findEstimates).toHaveBeenCalledWith({ ownerId: "user-estimator-sales" });
    expect(findLeads).toHaveBeenCalledWith({
      _id: { $in: ["lead-aurora"] },
      ownerId: "user-estimator-sales"
    });
    expect(updateEstimate).not.toHaveBeenCalled();
    expect(updateLead).not.toHaveBeenCalled();
    expect(runInTransaction).not.toHaveBeenCalled();
  });

  it("allows Super Admin global estimate, queue, designer, and client-visible reads without project grants", async () => {
    const { app, superAdminAuthorization, projectGrantSpies } = setupLeadCharacterization();
    const draft = estimateFixture();
    const pendingAssignment = estimateFixture({ _id: "estimate-awaiting", status: "pending_manager_assignment" });
    const clientVisible = estimateFixture({ _id: "estimate-visible", status: "sent_to_client" });
    const mongoLead = {
      _id: "lead-aurora",
      ownerId: "user-estimator-sales",
      clientName: "Rhea Kapoor",
      clientEmail: "client@aurora.example",
      projectName: "Aurora",
      location: "Pune"
    };
    const findOne = vi.spyOn(EstimateModel, "findOne").mockImplementation((filter) =>
      query((filter as Record<string, unknown>).leadId === "lead-aurora" ? draft : null) as never
    );
    const findEstimates = vi.spyOn(EstimateModel, "find").mockImplementation((filter) => {
      if (Object.keys(filter as object).length === 0) return query([draft]) as never;
      const status = (filter as Record<string, any>).$or?.find(
        (branch: Record<string, any>) => branch["estimation.workflowVersion"]?.$nin?.includes(3)
      )?.status;
      if (status?.$in?.includes("pending_manager_assignment")) return query([pendingAssignment]) as never;
      if (status?.$in?.includes("sent_to_client")) return query([clientVisible]) as never;
      return query([]) as never;
    });
    const findLeads = vi.spyOn(LeadModel, "find").mockReturnValue(query([mongoLead]) as never);
    const findDesigners = vi.spyOn(UserModel, "find").mockReturnValue(query([{
      _id: "designer-1", name: "Designer", email: "designer@example.com", title: "Designer"
    }]) as never);

    vi.spyOn(EstimateModel, "aggregate").mockImplementation((pipeline) =>
      aggregateQuery(JSON.stringify(pipeline).includes("publishedRounds")
        ? [{ ...clientVisible, clientLead: mongoLead, publishedRounds: [] }]
        : [{ _id: draft._id }]) as never
    );
    vi.spyOn(EstimateClientReviewRoundModel, "aggregate").mockReturnValue(aggregateQuery([]) as never);

    await request(app).get("/api/v1/leads/lead-aurora/estimate").set("Authorization", superAdminAuthorization).expect(200);
    await request(app).get("/api/v1/estimates").set("Authorization", superAdminAuthorization).expect(200);
    const queue = await request(app).get("/api/v1/estimates/review-queue").set("Authorization", superAdminAuthorization).expect(200);
    const designers = await request(app).get("/api/v1/estimates/designers").set("Authorization", superAdminAuthorization).expect(200);
    const visible = await request(app).get("/api/v1/client/estimates").set("Authorization", superAdminAuthorization).expect(200);

    expect(findOne).toHaveBeenCalledWith({ leadId: "lead-aurora" });
    expect(findEstimates).toHaveBeenCalledWith({});
    expect(findEstimates).toHaveBeenCalledWith({ $or: [
      { "estimation.workflowVersion": { $in: [2, 3] }, "estimation.status": { $in: ["pending_manager_assignment", "pending_designer_approval"] } },
      { "estimation.workflowVersion": { $nin: [2, 3] }, status: { $in: ["pending_manager_assignment", "pending_designer_approval"] } }
    ] });
    expect(findDesigners).toHaveBeenCalledWith({ role: "designer", active: true });
    expect(findLeads).toHaveBeenCalledWith({ _id: { $in: ["lead-aurora"] } });
    expect(queue.body.data).toHaveLength(1);
    expect(designers.body.data).toEqual([{ id: "designer-1", name: "Designer", email: "designer@example.com", title: "Designer" }]);
    expect(visible.body.data).toHaveLength(1);
    for (const spy of projectGrantSpies) expect(spy).not.toHaveBeenCalled();
  });

  it("assigns through a selected Designer's active manager and audits the real Super Admin", async () => {
    const { app, superAdminAuthorization, projectGrantSpies } = setupLeadCharacterization();
    const estimate = estimateDocument({ _id: "estimate-awaiting", status: "pending_manager_assignment" });
    const designer = { _id: "designer-1", name: "Designer One", email: "designer@example.com", role: "designer", active: true, managerId: "manager-1" };
    const manager = { _id: "manager-1", name: "Manager One", email: "manager@example.com", role: "design_manager", active: true };
    const findUser = vi.spyOn(UserModel, "findOne").mockImplementation((filter) =>
      query((filter as Record<string, unknown>).role === "designer" ? designer : manager) as never
    );
    vi.spyOn(EstimateModel, "findOne").mockReturnValue(query(estimate) as never);
    const session = {
      withTransaction: vi.fn(async (operation: () => Promise<unknown>) => operation()),
      endSession: vi.fn(async () => undefined)
    };
    vi.spyOn(mongoose, "startSession").mockResolvedValue(session as never);
    mockAuthorizationFence(session);
    const auditCreate = vi.spyOn(AuditEventModel, "create").mockImplementation(async (input) =>
      (input as Array<Record<string, unknown>>).map((event) => ({
        toObject: () => ({ ...event })
      })) as never
    );

    const response = await request(app)
      .post("/api/v1/estimates/estimate-awaiting/assign")
      .set("Authorization", superAdminAuthorization)
      .send({ designerId: designer._id })
      .expect(200);

    expect(findUser).toHaveBeenNthCalledWith(1, { _id: designer._id, role: "designer", active: true });
    expect(findUser).toHaveBeenNthCalledWith(2, { _id: manager._id, role: "design_manager", active: true });
    expect(response.body.data).toMatchObject({
      assignedDesignerId: designer._id,
      assignedManagerId: manager._id,
      status: "pending_designer_approval",
      reviews: [expect.objectContaining({ actorId: "user-super-admin", action: "designer_assigned" })]
    });
    expect(estimate.save).toHaveBeenCalledWith({ session });
    expect(auditCreate).toHaveBeenCalledWith([
      expect.objectContaining({
        actorId: "user-super-admin",
        action: "estimate_designer_assigned",
        entityId: "estimate-awaiting"
      })
    ], { session });
    for (const spy of projectGrantSpies) expect(spy).not.toHaveBeenCalled();
  });

  it("rolls back row 79 assignment, review, and notification when typed audit persistence fails", async () => {
    const { app, superAdminAuthorization } = setupLeadCharacterization();
    const replica = await startMongoReplicaSet();
    try {
      await UserModel.create([
        {
          _id: "manager-atomic",
          name: "Atomic Manager",
          email: "atomic-manager@example.com",
          emailNormalized: "atomic-manager@example.com",
          passwordHash: "not-used",
          role: "design_manager",
          active: true
        },
        {
          _id: "designer-atomic",
          name: "Atomic Designer",
          email: "atomic-designer@example.com",
          emailNormalized: "atomic-designer@example.com",
          passwordHash: "not-used",
          role: "designer",
          active: true,
          managerId: "manager-atomic"
        }
      ]);
      await EstimateModel.create({
        _id: "estimate-audit-failure",
        leadId: "lead-audit-failure",
        ownerId: "user-estimator-sales",
        status: "pending_manager_assignment",
        propertyType: "villa"
      });
      vi.spyOn(AuditEventModel, "create").mockRejectedValue(
        new Error("audit unavailable") as never
      );

      await request(app)
        .post("/api/v1/estimates/estimate-audit-failure/assign")
        .set("Authorization", superAdminAuthorization)
        .send({ designerId: "designer-atomic" })
        .expect(500);

      expect(await EstimateModel.findById("estimate-audit-failure").lean()).toMatchObject({
        status: "pending_manager_assignment",
        assignedDesignerId: null,
        assignedManagerId: null,
        reviews: [],
        notifications: []
      });
      expect(AuditEventModel.create).toHaveBeenCalledOnce();
      expect(await AuditEventModel.countDocuments()).toBe(0);
    } finally {
      await replica.stop();
    }
  }, 30_000);

  it("denies every Super Admin personal Estimate mutation before validation or data access", async () => {
    const { app, superAdminAuthorization } = setupLeadCharacterization();
    const estimateFind = vi.spyOn(EstimateModel, "findOne");
    const leadFind = vi.spyOn(LeadModel, "findById");

    for (const [method, path] of [
      ["put", "/api/v1/leads/lead-aurora/estimate"],
      ["post", "/api/v1/leads/lead-aurora/estimate/submit"],
      ["post", "/api/v1/estimates/estimate-awaiting/designer-decision"],
      ["post", "/api/v1/estimates/estimate-ready/send-client"],
      ["post", "/api/v1/client/estimates/estimate-visible/decision"]
    ] as const) {
      await request(app)[method](path).set("Authorization", superAdminAuthorization).send({}).expect(403);
    }

    expect(estimateFind).not.toHaveBeenCalled();
    expect(leadFind).not.toHaveBeenCalled();
  });

  it("row 74 saves one exact calculated draft estimate", async () => {
    vi.spyOn(LeadModel, "findById").mockReturnValue(query({ ...CHARACTERIZATION_LEAD, _id: CHARACTERIZATION_LEAD.id }) as never);
    const mongoSession = mockAuthorizationTransaction();
    mockNoClientReviewSummary();
    const { app, authorization, runInTransaction } = setupLeadCharacterization();
    vi.spyOn(UserModel, "findOne").mockReturnValue(query({ _id: "user-estimator-sales", active: true, role: "estimator_sales" }) as never);
    const estimate = estimateDocument();
    const before = immutableEstimateSnapshot(estimate);
    const findEstimate = vi
      .spyOn(EstimateModel, "findOne")
      .mockReturnValue(query(estimate) as never);
    const updateLead = vi.spyOn(LeadModel, "updateOne");

    const response = await request(app)
      .put("/api/v1/leads/lead-aurora/estimate")
      .set("Authorization", authorization)
      .send(CHARACTERIZATION_ESTIMATE_BODY)
      .expect(200);
    const savedLineItemId = estimate.lineItems[0]?.id;
    expect(savedLineItemId).toMatch(/^estimate-line-/u);
    const expected = {
      ...before,
      propertyType: "villa",
      bedroomCount: null,
      rooms: [],
      scopes: ["interiors"],
      lineItems: [{
        id: savedLineItemId,
        ...CHARACTERIZATION_ESTIMATE_BODY.lineItems[0],
        source: "legacy",
        amount: 1000,
        amountPaise: 100000
      }],
      selectedMainBasketIds: [],
      selectedMainBasketClassifications: [],
      subtotal: 1000,
      subtotalPaise: 100000,
      gst: 180,
      gstPaise: 18000,
      total: 1180,
      totalPaise: 118000,
      isIncomplete: false
    };

    expect(response.body).toEqual({ data: estimateDto(expected) });
    expect(plainEstimateRecord(estimate)).toEqual(expected);
    expect(before).toEqual(estimateFixture());
    expect(findEstimate).toHaveBeenCalledOnce();
    expect(estimate.save).toHaveBeenCalledOnce();
    expect(estimate.save).toHaveBeenCalledWith({ session: mongoSession });
    expect(AuthorizationCoordinationModel.updateOne).toHaveBeenCalledOnce();
    expect(updateLead).not.toHaveBeenCalled();
    expect(runInTransaction).not.toHaveBeenCalled();
  });

  it("row 75 keeps a high-value initial submit in pre-publication review", async () => {
    vi.spyOn(LeadModel, "findById").mockReturnValue(query({ ...CHARACTERIZATION_LEAD, _id: CHARACTERIZATION_LEAD.id }) as never);
    const mongoSession = mockAuthorizationTransaction();
    mockNoClientReviewSummary();
    const { app, authorization, runInTransaction } = setupLeadCharacterization();
    const findActor = vi.spyOn(UserModel, "findOne").mockReturnValue(
      query({ _id: "user-estimator-sales", active: true, role: "estimator_sales" }) as never
    );
    const estimate = estimateDocument({
      lineItems: [{ ...CHARACTERIZATION_ESTIMATE_BODY.lineItems[0], amount: 1000 }],
      subtotal: 1_500_001,
      gst: 270_000,
      total: 1_770_001
    });
    const before = immutableEstimateSnapshot(estimate);
    const findEstimate = vi
      .spyOn(EstimateModel, "findOne")
      .mockReturnValue(query(estimate) as never);
    const updateLead = vi.spyOn(LeadModel, "updateOne");

    const response = await request(app)
      .post("/api/v1/leads/lead-aurora/estimate/submit")
      .set("Authorization", authorization)
      .expect(200);
    const expectedState = {
      ...before,
      approvalRequired: true,
      status: "pending_manager_assignment",
      submittedAt: expect.any(Date),
      reviews: [{
        actorId: "user-estimator-sales",
        action: "submitted",
        note: "",
        occurredAt: expect.any(Date)
      }]
    };
    const expectedResponse = {
      ...estimateDto(before),
      approvalRequired: true,
      status: "pending_manager_assignment",
      submittedAt: expect.any(String),
      reviews: [{
        actorId: "user-estimator-sales",
        action: "submitted",
        note: "",
        occurredAt: expect.any(String)
      }]
    };

    expect(response.body).toEqual({ data: expectedResponse });
    expect(plainEstimateRecord(estimate)).toEqual(expectedState);
    expect(response.body.data.submittedAt).toBe(estimate.submittedAt.toISOString());
    expect(response.body.data.reviews[0].occurredAt).toBe(
      estimate.reviews[0].occurredAt.toISOString()
    );
    expect(findEstimate).toHaveBeenCalledTimes(2);
    expect(findEstimate).toHaveBeenLastCalledWith({
      _id: estimate._id, ownerId: "user-estimator-sales", version: before.version,
      "estimation.workflowVersion": { $ne: 3 }, status: "draft", total: { $gt: 1_500_000 }
    });
    expect(findActor).toHaveBeenCalledWith({ _id: "user-estimator-sales", active: true, deletedAt: null });
    expect(estimate.save).toHaveBeenCalledOnce();
    expect(estimate.save).toHaveBeenCalledWith({ session: mongoSession });
    expect(AuthorizationCoordinationModel.updateOne).toHaveBeenCalledOnce();
    expect(updateLead).not.toHaveBeenCalled();
    expect(runInTransaction).not.toHaveBeenCalled();
  });
});

function query<T>(value: T) {
  const result = {
    sort: vi.fn(),
    select: vi.fn(),
    session: vi.fn(),
    lean: vi.fn(async () => value),
    then: (resolve: (value: T) => unknown, reject?: (error: unknown) => unknown) =>
      Promise.resolve(value).then(resolve, reject)
  };
  result.sort.mockReturnValue(result);
  result.select.mockReturnValue(result);
  result.session.mockReturnValue(result);
  return result;
}

function aggregateQuery<T>(value: T) {
  const result = {
    session: vi.fn(),
    exec: vi.fn(async () => value)
  };
  result.session.mockReturnValue(result);
  return result;
}

function mockNoClientReviewSummary() {
  vi.spyOn(EstimateModel, "aggregate").mockReturnValue(
    aggregateQuery([{ _id: "authorized-estimate" }]) as never
  );
  vi.spyOn(EstimateClientReviewRoundModel, "aggregate").mockReturnValue(
    aggregateQuery([]) as never
  );
}

function reviewRoundFixture(estimate: Record<string, any>, lead: Record<string, any>) {
  return {
    _id: "estimate-client-review-round-1", estimateId: estimate._id, leadId: lead._id,
    projectId: estimate.projectId ?? null, estimateVersion: estimate.version ?? 1,
    version: 4, sendGeneration: 1, dedupeKey: "a".repeat(64),
    recipientEmail: lead.clientEmail, recipientEmailNormalized: String(lead.clientEmail).trim().toLowerCase(),
    assignedAdminId: "user-admin", status: "pending", decision: null,
    createdAt: new Date(CHARACTERIZATION_NOW),
    estimateSnapshot: {
      clientName: lead.clientName ?? "Client", projectName: lead.projectName ?? "Project", location: lead.location ?? "Pune", propertyType: estimate.propertyType ?? "villa",
      lineItems: [{ catalogueId: "item-a", roomName: "Living", specification: "Finish", unit: "sqft", rate: 100, quantity: 1, included: true, amount: 100 }],
      subtotal: 100, gst: 18, total: 118
    },
    pdfFilename: "estimate.pdf", pdfMimeType: "application/pdf", pdfByteSize: 20,
    pdfSha256: "b".repeat(64), pdfStorageReference: "estimate-client-pdfs/test.pdf",
    deliveryStatus: "disabled", deliveryAttemptCount: 0, deliveryAttemptGeneration: 1
  };
}

function mockPublishedClientDecisionLookup(estimate: Record<string, any>, lead: Record<string, any>) {
  const round = reviewRoundFixture(estimate, lead);
  vi.spyOn(UserModel, "findOne").mockReturnValue(query(null) as never);
  vi.spyOn(EstimateModel, "aggregate").mockImplementation(() =>
    aggregateQuery([{ ...estimate, clientLead: lead, publishedRounds: [round] }]) as never
  );
  vi.spyOn(EstimateClientReviewRoundModel, "findOne").mockReturnValue(query(round) as never);
  vi.spyOn(EstimateClientReviewRoundModel, "updateOne").mockImplementation(async (_filter, update) => {
    const operation = update as Record<string, any>;
    Object.assign(round, operation.$set);
    round.version += operation.$inc?.version ?? 0;
    return { matchedCount: 1, modifiedCount: 1 } as never;
  });
}

function clientToken() {
  return jwt.sign(
    { id: "user-client-aurora", role: "client" },
    LEAD_SECRET,
    { expiresIn: 900 }
  );
}

afterEach(() => vi.restoreAllMocks());

describe("linked estimate approval route Mongo transaction", () => {
  const projectId = "project-admin-route";
  const leadId = "lead-admin-route";
  const estimateId = "estimate-admin-route";

  const baseProject = (): Record<string, any> => ({
    _id: projectId,
    name: "Route Aurora",
    clientId: null,
    clientName: "Rhea Kapoor",
    clientEmail: "client@aurora.example",
    clientEmailNormalized: "client@aurora.example",
    clientMobile: "+91 90000 00000",
    clientAddress: "Pune",
    initiatingDesignerId: null,
    assignedEstimatorId: "user-estimator-sales",
    assignedDesignerIds: [],
    managerId: null,
    status: "planning",
    location: "Pune",
    plannedStartAt: new Date("2026-08-23T10:00:00.000Z"),
    plannedEndAt: new Date("2026-11-21T10:00:00.000Z")
  });

  const baseLead = (): Record<string, any> => ({
    _id: leadId,
    projectId,
    ownerId: "user-estimator-sales",
    clientName: "Rhea Kapoor",
    clientEmail: "client@aurora.example",
    clientMobile: "+91 90000 00000",
    projectName: "Route Aurora",
    location: "Pune",
    propertyType: "villa",
    source: "admin_project",
    stage: "estimate_sent",
    nextAction: "client estimate decision",
    nextActionAt: new Date("2026-08-24T10:00:00.000Z")
  });

  const baseEstimate = (): Record<string, any> => ({
    _id: estimateId,
    leadId,
    ownerId: "user-estimator-sales",
    projectId,
    assignedDesignerId: "designer-route",
    status: "sent_to_client",
    propertyType: "villa"
  });

  async function seedTeam() {
    await UserModel.create([
      {
        _id: "user-client-aurora",
        name: "Aurora Client",
        email: "client@aurora.example",
        emailNormalized: "client@aurora.example",
        passwordHash: "not-used",
        role: "client",
        active: true
      },
      {
        _id: "manager-route",
        name: "Route Manager",
        email: "route-manager@example.com",
        emailNormalized: "route-manager@example.com",
        passwordHash: "not-used",
        role: "design_manager",
        active: true
      },
      {
        _id: "designer-route",
        name: "Route Designer",
        email: "route-designer@example.com",
        emailNormalized: "route-designer@example.com",
        passwordHash: "not-used",
        role: "designer",
        active: true,
        managerId: "manager-route"
      }
    ]);
  }

  async function seedGrantAndAudit() {
    await ProjectAccessGrantModel.create({
      _id: "grant-admin-route",
      projectId,
      userId: "user-admin",
      module: "projects",
      source: "admin_initiator",
      accessRequestId: null,
      grantedById: "user-admin",
      active: true,
      grantedAt: new Date("2026-08-23T10:00:00.000Z"),
      revokedAt: null,
      revokedById: null,
      revocationReason: null
    });
    await AuditEventModel.create({
      _id: "audit-admin-route",
      actorId: "user-admin",
      action: "project_created",
      entityType: "project",
      entityId: projectId,
      occurredAt: new Date("2026-08-23T10:00:00.000Z"),
      oldValues: {},
      newValues: { status: "planning" },
      reason: null
    });
  }

  async function approvalRows() {
    return Promise.all([
      ProjectModel.find().sort({ _id: 1 }).lean(),
      EstimateModel.find().sort({ _id: 1 }).lean(),
      LeadModel.find().sort({ _id: 1 }).lean(),
      ProjectAccessGrantModel.find().sort({ _id: 1 }).lean(),
      AuditEventModel.find().sort({ _id: 1 }).lean()
    ]);
  }

  it("reuses the linked Project through the approval route and retains the initiator grant", async () => {
    const replica = await startMongoReplicaSet();
    try {
      await seedTeam();
      await ProjectModel.create(baseProject());
      await LeadModel.create(baseLead());
      await EstimateModel.create(baseEstimate());
      await EstimateClientReviewRoundModel.create(reviewRoundFixture(baseEstimate(), baseLead()));
      await seedGrantAndAudit();
      const projectCountBefore = await ProjectModel.countDocuments();

      const response = await request(app)
        .post(`/api/v1/client/estimates/${estimateId}/decision`)
        .set("Authorization", `Bearer ${clientToken()}`)
        .send({ reviewRoundId: "estimate-client-review-round-1", reviewRoundVersion: 4, decision: "approve", note: "Approved" })
        .expect(200);

      expect(response.body.data).toMatchObject({
        status: "client_approved",
        projectId
      });
      expect(await ProjectModel.countDocuments()).toBe(projectCountBefore);
      expect(await ProjectAccessGrantModel.countDocuments({
        projectId,
        source: "admin_initiator",
        active: true
      })).toBe(1);
      expect(await ProjectModel.findById(projectId).lean()).toMatchObject({
        clientId: "user-client-aurora",
        initiatingDesignerId: null,
        assignedEstimatorId: "user-estimator-sales",
        assignedDesignerIds: [],
        managerId: null
      });
      expect(await EstimateModel.findById(estimateId).lean()).toMatchObject({
        status: "client_approved",
        projectId
      });
    } finally {
      await replica.stop();
    }
  }, 30_000);

  it("returns PROJECT_LINK_CONFLICT and rolls back every linked row for the complete mismatch matrix", async () => {
    const scenarios: Array<{
      name: string;
      omitProject?: boolean;
      mutate: (
        project: Record<string, any>,
        lead: Record<string, any>,
        estimate: Record<string, any>
      ) => void;
    }> = [
      {
        name: "missing linked Project",
        omitProject: true,
        mutate: () => undefined
      },
      {
        name: "null Estimate link with a linked Lead",
        mutate: (_project, _lead, estimate) => { estimate.projectId = null; }
      },
      {
        name: "different non-null Lead and Estimate links",
        mutate: (_project, lead) => { lead.projectId = "project-other"; }
      },
      {
        name: "mismatched Estimate and Lead owners",
        mutate: (project, lead) => {
          lead.ownerId = "user-other-estimator";
          project.assignedEstimatorId = "user-other-estimator";
        }
      },
      {
        name: "mismatched assigned Estimator",
        mutate: (project) => { project.assignedEstimatorId = "user-other-estimator"; }
      },
      {
        name: "non-null initiating Designer",
        mutate: (project) => { project.initiatingDesignerId = "designer-legacy"; }
      },
      {
        name: "conflicting Project identity",
        mutate: (project) => { project.name = "Different project"; }
      }
    ];
    const replica = await startMongoReplicaSet();
    try {
      for (const scenario of scenarios) {
        await replica.clear();
        const project = baseProject();
        const lead = baseLead();
        const estimate = baseEstimate();
        scenario.mutate(project, lead, estimate);
        await seedTeam();
        if (!scenario.omitProject) await ProjectModel.create(project);
        await LeadModel.create(lead);
        await EstimateModel.create(estimate);
        await EstimateClientReviewRoundModel.create(reviewRoundFixture(estimate, lead));
        await seedGrantAndAudit();
        const before = await approvalRows();

        const response = await request(app)
          .post(`/api/v1/client/estimates/${estimateId}/decision`)
          .set("Authorization", `Bearer ${clientToken()}`)
          .send({ reviewRoundId: "estimate-client-review-round-1", reviewRoundVersion: 4, decision: "approve", note: "Approved" });

        expect(response.status, scenario.name).toBe(409);
        expect(response.body.error.code, scenario.name).toBe(scenario.name === "different non-null Lead and Estimate links" ? "ESTIMATE_NOT_REVIEWABLE" : "PROJECT_LINK_CONFLICT");
        expect(await approvalRows(), scenario.name).toEqual(before);
      }
    } finally {
      await replica.stop();
    }
  }, 30_000);
});

describe("commercial estimate approval handoff", () => {
  const defaultProjectManager = {
    _id: "commercial-default-pm", name: "Default Project Manager", email: "commercial-pm@example.test",
    role: "site_manager", active: true,
    createdAt: new Date("2026-11-15T00:00:00.000Z"), updatedAt: new Date("2026-11-15T00:00:00.000Z")
  };
  function mockDefaultProjectManager(session: unknown) {
    const defaults = query({ _id: "organization", projectManagerId: defaultProjectManager._id,
      version: 1, updatedById: "fixture-super-admin", updatedAt: defaultProjectManager.updatedAt });
    defaults.session.mockImplementation(actual => {
      expect(actual).toBe(session);
      return defaults;
    });
    vi.spyOn(ProjectInitiationDefaultsModel, "findById").mockReturnValue(defaults as never);
  }
  function defaultProjectManagerQuery(session: unknown) {
    const result = query(defaultProjectManager);
    result.session.mockImplementation(actual => {
      expect(actual).toBe(session);
      return result;
    });
    result.lean.mockImplementation(() => Object.assign(Promise.resolve(defaultProjectManager), {
      exec: vi.fn(async () => defaultProjectManager)
    }));
    return result;
  }

  it("approves without reading drawing state and opens pending design assignment", async () => {
    const estimate = {
      _id: "estimate-gated",
      leadId: "lead-gated",
      ownerId: "user-estimator-sales",
      version: 4,
      status: "sent_to_client",
      designLifecycleVersion: 0,
      designFrozenAt: null,
      assignedDesignerId: "designer-1",
      reviews: [],
      notifications: [],
      save: vi.fn(async () => undefined),
      toObject() { return { ...this, save: undefined, toObject: undefined }; }
    };
    const lead = {
      _id: "lead-gated",
      projectId: null,
      ownerId: "user-estimator-sales",
      clientEmail: "client@aurora.example",
      clientName: "Aurora Client",
      clientMobile: "9000000000",
      projectName: "Gated project",
      location: "Bengaluru"
    };
    const drawings = [
      { _id: "drawing-approved", estimateId: estimate._id, active: true },
      { _id: "drawing-changes", estimateId: estimate._id, active: true }
    ];
    const revisions = new Map([
      ["drawing-approved", { reviewStatus: "approved" }],
      ["drawing-changes", { reviewStatus: "changes_requested" }]
    ]);
    const session = {
      withTransaction: vi.fn(async (operation: () => Promise<unknown>) => operation()),
      endSession: vi.fn(async () => undefined)
    };
    vi.spyOn(mongoose, "startSession").mockResolvedValue(session as never);
    mockAuthorizationFence(session);
    mockDefaultProjectManager(session);
    vi.spyOn(EstimateModel, "findOne").mockReturnValue(query(estimate) as never);
    vi.spyOn(EstimateModel, "findById").mockReturnValue(query(estimate) as never);
    vi.spyOn(LeadModel, "findById").mockReturnValue(query(lead) as never);
    vi.spyOn(LeadModel, "findOne").mockReturnValue(query(lead) as never);
    const drawingFind = vi.spyOn(EstimateDesignDrawingModel, "find")
      .mockReturnValue(query(drawings) as never);
    vi.spyOn(EstimateDesignRevisionModel, "findOne").mockImplementation((filter) =>
      query(revisions.get(String(filter.drawingId)) ?? null) as never
    );
    vi.spyOn(UserModel, "findById").mockImplementation((id) =>
      id === defaultProjectManager._id ? defaultProjectManagerQuery(session) as never : query(id === "designer-1"
        ? { _id: "designer-1", email: "designer@example.com", role: "designer", managerId: "manager-1" }
        : { _id: "manager-1", email: "manager@example.com", role: "design_manager" }) as never
    );
    const projectCreate = vi.spyOn(ProjectModel, "create").mockResolvedValue({} as never);
    vi.spyOn(LeadModel, "updateOne").mockResolvedValue({ matchedCount: 1, modifiedCount: 1 } as never);
    vi.spyOn(LeadStageTransitionModel, "create").mockImplementation(async (input) => input as never);
    const estimateUpdate = vi.spyOn(EstimateModel, "updateOne")
      .mockImplementation(async (_filter, update) => {
        const operation = update as Record<string, any>;
        Object.assign(estimate, operation.$set ?? {});
        estimate.version += Number(operation.$inc?.version ?? 0);
        estimate.designLifecycleVersion += Number(
          operation.$inc?.designLifecycleVersion ?? 0
        );
        if (operation.$push?.reviews) {
          estimate.reviews.push(operation.$push.reviews);
        }
        return { matchedCount: 1, modifiedCount: 1 } as never;
      });
    vi.spyOn(AuditEventModel, "create").mockImplementation(async (events) =>
      (events as Array<Record<string, any>>).map((event) => ({
        toObject: () => ({ ...event, id: event._id })
      })) as never
    );

    mockPublishedClientDecisionLookup(estimate, lead);
    const response = await request(app)
      .post("/api/v1/client/estimates/estimate-gated/decision")
      .set("Authorization", `Bearer ${clientToken()}`)
      .send({ reviewRoundId: "estimate-client-review-round-1", reviewRoundVersion: 4, decision: "approve", note: "" });

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      status: "client_approved",
      designFrozenAt: null,
      designPlanStatus: "pending_assignment",
      designPlanVersion: 0,
      designPlanDesignerId: null
    });
    expect(drawingFind).not.toHaveBeenCalled();
    expect(projectCreate).toHaveBeenCalledOnce();
    expect(projectCreate.mock.calls[0]![0]).toEqual([
      expect.objectContaining({
        initiatingDesignerId: null,
        assignedEstimatorId: "user-estimator-sales",
        assignedDesignerIds: [],
        managerId: null,
        programManagerId: defaultProjectManager._id,
        status: "planning"
      })
    ]);
    expect(estimateUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ _id: "estimate-gated" }),
      expect.objectContaining({
        $set: expect.objectContaining({
          status: "client_approved",
          designFrozenAt: null,
          designPlanStatus: "pending_assignment",
          designPlanVersion: 0,
          designPlanDesignerId: null
        })
      }),
      expect.any(Object)
    );
  });

  it("keeps estimates with no prior drawings approvable", async () => {
    const estimate = {
      _id: "estimate-no-drawings",
      leadId: "lead-no-drawings",
      ownerId: "user-estimator-sales",
      version: 2,
      status: "sent_to_client",
      designLifecycleVersion: 0,
      designFrozenAt: null,
      assignedDesignerId: "designer-1",
      reviews: [],
      notifications: [],
      save: vi.fn(async () => undefined),
      toObject() { return { ...this, save: undefined, toObject: undefined }; }
    };
    const lead = {
      _id: "lead-no-drawings",
      ownerId: "user-estimator-sales",
      clientEmail: "client@aurora.example",
      clientName: "Aurora",
      clientMobile: "9000000000",
      projectName: "Legacy project",
      location: "Bengaluru"
    };
    const designer = {
      _id: "designer-1",
      email: "designer@example.com",
      role: "designer",
      managerId: "manager-1"
    };
    const manager = {
      _id: "manager-1",
      email: "manager@example.com",
      role: "design_manager"
    };
    const session = {
      withTransaction: vi.fn(async (operation: () => Promise<unknown>) => operation()),
      endSession: vi.fn(async () => undefined)
    };
    vi.spyOn(mongoose, "startSession").mockResolvedValue(session as never);
    mockAuthorizationFence(session);
    mockDefaultProjectManager(session);
    vi.spyOn(EstimateModel, "findOne").mockReturnValue(query(estimate) as never);
    vi.spyOn(EstimateModel, "findById").mockReturnValue(query(estimate) as never);
    vi.spyOn(LeadModel, "findById").mockReturnValue(query(lead) as never);
    vi.spyOn(LeadModel, "findOne").mockReturnValue(query(lead) as never);
    vi.spyOn(EstimateDesignDrawingModel, "find").mockReturnValue(query([]) as never);
    vi.spyOn(UserModel, "findById").mockImplementation((id) =>
      id === defaultProjectManager._id ? defaultProjectManagerQuery(session) as never : query(id === "designer-1" ? designer : manager) as never
    );
    const projectCreate = vi.spyOn(ProjectModel, "create").mockResolvedValue({} as never);
    vi.spyOn(LeadModel, "updateOne").mockResolvedValue({ matchedCount: 1, modifiedCount: 1 } as never);
    vi.spyOn(LeadStageTransitionModel, "create").mockImplementation(async (input) => input as never);
    vi.spyOn(EstimateModel, "updateOne").mockImplementation(async (_filter, update) => {
      const operation = update as Record<string, any>;
      Object.assign(estimate, operation.$set);
      estimate.version += operation.$inc?.version ?? 0;
      return { matchedCount: 1, modifiedCount: 1 } as never;
    });
    const auditCreate = vi.spyOn(AuditEventModel, "create")
      .mockImplementation(async (events) =>
        (events as Array<Record<string, any>>).map((event) => ({
          toObject: () => ({ ...event, id: event._id })
        })) as never
      );

    mockPublishedClientDecisionLookup(estimate, lead);
    const response = await request(app)
      .post("/api/v1/client/estimates/estimate-no-drawings/decision")
      .set("Authorization", `Bearer ${clientToken()}`)
      .send({ reviewRoundId: "estimate-client-review-round-1", reviewRoundVersion: 4, decision: "approve", note: "" });

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      status: "client_approved",
      designFrozenAt: null,
      designPlanStatus: "pending_assignment",
      designPlanVersion: 0,
      designPlanDesignerId: null
    });
    expect(projectCreate).toHaveBeenCalledOnce();
    expect(projectCreate.mock.calls[0]![0]).toEqual([
      expect.objectContaining({
        initiatingDesignerId: null,
        assignedEstimatorId: "user-estimator-sales",
        assignedDesignerIds: [],
        managerId: null,
        programManagerId: defaultProjectManager._id,
        status: "planning"
      })
    ]);
    expect(auditCreate).toHaveBeenCalledWith(
      [expect.objectContaining({
        action: "estimate_design_final_approved",
        entityId: "estimate-no-drawings",
        newValues: expect.objectContaining({
          status: "client_approved",
          designPlanStatus: "pending_assignment"
        })
      })],
      { session }
    );
    const auditPayload = JSON.stringify(auditCreate.mock.calls.map(call => call[0]));
    expect(auditPayload).not.toContain("imageBase64");
    expect(auditPayload).not.toContain("storedFileReference");
    expect(auditPayload).not.toContain("croppedFileReference");
    expect(EstimateModel.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: "estimate-no-drawings",
        designLifecycleVersion: { $in: [0, null] },
        designFrozenAt: { $in: [null] }
      }),
      expect.objectContaining({
        $set: expect.objectContaining({
          status: "client_approved",
          designFrozenAt: null,
          designPlanStatus: "pending_assignment",
          designPlanVersion: 0,
          designPlanDesignerId: null
        }),
        $inc: expect.objectContaining({ designLifecycleVersion: 1 })
      }),
      expect.any(Object)
    );
  });

  it("returns the same not-found response for a foreign locked estimate", async () => {
    const estimate = {
      _id: "estimate-foreign-locked",
      leadId: "lead-foreign",
      version: 3,
      status: "client_approved",
      designLifecycleVersion: 1,
      designFrozenAt: new Date("2026-07-30T14:00:00.000Z")
    };
    const lead = {
      _id: "lead-foreign",
      clientEmail: "someone-else@example.com"
    };
    const session = {
      withTransaction: vi.fn(async (operation: () => Promise<unknown>) => operation()),
      endSession: vi.fn(async () => undefined)
    };
    vi.spyOn(mongoose, "startSession").mockResolvedValue(session as never);
    mockAuthorizationFence(session);
    vi.spyOn(EstimateModel, "findOne").mockReturnValue(query(estimate) as never);
    vi.spyOn(LeadModel, "findById").mockReturnValue(query(lead) as never);

    mockPublishedClientDecisionLookup(estimate, lead);
    const response = await request(app)
      .post("/api/v1/client/estimates/estimate-foreign-locked/decision")
      .set("Authorization", `Bearer ${clientToken()}`)
      .send({ reviewRoundId: "estimate-client-review-round-1", reviewRoundVersion: 4, decision: "approve", note: "" });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("ESTIMATE_NOT_FOUND");
  });
});

// Model-level mock keeps the real repository coordinator and session-binding contract in the path.
function mockAuthorizationFence(session: unknown) {
  vi.spyOn(AuthorizationCoordinationModel, "updateOne").mockImplementation((filter, update, options) => {
    expect(filter).toEqual({ _id: "authorization" });
    expect(update).toEqual({ $inc: { revision: 1 }, $set: { updatedAt: expect.any(Date) } });
    expect(options).toEqual({ upsert: true });
    let bound = false;
    const query = {
      session: vi.fn((actual: unknown) => {
        expect(actual).toBe(session);
        bound = true;
        return query;
      }),
      exec: vi.fn(async () => {
        expect(bound).toBe(true);
        return { acknowledged: true, matchedCount: 1, modifiedCount: 1 };
      })
    };
    return query as never;
  });
}

function mockAuthorizationTransaction() {
  const session = {
    withTransaction: vi.fn(async (operation: () => Promise<unknown>) => operation()),
    endSession: vi.fn(async () => undefined)
  };
  vi.spyOn(mongoose, "startSession").mockResolvedValue(session as never);
  mockAuthorizationFence(session);
  return session;
}


describe("server-owned project numbers", () => {
  it("rejects caller-supplied numbers at the direct service boundary without writes", async () => {
    const seed = structuredClone(demoSeedData);
    const actor = seed.users.find(user => user.id === "user-estimator-sales")!;
    seed.leads = [{ ...CHARACTERIZATION_LEAD, projectNumber: "Lisno000071" }];
    const repository = createMemoryRepository(seed);
    const service = createLeadService(repository, createAuditService(repository), () => new Date(CHARACTERIZATION_NOW));
    const before = await repository.pageAuditEvents({}, { offset: 0, limit: 100 });
    for (const projectNumber of ["Lisno000001", null, undefined]) {
      await expect(service.create(actor, { ...lead, projectNumber } as never)).rejects.toMatchObject({ code: "PROJECT_NUMBER_READ_ONLY" });
      await expect(service.update(actor, CHARACTERIZATION_LEAD.id, { notes: "forged", projectNumber } as never)).rejects.toMatchObject({ code: "PROJECT_NUMBER_READ_ONLY" });
    }
    expect((await repository.pageAllLeads({}, { offset: 0, limit: 100 })).total).toBe(1);
    expect(await repository.findLeadById(CHARACTERIZATION_LEAD.id)).toMatchObject({ projectNumber: "Lisno000071", notes: null });
    expect(await repository.pageAuditEvents({}, { offset: 0, limit: 100 })).toEqual(before);
  });

  it("rejects number overrides from Lead create and update HTTP inputs", async () => {
    const { app, authorization } = setupLeadCharacterization();
    await request(app).post("/api/v1/leads").set("Authorization", authorization)
      .send({ ...lead, projectNumber: "Lisno000001" }).expect(400);
    await request(app).patch(`/api/v1/leads/${CHARACTERIZATION_LEAD.id}`).set("Authorization", authorization)
      .send({ notes: "forged", projectNumber: "Lisno000001" }).expect(400);
  });
});
