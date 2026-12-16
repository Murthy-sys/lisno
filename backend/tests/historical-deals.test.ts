import { describe, expect, it } from "vitest";

import { historicalDealPaiseToRupees, historicalDealRupeesToPaise, validateHistoricalDeal } from "../src/services/sales-benchmarks.service.js";
import { NOW, TODAY, USERS, setupSalesBenchmarks, storedDeal, type SalesBenchmarksFixture } from "./fixtures/sales-benchmarks-harness.js";

const WON = {
  outcome: "won", source: "  Referral  ", propertyType: " 3BHK ", budgetBand: "20_30l",
  stageDates: { new_lead: "2026-10-01", site_visit: "2026-10-03", negotiation: "2026-10-10" },
  closedDate: "2026-10-20", dealValueRupees: 2_500_000
};
const LOST = {
  outcome: "lost", source: "Website", propertyType: "Villa", stageDates: { new_lead: "2026-08-01", estimate_sent: "2026-08-05" },
  closedDate: "2026-08-15", lostReason: "price_too_high"
};
const ID = /^historical-deal-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

/** A rejected write: 400 with exactly these field keys, and nothing stored or audited. */
async function expectRejected(f: SalesBenchmarksFixture, response: { status: number; body: any }, fields: string[], stored: unknown[] = []) {
  expect(response.status, JSON.stringify(response.body)).toBe(400);
  expect(response.body.error.code).toBe("VALIDATION_ERROR");
  expect(Object.keys(response.body.error.fields).sort()).toEqual([...fields].sort());
  for (const message of Object.values(response.body.error.fields)) expect(message).toEqual(expect.stringMatching(/\S/u));
  expect(await f.base.listHistoricalDeals()).toEqual(stored);
  expect(await f.audit()).toEqual([]);
}

describe("past deal rupee and paise boundary", () => {
  it("converts whole rupees to integer paise and back in one named place", () => {
    expect(historicalDealRupeesToPaise(2_500_000)).toBe(250_000_000);
    expect(historicalDealPaiseToRupees(250_000_000)).toBe(2_500_000);
    expect(Number.isSafeInteger(historicalDealRupeesToPaise(1_000_000_000))).toBe(true);
  });
});

