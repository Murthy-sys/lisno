import type { AwardedPaymentSource } from "../domain/awarded-payment-eligibility.js";
import type { ReceiptAllocation } from "../contracts/main-line-payments.js";
import { allocationKey, calculateMainLinePayments } from "../domain/main-line-payments.js";
import { readAwardedPaymentEligibility } from "./awarded-payment-eligibility.service.js";
import mongoose, { type ClientSession } from "mongoose";
import { sha256Hex } from "../domain/estimate-client-review.js";
import { signoffPaymentBreakdown, unavailablePaymentBreakdown, type SignoffPaymentBreakdown } from "../domain/signoff-payment-breakdown.js";
import { MAX_FINANCE_AMOUNT_PAISE } from "../domain/project-finance.js";
import { ApiError } from "../middleware/errors.js";
import type { ValidatedUpload } from "../middleware/upload.js";
import { AuthorizationCoordinationModel } from "../models/AuthorizationCoordination.js";
import { ClientDesignSignoffModel } from "../models/ClientDesignSignoff.js";
import { ClientSignoffPaymentReceiptModel } from "../models/ClientSignoffPaymentReceipt.js";
import { EstimateClientReviewRoundModel } from "../models/EstimateClientReviewRound.js";
import { EstimateModel } from "../models/Estimate.js";
import { ProjectFinanceBucketModel } from "../models/ProjectFinanceBucket.js";
import { ProjectModel } from "../models/Project.js";
import { SignoffAgreementAcceptanceModel } from "../models/SignoffAgreement.js";
import { UserModel } from "../models/User.js";
import type { FileStorage } from "../storage/storage.js";
import type { AuditService } from "./audit.service.js";
import type { PublicUser } from "./auth.service.js";
import { readDesignSignoff } from "./design-signoff.service.js";
import { currentFurnitureVisitQuote } from "./furniture-visit-quotation.service.js";
import { effectiveProjectFinanceBucket, financeApprovalLineage, requireFinanceProjectAccess } from "./project-finance.service.js";
import { approvedMoneyEstimateFilter, resolveCurrentQuotationApproval, resolveQuotationPaymentApproval } from "./quotation-approval-state.service.js";
import { readCurrentSignoffAgreementAcceptance, requireCurrentSignoffAgreementAcceptance } from "./signoff-agreement.service.js";

type Receipt = {
  _id: string;
  projectId: string;
  signerId: string;
  sourceDigest: string;
  allocation?: ReceiptAllocation;
  purpose?: "booking_advance" | "other";
  agreementAcceptanceId?: string;
  amountPaise: number;
  method: "online" | "upi";
  paidOn: string;
  reference: string;
  referenceKey: string;
  fileName: string;
  mimeType: string;
  fileHash: string;
  storageReference?: string;
  status: "pending" | "verified" | "rejected";
  submittedAt: Date;
  decidedAt?: Date | null;
  decidedById?: string | null;
  reason?: string | null;
};

type ReceiptCommand = Pick<Receipt, "sourceDigest" | "amountPaise" | "method" | "paidOn" | "reference" | "allocation">;
type DecisionCommand = { purpose?: Receipt["purpose"]; decision: "verify" | "reject"; reason?: string };
type Actor = Pick<PublicUser, "id" | "role">;
type PaymentSetup = Partial<Record<Receipt["method"], { url?: string; instructions?: string }>>;

const missing = () => new ApiError(404, "NOT_FOUND", "Payment record is unavailable.");
const blocked = () => new ApiError(409, "SIGNOFF_PAYMENT_SOURCE_CHANGED", "The approved payment source changed. Refresh the project before continuing.");

async function readPaymentProject(actor: Actor, projectId: string, session?: ClientSession) {
  if (!["client", "designer", "finance_head", "super_admin"].includes(actor.role)) throw missing();
  const actorExists = await UserModel.exists({ _id: actor.id, role: actor.role, active: true, deletedAt: null }).session(session ?? null);
  const project = await ProjectModel.findById(projectId).select("clientId primaryDesignerId status").session(session ?? null).lean();
  if (!actorExists || !project) throw missing();
  if (actor.role === "client" && project.clientId !== actor.id) throw missing();
  if (actor.role === "designer") {
    const assigned = await EstimateModel.exists({ projectId, designPlanDesignerId: actor.id }).session(session ?? null);
    if (!assigned || (project.primaryDesignerId && project.primaryDesignerId !== actor.id)) throw missing();
  }
  if (actor.role === "finance_head" || actor.role === "super_admin") {
    await requireFinanceProjectAccess({ id: actor.id, role: actor.role }, projectId, session);
  }
  return project;
}

