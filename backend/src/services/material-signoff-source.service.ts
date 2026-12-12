import { operationalProjectDeadline } from "../domain/project-deadlines.js";
import mongoose, { type ClientSession } from "mongoose";
import { designSignoffDigest } from "../domain/design-signoff.js";
import { normalizedMaterialItems, type KnowledgeMaterialItem, type MaterialSpecificationField } from "../domain/ai-estimator-knowledge-material.js";
import type { MaterialSignoffAlternative, MaterialSignoffSource, MaterialSignoffSourceItem } from "../domain/material-signoff.js";
import type { DesignSignoffView } from "../contracts/design-signoff.js";
import { ApiError } from "../middleware/errors.js";
import { AiEstimatorKnowledgeMainLineModel } from "../models/AiEstimatorKnowledgeMainLine.js";
import { AiEstimatorKnowledgeMaterialOptionModel } from "../models/AiEstimatorKnowledgeMaterialOption.js";
import { materialSpecificationDisplayValue } from "./ai-estimator-knowledge-material-specification.service.js";
import { AiEstimatorKnowledgeMaterialSpecificationModel } from "../models/AiEstimatorKnowledgeMaterialSpecification.js";
import { AiEstimatorKnowledgeRevisionModel } from "../models/AiEstimatorKnowledgeRevision.js";
import { AiEstimatorKnowledgeVendorModel } from "../models/AiEstimatorKnowledgeVendor.js";
import { ProjectModel } from "../models/Project.js";
import { ProjectWorkflowTaskModel } from "../models/ProjectWorkflowTask.js";
import { UserModel } from "../models/User.js";
import { vendorActivations } from "./vendor-readiness.service.js";
import { currentWorkBrands } from "./ai-estimator-knowledge-material.service.js";
import type { PublicUser } from "./auth.service.js";
import { readDesignSignoff } from "./design-signoff.service.js";
import { readProjectMaterialDemand } from "./project-material-demand.service.js";
import { procurementItemSourceSnapshot } from "./procurement.service.js";

const missing = (): never => { throw new ApiError(404, "MATERIAL_SIGNOFF_UNAVAILABLE", "Material sign-off is unavailable for your access."); };

export const assignedMaterialProcurementTasks = {
  kind: "procurement", assigneeRole: "procurement", supersededAt: null
} as const;

