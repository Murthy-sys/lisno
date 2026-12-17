import { qualifiedSends } from "./estimate-evidence.js";
import { salesEvidence } from "../domain/sales-evidence.js";
import { randomUUID } from "node:crypto";

import { ApiError } from "../middleware/errors.js";
import { confirmedCity } from "../domain/procurement-city.js";
import { LEAD_NEXT_ACTION_LABELS, type LeadFollowUpInput, type LeadStageHistoryEntry } from "../contracts/lead-follow-up.js";
import type { LeadBenchmarkComparison, LeadHealth } from "../contracts/lead-health.js";
import { computeSalesBenchmarks, leadBenchmarkComparison } from "../domain/lead-benchmarks.js";
import { isScoredLeadStage, leadDaysInStage, type LeadHealthActivity } from "../domain/lead-health.js";
import { LEAD_TEMPERATURES, type LeadBudgetBand, type LeadFloorPlanSummary, type LeadRoom, type LeadTemperature } from "../contracts/project-initiation.js";
import { isStartEstimateTransition, validateLeadFollowUp } from "../domain/lead-follow-up.js";
import { leadSiteColumnsShape, projectInitiationMetadataShape, readProjectInitiationMetadata } from "../domain/project-initiation-metadata.js";
import { z } from "zod";
import type { AppRepository, LeadActivityRecord, LeadChange, LeadFilters, LeadFloorPlanRecord, LeadRecord, LeadStageTransitionRecord, PageResult, PaginationInput } from "../repositories/types.js";
import type { PublicUser } from "./auth.service.js";
import type { AuditService } from "./audit.service.js";
import { recalculateLeadHealth } from "./lead-health.service.js";
import { loadClosedDealFacts } from "./sales-benchmark-data.js";
import { forbidden, requireActor, type Clock } from "./workflow.js";

export interface CreateLeadInput {
  clientName: string; clientEmail: string; clientMobile: string; projectName: string; location: string; cityName?: string | null; propertyType: string;
  budgetMin?: number | null; budgetMax?: number | null; source: string; nextAction: string; nextActionAt: string;
  builder?: string | null; areaSqft?: number | null; targetHandoverAt?: string | null; notes?: string | null;
}
/** Site and scope values the owning Sales user may correct. Null clears a value; the temperature can only be changed. */
export interface LeadSiteScopeInput {
  siteAddress?: string | null; possessionDate?: string | null; roomsInScope?: LeadRoom[] | null; decisionMakers?: string | null;
  referredByName?: string | null; budgetBand?: LeadBudgetBand | null; leadTemperature?: LeadTemperature;
}
export interface UpdateLeadInput extends Partial<CreateLeadInput>, LeadSiteScopeInput { stage?: LeadRecord["stage"]; }
export type CreateLeadActivityInput = LeadFollowUpInput;
/** A lead as the API returns it: the stored floor plan is reduced to its summary, never its storage reference. */
export type LeadView = Omit<LeadRecord, "floorPlan" | "health"> & {
  floorPlan: LeadFloorPlanSummary | null;
  /** The stored health score; null when the lead carries none (closed, Nurture, nothing recorded yet) or the reader is a Designer. */
  health: LeadHealth | null;
  benchmark?: LeadBenchmarkComparison | null;
};
export interface LeadDetail extends LeadView {
  stageHistory: LeadStageHistoryEntry[];
  /** The lead against closed deals in its current stage; null for Won, Lost and Nurture leads and for a Designer. */
  benchmark: LeadBenchmarkComparison | null;
}
export interface LeadActivityView extends LeadActivityRecord { actorName: string | null; }
export interface LeadFollowUpResult { activity: LeadActivityView; lead: LeadView; }
export interface LeadService {
  page(actor: PublicUser, filters: LeadFilters, pagination: PaginationInput): Promise<PageResult<LeadView>>;
  get(actor: PublicUser, leadId: string): Promise<LeadDetail>;
  create(actor: PublicUser, input: CreateLeadInput): Promise<LeadView>;
  update(actor: PublicUser, leadId: string, input: UpdateLeadInput): Promise<LeadView>;
  listActivities(actor: PublicUser, leadId: string): Promise<LeadActivityView[]>;
  /** The follow-up write: activity, lead change, stage transition and audit commit together. */
  addActivity(actor: PublicUser, leadId: string, input: LeadFollowUpInput): Promise<LeadFollowUpResult>;
}

