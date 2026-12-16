import { insertProjectInitiationDefault, withProjectInitiationDefault } from "./helpers/project-initiation-defaults.js";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createApp } from "../src/app.js";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { AuthorizationCoordinationModel } from "../src/models/AuthorizationCoordination.js";
import { EmailCoordinationModel } from "../src/models/EmailCoordination.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { EstimateClientReviewRoundModel } from "../src/models/EstimateClientReviewRound.js";
import { LeadModel } from "../src/models/Lead.js";
import { ProjectModel } from "../src/models/Project.js";
import { ProjectAccessGrantModel } from "../src/models/ProjectAccessGrant.js";
import { UserModel } from "../src/models/User.js";
import { createMongoRepository } from "../src/repositories/mongo.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import type { AdminProjectListInput, AppRepository, ProjectStatus, SeedData } from "../src/repositories/types.js";
import { demoSeedData } from "../src/seed/data.js";
import { newQuotationLifecycle } from "../src/domain/estimation-lifecycle.js";
import type { EstimateSummaryRecord } from "../src/repositories/types.js";
import { sha256Hex } from "../src/domain/estimate-client-review.js";
import { createAuditService } from "../src/services/audit.service.js";
import type { EstimateClientReviewStorage } from "../src/services/estimate-client-review-storage.js";
import { createEstimateCollaborationService } from "../src/services/estimate-collaboration.service.js";
import { createEstimateClientReviewService } from "../src/services/estimate-client-review.service.js";
import { createEstimateDeliveryService } from "../src/services/estimate-delivery.service.js";
import { createEstimatePublicationService } from "../src/services/estimate-publication.service.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

const JWT_SECRET = "admin-project-mongo-secret-at-least-32-characters";
const auth = { jwtSecret: JWT_SECRET, jwtExpiresInSeconds: 900 };
const NOW = "2026-08-23T10:00:00.000Z";
const clock = () => new Date(NOW);
let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;

beforeAll(async () => {
  replica = await startMongoReplicaSet();
  await Promise.all([
    UserModel.syncIndexes(),
    ProjectModel.syncIndexes(),
    ProjectAccessGrantModel.syncIndexes(),
    LeadModel.syncIndexes(),
    EstimateModel.syncIndexes(),
    AuditEventModel.syncIndexes(),
    AuthorizationCoordinationModel.syncIndexes(),
    EmailCoordinationModel.syncIndexes(),
    EstimateClientReviewRoundModel.syncIndexes()
  ]);
}, 120_000);

beforeEach(async () => { await replica.clear(); await insertProjectInitiationDefault(); });
afterAll(async () => replica.stop());

function bearer(id: string, role: "admin" | "super_admin" | "estimator_sales") {
  return `Bearer ${jwt.sign({ id, role }, JWT_SECRET, { expiresIn: 900 })}`;
}

async function insertUser(
  id: string,
  role: "admin" | "estimator_sales" | "super_admin",
  active = true
) {
  await UserModel.create({
    _id: id,
    name: id,
    email: `${id}@admin-project.test`,
    emailNormalized: `${id}@admin-project.test`,
    passwordHash: "unused",
    role,
    active,
    accountKind: "standard",
    version: 1,
    managerId: null,
    authorizedClientIds: [],
    createdAt: new Date(NOW),
    updatedAt: new Date(NOW)
  });
}

const input = {
  clientName: "Asha Shah",
  clientEmail: "asha@example.com",
  clientMobile: "9000000000",
  projectName: "Asha home",
  location: "Pune",
  propertyType: "3BHK",
  budgetMin: 800000,
  budgetMax: 1200000,
  leadTemperature: "warm",
  nextActionType: "site_visit",
  nextActionAt: "2026-08-25T10:30:00+05:30",
  estimatorId: "mongo-estimator"
};

async function insertProjectCollection() {
  await Promise.all([
    insertUser("list-admin", "admin"),
    insertUser("list-other-admin", "admin"),
    insertUser("list-empty-admin", "admin"),
    insertUser("list-super-admin", "super_admin")
  ]);
  const mongo = createMongoRepository();
  const users = await Promise.all(["list-admin", "list-other-admin", "list-empty-admin", "list-super-admin"]
    .map(async (id) => (await mongo.findUserById(id))!));
  const statuses: ProjectStatus[] = ["planning", "active", "on_hold", "completed"];
  const projects = Array.from({ length: 28 }, (_, index) => ({
    ...demoSeedData.projects[0]!,
    id: `project-list-${String(index).padStart(2, "0")}`,
    name: index === 0 ? "alpha" : index === 1 ? "Alpha" : index === 2 ? "beta" :
      index === 23 ? "Willow [A+B]" : index === 24 ? "Hidden [A+B]" : `Project ${index}`,
    clientId: null, initiatingDesignerId: null, assignedEstimatorId: null, assignedDesignerIds: [], managerId: null,
    clientName: index === 22 ? "Client [A+B]" : `Client ${index}`,
    clientMobile: "9000000000", clientAddress: "Synthetic address",
    location: index === 21 ? "[A+B] City" : "Pune",
    status: statuses[index % statuses.length]!,
    createdAt: NOW, updatedAt: NOW
  }));
  const grants: SeedData["projectAccessGrants"] = projects.map((project, index) => ({
    id: `grant-list-${index}`, projectId: project.id,
    userId: index < 24 ? "list-admin" : "list-other-admin",
    module: "projects", source: "admin_initiator", accessRequestId: null,
    grantedById: "list-admin", active: true, grantedAt: NOW,
    revokedAt: null, revokedById: null, revocationReason: null, version: 1,
    createdAt: NOW, updatedAt: NOW
  }));
  grants.push(
    { ...grants[24]!, id: "wrong-module", userId: "list-admin", module: "design" },
    { ...grants[25]!, id: "revoked-grant", userId: "list-admin", active: false, revokedAt: NOW, revokedById: "list-admin", revocationReason: "Scope fixture" },
    { ...grants[26]!, id: "wrong-source", userId: "list-admin", source: "access_request", accessRequestId: "access-list-fixture" }
  );
  await ProjectModel.insertMany(projects.map(({ id, ...project }) => ({ _id: id, ...project })));
  await ProjectAccessGrantModel.insertMany(grants.map(({ id, version, ...grant }) => ({ _id: id, __v: version, ...grant })));
  const memory = createMemoryRepository({
    ...structuredClone(demoSeedData), users, projects,
    projectAccessGrants: grants, leads: [], estimateSummaries: []
  });
  return { mongo, memory, users };
}

