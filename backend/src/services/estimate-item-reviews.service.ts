import { randomUUID } from "node:crypto";
import mongoose, { type ClientSession } from "mongoose";
import type { EstimateItemReview, EstimateItemReviewList, ItemReviewDecision, ItemReviewRequest, ItemReviewWithdrawal } from "../contracts/estimate-item-reviews.js";
import { customCostDigest as digest } from "../domain/estimate-custom-costing.js";
import { ApiError } from "../middleware/errors.js";
import { EstimateItemReviewModel as Review } from "../models/EstimateItemReview.js";
import { EstimateModel } from "../models/Estimate.js";
import { LeadModel } from "../models/Lead.js";
import { ProjectModel } from "../models/Project.js";
import { UserModel } from "../models/User.js";
import { createMongoRepository } from "../repositories/mongo.js";
import { createAuditService } from "./audit.service.js";
import type { PublicUser } from "./auth.service.js";
import { assertEstimateEditable, fenceCollaborativeEstimate, requireEstimateStaffActor } from "./estimate-collaboration-policy.service.js";
import { hasUnreleasedDesignerDraft } from "./estimate-designer-draft-visibility.js";
import { currentMatch, priceEvidence, reviewCurrent, roomDetails, roomFor, savedReviewCurrent, scopeMatches, temporary } from "./estimate-item-review-pricing.js";
import { fenceEstimateInHouseComponentReferences, resolveEstimatorCatalogueLines } from "./estimator-catalogue.service.js";

type Row = Record<string, any>;
type Status = EstimateItemReview["status"];
const pending = ["pending", "waiting"];
const missing = () => new ApiError(404, "ITEM_REVIEW_NOT_FOUND", "This estimate or review is unavailable.");
const conflict = (message = "This review changed. Refresh the estimate before continuing.") =>
  new ApiError(409, "ITEM_REVIEW_CONFLICT", message);
const blocked = (line: Row) => new ApiError(409, "ESTIMATE_ITEM_APPROVAL_REQUIRED",
  "Request current price approval for " + (line.mainLineName || "this item") + " in " + (line.roomName || "its room") + " before continuing.",
  { lineId: String(line.id), roomId: String(line.roomId) });

function requireRole(actor: PublicUser, admin: boolean) {
  if (actor.role !== (admin ? "super_admin" : "estimator_sales"))
    throw new ApiError(403, "FORBIDDEN", "You are not authorised for this estimate review action.");
}

async function context(actor: PublicUser, estimateId: string, session?: ClientSession) {
  const estimate = await EstimateModel.findById(estimateId).select("+designerDraftContext").session(session ?? null).lean();
  if (!estimate || hasUnreleasedDesignerDraft(estimate)) throw missing();
  await requireEstimateStaffActor(actor.id, estimate, session, actor.role);
  const lead = await LeadModel.findOne({ _id: estimate.leadId, ownerId: estimate.ownerId, projectId: estimate.projectId ?? null })
    .select("stage").session(session ?? null).lean();
  if (!lead) throw missing();
  if (session && lead.stage === "lost") throw conflict("Reopen the Lost lead before changing its estimate.");
  if (estimate.projectId) {
    const project = await ProjectModel.findById(estimate.projectId).select("assignedEstimatorId status").session(session ?? null).lean();
    if (!project || project.assignedEstimatorId && project.assignedEstimatorId !== estimate.ownerId) throw missing();
    if (session && project.status === "completed") throw conflict("This project is complete.");
  }
  return estimate;
}

// Commercial writes and price decisions use the same estimate/project fences without
// changing the visible estimate version for a review-only action.
async function lock(estimate: Row, session: ClientSession) {
  assertEstimateEditable(estimate);
  await fenceCollaborativeEstimate(estimate, session);
  const result = await EstimateModel.updateOne({ _id: estimate._id, version: estimate.version },
    { $inc: { procurementSourceEpoch: 1 } }, { session, timestamps: false });
  if (!result.matchedCount) throw conflict();
}