const NOT_FOUND = () => new ApiError(404, "NOT_FOUND", "The requested resource was not found.");
const has = (input: object, key: string) => Object.prototype.hasOwnProperty.call(input, key) && (input as Record<string, unknown>)[key] !== undefined;

/** What a reader may know about a stored floor plan. The storage key and uploader never leave the API. */
export function leadFloorPlanSummary(floorPlan: LeadFloorPlanRecord | null | undefined): LeadFloorPlanSummary | null {
  return floorPlan ? { fileName: floorPlan.fileName, mimeType: floorPlan.mimeType, sizeBytes: floorPlan.sizeBytes, uploadedAt: floorPlan.uploadedAt } : null;
}

/**
 * The only shape in which this service returns a lead. Leads saved before
 * follow-ups or before the site and scope values read those as null or empty.
 */
export function leadView(lead: LeadRecord): LeadView {
  return { ...lead, ...readProjectInitiationMetadata(lead), floorPlan: leadFloorPlanSummary(lead.floorPlan),
    stageEnteredAt: lead.stageEnteredAt ?? null, lostReason: lead.lostReason ?? null,
    competitorName: lead.competitorName ?? null, nextActionSource: lead.nextActionSource ?? null, health: lead.health ?? null };
}

const SITE_SCOPE_FIELDS = ["siteAddress", "builder", "areaSqft", "possessionDate", "roomsInScope", "decisionMakers", "referredByName", "leadTemperature", "budgetBand"] as const;
const siteScopeUpdateSchema = z.object({
  siteAddress: projectInitiationMetadataShape.siteAddress,
  possessionDate: projectInitiationMetadataShape.possessionDate,
  roomsInScope: projectInitiationMetadataShape.roomsInScope.nullable(),
  decisionMakers: projectInitiationMetadataShape.decisionMakers,
  referredByName: projectInitiationMetadataShape.referredByName,
  budgetBand: projectInitiationMetadataShape.budgetBand,
  leadTemperature: z.enum(LEAD_TEMPERATURES, { errorMap: () => ({ message: "Choose hot, warm or cold. The lead temperature cannot be cleared." }) }).optional(),
  ...leadSiteColumnsShape
});

/** Validate again at the service boundary; returns only the site and scope values the caller sent. */
function siteScopeChange(input: UpdateLeadInput): LeadChange {
  const fields: Record<string, string> = {};
  // The stored file reference changes only through the floor plan endpoints.
  if (Object.prototype.hasOwnProperty.call(input, "floorPlan")) fields.floorPlan = "Unrecognized field: floorPlan.";
  const sent = Object.fromEntries(SITE_SCOPE_FIELDS.filter((field) => has(input, field)).map((field) => [field, input[field]]));
  const parsed = siteScopeUpdateSchema.safeParse(sent);
  if (!parsed.success) for (const issue of parsed.error.issues) fields[String(issue.path[0])] ??= issue.message;
  if (!parsed.success || Object.keys(fields).length > 0) throw new ApiError(400, "VALIDATION_ERROR", "Request validation failed.", fields);
  const change = Object.fromEntries(Object.entries(parsed.data).filter(([key]) => key in sent)) as LeadChange;
  if ("roomsInScope" in change) change.roomsInScope = change.roomsInScope ?? [];
  return change;
}
const sameValue = (left: unknown, right: unknown) => JSON.stringify(left ?? null) === JSON.stringify(right ?? null);
function activityView(activity: LeadActivityRecord, actorName: string | null): LeadActivityView {
  return { ...activity, note: activity.note ?? null, outcome: activity.outcome ?? null, nextActionType: activity.nextActionType ?? null,
    nextActionAt: activity.nextActionAt ?? null, stageBefore: activity.stageBefore ?? null, stageAfter: activity.stageAfter ?? null,
    lostReason: activity.lostReason ?? null, competitorName: activity.competitorName ?? null, actorName };
}
export function newLeadStageTransition(
  input: Pick<LeadStageTransitionRecord, "leadId" | "fromStage" | "toStage" | "actorId" | "source" | "activityId">,
  occurredAt: string
): LeadStageTransitionRecord {
  return { id: `lead-stage-${randomUUID()}`, ...input, occurredAt, createdAt: occurredAt };
}

