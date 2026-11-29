import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Copy, Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { applicableKnowledgeTiers, KNOWLEDGE_MODE_CONFIGURATION_LABELS } from "../../../../shared/knowledge/knowledgeModeTiers";
import { knowledgeModeTierDataSource } from "./knowledgeModeTierDataSource";
import { useKnowledgeTierDescriptionInitialization } from "./useKnowledgeTierDescriptionInitialization";

import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { Field, Input, Radio, Textarea } from "../../components/ui/Field";
import { IconButton } from "../../components/ui/IconButton";
import { InlineMessage } from "../../components/ui/InlineMessage";
import { PageHeader } from "../../components/ui/PageHeader";
import { PageState } from "../../components/ui/PageState";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { Surface } from "../../components/ui/Surface";
import {
  activateKnowledgeRevision,
  permanentlyDeleteKnowledgeMainLine,
  createKnowledgeRevision,
  deactivateKnowledgeItem,
  duplicateKnowledgeItem,
  getKnowledgeHistory,
  getKnowledgeItem,
  getKnowledgeSection,
  listKnowledgeBaskets,
  listKnowledgeItems,
  listKnowledgeMasters,
  updateKnowledgeSection,
  updateKnowledgeMaterialConfiguration
} from "./knowledgeApi";
import { KnowledgeLifecycleDialog, type KnowledgeLifecycleAction } from "./KnowledgeLifecycleDialogs";
import { KnowledgeMasterEditorDialog } from "./KnowledgeMasterEditorDialog";
import { KnowledgeMainLineNameDialog } from "./KnowledgeMainLineNameDialog";
import { KnowledgeMainLineClientPreview } from "./KnowledgeMainLineClientPreview";
import { KnowledgeSurfaceEditorDialog } from "./KnowledgeSurfaceEditorDialog";
import { KnowledgeBasketQualityPanel, type KnowledgeBasketQualityPanelHandle, type KnowledgeQualitySaveCommandState } from "./KnowledgeBasketQualityPanel";
import { KnowledgeModePanel, type KnowledgeModePanelHandle } from "./KnowledgeModePanel";
import { KnowledgeMaterialModePanel, type KnowledgeMaterialModePanelHandle } from "./KnowledgeMaterialModePanel";
import { KnowledgeModeDefaults } from "./KnowledgeModeDefaults";
import { KnowledgeClosurePriorityPanel } from "./KnowledgeClosurePriorityPanel";
import { KnowledgeDesignRulesPanel, type KnowledgeDesignRulesPanelHandle } from "./KnowledgeDesignRulesPanel";
import { KnowledgeConflictReview } from "./KnowledgeConflictReview";
import { KnowledgeRevisionHistory } from "./KnowledgeRevisionHistory";
import { KnowledgeSavedConfigurationSummary } from "./KnowledgeSavedConfigurationSummary";
import { KnowledgeReferenceContextRail } from "./KnowledgeReferenceContextRail";
import { latestKnowledgeSectionSave } from "./knowledgeLastSaved";
import { pendingValuesEqual } from "./knowledgePendingChanges";
import { KnowledgeWorkspaceRail } from "./KnowledgeWorkspaceRail";
import { KnowledgeWorkspaceStatus, type KnowledgeWorkspaceSaveCommand } from "./KnowledgeWorkspaceStatus";
import { KnowledgePinnedSave, useKnowledgePinnedSave } from "./KnowledgePinnedSave";
import {
  syncKnowledgeLifecycleMutation,
  syncKnowledgeMainLineDeletion,
  syncKnowledgeSectionMutation
} from "./knowledgeMutationSync";
import {
  KnowledgeOverviewPanel,
  type KnowledgeOverviewSectionState
} from "./KnowledgeOverviewPanel";
import {
  KNOWLEDGE_ITEM_STATUS_LABELS,
  KNOWLEDGE_SECTION_LABELS,
  formatKnowledgeDateTime,
} from "./knowledgePresentation";
import { knowledgeQueryKeys } from "./knowledgeQueryKeys";
import { collectAllKnowledgeMasterPages } from "./knowledgeMasterPagination";
import {
  knowledgeOverviewPayloadForUpdate,
  knowledgeSectionPayloadForUpdate,
  type KnowledgeOverviewEditableField
} from "./knowledgeSectionPayload";
import { KnowledgeSectionEditor } from "./KnowledgeSectionEditor";
import { KnowledgeSectionNavigation } from "./KnowledgeSectionNavigation";
import { KnowledgeTemporaryMainLineInfo } from "./KnowledgeTemporaryMainLineInfo";
import { KnowledgeSafetyNotice } from "./KnowledgeSafetyNotice";
import { KnowledgeBasketDeletionReturn } from "./KnowledgeBasketDeletionReturn";
import { KnowledgeUnsavedChangesDialog } from "./KnowledgeUnsavedChangesDialog";
import { KnowledgeVersionConflictDialog } from "./KnowledgeVersionConflictDialog";
import {
  KNOWLEDGE_WORKSPACE_BACKEND_SECTIONS,
  KNOWLEDGE_WORKSPACE_TAB_LABELS,
  KNOWLEDGE_WORKSPACE_TAB_KEYS,
  knowledgeWorkspaceModeTier,
  knowledgeWorkspaceSectionsForTiers,
  type KnowledgeWorkspaceTabKey
} from "./knowledgeWorkspaceSections";
import type {
  KnowledgeItemDetail,
  KnowledgeJsonObject,
  KnowledgeMaster,
  KnowledgeMasterType,
  KnowledgeSectionEnvelope,
  KnowledgeSectionKey
} from "./knowledgeTypes";
import { useUnsavedKnowledgeGuard } from "./useUnsavedKnowledgeGuard";
import "./ai-estimator-knowledge.css";
import "./knowledge-configuration-ui.css";
import "./knowledge-reference-workspace.css";
import "./knowledge-mode-sidebar.css";

const MASTER_TYPES = ["uoms", "vendors", "taxes", "priorities", "surfaces", "modes"] as const satisfies readonly KnowledgeMasterType[];
const PRIMARY_SECTIONS = KNOWLEDGE_WORKSPACE_TAB_KEYS.filter(section =>
  knowledgeWorkspaceModeTier(section) === null || section === "mode");

interface ConflictState {
  readonly localVersion: number;
  readonly server: KnowledgeSectionEnvelope<KnowledgeJsonObject>;
}

interface PendingEditorSession { readonly sourceKey: string }

/* A stable `combine` keeps the page from re-rendering unless the time changes. */
function latestSaveAcrossSectionQueries(
  results: readonly { readonly data?: KnowledgeSectionEnvelope<KnowledgeJsonObject> }[]
): string | null {
  return latestKnowledgeSectionSave(results.map(({ data }) => data));
}


