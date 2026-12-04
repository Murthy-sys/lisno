import { executionChoiceOption, type ExecutionChoiceOptionId, type ExecutionChoiceRecord, type ExecutionChoiceSelection } from "./project-execution-choice.js";

/** File classification is independent of ordinary/replacement upload purpose. */
export const DESIGN_LAYOUT_TYPES = ["layout_2d", "layout_3d", "renders"] as const;
export type DesignLayoutType = typeof DESIGN_LAYOUT_TYPES[number];
export const DESIGN_LAYOUT_LABELS: Readonly<Record<DesignLayoutType, string>> = Object.freeze({ layout_2d: "2D layout", layout_3d: "3D layout", renders: "Renders" });

export function isDesignLayoutType(value: unknown): value is DesignLayoutType {
  return value === "layout_2d" || value === "layout_3d" || value === "renders";
}

export function requiredDesignLayoutTypes(optionId: ExecutionChoiceOptionId): DesignLayoutType[] {
  return executionChoiceOption(optionId).phases.map(phase => phase.id).filter((id): id is DesignLayoutType => isDesignLayoutType(id) && id !== "renders");
}

/** Persisted once on the original upload; inherited by replacement lineage. */
export interface DesignLayoutClassification {
  classifiedAt: string;
  classifiedById: string;
  choiceHistoryEventId: string;
  choiceDefinitionVersion: 1;
}

export interface DesignLayoutCoverage {
  layoutType: DesignLayoutType;
  /** Current non-deleted uploads of this type, including extraction in progress. */
  uploadIds: string[];
  /** Distinct original uploads contributing qualifying current drawing content. */
  qualifyingUploadIds: string[];
  /** Ready describes layout content only; existing mapping/PDF/submission checks still apply. */
  state: "missing" | "processing" | "review_pending" | "ready";
}

export interface DesignLayoutRequirements {
  status: "not_applicable" | "waiting_for_choice" | "unavailable" | "selected";
  choice: ExecutionChoiceSelection | null;
  designPlanVersion: number;
  allowedTypes: DesignLayoutType[];
  requiredTypes: DesignLayoutType[];
  coverage: DesignLayoutCoverage[];
  unclassifiedUploadIds: string[];
  missingTypes: DesignLayoutType[];
  /** Coverage is not complete drawing/PDF readiness and never bypasses existing gates. */
  coverageComplete: boolean;
  blockingReasons: string[];
  /** Changes when current layout/lineage/choice evidence changes. */
  revisionKey: string;
}

export interface ClassifyDesignLayoutCommand {
  layoutType: DesignLayoutType;
  expectedDesignPlanVersion: number;
  idempotencyKey: string;
}

/** Internal immutable evidence on a newly submitted post-approval review round. */
export interface DesignLayoutReviewSnapshot {
  version: 1;
  choice: ExecutionChoiceRecord;
  requiredTypes: DesignLayoutType[];
  layouts: Array<{
    layoutType: DesignLayoutType;
    sourceUploadId: string;
    drawingIds: string[];
    revisionIds: string[];
    documentId: string;
    manifestHash: string;
  }>;
}

/** The render evidence must identify a published document and its submitted revisions. */
export function originalRenderPdfAttachment<T extends { uploadId: string; layoutType?: string | null; mimeType?: string; byteSize?: number; sha256?: string }>(round: {
  originalRenderPdfUploadId?: string | null;
  attachments?: T[];
}): T | undefined {
  if (!round.originalRenderPdfUploadId || !Array.isArray(round.attachments)) return;
  const matches = round.attachments.filter(file => file.uploadId === round.originalRenderPdfUploadId && file.layoutType === "renders" &&
    file.mimeType === "application/pdf" && Number.isSafeInteger(file.byteSize) && Number(file.byteSize) > 0 && /^[a-f0-9]{64}$/.test(file.sha256 ?? ""));
  if (matches.length === 1) return matches[0];
}

export function submittedRenderScope(round: {
  originalRenderPdfUploadId?: string | null;
  designLayoutSnapshot?: DesignLayoutReviewSnapshot | null;
  attachments?: Array<{ uploadId: string; layoutType?: string | null }>;
  submittedRevisionIds?: string[];
}) {
  const layouts = Array.isArray(round.designLayoutSnapshot?.layouts) ? round.designLayoutSnapshot.layouts : [];
  const entries = layouts.filter(entry => entry?.layoutType === "renders");
  const uploadIds = [...new Set([
    ...entries.map(entry => entry.sourceUploadId),
    ...(round.attachments ?? []).filter(file => file.layoutType === "renders").map(file => file.uploadId),
    ...(round.originalRenderPdfUploadId ? [round.originalRenderPdfUploadId] : [])
  ])];
  const revisionIds = [...new Set(entries.flatMap(entry => entry.revisionIds ?? []))];
  const drawingIds = [...new Set(entries.flatMap(entry => entry.drawingIds ?? []))];
  const declaredLayoutIds = new Set(layouts.filter(entry =>
    entry?.layoutType === "layout_2d" || entry?.layoutType === "layout_3d").flatMap(entry => entry.revisionIds ?? []));
  const layoutRevisionIds = (round.submittedRevisionIds ?? []).filter(id =>
    !revisionIds.includes(id) && (declaredLayoutIds.has(id) || !uploadIds.length || Boolean(round.originalRenderPdfUploadId)));
  const legacySourceId = !round.originalRenderPdfUploadId && hasSubmittedFinalRenders(round) &&
    entries.length === 1 && uploadIds.length === 1 && entries[0]?.sourceUploadId === uploadIds[0] ? uploadIds[0] : undefined;
  return { uploadIds, revisionIds, drawingIds, layoutRevisionIds, legacySourceId };
}

