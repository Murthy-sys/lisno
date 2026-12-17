import type { SalesMeasure, SalesMetrics } from "../contracts/sales-performance.js";
import { LEAD_FIRST_CALL_WORKING_MINUTES } from "../contracts/lead-health.js";
import { addSalesWorkingMinutes } from "./lead-health.js";
import { evaluateActions } from "./action-evidence.js";
import { median } from "./lead-benchmarks.js";

export interface SalesPeriod {
  start: Date;
  end: Date;
  quarter: Date;
}
export interface SalesLead {
  _id: string;
  ownerId: string | null;
  projectId: string | null;
  createdAt: Date;
  nextAction?: string;
  nextActionSource?: string;
  nextActionAt: Date;
  stage: string;
  firstDraftIntake?: { at: Date; version: number; complete: boolean };
}
export interface StageEvidence {
  leadId: string;
  occurredAt: Date;
  toStage: string;
  source: string;
  actorId: string;
  salesOwnerId?: string | null;
  _id?: string;
  initialActionType?: string;
  initialDueAt?: Date;
  intakeVersion?: number;
  intakeComplete?: boolean;
}
export interface Touch {
  leadId: string;
  actorId: string;
  occurredAt: Date;
  type: string;
  outcome: string | null;
  _id?: string;
  nextActionType?: string | null;
  nextActionAt?: Date | null;
}
export interface Publication {
  leadId: string;
  estimateId: string;
  createdAt: Date;
  estimateVersion: number;
  estimateSnapshot: { total: number; totalPaise?: number };
  salesApproval?: { actorId: string };
}
export interface SalesHistory {
  lead: SalesLead;
  stages: StageEvidence[];
  touches: Touch[];
  publications: Publication[];
  assignments?: { at: Date; ownerId: string | null }[];
  assignedTo: string | null;
  assignedAt: Date | null;
}
export interface Rating {
  ownerId: string | null;
  clarity: number;
  knowledge: number;
}

const measure = (): SalesMeasure => ({ passed: 0, total: 0, pending: 0, unavailable: 0, latestAt: null });
const day = 86_400_000;
function record(metric: SalesMeasure, at: Date | null, status: boolean | "pending" | "unavailable") {
  if (typeof status === "boolean") {
    metric.total++;
    if (status) metric.passed++;
  } else metric[status]++;
  if (at && (!metric.latestAt || at.toISOString() > metric.latestAt)) metric.latestAt = at.toISOString();
}

function processEvidence(row: SalesHistory, result: SalesMetrics["process"], end: Date) {
  const { lead, touches, stages, publications } = row;
  const start = stages.find((s) => s.source === "initiation");
  const call = touches.find((t) => t.type === "call" && t.occurredAt >= lead.createdAt);
  const deadline = addSalesWorkingMinutes(lead.createdAt, LEAD_FIRST_CALL_WORKING_MINUTES);
  record(
    result.firstCall,
    call?.occurredAt ?? lead.createdAt,
    call ? call.occurredAt <= deadline : !start ? "unavailable" : end <= deadline ? "pending" : false,
  );

  const initial = start?.initialDueAt ?? (lead.nextActionSource === "initiation" ? lead.nextActionAt : null);
  const type = start?.initialActionType ?? (lead.nextActionSource === "initiation" ? lead.nextAction : undefined);
  if (!initial) record(result.nextAction, null, "unavailable");
  for (const row of evaluateActions({
    initial: initial ? { id: start?._id ?? lead._id, type, due: initial } : undefined,
    sends: publications.map(p => ({ id: p.estimateId + ":" + p.estimateVersion, at: p.createdAt }))
  }, touches, end)) {
    record(result.nextAction, row.at ?? row.due,
      row.status === "pending" || row.status === "unavailable" ? row.status : row.status === "met");
  }

  const transition = stages.find((s) => s.toStage === "estimate_in_progress");
  const draft = lead.firstDraftIntake;
  const first =
    draft && draft.at <= end && (!transition || draft.at < transition.occurredAt)
      ? { occurredAt: draft.at, intakeComplete: draft.complete, intakeVersion: draft.version }
      : transition;
  const published = publications[0]?.createdAt;
  record(
    result.intake,
    first?.occurredAt ?? null,
    first?.intakeVersion === 1 &&
      typeof first.intakeComplete === "boolean" &&
      (!published || first.occurredAt <= published)
      ? first.intakeComplete
      : first ||
          published ||
          !start ||
          ["won", "lost", "estimate_sent", "negotiation", "estimate_in_progress"].includes(lead.stage)
        ? "unavailable"
        : "pending",
  );
  const visit = touches.find(completedVisit)?.occurredAt;
  record(
    result.visitToEstimate,
    published ?? visit ?? null,
    !visit || (published && published < visit)
      ? "unavailable"
      : published
        ? +published - +visit <= 3 * day
        : +end - +visit <= 3 * day
          ? "pending"
          : false,
  );
}

const completedVisit = (touch: Touch) =>
  touch.type === "site_visit" && ["reached", "asked_for_time"].includes(touch.outcome ?? "");