async function transact<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(async () => {
      await createMongoRepository(session).coordinateAuthorizationMutation();
      return work(session);
    });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) throw conflict();
    throw error;
  } finally { await session.endSession(); }
}

function present(review: Row, admin: boolean, stale = false): EstimateItemReview {
  const { price, ...details } = review.details;
  const event = review.history.at(-1);
  const status = stale ? "stale" : review.status;
  const match = event.match;
  return { id: review._id, leadId: review.leadId, projectId: review.projectId, estimateId: review.estimateId,
    estimateVersion: review.estimateVersion, version: review.version, status, kind: review.kind, ...details,
    ...(price && (status === "approved" || admin && status !== "stale") && { price }),
    ...(status === "matched" && { match: { mainLineId: match.mainLineId, mainLineName: match.mainLineName,
      basketId: match.basketId, subBasketId: match.subBasketId, revisionId: match.revisionId } }), ...(event.reason && { reason: event.reason }),
    createdAt: review.createdAt.toISOString(), updatedAt: review.updatedAt.toISOString() };
}

async function replayResult(estimate: Row, review: Row, admin: boolean, session: ClientSession) {
  if (!scopeMatches(estimate, review)) throw missing();
  if (!review.current && review.status !== "matched") return present(review, admin);
  const id = review.details.mainLineId ?? review.history.at(-1)?.match?.mainLineId;
  const sources = await resolveEstimatorCatalogueLines(id ? [id] : [], session);
  return present(review, admin, !await reviewCurrent(estimate, review, sources, session));
}

async function audit(review: Row, actorId: string, session: ClientSession) {
  const event = review.history.at(-1);
  await createAuditService(createMongoRepository(session)).appendInMongoTransaction({
    action: review.status === "pending" ? "estimate_item_review_requested" : review.status === "withdrawn"
      ? "estimate_item_review_withdrawn" : review.status === "stale" ? "estimate_item_review_stale" : "estimate_item_review_decided",
    actorId, occurredAt: review.updatedAt.toISOString(), entityType: "estimate", entityId: review.estimateId,
    newValues: { requestId: review._id, kind: review.kind, status: review.status, version: review.version,
      roomId: review.details.roomId, lineId: review.details.lineId ?? null, mainLineId: event.match?.mainLineId ?? review.details.mainLineId ?? null,
      sourceFingerprint: review.fingerprint ?? null }, reason: event.reason ?? null
  }, session);
}

async function transition(review: Row, status: Status, actorId: string, session: ClientSession,
  command?: ItemReviewWithdrawal & { reason?: string }, match?: EstimateItemReview["match"]) {
  const now = new Date();
  const event = { actorId, status, occurredAt: now, match, reason: command?.reason,
    commandKey: command?.idempotencyKey, commandDigest: command && digest(command),
    notifyRole: "estimator_sales", notifyUserId: review.requesterId };
  const updated = await Review.findOneAndUpdate({ _id: review._id, version: review.version, current: true },
    { $set: { status, updatedAt: now, current: status === "waiting" || status === "approved" },
      $inc: { version: 1 }, $push: { history: event } }, { session, returnDocument: "after", runValidators: true }).lean();
  if (!updated) throw conflict();
  await audit(updated, actorId, session);
  return updated;
}

/** Run with the post-save draft in the same transaction, including when the last row was removed. */
export async function reconcileEstimateItemReviews(estimate: Row, session: ClientSession, actorId?: string) {
  if (mongoose.connection.readyState !== 1 && !(estimate.lineItems ?? []).some(temporary)) return;
  const reviews = await Review.find({ estimateId: estimate._id ?? estimate.id, current: true }).session(session).lean();
  for (const review of reviews) {
    if (!savedReviewCurrent(estimate, review)) await transition(review, "stale", actorId ?? estimate.ownerId, session);
  }
}

