import { MAX_FINANCE_AMOUNT_PAISE } from "../domain/project-finance.js";
import { model, models, Schema } from "./mongoose.js";

const packQuantity = new Schema({
  quantity: { type: String, required: true },
  unit: { type: String, required: true }
}, { _id: false, strict: "throw" });

const schema = new Schema({
  _id: { type: String, required: true, immutable: true },
  mainLineId: { type: String, required: true, immutable: true },
  itemId: { type: String, required: true, immutable: true },
  vendorId: { type: String, required: true, immutable: true },
  vendorName: { type: String, required: true, immutable: true },
  version: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  pricePaise: { type: Number, required: true, min: 0, max: MAX_FINANCE_AMOUNT_PAISE, validate: Number.isSafeInteger },
  basis: { type: String, required: true, enum: ["per_pack", "per_unit"] },
  priceUnit: { type: String, required: true },
  packQuantity: { type: packQuantity, default: null },
  effectiveFrom: { type: Date, required: true },
  effectiveTo: { type: Date, default: null },
  createdAt: { type: Date, required: true, immutable: true },
  createdById: { type: String, required: true, immutable: true },
  updatedAt: { type: Date, required: true },
  updatedById: { type: String, required: true }
}, { collection: "materialVendorPrices", strict: "throw", versionKey: false });

schema.index({ mainLineId: 1, itemId: 1, effectiveFrom: -1, _id: 1 });
schema.index({ mainLineId: 1, itemId: 1, vendorId: 1, effectiveFrom: 1 }, { unique: true });

export const MaterialVendorPriceModel = models.MaterialVendorPrice ?? model("MaterialVendorPrice", schema);
