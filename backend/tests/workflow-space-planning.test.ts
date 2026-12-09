import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { CALENDAR_DAY_MS as DAY } from "../src/domain/design-workflow-state.js";
import { DESIGN_STAGE_ALLOCATION_POLICY } from "../src/domain/design-workflow-timing.js";
import { workflowSpacePlanningSource } from "../src/domain/workflow-space-planning.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createDesignWorkflowStateService, type WorkflowActionInput } from "../src/services/design-workflow-state.service.js";
import { createProjectService } from "../src/services/project.service.js";
import { createAuditService } from "../src/services/audit.service.js";
import { spacePlanningFixture, SPACE_NOW } from "./fixtures/space-planning.js";

function setup(change?: (fixture: ReturnType<typeof spacePlanningFixture>) => void) {
  const fixture = spacePlanningFixture(); change?.(fixture);
  const repository = createMemoryRepository(fixture.seed), audit = createAuditService(repository), clock = () => new Date(SPACE_NOW);
  const service = createDesignWorkflowStateService(repository, audit, clock);
  const projects = createProjectService(repository, audit, clock);
  const input: WorkflowActionInput = { action: "space_planning_complete", stageId: fixture.stageId, expectedVersion: 0, idempotencyKey: "space-confirm-1", note: "", data: { estimateId: "space-estimate", designPlanVersion: 2, reviewRoundId: "space-round" } };
  const view = async (role = "client") => (await projects.designWorkflow(fixture.users[role]!, fixture.project.id)).projectStages!.find(stage => stage.id === fixture.stageId)!;
  return { ...fixture, repository, audit, service, input, view, act: (role = "designer", value = input) => service.act(fixture.users[role]!, fixture.project.id, value, null) };
}

function assignedPreReview(fixture: ReturnType<typeof spacePlanningFixture>) {
  Object.assign(fixture.source, {
    designPlanStatus: "assigned", designPlanVersion: 0,
    commercialApprovedAt: SPACE_NOW,
    approvedAt: null, approvedById: null, approvalSource: null, frozenAt: null,
    rounds: [], drawings: [], openFeedback: 0
  });
  fixture.seed.estimateSummaries![0]!.designPlanStatus = "assigned";
  fixture.seed.estimateSummaries![0]!.designPlanVersion = 0;
}

function acceptDesignWorkdays(fixture: ReturnType<typeof spacePlanningFixture>, workdays: number,
  status: "calculated" | "tentative" = "calculated", timezone = "Asia/Kolkata") {
  const { seed, project, users, state } = fixture;
  project.primaryDesignerId = users.designer!.id;
  state.stages.site_measurement!.timingBasis = "sequential";
  state.stages.client_kickoff!.timingBasis = "sequential";
  seed.designerAssignmentEvidence = [{
    projectId: project.id, pendingRequests: [],
    acceptedRequest: { id: "accepted-design-workdays", designerId: users.designer!.id, acceptedAt: SPACE_NOW },
    designTiming: { duration: { workdays, status }, timezone }
  }];
}

