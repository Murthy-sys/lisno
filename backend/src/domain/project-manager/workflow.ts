import { z } from "zod";
import { PM_QUERY_CATEGORIES, type PMWorkflowCheck, type PMStageStatus } from "../../contracts/project-manager-workflow.js";

const id = z.string().trim().min(1).max(160);
const evidence = z.array(id).max(12).refine(ids => new Set(ids).size === ids.length, "Evidence must be distinct.");
const base = { expectedVersion: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER - 1), idempotencyKey: z.string().trim().min(8).max(128), sourceToken: z.string().regex(/^[a-f0-9]{64}$/u) };
const reason = z.string().trim().min(3).max(2000);
export const pmWorkflowCommandSchema = z.discriminatedUnion("action", [
  z.object({ ...base, action: z.literal("recover_execution_timing"), reason }).strict(),
  z.object({ ...base, action: z.literal("revise_schedule"), startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u), totalDays: z.number().int().min(6).max(5840), calendarVersion: z.number().int().nonnegative(), reason }).strict(),
  z.object({ ...base, action: z.literal("acknowledge_handover"), comments: z.string().trim().max(2000) }).strict(),
  z.object({ ...base, action: z.literal("save_checks"), answers: z.array(z.object({ id, answer: z.enum(["pass", "fail"]), remarks: z.string().trim().max(2000), evidenceIds: evidence }).strict()).min(1).max(200).refine(rows => new Set(rows.map(row => row.id)).size === rows.length, "Checklist IDs must be distinct.") }).strict(),
  z.object({ ...base, action: z.literal("acknowledge_readiness"), comments: reason, evidenceIds: evidence }).strict(),
  z.object({ ...base, action: z.literal("sign_off"), comments: reason, evidenceIds: evidence }).strict(),
  z.object({ ...base, action: z.literal("create_query"), recordId: z.string().regex(/^pm-query-[A-Za-z0-9-]{8,100}$/u), title: z.string().trim().min(1).max(300), description: reason, category: z.enum(PM_QUERY_CATEGORIES), assignedToId: id, priority: z.enum(["low", "normal", "high", "critical"]), mandatory: z.boolean(), evidenceIds: evidence, dependencyIds: z.array(id).max(100).refine(ids => new Set(ids).size === ids.length), sourceId: z.string().trim().min(1).max(500).nullable() }).strict(),
  z.object({ ...base, action: z.literal("act_query"), queryId: id, queryVersion: z.number().int().positive(), status: z.enum(["open", "in_progress", "resolved", "closed"]), remarks: reason, assignedToId: id.optional(), evidenceIds: evidence }).strict()
]);

export const INITIAL_WORKFLOW_CHECKS: ReadonlyArray<Pick<PMWorkflowCheck, "id" | "section" | "label" | "required">> = [
  ...[
    ["physical", "Physical site inspection"], ["measurements", "Site measurements verified"],
    ["electrical", "Electrical assessment"], ["plumbing", "Plumbing assessment"], ["civil", "Civil condition assessment"],
    ["design", "Design versus actual site verified"], ["constraints", "Site constraints and dependencies reviewed"],
    ["readiness", "Site readiness confirmed"], ["photos", "Site inspection photographs"], ["issues", "Site issues and observations recorded"]
  ].map(([id, label]) => ({ id: `inspection-${id}`, section: "inspection" as const, label: label!, required: true })),
  ...[
    ["labour", "Labour availability confirmed"], ["contractors", "Contractor allocation confirmed"], ["vendors", "Vendor coordination"],
    ["equipment", "Tools and equipment readiness"], ["access", "Site access and permissions"], ["safety", "Safety arrangements"],
    ["materials", "Initial material availability"], ["commencement", "Work commencement readiness"]
  ].map(([id, label]) => ({ id: `mobilization-${id}`, section: "mobilization" as const, label: label!, required: true }))
];
export const FINAL_QUALITY_CHECKS = [
  ["measurements", "Measurement verification"], ["specifications", "Material specification verification"],
  ["installation", "Installation quality"], ["finishing", "Finishing quality"],
  ["services", "Electrical and plumbing checks"], ["design", "Design compliance verification"], ["photos", "Inspection photographs"]
] as const;

export function workflowStatus(input: { complete: boolean; blockers: readonly string[]; overdue: boolean; pending?: "acknowledgement" | "review"; started: boolean }): PMStageStatus {
  if (input.complete) return "completed";
  if (input.blockers.length) return "blocked";
  if (input.overdue) return "delayed";
  if (input.pending) return input.pending === "review" ? "pending_review" : "pending_acknowledgement";
  return input.started ? "in_progress" : "not_started";
}
