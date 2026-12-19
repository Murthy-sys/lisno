import type { MaterialDemandProjection } from "../../../../shared/knowledge/materialConfigurationEngine";
import type { EstimatePmcPaymentSplit, EstimatePmcPaymentSummary } from "../../../../shared/estimation/estimatePmcPaymentSplit";
import type { EstimateAggregatePricing } from "../../../../shared/estimation/estimateAggregatePricing";
import type { EstimateDimensions, EstimateDimensionRule } from "../../../../shared/estimation/estimateDimensions";
import type { EstimateComponentPricing, ESTIMATE_COMPONENT_PRICING_BASIS } from "../../../../shared/estimation/estimateComponentPricing";
import type { KnowledgeModeTier } from "../../../../shared/knowledge/knowledgeModeTiers";
import type { CustomCostApprovalReference } from "../../../../shared/estimation/estimateCustomCosting";
import type { LeadFollowUpInput } from "../../../../shared/leads/leadFollowUp";
import type { LeadBudgetBand, LeadRoom, LeadTemperature } from "../../../../shared/projects/projectInitiation";
import { apiClient, type PaginatedData } from "../../api/client";
import type {
  DesignPlanStatus,
  EstimateClientReviewSnapshot,
  EstimateClientReviewSummary,
  EstimateClientFeedback,
  CurrentQuotationApproval,
  QuotationApprovalSource,
  QuotationApprovalState,
  Lead,
  LeadActivity,
  LeadStage
} from "../../api/types";

/** "health": lowest score first, then unscored, Nurture and closed leads. "updated": most recently updated first. */
export type LeadSort = "health" | "updated";

export const leadKeys = {
  all: ["leads"] as const,
  page: (search: string, stage: LeadStage | "all", sort: LeadSort = "health") => ["leads", "page", search.trim().toLowerCase(), stage, sort] as const,
  detail: (id: string) => ["leads", id] as const,
  estimate: (id: string) => ["leads", id, "estimate"] as const,
  activities: (id: string) => ["leads", id, "activities"] as const
};
export function getLeadPage(search = "", stage: LeadStage | "all" = "all", sort: LeadSort = "health") { const query = new URLSearchParams({ limit: "20", offset: "0", sort }); if (search.trim()) query.set("search", search.trim()); if (stage !== "all") query.set("stage", stage); return apiClient.get<PaginatedData<Lead>>(`/leads?${query}`); }
export const getLead = (id: string) => apiClient.get<Lead>(`/leads/${encodeURIComponent(id)}`);
export const createLead = (input: Omit<Lead, "id" | "projectId" | "projectNumber" | "ownerId" | "stage" | "latestActivityAt" | "createdAt" | "updatedAt" | "builder" | "areaSqft" | "targetHandoverAt" | "notes" | "stageEnteredAt" | "lostReason" | "competitorName" | "nextActionSource" | "stageHistory" | "health" | "benchmark">) => apiClient.post<Lead>("/leads", input);
export const updateLead = (id: string, input: Partial<Omit<Lead, "projectNumber">>) => apiClient.patch<Lead>(`/leads/${encodeURIComponent(id)}`, input);
/** The values edited in "Site and scope". Null clears a value; rooms are cleared with an empty list; temperature cannot be cleared. */
export interface LeadSiteScopeInput {
  siteAddress?: string | null;
  builder?: string | null;
  areaSqft?: number | null;
  possessionDate?: string | null;
  roomsInScope?: LeadRoom[];
  decisionMakers?: string | null;
  referredByName?: string | null;
  leadTemperature?: LeadTemperature;
  budgetBand?: LeadBudgetBand | null;
}
/** Never carries stage or next action: those change only through a follow-up. */
export const updateLeadSiteScope = (id: string, input: LeadSiteScopeInput) => apiClient.patch<Lead>(`/leads/${encodeURIComponent(id)}`, input);
export const getLeadActivities = (id: string) => apiClient.get<PaginatedData<LeadActivity>>(`/leads/${encodeURIComponent(id)}/activities?limit=50&offset=0`);
/** Logs a follow-up; a stage change, when requested, is saved in the same write. */
export const addLeadActivity = (id: string, input: LeadFollowUpInput) => apiClient.post<{ activity: LeadActivity; lead: Lead }>(`/leads/${encodeURIComponent(id)}/activities`, input);
export interface LegacyEstimateLineInput {
  id?: string;
  source?: "legacy";
  catalogueId: string;
  roomName: string;
  specification: string;
  unit: string;
  rate: number;
  quantity: number;
  included: boolean;
}

export type EstimateClassification = "standard" | "special";
export type EstimateCustomizationType = "standard" | "custom";
export type EstimatePricingMode = "pmc" | "sub_vendor" | "in_house";
export type EstimateRateSource = "configuration" | "manual" | "designer_approved";

