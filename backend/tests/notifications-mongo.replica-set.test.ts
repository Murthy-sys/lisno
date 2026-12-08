import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";

import { AuditEventModel } from "../src/models/AuditEvent.js";
import { ChatNotificationModel } from "../src/models/ChatNotification.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { EstimateExistingItemRevisionModel } from "../src/models/EstimateExistingItemRevision.js";
import { ProjectAccessGrantModel } from "../src/models/ProjectAccessGrant.js";
import { ProjectModel } from "../src/models/Project.js";
import { ProjectChatExclusionModel } from "../src/models/ProjectChatAction.js";
import { UserModel } from "../src/models/User.js";
import {
  ProjectChatEventModel,
  ProjectChatMessageModel,
  ProjectChatOperationModel,
  ProjectChatStateModel
} from "../src/models/ProjectChat.js";
import type { NotificationEmail, NotificationRecord } from "../src/repositories/notifications.js";
import { createMongoProjectChatRepository } from "../src/repositories/project-chat-mongo.js";
import { createNotificationService } from "../src/services/notifications.service.js";
import { recordEstimateChangeNotifications } from "../src/services/estimate-change-notifications.service.js";
import { createProjectChatService } from "../src/services/project-chat.service.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";
import { CHAT_NOW, chatSend, chatUser } from "./helpers/project-chat.js";
import { chatModels, insertChatMongoFixture } from "./helpers/project-chat-mongo.js";

let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;

beforeAll(async () => {
  replica = await startMongoReplicaSet("chat-notifications");
  for (const model of [...chatModels, ChatNotificationModel]) await model.syncIndexes();
}, 120_000);
beforeEach(async () => replica.clear());
afterAll(async () => replica?.stop());

function taggedMessage(userId: string, name: string, clientMessageId: string) {
  const body = `@${name} please review.`;
  return chatSend(body, {
    clientMessageId,
    mentions: [{ userId, start: 0, end: name.length + 1 }]
  });
}

function sentEmail(row: NotificationRecord, deliveredAt: string): NotificationEmail {
  return {
    ...row.email,
    status: "sent",
    leaseToken: null,
    leaseExpiresAt: null,
    nextAttemptAt: null,
    deliveredAt,
    failureCode: null
  };
}

