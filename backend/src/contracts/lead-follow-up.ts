/** Dependency-free follow-up values shared by the API and the lead screens. */
export const LEAD_STAGES = [
  "new_lead", "contacted", "site_visit", "design_meeting", "estimate_in_progress",
  "estimate_sent", "negotiation", "nurture", "won", "lost"
] as const;
export type LeadStageKey = (typeof LEAD_STAGES)[number];
export const LEAD_STAGE_LABELS: Record<LeadStageKey, string> = {
  new_lead: "New lead", contacted: "Contacted", site_visit: "Site visit", design_meeting: "Design meeting",
  estimate_in_progress: "Estimate in progress", estimate_sent: "Estimate sent", negotiation: "Negotiation",
  nurture: "Nurture", won: "Won", lost: "Lost"
};
export const CLOSED_LEAD_STAGES: readonly LeadStageKey[] = ["won", "lost"];
/** The path a deal moves along; Nurture is a parking stage and Lost an exit, so neither is on it. */
export const LEAD_PIPELINE_STAGES = [
  "new_lead", "contacted", "site_visit", "design_meeting", "estimate_in_progress", "estimate_sent", "negotiation", "won"
] as const satisfies readonly LeadStageKey[];
/** A Nurture lead may plan its next action further ahead than an active one. */
export const LEAD_NURTURE_NEXT_ACTION_MAX_DAYS_AHEAD = 30;
/** Stages from which "Start estimate" may move a lead without a follow-up. */
export const PRE_ESTIMATE_LEAD_STAGES: readonly LeadStageKey[] = ["new_lead", "contacted", "site_visit", "design_meeting"];

export const LEAD_FOLLOW_UP_TYPES = ["call", "whatsapp", "meeting", "site_visit", "design_meeting"] as const;
export type LeadFollowUpType = (typeof LEAD_FOLLOW_UP_TYPES)[number];
/** Older rows may carry these types; they stay readable but are not accepted for new writes. */
export const LEGACY_LEAD_ACTIVITY_TYPES = ["email", "note"] as const;
export type LeadActivityTypeKey = LeadFollowUpType | (typeof LEGACY_LEAD_ACTIVITY_TYPES)[number];
export const LEAD_FOLLOW_UP_TYPE_LABELS: Record<LeadActivityTypeKey, string> = {
  call: "Call", whatsapp: "WhatsApp", meeting: "Meeting", site_visit: "Site visit",
  design_meeting: "Design meeting", email: "Email", note: "Note"
};

export const LEAD_FOLLOW_UP_OUTCOMES = ["reached", "no_answer", "asked_for_time", "not_interested"] as const;
export type LeadFollowUpOutcome = (typeof LEAD_FOLLOW_UP_OUTCOMES)[number];
export const LEAD_FOLLOW_UP_OUTCOME_LABELS: Record<LeadFollowUpOutcome, string> = {
  reached: "Reached", no_answer: "No answer", asked_for_time: "Asked for time", not_interested: "Not interested"
};

export const LEAD_NEXT_ACTION_TYPES = ["call", "whatsapp", "meeting", "site_visit", "design_meeting", "send_estimate"] as const;
export type LeadNextActionType = (typeof LEAD_NEXT_ACTION_TYPES)[number];
export const LEAD_NEXT_ACTION_LABELS: Record<LeadNextActionType, string> = {
  call: "Call", whatsapp: "WhatsApp", meeting: "Meeting", site_visit: "Site visit",
  design_meeting: "Design meeting", send_estimate: "Send estimate"
};

export const LEAD_LOST_REASONS = [
  "price_too_high", "chose_competitor", "timeline_mismatch", "project_on_hold",
  "not_reachable", "scope_not_a_fit", "other"
] as const;
export type LeadLostReason = (typeof LEAD_LOST_REASONS)[number];
export const LEAD_LOST_REASON_LABELS: Record<LeadLostReason, string> = {
  price_too_high: "Price too high", chose_competitor: "Chose a competitor", timeline_mismatch: "Timeline mismatch",
  project_on_hold: "Project on hold", not_reachable: "Not reachable", scope_not_a_fit: "Scope not a fit", other: "Other"
};

export const LEAD_STAGE_TRANSITION_SOURCES = ["initiation", "follow_up", "estimate_started", "estimate_published", "estimate_decision"] as const;
export type LeadStageTransitionSource = (typeof LEAD_STAGE_TRANSITION_SOURCES)[number];

export const LEAD_NEXT_ACTION_SOURCES = ["initiation", "follow_up", "workflow"] as const;
export type LeadNextActionSource = (typeof LEAD_NEXT_ACTION_SOURCES)[number];
/** Only next actions that Sales chose count toward the daily critical list. */
export const SALES_NEXT_ACTION_SOURCES: readonly LeadNextActionSource[] = ["initiation", "follow_up"];

export const LEAD_FOLLOW_UP_NOTE_MAX_LENGTH = 280;
export const LEAD_COMPETITOR_NAME_MAX_LENGTH = 120;
export const LEAD_NEXT_ACTION_MAX_DAYS_AHEAD = 7;
export const LEAD_NEXT_ACTION_ESCALATION_HOURS = 48;

export interface LeadFollowUpInput {
  type: LeadFollowUpType;
  outcome: LeadFollowUpOutcome;
  note?: string | null;
  nextActionType?: LeadNextActionType | null;
  /** Asia/Kolkata calendar date, YYYY-MM-DD. */
  nextActionDate?: string | null;
  /** Target stage; omit to leave the stage unchanged. */
  stage?: LeadStageKey;
  /** The stage the caller last saw; a mismatch is a conflict. */
  expectedStage: LeadStageKey;
  lostReason?: LeadLostReason | null;
  competitorName?: string | null;
}

export interface LeadStageHistoryEntry {
  id: string;
  fromStage: LeadStageKey | null;
  toStage: LeadStageKey;
  occurredAt: string;
  source: LeadStageTransitionSource;
  actorId: string;
  actorName: string | null;
  activityId: string | null;
}
