import { z } from "zod";
import { canonicalizeScaledDecimal, multiplyMoneyByQuantity, parseScaledDecimal } from "./ai-estimator-knowledge-calculation.js";
import { DESIGN_SIGNOFF_DECLARATION_VERSION, designSignoffDigest } from "./design-signoff.js";
import { MAX_FINANCE_AMOUNT_PAISE } from "./project-finance.js";
import { ApiError } from "../middleware/errors.js";
import type { MaterialDemandSnapshot } from "./material-demand.js";

export const MATERIAL_SIGNOFF_ACTIONS = ["save_draft", "submit_requirements", "request_clarification", "submit_review", "decide", "withdraw",
  "save_checklist", "submit_checklist", "acknowledge_checklist"] as const;
export type MaterialSignoffAction = (typeof MATERIAL_SIGNOFF_ACTIONS)[number];
export const MATERIAL_SIGNOFF_STATUSES = [
  "draft", "pending_designer_signoff", "pending_procurement_review", "procurement_clarification_required",
  "pending_designer_approval", "returned_to_procurement", "approved_for_procurement", "rejected", "cancelled"
] as const;
export type MaterialSignoffStatus = (typeof MATERIAL_SIGNOFF_STATUSES)[number];
export type MaterialSignoffStage = "designer" | "procurement" | "approval";
export type MaterialSignoffAnswers = Record<string, unknown>;

const id = z.string().trim().min(1).max(300);
const answer = z.union([z.string().max(6000), z.number().finite(), z.boolean(), z.array(z.string().max(300)).max(100), z.null()]);
const answers = z.record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,89}$/u), answer).superRefine((value, context) => {
  if (Object.keys(value).length > 100) context.addIssue({ code: z.ZodIssueCode.custom, message: "Too many answers." });
});
const commandFields = {
  expectedVersion: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  sourceDigest: z.string().regex(/^[a-f0-9]{64}$/u),
  idempotencyKey: z.string().regex(/^[a-zA-Z0-9_-]{8,120}$/u)
};
const remarks = z.string().trim().min(1).max(2000);
const draftItems = z.array(z.object({ key: id, answers,
  manualQuantity: z.string().trim().regex(/^\d{1,9}(?:\.\d{1,3})?$/u).optional(),
  manualUnit: z.string().trim().min(1).max(40).optional()
}).strict()).min(1).max(100);
export const materialSignoffCommandSchema = z.discriminatedUnion("action", [
  z.object({ ...commandFields, action: z.literal("save_draft"), items: draftItems }).strict(),
  z.object({ ...commandFields, action: z.literal("submit_requirements"), items: draftItems, remarks: remarks.optional() }).strict(),
  z.object({ ...commandFields, action: z.literal("save_checklist"), answers }).strict(),
  z.object({ ...commandFields, action: z.literal("submit_checklist"), answers }).strict(),
  z.object({ ...commandFields, action: z.literal("acknowledge_checklist"), submittedVersion: z.number().int().positive().max(Number.MAX_SAFE_INTEGER) }).strict(),
  z.object({ ...commandFields, action: z.literal("request_clarification"), itemKey: id, remarks }).strict(),
  z.object({ ...commandFields, action: z.literal("submit_review"), itemKey: id, answers }).strict(),
  z.object({ ...commandFields, action: z.literal("decide"), itemKey: id, answers,
    decision: z.enum(["approve", "reject", "clarify"]), remarks: remarks.optional() }).strict(),
  z.object({ ...commandFields, action: z.literal("withdraw"), itemKey: id, remarks }).strict()
]);
export type MaterialSignoffCommand = z.infer<typeof materialSignoffCommandSchema>;

export interface MaterialSignoffSourceItem {
  key: string;
  sourceLineItemKey: string;
  mainLineId: string;
  mainBasketId?: string;
  mainBasketName?: string;
  basketName?: string;
  mainLineName?: string;
  subBasketId?: string;
  subBasketName?: string;
  materialItemId: string;
  materialRevisionId: string;
  materialTypeId?: string;
  materialTypeName?: string;
  description: string;
  brandId?: string;
  brandName?: string;
  specification?: Array<{ label: string; value: string; unit?: string }>;
  requiredQuantity: string;
  unit: string;
  packQuantity?: string | null;
  orderPacks?: string | null;
  demandSnapshot?: MaterialDemandSnapshot;
  approvedUnitPricePaise?: number | null;
  targetDeliveryDate?: string;
  manual?: boolean;
}

