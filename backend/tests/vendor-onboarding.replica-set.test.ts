import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { AiEstimatorKnowledgeVendorModel } from "../src/models/AiEstimatorKnowledgeVendor.js";
import { VendorKpiAssessmentModel } from "../src/models/VendorKpiAssessment.js";
import { VendorKpiRequestModel } from "../src/models/VendorKpiRequest.js";
import { VendorOnboardingRequestModel } from "../src/models/VendorOnboardingRequest.js";
import { VendorInductionAttachmentModel, VendorInductionDraftModel, VendorInductionQuestionnaireModel, VendorInductionRequestModel, VendorInductionSubmissionModel, VendorInductionReviewModel } from "../src/models/VendorInduction.js";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { AuthorizationCoordinationModel } from "../src/models/AuthorizationCoordination.js";
import { UserModel } from "../src/models/User.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createAuditService } from "../src/services/audit.service.js";
import { createVendorKpiService } from "../src/services/vendor-kpi.service.js";
import { createVendorInductionService } from "../src/services/vendor-induction.service.js";
import { vendorActivation } from "../src/services/vendor-readiness.service.js";
import type { VendorKpiMailMessage } from "../src/services/vendor-kpi-mailer.js";
import { vendorProfileFixture } from "./procurement-vendor-profile.fixture.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";
import { inductionVerificationQuestions } from "../src/domain/vendor-induction-standard.js";
import type { FileStorage } from "../src/storage/storage.js";
import { validStandardAnswers } from "./vendor-induction-standard.fixture.js";

const buyer = { id: "buyer", name: "Buyer", email: "buyer@example.invalid", role: "procurement" as const };
const otherBuyer = { id: "other-buyer", name: "Other Buyer", email: "other@example.invalid", role: "procurement" as const };
const outsider = { id: "outsider", name: "Outsider", email: "outsider@example.invalid", role: "admin" as const };
const audit = createAuditService(createMemoryRepository());
const messages: VendorKpiMailMessage[] = [];
let instant = new Date("2026-12-14T00:00:00Z");
const service = createVendorKpiService({ audit, now: () => instant, mailer: { deliveryKind: "local_test", async sendRequest(message) { messages.push(message); } } });
const induction = createVendorInductionService({ audit, now: () => instant, activationForVendor: vendorActivation, mailer: { deliveryKind: "local_test", async sendRequest() {} } });
let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
const question = { id: "safety", key: "safety", section: "Safety", prompt: "Do you provide PPE?", helpText: null, type: "yes_no" as const,
  required: true, enabled: true, options: [], unit: null, min: null, max: null, showIf: null };
const scores = [{ key: "timeline", score: 70 }, { key: "quality", score: 80 }, { key: "budget", score: 90 }, { key: "site_discipline", score: 60 }];
const supplierScores = ["rates_offered", "service_communication", "delivery_coordination", "defect_liability_addressal", "commitment_to_timelines"].map(key => ({ key, score: 65 }));
const initial = (key = "request-0001") => ({ idempotencyKey: key, expectedRequestVersion: null, expectedInductionRequestVersion: null, expectedOnboardingRequestVersion: null });
const nextInput = async (key: string, id = "vendor-a") => {
  const detail = await service.read(buyer, id);
  return { idempotencyKey: key, expectedRequestVersion: detail.request?.version ?? null,
    expectedInductionRequestVersion: detail.onboarding!.expectedInductionRequestVersion,
    expectedOnboardingRequestVersion: detail.onboarding!.expectedOnboardingRequestVersion };
};
async function customChecklist(id = "vendor-a") {
  const row = await AiEstimatorKnowledgeVendorModel.findById(id).lean();
  await induction.saveDraft(buyer, id, { expectedVersion: null, vendorType: row!.procurementProfile.vendorType, idempotencyKey: `draft-${id}`, questions: [question] });
  await induction.publish(buyer, id, { expectedDraftVersion: 1, idempotencyKey: `publish-${id}` });
}
async function submitInduction(message = messages.at(-1)!) {
  return induction.submit({ token: message.induction!.rawToken, idempotencyKey: "induction-submit", answers: [{ questionId: "safety", value: true }] });
}
async function approveInduction(id = "vendor-a") {
  const detail = await induction.read(buyer, id);
  return induction.review(buyer, id, { submissionId: detail.submission!.id, expectedReviewVersion: detail.review?.version ?? null, decision: "approved", reason: null, idempotencyKey: "approve-0001" });
}

