import type { MaterialDemandProjection } from "../../../../shared/knowledge/materialConfigurationEngine";
import { MaterialRequirements } from "../procurement/MaterialRequirements";
import { isMainLineApplicableToRoom } from "../../../../shared/estimation/estimateRoomOptions";
import { calculateEstimateStandardSellingAmountPaise } from "../../../../shared/estimation/estimateProfit";
import { estimatePriceIncludingGst } from "../../../../shared/estimation/estimateGstPresentation";
import { EstimateSubBasketModes } from "../estimates/EstimateSubBasketModes";
import { EstimateSubBasketTierInfo, EstimateTierInfoButton } from "./EstimateSubBasketTierInfo";
import { useEstimateTierSuggestions, type EstimateTierSuggestionGroup, type EstimateTierSuggestionState } from "./useEstimateTierSuggestions";
import type { EstimateTierComparisonInput } from "../estimates/estimateTierComparisonApi";
import { EstimateComponentPricingStatus, EstimateSubBasketAmounts } from "./EstimateComponentBreakdown";
import { EstimateDimensionsFields } from "./EstimateDimensionsFields";
import { KNOWLEDGE_MODE_TIERS, KNOWLEDGE_MODE_TIER_LABELS } from "../../../../shared/knowledge/knowledgeModeTiers";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Dispatch, type SetStateAction } from "react";
import { useConfiguredEstimateViewState, type ConfiguredEstimateViewState } from "./useConfiguredEstimateViewState";
import type { LucideIcon } from "lucide-react";

import { EstimatePricingModeControl } from "../estimates/EstimatePricingModeControl";
import { salesRoomAreaLabel } from "./RoomMeasurements";
import { canLinkDimensions, roomDimensionBasis, suggestedQuantityChange } from "./estimateQuantityResolver";
import { SalesEstimateItemPicker } from "./SalesEstimateItemPicker";
import type { MissingItemDraft } from "./EstimateItemReviewPanel";
import { EstimateSelectionPagination } from "../estimates/EstimateItemPicker";
import type { EstimateRecommendationsPopup } from "../estimates/EstimateRecommendations";
import type { EstimationCatalogue } from "./estimationCatalogueApi";
import type { EstimateClassification, EstimatePricingMode } from "./leadsApi";
import { configuredInHouseGoverned, createConfiguredLine, configuredLineCanInclude, configuredPmcMargin, configuredModeBaseRate, configuredTierPricing, formatRateInput, configuredTierGroupKey, configuredLineInTierGroup, type ConfiguredTierGroupScope, configuredAttributedAmountPaise, configuredUsesComponentPricing, configuredDimensionsIssue, configuredInHouseSelectionIssue, configuredLineAmountPaise, configuredLinePreviewAmountPaise, configuredLowQuantityImpact, configuredLowQuantityPolicyUnavailable, configuredTierUnavailableReason, configuredTierSelectionUnavailableReason, configuredQuantityUnits, parseSellingRate, type ConfiguredLineDraft } from "./configuredEstimate";
import { EstimateInHouseComponents } from "./EstimateInHouseComponents";
import { quantityUnitKind, type QuantityBasis } from "../../../../shared/estimation/roomMeasurements";
import { configuredCustomPriceIsCurrent, configuredLineIsCustom, estimatePricingModeLabels } from "./configuredEstimate";
import { customCostingStateLabels } from "./CustomCostingPanel";
import { EstimatorRecommendations, type RecommendationReadState } from "./EstimatorRecommendations";
import { recommendationTargetIdentity, type RoomRecommendationView, type RecommendedLineTarget } from "./roomRecommendations";
import { EstimateBuilderShell, type EstimateShellBasket } from "../estimates/EstimateBuilderShell";
import { EstimateLineActions, EstimateLineChoice, EstimateLineLayout, EstimateLineTierNotes, EstimateLineTierOptions } from "../estimates/EstimateLineRow";
import { EstimateLineTierDetails } from "../estimates/EstimateLineTierDetails";
import { buildSalesEstimateCatalogue, type SalesEstimateCatalogueRow } from "./salesEstimateCatalogue";
import { estimationLinePricingMode, isEstimationLinePriceVisible } from "./estimationCatalogueVisibility";

interface Room {
  id: string;
  typeId: string;
  label: string;
  sqft: number;
  length?: number | null;
  width?: number | null;
}

type PmcToggleTarget = { pricingMode: EstimatePricingMode; classification: EstimateClassification };
export const getPmcToggleTarget = (line: ConfiguredLineDraft): PmcToggleTarget => line.pricingMode === "pmc"
  ? { pricingMode: "sub_vendor", classification: "standard" }
  : { pricingMode: "pmc", classification: "special" };

const itemCount = (count: number) => `${count} ${count === 1 ? "item" : "items"}`;
const vendorCurrency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });

const unpricedPiecesLabel = (count = 0) => count > 0 ? `${count} unpriced ${count === 1 ? "piece" : "pieces"}` : undefined;