/** Histories are ordered oldest first and restricted to the reporting cut-off. Live health uses the current owner. */
function ownerAt(row: SalesHistory, at: Date) {
  let owner = row.assignedAt && row.assignedAt <= at ? row.assignedTo : null;
  for (const change of row.assignments ?? []) if (change.at <= at) owner = change.ownerId;
  return owner;
}

export function winOwner(row: SalesHistory) {
  const win = row.stages.at(-1);
  if (!win || win.toStage !== "won") return null;
  return win.salesOwnerId !== undefined ? win.salesOwnerId : ownerAt(row, win.occurredAt);
}

export function salesMetrics(
  ids: Set<string>,
  rows: SalesHistory[],
  ratings: Rating[],
  contracts: Map<string, number>,
  period: SalesPeriod,
): SalesMetrics {
  const result: SalesMetrics = {
    assigned: 0,
    won: 0,
    visits: 0,
    estimates: 0,
    estimateValuePaise: 0,
    medianDaysToWin: null,
    wonValuePaise: 0,
    missingWonValues: 0,
    health: { green: 0, amber: 0, red: 0, unknown: 0 },
    feedback: { count: 0, average: null },
    process: { firstCall: measure(), nextAction: measure(), intake: measure(), visitToEstimate: measure() },
  };
  const wonProjects = new Set<string>();
  const durations: number[] = [];
  for (const row of rows) {
    const { lead, assignedAt, assignedTo, stages, touches, publications } = row;
    const last = stages.at(-1);
    const won = last?.toStage === "won" ? last : null;
    const winner = winOwner(row);
    const changed = row.assignments?.some(a => a.at >= period.start && a.at <= period.end && a.ownerId && ids.has(a.ownerId));
    if (changed || (assignedAt && assignedAt >= period.start && assignedAt <= period.end && assignedTo && ids.has(assignedTo))) {
      result.assigned++;
      if (won && winner && ids.has(winner)) result.won++;
      processEvidence(row, result.process, period.end);
    }
    if (won && winner && ids.has(winner)) {
      if (won.occurredAt >= period.start && won.occurredAt >= lead.createdAt)
        durations.push((+won.occurredAt - +lead.createdAt) / day);
      if (won.occurredAt >= period.quarter && (!lead.projectId || !wonProjects.has(lead.projectId))) {
        if (lead.projectId) wonProjects.add(lead.projectId);
        const value = lead.projectId ? contracts.get(lead.projectId) : undefined;
        if (value == null) result.missingWonValues++;
        else result.wonValuePaise += value;
      }
    }
    result.visits += touches.filter(
      (t) => t.occurredAt >= period.start && completedVisit(t) && ids.has(t.actorId),
    ).length;
    const versions = new Set<string>();
    const latest = new Map<string, Publication>();
    for (const item of publications) {
      const key = item.estimateId + ":" + item.estimateVersion;
      if (versions.has(key)) continue;
      versions.add(key);
      if (item.createdAt >= period.start) latest.set(item.estimateId, item);
    }
    for (const item of latest.values()) {
      const owner = item.salesApproval?.actorId ?? ownerAt(row, item.createdAt);
      if (!owner || !ids.has(owner)) continue;
      result.estimates++;
      result.estimateValuePaise += item.estimateSnapshot.totalPaise ?? Math.round(item.estimateSnapshot.total * 100);
    }
  }
  const days = median(durations);
  result.medianDaysToWin = days === null ? null : Math.round(days * 10) / 10;
  const selected = ratings.filter((r) => r.ownerId && ids.has(r.ownerId));
  result.feedback.count = selected.length;
  if (selected.length)
    result.feedback.average =
      Math.round((50 * selected.reduce((sum, r) => sum + r.clarity + r.knowledge, 0)) / selected.length) / 100;
  return result;
}

export function processEligibilityBps(completeScoreBps: number | null) {
  if (completeScoreBps === null) return null;
  if (!Number.isInteger(completeScoreBps) || completeScoreBps < 0 || completeScoreBps > 10000)
    throw new RangeError("Invalid process score");
  return completeScoreBps < 6000 ? 0 : completeScoreBps;
}
export function feedbackEligibilityBps(average: number) {
  return average >= 4.5 ? 10000 : average >= 4 ? 7500 : average >= 3.5 ? 5000 : 0;
}
export function contribution(m: SalesMeasure, weight: number) {
  return {
    ...m,
    pointsBps: m.total && !m.pending && !m.unavailable ? Math.round((weight * 100 * m.passed) / m.total) : null,
  };
}
export function projectProcess(row: SalesHistory, end: Date) {
  const result = { firstCall: measure(), nextAction: measure(), intake: measure(), visitToEstimate: measure() };
  processEvidence(row, result, end);
  return {
    firstCall: contribution(result.firstCall, 20),
    nextAction: contribution(result.nextAction, 25),
    intake: contribution(result.intake, 15),
    visitToEstimate: contribution(result.visitToEstimate, 20),
  };
}
