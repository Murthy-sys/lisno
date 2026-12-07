import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { DesignSignoffCommand, DesignSignoffView } from "../../../../shared/projects/designSignoff";
import { ApiError } from "../../api/client";
import { Button } from "../../components/ui/Button";
import { Textarea } from "../../components/ui/Field";
import { Surface } from "../../components/ui/Surface";
import { refreshEstimateCollaboration } from "../leads/estimateCollaborationQueries";
import { refreshProcurementLifecycle } from "../procurement/procurementLifecycleQueries";
import { MaterialSignoffContent, useMaterialSignoff } from "../material-signoff/MaterialSignoffSection";
import { signOffDesign } from "./projectWorkflowApi";
import "./designSignoff.css";

export function designSignoffAllowed(view: DesignSignoffView | null | undefined, projectId: string) {
  return view?.projectId === projectId && view.state === "signed_off" && view.procurementAllowed === true;
}

function at(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(date) : "Date unavailable";
}

export function DesignSignoffNotice({ view, projectId }: { view?: DesignSignoffView | null; projectId: string }) {
  if (designSignoffAllowed(view, projectId)) return null;
  const valid = view?.projectId === projectId ? view : null;
  const titles: Partial<Record<DesignSignoffView["state"], string>> = {
    awaiting_client_approval: "Awaiting Client design review",
    awaiting_designer_renders: "Awaiting Designer renders",
    awaiting_client_signoff: "Awaiting Client signoff",
    source_issue: "Design source needs review"
  };
  const title = valid ? titles[valid.state] ?? "Awaiting designer signoff" : "Designer signoff status unavailable";
  return <div className="design-signoff-notice" role="status"><strong>{title}</strong>
    {valid?.blockers.length ? <ul>{valid.blockers.map((blocker, index) => <li key={`${blocker.code}:${index}`}>{blocker.message}</li>)}</ul> : <p>{valid ? "The responsible designer must sign off the approved design before Procurement actions can continue." : "Refresh the project to verify its approved design before making Procurement changes."}</p>}
    {valid?.responsibleDesigner ? <p>Responsible designer: {valid.responsibleDesigner.name}</p> : null}
  </div>;
}

interface Props { projectId: string; actorId: string; view?: DesignSignoffView | null; onRefresh?: () => Promise<unknown>; materialReview?: boolean; }
type MaterialBlocker = { message: string; link?: boolean; retry?: boolean };

export function DesignSignoffSection(props: Props) {
  const source = props.view?.source;
  const identity = JSON.stringify([props.actorId, props.projectId, source?.reviewRoundId, source?.designPlanVersion,
    source?.designLifecycleVersion, source?.sourceDigest, source?.assignmentDigest, props.view?.clientSignoff?.id]);
  return props.materialReview && props.view?.clientSignoff
    ? <SignoffWithMaterials key={identity} approvalKey={identity} {...props} /> : <SignoffForm key={identity} {...props} />;
}

function materialReleaseBlocker({ allowed, query, data }: ReturnType<typeof useMaterialSignoff>): MaterialBlocker | undefined {
  if (!allowed || query.error instanceof ApiError && [401, 403].includes(query.error.status)) {
    return { message: "Access to the handover checklist could not be verified. Refresh this page while signed in as the assigned Designer." };
  }
  if (query.isError || (query.isSuccess && !data)) {
    return { message: "The current handover checklist status could not be checked.", retry: true };
  }
  if (!data) return { message: "Checking the handover checklist…" };
  if (data.source.status === "historical" && data.ready === true) return;
  if (data.source.status !== "available") {
    return { message: data.source.reason ?? "Resolve the material source before signing off.", link: true, retry: true };
  }
  if (data.handoverRequired && !data.handover?.acknowledgedAt) {
    return { message: data.handover
      ? "Procurement must acknowledge the submitted checklist before you can sign off the design."
      : "Submit the handover checklist to Procurement before signing off the design.", link: true };
  }
  if (data.ready === true && !data.manualReviewsPending) return;
  const status = data.batch?.status;
  if (status === "pending_procurement_review" || status === "returned_to_procurement") {
    return { message: "Procurement must finish reviewing the materials before you can sign off the design.", link: true };
  }
  if (status === "pending_designer_approval") {
    return { message: "Review and approve the open material proposals before signing off the design.", link: true };
  }
  if (status === "procurement_clarification_required") {
    return { message: "Respond to Procurement’s material clarification before signing off the design.", link: true };
  }
  return { message: "Complete the outstanding material requirements and decisions before signing off the design.", link: true };
}

function SignoffWithMaterials({ approvalKey, ...props }: Props & { approvalKey: string }) {
  const resource = useMaterialSignoff(props.projectId, true, approvalKey);
  const materialBlocker = materialReleaseBlocker(resource);
  const hideMaterialPanel = resource.data?.source.status === "historical";
  return <SignoffForm {...props} materialBlocker={materialBlocker} materialRefreshing={resource.query.isFetching}
    refreshMaterials={resource.allowed ? () => resource.query.refetch({ throwOnError: true }) : undefined}
    handoverChecklist={hideMaterialPanel ? null : <MaterialSignoffContent resource={resource} embedded />} />;
}

