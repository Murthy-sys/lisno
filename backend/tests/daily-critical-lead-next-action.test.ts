import { afterEach, describe, expect, it, vi } from "vitest";
import type { DailyCriticalTaskItem } from "../src/contracts/daily-critical-tasks.js";
import { LeadModel } from "../src/models/Lead.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createMongoRepository } from "../src/repositories/mongo.js";
import type { LeadRecord } from "../src/repositories/types.js";
import { createDailyCriticalTasksService } from "../src/services/daily-critical-tasks.service.js";
import { chatFixtureData, chatLead, chatUser, createChatFixture } from "./helpers/project-chat.js";

const HOUR = 60 * 60_000;
/** The instant an Asia/Kolkata calendar date begins, as the follow-up write stores it. */
const indiaDay = (date: string) => new Date(`${date}T00:00:00+05:30`).toISOString();
const lead = (id: string, ownerId: string, dueDate: string, overrides: Partial<LeadRecord> = {}): LeadRecord => ({
  ...chatLead(id, null as never, ownerId), projectId: null, projectName: `Home ${id}`, stage: "contacted",
  nextAction: "Call", nextActionAt: indiaDay(dueDate), nextActionSource: "follow_up", ...overrides
});

// The fixture clock starts at 2026-09-16 15:30 Asia/Kolkata.
function fixture(extra: LeadRecord[] = []) {
  const f = createChatFixture(data => {
    data.seed.users.push(chatUser("sales-b", "estimator_sales"));
    data.seed.leads.push(
      // Due 14 Sep: overdue from 15 Sep 00:00 IST, escalated from 17 Sep 00:00 IST.
      lead("lead-a-overdue", "sales-a", "2026-09-14", { nextAction: "Site visit", nextActionSource: "initiation" }),
      // Due today: not overdue until 17 Sep 00:00 IST.
      lead("lead-a-today", "sales-a", "2026-09-16", { nextAction: "WhatsApp" }),
      // Due 15 Sep: overdue from 16 Sep 00:00 IST, escalated from 18 Sep 00:00 IST. Linked to a project.
      lead("lead-b-overdue", "sales-b", "2026-09-15", { projectId: "b", nextAction: "Send estimate" }),
      ...extra
    );
  });
  const digest = createDailyCriticalTasksService({ chatRepository: f.chatRepository, clock: f.clock });
  const leadItems = async (userId: string) => (await digest.current(f.actor(userId))).items.filter(item => item.kind === "lead_next_action");
  return { ...f, digest, leadItems };
}

describe("daily critical lead next actions", () => {
  it("shows each Sales user only their own overdue lead, in the contract shape", async () => {
    const f = fixture();
    expect((await f.digest.current(f.actor("sales-a"))).items).toEqual([
      { kind: "lead_next_action", id: "lead-a-overdue", leadId: "lead-a-overdue", projectId: null,
        projectName: "Home lead-a-overdue", title: "Site visit", dueAt: "2026-09-13T18:30:00.000Z" }
    ] satisfies DailyCriticalTaskItem[]);
    expect(await f.leadItems("sales-b")).toEqual([
      { kind: "lead_next_action", id: "lead-b-overdue", leadId: "lead-b-overdue", projectId: "b",
        projectName: "Home lead-b-overdue", title: "Send estimate", dueAt: "2026-09-14T18:30:00.000Z" }
    ]);
  });

  it("lists a lead only from the Asia/Kolkata day after its next-action date", async () => {
    const f = fixture();
    f.advance(8.5 * HOUR - 1); // 16 Sep 23:59:59.999 IST
    expect((await f.leadItems("sales-a")).map(item => item.id)).toEqual(["lead-a-overdue"]);
    f.advance(1); // 17 Sep 00:00 IST
    expect((await f.leadItems("sales-a")).map(item => item.id)).toEqual(["lead-a-overdue", "lead-a-today"]);
  });

  it("shows a Super Admin every owner's lead only once it has been overdue for 48 hours", async () => {
    const f = fixture();
    expect(await f.leadItems("super")).toEqual([]);
    f.advance(8.5 * HOUR - 1); // one millisecond before lead-a-overdue escalates
    expect(await f.leadItems("super")).toEqual([]);
    f.advance(1);
    expect(await f.leadItems("super")).toEqual([
      { kind: "lead_next_action", id: "lead-a-overdue", leadId: "lead-a-overdue", projectId: null,
        projectName: "Home lead-a-overdue", title: "Site visit", dueAt: "2026-09-13T18:30:00.000Z" }
    ]);
    f.advance(24 * HOUR - 1); // one millisecond before lead-b-overdue escalates
    expect((await f.leadItems("super")).map(item => item.id)).toEqual(["lead-a-overdue"]);
    f.advance(1);
    expect((await f.leadItems("super")).map(item => item.id)).toEqual(["lead-a-overdue", "lead-b-overdue"]);
    // The owners keep seeing only their own leads after escalation.
    expect((await f.leadItems("sales-b")).map(item => item.id)).toEqual(["lead-b-overdue"]);
    expect((await f.leadItems("sales-a")).map(item => item.id)).toEqual(["lead-a-overdue", "lead-a-today"]);
  });

  it("never lists won, lost, workflow-sourced or source-less leads for anyone", async () => {
    const f = fixture([
      lead("lead-won", "sales-a", "2026-09-01", { stage: "won" }),
      lead("lead-lost", "sales-a", "2026-09-01", { stage: "lost" }),
      lead("lead-workflow", "sales-a", "2026-09-01", { stage: "estimate_sent", nextActionSource: "workflow" }),
      lead("lead-null-source", "sales-a", "2026-09-01", { nextActionSource: null }),
      (({ nextActionSource: _omitted, ...legacy }) => legacy)(lead("lead-legacy", "sales-a", "2026-09-01"))
    ]);
    f.advance(30 * 24 * HOUR);
    expect((await f.leadItems("sales-a")).map(item => item.id)).toEqual(["lead-a-overdue", "lead-a-today"]);
    expect((await f.leadItems("super")).map(item => item.id)).toEqual(["lead-a-overdue", "lead-b-overdue", "lead-a-today"]);
  });

  it("gives no lead items to other roles and rejects Clients", async () => {
    const f = fixture();
    f.advance(30 * 24 * HOUR);
    for (const id of ["designer-a", "admin-a", "manager-a", "head", "procurement", "site-a", "electric-a"])
      expect(await f.leadItems(id), id).toEqual([]);
    await expect(f.digest.current(f.actor("client-a"))).rejects.toMatchObject({ status: 403 });
  });

  it("includes lead items in the scheduled 17:00 delivery without changing its receipts", async () => {
    const f = fixture();
    expect(await f.digest.get(f.actor("sales-a"))).toBeNull();
    f.advance(1.5 * HOUR); // 17:00 IST
    const due = await f.digest.get(f.actor("sales-a"));
    expect(due).toMatchObject({ localDate: "2026-09-16", acknowledgedAt: null });
    expect(due!.items.map(item => item.id)).toEqual(["lead-a-overdue"]);
    expect(await f.digest.signal(f.actor("sales-a"))).toBe("2026-09-16");
    await f.digest.acknowledge(f.actor("sales-a"), "2026-09-16");
    expect(await f.digest.signal(f.actor("sales-a"))).toBeNull();
  });
});

