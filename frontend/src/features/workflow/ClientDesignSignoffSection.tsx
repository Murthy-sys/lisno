import { useMilestoneFeedback } from "../../components/feedback/FeedbackProvider";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import type { ClientDesignSignoffCommand, ClientDesignSignoffView } from "../../../../shared/projects/designSignoff";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { Button } from "../../components/ui/Button";
import { Surface } from "../../components/ui/Surface";
import { refreshEstimateCollaboration } from "../leads/estimateCollaborationQueries";
import { clientDesignSignoffKey, getClientDesignSignoff, submitClientDesignSignoff } from "./clientDesignSignoffApi";
import { AcceptedAgreements, useSignoffAgreement } from "./SignoffAgreementPanel";
import { signoffAgreementKey } from "./designSignoffEvidenceApi";
import "./designSignoff.css";

export function useClientDesignSignoff(projectId: string, enabled = true) {
  const { user, authorization, reviewSession } = useAuth();
  const canRead = user?.role === "client" && hasFrontendPermission(authorization, "projects.design_workflow.read");
  const queryKey = clientDesignSignoffKey(projectId, user?.id ?? null, reviewSession?.id ?? null);
  return useQuery({
    queryKey, enabled: enabled && canRead,
    queryFn: ({ signal }) => getClientDesignSignoff(projectId, user!.id, signal),
    refetchOnMount: "always", retry: false
  });
}

export function ClientDesignSignoffSection({ projectId }: { projectId: string }) {
  const { user, authorization, reviewSession } = useAuth();
  const queryClient = useQueryClient();
  const titleId = useId();
  const canRead = user?.role === "client" && hasFrontendPermission(authorization, "projects.design_workflow.read");
  const canAct = canRead && hasFrontendPermission(authorization, "projects.design_workflow.act");
  const queryKey = clientDesignSignoffKey(projectId, user?.id ?? null, reviewSession?.id ?? null);
  const query = useClientDesignSignoff(projectId);
  const view = query.data;
  const source = view?.source;
  const canSignOff = canAct && view?.state === "awaiting_client_signoff" && view.canClientSignOff;
  const agreement = useSignoffAgreement(projectId, Boolean(canRead && (view?.clientSignoff || view?.previousClientSignoff)), source?.sourceDigest);
  if (!canRead || query.isPending) return null;
  if (query.isError) return <div role="status">
    <p>Design signoff could not be loaded.</p>
    <Button variant="secondary" onClick={() => void query.refetch()}>Retry design signoff</Button>
  </div>;
  if (!view) return null;
  if (["awaiting_client_approval", "awaiting_designer_renders"].includes(view.state) && !view.previousClientSignoff) return null;
  const signoff = view.clientSignoff;
  return <Surface as="section" className="design-signoff" aria-labelledby={titleId}>
    <h3 id={titleId}>Client design signoff</h3>
    {view.state === "awaiting_client_signoff" ? <p role="status">Awaiting Client signoff</p> : null}
    {source ? <p>Design version {source.designPlanVersion}
      {source.designScopeRevision === null ? null : <> · Scope revision {source.designScopeRevision}</>}</p> : null}
    {agreement.data && !agreement.isError ? <AcceptedAgreements projectId={projectId} accepted={agreement.data.accepted} /> : null}
    {signoff ? <p role="status">Client design approval recorded on <time dateTime={signoff.signedAt}>{formatSignoffTime(signoff.signedAt)}</time>.</p>
      : view.state === "signed_off" ? <p role="status">Designer signoff has already been recorded for this design.</p>
      : canSignOff && source ? <ClientSignoffForm
        key={`${projectId}:${user.id}:${source.reviewRoundId}:${source.designLifecycleVersion}:${source.sourceDigest}`}
        projectId={projectId} actorId={user.id} source={source} disabled={query.isFetching}
        onRecorded={next => {
          queryClient.setQueryData<ClientDesignSignoffView>(queryKey, current =>
            current?.source?.sourceDigest === source.sourceDigest &&
            current.source.designLifecycleVersion === source.designLifecycleVersion ? next : current);
          void Promise.all([refreshEstimateCollaboration(queryClient),
            queryClient.invalidateQueries({ queryKey: signoffAgreementKey(projectId) })]).catch(() => undefined);
        }}
        onRefresh={() => void query.refetch()} />
      : view.blockers[0] ? <p role="status">{view.blockers[0].message}</p> : null}
    {view.previousClientSignoff ? <div className="design-signoff__record">
      <p><strong>Previous Client signoff</strong></p>
      <p>Design version {view.previousClientSignoff.designPlanVersion}
        {view.previousClientSignoff.designScopeRevision === null ? null : <> · Scope revision {view.previousClientSignoff.designScopeRevision}</>}
        {" · "}<time dateTime={view.previousClientSignoff.signedAt}>{formatSignoffTime(view.previousClientSignoff.signedAt)}</time></p>
    </div> : null}
  </Surface>;
}

