import { Schema } from "./mongoose.js";

const required = { type: String, required: true };
const optional = { type: String, default: null };
const flag = { type: Boolean, required: true };
const specificationEntry = new Schema({ label: required, value: required, unit: String }, { _id: false, strict: "throw" });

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
  orderPacks: optional,
  verificationBeforeDelivery: flag,
  verificationAfterDelivery: flag
}, { _id: false, strict: "throw" });

export const materialDemandSnapshotList = { type: [materialDemandSnapshotSchema], default: undefined,
  immutable: true, validate: (value: unknown[]) => value.length <= 100 };
