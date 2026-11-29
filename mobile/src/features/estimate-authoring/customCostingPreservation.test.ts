import type { MobileRuntime } from "../../runtime/createRuntime";
import { buildConfiguredLines, configuredLineAmountPaise, restoreConfiguredLine, updateConfiguredLinePricing } from "./configuredEstimate";
import { parseStaffEstimate, submitStaffEstimate } from "./staffEstimateApi";
import { restoreStaffForm, staffFormInput, validateStaffForm } from "./staffEstimateModel";
import { catalogueFixture, estimateFixture, leadFixture, lifecycleFixture, lineFixture } from "./__tests__/fixtures";
import type { ConfiguredEstimateLine } from "./types";
const approved: ConfiguredEstimateLine = { ...lineFixture, customizationType: "custom", rateSource: "designer_approved", customCostApproval: { decisionId: "decision-a", sourceFingerprint: "source-a" }, amountPaise: 43210, amount: 432.1 };

it("preserves custom provenance and authoritative amounts through refresh and save", () => {
  const saved = estimateFixture({ lineItems: [approved] });
  expect(parseStaffEstimate(saved).lineItems[0]).toMatchObject({ customizationType: "custom", rateSource: "designer_approved", customCostApproval: approved.customCostApproval });
  const form = restoreStaffForm(saved, leadFixture, catalogueFixture);
  expect(configuredLineAmountPaise(form.lines[0]!)).toBe(43210);
  expect(form.lines[0]?.mainLineName).toBe("Oak cabinet");
  expect(staffFormInput(form).lineItems[0]).toMatchObject({ id: lineFixture.id, customizationType: "custom", rateSource: "designer_approved" });
});
it("does not manufacture configured prices for pending custom items", () => {
  const standard = restoreConfiguredLine(lineFixture);
  const custom = updateConfiguredLinePricing(standard, { customizationType: "custom" });
  expect(custom.rateInput).toBe(""); expect(configuredLineAmountPaise(custom)).toBeNull();
  const refreshed = buildConfiguredLines(catalogueFixture, [{ id: lineFixture.roomId, label: lineFixture.roomName }], new Set([lineFixture.mainBasketId]), [custom])[0]!;
  expect(refreshed.customizationType).toBe("custom"); expect(configuredLineAmountPaise(refreshed)).toBeNull();
  const form = restoreStaffForm(estimateFixture({ lineItems: [{ ...approved, customCostApproval: undefined, rateSource: undefined, ratePaise: null, amountPaise: null }] }), leadFixture, catalogueFixture);
  expect(validateStaffForm(form)).toBeNull(); expect(validateStaffForm(form, true)).toContain("Designer cost approval");
});
it("invalidates relevant Custom edits but does not reprice PMC on unrelated changes", () => {
  const custom = restoreConfiguredLine({ ...approved, pricingMode: "pmc" });
  const renamed = updateConfiguredLinePricing(custom, { roomName: "Main kitchen" });
  expect(renamed.customCostApproval).toEqual(approved.customCostApproval); expect(configuredLineAmountPaise(renamed)).toBe(43210);
  const changed = updateConfiguredLinePricing(custom, { quantity: 3 });
  expect(changed.customCostApproval).toBeUndefined(); expect(configuredLineAmountPaise(changed)).toBeNull();
  expect(updateConfiguredLinePricing(custom, { rateInput: "1.00" })).toBe(custom);
});
it("restores Standard pricing without retaining a custom approval", () => {
  const custom = { ...restoreConfiguredLine(approved), modeBaseRatesPaise: { sub_vendor: 25000, pmc: 10000, in_house: 50000 } };
  const standard = updateConfiguredLinePricing(custom, { customizationType: "standard" });
  expect(standard.customCostApproval).toBeUndefined(); expect(standard.rateSource).toBe("configuration"); expect(standard.rateInput).toBe("250");
});
it("preserves V3 lifecycle and sends Sales approval only when explicitly requested", async () => {
  const saved = estimateFixture({ estimation: { ...lifecycleFixture, workflowVersion: 3, pricedRevision: 4, designStartedAt: null }, lineItems: [approved] });
  expect(parseStaffEstimate(saved).estimation?.workflowVersion).toBe(3);
  const post = jest.fn().mockResolvedValue(saved); const runtime = { api: { authenticated: { post } } } as unknown as MobileRuntime;
  await submitStaffEstimate(runtime, "lead-one", 7, true);
  expect(post).toHaveBeenLastCalledWith("/leads/lead-one/estimate/submit", { expectedVersion: 7, approveSales: true });
  await submitStaffEstimate(runtime, "lead-one", 7);
  expect(post).toHaveBeenLastCalledWith("/leads/lead-one/estimate/submit", { expectedVersion: 7 });
});
