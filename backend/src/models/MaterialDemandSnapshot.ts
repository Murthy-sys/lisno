import { materialItemDetailsSchema } from "../domain/ai-estimator-knowledge-material.js";
import { MATERIAL_VERIFICATION_ROLES } from "../domain/material-verification.js";
import { Schema } from "./mongoose.js";

const required = { type: String, required: true };
const optional = { type: String, default: null };
const flag = { type: Boolean, required: true };
const specificationEntry = new Schema({ label: required, value: required, unit: String }, { _id: false, strict: "throw" });

const configuredUnit = new Schema({
  id: required, name: required, code: required, decimalScale: { type: Number, min: 0, max: 3, required: true },
  dimension: String, baseFactor: String
}, { _id: false, strict: "throw" });

export const materialDemandSnapshotSchema = new Schema({
  materialItemId: required,
  materialSignoffItemKey: { type: String, match: /^[a-f0-9]{64}$/u },
  approvedMaterialVendorId: String,
  approvedMaterialDeliveryDate: { type: String, match: /^\d{4}-\d{2}-\d{2}$/u },
  approvedMaterialUnitPricePaise: { type: Number, min: 0, validate: Number.isSafeInteger },
  revisionId: required,
  specificationDefinitionId: optional,
  description: required,
  brandName: String,
  materialTypeName: String,
  specification: { type: [specificationEntry], default: undefined },
  approvedWorkQuantity: required,
  workUomId: required,
  unitsPerWorkUnit: required,
  materialUnit: required,
  requiredQuantity: required,
  packSize: optional,
  packQuantity: optional,
  materialUnitSnapshot: { type: configuredUnit, default: undefined },
  packUnitSnapshot: { type: configuredUnit, default: undefined },
  qualityRequirements: { type: Schema.Types.Mixed, default: undefined,
    validate: (value: unknown) => materialItemDetailsSchema.shape.quality.safeParse(value).success },
  orderPacks: optional,
  verificationBeforeDelivery: flag,
  verificationAfterDelivery: flag,
  verificationPolicyVersion: { type: Number, enum: [1], default: undefined },
  beforeDeliveryResponsibleRoles: { type: [String], enum: MATERIAL_VERIFICATION_ROLES, default: undefined },
  afterDeliveryResponsibleRoles: { type: [String], enum: MATERIAL_VERIFICATION_ROLES, default: undefined }
}, { _id: false, strict: "throw" });

export const materialDemandSnapshotList = { type: [materialDemandSnapshotSchema], default: undefined,
  immutable: true, validate: (value: unknown[]) => value.length <= 100 };
