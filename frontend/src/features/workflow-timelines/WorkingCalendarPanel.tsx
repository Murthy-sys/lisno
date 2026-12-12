import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { PMWorkingCalendar } from "../../../../shared/projects/managerWorkflow";
import { apiClient, ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { Button } from "../../components/ui/Button";
import { useMainLineDraft } from "../procurement/ProcurementMainLineContext";

const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
type Draft = { sourceVersion: number; timezone: string; excludedWeekdays: number[]; holidays: string; reason: string };
const errorMessage = (error: unknown) => error instanceof Error ? error.message : "Calendar could not be saved.";
export function WorkingCalendarPanel({ canUpdate: suppliedCanUpdate = true }: { canUpdate?: boolean } = {}) {
  const auth = useAuth();
  const canRead = auth.status === "authenticated" && auth.user?.role === "super_admin" && hasFrontendPermission(auth.authorization, "workflow_timelines.read");
  if (!canRead) return null;
  return <CalendarEditor key={`${auth.user!.id}:${auth.reviewSession?.id ?? ""}:${auth.authorization?.policyVersion}`} userId={auth.user!.id} canUpdate={suppliedCanUpdate && hasFrontendPermission(auth.authorization, "workflow_timelines.update")} />;
}
function CalendarEditor({ userId, canUpdate }: { userId: string; canUpdate: boolean }) {
  const client = useQueryClient();
  const key = ["working-calendar", userId];
  const query = useQuery({ queryKey: key, queryFn: ({ signal }) => apiClient.get<PMWorkingCalendar>("/admin/working-calendar", { signal, showGlobalLoader: false }), retry: false });
  const [draft, setDraft] = useState<Draft | null>(null); const [feedback, setFeedback] = useState(""); const [error, setError] = useState<unknown>(null);
  const mutation = useMutation({ mutationFn: (body: { expectedVersion: number; timezone: string; excludedWeekdays: number[]; holidays: string[]; reason: string }) => apiClient.put<PMWorkingCalendar>("/admin/working-calendar", body, { showGlobalLoader: false }),
    onSuccess: async saved => { client.setQueryData(key, saved); setDraft(null); setFeedback("Working calendar saved. Existing plans retain their saved calendar until explicitly revised."); await client.invalidateQueries({ queryKey: ["project-manager"] }); },
    onError: async () => { await client.invalidateQueries({ queryKey: key }); }
  });
  useMainLineDraft(draft !== null, mutation.isPending);
  const current = draft ?? (query.data ? { sourceVersion: query.data.version, timezone: query.data.timezone, excludedWeekdays: query.data.excludedWeekdays, holidays: query.data.holidays.join("\n"), reason: "" } : null);
  const stale = draft !== null && draft.sourceVersion !== query.data?.version;
  const disabled = !canUpdate || query.isFetching || query.isError || mutation.isPending || stale;
  function edit(change: Partial<Draft>) { if (current) setDraft({ ...current, ...change }); setFeedback(""); }
  if (query.error instanceof ApiError && [401, 403, 404].includes(query.error.status)) return <p role="alert">Working calendar access is unavailable. Refresh your access before continuing.</p>;
  return <section className="workflow-timelines__calendar" aria-labelledby="working-calendar-heading"><h2 id="working-calendar-heading">Project working calendar</h2><p>Set working weekdays and holidays for new stage plans. Existing plan revisions keep their saved calendar.</p>
    {query.isPending ? <p role="status">Loading working calendar…</p> : !current ? <p role="alert">Unable to load the working calendar. <Button type="button" onClick={() => void query.refetch()}>Retry calendar</Button></p> : <form className="pm-form" onSubmit={async event => {
      event.preventDefault(); if (disabled || !draft) return; setError(null);
      const holidays = draft.holidays.split(/[\n,]/u).map(value => value.trim()).filter(Boolean);
      if (draft.excludedWeekdays.length === 7) { setError(new Error("Keep at least one working weekday.")); return; }
      if (new Set(holidays).size !== holidays.length) { setError(new Error("Enter each holiday date only once.")); return; }
      try { await mutation.mutateAsync({ expectedVersion: draft.sourceVersion, timezone: draft.timezone, excludedWeekdays: draft.excludedWeekdays, holidays, reason: draft.reason }); } catch (cause) { setError(cause); }
    }}>
      <p>Calendar revision {query.data?.version}</p>{query.isError ? <p role="alert">Refresh failed. Saving is disabled until the calendar is current. <Button type="button" onClick={() => void query.refetch()}>Refresh calendar</Button></p> : null}
      {stale ? <p role="alert">Another administrator changed this calendar. Your draft remains visible. Discard it to review the saved calendar.</p> : null}
      <fieldset disabled={disabled}><legend>Calendar rules</legend><label>Project timezone<input required maxLength={100} value={current.timezone} onChange={e => edit({ timezone: e.target.value })} /></label>
        <fieldset><legend>Nonworking weekdays</legend>{days.map((day, index) => <label key={day}><input type="checkbox" checked={current.excludedWeekdays.includes(index)} onChange={e => edit({ excludedWeekdays: e.target.checked ? [...current.excludedWeekdays, index].sort() : current.excludedWeekdays.filter(value => value !== index) })} />{day}</label>)}</fieldset>
        <label>Holidays<textarea rows={5} value={current.holidays} onChange={e => edit({ holidays: e.target.value })} aria-describedby="holiday-help" /></label><small id="holiday-help">One local date per line, YYYY-MM-DD. Dates are checked when saving.</small>
        <label>Reason for calendar change<textarea required minLength={3} maxLength={2000} value={current.reason} onChange={e => edit({ reason: e.target.value })} /></label>
      </fieldset>
      {error ? <p role="alert">{errorMessage(error)}</p> : null}<div className="pm-actions"><Button type="submit" disabled={disabled || !draft} busy={mutation.isPending}>Save working calendar</Button><Button type="button" variant="secondary" disabled={!draft || mutation.isPending} onClick={() => { setDraft(null); setError(null); }}>Discard calendar changes</Button></div>
    </form>}{feedback ? <p role="status">{feedback}</p> : null}
  </section>;
}
