import mongoose, { type ClientSession } from "mongoose";
import { canonicalizeScaledDecimal, parseScaledDecimal } from "../domain/ai-estimator-knowledge-calculation.js";
import { designSignoffDigest } from "../domain/design-signoff.js";
import {
  approvedMaterialTotal, buildMaterialSignoffProposal, eligibleMaterialAlternatives, materialSignoffCommandSchema,
  materialSignoffCostPaise, materialSignoffItemDigest, materialSignoffStatus,
  needsMaterialDesignerDecision, type MaterialSignoffAction, type MaterialSignoffAnswers, type MaterialSignoffCommand,
  type MaterialSignoffProposal, type MaterialSignoffSource, type MaterialSignoffSourceItem, type MaterialSignoffStage,
  type MaterialSignoffStatus
} from "../domain/material-signoff.js";
import { validateMaterialSignoffAnswers } from "../domain/material-signoff-template.js";
import { resolveMaterialSignoffTemplate } from "./material-signoff-template.service.js";
import { ApiError } from "../middleware/errors.js";
import { AuthorizationCoordinationModel } from "../models/AuthorizationCoordination.js";
import { AiEstimatorKnowledgeMainLineModel } from "../models/AiEstimatorKnowledgeMainLine.js";
import { EstimateModel } from "../models/Estimate.js";
import { MaterialSignoffBatchModel, MaterialSignoffEventModel, MaterialSignoffItemModel } from "../models/MaterialSignoff.js";
import { ProjectModel } from "../models/Project.js";
import { ProjectWorkflowTaskModel } from "../models/ProjectWorkflowTask.js";
import { UserModel } from "../models/User.js";
import type { AuditService } from "./audit.service.js";
import type { PublicUser } from "./auth.service.js";

type Template = NonNullable<Awaited<ReturnType<typeof resolveMaterialSignoffTemplate>>>;
type Role = "designer" | "procurement";
type StageAnswers = Partial<Record<MaterialSignoffStage, MaterialSignoffAnswers>>;
type ProposalDecision = "approve" | "reject" | "clarify";
type ChecklistCommand = Extract<MaterialSignoffCommand, { action: "save_checklist" | "submit_checklist" }>;
type ItemCommand = Exclude<MaterialSignoffCommand, { action: "acknowledge_checklist" } | ChecklistCommand>;
type ItemSelection = Extract<ItemCommand, { action: "save_draft" }>["items"][number];
type ChecklistEvidence = { template: Template; answers: MaterialSignoffAnswers };
type ChecklistDraft = ChecklistEvidence & { approvalDigest: string };
type HandoverAttribution = { actorId: string; name: string; at: string };
type StoredHandover = {
  submittedVersion: number; sourceDigest: string; approvalDigest: string; submittedBy: HandoverAttribution;
  itemKeys: string[]; acknowledgment?: HandoverAttribution; projectChecklist?: ChecklistEvidence;
};
const handoverEventKey = "project-handover-checklist";
type ItemCommandResult = {
  status: MaterialSignoffStatus;
  committed?: ItemEvidence;
  draft?: Draft;
  history: HistorySnapshot;
};
interface Draft {
  template: Template;
  answers: MaterialSignoffAnswers;
  manualBasis?: { requiredQuantity: string; unit: string; digest: string };
}
interface ItemEvidence {
  template: Template;
  answers: StageAnswers;
  proposal?: MaterialSignoffProposal;
  decision?: ProposalDecision;
  remarks?: string;
}
interface ItemRow {
  key: string;
  itemDigest: string;
  version: number;
  status: MaterialSignoffStatus;
  baseline: MaterialSignoffSourceItem;
  draft?: Draft;
  committed?: ItemEvidence;
}
interface HistorySnapshot {
  baseline: MaterialSignoffSourceItem;
  stage?: MaterialSignoffStage;
  answers?: MaterialSignoffAnswers;
  template?: Template;
  proposal?: MaterialSignoffProposal;
  decision?: ProposalDecision;
  remarks?: string;
}
interface EventRow {
  key: string;
  actorId: string;
  actorName: string;
  actorRole: Role;
  action: MaterialSignoffAction;
  commandDigest: string;
  version: number;
  itemVersion: number;
  status: MaterialSignoffStatus;
  at: string;
  snapshot: HistorySnapshot;
  attachmentIds?: string[];
}

export interface MaterialSignoffNotification {
  projectId: string;
  projectName?: string;
  recipientId: string;
  recipientRole: Role;
  actor: PublicUser;
  action: MaterialSignoffAction;
  version: number;
  itemKeys: string[];
  occurredAt: string;
  idempotencyKey: string;
}
export type ReadMaterialSignoffSource = (projectId: string, actor: PublicUser | undefined, session?: ClientSession) => Promise<MaterialSignoffSource>;
interface MaterialSignoffDependencies {
  readSource: ReadMaterialSignoffSource;
  audit: Pick<AuditService, "appendInMongoTransaction">;
  fenceSource?: (source: MaterialSignoffSource, session: ClientSession) => Promise<void>;
  validateUpload?: (projectId: string, actor: PublicUser, ids: readonly string[], session: ClientSession) => Promise<void>;
  notify?: (event: MaterialSignoffNotification, session: ClientSession) => Promise<void>;
  now?: () => Date;
}

const signingActions: readonly MaterialSignoffAction[] = ["save_draft", "submit_requirements", "save_checklist", "submit_checklist", "decide", "withdraw"];
function progressActions(role: Role, status: MaterialSignoffStatus): MaterialSignoffAction[] {
  if (role === "procurement") {
    if (status === "pending_procurement_review" || status === "returned_to_procurement") return ["request_clarification", "submit_review"];
    return [];
  }
  if (status === "pending_designer_approval") return ["decide", "withdraw"];
  if (status === "pending_procurement_review") return ["withdraw"];
  if (status === "returned_to_procurement") return ["withdraw"];
  return ["save_draft", "submit_requirements", ...(status === "cancelled" || status === "rejected" ? [] : ["withdraw" as const])];
}

function missing(): never {
  throw new ApiError(404, "MATERIAL_SIGNOFF_NOT_FOUND", "Material sign-off is unavailable for this project.");
}
function conflict(code: string, message: string): never {
  throw new ApiError(409, code, message);
}
function invalid(message: string, field: string): never {
  throw new ApiError(400, "INVALID_MATERIAL_SIGNOFF_ANSWERS", message, { [field]: message });
}

