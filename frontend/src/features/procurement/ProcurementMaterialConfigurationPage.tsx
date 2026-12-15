import { materialMasterKeys } from "../ai-estimator-knowledge/materialMasterApi";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ApiError, apiClient } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { resolveMainBasketImage } from "../../components/baskets/mainBasketImages";
import { Button } from "../../components/ui/Button";
import { InlineMessage } from "../../components/ui/InlineMessage";
import { PageHeader } from "../../components/ui/PageHeader";
import { MaterialCatalogueBasket, MaterialCatalogueIcon } from "./MaterialCatalogueBasket";
import { MaterialCatalogueCreateAction, MaterialCatalogueDeleteDialog } from "./MaterialCatalogueStructureActions";
import { KnowledgeMaterialModePanel, type KnowledgeMaterialModePanelHandle } from "../ai-estimator-knowledge/KnowledgeMaterialModePanel";
import { KnowledgeUnsavedChangesDialog } from "../ai-estimator-knowledge/KnowledgeUnsavedChangesDialog";
import { knowledgeQueryKeys } from "../ai-estimator-knowledge/knowledgeQueryKeys";
import { useUnsavedKnowledgeGuard } from "../ai-estimator-knowledge/useUnsavedKnowledgeGuard";
import type { KnowledgeMainLine, KnowledgePageEnvelope } from "../ai-estimator-knowledge/knowledgeTypes";
import { materialSelectionKeys } from "../workflow/materialSelectionsApi";
import { MaterialWorkbookPanel } from "./MaterialWorkbookPanel";
import { ProcurementMaterialItemSettings } from "./ProcurementMaterialItemSettings";
import { ProcurementMaterialVendorPrices } from "./ProcurementMaterialVendorPrices";
import { invalidateMaterialDemandConsumers, procurementMaterialApi, procurementMaterialDataSource, procurementMaterialDetailsDataSource, procurementMaterialKeys, type ProcurementMaterialDetail } from "./procurementMaterialConfigurationApi";
import "../ai-estimator-knowledge/ai-estimator-knowledge.css";
import "../ai-estimator-knowledge/knowledge-configuration-ui.css";
import "../ai-estimator-knowledge/knowledge-index.css";
import "./materialCatalogue.css";

function useCataloguePages<T extends KnowledgePageEnvelope<unknown>>(queryKey: readonly unknown[], load: (offset: number) => Promise<T>, enabled = true) {
  const { user } = useAuth();
  return useInfiniteQuery({
    enabled, queryKey: [...queryKey, user?.id, user?.role], initialPageParam: 0, queryFn: ({ pageParam }) => load(pageParam),
    getNextPageParam: ({ pagination }) => pagination.hasMore ? pagination.offset + pagination.limit : undefined
  });
}

function CatalogueStatus({ isPending, isError, isFetchingNextPage, hasNextPage, refetch, fetchNextPage }: {
  isPending: boolean;
  isError: boolean;
  isFetchingNextPage: boolean;
  hasNextPage: boolean;
  refetch: () => Promise<unknown>;
  fetchNextPage: () => Promise<unknown>;
}) {
  if (isPending) return <p role="status">Loading catalogue…</p>;
  if (isError) return <InlineMessage tone="error" role="alert">Could not load catalogue.{" "}
    <Button variant="quiet" onClick={() => void refetch()}>Retry</Button>
  </InlineMessage>;
  return hasNextPage
    ? <Button variant="quiet" busy={isFetchingNextPage} onClick={() => void fetchNextPage()}>Load more</Button>
    : null;
}

