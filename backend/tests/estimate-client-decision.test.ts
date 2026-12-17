import { ProjectInitiationDefaultsModel } from "../src/models/ProjectInitiationDefaults.js";
import { AuthorizationCoordinationModel } from "../src/models/AuthorizationCoordination.js";
import mongoose from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";

// These route doubles have no Mongo session. Real transaction writes are covered by replica tests.
vi.mock("../src/services/lead-stage-history.js", async importOriginal => ({
  ...await importOriginal<typeof import("../src/services/lead-stage-history.js")>(),
  refreshWorkflowHealth: vi.fn().mockResolvedValue(undefined)
}));

import { ApiError } from "../src/middleware/errors.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { EstimateClientResponseProofModel } from "../src/models/EstimateClientResponseProof.js";
import { EstimateClientReviewRoundModel } from "../src/models/EstimateClientReviewRound.js";
import { LeadModel } from "../src/models/Lead.js";
import { LeadStageTransitionModel } from "../src/models/LeadStageTransition.js";
import { ProjectModel } from "../src/models/Project.js";
import { UserModel } from "../src/models/User.js";
import {
  createEstimateDecisionService,
  isEstimateDecisionProofRetentionError,
  type EstimateDecisionService
} from "../src/services/estimate-decision.service.js";

const NOW = new Date("2026-08-24T09:30:00.000Z");
const CLIENT = {
  id: "client-1",
  name: "Asha Rao",
  email: " ASHA.RAO@EXAMPLE.COM ",
  role: "client"
} as const;
const ADMIN = {
  id: "admin-1",
  name: "Ira Admin",
  email: "ira.admin@lisno.example",
  role: "admin"
} as const;
const SUPER_ADMIN = {
  id: "super-admin-1",
  name: "Sam Super",
  email: "sam.super@lisno.example",
  role: "super_admin"
} as const;
const PROOF = {
  storageReference: "estimate-client-proofs/proof-1.pdf",
  originalFilename: "signed approval.pdf",
  mimeType: "application/pdf",
  byteSize: 4_096,
  sha256: "a".repeat(64)
} as const;

type RecordValue = Record<string, any>;
type DecisionInput = Parameters<EstimateDecisionService["decide"]>[0];

function query<T>(value: T, expectedSession: unknown, failure?: unknown) {
  let attachedSession: unknown;
  const result = {
    sort: vi.fn(),
    select: vi.fn(),
    session: vi.fn(),
    lean: vi.fn(),
    then: (resolve: (value: T) => unknown, reject: (reason: unknown) => unknown) => result.exec().then(resolve, reject),
    exec: vi.fn(async () => {
      expect(attachedSession).toBe(expectedSession);
      if (failure !== undefined) throw failure;
      return structuredClone(value);
    })
  };
  result.lean.mockReturnValue(result);
  result.sort.mockReturnValue(result);
  result.select.mockReturnValue(result);
  result.session.mockImplementation((actualSession) => {
    attachedSession = actualSession;
    return result;
  });
  return result;
}

function matches(record: RecordValue, filter: RecordValue): boolean {
  for (const [key, expected] of Object.entries(filter)) {
    const actual = record[key];
    if (actual instanceof Date && expected instanceof Date) {
      if (actual.getTime() !== expected.getTime()) return false;
      continue;
    }
    if (expected && typeof expected === "object" && !Array.isArray(expected)) {
      if ("$in" in expected) {
        if (!(expected.$in as unknown[]).some((item) => item === actual)) return false;
        continue;
      }
      if ("$size" in expected) {
        if (!Array.isArray(actual) || actual.length !== expected.$size) return false;
        continue;
      }
    }
    if (actual !== expected) return false;
  }
  return true;
}

function applyUpdate(record: RecordValue, update: RecordValue): void {
  Object.assign(record, structuredClone(update.$set ?? {}));
  for (const [key, amount] of Object.entries(update.$inc ?? {})) {
    record[key] = Number(record[key] ?? 0) + Number(amount);
  }
  for (const [key, value] of Object.entries(update.$push ?? {})) {
    record[key] ??= [];
    if (value && typeof value === "object" && "$each" in (value as RecordValue)) {
      record[key].push(...structuredClone((value as RecordValue).$each));
    } else {
      record[key].push(structuredClone(value));
    }
  }
}

function apiError(code: string, status = 409): ApiError {
  return new ApiError(status, code, code);
}