describe("past deals: add, edit, remove", () => {
  it("adds a won deal, stores paise, returns rupees and audits under the acting Super Admin", async () => {
    const f = setupSalesBenchmarks();
    const response = await f.as("superAdmin").create(WON).expect(201);
    const deal = response.body.data;
    expect(deal).toEqual({
      id: expect.stringMatching(ID), outcome: "won", source: "Referral", propertyType: "3BHK", budgetBand: "20_30l",
      stageDates: WON.stageDates, closedDate: "2026-10-20", lostReason: null, dealValueRupees: 2_500_000,
      enteredById: USERS.superAdmin.id, enteredByName: "bench-super-admin user", createdAt: NOW, updatedAt: NOW
    });
    expect(deal).not.toHaveProperty("dealValuePaise");

    expect(await f.base.listHistoricalDeals()).toEqual([{
      id: deal.id, outcome: "won", source: "Referral", propertyType: "3BHK", budgetBand: "20_30l", stageDates: WON.stageDates,
      closedDate: "2026-10-20", lostReason: null, dealValuePaise: 250_000_000, enteredById: USERS.superAdmin.id, createdAt: NOW, updatedAt: NOW
    }]);
    const audit = await f.audit();
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      actorId: USERS.superAdmin.id, action: "historical_deal_created", entityType: "historical_deal", entityId: deal.id, occurredAt: NOW,
      oldValues: {}, newValues: { outcome: "won", budgetBand: "20_30l", lostReason: null, stages: ["new_lead", "site_visit", "negotiation"], dealValuePaise: 250_000_000 }
    });
    // Keys and numbers only: no free text in the audit log.
    expect(JSON.stringify(audit[0])).not.toMatch(/Referral|3BHK/u);

    const list = await f.as("admin").list().expect(200);
    expect(list.headers["cache-control"]).toBe("no-store");
    expect(list.body.data).toEqual({ items: [deal] });
  });

  it("adds a lost deal with no value, and a won deal without optional fields", async () => {
    const f = setupSalesBenchmarks();
    const lost = (await f.as("superAdmin").create(LOST).expect(201)).body.data;
    expect(lost).toMatchObject({ outcome: "lost", lostReason: "price_too_high", budgetBand: null, dealValueRupees: null });
    const won = (await f.as("superAdmin").create({ ...WON, budgetBand: null, lostReason: null, dealValueRupees: null, stageDates: { negotiation: TODAY, contacted: null }, closedDate: TODAY }).expect(201)).body.data;
    expect(won).toMatchObject({ budgetBand: null, lostReason: null, dealValueRupees: null, stageDates: { negotiation: TODAY }, closedDate: TODAY });
    // Most recently closed first.
    expect((await f.as("superAdmin").list().expect(200)).body.data.items.map((deal: { id: string }) => deal.id)).toEqual([won.id, lost.id]);
    expect((await f.base.findHistoricalDealById(won.id))!.dealValuePaise).toBeNull();
  });

  it("accepts zero and the maximum deal value", async () => {
    const f = setupSalesBenchmarks();
    expect((await f.as("superAdmin").create({ ...WON, dealValueRupees: 0 }).expect(201)).body.data.dealValueRupees).toBe(0);
    const top = (await f.as("superAdmin").create({ ...WON, dealValueRupees: 1_000_000_000 }).expect(201)).body.data;
    expect(top.dealValueRupees).toBe(1_000_000_000);
    expect((await f.base.findHistoricalDealById(top.id))!.dealValuePaise).toBe(100_000_000_000);
  });

  it("edits part of a deal, keeps who entered it, and audits old and new values under the editor", async () => {
    const f = setupSalesBenchmarks();
    const created = (await f.as("superAdmin").create(WON).expect(201)).body.data;
    f.setNow("2026-12-17T08:00:00.000Z");
    const edited = (await f.as("otherSuperAdmin").update(created.id, { dealValueRupees: 2_750_000, stageDates: { site_visit: "2026-10-04" }, budgetBand: null }).expect(200)).body.data;
    expect(edited).toEqual({
      ...created, dealValueRupees: 2_750_000, budgetBand: null, stageDates: { site_visit: "2026-10-04" }, updatedAt: "2026-12-17T08:00:00.000Z"
    });
    expect(edited).toMatchObject({ enteredById: USERS.superAdmin.id, enteredByName: "bench-super-admin user", createdAt: NOW });
    const stored = (await f.base.findHistoricalDealById(created.id))!;
    // The stage map is replaced whole, so a stage cleared in the form is cleared in storage.
    expect(stored).toMatchObject({ dealValuePaise: 275_000_000, stageDates: { site_visit: "2026-10-04" }, updatedAt: "2026-12-17T08:00:00.000Z", createdAt: NOW });
    expect(Object.keys(stored.stageDates)).toEqual(["site_visit"]);

    const audit = await f.audit();
    expect(audit.map((event) => event.action)).toEqual(["historical_deal_created", "historical_deal_updated"]);
    expect(audit[1]).toMatchObject({
      actorId: USERS.otherSuperAdmin.id, entityId: created.id, occurredAt: "2026-12-17T08:00:00.000Z",
      oldValues: { budgetBand: "20_30l", stages: ["new_lead", "site_visit", "negotiation"], dealValuePaise: 250_000_000 },
      newValues: { budgetBand: null, stages: ["site_visit"], dealValuePaise: 275_000_000 }
    });
  });

  it("turns a won deal into a lost one only when the value is cleared and a reason given", async () => {
    const f = setupSalesBenchmarks();
    const created = (await f.as("superAdmin").create(WON).expect(201)).body.data;
    const edited = (await f.as("superAdmin").update(created.id, { outcome: "lost", lostReason: "chose_competitor", dealValueRupees: null }).expect(200)).body.data;
    expect(edited).toMatchObject({ outcome: "lost", lostReason: "chose_competitor", dealValueRupees: null });
    expect(await f.base.findHistoricalDealById(created.id)).toMatchObject({ outcome: "lost", lostReason: "chose_competitor", dealValuePaise: null });
  });

  it("writes nothing for an edit that changes nothing", async () => {
    const f = setupSalesBenchmarks();
    const created = (await f.as("superAdmin").create(WON).expect(201)).body.data;
    f.setNow("2026-12-17T08:00:00.000Z");
    for (const body of [{}, { source: "Referral", dealValueRupees: 2_500_000, stageDates: WON.stageDates }]) {
      expect((await f.as("superAdmin").update(created.id, body).expect(200)).body.data).toEqual(created);
    }
    expect((await f.base.findHistoricalDealById(created.id))!.updatedAt).toBe(NOW);
    expect(await f.audit()).toHaveLength(1);
  });

  it("removes a deal with a JSON result and audits the removal", async () => {
    const f = setupSalesBenchmarks();
    const kept = (await f.as("superAdmin").create(LOST).expect(201)).body.data;
    const created = (await f.as("superAdmin").create(WON).expect(201)).body.data;
    const response = await f.as("otherSuperAdmin").remove(created.id).expect(200);
    expect(response.body).toEqual({ data: { deleted: true } });
    expect((await f.base.listHistoricalDeals()).map((deal) => deal.id)).toEqual([kept.id]);
    const audit = await f.audit();
    expect(audit.at(-1)).toMatchObject({
      actorId: USERS.otherSuperAdmin.id, action: "historical_deal_deleted", entityId: created.id,
      oldValues: { outcome: "won", stages: ["new_lead", "site_visit", "negotiation"], dealValuePaise: 250_000_000 }, newValues: {}
    });
    expect((await f.as("superAdmin").remove(created.id)).status).toBe(404);
    expect(await f.audit()).toHaveLength(audit.length);
  });

  it("returns 404 for an unknown or malformed id on edit and remove", async () => {
    const f = setupSalesBenchmarks();
    for (const id of ["historical-deal-00000000-0000-4000-8000-999999999999", "not-a-deal", "lead-1"]) {
      for (const response of [await f.as("superAdmin").update(id, { source: "x" }), await f.as("superAdmin").remove(id)]) {
        expect(response.status).toBe(404);
        expect(response.body.error.code).toBe("NOT_FOUND");
      }
    }
    expect(await f.audit()).toEqual([]);
  });

  it("shows no name for a deal whose author no longer exists", async () => {
    const f = setupSalesBenchmarks();
    await f.base.createHistoricalDeal(storedDeal({ outcome: "won", stageDates: { new_lead: "2026-10-01" }, closedDate: "2026-10-02", enteredById: "bench-gone" }));
    expect((await f.as("admin").list().expect(200)).body.data.items[0]).toMatchObject({ enteredById: "bench-gone", enteredByName: null });
  });
});

