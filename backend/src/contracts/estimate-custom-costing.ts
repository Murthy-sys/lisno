import type { AssignmentPagination, AssignmentPerson, DesignerSuggestion } from "./designer-assignment.js";
import type { ProjectLanguage } from "./project-initiation.js";

export type CustomCostingLineState = "not_required" | "awaiting_assignment" | "awaiting_designer_acceptance" | "awaiting_cost" | "cost_draft" | "changes_requested" | "approved" | "stale";
export type CustomCostingRequestStatus = "pending" | "accepted" | "declined" | "cancelled";
export type CustomCostingClosureReason = "assigned_elsewhere" | "cancelled_by_requester" | "source_changed" | "reassigned";

/** Selling provenance only. Private base-cost inputs live in protected costing records. */
export interface CustomCostApprovalReference {
  decisionId: string;
  sourceFingerprint: string;
}

export type CustomCostInputs =
  | { kind: "unit"; baseCostPaise: number | null }
  | { kind: "components"; components: Array<{ componentId: string; laborCostPaise: number | null; materialCostPaise: number | null }> };

export interface CustomCostingAssignment {
  requestId: string;
  designer: AssignmentPerson;
  acceptedAt: string;
}

export interface CustomCostingRequest {
  id: string;
  estimateId: string;
  projectId: string | null;
  projectName: string;
  designer: AssignmentPerson;
  status: CustomCostingRequestStatus;
  version: number;
  createdAt: string;
  decidedAt: string | null;
  note: string | null;
  closureReason: CustomCostingClosureReason | null;
  canCancel: boolean;
}

export interface CustomCostingComponent {
  id: string;
  name: string;
  laborRequired: boolean;
  materialRequired: boolean;
}

export interface CustomCostingDecisionSummary {
  id: string;
  action: "approved" | "changes_requested";
  designer: AssignmentPerson;
  occurredAt: string;
  note: string | null;
  sourceFingerprint: string;
}

/** Recorded with a final decision. Null fields describe missing legacy evidence. */
export interface CustomCostingDecisionContext {
  requestId: string | null;
  projectId: string | null;
  projectName: string | null;
  itemName: string | null;
  roomName: string | null;
  quantity: number | null;
  unit: string | null;
  pricingMode: "sub_vendor" | "pmc" | "in_house" | null;
  modeTier: string | null;
  components: Array<{ id: string; name: string }>;
  /** Recorded snapshots are immutable; recovered labels are current display metadata only. */
  itemNameProvenance: "recorded" | "recovered_current" | "unavailable";
  roomNameProvenance: "recorded" | "recovered_current" | "unavailable";
}

/** Allowlisted stored selling evidence; amounts are integer paise before GST. */
export interface CustomCostingHistorySelling {
  ratePaise: number | null;
  /** PMC: vendor payable, with the fee recorded separately below. */
  amountPaise: number | null;
  pmcMarginAmountPaise: number | null;
  components: Array<{
    id: string;
    name: string | null;
    laborSellingPaise: number;
    materialSellingPaise: number;
    totalPaise: number;
  }>;
}

export interface CustomCostingHistoryRevision extends CustomCostingDecisionSummary {
  context: CustomCostingDecisionContext | null;
  costs: CustomCostInputs | null;
  selling: CustomCostingHistorySelling | null;
  /** True when an earlier equivalent approval event already exists. The event remains immutable and visible. */
  repeatedApproval: boolean;
}

/** One stable Custom item with its complete immutable final-decision history. */
export interface CustomCostingHistoryItem {
  /** Opaque stable group identity; consumers must not derive or parse it. */
  id: string;
  estimateId: string;
  lineId: string;
  roomId: string | null;
  mainLineId: string;
  context: CustomCostingDecisionContext | null;
  latestDecision: CustomCostingHistoryRevision;
  revisions: CustomCostingHistoryRevision[];
}

export interface CustomCostingHistoryQuery {
  limit?: number;
  offset?: number;
  action?: CustomCostingDecisionSummary["action"];
}

