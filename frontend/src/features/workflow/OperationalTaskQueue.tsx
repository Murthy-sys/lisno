import { Link } from "react-router-dom";
import { projectStatusKeys } from "../project-status/projectStatusApi";
import { ProjectStatusButton } from "../project-status/ProjectStatusButton";
import { ProjectChatLink } from "../messages";
import { VendorWorkProgressPanel } from "./VendorWorkProgressPanel";
import { SiteCompletionPanel } from "./SiteCompletionPanel";
import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { ApiError } from "../../api/client";
import {
  ROLE_LABELS,
  WORKER_ROLES
} from "../../api/authorization-contract";
import type { ProjectWorkflowTask, Role } from "../../api/types";
import { Button } from "../../components/ui/Button";
import { ContextPanel } from "../../components/ui/ContextPanel";
import { Field, Input } from "../../components/ui/Field";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { Surface } from "../../components/ui/Surface";
import { adminProjectKeys } from "../admin/adminProjectsApi";
import { dashboardKeys } from "../admin/dashboard/superAdminDashboardApi";
import { projectFinanceKeys } from "../finance/projectFinanceApi";
import {
  getOperationalWorkflowTasks,
  projectWorkflowKeys,
  updateOperationalWorkflowTask
} from "./projectWorkflowApi";

const dateTime = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC"
});

const progressRoleSet = new Set<Role>([
  "procurement",
  "finance_head",
  "site_manager",
  ...WORKER_ROLES
]);

export function OperationalTaskQueue({ role, selectedProjectId, onDirty, onBusy }: { role: Role; selectedProjectId?: string; onDirty?: (dirty: boolean) => void; onBusy?: (busy: boolean) => void }) {
  const queryClient = useQueryClient();
  const [editingTask, setEditingTask] = useState<ProjectWorkflowTask>();
  const tasks = useQuery({
    queryKey: projectWorkflowKeys.operational,
    queryFn: getOperationalWorkflowTasks
  });
  const update = useMutation({
    mutationFn: ({ task, progress }: { task: ProjectWorkflowTask; progress: number }) =>
      updateOperationalWorkflowTask(task.id, task.version, progress),
    onSuccess: (updated) => {
      queryClient.setQueryData<ProjectWorkflowTask[]>(
        projectWorkflowKeys.operational,
        (current) => current?.map((task) => task.id === updated.id ? updated : task)
      );
      void Promise.all([
        queryClient.invalidateQueries({
          queryKey: projectWorkflowKeys.projectTasks(updated.projectId)
        }),
        queryClient.invalidateQueries({ queryKey: adminProjectKeys.all }),
        queryClient.invalidateQueries({ queryKey: projectStatusKeys.project(updated.projectId) }),
        queryClient.invalidateQueries({ queryKey: projectFinanceKeys.projects }),
        queryClient.invalidateQueries({
          queryKey: projectFinanceKeys.bucket(updated.projectId)
        }),
        queryClient.invalidateQueries({ queryKey: dashboardKeys.all }),
        queryClient.invalidateQueries({ queryKey: ["project-manager"] }),
    queryClient.invalidateQueries({ queryKey: ["execution"] }),
        queryClient.invalidateQueries({ queryKey: ["designer", "kpi"] })
      ]);
      setEditingTask(undefined);
    },
    onError: async (error, { task }) => {
      if (error instanceof ApiError && error.code === "WORKFLOW_TASK_STALE") {
        const refreshed = await tasks.refetch();
        setEditingTask(
          refreshed.data?.find((candidate) => candidate.id === task.id)
        );
      }
    }
  });

  useEffect(() => { onBusy?.(update.isPending); }, [update.isPending, onBusy]);
  useEffect(() => () => { onDirty?.(false); onBusy?.(false); }, [onDirty, onBusy]);
  const siteManagerView = role === "site_manager";
  const canUpdateOwnTasks = progressRoleSet.has(role);
  const denied = tasks.error instanceof ApiError && [401, 403, 404].includes(tasks.error.status);
  const allTasks = denied ? [] : (tasks.data ?? []).filter(task => !selectedProjectId || task.projectId === selectedProjectId);
  const coordinationTasks = siteManagerView
    ? allTasks.filter((task) => task.kind === "site_execution")
    : allTasks;
  const legacySiteTasks = siteManagerView ? coordinationTasks.filter(task => task.completionAuthority !== "vendor_client") : [];
  const inspectionTasks = siteManagerView ? allTasks.filter(task => task.kind === "scheduled_inspection") : [];
  const cardTasks = siteManagerView ? [...legacySiteTasks, ...inspectionTasks] : coordinationTasks;
  const vendorSiteTasks = siteManagerView ? coordinationTasks.filter(task => task.completionAuthority === "vendor_client") : [];
  const tradeTasks = siteManagerView
    ? allTasks.filter((task) => task.kind === "trade_execution")
    : [];
  const openCount = (siteManagerView ? tradeTasks : allTasks)
    .filter((task) => task.status !== "completed").length;

  return (
    <Surface
      as="section"
      className="workflow-task-queue"
      aria-labelledby="workflow-task-queue-title"
    >
      <div className="section-heading">
        <div>
          {!selectedProjectId ? <p className="eyebrow">Approved design handoff</p> : null}
          <h2 id="workflow-task-queue-title">
            {selectedProjectId ? "Coordination tasks" : siteManagerView ? "Site execution overview" : "Your project tasks"}
          </h2>
        </div>
        {tasks.data && !siteManagerView ? (
          <span>
            {openCount}{" "}
            {siteManagerView
              ? `open worker task${openCount === 1 ? "" : "s"}`
              : "open"}
          </span>
        ) : null}
      </div>

      {tasks.isPending ? <p role="status">Loading approved project tasks…</p> : null}
      {tasks.isError ? (
        <p role="alert">
          We couldn't load project tasks.{" "}
          <button
            type="button"
            className="secondary-button"
            onClick={() => void tasks.refetch()}
          >
            Try again
          </button>
        </p>
      ) : null}
      {tasks.data && allTasks.length === 0 && !denied ? (
        <p className="inline-empty">
          Tasks will appear here after the Client approves a design plan.
        </p>
      ) : null}

      {cardTasks.length ? (
        <TaskSection
          title={siteManagerView ? "Your coordination tasks" : undefined}
          tasks={cardTasks}
          canUpdate={canUpdateOwnTasks}
          showProjectActions={!selectedProjectId}
          onUpdate={(task) => {
            update.reset();
            setEditingTask(task);
          }}
        />
      ) : null}

      {siteManagerView && !selectedProjectId ? groupByProject(vendorSiteTasks).map(({ projectId, projectName }) => <div key={`site-${projectId}`}>
        <ProjectStatusButton projectId={projectId} projectName={projectName} />
        <SiteCompletionPanel projectId={projectId} projectName={projectName} />
        <VendorWorkProgressPanel projectId={projectId} projectName={projectName} />
      </div>) : null}

      {editingTask && !denied ? (
        <ProgressUpdateDialog
          key={`${editingTask.id}:${editingTask.version}`}
          task={editingTask}
          onDirty={onDirty}
          busy={update.isPending}
          error={update.isError ? updateErrorMessage(update.error) : ""}
          onClose={() => {
            if (!update.isPending) setEditingTask(undefined);
          }}
          onSubmit={(progress) => update.mutate({ task: editingTask, progress })}
        />
      ) : null}
    </Surface>
  );
}