function formatSignoffTime(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "an unavailable date";
}

function ClientSignoffForm({ projectId, actorId, source, disabled, onRecorded, onRefresh }: {
  projectId: string;
  actorId: string;
  source: NonNullable<ClientDesignSignoffView["source"]>;
  disabled: boolean;
  onRecorded: (view: ClientDesignSignoffView) => void;
  onRefresh: () => void;
}) {
  const celebrate = useMilestoneFeedback();
  const [confirmed, setConfirmed] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState("");
  const command = useRef<ClientDesignSignoffCommand | null>(null);
  const pending = useRef(false);
  const mutation = useMutation({
    mutationFn: (input: ClientDesignSignoffCommand) => submitClientDesignSignoff(projectId, actorId, input),
    onMutate: () => ({ celebrate, projectId }),
    onSuccess: (next, input, submitted) => {
      submitted?.celebrate({ kind: "client_signoff_completed", eventKey: `${submitted.projectId}:${input.expectedReviewRoundId}:${input.expectedDesignLifecycleVersion}:${input.expectedSourceDigest}` });
      onRecorded(next);
    },
    onError: cause => {
      if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500 && cause.status !== 408) {
        const stale = [401, 403, 404, 409].includes(cause.status);
        command.current = null;
        setUncertain(false);
        setConfirmed(false);
        setBlocked(stale);
        setError(cause.message);
        if (stale) onRefresh();
        return;
      }
      setUncertain(true);
      setError("The signoff result could not be confirmed. Retry the saved request to check its result.");
    },
    onSettled: () => { pending.current = false; }
  });
  return <form className="design-signoff__form" onSubmit={event => {
    event.preventDefault();
    if (pending.current || disabled || blocked || !confirmed) return;
    command.current ??= {
      expectedReviewRoundId: source.reviewRoundId,
      expectedDesignPlanVersion: source.designPlanVersion,
      expectedDesignLifecycleVersion: source.designLifecycleVersion,
      expectedSourceDigest: source.sourceDigest,
      confirmation: true,
      idempotencyKey: crypto.randomUUID()
    };
    pending.current = true;
    setError("");
    mutation.mutate(command.current);
  }}>
    <label className="design-signoff__confirmation"><input className="ui-checkbox" type="checkbox"
      checked={confirmed} disabled={disabled || blocked || mutation.isPending || uncertain}
      onChange={event => setConfirmed(event.target.checked)} />I confirm this approved design is ready for Designer signoff.</label>
    {error ? <p role="alert">{error}</p> : null}
    <div className="design-signoff__actions">
      {blocked ? <Button type="button" variant="secondary" onClick={() => { setBlocked(false); onRefresh(); }}>Refresh design signoff</Button>
        : <Button type="submit" busy={mutation.isPending} disabled={disabled || !confirmed}>{uncertain ? "Retry saved signoff" : "Sign off on design"}</Button>}
    </div>
  </form>;
}
