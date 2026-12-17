import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useState } from "react";
import { ApiError, apiClient } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { Button } from "../../components/ui/Button";
import { Surface } from "../../components/ui/Surface";
import "./salesFeedback.css";

type Feedback = { status: "pending"; signoffId: string } | { status: "submitted" } | { status: "unavailable" };
const questions = {
  clarity: "Were the price and scope explained clearly, with no surprises?",
  knowledge: "Did your Lisno contact help you understand options, materials and the process?"
};
type Ratings = Partial<Record<keyof typeof questions, number>>;

export function SalesFeedback({ projectId }: { projectId: string }) {
  const { user, authorization, reviewSession } = useAuth();
  const allowed = Boolean(projectId && user?.role === "client" && reviewSession?.userId === user.id
    && hasFrontendPermission(authorization, "sales.feedback.respond"));
  const path = "/client/projects/" + encodeURIComponent(projectId) + "/sales-feedback";
  const queryKey = ["sales-feedback", user?.id, reviewSession?.id, projectId] as const;
  const cache = useQueryClient();
  const survey = useQuery({ queryKey, enabled: allowed, retry: false, refetchOnMount: "always",
    queryFn: ({ signal }) => apiClient.get<Feedback>(path, { signal, showGlobalLoader: false }) });
  const send = useMutation({
    mutationFn: (input: Ratings & { signoffId: string }) => apiClient.post<Feedback>(path, input),
    onSuccess: data => cache.setQueryData(queryKey, data),
    onError: error => { if (error instanceof ApiError && [403, 404, 409].includes(error.status)) void survey.refetch(); }
  });
  useEffect(() => {
    if (allowed && survey.data && window.location.hash === "#sales-feedback")
      document.getElementById("sales-feedback")?.focus();
  }, [allowed, projectId, Boolean(survey.data)]);
  if (!allowed || survey.data?.status === "unavailable") return null;
  if (survey.isError) return <p role="alert">We couldn't load Sales feedback. <Button variant="quiet" onClick={() => void survey.refetch()}>Try again</Button></p>;
  if (!survey.data) return <p role="status">Checking for Sales feedback…</p>;
  return <Surface as="section" className="sales-feedback" aria-label="Sales feedback">
    <h2 id="sales-feedback" tabIndex={-1}>Sales feedback</h2>
    {survey.data.status === "submitted" ? <p role="status">Thank you. Your ratings have been recorded.</p> :
      <RatingForm key={survey.data.signoffId} signoffId={survey.data.signoffId} busy={send.isPending} failed={send.isError} submit={send.mutate} />}
  </Surface>;
}

function RatingForm({ signoffId, busy, failed, submit }: {
  signoffId: string; busy: boolean; failed: boolean; submit: (value: Ratings & { signoffId: string }) => void;
}) {
  const [ratings, setRatings] = useState<Ratings>({});
  const scale = useId();
  return <form onSubmit={event => {
    event.preventDefault();
    if (!busy && ratings.clarity && ratings.knowledge) submit({ signoffId, ...ratings });
  }}>
    <p id={scale}>Rate both answers from 1 (strongly disagree) to 5 (strongly agree). You can submit once.</p>
    {(["clarity", "knowledge"] as const).map(key => <fieldset key={key} disabled={busy} aria-describedby={scale}>
      <legend>{questions[key]}</legend>
      <div>{[1, 2, 3, 4, 5].map(value => <label key={value}>
        <input type="radio" required name={key} value={value} checked={ratings[key] === value}
          onChange={() => setRatings(previous => ({ ...previous, [key]: value }))} />
        <span>{value}</span>
      </label>)}</div>
    </fieldset>)}
    {failed && <p role="alert">We couldn't confirm your ratings. Refresh the project to check before trying again.</p>}
    <Button type="submit" busy={busy} busyLabel="Submitting…">Submit feedback</Button>
  </form>;
}
