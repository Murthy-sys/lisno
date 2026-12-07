import { acknowledgedHandoffFixture } from "./helpers/sales-design-handoff.js";
import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { errorHandler } from "../src/middleware/errors.js";
import { createDesignWorkflowStateRouter } from "../src/routes/design-workflow-state.js";
import type { WorkflowEvidenceStorage } from "../src/services/workflow-evidence-storage.js";
import { newQuotationLifecycle } from "../src/domain/estimation-lifecycle.js";
import { createProjectDesignWorkflow } from "../src/domain/design-workflow.js";
import { emptyDesignWorkflowState, workflowSubmissionBlockers } from "../src/domain/design-workflow-state.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { demoSeedData } from "../src/seed/data.js";
import { createAuditService } from "../src/services/audit.service.js";
import { assertDesignWorkflowSubmissionAllowed, createDesignWorkflowStateService, hydrateDesignWorkflowState, projectOperationalStage, projectStatusWorkflowEvidence, projectInitialPayment, reconcileWorkflowRoomScope,
  requireDesignWorkflowScope, type WorkflowActionInput } from "../src/services/design-workflow-state.service.js";
import type { AuthService, PublicUser } from "../src/services/auth.service.js";
import { sha256Hex } from "../src/domain/estimate-client-review.js";
import { quotationSnapshotDigest } from "../src/services/quotation-digest.js";

const AT = "2026-10-30T10:00:00.000Z";
const proof = { storageReference: "synthetic-proof", originalFilename: "dimensions.pdf", mimeType: "application/pdf" as const,
  byteSize: 5, sha256: sha256Hex("proof") };
const media = { id: "synthetic-site", storageReference: "synthetic-site", originalFilename: "site.png", mimeType: "image/png", byteSize: 5, sha256: sha256Hex("photo"), kind: "image" as const };

