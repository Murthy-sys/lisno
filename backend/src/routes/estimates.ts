import { claudeReviewCommand } from "./estimate-claude.js";
import { validateClaudeReview } from "../services/estimate-claude-jobs.js";
import { estimateDraftEligibility } from "../services/estimate-draft-eligibility.service.js";
import { readEstimateDraftContext } from "../services/estimate-brief.service.js";
import { projectProposalPdf } from "../services/estimate-proposal-visibility.js";
import { assertEstimateItemReviewsReady, reconcileEstimateItemReviews } from "../services/estimate-item-reviews.service.js";
import { mergeMeasuredRooms, quantityBasisSchema, quantityFields, assertMeasurementQuantities } from "../domain/estimate-quantities.js";
import { validateQuantityLinks } from "../services/estimate-quantity-links.js";
import { directDraftIntake } from "../domain/sales-evidence.js";
import { readProjectMaterialDemand } from "../services/project-material-demand.service.js";
import { quotationSnapshotDigest } from "../services/quotation-digest.js";
import { currentFurnitureVisitQuote } from "../services/furniture-visit-quotation.service.js";
import { projectFurnitureVisitFee } from "../domain/furniture-visit-fee.js";
import { isFurnitureVisitFeeLine } from "../contracts/furniture-visit-fee.js";
import { assertSalesEstimateRevisionScope, currentSalesEstimateRevisionRequest, requireSalesEstimateRevisionRequest, salesEstimateRevisionBaseline, salesEstimateRevisionDesignerAllowed } from "../services/sales-estimate-revision.service.js";
import { assertNoDirectApprovedEstimateChanges, assertPrivateDesignerAdditionScope, assertWorkingEstimateReadyForRevision, decideExistingEstimateRevision, estimateExistingRevisionBaseline, estimateExistingRevisionInventory, estimateExistingRevisionView,
  isUnapprovedAdditionBasket, listExistingEstimateRevisionApprovals, stageExistingEstimateRevision, unapprovedConfiguredAdditions } from "../services/estimate-existing-item-revision.service.js";
import { checkPrivateDesignerDraftRelease, discardPrivateDesignerDraft, findPrivateDesignerDraftSource, readPrivateDesignerDraft,
  recordPrivateDesignerDraftRelease, savePrivateDesignerDraft } from "../services/private-designer-estimate-draft.service.js";
import { designerDraftRecoveryRequired, hasUnreleasedDesignerDraft, readSharedEstimateWithoutDesignerDraft } from "../services/estimate-designer-draft-visibility.js";
import { isCustomCostLine } from "../domain/estimate-custom-costing.js";
import { invalidRevisionCustomPrice, priceRevisionCustomConversion } from "../services/estimate-revision-custom-pricing.service.js";
import { assertEstimateCustomCostingReady, normalizeCustomCostLine, customCostEstimateTotals } from "../services/estimate-custom-costing-pricing.js";
import { buildEstimatePmcPayments, estimatePmcPaymentsAreValid } from "../domain/estimate-pmc-payment-split.js";
import { readSavedQuotationPdf } from "../services/quotation-draft-pdf.service.js";
import { calculateEstimatePmcPayable } from "../domain/estimate-pmc-payable.js";
import { draftRoomsSchema, restorePlanFurniture, splitPlanFurniture } from "../domain/plan-furniture.js";
import { isMainLineApplicableToRoom } from "../domain/estimate-room-options.js";
import { presentEstimateInHouseResponse } from "../services/estimate-in-house-presentation.js";
import { toEstimateAggregatePricing } from "../domain/estimate-aggregate-pricing.js";
import { compareLeadEstimateTiers, estimateTierComparisonSchema, renderEstimateTierComparisonPdf } from "../services/estimate-tier-comparison.service.js";
import { calculateEstimateTotal } from "../domain/estimate-total-rounding.js";
import { unchangedSavedEstimatePrice } from "../domain/estimate-price-ownership.js";
import { selectedInHouseBaseRate } from "../domain/ai-estimator-knowledge-in-house-components.js";
import { ESTIMATE_COMPONENT_PRICING_BASIS, estimateComponentLineAmountIsValid, readEstimateComponentPricing, type EstimateComponentPricing, type EstimateComponentPricingLine, type EstimateInHousePreviewResult } from "../domain/estimate-component-pricing.js";
import { estimateInHousePreviewSchema, resolveEstimateComponentPricing, resolveEstimateInHouseSelection, currentEstimateComponentPricingMatches } from "../services/estimate-component-pricing.service.js";
import { ESTIMATE_DIMENSION_INPUT_UNITS, ESTIMATE_DIMENSION_QUANTITY_UNITS, calculateDimensionQuantity, canonicalEstimateDimensions, estimateDimensionRulesEqual, estimateLineDimensionsValid, readEstimateDimensionRule } from "../domain/estimate-dimensions.js";
import { KNOWLEDGE_MODE_TIERS, isKnowledgeModeTier, type KnowledgeModeTier } from "../domain/ai-estimator-knowledge-mode-tiers.js";
import { fenceEstimateInHouseComponentReferences } from "../services/estimator-catalogue.service.js";
import { normalizeDesignRules, designRulesDigest, designRuleEstimateNotes } from "../domain/main-line-design-rules.js";
import { ProjectModel } from "../models/Project.js";
import { EstimateClientReviewRoundModel } from "../models/EstimateClientReviewRound.js";
import { comparePublishedEstimateSnapshots } from "../services/estimate-client-presentation.js";
import { effectiveCommercialStatus, estimateCommercialStatusFilter, estimateCommercialStatusFields, estimateWorkingCopyEditable, isCollaborativeEstimate, newEstimationLifecycle, newQuotationLifecycle, type EstimationLifecycle } from "../domain/estimation-lifecycle.js";
import { assertEstimateEditable, assertEstimatePricingModeChanges, canChangeEstimatePricingMode, canStaffEditEstimate, fenceCollaborativeEstimate, estimatePhysicalScopeChanged, estimateQuotationContentChanged, requireEstimateClientMembership, requireEstimateStaffActor } from "../services/estimate-collaboration-policy.service.js";
import { createMongoRepository } from "../repositories/mongo.js";
import { ensureQuotationDesignTask } from "../services/project-workflow.service.js";
import { readProjectNumber, projectNumberStateConflict } from "../domain/project-number.js";
import { PROPOSAL_WORK_CATEGORIES, currentProposalScope, type ProposalScopeConfirmation } from "../domain/estimate-proposal-scope.js";
import { createEstimateProposal, type EstimateProposalMetadata } from "../domain/estimate-proposal.js";
import { assignProjectNumber, ProjectNumberInitializationConflict } from "../services/project-number.service.js";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import mongoose from "mongoose";
import { Router } from "express";
import { z } from "zod";

import { normalizeEmail } from "../domain/email.js";
import { ESTIMATE_PRICING_MODES, ESTIMATE_RATE_SOURCES, currentEstimateLineRateMatches, estimateConfigurationRateMatches,
  calculateEstimateSellingAmountPaise, estimatePricingMetadataIsValid, type EstimatePricingMode, type EstimateRateSource } from "../domain/estimate-mode-pricing.js";
import { ApiError } from "../middleware/errors.js";
import { authenticate } from "../middleware/auth.js";
import { requireOperation } from "../middleware/authorization.js";
import { validateBody } from "../middleware/validate.js";
import { EstimateModel } from "../models/Estimate.js";
import { AiEstimatorKnowledgeBasketModel } from "../models/AiEstimatorKnowledgeBasket.js";
import { AiEstimatorKnowledgeMainLineModel } from "../models/AiEstimatorKnowledgeMainLine.js";
import { AiEstimatorKnowledgeSubBasketModel } from "../models/AiEstimatorKnowledgeSubBasket.js";
import { AiEstimatorKnowledgeUomModel } from "../models/AiEstimatorKnowledgeUom.js";
import { LeadModel } from "../models/Lead.js";
import { UserModel } from "../models/User.js";
import { applicableRowsForEstimateSubmission, estimatorCatalogueTierPricing, resolveEstimatorCatalogueLines, type EstimatorCatalogueLine } from "../services/estimator-catalogue.service.js";
import type { AuditService } from "../services/audit.service.js";
import type { AuthService } from "../services/auth.service.js";
import type { EstimateDesignService } from "../services/estimate-design.service.js";
import type {
  EstimatePdfInput,
  EstimatePdfService
} from "../services/estimate-pdf.service.js";
import type { LeadService } from "../services/lead.service.js";
import type { EstimateClientReviewService } from "../services/estimate-client-review.service.js";
import type { EstimateDecisionService } from "../services/estimate-decision.service.js";
import type { EstimatePublicationService } from "../services/estimate-publication.service.js";
import { sendDownload } from "./estimate-client-responses.js";
import type { EstimateRevisionsService } from "../services/estimate-revisions.service.js";
import { estimateStaffReadFilter } from "../services/estimate-staff-read-scope.js";
import { quotationApprovalPublicFields, readDesignerRemovableLineIds, resolveCurrentQuotationApproval } from "../services/quotation-approval-state.service.js";

const stableIdSchema = z.string().trim().min(1).max(128);
const estimateClassificationSchema = z.enum(["standard", "special"]);
const selectedMainBasketClassificationSchema = z.object({
  mainBasketId: stableIdSchema,
  classification: estimateClassificationSchema
}).strict();
const legacyEstimateLineSchema = z.object({
  source: z.literal("legacy").optional(), id: stableIdSchema.optional(), catalogueId: stableIdSchema,
  roomName: z.string().trim().min(1), specification: z.string().trim().min(1),
  unit: z.string().trim().min(1), rate: z.number().finite().nonnegative(),
  quantity: z.number().finite().nonnegative(), included: z.boolean()
}).strict();
const configuredEstimateLineSchema = z.object({
  source: z.literal("configuration"), id: stableIdSchema.optional(),
  catalogueId: stableIdSchema, roomId: stableIdSchema, roomName: z.string().trim().min(1),
  mainBasketId: stableIdSchema, subBasketId: stableIdSchema.nullable(),
  itemType: z.enum(["main_line", "temporary"]).default("main_line"),
  classification: estimateClassificationSchema.optional(),
  customizationType: z.enum(["standard", "custom"]).optional(),
  customCostApproval: z.object({ decisionId: z.string().min(1), sourceFingerprint: z.string().regex(/^[a-f0-9]{64}$/u) }).strict().optional(),
  pricingMode: z.enum(ESTIMATE_PRICING_MODES).optional(),
  modeTier: z.enum(KNOWLEDGE_MODE_TIERS).optional(),
  rateSource: z.enum(ESTIMATE_RATE_SOURCES).optional(),
  pricingBasis: z.literal(ESTIMATE_COMPONENT_PRICING_BASIS).optional(),
  componentPricingFingerprint: z.string().regex(/^[a-f0-9]{64}$/u).optional(),
  selectedInHouseComponentIds: z.array(stableIdSchema).max(50).refine((ids) => new Set(ids).size === ids.length, "Select each component once.").optional(),
  mainLineId: stableIdSchema, revisionId: stableIdSchema, uomId: stableIdSchema,
  recommendationSourceMainLineIds: z.array(stableIdSchema).optional(),
  quantityBasis: quantityBasisSchema.optional(),
  quantityParentId: stableIdSchema.optional(),
  itemVersion: z.number().int().positive().safe().optional(),
  revisionVersion: z.number().int().positive().safe().optional(),
  dimensions: z.object({ length: z.string().max(32), width: z.string().max(32), height: z.string().max(32) }).strict().optional(),
  expectedDimensionRule: z.object({ formula: z.literal("length_width"), inputUnit: z.enum(ESTIMATE_DIMENSION_INPUT_UNITS),
    quantityUnit: z.enum(ESTIMATE_DIMENSION_QUANTITY_UNITS), uomId: stableIdSchema, decimalScale: z.number().int().min(0).max(3)
  }).strict().refine(value => readEstimateDimensionRule(value) !== null).optional(),
  quantity: z.number().finite().nonnegative(), included: z.boolean(),
  ratePaise: z.number().int().nonnegative().safe().nullable()
}).strict().superRefine((line, context) => {
  if (line.itemType === "temporary" && line.customizationType !== undefined) context.addIssue({
    code: z.ZodIssueCode.custom, path: ["customizationType"], message: "Only Main Lines have a Standard or Custom label."
  });
  if (line.rateSource === "configuration" && line.pricingMode === undefined) context.addIssue({
    code: z.ZodIssueCode.custom, path: ["pricingMode"], message: "Configuration pricing requires a pricing mode."
  });
  if (line.classification === "standard" && line.pricingMode !== undefined && line.pricingMode !== "sub_vendor") {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["pricingMode"], message: "Standard items use Sub-Vendor pricing." });
  }
  if (line.catalogueId !== line.mainLineId) context.addIssue({
    code: z.ZodIssueCode.custom, path: ["catalogueId"], message: "Catalogue identity must match the Main Line."
  });
  if (line.itemType === "main_line" && line.subBasketId === null) context.addIssue({
    code: z.ZodIssueCode.custom, path: ["subBasketId"], message: "A Main Line requires a Sub Basket."
  });
  if (line.recommendationSourceMainLineIds !== undefined &&
    new Set(line.recommendationSourceMainLineIds).size !== line.recommendationSourceMainLineIds.length) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["recommendationSourceMainLineIds"],
      message: "Select each recommendation source only once." });
  }
});
const estimateLineSchema = z.union([configuredEstimateLineSchema, legacyEstimateLineSchema]);
const quotationRevisionReasonSchema = z.string().trim().min(1).max(2000).optional();

function readQuotationRevisionReason(value: unknown, estimate: { estimation?: { workflowVersion?: number; phase?: string } }) {
  const reason = quotationRevisionReasonSchema.safeParse(value);
  if (!reason.success || reason.data !== undefined &&
    (estimate.estimation?.workflowVersion !== 3 || estimate.estimation.phase !== "post")) {
    throw new ApiError(400, "VALIDATION_ERROR", "Provide a reason of up to 2,000 characters for a revised quotation.");
  }
  return reason.data;
}

const designerDraftContextSchema = z.object({
  mode: z.enum(["add", "edit"]),
  reason: z.string().trim().min(1).max(2000),
  line: z.union([
    z.object({ roomId: stableIdSchema, mainLineId: stableIdSchema }).strict(),
    z.object({ lineId: stableIdSchema }).strict()
  ])
}).strict();
class EstimateRevisionPreview extends Error {
  constructor(readonly estimate: Record<string, unknown>) { super("Estimate revision preview completed."); }
}

const designerDraftVersion = z.number().int().positive().max(Number.MAX_SAFE_INTEGER - 1);
const designerDraftMode = z.enum(["add", "edit"]);
const designerDraftSubmissionSchema = z.object({
  id: stableIdSchema, expectedDraftVersion: designerDraftVersion, requestId: z.string().regex(/^[A-Za-z0-9_-]{8,120}$/u)
}).strict();
const proposedCustomUnitRatePaiseSchema = z.number().int().positive().safe().optional();
const designerAdditionProposalDigestSchema = z.string().regex(/^[a-f0-9]{64}$/u).optional();
const estimateInputSchema = z.object({
  propertyType: z.string().trim().min(1), rooms: z.array(z.record(z.unknown())),
  bedroomCount: z.number().int().min(1).max(50).nullable().optional(),
  scopes: z.array(z.string()), selectedMainBasketIds: z.array(stableIdSchema).optional(),
  selectedMainBasketClassifications: z.array(selectedMainBasketClassificationSchema).optional(),
  expectedVersion: z.number().int().positive().optional(),
  designerDraftContext: designerDraftContextSchema.optional(),
  lineItems: z.array(estimateLineSchema)
}).strict();
const estimateSchema = estimateInputSchema.extend({
  rooms: draftRoomsSchema,
  claudeReview: claudeReviewCommand.extend({ jobId: z.string().uuid() }).optional(),
  designerDraftSubmission: designerDraftSubmissionSchema.optional(),
  designerAdditionPreview: z.literal(true).optional(),
  designerAdditionProposalDigest: designerAdditionProposalDigestSchema,
  existingItemRevision: z.discriminatedUnion("action", [
    z.object({ action: z.literal("preview"), lineId: stableIdSchema, reason: z.string().trim().min(1).max(2000),
      proposedCustomUnitRatePaise: proposedCustomUnitRatePaiseSchema }).strict(),
    z.object({ action: z.literal("submit"), lineId: stableIdSchema, reason: z.string().trim().min(1).max(2000),
      proposedCustomUnitRatePaise: proposedCustomUnitRatePaiseSchema,
      proposalDigest: z.string().regex(/^[a-f0-9]{64}$/u) }).strict()
  ]).optional()
}).strict().superRefine(refineEstimateInput);
const privateDesignerDraftSchema = z.object({
  expectedDraftVersion: designerDraftVersion.nullable(), sourceVersion: designerDraftVersion,
  mode: designerDraftMode, reason: z.string().trim().min(1).max(2000),
  input: estimateInputSchema.superRefine(refineEstimateInput)
}).strict();

// Ignore room/opening order and cosmetic fields. Equal areas can have different measurements.
function reviewedRoomScope(rooms: readonly Record<string, unknown>[]) {
  return { count: rooms.length, rooms: new Map(rooms.map(room => {
    const openings = Array.isArray(room.openings) ? room.openings : [];
    return [room.id, {
      typeId: room.typeId ?? null, label: room.label ?? room.name ?? room.id,
      length: room.length ?? null, width: room.width ?? null, height: room.height ?? null,
      // A measured room's area is derived. Older drafts may have a rounded display value.
      sqft: room.length == null || room.width == null ? room.sqft ?? null : null,
      openings: new Map(openings.map(opening => [opening?.id, opening]))
    }];
  })) };
}

function refineEstimateInput(value: z.infer<typeof estimateInputSchema>, context: z.RefinementCtx) {
  const selected = value.selectedMainBasketIds ?? [];
  if (new Set(selected).size !== selected.length) context.addIssue({
    code: z.ZodIssueCode.custom, path: ["selectedMainBasketIds"], message: "Select each Main Basket only once."
  });
  const classifications = value.selectedMainBasketClassifications;
  if (classifications !== undefined) {
    const classifiedIds = classifications.map((entry) => entry.mainBasketId);
    if (new Set(classifiedIds).size !== classifiedIds.length) context.addIssue({
      code: z.ZodIssueCode.custom, path: ["selectedMainBasketClassifications"],
      message: "Classify each Main Basket only once."
    });
  }
  const suppliedLineIds = value.lineItems.flatMap((line) => line.id ? [line.id] : []);
  if (new Set(suppliedLineIds).size !== suppliedLineIds.length) context.addIssue({
    code: z.ZodIssueCode.custom, path: ["lineItems"], message: "Estimate line IDs must be unique."
  });
  const identities = new Set<string>();
  const configuredInput = value.lineItems.some((line) => line.source === "configuration");
  const roomIds = new Set<string>();
  const roomLabels = new Map<string, string>();
  if (configuredInput) value.rooms.forEach((room, index) => {
    const id = room.id;
    const label = room.label;
    if (typeof id !== "string" || !id.trim() || typeof label !== "string" || !label.trim()) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["rooms", index], message: "Configured estimate rooms need an ID and label." });
      return;
    }
    if (roomIds.has(id)) context.addIssue({
      code: z.ZodIssueCode.custom, path: ["rooms", index, "id"], message: "Room IDs must be unique."
    });
    roomIds.add(id);
    roomLabels.set(id, label);
  });
  for (const [index, line] of value.lineItems.entries()) {
    if (line.source !== "configuration") continue;
    if (!roomIds.has(line.roomId)) context.addIssue({
      code: z.ZodIssueCode.custom, path: ["lineItems", index, "roomId"], message: "Select an existing room for this Main Line."
    });
    if (roomLabels.has(line.roomId) && roomLabels.get(line.roomId) !== line.roomName) context.addIssue({
      code: z.ZodIssueCode.custom, path: ["lineItems", index, "roomName"], message: "The Main Line room name must match the selected room."
    });
    const identity = `${line.roomId}\u0000${line.mainLineId}`;
    if (identities.has(identity)) context.addIssue({
      code: z.ZodIssueCode.custom, path: ["lineItems", index], message: "A room cannot contain the same Main Line twice."
    });
    identities.add(identity);
  }
}
type EstimateLineInput = z.infer<typeof estimateLineSchema>;