export function hasSubmittedFinalRenders(round: {
  originalRenderPdfUploadId?: string | null;
  designLayoutSnapshot?: DesignLayoutReviewSnapshot | null;
  submittedRevisionIds?: string[];
  attachments?: Array<{ uploadId: string; layoutType?: string | null; mimeType?: string; byteSize?: number; sha256?: string }>;
}): boolean {
  if (round.originalRenderPdfUploadId) return Boolean(originalRenderPdfAttachment(round));
  const layout = round.designLayoutSnapshot;
  return layout?.version === 1 && Array.isArray(layout.requiredTypes) && layout.requiredTypes.includes("renders") &&
    Array.isArray(layout.layouts) && Array.isArray(round.submittedRevisionIds) && Array.isArray(round.attachments) &&
    layout.layouts.some(entry => entry?.layoutType === "renders" && Boolean(entry.documentId && entry.manifestHash) &&
      Array.isArray(entry.revisionIds) && entry.revisionIds.length > 0 &&
      entry.revisionIds.every((id: string) => round.submittedRevisionIds!.includes(id)) &&
      round.attachments!.some(attachment => attachment?.uploadId === entry.sourceUploadId && attachment.layoutType === "renders"));
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function strings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(item => typeof item === "string" && item.length > 0) && new Set(value).size === value.length;
}
function layoutTypes(value: unknown): value is DesignLayoutType[] {
  return strings(value) && value.every(isDesignLayoutType);
}
function same(a: readonly unknown[], b: readonly unknown[]) {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

/** Shared defensive validation; malformed applicable data must never enable an action. */
export function isDesignLayoutRequirements(value: unknown): value is DesignLayoutRequirements {
  if (!object(value) || !["not_applicable", "waiting_for_choice", "unavailable", "selected"].includes(String(value.status)) ||
    !Number.isSafeInteger(value.designPlanVersion) || Number(value.designPlanVersion) < 0 ||
    !layoutTypes(value.allowedTypes) || !layoutTypes(value.requiredTypes) || !layoutTypes(value.missingTypes) ||
    !strings(value.unclassifiedUploadIds) || !strings(value.blockingReasons) || typeof value.coverageComplete !== "boolean" ||
    typeof value.revisionKey !== "string" || !value.revisionKey || !Array.isArray(value.coverage)) return false;
  if (value.status !== "selected") {
    return value.choice === null && !value.allowedTypes.length && !value.requiredTypes.length && !value.coverage.length &&
      !value.missingTypes.length && (value.status === "not_applicable" || !value.coverageComplete);
  }
  const choice = value.choice;
  if (!object(choice) || (choice.optionId !== "option_1" && choice.optionId !== "option_2") || choice.definitionVersion !== 1 ||
    typeof choice.selectedAt !== "string" || !Number.isFinite(Date.parse(choice.selectedAt))) return false;
  const option = executionChoiceOption(choice.optionId);
  const expected = requiredDesignLayoutTypes(choice.optionId);
  if (value.requiredTypes.includes("renders")) expected.push("renders");
  if (choice.optionLabel !== option.label || !Array.isArray(choice.phases) || choice.phases.length !== option.phases.length ||
    !choice.phases.every((phase, index) => object(phase) && phase.id === option.phases[index]!.id && phase.label === option.phases[index]!.label) ||
    !same(value.allowedTypes, expected) || !same(value.requiredTypes, expected) || value.coverage.length !== expected.length) return false;
  const roots = new Set<string>();
  for (let index = 0; index < expected.length; index += 1) {
    const coverage = value.coverage[index];
    if (!object(coverage) || coverage.layoutType !== expected[index] || !strings(coverage.uploadIds) || !strings(coverage.qualifyingUploadIds) ||
      !coverage.qualifyingUploadIds.every(id => (coverage.uploadIds as string[]).includes(id)) ||
      !["missing", "processing", "review_pending", "ready"].includes(String(coverage.state))) return false;
    for (const id of coverage.uploadIds) {
      if (roots.has(id)) return false;
      roots.add(id);
    }
  }
  const missing = value.coverage.filter(item => !(item as DesignLayoutCoverage).qualifyingUploadIds.length).map(item => (item as DesignLayoutCoverage).layoutType);
  return same(value.missingTypes, missing) && (!value.coverageComplete || (!missing.length && !value.unclassifiedUploadIds.length && !value.blockingReasons.length));
}