function setup(options: { locked?: boolean; primary?: boolean; designApproved?: boolean; designQuoteId?: string; revisedScope?: boolean; existingWorkflow?: Awaited<ReturnType<ReturnType<typeof createMemoryRepository>["findDesignWorkflowState"]>> } = {}) {
  const seed = structuredClone(demoSeedData);
  const project = seed.projects[0];
  const actors: Record<string, PublicUser> = {};
  for (const role of ["designer", "client", "super_admin", "estimator_sales"] as const) {
    const user = seed.users.find(user => user.role === role)!;
    actors[role] = { id: user.id, name: user.name, email: user.email, role };
  }
  const designer = seed.users.find(user => user.id === actors.designer.id)!;
  seed.users.push({ ...designer, id: "secondary-designer", email: "secondary@example.test", emailNormalized: "secondary@example.test" });
  actors.secondary = { ...actors.designer, id: "secondary-designer", email: "secondary@example.test" };
  const client = seed.users.find(user => user.id === actors.client.id)!;
  seed.users.push({ ...client, id: "foreign-client", email: "foreign@example.test", emailNormalized: "foreign@example.test" });
  actors.foreign = { ...actors.client, id: "foreign-client", email: "foreign@example.test" };
  Object.assign(project, { estimationWorkflowVersion: 3, primaryDesignerId: options.primary === false ? null : actors.designer.id,
    secondaryDesignerIds: [actors.secondary.id], assignedDesignerIds: [actors.designer.id, actors.secondary.id],
    clientId: actors.client.id, assignedEstimatorId: actors.estimator_sales.id, designWorkflowStages: createProjectDesignWorkflow(project.id) });
  const designScopeRevision = options.revisedScope ? 2 : 1;
  const lifecycle = { ...newQuotationLifecycle(), designScopeRevision, phase: "post" as const, status: options.locked === false ? "draft" as const : "client_approved" as const, pricedRevision: options.locked === false ? 3 : 2,
    preApproval: { reviewRoundId: "furniture-pre", estimateVersion: 2, approvedAt: AT },
    finalApproval: { reviewRoundId: "furniture-post", estimateVersion: 4, approvedAt: AT, requirementsVersion: 0,
        designReviewRoundId: null, designPlanVersion: null, designScopeRevision }, editClosedAt: options.locked === false ? null : AT,
    designApproval: options.designApproved ? { reviewRoundId: "furniture-design", designPlanVersion: 1, designScopeRevision: 1,
      estimateReviewRoundId: options.designQuoteId ?? "furniture-post", approvedAt: AT } : null };
  const lines = [{ id: "quoted-new-work", catalogueId: "CUSTOM", roomId: "living", roomName: "Living room", specification: "New work", unit: "nos", quantity: 1, included: true, amount: 1_000 }];
  seed.estimateSummaries = [{ id: "furniture-estimate", leadId: "furniture-lead", projectId: project.id, version: 5,
    status: "client_approved", propertyType: "2BHK", subtotal: 1_000, gst: 0, total: 1_000, subtotalPaise: 100_000, gstPaise: 0, totalPaise: 100_000, clientDecisionAt: AT, clientDecisionSource: "client_portal",
    assignedAdminId: actors.super_admin.id, approvedBaseline: null, clientReview: null, createdAt: AT, updatedAt: AT, salesDesignHandoff: acknowledgedHandoffFixture(actors.estimator_sales.id, actors.designer.id, AT),
    rooms: [{ id: "living", label: "Living room" }, { id: "personal-only", label: "Study" }], lineItems: lines, estimation: lifecycle }];
  const snapshot = { clientName: "Synthetic Client", projectName: "Synthetic project", location: "Synthetic location", propertyType: "2BHK",
    rooms: seed.estimateSummaries[0]!.rooms!, scopes: [], lineItems: lines, subtotal: 1_000, gst: 0, total: 1_000, subtotalPaise: 100_000, gstPaise: 0, totalPaise: 100_000 };
  const sourceDigest = quotationSnapshotDigest(snapshot);
  seed.estimateReviewRounds = [2, 4].map(version => ({ id: version === 2 ? "furniture-pre" : "furniture-post", estimateId: "furniture-estimate", projectId: project.id,
    workflowVersion: 3, pricedRevision: version / 2, sourceDigest, estimateSnapshot: snapshot, submittedById: version === 2 ? actors.estimator_sales.id : actors.designer.id,
    salesApproval: version === 2 ? { actorId: actors.estimator_sales.id, estimateVersion: 2, pricedRevision: 1, sourceDigest, approvedAt: AT } : null,
    estimateVersion: version, phase: version === 2 ? "pre" : "post", requirementsVersion: 0, designScopeRevision: version === 2 ? 1 : designScopeRevision,
    status: "approved", decision: "approve", decidedById: actors.client.id, decidedAt: AT, decisionSource: "client_portal", lineItems: lines }));
  const pre = seed.estimateReviewRounds[0]!;
  seed.projectStatusEstimateEvidence = [{ projectId: project.id, estimates: seed.estimateSummaries, rounds: [{ ...pre, leadId: "furniture-lead",
    projectId: project.id, sendGeneration: 1, proofValid: false, createdAt: AT }], financeSource: null }];
  seed.designWorkflowStates = options.existingWorkflow ? [options.existingWorkflow] : [];
  if (options.designApproved) seed.designPlanReviewSources = [{ estimateId: "furniture-estimate", projectId: project.id,
    designPlanStatus: "approved", designPlanVersion: 1, approvedAt: AT, approvedById: actors.client.id, approvalSource: "client_portal", frozenAt: AT,
    rounds: [{ id: "furniture-design", estimateId: "furniture-estimate", projectId: project.id, designPlanVersion: 1, designScopeRevision: 1,
      estimateReviewRoundId: options.designQuoteId ?? "furniture-post", status: "approved", decision: "approve", decisionSource: "client_portal",
      decidedById: actors.client.id, decidedByRole: "client", decidedAt: AT, submittedRevisionIds: ["synthetic-drawing-revision"] }],
    drawings: [{ id: "synthetic-drawing", revisions: [{ id: "synthetic-drawing-revision", revisionNumber: 1, reviewStatus: "approved", reviewerId: actors.client.id, reviewedAt: AT }] }], openFeedback: 0 }];
  seed.knowledgeUoms = [{ id: "furniture-cm", code: "cm", name: "Centimetre", decimalScale: 2, status: "active", displayOrder: 0,
    dependencyEpoch: 0, version: 1, createdById: actors.super_admin.id, updatedById: actors.super_admin.id, createdAt: AT, updatedAt: AT }];
  const repository = createMemoryRepository(seed);
  const service = createDesignWorkflowStateService(repository, createAuditService(repository), () => new Date(AT));
  const state = () => repository.findDesignWorkflowState(project.id);
  const stage = (type: string) => project.designWorkflowStages!.find(stage => stage.type === type)!;
  let counter = options.existingWorkflow?.history.length ?? 0;
  const input = async (action: WorkflowActionInput["action"], data: Record<string, unknown> = {}): Promise<WorkflowActionInput> => {
    const type = action.startsWith("internal") ? "internal_kickoff" : action.startsWith("client_kickoff") ? "client_kickoff" : action === "execution_path_select" || action.startsWith("keys") ? "key_collection" : action.startsWith("measurement") ? "site_measurement" : "existing_furniture_dimensions";
    return { action, data, expectedVersion: (await state())?.version ?? 0, ...(action === "confirm_initial_payment" ? {} : { stageId: stage(type).id }), note: "Synthetic confirmation", idempotencyKey: `furniture-action-${++counter}` };
  };
  const act = async (actor: string, action: WorkflowActionInput["action"], data: Record<string, unknown> = {}, evidence: typeof proof | null = null) =>
    service.act(actors[actor], project.id, await input(action, data), evidence, action === "measurement_complete" ? [media] : []);
  const openKickoff = async () => {
    await act("designer", "internal_kickoff_complete", { meetingAt: AT, designHandoverAcknowledged: true }, proof);
    await act("client", "execution_path_select", { optionId: "option_1", definitionVersion: 1, acknowledgedIrreversible: true });
  };
  const finishKickoff = async (actor = "client") => act(actor, "client_kickoff_complete", {
    reviewedDocumentEventId: (await state())!.history.find(event => event.action === "internal_kickoff_complete")!.id
  }, actor === "client" ? null : proof);
  const finishMeasurements = async () => {
    await finishKickoff();
    await act("client", "keys_handed_over"); await act("designer", "keys_received");
    await act("secondary", "measurement_complete");
  };
  const upload = (confirmed = true) => ({ ...(confirmed ? { confirmed: true } : {}), rooms: [{ roomId: "personal-only", items: [
    { id: "personal-desk", name: "Existing desk", uomId: "furniture-cm", measurementType: "dimensions", length: 120, width: 60, height: 75 }
  ] }] });
  return { repository, service, actors, project, state, act, input, openKickoff, finishKickoff, finishMeasurements, upload, stage };
}

