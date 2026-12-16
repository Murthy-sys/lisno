import {
  LEAD_COMPETITOR_NAME_MAX_LENGTH,
  LEAD_FOLLOW_UP_NOTE_MAX_LENGTH,
  LEAD_FOLLOW_UP_OUTCOMES,
  LEAD_FOLLOW_UP_TYPES,
  LEAD_LOST_REASONS,
  LEAD_NEXT_ACTION_MAX_DAYS_AHEAD,
  LEAD_NURTURE_NEXT_ACTION_MAX_DAYS_AHEAD,
  LEAD_NEXT_ACTION_SOURCES,
  LEAD_NEXT_ACTION_TYPES,
  LEAD_STAGES,
  LEAD_STAGE_TRANSITION_SOURCES,
  LEGACY_LEAD_ACTIVITY_TYPES
} from "../contracts/lead-follow-up.js";
import {
  LEAD_HEALTH_AMBER_FROM,
  LEAD_HEALTH_BANDS,
  LEAD_HEALTH_GREEN_FROM,
  LEAD_HEALTH_MAX,
  LEAD_SUGGESTION_RULES,
  SALES_BENCHMARK_MINIMUM_SAMPLE,
  SCORED_LEAD_STAGES
} from "../contracts/lead-health.js";
import { LEAD_SITE_SCOPE_UPDATE_PROPERTIES } from "./lead-intake.js";

const stage = { type: "string", enum: [...LEAD_STAGES] };
const nullableStage = { type: "string", enum: [...LEAD_STAGES, null], nullable: true };
const dateTime = { type: "string", format: "date-time" };
const nullableDateTime = { ...dateTime, nullable: true };
const lostReason = { type: "string", enum: [...LEAD_LOST_REASONS, null], nullable: true };
const competitorName = { type: "string", nullable: true, maxLength: LEAD_COMPETITOR_NAME_MAX_LENGTH };

/** Follow-up fields every Lead read carries; null on Leads saved before follow-ups. */
export const LEAD_FOLLOW_UP_LEAD_PROPERTIES = {
  stageEnteredAt: { ...nullableDateTime, readOnly: true, description: "When the Lead entered its current stage; null when the Lead predates stage history." },
  lostReason: { ...lostReason, readOnly: true, description: "Current lost reason; null unless the Lead is Lost." },
  competitorName: { ...competitorName, readOnly: true, description: "Competitor recorded with the current lost reason; null unless the Lead is Lost." },
  nextActionSource: { type: "string", enum: [...LEAD_NEXT_ACTION_SOURCES, null], nullable: true, readOnly: true,
    description: "Who chose the current next action; null on Leads that predate follow-ups." },
  health: { allOf: [{ $ref: "#/components/schemas/LeadHealth" }], nullable: true, readOnly: true,
    description: "Stored health score, recalculated by the backend with every Lead write and once a day. Null when the Lead carries no score: Won, Lost or Nurture, or no stage date and no follow-up recorded yet. Always null for an assigned Designer." }
};

/** Query parameters of GET /leads. */
export const LEAD_LIST_QUERY_PARAMETERS = [
  { name: "search", in: "query", required: false, schema: { type: "string" } },
  { name: "stage", in: "query", required: false, schema: { type: "string", enum: [...LEAD_STAGES] } },
  { name: "sort", in: "query", required: false, schema: { type: "string", enum: ["health", "updated"] },
    description: "health: lowest score first, then open Leads without a score, then Nurture, then Won and Lost, with a stable order across pages. updated: most recently updated first. Default: health for Sales, updated for Super Admin. search and stage still apply." }
];

