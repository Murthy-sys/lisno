import { randomUUID } from "node:crypto";
import mongoose, { type ClientSession } from "mongoose";
import { designSignoffDigest } from "../domain/design-signoff.js";
import { sha256Hex } from "../domain/estimate-client-review.js";
import { ApiError } from "../middleware/errors.js";
import type { ValidatedUpload } from "../middleware/upload.js";
import { AuthorizationCoordinationModel } from "../models/AuthorizationCoordination.js";
import { ClientDesignSignoffModel } from "../models/ClientDesignSignoff.js";
import { EstimateModel } from "../models/Estimate.js";
import { ProjectModel } from "../models/Project.js";
import { SignoffAgreementAcceptanceModel, SignoffAgreementCurrentModel, SignoffAgreementDocumentModel } from "../models/SignoffAgreement.js";
import { UserModel } from "../models/User.js";
import type { AuditService } from "./audit.service.js";
import type { PublicUser } from "./auth.service.js";
import { readDesignSignoff } from "./design-signoff.service.js";
import type { EstimateClientReviewStorage } from "./estimate-client-review-storage.js";

import { renderSignoffAgreementPdf, type SignoffAgreementTemplateLoader } from "./signoff-agreement-template.js";

type Actor = Pick<PublicUser, "id" | "role">;

const missing = () => new ApiError(404, "SIGNOFF_AGREEMENT_UNAVAILABLE", "This project agreement is unavailable for your access.");
const changed = () => new ApiError(409, "SIGNOFF_AGREEMENT_CHANGED", "The agreement or approved design changed. Refresh before continuing.");

function assertTransaction(session: ClientSession) {
  if (!session.inTransaction()) throw new Error("Agreement mutations require a transaction.");
}

async function requireProjectAccess(actor: Actor, projectId: string, session?: ClientSession) {
  if (actor.role !== "client" && actor.role !== "super_admin" && actor.role !== "designer") throw missing();
  const active = await UserModel.exists({ _id: actor.id, role: actor.role, active: true, deletedAt: null }).session(session ?? null);
  if (!active) throw missing();
  const project = await ProjectModel.findOne({ _id: projectId, ...(actor.role === "client" ? { clientId: actor.id } : {}) })
    .select({ status: 1, primaryDesignerId: 1, name: 1, clientName: 1, location: 1, clientAddress: 1 }).session(session ?? null).lean();
  if (!project) throw missing();
  if (actor.role === "designer") {
    const estimates = await EstimateModel.find({ projectId }).select({ designPlanDesignerId: 1 }).limit(2).session(session ?? null).lean();
    if (estimates.length !== 1 || estimates[0]?.designPlanDesignerId !== actor.id ||
      (project.primaryDesignerId && project.primaryDesignerId !== actor.id)) throw missing();
  }
  return project;
}

async function readCurrentDocument(projectId: string, session?: ClientSession) {
  const current = await SignoffAgreementCurrentModel.findById(projectId).session(session ?? null).lean();
  if (!current) return null;
  const document = await SignoffAgreementDocumentModel.findOne({ _id: current.documentId, projectId }).session(session ?? null).lean();
  if (!document) throw missing();
  return document;
}

export async function readCurrentSignoffAgreementAcceptance(projectId: string, signerId: string, sourceDigest: string, session?: ClientSession, acceptanceId?: string): Promise<boolean> {
  const document = await readCurrentDocument(projectId, session);
  return Boolean(document && appliesToSource(document, signerId, sourceDigest) && await SignoffAgreementAcceptanceModel.exists({
    ...(acceptanceId && { _id: acceptanceId }), projectId, signerId, sourceDigest, documentId: document._id, documentSha256: document.sha256
  }).session(session ?? null));
}

export async function requireCurrentSignoffAgreementAcceptance(projectId: string, signerId: string, sourceDigest: string, session: ClientSession): Promise<string> {
  assertTransaction(session);
  const document = await readCurrentDocument(projectId, session);
  const accepted = document && appliesToSource(document, signerId, sourceDigest) && await SignoffAgreementAcceptanceModel.exists({
    projectId, signerId, sourceDigest, documentId: document._id, documentSha256: document.sha256
  }).session(session);
  if (!document || !accepted) throw new ApiError(409, "SIGNOFF_AGREEMENT_REQUIRED", "Accept the current project agreement before continuing.");
  await fenceAgreement(projectId, String(document._id), session);
  return String(accepted._id);
}

