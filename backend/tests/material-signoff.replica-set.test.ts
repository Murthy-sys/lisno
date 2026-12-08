import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createMaterialSignoffService, pendingManualMaterialReviews, readMaterialHandover, readMaterialSignoffReadiness } from "../src/services/material-signoff.service.js";
import type { MaterialSignoffSource, MaterialSignoffSourceItem } from "../src/domain/material-signoff.js";
import { defaultMaterialSignoffTemplate } from "../src/domain/material-signoff-template.js";
import type { PublicUser } from "../src/services/auth.service.js";
import { ProjectModel } from "../src/models/Project.js";
import { ProjectWorkflowTaskModel } from "../src/models/ProjectWorkflowTask.js";
import { UserModel } from "../src/models/User.js";
import { MaterialSignoffBatchModel, MaterialSignoffEventModel, MaterialSignoffItemModel } from "../src/models/MaterialSignoff.js";
import { MaterialSignoffTemplateModel } from "../src/models/MaterialSignoffTemplate.js";
import { AiEstimatorKnowledgeMainLineModel } from "../src/models/AiEstimatorKnowledgeMainLine.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

const projectId = "material-signoff-project";
const at = new Date("2026-11-19T00:00:00.000Z");
const designer: PublicUser = { id: "designer", name: "Assigned Designer", email: "designer@example.test", role: "designer" };
const procurement: PublicUser = { id: "buyer", name: "Assigned Procurement", email: "buyer@example.test", role: "procurement" };
const otherDesigner: PublicUser = { ...designer, id: "designer-two", email: "designer-two@example.test" };
const finish: MaterialSignoffSourceItem = {
  key: "finish-key", sourceLineItemKey: "approved-line-one", mainLineId: "finish", materialItemId: "finish-one",
  materialRevisionId: "config-first", description: "Wall finish", brandId: "brand-one", brandName: "Original brand",
  requiredQuantity: "5", unit: "litre", approvedUnitPricePaise: 2000
};
const board: MaterialSignoffSourceItem = {
  key: "board-key", sourceLineItemKey: "approved-line-two", mainLineId: "board", materialItemId: "board-one",
  materialRevisionId: "config-second", description: "Board", brandId: "brand-one",
  requiredQuantity: "10", unit: "sheet", approvedUnitPricePaise: 1000
};
const originalScope = (): MaterialSignoffSource => ({
  status: "available", digest: "a".repeat(64), approvalDigest: "b".repeat(64), projectName: "Material sign-off project",
  designerId: designer.id, procurementId: procurement.id, items: [{ ...finish }, { ...board }],
  options: { brands: [{ id: "brand-one", label: "Original brand" }, { id: "brand-two", label: "Alternate brand" }],
    vendors: [{ id: "supplier", label: "Approved vendor" }, { id: "board-supplier", label: "Board vendor", itemKeys: ["board-key"] }],
    materials: [{ id: "alternate-board", label: "Alternate board" }] },
  alternatives: [{ id: "alternate-board", mainLineId: "board", materialItemId: "board-two", materialRevisionId: "board-alt-config",
    description: "Alternate board", brandId: "brand-two", brandName: "Alternate brand", unit: "sheet" }]
});

const requirements = { D01: true, D02: true, D03: "preferred", D04: false, D06: "yes", D07: true, D08: true, D09: false, D11: false, D14: true };
const exactReview = { P01: "available", P02: "available", P03: "full", P04: "exact", P05: true, P06: "yes", P07: true,
  P08: "none", P09: 5, P10: 2000, P12: "2026-11-25", P13: "supplier", P14: false, P19: true };
const changedReview = { ...exactReview, P01: "partial", P03: "partial", P03_available_quantity: 8, P03_pending_quantity: 2,
  P04: "partial", P16_specification: "Use the revised board thickness", P08: "increase", P09: 8, P10: 1250, P14: true,
  P15: "out_of_stock", P16: "alternate-board", P18: ["quote-file"] };
const approval = { A01: "approve", A02: "approve", A03: "approve", A04: "approve", A05: "approve", A07: true };

let mongo: Awaited<ReturnType<typeof startMongoReplicaSet>>;
let scope: MaterialSignoffSource;
let act: (actor: PublicUser, expectedVersion: number, command: Record<string, unknown>) => ReturnType<ReturnType<typeof createMaterialSignoffService>["act"]>;
let service: ReturnType<typeof createMaterialSignoffService>;
let counter: number;
const notify = vi.fn(async () => undefined);
const validateUpload = vi.fn(async () => undefined);
const appendInMongoTransaction = vi.fn(async () => ({} as never));

