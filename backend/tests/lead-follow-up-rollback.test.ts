import jwt from "jsonwebtoken";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

const FIXED = "00000000-0000-4000-8000-000000000001";
vi.mock("node:crypto", async (original) => {
  const actual = await original<typeof import("node:crypto")>();
  return { ...actual, randomUUID: () => (globalThis as { __fixedLeadUuid?: string }).__fixedLeadUuid ?? actual.randomUUID() };
});

import { createApp } from "../src/app.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { demoSeedData } from "../src/seed/data.js";
import { developmentDemoAuthentication } from "./helpers/development-demo-authentication.js";

const SECRET = "lead-follow-up-rollback-secret-with-enough-entropy";
const SALES = "user-estimator-sales";

describe("lead follow-up atomicity", () => {
  it("leaves no activity, stage change, transition or audit row when a later write fails", async () => {
    const seed = structuredClone(demoSeedData);
    const template = seed.leads[0]!;
    seed.leads = [{ ...template, id: "lead-rollback", ownerId: SALES, projectId: null, stage: "contacted", nextAction: "Call",
      nextActionAt: "2026-12-10T18:30:00.000Z", latestActivityAt: null, updatedAt: "2026-12-01T06:30:00.000Z" }];
    seed.leadActivities = [];
    // The stage transition is written after the activity and the lead update; its id will collide.
    seed.leadStageTransitions = [{ id: `lead-stage-${FIXED}`, leadId: "another-lead", fromStage: null, toStage: "new_lead",
      occurredAt: "2026-12-01T06:30:00.000Z", actorId: SALES, source: "initiation", activityId: null, createdAt: "2026-12-01T06:30:00.000Z" }];
    seed.auditEvents = [];
    const repository = createMemoryRepository(seed);
    const app = createApp({ repository, auth: { jwtSecret: SECRET, jwtExpiresInSeconds: 900 }, clock: () => new Date("2026-12-16T06:30:00.000Z"),
      developmentDemoAuthorization: developmentDemoAuthentication() });
    const before = await repository.findLeadById("lead-rollback");

    (globalThis as { __fixedLeadUuid?: string }).__fixedLeadUuid = FIXED;
    let response;
    try {
      response = await request(app).post("/api/v1/leads/lead-rollback/activities")
        .set("Authorization", `Bearer ${jwt.sign({ id: SALES, role: "estimator_sales" }, SECRET, { expiresIn: 900 })}`)
        .send({ type: "call", outcome: "reached", expectedStage: "contacted", stage: "site_visit", nextActionType: "site_visit", nextActionDate: "2026-12-18" });
    } finally {
      delete (globalThis as { __fixedLeadUuid?: string }).__fixedLeadUuid;
    }

    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(await repository.findLeadById("lead-rollback")).toEqual(before);
    expect(await repository.listLeadActivities("lead-rollback")).toEqual([]);
    expect(await repository.listLeadStageTransitions("lead-rollback")).toEqual([]);
    expect((await repository.pageAuditEvents({}, { limit: 50, offset: 0 })).items).toEqual([]);
  });
});
