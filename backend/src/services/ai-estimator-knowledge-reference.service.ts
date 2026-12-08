import { createHash, randomUUID } from "node:crypto";
import { materialUnitMetadataSchema, type MATERIAL_UNIT_PURPOSES } from "../domain/ai-estimator-knowledge-material.js";
import { hasPermission } from "../domain/authorization.js";
import { ADDITIONAL_KNOWLEDGE_MODE_CONFIGURATION_SCOPES } from "../domain/ai-estimator-knowledge-mode-tiers.js";
import mongoose, { type ClientSession, type Model } from "mongoose";

import type { ProcurementVendorProfileInput, ProcurementVendorSummary, ProcurementVendorDetailFields, ProcurementVendorDirectoryOverview } from "../contracts/procurement-vendor.js";
import { prepareProcurementVendorClassification, storedProcurementVendorClassification, procurementVendorClassificationCommandSchema, type ProcurementVendorClassificationCommand, prepareProcurementVendorProfile, procurementVendorSummaries, storedProcurementVendorProfile, procurementVendorPhotoDescriptor, procurementVendorProfileComplete } from "./procurement-vendor-profile.js";
import { consumeProcurementVendorCertificate, procurementVendorCertificateDescriptor } from "./procurement-vendor-certificate.service.js";
import { vendorSaveCommand, readVendorSaveCommand, recordVendorSaveCommand } from "./procurement-vendor-save-command.js";
import type {
  KnowledgePrioritySemanticTier,
  KnowledgeTaxVersion
} from "../contracts/ai-estimator-knowledge.js";
import type { KnowledgeMasterStatus, KnowledgeTaxTreatment, KnowledgeVersionStatus } from "../domain/ai-estimator-knowledge.js";
import {
  AI_ESTIMATOR_KNOWLEDGE_BASIS_POINTS,
  AI_ESTIMATOR_KNOWLEDGE_MAX_SHORT_TEXT,
  AI_ESTIMATOR_KNOWLEDGE_MAX_TEXT,
  AI_ESTIMATOR_KNOWLEDGE_TAX_TREATMENTS,
  AI_ESTIMATOR_KNOWLEDGE_VERSION_STATUSES,
  normalizeKnowledgeIdentity
} from "../domain/ai-estimator-knowledge.js";
import {
  findOverlappingEffectiveWindows,
  validateSharedQualityChecklistForSave,
  validateKnowledgeSectionPayload,
  validateEffectiveWindow
} from "../domain/ai-estimator-knowledge-validation.js";
import {
  isFixedGstRuleId,
  isFixedGstVersionId
} from "../domain/ai-estimator-knowledge-fixed-gst.js";
import {
  findCanonicalKnowledgePriorityById,
  findCanonicalKnowledgePriorityByTier,
  isKnowledgePrioritySemanticTier,
  type CanonicalKnowledgePriority
} from "../domain/ai-estimator-knowledge-priority.js";
import { ApiError } from "../middleware/errors.js";
import { AiEstimatorKnowledgeSubBasketModel } from "../models/AiEstimatorKnowledgeSubBasket.js";
import { AiEstimatorKnowledgeBasketModel } from "../models/AiEstimatorKnowledgeBasket.js";
import { AiEstimatorKnowledgeBasketQualityRevisionModel } from "../models/AiEstimatorKnowledgeBasketQualityRevision.js";
import { basketQualityDigest, basketQualityDto, mandatoryQualityParameters, readBasketQualityRevision, type AiEstimatorKnowledgeBasketQualityDto } from "./ai-estimator-knowledge-basket-quality.js";
import {
  validateKnowledgeQualityControlOptionReferences,
  type AiEstimatorKnowledgeQualityControlOptionService
} from "./ai-estimator-knowledge-quality-control-option.service.js";
import { AiEstimatorKnowledgeMainLineModel } from "../models/AiEstimatorKnowledgeMainLine.js";
import { cascadeDeleteMainLines, deletedTargetReferences, stripReferencesToDeleted } from "./ai-estimator-knowledge-cascade.js";
import { AiEstimatorKnowledgeModeModel } from "../models/AiEstimatorKnowledgeMode.js";
import { AiEstimatorKnowledgePriceVersionModel } from "../models/AiEstimatorKnowledgePriceVersion.js";
import { AiEstimatorKnowledgePriorityModel } from "../models/AiEstimatorKnowledgePriority.js";
import { AiEstimatorKnowledgeRevisionModel } from "../models/AiEstimatorKnowledgeRevision.js";
import { AiEstimatorKnowledgeSectionModel } from "../models/AiEstimatorKnowledgeSection.js";
import { AiEstimatorKnowledgeSurfaceModel } from "../models/AiEstimatorKnowledgeSurface.js";
import { AiEstimatorKnowledgeTaxRuleModel } from "../models/AiEstimatorKnowledgeTaxRule.js";
import { AiEstimatorKnowledgeTaxVersionModel } from "../models/AiEstimatorKnowledgeTaxVersion.js";
import { AiEstimatorKnowledgeUomModel } from "../models/AiEstimatorKnowledgeUom.js";
import { AiEstimatorKnowledgeVendorModel } from "../models/AiEstimatorKnowledgeVendor.js";
import { VendorKpiRequestModel } from "../models/VendorKpiRequest.js";
import { VendorInductionRequestModel, VendorInductionReviewModel } from "../models/VendorInduction.js";
import { vendorKpiDirectorySummaries } from "./vendor-kpi.service.js";
import { vendorActivation, vendorActivations } from "./vendor-readiness.service.js";
import type { VendorKpiDirectorySummary } from "../contracts/vendor-kpi.js";
import type { VendorActivation, VendorEffectiveStatus } from "../contracts/vendor-induction.js";
import { AI_ESTIMATOR_KNOWLEDGE_BOOTSTRAP_MANIFEST } from "../operations/ai-estimator-knowledge-bootstrap.manifest.js";
import type { PageResult, PaginationInput } from "../repositories/types.js";
import type { AuditService } from "./audit.service.js";
import {
  aiEstimatorKnowledgeActorGuard,
  aiEstimatorKnowledgeVendorActorGuard,
  type AiEstimatorKnowledgeActorGuard
} from "./ai-estimator-knowledge-actor.js";
import {
  AI_ESTIMATOR_KNOWLEDGE_BASKET_DISPLAY_ORDER_SCOPE,
  allocateAiEstimatorKnowledgeDisplayOrder,
  createAiEstimatorKnowledgeMasterDisplayOrderScope,
  observeExplicitAiEstimatorKnowledgeDisplayOrder
} from "./ai-estimator-knowledge-display-order.service.js";
import type { PublicUser } from "./auth.service.js";
import { systemClock, type Clock } from "./workflow.js";

import { generatedKnowledgeMasterCode, validateKnowledgeMasterName as validateName, validateKnowledgeMasterDescription as validateDescription, validateKnowledgeMasterScale } from "./ai-estimator-knowledge-master-values.js";

type Row = Record<string, unknown>;
type MutableMasterStatus = Exclude<KnowledgeMasterStatus, "archived">;

const bootstrapBasketIds = new Set(
  AI_ESTIMATOR_KNOWLEDGE_BOOTSTRAP_MANIFEST.resources
    .filter((resource) => resource.kind === "basket")
    .map((resource) => String(resource.document._id))
);

export const AI_ESTIMATOR_KNOWLEDGE_MASTER_TYPES = [
  "uoms",
  "vendors",
  "taxes",
  "priorities",
  "surfaces",
  "modes"
] as const;

export type AiEstimatorKnowledgeMasterType =
  (typeof AI_ESTIMATOR_KNOWLEDGE_MASTER_TYPES)[number];

export interface AiEstimatorKnowledgeListFilters {
  readonly search?: string;
  readonly status?: KnowledgeMasterStatus;
  readonly includeArchived?: boolean;
  readonly vendorType?: "execution" | "supplier";
  readonly mainBasketId?: string;
  readonly subBasketId?: string;
  readonly effectiveStatus?: VendorEffectiveStatus;
  readonly includeDirectoryOverview?: boolean;
}

export interface AiEstimatorKnowledgeMasterPage extends PageResult<AiEstimatorKnowledgeMasterDto> {
  readonly directoryOverview?: ProcurementVendorDirectoryOverview;
}

