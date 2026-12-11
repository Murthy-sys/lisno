import { useEffect, useId, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { Button } from "../../components/ui/Button";
import { ContextPanel } from "../../components/ui/ContextPanel";
import { Dialog } from "../../components/ui/Dialog";
import { Surface } from "../../components/ui/Surface";
import { useUnsavedKnowledgeGuard } from "../ai-estimator-knowledge/useUnsavedKnowledgeGuard";
import { projectReadDenied } from "../projects/projectReadQueries";
import { SalesDesignHandoff } from "../workflow/SalesDesignHandoff";
import "./sales-handoff-tasks.css";

export const salesHandoffTaskKey = ["sales-handoff-tasks"] as const;
export interface SalesHandoffTask {
  estimateId: string;
  leadId: string;
  projectId: string | null;
  projectName: string;
  clientName: string;
  version: number;
  status: "not_started" | "draft" | "awaiting_designer" | "acknowledged";
  readOnly: boolean;
}
interface TaskPage { items: SalesHandoffTask[]; total: number; limit: number; offset: number }
const statusLabels: Record<SalesHandoffTask["status"], string> = {
  not_started: "Not started", draft: "Draft", awaiting_designer: "Awaiting Designer acknowledgement", acknowledged: "Acknowledged by Sales and Designer"
};
const taskIdentity = (task: SalesHandoffTask) => JSON.stringify([task.projectId, task.leadId, task.estimateId]);

export function SalesHandoffTasks() {
  const { user, authorization, reviewSession } = useAuth();
  if (user?.role !== "estimator_sales" || !hasFrontendPermission(authorization, "estimation.estimate.read")) return null;
  return <TaskList key={JSON.stringify([user.id, reviewSession?.id])} actorId={user.id} reviewId={reviewSession?.id} />;
}

function TaskList({ actorId, reviewId }: { actorId: string; reviewId?: string }) {
  const id = useId();
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<SalesHandoffTask | null>(null);
  const client = useQueryClient();
  const queryKey = [...salesHandoffTaskKey, actorId, reviewId, offset];
  const query = useQuery({
    queryKey, retry: false, refetchOnMount: "always",
    queryFn: async ({ signal }) => {
      try { return await apiClient.get<TaskPage>(`/sales-design-handoffs?limit=25&offset=${offset}`, { signal }); }
      catch (error) {
        if (!signal.aborted && projectReadDenied(error)) client.setQueryData(queryKey, null);
        throw error;
      }
    }
  });
  const denied = projectReadDenied(query.error);
  const page = denied ? null : query.data;
  useEffect(() => { if (denied) setSelected(null); }, [denied]);
  return <Surface as="section" className="sales-handoff-tasks" padding="compact" aria-labelledby={id}>
    <header className="sales-handoff-tasks__heading"><h2 id={id}>Sales to Design handoff</h2></header>
    {query.isPending ? <p role="status">Loading handoff tasks…</p> : null}
    {query.isError ? <div role="alert"><p>{denied ? "Handoff tasks are unavailable." : "Handoff tasks could not be refreshed. Refresh before opening a task."}</p>
      <Button variant="secondary" onClick={() => void query.refetch()}>Retry handoff tasks</Button></div> : null}
    {query.isFetching && !query.isPending ? <p role="status">Refreshing handoff tasks…</p> : null}
    {page ? <>
      {page.items.length ? <table className="sales-handoff-tasks__table" aria-label="Handover tasks">
        <thead><tr><th scope="col">Project</th><th scope="col">Client</th><th scope="col">Status</th><th scope="col">Action</th></tr></thead>
        <tbody>{page.items.map(task => <tr key={taskIdentity(task)}>
          <th scope="row"><span className="sales-handoff-tasks__mobile-label" aria-hidden="true">Project</span>
            <strong>{task.projectName}</strong>{!task.projectId ? <small>Awaiting project creation</small> : null}</th>
          <td className="sales-handoff-tasks__client"><span className="sales-handoff-tasks__mobile-label" aria-hidden="true">Client</span>{task.clientName}</td>
          <td><span className="sales-handoff-tasks__mobile-label" aria-hidden="true">Status</span>
            <span className={`sales-handoff-tasks__status sales-handoff-tasks__status--${task.status}`}>{statusLabels[task.status]}</span>
            {task.readOnly ? <small className="sales-handoff-tasks__read-only">Read only</small> : null}</td>
          <td className="sales-handoff-tasks__action"><Button variant="secondary" size="compact" disabled={query.isError || query.isFetching}
            aria-label={`Open handoff for ${task.projectName}, ${task.clientName}, estimate ${task.estimateId}`} onClick={() => setSelected(task)}>Open handoff</Button></td>
        </tr>)}</tbody>
      </table> : <p>No handoff tasks are assigned to you.</p>}
      <nav aria-label="Handoff task pages" className="sales-handoff-tasks__pages">
        <Button variant="secondary" size="compact" disabled={offset === 0 || query.isFetching} onClick={() => setOffset(Math.max(0, offset - 25))}>Previous handoff tasks</Button>
        <span>{page.total ? `${page.offset + 1}–${page.offset + page.items.length} of ${page.total}` : "0 tasks"}</span>
        <Button variant="secondary" size="compact" disabled={offset + page.limit >= page.total || query.isFetching} onClick={() => setOffset(offset + 25)}>Next handoff tasks</Button>
      </nav>
    </> : offset > 0 ? <Button variant="secondary" onClick={() => setOffset(0)}>Back to first handoff tasks</Button> : null}
    {selected && !denied ? <TaskPanel key={taskIdentity(selected)} task={selected} onClose={() => setSelected(null)} /> : null}
  </Surface>;
}

function TaskPanel({ task, onClose }: { task: SalesHandoffTask; onClose: () => void }) {
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const client = useQueryClient();
  const guard = useUnsavedKnowledgeGuard({ hasUnsavedChanges: dirty || busy, onSave: async () => false, onDiscard: () => !busy });
  return <>
    <ContextPanel className="sales-handoff-tasks-panel" title="Sales to Design handoff" eyebrow="Sales task" description={`${task.projectName} · ${task.clientName}`} width="wide"
      dirty={dirty} busy={busy} onClose={onClose}>
      <SalesDesignHandoff audience="sales" estimateId={task.estimateId} leadId={task.leadId} projectId={task.projectId} initiallyOpen
        onDirtyChange={setDirty} onBusyChange={setBusy} onSaved={() => void client.invalidateQueries({ queryKey: salesHandoffTaskKey })} />
    </ContextPanel>
    {guard.dialogOpen ? <Dialog title="Leave handoff?" description="Unsaved handoff changes will be lost." role="alertdialog" busy={busy} onClose={guard.stayHere}>
      <div className="modal__actions"><Button variant="secondary" onClick={guard.stayHere}>Keep editing handoff</Button>
        <Button variant="destructive" disabled={busy} onClick={guard.discardAndContinue}>Discard and leave</Button></div>
    </Dialog> : null}
  </>;
}
