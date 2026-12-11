import { VendorPaymentRequestModel } from "../models/VendorPaymentRequest.js";
import { ProcurementBasketAwardModel, ProcurementBasketAwardRevisionModel } from "../models/ProcurementBasketTender.js";
import { canReadPmcPaymentNotification, canReadPmcAwardNotification, canReadVendorPaymentNotification } from "../domain/pmc-payment-notification-access.js";
import { PmcPaymentRequestModel } from "../models/PmcPaymentRequest.js";
import { requireExecutionActor } from "../services/vendor-execution-access.js";
import type { PublicUser } from "../services/auth.service.js";
import { resolveProjectManagerAssignment } from "../services/project-manager-assignment.service.js";
import { createMongoAssistantOperations } from "./project-assistant-mongo.js";
import { ProjectChatActionTypeModel, ProjectChatExclusionModel } from "../models/ProjectChatAction.js";
import { ChatNotificationModel } from "../models/ChatNotification.js";
import { DailyCriticalTaskReceiptModel } from "../models/DailyCriticalTaskReceipt.js";
import { DailyCriticalScheduleStateModel } from "../models/DailyCriticalScheduleState.js";
import type { NotificationRecord } from "./notifications.js";
import mongoose, { type ClientSession, type Model } from "mongoose";
import { randomUUID } from "node:crypto";
import { ProjectModel } from "../models/Project.js";
import { UserModel } from "../models/User.js";
import { LeadModel } from "../models/Lead.js";
import { EstimateModel } from "../models/Estimate.js";
import { EstimateExistingItemRevisionModel } from "../models/EstimateExistingItemRevision.js";
import { TaskModel } from "../models/Task.js";
import { ProjectWorkflowTaskModel } from "../models/ProjectWorkflowTask.js";
import { ProjectAccessGrantModel } from "../models/ProjectAccessGrant.js";
import { ProjectChatEventModel, ProjectChatIssueHistoryModel, ProjectChatMessageModel, ProjectChatOperationModel, ProjectChatParticipantAssignmentModel, ProjectChatReadStateModel, ProjectChatStateModel } from "../models/ProjectChat.js";
import { ProjectChatAttachmentModel } from "../models/ProjectChatAttachment.js";
import { ProjectChatTypingModel, ProjectChatTypingRateModel } from "../models/ProjectChatTyping.js";
import { createChatAttachmentOperations } from "./project-chat-attachment-operations.js";
import { createMongoRepository } from "./mongo.js";
import type { AppRepository, ProjectRecord, UserRecord } from "./types.js";
import type { ChatExclusion, ChatAttachmentRecord, ChatMessageScan, ChatSources, ChatStoredMessage, ChatTransaction, ChatTypingRecord, ChatTypingRateRecord, ProjectChatRepository } from "./project-chat.js";
import { ApiError } from "../middleware/errors.js";
import { canActOnEstimateRevisionTask } from "../services/estimate-existing-item-revision.service.js";
export function createMongoProjectChatRepository(_repository?: AppRepository): ProjectChatRepository {
    const run = async <T>(write: boolean, operation: (tx: ChatTransaction) => Promise<T>): Promise<T> => {
        for (let attempt = 0; attempt < 4; attempt++) {
            const session = await mongoose.startSession();
            try {
                let result: T | undefined;
                await session.withTransaction(async () => {
                    const app = createMongoRepository(session);
                    // Acquire the same global fence as source writers before starting the authorization snapshot.
                    if (write)
                        await app.coordinateAuthorizationMutation();
                    result = await operation(mongoTransaction(app, session));
                }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
                return result as T;
            }
            catch (error) {
                if ((error as {
                    code?: number;
                }).code !== 11000)
                    throw error;
                if (attempt === 3)
                    throw new ApiError(409, "CHAT_CONFLICT", "The conversation changed. Retry the action.");
            }
            finally {
                await session.endSession();
            }
        }
        throw new Error("Chat transaction retry exhausted.");
    };
    return { kind: "mongo", snapshot: operation => run(false, operation), mutate: operation => run(true, operation) };
}
function record<T>(row: any): T { if (!row)
    return row; const { _id, __v, ...fields } = row; return { ...fields, id: String(_id) } as T; }
function document<T extends {
    id: string;
}>(value: T) { const { id, ...fields } = value; return { _id: id, ...fields }; }
function mongoTransaction(app: AppRepository, session: ClientSession): ChatTransaction {
    const find = async <T>(model: Model<any>, query: Record<string, unknown>): Promise<T[]> => (await model.find(query).session(session).lean()).map((row) => record<T>(row));
    const typingRecord = <T>(row: any): T => row ? record<T>({ ...row, cleanupAt: new Date(row.cleanupAt).toISOString() }) : row;
    return {
        assistant: createMongoAssistantOperations(session),
        app, session,
        async ensureDigestScheduleStart(localDate, now) {
            const row = await DailyCriticalScheduleStateModel.findOneAndUpdate({_id: "daily-critical-schedule"},
                {$setOnInsert: {firstLocalDate: localDate, createdAt: new Date(now)}},
                {upsert: true, returnDocument: "after", session}).lean();
            return String(row!.firstLocalDate);
        },
        async digestReceipts(userId, throughDate) {
            return (await DailyCriticalTaskReceiptModel.find({userId, localDate: {$lte: throughDate}}).sort({localDate: 1}).session(session).lean())
                .map(row => ({userId: String(row.userId), localDate: String(row.localDate), createdAt: new Date(row.createdAt).toISOString(), acknowledgedAt: row.acknowledgedAt ? new Date(row.acknowledgedAt).toISOString() : null}));
        },
        async ensureDigestReceipt(userId, localDate, now) {
            const result = await DailyCriticalTaskReceiptModel.updateOne({_id: `${userId}:${localDate}`}, {$setOnInsert: {userId, localDate, createdAt: new Date(now), acknowledgedAt: null}}, {upsert: true, session});
            return result.upsertedCount === 1;
        },
        async acknowledgeDigestReceipt(userId, localDate, now) {
            const row = await DailyCriticalTaskReceiptModel.findOneAndUpdate({_id: `${userId}:${localDate}`, userId, localDate, acknowledgedAt: null}, {$set: {acknowledgedAt: new Date(now)}}, {returnDocument: "after", session}).lean()
              ?? await DailyCriticalTaskReceiptModel.findOne({_id: `${userId}:${localDate}`, userId, localDate}).session(session).lean();
            return row ? {userId, localDate, createdAt: new Date(row.createdAt).toISOString(), acknowledgedAt: row.acknowledgedAt ? new Date(row.acknowledgedAt).toISOString() : null} : null;
        },
        async insertNotification(row) { await ChatNotificationModel.create([document(row)], {session}); },
        async routeNotification(row, resurface) {
            const prior = await ChatNotificationModel.findOne({recipientId: row.recipientId, messageId: row.messageId}).session(session).lean();
            if (!prior) { await ChatNotificationModel.create([document(row)], {session}); return; }
            if (prior.routing && prior.routing.messageVersion >= row.routing!.messageVersion) return;
            await ChatNotificationModel.updateOne({_id: prior._id}, {$set: {routing: row.routing, ...(resurface ? {readAt: null, email: row.email} : {})}}, {session, runValidators: true});
        },
        async notification(id, recipientId) { return record(await ChatNotificationModel.findOne({_id: id, recipientId}).session(session).lean()); },
        async authorizedPmcNotificationIds(actor) {
            if (!["client", "vendor", "procurement", "finance_head"].includes(actor.role)) return [];
            const user = await UserModel.findOne({_id: actor.id, role: actor.role, active: true, deletedAt: null}).session(session).lean();
            if (!user) return [];
            let vendorActive = false;
            if (actor.role === "vendor") {
                try { await requireExecutionActor({...user, id: String(user._id)} as unknown as PublicUser, session); vendorActive = true; }
                catch (error) { if (error instanceof ApiError && [401,403,404].includes(error.status)) return []; throw error; }
            }
            const alerts = await ChatNotificationModel.find({recipientId: actor.id, type: {$in: ["pmc.payment.updated", "pmc.award.updated", "vendor.payment.updated"]}}).session(session).lean();
            const ids: string[] = [];
            for (const alert of alerts) {
                if (alert.type === "vendor.payment.updated") {
                    const request = alert.vendorPayment ? await VendorPaymentRequestModel.findOne({_id: alert.vendorPayment.requestId, projectId: alert.projectId}).session(session).lean() : null;
                    const project = request ? await ProjectModel.exists({_id: request.projectId}).session(session) : null;
                    if (!project) continue;
                    const tasks = await ProjectWorkflowTaskModel.find({projectId: alert.projectId, kind: "finance", assigneeRole: "finance_head", supersededAt: null}).select({assigneeUserId: 1}).limit(2).session(session).lean();
                    if (canReadVendorPaymentNotification({actor: {id: actor.id, role: actor.role, vendorId: user.vendorId}, notification: alert as unknown as Parameters<typeof canReadVendorPaymentNotification>[0]["notification"], request: request ? {id: String(request._id), projectId: request.projectId, vendorId: request.vendorId} : null, financeOwnerIds: tasks.map(r => String(r.assigneeUserId)), vendorActive})) ids.push(String(alert._id));
                    continue;
                }
                if (alert.type === "pmc.award.updated") {
                    const context = alert.pmcAward;
                    if (!context) continue;
                    const award = await ProcurementBasketAwardModel.findOne({_id: context.awardId, projectId: alert.projectId}).session(session).lean();
                    const proposal = award ? await ProcurementBasketAwardRevisionModel.findOne({_id: context.proposalRevisionId, awardId: award._id}).session(session).lean() : null;
                    const project = award ? await ProjectModel.findById(alert.projectId).select({clientId: 1}).session(session).lean() : null;
                    const tasks = actor.role === "procurement" ? await ProjectWorkflowTaskModel.find({projectId: alert.projectId, kind: "procurement", assigneeRole: "procurement", supersededAt: null}).select({assigneeUserId: 1}).limit(2).session(session).lean() : [];
                    if (canReadPmcAwardNotification({actor, notification: alert as unknown as Parameters<typeof canReadPmcAwardNotification>[0]["notification"],
                        award: award ? {id: String(award._id), projectId: String(award.projectId)} : null,
                        proposal: proposal ? {id: String(proposal._id), awardId: String(proposal.awardId), approvalRoute: String(proposal.approvalRoute), clientId: String(proposal.clientId)} : null,
                        projectClientId: project?.clientId ?? null, procurementOwnerIds: tasks.map(row => String(row.assigneeUserId))})) ids.push(String(alert._id));
                    continue;
                }
                const request = alert.pmcPayment ? await PmcPaymentRequestModel.findOne({_id: alert.pmcPayment.requestId, projectId: alert.projectId}).session(session).lean() : null;
                const project = request ? await ProjectModel.findById(request.projectId).select({clientId: 1}).session(session).lean() : null;
                if (!project) continue;
                const tasks = actor.role === "procurement" ? await ProjectWorkflowTaskModel.find({projectId: alert.projectId, kind: "procurement", assigneeRole: "procurement", supersededAt: null}).select({assigneeUserId: 1}).limit(2).session(session).lean() : [];
                if (canReadPmcPaymentNotification({actor: {id: actor.id, role: actor.role, vendorId: user.vendorId},
                    notification: alert as unknown as Parameters<typeof canReadPmcPaymentNotification>[0]["notification"],
                    request: request ? {id: String(request._id), projectId: request.projectId, clientId: request.clientId, vendorId: request.vendorId} : null,
                    projectClientId: project.clientId ?? null, procurementOwnerIds: tasks.map(row => String(row.assigneeUserId)), vendorActive})) ids.push(String(alert._id));
            }
            return ids;
        },
        async notificationProjectIds(recipientId, estimateRecipientRole, material) {
            const filter = material ? {recipientId, type: "material.signoff.updated"} : estimateRecipientRole
                ? {recipientId, type: "estimate.change.requested", estimateChangeRecipientRole: estimateRecipientRole}
                : {recipientId, type: {$nin: ["estimate.change.requested", "material.signoff.updated", "pmc.payment.updated", "pmc.award.updated", "vendor.payment.updated"]}};
            return ChatNotificationModel.distinct("projectId", filter).session(session).exec();
        },
        async notificationPage(recipientId, projectIds, limit, offset, estimateChanges, materialProjectIds, pmcNotificationIds) {
            const audiences = [{type: {$nin: ["estimate.change.requested", "material.signoff.updated", "pmc.payment.updated", "pmc.award.updated", "vendor.payment.updated"]}, projectId: {$in: projectIds}}];
            const filter = {recipientId, $or: [
                ...audiences,
                ...(pmcNotificationIds?.length ? [{type: {$in: ["pmc.payment.updated", "pmc.award.updated", "vendor.payment.updated"]}, _id: {$in: pmcNotificationIds}}] : []),
                ...(estimateChanges ? [{type: "estimate.change.requested", projectId: {$in: estimateChanges.projectIds},
                    estimateChangeRecipientRole: estimateChanges.recipientRole, "estimateChange.requestId": {$type: "string"}}] : []),
                ...(materialProjectIds?.length ? [{type: "material.signoff.updated", projectId: {$in: materialProjectIds}}] : [])
            ]};
            const total = await ChatNotificationModel.countDocuments(filter).session(session);
            const unreadCount = await ChatNotificationModel.countDocuments({...filter, readAt: null}).session(session);
            const rows = await ChatNotificationModel.aggregate([
              {$match: filter}, {$addFields: {_alertAt: {$ifNull: ["$routing.lastAlertAt", "$createdAt"]}}},
              {$sort: {_alertAt: -1, _id: -1}}, {$skip: offset}, {$limit: limit}, {$project: {_alertAt: 0}}
            ]).session(session);
            const items = rows.map(row => record<NotificationRecord>(row));
            return {items, total, unreadCount};
        },
        async actionableEstimateChangeNotifications(recipientId, role, records) {
            const candidates = records.filter(row => row.type === "estimate.change.requested" &&
                row.recipientId === recipientId && row.estimateChangeRecipientRole === role && row.estimateChange?.approverRole === role);
            if (!candidates.length) return new Set();
            const requests = await EstimateExistingItemRevisionModel.find({ _id: { $in: candidates.map(row => row.estimateChange!.requestId) },
                approverRole: role, status: { $in: ["pending", "approved"] } }).session(session).lean();
            if (!requests.length) return new Set();
            const estimates = await EstimateModel.find({ _id: { $in: requests.map(row => row.estimateId) } })
                .select({ projectId: 1, ownerId: 1, version: 1, estimation: 1, designPlanDesignerId: 1, status: 1 })
                .session(session).lean();
            const projects = await ProjectModel.find({ _id: { $in: requests.map(row => row.projectId) } })
                .select({ assignedEstimatorId: 1, primaryDesignerId: 1, estimationWorkflowVersion: 1 }).session(session).lean();
            const byRequest = new Map(requests.map(row => [String(row._id), row]));
            const byEstimate = new Map(estimates.map(row => [String(row._id), row]));
            const byProject = new Map(projects.map(row => [String(row._id), row]));
            return new Set(candidates.flatMap(row => {
                const request = byRequest.get(row.estimateChange!.requestId);
                if (!request || request.projectId !== row.projectId) return [];
                const estimate = byEstimate.get(request.estimateId);
                const project = byProject.get(row.projectId);
                return estimate?.projectId === row.projectId && project &&
                    canActOnEstimateRevisionTask(request, estimate, project, { id: recipientId, role }) ? [row.id] : [];
            }));
        },
        async readNotification(id, recipientId, now) { await ChatNotificationModel.updateOne({_id: id, recipientId, readAt: null}, {$set: {readAt: now}}, {session}); },
        async claimNotificationEmail(now, leaseExpiresAt, token) {
            return record(await ChatNotificationModel.findOneAndUpdate({$or: [{"email.status": "pending", "email.nextAttemptAt": {$lte: now}}, {"email.status": "leased", "email.leaseExpiresAt": {$lte: now}}]}, {$set: {"email.status": "leased", "email.leaseToken": token, "email.leaseExpiresAt": leaseExpiresAt}, $inc: {"email.attempts": 1}}, {sort: {createdAt: 1, _id: 1}, returnDocument: "after", session}).lean());
        },
        async settleNotificationEmail(id, token, now, email) {
            const result = await ChatNotificationModel.updateOne({_id: id, "email.status": "leased", "email.leaseToken": token, "email.leaseExpiresAt": {$gt: now}}, {$set: {email}}, {session, runValidators: true});
            return result.matchedCount === 1;
        },
        async typingByComposer(projectId, userId, sessionScope, composerId) { return typingRecord<ChatTypingRecord>(await ProjectChatTypingModel.findOne({ projectId, userId, sessionScope, composerId }).session(session).lean()); },
        async typingByUser(projectId, userId, now, limit) { return (await ProjectChatTypingModel.find({ projectId, userId, cleanupAt: { $gt: new Date(now) } }).sort({ _id: 1 }).limit(limit).session(session).lean()).map(row => typingRecord<ChatTypingRecord>(row)); },
        async activeTyping(projectId, now, limit) { return (await ProjectChatTypingModel.find({ projectId, expiresAt: { $gt: now } }).sort({ userId: 1, _id: 1 }).limit(limit).session(session).lean()).map(row => typingRecord<ChatTypingRecord>(row)); },
        async saveTyping(row) {
            const { _id, projectId, userId, sessionScope, composerId, role, sessionVersion, sessionExpiresAt, ...mutable } = document(row);
            await ProjectChatTypingModel.updateOne({ _id }, { $set: mutable, $setOnInsert: { projectId, userId, sessionScope, composerId, role, sessionVersion, sessionExpiresAt } }, { upsert: true, session, runValidators: true });
        },
        async typingRate(projectId, userId) { return typingRecord<ChatTypingRateRecord>(await ProjectChatTypingRateModel.findOne({ projectId, userId }).session(session).lean()); },
        async saveTypingRate(row) {
            const { _id, projectId, userId, ...mutable } = document(row);
            await ProjectChatTypingRateModel.updateOne({ _id }, { $set: mutable, $setOnInsert: { projectId, userId } }, { upsert: true, session, runValidators: true });
        },
        ...createChatAttachmentOperations({
            async get(projectId, id) { return record(await ProjectChatAttachmentModel.findOne({_id: id, projectId}).session(session).lean()); },
            async byKey(projectId, uploaderId, key) { return record(await ProjectChatAttachmentModel.findOne({projectId, uploaderId, clientUploadId: key}).session(session).lean()); },
            async many(projectId, ids) { return ids.length ? find<ChatAttachmentRecord>(ProjectChatAttachmentModel, {projectId, _id: {$in: ids}}) : []; },
            async active(projectId, uploaderId, now) { return find<ChatAttachmentRecord>(ProjectChatAttachmentModel, {projectId, uploaderId, $or: [{status: {$in: ["uploading", "ready", "cleanup_pending"]}}, {"transfer.expiresAt": {$gt: now}}]}); },
            async due(now, limit) { return (await ProjectChatAttachmentModel.find({status: {$in: ["uploading", "ready", "cleanup_pending"]}, cleanupAfter: {$lte: now}, $or: [{cleanup: null}, {"cleanup.expiresAt": {$lte: now}}]}).sort({cleanupAfter: 1, _id: 1}).limit(limit).session(session).lean()).map(row => record<ChatAttachmentRecord>(row)); },
            async save(row, expectedVersion) {
                if (expectedVersion === null) { await ProjectChatAttachmentModel.create([document(row)], {session}); return; }
                const {_id, projectId, uploaderId, clientUploadId, declaredBytes, createdAt, ...mutable} = document(row);
                const result = await ProjectChatAttachmentModel.updateOne({_id, projectId, version: expectedVersion}, {$set: mutable}, {session, runValidators: true});
                if (result.matchedCount !== 1) throw new ApiError(409, "CHAT_ATTACHMENT_CONFLICT", "The attachment changed. Retry the action.");
            }
        }),
        async sources(projectId) {
            const project = await ProjectModel.findById(projectId).session(session).lean();
            if (!project)
                return null;
            const leads = await find<ChatSources["leads"][number]>(LeadModel, { projectId });
            const estimates = await find<ChatSources["estimates"][number]>(EstimateModel, { $or: [{ projectId }, { leadId: { $in: leads.map((lead) => lead.id) } }] });
            const missingLeadIds = estimates.map((estimate) => estimate.leadId).filter((id) => !leads.some((lead) => lead.id === id));
            if (missingLeadIds.length)
                leads.push(...await find<ChatSources["leads"][number]>(LeadModel, { _id: { $in: missingLeadIds } }));
            const workflowTasks = await find<ChatSources["workflowTasks"][number]>(ProjectWorkflowTaskModel, { projectId });
            const designTasks = await find<ChatSources["designTasks"][number]>(TaskModel, { projectId });
            const grants = await find<ChatSources["grants"][number]>(ProjectAccessGrantModel, { projectId, active: true });
            const exclusions = await find<ChatExclusion>(ProjectChatExclusionModel, { projectId });
            const selections = await ProjectChatParticipantAssignmentModel.find({ projectId, active: true }).select({ userId: 1 }).session(session).lean();
            const ids = new Set([project.clientId, project.initiatingDesignerId, project.assignedEstimatorId, project.managerId, project.programManagerId, ...project.assignedDesignerIds, ...leads.map((lead) => lead.ownerId), ...estimates.flatMap((estimate) => [estimate.ownerId, estimate.assignedDesignerId, estimate.assignedManagerId, estimate.designPlanDesignerId]), ...workflowTasks.map((task) => task.assigneeUserId), ...designTasks.map((task) => task.ownerId), ...grants.map((grant) => grant.userId), ...selections.map((selection) => selection.userId), ...exclusions.map(row => row.userId)].filter(Boolean));
            const users = await find<UserRecord>(UserModel, { _id: { $in: [...ids] }, active: true, deletedAt: null });
            const superAdmins = (await UserModel.find({ role: "super_admin", active: true, deletedAt: null }).session(session).lean()).map((row) => record<UserRecord>(row));
            for (const user of superAdmins)
                if (!users.some((candidate) => candidate.id === user.id))
                    users.push(user);
            return { project: record<ProjectRecord>(project), users, leads, estimates, workflowTasks, designTasks, grants, exclusions, projectManagerAssignment: await resolveProjectManagerAssignment(projectId, session) };
        },
        async projectPage(input) {
            const [page] = await ProjectModel.aggregate([
                {$project: {_id: 1, name: 1}},
                {$lookup: {from: ProjectChatStateModel.collection.name, localField: "_id", foreignField: "_id", as: "chatState"}},
                {$set: {lastMessageAt: {$ifNull: [{$arrayElemAt: ["$chatState.lastMessageAt", 0]}, null]}}},
                {$facet: {
                    items: [
                        {$sort: {lastMessageAt: -1, name: 1, _id: 1}},
                        {$skip: input.offset}, {$limit: input.limit},
                        {$project: {_id: 0, id: "$_id", name: 1, lastMessageAt: 1}}
                    ],
                    count: [{$count: "total"}]
                }}
            ]).collation({locale: "en"}).session(session).exec();
            return {items: page?.items ?? [], total: page?.count?.[0]?.total ?? 0};
        },
        async candidateProjectIds(user) {
            if (user.role === "super_admin")
                return (await ProjectModel.find({}).select({ _id: 1 }).session(session).lean()).map((row) => String(row._id));
            const ids = new Set<string>();
            const projectRows = await ProjectModel.find({ $or: [{ clientId: user.id }, { initiatingDesignerId: user.id }, { assignedDesignerIds: user.id }, { managerId: user.id }, { programManagerId: user.id }, { assignedEstimatorId: user.id }] }).select({ _id: 1 }).session(session).lean();
            for (const row of projectRows)
                ids.add(String(row._id));
            for (const [model, query] of [[ProjectAccessGrantModel, { userId: user.id, active: true }], [ProjectChatParticipantAssignmentModel, { userId: user.id, active: true }], [ProjectWorkflowTaskModel, { assigneeUserId: user.id }], [TaskModel, { ownerId: user.id }], [LeadModel, { ownerId: user.id }]] as const) {
                const rows = await model.find(query).select({ projectId: 1 }).session(session).lean();
                for (const row of rows)
                    if (row.projectId)
                        ids.add(String(row.projectId));
            }
            const estimates = await EstimateModel.find({ $or: [{ ownerId: user.id }, { assignedDesignerId: user.id }, { assignedManagerId: user.id }, { designPlanDesignerId: user.id }] }).select({ projectId: 1, leadId: 1 }).session(session).lean();
            for (const row of estimates)
                if (row.projectId)
                    ids.add(String(row.projectId));
            const legacyLeadIds = estimates.filter((row) => !row.projectId).map((row) => row.leadId);
            if (legacyLeadIds.length)
                for (const row of await LeadModel.find({ _id: { $in: legacyLeadIds }, projectId: { $ne: null } }).select({ projectId: 1 }).session(session).lean())
                    ids.add(String(row.projectId));
            return [...ids];
        },
        async directory(input) {
            const escaped = input.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const roleMatches = input.roles.filter((role) => role.replaceAll("_", " ").includes(input.search.toLocaleLowerCase()));
            const query = { active: true, role: { $in: input.roles }, _id: { $nin: input.excludeIds }, ...(input.search ? { $or: [{ name: { $regex: escaped, $options: "i" } }, { role: { $in: roleMatches } }] } : {}) };
            return (await UserModel.find(query).sort({ name: 1, _id: 1 }).limit(input.limit).session(session).lean()).map((row) => record<UserRecord>(row));
        },
        async actionTypes() { return find(ProjectChatActionTypeModel, {}); },
        async saveActionType(row) { await ProjectChatActionTypeModel.create([document(row)], { session }); },
        async saveExclusion(row) {
            if (row.version === 1) { await ProjectChatExclusionModel.create([document(row)], { session }); return; }
            const result = await ProjectChatExclusionModel.updateOne({ _id: row.id, projectId: row.projectId, userId: row.userId, version: row.version - 1 }, { $set: { person: row.person, active: row.active, version: row.version }, $push: { history: row.history[row.history.length - 1] } }, { session, runValidators: true });
            if (result.matchedCount !== 1) throw new ApiError(409, "CHAT_CONFLICT", "The participant changed.");
        },
        async selections(projectId) { return find(ProjectChatParticipantAssignmentModel, { projectId, active: true }); },
        async findSelection(projectId, id) { return record(await ProjectChatParticipantAssignmentModel.findOne({ _id: id, projectId }).session(session).lean()); },
        async saveSelection(value) {
            if (value.version === 1) {
                await ProjectChatParticipantAssignmentModel.create([document(value)], { session });
                return;
            }
            const result = await ProjectChatParticipantAssignmentModel.updateOne(
                { _id: value.id, projectId: value.projectId, version: value.version - 1 },
                { $set: { active: value.active, version: value.version, revokedBy: value.revokedBy, revokedAt: value.revokedAt, revocationReason: value.revocationReason } },
                { session, runValidators: true }
            );
            if (result.matchedCount !== 1) throw new ApiError(409, "CHAT_CONFLICT", "The participant selection changed.");
        },
        async state(projectId) { const row = await ProjectChatStateModel.findById(projectId).session(session).lean(); return row ? { sequence: Number(row.sequence), latestMessageSequence: Number(row.latestMessageSequence), lastMessageAt: row.lastMessageAt as string | null } : { sequence: 0, latestMessageSequence: 0, lastMessageAt: null }; },
        async allocate(projectId, messageAt) {
            const row = await ProjectChatStateModel.findOneAndUpdate({ _id: projectId }, { $inc: { sequence: 1 }, $setOnInsert: { latestMessageSequence: 0, lastMessageAt: null } }, { upsert: true, returnDocument: "after", session, runValidators: true }).lean();
            const sequence = Number(row!.sequence);
            if (!Number.isSafeInteger(sequence))
                throw new Error("Chat sequence exhausted.");
            if (messageAt)
                await ProjectChatStateModel.updateOne({ _id: projectId }, { $set: { latestMessageSequence: sequence, lastMessageAt: messageAt } }, { session });
            return sequence;
        },
        async message(projectId, id) { return record(await ProjectChatMessageModel.findOne({ _id: id, projectId }).session(session).lean()); },
        async messages(scan) { if (scan.limit <= 0)
            return []; return (await ProjectChatMessageModel.find(messageFilter(scan)).sort({ sequence: scan.ascending ? 1 : -1 }).limit(scan.limit).session(session).lean()).map((row) => record<ChatStoredMessage>(row)); },
        async saveMessage(value) {
            if (value.version === 1) {
                await ProjectChatMessageModel.create([document(value)], { session });
                return;
            }
            const result = await ProjectChatMessageModel.updateOne(
                { _id: value.id, projectId: value.projectId, version: value.version - 1 },
                { $set: { priority: value.priority, issueStatus: value.issueStatus, raisedBy: value.raisedBy, responsible: value.responsible, version: value.version, ...(value.action ? { "action.dueDate": value.action.dueDate } : {}) } },
                { session, runValidators: true }
            );
            if (result.matchedCount !== 1) throw new ApiError(409, "CHAT_CONFLICT", "The message changed.");
        },
        async history(projectId, messageId) { return (await ProjectChatIssueHistoryModel.find({ projectId, messageId }).sort({ version: -1 }).limit(50).session(session).lean()).reverse().map((row) => row.entry); },
        async appendHistory(value) { await ProjectChatIssueHistoryModel.create([document(value)], { session }); },
        async counts(projectId, userId, sequence) {
            const count = (query: Record<string, unknown>) => ProjectChatMessageModel.countDocuments({ projectId, ...query }).session(session).exec();
            const openCritical = await count({ priority: "critical", issueStatus: "open" });
            const openImportant = await count({ priority: "important", issueStatus: "open" });
            const unreadFilter = { sequence: { $gt: sequence }, "author.id": { $ne: userId } };
            return { openCritical, openImportant, unread: await count(unreadFilter), unreadMentions: await count({ ...unreadFilter, "mentions.userId": userId }) };
        },
        async recentSendCount(projectId, userId, since) { return ProjectChatMessageModel.countDocuments({ projectId, "author.id": userId, createdAt: { $gte: since } }).session(session).exec(); },
        async readState(projectId, userId) { return record(await ProjectChatReadStateModel.findOne({ projectId, userId }).session(session).lean()); },
        async saveReadState(value) { await ProjectChatReadStateModel.updateOne({ projectId: value.projectId, userId: value.userId }, { $set: value, $setOnInsert: { _id: `chat-read-${randomUUID()}` } }, { upsert: true, session, runValidators: true }); },
        async operation(projectId, actorId, kind, key) { return record(await ProjectChatOperationModel.findOne({ projectId, actorId, kind, key }).session(session).lean()); },
        async saveOperation(value) { await ProjectChatOperationModel.create([document(value)], { session }); },
        async appendEvent(value) { await ProjectChatEventModel.create([document(value)], { session }); },
        async events(projectId, after, atMost, limit) { return (await ProjectChatEventModel.find({ projectId, sequence: { $gt: after, $lte: atMost } }).sort({ sequence: 1 }).limit(limit).session(session).lean()).map((row) => record(row)); }
    };
}
function messageFilter(scan: ChatMessageScan): Record<string, unknown> {
    const query: Record<string, unknown> = { projectId: scan.projectId };
    if (scan.before !== undefined || scan.after !== undefined || scan.atMost !== undefined)
        query.sequence = { ...(scan.before === undefined ? {} : { $lt: scan.before }), ...(scan.after === undefined ? {} : { $gt: scan.after }), ...(scan.atMost === undefined ? {} : { $lte: scan.atMost }) };
    if (scan.filter === "mentions")
        query["mentions.userId"] = scan.userId;
    if (scan.filter === "important" || scan.filter === "critical") {
        query.priority = scan.filter;
        query.issueStatus = "open";
    }
    if (scan.filter === "resolved")
        query.issueStatus = "resolved";
    return query;
}
