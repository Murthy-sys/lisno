import { describe, expect, it } from "vitest";
import { salesMetrics, type SalesHistory, type Publication } from "../src/domain/sales-performance.js";
import { reportingPeriod } from "../src/services/sales-performance.service.js";
import { salesEvidence } from "../src/domain/sales-evidence.js";
import type { LeadRecord } from "../src/repositories/types.js";

const now = new Date("2026-12-17T10:00:00Z");
const period = reportingPeriod({}, now);
const at = (hours: number) => new Date(Date.parse("2026-12-10T05:30:00Z") + hours * 3600000);
const id = "s1";
function history(): SalesHistory {
  return {
    lead: { _id: "l", ownerId: id, projectId: "p", createdAt: at(0), nextActionAt: at(50), stage: "contacted" },
    assignedTo: id,
    assignedAt: at(0),
    stages: [
      { leadId: "l", toStage: "new_lead", occurredAt: at(0), actorId: id, source: "initiation", initialDueAt: at(1), initialActionType: "call" },
    ],
    touches: [],
    publications: [],
  };
}
function publish(hour: number, version = 1, total = 123): Publication {
  return { leadId: "l", estimateId: "e", createdAt: at(hour), estimateVersion: version, estimateSnapshot: { total } };
}
const report = (r: SalesHistory) => salesMetrics(new Set([id]), [r], [], new Map(), period);
describe("Sales evidence and reporting", () => {
  it("uses India-local reporting boundaries and rejects reversed dates", () => {
    expect(period.start.toISOString()).toBe("2026-11-30T18:30:00.000Z");
    expect(period.quarterStart).toBe("2026-10-01");
    expect(() => reportingPeriod({ from: "2026-11-02", to: "2026-11-01" }, now)).toThrow();
    expect(() => reportingPeriod({ to: "2027-02-01" }, now)).toThrow();
  });
  it("counts the original due date, genuine visits and exactly 72 hours only", () => {
    const r = history();
    r.touches = [
      { type: "call", outcome: "reached", leadId: "l", actorId: id, occurredAt: at(2), nextActionAt: at(24), nextActionType: "site_visit" },
      { type: "site_visit", outcome: "reached", leadId: "l", actorId: id, occurredAt: at(25) },
    ];
    r.publications = [publish(97), publish(98), publish(99, 2, 200)];
    expect(report(r)).toMatchObject({
      assigned: 1,
      visits: 1,
      estimates: 1,
      estimateValuePaise: 20000,
      process: {
        firstCall: { passed: 1 },
        nextAction: { passed: 2, total: 2 },
        visitToEstimate: { passed: 1, total: 1 },
      },
    });
    r.publications = [publish(97.01)];
    expect(report(r).process.visitToEstimate.passed).toBe(0);
    r.touches[1]!.outcome = "no_answer";
    expect(report(r)).toMatchObject({ visits: 0, process: { visitToEstimate: { unavailable: 1 } } });
  });
  it("excludes other staff and never credits missing evidence", () => {
    const r = history();
    r.stages = [];
    expect(report(r).process.firstCall).toMatchObject({ total: 0, unavailable: 1 });
    expect(
      salesMetrics(new Set(["s2"]), [r], [{ ownerId: id, clarity: 5, knowledge: 4 }], new Map(), period),
    ).toMatchObject({ assigned: 0, feedback: { count: 0, average: null } });
  });
  it("keeps the versioned snapshot free of customer details", () => {
    const lead = {
      clientName: "Tester",
      clientEmail: "qa@example.invalid",
      clientMobile: "1111111111",
      projectName: "Demo",
      propertyType: "3BHK",
      leadTemperature: "warm",
      nextAction: "Call",
      nextActionAt: at(0).toISOString(),
      ownerId: id,
    } as LeadRecord;
    const snapshot = salesEvidence(lead, "estimate_in_progress");
    lead.clientName = "";
    expect(snapshot).toEqual({ intakeVersion: 1, intakeComplete: true, salesOwnerId: id });
    expect(salesEvidence(lead, "estimate_in_progress").intakeComplete).toBe(false);
  });
  it("counts distinct won projects once and shows pending deadlines separately", () => {
    const r = history();
    r.stages.push({ leadId: "l", source: "follow_up", actorId: id, toStage: "won", occurredAt: at(48) });
    expect(
      salesMetrics(new Set([id]), [r, r], [{ ownerId: id, clarity: 5, knowledge: 4 }], new Map([["p", 12000]]), period),
    ).toMatchObject({ wonValuePaise: 12000, medianDaysToWin: 2, feedback: { average: 4.5, count: 1 } });
    expect(
      salesMetrics(new Set([id]), [history()], [], new Map(), { ...period, end: at(1) }).process.firstCall,
    ).toMatchObject({ total: 0, pending: 1 });
  });
});
import { processEligibilityBps, feedbackEligibilityBps, contribution } from "../src/domain/sales-performance.js";
it("keeps incomplete points unresolved, prorates actions and gates only synthetic complete scores", () => {
  const evidence = { passed: 2, total: 3, pending: 0, unavailable: 0, latestAt: null };
  expect(contribution(evidence, 25).pointsBps).toBe(1667);
  expect(contribution({ ...evidence, pending: 1 }, 25).pointsBps).toBeNull();
  expect(contribution({ ...evidence, unavailable: 1 }, 25).pointsBps).toBeNull();
  expect([null, 5999, 6000, 8125, 10000].map(processEligibilityBps)).toEqual([null, 0, 6000, 8125, 10000]);
  expect([3, 3.5, 4, 4.5, 5].map(feedbackEligibilityBps)).toEqual([0, 5000, 7500, 10000, 10000]);
});

it("counts a changed owner once per period and attributes a win to ownership at that instant", () => {
  const row = history();
  row.assignedAt = new Date("2026-10-01");
  row.assignedTo = null;
  row.assignments = [id, "s2", null, id].map((ownerId, i) => ({at: at(i), ownerId}));
  row.stages.push({leadId:"l", occurredAt:at(1.5), toStage:"won", source:"estimate_decision", actorId:"client"});
  const totals = (...users:string[]) => salesMetrics(new Set(users), [row], [], new Map(), period);
  expect(totals(id)).toMatchObject({assigned:1,won:0});
  expect(totals("s2")).toMatchObject({assigned:1,won:1});
  expect(totals(id,"s2")).toMatchObject({assigned:1,won:1});
  row.stages[1]!.salesOwnerId = null;
  expect(totals(id,"s2").won).toBe(0);
});
