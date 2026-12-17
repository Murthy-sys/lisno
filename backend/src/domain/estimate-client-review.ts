import type { EstimatePmcPaymentSplit, EstimatePmcPaymentSummary } from "./estimate-pmc-payment-split.js";
import type { EstimateComponentPricing, ESTIMATE_COMPONENT_PRICING_BASIS } from "./estimate-component-pricing.js";
import type { EstimateDimensions, EstimateDimensionRule } from "./estimate-dimensions.js";
import type { EstimatePricingMode, EstimateRateSource } from "./estimate-mode-pricing.js";
import type { KnowledgeModeTier } from "./ai-estimator-knowledge-mode-tiers.js";

import { createHash } from "node:crypto";

export const ESTIMATE_DELIVERY_STATUSES = [
  "queued",
  "sent",
  "failed",
  "disabled"
] as const;
export const ESTIMATE_CLIENT_REVIEW_STATUSES = [
  "pending",
  "approved",
  "changes_requested",
  "superseded"
] as const;
export const ESTIMATE_CLIENT_DECISIONS = ["approve", "request_changes"] as const;
export const ESTIMATE_CLIENT_DECISION_SOURCES = [
  "client_portal",
  "admin_proof"
] as const;
export const ESTIMATE_CLIENT_PROOF_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp"
] as const;
export const ESTIMATE_CLIENT_DECISION_NOTE_MAX = 1_000;
export const ESTIMATE_DELIVERY_FAILURE_CODE = /^[A-Z0-9_]{1,64}$/;
export const ESTIMATE_CLIENT_SHA256 = /^[a-f0-9]{64}$/;

export type EstimateDeliveryStatus = (typeof ESTIMATE_DELIVERY_STATUSES)[number];
export type EstimateClientReviewStatus =
  (typeof ESTIMATE_CLIENT_REVIEW_STATUSES)[number];
export type EstimateClientDecision = (typeof ESTIMATE_CLIENT_DECISIONS)[number];
export type EstimateClientDecisionSource =
  (typeof ESTIMATE_CLIENT_DECISION_SOURCES)[number];
export type EstimateClientProofMimeType =
  (typeof ESTIMATE_CLIENT_PROOF_MIME_TYPES)[number];

export type ConfiguredEstimateItemType = "main_line" | "temporary";
export type EstimateClassification = "standard" | "special";
export type EstimateCustomizationType = "standard" | "custom";
export interface SelectedMainBasketClassification {
  mainBasketId: string;
  classification: EstimateClassification;
}
export type ConfiguredEstimateSourceItemStatus = "draft" | "active" | "inactive";
export type ConfiguredEstimateSourceRevisionStatus = "draft" | "active" | "superseded";

/** Historical configured lines have no itemType and always have a real Sub Basket. */
export function configuredEstimateParentIsValid(line: {
  itemType?: unknown;
  subBasketId?: unknown;
  subBasketName?: unknown;
}): boolean {
  if (line.itemType !== undefined && line.itemType !== "main_line" && line.itemType !== "temporary") return false;
  if (line.itemType === "temporary" && line.subBasketId === null && line.subBasketName === null) return true;
  return typeof line.subBasketId === "string" && !!line.subBasketId.trim() &&
    typeof line.subBasketName === "string" && !!line.subBasketName.trim();
}

