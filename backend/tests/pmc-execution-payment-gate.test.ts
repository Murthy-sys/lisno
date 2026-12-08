import { defaultExecutionDaily } from "../src/services/vendor-execution-projection.js";
import { defaultExecutionPolicy } from "../src/domain/vendor-execution.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClientSession } from "mongoose";
vi.mock("../src/services/pmc-client-payments/readiness.js", () => ({ readPmcExecutionPaymentReadiness: vi.fn() }));
import { readPmcExecutionPaymentReadiness } from "../src/services/pmc-client-payments/readiness.js";
import { VendorExecutionStateModel } from "../src/models/VendorExecutionState.js";
import { assertExecutionEditable } from "../src/services/vendor-execution.service.js";
import { authorizationCurrent, paymentActions } from "../src/services/procurement-payments/projection.js";
const session = {} as ClientSession;
const assignment = { _id: "assignment", projectId: "project-a", orderId: "order-a", sourceLineItemKey: "line-a" };
beforeEach(() => vi.restoreAllMocks());
describe("PMC actual execution payment gate", () => {
  it("blocks implicit start before querying execution state when advance is not acknowledged", async () => {
    vi.mocked(readPmcExecutionPaymentReadiness).mockResolvedValue({ applicable: true, ready: false, requiredAdvancePaise: 10000, acknowledgedAdvancePaise: 9999, blockers: [{ code: "PMC_ADVANCE_ACKNOWLEDGEMENT_REQUIRED", message: "Advance pending" }] });
    const lookup = vi.spyOn(VendorExecutionStateModel, "findById");
    await expect(assertExecutionEditable(assignment, session)).rejects.toMatchObject({ code: "PMC_ADVANCE_ACKNOWLEDGEMENT_REQUIRED" });
    expect(lookup).not.toHaveBeenCalled();
    expect(readPmcExecutionPaymentReadiness).toHaveBeenCalledWith("project-a", "order-a", session, "line-a");
  });
  it.each([true, false])("preserves execution state validation once payment is ready (PMC=%s)", async applicable => {
    vi.mocked(readPmcExecutionPaymentReadiness).mockResolvedValue({ applicable, ready: true, requiredAdvancePaise: 0, acknowledgedAdvancePaise: 0, blockers: [] });
    vi.spyOn(VendorExecutionStateModel, "findById").mockReturnValue({ session: () => ({ lean: async () => ({ status: "not_started", hold: null }) }) } as never);
    await expect(assertExecutionEditable(assignment, session)).resolves.toBeUndefined();
  });
});
describe("PMC Finance scope protection", () => {
  it("invalidates a whole-order authorization exceeding the internal allocation", () => {
    const source = { available: true, order: { approvedRevisionId: "rev" }, proposal: { _id: "proposal" }, assessment: null, milestones: [{ id: "advance", amountPaise: 1000 }] };
    const rows = { authorization: { orderRevisionId: "rev", proposalRevisionId: "proposal", basis: "advance", allocations: [{ milestoneId: "advance", grossPaise: 1001 }] } };
    expect(authorizationCurrent(source as never, rows as never)).toBe(false);
    rows.authorization.allocations[0]!.grossPaise = 1000;
    expect(authorizationCurrent(source as never, rows as never)).toBe(true);
  });
  it("offers only historical correction actions when source cannot authorize Finance payment", () => {
    expect(paymentActions("finance_head", false, { sourceAvailable: false, openingReconciliation: null } as never)).toEqual(["reverse", "resolve_correction"]);
    expect(paymentActions("procurement", false, { sourceAvailable: false } as never)).toEqual(["request_correction"]);
  });
});


it("keeps default daily projection not due on a delayed PMC acknowledgement day", async () => {
  const at = new Date("2026-10-12T14:00:00Z");
  vi.mocked(readPmcExecutionPaymentReadiness).mockResolvedValue({ applicable: true, ready: true, requiredAdvancePaise: 10000, acknowledgedAdvancePaise: 10000, advanceAcknowledgedAt: at.toISOString(), blockers: [] });
  expect(await defaultExecutionDaily(assignment, { reportingStartsOn: "2026-10-09", status: "in_progress" }, defaultExecutionPolicy("project-a", at), at, session)).toEqual({ localDate: "2026-10-12", state: "not_due", dueAt: null, reportedAt: null });
});
