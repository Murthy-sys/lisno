import { model, models, Schema } from "./mongoose.js";

const text = { type: String, required: true, immutable: true };
const digest = { ...text, match: /^[a-f0-9]{64}$/u };
const date = { type: Date, required: true, immutable: true };

const agreementDocument = new Schema({
  _id: text,
  projectId: text,
  filename: text,
  storageReference: text,
  sha256: digest,
  byteSize: { type: Number, required: true, immutable: true, min: 1, validate: Number.isSafeInteger },
  publishedById: text,
  publishedAt: date,
  generatedForSourceDigest: { ...digest, required: false },
  generatedForSignerId: { ...text, required: false },
  templateVersion: { ...text, required: false }
}, { versionKey: false, strict: "throw" });
agreementDocument.index({ projectId: 1, publishedAt: -1 });

const agreementCurrent = new Schema({
  _id: text,
  documentId: { type: String, required: true },
  fence: { type: Number, required: true, min: 1, validate: Number.isSafeInteger }
}, { versionKey: false, strict: "throw" });

const agreementAcceptance = new Schema({
  _id: text,
  projectId: text,
  estimateId: text,
  reviewRoundId: text,
  documentId: text,
  filename: text,
  documentSha256: digest,
  sourceDigest: digest,
  signerId: text,
  acceptedAt: date
}, { versionKey: false, strict: "throw" });
agreementAcceptance.index({ projectId: 1, signerId: 1, sourceDigest: 1, documentId: 1 },
  { unique: true, name: "signoff_agreement_acceptance_source_unique" });
agreementAcceptance.index({ projectId: 1, acceptedAt: -1 });

export const SignoffAgreementDocumentModel = models.SignoffAgreementDocument ?? model("SignoffAgreementDocument", agreementDocument);
export const SignoffAgreementCurrentModel = models.SignoffAgreementCurrent ?? model("SignoffAgreementCurrent", agreementCurrent);
export const SignoffAgreementAcceptanceModel = models.SignoffAgreementAcceptance ?? model("SignoffAgreementAcceptance", agreementAcceptance);