export interface ConfiguredEstimateLineInput {
  source: "configuration";
  itemType?: "main_line" | "temporary";
  classification?: EstimateClassification;
  customizationType?: EstimateCustomizationType;
  pricingMode?: EstimatePricingMode;
  modeTier?: KnowledgeModeTier;
  selectedInHouseComponentIds?: string[];
  pricingBasis?: typeof ESTIMATE_COMPONENT_PRICING_BASIS;
  componentPricingFingerprint?: string;
  rateSource?: EstimateRateSource;
  customCostApproval?: CustomCostApprovalReference;
  id?: string;
  catalogueId: string;
  roomId: string;
  roomName: string;
  mainBasketId: string;
  subBasketId: string | null;
  mainLineId: string;
  recommendationSourceMainLineIds?: string[];
  quantityBasis?: import("../../../../shared/estimation/roomMeasurements").QuantityBasis;
  quantityParentId?: string;
  revisionId: string;
  itemVersion?: number;
  revisionVersion?: number;
  uomId: string;
  dimensions?: EstimateDimensions;
  expectedDimensionRule?: EstimateDimensionRule;
  quantity: number;
  ratePaise: number | null;
  included: boolean;
}

export type EstimateLineInput = LegacyEstimateLineInput | ConfiguredEstimateLineInput;

export interface ConfiguredEstimateLine extends Omit<ConfiguredEstimateLineInput, "itemType"> {
  pmcPaymentSplit?: EstimatePmcPaymentSplit;
  pmcVendorPayable?: true;
  pmcMarginSnapshot?: { vendorAmountPaise?: number; pmcMarginBps: number; pmcMarginAmountPaise: number };
  roomMismatch?: boolean;
  componentPricing?: EstimateComponentPricing;
  aggregatePricing?: EstimateAggregatePricing;
  inHouseUsage?: "estimator" | "execution" | null;
  inHousePricingState?: "ready" | "incomplete" | "invalid";
  configurationPricingChanged?: boolean;
  configurationPricingIssue?: string;
  dimensionsMandatory?: boolean;
  dimensionRule?: EstimateDimensionRule | null;
  dimensionsNeedReview?: boolean;
  configurationDimensionsChanged?: boolean;
  estimateNotes?: string[];
  clientVisible?: boolean;
  itemType?: "main_line" | "temporary";
  id: string;
  mainBasketName: string;
  subBasketName: string | null;
  mainLineName: string;
  uomName: string;
  uomCode: string;
  uomDecimalScale: number;
  sourceItemStatus?: "draft" | "active" | "inactive";
  sourceRevisionStatus?: "draft" | "active";
  sourceItemVersion?: number;
  sourceRevisionVersion?: number;
  configurationUomChanged?: boolean;
  configurationSourceUnavailable?: boolean;
  previousUomName?: string;
  unit: string;
  specification: null;
  rate: number | null;
  amount: number | null;
  amountPaise: number | null;
}

export interface LegacyEstimateLine extends LegacyEstimateLineInput {
  clientVisible?: boolean;
  id?: string;
  amount?: number;
  amountPaise?: number;
}

export type EstimateLine = LegacyEstimateLine | ConfiguredEstimateLine;

