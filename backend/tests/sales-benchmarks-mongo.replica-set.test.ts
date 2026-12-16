import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { ProjectFinanceBucketModel } from "../src/models/ProjectFinanceBucket.js";
import { createMongoRepository } from "../src/repositories/mongo.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
beforeAll(async () => { replica = await startMongoReplicaSet(); }, 120_000);
beforeEach(async () => { await replica.clear(); });
afterAll(async () => replica.stop(), 60_000);

// Written raw: this read only selects a stored total, so the buckets need no more than the fields it reads.
const bucket = (projectId: string, approvedContractTotalPaise: number, effectiveTotalPaise?: number) => ({
  _id: `finance-bucket-${projectId}`, projectId, approvedContractTotalPaise,
  effectiveBaseline: effectiveTotalPaise === undefined ? null : { revisionId: `revision-${projectId}`, phase: "post", approvedContractTotalPaise: effectiveTotalPaise }
});

describe("Mongo approved contract totals for benchmarks", () => {
  it("returns each project's current approved total in paise and nothing for a project without a bucket", async () => {
    await ProjectFinanceBucketModel.collection.insertMany([
      bucket("project-original", 250_000_000),
      // A final approved revision supersedes the original approval for current reporting.
      bucket("project-revised", 180_000_000, 210_000_000),
      bucket("project-not-asked", 999_000_000)
    ] as never[]);
    const repository = createMongoRepository();
    const totals = await repository.listApprovedContractTotalPaiseByProject(["project-original", "project-revised", "project-revised", "project-without-bucket"]);
    expect(totals).toEqual(new Map([["project-original", 250_000_000], ["project-revised", 210_000_000]]));
    expect(await repository.listApprovedContractTotalPaiseByProject([])).toEqual(new Map());
  });
});
