import { submissionStatus } from "./submissionStatus";
import { isFurnitureVisitFeeLine } from "../../../../shared/projects/furnitureVisitFee";
import type { EstimateTierComparisonInput } from "../estimates/estimateTierComparisonApi";
import { ProjectId } from "../../components/projects/ProjectId";
import { invalidateProjectIdentityQueries } from "../../api/projectNameSync";
import { useEstimateInHousePricing } from "./useEstimateInHousePricing";
import { calculateEstimateTotal } from "../../../../shared/estimation/estimateTotalRounding";
import { allocateEstimatePayables, estimatePriceIncludingGst, estimateGstLabel } from "../../../../shared/estimation/estimateGstPresentation";
import { proposalQuantityPriceDetail } from "../../../../shared/estimation/estimateQuantityPresentation";
import { ESTIMATE_COMPONENT_PRICING_BASIS } from "../../../../shared/estimation/estimateComponentPricing";
import { canonicalEstimateDimensions, estimateDimensionRulesEqual } from "../../../../shared/estimation/estimateDimensions";
import { KNOWLEDGE_MODE_TIER_LABELS } from "../../../../shared/knowledge/knowledgeModeTiers";
import { ProjectChatNavigation } from "../messages";
import { ProjectStatusButton } from "../project-status/ProjectStatusButton";
import { Dialog } from "../../components/ui/Dialog";
import { Button } from "../../components/ui/Button";
import { Field, Select, Textarea } from "../../components/ui/Field";
import { EstimateSubmissionChecklist } from "./EstimateSubmissionChecklist";
import { EstimateSetupFields } from "../estimates/EstimateSetupFields";
import { EstimateSetupBaskets, ConfigureSelectionFooter } from "../estimates/EstimateSetupBaskets";
import { EstimateBuilderArea } from "../estimates/EstimateBuilderArea";
import { EstimateNavigationGuard } from "../estimates/EstimateNavigationGuard";
import { useInfiniteQuery, useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { roomGeometry, type RoomMeasurements as MeasurementFields } from "../../../../shared/estimation/roomMeasurements";
import { RoomMeasurements } from "./RoomMeasurements";
import { separatePlanRooms, type PlanRoomChange } from "./FloorPlanMeasurementReview";
import { coveredPlanWork, mappedPlanRows, measuredPlanLine, planItemChoices } from "./floorPlanItems";
import { planBathroomDefinition } from "./planBathroomTargets";
import { unmatchedPlanWork } from "./planWorkSuggestions";
import { PlanFurnitureRows } from "./PlanFurnitureRows";
import { savedFurniture } from "./planFurniture";
import { applyFurnitureQuantity, matchRoomFurniture, pendingRoomFurniture } from "./planFurnitureItems";
import { MeasuredWorkSuggestions } from "./MeasuredWorkSuggestions";
import { reconnectRecommendationQuantity, resolveQuantities, quantityIssues } from "./estimateQuantityResolver";
import { RequiredItemRecovery } from "./RequiredItemRecovery";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { Armchair, Hammer, Layers, PanelTop, Paintbrush, Sofa, Wrench, Zap } from "lucide-react";

import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import type { EstimateClientReviewSummary, Lead } from "../../api/types";
import { AsyncState } from "../../components/ui/AsyncState";
import { adminProjectKeys } from "../admin/adminProjectsApi";
import { dashboardKeys } from "../admin/dashboard/superAdminDashboardApi";
import { clientKeys } from "../client/clientApi";
import { getQuotationRevision } from "../client/quotationApi";
import { estimateRequirementsKeys, getEstimateRequirements } from "../client/estimateRequirementsApi";
import { estimateWorkflowKeys } from "../estimates/estimateWorkflowApi";
import { currentQuotationApprovalState, currentQuotationIsApproved } from "../estimates/quotationApproval";
import { projectWorkflowKeys } from "../workflow/projectWorkflowApi";
import { calculateEstimateTotals, resolveRate } from "./estimateEngine";
import { estimateBuilderSections } from "./estimateBuilderCatalogue";
import { LineItemRow } from "./LineItemRow";
import { EstimateBuilder, type BuilderLine, type BuilderRoom, type BuilderSection } from "./EstimateBuilder";
import { DesignerEstimateLinePicker } from "./DesignerEstimateLinePicker";
import { ConfiguredEstimateBuilder, ConfiguredLineRow, getPmcToggleTarget } from "./ConfiguredEstimateBuilder";
import { CustomCostingDialog, customCostingStateLabels } from "./CustomCostingPanel";
import { costingDenied, customCostingKeys, useCustomCostingWorkspace } from "./customCostingApi";
import { configuredPmcMargin, configuredCustomPriceIsCurrent, configuredLineIsCustom, estimatePricingModeLabels, formatRateInput } from "./configuredEstimate";
import { isEstimationLinePriceVisible } from "./estimationCatalogueVisibility";
import { createConfiguredEstimateViewState } from "./useConfiguredEstimateViewState";
import { emptyAutomaticBasketIds, inferEmptySavedBasketIds, inferRecommendationOnlyBasketIds, salesCatalogueBrowseBasketIds } from "./salesRecommendationScope";
import { EstimateRevisionNavigation } from "./EstimateRevisionNavigation";
import { EstimateRevisionView } from "./EstimateRevisionView";
import { ClaudeDraftWorkflow } from "./ClaudeDraftWorkflow";
import { EstimateDesignBrief } from "./EstimateDesignBrief";
import { EstimateProposalTerms, proposalScopeKey, type SavedScope } from "./EstimateProposalTerms";
import { EstimateItemReviewPanel, type MissingItemDraft } from "./EstimateItemReviewPanel";
import { isTemporaryPriceApproved, priceApprovalBlocker, useEstimateItemReviews } from "./estimateItemReviewsApi";
import { clientEstimateItemName } from "../../../../shared/estimation/estimateClientDescription";
import { SalesQuotationPdfAction } from "./SalesQuotationPdfAction";
import { downloadEstimateRevisionPdf, estimateRevisionKeys, estimateRevisionLabel, getEstimateRevision, getEstimateRevisions } from "./estimateRevisionsApi";
import { configuredLineCanInclude, configuredTierSelectionUnavailableReason, configuredTierUnavailableReason, type ConfiguredTierGroupScope, configuredUsesComponentPricing, configuredComponentPricing, configuredAggregatePricing, configuredInHouseGoverned, configuredPricingSourceKey, configuredDimensionsIssue, configuredInHouseSelectionIssue, buildConfiguredLines, createConfiguredLine, configuredLineAmountPaise, configuredLinePreviewAmountPaise, configuredQuantityUnits, deselectConfiguredRecommendationSources, parseSellingRate, proposedCustomLinePricing, restoreConfiguredLine, updateConfiguredLinePricing, type ConfiguredLineDraft } from "./configuredEstimate";
import { estimationCatalogueKeys, getEstimationCatalogue, getEstimationCatalogueRecommendations } from "./estimationCatalogueApi";
import { MainBasketSelectionCard } from "./MainBasketSelectionCard";
import { buildRoomRecommendations, partitionRoomRecommendationSources, recommendationLines, recommendationSourceIdentity, type RecommendedLineTarget } from "./roomRecommendations";
import { estimatorRequiredBy, estimatorRequiredRemovalSources, reconcileEstimatorRequiredSelection } from "./estimatorRecommendationSelection";
import { syncRecommendationOrigins } from "./syncRecommendationOrigins";
import { EstimateDeliveryStatus } from "./EstimateDeliveryStatus";
import { EstimateClientFeedback } from "./EstimateClientFeedback";
import { EstimatePlanChangeRequests } from "./EstimatePlanChangeRequests";
import { getEstimateRoomDefinitions, getRoomIcon, mergeSelectedRoomDefinitions, parseBedroomCount, requiresBedroomCount } from "./estimateRoomOptions";
import { StaffEstimateCollaboration } from "./StaffEstimateCollaboration";
import { StaffEstimateRequirements } from "./StaffEstimateRequirements";
import { refreshEstimateCollaboration } from "./estimateCollaborationQueries";
import { EstimateRevisionAmounts, EstimateRevisionStatus } from "./EstimateRevisionApprovals";
import { configuredLineEditingFingerprint, estimateDraftFingerprint } from "./estimateDraftFingerprint";
import { useQuotationRevision } from "./useQuotationRevision";
import { designerDraftKey, estimateRevisionApprovalKey, getLead, getLeadEstimate, leadKeys, requestCostedDesignerAdditionApproval, requestSalesEstimateRevision, retryEstimateClientEmail, saveDesignerDraft, saveLeadEstimate, sendEstimateToClient, submitLeadEstimate, withdrawSalesEstimateRevision, type ConfiguredEstimateLine, type DesignerDraftInput, type DesignerPrivateDraft, type EstimateClassification, type EstimateDraft, type EstimateDraftInput, type EstimateDraftSaveInput, type EstimateLine, type EstimateLineInput } from "./leadsApi";
import "../../styles/estimator-dashboard.css";

const configuredSellingPricing = (line: ConfiguredLineDraft) => configuredInHouseGoverned(line) ? configuredAggregatePricing(line) : configuredComponentPricing(line);

function savedEstimateItemType(line: EstimateLine) {
  if (line.source !== "configuration") return "Legacy";
  if (line.itemType === "temporary") return "Temporary";
  return line.customizationType === "custom" ? "Custom" : "Standard";
}

function canReuseRevisionCustomRate(line: ConfiguredLineDraft, approved?: ConfiguredEstimateLine) {
  return approved?.customizationType === "custom" && Number.isSafeInteger(approved.amountPaise) &&
    line.rateSource === "designer_approved" && Boolean(approved.customCostApproval?.decisionId) &&
    Boolean(approved.customCostApproval?.sourceFingerprint) &&
    line.quantity === approved.quantity && line.pricingMode === approved.pricingMode &&
    (line.modeTier ?? "signature") === (approved.modeTier ?? "signature") &&
    (line.classification ?? "standard") === (approved.classification ?? "standard") &&
    line.revisionId === approved.revisionId && line.uomId === approved.uomId &&
    line.customCostApproval?.decisionId === approved.customCostApproval?.decisionId &&
    line.customCostApproval?.sourceFingerprint === approved.customCostApproval?.sourceFingerprint &&
    (line.sourceItemVersion ?? line.itemVersion) === approved.sourceItemVersion &&
    (line.sourceRevisionVersion ?? line.revisionVersion) === approved.sourceRevisionVersion &&
    !line.configurationPricingChanged && !line.uomNeedsQuantityReview && !line.dimensionsNeedReview &&
    (line.customCostingState === undefined || line.customCostingState === "approved" || line.customCostingState === "not_required") &&
    parseSellingRate(line.rateInput).paise === approved.ratePaise &&
    JSON.stringify(canonicalEstimateDimensions(line.dimensions)) === JSON.stringify(canonicalEstimateDimensions(approved.dimensions)) &&
    JSON.stringify([...(line.selectedInHouseComponentIds ?? [])].sort()) === JSON.stringify([...(approved.selectedInHouseComponentIds ?? [])].sort());
}

function savedRevisionLineInput(line: EstimateLine): EstimateLineInput {
  const { id, catalogueId, roomName, quantity, included } = line;
  const base = { id, catalogueId, roomName, quantity, included };
  if (line.source !== "configuration") return { ...base, source: "legacy", specification: line.specification, unit: line.unit, rate: line.rate };
  return {
    ...base, source: "configuration", itemType: line.itemType,
    classification: line.classification, customizationType: line.customizationType, modeTier: line.modeTier,
    pricingMode: line.pricingMode, rateSource: line.rateSource, ratePaise: line.ratePaise,
    roomId: line.roomId, mainBasketId: line.mainBasketId, subBasketId: line.subBasketId, mainLineId: line.mainLineId,
    revisionId: line.revisionId, uomId: line.uomId,
    dimensions: line.dimensions, expectedDimensionRule: line.dimensionRule ?? undefined,
    quantityBasis: line.quantityBasis, quantityParentId: line.quantityParentId,
    recommendationSourceMainLineIds: line.recommendationSourceMainLineIds,
    selectedInHouseComponentIds: line.selectedInHouseComponentIds
  };
}

const scopeIcons: Record<string, typeof Sofa> = {
  FC: PanelTop, FL: Layers, CA: Hammer, PA: Paintbrush, EL: Zap, CV: Wrench, LF: Armchair
};
function RoomIcon({ typeId }: { typeId: string }) {
  const Icon = getRoomIcon(typeId);
  return <Icon size={16} aria-hidden="true" />;
}
function TabIcon({ tab }: { tab: EstimateTab }) {
  return <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{tab === "builder" ? <><rect x="5" y="5" width="14" height="16" rx="1" /><path d="M9 5V3h6v2M9 10h6M9 14h6M9 18h4" /></> : tab === "summary" ? <><path d="M4 20V11M9 20V5M14 20v-8M19 20V8M3 20h18" /></> : tab === "proposal" ? <><path d="M6 2h9l4 4v16H6zM15 2v5h4M9 11h7M9 15h7M9 19h5" /></> : <circle cx="12" cy="12" r="8" />}</svg>;
}
type EstimateTab = "configure" | "builder" | "summary" | "proposal";
type PublicationAction = "submit" | "send";
type RoomDraft = Record<string, unknown> & MeasurementFields & { id: string; typeId: string; label: string; icon: string; sqft: number; length: number | null; width: number | null };
type LineDraft = { id: string; persistedId?: string; catalogueId: string; sectionId: string; sectionLabel: string; roomName: string; specification: string; options: readonly string[]; unit: string; rate: number; quantity: number; included: boolean };
type BuilderRow = {
  id: string;
  description: string;
  unit: string;
  baseRate: number;
  rates: Readonly<Record<string, number>> | null;
  specifications: readonly string[];
  quantityBasis: string;
};
const catalogueRows: BuilderRow[] = estimateBuilderSections.flatMap(
  (section) => Array.from(section.rows as unknown as readonly BuilderRow[])
);
const money = (value: number) => `₹${value.toLocaleString("en-IN")}`;
const moneyPaise = (value: number) => money(value / 100);
const selectedItemCountLabel = (count: number) => `${count} selected item${count === 1 ? "" : "s"}`;
const deliveryCopy: Record<EstimateClientReviewSummary["deliveryStatus"], string> = {
  queued: "Email queued",
  sending: "Email sending",
  sent: "Email sent",
  failed: "Email delivery failed",
  disabled: "Email unavailable"
};
const publicationNotice = (
  portalCopy: string,
  review: EstimateClientReviewSummary | null | undefined
) => {
  if (!review) return "Submitted for approval. Portal access is unconfirmed.";
  const availability = review.portalAvailableAt ? portalCopy : "Submitted for approval. Portal access is unconfirmed.";
  return `${availability} ${deliveryCopy[review.deliveryStatus]}.`;
};

function designerDraftContextMatches(estimate: EstimateDraft, input: EstimateDraftSaveInput) {
  const submitted = input.designerDraftContext;
  const saved = estimate.designerDraftContext;
  if (!submitted) return !saved;
  const selector = submitted.line;
  const lineId = "lineId" in selector ? selector.lineId : estimate.lineItems.find(line =>
    line.source === "configuration" && line.roomId === selector.roomId && line.mainLineId === selector.mainLineId
  )?.id;
  return Boolean(lineId && saved?.lineId === lineId && saved.mode === submitted.mode && saved.reason === submitted.reason);
}

type EstimateWorkspaceProps = {
  leadId?: string;
  returnTo?: string;
  designerChange?: {
    mode: "add" | "edit"; reason: string; resume?: boolean; resumeLineId?: string; resumeVersion?: number; projectId?: string; estimateId?: string;
    privateDrafts?: boolean; privateDraft?: DesignerPrivateDraft; resumePrivate?: DesignerPrivateDraft; privateDraftUnavailable?: boolean;
  };
  onExitGuardChange?: (guard: (() => Promise<boolean>) | null) => void;
};

export function LeadEstimateWorkspace({ leadId: requestedLeadId, returnTo, designerChange, onExitGuardChange }: EstimateWorkspaceProps = {}) {
  const { leadId: routeLeadId = "" } = useParams();
  const leadId = requestedLeadId ?? routeLeadId;
  const auth = useAuth();
  const actorId = auth.user?.id ?? "";
  return <LeadEstimateWorkspaceForLead key={JSON.stringify([leadId, actorId, auth.reviewSession?.id, auth.user?.role])}
    actorId={actorId} leadId={leadId} returnTo={returnTo} designerChange={designerChange} onExitGuardChange={onExitGuardChange} />;
}

function retainProjectNumber<T extends { readonly projectNumber?: string | null }>(value: T, current: { readonly projectNumber?: string | null } | null | undefined): T {
  return value.projectNumber === undefined && current?.projectNumber
    ? { ...value, projectNumber: current.projectNumber }
    : value;
}

// A lead can request a single review of its attachment. Keep files and extracted
// data out of browser history, and consume the request before any draft edits.
function useRequestedPlanDate(leadId: string): string | undefined {
  const location = useLocation();
  const navigate = useNavigate();
  const [requested] = useState<string | undefined>(() => {
    const intent = location.state?.reviewFloorPlan;
    return intent?.leadId === leadId && typeof intent.uploadedAt === "string" ? intent.uploadedAt : undefined;
  });
  useEffect(() => {
    if (!location.state?.reviewFloorPlan) return;
    const { reviewFloorPlan, ...remaining } = location.state;
    const { pathname, search, hash } = location;
    navigate({ pathname, search, hash }, { replace: true, state: remaining, preventScrollReset: true });
  }, [location, navigate]);
  return requested;
}

function LeadEstimateWorkspaceForLead({ leadId, returnTo, actorId, designerChange, onExitGuardChange }: EstimateWorkspaceProps & { leadId: string; actorId: string }) {
  const requestedPlanDate = useRequestedPlanDate(leadId);
  const [drawerLineKey, setDrawerLineKey] = useState<string>();
  const drawerLineRef = useRef<HTMLDivElement>(null);
  const drawerItemsRef = useRef<HTMLDivElement>(null);
  const [reviewedDraftVersion, setReviewedDraftVersion] = useState<number>();
  const reviewingSavedDraft = reviewedDraftVersion !== undefined;
  const savedDraftReviewId = useId();
  const savedDraftHeadingRef = useRef<HTMLHeadingElement>(null);
  const savedDraftTriggerRef = useRef<HTMLButtonElement>(null);
  const shouldRestoreReviewTrigger = useRef(false);
  useLayoutEffect(() => {
    if (reviewingSavedDraft) {
      savedDraftHeadingRef.current?.focus();
    } else if (shouldRestoreReviewTrigger.current) {
      shouldRestoreReviewTrigger.current = false;
      const trigger = savedDraftTriggerRef.current;
      if (trigger && !trigger.disabled) trigger.focus();
      else drawerItemsRef.current?.focus();
    }
  }, [reviewingSavedDraft]);
  const addedInDrawer = useRef(new Set<string>());
  const focusAfterDrawerRemoval = useRef(false);
  const closeDecisionRef = useRef<((leave: boolean) => void) | null>(null);
  const [confirmDrawerClose, setConfirmDrawerClose] = useState(false);
  const resumeReason = designerChange?.reason.trim();
  const [itemReasons, setItemReasons] = useState<Record<string, string>>({});
  const itemReasonBaselines = useRef<Record<string, string>>({});
  const itemReasonFieldId = useId();
  const auth = useAuth();
  const submitBlockerId = useId();
  const queryClient = useQueryClient();
  const privateDrafts = designerChange?.privateDrafts === true;
  const privateKey = designerDraftKey(actorId, auth.reviewSession?.id, leadId, designerChange?.projectId, designerChange?.estimateId, designerChange?.mode);
  const privateDraft = designerChange?.privateDraft;
  const [privateDraftResume, setPrivateDraftResume] = useState(designerChange?.resumePrivate);
  const restoredPrivateDraft = useRef(false);
  const activePrivateDraft = useRef(privateDraftResume);
  const privateSubmissionAttempt = useRef<{ snapshot: DesignerPrivateDraft; payload: string; requestId: string } | null>(null);
  const privateDraftConflict = privateDrafts && Boolean(designerChange?.privateDraftUnavailable || privateDraft?.stale ||
    activePrivateDraft.current && (privateDraft || !privateSubmissionAttempt.current) &&
    (privateDraft?.id !== activePrivateDraft.current.id || privateDraft.version !== activePrivateDraft.current.version));
  const [privateRestoreIssue, setPrivateRestoreIssue] = useState("");
  const [discardAdditionOpen, setDiscardAdditionOpen] = useState(false);
  const discardAdditionTrigger = useRef<HTMLButtonElement>(null);
  const [pendingPublication, setPendingPublication] = useState<{ action: PublicationAction; context: string } | null>(null);
  const publicationInFlight = useRef(false);
  const publicationTriggerRef = useRef<HTMLElement | null>(null);
  const publicationFeedbackRef = useRef<HTMLDivElement>(null);
  const [publicationFeedback, setPublicationFeedback] = useState<{ action: PublicationAction; message?: string; attempt: number } | null>(null);
  const [selectedRevisionId, setSelectedRevisionId] = useState<string | null>(null);
  const [historicalRoomId, setHistoricalRoomId] = useState<string | null>(null);
  const [builderViewState, setBuilderViewState] = useState(createConfiguredEstimateViewState);
  const [revisionDownloadError, setRevisionDownloadError] = useState("");
  const [downloadingRevisionId, setDownloadingRevisionId] = useState<string | null>(null);
  const [deniedHistoryScope, setDeniedHistoryScope] = useState<string | null>(null);
  const revisionDownloadController = useRef<AbortController | null>(null);
  const revisionFocusPending = useRef(false);
  const workspaceRef = useRef<HTMLElement>(null);
  const [costingLineKey, setCostingLineKey] = useState<string | null>(null);
  const costingTriggerRef = useRef<HTMLElement | null>(null);
  const footerRef = useRef<HTMLElement>(null);
  // Keep dismissal across view mounts; accepted manual scope changes start a new room choice context.
  const [recommendationPopupByRoom, setRecommendationPopupByRoom] = useState<Record<string, boolean>>({});
  const [recommendationSelectionByRoom, setRecommendationSelectionByRoom] = useState<Record<string, number>>({});
  const [recommendationOnlyBasketIds, setRecommendationOnlyBasketIds] = useState<Set<string>>(() => new Set());
  const pendingRecommendedLineKeys = useRef(new Set<string>());
  const pendingAddedLineKeys = useRef(new Set<string>());
  const itemAddedBasketIds = useRef(new Set<string>());
  // Saved selections do not record whether Setup or a recommendation introduced
  // their basket. Only additions witnessed by this session authorize removal.
  const recommendationAddedBasketIds = useRef(new Set<string>());
  const [browsedRecommendationBasketsByRoom, setBrowsedRecommendationBasketsByRoom] = useState<Record<string, ReadonlySet<string>>>({});
  const historical = selectedRevisionId !== null;
  const lead = useQuery({
    queryKey: leadKeys.detail(leadId),
    queryFn: async () => retainProjectNumber(await getLead(leadId), queryClient.getQueryData<Lead>(leadKeys.detail(leadId))),
    refetchOnMount: requestedPlanDate ? "always" : true
  });
  const saved = useQuery({ queryKey: leadKeys.estimate(leadId), queryFn: async () => {
    const estimate = await getLeadEstimate(leadId);
    return estimate ? retainProjectNumber(estimate, queryClient.getQueryData<EstimateDraft>(leadKeys.estimate(leadId))) : null;
  }, retry: false,
    refetchOnMount: "always",
    refetchInterval: query => {
      const status = query.state.data?.existingItemRevision?.status;
      return designerChange && (status === "pending" || status === "approved" || status === "awaiting_client" ||
        designerChange.mode === "add" && query.state.data?.capabilities?.designerAdditionCostingPending) ? 5000 : false;
    },
    refetchOnWindowFocus: query => Boolean(designerChange) ||
      auth.user?.role === "estimator_sales" && query.state.data?.estimation?.phase === "post" ? "always" : false });
  const [resumeVerified, setResumeVerified] = useState(false);
  const resumeVersion = useRef(designerChange?.resumeVersion);
  const resumeChecking = resumeVersion.current !== undefined && !resumeVerified;
  const resumeFresh = saved.isFetchedAfterMount && saved.isSuccess && !saved.isFetching;
  const resumeMismatch = resumeChecking && resumeFresh &&
    (saved.data?.version !== resumeVersion.current ||
      designerChange?.resumeLineId !== saved.data?.designerDraftContext?.lineId ||
      Boolean(saved.data?.designerDraftContext &&
        (saved.data.designerDraftContext.mode !== designerChange?.mode || saved.data.designerDraftContext.reason !== resumeReason)));
  useLayoutEffect(() => {
    if (resumeChecking && resumeFresh && !resumeMismatch) setResumeVerified(true);
  }, [resumeChecking, resumeFresh, resumeMismatch]);
  const [catalogueRequested, setCatalogueRequested] = useState(false);
  const [submissionLocked, setSubmissionLocked] = useState(false);
  const [submissionSaved, setSubmissionSaved] = useState(false);
  const [navigationSaving, setNavigationSaving] = useState(false);
  const navigationSaveInFlight = useRef(false);
  const [saveOutcomeUnknown, setSaveOutcomeUnknown] = useState(false);
  const unconfirmedSave = useRef<EstimateDraftSaveInput | null>(null);
  const unconfirmedLines = useRef<readonly ConfiguredLineDraft[]>([]);
  const [pendingRemoval, setPendingRemoval] = useState<{
    kind: "sub" | "basket" | "all"; mainBasketId?: string; subBasketId?: string; roomId?: string; label: string;
  } | null>(null);
  const submissionInFlight = useRef(false);
  const planDate = auth.user?.role === "estimator_sales" ? lead.data?.floorPlan?.uploadedAt : undefined;
  const hasSavedFurniture = saved.data?.rooms.some(room => savedFurniture(room.planFurniture, planDate)?.items.length);
  const hasConfiguredSaved = Boolean(hasSavedFurniture || saved.data?.lineItems.some((line) => line.source === "configuration") || saved.data?.selectedMainBasketIds?.length);
  const configuredMode = !saved.data || hasConfiguredSaved || catalogueRequested || Boolean(designerChange);
  const salesRequestActionRef = useRef<HTMLButtonElement>(null);
  const focusSalesRequestAction = useRef(false);
  const salesRevisionAction = useMutation({
    mutationFn: (action: { expectedVersion: number; lineId: string; reason: string } | { expectedVersion: number }) =>
      "lineId" in action ? requestSalesEstimateRevision(leadId, action) : withdrawSalesEstimateRevision(leadId, action.expectedVersion),
    onSuccess: (estimate, action) => {
      focusSalesRequestAction.current = true;
      if (resumeVerified && action.expectedVersion === resumeVersion.current) resumeVersion.current = estimate.version;
      if ("lineId" in action && activeItemReasonKey && drawerLineIdentity?.lineId === action.lineId &&
        estimate.salesRevisionRequest?.lineId === action.lineId && estimate.salesRevisionRequest.reason === action.reason) {
        itemReasonBaselines.current[activeItemReasonKey] = action.reason;
      }
      queryClient.setQueryData<EstimateDraft>(leadKeys.estimate(leadId), current => ({
        ...retainProjectNumber(estimate, current),
        clientFeedback: estimate.clientFeedback === undefined ? current?.clientFeedback : estimate.clientFeedback
      }));
      void refreshEstimateCollaboration(queryClient);
    },
    onError: () => { void saved.refetch(); }
  });
  useEffect(() => {
    if (focusSalesRequestAction.current && salesRevisionAction.isSuccess && !saved.isFetching) {
      focusSalesRequestAction.current = false;
      salesRequestActionRef.current?.focus();
    }
  }, [salesRevisionAction.isSuccess, saved.isFetching]);
  const lifecycle = saved.data?.estimation;
  const quotationWorkflow = lifecycle?.workflowVersion === 3 || lead.data?.estimationWorkflowVersion === 3;
  const quotationApprovalState = quotationWorkflow
    ? currentQuotationApprovalState(saved.data)
    : undefined;
  const revisionReadyToPublish = quotationApprovalState === "revision_draft" ||
    quotationApprovalState === "revision_changes_requested";
  const salesAfterInitialApproval = auth.user?.role === "estimator_sales" && quotationWorkflow &&
    (lifecycle?.phase === "post" || Boolean(lifecycle?.preApproval));
  const salesRevision = salesAfterInitialApproval && saved.data?.capabilities?.canSaveEstimateDraft === true
    ? saved.data.salesRevisionRequest : undefined;
  const salesRevisionReadOnly = salesAfterInitialApproval && !salesRevision;
  const canPublish = !quotationWorkflow || saved.data?.capabilities?.canPublishQuotation === true &&
    (salesAfterInitialApproval ? Boolean(salesRevision) && revisionReadyToPublish : lifecycle?.phase === "pre" || revisionReadyToPublish);
  const designer = auth.user?.role === "designer";
  const canPrepareSubmission = (designer || Boolean(salesRevision)) && quotationWorkflow && lifecycle?.phase === "post" &&
    saved.data?.capabilities?.canPrepareQuotationSubmission === true;
  const collaborative = quotationWorkflow || lifecycle?.workflowVersion === 2 || lead.data?.estimationWorkflowVersion === 2;
  const revisionRequired = quotationWorkflow && Boolean(saved.data?.id);
  const revision = useQuotationRevision(lead.data?.projectId, revisionRequired, saved.data?.version);
  const revisionError = revisionRequired && revision.isError;
  const hasSubmitPermissions = hasFrontendPermission(auth.authorization ?? null, "estimation.estimate.save") &&
    hasFrontendPermission(auth.authorization ?? null, "estimation.estimate.submit");
  // A successful empty read permits preparation, never publication without the saved capability.
  const canPrepareFirstSubmission = quotationWorkflow && saved.isSuccess && saved.data === null &&
    auth.status === "authenticated" && auth.user?.role === "estimator_sales" &&
    lead.isSuccess && lead.data.ownerId === actorId && Boolean(lead.data.projectId) && hasSubmitPermissions;
  const submissionScope = JSON.stringify([actorId, auth.status, auth.reviewSession?.id, auth.user?.role,
    leadId, lead.data?.ownerId, lead.data?.projectId, hasSubmitPermissions]);
  const currentSubmissionScope = useRef(submissionScope);
  currentSubmissionScope.current = submissionScope;
  const workspaceMounted = useRef(true);
  useEffect(() => {
    workspaceMounted.current = true;
    return () => { workspaceMounted.current = false; };
  }, []);
  const requirements = useQuery({ queryKey: estimateRequirementsKeys.detail(lead.data?.projectId ?? ""),
    queryFn: () => getEstimateRequirements(lead.data!.projectId!), enabled: collaborative && Boolean(lead.data?.projectId) });
  const savedExistingRevision = saved.data?.existingItemRevision;
  const canRequestExistingRevision = saved.data?.capabilities?.canRequestExistingItemRevision === true;
  const isExistingRevision = designerChange?.mode === "edit" && (Boolean(savedExistingRevision) ||
    saved.data?.capabilities?.canRequestExistingItemRevision !== undefined && Boolean(lifecycle?.preApproval) && !saved.data.salesRevisionRequest);
  const existingRevisionInProgress = savedExistingRevision?.status === "pending" ||
    savedExistingRevision?.status === "approved" || savedExistingRevision?.status === "awaiting_client";
  const additionCostingPending = designerChange?.mode === "add" && saved.data?.capabilities?.designerAdditionCostingPending === true;
  const managedAdditionFlow = privateDrafts && designerChange?.mode === "add" &&
    (saved.data?.capabilities?.canRequestDesignerAdditionApproval !== undefined ||
      saved.data?.capabilities?.canPreviewCostedDesignerAddition === true || additionCostingPending);
  const additionApproval = managedAdditionFlow &&
    (saved.data?.capabilities?.canRequestDesignerAdditionApproval === true ||
      saved.data?.capabilities?.canPreviewCostedDesignerAddition === true || additionCostingPending);
  const costedAdditionReady = additionApproval && saved.data?.capabilities?.canPreviewCostedDesignerAddition === true;
  const savedAdditionLineId = saved.data?.capabilities?.designerAdditionLineId;
  const draftEditable = !salesRevisionReadOnly && !lifecycle?.editClosedAt && (!designerChange || !existingRevisionInProgress) &&
    (quotationWorkflow || !lifecycle?.finalApproval) &&
    (isExistingRevision ? canRequestExistingRevision && !existingRevisionInProgress
      : !saved.data || ["draft", "designer_changes_requested", "client_changes_requested"].includes(lifecycle?.status ?? saved.data.status));
  const drawerIdentityMismatch = Boolean(
    designerChange?.projectId && (lead.isSuccess && lead.data.projectId !== designerChange.projectId ||
      saved.isSuccess && saved.data?.projectId !== designerChange.projectId) ||
    designerChange?.estimateId && saved.isSuccess && saved.data?.id !== designerChange.estimateId
  );
  const editable = !drawerIdentityMismatch && !resumeChecking &&
    !(resumeVerified && saved.data?.version !== resumeVersion.current) && draftEditable && !privateDraftConflict &&
    (!privateDraftResume || restoredPrivateDraft.current && !privateRestoreIssue) &&
    !historical && !salesRevisionAction.isPending && !submissionLocked && !navigationSaving && !saveOutcomeUnknown && !saved.isError && !revisionError;
  const pricingModeEditable = editable && (!quotationWorkflow || saved.data?.capabilities?.canChangePricingMode === true ||
    !saved.data && !saved.isPending && !saved.isError && auth.user?.role === "estimator_sales" && lead.data?.ownerId === actorId);
  const browseSalesCatalogue = auth.user?.role === "estimator_sales" && draftEditable && !historical && !salesRevision;
  const workingVersion = useRef<number | undefined>(undefined);
  const catalogue = useQuery({
    queryKey: estimationCatalogueKeys.ready,
    queryFn: () => getEstimationCatalogue({ includeReadyNonActive: true }),
    enabled: !saved.isPending && !(saved.isError && saved.data === undefined) && (configuredMode || browseSalesCatalogue),
    staleTime: 60_000,
    refetchOnMount: "always", refetchOnWindowFocus: "always",
    retry: false
  });
  const [tab, setTab] = useState<EstimateTab>(designerChange ? "builder" : "configure");
  const estimateId = saved.data?.id ?? "";
  const scopeSaving = useIsMutating({ mutationKey: proposalScopeKey(estimateId) }) > 0;
  const hasSavedCustomItems = saved.data?.lineItems.some(line => line.source === "configuration" && line.customizationType === "custom" && line.included) === true;
  const canReadCustomCosting = hasFrontendPermission(auth.authorization ?? null, "estimation.custom_costing.read");
  const customCosting = useCustomCostingWorkspace(estimateId, hasSavedCustomItems && canReadCustomCosting && !historical);
  const historyAccessScope = JSON.stringify([actorId, estimateId]);
  const historyAccessDenied = deniedHistoryScope === historyAccessScope;
  const revisions = useInfiniteQuery({
    queryKey: estimateRevisionKeys.list(estimateId, actorId),
    queryFn: ({ pageParam, signal }) => getEstimateRevisions(estimateId, { cursor: pageParam, signal }),
    initialPageParam: null as string | null,
    getNextPageParam: page => page.pagination.nextCursor,
    enabled: Boolean(estimateId && actorId) && tab !== "configure" && !saved.isError && !historyAccessDenied,
    retry: false, refetchOnMount: "always"
  });
  const denied = (error: unknown) => error instanceof ApiError && [401, 403, 404].includes(error.status);
  const listDenied = denied(revisions.error) || denied(saved.error) || denied(lead.error) || historyAccessDenied;
  const historicalDetail = useQuery({
    queryKey: estimateRevisionKeys.detail(estimateId, selectedRevisionId ?? "", actorId),
    queryFn: ({ signal }) => getEstimateRevision(estimateId, selectedRevisionId!, signal),
    enabled: Boolean(estimateId && actorId && selectedRevisionId) && !listDenied && !saved.isError,
    retry: false, refetchOnMount: "always"
  });
  const historyDenied = listDenied || denied(historicalDetail.error);
  const selectedSnapshot = !historyDenied && !historicalDetail.isError && historicalDetail.data?.id === selectedRevisionId && historicalDetail.data.estimateId === estimateId
    ? historicalDetail.data : null;
  useEffect(() => () => revisionDownloadController.current?.abort(), []);
  useEffect(() => {
    if (!historyDenied) return;
    setDeniedHistoryScope(historyAccessScope);
    revisionDownloadController.current?.abort();
    void queryClient.cancelQueries({ queryKey: estimateRevisionKeys.estimate(estimateId, actorId) });
    queryClient.removeQueries({ queryKey: estimateRevisionKeys.estimate(estimateId, actorId) });
  }, [historyDenied, historyAccessScope, estimateId, actorId, queryClient]);
  useLayoutEffect(() => {
    if (!revisionFocusPending.current || !workspaceRef.current) return;
    const active = document.activeElement;
    if (active === document.body || !active?.isConnected) {
      const target = workspaceRef.current.querySelector<HTMLElement>('[aria-label="Estimate revisions"] summary') ??
        workspaceRef.current.querySelector<HTMLButtonElement>(".estimate-workspace__view-controls button");
      target?.focus();
    }
    if (!historical || selectedSnapshot || historicalDetail.isError || historyDenied) revisionFocusPending.current = false;
  }, [historical, selectedRevisionId, selectedSnapshot, historicalDetail.isError, historyDenied]);

  const [propertyType, setPropertyType] = useState("");
  const [bedroomCountInput, setBedroomCountInput] = useState("");
  const bedroomCountRef = useRef<HTMLInputElement>(null);
  const effectivePropertyType = propertyType || lead.data?.propertyType || "";
  const variableBedroomCount = requiresBedroomCount(effectivePropertyType);
  const bedroomCount = variableBedroomCount ? parseBedroomCount(bedroomCountInput) : null;
  const bedroomSetupRequired = draftEditable && variableBedroomCount && bedroomCount === null;
  const [rooms, setRooms] = useState<RoomDraft[]>([]);
  const measurementsRef = useRef<HTMLDetailsElement>(null);
  const [enabledSections, setEnabledSections] = useState<Set<string>>(() => new Set(["FC", "FL", "CA", "PA", "EL", "CV"]));
  const [selectedMainBasketIds, setSelectedMainBasketIds] = useState<Set<string>>(() => new Set());
  const [basketSearch, setBasketSearch] = useState("");
  const basketSearchRef = useRef<HTMLInputElement>(null);
  const [mainBasketClassifications, setMainBasketClassifications] = useState<Map<string, EstimateClassification>>(() => new Map());
  const [lines, setLines] = useState<LineDraft[]>([]);
  const [rawLines, setConfiguredLines] = useState<ConfiguredLineDraft[]>([]);
  const salesMeasurements = auth.user?.role === "estimator_sales" && !historical && !isExistingRevision && !salesRevision;
  const measureDraft = salesMeasurements && draftEditable;
  const configuredDraftLines = useMemo(() => {
    if (!measureDraft) return rawLines;
    const resolved = resolveQuantities(rawLines, rooms,
      saved.data?.lineItems.filter((line): line is ConfiguredEstimateLine => line.source === "configuration"));
    let changed = false;
    const adjusted = resolved.map(line => {
      if (!line.included || line.persistedId || line.tierPending !== undefined || line.sourceMissing) return line;
      const tiers = (line.applicableTiers ?? []).filter(tier =>
        !configuredTierUnavailableReason(line, tier, line.pricingMode ?? "sub_vendor"));
      if (tiers.length <= 1) return line;
      changed = true;
      return { ...line, tierPending: true };
    });
    return changed ? adjusted : resolved;
  }, [rawLines, rooms, measureDraft, saved.data?.lineItems]);
  // Keep dependent calculations in the same editable snapshot used by subsequent functional updates.
  useLayoutEffect(() => {
    if (configuredDraftLines !== rawLines) setConfiguredLines(current => current === rawLines ? configuredDraftLines : current);
  }, [configuredDraftLines, rawLines]);
  useEffect(() => {
    pendingRecommendedLineKeys.current.clear();
    pendingAddedLineKeys.current.clear();
    const emptyAddedBasketIds = emptyAutomaticBasketIds(configuredDraftLines,
      new Set([...itemAddedBasketIds.current, ...recommendationAddedBasketIds.current]));
    if (!emptyAddedBasketIds.size) return;
    for (const id of emptyAddedBasketIds) itemAddedBasketIds.current.delete(id);
    for (const id of emptyAddedBasketIds) recommendationAddedBasketIds.current.delete(id);
    setSelectedMainBasketIds(current => new Set([...current].filter(id => !emptyAddedBasketIds.has(id))));
    setRecommendationOnlyBasketIds(current => new Set([...current].filter(id => !emptyAddedBasketIds.has(id))));
    setBrowsedRecommendationBasketsByRoom(current => Object.fromEntries(Object.entries(current)
      .map(([roomId, ids]) => [roomId, new Set([...ids].filter(id => !emptyAddedBasketIds.has(id)))])));
    setMainBasketClassifications(current => new Map([...current].filter(([id]) => !emptyAddedBasketIds.has(id))));
  }, [configuredDraftLines]);
  const configuredEditBaselines = useRef(new Map<string, string>());
  const [claudeReview, setClaudeReview] = useState<EstimateDraftSaveInput["claudeReview"]>();
  const [missingDraft, setMissingDraft] = useState<MissingItemDraft | null>(null);
  const reviewSales = !historical && auth.user?.role === "estimator_sales" && !saved.isError;
  const itemReviews = useEstimateItemReviews(actorId, estimateId, saved.data?.version ?? 0, reviewSales);
  const ordinaryPricedLines = useEstimateInHousePricing(leadId, configuredDraftLines, draftEditable && !privateDraftConflict && !saved.isError, key => { void refreshInHousePrice(key); });
  const configuredLines = useMemo(() => ordinaryPricedLines.map(line => {
    if (line.itemType === "temporary" && reviewSales) {
      const baseline = configuredEditBaselines.current.get(line.key);
      const stored = saved.data?.lineItems.find((row): row is ConfiguredEstimateLine =>
        row.source === "configuration" && row.id === line.persistedId);
      const changed = !stored || !stored.included || stored.quantity !== Number(line.quantity) ||
        stored.revisionId !== line.revisionId || (stored.modeTier ?? "signature") !== (line.modeTier ?? "signature") ||
        stored.pricingMode !== line.pricingMode || line.tierPending ||
        baseline !== undefined && baseline !== configuredLineEditingFingerprint(line);
      return { ...line, temporaryPricePending: changed || line.sourceMissing || line.configurationPricingChanged ||
        !isTemporaryPriceApproved(line, itemReviews.data?.items ?? []) };
    }
    const costing = canReadCustomCosting && !historical && !costingDenied(customCosting.error) && customCosting.data?.lines.find(item => item.lineId === line.persistedId);
    return costing && configuredLineIsCustom(line) ? { ...line, customCostingState: costing.state } : line;
  }), [ordinaryPricedLines, saved.data?.lineItems, reviewSales, itemReviews.data, customCosting.data, customCosting.error, historical, canReadCustomCosting]);
  const [activeRoomId, setActiveRoomId] = useState("");
  const measuredRoom = measureDraft && planDate ? rooms.find(room => room.id === activeRoomId) : undefined;
  const planPreviews = useMemo(() => {
    if (!measuredRoom || !catalogue.data || catalogue.isError) return [];
    const pending = pendingRoomFurniture(measuredRoom, planDate, configuredLines);
    return mappedPlanRows(catalogue.data, measuredRoom, configuredLines).map(row => ({
      ...row, line: applyFurnitureQuantity(row.line, pending, planDate)
    }));
  }, [catalogue.data, catalogue.isError, measuredRoom, configuredLines, planDate]);
  const [reviewTarget, setReviewTarget] = useState<{ roomId: string; mainLineId: string }>();
  const [notice, setNotice] = useState("");
  const [retryError, setRetryError] = useState("");
  const skipSavedHydrationFor = useRef<EstimateDraft | null>(null);
  const hasHydratedSavedEstimate = useRef(false);
  // Saved rows start as unavailable until matched to the catalogue. Keep that
  // intermediate state out of the first Sales render, including linked prices.
  const openingSavedSalesItems = !hasHydratedSavedEstimate.current && measureDraft && configuredMode &&
    saved.isSuccess && saved.data?.lineItems.some(line => line.source === "configuration");
  const hydratedFingerprint = useRef<string | null>(null);
  const legacyEditBaselines = useRef(new Map<string, LineDraft>());
  const [hydrationRequest, setHydrationRequest] = useState(0);
  const hydrateEstimate = (draft: EstimateDraft | null, preserveView = false, restoringPrivate = false) => {
    setClaudeReview(undefined);
    if (designerChange) {
      setItemReasons({});
      itemReasonBaselines.current = {};
    }
    if (!restoringPrivate && draft?.existingItemRevisionBaseline && designerChange?.mode === "edit" && !draft.salesRevisionRequest) {
      const preferredLines = draft.existingItemRevisionInventory?.lineItems ?? draft.existingItemRevisionBaseline.lineItems;
      const preferredIds = new Set(preferredLines.map(line => line.id));
      draft = {
        ...draft,
        lineItems: [...preferredLines, ...draft.lineItems.filter(line => !preferredIds.has(line.id))]
      };
    }
    itemAddedBasketIds.current.clear();
    if (!preserveView) recommendationAddedBasketIds.current.clear();
    pendingAddedLineKeys.current.clear();
    workingVersion.current = draft?.version;
    hasHydratedSavedEstimate.current = true;
    hydratedFingerprint.current = draft ? estimateDraftFingerprint(draft) : null;
    configuredEditBaselines.current.clear();
    legacyEditBaselines.current.clear();
    if (!draft) {
      setPropertyType("");
      setBedroomCountInput("");
      setRooms([]);
      setEnabledSections(new Set(["FC", "FL", "CA", "PA", "EL", "CV"]));
      setSelectedMainBasketIds(new Set());
      setRecommendationOnlyBasketIds(new Set());
      setBrowsedRecommendationBasketsByRoom({});
      setMainBasketClassifications(new Map());
      setLines([]);
      setConfiguredLines([]);
      setActiveRoomId("");
      if (!designerChange) setTab("configure");
      return;
    }
    const restoredRooms = draft.rooms as RoomDraft[];
    setPropertyType(draft.propertyType);
    setBedroomCountInput(requiresBedroomCount(draft.propertyType) && draft.bedroomCount != null ? String(draft.bedroomCount) : "");
    setRooms(restoredRooms);
    setEnabledSections(new Set(draft.scopes));
    const selectedIds = draft.selectedMainBasketIds ?? draft.lineItems.filter((line) => line.source === "configuration").map((line) => line.mainBasketId);
    const nextSelectedIds = new Set(selectedIds);
    const preserveStoredPrices = Boolean(draft.estimation?.editClosedAt ||
      draft.estimation?.finalApproval && draft.estimation.workflowVersion !== 3 ||
      !["draft", "designer_changes_requested", "client_changes_requested"].includes(draft.estimation?.status ?? draft.status));
    const restoredLines = draft.lineItems.filter((line) => line.source === "configuration").map(line => {
      const restored = restoreConfiguredLine(line);
      return preserveStoredPrices ? { ...restored, configurationPricingChanged: undefined, configurationPricingIssue: undefined } : restored;
    });
    recommendationAddedBasketIds.current = new Set([...recommendationAddedBasketIds.current].filter(id => nextSelectedIds.has(id)));
    const inferredCompactIds = new Set([...inferRecommendationOnlyBasketIds(restoredLines, nextSelectedIds),
      ...inferEmptySavedBasketIds(restoredLines, nextSelectedIds)]);
    setRecommendationOnlyBasketIds(current => preserveView
      ? new Set([...current].filter(id => nextSelectedIds.has(id)).concat(
        [...inferredCompactIds].filter(id => !selectedMainBasketIds.has(id))))
      : inferredCompactIds);
    setBrowsedRecommendationBasketsByRoom(current => preserveView
      ? Object.fromEntries(Object.entries(current).filter(([roomId]) => restoredRooms.some(room => room.id === roomId))
        .map(([roomId, ids]) => [roomId, new Set([...ids].filter(id => nextSelectedIds.has(id)))]))
      : {});
    const savedClassifications = new Map(draft.selectedMainBasketClassifications?.map(({ mainBasketId, classification }) => [mainBasketId, classification]) ?? []);
    setSelectedMainBasketIds(new Set(selectedIds));
    setMainBasketClassifications(new Map(selectedIds.map((id) => [id, savedClassifications.get(id) ?? "standard"])));
    setConfiguredLines((isExistingRevision || openingSavedSalesItems) && catalogue.data && restoredRooms.length && nextSelectedIds.size
      ? buildConfiguredLines(catalogue.data, restoredRooms, nextSelectedIds, restoredLines, !draftEditable)
      : restoredLines);
    setLines(draft.lineItems.filter((line) => line.source !== "configuration").map((line, index) => {
      const room = restoredRooms.find((item) => item.label === line.roomName);
      const section = estimateBuilderSections.find((item) =>
        item.rows.some((row) => row.id === line.catalogueId)
      );
      const row = catalogueRows.find((item) => item.id === line.catalogueId);
      return {
        id: `${room?.id ?? `${line.roomName}-${index}`}:${line.catalogueId}`, persistedId: line.id, catalogueId: line.catalogueId,
        sectionId: section?.id ?? "", sectionLabel: section?.label ?? "",
        roomName: line.roomName, specification: line.specification,
        options: row?.specifications ?? [line.specification], unit: line.unit,
        rate: line.rate, quantity: line.quantity, included: line.included
      };
    }));
    setActiveRoomId((current) => preserveView && restoredRooms.some((room) => room.id === current) ? current : restoredRooms[0]?.id ?? "");
    if (!preserveView && (draft.lineItems.length || restoredRooms.some(room => savedFurniture(room.planFurniture, planDate)?.items.length))) setTab("builder");
  };


  useEffect(() => {
    if (submissionInFlight.current || privateDraftConflict || !catalogue.data || !configuredMode || !rooms.length || !selectedMainBasketIds.size) return;
    setConfiguredLines((previous) => buildConfiguredLines(catalogue.data, rooms, selectedMainBasketIds, previous, !draftEditable));
  }, [catalogue.data, configuredMode, draftEditable, privateDraftConflict, submissionLocked, rooms, selectedMainBasketIds]);

  const legacyTotals = useMemo(() => calculateEstimateTotals(lines), [lines]);
  const configuredSubtotalPaise = configuredLines.reduce((sum, line) => sum + (configuredLineAmountPaise(line) ?? 0), 0);
  const subtotalPaise = legacyTotals.subtotal * 100 + configuredSubtotalPaise;
  const gstPaise = configuredLines.some((line) => line.persistedId || line.included)
    ? Number.isSafeInteger(subtotalPaise) ? Number((BigInt(subtotalPaise) * 18n + 50n) / 100n) : Number.NaN
    : legacyTotals.gst * 100;
  const roundedTotal = calculateEstimateTotal(subtotalPaise, gstPaise);
  const selectedLines = lines.filter((line) => line.included);
  const furnitureVisitFee = selectedLines.find(isFurnitureVisitFeeLine);
  const selectedConfiguredLines = configuredLines.filter((line) => line.included);
  const selectedDrawerKey = drawerLineKey ?? designerChange?.resumeLineId;
  const savedItemInventory = isExistingRevision
    ? (saved.data?.existingItemRevisionInventory?.lineItems ?? saved.data?.lineItems ?? []).filter(line => line.id && !isFurnitureVisitFeeLine(line))
    : [];
  const inventoryItem = savedItemInventory.find(line => line.id === selectedDrawerKey);
  const approvedInventoryItem = saved.data?.existingItemRevisionBaseline?.lineItems.find(line => line.id === inventoryItem?.id);
  const inventoryConfiguredLine = inventoryItem?.source === "configuration"
    ? configuredLines.find(line => line.persistedId === inventoryItem.id) : undefined;
  const inventoryUnavailable = inventoryItem?.source === "configuration" &&
    (!inventoryConfiguredLine || inventoryConfiguredLine.sourceMissing || inventoryConfiguredLine.roomMismatch);
  const drawerLine = isExistingRevision
    ? inventoryItem?.included && !inventoryUnavailable ? inventoryConfiguredLine : undefined
    : selectedConfiguredLines.find(line => drawerLineKey === undefined
      ? Boolean(selectedDrawerKey && line.persistedId === selectedDrawerKey) : line.key === selectedDrawerKey);
  const drawerLegacyLine = selectedLines.find(line => !isFurnitureVisitFeeLine(line) && (isExistingRevision
    ? inventoryItem?.included && inventoryItem.source !== "configuration" && line.persistedId === inventoryItem.id
    : drawerLineKey === undefined ? Boolean(selectedDrawerKey && line.persistedId === selectedDrawerKey) : line.id === selectedDrawerKey));
  const reviewSavedDraft = Boolean(designerChange?.resume && revisionReadyToPublish && !drawerLine && !drawerLegacyLine);
  const drawerLineIdentity = drawerLine?.persistedId ? { lineId: drawerLine.persistedId }
    : drawerLine ? { roomId: drawerLine.roomId, mainLineId: drawerLine.mainLineId }
    : drawerLegacyLine?.persistedId ? { lineId: drawerLegacyLine.persistedId }
    : undefined;
  const canConvertExistingItem = Boolean(isExistingRevision && drawerLine?.itemType === "main_line" && drawerLine.persistedId);
  const originalConfiguredItem = approvedInventoryItem?.source === "configuration" ? approvedInventoryItem
    : inventoryItem?.source === "configuration" ? inventoryItem : undefined;
  const revisionCustomLine = canConvertExistingItem && drawerLine && configuredLineIsCustom(drawerLine)
    ? drawerLine : undefined;
  const reusesCustomRate = revisionCustomLine ? canReuseRevisionCustomRate(revisionCustomLine, originalConfiguredItem) : false;
  // A persisted Custom PMC rate is Lisno's unit fee, while a new proposal takes the vendor's base rate.
  const proposalRateInput = revisionCustomLine?.pricingMode === "pmc" && revisionCustomLine.rateSource === "designer_approved"
    ? "" : revisionCustomLine?.rateInput;
  const pricedCustomProposal = revisionCustomLine && !reusesCustomRate
    ? proposedCustomLinePricing({ ...revisionCustomLine, rateInput: proposalRateInput ?? "" }) : undefined;
  const customComponentIssue = pricedCustomProposal && revisionCustomLine ? configuredInHouseSelectionIssue(revisionCustomLine) : null;
  const customProposal = customComponentIssue && pricedCustomProposal
    ? { ...pricedCustomProposal, issue: customComponentIssue, amountPaise: null } : pricedCustomProposal;
  const activeItemReasonKey = drawerLine ? `configured:${drawerLine.key}`
    : drawerLegacyLine ? `legacy:${drawerLegacyLine.persistedId ?? drawerLegacyLine.id}` : undefined;
  const resumedItemReason = designerChange?.resume && designerChange.resumeLineId &&
    drawerLineIdentity?.lineId === designerChange.resumeLineId ? resumeReason : undefined;
  const requestedItemReason = saved.data?.salesRevisionRequest?.lineId === drawerLineIdentity?.lineId
    ? saved.data?.salesRevisionRequest?.reason : undefined;
  const itemReason = activeItemReasonKey
    ? itemReasons[activeItemReasonKey] ?? requestedItemReason ?? resumedItemReason ?? ""
    : "";
  const revisionReason = activeItemReasonKey ? itemReason.trim() : reviewSavedDraft ? resumeReason : undefined;
  const itemReasonRequired = Boolean(designerChange && activeItemReasonKey && (!revisionReason || revisionReason.length > 2000));
  // Resolve every selected room, so changing the visible room cannot bypass required scope.
  const recommendationPartitions = useMemo(() => new Map(rooms.map(room => [room.id, catalogue.data
    ? partitionRoomRecommendationSources({ catalogue: catalogue.data, lines: configuredLines, roomId: room.id })
    : { current: [], historical: [], outdatedDraft: false }])), [catalogue.data, configuredLines, rooms]);
  const recommendationSourcePartition = recommendationPartitions.get(activeRoomId) ?? { current: [], historical: [], outdatedDraft: false };
  const recommendationSources = recommendationSourcePartition.current;
  const allRecommendationSources = [...recommendationPartitions.values()].flatMap(partition => partition.current);
  const recommendationSourceIds = [...new Set(allRecommendationSources.map(line => line.mainLineId))].sort();
  const recommendationIdentity = allRecommendationSources.map(line => JSON.stringify([line.roomId, recommendationSourceIdentity(line)])).sort();
  const recommendations = useQuery({
    queryKey: [...estimationCatalogueKeys.recommendationSources(recommendationIdentity), leadId, actorId, saved.data?.version ?? null],
    queryFn: () => getEstimationCatalogueRecommendations(recommendationSourceIds),
    enabled: configuredMode && !historical && (draftEditable || tab === "builder") && Boolean(catalogue.data) && !catalogue.isError && recommendationSourceIds.length > 0,
    staleTime: 60_000,
    retry: false
  });
  const recommendationViews = useMemo(() => new Map(rooms.flatMap(room => catalogue.data && (recommendations.data || !recommendationSourceIds.length)
    ? [[room.id, buildRoomRecommendations({ catalogue: catalogue.data, lines: configuredLines, roomId: room.id, roomTypeId: room.typeId,
      recommendations: recommendations.data ?? { sources: [] }, includeProbable: draftEditable && !historical })] as const]
    : [])), [catalogue.data, configuredLines, rooms, recommendations.data, recommendationSourceIds.length, draftEditable, historical]);
  const requiredRecommendationViews = useMemo(() => new Map(rooms.flatMap(room => catalogue.data && (recommendations.data || !recommendationSourceIds.length)
    ? [[room.id, buildRoomRecommendations({ catalogue: catalogue.data, lines: configuredLines, roomId: room.id, roomTypeId: room.typeId,
      recommendations: recommendations.data ?? { sources: [] } })] as const] : [])),
    [catalogue.data, configuredLines, rooms, recommendations.data, recommendationSourceIds.length]);
  const recommendationView = recommendationViews.get(activeRoomId) ?? null;
  const requiredRecommendationState = catalogue.isError && catalogue.error instanceof ApiError && catalogue.error.status === 403
    ? "forbidden" as const
    // Sales draft recovery handles stale rooms individually. Never let a stale sibling
    // suppress valid required actions or optional suggestions in the visible room.
    : !catalogue.data || catalogue.isError || !measureDraft && [...requiredRecommendationViews.values()].some(view => view.stale)
      ? "stale" as const
      : !recommendationSourceIds.length
        ? "ready" as const
        : recommendations.isError
        ? recommendations.error instanceof ApiError && recommendations.error.status === 403 ? "forbidden" as const : "error" as const
        : recommendations.isPending || recommendations.isFetching || catalogue.isFetching
          ? "loading" as const : "ready" as const;
  const recommendationState = recommendationView?.stale && requiredRecommendationState === "ready" ? "stale" : requiredRecommendationState;
  const requiredSelection = useMemo(() => catalogue.data && requiredRecommendationState === "ready"
    ? reconcileEstimatorRequiredSelection({ catalogue: catalogue.data, rooms,
      lines: measureDraft ? syncRecommendationOrigins(configuredLines, recommendationViews, requiredRecommendationViews) : configuredLines,
      views: requiredRecommendationViews, classifications: mainBasketClassifications,
      pricingModeEditable: measureDraft && pricingModeEditable }) : null,
  [catalogue.data, requiredRecommendationState, rooms, configuredLines, recommendationViews, requiredRecommendationViews,
    mainBasketClassifications, measureDraft, pricingModeEditable]);
  const salesDraftCanRetainUnresolved = auth.user?.role === "estimator_sales";
  const reconcilingRequiredSelection = requiredRecommendationState === "loading" ||
    Boolean(requiredSelection && requiredSelection.lines !== configuredLines);
  const requiredRecommendationIssue = !configuredMode || !draftEditable || historical || isExistingRevision || !selectedConfiguredLines.length ? undefined
    : requiredRecommendationState === "loading" ? "Checking required items in all rooms…"
    : requiredRecommendationState !== "ready" ? salesDraftCanRetainUnresolved
      ? "Required items need review. Refresh available items before submitting."
      : "Required items need review. Refresh available items before saving or submitting."
    : requiredSelection?.issues[0] ?? (requiredSelection && requiredSelection.lines !== configuredLines
      ? salesRevision ? "The requested edit affects other required items. Ask the Designer to revise the estimate." : "Adding required items in all rooms…"
      : undefined);
  const draftRequiredItemIssue = salesDraftCanRetainUnresolved && !reconcilingRequiredSelection
    ? undefined : requiredRecommendationIssue;
  // A stale room must never add items or unlock a previously verified dependency.
  // Keep its last good evidence for removal checks only, scoped to this estimate.
  const lastVerifiedRequiredViews = useRef<typeof requiredRecommendationViews | null>(null);
  const removalRecommendationViews = useMemo(() => {
    const views = new Map(requiredRecommendationViews);
    for (const { id } of rooms) {
      const view = views.get(id);
      const verified = lastVerifiedRequiredViews.current?.get(id);
      if (verified && !verified.stale && (requiredRecommendationState !== "ready" || !view || view.stale)) views.set(id, verified);
    }
    return views;
  }, [rooms, requiredRecommendationViews, requiredRecommendationState]);
  useLayoutEffect(() => {
    if (requiredRecommendationState === "ready") lastVerifiedRequiredViews.current = removalRecommendationViews;
  }, [requiredRecommendationState, removalRecommendationViews]);
  const requiredBy = useMemo(() => draftEditable && !historical ? estimatorRequiredBy(configuredLines, removalRecommendationViews) : new Map<string, readonly string[]>(),
    [configuredLines, removalRecommendationViews, draftEditable, historical]);
  const optionalContextByTarget = useMemo(() => {
    const identity = (reasons: readonly { sourceId: string; ruleId: string }[], target: unknown) => JSON.stringify([actorId, leadId, activeRoomId,
      recommendationSelectionByRoom[activeRoomId] ?? 0,
      target, reasons.map(reason => {
        const source = recommendations.data?.sources.find(item => item.mainLineId === reason.sourceId);
        return [reason.sourceId, source?.revisionId, source?.revisionVersion, source?.itemVersion,
          source?.rules.find(rule => rule.id === reason.ruleId)];
      }).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))]);
    const contexts = new Map(recommendationLines(recommendationView?.decisions ?? [])
      .filter(target => target.requirement === "can").map(target => [target.key, identity(target.reasons, target.target)]));
    for (const decision of recommendationView?.decisions ?? []) if (decision.requirement === "can") {
      contexts.set(`unavailable:${decision.key}`, identity(decision.reasons, decision.key));
    }
    return contexts;
  }, [recommendationView, recommendations.data, actorId, leadId, activeRoomId, recommendationSelectionByRoom]);
  useEffect(() => {
    if (!editable || salesRevision || isExistingRevision || saved.isFetching || submissionInFlight.current || !requiredSelection || requiredSelection.lines === configuredLines) return;
    // Functional state guards reject an effect whose draft was superseded by a user edit.
    setConfiguredLines(current => current === configuredDraftLines ? [...requiredSelection.lines] : current);
    const newlySelectedBaskets = [...requiredSelection.addedBasketIds].filter(id => !selectedMainBasketIds.has(id));
    if (newlySelectedBaskets.length) {
      for (const id of newlySelectedBaskets) recommendationAddedBasketIds.current.add(id);
      setSelectedMainBasketIds(current => new Set([...current, ...newlySelectedBaskets]));
      setRecommendationOnlyBasketIds(current => new Set([...current, ...newlySelectedBaskets]));
      setMainBasketClassifications(current => new Map([...current, ...newlySelectedBaskets.filter(id => !current.has(id)).map(id => [id, "standard"] as const)]));
    }
  }, [editable, salesRevision, isExistingRevision, saved.isFetching, requiredSelection, configuredLines, configuredDraftLines, selectedMainBasketIds]);
  const incompleteSelectedConfiguredLines = selectedConfiguredLines.filter((line) => configuredLineAmountPaise(line) === null);
  const pendingPrices = selectedConfiguredLines.filter(line => line.temporaryPricePending);
  const firstPending = pendingPrices[0];
  const hiddenFromProposal = new Set(saved.data?.lineItems.filter(line => line.clientVisible === false).map(line => line.id));
  const unnamedLine = selectedConfiguredLines.find(line => !clientEstimateItemName(line.mainLineName));
  const hasIncompleteConfiguredTotal = !!firstPending || incompleteSelectedConfiguredLines.length > 0 || roundedTotal === null;
  const invalidSelectedAmountCount = incompleteSelectedConfiguredLines.filter((line) => !line.tierPending && !configuredUsesComponentPricing(line) && parseSellingRate(line.rateInput).kind !== "blank").length;
  const affectsItemDraft = (line: ConfiguredLineDraft) => !isExistingRevision || line.key === drawerLine?.key;
  const isRetainedUnavailableLine = (line: ConfiguredLineDraft) =>
    salesDraftCanRetainUnresolved && Boolean(line.persistedId) && line.sourceMissing;
  const invalidDimensionLines = configuredLines.filter(line => line.included && configuredDimensionsIssue(line));
  const invalidComponentLines = configuredLines.filter((line) => line.included && !configuredLineIsCustom(line) && configuredInHouseSelectionIssue(line));
  const invalidConfiguredLines = configuredLines.filter((line) => line.included || line.persistedId).filter((line) => {
    const rate = parseSellingRate(line.rateInput);
    const quantityUnits = configuredQuantityUnits(line.quantity, line.uomDecimalScale, line.included);
    if (configuredUsesComponentPricing(line) || configuredLineIsCustom(line)) return quantityUnits === null;
    return rate.kind === "invalid" || quantityUnits === null ||
      (!line.tierPending && rate.kind === "value" && quantityUnits > 0 && (line.included || selectedMainBasketIds.has(line.mainBasketId)) &&
        configuredLinePreviewAmountPaise(line) === null);
  });
  const incompleteConfiguredLines = selectedConfiguredLines.filter((line) => !line.tierPending && !configuredUsesComponentPricing(line) && parseSellingRate(line.rateInput).kind === "blank");
  const unpricedConfiguredTierLines = incompleteConfiguredLines.filter(line => affectsItemDraft(line) &&
    !isRetainedUnavailableLine(line) && line.rateSource === "configuration" && !configuredLineIsCustom(line));
  const unavailableConfiguredLines = configuredLines.filter((line) =>
    (line.included || line.persistedId) && selectedMainBasketIds.has(line.mainBasketId) && line.sourceMissing);
  const unavailableDraftLines = unavailableConfiguredLines.filter(line => affectsItemDraft(line) && !isRetainedUnavailableLine(line));
  const changedUomConfiguredLines = configuredLines.filter((line) => (line.included || line.persistedId) && line.uomNeedsQuantityReview);
  const supportsExpandedCatalogue = catalogue.data?.readyNonActiveSupported === true;
  const legacyIncompatibleConfiguredLines = !supportsExpandedCatalogue
    ? configuredLines.filter((line) => (line.included || line.persistedId) && (line.itemType === "temporary" || line.subBasketId === null))
    : [];
  const serializedComponentPricing = (line: ConfiguredLineDraft) => {
    if (!line.included && line.persistedId) {
      const matches = saved.data?.lineItems.filter((item): item is ConfiguredEstimateLine =>
        item.source === "configuration" && item.id === line.persistedId);
      const prior = matches?.length === 1 ? matches[0] : undefined;
      if (prior && prior.ratePaise === null &&
        (["catalogueId", "roomId", "roomName", "mainLineId", "mainBasketId", "subBasketId", "uomId", "quantity", "pricingMode", "rateSource", "pricingBasis"] as const)
          .every(key => line[key] === prior[key]) &&
        line.pricingBasis === ESTIMATE_COMPONENT_PRICING_BASIS &&
        line.itemType === (prior.itemType ?? "main_line") &&
        (line.classification ?? "standard") === (prior.classification ?? "standard") &&
        (line.modeTier ?? "signature") === (prior.modeTier ?? "signature") &&
        JSON.stringify(line.dimensions) === JSON.stringify(prior.dimensions) &&
        JSON.stringify([...(line.selectedInHouseComponentIds ?? [])].sort()) === JSON.stringify([...(prior.selectedInHouseComponentIds ?? [])].sort())) {
        return configuredSellingPricing(restoreConfiguredLine(prior));
      }
    }
    return configuredSellingPricing(line);
  };
  const draftInput = (): EstimateDraftSaveInput => {
    const input: EstimateDraftSaveInput = {
      ...(claudeReview ? { claudeReview } : {}),
      propertyType: effectivePropertyType,
      bedroomCount,
      rooms: rooms.map(room => {
        if (!room.planFurniture || savedFurniture(room.planFurniture, planDate)) return room;
        const { planFurniture, ...current } = room;
        return current;
      }),
      scopes: isExistingRevision || lines.some(line => !isFurnitureVisitFeeLine(line)) ? Array.from(enabledSections) : [],
      selectedMainBasketIds: Array.from(selectedMainBasketIds),
      selectedMainBasketClassifications: Array.from(selectedMainBasketIds, (mainBasketId) => ({
        mainBasketId, classification: mainBasketClassifications.get(mainBasketId) ?? "standard"
      })),
      ...(typeof workingVersion.current === "number" ? { expectedVersion: workingVersion.current } : {}),
      ...(designerChange && (!isExistingRevision || privateDrafts) && revisionReason && drawerLineIdentity
        ? { designerDraftContext: { mode: designerChange.mode, reason: revisionReason, line: drawerLineIdentity } }
        : {}),
      lineItems: [
        ...lines.filter(line => !isFurnitureVisitFeeLine(line)).map(({ persistedId, catalogueId, roomName, specification, unit, rate, quantity, included }) => ({ source: "legacy" as const,
          ...(persistedId ? { id: persistedId } : {}), catalogueId, roomName, specification, unit, rate, quantity, included })),
        ...configuredLines.filter((line) => line.included || line.persistedId).map((line) => ({
          source: "configuration" as const,
          ...(supportsExpandedCatalogue ? { itemType: line.itemType } : {}),
          classification: line.classification ?? "standard",
          ...(line.itemType === "main_line" ? { customizationType: line.customizationType ?? "standard" } : {}),
          modeTier: line.modeTier ?? "signature",
          ...(line.pricingMode !== undefined ? { pricingMode: line.pricingMode } : {}),
          ...(!configuredInHouseGoverned(line) && line.selectedInHouseComponentIds !== undefined ? { selectedInHouseComponentIds: line.selectedInHouseComponentIds } : {}),
          ...(line.rateSource !== undefined ? { rateSource: line.rateSource } : {}),
          ...(line.customCostApproval ? { customCostApproval: line.customCostApproval } : {}),
          id: line.persistedId, catalogueId: line.mainLineId,
          roomId: line.roomId, roomName: line.roomName, mainBasketId: line.mainBasketId,
          subBasketId: line.subBasketId, mainLineId: line.mainLineId, revisionId: line.revisionId,
          ...(line.quantityBasis && (line.included || line.quantityBasis === "manual") ? { quantityBasis: line.quantityBasis,
            ...(line.quantityBasis === "parent" ? { quantityParentId: line.quantityParentId } : {}) } : {}),
          ...(line.recommendationSourceMainLineIds !== undefined
            ? { recommendationSourceMainLineIds: line.recommendationSourceMainLineIds } : {}),
          ...(supportsExpandedCatalogue && (!line.persistedId || line.rateSource === "configuration" || line.dimensionsMandatory) && line.itemVersion !== undefined ? { itemVersion: line.itemVersion } : {}),
          ...(supportsExpandedCatalogue && (!line.persistedId || line.rateSource === "configuration" || line.dimensionsMandatory) && line.revisionVersion !== undefined ? { revisionVersion: line.revisionVersion } : {}),
          ...(line.dimensions && (line.included || canonicalEstimateDimensions(line.dimensions)) ? { dimensions: canonicalEstimateDimensions(line.dimensions) ?? line.dimensions,
            ...(line.dimensionsMandatory && line.dimensionRule ? { expectedDimensionRule: line.dimensionRule } : {}) } : {}),
          uomId: line.uomId, quantity: line.quantity, included: line.included,
          ...(!configuredLineIsCustom(line) && serializedComponentPricing(line) ? { pricingBasis: ESTIMATE_COMPONENT_PRICING_BASIS, componentPricingFingerprint: serializedComponentPricing(line)!.inputFingerprint } : {}),
          ratePaise: line.key === revisionCustomLine?.key ? reusesCustomRate ? originalConfiguredItem?.ratePaise ?? null : customProposal?.unitRatePaise ?? null
            : configuredLineIsCustom(line) ? configuredCustomPriceIsCurrent(line) ? parseSellingRate(line.rateInput).paise : null
              : configuredUsesComponentPricing(line) ? null : parseSellingRate(line.rateInput).paise
        }))
      ]
    };
    const revisionInventory = isExistingRevision && saved.data?.existingItemRevisionInventory?.lineItems;
    if (revisionInventory) {
      const selected = input.lineItems.find(line => line.id && line.id === drawerLineIdentity?.lineId);
      // Scope changes carry exactly one edited row. Configuration refreshes can still update the editor's display.
      input.lineItems = revisionInventory.filter(line => !isFurnitureVisitFeeLine(line))
        .map(line => selected && line.id === selected.id ? selected : savedRevisionLineInput(line));
    }
    return input;
  };
  const localFingerprint = estimateDraftFingerprint(draftInput());
  const hasRawConfiguredEdits = (isExistingRevision ? configuredDraftLines : configuredLines).some(line => {
    const baseline = configuredEditBaselines.current.get(line.key);
    return baseline !== undefined && baseline !== configuredLineEditingFingerprint(line);
  });
  // Excluded previews are never sent to the server. Even after a successful
  // save, a background refresh must not replace the user's local preview.
  const hasLocalPreviews = salesMeasurements && configuredLines.some(line =>
    !line.included && !line.persistedId && configuredEditBaselines.current.has(line.key));
  const hasLegacyItemEdits = lines.some(line => {
    const baseline = legacyEditBaselines.current.get(line.id);
    return baseline && (line.quantity !== baseline.quantity || line.specification !== baseline.specification);
  });
  // Existing-item proposals edit one selected line. Use its input changes so automatic
  // hydration and Configuration refreshes cannot mark the entire estimate as edited.
  const hasEstimateChanges = hasHydratedSavedEstimate.current && (hasRawConfiguredEdits ||
    (isExistingRevision ? hasLegacyItemEdits :
      hydratedFingerprint.current !== null ? hydratedFingerprint.current !== localFingerprint :
        rooms.length > 0 || selectedMainBasketIds.size > 0 || configuredLines.some(line => line.included) || lines.length > 0));
  const hasItemReasonChanges = Object.entries(itemReasons).some(([key, reason]) => reason.trim() !==
    (itemReasonBaselines.current[key] ?? ""));
  const hasUnsavedChanges = hasEstimateChanges || hasItemReasonChanges;
  const itemReviewBlocker = priceApprovalBlocker(pendingPrices, itemReviews, hasUnsavedChanges || !estimateId)
    ?? (unnamedLine ? "Correct the item description in " + unnamedLine.roomName + " before issue." : null);
  const hasPrivateCandidate = privateDrafts && Boolean(activePrivateDraft.current?.input);
  const hasChangesForSubmission = hasEstimateChanges || hasPrivateCandidate;
  const hasCustomItems = configuredLines.some(line => line.included && configuredLineIsCustom(line));
  const customCostingBlocker = !hasCustomItems ? null : hasEstimateChanges || !estimateId
    ? "Save Custom item changes, then request Designer costing."
    : !canReadCustomCosting || costingDenied(customCosting.error) ? "Your access to custom costing could not be verified."
    : customCosting.isPending || customCosting.isFetching ? "Checking Designer custom-cost approvals…"
    : customCosting.isError || !customCosting.data || customCosting.data.estimateVersion !== saved.data?.version ? "Refresh custom costing before sending the estimate."
    : !customCosting.data.readyToSend ? customCosting.data.blockers[0] ?? "Every included Custom item needs current Designer cost approval before sending." : null;
  const useSavedTotals = !firstPending && Boolean(saved.data && !hasPrivateCandidate && (!draftEditable || !hasEstimateChanges && saved.data.status !== "draft"));
  const totals = useSavedTotals && saved.data ? {
    subtotal: saved.data.subtotalPaise === undefined ? saved.data.subtotal : saved.data.subtotalPaise / 100,
    gst: saved.data.gstPaise === undefined ? saved.data.gst : saved.data.gstPaise / 100,
    total: saved.data.totalPaise === undefined ? saved.data.total : saved.data.totalPaise / 100
  } : { subtotal: subtotalPaise / 100, gst: gstPaise / 100, total: roundedTotal ? roundedTotal.totalPaise / 100 : null };
  const roundOffPaise = useSavedTotals ? saved.data?.roundOffPaise : roundedTotal?.roundOffPaise;
  const gstLabel = estimateGstLabel(useSavedTotals && saved.data ? {
    subtotalPaise: saved.data.subtotalPaise ?? Math.round(saved.data.subtotal * 100),
    gstPaise: saved.data.gstPaise ?? Math.round(saved.data.gst * 100)
  } : { subtotalPaise, gstPaise });
  const linePayables = useMemo(() => {
    const rows = [
      ...lines.filter(line => line.included).map(line => ({ key: line.id, savedId: line.persistedId, net: Math.round(line.quantity * line.rate) * 100 })),
      ...configuredLines.filter(line => line.included).map(line => ({ key: line.key, savedId: line.persistedId, net: configuredLineAmountPaise(line) }))
    ];
    const allocated = new Map<string, number>();
    const allocate = (amounts: readonly (number | null)[], tax: { subtotalPaise: number; gstPaise: number }) => {
      if (!amounts.every((amount): amount is number => amount !== null && Number.isSafeInteger(amount) && amount >= 0) ||
        amounts.reduce((sum, amount) => sum + amount, 0) !== tax.subtotalPaise) return null;
      try { return allocateEstimatePayables(amounts, tax); }
      catch (error) {
        if (!(error instanceof RangeError)) throw error;
        return null;
      }
    };
    if (useSavedTotals && saved.data) {
      const recorded = saved.data.lineItems.filter(line => line.included);
      const amounts = allocate(recorded.map(line => line.amountPaise === undefined
        ? line.amount == null ? null : Math.round(line.amount * 100)
        : line.amountPaise), {
        subtotalPaise: saved.data.subtotalPaise ?? Math.round(saved.data.subtotal * 100),
        gstPaise: saved.data.gstPaise ?? Math.round(saved.data.gst * 100)
      });
      if (!amounts) return allocated;
      const indexes = new Map(recorded.flatMap((line, index) => line.id ? [[line.id, index] as const] : []));
      for (const row of rows) {
        const index = row.savedId === undefined ? undefined : indexes.get(row.savedId);
        if (index !== undefined) allocated.set(row.key, amounts[index]!);
      }
      return allocated;
    }
    if (hasIncompleteConfiguredTotal) {
      if (browseSalesCatalogue) {
        // A draft can show known line amounts before the full estimate can allocate GST.
        for (const line of configuredLines) {
          if (!line.included || line.temporaryPricePending) continue;
          const gross = estimatePriceIncludingGst(configuredLineAmountPaise(line));
          if (gross !== null) allocated.set(line.key, gross);
        }
      }
      return allocated;
    }
    const amounts = allocate(rows.map(row => row.net), { subtotalPaise, gstPaise });
    if (amounts) rows.forEach((row, index) => allocated.set(row.key, amounts[index]!));
    return allocated;
  }, [configuredLines, lines, useSavedTotals, saved.data, hasIncompleteConfiguredTotal, browseSalesCatalogue, subtotalPaise, gstPaise]);
  const savedPricing = useMemo(() => {
    if (!useSavedTotals || !saved.data) return undefined;
    const snapshot = saved.data;
    const tax = {
      subtotalPaise: snapshot.subtotalPaise ?? Math.round(snapshot.subtotal * 100),
      gstPaise: snapshot.gstPaise ?? Math.round(snapshot.gst * 100)
    };
    const rates = new Map<string, number>();
    const configuredById = new Map<string, ConfiguredEstimateLine>();
    for (const line of snapshot.lineItems) {
      const rate = line.source === "configuration" && line.ratePaise !== undefined
        ? line.ratePaise : line.rate == null ? null : Math.round(line.rate * 100);
      if (!line.id) continue;
      if (line.source === "configuration") configuredById.set(line.id, line);
      if (rate === null) continue;
      try { rates.set(line.id, allocateEstimatePayables([rate], tax)[0]!); }
      catch (error) { if (!(error instanceof RangeError)) throw error; }
    }
    return { rates, configuredById, tax };
  }, [useSavedTotals, saved.data]);
  const savedGrossRates = savedPricing?.rates;
  const legacyPmc = useSavedTotals && saved.data?.pmcPaymentSummary?.version === 1;
  const pmcVendors = selectedConfiguredLines.filter(line => line.pricingMode === "pmc");
  const vendorAmounts = pmcVendors.map(line => line.temporaryPricePending ? undefined : configuredPmcMargin(line)?.vendorAmountPaise);
  const tentativeVendorTotal = !legacyPmc && vendorAmounts.length > 0
    ? vendorAmounts.every((amount): amount is number => amount !== undefined) ? moneyPaise(vendorAmounts.reduce((sum, amount) => sum + amount, 0)) : "Incomplete"
    : null;
  const payableLabel = legacyPmc && !selectedLines.length && selectedConfiguredLines.length > 0 && selectedConfiguredLines.every(line => line.pricingMode === "pmc" && line.pmcVendorPayable === true)
    ? "Total payable to vendor (incl. GST)" : "Total payable (incl. GST)";
  const linePayableLabel = (key: string) => {
    const payable = linePayables.get(key);
    return payable === undefined ? "Incomplete" : moneyPaise(payable);
  };
  const renderConfiguredProposalLine = (line: ConfiguredLineDraft) => {
    const recorded = line.persistedId ? savedPricing?.configuredById.get(line.persistedId) : undefined;
    const rate = parseSellingRate(line.rateInput);
    const grossRate = savedPricing && line.persistedId
      ? savedPricing.rates.get(line.persistedId) ?? null : estimatePriceIncludingGst(rate.paise);
    const component = recorded ? recorded.pricingBasis !== undefined || Boolean(recorded.aggregatePricing) : configuredUsesComponentPricing(line);
    const rateLabel = line.temporaryPricePending ? "To be confirmed" : line.tierPending ? "Choose a tier" : component ? "Calculated from components" : grossRate === null && rate.kind === "blank" ? "Rate required"
      : `${grossRate === null ? "Incomplete" : moneyPaise(grossRate)} per ${line.uomName}`;
    const detail = component || line.tierPending || line.temporaryPricePending ? null : proposalQuantityPriceDetail(
      recorded ?? { ...line, ratePaise: rate.paise, amountPaise: configuredLineAmountPaise(line) },
      grossRate, linePayables.get(line.key), savedPricing?.tax);
    return <div key={line.key} className={detail ? "estimate-proposal__adjusted-line" : undefined}>
      <span>{clientEstimateItemName(line.mainLineName) ?? "Description required"}
        <small>{line.mainBasketName}{line.subBasketName ? ` / ${line.subBasketName}` : ""} · {line.modeTier ?? "signature"} · {recorded?.quantity ?? line.quantity} {line.uomName} · {rateLabel}</small>
        {line.pricingMode === "pmc" && !line.tierPending && !line.temporaryPricePending && !legacyPmc ? <PmcProposalAmounts line={line} /> : null}
      </span>
      <strong>{line.temporaryPricePending ? "To be confirmed" : linePayableLabel(line.key)}</strong>
      {detail && <small className="estimate-proposal__price-detail">{detail}</small>}
    </div>;
  };
  const canStartSubmission = canPublish || canPrepareFirstSubmission || canPrepareSubmission && hasChangesForSubmission;
  useEffect(() => {
    const draft = saved.data;
    if (draft && draft === skipSavedHydrationFor.current) {
      skipSavedHydrationFor.current = null;
      hasHydratedSavedEstimate.current = true;
      return;
    }
    if (!saved.isSuccess || submissionInFlight.current || (openingSavedSalesItems && catalogue.isPending)) return;
    // The attachment timestamp comes from the other query. Wait for it before deciding which tab to restore.
    if (!lead.isSuccess && draft?.rooms.some(room => room.planFurniture)) return;
    if (privateDraftResume && !restoredPrivateDraft.current && draft) {
      const input = privateDraftResume.input;
      if (!input || catalogue.isPending) return;
      const restoredRooms = input.rooms as RoomDraft[];
      const storedLine = input.designerDraftContext?.line;
      const knownLines = [...(designerChange?.mode === "edit"
        ? draft.existingItemRevisionInventory?.lineItems ?? draft.existingItemRevisionBaseline?.lineItems ?? [] : []),
        ...draft.lineItems].filter(line => line.source === "configuration");
      const configured: ConfiguredLineDraft[] = [];
      for (const line of input.lineItems) {
        if (line.source !== "configuration") continue;
        const known = line.id ? knownLines.find(item => item.id === line.id) : undefined;
        const room = restoredRooms.find(item => item.id === line.roomId);
        const initial = known ? restoreConfiguredLine(known)
          : catalogue.data && room ? createConfiguredLine(catalogue.data, room,
            { mainLineId: line.mainLineId, basketId: line.mainBasketId, subBasketId: line.subBasketId }) : null;
        if (!initial) {
          setPrivateRestoreIssue("Configuration for a saved draft item is unavailable. Refresh the available items to try again.");
          return;
        }
        const proposed: ConfiguredLineDraft = {
          ...initial,
          persistedId: line.id,
          customizationType: line.customizationType,
          classification: line.classification,
          pricingMode: line.pricingMode,
          modeTier: line.modeTier,
          rateSource: line.rateSource,
          pricingBasis: line.pricingBasis,
          quantityBasis: line.quantityBasis, quantityParentId: line.quantityParentId,
          recommendationSourceMainLineIds: line.recommendationSourceMainLineIds,
          selectedInHouseComponentIds: line.selectedInHouseComponentIds,
          customCostApproval: line.customCostApproval,
          dimensions: line.dimensions,
          ...(line.expectedDimensionRule ? { dimensionRule: line.expectedDimensionRule } : {}),
          uomId: line.uomId,
          revisionId: line.revisionId,
          itemVersion: line.itemVersion ?? initial.itemVersion,
          revisionVersion: line.revisionVersion ?? initial.revisionVersion,
          quantity: line.quantity,
          rateInput: formatRateInput(line.ratePaise),
          included: line.included
        };
        configured.push(proposed);
      }
      const legacyLines = input.lineItems.filter(line => line.source !== "configuration");
      hydrateEstimate({
        ...draft,
        propertyType: input.propertyType,
        bedroomCount: input.bedroomCount,
        rooms: input.rooms,
        scopes: input.scopes,
        selectedMainBasketIds: input.selectedMainBasketIds,
        selectedMainBasketClassifications: input.selectedMainBasketClassifications,
        lineItems: [...legacyLines, ...draft.lineItems.filter(isFurnitureVisitFeeLine)]
      }, true, true);
      setConfiguredLines(configured);
      hydratedFingerprint.current = estimateDraftFingerprint(input);
      if (!isExistingRevision) configuredEditBaselines.current = new Map(configured.map(line => [line.key, configuredLineEditingFingerprint(line)]));
      if (storedLine) {
        const selected = configured.find(line => "lineId" in storedLine ? line.persistedId === storedLine.lineId :
          line.roomId === storedLine.roomId && line.mainLineId === storedLine.mainLineId);
        const legacy = "lineId" in storedLine && legacyLines.find(line => line.id === storedLine.lineId);
        if (selected) setDrawerLineKey(isExistingRevision ? selected.persistedId : selected.key);
        else if (legacy && isExistingRevision) setDrawerLineKey(legacy.id);
        else if (legacy) {
          const room = restoredRooms.find(item => item.label === legacy.roomName);
          setDrawerLineKey(`${room?.id ?? `${legacy.roomName}-${legacyLines.indexOf(legacy)}`}:${legacy.catalogueId}`);
        }
        const reasonKey = selected ? `configured:${selected.key}` : legacy ? `legacy:${legacy.id}` : undefined;
        if (reasonKey) {
          const reason = input.designerDraftContext?.reason ?? privateDraftResume.reason;
          itemReasonBaselines.current = { [reasonKey]: reason };
          setItemReasons({ [reasonKey]: reason });
        }
      }
      for (const line of configured) {
        if (line.included && !line.persistedId) addedInDrawer.current.add(line.key);
      }
      restoredPrivateDraft.current = true;
      setPrivateRestoreIssue("");
      return;
    }
    const firstLoad = !hasHydratedSavedEstimate.current;
    const newerRevision = draft?.version !== workingVersion.current;
    const untouched = !hasItemReasonChanges && (isExistingRevision ? !hasEstimateChanges :
      hydratedFingerprint.current === localFingerprint && !hasRawConfiguredEdits && !hasLocalPreviews);
    if (!firstLoad && (!newerRevision || !untouched)) return;
    hydrateEstimate(draft ?? null, !firstLoad);
  }, [saved.data, saved.isSuccess, lead.isSuccess, planDate, hydrationRequest, localFingerprint, hasRawConfiguredEdits, hasLocalPreviews, hasItemReasonChanges, hasEstimateChanges, isExistingRevision, privateDraftResume, catalogue.data, catalogue.isPending, openingSavedSalesItems]);

  const refreshSubmittedEstimate = (estimate: EstimateDraft, submittedLeadId: string) => {
    if (resumeVerified && submittedLeadId === leadId) resumeVersion.current = estimate.version;
    void queryClient.invalidateQueries({ queryKey: estimateRevisionKeys.estimate(estimate.id, actorId) });
    if (estimate.estimation) void refreshEstimateCollaboration(queryClient);
    if (submittedLeadId === leadId) {
        skipSavedHydrationFor.current = null;
      hydrateEstimate(estimate, true);
    }
    queryClient.setQueryData<EstimateDraft>(leadKeys.estimate(submittedLeadId), (current) => ({
      ...retainProjectNumber(estimate, current),
      clientFeedback: estimate.clientFeedback === undefined ? current?.clientFeedback : estimate.clientFeedback
    }));
    void queryClient.refetchQueries({ queryKey: leadKeys.estimate(submittedLeadId), exact: true });
    void Promise.all([
      queryClient.invalidateQueries({ queryKey: estimateWorkflowKeys.client }),
      queryClient.invalidateQueries({ queryKey: clientKeys.projects }),
      queryClient.invalidateQueries({ queryKey: projectWorkflowKeys.all }),
      queryClient.invalidateQueries({ queryKey: estimateWorkflowKeys.reviewQueue }),
      queryClient.invalidateQueries({ queryKey: [...leadKeys.all, "saved-estimates"] }),
      queryClient.invalidateQueries({ queryKey: ["sales-performance"] }),
      queryClient.invalidateQueries({ queryKey: leadKeys.all, predicate: q => q.queryKey[2] !== "estimate" })
    ]);
  };
  const rememberDraftSave = (estimate: EstimateDraft, submittedLeadId: string, submittedInput: EstimateDraftSaveInput, submittedLineState: readonly ConfiguredLineDraft[]) => {
    if (resumeVerified && submittedLeadId === leadId) resumeVersion.current = estimate.version;
    if (submittedInput.claudeReview) setClaudeReview(undefined);
    void queryClient.invalidateQueries({ queryKey: customCostingKeys.all });
    const previousNumber = queryClient.getQueryData<EstimateDraft>(leadKeys.estimate(submittedLeadId))?.projectNumber;
    const cached = queryClient.setQueryData<EstimateDraft>(leadKeys.estimate(submittedLeadId), (current) => ({
      ...retainProjectNumber(estimate, current),
      clientFeedback: estimate.clientFeedback === undefined ? current?.clientFeedback : estimate.clientFeedback
    }));
    if (cached?.projectNumber) {
      queryClient.setQueryData<Lead>(leadKeys.detail(submittedLeadId), (current) => current
        ? { ...current, projectNumber: cached.projectNumber }
        : undefined);
      const savedProjectId = cached.projectId ?? queryClient.getQueryData<Lead>(leadKeys.detail(submittedLeadId))?.projectId;
      if (savedProjectId && previousNumber !== cached.projectNumber) {
        void invalidateProjectIdentityQueries(queryClient, savedProjectId);
      }
    }
    // The draft is committed even if the following submission fails.
    void Promise.all([
      queryClient.invalidateQueries({ queryKey: leadKeys.all, predicate: query => !(query.queryKey.length === 3 && query.queryKey[2] === "estimate") }),
      queryClient.invalidateQueries({ queryKey: adminProjectKeys.all }),
      queryClient.invalidateQueries({ queryKey: dashboardKeys.all }),
      queryClient.invalidateQueries({ queryKey: ["projects"] }),
      queryClient.invalidateQueries({ queryKey: ["assigned-projects"] }),
      queryClient.invalidateQueries({ queryKey: projectWorkflowKeys.all })
    ]);
    if (submittedLeadId !== leadId) return;
    if (activeItemReasonKey && submittedInput.designerDraftContext) {
      itemReasonBaselines.current[activeItemReasonKey] = submittedInput.designerDraftContext.reason;
    }
    for (const id of submittedInput.selectedMainBasketIds ?? []) itemAddedBasketIds.current.delete(id);
    workingVersion.current = estimate.version;
    hydratedFingerprint.current = estimateDraftFingerprint(submittedInput);
    skipSavedHydrationFor.current = cached ?? null;
    const savedLines = new Map(estimate.lineItems
      .filter((line): line is ConfiguredEstimateLine => line.source === "configuration")
      .map((line) => [`${line.roomId}\u0000${line.mainLineId}`, line]));
    const submittedLines = new Map(submittedInput.lineItems
      .filter((line) => line.source === "configuration")
      .map((line) => [`${line.roomId}\u0000${line.mainLineId}`, line]));
    const submittedState = new Map(submittedLineState.map((line) => [line.key, line]));
    for (const line of submittedLineState) {
      // New excluded previews stay local and are intentionally absent from the payload.
      // Rebase from the snapshot taken at save time so later edits still prompt on exit.
      const excludedPreview = salesMeasurements && !line.included && !line.persistedId;
      if (configuredEditBaselines.current.has(line.key) && (excludedPreview || submittedLines.has(`${line.roomId}\u0000${line.mainLineId}`))) {
        configuredEditBaselines.current.set(line.key, configuredLineEditingFingerprint(line));
      }
    }
    setConfiguredLines((current) => current.map((line) => {
      const stored = savedLines.get(`${line.roomId}\u0000${line.mainLineId}`);
      const submitted = submittedLines.get(`${line.roomId}\u0000${line.mainLineId}`);
      const selectionUnchanged = submitted && submitted.included === line.included &&
        (submitted.quantityBasis ?? "manual") === (line.quantityBasis ?? "manual") &&
        submitted.quantityParentId === line.quantityParentId &&
        JSON.stringify(submitted.recommendationSourceMainLineIds) ===
          JSON.stringify(line.recommendationSourceMainLineIds);
      const customizationUnchanged = submitted &&
        (submitted.customizationType ?? "standard") === (line.customizationType ?? "standard");
      const snapshot = submittedState.get(line.key);
      const sourceUnchanged = snapshot && (snapshot.modeTier ?? "signature") === (line.modeTier ?? "signature") && snapshot.revisionId === line.revisionId &&
        snapshot.mainBasketId === line.mainBasketId && snapshot.subBasketId === line.subBasketId &&
        snapshot.mainBasketName === line.mainBasketName && snapshot.subBasketName === line.subBasketName &&
        snapshot.mainLineName === line.mainLineName && snapshot.uomId === line.uomId &&
        snapshot.uomName === line.uomName && snapshot.uomDecimalScale === line.uomDecimalScale &&
        snapshot.itemVersion === line.itemVersion && snapshot.revisionVersion === line.revisionVersion;
      const dimensionsUnchanged = snapshot && Boolean(snapshot.dimensionsMandatory) === Boolean(line.dimensionsMandatory) &&
        estimateDimensionRulesEqual(snapshot.dimensionRule, line.dimensionRule) && JSON.stringify(snapshot.dimensions) === JSON.stringify(line.dimensions) &&
        snapshot.quantity === line.quantity && snapshot.dimensionsNeedReview === line.dimensionsNeedReview;
      const pricingUnchanged = submitted && submitted.classification === (line.classification ?? "standard") &&
        submitted.pricingMode === line.pricingMode && (submitted.modeTier ?? "signature") === (line.modeTier ?? "signature") && submitted.rateSource === line.rateSource &&
        (configuredInHouseGoverned(line) || JSON.stringify(submitted.selectedInHouseComponentIds) === JSON.stringify(line.selectedInHouseComponentIds)) &&
        submitted.ratePaise === (configuredUsesComponentPricing(line) ? null : parseSellingRate(line.rateInput).paise);
      return stored ? {
        ...line,
        persistedId: stored.id,
        ...(customizationUnchanged && line.itemType === "main_line"
          ? { customizationType: stored.customizationType ?? "standard" } : {}),
        ...(customizationUnchanged && sourceUnchanged && dimensionsUnchanged && pricingUnchanged ? {
          customCostApproval: stored.customCostApproval,
          savedCustomAmountPaise: stored.customizationType === "custom" ? stored.amountPaise : undefined,
          ...(stored.customizationType === "custom" ? { rateInput: formatRateInput(stored.ratePaise) } : {})
        } : {}),
        ...(sourceUnchanged ? {
          mainBasketId: stored.mainBasketId,
          mainBasketName: stored.mainBasketName,
          subBasketId: stored.subBasketId,
          subBasketName: stored.subBasketName,
          mainLineName: stored.mainLineName,
          revisionId: stored.revisionId,
          uomId: stored.uomId,
          uomName: stored.uomName,
          uomDecimalScale: stored.uomDecimalScale,
          sourceItemStatus: stored.sourceItemStatus ?? line.sourceItemStatus,
          sourceRevisionStatus: stored.sourceRevisionStatus ?? line.sourceRevisionStatus,
          sourceItemVersion: stored.sourceItemVersion ?? line.sourceItemVersion,
          sourceRevisionVersion: stored.sourceRevisionVersion ?? line.sourceRevisionVersion
        } : {}),
        ...(sourceUnchanged && dimensionsUnchanged && stored.dimensionsMandatory ? {
          dimensions: stored.dimensions, quantity: stored.quantity,
          dimensionsMandatory: stored.dimensionsMandatory, dimensionRule: stored.dimensionRule,
          dimensionsNeedReview: stored.dimensionsNeedReview
        } : {}),
        ...(selectionUnchanged ? {
          included: stored.included,
          recommendationSourceMainLineIds: stored.recommendationSourceMainLineIds
        } : {}),
        ...(sourceUnchanged && dimensionsUnchanged && pricingUnchanged && selectionUnchanged ? { pricingBasis: stored.pricingBasis, componentPricing: stored.componentPricing, aggregatePricing: stored.aggregatePricing, configurationPricingChanged: stored.configurationPricingChanged, configurationPricingIssue: stored.configurationPricingIssue, configurationPriceRefreshSource: undefined } : {}),
        ...(pricingUnchanged ? {
          classification: stored.classification ?? line.classification,
          pricingMode: stored.pricingMode ?? line.pricingMode,
          modeTier: stored.modeTier ?? "signature",
          selectedInHouseComponentIds: configuredInHouseGoverned(line) ? undefined : stored.selectedInHouseComponentIds ?? line.selectedInHouseComponentIds,
          rateSource: stored.rateSource ?? line.rateSource
        } : {})
      } : line;
    }));
  };
  async function persistPrivateDraft(input: DesignerDraftInput) {
    if (!designerChange || !input.designerDraftContext || input.expectedVersion === undefined) {
      throw new Error("Select an estimate item before saving a private draft.");
    }
    const draftReason = input.designerDraftContext.reason;
    const stored = await saveDesignerDraft(leadId, {
      expectedDraftVersion: activePrivateDraft.current?.version ?? null,
      sourceVersion: input.expectedVersion,
      mode: designerChange.mode,
      reason: draftReason,
      input
    });
    if (!stored.input || stored.stale || stored.projectId !== designerChange.projectId ||
      stored.estimateId !== designerChange.estimateId || stored.sourceVersion !== input.expectedVersion ||
      stored.mode !== designerChange.mode || stored.reason !== draftReason) {
      throw new Error("The private draft could not be verified. Reopen the drawer to check the saved draft.");
    }
    activePrivateDraft.current = stored;
    if (workspaceMounted.current) queryClient.setQueryData(privateKey, stored);
    return stored;
  }
  async function releasePrivateDraft(input: EstimateDraftSaveInput) {
    const draftInput: DesignerDraftInput = {
      propertyType: input.propertyType, bedroomCount: input.bedroomCount, rooms: input.rooms, scopes: input.scopes,
      selectedMainBasketIds: input.selectedMainBasketIds, selectedMainBasketClassifications: input.selectedMainBasketClassifications,
      expectedVersion: input.expectedVersion, lineItems: input.lineItems, designerDraftContext: input.designerDraftContext
    };
    const payload = JSON.stringify([draftInput, input.designerAdditionProposalDigest]);
    let attempt = privateSubmissionAttempt.current;
    if (!attempt || attempt.payload !== payload) {
      const snapshot = await persistPrivateDraft(draftInput);
      attempt = { snapshot, payload, requestId: crypto.randomUUID() };
      privateSubmissionAttempt.current = attempt;
    }
    const storedInput = attempt.snapshot.input;
    if (!storedInput) throw new Error("The private draft could not be recovered.");
    const released = await saveLeadEstimate(leadId, {
      ...storedInput,
      ...(input.existingItemRevision ? { existingItemRevision: input.existingItemRevision } : {}),
      ...(input.designerAdditionProposalDigest ? { designerAdditionProposalDigest: input.designerAdditionProposalDigest } : {}),
      designerDraftSubmission: { id: attempt.snapshot.id, expectedDraftVersion: attempt.snapshot.version, requestId: attempt.requestId }
    });
    activePrivateDraft.current = undefined;
    privateSubmissionAttempt.current = null;
    if (workspaceMounted.current) queryClient.setQueryData(privateKey, null);
    if (released.version !== storedInput.expectedVersion) {
      // A shared estimate version change can make the other mode's draft stale.
      void queryClient.invalidateQueries({ queryKey: privateKey.slice(0, -1) });
    }
    return released;
  }
  const privateReleaseUnconfirmed = (error: Error) => privateDrafts && Boolean(privateSubmissionAttempt.current) &&
    (!(error instanceof ApiError) || error.status === 408 || error.status >= 500);
  const existingRevisionAction = useMutation({
    mutationFn: async (request: { input: EstimateDraftSaveInput; context: string }) => {
      const estimate = privateDrafts && request.input.existingItemRevision?.action === "submit"
        ? await releasePrivateDraft(request.input) : await saveLeadEstimate(leadId, request.input);
      const revision = estimate.existingItemRevision;
      if (!revision || revision.projectId !== designerChange?.projectId || revision.estimateId !== designerChange?.estimateId ||
        revision.lineId !== request.input.existingItemRevision?.lineId ||
        (request.input.existingItemRevision?.action === "preview" && (revision.status !== "preview" || !revision.proposalDigest)) ||
        (request.input.existingItemRevision?.action === "submit" && revision.status !== "pending")) {
        throw new Error("The estimate revision response could not be verified. Refresh the estimate to check its status.");
      }
      return { estimate, revision };
    },
    onSuccess: async ({ estimate }, request) => {
      if (request.input.existingItemRevision?.action !== "submit") return;
      if (workspaceMounted.current) hydrateEstimate(estimate, true);
      queryClient.setQueryData<EstimateDraft>(leadKeys.estimate(leadId), current => retainProjectNumber(estimate, current));
      await Promise.all([
        refreshEstimateCollaboration(queryClient),
        queryClient.invalidateQueries({ queryKey: estimateRevisionApprovalKey })
      ]);
    },
    onError: error => {
      if (privateReleaseUnconfirmed(error)) return;
      void saved.refetch();
      if (privateDrafts) void queryClient.invalidateQueries({ queryKey: privateKey, exact: true });
    }
  });
  const additionRevisionAction = useMutation({
    mutationFn: async (request: { context: string; input: EstimateDraftSaveInput; submittedVersion?: number; digest?: string }) => {
      const { input, digest, submittedVersion } = request;
      const estimate = submittedVersion !== undefined
        ? await requestCostedDesignerAdditionApproval(leadId, submittedVersion, digest
          ? { designerAdditionProposalDigest: digest } : { designerAdditionPreview: true })
        : digest
          ? await releasePrivateDraft({ ...input, designerAdditionProposalDigest: digest })
          : await saveLeadEstimate(leadId, { ...input, designerAdditionPreview: true });
      const revision = estimate.existingItemRevision;
      if (!revision || revision.changeKind !== "add" ||
        revision.projectId !== designerChange?.projectId || revision.estimateId !== designerChange?.estimateId ||
        (digest ? revision.status !== "pending" : revision.status !== "preview" || !revision.proposalDigest)) {
        throw new Error("The estimate addition response could not be verified. Refresh the estimate to check its status.");
      }
      return { estimate, revision };
    },
    onSuccess: ({ estimate }, request) => {
      if (!request.digest) return;
      refreshSubmittedEstimate(estimate, leadId);
      void queryClient.invalidateQueries({ queryKey: estimateRevisionApprovalKey });
    },
    onError: (_, request) => {
      if (!request.digest) return;
      void saved.refetch();
      void queryClient.invalidateQueries({ queryKey: privateKey, exact: true });
    }
  });
  const discardAddition = useMutation({
    mutationFn: (input: EstimateDraftInput) => saveLeadEstimate(leadId, input),
    onSuccess: estimate => {
      setDiscardAdditionOpen(false);
      setDrawerLineKey("");
      additionRevisionAction.reset();
      setNotice("Saved addition discarded.");
      refreshSubmittedEstimate(estimate, leadId);
    },
    onError: (error: Error) => {
      if (error instanceof ApiError && error.status === 409) void saved.refetch();
    }
  });
  const draftComponentPricingPending = selectedConfiguredLines.some(line =>
    affectsItemDraft(line) && !isRetainedUnavailableLine(line) && !configuredLineIsCustom(line) && configuredUsesComponentPricing(line) && !configuredSellingPricing(line));
  const privateCostingHandoff = useMutation({
    mutationFn: async () => {
      const input = draftInput();
      const estimate = await releasePrivateDraft(input);
      return { estimate, input, lineState: configuredLines };
    },
    onSuccess: ({ estimate, input, lineState }) => {
      rememberDraftSave(estimate, leadId, input, lineState);
      setNotice("Item submitted for Designer costing. Open its costing controls to continue.");
      void refreshEstimateCollaboration(queryClient);
    },
    onError: error => {
      if (!privateReleaseUnconfirmed(error)) void queryClient.invalidateQueries({ queryKey: privateKey, exact: true });
    }
  });
  const save = useMutation({
    mutationFn: async () => {
      const submittedLeadId = leadId;
      if (inputIssue) throw new Error(inputIssue);
      if (draftRequiredItemIssue) throw new Error(draftRequiredItemIssue);
      if (unavailableDraftLines.length) throw new Error("Refresh available items or remove new unavailable selections before saving.");
      if (bedroomSetupRequired) throw new Error("Configure the number of bedrooms before saving.");
      if (unpricedConfiguredTierLines.length) throw new Error("Configure a price for every selected tier and pricing method before saving.");
      if (draftComponentPricingPending) throw new Error("Complete the In-house component calculation before saving.");
      const input = draftInput();
      const lineState = configuredLines;
      if (privateDrafts) {
        await persistPrivateDraft(input);
        return { estimate: null, submittedLeadId, input, lineState };
      }
      unconfirmedSave.current = input;
      unconfirmedLines.current = lineState;
      const estimate = await saveLeadEstimate(submittedLeadId, input);
      if (!designerDraftContextMatches(estimate, input)) throw new Error("The saved Designer draft could not be verified.");
      return { estimate, submittedLeadId, input, lineState };
    },
    onMutate: () => {
        setNotice("");
    },
    onSuccess: ({ estimate, submittedLeadId, input, lineState }) => {
      unconfirmedSave.current = null;
      setSaveOutcomeUnknown(false);
      if (!estimate) {
        hydratedFingerprint.current = estimateDraftFingerprint(input);
        configuredEditBaselines.current = new Map(isExistingRevision ? [] :
          lineState.map(line => [line.key, configuredLineEditingFingerprint(line)]));
        legacyEditBaselines.current.clear();
        if (activeItemReasonKey && input.designerDraftContext) {
          itemReasonBaselines.current[activeItemReasonKey] = input.designerDraftContext.reason;
        }
        setNotice("Private draft saved.");
        return;
      }
      rememberDraftSave(estimate, submittedLeadId, input, lineState);
      submit.reset();
      setNotice("Estimate draft saved.");
      if (estimate.estimation) void refreshEstimateCollaboration(queryClient);
    },
    onError: error => {
      if (privateDrafts) {
        void queryClient.invalidateQueries({ queryKey: privateKey, exact: true });
        return;
      }
      if (unconfirmedSave.current && (!(error instanceof ApiError) || error.status >= 500 || error.status === 408)) {
        setSaveOutcomeUnknown(true);
      } else unconfirmedSave.current = null;
    }
  });
  const submit = useMutation({
    mutationFn: async () => {
      const submittedLeadId = leadId;
      if (!canStartSubmission) throw new Error("Publication is unavailable for your current assignment and quotation phase.");
      const submittedEstimateId = saved.data?.id;
      const submittedProjectId = saved.data?.projectId ?? lead.data?.projectId;
      const firstSubmission = canPrepareFirstSubmission;
      const submittedScope = submissionScope;
      const assertSubmissionScope = () => {
        if (!workspaceMounted.current || currentSubmissionScope.current !== submittedScope)
          throw new Error("Your estimate or access changed. Review the saved draft before submitting again.");
      };
      if (requiredRecommendationIssue) throw new Error(requiredRecommendationIssue);
      if (bedroomSetupRequired) throw new Error("Configure the number of bedrooms before saving.");
      if (itemReviewBlocker) throw new Error(itemReviewBlocker);
      if (customCostingBlocker) throw new Error(customCostingBlocker);
      if (configuredLines.some(line => line.included && !configuredLineIsCustom(line) && configuredUsesComponentPricing(line) && !configuredSellingPricing(line))) throw new Error("Complete the In-house component calculation before saving.");
      if (privateDrafts && !hasChangesForSubmission &&
        (designerChange?.resume && !drawerLineIdentity || revisionReadyToPublish && canPublish)) {
        assertSubmissionScope();
        return { estimate: await submitLeadEstimate(submittedLeadId, saved.data?.version, false, revisionReason), submittedLeadId, published: true };
      }
      const input = draftInput();
      const lineState = configuredLines;
      if (!privateDrafts) {
        unconfirmedSave.current = input;
        unconfirmedLines.current = lineState;
      }
      const draft = privateDrafts ? await releasePrivateDraft(input) : await saveLeadEstimate(submittedLeadId, input);
      if (!privateDrafts && !designerDraftContextMatches(draft, input)) throw new Error("The saved Designer draft could not be verified.");
      if (privateDrafts && draft.existingItemRevision?.changeKind === "add" && draft.existingItemRevision.status === "pending" &&
        draft.id === submittedEstimateId && draft.projectId === submittedProjectId) {
        return { estimate: draft, submittedLeadId, published: false };
      }
      if (firstSubmission && (!draft.id?.trim() || draft.projectId !== submittedProjectId ||
        draft.estimation?.workflowVersion !== 3 || draft.estimation.phase !== "pre" ||
        draft.status !== "draft" || draft.estimation.status !== "draft" || draft.estimation.editClosedAt ||
        !Number.isSafeInteger(draft.version) || draft.version! < 1)) {
        throw new Error("The saved draft could not be verified. Verify the saved estimate before submitting.");
      }
      if (designer && quotationWorkflow && (draft.id !== submittedEstimateId || draft.projectId !== submittedProjectId ||
        draft.estimation?.workflowVersion !== 3 || draft.estimation.phase !== "post" ||
        !Number.isSafeInteger(draft.version) || draft.version! <= (input.expectedVersion ?? 0))) {
        throw new Error("The saved revision could not be verified. Refresh the estimate before submitting.");
      }
      unconfirmedSave.current = null;
      setSaveOutcomeUnknown(false);
      rememberDraftSave(draft, submittedLeadId, input, lineState);
      setSubmissionSaved(true);
      save.reset();
      if (privateDrafts && draft.estimation?.status === "sent_to_client") {
        return { estimate: draft, submittedLeadId, published: true };
      }
      if (firstSubmission) {
        assertSubmissionScope();
        if (draft.capabilities?.canPublishQuotation !== true)
          throw new Error("The draft was saved, but submission access could not be verified. Refresh the estimate to check your access.");
        const savedRevision = await getQuotationRevision(submittedProjectId!);
        assertSubmissionScope();
        if (!savedRevision || savedRevision.estimateId !== draft.id || savedRevision.estimateVersion !== draft.version ||
          savedRevision.phase !== draft.estimation!.phase || savedRevision.status !== draft.estimation!.status)
          throw new Error("The saved revision changed before submission. Refresh the estimate and review the saved draft before submitting again.");
      }
      if ((designer || salesRevision) && quotationWorkflow) {
        const savedApprovalState = currentQuotationApprovalState(draft);
        if (designer && savedApprovalState === "initial_current" && currentQuotationIsApproved(draft)) {
          return { estimate: draft, submittedLeadId, published: false };
        }
        if (draft.capabilities?.canPublishQuotation !== true ||
          !["revision_draft", "revision_changes_requested"].includes(savedApprovalState)) {
          throw new Error("Publication is unavailable for the saved revision. Refresh the estimate to check your current assignment and access.");
        }
      }
      return { estimate: await submitLeadEstimate(submittedLeadId, draft.estimation ? draft.version : undefined, draft.estimation?.workflowVersion === 3 && draft.estimation.phase === "pre", salesRevision?.reason ?? revisionReason), submittedLeadId, published: true };
    },
    onMutate: () => {
      submissionInFlight.current = true;
      setSubmissionLocked(true);
      setSubmissionSaved(false);
      setNotice("");
    },
    onSuccess: ({ estimate, submittedLeadId, published }) => {
      setSubmissionSaved(false);
      const pendingAddition = estimate.existingItemRevision?.changeKind === "add" && estimate.existingItemRevision.status === "pending";
      if (pendingAddition) void queryClient.invalidateQueries({ queryKey: estimateRevisionApprovalKey });
      if (leadId === submittedLeadId) setNotice(pendingAddition ? "" : !published
        ? "No quotation changes need Client review. Your initial approval remains current."
        : estimate.approvalRequired
        ? "Submitted. A design manager must now assign a designer for approval."
        : publicationNotice("Submitted to the client portal for approval.", estimate.clientReview));
      refreshSubmittedEstimate(estimate, submittedLeadId);
    },
    onError: error => {
      if (privateReleaseUnconfirmed(error)) return;
      if (privateDrafts) void queryClient.invalidateQueries({ queryKey: privateKey, exact: true });
      if (!unconfirmedSave.current) {
        void saved.refetch();
        if (quotationWorkflow && queryClient.getQueryData<EstimateDraft | null>(leadKeys.estimate(leadId))?.id) void revision.refetch();
      }
      if (unconfirmedSave.current && (!(error instanceof ApiError) || error.status >= 500 || error.status === 408)) {
        setSaveOutcomeUnknown(true);
      } else unconfirmedSave.current = null;
    },
    onSettled: () => {
      submissionInFlight.current = false;
      setSubmissionLocked(false);
    }
  });
  const sendToClient = useMutation({
    mutationFn: async () => {
      const submittedLeadId = leadId;
      if (!canPublish) throw new Error("Publication is unavailable for your current assignment and quotation phase.");
      if (requiredRecommendationIssue) throw new Error(requiredRecommendationIssue);
      return { estimate: await sendEstimateToClient(saved.data!.id, saved.data!.estimation ? saved.data!.version : undefined, lifecycle?.workflowVersion === 3 && lifecycle.phase === "pre", salesRevision?.reason ?? revisionReason), submittedLeadId };
    },
    onSuccess: ({ estimate, submittedLeadId }) => {
      if (leadId === submittedLeadId) setNotice(publicationNotice(
        "Estimate sent to the client portal for approval.",
        estimate.clientReview
      ));
      refreshSubmittedEstimate(estimate, submittedLeadId);
    }
  });
  const retryEmail = useMutation({
    mutationFn: () => {
      const estimate = saved.data;
      const review = estimate?.clientReview;
      if (!estimate || !review) throw new Error("No current Estimate email delivery exists.");
      return retryEstimateClientEmail(estimate.id, {
        roundId: review.id,
        version: review.version
      });
    },
    onMutate: () => {
      setNotice("");
      setRetryError("");
    },
    onSuccess: async () => {
      setNotice("Estimate email delivery updated.");
      await Promise.all([saved.refetch(),
        queryClient.invalidateQueries({ queryKey: estimateRevisionKeys.estimate(estimateId, actorId) }),
        queryClient.invalidateQueries({ queryKey: ["sales-performance"] }),
        queryClient.invalidateQueries({ queryKey: leadKeys.all, predicate: q => q.queryKey[2] !== "estimate" })]);
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.status === 409) {
        setRetryError("Email delivery changed. Refreshed the latest status.");
        await saved.refetch();
        return;
      }
      setRetryError("The estimate email could not be retried. Refresh and try again.");
    }
  });
  async function refreshInHousePrice(key: string) {
    if (!editable || submissionInFlight.current) return;
    const target = configuredDraftLines.find(line => line.key === key);
    if (!target) return;
    if (!configuredEditBaselines.current.has(key)) configuredEditBaselines.current.set(key, configuredLineEditingFingerprint(target));
    const result = await catalogue.refetch();
    if (!result.isSuccess || !result.data) {
      setNotice("The current Configuration could not be loaded. Your saved price is preserved. Retry Refresh price.");
      return;
    }
    setConfiguredLines(current => current.map(line => {
      if (line.key !== key || line.mainLineId !== target.mainLineId || line.modeTier !== target.modeTier ||
        line.quantity !== target.quantity || JSON.stringify(line.dimensions) !== JSON.stringify(target.dimensions)) return line;
      const refreshed = buildConfiguredLines(result.data, rooms, selectedMainBasketIds, [line])[0];
      if (!refreshed || refreshed.sourceMissing) return line;
      return { ...refreshed, configurationPricingChanged: false, configurationPricingIssue: undefined, configurationPriceRefreshSource: configuredPricingSourceKey(refreshed),
        aggregatePricing: undefined, componentPricing: undefined, componentPricingState: "loading", componentPricingIssue: undefined };
    }));
    void queryClient.invalidateQueries({ queryKey: ["estimate-in-house-pricing", leadId] });
    setNotice("Price refreshed from Configuration. Review the amount and save the estimate to keep it.");
  }

  const refreshAvailableItems = async () => {
    void queryClient.invalidateQueries({ queryKey: ["estimate-in-house-pricing", leadId] });
    // Refresh server-owned capabilities too; ordinary hydration preserves dirty local edits.
    const [result] = await Promise.all([catalogue.refetch(), saved.refetch()]);
    if (result.isSuccess) await queryClient.invalidateQueries({ queryKey: estimationCatalogueKeys.recommendations });
    if (result.isSuccess && [save.error, submit.error].some((error) =>
      error instanceof ApiError && error.code === "ESTIMATE_CATALOGUE_CHANGED"
    )) {
      save.reset();
      submit.reset();
    }
  };

  const includedItemCount = selectedLines.length + selectedConfiguredLines.length;
  const componentPricingPending = selectedConfiguredLines.some(line => !configuredLineIsCustom(line) && configuredUsesComponentPricing(line) && configuredSellingPricing(line) === null);
  const measurementIssue = measureDraft ? quantityIssues(configuredLines, rooms)[0] : undefined;
  const pendingTier = selectedConfiguredLines.find(line => line.tierPending);
  const inputIssue = measurementIssue ?? (pendingTier ? "Choose a tier for " + pendingTier.mainLineName + " in " + pendingTier.roomName + "." : undefined);
  const hasInvalidInput = Boolean(inputIssue) || roundedTotal === null || invalidDimensionLines.length > 0 || invalidComponentLines.length > 0 || invalidConfiguredLines.length > 0 || changedUomConfiguredLines.length > 0;
  const hasMissingRate = incompleteConfiguredLines.length > 0;
  const totalLabel = (value: number | null) => value === null || !useSavedTotals && hasIncompleteConfiguredTotal ? "Incomplete" : money(value);
  const stalePlan = [save.error, submit.error].some(error => error instanceof ApiError && error.code === "STALE_FLOOR_PLAN");
  const estimateVersionConflict = (workingVersion.current !== undefined && saved.data?.version !== undefined && workingVersion.current !== saved.data.version) || [save.error, submit.error].some((error) =>
    error instanceof ApiError && ["ESTIMATE_VERSION_CONFLICT", "ESTIMATE_SOURCE_CONFLICT"].includes(error.code)
  );
  const draftHasInvalidInput = Boolean(inputIssue) || !isExistingRevision && roundedTotal === null ||
    [...invalidDimensionLines, ...invalidComponentLines, ...invalidConfiguredLines, ...changedUomConfiguredLines].filter(affectsItemDraft).some(line =>
      !isRetainedUnavailableLine(line) || configuredQuantityUnits(line.quantity, line.uomDecimalScale, line.included) === null);
  const saveDisabled = !editable || scopeSaving || Boolean(draftRequiredItemIssue) || bedroomSetupRequired || save.isPending || submit.isPending || draftHasInvalidInput ||
    draftComponentPricingPending || unpricedConfiguredTierLines.length > 0 || unavailableDraftLines.length > 0 || legacyIncompatibleConfiguredLines.some(affectsItemDraft) ||
    estimateVersionConflict || itemReasonRequired || Boolean(customProposal && customProposal.unitRatePaise === null && proposalRateInput?.trim()) ||
    Boolean(isExistingRevision && drawerLine && (!catalogue.isSuccess || catalogue.isFetching)) || privateDrafts && !drawerLineIdentity;
  const needsDesign = lifecycle?.workflowVersion === 2 && lifecycle.phase === "post";
  const submissionState = submissionStatus(requirements, !needsDesign ? undefined
    : saved.data?.designPlanStatus !== "approved" ? "pending"
    : lifecycle.approvedDesignScopeRevision !== lifecycle.designScopeRevision ? "changed" : undefined);
  const publicationBlocked = collaborative && Boolean(submissionState.message);
  const requestsControl = useRef<HTMLButtonElement>(null);

  const checklistRequired = auth.user?.role === "estimator_sales";
  const revisionMismatch = quotationWorkflow && revision.data && saved.data &&
    (revision.data.estimateId !== saved.data.id || revision.data.estimateVersion !== saved.data.version);
  const checklistContextReady = !scopeSaving && auth.status === "authenticated" && lead.isSuccess && !lead.isFetching &&
    saved.isSuccess && !saved.isFetching && !revisionError && !revisionMismatch &&
    (!quotationWorkflow || canPrepareFirstSubmission || revisionRequired && revision.isSuccess && Boolean(revision.data)) &&
    !saveOutcomeUnknown && !estimateVersionConflict && !navigationSaving &&
    !save.isPending && !submit.isPending && !sendToClient.isPending &&
    (!configuredMode || catalogue.isSuccess && !catalogue.isFetching);
  useLayoutEffect(() => {
    if (designerChange?.mode === "add" && drawerLine?.key) drawerLineRef.current?.focus();
  }, [designerChange?.mode, drawerLine?.key]);
  useLayoutEffect(() => {
    if (!focusAfterDrawerRemoval.current) return;
    focusAfterDrawerRemoval.current = false;
    const items = drawerItemsRef.current;
    (items?.querySelector<HTMLSelectElement>("select:not(:disabled)") ?? items)?.focus();
  }, [configuredDraftLines, lines]);
  const drawerRequirement = !designerChange ? null
    : !drawerLine && !drawerLegacyLine && !reviewSavedDraft && saved.data?.status !== "ready_for_client" ? "Select an estimate item before sending."
    : itemReasonRequired ? "Enter a reason for this item."
    : null;
  const submitAllowed = !isExistingRevision && !drawerRequirement && !historical && tab !== "configure" && draftEditable && canStartSubmission && editable &&
    !publicationBlocked && !itemReviewBlocker && !customCostingBlocker && !requiredRecommendationIssue && !bedroomSetupRequired && includedItemCount > 0 && !hasInvalidInput &&
    !componentPricingPending && !hasMissingRate && unavailableConfiguredLines.length === 0 &&
    legacyIncompatibleConfiguredLines.length === 0 && !save.isPending && !submit.isPending && !estimateVersionConflict &&
    (!(checklistRequired || designer) || checklistContextReady &&
      hasFrontendPermission(auth.authorization ?? null, "estimation.estimate.save") &&
      hasFrontendPermission(auth.authorization ?? null, "estimation.estimate.submit"));
  const sendAllowed = !isExistingRevision && !drawerIdentityMismatch && !drawerRequirement && !historical && tab !== "configure" && saved.data?.status === "ready_for_client" &&
    canPublish && !itemReviewBlocker && !customCostingBlocker && !requiredRecommendationIssue && !sendToClient.isPending && !publicationBlocked && !saved.isError &&
    (!checklistRequired || checklistContextReady &&
      hasFrontendPermission(auth.authorization ?? null, "estimation.estimate.send_client"));
  const publicationBusy = save.isPending || submit.isPending || sendToClient.isPending || salesRevisionAction.isPending ||
    existingRevisionAction.isPending || additionRevisionAction.isPending || discardAddition.isPending || privateCostingHandoff.isPending || navigationSaving;
  const publicationContextFetching = lead.isFetching || saved.isFetching ||
    revisionRequired && revision.isFetching || configuredMode && catalogue.isFetching;
  const contextBlockingReason = publicationContextFetching
    ? "Checking the latest estimate, items and publication access…"
    : !lead.data?.projectId && quotationWorkflow
      ? "This lead needs a linked project before the quotation can be submitted."
      : "Submission access could not be verified. Refresh the estimate to check your access. Your local edits are preserved.";
  const itemCorrection = (items: readonly ConfiguredLineDraft[]) => {
    const labels = [...new Set(items.map(line => `${line.mainLineName} (${line.roomName})`))];
    return labels.length ? ` Items: ${labels.slice(0, 3).join(", ")}${labels.length > 3 ? ` and ${labels.length - 3} more` : ""}.` : "";
  };
  const publicationAccessMissing = quotationWorkflow &&
    (typeof saved.data?.capabilities?.canPublishQuotation !== "boolean" ||
      designer && lifecycle?.phase === "post" && !canPublish &&
      typeof saved.data?.capabilities?.canPrepareQuotationSubmission !== "boolean");
  const commonPublicationBlocker = publicationBusy || scopeSaving ? "Wait for the current estimate action to finish."
    : saveOutcomeUnknown ? "Verify the saved estimate before submitting."
    : !estimateVersionConflict && revisionMismatch && (saved.isFetching || revision.isFetching) ? contextBlockingReason
    : estimateVersionConflict || revisionMismatch ? "Reload the latest saved estimate before submitting. Your local edits are preserved."
    : saved.isError || revisionError ? "Refresh the estimate updates before submitting. Your local edits are preserved."
    : drawerRequirement ?? inputIssue ?? itemReviewBlocker ?? customCostingBlocker ?? requiredRecommendationIssue ?? null;
  const submitBlockingReason = submitAllowed ? null : commonPublicationBlocker
    ?? (bedroomSetupRequired ? "Enter the number of bedrooms in Setup before submitting."
    : includedItemCount === 0 ? "Select and complete at least one item before submitting."
    : invalidDimensionLines.length > 0 ? "Complete and confirm the selected items' dimensions before submitting." + itemCorrection(invalidDimensionLines)
    : invalidComponentLines.length > 0 ? "Choose valid In-house components before submitting." + itemCorrection(invalidComponentLines)
    : changedUomConfiguredLines.length > 0 ? "Review the changed units and quantities in Items before submitting." + itemCorrection(changedUomConfiguredLines)
    : roundedTotal === null ? "The combined estimate total is too large. Reduce quantities or prices before submitting."
    : hasInvalidInput ? "Correct the highlighted quantities or prices before submitting." + itemCorrection(invalidConfiguredLines)
    : componentPricingPending ? "Wait for the In-house component calculation before submitting."
    : hasMissingRate ? "Enter a selling rate for every selected item before submitting." + itemCorrection(incompleteConfiguredLines)
    : unavailableConfiguredLines.length > 0 || legacyIncompatibleConfiguredLines.length > 0
      ? "Refresh available items and resolve the Configuration changes before submitting." + itemCorrection([...unavailableConfiguredLines, ...legacyIncompatibleConfiguredLines])
    : configuredMode && catalogue.isError ? "Retry the catalogue before submitting."
    : !lead.data?.projectId && quotationWorkflow ? contextBlockingReason
    : publicationBlocked ? submissionState.message
    : designer && quotationWorkflow && quotationApprovalState === "initial_current" && currentQuotationIsApproved(saved.data) && !hasUnsavedChanges
      ? "Your initial approval is current. There are no quotation changes to submit for Client review."
    : (checklistRequired || designer) && (!hasFrontendPermission(auth.authorization ?? null, "estimation.estimate.save") ||
      !hasFrontendPermission(auth.authorization ?? null, "estimation.estimate.submit"))
      ? "Your current access does not allow estimate submission."
    : !checklistContextReady && (checklistRequired || designer) ? contextBlockingReason
    : !canStartSubmission && salesRevision && canPrepareSubmission ? "Update the requested item before submitting."
    : !canStartSubmission ? publicationAccessMissing
      ? "Submission access could not be verified. Refresh the estimate to check your access. Your local edits are preserved."
      : "This estimate cannot be submitted with your current access and workflow state. Refresh the estimate to check for updates."
    : "This estimate is not currently available for submission.");
  const sendBlockingReason = sendAllowed ? null : commonPublicationBlocker
    ?? (publicationBlocked ? submissionState.message
    : checklistRequired && !checklistContextReady ? contextBlockingReason
    : checklistRequired && !hasFrontendPermission(auth.authorization ?? null, "estimation.estimate.send_client")
      ? "Your current access does not allow sending this estimate to the Client."
    : "This estimate is not ready to send. Refresh the estimate to check its current state.");
  const hideSalesRefreshFeedback = checklistRequired && publicationFeedback?.message == null &&
    !publicationBusy && !saveOutcomeUnknown && !estimateVersionConflict && !revisionMismatch &&
    (saved.isError || revisionError);
  const feedbackReason = hideSalesRefreshFeedback ? null : publicationFeedback?.message ?? ((publicationFeedback?.action ?? (saved.data?.status === "ready_for_client" ? "send" : "submit")) === "send" ? sendBlockingReason : submitBlockingReason);
  const showPublicationFeedback = (action: PublicationAction, message?: string) => {
    setPublicationFeedback(current => ({ action, message, attempt: (current?.attempt ?? 0) + 1 }));
  };
  useLayoutEffect(() => {
    if (publicationFeedback && feedbackReason) publicationFeedbackRef.current?.focus();
  }, [publicationFeedback]);
  const submissionEffect = pendingPublication?.action === "send"
    ? quotationWorkflow && lifecycle?.phase === "pre"
      ? "Confirming approves this quotation as Sales and sends it to the client for approval. Email delivery status is shown after submission."
      : "Confirming sends this quotation to the client for approval. Email delivery status is shown after submission."
    : quotationWorkflow
      ? lifecycle?.phase === "pre" || canPrepareFirstSubmission
        ? "Confirming saves your current draft, approves it as Sales, and sends the quotation to the client for approval. Email delivery status is shown after submission."
        : "Confirming saves your current draft and sends the revised quotation to the client for approval. Email delivery status is shown after submission."
      : totals.total !== null && totals.total > 1_500_000
        ? "Confirming saves your current draft and submits it for internal approval. A design manager must assign a designer before it can be sent to the client."
        : "Confirming saves your current draft and sends the estimate to the client for approval. Email delivery status is shown after submission.";
  const publicationContext = JSON.stringify([
    actorId, auth.reviewSession?.id, auth.user?.role, leadId, lead.data?.projectId, estimateId,
    saved.data?.version, workingVersion.current, saved.data?.status, lifecycle?.phase, canPublish, canPrepareSubmission,
    quotationWorkflow ? revision.data : null, localFingerprint, designerChange?.mode, revisionReason, drawerLineKey,
    configuredLines.map(line => [line.key, configuredLineEditingFingerprint(line), line.itemVersion, line.revisionVersion]).sort()
  ]);
  useEffect(() => {
    if (pendingPublication && !publicationInFlight.current &&
      (pendingPublication.context !== publicationContext ||
        !(pendingPublication.action === "submit" ? submitAllowed : sendAllowed))) {
      showPublicationFeedback(pendingPublication.action, "The estimate or your access changed. Review the latest details and submit again.");
      if (publicationFeedbackRef.current) publicationTriggerRef.current = publicationFeedbackRef.current;
      setPendingPublication(null);
    }
  }, [pendingPublication, publicationContext, submitAllowed, sendAllowed]);
  const executePublication = (action: PublicationAction) => {
    if (publicationInFlight.current) return;
    if (!(action === "submit" ? submitAllowed : sendAllowed)) { showPublicationFeedback(action); return; }
    setPublicationFeedback(null);
    publicationInFlight.current = true;
    const onSettled = () => {
      publicationInFlight.current = false;
      setPendingPublication(null);
    };
    if (action === "submit") submit.mutate(undefined, { onSettled });
    else sendToClient.mutate(undefined, { onSettled });
  };
  const requestPublication = (action: PublicationAction, trigger: HTMLElement) => {
    if (publicationInFlight.current) { showPublicationFeedback(action); return; }
    if (!(action === "submit" ? submitAllowed : sendAllowed)) { showPublicationFeedback(action); return; }
    setPublicationFeedback(null);
    if (!checklistRequired) { executePublication(action); return; }
    if (pendingPublication) return;
    publicationTriggerRef.current = trigger;
    setPendingPublication({ action, context: publicationContext });
  };
  const confirmPublication = () => {
    if (!pendingPublication || publicationInFlight.current) return;
    if (pendingPublication.context !== publicationContext ||
      !(pendingPublication.action === "submit" ? submitAllowed : sendAllowed)) {
      showPublicationFeedback(pendingPublication.action, "The estimate or your access changed. Review the latest details and submit again.");
      if (publicationFeedbackRef.current) publicationTriggerRef.current = publicationFeedbackRef.current;
      setPendingPublication(null);
      return;
    }
    executePublication(pendingPublication.action);
  };

  const saveBeforeNavigation = async (): Promise<boolean> => {
    if (isExistingRevision && !privateDrafts || navigationSaveInFlight.current || saveDisabled) return false;
    navigationSaveInFlight.current = true;
    setNavigationSaving(true);
    try { await save.mutateAsync(); return true; }
    catch { return false; }
    finally { navigationSaveInFlight.current = false; setNavigationSaving(false); }
  };
  const resolveDrawerClose = (leave: boolean) => {
    const resolve = closeDecisionRef.current;
    closeDecisionRef.current = null;
    setConfirmDrawerClose(false);
    resolve?.(leave);
  };
  useLayoutEffect(() => {
    if (!onExitGuardChange) return;
    onExitGuardChange(async () => {
      if (publicationBusy || publicationInFlight.current || pendingPublication || closeDecisionRef.current) return false;
      if (!hasUnsavedChanges && !saveOutcomeUnknown) return true;
      return new Promise<boolean>(resolve => {
        closeDecisionRef.current = resolve;
        setConfirmDrawerClose(true);
      });
    });
  }, [onExitGuardChange, publicationBusy, pendingPublication, hasUnsavedChanges, saveOutcomeUnknown]);
  useLayoutEffect(() => () => {
    onExitGuardChange?.(null);
    closeDecisionRef.current?.(false);
    closeDecisionRef.current = null;
  }, [onExitGuardChange]);
  const drawerCloseDialog = confirmDrawerClose ? <Dialog role="alertdialog" title="Unsaved estimate changes"
      description={isExistingRevision && !privateDrafts ? "Closing will discard this unsubmitted edit." : "Save your draft before closing or discard these changes."}
      busy={navigationSaving} onClose={() => resolveDrawerClose(false)}>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className="button button--secondary" disabled={navigationSaving} onClick={() => resolveDrawerClose(false)}>Keep editing</button>
        <button type="button" className="button button--secondary" disabled={navigationSaving} onClick={() => resolveDrawerClose(true)}>Discard changes</button>
        {!isExistingRevision || privateDrafts ? <button type="button" className="button button--primary" disabled={saveDisabled || navigationSaving || !lead.isSuccess || !saved.isSuccess} onClick={async () => {
          if (await saveBeforeNavigation()) resolveDrawerClose(true);
          else resolveDrawerClose(false);
        }}>{navigationSaving ? "Saving…" : "Save and close"}</button> : null}
      </div>
    </Dialog> : null;
  if (drawerIdentityMismatch) return <>
    <EstimateNavigationGuard dirty={hasUnsavedChanges || saveOutcomeUnknown} busy={publicationBusy} saveDisabled onSave={async () => false} />
    <AsyncState state="error" message="The estimate no longer matches this project. Close the panel and reopen it from the project." />
    {drawerCloseDialog}
  </>;
  if (!reviewingSavedDraft && (resumeMismatch || resumeVerified && !saveOutcomeUnknown && saved.data?.version !== resumeVersion.current)) return <AsyncState state="error" message="The saved draft changed. Go back to change options to review the latest draft." />;
  if (resumeChecking && !saved.isError) return <AsyncState state="loading" message="Checking saved draft…" />;
  if (privateRestoreIssue) return <div>
    <AsyncState state="error" message={privateRestoreIssue} />
    <Button variant="secondary" onClick={() => void catalogue.refetch()}>Refresh available items</Button>
  </div>;
  if (privateDraftResume && !restoredPrivateDraft.current && !saved.isError) return <AsyncState state="loading" message="Loading your private draft…" />;
  if (lead.isPending || saved.isPending) return <AsyncState state="loading" message="Loading estimate…" />;
  if (lead.isError) return <>
    <EstimateNavigationGuard dirty={hasUnsavedChanges || saveOutcomeUnknown} busy={save.isPending || submit.isPending || navigationSaving} saveDisabled onSave={async () => false} />
    <AsyncState state="error" message="We couldn't load this lead. Any unsaved estimate changes are preserved until you leave." actionLabel="Try again" onAction={() => void lead.refetch()} />
    {drawerCloseDialog}
  </>;
  if (saved.isError && saved.data === undefined) return <>
    <EstimateNavigationGuard dirty={hasUnsavedChanges || saveOutcomeUnknown} busy={save.isPending || submit.isPending || navigationSaving} saveDisabled onSave={async () => false} />
    <AsyncState state="error" message="We couldn't load the saved estimate. Retry before making changes." actionLabel="Retry estimate" onAction={() => void saved.refetch()} />
    {drawerCloseDialog}
  </>;
  if (lead.data.stage === "lost") return <AsyncState state="error" message="This estimate is locked. Reopen the Lost lead to continue." />;
  if (openingSavedSalesItems) return <AsyncState state="loading" message="Loading estimate…" />;
  const leadItem = lead.data;
  const basketSearchTerm = basketSearch.trim().toLowerCase();
  const visibleBaskets = catalogue.data?.items.filter((basket) => basket.name.toLowerCase().includes(basketSearchTerm)) ?? [];
  const roomControlsDisabled = !editable || Boolean(salesRevision || claudeReview) || save.isPending || submit.isPending;
  const basketSelectionDisabled = roomControlsDisabled || catalogue.isError || !catalogue.data;
  const roomDefinitions = getEstimateRoomDefinitions(effectivePropertyType, bedroomCount);
  const displayedRoomDefinitions = mergeSelectedRoomDefinitions(roomDefinitions, rooms);
  const roomSelectOptions = displayedRoomDefinitions.map((definition) => ({ id: definition.typeId, label: definition.label, group: definition.group, icon: getRoomIcon(definition.typeId) }));
  const hasRetainedRooms = displayedRoomDefinitions.some((definition) => definition.group === "Previously selected");
  const roomIcons = Object.fromEntries(rooms.map((room) => [room.typeId, getRoomIcon(room.typeId)]));
  const changePropertyType = (nextType: string) => {
    if (roomControlsDisabled || submissionInFlight.current) return;
    if (!requiresBedroomCount(nextType)) setBedroomCountInput("");
    setPropertyType(nextType);
  };
  const clearBasketSearch = () => {
    setBasketSearch("");
    basketSearchRef.current?.focus();
  };

  const selectedRoomTypeIds = Array.from(new Set(rooms.map((room) => room.typeId)));
  const handleRoomsChange = (nextTypeIds: string[]) => {
    if (roomControlsDisabled || submissionInFlight.current) return;
    const nextSet = new Set(nextTypeIds);
    const currentSet = new Set(selectedRoomTypeIds);
    const added = nextTypeIds.filter((typeId) => !currentSet.has(typeId));
    const removed = selectedRoomTypeIds.filter((typeId) => !nextSet.has(typeId));
    if (!added.length && !removed.length) return;
    const removedRoomIds = new Set(rooms.filter((room) => removed.includes(room.typeId)).map((room) => room.id));
    const removedRoomNames = new Set(rooms.filter((room) => removedRoomIds.has(room.id)).map((room) => room.label));
    if (removedRoomIds.size) {
      setBrowsedRecommendationBasketsByRoom(current => Object.fromEntries(
        Object.entries(current).filter(([roomId]) => !removedRoomIds.has(roomId))));
      setConfiguredLines((current) => current.filter((line) => !removedRoomIds.has(line.roomId)));
      setLines((current) => current.filter((line) => isFurnitureVisitFeeLine(line) || !removedRoomNames.has(line.roomName)));
    }
    setRooms((current) => {
      const remaining = current.filter((room) => !removed.includes(room.typeId));
      const additions = roomDefinitions.filter((definition) => added.includes(definition.typeId)).map((definition) => ({
        id: `${definition.typeId}-${crypto.randomUUID()}`, typeId: definition.typeId, label: definition.label,
        icon: "", sqft: definition.sqft, length: null, width: null
      }));
      return [...remaining, ...additions];
    });
  };
  const removeRoom = (id: string) => {
    if (roomControlsDisabled || submissionInFlight.current) return;
    setBrowsedRecommendationBasketsByRoom(current => Object.fromEntries(Object.entries(current).filter(([roomId]) => roomId !== id)));
    const roomName = rooms.find((room) => room.id === id)?.label;
    setRooms((current) => current.filter((room) => room.id !== id));
    setConfiguredLines((current) => current.filter((line) => line.roomId !== id));
    if (roomName) setLines((current) => current.filter((line) => isFurnitureVisitFeeLine(line) || line.roomName !== roomName));
    if (activeRoomId === id) setActiveRoomId(rooms.find((room) => room.id !== id)?.id ?? "");
  };
  const updateRoom = (id: string, change: Partial<RoomDraft>) => {
    if (roomControlsDisabled || submissionInFlight.current) return;
    setRooms((current) => current.map((room) => {
      if (room.id !== id) return room;
      const next = { ...room, ...change };
      const floor = roomGeometry(next).floor;
      next.sqft = floor ?? roomDefinitions.find(definition => definition.typeId === room.typeId)?.sqft ?? 0;
      return next;
    }));
  };
  const canRemoveConfiguredLines = (keys: ReadonlySet<string>) => {
    const sources = estimatorRequiredRemovalSources(configuredLines, removalRecommendationViews, keys);
    if (!sources.length) return true;
    setNotice(`Required by ${sources.join(", ")}. Remove the source item first.`);
    return false;
  };
  const reconsiderProbableItems = (roomIds: readonly string[]) => {
    const changedRooms = new Set(roomIds);
    if (!changedRooms.size) return;
    // A user scope change starts a new choice context. Refetches, saves and automatic additions do not.
    setRecommendationSelectionByRoom(current => {
      const next = { ...current };
      for (const roomId of changedRooms) next[roomId] = (next[roomId] ?? 0) + 1;
      return next;
    });
    setRecommendationPopupByRoom(current => Object.fromEntries(Object.entries(current)
      .filter(([roomId, open]) => !changedRooms.has(roomId) || open)));
  };
  const toggleMainBasket = (id: string, confirmed = false) => {
    if (basketSelectionDisabled || submissionInFlight.current) return;
    if (selectedMainBasketIds.has(id) && !canRemoveConfiguredLines(new Set(configuredLines.filter(line => line.mainBasketId === id && line.included).map(line => line.key)))) return;
    if (!confirmed && selectedMainBasketIds.has(id) && configuredLines.some(line => line.mainBasketId === id && line.included)) {
      setPendingRemoval({ kind: "basket", mainBasketId: id, label: catalogue.data?.items.find(basket => basket.id === id)?.name ?? "Main Basket" });
      return;
    }
    itemAddedBasketIds.current.delete(id);
    recommendationAddedBasketIds.current.delete(id);
    if (selectedMainBasketIds.has(id)) {
      reconsiderProbableItems(configuredLines.filter(line => line.mainBasketId === id && line.included).map(line => line.roomId));
      setConfiguredLines((prior) => deselectConfiguredRecommendationSources(prior,
        new Set(prior.filter((line) => line.mainBasketId === id && line.included).map((line) => line.key))));
    }
    setRecommendationOnlyBasketIds(current => { const next = new Set(current); next.delete(id); return next; });
    setBrowsedRecommendationBasketsByRoom(current => Object.fromEntries(Object.entries(current)
      .map(([roomId, ids]) => [roomId, new Set([...ids].filter(basketId => basketId !== id))])));
    setSelectedMainBasketIds((current) => {
      const next = new Set(current);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
    setMainBasketClassifications((current) => {
      if (current.has(id)) return current;
      const next = new Map(current);
      next.set(id, "standard");
      return next;
    });
  };
  const clearMainBaskets = (confirmed = false) => {
    if (basketSelectionDisabled || submissionInFlight.current || !selectedMainBasketIds.size) return;
    if (!confirmed && configuredLines.some(line => selectedMainBasketIds.has(line.mainBasketId) && line.included)) {
      setPendingRemoval({ kind: "all", label: "all selected Main Baskets" });
      return;
    }
    itemAddedBasketIds.current.clear();
    recommendationAddedBasketIds.current.clear();
    reconsiderProbableItems(configuredLines.filter(line => selectedMainBasketIds.has(line.mainBasketId) && line.included).map(line => line.roomId));
    setConfiguredLines((prior) => deselectConfiguredRecommendationSources(prior,
      new Set(prior.filter((line) => selectedMainBasketIds.has(line.mainBasketId) && line.included).map((line) => line.key))));
    setSelectedMainBasketIds(new Set());
    setRecommendationOnlyBasketIds(new Set());
    setBrowsedRecommendationBasketsByRoom({});
  };
  const buildLines = (selection: RoomDraft[] = rooms) => {
    if (!catalogue.data || catalogue.isError || roomControlsDisabled || bedroomSetupRequired || submissionInFlight.current || !selection.length || !selectedMainBasketIds.size) return;
    setCatalogueRequested(true);
    setConfiguredLines((previous) => buildConfiguredLines(catalogue.data, selection, selectedMainBasketIds, previous));
    setActiveRoomId(current => selection.some(room => room.id === current) ? current : selection[0]?.id ?? "");
    // Continue explicitly accepts the selected Setup scope for normal browsing.
    itemAddedBasketIds.current.clear();
    recommendationAddedBasketIds.current.clear();
    setRecommendationOnlyBasketIds(new Set());
    setBrowsedRecommendationBasketsByRoom({});
    setTab("builder");
  };
  const stageReviewedItems = (items: ConfiguredLineDraft[]) => {
    const keys = new Set(items.map(item => item.key));
    const baskets = new Set(items.map(item => item.mainBasketId));
    reconsiderProbableItems([...new Set(items.map(item => item.roomId))]);
    for (const basket of baskets) if (!selectedMainBasketIds.has(basket)) itemAddedBasketIds.current.add(basket);
    setSelectedMainBasketIds(previous => new Set([...previous, ...baskets]));
    setMainBasketClassifications(previous => {
      const next = new Map(previous);
      for (const id of baskets) if (!next.has(id)) next.set(id, "standard");
      return next;
    });
    setConfiguredLines(previous => [...previous.filter(line => !keys.has(line.key)), ...items]);
    setActiveRoomId(items[0]!.roomId);
    setReviewTarget({ roomId: items[0]!.roomId, mainLineId: items[0]!.mainLineId });
  };
  const canImportPlan = measureDraft && !returnTo && leadItem.ownerId === actorId &&
    leadItem.stage === "estimate_in_progress" && !lead.isFetching && resumeFresh &&
    hasFrontendPermission(auth.authorization ?? null, "estimation.estimate.save") &&
    hasFrontendPermission(auth.authorization ?? null, "estimation.lead_floor_plan.read") &&
    hasFrontendPermission(auth.authorization ?? null, "estimation.lead_floor_plan.manage");
  const reviewStoredPlan = canImportPlan && (requestedPlanDate !== undefined ||
    (!saved.data?.rooms.length && !saved.data?.lineItems.length && !rooms.length && !configuredLines.length));
  const planCatalogue = catalogue.data && !catalogue.isError
    ? { catalogue: catalogue.data, lines: configuredLines, baskets: selectedMainBasketIds } : undefined;
  const applyPlanMeasurements = (changes: PlanRoomChange[]) => {
    if (!measureDraft || roomControlsDisabled || submissionInFlight.current || estimateVersionConflict ||
        saved.isFetching || catalogue.isFetching) return false;
    const next = [...rooms];
    const additions: ConfiguredLineDraft[] = [];
    const importedRooms: string[] = [];
    const includePlanLine = (line: ConfiguredLineDraft) => {
      if (pendingAddedLineKeys.current.has(line.key) || pendingRecommendedLineKeys.current.has(line.key) ||
        additions.some(item => item.key === line.key)) return false;
      additions.push({ ...line, classification: mainBasketClassifications.get(line.mainBasketId) ?? "standard" });
      return true;
    };
    let firstPendingRoom: string | undefined;
    let detected = 0;
    for (const { id, typeId, length, width, height, itemIds, furniture } of changes) {
      const index = next.findIndex(room => room.id === id);
      const definition = [...roomDefinitions, ...separatePlanRooms].find(item => item.typeId === typeId) ?? planBathroomDefinition(typeId);
      const room = id ? next[index] : definition && {
        id: typeId + "-" + crypto.randomUUID(), typeId, label: definition.label, icon: ""
      };
      if (!room || room.typeId !== typeId || (!id && next.some(item => item.typeId === typeId))) return false;
      const measured = { ...room, length, width, ...(height !== undefined ? { height } : {}) };
      const { floor, error } = roomGeometry(measured);
      if (error || floor == null) return false;
      importedRooms.push(room.id);
      const updated: RoomDraft = { ...measured, sqft: floor };
      if (furniture?.length) {
        if (!planDate) return false;
        const { priced, pending } = matchRoomFurniture(updated, updated.planFurniture, planDate, furniture, configuredLines, planCatalogue);
        detected += furniture.reduce((sum, item) => sum + item.quantity, 0);
        if (pending) {
          updated.planFurniture = pending;
          firstPendingRoom ??= room.id;
        } else delete updated.planFurniture;
        if (!priced.every(includePlanLine)) return false;
      }
      next[index < 0 ? next.length : index] = updated;
      if (!itemIds?.length) continue;
      if (!planCatalogue) return false;
      // Rebuild against final room IDs and current catalogue before changing any state.
      const choices = planItemChoices(planCatalogue, measured, itemIds).flatMap(group => group.options);
      for (const itemId of itemIds) {
        const line = choices.find(option => option.mainLineId === itemId);
        if (!line || !includePlanLine(line)) return false;
      }
    }
    if (changes.length) setRooms(next);
    setCatalogueRequested(true);
    const reviewItem = additions[0] ?? configuredLines.find(line => line.included && changes.some(change => change.id === line.roomId));
    if (additions.length) stageReviewedItems(additions);
    else if (reviewItem) {
      setActiveRoomId(reviewItem.roomId);
      setReviewTarget({ roomId: reviewItem.roomId, mainLineId: reviewItem.mainLineId });
    } else if (importedRooms.length) setActiveRoomId(importedRooms[0]!);
    if (firstPendingRoom) {
      setActiveRoomId(firstPendingRoom);
      setReviewTarget(undefined);
    }
    // Keep the quantity editor in front. Optional items remain available in
    // the toolbar, and required work still goes through normal resolution.
    if (importedRooms.length) {
      setRecommendationPopupByRoom(current => {
        const next = { ...current };
        for (const id of importedRooms) next[id] = false;
        return next;
      });
    }
    if (!next.length || bedroomSetupRequired) {
      setTab("configure");
      setNotice("Complete the room setup to review item quantities.");
      return true;
    }
    setTab("builder");
    setNotice(detected ? `${detected} furniture ${detected === 1 ? "piece" : "pieces"} detected. Review quantities in each room before saving.`
      : additions.length ? `${additions.length} floor plan ${additions.length === 1 ? "item" : "items"} added. Review quantities and tiers before saving.`
      : changes.length ? "Floor plan measurements applied. Review linked quantities or use Add items." : "");
    requestAnimationFrame(() => {
      if (!measurementsRef.current) return;
      measurementsRef.current.open = !changes.length;
      if (!changes.length) measurementsRef.current.querySelector("summary")?.focus();
      else if (firstPendingRoom) workspaceRef.current?.querySelector<HTMLInputElement>(".plan-furniture input")?.focus();
      else if (!reviewItem) workspaceRef.current?.querySelector<HTMLInputElement>(".configured-estimate-builder__search input")?.focus();
    });
    return true;
  };
  const updateLine = (id: string, change: Partial<LineDraft>) => {
    if (!editable || submissionInFlight.current) return;
    if (change.rate !== undefined || salesRevision && (change.included !== undefined || !lines.some(line => line.id === id && line.persistedId === salesRevision.lineId))) return;
    if (isExistingRevision) {
      if (drawerLegacyLine?.id !== id) return;
      if (!legacyEditBaselines.current.has(id)) legacyEditBaselines.current.set(id, drawerLegacyLine);
    }
    setLines((current) => current.map((line) => line.id === id ? { ...line, ...change } : line));
  };
  // An excluded suggestion can be selected again as an independent catalogue item.
  // Drop only its inherited quantity link, preserving explicit edits by Sales.
  const includeIndependently = (line: ConfiguredLineDraft): ConfiguredLineDraft => {
    const independent = { ...line, included: true, recommendationSourceMainLineIds: [] };
    return measureDraft && line.quantityBasis === "parent"
      ? reconnectRecommendationQuantity(independent, []) : independent;
  };
  const updateConfiguredLine = (key: string, change: Partial<ConfiguredLineDraft>, availableLine?: ConfiguredLineDraft) => {
    if (!editable || submissionInFlight.current || isExistingRevision && drawerLine?.key !== key) return;
    const line = configuredLines.find((item) => item.key === key) ?? availableLine;
    if ((measureDraft || line?.quantityBasis) && !change.quantityBasis &&
        (change.quantity !== undefined || line?.dimensionsMandatory && change.dimensions !== undefined)) {
      change = { ...change, quantityBasis: "manual", quantityParentId: undefined };
    }
    if (change.quantityBasis && change.quantityBasis !== "parent") change = { ...change, quantityParentId: undefined };
    const editsProposedRate = change.rateInput !== undefined && key === revisionCustomLine?.key;
    if (change.rateInput !== undefined && !editsProposedRate || change.rateSource === "manual") return;
    if (change.included === false && !canRemoveConfiguredLines(new Set([key]))) return;
    if (salesRevision && (change.included !== undefined || line?.persistedId !== salesRevision.lineId)) return;
    if (isExistingRevision && change.customizationType !== undefined && !canConvertExistingItem) return;
    if (change.customizationType !== undefined && (!line?.included || line.itemType !== "main_line" ||
      line.sourceMissing || line.roomMismatch || !catalogue.data || catalogue.isError || catalogue.isFetching || saved.isFetching)) return;
    if (line && !line.roomMismatch && isRetainedUnavailableLine(line) && change.included === false) {
      if (line.included) reconsiderProbableItems([line.roomId]);
      setConfiguredLines(current => deselectConfiguredRecommendationSources(current, new Set([key]))
        .filter(entry => entry.key !== key));
      return;
    }
    if (line?.roomMismatch || line?.sourceMissing && line.persistedId && change.included === false) {
      if (change.included !== false) return;
      const original = saved.data?.lineItems.find((entry): entry is ConfiguredEstimateLine =>
        entry.source === "configuration" && entry.id === line.persistedId && entry.mainLineId === line.mainLineId && entry.roomId === line.roomId);
      if (line.persistedId && !original) return;
      if (line.included) reconsiderProbableItems([line.roomId]);
      setConfiguredLines(current => {
        const removed = deselectConfiguredRecommendationSources(current, new Set([key]));
        return original ? removed.map(entry => entry.key === key
          ? { ...restoreConfiguredLine(original), roomMismatch: line.roomMismatch, sourceMissing: line.sourceMissing, included: false, recommendationSourceMainLineIds: [] }
          : entry) : removed.filter(entry => entry.key !== key);
      });
      return;
    }
    if (change.included === true && (!line || !configuredLineCanInclude(line))) return;
    if (line?.sourceMissing && (change.quantity !== undefined || change.dimensions !== undefined)) return;
    if (change.modeTier !== undefined && (!line || !line.included && !line.persistedId || line.sourceMissing || !catalogue.data ||
      catalogue.isError || catalogue.isFetching || saved.isFetching ||
      configuredTierSelectionUnavailableReason(line, change.modeTier))) {
      setNotice("This tier is unavailable for this item. Refresh available items before changing its tier.");
      return;
    }
    if (line && (!pricingModeEditable || line.sourceMissing) && updateConfiguredLinePricing(line, change,
      mainBasketClassifications.get(line.mainBasketId) ?? "standard").pricingMode !== line.pricingMode) {
      setNotice("Pricing mode cannot be changed at this estimate stage. Refresh to check your access.");
      return;
    }
    if (line && !configuredEditBaselines.current.has(key)) {
      const editingLine = isExistingRevision ? configuredDraftLines.find(item => item.key === key) ?? line : line;
      configuredEditBaselines.current.set(key, configuredLineEditingFingerprint(editingLine));
    }
    if (isExistingRevision) existingRevisionAction.reset();
    if (line && change.included !== undefined && change.included !== line.included) reconsiderProbableItems([line.roomId]);
    setConfiguredLines((current) => {
      const existing = current.find(item => item.key === key);
      if (availableLine && existing && (existing.sourceMissing || existing.mainBasketId !== availableLine.mainBasketId ||
        existing.subBasketId !== availableLine.subBasketId || existing.itemType !== availableLine.itemType)) return current;
      const materialized = !existing && availableLine ? [...current, availableLine] : current;
      const updated = materialized.map((item): ConfiguredLineDraft => {
        if (item.key !== key) return item;
        const next = updateConfiguredLinePricing(item, change, mainBasketClassifications.get(item.mainBasketId) ?? "standard");
        if (editsProposedRate) return {
          ...next, rateInput: change.rateInput ?? "", rateSource: "configuration",
          customCostApproval: undefined, savedCustomAmountPaise: undefined, savedPmcAmountPaise: undefined, pmcMarginSnapshot: undefined
        };
        return {
          ...(change.included && !item.included ? includeIndependently(next) : next),
          // Previously entered proposal rates can follow quantity edits on the same basis.
          ...(key === revisionCustomLine?.key && item.rateSource !== "designer_approved" && configuredLineIsCustom(next) &&
            next.pricingMode === item.pricingMode && next.modeTier === item.modeTier
            ? { rateInput: change.rateInput ?? item.rateInput } : {}),
          ...(change.included === false && item.included
            ? { recommendationSourceMainLineIds: [] } : {}),
          ...((change.quantity !== undefined && !item.dimensionsMandatory || change.dimensionsNeedReview === false) ? { uomNeedsQuantityReview: false, previousUomName: undefined } : {}),
          ...(change.included === true && !item.included && item.classification === undefined
            ? { classification: mainBasketClassifications.get(item.mainBasketId) ?? "standard" } : {})
        };
      });
      return change.included === false ? deselectConfiguredRecommendationSources(updated, new Set([key])) : updated;
    });
  };
  const getTierComparison = (scope: ConfiguredTierGroupScope, group: readonly ConfiguredLineDraft[]) => {
    if (!group.length || catalogue.isError || catalogue.isFetching || saved.isFetching || group.some(line => line.itemType === "temporary" || line.tierPending || line.sourceMissing ||
      configuredQuantityUnits(line.quantity, line.uomDecimalScale, true) === null || configuredDimensionsIssue(line) ||
      !Number.isSafeInteger(line.itemVersion ?? line.sourceItemVersion) || !Number.isSafeInteger(line.revisionVersion ?? line.sourceRevisionVersion))) return undefined;
    const stored = new Map(saved.data?.lineItems.filter((line): line is ConfiguredEstimateLine => line.source === "configuration")
      .map(line => [line.id, line]) ?? []);
    const input: EstimateTierComparisonInput = { ...scope, expectedVersion: workingVersion.current,
      lines: group.map(line => ({ mainLineId: line.mainLineId, ...(line.persistedId ? { lineItemId: line.persistedId } : {}),
        revisionId: line.revisionId, itemVersion: (line.itemVersion ?? line.sourceItemVersion)!, revisionVersion: (line.revisionVersion ?? line.sourceRevisionVersion)!,
        uomId: line.uomId, quantity: line.quantity, pricingMode: line.pricingMode ?? "sub_vendor", modeTier: line.modeTier ?? "signature",
        ...(!configuredInHouseGoverned(line) ? { selectedInHouseComponentIds: line.selectedInHouseComponentIds } : {}), rateSource: line.rateSource,
        ...(line.itemType === "main_line" ? { customizationType: line.customizationType ?? "standard" } : {}),
        ...(line.customCostApproval ? { customCostApproval: line.customCostApproval } : {}),
        ...(line.dimensions ? { dimensions: line.dimensions } : {}),
        ...(line.dimensionsMandatory && line.dimensionRule ? { expectedDimensionRule: line.dimensionRule } : {}),
        ...(line.rateSource === "manual" || line.rateSource === undefined ? { manualRateChanged: !line.persistedId ||
          parseSellingRate(line.rateInput).paise !== (stored.get(line.persistedId)?.ratePaise ?? null) } : {})
      })) };
    return { target: { kind: "lead" as const, id: leadId }, input };
  };
  const updateAvailableLine = (roomId: string, target: RecommendedLineTarget, change: Partial<ConfiguredLineDraft>) => {
    if (!browseSalesCatalogue || !editable || submissionInFlight.current || !catalogue.data || catalogue.isError ||
      catalogue.isFetching || saved.isFetching || roomId !== activeRoomId) return;
    const room = rooms.find(room => room.id === roomId);
    if (!room) return;
    const fresh = createConfiguredLine(catalogue.data, room, target);
    if (!fresh) return;
    const existing = configuredLines.find(line => line.key === fresh.key);
    if (!isEstimationLinePriceVisible(existing ?? fresh)) return;
    if (existing && (existing.sourceMissing || existing.mainBasketId !== target.basketId ||
      existing.subBasketId !== target.subBasketId || existing.itemType !== fresh.itemType)) return;
    const preview = planPreviews.find(row => row.line.key === fresh.key && row.target.basketId === target.basketId &&
      row.target.subBasketId === target.subBasketId && row.line.revisionId === fresh.revisionId);
    if (!selectedMainBasketIds.has(target.basketId)) {
      if (!preview || existing || roomControlsDisabled || estimateVersionConflict ||
          (change.included !== true && change.quantity === undefined && change.dimensions === undefined)) return;
      // Only an explicit selection or edit enters a basket. Reading a list of mapped options is side-effect free.
      setSelectedMainBasketIds(current => new Set(current).add(target.basketId));
      setMainBasketClassifications(current => new Map(current).set(target.basketId, "standard"));
    }
    updateConfiguredLine(fresh.key, change, preview?.line ?? fresh);
  };
  const addConfiguredLine = (target: RecommendedLineTarget, roomId = activeRoomId) => {
    if (!editable || submissionInFlight.current || !catalogue.data || catalogue.isError || catalogue.isFetching) return false;
    const room = rooms.find(room => room.id === roomId);
    if (!room) return false;
    const fresh = createConfiguredLine(catalogue.data, room, target);
    if (!fresh) return false;
    const savedTarget = configuredLines.find(line => line.key === fresh.key);
    if (savedTarget?.included || pendingAddedLineKeys.current.has(fresh.key) || pendingRecommendedLineKeys.current.has(fresh.key)) return false;
    if (savedTarget && (savedTarget.mainBasketId !== target.basketId || savedTarget.subBasketId !== target.subBasketId || savedTarget.itemType !== fresh.itemType)) {
      setNotice("This saved item's Configuration grouping changed. Review its saved scope before adding it again.");
      return false;
    }
    const refreshedTarget = buildConfiguredLines(catalogue.data, [room], new Set([target.basketId]), [savedTarget ?? fresh])[0];
    if (!refreshedTarget || !configuredLineCanInclude(refreshedTarget)) return false;
    pendingAddedLineKeys.current.add(fresh.key);
    reconsiderProbableItems([room.id]);
    if (!selectedMainBasketIds.has(target.basketId)) itemAddedBasketIds.current.add(target.basketId);
    setSelectedMainBasketIds(current => current.has(target.basketId) ? current : new Set(current).add(target.basketId));
    setMainBasketClassifications(current => current.has(target.basketId)
      ? current : new Map(current).set(target.basketId, "standard"));
    setNotice("");
    setConfiguredLines(previous => {
      const existing = previous.find(line => line.key === fresh.key);
      if (existing?.included) return previous;
      const refreshed = buildConfiguredLines(catalogue.data!, [room], new Set([target.basketId]), [existing ?? fresh])[0];
      if (!refreshed || !configuredLineCanInclude(refreshed)) return previous;
      const mapped = planPreviews.find(row => row.line.key === fresh.key && row.line.revisionId === fresh.revisionId);
      const fromPlan = !existing && measureDraft && planDate
        ? mapped?.line ?? measuredPlanLine(refreshed, room) ?? refreshed : refreshed;
      const independent = includeIndependently(fromPlan);
      const pending = !existing && measureDraft && pendingRoomFurniture(room, planDate, previous);
      const selected = { ...(pending ? applyFurnitureQuantity(independent, pending, planDate) : independent),
        classification: refreshed.classification ?? mainBasketClassifications.get(target.basketId) ?? "standard" };
      return existing ? previous.map(line => line.key === fresh.key ? selected : line) : [...previous, selected];
    });
    return true;
  };
  const removeRecommendedLine = (target: RecommendedLineTarget) => {
    if (!editable || submissionInFlight.current) return false;
    const line = configuredLines.find(line => line.roomId === activeRoomId && line.mainLineId === target.mainLineId &&
      line.mainBasketId === target.basketId && line.subBasketId === target.subBasketId && line.included);
    if (!line || !canRemoveConfiguredLines(new Set([line.key]))) return false;
    updateConfiguredLine(line.key, { included: false });
    return true;
  };
  const selectRecommendedLine = (target: RecommendedLineTarget) => {
    if (!editable || submissionInFlight.current || !catalogue.data || catalogue.isError || catalogue.isFetching ||
      recommendationState !== "ready" || !activeRoomId || !recommendationView) return false;
    const matchingDecisions = recommendationView.decisions.filter((decision) => decision.requirement === "can" && decision.available && (
      decision.kind === "main_line"
        ? decision.target?.mainLineId === target.mainLineId && decision.target.basketId === target.basketId && decision.target.subBasketId === target.subBasketId
        : decision.children.some((child) => child.target.mainLineId === target.mainLineId && child.target.basketId === target.basketId && child.target.subBasketId === target.subBasketId)
    ));
    const sourceIds = [...new Set(matchingDecisions.flatMap((decision) => decision.reasons.map((reason) => reason.sourceId)))].filter((sourceId) =>
      sourceId !== target.mainLineId && configuredLines.some((line) =>
        line.roomId === activeRoomId && line.mainLineId === sourceId && line.included));
    if (!sourceIds.length) return false;
    const room = rooms.find(room => room.id === activeRoomId);
    if (!room) return false;
    const fresh = createConfiguredLine(catalogue.data, room, target);
    if (!fresh) return false;
    const savedTarget = configuredLines.find(line => line.key === fresh.key);
    if (savedTarget?.included || pendingRecommendedLineKeys.current.has(fresh.key) || pendingAddedLineKeys.current.has(fresh.key)) return false;
    if (savedTarget && (savedTarget.mainBasketId !== target.basketId || savedTarget.subBasketId !== target.subBasketId || savedTarget.itemType !== fresh.itemType)) {
      setNotice("This saved item's Configuration grouping changed. Review its saved scope before adding it again.");
      return false;
    }
    const refreshedTarget = buildConfiguredLines(catalogue.data, [room], new Set([target.basketId]), [savedTarget ?? fresh])[0];
    if (!refreshedTarget || !configuredLineCanInclude(refreshedTarget)) return false;
    pendingRecommendedLineKeys.current.add(fresh.key);
    setNotice("");
    if (!selectedMainBasketIds.has(target.basketId)) {
      recommendationAddedBasketIds.current.add(target.basketId);
      setRecommendationOnlyBasketIds(current => new Set(current).add(target.basketId));
    }
    setSelectedMainBasketIds(current => current.has(target.basketId) ? current : new Set(current).add(target.basketId));
    setMainBasketClassifications((current) => current.has(target.basketId)
      ? current : new Map(current).set(target.basketId, "standard"));
    setConfiguredLines(previous => {
      const existing = previous.find(line => line.key === fresh.key);
      if (existing?.included) return previous;
      const refreshed = buildConfiguredLines(catalogue.data!, [room], new Set([target.basketId]), [existing ?? fresh])[0];
      if (!refreshed || !configuredLineCanInclude(refreshed)) return previous;
      const selected = reconnectRecommendationQuantity({ ...refreshed, included: true, recommendationSourceMainLineIds: sourceIds,
        classification: refreshed.classification ?? mainBasketClassifications.get(target.basketId) ?? "standard" }, previous);
      return existing ? previous.map(line => line.key === fresh.key ? selected : line) : [...previous, selected];
    });
    return true;
  };
  const browseRecommendationBasket = (basketId: string) => {
    if (!browseSalesCatalogue || !editable || submissionInFlight.current || !activeRoomId ||
      catalogue.isFetching || catalogue.isError || !selectedMainBasketIds.has(basketId)) return false;
    setBrowsedRecommendationBasketsByRoom(current => ({ ...current,
      [activeRoomId]: new Set(current[activeRoomId]).add(basketId) }));
    return true;
  };
  const browseMainBasketIds = salesCatalogueBrowseBasketIds(selectedMainBasketIds,
    recommendationOnlyBasketIds, browsedRecommendationBasketsByRoom[activeRoomId] ?? new Set());
  const roomDisplayTotal = (roomId: string) => {
    const keys = [...selectedConfiguredLines.filter(line => line.roomId === roomId).map(line => line.key),
      ...selectedLines.filter(line => !isFurnitureVisitFeeLine(line) && line.roomName === rooms.find(room => room.id === roomId)?.label).map(line => line.id)];
    if (keys.some(key => !linePayables.has(key))) return null;
    return keys.reduce((sum, key) => sum + linePayables.get(key)!, 0);
  };
  const roomTotalLabel = (roomId: string) => {
    const amount = roomDisplayTotal(roomId);
    return amount === null ? "Incomplete" : moneyPaise(amount);
  };
  const roomTotal = (roomName: string) => {
    const amount = roomDisplayTotal(rooms.find((room) => room.label === roomName)?.id ?? "");
    return amount === null ? null : amount / 100;
  };
  const activeFurniture = measuredRoom && pendingRoomFurniture(measuredRoom, planDate, configuredLines);
  const furnitureCounts = new Map<string, number>();
  let unpricedPieces = 0;
  if (measureDraft && planDate) for (const room of rooms) {
    const pending = pendingRoomFurniture(room, planDate, configuredLines);
    const pieces = pending?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
    if (pieces) furnitureCounts.set(room.id, pieces);
    unpricedPieces += pieces;
  }
  const pricingPending = unpricedPieces > 0 && !includedItemCount;
  const additionalWork = measuredRoom
    ? unmatchedPlanWork(measuredRoom, coveredPlanWork(configuredLines, measuredRoom.id)) : [];
  const builderRooms: BuilderRoom[] = rooms.map(room => ({
    id: room.id, typeId: room.typeId, label: room.label, sqft: room.sqft,
    ...(salesMeasurements ? { length: room.length, width: room.width } : {})
  }));
  const builderSections: BuilderSection[] = estimateBuilderSections
    .filter((section) => enabledSections.has(section.id))
    .map((section) => ({ id: section.id, label: section.label, icon: scopeIcons[section.id] ?? PanelTop }));
  const builderLines: BuilderLine[] = lines.filter(line => !isFurnitureVisitFeeLine(line)).map((line) => ({
    id: line.id, catalogueId: line.catalogueId, sectionId: line.sectionId, roomName: line.roomName,
    description: catalogueRows.find((row) => row.id === line.catalogueId)?.description ?? "",
    specification: line.specification, options: line.options, unit: line.unit, rate: line.rate, quantity: line.quantity, included: line.included,
    payablePaise: linePayables.get(line.id) ?? null,
    grossRatePaise: line.persistedId ? savedGrossRates?.get(line.persistedId) : undefined
  }));
  const drawerLegacyRow = drawerLegacyLine ? builderLines.find(line => line.id === drawerLegacyLine.id) : undefined;
  const existingLegacyItems = builderLines.filter(line => line.included);
  const hasSavedEstimateItems = isExistingRevision ? savedItemInventory.length > 0
    : selectedConfiguredLines.length > 0 || existingLegacyItems.length > 0;
  const savedItemName = (line: EstimateLine) => line.source === "configuration" ? line.mainLineName
    : catalogueRows.find(row => row.id === line.catalogueId)?.description ?? line.specification ?? line.catalogueId;
  const configuredBySavedId = new Map(configuredLines.map(line => [line.persistedId, line]));
  const existingOptionLabel = (line: EstimateLine) => {
    const item = `${savedItemName(line)} · ${line.roomName}`;
    const configured = configuredBySavedId.get(line.id);
    const unavailable = line.source === "configuration" && catalogue.isFetched && (!configured || configured.sourceMissing || configured.roomMismatch);
    const status = !line.included ? " · Excluded" : unavailable ? " · Configuration unavailable" : "";
    return `${item}${saved.data?.existingItemRevisionInventory ? ` · ${savedEstimateItemType(line)}` : ""}${status}`;
  };
  const savedDrawerIds = new Set(saved.data?.lineItems.flatMap(line => line.included && line.id ? [line.id] : []));
  const savedDrawerConfigured = designerChange ? selectedConfiguredLines.filter(line => line.persistedId && savedDrawerIds.has(line.persistedId)) : [];
  const savedDrawerLegacy = designerChange ? builderLines.filter(line => line.included &&
    selectedLines.some(item => item.id === line.id && item.persistedId && savedDrawerIds.has(item.persistedId))) : [];
  const activeDrawerItem = drawerLine?.key ?? drawerLegacyLine?.id;
  const removableSavedDrawerIds = new Set(saved.data?.designerRemovableLineIds);
  const legacyDrawerId = (key: string) => {
    const matching = lines.filter(line => line.id === key);
    return matching.length === 1 ? matching[0]?.persistedId : undefined;
  };
  const unsavedDrawerConfigured = selectedConfiguredLines.filter(line =>
    addedInDrawer.current.has(line.key) && (!line.persistedId || !savedDrawerIds.has(line.persistedId)));
  const canRemoveFromDrawer = (persistedId?: string) =>
    editable && !publicationBusy && !saved.isFetching && !estimateVersionConflict &&
    (persistedId ? removableSavedDrawerIds.has(persistedId) : saved.isSuccess);
  const clearDrawerSelectionAfterRemoval = (key: string, name: string) => {
    if (activeDrawerItem === key) setDrawerLineKey("");
    focusAfterDrawerRemoval.current = true;
    setNotice(`${name} removed from the draft.`);
  };
  const canRemoveConfiguredFromDrawer = (line: ConfiguredLineDraft) => {
    if (line.persistedId ? !removableSavedDrawerIds.has(line.persistedId) : !addedInDrawer.current.has(line.key)) return false;
    if (requiredBy.has(line.key)) return false;
    // Removing this row must never cause other selected occurrences to be removed.
    const result = deselectConfiguredRecommendationSources(configuredLines, new Set([line.key]));
    return !result.some((row, index) => row.key !== line.key && !row.included && configuredLines[index]?.included);
  };
  const removeConfiguredFromDrawer = (line: ConfiguredLineDraft) => {
    if (!canRemoveFromDrawer(line.persistedId) || requiredRecommendationState !== "ready" ||
      !canRemoveConfiguredFromDrawer(line) || !canRemoveConfiguredLines(new Set([line.key]))) return;
    updateConfiguredLine(line.key, { included: false });
    addedInDrawer.current.delete(line.key);
    if (!line.persistedId) configuredEditBaselines.current.delete(line.key);
    clearDrawerSelectionAfterRemoval(line.key, line.mainLineName);
  };

  const handleBuilderLineUpdate = (id: string, change: { specification?: string; quantity?: number; included?: boolean }) => {
    if (change.specification !== undefined) {
      const line = lines.find((item) => item.id === id);
      const section = estimateBuilderSections.find((item) => item.id === line?.sectionId);
      const row = section?.rows.find((item) => item.id === line?.catalogueId);
      if (line && row) {
        updateLine(id, { specification: change.specification, rate: resolveRate({ baseRate: row.baseRate, rates: row.rates }, change.specification) });
        return;
      }
    }
    updateLine(id, change);
  };
  const editBaskets = async () => {
    if (navigationSaveInFlight.current || save.isPending || submit.isPending) return;
    if (!historical && draftEditable && hasUnsavedChanges && !await saveBeforeNavigation()) return;
    setSelectedRevisionId(null);
    setTab("configure");
  };
  const verifySaveOutcome = async () => {
    const result = await saved.refetch();
    const input = unconfirmedSave.current;
    if (result.isSuccess && result.data && input && designerDraftContextMatches(result.data, input) &&
      (input.expectedVersion === undefined || (result.data.version ?? 0) > input.expectedVersion) &&
      estimateDraftFingerprint(result.data) === estimateDraftFingerprint(input)) {
      unconfirmedSave.current = null;
      setSaveOutcomeUnknown(false);
      rememberDraftSave(result.data, leadId, input, unconfirmedLines.current);
      save.reset();
      submit.reset();
      setNotice("Estimate save confirmed. You can continue editing.");
      if (result.data.estimation) void refreshEstimateCollaboration(queryClient);
    } else {
      setNotice("The save could not be confirmed. Your edits are preserved. Review or reload the saved estimate before continuing.");
    }
  };
  const advanceWorkingVersion = (before: number, after: number) => {
    // These commands only change workflow/request metadata. Never rebase over an unrelated save.
    if (workingVersion.current === before && after === before + 1) {
      workingVersion.current = after;
      if (resumeVerified && resumeVersion.current === before) resumeVersion.current = after;
    }
    setNotice("");
  };
  const scopeConfirmed = async (before: number, { version, confirmation }: SavedScope) => {
    const key = leadKeys.estimate(leadId);
    const cached = queryClient.getQueryData<EstimateDraft | null>(key);
    // Only this acknowledged metadata write can advance the editor without replacing local item previews.
    if (cached?.id === estimateId && workingVersion.current === before && version === before + 1 &&
      (cached.version === before || cached.version === version)) {
      advanceWorkingVersion(before, version);
      if (cached.version === before) {
        queryClient.setQueryData<EstimateDraft>(key, { ...cached, version, proposalScope: confirmation, proposalPreview: undefined });
      }
    }
    await Promise.all([saved.refetch(), revisionRequired && lead.data?.projectId && revision.refetch()]);
  };
  const reloadSavedEstimate = async () => {
    const result = await saved.refetch();
    if (result.isSuccess) {
      unconfirmedSave.current = null;
      setSaveOutcomeUnknown(false);
      hasHydratedSavedEstimate.current = false;
      setHydrationRequest((current) => current + 1);
      save.reset();
      submit.reset();
      setNotice("Latest saved estimate loaded.");
    }
  };
  const requestSubBasketRemoval = (scope: { roomId: string; mainBasketId: string; subBasketId: string }) => {
    if (!editable || save.isPending || submit.isPending) return;
    const keys = new Set(configuredLines.filter(line => line.included && line.roomId === scope.roomId && line.mainBasketId === scope.mainBasketId && line.subBasketId === scope.subBasketId).map(line => line.key));
    if (!canRemoveConfiguredLines(keys)) return;
    const line = configuredLines.find(item => item.roomId === scope.roomId && item.mainBasketId === scope.mainBasketId && item.subBasketId === scope.subBasketId && item.included);
    if (line) setPendingRemoval({ kind: "sub", ...scope, label: `${line.subBasketName ?? "Sub Basket"} in ${line.roomName}` });
  };
  const confirmRemoval = () => {
    if (!pendingRemoval || !editable || save.isPending || submit.isPending) return;
    if (pendingRemoval.kind === "basket") toggleMainBasket(pendingRemoval.mainBasketId!, true);
    else if (pendingRemoval.kind === "all") clearMainBaskets(true);
    else {
      const keys = new Set(configuredLines.filter(line => line.included && line.roomId === pendingRemoval.roomId && line.mainBasketId === pendingRemoval.mainBasketId && line.subBasketId === pendingRemoval.subBasketId).map(line => line.key));
      if (!canRemoveConfiguredLines(keys)) { setPendingRemoval(null); return; }
      if (keys.size && pendingRemoval.roomId) reconsiderProbableItems([pendingRemoval.roomId]);
      setConfiguredLines(current => deselectConfiguredRecommendationSources(current,
        new Set(current.filter(line => line.included && line.roomId === pendingRemoval.roomId &&
          line.mainBasketId === pendingRemoval.mainBasketId && line.subBasketId === pendingRemoval.subBasketId).map(line => line.key))));
      }
    setPendingRemoval(null);
  };
  const statusProjectId = leadItem.projectId && (!saved.data?.projectId || saved.data.projectId === leadItem.projectId) ? leadItem.projectId : null;
  const projectNavigation = statusProjectId
    ? <ProjectChatNavigation projectId={statusProjectId} overviewTo={`/estimator-sales/leads/${leadId}/estimate`} overviewLabel="Estimate" showStatus={false} />
    : null;
  const projectStatus = statusProjectId ? <ProjectStatusButton projectId={statusProjectId} presentation="chip" /> : null;

  const boundedBuilder = !designerChange && !historical && tab === "builder" && configuredMode && Boolean(catalogue.data || hasConfiguredSaved);
  const costingLocked = save.isPending || submit.isPending || sendToClient.isPending || saved.isFetching || saved.isError || estimateVersionConflict;
  const costingLine = costingLineKey ? configuredLines.find(line => line.key === costingLineKey) : undefined;
  const visibleCosting = canReadCustomCosting && !costingDenied(customCosting.error) && customCosting.data?.estimateVersion === saved.data?.version ? customCosting.data : undefined;
  const canManageCosting = hasFrontendPermission(auth.authorization ?? null, "estimation.custom_costing.manage");
  const renderCustomCostingAction = (line: ConfiguredLineDraft) => {
    if (!line.included || !configuredLineIsCustom(line) || historical) return null;
    if (privateDrafts && !line.persistedId && designerChange?.mode === "add") {
      const isSelected = drawerLine?.key === line.key;
      const hasOtherPrivateItems = configuredLines.some(item => item.included && !item.persistedId && item.key !== line.key);
      return <div className="custom-costing-inline" aria-label={`Designer costing for ${line.mainLineName} in ${line.roomName}`}>
        <p>{hasOtherPrivateItems ? "Keep one new item in this draft to submit it for Designer costing."
          : "Submit the item for Designer costing. Once it is priced, submit it for internal approval."}</p>
        <Button variant="secondary" disabled={!isSelected || hasOtherPrivateItems || saveDisabled || publicationBusy}
          onClick={() => privateCostingHandoff.mutate()}>
          {privateCostingHandoff.isPending ? "Submitting…" : "Submit for Designer costing"}
        </Button>
        {privateCostingHandoff.isError && isSelected ? <p role="alert">{privateCostingHandoff.error.message}</p> : null}
      </div>;
    }
    const needsSave = hasEstimateChanges || !estimateId || !line.persistedId;
    const pending = visibleCosting?.requests.filter(request => request.status === "pending") ?? [];
    const assignment = visibleCosting?.assignment;
    const label = assignment ? "View Designer" : pending.length ? "View request" : "Assign Designer";
    const sourceUnavailable = line.sourceMissing || visibleCosting?.lines.find(item => item.lineId === line.persistedId)?.blockers
      .includes("Current Main Line Configuration is unavailable.");
    const status = sourceUnavailable ? "This Main Line is unavailable in current Configuration. Restore it before requesting Designer costing."
      : needsSave ? "Save draft to request Designer costing."
      : !canReadCustomCosting || costingDenied(customCosting.error) ? "Designer assignment is unavailable with your current access."
      : customCosting.isPending || customCosting.isFetching ? "Checking Designer assignment…"
      : customCosting.isError || !visibleCosting ? "Designer assignment could not be verified. Open to retry."
      : assignment ? `${line.customCostingState ? customCostingStateLabels[line.customCostingState] : "Awaiting costing"} · ${assignment.designer.name}`
      : pending.length ? `Request sent to ${pending.map(request => request.designer.name).join(", ")}`
      : !canManageCosting || !visibleCosting.canRequestDesigner ? visibleCosting.blockers[0] ?? "Designer assignment is unavailable."
      : "Designer approval required";
    return <div className="custom-costing-inline" aria-label={`Designer costing for ${line.mainLineName} in ${line.roomName}`}>
      <span role="status">{status}</span>
      <button type="button" className="button button--secondary" aria-label={`${label} for ${line.mainLineName} in ${line.roomName}`}
        disabled={needsSave || costingLocked || !canReadCustomCosting || costingDenied(customCosting.error) ||
          (sourceUnavailable || !canManageCosting || Boolean(visibleCosting && !visibleCosting.canRequestDesigner)) && !assignment && !pending.length}
        onClick={event => { costingTriggerRef.current = event.currentTarget; setCostingLineKey(line.key); }}>{label}</button>
    </div>;
  };
  const currentTools = <>
    {saved.data ? <StaffEstimateCollaboration compact hasUnsavedQuotationChanges={designer && quotationWorkflow && draftEditable && hasUnsavedChanges} estimate={saved.data} disabled={saved.isFetching || saved.isError || save.isPending || submit.isPending || estimateVersionConflict} onVersionAdvance={advanceWorkingVersion} /> : null}
    {collaborative && leadItem.projectId ? <StaffEstimateRequirements compact buttonRef={requestsControl} projectId={leadItem.projectId} estimate={saved.data ?? null} disabled={save.isPending || submit.isPending || saved.isFetching || saved.isError || estimateVersionConflict} onVersionAdvance={advanceWorkingVersion} /> : null}
  </>;
  const returnToCurrent = () => { revisionFocusPending.current = true; setSelectedRevisionId(null); setHistoricalRoomId(null); setRevisionDownloadError(""); };
  const revisionItems = historyDenied ? [] : revisions.data?.pages.flatMap(page => page.items) ?? [];
  const hasRevisionNavigation = revisionItems.length > 0;
  const secondaryViewClass = `estimate-workspace__secondary-view${hasRevisionNavigation ? "" : " estimate-workspace__secondary-view--without-revisions"}`;
  const retryRevisionHistory = async () => {
    if (denied(saved.error)) { const result = await saved.refetch(); if (!result.isSuccess) return; }
    if (denied(lead.error)) { const result = await lead.refetch(); if (!result.isSuccess) return; }
    const result = await revisions.refetch();
    if (!result.isSuccess) return;
    if (historyAccessDenied) {
      queryClient.removeQueries({ queryKey: [...estimateRevisionKeys.estimate(estimateId, actorId), "detail"] });
      setDeniedHistoryScope(null);
    } else if (selectedRevisionId) await historicalDetail.refetch();
  };
  const revisionNavigation = <EstimateRevisionNavigation
    items={revisionItems}
    selectedRevisionId={selectedRevisionId}
    onSelectCurrent={returnToCurrent}
    onSelectRevision={id => { revisionFocusPending.current = true; setSelectedRevisionId(id); setHistoricalRoomId(null); setRevisionDownloadError(""); }}
    disabled={save.isPending || submit.isPending || sendToClient.isPending}
    loading={Boolean(estimateId && actorId) && revisions.isPending}
    error={historyDenied ? "Revision history is no longer available for this estimate." : revisions.isError ? "Revision history could not be loaded." : null}
    onRetry={() => void retryRevisionHistory()}
    hasMore={!historyDenied && revisions.hasNextPage}
    loadingMore={revisions.isFetchingNextPage}
    onLoadMore={() => void revisions.fetchNextPage()}
  />;
  const downloadSelectedRevision = async () => {
    const selected = selectedSnapshot;
    if (!selected || downloadingRevisionId) return;
    const controller = new AbortController();
    revisionDownloadController.current = controller;
    setDownloadingRevisionId(selected.id); setRevisionDownloadError("");
    try {
      const result = await downloadEstimateRevisionPdf(selected.estimateId, selected.id, controller.signal);
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(result.blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = result.filename?.replace(/[\\/]/g, "-") || `lisno-estimate-r${selected.sendGeneration}.pdf`;
      document.body.append(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (error) {
      if (!controller.signal.aborted) {
        if (denied(error)) setDeniedHistoryScope(historyAccessScope);
        setRevisionDownloadError(`The PDF for ${estimateRevisionLabel(selected)} could not be downloaded. Try again.`);
      }
    } finally {
      if (revisionDownloadController.current === controller) { revisionDownloadController.current = null; setDownloadingRevisionId(null); }
    }
  };
  const salesPdfAction = auth.user?.role === "estimator_sales" && saved.data && !saved.isError && !saveOutcomeUnknown &&
    (!itemReviewBlocker || historical) && (!historical || selectedSnapshot) && (!saved.data.projectId || leadItem.projectId === saved.data.projectId)
    ? <SalesQuotationPdfAction estimate={saved.data} selectedRevision={selectedSnapshot ?? undefined}
        draftEditable={draftEditable} unsaved={hasUnsavedChanges} />
    : null;
  const displayedAmount = historical
    ? selectedSnapshot ? selectedSnapshot.snapshot.totalPaise !== undefined
      ? Number.isSafeInteger(selectedSnapshot.snapshot.totalPaise) && selectedSnapshot.snapshot.totalPaise >= 0 ? moneyPaise(selectedSnapshot.snapshot.totalPaise) : "Unavailable"
      : typeof selectedSnapshot.snapshot.total === "number" && Number.isFinite(selectedSnapshot.snapshot.total) && selectedSnapshot.snapshot.total >= 0 && selectedSnapshot.snapshot.total <= Number.MAX_SAFE_INTEGER / 100 ? money(selectedSnapshot.snapshot.total) : "Unavailable" : historicalDetail.isPending && !historyDenied ? "Loading…" : "Unavailable"
    : pricingPending ? "Pricing pending" : totalLabel(totals.total);
  const backControl = tab === "configure" ? <Link to={returnTo ?? `/estimator-sales/leads/${leadId}`} className="estimate-workspace__back lead-detail__back-link">{returnTo ? "Back to design plans" : `Back to ${leadItem.clientName}`}</Link> :
    <button type="button" disabled={navigationSaving || save.isPending || submit.isPending || submissionLocked ||
      (!historical && draftEditable && hasUnsavedChanges && saveDisabled)} onClick={() => void editBaskets()}
      className="estimate-workspace__back lead-detail__back-link">
      {navigationSaving ? "Saving…" : historical || !draftEditable || salesRevision ? "View baskets" : hasUnsavedChanges ? "Save and edit baskets" : "Edit baskets"}
    </button>;
  const viewControls = tab !== "configure" ? <header className="estimate-workspace__view-controls">
    {backControl}
    <nav aria-label="Estimate views" className="estimate-workspace__tabs">{(["builder", "summary", "proposal"] as const).map(value =>
      <button type="button" key={value} disabled={navigationSaving} onClick={() => setTab(value)} aria-pressed={tab === value}><TabIcon tab={value} /> {value === "builder" ? "Estimate Builder" : value === "summary" ? "Summary" : "Proposal"}</button>
    )}</nav>
    <strong className="estimate-workspace__amount" aria-label={pricingPending ? displayedAmount : `Estimate amount including GST: ${displayedAmount}`}>{displayedAmount}
      {!pricingPending && <small className="estimate-workspace__amount-label" aria-hidden="true">incl. GST</small>}</strong>
    {!historical ? <div className="estimate-workspace__current-tools">{currentTools}{historyDenied ? <button type="button" className="button button--secondary" disabled={revisions.isFetching || saved.isFetching || lead.isFetching} onClick={() => void retryRevisionHistory()}>Retry revisions</button> : null}</div> : null}
    {projectNavigation ? <div className="estimate-workspace__messages">{projectNavigation}</div> : null}
    {projectStatus ? <div className="project-status-header-actions">{projectStatus}</div> : null}
  </header> : null;
  const renderItemReason = (active: boolean, itemName: string, roomName: string) => {
    if (!designerChange || !active || !activeItemReasonKey) return null;
    return <Field id={itemReasonFieldId} className="mt-3 max-w-xl" label="Reason for this item"
      hint={`${itemName} in ${roomName}`} required>
      {props => <Textarea {...props} rows={3} maxLength={2000} value={itemReason} disabled={!editable || publicationBusy}
        onChange={event => {
          const value = event.currentTarget.value;
          itemReasonBaselines.current[activeItemReasonKey] ??= requestedItemReason ?? resumedItemReason ?? "";
          setItemReasons(current => ({ ...current, [activeItemReasonKey]: value }));
          existingRevisionAction.reset();
        }} />}
    </Field>;
  };
  const renderDrawerConfigured = (line: ConfiguredLineDraft, active: boolean) => <div ref={active ? drawerLineRef : undefined} tabIndex={-1} aria-label={line.mainLineName}>
      {!isExistingRevision && canRemoveConfiguredFromDrawer(line) && editable ? <div className="mb-1 flex justify-end">
        <button type="button" className="button button--secondary" aria-label={`Remove ${line.mainLineName} in ${line.roomName}`}
          disabled={!canRemoveFromDrawer(line.persistedId) || requiredRecommendationState !== "ready"}
          onClick={() => removeConfiguredFromDrawer(line)}>Remove</button>
      </div> : null}
      <ConfiguredLineRow key={line.key} line={line} editable={active && editable && !existingRevisionAction.isPending &&
        (!isExistingRevision || catalogue.isSuccess && !catalogue.isFetching && !saved.isFetching)} selectionEditable={false}
        tierEditable={editable && catalogue.isSuccess && !catalogue.isFetching}
        customizationEditable={(!isExistingRevision || canConvertExistingItem) && editable && catalogue.isSuccess && !catalogue.isFetching}
        existingRevisionPricing={isExistingRevision}
        modeChangeRestriction={!pricingModeEditable ? "Pricing mode changes are unavailable for this estimate." : catalogue.isSuccess && !catalogue.isFetching ? undefined : "Refresh the catalogue before changing the pricing mode."}
        getPmcToggleTarget={getPmcToggleTarget} inheritedClassification={mainBasketClassifications.get(line.mainBasketId)}
        payablePaise={isExistingRevision && active
          ? estimatePriceIncludingGst(!hasEstimateChanges && !hasPrivateCandidate && inventoryItem?.source === "configuration"
            ? inventoryItem.amountPaise : configuredLineAmountPaise(line))
          : linePayables.get(line.key) ?? null}
        grossRatePaise={isExistingRevision && active && !hasEstimateChanges && !hasPrivateCandidate && inventoryItem?.source === "configuration"
          ? estimatePriceIncludingGst(inventoryItem.ratePaise) ?? undefined
          : line.persistedId ? savedGrossRates?.get(line.persistedId) : undefined}
        proposedCustomPricing={active && line.key === revisionCustomLine?.key
          ? { amountPaise: customProposal?.amountPaise ?? (reusesCustomRate ? originalConfiguredItem?.amountPaise ?? null : null),
            issue: customProposal?.issue ?? null, rateInput: proposalRateInput ?? "" } : undefined}
        onUpdateLine={updateConfiguredLine} moneyPaise={moneyPaise} requiredBy={requiredBy.get(line.key)} customCostingAction={active && !isExistingRevision ? renderCustomCostingAction(line) : undefined} />
      {isExistingRevision && active ? <p className="text-sm">Pricing mode · {line.pricingMode ? estimatePricingModeLabels[line.pricingMode] : "Unavailable"}
        {line.key === revisionCustomLine?.key && inventoryItem?.source === "configuration" && inventoryItem.pricingMode === "pmc" &&
          inventoryItem.ratePaise !== null ? <> · Saved Lisno rate before GST {moneyPaise(inventoryItem.ratePaise)} per {inventoryItem.uomName}</> : null}</p> : null}
      {renderItemReason(active, line.mainLineName, line.roomName)}
    </div>;
  const renderDrawerLegacy = (line: BuilderLine, active: boolean) => <div>
      <LineItemRow {...line} description={line.description || line.catalogueId}
        disabled={!active || !editable || existingRevisionAction.isPending} selectionEditable={false} pricesIncludeGst money={money} onToggle={() => undefined} onRemove={() => undefined}
        onSpecChange={specification => handleBuilderLineUpdate(line.id, { specification })}
        onQuantityChange={quantity => handleBuilderLineUpdate(line.id, { quantity })} />
      {renderItemReason(active, line.description || line.catalogueId, line.roomName)}
    </div>;
  const requestedSalesLine = salesRevision && selectedConfiguredLines.find(line => line.persistedId === salesRevision.lineId);
  const requestedLegacyLine = salesRevision && lines.find(line => line.included && line.persistedId === salesRevision.lineId);
  const requestedLegacyRow = requestedLegacyLine && builderLines.find(line => line.id === requestedLegacyLine.id);
  const currentSalesRequest = saved.data?.salesRevisionRequest;
  const requestVersion = saved.data?.version;
  const canControlSalesRequest = designerChange?.mode === "edit" && !isExistingRevision &&
    saved.data?.capabilities?.canRequestSalesEstimateRevision === true && !drawerIdentityMismatch;
  const salesRequestBusy = publicationBusy || saved.isFetching || saved.isError || estimateVersionConflict ||
    hasEstimateChanges || saveOutcomeUnknown || resumeChecking || !Number.isSafeInteger(requestVersion);
  const existingPreviewContext = JSON.stringify([localFingerprint, drawerLineIdentity, revisionReason, saved.data?.version,
    drawerLine?.sourceItemVersion, drawerLine?.sourceRevisionVersion, drawerLine?.itemVersion, drawerLine?.revisionVersion]);
  const existingPreview = existingRevisionAction.variables?.context === existingPreviewContext &&
    existingRevisionAction.data?.revision.status === "preview" ? existingRevisionAction.data.revision : undefined;
  const additionPreviewContext = JSON.stringify([localFingerprint, drawerLineIdentity, revisionReason, requestVersion, costedAdditionReady]);
  const additionPreview = additionRevisionAction.variables?.context === additionPreviewContext &&
    additionRevisionAction.data?.revision.status === "preview" ? additionRevisionAction.data.revision : undefined;
  const additionPreviewAllowed = additionApproval && !existingRevisionInProgress && !publicationBusy &&
    !saveOutcomeUnknown && !estimateVersionConflict && !revisionMismatch &&
    (costedAdditionReady ? editable && checklistContextReady && !hasUnsavedChanges && !publicationBlocked && !itemReviewBlocker && !customCostingBlocker &&
      !requiredRecommendationIssue && Number.isSafeInteger(requestVersion)
      : submitAllowed && Boolean(drawerLineIdentity && revisionReason));
  const requestAdditionRevision = (action: "preview" | "submit") => {
    const digest = action === "submit" ? additionPreview?.proposalDigest : undefined;
    if (!additionPreviewAllowed || action === "submit" && !digest) return;
    additionRevisionAction.mutate({
      context: additionPreviewContext,
      input: draftInput(),
      ...(costedAdditionReady ? { submittedVersion: requestVersion } : {}),
      ...(digest ? { digest } : {})
    });
  };
  const savedAdditionRows = saved.data?.existingItemRevisionInventory?.lineItems;
  const canDiscardAddition = (costedAdditionReady || additionCostingPending) && !existingRevisionInProgress &&
    !hasUnsavedChanges && !publicationBusy && !saved.isFetching && !estimateVersionConflict &&
    Boolean(savedAdditionLineId && savedAdditionRows?.some(line => line.id === savedAdditionLineId && line.included));
  const discardSavedAddition = () => {
    const source = saved.data;
    if (!canDiscardAddition || !source || !savedAdditionRows) return;
    discardAddition.mutate({
      expectedVersion: source.version, propertyType: source.propertyType, bedroomCount: source.bedroomCount,
      rooms: source.rooms, scopes: source.scopes, selectedMainBasketIds: source.selectedMainBasketIds,
      selectedMainBasketClassifications: source.selectedMainBasketClassifications,
      lineItems: savedAdditionRows.filter(line => line.id !== savedAdditionLineId).map(savedRevisionLineInput)
    });
  };
  const previewBlocked = !canRequestExistingRevision || existingRevisionInProgress || !hasChangesForSubmission || !approvedInventoryItem ||
    !drawerLineIdentity || !("lineId" in drawerLineIdentity) || !revisionReason || !Number.isSafeInteger(requestVersion) ||
    Boolean(customProposal && estimatePriceIncludingGst(customProposal.amountPaise) === null) ||
    saved.isFetching || revisionMismatch || saveDisabled || publicationBusy;
  const requestExistingRevision = (action: "preview" | "submit") => {
    if (previewBlocked || !revisionReason || !drawerLineIdentity?.lineId ||
      (action === "submit" && !existingPreview?.proposalDigest)) return;
    const { designerDraftContext, ...input } = draftInput();
    existingRevisionAction.mutate({
      context: existingPreviewContext,
      input: { ...input, ...(action === "submit" ? { designerDraftContext } : {}), existingItemRevision: { action, lineId: drawerLineIdentity.lineId, reason: revisionReason,
        ...(customProposal?.unitRatePaise == null ? {} : { proposedCustomUnitRatePaise: customProposal.unitRatePaise }),
        ...(action === "submit" ? { proposalDigest: existingPreview?.proposalDigest } : {}) } }
    });
  };
  const renderSavedDrawerItem = (key: string, name: string, room: string, removableLegacyId?: string) => (
    <div className="mb-1 flex flex-wrap items-center gap-2 text-sm">
      <span className="mr-auto font-medium">{room}</span>
      <button type="button" className="button button--secondary" aria-label={`Edit ${name} in ${room}`}
        aria-pressed={activeDrawerItem === key} disabled={publicationBusy || !editable} onClick={() => setDrawerLineKey(key)}>
        {activeDrawerItem === key ? "Editing" : "Edit"}
      </button>
      {removableLegacyId && editable && removableSavedDrawerIds.has(removableLegacyId) ? <button type="button" className="button button--secondary"
        aria-label={`Remove ${name} in ${room}`} disabled={!canRemoveFromDrawer(removableLegacyId)}
        onClick={() => {
          if (!canRemoveFromDrawer(removableLegacyId)) return;
          updateLine(key, { included: false });
          clearDrawerSelectionAfterRemoval(key, name);
        }}>Remove</button> : null}
    </div>
  );

  const reviewableDraft = !isExistingRevision && designerChange?.estimateId && designerChange.projectId && auth.status === "authenticated" &&
    lead.isSuccess && lead.data.projectId === designerChange.projectId && saved.isSuccess && saved.isFetchedAfterMount && !saved.isFetching && saved.data?.id === designerChange.estimateId && saved.data.projectId === designerChange.projectId &&
    lifecycle?.workflowVersion === 3 && canPrepareSubmission && draftEditable &&
    (Boolean(saved.data.designerDraftContext) || revisionReadyToPublish) &&
    typeof saved.data.version === "number" && Number.isSafeInteger(saved.data.version) && saved.data.version > 0
    ? saved.data : null;
  const canReviewSavedDraft = !itemReviewBlocker && reviewableDraft && !publicationBusy && !estimateVersionConflict && !saveOutcomeUnknown;
  const reviewedDraft = canReviewSavedDraft && reviewableDraft.version === reviewedDraftVersion ? reviewableDraft : null;

  return <>
    {reviewingSavedDraft ? <section className="estimate-workspace estimator-dashboard estimate-workspace--item-view" aria-labelledby={savedDraftReviewId}>
      <div className="estimate-panel estimate-summary">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 ref={savedDraftHeadingRef} id={savedDraftReviewId} tabIndex={-1}>Saved draft review</h2>
          <button type="button" className="button button--secondary" onClick={() => {
            shouldRestoreReviewTrigger.current = true;
            setReviewedDraftVersion(undefined);
          }}>Back to editing</button>
        </div>
        {reviewedDraft ? <>
          <p>Saved version {reviewedDraft.version}</p>
          {hasUnsavedChanges ? <p role="status">This review reflects the last save. Your unsaved edits are still in the editor.</p> : null}
          <SavedDraftEstimateSummary draft={reviewedDraft} />
        </> : <p role="status">The saved draft is unavailable for review. Return to editing and refresh the estimate.</p>}
      </div>
    </section> : null}
    <section ref={workspaceRef} hidden={reviewingSavedDraft} style={reviewingSavedDraft ? { display: "none" } : undefined} className={`estimate-workspace estimator-dashboard${tab === "configure" ? " estimate-workspace--configure-view" : " estimate-workspace--item-view estimate-workspace--revision-workspace"}${boundedBuilder || historical ? " estimate-workspace--compact-builder" : ""}`} aria-labelledby="estimate-title">
    {tab === "configure" ? <>
      {backControl}
      <header className="estimate-workspace__header"><div className="estimate-workspace__title"><p className="eyebrow">Estimate draft · {leadItem.clientName}</p><h1 id="estimate-title">Configure estimate</h1><p>{leadItem.projectName} · {leadItem.location}<ProjectId className="estimate-workspace__project-number" projectNumber={saved.data?.projectNumber ?? leadItem.projectNumber} /></p></div><div className="project-status-header-actions"><div className="estimate-workspace__summary"><strong>{totalLabel(totals.total)}</strong><span>Total including GST</span></div>{projectStatus}</div></header>
      {projectNavigation}
    </> : <><h1 id="estimate-title" className="sr-only">Estimate workspace</h1>{designerChange ? null : viewControls}</>}
    {measureDraft && <div className={boundedBuilder && leadItem.floorPlan ? "estimate-plan-tools" : "estimate-brief-container"}>
      <EstimateDesignBrief hidden={tab !== "configure" && tab !== "builder"}
        key={actorId + ":" + leadId} lead={leadItem} estimate={saved.data ?? null}
        editable={editable && !claudeReview && !publicationBusy && !saved.isFetching && !estimateVersionConflict}
        needsSave={hasUnsavedChanges || !estimateId}
        onOpenRequests={collaborative && leadItem.projectId ? () => requestsControl.current?.click() : undefined}
        initialPlanReview={reviewStoredPlan ? { uploadedAt: requestedPlanDate } : undefined}
        planEditor={{ rooms, definitions: roomDefinitions, onApply: applyPlanMeasurements, items: planCatalogue,
          loadingItems: catalogue.isFetching || lead.isFetching || saved.isFetching, itemsUnavailable: catalogue.isError,
          openBuilder: canImportPlan && !bedroomSetupRequired && !roomControlsDisabled }}
        onReviewRoom={roomId => { setActiveRoomId(roomId); setTab("configure"); }}
        onReviewSetup={() => setTab("configure")}
        onRequestMissingItem={draft => { setActiveRoomId(draft.roomId); setMissingDraft(draft); setTab("builder"); }}>
        {tab === "builder" && saved.data && <ClaudeDraftWorkflow key={estimateId + ":" + saved.data.version}
          actorId={actorId} estimate={saved.data} catalogue={catalogue.data} rooms={rooms} lines={configuredLines}
          legacyPaise={legacyTotals.subtotal * 100} pricingModeEditable={pricingModeEditable}
          classifications={mainBasketClassifications}
          disabled={!editable || publicationBusy || hasUnsavedChanges || estimateVersionConflict || saved.isFetching ||
            !catalogue.isSuccess || catalogue.isFetching || !!claudeReview || !configuredMode}
          requestMissing={draft => { setActiveRoomId(draft.roomId); setMissingDraft(draft); }}
          add={(items, review) => {
            if (!editable || submissionInFlight.current || hasUnsavedChanges || estimateVersionConflict ||
                workingVersion.current !== saved.data?.version || claudeReview || items.some(item =>
                  pendingAddedLineKeys.current.has(item.key) || pendingRecommendedLineKeys.current.has(item.key) ||
                  configuredLines.some(line => line.key === item.key && (line.included || line.persistedId)))) return false;
            if (new Set(items.map(item => item.key)).size !== items.length) return false;
            setClaudeReview(review);
            stageReviewedItems(items);
            return true;
          }} />}
      </EstimateDesignBrief>
      {tab === "builder" && rooms.length > 0 && <details ref={measurementsRef} className="sales-room-edit">
        <summary>Edit room measurements</summary>
        <RoomMeasurements rooms={rooms} disabled={roomControlsDisabled} onChange={updateRoom} />
      </details>}
    </div>}
    {claudeReview && <div className="estimate-notice" role="status">
      {claudeReview.selections.length} reviewed items added to Builder. Check required items and save the draft. Save or discard these changes before editing rooms or the brief.
      <button type="button" className="button button--secondary" disabled={publicationBusy || saved.isFetching}
        onClick={() => { if (saved.data) hydrateEstimate(saved.data, true); }}>Discard unsaved changes and reload saved estimate</button>
    </div>}
    {inputIssue && !(boundedBuilder && measureDraft && leadItem.floorPlan && feedbackReason === inputIssue) &&
      <p className="estimate-notice" role="status">{inputIssue}</p>}
    {!historical && publicationBlocked && <div className="estimate-notice" role="status">
      {submissionState.message}{" "}
      {submissionState.retry && <button type="button" onClick={() => void requirements.refetch()}>Retry request check</button>}
      {submissionState.count > 0 && <button type="button" onClick={() => requestsControl.current?.click()}>Review requests</button>}
    </div>}
    {!historical && revisionError && lead.data?.projectId ? <p role="alert">Quotation updates could not be checked. Your edits are preserved. <button type="button" className="button button--secondary" onClick={() => void revision.refetch()}>Retry updates</button></p> : null}
    {!historical && saved.isRefetchError ? <p role="alert">The saved estimate could not be refreshed. Your local edits are preserved; refresh before continuing.</p> : null}
    {!historical && salesRevision ? <section className="estimate-panel" aria-label="Designer change request">
      <h2>Designer change request</h2>
      <p>{salesRevision.reason}</p>
      {tab === "builder" && requestedSalesLine ? renderDrawerConfigured(requestedSalesLine, true) : null}
      {tab === "builder" && requestedLegacyRow ? renderDrawerLegacy(requestedLegacyRow, true) : null}
      {!requestedSalesLine && !requestedLegacyRow ? <p role="status">The requested item is unavailable. Refresh the estimate.</p> : null}
    </section> : null}
    {!historical && saved.data?.clientReview ? <EstimateDeliveryStatus review={saved.data.clientReview} retrying={retryEmail.isPending} onRetry={() => retryEmail.mutate()} /> : null}
    {!historical && saved.data?.clientFeedback ? <EstimateClientFeedback feedback={saved.data.clientFeedback} editable={editable} refreshing={saved.isFetching} refreshFailed={saved.isRefetchError} onRefresh={() => void saved.refetch()} /> : null}
    {!historical && saved.data?.status === "client_changes_requested" ? <EstimatePlanChangeRequests estimateId={saved.data.id} /> : null}
    {tab === "configure" ? <>
      <EstimateSetupFields propertyType={effectivePropertyType} onPropertyTypeChange={changePropertyType}
        bedroomCountInput={bedroomCountInput} onBedroomCountChange={value => { if (!roomControlsDisabled && !submissionInFlight.current) setBedroomCountInput(value); }}
        variableBedroomCount={variableBedroomCount} bedroomCountRequired={bedroomSetupRequired} bedroomCountRef={bedroomCountRef}
        editable={draftEditable} disabled={roomControlsDisabled} roomOptions={roomSelectOptions} selectedRoomTypeIds={selectedRoomTypeIds}
        onRoomsChange={handleRoomsChange} retainedRooms={hasRetainedRooms}
        rooms={rooms.map(room => ({ id: room.id, selectionKey: room.typeId, label: room.label, length: room.length, width: room.width }))}
        onDimensionChange={updateRoom} onRemoveRoom={removeRoom} />
      {salesMeasurements && rooms.length > 0 && <RoomMeasurements rooms={rooms} disabled={roomControlsDisabled} onChange={updateRoom} />}
      <EstimateSetupBaskets search={basketSearch} onSearchChange={setBasketSearch} searchRef={basketSearchRef} onClearSearch={clearBasketSearch}
        onRefresh={() => void refreshAvailableItems()} refreshing={catalogue.isFetching || saved.isFetching} showTools={configuredMode}>
        {!configuredMode ? <div className="configured-estimate-chooser__state"><p>This estimate contains historical items. You can keep editing them, or add current configured items.</p><button type="button" className="button button--secondary" onClick={() => setCatalogueRequested(true)}>Load configured baskets</button></div> : null}
        {configuredMode && catalogue.isPending ? <p role="status">Loading configured baskets…</p> : null}
        {configuredMode && catalogue.isFetching && catalogue.data ? <p role="status">Refreshing available items…</p> : null}
        {configuredMode && catalogue.isError ? <div className="configured-estimate-chooser__state" role="alert"><p>{catalogue.error instanceof ApiError && catalogue.error.status === 403 ? "You do not have permission to read the estimator catalogue." : catalogue.data ? "The catalogue refresh failed. The last loaded baskets are shown; retry before adding items." : "Configured baskets could not be loaded. Try again before selecting items."}</p>{catalogue.error instanceof ApiError && catalogue.error.status === 403 ? null : <button type="button" className="button button--secondary" onClick={() => void catalogue.refetch()}>Retry catalogue</button>}</div> : null}
        {configuredMode && catalogue.data && !catalogue.isError && !catalogue.data.items.length ? <p className="configured-estimate-chooser__state">No active Main Baskets are available in the estimator catalogue.</p> : null}
        {configuredMode && catalogue.data?.readyNonActiveSupported === false ? <p className="configured-estimate-chooser__note" role="status">This catalogue currently shows Active items only. Draft and Inactive items will become available when the catalogue service is updated.</p> : null}
        {configuredMode && catalogue.data?.ineligibleLineCount ? <p className="configured-estimate-chooser__note">{catalogue.data.ineligibleLineCount} configured {catalogue.data.ineligibleLineCount === 1 ? "item is" : "items are"} unavailable in the estimator catalogue. Availability depends on item completeness and a valid UOM.</p> : null}
        {configuredMode && catalogue.data ? <div className="configured-estimate-chooser__list">{visibleBaskets.map((basket) => <MainBasketSelectionCard key={basket.id} basket={basket} roomTypeIds={rooms.map(room => room.typeId)} selected={selectedMainBasketIds.has(basket.id)} disabled={basketSelectionDisabled} onToggle={() => toggleMainBasket(basket.id)} />)}</div> : null}
        {configuredMode && (catalogue.data?.items.length ?? 0) > 0 && basketSearchTerm && !visibleBaskets.length ? <p className="configured-estimate-chooser__state" role="status">No baskets match your search.</p> : null}
      </EstimateSetupBaskets>
      {hasSavedFurniture || (saved.data?.lineItems.length ?? 0) > 0 ? <button type="button" className="button button--secondary estimate-continue" disabled={save.isPending || navigationSaving} onClick={() => setTab("builder")}>Return to saved items</button> : null}
      {configuredMode ? <ConfigureSelectionFooter count={selectedMainBasketIds.size} clearDisabled={basketSelectionDisabled || !selectedMainBasketIds.size} continueDisabled={basketSelectionDisabled || bedroomSetupRequired || !rooms.length || !selectedMainBasketIds.size} onClear={() => clearMainBaskets()} onContinue={() => buildLines()} /> : null}
    </> : null}
    {!historical && tab !== "builder" && requiredRecommendationIssue ? <div className="configured-estimate-refresh" role="status"><p>{requiredRecommendationIssue}</p><button type="button" className="button button--secondary" disabled={catalogue.isFetching || recommendations.isFetching} onClick={() => void refreshAvailableItems()}>Refresh available items</button></div> : null}
    {!historical && tab !== "configure" && bedroomSetupRequired ? <div className="estimate-bedroom-count-required" role="status"><p>Enter the number of bedrooms in Configure before saving or submitting this estimate. Your saved rooms and items are kept.</p><button type="button" className="button button--secondary" disabled={roomControlsDisabled} onClick={() => { setTab("configure"); requestAnimationFrame(() => bedroomCountRef.current?.focus()); }}>Configure bedrooms</button></div> : null}
    {!historical && tab === "builder" && configuredMode && catalogue.isError ? <div className="configured-estimate-refresh">
      {catalogue.isError ? <p role="alert">{catalogue.error instanceof ApiError && catalogue.error.status === 403 ? "You do not have permission to read the estimator catalogue." : catalogue.data ? "Available items could not be refreshed. The last loaded catalogue is shown. Try again." : "Available items could not be loaded. Try again."}</p> : null}
    </div> : null}
    {designerChange ? <div ref={drawerItemsRef} tabIndex={-1} className="space-y-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-3">
      {privateDraftConflict ? <p role="status">This saved draft needs review against the latest estimate before it can be submitted. Go back to change options to review it or start again.</p> : null}
      {designerChange.mode === "add" && !existingRevisionInProgress && !costedAdditionReady && !additionCostingPending &&
        !activeDrawerItem && (!reviewSavedDraft || drawerLineKey === "") ? catalogue.data
        ? <DesignerEstimateLinePicker catalogue={catalogue.data} rooms={rooms} lines={configuredLines}
            disabled={!editable || catalogue.isFetching || catalogue.isError} onAdd={(target, roomId, key) => {
              if (addConfiguredLine(target, roomId)) {
                addedInDrawer.current.add(key);
                setDrawerLineKey(key);
              }
            }} />
        : <p role="status">{catalogue.isError ? "Current Configuration could not be loaded." : "Loading configured items…"}</p> : null}
      {savedExistingRevision && (isExistingRevision || designerChange.mode === "add" && (existingRevisionInProgress || savedExistingRevision.changeKind === "add"))
        ? <EstimateRevisionStatus revision={savedExistingRevision} /> : null}
      {additionCostingPending && !existingRevisionInProgress ? <p role="status">Complete Designer costing before sending this addition for internal approval.</p> : null}
      {(costedAdditionReady || additionCostingPending) && savedAdditionLineId && !existingRevisionInProgress ? <Button
        ref={discardAdditionTrigger} variant="secondary" disabled={!canDiscardAddition}
        onClick={() => { discardAddition.reset(); setDiscardAdditionOpen(true); }}>Discard saved addition</Button> : null}
      {isExistingRevision && !existingRevisionInProgress && !canRequestExistingRevision && !saved.isFetching ? <p role="status">
        {lifecycle?.editClosedAt
          ? saved.data?.capabilities?.canUnlockQuotation ? "Open Actions and choose Unlock quotation to request an edit." : "The approved quotation is locked for editing."
          : "An existing item revision is unavailable for this estimate. Refresh the estimate to check your access and its current status."}
      </p> : null}
      {designerChange.mode === "edit" && (!isExistingRevision || !existingRevisionInProgress) ? <label className="grid max-w-md gap-1">Existing item
        <Select value={isExistingRevision ? inventoryItem?.id ?? "" : drawerLine?.key ?? drawerLegacyLine?.id ?? ""}
          disabled={publicationBusy || !hasSavedEstimateItems || Boolean(isExistingRevision && (hasEstimateChanges || hasPrivateCandidate))}
          onChange={event => { setDrawerLineKey(event.target.value); existingRevisionAction.reset(); }}>
          <option value="">Select an existing item</option>
          {isExistingRevision ? savedItemInventory.map(line => <option key={line.id} value={line.id}>{existingOptionLabel(line)}</option>) : <>
            {selectedConfiguredLines.map(line => <option key={line.key} value={line.key}>{line.mainLineName} · {line.roomName}</option>)}
            {existingLegacyItems.map(line => <option key={line.id} value={line.id}>{line.description || line.catalogueId} · {line.roomName}</option>)}
          </>}
        </Select>
        {!hasSavedEstimateItems ? <span>No saved estimate items are available.</span> : null}
      </label> : null}
      {isExistingRevision && hasPrivateCandidate && !existingRevisionInProgress ? <p role="status">This item has a private draft. Return to change options to discard that draft before editing another item.</p> : null}
      {inventoryItem && (inventoryUnavailable || !inventoryItem.included || !drawerLine && !drawerLegacyLine) ? <section className="grid gap-1" aria-label="Saved item details">
        <strong>{savedItemName(inventoryItem)}</strong>
        <p>{[inventoryItem.roomName, savedEstimateItemType(inventoryItem),
          ...(inventoryItem.source === "configuration" ? [
            inventoryItem.pricingMode && estimatePricingModeLabels[inventoryItem.pricingMode],
            inventoryItem.modeTier && KNOWLEDGE_MODE_TIER_LABELS[inventoryItem.modeTier]
          ] : [])].filter(Boolean).join(" · ")}</p>
        <p>Saved quantity {inventoryItem.quantity} {inventoryItem.unit}</p>
        <p>Saved rate before GST {inventoryItem.source === "configuration"
          ? inventoryItem.ratePaise === null ? "Unavailable" : moneyPaise(inventoryItem.ratePaise)
          : money(inventoryItem.rate)}</p>
        <p role="status">{!inventoryItem.included ? "This saved item was excluded. Use the new-scope workflow to include it again."
          : catalogue.isPending || catalogue.isFetching ? "Checking current Configuration…"
            : "Current Configuration is unavailable for this saved item. Refresh available items or update Configuration before editing."}</p>
      </section> : null}
      {inventoryItem?.included && !approvedInventoryItem && (drawerLine || drawerLegacyLine)
        ? <p role="status">This item is outside the approved scope. You can prepare a private Edit draft here. Use the existing process for new scope to submit it for approval.</p> : null}
      {canControlSalesRequest ? <div className="space-y-2">
        {currentSalesRequest ? <>
          <p role="status">Sales change requested. {currentSalesRequest.reason}</p>
          <button ref={salesRequestActionRef} type="button" className="button button--secondary" disabled={salesRequestBusy}
            onClick={() => { if (requestVersion !== undefined) salesRevisionAction.mutate({ expectedVersion: requestVersion }); }}>Withdraw Sales request</button>
        </> : <button ref={salesRequestActionRef} type="button" className="button button--secondary"
          disabled={salesRequestBusy || !drawerLineIdentity || !("lineId" in drawerLineIdentity) || !revisionReason}
          onClick={() => {
            if (requestVersion === undefined || !drawerLineIdentity || !("lineId" in drawerLineIdentity) || !revisionReason) return;
            salesRevisionAction.mutate({ expectedVersion: requestVersion, lineId: drawerLineIdentity.lineId, reason: revisionReason });
          }}>Request change from Sales</button>}
        {salesRevisionAction.isError ? <p role="alert">{salesRevisionAction.error.message}</p> : null}
      </div> : salesRevisionAction.isSuccess && !("lineId" in salesRevisionAction.variables) && !currentSalesRequest && designerChange.mode === "edit"
        ? <p role="status">Sales change request withdrawn.</p> : null}
      {catalogue.isError || requiredRecommendationIssue ? <div className="configured-estimate-refresh" role="status">
        {requiredRecommendationIssue ? <p>{requiredRecommendationIssue}</p> : null}
        <button type="button" className="button button--secondary" disabled={catalogue.isFetching || recommendations.isFetching || publicationBusy}
          onClick={() => void refreshAvailableItems()}>Refresh available items</button>
      </div> : null}
      {drawerLine && !existingRevisionInProgress && (isExistingRevision || !savedDrawerConfigured.some(line => line.key === drawerLine.key)) &&
        !unsavedDrawerConfigured.some(line => line.key === drawerLine.key) ? renderDrawerConfigured(drawerLine, true) : null}
      {unsavedDrawerConfigured.map(line => <div key={line.key}>
        {activeDrawerItem !== line.key ? renderSavedDrawerItem(line.key, line.mainLineName, line.roomName) : null}
        {renderDrawerConfigured(line, activeDrawerItem === line.key)}
      </div>)}
      {drawerLegacyRow && (isExistingRevision ? !existingRevisionInProgress : !savedDrawerLegacy.some(line => line.id === drawerLegacyRow.id)) ? renderDrawerLegacy(drawerLegacyRow, true) : null}
      {!isExistingRevision && (savedDrawerConfigured.length || savedDrawerLegacy.length) ? <section className="border-t border-[var(--color-border)] pt-3">
        <h2 className="font-semibold">Saved estimate items</h2>
        <ul className="mt-2 grid gap-2">
          {savedDrawerConfigured.map(line => <li key={line.key}>
            {renderSavedDrawerItem(line.key, line.mainLineName, line.roomName)}
            {renderDrawerConfigured(line, activeDrawerItem === line.key)}
          </li>)}
          {savedDrawerLegacy.map(line => <li key={line.id}>
            {renderSavedDrawerItem(line.id, line.description || line.catalogueId, line.roomName, legacyDrawerId(line.id))}
            {renderDrawerLegacy(line, activeDrawerItem === line.id)}
          </li>)}
        </ul>
      </section> : null}
      {designerChange.mode === "add" && activeDrawerItem ? <button type="button" className="button button--secondary"
        disabled={publicationBusy} onClick={() => setDrawerLineKey("")}>Choose another new item</button> : null}
      {additionApproval && !existingRevisionInProgress && (costedAdditionReady || drawerLineIdentity) ? <section className="grid gap-3" aria-label="Estimate addition approval">
        {additionPreview ? <EstimateRevisionAmounts revision={additionPreview} /> : null}
        {costedAdditionReady && hasUnsavedChanges ? <p role="status">Restore the saved costing values before previewing this addition.</p> : null}
        {additionRevisionAction.isError && additionRevisionAction.variables?.context === additionPreviewContext
          ? <p role="alert">{additionRevisionAction.error.message}</p> : null}
        <div className="flex flex-wrap gap-2">
          <Button variant={additionPreview ? "secondary" : "primary"} disabled={!additionPreviewAllowed} onClick={() => requestAdditionRevision("preview")}>
            {additionRevisionAction.isPending && !additionRevisionAction.variables?.digest ? "Checking impact…" : "Preview estimate change"}
          </Button>
          {additionPreview ? <Button disabled={!additionPreviewAllowed} onClick={() => requestAdditionRevision("submit")}>
            {additionRevisionAction.isPending ? "Submitting…" : "Submit for approval"}
          </Button> : null}
        </div>
      </section> : null}
      {isExistingRevision && !existingRevisionInProgress ? <section className="grid gap-3" aria-label="Existing estimate revision">
        {existingPreview ? <EstimateRevisionAmounts revision={existingPreview} /> : null}
        {existingRevisionAction.isError ? <p role="alert">{existingRevisionAction.error.message}</p> : null}
        {estimateVersionConflict ? <p role="status">The saved estimate changed. Reload it before previewing another revision.</p> : null}
        <div className="flex flex-wrap gap-2">
          {privateDrafts && draftEditable ? <Button variant="secondary" disabled={saveDisabled || publicationBusy || !hasUnsavedChanges}
            onClick={() => save.mutate()}>{save.isPending ? "Saving…" : "Save draft"}</Button> : null}
          {hasUnsavedChanges || estimateVersionConflict ? <Button variant="secondary" disabled={publicationBusy || saved.isFetching || saved.isError} onClick={() => {
            if (activePrivateDraft.current) {
              restoredPrivateDraft.current = false;
              setPrivateDraftResume(activePrivateDraft.current);
              setHydrationRequest(request => request + 1);
            } else if (saved.data) hydrateEstimate(saved.data, true);
            existingRevisionAction.reset();
          }}>{estimateVersionConflict ? "Reload saved estimate" : "Discard item changes"}</Button> : null}
          <Button variant={existingPreview ? "secondary" : "primary"} disabled={previewBlocked} onClick={() => requestExistingRevision("preview")}>
            {existingRevisionAction.isPending && existingRevisionAction.variables?.input.existingItemRevision?.action === "preview" ? "Checking impact…" : "Preview estimate change"}
          </Button>
          {existingPreview ? <Button disabled={previewBlocked} onClick={() => requestExistingRevision("submit")}>Submit for approval</Button> : null}
        </div>
      </section> : null}
      {publicationBlocked || isExistingRevision && !existingRevisionInProgress && Boolean(lifecycle?.editClosedAt) ? currentTools : null}
    </div> : null}
    {!historical && (designerChange || tab === "builder") && furnitureVisitFee ? <section className="estimate-panel" aria-label="Services">
      <div className="estimate-summary-row">
        <span><strong>{furnitureVisitFee.specification}</strong><small>{furnitureVisitFee.quantity} {furnitureVisitFee.unit}</small></span>
        <strong>{linePayableLabel(furnitureVisitFee.id)}</strong>
      </div>
    </section> : null}
    {boundedBuilder ? <>
      {!catalogue.data ? <p className="estimate-notice" role="status">Current Configuration is unavailable. Saved lines are shown from this estimate's snapshot.</p> : null}
      {measureDraft && requiredSelection?.recovery.length ? <RequiredItemRecovery
        selection={requiredSelection} busy={!editable || publicationBusy || saved.isFetching || catalogue.isFetching || recommendations.isFetching}
        onRefresh={() => void refreshAvailableItems()}
        onReview={(id, source) => {
          setRecommendationPopupByRoom(current => ({ ...current, [id]: false }));
          setActiveRoomId(id);
          setReviewTarget({ roomId: id, mainLineId: source });
          const item = configuredLines.find(line => line.roomId === id && line.mainLineId === source);
          if (item) setNotice("Review " + item.mainLineName + " in " + item.roomName + ".");
        }}
        onResolve={line => {
          if (!editable || submissionInFlight.current || saved.isFetching || !catalogue.data || catalogue.isFetching || recommendations.isFetching) return;
          if (!selectedMainBasketIds.has(line.mainBasketId)) recommendationAddedBasketIds.current.add(line.mainBasketId);
          setActiveRoomId(line.roomId);
          setSelectedMainBasketIds(ids => new Set(ids).add(line.mainBasketId));
          setMainBasketClassifications(previous => previous.has(line.mainBasketId)
            ? previous : new Map(previous).set(line.mainBasketId, "standard"));
          setConfiguredLines(previous => {
            const selected = { ...line, tierPending: false };
            return previous.some(item => item.key === line.key)
              ? previous.map(item => item.key === line.key && !item.included ? selected : item) : [...previous, selected];
          });
        }} /> : null}
      <EstimateBuilderArea>
        <ConfiguredEstimateBuilder
          planPreviews={measuredRoom && roomGeometry(measuredRoom).floor != null ? planPreviews : undefined}
          furnitureCounts={furnitureCounts}
          planFurniture={reviewSales && measuredRoom && activeFurniture ? <PlanFurnitureRows
            key={measuredRoom.id + activeFurniture.uploadedAt} room={measuredRoom} items={activeFurniture.items}
            disabled={roomControlsDisabled || publicationBusy || saved.isFetching || estimateVersionConflict}
            requestDisabled={Boolean(missingDraft)}
            onChange={(kind, quantity) => updateRoom(measuredRoom.id, {
              planFurniture: { ...activeFurniture, items: activeFurniture.items.map(row => row.kind === kind ? { ...row, quantity } : row) }
            })}
            onRequest={draft => setMissingDraft(current => current ?? draft)} /> : undefined}
          onRequestMissingItem={reviewSales ? setMissingDraft : undefined}
          reviewTarget={reviewTarget}
          onReviewHandled={() => setReviewTarget(undefined)}
          salesMeasurements={salesMeasurements}
          filterUnpricedItems={draftEditable && !historical}
          itemPresentation={browseSalesCatalogue ? "catalogue" : "selected"}
          browseMainBasketIds={browseSalesCatalogue ? browseMainBasketIds : undefined}
          onBrowseRecommendationBasket={browseSalesCatalogue ? browseRecommendationBasket : undefined}
          recommendationPopup={browseSalesCatalogue ? {
            open: recommendationPopupByRoom[activeRoomId], footerRef,
            onOpenChange: open => setRecommendationPopupByRoom(current => current[activeRoomId] === open ? current : { ...current, [activeRoomId]: open })
          } : undefined}
          onUpdateAvailableLine={updateAvailableLine}
          navigation={revisionNavigation}
          viewState={builderViewState}
          onViewStateChange={setBuilderViewState}
          rooms={builderRooms}
          activeRoomId={activeRoomId}
          onSelectRoom={setActiveRoomId}
          catalogue={catalogue.data ?? { items: [], ineligibleLineCount: 0 }}
          selectedMainBasketIds={selectedMainBasketIds}
          mainBasketClassifications={mainBasketClassifications}
          lines={configuredLines}
          materialDemandByLine={saved.data?.materialDemandByLine}
          onUpdateLine={updateConfiguredLine}
          renderCustomCostingAction={renderCustomCostingAction}
          getTierComparison={getTierComparison}
          tierSuggestionContext={JSON.stringify([actorId, auth.reviewSession?.id, auth.user?.role, leadId])}
          onAddLine={addConfiguredLine}
          onRemoveSubBasket={requestSubBasketRemoval}
          onRefreshAvailableItems={() => void refreshAvailableItems()}
          refreshingAvailableItems={catalogue.isFetching || saved.isFetching}
          availableItemsState={catalogue.isError ? "error" : catalogue.isFetching ? "loading" : "ready"}
          roomTotal={roomDisplayTotal} payables={linePayables} savedGrossRates={savedGrossRates}
          roomIcons={roomIcons}
          moneyPaise={moneyPaise}
          editable={editable && !salesRevision}
          pricingModeEditable={pricingModeEditable && !salesRevision}
          recommendationMode={draftEditable ? "probable" : "required"}
          requiredBy={requiredBy}
          requiredRecommendationIssue={requiredRecommendationIssue}
          optionalContextByTarget={optionalContextByTarget}
          recommendationSourceCount={recommendationSources.length + recommendationSourcePartition.historical.length + Number(recommendationSourcePartition.outdatedDraft)}
          recommendationState={recommendationState}
          recommendationView={recommendationView}
          recommendationContextKey={JSON.stringify([actorId, leadId, activeRoomId, recommendationSelectionByRoom[activeRoomId] ?? 0])}
          excludedReviewKeys={new Set([...invalidConfiguredLines, ...changedUomConfiguredLines, ...unavailableConfiguredLines, ...legacyIncompatibleConfiguredLines]
            .filter(line => line.persistedId && !line.included).map(line => line.key))}
          reviewContextKey={JSON.stringify([actorId, leadId, saved.data?.version ?? null])}
          onRetryRecommendations={() => void recommendations.refetch()}
          onSelectRecommendedLine={selectRecommendedLine}
          onRemoveRecommendedLine={removeRecommendedLine}
        />
      </EstimateBuilderArea>
      {reviewSales && measuredRoom && <MeasuredWorkSuggestions key={measuredRoom.id} room={measuredRoom}
        work={additionalWork} disabled={!editable || publicationBusy || saved.isFetching || estimateVersionConflict || Boolean(missingDraft)}
        onRequest={draft => setMissingDraft(current => current ?? draft)} />}
      {reviewSales && <EstimateItemReviewPanel reviews={itemReviews} lines={configuredLines} rooms={rooms}
        editable={editable && !publicationBusy && !saved.isFetching && !estimateVersionConflict && !salesRevision}
        needsSave={hasUnsavedChanges || !estimateId} missingDraft={missingDraft} onMissingDraftChange={setMissingDraft}
        onReviewLine={(roomId, mainLineId) => {
          setActiveRoomId(roomId);
          setReviewTarget({ roomId, mainLineId });
        }}
        onMatch={(target, roomId) => {
          const room = rooms.find(item => item.id === roomId);
          const fresh = room && catalogue.data && createConfiguredLine(catalogue.data, room, target);
          if (!fresh || fresh.revisionId !== target.revisionId) {
            setNotice("This match is no longer current. Refresh available items and request a new match.");
            return false;
          }
          const added = addConfiguredLine(target, roomId);
          if (added) {
            setActiveRoomId(roomId);
            setReviewTarget({ roomId, mainLineId: target.mainLineId });
          }
          return added;
        }} />}
    </> : null}
    {!designerChange && !historical && tab === "builder" && builderLines.length ? <div className={!boundedBuilder ? secondaryViewClass : "estimate-workspace__secondary-view estimate-workspace__secondary-view--without-revisions"}>{!boundedBuilder && hasRevisionNavigation ? <aside className="estimate-workspace__revision-rail">{revisionNavigation}</aside> : null}<section aria-label="Earlier catalogue items"><h2>Earlier catalogue items</h2><EstimateBuilder
      rooms={builderRooms}
      activeRoomId={activeRoomId}
      onSelectRoom={setActiveRoomId}
      sections={builderSections}
      roomIcons={roomIcons}
      lines={builderLines}
      onUpdateLine={handleBuilderLineUpdate}
      roomTotal={roomTotal}
      money={money}
      editable={editable && !salesRevision}
    /></section></div> : null}
    {!historical && tab === "summary" ? <div className={secondaryViewClass}>{hasRevisionNavigation ? <aside className="estimate-workspace__revision-rail">{revisionNavigation}</aside> : null}<section className="estimate-panel estimate-summary"><h2>Estimate summary</h2><p>Room amounts include GST.</p>{rooms.map((room) => <div className="estimate-summary-row" key={room.id}><span><RoomIcon typeId={room.typeId} /> <strong>{room.label}</strong><small>{selectedItemCountLabel(lines.filter((line) => !isFurnitureVisitFeeLine(line) && line.roomName === room.label && line.included).length + configuredLines.filter((line) => line.roomId === room.id && line.included).length)}</small></span><strong>{roomTotalLabel(room.id)}</strong></div>)}{furnitureVisitFee ? <div className="estimate-summary-row"><strong>{furnitureVisitFee.specification}</strong><strong>{linePayableLabel(furnitureVisitFee.id)}</strong></div> : null}{hasMissingRate ? <p role="status">Total incomplete: enter the selling rate for {selectedItemCountLabel(incompleteConfiguredLines.length)}.</p> : null}{invalidSelectedAmountCount ? <p role="status">Total incomplete: correct the quantity or price for {selectedItemCountLabel(invalidSelectedAmountCount)}.</p> : null}<div className="estimate-total-card">{tentativeVendorTotal !== null ? <span>Tentative vendor price (no GST) <strong>{tentativeVendorTotal}</strong></span> : null}{!legacyPmc && <><span>Sub-total <strong>{totalLabel(totals.subtotal)}</strong></span><span>{gstLabel} <strong>{totalLabel(totals.gst)}</strong></span></>}{roundOffPaise !== undefined && (useSavedTotals || !hasIncompleteConfiguredTotal) ? <span>Round off <strong>{roundOffPaise < 0 ? "−" : roundOffPaise > 0 ? "+" : ""}{moneyPaise(Math.abs(roundOffPaise))}</strong></span> : null}<span>{payableLabel} <strong>{totalLabel(totals.total)}</strong></span></div></section></div> : null}
    {!historical && tab === "proposal" ? <div className={secondaryViewClass}>
      {hasRevisionNavigation ? <aside className="estimate-workspace__revision-rail">{revisionNavigation}</aside> : null}
      <section className="estimate-panel estimate-proposal">
        <header><p className="eyebrow">Lisno interior proposal</p>
          <h2>{leadItem.projectName}</h2><p>Prepared for {leadItem.clientName}</p>
          <p>Item prices and amounts include {gstLabel}.</p>
        </header>
        {rooms.map((room) => <article key={room.id}>
          <h3><RoomIcon typeId={room.typeId} /> {room.label}</h3>
          {selectedLines.filter((line) => !isFurnitureVisitFeeLine(line) && !(line.persistedId && hiddenFromProposal.has(line.persistedId)) && line.roomName === room.label).map((line) => <div key={line.id}>
            <span>{catalogueRows.find((row) => row.id === line.catalogueId)?.description ?? line.catalogueId}<small>{line.specification} · {line.quantity} {line.unit}</small></span>
            <strong>{linePayableLabel(line.id)}</strong>
          </div>)}
          {selectedConfiguredLines.filter(line => line.roomId === room.id && !(line.persistedId && hiddenFromProposal.has(line.persistedId))).map(renderConfiguredProposalLine)}
        </article>)}
        {furnitureVisitFee ? <article><h3>Services</h3><div><span>{furnitureVisitFee.specification}<small>{furnitureVisitFee.quantity} {furnitureVisitFee.unit}</small></span><strong>{linePayableLabel(furnitureVisitFee.id)}</strong></div></article> : null}
        {hasMissingRate ? <p role="status">This proposal is incomplete until every selected item has a selling rate.</p> : null}
        {invalidSelectedAmountCount ? <p role="status">This proposal is incomplete until the highlighted quantities or prices are corrected.</p> : null}
        <div className="estimate-total-card">
          {tentativeVendorTotal !== null ? <span>Tentative vendor price (no GST) <strong>{tentativeVendorTotal}</strong></span> : null}
          {!legacyPmc && <><span>Sub-total <strong>{totalLabel(totals.subtotal)}</strong></span><span>{gstLabel} <strong>{totalLabel(totals.gst)}</strong></span></>}
          {roundOffPaise !== undefined && (useSavedTotals || !hasIncompleteConfiguredTotal) ? <span>Round off <strong>{roundOffPaise < 0 ? "−" : roundOffPaise > 0 ? "+" : ""}{moneyPaise(Math.abs(roundOffPaise))}</strong></span> : null}
          <span>{payableLabel} <strong>{totalLabel(totals.total)}</strong></span>
        </div>
        {saved.data && reviewSales ? <EstimateProposalTerms estimate={saved.data} needsSave={hasUnsavedChanges} pricesPending={Boolean(itemReviewBlocker || hasIncompleteConfiguredTotal)}
          editable={editable && !publicationBusy && !saved.isFetching && !estimateVersionConflict && !salesRevision}
          onSaved={scopeConfirmed} /> : <p className="estimate-terms">Save the estimate to review its scope and validity.</p>}
      </section>
    </div> : null}
    {historical && tab !== "configure" ? <EstimateBuilderArea className="estimate-workspace__history-area">
      {selectedSnapshot ? <EstimateRevisionView revision={selectedSnapshot} view={tab} activeRoomId={historicalRoomId} onSelectRoom={setHistoricalRoomId} navigation={revisionNavigation} /> : <div className={secondaryViewClass}>{hasRevisionNavigation ? <aside className="estimate-workspace__revision-rail">{revisionNavigation}</aside> : null}<div className="estimate-workspace__history-state">
        {historyDenied ? <div role="alert"><p>This revision is no longer available for your current access.</p><button type="button" className="button button--secondary" disabled={revisions.isFetching || saved.isFetching || lead.isFetching} onClick={() => void retryRevisionHistory()}>Retry revisions</button></div> : historicalDetail.isError || historicalDetail.isSuccess && !selectedSnapshot ? <div role="alert"><p>The selected revision could not be loaded.</p><button type="button" className="button button--secondary" onClick={() => void historicalDetail.refetch()}>Retry revision</button></div> : <p role="status">Loading selected revision…</p>}
      </div></div>}
    </EstimateBuilderArea> : null}
    {!historical && tab !== "configure" && !isExistingRevision ? <footer ref={footerRef} className={`estimate-workspace__footer${checklistRequired ? " estimate-workspace__footer--sales" : ""}`}>
      <div>
        <strong>{pricingPending ? displayedAmount : displayedAmount === "Incomplete" ? "Total incomplete" : `${displayedAmount} total incl. GST`}</strong>
        <span>{!pricingPending && <>{includedItemCount} selected line {includedItemCount === 1 ? "item" : "items"} across {rooms.length} {rooms.length === 1 ? "room" : "rooms"} · </>}
          {unpricedPieces > 0 && <>{unpricedPieces} unpriced furniture {unpricedPieces === 1 ? "piece" : "pieces"} · </>}
          {saved.data?.status?.replaceAll("_", " ") ?? "draft"}</span>
        {(draftEditable || saved.data?.status === "ready_for_client" || publicationFeedback?.message) && feedbackReason ? <div id={submitBlockerId} ref={publicationFeedbackRef} tabIndex={-1}
          className="estimate-submit-blocker" role={publicationFeedback ? "alert" : "status"}>
          <p>{feedbackReason}</p>
          {publicationFeedback && !publicationBusy && !saveOutcomeUnknown && !estimateVersionConflict && !revisionMismatch &&
            (saved.isError || revisionError || !canStartSubmission && !(quotationApprovalState === "initial_current" && !hasUnsavedChanges) || requirements.isError)
            ? <button type="button" className="button button--secondary" onClick={() => {
              void saved.refetch(); void lead.refetch();
              if (revisionRequired && lead.data?.projectId) void revision.refetch();
              if (collaborative && lead.data?.projectId) void requirements.refetch();
            }}>Refresh estimate access</button> : null}
        </div> : null}
      </div>
      <div className="estimate-actions">
        {salesPdfAction}
        {reviewableDraft ? <button type="button" ref={savedDraftTriggerRef} className="button button--secondary" disabled={!canReviewSavedDraft}
          onClick={() => { if (canReviewSavedDraft) setReviewedDraftVersion(reviewableDraft.version); }}>Review saved draft</button> : null}
        {draftEditable && (!designer || designerChange) ? <button type="button" className="button button--secondary" disabled={saveDisabled || Boolean(designerChange && !hasUnsavedChanges)} onClick={() => save.mutate()}>{save.isPending ? "Saving…" : "Save draft"}</button> : null}
        {!managedAdditionFlow && draftEditable && (!designerChange || saved.data?.status !== "ready_for_client") && (canPublish || checklistRequired || designer) ? <button type="button" className="button button--primary estimate-continue" aria-busy={submit.isPending || undefined} aria-describedby={feedbackReason ? submitBlockerId : undefined} onClick={event => requestPublication("submit", event.currentTarget)}>{submit.isPending ? "Submitting…" : designerChange ? "Send to Client" : checklistRequired || designer ? "Submit" : quotationWorkflow ? lifecycle?.phase === "post" ? "Send revised quotation to Client" : "Approve and send to client" : lifecycle?.phase === "post" ? "Submit final estimate" : collaborative ? "Submit pre-estimate" : "Submit estimate"}</button> : null}
        {!managedAdditionFlow && saved.data?.status === "ready_for_client" && canPublish ? <button type="button" className="button button--primary" aria-busy={sendToClient.isPending || undefined} aria-describedby={feedbackReason ? submitBlockerId : undefined} onClick={event => requestPublication("send", event.currentTarget)}>{sendToClient.isPending ? "Submitting…" : designerChange ? "Send to Client" : designer ? "Submit" : quotationWorkflow && lifecycle?.phase === "pre" ? "Approve and send to client" : quotationWorkflow ? "Send revised quotation to Client" : "Send to client"}</button> : null}
      </div>
    </footer> : null}
    {historical && tab !== "configure" ? <footer className="estimate-workspace__footer"><div><strong aria-label={`Estimate amount including GST: ${displayedAmount}`}>{displayedAmount}<small className="estimate-workspace__amount-label" aria-hidden="true">incl. GST</small></strong><span>{selectedSnapshot ? `${estimateRevisionLabel(selectedSnapshot)} · Read-only` : "Saved revision · Read-only"}</span></div><div className="estimate-actions">{salesPdfAction}<button type="button" className="button button--secondary" onClick={returnToCurrent}>Return to current estimate</button><button type="button" className="button button--primary" disabled={!selectedSnapshot || downloadingRevisionId !== null} onClick={() => void downloadSelectedRevision()}>{downloadingRevisionId === selectedRevisionId ? "Downloading…" : "Download revision"}</button></div></footer> : null}
    {historical && revisionDownloadError ? <p role="alert" className="estimate-notice estimate-notice--error">{revisionDownloadError}</p> : null}
    {discardAdditionOpen ? <Dialog title="Discard this saved addition?" description="This removes the proposed item from the working estimate. The Client-approved amount stays active."
      busy={discardAddition.isPending} onClose={() => setDiscardAdditionOpen(false)} returnFocusRef={discardAdditionTrigger}>
      {discardAddition.isError ? <p role="alert">{discardAddition.error.message}</p> : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" disabled={discardAddition.isPending} onClick={() => setDiscardAdditionOpen(false)}>Cancel</Button>
        <Button disabled={!canDiscardAddition} onClick={discardSavedAddition}>Discard addition</Button>
      </div>
    </Dialog> : null}
    {costingLine ? <CustomCostingDialog lineName={costingLine.mainLineName} roomName={costingLine.roomName}
      estimateId={estimateId || undefined} workspaceQuery={customCosting} hasUnsavedChanges={hasUnsavedChanges}
      disabled={costingLocked || !costingLine.included || !configuredLineIsCustom(costingLine)}
      onClose={() => setCostingLineKey(null)} returnFocusRef={costingTriggerRef} fallbackFocusRef={workspaceRef} /> : null}
    {drawerCloseDialog}
    <EstimateNavigationGuard dirty={hasUnsavedChanges || saveOutcomeUnknown} busy={publicationBusy} saveDisabled={saveDisabled || isExistingRevision && !privateDrafts} onSave={saveBeforeNavigation} />
    {!historical ? <>
    {pendingPublication ? <EstimateSubmissionChecklist action={pendingPublication.action} submissionEffect={submissionEffect}
      busy={submit.isPending || sendToClient.isPending}
      canConfirm={pendingPublication.context === publicationContext && (pendingPublication.action === "submit" ? submitAllowed : sendAllowed)}
      blockingReason={(pendingPublication.action === "submit" ? submitBlockingReason : sendBlockingReason) ?? undefined}
      returnFocusRef={publicationTriggerRef} fallbackFocusRef={workspaceRef}
      onClose={() => { if (!publicationInFlight.current) setPendingPublication(null); }} onConfirm={confirmPublication} /> : null}
    {pendingRemoval ? <Dialog title={`Remove ${pendingRemoval.label}?`} eyebrow="Estimate selection" role="alertdialog"
      description={pendingRemoval.kind === "sub" ? "All selected items in this Sub Basket will be removed from this room. Save the draft to keep this change." : "All selected items in this Main Basket selection will be removed across the estimate's rooms. Save the draft to keep this change."}
      busy={save.isPending || submit.isPending} fallbackFocusRef={workspaceRef} onClose={() => setPendingRemoval(null)}>
      <div className="ui-dialog__actions"><button type="button" className="button button--secondary" onClick={() => setPendingRemoval(null)}>Keep items</button><button type="button" className="button button--primary" disabled={!editable || save.isPending || submit.isPending} onClick={confirmRemoval}>Remove from estimate</button></div>
    </Dialog> : null}
    {saveOutcomeUnknown ? <div role="alert" className="estimate-notice estimate-notice--error"><p>The save response could not be confirmed. Your edits are preserved. Verify the saved estimate before saving again.</p><button type="button" className="button button--secondary" disabled={saved.isFetching} onClick={() => void verifySaveOutcome()}>Verify saved estimate</button><button type="button" className="button button--secondary" disabled={saved.isFetching} onClick={() => void reloadSavedEstimate()}>Reload saved estimate (discard edits)</button></div> : null}
    {invalidComponentLines.length ? <p className="estimate-notice estimate-notice--error" role="alert">Choose valid In-house components for every included In-house line before saving.</p> : null}
    {invalidDimensionLines.length ? <p className="estimate-notice estimate-notice--error" role="alert">Complete and confirm the required dimensions before saving.</p> : null}
    {componentPricingPending ? <p className="estimate-notice" role="status">{draftComponentPricingPending
      ? "Complete the In-house component calculation before saving or submitting."
      : "Resolve the unavailable In-house items before submitting."}</p> : null}
    {invalidConfiguredLines.length ? <p className="estimate-notice estimate-notice--error" role="alert">Correct the highlighted rate or quantity before saving.</p> : null}
    {unavailableConfiguredLines.length ? <p className="estimate-notice estimate-notice--error" role="alert">A Main Line is no longer available in Configuration. {unavailableDraftLines.length
      ? "Refresh available items or remove it before saving." : "It can stay in the draft. Refresh available items or remove it before submitting."}</p> : null}
    {changedUomConfiguredLines.length ? <p className="estimate-notice estimate-notice--error" role="alert">Configuration changed a line's unit. Re-enter its quantity in the builder before saving.</p> : null}
    {legacyIncompatibleConfiguredLines.length ? <p className="estimate-notice estimate-notice--error" role="alert">{catalogue.data?.readyNonActiveSupported === false ? "This catalogue service cannot save temporary items yet. Keep this estimate open and refresh after the service is updated." : "Refresh available items before saving temporary items in this estimate."}</p> : null}
    {stalePlan && <div className="estimate-notice estimate-notice--error" role="alert">
      <p>The floor plan changed elsewhere. Copy any furniture counts you need before refreshing. Your estimate lines will stay in place.</p>
      <button type="button" className="button button--secondary" disabled={lead.isFetching || publicationBusy}
        onClick={async () => {
          const current = await lead.refetch();
          if (!current.isSuccess) return;
          save.reset();
          submit.reset();
          setNotice(current.data.floorPlan ? "Use Documents and brief to read the replacement floor plan." : "The floor plan was removed.");
        }}>Refresh floor plan</button>
    </div>}
    {!stalePlan && (estimateVersionConflict && !saveOutcomeUnknown ? <div className="estimate-notice estimate-notice--error" role="alert"><p>This estimate changed elsewhere. Reload the latest saved estimate before editing it again.</p><p>Your local edits are preserved. Review or copy them before reloading.</p><button type="button" className="button button--secondary" onClick={() => void reloadSavedEstimate()}>Reload saved estimate (discard edits)</button></div> : [save.error, submit.error].some((error) => error instanceof ApiError && ["ESTIMATE_CATALOGUE_CHANGED", "ESTIMATE_UOM_CHANGED", "ESTIMATE_CONFIGURATION_UNAVAILABLE", "ESTIMATE_CONFIGURATION_CHANGED"].includes(error.code)) ? <div className="estimate-notice estimate-notice--error" role="alert"><p>Configuration changed since you opened this estimate. Refresh available items and check the selected lines before saving.</p><button type="button" className="button button--secondary" onClick={() => void refreshAvailableItems()}>Refresh catalogue</button></div> : save.isError || submit.isError || sendToClient.isError ? <p className="estimate-notice estimate-notice--error" role="alert"><span>{submit.isError && submissionSaved ? "Your changes are saved, but submission could not be confirmed. Check the latest estimate and retry Submit if it is still editable." : "The estimate action could not be completed. Check the current workflow state and try again."}</span>{[save.error, submit.error, sendToClient.error].find((error): error is Error => error instanceof Error)?.message ? <span> {[save.error, submit.error, sendToClient.error].find((error): error is Error => error instanceof Error)!.message}</span> : null}</p> : null)}{retryError ? <p className="estimate-notice estimate-notice--error" role="alert">{retryError}</p> : null}{notice ? <p className="estimate-notice" role="status">{notice}</p> : null}
    </> : null}
    </section>
  </>;
}

export function SavedDraftEstimateSummary({ draft }: { draft: EstimateDraft }) {
  const lines = draft.lineItems.filter(line => line.included);
  const storedMoney = (paise?: number | null, rupees?: number | null) => {
    const amount = paise === undefined && rupees != null ? Math.round(rupees * 100) : paise;
    return typeof amount === "number" && Number.isSafeInteger(amount) && amount >= 0 ? moneyPaise(amount) : "Unavailable";
  };
  return <>
    {lines.length ? <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Saved estimate items">
      <table className="w-full border-collapse text-left">
        <thead><tr className="border-b border-[var(--color-border)]">
          <th scope="col" className="p-2">Item</th>
          <th scope="col" className="p-2">Room</th>
          <th scope="col" className="p-2">Quantity</th>
          <th scope="col" className="p-2">Rate before GST</th>
          <th scope="col" className="p-2">Amount before GST</th>
        </tr></thead>
        <tbody>{lines.map((line, index) => <tr key={line.id ?? index} className="border-b border-[var(--color-border)]">
          <th scope="row" className="p-2">{line.source === "configuration" ? line.mainLineName : isFurnitureVisitFeeLine(line) ? line.specification : catalogueRows.find(row => row.id === line.catalogueId)?.description ?? line.catalogueId}</th>
          <td className="p-2">{line.roomName}</td>
          <td className="p-2">{Number.isFinite(line.quantity) ? `${line.quantity} ${line.source === "configuration" ? line.previousUomName ?? line.uomName : line.unit}` : "Unavailable"}</td>
          <td className="p-2">{storedMoney(line.source === "configuration" ? line.ratePaise : undefined, line.rate)}</td>
          <td className="p-2">{storedMoney(line.amountPaise, line.amount)}</td>
        </tr>)}</tbody>
      </table>
    </div> : <p>No saved estimate items.</p>}
    <div className="estimate-total-card"><span>Total including GST <strong>{storedMoney(draft.totalPaise, draft.total)}</strong></span></div>
  </>;
}

function PmcProposalAmounts({ line }: { line: ConfiguredLineDraft }) {
  const margin = configuredPmcMargin(line);
  if (!margin || margin.vendorAmountPaise === undefined) return <small>PMC pricing unavailable</small>;
  return <small>Tentative vendor price (no GST): {moneyPaise(margin.vendorAmountPaise)} · PMC Maximum: {margin.pmcMarginBps / 100}%</small>;
}