/**
 * Plain lead updates may not move the stage (except "Start estimate") or the
 * next action; those are recorded only together with a follow-up.
 */
function assertPlainLeadUpdate(currentStage: LeadRecord["stage"], input: UpdateLeadInput): void {
  const fields: Record<string, string> = {};
  if (input.stage !== undefined && input.stage !== currentStage && !isStartEstimateTransition(currentStage, input.stage))
    fields.stage = "Log a follow-up to change the stage.";
  for (const field of ["nextAction", "nextActionAt"] as const)
    if (has(input, field)) fields[field] = "Log a follow-up to change the next action.";
  if (Object.keys(fields).length > 0) throw new ApiError(409, "LEAD_CHANGE_REQUIRES_FOLLOW_UP",
    "Stage and next-action changes must be saved with a follow-up.", fields);
}

const LINKED_IDENTITY_FIELDS = [
  "clientName",
  "clientEmail",
  "clientMobile",
  "projectName",
  "location",
  "cityName",
  "source"
] as const;

function assertLinkedIdentityIsUnchanged(
  current: LeadRecord,
  input: UpdateLeadInput
): void {
  if (current.projectId === null) return;
  const fields = Object.fromEntries(
    LINKED_IDENTITY_FIELDS
      .filter((field) => Object.prototype.hasOwnProperty.call(input, field))
      .map((field) => [field, "This field is managed by the linked project."])
  );
  if (Object.keys(fields).length > 0) {
    throw new ApiError(
      409,
      "LINKED_LEAD_IDENTITY_IMMUTABLE",
      "Linked project identity fields cannot be changed from the lead workspace.",
      fields
    );
  }
}

