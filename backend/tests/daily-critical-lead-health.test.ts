import { describe, expect, it } from "vitest";
import type { DailyCriticalTaskItem } from "../src/contracts/daily-critical-tasks.js";
import type { LeadHealth, LeadHealthBand } from "../src/contracts/lead-health.js";
import type { LeadRecord } from "../src/repositories/types.js";
import { createDailyCriticalTasksService } from "../src/services/daily-critical-tasks.service.js";
import { CHAT_NOW, chatLead, chatUser, createChatFixture } from "./helpers/project-chat.js";

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
// The fixture clock starts at CHAT_NOW (2026-09-16 15:30 Asia/Kolkata).
const START = Date.parse(CHAT_NOW);
const ago = (ms: number) => new Date(START - ms).toISOString();
const health = (band: LeadHealthBand, score: number, bandSince: string): LeadHealth => ({
  score, band, factors: { sla: 0, frequency: 0, interactionType: 0, progress: score }, bandSince, progressBasis: "default", calculatedAt: CHAT_NOW
});
/** An open lead whose own next action is far in the future, so only its health can raise an item. */
const lead = (id: string, ownerId: string, value: LeadHealth | null, overrides: Partial<LeadRecord> = {}): LeadRecord => ({
  ...chatLead(id, null as never, ownerId), projectId: null, projectName: `Home ${id}`, stage: "contacted",
  nextAction: "Call", nextActionAt: "2027-06-01T18:30:00.000Z", nextActionSource: "follow_up", health: value, ...overrides
});

const RED_A_SINCE = ago(14 * DAY - HOUR); // Red for 13 days 23 hours at the start
const RED_B_SINCE = ago(2 * DAY);

function fixture(extra: LeadRecord[] = []) {
  const f = createChatFixture(data => {
    data.seed.users.push(chatUser("sales-b", "estimator_sales"));
    data.seed.leads.push(
      lead("lead-a-red", "sales-a", health("red", 22, RED_A_SINCE)),
      lead("lead-b-red", "sales-b", health("red", 35, RED_B_SINCE), { projectId: "b" }),
      lead("lead-a-amber", "sales-a", health("amber", 55, ago(40 * DAY))),
      lead("lead-b-green", "sales-b", health("green", 90, ago(40 * DAY))),
      lead("lead-a-unscored", "sales-a", null),
      ...extra
    );
  });
  const digest = createDailyCriticalTasksService({ chatRepository: f.chatRepository, clock: f.clock });
  const items = async (userId: string) => (await digest.current(f.actor(userId))).items;
  const healthItems = async (userId: string) => (await items(userId)).filter(item => item.kind === "lead_health_red" || item.kind === "lead_health_red_14d");
  return { ...f, digest, items, healthItems };
}

