import { afterAll, beforeAll, expect, it } from "vitest";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";
import { listFixture, verifyList } from "./helpers/sales-design-handoff-list.js";
import { createMongoRepository } from "../src/repositories/mongo.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { LeadModel } from "../src/models/Lead.js";
import { ProjectModel } from "../src/models/Project.js";
import { UserModel } from "../src/models/User.js";
import { DesignWorkflowStateModel } from "../src/models/DesignWorkflowState.js";
let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
beforeAll(async () => { replica = await startMongoReplicaSet("sales-handoff-list"); });
afterAll(async () => { await replica?.stop(); });
it("matches memory scope, summary status, pagination and detail identity in Mongo", async () => {
  const { seed, actor, other } = listFixture();
  const rows = (items: Array<{ id: string }>) => items.map(({ id, ...row }) => ({ _id: id, ...row }));
  await Promise.all([
    UserModel.collection.insertMany(rows(seed.users) as any),
    LeadModel.collection.insertMany(rows(seed.leads) as any),
    ProjectModel.collection.insertMany(rows(seed.projects) as any),
    EstimateModel.collection.insertMany(rows(seed.estimateSummaries!).map(row => ({ ...row, createdAt: new Date("2026-12-01T00:00:00.000Z") })) as any),
    DesignWorkflowStateModel.collection.insertMany(seed.designWorkflowStates!.map(row => ({ _id: row.projectId, ...row })) as any)
  ]);
  const repository = createMongoRepository();
  await verifyList(repository, actor);
  expect((await repository.pageSalesDesignHandoffs(other.id, { limit: 100, offset: 0 })).items.map(row => row.estimateId)).toEqual(["08-other"]);
});