export interface AiEstimatorKnowledgeBasketDto {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly displayOrder: number;
  readonly status: KnowledgeMasterStatus;
  readonly version: number;
  readonly createdById: string;
  readonly updatedById: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AiEstimatorKnowledgeSubBasketDto extends Omit<AiEstimatorKnowledgeBasketDto, "description" | "status"> {
  readonly basketId: string;
  readonly description?: string | null;
}

export interface AiEstimatorKnowledgeUpdateSubBasketInput {
  readonly expectedVersion: number;
  readonly name: string;
  readonly managementContext?: "configuration";
}

export interface AiEstimatorKnowledgeSubBasketDeletionImpact {
  readonly basketId: string;
  readonly subBasketId: string;
  readonly subBasketName: string;
  readonly version: number;
  readonly mainLineCount: number;
  readonly referenceCount: number;
  readonly impactToken: string;
  readonly vendorReferenceCount: number;
}

export interface AiEstimatorKnowledgePermanentDeleteSubBasketInput {
  readonly expectedVersion: number;
  readonly confirmationName: string;
  readonly reason: string;
  readonly impactToken: string;
  readonly draftOnly?: true;
}

export interface AiEstimatorKnowledgePermanentDeleteSubBasketResult {
  readonly basketId: string;
  readonly subBasketId: string;
  readonly deleted: true;
  readonly deletedAt: string;
  readonly deletedMainLineIds: readonly string[];
  readonly deletedReferenceCount: number;
}

export interface AiEstimatorKnowledgeMasterDto {
  readonly procurementSummary?: ProcurementVendorSummary;
  readonly vendorKpi?: VendorKpiDirectorySummary;
  readonly vendorActivation?: VendorActivation;
  readonly id: string;
  readonly masterType: AiEstimatorKnowledgeMasterType;
  readonly code: string;
  readonly name: string;
  readonly description: string | null;
  readonly displayOrder: number;
  readonly status: KnowledgeMasterStatus;
  readonly version: number;
  readonly purposes?: (typeof MATERIAL_UNIT_PURPOSES)[number][];
  readonly dimension?: string;
  readonly baseFactor?: string;
  readonly decimalScale?: number;
  readonly semanticTier?: KnowledgePrioritySemanticTier;
  readonly taxVersions?: readonly KnowledgeTaxVersion[];
  readonly createdById: string;
  readonly updatedById: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AiEstimatorKnowledgeTaxVersionInput {
  readonly rateBps: number;
  readonly treatment: KnowledgeTaxTreatment;
  readonly applicability: string;
  readonly effectiveFrom: string;
  readonly effectiveTo?: string | null;
  readonly status?: KnowledgeVersionStatus;
}

export interface AiEstimatorKnowledgeTaxVersionUpdateInput
  extends AiEstimatorKnowledgeTaxVersionInput {
  readonly rolloverFromVersionId?: string;
}

export interface AiEstimatorKnowledgeCreateBasketInput {
  readonly name: string;
  readonly description?: string | null;
  readonly displayOrder?: number;
  readonly status?: MutableMasterStatus;
}

export interface AiEstimatorKnowledgeUpdateBasketInput {
  readonly expectedVersion: number;
  readonly name?: string;
  readonly description?: string | null;
  readonly displayOrder?: number;
  readonly status?: MutableMasterStatus;
}

export interface AiEstimatorKnowledgeArchiveInput {
  readonly expectedVersion: number;
  readonly reason?: string | null;
}

/** Configuration children cascade; retained vendor references block deletion. */
export interface AiEstimatorKnowledgeBasketDeletionImpact {
  readonly basketId: string;
  readonly basketName: string;
  readonly version: number;
  /** Main Lines deleted with the Basket, along with their revision history. */
  readonly mainLineCount: number;
  readonly subBasketCount: number;
  /** Relationship rows in other configurations that are stripped. */
  readonly historicalReferenceCount: number;
  /** Seeded by the knowledge bootstrap; deletable, but flagged to the reader. */
  readonly bootstrapOwned: boolean;
  readonly vendorReferenceCount: number;
}

export interface AiEstimatorKnowledgePermanentDeleteBasketInput {
  readonly expectedVersion: number;
  readonly confirmationName: string;
  readonly reason: string;
}

export interface AiEstimatorKnowledgePermanentDeleteBasketResult {
  readonly basketId: string;
  readonly deleted: true;
  readonly deletedAt: string;
}

export interface AiEstimatorKnowledgeCreateMasterInput {
  readonly code?: string;
  readonly procurementProfile?: ProcurementVendorProfileInput;
  readonly msmeCertificateUploadId?: string;
  readonly idempotencyKey?: string;
  readonly confirmPhysicalAddressVerification?: boolean;
  readonly name: string;
  readonly description?: string | null;
  readonly displayOrder?: number;
  readonly status?: MutableMasterStatus;
  readonly purposes?: (typeof MATERIAL_UNIT_PURPOSES)[number][];
  readonly dimension?: string;
  readonly baseFactor?: string;
  readonly decimalScale?: number;
  readonly taxVersion?: AiEstimatorKnowledgeTaxVersionInput;
}

export interface AiEstimatorKnowledgeCreateSurfaceInput {
  readonly procurementProfile?: never;
  readonly msmeCertificateUploadId?: never;
  readonly idempotencyKey?: never;
  readonly confirmPhysicalAddressVerification?: never;
  readonly code?: string;
  readonly name: string;
  readonly description?: string | null;
  readonly displayOrder?: number;
  readonly status?: MutableMasterStatus;
  readonly purposes?: never;
  readonly dimension?: never;
  readonly baseFactor?: never;
  readonly decimalScale?: never;
  readonly taxVersion?: never;
}

export interface AiEstimatorKnowledgeUpdateMasterInput {
  readonly procurementProfile?: ProcurementVendorProfileInput;
  readonly msmeCertificateUploadId?: string;
  readonly idempotencyKey?: string;
  readonly confirmPhysicalAddressVerification?: boolean;
  readonly expectedVersion: number;
  readonly code?: string;
  readonly name?: string;
  readonly description?: string | null;
  readonly displayOrder?: number;
  readonly status?: MutableMasterStatus;
  readonly purposes?: (typeof MATERIAL_UNIT_PURPOSES)[number][];
  readonly dimension?: string;
  readonly baseFactor?: string;
  readonly decimalScale?: number;
  readonly taxVersion?: AiEstimatorKnowledgeTaxVersionUpdateInput;
}

export interface AiEstimatorKnowledgeUpdateSurfaceInput {
  readonly procurementProfile?: never;
  readonly msmeCertificateUploadId?: never;
  readonly idempotencyKey?: never;
  readonly confirmPhysicalAddressVerification?: never;
  readonly expectedVersion: number;
  readonly code?: string;
  readonly name?: string;
  readonly description?: string | null;
  readonly displayOrder?: number;
  readonly status?: MutableMasterStatus;
  readonly purposes?: never;
  readonly dimension?: never;
  readonly baseFactor?: never;
  readonly decimalScale?: never;
  readonly taxVersion?: never;
}

type AiEstimatorKnowledgeAnyCreateMasterInput =
  | AiEstimatorKnowledgeCreateMasterInput
  | AiEstimatorKnowledgeCreateSurfaceInput;

type AiEstimatorKnowledgeAnyUpdateMasterInput =
  | AiEstimatorKnowledgeUpdateMasterInput
  | AiEstimatorKnowledgeUpdateSurfaceInput;

export interface AiEstimatorKnowledgeReferenceService {
  updateVendorClassification(actor: PublicUser, id: string, input: ProcurementVendorClassificationCommand): Promise<AiEstimatorKnowledgeMasterDto>;
  getVendorDetail(actor: PublicUser, id: string): Promise<AiEstimatorKnowledgeMasterDto & ProcurementVendorDetailFields>;
  getBasketQuality(actor: PublicUser, basketId: string): Promise<AiEstimatorKnowledgeBasketQualityDto>;
  updateBasketQuality(actor: PublicUser, basketId: string, input: {
    readonly expectedVersion: number; readonly parameters: Row[];
  }): Promise<AiEstimatorKnowledgeBasketQualityDto>;
  listSubBaskets(actor: PublicUser, basketId: string, filters: Pick<AiEstimatorKnowledgeListFilters, "search">, pagination: PaginationInput): Promise<PageResult<AiEstimatorKnowledgeSubBasketDto>>;
  createSubBasket(actor: PublicUser, basketId: string, input: { readonly name: string }): Promise<AiEstimatorKnowledgeSubBasketDto>;
  updateSubBasket(
    actor: PublicUser,
    basketId: string,
    subBasketId: string,
    input: AiEstimatorKnowledgeUpdateSubBasketInput
  ): Promise<AiEstimatorKnowledgeSubBasketDto>;
  getSubBasketDeletionImpact(
    actor: PublicUser,
    basketId: string,
    subBasketId: string
  ): Promise<AiEstimatorKnowledgeSubBasketDeletionImpact>;
  permanentlyDeleteSubBasket(
    actor: PublicUser,
    basketId: string,
    subBasketId: string,
    input: AiEstimatorKnowledgePermanentDeleteSubBasketInput
  ): Promise<AiEstimatorKnowledgePermanentDeleteSubBasketResult>;
  listBaskets(
    actor: PublicUser,
    filters: AiEstimatorKnowledgeListFilters,
    pagination: PaginationInput
  ): Promise<PageResult<AiEstimatorKnowledgeBasketDto>>;
  createBasket(
    actor: PublicUser,
    input: AiEstimatorKnowledgeCreateBasketInput
  ): Promise<AiEstimatorKnowledgeBasketDto>;
  updateBasket(
    actor: PublicUser,
    basketId: string,
    input: AiEstimatorKnowledgeUpdateBasketInput
  ): Promise<AiEstimatorKnowledgeBasketDto>;
  getBasketDeletionImpact(
    actor: PublicUser,
    basketId: string
  ): Promise<AiEstimatorKnowledgeBasketDeletionImpact>;
  permanentlyDeleteBasket(
    actor: PublicUser,
    basketId: string,
    input: AiEstimatorKnowledgePermanentDeleteBasketInput
  ): Promise<AiEstimatorKnowledgePermanentDeleteBasketResult>;
  listMasters(
    actor: PublicUser,
    masterType: AiEstimatorKnowledgeMasterType,
    filters: AiEstimatorKnowledgeListFilters,
    pagination: PaginationInput
  ): Promise<AiEstimatorKnowledgeMasterPage>;
  createMaster(
    actor: PublicUser,
    masterType: AiEstimatorKnowledgeMasterType,
    input: AiEstimatorKnowledgeAnyCreateMasterInput,
    procurementUnits?: boolean
  ): Promise<AiEstimatorKnowledgeMasterDto>;
  updateMaster(
    actor: PublicUser,
    masterType: AiEstimatorKnowledgeMasterType,
    id: string,
    input: AiEstimatorKnowledgeAnyUpdateMasterInput,
    procurementUnits?: boolean
  ): Promise<AiEstimatorKnowledgeMasterDto>;
  archiveMaster(
    actor: PublicUser,
    masterType: AiEstimatorKnowledgeMasterType,
    id: string,
    input: AiEstimatorKnowledgeArchiveInput
  ): Promise<AiEstimatorKnowledgeMasterDto>;
}

type TransactionStarter = () => Promise<ClientSession>;

export interface AiEstimatorKnowledgeReferenceServiceDependencies {
  readonly audit: Pick<AuditService, "appendInMongoTransaction">;
  readonly actorGuard?: AiEstimatorKnowledgeActorGuard;
  readonly qualityControlOptionValidator?: Pick<
    AiEstimatorKnowledgeQualityControlOptionService,
    "validateReferences"
  >;
  readonly now?: Clock;
  readonly createId?: () => string;
  readonly startSession?: TransactionStarter;
}

const masterModels: Record<AiEstimatorKnowledgeMasterType, Model<any>> = {
  uoms: AiEstimatorKnowledgeUomModel,
  vendors: AiEstimatorKnowledgeVendorModel,
  taxes: AiEstimatorKnowledgeTaxRuleModel,
  priorities: AiEstimatorKnowledgePriorityModel,
  surfaces: AiEstimatorKnowledgeSurfaceModel,
  modes: AiEstimatorKnowledgeModeModel
} as Record<AiEstimatorKnowledgeMasterType, Model<any>>;

export function createAiEstimatorKnowledgeReferenceService(
  dependencies: AiEstimatorKnowledgeReferenceServiceDependencies
): AiEstimatorKnowledgeReferenceService {
  const actorGuard = dependencies.actorGuard ?? aiEstimatorKnowledgeActorGuard;
  const vendorActorGuard = dependencies.actorGuard ?? aiEstimatorKnowledgeVendorActorGuard;
  const now = dependencies.now ?? systemClock;
  const createId = dependencies.createId ?? randomUUID;
  const startSession = dependencies.startSession ?? (() => mongoose.startSession());
  const qualityControlOptionValidator = dependencies.qualityControlOptionValidator ?? {
    validateReferences: validateKnowledgeQualityControlOptionReferences
  };

  return {
    async listSubBaskets(actor, basketId, filters, pagination) {
      await vendorActorGuard.requireReadActor(actor);
      validateListFilters(filters);
      validatePagination(pagination);
      if (!await AiEstimatorKnowledgeBasketModel.exists({ _id: basketId, status: { $ne: "archived" } })) notFound();
      const query = { basketId, ...(filters.search ? { nameNormalized: { $regex: escapeRegex(normalizeKnowledgeIdentity(filters.search)) } } : {}) };
      const [rows, total] = await Promise.all([
        AiEstimatorKnowledgeSubBasketModel.find(query).sort({ displayOrder: 1, _id: 1 }).skip(pagination.offset).limit(pagination.limit).lean().exec(),
        AiEstimatorKnowledgeSubBasketModel.countDocuments(query).exec()
      ]);
      return { items: rows.map((row) => subBasketDto(row as Row)), total };
    },

    async createSubBasket(actor, basketId, input) {
      return mapMongoConflict(() => withMongoTransaction(startSession, async (session) => {
        const authorized = await vendorActorGuard.requireMutationActor(actor, session);
        validateName(input.name, "name");
        // Writing the parent serializes this create against parent deletion/status changes.
        const parent = await AiEstimatorKnowledgeBasketModel.findOneAndUpdate(
          { _id: basketId, status: "active" }, { $inc: { dependencyEpoch: 1 } },
          { session, returnDocument: "after", runValidators: true, timestamps: false }
        ).lean().exec();
        if (!parent) notFound();
        const nameNormalized = normalizeKnowledgeIdentity(input.name);
        if (await AiEstimatorKnowledgeSubBasketModel.exists({ basketId, nameNormalized }).session(session)) duplicateIdentity();
        const displayOrder = await allocateAiEstimatorKnowledgeDisplayOrder({
          scope: `sub-baskets:${basketId}`, resourceModel: AiEstimatorKnowledgeSubBasketModel,
          resourceFilter: { basketId }, session
        });
        const timestamp = now();
        const [created] = await AiEstimatorKnowledgeSubBasketModel.create([{
          _id: `knowledge-sub-basket-${createId()}`, basketId, name: input.name, nameNormalized,
          displayOrder, version: 1, createdById: authorized.id, updatedById: authorized.id,
          createdAt: timestamp, updatedAt: timestamp
        }], { session });
        if (!created) throw new Error("Sub Basket creation did not complete.");
        await dependencies.audit.appendInMongoTransaction({
          actorId: authorized.id, action: "ai_estimator_knowledge_sub_basket_created",
          entityType: "ai_estimator_knowledge_sub_basket", entityId: String(created._id),
          occurredAt: timestamp.toISOString(), newValues: { basketId, displayOrder, version: 1 }
        }, session);
        return subBasketDto(created.toObject() as Row);
      }));
    },

    async updateSubBasket(actor, basketId, subBasketId, input) {
      return mapMongoConflict(() => withMongoTransaction(startSession, async (session) => {
        const authorized = await actorGuard.requireMutationActor(actor, session);
        validateExpectedVersion(input.expectedVersion);
        const name = typeof input.name === "string"
          ? input.name.normalize("NFKC").trim().replace(/\s+/gu, " ")
          : "";
        validateName(name, "name");

        // Coordinate against Main Basket deletion/status changes before touching
        // the child aggregate. A failed rename rolls this dependency write back.
        const parent = await AiEstimatorKnowledgeBasketModel.findOneAndUpdate(
          { _id: basketId, status: { $ne: "archived" } },
          { $inc: { dependencyEpoch: 1 } },
          { session, returnDocument: "after", runValidators: true, timestamps: false }
        ).select({ _id: 1 }).lean().exec();
        if (!parent) notFound();

        const current = await AiEstimatorKnowledgeSubBasketModel.findById(subBasketId)
          .session(session)
          .lean()
          .exec() as Row | null;
        if (!current) notFound();
        if (String(current.basketId) !== basketId) subBasketParentMismatch();
        if (Number(current.version) !== input.expectedVersion) versionConflict();

        if (input.managementContext !== undefined && input.managementContext !== "configuration") {
          throw new ApiError(400, "VALIDATION_ERROR", "Select a valid basket management context.");
        }
        if (input.managementContext !== "configuration") {
          const frozenChild = await AiEstimatorKnowledgeMainLineModel.exists({
            basketId,
            subBasketId,
            status: { $ne: "draft" }
          }).session(session);
          if (frozenChild) subBasketFrozen();
        }

        const nameNormalized = normalizeKnowledgeIdentity(name);
        const duplicate = await AiEstimatorKnowledgeSubBasketModel.exists({
          _id: { $ne: subBasketId },
          basketId,
          nameNormalized
        }).session(session);
        if (duplicate) duplicateIdentity();

        const occurredAt = now();
        const updated = await AiEstimatorKnowledgeSubBasketModel.findOneAndUpdate(
          { _id: subBasketId, basketId, version: input.expectedVersion },
          {
            $set: {
              name,
              nameNormalized,
              updatedById: authorized.id,
              updatedAt: occurredAt
            },
            $inc: { version: 1 }
          },
          { returnDocument: "after", runValidators: true, session }
        ).lean().exec() as Row | null;
        if (!updated) versionConflict();

        await dependencies.audit.appendInMongoTransaction({
          actorId: authorized.id,
          action: "ai_estimator_knowledge_sub_basket_updated",
          entityType: "ai_estimator_knowledge_sub_basket",
          entityId: subBasketId,
          occurredAt: occurredAt.toISOString(),
          oldValues: {
            basketId,
            name: String(current.name),
            version: input.expectedVersion
          },
          newValues: {
            basketId,
            name: String(updated.name),
            version: input.expectedVersion + 1
          }
        }, session);
        return subBasketDto(updated);
      }));
    },

    async getSubBasketDeletionImpact(actor, basketId, subBasketId) {
      return withMongoTransaction(startSession, async (session) => {
        await actorGuard.requireReadActor(actor, session);
        const { parent, group } = await requireSubBasketParent(basketId, subBasketId, session);
        return (await subBasketDeletionSnapshot(parent, group, session)).impact;
      });
    },

    async permanentlyDeleteSubBasket(actor, basketId, subBasketId, input) {
      return withMongoTransaction(startSession, async (session) => {
        const authorized = await actorGuard.requireMutationActor(actor, session);
        validatePermanentDeleteBasketInput(input);
        if (input.draftOnly !== undefined && input.draftOnly !== true) {
          throw new ApiError(400, "VALIDATION_ERROR", "Draft-only deletion must be true when provided.", {
            draftOnly: "Set draftOnly to true or omit it."
          });
        }
        if (typeof input.impactToken !== "string" || !/^[a-f0-9]{64}$/u.test(input.impactToken)) {
          throw new ApiError(400, "VALIDATION_ERROR", "Load the current Sub Basket deletion impact.", {
            impactToken: "Load a fresh deletion preview before confirming."
          });
        }
        // Every child create and incoming relationship change shares this
        // parent write. Transaction retries must recompute the complete impact.
        const coordinatedParent = await AiEstimatorKnowledgeBasketModel.findOneAndUpdate(
          { _id: basketId, status: { $ne: "archived" } },
          { $inc: { dependencyEpoch: 1 } },
          { session, returnDocument: "after", runValidators: true, timestamps: false }
        ).lean().exec();
        if (!coordinatedParent) notFound();
        const { parent, group } = await requireSubBasketParent(basketId, subBasketId, session);
        if (Number(group.version) !== input.expectedVersion) versionConflict();
        if (input.draftOnly) {
          const frozenChild = await AiEstimatorKnowledgeMainLineModel.exists({
            basketId,
            subBasketId,
            status: { $ne: "draft" }
          }).session(session);
          if (frozenChild) subBasketFrozen();
        }
        if (String(group.name) !== input.confirmationName) {
          throw new ApiError(400, "VALIDATION_ERROR", "Sub Basket confirmation name must exactly match the stored name.", {
            confirmationName: "Enter the exact current Sub Basket name."
          });
        }
        const snapshot = await subBasketDeletionSnapshot(parent, group, session);
        requireNoVendorBasketReferences(snapshot.impact.vendorReferenceCount);
        await requireNoInHouseComponentReferences({ basketId, subBasketId }, snapshot.mainLineIds, session);
        if (snapshot.impact.impactToken !== input.impactToken) {
          throw new ApiError(409, "DELETION_IMPACT_CHANGED", "Sub Basket contents or references changed. Review a fresh deletion preview.");
        }
        const deleted = await AiEstimatorKnowledgeSubBasketModel.deleteOne({
          _id: subBasketId, basketId, version: input.expectedVersion
        }).session(session).exec();
        if (deleted.deletedCount !== 1) versionConflict();
        const cascade = await cascadeDeleteMainLines(snapshot.mainLineIds, session);
        const deletedReferenceCount = await stripReferencesToDeleted({
          basketIds: new Set(), subBasketIds: new Set([subBasketId]), mainLineIds: new Set(snapshot.mainLineIds)
        }, { mainLineId: { $nin: snapshot.mainLineIds } }, session);
        const deletedAt = now().toISOString();
        await dependencies.audit.appendInMongoTransaction({
          actorId: authorized.id,
          action: "ai_estimator_knowledge_sub_basket_permanently_deleted",
          entityType: "ai_estimator_knowledge_sub_basket",
          entityId: subBasketId,
          occurredAt: deletedAt,
          oldValues: {
            basketId, name: String(group.name), version: input.expectedVersion,
            deletedMainLineIds: snapshot.mainLineIds,
            deletedRevisionCount: cascade.revisions,
            deletedSectionCount: cascade.sections,
            deletedPriceVersionCount: cascade.priceVersions,
            deletedReferenceCount
          },
          newValues: { deleted: true },
          reason: input.reason.trim()
        }, session);
        return { basketId, subBasketId, deleted: true as const, deletedAt,
          deletedMainLineIds: snapshot.mainLineIds, deletedReferenceCount };
      });
    },

    async listBaskets(actor, filters, pagination) {
      await vendorActorGuard.requireReadActor(actor);
      validateListFilters(filters);
      validatePagination(pagination);
      const query = listFilter(filters, ["nameNormalized"]);
      const [rows, total] = await Promise.all([
        AiEstimatorKnowledgeBasketModel.find(query)
          .sort({ displayOrder: 1, nameNormalized: 1, _id: 1 })
          .skip(pagination.offset)
          .limit(pagination.limit)
          .lean()
          .exec(),
        AiEstimatorKnowledgeBasketModel.countDocuments(query).exec()
      ]);
      return { items: rows.map((row) => basketDto(row as Row)), total };
    },

    async createBasket(actor, input) {
      return mapMongoConflict(() => withMongoTransaction(startSession, async (session) => {
        const authorized = await actorGuard.requireMutationActor(actor, session);
        validateBasketCreate(input);
        const timestamp = now();
        const normalized = normalizeKnowledgeIdentity(input.name);
        await ensureBasketIdentityAvailable(normalized, null, session);
        const displayOrderTarget = {
          scope: AI_ESTIMATOR_KNOWLEDGE_BASKET_DISPLAY_ORDER_SCOPE,
          resourceModel: AiEstimatorKnowledgeBasketModel,
          resourceFilter: {},
          session
        } as const;
        const displayOrder = input.displayOrder === undefined
          ? await allocateAiEstimatorKnowledgeDisplayOrder(displayOrderTarget)
          : input.displayOrder;
        if (input.displayOrder !== undefined) {
          await observeExplicitAiEstimatorKnowledgeDisplayOrder({
            ...displayOrderTarget,
            displayOrder: input.displayOrder
          });
        }
        const [created] = await AiEstimatorKnowledgeBasketModel.create([{
          _id: `knowledge-basket-${createId()}`,
          name: input.name,
          nameNormalized: normalized,
          description: input.description ?? null,
          displayOrder,
          status: input.status ?? "active",
          version: 1,
          createdById: authorized.id,
          updatedById: authorized.id,
          archivedAt: null,
          archivedById: null,
          createdAt: timestamp,
          updatedAt: timestamp
        }], { session });
        if (!created) throw new Error("Knowledge Basket creation did not complete.");
        await dependencies.audit.appendInMongoTransaction({
          actorId: authorized.id,
          action: "ai_estimator_knowledge_basket_created",
          entityType: "ai_estimator_knowledge_basket",
          entityId: String(created._id),
          occurredAt: timestamp.toISOString(),
          newValues: { status: created.status, version: created.version, displayOrder: created.displayOrder }
        }, session);
        return basketDto(created.toObject() as Row);
      }));
    },

    async updateBasket(actor, basketId, input) {
      return mapMongoConflict(() => withMongoTransaction(startSession, async (session) => {
        const authorized = await actorGuard.requireMutationActor(actor, session);
        validateUpdateInput(input);
        const current = await AiEstimatorKnowledgeBasketModel.findById(basketId).session(session).lean().exec() as Row | null;
        requireCurrent(current, input.expectedVersion);
        if (current.status === "archived") archived();
        const set: Record<string, unknown> = { updatedById: authorized.id, updatedAt: now() };
        if (input.name !== undefined) {
          set.name = input.name;
          set.nameNormalized = normalizeKnowledgeIdentity(input.name);
          await ensureBasketIdentityAvailable(String(set.nameNormalized), basketId, session);
        }
        if (input.description !== undefined) set.description = input.description;
        if (input.displayOrder !== undefined) {
          await observeExplicitAiEstimatorKnowledgeDisplayOrder({
            scope: AI_ESTIMATOR_KNOWLEDGE_BASKET_DISPLAY_ORDER_SCOPE,
            resourceModel: AiEstimatorKnowledgeBasketModel,
            resourceFilter: {},
            session,
            displayOrder: input.displayOrder
          });
          set.displayOrder = input.displayOrder;
        }
        if (input.status !== undefined) set.status = input.status;
        const updated = await AiEstimatorKnowledgeBasketModel.findOneAndUpdate(
          { _id: basketId, version: input.expectedVersion, status: { $ne: "archived" } },
          { $set: set, $inc: { version: 1 } },
          { returnDocument: "after", runValidators: true, session }
        ).lean().exec() as Row | null;
        if (!updated) versionConflict();
        await dependencies.audit.appendInMongoTransaction({
          actorId: authorized.id,
          action: "ai_estimator_knowledge_basket_updated",
          entityType: "ai_estimator_knowledge_basket",
          entityId: basketId,
          occurredAt: (set.updatedAt as Date).toISOString(),
          oldValues: auditState(current),
          newValues: auditState(updated!)
        }, session);
        return basketDto(updated!);
      }));
    },

    async getBasketQuality(actor, basketId) {
      return withMongoTransaction(startSession, async (session) => {
        await actorGuard.requireReadActor(actor, session);
        const basket = await AiEstimatorKnowledgeBasketModel.findById(basketId).session(session).lean().exec() as Row | null;
        if (!basket) notFound();
        if (basket.status === "archived") archived();
        return basketQualityDto(basket, await readBasketQualityRevision(basket, session));
      });
    },

    async updateBasketQuality(actor, basketId, input) {
      return withMongoTransaction(startSession, async (session) => {
        const authorized = await actorGuard.requireMutationActor(actor, session);
        validateExpectedVersion(input.expectedVersion);
        const issues = validateSharedQualityChecklistForSave(input.parameters);
        if (issues.length) {
          throw new ApiError(400, "VALIDATION_ERROR", "Quality checklist contains invalid parameters.",
            Object.fromEntries(issues.map((issue) => [issue.path, issue.message])));
        }
        const parameters = mandatoryQualityParameters(input.parameters);
        const normalizedIssues = validateSharedQualityChecklistForSave(parameters);
        if (normalizedIssues.length) {
          throw new ApiError(400, "VALIDATION_ERROR", "Quality checklist contains invalid parameters.",
            Object.fromEntries(normalizedIssues.map((issue) => [issue.path, issue.message])));
        }
        const optionIssues = await qualityControlOptionValidator.validateReferences(parameters, session);
        if (optionIssues.length) {
          throw new ApiError(400, "VALIDATION_ERROR", "Quality checklist contains invalid parameters.",
            Object.fromEntries(optionIssues.map((issue) => [issue.path, issue.message])));
        }
        const current = await AiEstimatorKnowledgeBasketModel.findById(basketId).session(session).lean().exec() as Row | null;
        requireCurrent(current, input.expectedVersion);
        if (current.status === "archived") archived();
        const previous = await readBasketQualityRevision(current, session);
        const timestamp = now();
        const next = {
          _id: `knowledge-basket-quality-${createId()}`, basketId,
          revisionNumber: (previous?.revisionNumber ?? 0) + 1,
          parameters,
          contentDigest: basketQualityDigest(basketId, parameters),
          createdById: authorized.id, createdAt: timestamp
        };
        // The Basket CAS serializes checklist changes with rename, lifecycle and deletion.
        const updated = await AiEstimatorKnowledgeBasketModel.findOneAndUpdate(
          { _id: basketId, version: input.expectedVersion, status: { $ne: "archived" } },
          { $set: { qualityRevisionId: next._id, updatedById: authorized.id, updatedAt: timestamp }, $inc: { version: 1 } },
          { returnDocument: "after", runValidators: true, session }
        ).lean().exec() as Row | null;
        if (!updated) versionConflict();
        await AiEstimatorKnowledgeBasketQualityRevisionModel.create([next], { session });
        await dependencies.audit.appendInMongoTransaction({
          actorId: authorized.id, action: "ai_estimator_knowledge_basket_updated",
          entityType: "ai_estimator_knowledge_basket", entityId: basketId, occurredAt: timestamp.toISOString(),
          oldValues: { version: current.version, qualityRevisionId: previous?._id ?? null, contentDigest: previous?.contentDigest ?? null },
          newValues: { version: updated!.version, qualityRevisionId: next._id, qualityRevisionNumber: next.revisionNumber,
            contentDigest: next.contentDigest, parameterCount: next.parameters.length }
        }, session);
        return basketQualityDto(updated!, next);
      });
    },

    async getBasketDeletionImpact(actor, basketId) {
      await actorGuard.requireReadActor(actor);
      const basket = await AiEstimatorKnowledgeBasketModel.findById(basketId)
        .lean()
        .exec() as Row | null;
      if (!basket) notFound();
      return basketDeletionImpact(basket, basketId);
    },

    async permanentlyDeleteBasket(actor, basketId, input) {
      return withMongoTransaction(startSession, async (session) => {
        const authorized = await actorGuard.requireMutationActor(actor, session);
        validatePermanentDeleteBasketInput(input);
        const current = await AiEstimatorKnowledgeBasketModel.findById(basketId)
          .session(session)
          .lean()
          .exec() as Row | null;
        if (!current) notFound();
        if (current.version !== input.expectedVersion) versionConflict();
        if (current.name !== input.confirmationName) {
          throw new ApiError(
            400,
            "VALIDATION_ERROR",
            "Basket confirmation name must exactly match the stored name.",
            { confirmationName: "Enter the exact current Basket name." }
          );
        }

        const impact = await basketDeletionImpact(current, basketId, session);
        requireNoVendorBasketReferences(impact.vendorReferenceCount);

        /*
         * The Basket takes its Main Lines with it. They are collected before
         * anything is removed so the surviving configurations can be cleaned
         * of references to them in the same transaction.
         */
        const mainLineIds = (await AiEstimatorKnowledgeMainLineModel.find({ basketId })
          .select({ _id: 1 })
          .session(session)
          .lean()
          .exec() as Row[]).map((row) => String(row._id));
        /*
         * The guarded Basket delete goes first, before anything is cascaded.
         * Its version-and-epoch filter is what serializes this against a
         * concurrent Main Line write; writing to the Main Line collection
         * ahead of it would decide the race on the wrong document.
         */
        await requireNoInHouseComponentReferences({ basketId }, mainLineIds, session);
        const dependencyEpoch = safeDependencyEpoch(current.dependencyEpoch);
        const dependencyEpochFilter = dependencyEpoch === 0
          ? { $or: [{ dependencyEpoch: 0 }, { dependencyEpoch: { $exists: false } }] }
          : { dependencyEpoch };
        const deleted = await AiEstimatorKnowledgeBasketModel.deleteOne({
          _id: basketId,
          version: input.expectedVersion,
          ...dependencyEpochFilter
        }).session(session).exec();
        if (deleted.deletedCount !== 1) versionConflict();

        const deletedSubBaskets = await AiEstimatorKnowledgeSubBasketModel.deleteMany({ basketId }).session(session).exec();
        const deletedQualityRevisions = await AiEstimatorKnowledgeBasketQualityRevisionModel.deleteMany({ basketId }).session(session).exec();
        const cascade = await cascadeDeleteMainLines(mainLineIds, session);
        const strippedReferences = await stripReferencesToDeleted(
          { basketIds: new Set([basketId]), mainLineIds: new Set(mainLineIds) },
          { mainLineId: { $nin: mainLineIds } },
          session
        );

        const timestamp = now();
        await dependencies.audit.appendInMongoTransaction({
          actorId: authorized.id,
          action: "ai_estimator_knowledge_basket_permanently_deleted",
          entityType: "ai_estimator_knowledge_basket",
          entityId: basketId,
          occurredAt: timestamp.toISOString(),
          oldValues: {
            name: current.name,
            status: current.status,
            displayOrder: current.displayOrder,
            version: current.version,
            bootstrapOwned: impact.bootstrapOwned,
            /* What went with it, so the trail explains the cascade. */
            deletedMainLineIds: mainLineIds,
            deletedSubBasketCount: deletedSubBaskets.deletedCount,
            deletedQualityRevisionCount: deletedQualityRevisions.deletedCount,
            deletedRevisionCount: cascade.revisions,
            deletedSectionCount: cascade.sections,
            deletedPriceVersionCount: cascade.priceVersions,
            strippedReferenceCount: strippedReferences
          },
          reason: input.reason.trim()
        }, session);
        return {
          basketId,
          deleted: true,
          deletedAt: timestamp.toISOString()
        };
      });
    },

    async updateVendorClassification(actor, id, input) {
      const parsed = procurementVendorClassificationCommandSchema.safeParse(input);
      if (!parsed.success) throw new ApiError(400, "VALIDATION_ERROR", "Basket assignment correction is invalid.",
        Object.fromEntries(parsed.error.issues.map(issue => [issue.path.join("."), issue.message])));
      const change = parsed.data;
      return withMongoTransaction(startSession, async (session) => {
        const authorized = await vendorActorGuard.requireMutationActor(actor, session);
        if (!hasPermission(authorized.role, "procurement.vendor_directory.update")) {
          throw new ApiError(403, "FORBIDDEN", "You are not authorized to change vendor assignments.");
        }
        const current = await AiEstimatorKnowledgeVendorModel.findById(id).session(session).lean().exec() as Row | null;
        if (!current) notFound();
        // Authorization is checked against current state before any stored receipt is disclosed.
        if (current.status === "archived" && (authorized.role !== "super_admin"
          || !hasPermission(authorized.role, "ai_estimator_knowledge.configuration.lifecycle"))) {
          throw new ApiError(403, "FORBIDDEN", "Only an authorized Super Admin can correct archived vendor assignments.");
        }
        const command = vendorSaveCommand(authorized.id, id, change, "classification");
        const replay = await readVendorSaveCommand<AiEstimatorKnowledgeMasterDto>(command, session);
        if (replay) return replay;
        requireCurrent(current, change.expectedVersion);
        if (!current.procurementProfile || typeof current.procurementProfile !== "object") {
          throw new ApiError(409, "VENDOR_PROFILE_REQUIRED", "Complete the vendor profile before assigning baskets.");
        }
        const previous = storedProcurementVendorClassification(current.procurementProfile);
        const classification = await prepareProcurementVendorClassification(change, previous, session);
        const timestamp = now();
        // Dotted writes preserve every unrelated legacy, private, and verification field exactly.
        const updated = await AiEstimatorKnowledgeVendorModel.findOneAndUpdate(
          { _id: id, version: change.expectedVersion, status: current.status },
          { $set: { ...Object.fromEntries(Object.entries(classification).map(([key, value]) => [`procurementProfile.${key}`, value])),
            updatedById: authorized.id, updatedAt: timestamp }, $inc: { version: 1, dependencyEpoch: 1 } },
          { returnDocument: "after", runValidators: true, session, timestamps: false }
        ).lean().exec() as Row | null;
        if (!updated) versionConflict();
        await dependencies.audit.appendInMongoTransaction({ actorId: authorized.id,
          action: "procurement_vendor_classification_corrected", entityType: "ai_estimator_knowledge_vendor", entityId: id,
          occurredAt: timestamp.toISOString(), oldValues: previous ? { ...previous } : {},
          newValues: { ...classification }, reason: change.reason }, session);
        const summaries = await procurementVendorSummaries([updated!], session);
        const result = { ...masterDto("vendors", updated!), procurementSummary: summaries.get(id)! };
        await recordVendorSaveCommand(command, result, session);
        return result;
      });
    },

    async getVendorDetail(actor, id) {
      await vendorActorGuard.requireReadActor(actor);
      const row = await AiEstimatorKnowledgeVendorModel.findById(id).lean().exec() as Row | null;
      if (!row) notFound();
      const summaries = await procurementVendorSummaries([row]);
      const kpis = await vendorKpiDirectorySummaries([row]);
      const activation = await vendorActivation(row);
      return { ...masterDto("vendors", row), procurementSummary: summaries.get(id)!, vendorKpi: kpis.get(id)!, vendorActivation: activation, procurementProfile: storedProcurementVendorProfile(row.procurementProfile), geoTaggedPicture: procurementVendorPhotoDescriptor(id, row.geoTaggedPicture), msmeCertificate: procurementVendorCertificateDescriptor(id, row.msmeCertificate) };
    },

    async listMasters(actor, masterType, filters, pagination) {
      await (masterType === "vendors" ? vendorActorGuard : actorGuard).requireReadActor(actor);
      validateListFilters(filters);
      const model = requireMasterModel(masterType);
      validatePagination(pagination);
      if (filters.includeDirectoryOverview !== undefined && (masterType !== "vendors" || typeof filters.includeDirectoryOverview !== "boolean")) {
        throw new ApiError(400, "VALIDATION_ERROR", "Directory overview is a boolean option for vendor lists only.");
      }
      if (filters.effectiveStatus !== undefined && masterType !== "vendors") {
        throw new ApiError(400, "VALIDATION_ERROR", "Effective Status is a vendor filter only.");
      }
      const query = listFilter(masterType === "vendors" && filters.effectiveStatus === "archived"
        ? { ...filters, includeArchived: true } : filters, ["codeNormalized", "nameNormalized"]);
      if (masterType === "vendors") {
        if (filters.vendorType) query["procurementProfile.vendorType"] = filters.vendorType;
        const classificationFilters: Record<string, unknown>[] = [];
        if (filters.mainBasketId) classificationFilters.push({ $or: [
          { "procurementProfile.mainBasketIds": filters.mainBasketId }, { "procurementProfile.mainBasketId": filters.mainBasketId }
        ] });
        if (filters.subBasketId) classificationFilters.push({ $or: [
          { "procurementProfile.subBasketIds": filters.subBasketId }, { "procurementProfile.subBasketId": filters.subBasketId }
        ] });
        if (classificationFilters.length) query.$and = classificationFilters;
        if (filters.mainBasketId && filters.subBasketId) {
          const child = await AiEstimatorKnowledgeSubBasketModel.findById(filters.subBasketId).select({ basketId: 1 }).lean().exec();
          if (!child || String(child.basketId) !== filters.mainBasketId) query._id = { $in: [] };
        }
      }
      let rows: Row[];
      let total: number;
      let precomputedActivations: Map<string, VendorActivation> | null = null;
      if (masterType === "vendors" && filters.effectiveStatus) {
        const candidates = await model.find(query).sort({ displayOrder: 1, nameNormalized: 1, _id: 1 }).lean().exec() as Row[];
        precomputedActivations = await vendorActivations(candidates);
        const matching = candidates.filter(row => precomputedActivations!.get(String(row._id))?.effectiveStatus === filters.effectiveStatus);
        total = matching.length;
        rows = matching.slice(pagination.offset, pagination.offset + pagination.limit);
      } else {
        const result = await Promise.all([
          model.find(query).sort({ displayOrder: 1, nameNormalized: 1, _id: 1 }).skip(pagination.offset).limit(pagination.limit).lean().exec(),
          model.countDocuments(query).exec()
        ]);
        rows = result[0] as Row[];
        total = result[1];
      }
      const directoryOverview = filters.includeDirectoryOverview === true ? await procurementVendorDirectoryOverview() : undefined;
      const typedRows = rows as Row[];
      const taxVersions = masterType === "taxes"
        ? await taxVersionsByRuleIds(typedRows.map((row) => String(row._id)))
        : new Map<string, readonly KnowledgeTaxVersion[]>();
      const summaries = masterType === "vendors" ? await procurementVendorSummaries(typedRows) : new Map<string, ProcurementVendorSummary>();
      const kpis = masterType === "vendors" ? await vendorKpiDirectorySummaries(typedRows) : new Map();
      const activations = masterType === "vendors" ? precomputedActivations ?? await vendorActivations(typedRows) : new Map<string, VendorActivation>();
      return {
        items: typedRows.map((row) => ({ ...masterDto(
          masterType,
          row,
          taxVersions.get(String(row._id))
        ), ...(masterType === "vendors" ? { procurementSummary: summaries.get(String(row._id))!, vendorKpi: kpis.get(String(row._id))!, vendorActivation: activations.get(String(row._id))! } : {}) })),
        total,
        ...(directoryOverview ? { directoryOverview } : {})
      };
    },

    async createMaster(actor, masterType, input, procurementUnits) {
      return mapMongoConflict(() => withMongoTransaction(startSession, async (session) => {
        const authorized = await (masterType === "vendors" || masterType === "uoms" && procurementUnits ? vendorActorGuard : actorGuard).requireMutationActor(actor, session);
        const model = requireMasterModel(masterType);
        validateMasterCreate(masterType, input);
        const command = masterType === "vendors" ? vendorSaveCommand(authorized.id, null, input) : null;
        const replay = await readVendorSaveCommand<AiEstimatorKnowledgeMasterDto>(command, session);
        if (replay) return replay;
        if (masterType === "vendors" && input.procurementProfile !== undefined && input.procurementProfile?.organizationType == null) throw new ApiError(400, "VALIDATION_ERROR", "Choose a Vendor Organization Type.", { "procurementProfile.organizationType": "Choose a Vendor Organization Type." });
        const timestamp = now();
        const id = `knowledge-${singular(masterType)}-${createId()}`;
        const code = masterType === "surfaces"
          ? input.code ?? generatedKnowledgeMasterCode("surfaces", id)
          : masterType === "vendors" ? input.code ?? `PV-${createHash("sha256").update(id).digest("hex").slice(0, 36).toUpperCase()}`
            : masterType === "uoms" ? input.code ?? generatedKnowledgeMasterCode("uoms", id) : input.code;
        if (!code) {
          throw new ApiError(400, "VALIDATION_ERROR", "code is invalid.", {
            code: "Required bounded text."
          });
        }
        const codeNormalized = normalizeKnowledgeIdentity(code);
        const nameNormalized = normalizeKnowledgeIdentity(input.name);
        await ensureMasterIdentityAvailable(model, codeNormalized, nameNormalized, null, session);
        const displayOrderTarget = {
          scope: createAiEstimatorKnowledgeMasterDisplayOrderScope(masterType),
          resourceModel: model,
          resourceFilter: {},
          session
        } as const;
        const displayOrder = input.displayOrder === undefined
          ? await allocateAiEstimatorKnowledgeDisplayOrder(displayOrderTarget)
          : input.displayOrder;
        if (input.displayOrder !== undefined) {
          await observeExplicitAiEstimatorKnowledgeDisplayOrder({
            ...displayOrderTarget,
            displayOrder: input.displayOrder
          });
        }
        const procurementProfile = masterType === "vendors" && input.procurementProfile !== undefined
          ? await prepareProcurementVendorProfile(input.procurementProfile, null, authorized.id, timestamp, input.confirmPhysicalAddressVerification, session) : undefined;
        const msmeCertificate = procurementProfile ? await consumeProcurementVendorCertificate({ actorId: authorized.id, vendorId: id, creating: true,
          registered: procurementProfile.msmeRegistered, uploadId: input.msmeCertificateUploadId, previous: null, now: timestamp, session }) : undefined;
        const [created] = await model.create([{
          _id: id,
          code,
          codeNormalized,
          name: input.name,
          nameNormalized,
          description: input.description ?? null,
          displayOrder,
          status: input.status ?? "active",
          ...(masterType === "uoms" ? {
            decimalScale: input.decimalScale, ...materialUnitMetadata(input)
          } : {}),
          ...(procurementProfile ? { procurementProfile, msmeCertificate } : {}),
          version: 1,
          createdById: authorized.id,
          updatedById: authorized.id,
          archivedAt: null,
          archivedById: null,
          createdAt: timestamp,
          updatedAt: timestamp
        }], { session });
        if (!created) throw new Error("Knowledge master creation did not complete.");
        if (masterType === "taxes" && input.taxVersion) {
          await appendTaxVersion(id, input.taxVersion, authorized.id, timestamp, session, dependencies.audit, createId);
        }
        await dependencies.audit.appendInMongoTransaction({
          actorId: authorized.id,
          action: "ai_estimator_knowledge_master_created",
          entityType: `ai_estimator_knowledge_${singular(masterType)}`,
          entityId: id,
          occurredAt: timestamp.toISOString(),
          newValues: masterType === "surfaces" || masterType === "vendors"
            ? { masterType, ...masterAuditState(created.toObject() as Row, masterType) }
            : { masterType, status: created.get("status"), version: created.get("version"), displayOrder: created.get("displayOrder") }
        }, session);
        const row = created.toObject() as Row;
        const result = masterDto(
          masterType,
          row,
          masterType === "taxes"
            ? (await taxVersionsByRuleIds([id], session)).get(id) ?? []
            : undefined
        );
        await recordVendorSaveCommand(command, result, session);
        return result;
      }));
    },

    async updateMaster(actor, masterType, id, input, procurementUnits) {
      return mapMongoConflict(() => withMongoTransaction(startSession, async (session) => {
        const authorized = await (masterType === "vendors" || masterType === "uoms" && procurementUnits ? vendorActorGuard : actorGuard).requireMutationActor(actor, session);
        const model = requireMasterModel(masterType);
        validateMasterUpdate(masterType, input);
        const command = masterType === "vendors" ? vendorSaveCommand(authorized.id, id, input) : null;
        const replay = await readVendorSaveCommand<AiEstimatorKnowledgeMasterDto>(command, session);
        if (replay) return replay;
        const current = await model.findById(id).session(session).lean().exec() as Row | null;
        requireCurrent(current, input.expectedVersion);
        if (current.status === "archived") archived();
        if (masterType === "taxes" && isFixedGstRuleId(current._id)) {
          canonicalTaxPolicyImmutable();
        }
        if (masterType === "priorities") {
          assertCanonicalPriorityGenericUpdate(current, input);
        }
        const timestamp = now();
        const set: Record<string, unknown> = { updatedById: authorized.id, updatedAt: timestamp };
        const codeNormalized = input.code === undefined ? String(current.codeNormalized) : normalizeKnowledgeIdentity(input.code);
        const nameNormalized = input.name === undefined ? String(current.nameNormalized) : normalizeKnowledgeIdentity(input.name);
        if (input.code !== undefined) { set.code = input.code; set.codeNormalized = codeNormalized; }
        if (input.name !== undefined) { set.name = input.name; set.nameNormalized = nameNormalized; }
        if (input.code !== undefined || input.name !== undefined) await ensureMasterIdentityAvailable(model, codeNormalized, nameNormalized, id, session);
        if (input.description !== undefined) set.description = input.description;
        if (input.displayOrder !== undefined) {
          await observeExplicitAiEstimatorKnowledgeDisplayOrder({
            scope: createAiEstimatorKnowledgeMasterDisplayOrderScope(masterType),
            resourceModel: model,
            resourceFilter: {},
            session,
            displayOrder: input.displayOrder
          });
          set.displayOrder = input.displayOrder;
        }
        if (input.status !== undefined) set.status = input.status;
        let vendorTypeChanged = false;
        if (masterType === "vendors" && input.procurementProfile !== undefined) {
          const profile = await prepareProcurementVendorProfile(input.procurementProfile, current.procurementProfile, authorized.id, timestamp, input.confirmPhysicalAddressVerification, session);
          set.procurementProfile = profile;
          set.msmeCertificate = await consumeProcurementVendorCertificate({ actorId: authorized.id, vendorId: id, creating: false,
            expectedVersion: input.expectedVersion, registered: profile.msmeRegistered, uploadId: input.msmeCertificateUploadId,
            previous: current.msmeCertificate, now: timestamp, session });
          const previousProfile = current.procurementProfile as Row | undefined;
          const changedType = previousProfile?.vendorType !== profile.vendorType;
          vendorTypeChanged = changedType;
          const changedEmail = String(previousProfile?.email ?? "").trim().toLowerCase() !== profile.email.trim().toLowerCase();
          if (changedType) set.kpiRubricGeneration = Number(current.kpiRubricGeneration ?? 0) + 1;
          if (changedType || changedEmail) {
            await VendorKpiRequestModel.updateMany({ vendorId: id, status: { $in: ["pending", "sent"] } }, { $set: { status: "superseded" } }, { session });
            await VendorInductionRequestModel.updateMany({ vendorId: id, status: { $in: ["pending", "sent"] } }, { $set: { status: "superseded" } }, { session });
          }
        }
        let dependencyEpochFilter: Record<string, unknown> = {};
        if (masterType === "uoms") {
          const metadata = materialUnitMetadata(input);
          const conversionChanged = Object.entries(metadata).some(([key, value]) => JSON.stringify(current[key]) !== JSON.stringify(value));
          const precisionChanged = input.decimalScale !== undefined && Number(current.decimalScale) !== input.decimalScale;
          assertMaterialUnitConversion({ dimension: input.dimension ?? current.dimension, baseFactor: input.baseFactor ?? current.baseFactor });
          if (precisionChanged || conversionChanged) {
            if (precisionChanged ? await uomHasAnyKnowledgeReference(id, session) : await uomHasAnyMaterialReference(id, session)) {
              throw new ApiError(409, precisionChanged ? "REFERENCED_UOM_SCALE_IMMUTABLE" : "REFERENCED_UOM_CONVERSION_IMMUTABLE",
                precisionChanged ? "UOM decimal scale cannot change after the UOM has been referenced." :
                  "UOM conversion settings cannot change after the UOM has been referenced.");
            }
            const dependencyEpoch = safeDependencyEpoch(current.dependencyEpoch, "UOM");
            dependencyEpochFilter = dependencyEpoch === 0
              ? { $or: [{ dependencyEpoch: 0 }, { dependencyEpoch: { $exists: false } }] }
              : { dependencyEpoch };
          }
          Object.assign(set, metadata);
          if (input.decimalScale !== undefined) set.decimalScale = input.decimalScale;
        }
        const updated = await model.findOneAndUpdate(
          {
            _id: id,
            version: input.expectedVersion,
            status: { $ne: "archived" },
            ...dependencyEpochFilter
          },
          { $set: set, $inc: { version: 1, ...(masterType === "vendors" ? { dependencyEpoch: 1 } : {}) } },
          { returnDocument: "after", runValidators: true, session }
        ).lean().exec() as Row | null;
        if (!updated) versionConflict();
        if (vendorTypeChanged) {
          const previousReview = await VendorInductionReviewModel.findOne({ vendorId: id }).sort({ version: -1 }).session(session).lean().exec() as Row | null;
          if (previousReview?.decision === "approved") {
            const reason = "Vendor type changed; induction requires a new review.";
            const reviewId = `vendor-induction-review-${randomUUID()}`;
            const reviewVersion = Number(previousReview.version) + 1;
            await VendorInductionReviewModel.create([{ _id: reviewId, vendorId: id, version: reviewVersion,
              submissionId: String(previousReview.submissionId), vendorType: previousReview.vendorType,
              decision: "reopened", reason, actorId: authorized.id, reviewedAt: timestamp,
              idempotencyKey: `vendor-type-change-${input.expectedVersion}`,
              payloadHash: createHash("sha256").update(JSON.stringify({ vendorId: id, expectedVersion: input.expectedVersion, reason })).digest("hex")
            }], { session });
            await dependencies.audit.appendInMongoTransaction({ actorId: authorized.id, action: "vendor_induction.reopened",
              entityType: "vendor_induction", entityId: id, occurredAt: timestamp.toISOString(),
              oldValues: { reviewId: String(previousReview._id), version: Number(previousReview.version) },
              newValues: { reviewId, version: reviewVersion, reason } }, session);
          }
        }
        if (masterType === "taxes" && input.taxVersion) {
          if (input.taxVersion.rolloverFromVersionId) {
            await rolloverTaxVersion(
              id,
              input.taxVersion,
              authorized.id,
              timestamp,
              session,
              dependencies.audit,
              createId
            );
          } else {
            await appendTaxVersion(id, input.taxVersion, authorized.id, timestamp, session, dependencies.audit, createId);
          }
        }
        await dependencies.audit.appendInMongoTransaction({
          actorId: authorized.id,
          action: "ai_estimator_knowledge_master_updated",
          entityType: `ai_estimator_knowledge_${singular(masterType)}`,
          entityId: id,
          occurredAt: timestamp.toISOString(),
          oldValues: masterAuditState(current, masterType),
          newValues: { ...masterAuditState(updated!, masterType), ...(masterType === "vendors" && input.procurementProfile ? { changedProfileFields: Object.keys(input.procurementProfile).filter(key => {
            const nextValue = (set.procurementProfile as unknown as Row)[key];
            if (key === "executionType" || key === "bankAccount" || key === "organizationType" || key === "mainBasketIds" || key === "subBasketIds") {
              const previousValue = storedProcurementVendorProfile(current.procurementProfile)?.[key] ?? null;
              return JSON.stringify(previousValue) !== JSON.stringify(nextValue);
            }
            return (current.procurementProfile as Row | undefined)?.[key] !== nextValue;
          }) } : {}) }
        }, session);
        const result = masterDto(
          masterType,
          updated!,
          masterType === "taxes"
            ? (await taxVersionsByRuleIds([id], session)).get(id) ?? []
            : undefined
        );
        await recordVendorSaveCommand(command, result, session);
        return result;
      }));
    },

    async archiveMaster(actor, masterType, id, input) {
      return withMongoTransaction(startSession, async (session) => {
        const authorized = await (masterType === "vendors" ? vendorActorGuard : actorGuard).requireMutationActor(actor, session);
        const model = requireMasterModel(masterType);
        validateArchiveInput(input);
        const current = await model.findById(id).session(session).lean().exec() as Row | null;
        requireCurrent(current, input.expectedVersion);
        if (current.status === "archived") archived();
        if (masterType === "taxes" && isFixedGstRuleId(current._id)) {
          canonicalTaxPolicyImmutable();
        }
        await requireNoMasterReferences(masterType, id, session);
        if (masterType === "priorities" && canonicalPriorityIdentityForRow(current)) {
          canonicalPriorityImmutable();
        }
        const guardedDependencyEpoch = masterType === "modes" ||
          masterType === "uoms" ||
          masterType === "vendors" ||
          masterType === "taxes" ||
          masterType === "priorities" ||
          masterType === "surfaces"
          ? safeDependencyEpoch(
              current.dependencyEpoch,
              masterType === "modes"
                ? "Mode"
                : masterType === "uoms"
                  ? "UOM"
                  : masterType === "vendors"
                    ? "Vendor"
                    : masterType === "taxes"
                      ? "Tax"
                      : masterType === "priorities"
                        ? "Priority"
                        : "Surface"
            )
          : null;
        const guardedDependencyEpochFilter = guardedDependencyEpoch === null
          ? {}
          : guardedDependencyEpoch === 0
            ? { $or: [{ dependencyEpoch: 0 }, { dependencyEpoch: { $exists: false } }] }
            : { dependencyEpoch: guardedDependencyEpoch };
        const timestamp = now();
        const updated = await model.findOneAndUpdate(
          {
            _id: id,
            version: input.expectedVersion,
            status: { $ne: "archived" },
            ...guardedDependencyEpochFilter
          },
          { $set: { status: "archived", archivedAt: timestamp, archivedById: authorized.id, updatedAt: timestamp, updatedById: authorized.id }, $inc: { version: 1 } },
          { returnDocument: "after", runValidators: true, session }
        ).lean().exec() as Row | null;
        if (!updated) versionConflict();
        if (masterType === "vendors") {
          await VendorKpiRequestModel.updateMany({ vendorId: id, status: { $in: ["pending", "sent"] } }, { $set: { status: "superseded" } }, { session });
          await VendorInductionRequestModel.updateMany({ vendorId: id, status: { $in: ["pending", "sent"] } }, { $set: { status: "superseded" } }, { session });
        }
        await dependencies.audit.appendInMongoTransaction({
          actorId: authorized.id,
          action: "ai_estimator_knowledge_master_archived",
          entityType: `ai_estimator_knowledge_${singular(masterType)}`,
          entityId: id,
          occurredAt: timestamp.toISOString(),
          oldValues: masterAuditState(current, masterType),
          newValues: masterAuditState(updated!, masterType),
          reason: input.reason ?? null
        }, session);
        return masterDto(
          masterType,
          updated!,
          masterType === "taxes"
            ? (await taxVersionsByRuleIds([id], session)).get(id) ?? []
            : undefined
        );
      });
    }
  };
}

async function requireSubBasketParent(basketId: string, subBasketId: string, session: ClientSession): Promise<{ parent: Row; group: Row }> {
  const parent = await AiEstimatorKnowledgeBasketModel.findById(basketId).session(session).lean().exec() as Row | null;
  if (!parent) notFound();
  if (parent.status === "archived") archived();
  const group = await AiEstimatorKnowledgeSubBasketModel.findById(subBasketId).session(session).lean().exec() as Row | null;
  if (!group) notFound();
  if (String(group.basketId) !== basketId) subBasketParentMismatch();
  return { parent, group };
}

async function subBasketDeletionSnapshot(parent: Row, group: Row, session: ClientSession): Promise<{
  impact: AiEstimatorKnowledgeSubBasketDeletionImpact;
  mainLineIds: string[];
}> {
  const basketId = String(parent._id);
  const subBasketId = String(group._id);
  const children = await AiEstimatorKnowledgeMainLineModel.find({ basketId, subBasketId })
    .select({ _id: 1, version: 1, status: 1 }).sort({ _id: 1 }).session(session).lean().exec() as Row[];
  const mainLineIds = children.map((child) => String(child._id));
  const targets = { basketIds: new Set<string>(), subBasketIds: new Set([subBasketId]), mainLineIds: new Set(mainLineIds) };
  const fields = ["exclusions", "dependencies", "recommendations", "budgetAlterations"];
  const sections = await AiEstimatorKnowledgeSectionModel.find({
    mainLineId: { $nin: mainLineIds },
    $or: fields.flatMap((field) => [
      { [`payload.${field}.targetSubBasketId`]: subBasketId },
      { [`payload.${field}.targetMainLineId`]: { $in: mainLineIds } }
    ])
  }).select({ _id: 1, version: 1, mainLineId: 1, revisionId: 1, payload: 1 })
    .sort({ _id: 1 }).session(session).lean().exec() as Row[];
  const references = sections.flatMap((section) => {
    const rows = deletedTargetReferences(section.payload, targets);
    return rows.length ? [{ sectionId: section._id, version: section.version,
      mainLineId: section.mainLineId, revisionId: section.revisionId, rows }] : [];
  });
  const vendorReferenceCount = await AiEstimatorKnowledgeVendorModel.countDocuments({ $or: [
    { "procurementProfile.subBasketIds": subBasketId }, { "procurementProfile.subBasketId": subBasketId }
  ] }).session(session).exec();
  const impactToken = createHash("sha256").update(JSON.stringify(canonicalImpactValue({
    basketId, basketVersion: parent.version, subBasketId, subBasketName: group.name,
    version: group.version, children, references, vendorReferenceCount
  }))).digest("hex");
  return {
    mainLineIds,
    impact: { basketId, subBasketId, subBasketName: String(group.name), version: Number(group.version),
      mainLineCount: mainLineIds.length, referenceCount: references.reduce((count, section) => count + section.rows.length, 0),
      vendorReferenceCount, impactToken }
  };
}

function canonicalImpactValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalImpactValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))
      .map(([key, nested]) => [key, canonicalImpactValue(nested)]));
  }
  return value;
}