function savedExistingRevisionNeighbors(lines: EstimateLineInput[], savedLines: Record<string, unknown>[], targetId: string) {
  const scopeChanged = () => new ApiError(409, "ESTIMATE_SALES_REVISION_SCOPE_CHANGED",
    "Only the selected approved item can change in this estimate revision.");
  const savedItems = savedLines.filter(line => !isFurnitureVisitFeeLine(line));
  const savedById = new Map(savedItems.map(line => [line.id, line]));
  if (savedById.size !== savedItems.length || savedById.get(targetId)?.included !== true) throw scopeChanged();
  const retained = new Map<string, Record<string, unknown>>();
  const suppliedIds = new Set<string>();
  for (const line of lines) {
    if (!line.id || suppliedIds.has(line.id)) throw scopeChanged();
    suppliedIds.add(line.id);
    if (line.id === targetId) {
      if (!line.included) throw scopeChanged();
      continue;
    }
    const saved = savedById.get(line.id);
    if (!saved || line.included !== saved.included || line.quantity !== saved.quantity) throw scopeChanged();
    if (line.source === "configuration") {
      const pricing = readEstimateComponentPricing(saved.componentPricing);
      // The visible DTO omits private governed component details. Supplied references must still match.
      const compared = { ...line, pricingBasis: line.pricingBasis ?? saved.pricingBasis,
        componentPricingFingerprint: line.componentPricingFingerprint ?? pricing?.inputFingerprint };
      if (!unchangedSavedEstimatePrice(compared, saved) ||
        (line.quantityBasis !== undefined && (line.quantityBasis !== saved.quantityBasis || line.quantityParentId !== saved.quantityParentId)) ||
        (line.customizationType ?? saved.customizationType ?? "standard") !== (saved.customizationType ?? "standard") ||
        !isDeepStrictEqual(canonicalEstimateDimensions(line.dimensions), canonicalEstimateDimensions(saved.dimensions)) ||
        (line.expectedDimensionRule && !estimateDimensionRulesEqual(line.expectedDimensionRule, saved.dimensionRule)) ||
        (line.customCostApproval && !isDeepStrictEqual(line.customCostApproval, saved.customCostApproval)) ||
        (line.recommendationSourceMainLineIds && !isDeepStrictEqual([...line.recommendationSourceMainLineIds].sort(),
          Array.isArray(saved.recommendationSourceMainLineIds) ? [...saved.recommendationSourceMainLineIds].sort() : []))) throw scopeChanged();
    } else if (!unchangedSavedEstimatePrice(line, saved)) throw scopeChanged();
    retained.set(line.id, saved);
  }
  if (!suppliedIds.has(targetId) || savedItems.some(line => line.included === true && !suppliedIds.has(String(line.id)))) throw scopeChanged();
  return retained;
}

function configuredLineKey(roomId: string, mainLineId: string): string {
  return `${roomId}\u0000${mainLineId}`;
}

function normalizeRecommendationOrigins(
  lines: EstimateLineInput[],
  previousConfigured: ReadonlyMap<string, Record<string, unknown>>,
  fixedLineIds?: ReadonlySet<string>
): EstimateLineInput[] {
  const configuredIndices = new Map<string, number>();
  const roomsByMainLine = new Map<string, Set<string>>();
  lines.forEach((line, index) => {
    if (line.source !== "configuration") return;
    configuredIndices.set(configuredLineKey(line.roomId, line.mainLineId), index);
    const rooms = roomsByMainLine.get(line.mainLineId) ?? new Set<string>();
    rooms.add(line.roomId);
    roomsByMainLine.set(line.mainLineId, rooms);
  });

  const entries: Array<{ line: EstimateLineInput; recommendationOnly: boolean }> = lines.map((line) => {
    if (line.source !== "configuration" || (line.id !== undefined && fixedLineIds?.has(line.id))) return { line, recommendationOnly: false };
    const prior = previousConfigured.get(configuredLineKey(line.roomId, line.mainLineId));
    const savedOrigins = prior?.recommendationSourceMainLineIds;
    let origins = line.recommendationSourceMainLineIds;
    if (origins !== undefined) {
      for (const sourceId of origins) {
        if (sourceId === line.mainLineId) {
          throw new ApiError(400, "ESTIMATE_RECOMMENDATION_SOURCE_INVALID",
            "A Main Line cannot recommend itself.");
        }
        const sourceIndex = configuredIndices.get(configuredLineKey(line.roomId, sourceId));
        const source = sourceIndex === undefined ? undefined : lines[sourceIndex];
        if (source?.source !== "configuration") {
          throw new ApiError(400,
            sourceIndex === undefined && roomsByMainLine.has(sourceId)
              ? "ESTIMATE_RECOMMENDATION_SOURCE_ROOM_INVALID"
              : "ESTIMATE_RECOMMENDATION_SOURCE_INVALID",
            "Choose a configured recommendation source in the same room.");
        }
      }
    } else if (Array.isArray(savedOrigins)) {
      // A legacy client may omit the field and remove an old source line entirely.
      origins = [...new Set(savedOrigins.filter((sourceId): sourceId is string => {
        if (typeof sourceId !== "string" || sourceId === line.mainLineId) return false;
        const sourceIndex = configuredIndices.get(configuredLineKey(line.roomId, sourceId));
        const source = sourceIndex === undefined ? undefined : lines[sourceIndex];
        return source?.source === "configuration";
      }))];
    }
    return {
      line: origins === undefined ? line : { ...line, recommendationSourceMainLineIds: origins },
      recommendationOnly: (origins?.length ?? 0) > 0 ||
        (line.recommendationSourceMainLineIds === undefined && Array.isArray(savedOrigins) && savedOrigins.length > 0)
    };
  });

  let changed: boolean;
  do {
    changed = false;
    for (const entry of entries) {
      if (entry.line.source !== "configuration" || !entry.recommendationOnly) continue;
      const line = entry.line;
      const currentOrigins = line.recommendationSourceMainLineIds ?? [];
      const includedOrigins = line.included ? currentOrigins.filter((sourceId) => {
        const sourceIndex = configuredIndices.get(configuredLineKey(line.roomId, sourceId));
        const source = sourceIndex === undefined ? undefined : entries[sourceIndex]?.line;
        return source?.source === "configuration" && source.included;
      }) : [];
      if (includedOrigins.length !== currentOrigins.length || line.included && includedOrigins.length === 0) {
        entry.line = {
          ...line,
          recommendationSourceMainLineIds: includedOrigins,
          included: line.included && includedOrigins.length > 0
        };
        changed = true;
      }
    }
  } while (changed);
  return entries.map((entry) => entry.line);
}

const variableBedroomPropertyTypes = new Set(["villa", "duplex", "penthouse"]);
const fixedBedroomPropertyTypes = new Set(["1bhk", "2bhk", "2.5bhk", "3bhk", "3.5bhk", "4bhk", "studio"]);

function resolveBedroomCount(
  propertyType: string,
  suppliedCount: number | null | undefined,
  previousPropertyType: string | undefined,
  previousCount: number | null | undefined
): number | null {
  const normalize = (value: string) => value.toLowerCase().replace(/\s+/gu, "");
  const nextType = normalize(propertyType);
  if (fixedBedroomPropertyTypes.has(nextType)) return null;
  if (suppliedCount !== undefined) return suppliedCount;
  if (variableBedroomPropertyTypes.has(nextType) && previousPropertyType !== undefined &&
    normalize(previousPropertyType) === nextType) return previousCount ?? null;
  return null;
}

const assignmentSchema = z.object({ designerId: z.string().trim().min(1) }).strict();
const decisionSchema = z.object({ decision: z.enum(["approve", "request_changes"]), note: z.string().trim().max(1000).default("") }).strict();
const clientDecisionSchema = decisionSchema.extend({
  reviewRoundId: z.string().trim().min(1),
  reviewRoundVersion: z.number().int().positive()
}).superRefine((value, context) => {
  if (value.decision === "request_changes" && !value.note) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["note"], message: "Explain the changes you need." });
  }
});