export type MaterialSignoffAlternative = Pick<MaterialSignoffSourceItem, "mainLineId" | "materialItemId" | "materialRevisionId" |
  "materialTypeId" | "materialTypeName" | "description" | "brandId" | "brandName" | "specification" | "unit"> & {
    id: string;
    itemKeys?: string[];
    specificationDefinitionId?: string | null;
    qualityRequirements?: MaterialDemandSnapshot["qualityRequirements"];
  };

export interface MaterialSignoffOptions {
  brands: { id: string; label: string }[];
  materials: { id: string; label: string; itemKeys?: string[] }[];
  vendors: { id: string; label: string; itemKeys?: string[] }[];
}

export interface MaterialSignoffSource {
  status: "available" | "unavailable" | "historical";
  digest?: string;
  approvalDigest?: string;
  reason?: string;
  projectName?: string;
  estimateId?: string;
  designerId?: string;
  designerName?: string;
  procurementId?: string;
  procurementName?: string;
  procurementTaskId?: string;
  procurementTaskVersion?: number;
  items: MaterialSignoffSourceItem[];
  manualCandidates?: MaterialSignoffSourceItem[];
  handoverRequired?: boolean;
  projectChecklistEnabled?: boolean;
  options: MaterialSignoffOptions;
  alternatives?: MaterialSignoffAlternative[];
}

export interface MaterialSignoffProposal {
  materialItemId: string;
  materialRevisionId: string;
  description: string;
  brandId?: string;
  brandName?: string;
  specification?: MaterialSignoffSourceItem["specification"];
  materialTypeName?: string;
  specificationDefinitionId?: string | null;
  vendorId: string;
  vendorName: string;
  quantity: string;
  unit: string;
  unitPricePaise: number;
  totalPaise: number;
  originalUnitPricePaise?: number;
  originalTotalPaise?: number;
  variationPaise?: number;
  variationBps?: number;
  deliveryDate: string;
  feasible: boolean;
  materialChanged: boolean;
  brandChanged: boolean;
  brandExceptionReasonRequired: boolean;
  specificationChanged: boolean;
  quantityChanged: boolean;
  priceReviewRequired: boolean;
  sampleRequired: boolean;
}

const QUANTITY_SCALE = 18;
function invalid(message: string, questionId: string): never {
  throw new ApiError(400, "INVALID_MATERIAL_SIGNOFF_ANSWERS", message, { [questionId]: message });
}

function readPositiveQuantity(raw: unknown, id: string): { value: string; scaled: bigint } {
  if (typeof raw !== "number" && typeof raw !== "string") invalid("Enter a valid quantity.", id);
  const value = String(raw);
  try {
    const scaled = parseScaledDecimal(value, QUANTITY_SCALE);
    if (scaled <= 0n) invalid("Quantity must be greater than zero.", id);
    return { value: canonicalizeScaledDecimal(value, QUANTITY_SCALE), scaled };
  } catch {
    invalid("Enter a valid quantity with up to eighteen decimal places.", id);
  }
}

export function materialSignoffCostPaise(rawPrice: unknown, rawQuantity: unknown): number {
  if (typeof rawPrice !== "number" || !Number.isSafeInteger(rawPrice) || rawPrice < 0 || rawPrice > MAX_FINANCE_AMOUNT_PAISE) {
    invalid("Enter a valid INR unit price.", "P10");
  }
  const { value: quantity } = readPositiveQuantity(rawQuantity, "P09");
  try {
    const total = multiplyMoneyByQuantity(rawPrice, quantity, QUANTITY_SCALE);
    if (total <= MAX_FINANCE_AMOUNT_PAISE) return total;
  } catch {
    // Report the same supported range for calculation overflow and input limits.
  }
  invalid("The material total is outside the supported range.", "P10");
}