export function ConfiguredEstimateBuilder({
  salesMeasurements = false, planFurniture, furnitureCounts, planPreviews, rooms, activeRoomId, onSelectRoom, catalogue, selectedMainBasketIds, mainBasketClassifications, lines,
  onUpdateLine, getTierComparison, tierSuggestionContext, onRefreshAvailableItems, refreshingAvailableItems, availableItemsState = "ready", roomTotal, payables, savedGrossRates, moneyPaise, editable, pricingModeEditable = editable,
  recommendationSourceCount = 0, recommendationState = "ready", recommendationView = null,
  onRetryRecommendations = () => {}, onSelectRecommendedLine = () => false, onRemoveRecommendedLine = () => false, onAddLine, onRequestMissingItem, recommendationContextKey,
  navigation, viewState, onViewStateChange, onRemoveSubBasket, excludedReviewKeys, reviewContextKey = "current", reviewTarget, onReviewHandled,
  itemPresentation = "selected", onUpdateAvailableLine, recommendationPopup, browseMainBasketIds, onBrowseRecommendationBasket, filterUnpricedItems = editable,
  recommendationMode = "required", requiredBy, requiredRecommendationIssue, optionalContextByTarget, renderCustomCostingAction, materialDemandByLine
}: {
  salesMeasurements?: boolean;
  planFurniture?: ReactNode;
  planPreviews?: readonly SalesEstimateCatalogueRow[];
  furnitureCounts?: ReadonlyMap<string, number>;
  rooms: readonly Room[];
  activeRoomId: string;
  onSelectRoom: (id: string) => void;
  catalogue: EstimationCatalogue;
  selectedMainBasketIds: ReadonlySet<string>;
  mainBasketClassifications?: ReadonlyMap<string, EstimateClassification>;
  lines: readonly ConfiguredLineDraft[];
  materialDemandByLine?: Readonly<Record<string, MaterialDemandProjection>>;
  onRemoveSubBasket?: (scope: { roomId: string; mainBasketId: string; subBasketId: string }) => void;
  onUpdateLine: (key: string, change: Partial<ConfiguredLineDraft>) => void;
  renderCustomCostingAction?: (line: ConfiguredLineDraft) => ReactNode;
  tierSuggestionContext?: string;
  getTierComparison?: (scope: ConfiguredTierGroupScope, lines: readonly ConfiguredLineDraft[]) => {
    target: { kind: "lead" | "project"; id: string }; input: EstimateTierComparisonInput;
  } | undefined;
  onRefreshAvailableItems: () => void;
  refreshingAvailableItems: boolean;
  availableItemsState?: "ready" | "loading" | "error" | "stale";
  roomTotal: (roomId: string) => number | null;
  payables?: ReadonlyMap<string, number>;
  savedGrossRates?: ReadonlyMap<string, number>;
  roomIcons: Record<string, LucideIcon>;
  moneyPaise: (value: number) => string;
  editable: boolean;
  pricingModeEditable?: boolean;
  recommendationSourceCount?: number;
  recommendationState?: RecommendationReadState;
  recommendationView?: RoomRecommendationView | null;
  recommendationContextKey?: string;
  recommendationMode?: "required" | "probable";
  requiredBy?: ReadonlyMap<string, readonly string[]>;
  requiredRecommendationIssue?: string;
  optionalContextByTarget?: ReadonlyMap<string, string>;
  onRetryRecommendations?: () => void;
  onSelectRecommendedLine?: (target: RecommendedLineTarget) => boolean | void;
  onRemoveRecommendedLine?: (target: RecommendedLineTarget) => boolean | void;
  onAddLine?: (target: RecommendedLineTarget) => boolean | void;
  onRequestMissingItem?: (draft: MissingItemDraft) => void;
  navigation?: ReactNode;
  viewState?: ConfiguredEstimateViewState;
  onViewStateChange?: Dispatch<SetStateAction<ConfiguredEstimateViewState>>;
  excludedReviewKeys?: ReadonlySet<string>;
  reviewContextKey?: string;
  reviewTarget?: { roomId: string; mainLineId: string };
  onReviewHandled?: () => void;
  itemPresentation?: "selected" | "catalogue";
  /** Draft discovery remains filtered during temporary edit locks; saved historical views opt out. */
  filterUnpricedItems?: boolean;
  browseMainBasketIds?: ReadonlySet<string>;
  onBrowseRecommendationBasket?: (basketId: string) => boolean | void;
  recommendationPopup?: Pick<EstimateRecommendationsPopup, "open" | "onOpenChange" | "footerRef">;
  onUpdateAvailableLine?: (roomId: string, target: RecommendedLineTarget, change: Partial<ConfiguredLineDraft>) => void;
}) {
  const { state, setState, search, basketFilter } = useConfiguredEstimateViewState(viewState, onViewStateChange);
  const recommendationFallbackFocusRef = useRef<HTMLInputElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const pickerTriggerRef = useRef<HTMLButtonElement>(null);
  const tierInfoTriggerRef = useRef<HTMLButtonElement>(null);
  const [tierInfo, setTierInfo] = useState<{ context: string; scope: ConfiguredTierGroupScope } | null>(null);
  const modeChangeRestriction = !editable ? "This estimate is read-only."
    : !pricingModeEditable ? "Your access at this estimate stage does not allow pricing mode changes."
    : availableItemsState === "error" || availableItemsState === "stale" ? "Refresh available items to load current pricing."
    : refreshingAvailableItems || availableItemsState === "loading" ? "Loading current pricing."
    : undefined;
  const selectedCount = lines.filter(line => line.included).length;
  const unpricedPieces = furnitureCounts ? rooms.reduce((total, room) => total + (furnitureCounts.get(room.id) ?? 0), 0) : 0;
  const activeRoom = rooms.find(room => room.id === activeRoomId) ?? rooms[0];
  const roomLines = lines.filter(line => line.roomId === activeRoom?.id && line.included);
  const pendingTiers = roomLines.filter(line => line.tierPending);
  const infoBasket = tierInfo ? catalogue.items.find(basket => basket.id === tierInfo.scope.mainBasketId && selectedMainBasketIds.has(basket.id)) : undefined;
  const infoSubBasket = infoBasket?.subBaskets.find(subBasket => subBasket.id === tierInfo?.scope.subBasketId);
  const infoLines = tierInfo ? lines.filter(line => configuredLineInTierGroup(line, tierInfo.scope)) : [];
  const infoOpen = Boolean(tierInfo && tierSuggestionContext && tierInfo.context === tierSuggestionContext &&
    tierInfo.scope.roomId === activeRoom?.id && infoBasket && (tierInfo.scope.subBasketId === null || infoSubBasket) &&
    infoLines.length && !infoLines.some(line => line.temporaryPricePending));
  useEffect(() => { if (tierInfo && !infoOpen) setTierInfo(null); }, [tierInfo, infoOpen]);
  const browseCatalogue = itemPresentation === "catalogue";
  const currentTargets = useMemo(() => new Map(catalogue.items.flatMap(basket => [
    ...(basket.directTemporaryItems ?? []),
    ...basket.subBaskets.flatMap(subBasket => [...subBasket.mainLines, ...(subBasket.temporaryItems ?? [])])
  ].map(item => [recommendationTargetIdentity(item), item]))), [catalogue]);
  const hasVisiblePrice = (line: ConfiguredLineDraft) => {
    if (configuredLineIsCustom(line) && !line.sourceMissing) return true;
    const source = currentTargets.get(recommendationTargetIdentity({ mainLineId: line.mainLineId,
      basketId: line.mainBasketId, subBasketId: line.subBasketId })) ?? line;
    const mode = estimationLinePricingMode(line);
    return isEstimationLinePriceVisible(source, mode) && !configuredTierUnavailableReason(source, line.modeTier ?? "signature", mode);
  };
  const mismatchedRoomLines = roomLines.filter(line => line.roomMismatch);
  const applicableRoomLines = roomLines.filter(line => !line.roomMismatch);
  const ordinaryRoomLines = filterUnpricedItems ? applicableRoomLines.filter(hasVisiblePrice) : applicableRoomLines;
  const browsableBaskets = browseMainBasketIds ?? selectedMainBasketIds;
  const catalogueRows = useMemo(() => {
    if (!browseCatalogue || !activeRoom) return [];
    const ordinary = buildSalesEstimateCatalogue({
      catalogue, room: activeRoom, selectedMainBasketIds, browseMainBasketIds: browsableBaskets, lines,
      // Opening a basket for one measured room must not introduce generic defaults in every other room.
      previewItem: planPreviews ? () => false : undefined
    });
    if (!planPreviews?.length) return ordinary;
    const byKey = new Map(ordinary.map(row => [row.line.key, row]));
    for (const row of planPreviews) {
      if (row.line.roomId !== activeRoom.id || !row.isPreview || byKey.get(row.line.key)?.isPreview === false ||
          (selectedMainBasketIds.has(row.target.basketId) && !browsableBaskets.has(row.target.basketId))) continue;
      byKey.set(row.line.key, row);
    }
    return Array.from(byKey.values());
  }, [browseCatalogue, catalogue, activeRoom, selectedMainBasketIds, browsableBaskets, lines, planPreviews]);
  const [retainedReview, setRetainedReview] = useState<{ context: string; keys: Set<string> }>(() => ({ context: reviewContextKey, keys: new Set() }));
  useEffect(() => { setRetainedReview({ context: reviewContextKey, keys: new Set() }); }, [reviewContextKey]);
  const inlineEditContext = JSON.stringify([reviewContextKey, activeRoom?.id, search, basketFilter]);
  const [focusedInlineLine, setFocusedInlineLine] = useState<{ context: string; key: string } | null>(null);
  const inlineReviewKey = browseCatalogue && focusedInlineLine?.context === inlineEditContext &&
    catalogueRows.some(row => row.line.key === focusedInlineLine.key) ? focusedInlineLine.key : null;
  useLayoutEffect(() => {
    if (!browseCatalogue || focusedInlineLine?.context !== inlineEditContext ||
      catalogueRows.some(row => row.line.key === focusedInlineLine.key)) return;
    if (document.activeElement === document.body) (pickerTriggerRef.current ?? recommendationFallbackFocusRef.current)?.focus();
    setFocusedInlineLine(null);
  }, [browseCatalogue, catalogueRows, focusedInlineLine, inlineEditContext]);
  const requiredReviewKeys = lines.filter(line => line.persistedId && !line.included && excludedReviewKeys?.has(line.key)).map(line => line.key);
  const reviewKeys = new Set([...(retainedReview.context === reviewContextKey ? retainedReview.keys : []), ...requiredReviewKeys]);
  const reviewLines = lines.filter(line => line.persistedId && !line.included && reviewKeys.has(line.key) && line.key !== inlineReviewKey);
  const displayedReviewKeys = new Set(reviewLines.map(line => line.key));
  const unpricedSelections = filterUnpricedItems ? lines.filter(line => line.roomId === activeRoom?.id &&
    (line.included || line.persistedId && !displayedReviewKeys.has(line.key)) && !line.sourceMissing && !line.roomMismatch &&
    !hasVisiblePrice(line) && selectedMainBasketIds.has(line.mainBasketId)) : [];
  const availableRoomLines = browseCatalogue ? catalogueRows.filter(row => !displayedReviewKeys.has(row.line.key)).map(row => row.line) : ordinaryRoomLines;
  const showCataloguePlaceholders = browseCatalogue && (refreshingAvailableItems || availableItemsState !== "ready");
  const basketsWithRows = new Set(availableRoomLines.filter(line => !line.sourceMissing).map(line => line.mainBasketId));
  const visibleBaskets = catalogue.items.filter(basket => basketsWithRows.has(basket.id)
    ? selectedMainBasketIds.has(basket.id) || planPreviews?.some(row => row.target.basketId === basket.id)
    : showCataloguePlaceholders && selectedMainBasketIds.has(basket.id) && browsableBaskets.has(basket.id));
  const [groupOffsets, setGroupOffsets] = useState<Record<string, number>>({});
  const itemToReveal = useRef<{ roomId: string; target: RecommendedLineTarget; focusKey?: string } | null>(null);
  const handledReview = useRef<typeof reviewTarget>(undefined);
  const [focusKey, setFocusKey] = useState<string>();
  const sourceRow = useRef<HTMLDivElement>(null);
  const sourceRowProps = (line: ConfiguredLineDraft, className?: string) => salesMeasurements && line.included ? {
    className: className ? `${className} sales-source-row` : "sales-source-row",
    role: "group", tabIndex: -1, "aria-label": `Estimate item ${line.mainLineName} in ${line.roomName}`,
    ref: line.key === focusKey ? sourceRow : undefined
  } : { className };
  const browseFocus = useRef<{ roomId: string; basketId: string; trigger: HTMLButtonElement; fallback: HTMLButtonElement | null } | null>(null);
  useLayoutEffect(() => {
    const pending = browseFocus.current;
    if (!pending) return;
    if (pending.roomId !== activeRoom?.id || !selectedMainBasketIds.has(pending.basketId) ||
      document.activeElement !== pending.trigger && document.activeElement !== document.body) {
      browseFocus.current = null;
      return;
    }
    if (!browseCatalogue || !browsableBaskets.has(pending.basketId)) return;
    browseFocus.current = null;
    if (!pending.trigger.isConnected && pending.fallback?.isConnected && !pending.fallback.closest("[inert], [hidden]")) {
      pending.fallback.focus({ preventScroll: true });
    }
  }, [activeRoom?.id, selectedMainBasketIds, browseCatalogue, browsableBaskets]);
  useEffect(() => { setGroupOffsets({}); }, [activeRoom?.id, search, basketFilter, catalogue]);
  useEffect(() => {
    const pending = itemToReveal.current;
    if (!pending) return;
    if (pending.roomId !== activeRoom?.id) { itemToReveal.current = null; return; }
    const target = pending.target;
    const group = availableRoomLines.filter(line => line.mainBasketId === target.basketId && line.subBasketId === target.subBasketId);
    const index = group.findIndex(line => line.mainLineId === target.mainLineId && line.included);
    // A historical or unavailable source can be rendered in a separate review section.
    if (index < 0 && !pending.focusKey) return;
    itemToReveal.current = null;
    if (pending.focusKey) setFocusKey(pending.focusKey);
    if (index < 0) return;
    const key = `${target.basketId}:${target.subBasketId ?? "direct"}`;
    setGroupOffsets(current => ({ ...current, [key]: Math.floor(index / 20) * 20 }));
  }, [activeRoom?.id, availableRoomLines]);
  const revealItem = (target: RecommendedLineTarget, reviewKey?: string) => {
    if (!activeRoom) return;
    itemToReveal.current = { roomId: activeRoom.id, target, focusKey: reviewKey };
    setState(current => {
      const collapsedBasketIds = new Set(current.collapsedBasketIds);
      const collapsedSubBasketIds = new Set(current.collapsedSubBasketIds);
      collapsedBasketIds.delete(target.basketId);
      if (target.subBasketId) collapsedSubBasketIds.delete(`${target.basketId}:${target.subBasketId}`);
      return { ...current, search: "", basketFilter: "all", collapsedBasketIds, collapsedSubBasketIds };
    });
  };
  useEffect(() => {
    if (!reviewTarget || reviewTarget === handledReview.current || reviewTarget.roomId !== activeRoom?.id) return;
    handledReview.current = reviewTarget;
    const source = roomLines.find(line => line.mainLineId === reviewTarget.mainLineId);
    if (source) revealItem({ mainLineId: source.mainLineId, basketId: source.mainBasketId, subBasketId: source.subBasketId }, source.key);
    onReviewHandled?.();
  }, [reviewTarget, activeRoom?.id]);
  // Run after the shell resets its scroll pane and the correct catalogue page has mounted.
  useEffect(() => {
    if (!focusKey) return;
    const row = sourceRow.current;
    if (row && !row.closest("[hidden], [inert]")) {
      row.focus({ preventScroll: true });
      // Preserve the room list and workspace header when an imported row
      // already fits. The inner pane can still scroll to reveal that row.
      const bounds = row.getBoundingClientRect();
      const toolbar = toolbarRef.current?.getBoundingClientRect();
      const footer = recommendationPopup?.footerRef.current?.getBoundingClientRect();
      const fits = toolbar && footer && toolbar.top >= 0 && bounds.top >= toolbar.bottom &&
        bounds.bottom <= Math.min(footer.top, window.innerHeight);
      row.scrollIntoView?.({ block: fits ? "nearest" : "center", inline: "nearest" });
    }
    setFocusKey(undefined);
  }, [focusKey]);
  const availableTargets = useMemo(() => catalogue.items.flatMap(basket => [
    ...(basket.directTemporaryItems ?? []).map(item => ({ item, basket, subBasket: null })),
    ...basket.subBaskets.flatMap(subBasket => [...subBasket.mainLines, ...(subBasket.temporaryItems ?? [])].map(item => ({ item, basket, subBasket })))
  ].filter(({ item }) => isEstimationLinePriceVisible(item) && isMainLineApplicableToRoom(item.applicableRoomCategories, activeRoom?.typeId)).map(({ item, basket, subBasket }) => {
    const target = { mainLineId: item.mainLineId, basketId: basket.id, subBasketId: subBasket?.id ?? null };
    const preview = activeRoom ? createConfiguredLine(catalogue, activeRoom, target) : null;
    return { id: recommendationTargetIdentity(target), name: item.name, basketName: basket.name, subBasketName: subBasket?.name ?? "Direct items", target,
      canAdd: Boolean(preview && configuredLineCanInclude(preview)) };
  })), [catalogue, activeRoom]);
  const includedTargets = new Set(roomLines.map(line => recommendationTargetIdentity({ mainLineId: line.mainLineId, basketId: line.mainBasketId, subBasketId: line.subBasketId })));
  const savedRoomLinesById = new Map(lines.filter(line => line.roomId === activeRoom?.id).map(line => [line.mainLineId, line]));
  const addItem = (id: string) => {
    if (!editable || refreshingAvailableItems || availableItemsState !== "ready" || !activeRoom) return false;
    const item = availableTargets.find(item => item.id === id);
    if (!item || !item.canAdd || includedTargets.has(id)) return false;
    const accepted = onAddLine ? onAddLine(item.target) : (() => {
      const existing = lines.find(line => line.roomId === activeRoom.id && line.mainLineId === item.target.mainLineId && !line.sourceMissing);
      if (!existing) return false;
      onUpdateLine(existing.key, { included: true }); return true;
    })();
    if (accepted === false) return false;
    revealItem(item.target);
    return true;
  };
  const visibleBasketFilter = visibleBaskets.some(basket => basket.id === basketFilter) ? basketFilter : "all";
  const query = search.trim().toLocaleLowerCase();
  const noPlanMatches = Boolean(planPreviews && !planPreviews.length && !availableRoomLines.length &&
    availableItemsState === "ready" && !refreshingAvailableItems && activeRoom && !query);
  const requestMissing = activeRoom && editable && onRequestMissingItem ? (category?: string) => {
    const text = search.trim() || undefined;
    onRequestMissingItem({ roomId: activeRoom.id, query: text, description: text,
      category: category ?? visibleBaskets.find(basket => basket.id === visibleBasketFilter)?.name });
  } : undefined;
  const matches = (line: ConfiguredLineDraft) => !query || [line.mainLineName, line.mainBasketName, line.subBasketName, line.uomName]
    .some(value => value?.toLocaleLowerCase().includes(query));
  const attributedSubtotalLabel = (basketId: string, subBasketId?: string | null) => {
    if (roomLines.some(line => line.temporaryPricePending && line.mainBasketId === basketId &&
      (subBasketId === undefined || line.subBasketId === subBasketId))) return "Incomplete";
    const amount = configuredAttributedAmountPaise(roomLines, basketId, subBasketId, payables);
    return amount === null ? "Incomplete" : moneyPaise(amount);
  };
  const roomAmountLabel = (roomId: string) => {
    const amount = roomTotal(roomId);
    return amount === null || lines.some(line => line.roomId === roomId && (line.included && line.temporaryPricePending || configuredLineAmountPaise(line) === null))
      ? "Incomplete" : moneyPaise(amount);
  };
  const browseCountLabel = (groupLines: readonly ConfiguredLineDraft[]) => `${groupLines.filter(line => line.included).length} selected · ${groupLines.length} shown`;
  const emptyDefaultMessage = (items: readonly { showByDefault?: boolean; applicableRoomCategories?: readonly string[] }[], group: "Sub-Basket" | "Main Basket" | "direct items") => {
    if (refreshingAvailableItems || availableItemsState === "loading") return "Default items will appear after loading.";
    if (availableItemsState !== "ready") return "Refresh available items to view defaults.";
    if (items.some(item => item.showByDefault === true && isMainLineApplicableToRoom(item.applicableRoomCategories, activeRoom?.typeId))) return "Default items are unavailable in the current Configuration.";
    return group === "direct items" ? "No default direct items are configured for this Main Basket."
      : `No default items are configured for this ${group}.`;
  };
  const pageGroup = (groupLines: readonly ConfiguredLineDraft[], key: string, label: string) => {
    const filtered = groupLines.filter(matches);
    const offset = Math.min(groupOffsets[key] ?? 0, Math.max(0, Math.ceil(filtered.length / 20) - 1) * 20);
    return {
      lines: (browseCatalogue ? filtered.slice(offset, offset + 20) : filtered).map(line => ({ id: line.key })),
      afterLines: browseCatalogue && filtered.length > 20 ? <EstimateSelectionPagination total={filtered.length} offset={offset}
        onChange={value => setGroupOffsets(current => ({ ...current, [key]: value }))} disabled={false} label={`${label} item pages`} /> : undefined
    };
  };
  const groupComparisonControl = (mainBasketId: string, subBasketId: string | null, name: string, inline = false) => {
    if (!activeRoom) return undefined;
    const scope = { roomId: activeRoom.id, mainBasketId, subBasketId };
    // Use the full included group, independent of search, collapsed state, or pagination.
    const included = lines.filter(line => configuredLineInTierGroup(line, scope));
    if (!included.length || included.some(line => line.itemType === "temporary")) return undefined;
    const comparison = getTierComparison?.(scope, included);
    return <EstimateSubBasketModes comparisonOnly inline={inline} label={`${name} in ${activeRoom.label}`} value="mode" options={[]}
      onChange={() => {}} comparison={comparison}
      detailsDisabledReason={!comparison ? "Refresh the estimate and complete quantities to compare current tier prices." : undefined} />;
  };
  const groupInfoControl = (mainBasketId: string, subBasketId: string | null, name: string) => {
    if (!activeRoom || !tierSuggestionContext || !getTierComparison) return undefined;
    const scope = { roomId: activeRoom.id, mainBasketId, subBasketId };
    const included = lines.filter(line => configuredLineInTierGroup(line, scope));
    if (!included.length || included.some(line => line.itemType === "temporary")) return undefined;
    return <EstimateTierInfoButton label={`${name} in ${activeRoom.label}`} onClick={event => {
      tierInfoTriggerRef.current = event.currentTarget;
      setTierInfo({ context: tierSuggestionContext, scope });
    }} />;
  };
  const subBasketHeadingActions = (mainBasketId: string, subBasketId: string, name: string) => {
    const info = groupInfoControl(mainBasketId, subBasketId, name);
    const comparison = groupComparisonControl(mainBasketId, subBasketId, name, true);
    return info || comparison ? <>{info}{comparison}</> : undefined;
  };
  const catalogueGroups: EstimateShellBasket[] = (activeRoom ? visibleBaskets : [])
    .filter(basket => visibleBasketFilter === "all" || visibleBasketFilter === basket.id)
    .map(basket => {
      const compact = browseCatalogue && selectedMainBasketIds.has(basket.id) && !browsableBaskets.has(basket.id);
      const directLines = availableRoomLines.filter(line => line.mainBasketId === basket.id && line.itemType === "temporary" && line.subBasketId === null && !line.sourceMissing);
      const directPage = pageGroup(directLines, `${basket.id}:direct`, `Direct ${basket.name}`);
      const basketLines = availableRoomLines.filter(line => line.mainBasketId === basket.id && !line.sourceMissing);
      const subBaskets = basket.subBaskets.map(subBasket => ({
        id: subBasket.id, name: subBasket.name,
        sources: [...subBasket.mainLines, ...(subBasket.temporaryItems ?? [])],
        lines: availableRoomLines.filter(line => line.mainBasketId === basket.id && line.subBasketId === subBasket.id && !line.sourceMissing)
      }));
      return { id: basket.id, name: basket.name,
        count: directLines.length + subBaskets.reduce((sum, subBasket) => sum + subBasket.lines.length, 0),
        countLabel: compact ? `${basketLines.length} selected` : browseCatalogue ? browseCountLabel(basketLines) : undefined,
        beforeLines: compact ? <div className="configured-estimate-basket__empty">
          <p>Showing selected items in this room.</p>
          <button type="button" className="button button--secondary"
            disabled={!editable || refreshingAvailableItems || availableItemsState !== "ready" || !onBrowseRecommendationBasket}
            onBlur={event => { if (browseFocus.current?.trigger === event.currentTarget) browseFocus.current = null; }}
            onClick={event => {
              const trigger = event.currentTarget;
              browseFocus.current = activeRoom && document.activeElement === trigger ? {
                roomId: activeRoom.id, basketId: basket.id, trigger,
                fallback: trigger.closest(".configured-estimate-basket")?.querySelector<HTMLButtonElement>(".configured-estimate-basket__toggle") ?? null
              } : null;
              if (onBrowseRecommendationBasket?.(basket.id) === false) browseFocus.current = null;
            }}>Browse other items in {basket.name}</button>
        </div> : browseCatalogue && !query && basket.directTemporaryItems?.length && !directLines.length
          ? <section className="configured-estimate-sub-basket" aria-label={`Direct items in ${basket.name}`}>
            <h3>Direct items</h3><p className="configured-estimate-sub-basket__empty">{emptyDefaultMessage(basket.directTemporaryItems, "direct items")}</p>
          </section> : undefined,
        subtotalLabel: attributedSubtotalLabel(basket.id),
        directSubtotalLabel: attributedSubtotalLabel(basket.id, null),
        directHeaderActions: groupComparisonControl(basket.id, null, `Direct items in ${basket.name}`),
        directHeadingActions: groupInfoControl(basket.id, null, `Direct items in ${basket.name}`),
        directCountLabel: compact ? `${directLines.length} selected` : browseCatalogue ? browseCountLabel(directLines) : undefined,
        directLines: directPage.lines,
        afterDirectLines: directPage.afterLines,
        subBaskets: subBaskets.filter(subBasket => subBasket.lines.length > 0 || showCataloguePlaceholders && !compact)
          .map(subBasket => ({ id: subBasket.id, name: subBasket.name, count: subBasket.lines.length,
            countLabel: compact ? `${subBasket.lines.length} selected` : browseCatalogue ? browseCountLabel(subBasket.lines) : undefined,
            emptyMessage: browseCatalogue && reviewLines.some(line => line.roomId === activeRoom?.id && line.mainBasketId === basket.id && line.subBasketId === subBasket.id)
              ? "Excluded items in this Sub Basket are shown above for review."
              : browseCatalogue ? emptyDefaultMessage(subBasket.sources, "Sub-Basket") : undefined,
            subtotalLabel: attributedSubtotalLabel(basket.id, subBasket.id),
            headingActions: subBasketHeadingActions(basket.id, subBasket.id, `${basket.name}, ${subBasket.name}`),
            ...pageGroup(subBasket.lines, `${basket.id}:${subBasket.id}`, `${basket.name}, ${subBasket.name}`),
            ...(onRemoveSubBasket && activeRoom ? { removal: {
              label: `Remove ${subBasket.name} Sub Basket from ${activeRoom.label}`,
              disabled: !editable || !lines.some(line => line.roomId === activeRoom.id && line.mainBasketId === basket.id && line.subBasketId === subBasket.id && line.included),
              onRemove: () => onRemoveSubBasket({ roomId: activeRoom.id, mainBasketId: basket.id, subBasketId: subBasket.id })
            } } : {})
          })).filter(subBasket => !query || subBasket.lines.length > 0)
      };
    }).filter(basket => !query || basket.directLines.length > 0 || basket.subBaskets.length > 0);
  const unselected = roomLines.filter(line => line.persistedId && !selectedMainBasketIds.has(line.mainBasketId));
  const unavailableSaved = roomLines.filter(line => line.persistedId && line.sourceMissing && selectedMainBasketIds.has(line.mainBasketId));
  const unavailableNew = roomLines.filter(line => !line.persistedId && line.sourceMissing && selectedMainBasketIds.has(line.mainBasketId));
  const selectRecommendedLine = (target: RecommendedLineTarget) => {
    const source = currentTargets.get(recommendationTargetIdentity(target));
    if (!source || !isMainLineApplicableToRoom(source.applicableRoomCategories, activeRoom?.typeId) || !isEstimationLinePriceVisible(source)) return false;
    const accepted = onSelectRecommendedLine(target);
    if (accepted === false) return false;
    revealItem(target);
    return accepted;
  };
  const byId = new Map(lines.map(line => [line.key, line]));
  for (const row of catalogueRows) byId.set(row.line.key, row.line);
  const suggestionGroups: EstimateTierSuggestionGroup[] = [];
  const eligibleInfoLines = infoOpen ? infoLines.filter(line => line.itemType !== "temporary" && !line.sourceMissing && !line.uomNeedsQuantityReview &&
    !configuredDimensionsIssue(line) && configuredQuantityUnits(line.quantity, line.uomDecimalScale, true) !== null &&
    Number.isSafeInteger(line.itemVersion ?? line.sourceItemVersion) && Number.isSafeInteger(line.revisionVersion ?? line.sourceRevisionVersion)) : [];
  if (infoOpen && tierInfo && getTierComparison && !refreshingAvailableItems && availableItemsState === "ready") {
    const request = eligibleInfoLines.length ? getTierComparison(tierInfo.scope, eligibleInfoLines) : undefined;
    if (request) suggestionGroups.push({ key: configuredTierGroupKey(tierInfo.scope), request,
      scopeMainLineIds: infoLines.map(line => line.mainLineId) });
  }
  const requestedInfoKeys = new Set(suggestionGroups.length ? eligibleInfoLines.map(line => line.key) : []);
  const previewById = new Map(catalogueRows.filter(row => row.isPreview).map(row => [row.line.key, row]));
  const updateVisibleLine = (key: string, change: Partial<ConfiguredLineDraft>) => {
    if (change.rateInput !== undefined || change.rateSource === "manual") return;
    if (change.included === false && requiredBy?.get(key)?.length) return;
    const preview = previewById.get(key);
    if (preview) {
      if (editable && !refreshingAvailableItems && availableItemsState === "ready") onUpdateAvailableLine?.(preview.line.roomId, preview.target, change);
      return;
    }
    const currentLine = byId.get(key);
    if (change.included === true && (!currentLine || !hasVisiblePrice(currentLine) || !configuredLineCanInclude(currentLine) || browseCatalogue && (refreshingAvailableItems || availableItemsState !== "ready"))) return;
    if (currentLine?.persistedId && !currentLine.included && change.modeTier !== undefined) {
      setRetainedReview(current => ({ context: reviewContextKey,
        keys: new Set([...(current.context === reviewContextKey ? current.keys : []), key]) }));
    }
    const focused = document.activeElement;
    onUpdateLine(key, change);
    if ((!browseCatalogue || !browsableBaskets.has(byId.get(key)?.mainBasketId ?? "")) && change.included === false && focused instanceof HTMLElement) window.requestAnimationFrame(() => {
      if (!focused.isConnected && document.activeElement === document.body) (pickerTriggerRef.current ?? recommendationFallbackFocusRef.current)?.focus();
    });
  };
  const renderLine = (id: string, suggestions: ReadonlyMap<string, EstimateTierSuggestionState>) => {
    const line = byId.get(id);
    if (!line) return null;
    const rowEditable = editable && (!previewById.has(id) || Boolean(onUpdateAvailableLine)) &&
      (!browseCatalogue || line.included || !refreshingAvailableItems && availableItemsState === "ready");
    const selectionBlocked = suggestions.get(configuredTierGroupKey(line))?.selectionBlocked;
    const materials = line.included && line.persistedId ? materialDemandByLine?.[line.persistedId] : null;
    const displayedMaterials = materials?.snapshots.filter(item =>
      Number(item.approvedWorkQuantity) === Number(line.quantity) && item.workUomId === line.uomId);
    const row = <><ConfiguredLineRow salesRoomLines={salesMeasurements ? roomLines : undefined} grossRatePaise={line.persistedId ? savedGrossRates?.get(line.persistedId) : undefined} customCostingAction={renderCustomCostingAction?.(line)} payablePaise={payables && line.included ? payables.get(line.key) ?? null : undefined} modeChangeRestriction={modeChangeRestriction} getPmcToggleTarget={getPmcToggleTarget} line={line} inheritedClassification={mainBasketClassifications?.get(line.mainBasketId)} editable={Boolean(rowEditable)}
      requiredBy={requiredBy?.get(line.key)}
      tierEditable={Boolean(rowEditable) && !refreshingAvailableItems && availableItemsState === "ready" && !selectionBlocked}
      customizationEditable={Boolean(rowEditable) && !refreshingAvailableItems && availableItemsState === "ready"}
      onUpdateLine={updateVisibleLine} moneyPaise={moneyPaise} />
      <MaterialRequirements items={displayedMaterials} issues={materials?.issues} /></>;
    return browseCatalogue ? <div {...sourceRowProps(line)} onFocusCapture={() => setFocusedInlineLine({ context: inlineEditContext, key: id })}
      onBlurCapture={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocusedInlineLine(current => current?.key === id ? null : current);
      }}>{row}</div> : row;
  };
  const recommendations = activeRoom ? <EstimatorRecommendations key={recommendationMode === "probable" ? "probable" : activeRoom.id}
    mode={recommendationMode} optionalContextByTarget={optionalContextByTarget}
    roomName={activeRoom.label} sourceCount={activeRoom.id === activeRoomId ? recommendationSourceCount : 0}
    state={recommendationState} view={recommendationView} editable={editable}
    contextKey={recommendationContextKey ?? activeRoom.id}
    selectionFeedback={browseCatalogue ? { contextKey: activeRoom.id } : undefined}
    completion={browseCatalogue && recommendationPopup ? {
      contextKey: JSON.stringify([tierSuggestionContext ?? reviewContextKey, activeRoom.id]), selectedTargetIds: includedTargets
    } : undefined}
    popup={recommendationPopup ? { ...recommendationPopup, toolbarRef, fallbackFocusRef: recommendationFallbackFocusRef } : undefined}
    onRemove={onRemoveRecommendedLine}
    onRetry={onRetryRecommendations} onRefresh={onRefreshAvailableItems} onSelect={selectRecommendedLine}
  /> : null;
  const renderBuilder = (suggestions: ReadonlyMap<string, EstimateTierSuggestionState>) => <><EstimateBuilderShell selectedItemsOnly
    rooms={rooms.map(room => {
      const hasSelectedItems = lines.some(line => line.roomId === room.id && line.included);
      const secondaryDetail = unpricedPiecesLabel(furnitureCounts?.get(room.id));
      const area = salesMeasurements ? salesRoomAreaLabel(room) : room.sqft + " sqft";
      const detail = secondaryDetail && !hasSelectedItems ? area
        : `${area} · ${roomAmountLabel(room.id)} ${payables ? "incl. GST" : "before GST"}`;
      return { id: room.id, label: room.label, detail, secondaryDetail, hasSelectedItems };
    })}
    selectionDetail={unpricedPiecesLabel(unpricedPieces)}
    activeRoomId={activeRoomId} onSelectRoom={onSelectRoom} selectedCount={selectedCount}
    baskets={visibleBaskets.map(basket => ({ id: basket.id, name: basket.name,
      detail: `${browseCatalogue ? `${roomLines.filter(line => line.mainBasketId === basket.id && !line.sourceMissing).length} selected` : itemCount(roomLines.filter(line => line.mainBasketId === basket.id && !line.sourceMissing).length)} · ${attributedSubtotalLabel(basket.id)}` }))}
    groups={catalogueGroups} renderLine={id => renderLine(id, suggestions)}
    viewState={state} onViewStateChange={setState}
    onRefresh={onRefreshAvailableItems} refreshing={refreshingAvailableItems}
    navigation={navigation} searchInputRef={recommendationFallbackFocusRef}
    toolbarRef={toolbarRef} toolbarActions={recommendationPopup ? recommendations : undefined}
    extraJumpTargets={[
      ...(unselected.length ? [{ id: "unselected-items", label: "Unselected saved items" }] : []),
      ...(unpricedSelections.length ? [{ id: "unpriced-selections", label: "Items without a positive base price" }] : []),
      ...(unavailableSaved.length ? [{ id: "saved-items", label: "Saved items" }] : []),
      ...(unavailableNew.length ? [{ id: "unavailable-selections", label: "Unavailable selections" }] : [])
    ]}
    beforeGroups={<>
      {planFurniture}
      {salesMeasurements && editable && pendingTiers.length > 0 ? <div className="sales-line-tier-bulk" role="group" aria-label="Apply tier to unpriced items">
        <strong>Set tier for pending items in {activeRoom?.label}</strong>
        {KNOWLEDGE_MODE_TIERS.map(tier => {
          const eligible = pendingTiers.filter(line => !line.sourceMissing && !line.roomMismatch &&
            !suggestions.get(configuredTierGroupKey(line))?.selectionBlocked &&
            !configuredTierUnavailableReason(line, tier, estimationLinePricingMode(line)));
          return <button type="button" key={tier} disabled={!eligible.length || refreshingAvailableItems || availableItemsState !== "ready"}
            onClick={() => eligible.forEach(line => updateVisibleLine(line.key, { modeTier: tier, rateSource: "configuration" }))}>
            {KNOWLEDGE_MODE_TIER_LABELS[tier]} ({eligible.length})
          </button>;
        })}
      </div> : null}
      <p className="configured-estimate-line__message">{noPlanMatches && activeRoom
        ? `No eligible items are assigned specifically to ${activeRoom.label}. Use Add items to see other permitted choices.`
        : payables ? "Room and basket amounts include all taxes." : "Room and basket subtotals are before GST."}</p>
      {requiredRecommendationIssue ? <div role="status" className="estimate-selection">
        <p>{requiredRecommendationIssue}</p>
        <button type="button" className="button button--secondary" disabled={refreshingAvailableItems} onClick={onRefreshAvailableItems}>Refresh required items</button>
      </div> : null}
      <ExcludedEstimateReview salesRoomLines={salesMeasurements ? roomLines : undefined} modeChangeRestriction={modeChangeRestriction} getPmcToggleTarget={getPmcToggleTarget} lines={reviewLines} requiredCount={reviewLines.filter(line => excludedReviewKeys?.has(line.key)).length} contextKey={reviewContextKey}
        canIncludeLine={line => !line.roomMismatch && hasVisiblePrice(line)}
        editable={editable && (!browseCatalogue || !refreshingAvailableItems && availableItemsState === "ready")} onUpdateLine={(key, change) => {
          const line = byId.get(key);
          if (change.included === true && line && !hasVisiblePrice(line)) return;
          setRetainedReview(current => {
            const keys = new Set(current.context === reviewContextKey ? current.keys : []);
            if (change.included === true) keys.delete(key); else keys.add(key);
            return { context: reviewContextKey, keys };
          });
          onUpdateLine(key, change);
        }} moneyPaise={moneyPaise}
        onFinish={() => { setRetainedReview({ context: reviewContextKey, keys: new Set() }); (pickerTriggerRef.current ?? recommendationFallbackFocusRef.current)?.focus(); }} />
      {browseCatalogue && !refreshingAvailableItems && availableItemsState !== "ready" ? <div role={availableItemsState === "loading" ? "status" : "alert"}>
        <p>{availableItemsState === "loading" ? "Loading available items…" : availableItemsState === "error" ? "Available items could not be refreshed. Your selections are preserved." : "Available items are out of date. Refresh before selecting more items."}</p>
        {availableItemsState !== "loading" ? <button type="button" className="button button--secondary" onClick={onRefreshAvailableItems}>Retry available items</button> : null}
      </div> : null}
      {activeRoom && editable ? <SalesEstimateItemPicker key={`picker:${activeRoom.id}`} roomName={activeRoom.label} triggerRef={pickerTriggerRef}
        items={availableTargets.map(item => {
          const saved = savedRoomLinesById.get(item.target.mainLineId);
          const incompatible = saved && (saved.mainBasketId !== item.target.basketId || saved.subBasketId !== item.target.subBasketId);
          return { ...item, selected: includedTargets.has(item.id),
            message: !item.canAdd ? "No usable financial tier is configured for this item." : incompatible ? "This saved item's Configuration grouping changed. Review it before adding it again." : undefined };
        })}
        state={availableItemsState} refreshing={refreshingAvailableItems}
        onRetry={onRefreshAvailableItems} onAdd={addItem} onRequestMissingItem={requestMissing} /> : null}
      {recommendationPopup ? null : recommendations}
      <EstimateSubBasketAmounts lines={roomLines.filter(line => !line.temporaryPricePending)} />
    </>}
    renderEmptyBasket={basket => browseCatalogue && !browsableBaskets.has(basket.id)
      ? <p className="configured-estimate-basket__empty">No items selected in this basket.</p>
      : browseCatalogue && (basket.subBaskets.length > 0 || basket.beforeLines) ? null
      : <div className="configured-estimate-basket__empty">
      <p>{browseCatalogue && reviewLines.some(line => line.roomId === activeRoom?.id && line.mainBasketId === basket.id)
        ? "Excluded items in this Main Basket are shown above for review." : browseCatalogue ? emptyDefaultMessage([], "Main Basket") : "No available items."}</p>
      <button type="button" className="button button--secondary" disabled={refreshingAvailableItems} onClick={onRefreshAvailableItems}>Refresh available items</button>
    </div>}
    afterGroups={<>
        {query && !catalogueGroups.length && requestMissing && availableItemsState === "ready" && !refreshingAvailableItems
          ? <button type="button" className="button button--secondary" onClick={() => requestMissing()}>Request missing item</button> : null}
        {mismatchedRoomLines.length > 0 ? <section className="configured-estimate-basket" aria-label="Room applicability review">
          <h2>Room applicability review</h2>
          <p>These selections are outside the rooms allowed by the current Main Line configuration.</p>
          {mismatchedRoomLines.map(line => {
            const amount = configuredLineAmountPaise(line);
            return <div {...sourceRowProps(line, "configured-estimate-saved-line")} key={line.key}>
              <strong>{line.mainLineName}</strong>
              <p>Quantity: {line.quantity} {line.uomName} · Before GST: {line.temporaryPricePending ? "To be confirmed" : amount === null ? "Incomplete" : moneyPaise(amount)}</p>
              <ConfiguredLineCustomization line={line} disabled />
              {requiredBy?.get(line.key)?.length ? <p>Required by {requiredBy.get(line.key)!.join(", ")}.</p> : null}
              <button type="button" className="button button--secondary" disabled={!editable || Boolean(requiredBy?.get(line.key)?.length)} onClick={() => onUpdateLine(line.key, { included: false })}>
                Remove {line.mainLineName} from {activeRoom?.label}
              </button>
            </div>;
          })}
        </section> : null}
        {unpricedSelections.length ? <section className="configured-estimate-basket"
          aria-label="Items without a positive base price" data-estimate-jump-target="unpriced-selections">
          <header><h2>Items without a positive base price</h2><span>The current tier or pricing method has no usable configured price. Your selections and saved prices are preserved for review.</span></header>
          {unpricedSelections.map(line => <div {...sourceRowProps(line, "configured-estimate-saved-line")} key={line.key}>
            <p>{line.subBasketName ? `${line.mainBasketName} / ${line.subBasketName}` : line.mainBasketName}</p>
            <ConfiguredLineRow salesRoomLines={salesMeasurements ? roomLines : undefined} grossRatePaise={line.persistedId ? savedGrossRates?.get(line.persistedId) : undefined} customCostingAction={renderCustomCostingAction?.(line)} requiredBy={requiredBy?.get(line.key)} payablePaise={payables && line.included ? payables.get(line.key) ?? null : undefined} modeChangeRestriction={modeChangeRestriction} getPmcToggleTarget={getPmcToggleTarget} line={line} editable={editable} tierEditable={editable && !refreshingAvailableItems && availableItemsState === "ready"} customizationEditable={editable && !refreshingAvailableItems && availableItemsState === "ready"} selectionEditable={line.included} onUpdateLine={updateVisibleLine} moneyPaise={moneyPaise} />
          </div>)}
        </section> : null}
        {unselected.length ? <section
          className="configured-estimate-basket"
          aria-label="Saved items from unselected Main Baskets"
          data-estimate-jump-target="unselected-items"
        >
          <header><h2>Unselected saved items</h2><span>Recheck the Main Basket to edit or include these items.</span></header>
          {unselected.map((line) => <div {...sourceRowProps(line, "configured-estimate-saved-line")} key={line.key}>
            <p>{line.subBasketName ? `${line.mainBasketName} / ${line.subBasketName}` : line.mainBasketName}</p>
            <ConfiguredLineRow salesRoomLines={salesMeasurements ? roomLines : undefined} grossRatePaise={line.persistedId ? savedGrossRates?.get(line.persistedId) : undefined} customCostingAction={renderCustomCostingAction?.(line)} payablePaise={payables && line.included ? payables.get(line.key) ?? null : undefined} modeChangeRestriction={modeChangeRestriction} getPmcToggleTarget={getPmcToggleTarget} line={line} editable={false} onUpdateLine={onUpdateLine} moneyPaise={moneyPaise} />
          </div>)}
        </section> : null}
        {unavailableSaved.length ? <section
          className="configured-estimate-basket"
          aria-label="Saved items unavailable in current Configuration"
          data-estimate-jump-target="saved-items"
        >
          <header><h2>Saved items</h2><span>Unavailable in current Configuration</span></header>
          {unavailableSaved.map((line) => <div {...sourceRowProps(line, "configured-estimate-saved-line")} key={line.key}>
            <p>{line.subBasketName ? `${line.mainBasketName} / ${line.subBasketName}` : line.mainBasketName}</p>
            <ConfiguredLineRow salesRoomLines={salesMeasurements ? roomLines : undefined} grossRatePaise={line.persistedId ? savedGrossRates?.get(line.persistedId) : undefined} customCostingAction={renderCustomCostingAction?.(line)} payablePaise={payables && line.included ? payables.get(line.key) ?? null : undefined} modeChangeRestriction={modeChangeRestriction} getPmcToggleTarget={getPmcToggleTarget} line={line} editable={editable} onUpdateLine={onUpdateLine} moneyPaise={moneyPaise} />
          </div>)}
        </section> : null}
        {unavailableNew.length ? <section
          className="configured-estimate-basket"
          aria-label="Unavailable new selections"
          data-estimate-jump-target="unavailable-selections"
        >
          <header><h2>Unavailable selections</h2><span>Refresh available items or uncheck these new lines before saving.</span></header>
          {unavailableNew.map((line) => <div {...sourceRowProps(line, "configured-estimate-saved-line")} key={line.key}>
            <p>{line.subBasketName ? `${line.mainBasketName} / ${line.subBasketName}` : line.mainBasketName}</p>
            <ConfiguredLineRow salesRoomLines={salesMeasurements ? roomLines : undefined} grossRatePaise={line.persistedId ? savedGrossRates?.get(line.persistedId) : undefined} customCostingAction={renderCustomCostingAction?.(line)} payablePaise={payables && line.included ? payables.get(line.key) ?? null : undefined} modeChangeRestriction={modeChangeRestriction} getPmcToggleTarget={getPmcToggleTarget} line={line} editable={editable} onUpdateLine={onUpdateLine} moneyPaise={moneyPaise} />
          </div>)}
        </section> : null}
    </>}
    emptyMessage={!noPlanMatches && (!planFurniture || query) && !catalogueGroups.length && !unselected.length && !unpricedSelections.length && !unavailableSaved.length && !unavailableNew.length
      ? !selectedMainBasketIds.size ? "Select a Main Basket to choose items."
        : !activeRoom ? "Select a room to see its available items."
        : query ? `No ${browseCatalogue ? "available" : "selected"} items match “${search.trim()}”.`
        : browseCatalogue ? "No items to display for this room." : "No items selected in this room. Use Add items to choose what is needed."
      : undefined}
  />
    {infoOpen && tierInfo ? <EstimateSubBasketTierInfo
      title={`Tier prices: ${infoBasket!.name}, ${infoSubBasket?.name ?? "Direct items"} in ${activeRoom!.label}`}
      lines={infoLines.map(line => ({ key: line.key, label: line.mainLineName, mainLineId: line.mainLineId,
        state: requestedInfoKeys.has(line.key) ? suggestions.get(configuredTierGroupKey(tierInfo.scope)) ?? { status: "loading" } : {
          status: "unavailable", message: configuredDimensionsIssue(line) ?? (line.uomNeedsQuantityReview
            ? "Review the current unit and quantity to compare prices." : "Current prices are unavailable. Refresh available items and complete the quantity.")
        } }))}
      moneyPaise={moneyPaise} onClose={() => setTierInfo(null)} returnFocusRef={tierInfoTriggerRef} fallbackFocusRef={recommendationFallbackFocusRef} /> : null}
  </>;
  return tierSuggestionContext ? <ConfiguredTierSuggestionLoader context={tierSuggestionContext} groups={suggestionGroups}>
    {renderBuilder}
  </ConfiguredTierSuggestionLoader> : renderBuilder(new Map());
}