describe("Admin project collection Mongo selection", () => {
  it("matches memory scopes, search, status totals and ordering across multiple pages", async () => {
    const { mongo, memory, users } = await insertProjectCollection();
    const queries: AdminProjectListInput[] = [
      { limit: 20, offset: 0 },
      { limit: 20, offset: 20 },
      { limit: 2, offset: 4, status: "active" },
      { limit: 2, offset: 0, sort: "name_asc" },
      { limit: 2, offset: 2, sort: "name_asc" },
      { limit: 2, offset: 0, sort: "name_desc" },
      { limit: 2, offset: 22, sort: "name_desc" },
      { limit: 20, offset: 0, search: "  [a+b]  " },
      { limit: 20, offset: 0, search: "[a+b]", status: "completed" },
      { limit: 20, offset: 0, search: "[a+b]", status: "planning" },
      { limit: 20, offset: 0, search: "cLiEnT 20" },
      { limit: 20, offset: 0, search: ".*" },
      { limit: 20, offset: 0, search: "\\" },
      { limit: 20, offset: 0, search: "Hidden" },
      { limit: 20, offset: 0, search: "  " },
      { limit: 20, offset: 30 }
    ];
    for (const actor of users) {
      for (const query of queries) {
        const expected = await memory.pageAdminProjects(actor, query);
        expect(await mongo.pageAdminProjects(actor, query), `${actor.id}: ${JSON.stringify(query)}`).toEqual(expected);
      }
    }
    const first = await mongo.pageAdminProjects(users[0]!, queries[0]!);
    expect(first.total).toBe(24);
    expect(first.items).toHaveLength(20);
    expect(first.items[0]!.id).toBe("project-list-23");
    expect(first.statusCounts).toEqual({ all: 24, planning: 6, active: 6, on_hold: 6, completed: 6 });
    const alpha = await mongo.pageAdminProjects(users[0]!, queries[3]!);
    expect(alpha.items.map(({ id }) => id)).toEqual(["project-list-00", "project-list-01"]);
  });

  it("returns scoped search counts through the route and supports session-bound reads", async () => {
    const { mongo, users } = await insertProjectCollection();
    const app = createApp({ repository: mongo, auth, clock });
    const response = await request(app).get("/api/v1/admin/projects")
      .query({ search: " [a+b] ", status: "completed", sort: "name_desc" })
      .set("Authorization", bearer("list-admin", "admin")).expect(200);
    expect(response.body.data.items.map(({ id }: { id: string }) => id)).toEqual(["project-list-23"]);
    expect(response.body.data.pagination).toEqual({ limit: 20, offset: 0, total: 1, hasMore: false });
    expect(response.body.data.statusCounts).toEqual({ all: 3, planning: 0, active: 1, on_hold: 1, completed: 1 });
    const transactional = await mongo.runInTransaction((transaction) => transaction.pageAdminProjects(users[0]!, {
      search: " [a+b] ", status: "completed", sort: "name_desc", limit: 20, offset: 0
    }));
    expect(transactional.items).toEqual(response.body.data.items);
    expect(transactional.statusCounts).toEqual(response.body.data.statusCounts);
    expect(transactional.total).toBe(1);
  });

  it("keeps case-variant IDs distinct for authorization and stable equal-name pagination", async () => {
    const { mongo, memory, users } = await insertProjectCollection();
    const actor = users[0]!;
    const template = (await mongo.findProjectById("project-list-00"))!;
    for (const repository of [mongo, memory]) {
      for (const [index, id] of ["project-Case", "project-case", "PROJECT-CASE"].entries()) {
        await repository.createProject({ ...template, id, name: index === 1 ? "twin home" : "Twin Home" });
        if (index < 2) await repository.createProjectAccessGrant({
          projectId: id, userId: actor.id, module: "projects", source: "admin_initiator",
          accessRequestId: null, grantedById: actor.id, grantedAt: NOW, createdAt: NOW, updatedAt: NOW
        });
      }
    }
    for (const sort of ["name_asc", "name_desc"] as const) {
      for (const offset of [0, 1]) {
        const query = { search: "twin", sort, limit: 1, offset };
        const actual = await mongo.pageAdminProjects(actor, query);
        expect(actual).toEqual(await memory.pageAdminProjects(actor, query));
        expect(actual.items.map(({ id }) => id)).toEqual([offset === 0 ? "project-Case" : "project-case"]);
        expect(actual.statusCounts).toEqual({ all: 2, planning: 2, active: 0, on_hold: 0, completed: 0 });
        expect(actual.total).toBe(2);
      }
    }
    const global = await mongo.pageAdminProjects(users[3]!, { search: "twin", sort: "name_asc", limit: 20, offset: 0 });
    expect(global.items.map(({ id }) => id)).toEqual(["PROJECT-CASE", "project-Case", "project-case"]);
  });
});

