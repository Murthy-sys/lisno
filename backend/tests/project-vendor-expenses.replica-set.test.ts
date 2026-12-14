import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";
import { seedLifecycleFixture, lifecycleAt } from "./fixtures/procurement-lifecycle.js";
import { EstimateClientReviewRoundModel } from "../src/models/EstimateClientReviewRound.js";
import { FinanceEntryDocumentModel } from "../src/models/FinanceEntryDocument.js";
import { FinanceLedgerEntryModel } from "../src/models/FinanceLedgerEntry.js";
import { ProcurementBasketAwardRevisionModel } from "../src/models/ProcurementBasketTender.js";
import { ProcurementLifecycleEvidenceModel } from "../src/models/ProcurementLifecycleEvidence.js";
import { ProcurementPaymentAuthorizationModel } from "../src/models/ProcurementPaymentAuthorization.js";
import { ProcurementPaymentCorrectionModel } from "../src/models/ProcurementPaymentCorrection.js";
import { ProcurementPaymentTransactionModel } from "../src/models/ProcurementPaymentTransaction.js";
import { ProjectPurchaseOrderRevisionModel } from "../src/models/ProjectPurchaseOrderRevision.js";
import { buildIssuedPmcRouting } from "../src/services/pmc-client-payments/source.js";
import { lcTransaction } from "../src/services/procurement-lifecycle/transaction.js";
import { readVendorExpenses, vendorExpenseProjectIds } from "../src/services/project-vendor-expenses.js";

let db: Awaited<ReturnType<typeof startMongoReplicaSet>>;
beforeAll(async () => { db = await startMongoReplicaSet("vendor-expenses"); }, 120_000);
beforeEach(async () => { await db.clear(); });
afterAll(async () => { await db?.stop(); });

async function fixture(suffix: string, pmcCount = 0, gst = false) {
  const { projectId, orderId, vendorId, revisionId, lines } = await seedLifecycleFixture(suffix);
  const scope = { projectId, orderId, vendorId, orderRevisionId: revisionId };
  const items = lines.map((l, i) => i >= pmcCount ? { ...l, pricingMode: "sub_vendor" } : {
    ...l, pmcVendorPayable: true, pmcPaymentSplit: {
      version: 2, marginBps: 1000, vendorAmountPaise: l.amountPaise, lisnoAmountPaise: l.amountPaise / 10,
      estimatedValuePaise: l.amountPaise * 1.1, vendorPayablePaise: l.amountPaise, lisnoPayablePaise: l.amountPaise / 10,
      totalPayablePaise: l.amountPaise * 1.1, taxBasis: { subtotalPaise: l.amountPaise * 1.1, gstPaise: 0 }
    }
  });
  await EstimateClientReviewRoundModel.collection.updateOne({ projectId }, { $set: { "estimateSnapshot.lineItems": items } });
  const revision = await ProjectPurchaseOrderRevisionModel.collection.findOne({ _id: revisionId });
  const issued = revision!.lines.map((line: any) => ({
    ...line, estimateId: projectId + "-estimate", estimateVersion: 1, estimateReviewRoundId: projectId + "-review",
    gstPaise: gst ? line.netPaise / 10 : 0, totalPaise: gst ? line.netPaise * 11 / 10 : line.netPaise
  }));
  const totalPaise = gst ? 66_000 : 60_000;
  const milestones = ["advance", "final"].map(id => ({ id, name: id, basisPoints: 5000, amountPaise: totalPaise / 2 }));
  const routing = await lcTransaction(session => buildIssuedPmcRouting(projectId, issued, milestones, session));
  const awardId = projectId + "-award";
  const proposalRevisionId = awardId + "-proposal";
  await ProjectPurchaseOrderRevisionModel.collection.updateOne({ _id: revisionId }, { $set: {
    tenderAwardId: awardId, totalPaise, lines: issued, ...(routing && { pmcPaymentRouting: routing })
  } });
  await ProcurementBasketAwardRevisionModel.collection.insertOne({ _id: proposalRevisionId, projectId, vendorId, awardId, milestones } as any);
  const authorizationId = orderId + "-auth";
  const allocations = milestones.map((row, i) => {
    const netPaise = routing?.milestones[i]?.financeAmountPaise ?? row.amountPaise;
    return { milestoneId: row.id, netPaise, grossPaise: netPaise, withholdingPaise: 0 };
  });
  await ProcurementPaymentAuthorizationModel.collection.insertOne({ _id: authorizationId, ...scope, proposalRevisionId, allocations } as any);
  async function pay(id: string, advance: number, final = 0, replacesTransactionId?: string) {
    const parts = [advance, final].flatMap((amountPaise, i) => amountPaise ? [{ id: id + i, milestoneId: milestones[i]!.id, amountPaise }] : []);
    await ProcurementLifecycleEvidenceModel.collection.insertOne({
      _id: id + "-proof", projectId, entityId: id, purpose: "payment", sha256: "a".repeat(64)
    } as any);
    await ProcurementPaymentTransactionModel.collection.insertOne({
      _id: id, ...scope, paidAt: lifecycleAt, recordedAt: lifecycleAt, currency: "INR", amountPaise: advance + final,
      allocations: parts, authorizationId, evidenceIds: [id + "-proof"], normalizedReference: id.toUpperCase(), replacesTransactionId
    } as any);
  }
  const reverse = (transactionId: string) => ProcurementPaymentCorrectionModel.collection.insertOne({
    _id: transactionId + "-reversal", projectId, orderId, kind: "reversal", transactionId
  } as any);
  const read = async () => (await readVendorExpenses([projectId])).get(projectId)!;
  return { ...scope, pay, reverse, read };
}