export function createEstimatesRouter(
  auth: AuthService,
  leads: LeadService,
  estimatePdf: EstimatePdfService,
  estimateDesigns: EstimateDesignService,
  audit: AuditService,
  publication: EstimatePublicationService,
  decisions: EstimateDecisionService,
  reviews: EstimateClientReviewService,
  revisions: EstimateRevisionsService,
  materialEngineEnabled = false
): Router {
  function assertLeadOpenForEstimate(lead: { stage?: string | null }) {
    if (lead.stage === "lost") throw new ApiError(409, "ESTIMATE_LEAD_LOST", "Reopen the Lost lead before changing its estimate.");
  }
  const router = Router(); const protectedRoute = authenticate(auth);
  router.get("/estimates/:estimateId/draft-eligibility", protectedRoute, requireOperation("GET /estimates/:estimateId/draft-eligibility"),
    async (req, res, next) => {
      try {
        const actor = req.authenticatedUser!;
        const { estimate } = await readEstimateDraftContext(actor, String(req.params.estimateId));
        res.set("Cache-Control", "private, no-store").json({ data: await estimateDraftEligibility(actor, estimate) });
      } catch (error) { next(error); }
    });
  const workingDays = z.number().int().min(1).max(1000).nullish();
  router.put("/estimates/:estimateId/proposal-scope", protectedRoute, requireOperation("PUT /estimates/:estimateId/proposal-scope"),
    validateBody(z.object({ expectedVersion: z.number().int().positive().safe(), confirmation: z.object({
      categories: z.array(z.enum(PROPOSAL_WORK_CATEGORIES)).min(1).max(PROPOSAL_WORK_CATEGORIES.length)
        .refine(values => new Set(values).size === values.length),
      scopeFingerprint: z.string().min(1).max(500000),
      designWorkingDays: workingDays, executionWorkingDays: workingDays
    }).strict() }).strict()), async (req, res, next) => {
      try {
        const actor = req.authenticatedUser!;
        const { confirmation, expectedVersion } = req.body as { confirmation: ProposalScopeConfirmation; expectedVersion: number };
        if (actor.role !== "estimator_sales") throw estimateNotFound();
        const data = await withMongoTransaction(async session => {
          const estimate = await EstimateModel.findOne({ _id: String(req.params.estimateId), ownerId: actor.id })
            .select("+designerDraftContext").session(session).lean();
          if (!estimate || hasUnreleasedDesignerDraft(estimate)) throw estimateNotFound();
          await requireEstimateStaffActor(actor.id, estimate, session, actor.role);
          const lead = await LeadModel.findOne({ _id: estimate.leadId, ownerId: actor.id, projectId: estimate.projectId ?? null }).session(session).lean();
          if (!lead) throw estimateNotFound();
          assertLeadOpenForEstimate(lead);
          assertEstimateEditable(estimate);
          const project = await fenceCollaborativeEstimate(estimate, session);
          if (project && (project.status === "completed" || project.assignedEstimatorId && project.assignedEstimatorId !== actor.id)) throw estimateNotFound();
          if (estimate.version !== expectedVersion || !currentProposalScope(estimate.lineItems, confirmation) ||
              !estimate.lineItems.some((line: { included: boolean; clientVisible?: boolean }) => line.included && line.clientVisible !== false))
            throw new ApiError(409, "ESTIMATE_VERSION_CONFLICT", "Refresh and review the current scope before confirming.");
          if (confirmation.designWorkingDays && !confirmation.categories.includes("design") ||
              confirmation.executionWorkingDays && !confirmation.categories.some(category => category !== "design"))
            throw new ApiError(400, "ESTIMATE_SCOPE_INVALID", "Only enter working days for selected phases.");
          const saved = await EstimateModel.updateOne({ _id: estimate._id, version: expectedVersion },
            { $set: { proposalScope: confirmation }, $inc: { version: 1 } }, { session, runValidators: true });
          if (!saved.matchedCount) throw new ApiError(409, "ESTIMATE_VERSION_CONFLICT", "Refresh the saved estimate.");
          await audit.appendInMongoTransaction({ actorId: actor.id, action: "estimate_proposal_scope_confirmed", entityType: "estimate",
            entityId: String(estimate._id), occurredAt: new Date().toISOString(), oldValues: { version: expectedVersion },
            newValues: { version: expectedVersion + 1, categories: confirmation.categories,
              designWorkingDays: confirmation.designWorkingDays ?? null, executionWorkingDays: confirmation.executionWorkingDays ?? null } }, session);
          return { confirmation, version: expectedVersion + 1 };
        });
        res.json({ data });
      } catch (error) { next(error); }
    });
  router.get("/estimates/:estimateId/revisions", protectedRoute, requireOperation("GET /estimates/:estimateId/revisions"), async (req, res, next) => {
    try { res.set("Cache-Control", "private, no-store").json({ data: await revisions.list(req.authenticatedUser!, String(req.params.estimateId), req.query) }); } catch (error) { next(error); }
  });
  router.get("/estimates/:estimateId/revisions/:revisionId", protectedRoute, requireOperation("GET /estimates/:estimateId/revisions/:revisionId"), async (req, res, next) => {
    try { res.set("Cache-Control", "private, no-store").json({ data: await revisions.detail(req.authenticatedUser!, String(req.params.estimateId), String(req.params.revisionId)) }); } catch (error) { next(error); }
  });
  router.get("/estimates/:estimateId/revisions/:revisionId/pdf", protectedRoute, requireOperation("GET /estimates/:estimateId/revisions/:revisionId/pdf"), async (req, res, next) => {
    try {
      const audience = req.query.audience;
      if (audience !== undefined && audience !== "client") throw new ApiError(400, "VALIDATION_ERROR", "Unknown revision PDF audience.");
      const download = await revisions.readPdf(req.authenticatedUser!, String(req.params.estimateId), String(req.params.revisionId), audience);
      res.set("Cache-Control", "private, no-store").set("X-Content-Type-Options", "nosniff");
      sendDownload(res, download);
    } catch (error) { next(error); }
  });
  const estimatorEstimate = async (
    actor: Parameters<EstimateClientReviewService["currentSummaryForEstimate"]>[0],
    value: Record<string, unknown> | null,
    knownLead?: { projectNumber?: unknown; projectId?: string | null; ownerId?: string | null; floorPlan?: { uploadedAt: string } | null } | null,
    includeDesignerRemovalEligibility = false
  ) => {
    const wasPrivate = value !== null && hasUnreleasedDesignerDraft(value);
    value = value ? await readSharedEstimateWithoutDesignerDraft(value) : null;
    let estimate = mapEstimate(value);
    if (estimate) {
      const source = knownLead === undefined ? await LeadModel.findById(estimate.leadId).select("projectNumber projectId ownerId").lean() : knownLead;
      const projectNumber = readProjectNumber(source?.projectNumber);
      // Historical estimates can retain a project ID while their unnumbered Lead
      // is unlinked. Reading them must not allocate a number or repair the link.
      const legacyUnlinkedLead = projectNumber === null && source?.projectId == null;
      if (source && (source.ownerId !== estimate.ownerId || !legacyUnlinkedLead && estimate.projectId != null && source.projectId !== estimate.projectId)) throw projectNumberStateConflict();
      estimate = { ...estimate, projectNumber };
    }
    if (!estimate || !["estimator_sales", "designer", "super_admin"].includes(actor.role)) return estimate;
    // Approval identity belongs to the saved commercial document. The staff DTO
    // below hydrates current Configuration names/UOMs for editing and must not
    // make an unchanged persisted quotation appear modified.
    const savedLifecycle = estimate.estimation as EstimationLifecycle | undefined;
    const quotationApproval = savedLifecycle?.workflowVersion === 3
      ? await resolveCurrentQuotationApproval(estimate)
      : null;
    const savedLines = Array.isArray(estimate.lineItems) ? estimate.lineItems as Record<string, unknown>[] : [];
    if (isEditableEstimateStatus(estimate.status) && Array.isArray(estimate.lineItems)) {
      const latest = await resolveEstimatorCatalogueLines(savedLines.filter((line) =>
        line.source === "configuration" && typeof line.mainLineId === "string")
        .map((line) => String(line.mainLineId)));
      const savedRooms: Array<{ id: string; typeId?: string }> = Array.isArray(estimate.rooms) ? estimate.rooms : [];
      const roomTypes = new Map(savedRooms.map(room => [room.id, room.typeId]));
      const lineItems = savedLines.map((line) => {
        if (line.source !== "configuration") return line;
        const source = latest.get(String(line.mainLineId));
        if (!source) return { ...line, configurationSourceUnavailable: true };
        if (!isMainLineApplicableToRoom(source.line.applicableRoomCategories, roomTypes.get(String(line.roomId)))) {
          return { ...line, roomMismatch: true };
        }
        const modeTier = line.modeTier ?? "signature";
        const currentPricing = estimatorCatalogueTierPricing(source.line, modeTier);
        const configurationTierUnavailable = !currentPricing || line.included === true && !isCustomCostLine(line) && (
          line.pricingMode === "pmc" && !calculateEstimatePmcPayable(currentPricing.pmcPricing, Number(line.quantity), source.line.uom.decimalScale) ||
          line.rateSource === "configuration" && (line.pricingMode === "sub_vendor" || line.pricingMode === "in_house" && currentPricing.inHouseComponents === undefined) &&
          calculateEstimateSellingAmountPaise(currentPricing.profitPricing?.[line.pricingMode], Number(line.quantity), source.line.uom.decimalScale) === null);
        const configurationDimensionsChanged = (line.dimensionsMandatory === true) !== source.line.dimensionsMandatory ||
          source.line.dimensionsMandatory && !estimateDimensionRulesEqual(line.dimensionRule, source.line.dimensionRule) ||
          line.included === true && !estimateLineDimensionsValid({ ...line, dimensionsMandatory: source.line.dimensionsMandatory,
            dimensionRule: source.line.dimensionRule, uomId: source.line.uom.id, uomDecimalScale: source.line.uom.decimalScale });
        const configurationUomChanged = line.uomId !== source.line.uom.id ||
          line.uomDecimalScale !== source.line.uom.decimalScale;
        return {
          ...line,
          ...currentConfiguredFields(source, modeTier as KnowledgeModeTier),
          ...(!source.line.dimensionsMandatory && line.dimensionRule ? { dimensionRule: line.dimensionRule } : {}),
          configurationSourceUnavailable: configurationTierUnavailable,
          configurationTierUnavailable,
          configurationDimensionsChanged,
          configurationUomChanged,
          ...(configurationUomChanged ? { previousUomName: String(line.uomName ?? line.unit ?? "") } : {})
        };
      });
      estimate = { ...estimate, lineItems,
        isIncomplete: estimate.isIncomplete === true || !estimatePmcPaymentsAreValid(estimate as any, { requirePmcSplit: true }) || lineItems.some((line) =>
          line.source === "configuration" &&
          (line.included === true && line.pricingMode === "pmc" && line.amountPaise != null && (line.pmcPaymentSplit as { version?: number } | undefined)?.version !== 2 ||
            line.roomMismatch === true && line.included === true || line.configurationSourceUnavailable === true || line.configurationUomChanged === true || line.configurationDimensionsChanged === true ||
            line.pricingBasis === ESTIMATE_COMPONENT_PRICING_BASIS && !estimateComponentLineAmountIsValid(line))) };
    }
    const [clientReview, clientFeedback] = await Promise.all([
      reviews.currentSummaryForEstimate(actor, String(estimate.id)),
      reviews.currentClientFeedbackForEstimate(actor, String(estimate.id), estimate)
    ]);
    let preApprovedReview = null;
    const lifecycle = estimate.estimation as EstimationLifecycle | undefined;
    if (isCollaborativeEstimate(estimate) && lifecycle?.preApproval) {
      const reference = lifecycle.preApproval;
      const pre = await EstimateClientReviewRoundModel.findOne({ _id: reference.reviewRoundId, estimateId: estimate.id,
        projectId: estimate.projectId, estimateVersion: reference.estimateVersion, status: "approved", decision: "approve" }).lean();
      if (pre) preApprovedReview = { reviewRoundId: String(pre._id), estimateVersion: Number(pre.estimateVersion), snapshot: pre.estimateSnapshot };
    }
    const project = lifecycle?.workflowVersion === 3 ? await ProjectModel.findById(estimate.projectId).select({ assignedEstimatorId: 1, primaryDesignerId: 1, estimationWorkflowVersion: 1 }).lean() : null;
    const canUnlockQuotation = !wasPrivate && lifecycle?.workflowVersion === 3 && !!lifecycle.editClosedAt && !!lifecycle.finalApproval &&
      (actor.role === "estimator_sales" && project?.assignedEstimatorId === actor.id && estimate.ownerId === actor.id ||
        actor.role === "designer" && project?.primaryDesignerId === actor.id && estimate.designPlanDesignerId === actor.id);
    const isPostApprovalSales = actor.role === "estimator_sales" && lifecycle?.phase === "post" && Boolean(lifecycle.preApproval);
    const salesRequest = quotationApproval?.quotationApprovalState !== "source_issue" && value
      ? currentSalesEstimateRevisionRequest(value, project) : null;
    const canSaveEstimateDraft = !wasPrivate && (!isPostApprovalSales || salesRequest?.salesId === actor.id);
    const canRequestExistingItemRevision = !wasPrivate && actor.role === "designer" && quotationApproval?.quotationApprovalState !== "source_issue" &&
      salesEstimateRevisionDesignerAllowed(estimate, project, actor.id) && !salesRequest;
    const pendingAddition = value?.pendingDesignerAddition as { lineId: string; designerId: string } | undefined;
    const canRequestDesignerAdditionApproval = canRequestExistingItemRevision && !pendingAddition;
    const canPreviewCostedDesignerAddition = canRequestExistingItemRevision && pendingAddition?.designerId === actor.id &&
      savedLines.some(line => line.id === pendingAddition?.lineId && line.included &&
        typeof line.amountPaise === "number" && (!isCustomCostLine(line) || line.customCostApproval));
    const designerAdditionCostingPending = canRequestExistingItemRevision && pendingAddition?.designerId === actor.id &&
      !canPreviewCostedDesignerAddition;
    const canRequestSalesEstimateRevision = !wasPrivate && actor.role === "designer" && salesRequest?.designerId === actor.id;
    const existingItemRevision = value && includeDesignerRemovalEligibility && project
      ? await estimateExistingRevisionView(actor, value, project) : undefined;
    const existingItemRevisionBaseline = value && includeDesignerRemovalEligibility && quotationApproval?.quotationApprovalState !== "source_issue"
      ? await estimateExistingRevisionBaseline(actor, value, project) : undefined;
    const savedItemInventory = value && includeDesignerRemovalEligibility
      ? estimateExistingRevisionInventory(actor, value, project, savedLines) : undefined;
    const canPublishQuotation = !wasPrivate && lifecycle?.workflowVersion === 3 &&
      (lifecycle.phase === "pre" || quotationApproval?.requiresClientReapproval === true) && !lifecycle.editClosedAt &&
      ["draft", "designer_changes_requested", "client_changes_requested", "ready_for_client"].includes(lifecycle.status) &&
      (lifecycle.phase === "pre"
        ? actor.role === "estimator_sales" && project?.assignedEstimatorId === actor.id && estimate.ownerId === actor.id
        : !!lifecycle.preApproval && actor.role === "designer" && project?.primaryDesignerId === actor.id && estimate.designPlanDesignerId === actor.id || salesRequest?.salesId === actor.id);
    const canPrepareQuotationSubmission = !wasPrivate && lifecycle?.workflowVersion === 3 && project?.estimationWorkflowVersion === 3 &&
      lifecycle.phase === "post" && !!lifecycle.preApproval && estimateWorkingCopyEditable(estimate) &&
      (actor.role === "designer" && project.primaryDesignerId === actor.id && estimate.designPlanDesignerId === actor.id || salesRequest?.salesId === actor.id);
    const designerRemovableLineIds = includeDesignerRemovalEligibility && actor.role === "designer" && canPrepareQuotationSubmission && quotationApproval && value
      ? await readDesignerRemovableLineIds(value, quotationApproval) : undefined;
    let furnitureVisitFeeChange: "added" | "removed" | undefined;
    if (actor.role === "designer" && canPrepareQuotationSubmission && quotationApproval?.requiresClientReapproval && lifecycle?.workflowVersion === 3) {
      const finalReference = lifecycle.finalApproval;
      const finalRound = finalReference && await EstimateClientReviewRoundModel.findOne({
        _id: finalReference.reviewRoundId, estimateId: estimate.id, projectId: estimate.projectId,
        estimateVersion: finalReference.estimateVersion, status: "approved", decision: "approve"
      }).select("estimateSnapshot.lineItems").lean();
      const approvedLines = finalReference ? finalRound?.estimateSnapshot.lineItems : preApprovedReview?.snapshot.lineItems;
      if (Array.isArray(approvedLines) && Array.isArray(estimate.lineItems)) {
        const currentHasFee = estimate.lineItems.some(isFurnitureVisitFeeLine);
        if (currentHasFee !== approvedLines.some(isFurnitureVisitFeeLine)) furnitureVisitFeeChange = currentHasFee ? "added" : "removed";
      }
    }
    const canChangePricingMode = !wasPrivate && canChangeEstimatePricingMode(actor, estimate, project);
    const feeQuote = await currentFurnitureVisitQuote(estimate, quotationApproval);
    const displayedEstimate = feeQuote ? projectFurnitureVisitFee(estimate) : estimate;
    const materialDemand = materialEngineEnabled && includeDesignerRemovalEligibility &&
      isEditableEstimateStatus(estimate.status) && Array.isArray(value?.lineItems)
      ? await readProjectMaterialDemand(typeof estimate.projectId === "string" ? estimate.projectId : null, String(estimate.id),
        value.lineItems.flatMap((line: Record<string, unknown>) => line.included === true && typeof line.id === "string" &&
          typeof line.mainLineId === "string" && (typeof line.quantity === "number" || typeof line.quantity === "string")
          ? [{ sourceLineItemKey: line.id, mainLineId: line.mainLineId, quantity: String(line.quantity),
              workUomId: typeof line.uomId === "string" ? line.uomId : null }] : []))
      : null;
    const proposalScope = currentProposalScope(savedLines, value?.proposalScope as ProposalScopeConfirmation | undefined);
    const showProposal = actor.role === "estimator_sales" && includeDesignerRemovalEligibility;
    let proposalPreview: EstimateProposalMetadata | undefined;
    if (showProposal && estimateWorkingCopyEditable(estimate)) {
      // A provisional preview is stable for the entire India calendar day. Issue time is frozen on publication.
      const day = 86_400_000;
      const offset = 330 * 60_000;
      const previewDay = new Date(Math.floor((Date.now() + offset) / day) * day - offset);
      proposalPreview = createEstimateProposal({ issuedAt: previewDay, projectNumber: estimate.projectNumber as string | null,
        estimateId: String(estimate.id), lineItems: savedLines, confirmation: proposalScope });
    } else if (showProposal && clientReview && ["sent_to_client", "client_approved"].includes(effectiveCommercialStatus(estimate))) {
      const round = await EstimateClientReviewRoundModel.findOne({ estimateId: estimate.id, status: { $in: ["pending", "approved"] } })
        .sort({ sendGeneration: -1, estimateVersion: -1 }).select("estimateSnapshot.proposal").lean();
      proposalPreview = round?.estimateSnapshot?.proposal;
    }
    const showPlanFurniture = actor.role === "estimator_sales" && actor.id === estimate.ownerId &&
      canSaveEstimateDraft && estimateWorkingCopyEditable(estimate) && Array.isArray(estimate.rooms);
    return presentEstimateInHouseResponse({ ...displayedEstimate,
      ...(showPlanFurniture ? { rooms: restorePlanFurniture(estimate.rooms as Record<string, unknown>[],
        value?.salesPlanFurniture, knownLead?.floorPlan?.uploadedAt) } : {}),
      ...(showProposal && proposalScope ? { proposalScope } : {}),
      ...(proposalPreview ? { proposalPreview } : {}),
      ...(materialDemand?.size ? { materialDemandByLine: Object.fromEntries(materialDemand) } : {}),
      ...(feeQuote ? { currentFurnitureVisitQuote: { sourceReviewRoundId: feeQuote.sourceReviewRoundId, estimateVersion: feeQuote.estimateVersion, snapshot: feeQuote.snapshot } } : {}),
      ...(existingItemRevisionBaseline ? { existingItemRevisionBaseline } : {}),
      ...(savedItemInventory ? { existingItemRevisionInventory: savedItemInventory } : {}),
      ...(designerRemovableLineIds === undefined ? {} : { designerRemovableLineIds }),
      ...(salesRequest && (salesRequest.salesId === actor.id || salesRequest.designerId === actor.id)
        ? { salesRevisionRequest: { lineId: salesRequest.lineId, reason: salesRequest.reason } } : {}),
      ...(furnitureVisitFeeChange ? { furnitureVisitFeeChange } : {}),
      ...(lifecycle?.workflowVersion === 3 ? { ...quotationApprovalPublicFields(quotationApproval!), capabilities: { canUnlockQuotation, canPublishQuotation, canPrepareQuotationSubmission, canChangePricingMode, canSaveEstimateDraft, canRequestSalesEstimateRevision, canRequestExistingItemRevision, canRequestDesignerAdditionApproval, canPreviewCostedDesignerAddition, designerAdditionCostingPending,
        ...(pendingAddition?.designerId === actor.id && actor.role === "designer" ? { designerAdditionLineId: pendingAddition.lineId } : {}) } } : {}), ...(existingItemRevision ? { existingItemRevision } : {}), ...(clientReview ? { clientReview } : {}), ...(clientFeedback ? { clientFeedback } : {}),
      ...(isCollaborativeEstimate(estimate) ? { preApprovedReview, changesFromPre: preApprovedReview
        ? comparePublishedEstimateSnapshots(preApprovedReview.snapshot, estimate) : null } : {}) });
  };
  router.get("/leads/:leadId/estimate", protectedRoute, requireOperation("GET /leads/:leadId/estimate"), async (req, res, next) => { try { const lead = await leads.get(req.authenticatedUser!, req.params.leadId as string); const estimate = await EstimateModel.findOne({ leadId: lead.id, ...estimateStaffReadFilter(req.authenticatedUser!) }).select("+lineItems.pmcMarginSnapshot +designerDraftContext +salesRevisionRequest +pendingDesignerAddition +salesPlanFurniture").lean(); res.json({ data: await estimatorEstimate(req.authenticatedUser!, estimate, lead, true) }); } catch (error) { next(error); } });
  const designerDraftPath = "/leads/:leadId/estimate/designer-draft";
  router.get(designerDraftPath, protectedRoute, requireOperation("GET /leads/:leadId/estimate/designer-draft"), async (req, res, next) => {
    try {
      const actor = req.authenticatedUser!;
      if (actor.role !== "designer") throw estimateNotFound();
      const mode = designerDraftMode.optional().safeParse(req.query.mode);
      if (!mode.success) throw new ApiError(400, "VALIDATION_ERROR", "Choose Add new item or Edit existing item.");
      const lead = await leads.get(actor, String(req.params.leadId));
      const source = await findPrivateDesignerDraftSource(actor, lead.id, lead.projectId);
      const draft = await readPrivateDesignerDraft(actor, source, mode.data);
      await findPrivateDesignerDraftSource(actor, lead.id, lead.projectId);
      res.set("Cache-Control", "private, no-store").json({ data: draft });
    } catch (error) { next(error); }
  });
  router.put(designerDraftPath, protectedRoute, requireOperation("PUT /leads/:leadId/estimate/designer-draft"),
    validateBody(privateDesignerDraftSchema), async (req, res, next) => {
      try {
        const actor = req.authenticatedUser!;
        if (actor.role !== "designer") throw estimateNotFound();
        const lead = await leads.get(actor, String(req.params.leadId));
        const saved = await withMongoTransaction(async session => {
          const source = await findPrivateDesignerDraftSource(actor, lead.id, lead.projectId, session);
          return savePrivateDesignerDraft(actor, source, req.body, session);
        });
        await findPrivateDesignerDraftSource(actor, lead.id, lead.projectId);
        res.set("Cache-Control", "private, no-store").json({ data: saved });
      } catch (error) {
        next(isEstimateWriteConflict(error) ? new ApiError(409, "DESIGNER_ESTIMATE_DRAFT_CONFLICT", "The private draft changed. Reload it before continuing.") : error);
      }
    });
  router.delete(designerDraftPath, protectedRoute, requireOperation("DELETE /leads/:leadId/estimate/designer-draft"),
    validateBody(z.object({ expectedDraftVersion: designerDraftVersion, mode: designerDraftMode.optional() }).strict()), async (req, res, next) => {
      try {
        const actor = req.authenticatedUser!;
        if (actor.role !== "designer") throw estimateNotFound();
        const lead = await leads.get(actor, String(req.params.leadId));
        await withMongoTransaction(async session => {
          const source = await findPrivateDesignerDraftSource(actor, lead.id, lead.projectId, session);
          await discardPrivateDesignerDraft(actor, source, req.body.expectedDraftVersion, req.body.mode, session);
        });
        res.set("Cache-Control", "private, no-store").json({ data: null });
      } catch (error) { next(error); }
    });
  const requestPath = "/leads/:leadId/estimate/sales-revision-request";
  const revisionVersion = z.number().int().positive().max(Number.MAX_SAFE_INTEGER - 1);
  const updateSalesRevisionRequest = (withdraw: boolean): import("express").RequestHandler => async (req, res, next) => { try {
    const actor = req.authenticatedUser!;
    if (actor.role !== "designer") throw estimateNotFound();
    const lead = await leads.get(actor, String(req.params.leadId));
    const updated = await withMongoTransaction(async session => {
      const estimate = await EstimateModel.findOne({ leadId: lead.id, projectId: lead.projectId }).select("+salesRevisionRequest +lineItems.pmcMarginSnapshot +designerDraftContext").session(session);
      if (!estimate) throw estimateNotFound();
      await requireEstimateStaffActor(actor.id, estimate, session, "designer");
      if (hasUnreleasedDesignerDraft(estimate)) throw designerDraftRecoveryRequired();
      if (estimate.version !== req.body.expectedVersion) throw new ApiError(409, "ESTIMATE_VERSION_CONFLICT", "Refresh the estimate before changing this request.");
      const project = await fenceCollaborativeEstimate(estimate, session);
      const source = estimate.toObject();
      if (!salesEstimateRevisionDesignerAllowed(source, project, actor.id)) throw new ApiError(409, "ESTIMATE_LOCKED", "This estimate cannot accept a Sales revision request.");
      const current = currentSalesEstimateRevisionRequest(source, project);
      if (withdraw ? !current : Boolean(current)) throw new ApiError(409, "ESTIMATE_SALES_REVISION_REQUEST_CONFLICT", "The Sales revision request changed. Refresh the estimate.");
      const baseline = salesEstimateRevisionBaseline(source);
      if (!baseline || (await resolveCurrentQuotationApproval(source, session)).quotationApprovalState === "source_issue") {
        throw new ApiError(409, "ESTIMATE_SOURCE_CONFLICT", "The approved quotation is unavailable.");
      }
      const occurredAt = new Date();
      if (withdraw) estimate.salesRevisionRequest = undefined;
      else throw new ApiError(409, "ESTIMATE_EXISTING_ITEM_APPROVAL_REQUIRED", "Submit changes to approved items from the Designer’s existing-item editor.");
      estimate.version += 1;
      await estimate.save({ session });
      await audit.appendInMongoTransaction({
        actorId: actor.id, action: withdraw ? "estimate_sales_revision_withdrawn" : "estimate_sales_revision_requested",
        entityType: "estimate", entityId: String(estimate._id), occurredAt: occurredAt.toISOString(),
        oldValues: current ? { lineId: current.lineId } : {},
        newValues: withdraw ? {} : { lineId: req.body.lineId, reason: req.body.reason, baselineRoundId: baseline.reviewRoundId, salesId: estimate.ownerId }
      }, session);
      return estimate.toObject();
    });
    res.json({ data: await estimatorEstimate(actor, updated, lead, true) });
  } catch (error) { next(error); } };
  router.post(requestPath, protectedRoute, requireOperation("POST /leads/:leadId/estimate/sales-revision-request"),
    validateBody(z.object({ expectedVersion: revisionVersion, lineId: stableIdSchema, reason: z.string().trim().min(1).max(2000) }).strict()),
    updateSalesRevisionRequest(false));
  router.delete(requestPath, protectedRoute, requireOperation("DELETE /leads/:leadId/estimate/sales-revision-request"),
    validateBody(z.object({ expectedVersion: revisionVersion }).strict()), updateSalesRevisionRequest(true));

  router.get("/estimate-revision-approvals", protectedRoute, requireOperation("GET /estimate-revision-approvals"), async (req, res, next) => {
    try { res.set("Cache-Control", "private, no-store").json({ data: await listExistingEstimateRevisionApprovals(req.authenticatedUser!) }); }
    catch (error) { next(error); }
  });
  router.post("/estimate-revision-approvals/:requestId/decision", protectedRoute, requireOperation("POST /estimate-revision-approvals/:requestId/decision"),
    validateBody(z.object({ expectedVersion: revisionVersion, decision: z.enum(["approve", "return"]), note: z.string().trim().min(1).max(2000) }).strict()),
    async (req, res, next) => {
      try { res.json({ data: await decideExistingEstimateRevision(req.authenticatedUser!, String(req.params.requestId), req.body, { publication, audit }) }); }
      catch (error) { next(error); }
    });

  router.get("/estimates", protectedRoute, requireOperation("GET /estimates"), async (req, res, next) => { try {
    const estimateFilter = req.authenticatedUser!.role === "super_admin" ? {} : req.authenticatedUser!.role === "designer" ? { "estimation.workflowVersion": { $in: [2, 3] }, "estimation.phase": "post", designPlanDesignerId: req.authenticatedUser!.id } : { ownerId: req.authenticatedUser!.id };
    const estimates = await EstimateModel.find(estimateFilter).select("+lineItems.pmcMarginSnapshot +designerDraftContext").sort({ updatedAt: -1 }).lean();
    const leadFilter = ["super_admin", "designer"].includes(req.authenticatedUser!.role)
      ? { _id: { $in: estimates.map((estimate) => estimate.leadId) } }
      : { _id: { $in: estimates.map((estimate) => estimate.leadId) }, ownerId: req.authenticatedUser!.id };
    const leadItems = await LeadModel.find(leadFilter).lean();
    const byId = new Map(leadItems.map((lead) => [lead._id, lead]));
    const visible = await Promise.all(estimates.map(async (estimate) => {
      const lead = byId.get(estimate.leadId);
      try {
        return { ...await estimatorEstimate(req.authenticatedUser!, estimate, lead ?? null), lead: lead ? { ...lead, projectNumber: readProjectNumber(lead.projectNumber), id: lead._id, _id: undefined } : null };
      } catch (error) {
        if (error instanceof ApiError && error.code === designerDraftRecoveryRequired().code) return null;
        throw error;
      }
    }));
    res.json({ data: visible.filter(estimate => estimate !== null) });
  } catch (error) { next(error); } });
  router.post("/leads/:leadId/estimate/tier-comparison", protectedRoute, requireOperation("POST /leads/:leadId/estimate/tier-comparison"),
    validateBody(estimateTierComparisonSchema), async (req, res, next) => { try {
      res.set("Cache-Control", "private, no-store").json({ data: await compareLeadEstimateTiers(req.authenticatedUser!, String(req.params.leadId), req.body, leads) });
    } catch (error) { next(error); } });
  router.post("/leads/:leadId/estimate/tier-comparison/pdf", protectedRoute, requireOperation("POST /leads/:leadId/estimate/tier-comparison/pdf"),
    validateBody(estimateTierComparisonSchema), async (req, res, next) => { try {
      const comparison = await compareLeadEstimateTiers(req.authenticatedUser!, String(req.params.leadId), req.body, leads);
      res.set("Cache-Control", "private, no-store").set("Content-Type", "application/pdf").set("X-Content-Type-Options", "nosniff")
        .set("Content-Disposition", 'attachment; filename="lisno-tier-comparison.pdf"').send(await renderEstimateTierComparisonPdf(comparison));
    } catch (error) { next(error); } });
  router.post("/leads/:leadId/estimate/in-house-preview", protectedRoute,
    requireOperation("POST /leads/:leadId/estimate/in-house-preview"), validateBody(estimateInHousePreviewSchema), async (req, res, next) => { try {
      const actor = req.authenticatedUser!;
      const lead = await leads.get(actor, req.params.leadId as string);
      const estimate = await EstimateModel.findOne({ leadId: lead.id }).select("+designerDraftContext").lean();
      if (estimate) {
        if (!canStaffEditEstimate(actor, estimate)) throw estimateNotFound();
        await requireEstimateStaffActor(actor.id, estimate, undefined, actor.role);
        if (hasUnreleasedDesignerDraft(estimate)) throw designerDraftRecoveryRequired();
        assertEstimateEditable(estimate);
      } else {
        const currentActor = await UserModel.findOne({ _id: actor.id, active: true, role: actor.role }).lean();
        if (!currentActor || currentActor.role !== "estimator_sales" || lead.ownerId !== String(currentActor._id)) throw estimateNotFound();
      }
      const input = req.body as z.infer<typeof estimateInHousePreviewSchema>;
      const current = await resolveEstimatorCatalogueLines(input.lines.map(line => line.mainLineId));
      const results: EstimateInHousePreviewResult[] = [];
      for (const line of input.lines) {
        try {
          const source = current.get(line.mainLineId);
          if (!source || source.line.revisionId !== line.revisionId || source.line.itemVersion !== line.itemVersion ||
            source.line.revisionVersion !== line.revisionVersion || source.line.uom.id !== line.uomId) {
            throw new ApiError(409, "ESTIMATE_CONFIGURATION_CHANGED", "Configuration changed. Refresh this line before calculating it.");
          }
          const prior = estimate?.lineItems.find((row: Record<string, unknown>) =>
            row.source === "configuration" && row.roomId === line.roomId && row.mainLineId === line.mainLineId);
          const measurements = configuredLineMeasurements({ ...line, included: true }, prior as Record<string, unknown> | undefined, source.line);
          scaledQuantity(measurements.quantity, source.line.uom.decimalScale, true);
          const componentPricing = await resolveEstimateComponentPricing(source, line.modeTier, measurements.quantity, line.selectedInHouseComponentIds);
          results.push(estimatorCatalogueTierPricing(source.line, line.modeTier)?.inHousePolicy
            ? { key: line.key, state: "ready", componentPricing: null, aggregatePricing: toEstimateAggregatePricing(componentPricing), issues: [] }
            : { key: line.key, state: "ready", componentPricing, issues: [] });
        } catch (error) {
          if (!(error instanceof ApiError)) throw error;
          const conflict = ["ESTIMATE_CONFIGURATION_CHANGED", "ESTIMATE_DIMENSIONS_CONFIGURATION_CHANGED"].includes(error.code);
          results.push({ key: line.key, state: conflict ? "conflict" : "incomplete", componentPricing: null, issues: [{ code: error.code, message: error.message }] });
        }
      }
      res.set("Cache-Control", "no-store").json({ data: { lines: results } });
    } catch (error) { next(error); } });

  router.put("/leads/:leadId/estimate", protectedRoute, requireOperation("PUT /leads/:leadId/estimate"), validateBody(estimateSchema), async (req, res, next) => { try {
    const authorizedLead = await leads.get(req.authenticatedUser!, req.params.leadId as string);
    let savedEstimate: Record<string, unknown>;
    try { savedEstimate = await withMongoTransaction(async (session) => {
      const storedLead = await LeadModel.findById(authorizedLead.id).session(session).lean();
      if (!storedLead) throw estimateNotFound();
      assertLeadOpenForEstimate(storedLead);
      if (storedLead.ownerId == null) {
        const currentActor = await UserModel.findOne({ _id: req.authenticatedUser!.id, active: true, role: req.authenticatedUser!.role }).session(session).lean();
        if (!currentActor || currentActor.role !== "super_admin") throw estimateNotFound();
        throw new ApiError(409, "SALES_ASSIGNMENT_REQUIRED", "Assign a Sales user before creating an estimate.");
      }
      const lead = { ...storedLead, id: String(storedLead._id) };
      let estimate = await EstimateModel.findOne({ leadId: lead.id }).select("+lineItems.pmcMarginSnapshot +designerDraftContext +salesRevisionRequest +pendingDesignerAddition").session(session);
      if (estimate && (estimate.ownerId !== lead.ownerId || estimate.projectId != null && estimate.projectId !== (lead.projectId ?? null))) {
        throw new ApiError(409, "ESTIMATE_PROJECT_CONFLICT", "The estimate and lead no longer share the same owner and project.");
      }
      if (estimate && !canStaffEditEstimate(req.authenticatedUser!, estimate)) throw estimateNotFound();
      if (!estimate && req.authenticatedUser!.role !== "super_admin" && req.authenticatedUser!.id !== lead.ownerId) throw estimateNotFound();
      if (estimate) await requireEstimateStaffActor(req.authenticatedUser!.id, estimate, session, req.authenticatedUser!.role);
      else {
        const currentActor = await UserModel.findOne({ _id: req.authenticatedUser!.id, active: true, role: req.authenticatedUser!.role }).session(session).lean();
        if (!currentActor || currentActor.role !== "estimator_sales" || lead.ownerId !== String(currentActor._id)) throw estimateNotFound();
      }
      const previousEstimate = estimate?.toObject();
      const project = lead.projectId ? await ProjectModel.findById(lead.projectId).session(session).lean() : null;
      if (previousEstimate && hasUnreleasedDesignerDraft(previousEstimate)) throw designerDraftRecoveryRequired();
      const { claudeReview, designerDraftSubmission, existingItemRevision, designerAdditionPreview, designerAdditionProposalDigest, ...draftInput } =
        req.body as z.infer<typeof estimateSchema>;
      const salesDraftOwner = req.authenticatedUser!.role === "estimator_sales" && req.authenticatedUser!.id === lead.ownerId;
      const planUploadedAt = lead.floorPlan?.uploadedAt?.toISOString();
      if (salesDraftOwner && draftInput.rooms.some(room => room.planFurniture && room.planFurniture.uploadedAt !== planUploadedAt)) {
        throw new ApiError(409, "STALE_FLOOR_PLAN",
          "The floor plan was replaced or removed. Refresh the lead and review the current plan before saving.");
      }
      if (claudeReview) {
        if (!previousEstimate || designerDraftSubmission || existingItemRevision || designerAdditionPreview ||
            draftInput.designerDraftContext || previousEstimate.version !== draftInput.expectedVersion)
          throw new ApiError(409, "CLAUDE_DRAFT_STALE", "Refresh the estimate before applying these suggestions.");
        const checked = await validateClaudeReview(req.authenticatedUser!, String(previousEstimate._id),
          claudeReview.jobId, claudeReview, session);
        for (const item of checked) {
          const row = draftInput.lineItems.find(candidate => candidate.source === "configuration" && candidate.included &&
            candidate.mainLineId === item.mainLineId && candidate.roomId === item.roomId);
          if (!row || row.source !== "configuration" || row.quantity !== item.quantity ||
              (row.quantityBasis ?? "manual") !== item.basis || row.modeTier !== item.modeTier || row.pricingMode !== item.pricingMode)
            throw new ApiError(409, "CLAUDE_SELECTION_CHANGED", "A reviewed item changed. Review it again or keep the edits as a manual draft.");
        }
      }
      const addition = draftInput.designerDraftContext?.mode === "add" ? draftInput.designerDraftContext : undefined;
      if (designerAdditionPreview && (!addition || designerDraftSubmission || existingItemRevision || designerAdditionProposalDigest) ||
        designerAdditionProposalDigest && (!addition || !designerDraftSubmission || existingItemRevision)) {
        throw new ApiError(400, "VALIDATION_ERROR", "Use the Add item draft to preview or submit this addition.");
      }
      if (draftInput.designerDraftContext && !designerDraftSubmission && !designerAdditionPreview && existingItemRevision?.action !== "preview")
        throw new ApiError(409, "DESIGNER_ESTIMATE_PRIVATE_DRAFT_REQUIRED", "Save this Designer change in the private draft before submitting.");
      let draftRelease: Awaited<ReturnType<typeof checkPrivateDesignerDraftRelease>>["release"];
      if (designerDraftSubmission) {
        if (!previousEstimate) throw estimateNotFound();
        await fenceCollaborativeEstimate(previousEstimate, session);
        const result = await checkPrivateDesignerDraftRelease(req.authenticatedUser!, previousEstimate,
          designerDraftSubmission, draftInput, existingItemRevision, session, designerAdditionProposalDigest);
        if (result.prior) return { ...previousEstimate, projectNumber: readProjectNumber(lead.projectNumber),
          ...(result.prior.revision ? { existingItemRevision: result.prior.revision } : {}) };
        draftRelease = result.release;
      }
      if (!estimate && lead.projectId && (!project || project.assignedEstimatorId !== lead.ownerId)) {
        throw new ApiError(409, "ESTIMATE_PROJECT_CONFLICT", "The lead is no longer linked to its assigned project.");
      }
      const salesRevision = previousEstimate?.estimation?.workflowVersion === 3 && previousEstimate.estimation.phase === "post" &&
        previousEstimate.estimation.preApproval && req.authenticatedUser!.role === "estimator_sales"
        ? requireSalesEstimateRevisionRequest(previousEstimate, project, req.authenticatedUser!.id) : null;
      const collaborativeDraft = isCollaborativeEstimate(estimate ?? {}) || [2, 3].includes(project?.estimationWorkflowVersion);
      if (estimate) { assertEstimateEditable(estimate); if (!draftRelease) await fenceCollaborativeEstimate(estimate, session); }
      else if (collaborativeDraft) await ProjectModel.updateOne({ _id: lead.projectId, estimationWorkflowVersion: project?.estimationWorkflowVersion }, { $inc: { estimationFenceEpoch: 1 } }, { session });
      const configuredDraft = (req.body.lineItems as z.infer<typeof estimateLineSchema>[])
        .some((line) => line.source === "configuration") ||
        estimate?.lineItems.some((line: { source?: string }) => line.source === "configuration") === true ||
        Boolean((req.body.selectedMainBasketIds as string[] | undefined)?.length) ||
        Boolean(estimate?.selectedMainBasketIds?.length);
      const updatingExistingEstimate = Boolean(estimate);
      if ((configuredDraft || collaborativeDraft) && estimate && req.body.expectedVersion !== estimate.version) {
        throw new ApiError(409, "ESTIMATE_VERSION_CONFLICT", "This estimate changed. Refresh it before saving again.");
      }
      if ((configuredDraft || collaborativeDraft) && !estimate && req.body.expectedVersion !== undefined) {
        throw new ApiError(409, "ESTIMATE_VERSION_CONFLICT", "This estimate changed. Refresh it before saving again.");
      }
      const previousLines = (estimate?.toObject().lineItems ?? []) as Record<string, unknown>[];
      const previousConfigured = new Map(previousLines.filter((line) => line.source === "configuration")
        .map((line) => [`${String(line.roomId)}\u0000${String(line.mainLineId)}`, line]));
      const requestedLines = (req.body.lineItems as EstimateLineInput[]).filter(line => !isFurnitureVisitFeeLine(line));
      if (existingItemRevision) {
        if (!previousEstimate || req.authenticatedUser!.role !== "designer" ||
          !salesEstimateRevisionDesignerAllowed(previousEstimate, project, req.authenticatedUser!.id)) throw estimateNotFound();
        await assertWorkingEstimateReadyForRevision(previousEstimate, existingItemRevision.lineId, session);
      }
      const revisionNeighbors = existingItemRevision
        ? savedExistingRevisionNeighbors(requestedLines, previousLines, existingItemRevision.lineId) : undefined;
      const needsCurrentPricing = (line: EstimateLineInput) => !line.id || !revisionNeighbors?.has(line.id);
      const customUnitRate = existingItemRevision?.proposedCustomUnitRatePaise;
      if (customUnitRate !== undefined) {
        const targets = requestedLines.filter(line => line.id === existingItemRevision?.lineId);
        const target = targets[0];
        if (existingItemRevision?.action === "submit" && !draftRelease)
          throw new ApiError(409, "DESIGNER_ESTIMATE_PRIVATE_DRAFT_REQUIRED", "Save this Designer change in the private draft before submitting.");
        if (targets.length !== 1 || target?.source !== "configuration" || target.itemType !== "main_line" ||
            target.customizationType !== "custom" || !target.included || target.ratePaise !== customUnitRate) throw invalidRevisionCustomPrice();
      }
      const selectedMainBasketIds: string[] = req.body.selectedMainBasketIds ?? estimate?.selectedMainBasketIds ?? [];
      const explicitBasketClassifications = req.body.selectedMainBasketClassifications as
        z.infer<typeof selectedMainBasketClassificationSchema>[] | undefined;
      if (explicitBasketClassifications !== undefined &&
        (explicitBasketClassifications.length !== selectedMainBasketIds.length ||
          explicitBasketClassifications.some((entry) => !selectedMainBasketIds.includes(entry.mainBasketId)))) {
        throw new ApiError(400, "ESTIMATE_BASKET_CLASSIFICATION_INVALID",
          "Classify each selected Main Basket exactly once.");
      }
      const previousBasketClassifications = (estimate?.toObject().selectedMainBasketClassifications ?? []) as
        z.infer<typeof selectedMainBasketClassificationSchema>[];
      const previousBasketClassificationById = new Map(previousBasketClassifications.map((entry) =>
        [entry.mainBasketId, entry.classification]));
      const explicitBasketClassificationById = new Map(explicitBasketClassifications?.map((entry) =>
        [entry.mainBasketId, entry.classification]) ?? []);
      const selectedMainBasketClassifications = selectedMainBasketIds.map((mainBasketId) => ({
        mainBasketId,
        classification: explicitBasketClassificationById.get(mainBasketId) ??
          previousBasketClassificationById.get(mainBasketId) ?? "standard"
      }));
      const previousSelected = new Set<string>(estimate?.selectedMainBasketIds ?? []);
      const newlySelected = selectedMainBasketIds.filter((id) => !previousSelected.has(id));
      if (newlySelected.length > 0 && await AiEstimatorKnowledgeBasketModel.countDocuments({
        _id: { $in: newlySelected }, status: "active"
      }).session(session) !== newlySelected.length) {
        throw new ApiError(409, "ESTIMATE_CATALOGUE_CHANGED", "Configuration changed. Refresh the catalogue before saving this basket.");
      }
      const configuredMainLineIds = requestedLines.filter(needsCurrentPricing)
        .filter((line): line is z.infer<typeof configuredEstimateLineSchema> => line.source === "configuration")
        .map((line) => line.mainLineId);
      const configured = await resolveEstimatorCatalogueLines(configuredMainLineIds, session);
      const canRetainUnavailable = req.authenticatedUser!.role === "estimator_sales";
      const retainUnavailable = (line: EstimateLineInput) => line.source === "configuration" &&
        canRetainUnavailable && !configured.has(line.mainLineId) &&
        previousConfigured.has(configuredLineKey(line.roomId, line.mainLineId));
      // Historical rows keep their saved recommendation origins, filtered by the same
      // reconciliation used for other draft rows when an originating item is removed.
      const inputLines = normalizeRecommendationOrigins(requestedLines.map(line =>
        retainUnavailable(line) ? { ...line, recommendationSourceMainLineIds: undefined } : line
      ), previousConfigured, revisionNeighbors ? new Set(revisionNeighbors.keys()) : undefined);
      // Live and new scope still locks every Configuration dependency.
      await fenceEstimateConfigurationDependencies(inputLines.filter(line => needsCurrentPricing(line) && !retainUnavailable(line)), session);
      const { rooms, salesPlanFurniture } = splitPlanFurniture(draftInput.rooms, planUploadedAt);
      const commandRooms = mergeMeasuredRooms(rooms, previousEstimate?.rooms ?? []);
      if (claudeReview && previousEstimate &&
          !isDeepStrictEqual(reviewedRoomScope(commandRooms), reviewedRoomScope(previousEstimate.rooms))) {
        throw new ApiError(409, "CLAUDE_DRAFT_STALE",
          "Rooms or measurements changed. Save the room changes and review a new draft before applying suggestions.");
      }
      // Validate before pricing. Resolve units from server data, never from the input quantity.
      const quantities = inputLines.flatMap(line => {
        if (line.source !== "configuration" || !line.included) return [];
        const prior = previousConfigured.get(configuredLineKey(line.roomId, line.mainLineId));
        const fields = quantityFields(line, prior);
        if (salesRevision && line.id !== salesRevision.lineId &&
          (fields.quantityBasis !== prior?.quantityBasis || fields.quantityParentId !== prior?.quantityParentId)) {
          throw new ApiError(409, "ESTIMATE_SALES_REVISION_SCOPE_CHANGED", "Only the requested item's quantity source can change.");
        }
        if (!prior && line.quantityBasis !== undefined && !line.modeTier)
          throw new ApiError(400, "ESTIMATE_TIER_REQUIRED", "Choose the item tier before saving.");
        const current = configured.get(line.mainLineId)?.line;
        const unit = current?.uom;
        return [{ ...line, ...fields, dimensionsMandatory: current?.dimensionsMandatory,
          dimensionRule: current?.dimensionRule, dimensions: line.dimensions ?? prior?.dimensions,
          uomName: unit?.name ?? (typeof prior?.uomName === "string" ? prior.uomName : null),
          uomDecimalScale: unit?.decimalScale ?? (typeof prior?.uomDecimalScale === "number" ? prior.uomDecimalScale : null) }];
      });
      await validateQuantityLinks(commandRooms, quantities, session);
      const roomTypes = new Map(commandRooms.map(room => [room.id, typeof room.typeId === "string" ? room.typeId : null]));
      const previousRooms = (estimate?.rooms ?? []) as Array<{ id: string; typeId?: string | null }>;
      const previousRoomTypes = new Map(previousRooms.map(room => [room.id, room.typeId]));
      const preservedSnapshotIds = new Set<string>();
      const newConfiguredLineId = (line: z.infer<typeof configuredEstimateLineSchema>) => {
        const reference = addition?.line;
        return reference && "roomId" in reference && reference.roomId === line.roomId && reference.mainLineId === line.mainLineId
          ? `estimate-line-${quotationSnapshotDigest({ estimateId: previousEstimate?._id, roomId: line.roomId, mainLineId: line.mainLineId })}`
          : `estimate-line-${randomUUID()}`;
      };
      const lineItems: Record<string, any>[] = await mapSequential(inputLines, async (incoming, index) => {
        const savedNeighbor = incoming.id ? revisionNeighbors?.get(incoming.id) : undefined;
        if (savedNeighbor) {
          preservedSnapshotIds.add(incoming.id!);
          return savedNeighbor;
        }
        if (incoming.source !== "configuration") {
          const line = incoming;
          const candidates = previousLines.filter((prior) => line.id !== undefined && prior.id === line.id);
          const previous = candidates.length === 1 ? candidates[0] : undefined;
          if (!unchangedSavedEstimatePrice(line, previous)) throw estimatePriceReadOnly();
          const amount = line.included ? Math.round(line.quantity * line.rate) : 0;
          if (!Number.isSafeInteger(amount) || !Number.isSafeInteger(amount * 100)) {
            throw new ApiError(400, "ESTIMATE_AMOUNT_INVALID", "An estimate amount is too large.");
          }
          return {
            ...line, id: typeof previous?.id === "string" ? previous.id : `estimate-line-${randomUUID()}`,
            source: "legacy" as const, amount, amountPaise: amount * 100
          };
        }
        let line: z.infer<typeof configuredEstimateLineSchema> = incoming;
        const prior = previousConfigured.get(`${line.roomId}\u0000${line.mainLineId}`);
        if (line.id !== undefined && (!prior || line.id !== prior.id)) throw estimatePriceReadOnly();
        const firstSave = configured.get(line.mainLineId);
        if (prior && !firstSave) {
          if (!canRetainUnavailable ||
            !unchangedSavedEstimatePrice({ ...line, roomName: prior.roomName,
              ratePaise: line.ratePaise ?? prior.ratePaise,
              pricingBasis: line.pricingBasis ?? prior.pricingBasis,
              componentPricingFingerprint: line.componentPricingFingerprint ??
                (prior.componentPricing as { inputFingerprint?: unknown } | undefined)?.inputFingerprint }, prior) ||
            line.quantity !== prior.quantity ||
            (line.customizationType ?? prior.customizationType ?? "standard") !== (prior.customizationType ?? "standard") ||
            (roomTypes.get(line.roomId) ?? null) !== (previousRoomTypes.get(line.roomId) ?? null) ||
            (line.dimensions !== undefined && JSON.stringify(canonicalEstimateDimensions(line.dimensions)) !==
              JSON.stringify(canonicalEstimateDimensions(prior.dimensions)))) {
            throw new ApiError(409, "ESTIMATE_CONFIGURATION_UNAVAILABLE",
              "This Main Line has no current Configuration. Keep its saved selection or remove it before saving other changes.");
          }
          savedConfiguredSnapshot(prior);
          const savedId = String(prior.id);
          preservedSnapshotIds.add(savedId);
          return { ...prior, id: savedId, roomName: line.roomName, included: line.included,
            amountPaise: line.included ? prior.amountPaise : 0, amount: line.included ? prior.amount : 0,
            recommendationSourceMainLineIds: line.included ? line.recommendationSourceMainLineIds : [] };
        }
        if (!prior && !selectedMainBasketIds.includes(line.mainBasketId)) {
          throw new ApiError(400, "ESTIMATE_BASKET_NOT_SELECTED", "Select the Main Basket before adding its item.");
        }
        if (!prior && (!firstSave || firstSave.line.itemType !== line.itemType ||
          firstSave.line.basketId !== line.mainBasketId ||
          firstSave.line.subBasketId !== line.subBasketId ||
          firstSave.line.revisionId !== line.revisionId || firstSave.line.uom.id !== line.uomId)) {
          throw new ApiError(409, "ESTIMATE_CATALOGUE_CHANGED", "Configuration changed. Refresh the catalogue before saving this line.");
        }
        if (!prior && firstSave && (
          firstSave.line.itemStatus !== "active" && (line.itemVersion === undefined || line.revisionVersion === undefined) ||
          line.itemVersion !== undefined && line.itemVersion !== firstSave.line.itemVersion ||
          line.revisionVersion !== undefined && line.revisionVersion !== firstSave.line.revisionVersion
        )) {
          throw new ApiError(409, "ESTIMATE_CATALOGUE_CHANGED", "Configuration changed. Refresh the catalogue before saving this line.");
        }
        if (prior) savedConfiguredSnapshot(prior);
        const snapshot = firstSave!;
        const roomType = roomTypes.get(line.roomId);
        const previousRoomType = previousRoomTypes.get(line.roomId);
        if (snapshot.line.applicableRoomCategories?.length && previousRoomTypes.has(line.roomId) &&
          (previousRoomType ?? null) !== (roomType ?? null)) {
          throw new ApiError(400, "ESTIMATE_ROOM_TYPE_CHANGED", "Keep the saved room type or choose a new room.");
        }
        if (!isMainLineApplicableToRoom(snapshot.line.applicableRoomCategories, roomType)) {
          if (!prior || prior.included !== true && line.included) {
            throw new ApiError(400, "ESTIMATE_ROOM_NOT_APPLICABLE", "This Main Line is not configured for the selected room or place.");
          }
          // Retain the persisted financial snapshot until the estimator removes this assignment.
          if (!unchangedSavedEstimatePrice({ ...line, roomName: prior.roomName }, prior, snapshot.line) ||
            line.included && line.quantity !== prior.quantity) {
            throw new ApiError(409, "ESTIMATE_ROOM_NOT_APPLICABLE", "Review or remove this saved Main Line before changing it in this room.");
          }
          const savedId = String(prior.id);
          preservedSnapshotIds.add(savedId);
          return { ...prior, id: savedId, source: "configuration" as const, roomName: line.roomName,
            customizationType: line.customizationType ?? prior.customizationType,
            ratePaise: prior.ratePaise as number | null, included: line.included,
            amountPaise: line.included ? prior.amountPaise as number | null : 0, amount: line.included ? prior.amount as number | null : 0,
            recommendationSourceMainLineIds: line.included ? prior.recommendationSourceMainLineIds : [] };
        }
        if (prior && snapshot.line.uom.id !== line.uomId) {
          throw new ApiError(409, "ESTIMATE_UOM_CHANGED",
            "The configured UOM changed. Review this line's quantity before saving.");
        }
        const classification = line.classification ?? (prior?.classification === "special" ? "special" : "standard");
        const pricingMode = line.pricingMode ?? prior?.pricingMode as EstimatePricingMode | undefined;
        const customizationType = line.customizationType ?? prior?.customizationType ?? "standard";
        if (line.itemType === "main_line" && customizationType === "custom") {
          const modeTier = line.modeTier ?? prior?.modeTier ?? "signature";
          const mode = pricingMode ?? "sub_vendor";
          if (!estimatePricingMetadataIsValid({ classification, pricingMode: mode, modeTier, rateSource: "configuration" })) {
            throw new ApiError(400, "ESTIMATE_PRICING_MODE_INVALID", "Select a valid pricing mode for this Custom item.");
          }
          const tier = estimatorCatalogueTierPricing(snapshot.line, modeTier);
          const selection = mode === "in_house" ? tier?.inHousePolicy?.state === "ready"
            ? [...tier.inHousePolicy.componentIds] : line.selectedInHouseComponentIds ?? prior?.selectedInHouseComponentIds : undefined;
          const measurements = configuredLineMeasurements(line, prior, snapshot.line);
          const next = { ...currentConfiguredFields(snapshot, modeTier as KnowledgeModeTier),
            ...quantityFields(line, prior),
            id: typeof prior?.id === "string" ? prior.id : newConfiguredLineId(line),
            source: "configuration", catalogueId: line.mainLineId, roomId: line.roomId, roomName: line.roomName,
            classification, customizationType: "custom", pricingMode: mode, selectedInHouseComponentIds: selection,
            specification: null, unit: snapshot.line.uom.name, quantity: measurements.quantity,
            ...(measurements.dimensionRule === undefined ? {} : { dimensionRule: measurements.dimensionRule }),
            ...(measurements.dimensions === undefined ? {} : { dimensions: measurements.dimensions }),
            included: line.included, recommendationSourceMainLineIds: line.recommendationSourceMainLineIds ?? prior?.recommendationSourceMainLineIds };
          if (customUnitRate !== undefined && line.id === existingItemRevision?.lineId) {
            return { ...next, ...priceRevisionCustomConversion(next, customUnitRate, snapshot) };
          }
          return normalizeCustomCostLine(estimate ? String(estimate._id) : null, next, prior, snapshot, session);
        }
        const switchingToStandard = prior?.customizationType === "custom" && customizationType === "standard";
        if (switchingToStandard) {
          line = { ...line, itemVersion: snapshot.line.itemVersion, revisionVersion: snapshot.line.revisionVersion, revisionId: snapshot.line.revisionId };
        }
        const measurements = configuredLineMeasurements(line, prior, snapshot.line);
        // A conversion uses current Configuration prices and the server-calculated quantity.
        if (switchingToStandard) {
          const modeTier = (line.modeTier ?? prior.modeTier ?? "signature") as KnowledgeModeTier;
          const tier = estimatorCatalogueTierPricing(snapshot.line, modeTier);
          const mode = pricingMode ?? "sub_vendor";
          const payable = mode === "pmc" ? calculateEstimatePmcPayable(tier?.pmcPricing, measurements.quantity, snapshot.line.uom.decimalScale) : null;
          line = { ...line, rateSource: "configuration", ratePaise: mode === "in_house" && tier?.inHouseComponents ? null :
            mode === "pmc" ? payable?.lisnoUnitRatePaise ?? null : tier?.modeBaseRatesPaise[mode] ?? null };
          if (mode === "in_house" && tier?.inHouseComponents) {
            const selection = resolveEstimateInHouseSelection(snapshot, modeTier, line.selectedInHouseComponentIds);
            const price = await resolveEstimateComponentPricing(snapshot, modeTier, measurements.quantity, selection, session);
            line = { ...line, pricingBasis: ESTIMATE_COMPONENT_PRICING_BASIS, componentPricingFingerprint: price.inputFingerprint,
              selectedInHouseComponentIds: selection as string[] };
          }
        }
        if (prior?.pricingBasis === ESTIMATE_COMPONENT_PRICING_BASIS && line.included && line.pricingMode !== "pmc" && line.pricingMode !== "sub_vendor" && line.rateSource === undefined && line.pricingBasis === undefined) {
          throw new ApiError(409, "ESTIMATE_COMPONENT_PRICING_REQUIRED", "Refresh the component-calculated line before saving it.");
        }
        const rateSource = line.rateSource ?? (prior && line.ratePaise !== prior.ratePaise
          ? "manual" : prior?.rateSource as EstimateRateSource | undefined);
        const modeTier = line.modeTier ?? prior?.modeTier ?? "signature";
        const tierChanged = modeTier !== (prior?.modeTier ?? "signature");
        const tierPricing = estimatorCatalogueTierPricing(snapshot.line, modeTier);
        const preserveExcludedSelection = !line.included && prior?.pricingBasis === ESTIMATE_COMPONENT_PRICING_BASIS && unchangedSavedEstimatePrice(line, prior, snapshot.line);
        if (line.included && pricingMode === "in_house" && tierPricing?.inHousePolicy && rateSource !== "configuration") throw estimatePriceReadOnly();
        const suppliedIds = tierPricing?.inHousePolicy ? line.selectedInHouseComponentIds : line.selectedInHouseComponentIds ?? (tierChanged ? undefined : prior?.selectedInHouseComponentIds);
        const selectedInHouseComponentIds = pricingMode === "in_house"
          ? preserveExcludedSelection ? prior!.selectedInHouseComponentIds as string[] : resolveEstimateInHouseSelection(snapshot, modeTier as KnowledgeModeTier, suppliedIds) as string[] | undefined : undefined;
        const pricing = { classification, pricingMode, modeTier, rateSource, ratePaise: line.ratePaise, selectedInHouseComponentIds };
        if (!estimatePricingMetadataIsValid(pricing)) {
          throw new ApiError(400, "ESTIMATE_PRICING_MODE_INVALID", "Select a valid pricing mode for this item type.");
        }
        const savedIdMatches = line.id !== undefined && previousLines.filter(saved => saved.id === line.id).length === 1;
        const unchangedSavedPrice = savedIdMatches && unchangedSavedEstimatePrice({ ...line, ...pricing }, prior, snapshot.line);
        const currentPriceAvailable = pricingMode !== undefined && snapshot.line.basePriceAvailability[modeTier as KnowledgeModeTier][pricingMode] &&
          (pricingMode === "in_house" && tierPricing?.inHouseComponents !== undefined || tierPricing?.modeBaseRatesPaise[pricingMode] != null);
        const historicalZeroPmc = pricingMode === "pmc" && rateSource === "configuration" &&
          prior?.ratePaise === 0 && tierPricing?.pmcPricing?.baseRatePaise === 0;
        const preserveSavedPrice = unchangedSavedPrice && (!line.included || pricingMode !== "pmc" || historicalZeroPmc) && (!line.included || rateSource !== "configuration" || historicalZeroPmc || !currentPriceAvailable);
        const preserveExcludedPrice = preserveSavedPrice && !line.included;
        if (preserveExcludedPrice) preservedSnapshotIds.add(line.id!);
        if (!preserveSavedPrice && (rateSource !== "configuration" || line.rateSource !== "configuration" && !unchangedSavedPrice)) throw estimatePriceReadOnly();
        if (!tierPricing && !preserveSavedPrice) throw new ApiError(409, "ESTIMATE_MODE_TIER_UNAVAILABLE", "This tier is no longer applicable or configured for this Main Line. Refresh the catalogue and choose an available tier.");
        if (!preserveExcludedPrice && tierPricing && !estimateConfigurationRateMatches({ ...pricing, rateSource: "manual" }, tierPricing.modeBaseRatesPaise, tierPricing.inHouseComponents)) {
          throw new ApiError(409, "ESTIMATE_COMPONENT_SELECTION_INVALID", "Select the available In-house components for this estimate line before saving.");
        }
        const preserveComponentPricing = preserveSavedPrice && prior?.pricingBasis === ESTIMATE_COMPONENT_PRICING_BASIS;
        const componentCalculated = !preserveComponentPricing && line.included && pricingMode === "in_house" && rateSource === "configuration" && tierPricing?.inHouseComponents !== undefined;
        if (line.included && line.pricingBasis !== undefined && !componentCalculated && !preserveComponentPricing) throw estimatePriceReadOnly();
        const quantityScale = snapshot.line.uom.decimalScale;
        const quantityUnits = scaledQuantity(measurements.quantity, quantityScale, line.included);
        const pmcPayable = pricingMode === "pmc" ? calculateEstimatePmcPayable(tierPricing?.pmcPricing, measurements.quantity, quantityScale) : null;
        if (line.included && pricingMode === "pmc" && !pmcPayable) {
          throw new ApiError(409, "ESTIMATE_CONFIGURATION_CHANGED", "PMC vendor pricing is unavailable. Review the current Configuration before saving.");
        }
        if (rateSource === "configuration" && !preserveSavedPrice) {
          // Only older callers preserving a saved origin may reuse its saved version metadata.
          const itemVersion = line.itemVersion ?? (line.rateSource === undefined ? prior?.sourceItemVersion : undefined);
          const revisionVersion = line.revisionVersion ?? (line.rateSource === undefined ? prior?.sourceRevisionVersion : undefined);
          if (line.mainBasketId !== snapshot.line.basketId || line.subBasketId !== snapshot.line.subBasketId ||
            line.itemType !== snapshot.line.itemType || line.revisionId !== snapshot.line.revisionId ||
            itemVersion !== snapshot.line.itemVersion || revisionVersion !== snapshot.line.revisionVersion) {
            throw new ApiError(409, "ESTIMATE_CONFIGURATION_CHANGED",
              "Configuration pricing changed. Refresh the catalogue and review the selected mode price before saving.");
          }
          if (!snapshot.line.basePriceAvailability[modeTier as KnowledgeModeTier][pricingMode as EstimatePricingMode] ||
            componentCalculated && (line.ratePaise !== null || (selectedInHouseBaseRate(tierPricing!.inHouseComponents!, selectedInHouseComponentIds) ?? 0) <= 0) ||
            !componentCalculated && (line.ratePaise === null || (pmcPayable ? pmcPayable.revisedUnitRatePaise <= 0 : line.ratePaise < 0) ||
              !estimateConfigurationRateMatches(pricing, pricingMode === "pmc" ? { ...tierPricing!.modeBaseRatesPaise, pmc: pmcPayable?.lisnoUnitRatePaise ?? null } : tierPricing!.modeBaseRatesPaise, tierPricing!.inHouseComponents))) throw estimatePriceReadOnly();
        }
        if (preserveComponentPricing && measurements.quantity !== prior?.quantity) throw estimatePriceReadOnly();
        const componentPricing = preserveComponentPricing ? prior!.componentPricing as EstimateComponentPricing : componentCalculated ? await resolveEstimateComponentPricing(snapshot, modeTier as KnowledgeModeTier, measurements.quantity, selectedInHouseComponentIds, session) : undefined;
        if (componentPricing && !preserveComponentPricing && (line.pricingBasis !== ESTIMATE_COMPONENT_PRICING_BASIS || line.ratePaise !== null || line.componentPricingFingerprint !== componentPricing.inputFingerprint)) {
          throw new ApiError(409, "ESTIMATE_COMPONENT_PRICING_CHANGED", "Review the current component calculation before saving this In-house line.");
        }
        const profitScopes = rateSource === "configuration" && !preserveSavedPrice &&
          (pricingMode === "sub_vendor" || pricingMode === "in_house") ? tierPricing?.profitPricing?.[pricingMode] : undefined;
        const preservedAmount = preserveSavedPrice && prior?.quantity === measurements.quantity && typeof prior.amountPaise === "number"
          ? prior.amountPaise : undefined;
        const amountPaise = line.included && preservedAmount !== undefined && !pmcPayable ? preservedAmount : line.included && profitScopes ? calculateEstimateSellingAmountPaise(profitScopes, measurements.quantity, quantityScale)
          : line.included && pmcPayable ? pmcPayable.lisnoFeePaise : componentPricing ? line.included ? componentPricing.totalPaise : 0 : line.included && line.ratePaise === null
          ? null : line.included
            ? calculateAmountPaise(line.ratePaise!, quantityUnits, quantityScale)
            : 0;
        return {
          id: typeof prior?.id === "string" ? prior.id : newConfiguredLineId(line),
          source: "configuration" as const, catalogueId: line.mainLineId,
          roomId: line.roomId, roomName: line.roomName,
          classification,
          ...(line.itemType === "main_line" ? { customizationType: line.customizationType ??
            (prior?.customizationType === "custom" ? "custom" : "standard") } : {}),
          ...(pricingMode === undefined ? {} : { pricingMode }),
          ...(rateSource === undefined ? {} : { rateSource }),
          ...(selectedInHouseComponentIds === undefined ? {} : { selectedInHouseComponentIds }),
          ...(line.recommendationSourceMainLineIds !== undefined
            ? { recommendationSourceMainLineIds: line.recommendationSourceMainLineIds } : {}),
          ...currentConfiguredFields(snapshot, modeTier as KnowledgeModeTier),
          ...quantityFields(line, prior),
          ...(line.included && pmcPayable ? { pmcVendorPayable: true as const, pmcMarginSnapshot: { vendorAmountPaise: pmcPayable.finalVendorChargesPaise, pmcMarginBps: pmcPayable.pmcMarginBps, pmcMarginAmountPaise: pmcPayable.pmcMarginAmountPaise } } : {}),
          ...(componentPricing ? { pricingBasis: ESTIMATE_COMPONENT_PRICING_BASIS, componentPricing } : {}),
          specification: null, unit: snapshot.line.uom.name,
          ratePaise: line.ratePaise, rate: line.ratePaise === null ? null : line.ratePaise / 100,
          ...(measurements.dimensionRule === undefined ? {} : { dimensionRule: measurements.dimensionRule }),
          quantity: measurements.quantity, ...(measurements.dimensions === undefined ? {} : { dimensions: measurements.dimensions }), included: line.included,
          amountPaise, amount: amountPaise === null ? null : amountPaise / 100
        };
      });
      // Mandatory item dimensions can change a parent quantity during server pricing.
      assertMeasurementQuantities(commandRooms, lineItems);
      await fenceEstimateInHouseComponentReferences(lineItems.filter(line => !preservedSnapshotIds.has(line.id)), configured, session);
      const furnitureVisitFee = previousLines.find(isFurnitureVisitFeeLine);
      if (furnitureVisitFee) lineItems.push(furnitureVisitFee as (typeof lineItems)[number]);
      if (revisionNeighbors) {
        const pricedIds = new Set(lineItems.map(line => line.id));
        lineItems.push(...previousLines.filter(line => line.included === false && !pricedIds.has(line.id)));
        const savedOrder = new Map(previousLines.map((line, index) => [line.id, index]));
        lineItems.sort((left, right) => (savedOrder.get(left.id) ?? 0) - (savedOrder.get(right.id) ?? 0));
      }
      const subtotalPaise = lineItems.reduce((sum, line) => {
        const next = sum + (line.amountPaise ?? 0);
        if (!Number.isSafeInteger(next)) throw new ApiError(400, "ESTIMATE_AMOUNT_INVALID", "The estimate total is too large.");
        return next;
      }, 0);
      if (previousEstimate) assertEstimatePricingModeChanges(req.authenticatedUser!, previousEstimate, project, lineItems);
      const hasConfigured = lineItems.some((line) => line.source === "configuration");
      const gstPaise = hasConfigured
        ? Number((BigInt(subtotalPaise) * 18n + 50n) / 100n)
        : Math.round(subtotalPaise / 100 * .18) * 100;
      const rounded = calculateEstimateTotal(subtotalPaise, gstPaise);
      if (!rounded) {
        throw new ApiError(400, "ESTIMATE_AMOUNT_INVALID", "The estimate total is too large.");
      }
      const { totalPaise, roundOffPaise } = rounded;
      let pmcPayments: ReturnType<typeof buildEstimatePmcPayments>;
      try { pmcPayments = lineItems.some(line => line.included && isCustomCostLine(line) && line.pricingMode === "pmc" && line.amountPaise === null)
        ? customCostEstimateTotals(lineItems) as ReturnType<typeof buildEstimatePmcPayments>
        : buildEstimatePmcPayments(lineItems, { subtotalPaise, gstPaise, totalPaise, roundOffPaise }); }
      catch { throw new ApiError(409, "ESTIMATE_INCOMPLETE", "Refresh and save the PMC pricing before continuing."); }
      const isIncomplete = lineItems.some((line) => line.source === "configuration" && line.included &&
        (!revisionNeighbors?.has(line.id) && !configured.has(line.mainLineId) || line.ratePaise === null && !estimateComponentLineAmountIsValid(line)));
      const leadProjectId = lead.projectId ?? null;
      const estimateProjectId = estimate?.projectId ?? null;
      if (
        leadProjectId !== null &&
        estimateProjectId !== null &&
        leadProjectId !== estimateProjectId
      ) {
        throw new ApiError(
          409,
          "ESTIMATE_PROJECT_CONFLICT",
          "The estimate and lead are linked to different projects."
        );
      }
      if (estimate) assertEstimateEditable(estimate);
      if (!estimate) {
        estimate = new EstimateModel({ _id: `estimate-${randomUUID()}`, leadId: lead.id, ownerId: lead.ownerId, projectId: leadProjectId, version: 1, status: "draft", ...(collaborativeDraft ? { estimation: (project?.estimationWorkflowVersion === 3 ? newQuotationLifecycle : newEstimationLifecycle)(Number(project?.estimateRequirementsVersion ?? 0)) } : {}) });
      } else if (estimate.projectId == null && leadProjectId !== null) {
        estimate.projectId = leadProjectId;
      }
      estimate.bedroomCount = resolveBedroomCount(
        req.body.propertyType, req.body.bedroomCount, estimate.propertyType, estimate.bedroomCount);
      estimate.propertyType = req.body.propertyType;
      estimate.rooms = commandRooms;
      estimate.scopes = req.body.scopes;
      estimate.selectedMainBasketIds = selectedMainBasketIds;
      estimate.selectedMainBasketClassifications = selectedMainBasketClassifications;
      estimate.lineItems = pmcPayments.lineItems;
      estimate.pmcPaymentSummary = pmcPayments.pmcPaymentSummary;
      estimate.subtotalPaise = subtotalPaise;
      estimate.gstPaise = gstPaise;
      estimate.totalPaise = totalPaise;
      estimate.roundOffPaise = roundOffPaise;
      estimate.subtotal = subtotalPaise / 100;
      estimate.gst = gstPaise / 100;
      estimate.total = totalPaise / 100;
      estimate.isIncomplete = isIncomplete;
      if (req.body.existingItemRevision) {
        if (!previousEstimate || (await resolveCurrentQuotationApproval(previousEstimate, session)).quotationApprovalState === "source_issue")
          throw new ApiError(409, "ESTIMATE_SOURCE_CONFLICT", "The approved quotation is unavailable.");
        const existingItemRevision = await stageExistingEstimateRevision({
          actor: req.authenticatedUser!, source: previousEstimate, priced: estimate.toObject(), project, command: req.body.existingItemRevision, audit, session
        });
        const result = { ...previousEstimate, projectNumber: readProjectNumber(lead.projectNumber), existingItemRevision };
        // Undo the pricing and dependency fences used to obtain a consistent preview.
        if (req.body.existingItemRevision.action === "preview") throw new EstimateRevisionPreview(result);
        if (draftRelease) await recordPrivateDesignerDraftRelease(draftRelease, previousEstimate.version, existingItemRevision, session);
        return result;
      }
      if (previousEstimate && !salesRevision) await assertNoDirectApprovedEstimateChanges(previousEstimate, estimate.toObject(), session);
      const draftContext = req.body.designerDraftContext as z.infer<typeof designerDraftContextSchema> | undefined;
      if (!draftContext && previousEstimate?.estimation?.workflowVersion === 3 &&
        previousEstimate.estimation.phase === "post" && previousEstimate.estimation.preApproval &&
        req.authenticatedUser!.role === "designer") {
        const existingIds = new Set(previousLines.filter(line => line.included).map(line => line.id));
        if (lineItems.some(line => line.included && line.source === "configuration" && !existingIds.has(line.id))) {
          throw new ApiError(409, "ESTIMATE_ADDITION_APPROVAL_REQUIRED", "Submit new items through the Designer's Add item flow.");
        }
        if (previousEstimate.pendingDesignerAddition && !lineItems.some(line =>
          line.included && line.id === previousEstimate.pendingDesignerAddition?.lineId)) {
          const currentApproval = await estimateExistingRevisionView(req.authenticatedUser!, previousEstimate, project);
          if (currentApproval && currentApproval.lineId === previousEstimate.pendingDesignerAddition.lineId &&
            ["pending", "approved", "awaiting_client"].includes(currentApproval.status)) {
            throw new ApiError(409, "ESTIMATE_REVISION_PENDING", "Resolve the current estimate approval before discarding the item.");
          }
          const discarded = previousLines.find(line => line.id === previousEstimate.pendingDesignerAddition?.lineId);
          const basketId = discarded?.mainBasketId;
          if (typeof basketId === "string" && !lineItems.some(line => line.included && line.mainBasketId === basketId) &&
            await isUnapprovedAdditionBasket(previousEstimate, basketId, session)) {
            estimate.selectedMainBasketIds = selectedMainBasketIds.filter(id => id !== basketId);
            estimate.selectedMainBasketClassifications = selectedMainBasketClassifications.filter(entry => entry.mainBasketId !== basketId);
          }
          estimate.pendingDesignerAddition = undefined;
        }
      }
      if (draftContext) {
        const actor = req.authenticatedUser!;
        if (!previousEstimate || actor.role !== "designer" || project?.primaryDesignerId !== actor.id ||
          project.estimationWorkflowVersion !== 3 || estimate.designPlanDesignerId !== actor.id ||
          estimate.estimation?.workflowVersion !== 3 || estimate.estimation.phase !== "post" ||
          !estimate.estimation.preApproval) throw estimateNotFound();
        const reference = draftContext.line;
        const matched = lineItems.filter(line => line.included && ("lineId" in reference ? line.id === reference.lineId
          : line.source === "configuration" && line.roomId === reference.roomId && line.mainLineId === reference.mainLineId));
        if (matched.length !== 1) {
          throw new ApiError(400, "ESTIMATE_DRAFT_LINE_INVALID", "Select a line from the current draft.");
        }
        if (draftContext.mode !== "add" || previousEstimate.pendingDesignerAddition ||
          (previousEstimate.lineItems ?? []).some((line: { id: string; included: boolean }) =>
          line.id === matched[0].id && line.included)) {
          throw new ApiError(409, "ESTIMATE_DRAFT_LINE_INVALID", "Select a new estimate item for this submission.");
        }
        const priced = estimate.toObject();
        assertPrivateDesignerAdditionScope(previousEstimate, priced, matched[0]);
        const unpricedCustom = isCustomCostLine(matched[0]) && matched[0].amountPaise == null;
        const readyLines = unpricedCustom ? priced.lineItems.filter((line: { id: string }) => line.id !== matched[0].id) : priced.lineItems;
        await assertEstimateItemReviewsReady({ ...priced, lineItems: readyLines }, session);
        await assertEstimateCustomCostingReady({ ...priced, lineItems: readyLines }, session);
        assertEstimateReadyToSubmit(readyLines);
        await assertEstimateCurrentConfiguration(priced, session);
        if (!unpricedCustom) {
          const existingItemRevision = await stageExistingEstimateRevision({ actor, source: previousEstimate, priced, project,
            command: { action: designerAdditionPreview ? "preview" : "submit", changeKind: "add",
              lineId: matched[0].id, reason: draftContext.reason, proposalDigest: designerAdditionProposalDigest }, audit, session });
          const result = { ...previousEstimate, projectNumber: readProjectNumber(lead.projectNumber), existingItemRevision };
          if (designerAdditionPreview) throw new EstimateRevisionPreview(result);
          if (!draftRelease) throw estimateNotFound();
          await recordPrivateDesignerDraftRelease(draftRelease, previousEstimate.version, existingItemRevision, session);
          return result;
        }
        if (designerAdditionPreview) throw new ApiError(409, "ESTIMATE_REVISION_UNPRICED", "Complete Designer costing before previewing this addition.");
        const pendingApproval = await estimateExistingRevisionView(actor, previousEstimate, project);
        if (pendingApproval && ["pending", "approved", "awaiting_client"].includes(pendingApproval.status)) {
          throw new ApiError(409, "ESTIMATE_REVISION_PENDING", "Resolve the current estimate change before submitting another item.");
        }
        estimate.pendingDesignerAddition = { lineId: matched[0].id, designerId: actor.id, reason: draftContext.reason };
      }
      if (updatingExistingEstimate) estimate.version += 1;
      if (isCollaborativeEstimate(estimate)) {
        if (previousEstimate && estimatePhysicalScopeChanged(previousEstimate, estimate.toObject())) estimate.estimation.designScopeRevision += 1;
        if (estimate.estimation.workflowVersion === 3 && previousEstimate && estimateQuotationContentChanged(previousEstimate, estimate.toObject())) {
          const openedAt = await ensureQuotationDesignTask(previousEstimate, new Date(), session);
          if (openedAt && !estimate.estimation.designStartedAt) estimate.estimation.designStartedAt = openedAt.toISOString();
          estimate.estimation.pricedRevision += 1;
          estimate.estimation.salesApproval = null;
          estimate.estimation.pendingReviewRoundId = null;
        }
        estimate.estimation.status = "draft";
        estimate.status = estimate.estimation.preApproval ? "client_approved" : "draft";
      } else estimate.status = "draft";
      if (salesRevision && previousEstimate) {
        if ((await resolveCurrentQuotationApproval(previousEstimate, session)).quotationApprovalState === "source_issue") {
          throw new ApiError(409, "ESTIMATE_SOURCE_CONFLICT", "The approved quotation is unavailable.");
        }
        await assertSalesEstimateRevisionScope(previousEstimate, estimate.toObject(), salesRevision.lineId, session);
        estimate.salesRevisionRequest = { ...salesRevision, estimateVersion: estimate.version };
      }
      if (estimate.proposalScope && !currentProposalScope(estimate.lineItems, estimate.proposalScope)) estimate.proposalScope = undefined;
      // Legacy writers omit this metadata. Only replace it for an explicit Sales review.
      if (salesPlanFurniture.length && salesDraftOwner)
        estimate.salesPlanFurniture = salesPlanFurniture;
      await estimate.save({ session });
      if (updatingExistingEstimate) await reconcileEstimateItemReviews(estimate.toObject(), session, req.authenticatedUser!.id);
      if (!updatingExistingEstimate) {
        await LeadModel.updateOne({ _id: lead.id, firstDraftIntake: { $exists: false } },
          { $set: { firstDraftIntake: directDraftIntake(storedLead, estimate.createdAt ?? new Date()) } },
          { session, timestamps: false });
      }
      if (draftRelease) await recordPrivateDesignerDraftRelease(draftRelease, estimate.version, undefined, session);
      const projectNumber = updatingExistingEstimate ? readProjectNumber(lead.projectNumber) : await assignProjectNumber({
        lead, estimateId: String(estimate._id), actorId: req.authenticatedUser!.id, audit, session
      });
      return { ...estimate.toObject(), projectNumber };
    }); } catch (error) {
      if (error instanceof EstimateRevisionPreview) savedEstimate = error.estimate;
      else if (isEstimateWriteConflict(error)) throw new ApiError(409, "ESTIMATE_VERSION_CONFLICT", "This estimate changed. Refresh it before saving again.");
      else throw error;
    }
    const estimateView = await estimatorEstimate(req.authenticatedUser!, savedEstimate, {
      projectNumber: savedEstimate.projectNumber, projectId: savedEstimate.projectId as string | null,
      ownerId: savedEstimate.ownerId as string, floorPlan: authorizedLead.floorPlan
    }, true);
    res.json({ data: { ...estimateView, ...(savedEstimate.existingItemRevision ? { existingItemRevision: savedEstimate.existingItemRevision } : {}) } });
  } catch (error) { next(error); } });
  router.post("/leads/:leadId/estimate/submit", protectedRoute, requireOperation("POST /leads/:leadId/estimate/submit"), async (req, res, next) => { try {
    const lead = await leads.get(req.authenticatedUser!, req.params.leadId as string);
    assertLeadOpenForEstimate(lead);
    const estimate = await EstimateModel.findOne({ leadId: lead.id }).select("+designerDraftContext +pendingDesignerAddition");
    if (estimate && !canStaffEditEstimate(req.authenticatedUser!, estimate)) throw estimateNotFound();
    if (estimate && hasUnreleasedDesignerDraft(estimate)) throw designerDraftRecoveryRequired();
    if (estimate && isCollaborativeEstimate(estimate) && req.body?.expectedVersion !== estimate.version) throw new ApiError(409, "ESTIMATE_VERSION_CONFLICT", "Refresh the estimate before submitting it.");
    if (estimate) assertEstimateEditable(estimate);
    if (!estimate || estimate.lineItems.every((line: { included: boolean }) => !line.included)) throw new ApiError(409, "ESTIMATE_EMPTY", "Select at least one estimate item before submitting.");
    const revisionReason = readQuotationRevisionReason(req.body?.revisionReason, estimate);
    const historicalAdditions = estimate.pendingDesignerAddition || req.authenticatedUser!.role !== "designer"
      ? [] : await unapprovedConfiguredAdditions(estimate.toObject());
    if (estimate.pendingDesignerAddition || historicalAdditions.length ||
      req.body?.designerAdditionPreview !== undefined || req.body?.designerAdditionProposalDigest !== undefined) {
      const parsed = z.object({ expectedVersion: designerDraftVersion, designerAdditionPreview: z.literal(true).optional(),
        designerAdditionProposalDigest: designerAdditionProposalDigestSchema, revisionReason: quotationRevisionReasonSchema,
        approveSales: z.literal(false).optional() }).strict().safeParse(req.body);
      const actor = req.authenticatedUser!;
      if (!parsed.success || parsed.data.designerAdditionPreview && parsed.data.designerAdditionProposalDigest)
        throw new ApiError(400, "VALIDATION_ERROR", "Use the Add item flow to preview or submit this addition.");
      if (actor.role !== "designer" || estimate.pendingDesignerAddition && estimate.pendingDesignerAddition.designerId !== actor.id)
        throw estimateNotFound();
      if (!estimate.pendingDesignerAddition && (historicalAdditions.length !== 1 || !revisionReason))
        throw new ApiError(409, "ESTIMATE_ADDITION_APPROVAL_REQUIRED", "Submit one added item with a reason for internal estimate approval.");
      const { expectedVersion, designerAdditionPreview, designerAdditionProposalDigest } = parsed.data;
      let result: Record<string, unknown>;
      try {
        result = await withMongoTransaction(async (session) => {
          const current = await EstimateModel.findOne({ _id: estimate._id, version: expectedVersion })
            .select("+lineItems.pmcMarginSnapshot +designerDraftContext +salesRevisionRequest +pendingDesignerAddition").session(session);
          if (!current || current.pendingDesignerAddition && current.pendingDesignerAddition.designerId !== actor.id) throw estimateNotFound();
          await requireEstimateStaffActor(actor.id, current, session, actor.role);
          assertEstimateEditable(current);
          const source = current.toObject();
          const project = await fenceCollaborativeEstimate(source, session);
          const additions = await unapprovedConfiguredAdditions(source, session);
          if (additions.length !== 1 || current.pendingDesignerAddition && current.pendingDesignerAddition.lineId !== additions[0].id) {
            throw new ApiError(409, "ESTIMATE_ADDITION_APPROVAL_REQUIRED", "Submit only the selected added item for internal estimate approval.");
          }
          const lineId = additions[0].id;
          const reason = current.pendingDesignerAddition?.reason ?? revisionReason!;
          await fenceEstimateConfigurationDependencies(source.lineItems.filter((line: { id: string }) => line.id === lineId), session);
          await assertEstimateItemReviewsReady(source, session);
          await assertEstimateCustomCostingReady(source, session);
          assertEstimateReadyToSubmit(source.lineItems);
          await assertEstimateCurrentConfiguration(source, session);
          const existingItemRevision = await stageExistingEstimateRevision({ actor, source, priced: source, project,
            command: { action: designerAdditionPreview ? "preview" : "submit", changeKind: "add",
              lineId, reason, proposalDigest: designerAdditionProposalDigest }, audit, session });
          const result = { ...source, existingItemRevision };
          if (designerAdditionPreview) throw new EstimateRevisionPreview(result);
          return result;
        });
      } catch (error) {
        if (!(error instanceof EstimateRevisionPreview)) throw error;
        result = error.estimate;
      }
      const view = await estimatorEstimate(actor, result, lead, true);
      res.json({ data: { ...view, existingItemRevision: result.existingItemRevision } });
      return;
    }
    await assertEstimateCustomCostingReady(estimate.toObject());
    assertEstimateReadyToSubmit(estimate.lineItems);
    await assertEstimateCurrentConfiguration(estimate.toObject());
    await assertEstimateItemReviewsReady(estimate.toObject());
    const approvalRequired = estimate.estimation?.workflowVersion !== 3 && estimate.total > 1_500_000;
    const submittedAt = new Date();
    if (!approvalRequired) {
      const published = await publication.publishEstimateToClient({
        estimateId: String(estimate._id),
        leadId: lead.id,
        actorId: req.authenticatedUser!.id,
        expectedEstimateVersion: Number(estimate.version),
        expectedStatus: "draft",
        approveSales: req.body?.approveSales === true,
        submittedAt,
        revisionReason
      });
      res.json({
        data: { ...published.estimate, clientReview: published.clientReview }
      });
      return;
    }
    const savedEstimate = await withMongoTransaction(async (session) => {
      const current = await EstimateModel.findOne({
        _id: estimate._id,
        ...(req.authenticatedUser!.role === "estimator_sales" ? { ownerId: req.authenticatedUser!.id } : {}),
        version: estimate.version, ...estimateCommercialStatusFilter(estimate, "draft"),
        "estimation.workflowVersion": { $ne: 3 }, total: { $gt: 1_500_000 }
      }).session(session);
      if (!current) throw new ApiError(409, "ESTIMATE_LOCKED", "The estimate changed before it could be submitted.");
      if (!canStaffEditEstimate(req.authenticatedUser!, current)) throw estimateNotFound();
      await requireEstimateStaffActor(req.authenticatedUser!.id, current, session, req.authenticatedUser!.role);
      await assertEstimateCustomCostingReady(current.toObject(), session);
      assertEstimateReadyToSubmit(current.lineItems);
      await fenceEstimateConfigurationDependencies(current.toObject().lineItems, session);
      await assertEstimateCurrentConfiguration(current.toObject(), session);
      await assertEstimateItemReviewsReady(current.toObject(), session);
      await fenceCollaborativeEstimate(current, session);
      current.approvalRequired = true;
      current.set(estimateCommercialStatusFields(current, "pending_manager_assignment"));
      current.submittedAt = submittedAt;
      current.reviews.push({ actorId: req.authenticatedUser!.id, action: "submitted", note: "", occurredAt: submittedAt });
      await current.save({ session });
      return current.toObject();
    });
    res.json({ data: await estimatorEstimate(req.authenticatedUser!, savedEstimate) });
  } catch (error) { next(error); } });

  router.get("/estimates/:estimateId/pdf", protectedRoute, requireOperation("GET /estimates/:estimateId/pdf"), async (req, res, next) => { try {
    if (req.query.audience !== undefined || req.query.expectedVersion !== undefined || req.query.stage !== undefined) {
      const preview = z.object({ audience: z.literal("client"), expectedVersion: z.coerce.number().int().positive().safe(), stage: z.literal("internal-review").optional() }).strict().safeParse(req.query);
      if (!preview.success) throw new ApiError(400, "VALIDATION_ERROR", "A client preview requires the saved estimate version.");
      const file = await readSavedQuotationPdf(req.authenticatedUser!, null, String(req.params.estimateId), preview.data.expectedVersion, estimatePdf, preview.data.stage);
      res.set("Cache-Control", "private, no-store").set("X-Content-Type-Options", "nosniff");
      sendDownload(res, file);
      return;
    }
    const filter = { _id: req.params.estimateId, ...estimateStaffReadFilter(req.authenticatedUser!) };
    const savedEstimate = await EstimateModel.findOne(filter).select("+designerDraftContext").lean();
    if (!savedEstimate || !canStaffEditEstimate(req.authenticatedUser!, savedEstimate)) throw estimateNotFound();
    await requireEstimateStaffActor(req.authenticatedUser!.id, savedEstimate, undefined, req.authenticatedUser!.role);
    if (hasUnreleasedDesignerDraft(savedEstimate)) {
      const baseline = await readSharedEstimateWithoutDesignerDraft(savedEstimate);
      const roundId = baseline.estimation?.finalApproval?.reviewRoundId ?? baseline.estimation?.preApproval?.reviewRoundId;
      if (!roundId) throw designerDraftRecoveryRequired();
      sendDownload(res, await revisions.readPdf(req.authenticatedUser!, String(baseline._id), roundId));
      return;
    }
    const estimate = savedEstimate;
    const feeQuote = estimate.clientFurnitureVisitFee
      ? await currentFurnitureVisitQuote(estimate, await resolveCurrentQuotationApproval(estimate)) : undefined;
    if (feeQuote) {
      const lead = await LeadModel.findById(estimate.leadId).lean();
      if (!lead) throw estimateNotFound();
      const snapshot = await presentEstimateInHouseResponse(feeQuote.snapshot);
      const generated = await estimatePdf.generate({ ...snapshot, id: String(estimate._id), version: feeQuote.estimateVersion,
        status: "client_approved", lead: { clientName: snapshot.clientName, clientEmail: lead.clientEmail,
          projectName: snapshot.projectName, location: snapshot.location }
      }, { profile: "compact_client_delivery" });
      const latest = await EstimateModel.findOne({ ...filter, version: estimate.version }).lean();
      if (!latest) throw new ApiError(409, "ESTIMATE_VERSION_CONFLICT", "The estimate changed while its PDF was generated.");
      await requireEstimateStaffActor(req.authenticatedUser!.id, latest, undefined, req.authenticatedUser!.role);
      res.set("Cache-Control", "private, no-store").set("X-Content-Type-Options", "nosniff");
      sendDownload(res, { ...generated, mimeType: "application/pdf" });
      return;
    }
    if (["sent_to_client", "client_approved"].includes(effectiveCommercialStatus(estimate))) {
      const historical = await EstimateClientReviewRoundModel.findOne({ estimateId: estimate._id, status: { $in: ["pending", "approved"] } })
        .sort({ sendGeneration: -1, estimateVersion: -1 }).select({ _id: 1 }).lean();
      if (historical) { sendDownload(res, await revisions.readPdf(req.authenticatedUser!, String(estimate._id), String(historical._id))); return; }
    }
    await assertEstimateItemReviewsReady(estimate);
    await assertEstimateCustomCostingReady(estimate);
    if (estimate.lineItems.some((line: { source?: string; included?: boolean; ratePaise?: number | null }) =>
      line.source === "configuration" && line.included && line.ratePaise == null && !estimateComponentLineAmountIsValid(line))) {
      throw new ApiError(409, "ESTIMATE_INCOMPLETE", "Enter all selected selling rates before downloading a proposal PDF.");
    }
    if (isEditableEstimateStatus(effectiveCommercialStatus(estimate))) {
      if (!estimatePmcPaymentsAreValid(estimate as any, { requirePmcSplit: true })) throw new ApiError(409, "ESTIMATE_INCOMPLETE", "Refresh and save the PMC payment breakdown before viewing the estimate.");
      await assertEstimateCurrentConfiguration(estimate);
    }
    const lead = await LeadModel.findById(estimate.leadId).lean();
    if (!lead) throw estimateNotFound();
    const proposal = createEstimateProposal({
      issuedAt: new Date(), projectNumber: lead.projectNumber, estimateId: estimate._id,
      lineItems: estimate.lineItems, confirmation: estimate.proposalScope,
      preparedBy: req.authenticatedUser!.name
    });
    const pdf = await estimatePdf.generate(await presentEstimateInHouseResponse(projectProposalPdf(toEstimatePdfInput(estimate, lead, proposal))));
    const latest = await EstimateModel.findOne({ ...filter, version: estimate.version }).lean();
    if (!latest) throw new ApiError(409, "ESTIMATE_VERSION_CONFLICT", "The estimate changed while its PDF was generated.");
    await requireEstimateStaffActor(req.authenticatedUser!.id, latest, undefined, req.authenticatedUser!.role);
    await assertEstimateItemReviewsReady(latest);
    await assertEstimateCustomCostingReady(latest);
    res.set("Content-Type", "application/pdf").set("Content-Disposition", `attachment; filename="${pdf.filename}"`).send(pdf.bytes);
  } catch (error) { next(error); } });

  router.get("/estimates/review-queue", protectedRoute, requireOperation("GET /estimates/review-queue"), async (req, res, next) => { try {
    const user = req.authenticatedUser!;
    const filter = user.role === "super_admin"
      ? commercialStatusQuery({ $in: ["pending_manager_assignment", "pending_designer_approval"] })
      : user.role === "design_manager"
      ? commercialStatusQuery("pending_manager_assignment")
      : { ...commercialStatusQuery("pending_designer_approval"), assignedDesignerId: user.id };
    const estimates = await EstimateModel.find(filter).sort({ submittedAt: 1 }).lean();
    const leadIds = estimates.map((estimate) => estimate.leadId);
    const leadItems = await LeadModel.find({ _id: { $in: leadIds } }).lean();
    const byId = new Map(leadItems.map((lead) => [lead._id, lead]));
    res.json({ data: await presentEstimateInHouseResponse(estimates.map((estimate) => ({ ...mapEstimate(estimate), lead: byId.get(estimate.leadId) ?? null }))) });
  } catch (error) { next(error); } });

  router.get("/estimates/designers", protectedRoute, requireOperation("GET /estimates/designers"), async (req, res, next) => { try {
    const filter = req.authenticatedUser!.role === "super_admin"
      ? { role: "designer", active: true }
      : { role: "designer", managerId: req.authenticatedUser!.id, active: true };
    const designers = await UserModel.find(filter).select("_id name email title").lean();
    res.json({ data: designers.map((designer) => ({ id: designer._id, name: designer.name, email: designer.email, title: designer.title ?? null })) });
  } catch (error) { next(error); } });

  router.post("/estimates/:estimateId/assign", protectedRoute, requireOperation("POST /estimates/:estimateId/assign"), validateBody(assignmentSchema), async (req, res, next) => { try {
    let responseEstimate: Record<string, unknown> | null = null;
    await withMongoTransaction(async (session) => {
      const designerFilter = req.authenticatedUser!.role === "super_admin"
        ? { _id: req.body.designerId, role: "designer", active: true }
        : { _id: req.body.designerId, role: "designer", managerId: req.authenticatedUser!.id, active: true };
      const designer = await UserModel.findOne(designerFilter).session(session).lean();
      if (!designer) throw new ApiError(404, "DESIGNER_NOT_FOUND", "Choose an active designer from your team.");
      const manager = designer.managerId
        ? await UserModel.findOne({ _id: designer.managerId, role: "design_manager", active: true }).session(session).lean()
        : null;
      if (!manager) throw new ApiError(404, "DESIGNER_MANAGER_NOT_FOUND", "Choose a designer with an active accountable manager.");
      const estimate = await EstimateModel.findOne({
        _id: req.params.estimateId,
        ...commercialStatusQuery("pending_manager_assignment")
      }).session(session);
      if (!estimate) throw new ApiError(409, "ESTIMATE_NOT_ASSIGNABLE", "This estimate is no longer awaiting assignment.");
      const occurredAt = new Date();
      await assertEstimateItemReviewsReady(estimate.toObject(), session);
      estimate.assignedManagerId = manager._id;
      estimate.assignedDesignerId = designer._id;
      await fenceCollaborativeEstimate(estimate, session);
      estimate.set(estimateCommercialStatusFields(estimate, "pending_designer_approval"));
      estimate.reviews.push({ actorId: req.authenticatedUser!.id, action: "designer_assigned", note: designer.name, occurredAt });
      estimate.notifications.push({ recipientEmail: designer.email, recipientRole: "designer", event: "estimate_approval_assigned", status: "queued", queuedAt: occurredAt });
      await estimate.save({ session });
      await audit.appendInMongoTransaction({
        actorId: req.authenticatedUser!.id,
        action: "estimate_designer_assigned",
        entityType: "estimate",
        entityId: String(estimate._id),
        occurredAt: occurredAt.toISOString(),
        oldValues: { status: "pending_manager_assignment" },
        newValues: { status: "pending_designer_approval", designerId: String(designer._id), managerId: String(manager._id) }
      }, session);
      responseEstimate = estimate.toObject();
    });
    if (!responseEstimate) throw new Error("Estimate assignment transaction did not complete.");
    res.json({ data: await presentEstimateInHouseResponse(mapEstimate(responseEstimate)) });
  } catch (error) { next(error); } });

  router.post("/estimates/:estimateId/designer-decision", protectedRoute, requireOperation("POST /estimates/:estimateId/designer-decision"), validateBody(decisionSchema), async (req, res, next) => { try {
    const savedEstimate = await withMongoTransaction(async (session) => {
      const estimate = await EstimateModel.findOne({ _id: req.params.estimateId, ...commercialStatusQuery("pending_designer_approval"), assignedDesignerId: req.authenticatedUser!.id }).session(session);
      if (!estimate) throw new ApiError(409, "ESTIMATE_NOT_REVIEWABLE", "This estimate is not assigned to you for review.");
      await fenceCollaborativeEstimate(estimate, session);
      if (req.body.decision === "approve") await assertEstimateItemReviewsReady(estimate.toObject(), session);
      estimate.set(estimateCommercialStatusFields(estimate, req.body.decision === "approve" ? "ready_for_client" : "designer_changes_requested"));
      estimate.reviews.push({ actorId: req.authenticatedUser!.id, action: req.body.decision === "approve" ? "designer_approved" : "designer_changes_requested", note: req.body.note, occurredAt: new Date() });
      await estimate.save({ session });
      return estimate.toObject();
    });
    res.json({ data: await presentEstimateInHouseResponse(mapEstimate(savedEstimate)) });
  } catch (error) { next(error); } });

  router.post("/estimates/:estimateId/send-client", protectedRoute, requireOperation("POST /estimates/:estimateId/send-client"), async (req, res, next) => { try {
    const estimate = await EstimateModel.findOne({ _id: req.params.estimateId, ...commercialStatusQuery("ready_for_client") });
    if (estimate && !canStaffEditEstimate(req.authenticatedUser!, estimate)) throw estimateNotFound();
    if (estimate && isCollaborativeEstimate(estimate) && req.body?.expectedVersion !== estimate.version) throw new ApiError(409, "ESTIMATE_VERSION_CONFLICT", "Refresh the estimate before sending it.");
    if (!estimate) throw new ApiError(409, "ESTIMATE_NOT_READY", "Complete required approvals before sending this estimate.");
    const revisionReason = readQuotationRevisionReason(req.body?.revisionReason, estimate);
    assertEstimateReadyToSubmit(estimate.lineItems);
    const sourceLead = await LeadModel.findById(estimate.leadId).select("stage").lean();
    if (sourceLead) assertLeadOpenForEstimate(sourceLead);
    const published = await publication.publishEstimateToClient({
      estimateId: String(estimate._id),
      leadId: String(estimate.leadId),
      actorId: req.authenticatedUser!.id,
      expectedEstimateVersion: Number(estimate.version),
      expectedStatus: "ready_for_client",
      approveSales: req.body?.approveSales === true,
      revisionReason
    });
    res.json({
      data: { ...published.estimate, clientReview: published.clientReview }
    });
  } catch (error) { next(error); } });

  router.get("/client/estimates", protectedRoute, requireOperation("GET /client/estimates"), async (req, res, next) => { try {
    res.json({ data: await reviews.listClientEstimates(req.authenticatedUser!) });
  } catch (error) { next(error); } });

  router.get("/client/estimates/:estimateId/pdf", protectedRoute, requireOperation("GET /client/estimates/:estimateId/pdf"), async (req, res, next) => { try {
    const actor = req.authenticatedUser!;
    const [estimate] = await reviews.listClientEstimates(actor, String(req.params.estimateId));
    if (!estimate) throw estimateNotFound();
    if (req.query.roundId === undefined && estimate.currentFurnitureVisitQuote) {
      const { snapshot, estimateVersion } = estimate.currentFurnitureVisitQuote;
      const generated = await estimatePdf.generate({ ...snapshot, id: estimate.id, version: estimateVersion, status: "client_approved",
        includedPayablesPaise: snapshot.lineItems.filter((line: { included: boolean }) => line.included)
          .map((line: { taxInclusiveAmountPaise: number }) => line.taxInclusiveAmountPaise),
        lead: { clientName: snapshot.clientName, clientEmail: actor.email, projectName: snapshot.projectName, location: snapshot.location }
      }, { profile: "compact_client_delivery" });
      const [latest] = await reviews.listClientEstimates(actor, String(req.params.estimateId));
      if (!latest?.currentFurnitureVisitQuote ||
        quotationSnapshotDigest(latest.currentFurnitureVisitQuote) !== quotationSnapshotDigest(estimate.currentFurnitureVisitQuote))
        throw new ApiError(409, "ESTIMATE_VERSION_CONFLICT", "The estimate changed while its PDF was generated.");
      res.set("Cache-Control", "private, no-store").set("X-Content-Type-Options", "nosniff");
      sendDownload(res, { ...generated, mimeType: "application/pdf" });
      return;
    }
    const roundId = z.string().trim().min(1).safeParse(req.query.roundId);
    if (!roundId.success) throw new ApiError(400, "ESTIMATE_REVIEW_ROUND_REQUIRED", "Refresh the estimate before downloading its PDF.");
    if (!estimate.estimation && (!estimate.publishedReview || estimate.publishedReview.id !== roundId.data)) {
      throw new ApiError(409, "ESTIMATE_NOT_REVIEWABLE", "The submitted estimate changed. Refresh before downloading its PDF.");
    }
    if (estimate.estimation && !await EstimateClientReviewRoundModel.exists({ _id: roundId.data, estimateId: req.params.estimateId })) {
      throw estimateNotFound();
    }
    const download = await reviews.readClientPdf(actor, roundId.data);
    sendDownload(res, download);
  } catch (error) { next(error); } });

  router.post("/client/estimates/:estimateId/decision", protectedRoute, requireOperation("POST /client/estimates/:estimateId/decision"), validateBody(clientDecisionSchema), async (req, res, next) => { try {
    const actor = req.authenticatedUser!;
    const estimateId = String(req.params.estimateId);
    const estimate = await EstimateModel.findOne({ _id: estimateId }).lean();
    if (!estimate) throw estimateNotFound();
    await requireEstimateClientMembership(actor, estimate);
    const lead = await LeadModel.findById(estimate.leadId).lean();
    if (
      !lead ||
      normalizeEmail(String(lead.clientEmail)) !== normalizeEmail(actor.email)
    ) {
      throw estimateNotFound();
    }
    await decisions.decide({
      estimateId,
      round: { id: req.body.reviewRoundId, expectedVersion: req.body.reviewRoundVersion },
      decision: req.body.decision,
      note: req.body.note,
      context: { source: "client_portal", actor, proof: null }
    });
    const [published] = await reviews.listClientEstimates(actor, estimateId);
    if (!published) throw estimateNotFound();
    res.json({ data: await presentEstimateInHouseResponse(published) });
  } catch (error) { next(error); } });
  return router;
}