/** Client editing can show an approved price while a different line still needs review. */
export async function unapprovedEstimatePriceIds(estimate: Row, resolved?: Awaited<ReturnType<typeof resolveEstimatorCatalogueLines>>,
  session?: ClientSession): Promise<Set<string>> {
  const lines: Row[] = (estimate.lineItems ?? []).filter(temporary);
  if (!lines.length) return new Set();
  if (mongoose.connection.readyState !== 1 || !(estimate._id ?? estimate.id))
    return new Set(lines.map(line => line.id));
  const reviews = await Review.find({ estimateId: estimate._id ?? estimate.id, current: true, status: "approved", kind: "price" })
    .session(session ?? null).lean();
  const approved = new Map(reviews.map(review => [review.details.lineId, review]));
  const pending = new Set<string>();
  const seen = new Set<string>();
  for (const line of lines) {
    const review = approved.get(line.id);
    const event = review?.history.at(-1);
    if (!line.id || seen.has(line.id) || event?.status !== "approved" || !event.actorId || event.actorId === review?.requesterId)
      pending.add(line.id);
    seen.add(line.id);
  }
  const candidates = lines.filter(line => !pending.has(line.id));
  if (!candidates.length) return pending;
  const sources = resolved ?? await resolveEstimatorCatalogueLines(candidates.map(line => line.mainLineId), session);
  if (session && !resolved) await fenceEstimateInHouseComponentReferences(candidates, sources, session);
  for (const line of candidates) {
    if (!await reviewCurrent(estimate, approved.get(line.id)!, sources, session)) pending.add(line.id);
  }
  return pending;
}

export async function assertEstimateItemReviewsReady(estimate: Row, session?: ClientSession) {
  const pending = await unapprovedEstimatePriceIds(estimate, undefined, session);
  const line = (estimate.lineItems ?? []).find((row: Row) => temporary(row) && pending.has(row.id));
  if (line) throw blocked(line);
}

async function create(actor: PublicUser, estimateId: string, input: ItemReviewRequest, session: ClientSession) {
  const estimate = await context(actor, estimateId, session);
  const identity = { estimateId, requesterId: actor.id, createKey: input.idempotencyKey };
  const replay = await Review.findOne(identity).session(session).lean();
  if (replay) {
    if (replay.createDigest !== digest(input)) throw conflict("This retry key was used with different details.");
    return replayResult(estimate, replay, false, session);
  }
  if (estimate.version !== input.expectedEstimateVersion) throw conflict("Save or refresh the latest estimate before requesting review.");
  await lock(estimate, session);
  let details: Row;
  let scope: string;
  let evidence;
  if (input.kind === "price") {
    const line = estimate.lineItems.find((row: Row) => row.id === input.lineId && temporary(row));
    if (!line) throw missing();
    const sources = await resolveEstimatorCatalogueLines([line.mainLineId], session);
    await fenceEstimateInHouseComponentReferences([line], sources, session);
    evidence = await priceEvidence(estimate, line, sources, session);
    if (!evidence) throw conflict("Refresh the item and save a current calculated price before requesting review.");
    scope = digest(["price", input.lineId]);
    details = evidence.details;
  } else {
    const room = roomFor(estimate, input.roomId);
    if (!room) throw missing();
    scope = digest(["missing", room.id, input.description.toLowerCase().replace(/\s+/gu, " "), input.quantity, input.unit?.toLowerCase()]);
    details = { ...roomDetails(room), description: input.description, query: input.query, category: input.category,
      quantity: input.quantity, unit: input.unit };
  }
  const prior = await Review.findOne({ estimateId, scope, current: true }).session(session).lean();
  if (prior) {
    if (savedReviewCurrent(estimate, prior) && prior.fingerprint === evidence?.fingerprint) return present(prior, false);
    await transition(prior, "stale", actor.id, session);
  }
  const now = new Date();
  const [document] = await Review.create([{ _id: "item-review-" + randomUUID(), ...identity,
    leadId: estimate.leadId, projectId: estimate.projectId ?? null, estimateVersion: estimate.version,
    kind: input.kind, createDigest: digest(input), scope, details,
    fingerprint: evidence?.fingerprint, pricingInputs: evidence?.pricingInputs,
    status: "pending", version: 1, current: true, createdAt: now, updatedAt: now,
    history: [{ actorId: actor.id, status: "pending", occurredAt: now, notifyRole: "super_admin" }]
  }], { session });
  const row = document.toObject();
  await audit(row, actor.id, session);
  return present(row, false);
}

