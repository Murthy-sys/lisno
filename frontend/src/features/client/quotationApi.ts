import type { RoomCategoryId } from "../../../../shared/estimation/estimateRoomOptions";
import type { EstimateDimensions } from "../../../../shared/estimation/estimateDimensions";
import type { KnowledgeModeTier } from "../../../../shared/knowledge/knowledgeModeTiers";
import { apiClient } from "../../api/client";
import type { EstimateDraft, EstimatePricingMode, EstimateStatus } from "../leads/leadsApi";
import type { CurrentQuotationApprovalStatus } from "../../api/types";
import type { EstimateTierChoice, EstimateTierLine, EstimateTierSource, EstimateTiersDetail } from "./estimateTiersApi";

/** Additive grouping fields are optional while older servers/fixtures remain readable. */
export interface QuotationGrouping {
  mainBasketId?: string;
  mainBasketName?: string;
  subBasketId?: string | null;
  subBasketName?: string | null;
}
export interface QuotationGroup {
  mainBasketId: string;
  subBasketId: string | null;
  roomId: string | null;
  includedCount: number;
  sourceToken: string;
}
export interface QuotationBasket {
  id: string;
  name: string;
  subBaskets: Array<{ id: string; name: string }>;
}
export interface QuotationLine extends EstimateTierLine, QuotationGrouping {
  roomMismatch?: boolean;
  classification?: "standard" | "special";
  pricingModeChoices?: QuotationPricingModeChoice[];
  roomId: string;
  included: boolean;
  source: EstimateTierSource | null;
  /** Omitted when safe projection cannot expose every stored origin. Never infer a cascade from omission. */
  recommendationSourceMainLineIds?: string[];
}
export interface QuotationSetupRoom {
  id: string;
  typeId: string | null;
  label: string;
  length: number | null;
  width: number | null;
  sqft: number;
  canRemove: boolean;
  removalBlockedReason: string | null;
}
export interface QuotationSetup {
  propertyType: string;
  bedroomCount: number | null;
  rooms: QuotationSetupRoom[];
  selectedMainBasketIds: string[];
  sourceToken: string;
  canConfigure: boolean;
}
export interface QuotationSetupBasket {
  id: string;
  name: string;
  subBaskets: Array<{ id: string; name: string; mainLineCount: number; temporaryItemCount: number }>;
  directTemporaryItemCount: number;
  canSelect: boolean;
  canRemove: boolean;
  removalBlockedReason: string | null;
}
export interface QuotationSetupCatalogue {
  projectId: string;
  estimateId: string;
  estimateVersion: number;
  setup: QuotationSetup;
  baskets: QuotationSetupBasket[];
}
export interface QuotationConfigureOperation {
  kind: "configure";
  sourceToken: string;
  propertyType: string;
  bedroomCount: number | null;
  rooms: Array<Pick<QuotationSetupRoom, "id" | "typeId" | "label" | "length" | "width">>;
  selectedMainBasketIds: string[];
}
export interface QuotationDetail extends Omit<EstimateTiersDetail, "lines">, CurrentQuotationApprovalStatus {
  readonly projectNumber?: string | null;
  /** Absence on older responses must not enable pricing-mode edits. */
  canChangePricingMode?: boolean;

