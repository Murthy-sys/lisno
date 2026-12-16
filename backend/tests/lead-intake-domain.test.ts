import { describe, expect, it } from "vitest";
import { z } from "zod";

import { initiationNextActionTypeSchema, leadSiteColumnsShape, projectInitiationMetadataShape, readProjectInitiationMetadata } from "../src/domain/project-initiation-metadata.js";

const intake = z.object({ ...projectInitiationMetadataShape, ...leadSiteColumnsShape }).strict();

describe("lead intake site and scope rules", () => {
  it("accepts a complete intake and normalises empty text to null", () => {
    const parsed = intake.parse({ siteAddress: " 12 MG Road ", builder: "Brigade Sanctuary", areaSqft: 1450, possessionDate: "2027-03-31",
      roomsInScope: ["kitchen", "master_bedroom"], decisionMakers: "", referredByName: "Mr Rao", leadTemperature: "hot", budgetBand: "20_30l" });
    expect(parsed).toMatchObject({ siteAddress: "12 MG Road", decisionMakers: null, roomsInScope: ["kitchen", "master_bedroom"], leadTemperature: "hot", budgetBand: "20_30l" });
  });

  it("rejects unknown and repeated rooms", () => {
    expect(intake.safeParse({ roomsInScope: ["garage"] }).success).toBe(false);
    expect(intake.safeParse({ roomsInScope: ["kitchen", "kitchen"] }).success).toBe(false);
  });

  it("keeps carpet area a whole number within range", () => {
    for (const areaSqft of [99, 50_001, 1200.5, -1]) expect(intake.safeParse({ areaSqft }).success).toBe(false);
    for (const areaSqft of [100, 50_000, null]) expect(intake.safeParse({ areaSqft }).success).toBe(true);
  });

  it("validates dates, keys and lengths", () => {
    expect(intake.safeParse({ possessionDate: "2027-02-30" }).success).toBe(false);
    expect(intake.safeParse({ possessionDate: "2020-01-15" }).success).toBe(true);
    expect(intake.safeParse({ leadTemperature: "lukewarm" }).success).toBe(false);
    expect(intake.safeParse({ budgetBand: "15-20" }).success).toBe(false);
    expect(intake.safeParse({ siteAddress: "x".repeat(301) }).success).toBe(false);
    expect(intake.safeParse({ builder: "x".repeat(201) }).success).toBe(false);
    expect(intake.safeParse({ decisionMakers: "x".repeat(301) }).success).toBe(false);
    expect(intake.safeParse({ referredByName: "x".repeat(121) }).success).toBe(false);
  });

  it("offers only the three creation next actions", () => {
    for (const value of ["call", "site_visit", "design_meeting"]) expect(initiationNextActionTypeSchema.safeParse(value).success).toBe(true);
    for (const value of ["send_estimate", "whatsapp", "Estimation"]) expect(initiationNextActionTypeSchema.safeParse(value).success).toBe(false);
  });

  it("reads older records with the new values empty", () => {
    expect(readProjectInitiationMetadata({ nativePlace: "Pune" })).toMatchObject({ siteAddress: null, possessionDate: null, roomsInScope: [],
      decisionMakers: null, referredByName: null, leadTemperature: null, budgetBand: null });
  });
});