describe("Design Workdays stage allocation", () => {
  it.each([[20, "calculated"], [21, "tentative"]] as const)("projects the five allowances for %s %s Design Workdays", async (workdays, status) => {
    const { repository, project, users } = setup(fixture => {
      assignedPreReview(fixture);
      delete fixture.state.stages.existing_furniture_dimensions;
      acceptDesignWorkdays(fixture, workdays, status);
      const { state, project, users } = fixture;
      for (const [type, action, actor] of [
        ["client_kickoff", "client_kickoff_complete", users.client!],
        ["site_measurement", "measurement_complete", users.designer!]
      ] as const) {
        state.history.push({ id: action, action, stageId: project.designWorkflowStages!.find(stage => stage.type === type)!.id,
          actorId: actor.id, actorName: actor.name, actorRole: actor.role, at: SPACE_NOW, onBehalfOfClient: false,
          requestHash: action, idempotencyKey: action, note: "", proof: null,
          data: { timingBasis: "sequential", timingPolicy: DESIGN_STAGE_ALLOCATION_POLICY } });
      }
    });
    const projects = createProjectService(repository, createAuditService(repository), () => new Date(SPACE_NOW));
    const measurement = Math.round(workdays * DAY * 0.15);
    const expected = [3 * DAY, 2 * DAY, 2 * DAY, measurement, workdays * DAY - 7 * DAY - measurement];
    for (const user of [users.client!, users.designer!]) {
      const view = await projects.designWorkflow(user, project.id);
      const timedStages = view.projectStages!.filter(stage => stage.type !== "existing_furniture_dimensions");
      expect(timedStages.map(stage => stage.operational?.timing.slaAllowanceMs)).toEqual(expected);
      const upload = timedStages.at(-1)!.operational!;
      expect(upload).toMatchObject({ status: "in_progress", blockingReasons: [] });
      expect(upload.spacePlanning?.completionBlockingReasons).toContain("Declare existing-furniture applicability and obtain Client acceptance.");
      const uploadTiming = upload.timing;
      expect(uploadTiming).toMatchObject({ state: "running", startsAt: SPACE_NOW, remainingMs: expected.at(-1) });
      expect(Boolean(uploadTiming.tentative)).toBe(status === "tentative");
      expect(timedStages.find(stage => stage.type === "site_measurement")?.operational?.timing.state).toBe("completed");
      if (user.role === "client") expect(view.designerHandoff.designCountdown).toBeUndefined();
    }
  });

  it.each([
    [8, "Asia/Kolkata", "leaves no time"],
    [20, "Unknown/Timezone", "time zone"]
  ] as const)("shows the unavailable upload allowance for %s workdays in %s", async (workdays, timezone, reason) => {
    const { view } = setup(fixture => {
      assignedPreReview(fixture);
      acceptDesignWorkdays(fixture, workdays, "calculated", timezone);
    });
    expect((await view("designer")).operational?.timing).toMatchObject({
      state: "not_applicable", slaAllowanceMs: null, remainingMs: null, unavailableReason: expect.stringContaining(reason)
    });
  });

  it("recognizes legacy key confirmations that have no separate completion stamp", async () => {
    const { view, repository, project, users } = setup(fixture => {
      assignedPreReview(fixture);
      acceptDesignWorkdays(fixture, 20);
      delete fixture.state.stages.key_collection!.completedAt;
    });
    const projects = createProjectService(repository, createAuditService(repository), () => new Date(SPACE_NOW));
    const workflow = await projects.designWorkflow(users.designer!, project.id);
    const keyStage = workflow.projectStages!.find(stage => stage.type === "key_collection")!;
    expect(keyStage.operational).toMatchObject({ status: "completed", timing: { state: "completed", endsAt: SPACE_NOW } });
    expect((await view("designer")).operational).toMatchObject({ status: "in_progress", blockingReasons: [], timing: {
      state: "running", startsAt: SPACE_NOW, remainingMs: 10 * DAY
    } });
  });

  it("waits for measurement before starting an otherwise available upload timer", async () => {
    const { view } = setup(fixture => {
      assignedPreReview(fixture);
      acceptDesignWorkdays(fixture, 20);
      delete fixture.state.stages.site_measurement!.completedAt;
    });
    expect((await view("designer")).operational?.timing).toMatchObject({
      state: "waiting", startsAt: null, remainingMs: null, slaAllowanceMs: 10 * DAY
    });
  });
});