function ConfiguredTierSuggestionLoader({ context, groups, children }: {
  context: string;
  groups: readonly EstimateTierSuggestionGroup[];
  children: (suggestions: ReadonlyMap<string, EstimateTierSuggestionState>) => ReactNode;
}) {
  return children(useEstimateTierSuggestions(context, groups));
}

/** Keep only blocking excluded rows discoverable until a complete correction is entered. */
function ExcludedEstimateReview({ salesRoomLines, lines, requiredCount, contextKey, editable, modeChangeRestriction, onUpdateLine, moneyPaise, onFinish, getPmcToggleTarget, canIncludeLine }: {
  modeChangeRestriction?: string;
  getPmcToggleTarget: (line: ConfiguredLineDraft) => PmcToggleTarget;
  lines: readonly ConfiguredLineDraft[];
  salesRoomLines?: readonly ConfiguredLineDraft[];
  requiredCount: number;
  contextKey: string;
  editable: boolean;
  canIncludeLine: (line: ConfiguredLineDraft) => boolean;
  onUpdateLine: (key: string, change: Partial<ConfiguredLineDraft>) => void;
  moneyPaise: (value: number) => string;
  onFinish: () => void;
}) {
  const [offset, setOffset] = useState(0);
  useEffect(() => { setOffset(0); }, [contextKey]);
  if (!lines.length) return null;
  const pageOffset = Math.min(offset, Math.max(0, Math.ceil(lines.length / 20) - 1) * 20);
  return <section className="estimate-selection" aria-label="Excluded items needing review">
    <div className="estimate-selection__heading"><h2>Excluded items needing review</h2><span>{requiredCount} to review</span></div>
    <p>These saved items stay excluded. Correct the highlighted values before saving.</p>
    {lines.slice(pageOffset, pageOffset + 20).map(line => <div key={line.key} className="configured-estimate-saved-line">
      <p>{line.roomName} · {line.mainBasketName}{line.subBasketName ? ` / ${line.subBasketName}` : ""}</p>
      {line.sourceMissing ? <p role="status">This saved item is unavailable in current Configuration. Refresh available items or review its saved basket.</p> : null}
      {!canIncludeLine(line) && !line.sourceMissing ? <p role="status">No usable price is configured for this tier and pricing method. Choose an available tier or update Configuration before adding this item again.</p> : null}
      <ConfiguredLineRow salesRoomLines={salesRoomLines} modeChangeRestriction={modeChangeRestriction} getPmcToggleTarget={getPmcToggleTarget} line={line} editable={editable} tierEditable={editable} selectionEditable={canIncludeLine(line)} onUpdateLine={onUpdateLine} moneyPaise={moneyPaise} />
    </div>)}
    <EstimateSelectionPagination total={lines.length} offset={pageOffset} onChange={setOffset}
      disabled={false} label="Excluded review pages" />
    <button type="button" disabled={requiredCount > 0} onClick={() => { setOffset(0); onFinish(); }}>Finish reviewing excluded items</button>
  </section>;
}