export interface EstimateClientReviewSnapshot {
  pmcPaymentSummary?: EstimatePmcPaymentSummary;
  proposal?: import("./estimate-proposal.js").EstimateProposalMetadata;
  rooms?: readonly Record<string, unknown>[];
  bedroomCount?: number | null;
  scopes?: readonly string[];
  clientName: string;
  projectName: string;
  location: string;
  propertyType: string;
  lineItems: readonly {
    id?: string | null;
    source?: "legacy" | "configuration";
    itemType?: ConfiguredEstimateItemType;
    /** Client quotation visibility; absent historical values remain visible. */
    clientVisible?: boolean;
    classification?: EstimateClassification;
    customizationType?: EstimateCustomizationType;
    modeTier?: KnowledgeModeTier;
    dimensionsMandatory?: boolean;
    dimensions?: EstimateDimensions;
    dimensionRule?: EstimateDimensionRule | null;
    pricingMode?: EstimatePricingMode;
    pmcVendorPayable?: true;
    pmcPaymentSplit?: EstimatePmcPaymentSplit;
    rateSource?: EstimateRateSource;
    customCostApproval?: import("../contracts/estimate-custom-costing.js").CustomCostApprovalReference;
    selectedInHouseComponentIds?: string[];
    pricingBasis?: typeof ESTIMATE_COMPONENT_PRICING_BASIS;
    componentPricing?: EstimateComponentPricing;
    catalogueId: string;
    roomId?: string;
    roomName: string;
    specification: string | null;
    unit: string;
    rate: number | null;
    ratePaise?: number | null;
    quantity: number;
    included: boolean;
    amount: number | null;
    amountPaise?: number | null;
    mainBasketId?: string;
    subBasketId?: string | null;
    mainLineId?: string;
    revisionId?: string;
    sourceItemStatus?: ConfiguredEstimateSourceItemStatus;
    sourceRevisionStatus?: ConfiguredEstimateSourceRevisionStatus;
    sourceItemVersion?: number;
    sourceRevisionVersion?: number;
    uomId?: string;
    uomCode?: string;
    uomDecimalScale?: number;
    mainBasketName?: string;
    subBasketName?: string | null;
    mainLineName?: string;
    uomName?: string;
    estimateNotes?: readonly string[];
  }[];
  subtotal: number;
  gst: number;
  total: number;
  subtotalPaise?: number;
  gstPaise?: number;
  totalPaise?: number;
  roundOffPaise?: number;
  selectedMainBasketIds?: readonly string[];
  selectedMainBasketClassifications?: readonly SelectedMainBasketClassification[];
}

/** Client-facing projection of the immutable proposal submitted for review. */
export interface ClientPublishedEstimateReview {
  workflowVersion?: 2 | 3;
  phase?: "pre" | "post";
  requirementsVersion?: number;
  id: string;
  version: number;
  estimateVersion: number;
  sendGeneration: number;
  status: EstimateClientReviewStatus;
  submittedAt: string;
  snapshot: EstimateClientReviewSnapshot;
  decisionNote: string | null;
  decidedAt: string | null;
  canDecide: boolean;
  requestedItemChange?: { lineId: string; kind: "add" | "edit" };
}

export interface EstimateClientFeedback {
  note: string;
  occurredAt: string;
  reviewRoundId: string | null;
}

