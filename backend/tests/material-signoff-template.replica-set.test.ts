import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { defaultMaterialSignoffTemplate } from "../src/domain/material-signoff-template.js";
import { AiEstimatorKnowledgeMainLineModel } from "../src/models/AiEstimatorKnowledgeMainLine.js";
import { AiEstimatorKnowledgeMaterialOptionModel } from "../src/models/AiEstimatorKnowledgeMaterialOption.js";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { MaterialSignoffTemplateModel } from "../src/models/MaterialSignoffTemplate.js";
import { UserModel } from "../src/models/User.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createAuditService } from "../src/services/audit.service.js";
import type { PublicUser } from "../src/services/auth.service.js";
import {
  listMaterialSignoffTemplates,
  publishMaterialSignoffTemplate,
  resolveMaterialSignoffTemplate,
  saveMaterialSignoffTemplate,
} from "../src/services/material-signoff-template.service.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

const admin: PublicUser = { id: "template-admin", role: "super_admin", name: "Template Admin", email: "template-admin@example.invalid" };
const procurement: PublicUser = { id: "template-procurement", role: "procurement", name: "Procurement", email: "template-procurement@example.invalid" };
const audit = createAuditService(createMemoryRepository());
const questions = (label = "Design is ready?") => defaultMaterialSignoffTemplate().questions.map(question =>
  question.id === "D01" ? { ...question, label } : question);
let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;

beforeAll(async () => {
  replica = await startMongoReplicaSet("material-signoff-templates");
  await MaterialSignoffTemplateModel.syncIndexes();
  // Pre-create the audit collection before the mutation's transaction.
  await AuditEventModel.syncIndexes();
}, 120_000);
beforeEach(async () => {
  await replica.clear();
  await UserModel.collection.insertMany([admin, procurement].map(actor => ({
    _id: actor.id, active: true, role: actor.role, deletedAt: null,
  })));
});
afterAll(async () => await replica?.stop());

describe("material signoff template persistence", { timeout: 30_000 }, () => {
  it("pins history, publishes only the latest draft, audits once and checks actor authorization", async () => {
    const base = await resolveMaterialSignoffTemplate({});
    expect(base.id).toBe("material-signoff-default-v1");
    const input = { scope: {}, expectedVersion: base.version, idempotencyKey: "template-draft-global", questions: questions() };
    await expect(saveMaterialSignoffTemplate(procurement, input, audit)).rejects.toMatchObject({ status: 403 });
    const [draft, replay] = await Promise.all([
      saveMaterialSignoffTemplate(admin, input, audit),
      saveMaterialSignoffTemplate(admin, input, audit),
    ]);
    expect(draft).toEqual(replay);
    expect(await resolveMaterialSignoffTemplate({})).toEqual(base);
    await expect(saveMaterialSignoffTemplate(admin, { ...input, questions: questions("Conflicting replay") }, audit))
      .rejects.toMatchObject({ status: 409 });
    const publish = { id: draft.id, expectedVersion: draft.version, idempotencyKey: "publish-global-draft" };
    const published = await publishMaterialSignoffTemplate(admin, publish, audit);
    await expect(publishMaterialSignoffTemplate(admin, publish, audit)).resolves.toEqual(published);
    expect((await resolveMaterialSignoffTemplate({})).id).toBe(published.id);
    const secondDraft = await saveMaterialSignoffTemplate(admin, {
      ...input, expectedVersion: published.version, idempotencyKey: "template-draft-global2", questions: questions("Updated label?"),
    }, audit);
    expect((await resolveMaterialSignoffTemplate({})).id).toBe(published.id);
    await expect(publishMaterialSignoffTemplate(admin, { ...publish, idempotencyKey: "publish-obsolete-draft" }, audit))
      .rejects.toMatchObject({ status: 409 });
    const second = await publishMaterialSignoffTemplate(admin, {
      id: secondDraft.id, expectedVersion: secondDraft.version, idempotencyKey: "publish-revised-draft",
    }, audit);
    expect((await resolveMaterialSignoffTemplate({})).id).toBe(second.id);
    expect((await MaterialSignoffTemplateModel.findById(published.id).lean())?.questions[0].label).toBe("Design is ready?");
    expect((await listMaterialSignoffTemplates(admin)).map(row => row.id)).toEqual(expect.arrayContaining([base.id, secondDraft.id, second.id]));
    expect(await AuditEventModel.countDocuments({ action: "material_signoff.template_published" })).toBe(2);
    expect(await AuditEventModel.countDocuments({ action: "material_signoff.template_draft_saved" })).toBe(2);
  });

  it("selects a matching Main Line template ahead of a material-type template", async () => {
    await AiEstimatorKnowledgeMainLineModel.collection.insertOne({ _id: "scope-main", name: "Test Main Line", status: "active", basketId: "scope-basket" });
    await AiEstimatorKnowledgeMaterialOptionModel.collection.insertOne({ _id: "scope-type", name: "Test Material", kind: "material_type" });
    const matching = ({ mainLineId: "scope-main", materialTypeId: "scope-type" });
    for (const [index, scope] of [{ materialTypeId: "scope-type" }, { mainLineId: "scope-main" }].entries()) {
      const draft = await saveMaterialSignoffTemplate(admin, { scope, expectedVersion: null,
        questions: questions(`Scope ${index}`), idempotencyKey: `draft-category-${index}` }, audit);
      await publishMaterialSignoffTemplate(admin, { id: draft.id, expectedVersion: draft.version,
        idempotencyKey: `publish-category-${index}` }, audit);
    }
    expect((await resolveMaterialSignoffTemplate(matching)).scope).toEqual({ mainLineId: "scope-main" });
    expect((await resolveMaterialSignoffTemplate({ materialTypeId: "scope-type" })).scope).toEqual({ materialTypeId: "scope-type" });
    await expect(saveMaterialSignoffTemplate(admin, { scope: { materialTypeId: "unknown" }, expectedVersion: null,
      questions: questions(), idempotencyKey: "draft-unknown-type" }, audit)).rejects.toMatchObject({ status: 400 });
  });
});
