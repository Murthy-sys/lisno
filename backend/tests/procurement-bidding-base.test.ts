import { describe, expect, it } from "vitest";
import { createProcurementBiddingBase } from "../src/domain/procurement-bidding-base.js";
import { publicProcurementBiddingBase, type ProcurementBiddingBaseReady } from "../src/contracts/procurement-bidding-base.js";

const provenance = { sourceLineItemKey: "room-a:paint", mainLineId: "paint", revisionId: "draft-2",
  revisionDigest: "a".repeat(64), modeDecisionId: "saved-mode", modeDecisionVersion: 3 };
const make = (mode: "sub_vendor" | "in_house", components: ProcurementBiddingBaseReady["provenance"]["components"], quantity = "1500") =>
  createProcurementBiddingBase({ mode, quantity, quantityScale: 3, uomCode: "SQFT", sourceKind: "configuration",
    provenance: { ...provenance, components } });
describe("common Procurement bidding base", () => {
  it("extends common Sub-vendor base independently from selling and quoted values", () => {
    expect(make("sub_vendor", [{ kind: "unit", baseRatePaise: 12000 }])).toMatchObject({
      state: "ready", unitRatePaise: 12000, totalPaise: 18000000, currency: "INR" });
  });
  it("adds Labour and Material exactly once before extending approved quantity", () => {
    expect(make("in_house", [{ kind: "labour", baseRatePaise: 3000 }, { kind: "material", baseRatePaise: 5000 }]))
      .toMatchObject({ state: "ready", unitRatePaise: 8000, totalPaise: 12000000 });
    expect(make("in_house", [{ kind: "labour", baseRatePaise: 1 }, { kind: "material", baseRatePaise: 1 }], "0.5"))
      .toMatchObject({ state: "ready", unitRatePaise: 2, totalPaise: 1 });
  });
  it("keeps unequal selected components and fractional quantities exact", () => {
    expect(make("in_house", [{ componentId: "a", kind: "labour", baseRatePaise: 3000 },
      { componentId: "a", kind: "material", baseRatePaise: 5000 }, { componentId: "b", kind: "labour", baseRatePaise: 100 },
      { componentId: "b", kind: "material", baseRatePaise: 200 }], "1.125"))
      .toMatchObject({ state: "ready", unitRatePaise: 8300, totalPaise: 9338 });
  });
  it.each([
    [], [{ kind: "labour", baseRatePaise: 100 }],
    [{ kind: "labour", baseRatePaise: 100 }, { kind: "labour", baseRatePaise: 100 }, { kind: "material", baseRatePaise: 100 }],
    [{ kind: "labour", baseRatePaise: -1 }, { kind: "material", baseRatePaise: 100 }],
  ] as ProcurementBiddingBaseReady["provenance"]["components"][])("rejects incomplete/duplicate/invalid component bases %#", components => {
    expect(make("in_house", components).state).toBe("unavailable");
  });
  it("fails closed for unsupported quantity and amount overflow", () => {
    expect(make("sub_vendor", [{ kind: "unit", baseRatePaise: 12000 }], "1.0001").state).toBe("unavailable");
    expect(make("sub_vendor", [{ kind: "unit", baseRatePaise: Number.MAX_SAFE_INTEGER }]).state).toBe("unavailable");
  });
  it("allowlists public amounts without private provenance or component breakdowns", () => {
    const result = make("in_house", [{ kind: "labour", baseRatePaise: 3000 }, { kind: "material", baseRatePaise: 5000 }]);
    expect(result.state).toBe("ready");
    const publicResult = publicProcurementBiddingBase(result as ProcurementBiddingBaseReady);
    expect(Object.keys(publicResult).sort()).toEqual(["currency", "mode", "quantity", "totalPaise", "unitRatePaise", "uomCode", "version"].sort());
    expect(JSON.stringify(publicResult)).not.toMatch(/provenance|component|revision|baseRatePaise/);
  });
});