beforeAll(async () => {
  mongo = await startMongoReplicaSet("material-signoff-tests");
  await Promise.all([MaterialSignoffBatchModel.syncIndexes(), MaterialSignoffItemModel.syncIndexes(), MaterialSignoffEventModel.syncIndexes()]);
}, 30_000);
afterAll(async () => { await mongo?.stop(); });
beforeEach(async () => {
  await mongo.clear();
  vi.clearAllMocks();
  scope = originalScope();
  counter = 0;
  await ProjectModel.create({ _id: projectId, name: scope.projectName, status: "planning", plannedStartAt: at, plannedEndAt: at,
    clientName: "Synthetic Client", clientEmail: "client@example.test", clientEmailNormalized: "client@example.test", clientMobile: "0000000000" });
  await UserModel.collection.insertMany([designer, procurement, otherDesigner].map(user => ({
    _id: user.id, name: user.name, role: user.role, email: user.email, active: true, deletedAt: null
  })));
  service = createMaterialSignoffService({ readSource: async () => scope,
    audit: { appendInMongoTransaction }, notify, validateUpload, now: () => at });
  act = (actor, expectedVersion, command) => service.act(projectId, actor, {
    expectedVersion, sourceDigest: scope.digest, idempotencyKey: `material-action-${++counter}`, ...command
  });
});

function designerBatch() {
  return scope.items.map(item => ({ key: item.key, answers: requirements }));
}