function setup(options: {
  round?: boolean;
  activeClient?: boolean;
  defaultState?: "missing" | "inactive";
  readiness?: { ready: boolean; total: number; approved: number; awaitingReview: number; changesRequested: number };
  transactionErrorAfterCallback?: unknown;
  rollbackAfterCallback?: boolean;
  recoveryProbeError?: unknown;
  competingRoundAfterCallback?: RecordValue;
  competingProofAfterCallback?: RecordValue;
} = {}) {
  const estimates: RecordValue[] = [{
    _id: "estimate-1",
    leadId: "lead-1",
    ownerId: "estimator-1",
    projectId: null,
    version: 7,
    designLifecycleVersion: 3,
    designFrozenAt: null,
    status: "sent_to_client",
    propertyType: "Apartment",
    rooms: [{ id: "living", label: "Living" }],
    scopes: ["false_ceiling"],
    lineItems: [{
      catalogueId: "FC01",
      roomName: "Living",
      specification: "Gypsum false ceiling",
      unit: "sqft",
      rate: 125,
      quantity: 100,
      included: true,
      amount: 12_500
    }],
    subtotal: 12_500,
    gst: 2_250,
    total: 14_750,
    approvalRequired: false,
    assignedDesignerId: "designer-1",
    assignedManagerId: "manager-1",
    submittedAt: new Date("2026-08-23T08:00:00.000Z"),
    sentToClientAt: new Date("2026-08-23T09:00:00.000Z"),
    clientDecisionAt: null,
    reviews: [],
    notifications: []
  }];
  const leads: RecordValue[] = [{
    _id: "lead-1",
    projectId: null,
    ownerId: "estimator-1",
    clientName: "Asha Rao",
    clientEmail: "asha.rao@example.com",
    clientMobile: "+919999999999",
    projectName: "Aurora Residence",
    location: "Bengaluru",
    stage: "estimate_sent",
    nextAction: "client estimate decision",
    nextActionAt: new Date("2026-08-23T09:00:00.000Z")
  }];
  const rounds: RecordValue[] = options.round === false ? [] : [{
    _id: "round-1",
    estimateId: "estimate-1",
    leadId: "lead-1",
    projectId: null,
    estimateVersion: 7,
    recipientEmailNormalized: "asha.rao@example.com",
    createdAt: new Date("2026-08-23T09:00:00.000Z"),
    estimateSnapshot: {
      clientName: "Asha Rao", projectName: "Aurora Residence", location: "Bengaluru", propertyType: "Apartment",
      lineItems: [{ catalogueId: "ceiling", roomName: "Living room", specification: "Gypsum", unit: "sqft", rate: 120, quantity: 100, included: true, amount: 12000 }],
      subtotal: 12_000,
      gst: 2_160,
      total: 14_160
    },
    sendGeneration: 2,
    assignedAdminId: "admin-1",
    deliveryStatus: "sent",
    deliveryAttemptCount: 1,
    deliveredAt: new Date("2026-08-23T09:01:00.000Z"),
    status: "pending",
    decision: null,
    decisionSource: null,
    decisionNote: null,
    decidedById: null,
    decidedAt: null,
    version: 4
  }];
  const users: RecordValue[] = [
    { _id: "default-project-manager", name: "Default Project Manager", email: "default-pm@example.test",
      emailNormalized: "default-pm@example.test", role: "site_manager", active: options.defaultState !== "inactive", accountKind: "standard",
      createdAt: NOW, updatedAt: NOW },
    {
      _id: "designer-1",
      name: "Dev Designer",
      email: "dev.designer@lisno.example",
      emailNormalized: "dev.designer@lisno.example",
      role: "designer",
      managerId: "manager-1",
      active: true,
      accountKind: "standard",
      createdAt: new Date("2025-01-01T00:00:00.000Z")
    },
    {
      _id: "manager-1",
      name: "Maya Manager",
      email: "maya.manager@lisno.example",
      emailNormalized: "maya.manager@lisno.example",
      role: "design_manager",
      managerId: null,
      active: true,
      accountKind: "standard",
      createdAt: new Date("2025-01-01T00:00:00.000Z")
    },
    ...(options.activeClient === false ? [] : [{
      _id: "client-1",
      name: "Asha Rao",
      email: "asha.rao@example.com",
      emailNormalized: "asha.rao@example.com",
      role: "client",
      managerId: null,
      active: true,
      accountKind: "standard",
      createdAt: new Date("2025-01-01T00:00:00.000Z")
    }])
  ];
  const projects: RecordValue[] = [];
  const proofs: RecordValue[] = [];
  const stageTransitions: RecordValue[] = [];
  const audits: RecordValue[] = [];
  const readiness = options.readiness ?? {
    ready: true,
    total: 2,
    approved: 2,
    awaitingReview: 0,
    changesRequested: 0
  };

  const snapshots = () => structuredClone({ estimates, leads, rounds, users, projects, proofs, stageTransitions, audits });
  const restore = (snapshot: ReturnType<typeof snapshots>) => {
    for (const [target, source] of [
      [estimates, snapshot.estimates],
      [leads, snapshot.leads],
      [rounds, snapshot.rounds],
      [users, snapshot.users],
      [projects, snapshot.projects],
      [proofs, snapshot.proofs],
      [stageTransitions, snapshot.stageTransitions],
      [audits, snapshot.audits]
    ] as const) target.splice(0, target.length, ...structuredClone(source));
  };
  const session = {
    withTransaction: vi.fn(async (operation: () => Promise<unknown>) => {
      const snapshot = snapshots();
      let callbackCompleted = false;
      try {
        const result = await operation();
        callbackCompleted = true;
        if (options.transactionErrorAfterCallback !== undefined) {
          throw options.transactionErrorAfterCallback;
        }
        return result;
      } catch (error) {
        if (!callbackCompleted || options.rollbackAfterCallback) {
          restore(snapshot);
          if (callbackCompleted && options.competingRoundAfterCallback) {
            Object.assign(
              rounds[0],
              structuredClone(options.competingRoundAfterCallback)
            );
          }
          if (callbackCompleted && options.competingProofAfterCallback) {
            proofs.push(structuredClone(options.competingProofAfterCallback));
          }
        }
        throw error;
      }
    }),
    endSession: vi.fn(async () => undefined)
  };
  vi.spyOn(mongoose, "startSession").mockResolvedValue(session as never);
  mockAuthorizationFence(session);

  vi.spyOn(EstimateModel, "findById").mockImplementation((id) =>
    query(estimates.find((item) => item._id === id) ?? null, session) as never
  );
  vi.spyOn(EstimateModel, "findOne").mockImplementation((filter) =>
    query(
      estimates.find((item) => matches(item, filter as RecordValue)) ?? null,
      session
    ) as never
  );
  vi.spyOn(EstimateModel, "updateOne").mockImplementation(async (filter, update, updateOptions) => {
    expect((updateOptions as RecordValue)?.session).toBe(session);
    const item = estimates.find((candidate) => matches(candidate, filter as RecordValue));
    if (item) applyUpdate(item, update as RecordValue);
    return { matchedCount: item ? 1 : 0, modifiedCount: item ? 1 : 0 } as never;
  });

  vi.spyOn(LeadModel, "findById").mockImplementation((id) =>
    query(leads.find((item) => item._id === id) ?? null, session) as never
  );
  vi.spyOn(LeadModel, "findOne").mockImplementation((filter) =>
    query(leads.find((item) => matches(item, filter as RecordValue)) ?? null, session) as never
  );
  vi.spyOn(LeadModel, "updateOne").mockImplementation(async (filter, update, updateOptions) => {
    expect((updateOptions as RecordValue)?.session).toBe(session);
    const item = leads.find((candidate) => matches(candidate, filter as RecordValue));
    if (item) applyUpdate(item, update as RecordValue);
    return { matchedCount: item ? 1 : 0, modifiedCount: item ? 1 : 0 } as never;
  });

  vi.spyOn(EstimateClientReviewRoundModel, "findById").mockImplementation((id) =>
    query(rounds.find((item) => item._id === id) ?? null, session) as never
  );
  vi.spyOn(EstimateClientReviewRoundModel, "findOne").mockImplementation((filter) => {
    const filterRecord = filter as RecordValue;
    const recoveryProbe = filterRecord.decisionSource === "admin_proof" ||
      Array.isArray(filterRecord.status?.$in);
    const expectedSession = recoveryProbe
      ? undefined
      : session;
    return query(
      rounds.find((item) => matches(item, filterRecord)) ?? null,
      expectedSession,
      recoveryProbe
        ? options.recoveryProbeError
        : undefined
    ) as never;
  });
  vi.spyOn(EstimateClientReviewRoundModel, "updateOne").mockImplementation(async (filter, update, updateOptions) => {
    expect((updateOptions as RecordValue)?.session).toBe(session);
    const item = rounds.find((candidate) => matches(candidate, filter as RecordValue));
    if (item) applyUpdate(item, update as RecordValue);
    return { matchedCount: item ? 1 : 0, modifiedCount: item ? 1 : 0 } as never;
  });

  vi.spyOn(ProjectInitiationDefaultsModel, "findById").mockImplementation(() => query(options.defaultState === "missing" ? null : {
    _id: "organization", projectManagerId: "default-project-manager", version: 1,
    updatedById: "default-super-admin", updatedAt: NOW
  }, session) as never);
  vi.spyOn(UserModel, "findById").mockImplementation((id) =>
    query(users.find((item) => item._id === id) ?? null, session) as never
  );
  vi.spyOn(UserModel, "findOne").mockImplementation((filter) => {
    const found = users
      .filter((item) => matches(item, filter as RecordValue))
      .sort((left, right) => Number(left.createdAt) - Number(right.createdAt))[0] ?? null;
    return query(found, session) as never;
  });

  vi.spyOn(ProjectModel, "create").mockImplementation(async (input, createOptions) => {
    expect(createOptions).toEqual({ session });
    projects.push(...structuredClone(input as RecordValue[]));
    return input as never;
  });
  vi.spyOn(ProjectModel, "findById").mockImplementation((id) =>
    query(projects.find((item) => item._id === id) ?? null, session) as never
  );
  vi.spyOn(ProjectModel, "updateOne").mockImplementation(async (filter, update, updateOptions) => {
    expect((updateOptions as RecordValue)?.session).toBe(session);
    const item = projects.find((candidate) => matches(candidate, filter as RecordValue));
    if (item) applyUpdate(item, update as RecordValue);
    return { matchedCount: item ? 1 : 0, modifiedCount: item ? 1 : 0 } as never;
  });

  vi.spyOn(LeadStageTransitionModel, "create").mockImplementation(async (input, createOptions) => {
    expect(createOptions).toEqual({ session });
    stageTransitions.push(...structuredClone(input as RecordValue[]));
    return input as never;
  });
  vi.spyOn(EstimateClientResponseProofModel, "create").mockImplementation(async (input, createOptions) => {
    expect(createOptions).toEqual({ session });
    proofs.push(...structuredClone(input as RecordValue[]));
    return input as never;
  });
  vi.spyOn(EstimateClientResponseProofModel, "findOne").mockImplementation((filter) =>
    query(
      proofs.find((item) => matches(item, filter as RecordValue)) ?? null,
      undefined
    ) as never
  );

  const audit = {
    append: vi.fn(),
    appendInMongoTransaction: vi.fn(async (event: RecordValue, auditSession: unknown) => {
      expect(auditSession).toBe(session);
      audits.push(structuredClone(event));
      return event;
    }),
    list: vi.fn(),
    listForDesigner: vi.fn()
  };
  const estimateDesigns = {
    approvalReadinessForDecision: vi.fn(async (_estimateId: string, decisionSession: unknown) => {
      expect(decisionSession).toBe(session);
      return readiness;
    }),
    approvalReadiness: vi.fn(() => {
      throw new Error("The role-gated readiness method must not be used by decisions.");
    })
  };
  const reviews = {
    requireDecisionScope: vi.fn(async (_actor, _roundId, reviewSession) => {
      expect(reviewSession).toBe(session);
    })
  };
  const finance = {
    ensurePending: vi.fn(async (_input, financeSession) => {
      expect(financeSession).toBe(session);
    })
  };
  const service = createEstimateDecisionService({
    audit,
    estimateDesigns,
    reviews,
    finance,
    now: () => new Date(NOW)
  } as never);

  return {
    service,
    estimates,
    leads,
    rounds,
    users,
    projects,
    proofs,
    stageTransitions,
    audits,
    session,
    audit,
    estimateDesigns,
    reviews,
    finance
  };
}

