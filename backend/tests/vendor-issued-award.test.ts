import { describe, expect, it } from "vitest";
import { validIssuedAward } from "../src/services/vendor-payment-requests/issued-award.js";
const order = { _id: "order", projectId: "project", vendorId: "vendor", orderNumber: "WO-1", status: "approved", approvedRevisionId: "revision", approvedRevision: 2, approvedTotalPaise: 11800, tenderAwardId: "award" };
const line = { id: "line", sourceLineItemKey: "source", itemName: "Work", roomName: "Room", netPaise: 10000, gstPaise: 1800, totalPaise: 11800 };
const revision = { _id: "revision", projectId: "project", orderId: "order", vendorId: "vendor", orderNumber: "WO-1", revision: 2, tenderAwardId: "award", netPaise: 10000, gstPaise: 1800, totalPaise: 11800, lines: [line] };
const award = { _id: "award", projectId: "project", vendorId: "vendor", status: "issued", issuedPurchaseOrderId: "order" };
describe("independent issued award display authority", () => {
  it("accepts reconciled issued money without payment split or milestone metadata", () => expect(validIssuedAward(order, revision, award)).toBe(true));
  it("rejects wrong revision identity, stale or cancelled awards and wrong vendor/project linkage", () => {
    for (const patch of [{ projectId: "other" }, { vendorId: "other" }, { orderId: "other" }, { _id: "other" }, { revision: 1 }, { tenderAwardId: "other" }]) expect(validIssuedAward(order, { ...revision, ...patch }, award)).toBe(false);
    for (const patch of [{ status: "draft" }, { cancelledAt: new Date() }, { approvedRevisionId: "superseded" }]) expect(validIssuedAward({ ...order, ...patch }, revision, award)).toBe(false);
    for (const patch of [{ projectId: "other" }, { vendorId: "other" }, { issuedPurchaseOrderId: "other" }, { status: "approved" }]) expect(validIssuedAward(order, revision, { ...award, ...patch })).toBe(false);
  });
  it("rejects unsafe, negative, duplicate and unreconciled line or aggregate amounts", () => {
    for (const patch of [{ netPaise: -1 }, { totalPaise: 11801 }, { gstPaise: 1.5 }, { totalPaise: Number.MAX_SAFE_INTEGER }, { id: "" }]) expect(validIssuedAward(order, { ...revision, lines: [{ ...line, ...patch }] }, award)).toBe(false);
    const half = { ...line, netPaise: 5000, gstPaise: 900, totalPaise: 5900 };
    expect(validIssuedAward(order, { ...revision, lines: [half, half] }, award)).toBe(false);
    expect(validIssuedAward(order, { ...revision, lines: [half, { ...half, id: "second-line" }] }, award)).toBe(true);
    for (const lines of [[], null]) expect(validIssuedAward(order, { ...revision, lines }, award)).toBe(false);
    expect(validIssuedAward(order, { ...revision, netPaise: 9999 }, award)).toBe(false);
    expect(validIssuedAward({ ...order, approvedTotalPaise: 11801 }, revision, award)).toBe(false);
  });
});
