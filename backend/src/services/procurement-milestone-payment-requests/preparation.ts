import type { ClientSession } from "mongoose";
import type { PurchaseRequestPreparationSnapshot, MilestoneRequestBlocker } from "../../contracts/procurement-milestone-payment-requests.js";
import { AiEstimatorKnowledgeVendorModel } from "../../models/AiEstimatorKnowledgeVendor.js";
import { ProjectPurchaseOrderRevisionModel } from "../../models/ProjectPurchaseOrderRevision.js";
import { ProjectModel } from "../../models/Project.js";
import { lcConflict, lcDigest, lcMissing } from "../../domain/procurement-lifecycle.js";
import type { PaymentSource } from "../procurement-payments/source.js";
import type { PublicUser } from "../auth.service.js";
type Row = Record<string, any>;
const text = (value: unknown) => typeof value === "string" && value.trim() ? value.trim() : null;
export async function purchaseRequestPreparation(source: PaymentSource, actor: Pick<PublicUser, "id" | "name">, session: ClientSession, at: Date, fence = false) {
  const projectId = String(source.order.projectId), orderId = String(source.order._id);
  const vendor = await AiEstimatorKnowledgeVendorModel.findById(source.order.vendorId).session(session).lean() as Row | null;
  if (fence && vendor) {
    const changed = await AiEstimatorKnowledgeVendorModel.updateOne({ _id: vendor._id, version: vendor.version }, { $inc: { dependencyEpoch: 1 } }, { session, timestamps: false });
    if (!changed.matchedCount) lcConflict("Vendor details changed. Refresh and review the purchase request.");
  }
  const revision = await ProjectPurchaseOrderRevisionModel.findOne({ _id: source.order.approvedRevisionId, projectId, orderId, vendorId: source.order.vendorId }).session(session).lean() as Row | null;
  if (!revision) lcMissing();
  const project = await ProjectModel.findById(projectId).select({ name: 1 }).session(session).lean();
  const profile = vendor?.procurementProfile ?? {}, bank = profile.bankAccount ?? {};
  const lines = revision.lines as Row[];
  const locations = [...new Set(lines.map(row => text(row.deliveryLocation)).filter(Boolean))];
  const dates = [...new Set(lines.map(row => text(row.targetDate)).filter(Boolean))];
  const snapshot: PurchaseRequestPreparationSnapshot = {
    version: 1, capturedAt: at.toISOString(), project: { id: projectId, name: String(project?.name ?? "Project") },
    order: { id: orderId, number: String(source.order.orderNumber), revisionId: String(revision._id), issuedAt: source.order.approvedAt ? new Date(source.order.approvedAt).toISOString() : null, status: source.order.status, category: "non_pmc" },
    buyer: { name: "Lisno", gstin: null, address: null, contact: null },
    vendor: { id: String(source.order.vendorId), name: text(vendor?.name) ?? String(source.order.vendorName), gstRegistered: typeof profile.gstRegistered === "boolean" ? profile.gstRegistered : null, gstin: text(profile.gstNumber), address: text(profile.address), representative: text(profile.nameOfRepresentative), phone: text(profile.phoneNumber), email: text(profile.email) },
    bank: { accountHolderName: text(bank.accountHolderName), bankName: text(bank.bankName), accountNumber: text(bank.accountNumber), ifscCode: text(bank.ifscCode), branchName: text(bank.branchName) },
    delivery: { address: locations.length ? locations.join("; ") : null, expectedDate: dates.length === 1 ? dates[0]! : null, scope: [...new Set(lines.map(row => String(row.itemName)))] },
    items: lines.map(row => ({ id: String(row.id), description: text(row.description) ?? String(row.itemName), specification: text(row.brand), quantityMilliUnits: Number.isSafeInteger(row.quantityMilliUnits) ? row.quantityMilliUnits : null, unit: text(row.uomCode), unitRatePaise: Number.isSafeInteger(row.unitPricePaise) ? row.unitPricePaise : null, netPaise: row.netPaise, gstPaise: row.gstPaise, totalPaise: row.totalPaise })),
    totals: { netPaise: revision.netPaise, gstPaise: revision.gstPaise, grossPaise: revision.totalPaise },
    schedule: source.milestones.map(row => ({ id: row.id, name: row.name, basisPoints: row.basisPoints, grossPaise: row.amountPaise })),
    terms: text(revision.terms), preparedBy: { id: actor.id, name: actor.name }
  };
  const { capturedAt: _time, preparedBy: _actor, ...stable } = snapshot;
  const preparationDigest = lcDigest(stable);
  const submissionBlockers: MilestoneRequestBlocker[] = [];
  if (!vendor || vendor.status !== "active" || vendor.archivedAt || !snapshot.vendor.name || !snapshot.vendor.address || !snapshot.vendor.phone || !snapshot.vendor.email || snapshot.vendor.gstRegistered && !snapshot.vendor.gstin)
    submissionBlockers.push({ code: "PURCHASE_REQUEST_VENDOR_DETAILS_REQUIRED", message: "Complete the assigned vendor's address, contact and applicable GST details before submission." });
  if (!snapshot.bank.accountHolderName || !snapshot.bank.bankName || !snapshot.bank.accountNumber || !snapshot.bank.ifscCode)
    submissionBlockers.push({ code: "PURCHASE_REQUEST_BANK_DETAILS_REQUIRED", message: "Complete the assigned vendor's beneficiary and bank details before submission." });
  return { snapshot, preparationDigest, submissionBlockers };
}
