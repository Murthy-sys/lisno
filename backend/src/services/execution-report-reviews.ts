import type { ExecutionProjectDeadline, ExecutionReport, ExecutionReportAction, ExecutionReportReview } from "../contracts/vendor-execution.js";
import { executionLocalDate } from "../domain/vendor-execution.js";
import type { PublicUser } from "./auth.service.js";

type Row = Record<string, any>;
export function projectExecutionDeadline(project: Row | null, timezone: string): ExecutionProjectDeadline {
  const timing = project?.executionTiming;
  const zone = timing?.timezone ?? timezone;
  const valid = timing && typeof timing.timezone === "string" && timing.timezone.length > 0 && ["calculated", "tentative"].includes(timing.duration?.status) && Number.isSafeInteger(timing.duration?.workdays) && timing.duration.workdays >= 0 && Number.isFinite(Date.parse(timing.calculatedDueAt ?? "")) && Number.isFinite(Date.parse(timing.startedAt ?? "")) && Date.parse(timing.startedAt) === new Date(project?.actualStartAt ?? "").getTime();
  let date: string | null = null;
  if (valid) { try { date = executionLocalDate(new Date(timing.calculatedDueAt), zone); } catch { /* Invalid historical timezone remains unavailable. */ } }
  return { date, status: !date ? "unavailable" : timing.duration.status === "tentative" ? "tentative" : "ready", timezone: zone,
    workdays: timing?.duration?.workdays ?? null, reason: date ? null : timing ? "The approved execution duration is unavailable. Project timing requires review." : "Project execution timing needs setup. Ask the Project Manager to recover the approved timeline." };
}
export function reportReviewDto(review: Row | null): ExecutionReportReview {
  return review ? { state: review.state, revision: review.revision, history: (review.history ?? []).map((entry: Row) => ({
    action: entry.action, actorId: entry.actorId, occurredAt: new Date(entry.occurredAt).toISOString(), note: entry.note, imageIds: entry.imageIds ?? [], revision: entry.revision
  })) } : { state: "unreviewed", revision: 0, history: [] };
}
export function reportActions(review: ExecutionReportReview, actor: PublicUser, canReview: boolean): ExecutionReportAction[] {
  if (!canReview) return [];
  if (actor.role === "site_manager" && ["pending", "reply_pending"].includes(review.state)) return ["approve_report", "query_report"];
  if (actor.role === "vendor" && review.state === "queried") return ["reply_report"];
  return [];
}
export function reportDto(event: Row, review: Row | null, actor: PublicUser, canReview: boolean): ExecutionReport {
  const projected = reportReviewDto(review);
  return { eventId: String(event._id), executionRound: event.executionRound, reportedAt: new Date(event.occurredAt).toISOString(),
    ...(event.updateType ? { updateType: event.updateType } : {}), note: event.note, reason: event.reason ?? null,
    nextAction: event.nextAction ?? null, progress: event.progress, status: event.status, imageIds: event.imageIds ?? [],
    review: projected, allowedActions: reportActions(projected, actor, canReview) };
}
