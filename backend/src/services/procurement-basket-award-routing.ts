import type { ClientSession } from "mongoose";
import { ApiError } from "../middleware/errors.js";
import { procurementItemSourceSnapshot } from "./procurement.service.js";

/** Commercial approval follows the estimate's approved mode, never current Configuration. */
export async function basketAwardApprovalRoute(projectId: string, sourceKeys: readonly string[], session: ClientSession): Promise<"client" | "internal"> {
  const source = await procurementItemSourceSnapshot(projectId, session);
  const modes = sourceKeys.map(key => {
    const lines = source.allLineItems.filter(line => line.key === key && line.included);
    if (lines.length !== 1) throw new ApiError(409, "PROCUREMENT_BASKET_APPROVAL_SOURCE_UNAVAILABLE", "The approved item source is unavailable. Refresh the proposal.");
    const mode = lines[0]!.approvedPricingMode;
    if (mode !== "pmc" && mode !== "sub_vendor" && mode !== "in_house")
      throw new ApiError(409, "PROCUREMENT_BASKET_APPROVAL_SOURCE_UNAVAILABLE", "The approved item payment mode is unavailable. Reconcile the approved source before awarding.");
    return mode === "pmc";
  });
  if (!modes.length) throw new ApiError(409, "PROCUREMENT_BASKET_APPROVAL_SOURCE_UNAVAILABLE", "The award has no approved items.");
  if (modes.some(Boolean) && !modes.every(Boolean)) throw new ApiError(409, "PROCUREMENT_BASKET_MIXED_APPROVAL_SCOPE", "PMC and non-PMC items need separate award proposals so each follows its own approval route.");
  return modes.every(Boolean) ? "client" : "internal";
}
