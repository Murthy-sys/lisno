import { describe, expect, it } from "vitest";

import { validateLeadFollowUp } from "../src/domain/lead-follow-up.js";
import {
  addSalesWorkingMinutes, computeLeadHealth, firstCallPoints, frequencyPoints, interactionTypePoints, isLeadRedDecisionDue,
  leadHealthBand, nextActionPoints, progressPoints, type LeadHealthActivity, type LeadHealthInput
} from "../src/domain/lead-health.js";

const at = (india: string) => new Date(`${india}+05:30`);
const act = (india: string, type: LeadHealthActivity["type"] = "call", outcome: LeadHealthActivity["outcome"] = "reached", nextIndiaDate?: string): LeadHealthActivity =>
  ({ type, outcome, occurredAt: at(india).toISOString(), nextActionType: nextIndiaDate ? "call" : null, nextActionAt: nextIndiaDate ? at(`${nextIndiaDate}T00:00:00`).toISOString() : null });

describe("Sales working hours", () => {
  it("counts only Monday to Saturday, 10:00 to 19:00 in India", () => {
    // Wednesday 16 Dec 2026.
    expect(addSalesWorkingMinutes(at("2026-12-16T11:00:00"), 120)).toEqual(at("2026-12-16T13:00:00"));
    expect(addSalesWorkingMinutes(at("2026-12-16T08:00:00"), 120)).toEqual(at("2026-12-16T12:00:00"));
    expect(addSalesWorkingMinutes(at("2026-12-16T18:00:00"), 120)).toEqual(at("2026-12-17T11:00:00"));
    // Saturday evening rolls over Sunday to Monday.
    expect(addSalesWorkingMinutes(at("2026-12-19T18:30:00"), 120)).toEqual(at("2026-12-21T11:30:00"));
    expect(addSalesWorkingMinutes(at("2026-12-20T12:00:00"), 120)).toEqual(at("2026-12-21T12:00:00"));
  });
});

