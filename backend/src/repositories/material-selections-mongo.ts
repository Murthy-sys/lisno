import { materialSelectionSpecificationFingerprint } from "../domain/material-selections.js";
import type { ClientSession } from "mongoose";
import { approvedEstimateLineItemKey } from "../domain/estimate-line-item.js";
import { currentEstimationApproval, isCollaborativeEstimate, isQuotationEstimate } from "../domain/estimation-lifecycle.js";
import { materialSelectionDigest, materialSelectionId, materialSelectionSaveIsValid, type MaterialSelectionSource, type MaterialSelectionState } from "../domain/material-selections.js";
import { knowledgeMaterialSchema, knowledgeMaterialItemsSchema, normalizedMaterialItems } from "../domain/ai-estimator-knowledge-material.js";
import { normalizeDesignRules, validateDesignRules } from "../domain/main-line-design-rules.js";
import { ProjectModel } from "../models/Project.js";
import { EstimateModel } from "../models/Estimate.js";
import { EstimateClientResponseProofModel } from "../models/EstimateClientResponseProof.js";
import { EstimateClientReviewRoundModel } from "../models/EstimateClientReviewRound.js";
import { AiEstimatorKnowledgeMainLineModel } from "../models/AiEstimatorKnowledgeMainLine.js";
import { AiEstimatorKnowledgeRevisionModel } from "../models/AiEstimatorKnowledgeRevision.js";
import { AiEstimatorKnowledgeSectionModel } from "../models/AiEstimatorKnowledgeSection.js";
import { AiEstimatorKnowledgeMaterialOptionModel } from "../models/AiEstimatorKnowledgeMaterialOption.js";
import { ProjectMaterialSelectionModel } from "../models/ProjectMaterialSelection.js";
import { resolveCurrentQuotationApproval } from "../services/quotation-approval-state.service.js";
import { currentWorkBrands } from "../services/ai-estimator-knowledge-material.service.js";
import { RepositoryConflictError } from "./types.js";
import type { MaterialSelectionMaterial, MaterialSelectionConfiguredRow } from "../contracts/material-selections.js";
type Row = Record<string, any>;

