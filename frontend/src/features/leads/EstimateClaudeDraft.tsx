import { useMutation, useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import type { ClaudeDraftInputs, ClaudeDraftJob, ClaudeDraftOutput, ClaudeDraftPreview, ClaudeDraftSelection } from "../../../../backend/src/contracts/estimate-claude";
import type { EstimateBriefFields } from "../../../../shared/estimation/estimateBrief";
import { apiClient } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { Button } from "../../components/ui/Button";
import { ClaudeReview } from "./EstimateClaudeReview";
import { leadBudgetLabel } from "./leadSiteScopePresentation";
import { leadKeys, type EstimateDraft } from "./leadsApi";
import type { MissingItemDraft } from "./EstimateItemReviewPanel";
import type { ClaudeSelectionPreview } from "./claudeSelection";
import "./estimateClaudeDraft.css";

export interface EstimateClaudeDraftProps {
  estimate: EstimateDraft;
  disabled: boolean;
  onRequestMissingItem: (draft: MissingItemDraft) => void;
  onSuggestions?: (result: ClaudeDraftOutput) => void;
  preview: (result: ClaudeDraftOutput, selections: ClaudeDraftSelection[]) => ClaudeSelectionPreview;
  onApply: (job: ClaudeDraftJob, selections: ClaudeDraftSelection[]) => boolean;
}

const requestOptions = { showGlobalLoader: false };
const fields: Record<keyof EstimateBriefFields, string> = {
  requirements: "Requirements", designBrief: "Design brief", preferences: "Preferences",
  inclusions: "Include", exclusions: "Exclude", constraints: "Constraints", notes: "Notes"
};
function SharedText({ brief }: { brief: Partial<EstimateBriefFields> }) {
  const labels = (Object.keys(fields) as Array<keyof EstimateBriefFields>).filter(key => brief[key]);
  if (!labels.length) return <p>No brief text selected.</p>;
  return <dl>{labels.map(key => <div key={key}><dt>{fields[key]}</dt><dd>{brief[key]}</dd></div>)}</dl>;
}
function InputPreview({ inputs, estimate }: { inputs: ClaudeDraftInputs; estimate: EstimateDraft }) {
  return <>
    <h5>Information to share with Claude</h5>
    <p>Only recognised design phrases from the brief are shown below. Room names are shown here for reference.</p>
    <p>Budget · {leadBudgetLabel(inputs) ?? "Not captured"} · Tiers · {inputs.tiers.join(", ") || "No preference"}</p>
    <SharedText brief={inputs.brief} />
    {inputs.rooms.map(room => {
      const data = room.measurements;
      const name = estimate.rooms.find(row => row.id === room.roomId)?.label;
      return <section key={room.roomId} className="estimate-claude__room">
        <strong>{typeof name === "string" ? name : room.type}</strong> · Type {room.type}
        <p>Length {data.length ?? "unknown"} · Width {data.width ?? "unknown"} · Height {data.height ?? "unknown"} (feet)</p>
        {data.openings.map((opening, index) => <p key={index}>{opening.count} × {opening.kind} · {opening.width} × {opening.height} ft</p>)}
        <SharedText brief={room.brief} />
      </section>;
    })}
    <details><summary>Eligible catalogue items ({inputs.candidates.length})</summary>
      <ul>{inputs.candidates.map(item => <li key={item.mainLineId}>{item.name} · {item.unit} · {item.choices
        .map(choice => choice.modeTier + " / " + choice.pricingMode.replaceAll("_", " ")).join(", ")}</li>)}</ul>
    </details>
  </>;
}

function DraftSession(props: EstimateClaudeDraftProps & { actor: string }) {
  const { estimate, disabled, actor } = props;
  const base = `/estimates/${encodeURIComponent(estimate.id)}/claude-drafts`;
  const [planFor, setPlanFor] = useState<string | null>(null);
  const [job, setJob] = useState<ClaudeDraftJob | null>(null);
  const attempt = useRef<{ fingerprint: string; includePlan: boolean; idempotencyKey: string } | null>(null);
  const preview = useQuery({
    queryKey: [...leadKeys.all, "claude-preview", actor, estimate.id, estimate.version],
    refetchOnMount: "always",
    queryFn: ({ signal }) => apiClient.get<ClaudeDraftPreview>(`${base}/preview`, { ...requestOptions, signal }),
    retry: false
  });
  const generate = useMutation({
    mutationFn: (body: NonNullable<typeof attempt.current>) => apiClient.post<ClaudeDraftJob>(base, body, requestOptions),
    onSuccess: result => { setJob(result); setPlanFor(null); },
    onError: () => { void preview.refetch(); }
  });
  const jobPath = `${base}/${encodeURIComponent(job?.id ?? "")}`;
  const poll = useQuery({
    queryKey: ["estimate-claude-job", actor, estimate.id, job?.id],
    queryFn: ({ signal }) => apiClient.get<ClaudeDraftJob>(jobPath, { ...requestOptions, signal }),
    enabled: job?.status === "generating", retry: false,
    refetchInterval: query => query.state.data?.status === "generating" ? 2000 : false
  });
  const cancel = useMutation({
    mutationFn: () => apiClient.post<ClaudeDraftJob>(`${jobPath}/cancel`, {}, requestOptions),
    onSuccess: setJob, onError: () => { void poll.refetch(); }
  });
  const current = job?.status === "generating" ? poll.data ?? job : job;
  const info = preview.isError ? undefined : preview.data;
  const includePlan = Boolean(info?.planAvailable && planFor === info.fingerprint);
  const stale = Boolean(current && current.fingerprint !== info?.fingerprint);
  const clear = () => {
    attempt.current = null;
    setJob(null);
    setPlanFor(null);
    generate.reset();
    cancel.reset();
    void preview.refetch();
  };
  const begin = () => {
    if (!info?.available || generate.isPending || current || disabled || preview.isFetching) return;
    const { fingerprint } = info;
    if (attempt.current?.fingerprint !== fingerprint || attempt.current.includePlan !== includePlan) {
      attempt.current = { fingerprint, includePlan, idempotencyKey: crypto.randomUUID() };
    }
    generate.mutate(attempt.current);
  };
  return <>
    {preview.isLoading && <p role="status">Checking draft inputs…</p>}
    {preview.isError && <p role="alert">{preview.error.message} Manual estimation remains available.</p>}
    {info && !info.available && <p role="status">{info.reason || "Claude drafting is unavailable."}
      {!info.reason?.includes("manually") && " You can continue manually in Estimate Builder."}</p>}
    {info?.available && <InputPreview estimate={estimate} inputs={info.inputs} />}
    {!current && info?.available && <>
      {info.planAvailable ? <label className="estimate-claude__consent">
        <input type="checkbox" checked={includePlan} disabled={generate.isPending || disabled}
          onChange={event => setPlanFor(event.target.checked ? info.fingerprint : null)} />
        Share a wall outline from the current floor plan with Claude for this draft
      </label> : <p>{info.reason || "Only a safe wall outline from a JPEG or PNG floor plan can be shared."} You can draft with text only.</p>}
      <p>{includePlan ? "Only an approximate wall outline and the reviewed inputs will be shared." : "No floor plan will be shared."}</p>
      <Button disabled={disabled || preview.isFetching || !info.inputs.rooms.length || !info.inputs.candidates.length}
        busy={generate.isPending} busyLabel="Generating draft…" onClick={begin}>{generate.isError ? "Retry generation" : "Generate draft"}</Button>
    </>}
    {generate.error && <p role="alert">{generate.error.message} Your estimate is unchanged.</p>}
    {!current && !generate.isPending && <Button size="compact" variant="quiet" disabled={preview.isFetching}
      onClick={() => void preview.refetch()}>Refresh draft inputs</Button>}
    {current?.status === "generating" && <>
      <p role="status">Claude is preparing suggestions. The estimate remains unchanged.</p>
      {poll.isError && <p role="alert">Could not check the current job. <Button variant="quiet" onClick={() => void poll.refetch()}>Check again</Button></p>}
      {cancel.error && <p role="alert">{cancel.error.message}</p>}
      <Button variant="secondary" busy={cancel.isPending} onClick={() => cancel.mutate()}>Cancel generation</Button>
    </>}
    {current && current.status !== "generating" && <>
      {current.status === "failed" || current.status === "cancelled"
        ? <p role="status">{current.message || (current.status === "failed" ? "Generation failed." : "Generation cancelled.")} You can continue manually.</p>
        : stale || !info?.available || !current.result
          ? <p role="alert">The draft inputs changed or could not be verified. Refresh and generate a new draft.</p>
          : <ClaudeReview key={current.id} {...props} disabled={disabled || preview.isFetching} job={current} result={current.result}
            inputs={info.inputs} jobPath={jobPath} onStale={() => void preview.refetch()} />}
      <Button variant="quiet" onClick={clear}>Review inputs for a new draft</Button>
    </>}
  </>;
}

export function EstimateClaudeDraft(props: EstimateClaudeDraftProps) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  if (!user || user.role !== "estimator_sales") return null;
  return <section className="estimate-claude" aria-label="Draft with Claude">
    <h4>Draft with Claude</h4>
    <p>Review the information before generating suggestions. Only accepted items enter your draft.</p>
    {!open ? <Button variant="secondary" disabled={props.disabled} onClick={() => setOpen(true)}>Review draft inputs</Button>
      : <DraftSession key={`${user.id}:${props.estimate.id}:${props.estimate.version}`} actor={user.id} {...props} />}
  </section>;
}
