import { describe, expect, it } from "vitest";
import { CHAT_NOW, chatFixtureData, chatUser } from "./helpers/project-chat.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createMemoryProjectChatRepository } from "../src/repositories/project-chat-memory.js";
import { createNotificationService } from "../src/services/notifications.service.js";
import { hasPermission } from "../src/domain/authorization.js";
import type { ChatActor } from "../src/contracts/project-chat.js";
import type { NotificationRecord } from "../src/repositories/notifications.js";

async function fixture() {
  const data = chatFixtureData();
  data.seed.users.push({ ...chatUser("vendor-a", "vendor"), vendorId: "va" });
  data.workflowTasks.push({ id: "proc-a", projectId: "a", estimateId: "estimate-a", kind: "procurement", assigneeRole: "procurement", assigneeUserId: "procurement" });
  const app = createMemoryRepository(data.seed);
  const requests = [{ id: "request-a", projectId: "a", clientId: "client-a", vendorId: "va" }, { id: "request-b", projectId: "b", clientId: "client-b", vendorId: "vb" }];
  const awards = [{id: "award-a", projectId: "a"}, {id: "award-b", projectId: "b"}];
  const proposals = [{id: "proposal-a", awardId: "award-a", approvalRoute: "client", clientId: "client-a"}, {id: "proposal-b", awardId: "award-b", approvalRoute: "client", clientId: "client-b"}];
  const activeVendors = ["va", "vb"];
  const repository = createMemoryProjectChatRepository(app, { estimates: data.estimates, workflowTasks: data.workflowTasks, pmcAwards: awards, pmcAwardProposals: proposals, pmcPaymentRequests: requests, pmcActiveVendorIds: activeVendors });
  const service = createNotificationService({ repository, clock: () => new Date(CHAT_NOW) });
  const actor = (id: string): ChatActor => ({ id, role: data.seed.users.find(user => user.id === id)!.role, sessionVersion: 1, expiresAt: Date.parse(CHAT_NOW) / 1000 + 3600 });
  async function insert(id: string, recipientId: string, requestId = "request-a", role = actor(recipientId).role) {
    const request = requests.find(row => row.id === requestId)!;
    const record: NotificationRecord = { id, recipientId, type: "pmc.payment.updated", projectId: request.projectId, projectName: request.projectId,
      messageId: id, actor: { id: "procurement", name: "Procurement" }, excerpt: "Payment updated", createdAt: CHAT_NOW, readAt: null,
      pmcPayment: { requestId, vendorId: request.vendorId, recipientRole: role as "client" | "vendor" | "procurement" },
      email: { status: "disabled", attempts: 0, nextAttemptAt: null, leaseToken: null, leaseExpiresAt: null, deliveredAt: null, failureCode: null } };
    await repository.mutate(tx => tx.insertNotification(record));
  }
  async function insertAward(id: string, recipientId: string, index = 0) {
    const proposal = proposals[index]!, award = awards[index]!;
    await repository.mutate(tx => tx.insertNotification({id, recipientId, type: "pmc.award.updated", projectId: award.projectId,
      projectName: award.projectId, messageId: id, actor: {id: "procurement", name: "Procurement"}, excerpt: "Review vendor award", createdAt: CHAT_NOW, readAt: null,
      pmcAward: {awardId: award.id, proposalRevisionId: proposal.id, clientId: proposal.clientId, recipientRole: actor(recipientId).role as "client" | "procurement"},
      email: {status: "disabled", attempts: 0, nextAttemptAt: null, leaseToken: null, leaseExpiresAt: null, deliveredAt: null, failureCode: null}}));
  }
  return { ...data, awards, proposals, insertAward, app, repository, service, actor, insert, requests, activeVendors };
}