function requireAssignment(actor: PublicUser, source: MaterialSignoffSource): Role {
  if (actor.role === "designer" && actor.id === source.designerId) return "designer";
  if (actor.role === "procurement" && actor.id === source.procurementId) return "procurement";
  missing();
}

function proposalIsCurrent(source: MaterialSignoffSource, item: MaterialSignoffSourceItem, proposal: MaterialSignoffProposal) {
  if (!source.options.vendors.some(vendor => vendor.id === proposal.vendorId &&
    (vendor.itemKeys === undefined || vendor.itemKeys.includes(item.key)))) return false;
  if (!proposal.materialChanged && !proposal.brandChanged) return true;
  return eligibleMaterialAlternatives(source, item).some(alternative =>
    alternative.materialItemId === proposal.materialItemId && alternative.materialRevisionId === proposal.materialRevisionId &&
    alternative.brandId === proposal.brandId && alternative.unit === proposal.unit);
}

function itemStatus(source: MaterialSignoffSource, baseline: MaterialSignoffSourceItem, row?: ItemRow): MaterialSignoffStatus {
  if (!row) return "draft";
  if (row.itemDigest !== materialSignoffItemDigest(source, baseline)) return "pending_designer_signoff";
  if (row.status === "approved_for_procurement") {
    const proposal = row.committed?.proposal;
    if (!proposal?.feasible || !proposalIsCurrent(source, baseline, proposal)) return "returned_to_procurement";
  }
  return row.status;
}

function itemRows(projectId: string, session?: ClientSession): Promise<ItemRow[]> {
  return MaterialSignoffItemModel.find({ projectId }).session(session ?? null).lean<ItemRow[]>().exec();
}

export function materialHandoverRequired(source: MaterialSignoffSource) {
  return Boolean(source.projectChecklistEnabled || source.status === "available" &&
    (source.handoverRequired ?? Boolean(source.items.length || source.manualCandidates?.length)));
}

function currentHandover(source: MaterialSignoffSource, handover?: StoredHandover): StoredHandover | null {
  return handover &&
    handover.approvalDigest === (source.approvalDigest ?? source.digest) &&
    (handover.projectChecklist ? source.projectChecklistEnabled || source.status === "available" :
      source.status === "available" && handover.sourceDigest === source.digest) ? handover : null;
}

function currentChecklistDraft(source: MaterialSignoffSource, draft?: ChecklistDraft) {
  return draft?.approvalDigest === (source.approvalDigest ?? source.digest) ? draft : undefined;
}

function handoverProjection(handover: StoredHandover | null) {
  return handover ? { submittedVersion: handover.submittedVersion, submittedBy: handover.submittedBy.name,
    submittedAt: handover.submittedBy.at, itemKeys: handover.itemKeys, acknowledgedBy: handover.acknowledgment?.name,
    acknowledgedAt: handover.acknowledgment?.at } : null;
}

export async function readMaterialHandover(projectId: string, source: MaterialSignoffSource, session?: ClientSession) {
  const batch = await MaterialSignoffBatchModel.findById(projectId).select({ handover: 1 }).session(session ?? null).lean();
  return handoverProjection(currentHandover(source, batch?.handover));
}

function manualBaseline(candidate: MaterialSignoffSourceItem, row: ItemRow) {
  return { ...candidate, requiredQuantity: row.baseline.requiredQuantity, unit: row.baseline.unit };
}

function manualFollowUp(source: MaterialSignoffSource, candidate: MaterialSignoffSourceItem, row?: ItemRow) {
  if (!source.projectChecklistEnabled || !row?.committed || row.status === "cancelled" || row.status === "rejected") return;
  const status = itemStatus(source, manualBaseline(candidate, row), row);
  if (status !== "pending_designer_signoff" && status !== "procurement_clarification_required") return;
  return candidate.unit && candidate.unit.localeCompare(row.baseline.unit, undefined, { sensitivity: "accent" }) !== 0
    ? "withdraw" : "submit_requirements";
}

function reviewManualItems(source: MaterialSignoffSource, rows: ReadonlyMap<string, ItemRow>, submittedKeys?: readonly string[]) {
  const submitted = new Set(submittedKeys);
  return (source.manualCandidates ?? []).some(candidate => {
    const row = rows.get(candidate.key);
    if (!row?.committed) return false;
    const outstanding = row.status !== "cancelled" && row.status !== "rejected";
    return (source.projectChecklistEnabled ? outstanding : submitted.has(candidate.key)) &&
      itemStatus(source, manualBaseline(candidate, row), row) !== "approved_for_procurement";
  });
}

export async function pendingManualMaterialReviews(projectId: string, source: MaterialSignoffSource, session?: ClientSession, submittedKeys?: readonly string[]) {
  if (!source.manualCandidates?.length) return false;
  const keys = submittedKeys ?? (await readMaterialHandover(projectId, source, session))?.itemKeys;
  return keys?.length || source.projectChecklistEnabled
    ? reviewManualItems(source, new Map((await itemRows(projectId, session)).map(row => [row.key, row])), keys) : false;
}

function selectedManualMaterial(candidate: MaterialSignoffSourceItem, selection: Pick<ItemSelection, "manualQuantity" | "manualUnit">) {
  const { manualQuantity, manualUnit } = selection;
  if (!manualQuantity || parseScaledDecimal(manualQuantity, 3) <= 0n) invalid("Enter a positive material quantity.", "manualQuantity");
  if (!manualUnit || /\p{Cc}/u.test(manualUnit) || candidate.unit && candidate.unit.localeCompare(manualUnit, undefined, { sensitivity: "accent" }) !== 0) {
    invalid(candidate.unit ? `Use the configured material unit (${candidate.unit}).` : "Enter the material unit.", "manualUnit");
  }
  return { ...candidate, requiredQuantity: canonicalizeScaledDecimal(manualQuantity, 3), unit: candidate.unit || manualUnit };
}

export async function fenceManualMaterials(items: readonly MaterialSignoffSourceItem[], session: ClientSession) {
  const revisions = new Map(items.map(item => [item.mainLineId, item.materialRevisionId]));
  for (const [mainLineId, revisionId] of [...revisions].sort(([a], [b]) => a.localeCompare(b))) {
    const current = await AiEstimatorKnowledgeMainLineModel.updateOne({ _id: mainLineId, status: { $ne: "archived" },
      $or: [{ draftRevisionId: revisionId }, { draftRevisionId: null, activeRevisionId: revisionId }] },
    { $inc: { dependencyEpoch: 1 } }, { session, timestamps: false });
    if (current.matchedCount !== 1) conflict("MATERIAL_SIGNOFF_STALE_SOURCE", "The selected material configuration changed. Refresh the checklist.");
  }
}

