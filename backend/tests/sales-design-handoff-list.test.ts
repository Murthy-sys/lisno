import { describe, expect, it } from "vitest";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createAuditService } from "../src/services/audit.service.js";
import { createSalesDesignHandoffService } from "../src/services/sales-design-handoff.service.js";
import { openApiDocument } from "../src/openapi.js";

import { listFixture, verifyList } from "./helpers/sales-design-handoff-list.js";

describe("Sales handoff task list", () => {
  it("filters before pagination and preserves detail context and authoritative status", async () => {
    const { seed, actor, other } = listFixture();
    const repository = createMemoryRepository(seed);
    await verifyList(repository, actor);
    expect((await repository.pageSalesDesignHandoffs(other.id, { limit: 100, offset: 0 })).items.map(row => row.estimateId)).toEqual(["08-other"]);
  });
  it("preserves the memory detail path's legacy owner fallback", async () => {
    const { seed, actor } = listFixture();
    delete seed.estimateSummaries![0]!.ownerId;
    await verifyList(createMemoryRepository(seed), actor);
  });
  it("requires an active Sales identity", async () => {
    const { seed, actor } = listFixture();
    actor.active = false;
    const repository = createMemoryRepository(seed);
    const service = createSalesDesignHandoffService(repository, createAuditService(repository), () => new Date());
    await expect(service.list(actor, { limit: 25, offset: 0 })).rejects.toMatchObject({ status: 401 });
    await expect(service.list(seed.users.find(user => user.role === "super_admin")!, { limit: 25, offset: 0 })).rejects.toMatchObject({ status: 404 });
  });
  it("documents summary-only response and pagination defaults", () => {
    const operation = (openApiDocument.paths as any)["/sales-design-handoffs"].get;
    expect(operation.parameters).toContainEqual(expect.objectContaining({ name: "limit", schema: expect.objectContaining({ default: 25 }) }));
    expect(operation.responses["2XX"].content["application/json"].schema.properties.data.$ref).toBe("#/components/schemas/SalesDesignHandoffTaskPage");
  });
});