export function KnowledgeItemWorkspacePage() {
  const { itemId = "" } = useParams();
  const mainLineId = decodeURIComponent(itemId);
  const auth = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const modePanelRef = useRef<KnowledgeModePanelHandle>(null);
  const materialPanelRef = useRef<KnowledgeMaterialModePanelHandle>(null);
  const [materialDirty, setMaterialDirty] = useState(false);
  const [materialSaving, setMaterialSaving] = useState(false);
  const [materialSaveError, setMaterialSaveError] = useState<string | null>(null);
  const qualityPanelRef = useRef<KnowledgeBasketQualityPanelHandle>(null);
  const metadataPanelRef = useRef<KnowledgeDesignRulesPanelHandle>(null);
  const [metadataDirty, setMetadataDirty] = useState(false);
  const [metadataSaving, setMetadataSaving] = useState(false);
  const [metadataUnknownOutcome, setMetadataUnknownOutcome] = useState(false);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const restoreModeFocus = useRef(false);
  const [qualityDirty, setQualityDirty] = useState(false);
  const [qualitySaving, setQualitySaving] = useState(false);
  const [qualitySaveCommand, setQualitySaveCommand] = useState<KnowledgeQualitySaveCommandState | null>(null);
  const [activeSection, setActiveSection] = useState<KnowledgeWorkspaceTabKey>("overview");
  const activeModeTier = knowledgeWorkspaceModeTier(activeSection);
  const isModeSection = activeModeTier !== null;
  const modeDataSource = useMemo(() => knowledgeModeTierDataSource(activeModeTier ?? "signature"), [activeModeTier]);
  const [payload, setPayload] = useState<KnowledgeJsonObject>({});
  const [dirty, setDirty] = useState(false);
  const [overviewDirtyFields, setOverviewDirtyFields] = useState<ReadonlySet<KnowledgeOverviewEditableField>>(() => new Set());
  const [modeDirty, setModeDirty] = useState(false);
  const [modeSaving, setModeSaving] = useState(false);
  const [modeBusy, setModeBusy] = useState(false);
  const [modeSaveError, setModeSaveError] = useState<string | null>(null);
  const [editorValid, setEditorValid] = useState(true);
  const [validationAttempt, setValidationAttempt] = useState(0);
  const [announcement, setAnnouncement] = useState("");
  const [conflict, setConflict] = useState<ConflictState | null>(null);
  const [serverReview, setServerReview] = useState<ConflictState | null>(null);
  const [quickAdd, setQuickAdd] = useState<{ type: KnowledgeMasterType; select: (master: KnowledgeMaster) => void } | null>(null);
  const [surfaceToEdit, setSurfaceToEdit] = useState<KnowledgeMaster | null>(null);
  const [lifecycleAction, setLifecycleAction] = useState<KnowledgeLifecycleAction | null>(null);
  const [lifecycleReason, setLifecycleReason] = useState("");
  const [command, setCommand] = useState<"revision" | "duplicate" | null>(null);
  const [commandReason, setCommandReason] = useState("");
  const [duplicateName, setDuplicateName] = useState("");
  const [mainLineEditorOpen, setMainLineEditorOpen] = useState(false);
  const [clientPreviewLineId, setClientPreviewLineId] = useState<string | null>(null);
  const clientPreviewTriggerRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { setClientPreviewLineId(null); }, [mainLineId]);

  const canRead = hasFrontendPermission(auth.authorization, "ai_estimator_knowledge.configuration.read");
  const canPreviewClient = canRead && hasFrontendPermission(auth.authorization, "estimation.catalogue.read");
  const canCreate = hasFrontendPermission(auth.authorization, "ai_estimator_knowledge.configuration.create");
  const canUpdate = hasFrontendPermission(auth.authorization, "ai_estimator_knowledge.configuration.update");
  const canCreateQualityOptions = hasFrontendPermission(auth.authorization, "ai_estimator_knowledge.quality_control_options.create");
  const canLifecycle = hasFrontendPermission(auth.authorization, "ai_estimator_knowledge.configuration.lifecycle");
  const itemQuery = useQuery({
    queryKey: knowledgeQueryKeys.item(mainLineId),
    queryFn: () => getKnowledgeItem(mainLineId),
    enabled: Boolean(mainLineId)
  });
  const item = itemQuery.data;

  const revision = item?.draftRevision ?? item?.activeRevision ?? null;
  const category = revision?.category ?? "work";
  const isMaterial = category === "material";
  const pendingSession = useMemo<PendingEditorSession>(() => ({
    sourceKey: JSON.stringify([mainLineId, revision?.id ?? "", item?.basketId ?? "", activeSection])
  }), [mainLineId, revision?.id, item?.basketId, activeSection]);
  const currentPendingSession = useRef(pendingSession);
  currentPendingSession.current = pendingSession;
  const currentPayload = useRef(payload);
  currentPayload.current = payload;
  const [recommendationBase, setRecommendationBase] = useState<{ session: PendingEditorSession; version: number } | null>(null);
  const isClosureSection = activeSection === "basket-closure-priority";
  const isMetadataSection = activeSection === "design" || isClosureSection;
  const backendSection: KnowledgeSectionKey | null = activeSection === "overview" || activeSection === "recommendations"
    ? activeSection
    : null;
  const sectionQuery = useQuery({
    queryKey: knowledgeQueryKeys.section(mainLineId, revision?.id ?? "", backendSection ?? "overview"),
    queryFn: () => getKnowledgeSection<KnowledgeJsonObject>(mainLineId, revision!.id, backendSection ?? "overview"),
    enabled: Boolean(mainLineId && revision?.id && backendSection && !isMaterial)
  });
  // Retain the edited revision while a choice or save outcome needs review.
  const [closureSession, setClosureSession] = useState<{ line: string; revision: string } | null>(null);
  const pinnedClosure = isClosureSection && closureSession?.line === mainLineId ? closureSession : null;
  const overviewRevisionId = pinnedClosure?.revision ?? revision?.id;
  const closureRevisionRetired = Boolean(pinnedClosure && item?.draftRevisionId !== pinnedClosure.revision);
  const pinClosureRevision = () => {
    if (overviewRevisionId) setClosureSession({ line: mainLineId, revision: overviewRevisionId });
  };
  const savedOverviewQuery = useQuery({
    queryKey: knowledgeQueryKeys.section(mainLineId, overviewRevisionId ?? "", "overview"),
    queryFn: () => getKnowledgeSection<KnowledgeJsonObject>(mainLineId, overviewRevisionId!, "overview"),
    enabled: Boolean(mainLineId && overviewRevisionId)
  });
  const applicableTiers = applicableKnowledgeTiers(savedOverviewQuery.data?.payload ?? {});
  const selectedSections = knowledgeWorkspaceSectionsForTiers(applicableTiers);
  const selectableSectionsRef = useRef(selectedSections);
  selectableSectionsRef.current = selectedSections;
  // Retain the active scope until its editor can safely leave, including the
  // render immediately before a clean unavailable tier returns to default.
  const visibleModeSections = KNOWLEDGE_WORKSPACE_TAB_KEYS.filter(section => section !== "mode" && knowledgeWorkspaceModeTier(section) !== null
    && (selectedSections.includes(section) || section === activeSection));
  useEffect(() => {
    if (savedOverviewQuery.data && activeModeTier && activeModeTier !== "default" && !applicableKnowledgeTiers(savedOverviewQuery.data.payload).includes(activeModeTier)
      && !modeDirty && !modeSaving) {
      restoreModeFocus.current = Boolean(workspaceRef.current?.querySelector(".knowledge-mode-navigation")?.contains(document.activeElement));
      setActiveSection("mode");
    }
  }, [savedOverviewQuery.data, activeModeTier, modeDirty, modeSaving]);
  useEffect(() => {
    if (!restoreModeFocus.current || activeSection !== "mode") return;
    restoreModeFocus.current = false;
    const navigation = workspaceRef.current?.querySelector(".knowledge-section-navigation");
    const candidates = navigation?.querySelectorAll<HTMLElement>("[role=tab][aria-selected=true], select");
    const target = Array.from(candidates ?? []).find(element => element.getClientRects().length > 0)
      ?? candidates?.[0];
    target?.focus();
  }, [activeSection]);
  const historyQuery = useQuery({
    queryKey: knowledgeQueryKeys.history(mainLineId, { limit: 100, offset: 0 }),
    queryFn: () => getKnowledgeHistory(mainLineId, { limit: 100, offset: 0 }),
    enabled: Boolean(mainLineId)
  });
  /*
   * "Last saved" reads the active tab's section envelopes from the cache that
   * the page and its panels already fill; Mode uses the later of its two.
   * These observers never fetch. They still carry the real query function, not
   * `skipToken`: every observer copies its options onto the shared query, and
   * the refetch that follows each save runs with them.
   */
  const lastSavedRevisionId = activeSection === "quality" ? undefined : revision?.id;
  const lastSavedSectionKeys: readonly KnowledgeSectionKey[] = isMaterial || activeSection === "design" || activeSection === "basket-closure-priority" ? []
    : isModeSection ? KNOWLEDGE_WORKSPACE_BACKEND_SECTIONS.mode : KNOWLEDGE_WORKSPACE_BACKEND_SECTIONS[activeSection as "overview" | "recommendations" | "quality"];
  const lastSavedAt = useQueries({
    queries: lastSavedRevisionId
      ? lastSavedSectionKeys.map((sectionKey) => ({
          queryKey: modeDataSource.sectionKey(mainLineId, lastSavedRevisionId, sectionKey),
          queryFn: () => modeDataSource.getSection<KnowledgeJsonObject>(mainLineId, lastSavedRevisionId, sectionKey),
          enabled: false
        }))
      : [],
    combine: latestSaveAcrossSectionQueries
  });
  const relationshipBasketsQuery = useQuery({
    queryKey: [...knowledgeQueryKeys.basketLists(), "relationship-catalog"],
    queryFn: () => collectAllKnowledgeMasterPages((params) => listKnowledgeBaskets(params), "Main Basket")
  });
  const relationshipItemsQuery = useQuery({
    queryKey: [...knowledgeQueryKeys.itemLists(), "relationship-catalog"],
    queryFn: async () => {
      const [current, archived] = await Promise.all([
        collectAllKnowledgeMasterPages((params) => listKnowledgeItems(params), "Related items"),
        collectAllKnowledgeMasterPages((params) => listKnowledgeItems({ ...params, status: "archived" }), "Archived related items")
      ]);
      const byId = new Map(current.items.map((item) => [item.mainLineId, item]));
      for (const item of archived.items) {
        const previous = byId.get(item.mainLineId);
        if (!previous || previous.version <= item.version) byId.set(item.mainLineId, item);
      }
      // Archived entries are only needed to suppress duplicate related-item starters.
      // Keep the established relationship catalog for the other section editors.
      return { ...current, allItems: [...byId.values()] };
    }
  });
  const masterQueries = useQueries({
    queries: MASTER_TYPES.map((type) => ({
      queryKey: type === "modes" || type === "uoms" || type === "priorities" || type === "vendors" || type === "taxes" || type === "surfaces"
        ? knowledgeQueryKeys.masterCatalog(type)
        : knowledgeQueryKeys.masterList(type, { limit: 100, offset: 0 }),
      queryFn: () => type === "modes" || type === "uoms" || type === "priorities" || type === "vendors" || type === "taxes" || type === "surfaces"
        ? collectAllKnowledgeMasterPages(
            (params) => listKnowledgeMasters(type, {
              ...params,
              ...(type === "surfaces" ? { includeArchived: true } : {})
            }),
            type === "modes"
              ? "Mode"
              : type === "uoms"
                ? "Unit"
                : type === "priorities"
                  ? "Priority"
                  : type === "vendors"
                    ? "Vendor"
                    : type === "taxes"
                      ? "Tax"
                      : "Surface"
          )
        : listKnowledgeMasters(type, { limit: 100, offset: 0 })
    }))
  });
  const masters = useMemo(
    () => Object.fromEntries(MASTER_TYPES.map((type, index) => [type, masterQueries[index].data?.items ?? []])) as Readonly<Record<KnowledgeMasterType, readonly KnowledgeMaster[]>>,
    [masterQueries]
  );
  /*
   * One load state per reusable-value catalog, derived from the same queries
   * that feed `masters`. Every consumer reads from here, so a catalog can
   * never appear ready to one panel and unloaded to another.
   */
  const masterCatalogStates = useMemo(
    () => Object.fromEntries(MASTER_TYPES.map((type, index) => {
      const query = masterQueries[index]!;
      const hasData = Boolean(query.data);
      const message = query.error instanceof Error ? query.error.message : undefined;
      return [type, {
        status: query.isError && !hasData
          ? "error" as const
          : query.isPending && !hasData
            ? "loading" as const
            : "ready" as const,
        refreshing: hasData && query.isFetching,
        errorMessage: hasData ? undefined : message,
        refreshErrorMessage: hasData && query.isError ? message : undefined,
        onRetry: () => { void query.refetch(); }
      }];
    })) as Readonly<Record<KnowledgeMasterType, {
      status: "loading" | "ready" | "error";
      refreshing: boolean;
      errorMessage?: string;
      refreshErrorMessage?: string;
      onRetry: () => void;
    }>>,
    [masterQueries]
  );
  const modesQuery = masterQueries[MASTER_TYPES.indexOf("modes")]!;
  const legacyModeCatalogState = {
    ...masterCatalogStates.modes,
    /* Mode surfacing has always shown the message even while data is cached. */
    errorMessage: modesQuery.error instanceof Error ? modesQuery.error.message : undefined
  };
  const uomCatalogState = masterCatalogStates.uoms;
  const vendorCatalogState = masterCatalogStates.vendors;
  const basketsHaveData = Boolean(relationshipBasketsQuery.data);
  const basketCatalogError = relationshipBasketsQuery.isError
    ? relationshipBasketsQuery.error instanceof Error ? relationshipBasketsQuery.error.message || "Main Baskets could not be loaded." : "Main Baskets could not be loaded."
    : undefined;
  const basketCatalogState = {
    status: relationshipBasketsQuery.isError && !basketsHaveData ? "error" as const
      : relationshipBasketsQuery.isPending && !basketsHaveData ? "loading" as const : "ready" as const,
    refreshing: basketsHaveData && relationshipBasketsQuery.isFetching,
    errorMessage: basketsHaveData ? undefined : basketCatalogError,
    refreshErrorMessage: basketsHaveData ? basketCatalogError : undefined,
    onRetry: () => { void relationshipBasketsQuery.refetch(); }
  };
  const editable = Boolean(item && revision?.status === "draft" && item.status !== "archived" && canUpdate && item.allowedActions.includes("update_section"));
  const descriptionInitialization = useKnowledgeTierDescriptionInitialization({
    mainLineId, revisionId: revision?.id, modeTier: activeModeTier, overviewVersion: savedOverviewQuery.data?.version,
    enabled: !isMaterial && editable && !itemQuery.isError && savedOverviewQuery.isSuccess && activeModeTier !== null
      && activeModeTier !== "default" && applicableTiers.includes(activeModeTier),
    hasPendingWork: dirty || modeDirty || modeSaving || qualityDirty || qualitySaving || metadataDirty || metadataSaving || metadataUnknownOutcome
  });
  const overviewDraftPayload = activeSection === "overview" && sectionQuery.data
    ? dirty ? payload : sectionQuery.data.payload
    : payload;
  const relationshipsHaveData = Boolean(
    relationshipBasketsQuery.data && relationshipItemsQuery.data
  );
  const relationshipsError = relationshipBasketsQuery.error ?? relationshipItemsQuery.error;
  const overviewRelationshipState: KnowledgeOverviewSectionState = {
    status: (relationshipBasketsQuery.isError || relationshipItemsQuery.isError) && !relationshipsHaveData
      ? "error"
      : (relationshipBasketsQuery.isPending || relationshipItemsQuery.isPending) && !relationshipsHaveData
        ? "loading"
        : "ready",
    refreshing: relationshipsHaveData && (
      relationshipBasketsQuery.isFetching || relationshipItemsQuery.isFetching
    ),
    errorMessage: relationshipsError instanceof Error ? relationshipsError.message : undefined,
    refreshErrorMessage: relationshipsHaveData && relationshipsError instanceof Error
      ? relationshipsError.message
      : undefined,
    onRetry: () => {
      if (relationshipBasketsQuery.isError) void relationshipBasketsQuery.refetch();
      if (relationshipItemsQuery.isError) void relationshipItemsQuery.refetch();
    }
  };

  useEffect(() => {
    if (!sectionQuery.data || dirty) return;
    setPayload(sectionQuery.data.payload);
    setEditorValid(true);
    setServerReview(null);
    setOverviewDirtyFields(new Set());
    setRecommendationBase(activeSection === "recommendations"
      ? { session: pendingSession, version: sectionQuery.data.version }
      : null);
  }, [activeSection, dirty, pendingSession, sectionQuery.data]);

  const expectedSectionVersion = backendSection === "recommendations" && recommendationBase?.session === pendingSession
    ? recommendationBase.version
    : sectionQuery.data?.version;

  const saveMutation = useMutation({
    onMutate: () => ({ session: pendingSession, payload: currentPayload.current }),
    mutationFn: async () => {
      if (!item || !revision || !backendSection || !sectionQuery.data) throw new Error("The draft section is unavailable.");
      const rebasedPayload = backendSection === "overview"
        ? knowledgeOverviewPayloadForUpdate(
            sectionQuery.data.payload,
            payload,
            overviewDirtyFields
          )
        : payload;
      return updateKnowledgeSection(mainLineId, revision.id, backendSection, {
        expectedVersion: expectedSectionVersion ?? sectionQuery.data.version,
        expectedAggregateVersion: item.version,
        ...(backendSection === "recommendations" && item.itemType === "temporary" ? {} : {
          applicability: backendSection === "overview" && overviewDirtyFields.has("surfaceIds")
            && Array.isArray(rebasedPayload.surfaceIds) && rebasedPayload.surfaceIds.length > 0
            ? "configured" as const
            : sectionQuery.data.applicability
        }),
        payload: knowledgeSectionPayloadForUpdate(backendSection, rebasedPayload)
      });
    },
    onSuccess: async (saved, _variables, submitted) => {
      // Later local edits build on this confirmed save, even while its refresh is pending.
      if (saved.sectionKey === "recommendations" && submitted?.session === currentPendingSession.current) {
        setRecommendationBase({ session: submitted.session, version: saved.version });
      }
      await syncKnowledgeSectionMutation(queryClient, saved);
      if (submitted && (currentPendingSession.current !== submitted.session || !pendingValuesEqual(currentPayload.current, submitted.payload))) return;
      setPayload(saved.payload);
      setDirty(false);
      setOverviewDirtyFields(new Set());
      setConflict(null);
      setServerReview(null);
      setAnnouncement(`${KNOWLEDGE_SECTION_LABELS[saved.sectionKey]} saved.`);
    }
  });

  const saveSection = useCallback(async (): Promise<boolean> => {
    if (!editable || !backendSection || !sectionQuery.data) return false;
    if (!editorValid) { setValidationAttempt((value) => value + 1); return false; }
    if (backendSection === "recommendations" && expectedSectionVersion !== sectionQuery.data.version) {
      setConflict({ localVersion: expectedSectionVersion ?? sectionQuery.data.version, server: sectionQuery.data });
      return false;
    }
    try {
      await saveMutation.mutateAsync();
      return true;
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === "VERSION_CONFLICT") {
        const [latest] = await Promise.all([sectionQuery.refetch(), itemQuery.refetch()]);
        if (latest.data) setConflict({ localVersion: expectedSectionVersion ?? sectionQuery.data.version, server: latest.data });
      }
      return false;
    }
  }, [backendSection, editable, editorValid, expectedSectionVersion, itemQuery, saveMutation, sectionQuery]);

  const saveActiveSection = useCallback(async (): Promise<boolean> => {
    if (isMaterial) return materialPanelRef.current?.save() ?? false;
    if (isMetadataSection) {
      if (metadataDirty && !(await metadataPanelRef.current?.save())) return false;
      return true;
    }
    if (activeSection === "quality") return qualityPanelRef.current?.save() ?? false;
    if (isModeSection) {
      return modePanelRef.current?.save() ?? false;
    }
    return saveSection();
  }, [isMaterial, activeSection, isMetadataSection, isModeSection, saveSection, metadataDirty]);

  const discardActiveSection = useCallback(() => {
    if (isMaterial) { materialPanelRef.current?.discard(); setMaterialDirty(false); return; }
    if (isMetadataSection) {
      if (metadataSaving || metadataUnknownOutcome) return false;
      if (metadataPanelRef.current?.discard() === false) return false;
      setMetadataDirty(false);
      return;
    }
    if (activeSection === "quality") { qualityPanelRef.current?.discard(); setQualityDirty(false); return; }
    if (isModeSection) {
      modePanelRef.current?.discard();
      setModeDirty(false);
      setModeSaveError(null);
      return;
    }
    if (sectionQuery.data) {
      setPayload(sectionQuery.data.payload);
    }
    setDirty(false);
    setOverviewDirtyFields(new Set());
    setEditorValid(true);
  }, [isMaterial, activeSection, isMetadataSection, isModeSection, sectionQuery.data, metadataSaving, metadataUnknownOutcome]);

  const activeDirty = isMaterial ? materialDirty : isMetadataSection ? metadataDirty : activeSection === "quality" ? qualityDirty : isModeSection ? modeDirty : dirty;
  const activeSaving = isMaterial ? materialSaving : isMetadataSection ? metadataSaving : activeSection === "quality" ? qualitySaving : isModeSection ? modeSaving : saveMutation.isPending;
  const activeSaveError = isMaterial ? materialSaveError : isModeSection
    ? modeSaveError
    : saveMutation.error && !(saveMutation.error instanceof ApiError && saveMutation.error.code === "VERSION_CONFLICT")
      ? saveMutation.error.message
      : null;

  const guard = useUnsavedKnowledgeGuard({
    hasUnsavedChanges: activeDirty,
    onSave: saveActiveSection,
    onDiscard: discardActiveSection
  });

  const categoryMutation = useMutation({
    mutationFn: async (next: "material" | "work") => {
      const current = queryClient.getQueryData<KnowledgeItemDetail>(knowledgeQueryKeys.item(mainLineId));
      if (!current?.draftRevision || current.draftRevision.id !== revision?.id) throw new Error("The editable draft changed. Reload this item before changing its category.");
      return updateKnowledgeMaterialConfiguration(mainLineId, current.draftRevision.id, { expectedVersion: current.version, category: next });
    },
    onSuccess: async saved => {
      setActiveSection(saved.draftRevision?.category === "material" ? "mode" : "overview");
      setMaterialDirty(false); setMaterialSaveError(null);
      setDirty(false); setModeDirty(false); setQualityDirty(false); setMetadataDirty(false);
      await syncKnowledgeLifecycleMutation(queryClient, saved);
      setAnnouncement(`${saved.draftRevision?.category === "material" ? "Material" : "Work"} configuration selected.`);
    }
  });

  const lifecycleMutation = useMutation({
    mutationFn: async ({ action, target }: { action: KnowledgeLifecycleAction; target: KnowledgeItemDetail }) => {
      if (action === "activate") {
        if (!target.draftRevision) throw new Error("The Draft revision is unavailable.");
        return activateKnowledgeRevision(mainLineId, target.draftRevision.id, { expectedVersion: target.version });
      }
      if (action === "deactivate") return deactivateKnowledgeItem(mainLineId, { expectedVersion: target.version, reason: lifecycleReason.trim() });
      return permanentlyDeleteKnowledgeMainLine(mainLineId, { expectedVersion: target.version, reason: lifecycleReason.trim() });
    },
    onSuccess: async (updated, variables) => {
      if (variables.action === "archive") {
        /* The item is gone; there is no detail left to write back into the cache. */
        await syncKnowledgeMainLineDeletion(queryClient, mainLineId);
      } else {
        await syncKnowledgeLifecycleMutation(queryClient, updated as KnowledgeItemDetail);
      }
      setLifecycleAction(null);
      setLifecycleReason("");
      setDirty(false);
      setOverviewDirtyFields(new Set());
      setModeDirty(false);
      setModeSaveError(null);
      setAnnouncement(variables.action === "activate"
        ? isMaterial ? "Material revision activated." : "Revision activated and available to the AI knowledge context service."
        : variables.action === "archive"
          ? "Main Line permanently deleted."
          : `Item ${variables.action}d.`);
      if (variables.action === "archive") navigate("/admin/configuration/estimation", { replace: true });
    }
  });
  const commandMutation = useMutation({
    mutationFn: async ({ kind, target }: { kind: "revision" | "duplicate"; target: KnowledgeItemDetail }) =>
      kind === "revision"
        ? createKnowledgeRevision(mainLineId, { expectedVersion: target.version, reason: commandReason.trim() })
        : duplicateKnowledgeItem(mainLineId, { expectedVersion: target.version, reason: commandReason.trim(), name: duplicateName.trim() || undefined }),
    onSuccess: async (updated, variables) => {
      await syncKnowledgeLifecycleMutation(queryClient, updated);
      setCommand(null);
      setCommandReason("");
      setDuplicateName("");
      if (variables.kind === "duplicate") navigate(`/admin/configuration/estimation/items/${encodeURIComponent(updated.mainLineId)}`);
      else setAnnouncement("Draft revision created.");
    }
  });

  function selectWorkspaceSection(next: KnowledgeWorkspaceTabKey) {
    if (next === activeSection || isModeSection && modeSaving) return;
    if (knowledgeWorkspaceModeTier(next) !== null && !selectedSections.includes(next)) return;
    guard.requestNavigation(() => {
      // Applicability can change while Save/Discard confirmation is pending.
      const target = knowledgeWorkspaceModeTier(next) !== null && !selectableSectionsRef.current.includes(next) ? "mode" : next;
      if (target === "mode" && isModeSection) restoreModeFocus.current = true;
      setClosureSession(null);
      setActiveSection(target);
      setDirty(false);
      setOverviewDirtyFields(new Set());
      setModeDirty(false);
      setQualityDirty(false);
      setMetadataDirty(false);
      setModeSaveError(null);
      setEditorValid(true);
      setConflict(null);
      setServerReview(null);
      saveMutation.reset();
    });
  }

  const inlineSaveSelector = isMaterial ? revision && editable ? ".knowledge-workspace-status__save" : null : isMetadataSection ? null : activeSection === "quality"
    ? qualitySaveCommand?.editable ? ".knowledge-section-command-bar__save" : null
    : revision && editable ? ".knowledge-workspace-status__save" : null;
  const pinnedSaveActive = useKnowledgePinnedSave(workspaceRef, inlineSaveSelector, pendingSession.sourceKey);

  const terminalItemError = itemQuery.error instanceof ApiError
    && (itemQuery.error.status === 401 || itemQuery.error.status === 403 || itemQuery.error.status === 404);
  if (itemQuery.isPending && !item) return <PageState state="loading" message="Loading estimation item workspace…" />;
  if (itemQuery.isError && (!item || terminalItemError)) return <PageState
    state="error"
    message={terminalItemError ? "This estimation item is unavailable." : itemQuery.error.message}
    action={terminalItemError ? undefined : { label: "Try again", onAction: () => void itemQuery.refetch() }}
  />;
  if (!item) return <PageState state="empty" message="This estimation item is unavailable." />;

  const lifecycleError = lifecycleMutation.error instanceof ApiError && lifecycleMutation.error.code === "VERSION_CONFLICT" ? "This item changed elsewhere. Refresh before retrying." : lifecycleMutation.error?.message ?? null;
  const commandError = commandMutation.error instanceof ApiError && commandMutation.error.code === "VERSION_CONFLICT" ? "This item changed elsewhere. Refresh before retrying." : commandMutation.error?.message ?? null;
  const activeSectionLabel = isMaterial ? "Mode" : KNOWLEDGE_WORKSPACE_TAB_LABELS[activeSection];
  const pageSaveCommand: KnowledgeWorkspaceSaveCommand | undefined = revision && (isMaterial || !isMetadataSection && activeSection !== "quality") ? {
    sectionLabel: activeSectionLabel,
    editable,
    dirty: activeDirty,
    saving: activeSaving,
    saveError: activeSaveError,
    lastSavedAt: isMaterial ? revision.updatedAt : lastSavedAt,
    onSave: () => void saveActiveSection()
  } : undefined;
  const pinnedSaveCommand = !isMaterial && activeSection === "quality"
    ? qualitySaveCommand ? {
      sectionLabel: "shared checklist",
      ...qualitySaveCommand,
      onSave: () => { void qualityPanelRef.current?.save(); }
    } : undefined
    : pageSaveCommand;
  const referenceSection = !isMaterial && (activeSection === "recommendations" || activeSection === "quality") ? activeSection : undefined;
  const savedDetails = <>
    {isModeSection ? <KnowledgeModeDefaults item={item} modeTier={activeModeTier ?? "signature"} /> : <KnowledgeRevisionHistory
      entries={historyQuery.data?.items}
      loading={historyQuery.isPending}
      refreshing={historyQuery.isFetching}
      error={historyQuery.error instanceof Error ? historyQuery.error : null}
      onRetry={() => void historyQuery.refetch()}
    />}
    <KnowledgeSavedConfigurationSummary item={item} revisionId={revision?.id} masters={masters}
      dataSource={modeDataSource} modeLabel={KNOWLEDGE_MODE_CONFIGURATION_LABELS[activeModeTier ?? "signature"]}
      baskets={relationshipBasketsQuery.data?.items ?? []} items={relationshipItemsQuery.data?.allItems ?? []}
      referenceStates={{
        masters: Object.fromEntries(MASTER_TYPES.map((type, index) => [type, {
          ...masterCatalogStates[type], denied: isAccessDenied(masterQueries[index]?.error)
        }])),
        relationships: { ...overviewRelationshipState,
          denied: isAccessDenied(relationshipBasketsQuery.error) || isAccessDenied(relationshipItemsQuery.error) }
      }} />
  </>;

  const modeEditor = descriptionInitialization.error ? <PageState state="error" message={descriptionInitialization.error.message}
    action={{ label: "Try again", onAction: descriptionInitialization.retry }} />
    : descriptionInitialization.pending ? <PageState state="loading" message="Loading saved descriptions…" />
    : revision ? <KnowledgeModePanel
    key={pendingSession.sourceKey}
    modeLabel={activeSectionLabel}
    descriptionPresentation="inline"
    ref={modePanelRef}
    item={item}
    revisionId={revision.id}
    dataSource={modeDataSource}
    pendingChangesSourceKey={pendingSession.sourceKey}
    masters={masters}
    relationshipBaskets={relationshipBasketsQuery.data?.items ?? []}
    basketCatalogState={basketCatalogState}
    relationshipItems={relationshipItemsQuery.data?.items ?? []}
    editable={editable}
    onRequestDraft={canCreate && canUpdate && revision.status === "active" && item.status !== "archived"
      && item.allowedActions.includes("create_revision") && !itemQuery.isError
      ? () => guard.requestNavigation(() => setCommand("revision")) : undefined}
    legacyModeCatalogState={legacyModeCatalogState}
    uomCatalogState={uomCatalogState}
    onDirtyChange={setModeDirty}
    onSavingChange={setModeSaving}
    onBusyChange={setModeBusy}
    onSaveErrorChange={setModeSaveError}
    onAnnouncement={setAnnouncement}
  /> : null;

  return (
    <div ref={workspaceRef} className="knowledge-page knowledge-page--item-workspace" data-reference-section={referenceSection} data-workspace-section={activeSection}>
      <PageHeader
        id="knowledge-item-title"
        breadcrumb={<Button variant="quiet" size="compact" leadingIcon={<ArrowLeft />} onClick={() => guard.requestNavigation(() => navigate("/admin/configuration/estimation"))}>Back to Main Baskets</Button>}
        eyebrow={`Main Basket · ${item.basketName}${item.subBasketName ? ` · Sub Basket · ${item.subBasketName}` : ""}`}
        title={item.mainLineName}
        titleAction={auth.user?.role === "super_admin" && canUpdate && item.status !== "archived"
          ? <IconButton className="knowledge-main-line-edit" label="Edit Main Line" tooltip="Edit Main Line" variant="quiet" icon={<Pencil size={18} aria-hidden="true" />}
              onClick={() => guard.requestNavigation(() => setMainLineEditorOpen(true))} />
          : null}
        metadata={<div className="knowledge-header-metadata">{item.itemType === "temporary" && <span className="knowledge-temporary-badge">Temporary item · Must be completed</span>}<StatusBadge label={KNOWLEDGE_ITEM_STATUS_LABELS[item.status]} tone={item.status === "active" ? "success" : item.status === "draft" ? "warning" : item.status === "archived" ? "danger" : "neutral"} /><span>Updated {formatKnowledgeDateTime(item.updatedAt)}</span></div>}
        actions={<>{canPreviewClient && !isMaterial ? <Button ref={clientPreviewTriggerRef} variant="secondary" size="compact"
          aria-haspopup="dialog" onClick={() => setClientPreviewLineId(mainLineId)}>Client view</Button> : null}
          <WorkspaceActions item={item} canCreate={canCreate} canLifecycle={canLifecycle}
          onCommand={(next) => guard.requestNavigation(() => setCommand(next))}
          onLifecycle={(next) => guard.requestNavigation(() => setLifecycleAction(next))} /></>}
      />
      <KnowledgeSafetyNotice />
      {itemQuery.isError && !terminalItemError ? (
        <InlineMessage
          tone="warning"
          role="status"
          label="Item refresh warning"
          title="Latest item details unavailable"
          action={<Button variant="quiet" size="compact" busy={itemQuery.isFetching} busyLabel="Retrying…" onClick={() => void itemQuery.refetch()}>Retry</Button>}
        >
          This workspace is showing the last available item details. Retry before making decisions that depend on recent catalog changes.
        </InlineMessage>
      ) : null}
      <KnowledgeWorkspaceStatus
        item={item}
        category={category}
        command={pageSaveCommand}
        pinnedSaveActive={pinnedSaveActive && activeSection !== "quality"}
      />
      {pinnedSaveActive && pinnedSaveCommand ? <KnowledgePinnedSave command={pinnedSaveCommand} /> : null}
      <KnowledgeTemporaryMainLineInfo item={item} onOpenMainLine={(id) => guard.requestNavigation(() => navigate(`/admin/configuration/estimation/items/${encodeURIComponent(id)}`))} />
      {announcement ? <p className="sr-only" role="status">{announcement}</p> : null}
      {item.status === "archived" ? <InlineMessage tone="warning" title="Archived configuration">This item and its revision history are read-only.</InlineMessage> : revision && !editable && revision.status !== "draft" && !isMetadataSection && activeSection !== "quality" ? <InlineMessage tone="info" title="Active history is read-only">Create a Draft revision to change section data. The active revision remains available until a new Draft is activated.</InlineMessage> : null}

      <fieldset className="knowledge-material-choice knowledge-category-choice" disabled={!editable || itemQuery.isError || activeSaving || descriptionInitialization.pending || categoryMutation.isPending}>
        <legend>Configuration type</legend><div>
          {(["material", "work"] as const).map(value => <label key={value}><Radio name={`configuration-category-${mainLineId}`} checked={category === value}
            onChange={() => { if (value !== category) guard.requestNavigation(() => categoryMutation.mutate(value)); }} />{value === "material" ? "Material" : "Work"}</label>)}
        </div>
      </fieldset>
      {categoryMutation.error ? <InlineMessage tone="error" role="alert">{categoryMutation.error instanceof ApiError && categoryMutation.error.code === "VERSION_CONFLICT"
        ? "This configuration changed elsewhere. Refresh the saved item before changing its type." : categoryMutation.error.message}
        <Button variant="quiet" onClick={() => { void itemQuery.refetch(); categoryMutation.reset(); }}>Refresh item</Button></InlineMessage> : null}
      <div className={`knowledge-workspace-layout${isMaterial ? " knowledge-workspace-layout--material" : ""}`}>
        <div className="knowledge-workspace-main">
          <KnowledgeSectionNavigation activeSection={isMaterial || isModeSection ? "mode" : activeSection} sections={isMaterial ? ["mode"] : PRIMARY_SECTIONS}
            onSectionChange={selectWorkspaceSection}
            onActiveSectionActivate={isModeSection && activeSection !== "mode" ? () => selectWorkspaceSection("mode") : undefined}
            panelBusy={isMaterial ? materialSaving || categoryMutation.isPending : isModeSection ? modeBusy : Boolean(backendSection && sectionQuery.isFetching)}>
            {isMaterial && revision ? <KnowledgeMaterialModePanel key={`${mainLineId}:${revision.id}:${auth.user?.id}:${editable}`} ref={materialPanelRef}
              item={item} editable={editable && !itemQuery.isError && !categoryMutation.isPending} canCreateOptions={canCreate}
              onDirtyChange={setMaterialDirty} onSavingChange={setMaterialSaving} onSaveErrorChange={setMaterialSaveError} onAnnouncement={setAnnouncement} /> : activeSection === "design" ? (
              revision ? <KnowledgeDesignRulesPanel key={`${mainLineId}:${revision.id}`} ref={metadataPanelRef} item={item} revisionId={revision.id} editable={editable && !itemQuery.isError} vendors={masters.vendors} vendorState={vendorCatalogState} onDirtyChange={setMetadataDirty} onSavingChange={setMetadataSaving} onUnknownOutcomeChange={setMetadataUnknownOutcome} /> : <PageState state="empty" message="Create a draft revision to configure Design rules." />
            ) : isClosureSection ? (
              <Surface as="section" className="knowledge-workspace-section">
                <div className="knowledge-section-heading">
                  <div>
                    <h2>{activeSectionLabel}</h2>
                    {!overviewRevisionId ? <p>Create a draft revision to configure closure priority.</p> : savedOverviewQuery.data ? <>
                      {savedOverviewQuery.isError ? <InlineMessage tone="error">Closure priority could not be refreshed. <Button onClick={() => void savedOverviewQuery.refetch()}>Retry</Button></InlineMessage> : null}
                      <KnowledgeClosurePriorityPanel key={JSON.stringify([mainLineId, overviewRevisionId])} ref={metadataPanelRef} revisionRetired={closureRevisionRetired} onBeginEdit={pinClosureRevision} onReleaseRevision={() => setClosureSession(null)} item={item} overview={savedOverviewQuery.data} editable={editable && !closureRevisionRetired && !itemQuery.isError && !savedOverviewQuery.isError} onDirtyChange={setMetadataDirty} onSavingChange={setMetadataSaving} onUnknownOutcomeChange={setMetadataUnknownOutcome} />
                    </> : savedOverviewQuery.isError ? <PageState state="error" message="Closure priority could not be loaded." action={{ label: "Retry", onAction: () => void savedOverviewQuery.refetch() }} /> : <PageState state="loading" message="Loading closure priority…" />}
                  </div>
                </div>
              </Surface>
            ) : activeSection === "quality" ? (
              <KnowledgeBasketQualityPanel key={pendingSession.sourceKey} ref={qualityPanelRef} item={item} revisionId={revision?.id} canUpdate={canUpdate} canCreateQualityOptions={canCreateQualityOptions} onDirtyChange={setQualityDirty} onSavingChange={setQualitySaving} onSaveCommandChange={setQualitySaveCommand} pinnedSaveActive={pinnedSaveActive} />
            ) : !revision ? (
              <PageState state="empty" message="This item has no revision to display." />
            ) : isModeSection ? (
              <KnowledgeSectionNavigation
                className="knowledge-mode-navigation" navigationLabel="Mode selection" selectLabel="Configuration mode"
                variant="radios"
                onClearSelection={() => selectWorkspaceSection("mode")}
                showNavigation={visibleModeSections.length > 0}
                activeSection={activeSection} sections={visibleModeSections}
                onSectionChange={selectWorkspaceSection} panelBusy={modeBusy}>
                {modeEditor}
              </KnowledgeSectionNavigation>
            ) : sectionQuery.isPending ? <PageState state="loading" message={`Loading ${activeSectionLabel}…`} /> : sectionQuery.isError ? <PageState state="error" message={sectionQuery.error.message} action={{ label: "Try again", onAction: () => void sectionQuery.refetch() }} /> : sectionQuery.data && backendSection ? (
              <Surface as="section" className={`knowledge-workspace-section${backendSection === "overview" ? " knowledge-workspace-section--overview" : ""}`}>
                {serverReview ? (
                  <>
                  <KnowledgeConflictReview
                    sectionKey={serverReview.server.sectionKey}
                    localVersion={serverReview.localVersion}
                    serverVersion={serverReview.server.version}
                    payload={serverReview.server.payload}
                    masters={masters}
                    relationshipBaskets={relationshipBasketsQuery.data?.items ?? []}
                    relationshipItems={relationshipItemsQuery.data?.items ?? []}
                  />
                  {backendSection === "recommendations" && expectedSectionVersion !== serverReview.server.version ? (
                    <div className="knowledge-dialog-body">
                      <p>Compare the saved values with your local changes below. Confirm your choice, then save the section to apply your local changes.</p>
                      <Button variant="secondary" onClick={() => {
                        setRecommendationBase({ session: pendingSession, version: serverReview.server.version });
                        setAnnouncement("Local changes confirmed for the reviewed version. Save the section to apply them.");
                      }}>Use reviewed local changes</Button>
                    </div>
                  ) : null}
                  </>
                ) : null}
                {(relationshipBasketsQuery.isError || relationshipItemsQuery.isError) && activeSection === "recommendations" ? <InlineMessage tone="warning">Some Basket or Main Line choices could not be loaded. Existing stable-ID selections remain visible; retry before changing relationships.</InlineMessage> : null}
                {backendSection === "overview" && revision ? (
                  <KnowledgeOverviewPanel
                    key={revision.id}
                    presentation="configuration"
                    showApplicableTiers
                    showDimensions
                    overviewPayload={overviewDraftPayload}
                    masters={masters}
                    referenceStates={{ masters: masterCatalogStates }}
                    editable={editable}
                    canQuickAdd={canCreate}
                    onEditSurface={editable && canUpdate ? setSurfaceToEdit : undefined}
                    onOverviewPayloadChange={setPayload}
                    onOverviewDirty={(field) => {
                      setOverviewDirtyFields((current) => new Set(current).add(field));
                      setDirty(true);
                    }}
                    onQuickAddUom={(select) => setQuickAdd({ type: "uoms", select })}
                    onQuickAddSurface={(select) => setQuickAdd({ type: "surfaces", select: (surface) => {
                      select(surface);
                      setAnnouncement(`${surface.name} added. Save Overview to apply it.`);
                    } })}
                    saving={saveMutation.isPending}
                    surfacesDirty={overviewDirtyFields.has("surfaceIds")}
                  />
                ) : (
                  <KnowledgeSectionEditor key={`${pendingSession.sourceKey}:${sectionQuery.data.id}`} sectionKey={backendSection} payload={payload} savedPayload={sectionQuery.data.payload} masters={masters} relationshipBaskets={relationshipBasketsQuery.data?.items ?? []} relationshipItems={(backendSection === "recommendations" ? relationshipItemsQuery.data?.allItems : relationshipItemsQuery.data?.items) ?? []} currentMainLineId={mainLineId} mainLineName={item.mainLineName} basketName={item.basketName} relationshipCatalogState={overviewRelationshipState} readOnly={!editable} canQuickAdd={canCreate} canUpdateCatalog={canUpdate} canLifecycleCatalog={canLifecycle} canReadCatalog={canRead} uomCatalogState={uomCatalogState} vendorCatalogState={vendorCatalogState} masterCatalogStates={masterCatalogStates} resetKey={`${sectionQuery.data.id}-${sectionQuery.data.version}`} validationAttempt={validationAttempt} onChange={(next) => {
                    currentPayload.current = next;
                    setPayload(next);
                  }} onDirty={() => setDirty(true)} onValidationChange={setEditorValid} onQuickAdd={(type, select) => setQuickAdd({ type, select })} />
                )}
                {activeSaveError ? <InlineMessage tone="error" role="alert">{activeSaveError}</InlineMessage> : null}
              </Surface>
            ) : <PageState state="empty" message="This revision has no section data." />}
          </KnowledgeSectionNavigation>
        </div>
        {isMaterial ? null : referenceSection ? <KnowledgeReferenceContextRail key={pendingSession.sourceKey} section={referenceSection}
          item={item} revisionId={revision?.id} uoms={masters.uoms ?? []} uomState={uomCatalogState}
          dirty={activeDirty} saving={activeSaving}>{savedDetails}</KnowledgeReferenceContextRail>
          : <KnowledgeWorkspaceRail section={activeSection}>{savedDetails}</KnowledgeWorkspaceRail>}
      </div>

      <KnowledgeBasketDeletionReturn fallbackFocusRef={workspaceRef} />
      {canPreviewClient && !isMaterial && clientPreviewLineId === mainLineId ? <KnowledgeMainLineClientPreview
        key={mainLineId} open mainLineId={mainLineId} mainLineName={item.mainLineName}
        hasUnsavedChanges={materialDirty || dirty || modeDirty || metadataDirty || qualityDirty || metadataUnknownOutcome || activeSaving}
        onClose={() => setClientPreviewLineId(null)} returnFocusRef={clientPreviewTriggerRef} /> : null}
      {guard.dialogOpen ? <KnowledgeUnsavedChangesDialog onSave={() => void guard.saveAndContinue()} onDiscard={metadataUnknownOutcome && isMetadataSection ? guard.stayHere : guard.discardAndContinue} onStay={guard.stayHere} busy={guard.busy || (isMetadataSection && activeSaving)} error={guard.error} blockingReason={metadataUnknownOutcome && isMetadataSection ? `A ${isClosureSection ? "closure priority" : "Design"} save is unconfirmed. Stay here and load the current saved values before leaving.` : undefined} /> : null}
      {conflict ? <KnowledgeVersionConflictDialog sectionLabel={backendSection ? KNOWLEDGE_SECTION_LABELS[backendSection] : undefined} localVersion={conflict.localVersion} serverVersion={conflict.server.version} onKeepEditing={() => setConflict(null)} onReviewServerVersion={() => { setServerReview(conflict); setConflict(null); }} onDiscardLocalChanges={() => { setPayload(conflict.server.payload); setDirty(false); setOverviewDirtyFields(new Set()); setConflict(null); setServerReview(null); }} /> : null}
      {quickAdd ? quickAdd.type === "surfaces" ? (
        <KnowledgeSurfaceEditorDialog quickAdd onSaved={quickAdd.select} onClose={() => setQuickAdd(null)} />
      ) : (
        <KnowledgeMasterEditorDialog masterType={quickAdd.type} quickAdd onSaved={quickAdd.select} onClose={() => setQuickAdd(null)} />
      ) : null}
      {surfaceToEdit && editable && canUpdate ? (
        <KnowledgeSurfaceEditorDialog existing={surfaceToEdit} onClose={() => setSurfaceToEdit(null)} />
      ) : null}
      {lifecycleAction ? <KnowledgeLifecycleDialog action={lifecycleAction} blockers={lifecycleAction === "activate" ? item.blockers : []} warnings={lifecycleAction === "activate" ? item.warnings : []} reason={lifecycleReason} onReasonChange={setLifecycleReason} onClose={() => { setLifecycleAction(null); lifecycleMutation.reset(); }} onConfirm={() => lifecycleMutation.mutate({ action: lifecycleAction, target: item })} busy={lifecycleMutation.isPending} error={lifecycleError} /> : null}
      {command ? <KnowledgeCommandDialog kind={command} reason={commandReason} duplicateName={duplicateName} onReasonChange={setCommandReason} onNameChange={setDuplicateName} onClose={() => { setCommand(null); commandMutation.reset(); }} onConfirm={() => commandMutation.mutate({ kind: command, target: item })} busy={commandMutation.isPending} error={commandError} /> : null}
      {mainLineEditorOpen ? <KnowledgeMainLineNameDialog item={item} onClose={() => setMainLineEditorOpen(false)} onSaved={(updated) => {
        setMainLineEditorOpen(false);
        setAnnouncement(`Main Line renamed to “${updated.mainLineName}”.`);
      }} /> : null}
    </div>
  );
}

