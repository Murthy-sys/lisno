import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import {
  isExecutionChoiceView,
  type ExecutionChoiceCommand,
  type ExecutionChoiceOption,
  type ExecutionChoiceOptionId,
  type ExecutionChoicePhase,
  type ExecutionChoiceSelection
} from "../../../../shared/projects/executionChoice";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { Radio } from "../../components/ui/Field";
import { saveProjectExecutionChoice, type DesignWorkflowView } from "./projectWorkflowApi";
import { workflowStageStatus } from "./projectWorkflowSelectors";
import { useRefreshDesignWorkflow } from "./useRefreshDesignWorkflow";
import { designWorkflowQueryKey } from "./useDesignWorkflowQuery";
import { projectReadDenied } from "../projects/projectReadQueries";
import "./projectExecutionChoice.css";

interface Props {
  workflow: DesignWorkflowView;
  designerPresentation?: boolean;
  refreshing?: boolean;
  refreshError?: boolean;AA
  onRefresh: () => Promise<DesignWorkflowView | null>;
}

const savedDate = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
const unavailable = "Execution choice is unavailable. Refresh the project to load the current options.";

const phaseIconPaths: Record<ExecutionChoicePhase["id"], string> = {
  layout_2d: "M3 3h18v18H3zM3 16l5-5 4 4 3-3 6 6",
  layout_3d: "M12 3l9 5v8l-9 5-9-5V8zM3 8l9 5 9-5m-9 5v8",
  selections: "m12 3 9 5-9 5-9-5zm-9 9 9 5 9-5M3 16l9 5 9-5",
  renders: "M3 3h18v18H3zM3 16l5-5 4 4 3-3 6 6",
  production: "M3 21V4h4v10l6-4v4l7-4v11z"
};

function Sequence({ phases, label, tiles = false }: { phases: readonly ExecutionChoicePhase[]; label: string; tiles?: boolean }) {
  return <ol className={tiles ? "execution-choice__sequence designer-workflow-card__sequence" : "execution-choice__sequence"} aria-label={label}>
    {phases.map((phase, index) => <li key={phase.id}>
      {tiles && index > 0 ? <span className="designer-workflow-card__arrow" aria-hidden="true">→</span> : null}
      <span className={tiles ? "designer-workflow-card__phase" : undefined}>{tiles ? <svg aria-hidden="true" viewBox="0 0 24 24"><path d={phaseIconPaths[phase.id]} /></svg> : null}{phase.label}</span>
    </li>)}
  </ol>;
}

/** Remount drafts and pending commands when the project or authenticated session changes. */
export function ProjectExecutionChoice(props: Props) {
  const { user, authorization, reviewSession } = useAuth();
  const queryClient = useQueryClient();
  const permitted = user?.role === "client" && hasFrontendPermission(authorization, "projects.design_workflow.act");
  const suppressWorkflow = async () => {
    const queryKey = designWorkflowQueryKey(props.workflow.projectId, user?.id ?? null, user?.role ?? null, reviewSession?.id);
    // Cancel older reads before clearing their snapshot so an in-flight response cannot restore it.
    await queryClient.cancelQueries({ queryKey, exact: true });
    queryClient.setQueryData<DesignWorkflowView | null>(queryKey, null);
  };
  return <ExecutionChoiceContent key={`${props.workflow.projectId}:${user?.id}:${user?.role}:${reviewSession?.id ?? "none"}`} {...props} permitted={permitted} clientView={user?.role === "client"} onAccessDenied={suppressWorkflow} />;
}

