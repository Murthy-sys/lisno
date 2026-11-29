import { describe, expect, it } from "vitest";
import { designSignoffDigest, designSignoffSchema } from "../src/domain/design-signoff.js";

describe("designer signoff command", () => {
  const command = { expectedReviewRoundId: "round-1", expectedDesignPlanVersion: 1,
    expectedDesignLifecycleVersion: 0, expectedSourceDigest: "a".repeat(64), expectedAssignmentDigest: "b".repeat(64),
    confirmation: true, note: null, idempotencyKey: "signoff-key-1" };
  it("requires an explicit declaration and source concurrency tokens", () => {
    expect(designSignoffSchema.safeParse(command).success).toBe(true);
    expect(designSignoffSchema.safeParse({ ...command, confirmation: false }).success).toBe(false);
    expect(designSignoffSchema.safeParse({ ...command, expectedSourceDigest: "" }).success).toBe(false);
    expect(designSignoffSchema.safeParse({ ...command, signerId: "another-designer" }).success).toBe(false);
    expect(designSignoffSchema.safeParse({ ...command, note: "x".repeat(2001) }).success).toBe(false);
  });
  it("digests immutable evidence independently of object property order", () => {
    expect(designSignoffDigest({ a: 1, nested: { b: 2, c: 3 } })).toBe(designSignoffDigest({ nested: { c: 3, b: 2 }, a: 1 }));
    expect(designSignoffDigest({ revisions: ["r1", "r2"] })).not.toBe(designSignoffDigest({ revisions: ["r2", "r1"] }));
  });
});
