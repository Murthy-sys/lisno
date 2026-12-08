import type { ClientSession } from "mongoose";
import { AiEstimatorKnowledgeMainLineModel } from "../models/AiEstimatorKnowledgeMainLine.js";
import { designSignoffDigest } from "../domain/design-signoff.js";
import { ApiError } from "../middleware/errors.js";
import type { DesignSignoffView } from "../contracts/design-signoff.js";
import type { MaterialDemandSnapshot } from "../domain/material-demand.js";
import { procurementItemIdentity } from "../domain/project-procurement.js";
import { DesignPlanSignoffModel } from "../models/DesignPlanSignoff.js";
import { ProjectPurchaseOrderModel } from "../models/ProjectPurchaseOrder.js";
import { ProjectPurchaseOrderRevisionModel } from "../models/ProjectPurchaseOrderRevision.js";
import { ProjectProcurementItemModel } from "../models/ProjectProcurementItem.js";
import { readMaterialSignoffSource } from "./material-signoff-source.service.js";
import type { MaterialSignoffSource } from "../domain/material-signoff.js";
import { fenceManualMaterials, pendingManualMaterialReviews, readMaterialHandover, readMaterialSignoffReadiness } from "./material-signoff.service.js";

const blocked = (message: string): never => { throw new ApiError(409, "MATERIAL_SIGNOFF_REQUIRED", message); };

export async function assertMaterialsForDesignerSignoff(projectId: string, view: DesignSignoffView, session: ClientSession) {
  const source = await readMaterialSignoffSource(projectId, undefined, session, view);
  if (source.status === "historical") return undefined;
  if (source.status !== "available" || !source.digest) return blocked(source.reason ?? "Resolve the approved material scope before signing off.");
  const handover = source.handoverRequired ? await readMaterialHandover(projectId, source, session) : null;
  if (source.handoverRequired && !handover?.acknowledgedAt) {
    return blocked("Procurement must acknowledge the current handover checklist before Designer sign-off.");
  }
  if (handover && await pendingManualMaterialReviews(projectId, source, session, handover.itemKeys)) {
    return blocked("Complete the reviews for the materials in the handover checklist before Designer sign-off.");
  }
  const readiness = await readMaterialSignoffReadiness(projectId, source, session);
  if (!readiness.ready) {
    const affected = readiness.blockingItems[0];
    return blocked(affected ? `${affected.description}: ${affected.reason}` : "Complete material sign-off before Designer sign-off.");
  }
  await fenceMaterialSignoffConfiguration(source, session);
  if (handover) await fenceManualMaterials((source.manualCandidates ?? []).filter(item => handover.itemKeys.includes(item.key)), session);
  const materialDigest = readiness.digest ?? source.digest;
  return { materialSignoffDigest: handover ? designSignoffDigest({ materialDigest, handover }) : materialDigest,
    materialSignoffCoverage: source.items.map(({ key, sourceLineItemKey }) => ({ key, sourceLineItemKey })) };
}

async function releasedMaterials(projectId: string, session: ClientSession) {
  // Approval history predates this feature. Establish marker coverage before resolving current data.
  const signed = await DesignPlanSignoffModel.findOne({ projectId }).sort({ signedAt: -1, _id: -1 })
    .select({ materialSignoffDigest: 1, materialSignoffCoverage: 1 }).session(session).lean();
  if (!signed?.materialSignoffDigest) return null;
  const source = await readMaterialSignoffSource(projectId, undefined, session);
  if (source.status !== "available" || !source.digest) return blocked(source.reason ?? "The approved material scope is no longer available.");
  const readiness = await readMaterialSignoffReadiness(projectId, source, session);
  return { source, readiness, signedCoverage: (signed.materialSignoffCoverage ?? []) as Array<{ key: string; sourceLineItemKey: string }> };
}

