import type { ClientSession } from "mongoose";
import type { MaterialVerificationItem, MaterialVerificationPage, MaterialVerificationResult } from "../contracts/material-verification.js";
import type { LifecycleBlocker } from "../contracts/procurement-lifecycle.js";
import { MATERIAL_VERIFICATION_ACTION, MATERIAL_VERIFICATION_ROLES, materialVerificationQuerySchema,
  materialVerificationResultSchema, type MaterialVerificationRole } from "../domain/material-verification.js";
import { lcConflict, lcId, lcMissing, lcNewId, lcPage, lcParse } from "../domain/procurement-lifecycle.js";
import { ProjectPurchaseOrderModel } from "../models/ProjectPurchaseOrder.js";
import type { PublicUser } from "./auth.service.js";
import { readProjectSnagOwners } from "./project-manager/client.js";
import { recordLifecycleFindingInSession, type FindingsDependencies } from "./procurement-findings.service.js";
import { readLifecycleSource } from "./procurement-lifecycle/source.js";
import { requireLifecycleProject } from "./procurement-lifecycle/access.js";
import { assertLifecycleEvidence } from "./procurement-lifecycle/evidence.js";
import {
  materialVerificationDigest, readCurrentMaterialVerifications, readMaterialVerificationResults, requireCurrentMaterialVerification,
  type CurrentMaterialVerification
} from "./procurement-lifecycle/material-verification-source.js";
import { lcRunCommand, lcTransaction } from "./procurement-lifecycle/transaction.js";

import { resolveLifecycleItemScope } from "./procurement-lifecycle/item-scope.js";
import { readScopeIssuedLines, matchesScopeIssuedLine } from "./procurement-lifecycle/item-scope-issued.js";

function stageIsLate(stage: CurrentMaterialVerification["check"]["stage"], performedAt: string, deliveryRecordedAt: string | null) {
  return stage === "before_delivery" && Boolean(deliveryRecordedAt && Date.parse(performedAt) >= Date.parse(deliveryRecordedAt));
}

function currentStatus(row: CurrentMaterialVerification, latest?: MaterialVerificationResult): MaterialVerificationItem["status"] {
  if (!row.check.eligibleRoles.length) return "owners_required";
  if (row.check.stage === "after_delivery" && !row.deliveryRecordedAt) return "awaiting_delivery";
  return latest ? (latest.result === "pass" ? "passed" : "failed") : "pending";
}

export async function readMaterialVerificationReadiness(projectId: string, session: ClientSession) {
  const current = await readCurrentMaterialVerifications(projectId, session);
  const results = await readMaterialVerificationResults(projectId, session, current.map(row => row.check.id));
  const blockers: LifecycleBlocker[] = [];
  const resultIds: string[] = [];
  for (const row of current) {
    const latest = results.get(row.check.id)?.[0];
    const status = currentStatus(row, latest);
    if (latest) resultIds.push(latest.id);
    if (status === "passed") continue;
    const before = row.check.stage === "before_delivery";
    const label = before ? "Before-delivery verification" : "After-delivery verification";
    const description = `${row.check.description} (${row.check.orderNumber})`;
    const message = status === "owners_required" ? `${label}: configure responsible roles and reconcile issued scope for ${description}.`
      : status === "awaiting_delivery" ? `${label}: record delivery receipt for ${description}.`
        : status === "failed" ? `${label}: resolve the failed check for ${description} and record a correction.`
          : `${label}: record a result for ${description}.`;
    blockers.push({ code: `MATERIAL_VERIFICATION_${status.toUpperCase()}`, message,
      tab: before ? "progress" : "handover", entityId: row.check.id });
  }
  return { blockers, resultIds, sourceDigest: current.length ? materialVerificationDigest(current) : null };
}

