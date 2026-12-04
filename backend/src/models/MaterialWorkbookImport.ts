import { Schema, model } from "mongoose";

const schema = new Schema({
  _id: { type: String, required: true },
  mainLineId: { type: String, required: true },
  sourceRevisionId: { type: String, required: true },
  requestDigest: { type: String, required: true },
  actorId: { type: String, required: true },
  appliedAt: { type: Date, required: true },
  itemIds: { type: [String], required: true }
}, { versionKey: false });

schema.index({ mainLineId: 1, appliedAt: -1, _id: 1 });

export const MaterialWorkbookImportModel = model("MaterialWorkbookImport", schema);