function isAccessDenied(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 401 || error.status === 403);
}

function WorkspaceActions({ item, canCreate, canLifecycle, onCommand, onLifecycle }: {
  readonly item: KnowledgeItemDetail;
  readonly canCreate: boolean;
  readonly canLifecycle: boolean;
  readonly onCommand: (command: "revision" | "duplicate") => void;
  readonly onLifecycle: (action: KnowledgeLifecycleAction) => void;
}) {
  const activationLabel = item.blockers.length > 0
    ? "Review activation"
    : "Review and activate";
  return <>{canLifecycle && item.allowedActions.includes("review_and_activate") ? <Button variant={item.blockers.length > 0 ? "secondary" : "success"} leadingIcon={<ShieldCheck />} onClick={() => onLifecycle("activate")}>{activationLabel}</Button> : null}{canCreate && item.allowedActions.includes("create_revision") ? <Button leadingIcon={<Plus />} onClick={() => onCommand("revision")}>Create revision</Button> : null}{canCreate && item.allowedActions.includes("duplicate") ? <Button variant="secondary" leadingIcon={<Copy />} onClick={() => onCommand("duplicate")}>Duplicate</Button> : null}{canLifecycle && item.allowedActions.includes("deactivate") ? <Button variant="destructive-outline" onClick={() => onLifecycle("deactivate")}>Deactivate</Button> : null}{canLifecycle && item.allowedActions.includes("archive") ? <Button variant="destructive-outline" leadingIcon={<Trash2 />} onClick={() => onLifecycle("archive")}>Delete</Button> : null}</>;
}