function mapEstimate(value: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!value) return null;
  const { _id, proposalScope: _proposalScope, designerDraftContext: _designerDraftContext, salesRevisionRequest: _salesRevisionRequest,
    pendingDesignerAddition: _pendingDesignerAddition, salesPlanFurniture: _salesPlanFurniture, ...estimate } = value;
  const selectedMainBasketIds = Array.isArray(estimate.selectedMainBasketIds)
    ? estimate.selectedMainBasketIds as string[] : [];
  const savedBasketClassifications = Array.isArray(estimate.selectedMainBasketClassifications)
    ? estimate.selectedMainBasketClassifications as Array<{ mainBasketId: string; classification: string }> : [];
  const savedClassificationsById = new Map(savedBasketClassifications.map((entry) =>
    [entry.mainBasketId, entry.classification]));
  return {
    ...estimate,
    id: _id ?? value.id,
    status: effectiveCommercialStatus(estimate),
    selectedMainBasketClassifications: selectedMainBasketIds.map((mainBasketId) => ({
      mainBasketId,
      classification: savedClassificationsById.get(mainBasketId) === "special" ? "special" : "standard"
    })),
    lineItems: Array.isArray(estimate.lineItems) ? estimate.lineItems.map((line) => {
      const item = line as Record<string, unknown>;
      return item.source === "configuration"
        ? { ...item, classification: item.classification === "special" ? "special" : "standard" }
        : item;
    }) : estimate.lineItems
  };
}
function estimateNotFound() { return new ApiError(404, "ESTIMATE_NOT_FOUND", "Estimate not found."); }

