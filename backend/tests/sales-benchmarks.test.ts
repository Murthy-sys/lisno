import { describe, expect, it } from "vitest";

import { hasPermission } from "../src/domain/authorization.js";
import { ROLE_CODES } from "../src/domain/roles.js";
import { HUMAN_JWT_OPERATIONS } from "../src/domain/route-operations.js";
import { openApiDocument } from "../src/openapi.js";
import { EXPECTED_SALES_BENCHMARK_OPERATIONS } from "./fixtures/sales-benchmarks-route-operations.js";
import { seedClosedLead, setupSalesBenchmarks, storedDeal, type SalesBenchmarksFixture, type UserKey } from "./fixtures/sales-benchmarks-harness.js";

const WON_PROJECT_ID = "bench-project-won";
const VALID_DEAL = { outcome: "won", source: "Referral", propertyType: "3BHK", stageDates: { new_lead: "2026-10-01" }, closedDate: "2026-10-20" };

/**
 * Five won and five lost deals of unequal durations: four entered past deals and one closed lead on each side.
 * Days per stage (a dash means the deal never entered the stage):
 *
 * | Deal | Outcome | Source   | Band      | new_lead | site_visit | estimate_sent | negotiation | Days to close | Value (rupees) |
 * | HW1  | won     | Referral | 20_30l    | 2        | 7          | -             | 10          | 19            | 2,500,000      |
 * | HW2  | won     | Referral | 20_30l    | 4        | 3          | -             | 4           | 11            | 1,500,000      |
 * | HW3  | won     | Website  | 30_50l    | 6        | 5          | -             | -           | 11            | 3,000,000      |
 * | HW4  | won     | Website  | 20_30l    | -        | 1          | -             | 20          | 21            | 1,000,001      |
 * | LW1  | won     | Referral | 20_30l    | 3        | 9          | -             | 6           | 18            | from Finance   |
 * | HL1  | lost    | Website  | 30_50l    | 4        | -          | 10            | -           |               | price_too_high |
 * | HL2  | lost    | Website  | none      | 7        | -          | 2             | -           |               | price_too_high |
 * | HL3  | lost    | Referral | 20_30l    | 1        | -          | 6             | -           |               | price_too_high |
 * | HL4  | lost    | Walk-in  | under_10l | 6        | 8          | -             | -           |               | chose_competitor |
 * | LL1  | lost    | Website  | 30_50l    | 2        | 4          | -             | -           |               | chose_competitor |
 */
const HW1 = storedDeal({ outcome: "won", source: "Referral", budgetBand: "20_30l", closedDate: "2026-10-20", dealValuePaise: 250_000_000,
  stageDates: { new_lead: "2026-10-01", site_visit: "2026-10-03", negotiation: "2026-10-10" } });
const HW2 = storedDeal({ outcome: "won", source: "Referral", budgetBand: "20_30l", closedDate: "2026-10-16", dealValuePaise: 150_000_000,
  stageDates: { new_lead: "2026-10-05", site_visit: "2026-10-09", negotiation: "2026-10-12" } });
const HW3 = storedDeal({ outcome: "won", source: "Website", budgetBand: "30_50l", closedDate: "2026-09-12", dealValuePaise: 300_000_000,
  stageDates: { new_lead: "2026-09-01", site_visit: "2026-09-07" } });
const HW4 = storedDeal({ outcome: "won", source: "Website", budgetBand: "20_30l", closedDate: "2026-11-22", dealValuePaise: 100_000_100,
  stageDates: { site_visit: "2026-11-01", negotiation: "2026-11-02" } });
const HL1 = storedDeal({ outcome: "lost", source: "Website", budgetBand: "30_50l", closedDate: "2026-08-15", lostReason: "price_too_high",
  stageDates: { new_lead: "2026-08-01", estimate_sent: "2026-08-05" } });
const HL2 = storedDeal({ outcome: "lost", source: "Website", budgetBand: null, closedDate: "2026-08-12", lostReason: "price_too_high",
  stageDates: { new_lead: "2026-08-03", estimate_sent: "2026-08-10" } });