async function fencePaymentAuthorization(session: ClientSession) {
  await AuthorizationCoordinationModel.updateOne(
    { _id: "authorization" },
    { $inc: { revision: 1 }, $set: { updatedAt: new Date() } },
    { upsert: true, session }
  );
}

export async function readSubmittedSignoffReceipt(
  projectId: string, signerId: string, sourceDigest: string, agreementAcceptanceId?: string, session?: ClientSession
): Promise<string | null> {
  const receipt = await ClientSignoffPaymentReceiptModel.findOne({
    projectId, signerId, sourceDigest, status: { $in: ["pending", "verified"] },
    ...(agreementAcceptanceId ? { agreementAcceptanceId } : {})
  }).select("_id").sort({ submittedAt: -1, _id: -1 }).session(session ?? null).lean();
  return receipt ? String(receipt._id) : null;
}

/** Fully settled payments stay valid when a revised scope needs a fresh Client signoff. */
export async function readEligibleSignoffReceipt(
  projectId: string, signerId: string, sourceDigest: string, estimateId: string | null, session?: ClientSession
): Promise<string | null> {
  const exact = await readSubmittedSignoffReceipt(projectId, signerId, sourceDigest, undefined, session);
  if (exact) return exact;
  const verified = await ClientSignoffPaymentReceiptModel.find({ projectId, signerId, status: "verified" })
    .select("_id amountPaise status").sort({ decidedAt: -1, _id: -1 }).session(session ?? null).lean();
  if (!verified.length) return null;
  const { totalPaise: total } = await signoffPaymentTotal(projectId, estimateId, session);
  return total !== null && total > 0 && paymentBalance(total, verified).outstandingPaise === 0
    ? String(verified[0]!._id) : null;
}

export function paymentBalance(totalPaise: number | null, receipts: readonly Pick<Receipt, "status" | "amountPaise">[]) {
  const paidPaise = receipts.reduce((sum, item) => item.status === "verified" ? sum + item.amountPaise : sum, 0);
  const pendingPaise = receipts.reduce((sum, item) => item.status === "pending" ? sum + item.amountPaise : sum, 0);
  if (!Number.isSafeInteger(paidPaise) || !Number.isSafeInteger(pendingPaise)) throw blocked();
  return { totalPaise, paidPaise, pendingPaise, outstandingPaise: totalPaise === null ? null : Math.max(0, totalPaise - paidPaise) };
}

