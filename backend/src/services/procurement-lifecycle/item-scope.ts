import type { ClientSession } from "mongoose";
import type { LifecycleItem, LifecycleItemScope } from "../../contracts/procurement-lifecycle.js";
import { lcDigest, lcMissing } from "../../domain/procurement-lifecycle.js";
import { procurementItemSourceSnapshot, type ApprovedProcurementSnapshot } from "../procurement.service.js";

export function lifecycleItemScopes(projectId: string, snapshot: ApprovedProcurementSnapshot): LifecycleItemScope[] {
  return snapshot.allLineItems.filter(line => line.included).map(line => {
    const identity = { projectId, estimateId: snapshot.estimateId, estimateVersion: snapshot.estimateVersion,
      estimateReviewRoundId: snapshot.estimateReviewRoundId, sourceLineItemKey: line.key };
    return { ...identity, id: `proc-item-${lcDigest(identity)}`, mainLineId: line.mainLineId ?? null,
      basketId: line.mainBasketId ?? line.sectionId, itemName: line.mainLineName ?? line.specification,
      roomId: line.roomId ?? null, roomName: line.roomName };
  });
}

/** Call only after project authorization, within the caller's transaction. */
export async function resolveLifecycleItemScope(projectId: string, scopeId: string | undefined,
  session: ClientSession, forWrite = false, options: { allowBeforeDesignSignoff?: boolean } = {}): Promise<LifecycleItemScope | null> {
  if (scopeId === undefined) return null;
  const snapshot = await procurementItemSourceSnapshot(projectId, session, forWrite, options);
  const scope = lifecycleItemScopes(projectId, snapshot).find(item => item.id === scopeId);
  if (!scope) lcMissing();
  return scope;
}

export function itemMatchesScope(item: Pick<LifecycleItem, "scopeId" | "sourceLineItemKey">, scope: LifecycleItemScope): boolean {
  return item.scopeId === scope.id && item.sourceLineItemKey === scope.sourceLineItemKey;
}
