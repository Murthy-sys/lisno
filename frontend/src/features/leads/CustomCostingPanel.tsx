import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { DesignerSuggestionList, DesignerSuggestionPagination, DesignerSuggestionSearch, designerLanguageLabel } from "../designer/DesignerSuggestionList";
import type { CustomCostingWorkspace } from "../../../../shared/estimation/estimateCustomCosting";
import { costingDenied, customCostingActor, customCostingKeys, customCostingPageSize, getCustomCostingSuggestions, useCustomCostingCommand, useCustomCostingWorkspace } from "./customCostingApi";
import "./customCosting.css";

export const customCostingStateLabels = {
  not_required: "Not required", awaiting_assignment: "Designer needed", awaiting_designer_acceptance: "Awaiting Designer acceptance",
  awaiting_cost: "Awaiting costing", cost_draft: "Cost draft saved", changes_requested: "Changes requested", approved: "Cost approved", stale: "Costing needs review"
} as const;
export const costingLanguageLabel = designerLanguageLabel;

type CostingReviewProps = {
  estimateId?: string;
  hasUnsavedChanges: boolean;
  disabled?: boolean;
};

export function CustomCostingPanel(props: CostingReviewProps) {
  const auth = useAuth();
  const workspace = useCustomCostingWorkspace(props.estimateId, hasFrontendPermission(auth.authorization ?? null, "estimation.custom_costing.read"));
  return <CostingReview {...props} workspace={workspace} />;
}

export function CustomCostingDialog({ lineName, roomName, workspaceQuery, onClose, returnFocusRef, fallbackFocusRef, ...props }: CostingReviewProps & {
  lineName: string; roomName: string; workspaceQuery: ReturnType<typeof useCustomCostingWorkspace>; onClose: () => void;
  returnFocusRef?: RefObject<HTMLElement | null>; fallbackFocusRef?: RefObject<HTMLElement | null>;
}) {
  const [locked, setLocked] = useState(false);
  return <Dialog title="Assign Designer" eyebrow={`${lineName} · ${roomName}`} className="custom-costing-dialog" busy={locked}
    description="The Designer will receive a costing task for all Custom items in this estimate."
    onClose={onClose} returnFocusRef={returnFocusRef} fallbackFocusRef={fallbackFocusRef}>
    <CostingReview {...props} workspace={workspaceQuery} onLockChange={setLocked} compact />
  </Dialog>;
}

function CostingReview({ estimateId, hasUnsavedChanges, disabled = false, workspace, onLockChange, compact = false }: CostingReviewProps & {
  workspace: ReturnType<typeof useCustomCostingWorkspace>; onLockChange?: (locked: boolean) => void; compact?: boolean;
}) {
  const auth = useAuth();
  const actor = customCostingActor(auth);
  const canRead = hasFrontendPermission(auth.authorization ?? null, "estimation.custom_costing.read");
  const data = canRead && !costingDenied(workspace.error) ? workspace.data : undefined;
  return <section className="custom-costing" aria-labelledby={compact ? undefined : "custom-costing-title"} aria-label={compact ? "Designer assignment" : undefined}>
    {!compact ? <h2 id="custom-costing-title">Custom item costing</h2> : null}
    {!estimateId ? <p>Save the selected Custom items before requesting Designer costing.</p>
      : !canRead || costingDenied(workspace.error) ? <p>Your current access does not allow custom costing review.</p>
      : workspace.isPending ? <p role="status">Loading custom item costing…</p>
      : workspace.isError ? <div role="alert"><p>Custom costing could not be refreshed. Sending remains blocked until it is verified.</p><Button variant="secondary" onClick={() => void workspace.refetch()}>Retry custom costing</Button></div> : null}
    {data ? <CostingAssignment key={`${estimateId}:${actor}`} workspace={data} actor={actor}
      disabled={disabled || workspace.isFetching || workspace.isError || hasUnsavedChanges}
      refresh={() => workspace.refetch()} onLockChange={onLockChange} compact={compact} /> : null}
    {hasUnsavedChanges && estimateId ? <p role="status">Save your item changes before requesting or updating costing.</p> : null}
  </section>;
}

