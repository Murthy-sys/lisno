import mongoose, { type ClientSession } from "mongoose";
import { isDeepStrictEqual } from "node:util";
import { sha256Hex } from "../../domain/estimate-client-review.js";
import { designSignoffDigest } from "../../domain/design-signoff.js";
import { hashPlanDocumentManifest } from "../../domain/estimate-plan-document.js";
import { materialSignoffQuestionSchema, validateMaterialSignoffAnswers, type MaterialSignoffTemplate } from "../../domain/material-signoff-template.js";
import type { PMWorkflowDecision, PMWorkflowHandover } from "../../contracts/project-manager-workflow.js";
import { ApiError } from "../../middleware/errors.js";
import { MaterialSignoffBatchModel, MaterialSignoffEventModel } from "../../models/MaterialSignoff.js";
import { MaterialSignoffAttachmentModel } from "../../models/MaterialSignoffAttachment.js";
import { DesignPlanReviewRoundModel } from "../../models/DesignPlanReviewRound.js";
import { EstimateDesignPlanDocumentModel } from "../../models/EstimateDesignPlanDocument.js";
import { ProjectManagerEventModel } from "../../models/ProjectManagerEvent.js";
import type { FileStorage } from "../../storage/storage.js";
import type { PublicUser } from "../auth.service.js";
import { readMaterialSignoffSource } from "../material-signoff-source.service.js";
import { readDesignSignoff } from "../design-signoff.service.js";
import { procurementItemSourceSnapshot } from "../procurement.service.js";
import { pmMissing, requirePMProject, type PMRow } from "./common.js";

type Document = { id: string; kind: "material" | "design"; filename: string; mimeType: string; byteSize: number; sha256: string; storageReference: string };
const normalizedChecklist = (value: PMRow | undefined) => value?.template && value.answers
  ? { template: { ...value.template, scope: value.template.scope ?? {} }, answers: value.answers } : null;
const documentPath = (projectId: string, kind: string, id: string) =>
  `/projects/${encodeURIComponent(projectId)}/pm/workflow/handover/documents/${encodeURIComponent(`${kind}:${id}`)}`;

const designDocumentId = (roundId: string, uploadId: string) => Buffer.from(JSON.stringify([roundId, uploadId])).toString("base64url");
function designDocumentIdentity(id: string): [string, string] | null {
  try {
    const value: unknown = JSON.parse(Buffer.from(id, "base64url").toString("utf8"));
    return Array.isArray(value) && value.length === 2 && value.every(part => typeof part === "string" && part.length > 0) &&
      designDocumentId(value[0], value[1]) === id ? value as [string, string] : null;
  } catch { return null; }
}

/** A generated PDF is authorized by its immutable review pin, not by the mutable upload record. */
async function approvedDesignFiles(projectId: string, roundId: string | null, session: ClientSession) {
  const files: Document[] = [];
  const blockers: string[] = [];
  const round = roundId ? await DesignPlanReviewRoundModel.findOne({ _id: roundId,
    projectId, status: "approved", decision: "approve" }).select("+attachments.storageReference").session(session).lean() : null;
  const designAttachments = (round?.attachments ?? []) as PMRow[];
  const pinnedTypes = new Map<string, string>();
  const invalidPins = new Set<string>();
  const pins = (round?.planDocuments ?? []) as PMRow[];
  for (const pin of pins) {
    const uploadId = String(pin.sourceUploadId);
    const document = await EstimateDesignPlanDocumentModel.findOne({ _id: pin.documentId, estimateId: round!.estimateId,
      sourceUploadId: pin.sourceUploadId, manifestHash: pin.manifestHash, status: "ready" })
      .select("+manifest +storageReference").session(session).lean();
    const attachments = designAttachments.filter(file => file.uploadId === uploadId);
    const attachment = attachments.length === 1 ? attachments[0] : null;
    const manifest = document?.manifest;
    if (!document || !manifest || manifest.estimateId !== round!.estimateId || manifest.sourceUploadId !== uploadId ||
      hashPlanDocumentManifest(manifest) !== pin.manifestHash || !attachment ||
      document.storageReference !== attachment.storageReference || document.sha256 !== attachment.sha256 ||
      document.byteSize !== attachment.byteSize || document.filename !== attachment.filename || attachment.mimeType !== "application/pdf" ||
      (manifest.layoutType && attachment.layoutType && manifest.layoutType !== attachment.layoutType) ||
      pins.filter(other => other.sourceUploadId === pin.sourceUploadId || other.documentId === pin.documentId).length !== 1) {
      invalidPins.add(uploadId);
      blockers.push("An approved generated plan no longer matches its pinned manifest and review document.");
      continue;
    }
    if (manifest.layoutType) pinnedTypes.set(uploadId, String(manifest.layoutType));
  }
  const validDesignAttachments = designAttachments.filter(file => !invalidPins.has(String(file.uploadId)));
  const layoutType = (file: PMRow) => file.layoutType ?? pinnedTypes.get(String(file.uploadId));
  if (!validDesignAttachments.some(file => layoutType(file) === "layout_2d")) blockers.push("Approved 2D drawings are required.");
  if (!validDesignAttachments.some(file => layoutType(file) === "renders")) blockers.push("Approved final 3D renders are required.");
  for (const file of validDesignAttachments) {
    if (!file.storageReference || !file.sha256 || !file.byteSize) {
      blockers.push("An approved design document is missing its recorded file evidence."); continue;
    }
    files.push({ id: designDocumentId(String(round!._id), String(file.uploadId)), kind: "design", filename: String(file.filename), mimeType: String(file.mimeType),
      byteSize: Number(file.byteSize), sha256: String(file.sha256), storageReference: String(file.storageReference) });
  }
  return { files, blockers, pins };
}