async function basketDeletionImpact(
  basket: Row,
  basketId: string,
  session?: ClientSession
): Promise<AiEstimatorKnowledgeBasketDeletionImpact> {
  const vendorQuery = AiEstimatorKnowledgeVendorModel.countDocuments({ $or: [
    { "procurementProfile.mainBasketIds": basketId }, { "procurementProfile.mainBasketId": basketId }
  ] });
  const subBasketCountQuery = AiEstimatorKnowledgeSubBasketModel.countDocuments({ basketId });
  const mainLineCountQuery = AiEstimatorKnowledgeMainLineModel.countDocuments({ basketId });
  const sectionQuery = AiEstimatorKnowledgeSectionModel.find({
    $or: [
      { "payload.exclusions.targetBasketId": basketId },
      { "payload.budgetAlterations.targetBasketId": basketId },
      { "payload.dependencies.targetBasketId": basketId }
    ]
  }).select({ payload: 1 });
  if (session) {
    vendorQuery.session(session);
    subBasketCountQuery.session(session);
    mainLineCountQuery.session(session);
    sectionQuery.session(session);
  }
  const [subBasketCount, mainLineCount, sections, vendorReferenceCount] = await Promise.all([
    subBasketCountQuery.exec(),
    mainLineCountQuery.exec(),
    sectionQuery.lean().exec(),
    vendorQuery.exec()
  ]);
  const historicalReferenceCount = sections.reduce(
    (count, section) => count + basketReferenceCount(
      (section as unknown as Row).payload,
      basketId
    ),
    0
  );
  return {
    basketId,
    basketName: String(basket.name),
    version: Number(basket.version),
    mainLineCount,
    subBasketCount,
    historicalReferenceCount,
    vendorReferenceCount,
    bootstrapOwned: bootstrapBasketIds.has(basketId)
  };
}

