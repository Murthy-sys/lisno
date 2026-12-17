import { SalesSurveyInvitationModel as Invitations } from "../src/models/SalesSurveyInvitation.js";
import { deliverNextSurvey } from "../src/services/sales-survey-delivery.js";
import { renderChatMentionEmail } from "../src/services/chat-mention-email-template.js";
import type { ChatMentionEmailInput } from "../src/services/chat-mention-mailer.js";
import { readSalesFeedback, submitSalesFeedback } from "../src/services/sales-feedback.service.js";
import { SalesFeedbackModel } from "../src/models/SalesFeedback.js";
import { createEstimateDesignService } from "../src/services/estimate-design.service.js";
import { layoutChoiceFixture } from "./fixtures/design-layout.js";
import { DesignWorkflowStateModel } from "../src/models/DesignWorkflowState.js";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClientDesignSignoffView, ClientDesignSignoffCommand, DesignSignoffCommand, DesignSignoffView } from "../src/contracts/design-signoff.js";
import { ClientDesignSignoffModel } from "../src/models/ClientDesignSignoff.js";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { DesignPlanReviewRoundModel } from "../src/models/DesignPlanReviewRound.js";
import { DesignPlanSignoffModel } from "../src/models/DesignPlanSignoff.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { ProjectModel } from "../src/models/Project.js";
import { UserModel } from "../src/models/User.js";
import { createMongoRepository } from "../src/repositories/mongo.js";
import { createAuditService } from "../src/services/audit.service.js";
import type { PublicUser } from "../src/services/auth.service.js";
import { assertDesignSignoffForProcurement, readClientDesignSignoff, readDesignSignoff, signOffClientDesign, signOffDesign } from "../src/services/design-signoff.service.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

const AT = new Date("2026-11-28T09:00:00.000Z");
const designer: PublicUser = { id: "signer-a", name: "Designer A", email: "designer-a@example.test", role: "designer" };
const other: PublicUser = { id: "signer-b", name: "Designer B", email: "designer-b@example.test", role: "designer" };
const client: PublicUser = { id: "client", name: "Client A", email: "client-a@example.test", role: "client" };
const otherClient: PublicUser = { id: "client-b", name: "Client B", email: "client-b@example.test", role: "client" };
function clientCommand(view: ClientDesignSignoffView, key = "client-signoff-command-a"): ClientDesignSignoffCommand {
  const s = view.source!;
  return { expectedReviewRoundId: s.reviewRoundId, expectedDesignPlanVersion: s.designPlanVersion,
    expectedDesignLifecycleVersion: s.designLifecycleVersion, expectedSourceDigest: s.sourceDigest,
    confirmation: true, idempotencyKey: key };
}
function command(view: DesignSignoffView, key = "signoff-command-a"): DesignSignoffCommand {
  const s = view.source!;
  return { expectedReviewRoundId: s.reviewRoundId, expectedDesignPlanVersion: s.designPlanVersion,
    expectedDesignLifecycleVersion: s.designLifecycleVersion, expectedSourceDigest: s.sourceDigest,
    expectedAssignmentDigest: s.assignmentDigest, confirmation: true, note: "Ready for procurement", idempotencyKey: key };
}

