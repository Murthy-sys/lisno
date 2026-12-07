import { model, models, Schema } from "./mongoose.js";

const schema = new Schema({
  _id: { type: String, required: true, immutable: true },
  scopeKey: { type: String, required: true, immutable: true },
  scope: { type: Schema.Types.Mixed, required: true, immutable: true },
  version: { type: Number, required: true, min: 1, immutable: true, validate: Number.isSafeInteger },
  status: { type: String, enum: ["draft", "published"], required: true, immutable: true },
  questions: { type: [Schema.Types.Mixed], required: true, immutable: true },
  sourceDraftId: { type: String, immutable: true },
  actorId: { type: String, required: true, immutable: true },
  updatedAt: { type: Date, required: true, immutable: true },
  idempotencyKey: { type: String, required: true, immutable: true },
  commandDigest: { type: String, required: true, immutable: true },
}, { collection: "materialSignoffTemplates", strict: "throw", versionKey: false, minimize: false });

schema.index({ scopeKey: 1, version: 1 }, { unique: true });
schema.index({ scopeKey: 1, status: 1, version: -1 });
schema.index({ scopeKey: 1, idempotencyKey: 1 }, { unique: true });

export const MaterialSignoffTemplateModel = models.MaterialSignoffTemplate ?? model("MaterialSignoffTemplate", schema);
