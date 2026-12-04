import express from "express";
import request from "supertest";
import { errorHandler } from "../src/middleware/errors.js";
import { createAiEstimatorKnowledgeAdminRouter, type AiEstimatorKnowledgeAdminRouterServices } from "../src/routes/ai-estimator-knowledge-admin.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { AiEstimatorKnowledgeBasketModel } from "../src/models/AiEstimatorKnowledgeBasket.js";
import { MaterialWorkbookImportModel } from "../src/models/MaterialWorkbookImport.js";
import { UserModel } from "../src/models/User.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createAiEstimatorKnowledgeItemService } from "../src/services/ai-estimator-knowledge-item.service.js";
import { createAuditService } from "../src/services/audit.service.js";
import type { AuthService, PublicUser } from "../src/services/auth.service.js";
import {
  createMaterialConfigurationWorkbookService,
  materialWorkbookCommandSchema
} from "../src/services/material-configuration-workbook.service.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

const admin: PublicUser = { id: "workbook-admin", name: "Admin", email: "admin@example.test", role: "super_admin" };
const buyer: PublicUser = { id: "workbook-procurement", name: "Procurement", email: "buyer@example.test", role: "procurement" };
const basketId = "workbook-basket";
let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;

beforeAll(async () => {
  replica = await startMongoReplicaSet("material-workbook");
  await MaterialWorkbookImportModel.init();
}, 120_000);
beforeEach(async () => {
  await replica.clear();
  for (const actor of [admin, buyer]) {
    await UserModel.create({ _id: actor.id, name: actor.name, email: actor.email,
      emailNormalized: actor.email, passwordHash: "integration-unused", role: actor.role, active: true,
      accountKind: "standard", version: 1, sessionVersion: 1, managerId: null, authorizedClientIds: [] });
  }
  await AiEstimatorKnowledgeBasketModel.create({ _id: basketId, name: "Workbook test", nameNormalized: "workbook test",
    displayOrder: 1, status: "active", version: 1, createdById: admin.id, updatedById: admin.id });
});
afterAll(async () => { await replica?.stop(); });

async function fixture() {
  const item = createAiEstimatorKnowledgeItemService({ audit: createAuditService(createMemoryRepository()) });
  const workbook = createMaterialConfigurationWorkbookService(item, "workbook-fixture-signing-key");
  const line = await item.createMainLine(admin, basketId, { name: "Approved work" });
  const otherLine = await item.createMainLine(admin, basketId, { name: "Another line" });
  const brand = await item.createMaterialOption(admin, { kind: "brand", name: "Test brand" });
  const type = await item.createMaterialOption(admin, { kind: "material_type", name: "Test type" });
  const value = {
    description: "Saved variant", brandId: brand.id, materialTypeId: type.id, packSize: "20 kg sack",
    minimumOrderQuantity: 1, pricePaise: 25250, verificationAfterDelivery: true
  };
  const saved = await item.updateMaterialConfiguration(admin, line.mainLineId, line.draftRevisionId!, {
    expectedVersion: line.version, category: "material", itemChange: { operation: "add", id: "existing-row", value }
  });
  return { item, workbook, line: saved, otherLine, value };
}

