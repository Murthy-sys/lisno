import type { ClientSession } from "mongoose";
import { studyReadiness } from "../domain/case-studies.js";
import { indiaLocalDate } from "../domain/chat-hours.js";
import { CaseStudy } from "../models/CaseStudy.js";

// Both PM edits and final closure write the project in their transactions.
// A concurrent replacement therefore forces a retry against fresh evidence.
export async function completionStudy(projectId: string, session: ClientSession, at: Date) {
  const row = await CaseStudy.findOne({ projectId }).session(session).lean();
  const result = studyReadiness(row, indiaLocalDate(at));
  return { ...result, message: "The assigned PM must complete the case study. Missing items include " + result.missing.join(", ") + "." };
}
