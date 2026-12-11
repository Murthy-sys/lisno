import mongoose from 'mongoose';
import { beforeAll, afterAll, beforeEach, describe, it, expect, vi } from 'vitest';
import { startMongoReplicaSet } from './helpers/mongo-replica-set.js';
import { seedLifecycleFixture, lifecycleActor, lifecycleAt } from './fixtures/procurement-lifecycle.js';
import { createVendorPaymentChecksService } from '../src/services/vendor-payment-checks.service.js';
import { createPmcClientPaymentsService } from '../src/services/pmc-client-payments.service.js';
import { createAuditService } from '../src/services/audit.service.js';
import { createMemoryRepository } from '../src/repositories/memory.js';
import { EstimateClientReviewRoundModel } from '../src/models/EstimateClientReviewRound.js';
import { ProjectPurchaseOrderModel } from '../src/models/ProjectPurchaseOrder.js';
import { ProjectPurchaseOrderRevisionModel } from '../src/models/ProjectPurchaseOrderRevision.js';
import { ProcurementBasketAwardModel, ProcurementBasketAwardRevisionModel, ProcurementBasketAwardApprovalModel } from '../src/models/ProcurementBasketTender.js';
import { ProcurementPaymentAuthorizationModel } from '../src/models/ProcurementPaymentAuthorization.js';
import { ProcurementPaymentTransactionModel } from '../src/models/ProcurementPaymentTransaction.js';
import { ChatNotificationModel } from '../src/models/ChatNotification.js';
import { ProjectPaymentCertificationModel } from '../src/models/ProjectPaymentCertification.js';
import { UserModel } from '../src/models/User.js';
import { AiEstimatorKnowledgeVendorModel } from '../src/models/AiEstimatorKnowledgeVendor.js';
import { PmcPaymentDecisionModel } from '../src/models/PmcPaymentDecision.js';
import { PmcPaymentRequestModel } from '../src/models/PmcPaymentRequest.js';
import { PmcPaymentReceiptModel } from '../src/models/PmcPaymentReceipt.js';
import { buildIssuedPmcRouting, resolvePmcOrderRouting } from '../src/services/pmc-client-payments/source.js';
import { readPmcExecutionPaymentReadiness } from '../src/services/pmc-client-payments/readiness.js';
import type { FileStorage } from '../src/storage/storage.js';
import type { ValidatedUpload } from '../src/middleware/upload.js';
vi.mock('../src/services/vendor-readiness.service.js', () => ({ vendorActivation: vi.fn(async () => ({ effectiveStatus: 'active' })) }));
let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
const blobs = new Map<string, Buffer>();
let serial = 0;
const storage = { save: async (input: {
        data: Buffer;
    }) => { const reference = `blob-${++serial}`; blobs.set(reference, input.data); return { reference }; }, read: async (ref: string) => blobs.get(ref)!, delete: async (ref: string) => { blobs.delete(ref); } } as FileStorage;
const service = createPmcClientPaymentsService({ storage, audit: createAuditService(createMemoryRepository()), now: () => lifecycleAt });
beforeAll(async () => { replica = await startMongoReplicaSet(); await PmcPaymentRequestModel.init(); await PmcPaymentReceiptModel.init(); await PmcPaymentDecisionModel.init(); });
afterAll(async () => { await replica?.stop(); });
beforeEach(async () => { for (const c of Object.values(mongoose.connection.collections))
    await c.deleteMany({}); blobs.clear(); });
