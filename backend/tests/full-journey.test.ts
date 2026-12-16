import { ProjectInitiationDefaultsModel } from "../src/models/ProjectInitiationDefaults.js";
import { AuthorizationCoordinationModel } from "../src/models/AuthorizationCoordination.js";
import { createProjectDesignWorkflow } from "../src/domain/design-workflow.js";
import { Readable } from "node:stream";
import mongoose from "mongoose";
import { PDFDocument } from "pdf-lib";
import request from "supertest";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { createApp as createApplication } from "../src/app.js";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { EstimateDesignAnnotationDraftModel } from "../src/models/EstimateDesignAnnotationDraft.js";
import { EstimateDesignDrawingModel } from "../src/models/EstimateDesignDrawing.js";
import { EstimateDesignExtractionJobModel } from "../src/models/EstimateDesignExtractionJob.js";
import { EstimateDesignRevisionModel } from "../src/models/EstimateDesignRevision.js";
import { EstimateDesignSourcePageModel } from "../src/models/EstimateDesignSourcePage.js";
import { EstimateDesignUploadModel } from "../src/models/EstimateDesignUpload.js";
import { EstimateClientReviewRoundModel } from "../src/models/EstimateClientReviewRound.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { LeadModel } from "../src/models/Lead.js";
import { LeadStageTransitionModel } from "../src/models/LeadStageTransition.js";
import { ProjectModel } from "../src/models/Project.js";
import { UserModel } from "../src/models/User.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { demoSeedData } from "../src/seed/data.js";
import { createAuditService } from "../src/services/audit.service.js";
import { createProjectService } from "../src/services/project.service.js";
import { developmentDemoAuthentication } from "./helpers/development-demo-authentication.js";
import { withProjectInitiationDefault } from "./helpers/project-initiation-defaults.js";

const createApp = (dependencies: Parameters<typeof createApplication>[0]) =>
  createApplication({
    ...dependencies,
    developmentDemoAuthorization: developmentDemoAuthentication()
  });

const password = "LisnoDemo2026!";
let PDF: Buffer;
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADklEQVQImWP4DwYMEAoAU7oL9W/sIDEAAAAASUVORK5CYII=",
  "base64"
);
const CROP_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64"
);
const workerToken = "journey-worker-token-that-is-at-least-32-characters";

beforeAll(async () => {
  const document = await PDFDocument.create();
  document.addPage([612, 792]);
  PDF = Buffer.from(await document.save({ useObjectStreams: false }));
});

class JourneyStorage {
  readonly files = new Map<string, Buffer>();
  private sequence = 0;
  async save(input: { data: Buffer; extension: string }) {
    const reference = `journey-${++this.sequence}${input.extension}`;
    this.files.set(reference, input.data);
    return { reference };
  }
  async saveGenerated(input: { data: Buffer; extension: string }) {
    return this.save(input);
  }
  async delete(reference: string) { this.files.delete(reference); }
  async read(reference: string) {
    const data = this.files.get(reference);
    if (!data) throw new Error("missing file");
    return Buffer.from(data);
  }
  async open(reference: string) { const data = this.files.get(reference); if (!data) throw new Error("missing file"); return Readable.from(data); }
}

function modelQuery<T>(value: T) {
  const result: Record<string, any> = {
    sort: vi.fn(),
    select: vi.fn(),
    session: vi.fn(),
    lean: vi.fn(() => Object.assign(Promise.resolve(detachedLeanValue(value)), {
      exec: vi.fn(async () => detachedLeanValue(value))
    })),
    exec: vi.fn(async () => value)
  };
  result.sort.mockReturnValue(result);
  result.select.mockReturnValue(result);
  result.session.mockReturnValue(result);
  result.then = (
    resolve: (resolved: T) => unknown,
    reject: (error: unknown) => unknown
  ) => Promise.resolve(value).then(resolve, reject);
  return result;
}

function detachedLeanValue<T>(value: T): T {
  if (Array.isArray(value)) {
    return structuredClone(value.map((item) =>
      item && typeof item === "object"
        ? plainRecord(item as Record<string, any>)
        : item
    )) as T;
  }
  if (value && typeof value === "object") {
    return structuredClone(plainRecord(value as Record<string, any>)) as T;
  }
  return value;
}

function modelMatches(
  record: Record<string, any>,
  filter: Record<string, any>
): boolean {
  if (
    filter.$or &&
    !filter.$or.some((branch: Record<string, any>) =>
      modelMatches(record, branch)
    )
  ) {
    return false;
  }
  for (const [key, expected] of Object.entries(filter)) {
    if (key === "$or") continue;
    const actual = key.split(".").reduce((value, part) => value?.[part], record);
    if (expected === null && actual == null) continue;
    if (expected && typeof expected === "object" && !(expected instanceof Date)) {
      if ("$ne" in expected && actual === expected.$ne) return false;
      if ("$in" in expected && !expected.$in.includes(actual)) return false;
      if ("$gt" in expected && !(new Date(actual) > expected.$gt)) return false;
      if ("$size" in expected && (!Array.isArray(actual) || actual.length !== expected.$size)) return false;
      continue;
    }
    if (actual !== expected) return false;
  }
  return true;
}

function applyModelUpdate(
  record: Record<string, any>,
  update: Record<string, any>
) {
  Object.assign(record, update.$set ?? {});
  for (const [key, amount] of Object.entries(update.$inc ?? {})) {
    record[key] = Number(record[key] ?? 0) + Number(amount);
  }
  for (const [key, value] of Object.entries(update.$push ?? {})) {
    const additions =
      value && typeof value === "object" && "$each" in value
        ? value.$each
        : [value];
    record[key] ??= [];
    record[key].push(...additions);
  }
  for (const key of Object.keys(update.$currentDate ?? {})) {
    record[key] = new Date("2026-07-30T15:00:00.000Z");
  }
}

