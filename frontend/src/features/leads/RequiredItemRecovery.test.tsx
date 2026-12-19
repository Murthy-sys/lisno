import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { updateConfiguredLinePricing } from "./configuredEstimate";
import { componentDraftFixture } from "./estimateComponentPricing.testFixtures";
import type { EstimatorRequiredSelection } from "./estimatorRecommendationSelection";
import { RequiredItemRecovery } from "./RequiredItemRecovery";

it("keeps methods on the same tier distinct and only applies an explicit choice after refresh", async () => {
  const user = userEvent.setup();
  const item = componentDraftFixture();
  const pmc = updateConfiguredLinePricing(item, { classification: "special", pricingMode: "pmc" });
  const subVendor = updateConfiguredLinePricing(item, { classification: "standard", pricingMode: "sub_vendor" });
  const selection: EstimatorRequiredSelection = {
    lines: [], addedBasketIds: new Set(), issues: ["Required item needs review"],
    recovery: [{
      key: item.key, roomId: item.roomId, roomName: item.roomName, itemName: item.mainLineName,
      basketName: item.mainBasketName, reason: "Choose an available tier and pricing method.",
      sources: [{ id: "source", name: "Wardrobe" }], choices: [pmc, subVendor]
    }]
  };
  const props = { selection, onResolve: vi.fn(), onRefresh: vi.fn(), onReview: vi.fn() };
  const { rerender } = render(<RequiredItemRecovery {...props} busy />);
  expect(screen.getByText("Bedroom · Joinery · Main Line A")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Add Main Line A with Signature · PMC" })).toBeDisabled();
  const option = screen.getByRole("button", { name: "Add Main Line A with Signature · Sub-Vendor" });
  await user.click(option);
  rerender(<RequiredItemRecovery {...props} busy={false} />);
  expect(props.onResolve).not.toHaveBeenCalled();
  await user.click(option);
  expect(props.onResolve).toHaveBeenCalledTimes(1);
  expect(props.onResolve).toHaveBeenCalledWith(subVendor);
});
