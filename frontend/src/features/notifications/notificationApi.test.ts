import { describe, expect, it, vi } from "vitest";
import { tokenStorage } from "../../api/client";
import { notificationApi, notificationPath, type ProjectNotification } from "./notificationApi";

describe("notification acknowledgement contract", () => {
  it.each([["vendor", "/vendor"], ["finance_head", "/finance/projects/project-a"]] as const)("routes %s vendor request alerts to the correct workspace", (recipientRole, path) => {
    const alert = { type: "vendor.payment.updated", projectId: "project-a", vendorPayment: { requestId: "request-a", vendorId: "vendor-a", recipientRole } } as ProjectNotification;
    expect(notificationPath(alert)).toBe(path);
  });
  it("does not guess a recipient for malformed vendor request alerts", () => {
    expect(notificationPath({ type: "vendor.payment.updated", projectId: "project-a" } as ProjectNotification)).toBeUndefined();
  });
  it.each([
    ["client", "/client/projects/project-a#pmc-payments"],
    ["vendor", "/vendor#pmc-payments"],
    ["procurement", "/procurement/projects/project-a#pmc-payments"]
  ] as const)("routes %s payment alerts to the payment panel", (recipientRole, path) => {
    const alert = { type: "pmc.payment.updated", projectId: "project-a", pmcPayment: { requestId: "request-a", vendorId: "vendor-a", recipientRole } } as ProjectNotification;
    expect(notificationPath(alert)).toBe(path);
  });
  it.each([
    ["client", "/client/projects/project-a#pmc-awards"],
    ["procurement", "/procurement/projects/project-a"]
  ] as const)("routes %s award alerts to the award workspace", (recipientRole, path) => {
    const alert = {type: "pmc.award.updated", projectId: "project-a", pmcAward: {awardId: "award-a", proposalRevisionId: "revision-a", clientId: "client-a", recipientRole}} as ProjectNotification;
    expect(notificationPath(alert)).toBe(path);
  });
  it.each([undefined, 7])("sends the displayed routing version %s without changing legacy reads", async version => {
    tokenStorage.set("synthetic-notification-contract-session");
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ data: { id: "notification/a" } }));
    const controller = new AbortController();
    await notificationApi.read("notification/a", version, controller.signal);
    expect(fetch).toHaveBeenCalledWith("/api/v1/notifications/notification%2Fa/read", expect.objectContaining({
      method: "PUT", body: JSON.stringify(version === undefined ? {} : { routingMessageVersion: version }), signal: controller.signal
    }));
    expect(new Headers(fetch.mock.calls[0][1]?.headers).get("Authorization")).toBe("Bearer synthetic-notification-contract-session");
  });
});
