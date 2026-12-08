import { materialMasterKeys } from "../ai-estimator-knowledge/materialMasterApi";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { resolveMainBasketImage } from "../../components/baskets/mainBasketImages";
import { Button } from "../../components/ui/Button";
import { InlineMessage } from "../../components/ui/InlineMessage";
import { PageHeader } from "../../components/ui/PageHeader";
import { KnowledgeBasketCard } from "../ai-estimator-knowledge/KnowledgeBasketCard";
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

function useCataloguePages<T extends KnowledgePageEnvelope<unknown>>(queryKey: readonly unknown[], load: (offset: number) => Promise<T>) {
  const { user } = useAuth();
  return useInfiniteQuery({
    queryKey: [...queryKey, user?.id, user?.role], initialPageParam: 0, queryFn: ({ pageParam }) => load(pageParam),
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
      <section ref={catalogue} tabIndex={-1} className="knowledge-page knowledge-page--index" aria-labelledby="procurement-material-title">
        <PageHeader id="procurement-material-title" title="Material Configuration" />
        {query.data?.pages[0]?.materialWorkbookEnabled && <MaterialWorkbookPanel
          canExport={canExportCatalogue} canImport={canImportCatalogue} onApplied={refreshCatalogueMaterials} />}
        <div className="knowledge-basket-groups">
          {baskets.map(basket => <KnowledgeBasketCard key={basket.id} variant="main" name={basket.name}
            panelId={`procurement-material-basket-${basket.id}`} imageUrl={resolveMainBasketImage(basket.name)} countText=""
            expanded={basketId === basket.id} onToggle={() => setBasketId(current => current === basket.id ? null : basket.id)}
            description={basket.description ?? undefined}>
            {basketId === basket.id && <BasketContents basketId={basket.id} openLine={openLine} />}
          </KnowledgeBasketCard>)}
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

function BasketContents({ basketId, openLine }: { basketId: string; openLine: OpenLine }) {
  const query = useCataloguePages(procurementMaterialKeys.subBaskets(basketId), offset => procurementMaterialApi.subBaskets(basketId, offset));
  const direct = useMainLines(basketId, null);
  const [selected, setSelected] = useState<string | null>(null);
  const subBaskets = query.data?.pages.flatMap(page => page.items) ?? [];

  return <div className="knowledge-basket-sections">
    {subBaskets.map(sub => <KnowledgeBasketCard key={sub.id} variant="sub" name={sub.name}
      panelId={`procurement-material-sub-basket-${sub.id}`} imageUrl={null} countText="" expanded={selected === sub.id}
      onToggle={() => setSelected(current => current === sub.id ? null : sub.id)}>
      {selected === sub.id && <MainLines basketId={basketId} subBasketId={sub.id} openLine={openLine} />}
    </KnowledgeBasketCard>)}
    <CatalogueStatus {...query} />
    <DirectMainLines query={direct} openLine={openLine} />
    {query.isSuccess && direct.isSuccess && !subBaskets.length && !direct.data.pages[0]?.items.length &&
      <p>No Sub Baskets or Main Lines are available.</p>}
  </div>;
}

function useMainLines(basketId: string, subBasketId: string | null) {
  return useCataloguePages(procurementMaterialKeys.mainLines(basketId, subBasketId),
    offset => procurementMaterialApi.mainLines(basketId, subBasketId, offset));
}

function DirectMainLines({ query, openLine }: { query: ReturnType<typeof useMainLines>; openLine: OpenLine }) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  if (query.isPending || query.isError) return <CatalogueStatus {...query} />;
  if (!query.data?.pages[0]?.items.length) return null;
  return <KnowledgeBasketCard variant="direct" name="Items directly under Main Basket" panelId={id} imageUrl={null}
    countText={`${query.data.pages[0].pagination.total} Main Lines`} expanded={expanded} onToggle={() => setExpanded(current => !current)}>
    <MainLineResults query={query} openLine={openLine} />
  </KnowledgeBasketCard>;
}

function MainLines({ basketId, subBasketId, openLine }: { basketId: string; subBasketId: string; openLine: OpenLine }) {
  const query = useMainLines(basketId, subBasketId);
  return <MainLineResults query={query} openLine={openLine} />;
}

function MainLineResults({ query, openLine }: { query: ReturnType<typeof useMainLines>; openLine: OpenLine }) {
  const lines = query.data?.pages.flatMap(page => page.items) ?? [];
  return <>
    <div className="knowledge-item-grid">
      {lines.map(line => <article key={line.id} className="knowledge-item-card knowledge-index-card">
        <div className="knowledge-index-card__body">
          <div className="knowledge-index-card__title">
            <div className="knowledge-index-card__name">
              <h3><Button variant="quiet" className="knowledge-item-link" onClick={event => openLine(line, event.currentTarget)}>
                {line.name}
              </Button></h3>
            </div>
          </div>
        </div>
      </article>)}
    </div>
    {!query.isPending && !query.isError && !lines.length && <p>No Main Lines are available.</p>}
    <CatalogueStatus {...query} />
  </>;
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