/** Reads only frozen Designer submissions. Procurement receipts and drafts are never PM approval input. */
async function projection(actor: PublicUser, projectId: string, session: ClientSession,
  acknowledgement: PMWorkflowDecision | null): Promise<{ view: PMWorkflowHandover; files: Document[] }> {
  const project = await requirePMProject(actor, projectId, session);
  const source = await readMaterialSignoffSource(projectId, undefined, session);
  const batch = await MaterialSignoffBatchModel.findById(projectId).session(session).lean();
  const handover = batch?.handover as PMRow | undefined;
  const view: PMWorkflowHandover = { available: false, submittedVersion: handover?.submittedVersion ?? null,
    sourceToken: null, submittedBy: handover?.submittedBy?.name ?? null, submittedAt: handover?.submittedBy?.at ?? null,
    procurementAcknowledgedBy: handover?.acknowledgment?.name ?? null, procurementAcknowledgedAt: handover?.acknowledgment?.at ?? null,
    checks: [], documents: [], scope: [], blockers: [], acknowledgement: null };
  const files: Document[] = [];
  if (!handover) {
    view.blockers.push("Awaiting the Designer's submitted handover checklist.");
    return { view, files };
  }
  const submitted = await MaterialSignoffEventModel.findOne({ projectId, visibility: "project_staff", key: "project-handover-checklist",
    "checklist.submittedVersion": handover.submittedVersion, action: "submit_checklist" })
    .sort({ at: -1, _id: -1 }).session(session).lean();
  const rawChecklist = handover.projectChecklist;
  const checklist = rawChecklist && Array.isArray(rawChecklist.template?.questions) &&
    rawChecklist.template.questions.length > 0 && rawChecklist.template.questions.every((question: unknown) => materialSignoffQuestionSchema.safeParse(question).success) &&
    rawChecklist.answers && typeof rawChecklist.answers === "object" && !Array.isArray(rawChecklist.answers)
    ? rawChecklist as { template: MaterialSignoffTemplate; answers: Record<string, unknown> } : undefined;
  if (!checklist || !submitted?.checklist || submitted.checklist.approvalDigest !== handover.approvalDigest ||
    submitted.checklist.sourceDigest !== handover.sourceDigest ||
    !isDeepStrictEqual(normalizedChecklist(submitted.checklist.projectChecklist), normalizedChecklist(checklist))) {
    view.blockers.push("The submitted handover checklist needs reconciliation. Ask the Designer to submit the current project checklist.");
  } else {
    try {
      // Configured choice labels may change; the immutable submission remains the source of truth.
      const options = Object.fromEntries(["brands", "materials", "vendors"].map(key => [key,
        checklist.template.questions.filter(q => q.source === key).flatMap(q => {
          const value = checklist.answers[q.id]; return Array.isArray(value) ? value : typeof value === "string" ? [value] : [];
        })]));
      const answers = validateMaterialSignoffAnswers(checklist.template, "designer", checklist.answers, { options });
      view.checks = checklist.template.questions.filter(q => q.stage === "designer" && Object.hasOwn(answers, q.id)).map(q => {
        const display = (value: unknown) => q.options?.find(option => option.value === value)?.label ??
          (typeof value === "boolean" ? value ? "Yes" : "No" : String(value));
        const value = answers[q.id];
        return { id: q.id, label: q.label, value: Array.isArray(value) ? value.map(display).join(", ") : display(value) };
      });
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      view.blockers.push("Mandatory submitted handover answers are incomplete or invalid.");
    }
  }
  const ids = [...new Set<string>((submitted?.attachmentIds ?? []).map(String))];
  const checklistFiles = checklist?.template.questions.filter(q => q.stage === "designer" && q.type === "file")
    .flatMap(q => Array.isArray(checklist.answers[q.id]) ? (checklist.answers[q.id] as unknown[]).filter((id): id is string => typeof id === "string") : []) ?? [];
  if (!isDeepStrictEqual([...new Set(checklistFiles)].sort(), [...ids].sort()))
    view.blockers.push("Submitted checklist attachments do not match their immutable evidence record.");
  const attachments = ids.length ? await MaterialSignoffAttachmentModel.find({ _id: { $in: ids }, projectId,
    approvalDigest: handover.approvalDigest }).session(session).lean() : [];
  if (attachments.length !== ids.length) view.blockers.push("A submitted handover attachment is missing or no longer matches its approved source.");
  for (const row of attachments) files.push({ id: String(row._id), kind: "material", filename: row.filename,
    mimeType: row.mimeType, byteSize: row.byteSize, sha256: row.sha256, storageReference: row.storageReference });

  const signoff = await readDesignSignoff(projectId, session);
  const current = Boolean(source.approvalDigest && handover.approvalDigest === source.approvalDigest &&
    (checklist ? source.projectChecklistEnabled || source.status === "available" : handover.sourceDigest === source.digest));
  if (!current) view.blockers.push(project.status === "completed" ? "Historical handover is read-only." : "The design handover source changed. A current Designer submission is required.");
  if (!signoff.source || !signoff.clientSignoff) view.blockers.push("The current approved design evidence is unavailable.");
  const design = await approvedDesignFiles(projectId, signoff.source?.reviewRoundId ?? null, session);
  const pins = design.pins;
  files.push(...design.files);
  view.blockers.push(...design.blockers);
  let scopeIdentity: unknown = null;
  try {
    const scope = await procurementItemSourceSnapshot(projectId, session);
    scopeIdentity = { estimateId: scope.estimateId, version: scope.estimateVersion, roundId: scope.estimateReviewRoundId, lines: scope.lineItems };
    view.scope = scope.lineItems.map(line => ({ id: line.key, label: line.mainLineName ?? line.specification,
      detail: [line.mainBasketName ?? line.sectionLabel, line.subBasketName, line.roomName,
        `${line.quantity} ${line.unit}`, line.specification].filter(Boolean).join(" · ") }));
    if (!scope.estimateReviewRoundId || !scope.lineItems.length) view.blockers.push("The approved BOQ and scope of work are unavailable.");
  } catch (error) {
    if (!(error instanceof ApiError) || ![404, 409].includes(error.status)) throw error;
    view.blockers.push("The approved BOQ and scope of work are unavailable.");
  }
  files.sort((left, right) => `${left.kind}:${left.id}`.localeCompare(`${right.kind}:${right.id}`));
  view.documents = files.map(file => ({ id: file.id, label: file.filename, kind: file.kind, href: documentPath(projectId, file.kind, file.id) }));
  if (current) view.sourceToken = designSignoffDigest({ version: handover.submittedVersion, approvalDigest: handover.approvalDigest,
    checklist: normalizedChecklist(checklist), itemKeys: handover.itemKeys, submittedBy: handover.submittedBy, scopeIdentity,
    designSource: signoff.source?.sourceDigest, planDocuments: pins,
    files: files.map(({ storageReference: _reference, ...file }) => file) });
  view.blockers = [...new Set(view.blockers)];
  view.available = Boolean(view.sourceToken && !view.blockers.length && project.status !== "completed");
  view.acknowledgement = acknowledgement?.sourceToken === view.sourceToken && view.available ? acknowledgement : null;
  return { view, files };
}

