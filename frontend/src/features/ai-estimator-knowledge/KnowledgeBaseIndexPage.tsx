import {
  keepPreviousData,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient
} from "@tanstack/react-query";
import {
  ListTree,
  Pencil,
  Plus,
  Search,
  Settings2,
  SlidersHorizontal,
  Trash2,
  X
} from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";

import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { resolveMainBasketImage } from "../../components/baskets/mainBasketImages";
import { Button } from "../../components/ui/Button";
import { ContextPanel } from "../../components/ui/ContextPanel";
import { Dialog } from "../../components/ui/Dialog";
import { Field, Input, Select, Textarea } from "../../components/ui/Field";
import { IconButton } from "../../components/ui/IconButton";
import { InlineMessage } from "../../components/ui/InlineMessage";
import { PageHeader } from "../../components/ui/PageHeader";
import { PageState } from "../../components/ui/PageState";
import { Surface } from "../../components/ui/Surface";
import { useVendorBasketRequestCount } from "../procurement/useVendorBasketRequestCount";
import { MaterialTemplateEditorButton } from "../material-signoff/MaterialTemplateEditor";
import {
  createKnowledgeBasket,
  getKnowledgeBasketDeletionImpact,
  listKnowledgeBaskets,
  listKnowledgeItems,
  listKnowledgeMasters,
  listKnowledgeSubBaskets,
  permanentlyDeleteKnowledgeBasket,
  updateKnowledgeBasket,
  type KnowledgeListParams
} from "./knowledgeApi";
import { syncKnowledgeBasketDeletion, syncKnowledgeBasketMutation } from "./knowledgeMutationSync";
import { knowledgeQueryKeys } from "./knowledgeQueryKeys";
import { KNOWLEDGE_ITEM_STATUS_LABELS } from "./knowledgePresentation";
import { KnowledgeVendorBlockers } from "./KnowledgeVendorBlockers";
import { KnowledgeBasketDeletionReturn } from "./KnowledgeBasketDeletionReturn";
import { useOpenBasketVendor } from "./basketDeletionNavigation";
import { KnowledgeBasketManagementDialog } from "./KnowledgeBasketManagementDialog";
import { KnowledgeSubBasketMargins } from "./KnowledgeSubBasketMargins";
import { KnowledgeBasketCard } from "./KnowledgeBasketCard";
import { KnowledgeBasketRequestReview } from "./KnowledgeBasketRequestReview";
import { CreateKnowledgeItemDialog } from "./CreateKnowledgeItemDialog";
import { KnowledgeSafetyNotice } from "./KnowledgeSafetyNotice";
import { KnowledgeIndexItemCard } from "./KnowledgeIndexItemCard";
import { KnowledgeMainLineNameDialog } from "./KnowledgeMainLineNameDialog";
import { KnowledgeMainLineDeleteDialog } from "./KnowledgeMainLineDeleteDialog";
import { KnowledgeRenamePenButton } from "./KnowledgeRenamePenButton";
import { KnowledgeSubBasketDeleteDialog, KnowledgeSubBasketEditor } from "./KnowledgeSubBasketDialogs";
import type { CatalogState } from "./knowledgeIndexPresentation";
import { collectAllKnowledgeMasterPages } from "./knowledgeMasterPagination";
import { KnowledgeLifecycleDialog } from "./KnowledgeLifecycleDialogs";
import type {
  KnowledgeBasket,
  KnowledgeBasketDeletionImpact,
  KnowledgeItemListItem,
  KnowledgeItemStatus,
  KnowledgeMaster,
  KnowledgeMasterType,
  KnowledgePermanentDeleteBasketResult,
  KnowledgeSubBasket
} from "./knowledgeTypes";
import "./ai-estimator-knowledge.css";
import "./knowledge-configuration-ui.css";
import "./knowledge-index.css";

const PAGE_SIZE = 20;
const FILTER_MASTER_TYPES = [
  "priorities",
  "modes",
  "surfaces",
  "uoms",
  "vendors"
] as const satisfies readonly KnowledgeMasterType[];

type FilterState = Omit<KnowledgeListParams, "limit" | "offset">;

/* Everything except the always-visible search box lives behind the "Filters" disclosure. */
const ADVANCED_FILTER_KEYS = [
  "basketId",
  "status",
  "priorityId",
  "modeId",
  "surfaceId",
  "uomId",
  "vendorId"
] as const satisfies readonly (keyof FilterState)[];

const emptyFilters: FilterState = {
  search: "",
  basketId: "",
  status: undefined,
  priorityId: "",
  modeId: "",
  surfaceId: "",
  uomId: "",
  vendorId: ""
};
function isVisibleFocusTarget(element: HTMLElement | null | undefined): element is HTMLElement {
  return Boolean(element?.isConnected && !element.closest("[hidden]"));
}

function errorMessage(error: Error | null): string {
  return error?.message ?? "The knowledge base could not be loaded.";
}

export function KnowledgeBaseIndexPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const openBasketVendor = useOpenBasketVendor();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [filters, setFilters] = useState<FilterState>(emptyFilters);
  const [appliedFilters, setAppliedFilters] = useState<FilterState>(emptyFilters);
  const [offset, setOffset] = useState(0);
  const [basketDialogOpen, setBasketDialogOpen] = useState(false);
  const [basketManagerOpen, setBasketManagerOpen] = useState(false);
  const basketRequestsOpen = searchParams.get("basketRequests") === "pending";
  const [basketEditor, setBasketEditor] = useState<KnowledgeBasket | null>(null);
  const [basketDelete, setBasketDelete] = useState<KnowledgeBasket | null>(null);
  const [subBasketEditor, setSubBasketEditor] = useState<{ basket: KnowledgeBasket; subBasket: KnowledgeSubBasket } | null>(null);
  const [subBasketDelete, setSubBasketDelete] = useState<{ basket: KnowledgeBasket; subBasket: KnowledgeSubBasket } | null>(null);
  const [mainLineEditorItem, setMainLineEditorItem] = useState<KnowledgeItemListItem | null>(null);
  const [mainLineDeleteItem, setMainLineDeleteItem] = useState<KnowledgeItemListItem | null>(null);
  const [itemDialogOpen, setItemDialogOpen] = useState(false);
  const [temporaryBasketId, setTemporaryBasketId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [advancedFiltersOpen, setAdvancedFiltersOpen] = useState(false);
  const [expandedBaskets, setExpandedBaskets] = useState<readonly string[]>([]);
  const [expandedSubBaskets, setExpandedSubBaskets] = useState<readonly string[]>([]);
  const [filteredCollapsedGroups, setFilteredCollapsedGroups] = useState<readonly string[]>([]);
  /* Component state only: the safety notice returns on the next visit. */
  const [noticeDismissed, setNoticeDismissed] = useState(false);
  const manageBasketsButtonRef = useRef<HTMLButtonElement>(null);
  const subBasketEditFocusRef = useRef<HTMLButtonElement>(null);
  const subBasketDeleteFocusRef = useRef<HTMLElement | null>(null);
  const subBasketDeletionCommittedRef = useRef(false);
  const basketHeaderRefs = useRef(new Map<string, HTMLButtonElement>());
  const indexFocusRef = useRef<HTMLDivElement>(null);
  const mainLineEditFocusRef = useRef<HTMLButtonElement>(null);
  const mainLineDeleteFocusRef = useRef<HTMLElement | null>(null);
  const mainLineDeletionCommittedRef = useRef(false);
  const subBasketHeaderRefs = useRef(new Map<string, HTMLButtonElement>());
  const filterCountDescriptionId = useId();

  const canCreate = hasFrontendPermission(
    auth.authorization,
    "ai_estimator_knowledge.configuration.create"
  );
  const canUpdate = hasFrontendPermission(
    auth.authorization,
    "ai_estimator_knowledge.configuration.update"
  );
  const canLifecycle = hasFrontendPermission(
    auth.authorization,
    "ai_estimator_knowledge.configuration.lifecycle"
  );
  const canManageBaskets = auth.user?.role === "super_admin" && (canCreate || canUpdate || canLifecycle);
  const canReviewRequests = auth.user?.role === "super_admin" && hasFrontendPermission(auth.authorization, "ai_estimator_knowledge.configuration.read");
  const requestCount = useVendorBasketRequestCount(canReviewRequests);
  const requestCountId = useId();
  const requestCountLabel = requestCount.isError
    ? requestCount.data === undefined ? "Count unavailable" : `${requestCount.data} pending (refresh failed)`
    : requestCount.isPending ? "Loading count…" : `${requestCount.data} pending`;
  const canCreateBasketInline = auth.user?.role === "super_admin" && canCreate;
  const request = { ...appliedFilters, limit: PAGE_SIZE, offset };
  const itemsQuery = useQuery({
    queryKey: knowledgeQueryKeys.itemList(request),
    queryFn: () => listKnowledgeItems(request),
    placeholderData: keepPreviousData
  });
  const basketsQuery = useQuery({
    queryKey: knowledgeQueryKeys.basketList({ limit: 100, offset: 0 }),
    queryFn: () => listKnowledgeBaskets({ limit: 100, offset: 0 })
  });
  const masterQueries = useQueries({
    queries: FILTER_MASTER_TYPES.map((type) => ({
      queryKey: type === "surfaces"
        ? knowledgeQueryKeys.masterCatalog(type)
        : knowledgeQueryKeys.masterList(type, { limit: 100, offset: 0 }),
      queryFn: () => type === "surfaces"
        ? collectAllKnowledgeMasterPages(
            (params) => listKnowledgeMasters(type, {
              ...params,
              includeArchived: true
            }),
            "Surface"
          )
        : listKnowledgeMasters(type, { limit: 100, offset: 0 })
    }))
  });
  const masters = useMemo(
    () =>
      Object.fromEntries(
        FILTER_MASTER_TYPES.map((type, index) => [
          type,
          masterQueries[index].data?.items ?? []
        ])
      ) as Readonly<Record<(typeof FILTER_MASTER_TYPES)[number], readonly KnowledgeMaster[]>>,
    [masterQueries]
  );
  /* Cards resolve unit and priority names from these two catalogs, so they share
     one state: still loading while either loads, degraded when either failed. */
  const priorityCatalogQuery = masterQueries[FILTER_MASTER_TYPES.indexOf("priorities")];
  const uomCatalogQuery = masterQueries[FILTER_MASTER_TYPES.indexOf("uoms")];
  const cardCatalogState: CatalogState =
    priorityCatalogQuery.isPending || uomCatalogQuery.isPending
      ? "loading"
      : priorityCatalogQuery.isError || uomCatalogQuery.isError
        ? "error"
        : "ready";
  const hasActiveFilters = Object.values(appliedFilters).some(Boolean);
  const isBasketExpanded = (basketId: string) => hasActiveFilters
    ? !filteredCollapsedGroups.includes(`main:${basketId}`)
    : expandedBaskets.includes(basketId);
  /* Unfiltered, every live basket gets a card even with no items yet — otherwise
     a freshly configured basket is invisible until its first item exists. */
  const groupedItems = useMemo(() => {
    const groups = new Map<string, { basketName: string; items: KnowledgeItemListItem[] }>();
    if (!hasActiveFilters) {
      for (const basket of basketsQuery.data?.items ?? []) {
        if (basket.status === "archived") continue;
        groups.set(basket.id, { basketName: basket.name, items: [] });
      }
    }
    for (const item of itemsQuery.data?.items ?? []) {
      const group = groups.get(item.basketId) ?? {
        basketName: item.basketName,
        items: []
      };
      group.items.push(item);
      groups.set(item.basketId, group);
    }
    return [...groups.entries()];
  }, [itemsQuery.data?.items, basketsQuery.data?.items, hasActiveFilters]);
  const subBasketQueries = useQueries({
    queries: groupedItems.map(([basketId]) => ({
      queryKey: [...knowledgeQueryKeys.subBasketLists(basketId), "index-catalog"],
      queryFn: () => collectAllKnowledgeMasterPages((page) => listKnowledgeSubBaskets(basketId, page), "Sub-Basket"),
      enabled: isBasketExpanded(basketId)
    }))
  });
  const deletionBasket = subBasketDelete
    ? basketsQuery.data?.items.find(({ id }) => id === subBasketDelete.basket.id)
    : undefined;
  const deletionSubBasketQuery = subBasketDelete
    ? subBasketQueries[groupedItems.findIndex(([basketId]) => basketId === subBasketDelete.basket.id)]
    : undefined;
  const deletionSubBasket = deletionSubBasketQuery?.data?.items.find(({ id, basketId }) =>
    id === subBasketDelete?.subBasket.id && basketId === subBasketDelete.basket.id);
  const subBasketDeleteDisabledReason = auth.user?.role !== "super_admin" || !canLifecycle
    ? "You no longer have permission to delete this Sub-Basket. Close this dialog and refresh your access."
    : !basketsQuery.isSuccess || !deletionSubBasketQuery?.isSuccess
      ? "The current basket catalog could not be verified. Close this dialog and refresh the catalog before deleting."
      : !deletionBasket || deletionBasket.status === "archived" || !deletionSubBasket
        ? "This Sub-Basket is no longer available for deletion under the reviewed Main Basket. Close this dialog and refresh the catalog."
        : undefined;
  const total = itemsQuery.data?.pagination.total ?? 0;
  useEffect(() => {
    if (!mainLineDeletionCommittedRef.current || !itemsQuery.isSuccess || itemsQuery.isPlaceholderData) return;
    const lastPageOffset = Math.max(0, Math.ceil(total / PAGE_SIZE) - 1) * PAGE_SIZE;
    if (offset > lastPageOffset) setOffset(lastPageOffset);
  }, [itemsQuery.isSuccess, itemsQuery.isPlaceholderData, offset, total]);
  const advancedFilterCount = ADVANCED_FILTER_KEYS.filter((key) => filters[key]).length;
  const appliedChips = useMemo(() => {
    const baskets = basketsQuery.data?.items ?? [];
    const chips: { key: keyof FilterState; label: string; value: string }[] = [];
    if (appliedFilters.search) {
      chips.push({ key: "search", label: "Search", value: appliedFilters.search });
    }
    if (appliedFilters.basketId) {
      chips.push({
        key: "basketId",
        label: "Basket",
        value: baskets.find(({ id }) => id === appliedFilters.basketId)?.name ?? "Unavailable"
      });
    }
    if (appliedFilters.status) {
      chips.push({
        key: "status",
        label: "Status",
        value: KNOWLEDGE_ITEM_STATUS_LABELS[appliedFilters.status]
      });
    }
    for (const type of FILTER_MASTER_TYPES) {
      const key = filterKey(type);
      const value = appliedFilters[key];
      if (!value) continue;
      chips.push({ key, label: filterLabel(type), value: nameFor(masters[type], value) });
    }
    return chips;
  }, [appliedFilters, basketsQuery.data?.items, masters]);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setOffset(0);
    setFilteredCollapsedGroups([]);
    setAppliedFilters(filters);
  }

  function resetFilters() {
    setFilters(emptyFilters);
    setAppliedFilters(emptyFilters);
    setOffset(0);
    setFilteredCollapsedGroups([]);
  }

  function removeFilter(key: keyof FilterState) {
    const cleared = key === "status" ? undefined : "";
    setFilters((current) => ({ ...current, [key]: cleared }));
    setAppliedFilters((current) => ({ ...current, [key]: cleared }));
    setOffset(0);
    setFilteredCollapsedGroups([]);
  }

  function toggleBasket(basketId: string) {
    if (hasActiveFilters) {
      toggleFilteredGroup(`main:${basketId}`);
      return;
    }
    setExpandedBaskets((current) =>
      current.includes(basketId)
        ? current.filter((id) => id !== basketId)
        : [...current, basketId]
    );
  }

  function toggleSubBasket(subBasketId: string) {
    if (hasActiveFilters) {
      toggleFilteredGroup(`child:${subBasketId}`);
      return;
    }
    setExpandedSubBaskets((current) => current.includes(subBasketId)
      ? current.filter((id) => id !== subBasketId) : [...current, subBasketId]);
  }

  function toggleFilteredGroup(key: string) {
    setFilteredCollapsedGroups((current) => current.includes(key)
      ? current.filter((id) => id !== key) : [...current, key]);
  }

  function dismissNotice() {
    setNoticeDismissed(true);
    window.setTimeout(() => document.getElementById("knowledge-search")?.focus(), 0);
  }

  function returnFocusToBasketManagerButton() {
    window.setTimeout(() => manageBasketsButtonRef.current?.focus(), 0);
  }

  function closeBasketManager() {
    setBasketManagerOpen(false);
    returnFocusToBasketManagerButton();
  }

  function closeSubBasketDelete() {
    if (subBasketDeletionCommittedRef.current || !isVisibleFocusTarget(subBasketDeleteFocusRef.current)) {
      subBasketDeleteFocusRef.current = subBasketDelete
        ? basketHeaderRefs.current.get(subBasketDelete.basket.id) ?? indexFocusRef.current
        : indexFocusRef.current;
    }
    setSubBasketDelete(null);
  }

  function mainLineDeleteDisabledReason(target: KnowledgeItemListItem): string | undefined {
    if (auth.user?.role !== "super_admin" || !canLifecycle) {
      return "You no longer have permission to delete this Main Line. Close this dialog and refresh your access.";
    }
    if (!itemsQuery.isSuccess || itemsQuery.isPlaceholderData || !basketsQuery.isSuccess || basketsQuery.isPlaceholderData) {
      return "The current item and basket catalogs could not be verified. Close this dialog and refresh the catalogs before deleting.";
    }
    const current = itemsQuery.data.items.find((item) => item.mainLineId === target.mainLineId);
    const basket = basketsQuery.data.items.find(({ id }) => id === target.basketId);
    if (!current || current.basketId !== target.basketId || (current.subBasketId ?? null) !== (target.subBasketId ?? null)
      || current.itemType === "temporary" || current.status === "active" || !current.allowedActions.includes("archive")
      || !basket || basket.status === "archived") {
      return "This Main Line is no longer available for deletion in the reviewed location. Close this dialog and refresh the catalog.";
    }
    if (target.subBasketId) {
      const catalog = subBasketQueries[groupedItems.findIndex(([basketId]) => basketId === target.basketId)];
      if (!catalog?.isSuccess || catalog.isPlaceholderData) {
        return "The current Sub-Basket catalog could not be verified. Close this dialog and refresh the catalog before deleting.";
      }
      if (!catalog.data.items.some(({ id, basketId }) => id === target.subBasketId && basketId === target.basketId)) {
        return "The reviewed Sub-Basket is no longer available. Close this dialog and refresh the catalog.";
      }
    }
    return undefined;
  }

  function closeMainLineDelete() {
    if (mainLineDeletionCommittedRef.current || !isVisibleFocusTarget(mainLineDeleteFocusRef.current)) {
      const subBasketHeader = mainLineDeleteItem?.subBasketId
        ? subBasketHeaderRefs.current.get(mainLineDeleteItem.subBasketId) : undefined;
      const basketHeader = mainLineDeleteItem ? basketHeaderRefs.current.get(mainLineDeleteItem.basketId) : undefined;
      mainLineDeleteFocusRef.current = isVisibleFocusTarget(subBasketHeader) ? subBasketHeader
        : isVisibleFocusTarget(basketHeader) ? basketHeader : indexFocusRef.current;
    }
    setMainLineDeleteItem(null);
  }

  function renderItemCard(item: KnowledgeItemListItem) {
    return <KnowledgeIndexItemCard
      key={item.id}
      item={item}
      uoms={masters.uoms}
      priorities={masters.priorities}
      catalogState={cardCatalogState}
      onOpen={() => navigate(`/admin/configuration/estimation/items/${encodeURIComponent(item.mainLineId)}`)}
      onEditName={auth.user?.role === "super_admin" && canUpdate && !itemsQuery.isError && item.status !== "archived"
        ? (trigger) => {
            mainLineEditFocusRef.current = trigger;
            setMainLineEditorItem(item);
          }
        : undefined}
      onDelete={!mainLineDeleteDisabledReason(item) ? (trigger) => {
        mainLineDeleteFocusRef.current = trigger;
        mainLineDeletionCommittedRef.current = false;
        setMainLineDeleteItem(item);
      } : undefined}
    />;
  }

  return (
    <div ref={indexFocusRef} className="knowledge-page knowledge-page--index" tabIndex={-1} aria-labelledby="knowledge-base-title">
      <PageHeader
        id="knowledge-base-title"
        eyebrow="Configuration"
        title="AI Estimator Knowledge Base"
        description="Maintain structured cost, time, scope, quality, and recommendation rules for future AI estimation."
        actions={
          <>
            <MaterialTemplateEditorButton />
            <Button
              variant="secondary"
              leadingIcon={<Settings2 />}
              onClick={() => navigate("/admin/configuration/estimation/reusable-values")}
            >
              Manage reusable values
            </Button>
            {auth.user?.role === "super_admin" && hasFrontendPermission(auth.authorization, "workflow_timelines.read") ? (
              <Button variant="secondary" onClick={() => navigate("/admin/configuration/estimation/workflow-timelines")}>
                Design &amp; execution timelines
              </Button>
            ) : null}
            {canReviewRequests ? (
              <>
              <Button
                variant="secondary"
                aria-label="Main Basket requests"
                aria-describedby={requestCountId}
                aria-expanded={basketRequestsOpen}
                onClick={() => {
                  const next = new URLSearchParams(searchParams);
                  if (basketRequestsOpen) next.delete("basketRequests");
                  else next.set("basketRequests", "pending");
                  setSearchParams(next);
                }}
              >
                Main Basket requests · <span id={requestCountId}>{requestCountLabel}</span>
              </Button>
              {requestCount.isError ? <Button variant="quiet" disabled={requestCount.isFetching} onClick={() => void requestCount.refetch()}>Retry request count</Button> : null}
              </>
            ) : null}
            {canManageBaskets ? (
              <Button
                ref={manageBasketsButtonRef}
                variant="secondary"
                leadingIcon={<ListTree />}
                onClick={() => setBasketManagerOpen(true)}
              >
                Manage baskets
              </Button>
            ) : null}
            {canCreate ? (
              <Button
                variant="secondary"
                leadingIcon={<Plus />}
                onClick={() => setBasketDialogOpen(true)}
              >
                Add main basket
              </Button>
            ) : null}
            {canCreate ? (
              <Button
                variant="secondary"
                leadingIcon={<Plus />}
                onClick={() => setTemporaryBasketId("")}
              >
                Add temporary item
              </Button>
            ) : null}
            {canCreate ? (
              <Button leadingIcon={<Plus />} onClick={() => setItemDialogOpen(true)}>
                Add estimation item
              </Button>
            ) : null}
          </>
        }
      />
      {noticeDismissed ? null : (
        <KnowledgeSafetyNotice onDismiss={dismissNotice} />
      )}
      {canReviewRequests && basketRequestsOpen ? <KnowledgeBasketRequestReview navigationKey={location.key} requestId={searchParams.get("basketRequestId")} canDecide={canCreate} /> : null}
      {announcement ? (
        <p className="sr-only" role="status">
          {announcement}
        </p>
      ) : null}

      {basketsQuery.isError || masterQueries.some(({ isError }) => isError) ? (
        <InlineMessage tone="warning" title="Some filters are unavailable">
          Knowledge items remain available, but one or more reusable-value filters could not be loaded.
        </InlineMessage>
      ) : null}

      <Surface as="section" className="knowledge-filter-panel" variant="subtle">
        <form onSubmit={applyFilters}>
          <div className="knowledge-search-bar">
            <Field
              id="knowledge-search"
              className="knowledge-search-bar__field"
              label="Search Basket or Main Line"
            >
              {(controlProps) => (
                <div className="knowledge-search-control">
                  <Search className="knowledge-search-control__icon" aria-hidden="true" />
                  <Input
                    {...controlProps}
                    type="search"
                    placeholder="Search by basket or main line name"
                    value={filters.search ?? ""}
                    onChange={(event) =>
                      setFilters((current) => ({ ...current, search: event.target.value }))
                    }
                  />
                </div>
              )}
            </Field>
            <div className="knowledge-search-bar__actions">
              <span className="knowledge-filter-action-wrap">
                <IconButton
                  type="button"
                  variant="secondary"
                  className="knowledge-search-action"
                  label="Filters"
                  tooltip="Filters"
                  icon={<SlidersHorizontal aria-hidden="true" />}
                  aria-expanded={advancedFiltersOpen}
                  aria-controls="knowledge-advanced-filters"
                  aria-describedby={advancedFilterCount > 0 ? filterCountDescriptionId : undefined}
                  onClick={() => setAdvancedFiltersOpen((open) => !open)}
                />
                {advancedFilterCount > 0 ? (
                  <>
                    <span className="knowledge-filter-count" aria-hidden="true">
                      {advancedFilterCount}
                    </span>
                    <span className="sr-only" id={filterCountDescriptionId}>
                      {advancedFilterCount} {advancedFilterCount === 1 ? "filter" : "filters"} selected
                    </span>
                  </>
                ) : null}
              </span>
              <IconButton
                type="submit"
                className="knowledge-search-action"
                label="Search"
                tooltip="Search"
                icon={<Search aria-hidden="true" />}
              />
            </div>
          </div>

          {appliedChips.length > 0 ? (
            <div className="knowledge-filter-chips">
              <span className="knowledge-filter-chips__label">Applied</span>
              <ul aria-label="Applied filters">
                {appliedChips.map((chip) => (
                  <li key={chip.key} className="knowledge-chip">
                    <span className="knowledge-chip__label">{chip.label}</span>
                    <span className="knowledge-chip__value">{chip.value}</span>
                    <button
                      type="button"
                      className="knowledge-chip__remove"
                      aria-label={`Remove ${chip.label} filter`}
                      onClick={() => removeFilter(chip.key)}
                    >
                      <X aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
              <Button type="button" size="compact" variant="quiet" onClick={resetFilters}>
                Clear all
              </Button>
            </div>
          ) : null}

          <div
            id="knowledge-advanced-filters"
            className="knowledge-advanced-filters"
            hidden={!advancedFiltersOpen}
          >
            <div className="knowledge-filter-grid">
            <FilterSelect
              id="knowledge-basket-filter"
              label="Basket"
              value={filters.basketId}
              options={(basketsQuery.data?.items ?? []).map(({ id, name }) => ({ id, name }))}
              onChange={(basketId) => setFilters((current) => ({ ...current, basketId }))}
            />
            <FilterSelect
              id="knowledge-status-filter"
              label="Status"
              value={filters.status}
              options={(["draft", "active", "inactive", "archived"] as const).map(
                (status) => ({ id: status, name: KNOWLEDGE_ITEM_STATUS_LABELS[status] })
              )}
              onChange={(status) =>
                setFilters((current) => ({
                  ...current,
                  status: status ? (status as KnowledgeItemStatus) : undefined
                }))
              }
            />
            {FILTER_MASTER_TYPES.map((type) => (
              <FilterSelect
                key={type}
                id={`knowledge-${type}-filter`}
                label={filterLabel(type)}
                value={filters[filterKey(type)]}
                options={masters[type]
                  .filter((master) => type !== "surfaces" || master.status === "active")
                  .map(({ id, name }) => ({ id, name }))}
                onChange={(value) =>
                  setFilters((current) => ({ ...current, [filterKey(type)]: value }))
                }
              />
            ))}
            </div>
            <div className="knowledge-filter-actions">
              <Button type="button" variant="quiet" onClick={resetFilters}>
                Clear filters
              </Button>
              <Button type="submit">Apply filters</Button>
            </div>
          </div>
        </form>
      </Surface>

      {itemsQuery.isFetching && itemsQuery.data ? (
        <p className="knowledge-refresh-status" role="status">
          Refreshing knowledge items…
        </p>
      ) : null}
      {itemsQuery.isError && itemsQuery.data ? <InlineMessage tone="warning" role="alert" title="Knowledge items could not refresh">
        Showing the last loaded items. Retry to load current names before editing.
        <Button type="button" variant="quiet" onClick={() => void itemsQuery.refetch()}>Retry knowledge items</Button>
      </InlineMessage> : null}
      {itemsQuery.isPending ? (
        <PageState state="loading" message="Loading knowledge items…" />
      ) : itemsQuery.isError && !itemsQuery.data ? (
        <PageState
          state="error"
          message={errorMessage(itemsQuery.error)}
          action={{ label: "Try again", onAction: () => void itemsQuery.refetch() }}
        />
      ) : groupedItems.length === 0 ? (
        <PageState
          state="empty"
          message={
            hasActiveFilters
              ? "No estimation items match these filters."
              : "No main baskets have been added yet."
          }
          action={
            canCreate
              ? hasActiveFilters
                ? { label: "Add estimation item", onAction: () => setItemDialogOpen(true) }
                : { label: "Add main basket", onAction: () => setBasketDialogOpen(true) }
              : undefined
          }
        />
      ) : (
        <div className="knowledge-basket-groups" aria-label="Knowledge items">
          {groupedItems.map(([basketId, group], groupIndex) => {
            const expanded = isBasketExpanded(basketId);
            const basketImage = resolveMainBasketImage(group.basketName);
            const panelId = `knowledge-basket-panel-${basketId}`;
            const subBasketQuery = subBasketQueries[groupIndex];
            const basketRecord = basketsQuery.data?.items.find(({ id }) => id === basketId);
            const catalogSubBaskets = subBasketQuery?.data?.items ?? [];
            const subBasketNames = new Map<string, string>();
            if (!hasActiveFilters) for (const subBasket of catalogSubBaskets) {
              subBasketNames.set(subBasket.id, subBasket.name);
            }
            for (const item of group.items) if (item.subBasketId) {
              if (!subBasketNames.has(item.subBasketId)) subBasketNames.set(item.subBasketId,
                catalogSubBaskets.find(({ id }) => id === item.subBasketId)?.name ?? item.subBasketName ?? "Unavailable Sub-Basket");
            }
            const directItems = group.items.filter((item) => !item.subBasketId);
            const directKey = `direct:${basketId}`;
            const directExpanded = hasActiveFilters
              ? !filteredCollapsedGroups.includes(`child:${directKey}`)
              : !expandedSubBaskets.includes(directKey);
            /* A filtered group whose basket record is not loaded has no description. */
            const basketDescription = (basketsQuery.data?.items ?? [])
              .find(({ id }) => id === basketId)?.description?.trim();
            return (
            <KnowledgeBasketCard
              key={basketId}
              variant="main"
              name={group.basketName}
              panelId={panelId}
              imageUrl={basketImage}
              countText={`${group.items.length} ${group.items.length === 1 ? "item" : "items"} on this page`}
              expanded={expanded}
              onToggle={() => toggleBasket(basketId)}
              toggleRef={(element) => {
                if (element) basketHeaderRefs.current.set(basketId, element);
                else basketHeaderRefs.current.delete(basketId);
              }}
              description={basketDescription}
              creationActions={canCreate ? <>
                {canCreate ? <Button size="compact" variant="secondary" leadingIcon={<Plus />} onClick={() => setItemDialogOpen(true)}>Add estimation item<span className="sr-only"> to {group.basketName}</span></Button> : null}
                {canCreate ? <Button size="compact" variant="secondary" leadingIcon={<Plus />} onClick={() => setTemporaryBasketId(basketId)}>Add temporary item<span className="sr-only"> to {group.basketName}</span></Button> : null}
              </> : undefined}
              actions={canUpdate || canLifecycle ? <>
                {canUpdate ? <Button
                  variant="quiet"
                  className="knowledge-icon-action"
                  aria-label={`Edit basket ${group.basketName}`}
                  title="Edit basket"
                  leadingIcon={<Pencil />}
                  onClick={() => setBasketEditor((basketsQuery.data?.items ?? []).find(({ id }) => id === basketId) ?? null)}
                /> : null}
                {canLifecycle ? <Button
                  variant="destructive-outline"
                  className="knowledge-icon-action knowledge-icon-action--danger"
                  aria-label={`Delete ${group.basketName}`}
                  title="Delete basket"
                  leadingIcon={<Trash2 />}
                  onClick={() => setBasketDelete((basketsQuery.data?.items ?? []).find(({ id }) => id === basketId) ?? null)}
                /> : null}
              </> : undefined}
            >
              {subBasketQuery?.isPending ? <p role="status">Loading Sub-Baskets…</p> : null}
              {subBasketQuery?.isError ? <InlineMessage tone="warning" role="alert">Sub-Baskets could not be loaded. Known items remain available. <Button type="button" variant="quiet" onClick={() => void subBasketQuery.refetch()}>Retry Sub-Baskets</Button></InlineMessage> : null}
              <div className="knowledge-basket-sections">
                {Array.from(subBasketNames, ([subBasketId, subBasketName]) => {
                  const subItems = group.items.filter((item) => item.subBasketId === subBasketId);
                  const subBasketRecord = catalogSubBaskets.find(({ id, basketId: parentId }) => id === subBasketId && parentId === basketId);
                  const subExpanded = hasActiveFilters
                    ? !filteredCollapsedGroups.includes(`child:${subBasketId}`)
                    : expandedSubBaskets.includes(subBasketId);
                  const subPanelId = `knowledge-sub-basket-panel-${subBasketId}`;
                  return <KnowledgeBasketCard
                    key={subBasketId}
                    variant="sub"
                    name={subBasketName}
                    panelId={subPanelId}
                    imageUrl={null}
                    headerDetails={<KnowledgeSubBasketMargins basketId={basketId} subBasketId={subBasketId}
                      subBasketName={subBasketName} enabled={expanded}
                      readOnly={!canUpdate || auth.user?.role !== "super_admin" || !basketRecord || !subBasketRecord || basketRecord.status === "archived" || basketsQuery.isError || subBasketQuery?.isError === true} />}
                    countText={`${subItems.length} ${subItems.length === 1 ? "item" : "items"} on this page`}
                    expanded={subExpanded}
                    onToggle={() => toggleSubBasket(subBasketId)}
                    toggleRef={(element) => {
                      if (element) subBasketHeaderRefs.current.set(subBasketId, element);
                      else subBasketHeaderRefs.current.delete(subBasketId);
                    }}
                    actions={<>
                      {auth.user?.role === "super_admin" && canUpdate && !basketsQuery.isError && !subBasketQuery?.isError && basketRecord?.status !== "archived" && basketRecord && subBasketRecord ? <KnowledgeRenamePenButton
                        label={`Edit Sub-Basket name for ${subBasketName}`}
                        onClick={(event) => {
                          subBasketEditFocusRef.current = event.currentTarget;
                          setSubBasketEditor({ basket: basketRecord, subBasket: subBasketRecord });
                        }}
                      /> : null}
                      {auth.user?.role === "super_admin" && canLifecycle && basketsQuery.isSuccess && subBasketQuery?.isSuccess && basketRecord && basketRecord.status !== "archived" && subBasketRecord ? <Button
                        size="compact"
                        variant="destructive-outline"
                        className="knowledge-icon-action knowledge-icon-action--danger knowledge-sub-basket__delete"
                        aria-label={`Delete Sub-Basket ${subBasketName} permanently`}
                        title="Delete Sub-Basket"
                        leadingIcon={<Trash2 />}
                        onClick={(event) => {
                          subBasketDeleteFocusRef.current = event.currentTarget;
                          subBasketDeletionCommittedRef.current = false;
                          setSubBasketDelete({ basket: basketRecord, subBasket: subBasketRecord });
                        }}
                      /> : null}
                    </>}
                  >
                    {subItems.length ? <div className="knowledge-item-grid">{subItems.map(renderItemCard)}</div>
                      : <p>{!hasActiveFilters && total <= PAGE_SIZE ? "No items in this Sub-Basket yet." : "No items from this Sub-Basket on this page."}</p>}
                  </KnowledgeBasketCard>;
                })}
                {directItems.length ? <KnowledgeBasketCard
                  variant="direct"
                  name="Items directly under Main Basket"
                  panelId={`knowledge-direct-items-${basketId}`}
                  imageUrl={null}
                  countText={`${directItems.length} ${directItems.length === 1 ? "item" : "items"} on this page`}
                  expanded={directExpanded}
                  onToggle={() => toggleSubBasket(directKey)}
                >
                  <div className="knowledge-item-grid">{directItems.map(renderItemCard)}</div>
                </KnowledgeBasketCard> : null}
              </div>
              {subBasketQuery?.isSuccess && subBasketNames.size === 0 && directItems.length === 0 ? <p>{!hasActiveFilters && total <= PAGE_SIZE
                ? "No Sub-Baskets or items are available in this Main Basket."
                : "No items from this Main Basket on this page."}</p> : null}
            </KnowledgeBasketCard>
            );
          })}
        </div>
      )}

      {total > PAGE_SIZE ? (
        <nav className="knowledge-pagination" aria-label="Knowledge item pages">
          <Button
            variant="secondary"
            disabled={offset === 0}
            onClick={() => setOffset((current) => Math.max(0, current - PAGE_SIZE))}
          >
            Previous
          </Button>
          <span>
            {offset + 1}–{Math.min(offset + PAGE_SIZE, total)} of {total}
          </span>
          <Button
            variant="secondary"
            disabled={offset + PAGE_SIZE >= total}
            onClick={() => setOffset((current) => current + PAGE_SIZE)}
          >
            Next
          </Button>
        </nav>
      ) : null}

      {basketDialogOpen ? (
        <BasketEditorDialog
          onClose={() => setBasketDialogOpen(false)}
          onCreated={async (basket) => {
            await syncKnowledgeBasketMutation(queryClient, basket);
            setBasketDialogOpen(false);
          }}
        />
      ) : null}
      {basketManagerOpen ? (
        <KnowledgeBasketManagementDialog
          canCreate={canCreate}
          onCreate={() => setBasketDialogOpen(true)}
          canUpdate={canUpdate}
          canLifecycle={canLifecycle}
          onClose={closeBasketManager}
          onEdit={setBasketEditor}
          onDelete={setBasketDelete}
          onOpenVendor={openBasketVendor}
          childDialogOpen={Boolean(basketDialogOpen || basketEditor || basketDelete)}
        />
      ) : null}
      {basketEditor ? (
        <BasketEditorDialog
          existing={basketEditor}
          onClose={() => setBasketEditor(null)}
          onCreated={async (basket) => {
            await syncKnowledgeBasketMutation(queryClient, basket);
            setAnnouncement(`Main basket renamed to “${basket.name}”.`);
            setBasketEditor(null);
          }}
        />
      ) : null}
      <KnowledgeBasketDeletionReturn fallbackFocusRef={indexFocusRef} renderMain={(basket, close) => <PermanentDeleteBasketDialog basket={basket}
        onOpenVendor={(vendorId) => openBasketVendor(vendorId, basket.id)} onClose={close}
        onDeleted={async (result) => { await syncKnowledgeBasketDeletion(queryClient, result.basketId); close(); }} />} />
      {basketDelete ? (
        <PermanentDeleteBasketDialog
          basket={basketDelete}
          onOpenVendor={(vendorId) => openBasketVendor(vendorId, basketDelete.id)}
          onClose={() => setBasketDelete(null)}
          onDeleted={async (result, basketName) => {
            await syncKnowledgeBasketDeletion(queryClient, result.basketId);
            setAnnouncement(`Main basket “${basketName}” was permanently deleted.`);
            setBasketDelete(null);
            /* Only return focus to the manager if the deletion started there. */
            if (basketManagerOpen) {
              setBasketManagerOpen(false);
              returnFocusToBasketManagerButton();
            }
          }}
        />
      ) : null}
      {subBasketEditor ? <KnowledgeSubBasketEditor
        basket={subBasketEditor.basket}
        existing={subBasketEditor.subBasket}
        fallbackFocusRef={subBasketEditFocusRef}
        returnFocusRef={subBasketEditFocusRef}
        onClose={() => setSubBasketEditor(null)}
        onSaved={(saved) => {
          setSubBasketEditor(null);
          setAnnouncement(`Sub-Basket renamed to “${saved.name}”.`);
        }}
      /> : null}
      {subBasketDelete ? <KnowledgeSubBasketDeleteDialog
        basket={subBasketDelete.basket}
        subBasket={subBasketDelete.subBasket}
        onOpenVendor={(vendorId) => openBasketVendor(vendorId, subBasketDelete.basket.id, subBasketDelete.subBasket.id)}
        returnFocusRef={subBasketDeleteFocusRef}
        fallbackFocusRef={indexFocusRef}
        disabledReason={subBasketDeleteDisabledReason}
        onCommitted={() => { subBasketDeletionCommittedRef.current = true; }}
        onClose={closeSubBasketDelete}
        onDeleted={(name) => {
          setAnnouncement(`Sub-Basket “${name}” was permanently deleted.`);
          closeSubBasketDelete();
        }}
      /> : null}
      {mainLineEditorItem ? <KnowledgeMainLineNameDialog
        mainLineId={mainLineEditorItem.mainLineId}
        listedName={mainLineEditorItem.mainLineName}
        returnFocusRef={mainLineEditFocusRef}
        onClose={() => setMainLineEditorItem(null)}
        onSaved={(saved) => {
          setMainLineEditorItem(null);
          setAnnouncement(`Main Line renamed to “${saved.mainLineName}”.`);
        }}
      /> : null}
      {mainLineDeleteItem ? <KnowledgeMainLineDeleteDialog
        target={mainLineDeleteItem}
        disabledReason={mainLineDeleteDisabledReason(mainLineDeleteItem)}
        returnFocusRef={mainLineDeleteFocusRef}
        fallbackFocusRef={indexFocusRef}
        onClose={closeMainLineDelete}
        onCommitted={(item) => {
          mainLineDeletionCommittedRef.current = true;
          setAnnouncement(`Main Line “${item.mainLineName}” was permanently deleted.`);
        }}
        onDeleted={closeMainLineDelete}
      /> : null}
      {temporaryBasketId !== null && <CreateKnowledgeItemDialog itemType="temporary" initialBasketId={temporaryBasketId}
        canCreateBasket={canCreateBasketInline}
        onClose={() => setTemporaryBasketId(null)} onCreated={async (id) => {
          setTemporaryBasketId(null);
          navigate(`/admin/configuration/estimation/items/${encodeURIComponent(id)}`);
        }} />}
      {itemDialogOpen ? (
        <CreateKnowledgeItemDialog
          canCreateBasket={canCreateBasketInline}
          onClose={() => setItemDialogOpen(false)}
          onCreated={async (mainLineId) => {
            await queryClient.invalidateQueries({ queryKey: knowledgeQueryKeys.itemLists() });
            setItemDialogOpen(false);
            navigate(`/admin/configuration/estimation/items/${encodeURIComponent(mainLineId)}`);
          }}
        />
      ) : null}
    </div>
  );
}

function PermanentDeleteBasketDialog({
  basket,
  onOpenVendor,
  onClose,
  onDeleted
}: {
  readonly basket: KnowledgeBasket;
  readonly onOpenVendor: (vendorId: string) => void;
  readonly onClose: () => void;
  readonly onDeleted: (
    result: KnowledgePermanentDeleteBasketResult,
    basketName: string
  ) => Promise<void>;
}) {
  const queryClient = useQueryClient();
  const [confirmationName, setConfirmationName] = useState("");
  const [reason, setReason] = useState("");
  const [saved, setSaved] = useState<KnowledgePermanentDeleteBasketResult | null>(null);
  const [refreshError, setRefreshError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [conflictRefresh, setConflictRefresh] = useState<
    "none" | "refreshed" | "failed"
  >("none");
  const [requiresFreshImpact, setRequiresFreshImpact] = useState(false);
  const impactQuery = useQuery({
    queryKey: knowledgeQueryKeys.basketDeletionImpact(basket.id),
    queryFn: () => getKnowledgeBasketDeletionImpact(basket.id),
    retry: false,
    staleTime: 0,
    refetchOnMount: "always",
    enabled: !saved
  });
  const impact = impactQuery.data;
  const vendorCount = impact?.vendorReferenceCount ?? 0;
  const seenVendorBlockers = useRef(false);
  if (vendorCount > 0) seenVendorBlockers.current = true;
  const [vendorReview, setVendorReview] = useState<{ count: number; mismatch: boolean } | null>(null);
  const onVendorMismatch = useCallback((mismatch: boolean) => setVendorReview({ count: vendorCount, mismatch }), [vendorCount]);
  const vendorListBlocked = seenVendorBlockers.current && (vendorReview?.count !== vendorCount || vendorReview.mismatch);

  async function finishDeletion(result: KnowledgePermanentDeleteBasketResult) {
    setRefreshing(true);
    setRefreshError("");
    try {
      await onDeleted(result, impact?.basketName ?? basket.name);
    } catch {
      setRefreshError("The Main Basket was permanently deleted, but the catalog could not refresh. Retry the refresh; deletion will not run again.");
    } finally { setRefreshing(false); }
  }

  async function refreshImpact(): Promise<boolean> {
    setConfirmationName("");
    setRequiresFreshImpact(true);
    const refreshed = await impactQuery.refetch();
    const succeeded = refreshed.isSuccess;
    setRequiresFreshImpact(!succeeded);
    return succeeded;
  }

  async function retryImpact() {
    const succeeded = await refreshImpact();
    if (conflictRefresh !== "none") {
      setConflictRefresh(succeeded ? "refreshed" : "failed");
    }
  }

  const mutation = useMutation({
    mutationFn: () => {
      if (!impact) throw new Error("Deletion impact is unavailable.");
      return permanentlyDeleteKnowledgeBasket(basket.id, {
        expectedVersion: impact.version,
        confirmationName,
        reason: reason.trim()
      });
    },
    onSuccess: async (result) => { setSaved(result); await finishDeletion(result); },
    onError: async (error) => {
      if (error instanceof ApiError && error.code === "VERSION_CONFLICT") {
        setConfirmationName("");
        await queryClient.invalidateQueries({ queryKey: knowledgeQueryKeys.basketLists() });
        setConflictRefresh(await refreshImpact() ? "refreshed" : "failed");
      }
    }
  });
  const busy = impactQuery.isFetching || mutation.isPending || requiresFreshImpact || refreshing;
  const nameMatches = Boolean(impact && confirmationName === impact.basketName);
  const canSubmit = Boolean(
    impact && !vendorListBlocked && !(impact.vendorReferenceCount ?? 0) && nameMatches && reason.trim() && !busy && !impactQuery.isError && !saved
  );
  const mutationError = mutation.error;
  const mutationErrorMessage =
    mutationError instanceof ApiError && mutationError.code === "VERSION_CONFLICT"
      ? null
      : mutationError?.message ?? null;

  return (
    <Dialog
      title="Delete basket?"
      tone="danger"
      icon={<Trash2 aria-hidden="true" />}
      eyebrow="Irrecoverable action"
      description={`“${impact?.basketName ?? basket.name}” and everything inside it will be permanently deleted. This cannot be undone.`}
      onClose={onClose}
      busy={mutation.isPending || refreshing}
      role="alertdialog"
    >
      <form
        className="ui-dialog__form knowledge-dialog-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (canSubmit) mutation.mutate();
        }}
      >
        <div className="ui-dialog__body knowledge-dialog-body knowledge-basket-delete">
          {refreshError ? <InlineMessage tone="warning" title="Main Basket deleted" role="status">{refreshError}</InlineMessage> : null}
          {!saved && impactQuery.isPending ? (
            <PageState state="loading" message="Checking whether this basket can be deleted…" />
          ) : !saved && impactQuery.isError ? (
            <PageState
              state="error"
              message={errorMessage(impactQuery.error)}
              action={{
                label: "Retry impact check",
                onAction: () => void retryImpact()
              }}
            />
          ) : !saved && impact ? (
            <><BasketDeletionImpactSummary impact={impact} />
              {seenVendorBlockers.current ? <KnowledgeVendorBlockers basketId={basket.id} vendorReferenceCount={vendorCount}
                onOpenVendor={onOpenVendor} onRefreshImpact={retryImpact} onMismatchChange={onVendorMismatch}
                disabled={mutation.isPending || refreshing} /> : null}
            </>
          ) : null}

          {conflictRefresh === "refreshed" ? (
            <InlineMessage tone="warning" title="Basket changed">
              Review the refreshed impact and enter the exact current basket name again. The deletion was not retried.
            </InlineMessage>
          ) : null}
          {conflictRefresh === "failed" ? (
            <InlineMessage tone="error" title="Impact refresh failed" role="alert">
              This basket changed, but its latest deletion impact could not be loaded. Retry the impact check before continuing.
            </InlineMessage>
          ) : null}
          {mutationErrorMessage ? (
            <InlineMessage tone="error" role="alert">
              {mutationErrorMessage}
            </InlineMessage>
          ) : null}

          {impact && !saved ? (
            <>
              <Field
                id="basket-delete-confirmation-name"
                label="Type basket name to confirm"
                hint={<>Enter <strong>{impact.basketName}</strong> exactly, including spaces and capitalization.</>}
                required
              >
                {(props) => (
                  <Input
                    {...props}
                    autoComplete="off"
                    maxLength={240}
                    value={confirmationName}
                    onChange={(event) => setConfirmationName(event.target.value)}
                  />
                )}
              </Field>
              <Field
                id="basket-delete-reason"
                label="Reason"
                hint="Recorded in the audit history for this permanent change."
                required
              >
                {(props) => (
                  <Textarea
                    {...props}
                    maxLength={1_000}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                  />
                )}
              </Field>
            </>
          ) : null}
        </div>
        <div className="ui-dialog__actions knowledge-dialog-actions">
          <Button type="button" variant={saved ? "quiet" : "destructive-outline"} onClick={onClose} disabled={mutation.isPending || refreshing}>
            {saved ? "Done" : "Cancel"}
          </Button>
          {saved ? <Button variant="secondary" busy={refreshing} onClick={() => void finishDeletion(saved)}>Retry catalog refresh</Button> : <Button
            type="submit"
            variant="destructive"
            busy={mutation.isPending}
            busyLabel="Deleting…"
            disabled={!canSubmit}
          >
            Delete
          </Button>}
        </div>
      </form>
    </Dialog>
  );
}

/* Retained vendor classifications block deletion; other references describe its impact. */
function BasketDeletionImpactSummary({ impact }: {
  readonly impact: KnowledgeBasketDeletionImpact;
}) {
  const plural = (count: number, one: string, many: string) => count === 1 ? one : many;
  return (
    <div className="knowledge-basket-delete__impact">
      <dl>
        <div>
          <dt>Main Lines deleted with it</dt>
          <dd>{impact.mainLineCount}</dd>
        </div>
        <div>
          <dt>Sub Baskets to delete</dt>
          <dd>{impact.subBasketCount ?? 0}</dd>
        </div>
        <div>
          <dt>References in other configurations</dt>
          <dd>{impact.historicalReferenceCount}</dd>
        </div>
      </dl>
      {(impact.vendorReferenceCount ?? 0) > 0 ? <InlineMessage tone="error" title="Permanent deletion is blocked">{impact.vendorReferenceCount} retained vendors reference this Main Basket. Reassign their classification before deleting it.</InlineMessage> : null}
      <InlineMessage tone="warning" title="This action cannot be undone">
        <p>
          {impact.mainLineCount === 0
            ? (impact.subBasketCount ?? 0) > 0
              ? "Deleting this basket also deletes its Sub Baskets."
              : "This basket is empty. Deleting it removes the basket itself."
            : `Deleting this basket also deletes ${impact.mainLineCount} ${plural(impact.mainLineCount, "Main Line", "Main Lines")} inside it, together with every revision, section and price version they own.`}
        </p>
        {impact.historicalReferenceCount > 0 ? (
          <p>
            {impact.historicalReferenceCount} {plural(impact.historicalReferenceCount, "reference", "references")} in other
            configurations point at this basket. Draft references will be removed. Active and superseded revisions
            keep their history and show the deleted target as unavailable.
          </p>
        ) : null}
        <p>A Super Admin can add this basket again afterwards; nothing is restored with it.</p>
      </InlineMessage>
      {impact.bootstrapOwned ? (
        <InlineMessage tone="warning" title="Supplied with the system">
          This basket was seeded when the knowledge base was set up. Deleting it is
          permitted, and it will not come back on its own.
        </InlineMessage>
      ) : null}
    </div>
  );
}

function filterKey(type: (typeof FILTER_MASTER_TYPES)[number]) {
  return ({
    priorities: "priorityId",
    modes: "modeId",
    surfaces: "surfaceId",
    uoms: "uomId",
    vendors: "vendorId"
  } as const)[type];
}

function filterLabel(type: (typeof FILTER_MASTER_TYPES)[number]) {
  return ({ priorities: "Priority", modes: "Mode", surfaces: "Surface", uoms: "UOM", vendors: "Vendor" } as const)[type];
}

function nameFor(masters: readonly KnowledgeMaster[], id: string | null) {
  if (!id) return "Not configured";
  return masters.find((master) => master.id === id)?.name ?? "Unavailable";
}

function FilterSelect({ id, label, value, options, onChange }: {
  readonly id: string;
  readonly label: string;
  readonly value?: string;
  readonly options: readonly { id: string; name: string }[];
  readonly onChange: (value: string) => void;
}) {
  return (
    <Field id={id} label={label}>
      {(controlProps) => (
        <Select {...controlProps} value={value ?? ""} onChange={(event) => onChange(event.target.value)}>
          <option value="">All</option>
          {options.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
        </Select>
      )}
    </Field>
  );
}

function BasketEditorDialog({ existing, onClose, onCreated }: {
  readonly existing?: KnowledgeBasket;
  readonly onClose: () => void;
  readonly onCreated: (basket: KnowledgeBasket) => Promise<void>;
}) {
  const formId = useId();
  const [name, setName] = useState(existing?.name ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [displayOrder, setDisplayOrder] = useState(String(existing?.displayOrder ?? ""));
  const [status, setStatus] = useState<"active" | "inactive">(existing?.status === "inactive" ? "inactive" : "active");
  const [saved, setSaved] = useState<KnowledgeBasket | null>(null);
  const [refreshError, setRefreshError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const displayOrderValid = !existing || (
    displayOrder.trim() !== "" &&
    Number.isSafeInteger(Number(displayOrder)) &&
    Number(displayOrder) >= 0
  );
  async function finishSave(basket: KnowledgeBasket) {
    setRefreshing(true);
    setRefreshError("");
    try { await onCreated(basket); }
    catch { setRefreshError("The Main Basket was saved, but the catalog could not refresh. Retry the refresh to see the latest list."); }
    finally { setRefreshing(false); }
  }
  const mutation = useMutation({
    mutationFn: () => existing
      ? updateKnowledgeBasket(existing.id, { expectedVersion: existing.version, name, description: description.trim() || null, displayOrder: Number(displayOrder), status })
      : createKnowledgeBasket({ name }),
    onSuccess: async (basket) => { setSaved(basket); await finishSave(basket); }
  });
  const busy = mutation.isPending || refreshing;
  return (
    <ContextPanel title={existing ? "Edit main basket" : "Add main basket"} eyebrow="Estimation configuration" onClose={onClose} busy={busy}
      width="medium"
      className="knowledge-context-panel"
      dirty={!saved && (name !== (existing?.name ?? "") || description !== (existing?.description ?? "") || displayOrder !== String(existing?.displayOrder ?? "") || status !== (existing?.status === "inactive" ? "inactive" : "active"))}
      footer={({ requestClose }) => (<div className="knowledge-dialog-actions"><Button type="button" variant={saved ? "quiet" : "destructive-outline"} onClick={requestClose}>{saved ? "Done" : "Cancel"}</Button>{saved ? <Button variant="secondary" busy={busy} onClick={() => void finishSave(saved)}>Retry catalog refresh</Button> : <Button type="submit" form={formId} busy={busy} disabled={!name.trim() || !displayOrderValid}>{existing ? "Save basket" : "Add main basket"}</Button>}</div>)}>
      <form id={formId} className="knowledge-dialog-form" onSubmit={(event) => { event.preventDefault(); if (!saved && !busy && name.trim() && displayOrderValid) mutation.mutate(); }}>
        <div className="knowledge-dialog-body">
          {refreshError ? <InlineMessage tone="warning" title="Main Basket saved" role="status">{refreshError}</InlineMessage> : null}
          {mutation.error ? <InlineMessage tone="error" role="alert">{mutation.error.message}</InlineMessage> : null}
          <Field id="basket-name" label="Basket name" required>{(props) => <Input {...props} value={name} disabled={busy || Boolean(saved)} onChange={(event) => setName(event.target.value)} />}</Field>
          {existing ? <Field id="basket-description" label="Description" hint="Optional context shown alongside the basket in the knowledge base.">{(props) => <Textarea {...props} value={description} disabled={busy || Boolean(saved)} onChange={(event) => setDescription(event.target.value)} />}</Field> : null}
          {existing ? (
            <div className="knowledge-form-grid">
              <Field id="basket-order" label="Display order" required hint="Lower numbers appear first.">{(props) => <Input {...props} type="number" min={0} step={1} value={displayOrder} disabled={busy || Boolean(saved)} onChange={(event) => setDisplayOrder(event.target.value)} />}</Field>
              <Field id="basket-status" label="Status">{(props) => <Select {...props} value={status} disabled={busy || Boolean(saved)} onChange={(event) => setStatus(event.target.value as typeof status)}><option value="active">Active</option><option value="inactive">Inactive</option></Select>}</Field>
            </div>
          ) : null}
        </div>

      </form>
    </ContextPanel>
  );
}