export interface EstimateDraftInput {
  propertyType: string;
  bedroomCount?: number | null;
  rooms: Array<Record<string, unknown>>;
  scopes: string[];
  selectedMainBasketIds?: string[];
  selectedMainBasketClassifications?: Array<{ mainBasketId: string; classification: EstimateClassification }>;
  expectedVersion?: number;
  lineItems: EstimateLineInput[];
}
export interface EstimateDraftSaveInput extends EstimateDraftInput {
  claudeReview?: { jobId: string; fingerprint: string;
    selections: import("../../../../backend/src/contracts/estimate-claude").ClaudeDraftSelection[] };
  designerAdditionPreview?: true;
  designerAdditionProposalDigest?: string;
  designerDraftContext?: { mode: "add" | "edit"; reason: string; line: { roomId: string; mainLineId: string } | { lineId: string } };
  designerDraftSubmission?: { id: string; expectedDraftVersion: number; requestId: string };
  existingItemRevision?: {
    action: "preview" | "submit";
    lineId: string;
    reason: string;
    proposalDigest?: string;
    proposedCustomUnitRatePaise?: number;
  };
}
export type DesignerDraftInput = Omit<EstimateDraftSaveInput, "designerDraftSubmission" | "existingItemRevision" | "designerAdditionPreview" | "designerAdditionProposalDigest">;
export interface DesignerPrivateDraft {
  id: string;
  projectId: string;
  estimateId: string;
  version: number;
  sourceVersion: number;
  mode: "add" | "edit";
  reason: string;
  input: DesignerDraftInput | null;
  stale: boolean;
  updatedAt: string;
  legacyRecoveryRequired?: boolean;
  legacyRecoveryItem?: { lineId: string; name: string; quantity: number; unit: string };
}
export interface ExistingItemRevisionAmounts {
  originalLinePaise: number;
  proposedLinePaise: number;
  originalSubtotalPaise: number;
  proposedSubtotalPaise: number;
  originalTotalPaise?: number;
  proposedTotalPaise?: number;
  approverRole: "estimator_sales" | "super_admin";
}
export interface ExistingItemRevision extends ExistingItemRevisionAmounts {
  id?: string;
  changeKind?: "add" | "edit";
  projectId: string;
  estimateId: string;
  lineId: string;
  status: "preview" | "pending" | "returned" | "approved" | "awaiting_client" | "client_approved" | "client_changes_requested" | "stale";
  reason: string;
  expectedVersion: number;
  reviewerNote?: string;
  proposalDigest?: string;
  changes?: Array<{ label: string; approved: string; proposed: string }>;
}
export interface ExistingItemRevisionTask extends ExistingItemRevision {
  id: string;
  projectName: string;
  itemName: string;
  leadId: string;
}
export type EstimateStatus = "draft" | "pending_manager_assignment" | "pending_designer_approval" | "designer_changes_requested" | "ready_for_client" | "sent_to_client" | "client_changes_requested" | "client_approved";
export interface EstimationLifecycle {
  workflowVersion: 2 | 3;
  phase: "pre" | "post";
  status: EstimateStatus;
  requirementsVersion: number;
  pricedRevision?: number;
  designStartedAt?: string | null;
  salesApproval?: { actorId: string; pricedRevision: number; estimateVersion: number; sourceDigest: string; approvedAt: string } | null;
  designApproval?: { reviewRoundId: string; designPlanVersion: number; designScopeRevision: number; estimateReviewRoundId: string; approvedAt: string } | null;
  editClosedAt: string | null;
  preApproval: { reviewRoundId: string; estimateVersion: number; approvedAt: string } | null;
  finalApproval: { reviewRoundId: string; estimateVersion: number; approvedAt: string; requirementsVersion: number; designReviewRoundId: string | null; designPlanVersion: number | null; designScopeRevision: number } | null;
  designScopeRevision: number;
  approvedDesignScopeRevision: number | null;
  pendingReviewRoundId: string | null;
  preparationSnapshotId: string | null;
}
export interface EstimateDraft extends Omit<EstimateDraftInput, "lineItems"> {
  proposalScope?: import("../../../../shared/estimation/estimateProposalScope").ProposalScopeConfirmation;
  proposalPreview?: import("../../../../shared/estimation/estimateProposal").EstimateProposalMetadata;
  materialDemandByLine?: Readonly<Record<string, MaterialDemandProjection>>;
  furnitureVisitFeeChange?: "added" | "removed";
  currentFurnitureVisitQuote?: { sourceReviewRoundId: string; estimateVersion: number; snapshot: EstimateClientReviewSnapshot };
  designerRemovableLineIds?: string[];
  salesRevisionRequest?: { lineId: string; reason: string };
  existingItemRevision?: ExistingItemRevision;
  existingItemRevisionBaseline?: { lineItems: EstimateLine[] };
  existingItemRevisionInventory?: { lineItems: EstimateLine[] };
  designerDraftContext?: { mode: "add" | "edit"; reason: string; lineId: string };
  pmcPaymentSummary?: EstimatePmcPaymentSummary;
  readonly projectNumber?: string | null;
  capabilities?: {
    canUnlockQuotation: boolean;
    canPublishQuotation?: boolean;
    canPrepareQuotationSubmission?: boolean;
    canChangePricingMode?: boolean;
    canRequestSalesEstimateRevision?: boolean;
    canRequestExistingItemRevision?: boolean;
    canSaveEstimateDraft?: boolean;
    canRequestDesignerAdditionApproval?: boolean;
    canPreviewCostedDesignerAddition?: boolean;
    designerAdditionCostingPending?: boolean;
    designerAdditionLineId?: string;
  };
  id: string;
  version?: number;
  lineItems: EstimateLine[];
  subtotal: number;
  gst: number;
  total: number;
  subtotalPaise?: number;
  gstPaise?: number;
  totalPaise?: number;
  roundOffPaise?: number;
  status: EstimateStatus;
  approvalRequired: boolean;
  assignedDesignerId?: string | null;
  projectId?: string | null;
  clientReview?: EstimateClientReviewSummary | null;
  clientFeedback?: EstimateClientFeedback | null;
  designPlanStatus?: DesignPlanStatus | null;
  designPlanVersion?: number;
  estimation?: EstimationLifecycle | null;
  preApprovedReview?: { reviewRoundId: string; estimateVersion: number; snapshot: EstimateClientReviewSnapshot } | null;
  quotationApprovalState?: QuotationApprovalState;
  currentQuotationApproved?: boolean;
  requiresClientReapproval?: boolean;
  quotationApprovalSource?: QuotationApprovalSource | null;
  currentQuotationApproval?: CurrentQuotationApproval | null;
}
export interface SavedEstimate extends EstimateDraft {
  leadId: string;
  updatedAt: string;
  lead: Pick<Lead, "id" | "projectNumber" | "clientName" | "clientEmail" | "clientMobile" | "projectName" | "propertyType" | "location"> | null;
}
export const getLeadEstimate = (id: string) => apiClient.get<EstimateDraft | null>(`/leads/${encodeURIComponent(id)}/estimate`);
const designerDraftPath = (id: string) => `/leads/${encodeURIComponent(id)}/estimate/designer-draft`;
export const designerDraftKey = (actorId: string, sessionId: string | undefined, leadId: string, projectId?: string, estimateId?: string, mode?: DesignerPrivateDraft["mode"]) =>
  ["designer-estimate-draft", actorId, sessionId, leadId, projectId, estimateId, mode] as const;