export async function fenceMaterialSignoffConfiguration(source: MaterialSignoffSource, session: ClientSession) {
  const revisions = new Map(source.items.map(item => [item.mainLineId, item.materialRevisionId]));
  for (const [mainLineId, revisionId] of [...revisions.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const result = await AiEstimatorKnowledgeMainLineModel.updateOne({
      _id: mainLineId, activeRevisionId: revisionId, draftRevisionId: null, status: { $ne: "archived" }
    }, { $inc: { dependencyEpoch: 1 } }, { timestamps: false, session });
    if (!result.matchedCount) blocked("Material Configuration changed during sign-off. Refresh and review the affected materials.");
  }
}

function assertReleasedCoverage(released: NonNullable<Awaited<ReturnType<typeof releasedMaterials>>>, key: string) {
  if (released.signedCoverage.some(item => item.sourceLineItemKey === key && !released.source.items.some(current => current.key === item.key))) {
    blocked("A material required by the signed design is no longer mapped. Reconcile the material scope before ordering.");
  }
}
export interface SignedDirectMaterial {
  sourceLineItemKey: string;
  materialSignoffItemKey?: string | null;
  itemName: string;
  brand: string;
  vendorId: string | null;
  uomCode: string;
  uomName: string;
  quantityMilliUnits: number | null;
  unitPricePaise: number;
  targetDate?: string | null;
}

export async function assertSignedDirectMaterials(projectId: string, lines: readonly SignedDirectMaterial[], session: ClientSession) {
  const released = await releasedMaterials(projectId, session);
  const snapshots = new Map<number, MaterialDemandSnapshot>();
  if (!released) return snapshots;
  const sums = new Map<string, number>();
  await fenceMaterialSignoffConfiguration(released.source, session);
  for (const [index, line] of lines.entries()) {
    assertReleasedCoverage(released, line.sourceLineItemKey);
    const scoped = released.source.items.filter(item => item.sourceLineItemKey === line.sourceLineItemKey);
    if (!scoped.length && !line.materialSignoffItemKey) continue;
    const approved = released.readiness.approvedItems.find(item => item.sourceLineItemKey === line.sourceLineItemKey
      && item.key === line.materialSignoffItemKey);
    if (!approved) return blocked("Select a current approved material for this purchase line.");
    const { baseline, proposal } = approved;
    const vendor = released.source.options.vendors.find(candidate => candidate.id === proposal.vendorId);
    if (!vendor || proposal.vendorId !== line.vendorId || proposal.unitPricePaise !== line.unitPricePaise ||
      procurementItemIdentity(proposal.description) !== procurementItemIdentity(line.itemName) ||
      !proposal.brandName || procurementItemIdentity(proposal.brandName) !== procurementItemIdentity(line.brand)) {
      blocked(`${baseline.description}: use the material, brand, vendor and price approved in material sign-off.`);
    }
    if (line.targetDate && line.targetDate !== proposal.deliveryDate) blocked(`${baseline.description}: use the delivery date approved in material sign-off.`);
    const unit = procurementItemIdentity(proposal.unit);
    if (![line.uomCode, line.uomName].map(procurementItemIdentity).includes(unit)) {
      blocked(`${baseline.description}: use the approved material unit.`);
    }
    if (!line.quantityMilliUnits) blocked(`${baseline.description}: enter the approved order quantity.`);
    const used = (sums.get(approved.key) ?? 0) + line.quantityMilliUnits!;
    const approvedMilli = quantityMilliUnits(proposal.quantity);
    if (!Number.isSafeInteger(used) || approvedMilli === null || used > approvedMilli) {
      blocked(`${baseline.description}: the order exceeds the quantity verified in material sign-off.`);
    }
    sums.set(approved.key, used);
    if (!baseline.demandSnapshot) blocked("The approved material specification snapshot is unavailable.");
    snapshots.set(index, signedSnapshot(released.source, baseline.demandSnapshot!, approved.key, proposal, String(line.quantityMilliUnits! / 1_000)));
  }
  return snapshots;
}

function quantityMilliUnits(value: string): number | null {
  const match = /^([0-9]+)(?:\.([0-9]+))?$/u.exec(value);
  if (!match) return null;
  const fractional = match[2] ?? "";
  if (fractional.slice(3).replace(/0/g, "")) return null;
  const result = Number(match[1]) * 1_000 + Number(fractional.slice(0, 3).padEnd(3, "0"));
  return Number.isSafeInteger(result) && result > 0 ? result : null;
}

export async function assertSignedOrderItems(projectId: string, lines: readonly {
  procurementItemId: string; quantityMilliUnits: number; unitPricePaise: number; vendorId?: string;
  materialRequirements?: readonly MaterialDemandSnapshot[]; targetDate?: string | null;
}[], session: ClientSession, fallbackVendorId?: string, commit?: { excludeOrderId?: string }) {
  const ids = [...new Set(lines.map(line => line.procurementItemId))];
  const rows = await ProjectProcurementItemModel.find({ _id: { $in: ids }, projectId }).session(session).lean();
  const byId = new Map(rows.map(row => [String(row._id), row]));
  const input = lines.map(line => {
    const item = byId.get(line.procurementItemId);
    if (!item) return blocked("A purchase item no longer belongs to this project.");
    return { sourceLineItemKey: item.sourceLineItemKey ?? "", materialSignoffItemKey: item.materialSignoffItemKey,
      itemName: item.itemName, brand: item.brand, vendorId: line.vendorId ?? fallbackVendorId ?? item.vendorId,
      uomCode: item.uomCode, uomName: item.uomName, quantityMilliUnits: line.quantityMilliUnits, unitPricePaise: line.unitPricePaise, targetDate: line.targetDate };
  });
  const snapshots = await assertSignedDirectMaterials(projectId, input, session);
  const frozen = new Map(lines.flatMap((line, index) => {
    const snapshot = snapshots.get(index);
    if (commit && snapshot && line.targetDate !== snapshot.approvedMaterialDeliveryDate) {
      return blocked("The purchase revision must use the delivery date approved in material sign-off.");
    }
    if (commit && (snapshot || line.materialRequirements?.some(saved => saved.materialSignoffItemKey))
      && designSignoffDigest(line.materialRequirements ?? []) !== designSignoffDigest(snapshot ? [snapshot] : [])) {
      return blocked("Material sign-off changed since the purchase revision was prepared. Resubmit it against the current approvals.");
    }
    return snapshot ? [[line.procurementItemId, snapshot] as const] : [];
  }));
  if (commit && frozen.size) await assertRemainingMaterialQuantities(projectId, [...frozen.values()], session, commit.excludeOrderId);
  return frozen;
}

interface BasketMaterialLine {
  sourceLineItemKey: string;
  materialRequirements?: readonly MaterialDemandSnapshot[];
}

export async function projectSignedBasketMaterials<T extends BasketMaterialLine>(
  projectId: string, lines: T[], session: ClientSession, vendorId?: string
): Promise<T[]> {
  const released = await releasedMaterials(projectId, session);
  if (!released) return lines;
  await fenceMaterialSignoffConfiguration(released.source, session);
  return lines.map(line => {
    assertReleasedCoverage(released, line.sourceLineItemKey);
    const scoped = released.source.items.filter(item => item.sourceLineItemKey === line.sourceLineItemKey);
    if (!scoped.length) return line;
    const materials = scoped.map(item => {
      const approved = released.readiness.approvedItems.find(candidate => candidate.key === item.key);
      if (!approved || !item.demandSnapshot) return blocked(`${item.description}: complete material sign-off before purchasing.`);
      const { proposal } = approved;
      if (vendorId && (proposal.vendorId !== vendorId || !released.source.options.vendors.some(vendor => vendor.id === vendorId))) {
        return blocked(`${item.description}: the award vendor does not match the approved material supplier.`);
      }
      const approvedQuantity = quantityMilliUnits(proposal.quantity);
      const requiredQuantity = quantityMilliUnits(item.requiredQuantity);
      if (approvedQuantity === null || requiredQuantity === null || approvedQuantity < requiredQuantity || proposal.unit !== item.unit) {
        return blocked(`${item.description}: use a separate material order for partial quantities or a different purchase unit.`);
      }
      return signedSnapshot(released.source, item.demandSnapshot, item.key, proposal, item.requiredQuantity);
    });
    return { ...line, materialRequirements: materials };
  });
}

export async function assertSignedBasketMaterials(projectId: string, lines: BasketMaterialLine[], vendorId: string, session: ClientSession) {
  const current = await projectSignedBasketMaterials(projectId, lines, session, vendorId);
  for (const [index, line] of lines.entries()) {
    if (designSignoffDigest(line.materialRequirements ?? []) !== designSignoffDigest(current[index]?.materialRequirements ?? [])) {
      blocked("The material approvals changed after the BOQ was prepared. Refresh and resubmit the vendor scope.");
    }
  }
  await assertRemainingMaterialQuantities(projectId, lines.flatMap(line => line.materialRequirements ?? []), session);
}

function signedSnapshot(source: MaterialSignoffSource, baseline: MaterialDemandSnapshot, key: string, proposal: {
  materialItemId: string; materialRevisionId: string; description: string; brandName?: string;
  specification?: MaterialDemandSnapshot["specification"]; unitPricePaise: number; vendorId: string; deliveryDate: string;
}, requiredQuantity: string): MaterialDemandSnapshot {
  const alternative = baseline.materialItemId !== proposal.materialItemId
    ? source.alternatives?.find(item => item.materialItemId === proposal.materialItemId && item.materialRevisionId === proposal.materialRevisionId)
    : undefined;
  const { qualityRequirements: originalQuality, ...basis } = baseline;
  const qualityRequirements = alternative ? alternative.qualityRequirements : originalQuality;
  return { ...basis,
    ...(qualityRequirements ? { qualityRequirements } : {}),
    ...(alternative ? { specificationDefinitionId: alternative.specificationDefinitionId ?? null,
      materialTypeName: alternative.materialTypeName } : {}),
    materialItemId: proposal.materialItemId, revisionId: proposal.materialRevisionId,
    description: proposal.description, brandName: proposal.brandName, specification: proposal.specification, requiredQuantity,
    materialSignoffItemKey: key, approvedMaterialDeliveryDate: proposal.deliveryDate, approvedMaterialUnitPricePaise: proposal.unitPricePaise, approvedMaterialVendorId: proposal.vendorId };
}

async function assertRemainingMaterialQuantities(projectId: string, materials: readonly MaterialDemandSnapshot[],
  session: ClientSession, excludeOrderId?: string) {
  const keys = [...new Set(materials.flatMap(material => material.materialSignoffItemKey ? [material.materialSignoffItemKey] : []))];
  if (!keys.length) return;
  const released = await releasedMaterials(projectId, session);
  if (!released) return blocked("No current material sign-off is available for this order.");
  const orders = await ProjectPurchaseOrderModel.find({ projectId, cancelledAt: null, approvedRevisionId: { $ne: null },
    ...(excludeOrderId ? { _id: { $ne: excludeOrderId } } : {}) })
    .select({ approvedRevisionId: 1 }).session(session).lean();
  const revisions = orders.length ? await ProjectPurchaseOrderRevisionModel.find({ projectId,
    _id: { $in: orders.map(order => order.approvedRevisionId) },
    "lines.materialRequirements.materialSignoffItemKey": { $in: keys }
  }).select({ lines: 1 }).session(session).lean() : [];
  const all = [...materials, ...revisions.flatMap(revision => revision.lines.flatMap((line: { materialRequirements?: MaterialDemandSnapshot[] }) => line.materialRequirements ?? []))];
  for (const key of keys) {
    const approval = released.readiness.approvedItems.find(candidate => candidate.key === key);
    if (!approval) return blocked("A material sign-off approval is no longer current.");
    const maximum = quantityMilliUnits(approval.proposal.quantity);
    let used = 0;
    for (const material of all.filter(item => item.materialSignoffItemKey === key)) {
      const quantity = quantityMilliUnits(material.requiredQuantity);
      if (quantity === null) return blocked("An existing order's material quantity requires reconciliation.");
      used += quantity;
    }
    if (maximum === null || !Number.isSafeInteger(used) || used > maximum) {
      blocked(`${approval.baseline.description}: this order would exceed the approved material quantity across current orders.`);
    }
  }
}