async function fixture(suffix = 'pmc') {
    const f = await seedLifecycleFixture(suffix);
    const lines = f.lines.map(l => ({ ...l, pmcVendorPayable: true, pmcPaymentSplit: { version: 2, marginBps: 1000, vendorAmountPaise: l.amountPaise, lisnoAmountPaise: l.amountPaise / 10, estimatedValuePaise: l.amountPaise * 1.1, vendorPayablePaise: l.amountPaise, lisnoPayablePaise: l.amountPaise / 10, totalPayablePaise: l.amountPaise * 1.1, taxBasis: { subtotalPaise: l.amountPaise * 1.1, gstPaise: 0 } } }));
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: `${f.projectId}-review` }, { $set: { 'estimateSnapshot.lineItems': lines } });
    const revision = await ProjectPurchaseOrderRevisionModel.findById(f.revisionId).lean();
    await ProjectPurchaseOrderRevisionModel.collection.updateOne({ _id: f.revisionId }, { $set: { totalPaise: 60000, tenderAwardId: `award-${suffix}`, lines: revision!.lines.map(l => ({ ...l, estimateId: `${f.projectId}-estimate`, estimateVersion: 1, estimateReviewRoundId: `${f.projectId}-review`, gstPaise: 0 })) } });
    await ProjectPurchaseOrderModel.collection.updateOne({ _id: f.orderId }, { $set: { version: 1, tenderAwardId: `award-${suffix}` } });
    await ProcurementBasketAwardModel.collection.insertOne({ _id: `award-${suffix}`, projectId: f.projectId, status: 'issued', issuedPurchaseOrderId: f.orderId, currentProposalRevisionId: `proposal-${suffix}` } as any);
    await ProcurementBasketAwardRevisionModel.collection.insertOne({ _id: `proposal-${suffix}`, awardId: `award-${suffix}`, projectId: f.projectId, vendorId: f.vendorId, milestones: [{ id: 'advance', name: 'Advance', amountPaise: 12000, basisPoints: 2000, reviewerSlots: [] }, { id: 'final', name: 'Final', amountPaise: 48000, basisPoints: 8000 }] } as any);
    const vendor = { ...lifecycleActor(`vendor-user-${suffix}`, 'vendor'), vendorId: f.vendorId };
    await UserModel.collection.insertOne({ _id: vendor.id, ...vendor, active: true } as any);
    await AiEstimatorKnowledgeVendorModel.collection.insertOne({ _id: f.vendorId, status: 'active' } as any);
    return { ...f, vendor };
}
async function approve(f: Awaited<ReturnType<typeof fixture>>, r: Awaited<ReturnType<typeof service.request>>) {
    return service.decide(f.client, f.projectId, r.id, { expectedVersion: r.version, sourceDigest: r.sourceDigest, decision: 'approve', idempotencyKey: 'approve-request-key' });
}
async function request(f: Awaited<ReturnType<typeof fixture>>, approved = true) {
    const page = await service.list(f.buyer, f.projectId, {});
    const o = page.opportunities.find(o => o.milestoneId === 'advance')!;
    expect(o.canRequest).toBe(true);
    const r = await service.request(f.buyer, f.projectId, { orderId: o.orderId, orderRevisionId: o.orderRevisionId, milestoneId: o.milestoneId, sourceDigest: o.sourceDigest, amountPaise: 12000, dueDate: '2026-11-28', idempotencyKey: 'request-key-1' });
    return approved ? approve(f, r) : r;
}
function file(content: string): ValidatedUpload { const data = Buffer.from(content); return { data, extension: '.png', mimeType: 'image/png', originalFilename: 'receipt.png', sizeBytes: data.length }; }
describe('PMC client direct payments', () => {
    it('requires vendor acknowledgement of full advance; remaining milestones do not block execution', async () => {
        const f = await fixture();
        let r = await request(f);
        expect((await readPmcExecutionPaymentReadiness(f.projectId, f.orderId)).ready).toBe(false);
        for (const [index, amount] of [4000, 8000].entries()) {
            r = await service.submit(f.client, f.projectId, r.id, { expectedVersion: r.version, sourceDigest: r.sourceDigest, amountPaise: amount, paidOn: '2026-11-27', method: 'upi', reference: `unique-${index}`, idempotencyKey: `submit-key-${index}` }, file(`receipt-${index}`));
            expect(r.pendingPaise).toBe(amount);
            expect((await readPmcExecutionPaymentReadiness(f.projectId, f.orderId)).ready).toBe(false);
            const receipt = r.receipts.find(x => !x.acknowledgedAt)!;
            const input = { expectedVersion: receipt.version, expectedRequestVersion: r.version, idempotencyKey: `ack-key-${index}` };
            r = await service.acknowledge(f.vendor, receipt.id, input);
            expect(await service.acknowledge(f.vendor, receipt.id, input)).toEqual(r);
        }
        expect(r.paidPaise).toBe(12000);
        expect((await readPmcExecutionPaymentReadiness(f.projectId, f.orderId)).ready).toBe(true);
        expect(await ProcurementPaymentTransactionModel.countDocuments()).toBe(0);
    });
    it('reserves multiple installments and acknowledges each before accepting a later milestone', async () => {
        const f = await fixture('installments');
        let r = await request(f);
        for (const [index, amountPaise] of [4000, 8000].entries()) {
            r = await service.submit(f.client, f.projectId, r.id, { expectedVersion: r.version, sourceDigest: r.sourceDigest, amountPaise, paidOn: '2026-11-27', method: 'upi', reference: `installment-${index}`, idempotencyKey: `installment-submit-${index}` }, file(`installment-proof-${index}`));
        }
        expect(r).toMatchObject({ paidPaise: 0, pendingPaise: 12000, availableToSubmitPaise: 0 });
        const ids = r.receipts.map(row => row.id).reverse();
        for (const id of ids) {
            const receipt = r.receipts.find(row => row.id === id)!;
            r = await service.acknowledge(f.vendor, id, { expectedVersion: receipt.version, expectedRequestVersion: r.version, idempotencyKey: `installment-ack-${id}` });
        }
        expect(r).toMatchObject({ paidPaise: 12000, pendingPaise: 0 });
        const final = (await service.list(f.buyer, f.projectId, {})).opportunities.find(row => row.milestoneId === 'final')!;
        expect(final.canRequest).toBe(true);
        let later = await service.request(f.buyer, f.projectId, { orderId: final.orderId, orderRevisionId: final.orderRevisionId, milestoneId: final.milestoneId, sourceDigest: final.sourceDigest, amountPaise: 48000, dueDate: '2026-12-15', idempotencyKey: 'later-milestone-request' });
        later = await approve(f, later);
        later = await service.submit(f.client, f.projectId, later.id, { expectedVersion: later.version, sourceDigest: later.sourceDigest, amountPaise: 10000, paidOn: '2026-11-27', method: 'upi', reference: 'later-installment', idempotencyKey: 'later-installment-submit' }, file('later-installment-proof'));
        const receipt = later.receipts[0]!;
        later = await service.acknowledge(f.vendor, receipt.id, { expectedVersion: receipt.version, expectedRequestVersion: later.version, idempotencyKey: 'later-installment-ack' });
        expect(later).toMatchObject({ paidPaise: 10000, pendingPaise: 0, availableToSubmitPaise: 38000 });
        expect(await PmcPaymentReceiptModel.countDocuments({ orderId: f.orderId, acknowledgedAt: { $ne: null } })).toBe(3);
    });
    it('rejects foreign clients and overpayment and cleans uploaded files on conflict', async () => {
        const f = await fixture(), other = await fixture('other');
        const r = await request(f);
        const input = { expectedVersion: r.version, sourceDigest: r.sourceDigest, amountPaise: 12001, paidOn: '2026-11-27', method: 'online', reference: 'overpay', idempotencyKey: 'submit-overpay' };
        await expect(service.submit(other.client, f.projectId, r.id, input, file('foreign'))).rejects.toMatchObject({ status: 404 });
        await expect(service.submit(f.client, f.projectId, r.id, input, file('overpay'))).rejects.toMatchObject({ status: 409 });
        expect(blobs.size).toBe(0);
        expect(await PmcPaymentReceiptModel.countDocuments()).toBe(0);
    });
    it('serializes concurrent receipts and rejects unrelated vendor acknowledgement and file access', async () => {
        const f = await fixture(), other = await fixture('other');
        const r = await request(f);
        const input = { expectedVersion: r.version, sourceDigest: r.sourceDigest, amountPaise: 8000, paidOn: '2026-11-27', method: 'upi', reference: 'race-one', idempotencyKey: 'race-one-key' };
        const results = await Promise.allSettled([service.submit(f.client, f.projectId, r.id, input, file('race-one')), service.submit(f.client, f.projectId, r.id, { ...input, reference: 'race-two', idempotencyKey: 'race-two-key' }, file('race-two'))]);
        expect(results.filter(x => x.status === 'fulfilled')).toHaveLength(1);
        expect(await PmcPaymentReceiptModel.countDocuments()).toBe(1);
        expect(blobs.size).toBe(1);
        const current = (await service.list(f.client, f.projectId, {})).items[0]!;
        const receipt = current.receipts[0]!;
        await expect(service.acknowledge(other.vendor, receipt.id, { expectedVersion: receipt.version, expectedRequestVersion: current.version, idempotencyKey: 'foreign-ack-key' })).rejects.toMatchObject({ status: 404 });
        await expect(service.file(other.client, f.projectId, receipt.id)).rejects.toMatchObject({ status: 404 });
        expect((await service.file(f.client, f.projectId, receipt.id)).bytes.length).toBeGreaterThan(0);
    });
    it('replays uploads without duplicate money or blobs and blocks changed issued source', async () => {
        const f = await fixture();
        const r = await request(f);
        const input = { expectedVersion: r.version, sourceDigest: r.sourceDigest, amountPaise: 4000, paidOn: '2026-11-27', method: 'upi', reference: 'repeat-txn', idempotencyKey: 'repeat-upload-key' };
        const uploaded = await service.submit(f.client, f.projectId, r.id, input, file('repeat'));
        expect(await service.submit(f.client, f.projectId, r.id, input, file('repeat'))).toEqual(uploaded);
        expect(blobs.size).toBe(1);
        expect(await ChatNotificationModel.countDocuments({ type: 'pmc.payment.updated' })).toBe(3);
        await ProjectPurchaseOrderModel.collection.updateOne({ _id: f.orderId }, { $set: { approvedTotalPaise: 60001 } });
        await expect(service.submit(f.client, f.projectId, r.id, { ...input, expectedVersion: uploaded.version, reference: 'second-txn', idempotencyKey: 'second-upload-key' }, file('second'))).rejects.toMatchObject({ status: 409 });
        expect(await PmcPaymentReceiptModel.countDocuments()).toBe(1);
        expect(blobs.size).toBe(1);
    });
    it('blocks new direct payments when legacy Finance authorizations exist', async () => {
        const f = await fixture();
        await ProcurementPaymentAuthorizationModel.collection.insertOne({ _id: 'legacy-finance-auth' as any, projectId: f.projectId, orderId: f.orderId });
        const page = await service.list(f.buyer, f.projectId, {});
        const advance = page.opportunities.find(x => x.milestoneId === 'advance')!;
        expect(advance.canRequest).toBe(false);
        expect(advance.blockers.some(x => x.code === 'PMC_HISTORICAL_PAYMENT_REVIEW')).toBe(true);
    });
    it('requires stored mixed routing and verifies it against immutable source', async () => {
        const f = await fixture();
        await EstimateClientReviewRoundModel.collection.updateOne({_id:`${f.projectId}-review`}, {$set:{'estimateSnapshot.lineItems.1.pricingMode':'sub_vendor'}});
        expect((await resolvePmcOrderRouting(f.projectId,f.orderId)).available).toBe(false);
        const revision=await ProjectPurchaseOrderRevisionModel.findById(f.revisionId).lean();
        const proposal=await ProcurementBasketAwardRevisionModel.findOne({projectId:f.projectId}).lean();
        const routing=await mongoose.connection.transaction(session=>buildIssuedPmcRouting(f.projectId,revision!.lines,proposal!.milestones,session));
        expect(routing!.lines.filter(l=>l.route==='lisno_finance')).toHaveLength(1);
        await ProjectPurchaseOrderRevisionModel.collection.updateOne({_id:f.revisionId},{$set:{pmcPaymentRouting:routing}});
        const source=await resolvePmcOrderRouting(f.projectId,f.orderId);
        expect(source.available).toBe(true);expect(source.financeTotalPaise).toBe(20000);expect(source.pmcTotalPaise).toBe(40000);
        await ProjectPurchaseOrderRevisionModel.collection.updateOne({_id:f.revisionId},{$set:{'pmcPaymentRouting.milestones.0.pmcAmountPaise':1}});
        expect((await resolvePmcOrderRouting(f.projectId,f.orderId)).available).toBe(false);
    });

    it('uses Client approval for later milestones without internal certification', async () => {
        const f = await fixture();
        await ProcurementBasketAwardRevisionModel.collection.updateOne({ projectId: f.projectId }, { $set: { 'milestones.1.reviewerSlots': ['procurement', 'designer'] } });
        const o = (await service.list(f.buyer, f.projectId, {})).opportunities.find(x => x.milestoneId === 'final')!;
        expect(o.canRequest).toBe(true);
        let r = await service.request(f.buyer, f.projectId, { orderId: o.orderId, orderRevisionId: o.orderRevisionId, milestoneId: 'final', sourceDigest: o.sourceDigest, amountPaise: 48000, dueDate: '2026-11-28', idempotencyKey: 'final-request-key' });
        expect(r.approvalStatus).toBe('pending');
        const before = { expectedVersion: r.version, sourceDigest: r.sourceDigest, amountPaise: 4000, paidOn: '2026-11-27', method: 'upi', reference: 'final-receipt', idempotencyKey: 'final-receipt-key' };
        await expect(service.submit(f.client, f.projectId, r.id, before, file('final'))).rejects.toMatchObject({ status: 409 });
        expect(blobs.size).toBe(0);
        r = await approve(f, r);
        r = await service.submit(f.client, f.projectId, r.id, { ...before, expectedVersion: r.version }, file('final'));
        expect(await ProjectPaymentCertificationModel.countDocuments()).toBe(0);
        expect((await service.list(f.vendor, f.projectId, {})).items[0]!.receipts[0]!.canAcknowledge).toBe(true);
        r = await service.acknowledge(f.vendor, r.receipts[0]!.id, { expectedVersion: 1, expectedRequestVersion: r.version, idempotencyKey: 'final-ack-key' });
        expect(r.paidPaise).toBe(4000);
        expect((await readPmcExecutionPaymentReadiness(f.projectId, f.orderId)).ready).toBe(false);
    });
    it('scopes immutable Client decisions and rejects stale or contradictory decisions', async () => {
        const f = await fixture(), other = await fixture('other');
        const r = await request(f, false);
        const input = { expectedVersion: r.version, sourceDigest: r.sourceDigest, decision: 'approve', idempotencyKey: 'client-decision-key', reason: 'Reviewed vendor payment' };
        expect((await service.list(f.client, f.projectId, {})).items[0]).toMatchObject({ approvalStatus: 'pending', canApprove: true, canReject: true, canSubmit: false });
        for (const actor of [f.buyer, f.vendor, other.client])
            await expect(service.decide(actor, f.projectId, r.id, input)).rejects.toMatchObject({ status: 404 });
        await expect(service.decide(f.client, f.projectId, r.id, { ...input, expectedVersion: 99 })).rejects.toMatchObject({ status: 409 });
        await expect(service.decide(f.client, f.projectId, r.id, { ...input, sourceDigest: '0'.repeat(64) })).rejects.toMatchObject({ status: 409 });
        const approved = await service.decide(f.client, f.projectId, r.id, input);
        expect(approved).toMatchObject({ approvalStatus: 'approved', canApprove: false, canReject: false, canSubmit: true, clientDecision: { decision: 'approve', actorId: f.client.id, reason: input.reason } });
        expect(await service.decide(f.client, f.projectId, r.id, input)).toEqual(approved);
        await expect(service.decide(f.client, f.projectId, r.id, { ...input, decision: 'reject', expectedVersion: approved.version })).rejects.toMatchObject({ status: 409 });
        expect(await PmcPaymentDecisionModel.countDocuments()).toBe(1);
        expect((await readPmcExecutionPaymentReadiness(f.projectId, f.orderId)).ready).toBe(false);
    });
    it('releases a rejected request reservation for a fresh request without deleting its history', async () => {
        const f = await fixture();
        const r = await request(f, false);
        const input = { expectedVersion: r.version, sourceDigest: r.sourceDigest, decision: 'reject', reason: 'Please correct due date', idempotencyKey: 'reject-request-key' };
        const rejected = await service.decide(f.client, f.projectId, r.id, input);
        expect(rejected).toMatchObject({ status: 'rejected', approvalStatus: 'rejected', canSubmit: false });
        expect(await service.decide(f.client, f.projectId, r.id, input)).toEqual(rejected);
        await expect(service.submit(f.client, f.projectId, r.id, { expectedVersion: rejected.version, sourceDigest: r.sourceDigest, amountPaise: 12000, paidOn: '2026-11-27', method: 'upi', reference: 'rejected-payment', idempotencyKey: 'rejected-receipt-key' }, file('rejected'))).rejects.toMatchObject({ status: 409 });
        const o = (await service.list(f.buyer, f.projectId, {})).opportunities.find(x => x.milestoneId === 'advance')!;
        expect(o).toMatchObject({ canRequest: true, availableToRequestPaise: 12000 });
        const fresh = await service.request(f.buyer, f.projectId, { orderId: o.orderId, orderRevisionId: o.orderRevisionId, milestoneId: o.milestoneId, sourceDigest: o.sourceDigest, amountPaise: 12000, dueDate: '2026-11-29', idempotencyKey: 'fresh-request-key' });
        expect(fresh.id).not.toBe(r.id);
        expect(fresh.approvalStatus).toBe('pending');
        expect(await PmcPaymentRequestModel.countDocuments()).toBe(2);
        expect(await PmcPaymentDecisionModel.countDocuments()).toBe(1);
        expect(blobs.size).toBe(0);
    });
    it('blocks approval after issued scope changes and leaves the request pending', async () => {
        const f = await fixture(), r = await request(f, false);
        await ProcurementBasketAwardRevisionModel.collection.updateOne({ projectId: f.projectId }, { $set: { 'milestones.0.amountPaise': 18000, 'milestones.1.amountPaise': 42000 } });
        const visible = (await service.list(f.client, f.projectId, {})).items[0]!;
        expect(visible).toMatchObject({ approvalStatus: 'pending', canApprove: false, canReject: false });
        await expect(service.decide(f.client, f.projectId, r.id, { expectedVersion: r.version, sourceDigest: r.sourceDigest, decision: 'approve', idempotencyKey: 'stale-source-key' })).rejects.toMatchObject({ status: 409 });
        expect(await PmcPaymentDecisionModel.countDocuments()).toBe(0);
    });
    it('rolls back decision and request projection when transactional audit fails', async () => {
        const f = await fixture(), r = await request(f, false);
        const audit = createAuditService(createMemoryRepository());
        vi.spyOn(audit, 'appendInMongoTransaction').mockRejectedValueOnce(new Error('audit unavailable'));
        const failing = createPmcClientPaymentsService({ storage, audit, now: () => lifecycleAt });
        const input = { expectedVersion: r.version, sourceDigest: r.sourceDigest, decision: 'approve', idempotencyKey: 'rollback-decision-key' };
        await expect(failing.decide(f.client, f.projectId, r.id, input)).rejects.toThrow('audit unavailable');
        expect(await PmcPaymentDecisionModel.countDocuments()).toBe(0);
        expect(await PmcPaymentRequestModel.findById(r.id).lean()).toMatchObject({ version: r.version, approvalStatus: 'pending' });
        expect((await service.decide(f.client, f.projectId, r.id, input)).approvalStatus).toBe('approved');
    });
    it('serializes competing approve and reject decisions', async () => {
        const f = await fixture(), r = await request(f, false);
        const input = { expectedVersion: r.version, sourceDigest: r.sourceDigest };
        const results = await Promise.allSettled([
            service.decide(f.client, f.projectId, r.id, { ...input, decision: 'approve', idempotencyKey: 'race-approve-key' }),
            service.decide(f.client, f.projectId, r.id, { ...input, decision: 'reject', idempotencyKey: 'race-reject-key' })
        ]);
        expect(results.filter(x => x.status === 'fulfilled')).toHaveLength(1);
        expect(await PmcPaymentDecisionModel.countDocuments()).toBe(1);
        const row = await PmcPaymentRequestModel.findById(r.id).lean();
        const decision = await PmcPaymentDecisionModel.findOne({ requestId: r.id }).lean();
        expect(row!.approvalStatus).toBe(decision!.decision === 'approve' ? 'approved' : 'rejected');
    });
    it('keeps legacy receipts acknowledgeable while requiring Client approval for further receipts', async () => {
        const f = await fixture();
        let r = await request(f);
        r = await service.submit(f.client, f.projectId, r.id, { expectedVersion: r.version, sourceDigest: r.sourceDigest, amountPaise: 4000, paidOn: '2026-11-27', method: 'upi', reference: 'legacy-part', idempotencyKey: 'legacy-upload-key' }, file('legacy'));
        // Simulate pre-decision persisted history without changing the receipt.
        await PmcPaymentDecisionModel.deleteMany({ requestId: r.id });
        await PmcPaymentRequestModel.collection.updateOne({ _id: r.id }, { $unset: { approvalStatus: '' } });
        const visible = (await service.list(f.client, f.projectId, {})).items[0]!;
        expect(visible).toMatchObject({ approvalStatus: 'pending', pendingPaise: 4000, canSubmit: false, canApprove: true, canReject: false });
        await expect(service.decide(f.client, f.projectId, r.id, { expectedVersion: r.version, sourceDigest: r.sourceDigest, decision: 'reject', idempotencyKey: 'legacy-reject-key' })).rejects.toMatchObject({ status: 409 });
        r = await service.acknowledge(f.vendor, r.receipts[0]!.id, { expectedVersion: 1, expectedRequestVersion: r.version, idempotencyKey: 'legacy-ack-key' });
        expect(r).toMatchObject({ paidPaise: 4000, approvalStatus: 'pending', availableToSubmitPaise: 8000 });
        r = await approve(f, r);
        expect(r).toMatchObject({ paidPaise: 4000, approvalStatus: 'approved', canSubmit: true });
    });
    it('blocks payment reuse after an issued source changes within the same revision',async()=>{
        const f=await fixture();await request(f);
        await ProcurementBasketAwardRevisionModel.collection.updateOne({projectId:f.projectId},{$set:{'milestones.0.amountPaise':18000,'milestones.1.amountPaise':42000}});
        const o=(await service.list(f.buyer,f.projectId,{})).opportunities.find(x=>x.milestoneId==='advance')!;
        expect(o.canRequest).toBe(false);expect(o.blockers.some(x=>x.code==='PMC_PAYMENT_PREVIOUS_SOURCE')).toBe(true);
        const readiness=await readPmcExecutionPaymentReadiness(f.projectId,f.orderId);expect(readiness.ready).toBe(false);expect(readiness.blockers.some(x=>x.code==='PMC_PAYMENT_PREVIOUS_SOURCE')).toBe(true);
        await expect(service.request(f.buyer,f.projectId,{orderId:o.orderId,orderRevisionId:o.orderRevisionId,milestoneId:'advance',sourceDigest:o.sourceDigest,amountPaise:6000,dueDate:'2026-11-28',idempotencyKey:'amended-request-key'})).rejects.toMatchObject({status:409});
    });

    it('reports the time cumulative acknowledged receipts cover the advance, not first or latest receipt time', async () => {
        const f=await fixture();const source=await resolvePmcOrderRouting(f.projectId,f.orderId);
        for (const [i,amountPaise] of [4000,8000,1000].entries()) {
            await PmcPaymentReceiptModel.collection.insertOne({_id:`timed-${i}`,projectId:f.projectId,orderId:f.orderId,orderRevisionId:f.revisionId,milestoneId:'advance',sourceDigest:source.sourceDigest,amountPaise,acknowledgedAt:new Date(`2026-11-${25+i}T06:00:00Z`),requestId:`timed-request-${i}`,submittedById:f.client.id,idempotencyKey:`timed-key-${i}`,vendorId:f.vendorId,normalizedReference:`timed-ref-${i}`,fileHash:`timed-hash-${i}`} as any);
            const readiness=await readPmcExecutionPaymentReadiness(f.projectId,f.orderId);
            expect(readiness.advanceAcknowledgedAt).toBe(i===0?null:'2026-11-26T06:00:00.000Z');
        }
    });

});

