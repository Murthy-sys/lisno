import { describe, expect, it } from "vitest";
import { calculateMaterialDemand } from "../src/domain/material-demand.js";

const rule = { workUomId: "work-area", materialUnit: "kg", unitsPerWorkUnit: "0.625" };
const work = { workQuantity: "4.2", workUomId: "work-area", consumption: rule };

describe("material demand", () => {
  it("calculates exact consumption before separately applying pack rounding and MOQ", () => {
    expect(calculateMaterialDemand({ ...work, packQuantity: { quantity: "2", unit: "kg" } }))
      .toEqual({ state: "ready", requiredQuantity: "2.625", orderPacks: "2" });
    expect(calculateMaterialDemand({ ...work, packQuantity: { quantity: "2", unit: "kg" }, minimumOrderQuantity: 4 }))
      .toEqual({ state: "ready", requiredQuantity: "2.625", orderPacks: "4" });
    expect(calculateMaterialDemand(work)).toEqual({ state: "ready", requiredQuantity: "2.625", orderPacks: null });
  });

  it("preserves scale beyond the precision of a JavaScript number", () => {
    expect(calculateMaterialDemand({
      ...work, workQuantity: "0.001", consumption: { ...rule, unitsPerWorkUnit: "0.000000000000000001" }
    })).toEqual({ state: "ready", requiredQuantity: "0.000000000000000000001", orderPacks: null });
  });

  it("rejects mismatched work and pack units", () => {
    expect(calculateMaterialDemand({ ...work, workUomId: "different" }))
      .toMatchObject({ state: "unavailable", message: expect.stringContaining("Work unit") });
    expect(calculateMaterialDemand({ ...work, packQuantity: { quantity: "2", unit: "litre" } }))
      .toMatchObject({ state: "unavailable", message: expect.stringContaining("pack unit") });
  });
});