export function materialSignoffItemDigest(source: MaterialSignoffSource, item: MaterialSignoffSourceItem) {
  return designSignoffDigest({ version: DESIGN_SIGNOFF_DECLARATION_VERSION, approval: source.approvalDigest ?? source.digest, item });
}

export function eligibleMaterialAlternatives(source: MaterialSignoffSource, baseline: MaterialSignoffSourceItem) {
  return (source.alternatives ?? []).filter(option => option.mainLineId === baseline.mainLineId &&
    option.unit === baseline.unit && (option.itemKeys === undefined || option.itemKeys.includes(baseline.key)));
}

export function buildMaterialSignoffProposal(
  baseline: MaterialSignoffSourceItem,
  source: MaterialSignoffSource,
  designer: MaterialSignoffAnswers,
  answers: MaterialSignoffAnswers
): MaterialSignoffProposal {
  const vendor = source.options.vendors.find(option => option.id === answers.P13 &&
    (option.itemKeys === undefined || option.itemKeys.includes(baseline.key)));
  if (!vendor) invalid("Select a currently approved vendor.", "P13");
  const { value: quantity, scaled } = readPositiveQuantity(answers.P09, "P09");
  if ((quantity.split(".")[1]?.length ?? 0) > 3) invalid("Use at most three decimal places for the proposed order quantity.", "P09");
  const { scaled: required } = readPositiveQuantity(baseline.requiredQuantity, "P09");
  if (scaled > required) invalid("Proposed procurement quantity cannot exceed the material requirement.", "P09");
  if (answers.P03 === "partial" || answers.P01 === "partial") {
    const available = readPositiveQuantity(answers.P03_available_quantity, "P03_available_quantity");
    const pending = readPositiveQuantity(answers.P03_pending_quantity, "P03_pending_quantity");
    if (available.scaled + pending.scaled !== required || scaled > available.scaled) {
      invalid("Available and pending quantities must add up to the requirement, and this proposal cannot exceed available quantity.", "P03_available_quantity");
    }
  }

  const unitPricePaise = answers.P10;
  if (typeof unitPricePaise !== "number" || !Number.isSafeInteger(unitPricePaise) || unitPricePaise < 0 || unitPricePaise > MAX_FINANCE_AMOUNT_PAISE) {
    invalid("Enter a valid INR unit price.", "P10");
  }
  const deliveryDate = answers.P12;
  if (typeof deliveryDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/u.test(deliveryDate) ||
    !Number.isFinite(Date.parse(deliveryDate)) || new Date(deliveryDate).toISOString().slice(0, 10) !== deliveryDate) {
    invalid("Select the proposed delivery date.", "P12");
  }
  let material: Omit<MaterialSignoffAlternative, "id"> = baseline;
  if (answers.P14 === true) {
    const alternative = answers.P16;
    const candidates = eligibleMaterialAlternatives(source, baseline).filter(option =>
      option.id === alternative || typeof alternative === "string" && alternative === `brand:${option.brandId}`);
    if (candidates.length !== 1) invalid("Select one configured alternative with a comparable material unit.", "P16");
    material = candidates[0]!;
  }

  const proposedSpecification = typeof answers.P16_specification === "string" ? answers.P16_specification.trim() : "";
  const specification = proposedSpecification ? [...(material.specification ?? []), { label: "Proposed change", value: proposedSpecification }] : material.specification;
  const approvedUnit = baseline.approvedUnitPricePaise;
  const originalUnitPricePaise = typeof approvedUnit === "number" && Number.isSafeInteger(approvedUnit) &&
    approvedUnit >= 0 && approvedUnit <= MAX_FINANCE_AMOUNT_PAISE ? approvedUnit : undefined;
  const materialChanged = material.materialItemId !== baseline.materialItemId;
  const brandChanged = material.brandId !== baseline.brandId;
  const brandExceptionReasonRequired = brandChanged && (designer.D03 === "mandatory" || designer.D04 !== true ||
    !(Array.isArray(designer.D05) && designer.D05.includes(material.brandId)));
  const specificationChanged = designSignoffDigest(specification ?? []) !== designSignoffDigest(baseline.specification ?? []);
  if (answers.P14 === true && !materialChanged && !brandChanged && !specificationChanged) invalid("The selected alternative does not differ from the approved material.", "P16");
  if (answers.P04 !== "exact" && !specificationChanged) invalid("Describe the proposed specification change.", "P16_specification");

  const totalPaise = materialSignoffCostPaise(unitPricePaise, quantity);
  let originalTotalPaise: number | undefined;
  try {
    if (originalUnitPricePaise !== undefined) originalTotalPaise = multiplyMoneyByQuantity(originalUnitPricePaise, quantity, QUANTITY_SCALE);
    if ((originalTotalPaise ?? 0) > MAX_FINANCE_AMOUNT_PAISE) throw new Error("Exceeded finance limit");
  } catch {
    invalid("The material total is outside the supported range.", "P10");
  }
  const variationPaise = originalTotalPaise === undefined ? undefined : totalPaise - originalTotalPaise;
  const variationBpsValue = originalUnitPricePaise
    ? (BigInt(unitPricePaise - originalUnitPricePaise) * 10_000n) / BigInt(originalUnitPricePaise) : undefined;
  const variationBps = variationBpsValue === undefined || !Number.isSafeInteger(Number(variationBpsValue)) ? undefined : Number(variationBpsValue);
  const direction = originalUnitPricePaise === undefined ? "unavailable" : unitPricePaise > originalUnitPricePaise ? "increase"
    : unitPricePaise < originalUnitPricePaise ? "decrease" : "none";
  if (answers.P08 !== direction) invalid("Price variation must match the comparable approved and proposed unit prices.", "P08");

  const sampleRequired = designer.D09 === true;
  const feasible = answers.P05 === true && answers.P06 === "yes" && answers.P03 !== "unavailable" &&
    ((answers.P01 !== "unavailable" && answers.P02 !== "unavailable") || answers.P14 === true) &&
    (!baseline.targetDeliveryDate || deliveryDate <= baseline.targetDeliveryDate) &&
    (!sampleRequired || answers.P20_sample_verified === true);
  return {
    materialItemId: material.materialItemId, materialRevisionId: material.materialRevisionId, description: material.description,
    brandId: material.brandId, brandName: material.brandName, specification,
    materialTypeName: material.materialTypeName, specificationDefinitionId: answers.P14 === true
      ? material.specificationDefinitionId ?? null : baseline.demandSnapshot?.specificationDefinitionId,
    vendorId: vendor.id, vendorName: vendor.label,
    quantity, unit: material.unit, unitPricePaise, totalPaise, originalUnitPricePaise, originalTotalPaise, variationPaise, variationBps,
    deliveryDate, feasible, materialChanged, brandChanged, brandExceptionReasonRequired, specificationChanged, quantityChanged: scaled !== required,
    priceReviewRequired: direction !== "none" || answers.P07 === false, sampleRequired
  };
}