describe("immutable designer signoff and Procurement fence", () => {
  let database: Awaited<ReturnType<typeof startMongoReplicaSet>>;
  const release = vi.fn(async () => {});
  const audit = createAuditService(createMongoRepository());
  const sign = async (input?: DesignSignoffCommand, actor = designer, projectId = "project-a") => signOffDesign({ actor, projectId,
    command: input ?? command(await readDesignSignoff(projectId, undefined, actor)), audit, now: () => AT, release });
  const signClient = (input: ClientDesignSignoffCommand, actor = client, projectId = "project-a") =>
    signOffClientDesign({ actor, projectId, command: input, audit, now: () => AT });
  beforeAll(async () => {
    database = await startMongoReplicaSet("designer_signoff");
    await DesignPlanSignoffModel.createIndexes();
    await ClientDesignSignoffModel.createIndexes();
  }, 120_000);
  afterAll(async () => { await database?.stop(); });
  beforeEach(async () => {
    await database.clear(); release.mockClear();
    for (const [projectId, actor, linked] of [["project-a", designer, client], ["project-b", other, otherClient]] as const) {
      await UserModel.collection.insertOne({ _id: linked.id, name: linked.name, email: linked.email, emailNormalized: linked.email, role: "client", active: true, deletedAt: null });
      await UserModel.collection.insertOne({ _id: actor.id, name: actor.name, role: "designer", active: true, deletedAt: null });
      await ProjectModel.collection.insertOne({ _id: projectId, name: projectId, status: "active", clientId: linked.id, primaryDesignerId: actor.id,
        assignedDesignerIds: [actor.id], designTeamVersion: 0, estimateRequirementsVersion: 0, actualStartAt: AT });
      await EstimateModel.collection.insertOne({ _id: `estimate-${projectId}`, projectId, status: "client_approved", designPlanStatus: "approved",
        designPlanVersion: 1, designLifecycleVersion: 0, designPlanDesignerId: actor.id, designPlanAssignedAt: AT });
      await DesignPlanReviewRoundModel.collection.insertOne({ _id: `round-${projectId}`, projectId, estimateId: `estimate-${projectId}`,
        designPlanVersion: 1, status: "approved", decision: "approve", decidedAt: AT, decidedById: linked.id, decidedByName: "Client",
        decisionSource: "client_portal", submittedRevisionIds: [`revision-${projectId}`], attachments: [{ uploadId: `upload-${projectId}`, sha256: "a".repeat(64) }] });
      const view = await readClientDesignSignoff(linked, projectId);
      await signClient(clientCommand(view), linked, projectId);
    }
  });

  it("retries a failed survey once after the delay and keeps concurrent dispatchers from double sending", async () => {
    await ProjectModel.updateOne({ _id: "project-b" }, { $set: { clientId: null } });
    const sendMention = vi.fn(async (_message: ChatMentionEmailInput) => {}).mockRejectedValueOnce(new Error("offline"));
    const dispatch = (ms = 0) => deliverNextSurvey({ clock: () => new Date(+AT + ms), mailer: { deliveryKind: "local_test", sendMention } });
    await Promise.all([dispatch(), dispatch()]);
    expect(sendMention).toHaveBeenCalledTimes(1);
    expect(await Invitations.findOne({ projectId: "project-a" }).lean()).toMatchObject({status:"pending", attempts:1});
    expect(await Invitations.findOne({ projectId: "project-b" }).lean()).toMatchObject({status:"suppressed"});
    expect(await dispatch(29999)).toBe(false);
    await Promise.all([dispatch(30000), dispatch(30000)]);
    expect(sendMention).toHaveBeenCalledTimes(2);
    const message = sendMention.mock.calls[1]![0];
    expect(message.notificationId).toBe(sendMention.mock.calls[0]![0].notificationId);
    expect(message.recipient.email).toBe(client.email);
    const mail = renderChatMentionEmail("https://workspace.example.test", message);
    expect(mail.text).toContain("https://workspace.example.test/client/projects/project-a#sales-feedback");
    expect(mail.html).not.toContain(message.messageId);
    expect(await Invitations.findOne({projectId:"project-a"}).lean()).toMatchObject({status:"sent", attempts:2});
    expect(await dispatch(60000)).toBe(false);
  });

  it("suppresses invitations after a response or a design change", async () => {
    const signoffId = (await readSalesFeedback(client, "project-a")).signoffId!;
    await submitSalesFeedback(client, "project-a", { signoffId, clarity: 4, knowledge: 5 }, audit);
    await EstimateModel.updateOne({ projectId: "project-b" }, { $inc: { designPlanVersion: 1 } });
    const sendMention = vi.fn(async () => {});
    for (let i=0;i<2;i++) await deliverNextSurvey({ clock: () => AT, mailer: {deliveryKind:"local_test",sendMention} });
    expect(sendMention).not.toHaveBeenCalled();
    expect(await Invitations.countDocuments({ status: "suppressed" })).toBe(2);
  });

  it("leaves surveys available when delivery is disabled", async () => {
    await deliverNextSurvey({clock: () => AT, mailer: {deliveryKind:"disabled"}});
    expect(await Invitations.countDocuments({status:"disabled"})).toBe(1);
    expect((await readSalesFeedback(client, "project-a")).status).toBe("pending");
  });

  it("recovers a pending Sales survey from a new client signature and records one response across retries", async () => {
    await ClientDesignSignoffModel.deleteMany({ projectId: "project-a" });
    await ProjectModel.updateOne({ _id: "project-a" }, { $set: { assignedEstimatorId: "sales-a" } });
    expect(await readSalesFeedback(client, "project-a")).toEqual({ status: "unavailable" });
    const cmd = clientCommand(await readClientDesignSignoff(client, "project-a"));
    const signed = await signClient(cmd);
    await signClient(cmd);
    const signoffId = signed.clientSignoff!.id;
    expect(await Invitations.countDocuments({ projectId: "project-a" })).toBe(1);
    expect(await readSalesFeedback(client, "project-a")).toEqual({ status: "pending", signoffId });
    await ProjectModel.updateOne({ _id: "project-a" }, { $set: { assignedEstimatorId: "sales-b" } });
    const answer = { signoffId, clarity: 4, knowledge: 5 };
    const submit = () => submitSalesFeedback(client, "project-a", answer, audit);
    const results = await Promise.allSettled([submit(), submit()]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find(r => r.status === "rejected")).toMatchObject({ reason: { status: 409 } });
    expect(await SalesFeedbackModel.findById("project-a").lean()).toMatchObject({ ...answer, ownerId: "sales-a" });
    expect(await readSalesFeedback(client, "project-a")).toEqual({ status: "submitted" });
    expect(await AuditEventModel.countDocuments({ action: "sales_feedback_submitted" })).toBe(1);
  });

  it("refuses wrong actors, revoked access, invalid ratings and stale design evidence", async () => {
    const signoffId = (await readClientDesignSignoff(client, "project-a")).clientSignoff!.id;
    const answer = { signoffId, clarity: 4, knowledge: 5 };
    for (const actor of [otherClient, designer, { ...client, role: "super_admin" as const }, { ...client, role: "estimator_sales" as const }]) {
      await expect(readSalesFeedback(actor, "project-a")).rejects.toMatchObject({ status: 404 });
      await expect(submitSalesFeedback(actor, "project-a", answer, audit)).rejects.toMatchObject({ status: 404 });
    }
    for (const clarity of [0, 2.5, 6, undefined, "5"]) {
      await expect(submitSalesFeedback(client, "project-a", { ...answer, clarity }, audit)).rejects.toMatchObject({ status: 400 });
    }
    await expect(submitSalesFeedback(client, "project-a", { ...answer, signoffId: "old" }, audit)).rejects.toMatchObject({ status: 409 });
    await EstimateModel.updateOne({ projectId: "project-a" }, { $inc: { designPlanVersion: 1 } });
    await expect(submitSalesFeedback(client, "project-a", answer, audit)).rejects.toMatchObject({ status: 409 });
    await ProjectModel.updateOne({ _id: "project-a" }, { $set: { clientId: otherClient.id } });
    await expect(submitSalesFeedback(client, "project-a", answer, audit)).rejects.toMatchObject({ status: 404 });
    expect(await SalesFeedbackModel.countDocuments()).toBe(0);
  });

  it("does not issue a survey for historical signatures", async () => {
    await ClientDesignSignoffModel.collection.updateMany({}, { $unset: { salesSurveyVersion: 1 } });
    expect(await readSalesFeedback(client, "project-a")).toEqual({ status: "unavailable" });
  });

  it("requires the linked Client, records a distinct signoff once, then unlocks the Designer", async () => {
    await ClientDesignSignoffModel.deleteMany({});
    await AuditEventModel.deleteMany({ action: "client_design_signed_off" });
    const before = await readClientDesignSignoff(client, "project-a");
    expect(before).toMatchObject({ state: "awaiting_client_signoff", canClientSignOff: true, clientSignoff: null });
    await expect(sign()).rejects.toMatchObject({ code: "CLIENT_DESIGN_SIGNOFF_REQUIRED" });
    await expect(readClientDesignSignoff(otherClient, "project-a")).rejects.toMatchObject({ status: 404 });
    const request = clientCommand(before);
    await expect(signClient(request, otherClient)).rejects.toMatchObject({ status: 404 });
    await expect(signClient(request, { ...client, role: "super_admin" })).rejects.toMatchObject({ status: 404 });
    await expect(signClient({ ...request, expectedDesignPlanVersion: 2 })).rejects.toMatchObject({ code: "DESIGN_SIGNOFF_SOURCE_CHANGED" });
    const [a, b] = await Promise.all([signClient(request), signClient(request)]);
    expect(a).toEqual(b);
    expect(a).toMatchObject({ state: "awaiting_designer_signoff", canClientSignOff: false, clientSignoff: { signerId: client.id } });
    expect(await ClientDesignSignoffModel.countDocuments()).toBe(1);
    expect(await AuditEventModel.countDocuments({ action: "client_design_signed_off" })).toBe(1);
    expect(release).not.toHaveBeenCalled();
    const signed = await sign();
    expect(signed.procurementAllowed).toBe(true);
    await ProjectModel.updateOne({ _id: "project-a" }, { $inc: { estimateRequirementsVersion: 1 } });
    expect(await readClientDesignSignoff(client, "project-a")).toMatchObject({ state: "awaiting_client_signoff",
      clientSignoff: null, previousClientSignoff: { id: a.clientSignoff!.id } });
  });

  it("requires confirmation and records signoff without agreement or receipt evidence", async () => {
    await ClientDesignSignoffModel.deleteMany({ projectId: "project-a" });
    const request = clientCommand(await readClientDesignSignoff(client, "project-a"));
    await expect(signClient({ ...request, confirmation: false } as unknown as ClientDesignSignoffCommand))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await signClient(request);
    const saved = await ClientDesignSignoffModel.findOne({ projectId: "project-a" }).lean();
    expect(saved).not.toBeNull();
    expect(saved).not.toHaveProperty("agreementAcceptanceId");
    expect(saved).not.toHaveProperty("paymentReceiptId");
  });

  it("preserves release for an existing Designer signoff without Client signoff evidence", async () => {
    const result = await sign();
    await DesignPlanSignoffModel.collection.updateOne({ _id: result.signoff!.id }, { $unset: { clientSignoffId: "" } });
    await ClientDesignSignoffModel.deleteMany({ projectId: "project-a" });
    expect(await readDesignSignoff("project-a")).toMatchObject({ state: "signed_off", procurementAllowed: true });
    expect(await readClientDesignSignoff(client, "project-a")).toMatchObject({ state: "signed_off", canClientSignOff: false });
  });

  it("blocks an already-active unsigned project, signs once and preserves Client approval and start date", async () => {
    const before = await readDesignSignoff("project-a", undefined, designer);
    expect(before).toMatchObject({ state: "awaiting_designer_signoff", canSignOff: true, procurementAllowed: false });
    await expect(mongoose.connection.transaction(session => assertDesignSignoffForProcurement("project-a", session))).rejects.toMatchObject({ code: "DESIGN_SIGNOFF_REQUIRED" });
    const request = command(before);
    const signed = await sign(request);
    expect(signed).toMatchObject({ state: "signed_off", canSignOff: false, procurementAllowed: true, signoff: { signerId: designer.id } });
    expect(await sign(request)).toEqual(signed);
    expect(await DesignPlanSignoffModel.countDocuments()).toBe(1);
    expect(await AuditEventModel.countDocuments({ action: "design_plan_signed_off" })).toBe(1);
    expect(release).toHaveBeenCalledTimes(1);
    expect((await ProjectModel.findById("project-a").lean())!.actualStartAt).toEqual(AT);
    expect((await DesignPlanReviewRoundModel.findById("round-project-a").lean())!.decidedById).toBe("client");
    await expect(mongoose.connection.transaction(session => assertDesignSignoffForProcurement("project-a", session))).resolves.toMatchObject({ procurementAllowed: true });
  });

  it("keeps completed projects read-only while preserving an authorized exact signoff replay", async () => {
    const request = command(await readDesignSignoff("project-a", undefined, designer));
    await ProjectModel.updateOne({ _id: "project-a" }, { $set: { status: "completed" } });
    expect(await readDesignSignoff("project-a", undefined, designer)).toMatchObject({ canSignOff: false, procurementAllowed: false });
    await expect(sign(request)).rejects.toMatchObject({ code: "PROJECT_COMPLETED" });
    expect(await DesignPlanSignoffModel.countDocuments()).toBe(0);
    await ProjectModel.updateOne({ _id: "project-a" }, { $set: { status: "active" } });
    const signed = await sign(request);
    await ProjectModel.updateOne({ _id: "project-a" }, { $set: { status: "completed" }, $inc: { estimateRequirementsVersion: 1 } });
    expect(await sign(request)).toEqual(signed);
    await expect(sign({ ...request, idempotencyKey: "new-completed-signoff" })).rejects.toMatchObject({ code: "PROJECT_COMPLETED" });
    expect(await DesignPlanSignoffModel.countDocuments()).toBe(1);
    expect(await AuditEventModel.countDocuments({ action: "design_plan_signed_off" })).toBe(1);
  });

  it("allows only one signature when different commands race for the same approved source", async () => {
    const source = await readDesignSignoff("project-a", undefined, designer);
    const outcomes = await Promise.allSettled([sign(command(source, "signoff-first-command")), sign(command(source, "signoff-second-command"))]);
    expect(outcomes.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(outcomes.filter(result => result.status === "rejected")).toHaveLength(1);
    expect(await DesignPlanSignoffModel.countDocuments()).toBe(1);
    expect(await AuditEventModel.countDocuments({ action: "design_plan_signed_off" })).toBe(1);
  });

  it("serializes a first Client execution choice against Procurement using the approved legacy signature", async () => {
    await sign();
    let resume!: () => void;
    let reached!: () => void;
    const gate = new Promise<void>(resolve => { resume = resolve; });
    const paused = new Promise<void>(resolve => { reached = resolve; });
    const original = EstimateModel.updateOne.bind(EstimateModel);
    let first = true;
    const spy = vi.spyOn(EstimateModel, "updateOne").mockImplementation(((...args: any[]) => {
      if (first && args[1]?.$inc?.procurementSourceEpoch) {
        first = false;
        return (async () => { reached(); await gate; return original(...args as Parameters<typeof original>); })();
      }
      return original(...args as Parameters<typeof original>);
    }) as typeof EstimateModel.updateOne);
    const mutation = mongoose.connection.transaction(async session => {
      await assertDesignSignoffForProcurement("project-a", session);
      await ProjectModel.updateOne({ _id: "project-a" }, { $set: { name: "Should not commit" } }, { session });
    }).catch(error => error);
    try {
      await paused;
      const choice = layoutChoiceFixture("project-a", "option_1");
      await mongoose.connection.transaction(session => createMongoRepository(session).saveDesignWorkflowState("project-a", 0,
        choice.state, { purpose: "execution_choice" }));
      resume();
      expect(await mutation).toMatchObject({ code: "DESIGN_SIGNOFF_SOURCE_ISSUE" });
      expect((await ProjectModel.findById("project-a").lean())!.name).toBe("project-a");
      expect(await DesignPlanSignoffModel.countDocuments()).toBe(1);
    } finally { resume(); await mutation; spy.mockRestore(); }
  });

  it("rejects signing when responsible Designer reassignment wins before the source fence", async () => {
    const request = command(await readDesignSignoff("project-a", undefined, designer));
    let resume!: () => void;
    let reached!: () => void;
    const gate = new Promise<void>(resolve => { resume = resolve; });
    const paused = new Promise<void>(resolve => { reached = resolve; });
    const original = EstimateModel.updateOne.bind(EstimateModel);
    let first = true;
    const spy = vi.spyOn(EstimateModel, "updateOne").mockImplementation(((...args: any[]) => {
      if (first && args[1]?.$inc?.procurementSourceEpoch) {
        first = false;
        return (async () => { reached(); await gate; return original(...args as Parameters<typeof original>); })();
      }
      return original(...args as Parameters<typeof original>);
    }) as typeof EstimateModel.updateOne);
    const signing = sign(request).catch(error => error);
    try {
      await paused;
      await mongoose.connection.transaction(async session => {
        await EstimateModel.updateOne({ _id: "estimate-project-a" }, { $set: { designPlanDesignerId: other.id } }, { session });
        await ProjectModel.updateOne({ _id: "project-a" }, { $set: { primaryDesignerId: other.id }, $inc: { designTeamVersion: 1 } }, { session });
      });
      resume();
      expect(await signing).toMatchObject({ code: "DESIGN_SIGNOFF_UNAVAILABLE" });
      expect(await DesignPlanSignoffModel.countDocuments()).toBe(0);
    } finally { resume(); await signing; spy.mockRestore(); }
  });

  it("reopens a layout-only review once for the assigned Designer without modifying the approved round", async () => {
    await ProjectModel.collection.updateOne({ _id: "project-a" }, { $set: { status: "planning", actualStartAt: null, plannedStartAt: AT, plannedEndAt: AT, createdAt: AT, updatedAt: AT } });
    await ClientDesignSignoffModel.deleteOne({ projectId: "project-a" });
    await DesignWorkflowStateModel.collection.insertOne({ _id: "project-a", executionChoice: {
      optionId: "option_2", definitionVersion: 1, historyEventId: "choice-b"
    } } as never);
    await DesignPlanReviewRoundModel.collection.updateOne({ _id: "round-project-a" }, { $set: {
      attachments: [{ uploadId: "three-dimensional", sha256: "a".repeat(64), layoutType: "layout_3d" }]
    } });
    const before = await DesignPlanReviewRoundModel.collection.findOne({ _id: "round-project-a" });
    const service = createEstimateDesignService({ audit, maxUploadBytes: 10000, storage: {} as never, now: () => AT });
    await expect(service.startRenders(other, "estimate-project-a", 1)).rejects.toMatchObject({ code: "ESTIMATE_NOT_FOUND" });
    await expect(service.startRenders(designer, "estimate-project-a", 2)).rejects.toMatchObject({ status: 409 });
    const command = () => service.startRenders(designer, "estimate-project-a", 1);
    await expect(Promise.all([command(), command()])).resolves.toEqual([{ designPlanVersion: 1 }, { designPlanVersion: 1 }]);
    expect(await AuditEventModel.countDocuments({ action: "design_render_preparation_started" })).toBe(1);
    expect(await EstimateModel.findById("estimate-project-a").lean()).toMatchObject({
      designPlanVersion: 1, designPlanStatus: "in_progress", designFrozenAt: null, renderPreparationLayoutVersion: 1
    });
    expect(await DesignPlanReviewRoundModel.collection.findOne({ _id: "round-project-a" })).toEqual(before);
    expect(await readClientDesignSignoff(client, "project-a")).toMatchObject({ state: "awaiting_designer_renders", canClientSignOff: false });
  });

  it("requires approved evidence for both layouts when the project requires 2D and 3D", async () => {
    await DesignWorkflowStateModel.collection.insertOne({ _id: "project-a", executionChoice: {
      optionId: "option_1", definitionVersion: 1, historyEventId: "choice-a", selectedAt: AT.toISOString(),
      selectedById: "client", keyCollectionStageId: "keys", phaseIds: ["layout_2d", "layout_3d", "selections", "renders", "production"]
    } } as never);
    await DesignPlanReviewRoundModel.collection.updateOne({ _id: "round-project-a" }, { $set: {
      attachments: [{ uploadId: "two-dimensional", sha256: "a".repeat(64), layoutType: "layout_2d" }]
    } });
    expect(await readDesignSignoff("project-a", undefined, designer)).toMatchObject({ state: "source_issue", canSignOff: false });
    await DesignPlanReviewRoundModel.collection.updateOne({ _id: "round-project-a" }, { $push: {
      attachments: { uploadId: "three-dimensional", sha256: "b".repeat(64), layoutType: "layout_3d" }
    } });
    expect(await readDesignSignoff("project-a", undefined, designer)).toMatchObject({
      state: "awaiting_designer_renders", source: null, clientApproval: null, canSignOff: false
    });
    expect(await readClientDesignSignoff(client, "project-a")).toMatchObject({ canClientSignOff: false });
    const choice = (await DesignWorkflowStateModel.findById("project-a").lean())!.executionChoice;
    await DesignPlanReviewRoundModel.collection.updateOne({ _id: "round-project-a" }, {
      $push: { attachments: { uploadId: "final-renders", sha256: "c".repeat(64), layoutType: "renders" } },
      $set: { designLayoutSnapshot: {
        version: 1, choice, requiredTypes: ["layout_2d", "layout_3d", "renders"],
        layouts: ["layout_2d", "layout_3d", "renders"].map((layoutType, index) => ({
          layoutType, sourceUploadId: ["two-dimensional", "three-dimensional", "final-renders"][index],
          revisionIds: ["revision-project-a"], drawingIds: ["drawing-a"], documentId: `document-${index}`, manifestHash: "d".repeat(64)
        }))
      } }
    });
    expect(await readDesignSignoff("project-a", undefined, designer)).toMatchObject({
      state: "awaiting_designer_renders", clientApproval: null, canSignOff: false
    });
    await DesignPlanReviewRoundModel.collection.updateOne({ _id: "round-project-a" }, {
      $set: { legacyRenderDecisionSha256: "e".repeat(64) }
    });
    expect(await readDesignSignoff("project-a", undefined, designer)).toMatchObject({
      state: "awaiting_client_signoff", clientApproval: null, canSignOff: false
    });
  });

  it("rejects a signoff when a requirements change wins after the approved source was read", async () => {
    const request = command(await readDesignSignoff("project-a", undefined, designer));
    let releaseFence!: () => void;
    let reachedFence!: () => void;
    const held = new Promise<void>(resolve => { reachedFence = resolve; });
    const releaseGate = new Promise<void>(resolve => { releaseFence = resolve; });
    const original = EstimateModel.updateOne.bind(EstimateModel);
    let paused = false;
    const spy = vi.spyOn(EstimateModel, "updateOne").mockImplementation(((...args: any[]) => {
      if (!paused && args[1]?.$inc?.procurementSourceEpoch) {
        paused = true;
        return (async () => { reachedFence(); await releaseGate; return original(...args as Parameters<typeof original>); })();
      }
      return original(...args as Parameters<typeof original>);
    }) as typeof EstimateModel.updateOne);
    const result = sign(request).catch(error => error);
    try {
      await held;
      await ProjectModel.updateOne({ _id: "project-a" }, { $inc: { estimateRequirementsVersion: 1 } });
      releaseFence();
      expect(await result).toMatchObject({ code: "CLIENT_DESIGN_SIGNOFF_REQUIRED" });
      expect(await DesignPlanSignoffModel.countDocuments()).toBe(0);
      expect(release).not.toHaveBeenCalled();
    } finally { releaseFence(); await result; spy.mockRestore(); }
  });

  it("rejects another designer and Admin impersonation without disclosing source data", async () => {
    const request = command(await readDesignSignoff("project-a", undefined, designer));
    await expect(sign(request, other)).rejects.toMatchObject({ status: 404 });
    await expect(sign(request, { ...designer, role: "super_admin" })).rejects.toMatchObject({ status: 404 });
    await expect(sign(request, designer, "project-b")).rejects.toMatchObject({ status: 404 });
    expect(await DesignPlanSignoffModel.countDocuments()).toBe(0);
  });

  it("requires current Client approval and an unchanged source/assignment token", async () => {
    const request = command(await readDesignSignoff("project-a", undefined, designer));
    await ProjectModel.updateOne({ _id: "project-a" }, { $inc: { designTeamVersion: 1 } });
    await expect(sign(request)).rejects.toMatchObject({ code: "DESIGN_SIGNOFF_SOURCE_CHANGED" });
    await EstimateModel.updateOne({ _id: "estimate-project-a" }, { $set: { designPlanStatus: "ready_for_client" } });
    expect(await readDesignSignoff("project-a", undefined, designer)).toMatchObject({ state: "awaiting_client_approval", canSignOff: false });
    await expect(sign(request)).rejects.toMatchObject({ code: "DESIGN_CLIENT_APPROVAL_REQUIRED" });
  });

  it("retains a signature across acknowledgement/team CAS changes but not a design source change", async () => {
    const signed = await sign();
    await EstimateModel.updateOne({ _id: "estimate-project-a" }, { $inc: { designLifecycleVersion: 1 } });
    await ProjectModel.updateOne({ _id: "project-a" }, { $inc: { designTeamVersion: 1 } });
    expect(await readDesignSignoff("project-a")).toMatchObject({ state: "signed_off", signoff: { id: signed.signoff!.id } });
    await ProjectModel.updateOne({ _id: "project-a" }, { $inc: { estimateRequirementsVersion: 1 } });
    expect(await readDesignSignoff("project-a", undefined, designer)).toMatchObject({ state: "awaiting_client_signoff", canSignOff: false, procurementAllowed: false,
      signoff: { id: signed.signoff!.id } });
    expect(await DesignPlanSignoffModel.countDocuments()).toBe(1);
  });

  it("supports legacy records without lifecycle CAS fields and already-final-approved V2 designs", async () => {
    await EstimateModel.collection.updateOne({ _id: "estimate-project-a" }, { $unset: { designLifecycleVersion: "" } });
    await expect(sign()).resolves.toMatchObject({ state: "signed_off" });
    await ProjectModel.updateOne({ _id: "project-b" }, { $set: { estimationWorkflowVersion: 2 } });
    await EstimateModel.collection.updateOne({ _id: "estimate-project-b" }, { $set: { estimation: { workflowVersion: 2,
      approvedDesignScopeRevision: 1, designScopeRevision: 1, editClosedAt: AT, finalApproval: { reviewRoundId: "final-approved" } } } });
    await DesignPlanReviewRoundModel.collection.updateOne({ _id: "round-project-b" }, { $set: { designScopeRevision: 1 } });
    const revisedView = await readClientDesignSignoff(otherClient, "project-b");
    const revisedCommand = clientCommand(revisedView, "client-signoff-command-b2");
    await signClient(revisedCommand, otherClient, "project-b");
    await expect(sign(undefined, other, "project-b")).resolves.toMatchObject({ state: "signed_off" });
  });

  it("deduplicates concurrent exact commands and rejects different payload reuse", async () => {
    const request = command(await readDesignSignoff("project-a", undefined, designer));
    const [a, b] = await Promise.all([sign(request), sign(request)]);
    expect(a).toEqual(b);
    expect(await DesignPlanSignoffModel.countDocuments()).toBe(1);
    expect(await AuditEventModel.countDocuments({ action: "design_plan_signed_off" })).toBe(1);
    await expect(sign({ ...request, note: "different" })).rejects.toMatchObject({ code: "IDEMPOTENCY_KEY_CONFLICT" });
  });

  it("rolls back signature and audit if transactional release fails", async () => {
    release.mockRejectedValueOnce(new Error("release failed"));
    await expect(sign()).rejects.toThrow("release failed");
    expect(await DesignPlanSignoffModel.countDocuments()).toBe(0);
    expect(await AuditEventModel.countDocuments({ action: "design_plan_signed_off" })).toBe(0);
  });
});
