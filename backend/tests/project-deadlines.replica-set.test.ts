import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ProjectModel } from "../src/models/Project.js";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { createMongoRepository } from "../src/repositories/mongo.js";
import { createAuditService } from "../src/services/audit.service.js";
import { resolveApprovalProject } from "../src/services/estimate-project-handoff.js";
import { mongoOperationalProjectDeadlineExpression, mongoVerifiedProjectCommitmentExpression, operationalProjectDeadline, verifiedProjectCommitment } from "../src/domain/project-deadlines.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";
import { insertProjectInitiationDefault } from "./helpers/project-initiation-defaults.js";
import { demoSeedData } from "../src/seed/data.js";

let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
const start = "2026-12-01T09:00:00.000Z", due = "2027-01-15T09:00:00.000Z";
const evidence = { source: "manual", date: due, recordedAt: start, recordedById: "designer-a" };
const timing = { startedAt: start, calculatedDueAt: due, timezone: "Asia/Kolkata", duration: { status: "calculated", workdays: 40 } };
beforeAll(async () => { replica = await startMongoReplicaSet("project-deadline-evidence"); }, 120000);
afterAll(async () => { await replica?.stop(); });
beforeEach(async () => { await replica.clear(); }, 30000);

describe("proven project deadlines in Mongo", () => {
  it("matches the pure resolver across absent, malformed, manual and execution values without writes", async () => {
    const cases = [
      {}, { plannedEndAt: null }, { plannedEndAt: due }, { plannedEndAt: due, plannedEndProvenance: evidence },
      { plannedEndAt: new Date(due), plannedEndProvenance: evidence },
      { plannedEndAt: "2027-01-16", plannedEndProvenance: evidence },
      { plannedEndAt: due, plannedEndProvenance: { ...evidence, recordedAt: "bad" } },
      { plannedEndAt: due, plannedEndProvenance: { ...evidence, recordedById: " " } },
      { plannedEndAt: [due], plannedEndProvenance: [evidence] },
      { plannedEndAt: "2026-02-31", plannedEndProvenance: { ...evidence, date: "2026-02-31" } },
      { actualStartAt: start, executionTiming: { ...timing, calculatedDueAt: "2026-02-31T09:00:00Z" } },
      { actualStartAt: "2026-12-01T14:30:00+05:30", executionTiming: { ...timing, calculatedDueAt: "2027-01-15T14:30:00+05:30" } },
      { actualStartAt: start, executionTiming: { ...timing, calculatedDueAt: "2027-01-15T09:00:00" } },
      { actualStartAt: start, executionTiming: { ...timing, calculatedDueAt: "2027-01-15T24:00:00Z" } },
      { plannedEndAt: 0, plannedEndProvenance: { ...evidence, date: 0 } },
      { actualStartAt: new Date(start), executionTiming: timing },
      { actualStartAt: start, executionTiming: { ...timing, timezone: "US/Pacific" } },
      { actualStartAt: start, executionTiming: { ...timing, duration: { status: "tentative", workdays: 25 } } },
      { actualStartAt: start, executionTiming: { ...timing, duration: { status: "calculated", workdays: "40" } } },
      { actualStartAt: start, executionTiming: { ...timing, duration: { status: "calculated", workdays: 2.5 } } },
      { actualStartAt: start, executionTiming: { ...timing, duration: { status: "calculated", workdays: Number.NaN } } },
      { actualStartAt: start, executionTiming: { ...timing, calculatedDueAt: "invalid" } },
      { actualStartAt: null, executionTiming: timing },
      { actualStartAt: start, executionTiming: timing, plannedEndAt: "2026-12-02" },
      { actualStartAt: start, executionTiming: timing, plannedEndAt: "2026-12-20T09:00:00.000Z", plannedEndProvenance: { ...evidence, date: "2026-12-20T09:00:00.000Z" } }
    ];
    await ProjectModel.collection.insertMany(cases.map((project, i) => ({ _id: `proof-${i}`, ...project, nested: project })) as any);
    const before = await ProjectModel.collection.find({}).toArray();
    const rows = await ProjectModel.aggregate([{ $project: { commitment: mongoVerifiedProjectCommitmentExpression(), deadline: mongoOperationalProjectDeadlineExpression(), nested: mongoOperationalProjectDeadlineExpression("$nested") } }]);
    for (const [index, source] of cases.entries()) {
      const result = rows.find(item => item._id === `proof-${index}`)!;
      expect(result.commitment?.toISOString() ?? null, `commitment ${index}`).toBe(verifiedProjectCommitment(source));
      expect(result.deadline?.toISOString() ?? null, `deadline ${index}`).toBe(operationalProjectDeadline(source));
      expect(result.nested?.toISOString() ?? null, `nested ${index}`).toBe(operationalProjectDeadline(source));
    }
    expect(await ProjectModel.collection.find({}).toArray()).toEqual(before);
  });
  it("round-trips null, manual evidence and raw legacy dates without changing Floor semantics", async () => {
    const repository = createMongoRepository();
    const template = { ...demoSeedData.projects[0]!, clientMobile: "9000000001" };
    for (const project of [{ ...template, id: "null", plannedEndAt: null }, { ...template, id: "manual", plannedEndAt: due, plannedEndProvenance: evidence as any }, { ...template, id: "legacy", plannedEndAt: due }]) {
      await repository.createProject(project);
      const result = await repository.findProjectById(project.id);
      expect(result?.plannedEndAt).toBe(project.plannedEndAt);
      expect(result?.plannedEndProvenance).toEqual(project.plannedEndProvenance);
    }
    await ProjectModel.collection.updateOne({ _id: "legacy" }, { $set: { plannedEndAt: "invalid-calendar-date" } } as any);
    const invalid = await repository.findProjectById("legacy");
    expect(invalid?.plannedEndAt).toBe("invalid-calendar-date");
    expect(verifiedProjectCommitment(invalid)).toBeNull();
    expect(ProjectModel.schema.path("plannedEndAt").isRequired).toBeFalsy();
  });
  it("creates an approval-linked project without a guessed deadline and audits absence", async () => {
    await insertProjectInitiationDefault();
    const repository = createMongoRepository();
    const audit = createAuditService(repository, () => new Date(start));
    const id = await mongoose.connection.transaction(session => resolveApprovalProject({ estimate: { projectId: null, ownerId: "sales-a" }, lead: { projectId: null, ownerId: "sales-a", projectName: "Approved project", clientName: "Synthetic client", clientEmail: "client@example.test", clientMobile: "9000000002", location: "Pune" }, clientId: null, occurredAt: new Date(start), session, actorId: "client-a", audit }));
    const project = await repository.findProjectById(id);
    expect(project?.plannedEndAt).toBeNull();
    expect(project?.plannedEndProvenance).toBeUndefined();
    const event = await AuditEventModel.findOne({ entityId: id, action: "project_created" }).lean();
    expect(event?.newValues).toMatchObject({ plannedEndAt: null, commitmentSource: "none" });
  });
});