export function createLeadService(repository: AppRepository, audit: AuditService, clock: Clock,
  caseSuggestions?: (actor: PublicUser, leadIds: string[]) => Promise<Map<string, string[]>>): LeadService {
  const owned = async (actor: PublicUser, id: string) => {
    await requireEstimator(repository, actor);
    const lead = await repository.findLeadById(id);
    if (!lead || lead.ownerId !== actor.id) throw NOT_FOUND();
    return lead;
  };
  const findLeadForReader = async (actor: PublicUser, id: string) => {
    await requireActor(repository, actor);
    if (actor.role === "designer") {
      const lead = await repository.findLeadById(id);
      const project = lead?.projectId ? await repository.findProjectById(lead.projectId) : null;
      const context = [2, 3].includes(project?.estimationWorkflowVersion ?? 0) ? await repository.findProjectEstimationContext(project!.id) : null;
      if (!lead || !project?.assignedDesignerIds.includes(actor.id) || !context?.preApprovedAt)
        throw new ApiError(404, "NOT_FOUND", "The requested resource was not found.");
      return lead;
    }
    if (actor.role !== "super_admin") return owned(actor, id);
    const lead = await repository.findLeadById(id);
    if (!lead) throw new ApiError(404, "NOT_FOUND", "The requested resource was not found.");
    return lead;
  };
  const actorNames = async (ids: string[]) => {
    const unique = [...new Set(ids)];
    const users = unique.length > 0 ? await repository.listUsersByIds(unique) : [];
    return new Map(users.map((user) => [user.id, user.name]));
  };
  const pageView = (page: PageResult<LeadRecord>): PageResult<LeadView> => ({ ...page, items: page.items.map(leadView) });
  return {
    async page(actor, filters, pagination) {
      await requireActor(repository, actor);
      if (actor.role === "super_admin") return pageView(await repository.pageAllLeads({ ...filters, sort: filters.sort ?? "updated" }, pagination));
      if (actor.role !== "estimator_sales") forbidden();
      // Sales sees the leads that need attention first unless another order is asked for.
      const page = pageView(await repository.pageLeadsForOwner(actor.id, { ...filters, sort: filters.sort ?? "health" }, pagination));
      if (!page.items.some(item => isScoredLeadStage(item.stage))) return page;
      const now = clock();
      const sent = page.items.filter(item => item.stage === "estimate_sent" && item.stageEnteredAt).map(item => item.id);
      const benchmarks = computeSalesBenchmarks(await loadClosedDealFacts(repository));
      const latestSend = new Map((await qualifiedSends(sent, now)).map(row => [row.leadId, row.createdAt]));
      const replies = sent.length ? await repository.listLastLeadReplies(sent, now) : null;
      const stalled: string[] = [];
      for (const item of page.items) {
        const reply = replies?.get(item.id);
        item.benchmark = leadBenchmarkComparison({ stage: item.stage, stageEnteredAt: item.stageEnteredAt, sentAt: latestSend.get(item.id),
          daysInStage: leadDaysInStage(item.stageEnteredAt ?? item.createdAt, [], now),
          activities: reply ? [reply] : [], benchmarks, now });
        if (item.benchmark?.suggestion?.rule === "site_visit_stalled") stalled.push(item.id);
      }
      if (caseSuggestions && stalled.length) {
        const examples = await caseSuggestions(actor, stalled);
        for (const item of page.items) {
          const suggestion = item.benchmark?.suggestion;
          const matches = examples.get(item.id)?.slice(0, 2);
          if (suggestion?.rule === "site_visit_stalled" && matches?.length) {
            suggestion.text += " Share " + matches.join(" and ") + ".";
          }
        }
      }
      return page;
    },
    async get(actor, leadId) {
      const lead = await findLeadForReader(actor, leadId);
      const project = lead.projectId ? await repository.findProjectById(lead.projectId) : null;
      // Stage history is Sales pipeline data; an assigned Designer reads the lead without it.
      const transitions = actor.role === "designer" ? [] : await repository.listLeadStageTransitions(leadId);
      const names = await actorNames(transitions.map((transition) => transition.actorId));
      const stageHistory: LeadStageHistoryEntry[] = transitions.map((transition) => ({
        id: transition.id, fromStage: transition.fromStage, toStage: transition.toStage, occurredAt: transition.occurredAt,
        source: transition.source, actorId: transition.actorId, actorName: names.get(transition.actorId) ?? null, activityId: transition.activityId
      }));
      // Health and the benchmark comparison are Sales pipeline data too.
      const pipelineReader = actor.role !== "designer";
      let benchmark: LeadBenchmarkComparison | null = null;
      if (pipelineReader && isScoredLeadStage(lead.stage)) {
        const now = clock();
        const activities = await repository.listLeadActivities(leadId) as unknown as LeadHealthActivity[];
        benchmark = leadBenchmarkComparison({ stage: lead.stage, daysInStage: leadDaysInStage(lead.stageEnteredAt ?? lead.createdAt, activities, now),
          sentAt: lead.stage === "estimate_sent" ? (await qualifiedSends([leadId], now)).at(-1)?.createdAt : undefined,
          stageEnteredAt: lead.stageEnteredAt, activities, benchmarks: computeSalesBenchmarks(await loadClosedDealFacts(repository)), now });
      }
      return { ...leadView(lead), ...(pipelineReader ? {} : { health: null }),
        ...([2, 3].includes(project?.estimationWorkflowVersion ?? 0) ? { estimationWorkflowVersion: project!.estimationWorkflowVersion } : {}), stageHistory, benchmark };
    },
    async create(actor, input) {
      await requireEstimator(repository, actor);
      assertServerOwnedProjectNumber(input);
      const now = clock().toISOString();
      const fields = clean(input) as CreateLeadInput;
      const city = confirmedCity(fields.cityName);
      const record: LeadRecord = { id: `lead-${randomUUID()}`, ownerId: actor.id, projectId: null, ...fields,
        cityName: city?.name ?? null, cityKey: city?.key ?? null, budgetMin: fields.budgetMin ?? null, budgetMax: fields.budgetMax ?? null,
        builder: fields.builder ?? null, areaSqft: fields.areaSqft ?? null, targetHandoverAt: fields.targetHandoverAt ?? null,
        notes: fields.notes ?? null, stage: "new_lead", latestActivityAt: null,
        stageEnteredAt: now, lostReason: null, competitorName: null, nextActionSource: "initiation", createdAt: now, updatedAt: now };
      return repository.runInTransaction(async (tx) => {
        const lead = await tx.createLead(record);
        await tx.appendLeadStageTransition(newLeadStageTransition({ leadId: lead.id, fromStage: null, toStage: lead.stage, actorId: actor.id, source: "initiation", activityId: null }, now), salesEvidence(lead, lead.stage));
        await audit.append({ actorId: actor.id, action: "lead_created", entityType: "lead", entityId: lead.id, occurredAt: now, oldValues: { ownerId: null }, newValues: { ownerId: lead.ownerId, projectId: lead.projectId, assignmentKey: lead.id, stage: lead.stage, cityName: city?.name ?? null, cityKey: city?.key ?? null } }, tx);
        return leadView(await recalculateLeadHealth({ tx, audit, leadId: lead.id, actorId: actor.id, now: new Date(now), lead, created: true }));
      });
    },
    async update(actor, leadId, input) {
      const current = await owned(actor, leadId);
      assertServerOwnedProjectNumber(input);
      const now = clock().toISOString();
      assertPlainLeadUpdate(current.stage, input);
      assertLinkedIdentityIsUnchanged(current, input);
      const city = input.cityName === undefined ? undefined : confirmedCity(input.cityName);
      const siteScope = siteScopeChange(input);
      const { stage: requestedStage, nextAction: _nextAction, nextActionAt: _nextActionAt, ...sent } = clean(input) as UpdateLeadInput & { floorPlan?: unknown };
      const plain = Object.fromEntries(Object.entries(sent).filter(([key]) => key !== "floorPlan" && !(SITE_SCOPE_FIELDS as readonly string[]).includes(key)));
      return repository.runInTransaction(async (tx) => {
        // The first write claims the lead for this transaction and returns its
        // saved state, so the stage decision cannot race another writer.
        const saved = await tx.updateLead(leadId, { updatedAt: now });
        if (saved.ownerId !== actor.id) throw NOT_FOUND();
        assertPlainLeadUpdate(saved.stage, input);
        const stageChanged = requestedStage !== undefined && requestedStage !== saved.stage;
        const lead = await tx.updateLead(leadId, { ...plain, ...siteScope,
          ...(city !== undefined ? { cityName: city?.name ?? null, cityKey: city?.key ?? null } : {}),
          ...(stageChanged ? { stage: requestedStage, stageEnteredAt: now } : {}), updatedAt: now });
        if (stageChanged) await tx.appendLeadStageTransition(newLeadStageTransition({ leadId, fromStage: saved.stage, toStage: lead.stage, actorId: actor.id, source: "estimate_started", activityId: null }, now), salesEvidence(saved, lead.stage));
        const changedFields = SITE_SCOPE_FIELDS.filter((field) => field in siteScope && !sameValue(saved[field], lead[field]));
        await audit.append({ actorId: actor.id, action: "lead_updated", entityType: "lead", entityId: leadId, occurredAt: now,
          oldValues: { stage: saved.stage, cityName: saved.cityName ?? null },
          // Site and scope changes are recorded by field name only; their text never enters the audit trail.
          newValues: { stage: lead.stage, cityName: lead.cityName ?? null, ...(changedFields.length > 0 ? { changedFields } : {}) } }, tx);
        return leadView(await recalculateLeadHealth({ tx, audit, leadId, actorId: actor.id, now: new Date(now), lead }));
      });
    },
    async listActivities(actor, leadId) {
      await findLeadForReader(actor, leadId);
      const activities = await repository.listLeadActivities(leadId);
      const names = await actorNames(activities.map((activity) => activity.actorId));
      return activities.map((activity) => activityView(activity, names.get(activity.actorId) ?? null));
    },
    async addActivity(actor, leadId, input) {
      await owned(actor, leadId);
      const occurredAt = clock();
      const now = occurredAt.toISOString();
      return repository.runInTransaction(async (tx) => {
        // Compare-and-set on the stage: the first write claims the lead for
        // this transaction and returns its saved state. A concurrent follow-up
        // either waits for this commit (memory) or is retried by MongoDB on a
        // write conflict, and then sees the new stage here.
        const saved = await tx.updateLead(leadId, { updatedAt: now });
        if (saved.ownerId !== actor.id) throw NOT_FOUND();
        if (saved.stage !== input.expectedStage) throw new ApiError(409, "LEAD_STAGE_CONFLICT",
          "This lead's stage has changed. Reload the lead and log the follow-up again.");
        const checked = validateLeadFollowUp(input, saved.stage, occurredAt);
        if (!checked.ok) throw new ApiError(400, "VALIDATION_ERROR", "Request validation failed.", checked.fields as Record<string, string>);
        const value = checked.value;
        const activity = await tx.appendLeadActivity({ id: `lead-activity-${randomUUID()}`, leadId, actorId: actor.id, type: input.type,
          note: value.note, occurredAt: now, createdAt: now, outcome: input.outcome,
          nextActionType: value.nextActionType ?? null, nextActionAt: value.nextActionAt,
          stageBefore: value.stageChanged ? saved.stage : null, stageAfter: value.stageChanged ? value.resultingStage : null,
          lostReason: value.lostReason, competitorName: value.competitorName });
        const change: LeadChange = { latestActivityAt: now, updatedAt: now,
          ...(value.nextActionType != null && value.nextActionAt != null
            ? { nextAction: LEAD_NEXT_ACTION_LABELS[value.nextActionType], nextActionAt: value.nextActionAt, nextActionSource: "follow_up" as const } : {}),
          ...(value.stageChanged ? { stage: value.resultingStage, stageEnteredAt: now } : {}),
          ...(value.resultingStage === "lost" ? (value.lostReason != null ? { lostReason: value.lostReason, competitorName: value.competitorName } : {})
            : saved.stage === "lost" ? { lostReason: null, competitorName: null } : {}) };
        const lead = await tx.updateLead(leadId, change);
        if (value.stageChanged) await tx.appendLeadStageTransition(newLeadStageTransition({ leadId, fromStage: saved.stage, toStage: value.resultingStage, actorId: actor.id, source: "follow_up", activityId: activity.id }, now), salesEvidence(saved, lead.stage));
        // Audit carries stable keys only; "Client said" and the competitor name stay on the activity.
        await audit.append({ actorId: actor.id, action: "lead_activity_added", entityType: "lead", entityId: leadId, occurredAt: now,
          newValues: { type: input.type, outcome: input.outcome, nextActionType: value.nextActionType ?? null,
            stageBefore: activity.stageBefore ?? null, stageAfter: activity.stageAfter ?? null, lostReason: value.lostReason } }, tx);
        if (value.stageChanged) await audit.append({ actorId: actor.id, action: "lead_updated", entityType: "lead", entityId: leadId, occurredAt: now,
          oldValues: { stage: saved.stage, cityName: saved.cityName ?? null },
          newValues: { stage: lead.stage, cityName: lead.cityName ?? null } }, tx);
        // The score moves with the follow-up; a rejected follow-up never reaches this line, so the old score stays.
        const scored = await recalculateLeadHealth({ tx, audit, leadId, actorId: actor.id, now: occurredAt, lead, pendingActivities: [activity] });
        return { activity: activityView(activity, actor.name), lead: leadView(scored) };
      });
    }
  };
}
async function requireEstimator(repository: AppRepository, actor: PublicUser) { await requireActor(repository, actor); if (actor.role !== "estimator_sales") forbidden(); }
function clean(input: Partial<CreateLeadInput>): Partial<CreateLeadInput> {
  return Object.fromEntries(Object.entries(input).map(([key, value]) => [key, typeof value === "string" ? value.trim() : value]).filter(([, value]) => value !== undefined));
}

function assertServerOwnedProjectNumber(input: object): void {
  if (Object.prototype.hasOwnProperty.call(input, "projectNumber")) {
    throw new ApiError(400, "PROJECT_NUMBER_READ_ONLY", "Project numbers are assigned automatically when an estimate is created.");
  }
}