beforeAll(async () => {
  replica = await startMongoReplicaSet("vendor-onboarding-tests");
  await Promise.all([AiEstimatorKnowledgeVendorModel, VendorKpiAssessmentModel, VendorKpiRequestModel, VendorOnboardingRequestModel,
    VendorInductionDraftModel, VendorInductionQuestionnaireModel, VendorInductionRequestModel, VendorInductionSubmissionModel,
    VendorInductionReviewModel, VendorInductionAttachmentModel, AuditEventModel, AuthorizationCoordinationModel, UserModel].map(model => model.syncIndexes()));
}, 120_000);
beforeEach(async () => {
  await replica.clear(); messages.length = 0; instant = new Date("2026-12-14T00:00:00Z");
  await UserModel.create([buyer, otherBuyer, outsider].map(user => ({ _id: user.id, name: user.name, email: user.email, emailNormalized: user.email, passwordHash: "fixture-only", role: user.role, active: true })));
  await AiEstimatorKnowledgeVendorModel.create(["vendor-a", "vendor-b"].map((id, index) => ({ _id: id, code: `V${index}`, name: `Synthetic ${id}`, displayOrder: index, status: "active", version: 1,
    procurementProfile: { ...vendorProfileFixture(), email: `${id}@example.invalid` }, createdById: buyer.id, updatedById: buyer.id })));
});
afterAll(async () => { await replica?.stop(); });

