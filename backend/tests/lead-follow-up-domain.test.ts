import { describe, expect, it } from "vitest";

import type { LeadFollowUpInput } from "../src/contracts/lead-follow-up.js";
import {
  addIndiaDays,
  indiaDateStart,
  isLeadNextActionEscalated,
  isLeadNextActionOverdue,
  isStartEstimateTransition,
  leadFollowUpBodySchema,
  leadNextActionCountsAsCritical,
  validateLeadFollowUp
} from "../src/domain/lead-follow-up.js";

// 16 Dec 2026, 10:00 Asia/Kolkata.
const now = new Date("2026-12-16T04:30:00.000Z");
const base: LeadFollowUpInput = { type: "call", outcome: "reached", expectedStage: "contacted", nextActionType: "site_visit", nextActionDate: "2026-12-18" };

describe("lead follow-up rules", () => {
  it("accepts an open-stage follow-up and stores the date at the start of the India day", () => {
    const result = validateLeadFollowUp(base, "contacted", now);
    expect(result).toEqual({ ok: true, value: { resultingStage: "contacted", stageChanged: false, note: null, nextActionType: "site_visit", nextActionAt: "2026-12-17T18:30:00.000Z", lostReason: null, competitorName: null } });
  });

  it("requires a next action and date unless the lead closes", () => {
    const open = validateLeadFollowUp({ ...base, nextActionType: null, nextActionDate: null }, "contacted", now);
    expect(open).toEqual({ ok: false, fields: { nextActionType: "Choose the next action.", nextActionDate: "Choose the next action date." } });
    const won = validateLeadFollowUp({ type: "meeting", outcome: "reached", expectedStage: "negotiation", stage: "won" }, "negotiation", now);
    expect(won.ok && won.value).toMatchObject({ resultingStage: "won", stageChanged: true, nextActionAt: null, nextActionType: null });
    const closedWithAction = validateLeadFollowUp({ ...base, stage: "won" }, "contacted", now);
    expect(closedWithAction.ok).toBe(false);
  });

  it("limits the date to today through seven India days ahead", () => {
    expect(validateLeadFollowUp({ ...base, nextActionDate: "2026-12-16" }, "contacted", now).ok).toBe(true);
    expect(validateLeadFollowUp({ ...base, nextActionDate: "2026-12-23" }, "contacted", now).ok).toBe(true);
    expect(validateLeadFollowUp({ ...base, nextActionDate: "2026-12-15" }, "contacted", now)).toMatchObject({ ok: false, fields: { nextActionDate: "The next action date cannot be in the past." } });
    expect(validateLeadFollowUp({ ...base, nextActionDate: "2026-12-24" }, "contacted", now)).toMatchObject({ ok: false, fields: { nextActionDate: "The next action date must be within 7 days." } });
    // 23:45 IST on the 16th is still the 16th in India although UTC is 18:15.
    const lateEvening = new Date("2026-12-16T18:15:00.000Z");
    expect(validateLeadFollowUp({ ...base, nextActionDate: "2026-12-16" }, "contacted", lateEvening).ok).toBe(true);
    // 00:15 IST on the 17th: the 16th is now in the past.
    expect(validateLeadFollowUp({ ...base, nextActionDate: "2026-12-16" }, "contacted", new Date("2026-12-16T18:45:00.000Z")).ok).toBe(false);
  });

  it("applies the Lost rules", () => {
    const lost = { type: "call", outcome: "not_interested", expectedStage: "negotiation", stage: "lost" } as const;
    expect(validateLeadFollowUp(lost, "negotiation", now)).toMatchObject({ ok: false, fields: { lostReason: "Choose why the lead was lost." } });
    expect(validateLeadFollowUp({ ...lost, lostReason: "chose_competitor" }, "negotiation", now)).toMatchObject({ ok: false, fields: { competitorName: "Enter the competitor's name." } });
    expect(validateLeadFollowUp({ ...lost, lostReason: "other" }, "negotiation", now)).toMatchObject({ ok: false, fields: { note: expect.any(String) } });
    expect(validateLeadFollowUp({ ...lost, lostReason: "price_too_high" }, "negotiation", now)).toMatchObject({ ok: true, value: { lostReason: "price_too_high", competitorName: null } });
    expect(validateLeadFollowUp({ ...lost, lostReason: "chose_competitor", competitorName: " Acme Interiors " }, "negotiation", now)).toMatchObject({ ok: true, value: { competitorName: "Acme Interiors" } });
    // A later touch on an already-Lost lead keeps the recorded reason.
    expect(validateLeadFollowUp({ type: "call", outcome: "no_answer", expectedStage: "lost" }, "lost", now)).toMatchObject({ ok: true, value: { stageChanged: false, lostReason: null, competitorName: null } });
    expect(validateLeadFollowUp({ ...base, lostReason: "price_too_high" }, "contacted", now)).toMatchObject({ ok: false, fields: { lostReason: expect.any(String) } });
  });

  it("parses the body shape strictly", () => {
    expect(leadFollowUpBodySchema.safeParse(base).success).toBe(true);
    expect(leadFollowUpBodySchema.safeParse({ ...base, type: "email" }).success).toBe(false);
    expect(leadFollowUpBodySchema.safeParse({ ...base, occurredAt: now.toISOString() }).success).toBe(false);
    expect(leadFollowUpBodySchema.safeParse({ ...base, note: "x".repeat(281) }).success).toBe(false);
    expect(leadFollowUpBodySchema.safeParse({ ...base, nextActionDate: "2026-02-30" }).success).toBe(false);
    expect(leadFollowUpBodySchema.safeParse({ type: "call", outcome: "reached" }).success).toBe(false);
  });

  it("recognizes only the start-estimate transition", () => {
    expect(isStartEstimateTransition("new_lead", "estimate_in_progress")).toBe(true);
    expect(isStartEstimateTransition("design_meeting", "estimate_in_progress")).toBe(true);
    expect(isStartEstimateTransition("estimate_sent", "estimate_in_progress")).toBe(false);
    expect(isStartEstimateTransition("lost", "estimate_in_progress")).toBe(false);
    expect(isStartEstimateTransition("new_lead", "contacted")).toBe(false);
  });

  it("treats a next action as overdue from the next India day and escalates 48 hours later", () => {
    const due = indiaDateStart("2026-12-14").toISOString();
    expect(isLeadNextActionOverdue(due, new Date("2026-12-14T18:29:00.000Z"))).toBe(false);
    expect(isLeadNextActionOverdue(due, new Date("2026-12-14T18:30:00.000Z"))).toBe(true);
    expect(isLeadNextActionEscalated(due, new Date("2026-12-16T18:29:59.000Z"))).toBe(false);
    expect(isLeadNextActionEscalated(due, new Date("2026-12-16T18:30:00.000Z"))).toBe(true);
    expect(addIndiaDays("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("counts only open leads whose next action Sales chose", () => {
    const due = indiaDateStart("2026-12-14").toISOString();
    expect(leadNextActionCountsAsCritical({ stage: "contacted", nextActionSource: "follow_up", nextActionAt: due }, now)).toBe(true);
    expect(leadNextActionCountsAsCritical({ stage: "new_lead", nextActionSource: "initiation", nextActionAt: due }, now)).toBe(true);
    expect(leadNextActionCountsAsCritical({ stage: "estimate_sent", nextActionSource: "workflow", nextActionAt: due }, now)).toBe(false);
    expect(leadNextActionCountsAsCritical({ stage: "contacted", nextActionSource: null, nextActionAt: due }, now)).toBe(false);
    expect(leadNextActionCountsAsCritical({ stage: "won", nextActionSource: "follow_up", nextActionAt: due }, now)).toBe(false);
    expect(leadNextActionCountsAsCritical({ stage: "lost", nextActionSource: "follow_up", nextActionAt: due }, now)).toBe(false);
    expect(leadNextActionCountsAsCritical({ stage: "contacted", nextActionSource: "follow_up", nextActionAt: indiaDateStart("2026-12-16").toISOString() }, now)).toBe(false);
  });
});
