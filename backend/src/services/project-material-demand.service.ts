import type { ClientSession } from "mongoose";

import { normalizedMaterialItems, type KnowledgeMaterialItem, type MaterialSpecificationField } from "../domain/ai-estimator-knowledge-material.js";
import { materialSelectionDigest, materialSelectionSpecificationFingerprint, type MaterialSelectionState, type StoredMaterialSelectionOption } from "../domain/material-selections.js";
import { calculateMaterialDemand, type MaterialDemandProjection, type MaterialDemandSnapshot } from "../domain/material-demand.js";
import { AiEstimatorKnowledgeMaterialOptionModel } from "../models/AiEstimatorKnowledgeMaterialOption.js";
import { AiEstimatorKnowledgeMaterialSpecificationModel } from "../models/AiEstimatorKnowledgeMaterialSpecification.js";
import { materialSpecificationDisplayValue } from "./ai-estimator-knowledge-material-specification.service.js";
import { currentWorkBrands } from "./ai-estimator-knowledge-material.service.js";
import { AiEstimatorKnowledgeMainLineModel } from "../models/AiEstimatorKnowledgeMainLine.js";
import { AiEstimatorKnowledgeUomModel } from "../models/AiEstimatorKnowledgeUom.js";
import { AiEstimatorKnowledgeRevisionModel } from "../models/AiEstimatorKnowledgeRevision.js";
import { ProjectMaterialSelectionModel } from "../models/ProjectMaterialSelection.js";

export interface MaterialDemandLine {
  readonly sourceLineItemKey: string;
  readonly mainLineId: string | null;
  readonly quantity: string;
  readonly workUomId: string | null;
}

function approvedMaterials(state: MaterialSelectionState | undefined, variants: readonly KnowledgeMaterialItem[]): StoredMaterialSelectionOption[] {
  if (!state) return [];
  const currentRows = (state.materialRows ?? []).filter(row => row.generation === state.materialRowsGeneration);
  const types = new Map(variants.map(variant => [variant.id, variant]));
  const brandChoices = new Map<string, NonNullable<MaterialSelectionState["materialRows"]>[number]>();
  for (const row of currentRows) {
    const choice = row.brandChoice;
    if (choice && (brandChoices.get(choice.typeId)?.brandChoice?.version ?? 0) < choice.version) {
      brandChoices.set(choice.typeId, row);
    }
  }
  const latest = [state.materialRowsGeneration ? undefined : state.rounds.at(-1), ...currentRows.flatMap(row => {
    const item = types.get(row.materialItemId);
    if (!item) return [];
    const chosen = brandChoices.get(item.materialTypeId ?? "");
    return chosen && (chosen.materialItemId !== item.id || chosen.brandChoice?.brandId !== item.brandId) ? [] : [row.rounds.at(-1)];
  })];
  return latest.flatMap(round => {
    if (!round || round.status !== "approved") return [];
    const choice = round.options.find(option => option.id === round.selectedOptionId);
    return choice?.materialItemId ? [choice] : [];
  });
}

function matchesApproval(item: KnowledgeMaterialItem, choice: StoredMaterialSelectionOption, brandName?: string, materialTypeName?: string) {
  const snapshot = choice.configuredMaterial ?? choice.material;
  if (!snapshot || snapshot.id !== item.id || !item.brandId || !item.materialTypeId || !brandName || !materialTypeName ||
    snapshot.description !== item.description?.trim() || snapshot.brandName !== brandName ||
    snapshot.materialTypeName !== materialTypeName || snapshot.packSize !== (item.packSize ?? null) ||
    snapshot.specificationFingerprint !== materialSelectionSpecificationFingerprint(item)) return false;
  if (choice.configuredMaterial) {
    return choice.configuredMaterial.minimumOrderQuantity === (item.minimumOrderQuantity ?? null) &&
      choice.configuredBindingToken === materialSelectionDigest([
        choice.configuredMaterial, { brandId: item.brandId, materialTypeId: item.materialTypeId }
      ]);
  }
  return true;
}