describe("lead health factors", () => {
  const created = at("2026-12-16T11:00:00").toISOString();

  it("gives the first-call points at exactly two working hours and not after", () => {
    expect(firstCallPoints(created, [act("2026-12-16T13:00:00")], at("2026-12-18T10:00:00"))).toBe(10);
    expect(firstCallPoints(created, [act("2026-12-16T13:00:01")], at("2026-12-18T10:00:00"))).toBe(0);
    expect(firstCallPoints(created, [], at("2026-12-16T12:59:00"))).toBe(10);
    expect(firstCallPoints(created, [act("2026-12-16T12:00:00", "whatsapp")], at("2026-12-16T13:01:00"))).toBe(0);
    expect(firstCallPoints(created, [], at("2026-12-16T13:01:00"))).toBe(0);
    // Created Saturday 18:30: the window runs to Monday 11:30.
    const saturday = at("2026-12-19T18:30:00").toISOString();
    expect(firstCallPoints(saturday, [act("2026-12-21T11:30:00")], at("2026-12-22T10:00:00"))).toBe(10);
  });

  it("scores next actions by whether the following follow-up met the date", () => {
    const base = { stage: "contacted" as const, createdAt: created, nextAction: "Call", nextActionAt: at("2026-12-18T00:00:00").toISOString() };
    const input = (activities: LeadHealthActivity[], now: string, extra = {}): LeadHealthInput =>
      ({ lead: { ...base, ...extra }, activities, wonMedians: {}, now: at(now) });
    expect(nextActionPoints(input([], "2026-12-18T12:00:00", { nextActionSource: "initiation" }))).toBe(20);
    expect(nextActionPoints(input([], "2026-12-19T00:30:00", { nextActionSource: "initiation" }))).toBe(0);
    expect(nextActionPoints(input([], "2026-12-25T00:30:00", { nextActionSource: "workflow" }))).toBe(20);
    // First set for the 18th and met on the 18th; second set for the 20th and met on the 21st; third still open.
    const chain = [act("2026-12-16T12:00:00", "call", "reached", "2026-12-18"), act("2026-12-18T23:00:00", "call", "reached", "2026-12-20"),
      act("2026-12-21T10:00:00", "call", "reached", "2026-12-24")];
    expect(nextActionPoints(input(chain, "2026-12-22T10:00:00"))).toBe(10);
    // Once the third passes its date unanswered it counts as missed: 1 of 3.
    expect(nextActionPoints(input(chain, "2026-12-25T10:00:00"))).toBe(6.7);
  });

  it("measures follow-up frequency against the stage's weekly need, pro-rated for a new lead", () => {
    const old = at("2026-11-01T10:00:00").toISOString();
    const now = at("2026-12-16T12:00:00");
    expect(frequencyPoints("negotiation", old, [act("2026-12-15T10:00:00"), act("2026-12-12T10:00:00")], now)).toBe(25);
    expect(frequencyPoints("negotiation", old, [act("2026-12-15T10:00:00")], now)).toBe(12.5);
    expect(frequencyPoints("negotiation", old, [act("2026-12-09T11:00:00")], now)).toBe(0);
    expect(frequencyPoints("contacted", old, [act("2026-12-15T10:00:00")], now)).toBe(25);
    // 3.5 days old in a 2-per-week stage needs one follow-up so far.
    expect(frequencyPoints("new_lead", at("2026-12-13T00:00:00").toISOString(), [act("2026-12-14T10:00:00")], now)).toBe(25);
    expect(frequencyPoints("new_lead", now.toISOString(), [], now)).toBe(25);
  });

  it("ranks two-way contact: meeting or visit, then call, then WhatsApp, then no reply", () => {
    const now = at("2026-12-16T12:00:00");
    expect(interactionTypePoints([act("2026-12-10T10:00:00", "site_visit")], now)).toBe(20);
    expect(interactionTypePoints([act("2026-12-10T10:00:00", "design_meeting", "asked_for_time")], now)).toBe(20);
    expect(interactionTypePoints([act("2026-12-10T10:00:00", "call"), act("2026-12-11T10:00:00", "whatsapp")], now)).toBe(14);
    expect(interactionTypePoints([act("2026-12-10T10:00:00", "whatsapp")], now)).toBe(8);
    expect(interactionTypePoints([act("2026-12-10T10:00:00", "meeting", "no_answer"), act("2026-12-10T10:00:00", "call", "not_interested")], now)).toBe(0);
    expect(interactionTypePoints([act("2026-12-02T11:00:00", "meeting")], now)).toBe(0);
    expect(interactionTypePoints([], now)).toBe(0);
  });

  it("drops progress in a straight line from the median to twice the median", () => {
    expect(progressPoints(4, 4)).toBe(25);
    expect(progressPoints(0, 4)).toBe(25);
    expect(progressPoints(6, 4)).toBe(12.5);
    expect(progressPoints(8, 4)).toBe(0);
    expect(progressPoints(20, 4)).toBe(0);
  });

  it("maps the band edges", () => {
    expect([39, 40, 69, 70].map(leadHealthBand)).toEqual(["red", "amber", "amber", "green"]);
  });
});