  workflowVersion: 3;
  phase: "pre" | "post";
  status: EstimateStatus;
  pricedRevision: number;
  rooms: Array<{ id: string; name: string; typeId?: string | null }>;
  reviewState: "draft" | "awaiting_staff_review" | "ready_for_approval" | "approved";
  lines: QuotationLine[];
  excludedLines?: QuotationLine[];
  baskets?: QuotationBasket[];
  groups?: QuotationGroup[];
  /** Absent on older servers. Never infer editable setup from the visible line list. */
  setup?: QuotationSetup;
}
export interface QuotationPricingModeChoice {
  pricingMode: EstimatePricingMode;
  choices: EstimateTierChoice[];
}
export interface QuotationCandidate extends QuotationGrouping {
  priceReview?: "pending";
  applicableRoomCategories?: readonly RoomCategoryId[];
  classification?: "standard" | "special";
  pricingModeChoices?: QuotationPricingModeChoice[];
  mainLineId: string;
  name: string;
  source: EstimateTierSource;
  pricingMode: EstimateTierLine["pricingMode"];
  modeTier: KnowledgeModeTier;
  dimensionsMandatory: boolean;
  dimensionRule: EstimateTierLine["dimensionRule"];
  uomName: string;
  choices: EstimateTierChoice[];
}
export type QuotationLineOperation = {
  kind: "add"; mainLineId: string; roomId: string; source: EstimateTierSource;
  quantity: number; modeTier: KnowledgeModeTier; dimensions?: EstimateDimensions;
  pricingMode?: EstimatePricingMode;
  selectedInHouseComponentIds?: string[];
  recommendationSourceMainLineIds?: string[];
} | {
  kind: "update"; lineItemId: string; source: EstimateTierSource;
  quantity?: number; modeTier?: KnowledgeModeTier; dimensions?: EstimateDimensions;
  pricingMode?: EstimatePricingMode;
  selectedInHouseComponentIds?: string[]; included?: boolean;
  recommendationSourceMainLineIds?: string[];
} | {
  kind: "exclude_group";
  mainBasketId: string;
  subBasketId: string | null;
  roomId: string | null;
  sourceToken: string;
};
export interface QuotationTierGroupOperation {
  kind: "set_group_tier";
  mainBasketId: string;
  subBasketId: string | null;
  roomId: string;
  sourceToken: string;
  modeTier: KnowledgeModeTier;
  componentSelections?: Array<{ lineItemId: string; selectedInHouseComponentIds: string[] }>;
}
export type QuotationOperation = QuotationLineOperation | QuotationConfigureOperation | QuotationTierGroupOperation;
export interface QuotationRevision {
  estimateId: string;
  estimateVersion: number;
  pricedRevision: number;
  status: EstimateStatus;
  phase: "pre" | "post";
}
export interface QuotationCandidateFilters {
  roomId?: string;
  mainBasketId?: string;
  subBasketId?: string;
}
export interface QuotationRecommendationQuery {
  expectedVersion: number;
  roomId: string;
  sources: Array<{ mainLineId: string; source: EstimateTierSource }>;
  limit?: number;
  offset?: number;
}
export interface QuotationRecommendation {
  candidate: QuotationCandidate;
  sourceMainLines: Array<{ mainLineId: string; name: string }>;
  requiresSetup: boolean;
}
export interface QuotationRecommendations {
  projectId: string;
  estimateId: string;
  estimateVersion: number;
  roomId: string;
  /** Current visible required targets can need review even when no new choice is offered. */
  reviewMessage?: string;
  items: QuotationRecommendation[];
  total: number;
  limit: number;
  offset: number;
}
const normalizedRecommendationQuery = (input: QuotationRecommendationQuery) => ({
  ...input, sources: [...input.sources].sort((a, b) => a.mainLineId.localeCompare(b.mainLineId)),
  limit: input.limit ?? 20, offset: input.offset ?? 0
});
export const quotationKeys = {
  all: ["quotation"] as const,
  detail: (projectId: string) => ["quotation", projectId, "detail"] as const,
  setup: (projectId: string) => ["quotation", projectId, "setup"] as const,
  candidates: (projectId: string, estimateVersion: number | null) => ["quotation", projectId, "candidates", estimateVersion] as const,
  items: (projectId: string, search: string, offset: number) => ["quotation", projectId, "items", search, offset] as const,
  revision: (projectId: string) => ["quotation", projectId, "revision"] as const,
  recommendations: (projectId: string, input: QuotationRecommendationQuery, sessionKey?: string) =>
    ["quotation", projectId, "recommendations", sessionKey ?? "current-session", normalizedRecommendationQuery(input)] as const
};
const path = (projectId: string) => `/projects/${encodeURIComponent(projectId)}/quotation`;
export const getQuotation = (projectId: string) => apiClient.get<QuotationDetail>(path(projectId));
export const getQuotationSetup = (projectId: string) => apiClient.get<QuotationSetupCatalogue>(`${path(projectId)}/setup`);
export const getQuotationRevision = (projectId: string) => apiClient.get<QuotationRevision>(`${path(projectId)}/revision`);
export const getQuotationCandidates = (projectId: string, search: string, offset = 0, filters: QuotationCandidateFilters = {}) => {
  const query = new URLSearchParams({ search, limit: "20", offset: String(offset) });
  if (filters.roomId) query.set("roomId", filters.roomId);
  if (filters.mainBasketId) query.set("mainBasketId", filters.mainBasketId);
  if (filters.subBasketId) query.set("subBasketId", filters.subBasketId);
  return apiClient.get<{ items: QuotationCandidate[]; total: number; limit: number; offset: number }>(`${path(projectId)}/items?${query}`);
};
export const getQuotationRecommendations = (projectId: string, input: QuotationRecommendationQuery) =>
  apiClient.post<QuotationRecommendations>(`${path(projectId)}/recommendations/query`, normalizedRecommendationQuery(input));
export const saveQuotation = (projectId: string, expectedVersion: number, operations: QuotationOperation[]) =>
  apiClient.patch<QuotationDetail>(path(projectId), { expectedVersion, operations });
export const unlockQuotation = (estimateId: string, input: { expectedVersion: number; reviewRoundId: string; reason: string; idempotencyKey: string }) =>
  apiClient.post<EstimateDraft>(`/estimates/${encodeURIComponent(estimateId)}/unlock`, input);