export interface CustomCostingHistoryPage {
  items: CustomCostingHistoryItem[];
  pagination: AssignmentPagination;
}

export interface CustomCostingLine {
  lineId: string;
  roomId: string | null;
  roomName: string;
  mainLineId: string;
  name: string;
  specification: string | null;
  unit: string;
  quantity: number;
  canEditQuantity?: boolean;
  quantityDecimalScale?: number;
  quantityEditBlocker?: string;
  pricingMode: "sub_vendor" | "pmc" | "in_house" | null;
  modeTier: string | null;
  included: boolean;
  state: CustomCostingLineState;
  sourceFingerprint: string;
  version: number;
  components: CustomCostingComponent[];
  /** Null when absent or when this actor cannot see private base costs. */
  draft: CustomCostInputs | null;
  unitRatePaise: number | null;
  amountPaise: number | null;
  latestDecision: CustomCostingDecisionSummary | null;
  history: CustomCostingDecisionSummary[];
  canSave: boolean;
  canApprove: boolean;
  canRequestChanges: boolean;
  blockers: string[];
}

export interface CustomCostingWorkspace {
  estimateId: string;
  leadId: string;
  projectId: string | null;
  projectName: string;
  estimateVersion: number;
  assignmentVersion: number;
  sourceRevision: string;
  serverNow: string;
  assignment: CustomCostingAssignment | null;
  requests: CustomCostingRequest[];
  lines: CustomCostingLine[];
  requiredCount: number;
  approvedCount: number;
  readyToSend: boolean;
  canRequestDesigner: boolean;
  canReadCosts: boolean;
  blockers: string[];
}

export interface CustomCostingSuggestions {
  estimateId: string;
  sourceRevision: string;
  assignmentVersion: number;
  projectPreferredLanguage: ProjectLanguage | null;
  projectLocation: string | null;
  projectCity: string | null;
  currentDesigner: AssignmentPerson | null;
  pendingRequests: CustomCostingRequest[];
  canRequest: boolean;
  blockedReason: string | null;
  items: DesignerSuggestion[];
  pagination: AssignmentPagination;
}

/** Invitation previews do not grant access to the general estimate or project. */
export interface CustomCostingProjectDuration {
  status: "calculated" | "tentative" | "unavailable";
  workdays: number | null;
}

export interface CustomCostingInboxItem extends Omit<CustomCostingRequest, "canCancel"> {
  projectLocation: string | null;
  preferredLanguage: ProjectLanguage | null;
  scopeSummary: { itemCount: number; roomCount: number };
  projectDuration?: CustomCostingProjectDuration;
  mainLines?: { name: string; quantity: number }[];
  canDecide: boolean;
  canOpenWorkspace: boolean;
  blockedReason: string | null;
}

export interface CustomCostingInboxPage {
  items: CustomCostingInboxItem[];
  pagination: AssignmentPagination;
}

export interface CustomCostingPageQuery {
  limit?: number;
  offset?: number;
  search?: string;
}

export interface RequestCustomCostingInput {
  designerId: string;
  expectedSourceRevision: string;
  expectedAssignmentVersion: number;
  idempotencyKey: string;
}

export interface CancelCustomCostingRequestInput {
  expectedVersion: number;
  idempotencyKey: string;
}

export interface DecideCustomCostingRequestInput {
  expectedVersion: number;
  decision: "accept" | "decline";
  note?: string;
  idempotencyKey: string;
}

export interface CustomCostingLineCommand {
  expectedAssignmentVersion: number;
  expectedSourceFingerprint: string;
  expectedLineVersion: number;
  idempotencyKey: string;
}

export interface SaveCustomCostDraftInput extends CustomCostingLineCommand {
  costs: CustomCostInputs;
}

export interface DecideCustomCostInput extends CustomCostingLineCommand {
  decision: "approve" | "request_changes";
  /** Optional new costs to apply atomically with approval. */
  costs?: CustomCostInputs;
  /** Optional quantity to save with a newly entered price. */
  quantity?: number;
  note?: string;
}