async function fenceAgreement(projectId: string, documentId: string, session: ClientSession) {
  const result = await SignoffAgreementCurrentModel.updateOne({ _id: projectId, documentId }, { $inc: { fence: 1 } }, { session });
  if (result.matchedCount !== 1) throw changed();
}

async function fenceAuthorization(session: ClientSession) {
  await AuthorizationCoordinationModel.updateOne({ _id: "authorization" },
    { $inc: { revision: 1 }, $set: { updatedAt: new Date() } }, { upsert: true, session });
}

function requireOpenProject(project: { status?: string }) {
  if (project.status === "completed") throw new ApiError(409, "PROJECT_COMPLETED", "Completed projects are read-only.");
}

function appliesToSource(document: { generatedForSourceDigest?: string; generatedForSignerId?: string }, signerId: string, sourceDigest: string) {
  return document.generatedForSourceDigest === undefined ||
    document.generatedForSourceDigest === sourceDigest && document.generatedForSignerId === signerId;
}

export function createSignoffAgreementService(storage: EstimateClientReviewStorage, audit: AuditService, loadTemplate?: SignoffAgreementTemplateLoader) {
  async function read(actor: Actor, projectId: string) {
    await requireProjectAccess(actor, projectId);
    const design = actor.role === "client" ? await readDesignSignoff(projectId) : null;
    const savedDocument = actor.role === "super_admin" || design?.source ? await readCurrentDocument(projectId) : null;
    const document = actor.role !== "client" || !savedDocument ||
      appliesToSource(savedDocument, actor.id, design!.source!.sourceDigest) ? savedDocument : null;
    const accepted = await SignoffAgreementAcceptanceModel.find({ projectId, ...(actor.role === "client" ? { signerId: actor.id } : {}) })
      .sort({ acceptedAt: -1, _id: -1 }).lean();
    const signedAgreements = actor.role === "super_admin" && accepted.length ? await ClientDesignSignoffModel.find({
      projectId, agreementAcceptanceId: { $in: accepted.map(item => item._id) }
    }).select({ agreementAcceptanceId: 1, signedAt: 1 }).lean() : [];
    const signedAtByAcceptance = new Map(signedAgreements.map(item => [item.agreementAcceptanceId, new Date(item.signedAt).toISOString()]));
    const project = await requireProjectAccess(actor, projectId);
    return {
      canGenerate: Boolean(loadTemplate && !document && project.status !== "completed" && design?.state === "awaiting_client_signoff" && design.source),
      current: document ? { id: String(document._id), fileName: String(document.filename) } : null,
      accepted: accepted.map(item => ({ id: String(item._id), documentId: String(item.documentId),
        fileName: String(item.filename), acceptedAt: new Date(item.acceptedAt).toISOString(),
        ...(signedAtByAcceptance.has(item._id) ? { signedOffAt: signedAtByAcceptance.get(item._id) } : {}) })),
      currentAccepted: Boolean(document && design?.source && accepted.some(item =>
        item.documentId === document._id && item.documentSha256 === document.sha256 && item.sourceDigest === design.source!.sourceDigest))
    };
  }

  async function requirePublishAccess(actor: Actor, projectId: string) {
    if (actor.role !== "super_admin") throw missing();
    requireOpenProject(await requireProjectAccess(actor, projectId));
  }

  return {
    read,
    requirePublishAccess,
    async generate(actor: Actor, projectId: string, sourceDigest: string) {
      if (actor.role !== "client") throw missing();
      const project = await requireProjectAccess(actor, projectId);
      requireOpenProject(project);
      const design = await readDesignSignoff(projectId);
      const source = design.source;
      if (!source || !design.estimateId || design.state !== "awaiting_client_signoff" || source.sourceDigest !== sourceDigest) throw changed();
      const current = await readCurrentDocument(projectId);
      if (current && appliesToSource(current, actor.id, sourceDigest)) return read(actor, projectId);
      if (!loadTemplate) throw new ApiError(503, "SIGNOFF_AGREEMENT_TEMPLATE_UNAVAILABLE", "The approved agreement template is not available yet.");

      const template = await loadTemplate();
      const fields = { projectId, projectName: project.name, clientName: project.clientName, location: project.location,
        clientAddress: project.clientAddress, designPlanVersion: source.designPlanVersion, designScopeRevision: source.designScopeRevision };
      const bytes = await renderSignoffAgreementPdf(template, fields);
      const saved = await storage.savePdfSnapshot({ bytes, filename: "Project signoff agreement.pdf" });
      const id = `signoff-agreement-${randomUUID()}`;
      let publishedId: string;
      try {
        publishedId = await mongoose.connection.transaction(async session => {
          await fenceAuthorization(session);
          const latestProject = await requireProjectAccess(actor, projectId, session);
          requireOpenProject(latestProject);
          const latest = await readDesignSignoff(projectId, session);
          if (latest.state !== "awaiting_client_signoff" || latest.source?.sourceDigest !== sourceDigest ||
            latest.source.designLifecycleVersion !== source.designLifecycleVersion || latest.estimateId !== design.estimateId ||
            latestProject.name !== fields.projectName || latestProject.clientName !== fields.clientName ||
            latestProject.location !== fields.location || latestProject.clientAddress !== fields.clientAddress) throw changed();
          const latestDocument = await readCurrentDocument(projectId, session);
          if (latestDocument && appliesToSource(latestDocument, actor.id, sourceDigest)) return String(latestDocument._id);
          const existing = await SignoffAgreementDocumentModel.findOne({ projectId, generatedForSourceDigest: sourceDigest,
            generatedForSignerId: actor.id }).session(session).lean();
          const estimateFence = await EstimateModel.updateOne({ _id: design.estimateId, projectId, designPlanStatus: "approved",
            designPlanVersion: source.designPlanVersion,
            ...(source.designLifecycleVersion === 0 ? { $or: [{ designLifecycleVersion: 0 }, { designLifecycleVersion: { $exists: false } }] }
              : { designLifecycleVersion: source.designLifecycleVersion }) },
          { $inc: { procurementSourceEpoch: 1 } }, { session, timestamps: false });
          const projectFence = await ProjectModel.updateOne({ _id: projectId, clientId: actor.id, status: { $ne: "completed" } },
            { $inc: { estimationFenceEpoch: 1 } }, { session, timestamps: false });
          if (estimateFence.matchedCount !== 1 || projectFence.matchedCount !== 1) throw changed();
          const documentId = existing ? String(existing._id) : id;
          const publishedAt = new Date();
          if (!existing) {
            await SignoffAgreementDocumentModel.create([{ _id: id, projectId, filename: saved.filename,
              storageReference: saved.storageReference, sha256: saved.sha256, byteSize: saved.byteSize,
              publishedById: actor.id, publishedAt, generatedForSourceDigest: sourceDigest,
              generatedForSignerId: actor.id, templateVersion: template.version }], { session });
            await audit.appendInMongoTransaction({ actorId: actor.id, entityType: "project", entityId: projectId,
              action: "signoff_agreement_generated", occurredAt: publishedAt.toISOString(),
              newValues: { documentId, sourceDigest, sha256: saved.sha256, templateVersion: template.version } }, session);
          }
          await SignoffAgreementCurrentModel.updateOne({ _id: projectId },
            { $set: { documentId }, $inc: { fence: 1 } }, { session, upsert: true });
          return documentId;
        });
      } catch (error) {
        const committed = await SignoffAgreementDocumentModel.exists({ _id: id, projectId }).catch(() => undefined);
        if (committed === null) await storage.deleteQuietly(saved.storageReference);
        throw error;
      }
      if (publishedId !== id) await storage.deleteQuietly(saved.storageReference);
      return read(actor, projectId);
    },
    async publish(actor: Actor, projectId: string, file: ValidatedUpload) {
      await requirePublishAccess(actor, projectId);
      if (file.mimeType !== "application/pdf") throw new ApiError(415, "UNSUPPORTED_FILE_TYPE", "Choose a PDF agreement.");
      const saved = await storage.savePdfSnapshot({ bytes: file.data, filename: file.originalFilename });
      const id = `signoff-agreement-${randomUUID()}`;
      let publishedId: string;
      try {
        publishedId = await mongoose.connection.transaction(async session => {
          await fenceAuthorization(session);
          requireOpenProject(await requireProjectAccess(actor, projectId, session));
          const current = await readCurrentDocument(projectId, session);
          if (current?.sha256 === saved.sha256 && !current.generatedForSourceDigest) return String(current._id);
          const projectFence = await ProjectModel.updateOne({ _id: projectId, status: { $ne: "completed" } },
            { $inc: { estimationFenceEpoch: 1 } }, { session, timestamps: false });
          if (projectFence.matchedCount !== 1) throw changed();
          const publishedAt = new Date();
          await SignoffAgreementDocumentModel.create([{ _id: id, projectId, filename: saved.filename,
            storageReference: saved.storageReference, sha256: saved.sha256, byteSize: saved.byteSize, publishedById: actor.id, publishedAt }], { session });
          await SignoffAgreementCurrentModel.updateOne({ _id: projectId },
            { $set: { documentId: id }, $inc: { fence: 1 } }, { session, upsert: true });
          await audit.appendInMongoTransaction({ actorId: actor.id, entityType: "project", entityId: projectId,
            action: "signoff_agreement_published", occurredAt: publishedAt.toISOString(),
            newValues: { documentId: id, sha256: saved.sha256 } }, session);
          return id;
        });
      } catch (error) {
        // An unknown commit result must not delete a potentially published document.
        const committed = await SignoffAgreementDocumentModel.exists({ _id: id, projectId }).catch(() => undefined);
        if (committed === null) await storage.deleteQuietly(saved.storageReference);
        throw error;
      }
      if (publishedId !== id) await storage.deleteQuietly(saved.storageReference);
      return read(actor, projectId);
    },
    async accept(actor: Actor, projectId: string, input: { documentId: string; sourceDigest: string }) {
      if (actor.role !== "client") throw missing();
      await mongoose.connection.transaction(async session => {
        await fenceAuthorization(session);
        const project = await requireProjectAccess(actor, projectId, session);
        const id = `signoff-agreement-acceptance-${designSignoffDigest({ projectId, signerId: actor.id, ...input })}`;
        if (await SignoffAgreementAcceptanceModel.exists({ _id: id, projectId, signerId: actor.id }).session(session)) return;
        requireOpenProject(project);
        const design = await readDesignSignoff(projectId, session);
        const source = design.source;
        const document = await readCurrentDocument(projectId, session);
        if (!source || !design.estimateId || design.state !== "awaiting_client_signoff" ||
          source.sourceDigest !== input.sourceDigest || !document || document._id !== input.documentId || !appliesToSource(document, actor.id, input.sourceDigest)) throw changed();
        await fenceAgreement(projectId, input.documentId, session);
        const estimateFence = await EstimateModel.updateOne({ _id: design.estimateId, projectId, designPlanStatus: "approved",
          designPlanVersion: source.designPlanVersion,
          ...(source.designLifecycleVersion === 0 ? { $or: [{ designLifecycleVersion: 0 }, { designLifecycleVersion: { $exists: false } }] }
            : { designLifecycleVersion: source.designLifecycleVersion }) },
        { $inc: { procurementSourceEpoch: 1 } }, { session, timestamps: false });
        const projectFence = await ProjectModel.updateOne({ _id: projectId, clientId: actor.id, status: { $ne: "completed" } },
          { $inc: { estimationFenceEpoch: 1 } }, { session, timestamps: false });
        if (estimateFence.matchedCount !== 1 || projectFence.matchedCount !== 1) throw changed();
        const acceptedAt = new Date();
        await SignoffAgreementAcceptanceModel.create([{ _id: id, projectId, signerId: actor.id, estimateId: design.estimateId,
          reviewRoundId: source.reviewRoundId, sourceDigest: source.sourceDigest, documentId: input.documentId,
          filename: document.filename, documentSha256: document.sha256, acceptedAt }], { session });
        await audit.appendInMongoTransaction({ actorId: actor.id, entityType: "project", entityId: projectId,
          action: "signoff_agreement_accepted", occurredAt: acceptedAt.toISOString(),
          newValues: { acceptanceId: id, documentId: input.documentId, reviewRoundId: source.reviewRoundId } }, session);
      });
      return read(actor, projectId);
    },
    async readPdf(actor: Actor, projectId: string, documentId: string) {
      async function authorizeDocument() {
        await requireProjectAccess(actor, projectId);
        const accepted = await SignoffAgreementAcceptanceModel.exists({ projectId, documentId,
          ...(actor.role === "client" ? { signerId: actor.id } : {}) });
        if (accepted) return;
        if (actor.role === "designer") throw missing();
        const current = await readCurrentDocument(projectId);
        if (!current || current._id !== documentId) throw missing();
        if (actor.role === "client") {
          const { source } = await readDesignSignoff(projectId);
          if (!source || !appliesToSource(current, actor.id, source.sourceDigest)) throw missing();
        }
      }
      await authorizeDocument();
      const document = await SignoffAgreementDocumentModel.findOne({ _id: documentId, projectId }).lean();
      if (!document) throw missing();
      const bytes = await storage.read(String(document.storageReference));
      if (bytes.byteLength !== document.byteSize || sha256Hex(bytes) !== document.sha256) throw missing();
      await authorizeDocument();
      return { filename: String(document.filename), mimeType: "application/pdf", bytes };
    }
  };
}