describe("Admin project Mongo transactions", () => {
  it.each(["admin", "super_admin"] as const)("persists and replays unassigned %s initiation without granting Sales access", async role => {
    await Promise.all([
      insertUser("unassigned-actor", role), ...(role === "admin" ? [insertUser("unassigned-super", "super_admin")] : []),
      insertUser("unassigned-other-admin", "admin"),
      insertUser("unassigned-sales-a", "estimator_sales"), insertUser("unassigned-sales-b", "estimator_sales")
    ]);
    const repository = createMongoRepository();
    const app = createApp({ repository, auth, clock });
    const superId = role === "super_admin" ? "unassigned-actor" : "unassigned-super";
    const { estimatorId: _, ...unassignedInput } = input;
    const payload = { ...unassignedInput, initiationKey: `unassigned-${role}` };
    const create = () => request(app).post("/api/v1/admin/projects")
      .set("Authorization", bearer("unassigned-actor", role)).send(payload);
    const created = await create().expect(201);
    const { id: projectId, lead } = created.body.data;
    expect(created.body.data.estimator).toBeNull();
    expect(await ProjectModel.findById(projectId).lean()).toMatchObject({ assignedEstimatorId: null });
    expect(await LeadModel.findById(lead.id).lean()).toMatchObject({ ownerId: null });
    expect(await repository.findLeadById(lead.id)).toMatchObject({ ownerId: null });
    await request(app).get(`/api/v1/admin/projects/${projectId}`)
      .set("Authorization", bearer("unassigned-actor", role)).expect(200);
    await request(app).get(`/api/v1/admin/projects/${projectId}`)
      .set("Authorization", bearer("unassigned-other-admin", "admin")).expect(404);
    const read = await request(app).get(`/api/v1/leads/${lead.id}`)
      .set("Authorization", bearer(superId, "super_admin")).expect(200);
    expect(read.body.data.ownerId).toBeNull();
    const estimateBody = { propertyType: "Apartment", rooms: [], scopes: [], lineItems: [] };
    await request(app).put(`/api/v1/leads/${lead.id}/estimate`)
      .set("Authorization", bearer(superId, "super_admin")).send(estimateBody).expect(403);
    for (const salesId of ["unassigned-sales-a", "unassigned-sales-b"]) {
      await request(app).get(`/api/v1/leads/${lead.id}`)
        .set("Authorization", bearer(salesId, "estimator_sales")).expect(404);
      await request(app).put(`/api/v1/leads/${lead.id}/estimate`)
        .set("Authorization", bearer(salesId, "estimator_sales")).send(estimateBody).expect(404);
      expect((await repository.pageLeadsForOwner(salesId, {}, { limit: 20, offset: 0 })).items).toEqual([]);
    }
    const unassignedLead = (await repository.findLeadById(lead.id))!;
    const staleRead = vi.spyOn(repository, "findLeadById").mockResolvedValueOnce({ ...unassignedLead, ownerId: "unassigned-sales-a" });
    await request(app).put(`/api/v1/leads/${lead.id}/estimate`)
      .set("Authorization", bearer("unassigned-sales-a", "estimator_sales")).send(estimateBody).expect(404);
    staleRead.mockRestore();
    expect(await EstimateModel.countDocuments()).toBe(0);
    expect((await create().expect(201)).body.data).toMatchObject({ id: projectId, estimator: null });
    const auditCount = await AuditEventModel.countDocuments();
    await ProjectModel.updateOne({ _id: projectId }, { $set: { assignedEstimatorId: "unassigned-sales-b" } });
    await LeadModel.updateOne({ _id: lead.id }, { $set: { ownerId: "unassigned-sales-b" } });
    expect((await create().expect(201)).body.data).toMatchObject({ id: projectId, estimator: { id: "unassigned-sales-b" } });
    expect(await LeadModel.countDocuments()).toBe(1);
    expect(await AuditEventModel.countDocuments()).toBe(auditCount);
  });
  it("shows the immutable configured fractional-paise baseline in project detail", async () => {
    await Promise.all([
      insertUser("mongo-super-admin", "super_admin"),
      insertUser("mongo-estimator", "estimator_sales")
    ]);
    await insertAdminProject("configured-admin-project", "Configured residence");
    await insertAdminLead("configured-admin-lead", "configured-admin-project");
    await insertApprovedEstimate({ id: "configured-admin-estimate", leadId: "configured-admin-lead",
      projectId: "configured-admin-project", version: 2, subtotal: 162, gst: 29,
      total: 191, clientDecisionAt: NOW });
    await insertApprovedReviewRound({ id: "configured-admin-round", estimateId: "configured-admin-estimate",
      leadId: "configured-admin-lead", projectId: "configured-admin-project", estimateVersion: 1,
      decisionSource: "client_portal", subtotal: 162, gst: 29, total: 191 });
    const approvedLine = { id: "configured-admin-line", source: "configuration",
      catalogueId: "line-lower", roomId: "room-lower", roomName: "Living room",
      mainBasketId: "basket-lower", mainBasketName: "Approved basket",
      subBasketId: "child-lower", subBasketName: "Approved child",
      mainLineId: "line-lower", mainLineName: "Approved console",
      revisionId: "revision-lower", uomId: "square-foot", uomName: "Square foot",
      specification: null, unit: "sqft", quantity: 1, included: true,
      ratePaise: 16_249, amountPaise: 16_249, rate: 162.49, amount: 162.49 };
    await Promise.all([
      EstimateClientReviewRoundModel.collection.updateOne({ _id: "configured-admin-round" }, { $set: {
        "estimateSnapshot.lineItems": [approvedLine],
        "estimateSnapshot.subtotal": 162.49, "estimateSnapshot.gst": 29.25, "estimateSnapshot.total": 191.74,
        "estimateSnapshot.subtotalPaise": 16_249, "estimateSnapshot.gstPaise": 2_925,
        "estimateSnapshot.totalPaise": 19_174
      } }),
      EstimateModel.collection.updateOne({ _id: "configured-admin-estimate" }, { $set: {
        lineItems: [{ ...approvedLine, mainBasketName: "Later basket name" }],
        subtotal: 999, gst: 180, total: 1_179,
        subtotalPaise: 99_900, gstPaise: 18_000, totalPaise: 117_900
      } })
    ]);
    const app = createApp({ repository: createMongoRepository(), auth, clock });
    const response = await request(app).get("/api/v1/admin/projects/configured-admin-project")
      .set("Authorization", bearer("mongo-super-admin", "super_admin")).expect(200);
    expect(response.body.data.estimate).toMatchObject({
      id: "configured-admin-estimate", subtotal: 999,
      approvedBaseline: { estimateVersion: 1, reviewRoundId: "configured-admin-round",
        subtotal: 162.49, gst: 29.25, total: 191.74,
        subtotalPaise: 16_249, gstPaise: 2_925, totalPaise: 19_174 }
    });
  });

  it("coordinates authorization before reading the Admin or estimator", async () => {
    await Promise.all([
      insertUser("mongo-admin", "admin"),
      insertUser("mongo-estimator", "estimator_sales")
    ]);
    const base = createMongoRepository();
    const calls: string[] = [];
    const repository = new Proxy(base, {
      get(target, property, receiver) {
        if (property !== "runInTransaction") return Reflect.get(target, property, receiver);
        return <T>(operation: (transaction: AppRepository) => Promise<T>) =>
          target.runInTransaction((transaction) => operation(new Proxy(transaction, {
            get(inner, key, innerReceiver) {
              if (key === "coordinateAuthorizationMutation" || key === "findUserById") {
                return async (...args: unknown[]) => {
                  calls.push(String(key));
                  return (inner[key] as (...values: unknown[]) => unknown)(...args);
                };
              }
              return Reflect.get(inner, key, innerReceiver);
            }
          })));
      }
    });
    await request(createApp({ repository, auth, clock }))
      .post("/api/v1/admin/projects")
      .set("Authorization", bearer("mongo-admin", "admin"))
      .send(input)
      .expect(201);
    expect(calls.slice(0, 3)).toEqual([
      "coordinateAuthorizationMutation",
      "findUserById",
      "findUserById"
    ]);
  });

  it.each([
    ["actor", "mongo-admin", 1, 401, "admin"],
    ["estimator", "mongo-estimator", 2, 400, "admin"],
    ["sales actor", "mongo-estimator", 1, 401, "estimator_sales"],
    ["selected manager", "mongo-admin", 2, 400, "estimator_sales"]
  ] as const)(
    "serializes a concurrent %s deactivation before authorization reads",
    async (_label, targetId, gatedReadOrdinal, expectedStatus, actorRole) => {
      await Promise.all([
        insertUser("mongo-admin", "admin"),
        insertUser("mongo-estimator", "estimator_sales")
      ]);
      const mutationRepository = createMongoRepository();
      let releaseMutation!: () => void;
      const mutationReleased = new Promise<void>((resolve) => {
        releaseMutation = resolve;
      });
      let markMutationCoordinated!: () => void;
      const mutationCoordinated = new Promise<void>((resolve) => {
        markMutationCoordinated = resolve;
      });
      const mutation = mutationRepository.runInTransaction(async (transaction) => {
        await transaction.coordinateAuthorizationMutation();
        markMutationCoordinated();
        await mutationReleased;
        const target = await transaction.findUserById(targetId);
        if (!target) throw new Error(`Missing concurrent target ${targetId}.`);
        await transaction.updateUser(target.id, target.version, {
          active: false,
          updatedAt: "2026-08-23T10:01:00.000Z"
        });
      });
      await mutationCoordinated;

      const base = createMongoRepository();
      let readCount = 0;
      let markInitiationReachedAuthorization!: () => void;
      const initiationReachedAuthorization = new Promise<void>((resolve) => {
        markInitiationReachedAuthorization = resolve;
      });
      let allowCapturedRead!: () => void;
      const capturedReadAllowed = new Promise<void>((resolve) => {
        allowCapturedRead = resolve;
      });
      let signalled = false;
      const repository = new Proxy(base, {
        get(target, property, receiver) {
          if (property !== "runInTransaction") {
            return Reflect.get(target, property, receiver);
          }
          return <T>(operation: (transaction: AppRepository) => Promise<T>) =>
            target.runInTransaction((transaction) => operation(new Proxy(transaction, {
              get(inner, key, innerReceiver) {
                if (key === "coordinateAuthorizationMutation") {
                  return async (...args: unknown[]) => {
                    if (!signalled) {
                      signalled = true;
                      markInitiationReachedAuthorization();
                    }
                    return (inner.coordinateAuthorizationMutation as (
                      ...values: unknown[]
                    ) => unknown)(...args);
                  };
                }
                if (key === "findUserById") {
                  return async (...args: unknown[]) => {
                    readCount += 1;
                    const result = await (inner.findUserById as (
                      ...values: unknown[]
                    ) => unknown)(...args);
                    if (!signalled && readCount === gatedReadOrdinal) {
                      signalled = true;
                      markInitiationReachedAuthorization();
                      await capturedReadAllowed;
                    }
                    return result;
                  };
                }
                return Reflect.get(inner, key, innerReceiver);
              }
            })));
        }
      });
      const responsePromise = request(createApp({ repository, auth, clock }))
        .post("/api/v1/admin/projects")
        .set("Authorization", bearer(actorRole === "admin" ? "mongo-admin" : "mongo-estimator", actorRole))
        .send(actorRole === "admin" ? input : { ...input, salesManagerId: "mongo-admin" })
        .then((response) => response);

      await initiationReachedAuthorization;
      releaseMutation();
      await mutation;
      allowCapturedRead();
      const response = await responsePromise;

      expect(response.status).toBe(expectedStatus);
      expect(await ProjectModel.countDocuments()).toBe(0);
      expect(await ProjectAccessGrantModel.countDocuments()).toBe(0);
      expect(await LeadModel.countDocuments()).toBe(0);
      expect(await AuditEventModel.countDocuments()).toBe(0);
    }
  );

  it("persists site and scope values through initiation, lead update and both reads without exposing the floor plan reference", async () => {
    await Promise.all([insertUser("mongo-admin", "admin"), insertUser("mongo-estimator", "estimator_sales")]);
    const repository = createMongoRepository();
    const app = createApp({ repository, auth, clock });
    const siteScope = { siteAddress: "12 Synthetic Lane", builder: "Synthetic Heights", areaSqft: 1450, possessionDate: "2027-03-31",
      roomsInScope: ["kitchen", "master_bedroom"], decisionMakers: "Synthetic owner", referredByName: "Synthetic referrer", budgetBand: "20_30l" };
    const body = { ...input, ...siteScope, initiationKey: "mongo-site-scope-1" };
    const created = await request(app).post("/api/v1/admin/projects").set("Authorization", bearer("mongo-admin", "admin")).send(body).expect(201);
    const leadId = created.body.data.lead.id as string;
    expect(created.body.data).toMatchObject({ ...siteScope, leadTemperature: "warm", floorPlan: null, lead: { nextAction: "Site visit" } });
    expect(await LeadModel.findById(leadId).lean()).toMatchObject({ ...siteScope, leadTemperature: "warm", nextAction: "Site visit", nextActionSource: "initiation" });
    // Same key and values replay; a changed value conflicts.
    expect((await request(app).post("/api/v1/admin/projects").set("Authorization", bearer("mongo-admin", "admin")).send(body).expect(201)).body.data.id).toBe(created.body.data.id);
    await request(app).post("/api/v1/admin/projects").set("Authorization", bearer("mongo-admin", "admin")).send({ ...body, areaSqft: 1500 }).expect(409);
    expect(await LeadModel.countDocuments()).toBe(1);

    await LeadModel.updateOne({ _id: leadId }, { floorPlan: { storageKey: "lead-floor-plans/opaque-mongo-reference", fileName: "plan.png",
      mimeType: "image/png", sizeBytes: 4096, uploadedById: "mongo-estimator", uploadedAt: new Date("2026-08-22T09:00:00.000Z") } });
    const summary = { fileName: "plan.png", mimeType: "image/png", sizeBytes: 4096, uploadedAt: "2026-08-22T09:00:00.000Z" };
    const sales = bearer("mongo-estimator", "estimator_sales");
    const patched = await request(app).patch(`/api/v1/leads/${leadId}`).set("Authorization", sales)
      .send({ siteAddress: null, roomsInScope: null, areaSqft: 1600, leadTemperature: "hot" }).expect(200);
    expect(patched.body.data).toMatchObject({ siteAddress: null, roomsInScope: [], areaSqft: 1600, leadTemperature: "hot", builder: "Synthetic Heights", floorPlan: summary });
    const detail = await request(app).get(`/api/v1/leads/${leadId}`).set("Authorization", sales).expect(200);
    const project = await request(app).get(`/api/v1/admin/projects/${created.body.data.id}`).set("Authorization", bearer("mongo-admin", "admin")).expect(200);
    expect(detail.body.data).toMatchObject({ siteAddress: null, roomsInScope: [], areaSqft: 1600, leadTemperature: "hot", floorPlan: summary });
    expect(project.body.data).toMatchObject({ siteAddress: null, roomsInScope: [], areaSqft: 1600, leadTemperature: "hot", builder: "Synthetic Heights", floorPlan: summary, lead: { id: leadId } });
    for (const response of [patched, detail, project]) expect(JSON.stringify(response.body)).not.toMatch(/storageKey|opaque-mongo-reference|uploadedById/);
    // The reference survives the edit but is only readable when a query asks for it.
    expect((await LeadModel.findById(leadId).select("+floorPlan.storageKey").lean())!.floorPlan).toMatchObject({ storageKey: "lead-floor-plans/opaque-mongo-reference" });
    expect(JSON.stringify(await LeadModel.findById(leadId).lean())).not.toContain("opaque-mongo-reference");
    const updated = await AuditEventModel.find({ entityId: leadId, action: "lead_updated" }).lean();
    expect(updated).toHaveLength(1);
    expect(updated[0]!.newValues).toMatchObject({ changedFields: ["siteAddress", "areaSqft", "roomsInScope", "leadTemperature"] });
    expect(JSON.stringify(await AuditEventModel.find({}).lean())).not.toMatch(/Synthetic Lane|Synthetic Heights|Synthetic owner|Synthetic referrer|plan\.png/);
  });

  it.each(["admin", "estimator_sales"] as const)("persists absent location and budgets through %s initiation", async (role) => {
    await Promise.all([
      insertUser("mongo-admin", "admin"),
      insertUser("mongo-estimator", "estimator_sales")
    ]);
    const repository = createMongoRepository();
    const app = createApp({ repository, auth, clock });
    const { location: _location, budgetMin: _minimum, budgetMax: _maximum, estimatorId: _estimator, ...compactInput } = input;
    const actorId = role === "admin" ? "mongo-admin" : "mongo-estimator";
    const assignment = role === "admin" ? { estimatorId: "mongo-estimator" } : { salesManagerId: "mongo-admin" };
    const created = await request(app).post("/api/v1/admin/projects")
      .set("Authorization", bearer(actorId, role))
      .send({ ...compactInput, ...assignment, cityName: "Pune" }).expect(201);
    const projectId = created.body.data.id;
    expect(await ProjectModel.findById(projectId).lean()).toMatchObject({
      clientAddress: "", location: "", assignedEstimatorId: "mongo-estimator", cityName: "Pune", cityKey: "pune"
    });
    expect(await LeadModel.findById(created.body.data.lead.id).lean()).toMatchObject({
      projectId, ownerId: "mongo-estimator", location: "", budgetMin: null, budgetMax: null,
      cityName: "Pune", cityKey: "pune", nextActionAt: new Date(input.nextActionAt)
    });
    expect(await ProjectAccessGrantModel.find({ projectId }).lean()).toEqual([expect.objectContaining({
      userId: "mongo-admin", grantedById: actorId, source: "admin_initiator", active: true
    })]);
    const audits = await AuditEventModel.find().lean();
    expect(audits).toHaveLength(3);
    expect(audits.every(({ actorId: recordedActor }) => recordedActor === actorId)).toBe(true);
    // Reload and save through Mongoose validation, as later project/lead updates do.
    await (await ProjectModel.findById(projectId))!.save();
    await (await LeadModel.findById(created.body.data.lead.id))!.save();
    await expect(repository.findProjectById(projectId)).resolves.toMatchObject({ location: "", clientAddress: "" });
    await expect(repository.findLeadById(created.body.data.lead.id)).resolves.toMatchObject({ budgetMin: null, budgetMax: null });
  });

  it.each((["admin", "estimator_sales"] as const).flatMap((role) =>
    [undefined, "  Instagram  ", "Existing customer", `  ${"a".repeat(200)}  `]
      .map((source) => ({ role, source }))
  ))("persists Source $source through $role initiation and lead readback", async ({ role, source }) => {
    await Promise.all([
      insertUser("mongo-admin", "admin"),
      insertUser("mongo-estimator", "estimator_sales")
    ]);
    const repository = createMongoRepository();
    const app = createApp({ repository, auth, clock });
    const actorId = role === "admin" ? "mongo-admin" : "mongo-estimator";
    const assignment = role === "admin" ? {} : { salesManagerId: "mongo-admin" };
    const response = await request(app).post("/api/v1/admin/projects")
      .set("Authorization", bearer(actorId, role))
      .send({ ...input, ...assignment, source }).expect(201);
    const { id: projectId, lead } = response.body.data;
    const expectedSource = source?.trim() ?? "admin_project";
    expect(await LeadModel.findById(lead.id).lean()).toMatchObject({
      projectId, ownerId: "mongo-estimator", source: expectedSource
    });
    await (await LeadModel.findById(lead.id))!.save();
    await expect(repository.findLeadById(lead.id)).resolves.toMatchObject({ source: expectedSource });
    const readback = await request(app).get(`/api/v1/leads/${lead.id}`)
      .set("Authorization", bearer("mongo-estimator", "estimator_sales")).expect(200);
    expect(readback.body.data.source).toBe(expectedSource);
    expect(await ProjectAccessGrantModel.find({ projectId }).lean()).toEqual([expect.objectContaining({
      userId: "mongo-admin", source: "admin_initiator", grantedById: actorId, active: true
    })]);
    expect(await AuditEventModel.find({ entityId: lead.id }).lean()).toEqual([expect.objectContaining({
      actorId, action: "lead_created", newValues: { stage: "new_lead", projectId, ownerId: "mongo-estimator", capturedFields: ["leadTemperature"] }
    })]);
  });

  it.each(["admin", "estimator_sales"] as const)("rejects invalid Source for %s with no Mongo writes", async (role) => {
    await Promise.all([
      insertUser("mongo-admin", "admin"),
      insertUser("mongo-estimator", "estimator_sales")
    ]);
    const app = createApp({ repository: createMongoRepository(), auth, clock });
    const actorId = role === "admin" ? "mongo-admin" : "mongo-estimator";
    const assignment = role === "admin" ? {} : { salesManagerId: "mongo-admin" };
    for (const source of ["", " \t\n ", "a".repeat(201), null, 42, ["Instagram"], { channel: "Instagram" }]) {
      const response = await request(app).post("/api/v1/admin/projects")
        .set("Authorization", bearer(actorId, role))
        .send({ ...input, ...assignment, source }).expect(400);
      expect(response.body.error).toMatchObject({
        code: "VALIDATION_ERROR", fields: { source: expect.any(String) }
      });
    }
    expect(await ProjectModel.countDocuments()).toBe(0);
    expect(await ProjectAccessGrantModel.countDocuments()).toBe(0);
    expect(await LeadModel.countDocuments()).toBe(0);
    expect(await AuditEventModel.countDocuments()).toBe(0);
  });

  it("commits one scoped project, grant, linked lead, and allowlisted audit trail", async () => {
    await Promise.all([
      insertUser("mongo-admin", "admin"),
      insertUser("mongo-estimator", "estimator_sales")
    ]);
    const app = createApp({ repository: createMongoRepository(), auth, clock });
    const created = await request(app).post("/api/v1/admin/projects")
      .set("Authorization", bearer("mongo-admin", "admin"))
      .send(input).expect(201);
    expect(created.body.data).toMatchObject({
      name: input.projectName,
      estimator: { id: "mongo-estimator" },
      lead: { stage: "new_lead" }
    });
    const projectId = created.body.data.id;
    expect(await ProjectModel.findById(projectId).lean()).toMatchObject({
      location: input.location, clientAddress: input.location
    });
    expect(await LeadModel.findById(created.body.data.lead.id).lean()).toMatchObject({
      location: input.location, budgetMin: input.budgetMin, budgetMax: input.budgetMax
    });
    expect(await ProjectModel.countDocuments({ _id: projectId })).toBe(1);
    expect(await ProjectAccessGrantModel.countDocuments({
      projectId, userId: "mongo-admin", module: "projects",
      source: "admin_initiator", active: true
    })).toBe(1);
    expect(await LeadModel.countDocuments({
      projectId, ownerId: "mongo-estimator", source: "admin_project"
    })).toBe(1);
    const audits = await AuditEventModel.find({ entityId: { $in: [projectId, created.body.data.lead.id] } }).lean();
    expect(audits.map(({ action }) => action).sort()).toEqual([
      "lead_created", "project_created"
    ]);
    const list = await request(app).get("/api/v1/admin/projects")
      .set("Authorization", bearer("mongo-admin", "admin")).expect(200);
    expect(list.body.data.items).toHaveLength(1);
  });

  it("commits Sales initiation with the selected manager grant and actual Sales actor audit", async () => {
    await Promise.all([
      insertUser("mongo-admin", "admin"),
      insertUser("mongo-other-admin", "admin"),
      insertUser("mongo-estimator", "estimator_sales")
    ]);
    const app = createApp({ repository: createMongoRepository(), auth, clock });
    const { estimatorId: _, ...salesInput } = input;
    const created = await request(app).post("/api/v1/admin/projects")
      .set("Authorization", bearer("mongo-estimator", "estimator_sales"))
      .send({ ...salesInput, salesManagerId: "mongo-admin" }).expect(201);
    const projectId = created.body.data.id;
    expect(created.body.data).toMatchObject({ estimator: { id: "mongo-estimator" }, lead: { stage: "new_lead" } });
    expect(await ProjectModel.findById(projectId).lean()).toMatchObject({
      assignedEstimatorId: "mongo-estimator", managerId: null
    });
    expect(await LeadModel.findOne({ projectId }).lean()).toMatchObject({ ownerId: "mongo-estimator" });
    const grants = await ProjectAccessGrantModel.find({ projectId }).lean();
    expect(grants).toEqual([expect.objectContaining({
      userId: "mongo-admin", source: "admin_initiator", grantedById: "mongo-estimator", active: true
    })]);
    const audits = await AuditEventModel.find().lean();
    expect(audits).toHaveLength(3);
    expect(audits.every(({ actorId }) => actorId === "mongo-estimator")).toBe(true);
    await request(app).get(`/api/v1/admin/projects/${projectId}`)
      .set("Authorization", bearer("mongo-admin", "admin")).expect(200);
    await request(app).get(`/api/v1/admin/projects/${projectId}`)
      .set("Authorization", bearer("mongo-other-admin", "admin")).expect(404);
    await request(app).get(`/api/v1/admin/projects/${projectId}`)
      .set("Authorization", bearer("mongo-estimator", "estimator_sales")).expect(403);
    const options = await request(app).get("/api/v1/admin/sales-managers?search=mongo-admin")
      .set("Authorization", bearer("mongo-estimator", "estimator_sales")).expect(200);
    expect(options.body.data.items).toEqual([{
      id: "mongo-admin", name: "mongo-admin", email: "mongo-admin@admin-project.test"
    }]);

    await EstimateModel.create({
      _id: "sales-initiated-estimate", leadId: created.body.data.lead.id,
      projectId, ownerId: "mongo-estimator", version: 1,
      status: "draft", propertyType: "3BHK", rooms: [], scopes: ["interiors"],
      lineItems: [{ catalogueId: "line-1", roomName: "Living room", specification: "Painting",
        unit: "sqft", rate: 100_000, quantity: 1, included: true, amount: 100_000 }],
      subtotal: 100_000, gst: 0, total: 100_000, approvalRequired: false,
      assignedManagerId: null, assignedDesignerId: null, reviews: [], notifications: [],
      createdAt: new Date(NOW), updatedAt: new Date(NOW)
    });
    const pdfBytes = Buffer.from("%PDF-1.7\nSales initiation test\n%%EOF");
    const storage: EstimateClientReviewStorage = {
      async savePdfSnapshot({ bytes, filename }) {
        return { storageReference: "synthetic-sales.pdf", filename, mimeType: "application/pdf",
          byteSize: bytes.byteLength, sha256: sha256Hex(bytes) };
      },
      async saveProof() { throw new Error("No proof upload during publication."); },
      async read() { return pdfBytes; },
      async deleteQuietly() {}
    };
    const reviews = createEstimateClientReviewService({ storage });
    const audit = createAuditService(createMongoRepository());
    const delivery = createEstimateDeliveryService({
      reviews, storage, mailer: { deliveryKind: "disabled" },
      portalUrl: "https://client.example.test", audit, now: clock
    });
    const publication = createEstimatePublicationService({
      pdf: { async generate() { return { bytes: pdfBytes, filename: "estimate.pdf" }; } },
      storage, reviews, audit, deliverInitial: delivery.deliverInitial, now: clock
    });
    const published = await publication.publishEstimateToClient({
      estimateId: "sales-initiated-estimate", leadId: created.body.data.lead.id,
      actorId: "mongo-estimator", expectedEstimateVersion: 1, expectedStatus: "draft"
    });
    expect(await EstimateClientReviewRoundModel.findById(published.clientReview.id).lean())
      .toMatchObject({ assignedAdminId: "mongo-admin", status: "pending", deliveryStatus: "disabled" });
    const manager = { id: "mongo-admin", name: "Manager", email: "mongo-admin@admin-project.test", role: "admin" as const };
    await expect(reviews.list(manager, {}, { limit: 20, offset: 0 }))
      .resolves.toMatchObject({ total: 1, items: [expect.objectContaining({ id: published.clientReview.id })] });
    await expect(reviews.list({ ...manager, id: "mongo-other-admin" }, {}, { limit: 20, offset: 0 }))
      .resolves.toMatchObject({ total: 0, items: [] });
    await expect(reviews.requireDecisionScope(manager, published.clientReview.id)).resolves.toBeUndefined();
    await expect(reviews.requireDecisionScope({ ...manager, id: "mongo-other-admin" }, published.clientReview.id))
      .rejects.toMatchObject({ status: 404 });
  });

  it("reads the joined Admin summary inside an explicit Mongo transaction", async () => {
    await Promise.all([
      insertUser("mongo-admin", "admin"),
      insertUser("mongo-estimator", "estimator_sales")
    ]);
    const repository = createMongoRepository();
    const created = await request(createApp({ repository, auth, clock }))
      .post("/api/v1/admin/projects")
      .set("Authorization", bearer("mongo-admin", "admin"))
      .send(input)
      .expect(201);
    const admin = await repository.findUserById("mongo-admin");
    if (!admin) throw new Error("Expected the Admin fixture to exist.");

    const summary = await repository.runInTransaction((transaction) =>
      transaction.findAdminProject(admin, created.body.data.id)
    );

    expect(summary).toMatchObject({
      id: created.body.data.id,
      estimator: { id: "mongo-estimator" },
      lead: { id: created.body.data.lead.id }
    });
  });

  it("returns the same approved Estimate lineage for Lead-only and direct-only Mongo projects", async () => {
    await Promise.all([
      insertUser("mongo-super-admin", "super_admin"),
      insertUser("mongo-estimator", "estimator_sales")
    ]);
    await Promise.all([
      insertAdminProject("mongo-legacy-project", "Mongo Legacy Project"),
      insertAdminProject("mongo-direct-project", "Mongo Direct Project")
    ]);
    await insertAdminLead("mongo-legacy-lead", "mongo-legacy-project");
    await Promise.all([
      insertApprovedEstimate({
        id: "mongo-legacy-estimate",
        leadId: "mongo-legacy-lead",
        projectId: null,
        version: 5,
        subtotal: 300_000,
        gst: 54_000,
        total: 354_000,
        clientDecisionAt: "2026-08-26T09:00:00.000Z"
      }),
      insertApprovedEstimate({
        id: "mongo-direct-estimate",
        leadId: "mongo-unmigrated-lead",
        projectId: "mongo-direct-project",
        version: 8,
        subtotal: 500_000,
        gst: 90_000,
        total: 590_000,
        clientDecisionAt: "2026-08-25T09:00:00.000Z"
      })
    ]);
    await insertApprovedReviewRound({
      id: "mongo-legacy-review",
      estimateId: "mongo-legacy-estimate",
      leadId: "mongo-legacy-lead",
      projectId: "mongo-legacy-project",
      estimateVersion: 4,
      decisionSource: "admin_proof",
      subtotal: 236_190,
      gst: 42_514,
      total: 278_704
    });
    const app = createApp({ repository: createMongoRepository(), auth, clock });

    const legacy = await request(app)
      .get("/api/v1/admin/projects/mongo-legacy-project")
      .set("Authorization", bearer("mongo-super-admin", "super_admin"))
      .expect(200);
    expect(legacy.body.data.estimate).toMatchObject({
      id: "mongo-legacy-estimate",
      leadId: "mongo-legacy-lead",
      projectId: null,
      resolvedProjectId: "mongo-legacy-project",
      projectLinkSource: "lead",
      version: 5,
      subtotal: 300_000,
      gst: 54_000,
      total: 354_000,
      clientDecisionAt: "2026-08-26T09:00:00.000Z",
      clientDecisionSource: "admin_proof",
      clientReview: { id: "mongo-legacy-review", status: "approved" },
      approvedBaseline: {
        estimateVersion: 4,
        reviewRoundId: "mongo-legacy-review",
        subtotal: 236_190,
        gst: 42_514,
        total: 278_704,
        decisionAt: NOW,
        decisionSource: "admin_proof"
      }
    });

    const direct = await request(app)
      .get("/api/v1/admin/projects/mongo-direct-project")
      .set("Authorization", bearer("mongo-super-admin", "super_admin"))
      .expect(200);
    expect(direct.body.data).toMatchObject({
      lead: null,
      estimate: {
        id: "mongo-direct-estimate",
        leadId: "mongo-unmigrated-lead",
        projectId: "mongo-direct-project",
        resolvedProjectId: "mongo-direct-project",
        projectLinkSource: "estimate",
        version: 8,
        subtotal: 500_000,
        gst: 90_000,
        total: 590_000,
        clientDecisionAt: "2026-08-25T09:00:00.000Z",
        clientDecisionSource: null,
        approvedBaseline: {
          estimateVersion: 7,
          reviewRoundId: null,
          subtotal: 500_000,
          gst: 90_000,
          total: 590_000,
          decisionAt: "2026-08-25T09:00:00.000Z",
          decisionSource: null
        }
      }
    });
  });

  it("rejects a Mongo Estimate whose direct project and foreign Lead project conflict", async () => {
    await Promise.all([
      insertUser("mongo-super-admin", "super_admin"),
      insertUser("mongo-estimator", "estimator_sales")
    ]);
    await Promise.all([
      insertAdminProject("mongo-lead-project", "Mongo Lead Project"),
      insertAdminProject("mongo-direct-project", "Mongo Direct Project")
    ]);
    await insertAdminLead("mongo-conflict-lead", "mongo-lead-project");
    await insertApprovedEstimate({
      id: "mongo-conflict-estimate",
      leadId: "mongo-conflict-lead",
      projectId: "mongo-direct-project",
      version: 3,
      subtotal: 100_000,
      gst: 18_000,
      total: 118_000,
      clientDecisionAt: "2026-08-26T09:00:00.000Z"
    });
    const app = createApp({ repository: createMongoRepository(), auth, clock });

    const response = await request(app)
      .get("/api/v1/admin/projects/mongo-direct-project")
      .set("Authorization", bearer("mongo-super-admin", "super_admin"))
      .expect(409);
    expect(response.body).toEqual({
      error: {
        code: "FINANCE_ESTIMATE_PROJECT_LINK_CONFLICT",
        message: "An approved Estimate is linked to different projects through its Estimate and Lead."
      }
    });
  });

  it("rejects multiple approved review snapshots for the inferred approval version", async () => {
    await Promise.all([
      insertUser("mongo-super-admin", "super_admin"),
      insertUser("mongo-estimator", "estimator_sales")
    ]);
    await insertAdminProject("mongo-duplicate-baseline", "Duplicate Baseline");
    await insertAdminLead("mongo-duplicate-lead", "mongo-duplicate-baseline");
    await insertApprovedEstimate({
      id: "mongo-duplicate-estimate",
      leadId: "mongo-duplicate-lead",
      projectId: "mongo-duplicate-baseline",
      version: 5,
      subtotal: 100_000,
      gst: 18_000,
      total: 118_000,
      clientDecisionAt: "2026-08-26T09:00:00.000Z"
    });
    for (const sendGeneration of [1, 2]) {
      await insertApprovedReviewRound({
        id: `mongo-duplicate-review-${sendGeneration}`,
        estimateId: "mongo-duplicate-estimate",
        leadId: "mongo-duplicate-lead",
        projectId: "mongo-duplicate-baseline",
        estimateVersion: 4,
        decisionSource: "admin_proof",
        subtotal: 100_000,
        gst: 18_000,
        total: 118_000,
        sendGeneration
      });
    }
    const app = createApp({ repository: createMongoRepository(), auth, clock });

    const response = await request(app)
      .get("/api/v1/admin/projects/mongo-duplicate-baseline")
      .set("Authorization", bearer("mongo-super-admin", "super_admin"))
      .expect(409);
    expect(response.body.error).toEqual({
      code: "ESTIMATE_APPROVAL_BASELINE_CONFLICT",
      message: "The approved Estimate does not have exactly one matching approval snapshot."
    });
  });

  it.each((["admin", "estimator_sales"] as const).flatMap((actorRole) => ([
    ["createProject", 0],
    ["createProjectAccessGrant", 0],
    ["createLead", 0],
    ["appendAuditEvent", 1],
    ["appendAuditEvent", 2],
    ["appendAuditEvent", 3]
  ] as const).map(([method, auditFailureAt]) => [method, auditFailureAt, actorRole] as const)))("rolls back every Mongo write when %s failure point %s throws for %s", async (method, auditFailureAt, actorRole) => {
    await Promise.all([
      insertUser("mongo-admin", "admin"),
      insertUser("mongo-estimator", "estimator_sales")
    ]);
    const base = createMongoRepository();
    let auditCalls = 0;
    const repository = new Proxy(base, {
      get(target, property, receiver) {
        if (property !== "runInTransaction") return Reflect.get(target, property, receiver);
        return <T>(operation: (transaction: AppRepository) => Promise<T>) =>
          target.runInTransaction((transaction) => operation(new Proxy(transaction, {
            get(inner, key, innerReceiver) {
              if (key === method) {
                if (key !== "appendAuditEvent") {
                  return async () => { throw new Error(`injected ${String(key)} failure`); };
                }
                return async (...args: unknown[]) => {
                  auditCalls += 1;
                  if (auditCalls === auditFailureAt) throw new Error("injected audit failure");
                  return (inner.appendAuditEvent as (...values: unknown[]) => unknown)(...args);
                };
              }
              return Reflect.get(inner, key, innerReceiver);
            }
          })));
      }
    });
    const app = createApp({ repository, auth, clock });
    await request(app).post("/api/v1/admin/projects")
      .set("Authorization", bearer(actorRole === "admin" ? "mongo-admin" : "mongo-estimator", actorRole))
      .send({
        ...input, source: "Existing customer",
        ...(actorRole === "estimator_sales" ? { salesManagerId: "mongo-admin" } : {})
      }).expect(500);
    expect(await ProjectModel.countDocuments()).toBe(0);
    expect(await ProjectAccessGrantModel.countDocuments()).toBe(0);
    expect(await LeadModel.countDocuments()).toBe(0);
    expect(await AuditEventModel.countDocuments()).toBe(0);
  });
});

