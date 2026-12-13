import { describe, expect, it } from "vitest";
import { executionProjectDeadlineDate, operationalProjectDeadline, projectCommitment, verifiedProjectCommitment } from "../src/domain/project-deadlines.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createProjectService, deriveProjectRead } from "../src/services/project.service.js";
import { createAuditService } from "../src/services/audit.service.js";
import { demoSeedData } from "../src/seed/data.js";
import { withProjectInitiationDefault } from "./helpers/project-initiation-defaults.js";

const start = "2026-12-01T09:00:00.000Z", due = "2027-01-15T09:00:00.000Z";
const manual = (date: string) => ({ plannedEndAt: date, plannedEndProvenance: { source: "manual", date, recordedAt: start, recordedById: "designer-a" } });
const execution = { actualStartAt: start, executionTiming: { startedAt: start, calculatedDueAt: due, timezone: "Asia/Kolkata", duration: { status: "calculated", workdays: 40 } } };

describe("project deadline evidence", () => {
  it("never confirms legacy dates by value or creation-path resemblance", () => {
    expect(projectCommitment({})).toEqual({ status: "none", date: null, source: "none" });
    expect(projectCommitment({ plannedEndAt: null })).toEqual({ status: "none", date: null, source: "none" });
    expect(projectCommitment({ plannedEndAt: due })).toEqual({ status: "unverified", date: null, source: "unknown" });
    expect(operationalProjectDeadline({ plannedEndAt: "2027-03-01" })).toBeNull();
    expect(verifiedProjectCommitment({ ...manual(due), plannedEndAt: "2027-02-01" })).toBeNull();
    expect(verifiedProjectCommitment({ ...manual(due), plannedEndProvenance: { ...manual(due).plannedEndProvenance, recordedById: " " } })).toBeNull();
  });
  it("keeps the earliest proven obligation and accepts a saved baseline without a commitment", () => {
    expect(operationalProjectDeadline(execution)).toBe(due);
    expect(operationalProjectDeadline({ ...execution, ...manual("2027-01-05T09:00:00.000Z") })).toBe("2027-01-05T09:00:00.000Z");
    expect(operationalProjectDeadline({ ...execution, ...manual("2027-02-01T09:00:00.000Z") })).toBe(due);
    expect(operationalProjectDeadline({ ...execution, plannedEndAt: "2026-12-02" })).toBe(due);
  });
  it("rejects malformed or mismatched timing while preserving absolute timezone-alias obligations", () => {
    expect(executionProjectDeadlineDate({ ...execution, actualStartAt: null })).toBeNull();
    expect(executionProjectDeadlineDate({ ...execution, executionTiming: { ...execution.executionTiming, duration: { status: "calculated", workdays: "40" } } })).toBeNull();
    expect(executionProjectDeadlineDate({ ...execution, executionTiming: { ...execution.executionTiming, timezone: "US/Pacific" } })).toBe(due);
    expect(executionProjectDeadlineDate({ ...execution, executionTiming: { ...execution.executionTiming, calculatedDueAt: 0 } })).toBeNull();
  });
  it("round-trips null and raw legacy values in memory while public reads suppress unverified commitments", async () => {
    const seed = withProjectInitiationDefault(demoSeedData);
    seed.projects[0]!.plannedEndAt = null;
    const repository = createMemoryRepository(seed);
    const empty = await repository.findProjectById(seed.projects[0]!.id);
    expect(empty?.plannedEndAt).toBeNull();
    const raw = { ...seed.projects[0]!, id: "legacy-project", plannedEndAt: due };
    await repository.createProject(raw);
    expect((await repository.findProjectById(raw.id))?.plannedEndAt).toBe(due);
    expect(deriveProjectRead(raw, []).plannedEndAt).toBeNull();
  });
  it("records an explicit Designer commitment with exact date, actor and audit evidence", async () => {
    const seed = withProjectInitiationDefault(demoSeedData);
    const repository = createMemoryRepository(seed);
    const designer = seed.users.find(user => user.role === "designer")!;
    const manager = seed.users.find(user => user.role === "design_manager")!;
    const service = createProjectService(repository, createAuditService(repository, () => new Date(start)), () => new Date(start));
    const project = await service.create(designer, { name: "Manual commitment", clientName: "Synthetic client", clientEmail: "commitment@example.test", clientMobile: "9000000001", clientAddress: "Synthetic address", location: "Pune", managerId: manager.id, assignedDesignerIds: [designer.id], plannedStartAt: start, plannedEndAt: due });
    expect(project.plannedEndProvenance).toEqual({ source: "manual", date: due, recordedAt: start, recordedById: designer.id });
    expect(verifiedProjectCommitment(await repository.findProjectById(project.id))).toBe(due);
    const audits = await repository.listAuditEvents({ entityType: "project", entityId: project.id });
    expect(audits.find(event => event.action === "project_created")?.newValues).toMatchObject({ plannedEndAt: due, plannedEndProvenance: project.plannedEndProvenance });
  });
});