function pmcSwitchPricingIssue(line: ConfiguredLineDraft, target: EstimatePricingMode, quantityInvalid: boolean, customProposal: boolean): string | undefined {
  const tier = line.modeTier ?? "signature";
  const tierName = KNOWLEDGE_MODE_TIER_LABELS[tier];
  if (!(line.applicableTiers ?? ["signature"]).includes(tier)) return `${tierName} does not apply to this item.`;
  if (target === "pmc" && line.basePriceAvailability?.[tier]?.pmc && !configuredTierPricing(line, tier)?.pmcPricing) {
    return `${tierName} has a PMC base price. Check its saved low-quantity limit, impact and maximum margin.`;
  }
  if (customProposal) {
    const pricing = configuredTierPricing(line, tier);
    if (target === "sub_vendor" && pricing) return undefined;
    if (target === "pmc" && pricing?.pmcPricing) return quantityInvalid ? "Enter a valid quantity for PMC pricing." : undefined;
  }
  const methodName = target === "pmc" ? "PMC" : "Sub-Vendor";
  if (configuredTierUnavailableReason(line, tier, target)) return `${tierName} ${methodName} pricing is unavailable in Configuration.`;
  if (quantityInvalid && target === "pmc") return "Enter a valid quantity for PMC pricing.";
  const rate = configuredModeBaseRate(line, target);
  if (rate === null || (target !== "pmc" && rate <= 0)) return `${tierName} ${methodName} pricing is incomplete for this quantity.`;
}