async function insertAdminProject(id: string, name: string) {
  await ProjectModel.create({
    _id: id,
    name,
    clientId: null,
    clientName: "Mongo Client",
    clientEmail: `${id}@client.test`,
    clientEmailNormalized: `${id}@client.test`,
    clientMobile: "9000000000",
    clientAddress: "Bengaluru",
    initiatingDesignerId: null,
    assignedEstimatorId: "mongo-estimator",
    assignedDesignerIds: [],
    managerId: null,
    status: "planning",
    location: "Bengaluru",
    plannedStartAt: new Date(NOW),
    plannedEndAt: new Date("2026-11-24T10:00:00.000Z"),
    actualStartAt: null,
    actualEndAt: null,
    createdAt: new Date(NOW),
    updatedAt: new Date(NOW)
  });
}

async function insertAdminLead(id: string, projectId: string) {
  await LeadModel.create({
    _id: id,
    projectId,
    ownerId: "mongo-estimator",
    clientName: "Mongo Client",
    clientEmail: `${projectId}@client.test`,
    clientMobile: "9000000000",
    projectName: projectId,
    location: "Bengaluru",
    propertyType: "villa",
    budgetMin: 200_000,
    budgetMax: 600_000,
    source: "legacy",
    stage: "won",
    nextAction: "Assign Designer",
    nextActionAt: new Date(NOW),
    builder: null,
    areaSqft: null,
    targetHandoverAt: null,
    notes: null,
    latestActivityAt: null,
    createdAt: new Date(NOW),
    updatedAt: new Date(NOW)
  });
}