describe("listOpenLeadsWithSalesNextAction", () => {
  afterEach(() => vi.restoreAllMocks());

  it("memory: returns open Sales-sourced leads regardless of date, optionally by owner, oldest due first", async () => {
    const { seed } = chatFixtureData();
    seed.leads.push(
      lead("later", "sales-a", "2026-12-01"),
      lead("earlier", "sales-b", "2026-01-01", { nextActionSource: "initiation" }),
      lead("won", "sales-a", "2026-01-01", { stage: "won" }),
      lead("lost", "sales-a", "2026-01-01", { stage: "lost" }),
      lead("workflow", "sales-a", "2026-01-01", { nextActionSource: "workflow" }),
      lead("no-source", "sales-a", "2026-01-01", { nextActionSource: null })
    );
    const repository = createMemoryRepository(seed);
    expect((await repository.listOpenLeadsWithSalesNextAction({})).map(row => row.id)).toEqual(["earlier", "later"]);
    expect((await repository.listOpenLeadsWithSalesNextAction({ ownerId: "sales-a" })).map(row => row.id)).toEqual(["later"]);
    expect((await repository.listOpenLeadsWithSalesNextAction({ ownerId: "nobody" }))).toEqual([]);
  });

  it("mongo: applies the same filter and order and reads inside the caller's session", async () => {
    const recorder: Record<string, ReturnType<typeof vi.fn>> = {};
    for (const method of ["select", "sort", "lean", "session"]) recorder[method] = vi.fn(() => recorder);
    recorder.exec = vi.fn().mockResolvedValue([{ _id: "lead-1", ownerId: "sales-a", projectId: null, clientName: "C", clientEmail: "c@x.test",
      clientMobile: "0", projectName: "Home", location: "L", propertyType: "villa", source: "test", stage: "contacted", nextAction: "Call",
      nextActionAt: new Date("2026-09-13T18:30:00.000Z"), nextActionSource: "follow_up",
      createdAt: new Date("2026-09-01T00:00:00.000Z"), updatedAt: new Date("2026-09-01T00:00:00.000Z") }]);
    const find = vi.spyOn(LeadModel, "find").mockReturnValue(recorder as never);
    const session = { id: "session" } as never;
    const rows = await createMongoRepository(session).listOpenLeadsWithSalesNextAction({ ownerId: "sales-a" });
    expect(find).toHaveBeenLastCalledWith({ ownerId: "sales-a", stage: { $nin: ["won", "lost"] }, nextActionSource: { $in: ["initiation", "follow_up"] } });
    expect(recorder.sort).toHaveBeenCalledWith({ nextActionAt: 1, _id: 1 });
    expect(recorder.session).toHaveBeenCalledWith(session);
    expect(rows).toMatchObject([{ id: "lead-1", ownerId: "sales-a", projectId: null, stage: "contacted", nextAction: "Call",
      nextActionAt: "2026-09-13T18:30:00.000Z", nextActionSource: "follow_up" }]);

    await createMongoRepository().listOpenLeadsWithSalesNextAction({});
    expect(find).toHaveBeenLastCalledWith({ stage: { $nin: ["won", "lost"] }, nextActionSource: { $in: ["initiation", "follow_up"] } });
    expect(recorder.session).toHaveBeenCalledTimes(1);
  });
});