function linkExistingProject(
  state: ReturnType<typeof setup>,
  clientId: string | null
): void {
  state.estimates[0].projectId = "project-linked";
  state.leads[0].projectId = "project-linked";
  state.rounds[0].projectId = "project-linked";
  state.projects.push({
    _id: "project-linked",
    name: "Aurora Residence",
    clientId,
    clientName: "Asha Rao",
    clientEmail: "asha.rao@example.com",
    clientEmailNormalized: "asha.rao@example.com",
    clientMobile: "+919999999999",
    clientAddress: "Bengaluru",
    initiatingDesignerId: null,
    assignedEstimatorId: "estimator-1",
    assignedDesignerIds: [],
    managerId: null,
    status: "planning",
    location: "Bengaluru",
    plannedStartAt: new Date("2026-08-23T00:00:00.000Z"),
    plannedEndAt: new Date("2026-11-21T00:00:00.000Z")
  });
}

function portalInput(overrides: Partial<DecisionInput> = {}): DecisionInput {
  return {
    estimateId: "estimate-1",
    round: { id: "round-1", expectedVersion: 4 },
    decision: "request_changes",
    note: "Move the ceiling edge inward.",
    context: { source: "client_portal", actor: CLIENT, proof: null },
    ...overrides
  } as DecisionInput;
}