function setupEstimateDrawingJourneyModels() {
  const estimates: Array<Record<string, any>> = [{
    _id: "estimate-journey",
    leadId: "lead-journey",
    ownerId: "user-estimator-sales",
    projectId: null,
    status: "draft",
    version: 1,
    propertyType: "Apartment",
    designLifecycleVersion: 0,
    designFrozenAt: null,
    assignedDesignerId: "user-designer-ananya",
    rooms: [
      { id: "room-living", label: "Living Room", aliases: ["living hall"] },
      { id: "room-bedroom", label: "Bedroom", aliases: ["bed room"] }
    ],
    scopes: ["FC", "EL", "WE", "FL"],
    lineItems: [{
      catalogueId: "FC01",
      roomName: "Living Room",
      specification: "False ceiling",
      unit: "sqft",
      rate: 100,
      quantity: 10,
      included: true,
      amount: 1000
    }],
    subtotal: 1000,
    gst: 180,
    total: 1180,
    reviews: [],
    notifications: [],
    async save() {
      return this;
    },
    toObject() {
      return { ...this };
    }
  }];
  const leads: Array<Record<string, any>> = [{
    _id: "lead-journey",
    ownerId: "user-estimator-sales",
    projectId: null,
    clientName: "Rhea Kapoor",
    clientEmail: "client@aurora.example",
    clientMobile: "+91 90000 00000",
    projectName: "Estimate Drawing Journey",
    location: "Bengaluru",
    stage: "estimate_in_progress"
  }];
  const uploads: Array<Record<string, any>> = [];
  const jobs: Array<Record<string, any>> = [];
  const pages: Array<Record<string, any>> = [];
  const drawings: Array<Record<string, any>> = [];
  const revisions: Array<Record<string, any>> = [];
  const drafts: Array<Record<string, any>> = [];
  const clientReviewRounds: Array<Record<string, any>> = [];
  const projects: Array<Record<string, any>> = [];
  const auditEvents: Array<Record<string, any>> = [];
  const session = {
    withTransaction: vi.fn(async (operation: () => Promise<unknown>) =>
      operation()
    ),
    endSession: vi.fn(async () => undefined)
  };
  vi.spyOn(mongoose, "startSession").mockResolvedValue(session as never);
  mockAuthorizationFence(session);
  vi.spyOn(AuditEventModel, "create").mockImplementation(async (input) => {
    const events = structuredClone(input as Array<Record<string, any>>);
    auditEvents.push(...events);
    return events.map((event) => ({
      toObject: () => ({ ...event, id: event._id })
    })) as never;
  });

  vi.spyOn(EstimateModel, "findById").mockImplementation((id) =>
    modelQuery(estimates.find((record) => record._id === id) ?? null) as never
  );
  vi.spyOn(EstimateModel, "findOne").mockImplementation((filter) =>
    modelQuery(
      estimates.find((record) => modelMatches(record, filter as never)) ?? null
    ) as never
  );
  vi.spyOn(EstimateModel, "find").mockImplementation((filter) =>
    modelQuery(
      estimates.filter((record) => modelMatches(record, filter as never))
    ) as never
  );
  vi.spyOn(EstimateModel, "updateOne").mockImplementation(async (filter, update) => {
    const record = estimates.find((item) => modelMatches(item, filter as never));
    if (record) applyModelUpdate(record, update as never);
    return { matchedCount: record ? 1 : 0, modifiedCount: record ? 1 : 0 } as never;
  });
  vi.spyOn(EstimateModel, "aggregate").mockImplementation((pipeline) => {
    if ((pipeline as Array<Record<string, any>>).some((stage) => stage.$lookup?.as === "publishedRounds")) {
      const id = (pipeline as Array<Record<string, any>>).find((stage) => stage.$match?._id)?.$match._id;
      return modelQuery(estimates.filter((estimate) => !id || estimate._id === id).map((estimate) => ({
        ...plainRecord(estimate), clientLead: plainRecord(leads.find((lead) => lead._id === estimate.leadId)!),
        publishedRounds: clientReviewRounds.filter((round) => round.estimateId === estimate._id).sort((left, right) => right.sendGeneration - left.sendGeneration).slice(0, 1).map(plainRecord)
      }))) as never;
    }
    const match = (pipeline as Array<Record<string, any>>)
      .find((stage) => stage.$match)?.$match ?? {};
    const record = estimates.find((candidate) => modelMatches(candidate, match));
    return modelQuery(record ? [{ _id: record._id }] : []) as never;
  });
  vi.spyOn(LeadModel, "findById").mockImplementation((id) =>
    modelQuery(leads.find((record) => record._id === id) ?? null) as never
  );
  vi.spyOn(LeadModel, "findOne").mockImplementation((filter) =>
    modelQuery(
      leads.find((record) => modelMatches(record, filter as never)) ?? null
    ) as never
  );
  vi.spyOn(LeadModel, "find").mockImplementation((filter) =>
    modelQuery(
      leads.filter((record) => modelMatches(record, filter as never))
    ) as never
  );
  vi.spyOn(LeadModel, "updateOne").mockImplementation(async (filter, update) => {
    const record = leads.find((item) => modelMatches(item, filter as never));
    if (record) applyModelUpdate(record, update as never);
    return { matchedCount: record ? 1 : 0, modifiedCount: record ? 1 : 0 } as never;
  });
  vi.spyOn(LeadStageTransitionModel, "create").mockImplementation(async (input) => input as never);

  vi.spyOn(EstimateDesignUploadModel, "create").mockImplementation(async (input) => {
    uploads.push(...(input as Array<Record<string, any>>));
    return input as never;
  });
  vi.spyOn(EstimateDesignUploadModel, "findById").mockImplementation((id) =>
    modelQuery(uploads.find((record) => record._id === id) ?? null) as never
  );
  vi.spyOn(EstimateDesignUploadModel, "find").mockImplementation((filter) =>
    modelQuery(uploads.filter((record) => modelMatches(record, filter as never))) as never
  );
  vi.spyOn(EstimateDesignUploadModel, "updateOne").mockImplementation(async (filter, update) => {
    const record = uploads.find((item) => modelMatches(item, filter as never));
    if (record) applyModelUpdate(record, update as never);
    return { matchedCount: record ? 1 : 0, modifiedCount: record ? 1 : 0 } as never;
  });

  vi.spyOn(EstimateDesignExtractionJobModel, "create").mockImplementation(async (input) => {
    jobs.push(...(input as Array<Record<string, any>>));
    return input as never;
  });
  vi.spyOn(EstimateDesignExtractionJobModel, "findById").mockImplementation((id) =>
    modelQuery(jobs.find((record) => record._id === id) ?? null) as never
  );
  vi.spyOn(EstimateDesignExtractionJobModel, "findOne").mockImplementation((filter) =>
    modelQuery(
      jobs.find((record) => modelMatches(record, filter as never)) ?? null
    ) as never
  );
  vi.spyOn(EstimateDesignExtractionJobModel, "findOneAndUpdate").mockImplementation((filter, update) => {
    const record = jobs.find((item) => modelMatches(item, filter as never)) ?? null;
    if (record) applyModelUpdate(record, update as never);
    return modelQuery(record) as never;
  });
  vi.spyOn(EstimateDesignExtractionJobModel, "updateOne").mockImplementation(async (filter, update) => {
    const record = jobs.find((item) => modelMatches(item, filter as never));
    if (record) applyModelUpdate(record, update as never);
    return { matchedCount: record ? 1 : 0, modifiedCount: record ? 1 : 0 } as never;
  });

  vi.spyOn(EstimateDesignSourcePageModel, "create").mockImplementation(async (input) => {
    pages.push(...(input as Array<Record<string, any>>));
    return input as never;
  });
  vi.spyOn(EstimateDesignSourcePageModel, "findById").mockImplementation((id) =>
    modelQuery(pages.find((record) => record._id === id) ?? null) as never
  );
  vi.spyOn(EstimateDesignSourcePageModel, "find").mockImplementation((filter) =>
    modelQuery(pages.filter((record) => modelMatches(record, filter as never))) as never
  );

  vi.spyOn(EstimateDesignDrawingModel, "create").mockImplementation(async (input) => {
    drawings.push(...(input as Array<Record<string, any>>));
    return input as never;
  });
  vi.spyOn(EstimateDesignDrawingModel, "findById").mockImplementation((id) =>
    modelQuery(drawings.find((record) => record._id === id) ?? null) as never
  );
  vi.spyOn(EstimateDesignDrawingModel, "find").mockImplementation((filter) =>
    modelQuery(drawings.filter((record) => modelMatches(record, filter as never))) as never
  );
  vi.spyOn(EstimateDesignDrawingModel, "updateOne").mockImplementation(async (filter, update) => {
    const record = drawings.find((item) => modelMatches(item, filter as never));
    if (record) applyModelUpdate(record, update as never);
    return { matchedCount: record ? 1 : 0, modifiedCount: record ? 1 : 0 } as never;
  });

  vi.spyOn(EstimateDesignRevisionModel, "create").mockImplementation(async (input) => {
    revisions.push(...(input as Array<Record<string, any>>));
    return input as never;
  });
  vi.spyOn(EstimateDesignRevisionModel, "findById").mockImplementation((id) =>
    modelQuery(revisions.find((record) => record._id === id) ?? null) as never
  );
  vi.spyOn(EstimateDesignRevisionModel, "find").mockImplementation((filter) =>
    modelQuery(revisions.filter((record) => modelMatches(record, filter as never))) as never
  );
  vi.spyOn(EstimateDesignRevisionModel, "findOne").mockImplementation((filter) => {
    const candidates = revisions
      .filter((record) => modelMatches(record, filter as never))
      .sort((left, right) => right.revisionNumber - left.revisionNumber);
    return modelQuery(candidates[0] ?? null) as never;
  });
  vi.spyOn(EstimateDesignRevisionModel, "updateOne").mockImplementation(async (filter, update) => {
    const record = revisions.find((item) => modelMatches(item, filter as never));
    if (record) applyModelUpdate(record, update as never);
    return { matchedCount: record ? 1 : 0, modifiedCount: record ? 1 : 0 } as never;
  });
  vi.spyOn(EstimateDesignRevisionModel, "updateMany").mockImplementation(async (filter, update) => {
    const matched = revisions.filter((record) => modelMatches(record, filter as never));
    matched.forEach((record) => applyModelUpdate(record, update as never));
    return { matchedCount: matched.length, modifiedCount: matched.length } as never;
  });

  vi.spyOn(EstimateDesignAnnotationDraftModel, "findOne").mockImplementation((filter) =>
    modelQuery(drafts.find((record) => modelMatches(record, filter as never)) ?? null) as never
  );
  vi.spyOn(EstimateDesignAnnotationDraftModel, "findOneAndUpdate").mockImplementation((filter, update) => {
    let record = drafts.find((item) => modelMatches(item, filter as never));
    if (!record && filter.version === 0) {
      record = {
        _id: update.$setOnInsert._id,
        revisionId: filter.revisionId,
        clientId: filter.clientId,
        version: 0
      };
      drafts.push(record);
    }
    if (record) applyModelUpdate(record, update as never);
    return modelQuery(record ?? null) as never;
  });
  vi.spyOn(EstimateDesignAnnotationDraftModel, "deleteOne").mockImplementation(async (filter) => {
    const index = drafts.findIndex((record) => modelMatches(record, filter as never));
    if (index >= 0) drafts.splice(index, 1);
    return { deletedCount: index >= 0 ? 1 : 0 } as never;
  });

  const team = new Map([
    ["user-designer-ananya", {
      _id: "user-designer-ananya",
      name: "Ananya Rao",
      email: "ananya@lisno.example",
      role: "designer",
      active: true,
      managerId: "user-manager-aarav"
    }],
    ["user-manager-aarav", {
      _id: "user-manager-aarav",
      name: "Aarav Mehta",
      email: "aarav@lisno.example",
      role: "design_manager",
      active: true
    }]
  ]);
  team.set("journey-default-pm", { _id: "journey-default-pm", name: "Default Project Manager", email: "journey-pm@example.test",
    role: "site_manager", active: true, createdAt: new Date("2026-11-15T00:00:00Z"), updatedAt: new Date("2026-11-15T00:00:00Z") } as never);
  vi.spyOn(ProjectInitiationDefaultsModel, "findById").mockReturnValue(modelQuery({ _id: "organization", projectManagerId: "journey-default-pm", version: 1,
    updatedById: "user-super-admin", updatedAt: new Date("2026-11-15T00:00:00Z") }) as never);
  vi.spyOn(UserModel, "findById").mockImplementation((id) =>
    modelQuery(team.get(String(id)) ?? null) as never
  );
  vi.spyOn(UserModel, "findOne").mockImplementation((filter) =>
    modelQuery(
      [...team.values()].find((record) =>
        modelMatches(record, filter as never)
      ) ?? null
    ) as never
  );
  vi.spyOn(UserModel, "find").mockImplementation((filter) =>
    modelQuery(
      [...team.values()].filter((record) => modelMatches(record, filter as never))
    ) as never
  );
  vi.spyOn(UserModel, "aggregate").mockReturnValue(
    modelQuery([{ assignedAdminId: "user-super-admin" }]) as never
  );
  vi.spyOn(EstimateClientReviewRoundModel, "findOne").mockImplementation((filter) => {
    const candidates = clientReviewRounds
      .filter((record) => modelMatches(record, filter as never))
      .sort((left, right) =>
        Number(right.sendGeneration ?? 0) - Number(left.sendGeneration ?? 0) ||
        String(left._id).localeCompare(String(right._id))
      );
    return modelQuery(candidates[0] ?? null) as never;
  });
  vi.spyOn(EstimateClientReviewRoundModel, "create").mockImplementation(async (input) => {
    const created = (input as Array<Record<string, any>>).map((value) => {
      const record: Record<string, any> = {
        ...value,
        createdAt: value.createdAt ?? new Date("2026-07-30T15:00:00.000Z")
      };
      record.toObject = () => plainRecord(record);
      clientReviewRounds.push(record);
      return record;
    });
    return created as never;
  });
  vi.spyOn(EstimateClientReviewRoundModel, "findOneAndUpdate").mockImplementation((filter, update) => {
    const record = clientReviewRounds.find((candidate) =>
      modelMatches(candidate, filter as never)
    ) ?? null;
    if (record) applyModelUpdate(record, update as never);
    return modelQuery(record) as never;
  });
  vi.spyOn(EstimateClientReviewRoundModel, "updateOne").mockImplementation(async (filter, update) => {
    const record = clientReviewRounds.find((candidate) =>
      modelMatches(candidate, filter as never)
    );
    if (record) applyModelUpdate(record, update as never);
    return {
      matchedCount: record ? 1 : 0,
      modifiedCount: record ? 1 : 0
    } as never;
  });
  vi.spyOn(EstimateClientReviewRoundModel, "aggregate").mockImplementation(() => {
    const current = [...clientReviewRounds].sort((left, right) =>
      Number(right.sendGeneration ?? 0) - Number(left.sendGeneration ?? 0) ||
      String(left._id).localeCompare(String(right._id))
    )[0];
    return modelQuery(current ? [{
      id: current._id,
      sendGeneration: current.sendGeneration,
      estimateVersion: current.estimateVersion,
      version: current.version,
      deliveryStatus: current.deliveryStatus,
      deliveryAttemptCount: current.deliveryAttemptCount,
      deliveredAt: current.deliveredAt,
      status: current.status,
      scopeMatches: true
    }] : []) as never;
  });
  vi.spyOn(ProjectModel, "create").mockImplementation(async (input) => {
    projects.push(...(input as Array<Record<string, any>>));
    return input as never;
  });
  vi.spyOn(ProjectModel, "findById").mockImplementation((id) =>
    modelQuery(projects.find((record) => record._id === id) ?? null) as never
  );
  vi.spyOn(ProjectModel, "updateOne").mockImplementation(async (filter, update) => {
    const record = projects.find((item) => modelMatches(item, filter as never));
    if (record) applyModelUpdate(record, update as never);
    return { matchedCount: record ? 1 : 0, modifiedCount: record ? 1 : 0 } as never;
  });

  return {
    estimates,
    leads,
    uploads,
    jobs,
    pages,
    drawings,
    revisions,
    drafts,
    clientReviewRounds,
    projects,
    auditEvents
  };
}