function isEditableEstimateStatus(status: unknown): boolean {
  return status === "draft" || status === "designer_changes_requested" || status === "client_changes_requested";
}

function currentConfiguredFields(source: {
  line: EstimatorCatalogueLine;
  mainBasketName: string;
  subBasketName: string | null;
}, modeTier: KnowledgeModeTier = "signature") {
  return {
    modeTier,
    designRules: source.line.designRules,
    designRulesDigest: source.line.designRulesDigest,
    estimateNotes: source.line.estimateNotes,
    itemType: source.line.itemType,
    clientVisible: source.line.clientVisible,
    dimensionsMandatory: source.line.dimensionsMandatory,
    dimensionRule: source.line.dimensionRule,
    mainBasketId: source.line.basketId,
    subBasketId: source.line.subBasketId,
    mainLineId: source.line.mainLineId,
    revisionId: source.line.revisionId,
    sourceItemStatus: source.line.itemStatus,
    sourceRevisionStatus: source.line.revisionStatus,
    sourceItemVersion: source.line.itemVersion,
    sourceRevisionVersion: source.line.revisionVersion,
    uomId: source.line.uom.id,
    uomCode: source.line.uom.code,
    uomDecimalScale: source.line.uom.decimalScale,
    mainBasketName: source.mainBasketName,
    subBasketName: source.subBasketName,
    mainLineName: source.line.name,
    uomName: source.line.uom.name,
    unit: source.line.uom.name
  };
}

