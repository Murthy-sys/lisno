import type { ExecutionAction, ExecutionWork, ExecutionPage, ExecutionPriorityDeadline, ExecutionStatus } from "./executionApi";

export function priorityDeadlineRefreshInterval(items: readonly { priorityDeadline?: ExecutionPriorityDeadline | null }[]): number | false {
  const deadlines = items.flatMap(({ priorityDeadline }) => priorityDeadline?.status === "on_track" ? [Date.parse(priorityDeadline.originalDueAt)] : []).filter(Number.isFinite);
  if (!deadlines.length) return false;
  // The browser schedules a refresh only. The server determines whether the cutoff has passed.
  return Math.min(60_000, Math.max(15_000, Math.min(...deadlines) - Date.now()));
}

export function executionPageDeadlineRefreshInterval(page: ExecutionPage | undefined): number | false {
  return page ? priorityDeadlineRefreshInterval([...page.items, ...(page.unissuedPriorityDeadlines ?? [])]) : false;
}

export const executionPriorityDeadlineLabels: Record<ExecutionPriorityDeadline["status"], string> = {
  on_track: "On track",
  overdue: "Overdue",
  completed_on_time: "Completed on time",
  completed_late: "Completed late"
};

export const executionStatusLabels: Record<ExecutionStatus, string> = {
  assigned: "Awaiting acknowledgement", awaiting_schedule: "Awaiting schedule", not_started: "Not started",
  in_progress: "In progress", blocked: "Blocked", awaiting_verification: "Awaiting Project Manager",
  site_verified: "Site verified", awaiting_client: "With Client", changes_requested: "Changes requested", client_approved: "Client accepted", superseded: "Superseded"
};
export const executionActionLabels: Record<ExecutionAction, string> = {
  approve_report: "Approve update", query_report: "Raise query", reply_report: "Reply to query",
  setup: "Enable tracking", acknowledge: "Acknowledge and submit dates", propose_schedule: "Propose schedule",
  confirm_schedule: "Approve schedule", request_schedule_revision: "Request revised dates", report: "Daily update", submit: "Submit for site verification",
  verify: "Verify completion", request_changes: "Request changes", hold: "Place on hold", resume: "Resume work", exempt_evidence: "Photo exemption (historical)"
};
export function executionLabel(value: string) {
  if (value === "site_manager") return "Project Manager";
  return value.split("_").map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
}
export function executionDate(value: string | null) {
  if (!value) return "Not set";
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(value.length === 10 ? `${value}T00:00:00Z` : value));
}
export function executionTime(value: string | null, timezone = "Asia/Kolkata") {
  if (!value) return "No update yet";
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: timezone }).format(new Date(value));
}

export function executionActionLabel(action: ExecutionAction, work: Pick<ExecutionWork, "dateMode">): string {
  if (work.dateMode === "reference") {
    if (action === "acknowledge") return "Acknowledge work";
    if (action === "propose_schedule") return "Save reference dates";
  }
  return executionActionLabels[action];
}