async function change(actor: PublicUser, requestId: string, input: ItemReviewDecision | ItemReviewWithdrawal, session: ClientSession) {
  const admin = "decision" in input;
  const review = await Review.findById(requestId).session(session).lean();
  if (!review || !admin && review.requesterId !== actor.id || admin && review.requesterId === actor.id) throw missing();
  const estimate = await context(actor, review.estimateId, session);
  if (!scopeMatches(estimate, review)) throw missing();
  const replay = review.history.find((event: Row) => event.actorId === actor.id && event.commandKey === input.idempotencyKey);
  if (replay) {
    if (replay.commandDigest !== digest(input)) throw conflict("This retry key was used with different details.");
    return replayResult(estimate, review, admin, session);
  }
  if (!review.current || review.version !== input.expectedVersion || !pending.includes(review.status)) throw conflict();
  await lock(estimate, session);
  if (!admin) return present(await transition(review, "withdrawn", actor.id, session, input), false);
  if (review.kind === "price" !== ["approve", "reject"].includes(input.decision) ||
      input.decision === "wait" && review.status === "waiting" ||
      ["decline", "reject"].includes(input.decision) && !input.reason?.trim() ||
      (input.decision === "match") !== !!input.mainLineId) throw conflict("Choose a valid decision for this request.");
  const id = input.mainLineId ?? review.details.mainLineId;
  const sources = await resolveEstimatorCatalogueLines(id ? [id] : [], session);
  if (!await reviewCurrent(estimate, review, sources, session)) throw conflict("The room or price changed. Ask Sales for a fresh request.");
  let match: EstimateItemReview["match"];
  if (input.decision === "match") {
    match = currentMatch(sources.get(id)?.line, review.details);
    if (!match || estimate.lineItems.some((line: Row) => line.included && line.roomId === review.details.roomId && line.mainLineId === id))
      throw conflict("Choose an available item matching this room, unit and quantity that is not already included.");
  }
  if (input.decision === "approve") await fenceEstimateInHouseComponentReferences(
    estimate.lineItems.filter((line: Row) => line.id === review.details.lineId), sources, session);
  const status = { approve: "approved", reject: "rejected", match: "matched", wait: "waiting", decline: "declined" } as const;
  return present(await transition(review, status[input.decision], actor.id, session, input, match), true);
}

