import { ClientSignoffPaymentReceiptModel } from "../../src/models/ClientSignoffPaymentReceipt.js";
import { SignoffAgreementAcceptanceModel, SignoffAgreementCurrentModel, SignoffAgreementDocumentModel } from "../../src/models/SignoffAgreement.js";
import { EstimateModel } from "../../src/models/Estimate.js";

export async function seedClientSignoffEvidence(projectId: string, signerId: string, source: {
  reviewRoundId: string; sourceDigest: string;
}, revision = "") {
  const at = new Date("2026-11-28T09:00:00.000Z");
  const sha256 = "a".repeat(64);
  const documentId = `agreement-${projectId}${revision}`;
  const acceptanceId = `agreement-acceptance-${projectId}${revision}`;
  const receiptId = `payment-receipt-${projectId}${revision}`;
  const estimate = await EstimateModel.findOne({ projectId }).select("_id").lean().orFail();
  await SignoffAgreementDocumentModel.create({
    _id: documentId, projectId, filename: "agreement.pdf", storageReference: "test-agreement",
    sha256, byteSize: 20, publishedById: "test-admin", publishedAt: at
  });
  await SignoffAgreementCurrentModel.updateOne({ _id: projectId }, { $set: { documentId }, $inc: { fence: 1 } }, { upsert: true });
  await SignoffAgreementAcceptanceModel.create({
    _id: acceptanceId, projectId, estimateId: String(estimate._id), reviewRoundId: source.reviewRoundId,
    documentId, filename: "agreement.pdf", documentSha256: sha256, sourceDigest: source.sourceDigest,
    signerId, acceptedAt: at
  });
  await ClientSignoffPaymentReceiptModel.create({
    _id: receiptId, projectId, signerId, sourceDigest: source.sourceDigest, agreementAcceptanceId: acceptanceId,
    amountPaise: 100, method: "upi", paidOn: "2026-11-28", reference: `test-payment${revision}`, referenceKey: `test-payment${revision}`,
    fileName: "receipt.pdf", mimeType: "application/pdf", fileHash: sha256, storageReference: "test-receipt",
    status: "pending", submittedAt: at
  });
  return { acceptanceId, receiptId };
}
