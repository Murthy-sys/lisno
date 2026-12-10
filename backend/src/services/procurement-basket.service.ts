import type { ProcurementBiddingBase } from "../contracts/procurement-bidding-base.js";
import { hasPermission } from "../domain/authorization.js";
import { readCurrentMaterialVendorPrices } from "./material-vendor-pricing.service.js";
import { readProjectMaterialDemand } from "./project-material-demand.service.js";
import mongoose, { type ClientSession } from "mongoose";
import { projectProcurementBaskets, projectProcurementBasketDetail, type ProcurementBasketDetailDto, type ProcurementBasketSummaryDto } from "../domain/procurement-basket-projection.js";
import { projectProcurementBasketModeGroups, type ProcurementBasketModeGroup } from "../domain/procurement-basket-mode-groups.js";
import { projectProcurementBasketPriorityGroups, procurementPriorityItemIncluded, type ProcurementBasketPriorityGroup } from "../domain/procurement-basket-priority-groups.js";
import { isApprovedInHouseComponentSource, procurementComponentTargetKey } from "../domain/procurement-in-house-components.js";
import { ApiError } from "../middleware/errors.js";
import { ProjectPurchaseOrderModel } from "../models/ProjectPurchaseOrder.js";
import { ProjectPurchaseOrderRevisionModel } from "../models/ProjectPurchaseOrderRevision.js";
import { AiEstimatorKnowledgeBasketModel } from "../models/AiEstimatorKnowledgeBasket.js";
import { AiEstimatorKnowledgeSubBasketModel } from "../models/AiEstimatorKnowledgeSubBasket.js";
import type { PublicUser } from "./auth.service.js";
import { assertProcurementProjectAccess } from "./procurement.service.js";
import { buildProjectPurchaseOrderPreparation } from "./project-purchase-order-preparation.service.js";
import { readProcurementPriorities } from "./procurement-basket-priority.service.js";

export interface ProcurementBasketService {
  list(actor: PublicUser, projectId: string): Promise<{ projectId: string; estimateSource: ProcurementBasketDetailDto["estimateSource"];
    baskets: ProcurementBasketSummaryDto[]; modeGroups: ProcurementBasketModeGroup[]; priorityGroups: ProcurementBasketPriorityGroup[] }>;
  get(actor: PublicUser, projectId: string, basketId: string): Promise<ProcurementBasketDetailDto>;
}

/** Basket money is grouped from the approved preparation and approved PO revisions in one snapshot. */
export function createProcurementBasketService(materialEngineEnabled = false): ProcurementBasketService {
  return {
    list(actor, projectId) {
      return transaction(async session => {
        await assertProcurementProjectAccess(actor, projectId, session);
        const { baskets, preparation, committedBySourceLine } = await preparedBasketRead(projectId, session);
        const priorityMainLineIds = baskets.flatMap(basket => basket.lines.flatMap(line =>
          line.source === "configuration" && line.mainLineId && (procurementPriorityItemIncluded(line) ||
            (committedBySourceLine.get(line.sourceLineItemKey) ?? 0) > 0) ? [line.mainLineId] : []));
        const priorities = await readProcurementPriorities(priorityMainLineIds, session);
        return { projectId, estimateSource: preparation.estimateSource,
          modeGroups: projectProcurementBasketModeGroups(baskets, committedBySourceLine),
          priorityGroups: projectProcurementBasketPriorityGroups(baskets, priorities, committedBySourceLine),
          baskets: baskets.map(({ lines: _lines, projectId: _projectId, estimateSource: _estimateSource,
            preparationDigest: _preparationDigest, inHouseComponentBreakdown: _componentBreakdown, ...summary }) => summary) };
      });
    },
    get(actor, projectId, basketId) {
      return transaction(async session => {
        await assertProcurementProjectAccess(actor, projectId, session);
        const basket = (await preparedBaskets(projectId, session)).find(row => row.id === basketId);
        if (!basket) throw new ApiError(404, "PROCUREMENT_BASKET_NOT_FOUND", "This approved main basket is unavailable.");
        if (materialEngineEnabled) {
          const materials = await readProjectMaterialDemand(projectId, basket.estimateSource.estimateId,
            basket.lines.filter(line => line.included).map(line => ({
              sourceLineItemKey: line.sourceLineItemKey, mainLineId: line.mainLineId,
              quantity: line.approvedQuantity, workUomId: line.mode?.uom?.id ?? null
            })), session);
          for (const line of basket.lines) {
            const demand = materials.get(line.sourceLineItemKey);
            if (demand) line.materialDemand = demand;
          }
          if (hasPermission(actor.role, "procurement.material_configuration.vendor_prices.manage")) {
            const targets = basket.lines.flatMap(line => line.mainLineId
              ? (line.materialDemand?.snapshots ?? []).map(item => ({
                mainLineId: line.mainLineId!, itemId: item.materialItemId,
                materialUnit: item.materialUnit, packQuantity: item.packQuantity
              })) : []);
            const distinct = [...new Map(targets.map(target => [JSON.stringify(target), target])).values()];
            try {
              const prices = await readCurrentMaterialVendorPrices(distinct, session, new Date());
              for (const line of basket.lines) {
                const applicable = prices.filter(price => price.mainLineId === line.mainLineId &&
                  line.materialDemand?.snapshots.some(item => item.materialItemId === price.itemId &&
                    item.materialUnit === price.priceUnit &&
                    (price.basis === "per_unit" || item.packQuantity === price.packQuantity?.quantity)));
                if (applicable.length) line.materialVendorPrices = applicable;
              }
            } catch (error) {
              if (!(error instanceof ApiError) || error.code !== "MATERIAL_VENDOR_PRICE_COMPARISON_LIMIT") throw error;
              for (const line of basket.lines) if (line.materialDemand?.snapshots.length) line.materialVendorPriceIssue = error.message;
            }
          }
        }
        return projectProcurementBasketDetail(basket);
      });
    }
  };
}