describe("space planning source integrity", () => {
  it("classifies an assigned version-zero plan as awaiting upload and review", () => {
    const fixture = spacePlanningFixture(); assignedPreReview(fixture);
    expect(workflowSpacePlanningSource(fixture.source)).toMatchObject({
      designPlanVersion: 0, reviewRoundId: null, readyForCompletion: false,
      entryBlockingReasons: [],
      blockingReasons: [expect.stringMatching(/Submit the current Design plan for Client review/)]
    });
  });
  it("keeps draft extracted drawings uploadable before the first review round", () => {
    const fixture = spacePlanningFixture(); assignedPreReview(fixture);
    fixture.source.designPlanStatus = "in_progress";
    fixture.source.drawings = [{ id: "draft-drawing", revisions: [{ id: "draft-revision", revisionNumber: 1, reviewStatus: "draft", reviewerId: null, reviewedAt: null }] }];
    expect(workflowSpacePlanningSource(fixture.source)).toMatchObject({
      totalImages: 1, readyForCompletion: false, entryBlockingReasons: []
    });
  });
  it("accepts pre-approval reviewed drawings and feedback retained at assignment", () => {
    const fixture = spacePlanningFixture(); assignedPreReview(fixture);
    fixture.source.drawings = structuredClone(spacePlanningFixture().source.drawings);
    fixture.source.openFeedback = 1;
    expect(workflowSpacePlanningSource(fixture.source)).toMatchObject({
      totalImages: 2, approvedImages: 0, readyForCompletion: false, entryBlockingReasons: [],
      blockingReasons: [expect.stringMatching(/Submit the current Design plan/), expect.stringMatching(/open plan feedback/)]
    });
  });
  it("rejects a version-zero review recorded after commercial approval", () => {
    const fixture = spacePlanningFixture(); assignedPreReview(fixture);
    fixture.source.drawings = structuredClone(spacePlanningFixture().source.drawings);
    fixture.source.drawings[0]!.revisions[0]!.reviewedAt = new Date(Date.parse(SPACE_NOW) + 1_000).toISOString();
    expect(workflowSpacePlanningSource(fixture.source)).toMatchObject({
      readyForCompletion: false, entryBlockingReasons: [expect.stringMatching(/inconsistent/)]
    });
  });
  it.each(["orphaned-round", "approval", "invalid-reviewed-image", "invalid-feedback"])("fails closed for version-zero %s", cause => {
    const fixture = spacePlanningFixture(); assignedPreReview(fixture);
    if (cause === "orphaned-round") fixture.source.rounds = [{ ...spacePlanningFixture().source.rounds[0]! }];
    if (cause === "approval") fixture.source.approvedAt = SPACE_NOW;
    if (cause === "invalid-reviewed-image") fixture.source.drawings = [{ id: "drawing", revisions: [{ id: "revision", revisionNumber: 1, reviewStatus: "approved", reviewerId: null, reviewedAt: SPACE_NOW }] }];
    if (cause === "invalid-feedback") fixture.source.openFeedback = -1;
    expect(workflowSpacePlanningSource(fixture.source)).toMatchObject({ readyForCompletion: false, entryBlockingReasons: [expect.stringMatching(/inconsistent/)] });
  });
  it("marks missing assignment as a stage-entry requirement", () => {
    const fixture = spacePlanningFixture(); assignedPreReview(fixture);
    fixture.source.designPlanStatus = "pending_assignment";
    fixture.source.drawings = structuredClone(spacePlanningFixture().source.drawings);
    expect(workflowSpacePlanningSource(fixture.source)).toMatchObject({
      readyForCompletion: false,
      entryBlockingReasons: ["Assign a Designer to the Design plan before uploading."]
    });
  });
  it("separates pending Client review from malformed submitted evidence", () => {
    const { source } = spacePlanningFixture();
    source.designPlanStatus = "ready_for_client";
    source.approvedAt = source.approvedById = source.approvalSource = source.frozenAt = null;
    source.rounds[0]!.status = "pending";
    source.rounds[0]!.decision = source.rounds[0]!.decisionSource = source.rounds[0]!.decidedById = source.rounds[0]!.decidedByRole = source.rounds[0]!.decidedAt = null;
    source.drawings[0]!.revisions[0]!.reviewStatus = "submitted";
    source.drawings[0]!.revisions[0]!.reviewerId = source.drawings[0]!.revisions[0]!.reviewedAt = null;
    expect(workflowSpacePlanningSource(source)).toMatchObject({ readyForCompletion: false, entryBlockingReasons: [] });
    source.rounds[0]!.submittedRevisionIds = ["revision-a", "revision-a"];
    expect(workflowSpacePlanningSource(source)).toMatchObject({ readyForCompletion: false, entryBlockingReasons: [expect.stringMatching(/inconsistent/)] });
  });
  it("requires the exact current revision set, while allowing prior approved revisions in a new round", () => {
    const { source } = spacePlanningFixture();
    source.drawings[0]!.revisions.push({ ...source.drawings[0]!.revisions[0]!, id: "old-revision", revisionNumber: 1, reviewStatus: "changes_requested" });
    expect(workflowSpacePlanningSource(source)).toMatchObject({ totalImages: 2, approvedImages: 2, readyForCompletion: true, reviewRoundId: "space-round" });
  });
  it.each(["empty", "missing-revision", "pending-image", "returned-image", "missing-reviewer", "missing-reviewed-at", "round-missing", "round-duplicate", "foreign-round", "future-round", "wrong-set", "duplicate-set", "not-approved", "missing-frozen", "wrong-actor", "wrong-time", "wrong-role", "feedback", "invalid-version", "duplicate-revision"])("fails closed for %s", cause => {
    const { source } = spacePlanningFixture(); const round = source.rounds[0]!; const revision = source.drawings[0]!.revisions[0]!;
    if (cause === "empty") source.drawings = [];
    if (cause === "missing-revision") source.drawings[0]!.revisions = [];
    if (cause === "pending-image") revision.reviewStatus = "submitted";
    if (cause === "returned-image") revision.reviewStatus = "changes_requested";
    if (cause === "missing-reviewer") revision.reviewerId = null;
    if (cause === "missing-reviewed-at") revision.reviewedAt = null;
    if (cause === "round-missing") source.rounds = [];
    if (cause === "round-duplicate") source.rounds.push({ ...round, id: "duplicate" });
    if (cause === "foreign-round") round.projectId = "another-project";
    if (cause === "future-round") source.rounds.push({ ...round, id: "future", designPlanVersion: 3 });
    if (cause === "wrong-set") round.submittedRevisionIds[0] = "old-revision";
    if (cause === "duplicate-set") round.submittedRevisionIds[1] = round.submittedRevisionIds[0]!;
    if (cause === "not-approved") round.status = "pending";
    if (cause === "missing-frozen") source.frozenAt = null;
    if (cause === "wrong-actor") source.approvedById = "someone-else";
    if (cause === "wrong-time") source.approvedAt = "2026-09-17T10:00:00.000Z";
    if (cause === "wrong-role") round.decidedByRole = "designer";
    if (cause === "feedback") source.openFeedback = 1;
    if (cause === "invalid-version") source.designPlanVersion = 0;
    if (cause === "duplicate-revision") source.drawings[0]!.revisions.push({ ...revision, id: "duplicate" });
    expect(workflowSpacePlanningSource(source)).toMatchObject({ readyForCompletion: false });
  });
  it("does not treat orphaned open feedback as a legacy floor-only plan", () => {
    const { source } = spacePlanningFixture();
    Object.assign(source, { designPlanStatus: null, designPlanVersion: 0, approvedAt: null, approvedById: null, approvalSource: null, frozenAt: null, rounds: [], drawings: [], openFeedback: 1 });
    expect(workflowSpacePlanningSource(source)).toMatchObject({ readyForCompletion: false });
  });
  it("accepts immutable representative Design approval evidence only with its matching proof", () => {
    const { source } = spacePlanningFixture(); const round = source.rounds[0]!;
    source.approvalSource = round.decisionSource = "admin_proof"; source.approvedById = round.decidedById = "admin"; round.decidedByRole = "admin";
    expect(workflowSpacePlanningSource(source)?.readyForCompletion).toBe(false);
    round.proof = { estimateId: source.estimateId, reviewRoundId: round.id, uploadedById: "admin", valid: true };
    expect(workflowSpacePlanningSource(source)?.readyForCompletion).toBe(true);
    round.proof.reviewRoundId = "another-round";
    expect(workflowSpacePlanningSource(source)?.readyForCompletion).toBe(false);
  });
});