async function insertApprovedEstimate(input: {
  id: string;
  leadId: string;
  projectId: string | null;
  version: number;
  subtotal: number;
  gst: number;
  total: number;
  clientDecisionAt: string;
}) {
  await EstimateModel.create({
    _id: input.id,
    leadId: input.leadId,
    ownerId: "mongo-estimator",
    version: input.version,
    status: "client_approved",
    propertyType: "villa",
    rooms: [],
    scopes: [],
    lineItems: [],
    subtotal: input.subtotal,
    gst: input.gst,
    total: input.total,
    approvalRequired: false,
    projectId: input.projectId,
    reviews: [{
      actorId: "mongo-super-admin",
      action: "client_approved",
      note: "Approved",
      occurredAt: new Date(input.clientDecisionAt)
    }],
    designPlanStatus: "pending_assignment",
    designPlanVersion: 0,
    clientDecisionAt: new Date(input.clientDecisionAt),
    createdAt: new Date("2026-08-20T10:00:00.000Z"),
    updatedAt: new Date(input.clientDecisionAt)
  });
}

async function insertApprovedReviewRound(input: {
  id: string;
  estimateId: string;
  leadId: string;
  projectId: string;
  estimateVersion: number;
  decisionSource: "client_portal" | "admin_proof";
  subtotal: number;
  gst: number;
  total: number;
  sendGeneration?: number;
  phase?: "pre" | "post";
}) {
  const sendGeneration = input.sendGeneration ?? 1;
  await EstimateClientReviewRoundModel.create({
    _id: input.id,
    estimateId: input.estimateId,
    leadId: input.leadId,
    projectId: input.projectId,
    estimateVersion: input.estimateVersion,
    phase: input.phase,
    sendGeneration,
    dedupeKey: String(sendGeneration).padStart(64, "a"),
    recipientEmail: "mongo-client@example.test",
    recipientEmailNormalized: "mongo-client@example.test",
    estimateSnapshot: {
      clientName: "Mongo Client",
      projectName: input.projectId,
      location: "Bengaluru",
      propertyType: "villa",
      lineItems: [],
      subtotal: input.subtotal,
      gst: input.gst,
      total: input.total
    },
    pdfFilename: "approved-estimate.pdf",
    pdfMimeType: "application/pdf",
    pdfByteSize: 100,
    pdfSha256: "b".repeat(64),
    pdfStorageReference: "review/approved-estimate.pdf",
    deliveryStatus: "sent",
    deliveryAttemptGeneration: 1,
    deliveryAttemptCount: 1,
    deliveryAttemptedAt: new Date(NOW),
    deliveredAt: new Date(NOW),
    assignedAdminId: "mongo-super-admin",
    status: "approved",
    decision: "approve",
    decisionSource: input.decisionSource,
    decisionNote: "Approved with recorded proof.",
    decidedById: "mongo-super-admin",
    decidedAt: new Date(NOW),
    version: 2,
    createdAt: new Date(NOW),
    updatedAt: new Date(NOW)
  });
}

