import { describe, expect, it } from "vitest";
import { estimateRevisionApprover } from "../src/domain/estimate-existing-item-revision.js";

describe("existing estimate item approval routing", () => {
  it.each([
    [100_000, 100_499, "estimator_sales"],
    [100_000, 99_501, "estimator_sales"],
    [100_000, 100_500, "super_admin"],
    [100_000, 99_500, "super_admin"],
    [100_000, 100_501, "super_admin"],
    [100_000, 99_499, "super_admin"],
    [300_000, 300_501, "estimator_sales"],
    [300_000, 298_500, "super_admin"],
    [100_000, 100_000, "estimator_sales"],
    [0, 0, "estimator_sales"],
    [0, 1, "super_admin"],
    [100_000, 0, "super_admin"],
    [8_000_000_000_000_000, 8_039_999_999_999_999, "estimator_sales"],
    [8_000_000_000_000_000, 8_040_000_000_000_000, "super_admin"]
  ] as const)("routes a subtotal change from %i to %i to %s", (original, proposed, role) => {
    expect(estimateRevisionApprover(original, proposed)).toBe(role);
  });

  it.each([[-1, 0], [0, -1], [1.01, 2], [2, Number.NaN], [0, Number.MAX_SAFE_INTEGER + 1]])(
    "rejects invalid paise values (%s, %s)",
    (original, proposed) => {
      expect(() => estimateRevisionApprover(original, proposed)).toThrow();
    }
  );
});
