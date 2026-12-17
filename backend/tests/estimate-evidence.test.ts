import { expect, it } from "vitest";
import { firstSends } from "../src/services/estimate-evidence.js";

const round = { leadId: "lead", estimateId: "estimate", estimateVersion: 1, estimateSnapshot: { total: 10 } };
it("uses the first verified channel per version and preserves that time through retries", () => {
  const portal = new Date(100), delivery = new Date(200), end = new Date(300);
  expect(firstSends(["failed","disabled","queued"].map(deliveryStatus =>
    ({ ...round, deliveryStatus, deliveredAt: delivery })), end)).toEqual([]);
  expect(firstSends([
    { ...round, deliveryStatus: "sent", deliveredAt: delivery },
    { ...round, deliveryStatus: "failed", portalAvailableAt: portal },
    { ...round, estimateVersion: 2, deliveryStatus: "sent", portalAvailableAt: end, deliveredAt: delivery },
    { ...round, estimateVersion: 3, deliveryStatus: "sent", deliveredAt: new Date(400) }
  ], end).map(r => [r.estimateVersion, r.createdAt])).toEqual([[1, portal], [2, delivery]]);
});