function CostingAssignment({ workspace, actor, disabled, refresh, onLockChange, compact = false }: {
  workspace: CustomCostingWorkspace; actor: string; disabled: boolean; refresh: () => Promise<unknown>; onLockChange?: (locked: boolean) => void; compact?: boolean;
}) {
  const auth = useAuth();
  const [replacementFor, setReplacementFor] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const focusedCandidate = useRef<HTMLElement | null>(null);
  const assignedSummary = useRef<HTMLParagraphElement>(null);
  const command = useCustomCostingCommand();
  useLayoutEffect(() => {
    onLockChange?.(command.isPending || Boolean(command.unconfirmed));
    return () => onLockChange?.(false);
  }, [onLockChange, command.isPending, command.unconfirmed]);
  const canManage = hasFrontendPermission(auth.authorization ?? null, "estimation.custom_costing.manage");
  const suggestions = useQuery({ queryKey: customCostingKeys.suggestions(workspace.estimateId, actor, search, offset),
    queryFn: () => getCustomCostingSuggestions(workspace.estimateId, search, offset),
    enabled: (!workspace.assignment || replacementFor !== null) && canManage && workspace.canRequestDesigner && !disabled,
    retry: false, refetchInterval: 60_000 });
  const data = canManage && !costingDenied(suggestions.error) ? suggestions.data : undefined;
  const staleSuggestions = Boolean(data && (data.sourceRevision !== workspace.sourceRevision || data.assignmentVersion < workspace.assignmentVersion));
  const assignedDesigner = data && !staleSuggestions ? data.currentDesigner : workspace.assignment?.designer;
  const pickerOpen = canManage && workspace.canRequestDesigner && (!assignedDesigner || replacementFor === assignedDesigner.id);
  const busy = disabled || command.blocked || suggestions.isFetching || suggestions.isError || staleSuggestions;
  const retry = async () => { await Promise.all([refresh(), pickerOpen ? suggestions.refetch() : Promise.resolve()]); command.clearFailure(); };
  const pendingByDesigner = new Map(data?.pendingRequests.map(request => [request.designer.id, request]));
  useLayoutEffect(() => {
    if (assignedDesigner && focusedCandidate.current && !focusedCandidate.current.isConnected && document.activeElement === document.body) assignedSummary.current?.focus();
    if (assignedDesigner || !pickerOpen) focusedCandidate.current = null;
  }, [assignedDesigner, pickerOpen]);
  return <>
    {!compact ? <p role="status">{workspace.readyToSend ? "Custom item costs are approved." : `${workspace.approvedCount} of ${workspace.requiredCount} Custom item costs approved.`}</p> : null}
    {assignedDesigner ? <p ref={assignedSummary} tabIndex={-1}>Costing Designer: <strong>{assignedDesigner.name}</strong></p> : !compact ? <p>A Designer must accept a costing request before entering costs.</p> : null}
    {compact && !workspace.canRequestDesigner && !assignedDesigner ? <p role="status">{workspace.blockers[0] ?? "Designer assignment is currently unavailable."}</p> : null}
    {!compact && workspace.blockers.length ? <ul>{workspace.blockers.map((blocker, index) => <li key={index}>{blocker}</li>)}</ul> : null}
    {!compact ? <ul className="custom-costing__lines" aria-label="Custom item costing status">{workspace.lines.map(line => <li key={line.lineId}>
      <span>{line.name} · {line.roomName}</span><span>{customCostingStateLabels[line.state]}</span>
      {line.latestDecision?.action === "changes_requested" && line.latestDecision.note ? <p>{line.latestDecision.note}</p> : null}
    </li>)}</ul> : null}
    {assignedDesigner?.id === auth.user?.id && auth.user?.role === "designer" ? <Link className="button button--secondary" to={`/designer/custom-costing/${encodeURIComponent(workspace.estimateId)}`}>Open custom item costing</Link> : null}
    {!compact && workspace.requests.length ? <details className="ui-expansion-panel custom-costing__requests"><summary className="ui-expansion-trigger">Costing requests ({workspace.requests.length})</summary>
      <ul>{workspace.requests.map(request => <li key={request.id}>
        <span>{request.designer.name} · {request.status}{request.closureReason === "reassigned" ? " · Reassigned" : ""}</span>
        {request.note ? <p>{request.note}</p> : null}
        {request.canCancel && canManage ? <Button variant="secondary" disabled={disabled || command.blocked}
          aria-label={`Cancel costing request to ${request.designer.name}`} onClick={() => command.mutate({ kind: "cancel", estimateId: workspace.estimateId, requestId: request.id,
            input: { expectedVersion: request.version, idempotencyKey: crypto.randomUUID() } })}>Cancel request</Button> : null}
      </li>)}</ul>
    </details> : null}
    {canManage && workspace.canRequestDesigner && assignedDesigner ? <Button variant="secondary" aria-expanded={pickerOpen} disabled={disabled || command.blocked}
      onClick={() => setReplacementFor(pickerOpen ? null : assignedDesigner.id)}>{pickerOpen ? "Close Designer selection" : "Request another costing Designer"}</Button> : null}
    {!canManage ? <p>You do not have permission to request a costing Designer.</p> : null}
    {command.isError ? <div role="alert"><p>{command.error instanceof Error ? command.error.message : "The costing request could not be confirmed."}</p>
      {command.unconfirmed ? <><p>The response is uncertain. Retry the same request before making another change.</p><Button variant="secondary" disabled={command.isPending} onClick={command.retry}>Retry same request</Button></>
        : command.conflict ? <Button variant="secondary" onClick={() => void retry()}>Refresh costing requests</Button> : null}</div> : null}
    {command.isSuccess ? <p role="status">Costing request updated.</p> : null}
    {pickerOpen ? <div className="custom-costing__picker designer-suggestions"
      onFocusCapture={event => { focusedCandidate.current = event.target; }}
      onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) focusedCandidate.current = null; }}>
      <p>Suggested by projects handling, project language, then saved location. Every active Designer remains available for review.</p>
      {!compact ? <p>The first Designer to accept will handle Custom item costing. Other pending costing requests will close automatically.</p> : null}
      {data ? <><p>Project language: {costingLanguageLabel(data.projectPreferredLanguage)} · Location: {data.projectLocation || data.projectCity || "Not provided"}</p>
        {compact && data.pendingRequests.length ? <div className="designer-suggestions__pending"><details className="ui-expansion-panel">
          <summary className="ui-expansion-trigger">{data.pendingRequests.length} pending assignment {data.pendingRequests.length === 1 ? "request" : "requests"}</summary>
          <ul aria-label="Pending Designer requests">{data.pendingRequests.map(request => <li key={request.id}><span>{request.designer.name}</span>
            {request.canCancel ? <Button type="button" variant="secondary" disabled={busy} aria-label={`Cancel assignment request to ${request.designer.name}`}
              onClick={() => command.mutate({ kind: "cancel", estimateId: workspace.estimateId, requestId: request.id,
                input: { expectedVersion: request.version, idempotencyKey: crypto.randomUUID() } })}>Cancel request</Button> : null}</li>)}</ul>
        </details></div> : null}
        {data.blockedReason ? <p role="status">{data.blockedReason}</p> : null}</> : null}
      <DesignerSuggestionSearch id={`costing-designer-search-${workspace.estimateId}`} value={searchInput} onChange={setSearchInput}
        onSearch={() => { setSearch(searchInput.trim()); setOffset(0); }} disabled={disabled || command.blocked} inputDisabled={disabled || command.blocked} />
      {suggestions.isPending && !disabled ? <p role="status">Loading active Designers…</p> : null}
      {suggestions.isError ? <div role="alert"><p>{costingDenied(suggestions.error) ? "Your current access does not allow requesting a Designer." : "Active Designers could not be loaded. Refresh before sending a request."}</p>
        <Button variant="secondary" disabled={disabled || suggestions.isFetching} onClick={() => void suggestions.refetch()}>Retry Designers</Button></div> : null}
      {staleSuggestions ? <div role="alert"><p>Designer availability changed. Refresh before sending a request.</p><Button variant="secondary" disabled={disabled || suggestions.isFetching} onClick={() => void retry()}>Refresh Designers</Button></div> : null}
      {data ? <>
        {!data.items.length ? <p>No active Designers match this search.</p> : null}
        <DesignerSuggestionList items={data.items} renderActions={designer => {
          const pending = pendingByDesigner.get(designer.id);
          return pending ? <><p className="designer-suggestion__state">Request sent</p>
            {pending.canCancel ? <Button type="button" variant="secondary" disabled={busy} aria-label={`Cancel assignment request to ${designer.name}`}
              onClick={() => command.mutate({ kind: "cancel", estimateId: workspace.estimateId, requestId: pending.id,
                input: { expectedVersion: pending.version, idempotencyKey: crypto.randomUUID() } })}>Cancel request</Button> : null}
          </> : <Button type="button" disabled={busy || !data.canRequest || !data.sourceRevision || !designer.eligible}
            aria-label={`Send assignment request to ${designer.name}`} onClick={() => command.mutate({ kind: "request", estimateId: workspace.estimateId,
              input: { designerId: designer.id, expectedSourceRevision: data.sourceRevision, expectedAssignmentVersion: data.assignmentVersion, idempotencyKey: crypto.randomUUID() } })}>Send assignment request</Button>;
        }} />
        <DesignerSuggestionPagination pagination={data.pagination} offset={offset} pageSize={customCostingPageSize} disabled={busy} onOffsetChange={setOffset} />
      </> : null}
    </div> : null}
  </>;
}
