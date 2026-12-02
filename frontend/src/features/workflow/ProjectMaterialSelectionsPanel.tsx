import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { useInRouterContext, useLocation } from "react-router-dom";
import { ApiError } from "../../api/client";
import { Button } from "../../components/ui/Button";
import { InlineMessage } from "../../components/ui/InlineMessage";
import { Surface } from "../../components/ui/Surface";
import { projectReadDenied } from "../projects/projectReadQueries";
import { MaterialSelectionMainLineMenu } from "./MaterialSelectionMainLineMenu";
import { MaterialSelectionDetail } from "./MaterialSelectionDetail";
import { addMaterialSelection, getMaterialSelectionCandidates, getMaterialSelections, materialSelectionKeys, type MaterialSelectionDetail as Detail, type MaterialSelectionsView } from "./materialSelectionsApi";
import { useRefreshDesignWorkflow } from "./useRefreshDesignWorkflow";
import "./material-selections.css";

const labels = { needs_options: "Needs options", awaiting_client: "Awaiting Client", changes_requested: "Changes requested", approved: "Approved", configuration_issue: "Configuration needs attention" };
interface PanelProps { projectId: string; identity: string; presentation?: "client" | "designer" | "full" }
export function ProjectMaterialSelectionsPanel(props: PanelProps) {
  const key = `${props.identity}:${props.projectId}`;
  return useInRouterContext() ? <RoutedMaterialSelections key={key} {...props} /> : <MaterialSelectionsContent key={key} {...props} />;
}
function RoutedMaterialSelections(props: PanelProps) {
  const location = useLocation();
  return <MaterialSelectionsContent {...props} routeHash={location.hash} routeKey={location.key} />;
}
function MaterialSelectionsContent({ projectId, identity, presentation = "full", routeHash, routeKey }: PanelProps & { routeHash?: string; routeKey?: string }) {
  const expandable = presentation !== "full";
  const [expanded, setExpanded] = useState(false);
  const [destinationId, setDestinationId] = useState<string | null>(null);
  const id = useId(); const region = useRef<HTMLElement>(null); const client = useQueryClient(); const refresh = useRefreshDesignWorkflow();
  const key = materialSelectionKeys.project(projectId, identity);
  const query = useQuery({ queryKey: key, queryFn: ({ signal }) => getMaterialSelections(projectId, signal), refetchInterval: 60_000 });
  const data = projectReadDenied(query.error) ? undefined : query.data;
  const [adding, setAdding] = useState(false); const [addError, setAddError] = useState(""); const [opened, setOpened] = useState<string | null>(null);
  const [retryAdd, setRetryAdd] = useState<(() => Promise<Detail>) | null>(null); const addLock = useRef(false); const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const canPrepare = presentation !== "client" && Boolean(data?.canPrepare);
  const candidates = useQuery({ queryKey: materialSelectionKeys.candidates(projectId, identity), queryFn: ({ signal }) => getMaterialSelectionCandidates(projectId, signal),
    enabled: Boolean(canPrepare && !data?.readOnly && !query.isError), staleTime: 0 });
  const candidateData = candidates.isError ? undefined : candidates.data;
  const filteredCandidates = candidateData?.items.filter(item => !data?.items.some(current => current.id === item.selectionId)) ?? [];
  useEffect(() => {
    if (!opened || (expandable && !expanded)) return;
    const element = document.getElementById(`material-selection-${opened}`);
    if (element) { element.focus(); setOpened(null); }
  }, [opened, data?.items.length, expandable, expanded]);
  useEffect(() => {
    function reveal(hash: string) {
      let target: string;
      try { target = decodeURIComponent(hash.slice(1)); } catch { return; }
      if (target !== "material-selections" && !target.startsWith("material-selection-")) {
        setDestinationId(null);
        return;
      }
      setExpanded(true);
      setDestinationId(target);
    }
    const hashChanged = () => reveal(window.location.hash);
    // A native anchor clicked a second time does not fire hashchange.
    function repeatLink(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (link?.href === window.location.href && (!link.target || link.target === "_self") && !link.hasAttribute("download")) reveal(link.hash);
    }
    reveal(routeHash ?? window.location.hash);
    window.addEventListener("hashchange", hashChanged);
    document.addEventListener("click", repeatLink);
    return () => { window.removeEventListener("hashchange", hashChanged); document.removeEventListener("click", repeatLink); };
  }, [routeHash, routeKey]);
  useEffect(() => {
    if (!destinationId || !region.current || (expandable && !expanded)) return;
    const destination = document.getElementById(destinationId);
    if (!destination || !region.current.contains(destination)) return;
    const frame = requestAnimationFrame(() => {
      destination.scrollIntoView?.({ block: "start" });
      destination.focus({ preventScroll: true });
      setDestinationId(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [destinationId, expandable, expanded, data]);
  async function saved(next: Detail) {
    client.setQueryData<MaterialSelectionsView>(key, current => current ? { ...current, items: current.items.some(item => item.id === next.id) ? current.items.map(item => item.id === next.id && item.version <= next.version ? next : item) : [...current.items, next] } : current);
    await Promise.allSettled([client.invalidateQueries({ queryKey: materialSelectionKeys.all }), refresh()]);
  }
  async function performAdd(run: () => Promise<Detail>) {
    if (addLock.current) return;
    addLock.current = true; setAdding(true); setAddError("");
    try {
      const next = await run(); if (!mounted.current) return;
      setRetryAdd(null); setOpened(next.id); await saved(next);
    } catch (error) {
      if (!mounted.current) return;
      if (!(error instanceof ApiError) || error.status === 0 || error.status >= 500 || error.status === 408) {
        setRetryAdd(() => run); setAddError("The result could not be confirmed. Retry the same Main Line request.");
      } else { setRetryAdd(null); setAddError(error.message); await Promise.allSettled([query.refetch(), candidates.refetch()]); }
    } finally { addLock.current = false; if (mounted.current) setAdding(false); }
  }
  function addSelected(selected: string) {
    const candidate = filteredCandidates.find(item => item.selectionId === selected);
    if (!candidate || !data?.canPrepare || data.readOnly || !candidateData?.canAdd || candidates.isFetching || adding || retryAdd || query.isFetching || query.isError) return;
    const command = { selectionId: candidate.selectionId, sourceToken: candidate.sourceToken, expectedVersion: 0 as const, idempotencyKey: crypto.randomUUID() };
    void performAdd(() => addMaterialSelection(projectId, command));
  }
  if (query.isSuccess && data && !data.kickoffAvailable && !data.items.length && !data.issues.length) return null;
  const title = presentation === "client" ? "Material selections awaiting your approval" : "Material selections";
  const designerLayout = presentation === "designer";
  const showHeaderIcon = presentation === "client" || designerLayout;
  const addMenu = canPrepare && data && !data.readOnly ? <MaterialSelectionMainLineMenu candidates={filteredCandidates}
    disabled={query.isError || query.isFetching || adding || Boolean(retryAdd) || candidates.isFetching || !candidateData?.canAdd || !filteredCandidates.length}
    busy={adding || candidates.isFetching}
    label={adding ? "Adding Main Line…" : candidates.isPending ? "Loading Main Lines…" : candidateData && !filteredCandidates.length ? "All Main Lines listed" : "Add Main Line"}
    onSelect={addSelected} /> : null;
  return <Surface id="material-selections-surface" className={`project-material-selections${expandable ? " ui-expansion-panel" : ""}${presentation === "client" ? " project-material-selections--client" : designerLayout ? " project-material-selections--designer" : ""}`}>
    <section id="material-selections" ref={region} tabIndex={-1} aria-labelledby={`${id}-title`}>
      <div className="material-selections-heading">
        <h2 id={`${id}-title`} aria-label={showHeaderIcon ? title : undefined}>{expandable ? <button type="button" className="ui-expansion-trigger material-selections-toggle" aria-expanded={expanded} aria-label={title}
          aria-describedby={showHeaderIcon ? `${id}-description` : undefined}
          aria-controls={`${id}-content`} onClick={() => { setDestinationId(null); setOpened(null); setExpanded(!expanded); }}>
          {showHeaderIcon && <svg className="material-selections-heading-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5" /></svg>}
          <span>{title}{showHeaderIcon && <span className="material-selections-instruction" id={`${id}-description`}>{designerLayout ? "Upload photos and share material options with the client for approval." : "Review and approve the material options shared by your designer"}</span>}</span>
        </button> : title}</h2>
        {data && presentation !== "designer" && !data.canPrepare ? <p>{data.pendingCount} pending</p> : null}
        {(!expandable || designerLayout && expanded) && addMenu}
      </div>
      <div id={`${id}-content`} hidden={expandable && !expanded}>
        {expandable && !designerLayout && addMenu && <div className="material-selections-heading-actions">{addMenu}</div>}
        {query.isPending ? <p role="status">Loading material selections…</p> : null}
        {query.isError ? <InlineMessage tone="error" role="alert">Material selections could not be refreshed. Actions are unavailable until current access is confirmed.<Button variant="secondary" onClick={() => void query.refetch()}>Retry material selections</Button></InlineMessage> : null}
        {data?.issues.length ? <InlineMessage tone="warning"><ul>{data.issues.map((issue, index) => <li key={index}>{issue}</li>)}</ul></InlineMessage> : null}
        {data && !data.items.length ? <p>{data.kickoffAvailable ? "No material selections are awaiting action for this project." : "Material selections will be available at Client kickoff."}</p> : null}
        {data?.readOnly && data.items.length ? <p>Material selection history is read-only.</p> : null}
        {canPrepare && data && !data.readOnly ? <div className="material-selection-add">
          {candidates.isError ? <InlineMessage tone="error" role="alert">Main Lines could not be loaded. <Button variant="secondary" onClick={() => void candidates.refetch()}>Retry Main Lines</Button></InlineMessage> : null}
          {candidateData?.issues.length ? <InlineMessage tone="warning">{candidateData.issues.join(" ")}</InlineMessage> : null}
          {addError ? <InlineMessage tone="error" role="alert">{addError}</InlineMessage> : null}
          {retryAdd ? <Button variant="secondary" busy={adding} disabled={query.isError || query.isFetching} onClick={() => void performAdd(retryAdd)}>Retry Main Line request</Button> : null}
        </div> : null}
        {data?.items.map(item => {
          const designer = presentation === "designer" || (presentation === "full" && data.canPrepare);
          const hasRows = item.preparationMode === "material_rows" || Boolean(item.materialRows?.length);
          const legacyRound = item.rounds.find(round => round.id === item.currentRoundId);
          const editableLegacy = !legacyRound || legacyRound.status === "draft";
          const requiresRowApi = designer && !data.readOnly && !hasRows && editableLegacy &&
            (item.preparationMode === "configured" || Boolean(item.configuredMaterials?.length) ||
              (!Array.isArray(item.configuredMaterials) && Boolean(item.availableMaterials?.length)));
          const hideLineHeading = designer && (hasRows || requiresRowApi);
          return <article key={item.id} id={`material-selection-${item.id}`} tabIndex={-1}
            className={`material-selection-row${presentation === "client" || hasRows || requiresRowApi ? " material-selection-row-group" : ""}`}
            aria-label={hideLineHeading ? [item.lineName, item.roomName].filter(Boolean).join(" · ") : undefined}
            aria-labelledby={hideLineHeading ? undefined : `${id}-${item.id}-name`}>
            {!hideLineHeading && <div className="material-selection-item-heading">
              <strong id={`${id}-${item.id}-name`}>{item.lineName}</strong>
              {item.roomName && <span>{item.roomName}</span>}<span className={presentation === "client" ? "material-selection-current-status" : undefined}>{labels[item.status]}</span>
            </div>}
            {requiresRowApi ? <InlineMessage tone="warning" role="alert">
              Refresh material selections to load uploads for each material type. If this persists, update the backend and refresh again.
              <Button variant="secondary" disabled={query.isFetching} onClick={() => void query.refetch()}>Refresh material selections</Button>
            </InlineMessage> : <MaterialSelectionDetail detail={item} clientTable={presentation === "client"} canPrepare={canPrepare} readOnly={data.readOnly}
              refreshing={query.isFetching || query.isError} designerTable={designer} designerLayout={designerLayout} onSaved={saved} onRefresh={() => query.refetch()} />}
          </article>;
        })}
      </div>
    </section>
  </Surface>;
}