function plainRecord(record: Record<string, any>) {
  return Object.fromEntries(
    Object.entries(record).filter(([, value]) => typeof value !== "function")
  );
}

function deepFreezeRecord<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const nested of Object.values(value as Record<string, unknown>)) {
      deepFreezeRecord(nested);
    }
    Object.freeze(value);
  }
  return value;
}

function immutableRecordSnapshot(record: Record<string, any>) {
  return deepFreezeRecord(structuredClone(plainRecord(record)));
}

function estimateResponseDto(record: Record<string, any>) {
  const { _id, ...plain } = plainRecord(record);
  return JSON.parse(JSON.stringify({ ...plain, id: _id }));
}

function setupWorkflowCharacterization(
  estimateOverrides: Record<string, any>,
  extraEstimateOverrides: Array<Record<string, any>> = []
) {
  const state = setupEstimateDrawingJourneyModels();
  const lead = Object.assign(state.leads[0]!, {
    _id: "lead-aurora",
    ownerId: "user-estimator-sales",
    projectId: null,
    clientName: "Rhea Kapoor",
    clientEmail: "client@aurora.example",
    clientMobile: "+91 90000 00000",
    projectName: "Aurora",
    location: "Pune",
    propertyType: "villa",
    stage: "estimate_in_progress",
    nextAction: "prepare estimate",
    nextActionAt: new Date("2026-09-01T10:00:00.000Z")
  });
  const base = plainRecord(state.estimates[0]!);
  const makeEstimate = (overrides: Record<string, any>) => {
    const record: Record<string, any> = {
      ...base,
      _id: "estimate-characterization",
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
      subtotal: 1000,
      gst: 180,
      total: 1180,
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
    };
    record.reviews = [...(overrides.reviews ?? record.reviews)];
    record.notifications = [...(overrides.notifications ?? record.notifications)];
    record.set = (values: Record<string, unknown>) => Object.assign(record, values);
    record.save = vi.fn(async () => record);
    record.toObject = () => plainRecord(record);
    return record;
  };
  const estimate = makeEstimate(estimateOverrides);
  const extraEstimates = extraEstimateOverrides.map(makeEstimate);
  state.estimates.splice(0, state.estimates.length, estimate, ...extraEstimates);

  const seed = structuredClone(demoSeedData);
  const app = createApp({
    repository: createMemoryRepository(seed),
    storage: new JourneyStorage(),
    auth: {
      jwtSecret: "journey-secret-that-is-at-least-thirty-two-characters",
      jwtExpiresInSeconds: 900
    },
    clock: () => new Date("2026-07-30T15:00:00.000Z")
  });
  const login = async (email: string) => {
    const response = await request(app)
      .post("/api/v1/auth/login")
      .send({ email, password })
      .expect(200);
    return `Bearer ${response.body.data.token}`;
  };
  return { app, estimate, extraEstimates, lead, login, state };
}

function addPublishedReview(fixture: ReturnType<typeof setupWorkflowCharacterization>) {
  const estimate = fixture.estimate;
  const lineItems = estimate.lineItems.length ? estimate.lineItems : [{ catalogueId: "FC01", roomName: "Living Room", specification: "False ceiling", unit: "sqft", rate: 100, quantity: 10, included: true, amount: 1000 }];
  estimate.lineItems = lineItems;
  const round = {
    _id: `round-${estimate._id}`, estimateId: estimate._id, leadId: fixture.lead._id,
    projectId: estimate.projectId, estimateVersion: estimate.version, version: 1, sendGeneration: 1,
    recipientEmailNormalized: fixture.lead.clientEmail, status: "pending", decision: null,
    createdAt: new Date("2026-07-30T14:00:00.000Z"), decidedAt: null, decisionNote: null,
    deliveryStatus: "disabled", deliveryAttemptCount: 0, deliveredAt: null,
    estimateSnapshot: { clientName: fixture.lead.clientName, projectName: fixture.lead.projectName, location: fixture.lead.location,
      propertyType: estimate.propertyType, lineItems: structuredClone(lineItems), subtotal: estimate.subtotal, gst: estimate.gst, total: estimate.total }
  };
  fixture.state.clientReviewRounds.push(round);
  return { reviewRoundId: round._id, reviewRoundVersion: round.version };
}

function expectNoWorkflowWrites(fixture: ReturnType<typeof setupWorkflowCharacterization>) {
  expect(fixture.estimate.save).not.toHaveBeenCalled();
  expect(EstimateModel.updateOne).not.toHaveBeenCalled();
  expect(LeadModel.updateOne).not.toHaveBeenCalled();
  expect(ProjectModel.create).not.toHaveBeenCalled();
  expect(AuditEventModel.create).not.toHaveBeenCalled();
}

afterEach(() => vi.restoreAllMocks());