/** Resolve only the requested work lines. Call from the caller's existing project authorization boundary. */
export async function readProjectMaterialDemand(
  projectId: string | null,
  estimateId: string,
  lines: readonly MaterialDemandLine[],
  session?: ClientSession,
  options: { requireActive?: boolean } = {}
): Promise<Map<string, MaterialDemandProjection>> {
  const sourceIds = [...new Set(lines.flatMap(line => line.mainLineId ? [line.mainLineId] : []))];
  const demand = new Map<string, MaterialDemandProjection>();
  if (!sourceIds.length) return demand;

  const mainLines = await AiEstimatorKnowledgeMainLineModel.find({ _id: { $in: sourceIds }, status: { $ne: "archived" } })
    .select({ draftRevisionId: 1, activeRevisionId: 1 }).session(session ?? null).lean().exec();
  const byMainLine = new Map(mainLines.map(line => [String(line._id), line]));
  const revisionIds = mainLines.flatMap(line => line.draftRevisionId ?? line.activeRevisionId ?? []);
  const revisions = await AiEstimatorKnowledgeRevisionModel.find({ _id: { $in: revisionIds } })
    .select({ mainLineId: 1, status: 1, material: 1, materialItems: 1 }).session(session ?? null).lean().exec();
  const byRevision = new Map(revisions.map(revision => [String(revision._id), revision]));
  const configured = lines.flatMap(line => {
    const main = byMainLine.get(line.mainLineId ?? "");
    const revision = byRevision.get(main?.draftRevisionId ?? main?.activeRevisionId ?? "");
    if (!revision || revision.mainLineId !== line.mainLineId || revision.status !== (main?.draftRevisionId ? "draft" : "active")) return [];
    const items = normalizedMaterialItems(revision.material, revision.materialItems);
    return items.some(item => item.consumption) ? [{ line, revision, items }] : [];
  });
  if (!configured.length) return demand;

  const selections = projectId ? await ProjectMaterialSelectionModel.find({ projectId, "state.estimateId": estimateId,
    "state.lineItemId": { $in: configured.map(entry => entry.line.sourceLineItemKey) } })
    .select({ state: 1 }).session(session ?? null).lean().exec() : [];
  const selectionsByLine = new Map(selections.map(row => {
    const state = row.state as MaterialSelectionState;
    return [JSON.stringify([state.lineItemId, state.mainLineId]), state];
  }));
  const configuredItems = configured.flatMap(entry => entry.items);
  const optionIds = [...new Set(configuredItems.flatMap(item => [item.brandId, item.materialTypeId].filter(Boolean)))];
  const optionRows = await AiEstimatorKnowledgeMaterialOptionModel.find({ _id: { $in: optionIds } })
    .select({ kind: 1, name: 1 }).session(session ?? null).lean().exec();
  const optionNames = new Map(optionRows.map(option => [`${option.kind}:${option._id}`, option.name]));
  const workBrandsByLine = new Map<string, Map<string, string>>();
  const definitionIds = [...new Set(configuredItems.flatMap(item => item.specification ? [item.specification.definitionId] : []))];
  const definitions = await AiEstimatorKnowledgeMaterialSpecificationModel.find({ _id: { $in: definitionIds }, status: { $in: ["active", "category_active", "retired"] } })
    .select({ fields: 1, materialTypeId: 1 }).session(session ?? null).lean().exec();
  const definitionById = new Map(definitions.map(definition => [String(definition._id), definition]));
  const configuredUnitIds = [...new Set(configuredItems.flatMap(item => [item.details?.materialUnitId, item.details?.packUnitId].filter(Boolean)))];
  const configuredUnits = configuredUnitIds.length ? await AiEstimatorKnowledgeUomModel.find({ _id: { $in: configuredUnitIds } })
    .select({ name: 1, code: 1, decimalScale: 1, dimension: 1, baseFactor: 1 }).session(session ?? null).lean().exec() : [];
  const unitById = new Map(configuredUnits.map(unit => [String(unit._id), {
    id: String(unit._id), name: String(unit.name), code: String(unit.code), decimalScale: Number(unit.decimalScale),
    ...(unit.dimension ? { dimension: String(unit.dimension) } : {}), ...(unit.baseFactor ? { baseFactor: String(unit.baseFactor) } : {})
  }]));

  for (const { line, revision, items } of configured) {
    const snapshots: MaterialDemandSnapshot[] = [];
    const issues = new Set<string>();
    if (options.requireActive && revision.status !== "active") {
      issues.add("Activate the current material configuration before sending vendor work.");
    }
    const selected = approvedMaterials(selectionsByLine.get(JSON.stringify([line.sourceLineItemKey, line.mainLineId])), items);
    const mainLineId = line.mainLineId!;
    if (!workBrandsByLine.has(mainLineId) && items.some(item => item.brandId && !optionNames.has(`brand:${item.brandId}`))) {
      workBrandsByLine.set(mainLineId, new Map((await currentWorkBrands(mainLineId, session)).map(brand => [brand.id, brand.name])));
    }
    const brandNameFor = (item: KnowledgeMaterialItem) => item.brandId
      ? workBrandsByLine.get(mainLineId)?.get(item.brandId) ?? optionNames.get(`brand:${item.brandId}`) : undefined;
    const typeNameFor = (item: KnowledgeMaterialItem) => item.materialTypeId ? optionNames.get(`material_type:${item.materialTypeId}`) : undefined;
    const variants = new Map<string, typeof items>();
    for (const item of items) {
      const key = JSON.stringify(item.materialGroupId ? [item.materialTypeId, item.materialGroupId] : [item.id]);
      variants.set(key, [...(variants.get(key) ?? []), item]);
    }
    for (const group of variants.values()) {
      if (!group.some(item => item.consumption)) continue;
      const chosen = group.length === 1 ? group : group.filter(item => selected.some(choice =>
        choice.materialItemId === item.id && matchesApproval(item, choice, brandNameFor(item), typeNameFor(item))));
      if (chosen.length !== 1) {
        issues.add(`Confirm one approved brand variant for ${group[0]?.description ?? "the mapped material"}.`);
        continue;
      }
      const item = chosen[0]!;
      if (!item.description || !item.consumption) {
        issues.add("Complete the selected material description and consumption rule.");
        continue;
      }
      const brandName = brandNameFor(item);
      const materialTypeName = typeNameFor(item);
      const priorChoices = selected.filter(choice => choice.materialItemId === item.id);
      if (priorChoices.length && !priorChoices.some(choice => matchesApproval(item, choice, brandName, materialTypeName))) {
        issues.add(`Confirm the current configuration of ${item.description} in Material Selections.`);
        continue;
      }
      const definition = item.specification ? definitionById.get(item.specification.definitionId) : undefined;
      if (item.specification && (!definition || definition.materialTypeId !== item.materialTypeId)) {
        issues.add(`${item.description} has an unavailable specification definition.`);
        continue;
      }
      const specification = (definition?.fields as MaterialSpecificationField[] | undefined)?.flatMap(field => {
        const value = item.specification?.values[field.id];
        if (value === undefined) return [];
        return [{ label: field.label, value: materialSpecificationDisplayValue(field, value),
          ...(field.unit ? { unit: field.unit } : {}) }];
      });
      const quantity = calculateMaterialDemand({ workQuantity: line.quantity, workUomId: line.workUomId,
        consumption: item.consumption, packQuantity: item.packQuantity, minimumOrderQuantity: item.minimumOrderQuantity });
      if (quantity.state === "unavailable") {
        issues.add(`${item.description}: ${quantity.message}`);
        continue;
      }
      const materialUnitSnapshot = item.details?.materialUnitId ? unitById.get(item.details.materialUnitId) : undefined;
      const packUnitSnapshot = item.details?.packUnitId ? unitById.get(item.details.packUnitId) : undefined;
      if ((item.details?.materialUnitId && !materialUnitSnapshot) || (item.details?.packUnitId && !packUnitSnapshot)) {
        issues.add(`${item.description} has unavailable configured units.`);
        continue;
      }
      snapshots.push({
        materialItemId: item.id, revisionId: String(revision._id), specificationDefinitionId: item.specification?.definitionId ?? null,
        description: item.description,
        ...(brandName ? { brandName } : {}), ...(materialTypeName ? { materialTypeName } : {}),
        ...(specification?.length ? { specification } : {}), approvedWorkQuantity: line.quantity, workUomId: item.consumption.workUomId,
        unitsPerWorkUnit: item.consumption.unitsPerWorkUnit, materialUnit: item.consumption.materialUnit,
        requiredQuantity: quantity.requiredQuantity, packSize: item.packSize ?? null, packQuantity: item.packQuantity?.quantity ?? null,
        ...(materialUnitSnapshot ? { materialUnitSnapshot } : {}), ...(packUnitSnapshot ? { packUnitSnapshot } : {}),
        ...(item.details?.quality ? { qualityRequirements: item.details.quality } : {}),
        orderPacks: quantity.orderPacks, verificationBeforeDelivery: item.verificationBeforeDelivery ?? false,
        verificationAfterDelivery: item.verificationAfterDelivery ?? false,
        ...(item.verificationBeforeDelivery || item.verificationAfterDelivery ? {
          verificationPolicyVersion: 1 as const,
          ...(item.verificationBeforeDelivery ? { beforeDeliveryResponsibleRoles: item.beforeDeliveryResponsibleRoles ?? [] } : {}),
          ...(item.verificationAfterDelivery ? { afterDeliveryResponsibleRoles: item.afterDeliveryResponsibleRoles ?? [] } : {})
        } : {})
      });
    }
    demand.set(line.sourceLineItemKey, { snapshots, issues: [...issues] });
  }
  return demand;
}
