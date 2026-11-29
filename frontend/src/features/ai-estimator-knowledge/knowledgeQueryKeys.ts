import type {
  KnowledgeContextRequest,
  KnowledgeListParams,
  KnowledgePageParams,
  KnowledgePreviewRequest,
  KnowledgeReferenceListParams
} from "./knowledgeApi";
import type {
  KnowledgeMasterType,
  KnowledgeQualityControlOptionKind,
  KnowledgeSpecificationItemNameListParams,
  KnowledgeSectionKey
} from "./knowledgeTypes";
import { normalizeSpecificationItemName } from "../../../../shared/knowledge/knowledgeSpecificationItemNames";
import type { KnowledgeModeConfigurationScope } from "../../../../shared/knowledge/knowledgeModeTiers";

export const knowledgeQueryKeys = {
  all: ["ai-estimator-knowledge"] as const,
  materialOptions: (mainLineId?: string) => mainLineId
    ? ["ai-estimator-knowledge", "material-options", mainLineId] as const
    : ["ai-estimator-knowledge", "material-options"] as const,
  specificationItemNames: () => ["ai-estimator-knowledge", "specification-item-names"] as const,
  specificationItemNameList: (params: KnowledgeSpecificationItemNameListParams = {}) =>
    ["ai-estimator-knowledge", "specification-item-names", {
      search: normalizeSpecificationItemName(params.search ?? ""),
      limit: params.limit ?? 20,
      offset: params.offset ?? 0,
      checkName: normalizeSpecificationItemName(params.checkName ?? "")
    }] as const,
  vendorDetails: () => ["private-procurement-vendors"] as const,
  vendorDetail: (id: string) => ["private-procurement-vendors", id] as const,
  vendorBaseline: (id: string) => ["private-procurement-vendors", id, "allocation-baseline"] as const,
  itemLists: () => ["ai-estimator-knowledge", "items"] as const,
  itemList: (filters: KnowledgeListParams) =>
    ["ai-estimator-knowledge", "items", filters] as const,
  items: () => ["ai-estimator-knowledge", "item"] as const,
  item: (itemId: string) =>
    ["ai-estimator-knowledge", "item", itemId] as const,
  sections: (itemId: string, revisionId: string) =>
    ["ai-estimator-knowledge", "item", itemId, "revision", revisionId, "section"] as const,
  section: (
    itemId: string,
    revisionId: string,
    sectionKey: KnowledgeSectionKey
  ) =>
    [
      "ai-estimator-knowledge",
      "item",
      itemId,
      "revision",
      revisionId,
      "section",
      sectionKey
    ] as const,
  histories: () => ["ai-estimator-knowledge", "history"] as const,
  history: (itemId: string, pagination: Pick<KnowledgePageParams, "limit" | "offset"> = {}) =>
    ["ai-estimator-knowledge", "history", itemId, pagination] as const,
  activationReviews: () =>
    ["ai-estimator-knowledge", "activation-review"] as const,
  activationReview: (itemId: string, revisionId: string) =>
    ["ai-estimator-knowledge", "activation-review", itemId, revisionId] as const,
  subBasketMarginSummaries: (basketId?: string) => basketId
    ? ["ai-estimator-knowledge", "sub-basket-margins", basketId] as const
    : ["ai-estimator-knowledge", "sub-basket-margins"] as const,
  subBasketMargins: (basketId: string, subBasketId: string, modeTier: KnowledgeModeConfigurationScope = "signature") =>
    modeTier === "signature"
      ? ["ai-estimator-knowledge", "sub-basket-margins", basketId, subBasketId] as const
      : ["ai-estimator-knowledge", "sub-basket-margins", basketId, subBasketId, "tier", modeTier] as const,
  subBasketMarginMatrix: (basketId: string, subBasketId: string) =>
    ["ai-estimator-knowledge", "sub-basket-margins", basketId, subBasketId, "matrix", "shared"] as const,
  sharedSubBasketTierMargins: (basketId: string, subBasketId: string, modeTier: KnowledgeModeConfigurationScope) =>
    ["ai-estimator-knowledge", "sub-basket-margins", basketId, subBasketId, "tier", modeTier, "shared"] as const,
  subBasketLists: (basketId?: string) => basketId
    ? ["ai-estimator-knowledge", "sub-baskets", basketId] as const
    : ["ai-estimator-knowledge", "sub-baskets"] as const,
  subBasketDeletionImpacts: (basketId?: string) => basketId
    ? ["ai-estimator-knowledge", "sub-basket-deletion-impact", basketId] as const
    : ["ai-estimator-knowledge", "sub-basket-deletion-impact"] as const,
  subBasketDeletionImpact: (basketId: string, subBasketId: string) =>
    ["ai-estimator-knowledge", "sub-basket-deletion-impact", basketId, subBasketId] as const,
  basketQualities: () => ["ai-estimator-knowledge", "basket-quality"] as const,
  basketQuality: (basketId: string) => ["ai-estimator-knowledge", "basket-quality", basketId] as const,
  qualityControlOptions: (kind?: KnowledgeQualityControlOptionKind) =>
    kind
      ? (["ai-estimator-knowledge", "quality-control-options", kind] as const)
      : (["ai-estimator-knowledge", "quality-control-options"] as const),
  basketLists: () => ["ai-estimator-knowledge", "baskets"] as const,
  basketList: (params: KnowledgeReferenceListParams) =>
    ["ai-estimator-knowledge", "baskets", params] as const,
  basketDeletionImpacts: () =>
    ["ai-estimator-knowledge", "basket-deletion-impact"] as const,
  basketDeletionImpact: (basketId: string) =>
    ["ai-estimator-knowledge", "basket-deletion-impact", basketId] as const,
  mainLineLists: (basketId?: string) =>
    basketId
      ? (["ai-estimator-knowledge", "main-lines", basketId] as const)
      : (["ai-estimator-knowledge", "main-lines"] as const),
  mainLineList: (
    basketId: string,
    params: KnowledgePageParams
  ) => ["ai-estimator-knowledge", "main-lines", basketId, params] as const,
  masterLists: (type?: KnowledgeMasterType) =>
    type
      ? (["ai-estimator-knowledge", "masters", type] as const)
      : (["ai-estimator-knowledge", "masters"] as const),
  masterList: (type: KnowledgeMasterType, params: KnowledgePageParams) =>
    ["ai-estimator-knowledge", "masters", type, params] as const,
  masterCatalog: (type: KnowledgeMasterType) =>
    ["ai-estimator-knowledge", "masters", type, "catalog"] as const,
  vendorDirectoryOverview: () =>
    ["ai-estimator-knowledge", "masters", "vendors", "directory-overview"] as const,
  previews: () => ["ai-estimator-knowledge", "preview"] as const,
  preview: (input: KnowledgePreviewRequest) =>
    ["ai-estimator-knowledge", "preview", input] as const,
  contexts: () => ["ai-estimator-knowledge", "context"] as const,
  context: (input: KnowledgeContextRequest) =>
    ["ai-estimator-knowledge", "context", input] as const
};