function adminInput(overrides: Partial<DecisionInput> = {}): DecisionInput {
  return {
    estimateId: "estimate-1",
    round: { id: "round-1", expectedVersion: 4 },
    decision: "approve",
    note: "Signed approval received.",
    context: { source: "admin_proof", actor: ADMIN, proof: PROOF },
    ...overrides
  } as DecisionInput;
}

function expectApiError(error: unknown, code: string, status?: number): void {
  expect(error).toBeInstanceOf(ApiError);
  expect(error).toMatchObject({ code, ...(status === undefined ? {} : { status }) });
}

function expectProofRetentionSignal(
  error: unknown,
  expected: boolean
): void {
  expect(isEstimateDecisionProofRetentionError(error)).toBe(expected);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("EstimateDecisionService Client compatibility", () => {
  it("rejects an owned estimate whose Lead is unassigned without fabricating an owner", async () => {
    const state = setup();
    state.leads[0].ownerId = null;
    await expect(state.service.decide(portalInput({ decision: "approve" }))).rejects.toMatchObject({
      status: 409, code: "PROJECT_LINK_CONFLICT"
    });
    expect(state.projects).toHaveLength(0);
    expect(state.estimates[0].status).toBe("sent_to_client");
    expect(state.finance.ensurePending).not.toHaveBeenCalled();
  });
  it("records the Client decision against the viewed round token", async () => {
    const state = setup();

    const result = await state.service.decide(portalInput());

    expect(result.estimate).toMatchObject({
      id: "estimate-1",
      status: "client_changes_requested",
      version: 8,
      designLifecycleVersion: 4,
      clientDecisionAt: NOW
    });
    expect(result.estimate).not.toHaveProperty("_id");
    expect(result.clientReview).toEqual({
      id: "round-1",
      sendGeneration: 2,
      estimateVersion: 7,
      version: 5,
      deliveryStatus: "sent",
      deliveryAttemptCount: 1,
      deliveredAt: "2026-08-23T09:01:00.000Z",
      status: "changes_requested"
    });
    expect(state.rounds[0]).toMatchObject({
      estimateId: "estimate-1",
      status: "changes_requested",
      decision: "request_changes",
      decisionSource: "client_portal",
      decisionNote: "Move the ceiling edge inward.",
      decidedById: "client-1",
      decidedAt: NOW,
      version: 5
    });
    expect(state.proofs).toEqual([]);
    expect(state.audits.map((event) => event.action)).toEqual([
      "estimate_design_final_changes_requested",
      "estimate_client_response_recorded_through_portal"
    ]);
    expect(state.audits[0]).toMatchObject({
      actorId: "client-1",
      newValues: expect.objectContaining({
        status: "client_changes_requested",
        noteLength: 29
      })
    });
    expect(state.audits[1]).toEqual({
      actorId: "client-1",
      action: "estimate_client_response_recorded_through_portal",
      entityType: "estimate_client_review_round",
      entityId: "round-1",
      occurredAt: NOW.toISOString(),
      oldValues: { status: "pending" },
      newValues: {
        status: "changes_requested",
        estimateStatus: "client_changes_requested",
        decision: "request_changes",
        decisionSource: "client_portal",
        noteLength: 29
      }
    });
  });

  it("uses normalized Lead email ownership and preserves the not-found boundary", async () => {
    const state = setup();
    state.leads[0].clientEmail = "someone.else@example.com";

    await state.service.decide(portalInput()).then(
      () => expect.fail("Expected a foreign Client estimate to be hidden."),
      (error) => expectApiError(error, "ESTIMATE_NOT_FOUND", 404)
    );

    expect(state.estimates[0].status).toBe("sent_to_client");
    expect(state.rounds[0].status).toBe("pending");
    expect(state.audits).toEqual([]);
  });

  it("rejects a legacy Client estimate without an immutable review round", async () => {
    const state = setup({ round: false });
    await expect(state.service.decide(portalInput({ round: null }))).rejects.toMatchObject({ code: "ESTIMATE_NOT_REVIEWABLE", status: 409 });
    expect(state.audits).toEqual([]);
    expect(state.estimates[0].status).toBe("sent_to_client");
  });

  it("rejects a null portal round when a current review round exists", async () => {
    const state = setup();

    await state.service.decide(portalInput({ round: null })).then(
      () => expect.fail("Expected the current review round to remain authoritative."),
      (error) => expectApiError(error, "ESTIMATE_NOT_REVIEWABLE", 409)
    );

    expect(state.estimates[0]).toMatchObject({
      status: "sent_to_client",
      version: 7,
      designLifecycleVersion: 3
    });
    expect(state.rounds[0]).toMatchObject({ status: "pending", version: 4 });
    expect(state.audits).toEqual([]);
  });

  it.each(["", "   "])("requires a nonblank Client changes note: %j", async (note) => {
    const state = setup();
    await expect(state.service.decide(portalInput({ note }))).rejects.toMatchObject({ code: "ESTIMATE_CLIENT_NOTE_REQUIRED", status: 400 });
    expect(state.audits).toEqual([]);
  });

  it("rejects an untrustworthy submitted snapshot without writes", async () => {
    const state = setup();
    state.rounds[0].estimateSnapshot = null;
    await expect(state.service.decide(portalInput())).rejects.toMatchObject({ code: "ESTIMATE_NOT_REVIEWABLE", status: 409 });
    expect(state.audits).toEqual([]);
  });

  it("approves the commercial estimate without consulting drawing readiness", async () => {
    const state = setup({
      readiness: { ready: false, total: 2, approved: 1, awaitingReview: 1, changesRequested: 0 }
    });

    const result = await state.service.decide(
      portalInput({ decision: "approve", note: "" })
    );

    expect(result.estimate).toMatchObject({
      status: "client_approved",
      version: 8,
      designLifecycleVersion: 4,
      designFrozenAt: null,
      designPlanStatus: "pending_assignment",
      designPlanVersion: 0,
      designPlanDesignerId: null
    });
    expect(state.projects).toEqual([
      expect.objectContaining({
        assignedEstimatorId: "estimator-1",
        initiatingDesignerId: null,
        assignedDesignerIds: [],
        managerId: null,
        status: "planning"
      })
    ]);
    expect(state.rounds[0]).toMatchObject({
      status: "approved",
      version: 5
    });
    expect(state.estimateDesigns.approvalReadinessForDecision).not.toHaveBeenCalled();
    expect(state.estimateDesigns.approvalReadiness).not.toHaveBeenCalled();
    expect(state.finance.ensurePending).toHaveBeenCalledWith({
      projectId: result.estimate.projectId,
      estimateId: "estimate-1",
      estimateVersion: 7,
      estimateReviewRoundId: "round-1",
      approvedSubtotalRupees: 12_000,
      approvedGstRupees: 2_160,
      approvedContractTotalRupees: 14_160,
      createdById: "client-1",
      occurredAt: NOW
    }, state.session);
  });

  it.each(["missing", "inactive"] as const)("approves with an unassigned Project Manager when the default is %s", async defaultState => {
    const state = setup({ defaultState });
    await state.service.decide(portalInput({ decision: "approve" }));
    expect(state.projects).toHaveLength(1);
    expect(state.projects[0].programManagerId).toBeNull();
    expect(state.estimates[0]).toMatchObject({ status: "client_approved", projectId: state.projects[0]._id, version: 8 });
    expect(state.rounds[0]).toMatchObject({ status: "approved", version: 5 });
    expect(ProjectInitiationDefaultsModel.findById).not.toHaveBeenCalled();
  });

  it("keeps a linked project's owner when the current default is missing", async () => {
    const state = setup({ defaultState: "missing" });
    linkExistingProject(state, "client-1");
    state.projects[0].programManagerId = "original-project-manager";
    await state.service.decide(portalInput({ decision: "approve" }));
    expect(state.projects).toHaveLength(1);
    expect(state.projects[0].programManagerId).toBe("original-project-manager");
    expect(ProjectInitiationDefaultsModel.findById).not.toHaveBeenCalled();
  });

  it("opens pending design assignment after Client commercial approval", async () => {
    const state = setup();

    const result = await state.service.decide(portalInput({ decision: "approve", note: "Looks good." }));

    expect(result.estimate).toMatchObject({
      id: "estimate-1",
      status: "client_approved",
      version: 8,
      designLifecycleVersion: 4,
      designFrozenAt: null,
      designPlanStatus: "pending_assignment",
      designPlanVersion: 0,
      designPlanDesignerId: null,
      clientDecisionAt: NOW
    });
    expect(state.projects).toHaveLength(1);
    expect(state.projects[0]).toMatchObject({
      clientId: "client-1",
      clientEmailNormalized: "asha.rao@example.com",
      initiatingDesignerId: null,
      assignedEstimatorId: "estimator-1",
      assignedDesignerIds: [],
      managerId: null,
      programManagerId: null,
      status: "planning"
    });
    expect(state.audits[0]).toMatchObject({ actorId: CLIENT.id, action: "project_created", newValues: {
      programManagerId: null
    } });
    expect(state.leads[0]).toMatchObject({
      stage: "won",
      nextAction: "Assign Designer for design plan",
      nextActionAt: NOW,
      nextActionSource: "workflow",
      stageEnteredAt: NOW
    });
    expect(state.stageTransitions).toEqual([{
      _id: expect.stringMatching(/^lead-stage-/), leadId: state.leads[0]._id, fromStage: "estimate_sent", toStage: "won",
      occurredAt: NOW, actorId: CLIENT.id, salesOwnerId: "estimator-1", source: "estimate_decision", activityId: null
    }]);
    expect(state.estimates[0].reviews.at(-1)).toMatchObject({
      actorId: "client-1",
      action: "client_approved",
      note: "Looks good.",
      occurredAt: NOW
    });
    expect(state.estimates[0].notifications).toEqual([]);
    expect(state.audits.map((event) => event.action)).toEqual([
      "project_created",
      "estimate_design_final_approved",
      "estimate_client_response_recorded_through_portal"
    ]);
    expect(state.audits[2]).toEqual({
      actorId: "client-1",
      action: "estimate_client_response_recorded_through_portal",
      entityType: "estimate_client_review_round",
      entityId: "round-1",
      occurredAt: NOW.toISOString(),
      oldValues: { status: "pending" },
      newValues: {
        status: "approved",
        estimateStatus: "client_approved",
        decision: "approve",
        decisionSource: "client_portal",
        noteLength: 11
      }
    });
    expect(state.proofs).toEqual([]);
  });
});

describe("EstimateDecisionService Admin proof decisions", () => {
  it.each(["approve", "request_changes"] as const)(
    "requires immutable proof metadata for Admin %s",
    async (decision) => {
      const state = setup();

      await state.service.decide(adminInput({
        decision,
        note: decision === "request_changes" ? "Change the finish." : "",
        context: { source: "admin_proof", actor: ADMIN, proof: null } as never
      })).then(
        () => expect.fail("Expected Admin proof to be required."),
        (error) => expectApiError(error, "ESTIMATE_CLIENT_PROOF_REQUIRED", 400)
      );

      expect(state.proofs).toEqual([]);
      expect(state.rounds[0].status).toBe("pending");
      expect(state.estimates[0].status).toBe("sent_to_client");
    }
  );

  it("requires a non-empty Admin request-changes note", async () => {
    const state = setup();

    await state.service.decide(adminInput({ decision: "request_changes", note: "   " })).then(
      () => expect.fail("Expected an Admin rejection reason."),
      (error) => expectApiError(error, "ESTIMATE_CLIENT_NOTE_REQUIRED", 400)
    );

    expect(state.proofs).toEqual([]);
    expect(state.rounds[0].status).toBe("pending");
  });

  it("enforces current Admin assignment/scope before changing the round", async () => {
    const state = setup();
    state.reviews.requireDecisionScope.mockRejectedValueOnce(
      apiError("ESTIMATE_CLIENT_REVIEW_NOT_FOUND", 404)
    );

    await state.service.decide(adminInput()).then(
      () => expect.fail("Expected current Admin scope to be enforced."),
      (error) => expectApiError(error, "ESTIMATE_CLIENT_REVIEW_NOT_FOUND", 404)
    );

    expect(state.reviews.requireDecisionScope).toHaveBeenCalledWith(
      ADMIN,
      "round-1",
      state.session
    );
    expect(state.proofs).toEqual([]);
    expect(state.audits).toEqual([]);
  });

  it("rejects a substituted estimate ID or stale round version at the shared CAS boundary", async () => {
    const wrongEstimate = setup();

    await wrongEstimate.service.decide(adminInput({ estimateId: "estimate-foreign" } as never)).then(
      () => expect.fail("Expected the round/estimate mismatch to fail."),
      (error) => expectApiError(error, "ESTIMATE_NOT_REVIEWABLE", 409)
    );
    expect(wrongEstimate.proofs).toEqual([]);

    vi.restoreAllMocks();
    const stale = setup();
    await stale.service.decide(adminInput({
      round: { id: "round-1", expectedVersion: 3 }
    })).then(
      () => expect.fail("Expected the stale round version to fail."),
      (error) => expectApiError(error, "ESTIMATE_NOT_REVIEWABLE", 409)
    );
    expect(stale.proofs).toEqual([]);
    expect(stale.rounds[0]).toMatchObject({ status: "pending", version: 4 });
  });

  it("rejects a null round for Admin source", async () => {
    const state = setup();

    await state.service.decide(adminInput({ round: null })).then(
      () => expect.fail("Expected Admin decisions to require a current round."),
      (error) => expectApiError(error, "ESTIMATE_NOT_REVIEWABLE", 409)
    );

    expect(state.proofs).toEqual([]);
    expect(state.audits).toEqual([]);
  });

  it("stores Admin proof and true actor/source metadata in the same decision transaction", async () => {
    const state = setup();

    const result = await state.service.decide(adminInput({
      decision: "request_changes",
      note: "  Replace the laminate finish.  "
    }));

    expect(result.estimate).toMatchObject({ status: "client_changes_requested", version: 8 });
    expect(state.rounds[0]).toMatchObject({
      status: "changes_requested",
      decision: "request_changes",
      decisionSource: "admin_proof",
      decisionNote: "Replace the laminate finish.",
      decidedById: "admin-1",
      decidedAt: NOW,
      version: 5
    });
    expect(state.proofs).toEqual([
      expect.objectContaining({
        reviewRoundId: "round-1",
        estimateId: "estimate-1",
        storageReference: PROOF.storageReference,
        originalFilename: PROOF.originalFilename,
        mimeType: PROOF.mimeType,
        byteSize: PROOF.byteSize,
        sha256: PROOF.sha256,
        uploadedById: "admin-1",
        uploadedAt: NOW
      })
    ]);
    expect(state.audits.map((event) => event.action)).toEqual([
      "estimate_design_final_changes_requested",
      "estimate_client_changes_recorded_by_admin",
      "estimate_client_proof_stored"
    ]);
    expect(state.audits[1]).toEqual({
      actorId: "admin-1",
      action: "estimate_client_changes_recorded_by_admin",
      entityType: "estimate_client_review_round",
      entityId: "round-1",
      occurredAt: NOW.toISOString(),
      oldValues: { status: "pending" },
      newValues: {
        status: "changes_requested",
        estimateStatus: "client_changes_requested",
        decision: "request_changes",
        decisionSource: "admin_proof",
        noteLength: 28,
        recordedOnBehalfOf: "client"
      }
    });
    const serializedAudit = JSON.stringify(state.audits);
    expect(serializedAudit).not.toContain(PROOF.storageReference);
    expect(serializedAudit).not.toContain(PROOF.originalFilename);
    expect(serializedAudit).not.toContain("Replace the laminate finish.");
  });

  it("returns the committed Admin result after an ambiguous commit acknowledgement", async () => {
    const rawDriverError = Object.assign(
      new Error("commit result unknown: raw-provider-secret"),
      { errorLabels: ["UnknownTransactionCommitResult"] }
    );
    const state = setup({ transactionErrorAfterCallback: rawDriverError });

    const result = await state.service.decide(adminInput({
      decision: "request_changes",
      note: "  Replace the laminate finish.  "
    }));

    expect(result).toMatchObject({
      estimate: {
        id: "estimate-1",
        status: "client_changes_requested",
        version: 8
      },
      clientReview: {
        id: "round-1",
        estimateVersion: 7,
        version: 5,
        status: "changes_requested"
      }
    });
    expect(EstimateClientReviewRoundModel.findOne).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: "round-1",
        estimateId: "estimate-1",
        estimateVersion: 7,
        status: "changes_requested",
        decision: "request_changes",
        decisionSource: "admin_proof",
        decisionNote: "Replace the laminate finish.",
        decidedById: "admin-1",
        decidedAt: NOW,
        version: 5
      })
    );
    expect(EstimateClientResponseProofModel.findOne).toHaveBeenCalledWith(
      expect.objectContaining({
        reviewRoundId: "round-1",
        estimateId: "estimate-1",
        storageReference: PROOF.storageReference,
        originalFilename: PROOF.originalFilename,
        mimeType: PROOF.mimeType,
        byteSize: PROOF.byteSize,
        sha256: PROOF.sha256,
        uploadedById: "admin-1",
        uploadedAt: NOW
      })
    );
    expect(JSON.stringify(result)).not.toContain("raw-provider-secret");
  });

  it.each([
    ["the exact committed tuple is not yet visible", { rollbackAfterCallback: true }],
    [
      "the exact committed tuple probe fails",
      { recoveryProbeError: new Error("probe failed: raw-probe-secret") }
    ]
  ] as const)(
    "returns a bounded proof-retention signal when %s",
    async (_case, recoveryOptions) => {
      const rawDriverError = Object.assign(
        new Error("commit result unknown: raw-driver-secret"),
        { errorLabels: ["UnknownTransactionCommitResult"] }
      );
      const state = setup({
        transactionErrorAfterCallback: rawDriverError,
        ...recoveryOptions
      });

      const error = await state.service.decide(adminInput()).then(
        () => expect.fail("Expected an indeterminate decision outcome."),
        (caught) => caught
      );

      expect(error).toMatchObject({
        status: 500,
        code: "ESTIMATE_DECISION_RECOVERY_FAILED",
        message: "Estimate decision state could not be confirmed safely."
      });
      expect(String(error)).not.toMatch(/raw-(?:driver|probe)-secret/u);
      expect(error).not.toHaveProperty("cause");
      expectProofRetentionSignal(error, true);
    }
  );

  it("keeps a confirmed competing terminal decision cleanup-eligible", async () => {
    const rawDriverError = Object.assign(
      new Error("commit rejected: raw-driver-secret"),
      { errorLabels: ["UnknownTransactionCommitResult"] }
    );
    const state = setup({
      transactionErrorAfterCallback: rawDriverError,
      rollbackAfterCallback: true,
      competingRoundAfterCallback: {
        status: "approved",
        decision: "approve",
        decisionSource: "client_portal",
        decisionNote: "Approved in the Client portal.",
        decidedById: "client-1",
        decidedAt: new Date("2026-08-24T09:30:01.000Z"),
        version: 5
      }
    });

    const error = await state.service.decide(adminInput({
      decision: "request_changes",
      note: "Replace the laminate finish."
    })).then(
      () => expect.fail("Expected the competing terminal decision to win."),
      (caught) => caught
    );

    expectApiError(error, "ESTIMATE_NOT_REVIEWABLE", 409);
    expect(String(error)).not.toContain("raw-driver-secret");
    expectProofRetentionSignal(error, false);
    expect(state.rounds[0]).toMatchObject({
      status: "approved",
      decision: "approve",
      decisionSource: "client_portal",
      decidedById: "client-1",
      version: 5
    });
    expect(state.proofs).toEqual([]);
  });

  it("treats an identical Admin tuple with a different one-to-one proof as a confirmed loser", async () => {
    const rawDriverError = Object.assign(
      new Error("commit rejected: raw-driver-secret"),
      { errorLabels: ["UnknownTransactionCommitResult"] }
    );
    const state = setup({
      transactionErrorAfterCallback: rawDriverError,
      rollbackAfterCallback: true,
      competingRoundAfterCallback: {
        status: "changes_requested",
        decision: "request_changes",
        decisionSource: "admin_proof",
        decisionNote: "Replace the laminate finish.",
        decidedById: "admin-1",
        decidedAt: new Date(NOW),
        version: 5
      },
      competingProofAfterCallback: {
        _id: "estimate-client-proof-competing",
        reviewRoundId: "round-1",
        estimateId: "estimate-1",
        storageReference: "estimate-client-proofs/competing-proof.pdf",
        originalFilename: "competing signed response.pdf",
        mimeType: "application/pdf",
        byteSize: 8_192,
        sha256: "b".repeat(64),
        uploadedById: "admin-1",
        uploadedAt: new Date(NOW)
      }
    });

    const error = await state.service.decide(adminInput({
      decision: "request_changes",
      note: "Replace the laminate finish."
    })).then(
      () => expect.fail("Expected the proof-owning Admin decision to win."),
      (caught) => caught
    );

    expectApiError(error, "ESTIMATE_NOT_REVIEWABLE", 409);
    expectProofRetentionSignal(error, false);
    expect(String(error)).not.toContain("raw-driver-secret");
    expect(EstimateClientResponseProofModel.findOne).toHaveBeenCalledWith({
      reviewRoundId: "round-1",
      estimateId: "estimate-1"
    });
    expect(state.proofs).toEqual([
      expect.objectContaining({
        _id: "estimate-client-proof-competing",
        storageReference: "estimate-client-proofs/competing-proof.pdf",
        sha256: "b".repeat(64)
      })
    ]);
  });

  it("links Admin approval to the matching active standard Client, never the Admin actor", async () => {
    const state = setup();
    const findClient = vi.mocked(UserModel.findOne);

    await state.service.decide(adminInput());

    expect(findClient).toHaveBeenCalledWith({
      emailNormalized: "asha.rao@example.com",
      role: "client",
      active: true,
      accountKind: "standard"
    });
    expect(state.projects[0]).toMatchObject({ clientId: "client-1" });
    expect(state.projects[0].clientId).not.toBe(ADMIN.id);
    expect(state.rounds[0]).toMatchObject({
      status: "approved",
      decisionSource: "admin_proof",
      decidedById: "admin-1"
    });
    expect(state.audits.map((event) => event.action)).toEqual([
      "project_created",
      "estimate_design_final_approved",
      "estimate_client_approval_recorded_by_admin",
      "estimate_client_proof_stored"
    ]);
  });

  it("uses a null Project client ID when no matching active standard Client exists", async () => {
    const state = setup({ activeClient: false });

    await state.service.decide(adminInput({ context: {
      source: "admin_proof",
      actor: SUPER_ADMIN,
      proof: PROOF
    } }));

    expect(state.projects[0]).toMatchObject({ clientId: null });
    expect(state.projects[0].clientId).not.toBe(SUPER_ADMIN.id);
  });

  it.each([
    ["a nullable unclaimed identity", false, null],
    ["the matching active Client identity", true, "client-1"]
  ] as const)(
    "reuses an existing linked project with %s",
    async (_case, activeClient, storedClientId) => {
      const state = setup({ activeClient });
      linkExistingProject(state, storedClientId);

      const result = await state.service.decide(adminInput());

      expect(result.estimate).toMatchObject({
        status: "client_approved",
        projectId: "project-linked"
      });
      expect(state.projects).toHaveLength(1);
      expect(state.projects[0]).toMatchObject({
        _id: "project-linked",
        clientId: storedClientId,
        assignedDesignerIds: [],
        managerId: null
      });
    }
  );

  it("rejects an existing linked project owned by a different Client", async () => {
    const state = setup({ activeClient: false });
    linkExistingProject(state, "client-other");

    await state.service.decide(adminInput()).then(
      () => expect.fail("Expected a different linked Client identity to conflict."),
      (error) => expectApiError(error, "PROJECT_LINK_CONFLICT", 409)
    );

    expect(state.projects[0]).toMatchObject({
      _id: "project-linked",
      clientId: "client-other",
      assignedDesignerIds: [],
      managerId: null
    });
    expect(state.estimates[0]).toMatchObject({
      status: "sent_to_client",
      projectId: "project-linked",
      version: 7
    });
    expect(state.rounds[0]).toMatchObject({ status: "pending", version: 4 });
    expect(state.proofs).toEqual([]);
    expect(state.audits).toEqual([]);
  });

  it("rechecks linked Client identity in the Project update CAS", async () => {
    const state = setup();
    linkExistingProject(state, null);
    let projectFilter: RecordValue | null = null;
    vi.mocked(ProjectModel.updateOne).mockImplementationOnce(
      async (filter, _update, updateOptions) => {
        expect((updateOptions as RecordValue)?.session).toBe(state.session);
        projectFilter = structuredClone(filter as RecordValue);
        return { matchedCount: 0, modifiedCount: 0 } as never;
      }
    );

    await state.service.decide(adminInput()).then(
      () => expect.fail("Expected concurrent linked Client ownership to conflict."),
      (error) => expectApiError(error, "PROJECT_LINK_CONFLICT", 409)
    );

    expect(projectFilter).toEqual(expect.objectContaining({
      _id: "project-linked",
      clientId: { $in: [null, "client-1"] }
    }));
    expect(state.projects[0]).toMatchObject({
      clientId: null,
      assignedDesignerIds: [],
      managerId: null
    });
    expect(state.estimates[0]).toMatchObject({ status: "sent_to_client", version: 7 });
    expect(state.rounds[0]).toMatchObject({ status: "pending", version: 4 });
    expect(state.proofs).toEqual([]);
    expect(state.audits).toEqual([]);
  });

  it("rolls back final-audit failure and keeps its uploaded proof cleanup-eligible", async () => {
    const state = setup();
    const lateFailure = new Error("late proof audit failure");
    state.audit.appendInMongoTransaction.mockImplementation(
      async (event: RecordValue, auditSession: unknown) => {
        expect(auditSession).toBe(state.session);
        state.audits.push(structuredClone(event));
        if (event.action === "estimate_client_proof_stored") throw lateFailure;
        return event;
      }
    );

    const error = await state.service.decide(adminInput()).then(
      () => expect.fail("Expected the transactional audit failure."),
      (caught) => caught
    );

    expect(error).toBe(lateFailure);
    expectProofRetentionSignal(error, false);
    expect(EstimateClientResponseProofModel.findOne).not.toHaveBeenCalled();

    expect(EstimateModel.updateOne).toHaveBeenCalledOnce();
    expect(LeadModel.updateOne).toHaveBeenCalledOnce();
    expect(EstimateClientReviewRoundModel.updateOne).toHaveBeenCalledOnce();
    expect(ProjectModel.create).toHaveBeenCalledOnce();
    expect(EstimateClientResponseProofModel.create).toHaveBeenCalledOnce();
    expect(state.audit.appendInMongoTransaction).toHaveBeenCalledTimes(4);
    expect(state.estimates[0]).toMatchObject({
      status: "sent_to_client",
      projectId: null,
      version: 7,
      designLifecycleVersion: 3,
      designFrozenAt: null,
      clientDecisionAt: null,
      reviews: [],
      notifications: []
    });
    expect(state.leads[0]).toMatchObject({
      projectId: null,
      stage: "estimate_sent",
      nextAction: "client estimate decision"
    });
    expect(state.rounds[0]).toMatchObject({
      status: "pending",
      decision: null,
      decisionSource: null,
      decisionNote: null,
      decidedById: null,
      decidedAt: null,
      version: 4
    });
    expect(state.projects).toEqual([]);
    expect(state.proofs).toEqual([]);
    expect(state.audits).toEqual([]);
  });

  it("rolls back proof, round, Estimate, Lead, and audit writes when the shared Estimate CAS loses", async () => {
    const state = setup();
    vi.mocked(EstimateModel.updateOne).mockResolvedValueOnce({
      acknowledged: true,
      matchedCount: 0,
      modifiedCount: 0,
      upsertedCount: 0,
      upsertedId: null
    } as never);

    await state.service.decide(adminInput()).then(
      () => expect.fail("Expected a losing decision CAS to fail."),
      (error) => expectApiError(error, "ESTIMATE_NOT_REVIEWABLE", 409)
    );

    expect(state.estimates[0]).toMatchObject({
      status: "sent_to_client",
      version: 7,
      designLifecycleVersion: 3,
      designFrozenAt: null
    });
    expect(state.leads[0]).toMatchObject({ stage: "estimate_sent" });
    expect(state.stageTransitions).toEqual([]);
    expect(state.rounds[0]).toMatchObject({ status: "pending", version: 4 });
    expect(state.projects).toEqual([]);
    expect(state.proofs).toEqual([]);
    expect(state.audits).toEqual([]);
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