function requireNoVendorBasketReferences(count: number): void {
  if (count > 0) throw new ApiError(409, "VENDOR_BASKET_REFERENCED", "This classification is referenced by retained vendors and cannot be deleted.", { vendorReferenceCount: String(count) });
}

function basketReferenceCount(payload: unknown, basketId: string): number {
  const row = payload && typeof payload === "object" && !Array.isArray(payload)
    ? payload as Row
    : {};
  return [row.exclusions, row.dependencies, row.budgetAlterations]
    .flatMap((value) => Array.isArray(value) ? value : value == null ? [] : [value])
    .reduce((count, candidate) => {
      const relation = candidate && typeof candidate === "object" && !Array.isArray(candidate)
        ? candidate as Row
        : null;
      return count + (relation?.targetBasketId === basketId ? 1 : 0);
    }, 0);
}

function safeDependencyEpoch(
  value: unknown,
  label: "Basket" | "Mode" | "Priority" | "Surface" | "Tax" | "UOM" | "Vendor" = "Basket"
): number {
  if (value === undefined || value === null) return 0;
  if (!Number.isSafeInteger(value) || Number(value) < 0) {
    throw new Error(`Knowledge ${label} dependency epoch is corrupt.`);
  }
  return Number(value);
}

function validatePermanentDeleteBasketInput(
  input: AiEstimatorKnowledgePermanentDeleteBasketInput
): void {
  validateExpectedVersion(input.expectedVersion);
  if (
    typeof input.confirmationName !== "string" ||
    input.confirmationName.length < 1 ||
    input.confirmationName.length > AI_ESTIMATOR_KNOWLEDGE_MAX_SHORT_TEXT
  ) {
    throw new ApiError(400, "VALIDATION_ERROR", "Basket confirmation name is invalid.", {
      confirmationName: "Enter the exact current Basket name."
    });
  }
  if (
    typeof input.reason !== "string" ||
    input.reason.trim().length < 1 ||
    input.reason.length > 1_000
  ) {
    throw new ApiError(400, "VALIDATION_ERROR", "Permanent deletion reason is invalid.", {
      reason: "Enter a non-empty reason of at most 1000 characters."
    });
  }
}

