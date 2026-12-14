import type { ClientSession } from "mongoose";
import type { ExecutionDateMode } from "../contracts/vendor-execution.js";
import { resolvePmcOrderRouting } from "./pmc-client-payments/source.js";

/** Date semantics follow the exact issued line, including mixed PMC/non-PMC orders. */
export async function readExecutionDateMode(
  projectId: string,
  orderId: string,
  sourceLineItemKey: string,
  session?: ClientSession
): Promise<ExecutionDateMode> {
  if (!projectId || !orderId || !sourceLineItemKey) return "unavailable";
  const routing = await resolvePmcOrderRouting(projectId, orderId, session);
  if (!routing.classificationAvailable) return "unavailable";
  const lines = routing.lines.filter(line => line.sourceLineItemKey === sourceLineItemKey);
  if (lines.length !== 1) return "unavailable";
  return lines[0]!.route === "lisno_finance" ? "reference"
    : lines[0]!.route === "client_to_vendor" ? "schedule" : "unavailable";
}