const HL3 = storedDeal({ outcome: "lost", source: "Referral", budgetBand: "20_30l", closedDate: "2026-09-17", lostReason: "price_too_high",
  stageDates: { new_lead: "2026-09-10", estimate_sent: "2026-09-11" } });
const HL4 = storedDeal({ outcome: "lost", source: "Walk-in", budgetBand: "under_10l", closedDate: "2026-07-09", lostReason: "chose_competitor",
  stageDates: { new_lead: "2026-06-25", site_visit: "2026-07-01" } });

async function seedTenDeals(f: SalesBenchmarksFixture) {
  for (const deal of [HW1, HW2, HW3, HW4, HL1, HL2, HL3, HL4]) await f.base.createHistoricalDeal(deal);
  await seedClosedLead(f.base, { id: "bench-lead-won", stage: "won", source: "Referral", budgetBand: "20_30l", projectId: WON_PROJECT_ID,
    steps: [["new_lead", "2026-11-01"], ["site_visit", "2026-11-04"], ["negotiation", "2026-11-13"], ["won", "2026-11-19"]] });
  await seedClosedLead(f.base, { id: "bench-lead-lost", stage: "lost", source: "Website", budgetBand: "30_50l", lostReason: "chose_competitor",
    steps: [["new_lead", "2026-11-05"], ["site_visit", "2026-11-07"], ["lost", "2026-11-11"]] });
  // Still open, so it must not reach any figure.
  await seedClosedLead(f.base, { id: "bench-lead-open", stage: "negotiation" as "won", source: "Referral", budgetBand: "20_30l",
    steps: [["new_lead", "2026-12-01"], ["negotiation", "2026-12-05"]] });
}

const stageRow = (stage: string, wonMedianDays: number | null, wonSample: number, lostMedianDays: number | null, lostSample: number) =>
  ({ stage, wonMedianDays, wonSample, lostMedianDays, lostSample });