export function ProcurementMaterialConfigurationPage() {
  const { user, authorization } = useAuth();
  const admin = user?.role === "super_admin";
  const queryClient = useQueryClient();
  const canExportCatalogue = hasFrontendPermission(authorization, "procurement.material_configuration.read");
  const canImportCatalogue = hasFrontendPermission(authorization, "procurement.material_configuration.manage");
  const canManage = hasFrontendPermission(authorization, admin ? "ai_estimator_knowledge.configuration.update" : "procurement.material_configuration.manage");
  const canCreateOptions = admin ? hasFrontendPermission(authorization, "ai_estimator_knowledge.configuration.create") : canManage;
  const [params, setParams] = useSearchParams();
  const linkedLineId = admin ? params.get("mainLineId") || null : null;
  const query = useCataloguePages(procurementMaterialKeys.baskets, procurementMaterialApi.baskets);
  const [basketId, setBasketId] = useState<string | null>(null);
  const [selectedLine, setSelectedLine] = useState<KnowledgeMainLine | null>(null);
  const launchControl = useRef<HTMLElement | null>(null);
  const catalogue = useRef<HTMLElement | null>(null);
  const baskets = query.data?.pages.flatMap(page => page.items) ?? [];
  const openLineId = linkedLineId ?? selectedLine?.id;
  const wasEditing = useRef(Boolean(openLineId));

  useEffect(() => {
    if (!openLineId && wasEditing.current) (launchControl.current ?? catalogue.current)?.focus();
    wasEditing.current = Boolean(openLineId);
  }, [openLineId]);

  function openLine(line: KnowledgeMainLine, control: HTMLElement) {
    launchControl.current = control;
    setSelectedLine(line);
  }

  function closeEditor() {
    setSelectedLine(null);
    if (linkedLineId) {
      const next = new URLSearchParams(params);
      next.delete("mainLineId");
      setParams(next, { replace: true });
    }
  }

  async function refreshCatalogueMaterials() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: procurementMaterialKeys.items }),
      queryClient.invalidateQueries({ queryKey: knowledgeQueryKeys.items() }),
      queryClient.invalidateQueries({ queryKey: knowledgeQueryKeys.itemLists() }),
      queryClient.invalidateQueries({ queryKey: knowledgeQueryKeys.materialOptions() }),
      queryClient.invalidateQueries({ queryKey: materialMasterKeys.all }),
      queryClient.invalidateQueries({ queryKey: procurementMaterialDetailsDataSource.key }),
      queryClient.invalidateQueries({ queryKey: knowledgeQueryKeys.masterLists() }),
      queryClient.invalidateQueries({ queryKey: ["material-specification-masters"] }),
      queryClient.invalidateQueries({ queryKey: materialSelectionKeys.all }),
      invalidateMaterialDemandConsumers(queryClient)
    ]);
  }

  return <>
    <div hidden={Boolean(openLineId)}>
      <section ref={catalogue} tabIndex={-1} className="knowledge-page knowledge-page--index material-catalogue" aria-labelledby="procurement-material-title">
        <PageHeader id="procurement-material-title" title="Material Configuration" />
        {query.data?.pages[0]?.materialWorkbookEnabled && <MaterialWorkbookPanel cataloguePresentation
          canExport={canExportCatalogue} canImport={canImportCatalogue} onApplied={refreshCatalogueMaterials} />}
        <div className="material-catalogue__groups">
          {baskets.map(basket => <MainBasket key={basket.id} basket={basket}
            expanded={basketId === basket.id} onToggle={() => setBasketId(current => current === basket.id ? null : basket.id)}
            openLine={openLine} canManage={canManage} />)}
        </div>
        {!query.isPending && !query.isError && !baskets.length && <p>No Main Baskets are available.</p>}
        <CatalogueStatus {...query} />
      </section>
    </div>
    {openLineId && <MaterialEditor key={openLineId} lineId={openLineId} lineName={linkedLineId ? undefined : selectedLine?.name}
      canManage={canManage} canCreateOptions={canCreateOptions} linked={Boolean(linkedLineId)}
      close={closeEditor} />}
  </>;
}

type OpenLine = (line: KnowledgeMainLine, control: HTMLElement) => void;

function countText(total: number | undefined, label: string, failed = false) {
  return failed ? "Count unavailable" : total === undefined ? `Loading ${label.toLowerCase()}…` : `${total} ${total === 1 ? label.replace(/s$/, "") : label}`;
}

function MainBasket({ basket, expanded, onToggle, openLine, canManage }: {
  basket: { id: string; name: string; description?: string | null }; expanded: boolean; onToggle: () => void; openLine: OpenLine; canManage: boolean;
}) {
  const query = useCataloguePages(procurementMaterialKeys.subBaskets(basket.id), offset => procurementMaterialApi.subBaskets(basket.id, offset), expanded);
  return <MaterialCatalogueBasket variant="main" name={basket.name} panelId={`procurement-material-basket-${basket.id}`}
    imageUrl={resolveMainBasketImage(basket.name)} expanded={expanded} onToggle={onToggle}
    countText={countText(query.data?.pages[0]?.pagination.total, "Sub Baskets", query.isError)}>
    {expanded && basket.description && <p className="material-catalogue__description">{basket.description}</p>}
    {expanded && <BasketContents basketId={basket.id} query={query} openLine={openLine} canManage={canManage} />}
  </MaterialCatalogueBasket>;
}