describe("scheduled vendor expenses", () => {
  it("counts actual installments once across unequal projects and isolates UTC boundaries", async () => {
    const a = await fixture("one"), b = await fixture("two");
    expect((await a.read()).amountPaise).toBe(0);
    await a.pay("first", 15_000);
    await a.pay("rest", 5_000, 10_000);
    await b.pay("small", 2_000);
    const result = await readVendorExpenses([a.projectId, b.projectId]);
    expect(result.get(a.projectId)).toMatchObject({ amountPaise: 30_000, unresolved: false });
    expect(result.get(b.projectId)).toMatchObject({ amountPaise: 2_000, unresolved: false });
    expect(await lcTransaction(s => vendorExpenseProjectIds(lifecycleAt, new Date(+lifecycleAt + 1), s))).toHaveLength(2);
    expect(await lcTransaction(s => vendorExpenseProjectIds(new Date(+lifecycleAt - 1), lifecycleAt, s))).toEqual([]);
    await a.reverse("first");
    await a.pay("corrected", 12_000, 0, "first");
    expect(await a.read()).toMatchObject({ amountPaise: 27_000, unresolved: false });
    expect(await FinanceLedgerEntryModel.countDocuments()).toBe(0);
  });
  it("only accepts authorized finance allocations on mixed orders and excludes client payments", async () => {
    const mixed = await fixture("mix", 1);
    await mixed.pay("eligible", 25_000);
    expect(await mixed.read()).toMatchObject({ amountPaise: 25_000, unresolved: false });
    await mixed.pay("outside", 0, 25_001);
    expect(await mixed.read()).toMatchObject({ amountPaise: 25_000, unresolved: true });
    const pmc = await fixture("direct", 3);
    await pmc.pay("legacy", 10_000);
    expect(await pmc.read()).toMatchObject({ amountPaise: 0, unresolved: false });
  });
  it("keeps actual cash and net commitment relief distinct without installment rounding drift", async () => {
    const f = await fixture("tax", 0, true);
    await f.pay("partial", 4);
    await f.pay("remainder", 32_996, 33_000);
    const result = await f.read();
    expect(result.amountPaise).toBe(66_000);
    expect(result.payments.reduce((sum, p) => sum + p.commitmentReliefPaise, 0)).toBe(60_000);
  });
  it("uses net relief for a posted receipt and an additional GST-inclusive installment", async () => {
    const f = await fixture("tax-covered", 0, true);
    await f.pay("existing", 33_000);
    await f.pay("final", 0, 33_000);
    await FinanceLedgerEntryModel.collection.insertOne({
      _id: "posted", projectId: f.projectId, purchaseOrderId: f.orderId, paymentMilestoneId: "advance",
      type: "direct_spend", expenseClass: "procurement", status: "posted", amountPaise: 33_000, reference: "existing"
    } as any);
    await FinanceEntryDocumentModel.collection.insertOne({ _id: "receipt", projectId: f.projectId, entryId: "posted", sha256: "a".repeat(64) } as any);
    const result = await f.read();
    expect(result.coveredEntryRelief?.get("posted")).toBe(30_000);
    expect(result).toMatchObject({ amountPaise: 33_000, unresolved: false, payments: [{ commitmentReliefPaise: 30_000 }] });
  });
  it("requires evidence and a matching authorization before recognizing cash", async () => {
    const f = await fixture("invalid");
    await f.pay("no-proof", 4_000);
    await ProcurementLifecycleEvidenceModel.deleteMany({});
    expect(await f.read()).toMatchObject({ amountPaise: 0, unresolved: true, unresolvedPaidDates: [lifecycleAt] });
  });
  it("quarantines ambiguous ledger overlap and skips proven coverage until corrected", async () => {
    const f = await fixture("ledger");
    await f.pay("existing", 10_000);
    await FinanceLedgerEntryModel.collection.insertOne({
      _id: "posted", projectId: f.projectId, purchaseOrderId: f.orderId, paymentMilestoneId: "advance",
      type: "direct_spend", expenseClass: "procurement", status: "posted", amountPaise: 10_000, reference: "existing"
    } as any);
    expect(await f.read()).toMatchObject({ amountPaise: 0, unresolved: true });
    await FinanceEntryDocumentModel.collection.insertOne({ _id: "receipt", projectId: f.projectId, entryId: "posted", sha256: "a".repeat(64) } as any);
    expect(await f.read()).toMatchObject({ amountPaise: 0, unresolved: false });
    await f.pay("separate-installment", 3_000);
    expect(await f.read()).toMatchObject({ amountPaise: 3_000, unresolved: false });
    await f.reverse("separate-installment");
    expect(await f.read()).toMatchObject({ amountPaise: 0, unresolved: false });
    await f.reverse("existing");
    expect(await f.read()).toMatchObject({ amountPaise: 0, unresolved: true });
    await FinanceLedgerEntryModel.collection.updateOne({ _id: "posted" }, { $set: { status: "voided" } });
    expect(await f.read()).toMatchObject({ amountPaise: 0, unresolved: false });
  });
});
