import type { ClientSession } from "mongoose";
import { approvedEstimateLineItemKey } from "../../domain/estimate-line-item.js";
import { ProjectPurchaseOrderRevisionModel } from "../../models/ProjectPurchaseOrderRevision.js";
import { EstimateClientReviewRoundModel } from "../../models/EstimateClientReviewRound.js";
import { resolvePmcOrderRouting } from "../pmc-client-payments/source.js";
import type { MilestoneRequestBlocker } from "../../contracts/procurement-milestone-payment-requests.js";
type Row = Record<string, any>;
/** Route each issued order from its frozen approved source, never from sibling orders. */
export async function milestoneRequestEligibility(projectId: string, orderId: string, session: ClientSession): Promise<{ eligible: boolean; blockers: MilestoneRequestBlocker[] }> {
  const blocked = (code: string, message: string) => ({ eligible: false, blockers: [{ code, message }] });
  const unavailable = () => blocked("MILESTONE_CLASSIFICATION_UNAVAILABLE", "This issued order's approved payment classification is unavailable.");
  const routing = await resolvePmcOrderRouting(projectId, orderId, session);
  if (!routing.classificationAvailable) return unavailable();
  if (routing.hasPmc) return blocked("PMC_FLOW_UNCHANGED", "PMC or mixed-line orders use their existing payment workflow.");
  // The existing routing resolver tolerates absent historical pricing modes. New
  // Procurement requests require an explicit non-PMC mode on every issued line.
  const revision = await ProjectPurchaseOrderRevisionModel.findOne({ _id: routing.orderRevisionId, projectId, orderId }).session(session).lean() as Row | null;
  if (!revision?.lines?.length) return unavailable();
  const rounds = new Map<string, Row | null>();
  for (const line of revision.lines as Row[]) {
    const key = JSON.stringify([line.estimateReviewRoundId, line.estimateId, line.estimateVersion]);
    if (!rounds.has(key)) rounds.set(key, await EstimateClientReviewRoundModel.findOne({ _id: line.estimateReviewRoundId,
      projectId, estimateId: line.estimateId, estimateVersion: line.estimateVersion, status: "approved" }).session(session).lean() as Row | null);
    const entries: Row[] = rounds.get(key)?.estimateSnapshot?.lineItems ?? [];
    const matches = entries.filter((entry, index) => approvedEstimateLineItemKey({ id: entry.id, estimateId: line.estimateId,
      estimateVersion: line.estimateVersion, index }) === line.sourceLineItemKey);
    if (matches.length !== 1 || !matches[0]!.included || !["in_house", "sub_vendor"].includes(matches[0]!.pricingMode)) return unavailable();
  }
  return { eligible: true, blockers: [] };
}