export async function readPMWorkflowHandover(actor: PublicUser, projectId: string, session: ClientSession,
  acknowledgement: PMWorkflowDecision | null): Promise<PMWorkflowHandover> {
  return (await projection(actor, projectId, session, acknowledgement)).view;
}

/** Completed snapshots may retain an earlier approved round; never substitute its upload's newer PDF. */
async function historicalDocument(projectId: string, documentId: string, session: ClientSession): Promise<Document | null> {
  const separator = documentId.indexOf(":");
  const kind = documentId.slice(0, separator), id = documentId.slice(separator + 1);
  if (separator < 1 || !["material", "design"].includes(kind)) return null;
  const event = await ProjectManagerEventModel.findOne({ projectId, entityId: projectId, family: "stage_workflow",
    "result.projectId": projectId, "result.handover.documents": { $elemMatch: { id, kind } },
    "result.handover.acknowledgement.sourceToken": { $type: "string" } })
    .sort({ occurredAt: -1, version: -1 }).select({ result: 1 }).session(session).lean();
  const handover = event?.result?.handover;
  if (!handover || handover.acknowledgement?.sourceToken !== handover.sourceToken) return null;
  if (kind === "design") {
    const identity = designDocumentIdentity(id);
    if (!identity) return null;
    const approved = await approvedDesignFiles(projectId, identity[0], session);
    return approved.files.find(file => file.id === id) ?? null;
  }
  const submission = await MaterialSignoffEventModel.findOne({ projectId, visibility: "project_staff", key: "project-handover-checklist",
    action: "submit_checklist", "checklist.submittedVersion": handover.submittedVersion, attachmentIds: id }).session(session).lean();
  if (!submission?.checklist?.approvalDigest) return null;
  const row = await MaterialSignoffAttachmentModel.findOne({ _id: id, projectId,
    approvalDigest: submission.checklist.approvalDigest }).session(session).lean();
  return row ? { id, kind: "material", filename: row.filename, mimeType: row.mimeType,
    byteSize: row.byteSize, sha256: row.sha256, storageReference: row.storageReference } : null;
}