describe("combined vendor onboarding", () => {
  it("completes standard induction uploads and both KPIs, requiring Procurement verification before activation", async () => {
    const files = new Map<string, Buffer>();
    const storage: FileStorage = {
      async save(input) { const reference = randomUUID(); files.set(reference, input.data); return { reference }; },
      async saveGenerated(input) { return this.save(input); },
      async read(reference) { const data = files.get(reference); if (!data) throw new Error("Fixture file missing"); return data; },
      async delete(reference) { files.delete(reference); },
      async open(reference) { return Readable.from(await this.read(reference)); }
    };
    const standard = createVendorInductionService({ audit, storage, now: () => instant, activationForVendor: vendorActivation, mailer: { deliveryKind: "disabled" } });
    await service.request(buyer, "vendor-a", initial());
    expect(messages).toHaveLength(1);
    const message = messages[0]!;
    const token = message.induction!.rawToken;
    const inspection = await standard.inspect(token);
    expect(inspection.questionnaire.template).toBe("general_vendor_v1");
    const answers = validStandardAnswers();
    const data = Buffer.from("Synthetic induction proof");
    for (const answer of answers) {
      const question = inspection.questionnaire.questions.find(candidate => candidate.id === answer.questionId)!;
      if (question.type !== "file" && question.type !== "files") continue;
      const uploaded = await standard.upload(token, question.id, { data, extension: ".pdf", originalFilename: "proof.pdf", mimeType: "application/pdf", sizeBytes: data.length });
      answer.value = question.type === "files" ? [uploaded.id] : uploaded.id;
    }
    await standard.submit({ token, idempotencyKey: "standard-submit-0001", answers });
    await service.submit({ token: message.kpi!.rawToken, rubricVersion: 1, idempotencyKey: "standard-kpi-0001", scores });
    await service.save(buyer, "vendor-a", { rubricVersion: 1, expectedRevision: null, idempotencyKey: "standard-score-0001", scores });
    const detail = await standard.read(buyer, "vendor-a");
    expect(detail.activation.effectiveStatus).toBe("under_review");
    expect(detail.submission!.attachments).toHaveLength(files.size);
    expect(files.size).toBeGreaterThan(0);
    const review = { submissionId: detail.submission!.id, decision: "approved" as const, reason: null, expectedReviewVersion: null, idempotencyKey: "standard-review-0001" };
    await expect(standard.review(buyer, "vendor-a", { ...review, verification: {} })).rejects.toMatchObject({ code: "VENDOR_INDUCTION_VERIFICATION_REQUIRED" });
    expect(await VendorInductionReviewModel.countDocuments()).toBe(0);
    const verification = Object.fromEntries(inductionVerificationQuestions(answers).filter(question => question.required)
      .map(question => [question.key, question.options.includes("not_applicable") ? "not_applicable" : "verified"]));
    const approved = await standard.review(buyer, "vendor-a", { ...review, verification });
    expect(approved.review?.verification).toEqual(verification);
    expect(approved.activation.effectiveStatus).toBe("active");
    expect((await service.read(buyer, "vendor-a")).onboarding).toMatchObject({ requestEligibility: "complete", kpiStatus: "submitted", inductionStatus: "approved" });
  });
  it.each(["execution", "supplier"] as const)("sends one email with independently consumed links for %s and preserves a custom checklist", async type => {
    await AiEstimatorKnowledgeVendorModel.updateOne({ _id: "vendor-a" }, { $set: { "procurementProfile.vendorType": type } });
    await customChecklist();
    const requested = await service.request(buyer, "vendor-a", initial());
    expect(requested.onboarding).toMatchObject({ request: { status: "sent", version: 1 }, kpiStatus: "required", inductionStatus: "required" });
    expect(messages).toHaveLength(1); expect(messages[0]!.kpi!.rawToken).not.toBe(messages[0]!.induction!.rawToken);
    expect((await induction.inspect(messages[0]!.induction!.rawToken)).questionnaire.questions).toHaveLength(1);
    await service.submit({ token: messages[0]!.kpi!.rawToken, rubricVersion: 1, idempotencyKey: "self-submit-0001", scores: type === "execution" ? scores : supplierScores });
    expect(await induction.inspect(messages[0]!.induction!.rawToken)).toBeDefined();
    await submitInduction();
    expect((await service.read(buyer, "vendor-a")).onboarding).toMatchObject({ kpiStatus: "submitted", inductionStatus: "awaiting_review", requestEligibility: "awaiting_procurement" });
    await service.save(buyer, "vendor-a", { rubricVersion: 1, expectedRevision: null, idempotencyKey: "staff-score-0001", scores: type === "execution" ? scores : supplierScores });
    expect((await induction.read(buyer, "vendor-a")).activation.effectiveStatus).toBe("under_review");
    const approved = await approveInduction();
    expect(approved.activation.effectiveStatus).toBe("active");
    expect((await service.read(buyer, "vendor-a")).onboarding?.requestEligibility).toBe("complete");
    const reopened = await induction.reopen(buyer, "vendor-a", { expectedReviewVersion: 1, idempotencyKey: "reopen-0001", reason: "Evidence needs updating" });
    expect(reopened.activation.effectiveStatus).toBe("under_review");
    expect(await VendorInductionReviewModel.countDocuments()).toBe(2);
  });
  it("creates a standard checklist atomically and preflights disabled delivery without writes", async () => {
    const disabled = createVendorKpiService({ audit, mailer: { deliveryKind: "disabled" } });
    await expect(disabled.request(buyer, "vendor-a", initial())).rejects.toMatchObject({ code: "VENDOR_KPI_MAIL_UNAVAILABLE" });
    for (const model of [VendorOnboardingRequestModel, VendorKpiRequestModel, VendorInductionRequestModel, VendorInductionQuestionnaireModel, AuditEventModel]) expect(await model.countDocuments()).toBe(0);
    await service.request(buyer, "vendor-a", initial());
    expect(await VendorInductionQuestionnaireModel.findOne({ vendorId: "vendor-a" }).lean()).toMatchObject({ template: "general_vendor_v1" });
    const evidence = JSON.stringify(await VendorOnboardingRequestModel.find().lean()) + JSON.stringify(await AuditEventModel.find().lean());
    expect(evidence).not.toContain(messages[0]!.kpi!.rawToken); expect(evidence).not.toContain(messages[0]!.induction!.rawToken);
  });
  it("preserves a submitted KPI on induction-only retry and an induction pending review on KPI-only retry", async () => {
    await customChecklist();
    await service.request(buyer, "vendor-a", initial());
    await service.submit({ token: messages[0]!.kpi!.rawToken, rubricVersion: 1, idempotencyKey: "self-submit-0001", scores });
    instant = new Date(instant.getTime() + 16 * 60_000);
    await service.request(buyer, "vendor-a", await nextInput("request-0002"));
    expect(messages[1]!.kpi).toBeNull(); expect(messages[1]!.induction).not.toBeNull();
    expect(await VendorKpiRequestModel.countDocuments()).toBe(1);
    await customChecklist("vendor-b");
    await service.request(buyer, "vendor-b", initial("request-0003"));
    await submitInduction();
    const submission = await VendorInductionSubmissionModel.findOne({ vendorId: "vendor-b" }).lean();
    instant = new Date(instant.getTime() + 16 * 60_000);
    await service.request(buyer, "vendor-b", await nextInput("request-0004", "vendor-b"));
    expect(messages[3]!.induction).toBeNull(); expect(messages[3]!.inductionStatus).toBe("awaiting_review");
    expect(await VendorInductionRequestModel.countDocuments({ vendorId: "vendor-b" })).toBe(1);
    expect((await induction.read(buyer, "vendor-b")).submission?.id).toBe(String(submission!._id));
  });
  it("preserves approved induction and delivers only the missing KPI", async () => {
    await customChecklist(); await service.request(buyer, "vendor-a", initial()); await submitInduction(); await approveInduction();
    instant = new Date(instant.getTime() + 16 * 60_000);
    await service.request(buyer, "vendor-a", await nextInput("request-0002"));
    expect(messages[1]!.induction).toBeNull(); expect(messages[1]!.inductionStatus).toBe("approved");
    expect(await VendorInductionReviewModel.countDocuments()).toBe(1);
  });
  it("keeps failures consistent and safely retries with fresh independent tokens", async () => {
    const failed: VendorKpiMailMessage[] = [];
    const failing = createVendorKpiService({ audit, now: () => instant, mailer: { deliveryKind: "local_test", async sendRequest(message) { failed.push(message); throw new Error("private provider detail"); } } });
    const response = await failing.request(buyer, "vendor-a", initial());
    expect(response.onboarding?.request?.status).toBe("failed");
    expect(await VendorKpiRequestModel.findOne().lean()).toMatchObject({ status: "failed" });
    expect(await VendorInductionRequestModel.findOne().lean()).toMatchObject({ status: "failed" });
    await expect(service.inspect(failed[0]!.kpi!.rawToken)).rejects.toMatchObject({ status: 410 });
    await expect(induction.inspect(failed[0]!.induction!.rawToken)).rejects.toMatchObject({ status: 410 });
    await failing.request(buyer, "vendor-a", initial()); expect(failed).toHaveLength(1);
    await service.request(buyer, "vendor-a", await nextInput("retry-0002"));
    expect(messages[0]!.kpi!.rawToken).not.toBe(failed[0]!.kpi!.rawToken);
    expect(messages[0]!.induction!.rawToken).not.toBe(failed[0]!.induction!.rawToken);
  });
  it("serializes concurrent sends, replays historical keys, and checks actor and expected child versions", async () => {
    const results = await Promise.allSettled([service.request(buyer, "vendor-a", initial()), service.request(buyer, "vendor-a", initial())]);
    expect(results.every(result => result.status === "fulfilled")).toBe(true); expect(messages).toHaveLength(1);
    await expect(service.request(otherBuyer, "vendor-a", initial())).rejects.toMatchObject({ code: "VENDOR_KPI_IDEMPOTENCY_CONFLICT" });
    await expect(service.request(outsider, "vendor-b", initial())).rejects.toMatchObject({ status: 403 });
    await expect(service.request(buyer, "vendor-a", { ...await nextInput("stale-0001"), expectedInductionRequestVersion: null })).rejects.toMatchObject({ status: 409 });
    await expect(service.request(buyer, "vendor-a", await nextInput("cooldown-0001"))).rejects.toMatchObject({ status: 429 });
    instant = new Date(instant.getTime() + 16 * 60_000);
    await service.request(buyer, "vendor-a", await nextInput("request-0002"));
    await service.request(buyer, "vendor-a", initial()); expect(messages).toHaveLength(2);
    expect(await VendorOnboardingRequestModel.countDocuments()).toBe(2);
  });
  it("rejects both links after expiry or changed email and keeps another vendor isolated", async () => {
    await service.request(buyer, "vendor-a", initial()); await service.request(buyer, "vendor-b", initial());
    await AiEstimatorKnowledgeVendorModel.updateOne({ _id: "vendor-a" }, { $set: { "procurementProfile.email": "changed@example.invalid" } });
    await expect(service.inspect(messages[0]!.kpi!.rawToken)).rejects.toMatchObject({ status: 410 });
    await expect(induction.inspect(messages[0]!.induction!.rawToken)).rejects.toMatchObject({ status: 410 });
    expect((await service.inspect(messages[1]!.kpi!.rawToken)).vendor.name).toBe("Synthetic vendor-b");
    instant = new Date(instant.getTime() + 25 * 60 * 60_000);
    await expect(service.inspect(messages[1]!.kpi!.rawToken)).rejects.toMatchObject({ status: 410 });
    await expect(induction.inspect(messages[1]!.induction!.rawToken)).rejects.toMatchObject({ status: 410 });
    expect((await service.read(buyer, "vendor-b")).onboarding?.request).toMatchObject({ status: "expired" });
  });
  it("fails the whole delivery if a standalone induction resend supersedes a child during transport", async () => {
    const racing = createVendorKpiService({ audit, now: () => instant, mailer: { deliveryKind: "local_test", async sendRequest(message) {
      messages.push(message); instant = new Date(instant.getTime() + 3 * 60_000);
      await induction.request(buyer, "vendor-a", { expectedRequestVersion: 1, idempotencyKey: "standalone-0001" });
    } } });
    const result = await racing.request(buyer, "vendor-a", initial());
    expect(result.onboarding?.request?.status).toBe("failed");
    expect(await VendorKpiRequestModel.findOne().lean()).toMatchObject({ status: "failed" });
    await expect(induction.inspect(messages[0]!.induction!.rawToken)).rejects.toMatchObject({ status: 410 });
    expect(await VendorInductionRequestModel.findOne({ version: 2 }).lean()).toMatchObject({ status: "sent" });
  });
  it("turns an unconfirmed delivery into failed on replay and never sends the same key again", async () => {
    const spy = vi.spyOn(VendorOnboardingRequestModel, "updateOne").mockImplementationOnce(() => { throw new Error("synthetic finalization interruption"); });
    await expect(service.request(buyer, "vendor-a", initial())).rejects.toThrow("synthetic finalization interruption");
    spy.mockRestore();
    expect(await VendorOnboardingRequestModel.findOne().lean()).toMatchObject({ status: "pending" });
    instant = new Date(instant.getTime() + 3 * 60_000);
    const replay = await service.request(buyer, "vendor-a", initial());
    expect(replay.onboarding?.request?.status).toBe("failed"); expect(messages).toHaveLength(1);
    await service.request(buyer, "vendor-a", await nextInput("request-0002")); expect(messages).toHaveLength(2);
  });
  it("allows only one of two different concurrent request keys to prepare and send", async () => {
    const results = await Promise.allSettled([service.request(buyer, "vendor-a", initial("concurrent-0001")), service.request(buyer, "vendor-a", initial("concurrent-0002"))]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter(result => result.status === "rejected")).toHaveLength(1);
    expect(messages).toHaveLength(1); expect(await VendorOnboardingRequestModel.countDocuments()).toBe(1);
  });
  it.each(["email", "type"] as const)("fails both child links if vendor %s changes during delivery", async field => {
    const changed = createVendorKpiService({ audit, now: () => instant, mailer: { deliveryKind: "local_test", async sendRequest(message) {
      messages.push(message);
      await AiEstimatorKnowledgeVendorModel.updateOne({ _id: "vendor-a" }, { $set: field === "email" ? { "procurementProfile.email": "new@example.invalid" } : { "procurementProfile.vendorType": "supplier" } });
    } } });
    const result = await changed.request(buyer, "vendor-a", initial());
    expect(result.onboarding?.request?.status).toBe("failed");
    expect(await VendorKpiRequestModel.findOne().lean()).toMatchObject({ status: "failed" });
    expect(await VendorInductionRequestModel.findOne().lean()).toMatchObject({ status: "failed" });
    await expect(service.inspect(messages[0]!.kpi!.rawToken)).rejects.toMatchObject({ status: 410 });
    await expect(induction.inspect(messages[0]!.induction!.rawToken)).rejects.toMatchObject({ status: 410 });
  });
  it("honors a standalone induction cooldown and preserves its link until an explicit replacement", async () => {
    const standalone: { rawToken: string }[] = [];
    const standaloneService = createVendorInductionService({ audit, now: () => instant, activationForVendor: vendorActivation, mailer: { deliveryKind: "local_test", async sendRequest(message) { standalone.push(message); } } });
    await standaloneService.request(buyer, "vendor-a", { expectedRequestVersion: null, idempotencyKey: "standalone-0001", useStandardChecklist: true });
    expect((await service.read(buyer, "vendor-a")).onboarding?.requestEligibility).toBe("cooldown");
    await expect(service.request(buyer, "vendor-a", await nextInput("combined-0001"))).rejects.toMatchObject({ status: 429 });
    expect(messages).toHaveLength(0); expect(await standaloneService.inspect(standalone[0]!.rawToken)).toBeDefined();
    instant = new Date(instant.getTime() + 16 * 60_000);
    await service.request(buyer, "vendor-a", await nextInput("combined-0002"));
    await expect(standaloneService.inspect(standalone[0]!.rawToken)).rejects.toMatchObject({ status: 410 });
    expect(await VendorInductionRequestModel.findOne({ version: 1 }).lean()).toMatchObject({ status: "superseded" });
    expect(messages).toHaveLength(1);
  });
  it("supports a legacy self KPI and retains reasoned induction correction history", async () => {
    await VendorKpiAssessmentModel.create({ _id: "legacy-self", vendorId: "vendor-a", source: "vendor_self", vendorType: "execution",
      rubricVersion: 1, rubricGeneration: 0, scores, averageScoreBps: 7500, revision: 1, submittedAt: instant,
      idempotencyKey: "legacy-self-key", payloadHash: "fixture-hash", requestId: "legacy-kpi", actorId: null });
    await customChecklist();
    await service.request(buyer, "vendor-a", initial()); expect(messages[0]!.kpi).toBeNull();
    await submitInduction();
    const detail = await induction.read(buyer, "vendor-a");
    await induction.review(buyer, "vendor-a", { submissionId: detail.submission!.id, expectedReviewVersion: null, decision: "changes_requested", reason: "Update safety evidence", idempotencyKey: "changes-0001" });
    await service.request(buyer, "vendor-a", await nextInput("correction-0002"));
    expect(messages[1]!.induction!.changeNote).toBe("Update safety evidence");
    expect(messages[1]!.kpi).toBeNull();
    expect(await VendorKpiAssessmentModel.countDocuments()).toBe(1);
    expect(await VendorInductionSubmissionModel.countDocuments()).toBe(1);
    expect(await VendorInductionReviewModel.countDocuments()).toBe(1);
  });
});