describe("material sign-off transactions", () => {
  it("shares only the submitted project checklist and acknowledges its exact version without a material row", async () => {
    scope = { ...scope, items: [], manualCandidates: [{ ...finish, manual: true, requiredQuantity: "" }], projectChecklistEnabled: true };
    expect(await service.read(projectId, designer)).toMatchObject({ projectChecklist: { canEdit: true, answers: {}, hasDraft: false },
      handoverRequired: true });
    await expect(act(otherDesigner, 0, { action: "save_checklist", answers: { D01: true } })).rejects.toMatchObject({ status: 404 });
    await expect(act(procurement, 0, { action: "submit_checklist", answers: requirements })).rejects.toMatchObject({ status: 404 });
    await expect(act(designer, 0, { action: "submit_checklist", answers: { ...requirements, D14: false } }))
      .rejects.toMatchObject({ status: 400 });
    await expect(act(designer, 0, { action: "submit_checklist", answers: requirements, items: [] })).rejects.toMatchObject({ status: 400 });
    const draftAnswers = { D01: true, D13: ["private-upload"] };
    await act(designer, 0, { action: "save_checklist", answers: draftAnswers });
    expect((await service.read(projectId, designer)).projectChecklist).toMatchObject({ answers: draftAnswers, hasDraft: true });
    expect((await service.read(projectId, procurement)).projectChecklist).toBeUndefined();
    expect(await MaterialSignoffEventModel.countDocuments({ action: "save_checklist", visibility: "project_staff" })).toBe(0);
    expect(notify).not.toHaveBeenCalled();
    const firstTemplate = defaultMaterialSignoffTemplate();
    await MaterialSignoffTemplateModel.collection.insertOne({ _id: "new-global-template", scope: {},
      scopeKey: JSON.stringify([null, null, null, null]), status: "published", version: firstTemplate.version + 1,
      questions: [...firstTemplate.questions, { id: "new_detail", label: "New required detail", type: "text", stage: "designer", required: true }]
    });

    const answers = { ...requirements, D13: ["submitted-upload"] };
    await act(designer, 1, { action: "submit_checklist", answers });
    expect(await MaterialSignoffItemModel.countDocuments({ projectId })).toBe(0);
    expect(await service.read(projectId, procurement)).toMatchObject({ canAcknowledge: true, handover: { submittedVersion: 2, itemKeys: [] },
      projectChecklist: { canEdit: false, answers, submitted: { answers, template: { id: firstTemplate.id, version: firstTemplate.version } } } });
    expect(validateUpload).toHaveBeenCalledWith(projectId, designer, ["submitted-upload"], expect.anything());
    await act(designer, 2, { action: "save_checklist", answers: { D01: false } });
    expect(await service.read(projectId, procurement)).toMatchObject({ projectChecklist: { answers, submitted: { answers } } });
    await expect(act(procurement, 2, { action: "acknowledge_checklist", submittedVersion: 2 }))
      .rejects.toMatchObject({ code: "MATERIAL_SIGNOFF_VERSION_CONFLICT" });
    await expect(act(procurement, 3, { action: "acknowledge_checklist", submittedVersion: 1 }))
      .rejects.toMatchObject({ code: "MATERIAL_HANDOVER_VERSION_CONFLICT" });
    const command = { action: "acknowledge_checklist", submittedVersion: 2, idempotencyKey: "project-v2-ack" };
    const [acknowledged, replay] = await Promise.all([act(procurement, 3, command), act(procurement, 3, command)]);
    expect(replay.handover).toEqual(acknowledged.handover);
    expect(acknowledged.handover).toMatchObject({ submittedVersion: 2, acknowledgedBy: procurement.name });
    expect(notify).toHaveBeenCalledTimes(2);
    const event = await MaterialSignoffEventModel.findOne({ projectId, action: "acknowledge_checklist" }).lean();
    expect(event?.checklist).toMatchObject({ submittedVersion: 2, projectChecklist: { answers } });

    scope = { ...scope, status: "unavailable", digest: "c".repeat(64), reason: "Material setup is incomplete." };
    expect(await readMaterialHandover(projectId, scope)).toMatchObject({ submittedVersion: 2, acknowledgedBy: procurement.name });
    expect((await readMaterialSignoffReadiness(projectId, scope)).ready).toBe(false);
    scope = { ...scope, approvalDigest: "d".repeat(64) };
    expect(await readMaterialHandover(projectId, scope)).toBeNull();
  });

  it("initializes mapped reviews using approved quantities and routes extra required evidence through the scoped review", async () => {
    scope = { ...scope, projectChecklistEnabled: true };
    const scopeFilter = { mainLineId: board.mainLineId };
    await MaterialSignoffTemplateModel.collection.insertOne({ _id: "board-template", scope: scopeFilter,
      scopeKey: JSON.stringify([null, null, null, board.mainLineId]), status: "published", version: 2,
      questions: [...defaultMaterialSignoffTemplate().questions,
        { id: "board_detail", label: "Confirm the board grade", type: "text", stage: "designer", required: true, defaultValue: "Unconfirmed" }]
    });
    const submitted = await act(designer, 0, { action: "submit_checklist", answers: requirements });
    expect(submitted.handover).toMatchObject({ submittedVersion: 1, itemKeys: [finish.key] });
    expect(submitted.projectChecklist?.blockingMaterialKeys).toEqual([board.key]);
    expect(submitted.items).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: finish.key, requiredQuantity: "5", unit: "litre", status: "pending_procurement_review" }),
      expect.objectContaining({ key: board.key, requiredQuantity: "10", unit: "sheet", status: "draft" })
    ]));
    expect((await readMaterialSignoffReadiness(projectId, scope)).ready).toBe(false);
    await act(procurement, 1, { action: "acknowledge_checklist", submittedVersion: 1 });
    await act(procurement, 2, { action: "submit_review", itemKey: finish.key, answers: exactReview });
    const scoped = await act(designer, 3, { action: "submit_requirements", items: [{ key: board.key,
      answers: { ...requirements, board_detail: "Confirmed grade" } }] });
    expect(scoped.handover).toMatchObject({ submittedVersion: 1, acknowledgedBy: procurement.name });
    expect(scoped.projectChecklist?.blockingMaterialKeys).toBeUndefined();
    expect(scoped.items.find(item => item.key === board.key)?.status).toBe("pending_procurement_review");
    const next = await act(designer, 4, { action: "submit_checklist", answers: { ...requirements, D07: false } });
    expect(next.items.find(item => item.key === finish.key)?.status).toBe("approved_for_procurement");
    expect(next.handover).toMatchObject({ submittedVersion: 5, itemKeys: [finish.key, board.key] });
    await expect(act(procurement, 5, { action: "acknowledge_checklist", submittedVersion: 1 }))
      .rejects.toMatchObject({ code: "MATERIAL_HANDOVER_VERSION_CONFLICT" });
  });

  it("preserves the manual review gate when an existing item action follows project acknowledgment", async () => {
    const candidate = { ...finish, requiredQuantity: "", approvedUnitPricePaise: null, manual: true };
    scope = { ...scope, items: [], manualCandidates: [candidate], projectChecklistEnabled: true };
    await AiEstimatorKnowledgeMainLineModel.collection.insertOne({ _id: candidate.mainLineId,
      activeRevisionId: candidate.materialRevisionId, status: "active" });
    await act(designer, 0, { action: "submit_checklist", answers: requirements });
    await act(procurement, 1, { action: "acknowledge_checklist", submittedVersion: 1 });
    await act(designer, 2, { action: "submit_requirements", items: [{ key: candidate.key, manualQuantity: "5", manualUnit: "litre", answers: requirements }] });
    expect(await readMaterialHandover(projectId, scope)).toMatchObject({ submittedVersion: 1, acknowledgedBy: procurement.name, itemKeys: [] });
    expect(await pendingManualMaterialReviews(projectId, scope, undefined, [])).toBe(true);
    await act(procurement, 3, { action: "request_clarification", itemKey: candidate.key, remarks: "Confirm the material finish." });
    expect((await service.read(projectId, designer)).projectChecklist?.blockingMaterialKeys).toEqual([candidate.key]);
    const clarified = await act(designer, 4, { action: "submit_requirements", items: [{ key: candidate.key, answers: { ...requirements, D06: "na" } }] });
    expect(clarified).toMatchObject({ items: [{ key: candidate.key, requiredQuantity: "5", unit: "litre", status: "pending_procurement_review" }],
      handover: { submittedVersion: 1, acknowledgedBy: procurement.name, itemKeys: [] } });
    expect(clarified.projectChecklist?.blockingMaterialKeys).toBeUndefined();

    const revised = { ...candidate, materialRevisionId: "revised-material" };
    scope = { ...scope, manualCandidates: [revised] };
    await AiEstimatorKnowledgeMainLineModel.collection.updateOne({ _id: candidate.mainLineId },
      { $set: { activeRevisionId: revised.materialRevisionId } });
    expect((await service.read(projectId, designer)).projectChecklist?.blockingMaterialKeys).toEqual([candidate.key]);
    await act(designer, 5, { action: "submit_requirements", items: [{ key: candidate.key, answers: requirements }] });

    const changedUnit = { ...revised, materialRevisionId: "new-material-unit", unit: "sheet" };
    scope = { ...scope, manualCandidates: [changedUnit] };
    await AiEstimatorKnowledgeMainLineModel.collection.updateOne({ _id: candidate.mainLineId },
      { $set: { activeRevisionId: changedUnit.materialRevisionId } });
    expect(await service.read(projectId, designer)).toMatchObject({ items: [{ key: candidate.key,
      allowedActions: ["withdraw"], followUpReason: expect.any(String) }] });
    await expect(act(designer, 6, { action: "submit_requirements", items: [{ key: candidate.key, answers: requirements }] }))
      .rejects.toMatchObject({ status: 400 });
    const withdrawn = await act(designer, 6, { action: "withdraw", itemKey: candidate.key, remarks: "Configured unit changed." });
    expect(withdrawn).toMatchObject({ items: [{ key: candidate.key, status: "cancelled" }],
      handover: { submittedVersion: 1, acknowledgedBy: procurement.name }, manualReviewsPending: false });
  });

  it("allows a project handover while unavailable material configuration still blocks material actions", async () => {
    scope = { ...scope, items: [], projectChecklistEnabled: true, status: "unavailable", reason: "Material setup is incomplete." };
    const submitted = await act(designer, 0, { action: "submit_checklist", answers: requirements });
    expect(submitted).toMatchObject({ source: { status: "unavailable" }, ready: false,
      projectChecklist: { canEdit: true, submitted: { answers: requirements } }, handover: { submittedVersion: 1 } });
    expect(await act(procurement, 1, { action: "acknowledge_checklist", submittedVersion: 1 })).toMatchObject({
      ready: false, handover: { acknowledgedBy: procurement.name }
    });
    await expect(act(procurement, 2, { action: "submit_review", itemKey: finish.key, answers: exactReview }))
      .rejects.toMatchObject({ code: "MATERIAL_SIGNOFF_SOURCE_UNAVAILABLE" });
    expect(await MaterialSignoffItemModel.countDocuments({ projectId })).toBe(0);
  });

  it("routes a manually selected approved material through checklist submission and versioned acknowledgment", async () => {
    const candidate = { ...finish, requiredQuantity: "", unit: "litre", approvedUnitPricePaise: null, manual: true };
    const alternative = { id: "compatible-finish", itemKeys: [candidate.key], materialItemId: "finish-two",
      materialRevisionId: candidate.materialRevisionId, mainLineId: candidate.mainLineId, description: "Compatible finish", unit: "litre",
      brandId: "brand-two", brandName: "Alternate brand" };
    const differentUnit = { ...alternative, id: "different-unit", unit: "pack" };
    scope = { ...scope, items: [], manualCandidates: [candidate], alternatives: [alternative, differentUnit],
      options: { ...scope.options, materials: [alternative, differentUnit].map(item => ({ id: item.id, label: item.description })) } };
    await AiEstimatorKnowledgeMainLineModel.collection.insertOne({ _id: candidate.mainLineId,
      activeRevisionId: candidate.materialRevisionId, status: "active" });
    const option = { key: candidate.key, manualQuantity: "5.125", manualUnit: "litre", answers: requirements };
    expect(await service.read(projectId, designer)).toMatchObject({ handover: null, handoverRequired: true,
      items: [], manualCandidates: [{ key: candidate.key, requiredQuantity: "", templates: { designer: { questions: expect.any(Array) } } }] });
    await expect(act(designer, 0, { action: "save_draft", items: [{ ...option, manualUnit: "sheet" }] }))
      .rejects.toMatchObject({ status: 400, fields: { manualUnit: expect.any(String) } });
    await act(designer, 0, { action: "save_draft", items: [option] });
    expect(await service.read(projectId, procurement)).toMatchObject({ handover: null, items: [], manualCandidates: [], canAcknowledge: false,
      options: { materials: [] } });
    const submitted = await act(designer, 1, { action: "submit_requirements", items: [option] });
    expect(submitted).toMatchObject({ handover: { submittedVersion: 2, submittedBy: designer.name },
      items: [{ key: candidate.key, requiredQuantity: "5.125", unit: "litre", manual: true }] });
    expect(await pendingManualMaterialReviews(projectId, scope)).toBe(true);
    expect(await readMaterialSignoffReadiness(projectId, scope)).toMatchObject({ approvedItems: [], blockingItems: [] });
    expect(await service.read(projectId, procurement)).toMatchObject({ canAcknowledge: true,
      items: [{ answers: { designer: requirements } }], options: { materials: [{ id: alternative.id, itemKeys: [candidate.key] }] } });
    await expect(act(designer, 2, { action: "save_draft", items: [{ ...option, manualQuantity: "6" }] }))
      .rejects.toMatchObject({ code: "MATERIAL_SIGNOFF_INVALID_TRANSITION" });
    const command = { action: "acknowledge_checklist", submittedVersion: 2, idempotencyKey: "handover-v2-ack" };
    await expect(act(designer, 2, command)).rejects.toMatchObject({ status: 404 });
    await expect(act(procurement, 2, { ...command, submittedVersion: 1 })).rejects.toMatchObject({ code: "MATERIAL_HANDOVER_VERSION_CONFLICT" });
    const [acknowledged, replay] = await Promise.all([act(procurement, 2, command), act(procurement, 2, command)]);
    expect(acknowledged.handover).toEqual(replay.handover);
    expect(acknowledged).toMatchObject({ canAcknowledge: false, handover: { submittedVersion: 2, acknowledgedBy: procurement.name } });
    expect(notify).toHaveBeenCalledTimes(2);
    await act(procurement, 3, { action: "request_clarification", itemKey: candidate.key, remarks: "Verify this quantity." });
    await act(designer, 4, { action: "save_draft", items: [{ ...option, manualQuantity: "6" }] });
    expect(await service.read(projectId, designer)).toMatchObject({ items: [{ requiredQuantity: "6", hasDraft: true }] });
    expect(await service.read(projectId, procurement)).toMatchObject({ handover: { acknowledgedBy: procurement.name }, items: [{ requiredQuantity: "5.125" }] });
    await act(designer, 5, { action: "submit_requirements", items: [{ ...option, manualQuantity: "6" }] });
    expect(await readMaterialHandover(projectId, scope)).toMatchObject({ submittedVersion: 6, acknowledgedAt: undefined });
    await expect(act(procurement, 6, { action: "acknowledge_checklist", submittedVersion: 2 })).rejects.toMatchObject({ code: "MATERIAL_HANDOVER_VERSION_CONFLICT" });
    const firstReceipt = await MaterialSignoffEventModel.findOne({ projectId, action: "acknowledge_checklist" }).lean();
    expect(firstReceipt?.checklist).toMatchObject({ submittedVersion: 2, acknowledgment: { actorId: procurement.id } });
    await act(procurement, 6, { action: "acknowledge_checklist", submittedVersion: 6 });
    const reviewed = await act(procurement, 7, { action: "submit_review", itemKey: candidate.key,
      answers: { ...exactReview, P08: "unavailable", P09: 6, P14: true, P15: "out_of_stock", P16: alternative.id } });
    expect(reviewed).toMatchObject({ manualReviewsPending: true, handover: { submittedVersion: 6, acknowledgedBy: procurement.name },
      items: [{ status: "pending_designer_approval", proposal: { quantity: "6", unit: "litre", materialItemId: alternative.materialItemId } }] });
    await act(designer, 8, { action: "decide", itemKey: candidate.key, decision: "approve",
      remarks: "Approved equivalent finish for this project.",
      answers: { A01: "approve", A02: "approve", A04: "approve", A05: "approve", A07: true } });
    expect(await pendingManualMaterialReviews(projectId, scope)).toBe(false);
    expect((await readMaterialSignoffReadiness(projectId, scope)).approvedItems).toEqual([]);
  });

  it("does not let a withdrawn manual material block an acknowledged replacement checklist", async () => {
    const candidates = [finish, board].map(item => ({ ...item, requiredQuantity: "", approvedUnitPricePaise: null, manual: true }));
    scope = { ...scope, items: [], manualCandidates: candidates };
    await AiEstimatorKnowledgeMainLineModel.collection.insertMany(candidates.map(item => ({ _id: item.mainLineId,
      activeRevisionId: item.materialRevisionId, status: "active" as const })));
    await act(designer, 0, { action: "submit_requirements", items: [{ key: finish.key, manualQuantity: "5", manualUnit: "litre", answers: requirements }] });
    await act(procurement, 1, { action: "acknowledge_checklist", submittedVersion: 1 });
    await act(designer, 2, { action: "withdraw", itemKey: finish.key, remarks: "Use the revised material scope." });
    expect(await readMaterialHandover(projectId, scope)).toBeNull();
    await act(designer, 3, { action: "submit_requirements", items: [{ key: board.key, manualQuantity: "10", manualUnit: "sheet", answers: requirements }] });
    await act(procurement, 4, { action: "acknowledge_checklist", submittedVersion: 4 });
    expect(await pendingManualMaterialReviews(projectId, scope)).toBe(true);
    await act(procurement, 5, { action: "submit_review", itemKey: board.key, answers: { ...exactReview, P08: "unavailable", P09: 10, P13: "board-supplier" } });
    const approved = await act(designer, 6, { action: "decide", itemKey: board.key, decision: "approve", answers: { A04: "approve", A05: "approve", A07: true } });
    expect(approved).toMatchObject({ manualReviewsPending: false, batch: { status: "approved_for_procurement" } });
    expect(await pendingManualMaterialReviews(projectId, scope)).toBe(false);
    expect(await readMaterialHandover(projectId, scope)).toMatchObject({ itemKeys: [board.key], submittedVersion: 4 });
    expect((await service.read(projectId, procurement)).handover).toMatchObject({ itemKeys: [board.key], submittedVersion: 4 });
    expect((await service.history(projectId, designer, finish.key)).items.map(event => event.action)).toEqual(["withdraw", "submit_requirements"]);
  });

  it("projects the exact current submission membership without including private drafts", async () => {
    const finishSelection = { key: finish.key, answers: requirements };
    const boardSelection = { key: board.key, answers: requirements };
    await act(designer, 0, { action: "submit_requirements", items: [finishSelection] });
    const draft = await act(designer, 1, { action: "save_draft", items: [boardSelection] });
    expect(draft.handover).toMatchObject({ itemKeys: [finish.key], submittedVersion: 1 });
    const procurementView = await service.read(projectId, procurement);
    expect(procurementView.handover).toEqual(draft.handover);
    expect(procurementView.items.map(item => item.key)).toEqual([finish.key]);
    await expect(service.read(projectId, otherDesigner)).rejects.toMatchObject({ status: 404 });

    await act(designer, 2, { action: "submit_requirements", items: [boardSelection] });
    const submitted = await service.read(projectId, procurement);
    expect(submitted.handover).toMatchObject({ itemKeys: [finish.key, board.key], submittedVersion: 3 });
    const acknowledged = await act(procurement, 3, { action: "acknowledge_checklist", submittedVersion: 3 });
    expect(acknowledged.handover).toMatchObject({ itemKeys: [finish.key, board.key], submittedVersion: 3, acknowledgedBy: procurement.name });
  });

  it("keeps drafts private and approves substitution, partial quantity and price at the affected item level", async () => {
    await act(designer, 0, { action: "save_draft", items: [{ key: finish.key, answers: { D01: false, D13: ["draft-ref"] } }] });
    expect((await service.read(projectId, procurement)).items).toEqual([]);
    expect((await service.history(projectId, procurement, finish.key)).items).toEqual([]);
    await expect(act(designer, 1, { action: "submit_requirements", items: [
      { key: finish.key, answers: { ...requirements, D04: true } }, { key: board.key, answers: requirements }
    ] })).rejects.toMatchObject({ status: 400 });
    expect((await service.read(projectId, designer)).batch.version).toBe(1);
    expect(notify).not.toHaveBeenCalled();
    const submitted = await act(designer, 1, { action: "submit_requirements", items: designerBatch() });
    expect(submitted.batch.status).toBe("pending_procurement_review");
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ recipientId: procurement.id, itemKeys: [finish.key, board.key] }), expect.anything());

    await expect(act(procurement, 2, { action: "submit_review", itemKey: finish.key, answers: { ...exactReview, P13: "board-supplier" } }))
      .rejects.toMatchObject({ status: 400 });
    const direct = await act(procurement, 2, { action: "submit_review", itemKey: finish.key, answers: exactReview });
    expect(direct.items.find(item => item.key === finish.key)).toMatchObject({ status: "approved_for_procurement",
      proposal: { quantity: "5", totalPaise: 10000, variationPaise: 0 } });
    const proposal = await act(procurement, 3, { action: "submit_review", itemKey: board.key, answers: changedReview });
    expect(proposal.items.find(item => item.key === board.key)).toMatchObject({ status: "pending_designer_approval",
      proposal: { materialItemId: "board-two", brandId: "brand-two", quantity: "8", totalPaise: 10000,
        originalTotalPaise: 8000, variationPaise: 2000, variationBps: 2500 } });
    expect(validateUpload).toHaveBeenCalledWith(projectId, procurement, ["quote-file"], expect.anything());
    expect(await readMaterialSignoffReadiness(projectId, scope)).toMatchObject({ ready: false,
      approvedItems: [expect.objectContaining({ key: finish.key })], blockingItems: [expect.objectContaining({ key: board.key })] });

    const approve = { action: "decide", itemKey: board.key, decision: "approve", answers: approval };
    await expect(act(procurement, 4, approve)).rejects.toMatchObject({ status: 404 });
    await expect(act(otherDesigner, 4, approve)).rejects.toMatchObject({ status: 404 });
    await expect(act(designer, 3, approve)).rejects.toMatchObject({ code: "MATERIAL_SIGNOFF_VERSION_CONFLICT" });
    await expect(act(designer, 4, approve)).rejects.toMatchObject({ status: 400, fields: { A06: expect.any(String) } });
    const result = await act(designer, 4, { ...approve, remarks: "The approved equivalent is acceptable for this project." });
    expect(result.ready).toBe(true);
    expect((await readMaterialSignoffReadiness(projectId, scope)).approvedItems).toHaveLength(2);
    expect(result.items.find(item => item.key === board.key)?.history).toEqual(expect.arrayContaining([
      expect.objectContaining({ action: "submit_review", actorRole: "procurement", attachmentIds: ["quote-file"] }),
      expect.objectContaining({ action: "decide", actorRole: "designer", decision: "approve" })
    ]));
  });

  it("records clarification, rejection and a revised response without replacing earlier versions or duplicating effects", async () => {
    const item = { key: finish.key, answers: { ...requirements, D09: true } };
    await act(designer, 0, { action: "submit_requirements", items: [item] });
    await act(procurement, 1, { action: "request_clarification", itemKey: finish.key, remarks: "Confirm the finish reference." });
    await act(designer, 2, { action: "submit_requirements", items: [item], remarks: "Finish reference confirmed." });
    await act(procurement, 3, { action: "submit_review", itemKey: finish.key,
      answers: { ...exactReview, P20_sample_verified: false } });
    await expect(act(designer, 4, { action: "decide", itemKey: finish.key, decision: "approve", answers: { A05: "approve", A07: true } }))
      .rejects.toMatchObject({ code: "MATERIAL_SIGNOFF_NOT_FEASIBLE" });
    const rejection = { action: "decide", itemKey: finish.key, decision: "reject", answers: { A05: "reject" } };
    await expect(act(designer, 4, rejection)).rejects.toMatchObject({ status: 400 });
    const returned = await act(designer, 4, { ...rejection, remarks: "Verify the physical sample." });
    expect(returned.items.find(row => row.key === finish.key)).toMatchObject({ status: "returned_to_procurement" });
    const revised = { action: "submit_review", itemKey: finish.key,
      answers: { ...exactReview, P20_sample_verified: true }, idempotencyKey: "revised-proposal" };
    const [saved, replay] = await Promise.all([act(procurement, 5, revised), act(procurement, 5, revised)]);
    expect(saved.batch.version).toBe(replay.batch.version);
    expect(appendInMongoTransaction).toHaveBeenCalledTimes(6);
    expect(notify).toHaveBeenCalledTimes(6);
    const history = (await service.history(projectId, designer, finish.key)).items;
    expect(history).toHaveLength(6);
    expect(history.filter(event => event.action === "submit_review").map(event => event.answers?.P20_sample_verified)).toEqual([true, false]);
    expect(history.find(event => event.action === "decide")).toMatchObject({ remarks: "Verify the physical sample." });
  });

  it("requires a decision without a comparable price and invalidates only the changed configuration", async () => {
    scope.items[1]!.approvedUnitPricePaise = null;
    await act(designer, 0, { action: "submit_requirements", items: designerBatch() });
    await act(procurement, 1, { action: "submit_review", itemKey: finish.key, answers: exactReview });
    const reviewed = await act(procurement, 2, { action: "submit_review", itemKey: board.key,
      answers: { ...exactReview, P08: "unavailable", P09: 10, P10: 1350 } });
    expect(reviewed.items.find(item => item.key === board.key)).toMatchObject({ status: "pending_designer_approval",
      proposal: { priceReviewRequired: true } });
    await act(designer, 3, { action: "decide", itemKey: board.key, decision: "approve",
      answers: { A04: "approve", A05: "approve", A07: true } });
    scope = { ...scope, digest: "c".repeat(64), items: [scope.items[0]!, { ...scope.items[1]!, materialRevisionId: "changed-config" }] };
    expect(await readMaterialSignoffReadiness(projectId, scope)).toMatchObject({
      ready: false, approvedItems: [expect.objectContaining({ key: finish.key })],
      blockingItems: [expect.objectContaining({ key: board.key, status: "pending_designer_signoff" })]
    });
    await expect(act(designer, 4, { action: "submit_requirements", sourceDigest: "a".repeat(64), items: designerBatch() }))
      .rejects.toMatchObject({ code: "MATERIAL_SIGNOFF_STALE_SOURCE" });
  });

  it("fences the actual assigned Procurement task when a source is stale", async () => {
    scope.procurementTaskId = "assigned-task";
    scope.procurementTaskVersion = 1;
    await ProjectWorkflowTaskModel.collection.insertOne({ _id: "assigned-task", projectId, kind: "procurement",
      assigneeRole: "procurement", assigneeUserId: "replacement-buyer", version: 2, supersededAt: null });
    await expect(act(designer, 0, { action: "submit_requirements", items: designerBatch() }))
      .rejects.toMatchObject({ code: "MATERIAL_SIGNOFF_STALE_SOURCE" });
    expect(await MaterialSignoffEventModel.countDocuments()).toBe(0);
    await ProjectWorkflowTaskModel.collection.updateOne({ _id: "assigned-task" }, { $set: { assigneeUserId: procurement.id } });
    scope.procurementTaskVersion = 2;
    await act(designer, 0, { action: "submit_requirements", items: designerBatch() });
    expect((await ProjectWorkflowTaskModel.collection.findOne({ _id: "assigned-task" }))?.awardApprovalEpoch).toBe(1);
  });

  it("keeps private draft withdrawal out of the Procurement history", async () => {
    await act(designer, 0, { action: "save_draft", items: [{ key: finish.key, answers: { D01: false } }] });
    await act(designer, 1, { action: "withdraw", itemKey: finish.key, remarks: "Designer draft withdrawn." });
    await act(designer, 2, { action: "submit_requirements", items: [{ key: finish.key, answers: requirements }] });
    expect((await service.history(projectId, procurement, finish.key)).items.map(event => event.action)).toEqual(["submit_requirements"]);
    expect((await service.history(projectId, designer, finish.key)).items.map(event => event.action)).toEqual([
      "submit_requirements", "withdraw", "save_draft"
    ]);
  });
});