function TaskSection({
  title,
  tasks,
  canUpdate,
  onUpdate,
  showProjectActions = true
}: {
  title?: string;
  tasks: ProjectWorkflowTask[];
  canUpdate: boolean;
  onUpdate: (task: ProjectWorkflowTask) => void;
  showProjectActions?: boolean;
}) {
  const content = (
    <>
    {showProjectActions ? <div className="workflow-task-project-actions" aria-label="Project actions">{groupByProject(tasks).map(({projectId,projectName}) => <div className="workflow-task-project-actions__row" key={projectId}>
      <strong>{projectName}</strong>
      <ProjectChatLink projectId={projectId}>Messages</ProjectChatLink>
      <ProjectStatusButton projectId={projectId} projectName={projectName} />
    </div>)}</div> : null}
    <div className="workflow-task-grid">
      {tasks.map((task) => (
        <WorkflowTaskCard
          task={task}
          canUpdate={canUpdate}
          key={task.id}
          onUpdate={() => onUpdate(task)}
        />
      ))}
    </div>
    </>
  );

  if (!title) return content;
  return (
    <section className="workflow-task-section" aria-labelledby="site-coordination-title">
      <div className="workflow-task-section__heading">
        <h3 id="site-coordination-title">{title}</h3>
        <span>{tasks.length}</span>
      </div>
      {content}
    </section>
  );
}