async function signoffPaymentTotal(projectId: string, estimateId: string | null, session?: ClientSession,
  display?: { hasSignoffSource: boolean }): Promise<{ totalPaise: number | null; current: boolean; paymentBreakdown: SignoffPaymentBreakdown; awardSource: AwardedPaymentSource | null }> {
  const unavailable = { totalPaise: null, current: false, paymentBreakdown: unavailablePaymentBreakdown(), awardSource: null };
  if (!estimateId) return unavailable;
  const estimate = await EstimateModel.findOne({
    _id: estimateId, projectId, ...(display ? approvedMoneyEstimateFilter : { status: "client_approved" })
  }).session(session ?? null).lean();
  if (!estimate) return unavailable;
  const quotation = estimate.estimation?.workflowVersion === 3;
  if (!quotation && display && !display.hasSignoffSource) return unavailable;
  const paymentApproval = !quotation ? null : display ? await resolveQuotationPaymentApproval(estimate, session)
    : await resolveCurrentQuotationApproval(estimate, session).then(resolution => ({
      resolution, approval: resolution.currentQuotationApproval
    }));
  if (paymentApproval && !paymentApproval.approval) return unavailable;
  const current = estimate.status === "client_approved" && (!paymentApproval || paymentApproval.resolution.currentQuotationApproved);

  const bucket = quotation ? null : await ProjectFinanceBucketModel.findOne({ projectId, estimateId }).session(session ?? null).lean();
  const baseline = bucket ? effectiveProjectFinanceBucket(bucket) : null;
  const approvedReference = paymentApproval?.approval?.reviewRoundId;
  let base = baseline?.approvedContractTotalPaise;
  let sourceId = baseline?.estimateReviewRoundId;
  let snapshot: Record<string, any> | null = null;
  let sourceVersion: number | null = baseline?.estimateVersion ?? null;
  if (!baseline) {
    // A project may reach Client signoff before someone opens its Finance workspace.
    // Use the same immutable commercial source that Finance would use to open the ledger.
    const rounds = await EstimateClientReviewRoundModel.find({
      estimateId, projectId, status: "approved", decision: "approve",
      ...(approvedReference ? { _id: approvedReference } : {})
    }).session(session ?? null).lean();
    if (!rounds.length) return unavailable;
    const lineage = financeApprovalLineage(estimate, rounds, { currentApproval: paymentApproval?.approval ?? undefined });
    base = lineage.baseline.approvedContractTotalPaise;
    sourceId = lineage.estimateReviewRoundId;
    snapshot = lineage.snapshot;
    sourceVersion = lineage.estimateVersion;
  }
  if (typeof base !== "number" || !Number.isSafeInteger(base) || base < 0 || base > MAX_FINANCE_AMOUNT_PAISE) return unavailable;
  if (baseline && sourceId) {
    const round = await EstimateClientReviewRoundModel.findOne({ _id: sourceId, estimateId, projectId,
      estimateVersion: baseline.estimateVersion, status: "approved", decision: "approve" }).session(session ?? null).lean();
    snapshot = round?.estimateSnapshot ?? null;
  }
  const result = (totalPaise: number, source: Record<string, any> | null) => {
    const paymentBreakdown = signoffPaymentBreakdown(source, totalPaise, sourceId ?? null);
    // Historical unclassified snapshots retain existing payment compatibility.
    // Known payment evidence must reconcile before accepting further Lisno money.
    return paymentBreakdown.hasPmc !== null && !paymentBreakdown.available
      ? { totalPaise: null, current: false, paymentBreakdown, awardSource: null }
      : { totalPaise, current, paymentBreakdown, awardSource: source && sourceId && sourceVersion
        ? { estimateId, estimateVersion: sourceVersion, reviewRoundId: sourceId, snapshot: source } : null };
  };
  if (!estimate.clientFurnitureVisitFee) return result(base, snapshot);

  // Apply the already-contracted addendum only when its approved source matches the finance baseline.
  const adjusted = await currentFurnitureVisitQuote(estimate, paymentApproval?.resolution, session);
  if (!adjusted || adjusted.sourceReviewRoundId !== sourceId) return unavailable;
  const adjustedTotal = adjusted.snapshot.totalPaise;
  return typeof adjustedTotal === "number" && Number.isSafeInteger(adjustedTotal) &&
    adjustedTotal >= base && adjustedTotal <= MAX_FINANCE_AMOUNT_PAISE
    ? result(adjustedTotal, adjusted.snapshot) : unavailable;
}

function receiptDto(row: Receipt) {
  return {
    allocation: row.allocation ?? null,
    id: String(row._id), amountPaise: row.amountPaise, method: row.method, paidOn: row.paidOn, reference: row.reference,
    status: row.status, fileName: row.fileName, submittedAt: row.submittedAt.toISOString(),
    ...row.purpose && { purpose: row.purpose },
    ...row.agreementAcceptanceId && { agreementLinked: true },
    decidedAt: row.decidedAt?.toISOString() ?? null, reason: row.reason ?? null
  };
}

function referenceKey(value: string) {
  return value.normalize("NFKC").replace(/\s+/gu, "").toUpperCase();
}

async function readRecordedSignoffPaymentEvidence(
  projectId: string, signerId: string, sourceDigest: string, session?: ClientSession
): Promise<{ agreementAcceptanceId?: string } | null> {
  const signed = await ClientDesignSignoffModel.findOne({ projectId, signerId, sourceDigest })
    .select("agreementAcceptanceId").session(session ?? null).lean();
  if (!signed) return null;
  if (!signed.agreementAcceptanceId) return {};
  const accepted = await SignoffAgreementAcceptanceModel.exists({
    _id: signed.agreementAcceptanceId, projectId, signerId, sourceDigest
  }).session(session ?? null);
  if (!accepted) throw blocked();
  return { agreementAcceptanceId: String(accepted._id) };
}

async function hasPaymentEvidence(projectId: string, signerId: string, sourceDigest: string) {
  return Boolean(await readRecordedSignoffPaymentEvidence(projectId, signerId, sourceDigest)) ||
    await readCurrentSignoffAgreementAcceptance(projectId, signerId, sourceDigest);
}

