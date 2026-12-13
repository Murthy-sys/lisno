import { operationalProjectDeadline, mongoOperationalProjectDeadlineExpression } from "../domain/project-deadlines.js";
import type { DashboardHeadlineCounts, DashboardHeadlineObservation } from "../contracts/super-admin-dashboard.js";
import { HEADLINE_DEFINITION_VERSION, headlineObservationSlot, unavailableHeadlineCounts } from "../domain/dashboard-headline-history.js";
import { DashboardHeadlineObservationModel } from "../models/DashboardHeadlineObservation.js";
import { ProjectModel } from "../models/Project.js";
import type { ProjectRecord } from "./types.js";

export function memoryHeadlineCounts(projects: readonly ProjectRecord[], observedAt: string): Record<keyof DashboardHeadlineCounts, number> {
  return { total: projects.length, completed: projects.filter(p => p.status === "completed").length,
    active: projects.filter(p => p.status === "active").length, onHold: projects.filter(p => p.status === "on_hold").length,
    liveOverdue: projects.filter(p => { const deadline = operationalProjectDeadline(p); return p.status !== "completed" && deadline !== null && new Date(deadline) < new Date(observedAt); }).length };
}
export async function collectMongoHeadlineObservation(observedAt: string): Promise<void> {
  const slot = headlineObservationSlot(observedAt); const id = `${HEADLINE_DEFINITION_VERSION}:${slot}`;
  if (await DashboardHeadlineObservationModel.exists({ _id: id })) return;
  let counts: DashboardHeadlineCounts; let reason: "source_unavailable" | null = null;
  try {
    const [row] = await ProjectModel.aggregate<DashboardHeadlineCounts>([{ $group: {
      _id: null, ...mongoHeadlineCountFields(new Date(observedAt))
    } }]).readConcern("snapshot").exec();
    counts = row ? { total: row.total, completed: row.completed, active: row.active, onHold: row.onHold, liveOverdue: row.liveOverdue } : { total: 0, completed: 0, active: 0, onHold: 0, liveOverdue: 0 };
  } catch { counts = unavailableHeadlineCounts(); reason = "source_unavailable"; }
  try {
    await DashboardHeadlineObservationModel.updateOne({ _id: id }, { $setOnInsert: { definitionVersion: HEADLINE_DEFINITION_VERSION, slot, observedAt, counts, reason } }, { upsert: true });
  } catch (error) { if ((error as { code?: number }).code !== 11000) throw error; }
  if (reason) throw new Error("Dashboard headline source unavailable.");
}
export async function listMongoHeadlineObservations(startAt: string, endAt: string): Promise<DashboardHeadlineObservation[]> {
  // The built-in unique _id index provides a bounded version/hour range without rollout-dependent indexes.
  const rows = await DashboardHeadlineObservationModel.find({ _id: { $gte: `${HEADLINE_DEFINITION_VERSION}:${headlineObservationSlot(startAt)}`, $lte: `${HEADLINE_DEFINITION_VERSION}:${headlineObservationSlot(endAt)}` }, observedAt: { $gte: startAt, $lte: endAt } }).sort({ _id: 1 }).limit(24 * 731).lean();
  return rows.map(row => ({ definitionVersion: HEADLINE_DEFINITION_VERSION, slot: row.slot, observedAt: row.observedAt, counts: row.counts, reason: row.reason }));
}

export function mongoHeadlineCountFields(observedAt: Date) {
  return {
    total: { $sum: 1 },
    completed: { $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] } },
    active: { $sum: { $cond: [{ $eq: ["$status", "active"] }, 1, 0] } },
    onHold: { $sum: { $cond: [{ $eq: ["$status", "on_hold"] }, 1, 0] } },
    liveOverdue: { $sum: { $cond: [{ $and: [{ $ne: ["$status", "completed"] }, { $ne: [mongoOperationalProjectDeadlineExpression(), null] }, { $lt: [mongoOperationalProjectDeadlineExpression(), observedAt] }] }, 1, 0] } }
  };
}
