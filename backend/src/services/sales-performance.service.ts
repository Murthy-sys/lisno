import { qualifiedSends } from "./estimate-evidence.js";
import { salesLedger } from "./sales-ledger.service.js";
import type { SalesPerformanceReport } from "../contracts/sales-performance.js";
import { indiaLocalDate } from "../domain/chat-hours.js";
import { addIndiaDays, indiaDateStart } from "../domain/lead-follow-up.js";
import {
  salesMetrics,
  winOwner,
  type SalesLead,
  type SalesHistory,
  type Rating,
  type Touch,
  type StageEvidence,
} from "../domain/sales-performance.js";
import { ApiError } from "../middleware/errors.js";
import { AuditEventModel } from "../models/AuditEvent.js";
import { EstimateClientReviewRoundModel } from "../models/EstimateClientReviewRound.js";
import { LeadModel } from "../models/Lead.js";
import { LeadActivityModel } from "../models/LeadActivity.js";
import { LeadStageTransitionModel } from "../models/LeadStageTransition.js";
import { SalesFeedbackModel } from "../models/SalesFeedback.js";
import { UserModel } from "../models/User.js";
import type { AppRepository } from "../repositories/types.js";
import type { PublicUser } from "./auth.service.js";
import { forbidden, requireActor } from "./workflow.js";

export interface ReportQuery {
  from?: string;
  to?: string;
  employeeId?: string;
}

export function reportingPeriod(query: ReportQuery, now: Date) {
  const today = indiaLocalDate(now);
  const to = query.to ?? today;
  const from = query.from ?? to.slice(0, 7) + "-01";
  const start = indiaDateStart(from);
  const end = new Date(Math.min(+now, +indiaDateStart(addIndiaDays(to, 1)) - 1));
  if (from > to || to > today || +end - +start >= 366 * 86400000)
    throw new ApiError(400, "VALIDATION_ERROR", "Choose up to 366 days ending today or earlier.");
  const month = Math.floor((Number(to.slice(5, 7)) - 1) / 3) * 3 + 1;
  const quarterStart = to.slice(0, 5) + String(month).padStart(2, "0") + "-01";
  return { from, to, quarterStart, start, end, quarter: indiaDateStart(quarterStart) };
}

function group<T extends { leadId: string }>(items: T[]) {
  const map = new Map<string, T[]>();
  for (const item of items) {
    if (!map.has(item.leadId)) map.set(item.leadId, []);
    map.get(item.leadId)!.push(item);
  }
  return map;
}

// Bound the related-event fanout. Read only the fields needed for scoring, never notes or recipient details.
async function histories(leads: SalesLead[], end: Date, sales: Set<string>): Promise<SalesHistory[]> {
  const leadId = { $in: leads.map((l) => l._id) };
  const occurredAt = { $lte: end };
  const [stages, touches, publications, created] = await Promise.all([
    LeadStageTransitionModel.find({ leadId, occurredAt })
      .sort({ leadId: 1, occurredAt: 1, _id: 1 })
      .lean<StageEvidence[]>(),
    LeadActivityModel.find({ leadId, occurredAt })
      .select("leadId actorId occurredAt type outcome nextActionType nextActionAt")
      .sort({ leadId: 1, occurredAt: 1, _id: 1 })
      .lean<Touch[]>(),
    qualifiedSends(leadId.$in, end),
    AuditEventModel.find({ entityType: "lead", entityId: leadId, action: { $in: ["lead_created", "lead_updated"] }, occurredAt })
      .select("entityId action actorId occurredAt oldValues.ownerId newValues.ownerId newValues.assignmentKey")
      .sort({ entityId: 1, occurredAt: 1, _id: 1 })
      .lean<Array<{ _id: string; action: string; entityId: string; actorId: string; occurredAt: Date; oldValues?: { ownerId?: string | null }; newValues?: { ownerId?: string | null; assignmentKey?: string } }>>(),
  ]);
  const timeline = group(stages),
    activities = group(touches),
    sent = group(publications);
  const ownership = group(created.map(c => ({ ...c, leadId: c.entityId })));
  return leads.map((lead) => {
    const events = timeline.get(lead._id) ?? [];
    const start = events.find((s) => s.source === "initiation");
    const history = ownership.get(lead._id) ?? [];
    const audit = history.find(c => c.action === "lead_created");
    // A self-created lead can predate explicit owner capture. Never attribute an admin-created lead to its creator.
    const actor = audit?.actorId ?? start?.actorId;
    const assignedTo =
      start?.salesOwnerId !== undefined
        ? start.salesOwnerId
        : audit?.newValues?.ownerId !== undefined
          ? audit.newValues.ownerId
          : actor && sales.has(actor)
            ? actor
            : null;
    const assignments: { at: Date; ownerId: string | null }[] = [];
    const keys = new Set<string>();
    let previous = assignedTo;
    for (const event of history) {
      const ownerId = event.newValues?.ownerId;
      const key = event.newValues?.assignmentKey ?? event._id;
      if (event.action !== "lead_updated" || ownerId === undefined || keys.has(key)) continue;
      keys.add(key);
      if (ownerId === previous || event.oldValues?.ownerId === ownerId) continue;
      assignments.push({ at: event.occurredAt, ownerId });
      previous = ownerId;
    }
    return {
      lead,
      assignments,
      assignedTo,
      assignedAt: start?.occurredAt ?? audit?.occurredAt ?? null,
      stages: events,
      touches: activities.get(lead._id) ?? [],
      publications: sent.get(lead._id) ?? [],
    };
  });
}