function requireMasterModel(masterType: AiEstimatorKnowledgeMasterType): Model<any> {
  const model = masterModels[masterType];
  if (!model) throw new ApiError(400, "INVALID_MASTER_TYPE", "Knowledge master type is invalid.");
  return model;
}

async function withMongoTransaction<T>(startSession: TransactionStarter, operation: (session: ClientSession) => Promise<T>): Promise<T> {
  const session = await startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => { result = await operation(session); });
    return result;
  } finally {
    await session.endSession().catch(() => undefined);
  }
}

async function mapMongoConflict<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (isDuplicateKeyError(error)) throw new ApiError(409, "DUPLICATE_IDENTITY", "A non-archived knowledge resource already uses that identity.");
    throw error;
  }
}

function isDuplicateKeyError(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "code" in error && (error as { code?: unknown }).code === 11000);
}

function listFilter(filters: AiEstimatorKnowledgeListFilters, searchFields: readonly string[]): Record<string, unknown> {
  const query: Record<string, unknown> = filters.status
    ? { status: filters.status }
    : filters.includeArchived
      ? {}
      : { status: { $ne: "archived" } };
  if (filters.search !== undefined) {
    const search = normalizeKnowledgeIdentity(filters.search);
    if (search.length > 0) query.$or = searchFields.map((field) => ({ [field]: { $regex: escapeRegex(search) } }));
  }
  return query;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

function validatePagination(pagination: PaginationInput): void {
  if (!Number.isSafeInteger(pagination.limit) || pagination.limit < 1 || pagination.limit > 100 || !Number.isSafeInteger(pagination.offset) || pagination.offset < 0) {
    throw new ApiError(400, "VALIDATION_ERROR", "Pagination is invalid.");
  }
}

async function procurementVendorDirectoryOverview(): Promise<ProcurementVendorDirectoryOverview> {
  // Tiles describe the whole non-archived directory, independently of list filters and pagination.
  const vendors = await AiEstimatorKnowledgeVendorModel.find({ status: { $ne: "archived" } })
    .select({ _id: 1, status: 1, procurementProfile: 1, msmeCertificate: 1, kpiRubricGeneration: 1 }).lean().exec() as Row[];
  const activations = await vendorActivations(vendors);
  const kpis = await vendorKpiDirectorySummaries(vendors);
  const scores = vendors.flatMap(vendor => {
    const summary = kpis.get(String(vendor._id));
    return summary?.status === "rated" && summary.officialScoreBps != null ? [summary.officialScoreBps] : [];
  });
  return {
    totalVendors: vendors.length,
    activeVendors: vendors.filter(vendor => activations.get(String(vendor._id))?.effectiveStatus === "active").length,
    underReviewVendors: vendors.filter(vendor => activations.get(String(vendor._id))?.effectiveStatus === "under_review").length,
    ratedVendors: scores.length,
    averageKpiScoreBps: scores.length ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length) : null
  };
}