function ConfiguredLineCustomization({ line, disabled, onChange, showCostingStatus = true, unavailableStandard }: {
  line: ConfiguredLineDraft;
  disabled: boolean;
  onChange?: (value: NonNullable<ConfiguredLineDraft["customizationType"]>) => void;
  showCostingStatus?: boolean;
  unavailableStandard?: string | null;
}) {
  const groupId = useId();
  if (line.itemType !== "main_line") return null;
  const label = `${line.mainBasketName}${line.subBasketName ? `, ${line.subBasketName}` : ""}, ${line.mainLineName} in ${line.roomName}`;
  return <fieldset className="estimate-classification configured-estimate-line__customization"
    aria-label={`Item type for ${label}`} disabled={disabled}>
    <legend>Item type</legend>
    <div className="configured-estimate-line__choices">{(["standard", "custom"] as const).map(value => <label key={value}>
      <input type="radio" name={`line-customization-${groupId}-${encodeURIComponent(line.key)}`} value={value}
        checked={(line.customizationType ?? "standard") === value} disabled={disabled || value === "standard" && Boolean(unavailableStandard)}
        aria-label={`${value === "standard" ? "Standard" : "Custom"} item type for ${label}`}
        onChange={() => { if (!disabled) onChange?.(value); }} />
      <span>{value === "standard" ? "Standard" : "Custom"}</span>
    </label>)}</div>
    {unavailableStandard ? <p className="configured-estimate-line__message">Standard pricing is unavailable for this tier and pricing mode. {unavailableStandard}.</p> : null}
    {showCostingStatus && line.customizationType === "custom" ? <p className="configured-estimate-line__message">{line.customCostingState
      ? customCostingStateLabels[line.customCostingState]
      : line.rateSource === "designer_approved" && line.customCostApproval ? "Designer cost approved" : "Designer costing and approval required"}</p> : null}
  </fieldset>;
}