function BasketContents({ basketId, query, openLine, canManage }: {
  basketId: string; query: ReturnType<typeof useCataloguePages<Awaited<ReturnType<typeof procurementMaterialApi.subBaskets>>>>;
  openLine: OpenLine; canManage: boolean;
}) {
  const direct = useMainLines(basketId, null);
  const [selected, setSelected] = useState<string | null>(null);
  const subBaskets = query.data?.pages.flatMap(page => page.items) ?? [];
  return <div className="material-catalogue__sections">
    {subBaskets.map(sub => <SubBasket key={sub.id} basketId={basketId} sub={sub} expanded={selected === sub.id}
      onToggle={() => setSelected(current => current === sub.id ? null : sub.id)} openLine={openLine} canManage={canManage} />)}
    <CatalogueStatus {...query} />
    <DirectMainLines basketId={basketId} query={direct} openLine={openLine} canManage={canManage} />
    {query.isSuccess && direct.isSuccess && !subBaskets.length && !direct.data.pages[0]?.items.length &&
      <p>No Sub Baskets or Main Lines are available.</p>}
  </div>;
}

function useMainLines(basketId: string, subBasketId: string | null, enabled = true) {
  return useCataloguePages(procurementMaterialKeys.mainLines(basketId, subBasketId),
    offset => procurementMaterialApi.mainLines(basketId, subBasketId, offset), enabled);
}

function SubBasket({ basketId, sub, expanded, onToggle, openLine, canManage }: {
  basketId: string; sub: { id: string; name: string }; expanded: boolean; onToggle: () => void; openLine: OpenLine; canManage: boolean;
}) {
  const { user } = useAuth();
  const query = useMainLines(basketId, sub.id, expanded);
  const count = useQuery({
    queryKey: [...procurementMaterialKeys.mainLines(basketId, sub.id), "count", user?.id, user?.role],
    queryFn: () => apiClient.get<KnowledgePageEnvelope<KnowledgeMainLine>>(
      `/procurement/material-configuration/baskets/${encodeURIComponent(basketId)}/main-lines?${new URLSearchParams({ subBasketId: sub.id, limit: "1", offset: "0" })}`),
    staleTime: 30_000
  });
  return <MaterialCatalogueBasket variant="sub" name={sub.name} panelId={`procurement-material-sub-basket-${sub.id}`}
    expanded={expanded} onToggle={onToggle}
    countText={countText(query.data?.pages[0]?.pagination.total ?? count.data?.pagination.total, "Main Lines", !query.data && count.isError)}
    actions={expanded ? <MaterialCatalogueCreateAction basketId={basketId} subBasketId={sub.id} /> : undefined}>
    {expanded && <MainLineResults basketId={basketId} subBasketId={sub.id} query={query} openLine={openLine} canManage={canManage} />}
  </MaterialCatalogueBasket>;
}