function validateListFilters(filters: AiEstimatorKnowledgeListFilters): void {
  if (filters.vendorType !== undefined && !["execution", "supplier"].includes(filters.vendorType)) throw new ApiError(400, "VALIDATION_ERROR", "Vendor Type filter is invalid.");
  for (const field of ["mainBasketId", "subBasketId"] as const) if (filters[field] !== undefined && (typeof filters[field] !== "string" || !filters[field]!.trim() || filters[field]!.length > 128)) throw new ApiError(400, "VALIDATION_ERROR", "Basket filter is invalid.");
  if (filters.search !== undefined && (typeof filters.search !== "string" || filters.search.length > AI_ESTIMATOR_KNOWLEDGE_MAX_SHORT_TEXT)) {
    throw new ApiError(400, "VALIDATION_ERROR", "Search filter is invalid.");
  }
  if (filters.status !== undefined && !["active", "inactive", "archived"].includes(filters.status)) {
    throw new ApiError(400, "VALIDATION_ERROR", "Status filter is invalid.");
  }
  if (filters.effectiveStatus !== undefined && !["active", "under_review", "inactive", "archived"].includes(filters.effectiveStatus)) {
    throw new ApiError(400, "VALIDATION_ERROR", "Effective Status filter is invalid.");
  }
}

function validateBasketCreate(input: AiEstimatorKnowledgeCreateBasketInput): void {
  validateName(input.name, "name");
  validateDescription(input.description);
  validateDisplayOrder(input.displayOrder);
  validateMutableStatus(input.status);
}

function validateUpdateInput(input: AiEstimatorKnowledgeUpdateBasketInput): void {
  validateExpectedVersion(input.expectedVersion);
  if (input.name !== undefined) validateName(input.name, "name");
  validateDescription(input.description);
  validateDisplayOrder(input.displayOrder);
  validateMutableStatus(input.status);
}

function validateMasterCreate(masterType: AiEstimatorKnowledgeMasterType, input: AiEstimatorKnowledgeAnyCreateMasterInput): void {
  if (input.code !== undefined) validateName(input.code, "code", 64);
  else if (masterType !== "surfaces" && masterType !== "vendors" && masterType !== "uoms") {
    throw new ApiError(400, "VALIDATION_ERROR", "code is invalid.", {
      code: "Required bounded text."
    });
  }
  validateName(input.name, "name");
  validateDescription(input.description);
  validateDisplayOrder(input.displayOrder);
  validateMutableStatus(input.status);
  validateMasterSpecificInput(masterType, input, true);
}

function validateMasterUpdate(masterType: AiEstimatorKnowledgeMasterType, input: AiEstimatorKnowledgeAnyUpdateMasterInput): void {
  validateExpectedVersion(input.expectedVersion);
  if (input.code !== undefined) validateName(input.code, "code", 64);
  if (input.name !== undefined) validateName(input.name, "name");
  validateDescription(input.description);
  validateDisplayOrder(input.displayOrder);
  validateMutableStatus(input.status);
  validateMasterSpecificInput(masterType, input, false);
}

