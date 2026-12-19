import { describe, expect, it } from "vitest";
import { clientEstimateDescription, clientEstimateItemName } from "../src/domain/estimate-client-description.js";

describe("customer estimate wording", () => {
  it.each([undefined, null, "  ", "Temporary item", " MAIN_LINE ", "Custom Item", "Estimate item"])(
    "requires a meaningful work name before issue (%s)", name => {
      expect(clientEstimateItemName(name)).toBeUndefined();
    }
  );

  it("keeps genuine names and specifications, even when the work is temporary", () => {
    expect(clientEstimateDescription({ mainLineName: " Temporary site protection ", specification: " Removable covering " }))
      .toEqual({ name: "Temporary site protection", specification: "Removable covering" });
  });

  it("can read a formerly unnamed snapshot without exposing internal references or changing the source", () => {
    const line = Object.freeze({ mainLineName: "Temporary item", catalogueId: "private-id", specification: "Concealed lighting" });
    expect(clientEstimateDescription(line)).toEqual({ name: "Concealed lighting", specification: undefined });
    expect(clientEstimateDescription({ catalogueId: line.catalogueId }).name).toBe("Description unavailable");
  });
});