function ExecutionChoiceContent({ workflow, designerPresentation, refreshing = false, refreshError = false, onRefresh, permitted, clientView, onAccessDenied }: Props & { permitted: boolean; clientView: boolean; onAccessDenied: () => Promise<void> }) {
  const displayPhases = (phases: readonly ExecutionChoicePhase[], savedDesignerView = false) =>
    clientView || savedDesignerView ? phases.filter(phase => phase.id !== "production") : phases;
  const id = useId();
  const refresh = useRefreshDesignWorkflow();
  const [accessUnverified, setAccessUnverified] = useState(false);
  const source = !accessUnverified && isExecutionChoiceView(workflow.executionChoice) ? workflow.executionChoice : null;
  const [draft, setDraft] = useState<ExecutionChoiceOptionId | null>(null);
  const [confirmation, setConfirmation] = useState<{ option: ExecutionChoiceOption; version: number } | null>(null);
  const [uncertain, setUncertain] = useState<ExecutionChoiceCommand | null>(null);
  const [acknowledged, setAcknowledged] = useState<ExecutionChoiceCommand | null>(null);
  const [canonicalSelection, setCanonicalSelection] = useState<ExecutionChoiceSelection | null>(null);
  const [error, setError] = useState("");
  const [needsReview, setNeedsReview] = useState(false);
  const [checking, setChecking] = useState(false);
  const submissionLock = useRef(false);
  const mounted = useRef(true);
  const saveButton = useRef<HTMLButtonElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const section = useRef<HTMLElement>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const mutation = useMutation({ mutationFn: (command: ExecutionChoiceCommand) => saveProjectExecutionChoice(workflow.projectId, command), retry: false });
  const selection = accessUnverified ? null : source?.selection ?? canonicalSelection;
  const busy = mutation.isPending || checking;
  const eligible = permitted && source?.status === "available" && source.canSelect && Boolean(source.keyCollectionStageId);
  const kickoffCompleted = workflow.projectStages?.some(stage => stage.type === "client_kickoff" && workflowStageStatus(stage) === "completed");
  const blocked = busy || refreshing || refreshError || Boolean(uncertain || acknowledged || selection) || needsReview || !eligible;
  const staleConfirmation = Boolean(confirmation && confirmation.version !== source?.version);

  const readCurrent = async () => {
    setChecking(true);
    try {
      const current = await onRefresh();
      if (!mounted.current) return null;
      if (current?.projectId !== workflow.projectId || !isExecutionChoiceView(current.executionChoice)) return null;
      setAccessUnverified(false);
      if (current.executionChoice.selection) {
        setCanonicalSelection(current.executionChoice.selection);
        setUncertain(null);
        setConfirmation(null);
      }
      return current.executionChoice;
    } catch {
      return null;
    } finally {
      if (mounted.current) setChecking(false);
    }
  };

  const submit = async () => {
    if (submissionLock.current || busy || selection || acknowledged) return;
    if (!uncertain && (blocked || staleConfirmation || !confirmation || !source?.keyCollectionStageId)) return;
    const command: ExecutionChoiceCommand = uncertain ?? {
      action: "execution_path_select", expectedVersion: confirmation!.version, stageId: source!.keyCollectionStageId!,
      idempotencyKey: crypto.randomUUID(),
      data: { optionId: confirmation!.option.id, definitionVersion: confirmation!.option.definitionVersion, acknowledgedIrreversible: true }
    };
    submissionLock.current = true;
    setError("");
    try {
      await mutation.mutateAsync(command);
      if (!mounted.current) return;
      setAcknowledged(command);
      setUncertain(null);
      setConfirmation(null);
      // The response confirms the write but has no saved timestamp. Keep it locked until a canonical read supplies the details.
      await refresh().catch(() => undefined);
      const current = await readCurrent();
      if (mounted.current && !current?.selection) setError("Your choice was saved permanently. Refresh to load the saved details.");
    } catch (cause) {
      if (!mounted.current) return;
      setConfirmation(null);
      const resultUncertain = !(cause instanceof ApiError) || cause.status >= 500 || cause.status === 408;
      if (resultUncertain) {
        setUncertain(command);
        setError("The save result could not be confirmed. Retry the same choice or refresh to check its status before making another selection.");
      } else {
        setUncertain(null);
        setNeedsReview(true);
        setError(cause.status === 409 ? "The project changed. Review the current choice before continuing." : cause.message);
        if (projectReadDenied(cause)) {
          setAccessUnverified(true);
          setDraft(null);
          setAcknowledged(null);
          setCanonicalSelection(null);
          await onAccessDenied();
        }
        const current = await readCurrent();
        if (mounted.current && current) setNeedsReview(false);
      }
    } finally {
      submissionLock.current = false;
    }
  };

  const retryRead = async () => {
    if (busy) return;
    const current = await readCurrent();
    if (!mounted.current) return;
    if (current) {
      setNeedsReview(false);
      if (current.selection) setError("");
      else if (!uncertain && !acknowledged) setError("");
    } else setError("The current choice could not be loaded. Refresh before continuing.");
  };

  return <section className={designerPresentation ? "execution-choice designer-workflow-card" : "execution-choice"} aria-labelledby={`${id}-title`} ref={section} tabIndex={-1}>
    {designerPresentation ? <header className="designer-workflow-card__heading">
      <span className="designer-workflow-card__icon"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/></svg></span>
      <div><h3 id={`${id}-title`}>Execution choice</h3><p>The project execution flow selected for this client.</p></div>
      {selection ? <p role="status" className="designer-workflow-card__saved-badge"><svg aria-hidden="true" viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/></svg>Saved permanently</p> : null}
    </header> : <h3 id={`${id}-title`}>Execution choice</h3>}
    {selection ? <div className="execution-choice__saved">
      {designerPresentation ? null : <p role="status"><strong>{selection.optionLabel}</strong> · Saved permanently</p>}
      <Sequence phases={displayPhases(selection.phases, designerPresentation)} label="Planned sequence" tiles={designerPresentation} />
      <p className="execution-choice__note">Saved <time dateTime={selection.selectedAt}>{savedDate.format(Date.parse(selection.selectedAt))}</time> (Asia/Kolkata). This choice cannot be changed or revoked.</p>
    </div> : acknowledged ? <p role="status">Your execution choice is saved permanently. Loading the saved details.</p>
      : !source ? <p role="status">{unavailable}</p>
        : source.status === "waiting_for_estimate_approval" ? <p role="status">Available after the initial estimate is approved.</p>
          : source.status === "unavailable" ? <p role="status">{source.blockingReason || unavailable}</p>
            : !eligible ? <p role="status">{source.blockingReason || "Awaiting the Client’s execution choice."}</p>
              : <>
                <fieldset className="execution-choice__options" disabled={blocked}>
                  <legend>{kickoffCompleted ? "Choose an execution option" : "Choose an execution option before Client kickoff"}</legend>
                  {source.options.map(option => <label key={option.id} className="execution-choice__option">
                    <Radio name={`${id}-option`} aria-label={option.label} aria-describedby={`${id}-${option.id}-sequence`} checked={draft === option.id} onChange={() => { setDraft(option.id); setError(""); }} />
                    <span className="execution-choice__option-copy"><strong>{option.label}</strong><span id={`${id}-${option.id}-sequence`}>{displayPhases(option.phases).map(phase => phase.label).join(" → ")}</span></span>
                  </label>)}
                </fieldset>
                <p className="execution-choice__note">Once saved, this choice cannot be changed or revoked.</p>
                <Button ref={saveButton} disabled={blocked || draft === null} onClick={() => {
                  const option = source.options.find(candidate => candidate.id === draft);
                  if (!blocked && option) { setError(""); setConfirmation({ option, version: source.version }); }
                }}>Save execution choice</Button>
              </>}
    {refreshError && source && !selection && !acknowledged ? <p role="alert">The latest workflow could not be loaded. Refresh before saving a choice.</p> : null}
    {error ? <p role="alert">{error}</p> : null}
    {(uncertain || acknowledged && !selection || needsReview || !source || refreshError) ? <div className="execution-choice__actions">
      {uncertain && !selection ? <Button busy={mutation.isPending} busyLabel="Saving…" disabled={checking || !permitted} onClick={() => void submit()}>Retry saved choice</Button> : null}
      <Button variant="secondary" busy={checking} busyLabel="Refreshing…" disabled={mutation.isPending || refreshing} onClick={() => void retryRead()}>Refresh choice</Button>
    </div> : null}
    {confirmation && !selection && !acknowledged ? <Dialog title="Save execution choice" eyebrow="Project workflow" description="Once saved, this choice cannot be changed or revoked." showCloseButton={false}
      busy={mutation.isPending} onClose={() => { if (!submissionLock.current) setConfirmation(null); }} initialFocusRef={backButton} returnFocusRef={saveButton} fallbackFocusRef={section}>
      <div className="execution-choice__confirmation">
        <strong>{confirmation.option.label}</strong><Sequence phases={displayPhases(confirmation.option.phases)} label="Chosen sequence" />
        {staleConfirmation ? <p role="alert">The workflow changed while this confirmation was open. Go back and review the current choice.</p> : null}
        <div className="execution-choice__actions"><Button variant="secondary" ref={backButton} disabled={mutation.isPending} onClick={() => setConfirmation(null)}>Go back</Button>
          <Button busy={mutation.isPending} busyLabel="Saving…" disabled={blocked || staleConfirmation} onClick={() => void submit()}>Save permanently</Button></div>
      </div>
    </Dialog> : null}
  </section>;
}
