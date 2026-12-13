import { createHash } from "node:crypto";
import type { ClientSession } from "mongoose";
import { ProjectManagerWorkflowQueryModel } from "../../models/ProjectManagerWorkflow.js";
import { ProjectManagerEventModel } from "../../models/ProjectManagerEvent.js";
import { ProjectManagerEvidenceModel } from "../../models/ProjectManagerEvidence.js";
import { ProjectPurchaseOrderModel } from "../../models/ProjectPurchaseOrder.js";
import { UserModel } from "../../models/User.js";
import type { PublicUser } from "../auth.service.js";
import type { FileStorage } from "../../storage/storage.js";
import { pmConflict, pmMissing, pmTransaction, requirePMProject } from "./common.js";

/** Only the current assigned recipient, raiser and assigned PM can inspect a query. */
export function createPMWorkflowQueryReader(storage: FileStorage) {
  async function authorize(actor: PublicUser, projectId: string, queryId: string, session: ClientSession) {
    await requirePMProject(actor, projectId, session, false, ["site_manager", "designer", "procurement", "finance_head", "vendor", "client", "design_manager", "design_head"]);
    const row = await ProjectManagerWorkflowQueryModel.findOne({ _id: queryId, projectId }).session(session).lean();
    if (!row || (actor.role !== "site_manager" && row.assignedToId !== actor.id && row.raisedById !== actor.id)) pmMissing();
    if (actor.role === "vendor" && !await ProjectPurchaseOrderModel.exists({ projectId, vendorId: actor.vendorId, approvedRevisionId: { $ne: null }, cancelledAt: null }).session(session)) pmMissing();
    return row;
  }
  return {
    read(actor: PublicUser, projectId: string, queryId: string) {
      return pmTransaction(async session => {
        const row = await authorize(actor, projectId, queryId, session);
        const people = await UserModel.find({ _id: { $in: [row.assignedToId, row.raisedById] } }).select({ _id: 1, name: 1 }).session(session).lean();
        const events = await ProjectManagerEventModel.find({ projectId, family: "stage_workflow", $or: [{ "result.queries": { $elemMatch: { id: queryId } } }] }).sort({ occurredAt: 1, version: 1 }).session(session).lean();
        let lastVersion = 0;
        const history = events.flatMap(event => {
          const query = event.result?.queries?.find((item: { id: string }) => item.id === queryId);
          if (!query || query.version === lastVersion) return [];
          lastVersion = query.version;
          return [{ id: String(event._id), action: event.action, actorName: event.actorName, at: new Date(event.occurredAt).toISOString(), reason: event.reason ?? null }];
        });
        return { query: { id: String(row._id), version: row.version, title: row.title, description: row.description, category: row.category,
          raisedById: row.raisedById, assignedToId: row.assignedToId, priority: row.priority, mandatory: row.mandatory, status: row.status,
          evidenceIds: row.evidenceIds, dependencyIds: row.dependencyIds, sourceId: row.sourceId, resolutionRemarks: row.resolutionRemarks, createdAt: row.createdAt, resolvedAt: row.resolvedAt },
          assignedToName: people.find(person => String(person._id) === row.assignedToId)?.name ?? "Unavailable", raisedByName: people.find(person => String(person._id) === row.raisedById)?.name ?? "Unavailable", history };
      });
    },
    async evidence(actor: PublicUser, projectId: string, queryId: string, evidenceId: string) {
      const file = await pmTransaction(async session => {
        const query = await authorize(actor, projectId, queryId, session);
        if (!query.evidenceIds.includes(evidenceId)) pmMissing();
        const record = await ProjectManagerEvidenceModel.findOne({ _id: evidenceId, projectId, entityId: queryId }).session(session).lean();
        if (!record) pmMissing();
        const bytes = await storage.read(record.storageReference);
        if (bytes.byteLength !== record.byteSize || createHash("sha256").update(bytes).digest("hex") !== record.sha256) pmConflict("Query evidence no longer matches its recorded file.");
        return { bytes, filename: record.originalFilename, mimeType: record.mimeType };
      });
      await pmTransaction(async session => { const query = await authorize(actor, projectId, queryId, session); if (!query.evidenceIds.includes(evidenceId)) pmMissing(); });
      return file;
    }
  };
}