function QuantitySource({ line, roomLines, disabled, onChange }: {
  line: ConfiguredLineDraft;
  roomLines: readonly ConfiguredLineDraft[];
  disabled: boolean;
  onChange: (change: Partial<ConfiguredLineDraft>) => void;
}) {
  const unit = quantityUnitKind(line.uomName);
  const parents = unit && line.recommendationSourceMainLineIds?.length
    ? roomLines.filter(parent => parent.included && parent.roomId === line.roomId && parent.key !== line.key &&
        line.recommendationSourceMainLineIds?.includes(parent.mainLineId) && quantityUnitKind(parent.uomName) === unit)
    : [];
  const source = line.quantityBasis ?? "manual";
  const hasParent = parents.some(parent => parent.mainLineId === line.quantityParentId);
  const selection = source === "parent" ? hasParent ? "parent:" + line.quantityParentId : "" : source;
  const label = "Quantity source for " + line.mainLineName + " in " + line.roomName;
  const surface = roomDimensionBasis(line);
  if (surface && !parents.length && source !== "parent") return <label className="sales-line-basis">Quantity source
    <select aria-label={label} value={source === surface ? surface : "manual"} disabled={disabled}
      onChange={event => onChange({ quantityBasis: event.target.value === surface ? surface : "manual", quantityParentId: undefined })}>
      <option value="manual">Item dimensions</option>
      <option value={surface}>Room {surface}</option>
    </select>
  </label>;
  if (!unit || line.dimensionsMandatory && (!canLinkDimensions(line) || !parents.length && source !== "parent"))
    return <div className="sales-line-basis">Quantity source<strong>{line.dimensionsMandatory ? "Item dimensions" : "Manual"}</strong></div>;
  return <label className="sales-line-basis">Quantity source
    <select aria-label={label} value={selection} disabled={disabled} onChange={event => {
      const choice = event.target.value;
      if (choice.startsWith("parent:")) onChange({ quantityBasis: "parent", quantityParentId: choice.slice(7) });
      else onChange({ quantityBasis: choice as QuantityBasis, quantityParentId: undefined });
    }}>
      {!selection ? <option value="" disabled>Choose source</option> : null}
      <option value="manual">{line.dimensionsMandatory ? "Item dimensions" : "Manual"}</option>
      {line.dimensionsMandatory ? null : unit === "area" ? <>
        <option value="floor">Floor</option>
        <option value="ceiling">Ceiling</option>
        <option value="walls">Net walls</option>
      </> : <option value="perimeter">Perimeter</option>}
      {parents.map(parent => <option key={parent.key} value={"parent:" + parent.mainLineId}>
        From {parent.mainLineName} ({Number.isFinite(parent.quantity) ? parent.quantity + " " + parent.uomName : "pending"})
      </option>)}
    </select>
  </label>;
}

