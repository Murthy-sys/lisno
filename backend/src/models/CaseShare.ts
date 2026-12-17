import { Schema, model } from "./mongoose.js";

const selection = new Schema(
  {
    id: { type: String, required: true },
    version: { type: Number, required: true },
  },
  { _id: false },
);

const share = new Schema(
  {
    _id: { type: String, required: true },
    digest: { type: String, required: true, unique: true, select: false },
    leadId: { type: String, required: true },
    ownerId: { type: String, required: true },
    studies: { type: [selection], required: true },
    issuedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    openRevision: { type: Number, default: 0 },
  },
  { versionKey: false },
);
share.index({ leadId: 1, issuedAt: -1 });
export const CaseShare = model("CaseShare", share);

// Kept out of LeadActivity so a passive view cannot satisfy a scheduled call or reset silence.
const opened = new Schema(
  {
    _id: { type: String, required: true },
    shareId: { type: String, required: true },
    leadId: { type: String, required: true },
    openedAt: { type: Date, required: true },
  },
  { versionKey: false },
);
opened.index({ leadId: 1, openedAt: -1 });
export const CaseShareOpen = model("CaseShareOpen", opened);