export function approvedMaterialTotal(item: MaterialSignoffSourceItem): number | undefined {
  if (item.approvedUnitPricePaise === undefined || item.approvedUnitPricePaise === null) return undefined;
  try {
    return multiplyMoneyByQuantity(item.approvedUnitPricePaise, item.requiredQuantity, QUANTITY_SCALE);
  } catch {
    return undefined;
  }
}

export function needsMaterialDesignerDecision(proposal: MaterialSignoffProposal, answers: MaterialSignoffAnswers) {
  return !proposal.feasible || proposal.materialChanged || proposal.brandChanged || proposal.specificationChanged || proposal.quantityChanged ||
    proposal.priceReviewRequired || answers.P14 === true;
}

export function materialSignoffStatus(statuses: readonly MaterialSignoffStatus[]): MaterialSignoffStatus {
  if (!statuses.length) return "draft";
  if (statuses.every(status => status === "approved_for_procurement")) return "approved_for_procurement";
  const actionable: MaterialSignoffStatus[] = ["procurement_clarification_required", "pending_designer_approval",
    "returned_to_procurement", "pending_procurement_review", "pending_designer_signoff"];
  return actionable.find(status => statuses.includes(status))
    ?? (statuses.some(status => status === "draft" || status === "approved_for_procurement") ? "draft"
      : statuses.includes("rejected") ? "rejected" : "cancelled");
}