describe("initial approval assignment summary parity", () => {
  it("keeps separate approval milestones and assignment eligibility aligned in Mongo and memory across unequal projects", async () => {
    await Promise.all([insertUser("mongo-super-admin", "super_admin"), insertUser("mongo-estimator", "estimator_sales")]);
    const mongo = createMongoRepository();
    const actor = (await mongo.findUserById("mongo-super-admin"))!;
    const seed = withProjectInitiationDefault(demoSeedData);
    seed.users = [actor]; seed.projects = []; seed.leads = []; seed.estimateSummaries = [];
    seed.projectAccessGrants = []; seed.estimateReviewRounds = [];
    for (const [key, subtotal] of [["a", 100], ["b", 700]] as const) {
      const projectId = `approval-project-${key}`, leadId = `approval-lead-${key}`;
      const estimateId = `approval-estimate-${key}`, reviewRoundId = `approval-round-${key}`;
      await insertAdminProject(projectId, `Approval ${key}`);
      await insertAdminLead(leadId, projectId);
      await ProjectModel.collection.updateOne({ _id: projectId }, { $set: { estimationWorkflowVersion: 3, estimateRequirementsVersion: 0 } });
      await insertApprovedEstimate({ id: estimateId, leadId, projectId, version: 7, subtotal: 999, gst: 180, total: 1179, clientDecisionAt: NOW });
      const lifecycle = { ...newQuotationLifecycle(), phase: "post" as const,
        preApproval: { reviewRoundId, estimateVersion: 4, approvedAt: NOW } };
      await EstimateModel.collection.updateOne({ _id: estimateId }, { $set: { estimation: lifecycle } });
      await insertApprovedReviewRound({ id: reviewRoundId, estimateId, leadId, projectId,
        estimateVersion: 4, phase: "pre", sendGeneration: key === "a" ? 1 : 2, decisionSource: "client_portal", subtotal, gst: subtotal * 0.18, total: subtotal * 1.18 });
      seed.projects.push((await mongo.findProjectById(projectId))!);
      seed.leads.push((await mongo.findLeadById(leadId))!);
      const estimate: EstimateSummaryRecord = {
        id: estimateId, leadId, projectId, version: 7, status: "client_approved", estimation: lifecycle,
        subtotal: 999, gst: 180, total: 1179, clientDecisionAt: NOW, clientDecisionSource: "client_portal",
        approvedBaseline: { reviewRoundId, estimateVersion: 4, subtotal, gst: subtotal * 0.18, total: subtotal * 1.18, decisionAt: NOW, decisionSource: "client_portal" },
        clientReview: null, assignedAdminId: null, designPlanStatus: "pending_assignment",
        designPlanVersion: 0, designPlanDesignerId: null, createdAt: NOW, updatedAt: NOW
      };
      seed.estimateSummaries.push(estimate);
      seed.estimateReviewRounds.push({ id: reviewRoundId, estimateId, projectId, estimateVersion: 4,
        phase: "pre", status: "approved", decision: "approve", decidedById: "mongo-super-admin",
        decidedAt: NOW, decisionSource: "client_portal", lineItems: [] });
    }
    const fields = (estimate: NonNullable<Awaited<ReturnType<typeof mongo.findAdminProject>>>["estimate"]) => ({
      status: estimate?.status, initialEstimateApproval: estimate?.initialEstimateApproval,
      canAssignDesigner: estimate?.canAssignDesigner, designerAssignmentBlockedReason: estimate?.designerAssignmentBlockedReason,
      approvedBaseline: estimate?.approvedBaseline
    });
    const memory = createMemoryRepository(seed);
    for (const project of seed.projects) {
      const actual = (await mongo.findAdminProject(actor, project.id))!;
      expect(fields(actual.estimate)).toEqual(fields((await memory.findAdminProject(actor, project.id))!.estimate));
      expect(actual.estimate).toMatchObject({ status: "draft", canAssignDesigner: true, designerAssignmentBlockedReason: null });
    }
    const actualPage = await mongo.pageAdminProjects(actor, { offset: 0, limit: 20, sort: "name_asc" });
    expect(actualPage.items.map(project => fields(project.estimate)))
      .toEqual((await memory.pageAdminProjects(actor, { offset: 0, limit: 20, sort: "name_asc" })).items.map(project => fields(project.estimate)));
    expect(actualPage.items.map(project => project.estimate?.approvedBaseline?.total)).toEqual([118, 826]);

    // Corrupt only the synthetic immutable source to prove that a foreign round cannot unlock assignment.
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "approval-round-a" }, { $set: { projectId: "approval-project-b" } });
    seed.estimateReviewRounds[0]!.projectId = "approval-project-b";
    const invalidMemory = createMemoryRepository(seed);
    const invalid = (await mongo.findAdminProject(actor, "approval-project-a"))!;
    expect(invalid.estimate).toMatchObject({ initialEstimateApproval: null, canAssignDesigner: false,
      designerAssignmentBlockedReason: "The initial Client approval could not be verified." });
    expect(fields(invalid.estimate)).toEqual(fields((await invalidMemory.findAdminProject(actor, "approval-project-a"))!.estimate));
    expect((await mongo.findAdminProject(actor, "approval-project-b"))!.estimate?.canAssignDesigner).toBe(true);
  });
});

