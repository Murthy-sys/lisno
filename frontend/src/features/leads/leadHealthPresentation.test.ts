import { describe, expect, it } from "vitest";

import { LEAD_STAGES } from "../../../../shared/leads/leadFollowUp";
import type { LeadHealth } from "../../../../shared/leads/leadHealth";
import { leadStageLabels, leadStageOrder } from "./leadFollowUpPresentation";
import { leadHealthFactorRows, leadHealthLabel, leadHealthSummary, noScoreReason, redDecisionDays } from "./leadHealthPresentation";

const health: LeadHealth = {
  score: 46, band: "amber", factors: { sla: 24, frequency: 12.5, interactionType: 8, progress: 0 },
  bandSince: "2026-12-03T06:00:00.000Z", progressBasis: "default", calculatedAt: "2026-12-17T03:30:00.000Z"
};

describe("lead health presentation", () => {
  it("names the band in words with the stored score", () => {
    expect(leadHealthLabel(health)).toBe("Amber 46");
    expect(leadHealthLabel({ band: "green", score: 100 })).toBe("Green 100");
    expect(leadHealthLabel({ band: "red", score: 0 })).toBe("Red 0");
  });

  it("summarises a row: score for scored leads, “no score” for active unscored leads, nothing for Nurture and closed leads", () => {
    expect(leadHealthSummary({ stage: "contacted", health })).toEqual({ kind: "scored", band: "amber", label: "Amber 46" });
    expect(leadHealthSummary({ stage: "negotiation", health: null })).toEqual({ kind: "unscored" });
    expect(leadHealthSummary({ stage: "new_lead" })).toEqual({ kind: "unscored" });
    for (const stage of ["nurture", "won", "lost"] as const) {
      expect(leadHealthSummary({ stage, health: null })).toBeNull();
      // A score left over from before the lead was parked or closed is not shown on the row.
      expect(leadHealthSummary({ stage, health })).toBeNull();
    }
  });

  it("lists the four factors against their maximum points, in order", () => {
    expect(leadHealthFactorRows(health).map(({ label, value }) => `${label} ${value}`)).toEqual([
      "SLA adherence 24 / 30", "Interaction frequency 12.5 / 25", "Interaction type 8 / 20", "Progress 0 / 25"
    ]);
  });

  it("gives a reason for every unscored case", () => {
    expect(noScoreReason("nurture")).toMatch(/Nurture are not scored/);
    expect(noScoreReason("won")).toBe("Won and Lost leads are not scored.");
    expect(noScoreReason("lost")).toBe("Won and Lost leads are not scored.");
    expect(noScoreReason("contacted")).toBe("The score will appear after the next health calculation.");
  });

  it("asks for a decision from exactly 14 days Red, and never for other bands or missing dates", () => {
    const now = new Date("2026-12-17T06:00:00.000Z");
    const red = { ...health, band: "red" as const };
    expect(redDecisionDays(red, now)).toBe(14);
    expect(redDecisionDays({ ...red, bandSince: "2026-12-03T06:00:00.001Z" }, now)).toBeNull();
    expect(redDecisionDays({ ...red, bandSince: "2026-11-17T06:00:00.000Z" }, now)).toBe(30);
    expect(redDecisionDays(health, now)).toBeNull();
    expect(redDecisionDays({ ...health, band: "green" }, now)).toBeNull();
    expect(redDecisionDays({ ...red, bandSince: "not a date" }, now)).toBeNull();
    expect(redDecisionDays(null, now)).toBeNull();
    expect(redDecisionDays(undefined, now)).toBeNull();
  });

  it("labels every backend stage, with Nurture after Negotiation and before the closed stages", () => {
    expect(leadStageOrder).toEqual(LEAD_STAGES);
    for (const stage of LEAD_STAGES) expect(leadStageLabels[stage]).toBeTruthy();
    expect(leadStageLabels.nurture).toBe("Nurture");
    expect(leadStageOrder.slice(-4)).toEqual(["negotiation", "nurture", "won", "lost"]);
  });
});