describe("PMC payment inbox scope", () => {
  it("keeps request, receipt and acknowledgement permissions with their respective roles", () => {
    for (const role of ["client", "vendor", "procurement", "finance_head", "designer"] as const) {
      expect(hasPermission(role, "pmc.payments.approve"), role).toBe(role === "client");
      expect(hasPermission(role, "pmc.awards.approve"), role).toBe(role === "client");
      expect(hasPermission(role, "pmc.payments.request"), role).toBe(role === "procurement");
      expect(hasPermission(role, "pmc.payments.submit"), role).toBe(role === "client");
      expect(hasPermission(role, "pmc.payments.acknowledge"), role).toBe(role === "vendor");
    }
  });
  it("shows only current client requests, with recipient-isolated reads and counts", async () => {
    const f = await fixture();
    await f.insert("own", "client-a"); await f.insert("other-project", "client-a", "request-b");
    expect(await f.service.list(f.actor("client-a"), {})).toMatchObject({ unreadCount: 1, pagination: { total: 1 }, items: [{ id: "own" }] });
    await expect(f.service.read(f.actor("client-b"), "own")).rejects.toMatchObject({ status: 404 });
    await f.service.read(f.actor("client-a"), "own");
    expect((await f.service.list(f.actor("client-a"), {})).unreadCount).toBe(0);
    f.requests[0]!.clientId = "client-b";
    expect((await f.service.list(f.actor("client-a"), {})).pagination.total).toBe(0);
    await expect(f.service.read(f.actor("client-a"), "own")).rejects.toMatchObject({ status: 404 });
  });
  it("allows the bound active vendor without granting project chat", async () => {
    const f = await fixture();
    expect(hasPermission("vendor", "notifications.read")).toBe(true);
    expect(hasPermission("vendor", "chat.read")).toBe(false);
    await f.insert("own", "vendor-a"); await f.insert("other-vendor", "vendor-a", "request-b");
    expect((await f.service.list(f.actor("vendor-a"), {})).items.map(row => row.id)).toEqual(["own"]);
    f.activeVendors.splice(0, 1);
    expect((await f.service.list(f.actor("vendor-a"), {})).unreadCount).toBe(0);
    await expect(f.service.read(f.actor("vendor-a"), "own")).rejects.toMatchObject({ status: 404 });
  });
  it("revokes procurement notifications when its current assignment changes", async () => {
    const f = await fixture(); await f.insert("own", "procurement");
    expect((await f.service.list(f.actor("procurement"), {})).items).toHaveLength(1);
    f.workflowTasks.find(row => row.id === "proc-a")!.assigneeUserId = "someone-else";
    expect((await f.service.list(f.actor("procurement"), {})).items).toHaveLength(0);
    await expect(f.service.read(f.actor("procurement"), "own")).rejects.toMatchObject({ status: 404 });
  });
  it("does not leak PMC alerts through normal project-chat membership", async () => {
    const f = await fixture(); await f.insert("wrong-role", "designer-a", "request-a", "client");
    expect((await f.service.list(f.actor("designer-a"), {})).pagination.total).toBe(0);
    await expect(f.service.read(f.actor("designer-a"), "wrong-role")).rejects.toMatchObject({ status: 404 });
  });
});

describe("PMC award inbox scope", () => {
  it("filters another project's award and revokes access when frozen Client changes", async () => {
    const f = await fixture();
    await f.insertAward("own-award", "client-a"); await f.insertAward("other-award", "client-a", 1);
    expect((await f.service.list(f.actor("client-a"), {})).items.map(row => row.id)).toEqual(["own-award"]);
    await expect(f.service.read(f.actor("client-a"), "other-award")).rejects.toMatchObject({status: 404});
    f.proposals[0]!.clientId = "client-b";
    expect((await f.service.list(f.actor("client-a"), {})).items).toEqual([]);
  });
  it("keeps award alerts out of staff chat and follows current Procurement assignment", async () => {
    const f = await fixture();
    await f.insertAward("staff-award", "designer-a"); await f.insertAward("buyer-award", "procurement");
    expect((await f.service.list(f.actor("designer-a"), {})).items).toEqual([]);
    await expect(f.service.read(f.actor("designer-a"), "staff-award")).rejects.toMatchObject({status: 404});
    expect((await f.service.list(f.actor("procurement"), {})).items).toHaveLength(1);
    f.workflowTasks.find(row => row.id === "proc-a")!.assigneeUserId = "someone-else";
    expect((await f.service.list(f.actor("procurement"), {})).items).toEqual([]);
  });
});
