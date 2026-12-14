import PDFDocument from "pdfkit";
import type { PublicUser } from "./auth.service.js";
import type { PurchaseRequestPreparationSnapshot } from "../contracts/procurement-milestone-payment-requests.js";
import { ProcurementMilestonePaymentRequestRevisionModel } from "../models/ProcurementMilestonePaymentRequest.js";
import { lcConflict, lcMissing } from "../domain/procurement-lifecycle.js";
import { lcTransaction } from "./procurement-lifecycle/transaction.js";
import { requirePaymentRequest } from "./procurement-milestone-payment-requests/access.js";
import { readPaymentSource } from "./procurement-payments/source.js";
import { purchaseRequestPreparation } from "./procurement-milestone-payment-requests/preparation.js";

type Row = Record<string, any>;
export interface MilestonePurchaseOrderPdfData {
  snapshot: PurchaseRequestPreparationSnapshot;
  requestId: string;
  requestRevisionId: string;
  purpose: string;
  basisPoints: number | null;
  amountPaise: number;
  requestedAt: string;
}
export interface MilestonePurchaseOrderPdf {
  filename: string;
  bytes: Buffer;
  requestRevisionId: string;
  sourceDigest: string;
  preparationDigest: string;
}

/** PDF reads use the same scoped request authority but never initialize or fence financial state. */
export function createProcurementMilestoneRequestPdfService() {
  return {
    async pdf(actor: PublicUser, projectId: string, requestId: string, expected: { requestRevisionId: string; preparationDigest?: string; sourceDigest?: string }): Promise<MilestonePurchaseOrderPdf> {
      const data = await lcTransaction(async session => {
        const request = await requirePaymentRequest(actor, projectId, requestId, session);
        if (expected.requestRevisionId !== request.currentRevisionId) lcConflict("The purchase request changed. Refresh before viewing its purchase order.");
        const revision = await ProcurementMilestonePaymentRequestRevisionModel.findOne({ _id: request.currentRevisionId, requestId, projectId,
          orderId: request.orderId, orderRevisionId: request.orderRevisionId, vendorId: request.vendorId, milestoneId: request.milestoneId }).session(session).lean() as Row | null;
        if (!revision) lcMissing();
        let snapshot: PurchaseRequestPreparationSnapshot;
        let preparationDigest: string;
        let sourceDigest: string;
        if (revision.amountKind === "scheduled_gross_v1") {
          snapshot = revision.preparationSnapshot;
          preparationDigest = revision.preparationDigest;
          sourceDigest = (await readPaymentSource(projectId, request.orderId, session)).digest;
        } else {
          const source = await readPaymentSource(projectId, request.orderId, session);
          if (!source.available || source.paymentPolicy !== "request_approval" || source.order.approvedRevisionId !== request.orderRevisionId || source.order.vendorId !== request.vendorId) lcConflict("The issued purchase order changed. Refresh this request before viewing its PDF.");
          const current = await purchaseRequestPreparation(source, actor, session, new Date(), false);
          snapshot = current.snapshot;
          preparationDigest = current.preparationDigest;
          sourceDigest = source.digest;
        }
        if (expected.preparationDigest && expected.preparationDigest !== preparationDigest || expected.sourceDigest && expected.sourceDigest !== sourceDigest) lcConflict("Purchase-order details changed. Refresh before viewing the PDF.");
        const milestone = snapshot?.schedule?.find(item => item.id === request.milestoneId);
        const scheduled = revision.amountKind === "scheduled_gross_v1";
        const amountPaise = scheduled ? revision.scheduledGrossPaise : revision.amountPaise;
        if (!snapshot || snapshot.project.id !== projectId || snapshot.order.id !== request.orderId || snapshot.order.revisionId !== request.orderRevisionId || snapshot.vendor.id !== request.vendorId || !milestone || !preparationDigest || !sourceDigest || !Number.isSafeInteger(amountPaise) || amountPaise <= 0 || amountPaise > milestone.grossPaise || scheduled && amountPaise !== milestone.grossPaise) lcConflict("The saved purchase-order details do not match this request.");
        return { document: { snapshot, requestId, requestRevisionId: String(revision._id), purpose: milestone.name, basisPoints: milestone.basisPoints,
          amountPaise, requestedAt: new Date(revision.createdAt).toISOString() } satisfies MilestonePurchaseOrderPdfData, preparationDigest, sourceDigest };
      });
      const safeOrderNumber = data.document.snapshot.order.number.replace(/[^a-zA-Z0-9_-]/gu, "-").slice(0, 80) || "order";
      return { filename: `purchase-order-${safeOrderNumber}-${data.document.requestRevisionId.replace(/[^a-zA-Z0-9_-]/gu, "-").slice(0, 80)}.pdf`,
        bytes: await renderMilestonePurchaseOrderPdf(data.document), requestRevisionId: data.document.requestRevisionId,
        sourceDigest: data.sourceDigest, preparationDigest: data.preparationDigest };
    }
  };
}

