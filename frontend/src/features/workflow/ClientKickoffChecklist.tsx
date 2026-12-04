import { useMutation } from "@tanstack/react-query";
import { useRef, useState, type FormEvent } from "react";
import { CLIENT_KICKOFF_STATEMENTS } from "../../../../shared/projects/clientKickoffFields";
import { ApiError } from "../../api/client";
import { Button } from "../../components/ui/Button";
import { Checkbox } from "../../components/ui/Field";
import { ClientKickoffChecklistFields, checklistFieldErrors, type ClientKickoffAnswers } from "./ClientKickoffChecklistFields";
import { performDesignWorkflowAction, type ClientKickoffChecklistView } from "./projectWorkflowApi";
import { useRefreshDesignWorkflow } from "./useRefreshDesignWorkflow";

const timestamp = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

function ChecklistTime({ value }: { value: string | null }) {
  return value && Number.isFinite(Date.parse(value))
    ? <time dateTime={value}>{timestamp.format(Date.parse(value))} IST</time>
    : <>Pending</>;
}

export function ClientKickoffChecklist({ checklist, projectId, stageId, version, disabledReason, refreshing, refreshError }: {
  checklist: ClientKickoffChecklistView;
  projectId: string;
  stageId: string;
  version: number;
  disabledReason?: string;
  refreshing?: boolean;
  refreshError?: boolean;
}) {
  const [draft, setDraft] = useState<{ version: number; answers: ClientKickoffAnswers }>();
  const [confirmed, setConfirmed] = useState(false);
  const [validate, setValidate] = useState(false);
  const [message, setMessage] = useState("");
  const inFlight = useRef(false);
  const lastCommand = useRef<{ signature: string; key: string } | undefined>(undefined);
  const refresh = useRefreshDesignWorkflow();
  const stale = Boolean(checklist.canEdit && draft !== undefined && draft.version !== checklist.version);
  const answers = (checklist.canEdit ? draft?.answers : undefined) ?? checklist.answers ?? {};
  const errors = validate ? checklistFieldErrors(answers) : {};
  const mutation = useMutation({
    mutationFn: ({ acknowledge, key }: { acknowledge: boolean; key: string }) => performDesignWorkflowAction({
      projectId, stageId, expectedVersion: version, action: "client_kickoff_checklist_save",
      data: { answers, acknowledge }, idempotencyKey: key
    }),
    onSuccess: async (_, variables) => {
      await refresh();
      setDraft(undefined);
      setConfirmed(false);
      setValidate(false);
      setMessage(variables.acknowledge ? "Checklist signed. Awaiting Client acknowledgement." : "Checklist draft saved.");
    },
    onError: async error => {
      if (error instanceof ApiError && error.status === 409) await refresh();
    },
    onSettled: () => { inFlight.current = false; }
  });
  const disabled = mutation.isPending || stale || refreshing || refreshError || Boolean(disabledReason);
  function save(acknowledge: boolean) {
    if (disabled || inFlight.current || !checklist.canEdit || (acknowledge && !confirmed)) return;
    setMessage("");
    setValidate(acknowledge);
    if (acknowledge && Object.keys(checklistFieldErrors(answers)).length) return;
    const signature = JSON.stringify([version, answers, acknowledge]);
    if (lastCommand.current?.signature !== signature) lastCommand.current = { signature, key: crypto.randomUUID() };
    inFlight.current = true;
    mutation.mutate({ acknowledge, key: lastCommand.current.key });
  }

  const { header } = checklist;
  if (!header) return null;
  const submit = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); save(true); };
  return <details className="ui-expansion-panel client-kickoff-checklist">
    <summary className="ui-expansion-trigger">Client Kick off checklist</summary>
    <form noValidate onSubmit={submit} className="client-kickoff-checklist__form">
      <dl className="client-kickoff-checklist__facts">
        <div><dt>Project ID</dt><dd>{header.projectId}</dd></div>
        <div><dt>Client</dt><dd>{header.clientName ?? "Unavailable"}</dd></div>
        <div><dt>Designer</dt><dd>{header.designer ?? "Unavailable"}</dd></div>
        <div><dt>Handoff signed</dt><dd><ChecklistTime value={header.handoffSignedAt} /></dd></div>
        <div><dt>Kick off</dt><dd><ChecklistTime value={header.kickoffAt} /></dd></div>
      </dl>
      {checklist.designerSignedAt ? <p>Designer signed <ChecklistTime value={checklist.designerSignedAt} /></p> : null}
      {checklist.clientAcknowledgedAt ? <p>Client acknowledged <ChecklistTime value={checklist.clientAcknowledgedAt} /></p> : null}
      <div className="client-kickoff-checklist__scroll" role="region" aria-label="Client Kick off checklist fields" tabIndex={0}>
        <ClientKickoffChecklistFields answers={answers} disabled={disabled} errors={errors} onChange={checklist.canEdit ? (key, value) => {
          setMessage("");
          setConfirmed(false);
          const next = { ...answers };
          if (value === "" || Array.isArray(value) && !value.length) delete next[key]; else next[key] = value;
          setDraft({ version: draft?.version ?? checklist.version, answers: next });
        } : undefined} />
      </div>
      {stale ? <div role="alert"><p>The checklist changed. Load the latest version to continue.</p>
        <Button size="compact" variant="secondary" onClick={() => { setDraft(undefined); setConfirmed(false); setValidate(false); mutation.reset(); }}>Load latest version</Button>
      </div> : null}
      {checklist.canEdit ? <>
        <label className="client-kickoff-checklist__confirm"><Checkbox checked={confirmed} disabled={disabled} onChange={event => setConfirmed(event.target.checked)} />{CLIENT_KICKOFF_STATEMENTS.designer}</label>
        {Object.keys(errors).length ? <p role="alert">Complete the highlighted fields before signing.</p> : null}
        {disabledReason ? <p>{disabledReason}</p> : null}
        <div className="client-kickoff-checklist__actions">
          <Button variant="secondary" disabled={disabled || !draft} onClick={() => save(false)}>Save checklist draft</Button>
          <Button type="submit" disabled={disabled || !confirmed} busy={mutation.isPending && mutation.variables?.acknowledge}>Sign checklist</Button>
        </div>
      </> : null}
      {message ? <p role="status">{message}</p> : null}
      {mutation.isError ? <p role="alert">{mutation.error instanceof ApiError && mutation.error.status < 500 ? mutation.error.message : "The checklist could not be saved. Try again."}</p> : null}
    </form>
  </details>;
}