it("preserves assignment eligibility after enabling v2 from an immutable legacy approval without phase", async () => {
  await Promise.all([insertUser("mongo-super-admin", "super_admin"), insertUser("mongo-estimator", "estimator_sales")]);
  const projectId = "legacy-enabled-project", leadId = "legacy-enabled-lead", estimateId = "legacy-enabled-estimate";
  await insertAdminProject(projectId, "Legacy approval");
  await insertAdminLead(leadId, projectId);
  await insertApprovedEstimate({ id: estimateId, leadId, projectId, version: 2, subtotal: 1000, gst: 180, total: 1180, clientDecisionAt: NOW });
  await insertApprovedReviewRound({ id: "legacy-enabled-round", estimateId, leadId, projectId,
    estimateVersion: 1, decisionSource: "client_portal", subtotal: 1000, gst: 180, total: 1180 });
  const line = { id: "legacy-stable-line", source: "legacy", catalogueId: "legacy-item", roomName: "Bedroom 1",
    specification: "Wardrobe", unit: "sqft", rate: 100, quantity: 10, included: true, amount: 1000, amountPaise: 100000 };
  await EstimateModel.collection.updateOne({ _id: estimateId }, { $set: { lineItems: [line] } });
  await EstimateClientReviewRoundModel.collection.updateOne({ _id: "legacy-enabled-round" }, { $set: { "estimateSnapshot.lineItems": [line] } });
  const mongo = createMongoRepository();
  const superAdmin = (await mongo.findUserById("mongo-super-admin"))!;
  const sales = (await mongo.findUserById("mongo-estimator"))!;
  const collaboration = createEstimateCollaborationService(createAuditService(mongo));
  const enabled = await collaboration.enable(sales, estimateId, 2);
  expect(enabled).toMatchObject({ estimation: { workflowVersion: 2, phase: "post", preApproval: { reviewRoundId: "legacy-enabled-round", estimateVersion: 1 } } });
  const historicalRound = await EstimateClientReviewRoundModel.findById("legacy-enabled-round").lean();
  expect(historicalRound).not.toHaveProperty("phase");
  expect((await mongo.findAdminProject(superAdmin, projectId))?.estimate).toMatchObject({
    status: "draft", initialEstimateApproval: { reviewRoundId: "legacy-enabled-round", estimateVersion: 1, approvedAt: NOW },
    canAssignDesigner: true, designerAssignmentBlockedReason: null
  });
});