describe("complete cross-role journey", () => {

  it("row 77 returns the exact manager review queue without writes", async () => {
    const fixture = setupWorkflowCharacterization({
      _id: "estimate-awaiting-assignment",
      status: "pending_manager_assignment",
      submittedAt: new Date("2026-07-29T10:00:00.000Z")
    });
    const manager = await fixture.login("aarav@lisno.example");
    const response = await request(fixture.app)
      .get("/api/v1/estimates/review-queue")
      .set("Authorization", manager)
      .expect(200);

    expect(response.body).toEqual({
      data: [{
        ...estimateResponseDto(fixture.estimate),
        selectedMainBasketClassifications: [],
        lead: JSON.parse(JSON.stringify(fixture.lead))
      }]
    });
    expect(EstimateModel.find).toHaveBeenCalledOnce();
    expect(EstimateModel.find).toHaveBeenCalledWith({ $or: [{ "estimation.workflowVersion": { $in: [2, 3] }, "estimation.status": "pending_manager_assignment" }, { "estimation.workflowVersion": { $nin: [2, 3] }, status: "pending_manager_assignment" }] });
    expect(LeadModel.find).toHaveBeenCalledOnce();
    expectNoWorkflowWrites(fixture);
  });

  it("row 78 returns the exact active manager-team Designer DTOs without writes", async () => {
    const fixture = setupWorkflowCharacterization({ _id: "estimate-unused", status: "draft" });
    const manager = await fixture.login("aarav@lisno.example");
    const response = await request(fixture.app)
      .get("/api/v1/estimates/designers")
      .set("Authorization", manager)
      .expect(200);

    expect(response.body).toEqual({ data: [{
      id: "user-designer-ananya",
      name: "Ananya Rao",
      email: "ananya@lisno.example",
      title: null
    }] });
    expect(UserModel.find).toHaveBeenCalledOnce();
    expect(UserModel.find).toHaveBeenCalledWith({
      role: "designer",
      managerId: "user-manager-aarav",
      active: true
    });
    expectNoWorkflowWrites(fixture);
  });

  it("row 79 assigns one Designer with one review and notification", async () => {
    const fixture = setupWorkflowCharacterization({
      _id: "estimate-awaiting-assignment",
      status: "pending_manager_assignment"
    });
    const before = immutableRecordSnapshot(fixture.estimate);
    const manager = await fixture.login("aarav@lisno.example");
    const response = await request(fixture.app)
      .post("/api/v1/estimates/estimate-awaiting-assignment/assign")
      .set("Authorization", manager)
      .send({ designerId: "user-designer-ananya" })
      .expect(200);
    const expectedState = {
      ...before,
      assignedManagerId: "user-manager-aarav",
      assignedDesignerId: "user-designer-ananya",
      status: "pending_designer_approval",
      reviews: [{
        actorId: "user-manager-aarav",
        action: "designer_assigned",
        note: "Ananya Rao",
        occurredAt: expect.any(Date)
      }],
      notifications: [{
        recipientEmail: "ananya@lisno.example",
        recipientRole: "designer",
        event: "estimate_approval_assigned",
        status: "queued",
        queuedAt: expect.any(Date)
      }]
    };
    const expectedResponse = {
      ...estimateResponseDto(before),
      selectedMainBasketClassifications: [],
      assignedManagerId: "user-manager-aarav",
      assignedDesignerId: "user-designer-ananya",
      status: "pending_designer_approval",
      reviews: [{
        actorId: "user-manager-aarav",
        action: "designer_assigned",
        note: "Ananya Rao",
        occurredAt: expect.any(String)
      }],
      notifications: [{
        recipientEmail: "ananya@lisno.example",
        recipientRole: "designer",
        event: "estimate_approval_assigned",
        status: "queued",
        queuedAt: expect.any(String)
      }]
    };

    expect(response.body).toEqual({ data: expectedResponse });
    expect(plainRecord(fixture.estimate)).toEqual(expectedState);
    expect(response.body.data.reviews[0].occurredAt).toBe(
      fixture.estimate.reviews[0].occurredAt.toISOString()
    );
    expect(response.body.data.notifications[0].queuedAt).toBe(
      fixture.estimate.notifications[0].queuedAt.toISOString()
    );
    expect(fixture.estimate.save).toHaveBeenCalledOnce();
    expect(UserModel.findOne).toHaveBeenCalledTimes(2);
    expect(UserModel.findOne).toHaveBeenNthCalledWith(1, {
      _id: "user-designer-ananya",
      role: "designer",
      managerId: "user-manager-aarav",
      active: true
    });
    expect(UserModel.findOne).toHaveBeenNthCalledWith(2, {
      _id: "user-manager-aarav",
      role: "design_manager",
      active: true
    });
    expect(LeadModel.updateOne).not.toHaveBeenCalled();
    expect(EstimateModel.updateOne).not.toHaveBeenCalled();
    expect(ProjectModel.create).not.toHaveBeenCalled();
    expect(AuditEventModel.create).toHaveBeenCalledWith([
      expect.objectContaining({
        actorId: "user-manager-aarav",
        action: "estimate_designer_assigned",
        entityId: "estimate-awaiting-assignment"
      })
    ], { session: expect.anything() });
  });

  it("row 80 keeps legacy estimate approval out of the Designer role", async () => {
    const fixture = setupWorkflowCharacterization({
      _id: "estimate-awaiting-designer",
      status: "pending_designer_approval",
      assignedDesignerId: "user-designer-ananya"
    });
    const before = immutableRecordSnapshot(fixture.estimate);
    const designer = await fixture.login("ananya@lisno.example");
    await request(fixture.app)
      .post("/api/v1/estimates/estimate-awaiting-designer/designer-decision")
      .set("Authorization", designer)
      .send({ decision: "approve", note: "Approved" })
      .expect(403);

    expect(plainRecord(fixture.estimate)).toEqual(before);
    expect(fixture.estimate.save).not.toHaveBeenCalled();
    expect(LeadModel.updateOne).not.toHaveBeenCalled();
    expect(EstimateModel.updateOne).not.toHaveBeenCalled();
    expect(ProjectModel.create).not.toHaveBeenCalled();
    expect(AuditEventModel.create).not.toHaveBeenCalled();
  });

  it("row 81 sends one ready estimate and updates its Lead exactly once", async () => {
    const fixture = setupWorkflowCharacterization({ _id: "estimate-ready", status: "ready_for_client" });
    const before = immutableRecordSnapshot(fixture.estimate);
    const leadBefore = deepFreezeRecord(structuredClone(fixture.lead));
    const estimator = await fixture.login("sales@lisno.example");
    const response = await request(fixture.app)
      .post("/api/v1/estimates/estimate-ready/send-client")
      .set("Authorization", estimator)
      .expect(200);
    const expectedState = {
      ...before,
      status: "sent_to_client",
      sentToClientAt: expect.any(Date),
      notifications: [{
        recipientEmail: "client@aurora.example",
        recipientRole: "client",
        event: "estimate_ready_for_review",
        status: "queued",
        queuedAt: expect.any(Date)
      }]
    };
    const expectedResponse = {
      ...estimateResponseDto(before),
      status: "sent_to_client",
      sentToClientAt: expect.any(String),
      notifications: [{
        recipientEmail: "client@aurora.example",
        recipientRole: "client",
        event: "estimate_ready_for_review",
        status: "queued",
        queuedAt: expect.any(String)
      }],
      clientReview: {
        id: expect.stringMatching(/^estimate-client-review-/),
        sendGeneration: 1,
        estimateVersion: 1,
        version: 2,
        deliveryStatus: "disabled",
        deliveryAttemptCount: 0,
        deliveredAt: null,
        status: "pending"
      }
    };

    expect(response.body).toEqual({ data: expectedResponse });
    expect(plainRecord(fixture.estimate)).toEqual(expectedState);
    expect(response.body.data.sentToClientAt).toBe(
      fixture.estimate.sentToClientAt.toISOString()
    );
    expect(response.body.data.notifications[0].queuedAt).toBe(
      fixture.estimate.notifications[0].queuedAt.toISOString()
    );
    expect(fixture.estimate.save).not.toHaveBeenCalled();
    expect(LeadModel.updateOne).toHaveBeenCalledOnce();
    expect(LeadModel.updateOne).toHaveBeenCalledWith(
      {
        _id: "lead-aurora",
        ownerId: "user-estimator-sales",
        projectId: null
      },
      { $set: {
        stage: "estimate_sent",
        nextAction: "client estimate decision",
        nextActionAt: expect.any(Date),
        nextActionSource: "workflow",
        stageEnteredAt: expect.any(Date)
      } },
      { session: expect.anything() }
    );
    expect(LeadStageTransitionModel.create).toHaveBeenCalledOnce();
    expect(LeadStageTransitionModel.create).toHaveBeenCalledWith([expect.objectContaining({
      leadId: "lead-aurora", fromStage: leadBefore.stage, toStage: "estimate_sent",
      actorId: "user-estimator-sales", source: "estimate_published", activityId: null
    })], { session: expect.anything() });
    expect(fixture.lead).toEqual({
      ...leadBefore,
      stage: "estimate_sent",
      nextAction: "client estimate decision",
      nextActionAt: expect.any(Date),
      nextActionSource: "workflow",
      stageEnteredAt: expect.any(Date)
    });
    expect(EstimateModel.updateOne).toHaveBeenCalledOnce();
    expect(fixture.state.clientReviewRounds).toEqual([
      expect.objectContaining({
        estimateId: "estimate-ready",
        sendGeneration: 1,
        status: "pending",
        deliveryStatus: "disabled",
        pdfStorageReference: expect.any(String)
      })
    ]);
    expect(ProjectModel.create).not.toHaveBeenCalled();
    expect(fixture.state.auditEvents.map((event) => event.action)).toEqual([
      "estimate_client_review_published",
      "estimate_client_response_task_assigned"
    ]);
    expect(JSON.stringify(response.body.data.clientReview)).not.toMatch(
      /recipientEmail|pdfStorageReference|pdfFilename/i
    );
  });

  it("row 82 returns only the exact client-visible estimates without writes", async () => {
    const fixture = setupWorkflowCharacterization(
      { _id: "estimate-client-visible", status: "sent_to_client" },
      [
        { _id: "estimate-hidden-draft", status: "draft" },
        { _id: "estimate-hidden-ready", status: "ready_for_client" }
      ]
    );
    const target = addPublishedReview(fixture);
    const client = await fixture.login("client@aurora.example");
    const response = await request(fixture.app)
      .get("/api/v1/client/estimates")
      .set("Authorization", client)
      .expect(200);

    expect(response.body.data).toEqual([expect.objectContaining({
      id: "estimate-client-visible", total: 1180,
      publishedReview: expect.objectContaining({ id: target.reviewRoundId, canDecide: true, snapshot: expect.objectContaining({ total: 1180 }) }),
      reviewSourceIssue: null, reviews: [], notifications: []
    })]);
    expect(response.body.data[0].lead).not.toHaveProperty("clientEmail");
    expect(response.body.data.map((item: { id: string }) => item.id)).toEqual(["estimate-client-visible"]);
    expectNoWorkflowWrites(fixture);
    for (const hidden of fixture.extraEstimates) expect(hidden.save).not.toHaveBeenCalled();
  });

  it("row 84 performs one CAS approval, review, audit, and linked-project transition", async () => {
    const fixture = setupWorkflowCharacterization({
      _id: "estimate-client-visible",
      status: "sent_to_client",
      version: 1,
      designLifecycleVersion: 0,
      designFrozenAt: null,
      assignedDesignerId: "user-designer-ananya"
    });
    const target = addPublishedReview(fixture);
    const initialEstimate = immutableRecordSnapshot(fixture.estimate);
    vi.spyOn(EstimateModel, "findOne").mockImplementation((filter) =>
      modelQuery(modelMatches(initialEstimate, filter as never) ? structuredClone(initialEstimate) : null) as never
    );
    vi.spyOn(EstimateModel, "findById").mockImplementation((id) =>
      modelQuery(id === initialEstimate._id ? structuredClone(initialEstimate) : null) as never
    );
    const client = await fixture.login("client@aurora.example");
    const response = await request(fixture.app)
      .post("/api/v1/client/estimates/estimate-client-visible/decision")
      .set("Authorization", client)
      .send({ decision: "approve", note: "Approved", ...target })
      .expect(200);
    const projectId = response.body.data.projectId as string;
    const decisionAt = response.body.data.clientDecisionAt as string;

    expect(response.body.data).toMatchObject({
      id: initialEstimate._id, status: "client_approved", version: 2,
      projectId, clientDecisionAt: decisionAt, designPlanStatus: "pending_assignment",
      publishedReview: { id: target.reviewRoundId, status: "approved", canDecide: false },
      reviews: [], notifications: []
    });
    expect(EstimateModel.updateOne).toHaveBeenCalledOnce();
    expect(EstimateModel.updateOne).toHaveBeenCalledWith(
      {
        _id: "estimate-client-visible",
        status: "sent_to_client",
        version: 1,
        designLifecycleVersion: { $in: [0, null] },
        designFrozenAt: { $in: [null] }
      },
      {
        $set: {
          status: "client_approved",
          projectId,
          clientDecisionAt: expect.any(Date),
          designFrozenAt: null,
          designPlanStatus: "pending_assignment",
          designPlanVersion: 0,
          designPlanDesignerId: null,
          designPlanAssignedById: null,
          designPlanAssignedAt: null,
          designPlanSubmittedAt: null,
          designPlanApprovedAt: null,
          designPlanApprovedById: null,
          designPlanApprovalSource: null
        },
        $inc: { version: 1, designLifecycleVersion: 1 },
        $push: {
          reviews: {
            actorId: "user-client-aurora",
            action: "client_approved",
            note: "Approved",
            occurredAt: expect.any(Date)
          }
        }
      },
      expect.any(Object)
    );
    expect(LeadModel.updateOne).toHaveBeenCalledOnce();
    expect(LeadModel.updateOne).toHaveBeenCalledWith(
      {
        _id: "lead-aurora",
        clientEmail: "client@aurora.example",
        projectId: { $in: [null, projectId] }
      },
      { $set: {
        projectId,
        stage: "won",
          nextAction: "Assign Designer for design plan",
        nextActionAt: expect.any(Date),
        nextActionSource: "workflow",
        stageEnteredAt: expect.any(Date),
        // A won lead carries no health score.
        health: null
      } },
      expect.any(Object)
    );
    expect(LeadStageTransitionModel.create).toHaveBeenCalledOnce();
    expect(LeadStageTransitionModel.create).toHaveBeenCalledWith([expect.objectContaining({
      leadId: "lead-aurora", toStage: "won", source: "estimate_decision", activityId: null
    })], expect.any(Object));
    expect(ProjectModel.create).toHaveBeenCalledOnce();
    expect(fixture.state.projects).toEqual([{
      _id: projectId,
      designWorkflowStages: createProjectDesignWorkflow(projectId),
      name: "Aurora",
      clientId: "user-client-aurora",
      clientName: "Rhea Kapoor",
      clientEmail: "client@aurora.example",
      clientEmailNormalized: "client@aurora.example",
      clientMobile: "+91 90000 00000",
      clientAddress: "Pune",
      initiatingDesignerId: null,
      assignedEstimatorId: "user-estimator-sales",
      assignedDesignerIds: [],
      managerId: null,
      programManagerId: "journey-default-pm",
      status: "planning",
      location: "Pune",
      cityName: null,
      cityKey: null,
      plannedStartAt: expect.any(Date),
      plannedEndAt: null
    }]);
    expect(AuditEventModel.create).toHaveBeenCalledTimes(3);
    expect(fixture.state.auditEvents).toEqual([
      {
        _id: expect.stringMatching(/^audit-/),
        actorId: "user-client-aurora",
        action: "project_created",
        entityType: "project",
        entityId: projectId,
        occurredAt: decisionAt,
        oldValues: {},
        newValues: {
          plannedEndAt: null,
          commitmentSource: "none",
          status: "planning",
          assignedEstimatorId: "user-estimator-sales",
          programManagerId: "journey-default-pm",
          projectManagerDefaultVersion: 1
        },
        reason: null
      },
      {
        _id: expect.stringMatching(/^audit-/),
        actorId: "user-client-aurora",
        action: "estimate_design_final_approved",
        entityType: "estimate",
        entityId: "estimate-client-visible",
        occurredAt: decisionAt,
        oldValues: { status: "sent_to_client" },
        newValues: {
          status: "client_approved",
          projectId,
          designPlanStatus: "pending_assignment"
        },
        reason: null
      },
      {
        _id: expect.stringMatching(/^audit-/),
        actorId: "user-client-aurora",
        action: "estimate_client_response_recorded_through_portal",
        entityType: "estimate_client_review_round",
        entityId: target.reviewRoundId,
        occurredAt: decisionAt,
        oldValues: { status: "pending" },
        newValues: {
          status: "approved",
          estimateStatus: "client_approved",
          decision: "approve",
          decisionSource: "client_portal",
          noteLength: 8
        },
        reason: null
      }
    ]);
    expect(plainRecord(fixture.estimate)).toEqual({
      ...initialEstimate,
      status: "client_approved",
      version: 2,
      designLifecycleVersion: 1,
      designFrozenAt: null,
      designPlanStatus: "pending_assignment",
      designPlanVersion: 0,
      designPlanDesignerId: null,
      designPlanAssignedById: null,
      designPlanAssignedAt: null,
      designPlanSubmittedAt: null,
      designPlanApprovedAt: null,
      designPlanApprovedById: null,
      designPlanApprovalSource: null,
      projectId,
      clientDecisionAt: expect.any(Date),
      reviews: [{
        actorId: "user-client-aurora",
        action: "client_approved",
        note: "Approved",
        occurredAt: expect.any(Date)
      }],
      notifications: []
    });
  }, 15_000);

  it("reuses the Admin-created Project during linked estimate approval", async () => {
    const fixture = setupWorkflowCharacterization({
      _id: "estimate-admin-linked",
      status: "sent_to_client",
      version: 1,
      designLifecycleVersion: 0,
      designFrozenAt: null,
      assignedDesignerId: "user-designer-ananya",
      projectId: "project-admin-1"
    });
    fixture.lead.projectId = "project-admin-1";
    const adminProject = {
      _id: "project-admin-1",
      name: "Aurora",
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
      plannedStartAt: new Date("2026-07-01T00:00:00.000Z"),
      plannedEndAt: new Date("2026-09-29T00:00:00.000Z")
    };
    fixture.state.projects.push(adminProject);
    const projectCountBefore = fixture.state.projects.length;
    const identityBefore = {
      name: adminProject.name,
      clientName: adminProject.clientName,
      clientEmail: adminProject.clientEmail,
      clientEmailNormalized: adminProject.clientEmailNormalized,
      clientMobile: adminProject.clientMobile,
      clientAddress: adminProject.clientAddress,
      location: adminProject.location,
      plannedStartAt: adminProject.plannedStartAt,
      plannedEndAt: adminProject.plannedEndAt
    };
    const target = addPublishedReview(fixture);
    const client = await fixture.login("client@aurora.example");

    const response = await request(fixture.app)
      .post("/api/v1/client/estimates/estimate-admin-linked/decision")
      .set("Authorization", client)
      .send({ decision: "approve", note: "Approved", ...target })
      .expect(200);

    expect(fixture.state.projects).toHaveLength(projectCountBefore);
    expect(ProjectModel.create).not.toHaveBeenCalled();
    expect(adminProject).toMatchObject({
      _id: "project-admin-1",
      clientId: "user-client-aurora",
      initiatingDesignerId: null,
      assignedEstimatorId: "user-estimator-sales",
      assignedDesignerIds: [],
      managerId: null
    });
    expect(adminProject).toMatchObject(identityBefore);
    expect(fixture.estimate).toMatchObject({
      status: "client_approved",
      projectId: "project-admin-1"
    });
    expect(response.body.data).toMatchObject({
      status: "client_approved",
      projectId: "project-admin-1"
    });
  });

  it("preserves established mixed-case client memberships through legacy upload, review, and revision history", async () => {
    const seed = withProjectInitiationDefault(demoSeedData);
    seed.users.push({ ...seed.users.find(user => user.role === "client")!, id: "journey-established-client", email: "journey.client@example.com", emailNormalized: "journey.client@example.com", accountKind: "standard" });
    const repository = createMemoryRepository(seed);
    const storage = new JourneyStorage();
    const app = createApp({
      repository,
      storage,
      auth: {
        jwtSecret: "journey-secret-that-is-at-least-thirty-two-characters",
        jwtExpiresInSeconds: 900
      },
      clock: () => new Date("2026-07-28T12:00:00.000Z"),
      ocrWorkerToken: workerToken
    });
    const login = async (email: string) => {
      const response = await request(app)
        .post("/api/v1/auth/login")
        .send({ email, password })
        .expect(200);
      return `Bearer ${response.body.data.token}`;
    };
    const designer = await login("ananya@lisno.example");
    const unrelatedClient = await login("client@aurora.example");

    const managerSearch = await request(app)
      .get("/api/v1/organization/managers?search=AARAV&limit=20&offset=0")
      .set("Authorization", designer)
      .expect(200);
    expect(managerSearch.body.data.items).toEqual([
      expect.objectContaining({
        id: "user-manager-aarav",
        name: "Aarav Mehta",
        email: "aarav@lisno.example"
      })
    ]);
    const managerId = managerSearch.body.data.items[0].id as string;

    const projectService = createProjectService(
      repository,
      createAuditService(repository),
      () => new Date("2026-07-28T12:00:00.000Z")
    );
    const createProject = async (name: string, clientEmail: string) => {
      const project = await projectService.create(
        {
          id: "user-designer-ananya",
          name: "Ananya Rao",
          email: "ananya@lisno.example",
          role: "designer"
        },
        {
          name,
          clientName: "Journey Client",
          clientEmail: clientEmail.trim(),
          clientMobile: "+91 91234 56789",
          clientAddress: "42 Linking Lane, Bengaluru",
          assignedDesignerIds: ["user-designer-ananya"],
          managerId,
          location: "Bengaluru",
          plannedStartAt: "2026-08-01T09:00:00.000Z",
          plannedEndAt: "2026-12-15T17:00:00.000Z"
        }
      );
      expect(project).toMatchObject({
        name,
        clientId: "journey-established-client",
        clientEmail: clientEmail.trim(),
        clientEmailNormalized: "journey.client@example.com",
        managerId
      });
      return project;
    };
    const residence = await createProject(
      "Journey Residence",
      "Journey.Client@Example.COM"
    );
    const studio = await createProject(
      "Journey Studio",
      "  JOURNEY.CLIENT@example.com  "
    );
    // Legacy projects without the newer Design workflow can still use task design versions.
    const legacyResidence = await repository.createProject({
      ...residence,
      id: "project-journey-legacy-design",
      name: "Journey Legacy Residence",
      designWorkflowStages: undefined
    });

    const createFloor = async (
      projectId: string,
      name: string,
      number: string,
      order: number
    ) =>
      request(app)
        .post(`/api/v1/projects/${projectId}/floors`)
        .set("Authorization", designer)
        .send({
          name,
          number,
          order,
          plannedStartAt: "2026-08-01T09:00:00.000Z",
          plannedEndAt: "2026-09-30T17:00:00.000Z"
        })
        .expect(201);
    await createFloor(residence.id, "Ground floor", "G", 0);
    await createFloor(residence.id, "First floor", "1", 1);
    await createFloor(studio.id, "Studio floor", "G", 0);
    const legacyFloor = await createFloor(legacyResidence.id, "Legacy floor", "G", 0);

    const stage = await request(app)
      .post(`/api/v1/floors/${legacyFloor.body.data.id}/stages`)
      .set("Authorization", designer)
      .send({
        name: "Floor plan",
        type: "floor_plan",
        order: 0
      })
      .expect(201);
    const task = await request(app)
      .post(`/api/v1/stages/${stage.body.data.id}/tasks`)
      .set("Authorization", designer)
      .send({
        title: "Prepare client floor plan",
        order: 0,
        ownerId: "user-designer-ananya",
        plannedStartAt: "2026-08-01T09:00:00.000Z",
        originalDeadlineAt: "2026-08-31T17:00:00.000Z",
        plannedEffort: 16
      })
      .expect(201);
    const upload = await request(app)
      .post(`/api/v1/tasks/${task.body.data.id}/design-versions`)
      .set("Authorization", designer)
      .attach("file", PDF, {
        filename: "journey-client-plan.pdf",
        contentType: "application/pdf"
      });
    expect(upload.status, JSON.stringify(upload.body)).toBe(201);

    const manager = await login("aarav@lisno.example");
    await request(app)
      .patch(`/api/v1/design-versions/${upload.body.data.id}/approval`)
      .set("Authorization", manager)
      .send({ approvalStatus: "approved", clientVisible: true })
      .expect(200);

    const extractionJob = await repository.findExtractionJobByVersionId(
      upload.body.data.id
    );
    expect(extractionJob).not.toBeNull();
    const claim = await request(app)
      .post("/api/v1/internal/extraction-jobs/claim")
      .set("Authorization", `Bearer ${workerToken}`)
      .send()
      .expect(200);
    await request(app)
      .post(`/api/v1/internal/extraction-jobs/${extractionJob!.id}/complete`)
      .set("Authorization", `Bearer ${workerToken}`)
      .set("X-Extraction-Claim-Token", claim.body.data.claimToken)
      .send({
        resultId: "email-linking-journey-result",
        pages: [{
          pageNumber: 1,
          width: 2,
          height: 2,
          imageBase64: PNG.toString("base64"),
          sections: [
            {
              label: "Front Elevation",
              confidence: 0.96,
              crop: { x: 0, y: 0, width: 1, height: 1 },
              imageBase64: CROP_PNG.toString("base64")
            },
            {
              label: "Floor Plan",
              confidence: 0.94,
              crop: { x: 1, y: 0, width: 1, height: 1 },
              imageBase64: CROP_PNG.toString("base64")
            }
          ]
        }]
      })
      .expect(200);
    await request(app)
      .post(`/api/v1/design-versions/${upload.body.data.id}/submit-sections`)
      .set("Authorization", designer)
      .expect(200);

    const submitted = await request(app)
      .get(`/api/v1/client/projects/${legacyResidence.id}/design-sections`)
      .set("Authorization", unrelatedClient)
      .expect(404);
    expect(submitted.body.error.code).toBe("NOT_FOUND");

    const clientLogin = await request(app).post("/api/v1/auth/login").send({ email: "journey.client@example.com", password }).expect(200);
    const client = `Bearer ${clientLogin.body.data.token}`;

    const projects = await request(app)
      .get("/api/v1/projects?limit=20&offset=0")
      .set("Authorization", client)
      .expect(200);
    expect(projects.body.data.items).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: residence.id, name: "Journey Residence" }),
      expect.objectContaining({ id: studio.id, name: "Journey Studio" }),
      expect.objectContaining({ id: legacyResidence.id, name: "Journey Legacy Residence" })
    ]));
    const dashboard = await request(app)
      .get("/api/v1/client/project-summaries?limit=20&offset=0")
      .set("Authorization", client)
      .expect(200);
    expect(dashboard.body.data.items).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: residence.id,
        name: "Journey Residence",
        floorCount: 2
      }),
      expect.objectContaining({
        id: studio.id,
        name: "Journey Studio",
        floorCount: 1
      }),
      expect.objectContaining({
        id: legacyResidence.id,
        name: "Journey Legacy Residence",
        floorCount: 1
      })
    ]));

    const review = await request(app)
      .get(`/api/v1/client/projects/${legacyResidence.id}/design-sections`)
      .set("Authorization", client)
      .expect(200);
    expect(review.body.data.progress).toEqual({
      approved: 0,
      rejected: 0,
      awaitingReview: 2,
      total: 2
    });
    const [frontElevation, floorPlan] = review.body.data.sections;
    await request(app)
      .get(frontElevation.revision.imageReference)
      .set("Authorization", client)
      .expect(200)
      .expect("Content-Type", /png/);
    await request(app)
      .get(frontElevation.revision.imageReference)
      .set("Authorization", unrelatedClient)
      .expect(404);

    await request(app)
      .post(`/api/v1/design-section-revisions/${frontElevation.revision.id}/decision`)
      .set("Authorization", client)
      .send({
        version: frontElevation.revision.revisionNumber,
        decision: "approved"
      })
      .expect(200);
    await request(app)
      .post(`/api/v1/design-section-revisions/${floorPlan.revision.id}/decision`)
      .set("Authorization", client)
      .send({
        version: floorPlan.revision.revisionNumber,
        decision: "rejected",
        comment: "Include the full plan boundary."
      })
      .expect(200);

    const replacement = await request(app)
      .patch(`/api/v1/design-sections/${floorPlan.id}`)
      .set("Authorization", designer)
      .send({
        version: floorPlan.revision.revisionNumber,
        crop: { x: 0, y: 1, width: 2, height: 1 }
      })
      .expect(200);
    await request(app)
      .post(`/api/v1/design-versions/${upload.body.data.id}/submit-sections`)
      .set("Authorization", designer)
      .expect(200);
    await request(app)
      .post(
        `/api/v1/design-section-revisions/${replacement.body.data.revision.id}/decision`
      )
      .set("Authorization", client)
      .send({ version: 2, decision: "approved" })
      .expect(200);

    const finalReview = await request(app)
      .get(`/api/v1/client/projects/${legacyResidence.id}/design-sections`)
      .set("Authorization", client)
      .expect(200);
    expect(finalReview.body.data.progress).toEqual({
      approved: 2,
      rejected: 0,
      awaitingReview: 0,
      total: 2
    });
    expect(
      finalReview.body.data.sections.find(
        (section: { id: string }) => section.id === floorPlan.id
      ).history
    ).toEqual([
      expect.objectContaining({
        id: floorPlan.revision.id,
        revisionNumber: 1,
        reviewStatus: "rejected",
        rejectionComment: "Include the full plan boundary."
      }),
      expect.objectContaining({
        id: replacement.body.data.revision.id,
        revisionNumber: 2,
        reviewStatus: "approved"
      })
    ]);
    await request(app)
      .get(replacement.body.data.revision.imageReference)
      .set("Authorization", client)
      .expect(200)
      .expect("Content-Type", /png/);
    expect(await repository.findProjectById(residence.id)).toMatchObject({
      clientId: clientLogin.body.data.user.id,
      clientEmailNormalized: "journey.client@example.com"
    });
    expect(await repository.findProjectById(studio.id)).toMatchObject({
      clientId: clientLogin.body.data.user.id,
      clientEmailNormalized: "journey.client@example.com"
    });
    expect(await repository.findProjectById(legacyResidence.id)).toMatchObject({
      clientId: clientLogin.body.data.user.id,
      clientEmailNormalized: "journey.client@example.com"
    });
  });

  it("lets a newly invited client access only the accepted project", async () => {
    const seed = structuredClone(demoSeedData);
    seed.projects.push(...["home", "unaccepted"].map(suffix => ({ ...seed.projects[0]!, id: `project-new-client-${suffix}`, name: `New Client ${suffix}`, clientId: null, estimationWorkflowVersion: 2 as const, status: "planning" as const, clientEmail: "new-client@example.com", clientEmailNormalized: "new-client@example.com" })));
    const repository = createMemoryRepository(seed);
    let invitationToken = "";
    const app = createApp({ repository, storage: new JourneyStorage(), invitationMailer: { deliveryKind: "local_test", async sendInvitation(input) { invitationToken = input.rawToken; } }, auth: { jwtSecret: "journey-secret-that-is-at-least-thirty-two-characters", jwtExpiresInSeconds: 900 }, clock: () => new Date("2026-07-28T12:00:00.000Z") });
    const superAdmin = seed.users.find(user => user.role === "super_admin")!;
    const staff = await request(app).post("/api/v1/auth/login").send({ email: superAdmin.email, password }).expect(200);
    await request(app).post("/api/v1/projects/project-new-client-home/client-invitation").set("Authorization", `Bearer ${staff.body.data.token}`).send({}).expect(200);
    const joined = await request(app).post("/api/v1/auth/project-invitations/accept").send({ token: invitationToken, password: "StrongPassword!23", passwordConfirmation: "StrongPassword!23" }).expect(201);
    expect(joined.headers["cache-control"]).toBe("no-store");
    const projects = await request(app).get("/api/v1/projects?limit=20&offset=0").set("Authorization", `Bearer ${joined.body.data.token}`).expect(200);
    expect(projects.body.data.items.map((project: { id: string }) => project.id)).toEqual(["project-new-client-home"]);
    expect(await repository.findProjectById("project-new-client-unaccepted")).toMatchObject({ clientId: null });
  });

  it("preserves approved sections while a rejected section is replaced and approved", async () => {
    const repository = createMemoryRepository(structuredClone(demoSeedData));
    const app = createApp({
      repository,
      storage: new JourneyStorage(),
      auth: {
        jwtSecret: "journey-secret-that-is-at-least-thirty-two-characters",
        jwtExpiresInSeconds: 900
      },
      clock: () => new Date("2026-07-27T12:00:00.000Z"),
      ocrWorkerToken: workerToken
    });
    const login = async (email: string) => {
      const response = await request(app).post("/api/v1/auth/login").send({ email, password });
      expect(response.status).toBe(200);
      return `Bearer ${response.body.data.token}`;
    };
    const designer = await login("ananya@lisno.example");
    const client = await login("client@aurora.example");

    const upload = await request(app)
      .post("/api/v1/tasks/task-furniture-layout/design-versions")
      .set("Authorization", designer)
      .attach("file", PDF, { filename: "review-plan.pdf", contentType: "application/pdf" })
      .expect(201);
    const job = await repository.findExtractionJobByVersionId(upload.body.data.id);
    expect(job).not.toBeNull();
    const claim = await request(app)
      .post("/api/v1/internal/extraction-jobs/claim")
      .set("Authorization", `Bearer ${workerToken}`)
      .send()
      .expect(200);
    await request(app)
      .post(`/api/v1/internal/extraction-jobs/${job!.id}/complete`)
      .set("Authorization", `Bearer ${workerToken}`)
      .set("X-Extraction-Claim-Token", claim.body.data.claimToken)
      .send({
        resultId: "journey-result",
        pages: [{
          pageNumber: 1,
          width: 2,
          height: 2,
          imageBase64: PNG.toString("base64"),
          sections: [
            {
              label: "Elevation",
              confidence: 0.96,
              crop: { x: 0, y: 0, width: 1, height: 1 },
              imageBase64: CROP_PNG.toString("base64")
            },
            {
              label: "Plan",
              confidence: 0.94,
              crop: { x: 1, y: 0, width: 1, height: 1 },
              imageBase64: CROP_PNG.toString("base64")
            }
          ]
        }]
      })
      .expect(200);

    const drafts = await request(app)
      .get(`/api/v1/design-versions/${upload.body.data.id}/sections`)
      .set("Authorization", designer)
      .expect(200);
    const [sectionA, sectionB] = drafts.body.data.sections;
    const correctedA = await request(app)
      .patch(`/api/v1/design-sections/${sectionA.id}`)
      .set("Authorization", designer)
      .send({ version: 1, label: "Front Elevation" })
      .expect(200);
    await request(app)
      .post(`/api/v1/design-versions/${upload.body.data.id}/submit-sections`)
      .set("Authorization", designer)
      .expect(200);

    const review = await request(app)
      .get("/api/v1/client/projects/project-aurora-villa/design-sections")
      .set("Authorization", client)
      .expect(200);
    const submittedA = review.body.data.sections.find(
      (item: { id: string }) => item.id === sectionA.id
    );
    const submittedB = review.body.data.sections.find(
      (item: { id: string }) => item.id === sectionB.id
    );
    await request(app)
      .post(`/api/v1/design-section-revisions/${submittedA.revision.id}/decision`)
      .set("Authorization", client)
      .send({ version: submittedA.revision.revisionNumber, decision: "approved" })
      .expect(200);
    await request(app)
      .post(`/api/v1/design-section-revisions/${submittedB.revision.id}/decision`)
      .set("Authorization", client)
      .send({ version: 1, decision: "rejected", comment: "Include the complete plan boundary." })
      .expect(200);

    const replacement = await request(app)
      .patch(`/api/v1/design-sections/${sectionB.id}`)
      .set("Authorization", designer)
      .send({ version: 1, crop: { x: 0, y: 1, width: 2, height: 1 } })
      .expect(200);
    await request(app)
      .post(`/api/v1/design-versions/${upload.body.data.id}/submit-sections`)
      .set("Authorization", designer)
      .expect(200);
    const finalDecision = await request(app)
      .post(`/api/v1/design-section-revisions/${replacement.body.data.revision.id}/decision`)
      .set("Authorization", client)
      .send({ version: 2, decision: "approved" })
      .expect(200);

    expect(finalDecision.body.data).toMatchObject({
      extractionStatus: "approved",
      progress: { approved: 2, rejected: 0, awaitingReview: 0, total: 2 }
    });
    expect(await repository.listSectionRevisions(sectionA.id)).toEqual([
      expect.objectContaining({ revisionNumber: 1, reviewStatus: "draft" }),
      expect.objectContaining({
        id: correctedA.body.data.revision.id,
        revisionNumber: 2,
        reviewStatus: "approved"
      })
    ]);
    expect(correctedA.body.data.revision.id).toBe(submittedA.revision.id);
    expect(await repository.listSectionRevisions(sectionB.id)).toEqual([
      expect.objectContaining({
        id: submittedB.revision.id,
        revisionNumber: 1,
        reviewStatus: "rejected",
        rejectionComment: "Include the complete plan boundary."
      }),
      expect.objectContaining({ id: replacement.body.data.revision.id, revisionNumber: 2, reviewStatus: "approved" })
    ]);
    expect(
      await repository.findExtractionJobByVersionId(upload.body.data.id)
    ).toMatchObject({ status: "approved" });

    const auditActions = (await repository.listAuditEvents({})).map((event) => event.action);
    expect(auditActions).toEqual(expect.arrayContaining([
      "design_version_uploaded",
      "design_extraction_completed",
      "design_section_edited",
      "design_sections_submitted",
      "design_section_approved",
      "design_section_rejected",
      "design_section_replaced"
    ]));
    expect(
      auditActions.filter((action) => action === "design_sections_submitted")
    ).toHaveLength(2);
    expect(
      auditActions.filter((action) => action === "design_section_approved")
    ).toHaveLength(2);
    expect(
      await repository.listAuditEvents({ entityIds: [submittedB.revision.id] })
    ).toEqual([
      expect.objectContaining({
        action: "design_section_rejected",
        entityType: "design_section_revision",
        entityId: submittedB.revision.id,
        newValues: expect.objectContaining({
          reviewStatus: "rejected",
          revisionNumber: 1,
          comment: "Include the complete plan boundary."
        })
      })
    ]);
  });

  it("moves a designer upload through manager/head review into the client portal", async () => {
    const app = createApp({ repository: createMemoryRepository(structuredClone(demoSeedData)), storage: new JourneyStorage(), auth: { jwtSecret: "journey-secret-that-is-at-least-thirty-two-characters", jwtExpiresInSeconds: 900 }, clock: () => new Date("2026-07-20T12:00:00.000Z") });
    const login = async (email: string) => {
      const response = await request(app).post("/api/v1/auth/login").send({ email, password });
      expect(response.status).toBe(200);
      return `Bearer ${response.body.data.token}`;
    };
    const designer = await login("ananya@lisno.example");
    const updated = await request(app).patch("/api/v1/tasks/task-furniture-layout").set("Authorization", designer).send({ version: 1, progress: 80, note: "Client-ready layout" });
    expect(updated.status).toBe(200);
    const uploaded = await request(app).post("/api/v1/tasks/task-furniture-layout/design-versions").set("Authorization", designer).attach("file", PDF, { filename: "client-plan.pdf", contentType: "application/pdf" });
    expect(uploaded.status).toBe(201);

    const manager = await login("aarav@lisno.example");
    const approved = await request(app).patch(`/api/v1/design-versions/${uploaded.body.data.id}/approval`).set("Authorization", manager).send({ approvalStatus: "approved", clientVisible: true });
    expect(approved.status).toBe(200);
    const kpiAfterApproval = await request(app)
      .get("/api/v1/kpis/users/user-designer-ananya?from=2026-07-01T00%3A00%3A00.000Z&to=2026-07-31T23%3A59%3A59.999Z&limit=20&offset=0")
      .set("Authorization", designer);
    expect(kpiAfterApproval.status).toBe(200);
    expect(kpiAfterApproval.body.data.components).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: "quality", eligibleCount: expect.any(Number) }),
      expect.objectContaining({ key: "revisionEfficiency", eligibleCount: expect.any(Number) })
    ]));
    expect(kpiAfterApproval.body.data.components.find((component: { key: string }) => component.key === "quality").eligibleCount).toBeGreaterThan(0);
    expect(kpiAfterApproval.body.data.components.find((component: { key: string }) => component.key === "revisionEfficiency").eligibleCount).toBeGreaterThan(0);
    const draft = await request(app).post("/api/v1/tasks/task-furniture-layout/design-versions").set("Authorization", designer).attach("file", PDF, { filename: "draft-plan.pdf", contentType: "application/pdf" });
    expect(draft.status).toBe(201);
    const internal = await request(app).post("/api/v1/tasks/task-furniture-layout/design-versions").set("Authorization", designer).attach("file", PDF, { filename: "internal-plan.pdf", contentType: "application/pdf" });
    expect(internal.status).toBe(201);
    expect((await request(app).patch(`/api/v1/design-versions/${internal.body.data.id}/approval`).set("Authorization", manager).send({ approvalStatus: "approved", clientVisible: false })).status).toBe(200);
    const deadline = await request(app).patch("/api/v1/tasks/task-furniture-layout/deadline").set("Authorization", manager).send({ version: updated.body.data.version, currentDeadlineAt: "2026-08-02T17:00:00.000Z", reason: "Client review window" });
    expect(deadline.status).toBe(200);
    expect((await request(app).post("/api/v1/evaluations").set("Authorization", manager).send({ subjectUserId: "user-designer-ananya", periodStartAt: "2026-07-01T00:00:00.000Z", periodEndAt: "2026-07-31T23:59:59.999Z", score: 88, comments: "Clear client handoff" })).status).toBe(201);

    const celesteDesigner = await login("ishita@lisno.example");
    const celesteVersion = await request(app).post("/api/v1/tasks/task-overdue-measurement/design-versions").set("Authorization", celesteDesigner).attach("file", PDF, { filename: "celeste-plan.pdf", contentType: "application/pdf" });
    expect(celesteVersion.status).toBe(201);
    const celesteManager = await login("meera@lisno.example");
    expect((await request(app).patch(`/api/v1/design-versions/${celesteVersion.body.data.id}/approval`).set("Authorization", celesteManager).send({ approvalStatus: "approved", clientVisible: true })).status).toBe(200);

    const head = await login("head@lisno.example");
    expect((await request(app).get("/api/v1/organization/tree").set("Authorization", head)).status).toBe(200);
    expect((await request(app).post("/api/v1/evaluations").set("Authorization", head).send({ subjectUserId: "user-manager-aarav", periodStartAt: "2026-07-01T00:00:00.000Z", periodEndAt: "2026-07-31T23:59:59.999Z", score: 90, comments: "Reliable delivery oversight" })).status).toBe(201);

    const client = await login("client@aurora.example");
    const versions = await request(app).get("/api/v1/projects/project-aurora-villa/design-versions?limit=100&offset=0").set("Authorization", client);
    expect(versions.status).toBe(200);
    expect(versions.body.data.items).toEqual(expect.arrayContaining([expect.objectContaining({ id: uploaded.body.data.id, approvalStatus: "approved", clientVisible: true })]));
    const auroraClientVersionIds = versions.body.data.items.map((version: { id: string }) => version.id);
    expect(auroraClientVersionIds).not.toContain(draft.body.data.id);
    expect(auroraClientVersionIds).not.toContain(internal.body.data.id);
    expect((await request(app).get(`/api/v1/design-versions/${uploaded.body.data.id}/download`).set("Authorization", client)).status).toBe(200);
    expect((await request(app).get(`/api/v1/design-versions/${draft.body.data.id}/download`).set("Authorization", client)).status).toBe(404);
    expect((await request(app).get(`/api/v1/design-versions/${internal.body.data.id}/download`).set("Authorization", client)).status).toBe(404);
    expect((await request(app).get("/api/v1/projects/project-celeste-office/design-versions?limit=100&offset=0").set("Authorization", client)).status).toBe(404);
    expect((await request(app).get(`/api/v1/design-versions/${celesteVersion.body.data.id}/download`).set("Authorization", client)).status).toBe(404);
    const latest = await request(app).get("/api/v1/client/latest-approved-versions").set("Authorization", client);
    const latestClientVersionIds = latest.body.data.map((version: { id: string }) => version.id);
    expect(latestClientVersionIds).not.toContain(celesteVersion.body.data.id);
  });

  it("moves estimate drawings from OCR correction through annotated replacement into project creation", async () => {
    const state = setupEstimateDrawingJourneyModels();
    const seed = structuredClone(demoSeedData);
    seed.leads.push({
      id: "lead-journey",
      ownerId: "user-estimator-sales",
      clientName: "Rhea Kapoor",
      clientEmail: "client@aurora.example",
      clientMobile: "+91 90000 00000",
      projectName: "Estimate Drawing Journey",
      location: "Bengaluru",
      propertyType: "Apartment",
      budgetMin: null,
      budgetMax: null,
      source: "Referral",
      stage: "estimate_in_progress",
      nextAction: "prepare estimate",
      nextActionAt: "2026-07-30T15:00:00.000Z",
      builder: null,
      areaSqft: null,
      targetHandoverAt: null,
      notes: null,
      latestActivityAt: null,
      createdAt: "2026-07-30T12:00:00.000Z",
      updatedAt: "2026-07-30T12:00:00.000Z"
    });
    const storage = new JourneyStorage();
    const app = createApp({
      repository: createMemoryRepository(seed),
      storage,
      auth: {
        jwtSecret: "journey-secret-that-is-at-least-thirty-two-characters",
        jwtExpiresInSeconds: 900
      },
      clock: () => new Date("2026-07-30T15:00:00.000Z"),
      ocrWorkerToken: workerToken,
      enableEstimateDesignJobs: true
    });
    const login = async (email: string) => {
      const response = await request(app)
        .post("/api/v1/auth/login")
        .send({ email, password })
        .expect(200);
      return `Bearer ${response.body.data.token}`;
    };
    const estimator = await login("sales@lisno.example");
    const client = await login("client@aurora.example");

    const forbiddenUpload = await request(app)
      .post("/api/v1/estimates/estimate-journey/design-uploads")
      .set("Authorization", estimator)
      .attach("file", PDF, {
        filename: "estimate-review.pdf",
        contentType: "application/pdf"
      });
    expect(forbiddenUpload.status, JSON.stringify(forbiddenUpload.body)).toBe(403);
    expect(state.uploads).toEqual([]);
    expect(state.jobs).toEqual([]);
    expect(state.auditEvents).toEqual([]);
    expect(storage.files.size).toBe(0);

    const seededAt = new Date("2026-07-30T15:00:00.000Z");
    const seededSource = await storage.save({ data: PDF, extension: ".pdf" });
    const seededUploadId = "estimate-design-upload-seeded-by-designer";
    const job = {
      _id: "estimate-design-job-seeded-by-designer",
      uploadId: seededUploadId,
      status: "queued",
      attemptCount: 0,
      queuedAt: seededAt,
      nextAttemptAt: seededAt,
      claimGeneration: 0,
      startedAt: null,
      completedAt: null,
      leaseExpiresAt: null,
      claimId: null,
      failureCode: null,
      failureMessage: null,
      workerResultId: null
    };
    state.uploads.push({
      _id: seededUploadId,
      estimateId: "estimate-journey",
      leadId: "lead-journey",
      originalFilename: "estimate-review.pdf",
      storedFileReference: seededSource.reference,
      mimeType: "application/pdf",
      sizeBytes: PDF.length,
      uploaderId: "user-designer-ananya",
      uploadedAt: seededAt,
      extractionStatus: "queued",
      replacementDrawingId: null,
      replacesRevisionId: null,
      replacementVersion: null,
      failureCode: null,
      failureMessage: null
    });
    state.jobs.push(job);

    const claim = await request(app)
      .post("/api/v1/internal/extraction-jobs/claim")
      .set("Authorization", `Bearer ${workerToken}`)
      .send()
      .expect(200);
    expect(claim.body.data).toMatchObject({
      id: job._id,
      kind: "estimate_design",
      taxonomy: {
        rooms: expect.arrayContaining([
          expect.objectContaining({ id: "room-living" }),
          expect.objectContaining({ id: "room-bedroom" })
        ]),
        scopes: expect.arrayContaining([
          expect.objectContaining({ id: "FC" }),
          expect.objectContaining({ id: "FL" })
        ])
      }
    });

    const completion = await request(app)
      .post(`/api/v1/internal/extraction-jobs/${job._id}/complete`)
      .set("Authorization", `Bearer ${workerToken}`)
      .set("X-Extraction-Claim-Token", claim.body.data.claimToken)
      .send({
        kind: "estimate_design",
        resultId: "estimate-review-result",
        pages: [
          {
            pageNumber: 1,
            width: 2,
            height: 2,
            imageBase64: PNG.toString("base64"),
            sections: [{
              label: "Living Room False Ceiling",
              confidence: 0.98,
              crop: { x: 0, y: 0, width: 2, height: 2 },
              imageBase64: PNG.toString("base64"),
              proposal: {
                detectedTitle: "Living Room False Ceiling",
                room: {
                  id: "room-living",
                  confidence: 1,
                  evidence: ["living room"],
                  ambiguous: false
                },
                scope: {
                  id: "FC",
                  confidence: 1,
                  evidence: ["false ceiling"],
                  ambiguous: false
                }
              }
            }]
          },
          {
            pageNumber: 2,
            width: 2,
            height: 2,
            imageBase64: PNG.toString("base64"),
            sections: [{
              label: "Bedroom Floorimg",
              confidence: 0.91,
              crop: { x: 0, y: 0, width: 2, height: 2 },
              imageBase64: PNG.toString("base64"),
              proposal: {
                detectedTitle: "Bedroom Floorimg",
                room: {
                  id: null,
                  confidence: 0.88,
                  evidence: ["bedroom"],
                  ambiguous: true
                },
                scope: {
                  id: null,
                  confidence: 0.88,
                  evidence: ["flooring"],
                  ambiguous: false
                }
              }
            }]
          }
        ]
      })
      .expect(200);
    expect(state.drawings, JSON.stringify({ completion: completion.body.data, jobs: state.jobs.map((entry) => ({ status: entry.status, workerResultId: entry.workerResultId })) })).toHaveLength(2);

    const estimatorWorkspace = await request(app)
      .get("/api/v1/estimates/estimate-journey/design-uploads")
      .set("Authorization", estimator)
      .expect(200);
    const living = estimatorWorkspace.body.data.drawings.find(
      (drawing: { detectedTitle: string }) =>
        drawing.detectedTitle === "Living Room False Ceiling"
    );
    const bedroom = estimatorWorkspace.body.data.drawings.find(
      (drawing: { detectedTitle: string }) =>
        drawing.detectedTitle === "Bedroom Floorimg"
    );
    expect(living, JSON.stringify(estimatorWorkspace.body.data.drawings)).toMatchObject({
      roomId: "room-living",
      scopeSectionId: "FC",
      catalogueId: "FC01",
      mappingStatus: "auto_mapped",
      verified: false
    });
    expect(bedroom).toMatchObject({
      roomId: null,
      scopeSectionId: null,
      catalogueId: null,
      mappingStatus: "misc",
      verified: false
    });

    const submitted = await request(app)
      .post("/api/v1/estimates/estimate-journey/design-drawings/submit")
      .set("Authorization", estimator)
      .send()
      .expect(200);
    expect(submitted.body.data).toEqual({ submittedCount: 2 });
    const publishedEstimate = await request(app)
      .post("/api/v1/leads/lead-journey/estimate/submit")
      .set("Authorization", estimator)
      .send();
    expect(
      publishedEstimate.status,
      JSON.stringify(publishedEstimate.body)
    ).toBe(200);

    const clientWorkspace = await request(app)
      .get("/api/v1/client/estimates/estimate-journey/design-drawings")
      .set("Authorization", client)
      .expect(200);
    expect(clientWorkspace.status).toBe(200);
    expect(clientWorkspace.body.data.drawings).toContainEqual(
      expect.objectContaining({
        verified: false,
        roomId: null,
        scopeSectionId: null,
        catalogueId: null,
        mappingStatus: "misc"
      })
    );
    const livingRevision = clientWorkspace.body.data.revisions.find(
      (revision: { drawingId: string }) => revision.drawingId === living.id
    );
    const bedroomRevision = clientWorkspace.body.data.revisions.find(
      (revision: { drawingId: string; revisionNumber: number }) =>
        revision.drawingId === bedroom.id && revision.revisionNumber === 1
    );
    const annotations = {
      schemaVersion: 1,
      imageWidth: 2,
      imageHeight: 2,
      elements: [{
        id: "mark-bedroom-floor",
        type: "rectangle",
        x: 0.1,
        y: 0.1,
        width: 0.4,
        height: 0.4,
        color: "#ef4444",
        strokeWidth: 2
      }]
    };

    await request(app)
      .put(`/api/v1/client/estimate-design-revisions/${bedroomRevision.id}/annotation-draft`)
      .set("Authorization", client)
      .send({ version: 0, annotations })
      .expect(200);
    await request(app)
      .post(`/api/v1/client/estimate-design-revisions/${livingRevision.id}/decision`)
      .set("Authorization", client)
      .send({ version: 1, decision: "approve" })
      .expect(200);
    await request(app)
      .post(`/api/v1/client/estimate-design-revisions/${bedroomRevision.id}/decision`)
      .set("Authorization", client)
      .send({
        version: 1,
        decision: "request_changes",
        summary: "Align the flooring boundary with the doorway.",
        annotations
      })
      .expect(200);

    const replacement = await request(app)
      .post(`/api/v1/estimate-design-drawings/${bedroom.id}/replacement`)
      .set("Authorization", estimator)
      .field("version", "1")
      .attach("file", PNG, {
        filename: "bedroom-flooring-v2.png",
        contentType: "image/png"
      })
      .expect(201);
    expect(replacement.body.data.revision).toMatchObject({
      revisionNumber: 2,
      reviewStatus: "draft",
      replacesRevisionId: bedroomRevision.id
    });

    await request(app)
      .patch(`/api/v1/estimate-design-drawings/${bedroom.id}`)
      .set("Authorization", estimator)
      .send({ version: 2, verified: true })
      .expect(200);
    await request(app)
      .post("/api/v1/estimates/estimate-journey/design-drawings/submit")
      .set("Authorization", estimator)
      .send()
      .expect(200);

    const replacementRevision = state.revisions
      .filter((revision) => revision.drawingId === bedroom.id)
      .sort((left, right) => right.revisionNumber - left.revisionNumber)[0]!;
    await request(app)
      .post(`/api/v1/client/estimate-design-revisions/${replacementRevision._id}/decision`)
      .set("Authorization", client)
      .send({
        version: replacementRevision.revisionNumber,
        decision: "approve"
      })
      .expect(200);

    const finalApproval = await request(app)
      .post("/api/v1/client/estimates/estimate-journey/decision")
      .set("Authorization", client)
      .send({ decision: "approve", note: "", reviewRoundId: state.clientReviewRounds.at(-1)!._id, reviewRoundVersion: state.clientReviewRounds.at(-1)!.version });
    expect(finalApproval.status, JSON.stringify({
      body: finalApproval.body,
      estimate: plainRecord(state.estimates[0]!),
      rounds: state.clientReviewRounds.map(plainRecord),
      roundUpdates: vi.mocked(EstimateClientReviewRoundModel.updateOne).mock.calls
    })).toBe(200);

    expect(finalApproval.body.data).toMatchObject({
      status: "client_approved",
      designFrozenAt: null,
      designPlanStatus: "pending_assignment",
      designPlanVersion: 0,
      designPlanDesignerId: null,
      projectId: expect.stringMatching(/^project-/)
    });
    expect(state.projects).toContainEqual(expect.objectContaining({
      _id: finalApproval.body.data.projectId,
      name: "Estimate Drawing Journey",
      clientId: "user-client-aurora",
      initiatingDesignerId: null,
      assignedEstimatorId: "user-estimator-sales",
      assignedDesignerIds: [],
      managerId: null
    }));
    expect(
      state.revisions.filter((revision) => revision.drawingId === bedroom.id)
    ).toEqual(expect.arrayContaining([
      expect.objectContaining({
        _id: bedroomRevision.id,
        reviewStatus: "changes_requested",
        changeSummary: "Align the flooring boundary with the doorway.",
        annotations
      }),
      expect.objectContaining({
        _id: replacement.body.data.revision.id,
        reviewStatus: "draft",
        replacesRevisionId: bedroomRevision.id
      }),
      expect.objectContaining({
        _id: replacementRevision._id,
        reviewStatus: "approved",
        replacesRevisionId: replacement.body.data.revision.id
      })
    ]));
    const auditActions = state.auditEvents.map((event) => event.action);
    expect(auditActions).toEqual(expect.arrayContaining([
      "estimate_design_extraction_claimed",
      "estimate_design_extraction_completed",
      "estimate_design_verified",
      "estimate_design_drawings_submitted",
      "estimate_design_annotation_draft_saved",
      "estimate_design_drawing_approved",
      "estimate_design_changes_requested",
      "estimate_design_replacement_created",
      "estimate_design_final_approved"
    ]));
    expect(auditActions).not.toContain("estimate_design_uploaded");
    const serializedAudit = JSON.stringify(state.auditEvents);
    expect(serializedAudit).not.toContain("estimate-review.pdf");
    expect(serializedAudit).not.toContain("bedroom-flooring-v2.png");
    expect(serializedAudit).not.toContain("mark-bedroom-floor");
    expect(serializedAudit).not.toContain(
      "Align the flooring boundary with the doorway."
    );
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