/** Only files in the submitted checklist or current approved design round may be downloaded. */
export function createPMHandoverDocuments(storage: FileStorage) {
  async function verifiedBytes(file: Document) {
    let bytes: Buffer;
    try { bytes = await storage.read(file.storageReference); }
    catch { throw new ApiError(409, "PM_HANDOVER_DOCUMENT_UNAVAILABLE", "A handover document could not be read. Ask the Designer to reconcile its evidence."); }
    if (bytes.byteLength !== file.byteSize || sha256Hex(bytes) !== file.sha256)
      throw new ApiError(409, "PM_HANDOVER_DOCUMENT_CHANGED", "A handover document no longer matches its recorded content.");
    return bytes;
  }
  return {
    async read(actor: PublicUser, projectId: string, documentId: string) {
      const result = await mongoose.connection.transaction(async session => {
        const project = await requirePMProject(actor, projectId, session);
        let file = project.status === "completed" ? await historicalDocument(projectId, documentId, session) : null;
        if (!file) {
          const { files } = await projection(actor, projectId, session, null);
          file = files.find(row => `${row.kind}:${row.id}` === documentId) ?? null;
          // Older active-page links may name only an upload. Historical links must name an exact round.
          if (!file && project.status !== "completed" && documentId.startsWith("design:"))
            file = files.find(row => row.kind === "design" && designDocumentIdentity(row.id)?.[1] === documentId.slice(7)) ?? null;
        }
        if (!file) pmMissing();
        return { bytes: await verifiedBytes(file), filename: file.filename, mimeType: file.mimeType };
      });
      await requirePMProject(actor, projectId);
      return result;
    },
    async verify(actor: PublicUser, projectId: string, session: ClientSession): Promise<void> {
      const { view, files } = await projection(actor, projectId, session, null);
      if (!view.available) throw new ApiError(409, "PM_HANDOVER_INCOMPLETE", view.blockers.join(" "));
      for (const file of files) await verifiedBytes(file);
    }
  };
}