describe("sales benchmark permissions and registry", () => {
  it("grants read to Super Admin and Admin, and past-deal management to Super Admin alone", () => {
    for (const role of ROLE_CODES) {
      expect(hasPermission(role, "sales.benchmarks.read"), role).toBe(["super_admin", "admin"].includes(role));
      expect(hasPermission(role, "sales.historical_deals.manage"), role).toBe(role === "super_admin");
    }
  });

  it("registers the five operations exactly as the manifest lists them", () => {
    for (const expected of EXPECTED_SALES_BENCHMARK_OPERATIONS) expect(HUMAN_JWT_OPERATIONS[expected.key]).toEqual(expected);
  });

  it("documents the five operations with their permission, exact bodies and resolvable schemas", () => {
    const schemas = (openApiDocument.components as { schemas: Record<string, { properties?: Record<string, unknown>; required?: string[] }> }).schemas;
    const documented = (key: string) => {
      const [method, path] = key.split(" ") as [string, string];
      return openApiDocument.paths[path.replace(":id", "{id}")]![method.toLowerCase()] as Record<string, any>;
    };
    for (const expected of EXPECTED_SALES_BENCHMARK_OPERATIONS) {
      const operation = documented(expected.key);
      expect(operation, expected.key).toMatchObject({
        tags: ["Leads"], security: [{ bearerAuth: [] }], "x-lisno-permission": expected.permission,
        "x-lisno-operation-class": expected.operationClass, "x-lisno-super-admin-behavior": expected.superAdminBehavior
      });
      expect(operation.summary).not.toMatch(/^(Read|Create|Update|Delete) (sales benchmarks|historical deals)$/u);
      for (const reference of JSON.stringify(operation).match(/#\/components\/schemas\/[A-Za-z]+/gu) ?? []) {
        expect(schemas, reference).toHaveProperty(reference.split("/").at(-1)!);
      }
    }
    const data = (key: string, status: string) => documented(key).responses[status].content["application/json"].schema.properties.data.$ref;
    expect(data("GET /sales-benchmarks", "200")).toBe("#/components/schemas/SalesBenchmarks");
    expect(data("GET /historical-deals", "200")).toBe("#/components/schemas/HistoricalDealList");
    expect(data("POST /historical-deals", "201")).toBe("#/components/schemas/HistoricalDeal");
    expect(data("PATCH /historical-deals/:id", "200")).toBe("#/components/schemas/HistoricalDeal");
    expect(data("DELETE /historical-deals/:id", "200")).toBe("#/components/schemas/HistoricalDealDeleted");
    expect(documented("POST /historical-deals").requestBody).toMatchObject({
      "x-lisno-schema-completeness": "exact", content: { "application/json": { schema: { $ref: "#/components/schemas/HistoricalDealCreate" } } } });
    expect(documented("PATCH /historical-deals/:id").requestBody.content["application/json"].schema.$ref).toBe("#/components/schemas/HistoricalDealUpdate");
    expect(documented("DELETE /historical-deals/:id")).not.toHaveProperty("requestBody");
    expect(documented("GET /sales-benchmarks")).not.toHaveProperty("requestBody");
    // One labelled unit on the wire: rupees in and out, never paise.
    for (const name of ["HistoricalDeal", "HistoricalDealCreate", "HistoricalDealUpdate"]) {
      expect(schemas[name]!.properties).toHaveProperty("dealValueRupees");
      expect(schemas[name]!.properties).not.toHaveProperty("dealValuePaise");
    }
    expect(schemas.HistoricalDealCreate!.properties).not.toHaveProperty("enteredById");
    expect(schemas.HistoricalDealCreate!.required).toEqual(["outcome", "source", "propertyType", "stageDates", "closedDate"]);
  });

  it("requires a signed-in user on every route", async () => {
    const f = setupSalesBenchmarks();
    for (const send of [
      () => f.as("superAdmin").benchmarks(), () => f.as("superAdmin").list(), () => f.as("superAdmin").create(VALID_DEAL),
      () => f.as("superAdmin").update(HW1.id, { source: "x" }), () => f.as("superAdmin").remove(HW1.id)
    ]) {
      const response = await send().set("Authorization", "");
      expect(response.status).toBe(401);
    }
  });

  it.each([
    ["superAdmin", { read: 200, create: 201, update: 200, remove: 200 }],
    ["admin", { read: 200, create: 403, update: 403, remove: 403 }],
    ["sales", { read: 403, create: 403, update: 403, remove: 403 }],
    ["designer", { read: 403, create: 403, update: 403, remove: 403 }],
    ["client", { read: 403, create: 403, update: 403, remove: 403 }]
  ] as const)("applies the permission matrix for %s on all five routes", async (user: UserKey, expected) => {
    const f = setupSalesBenchmarks();
    await f.base.createHistoricalDeal(HW1);
    await f.base.createHistoricalDeal(HL1);
    const actor = f.as(user);

    const benchmarks = await actor.benchmarks();
    const list = await actor.list();
    expect([benchmarks.status, list.status]).toEqual([expected.read, expected.read]);
    if (expected.read === 403) {
      for (const response of [benchmarks, list]) {
        expect(response.body.error.code).toBe("FORBIDDEN");
        expect(JSON.stringify(response.body)).not.toMatch(/Referral|historical-deal-|closedDeals/u);
      }
    }

    const created = await actor.create(VALID_DEAL);
    const updated = await actor.update(HW1.id, { source: "Changed by the matrix" });
    const removed = await actor.remove(HL1.id);
    expect([created.status, updated.status, removed.status]).toEqual([expected.create, expected.update, expected.remove]);

    const stored = await f.base.listHistoricalDeals();
    if (expected.create === 403) {
      for (const response of [created, updated, removed]) expect(response.body.error.code).toBe("FORBIDDEN");
      expect(stored).toEqual([HW1, HL1]);
      expect(await f.audit()).toEqual([]);
    } else {
      expect(stored.map((deal) => deal.id).sort()).toEqual([HW1.id, created.body.data.id].sort());
      expect((await f.audit()).map((event) => [event.actorId, event.action])).toEqual([
        ["bench-super-admin", "historical_deal_created"], ["bench-super-admin", "historical_deal_updated"], ["bench-super-admin", "historical_deal_deleted"]
      ]);
    }
  });
});

describe("GET /sales-benchmarks", () => {
  it("returns every figure as not enough, with its count, when nothing is closed", async () => {
    const f = setupSalesBenchmarks();
    const response = await f.as("admin").benchmarks().expect(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.body.data).toMatchObject({
      minimumSample: 5, closedDeals: 0, bySource: [], byBudgetBand: [], averageDealValueRupees: null, dealValueSample: 0,
      averageDaysToClose: null, medianDaysToClose: null, daysToCloseSample: 0, lostReasonFlags: []
    });
    expect(response.body.data.stages).toHaveLength(7);
    for (const row of response.body.data.stages) expect(row).toMatchObject({ wonMedianDays: null, wonSample: 0, lostMedianDays: null, lostSample: 0 });
    for (const row of response.body.data.stageConversion) expect(row).toMatchObject({ entered: 0, advanced: 0, rate: null });
  });

  it("keeps every figure null under five closed deals while reporting how many there are", async () => {
    const f = setupSalesBenchmarks();
    for (const deal of [HW1, HW2, HL1, HL2]) await f.base.createHistoricalDeal(deal);
    const { data } = (await f.as("superAdmin").benchmarks().expect(200)).body;
    expect(data.closedDeals).toBe(4);
    expect(data.stages).toEqual([
      stageRow("new_lead", null, 2, null, 2), stageRow("contacted", null, 0, null, 0), stageRow("site_visit", null, 2, null, 0),
      stageRow("design_meeting", null, 0, null, 0), stageRow("estimate_in_progress", null, 0, null, 0),
      stageRow("estimate_sent", null, 0, null, 2), stageRow("negotiation", null, 2, null, 0)
    ]);
    expect(data.stageConversion.find((row: { fromStage: string }) => row.fromStage === "new_lead")).toEqual(
      { fromStage: "new_lead", toStage: "contacted", entered: 0, advanced: 0, skipped: 0, insufficient: 4, rate: null });
    expect(data.bySource).toEqual([{ key: "Referral", closed: 2, won: 2, rate: null }, { key: "Website", closed: 2, won: 0, rate: null }]);
    expect(data.byBudgetBand).toEqual([{ key: "20_30l", closed: 2, won: 2, rate: null }, { key: "30_50l", closed: 1, won: 0, rate: null }]);
    expect(data).toMatchObject({ averageDealValueRupees: null, dealValueSample: 2, medianDaysToClose: null, daysToCloseSample: 2 });
    // Two losses for the same reason at one stage are not a pattern yet.
    expect(data.lostReasonFlags).toEqual([]);
  });

  it("matches hand-calculated figures for five won and five lost deals drawn from past deals and closed leads", async () => {
    const f = setupSalesBenchmarks();
    await seedTenDeals(f);
    const { data } = (await f.as("superAdmin").benchmarks().expect(200)).body;

    expect(data.minimumSample).toBe(5);
    expect(data.closedDeals).toBe(10);
    expect(data.stages).toEqual([
      // Won: 2, 3, 4, 6 is only four deals. Lost: 1, 2, 4, 6, 7 has median 4.
      stageRow("new_lead", null, 4, 4, 5),
      stageRow("contacted", null, 0, null, 0),
      // Won: 1, 3, 5, 7, 9 has median 5. Lost: 4 and 8 is only two deals.
      stageRow("site_visit", 5, 5, null, 2),
      stageRow("design_meeting", null, 0, null, 0),
      stageRow("estimate_in_progress", null, 0, null, 0),
      stageRow("estimate_sent", null, 0, null, 3),
      stageRow("negotiation", null, 4, null, 0)
    ]);
    expect(data.stageConversion).toEqual([
      { fromStage: "new_lead", toStage: "contacted", entered: 2, skipped: 2, insufficient: 7, advanced: 0, rate: null },
      { fromStage: "contacted", toStage: "site_visit", entered: 0, skipped: 0, insufficient: 0, advanced: 0, rate: null },
      // Four dated histories lack the next milestone. One live lead skipped it.
      { fromStage: "site_visit", toStage: "design_meeting", entered: 3, skipped: 1, insufficient: 4, advanced: 0, rate: null },
      { fromStage: "design_meeting", toStage: "estimate_in_progress", entered: 0, skipped: 0, insufficient: 0, advanced: 0, rate: null },
      { fromStage: "estimate_in_progress", toStage: "estimate_sent", entered: 0, skipped: 0, insufficient: 0, advanced: 0, rate: null },
      { fromStage: "estimate_sent", toStage: "negotiation", entered: 3, skipped: 0, insufficient: 0, advanced: 0, rate: null },
      { fromStage: "negotiation", toStage: "won", entered: 4, skipped: 0, insufficient: 0, advanced: 4, rate: null }
    ]);
    expect(data.bySource).toEqual([
      { key: "Referral", closed: 4, won: 3, rate: null },
      { key: "Walk-in", closed: 1, won: 0, rate: null },
      { key: "Website", closed: 5, won: 2, rate: 40 }
    ]);
    expect(data.byBudgetBand).toEqual([
      { key: "20_30l", closed: 5, won: 4, rate: 80 },
      { key: "30_50l", closed: 3, won: 1, rate: null },
      { key: "under_10l", closed: 1, won: 0, rate: null }
    ]);
    // Days to close: 11, 11, 18, 19, 21.
    expect(data).toMatchObject({ medianDaysToClose: 18, daysToCloseSample: 5 });
    // The memory repository holds no finance buckets, so only the four entered values count: one short of five.
    expect(data).toMatchObject({ averageDealValueRupees: null, dealValueSample: 4 });
    // Three price losses at Estimate sent are flagged; two competitor losses at Site visit are not.
    expect(data.lostReasonFlags).toEqual([{ stage: "estimate_sent", lostReason: "price_too_high", count: 3 }]);
  });

  it("drops the lost-reason flag when the third loss is removed", async () => {
    const f = setupSalesBenchmarks();
    await seedTenDeals(f);
    await f.as("superAdmin").remove(HL3.id).expect(200);
    const { data } = (await f.as("admin").benchmarks().expect(200)).body;
    expect(data.closedDeals).toBe(9);
    expect(data.lostReasonFlags).toEqual([]);
  });

  it("uses the approved contract value of a won lead's project and averages in whole rupees", async () => {
    const asked: string[][] = [];
    const f = setupSalesBenchmarks({ repository: (base) => new Proxy(base, { get(target, property, receiver) {
      if (property !== "listApprovedContractTotalPaiseByProject") return Reflect.get(target, property, receiver);
      return async (projectIds: readonly string[]) => {
        asked.push([...projectIds]);
        // 2,000,000 rupees approved for the won lead's project; a value for an unrelated project must be ignored.
        return new Map([[WON_PROJECT_ID, 200_000_000], ["bench-project-unrelated", 900_000_000_000]]);
      };
    } }) });
    await seedTenDeals(f);
    const { data } = (await f.as("superAdmin").benchmarks().expect(200)).body;
    // Only won leads that carry a project are looked up.
    expect(asked).toEqual([[WON_PROJECT_ID]]);
    // (2,500,000 + 1,500,000 + 3,000,000 + 1,000,001 + 2,000,000) / 5 = 2,000,000.2, shown as whole rupees.
    expect(data).toMatchObject({ averageDealValueRupees: 2_000_000, dealValueSample: 5 });
  });

  it("returns no approved contract values from the memory repository", async () => {
    const f = setupSalesBenchmarks();
    expect(await f.base.listApprovedContractTotalPaiseByProject([WON_PROJECT_ID])).toEqual(new Map());
  });
});
