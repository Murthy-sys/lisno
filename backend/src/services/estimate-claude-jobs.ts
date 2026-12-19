import { randomUUID } from "node:crypto";
import type { ClientSession } from "mongoose";
import type { ClaudeDraftJob, ClaudeDraftPreview, ClaudeDraftSelection } from "../contracts/estimate-claude.js";
import { customCostDigest } from "../domain/estimate-custom-costing.js";
import { ApiError } from "../middleware/errors.js";
import { EstimateClaudeJobModel as Job } from "../models/EstimateClaudeJob.js";
import type { PublicUser } from "./auth.service.js";
import type { LeadFloorPlanService } from "./lead-floor-plan.service.js";
import { readEstimateDraftContext } from "./estimate-brief.service.js";
import { estimateDraftEligibility } from "./estimate-draft-eligibility.service.js";
import { prepareClaudeDraft } from "./estimate-claude-inputs.js";
import { prepareClaudeAttachment } from "./estimate-claude-attachment.js";
import { generateClaudeDraft } from "./estimate-claude-provider.js";
import { validateClaudeSelections } from "./estimate-claude-selection.js";

const deadlineMs = 60_000;
const expiresMs = 24 * 60 * 60_000;
const stale = () => new ApiError(409, "CLAUDE_DRAFT_STALE", "The draft inputs changed. Refresh the estimate and review a new draft.");
const unavailable = "Claude drafting is unavailable. You can still build this estimate manually.";
const retry = "Drafting could not finish. Review your inputs and try again.";
const failureMessages = new Map([
  ["CLAUDE_DRAFT_ACCESS", "Claude denied access. Ask your administrator to check the API key and permissions."],
  ["CLAUDE_DRAFT_BILLING", "Claude drafting is paused. Ask your administrator to check the API credit balance."],
  ["CLAUDE_DRAFT_MODEL", "The selected Claude model is unavailable. Ask your administrator to check model access."],
  ["CLAUDE_DRAFT_API_VERSION", "Claude rejected the API version. Contact your administrator."],
  ["CLAUDE_DRAFT_RATE", "Claude reached a usage limit. Wait a minute before trying again."],
  ["CLAUDE_DRAFT_REQUEST", "Claude rejected the draft request. Check the inputs or contact your administrator."],
  ["CLAUDE_DRAFT_UNAVAILABLE", "Claude is unavailable. Try again later."],
  ["CLAUDE_DRAFT_TIMEOUT", "Claude took too long to respond. Try again later."],
  ["CLAUDE_DRAFT_INVALID", "Claude returned a draft that could not be verified. Review the inputs and try again."],
  ["CLAUDE_DRAFT_STALE", "The estimate changed. Review its latest inputs before generating a new draft."]
]);
const missing = () => new ApiError(404, "CLAUDE_DRAFT_NOT_FOUND", "This draft was not found.");
type Identity = { actorId: string; estimateId: string };
type Generate = { fingerprint: string; idempotencyKey: string; includePlan: boolean };
type Config = { apiKey?: string; model?: string };
type JobRow = Record<string, any>;

async function draftSource(actor: PublicUser, estimateId: string, session?: ClientSession) {
  const context = await readEstimateDraftContext(actor, estimateId, session);
  const eligibility = await estimateDraftEligibility(actor, context.estimate, session);
  const inputs = prepareClaudeDraft(context, eligibility);
  const fingerprint = customCostDigest({ actor: actor.id, estimateId, version: context.estimate.version,
    scope: context.brief.scopeFingerprint, brief: context.brief.version, catalogue: eligibility.fingerprint,
    requests: context.brief.clientRequests.map(row => [row.id, row.version]), inputs });
  return { ...context, eligibility, inputs, fingerprint };
}
function present(job: JobRow): ClaudeDraftJob {
  return { id: job._id, fingerprint: job.fingerprint, status: job.status,
    ...(job.status === "ready" && { result: job.result }), ...(job.message && { message: job.message }) };
}
const owned = (actor: PublicUser, estimateId: string): Identity => ({ actorId: actor.id, estimateId });
const current = () => ({ $gt: new Date() });

// The same check runs both at confirmation and inside the ordinary estimate save transaction.
export async function validateClaudeReview(actor: PublicUser, estimateId: string, jobId: string,
  command: { fingerprint: string; selections: ClaudeDraftSelection[] }, session?: ClientSession) {
  const job = await Job.findOne({ _id: jobId, ...owned(actor, estimateId), expiresAt: current(), status: "ready" })
    .session(session ?? null).lean();
  if (!job || !job.result) throw missing();
  const source = await draftSource(actor, estimateId, session);
  if (job.fingerprint !== command.fingerprint || job.fingerprint !== source.fingerprint) throw stale();
  return validateClaudeSelections(source.estimate, source.eligibility, job.result, command.selections);
}