export function createMaterialVerificationService(deps: FindingsDependencies) {
  const now = deps.now ?? (() => new Date());

  async function list(actor: PublicUser, projectId: string, input: unknown = {}): Promise<MaterialVerificationPage> {
    const { limit, offset, stage, scopeId } = lcParse(materialVerificationQuerySchema, input);
    return lcTransaction(async session => {
      const project = await requireLifecycleProject(actor, projectId, session, false, MATERIAL_VERIFICATION_ROLES);
      const scope = await resolveLifecycleItemScope(projectId, scopeId, session);
      const lines = scope ? await readScopeIssuedLines(scope, session) : null;
      const current = await readCurrentMaterialVerifications(projectId, session);
      const results = await readMaterialVerificationResults(projectId, session);
      const rows = new Map<string, MaterialVerificationItem>();
      for (const row of current) {
        const history = results.get(row.check.id) ?? [];
        const latest = history[0];
        const status = currentStatus(row, latest);
        const before = row.check.stage === "before_delivery";
        rows.set(row.check.id, { ...row.check, deliveryRecordedAt: row.deliveryRecordedAt, version: latest?.version ?? 0, status,
          late: Boolean(before && row.deliveryRecordedAt && (!latest || stageIsLate(row.check.stage, latest.performedAt, row.deliveryRecordedAt))),
          canRecord: project.status !== "completed" && row.check.eligibleRoles.some(role => role === actor.role) &&
            (before || row.deliveryRecordedAt !== null), results: history });
      }
      for (const [checkId, history] of results) {
        const latest = history[0];
        if (latest && !rows.has(checkId)) rows.set(checkId, { ...latest.check,
          deliveryRecordedAt: latest.deliveryRecordedAt, version: latest.version, status: "historical",
          late: latest.late, canRecord: false, results: history });
      }
      const matching = [...rows.values()].filter(row => (!stage || row.stage === stage) && (!lines || matchesScopeIssuedLine(row, lines)));
      return { projectId, ...(scope ? { scope } : {}), sourceDigest: materialVerificationDigest(current), items: matching.slice(offset, offset + limit),
        limit, offset, total: matching.length,
        findingOwners: matching.some(item => item.canRecord) ? await readProjectSnagOwners(project, session) : [] };
    });
  }

  async function record(actor: PublicUser, projectId: string, checkId: string, value: unknown): Promise<MaterialVerificationResult> {
    const input = lcParse(materialVerificationResultSchema, value);
    return lcRunCommand(deps, actor, projectId, input, MATERIAL_VERIFICATION_ACTION, MATERIAL_VERIFICATION_ROLES, async session => {
      const rows = await readCurrentMaterialVerifications(projectId, session);
      const current = await requireCurrentMaterialVerification(actor, projectId, checkId, session, rows);
      const scope = await resolveLifecycleItemScope(projectId, input.scopeId, session, true);
      if (scope && !matchesScopeIssuedLine(current.check, await readScopeIssuedLines(scope, session))) lcMissing();
      if (materialVerificationDigest(rows) !== input.sourceDigest) lcConflict("Issued materials or the delivery receipt changed. Refresh before recording.");
      const prior = (await readMaterialVerificationResults(projectId, session, [checkId])).get(checkId)?.[0];
      if ((prior?.version ?? 0) !== input.expectedVersion) lcConflict("This verification has a newer result. Refresh before recording.");
      if (prior ? !input.correctionReason : input.correctionReason) lcConflict(prior ?
        "Enter a reason to append a correction to this verification." : "Record the initial result before appending a correction.");

      const { check, deliveryRecordedAt } = current;
      const at = now();
      const performedAt = new Date(input.performedAt);
      if (!Number.isFinite(performedAt.getTime()) || performedAt > at || performedAt < new Date(check.issuedAt)) {
        lcConflict("Verification must occur after the order is issued and cannot be in the future.");
      }
      if (check.stage === "after_delivery" && deliveryRecordedAt && performedAt < new Date(deliveryRecordedAt)) {
        lcConflict("After-delivery verification must occur after the delivery receipt is recorded.");
      }
      const order = await ProjectPurchaseOrderModel.updateOne({
        projectId, _id: check.orderId, approvedRevisionId: check.orderRevisionId, cancelledAt: null
      }, { $inc: { accessAuthorityEpoch: 1 } }, { session, timestamps: false });
      if (order.matchedCount !== 1) lcConflict("The issued order changed. Refresh before recording.");
      await assertLifecycleEvidence(projectId, checkId, input.evidenceIds, session, "material_verification");
      const id = lcNewId("material-verification-result");
      let findingId: string | null = null;
      if (input.finding) {
        if (new Date(input.finding.dueAt) <= at) lcConflict("Choose a future corrective-action deadline.");
        const source = await readLifecycleSource(projectId, session);
        const sourceItem = source.items.find(item => item.orderId === check.orderId &&
          item.orderRevisionId === check.orderRevisionId && item.lineId === check.lineId) ?? null;
        findingId = await recordLifecycleFindingInSession(deps, { actor, projectId,
          findingId: lcNewId("finding"), sourceItem, title: `Failed verification: ${check.description}`.slice(0, 180),
          note: input.remarks, ownerId: input.finding.ownerId, dueAt: input.finding.dueAt, evidenceIds: input.evidenceIds,
          sourceDigest: input.sourceDigest, origin: { kind: "material_verification", entityId: checkId, checkId: id } }, session);
      }
      return {
        id, check, version: (prior?.version ?? 0) + 1,
        actorId: actor.id, actorName: actor.name, actorRole: actor.role as MaterialVerificationRole,
        performedAt: performedAt.toISOString(), recordedAt: at.toISOString(), result: input.result, remarks: input.remarks,
        evidenceIds: input.evidenceIds, deliveryRecordedAt,
        late: stageIsLate(check.stage, performedAt.toISOString(), deliveryRecordedAt),
        findingId, correctionOf: prior?.id ?? null, correctionReason: input.correctionReason ?? null
      };
    }, { entityId: checkId, reason: input.correctionReason ?? input.remarks, requestScope: input.scopeId ? `${checkId}:${input.scopeId}` : checkId });
  }
  async function authorizeEvidence(actor: PublicUser, projectId: string, checkId: string, query: unknown, mutation: boolean) {
    const { scopeId } = lcParse(lcPage.pick({}).extend({ scopeId: lcId.optional() }), query);
    return lcTransaction(async session => {
      const project = await requireLifecycleProject(actor, projectId, session, false, MATERIAL_VERIFICATION_ROLES);
      if (mutation && project.status === "completed") lcConflict("This project is signed off. Its verification records are read-only.");
      const scope = await resolveLifecycleItemScope(projectId, scopeId, session);
      const current = mutation ? await requireCurrentMaterialVerification(actor, projectId, checkId, session)
        : (await readCurrentMaterialVerifications(projectId, session)).find(row => row.check.id === checkId);
      const check = current?.check ?? (await readMaterialVerificationResults(projectId, session, [checkId])).get(checkId)?.[0]?.check;
      if (!check || scope && !matchesScopeIssuedLine(check, await readScopeIssuedLines(scope, session))) lcMissing();
    });
  }
  const authorizeEvidenceUpload = (actor: PublicUser, projectId: string, checkId: string, query: unknown = {}) =>
    authorizeEvidence(actor, projectId, checkId, query, true);
  const authorizeEvidenceRead = (actor: PublicUser, projectId: string, checkId: string, query: unknown = {}) =>
    authorizeEvidence(actor, projectId, checkId, query, false);
  return { list, record, authorizeEvidenceUpload, authorizeEvidenceRead };
}