describe("Material workbook transactional import", { timeout: 30_000 }, () => {
  it("keeps new direct routes behind workspace isolation and operation-specific permissions", async () => {
    const { item, workbook, line, value } = await fixture();
    function appFor(actor: PublicUser, materialEngineEnabled: boolean) {
      const app = express();
      app.use(express.json());
      const auth = { authenticate: async () => actor } as unknown as AuthService;
      app.use(createAiEstimatorKnowledgeAdminRouter(auth, {
        item, materialEngineEnabled, materialWorkbook: workbook
      } as AiEstimatorKnowledgeAdminRouterServices));
      app.use(errorHandler);
      return app;
    }
    const root = "/procurement/material-configuration";
    const path = `${root}/main-lines/${line.mainLineId}/workbook`;
    await request(appFor(admin, true)).get(path).expect(401);
    await request(appFor(buyer, true)).get(path).set("Authorization", "Bearer test").expect(403);
    await request(appFor(admin, false)).get(path).set("Authorization", "Bearer test").expect(503);
    const enabled = await request(appFor(admin, true)).get(path).set("Authorization", "Bearer test").expect(200);
    expect(enabled.body.data.items[0]).toMatchObject({ id: "existing-row" });
    expect(enabled.body.data.items[0]).not.toHaveProperty("pricePaise");
    const specifications = `${root}/material-types/${value.materialTypeId}/specifications`;
    const read = await request(appFor(buyer, true)).get(specifications).set("Authorization", "Bearer test").expect(200);
    expect(read.body.data).toEqual({ items: [] });
    await request(appFor(buyer, true)).post(specifications).set("Authorization", "Bearer test")
      .send({ action: "save_draft", expectedVersion: 0, fields: [] }).expect(403);
  });

  it("previews and applies atomically, preserves protected prices, and replays after a lost response", async () => {
    const { item, workbook, line, otherLine, value: { pricePaise, ...value } } = await fixture();
    const source = await workbook.export(admin, line.mainLineId);
    expect(source.items[0]).not.toHaveProperty("pricePaise");
    const command = materialWorkbookCommandSchema.parse({ revisionId: source.revisionId, expectedVersion: source.expectedVersion,
      rows: [
        { row: 6, operation: "update", id: "existing-row", values: { description: "Edited variant", verificationAfterDelivery: null } },
        { row: 7, operation: "add", values: { ...value, description: "New variant", minimumOrderQuantity: 3 } }
      ] });
    const preview = await workbook.preview(admin, line.mainLineId, command);
    expect(preview.issues).toEqual([]);
    expect(preview.previewToken).toBeTruthy();
    expect(await item.getItem(admin, line.mainLineId)).toEqual(line);
    expect(await workbook.history(admin, line.mainLineId)).toEqual({ items: [] });
    const apply = { ...command, previewToken: preview.previewToken!, idempotencyKey: "import-action" };
    await expect(workbook.apply(buyer, line.mainLineId, apply)).rejects.toMatchObject({ status: 403 });
    await expect(workbook.apply(admin, otherLine.mainLineId, apply)).rejects.toMatchObject({ code: "MATERIAL_WORKBOOK_PREVIEW_REQUIRED" });
    const results = await Promise.all([workbook.apply(admin, line.mainLineId, apply), workbook.apply(admin, line.mainLineId, apply)]);
    expect(results).toEqual([{ appliedCount: 2 }, { appliedCount: 2 }]);
    const saved = (await item.getItem(admin, line.mainLineId)).draftRevision?.materialItems ?? [];
    expect(saved).toHaveLength(2);
    expect(saved[0]).toMatchObject({ id: "existing-row", description: "Edited variant", pricePaise });
    expect(saved[0]).not.toHaveProperty("verificationAfterDelivery");
    expect(saved[1]).toMatchObject({ description: "New variant", minimumOrderQuantity: 3 });
    expect(await workbook.history(admin, line.mainLineId)).toMatchObject({ items: [{ appliedCount: 2 }] });
    await expect(workbook.apply(admin, line.mainLineId, { ...apply, rows: [command.rows[0]!] }))
      .rejects.toMatchObject({ code: "MATERIAL_WORKBOOK_RETRY_MISMATCH" });
  });

  it("rejects a stale preview after a separate save and rejects a malformed row before writes", async () => {
    const { item, workbook, line, value: { pricePaise: _price, ...value } } = await fixture();
    const metadata = { revisionId: line.draftRevisionId!, expectedVersion: line.version };
    const bad = materialWorkbookCommandSchema.parse({ ...metadata, rows: [
      { row: 6, operation: "add", values: { ...value } },
      { row: 7, operation: "add", values: { ...value, minimumOrderQuantity: -1 } }
    ] });
    expect(await workbook.preview(admin, line.mainLineId, bad)).toMatchObject({
      issues: [{ row: 7, column: "minimumOrderQuantity" }], previewToken: null
    });
    const good = { ...bad, rows: [bad.rows[0]!] };
    const reviewed = await workbook.preview(admin, line.mainLineId, good);
    expect(reviewed.previewToken).toBeTruthy();
    await item.updateMaterialConfiguration(admin, line.mainLineId, metadata.revisionId, {
      expectedVersion: metadata.expectedVersion, category: "material",
      itemChange: { operation: "update", id: "existing-row", value: { ...value, description: "Newer saved value" } }
    });
    await expect(workbook.apply(admin, line.mainLineId, { ...good, previewToken: reviewed.previewToken!, idempotencyKey: "stale-action" }))
      .rejects.toMatchObject({ code: "MATERIAL_WORKBOOK_STALE" });
    expect(await workbook.history(admin, line.mainLineId)).toEqual({ items: [] });
    const final = await item.getItem(admin, line.mainLineId);
    expect(final.draftRevision?.materialItems).toMatchObject([{ id: "existing-row", description: "Newer saved value" }]);
  });
});