function WorkflowTaskCard({
  task,
  canUpdate,
  onUpdate
}: {
  task: ProjectWorkflowTask;
  canUpdate: boolean;
  onUpdate: () => void;
}) {
  return (
    <article
      className="project-card workflow-task-card"
      aria-label={`${task.title} task`}
    >
      <div className="project-card__heading workflow-task-card__heading">
        <div>
          <p className="eyebrow">{task.projectName}</p>
          <h3>{task.title}</h3>
        </div>
        <StatusBadge
          tone={task.status === "completed" ? "success" : task.status === "in_progress" ? "warning" : "info"}
          label={task.status.replaceAll("_", " ")}
        />
      </div>
      <p>{task.description}</p>
      {task.kind !== "scheduled_inspection" ? <div className="workflow-task-card__progress">
        <div>
          <strong>{task.progress}% complete</strong>
          <span>Version {task.version}</span>
        </div>
        <ProgressBar
          value={task.progress}
          label={`${task.title}: ${task.progress}% complete`}
        />
      </div>
      : null}
      <dl>
        <div><dt>Queue</dt><dd>{ROLE_LABELS[task.assigneeRole]}</dd></div>
        {task.kind === "trade_execution" ? (
          <div>
            <dt>Worker</dt>
            <dd>
              {task.assignedWorker
                ? `${task.assignedWorker.name}${task.assignedWorker.active ? "" : " (inactive)"}`
                : "Unassigned"}
            </dd>
          </div>
        ) : null}
        {task.roomName ? <div><dt>Room</dt><dd>{task.roomName}</dd></div> : null}
        <div><dt>Opened</dt><dd>{dateTime.format(new Date(task.openedAt))}</dd></div>
        <div><dt>Updated</dt><dd>{dateTime.format(new Date(task.updatedAt))}</dd></div>
      </dl>
      {task.kind === "scheduled_inspection" ? <><p>Next inspection: {task.inspection?.dueDate ?? "Date unavailable"}</p><Link to={`/projects/${encodeURIComponent(task.projectId)}/execution?tab=quality&inspectionTask=${encodeURIComponent(task.id)}${task.inspection?.scopeId ? `&inspectionScope=${encodeURIComponent(task.inspection.scopeId)}` : ""}${task.inspection?.scheduleId ? `&inspectionSchedule=${encodeURIComponent(task.inspection.scheduleId)}` : ""}`}>Record inspection</Link></> : canUpdate ? (
        <Button
          variant="secondary"
          size="compact"
          className="workflow-task-card__update"
          aria-label={`Update progress for ${task.title}`}
          onClick={onUpdate}
        >
          Update progress
        </Button>
      ) : null}
    </article>
  );
}

function ProgressUpdateDialog({
  task,
  busy,
  error,
  onClose,
  onSubmit,
  onDirty
}: {
  task: ProjectWorkflowTask;
  busy: boolean;
  error: string;
  onClose: () => void;
  onSubmit: (progress: number) => void;
  onDirty?: (dirty: boolean) => void;
}) {
  const [progress, setProgress] = useState(String(task.progress));
  const [validation, setValidation] = useState("");

  useEffect(() => { onDirty?.(progress !== String(task.progress)); }, [progress, task.progress, onDirty]);
  useEffect(() => () => { onDirty?.(false); }, [onDirty]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const value = Number(progress);
    if (
      progress.trim() === "" ||
      !Number.isInteger(value) ||
      value < 0 ||
      value > 100
    ) {
      setValidation("Progress must be a whole number from 0 to 100.");
      return;
    }
    setValidation("");
    onSubmit(value);
  };

  return (
    <ContextPanel
      title={`Update ${task.title} progress`}
      eyebrow={ROLE_LABELS[task.assigneeRole]}
      description={`Current progress ${task.progress}%. Completing the task requires 100%.`}
      metadata={<span>{task.projectName} · Version {task.version}</span>}
      headerActions={<ProjectStatusButton projectId={task.projectId} projectName={task.projectName} presentation="chip" />}
      width="narrow"
      dirty={progress !== String(task.progress)}
      onClose={onClose}
      busy={busy}
      footer={({ requestClose }) => <div className="workflow-progress-form__actions">
        <Button variant="destructive-outline" disabled={busy} onClick={requestClose}>Cancel</Button>
        <Button type="submit" form={`workflow-progress-form-${task.id}`} busy={busy} busyLabel="Saving…">Save progress</Button>
      </div>}
    >
      <form id={`workflow-progress-form-${task.id}`} className="workflow-progress-form" noValidate onSubmit={submit}>
        <Field id={`workflow-progress-${task.id}`} label="Progress percentage" hint="Enter a whole number from 0 to 100.">
          {(props) => <Input {...props}
              type="number"
              min="0"
              max="100"
              step="1"
              value={progress}
              disabled={busy}
              onChange={(event) => {
                setProgress(event.target.value);
                setValidation("");
              }}
            />}
        </Field>
        {validation || error ? <p role="alert">{validation || error}</p> : null}
      </form>
    </ContextPanel>
  );
}

function groupByProject(tasks: ProjectWorkflowTask[]) {
  const groups = new Map<string, { projectName: string; tasks: ProjectWorkflowTask[] }>();
  for (const task of tasks) {
    const current = groups.get(task.projectId);
    if (current) current.tasks.push(task);
    else groups.set(task.projectId, { projectName: task.projectName, tasks: [task] });
  }
  return [...groups].map(([projectId, group]) => ({ projectId, ...group }));
}


function updateErrorMessage(error: Error) {
  if (error instanceof ApiError) return error.message;
  return "Progress could not be saved. Try again.";
}