describe("chat notification Mongo transactions", () => {
  it("notifies only assigned Sales and active Super Admins and derives each estimate alert action from its current request", async () => {
    const f = await insertChatMongoFixture();
    const addUser = async (id: string, role: "super_admin" | "estimator_sales", active = true) => {
      const { id: _id, ...user } = chatUser(id, role);
      await UserModel.create({ _id, ...user, active, ...(role === "super_admin" ? { superAdminSeat: 2 } : {}) });
      return { ...f.actor("super"), id, role };
    };
    const secondAdmin = await addUser("second-super", "super_admin");
    await addUser("inactive-super", "super_admin", false);
    const unrelatedSales = await addUser("sales-b", "estimator_sales");
    await ProjectModel.updateOne({ _id: "a" }, { $set: { estimationWorkflowVersion: 3, primaryDesignerId: "designer-a" } });
    await EstimateModel.updateOne({ _id: "estimate-a" }, { $set: {
      estimation: { workflowVersion: 3, phase: "post", status: "draft", requirementsVersion: 2,
        preApproval: { reviewRoundId: "baseline-a", estimateVersion: 3, approvedAt: CHAT_NOW } }
    } });
    const sentChat = await f.service.send(f.actor("client-a"), "a", taggedMessage("sales-a", "sales-a", "sales-mention"));
    const chatInboxRow = await ChatNotificationModel.findOne({ messageId: sentChat.id, recipientId: "sales-a" }).lean();
    expect(chatInboxRow).toBeTruthy();
    // Chat membership is deliberately removed without changing estimate responsibility.
    await ProjectChatExclusionModel.create({
      _id: "sales-chat-exclusion", projectId: "a", userId: "sales-a",
      person: { id: "sales-a", name: "sales-a", role: "estimator_sales" }, active: true, version: 1, history: []
    });

    const recipients = { projectId: "a", salesId: "sales-a", actorId: "designer-a" };
    const edit = { ...recipients, requestId: "edit-request", approverRole: "estimator_sales" as const, changeKind: "edit" as const };
    const add = { ...recipients, requestId: "add-request", approverRole: "super_admin" as const, changeKind: "add" as const };
    await mongoose.connection.transaction(async session => {
      // Insert only the request fields consumed by the reviewer eligibility check.
      await EstimateExistingItemRevisionModel.collection.insertMany([edit, add].map(request => ({
        _id: request.requestId as never, projectId: "a", estimateId: "estimate-a", designerId: "designer-a", salesId: "sales-a",
        approverRole: request.approverRole, status: "pending", estimateVersion: 4, baselineRoundId: "baseline-a",
        baselineVersion: 3, requirementsVersion: 2
      })), { session });
      await recordEstimateChangeNotifications(edit, session);
      await recordEstimateChangeNotifications(edit, session);
      await recordEstimateChangeNotifications(add, session);
    });
    await expect(mongoose.connection.transaction(async session => {
      await recordEstimateChangeNotifications({ ...add, requestId: "rolled-back" }, session);
      throw new Error("request transaction rolled back");
    })).rejects.toThrow("request transaction rolled back");

    const notifications = createNotificationService({ repository: f.chatRepository, clock: f.clock });
    const query = { limit: 20, offset: 0 };
    const sales = f.actor("sales-a");
    const salesPage = await notifications.list(sales, query);
    expect(salesPage).toMatchObject({ unreadCount: 2, pagination: { total: 2 } });
    const secondPage = await notifications.list(sales, { limit: 1, offset: 1 });
    expect(secondPage).toMatchObject({ unreadCount: 2, pagination: { total: 2, hasMore: false },
      items: [{ id: salesPage.items[1]!.id }] });
    const salesEdit = salesPage.items.find(row => row.messageId === edit.requestId)!;
    expect(salesEdit).toMatchObject({ type: "estimate.change.requested", actor: { id: "designer-a", name: "Designer A" },
      estimateChange: { requestId: edit.requestId, approverRole: "estimator_sales", changeKind: "edit", actionable: true } });
    expect(salesEdit).not.toHaveProperty("estimateChangeRecipientRole");
    expect(salesPage.items.find(row => row.messageId === add.requestId)?.estimateChange?.actionable).toBe(false);
    for (const admin of [f.actor("super"), secondAdmin]) {
      const page = await notifications.list(admin, query);
      expect(page.items.find(row => row.messageId === edit.requestId)?.estimateChange?.actionable).toBe(false);
      expect(page.items.find(row => row.messageId === add.requestId)?.estimateChange).toEqual({
        requestId: add.requestId, changeKind: "add", approverRole: "super_admin", actionable: true
      });
    }
    expect((await notifications.list(unrelatedSales, query)).items).toEqual([]);
    await expect(notifications.read(f.actor("super"), salesEdit.id)).rejects.toMatchObject({ status: 404 });
    await expect(notifications.read(sales, String(chatInboxRow!._id))).rejects.toMatchObject({ status: 404 });
    const savedAlerts = await ChatNotificationModel.find({ type: "estimate.change.requested" }).sort({ recipientId: 1 }).lean();
    expect(savedAlerts.map(row => row.recipientId)).toEqual(["sales-a", "sales-a", "second-super", "second-super", "super", "super"]);
    expect(savedAlerts.every(row => row.email.status === "disabled")).toBe(true);

    await EstimateExistingItemRevisionModel.updateOne({ _id: edit.requestId }, { $set: { status: "returned" } });
    expect(await notifications.read(sales, salesEdit.id)).toMatchObject({ readAt: CHAT_NOW, estimateChange: { actionable: false } });
    await notifications.deliver(sales, page => {
      expect(page).toMatchObject({ unreadCount: 1 });
      expect(page.items.find(row => row.id === salesEdit.id)?.estimateChange?.actionable).toBe(false);
    });

    await ProjectModel.updateOne({ _id: "a" }, { $set: { assignedEstimatorId: "sales-b" } });
    expect(await notifications.list(sales, query)).toMatchObject({ unreadCount: 0, pagination: { total: 0 }, items: [] });
    await expect(notifications.read(sales, salesEdit.id)).rejects.toMatchObject({ status: 404 });
    expect((await notifications.list(f.actor("super"), query)).items.find(row => row.messageId === add.requestId)?.estimateChange?.actionable).toBe(false);
  }, 30_000);

  it("deduplicates concurrent sends and repeated tags, and enforces the recipient/message index", async () => {
    const f = await insertChatMongoFixture();
    const second = createProjectChatService({
      repository: f.repository,
      audit: f.audit,
      chatRepository: createMongoProjectChatRepository(),
      clock: f.clock
    });
    const body = "@Designer A please check. @Designer A and @super please reply.";
    const secondDesignerStart = body.indexOf("@Designer A", 1);
    const superStart = body.indexOf("@super");
    const input = chatSend(body, {
      clientMessageId: "concurrent-notification-send",
      mentions: [
        { userId: "designer-a", start: 0, end: "@Designer A".length },
        { userId: "designer-a", start: secondDesignerStart, end: secondDesignerStart + "@Designer A".length },
        { userId: "super", start: superStart, end: superStart + "@super".length }
      ]
    });

    const results = await Promise.all(Array.from({ length: 6 }, (_, index) =>
      (index % 2 ? second : f.service).send(f.actor("client-a"), "a", input)
    ));

    expect(new Set(results.map(row => row.id)).size).toBe(1);
    expect(await ProjectChatMessageModel.countDocuments()).toBe(1);
    expect(await ProjectChatOperationModel.countDocuments()).toBe(1);
    expect(await ProjectChatEventModel.countDocuments()).toBe(1);
    expect(await AuditEventModel.countDocuments()).toBe(1);
    const notifications = await ChatNotificationModel.find().sort({ recipientId: 1 }).lean();
    expect(notifications).toHaveLength(2);
    expect(notifications.map(row => [row.recipientId, row.type])).toEqual([
      ["designer-a", "chat.mention"],
      ["super", "chat.mention"]
    ]);
    for (const row of notifications) {
      expect(row).toMatchObject({
        messageId: results[0]!.id,
        readAt: null,
        email: { status: "pending", attempts: 0, leaseToken: null, nextAttemptAt: CHAT_NOW }
      });
    }
    await expect(ChatNotificationModel.create({
      ...notifications[0]!,
      _id: "duplicate-recipient-message"
    })).rejects.toMatchObject({ code: 11000 });

    const restarted = createNotificationService({ repository: createMongoProjectChatRepository(), clock: f.clock });
    expect((await restarted.list(f.actor("designer-a"), { limit: 20, offset: 0 })).items.map(row => row.messageId))
      .toEqual([results[0]!.id]);
  }, 30_000);

  it("rolls back message, notifications, email intent and audit together", async () => {
    const f = await insertChatMongoFixture();
    const service = createProjectChatService({
      repository: f.repository,
      chatRepository: f.chatRepository,
      clock: f.clock,
      audit: {
        ...f.audit,
        async appendInMongoTransaction(input, session) {
          await f.audit.appendInMongoTransaction(input, session);
          throw new Error("injected notification audit failure");
        }
      }
    });
    const input = taggedMessage("designer-a", "Designer A", "rollback-notification-send");
    await expect(service.send(f.actor("client-a"), "a", input))
      .rejects.toThrow("injected notification audit failure");

    for (const model of [
      ProjectChatMessageModel, ProjectChatOperationModel, ProjectChatEventModel,
      ProjectChatStateModel, ChatNotificationModel, AuditEventModel
    ]) expect(await model.countDocuments()).toBe(0);

    const committed = await f.service.send(f.actor("client-a"), "a", input);
    expect(committed.sequence).toBe(1);
    expect(await ChatNotificationModel.countDocuments({ messageId: committed.id, "email.status": "pending" })).toBe(2);
    expect(await ChatNotificationModel.countDocuments({ recipientId: "super", type: "chat.mention.oversight" })).toBe(1);
  });

  it("allows one email lease winner and rejects expired and replaced lease settlements", async () => {
    const f = await insertChatMongoFixture();
    await f.service.send(f.actor("client-a"), "a", taggedMessage("super", "super", "lease-notification-send"));
    const independent = createMongoProjectChatRepository();
    const expires = new Date(f.clock().getTime() + 60_000).toISOString();
    const results = await Promise.all([
      f.chatRepository.mutate(tx => tx.claimNotificationEmail(CHAT_NOW, expires, "first-worker")),
      independent.mutate(tx => tx.claimNotificationEmail(CHAT_NOW, expires, "second-worker"))
    ]);
    const winners = results.filter((row): row is NotificationRecord => row !== null);
    expect(winners).toHaveLength(1);
    const first = winners[0]!;
    expect(first.email.attempts).toBe(1);
    const originalToken = first.email.leaseToken!;

    expect(await independent.mutate(tx => tx.settleNotificationEmail(
      first.id, "unowned-token", CHAT_NOW, sentEmail(first, CHAT_NOW)
    ))).toBe(false);
    expect(await independent.mutate(tx => tx.settleNotificationEmail(
      first.id, originalToken, expires, sentEmail(first, expires)
    ))).toBe(false);

    const reclaimed = await independent.mutate(tx => tx.claimNotificationEmail(
      expires, new Date(Date.parse(expires) + 60_000).toISOString(), "replacement-worker"
    ));
    expect(reclaimed).toMatchObject({
      id: first.id,
      email: { status: "leased", attempts: 2, leaseToken: "replacement-worker" }
    });
    expect(await f.chatRepository.mutate(tx => tx.settleNotificationEmail(
      first.id, originalToken, expires, sentEmail(first, expires)
    ))).toBe(false);
    expect(await independent.mutate(tx => tx.settleNotificationEmail(
      first.id, "replacement-worker", expires, sentEmail(reclaimed!, expires)
    ))).toBe(true);
    expect(await independent.mutate(tx => tx.settleNotificationEmail(
      first.id, "replacement-worker", expires, sentEmail(reclaimed!, expires)
    ))).toBe(false);
    expect(await ChatNotificationModel.findById(first.id).lean()).toMatchObject({
      email: { status: "sent", attempts: 2, leaseToken: null, leaseExpiresAt: null, deliveredAt: expires }
    });
    expect(await f.chatRepository.mutate(tx => tx.claimNotificationEmail(
      expires, new Date(Date.parse(expires) + 60_000).toISOString(), "third-worker"
    ))).toBeNull();
  });

  it("filters revoked projects before unread counts and pagination without crossing recipients", async () => {
    const f = await insertChatMongoFixture();
    const grant = (await ProjectAccessGrantModel.findById("grant-admin-a").lean())!;
    await ProjectAccessGrantModel.create({ ...grant, _id: "grant-admin-a-project-b", projectId: "b" });
    let now = Date.parse(CHAT_NOW);
    const clock = () => new Date(now);
    const chat = createProjectChatService({ repository: f.repository, audit: f.audit, chatRepository: f.chatRepository, clock });
    const notifications = createNotificationService({ repository: f.chatRepository, clock });
    const allowedMessages: string[] = [];
    for (let index = 0; index < 2; index++) {
      now += 1_000;
      const message = await chat.send(f.actor("client-b"), "b", taggedMessage("admin-a", "admin-a", `allowed-${index}`));
      allowedMessages.push(message.id);
    }
    // Revoked messages are deliberately newer: paging first would return an empty page.
    for (let index = 0; index < 3; index++) {
      now += 1_000;
      await chat.send(f.actor("client-a"), "a", taggedMessage("admin-a", "admin-a", `revoked-${index}`));
    }
    const initial = await notifications.list(f.actor("admin-a"), { limit: 20, offset: 0 });
    expect(initial.pagination.total).toBe(5);
    expect(initial.unreadCount).toBe(5);
    const allowedRead = initial.items.find(row => row.messageId === allowedMessages[0])!;
    await notifications.read(f.actor("admin-a"), allowedRead.id);
    await expect(notifications.read(f.actor("super"), allowedRead.id)).rejects.toMatchObject({ status: 404 });

    await ProjectAccessGrantModel.updateOne({ _id: "grant-admin-a" }, {
      $set: { active: false, revokedAt: clock().toISOString(), revokedById: "super", revocationReason: "Test reassignment" }
    });

    const page = await notifications.list(f.actor("admin-a"), { limit: 1, offset: 0 });
    expect(page.pagination).toEqual({ limit: 1, offset: 0, total: 2, hasMore: true });
    expect(page.unreadCount).toBe(1);
    expect(page.items.map(row => row.messageId)).toEqual([allowedMessages[1]]);
    expect(page.items[0]).not.toHaveProperty("email");
    expect(page.items[0]).not.toHaveProperty("recipientId");
    const tail = await notifications.list(f.actor("admin-a"), { limit: 1, offset: 1 });
    expect(tail.pagination).toEqual({ limit: 1, offset: 1, total: 2, hasMore: false });
    expect(tail.unreadCount).toBe(1);
    expect(tail.items.map(row => row.messageId)).toEqual([allowedMessages[0]]);
    const revoked = initial.items.find(row => row.projectId === "a")!;
    await expect(notifications.read(f.actor("admin-a"), revoked.id)).rejects.toMatchObject({ status: 404 });
    expect(await ChatNotificationModel.countDocuments({ recipientId: "admin-a" })).toBe(5);
    expect((await notifications.list(f.actor("admin-b"), { limit: 20, offset: 0 })).items).toEqual([]);
    expect((await notifications.list(f.actor("super"), { limit: 20, offset: 0 })).items)
      .toHaveLength(5);
  });
});