export async function readMaterialSignoffReadiness(projectId: string, source: MaterialSignoffSource, session?: ClientSession) {
  const blockingItems: Array<{ key: string; sourceLineItemKey: string; description: string; status: MaterialSignoffStatus; reason: string }> = [];
  const approvedItems: Array<{ key: string; sourceLineItemKey: string; baseline: MaterialSignoffSourceItem; proposal: MaterialSignoffProposal }> = [];
  if (source.status === "historical") return { ready: true, blockingItems, approvedItems, digest: null };
  if (source.status !== "available" || !source.digest) {
    return { ready: false, blockingItems, approvedItems, digest: null, reason: source.reason ?? "Resolve the current material requirements before sign-off." };
  }
  const currentRows = new Map((await itemRows(projectId, session)).map(row => [row.key, row]));
  for (const baseline of source.items) {
    const row = currentRows.get(baseline.key);
    const status = itemStatus(source, baseline, row);
    const proposal = row?.committed?.proposal;
    if (status === "approved_for_procurement" && proposal?.feasible) {
      approvedItems.push({ key: baseline.key, sourceLineItemKey: baseline.sourceLineItemKey, baseline, proposal });
    } else {
      blockingItems.push({ key: baseline.key, sourceLineItemKey: baseline.sourceLineItemKey,
        description: baseline.description, status, reason: `Complete material sign-off for ${baseline.description}.` });
    }
  }
  return { ready: blockingItems.length === 0, blockingItems, approvedItems,
    digest: blockingItems.length ? null : designSignoffDigest({ sourceDigest: source.digest, approvedItems }) };
}

function templateOptions(source: MaterialSignoffSource, item: MaterialSignoffSourceItem) {
  const alternatives = eligibleMaterialAlternatives(source, item);
  return {
    brands: source.options.brands.map(option => option.id),
    materials: [...new Set(alternatives.flatMap(option => [option.id, ...(option.brandId ? [`brand:${option.brandId}`] : [])]))],
    vendors: source.options.vendors.filter(option => option.itemKeys === undefined || option.itemKeys.includes(item.key)).map(option => option.id)
  };
}

function projectedOptions(source: MaterialSignoffSource) {
  const materialOptions = source.options.materials.map(option => ({
    ...option, itemKeys: source.items.filter(item => eligibleMaterialAlternatives(source, item).some(alternative =>
      alternative.id === option.id &&
      alternative.materialItemId !== item.materialItemId)).map(item => item.key)
  }));
  return { ...source.options, materials: materialOptions.filter(option => option.itemKeys.length > 0) };
}

function projectHistory(row: EventRow) {
  return { version: row.itemVersion, batchVersion: row.version, action: row.action, actorId: row.actorId,
    actorName: row.actorName, actorRole: row.actorRole, at: row.at, status: row.status, attachmentIds: row.attachmentIds, ...row.snapshot };
}

async function resolveTemplate(item: MaterialSignoffSourceItem, session?: ClientSession): Promise<Template> {
  return resolveMaterialSignoffTemplate({ mainBasketId: item.mainBasketId, mainLineId: item.mainLineId,
    subBasketId: item.subBasketId, materialTypeId: item.materialTypeId }, session);
}

async function resolveChecklistTemplate(session?: ClientSession): Promise<Template> {
  const template = await resolveMaterialSignoffTemplate({}, session);
  return { ...template, questions: template.questions.filter(question => question.stage === "designer") };
}

function validateDesignerSubmission(template: Template, answers: MaterialSignoffAnswers, options: ReturnType<typeof templateOptions>) {
  const validated = validateMaterialSignoffAnswers(template, "designer", answers, { options });
  for (const key of ["D01", "D02", "D14"]) {
    if (answers[key] !== true || validated[key] !== true) invalid("Confirm final design, specifications and sign-off before submitting.", key);
  }
  if (validated.D04 === true && (!Array.isArray(validated.D05) || !validated.D05.length)) {
    invalid("Select the acceptable alternative brands.", "D05");
  }
  if (validated.D11 === true && (typeof validated.D12 !== "string" || !validated.D12.trim())) {
    invalid("Enter the special handling instructions.", "D12");
  }
  return validated;
}

function mappedChecklistAnswers(source: MaterialSignoffSource, item: MaterialSignoffSourceItem,
  template: Template, checklist: ChecklistEvidence) {
  const projectQuestions = new Map(checklist.template.questions.map(question => [question.id, question]));
  const shared = Object.fromEntries(template.questions.filter(question => {
    const projectQuestion = projectQuestions.get(question.id);
    return question.stage === "designer" && projectQuestion &&
      designSignoffDigest({ ...question, order: undefined }) === designSignoffDigest({ ...projectQuestion, order: undefined }) &&
      Object.hasOwn(checklist.answers, question.id);
  }).map(question => [question.id, checklist.answers[question.id]]));
  // Evaluate scoped conditions as published, but never accept a scoped default as Designer evidence.
  try {
    const validated = validateDesignerSubmission(template, shared, templateOptions(source, item));
    return Object.keys(validated).every(id => Object.hasOwn(shared, id)) ? validated : undefined;
  } catch (error) {
    if (error instanceof ApiError && error.status === 400) return undefined;
    throw error;
  }
}

function attachmentIds(template: Template, stage: MaterialSignoffStage, answers: MaterialSignoffAnswers): string[] {
  return [...new Set(template.questions.filter(question => question.stage === stage && question.type === "file")
    .flatMap(question => {
      const answer = answers[question.id];
      if (typeof answer === "string") return answer ? [answer] : [];
      return Array.isArray(answer) ? answer.filter((value): value is string => typeof value === "string") : [];
    }))];
}

async function validateAttachments(
  deps: MaterialSignoffDependencies, projectId: string, actor: PublicUser, template: Template,
  stage: MaterialSignoffStage, answers: MaterialSignoffAnswers, session: ClientSession
) {
  const ids = attachmentIds(template, stage, answers);
  if (!ids.length) return;
  if (!deps.validateUpload) invalid("Attachment verification is unavailable.", "attachments");
  await deps.validateUpload(projectId, actor, ids, session);
}