describe('Client PMC payment scope panels', () => {
    it('indexes all authorized orders independently from order-filtered pagination and never merges the same vendor', async () => {
        const f = await fixture('panels'), foreign = await fixture('panels-foreign');
        const original = await request(f);
        const foreignRequest = await request(foreign);
        const row = await PmcPaymentRequestModel.findById(original.id).lean();
        const order = await ProjectPurchaseOrderModel.findById(f.orderId).lean();
        const revision = await ProjectPurchaseOrderRevisionModel.findById(f.revisionId).lean();
        const secondOrderId = `${f.orderId}-second`, secondRevisionId = `${f.revisionId}-second`;
        await ProjectPurchaseOrderModel.collection.insertOne({ ...order, _id: secondOrderId, orderNumber: 'PO-second', approvedRevisionId: secondRevisionId } as any);
        await ProjectPurchaseOrderRevisionModel.collection.insertOne({ ...revision, _id: secondRevisionId, orderId: secondOrderId, lines: [revision!.lines[1]] } as any);
        await PmcPaymentRequestModel.collection.insertMany(Array.from({ length: 22 }, (_, i) => ({ ...row,
            _id: `panel-request-${i}`, orderId: secondOrderId, orderNumber: 'PO-second', orderRevisionId: secondRevisionId,
            idempotencyKey: `panel-key-${i}`, amountPaise: i + 1, createdAt: new Date(lifecycleAt.getTime() + i + 1) })) as any);
        const thirdOrderId = `${f.orderId}-third`, thirdRevisionId = `${f.revisionId}-third`;
        await ProjectPurchaseOrderModel.collection.insertOne({ ...order, _id: thirdOrderId, vendorId: 'another-vendor', vendorName: 'Another vendor', orderNumber: 'PO-third', approvedRevisionId: thirdRevisionId } as any);
        await ProjectPurchaseOrderRevisionModel.collection.insertOne({ ...revision, _id: thirdRevisionId, orderId: thirdOrderId, vendorId: 'another-vendor', lines: [revision!.lines[2]] } as any);
        await PmcPaymentRequestModel.collection.insertOne({ ...row, _id: 'third-vendor-request', vendorId: 'another-vendor', vendorName: 'Another vendor', orderId: thirdOrderId, orderRevisionId: thirdRevisionId, idempotencyKey: 'third-vendor-key', amountPaise: 99 } as any);
        const page = await service.list(f.client, f.projectId, { orderId: secondOrderId, limit: 20 });
        expect(page.total).toBe(22);
        expect(page.items).toHaveLength(20);
        expect(page.items.every(item => item.orderId === secondOrderId)).toBe(true);
        expect(page.clientScope?.orders).toHaveLength(3);
        const first = page.clientScope!.orders.find(item => item.orderId === f.orderId)!;
        const second = page.clientScope!.orders.find(item => item.orderId === secondOrderId)!;
        expect(first.vendorId).toBe(second.vendorId);
        expect(first.requestCount).toBe(1);
        expect(second.requestCount).toBe(22);
        expect(page.clientScope!.orders.find(item => item.orderId === thirdOrderId)).toMatchObject({ vendorId: 'another-vendor', requestCount: 1 });
        expect(first.scopeLines.map(line => line.mainLineId)).toEqual(f.lines.map(line => line.mainLineId));
        expect(second.scopeLines.map(line => line.mainLineId)).toEqual([f.lines[1]!.mainLineId]);
        const next = await service.list(f.client, f.projectId, { orderId: secondOrderId, limit: 20, offset: 20 });
        expect(next.items).toHaveLength(2);
        expect(next.clientScope).toEqual(page.clientScope);
        const inaccessible = await service.list(f.client, f.projectId, { orderId: foreignRequest.orderId });
        expect(inaccessible.items).toEqual([]);
        expect(inaccessible.total).toBe(0);
        expect(inaccessible.clientScope?.orders.some(item => item.orderId === foreignRequest.orderId)).toBe(false);
        await expect(service.list(foreign.client, f.projectId, {})).rejects.toMatchObject({ status: 404 });
        expect((await service.list(f.buyer, f.projectId, {})).clientScope).toBeUndefined();
    });

    it('uses the issued historical snapshot and retains unresolved orders without modifying routing digests', async () => {
        const f = await fixture('historical-scope');
        const original = await request(f);
        const before = await resolvePmcOrderRouting(f.projectId, f.orderId);
        const scoped = await service.list(f.client, f.projectId, {});
        expect(scoped.clientScope?.sourceAvailable).toBe(true);
        expect(scoped.clientScope?.approvedLines).toHaveLength(3);
        expect(scoped.clientScope?.orders[0]?.scopeLines).toHaveLength(3);
        expect((await resolvePmcOrderRouting(f.projectId, f.orderId)).sourceDigest).toBe(before.sourceDigest);
        // A round from a different project must not supply identity even with matching source keys.
        await EstimateClientReviewRoundModel.collection.updateOne({ _id: `${f.projectId}-review` }, { $set: { projectId: 'foreign-project' } });
        const missing = await service.list(f.client, f.projectId, {});
        expect(missing.items[0]?.id).toBe(original.id);
        expect(missing.clientScope?.orders[0]?.scopeLines.every(line => line.mainLineId === null)).toBe(true);
        await ProjectPurchaseOrderRevisionModel.collection.deleteOne({ _id: f.revisionId });
        const unresolved = await service.list(f.client, f.projectId, {});
        expect(unresolved.clientScope?.orders[0]).toMatchObject({ orderId: f.orderId, requestCount: 1, scopeLines: [] });
    });

    it('shows approved unawarded PMC scope without manufacturing requests', async () => {
        const f = await fixture('unawarded-scope');
        await EstimateClientReviewRoundModel.collection.updateOne({ _id: `${f.projectId}-review` }, { $set: {
            'estimateSnapshot.lineItems.0.itemType': 'temporary', 'estimateSnapshot.lineItems.0.customizationType': 'custom'
        } });
        const page = await service.list(f.client, f.projectId, {});
        expect(page.items).toEqual([]);
        expect(page.clientScope?.approvedLines).toHaveLength(3);
        expect(page.clientScope?.approvedLines.map(line => line.mainLineId)).toEqual(f.lines.map(line => line.mainLineId));
        expect(page.clientScope?.orders).toEqual([]);
        await ProcurementBasketAwardRevisionModel.collection.updateOne({ _id: 'proposal-unawarded-scope' }, { $set: { approvalRoute: 'client', clientId: f.client.id } });
        const issuedWithoutRequests = await service.list(f.client, f.projectId, {});
        expect(issuedWithoutRequests.clientScope?.orders).toHaveLength(1);
        expect(issuedWithoutRequests.clientScope?.orders[0]).toMatchObject({ orderId: f.orderId, requestCount: 0, awardId: 'award-unawarded-scope' });
    });
});

