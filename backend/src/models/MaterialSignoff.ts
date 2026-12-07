import { model, models, Schema } from "./mongoose.js";
import { MATERIAL_SIGNOFF_ACTIONS, MATERIAL_SIGNOFF_STATUSES } from "../domain/material-signoff.js";

const identifier = { type: String, required: true, immutable: true };
const digest = { type: String, required: true, match: /^[a-f0-9]{64}$/u };
const version = { type: Number, required: true, min: 1, validate: Number.isSafeInteger };

const attribution = { type: String, required: true };
const acknowledgment = new Schema({ actorId: attribution, name: attribution, at: attribution }, { _id: false, strict: "throw" });
const checklistFields = {
  template: { type: Schema.Types.Mixed, required: true },
  answers: { type: Schema.Types.Mixed, required: true }
};
const projectChecklist = new Schema(checklistFields, { _id: false, strict: "throw" });
const checklistDraft = new Schema({ ...checklistFields, approvalDigest: digest }, { _id: false, strict: "throw" });
const handover = new Schema({
  submittedVersion: version, sourceDigest: digest, approvalDigest: digest,
  submittedBy: { type: acknowledgment, required: true },
  itemKeys: { type: [String], required: true },
  acknowledgment: { type: acknowledgment, default: undefined },
  projectChecklist: { type: projectChecklist, default: undefined }
}, { _id: false, strict: "throw" });

const batch = new Schema({
  _id: identifier,
  projectId: identifier,
  version,
  sourceDigest: digest,
  updatedAt: { type: String, required: true },
  handover: { type: handover, default: undefined },
  projectChecklistDraft: { type: checklistDraft, default: undefined }
}, { versionKey: false, strict: "throw", minimize: false });
batch.index({ projectId: 1 }, { unique: true });

const item = new Schema({
  _id: identifier,
  projectId: identifier,
  key: identifier,
  itemDigest: digest,
  version,
  status: { type: String, enum: MATERIAL_SIGNOFF_STATUSES, required: true },
  baseline: { type: Schema.Types.Mixed, required: true },
  committed: { type: Schema.Types.Mixed },
  draft: { type: Schema.Types.Mixed }
}, { versionKey: false, strict: "throw", minimize: false });
item.index({ projectId: 1, key: 1 }, { unique: true });
item.index({ projectId: 1, status: 1 });

const event = new Schema({
  _id: identifier,
  projectId: identifier,
  key: identifier,
  actorId: identifier,
  actorName: identifier,
  actorRole: { ...identifier, enum: ["designer", "procurement"] },
  visibility: { ...identifier, enum: ["designer", "project_staff"] },
  action: { ...identifier, enum: MATERIAL_SIGNOFF_ACTIONS },
  sourceDigest: { ...digest, immutable: true },
  idempotencyKey: identifier,
  commandDigest: { ...digest, immutable: true },
  version: { ...version, immutable: true },
  itemVersion: { ...version, immutable: true },
  status: { ...identifier, enum: MATERIAL_SIGNOFF_STATUSES },
  at: identifier,
  attachmentIds: { type: [String], default: undefined, immutable: true },
  checklist: { type: handover, default: undefined, immutable: true },
  snapshot: { type: Schema.Types.Mixed, required: true, immutable: true }
}, { versionKey: false, strict: "throw", minimize: false });
event.index({ projectId: 1, idempotencyKey: 1, key: 1 }, { unique: true });
event.index({ projectId: 1, key: 1, itemVersion: -1 }, { unique: true });
event.index({ projectId: 1, attachmentIds: 1 });

export const MaterialSignoffBatchModel = models.MaterialSignoffBatch ?? model("MaterialSignoffBatch", batch);
export const MaterialSignoffItemModel = models.MaterialSignoffItem ?? model("MaterialSignoffItem", item);
export const MaterialSignoffEventModel = models.MaterialSignoffEvent ?? model("MaterialSignoffEvent", event);
