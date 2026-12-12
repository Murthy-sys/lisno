import type { ProjectCommitment, ProjectDeadlineSource } from "../contracts/project-deadlines.js";

type Row = Record<string, unknown>;
const row = (value: unknown): Row => value !== null && typeof value === "object" && !Array.isArray(value) ? value as Row : {};
const nonempty = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const isoInstantPattern = "^\\d{4}-\\d{2}-\\d{2}(?:T(?:[01]\\d|2[0-3]):[0-5]\\d(?::[0-5]\\d(?:\\.\\d{1,3})?)?(?:Z|[+-](?:[01]\\d|2[0-3]):[0-5]\\d))?$";
const isoInstant = new RegExp(isoInstantPattern, "u");

/** Reject null/numbers instead of converting absent commitments to the Unix epoch. */
function instant(value: unknown): string | null {
  if (!(value instanceof Date) && (typeof value !== "string" || !isoInstant.test(value))) return null;
  if (typeof value === "string") {
    const calendarDate = value.slice(0, 10);
    const calendarInstant = Date.parse(`${calendarDate}T00:00:00Z`);
    if (!Number.isFinite(calendarInstant) || new Date(calendarInstant).toISOString().slice(0, 10) !== calendarDate) return null;
  }
  const milliseconds = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(milliseconds) ? new Date(milliseconds).toISOString() : null;
}

export function projectCommitment(project: ProjectDeadlineSource | null | undefined): ProjectCommitment {
  const date = instant(project?.plannedEndAt);
  if (project?.plannedEndAt == null) return { status: "none", date: null, source: "none" };
  const evidence = row(project?.plannedEndProvenance);
  if (date && evidence.source === "manual" && instant(evidence.date) === date && instant(evidence.recordedAt) && nonempty(evidence.recordedById))
    return { status: "verified", date, source: "manual" };
  return { status: "unverified", date: null, source: "unknown" };
}

export function verifiedProjectCommitment(project: ProjectDeadlineSource | null | undefined): string | null {
  return projectCommitment(project).date;
}

/** Scheduling compares recorded absolute instants; timezone validity belongs to local-date presentation. */
export function executionProjectDeadlineDate(project: ProjectDeadlineSource | null | undefined): string | null {
  const timing = row(project?.executionTiming), duration = row(timing.duration);
  const start = instant(timing.startedAt), actual = instant(project?.actualStartAt), due = instant(timing.calculatedDueAt);
  return ["calculated", "tentative"].includes(String(duration.status)) && typeof duration.workdays === "number" &&
    Number.isSafeInteger(duration.workdays) && duration.workdays >= 0 && start !== null && start === actual && due !== null ? due : null;
}

export function operationalProjectDeadline(project: ProjectDeadlineSource | null | undefined): string | null {
  const dates = [verifiedProjectCommitment(project), executionProjectDeadlineDate(project)].filter((date): date is string => date !== null);
  return dates.sort()[0] ?? null;
}

/** Mongo counterparts return BSON Date|null and are safe for missing and malformed legacy values. */
type Expression = Record<string, unknown>;
const field = (prefix: string, name: string) => `${prefix === "$" || !prefix ? "$" : `${prefix.replace(/\.$/u, "")}.`}${name}`;
function mongoInstant(value: unknown): Expression {
  return { $cond: [
    { $or: [{ $eq: [{ $type: value }, "date"] }, { $regexMatch: { input: { $cond: [{ $eq: [{ $type: value }, "string"] }, value, ""] }, regex: isoInstantPattern } }] },
    { $convert: { input: value, to: "date", onError: null, onNull: null } }, null
  ] };
}
function mongoNonempty(value: unknown): Expression {
  return { $gt: [{ $strLenCP: { $trim: { input: { $cond: [{ $eq: [{ $type: value }, "string"] }, value, ""] } } } }, 0] };
}
export function mongoVerifiedProjectCommitmentExpression(prefix = "$"): Expression {
  const path = (name: string) => field(prefix, name);
  return { $let: { vars: { date: mongoInstant(path("plannedEndAt")), evidenceDate: mongoInstant(path("plannedEndProvenance.date")), recordedAt: mongoInstant(path("plannedEndProvenance.recordedAt")) }, in: {
    $cond: [{ $and: [{ $ne: ["$$date", null] }, { $eq: [path("plannedEndProvenance.source"), "manual"] }, { $eq: ["$$date", "$$evidenceDate"] }, { $ne: ["$$recordedAt", null] }, mongoNonempty(path("plannedEndProvenance.recordedById"))] }, "$$date", null]
  } } };
}
export function mongoExecutionProjectDeadlineExpression(prefix = "$"): Expression {
  const path = (name: string) => field(prefix, name);
  const workdays = { $convert: { input: path("executionTiming.duration.workdays"), to: "double", onError: null, onNull: null } };
  return { $let: { vars: { due: mongoInstant(path("executionTiming.calculatedDueAt")), start: mongoInstant(path("executionTiming.startedAt")), actual: mongoInstant(path("actualStartAt")), days: workdays }, in: {
    $cond: [{ $and: [
      { $in: [path("executionTiming.duration.status"), ["calculated", "tentative"]] },
      { $in: [{ $type: path("executionTiming.duration.workdays") }, ["double", "int", "long"]] },
      { $ne: ["$$days", null] }, { $gte: ["$$days", 0] }, { $lte: ["$$days", Number.MAX_SAFE_INTEGER] },
      { $eq: ["$$days", { $trunc: "$$days" }] }, { $ne: ["$$start", null] }, { $eq: ["$$start", "$$actual"] }, { $ne: ["$$due", null] }
    ] }, "$$due", null]
  } } };
}
export function mongoOperationalProjectDeadlineExpression(prefix = "$"): Expression {
  return { $let: { vars: { commitment: mongoVerifiedProjectCommitmentExpression(prefix), execution: mongoExecutionProjectDeadlineExpression(prefix) }, in: {
    $cond: [{ $eq: ["$$commitment", null] }, "$$execution", { $cond: [{ $eq: ["$$execution", null] }, "$$commitment", { $min: ["$$commitment", "$$execution"] }] }]
  } } };
}