export function ConfiguredLineRow({ salesRoomLines, line, payablePaise, grossRatePaise, inheritedClassification = "standard", editable, selectionEditable = editable, tierEditable = false, customizationEditable = false, modeChangeRestriction, onUpdateLine, moneyPaise, getPmcToggleTarget, requiredBy, customCostingAction, proposedCustomPricing, existingRevisionPricing = false }: {
  modeChangeRestriction?: string;
  getPmcToggleTarget: (line: ConfiguredLineDraft) => PmcToggleTarget;
  line: ConfiguredLineDraft;
  inheritedClassification?: EstimateClassification;
  payablePaise?: number | null;
  grossRatePaise?: number;
  salesRoomLines?: readonly ConfiguredLineDraft[];
  editable: boolean;
  selectionEditable?: boolean;
  requiredBy?: readonly string[];
  tierEditable?: boolean;
  customizationEditable?: boolean;
  onUpdateLine: (key: string, change: Partial<ConfiguredLineDraft>) => void;
  moneyPaise: (value: number) => string;
  customCostingAction?: ReactNode;
  proposedCustomPricing?: { amountPaise: number | null; issue: string | null; rateInput: string };
  existingRevisionPricing?: boolean;
}) {
  const sales = Boolean(salesRoomLines);
  // Catalogue previews do not yet have a saved line or a review decision.
  const pricePending = line.temporaryPricePending ?? (sales && line.itemType === "temporary" && !line.persistedId);
  // Preview pricing remains pending when an unpriced row is unchecked.
  const tierPending = line.tierPending;
  const customizationDisabled = !editable || !customizationEditable || !line.included || line.sourceMissing || Boolean(line.roomMismatch);
  const custom = configuredLineIsCustom(line);
  const customPending = custom && !line.customCostHistorical && !configuredCustomPriceIsCurrent(line);
  const componentCalculated = !custom && configuredUsesComponentPricing(line);
  const aggregateOnly = configuredInHouseGoverned(line);
  const rate = parseSellingRate(line.rateInput);
  const amount = configuredLinePreviewAmountPaise(line);
  const grossAmount = proposedCustomPricing && proposedCustomPricing.amountPaise !== null ? estimatePriceIncludingGst(proposedCustomPricing.amountPaise)
    : payablePaise === undefined ? estimatePriceIncludingGst(amount) : payablePaise;
  const pmcMargin = configuredPmcMargin(line);
  const includedPmc = line.included && line.pricingMode === "pmc";
  const liveSellingScopes = editable && !custom && !componentCalculated && !aggregateOnly && line.rateSource === "configuration" &&
    (line.pricingMode === "sub_vendor" || line.pricingMode === "in_house")
    ? configuredTierPricing(line)?.profitPricing?.[line.pricingMode] : undefined;
  const netUnitPrice = customPending ? null : liveSellingScopes ? calculateEstimateStandardSellingAmountPaise(liveSellingScopes, 1, 0)
    : aggregateOnly ? amount !== null && line.quantity > 0 ? Math.round(amount / line.quantity) : null
    : componentCalculated ? configuredModeBaseRate(line, "in_house") : rate.kind === "value" ? rate.paise : null;
  const grossUnitPrice = grossRatePaise ?? estimatePriceIncludingGst(netUnitPrice);
  const lowQuantityImpact = configuredLowQuantityImpact(line);
  const lowQuantityPolicyUnavailable = configuredLowQuantityPolicyUnavailable(line);
  const standardRate = Boolean(liveSellingScopes?.some(scope => scope.lowQuantity !== undefined));
  const displayPriceOverflow = netUnitPrice !== null && grossUnitPrice === null || amount !== null && payablePaise === undefined && grossAmount === null ||
    proposedCustomPricing !== undefined && proposedCustomPricing.amountPaise !== null && grossAmount === null;
  const amountTooLarge = !pricePending && !tierPending && (displayPriceOverflow || !lowQuantityPolicyUnavailable && !custom && !componentCalculated && !line.uomNeedsQuantityReview && !configuredDimensionsIssue(line) && amount === null && rate.kind === "value"
    && configuredQuantityUnits(line.quantity, line.uomDecimalScale, true) !== null);
  const blankExcludedPreview = sales && !line.included && !line.persistedId && Number.isNaN(line.quantity);
  const quantityInvalid = !blankExcludedPreview && configuredQuantityUnits(line.quantity, line.uomDecimalScale, line.included) === null;
  const rateRequired = !tierPending && !custom && !componentCalculated && line.included && rate.kind === "blank";
  const rateInvalid = !tierPending && !componentCalculated && rate.kind === "invalid";
  const label = `${line.mainBasketName}${line.subBasketName ? `, ${line.subBasketName}` : ""}, ${line.mainLineName} in ${line.roomName}`;
  const sourceStatus = line.persistedId ? line.sourceItemStatus : line.itemStatus;
  const inputId = `rate-${encodeURIComponent(line.key)}`;
  const proposalRateBasis = line.pricingMode === "pmc" ? "vendor" : "selling";
  const classification = line.classification ?? inheritedClassification;
  const pmcTarget = getPmcToggleTarget(line);
  const pmcUnavailableReason = modeChangeRestriction ?? (tierPending ? "Choose a tier before switching pricing method." : null)
    ?? (line.sourceMissing ? "Current Configuration for this main line is unavailable."
      : line.roomMismatch ? "This main line does not apply to this room."
      : !editable ? "This item is read-only."
      : pmcSwitchPricingIssue(line, pmcTarget.pricingMode, quantityInvalid, Boolean(proposedCustomPricing)));
  const referenceMode = line.pricingMode ?? (classification !== "special" ? "sub_vendor" : undefined);
  const revisionTierIssue = (tier: NonNullable<ConfiguredLineDraft["modeTier"]>) => {
    if (!existingRevisionPricing || !referenceMode) return null;
    if (!proposedCustomPricing) return configuredTierUnavailableReason(line, tier, referenceMode);
    const pricing = configuredTierPricing(line, tier);
    if (!pricing) return "Not configured";
    if (referenceMode === "pmc" && !pricing.pmcPricing) return "PMC pricing is unavailable";
    return null;
  };
  const tierOptions = KNOWLEDGE_MODE_TIERS.map(value => ({ value, label: KNOWLEDGE_MODE_TIER_LABELS[value],
    disabledReason: configuredTierSelectionUnavailableReason(line, value) ?? (!referenceMode ? "Choose a pricing method first" : null) ??
      (referenceMode !== line.pricingMode ? modeChangeRestriction : null) ?? revisionTierIssue(value) }));
  const tierAvailabilityId = `${inputId}-tier-availability`;
  const showTierControl = line.included || editable && tierEditable && Boolean(line.persistedId);
  const selectedTier = tierPending ? null : existingRevisionPricing || line.rateSource === "configuration" || line.rateSource === "designer_approved" ? line.modeTier ?? "signature" : null;
  const unavailableStandard = existingRevisionPricing && custom && referenceMode
    ? configuredTierUnavailableReason(line, line.modeTier ?? "signature", referenceMode) : null;
  const required = line.included && Boolean(requiredBy?.length);
  const quantityScale = 10 ** line.uomDecimalScale;
  const step = 1 / quantityScale;
  const quantityEditable = editable && !line.sourceMissing;
  const changeQuantity = (direction: -1 | 1) => {
    const units = Number.isFinite(line.quantity) ? Math.round(line.quantity * quantityScale) : 0;
    const minimum = line.included ? 1 : 0;
    // Divide by the integer scale so the result has the same precision as a typed quantity.
    onUpdateLine(line.key, { quantity: Math.max(minimum, units + direction * quantityScale) / quantityScale });
  };
  return <EstimateLineLayout included={line.included} inlineControls={!sales} className={sales ? "sales-estimate-line" : ""}
    choice={<EstimateLineChoice name={line.mainLineName} unit={line.uomName} included={line.included} disabled={!editable || !selectionEditable || required || !line.included && !configuredLineCanInclude(line)}
      accessibleLabel={`Include ${line.mainLineName} in ${line.roomName}${required ? `, required by ${requiredBy!.join(", ")}` : ""}`}
      onToggle={included => onUpdateLine(line.key, { included })}>
      {sales && line.included ? <small>{referenceMode ? estimatePricingModeLabels[referenceMode] : "Pricing pending"} · {line.uomName}</small> : null}
    </EstimateLineChoice>}
    tier={showTierControl ? <EstimateLineTierOptions label={label} groupName={`line-tier-${line.key}`}
      value={selectedTier}
      options={tierOptions} disabled={!editable || !tierEditable || line.sourceMissing} availabilityId={tierAvailabilityId}
      onChange={modeTier => { if (editable && tierEditable && !tierOptions.find(option => option.value === modeTier)?.disabledReason) onUpdateLine(line.key, { modeTier, rateSource: "configuration" }); }} /> : null}
    type={line.itemType === "main_line" ? <ConfiguredLineCustomization line={line} disabled={customizationDisabled} showCostingStatus={!customCostingAction && !proposedCustomPricing} unavailableStandard={unavailableStandard}
      onChange={customizationType => onUpdateLine(line.key, { customizationType })} /> : null}
    pricing={line.included ? <EstimatePricingModeControl variant="pmc-only" mode={line.pricingMode ?? (editable ? referenceMode : undefined)} label={label}
      groupName={`line-pricing-mode-${line.key}`} editable={editable && !modeChangeRestriction && !line.sourceMissing} disabled={Boolean(pmcUnavailableReason)} disabledReason={pmcUnavailableReason ?? undefined}
      onTogglePmc={() => { if (!pmcUnavailableReason) onUpdateLine(line.key, getPmcToggleTarget(line)); }}
      onChange={() => {}} /> : null}
    fields={<>
      {salesRoomLines && line.included ? <QuantitySource line={line} roomLines={salesRoomLines}
        disabled={!quantityEditable} onChange={change => onUpdateLine(line.key, change)} /> : null}
      {line.dimensionsMandatory ? <div className="configured-estimate-line__quantity configured-estimate-line__quantity--calculated"><span>Qty</span><output aria-label={`Quantity (${line.uomName}) for ${label}`}>{Number.isFinite(line.quantity) && !configuredDimensionsIssue(line) ? line.quantity : "Pending"}</output></div> : <label className="configured-estimate-line__quantity"><span>Qty</span><span className="configured-estimate-line__stepper"><button type="button" aria-label={`Decrease quantity for ${label}`} disabled={!quantityEditable || !Number.isFinite(line.quantity) || line.quantity <= (line.included ? step : 0)} onClick={() => changeQuantity(-1)}>−</button><input type="number" min={line.included ? step : 0} step={step} value={Number.isFinite(line.quantity) ? line.quantity : ""} disabled={!quantityEditable} aria-label={`Quantity (${line.uomName}) for ${label}`} aria-invalid={quantityInvalid || amountTooLarge} aria-describedby={amountTooLarge ? `${inputId}-amount-overflow` : undefined} onChange={(event) => onUpdateLine(line.key, { quantity: event.target.value === "" ? Number.NaN : Number(event.target.value) })} /><button type="button" aria-label={`Increase quantity for ${label}`} disabled={!quantityEditable} onClick={() => changeQuantity(1)}>+</button></span></label>}
      {pricePending ? <div className="configured-estimate-line__rate"><span>Rate</span>
        <output aria-label={`Selling rate for ${label}`}>To be confirmed</output>
      </div> : proposedCustomPricing ? <label className="configured-estimate-line__rate" htmlFor={inputId}>
        <span>{line.pricingMode === "pmc" ? "Vendor rate before GST" : "Selling rate before GST"} (₹/{line.uomName})</span>
        <input id={inputId} type="text" inputMode="decimal" value={proposedCustomPricing.rateInput} disabled={!editable || line.sourceMissing}
          aria-label={`Proposed Custom ${proposalRateBasis} rate before GST (₹/${line.uomName}) for ${label}`}
          aria-invalid={rateInvalid || rate.kind === "value" && rate.paise <= 0}
          aria-describedby={proposedCustomPricing.issue ? `${inputId}-proposal-message` : undefined}
          onChange={event => onUpdateLine(line.key, { rateInput: event.target.value })} />
      </label> : <label className="configured-estimate-line__rate" htmlFor={inputId}><span aria-hidden="true">{standardRate ? "Standard rate" : "Rate"}</span><span className="sr-only">{aggregateOnly ? "Price including margin" : "Selling rate"} (₹/{line.uomName}) for {label}, including 18% GST</span><input id={inputId} type="text" inputMode="decimal" value={tierPending ? "Pending" : displayPriceOverflow ? "Too large" : rateInvalid ? line.rateInput : formatRateInput(grossUnitPrice)} disabled aria-label={`${aggregateOnly ? "Price including margin" : "Selling rate"}${standardRate ? " (standard, before low quantity impact)" : ""} (₹/${line.uomName}) for ${label}, including 18% GST`} aria-invalid={rateInvalid || rateRequired || amountTooLarge} aria-describedby={amountTooLarge ? `${inputId}-amount-overflow` : rateInvalid || rateRequired ? `${inputId}-message` : undefined} /></label>}
      <div className="configured-estimate-line__amount"><span>{includedPmc ? "Lisno total incl. GST" : "Total"}{line.included ? "" : " · Not included"}</span><output aria-label={line.included ? `Amount for ${label}, including 18% GST` : `Preview amount for ${label}, including 18% GST, not included in totals`} aria-describedby={amountTooLarge ? `${inputId}-amount-overflow` : undefined}>{pricePending ? "To be confirmed" : tierPending ? "Pending" : amountTooLarge ? "Too large" : grossAmount === null ? "Pending" : moneyPaise(grossAmount)}</output></div>
      <EstimateLineActions name={line.mainLineName} disabled={!editable || !selectionEditable || required || !line.included && !configuredLineCanInclude(line)} included={line.included}
        onToggle={() => onUpdateLine(line.key, { included: !line.included })}
        onResetQuantity={line.dimensionsMandatory || !quantityEditable || sales && !line.included ? undefined : () =>
          onUpdateLine(line.key, salesRoomLines
            ? suggestedQuantityChange(line, new Map(salesRoomLines.map(item => [item.key, item])))
            : { quantity: 1 })} />
    </>}>
    {line.included && tierPending ? <p className="configured-estimate-line__message" role="status">Choose a tier to see the price.</p> : null}
    {sales && line.included && line.dimensionsMandatory && line.quantityBasis === "parent" && configuredDimensionsIssue(line)
      ? <p className="configured-estimate-line__message error" role="status">
        {line.quantityParentId ? "Enter item dimensions to confirm coverage. The source has no matching measurements."
          : "Choose a source item or enter item dimensions."}
      </p> : null}
    {sales && line.included && !line.dimensionsMandatory && !Number.isFinite(line.quantity)
      ? <p className="configured-estimate-line__message error" role="status">
        {line.quantityBasis === "parent" ? "Choose a matching source item or enter a manual quantity."
          : line.quantityBasis && line.quantityBasis !== "manual" ? "Complete the room measurements or enter a manual quantity."
          : "Enter a quantity in " + line.uomName + " to confirm this item."}
      </p> : null}
    {custom && line.included && line.itemType === "main_line" ? customCostingAction : null}
    {required ? <p className="configured-estimate-line__message">Required by {requiredBy!.join(", ")}. Remove the source item first to exclude this item.</p> : null}
    {!pricePending && !tierPending && includedPmc && !proposedCustomPricing ? <p className="configured-estimate-line__message configured-estimate-line__vendor-payable">
      Tentative vendor payable amount without GST: {pmcMargin?.vendorAmountPaise != null ? vendorCurrency.format(pmcMargin.vendorAmountPaise / 100) : "Unavailable"}
    </p> : null}
    {!tierPending && lowQuantityPolicyUnavailable ? <p className="configured-estimate-line__message" role="status">Low quantity pricing needs review. Refresh the current Configuration before saving.</p> : null}
    {!pricePending && !tierPending && lowQuantityImpact && lowQuantityImpact.amountPaise > 0 ? <p className="configured-estimate-line__message">Low quantity impact included{lowQuantityImpact.scope === "lisno_fee" ? " in Lisno fee" : ""}: {moneyPaise(lowQuantityImpact.amountPaise)} before GST.</p> : null}
    {line.included && selectedTier ? <EstimateLineTierDetails rowKey={line.key} label={label} tier={selectedTier}
      description={line.sourceMissing || !(line.applicableTiers ?? ["signature"]).includes(selectedTier) ? null : line.tierDescriptions?.[selectedTier]} /> : null}
    {showTierControl ? <EstimateLineTierNotes options={tierOptions} id={tierAvailabilityId} /> : null}
    {line.estimateNotes?.map((note, index) => <small key={index}>{note}</small>)}
    {sourceStatus === "draft" || sourceStatus === "inactive" ? <small className="configured-estimate-line__source">{sourceStatus === "draft" ? "Draft" : "Inactive"} source</small> : null}
    {componentCalculated && !aggregateOnly ? <small className="configured-estimate-line__component-rate">Calculated from configured components.</small> : line.rateSource === "manual" ? <small className="configured-estimate-line__component-rate">Saved price</small> : null}
    {line.dimensionsMandatory ? <EstimateDimensionsFields compact label={label} dimensions={line.dimensions} rule={line.dimensionRule} quantityUnit={line.uomName} disabled={!quantityEditable}
      needsReview={line.dimensionsNeedReview} onChange={dimensions => onUpdateLine(line.key, { dimensions })}
      onConfirm={() => onUpdateLine(line.key, { dimensionsNeedReview: false, uomNeedsQuantityReview: false, previousUomName: undefined })} /> : null}
    {line.included && line.pricingMode === "in_house" && !aggregateOnly && line.inHouseComponents !== undefined ? <div className="configured-estimate-line__options">
      <EstimateInHouseComponents line={line} editable={editable} onChange={(selectedInHouseComponentIds) => onUpdateLine(line.key, { selectedInHouseComponentIds })} />
    </div> : null}
    {!custom ? <EstimateComponentPricingStatus line={line} editable={editable}
      displayedIssue={editable ? configuredInHouseSelectionIssue(line) : undefined} /> : null}
    {proposedCustomPricing?.issue ? <p id={`${inputId}-proposal-message`} className="configured-estimate-line__message">{proposedCustomPricing.issue}</p> : null}
    {!proposedCustomPricing && (rateRequired || rateInvalid) ? <p id={`${inputId}-message`} className="configured-estimate-line__message error">{rateRequired ? "Configured price unavailable" : "Saved price is invalid. Choose an available configured tier."}</p> : null}
    {quantityInvalid && !line.dimensionsMandatory && (!sales || Number.isFinite(line.quantity)) ? <p className="configured-estimate-line__message error">Quantity must match {line.uomName} precision.</p> : null}
    {amountTooLarge ? <p id={`${inputId}-amount-overflow`} className="configured-estimate-line__message error">Amount too large for this quantity and price.</p> : null}
    {line.uomNeedsQuantityReview && !line.sourceMissing && !line.dimensionsMandatory ? <p className="configured-estimate-line__message" role="alert">Unit changed{line.previousUomName ? ` from ${line.previousUomName}` : ""} to {line.uomName}. Re-enter the quantity for this unit.</p> : null}
  </EstimateLineLayout>;
}