export async function readMaterialSignoffSource(
  projectId: string, actor?: PublicUser, session?: ClientSession, knownSignoff?: DesignSignoffView
): Promise<MaterialSignoffSource> {
  if (!session?.inTransaction()) {
    return mongoose.connection.transaction(tx => readMaterialSignoffSource(projectId, actor, tx));
  }
  const project = await ProjectModel.findById(projectId).session(session).lean();
  if (!project) return missing();
  const signoff = knownSignoff ?? await readDesignSignoff(projectId, session, actor);
  const tasks = await ProjectWorkflowTaskModel.find({ projectId, estimateId: signoff.estimateId, ...assignedMaterialProcurementTasks })
    .select({ assigneeUserId: 1, version: 1 }).limit(2).session(session).lean();
  const procurement = tasks.length === 1 && tasks[0]?.assigneeUserId
    ? await UserModel.findOne({ _id: tasks[0].assigneeUserId, role: "procurement", active: true, deletedAt: null })
      .select({ _id: 1, name: 1 }).session(session).lean()
    : null;
  const designerId = signoff.responsibleDesigner?.id;
  const procurementId = procurement ? String(procurement._id) : undefined;
  if (actor) {
    if (actor.role === "designer" ? designerId !== actor.id || project.estimationWorkflowVersion === 3 && project.primaryDesignerId !== actor.id
      : actor.role !== "procurement" || procurementId !== actor.id) missing();
    if (!await UserModel.exists({ _id: actor.id, role: actor.role, active: true, deletedAt: null }).session(session)) missing();
  }
  const projectName = String(project.name);
  const common = { projectName, designerId, designerName: signoff.responsibleDesigner?.name, procurementId, procurementName: procurement?.name,
    ...(procurementId ? { procurementTaskId: String(tasks[0]!._id), procurementTaskVersion: tasks[0]!.version } : {}), options: { brands: [], materials: [], vendors: [] }, items: [] };
  const unavailable = (reason: string): MaterialSignoffSource => ({ ...common, status: "unavailable", reason });
  if (project.estimationWorkflowVersion !== 3) return { ...common, status: "historical" };
  if (signoff.procurementAllowed && signoff.signoff && !signoff.clientSignoff) return { ...common, status: "historical" };
  if (project.status === "completed") return unavailable("Completed projects are read-only.");
  if (!signoff.source || !signoff.clientSignoff || !signoff.estimateId || !designerId) {
    return unavailable("Awaiting Client sign-off on the current design.");
  }
  let approved: Awaited<ReturnType<typeof procurementItemSourceSnapshot>>;
  try {
    approved = await procurementItemSourceSnapshot(projectId, session);
  } catch (error) {
    if (!(error instanceof ApiError) || ![404, 409].includes(error.status)) throw error;
    return unavailable("Reconcile the current approved estimate before reviewing materials.");
  }
  if (approved.estimateId !== signoff.estimateId || !approved.estimateReviewRoundId) {
    return unavailable("Reconcile the current approved estimate before reviewing materials.");
  }
  const approvalDigest = designSignoffDigest([signoff.source.sourceDigest, signoff.clientSignoff.id, approved.estimateId,
    approved.estimateVersion, approved.estimateReviewRoundId]);
  const projectChecklist = { estimateId: approved.estimateId, approvalDigest, handoverRequired: true, projectChecklistEnabled: true };
  const materialOptions = await AiEstimatorKnowledgeMaterialOptionModel.find({ kind: { $in: ["brand", "material_type"] } })
    .select({ name: 1, kind: 1 }).sort({ name: 1, _id: 1 }).session(session).lean();
  const brands = new Map(materialOptions.filter(row => row.kind === "brand").map(row => [String(row._id), String(row.name)]));
  const materialTypes = new Map(materialOptions.filter(row => row.kind === "material_type").map(row => [String(row._id), String(row.name)]));
  const brandOptions = () => [...brands].map(([id, label]) => ({ id, label })).sort((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id));
  const unavailableForMaterials = (reason: string): MaterialSignoffSource => ({
    ...unavailable(reason), ...projectChecklist, digest: designSignoffDigest([approvalDigest, "project-checklist"]),
    options: { ...common.options, brands: brandOptions() }
  });
  const targetDeliveryDate = operationalProjectDeadline(project)?.slice(0, 10);
  const applicable = approved.lineItems.filter(line => line.mainLineId);
  const demand = await readProjectMaterialDemand(projectId, approved.estimateId, applicable.map(line => ({
    sourceLineItemKey: line.key, mainLineId: line.mainLineId!, quantity: String(line.quantity), workUomId: line.uomId ?? null
  })), session, { requireActive: true });
  const issues = [...new Set([...demand.values()].flatMap(value => value.issues ?? []))];
  if (issues.length) return unavailableForMaterials(issues.join(" "));
  const mainLineIds = [...new Set(applicable.map(line => line.mainLineId!))];
  const mainLines = await AiEstimatorKnowledgeMainLineModel.find({ _id: { $in: mainLineIds }, status: { $ne: "archived" } })
    .select({ draftRevisionId: 1, activeRevisionId: 1, name: 1 }).session(session).lean();
  const revisionIds = mainLines.flatMap(line => line.draftRevisionId ?? line.activeRevisionId ?? []);
  const revisions = await AiEstimatorKnowledgeRevisionModel.find({ _id: { $in: revisionIds } })
    .select({ mainLineId: 1, status: 1, material: 1, materialItems: 1 }).session(session).lean();
  const revisionsById = new Map(revisions.map(revision => [String(revision._id), revision]));
  const configuration = new Map(mainLines.flatMap(line => {
    const revision = revisionsById.get(line.draftRevisionId ?? line.activeRevisionId ?? "");
    if (!revision || revision.mainLineId !== line._id || revision.status !== (line.draftRevisionId ? "draft" : "active")) return [];
    return [[String(line._id), { id: String(revision._id), status: revision.status,
      items: normalizedMaterialItems(revision.material, revision.materialItems) }] as const];
  }));
  if (applicable.some(line => !configuration.has(line.mainLineId!))) {
    return unavailableForMaterials("A configured estimate line has no current material configuration source.");
  }
  const approvedLines = new Map(applicable.map(line => [line.key, line]));
  const mainLineNames = new Map(mainLines.map(line => [String(line._id), line.name]));
  for (const mainLineId of mainLineIds) {
    const materialItems = configuration.get(mainLineId)!.items;
    if (materialItems.some(item => item.brandId && !brands.has(item.brandId))) {
      for (const brand of await currentWorkBrands(mainLineId, session)) brands.set(brand.id, brand.name);
    }
  }
  const items: MaterialSignoffSourceItem[] = [];
  for (const [lineKey, group] of demand) {
    const line = approvedLines.get(lineKey);
    if (!line?.mainLineId) continue;
    const revision = configuration.get(line.mainLineId);
    for (const snapshot of group.snapshots) {
      const configured = revision?.items.find(item => item.id === snapshot.materialItemId);
      if (!configured || revision?.id !== snapshot.revisionId || !configured.brandId || !brands.has(configured.brandId)) {
        return unavailableForMaterials("A required material brand or configuration no longer matches the approved scope.");
      }
      items.push({
        key: designSignoffDigest([lineKey, snapshot.materialItemId]), sourceLineItemKey: lineKey, mainLineId: line.mainLineId,
        mainBasketId: line.mainBasketId, subBasketId: line.subBasketId ?? undefined,
        basketName: line.mainBasketName ?? line.sectionLabel, subBasketName: line.subBasketName ?? undefined, mainLineName: mainLineNames.get(line.mainLineId) ?? line.mainLineName,
        materialItemId: snapshot.materialItemId, materialRevisionId: snapshot.revisionId,
        description: snapshot.description, brandId: configured.brandId, brandName: brands.get(configured.brandId),
        materialTypeId: configured.materialTypeId, materialTypeName: snapshot.materialTypeName, specification: snapshot.specification?.map(entry => ({ ...entry })),
        requiredQuantity: snapshot.requiredQuantity, unit: snapshot.materialUnit, targetDeliveryDate,
        packQuantity: snapshot.packQuantity ?? undefined, orderPacks: snapshot.orderPacks ?? undefined, demandSnapshot: snapshot
      });
    }
  }
  items.sort((left, right) => left.key.localeCompare(right.key));
  const manualEntries = items.length ? [] : applicable.flatMap(line => {
    const revision = configuration.get(line.mainLineId!)!;
    return revision.items.flatMap(item => {
      const valid = !item.consumption && item.description?.trim() && item.brandId && brands.has(item.brandId)
        && item.materialTypeId && materialTypes.has(item.materialTypeId);
      return valid ? [{ line, revision, item }] : [];
    });
  });
  const definitionIds = [...new Set([...configuration.values()].flatMap(revision => revision.items.flatMap(item =>
    item.specification ? [item.specification.definitionId] : [])))];
  const definitions = definitionIds.length ? await AiEstimatorKnowledgeMaterialSpecificationModel.find({
    _id: { $in: definitionIds }, status: { $in: ["active", "category_active", "retired"] }
  }).select({ fields: 1, materialTypeId: 1 }).session(session).lean() : [];
  const definitionsById = new Map(definitions.map(definition => [String(definition._id), definition]));
  const manualCandidates = manualEntries.flatMap(({ line, revision, item }): MaterialSignoffSourceItem[] => {
    const definition = item.specification ? definitionsById.get(item.specification.definitionId) : undefined;
    if (item.specification && (!definition || definition.materialTypeId !== item.materialTypeId)) return [];
    const specification = (definition?.fields as MaterialSpecificationField[] | undefined)?.flatMap(field => {
      const value = item.specification?.values[field.id];
      if (value === undefined) return [];
      return [{ label: field.label, value: materialSpecificationDisplayValue(field, value),
        ...(field.unit ? { unit: field.unit } : {}) }];
    });
    return [{
      manual: true, key: designSignoffDigest([line.key, item.id]), sourceLineItemKey: line.key, mainLineId: line.mainLineId!,
      mainBasketId: line.mainBasketId, subBasketId: line.subBasketId ?? undefined,
      basketName: line.mainBasketName ?? line.sectionLabel, subBasketName: line.subBasketName ?? undefined,
      mainLineName: mainLineNames.get(line.mainLineId!) ?? line.mainLineName,
      materialItemId: item.id, materialRevisionId: revision.id, description: item.description!, brandId: item.brandId,
      brandName: brands.get(item.brandId!), materialTypeId: item.materialTypeId, materialTypeName: materialTypes.get(item.materialTypeId!),
      specification, requiredQuantity: "", unit: item.packQuantity?.unit ?? "", targetDeliveryDate
    }];
  }).sort((left, right) => left.key.localeCompare(right.key));
  if (!items.length && !manualCandidates.length) return { ...common, ...projectChecklist, status: "available",
    digest: designSignoffDigest([approvalDigest, items]), options: { ...common.options, brands: brandOptions() } };
  if (items.length && !procurementId) return unavailableForMaterials("Assign exactly one active Procurement owner to review the materials.");
  const alternatives: MaterialSignoffAlternative[] = [...configuration].flatMap(([mainLineId, config]) => {
    if (config.status !== "active") return [];
    return config.items.flatMap(item => {
      if (!item.description || !item.consumption || !item.brandId || !brands.has(item.brandId)) return [];
      const itemKeys = items.filter(baseline => {
        const original = baseline.mainLineId === mainLineId && config.items.find(candidate => candidate.id === baseline.materialItemId);
        return original && designSignoffDigest(purchaseBasis(original)) === designSignoffDigest(purchaseBasis(item));
      }).map(baseline => baseline.key);
      if (!itemKeys.length) return [];
      const definition = item.specification ? definitionsById.get(item.specification.definitionId) : undefined;
      const declared = new Map((definition?.fields as MaterialSpecificationField[] | undefined)?.map(field => [field.id, field]));
      return [{ itemKeys, id: designSignoffDigest([mainLineId, item.id]), mainLineId, materialItemId: item.id, materialRevisionId: config.id,
        description: item.description, brandId: item.brandId, brandName: brands.get(item.brandId), materialTypeId: item.materialTypeId,
        materialTypeName: item.materialTypeId ? materialTypes.get(item.materialTypeId) : undefined,
        specificationDefinitionId: item.specification?.definitionId ?? null,
        ...(item.details?.quality ? { qualityRequirements: item.details.quality } : {}),
        specification: Object.entries(item.specification?.values ?? {}).map(([label, value]) => {
          const field = declared.get(label);
          return field && (field.kind === "file" || field.kind === "multi_choice")
            ? { label: field.label, value: materialSpecificationDisplayValue(field, value) }
            : { label, value: String(value) };
        }),
        unit: item.consumption.materialUnit }];
    });
  });
  const candidatesByKey = new Map(manualCandidates.map(candidate => [candidate.key, candidate]));
  const manualAlternativeGroups = new Map<string, MaterialSignoffAlternative[]>();
  for (const { line, item } of manualEntries) {
    const option = candidatesByKey.get(designSignoffDigest([line.key, item.id]));
    if (!item.materialGroupId || !option?.unit) continue;
    const group = designSignoffDigest([line.key, item.materialTypeId, item.materialGroupId, purchaseBasis(item)]);
    const scoped = manualAlternativeGroups.get(group) ?? [];
    scoped.push({ id: option.key, mainLineId: option.mainLineId, materialItemId: option.materialItemId,
      materialRevisionId: option.materialRevisionId, description: option.description, brandId: option.brandId, brandName: option.brandName,
      materialTypeId: option.materialTypeId, materialTypeName: option.materialTypeName, unit: option.unit,
      specificationDefinitionId: item.specification?.definitionId ?? null, specification: option.specification });
    manualAlternativeGroups.set(group, scoped);
  }
  for (const group of manualAlternativeGroups.values()) {
    if (group.length < 2) continue;
    alternatives.push(...group.map(option => ({ ...option, itemKeys: group.filter(peer => peer.id !== option.id).map(peer => peer.id) })));
  }
  alternatives.sort((left, right) => left.id.localeCompare(right.id));
  const vendors = await AiEstimatorKnowledgeVendorModel.find({ status: "active", $or: [
    { "procurementProfile.vendorType": "supplier", "procurementProfile.supplier": true },
    { "procurementProfile.vendorType": "execution", "procurementProfile.executionType": "material_labour" }
  ] }).select({ name: 1, status: 1, procurementProfile: 1, msmeCertificate: 1, kpiRubricGeneration: 1 }).sort({ name: 1, _id: 1 }).session(session).lean();
  const activation = await vendorActivations(vendors, session);
  const vendorScope = [...items, ...manualCandidates];
  const eligible = vendors.flatMap(row => {
    if (activation.get(String(row._id))?.effectiveStatus !== "active") return [];
    const profile = row.procurementProfile!;
    const keys = vendorScope.filter(item => (!item.mainBasketId || (profile.mainBasketIds ?? [profile.mainBasketId]).includes(item.mainBasketId))
      && (!item.subBasketId || (profile.subBasketIds ?? [profile.subBasketId]).includes(item.subBasketId))).map(item => item.key);
    return keys.length ? [{ id: String(row._id), label: String(row.name), itemKeys: keys }] : [];
  });
  const options = {
    brands: brandOptions(),
    materials: alternatives.map(item => ({ id: item.id, label: [item.description, item.brandName].filter(Boolean).join(" · "), itemKeys: item.itemKeys })),
    vendors: eligible
  };
  return { ...common, ...projectChecklist, status: "available", manualCandidates,
    digest: designSignoffDigest([approvalDigest, items, alternatives, ...(manualCandidates.length ? [manualCandidates] : [])]), items, alternatives, options };
}

/** An alternate can reuse the original demand calculation only on the same purchase basis. */
function purchaseBasis(item: KnowledgeMaterialItem) {
  return { consumption: item.consumption, packSize: item.packSize, packQuantity: item.packQuantity,
    minimumOrderQuantity: item.minimumOrderQuantity,
    ...(item.details?.materialUnitId ? { materialUnitId: item.details.materialUnitId } : {}),
    ...(item.details?.packUnitId ? { packUnitId: item.details.packUnitId } : {}),
    verificationBeforeDelivery: item.verificationBeforeDelivery ?? false,
    verificationAfterDelivery: item.verificationAfterDelivery ?? false,
    ...(item.beforeDeliveryResponsibleRoles?.length ? { beforeDeliveryResponsibleRoles: [...item.beforeDeliveryResponsibleRoles].sort() } : {}),
    ...(item.afterDeliveryResponsibleRoles?.length ? { afterDeliveryResponsibleRoles: [...item.afterDeliveryResponsibleRoles].sort() } : {}) };
}