function validateMasterSpecificInput(
  masterType: AiEstimatorKnowledgeMasterType,
  input: AiEstimatorKnowledgeAnyCreateMasterInput | AiEstimatorKnowledgeAnyUpdateMasterInput,
  creating: boolean
): void {
  if (input.procurementProfile !== undefined && masterType !== "vendors") throw new ApiError(400, "VALIDATION_ERROR", "procurementProfile is valid only for vendors.");
  if (input.msmeCertificateUploadId !== undefined && (masterType !== "vendors" || input.procurementProfile === undefined || typeof input.msmeCertificateUploadId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/u.test(input.msmeCertificateUploadId) || input.idempotencyKey === undefined)) throw new ApiError(400, "VALIDATION_ERROR", "A certificate upload requires a vendor profile and stable save identity.", { msmeCertificate: "Upload a certificate and retry the vendor save." });
  if (input.idempotencyKey !== undefined && (masterType !== "vendors" || typeof input.idempotencyKey !== "string" || !/^[A-Za-z0-9_-]{8,200}$/u.test(input.idempotencyKey))) throw new ApiError(400, "VALIDATION_ERROR", "Use a stable vendor save identity.", { idempotencyKey: "Use 8 to 200 letters, digits, underscores, or hyphens." });
  if (input.confirmPhysicalAddressVerification !== undefined && (masterType !== "vendors" || input.procurementProfile === undefined || typeof input.confirmPhysicalAddressVerification !== "boolean")) throw new ApiError(400, "VALIDATION_ERROR", "Verification confirmation requires a vendor profile.");
  validateKnowledgeMasterScale(masterType, input.decimalScale, creating);
  const metadata = materialUnitMetadata(input);
  if (masterType !== "uoms" && Object.keys(metadata).length) throw new ApiError(400, "VALIDATION_ERROR", "Unit metadata is valid only for units.");
  if (masterType === "uoms" && creating) assertMaterialUnitConversion(metadata);
  if (masterType !== "taxes" && input.taxVersion !== undefined) {
    throw new ApiError(400, "VALIDATION_ERROR", "taxVersion is valid only for Tax.", { taxVersion: "Field is not applicable." });
  }
  if (input.taxVersion) {
    validateTaxVersionInput(input.taxVersion);
    const rolloverFromVersionId = "rolloverFromVersionId" in input.taxVersion
      ? input.taxVersion.rolloverFromVersionId
      : undefined;
    if (creating && rolloverFromVersionId !== undefined) {
      throw new ApiError(400, "VALIDATION_ERROR", "Tax rollover is valid only when updating a Tax master.", {
        rolloverFromVersionId: "Field is not applicable during creation."
      });
    }
    if (rolloverFromVersionId !== undefined) {
      validateStableServiceId(rolloverFromVersionId, "rolloverFromVersionId");
      if ((input.taxVersion.status ?? "active") !== "active") {
        throw new ApiError(400, "VALIDATION_ERROR", "A Tax rollover successor must be active.", {
          status: "Use active for a rollover successor."
        });
      }
    }
  }
}

function materialUnitMetadata(input: AiEstimatorKnowledgeAnyCreateMasterInput | AiEstimatorKnowledgeAnyUpdateMasterInput) {
  const parsed = materialUnitMetadataSchema.safeParse(Object.fromEntries(
    (["purposes", "dimension", "baseFactor"] as const).flatMap(key => input[key] === undefined ? [] : [[key, input[key]]])
  ));
  if (!parsed.success) {
    throw new ApiError(400, "VALIDATION_ERROR", "Enter valid unit settings.",
      Object.fromEntries(parsed.error.issues.map(issue => [issue.path.join("."), issue.message])));
  }
  return parsed.data;
}

function assertMaterialUnitConversion(value: { dimension?: unknown; baseFactor?: unknown }) {
  if (value.baseFactor !== undefined && value.dimension === undefined) {
    throw new ApiError(400, "VALIDATION_ERROR", "Choose a unit dimension before entering a conversion factor.",
      { dimension: "Enter the unit dimension." });
  }
}

function validateStableServiceId(value: unknown, field: string): void {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > 240) {
    throw new ApiError(400, "VALIDATION_ERROR", `${field} must be a bounded stable ID.`, {
      [field]: "Invalid stable ID."
    });
  }
}

function validateTaxVersionInput(input: AiEstimatorKnowledgeTaxVersionInput): void {
  if (!Number.isSafeInteger(input.rateBps) || input.rateBps < 0 || input.rateBps > AI_ESTIMATOR_KNOWLEDGE_BASIS_POINTS * 10) {
    throw new ApiError(400, "VALIDATION_ERROR", "Tax rate is invalid.", { rateBps: "Use bounded integer basis points." });
  }
  validateName(input.applicability, "applicability");
  if (!AI_ESTIMATOR_KNOWLEDGE_TAX_TREATMENTS.includes(input.treatment)) {
    throw new ApiError(400, "VALIDATION_ERROR", "Tax treatment is invalid.", { treatment: "Unsupported tax treatment." });
  }
  if (input.status !== undefined && !AI_ESTIMATOR_KNOWLEDGE_VERSION_STATUSES.includes(input.status)) {
    throw new ApiError(400, "VALIDATION_ERROR", "Tax version status is invalid.", { status: "Unsupported version status." });
  }
  const window = { id: "candidate", effectiveFrom: parseDate(input.effectiveFrom, "effectiveFrom"), effectiveTo: input.effectiveTo == null ? null : parseDate(input.effectiveTo, "effectiveTo") };
  if (validateEffectiveWindow(window).length > 0) throw new ApiError(400, "VALIDATION_ERROR", "Tax effective window is invalid.", { effectiveTo: "Must be later than effectiveFrom." });
}

function validateArchiveInput(input: AiEstimatorKnowledgeArchiveInput): void {
  validateExpectedVersion(input.expectedVersion);
  if (input.reason !== undefined && input.reason !== null && (input.reason.trim().length === 0 || input.reason.length > 500)) throw new ApiError(400, "VALIDATION_ERROR", "Archive reason is invalid.");
}

function validateExpectedVersion(value: number): void {
  if (!Number.isSafeInteger(value) || value < 1) throw new ApiError(400, "VALIDATION_ERROR", "expectedVersion must be a positive integer.");
}

function validateMutableStatus(value: MutableMasterStatus | undefined): void {
  if (value !== undefined && value !== "active" && value !== "inactive") {
    throw new ApiError(400, "VALIDATION_ERROR", "Knowledge status is invalid.", { status: "Use active or inactive." });
  }
}


function validateDisplayOrder(value: number | undefined): void {
  if (value !== undefined && (!Number.isSafeInteger(value) || value < 0)) throw new ApiError(400, "VALIDATION_ERROR", "displayOrder must be a nonnegative integer.");
}

function parseDate(value: string, field: string): Date {
  const date = typeof value === "string" ? new Date(value) : new Date(Number.NaN);
  if (!/^\d{4}-\d{2}-\d{2}T/u.test(value) || Number.isNaN(date.getTime())) throw new ApiError(400, "VALIDATION_ERROR", `${field} must be an ISO date-time.`);
  return date;
}

async function ensureBasketIdentityAvailable(normalized: string, excludeId: string | null, session: ClientSession): Promise<void> {
  const query: Record<string, unknown> = { nameNormalized: normalized, status: { $ne: "archived" } };
  if (excludeId) query._id = { $ne: excludeId };
  if (await AiEstimatorKnowledgeBasketModel.exists(query).session(session)) duplicateIdentity();
}

async function ensureMasterIdentityAvailable(model: Model<any>, codeNormalized: string, nameNormalized: string, excludeId: string | null, session: ClientSession): Promise<void> {
  const query: Record<string, unknown> = { status: { $ne: "archived" }, $or: [{ codeNormalized }, { nameNormalized }] };
  if (excludeId) query._id = { $ne: excludeId };
  if (await model.exists(query).session(session)) duplicateIdentity();
}

async function uomHasAnyKnowledgeReference(
  uomId: string,
  session: ClientSession
): Promise<boolean> {
  const [sectionReference, priceReference, materialReference] = await Promise.all([
    AiEstimatorKnowledgeSectionModel.exists({
      $or: [
        { "payload.uomId": uomId },
        { "payload.productivity.uomId": uomId },
        { "payload.priceEntries.uomId": uomId },
        { "payload.slabRates.uomId": uomId }
      ]
    }).session(session),
    AiEstimatorKnowledgePriceVersionModel.exists({ uomId }).session(session),
    uomHasAnyMaterialReference(uomId, session)
  ]);
  return Boolean(sectionReference || priceReference || materialReference);
}

function uomHasAnyMaterialReference(uomId: string, session: ClientSession) {
  return AiEstimatorKnowledgeRevisionModel.exists({ $or: [
    { "material.details.materialUnitId": uomId }, { "material.details.packUnitId": uomId },
    { "materialItems.details.materialUnitId": uomId }, { "materialItems.details.packUnitId": uomId }
  ] }).session(session);
}

async function appendTaxVersion(
  taxRuleId: string,
  input: AiEstimatorKnowledgeTaxVersionInput,
  actorId: string,
  timestamp: Date,
  session: ClientSession,
  audit: Pick<AuditService, "appendInMongoTransaction">,
  createId: () => string
): Promise<{ id: string; versionNumber: number }> {
  if (isFixedGstRuleId(taxRuleId)) canonicalTaxPolicyImmutable();
  validateTaxVersionInput(input);
  const effectiveFrom = parseDate(input.effectiveFrom, "effectiveFrom");
  const effectiveTo = input.effectiveTo == null ? null : parseDate(input.effectiveTo, "effectiveTo");
  const status = input.status ?? "active";
  if (status === "active") {
    const active = await AiEstimatorKnowledgeTaxVersionModel.find({ taxRuleId, status: "active" }).session(session).lean().exec();
    const overlaps = findOverlappingEffectiveWindows([
      ...active.map((row) => ({ id: String(row._id), effectiveFrom: row.effectiveFrom, effectiveTo: row.effectiveTo ?? null })),
      { id: "candidate", effectiveFrom, effectiveTo }
    ]).some(([left, right]) => left === "candidate" || right === "candidate");
    if (overlaps) throw new ApiError(409, "EFFECTIVE_WINDOW_OVERLAP", "Tax effective windows cannot overlap.");
  }
  const latest = await AiEstimatorKnowledgeTaxVersionModel.findOne({ taxRuleId }).sort({ versionNumber: -1, _id: 1 }).session(session).lean().exec();
  const versionNumber = (latest?.versionNumber ?? 0) + 1;
  const id = `knowledge-tax-version-${createId()}`;
  await AiEstimatorKnowledgeTaxVersionModel.create([{
    _id: id,
    taxRuleId,
    versionNumber,
    rateBps: input.rateBps,
    treatment: input.treatment,
    applicability: input.applicability,
    effectiveFrom,
    effectiveTo,
    status,
    version: 1,
    createdById: actorId,
    updatedById: actorId,
    createdAt: timestamp,
    updatedAt: timestamp
  }], { session });
  await audit.appendInMongoTransaction({
    actorId,
    action: "ai_estimator_knowledge_tax_version_created",
    entityType: "ai_estimator_knowledge_tax_version",
    entityId: id,
    occurredAt: timestamp.toISOString(),
    newValues: { taxRuleId, versionNumber, rateBps: input.rateBps, treatment: input.treatment, status }
  }, session);
  return { id, versionNumber };
}