export async function preparedBaskets(projectId: string, session: ClientSession): Promise<ProcurementBasketDetailDto[]> {
  return (await preparedBasketRead(projectId, session)).baskets;
}

async function preparedBasketRead(projectId: string, session: ClientSession) {
  const biddingReferences = new Map<string, ProcurementBiddingBase>();
  const preparation = await buildProjectPurchaseOrderPreparation(projectId, session, { biddingReferenceSink: biddingReferences });
  const approved = await ProjectPurchaseOrderModel.find({ projectId, approvedRevisionId: { $ne: null }, cancelledAt: null })
    .select({ approvedRevisionId: 1 }).session(session).lean();
  const revisions = await ProjectPurchaseOrderRevisionModel.find({ projectId,
    _id: { $in: approved.map(order => order.approvedRevisionId) } }).select({ _id: 1, lines: 1 }).session(session).lean();
  if (revisions.length !== approved.length) throw new ApiError(409, "PROCUREMENT_BASKET_COMMITMENT_CONFLICT", "An approved order revision is missing.");
  const committedBySourceLine = new Map<string, number>();
  for (const revision of revisions) for (const line of revision.lines ?? []) {
    const sourceLineItemKey = String(line.sourceLineItemKey);
    const amount = Number(line.netPaise);
    if (!Number.isSafeInteger(amount) || amount < 0) throw new ApiError(409, "PROCUREMENT_BASKET_COMMITMENT_CONFLICT", "An approved order amount is invalid.");
    const sum = BigInt(committedBySourceLine.get(sourceLineItemKey) ?? 0) + BigInt(amount);
    if (sum > BigInt(Number.MAX_SAFE_INTEGER)) throw new ApiError(409, "PROCUREMENT_BASKET_COMMITMENT_CONFLICT", "Approved commitments exceed the supported range.");
    committedBySourceLine.set(sourceLineItemKey, Number(sum));
  }
  const targets = preparation.estimateLines.filter(isApprovedInHouseComponentSource).flatMap(line =>
    line.mode?.state === "ready" && line.mode.preview?.mode === "in_house" ? line.mode.preview.components : [])
    .filter(component => component.componentId && component.componentBasketId);
  const basketIds = [...new Set(targets.map(component => component.componentBasketId!))];
  const subBasketIds = [...new Set(targets.flatMap(component => component.componentSubBasketId ? [component.componentSubBasketId] : []))];
  // Read target labels in the same snapshot; a source Main Line may reference another basket.
  const componentBaskets = basketIds.length ? await AiEstimatorKnowledgeBasketModel.find({ _id: { $in: basketIds }, status: { $ne: "archived" } })
    .select({ _id: 1, name: 1 }).session(session).lean() : [];
  const componentSubBaskets = subBasketIds.length ? await AiEstimatorKnowledgeSubBasketModel.find({ _id: { $in: subBasketIds }, status: { $ne: "archived" } })
    .select({ _id: 1, basketId: 1, name: 1 }).session(session).lean() : [];
  const basketNames = new Map(componentBaskets.map(row => [String(row._id), String(row.name)]));
  const subBaskets = new Map(componentSubBaskets.map(row => [String(row._id), row]));
  const componentTargetNames = new Map(targets.map(component => {
    const basketId = component.componentBasketId!;
    const subBasketId = component.componentSubBasketId ?? null;
    const subBasket = subBasketId ? subBaskets.get(subBasketId) : undefined;
    const basketName = basketNames.get(basketId) ?? null;
    return [procurementComponentTargetKey(basketId, subBasketId), { basketName,
      subBasketName: basketName && subBasket && String(subBasket.basketId) === basketId ? String(subBasket.name) : null }];
  }));
  const baskets = projectProcurementBaskets(preparation, committedBySourceLine, componentTargetNames);
  for (const basket of baskets) for (const line of basket.lines) {
    const reference = biddingReferences.get(line.sourceLineItemKey);
    if (reference) line.biddingReference = reference;
  }
  return { preparation, committedBySourceLine, baskets };
}

const transaction = <T>(operation: (session: ClientSession) => Promise<T>) =>
  mongoose.connection.transaction(operation, { readConcern: { level: "snapshot" }, readPreference: "primary" });