async function directFixture(suffix = 'direct') {
    const f = await fixture(suffix);
    await ProcurementBasketAwardRevisionModel.collection.updateOne({ _id: `proposal-${suffix}` }, { $set: { approvalRoute: 'client', clientId: f.client.id, proposalDigest: 'a'.repeat(64) } });
    await ProcurementBasketAwardApprovalModel.collection.insertOne({ _id: `client-approval-${suffix}`, projectId: f.projectId,
        awardId: `award-${suffix}`, proposalRevisionId: `proposal-${suffix}`, slot: 'client', actorId: f.client.id,
        decision: 'approve', proposalDigest: 'a'.repeat(64) } as any);
    return f;
}
async function directInput(f: Awaited<ReturnType<typeof fixture>>, key = 'direct-payment-key') {
    const page = await service.list(f.client, f.projectId, { orderId: f.orderId });
    const o = page.directOpportunities!.find(o => o.milestoneId === 'advance')!;
    return { orderRevisionId: o.orderRevisionId, sourceDigest: o.sourceDigest, milestoneId: o.milestoneId,
        ...(o.requestId ? { requestId: o.requestId, expectedVersion: o.expectedVersion! } : {}),
        amountPaise: 4000, paidOn: '2026-11-27', method: 'upi' as const, reference: key, idempotencyKey: key };
}
describe('PMC issued-order direct receipt entry', () => {
    it('creates the context, client confirmation and receipt once and routes acknowledgement to the exact vendor', async () => {
        const f = await directFixture(), other = await directFixture('direct-other');
        const input = await directInput(f);
        expect(await PmcPaymentRequestModel.countDocuments()).toBe(0);
        const submitted = await service.submitDirect(f.client, f.projectId, f.orderId, input, file('direct-evidence'));
        expect(submitted).toMatchObject({ vendorId: f.vendorId, approvalStatus: 'approved', version: 3, amountPaise: 12000, pendingPaise: 4000, paidPaise: 0, availableToSubmitPaise: 8000 });
        expect(await service.submitDirect(f.client, f.projectId, f.orderId, input, file('direct-evidence'))).toEqual(submitted);
        expect(await PmcPaymentRequestModel.countDocuments()).toBe(1);
        expect(await PmcPaymentDecisionModel.countDocuments()).toBe(1);
        expect(await PmcPaymentReceiptModel.countDocuments()).toBe(1);
        expect(blobs.size).toBe(1);
        expect(await ChatNotificationModel.countDocuments({ recipientId: f.vendor.id, type: 'pmc.payment.updated' })).toBe(1);
        expect(await ChatNotificationModel.countDocuments({ recipientId: other.vendor.id })).toBe(0);
        const checks = createVendorPaymentChecksService({ storage, audit: createAuditService(createMemoryRepository()), now: () => lifecycleAt });
        const pending = await checks.list(f.vendor);
        expect(pending.items).toEqual(expect.arrayContaining([expect.objectContaining({ id: submitted.receipts[0]!.id, orderId: f.orderId, vendorId: f.vendorId, status: 'pending', amountPaise: 4000 })]));
        expect((await checks.list(other.vendor)).items).toHaveLength(0);
        const receipt = submitted.receipts[0]!;
        await expect(service.acknowledge(other.vendor, receipt.id, { expectedVersion: 1, expectedRequestVersion: submitted.version, idempotencyKey: 'bad-vendor-ack' })).rejects.toMatchObject({ status: 404 });
        const acknowledged = await service.acknowledge(f.vendor, receipt.id, { expectedVersion: 1, expectedRequestVersion: submitted.version, idempotencyKey: 'direct-vendor-ack' });
        expect(acknowledged).toMatchObject({ paidPaise: 4000, pendingPaise: 0 });
        const nextInput = await directInput(f, 'direct-second-payment');
        expect(nextInput.requestId).toBe(submitted.id);
        const reused = await service.submitDirect(f.client, f.projectId, f.orderId, nextInput, file('second-evidence'));
        expect(reused).toMatchObject({ id: submitted.id, paidPaise: 4000, pendingPaise: 4000 });
        expect(await PmcPaymentRequestModel.countDocuments()).toBe(1);
    });
    it('blocks foreign clients, altered source, overpayment and duplicate receipt without partial records', async () => {
        const f = await directFixture(), other = await directFixture('foreign-direct');
        const input = await directInput(f);
        await expect(service.submitDirect(other.client, f.projectId, f.orderId, input, file('foreign'))).rejects.toMatchObject({ status: 404 });
        await expect(service.submitDirect(f.client, f.projectId, f.orderId, { ...input, sourceDigest: 'b'.repeat(64) }, file('stale'))).rejects.toMatchObject({ status: 409 });
        await expect(service.submitDirect(f.client, f.projectId, f.orderId, { ...input, amountPaise: 12001 }, file('over'))).rejects.toMatchObject({ status: 409 });
        expect(await PmcPaymentRequestModel.countDocuments()).toBe(0);
        expect(blobs.size).toBe(0);
        await service.submitDirect(f.client, f.projectId, f.orderId, input, file('unique'));
        const next = await directInput(f, 'duplicate-reference');
        await expect(service.submitDirect(f.client, f.projectId, f.orderId, { ...next, reference: input.reference }, file('another'))).rejects.toMatchObject({ status: 409 });
        expect(await PmcPaymentReceiptModel.countDocuments()).toBe(1);
        expect(blobs.size).toBe(1);
    });
    it('never bypasses pending or rejected decisions and safely reuses an approved request', async () => {
        const f = await directFixture();
        const pending = await request(f, false);
        const input = await directInput(f);
        await expect(service.submitDirect(f.client, f.projectId, f.orderId, input, file('pending'))).rejects.toMatchObject({ status: 409 });
        await service.decide(f.client, f.projectId, pending.id, { expectedVersion: pending.version, sourceDigest: pending.sourceDigest, decision: 'reject', idempotencyKey: 'reject-direct-key' });
        await expect(service.submitDirect(f.client, f.projectId, f.orderId, input, file('rejected'))).rejects.toMatchObject({ status: 409 });
        expect(await PmcPaymentReceiptModel.countDocuments()).toBe(0);
        const second = await directFixture('approved-reuse');
        const existing = await request(second);
        const command = await directInput(second);
        const result = await service.submitDirect(second.client, second.projectId, second.orderId, command, file('reuse-approved'));
        expect(result.id).toBe(existing.id);
        expect(await PmcPaymentRequestModel.countDocuments({ projectId: second.projectId })).toBe(1);
    });
    it('requires exact client approval and a usable vendor identity', async () => {
        const f = await directFixture();
        const input = await directInput(f);
        await ProcurementBasketAwardApprovalModel.collection.updateOne({ projectId: f.projectId }, { $set: { proposalDigest: 'b'.repeat(64) } });
        await expect(service.submitDirect(f.client, f.projectId, f.orderId, input, file('wrong-approval'))).rejects.toMatchObject({ status: 409 });
        await ProcurementBasketAwardApprovalModel.collection.updateOne({ projectId: f.projectId }, { $set: { proposalDigest: 'a'.repeat(64) } });
        await UserModel.collection.updateOne({ _id: f.vendor.id }, { $set: { active: false } });
        expect((await service.list(f.client, f.projectId)).directOpportunities![0]!.blockers).toContainEqual(expect.objectContaining({ code: 'PMC_VENDOR_ACCESS_REQUIRED' }));
        await expect(service.submitDirect(f.client, f.projectId, f.orderId, input, file('inactive-vendor'))).rejects.toMatchObject({ status: 409 });
        expect(await PmcPaymentReceiptModel.countDocuments()).toBe(0);
        expect(await PmcPaymentRequestModel.countDocuments()).toBe(0);
        expect(blobs.size).toBe(0);
    });
    it('replays simultaneous identical submissions once and separates unequal payments for different vendors', async () => {
        const first = await directFixture('asymmetric-first'), second = await directFixture('asymmetric-second');
        const input = await directInput(first, 'same-concurrent-key');
        const repeated = await Promise.all([
            service.submitDirect(first.client, first.projectId, first.orderId, input, file('same-concurrent-evidence')),
            service.submitDirect(first.client, first.projectId, first.orderId, input, file('same-concurrent-evidence'))
        ]);
        expect(repeated[0]!.id).toBe(repeated[1]!.id);
        const otherInput = { ...await directInput(second, 'unequal-payment-key'), milestoneId: 'final', amountPaise: 17000 };
        const other = await service.submitDirect(second.client, second.projectId, second.orderId, otherInput, file('unequal-evidence'));
        expect(other).toMatchObject({ vendorId: second.vendorId, amountPaise: 48000, pendingPaise: 17000 });
        expect(await PmcPaymentRequestModel.countDocuments()).toBe(2);
        expect(await PmcPaymentReceiptModel.countDocuments()).toBe(2);
        expect(await ChatNotificationModel.countDocuments({ recipientId: first.vendor.id })).toBe(1);
        expect(await ChatNotificationModel.countDocuments({ recipientId: second.vendor.id })).toBe(1);
        expect((await service.list(first.client, first.projectId)).items.map(r => r.vendorId)).toEqual([first.vendorId]);
        expect(blobs.size).toBe(2);
    });
    it('blocks ambiguous vendor bindings and payment history from an older source', async () => {
        const f = await directFixture('old-source');
        const input = await directInput(f);
        await UserModel.collection.insertOne({ _id: 'duplicate-vendor-login', role: 'vendor', vendorId: f.vendorId, active: false } as any);
        await expect(service.submitDirect(f.client, f.projectId, f.orderId, input, file('ambiguous'))).rejects.toMatchObject({ status: 409 });
        await UserModel.collection.deleteOne({ _id: 'duplicate-vendor-login' });
        const existing = await request(f);
        await PmcPaymentRequestModel.collection.updateOne({ _id: existing.id }, { $set: { sourceDigest: 'f'.repeat(64) } });
        const opportunities = (await service.list(f.client, f.projectId)).directOpportunities!;
        expect(opportunities.find(o => o.milestoneId === 'final')!.blockers).toContainEqual(expect.objectContaining({ code: 'PMC_PAYMENT_PREVIOUS_SOURCE' }));
        await expect(service.submitDirect(f.client, f.projectId, f.orderId, { ...input, milestoneId: 'final' }, file('old-source'))).rejects.toMatchObject({ status: 409 });
        expect(await PmcPaymentReceiptModel.countDocuments()).toBe(0);
        expect(blobs.size).toBe(0);
    });
    it('serializes a direct receipt against a concurrent Procurement request without double reservation', async () => {
        const f = await directFixture('procurement-race');
        const input = await directInput(f, 'direct-procurement-race');
        const results = await Promise.allSettled([
            service.submitDirect(f.client, f.projectId, f.orderId, input, file('procurement-race')),
            service.request(f.buyer, f.projectId, { orderId: f.orderId, orderRevisionId: input.orderRevisionId,
                milestoneId: input.milestoneId, sourceDigest: input.sourceDigest, amountPaise: 12000,
                dueDate: '2026-11-28', idempotencyKey: 'procurement-concurrent-key' })
        ]);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        const requests = await PmcPaymentRequestModel.find({ projectId: f.projectId }).lean();
        expect(requests).toHaveLength(1);
        expect(requests[0]!.amountPaise).toBe(12000);
        const receipts = await PmcPaymentReceiptModel.countDocuments({ projectId: f.projectId });
        expect(receipts).toBe(results[0]!.status === 'fulfilled' ? 1 : 0);
        expect(blobs.size).toBe(receipts);
    });
    it('serializes new-context races and retains no records when storage or transactional notification fails', async () => {
        const f = await directFixture();
        const input = { ...await directInput(f), amountPaise: 8000 };
        const results = await Promise.allSettled([
            service.submitDirect(f.client, f.projectId, f.orderId, input, file('race-first')),
            service.submitDirect(f.client, f.projectId, f.orderId, { ...input, reference: 'race-second', idempotencyKey: 'race-second-key' }, file('race-second'))
        ]);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        expect(await PmcPaymentRequestModel.countDocuments()).toBe(1);
        expect(await PmcPaymentReceiptModel.countDocuments()).toBe(1);
        expect(blobs.size).toBe(1);
        const other = await directFixture('rollback-direct');
        const otherInput = await directInput(other, 'rollback-payment-key');
        const failure = vi.spyOn(ChatNotificationModel, 'updateOne').mockRejectedValueOnce(new Error('notification persistence failed'));
        await expect(service.submitDirect(other.client, other.projectId, other.orderId, otherInput, file('rollback'))).rejects.toThrow('notification persistence failed');
        failure.mockRestore();
        expect(await PmcPaymentRequestModel.countDocuments({ projectId: other.projectId })).toBe(0);
        expect(await PmcPaymentDecisionModel.countDocuments({ projectId: other.projectId })).toBe(0);
        expect(await PmcPaymentReceiptModel.countDocuments({ projectId: other.projectId })).toBe(0);
        expect(blobs.size).toBe(1);
        const failedStorage = createPmcClientPaymentsService({ storage: { ...storage, save: async () => { throw new Error('storage failed'); } }, audit: createAuditService(createMemoryRepository()), now: () => lifecycleAt });
        await expect(failedStorage.submitDirect(other.client, other.projectId, other.orderId, otherInput, file('storage'))).rejects.toThrow('storage failed');
        expect(await PmcPaymentRequestModel.countDocuments({ projectId: other.projectId })).toBe(0);
    });
});

