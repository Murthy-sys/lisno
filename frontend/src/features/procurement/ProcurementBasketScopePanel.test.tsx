import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithQuery } from "../../test/render";
import { ProcurementBasketScopePanel } from "./ProcurementBasketScopePanel";
import type { ProcurementBasketDetail, ProcurementBiddingBaseReady } from "./procurementBasketApi";

vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ user: { role: "procurement" }, authorization: null }) }));

function fixture(mode: "sub_vendor" | "in_house", unitRatePaise: number, totalPaise: number): ProcurementBasketDetail {
  const reference: ProcurementBiddingBaseReady = { state: "ready", version: 1, mode, sourceKind: "configuration",
    unitRatePaise, totalPaise, currency: "INR", quantity: "1500", uomCode: "sq-ft", provenance: {
      sourceLineItemKey: "line", mainLineId: "main", revisionId: "revision", revisionDigest: "a".repeat(64),
      modeDecisionId: "decision", modeDecisionVersion: 1, components: mode === "in_house"
        ? [{ kind: "labour", baseRatePaise: 3000 }, { kind: "material", baseRatePaise: 5000 }] : [{ kind: "unit", baseRatePaise: 12000 }]
    } };
  return { id: "painting", name: "Painting", projectId: "project", classification: "standard", estimateSource: {},
    preparationDigest: "digest", approvedEstimatePaise: 60000000, workingTotalComplete: true, adjustedCostPaise: 90000000,
    lines: [{ sourceLineItemKey: "line", mainLineName: "False ceiling painting", roomName: "Living room", included: true,
      approvedQuantity: "1500", approvedUnit: "sq-ft", approvedAmountPaise: 60000000, source: "configuration", baseUnitRatePaise: 40000,
      biddingReference: reference, projectRate: { version: 0, overridePaise: null }, mode: {
        state: "ready", executionPolicy: { intent: "execution", allowedModes: ["sub_vendor", "in_house"] },
        decision: { id: "decision", version: 1, mode, quantity: "1500" },
        preview: { mode, quantity: "1500", adjustedCostPaise: 90000000, sellingPaise: 100000000 },
        options: [], issues: [], uom: { code: "sq-ft", name: "Square feet" }
      } }] } as unknown as ProcurementBasketDetail;
}
const show = (basket: ProcurementBasketDetail) => renderWithQuery(<ProcurementBasketScopePanel projectId="project" projectName="Example" basket={basket} frozen />);

describe("configured bidding reference presentation", () => {
  it("provides a named keyboard-focusable region for horizontal scope scrolling", () => {
    show(fixture("in_house", 8000, 12000000));
    const region = screen.getByRole("region", { name: "Painting scope items" });
    expect(region).toHaveAttribute("tabindex", "0");
    expect(within(region).getByRole("table")).toBeVisible();
    region.focus();
    expect(region).toHaveFocus();
  });

  it.each([
    ["sub_vendor", 12000, 18000000, "₹120.00", "₹1,80,000.00", "common configured Main Line base"],
    ["in_house", 8000, 12000000, "₹80.00", "₹1,20,000.00", "configured Material + Labour"]
  ] as const)("shows backend %s reference separately from approved and adjusted amounts", (mode, rate, total, rateText, totalText, basis) => {
    show(fixture(mode, rate, total));
    const table = screen.getByRole("table");
    expect(within(table).getByRole("columnheader", { name: "Bidding base per unit" })).toBeVisible();
    expect(within(table).getByRole("cell", { name: rateText })).toBeVisible();
    expect(within(table).getByRole("cell", { name: totalText })).toBeVisible();
    expect(within(table).getByText(`Bidding basis: ${basis}`)).toBeVisible();
    expect(screen.getAllByText("Approved customer total").length).toBeGreaterThan(0);
    expect(within(table).queryByText("₹400.00")).not.toBeInTheDocument();
    expect(within(table).queryByText("₹9,00,000.00")).not.toBeInTheDocument();
  });

  it.each(["absent", "unavailable", "stale"] as const)("does not substitute preview costs when reference is %s", state => {
    const basket = fixture("in_house", 8000, 12000000);
    const line = basket.lines[0]!;
    if (state === "absent") delete line.biddingReference;
    if (state === "unavailable") line.biddingReference = { state: "unavailable", code: "MISSING_MATERIAL", message: "Saved Material base is missing." };
    if (state === "stale" && line.biddingReference?.state === "ready") line.biddingReference.provenance.modeDecisionVersion = 0;
    show(basket);
    expect(screen.getAllByRole("cell", { name: "Unavailable" })).toHaveLength(2);
    expect(screen.queryByRole("cell", { name: "₹80.00" })).not.toBeInTheDocument();
    expect(screen.queryByRole("cell", { name: "₹400.00" })).not.toBeInTheDocument();
    if (state === "unavailable") expect(screen.getByText("Saved Material base is missing.")).toBeVisible();
  });
});