async function assertEstimateCurrentConfiguration(
  estimate: { lineItems?: unknown; rooms?: unknown },
  session?: mongoose.ClientSession
): Promise<void> {
  const saved = Array.isArray(estimate.lineItems)
    ? estimate.lineItems.filter((line): line is Record<string, unknown> =>
      line && typeof line === "object" && line.source === "configuration") : [];
  if (saved.length === 0) return;
  const current = await resolveEstimatorCatalogueLines(saved.map((line) => String(line.mainLineId)), session);
  const currentRows = applicableRowsForEstimateSubmission(saved, estimate.rooms, current);
  if (session) await fenceEstimateInHouseComponentReferences(currentRows, current, session);
  for (const line of currentRows) {
    const source = current.get(String(line.mainLineId));
    if (!source) {
      throw new ApiError(409, "ESTIMATE_CONFIGURATION_UNAVAILABLE",
        "This Main Line has no current Configuration. Correct it before submitting the estimate.");
    }
    const modeTier = line.modeTier ?? "signature";
    const tierPricing = estimatorCatalogueTierPricing(source.line, modeTier);
    const custom = isCustomCostLine(line);
    const fields = currentConfiguredFields(source, modeTier as KnowledgeModeTier);
    if (Object.entries(fields).some(([field, value]) => !["designRules", "designRulesDigest", "estimateNotes", "dimensionRule"].includes(field) &&
      (field === "clientVisible" ? line[field] !== false : field === "dimensionsMandatory" ? line[field] === true : field === "modeTier" ? line[field] ?? "signature" : line[field]) !== value) ||
      source.line.dimensionsMandatory && !estimateDimensionRulesEqual(line.dimensionRule, source.line.dimensionRule) ||
      line.included === true && !estimateLineDimensionsValid(line) ||
      designRulesDigest(line.designRules) !== source.line.designRulesDigest ||
      JSON.stringify(line.estimateNotes ?? []) !== JSON.stringify(source.line.estimateNotes) ||
      !tierPricing || !custom && (line.pricingBasis === ESTIMATE_COMPONENT_PRICING_BASIS
        ? !await currentEstimateComponentPricingMatches(line, source, session)
        : line.included !== false && !currentEstimateLineRateMatches(line, tierPricing, source.line.uom.decimalScale))) {
      throw new ApiError(409, "ESTIMATE_CONFIGURATION_CHANGED",
        "Configuration changed. Save the estimate with its current Main Line values before continuing.");
    }
  }
}