function choiceRequiresApproval(proposal: MaterialSignoffProposal) {
  return { materialChanged: proposal.materialChanged, brandChanged: proposal.brandChanged,
    specificationChanged: proposal.specificationChanged, priceReviewRequired: proposal.priceReviewRequired,
    sampleRequired: proposal.sampleRequired };
}

async function applyItemCommand(input: {
  item: MaterialSignoffSourceItem; row?: ItemRow; source: MaterialSignoffSource; command: ItemCommand;
  previousBasis?: MaterialSignoffSourceItem; args?: MaterialSignoffAnswers; actor: PublicUser; role: Role; projectId: string; deps: MaterialSignoffDependencies; session: ClientSession;
}): Promise<ItemCommandResult> {
  const { item, row, source, command, previousBasis, args, role, projectId, actor, deps, session } = input;
  const status = itemStatus(source, item, row);
  const current = row?.itemDigest === materialSignoffItemDigest(source, item) ? row : undefined;
  const actionStatus = previousBasis ? itemStatus(source, previousBasis, row) : status;
  if (!progressActions(role, actionStatus).includes(command.action) || command.action === "withdraw" && !current) {
    conflict("MATERIAL_SIGNOFF_INVALID_TRANSITION", "This material is no longer available for that action.");
  }
  const options = templateOptions(source, item);
  if (command.action === "save_draft" || command.action === "submit_requirements") {
    const digest = materialSignoffItemDigest(source, item);
    const draft = item.manual ? row?.draft?.manualBasis?.digest === digest ? row.draft : undefined : current?.draft;
    const template = draft?.template ??
      (status === "procurement_clarification_required" ? current?.committed?.template : undefined) ?? await resolveTemplate(item, session);
    if (command.action === "save_draft") {
      const visible = new Set(template.questions.filter(question => question.stage === "designer").map(question => question.id));
      const answers = Object.fromEntries(Object.entries(args ?? {}).filter(([key]) => visible.has(key)));
      await validateAttachments(deps, projectId, actor, template, "designer", answers, session);
      return { status: current?.committed ? current.status : row?.committed ? "pending_designer_signoff" : "draft",
        committed: row?.committed, draft: { template, answers, ...(item.manual ? {
          manualBasis: { requiredQuantity: item.requiredQuantity, unit: item.unit, digest }
        } : {}) },
        history: { baseline: item, stage: "designer", template, answers } };
    }
    const answers = validateDesignerSubmission(template, args ?? {}, options);
    await validateAttachments(deps, projectId, actor, template, "designer", answers, session);
    const old = current?.committed;
    if (status === "approved_for_procurement" && old && old.template.id === template.id &&
      old.template.version === template.version && designSignoffDigest(old.answers.designer) === designSignoffDigest(answers)) {
      return { status, committed: old, history: { baseline: item, stage: "designer", template, answers, remarks: command.remarks } };
    }
    return { status: "pending_procurement_review", committed: { template, answers: { designer: answers }, remarks: command.remarks },
      history: { baseline: item, stage: "designer", template, answers, remarks: command.remarks } };
  }
  const committed = current?.committed;
  if (command.action === "withdraw") return {
    status: status === "returned_to_procurement" || status === "pending_designer_approval" ? "rejected" : "cancelled",
    committed: committed && { ...committed, remarks: command.remarks },
    history: { baseline: item, remarks: command.remarks }
  };
  if (!committed?.answers.designer) conflict("MATERIAL_SIGNOFF_INVALID_TRANSITION", "The Designer must submit the current requirements.");
  const { template } = committed;
  if (command.action === "request_clarification") return {
    status: "procurement_clarification_required", committed: { ...committed, remarks: command.remarks },
    history: { baseline: item, remarks: command.remarks }
  };
  if (command.action === "submit_review") {
    const sampleRequired = committed.answers.designer.D09 === true;
    const context = { options, conditions: { sampleRequired }, calculated: { P11: materialSignoffCostPaise(command.answers.P10, command.answers.P09) } };
    const answers = validateMaterialSignoffAnswers(template, "procurement", command.answers, context);
    if (command.answers.P19 !== true || answers.P19 !== true) invalid("Confirm that Procurement has verified feasibility.", "P19");
    if (sampleRequired && typeof command.answers.P20_sample_verified !== "boolean") {
      invalid("Record whether the required physical sample was verified.", "P20_sample_verified");
    }
    if (answers.P01 === "unavailable" && (typeof answers.P01_unavailable_reason !== "string" || !answers.P01_unavailable_reason.trim() ||
      typeof answers.P17 !== "string" || !answers.P17.trim())) invalid("Record the reason and remarks for an unavailable material.", "P17");
    if (answers.P06 !== "yes" && (typeof answers.P06_delivery_explanation !== "string" || !answers.P06_delivery_explanation.trim())) {
      invalid("Explain why delivery cannot be confirmed.", "P06_delivery_explanation");
    }
    if (answers.P14 === true && (typeof answers.P15 !== "string" || !answers.P15.trim())) invalid("Record the reason for substitution.", "P15");
    const proposal = buildMaterialSignoffProposal(item, source, committed.answers.designer, answers);
    const storedAnswers = { ...answers, P11: proposal.totalPaise };
    await validateAttachments(deps, projectId, actor, template, "procurement", storedAnswers, session);
    return {
      status: needsMaterialDesignerDecision(proposal, answers) ? "pending_designer_approval" : "approved_for_procurement",
      committed: { template, answers: { designer: committed.answers.designer, procurement: storedAnswers }, proposal },
      history: { baseline: item, stage: "procurement", template, answers: storedAnswers, proposal }
    };
  }
  if (!committed.proposal) conflict("MATERIAL_SIGNOFF_INVALID_TRANSITION", "Procurement must submit a proposal.");
  const { proposal } = committed;
  const { decision, remarks } = command;
  const conditions = { ...choiceRequiresApproval(proposal), decision };
  const answers = validateMaterialSignoffAnswers(template, "approval", { ...command.answers, ...(remarks ? { A06: remarks } : {}) }, { options, conditions });
  const note = remarks ?? (typeof answers.A06 === "string" ? answers.A06.trim() : undefined);
  if (decision === "approve") {
    if (!proposal.feasible || !proposalIsCurrent(source, item, proposal)) {
      conflict("MATERIAL_SIGNOFF_NOT_FEASIBLE", "Resolve material availability, vendor eligibility, delivery and any required sample before approval.");
    }
    const approvals = [["A01", proposal.materialChanged], ["A02", proposal.brandChanged],
      ["A03", proposal.specificationChanged], ["A04", proposal.priceReviewRequired], ["A05", true]] as const;
    for (const [key, applicable] of approvals) {
      if (applicable && (command.answers[key] !== "approve" || answers[key] !== "approve")) {
        invalid("Approve all applicable proposal changes before confirming.", key);
      }
    }
    if (proposal.brandExceptionReasonRequired && !note) invalid("Explain why the proposal can use a brand outside the original requirements.", "A06");
    if (command.answers.A07 !== true || answers.A07 !== true) invalid("Confirm final approval for this material.", "A07");
  } else if (!note) invalid("Enter remarks before returning the proposal.", "A06");
  await validateAttachments(deps, projectId, actor, template, "approval", answers, session);
  return {
    status: decision === "approve" ? "approved_for_procurement" : "returned_to_procurement",
    committed: { ...committed, answers: { ...committed.answers, approval: answers }, decision, remarks: note },
    history: { baseline: item, stage: "approval", template, answers, proposal, decision, remarks: note }
  };
}