function DirectMainLines({ basketId, query, openLine, canManage }: {
  basketId: string; query: ReturnType<typeof useMainLines>; openLine: OpenLine; canManage: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  if (!query.data) return <CatalogueStatus {...query} />;
  if (!expanded && !query.data.pages.some(page => page.items.length > 0)) return null;
  return <MaterialCatalogueBasket variant="direct" name="Items directly under Main Basket" panelId={id}
    countText={countText(query.data.pages[0].pagination.total, "Main Lines")} expanded={expanded} onToggle={() => setExpanded(current => !current)}>
    <MainLineResults basketId={basketId} subBasketId={null} query={query} openLine={openLine} canManage={canManage} />
  </MaterialCatalogueBasket>;
}

function MainLineResults({ basketId, subBasketId, query, openLine, canManage }: {
  basketId: string; subBasketId: string | null; query: ReturnType<typeof useMainLines>; openLine: OpenLine; canManage: boolean;
}) {
  const { user, authorization } = useAuth();
  const canDelete = user?.role === "super_admin" && hasFrontendPermission(authorization, "ai_estimator_knowledge.configuration.lifecycle");
  const [deleteLine, setDeleteLine] = useState<KnowledgeMainLine | null>(null);
  const deleteControl = useRef<HTMLElement | null>(null);
  const results = useRef<HTMLDivElement | null>(null);
  const lines = query.data?.pages.flatMap(page => page.items) ?? [];
  return <div ref={results} tabIndex={-1}>
    {lines.length > 0 && <div className="material-catalogue__table-scroll" role="region" aria-label="Main Lines table" tabIndex={0}>
      <table className="material-catalogue__table">
        <thead><tr><th scope="col">#</th><th scope="col">Main Line (Work Item)</th><th scope="col">Code</th><th scope="col">Type</th><th scope="col">Technical Specification</th><th scope="col">Actions</th></tr></thead>
        <tbody>{lines.map((line, index) => <tr key={line.id}>
          <td><span className="material-catalogue__number">{String(index + 1).padStart(2, "0")}</span></td>
          <td><button type="button" className="material-catalogue__line-name" onClick={event => openLine(line, event.currentTarget)}><MaterialCatalogueIcon /><span>{line.name}</span></button></td>
          <td><span className="material-catalogue__missing">Not configured</span></td>
          <td><span className="material-catalogue__missing">Not configured</span></td>
          <td><span className="material-catalogue__missing">Not configured</span></td>
          <td><div className="material-catalogue__row-actions">
            <button type="button" className="material-catalogue__action" aria-label={`${canManage && line.status !== "archived" ? "Edit" : "View"} materials for ${line.name}`}
              onClick={event => openLine(line, event.currentTarget)}><MaterialCatalogueIcon kind={canManage && line.status !== "archived" ? "edit" : "view"} /></button>
            {canDelete && <button type="button" className="material-catalogue__action" aria-label={`Delete ${line.name}`}
              onClick={event => { deleteControl.current = event.currentTarget; setDeleteLine(line); }}><MaterialCatalogueIcon kind="delete" /></button>}
          </div></td>
        </tr>)}</tbody>
      </table>
    </div>}
    {!query.isPending && !query.isError && !lines.length && <p className="material-catalogue__status">No Main Lines are available.</p>}
    <CatalogueStatus {...query} />
    {canDelete && deleteLine && <MaterialCatalogueDeleteDialog line={deleteLine} basketId={basketId} subBasketId={subBasketId}
      returnFocusRef={deleteControl} fallbackFocusRef={results} onClose={() => setDeleteLine(null)} />}
  </div>;
}

function MaterialEditor({ lineId, lineName, canManage, canCreateOptions, linked, close }: {
  lineId: string; lineName?: string; canManage: boolean; canCreateOptions: boolean;
  linked: boolean; close: () => void;
}) {
  const { user, authorization } = useAuth();
  const queryClient = useQueryClient();
  const admin = user?.role === "super_admin";
  const canReadSpecifications = hasFrontendPermission(authorization, "procurement.material_configuration.specifications.read");
  const canManageSpecifications = admin && hasFrontendPermission(authorization, "procurement.material_configuration.specifications.manage");
  const canManageConsumption = admin && hasFrontendPermission(authorization, "procurement.material_configuration.consumption.manage");
  const canManageVendorPrices = admin && hasFrontendPermission(authorization, "procurement.material_configuration.vendor_prices.manage");
  const canExport = hasFrontendPermission(authorization, "procurement.material_configuration.workbook.export");
  const canPreview = hasFrontendPermission(authorization, "procurement.material_configuration.workbook.preview");
  const canApply = hasFrontendPermission(authorization, "procurement.material_configuration.workbook.apply");
  const mode = useRef<KnowledgeMaterialModePanelHandle>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const { data, error: readError, isPending, isError, refetch } = useQuery({
    queryKey: procurementMaterialDataSource.itemKey(lineId),
    queryFn: () => procurementMaterialDataSource.getItem(lineId)
  });
  const accessLost = readError instanceof ApiError && [401, 403, 404].includes(readError.status);
  const currentItem = !accessLost && data?.mainLineId === lineId ? data : undefined;
  const guard = useUnsavedKnowledgeGuard({
    hasUnsavedChanges: Boolean(currentItem) && (dirty || saving),
    onSave: () => mode.current?.save() ?? Promise.resolve(false),
    onDiscard: () => mode.current?.discard()
  });
  const archived = currentItem?.status === "archived";
  const engineEnabled = currentItem?.materialEngineEnabled !== false;
  const revision = currentItem?.draftRevision ?? currentItem?.activeRevision;
  const rowSettingsDisabled = dirty || saving || archived || isError;

  async function refreshMaterialSettings() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: procurementMaterialKeys.item(lineId) }),
      queryClient.invalidateQueries({ queryKey: knowledgeQueryKeys.item(lineId) }),
      queryClient.invalidateQueries({ queryKey: knowledgeQueryKeys.itemLists() }),
      queryClient.invalidateQueries({ queryKey: knowledgeQueryKeys.materialOptions() }),
      queryClient.invalidateQueries({ queryKey: materialMasterKeys.all }),
      queryClient.invalidateQueries({ queryKey: procurementMaterialDetailsDataSource.key }),
      queryClient.invalidateQueries({ queryKey: knowledgeQueryKeys.masterLists() }),
      queryClient.invalidateQueries({ queryKey: ["material-specification-masters"] }),
      queryClient.invalidateQueries({ queryKey: materialSelectionKeys.all }),
      invalidateMaterialDemandConsumers(queryClient)
    ]);
  }

  async function saveMaterialSettings(saved: ProcurementMaterialDetail) {
    queryClient.setQueryData(procurementMaterialKeys.item(lineId), saved);
    await refreshMaterialSettings();
    setAnnouncement("Material settings saved.");
  }

  function back() {
    if (linked) close();
    else guard.requestNavigation(close);
  }

  return <section className="knowledge-page knowledge-page--item-workspace procurement-material-workspace" aria-labelledby="procurement-material-item">
    <PageHeader id="procurement-material-item" title={currentItem?.name ?? lineName ?? "Material Configuration"} eyebrow="Material Configuration"
      breadcrumb={<Button autoFocus variant="quiet" size="compact" disabled={saving} onClick={back}>Back to Main Lines</Button>} />
    <p role="status" className="sr-only">{announcement}</p>
    {isPending ? <p role="status">Loading materials…</p> : isError && !currentItem ? <InlineMessage tone="error" role="alert">
      Could not load material settings. <Button variant="quiet" onClick={() => void refetch()}>Retry</Button>
    </InlineMessage> : data && data.mainLineId !== lineId ? <InlineMessage tone="error" role="alert">
      Could not load materials for this Main Line. <Button variant="quiet" onClick={() => void refetch()}>Retry</Button>
    </InlineMessage> : currentItem?.draftRevision || currentItem?.activeRevision ? <>
      {engineEnabled && revision && (canExport || (!archived && !isError && (canPreview || canApply))) && <MaterialWorkbookPanel compactPresentation
        mainLineId={lineId} revisionId={revision.id} expectedVersion={currentItem.version}
        canExport={canExport} canImport={canPreview && canApply && !archived && !isError}
        canPreview={canPreview && !archived && !isError} canApply={canApply && !archived && !isError}
        hasUnsavedChanges={dirty || saving} onApplied={refreshMaterialSettings} />}
      {isError && <InlineMessage tone="warning" role="status">
        Could not refresh material settings. Retry before editing. <Button variant="quiet" onClick={() => void refetch()}>Retry</Button>
      </InlineMessage>}
      {archived && <InlineMessage tone="info">Archived materials are read-only.</InlineMessage>}
      <KnowledgeMaterialModePanel compactPresentation ref={mode} item={currentItem}
        dataSource={procurementMaterialDataSource} editable={canManage && !archived && !isError} canCreateOptions={canCreateOptions} onDirtyChange={setDirty}
        enableMaterialEngine={engineEnabled} canManageMasters={canManage && canCreateOptions}
        canCreateMaterialNames={admin && canCreateOptions} canReadSpecifications={canReadSpecifications} canManageSpecifications={canManageSpecifications}
        renderItemSettings={engineEnabled && (canManageConsumption || canManageVendorPrices) ? row => <>
          {canManageConsumption && <ProcurementMaterialItemSettings item={row} mainLine={currentItem}
            disabled={rowSettingsDisabled} onSaved={saveMaterialSettings} />}
          {canManageVendorPrices && <ProcurementMaterialVendorPrices mainLineId={lineId} item={row} disabled={rowSettingsDisabled} />}
        </> : undefined}
        onSavingChange={setSaving} onSaveErrorChange={setError} onAnnouncement={setAnnouncement} />
    </>
      : <p>No saved revision is available for this Main Line.</p>}
    {guard.dialogOpen && <KnowledgeUnsavedChangesDialog busy={saving || guard.busy} error={error ?? guard.error} onStay={guard.stayHere}
      onDiscard={guard.discardAndContinue} onSave={() => void guard.saveAndContinue()} />}
  </section>;
}