describe("past deal validation", () => {
  it.each([
    ["an outcome outside Won and Lost", { ...WON, outcome: "nurture" }, ["outcome"]],
    ["a missing outcome", { ...WON, outcome: undefined }, ["outcome"]],
    ["a blank source", { ...WON, source: "   " }, ["source"]],
    ["a missing source", { ...WON, source: undefined }, ["source"]],
    ["a source over 200 characters", { ...WON, source: "s".repeat(201) }, ["source"]],
    ["a missing property type", { ...WON, propertyType: undefined }, ["propertyType"]],
    ["a property type over 60 characters", { ...WON, propertyType: "p".repeat(61) }, ["propertyType"]],
    ["an unknown budget band", { ...WON, budgetBand: "25_35l" }, ["budgetBand"]],
    ["a date on a stage that is not scored", { ...WON, stageDates: { ...WON.stageDates, nurture: "2026-10-05" } }, ["stageDates.nurture"]],
    ["a date on the Won stage", { ...WON, stageDates: { ...WON.stageDates, won: "2026-10-20" } }, ["stageDates.won"]],
    ["a stage date that is not a real date", { ...WON, stageDates: { ...WON.stageDates, site_visit: "2026-02-30" } }, ["stageDates.site_visit"]],
    ["a stage date in another format", { ...WON, stageDates: { new_lead: "01/10/2026" } }, ["stageDates.new_lead"]],
    ["a stage date that is not text", { ...WON, stageDates: { new_lead: 20261001 } }, ["stageDates.new_lead"]],
    ["stage dates out of pipeline order", { ...WON, stageDates: { new_lead: "2026-10-05", site_visit: "2026-10-04" } }, ["stageDates.site_visit"]],
    ["a later stage dated before an earlier one across a gap", { ...WON, stageDates: { contacted: "2026-10-09", negotiation: "2026-10-08" } }, ["stageDates.negotiation"]],
    ["a stage date in the future", { ...WON, stageDates: { new_lead: "2026-12-18" }, closedDate: TODAY }, ["stageDates.new_lead"]],
    ["a stage date after the closed date", { ...WON, stageDates: { new_lead: "2026-10-01", negotiation: "2026-10-21" } }, ["stageDates.negotiation"]],
    ["no stage date", { ...WON, stageDates: {} }, ["stageDates"]],
    ["only cleared stage dates", { ...WON, stageDates: { new_lead: null } }, ["stageDates"]],
    ["missing stage dates", { ...WON, stageDates: undefined }, ["stageDates"]],
    ["a closed date that is not a real date", { ...WON, closedDate: "2026-13-01" }, ["closedDate"]],
    ["a missing closed date", { ...WON, closedDate: undefined }, ["closedDate"]],
    ["a closed date in the future", { ...WON, closedDate: "2026-12-18" }, ["closedDate"]],
    ["a lost deal without a reason", { ...LOST, lostReason: undefined }, ["lostReason"]],
    ["a lost deal with a null reason", { ...LOST, lostReason: null }, ["lostReason"]],
    ["an unknown lost reason", { ...LOST, lostReason: "too_far" }, ["lostReason"]],
    ["a won deal with a lost reason", { ...WON, lostReason: "price_too_high" }, ["lostReason"]],
    ["a negative deal value", { ...WON, dealValueRupees: -1 }, ["dealValueRupees"]],
    ["a deal value with paise", { ...WON, dealValueRupees: 2_500_000.5 }, ["dealValueRupees"]],
    ["a deal value over the limit", { ...WON, dealValueRupees: 1_000_000_001 }, ["dealValueRupees"]],
    ["a deal value sent as text", { ...WON, dealValueRupees: "2500000" }, ["dealValueRupees"]],
    ["a deal value on a lost deal", { ...LOST, dealValueRupees: 100 }, ["dealValueRupees"]],
    ["a zero deal value on a lost deal", { ...LOST, dealValueRupees: 0 }, ["dealValueRupees"]],
    ["a value sent in paise under another name", { ...WON, dealValuePaise: 250_000_000 }, ["dealValuePaise"]],
    ["a caller-chosen author", { ...WON, enteredById: "bench-admin" }, ["enteredById"]],
    ["several broken fields at once", { ...LOST, source: "", closedDate: "2026-12-18", lostReason: null, dealValueRupees: -5, stageDates: {} },
      ["source", "closedDate", "lostReason", "dealValueRupees", "stageDates"]]
  ])("rejects %s with a field message and writes nothing", async (_label, body, fields) => {
    const f = setupSalesBenchmarks();
    await expectRejected(f, await f.as("superAdmin").create(body), fields);
  });

  it("judges today in Asia/Kolkata, not UTC", async () => {
    const f = setupSalesBenchmarks();
    const tomorrow = { ...WON, stageDates: { new_lead: "2026-12-18" }, closedDate: "2026-12-18" };
    // 23:59 on 17 Dec in India: the 18th is still the future.
    f.setNow("2026-12-17T18:29:00.000Z");
    await expectRejected(f, await f.as("superAdmin").create(tomorrow), ["stageDates.new_lead", "closedDate"]);
    // 00:00 on 18 Dec in India, while it is still the 17th in UTC.
    f.setNow("2026-12-17T18:30:00.000Z");
    await f.as("superAdmin").create(tomorrow).expect(201);
  });

  it("accepts equal dates along the pipeline and on the closed date", async () => {
    const f = setupSalesBenchmarks();
    const stageDates = { new_lead: "2026-10-01", contacted: "2026-10-01", negotiation: "2026-10-20" };
    expect((await f.as("superAdmin").create({ ...WON, stageDates }).expect(201)).body.data.stageDates).toEqual(stageDates);
  });

  it("validates an edit against the deal it would leave behind", async () => {
    const f = setupSalesBenchmarks();
    const created = (await f.as("superAdmin").create(WON).expect(201)).body.data;
    const stored = await f.base.listHistoricalDeals();
    const auditBefore = await f.audit();
    const rejected = async (body: unknown, fields: string[]) => {
      const response = await f.as("superAdmin").update(created.id, body);
      expect(response.status, JSON.stringify(response.body)).toBe(400);
      expect(response.body.error.code).toBe("VALIDATION_ERROR");
      expect(Object.keys(response.body.error.fields).sort()).toEqual([...fields].sort());
      expect(await f.base.listHistoricalDeals()).toEqual(stored);
      expect(await f.audit()).toEqual(auditBefore);
    };
    // The stored value and missing reason both break a Lost deal.
    await rejected({ outcome: "lost" }, ["lostReason", "dealValueRupees"]);
    await rejected({ outcome: "lost", lostReason: "price_too_high" }, ["dealValueRupees"]);
    // The stored Negotiation date (10 Oct) is after the new closed date.
    await rejected({ closedDate: "2026-10-09" }, ["stageDates.negotiation"]);
    // The new Contacted date is before the stored New lead date; the stage map is replaced, so send it whole.
    await rejected({ stageDates: { ...WON.stageDates, contacted: "2026-09-30" } }, ["stageDates.contacted"]);
    await rejected({ stageDates: {} }, ["stageDates"]);
    await rejected({ lostReason: "other" }, ["lostReason"]);
    await rejected({ dealValueRupees: -1 }, ["dealValueRupees"]);
    await rejected({ source: " " }, ["source"]);
    await rejected({ id: "historical-deal-x" }, ["id"]);
  });

  it("checks a whole deal as a pure function of the deal and today", () => {
    expect(validateHistoricalDeal({ ...WON, outcome: "won" } as never, TODAY)).toEqual({ ok: true, value: {
      outcome: "won", source: "Referral", propertyType: "3BHK", budgetBand: "20_30l", stageDates: WON.stageDates,
      closedDate: "2026-10-20", lostReason: null, dealValuePaise: 250_000_000
    } });
    expect(validateHistoricalDeal({ ...WON, outcome: "won" } as never, "2026-10-19")).toEqual({ ok: false, fields: { closedDate: expect.any(String) } });
  });
});
