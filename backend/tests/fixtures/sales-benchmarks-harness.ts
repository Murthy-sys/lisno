import jwt from "jsonwebtoken";
import os from "node:os";
import request from "supertest";

import { createApp } from "../../src/app.js";
import type { HistoricalDeal } from "../../src/contracts/lead-health.js";
import type { Role } from "../../src/domain/roles.js";
import { createMemoryRepository } from "../../src/repositories/memory.js";
import type { AppRepository } from "../../src/repositories/types.js";
import { demoSeedData } from "../../src/seed/data.js";
import { createLocalStorage } from "../../src/storage/local-storage.js";

const JWT_SECRET = "sales-benchmarks-test-secret-with-enough-entropy";
export const USERS = {
  superAdmin: { id: "bench-super-admin", role: "super_admin" },
  otherSuperAdmin: { id: "bench-super-admin-2", role: "super_admin" },
  admin: { id: "bench-admin", role: "admin" },
  sales: { id: "bench-sales", role: "estimator_sales" },
  designer: { id: "bench-designer", role: "designer" },
  client: { id: "bench-client", role: "client" }
} as const satisfies Record<string, { id: string; role: Role }>;
export type UserKey = keyof typeof USERS;
/** 12:00 on 17 Dec 2026 in Asia/Kolkata. */
export const NOW = "2026-12-17T06:30:00.000Z";
export const TODAY = "2026-12-17";

export function setupSalesBenchmarks(options: { now?: string; repository?: (base: AppRepository) => AppRepository } = {}) {
  const seed = structuredClone(demoSeedData);
  const template = seed.users[0]!;
  seed.users = Object.values(USERS).map(({ id, role }) => ({
    ...template, id, name: `${id} user`, email: `${id}@bench.lisno.example`, emailNormalized: `${id}@bench.lisno.example`,
    role, active: true, accountKind: "standard" as const
  }));
  seed.leads = [];
  const base = createMemoryRepository(seed);
  let now = options.now ?? NOW;
  const app = createApp({
    repository: options.repository ? options.repository(base) : base,
    storage: createLocalStorage(os.tmpdir()), maxUploadBytes: 1024, clock: () => new Date(now),
    auth: { jwtSecret: JWT_SECRET, jwtExpiresInSeconds: 900 }
  });
  const token = (user: UserKey) =>
    `Bearer ${jwt.sign({ id: USERS[user].id, role: USERS[user].role }, JWT_SECRET, { expiresIn: 900 })}`;
  const as = (user: UserKey) => ({
    benchmarks: () => request(app).get("/api/v1/sales-benchmarks").set("Authorization", token(user)),
    list: () => request(app).get("/api/v1/historical-deals").set("Authorization", token(user)),
    create: (body: unknown) => request(app).post("/api/v1/historical-deals").set("Authorization", token(user)).send(body as object),
    update: (id: string, body: unknown) => request(app).patch(`/api/v1/historical-deals/${id}`).set("Authorization", token(user)).send(body as object),
    remove: (id: string) => request(app).delete(`/api/v1/historical-deals/${id}`).set("Authorization", token(user))
  });
  const audit = async () => (await base.listAuditEvents({})).filter((event) => event.entityType === "historical_deal");
  return { app, base, as, audit, setNow: (value: string) => { now = value; } };
}
export type SalesBenchmarksFixture = ReturnType<typeof setupSalesBenchmarks>;

let sequence = 0;
/** A stored past deal, written straight to the repository. */
export function storedDeal(input: Pick<HistoricalDeal, "outcome" | "stageDates" | "closedDate"> & Partial<HistoricalDeal>): HistoricalDeal {
  sequence += 1;
  return {
    id: `historical-deal-00000000-0000-4000-8000-${String(sequence).padStart(12, "0")}`,
    source: "Referral", budgetBand: null, propertyType: "3BHK", lostReason: null, dealValuePaise: null,
    enteredById: USERS.superAdmin.id, createdAt: NOW, updatedAt: NOW, ...input
  };
}

/** A closed lead with its recorded stage history, written straight to the repository. Each step is [stage, IST date]. */
export async function seedClosedLead(base: AppRepository, input: {
  id: string; stage: "won" | "lost"; source: string; budgetBand: string | null; lostReason?: string | null;
  projectId?: string | null; steps: ReadonlyArray<readonly [string, string]>;
}) {
  const at = (date: string) => new Date(`${date}T10:00:00+05:30`).toISOString();
  const createdAt = at(input.steps[0]![1]);
  await base.createLead({
    id: input.id, ownerId: USERS.sales.id, projectId: input.projectId ?? null, clientName: `${input.id} client`,
    clientEmail: `${input.id}@bench.lisno.example`, clientMobile: "+91 90000 00000", projectName: input.id, location: "Bengaluru",
    propertyType: "3BHK", budgetMin: null, budgetMax: null, source: input.source, budgetBand: input.budgetBand, stage: input.stage,
    lostReason: input.lostReason ?? null, nextAction: "Call", nextActionAt: null, builder: null, areaSqft: null, targetHandoverAt: null,
    notes: null, latestActivityAt: null, nativePlace: null, tentativeBudget: null, closureTentativeDate: null, category: null,
    languagesKnown: [], preferredLanguage: null, createdAt, updatedAt: at(input.steps.at(-1)![1])
  } as unknown as Parameters<AppRepository["createLead"]>[0]);
  let fromStage: string | null = null;
  for (const [index, [toStage, date]] of input.steps.entries()) {
    await base.appendLeadStageTransition({
      id: `${input.id}-transition-${index}`, leadId: input.id, fromStage, toStage, occurredAt: at(date), actorId: USERS.sales.id,
      source: index === 0 ? "initiation" : "follow_up", activityId: null, createdAt: at(date)
    } as Parameters<AppRepository["appendLeadStageTransition"]>[0]);
    fromStage = toStage;
  }
}
