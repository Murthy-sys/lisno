// Keep runtime values inside the backend build root and share them with the UI.
export {
  LEAD_STAGES,
  LEAD_STAGE_LABELS,
  LEAD_PIPELINE_STAGES,
  LEAD_NURTURE_NEXT_ACTION_MAX_DAYS_AHEAD,
  CLOSED_LEAD_STAGES,
  PRE_ESTIMATE_LEAD_STAGES,
  LEAD_FOLLOW_UP_TYPES,
  LEAD_FOLLOW_UP_TYPE_LABELS,
  LEAD_FOLLOW_UP_OUTCOMES,
  LEAD_FOLLOW_UP_OUTCOME_LABELS,
  LEAD_NEXT_ACTION_TYPES,
  LEAD_NEXT_ACTION_LABELS,
  LEAD_LOST_REASONS,
  LEAD_LOST_REASON_LABELS,
  LEAD_FOLLOW_UP_NOTE_MAX_LENGTH,
  LEAD_COMPETITOR_NAME_MAX_LENGTH,
  LEAD_NEXT_ACTION_MAX_DAYS_AHEAD
} from "../../backend/src/contracts/lead-follow-up";
export type {
  LeadStageKey,
  LeadFollowUpType,
  LeadActivityTypeKey,
  LeadFollowUpOutcome,
  LeadNextActionType,
  LeadLostReason,
  LeadStageTransitionSource,
  LeadNextActionSource,
  LeadFollowUpInput,
  LeadStageHistoryEntry
} from "../../backend/src/contracts/lead-follow-up";