async function projectReceipts(projectId: string, session?: ClientSession) {
  return await ClientSignoffPaymentReceiptModel.find({ projectId }).sort({ submittedAt: -1, _id: -1 }).session(session ?? null).lean() as unknown as Receipt[];
}

export function createSignoffPaymentsService(storage: FileStorage, audit: AuditService, setup: PaymentSetup = {}) {
  const methods = (["online", "upi"] as const).map(id => ({
    id, label: id === "online" ? "Online" : "UPI",
    ...(setup[id]?.instructions ? { instructions: setup[id].instructions } : {}),
    ...(setup[id]?.url?.startsWith("https://") ? { url: setup[id].url } : {})
  }));
  return {
    async read(actor: Actor, projectId: string) {
      const project = await readPaymentProject(actor, projectId);
      const signoff = await readDesignSignoff(projectId);
      const sourceDigest = signoff.source?.sourceDigest ?? null;
      const receiptSubmitted = Boolean(sourceDigest && project.clientId && await readEligibleSignoffReceipt(projectId, project.clientId, sourceDigest, signoff.estimateId));
      if (actor.role === "designer") {
        await readPaymentProject(actor, projectId);
        return { receiptSubmitted };
      }
      const receipts = await projectReceipts(projectId);
      const quote = await signoffPaymentTotal(projectId, signoff.estimateId, undefined, { hasSignoffSource: sourceDigest !== null });
      const balance = paymentBalance(quote.totalPaise, receipts);
      const items = actor.role === "client" ? receipts.filter(item => item.signerId === actor.id) : receipts;
      const eligibility = await readAwardedPaymentEligibility(projectId, { source: quote.awardSource, ...balance });
      const mainLinePayments = calculateMainLinePayments({ source: quote.awardSource, totalPaise: balance.totalPaise, eligibility, receipts });
      const canPay = quote.current && actor.role === "client" && project.status !== "completed" && sourceDigest !== null &&
        balance.outstandingPaise !== null && balance.outstandingPaise > balance.pendingPaise &&
        eligibility.state === "eligible" && mainLinePayments.state === "available" && mainLinePayments.groups.some(group => group.nextPaymentPaise > 0);
      const needsAgreement = canPay && !await hasPaymentEvidence(projectId, actor.id, sourceDigest);
      await readPaymentProject(actor, projectId);
      return {
        ...balance, paymentBreakdown: quote.paymentBreakdown, eligibility, mainLinePayments,
        sourceDigest, receiptSubmitted, methods: actor.role === "client" ? methods : [],
        canSubmit: canPay && !needsAgreement, needsAgreement,
        canReview: actor.role === "finance_head" || actor.role === "super_admin",
        items: items.map(receiptDto)
      };
    },

    async submit(actor: Actor, projectId: string, command: ReceiptCommand, file: ValidatedUpload) {
      if (actor.role !== "client") throw missing();
      await readPaymentProject(actor, projectId);
      const fileHash = sha256Hex(file.data);
      const key = referenceKey(command.reference);
      const identity = [
        projectId, actor.id, command.sourceDigest, command.amountPaise, command.method, command.paidOn, key, fileHash
      ];
      const id = `client-signoff-payment-${sha256Hex(JSON.stringify(command.allocation
        ? ["allocated-v1", ...identity, allocationKey(command.allocation)] : identity))}`;
      const replay = await ClientSignoffPaymentReceiptModel.findById(id).lean() as Receipt | null;
      if (replay) {
        await readPaymentProject(actor, projectId);
        return receiptDto(replay);
      }
      if (!command.allocation) throw new ApiError(409, "PAYMENT_ALLOCATION_REQUIRED", "Select a Main Line payment scope before submitting a new receipt.");
      const { reference: storageReference } = await storage.save({ data: file.data, extension: file.extension });
      let keepFile = false;
      try {
        const result = await mongoose.connection.transaction(async session => {
          await fencePaymentAuthorization(session);
          const project = await readPaymentProject(actor, projectId, session);
          const existing = await ClientSignoffPaymentReceiptModel.findById(id).session(session).lean() as Receipt | null;
          if (existing) return { item: receiptDto(existing), replayed: true };
          if (project.status === "completed") throw blocked();
          const fence = await ProjectModel.updateOne({ _id: projectId, clientId: actor.id, status: { $ne: "completed" } },
            { $inc: { purchaseOrderApprovalEpoch: 1 } }, { session, timestamps: false });
          if (fence.matchedCount !== 1) throw blocked();
          const signoff = await readDesignSignoff(projectId, session);
          if (!signoff.source || signoff.source.sourceDigest !== command.sourceDigest) throw blocked();
          const signoffEvidence = await readRecordedSignoffPaymentEvidence(projectId, actor.id, command.sourceDigest, session);
          const paymentEvidence = signoffEvidence ?? {
            agreementAcceptanceId: await requireCurrentSignoffAgreementAcceptance(projectId, actor.id, command.sourceDigest, session)
          };
          const receipts = await projectReceipts(projectId, session);
          if (receipts.some(item => item.status !== "rejected" && (item.referenceKey === key || item.fileHash === fileHash))) {
            throw new ApiError(409, "DUPLICATE_PAYMENT_RECEIPT", "This transaction is already recorded for the project.");
          }
          const quote = await signoffPaymentTotal(projectId, signoff.estimateId, session);
          const balance = paymentBalance(quote.totalPaise, receipts);
          if (balance.outstandingPaise === null) throw blocked();
          if (command.amountPaise > balance.outstandingPaise - balance.pendingPaise) {
            throw new ApiError(409, "PAYMENT_EXCEEDS_OUTSTANDING", "The payment exceeds the amount available after recorded and pending payments.");
          }
          const eligibility = await readAwardedPaymentEligibility(projectId, { source: quote.awardSource, ...balance }, session);
          if (eligibility.state !== "eligible" || eligibility.availableToSubmitPaise === null) {
            throw new ApiError(409, "PAYMENT_AWARDED_SCOPE_UNAVAILABLE", eligibility.reason ?? "Awarded payment scope is unavailable. Refresh the project.");
          }
          if (command.amountPaise > eligibility.availableToSubmitPaise) {
            throw new ApiError(409, "PAYMENT_EXCEEDS_AWARDED_SCOPE", "The payment exceeds the amount currently available for awarded Main Lines. Refresh payment details.");
          }
          const mainLinePayments = calculateMainLinePayments({ source: quote.awardSource, totalPaise: balance.totalPaise, eligibility, receipts });
          const selected = mainLinePayments.groups.flatMap(group => group.sources)
            .find(source => allocationKey(source.allocation) === allocationKey(command.allocation!));
          if (mainLinePayments.state !== "available" || !selected || selected.eligiblePaise === 0) {
            throw new ApiError(409, "PAYMENT_ALLOCATION_UNAVAILABLE", "The selected Main Line payment scope is unavailable. Refresh payment details.");
          }
          if (command.amountPaise > selected.nextPaymentPaise) {
            throw new ApiError(409, "PAYMENT_EXCEEDS_LINE_SCOPE", "The payment exceeds the amount currently available for this Main Line scope.");
          }
          const submittedAt = new Date();
          const row: Receipt = { _id: id, projectId, signerId: actor.id, ...command, referenceKey: key, fileName: file.originalFilename,
            mimeType: file.mimeType, fileHash, storageReference, status: "pending", submittedAt, ...paymentEvidence };
          await ClientSignoffPaymentReceiptModel.create([row], { session });
          await audit.appendInMongoTransaction({ actorId: actor.id, action: "client_signoff_payment_submitted",
            entityType: "client_signoff_payment", entityId: id, occurredAt: submittedAt.toISOString(),
            newValues: { projectId, sourceDigest: command.sourceDigest, allocation: command.allocation, ...paymentEvidence, status: "pending" } }, session);
          return { item: receiptDto(row), replayed: false };
        });
        keepFile = !result.replayed;
        return result.item;
      } catch (error) {
        // Retain the blob when a commit could have succeeded but its outcome was lost.
        const linked = await ClientSignoffPaymentReceiptModel.exists({ _id: id, storageReference }).catch(() => undefined);
        keepFile = linked !== null;
        throw error;
      } finally {
        if (!keepFile) await storage.delete(storageReference).catch(() => undefined);
      }
    },

    async file(actor: Actor, projectId: string, receiptId: string) {
      if (actor.role === "designer") throw missing();
      await readPaymentProject(actor, projectId);
      const receipt = await ClientSignoffPaymentReceiptModel.findOne({
        projectId, _id: receiptId, ...(actor.role === "client" ? { signerId: actor.id } : {})
      }).select("+storageReference").lean() as Receipt | null;
      if (!receipt?.storageReference) throw missing();
      const bytes = await storage.read(receipt.storageReference);
      if (sha256Hex(bytes) !== receipt.fileHash) throw missing();
      await readPaymentProject(actor, projectId);
      return { bytes, filename: receipt.fileName, mimeType: receipt.mimeType };
    },

    async decide(actor: Actor, projectId: string, receiptId: string, command: DecisionCommand) {
      if (actor.role !== "finance_head" && actor.role !== "super_admin") throw missing();
      return await mongoose.connection.transaction(async session => {
        await fencePaymentAuthorization(session);
        const project = await readPaymentProject(actor, projectId, session);
        const receipt = await ClientSignoffPaymentReceiptModel.findOne({ projectId, _id: receiptId }).session(session).lean() as Receipt | null;
        if (!receipt) throw missing();
        const status = command.decision === "verify" ? "verified" : "rejected";
        const purpose = status === "verified" ? command.purpose : undefined;
        const reason = status === "rejected" ? command.reason ?? null : null;
        if (receipt.status !== "pending") {
          if (receipt.status === status && receipt.decidedById === actor.id && receipt.reason === reason && receipt.purpose === purpose) return receiptDto(receipt);
          throw new ApiError(409, "PAYMENT_ALREADY_REVIEWED", "This receipt has already been reviewed.");
        }
        if (status === "verified") {
          const duplicateCredits = await ClientSignoffPaymentReceiptModel.find({
            _id: { $ne: receiptId }, status: "verified",
            $or: [{ referenceKey: receipt.referenceKey }, { fileHash: receipt.fileHash }]
          }).select({ referenceKey: 1, fileHash: 1, _id: 0 }).session(session).lean();
          if (duplicateCredits.length) {
            const referenceMatch = duplicateCredits.some(row => row.referenceKey === receipt.referenceKey);
            const fileMatch = duplicateCredits.some(row => row.fileHash === receipt.fileHash);
            const evidence = referenceMatch && fileMatch ? "transaction reference and receipt file" : referenceMatch ? "transaction reference" : "receipt file";
            throw new ApiError(409, "DUPLICATE_PAYMENT_CREDIT",
              `This ${evidence} already belongs to a verified Lisno payment. Review this receipt and reject it if incorrect; the Client can submit the correct reference and proof for a distinct payment. No additional credit was recorded.`);
          }
          const signoff = await readDesignSignoff(projectId, session);
          if (purpose === "booking_advance") {
            if (!receipt.agreementAcceptanceId || project.clientId !== receipt.signerId ||
              signoff.source?.sourceDigest !== receipt.sourceDigest ||
              receipt.agreementAcceptanceId !== await requireCurrentSignoffAgreementAcceptance(projectId, receipt.signerId, receipt.sourceDigest, session)) {
              throw new ApiError(409, "BOOKING_AGREEMENT_MISMATCH", "The booking advance must match the current client and signed agreement.");
            }
          }
          const quote = await signoffPaymentTotal(projectId, signoff.estimateId, session);
          const balance = paymentBalance(quote.totalPaise, await projectReceipts(projectId, session));
          if (balance.outstandingPaise === null || receipt.amountPaise > balance.outstandingPaise) throw blocked();
        }
        const decidedAt = new Date();
        const update = { ...(purpose && { purpose }), status, reason, decidedAt, decidedById: actor.id } satisfies Pick<Receipt, "status" | "reason" | "decidedAt" | "decidedById">;
        const changed = await ClientSignoffPaymentReceiptModel.updateOne({ _id: receiptId, projectId, status: "pending" }, { $set: update }, { session, runValidators: true });
        if (changed.matchedCount !== 1) throw new ApiError(409, "PAYMENT_ALREADY_REVIEWED", "This receipt has already been reviewed.");
        await audit.appendInMongoTransaction({ actorId: actor.id, action: status === "verified" ? "client_signoff_payment_verified" : "client_signoff_payment_rejected",
          entityType: "client_signoff_payment", entityId: receiptId, occurredAt: decidedAt.toISOString(),
          newValues: { projectId, status, ...(purpose && { purpose }) } }, session);
        return receiptDto({ ...receipt, ...update });
      });
    }
  };
}
