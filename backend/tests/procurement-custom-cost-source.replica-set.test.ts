import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { MAX_FINANCE_AMOUNT_PAISE } from "../src/domain/project-finance.js";
import { EstimateCustomCostDecisionModel } from "../src/models/EstimateCustomCostDecision.js";
import { resolveApprovedProcurementCustomCosts } from "../src/services/procurement-custom-cost-source.service.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

const estimateId = "approved-estimate";
const fingerprint = "a".repeat(64);
const at = new Date("2026-12-04T00:00:00.000Z");
let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;

beforeAll(async () => { replica = await startMongoReplicaSet("procurement-custom-cost-source"); }, 120_000);
beforeEach(async () => { await replica.clear(); });
afterAll(async () => { await replica?.stop(); });

function decision(_id: string, lineId: string, costs: unknown) {
  return { _id, estimateId, lineId, roomId: "room-1", mainLineId: "main-line-1",
    action: "approved" as const, sourceFingerprint: fingerprint, costs, designerId: "designer-1", designerName: "Fixture Designer",
    assignmentVersion: 1, lineVersion: 1, idempotencyKey: _id, payloadDigest: "b".repeat(64), occurredAt: at };
}

function line(key: string, decisionId: string) {
  return { key, roomId: "room-1", mainLineId: "main-line-1", customizationType: "custom" as const,
    customCostApproval: { decisionId, sourceFingerprint: fingerprint } };
}

it("uses the frozen decisions for two independent Custom lines, even when the same line has a newer approval", async () => {
  const unit = { kind: "unit", baseCostPaise: 120_000 };
  const components = { kind: "components", components: [
    { componentId: "component-1", laborCostPaise: 13_000, materialCostPaise: 24_000 },
    { componentId: "component-2", laborCostPaise: 9_000, materialCostPaise: 41_000 }
  ] };
  await EstimateCustomCostDecisionModel.create([
    decision("pinned-unit", "unit-line", unit),
    { ...decision("later-unit", "unit-line", { kind: "unit", baseCostPaise: 300_000 }), occurredAt: new Date(at.getTime() + 1000) },
    decision("pinned-components", "component-line", components)
  ]);
  const result = await mongoose.connection.transaction(session => resolveApprovedProcurementCustomCosts({
    estimateId, allLineItems: [line("unit-line", "pinned-unit"), line("component-line", "pinned-components")]
  }, session));
  expect([...result]).toEqual([["unit-line", unit], ["component-line", components]]);
});

it("rejects invalid or nonmatching approval evidence without using an alternate decision", async () => {
  const unit = { kind: "unit", baseCostPaise: 120_000 };
  await EstimateCustomCostDecisionModel.create([
    decision("alternate-approval", "missing", unit),
    { ...decision("foreign-estimate", "foreign-estimate", unit), estimateId: "different-estimate" },
    decision("foreign-line", "different-line", unit),
    { ...decision("foreign-room", "foreign-room", unit), roomId: "different-room" },
    { ...decision("foreign-main-line", "foreign-main-line", unit), mainLineId: "different-main-line" },
    { ...decision("wrong-fingerprint", "wrong-fingerprint", unit), sourceFingerprint: "c".repeat(64) },
    { ...decision("draft", "draft", unit), action: "draft_saved" },
    decision("invalid-unit", "invalid-unit", { kind: "unit", baseCostPaise: MAX_FINANCE_AMOUNT_PAISE + 1 }),
    decision("incomplete-components", "incomplete-components", { kind: "components",
      components: [{ componentId: "component-1", laborCostPaise: 0, materialCostPaise: 24_000 }] }),
    decision("standard", "standard", unit)
  ]);
  const result = await mongoose.connection.transaction(session => resolveApprovedProcurementCustomCosts({
    estimateId,
    allLineItems: [
      line("missing", "not-found"), line("foreign-estimate", "foreign-estimate"), line("foreign-line", "foreign-line"),
      line("foreign-room", "foreign-room"), line("foreign-main-line", "foreign-main-line"),
      line("wrong-fingerprint", "wrong-fingerprint"), line("draft", "draft"), line("invalid-unit", "invalid-unit"),
      line("incomplete-components", "incomplete-components"), { ...line("standard", "standard"), customizationType: undefined }
    ]
  }, session));
  expect(result.size).toBe(0);
});