type Field = { label: string; value: string };
const clean = (value: string | null | undefined) => value?.trim() ?? "";
const field = (label: string, value: string | null | undefined): Field[] => clean(value) ? [{ label, value: clean(value) }] : [];
const dateLabel = (value: string | null) => value && Number.isFinite(Date.parse(value)) ? new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(value)) : null;
const money = (paise: number) => `Rs ${new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(paise / 100)}`;

/** Template-inspired, available-data-only document; no editable placeholders or fabricated terms. */
export function renderMilestonePurchaseOrderPdf(data: MilestonePurchaseOrderPdfData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 44, bufferPages: true, info: { Title: `Purchase order ${data.snapshot.order.number}`, Author: "Lisno", Subject: data.purpose } });
    const chunks: Buffer[] = [];
    doc.on("data", chunk => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    const navy = "#1C2B43", gold = "#C7A253", border = "#CFD6E2", grey = "#F3F5F8", muted = "#637087";
    const left = 44, width = doc.page.width - left * 2, bottom = doc.page.height - 56;
    let y = 0;
    const header = () => {
      doc.fillColor(navy).font("Helvetica").fontSize(25).text("LISNO", left, 38, { width: 150, lineBreak: false });
      doc.fillColor(gold).fontSize(17).text("PURCHASE ORDER", left + 210, 44, { width: width - 210, align: "right", lineBreak: false });
      doc.fillColor(muted).fontSize(7).text("INTERIOR DESIGN & EXECUTION", left, 70, { lineBreak: false });
      doc.strokeColor(gold).lineWidth(1).moveTo(left, 88).lineTo(left + width, 88).stroke();
      y = 100;
    };
    const page = () => { doc.addPage(); header(); };
    const ensure = (height: number) => { if (y + height > bottom) page(); };
    const heightOf = (text: string, cellWidth: number) => doc.font("Helvetica").fontSize(9).heightOfString(text, { width: cellWidth, lineGap: 2 });
    const chunkFor = (text: string, cellWidth: number, maxHeight: number) => {
      if (heightOf(text, cellWidth) <= maxHeight) return text.length;
      let low = 1, high = text.length;
      while (low < high) { const mid = Math.ceil((low + high) / 2); if (heightOf(text.slice(0, mid), cellWidth) <= maxHeight) low = mid; else high = mid - 1; }
      const breakAt = text.lastIndexOf(" ", low);
      return breakAt > low / 2 ? breakAt + 1 : low;
    };
    const rows = (fields: Field[], columns = 2, fill: string | null = null) => {
      for (let index = 0; index < fields.length; index += columns) {
        const group = fields.slice(index, index + columns);
        const cellWidth = width / group.length;
        const rest = group.map(item => item.value);
        let continuation = false;
        do {
          ensure(60);
          const available = Math.min(bottom - y, 260);
          const values = rest.map(value => value.slice(0, chunkFor(value, cellWidth - 16, available - 34)));
          const rowHeight = Math.max(50, ...values.map(value => heightOf(value, cellWidth - 16) + 34));
          for (let col = 0; col < group.length; col++) {
            const x = left + col * cellWidth;
            doc.rect(x, y, cellWidth, rowHeight);
            if (fill) doc.fillAndStroke(fill, border); else doc.strokeColor(border).lineWidth(0.5).stroke();
            doc.fillColor(muted).font("Helvetica").fontSize(8).text(`${group[col]!.label}${continuation ? " (continued)" : ""}`, x + 8, y + 8, { width: cellWidth - 16 });
            doc.fillColor(navy).font("Helvetica").fontSize(9).text(values[col]!, x + 8, y + 22, { width: cellWidth - 16, lineGap: 2 });
            rest[col] = rest[col]!.slice(values[col]!.length);
          }
          y += rowHeight;
          continuation = true;
          if (rest.some(Boolean)) page();
        } while (rest.some(Boolean));
      }
    };
    let sectionNumber = 0;
    const section = (title: string, fields: Field[], keepTogether = false) => {
      if (!fields.length) return;
      let groupHeight = 27;
      if (keepTogether) for (let index = 0; index < fields.length; index += 2) {
        const group = fields.slice(index, index + 2);
        groupHeight += Math.max(50, ...group.map(item => heightOf(item.value, width / group.length - 16) + 34));
      }
      ensure(keepTogether && groupHeight <= bottom - 100 ? groupHeight : 84);
      y += 10;
      doc.fillColor(navy).font("Helvetica").fontSize(10).text(`${++sectionNumber}. ${title}`, left + 5, y, { width });
      y += 17;
      rows(fields);
    };
    header();
    const snapshot = data.snapshot;
    rows([...field("PO Number", snapshot.order.number), ...field("PO Date", dateLabel(snapshot.order.issuedAt)), ...field("Project", snapshot.project.name),
      ...field("Project ID", snapshot.project.id)], 3, grey);
    section("BUYER DETAILS", [...field("Buyer / Company Name", snapshot.buyer.name), ...field("GSTIN", snapshot.buyer.gstin), ...field("Billing Address", snapshot.buyer.address), ...field("Contact Details", snapshot.buyer.contact)]);
    section("VENDOR / SUPPLIER DETAILS", [...field("Vendor Name", snapshot.vendor.name), ...field("GSTIN", snapshot.vendor.gstin), ...field("Billing Address", snapshot.vendor.address),
      ...field("Contact Person", snapshot.vendor.representative), ...field("Phone", snapshot.vendor.phone), ...field("Email", snapshot.vendor.email)]);
    section("VENDOR BANK DETAILS", [...field("Beneficiary Name", snapshot.bank.accountHolderName), ...field("Bank Name", snapshot.bank.bankName), ...field("Account Number", snapshot.bank.accountNumber),
      ...field("IFSC", snapshot.bank.ifscCode), ...field("Branch", snapshot.bank.branchName)]);
    section("PAYMENT PURPOSE", [...field("Phase / Purpose", data.purpose), ...(data.basisPoints == null ? [] : field("Scheduled Percentage", `${data.basisPoints / 100}%`)), ...field("Requested Amount", money(data.amountPaise))], true);
    const pages = doc.bufferedPageRange();
    for (let i = pages.start; i < pages.start + pages.count; i++) {
      doc.switchToPage(i);
      const footerY = doc.page.height - 35;
      const bottomMargin = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      doc.strokeColor(border).lineWidth(0.5).moveTo(left, footerY - 8).lineTo(left + width, footerY - 8).stroke();
      doc.fillColor(muted).font("Helvetica").fontSize(7).text("LISNO  |  PURCHASE ORDER", left, footerY, { width: width / 2, lineBreak: false });
      doc.text(`Page ${i + 1} of ${pages.count}`, left + width / 2, footerY, { width: width / 2, align: "right", lineBreak: false });
      doc.page.margins.bottom = bottomMargin;
    }
    doc.end();
  });
}