export interface EstimateClientReviewRoundRecord {
  workflowVersion?: 2 | 3;
  pricedRevision?: number;
  sourceDigest?: string;
  submittedById?: string;
  salesApproval?: import("./estimation-lifecycle.js").SalesQuotationApproval | null;
  phase?: "pre" | "post";
  requirementsVersion?: number;
  designReviewRoundId?: string | null;
  designPlanVersion?: number | null;
  designScopeRevision?: number | null;
  id: string;
  estimateId: string;
  leadId: string;
  projectId: string | null;
  estimateVersion: number;
  sendGeneration: number;
  dedupeKey: string;
  recipientEmail: string;
  recipientEmailNormalized: string;
  estimateSnapshot: EstimateClientReviewSnapshot;
  pdfFilename: string;
  pdfMimeType: "application/pdf";
  pdfByteSize: number;
  pdfSha256: string;
  pdfStorageReference: string;
  deliveryStatus: EstimateDeliveryStatus;
  deliveryAttemptGeneration: number;
  deliveryAttemptCount: number;
  deliveryAttemptedAt: Date | null;
  deliveryLeaseExpiresAt: Date | null;
  deliveredAt: Date | null;
  deliveryFailureCode: string | null;
  assignedAdminId: string | null;
  status: EstimateClientReviewStatus;
  decision: EstimateClientDecision | null;
  decisionSource: EstimateClientDecisionSource | null;
  decisionNote: string | null;
  decidedById: string | null;
  decidedAt: Date | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface EstimateClientResponseProofRecord {
  id: string;
  reviewRoundId: string;
  estimateId: string;
  storageReference: string;
  originalFilename: string;
  mimeType: EstimateClientProofMimeType;
  byteSize: number;
  sha256: string;
  uploadedById: string;
  uploadedAt: Date;
}

export interface EstimateClientReviewSummary {
  portalAvailableAt?: string | null;
  id: string;
  sendGeneration: number;
  estimateVersion: number;
  version: number;
  deliveryStatus: EstimateDeliveryStatus;
  deliveryAttemptCount: number;
  deliveredAt: string | null;
  status: EstimateClientReviewStatus;
}

export interface EstimateClientReviewListItem {
  id: string;
  version: number;
  sendGeneration: number;
  project: { id: string; name: string } | null;
  client: { name: string; email: string };
  estimate: { id: string; version: number; total: number };
  assignedAdmin: { id: string; name: string } | null;
  deliveryStatus: EstimateDeliveryStatus;
  deliveryAttemptCount: number;
  deliveryAttemptedAt: string | null;
  deliveredAt: string | null;
  status: EstimateClientReviewStatus;
  decision: EstimateClientDecision | null;
  proofAvailable: boolean;
  createdAt: string;
}

export interface EstimateClientReviewDetail extends EstimateClientReviewListItem {
  estimateSnapshot: EstimateClientReviewSnapshot;
  pdf: {
    filename: string;
    mimeType: "application/pdf";
    byteSize: number;
    sha256: string;
  };
  decisionSource: EstimateClientDecisionSource | null;
  decisionNote: string | null;
  decidedBy: { id: string; name: string } | null;
  decidedAt: string | null;
}

export interface StoredEstimateClientResponseProof {
  storageReference: string;
  originalFilename: string;
  mimeType: EstimateClientProofMimeType;
  byteSize: number;
  sha256: string;
}

export interface ReviewAssignee {
  assignedAdminId: string | null;
  source: "admin_initiator" | "super_admin_fallback";
}

export interface EstimateReviewWorkflowRound {
  id: string;
  estimateVersion: number;
  sendGeneration: number;
  status: EstimateClientReviewStatus;
  decision: EstimateClientDecision | null;
  decidedAt?: string | Date | null;
  createdAt?: string | Date | null;
}

/**
 * Resolves the review identity that represents the Estimate's current workflow
 * state. Estimate versions advance after a decision, but publication rounds do
 * not, so a blanket `version - 1` rule is not valid for pending republications.
 */
export function resolveEstimateReviewRoundId(input: {
  estimateStatus: string;
  estimateVersion: number;
  rounds: readonly EstimateReviewWorkflowRound[];
  approvedReviewRoundId: string | null;
}): string | null {
  if (input.estimateStatus === "client_approved") {
    const approvedId = input.approvedReviewRoundId?.trim();
    return approvedId || null;
  }
  if (!["sent_to_client", "client_changes_requested"].includes(input.estimateStatus)) {
    return null;
  }
  if (!Number.isSafeInteger(input.estimateVersion) || input.estimateVersion < 1) {
    throw new TypeError("Estimate review workflow version is invalid.");
  }
  const candidates = input.rounds.filter((round) => {
    if (input.estimateStatus === "sent_to_client") {
      return round.status === "pending" &&
        round.estimateVersion === input.estimateVersion;
    }
    return round.status === "changes_requested" &&
      round.decision === "request_changes" &&
      (
        round.estimateVersion === input.estimateVersion ||
        round.estimateVersion === Math.max(1, input.estimateVersion - 1)
      );
  }).sort(compareWorkflowRounds);
  return candidates[0]?.id ?? null;
}

function compareWorkflowRounds(
  left: EstimateReviewWorkflowRound,
  right: EstimateReviewWorkflowRound
): number {
  return right.sendGeneration - left.sendGeneration ||
    workflowRoundTime(right) - workflowRoundTime(left) ||
    left.id.localeCompare(right.id);
}

function workflowRoundTime(round: EstimateReviewWorkflowRound): number {
  const value = round.decidedAt ?? round.createdAt;
  if (value == null) return 0;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : 0;
}

export interface StoredDownload {
  filename: string;
  mimeType: "application/pdf" | EstimateClientProofMimeType;
  bytes: Buffer;
}

export function sha256Hex(value: Buffer | string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function buildEstimateClientReviewDedupeKey(input: {
  estimateId: string;
  estimateVersion: number;
  recipientEmailNormalized: string;
}): string {
  return sha256Hex(
    `${input.estimateId}\n${input.estimateVersion}\n${input.recipientEmailNormalized}`
  );
}
