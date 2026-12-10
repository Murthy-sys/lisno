import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { apiClient } from "../../api/client";
import type { ProjectWorkflowTask } from "../../api/types";
import { useAuth } from "../../auth/AuthProvider";
import { Button } from "../../components/ui/Button";
import { LifecycleDraftGuard } from "../procurement/ProcurementMainLineContext";
import { InspectionForm } from "../procurement/lifecycle/InspectionsPanel";
import { ReadState, useLifecycleQuery } from "../procurement/lifecycle/LifecycleShared";
import { lifecycleApi } from "../procurement/lifecycle/lifecycleApi";
import "../procurement/lifecycle/lifecycle.css";

export function AssignedInspectionPage() {
  const { projectId = "" } = useParams();
  const [params] = useSearchParams();
  const scopeId = params.get("inspectionScope");
  return <LifecycleDraftGuard><section className="lc-panel" aria-label="Assigned inspections"><h1>Assigned inspections</h1>
    {scopeId ? <AssignedInspection key={`${projectId}:${scopeId}`} projectId={projectId} scopeId={scopeId} /> : <InspectionTaskList projectId={projectId} />}
  </section></LifecycleDraftGuard>;
}
function InspectionTaskList({ projectId }: { projectId: string }) {
  const { user } = useAuth();
  const query = useQuery({ queryKey: ["procurement-lifecycle", user?.id, "inspector-tasks"], queryFn: () => apiClient.get<ProjectWorkflowTask[]>("/inspector/inspection-tasks"), enabled: Boolean(user?.id), retry: false });
  return <ReadState query={query}>{(tasks, stale) => {
    const items = tasks.filter(task => !projectId || task.projectId === projectId);
    return <>{stale ? <p role="status">Refreshing inspection tasks…</p> : null}{!items.length ? <p>No inspections are currently assigned to you for this project.</p> : <ul className="lc-history">{items.map(task => <li key={task.id}><strong>{task.title}</strong><span>{task.projectName} · Due {task.inspection?.dueDate ?? "Date unavailable"}</span>{task.inspection?.scopeId ? <Link to={`/projects/${encodeURIComponent(task.projectId)}/inspections?inspectionScope=${encodeURIComponent(task.inspection.scopeId)}&inspectionTask=${encodeURIComponent(task.id)}${task.inspection.scheduleId ? `&inspectionSchedule=${encodeURIComponent(task.inspection.scheduleId)}` : ""}`}>Open inspection</Link> : <span>This legacy inspection is available in the Project Manager workspace.</span>}</li>)}</ul>}</>;
  }}</ReadState>;
}
function AssignedInspection({ projectId, scopeId }: { projectId: string; scopeId: string }) {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [formVersion, setFormVersion] = useState(0);
  const taskId = params.get("inspectionTask");
  const scheduleId = params.get("inspectionSchedule");
  const props = { projectId, scopeId, actorId: user?.id ?? "", audience: "inspector" as const };
  const api = lifecycleApi(projectId, "inspector", scopeId);
  const summary = useLifecycleQuery(props, "summary", api.summary);
  const page = useLifecycleQuery(props, "inspections", api.inspections);
  return <ReadState query={summary}>{(current, summaryStale) => <ReadState query={page}>{(data, stale) => {
    const scope = current.source.itemScopes?.find(item => item.id === scopeId);
    if (!scope || current.source.itemScopes?.length !== 1 || current.source.items.some(item => item.scopeId !== scopeId) || (scheduleId && scheduleId !== data.schedule?.id)) return <p role="alert">This inspection context is unavailable. Return to your assigned inspections.</p>;
    const task = data.schedule?.nextTask;
    const matchesTask = !taskId || taskId === task?.id;
    const canRecord = matchesTask && task && data.schedule?.ownerId === user?.id && data.allowedActions.includes("record_scheduled");
    return <><h2>{scope.itemName}</h2><p>{scope.roomName}</p><p>{task ? `Next inspection: ${task.dueDate}` : data.schedule?.state === "completed" ? "Vendor completion has been verified. Inspection reminders have stopped." : "No current inspection task is available."}</p>
      {!matchesTask ? <><p role="status">This inspection task is no longer current.</p><Button disabled={summaryStale || stale} onClick={() => setParams(previous => { const next = new URLSearchParams(previous); next.delete("inspectionTask"); return next; }, { replace: true })}>Open current inspection</Button></> : null}
      {canRecord ? <InspectionForm key={`${task.id}:${formVersion}`} {...props} data={data} summary={current} recurring embedded disabled={summaryStale || stale} onClose={() => { setFormVersion(value => value + 1); setParams(previous => { const next = new URLSearchParams(previous); next.delete("inspectionTask"); return next; }, { replace: true }); }} /> : matchesTask && data.schedule?.state !== "completed" ? <p role="status">Inspection recording is unavailable. Ask Procurement to review the current assignment and schedule.</p> : null}
    </>;
  }}</ReadState>}</ReadState>;
}
