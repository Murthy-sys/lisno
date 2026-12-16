import { closedDealFromHistorical, closedDealFromLead, type ClosedDealFacts } from "../domain/lead-benchmarks.js";
import type { AppRepository } from "../repositories/types.js";

/**
 * Every closed deal benchmarks may use: closed leads with recorded stage history, plus hand-entered
 * past deals. `dealValuePaiseByProjectId` supplies approved contract values for won leads, when known.
 */
export async function loadClosedDealFacts(
  repository: Pick<AppRepository, "listClosedLeadsWithTransitions" | "listHistoricalDeals">,
  dealValuePaiseByProjectId: ReadonlyMap<string, number> = new Map()
): Promise<ClosedDealFacts[]> {
  const [closedLeads, historicalDeals] = await Promise.all([repository.listClosedLeadsWithTransitions(), repository.listHistoricalDeals()]);
  const facts: ClosedDealFacts[] = [];
  for (const { lead, transitions } of closedLeads) {
    const fact = closedDealFromLead({ lead, transitions,
      dealValuePaise: lead.projectId ? dealValuePaiseByProjectId.get(lead.projectId) ?? null : null });
    if (fact) facts.push(fact);
  }
  for (const deal of historicalDeals) facts.push(closedDealFromHistorical(deal));
  return facts;
}