describe("daily critical lead health", () => {
  it("shows a Super Admin every Red lead, oldest Red first, in the contract shape, and no Sales user that kind", async () => {
    const f = fixture();
    expect(await f.items("super")).toEqual([
      { kind: "lead_health_red", id: "lead-a-red", leadId: "lead-a-red", projectId: null, projectName: "Home lead-a-red",
        title: "Lead health is Red", score: 22, redSince: RED_A_SINCE },
      { kind: "lead_health_red", id: "lead-b-red", leadId: "lead-b-red", projectId: "b", projectName: "Home lead-b-red",
        title: "Lead health is Red", score: 35, redSince: RED_B_SINCE }
    ] satisfies DailyCriticalTaskItem[]);
    expect(await f.items("sales-a")).toEqual([]);
    expect(await f.items("sales-b")).toEqual([]);
    f.advance(60 * DAY);
    for (const id of ["sales-a", "sales-b"])
      expect((await f.items(id)).some(item => item.kind === "lead_health_red"), id).toBe(false);
    expect((await f.items("super")).some(item => item.kind === "lead_health_red_14d")).toBe(false);
    expect((await f.healthItems("super")).map(item => item.id)).toEqual(["lead-a-red", "lead-b-red"]);
  });

  it("asks only the owner to decide, and only from exactly 14 days Red", async () => {
    const f = fixture();
    f.advance(HOUR - 1); // one millisecond short of 14 days
    expect(await f.items("sales-a")).toEqual([]);
    f.advance(1);
    expect(await f.items("sales-a")).toEqual([
      { kind: "lead_health_red_14d", id: "lead-a-red", leadId: "lead-a-red", projectId: null, projectName: "Home lead-a-red",
        title: "Move to Nurture or Lost", score: 22, redSince: RED_A_SINCE }
    ] satisfies DailyCriticalTaskItem[]);
    expect(await f.items("sales-b")).toEqual([]);
    f.advance(12 * DAY - HOUR - 1); // one millisecond before lead-b-red reaches 14 days
    expect(await f.items("sales-b")).toEqual([]);
    f.advance(1);
    expect(await f.items("sales-b")).toEqual([
      { kind: "lead_health_red_14d", id: "lead-b-red", leadId: "lead-b-red", projectId: "b", projectName: "Home lead-b-red",
        title: "Move to Nurture or Lost", score: 35, redSince: RED_B_SINCE }
    ]);
    expect((await f.healthItems("sales-a")).map(item => item.id)).toEqual(["lead-a-red"]);
  });

  it("raises nothing for Amber, Green or unscored leads however long they have been in their band", async () => {
    const f = createChatFixture(data => {
      data.seed.users.push(chatUser("sales-b", "estimator_sales"));
      data.seed.leads.push(
        lead("amber", "sales-a", health("amber", 40, ago(100 * DAY))),
        lead("green", "sales-b", health("green", 70, ago(100 * DAY))),
        lead("unscored", "sales-a", null)
      );
    });
    const digest = createDailyCriticalTasksService({ chatRepository: f.chatRepository, clock: f.clock });
    for (const id of ["super", "sales-a", "sales-b"]) expect((await digest.current(f.actor(id))).items, id).toEqual([]);
  });

  it("ignores a stale Red health on a Won, Lost or Nurture lead for everyone", async () => {
    const stale = health("red", 5, ago(90 * DAY));
    const f = fixture([
      lead("lead-won", "sales-a", stale, { stage: "won" }),
      lead("lead-lost", "sales-a", stale, { stage: "lost" }),
      lead("lead-nurture", "sales-b", stale, { stage: "nurture" })
    ]);
    f.advance(30 * DAY);
    expect((await f.healthItems("super")).map(item => item.id)).toEqual(["lead-a-red", "lead-b-red"]);
    expect((await f.healthItems("sales-a")).map(item => item.id)).toEqual(["lead-a-red"]);
    expect((await f.healthItems("sales-b")).map(item => item.id)).toEqual(["lead-b-red"]);
  });

  it("gives neither kind to other roles and rejects Clients", async () => {
    const f = fixture();
    f.advance(30 * DAY);
    for (const id of ["designer-a", "admin-a", "admin-b", "manager-a", "head", "procurement", "site-a", "electric-a"])
      expect(await f.healthItems(id), id).toEqual([]);
    await expect(f.digest.current(f.actor("client-a"))).rejects.toMatchObject({ status: 403 });
  });

  it("orders health items with an overdue next action on the same lead deterministically", async () => {
    // Overdue from 15 Sep 00:00 IST, escalated to the Super Admin from 17 Sep 00:00 IST.
    const overdue = { nextActionAt: new Date("2026-09-14T00:00:00+05:30").toISOString() };
    const f = fixture([
      lead("lead-a-both", "sales-a", health("red", 10, ago(20 * DAY)), overdue),
      // Turned Red at the very instant its next action fell due: the kind breaks the tie.
      lead("lead-a-tie", "sales-a", health("red", 12, overdue.nextActionAt), overdue)
    ]);
    f.advance(14 * DAY);
    const key = (item: DailyCriticalTaskItem) => `${item.kind}:${item.id}`;
    const expectedSales = [
      "lead_health_red_14d:lead-a-both", // Red since 27 Aug
      "lead_health_red_14d:lead-a-red", // Red since 2 Sep
      "lead_health_red_14d:lead-a-tie", "lead_next_action:lead-a-tie", // both 13 Sep 18:30Z
      "lead_next_action:lead-a-both"
    ];
    // lead-a-both and lead-a-tie share a due instant for the next action; the lead ID orders them.
    const sales = (await f.items("sales-a")).map(key);
    expect(sales).toEqual([expectedSales[0], expectedSales[1], "lead_next_action:lead-a-both", expectedSales[2], expectedSales[3]]);
    expect((await f.items("sales-a")).map(key)).toEqual(sales);
    expect(new Set(sales).size).toBe(sales.length);
    const admin = (await f.items("super")).map(key);
    expect(admin).toEqual([
      "lead_health_red:lead-a-both", "lead_health_red:lead-a-red",
      "lead_next_action:lead-a-both", "lead_health_red:lead-a-tie", "lead_next_action:lead-a-tie",
      "lead_health_red:lead-b-red"
    ]);
    expect(new Set(admin).size).toBe(admin.length);
  });

  it("carries health items through the scheduled 17:00 delivery, signal and acknowledgment", async () => {
    const f = fixture();
    expect(await f.digest.get(f.actor("sales-a"))).toBeNull();
    expect(await f.digest.get(f.actor("super"))).toBeNull();
    f.advance(1.5 * HOUR); // 17:00 IST; lead-a-red is now Red for more than 14 days
    await f.digest.tick();
    const sales = await f.digest.get(f.actor("sales-a"));
    expect(sales).toMatchObject({ localDate: "2026-09-16", acknowledgedAt: null });
    expect(sales!.items.map(item => `${item.kind}:${item.id}`)).toEqual(["lead_health_red_14d:lead-a-red"]);
    const admin = await f.digest.get(f.actor("super"));
    expect(admin!.items.map(item => `${item.kind}:${item.id}`)).toEqual(["lead_health_red:lead-a-red", "lead_health_red:lead-b-red"]);
    for (const id of ["sales-a", "super"]) {
      expect(await f.digest.signal(f.actor(id)), id).toBe("2026-09-16");
      await f.digest.acknowledge(f.actor(id), "2026-09-16");
      expect(await f.digest.signal(f.actor(id)), id).toBeNull();
    }
    // Acknowledging the delivery does not hide still-current work from the live review.
    expect((await f.healthItems("sales-a")).map(item => item.id)).toEqual(["lead-a-red"]);
  });
});