function SignoffForm({ projectId, actorId, view, onRefresh, materialBlocker, materialRefreshing, refreshMaterials, handoverChecklist }: Props & {
  materialBlocker?: MaterialBlocker; materialRefreshing?: boolean; refreshMaterials?: () => Promise<unknown>;
  handoverChecklist?: ReactNode;
}) {
  const client = useQueryClient(); const id = useId();
  const [confirmed, setConfirmed] = useState(false); const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const [saved, setSaved] = useState<DesignSignoffView | null>(null); const [refreshFailed, setRefreshFailed] = useState(false);
  const [uncertain, setUncertain] = useState(false); const [conflict, setConflict] = useState(false);
  const command = useRef<DesignSignoffCommand | null>(null); const pending = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const current = saved ?? (view?.projectId === projectId ? view : null);
  const source = current?.source;
  const signingAvailable = current?.canSignOff && current.state !== "awaiting_client_signoff";
  const canSign = Boolean(actorId && signingAvailable && source && !saved && !materialBlocker && !conflict);
  const refresh = async () => {
    await Promise.all([refreshEstimateCollaboration(client), refreshProcurementLifecycle(client), onRefresh?.(), refreshMaterials?.()]);
  };
  async function submit(event?: FormEvent, retry = false) {
    event?.preventDefault();
    if (pending.current || (!retry && (!canSign || !confirmed || uncertain)) || (retry && !command.current)) return;
    if (!retry) command.current = {
      expectedReviewRoundId: source!.reviewRoundId,
      expectedDesignPlanVersion: source!.designPlanVersion,
      expectedDesignLifecycleVersion: source!.designLifecycleVersion,
      expectedSourceDigest: source!.sourceDigest,
      expectedAssignmentDigest: source!.assignmentDigest,
      confirmation: true, note: note.trim() || null, idempotencyKey: crypto.randomUUID()
    };
    pending.current = true; setBusy(true); setError("");
    try {
      const result = await signOffDesign(projectId, command.current!);
      if (!mounted.current) return;
      setSaved(result); setUncertain(false); command.current = null;
      try { await refresh(); if (mounted.current) setRefreshFailed(false); }
      catch { if (mounted.current) setRefreshFailed(true); }
    } catch (cause) {
      if (!mounted.current) return;
      const definitive = cause instanceof ApiError && cause.status >= 400 && cause.status < 500 && cause.status !== 408;
      if (definitive) {
        command.current = null; setUncertain(false);
        const stale = [401, 403, 404, 409].includes(cause.status);
        setConflict(stale);
        setError(cause.message);
        if (stale) {
          setConfirmed(false);
          try {
            await refresh();
            if (mounted.current && cause.code === "MATERIAL_SIGNOFF_REQUIRED" && refreshMaterials) setConflict(false);
          } catch {
            if (mounted.current) setRefreshFailed(true);
          }
        }
      } else {
        setUncertain(true);
        setError("The result could not be confirmed. Retry the saved signoff request to recover its result.");
      }
    } finally { pending.current = false; if (mounted.current) setBusy(false); }
  }
  return <Surface as="section" className="design-signoff" aria-labelledby={`${id}-title`}>
    <div><p className="eyebrow">Design release</p><h2 id={`${id}-title`}>Designer sign-off</h2></div>
    <p>The responsible designer confirms the Client-approved design is ready for Procurement.</p>
    {current?.clientSignoff ? <p>Client design approval recorded {at(current.clientSignoff.signedAt)}.</p> : null}
    {source ? <p>Design version {source.designPlanVersion}</p> : null}
    <DesignSignoffNotice view={current} projectId={projectId} />
    {current?.signoff ? <div className="design-signoff__record"><h3>{current.state === "signed_off" ? "Design signed off" : "Previous designer signoff"}</h3><p>Design version {current.signoff.designPlanVersion} · {current.signoff.signerName} · {at(current.signoff.signedAt)}</p>{current.signoff.note ? <p>{current.signoff.note}</p> : null}</div> : null}
    {handoverChecklist}
    {signingAvailable && !saved ? <form onSubmit={event => void submit(event)} className="design-signoff__form">
      {materialBlocker ? <div className="design-signoff-notice">
        <p id={`${id}-material-blocker`} role="status">{materialBlocker.message}</p>
        {materialBlocker.link ? <a href="#material-signoff" onClick={() => {
          const panel = document.querySelector<HTMLDetailsElement>("#material-signoff > details");
          if (panel) panel.open = true;
        }}>Go to handover checklist</a> : null}
        {materialBlocker.retry && refreshMaterials ? <div><Button variant="secondary" disabled={materialRefreshing || busy} onClick={() => void refreshMaterials().catch(() => undefined)}>Refresh handover checklist</Button></div> : null}
      </div> : null}
      <label className="design-signoff__confirmation"><input type="checkbox" checked={confirmed} disabled={!canSign || busy || uncertain} aria-describedby={materialBlocker ? `${id}-material-blocker` : undefined} onChange={event => setConfirmed(event.target.checked)} />I confirm that the Client-approved design is ready for Procurement.</label>
      <label htmlFor={`${id}-note`}>Signoff note (optional)</label><Textarea id={`${id}-note`} value={note} maxLength={2000} rows={3} disabled={!canSign || busy || uncertain} onChange={event => setNote(event.target.value)} />
      <div className="design-signoff__actions"><Button type="submit" busy={busy} disabled={!canSign || !confirmed || uncertain} aria-describedby={materialBlocker ? `${id}-material-blocker` : undefined}>Sign off design</Button>{uncertain ? <Button variant="secondary" disabled={busy} onClick={() => void submit(undefined, true)}>Retry saved signoff</Button> : null}</div>
    </form> : null}
    {error ? <p role="alert">{error}</p> : null}
    {conflict ? <p>Refresh the Design workspace and review the current approval before signing.</p> : null}
    {saved ? <p role="status">Designer signoff recorded.{refreshFailed ? " The latest project state could not be loaded." : ""}</p> : null}
    {refreshFailed || conflict ? <Button variant="secondary" disabled={busy} onClick={() => { void refresh().then(() => { if (mounted.current) { setRefreshFailed(false); setConflict(false); setError(""); } }).catch(() => { if (mounted.current) setRefreshFailed(true); }); }}>Refresh Design state</Button> : null}
  </Surface>;
}
