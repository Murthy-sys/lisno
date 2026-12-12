import { useState } from "react";
import type { PMWorkflowView } from "../../../../shared/projects/managerWorkflow";
import { Button } from "../../components/ui/Button";
import { useMainLineDraft } from "../procurement/ProcurementMainLineContext";
import { pmError } from "./projectManagerApi";
import type { WorkflowSubmit } from "./PMWorkflow";

export function PMExecutionTimingRecovery({ view, submit, disabled }: { view: PMWorkflowView; submit: WorkflowSubmit; disabled: boolean }) {
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [baseline, setBaseline] = useState({ version: view.version, token: view.sourceToken });
  const stale = baseline.version !== view.version || baseline.token !== view.sourceToken;
  useMainLineDraft(Boolean(reason.trim()) || confirmed);
  return <form className="pm-form pm-workflow__form" aria-label="Recover execution timeline" onSubmit={async event => {
    event.preventDefault(); if (disabled || stale || !confirmed || reason.trim().length < 3) return;
    setError(null);
    try { await submit({ action: "recover_execution_timing", reason: reason.trim() }); setReason(""); setConfirmed(false); }
    catch (cause) { setError(cause); }
  }}>
    <h2>Recover the approved execution timeline</h2>
    <p>Recover the original deadline from the saved approval, start date and configuration history. If that evidence is missing, no deadline will be created.</p>
    {stale ? <p role="alert">The project or its timing evidence changed. Your reason is retained. <Button type="button" variant="secondary" onClick={() => { setReason(""); setConfirmed(false); setError(null); setBaseline({ version: view.version, token: view.sourceToken }); }}>Discard draft and review current timing</Button></p> : null}
    <label>Reason for recovery<textarea required minLength={3} maxLength={2000} value={reason} onChange={event => setReason(event.target.value)} /></label>
    <label><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />Recover from original saved records without replacing an existing deadline</label>
    {error ? <p role="alert">{pmError(error)}</p> : null}
    <Button type="submit" disabled={disabled || stale || !confirmed || reason.trim().length < 3}>Recover execution timeline</Button>
  </form>;
}
