import { LifecycleDraftGuard, useLifecycleNavigation, useLifecycleDraftReset } from "../procurement/ProcurementMainLineContext";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../../auth/AuthProvider";
import { Button } from "../../components/ui/Button";
import { InspectionForm } from "../procurement/lifecycle/InspectionsPanel";
import { ReadState, useLifecycleQuery, type LifecyclePanelProps } from "../procurement/lifecycle/LifecycleShared";
import { lifecycleApi, type LifecycleSummary, type ProcurementInspectionPage } from "../procurement/lifecycle/lifecycleApi";
import "../procurement/lifecycle/lifecycle.css";

export function PMScheduledInspection(props: { projectId: string }) {
  return <LifecycleDraftGuard><ScheduledInspectionWorkspace {...props} /></LifecycleDraftGuard>;
}
function ScheduledInspectionWorkspace({ projectId }: { projectId: string }) {
  const navigate = useLifecycleNavigation();
  const resetVersion = useLifecycleDraftReset();
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const requestedTask = params.get("inspectionTask");
  const scopeId = params.get("inspectionScope") ?? undefined;
  const scheduleId = params.get("inspectionSchedule") ?? undefined;
  const props = { scopeId, scheduleId, projectId, actorId: user?.id ?? "", audience: "pm" as const };
  const api = lifecycleApi(projectId, "pm", scopeId);
  const summary = useLifecycleQuery(props, "summary", api.summary);
  const inspections = useLifecycleQuery(props, "inspections", () => api.inspections());
  return <section className="lc-panel" aria-label="Scheduled inspection"><h3>Scheduled inspection</h3>
    {summary.data?.source.itemScopes?.length ? <label>Main Line inspection<select value={scopeId ?? ""} onChange={event => { const id = event.target.value; navigate(() => setParams(previous => { const next = new URLSearchParams(previous); next.delete("inspectionTask"); next.delete("inspectionSchedule"); if (id) next.set("inspectionScope", id); else next.delete("inspectionScope"); return next; })); }}>
      <option value="">Legacy project schedule</option>{summary.data.source.itemScopes.map(scope => <option key={scope.id} value={scope.id}>{scope.itemName} · {scope.roomName}</option>)}
    </select></label> : null}
    <ReadState query={summary}>{(current, summaryStale) => <ReadState query={inspections}>{(data, stale) => {
      const scope = scopeId ? current.source.itemScopes?.find(item => item.id === scopeId) : null;
      if (scopeId && (!scope || (scheduleId && data.schedule?.id !== scheduleId))) return <p role="alert">This Main Line inspection is unavailable. Return to your current inspection task list.</p>;
      const scopedSummary = scope ? { ...current, source: { ...current.source, items: current.source.items.filter(item => item.scopeId === scope.id) } } : current;
      return <><p>{scope ? `${scope.itemName} · ${scope.roomName}` : "Legacy project inspection schedule"}</p><ScheduledInspectionRecord key={`${scopeId ?? "project"}:${scheduleId ?? "legacy"}:${resetVersion}`} {...props} data={data} summary={scopedSummary} requestedTask={requestedTask} disabled={summaryStale || stale} onClose={() => setParams(previous => { const next = new URLSearchParams(previous); next.delete("inspectionTask"); return next; }, { replace: true })} /></>;
    }}</ReadState>}</ReadState>
  </section>;
}

function ScheduledInspectionRecord({ data, summary, requestedTask, onClose, ...props }: LifecyclePanelProps & { data: ProcurementInspectionPage; summary: LifecycleSummary; requestedTask: string | null; onClose: () => void }) {
  const [formVersion, setFormVersion] = useState(0);
  const resetForm = () => { setFormVersion(value => value + 1); onClose(); };
  const task = data.schedule?.nextTask;
  const matches = !requestedTask || requestedTask === task?.id;
  const canRecord = matches && Boolean(task) && data.allowedActions.includes("record_scheduled");
  let blocked = "Inspection recording is not currently available for this account. Refresh the project to review current access.";
  if (!data.schedule) blocked = "No inspection schedule has been configured. Ask Procurement to set the inspection interval and Project Manager.";
  else if (data.schedule.state === "completed") blocked = "Inspections are complete for this project.";
  else if (data.schedule.state === "reassignment_required") blocked = "The inspection owner needs reassignment. Ask Procurement to assign the current Project Manager.";
  else if (data.schedule.ownerId !== props.actorId) blocked = "This inspection is assigned to another person. Ask Procurement to update the inspection owner if needed.";
  else if (data.schedule.state === "pending_issue") blocked = "The inspection schedule will start after a work order is issued.";
  else if (!summary.source.available || !summary.source.items.length) blocked = "The issued work items are unavailable. Refresh after the project source is updated.";
  else if (!task) blocked = "No current inspection task is available. Refresh the project to check the schedule.";
  return <>
    {task ? <p>Next inspection: <time dateTime={task.dueDate}>{task.dueDate}</time></p> : null}
    {!matches ? <><p role="status">This inspection task is no longer current.</p><Button onClick={onClose} disabled={props.disabled}>Open current inspection</Button></> : null}
    {canRecord ? <InspectionForm key={`${task!.id}:${formVersion}`} {...props} data={data} summary={summary} recurring embedded onClose={resetForm} /> :
      matches ? <p role="status">{blocked}</p> : null}
  </>;
}