export const LEAD_FOLLOW_UP_SCHEMAS = {
  LeadUpdateInput: {
    type: "object", additionalProperties: true, minProperties: 1,
    description: `Partial Lead change. Unknown fields are rejected by runtime validation. stage is accepted only for the start-estimate transition to estimate_in_progress from new_lead, contacted, site_visit or design_meeting, which is recorded as an estimate_started stage transition; a stage equal to the saved stage is ignored. Any other stage, and any nextAction or nextActionAt, returns 409 LEAD_CHANGE_REQUIRES_FOLLOW_UP with per-field messages and writes nothing: use POST /leads/{leadId}/activities. The owning Sales user may also set the site and scope values below; null clears a value, except leadTemperature, which cannot be cleared. Each rule failure returns 400 VALIDATION_ERROR with a per-field message and writes nothing. floorPlan is not accepted here: use the /leads/{leadId}/floor-plan operations. The lead_updated audit row lists changed site and scope fields by name only.`,
    properties: { stage, ...LEAD_SITE_SCOPE_UPDATE_PROPERTIES }
  },
  LeadFollowUpInput: {
    type: "object", additionalProperties: false, required: ["type", "outcome", "expectedStage"],
    description: `One Sales follow-up, saved with any stage change in a single transaction. The follow-up time is the server clock. Errors: 400 VALIDATION_ERROR with per-field messages; 409 LEAD_STAGE_CONFLICT when expectedStage is not the saved stage (nothing is written).`,
    properties: {
      type: { type: "string", enum: [...LEAD_FOLLOW_UP_TYPES] },
      outcome: { type: "string", enum: [...LEAD_FOLLOW_UP_OUTCOMES] },
      note: { type: "string", nullable: true, maxLength: LEAD_FOLLOW_UP_NOTE_MAX_LENGTH, description: "\"Client said\". Required when lostReason is other." },
      nextActionType: { type: "string", enum: [...LEAD_NEXT_ACTION_TYPES, null], nullable: true, description: "Required unless the resulting stage is won or lost, where it must be omitted." },
      nextActionDate: { type: "string", format: "date", nullable: true,
        description: `Asia/Kolkata calendar date from today to today + ${LEAD_NEXT_ACTION_MAX_DAYS_AHEAD} days. Required with nextActionType.` },
      stage: { ...stage, description: `Target stage. Omit to leave the stage unchanged. Moving to nurture requires note ("Client said"), keeps a next action, and allows nextActionDate up to today + ${LEAD_NURTURE_NEXT_ACTION_MAX_DAYS_AHEAD} days; a Nurture Lead carries no health score until it moves to another open stage.` },
      expectedStage: { ...stage, description: "The stage the caller last read." },
      lostReason: { ...lostReason, description: "Required when the resulting stage is lost; rejected otherwise." },
      competitorName: { ...competitorName, description: "Required when lostReason is chose_competitor; accepted only when the resulting stage is lost." }
    }
  },
  LeadActivity: {
    type: "object", additionalProperties: false,
    required: ["id", "leadId", "actorId", "actorName", "type", "note", "occurredAt", "createdAt", "outcome", "nextActionType", "nextActionAt", "stageBefore", "stageAfter", "lostReason", "competitorName"],
    description: "Immutable follow-up. Rows saved before follow-ups carry only type, note and occurredAt; their other fields read as null.",
    properties: {
      id: { type: "string" }, leadId: { type: "string" }, actorId: { type: "string" },
      actorName: { type: "string", nullable: true, description: "Display name of the user who logged it; null when that user no longer exists." },
      type: { type: "string", enum: [...LEAD_FOLLOW_UP_TYPES, ...LEGACY_LEAD_ACTIVITY_TYPES] },
      note: { type: "string", nullable: true }, occurredAt: dateTime, createdAt: dateTime,
      outcome: { type: "string", enum: [...LEAD_FOLLOW_UP_OUTCOMES, null], nullable: true },
      nextActionType: { type: "string", enum: [...LEAD_NEXT_ACTION_TYPES, null], nullable: true },
      nextActionAt: { ...nullableDateTime, description: "Start of the chosen Asia/Kolkata date." },
      stageBefore: { ...nullableStage, description: "Set only when this follow-up changed the stage." },
      stageAfter: { ...nullableStage, description: "Set only when this follow-up changed the stage." },
      lostReason, competitorName
    }
  },
  LeadActivityPage: { type: "object", required: ["items", "pagination"], properties: {
    items: { type: "array", items: { $ref: "#/components/schemas/LeadActivity" }, description: "Newest first." },
    pagination: { $ref: "#/components/schemas/Pagination" }
  } },
  LeadFollowUpResult: { type: "object", additionalProperties: false, required: ["activity", "lead"], properties: {
    activity: { $ref: "#/components/schemas/LeadActivity" },
    lead: { $ref: "#/components/schemas/ProjectIntakeRecord" }
  } },
  LeadStageHistoryEntry: {
    type: "object", additionalProperties: false,
    required: ["id", "fromStage", "toStage", "occurredAt", "source", "actorId", "actorName", "activityId"],
    description: "Immutable record of one stage change, manual or system.",
    properties: {
      id: { type: "string" }, fromStage: { ...nullableStage, description: "Null for the initiation entry." }, toStage: stage, occurredAt: dateTime,
      source: { type: "string", enum: [...LEAD_STAGE_TRANSITION_SOURCES] }, actorId: { type: "string" },
      actorName: { type: "string", nullable: true },
      activityId: { type: "string", nullable: true, description: "The follow-up that made the change; null unless source is follow_up." }
    }
  },
  LeadHealth: {
    type: "object", additionalProperties: false, required: ["score", "band", "factors", "bandSince", "progressBasis", "calculatedAt"],
    description: `Backend-derived Lead health. Bands: green from ${LEAD_HEALTH_GREEN_FROM}, amber from ${LEAD_HEALTH_AMBER_FROM}, red below.`,
    properties: {
      score: { type: "integer", minimum: 0, maximum: 100 },
      band: { type: "string", enum: [...LEAD_HEALTH_BANDS] },
      factors: { type: "object", additionalProperties: false, required: ["sla", "frequency", "interactionType", "progress"], properties: {
        sla: { type: "number", minimum: 0, maximum: LEAD_HEALTH_MAX.sla, description: "SLA adherence: first call plus next actions done on time." },
        frequency: { type: "number", minimum: 0, maximum: LEAD_HEALTH_MAX.frequency },
        interactionType: { type: "number", minimum: 0, maximum: LEAD_HEALTH_MAX.interactionType },
        progress: { type: "number", minimum: 0, maximum: LEAD_HEALTH_MAX.progress }
      } },
      bandSince: { ...dateTime, description: "When the Lead entered its current band." },
      progressBasis: { type: "string", enum: ["benchmark", "default"], description: "benchmark: Progress used the won-deal median for the stage. default: too few won deals, so the default stage target was used." },
      calculatedAt: dateTime
    }
  },
  LeadBenchmarkComparison: {
    type: "object", additionalProperties: false,
    required: ["stage", "daysInStage", "wonMedianDays", "wonSample", "lostMedianDays", "lostSample", "minimumSample", "suggestion"],
    description: "One Lead against how closed deals moved through its current stage.",
    properties: {
      stage: { type: "string", enum: [...SCORED_LEAD_STAGES] },
      daysInStage: { type: "integer", minimum: 0, nullable: true, description: "Whole days in the current stage; null when no start is known." },
      wonMedianDays: { type: "number", nullable: true, description: `Null until wonSample reaches minimumSample (${SALES_BENCHMARK_MINIMUM_SAMPLE}).` },
      wonSample: { type: "integer", minimum: 0 },
      lostMedianDays: { type: "number", nullable: true, description: "Null until lostSample reaches minimumSample." },
      lostSample: { type: "integer", minimum: 0 },
      minimumSample: { type: "integer", minimum: 1 },
      suggestion: { type: "object", nullable: true, additionalProperties: false, required: ["rule", "text"], properties: {
        rule: { type: "string", enum: [...LEAD_SUGGESTION_RULES] }, text: { type: "string" }
      }, description: "The first action-plan rule that applies; null when none does." }
    }
  },
  LeadDetailRecord: { allOf: [
    { $ref: "#/components/schemas/ProjectIntakeRecord" },
    { type: "object", required: ["stageHistory", "benchmark"], properties: {
      stageHistory: { type: "array", items: { $ref: "#/components/schemas/LeadStageHistoryEntry" }, description: "Oldest first; empty for Leads that predate stage history." },
      benchmark: { allOf: [{ $ref: "#/components/schemas/LeadBenchmarkComparison" }], nullable: true, readOnly: true,
        description: "Comparison for the current stage; null for Won, Lost and Nurture Leads and for an assigned Designer." }
    } }
  ] }
};

export const LEAD_FOLLOW_UP_RESPONSES = {
  "GET /leads/:leadId": "LeadDetailRecord",
  "GET /leads/:leadId/activities": "LeadActivityPage",
  "POST /leads/:leadId/activities": "LeadFollowUpResult"
} as const;