async function fenceEstimateConfigurationDependencies(lines: unknown, session: mongoose.ClientSession): Promise<void> {
  const configured = Array.isArray(lines) ? lines.filter((line): line is Record<string, unknown> =>
    line && typeof line === "object" && line.source === "configuration") : [];
  const ids = (field: "mainBasketId" | "subBasketId" | "uomId" | "mainLineId", optional = false) => {
    const values = configured.map((line) => line[field]);
    if (values.some((value) => !(optional && value === null) && (typeof value !== "string" || !value))) {
      throw new ApiError(409, "ESTIMATE_CONFIGURATION_UNAVAILABLE", "A configured Main Line dependency is unavailable.");
    }
    return [...new Set(values.filter((value): value is string => typeof value === "string"))].sort();
  };
  for (const id of ids("mainBasketId")) {
    const locked = await AiEstimatorKnowledgeBasketModel.findOneAndUpdate(
      { _id: id, status: { $in: ["active", "inactive"] } },
      { $inc: { dependencyEpoch: 1 } },
      { session, returnDocument: "after", runValidators: true, timestamps: false }
    ).select({ _id: 1 }).lean().exec();
    if (!locked) throw new ApiError(409, "ESTIMATE_CONFIGURATION_UNAVAILABLE", "A configured Main Basket is unavailable.");
  }
  for (const id of ids("subBasketId", true)) {
    const locked = await AiEstimatorKnowledgeSubBasketModel.findOneAndUpdate(
      { _id: id },
      { $inc: { dependencyEpoch: 1 } },
      { session, returnDocument: "after", runValidators: true, timestamps: false }
    ).select({ _id: 1 }).lean().exec();
    if (!locked) throw new ApiError(409, "ESTIMATE_CONFIGURATION_UNAVAILABLE", "A configured Sub Basket is unavailable.");
  }
  for (const id of ids("uomId")) {
    const locked = await AiEstimatorKnowledgeUomModel.findOneAndUpdate(
      { _id: id, status: { $in: ["active", "inactive"] } },
      { $inc: { dependencyEpoch: 1 } },
      { session, returnDocument: "after", runValidators: true, timestamps: false }
    ).select({ _id: 1 }).lean().exec();
    if (!locked) throw new ApiError(409, "ESTIMATE_CONFIGURATION_UNAVAILABLE", "A configured UOM is unavailable.");
  }
  for (const id of ids("mainLineId")) {
    const locked = await AiEstimatorKnowledgeMainLineModel.findOneAndUpdate(
      { _id: id, status: { $in: ["active", "draft", "inactive"] } },
      { $inc: { dependencyEpoch: 1 } },
      { session, returnDocument: "after", runValidators: true, timestamps: false }
    ).select({ _id: 1 }).lean().exec();
    if (!locked) {
      throw new ApiError(409, "ESTIMATE_CONFIGURATION_UNAVAILABLE", "A configured Main Line is unavailable.");
    }
  }
}