describe('Client awarded order summary', () => {
    const summary = async (f: Awaited<ReturnType<typeof fixture>>, offset = 0) =>
        (await service.list(f.client, f.projectId, { limit: 1, offset })).clientScope!.orders.find(o => o.orderId === f.orderId)!.paymentSummary;
    it('keeps awarded balance after advance settlement and excludes receipt-covered dates', async () => {
        const f = await directFixture('summary');
        expect(await summary(f)).toMatchObject({ status: 'available', awardedAmountPaise: 60000, paidPaise: 0, balancePaise: 60000, nextPayableStatus: 'not_scheduled' });
        let r = await request(f);
        expect(await summary(f)).toMatchObject({ nextPayableDate: '2026-11-28', nextPayableStatus: 'scheduled' });
        r = await service.submit(f.client, f.projectId, r.id, { expectedVersion: r.version, sourceDigest: r.sourceDigest, amountPaise: 12000, paidOn: '2026-11-27', method: 'upi', reference: 'summary-advance', idempotencyKey: 'summary-advance' }, file('summary-advance'));
        expect(await summary(f)).toMatchObject({ paidPaise: 0, pendingAcknowledgementPaise: 12000, balancePaise: 60000, nextPayableDate: null });
        r = await service.acknowledge(f.vendor, r.receipts[0]!.id, { expectedVersion: r.receipts[0]!.version, expectedRequestVersion: r.version, idempotencyKey: 'summary-acknowledge' });
        expect(r.remainingPaise).toBe(0);
        expect(await summary(f)).toMatchObject({ awardedAmountPaise: 60000, paidPaise: 12000, balancePaise: 48000 });
        const source = await resolvePmcOrderRouting(f.projectId, f.orderId);
        let final = await service.request(f.buyer, f.projectId, { orderId: f.orderId, orderRevisionId: f.revisionId, milestoneId: 'final', sourceDigest: source.sourceDigest, amountPaise: 48000, dueDate: '2027-01-01', idempotencyKey: 'summary-final-request' });
        final = await approve(f, final);
        expect(await summary(f)).toEqual(await summary(f, 1));
        expect(await summary(f)).toMatchObject({ nextPayableDate: '2027-01-01' });
        final = await service.submit(f.client, f.projectId, final.id, { expectedVersion: final.version, sourceDigest: final.sourceDigest, amountPaise: 48000, paidOn: '2026-11-27', method: 'upi', reference: 'summary-final', idempotencyKey: 'summary-final-receipt' }, file('summary-final'));
        await service.acknowledge(f.vendor, final.receipts[0]!.id, { expectedVersion: final.receipts[0]!.version, expectedRequestVersion: final.version, idempotencyKey: 'summary-final-acknowledge' });
        expect(await summary(f)).toMatchObject({ paidPaise: 60000, balancePaise: 0, nextPayableDate: null, nextPayableStatus: 'fully_paid' });
    });
    it('does not treat direct receipt paidOn as a schedule and fails closed for previous source receipts', async () => {
        const f = await directFixture('summary-direct');
        const r = await service.submitDirect(f.client, f.projectId, f.orderId, await directInput(f, 'summary-direct-key'), file('summary-direct'));
        expect(await summary(f)).toMatchObject({ pendingAcknowledgementPaise: 4000, nextPayableDate: null, nextPayableStatus: 'not_scheduled' });
        await PmcPaymentReceiptModel.collection.updateOne({ _id: r.receipts[0]!.id }, { $set: { orderRevisionId: 'historical-revision' } });
        expect(await summary(f)).toMatchObject({ status: 'unavailable', awardedAmountPaise: 60000, paidPaise: null, balancePaise: null, nextPayableStatus: 'unavailable' });
    });
    it('keeps unequal orders separate, excludes rejected dates and does not count a shared scope twice', async () => {
        const f = await directFixture('summary-multiple');
        const order = await ProjectPurchaseOrderModel.findById(f.orderId).lean();
        const revision = await ProjectPurchaseOrderRevisionModel.findById(f.revisionId).lean();
        const proposal = await ProcurementBasketAwardRevisionModel.findById('proposal-summary-multiple').lean();
        const award = await ProcurementBasketAwardModel.findById('award-summary-multiple').lean();
        const approval = await ProcurementBasketAwardApprovalModel.findById('client-approval-summary-multiple').lean();
        const orderId = 'summary-second-order', revisionId = 'summary-second-revision';
        await ProjectPurchaseOrderModel.collection.insertOne({ ...order, _id: orderId, orderNumber: 'SECOND', approvedRevisionId: revisionId, approvedTotalPaise: 30000, tenderAwardId: 'summary-second-award' } as any);
        await ProjectPurchaseOrderRevisionModel.collection.insertOne({ ...revision, _id: revisionId, orderId, totalPaise: 30000, tenderAwardId: 'summary-second-award', lines: revision!.lines.map(l => ({ ...l, netPaise: l.netPaise / 2, totalPaise: l.totalPaise / 2 })) } as any);
        await ProcurementBasketAwardModel.collection.insertOne({ ...award, _id: 'summary-second-award', issuedPurchaseOrderId: orderId, currentProposalRevisionId: 'summary-second-proposal' } as any);
        await ProcurementBasketAwardRevisionModel.collection.insertOne({ ...proposal, _id: 'summary-second-proposal', awardId: 'summary-second-award', milestones: [{ id: 'advance', name: 'Advance', amountPaise: 6000, basisPoints: 2000 }, { id: 'final', name: 'Final', amountPaise: 24000, basisPoints: 8000 }] } as any);
        await ProcurementBasketAwardApprovalModel.collection.insertOne({ ...approval, _id: 'summary-second-approval', awardId: 'summary-second-award', proposalRevisionId: 'summary-second-proposal' } as any);
        const r = await request(f, false);
        await service.decide(f.client, f.projectId, r.id, { expectedVersion: r.version, sourceDigest: r.sourceDigest, decision: 'reject', reason: 'Review schedule', idempotencyKey: 'summary-reject-request' });
        const page = await service.list(f.client, f.projectId, { limit: 1 });
        expect(page.clientScope!.orders).toHaveLength(2);
        expect(page.clientScope!.orders.find(o => o.orderId === f.orderId)!.paymentSummary).toMatchObject({ awardedAmountPaise: 60000, balancePaise: 60000, nextPayableDate: null });
        expect(page.clientScope!.orders.find(o => o.orderId === orderId)!.paymentSummary).toMatchObject({ awardedAmountPaise: 30000, balancePaise: 30000, paidPaise: 0 });
    });
    it('never exposes totals without client approval or across projects', async () => {
        const f = await directFixture('summary-owner'), other = await directFixture('summary-other');
        await request(f);
        await expect(service.list(other.client, f.projectId, {})).rejects.toMatchObject({ status: 404 });
        await ProcurementBasketAwardApprovalModel.deleteMany({ projectId: f.projectId });
        expect(await summary(f)).toMatchObject({ status: 'unavailable', awardedAmountPaise: null, paidPaise: null });
        expect(await summary(other)).toMatchObject({ status: 'available', awardedAmountPaise: 60000, paidPaise: 0 });
    });
});
