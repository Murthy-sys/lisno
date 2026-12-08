import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../../auth/AuthProvider";
import { Button } from "../../components/ui/Button";
import { InspectionForm } from "../procurement/lifecycle/InspectionsPanel";
import { ReadState, useLifecycleQuery, type LifecyclePanelProps } from "../procurement/lifecycle/LifecycleShared";
import { lifecycleApi, type LifecycleSummary, type ProcurementInspectionPage } from "../procurement/lifecycle/lifecycleApi";
import "../procurement/lifecycle/lifecycle.css";

export function PMScheduledInspection({ projectId }: { projectId: string }) {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const requestedTask = params.get("inspectionTask");
  const props = { projectId, actorId: user?.id ?? "", audience: "pm" as const };
  const api = lifecycleApi(projectId, "pm");
  const summary = useLifecycleQuery(props, "summary", api.summary);
  const inspections = useLifecycleQuery(props, "inspections", () => api.inspections());
  return <section className="lc-panel" aria-label="Scheduled inspection"><h3>Scheduled inspection</h3>
    <ReadState query={summary}>{(current, summaryStale) => <ReadState query={inspections}>{(data, stale) => {
      return <ScheduledInspectionRecord {...props} data={data} summary={current} requestedTask={requestedTask} disabled={summaryStale || stale} onClose={() => setParams(previous => { const next = new URLSearchParams(previous); next.delete("inspectionTask"); return next; }, { replace: true })} />;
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