export function createMaterialSignoffService(deps: MaterialSignoffDependencies) {
  async function projectView(projectId: string, role: Role, source: MaterialSignoffSource, session?: ClientSession) {
    const batch = await MaterialSignoffBatchModel.findById(projectId).session(session ?? null).lean();
    const rows = new Map((await itemRows(projectId, session)).map(row => [row.key, row]));
    const candidates = source.status === "available" ? source.manualCandidates ?? [] : [];
    const manualFollowUps = new Map(candidates.flatMap(candidate => {
      const action = manualFollowUp(source, candidate, rows.get(candidate.key));
      return action ? [[candidate.key, action] as const] : [];
    }));
    const manualItems = candidates.flatMap(candidate => {
      const row = rows.get(candidate.key);
      return row && (row.committed || role === "designer") ? [manualBaseline(candidate, row)] : [];
    });
    const scopeItems = source.status === "available" ? [...source.items, ...manualItems] : [...rows.values()].map(row => row.baseline);
    const known = new Map(scopeItems.map(item => [item.key, item]));
    for (const row of rows.values()) if (!known.has(row.key) && row.committed) known.set(row.key, row.baseline);
    const unselected = role === "designer" ? candidates.filter(candidate => !known.has(candidate.key)) : [];
    const selected = [...known.values(), ...unselected].filter(item => role === "designer" || Boolean(rows.get(item.key)?.committed));
    const currentKeys = new Set([...source.items, ...candidates].map(item => item.key));
    const histories = await MaterialSignoffEventModel.find({ projectId, key: { $in: selected.map(item => item.key) },
      ...(role === "designer" ? {} : { visibility: "project_staff" }) })
      .sort({ itemVersion: -1 }).limit(300).session(session ?? null).lean<EventRow[]>();
    const views = [];
    const resolvedTemplates = new Map<string, Template>();
    for (const item of selected) {
      const row = rows.get(item.key);
      const editable = source.status === "available" && currentKeys.has(item.key);
      const current = editable && row?.itemDigest === materialSignoffItemDigest(source, item) ? row : undefined;
      const status = editable ? itemStatus(source, item, row) : row?.status ?? "draft";
      const manualBasis = role === "designer" && editable && item.manual ? row?.draft?.manualBasis : undefined;
      const draftItem = manualBasis ? { ...item, requiredQuantity: manualBasis.requiredQuantity, unit: manualBasis.unit } : item;
      const manualDraft = Boolean(manualBasis && manualBasis.digest === materialSignoffItemDigest(source, draftItem));
      const draft = role === "designer" ? item.manual ? manualDraft ? row?.draft : undefined : current?.draft : undefined;
      const committed = current?.committed ?? row?.committed;
      let template = draft?.template ?? (role === "designer" && source.projectChecklistEnabled && status === "pending_designer_signoff"
        ? current?.committed?.template : committed?.template);
      if (!template && editable) {
        const templateKey = JSON.stringify([item.mainBasketId, item.subBasketId, item.mainLineId, item.materialTypeId]);
        template = resolvedTemplates.get(templateKey);
        if (!template) {
          template = await resolveTemplate(item, session);
          resolvedTemplates.set(templateKey, template);
        }
      }
      const visibleAnswers = role === "designer" && draft ? { ...committed?.answers, designer: draft.answers } : committed?.answers;
      const followUp = role === "designer" ? manualFollowUps.get(item.key) : undefined;
      views.push({
        ...(manualDraft ? draftItem : item), status, itemVersion: row?.version ?? 0, hasDraft: Boolean(draft), answers: visibleAnswers, approvedTotalPaise: approvedMaterialTotal(item),
        templates: template ? {
          designer: { ...template, questions: template.questions.filter(question => question.stage === "designer") },
          procurement: { ...template, questions: template.questions.filter(question => question.stage === "procurement") },
          approval: { ...template, questions: template.questions.filter(question => question.stage === "approval") }
        } : undefined,
        proposal: committed?.proposal, decision: committed?.decision, remarks: committed?.remarks,
        followUpReason: followUp === "withdraw" ? "The configured unit changed. Withdraw the previous material review." : undefined,
        allowedActions: editable ? followUp === "withdraw" ? [followUp] : progressActions(role, status).filter(action => action !== "withdraw" || current) : [],
        history: histories.filter(event => event.key === item.key).slice(0, 20).map(projectHistory)
      });
    }
    const handover = currentHandover(source, batch?.handover);
    const submitted = handover?.projectChecklist ?? (source.status === "historical" ? batch?.handover?.projectChecklist : undefined);
    const editableChecklist = role === "designer" && Boolean(source.projectChecklistEnabled && source.digest);
    const draftChecklist = editableChecklist ? currentChecklistDraft(source, batch?.projectChecklistDraft) : undefined;
    const displayedChecklist = draftChecklist ?? submitted;
    const blockingMappedMaterialKeys = handover?.projectChecklist ? source.items.filter(item =>
      ["draft", "pending_designer_signoff", "procurement_clarification_required", "cancelled", "rejected"]
        .includes(itemStatus(source, item, rows.get(item.key)))).map(item => item.key) : [];
    const blockingManualMaterialKeys = role === "designer" ? [...manualFollowUps.keys()] : [];
    const blockingMaterialKeys = [...blockingMappedMaterialKeys, ...blockingManualMaterialKeys];
    const projectChecklist = editableChecklist || submitted ? {
      template: displayedChecklist?.template ?? await resolveChecklistTemplate(session),
      answers: displayedChecklist?.answers ?? {},
      canEdit: editableChecklist, hasDraft: editableChecklist ? Boolean(draftChecklist) : undefined,
      submitted, blockingMaterialKeys: blockingMaterialKeys.length ? blockingMaterialKeys : undefined
    } : undefined;
    const autoStatuses = source.items.map(item => itemStatus(source, item, rows.get(item.key)));
    const manualStatuses = manualItems.filter(item => !handover || handover.itemKeys.includes(item.key))
      .map(item => itemStatus(source, item, rows.get(item.key)));
    const statuses = [...autoStatuses, ...manualStatuses];
    const committedManualItems = manualItems.filter(item => {
      const row = rows.get(item.key);
      return row?.committed && row.itemDigest === materialSignoffItemDigest(source, item) &&
        row.status !== "cancelled" && row.status !== "rejected";
    });
    const ready = source.status === "historical" || source.status === "available" && autoStatuses.every(status => status === "approved_for_procurement");
    return { projectId, projectName: source.projectName, designerName: source.designerName, procurementName: source.procurementName, ready,
      handover: handoverProjection(handover ?? (source.status === "historical" ? batch?.handover ?? null : null)),
      handoverRequired: materialHandoverRequired(source), manualReviewsPending: reviewManualItems(source, rows, handover?.itemKeys), projectChecklist,
      canAcknowledge: role === "procurement" && Boolean(handover && !handover.acknowledgment),
      source: { status: source.status, digest: source.digest, reason: source.reason },
      options: projectedOptions({ ...source, items: [...source.items, ...committedManualItems] }),
      items: views.filter(item => known.has(item.key)), manualCandidates: views.filter(item => !known.has(item.key)),
      batch: { version: batch?.version ?? 0, status: materialSignoffStatus(source.status === "available" ? statuses : views.map(item => item.status)),
      updatedAt: batch?.updatedAt ?? null } };
  }

  const read = async (projectId: string, actor: PublicUser, session: ClientSession) => {
    const source = await deps.readSource(projectId, actor, session);
    const role = requireAssignment(actor, source);
    return projectView(projectId, role, source, session);
  };

  return {
    read(projectId: string, actor: PublicUser, session?: ClientSession) {
      return session?.inTransaction() ? read(projectId, actor, session) : mongoose.connection.transaction(tx => read(projectId, actor, tx),
        { readConcern: { level: "snapshot" } });
    },
    async history(projectId: string, actor: PublicUser, itemKey: string, before?: number) {
      const source = await deps.readSource(projectId, actor);
      const role = requireAssignment(actor, source);
      const rows = await MaterialSignoffEventModel.find({ projectId, key: itemKey,
        ...(before === undefined ? {} : { itemVersion: { $lt: before } }),
        ...(role === "designer" ? {} : { visibility: "project_staff" }) }).sort({ itemVersion: -1 }).limit(51).lean<EventRow[]>();
      const items = rows.slice(0, 50).map(projectHistory);
      return { items, nextBefore: rows.length > 50 ? items.at(-1)?.version : undefined };
    },
    async act(projectId: string, actor: PublicUser, input: unknown) {
      const parsed = materialSignoffCommandSchema.safeParse(input);
      if (!parsed.success) throw new ApiError(400, "INVALID_MATERIAL_SIGNOFF_COMMAND", parsed.error.issues[0]?.message ?? "Invalid sign-off action.");
      const command = parsed.data;
      const commandDigest = designSignoffDigest(command);
      try {
        return await mongoose.connection.transaction(async session => {
          await AuthorizationCoordinationModel.updateOne({ _id: "authorization" }, { $inc: { revision: 1 },
            $set: { updatedAt: new Date() } }, { upsert: true, session });
          const source = await deps.readSource(projectId, actor, session);
          const role = requireAssignment(actor, source);
          const active = await UserModel.findOne({ _id: actor.id, role, active: true, deletedAt: null }).select({ name: 1 }).session(session).lean();
          if (!active || signingActions.includes(command.action) !== (role === "designer")) missing();
          const replay = await MaterialSignoffEventModel.findOne({ projectId, idempotencyKey: command.idempotencyKey })
            .session(session).lean<EventRow>();
          if (replay) {
            if (replay.actorId !== actor.id || replay.commandDigest !== commandDigest) {
              conflict("MATERIAL_SIGNOFF_IDEMPOTENCY_CONFLICT", "This material action key was used for different details.");
            }
            return projectView(projectId, role, source, session);
          }
          const batch = await MaterialSignoffBatchModel.findById(projectId).session(session).lean();
          const handover = currentHandover(source, batch?.handover);
          const projectAction = command.action === "save_checklist" || command.action === "submit_checklist";
          const projectOnly = source.projectChecklistEnabled &&
            (projectAction || command.action === "acknowledge_checklist" && Boolean(handover?.projectChecklist));
          if (!source.digest || source.status !== "available" && !projectOnly || projectAction && !source.projectChecklistEnabled) {
            conflict("MATERIAL_SIGNOFF_SOURCE_UNAVAILABLE", source.reason ?? "The current approved material scope is unavailable.");
          }
          if (source.digest !== command.sourceDigest) conflict("MATERIAL_SIGNOFF_STALE_SOURCE", "The approved material scope changed. Refresh before continuing.");
          if (source.status === "available" && command.action !== "save_checklist" &&
            !(command.action === "acknowledge_checklist" && handover?.projectChecklist)) await deps.fenceSource?.(source, session);
          if ((batch?.version ?? 0) !== command.expectedVersion) conflict("MATERIAL_SIGNOFF_VERSION_CONFLICT", "Material sign-off changed. Refresh before continuing.");
          const project = await ProjectModel.updateOne({ _id: projectId, status: { $ne: "completed" } },
            { $inc: { estimationFenceEpoch: 1 } }, { session, timestamps: false });
          if (project.matchedCount !== 1) conflict("MATERIAL_SIGNOFF_STALE_SOURCE", "The project changed before material sign-off was saved.");
          if (source.estimateId) {
            const estimate = await EstimateModel.updateOne({ _id: source.estimateId, projectId },
              { $inc: { procurementSourceEpoch: 1 } }, { session, timestamps: false });
            if (estimate.matchedCount !== 1) conflict("MATERIAL_SIGNOFF_STALE_SOURCE", "The estimate changed before material sign-off was saved.");
          }
          if (source.procurementTaskId) {
            const assignment = await ProjectWorkflowTaskModel.updateOne({
              _id: source.procurementTaskId, projectId, kind: "procurement", assigneeRole: "procurement",
              assigneeUserId: source.procurementId, supersededAt: null,
              ...(source.procurementTaskVersion === undefined ? {} : { version: source.procurementTaskVersion })
            }, { $inc: { awardApprovalEpoch: 1 } }, { session, timestamps: false });
            if (assignment.matchedCount !== 1) conflict("MATERIAL_SIGNOFF_STALE_SOURCE", "Procurement assignment changed before material sign-off was saved.");
          }
          const allItems = new Map(source.items.map(item => [item.key, item]));
          const candidates = new Map((source.manualCandidates ?? []).map(item => [item.key, item]));
          const rows = new Map((await itemRows(projectId, session)).map(row => [row.key, row]));
          const selected = projectAction || command.action === "acknowledge_checklist" ? []
            : "items" in command ? command.items : [{ key: command.itemKey }];
          if (new Set(selected.map(item => item.key)).size !== selected.length) invalid("Select each material once.", "items");
          const at = (deps.now ?? (() => new Date()))().toISOString();
          const version = command.expectedVersion + 1;
          const actorRecord = { actorId: actor.id, name: active.name, at };
          const eventIds: string[] = [];
          let nextHandover: StoredHandover | null | undefined;
          let checklistDraft: ChecklistDraft | undefined;
          let itemKeys = selected.map(item => item.key);
          const changedItems: Array<{ item: MaterialSignoffSourceItem; row?: ItemRow; result: ItemCommandResult; action: ItemCommand["action"] }> = [];
          const retainedItemKeys = () => [...source.items, ...candidates.values()].filter(item => {
            const row = rows.get(item.key);
            return row?.committed && row.status !== "cancelled" && row.status !== "rejected" &&
              row.itemDigest === materialSignoffItemDigest(source, item.manual ? manualBaseline(item, row) : item);
          }).map(item => item.key);
          if (projectAction) {
            const approvalDigest = source.approvalDigest ?? source.digest;
            const draft = currentChecklistDraft(source, batch?.projectChecklistDraft);
            const template = draft?.template ?? handover?.projectChecklist?.template ?? await resolveChecklistTemplate(session);
            const options = {
              brands: source.options.brands.map(option => option.id),
              materials: source.options.materials.map(option => option.id),
              vendors: source.options.vendors.map(option => option.id)
            };
            for (const id of Object.keys(command.answers)) {
              if (!template.questions.some(question => question.id === id && question.enabled !== false)) {
                invalid(`Unknown Designer checklist question ${id}.`, id);
              }
            }
            const answers = command.action === "save_checklist" ? command.answers : validateDesignerSubmission(template, command.answers, options);
            const evidence = { template, answers };
            await validateAttachments(deps, projectId, actor, template, "designer", answers, session);
            if (command.action === "save_checklist") {
              checklistDraft = { ...evidence, approvalDigest };
            } else {
              if (!source.procurementId) conflict("MATERIAL_SIGNOFF_SOURCE_UNAVAILABLE", "Assign Procurement before submitting the handover checklist.");
              for (const item of source.status === "available" ? source.items : []) {
                const row = rows.get(item.key);
                const status = itemStatus(source, item, row);
                if (status !== "draft" && status !== "pending_designer_signoff" && status !== "procurement_clarification_required") continue;
                const current = row?.itemDigest === materialSignoffItemDigest(source, item) ? row : undefined;
                const itemTemplate = current?.draft?.template ?? current?.committed?.template ?? await resolveTemplate(item, session);
                const itemAnswers = mappedChecklistAnswers(source, item, itemTemplate, evidence);
                if (!itemAnswers) continue;
                if (current?.draft && Object.entries(current.draft.answers).some(([id, value]) =>
                  designSignoffDigest(value ?? null) !== designSignoffDigest(itemAnswers[id] ?? null))) continue;
                if (status === "procurement_clarification_required" &&
                  designSignoffDigest(current?.committed?.answers.designer ?? {}) === designSignoffDigest(itemAnswers)) continue;
                changedItems.push({ item, row, action: "submit_requirements", result: {
                  status: "pending_procurement_review", committed: { template: itemTemplate, answers: { designer: itemAnswers } },
                  history: { baseline: item, stage: "designer", template: itemTemplate, answers: itemAnswers }
                } });
              }
              itemKeys = [...new Set([...(source.status === "available" ? retainedItemKeys() : handover?.itemKeys ?? []),
                ...changedItems.map(({ item }) => item.key)])];
              nextHandover = { submittedVersion: version, sourceDigest: source.digest, approvalDigest,
                submittedBy: actorRecord, itemKeys, projectChecklist: evidence };
            }
            const eventId = designSignoffDigest([projectId, command.idempotencyKey, handoverEventKey]);
            await MaterialSignoffEventModel.create([{ _id: eventId, projectId, key: handoverEventKey,
              actorId: actor.id, actorName: active.name, actorRole: role, visibility: checklistDraft ? "designer" : "project_staff",
              action: command.action, sourceDigest: source.digest, idempotencyKey: command.idempotencyKey, commandDigest,
              version, itemVersion: version, status: checklistDraft ? "draft" : "pending_procurement_review", at, checklist: nextHandover,
              snapshot: { ...evidence, stage: "designer" }, attachmentIds: attachmentIds(template, "designer", answers) }], { session });
            eventIds.push(eventId);
          }
          if (command.action === "acknowledge_checklist") {
            if (!handover || handover.submittedVersion !== command.submittedVersion || handover.acknowledgment) {
              conflict("MATERIAL_HANDOVER_VERSION_CONFLICT", "This checklist submission is unavailable for acknowledgment. Refresh and open the current submission.");
            }
            itemKeys = handover.itemKeys;
            nextHandover = { ...handover, acknowledgment: actorRecord };
            const eventId = designSignoffDigest([projectId, command.idempotencyKey, handoverEventKey]);
            await MaterialSignoffEventModel.create([{ _id: eventId, projectId, key: handoverEventKey,
              actorId: actor.id, actorName: active.name, actorRole: role, visibility: "project_staff",
              action: command.action, sourceDigest: source.digest, idempotencyKey: command.idempotencyKey, commandDigest,
              version, itemVersion: version, status: "pending_procurement_review", at, checklist: nextHandover,
              snapshot: { submittedVersion: handover.submittedVersion } }], { session });
            eventIds.push(eventId);
          }
          if (command.action === "submit_requirements" && !source.projectChecklistEnabled) {
            if (!source.procurementId) conflict("MATERIAL_SIGNOFF_SOURCE_UNAVAILABLE", "Assign Procurement before submitting the handover checklist.");
            nextHandover = { submittedVersion: version, sourceDigest: source.digest, approvalDigest: source.approvalDigest ?? source.digest,
              submittedBy: actorRecord, itemKeys: [...new Set([...retainedItemKeys(), ...itemKeys])] };
          }
          if (command.action === "withdraw" && handover && !handover.projectChecklist &&
            handover.itemKeys.includes(command.itemKey) && rows.get(command.itemKey)?.committed) {
            nextHandover = null;
          }
          const relevantKeys = nextHandover?.itemKeys ?? itemKeys;
          if (source.status === "available" && !(command.action === "acknowledge_checklist" && handover?.projectChecklist)) {
            await fenceManualMaterials(relevantKeys.flatMap(key => candidates.get(key) ?? []), session);
          }
          for (const selection of selected) {
            if (projectAction || command.action === "acknowledge_checklist") break;
            const row = rows.get(selection.key);
            const candidate = candidates.get(selection.key);
            const followUp = candidate ? manualFollowUp(source, candidate, row) : undefined;
            let item = allItems.get(selection.key);
            if (candidate) {
              const committedBasis = row && manualBaseline(candidate, row);
              if ("answers" in selection) {
                item = selectedManualMaterial(candidate, followUp === "submit_requirements" && committedBasis &&
                  selection.manualQuantity === undefined && selection.manualUnit === undefined
                  ? { manualQuantity: committedBasis.requiredQuantity, manualUnit: committedBasis.unit } : selection);
              } else {
                item = committedBasis;
              }
            } else if ("manualQuantity" in selection && selection.manualQuantity !== undefined || "manualUnit" in selection && selection.manualUnit !== undefined) {
              invalid("The quantity and unit for mapped material come from the approved source.", "manualQuantity");
            }
            if (!item) missing();
            const previousBasis = candidate && row?.committed && "answers" in selection ? manualBaseline(candidate, row) : undefined;
            const result: ItemCommandResult = command.action === "withdraw" && followUp === "withdraw" && row?.committed
              ? { status: "cancelled", committed: { ...row.committed, remarks: command.remarks },
                history: { baseline: row.baseline, remarks: command.remarks } }
              : await applyItemCommand({ item, row, source, command, previousBasis, args: "answers" in selection ? selection.answers : undefined,
                actor, role, projectId, deps, session });
            changedItems.push({ item, row, result, action: command.action });
          }
          for (const { item, row, result, action } of changedItems) {
            const itemVersion = (row?.version ?? 0) + 1;
            const itemId = designSignoffDigest([projectId, item.key]);
            const preserveSubmission = action === "save_draft" && item.manual && row?.committed;
            const itemSet = { version: itemVersion,
              ...(preserveSubmission ? { itemDigest: row.itemDigest, status: row.status, baseline: row.baseline }
                : { itemDigest: materialSignoffItemDigest(source, item), status: result.status, baseline: item }) };
            await MaterialSignoffItemModel.updateOne({ _id: itemId }, { $setOnInsert: { projectId, key: item.key },
              $set: { ...itemSet, ...(result.committed ? { committed: result.committed } : {}), ...(result.draft ? { draft: result.draft } : {}) },
              ...(!result.committed || !result.draft ? { $unset: { ...(!result.committed ? { committed: 1 } : {}), ...(!result.draft ? { draft: 1 } : {}) } } : {})
            }, { upsert: true, runValidators: true, session });
            const eventId = designSignoffDigest([projectId, command.idempotencyKey, item.key]);
            const history = result.history;
            const submittedAttachments = history.template && history.stage && history.answers
              ? attachmentIds(history.template, history.stage, history.answers) : [];
            const privateEvent = action === "save_draft" || action === "withdraw" && !row?.committed;
            await MaterialSignoffEventModel.create([{ _id: eventId, projectId, key: item.key, actorId: actor.id,
              actorName: active.name, actorRole: role, visibility: privateEvent ? "designer" : "project_staff",
              action, sourceDigest: source.digest, idempotencyKey: command.idempotencyKey, commandDigest,
              version, itemVersion, status: result.status, at, snapshot: history, attachmentIds: submittedAttachments,
              ...(action === "submit_requirements" ? { checklist: nextHandover } : {}) }], { session });
            eventIds.push(eventId);
          }
          await MaterialSignoffBatchModel.updateOne({ _id: projectId }, { $setOnInsert: { projectId },
            $set: { version, sourceDigest: source.digest, updatedAt: at, ...(nextHandover ? { handover: nextHandover } : {}),
              ...(checklistDraft ? { projectChecklistDraft: checklistDraft } : {}) },
            ...(nextHandover === null ? { $unset: { handover: 1 } } : command.action === "submit_checklist" ?
              { $unset: { projectChecklistDraft: 1 } } : {}) }, { upsert: true, runValidators: true, session });
          await deps.audit.appendInMongoTransaction({ actorId: actor.id, action: "material_signoff_action_recorded",
            entityType: "material_signoff", entityId: projectId, occurredAt: at,
            newValues: { action: command.action, actorRole: role, version, sourceDigest: source.digest, itemKeys, eventIds,
              ...(nextHandover ? { submittedVersion: nextHandover.submittedVersion } : {}) },
            reason: "remarks" in command ? command.remarks : null }, session);
          if (command.action !== "save_draft" && command.action !== "save_checklist" && deps.notify) {
            const recipientRole = role === "designer" ? "procurement" : "designer";
            const recipientId = recipientRole === "designer" ? source.designerId : source.procurementId;
            if (recipientId) await deps.notify({ projectId, projectName: source.projectName, recipientId, recipientRole, actor,
              action: command.action, version, itemKeys, occurredAt: at, idempotencyKey: command.idempotencyKey }, session);
          }
          return projectView(projectId, role, source, session);
        }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" }, readPreference: "primary" });
      } catch (error) {
        if (typeof error === "object" && error && "code" in error && error.code === 11000) {
          conflict("MATERIAL_SIGNOFF_VERSION_CONFLICT", "Material sign-off changed. Refresh before continuing.");
        }
        throw error;
      }
    }
  };
}