it("preserves archived estimator and designer contact in historical project summaries", async () => {
  await Promise.all([insertUser("mongo-super-admin", "super_admin"), insertUser("mongo-estimator", "estimator_sales")]);
  await UserModel.create({ _id: "historical-designer", name: "Historical designer", email: "deleted-user:designer", emailNormalized: "deleted-user:designer",
    archivedEmail: "designer-history@example.test", archivedEmailNormalized: "designer-history@example.test", passwordHash: "unused",
    role: "designer", active: false, deletedAt: new Date(NOW), accountKind: "standard", version: 3 });
  await UserModel.updateOne({ _id: "mongo-estimator" }, { $set: { email: "deleted-user:estimator", emailNormalized: "deleted-user:estimator",
    archivedEmail: "estimator-history@example.test", archivedEmailNormalized: "estimator-history@example.test", active: false, deletedAt: new Date(NOW) } });
  await insertAdminProject("archived-contact-project", "Historical contacts");
  await insertAdminLead("archived-contact-lead", "archived-contact-project");
  await insertApprovedEstimate({ id: "archived-contact-estimate", leadId: "archived-contact-lead", projectId: "archived-contact-project", version: 2,
    subtotal: 1000, gst: 180, total: 1180, clientDecisionAt: NOW });
  await EstimateModel.updateOne({ _id: "archived-contact-estimate" }, { $set: { designPlanDesignerId: "historical-designer" } });
  const repository = createMongoRepository();
  const actor = (await repository.findUserById("mongo-super-admin"))!;
  const project = await repository.findAdminProject(actor, "archived-contact-project");
  expect(project?.estimator).toMatchObject({ id: "mongo-estimator", email: "estimator-history@example.test" });
  expect(project?.estimate?.designPlanDesigner).toMatchObject({ id: "historical-designer", email: "designer-history@example.test" });
});
