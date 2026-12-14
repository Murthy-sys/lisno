import { createHash } from "node:crypto";
import { z } from "zod";
import type { ExecutionPolicy, ExecutionQuery, ExecutionWork, VendorExecutionSort, VendorExecutionSummary } from "../contracts/vendor-execution.js";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u).refine(value => Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value, "Date must be a valid calendar date.");
const note = z.string().trim().min(1).max(2_000);
export const executionCommandSchema = z.object({
  action: z.enum(["setup", "acknowledge", "propose_schedule", "confirm_schedule", "request_schedule_revision", "report", "submit", "verify", "request_changes", "hold", "resume", "exempt_evidence", "approve_report", "query_report", "reply_report"]),
  checklist: z.object({ version: z.literal(1), scopeReviewed: z.literal(true), requirementsReviewed: z.literal(true), resourcesPlanned: z.literal(true) }).strict().optional(),
  constraintsVersion: z.string().min(1).max(128).optional(), proposalRevision: z.number().int().min(1).optional(),
  updateType: z.enum(["started", "progress", "hold", "completed"]).optional(),
  reportId: z.string().min(1).max(500).optional(), expectedReportRevision: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  expectedVersion: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER), idempotencyKey: z.string().trim().min(8).max(128),
  note: note.optional(), reason: note.optional(), nextAction: note.optional(), progress: z.number().int().min(0).max(100).optional(),
  status: z.enum(["not_started", "in_progress", "blocked"]).optional(), startDate: date.nullable().optional(), finishDate: date.nullable().optional(), reviewDate: date.optional(), submissionId: z.string().min(1).max(500).optional(), imageIds: z.array(z.string().min(1).max(500)).max(20).optional()
}).strict().superRefine((value, ctx) => {
  const require = (field: keyof typeof value) => { if (value[field] === undefined) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [field], message: `${field} is required.` }); };
  if (value.action === "confirm_schedule") { require("startDate"); require("finishDate"); require("constraintsVersion"); }
  if (!["acknowledge", "propose_schedule"].includes(value.action)) {
    for (const field of ["startDate", "finishDate"] as const) if (value[field] === null) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [field], message: `${field} must be a date.` });
  }
  if (value.action === "acknowledge") require("checklist");
  if (["confirm_schedule", "request_schedule_revision"].includes(value.action)) { require("proposalRevision"); require("constraintsVersion"); }
  if (value.startDate && value.finishDate && value.finishDate < value.startDate) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["finishDate"], message: "Finish date cannot precede start date." });
  if (value.updateType && value.action !== "report") ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["updateType"], message: "Update type is available only for vendor reports." });
  if (["approve_report", "query_report", "reply_report"].includes(value.action)) { require("reportId"); require("expectedReportRevision"); if (value.action !== "approve_report") require("note"); }
  if (value.action === "report") {
    if (value.note && ["started working.", "in progress.", "work completed."].includes(value.note.toLowerCase())) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["note"], message: "Describe the work performed rather than submitting a generic status note." });
    if (value.updateType === "progress" || value.updateType === "hold" || !value.updateType && value.progress !== 100) require("nextAction");
    require("note"); require("progress"); require("status");
    if (value.status === "blocked") { require("reason"); if (value.updateType !== "hold") require("nextAction"); }
    if (value.updateType) {
      const expectedStatus = value.updateType === "hold" ? "blocked" : "in_progress";
      if (value.status !== expectedStatus) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["status"], message: "Status must match the selected update type." });
      if (value.updateType === "started" && value.progress !== 0 || value.updateType === "completed" && value.progress !== 100) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["progress"], message: "Started work must be at 0%; completed work must be at 100%." });
      if (value.updateType === "progress" && !value.imageIds?.length) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["imageIds"], message: "Add at least one current progress photo." });
      if (value.updateType === "hold") require("reason");
    }
  }
  if (value.action === "submit") require("note");
  if (["request_changes", "request_schedule_revision", "hold", "resume", "exempt_evidence"].includes(value.action)) require("reason");
  if (value.action === "hold") require("reviewDate");
  if (["verify", "request_changes"].includes(value.action)) require("submissionId");
  if (value.imageIds && new Set(value.imageIds).size !== value.imageIds.length) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["imageIds"], message: "Evidence identifiers must be unique." });
});
export const executionQuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(100).default(50), offset: z.coerce.number().int().min(0).max(100_000).default(0), q: z.string().trim().max(200).optional(), vendorId: z.string().min(1).max(500).optional(), status: z.string().max(50).optional(), flag: z.string().max(50).optional() }).strict();
export const vendorExecutionQuerySchema = executionQuerySchema.extend({ sort: z.enum(["due_asc", "due_desc", "work_name_asc"]).optional() }).strict();
export const executionPortfolioQuerySchema = executionQuerySchema.extend({ projectScope: z.enum(["current", "all"]).default("all") }).strict();
export function executionDigest(value: unknown): string { return createHash("sha256").update(JSON.stringify(value)).digest("hex"); }
export function executionLocalDate(at: Date, timezone = "Asia/Kolkata"): string { return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at); }
export function nextExecutionDate(value: string): string { return new Date(Date.parse(`${value}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10); }
export function executionCutoff(localDate: string, time: string, timezone: string): Date {
  const desired = Date.parse(`${localDate}T${time}:00Z`);
  const formatter = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
  const wallTime = (instant: number) => {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(instant)).map(part => [part.type, part.value]));
    return Date.parse(`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}Z`);
  };
  const offsets = new Set<number>();
  // Sample both sides of a transition, including zones with non-hour DST shifts.
  for (let hours = -36; hours <= 36; hours += 6) {
    const instant = desired + hours * 3600000;
    offsets.add(wallTime(instant) - instant);
  }
  const candidates = [...offsets].map(offset => desired - offset);
  const exact = candidates.filter(instant => wallTime(instant) === desired);
  // An overlap uses its earlier occurrence. A gap shifts forward by the gap,
  // retaining the configured minutes rather than oscillating between offsets.
  if (exact.length) return new Date(Math.min(...exact));
  const after = candidates.filter(instant => wallTime(instant) > desired).sort((a, b) => wallTime(a) - wallTime(b) || a - b);
  if (!after.length) throw new RangeError("Reporting cutoff cannot be resolved in this timezone.");
  return new Date(after[0]!);
}
export function defaultExecutionPolicy(projectId: string, at = new Date()): ExecutionPolicy { return { projectId, version: 0, timezone: "Asia/Kolkata", reminderTime: "09:00", deadlineTime: "18:00", escalationTime: "19:00", effectiveDate: executionLocalDate(at) }; }
export function executionQuery(value: ExecutionQuery) { return executionQuerySchema.parse(value); }


/** Milestone counts intentionally overlap and are computed before user filters. */
export function vendorExecutionSummary(items: readonly ExecutionWork[]): VendorExecutionSummary {
  return { total: items.length, inProgress: items.filter(item => item.status === "in_progress").length,
    acknowledged: items.filter(item => item.acknowledgedAt !== null).length,
    scheduled: items.filter(item => item.schedule !== null).length };
}

/** Sort all matching rows before pagination; unknown effective dates stay last. */
export function sortVendorExecution(items: readonly ExecutionWork[], sort?: VendorExecutionSort): ExecutionWork[] {
  if (!sort) return [...items];
  const compareText = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
  return [...items].sort((a, b) => {
    let comparison = 0;
    if (sort === "work_name_asc") comparison = compareText(a.itemName.toLocaleLowerCase("en-IN"), b.itemName.toLocaleLowerCase("en-IN"));
    else {
      const aDue = a.schedule?.finishDate ?? (a.dateMode === "reference" ? undefined : a.proposedSchedule?.finishDate);
      const bDue = b.schedule?.finishDate ?? (b.dateMode === "reference" ? undefined : b.proposedSchedule?.finishDate);
      if (!aDue && bDue) return 1;
      if (aDue && !bDue) return -1;
      if (aDue && bDue) comparison = compareText(aDue, bDue) * (sort === "due_desc" ? -1 : 1);
    }
    return comparison || compareText(a.id, b.id);
  });
}

export const vendorProjectsQuerySchema = z.object({ q: z.string().trim().max(200).optional(), activity: z.enum(["all", "active"]).default("all"), limit: z.coerce.number().int().min(1).max(100).default(20), offset: z.coerce.number().int().min(0).max(1_000_000).default(0) }).strict();
export const vendorProjectWorkQuerySchema = vendorExecutionQuerySchema.omit({ vendorId: true }).strict();
export const executionDetailQuerySchema = z.object({ projectId: z.string().trim().min(1).max(500).optional() }).strict();

export const executionReportQuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(100).default(20), offset: z.coerce.number().int().min(0).max(100000).default(0), state: z.enum(["pending", "approved", "queried", "reply_pending", "unreviewed", "open"]).optional(), reportId: z.string().min(1).max(500).optional() }).strict();