export const getDesignerDraft = (id: string, mode: DesignerPrivateDraft["mode"], signal?: AbortSignal) =>
  apiClient.get<DesignerPrivateDraft | null>(`${designerDraftPath(id)}?mode=${mode}`, { signal, showGlobalLoader: false });
export const saveDesignerDraft = (id: string, input: {
  expectedDraftVersion: number | null; sourceVersion: number;
  mode: DesignerPrivateDraft["mode"]; reason: string; input: DesignerDraftInput;
}) => apiClient.put<DesignerPrivateDraft>(designerDraftPath(id), input);
export const discardDesignerDraft = (id: string, mode: DesignerPrivateDraft["mode"], expectedDraftVersion: number) =>
  apiClient.delete<null>(designerDraftPath(id), { mode, expectedDraftVersion });
export const requestSalesEstimateRevision = (id: string, input: { expectedVersion: number; lineId: string; reason: string }) =>
  apiClient.post<EstimateDraft>(`/leads/${encodeURIComponent(id)}/estimate/sales-revision-request`, input);
export const withdrawSalesEstimateRevision = (id: string, expectedVersion: number) =>
  apiClient.delete<EstimateDraft>(`/leads/${encodeURIComponent(id)}/estimate/sales-revision-request`, { expectedVersion });
export const getSavedEstimates = () => apiClient.get<SavedEstimate[]>("/estimates");
export const saveLeadEstimate = (id: string, input: EstimateDraftSaveInput) => apiClient.put<EstimateDraft>(`/leads/${encodeURIComponent(id)}/estimate`, input);
export const estimateRevisionApprovalKey = ["estimate-revision-approvals"] as const;
export const getEstimateRevisionApprovals = () => apiClient.get<ExistingItemRevisionTask[]>("/estimate-revision-approvals", { showGlobalLoader: false });
export const decideEstimateRevision = (id: string, input: { expectedVersion: number; decision: "approve" | "return"; note: string }) =>
  apiClient.post<ExistingItemRevision>(`/estimate-revision-approvals/${encodeURIComponent(id)}/decision`, input);
export const submitLeadEstimate = (id: string, expectedVersion?: number, approveSales = false, revisionReason?: string) => apiClient.post<EstimateDraft>(`/leads/${encodeURIComponent(id)}/estimate/submit`, { ...(expectedVersion === undefined ? {} : { expectedVersion }), ...(approveSales ? { approveSales: true } : {}), ...(revisionReason ? { revisionReason } : {}) });
export const requestCostedDesignerAdditionApproval = (id: string, expectedVersion: number, command: { designerAdditionPreview: true } | { designerAdditionProposalDigest: string }) =>
  apiClient.post<EstimateDraft>(`/leads/${encodeURIComponent(id)}/estimate/submit`, { expectedVersion, ...command });
export const sendEstimateToClient = (estimateId: string, expectedVersion?: number, approveSales = false, revisionReason?: string) => apiClient.post<EstimateDraft>(`/estimates/${encodeURIComponent(estimateId)}/send-client`, { ...(expectedVersion === undefined ? {} : { expectedVersion }), ...(approveSales ? { approveSales: true } : {}), ...(revisionReason ? { revisionReason } : {}) });
export const retryEstimateClientEmail = (
  estimateId: string,
  input: { roundId: string; version: number }
) => apiClient.post<EstimateClientReviewSummary>(
  `/estimates/${encodeURIComponent(estimateId)}/client-email/retry`,
  input
);
export const downloadEstimatePdf = (estimateId: string) =>
  apiClient.getBlob(`/estimates/${encodeURIComponent(estimateId)}/pdf`);