describe("Designer submission completes space planning", () => {
  it("opens the assigned first-upload stage without offering Client completion", async () => {
    const { view } = setup(assignedPreReview);
    expect(await view("designer")).toMatchObject({ status: "in_progress", operational: {
      status: "in_progress", blockingReasons: [], availableActions: [],
      spacePlanning: { designPlanVersion: 0, reviewRoundId: null, readyForCompletion: false,
        completionBlockingReasons: [expect.stringMatching(/Submit the current Design plan for Client review/)] }
    } });
    expect((await view("client")).operational?.availableActions).toEqual([]);
  });
  it("keeps draft extracted images active before the first submission", async () => {
    const { view } = setup((fixture) => {
      assignedPreReview(fixture);
      fixture.source.designPlanStatus = "in_progress";
      fixture.source.drawings = [{ id: "draft-drawing", revisions: [{ id: "draft-revision", revisionNumber: 1, reviewStatus: "draft", reviewerId: null, reviewedAt: null }] }];
    });
    expect(await view("designer")).toMatchObject({ status: "in_progress", operational: {
      blockingReasons: [], spacePlanning: { totalImages: 1, readyForCompletion: false }
    } });
  });
  it("opens an assigned plan with commercial-stage approved drawings while keeping Client completion unavailable", async () => {
    const { view } = setup((fixture) => {
      assignedPreReview(fixture);
      fixture.source.drawings = structuredClone(spacePlanningFixture().source.drawings);
      fixture.source.openFeedback = 1;
    });
    expect(await view("designer")).toMatchObject({ status: "in_progress", operational: {
      blockingReasons: [], availableActions: [],
      spacePlanning: { totalImages: 2, approvedImages: 0, readyForCompletion: false,
        completionBlockingReasons: [expect.stringMatching(/Submit the current Design plan/), expect.stringMatching(/open plan feedback/)] }
    } });
  });
  it("keeps final submission requirements separate from stage entry", async () => {
    const { view } = setup(({ state }) => { state.stages.existing_furniture_dimensions!.acceptedAt = undefined; });
    expect(await view()).toMatchObject({ status: "in_progress", operational: {
      blockingReasons: [], availableActions: [],
      spacePlanning: { readyForCompletion: false,
        completionBlockingReasons: [expect.stringMatching(/Client acceptance/)] }
    } });
  });
  it.each(["payment", "predecessor", "pause", "ambiguous", "malformed"])("keeps %s as a real stage-entry blocker", async cause => {
    const { view } = setup((fixture) => {
      assignedPreReview(fixture);
      if (cause === "payment") fixture.state.initialPaymentAt = null;
      if (cause === "predecessor") delete fixture.state.stages.site_measurement!.completedAt;
      if (cause === "pause") fixture.state.pauses.push({ startedAt: SPACE_NOW, endedAt: null });
      if (cause === "ambiguous") fixture.seed.estimateSummaries!.push({ ...fixture.seed.estimateSummaries![0]!, id: "other-estimate" });
      if (cause === "malformed") fixture.source.rounds = [{ ...spacePlanningFixture().source.rounds[0]! }];
    });
    const stage = await view("designer");
    expect(stage.operational?.blockingReasons.length).toBeGreaterThan(0);
    expect(stage.operational?.status).not.toBe("in_progress");
  });
  it("completes space planning on a committed Designer submission before any Client approval", async () => {
    const { view, act, repository, project, users } = setup(fixture => {
      const { source, users, state } = fixture;
      acceptDesignWorkdays(fixture, 20);
      const uploadStart = new Date(Date.parse(SPACE_NOW) - DAY).toISOString();
      state.initialPaymentAt = uploadStart;
      for (const stage of Object.values(state.stages)) stage!.completedAt = uploadStart;
      Object.assign(state.stages.key_collection!, { handedOverAt: uploadStart, receivedAt: uploadStart });
      Object.assign(source, { designPlanStatus: "ready_for_client", approvedAt: null, approvedById: null, approvalSource: null, frozenAt: null });
      Object.assign(source.rounds[0]!, { status: "pending", decision: null, decisionSource: null, decidedById: null, decidedAt: null,
        submittedById: users.designer!.id, submittedAt: SPACE_NOW });
      for (const drawing of source.drawings) Object.assign(drawing.revisions[0]!, { reviewStatus: "submitted", reviewerId: null, reviewedAt: null });
    });
    for (const role of [users.designer!.role, users.client!.role]) {
      expect(await view(role)).toMatchObject({ status: "completed", progress: 100, operational: {
        availableActions: [], timing: { state: "completed", endsAt: SPACE_NOW, slaAllowanceMs: 10 * DAY, remainingMs: 9 * DAY },
        spacePlanning: { reviewStatus: "awaiting_client_render_approval", readyForCompletion: false, approvedImages: 0, completedAt: SPACE_NOW }
      } });
    }
    await expect(act()).rejects.toMatchObject({ code: "WORKFLOW_ACTION_RETIRED" });
    expect((await repository.findDesignWorkflowState(project.id))?.history).toEqual([]);
  });
  it.each(["missing-submitter", "draft-image", "stale-revision", "changes-requested"])("does not project current completion for %s", async cause => {
    const { view } = setup(({ source, users }) => {
      Object.assign(source, { designPlanStatus: "ready_for_client", approvedAt: null, approvedById: null, approvalSource: null, frozenAt: null });
      Object.assign(source.rounds[0]!, { status: "pending", decision: null, decisionSource: null, decidedById: null, decidedAt: null,
        submittedById: users.designer!.id, submittedAt: SPACE_NOW });
      for (const drawing of source.drawings) Object.assign(drawing.revisions[0]!, { reviewStatus: "submitted", reviewerId: null, reviewedAt: null });
      if (cause === "missing-submitter") source.rounds[0]!.submittedById = null;
      if (cause === "draft-image") source.drawings[0]!.revisions[0]!.reviewStatus = "draft";
      if (cause === "stale-revision") source.drawings[0]!.revisions[0]!.id = "never-submitted";
      if (cause === "changes-requested") source.designPlanStatus = source.rounds[0]!.status = "changes_requested";
    });
    const stage = await view("designer");
    expect(stage.operational?.spacePlanning?.completedAt).toBeNull();
    expect(stage.operational?.availableActions).toEqual([]);
    if (cause === "changes-requested") expect(stage.operational?.spacePlanning?.reviewStatus).toBe("changes_requested");
  });
  it("preserves completed stages and exact retries for historical Client commands", async () => {
    const test = setup(({ state, users, stageId }) => {
      const data = { estimateId: "space-estimate", designPlanVersion: 2, reviewRoundId: "space-round" };
      state.version = 1;
      state.stages.space_planning_tentative_look_feel = { completedAt: SPACE_NOW, spacePlanningApproval: data };
      const action = "space_planning_complete";
      const requestHash = createHash("sha256").update(JSON.stringify({ action, stageId, data, note: "" })).digest("hex");
      state.history.push({ id: "historical-completion", action, stageId, requestHash, idempotencyKey: "space-confirm-1",
        actorId: users.client!.id, actorRole: "client", actorName: users.client!.name, onBehalfOfClient: false,
        at: SPACE_NOW, note: "", data: { ...data, completedAt: SPACE_NOW }, proof: null });
    });
    expect(await test.view("designer")).toMatchObject({ status: "completed", operational: { availableActions: [] } });
    expect(await test.act("client")).toEqual({ version: 1, replayed: true });
    await expect(test.act("client", { ...test.input, expectedVersion: 1, idempotencyKey: "new-client-command" })).rejects.toMatchObject({ status: 403 });
  });
  it.each(["client", "super_admin", "design_head", "finance_head"])("does not expose or permit %s acknowledgement", async role => {
    const { view, act } = setup();
    if (role !== "finance_head") expect((await view(role)).operational?.availableActions).toEqual([]);
    await expect(act(role)).rejects.toMatchObject({ status: 403 });
  });
  it("isolates the canonical estimate from another same-project historical Design source", async () => {
    const { view } = setup(({ seed, source }) => { seed.designPlanReviewSources!.push({ ...structuredClone(source), estimateId: "other-estimate" }); });
    expect((await view()).operational?.spacePlanning?.reviewStatus).toBe("approved");
  });
  it("does not fall back to legacy tasks when a Design plan lost its approved estimate source", async () => {
    const { view, act } = setup(({ seed }) => {
      seed.designPlanReviewSources = [];
      seed.estimateSummaries![0]!.status = "draft";
      seed.estimateSummaries![0]!.designPlanStatus = "approved";
    });
    expect(await view()).toMatchObject({ status: "blocked", operational: { availableActions: [] } });
    await expect(act()).rejects.toMatchObject({ code: "WORKFLOW_ACTION_RETIRED" });
  });
  it("keeps legacy floor-only projections and does not offer a new acknowledgement", async () => {
    const { view } = setup(({ seed }) => { seed.designPlanReviewSources = []; });
    const result = await view();
    expect(result.operational?.spacePlanning).toBeUndefined(); expect(result.operational?.availableActions).toEqual([]);
    expect(result.operational?.timing.startsAt).toBeNull();
  });
  it("ignores completed floor tasks for review-backed stage completion", async () => {
    const { view } = setup(({ seed, project, stageId }) => {
      const task = seed.tasks.find(row => row.projectId === project.id)!;
      const stage = seed.stages.find(row => row.id === task.stageId)!;
      stage.workflowStageId = stageId; stage.type = "space_planning_tentative_look_feel";
      for (const task of seed.tasks.filter(task => task.stageId === stage.id)) { task.status = "completed"; task.progress = 100; task.completedAt = SPACE_NOW; }
    });
    const result = await view();
    expect(result.tasks.length).toBeGreaterThan(0);
    expect(result.tasks.every(task => task.status === "completed")).toBe(true);
    expect(result).toMatchObject({ status: "in_progress", progress: null, operational: { spacePlanning: { completedAt: null } } });
  });
  it("preserves completed legacy floor-task stages when there is no review source", async () => {
    const { view } = setup(({ seed, project, stageId }) => {
      seed.designPlanReviewSources = [];
      const task = seed.tasks.find(row => row.projectId === project.id)!;
      const stage = seed.stages.find(row => row.id === task.stageId)!;
      stage.workflowStageId = stageId; stage.type = "space_planning_tentative_look_feel";
      for (const task of seed.tasks.filter(task => task.stageId === stage.id)) { task.status = "completed"; task.progress = 100; task.completedAt = SPACE_NOW; }
    });
    const result = await view();
    expect(result.tasks.length).toBeGreaterThan(0);
    expect(result).toMatchObject({ status: "completed", progress: 100, operational: { availableActions: [] } });
  });
  it("cannot manufacture completion by writing a bare completion timestamp", async () => {
    const { view } = setup(({ state }) => { state.stages.space_planning_tentative_look_feel = { completedAt: SPACE_NOW }; });
    expect(await view()).toMatchObject({ status: "blocked", operational: { spacePlanning: { completedAt: null } } });
  });
});