export async function mongoMaterialSelectionSource(projectId: string, session?: ClientSession, lock = false): Promise<MaterialSelectionSource | null> {
  if (lock && !session?.inTransaction()) throw new Error("Material source coordination requires a transaction.");
  const project = lock ? await ProjectModel.findOneAndUpdate({ _id: projectId }, { $inc: { estimationFenceEpoch: 1 } }, { session, returnDocument: "after", timestamps: false }).lean() : await ProjectModel.findById(projectId).session(session ?? null).lean();
  if (!project) return null;
  const source: MaterialSelectionSource = { projectId, lines: [], candidates: [], issues: [] };
  const estimates = await EstimateModel.find({ projectId }).limit(2).session(session ?? null).lean();
  if (!estimates.length) return source;
  if (estimates.length !== 1) return { ...source, issues: ["The approved estimate source is ambiguous."] };
  const estimate = estimates[0] as Row;
  if (lock) await EstimateModel.updateOne({ _id: estimate._id, version: estimate.version }, { $inc: { procurementSourceEpoch: 1 } }, { session, timestamps: false });
  let approval: { reviewRoundId: string; estimateVersion: number; approvedAt?: string } | null = null;
  if (isQuotationEstimate(estimate)) {
    const resolution = await resolveCurrentQuotationApproval(estimate, session);
    if (!resolution.currentQuotationApproved || !resolution.currentQuotationApproval) return { ...source, issues: ["The current quotation requires approval before material selection."] };
    approval = resolution.currentQuotationApproval;
  } else if (isCollaborativeEstimate(estimate)) {
    approval = currentEstimationApproval(estimate);
    if (!approval) return { ...source, issues: ["Client estimate approval is required before material selection."] };
  } else if (estimate.status !== "client_approved") return source;
  const rounds = await EstimateClientReviewRoundModel.find({ estimateId: estimate._id }).session(session ?? null).lean();
  const version = approval?.estimateVersion ?? Math.max(1, Number(estimate.version) - 1);
  const matches = rounds.filter(round => round.status === "approved" && (approval ? String(round._id) === approval.reviewRoundId : Number(round.estimateVersion) === version));
  const round = matches.length === 1 ? matches[0] as Row : null;
  if ((approval || rounds.length) && (!round || Number(round.estimateVersion) !== version || round.projectId != null && String(round.projectId) !== projectId || round.decision !== "approve" || !round.decidedById || !round.decidedAt || !["client_portal", "admin_proof"].includes(round.decisionSource) || round.decisionSource === "client_portal" && String(round.decidedById) !== String(project.clientId) || approval?.approvedAt && new Date(round.decidedAt).getTime() !== Date.parse(approval.approvedAt))) return { ...source, issues: ["The immutable approved estimate source needs reconciliation."] };
  if (round?.decisionSource === "admin_proof" && !isQuotationEstimate(estimate)) {
    const proofs = await EstimateClientResponseProofModel.find({ reviewRoundId: round._id }).select("+storageReference").session(session ?? null).lean();
    const proof = proofs.length === 1 ? proofs[0] : null;
    if (!proof || String(proof.estimateId) !== String(estimate._id) || String(proof.uploadedById) !== String(round.decidedById) ||
      !proof.uploadedAt || !Number.isFinite(new Date(proof.uploadedAt).getTime()) || !proof.storageReference || !proof.originalFilename ||
      !["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(String(proof.mimeType)) || !Number.isSafeInteger(proof.byteSize) || proof.byteSize <= 0 || !/^[a-f0-9]{64}$/.test(String(proof.sha256))) {
      return { ...source, issues: ["The immutable approved estimate proof needs reconciliation."] };
    }
  }
  // Only historical non-collaborative estimates without any review round use their locked approved lines.
  const rows = (round ? round.estimateSnapshot?.lineItems : estimate.lineItems) as Row[] | undefined;
  if (!Array.isArray(rows)) return { ...source, issues: ["The approved estimate items are unavailable."] };
  const included = rows.flatMap((line, index) => line.included === true ? [{ line, key: approvedEstimateLineItemKey({ id: line.id, estimateId: String(estimate._id), estimateVersion: version, index }) }] : []);
  if (new Set(included.map(row => row.key)).size !== included.length) return { ...source, issues: ["The approved estimate contains duplicate item identities."] };
  const ids = [...new Set(included.flatMap(({ line }) => typeof line.mainLineId === "string" ? [line.mainLineId] : []))];
  if (lock && ids.length) await AiEstimatorKnowledgeMainLineModel.updateMany({ _id: { $in: ids } }, { $inc: { dependencyEpoch: 1 } }, { session, timestamps: false });
  const catalogue = await AiEstimatorKnowledgeMainLineModel.find({ _id: { $in: ids } }).session(session ?? null).lean();
  const options = await AiEstimatorKnowledgeMaterialOptionModel.find({ kind: { $in: ["brand", "material_type"] } }).session(session ?? null).lean();
  for (const { line, key } of included) {
    if (!line.mainLineId) { if (line.source === "configuration") source.issues.push(`Item ${key} has no Main Line identity.`); continue; }
    const main = catalogue.find(row => String(row._id) === line.mainLineId);
    if (!main || main.status === "archived") { source.issues.push(`Configuration for ${line.mainLineName ?? line.specification ?? key} is unavailable.`); continue; }
    const revisionId = main.draftRevisionId ?? main.activeRevisionId;
    const revision = revisionId ? await AiEstimatorKnowledgeRevisionModel.findOne({ _id: revisionId, mainLineId: main._id }).session(session ?? null).lean() : null;
    if (!revision || revision.status !== (main.draftRevisionId ? "draft" : "active")) { source.issues.push(`Current Configuration for ${main.name} needs correction.`); continue; }
    const sections = await AiEstimatorKnowledgeSectionModel.find({ mainLineId: main._id, revisionId, sectionKey: { $in: ["overview", "design"] } }).session(session ?? null).lean();
    const overview = sections.find(row => row.sectionKey === "overview")?.payload as Row | undefined;
    const design = sections.find(row => row.sectionKey === "design")?.payload ?? {};
    if (overview?.selectionNeeded !== undefined && typeof overview.selectionNeeded !== "boolean" || validateDesignRules(design).length) { source.issues.push(`Selection rules for ${main.name} need correction.`); continue; }
    const requiresPhysicalApproval = normalizeDesignRules(design).answers.physicalSampleApproval === true;
    const automatic = overview?.selectionNeeded === true && requiresPhysicalApproval;
    const issues: string[] = [];
    let materials: MaterialSelectionMaterial[] = [];
    const configuredIssues: string[] = [];
    const rawItems: unknown[] = revision.materialItems !== undefined ? Array.isArray(revision.materialItems) ? revision.materialItems : [] : revision.material && typeof revision.material === "object" && Object.keys(revision.material).length ? [{ ...revision.material, id: "legacy-material" }] : [];
    if (revision.materialItems !== undefined && !Array.isArray(revision.materialItems)) configuredIssues.push("Saved material records need correction in Configuration.");
    const workBrands = await currentWorkBrands(String(main._id), session);
    const text = (value: unknown) => typeof value === "string" && value.trim() ? value.trim() : null;
    const configuredReferenceIds: NonNullable<import("../domain/material-selections.js").MaterialSelectionSourceLine["configuredReferenceIds"]> = {};
    const configuredMaterials: MaterialSelectionConfiguredRow[] = rawItems.map(raw => {
      const item = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Row : {};
      const id = typeof item.id === "string" ? item.id : "";
      configuredReferenceIds[id] = { brandId: text(item.brandId), materialTypeId: text(item.materialTypeId) };
      const description = text(item.description);
      const brandName = text(workBrands.find(row => row.id === item.brandId)?.name ?? options.find(row => String(row._id) === item.brandId && row.kind === "brand")?.name);
      const materialTypeName = text(options.find(row => String(row._id) === item.materialTypeId && row.kind === "material_type")?.name);
      const rowIssues = [!id || !/^[A-Za-z0-9][A-Za-z0-9_.:-]*$/u.test(id) || rawItems.filter(row => row && typeof row === "object" && (row as Row).id === id).length !== 1 ? "Material identity needs correction." : null,
        !description ? "Description is missing." : null, !brandName ? "Brand is missing or unavailable." : null, !materialTypeName ? "Material type is missing or unavailable." : null].filter((value): value is string => value !== null);
      const fingerprint = materialSelectionSpecificationFingerprint(item);
      return { id, description, brandName, materialTypeName, ...(fingerprint ? { specificationFingerprint: fingerprint } : {}), packSize: text(item.packSize), minimumOrderQuantity: Number.isSafeInteger(item.minimumOrderQuantity) && item.minimumOrderQuantity > 0 ? item.minimumOrderQuantity : null, selectable: rowIssues.length === 0, issues: rowIssues };
    });
    const valid = revision.materialItems !== undefined ? knowledgeMaterialItemsSchema.safeParse(revision.materialItems).success : revision.material == null || knowledgeMaterialSchema.safeParse(revision.material).success;
    if (!valid) issues.push("Saved materials need correction in Configuration.");
    else {
      materials = normalizedMaterialItems(revision.material, revision.materialItems).flatMap(item => {
        const brand = workBrands.find(row => row.id === item.brandId)?.name ?? options.find(row => String(row._id) === item.brandId && row.kind === "brand")?.name;
        const type = options.find(row => String(row._id) === item.materialTypeId && row.kind === "material_type")?.name;
        if (!item.description || !item.packSize || !brand || !type) { issues.push(`Saved material ${item.description || item.id} has incomplete or unavailable details.`); return []; }
        const fingerprint = materialSelectionSpecificationFingerprint(item);
        return [{ id: item.id, description: item.description, brandName: String(brand), materialTypeName: String(type), packSize: item.packSize,
          ...(fingerprint ? { specificationFingerprint: fingerprint } : {}) }];
      });
    }
    if (materials.length < 2) issues.push("Save at least two usable materials against this Main Line before sending options.");
    const identity = { estimateId: String(estimate._id), lineItemId: key, mainLineId: String(main._id), lineName: String(main.name), roomId: typeof line.roomId === "string" ? line.roomId : null, roomName: typeof line.roomName === "string" ? line.roomName : null };
    (automatic ? source.lines : source.candidates!).push({ ...identity, id: materialSelectionId(projectId, identity.estimateId, key, identity.mainLineId), sourceRevisionId: String(revision._id), materials, configuredMaterials, configuredReferenceIds, configuredIssues, issues: [], catalogueIssues: issues, requiresPhysicalApproval,
      configuredIdentityToken: materialSelectionDigest(["configured_identity", projectId, identity, round ? String(round._id) : version, requiresPhysicalApproval]),
      imageSourceToken: materialSelectionDigest(["image_only", projectId, identity, round ? String(round._id) : version, requiresPhysicalApproval]),
      sourceToken: materialSelectionDigest([projectId, identity, round ? String(round._id) : version, materials, issues]) });
  }
  return source;
}
export async function mongoListMaterialSelections(projectId: string, session?: ClientSession): Promise<MaterialSelectionState[]> {
  const rows = await ProjectMaterialSelectionModel.find({ projectId }).session(session ?? null).lean();
  return rows.map(row => row.state as MaterialSelectionState);
}
export async function mongoSaveMaterialSelection(next: MaterialSelectionState, expectedVersion: number, session?: ClientSession): Promise<MaterialSelectionState> {
  if (!session?.inTransaction()) throw new Error("Material selections require a transaction.");
  const row = await ProjectMaterialSelectionModel.findOne({ _id: next.id, projectId: next.projectId }).session(session).lean();
  const current = row?.state as MaterialSelectionState | undefined;
  if (!materialSelectionSaveIsValid(current ?? null, next, expectedVersion)) throw new RepositoryConflictError("Material selection history or version changed.");
  const saved = { ...next, version: expectedVersion + 1 };
  if (!row) {
    try { await ProjectMaterialSelectionModel.create([{ _id: saved.id, projectId: saved.projectId, version: saved.version, state: saved }], { session }); }
    catch (error) { if ((error as { code?: number }).code === 11000) throw new RepositoryConflictError("Material selection changed."); throw error; }
  } else {
    const update = await ProjectMaterialSelectionModel.updateOne({ _id: saved.id, projectId: saved.projectId, version: expectedVersion }, { $set: { version: saved.version, state: saved } }, { session, runValidators: true });
    if (update.modifiedCount !== 1) throw new RepositoryConflictError("Material selection changed.");
  }
  return saved;
}