function estimatePriceReadOnly(): ApiError {
  return new ApiError(400, "ESTIMATE_PRICE_READ_ONLY", "Estimation prices are set in Configuration. Choose an available configured price.");
}

function savedConfiguredSnapshot(prior: Record<string, unknown>): {
  line: Omit<EstimatorCatalogueLine, "itemStatus" | "revisionStatus" | "itemVersion" | "revisionVersion" | "inHouseBaseRatePaise" | "modeBaseRatesPaise" | "applicableTiers" | "tierPricing" | "dimensionsMandatory" | "dimensionRule" | "hasConfiguredBasePrice" | "basePriceAvailability" | "showByDefault">;
  mainBasketName: string; subBasketName: string | null;
} {
  const strings = ["mainBasketId", "mainLineId", "revisionId", "uomId",
    "uomCode", "mainBasketName", "mainLineName", "uomName"] as const;
  const itemType = prior.itemType === "temporary" ? "temporary" :
    prior.itemType == null || prior.itemType === "main_line" ? "main_line" : null;
  const hasSubBasket = typeof prior.subBasketId === "string" && Boolean(prior.subBasketId) &&
    typeof prior.subBasketName === "string" && Boolean(prior.subBasketName);
  const directTemporary = itemType === "temporary" &&
    prior.subBasketId === null && prior.subBasketName === null;
  if (strings.some((field) => typeof prior[field] !== "string" || !prior[field]) ||
    !isKnowledgeModeTier(prior.modeTier ?? "signature") || !itemType || (!hasSubBasket && !directTemporary) ||
    !Number.isInteger(prior.uomDecimalScale) || Number(prior.uomDecimalScale) < 0 || Number(prior.uomDecimalScale) > 3) {
    throw new ApiError(409, "ESTIMATE_LINE_SNAPSHOT_INVALID", "This saved line needs review before it can be edited.");
  }
  return {
    mainBasketName: String(prior.mainBasketName),
    subBasketName: directTemporary ? null : String(prior.subBasketName),
    line: {
      designRules: normalizeDesignRules(prior.designRules), designRulesDigest: designRulesDigest(prior.designRules),
      estimateNotes: designRuleEstimateNotes(prior.designRules),
      id: String(prior.mainLineId), mainLineId: String(prior.mainLineId),
      basketId: String(prior.mainBasketId),
      subBasketId: directTemporary ? null : String(prior.subBasketId), itemType,
      clientVisible: prior.clientVisible !== false,
      name: String(prior.mainLineName), displayOrder: 0, revisionId: String(prior.revisionId),
      uom: { id: String(prior.uomId), code: String(prior.uomCode), name: String(prior.uomName),
        decimalScale: Number(prior.uomDecimalScale) }
    }
  };
}

function configuredLineMeasurements(line: Pick<z.infer<typeof configuredEstimateLineSchema>, "dimensions" | "expectedDimensionRule" | "quantity" | "included" | "itemVersion" | "revisionVersion" | "revisionId" | "uomId">, prior: Record<string, unknown> | undefined,
  source: EstimatorCatalogueLine): { quantity: number; dimensions?: unknown; dimensionRule?: unknown } {
  const mandatory = source.dimensionsMandatory;
  if (mandatory && !source.dimensionRule) throw new ApiError(409, "ESTIMATE_DIMENSIONS_UOM_UNSUPPORTED", "This item requires a supported area UOM before its quantity can be calculated.");
  const ruleChanged = !!prior && ((prior.dimensionsMandatory === true) !== mandatory || mandatory && !estimateDimensionRulesEqual(prior.dimensionRule, source.dimensionRule));
  if (mandatory && line.dimensions !== undefined && !estimateDimensionRulesEqual(line.expectedDimensionRule, source.dimensionRule)) {
    throw new ApiError(409, "ESTIMATE_DIMENSIONS_CONFIGURATION_CHANGED", "The measurement unit or precision changed. Refresh and confirm the dimensions before saving.");
  }
  if (line.dimensions !== undefined || mandatory && line.included || ruleChanged) {
    const itemVersion = line.itemVersion ?? prior?.sourceItemVersion;
    const revisionVersion = line.revisionVersion ?? prior?.sourceRevisionVersion;
    if (line.revisionId !== source.revisionId || itemVersion !== source.itemVersion || revisionVersion !== source.revisionVersion || line.uomId !== source.uom.id) {
      throw new ApiError(409, "ESTIMATE_DIMENSIONS_CONFIGURATION_CHANGED", "The measurement configuration changed. Refresh and confirm the dimensions before saving.");
    }
  }
  let dimensions: unknown = line.dimensions;
  if (dimensions !== undefined) {
    dimensions = canonicalEstimateDimensions(dimensions);
    if (!dimensions) throw new ApiError(400, "ESTIMATE_DIMENSIONS_INVALID", "Enter positive Length, Width and Height with at most six decimal places.");
  } else if (prior?.dimensions !== undefined && (!mandatory || !ruleChanged && line.quantity === prior.quantity)) dimensions = prior.dimensions;
  if (!mandatory) return { quantity: line.quantity, ...(dimensions === undefined ? {} : { dimensions }), ...(prior?.dimensionRule ? { dimensionRule: prior.dimensionRule } : {}) };
  if (dimensions === undefined && !line.included) return { quantity: line.quantity };
  const calculated = calculateDimensionQuantity(source.dimensionRule, dimensions);
  if (!calculated) throw new ApiError(400, "ESTIMATE_DIMENSIONS_REQUIRED", "Enter valid Length, Width and Height to calculate this item's quantity.");
  return { quantity: calculated.quantity, dimensions: calculated.dimensions };
}

function scaledQuantity(quantity: number, decimalScale: number, included: boolean): number {
  if (!Number.isFinite(quantity) || quantity < 0 || (included && quantity === 0)) {
    throw new ApiError(400, "ESTIMATE_QUANTITY_INVALID", "Enter a positive quantity for each selected line.");
  }
  const decimal = String(quantity);
  if (!/^(?:0|[1-9]\d*)(?:\.\d+)?$/u.test(decimal)) {
    throw new ApiError(400, "ESTIMATE_QUANTITY_INVALID", "Enter a quantity using the configured UOM precision.");
  }
  const [whole, fraction = ""] = decimal.split(".");
  if (fraction.length > decimalScale) {
    throw new ApiError(400, "ESTIMATE_QUANTITY_INVALID", "Quantity exceeds the configured UOM precision.");
  }
  const units = Number(whole) * 10 ** decimalScale + Number(fraction.padEnd(decimalScale, "0"));
  if (!Number.isSafeInteger(units)) {
    throw new ApiError(400, "ESTIMATE_QUANTITY_INVALID", "Quantity is too large.");
  }
  return units;
}

function calculateAmountPaise(ratePaise: number, quantityUnits: number, decimalScale: number): number {
  const divisor = BigInt(10 ** decimalScale);
  const amount = (BigInt(ratePaise) * BigInt(quantityUnits) + divisor / 2n) / divisor;
  if (amount > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new ApiError(400, "ESTIMATE_AMOUNT_INVALID", "An estimate amount is too large.");
  }
  return Number(amount);
}

function assertEstimateReadyToSubmit(lines: readonly {
  source?: string; included?: boolean; ratePaise?: number | null; amountPaise?: number | null;
}[]): void {
  if (lines.some((line) => line.source === "configuration" && line.included &&
    (!Number.isSafeInteger(line.ratePaise) || !Number.isSafeInteger(line.amountPaise)) && !estimateComponentLineAmountIsValid(line))) {
    throw new ApiError(409, "ESTIMATE_INCOMPLETE", "Enter a valid selling rate for every selected item before submitting.");
  }
}

async function mapSequential<T, U>(rows: readonly T[], transform: (row: T, index: number) => Promise<U>): Promise<U[]> {
  const results: U[] = [];
  for (const [index, row] of rows.entries()) results.push(await transform(row, index));
  return results;
}

function isEstimateWriteConflict(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { code?: unknown; hasErrorLabel?: (label: string) => boolean };
  return candidate.code === 11000 || candidate.code === 112 ||
    candidate.hasErrorLabel?.("TransientTransactionError") === true;
}

async function withMongoTransaction<T>(
  operation: (session: mongoose.ClientSession) => Promise<T>
) {
  const session = await mongoose.startSession();
  try {
    let result!: T;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        await session.withTransaction(async () => {
          await createMongoRepository(session).coordinateAuthorizationMutation();
          result = await operation(session);
        });
        return result;
      } catch (error) {
        if (!(error instanceof ProjectNumberInitializationConflict)) throw error;
        if (attempt === 2) throw projectNumberStateConflict();
      }
    }
    throw projectNumberStateConflict();
  } finally {
    await session.endSession().catch(() => undefined);
  }
}
function toEstimatePdfInput(
  estimate: {
    _id: string;
    version: number;
    status: string;
    propertyType: string;
    subtotal: number;
    gst: number;
    total: number;
    subtotalPaise?: number;
    gstPaise?: number;
    totalPaise?: number;
    roundOffPaise?: number;
    pmcPaymentSummary?: EstimatePdfInput["pmcPaymentSummary"];
    lineItems: EstimatePdfInput["lineItems"];
  },
  lead: {
    clientName: string;
    clientEmail: string;
    projectName: string;
    location: string;
  },
  proposal: EstimateProposalMetadata
): EstimatePdfInput {
  return {
    proposal, provisional: true,
    id: estimate._id,
    version: estimate.version,
    status: estimate.status,
    propertyType: estimate.propertyType,
    subtotal: estimate.subtotal,
    gst: estimate.gst,
    total: estimate.total,
    ...(estimate.subtotalPaise !== undefined ? { subtotalPaise: estimate.subtotalPaise } : {}),
    ...(estimate.gstPaise !== undefined ? { gstPaise: estimate.gstPaise } : {}),
    ...(estimate.totalPaise !== undefined ? { totalPaise: estimate.totalPaise } : {}),
    ...(estimate.roundOffPaise !== undefined ? { roundOffPaise: estimate.roundOffPaise } : {}),
    ...(estimate.pmcPaymentSummary === undefined ? {} : { pmcPaymentSummary: estimate.pmcPaymentSummary }),
    lineItems: estimate.lineItems,
    lead: {
      clientName: lead.clientName,
      clientEmail: lead.clientEmail,
      projectName: lead.projectName,
      location: lead.location
    }
  };
}

function commercialStatusQuery(status: string | { $in: string[] }): Record<string, unknown> {
  return { $or: [{ "estimation.workflowVersion": { $in: [2, 3] }, "estimation.status": status }, { "estimation.workflowVersion": { $nin: [2, 3] }, status }] };
}
