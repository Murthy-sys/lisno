import type { ClientSession } from "mongoose";
import { defaultExecutionPolicy } from "../domain/vendor-execution.js";
import { ExecutionReportingPolicyModel } from "../models/ExecutionReportingPolicy.js";

export async function designTimezoneAt(projectId: string, at: Date, session?: ClientSession): Promise<string> {
  const policy = await ExecutionReportingPolicyModel.findOne({ projectId, effectiveAt: { $lte: at } })
    .sort({ version: -1 }).select({ timezone: 1 }).session(session ?? null).lean();
  return policy?.timezone ?? defaultExecutionPolicy(projectId, at).timezone;
}