function KnowledgeCommandDialog({ kind, reason, duplicateName, onReasonChange, onNameChange, onClose, onConfirm, busy, error }: {
  readonly kind: "revision" | "duplicate";
  readonly reason: string;
  readonly duplicateName: string;
  readonly onReasonChange: (value: string) => void;
  readonly onNameChange: (value: string) => void;
  readonly onClose: () => void;
  readonly onConfirm: () => void;
  readonly busy: boolean;
  readonly error: string | null;
}) {
  return <Dialog title={kind === "revision" ? "Create a Draft revision?" : "Duplicate this estimation item?"} eyebrow="Estimation configuration" description={kind === "revision" ? "The current Active revision stays available while the new Draft is edited." : "The duplicate receives independent stable IDs and Draft history."} onClose={onClose} busy={busy} role="alertdialog"><form className="ui-dialog__form knowledge-dialog-form" onSubmit={(event) => { event.preventDefault(); onConfirm(); }}><div className="ui-dialog__body knowledge-dialog-body">{error ? <InlineMessage tone="error" role="alert">{error}</InlineMessage> : null}{kind === "duplicate" ? <Field id="duplicate-name" label="New Main Line name" hint="Leave empty to use the server-generated copy name.">{(props) => <Input {...props} value={duplicateName} onChange={(event) => onNameChange(event.target.value)} />}</Field> : null}<Field id="command-reason" label="Reason" required hint="Recorded on the audit trail for this configuration change.">{(props) => <Textarea {...props} value={reason} onChange={(event) => onReasonChange(event.target.value)} />}</Field></div><div className="ui-dialog__actions knowledge-dialog-actions"><Button type="button" variant="destructive-outline" onClick={onClose}>Cancel</Button><Button type="submit" busy={busy} disabled={!reason.trim()}>{kind === "revision" ? "Create Draft" : "Duplicate item"}</Button></div></form></Dialog>;
}