export async function salesPerformance(
  repository: AppRepository,
  actor: PublicUser,
  query: ReportQuery,
  now: Date,
): Promise<SalesPerformanceReport> {
  await requireActor(repository, actor);
  const team = actor.role === "super_admin";
  if (!team && (actor.role !== "estimator_sales" || query.employeeId !== undefined)) forbidden();
  const period = reportingPeriod(query, now);
  const users = await UserModel.find({ role: "estimator_sales", ...(team ? {} : { _id: actor.id }) })
    .select("_id name")
    .sort({ name: 1, _id: 1 })
    .lean<Array<{ _id: string; name: string }>>();
  const employees = users.map((u) => ({ id: u._id, name: u.name }));
  const selected = employees.filter((e) => !query.employeeId || e.id === query.employeeId);
  if (!selected.length) forbidden();
  const ids = new Set(selected.map((e) => e.id));
  const range = { $gte: period.start, $lte: period.end };
  const owners = { $in: [...ids] };
  // Admin filters apply to event attribution. Only personal access requires continued ownership.
  const leadScope = team ? {} : { ownerId: owners };
  const [assigned, created, won, visits, sent, ratings, health] = await Promise.all([
    AuditEventModel.find({ entityType: "lead", action: { $in: ["lead_created", "lead_updated"] },
      "newValues.ownerId": owners, occurredAt: range }).distinct("entityId"),
    LeadModel.find({ ...leadScope, createdAt: range }).distinct("_id"),
    LeadStageTransitionModel.find({
      toStage: "won",
      occurredAt: { ...range, $gte: new Date(Math.min(+period.start, +period.quarter)) },
    }).distinct("leadId"),
    LeadActivityModel.find({ actorId: owners, type: "site_visit", occurredAt: range }).distinct("leadId"),
    EstimateClientReviewRoundModel.find({ $or: [{ portalAvailableAt: range }, { deliveredAt: range, deliveryStatus: "sent" }] }).distinct("leadId"),
    SalesFeedbackModel.find({ ownerId: owners, submittedAt: range })
      .select("ownerId clarity knowledge")
      .lean<Rating[]>(),
    LeadModel.aggregate<{ _id: { owner: string; band: "green" | "amber" | "red" | "unknown" }; count: number }>([
      { $match: { ownerId: owners, stage: { $nin: ["won", "lost", "nurture"] } } },
      { $group: { _id: { owner: "$ownerId", band: { $ifNull: ["$health.band", "unknown"] } }, count: { $sum: 1 } } },
    ]),
  ]);
  const candidates = [...new Set([...assigned, ...created, ...won, ...visits, ...sent])];
  const records: SalesHistory[] = [];
  for (let i = 0; i < candidates.length; i += 250) {
    const leads = await LeadModel.find({ ...leadScope, _id: { $in: candidates.slice(i, i + 250) } })
      .select("ownerId projectId createdAt nextActionSource nextAction nextActionAt stage +firstDraftIntake")
      .lean<SalesLead[]>();
    records.push(...(await histories(leads, period.end, ids)));
  }
  const projects = [
    ...new Set(
      records.flatMap((r) => {
        const won = r.stages.at(-1);
        const owner = winOwner(r);
        return owner && ids.has(owner) && r.lead.projectId && won?.toStage === "won" && won.occurredAt >= period.quarter
          ? [r.lead.projectId] : [];
      }),
    ),
  ];
  const values = await repository.listApprovedContractTotalPaiseByProject(projects);
  const metrics = (scope: Set<string>) => {
    const result = salesMetrics(scope, records, ratings, values, period);
    for (const row of health) if (scope.has(row._id.owner)) result.health[row._id.band] += row.count;
    return result;
  };
  return {
    from: period.from,
    to: period.to,
    quarterStart: period.quarterStart,
    asOf: now.toISOString(),
    employees,
    ledger: await salesLedger(records, period, ids, team, team && !query.employeeId),
    totals: metrics(ids),
    rows: selected.map((e) => ({ employeeId: e.id, name: e.name, ...metrics(new Set([e.id])) })),
    unattributed: team && !query.employeeId ? records.filter((r) => !(r.assignedTo && ids.has(r.assignedTo)) && !r.assignments?.some(a => a.ownerId && ids.has(a.ownerId))).length : 0,
  };
}