describe("Client-owned furniture in quotation workflow v3", () => {
  async function staleFurniture({ changedRoom = false, assisted = false } = {}) {
    const h = setup({ revisedScope: true });
    await h.openKickoff();
    await h.act("client", "furniture_choice", { hasFurniture: true, needsAssistance: assisted, roomIds: ["living", "personal-only"] });
    const living = h.upload(!assisted).rooms[0]!;
    await h.act(assisted ? "designer" : "client", "furniture_upload", { ...(assisted ? {} : { confirmed: true }), rooms: [
      { ...living, roomId: "living", items: [{ ...living.items[0]!, id: "living-desk" }] },
      h.upload(!assisted).rooms[0]!
    ] }, assisted ? proof : null);
    if (assisted) {
      const submitted = (await h.state())!.stages.existing_furniture_dimensions!;
      await h.act("client", "furniture_dimensions_approve", { submissions: submitted.rooms!.map(room => ({
        roomId: room.id, submissionEventId: room.dimensions!.submissionEventId
      })) });
    }
    await h.finishMeasurements();
    const saved = (await h.state())!;
    const current = saved.stages.existing_furniture_dimensions!;
    current.scopeEstimateVersion = 1;
    if (changedRoom) current.scopeRoomFingerprints!["personal-only"] = "changed-room";
    await h.repository.saveDesignWorkflowState(h.project.id, saved.version, saved);
    return h;
  }

  it("allows only the linked Client to confirm the current scope and records one auditable confirmation", async () => {
    const h = await staleFurniture();
    const before = (await h.state())!;
    const review = await h.input("furniture_scope_review", { mode: "confirm_saved", expectedScopeRevision: 2 });
    await expect(assertDesignWorkflowSubmissionAllowed(h.repository, h.project.id)).rejects.toMatchObject({
      message: expect.stringContaining("Awaiting Client furniture confirmation")
    });
    for (const actor of ["designer", "super_admin", "foreign"]) {
      await expect(h.service.act(h.actors[actor], h.project.id, review, null)).rejects.toMatchObject({ status: expect.toBeOneOf([403, 404]) });
    }
    await expect(h.service.act(h.actors.client, h.project.id, { ...review, expectedVersion: before.version - 1 }, null))
      .rejects.toMatchObject({ code: "WORKFLOW_VERSION_CONFLICT" });
    await expect(h.service.act(h.actors.client, h.project.id, { ...review, data: { ...review.data, expectedScopeRevision: 1 } }, null))
      .rejects.toMatchObject({ code: "DESIGN_WORKFLOW_BLOCKED" });
    expect(await h.state()).toEqual(before);
    await h.repository.runInTransaction(tx => reconcileWorkflowRoomScope(tx, h.project.id, AT));
    expect((await h.state())!.stages.existing_furniture_dimensions).toEqual(before.stages.existing_furniture_dimensions);
    await expect(assertDesignWorkflowSubmissionAllowed(h.repository, h.project.id)).rejects.toMatchObject({
      message: expect.stringContaining("Awaiting Client furniture confirmation")
    });
    const currentReview = { ...review, expectedVersion: (await h.state())!.version };
    const result = await h.service.act(h.actors.client, h.project.id, currentReview, null);
    await expect(h.service.act(h.actors.client, h.project.id, currentReview, null)).resolves.toEqual({ version: result.version, replayed: true });
    const after = (await h.state())!;
    expect(after.stages.existing_furniture_dimensions).toEqual({ ...before.stages.existing_furniture_dimensions, scopeEstimateVersion: 2 });
    expect(after.history.slice(0, -1)).toEqual(before.history);
    expect(after.history.at(-1)).toMatchObject({ action: "furniture_scope_review", actorId: h.actors.client.id,
      data: { previousScopeRevision: 1, approvedScopeRevision: 2, affectedRoomIds: [] } });
    const audits = await h.repository.listAuditEvents({ entityId: h.project.id });
    expect(audits.filter(event => event.newValues?.action === "furniture_scope_review")).toMatchObject([{ actorId: h.actors.client.id }]);
    await expect(assertDesignWorkflowSubmissionAllowed(h.repository, h.project.id)).resolves.toBeUndefined();
  });

  it.each([false, true])("retains verified unaffected room measurements after a Client update (assisted: %s)", async assisted => {
    const h = await staleFurniture({ changedRoom: true, assisted });
    const before = (await h.state())!;
    const prior = before.stages.existing_furniture_dimensions!;
    await expect(h.act("client", "furniture_scope_review", { mode: "confirm_saved", expectedScopeRevision: 2 }))
      .rejects.toMatchObject({ code: "DESIGN_WORKFLOW_BLOCKED" });
    await h.act("client", "furniture_scope_review", { mode: "update_details", expectedScopeRevision: 2,
      hasFurniture: true, needsAssistance: assisted, roomIds: ["living", "personal-only"] });
    const after = (await h.state())!;
    expect(after.history.slice(0, -1)).toEqual(before.history);
    expect(after.stages.existing_furniture_dimensions!.rooms).toEqual([
      prior.rooms!.find(room => room.id === "living"),
      { id: "personal-only", name: "Study", required: true, uploadedAt: null, proceed: false }
    ]);
    expect(projectStatusWorkflowEvidence(after, h.project.designWorkflowStages!).furniture).toBe(false);
    await expect(assertDesignWorkflowSubmissionAllowed(h.repository, h.project.id)).rejects.toMatchObject({
      message: expect.stringContaining("Client approval of existing-furniture dimensions")
    });
    const upload = h.upload(!assisted);
    upload.rooms[0]!.items[0]!.width = 65;
    await h.act(assisted ? "designer" : "client", "furniture_upload", upload, assisted ? proof : null);
    if (assisted) {
      const submitted = (await h.state())!.stages.existing_furniture_dimensions!.rooms!.find(room => room.id === "personal-only")!;
      await h.act("client", "furniture_dimensions_approve", { submissions: [{ roomId: submitted.id, submissionEventId: submitted.dimensions!.submissionEventId }] });
    }
    await expect(assertDesignWorkflowSubmissionAllowed(h.repository, h.project.id)).resolves.toBeUndefined();
  });

  it("does not start newly requested assisted measurements before fee acknowledgement", async () => {
    const h = await staleFurniture();
    await h.act("client", "furniture_scope_review", { mode: "update_details", expectedScopeRevision: 2,
      hasFurniture: true, needsAssistance: true, roomIds: ["personal-only"] });
    expect((await h.state())!.stages.existing_furniture_dimensions!.clientFurnitureRequest?.assistanceFeePaise).toBeNull();
    await expect(h.act("designer", "furniture_upload", h.upload(false), proof)).rejects.toMatchObject({ code: "DESIGN_WORKFLOW_BLOCKED" });
    await h.act("client", "furniture_fee_confirm");
    expect((await h.state())!.stages.existing_furniture_dimensions!.clientFurnitureRequest?.assistanceFeePaise).toBe(300_000);
    await expect(h.act("designer", "furniture_upload", h.upload(false), proof)).resolves.toMatchObject({ replayed: false });
  });

  it("blocks the kickoff HTTP command until the Client records a direct furniture response", async () => {
    const h = setup(); await h.openKickoff();
    const app = express(); app.use(express.json());
    const auth = { authenticate: async () => h.actors.client } as AuthService;
    const storage = { saveProof: vi.fn(), saveMedia: vi.fn(), deleteQuietly: vi.fn() } as unknown as WorkflowEvidenceStorage;
    app.use(createDesignWorkflowStateRouter(auth, h.service, storage, 1024 * 1024));
    app.use(errorHandler);
    const post = (input: WorkflowActionInput) => request(app).post(`/projects/${h.project.id}/design-workflow/actions`).set("Authorization", "Bearer fixture-client").send(input);
    const active = (await h.state())!;
    const document = active.history.find(event => event.action === "internal_kickoff_complete")!;
    const complete = await h.input("client_kickoff_complete", { reviewedDocumentEventId: document.id });
    expect((await post(complete).expect(409)).body.error.code).toBe("DESIGN_WORKFLOW_BLOCKED");
    const choice = await h.input("furniture_choice", { hasFurniture: false });
    const response = await post(choice).expect(200);
    await post({ ...complete, expectedVersion: response.body.data.version }).expect(200);
  });

  it("allows selection to unblock the recovery of a previously skipped kickoff", async () => {
    const h = setup(); await h.openKickoff();
    const old = (await h.state())!;
    old.stages.client_kickoff = { completedAt: AT, notRequired: true };
    await h.repository.saveDesignWorkflowState(h.project.id, old.version, old);
    await h.act("client", "furniture_choice", { hasFurniture: false });
    await h.finishKickoff();
    expect((await h.state())!.stages.client_kickoff?.notRequired).toBeUndefined();
  });
  it("keeps schedule and request available, and enforces furniture completion for Client and representative commands", async () => {
    const h = setup(); await h.openKickoff();
    await h.act("designer", "client_kickoff_request", { preferredAt: AT });
    await h.act("client", "client_kickoff_schedule", { scheduledAt: AT });
    const scheduled = await h.state();
    await expect(h.finishKickoff()).rejects.toMatchObject({ code: "DESIGN_WORKFLOW_BLOCKED" });
    await expect(h.finishKickoff("super_admin")).rejects.toMatchObject({ code: "DESIGN_WORKFLOW_BLOCKED" });
    expect(await h.state()).toEqual(scheduled);
    await h.act("client", "furniture_choice", { hasFurniture: false });
    await h.finishKickoff();
    const final = (await h.state())!;
    expect(final.stages.client_kickoff).toMatchObject({ scheduledAt: AT, completedAt: AT });
    expect(final.history.some(event => event.action === "furniture_request")).toBe(false);
  });

  it("accepts a missing response on a historically completed kickoff without rewriting the meeting record", async () => {
    const h = setup(); await h.openKickoff();
    const state = (await h.state())!;
    const reviewed = state.history.find(event => event.action === "internal_kickoff_complete")!;
    const savedKickoff = { completedAt: AT, timingBasis: "sequential" as const, scheduledAt: AT };
    state.stages.client_kickoff = savedKickoff;
    const historical = { ...reviewed, id: "prior-client-kickoff", idempotencyKey: "prior-kickoff", action: "client_kickoff_complete" as const,
      actorId: h.actors.client.id, actorName: h.actors.client.name, actorRole: "client" as const, stageId: h.stage("client_kickoff").id,
      proof: null, data: { completedAt: AT, reviewedDocumentEventId: reviewed.id } };
    state.history.push(historical);
    await h.repository.saveDesignWorkflowState(h.project.id, state.version, state);
    await h.act("client", "furniture_choice", { hasFurniture: false });
    const saved = (await h.state())!;
    expect(saved.stages.client_kickoff).toEqual(savedKickoff);
    expect(saved.history.slice(0, -1)).toEqual(state.history);
    expect(saved.history.at(-1)?.action).toBe("furniture_choice");
  });

  it("requires dimensions for every selected room", async () => {
    const h = setup(); await h.openKickoff();
    await h.act("client", "furniture_choice", { hasFurniture: true, needsAssistance: false, roomIds: ["living", "personal-only"] });
    await h.act("client", "furniture_upload", h.upload());
    await expect(h.finishKickoff()).rejects.toMatchObject({ code: "DESIGN_WORKFLOW_BLOCKED" });
    const partial = await h.state();
    await expect(h.act("client", "furniture_choice", { hasFurniture: false })).rejects.toMatchObject({ status: 409 });
    expect(await h.state()).toEqual(partial);
    const living = h.upload();
    living.rooms[0].roomId = "living";
    living.rooms[0].items[0].id = "living-desk";
    await h.act("client", "furniture_upload", living);
    await h.finishKickoff();
    expect((await h.state())!.stages.client_kickoff?.completedAt).toBe(AT);
  });

  it("accepts the selected room scope from a previously recorded Designer request", async () => {
    const h = setup(); await h.openKickoff();
    const state = (await h.state())!;
    const source = (await h.repository.findDesignWorkflowRoomContext(h.project.id, true))!;
    const roomIds = ["personal-only"];
    const event = { id: "historical-room-request", idempotencyKey: "old-request", requestHash: "old-hash", action: "furniture_request" as const,
      stageId: h.stage("existing_furniture_dimensions").id, at: AT, actorId: h.actors.designer.id, actorName: h.actors.designer.name,
      actorRole: "designer" as const, onBehalfOfClient: false, data: { roomIds, assistanceFeePaise: null }, note: "", proof: null };
    state.history.push(event);
    state.stages.existing_furniture_dimensions = { clientFurnitureRequest: { requestEventId: event.id,
      requestedById: event.actorId, requestedAt: AT, roomIds, hasFurniture: null, needsAssistance: null, assistanceFeePaise: null },
      scopeEstimateId: source.estimateId, scopeEstimateVersion: source.estimateVersion,
      scopeRoomFingerprints: Object.fromEntries(source.rooms.map(room => [room.id, sha256Hex(JSON.stringify({ name: room.name, dimensions: room.estimateDimensions ?? null }))])),
      rooms: source.rooms.map(room => ({ id: room.id, name: room.name, required: roomIds.includes(room.id), uploadedAt: null, proceed: false })) };
    await h.repository.saveDesignWorkflowState(h.project.id, state.version, state);
    await h.act("client", "furniture_choice", { hasFurniture: true, needsAssistance: false });
    const answered = (await h.state())!;
    // Earlier responses stored the selected room IDs only on the Designer request event.
    const oldResponse = answered.history.find(row => row.action === "furniture_choice")!;
    delete oldResponse.data!.roomIds;
    await h.repository.saveDesignWorkflowState(h.project.id, answered.version, answered);
    await h.act("client", "furniture_upload", h.upload());
    await h.finishKickoff();
    const saved = (await h.state())!;
    expect(saved.history.filter(row => row.action === "furniture_request")).toEqual([event]);
    expect(saved.history.find(row => row.action === "furniture_choice")!.data?.requestEventId).toBe(event.id);
  });

  it("records Client No early but waits for preceding operational confirmations before completing", async () => {
    const h = setup(); await h.openKickoff(); await h.act("client", "furniture_choice", { hasFurniture: false });
    expect((await h.state())?.stages.existing_furniture_dimensions).toMatchObject({ noExistingFurniture: true, acceptedAt: AT,
      clientFurnitureRequest: { hasFurniture: false, needsAssistance: null, assistanceFeePaise: null } });
    expect((await h.state())?.stages.existing_furniture_dimensions?.completedAt).toBeUndefined();
    await h.finishMeasurements();
    expect((await h.state())?.stages.existing_furniture_dimensions?.completedAt).toBe(AT);
    expect((await h.state())?.initialPaymentAt).toBeNull();
  });
  it("accepts self-confirmed personal furniture independent of quotation lines and preserves provenance", async () => {
    const h = setup(); await h.openKickoff();
    await h.act("client", "furniture_choice", { hasFurniture: true, needsAssistance: false, roomIds: ["personal-only"] });
    await h.act("client", "furniture_upload", h.upload());
    await h.finishMeasurements();
    const state = (await h.state())!;
    const furniture = state.stages.existing_furniture_dimensions!;
    expect(furniture.completedAt).toBe(AT);
    expect(furniture.rooms?.find(room => room.id === "personal-only")?.dimensions).toMatchObject({ status: "approved", provenance: "client_self", clientConfirmedAt: AT,
      items: [{ id: "personal-desk", name: "Existing desk", unit: "cm", length: 120 }] });
    expect(furniture.rooms?.find(room => room.id === "personal-only")?.dimensions?.items[0]).not.toHaveProperty("estimateItemId");
    expect(projectStatusWorkflowEvidence(state, h.project.designWorkflowStages!).furniture).toBe(false);
    expect(workflowSubmissionBlockers(state)).toEqual([]);
  });
  it("records the charge and keeps assistance pending until Designer evidence and Client approval", async () => {
    const h = setup(); await h.openKickoff();
    await h.act("client", "furniture_choice", { hasFurniture: true, needsAssistance: true, roomIds: ["personal-only"] });
    expect((await h.state())?.stages.existing_furniture_dimensions?.completedAt).toBeUndefined();
    await expect(h.act("client", "furniture_upload", h.upload())).rejects.toMatchObject({ status: 403 });
    await expect(h.act("secondary", "furniture_upload", h.upload(false))).rejects.toMatchObject({ code: "WORKFLOW_PROOF_REQUIRED" });
    await h.act("secondary", "furniture_upload", h.upload(false), proof);
    const pending = (await h.state())!.stages.existing_furniture_dimensions!;
    const dimensions = pending.rooms!.find(room => room.id === "personal-only")!.dimensions!;
    expect(dimensions).toMatchObject({ status: "pending", provenance: "designer_assisted", submittedById: h.actors.secondary.id });
    expect(pending.clientFurnitureRequest?.assistanceFeePaise).toBe(300_000);
    await expect(h.finishKickoff()).rejects.toMatchObject({ code: "DESIGN_WORKFLOW_BLOCKED" });
    await h.act("client", "furniture_dimensions_approve", { submissions: [{ roomId: "personal-only", submissionEventId: dimensions.submissionEventId }] });
    await h.finishKickoff();
    expect((await h.state())?.stages.client_kickoff?.completedAt).toBe(AT);
    await h.act("client", "keys_handed_over");
  });
  it("confirms the fee on an existing assisted request with saved dimensions", async () => {
    const source = setup();
    await source.openKickoff();
    await source.act("client", "furniture_choice", { hasFurniture: true, needsAssistance: true, roomIds: ["personal-only"] });
    await source.act("designer", "furniture_upload", source.upload(false), proof);
    const state = (await source.state())!;
    const furniture = state.stages.existing_furniture_dimensions!;
    const h = setup({ existingWorkflow: state });
    await expect(h.act("designer", "furniture_fee_confirm")).rejects.toMatchObject({ status: 403 });
    const command = await h.input("furniture_fee_confirm");
    await h.service.act(h.actors.client, h.project.id, command, null);
    expect(await h.service.act(h.actors.client, h.project.id, command, null)).toMatchObject({ replayed: true });
    const current = (await h.state())!.stages.existing_furniture_dimensions!;
    expect(current.rooms).toEqual(furniture.rooms);
    expect(current.clientFurnitureRequest).toMatchObject({ assistanceFeePaise: 300_000,
      responseEventId: furniture.clientFurnitureRequest!.responseEventId });
    const submissionEventId = current.rooms!.find(room => room.id === "personal-only")!.dimensions!.submissionEventId;
    await h.act("client", "furniture_dimensions_approve", { submissions: [{ roomId: "personal-only", submissionEventId }] });
  });
  it("allows primary Designer to return invalid self-entry and retains old evidence on resubmission", async () => {
    const h = setup(); await h.openKickoff();
    await h.act("client", "furniture_choice", { hasFurniture: true, needsAssistance: false, roomIds: ["personal-only"] });
    await h.act("client", "furniture_upload", h.upload());
    const first = (await h.state())!.stages.existing_furniture_dimensions!.rooms!.find(room => room.id === "personal-only")!.dimensions!;
    const review = { submissions: [{ roomId: "personal-only", submissionEventId: first.submissionEventId }] };
    await expect(h.act("secondary", "furniture_dimensions_return", review)).rejects.toMatchObject({ status: 403 });
    await h.act("designer", "furniture_dimensions_return", review);
    await expect(h.finishKickoff()).rejects.toMatchObject({ code: "DESIGN_WORKFLOW_BLOCKED" });
    expect((await h.state())?.stages.existing_furniture_dimensions?.completedAt).toBeUndefined();
    await h.act("client", "furniture_upload", h.upload());
    const current = (await h.state())!;
    expect(current.stages.existing_furniture_dimensions!.rooms!.find(room => room.id === "personal-only")!.dimensions?.revision).toBe(2);
    expect(current.history.find(event => event.id === first.submissionEventId)?.data).toMatchObject({ confirmed: true, provenance: "client_self" });
  });
  it("stores mixed built-in linear units for separate personal items and approves the same values", async () => {
    const h = setup(); await h.openKickoff();
    await h.act("client", "furniture_choice", { hasFurniture: true, needsAssistance: true, roomIds: ["personal-only"] });
    const dimensions = ["mm", "cm", "ft"].map((dimensionUnit, index) => ({
      id: `item-${index}`, name: `Personal item ${index}`, measurementType: "dimensions", dimensionUnit,
      length: 11 + index, width: 3.25, ...(index ? { height: 2 } : {})
    }));
    await expect(h.act("designer", "furniture_upload", { rooms: [{ roomId: "personal-only", items: [
      { ...dimensions[0], dimensionUnit: "sq-ft" }
    ] }] }, proof)).rejects.toMatchObject({ code: "INVALID_FURNITURE_DIMENSIONS" });
    await h.act("designer", "furniture_upload", { rooms: [{ roomId: "personal-only", items: dimensions }] }, proof);
    const saved = () => h.state().then(state => state!.stages.existing_furniture_dimensions!.rooms!.find(room => room.id === "personal-only")!.dimensions!);
    const pending = await saved();
    expect(pending.items).toEqual(dimensions.map(({ dimensionUnit, ...value }) => ({ ...value, unit: dimensionUnit })));
    await h.act("client", "furniture_dimensions_approve", { submissions: [{ roomId: "personal-only", submissionEventId: pending.submissionEventId }] });
    expect(await saved()).toMatchObject({ status: "approved", items: pending.items });
  });
  it("keeps an assisted submission and approved dimensions when a second choice is sent", async () => {
    const h = setup(); await h.openKickoff();
    const choice = { hasFurniture: true, needsAssistance: true, roomIds: ["personal-only"] };
    await h.act("client", "furniture_choice", choice);
    await h.act("designer", "furniture_upload", h.upload(false), proof);
    const before = (await h.state())!;
    await expect(h.act("client", "furniture_choice", choice)).rejects.toMatchObject({ status: 409 });
    expect(await h.state()).toEqual(before);
    const dimensions = before.stages.existing_furniture_dimensions!.rooms!.find(room => room.id === "personal-only")!.dimensions!;
    await h.act("client", "furniture_dimensions_approve", { submissions: [{ roomId: "personal-only", submissionEventId: dimensions.submissionEventId }] });
    await h.finishKickoff();
    const after = await h.state();
    await expect(h.act("client", "furniture_choice", { hasFurniture: false })).rejects.toMatchObject({ status: 409 });
    expect(await h.state()).toEqual(after);
  });
  it("retires Designer requests and rejects foreign actors, fabricated fees and invalid rooms", async () => {
    const h = setup(); await h.openKickoff();
    await expect(h.act("designer", "furniture_request", { roomIds: ["personal-only"] })).rejects.toMatchObject({ code: "WORKFLOW_ACTION_RETIRED" });
    const before = await h.state();
    for (const roomIds of [[], ["other-project"], ["living", "living"]]) {
      await expect(h.act("client", "furniture_choice", { hasFurniture: true, needsAssistance: false, roomIds })).rejects.toMatchObject({ status: 400 });
    }
    await expect(h.act("foreign", "furniture_choice", { hasFurniture: false })).rejects.toMatchObject({ status: 404 });
    await expect(h.act("super_admin", "furniture_choice", { hasFurniture: false })).rejects.toMatchObject({ status: 403 });
    await expect(h.act("client", "furniture_choice", { hasFurniture: true, needsAssistance: true, assistanceFeePaise: 0 })).rejects.toMatchObject({ status: 400 });
    expect(await h.state()).toEqual(before);
  });
  it("enforces stale-version and idempotency fences on concurrent Client choices", async () => {
    const h = setup(); await h.openKickoff();
    const first = await h.input("furniture_choice", { hasFurniture: false });
    const second = { ...first, idempotencyKey: "second-furniture-choice", data: { hasFurniture: true, needsAssistance: false, roomIds: ["personal-only"] } };
    const results = await Promise.allSettled([h.service.act(h.actors.client, h.project.id, first, null), h.service.act(h.actors.client, h.project.id, second, null)]);
    expect(results.filter(row => row.status === "fulfilled")).toHaveLength(1);
    expect((await h.state())?.history.filter(row => row.action === "furniture_choice")).toHaveLength(1);
    const winner = results[0].status === "fulfilled" ? first : second;
    expect(await h.service.act(h.actors.client, h.project.id, winner, null)).toMatchObject({ replayed: true });
  });
  it("blocks operational actions when quotation is reopened and preserves the original timing anchor", async () => {
    const h = setup({ locked: false });
    await expect(h.act("client", "furniture_choice", { hasFurniture: false })).rejects.toMatchObject({ code: "DESIGN_WORKFLOW_BLOCKED" });
    const state = await hydrateDesignWorkflowState(h.repository, h.project.id, { ...emptyDesignWorkflowState(h.project.id), designStartedAt: "2026-10-29T10:00:00.000Z" });
    expect(state).toMatchObject({ designStartedAt: "2026-10-29T10:00:00.000Z", quotationLocked: false });
    expect(workflowSubmissionBlockers(state)).toContain("The Client must approve the current Designer-revised quotation before design work continues.");
  });
  it("projects the Client task and assistance controls from backend capabilities", async () => {
    const h = setup(); await h.openKickoff();
    const state = (await h.state())!;
    const { capabilities } = await requireDesignWorkflowScope(h.repository, h.actors.client, h.project.id);
    const view = projectOperationalStage(h.stage("existing_furniture_dimensions"), state, capabilities, new Date(AT), h.actors.client.id,
      undefined, { projectId: h.project.id, paymentStatus: "awaiting_estimate_approval" });
    expect(view).toMatchObject({ workflowVersion: 3, availableActions: [{ id: "furniture_choice", actor: "client", requiresProof: false }] });
  });
  it.each([
    { id: "personal-desk", name: "Desk", uomId: "furniture-cm", length: 0, width: 60 },
    { id: "personal-desk", name: "Desk", uomId: "furniture-cm", measurementType: "count", quantity: 1.5 },
    { id: "personal-desk", name: "Desk", uomId: "furniture-cm", measurementType: "count", quantity: Number.MAX_SAFE_INTEGER + 1 },
    { id: "personal-desk", name: " ", uomId: "furniture-cm", length: 120, width: 60 },
    { id: "personal-desk", name: "Desk", uomId: "foreign-uom", length: 120, width: 60 }
  ])("rejects invalid personal measurements or unknown units without changing evidence: %j", async item => {
    const h = setup(); await h.openKickoff(); await h.act("client", "furniture_choice", { hasFurniture: true, needsAssistance: false, roomIds: ["personal-only"] });
    const before = await h.state();
    await expect(h.act("client", "furniture_upload", { confirmed: true, rooms: [{ roomId: "personal-only", items: [item] }] })).rejects.toMatchObject({ status: 400 });
    expect(await h.state()).toEqual(before);
  });
  it("requires explicit self confirmation and unique personal IDs", async () => {
    const h = setup(); await h.openKickoff(); await h.act("client", "furniture_choice", { hasFurniture: true, needsAssistance: false, roomIds: ["personal-only"] });
    await expect(h.act("client", "furniture_upload", h.upload(false))).rejects.toMatchObject({ status: 403 });
    const duplicate = h.upload(); duplicate.rooms[0].items.push({ ...duplicate.rooms[0].items[0] });
    await expect(h.act("client", "furniture_upload", duplicate)).rejects.toMatchObject({ code: "INVALID_FURNITURE_DIMENSIONS" });
    expect((await h.state())?.history.some(event => event.action === "furniture_upload")).toBe(false);
  });
  it("does not accept fabricated assisted approval without its Client decision event", async () => {
    const h = setup(); await h.openKickoff();
    await h.act("client", "furniture_choice", { hasFurniture: true, needsAssistance: true, roomIds: ["personal-only"] });
    await h.act("designer", "furniture_upload", h.upload(false), proof);
    const state = (await h.state())!;
    const furniture = state.stages.existing_furniture_dimensions!;
    Object.assign(furniture.rooms!.find(room => room.id === "personal-only")!.dimensions!, { status: "approved", clientConfirmedAt: AT, reviewedAt: AT });
    furniture.completedAt = AT;
    expect(projectStatusWorkflowEvidence(state, h.project.designWorkflowStages!).furniture).toBe(true);
  });
  it("requires renewed Client choice when a prior no-furniture room scope changes", async () => {
    const h = setup({ revisedScope: true }); await h.openKickoff(); await h.act("client", "furniture_choice", { hasFurniture: false });
    await h.finishMeasurements();
    const state = (await h.state())!;
    const furniture = state.stages.existing_furniture_dimensions!;
    furniture.scopeEstimateVersion = furniture.scopeEstimateVersion! - 1;
    furniture.scopeRoomFingerprints!["personal-only"] = "previous-room-geometry";
    state.stages.site_measurement!.scopeRoomFingerprints!["personal-only"] = "previous-room-geometry";
    await h.repository.saveDesignWorkflowState(h.project.id, state.version, state);
    await h.act("client", "furniture_scope_review", { mode: "update_details", expectedScopeRevision: 2, hasFurniture: false });
    const reconciled = (await h.state())!;
    expect(reconciled.stages.existing_furniture_dimensions).toMatchObject({ scopeEstimateVersion: 2,
      clientFurnitureRequest: { hasFurniture: false, respondedById: h.actors.client.id } });
    expect(reconciled.stages.site_measurement?.completedAt).toBeUndefined();
    expect(reconciled.stages.site_measurement?.scopeReconciliation?.affectedRoomIds).toEqual(["personal-only"]);
    expect(reconciled.history.slice(0, -1)).toEqual(state.history);
    await expect(assertDesignWorkflowSubmissionAllowed(h.repository, h.project.id)).rejects.toMatchObject({
      message: expect.stringContaining("Complete site measurement")
    });
    expect(projectStatusWorkflowEvidence(reconciled, h.project.designWorkflowStages!).furniture).toBe(false);
  });
  it("freezes furniture mutations after approval of the current design", async () => {
    const h = setup({ designApproved: true });
    await expect(h.act("client", "furniture_choice", { hasFurniture: false })).rejects.toMatchObject({ code: "DESIGN_APPROVAL_LOCKED" });
    expect(await h.state()).toBeNull();
    const state = await hydrateDesignWorkflowState(h.repository, h.project.id, emptyDesignWorkflowState(h.project.id));
    const { capabilities } = await requireDesignWorkflowScope(h.repository, h.actors.designer, h.project.id);
    expect(projectOperationalStage(h.stage("existing_furniture_dimensions"), state, capabilities, new Date(AT), h.actors.designer.id).availableActions).toEqual([]);
  });
  it("binds initial payment to both approved quotation and later approved drawing", async () => {
    const beforeDesign = setup();
    await expect(beforeDesign.act("super_admin", "confirm_initial_payment")).rejects.toMatchObject({ code: "DESIGN_WORKFLOW_BLOCKED" });
    const h = setup({ designApproved: true });
    await h.act("super_admin", "confirm_initial_payment");
    const state = (await h.state())!;
    expect(state).toMatchObject({ initialPaymentEstimateId: "furniture-estimate", initialPaymentEstimateVersion: 4,
      initialPaymentReviewRoundId: "furniture-post", initialPaymentDesignReviewRoundId: "furniture-design" });
    expect(await projectInitialPayment(h.repository, h.project.id, state, true, "super_admin")).toMatchObject({ status: "received", canConfirm: false });
    const staleDesign = setup({ designApproved: true, designQuoteId: "previous-quotation" });
    await expect(staleDesign.act("super_admin", "confirm_initial_payment")).rejects.toMatchObject({ code: "DESIGN_WORKFLOW_BLOCKED" });
    expect(await staleDesign.state()).toBeNull();
  });
});