async function rolloverTaxVersion(
  taxRuleId: string,
  input: AiEstimatorKnowledgeTaxVersionUpdateInput,
  actorId: string,
  timestamp: Date,
  session: ClientSession,
  audit: Pick<AuditService, "appendInMongoTransaction">,
  createId: () => string
): Promise<void> {
  if (isFixedGstRuleId(taxRuleId) || isFixedGstVersionId(input.rolloverFromVersionId)) {
    canonicalTaxPolicyImmutable();
  }
  const rolloverFromVersionId = input.rolloverFromVersionId;
  if (!rolloverFromVersionId) {
    throw new ApiError(400, "VALIDATION_ERROR", "Tax rollover requires its predecessor version ID.");
  }
  const successorEffectiveFrom = parseDate(input.effectiveFrom, "effectiveFrom");
  const predecessor = await AiEstimatorKnowledgeTaxVersionModel.findOne({
    _id: rolloverFromVersionId,
    taxRuleId
  }).session(session).lean().exec();
  if (!predecessor) {
    throw new ApiError(404, "ROLLOVER_PREDECESSOR_NOT_FOUND", "The Tax rollover predecessor was not found.");
  }
  if (predecessor.status !== "active" || predecessor.effectiveTo !== null) {
    throw new ApiError(
      409,
      "ROLLOVER_PREDECESSOR_NOT_OPEN",
      "The Tax rollover predecessor must be active and open-ended."
    );
  }
  if (predecessor.effectiveFrom.getTime() >= successorEffectiveFrom.getTime()) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "Tax rollover effectiveFrom must be later than the predecessor start.",
      { effectiveFrom: "Must be later than the predecessor effectiveFrom." }
    );
  }
  const crossingPrice = await AiEstimatorKnowledgePriceVersionModel.exists({
    taxVersionId: rolloverFromVersionId,
    $or: [
      { effectiveTo: null },
      { effectiveTo: { $gt: successorEffectiveFrom } }
    ]
  }).session(session);
  if (crossingPrice) {
    throw new ApiError(
      409,
      "TAX_VERSION_PRICE_WINDOW_CONFLICT",
      "Tax rollover cannot close a version while a referencing Price version extends beyond the rollover date."
    );
  }

  const closed = await AiEstimatorKnowledgeTaxVersionModel.findOneAndUpdate(
    {
      _id: rolloverFromVersionId,
      taxRuleId,
      version: predecessor.version,
      status: "active",
      effectiveTo: null
    },
    {
      $set: {
        effectiveTo: successorEffectiveFrom,
        updatedById: actorId,
        updatedAt: timestamp
      },
      $inc: { version: 1 }
    },
    { returnDocument: "after", runValidators: true, session }
  ).lean().exec();
  if (!closed) {
    throw new ApiError(409, "ROLLOVER_CONFLICT", "The Tax rollover predecessor changed elsewhere.");
  }

  const successor = await appendTaxVersion(
    taxRuleId,
    input,
    actorId,
    timestamp,
    session,
    audit,
    createId
  );
  await audit.appendInMongoTransaction({
    actorId,
    action: "ai_estimator_knowledge_tax_version_rolled_over",
    entityType: "ai_estimator_knowledge_tax_version",
    entityId: rolloverFromVersionId,
    occurredAt: timestamp.toISOString(),
    oldValues: {
      taxRuleId,
      effectiveTo: null,
      version: predecessor.version
    },
    newValues: {
      taxRuleId,
      effectiveTo: successorEffectiveFrom.toISOString(),
      version: closed.version,
      successorTaxVersionId: successor.id,
      successorVersionNumber: successor.versionNumber
    }
  }, session);
}

async function requireNoMasterReferences(masterType: AiEstimatorKnowledgeMasterType, id: string, session: ClientSession): Promise<void> {
  const mainLines = await AiEstimatorKnowledgeMainLineModel.find({ status: { $ne: "archived" } }).select({ _id: 1 }).session(session).lean().exec();
  const revisions = await AiEstimatorKnowledgeRevisionModel.find({ mainLineId: { $in: mainLines.map((row) => row._id) }, status: { $in: ["draft", "active"] } }).select({ _id: 1 }).session(session).lean().exec();
  const revisionIds = revisions.map((row) => row._id);
  const sectionPaths: Record<AiEstimatorKnowledgeMasterType, string[]> = {
    uoms: ["payload.uomId", "payload.productivity.uomId", "payload.priceEntries.uomId", "payload.slabRates.uomId"],
    vendors: ["payload.priceEntries.vendorId"],
    taxes: ["payload.priceEntries.taxRuleId"],
    priorities: ["payload.priorityId", "payload.recommendations.priorityId"],
    surfaces: ["payload.surfaceIds"],
    modes: [
      "payload.modeIds",
      "payload.priceEntries.modeId",
      "payload.modeOverrides.modeId",
      "payload.modeConfigurations.modeId"
    ]
  };
  const paths = sectionPaths[masterType].flatMap(path => [path, ...ADDITIONAL_KNOWLEDGE_MODE_CONFIGURATION_SCOPES
    .map(tier => path.replace(/^payload\./u, `payload.tierConfigurations.${tier}.payload.`))]);
  if (revisionIds.length > 0 && await AiEstimatorKnowledgeSectionModel.exists({ revisionId: { $in: revisionIds }, $or: paths.map((path) => ({ [path]: id })) }).session(session)) {
    referenceConflict("Knowledge master has an active or Draft section reference.");
  }
  const priceField: Partial<Record<AiEstimatorKnowledgeMasterType, string>> = { uoms: "uomId", vendors: "vendorId", taxes: "taxRuleId", modes: "modeId" };
  const field = priceField[masterType];
  if (field && revisionIds.length > 0 && await AiEstimatorKnowledgePriceVersionModel.exists({ revisionId: { $in: revisionIds }, status: { $in: ["draft", "active"] }, [field]: id }).session(session)) {
    referenceConflict("Knowledge master has an active or Draft price reference.");
  }
}

function subBasketDto(row: Row): AiEstimatorKnowledgeSubBasketDto {
  const { status: _status, ...base } = basketDto(row);
  return { ...base, basketId: String(row.basketId) };
}

function basketDto(row: Row): AiEstimatorKnowledgeBasketDto {
  return {
    id: String(row._id),
    name: String(row.name),
    description: typeof row.description === "string" ? row.description : null,
    displayOrder: Number(row.displayOrder),
    status: row.status as KnowledgeMasterStatus,
    version: Number(row.version),
    createdById: String(row.createdById),
    updatedById: String(row.updatedById),
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt)
  };
}

function masterDto(
  masterType: AiEstimatorKnowledgeMasterType,
  row: Row,
  taxVersions?: readonly KnowledgeTaxVersion[]
): AiEstimatorKnowledgeMasterDto {
  const canonicalPriority = masterType === "priorities"
    ? canonicalPriorityForRow(row)
    : null;
  return {
    id: String(row._id),
    masterType,
    code: String(row.code),
    name: String(row.name),
    description: typeof row.description === "string" ? row.description : null,
    displayOrder: Number(row.displayOrder),
    status: row.status as KnowledgeMasterStatus,
    version: Number(row.version),
    ...(masterType === "uoms" ? {
      decimalScale: Number(row.decimalScale),
      ...(Array.isArray(row.purposes) ? { purposes: row.purposes as (typeof MATERIAL_UNIT_PURPOSES)[number][] } : {}),
      ...(typeof row.dimension === "string" ? { dimension: row.dimension } : {}),
      ...(typeof row.baseFactor === "string" ? { baseFactor: row.baseFactor } : {})
    } : {}),
    ...(canonicalPriority ? { semanticTier: canonicalPriority.semanticTier } : {}),
    ...(masterType === "taxes" ? { taxVersions: taxVersions ?? [] } : {}),
    createdById: String(row.createdById),
    updatedById: String(row.updatedById),
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt)
  };
}

function canonicalPriorityForRow(row: Row): CanonicalKnowledgePriority | null {
  const id = typeof row._id === "string" ? row._id : String(row._id);
  const byId = findCanonicalKnowledgePriorityById(id);
  const tier = isKnowledgePrioritySemanticTier(row.semanticTier)
    ? row.semanticTier
    : null;
  const canonical = byId ?? (tier ? findCanonicalKnowledgePriorityByTier(tier) : null);
  if (!canonical) return null;
  return row._id === canonical.id &&
    row.semanticTier === canonical.semanticTier &&
    row.code === canonical.code &&
    row.name === canonical.name &&
    row.displayOrder === canonical.displayOrder &&
    row.status === "active"
    ? canonical
    : null;
}

function canonicalPriorityIdentityForRow(row: Row): CanonicalKnowledgePriority | null {
  const id = typeof row._id === "string" ? row._id : String(row._id);
  const byId = findCanonicalKnowledgePriorityById(id);
  if (byId) return byId;
  return isKnowledgePrioritySemanticTier(row.semanticTier)
    ? findCanonicalKnowledgePriorityByTier(row.semanticTier)
    : null;
}

function assertCanonicalPriorityGenericUpdate(
  current: Row,
  input: AiEstimatorKnowledgeAnyUpdateMasterInput
): void {
  const canonical = canonicalPriorityIdentityForRow(current);
  if (!canonical) return;
  if (
    (input.code !== undefined && input.code !== current.code) ||
    (input.name !== undefined && input.name !== current.name) ||
    (input.displayOrder !== undefined && input.displayOrder !== current.displayOrder) ||
    (input.status !== undefined && input.status !== current.status)
  ) {
    canonicalPriorityImmutable();
  }
}

async function taxVersionsByRuleIds(
  taxRuleIds: readonly string[],
  session?: ClientSession
): Promise<Map<string, readonly KnowledgeTaxVersion[]>> {
  const result = new Map<string, KnowledgeTaxVersion[]>();
  for (const taxRuleId of taxRuleIds) result.set(taxRuleId, []);
  if (taxRuleIds.length === 0) return result;

  const query = AiEstimatorKnowledgeTaxVersionModel.find({
    taxRuleId: { $in: [...taxRuleIds] }
  }).sort({ taxRuleId: 1, versionNumber: 1, _id: 1 });
  if (session) query.session(session);
  const rows = await query.lean().exec();
  for (const row of rows) {
    const taxRuleId = String(row.taxRuleId);
    const versions = result.get(taxRuleId);
    if (!versions) continue;
    versions.push(taxVersionDto(row as unknown as Row));
  }
  return result;
}

function taxVersionDto(row: Row): KnowledgeTaxVersion {
  return {
    id: String(row._id),
    taxRuleId: String(row.taxRuleId),
    versionNumber: Number(row.versionNumber),
    rateBps: Number(row.rateBps),
    treatment: row.treatment as KnowledgeTaxTreatment,
    applicability: String(row.applicability),
    effectiveFrom: iso(row.effectiveFrom),
    effectiveTo: row.effectiveTo == null ? null : iso(row.effectiveTo),
    status: row.status as KnowledgeVersionStatus,
    version: Number(row.version),
    createdById: String(row.createdById),
    updatedById: String(row.updatedById),
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt)
  };
}

function iso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string") return new Date(value).toISOString();
  throw new Error("Knowledge timestamp is missing.");
}

function auditState(row: Row): Record<string, unknown> {
  return { status: row.status, version: row.version, displayOrder: row.displayOrder };
}

function masterAuditState(
  row: Row,
  masterType: AiEstimatorKnowledgeMasterType
): Record<string, unknown> {
  if (masterType === "vendors") {
    const profile = storedProcurementVendorProfile(row.procurementProfile);
    return { ...auditState(row), profileComplete: procurementVendorProfileComplete(profile, row.msmeCertificate), msmeCertificateId: procurementVendorCertificateDescriptor(String(row._id), row.msmeCertificate)?.id ?? null, currentAddressVerifiedPhysically: profile?.currentAddressVerifiedPhysically ?? null, physicalAddressVerifiedAt: profile?.physicalAddressVerifiedAt ?? null, physicalAddressVerifiedById: profile?.physicalAddressVerifiedById ?? null, mainBasketIds: profile?.mainBasketIds ?? null, subBasketIds: profile?.subBasketIds ?? null, mainBasketId: profile?.mainBasketId ?? null, subBasketId: profile?.subBasketId ?? null };
  }
  if (masterType !== "surfaces") return auditState(row);
  return {
    name: row.name,
    description: typeof row.description === "string" ? row.description : null,
    status: row.status,
    displayOrder: row.displayOrder,
    version: row.version
  };
}

function requireCurrent(row: Row | null, expectedVersion: number): asserts row is Row {
  if (!row) notFound();
  if (row.version !== expectedVersion) versionConflict();
}

function singular(masterType: AiEstimatorKnowledgeMasterType): string {
  return masterType === "taxes" ? "tax" : masterType.slice(0, -1);
}

function notFound(): never { throw new ApiError(404, "NOT_FOUND", "The requested knowledge resource was not found."); }
function archived(): never { throw new ApiError(409, "RESOURCE_ARCHIVED", "Archived knowledge resources are immutable."); }
function versionConflict(): never { throw new ApiError(409, "VERSION_CONFLICT", "The knowledge resource changed elsewhere."); }
function duplicateIdentity(): never { throw new ApiError(409, "DUPLICATE_IDENTITY", "A non-archived knowledge resource already uses that identity."); }
function subBasketFrozen(): never {
  throw new ApiError(409, "SUB_BASKET_FROZEN", "This Sub Basket is frozen because one or more items are no longer Draft.");
}
function subBasketParentMismatch(): never {
  throw new ApiError(409, "SUB_BASKET_PARENT_MISMATCH", "The Sub Basket no longer belongs to the selected Main Basket.");
}
function referenceConflict(message: string): never { throw new ApiError(409, "ACTIVE_REFERENCE_CONFLICT", message); }
function canonicalPriorityImmutable(): never { throw new ApiError(409, "CANONICAL_PRIORITY_IMMUTABLE", "Canonical Priority identity and availability are system managed."); }
function canonicalTaxPolicyImmutable(): never { throw new ApiError(409, "CANONICAL_TAX_POLICY_IMMUTABLE", "The fixed GST policy is system managed and cannot be changed through generic Tax operations."); }

async function requireNoInHouseComponentReferences(target: { basketId: string; subBasketId?: string }, excludedMainLineIds: readonly string[], session: ClientSession): Promise<void> {
  const referenced = await AiEstimatorKnowledgeSectionModel.exists({
    sectionKey: "advanced", mainLineId: { $nin: excludedMainLineIds },
    $or: ["payload.inHouseComponents", ...ADDITIONAL_KNOWLEDGE_MODE_CONFIGURATION_SCOPES
      .map(tier => `payload.tierConfigurations.${tier}.payload.inHouseComponents`)]
      .map(path => ({ [path]: { $elemMatch: target } }))
  }).session(session);
  if (referenced) throw new ApiError(409, "IN_HOUSE_COMPONENT_REFERENCE_EXISTS", "This Main Basket or Sub Basket is referenced by an In-house component and cannot be deleted.");
}