export function createClaudeJobs(config: Config, floorPlans: Pick<LeadFloorPlanService, "open">,
  generate: typeof generateClaudeDraft = generateClaudeDraft) {
  const controllers = new Map<string, AbortController>();
  async function expire(actorId: string) {
    await Job.updateMany({ actorId, status: "generating", createdAt: { $lt: new Date(Date.now() - deadlineMs) } },
      { $set: { status: "failed", message: retry } });
  }
  async function preview(actor: PublicUser, estimateId: string): Promise<ClaudeDraftPreview> {
    const { inputs, fingerprint, brief } = await draftSource(actor, estimateId);
    const reason = !config.apiKey ? unavailable : !inputs.rooms.length ? "Save a room before generating a draft." :
      !inputs.candidates.length ? "No eligible items are available in these rooms." :
      JSON.stringify(inputs).length > 180_000 ? "This draft is too large. Reduce the selected scope." : undefined;
    return { inputs, fingerprint, available: !reason, reason, planAvailable: !!brief.floorPlan &&
      ["image/jpeg", "image/png"].includes(brief.floorPlan.mimeType) };
  }
  async function execute(actor: PublicUser, job: JobRow, controller: AbortController) {
    const filter = { _id: job._id, status: "generating" };
    const timeout = setTimeout(() => controller.abort(), deadlineMs);
    try {
      const source = await draftSource(actor, job.estimateId);
      if (source.fingerprint !== job.fingerprint) throw stale();
      const plan = source.brief.floorPlan;
      const prepared = job.includePlan && plan ? await prepareClaudeAttachment(actor, source.estimate.leadId, plan, floorPlans) : undefined;
      if (job.includePlan && !prepared?.attachment) {
        await Job.updateOne(filter, { $set: { status: "failed", message: prepared?.reason ??
          "The plan cannot be shared safely. Retry without the plan." } });
        return;
      }
      if (prepared && (await draftSource(actor, job.estimateId)).fingerprint !== job.fingerprint) throw stale();
      if (controller.signal.aborted || !await Job.exists(filter)) throw stale();
      const result = await generate(source.inputs, { apiKey: config.apiKey!, model: config.model ?? "claude-sonnet-5-5",
        signal: controller.signal, attachment: prepared?.attachment });
      if ((await draftSource(actor, job.estimateId)).fingerprint !== job.fingerprint || controller.signal.aborted) throw stale();
      await Job.updateOne(filter, { $set: { status: "ready", result } });
    } catch (error) {
      const message = error instanceof ApiError ? failureMessages.get(error.code) ?? retry : retry;
      await Job.updateOne(filter, { $set: { status: "failed", message } });
    } finally {
      clearTimeout(timeout);
      controllers.delete(job._id);
    }
  }
  async function start(actor: PublicUser, estimateId: string, command: Generate): Promise<ClaudeDraftJob> {
    const source = await preview(actor, estimateId);
    if (source.fingerprint !== command.fingerprint || command.includePlan && !source.planAvailable) throw stale();
    if (!source.available) throw new ApiError(409, "CLAUDE_DRAFT_UNAVAILABLE", source.reason ?? unavailable);
    const identity = { ...owned(actor, estimateId), idempotencyKey: command.idempotencyKey };
    await expire(actor.id);
    const replay = async () => {
      const existing = await Job.findOne(identity).lean();
      if (!existing) return;
      if (existing.fingerprint !== command.fingerprint || existing.includePlan !== command.includePlan ||
        existing.expiresAt <= new Date()) throw stale();
      return present(existing);
    };
    const previous = await replay();
    if (previous) return previous;
    if (await Job.countDocuments({ actorId: actor.id, createdAt: { $gte: new Date(Date.now() - 60_000) } }) >= 3)
      throw new ApiError(429, "CLAUDE_DRAFT_LIMIT", "Please wait a minute before requesting another draft.");
    const now = new Date();
    let row: JobRow;
    try {
      row = await Job.create({ _id: randomUUID(), ...identity, ...command, status: "generating",
        createdAt: now, expiresAt: new Date(now.getTime() + expiresMs) });
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
      const repeated = await replay();
      if (repeated) return repeated;
      throw new ApiError(409, "CLAUDE_DRAFT_BUSY", "Another draft is being prepared. Wait for it to finish.");
    }
    const controller = new AbortController();
    controllers.set(row._id, controller);
    void execute(actor, row, controller).catch(() => {
      // A database outage prevents recording failure. The bounded lease expires on status/read.
      console.error("Could not update estimate draft status.");
    });
    return present(row);
  }
  async function status(actor: PublicUser, estimateId: string, id: string) {
    const source = await readEstimateDraftContext(actor, estimateId);
    await expire(actor.id);
    const job = await Job.findOne({ ...owned(actor, estimateId), _id: id, expiresAt: current() }).lean();
    if (!job) throw missing();
    if (job.status === "ready" && (source.estimate.version !== source.brief.estimateVersion ||
        job.fingerprint !== (await draftSource(actor, estimateId)).fingerprint)) throw stale();
    return present(job);
  }
  async function cancel(actor: PublicUser, estimateId: string, id: string) {
    await readEstimateDraftContext(actor, estimateId);
    const job = await Job.findOneAndUpdate({ ...owned(actor, estimateId), _id: id, status: "generating" },
      { $set: { status: "cancelled" } }, { returnDocument: "after" }).lean();
    if (!job) return status(actor, estimateId, id);
    controllers.get(id)?.abort();
    return present(job);
  }
  return { preview, start, status, cancel };
}
