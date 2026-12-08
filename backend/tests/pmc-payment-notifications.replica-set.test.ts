import { notifyPmcAwardTransition } from "../src/services/pmc-award-notifications.service.js";
import { ProcurementBasketAwardModel, ProcurementBasketAwardRevisionModel } from "../src/models/ProcurementBasketTender.js";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import mongoose from "mongoose";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";
import { chatModels, insertChatMongoFixture } from "./helpers/project-chat-mongo.js";
import { CHAT_NOW } from "./helpers/project-chat.js";
import { ChatNotificationModel } from "../src/models/ChatNotification.js";
import { PmcPaymentRequestModel } from "../src/models/PmcPaymentRequest.js";
import { ProjectModel } from "../src/models/Project.js";
import { notifyPmcPaymentTransition } from "../src/services/pmc-payment-notifications.service.js";
import { createNotificationService } from "../src/services/notifications.service.js";

let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
beforeAll(async () => {
  replica = await startMongoReplicaSet("pmc-payment-alerts");
  for (const model of [...chatModels, ChatNotificationModel, PmcPaymentRequestModel, ProcurementBasketAwardModel, ProcurementBasketAwardRevisionModel]) await model.syncIndexes();
}, 120_000);
beforeEach(async () => replica.clear());
afterAll(async () => replica?.stop());

it("commits and deduplicates client alerts with payment transitions, and rechecks current project ownership", async () => {
  const f = await insertChatMongoFixture();
  const request = { _id: "request-a", projectId: "a", clientId: "client-a", vendorId: "vendor-a" };
  // Only the immutable identity fields consumed by inbox authorization are needed here.
  await PmcPaymentRequestModel.collection.insertOne(request as never);
  const event = { kind: "requested" as const, request, actor: { id: "procurement", name: "Procurement" }, occurredAt: CHAT_NOW };
  await mongoose.connection.transaction(async session => {
    await notifyPmcPaymentTransition(session, event);
    await notifyPmcPaymentTransition(session, event);
  });
  await expect(mongoose.connection.transaction(async session => {
    await notifyPmcPaymentTransition(session, { ...event, request: { ...request, _id: "rolled-back" } });
    throw new Error("rollback");
  })).rejects.toThrow("rollback");
  expect(await ChatNotificationModel.countDocuments({ type: "pmc.payment.updated" })).toBe(1);
  const notifications = createNotificationService({ repository: f.chatRepository, clock: f.clock });
  const page = await notifications.list(f.actor("client-a"), {});
  expect(page).toMatchObject({ unreadCount: 1, pagination: { total: 1 }, items: [{ type: "pmc.payment.updated", pmcPayment: { requestId: "request-a" } }] });
  expect((await notifications.list(f.actor("client-b"), {})).items).toEqual([]);
  await ProjectModel.updateOne({ _id: "a" }, { $set: { clientId: "client-b" } });
  expect((await notifications.list(f.actor("client-a"), {})).unreadCount).toBe(0);
  await expect(notifications.read(f.actor("client-a"), page.items[0]!.id)).rejects.toMatchObject({ status: 404 });
});

it("publishes Client-only award review alerts atomically and revokes reassigned Client access", async () => {
  const f = await insertChatMongoFixture();
  await ProcurementBasketAwardModel.collection.insertOne({_id: "award-a", projectId: "a"} as never);
  await ProcurementBasketAwardRevisionModel.collection.insertOne({_id: "proposal-a", awardId: "award-a", approvalRoute: "client", clientId: "client-a"} as never);
  const event = {projectId: "a", awardId: "award-a", proposalRevisionId: "proposal-a", clientId: "client-a", kind: "requested" as const, actor: {id: "procurement", name: "Procurement"}, occurredAt: CHAT_NOW};
  await mongoose.connection.transaction(async session => {await notifyPmcAwardTransition(session, event); await notifyPmcAwardTransition(session, event);});
  await expect(mongoose.connection.transaction(async session => {await notifyPmcAwardTransition(session, {...event, proposalRevisionId: "rollback"}); throw new Error("rollback");})).rejects.toThrow("rollback");
  expect(await ChatNotificationModel.countDocuments({type: "pmc.award.updated"})).toBe(1);
  const service = createNotificationService({repository: f.chatRepository, clock: f.clock});
  const page = await service.list(f.actor("client-a"), {});
  expect(page.items).toHaveLength(1);
  expect(page.items[0]).toMatchObject({type: "pmc.award.updated", pmcAward: {awardId: "award-a"}});
  expect((await service.list(f.actor("client-b"), {})).items).toEqual([]);
  await ProjectModel.updateOne({_id: "a"}, {$set: {clientId: "client-b"}});
  expect((await service.list(f.actor("client-a"), {})).items).toEqual([]);
  await expect(service.read(f.actor("client-a"), page.items[0]!.id)).rejects.toMatchObject({status: 404});
});