describe("computeLeadHealth", () => {
  const now = at("2026-12-16T12:00:00");
  const lead = { stage: "site_visit" as const, createdAt: at("2026-12-01T11:00:00").toISOString(), stageEnteredAt: at("2026-12-10T12:00:00").toISOString(),
    nextActionAt: at("2026-12-18T00:00:00").toISOString(), nextActionSource: "follow_up" as const };
  const activities = [act("2026-12-01T12:00:00", "call", "reached", "2026-12-05"), { ...act("2026-12-05T10:00:00", "call", "reached", "2026-12-10"), nextActionType: "site_visit" },
    act("2026-12-10T12:00:00", "site_visit", "reached", "2026-12-18")];

  it("adds the four factors and says which progress basis it used", () => {
    const health = computeLeadHealth({ lead, activities, wonMedians: {}, now })!;
    // SLA 10 + 20; one touch in 7 days against a need of 1 → 25; site visit reached → 20; 6 days against the default 5 → 20.
    expect(health).toMatchObject({ score: 95, band: "green", factors: { sla: 30, frequency: 25, interactionType: 20, progress: 20 },
      progressBasis: "default", calculatedAt: now.toISOString(), bandSince: now.toISOString() });
    const few = computeLeadHealth({ lead, activities, wonMedians: { site_visit: { medianDays: 3, sample: 4 } }, now })!;
    expect(few.progressBasis).toBe("default");
    const enough = computeLeadHealth({ lead, activities, wonMedians: { site_visit: { medianDays: 3, sample: 5 } }, now })!;
    expect(enough).toMatchObject({ progressBasis: "benchmark", factors: { progress: 0 }, score: 75 });
  });

  it("is deterministic and keeps the band start while the band holds", () => {
    const first = computeLeadHealth({ lead, activities, wonMedians: {}, now })!;
    expect(computeLeadHealth({ lead, activities, wonMedians: {}, now })).toEqual(first);
    const later = at("2026-12-17T09:00:00");
    const kept = computeLeadHealth({ lead: { ...lead, health: first }, activities, wonMedians: {}, now: later })!;
    expect(kept.bandSince).toBe(first.bandSince);
    const fell = computeLeadHealth({ lead: { ...lead, health: first }, activities: [], wonMedians: {}, now: at("2027-01-20T09:00:00") })!;
    expect(fell.band).toBe("red");
    expect(fell.bandSince).toBe(at("2027-01-20T09:00:00").toISOString());
  });

  it("leaves closed, Nurture but not legacy active leads without a score", () => {
    for (const stage of ["won", "lost", "nurture"] as const) expect(computeLeadHealth({ lead: { ...lead, stage }, activities, wonMedians: {}, now })).toBeNull();
    expect(computeLeadHealth({ lead: { ...lead, stageEnteredAt: null }, activities: [], wonMedians: {}, now })).not.toBeNull();
    // A lead from before stage dates is scored from its first follow-up once it has one.
    expect(computeLeadHealth({ lead: { ...lead, stageEnteredAt: null }, activities, wonMedians: {}, now })).not.toBeNull();
  });

  it("asks for a decision only after fourteen days in Red", () => {
    const red = { score: 20, band: "red" as const, factors: { sla: 0, frequency: 0, interactionType: 0, progress: 20 }, bandSince: at("2026-12-02T12:00:00").toISOString(),
      progressBasis: "default" as const, calculatedAt: now.toISOString() };
    expect(isLeadRedDecisionDue(red, now)).toBe(true);
    expect(isLeadRedDecisionDue(red, at("2026-12-16T11:59:00"))).toBe(false);
    expect(isLeadRedDecisionDue({ ...red, band: "amber" }, now)).toBe(false);
    expect(isLeadRedDecisionDue(null, now)).toBe(false);
  });
});

describe("Nurture follow-up rules", () => {
  const now = at("2026-12-16T10:00:00");
  const move = { type: "call", outcome: "asked_for_time", expectedStage: "negotiation", stage: "nurture", nextActionType: "call", nextActionDate: "2026-12-22" } as const;

  it("needs a reason and allows a next action up to seven days ahead", () => {
    expect(validateLeadFollowUp(move, "negotiation", now)).toMatchObject({ ok: false, fields: { note: expect.any(String) } });
    expect(validateLeadFollowUp({ ...move, note: "Possession delayed to March" }, "negotiation", now)).toMatchObject({ ok: true, value: { resultingStage: "nurture", stageChanged: true } });
    expect(validateLeadFollowUp({ ...move, note: "Later", nextActionDate: "2026-12-23" }, "negotiation", now).ok).toBe(true);
    expect(validateLeadFollowUp({ ...move, note: "Later", nextActionDate: "2026-12-24" }, "negotiation", now)).toMatchObject({ ok: false, fields: { nextActionDate: "The next action date must be within 7 days." } });
    expect(validateLeadFollowUp({ ...move, note: "Later", nextActionType: null, nextActionDate: null }, "negotiation", now).ok).toBe(false);
  });

  it("does not ask for the reason again on a lead already in Nurture, and returns to seven days on leaving", () => {
    expect(validateLeadFollowUp({ type: "call", outcome: "no_answer", expectedStage: "nurture", nextActionType: "call", nextActionDate: "2026-12-22" }, "nurture", now).ok).toBe(true);
    expect(validateLeadFollowUp({ type: "call", outcome: "reached", expectedStage: "nurture", stage: "contacted", nextActionType: "call", nextActionDate: "2026-12-24" }, "nurture", now).ok).toBe(false);
  });
});