const newest = { updatedAt: -1, _id: 1 } as const;
export const estimateItemReviews = {
  async list(actor: PublicUser, estimateId: string): Promise<EstimateItemReviewList> {
    requireRole(actor, false);
    const estimate = await context(actor, estimateId);
    const reviews = await Review.find({ estimateId, requesterId: actor.id, leadId: estimate.leadId }).sort(newest).lean();
    const sources = await resolveEstimatorCatalogueLines(reviews.flatMap(review =>
      review.kind === "price" && review.current ? [review.details.mainLineId] : review.status === "matched" ? [review.history.at(-1).match.mainLineId] : []));
    const items = [];
    for (const review of reviews) {
      if (!scopeMatches(estimate, review)) continue;
      const stale = (review.current || review.status === "matched") && !await reviewCurrent(estimate, review, sources);
      items.push(present(review, false, stale));
    }
    return { items, total: items.length, estimateVersion: estimate.version };
  },

  async inbox(actor: PublicUser, page: { limit: number; offset: number }): Promise<EstimateItemReviewList> {
    requireRole(actor, true);
    if (!await UserModel.exists({ _id: actor.id, active: true, role: actor.role, deletedAt: null })) throw missing();
    // Resolve scope before counting or paging. A detached request must not create a
    // phantom page or make an inaccessible estimate visible through its count.
    const [result] = await Review.aggregate<{ items: Row[]; totals: { n: number }[] }>([
      { $match: { status: { $in: pending }, current: true } }, { $sort: newest },
      { $lookup: { from: EstimateModel.collection.name, localField: "estimateId", foreignField: "_id", as: "scopeEstimate",
        pipeline: [{ $match: { designerDraftContext: null } }, { $project: { ownerId: 1, leadId: 1, projectId: 1 } }] } },
      { $unwind: "$scopeEstimate" },
      { $lookup: { from: LeadModel.collection.name, localField: "leadId", foreignField: "_id", as: "scopeLead",
        pipeline: [{ $match: { stage: { $ne: "lost" } } }, { $project: { ownerId: 1, projectId: 1 } }] } },
      { $unwind: "$scopeLead" },
      { $lookup: { from: ProjectModel.collection.name, localField: "scopeEstimate.projectId", foreignField: "_id",
        as: "scopeProject", pipeline: [{ $match: { status: { $ne: "completed" } } }, { $project: { assignedEstimatorId: 1 } }] } },
      { $unwind: { path: "$scopeProject", preserveNullAndEmptyArrays: true } },
      { $match: { $expr: { $and: [
        { $eq: ["$requesterId", "$scopeEstimate.ownerId"] }, { $eq: ["$requesterId", "$scopeLead.ownerId"] },
        { $eq: ["$leadId", "$scopeEstimate.leadId"] },
        { $eq: [{ $ifNull: ["$scopeLead.projectId", null] }, { $ifNull: ["$scopeEstimate.projectId", null] }] },
        { $or: [{ $eq: ["$projectId", null] }, { $eq: ["$projectId", "$scopeEstimate.projectId"] }] },
        { $or: [{ $eq: [{ $ifNull: ["$scopeEstimate.projectId", null] }, null] }, { $and: [
          { $eq: ["$scopeProject._id", "$scopeEstimate.projectId"] },
          { $eq: [{ $ifNull: ["$scopeProject.assignedEstimatorId", "$requesterId"] }, "$requesterId"] }
        ] }] }
      ] } } },
      { $project: { scopeEstimate: 0, scopeLead: 0, scopeProject: 0 } },
      { $facet: { items: [{ $skip: page.offset }, { $limit: page.limit }], totals: [{ $count: "n" }] } }
    ]);
    const reviews = result.items;
    const ids = [...new Set(reviews.map(row => row.estimateId))];
    const estimates = await EstimateModel.find({ _id: { $in: ids }, designerDraftContext: null }).lean();
    const sources = await resolveEstimatorCatalogueLines(reviews.filter(r => r.kind === "price").map(r => r.details.mainLineId));
    const items = [];
    for (const review of reviews) {
      const estimate = estimates.find(e => scopeMatches(e, review));
      if (!estimate) continue;
      items.push(present(review, true, !await reviewCurrent(estimate, review, sources)));
    }
    return { items, total: result.totals[0]?.n ?? 0 };
  },

  async request(actor: PublicUser, estimateId: string, input: ItemReviewRequest) {
    requireRole(actor, false);
    return transact(session => create(actor, estimateId, input, session));
  },
  async decide(actor: PublicUser, requestId: string, input: ItemReviewDecision) {
    requireRole(actor, true);
    return transact(session => change(actor, requestId, input, session));
  },
  async withdraw(actor: PublicUser, requestId: string, input: ItemReviewWithdrawal) {
    requireRole(actor, false);
    return transact(session => change(actor, requestId, input, session));
  }
};
