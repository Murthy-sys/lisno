import mongoose, { type mongo } from "mongoose";
import { ApiError } from "../middleware/errors.js";

const reason = "Main Line inspection scheduling is unavailable until database preparation is verified. Contact an administrator.";
function matches(index: mongo.IndexDescriptionInfo, name: string, key: object, filter?: object) {
  return index.name === name && JSON.stringify(index.key) === JSON.stringify(key) && index.unique === true
    && JSON.stringify(index.partialFilterExpression) === JSON.stringify(filter) && !index.sparse && !index.hidden
    && !index.collation && index.expireAfterSeconds === undefined && !index.prepareUnique;
}
export function inspectionScopeIndexesReady(visits: mongo.IndexDescriptionInfo[], schedules: mongo.IndexDescriptionInfo[]): boolean {
  return !visits.some(index => index.name === "projectId_1_inspectedAt_1"
    || (index.unique && JSON.stringify(index.key) === JSON.stringify({ projectId: 1, inspectedAt: 1 })))
    && visits.some(index => matches(index, "inspection_original_scope_time", { projectId: 1, scopeId: 1, inspectedAt: 1 }, { isOriginal: true }))
    && visits.some(index => matches(index, "projectId_1_rootVisitId_1_revision_1", { projectId: 1, rootVisitId: 1, revision: 1 }))
    && visits.some(index => matches(index, "projectId_1_slotId_1", { projectId: 1, slotId: 1 }, { slotId: { $type: "string" }, isOriginal: true }))
    && schedules.some(index => matches(index, "inspection_schedule_item_scope", { projectId: 1, scopeId: 1 }, { scopeId: { $type: "string" } }));
}

/** Metadata-only read, outside transactions. Cutover must quiesce writers; do not cache success. */
export async function readInspectionScopeWriteAvailability(): Promise<{ available: boolean; reason: string | null }> {
  if (!mongoose.connection.db) return { available: false, reason };
  try {
    const [visits, schedules] = await Promise.all([
      mongoose.connection.db.collection("procurementinspectionvisits").listIndexes().toArray(),
      mongoose.connection.db.collection("procurementinspectionschedules").listIndexes().toArray()
    ]);
    return inspectionScopeIndexesReady(visits, schedules) ? { available: true, reason: null } : { available: false, reason };
  } catch { return { available: false, reason }; }
}
export async function assertInspectionScopeIndexesReady(): Promise<void> {
  const availability = await readInspectionScopeWriteAvailability();
  if (!availability.available) throw new ApiError(503, "PROCUREMENT_INSPECTION_INDEXES_UNAVAILABLE", availability.reason!);
}
