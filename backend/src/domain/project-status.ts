import { executionChoiceIntegrityIssue } from "./project-execution-choice.js";
import type { DesignSignoffView } from "../contracts/design-signoff.js";
import type { ProjectPendingAction, ProjectStatusPerson, ProjectStatusSummary } from "../contracts/project-status.js";
import type { ProjectCompletionSummary } from "./project-completion.js";
import type { ChatEstimateSource, ChatWorkflowSource } from "../repositories/project-chat.js";
import type { ProjectRecord } from "../repositories/types.js";
import { emptyDesignWorkflowState, workflowClientKickoffCompleted, workflowDesignStartAt, workflowFurnitureRoomReady, workflowIsPaused, workflowKickoffFurnitureBlocker, workflowStageHistoricalPrerequisiteBlockers, workflowSubmissionBlockers, type DesignWorkflowState } from "./design-workflow-state.js";
import { createProjectDesignWorkflow, type DesignStageType } from "./design-workflow.js";
import { projectWorkflowBlueprints } from "./project-workflow.js";
import type { Role } from "./roles.js";
import { matchesSpacePlanningCompletion, type WorkflowSpacePlanningSource } from "./workflow-space-planning.js";
import { effectiveCommercialStatus, isEstimationWorkflowVersion } from "./estimation-lifecycle.js";
import type { QuotationApprovalResolution } from "../services/quotation-approval-state.service.js";
import type { DesignerHandoffView } from "../contracts/designer-assignment.js";
import { secondaryMeasurementAssignmentReason, secondaryMeasurementDesignerIds, type SecondaryMeasurementDesigner } from "./measurement-ownership.js";

/** Approval evidence and source selection are validated by the source reader, not status labels. */
export interface ProjectStatusInput {
  designSignoff?: DesignSignoffView;
  project: Pick<ProjectRecord, "id" | "name" | "status" | "clientId" | "assignedEstimatorId" | "initiatingDesignerId" | "assignedDesignerIds" | "managerId" | "designWorkflowStages" | "completionAuthority" | "completionAuthorityVersion" | "completionDecisionId" | "estimationWorkflowVersion" | "primaryDesignerId" | "secondaryDesignerIds">;
  participants: readonly ProjectStatusPerson[];
  /** Current eligible team from the project source, independent of chat membership mirrors. */
  measurementOwners?: readonly SecondaryMeasurementDesigner[];
  estimate: ChatEstimateSource | null;
  salesOwnerIds: readonly string[];
  designAssignmentOwnerIds?: readonly string[];
  designerHandoff?: DesignerHandoffView;
  keyCollectionScheduleRequired?: boolean;
  /** Explicit status-only evidence; never a chat membership grant. */
  pendingDesignerRequests?: readonly { id: string; person: ProjectStatusPerson | null }[];
  /** estimateVersion is the immutable approved snapshot version after approval, otherwise the live version. */
  commercial: { state: "none" | "pending" | "pre_approved" | "approved" | "conflict"; estimateId: string | null; estimateVersion: number | null };
  quotationApproval?: QuotationApprovalResolution | null;
  workflow: DesignWorkflowState | null;
  design: WorkflowSpacePlanningSource | null;
  tasks: readonly ChatWorkflowSource[];
  execution?: { completion: ProjectCompletionSummary | null; hasApprovedOrder: boolean; procurementOwnerIds: readonly string[];
    pendingVendorUserIds: readonly string[]; hasCurrentProcurementItems?: boolean };
  issues?: { workflow?: boolean; furniture?: boolean; design?: boolean; execution?: boolean };
  serverNow: string;
}

const STAGES = new Map(createProjectDesignWorkflow("").map(stage => [stage.type, stage.name]));
const REVIEW_ISSUE = "Status needs review. The recorded sources are missing or inconsistent.";
const stageLabel = (key: string) => STAGES.get(key as DesignStageType) ?? ({
  estimate_preparation: "Estimate preparation", estimate_internal_review: "Internal estimate review",
  estimate_submission: "Estimate submission", estimate_approval: "Estimate approval",
  initial_payment: "Initial-payment confirmation", execution: "Project execution",
  purchase_order: "Purchase order", vendor_work: "Vendor work",
  client_vendor_review: "Client work review", site_execution: "Site completion",
  client_completion: "Client completion review", final_completion: "Final project completion"
}[key] ?? "Project status");
const recordedDate = (date: string | Date | null | undefined): string | null => {
  if (!date) return null;
  const parsed = date instanceof Date ? date : new Date(date);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : null;
};

/** Viewer-independent, read-only projection. Participant membership has already been authorized. */
export function deriveProjectStatus(input: ProjectStatusInput): ProjectStatusSummary {
  const { project, estimate, commercial } = input;
  const pendingDesignerRequests = input.pendingDesignerRequests ?? [];
  const lifecycle = isEstimationWorkflowVersion(estimate?.estimation?.workflowVersion) ? estimate!.estimation! : null;
  const quotation = lifecycle?.workflowVersion === 3 ? lifecycle : null;
  const quotationApproval = quotation ? input.quotationApproval ?? null : null;
  const approval = quotation ? quotationApproval?.currentQuotationApproval : lifecycle?.finalApproval ?? lifecycle?.preApproval;
  const result: ProjectStatusSummary = {
    projectId: project.id, projectName: project.name, projectStatus: project.status,
    ...(input.designSignoff ? { designSignoff: input.designSignoff } : {}),
    serverNow: input.serverNow, state: "active", currentStage: null, pendingActions: [], issue: null
  };
  const peopleById = new Map(input.participants.map(person => [person.id, person]));
  const people = (roles: Role | readonly Role[], ids: readonly (string | null | undefined)[]): ProjectStatusPerson[] =>
    [...new Set(ids)].flatMap(id => {
      const person = id ? peopleById.get(id) : undefined;
      return person && (Array.isArray(roles) ? roles.includes(person.role) : person.role === roles)
        ? [{ id: person.id, name: person.name, role: person.role }] : [];
    }).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const salesCandidates = [...new Set(input.salesOwnerIds.filter(Boolean))];
  const salesIds = project.assignedEstimatorId ? [project.assignedEstimatorId] : salesCandidates.length === 1 ? salesCandidates : [];
  const designerIds = quotation ? [project.primaryDesignerId, ...(project.secondaryDesignerIds ?? [])] : [...project.assignedDesignerIds, project.initiatingDesignerId];
  const clientIds = [project.clientId];
  const add = (key: string, source: string, action: string, role: Role, ids: readonly (string | null | undefined)[], extra: Partial<Pick<ProjectPendingAction, "state" | "scheduledAt" | "deadlineAt" | "blocker" | "stageLabel">> = {}, eligibleRoles: readonly Role[] = [role], resolvedPeople?: readonly ProjectStatusPerson[]) => {
    const assigned = resolvedPeople ? [...resolvedPeople] : people(eligibleRoles, ids);
    const item: ProjectPendingAction = {
      id: `${project.id}:${source}`, stageKey: key, stageLabel: stageLabel(key), action,
      state: assigned.length ? "pending" : "unassigned", responsibleRole: role, people: assigned,
      scheduledAt: null, deadlineAt: null, blocker: assigned.length ? null : "Assignment needed.", ...extra
    };
    result.pendingActions.push(item);
    result.currentStage ??= { key, label: item.stageLabel };
  };
  const unavailable = (key: string) => {
    result.state = "unavailable";
    result.currentStage = { key, label: stageLabel(key) };
    result.issue = REVIEW_ISSUE;
    return result;
  };
  const finish = (): ProjectStatusSummary => {
    const handoff = input.designerHandoff;
    if (result.state !== "unavailable" && handoff?.initialEstimateApproved && project.status !== "completed") {
      if (pendingDesignerRequests.length) add("space_planning_tentative_look_feel", "designer-assignment:decision",
        pendingDesignerRequests.length === 1 ? "Respond to the Designer assignment request." : "Respond to the Designer assignment requests.", "designer", [],
        { state: "pending", blocker: "Awaiting Designer acceptance." }, ["designer"],
        [...new Map(pendingDesignerRequests.flatMap(request => request.person ? [[request.person.id, request.person] as const] : [])).values()]
          .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)));
      if (handoff.state === "awaiting_client_schedule") add("key_collection", "keys:schedule", "Confirm the key collection appointment.", "client", clientIds);
      if (handoff.appointment && !handoff.appointment.receivedAt && !handoff.appointment.completedAt) {
        const receipt = result.pendingActions.find(action => action.id === `${project.id}:keys:receipt`);
        const details = { deadlineAt: handoff.appointment.deadlineAt, ...(handoff.blockers.length ? { state: "blocked" as const, blocker: handoff.blockers.join(" ") } : {}) };
        if (receipt) Object.assign(receipt, details, { people: handoff.designer ? [{ ...handoff.designer, role: "designer" }] : [] });
        else add("key_collection", "keys:receipt", "Collect the keys and confirm receipt.", "designer", [], details, ["designer"], handoff.designer ? [{ ...handoff.designer, role: "designer" }] : []);
      }
    }
    if (result.state !== "unavailable" && result.state !== "paused") {
      result.state = !result.pendingActions.length
        ? project.status === "completed" ? "completed" : "no_pending"
        : result.pendingActions.every(action => action.state === "scheduled") ? "scheduled" : "active";
    }
    if (result.state !== "unavailable" && project.status === "on_hold") {
      result.state = "paused";
      result.issue = "The project is on hold.";
    }
    return result;
  };

  if (!recordedDate(input.serverNow) || commercial.state === "conflict" ||
      (estimate?.projectId && estimate.projectId !== project.id) ||
      commercial.estimateId !== (estimate?.id ?? null) ||
      (isEstimationWorkflowVersion(project.estimationWorkflowVersion) && estimate && !lifecycle) ||
      (lifecycle && project.estimationWorkflowVersion !== lifecycle.workflowVersion) ||
      (estimate && commercial.estimateVersion !== (lifecycle ? approval?.estimateVersion ?? estimate.version : commercial.state === "approved" ? Math.max(1, estimate.version - 1) : estimate.version))) return unavailable("estimate_approval");

  const pendingQuotationRevision = Boolean(quotation?.preApproval && quotationApproval?.requiresClientReapproval &&
    ["revision_draft", "revision_pending_client", "revision_changes_requested"].includes(quotationApproval.quotationApprovalState));
  if (project.completionAuthority === "vendor_client" && commercial.state !== "approved" && !quotationApproval?.currentQuotationApproved && !pendingQuotationRevision &&
      (input.execution?.hasApprovedOrder || input.participants.some(person => person.role === "vendor"))) return unavailable("estimate_approval");

  if (quotation && !quotationApproval?.currentQuotationApproved) {
    if (!quotation.preApproval) {
      if (quotation.status === "sent_to_client") {
        add("estimate_approval", `estimate:${estimate!.id}:quotation-review`, "Review and approve the pre-design quotation or request changes.", "client", clientIds);
      } else {
        add("estimate_preparation", `estimate:${estimate!.id}:prepare-quotation`, "Prepare the pre-design quotation, approve its price, and send it to the Client.", "estimator_sales", salesIds);
      }
      return finish();
    }
    if (!quotationApproval || quotationApproval.quotationApprovalState === "source_issue") return unavailable("estimate_approval");
    if (quotationApproval.quotationApprovalState === "revision_pending_client") {
      add("estimate_approval", `estimate:${estimate!.id}:quotation-review`, "Review and approve the Designer-revised quotation or request changes.", "client", clientIds);
    } else if (quotation.preApproval) {
      if (!project.primaryDesignerId && !pendingDesignerRequests.length) {
        add("estimate_internal_review", `estimate:${estimate!.id}:assign-primary`, "Assign the primary Designer to revise the quotation.", "super_admin", input.participants.filter(person => person.role === "super_admin").map(person => person.id));
      } else if (project.primaryDesignerId) {
        add("estimate_preparation", `estimate:${estimate!.id}:revise-quotation`, "Revise the quotation and submit it to the Client for post-design approval.", "designer", [project.primaryDesignerId]);
      }
    }
    return finish();
  }

  if (commercial.state !== "approved" && commercial.state !== "pre_approved") {
    const status = estimate ? effectiveCommercialStatus(estimate) : "draft";
    if (commercial.state === "pending") {
      if (status !== "sent_to_client") return unavailable("estimate_approval");
      add("estimate_approval", `estimate:${estimate!.id}:client-review`, "Review and approve the submitted estimate or request changes.", "client", clientIds);
    } else if (["draft", "client_changes_requested", "designer_changes_requested"].includes(status)) {
      add("estimate_preparation", `estimate:${estimate?.id ?? "new"}:prepare`, status === "draft" ? "Prepare and submit the estimate." : "Revise the returned estimate and submit it again.", "estimator_sales", salesIds);
    } else if (status === "pending_manager_assignment") {
      add("estimate_internal_review", `estimate:${estimate!.id}:assign-review`, "Assign a Designer to review the estimate.", "design_manager", [estimate!.assignedManagerId ?? project.managerId]);
    } else if (status === "pending_designer_approval") {
      add("estimate_internal_review", `estimate:${estimate!.id}:designer-review`, "Review the estimate and approve it or request corrections.", "designer", [estimate!.assignedDesignerId]);
    } else if (status === "ready_for_client") {
      add("estimate_submission", `estimate:${estimate!.id}:submit`, "Submit the estimate to the Client for approval.", "estimator_sales", salesIds);
    } else return unavailable("estimate_approval");
    return finish();
  }
  if (!estimate || estimate.status !== "client_approved") return unavailable("estimate_approval");
  const workflowEnabled = Boolean(project.designWorkflowStages?.length);
  const addDesignAssignment = () => {
    if (pendingDesignerRequests.length) return;
    const source = `estimate:${estimate.id}:assign-design`;
    if (!result.pendingActions.some(action => action.id === `${project.id}:${source}`)) {
      add("space_planning_tentative_look_feel", source, "Assign a Designer to prepare the Design plan.", "admin", input.designAssignmentOwnerIds ?? []);
    }
  };
  const designAssignmentPending = estimate.designPlanStatus === "pending_assignment";
  const invalidDesignSource = Boolean(input.issues?.design || input.design?.sourceIssue || input.design && (input.design.estimateId !== estimate.id || input.design.designPlanVersion !== estimate.designPlanVersion));
  const workflow = workflowEnabled || lifecycle ? input.workflow ?? emptyDesignWorkflowState(project.id) : emptyDesignWorkflowState(project.id);
  if (workflowEnabled && input.issues?.workflow) return unavailable("internal_kickoff");
  if (workflowEnabled && (workflow.projectId !== project.id ||
      !lifecycle && (workflow.initialPaymentEstimateId && workflow.initialPaymentEstimateId !== estimate.id ||
      workflow.initialPaymentEstimateVersion !== undefined && workflow.initialPaymentEstimateVersion !== commercial.estimateVersion))) return unavailable("initial_payment");
  if (lifecycle) {
    if (!lifecycle.preApproval || !recordedDate(workflowDesignStartAt(workflow))) return unavailable("internal_kickoff");
    const final = lifecycle.finalApproval;
    const effectiveApproval = quotation ? quotationApproval?.currentQuotationApproval : final;
    const designApproval = quotation ? quotation.designApproval : final;
    const designReviewRoundId = quotation ? quotation.designApproval?.reviewRoundId : final?.designReviewRoundId;
    if (designApproval && (quotation && quotation.designApproval?.estimateReviewRoundId !== effectiveApproval?.reviewRoundId ||
        invalidDesignSource || !input.design?.readyForCompletion || input.design.reviewRoundId !== designReviewRoundId ||
        input.design.designPlanVersion !== designApproval.designPlanVersion)) return unavailable("space_planning_tentative_look_feel");
  }
  if (!lifecycle && workflowEnabled && !workflow.initialPaymentAt) {
    const financeHeads = input.participants.filter(person => person.role === "finance_head");
    const superAdmins = input.participants.filter(person => person.role === "super_admin");
    add("initial_payment", "initial-payment", "Record confirmation that the initial payment was received.", financeHeads.length ? "finance_head" : "super_admin", [...financeHeads, ...superAdmins].map(person => person.id), {}, ["finance_head", "super_admin"]);
    if (designAssignmentPending) {
      if (invalidDesignSource) return unavailable("space_planning_tentative_look_feel");
      addDesignAssignment();
    }
    return finish();
  }
  if (!lifecycle && workflowEnabled && !recordedDate(workflow.initialPaymentAt)) return unavailable("initial_payment");
  if (workflowEnabled && project.designWorkflowStages && (project.designWorkflowStages.length !== 6 || new Set(project.designWorkflowStages.map(stage => stage.type)).size !== 6 || project.designWorkflowStages.some(stage => !STAGES.has(stage.type)))) return unavailable("internal_kickoff");

  const internal = workflow.stages.internal_kickoff ?? {};
  const kickoff = workflow.stages.client_kickoff ?? {};
  const keys = workflow.stages.key_collection ?? {};
  const measurement = workflow.stages.site_measurement ?? {};
  const furniture = workflow.stages.existing_furniture_dimensions ?? {};
  const planning = workflow.stages.space_planning_tentative_look_feel ?? {};
  for (const [key, stage] of Object.entries(workflow.stages)) {
    if (stage?.completedAt && (!recordedDate(stage.completedAt) || Date.parse(stage.completedAt) > Date.parse(input.serverNow) || workflowStageHistoricalPrerequisiteBlockers(workflow, key as DesignStageType, stage.completedAt).length)) return unavailable(key);
  }
  if (furniture.rooms && (input.issues?.furniture || furniture.scopeEstimateId && furniture.scopeEstimateId !== estimate.id || furniture.scopeEstimateVersion !== undefined && furniture.scopeEstimateVersion !== (lifecycle?.designScopeRevision ?? commercial.estimateVersion))) return unavailable("existing_furniture_dimensions");
  if (furniture.completedAt && (!furniture.acceptedAt || !furniture.rooms || furniture.scopeReturn || !furniture.noExistingFurniture && furniture.rooms.some(room => !workflowFurnitureRoomReady(furniture, room)))) return unavailable("existing_furniture_dimensions");
  if (workflowEnabled && planning.completedAt) {
    const planningStageId = project.designWorkflowStages?.find(stage => stage.type === "space_planning_tentative_look_feel")?.id;
    const approval = planning.spacePlanningApproval;
    const matchingEvents = workflow.history.filter(event => event.action === "space_planning_complete" && event.stageId === planningStageId && event.at === planning.completedAt);
    const confirmation = matchingEvents[0];
    if (!approval || matchingEvents.length !== 1 || !matchesSpacePlanningCompletion(confirmation!, approval, planning.completedAt, project.clientId ?? undefined)) return unavailable("space_planning_tentative_look_feel");
  }
  const isPaused = workflowIsPaused(workflow);
  let current: DesignStageType = "space_planning_tentative_look_feel";
  if (workflowEnabled) {
    if (!internal.completedAt) current = "internal_kickoff";
    else if (!workflowClientKickoffCompleted(workflow)) current = "client_kickoff";
    else if (!keys.completedAt || !keys.handedOverAt || !keys.receivedAt) current = "key_collection";
    else if (!measurement.completedAt) current = "site_measurement";
    else if (!furniture.completedAt) current = "existing_furniture_dimensions";
  }
  result.currentStage = { key: current, label: stageLabel(current) };

  function addClientFurnitureActions(stage: DesignStageType): boolean {
    const request = furniture.clientFurnitureRequest;
    if (request?.hasFurniture == null || furniture.scopeReturn) {
      add(stage, "furniture:choice", "Confirm whether you have existing furniture.", "client", clientIds);
      return true;
    }
    const pendingRooms = (furniture.rooms ?? []).filter(room => room.required && !workflowFurnitureRoomReady(furniture, room));
    for (const room of pendingRooms) {
      if (room.dimensions?.status === "pending") add(stage, `furniture:${room.id}:review`, "Review the submitted furniture dimensions.", "client", clientIds);
      else if (!room.dimensions || room.dimensions.status === "changes_requested") add(stage, `furniture:${room.id}:submit`, "Provide or resubmit the existing-furniture dimensions.", request.needsAssistance ? "designer" : "client", request.needsAssistance ? designerIds : clientIds);
      else return false;
    }
    return pendingRooms.length > 0;
  }

  if (current === "internal_kickoff") {
    add(current, "internal-kickoff:complete", "Complete Internal Kick off after acknowledging the Sales to Design handoff.", "designer", designerIds);
  } else if (current === "client_kickoff") {
    const furnitureBlocker = workflowKickoffFurnitureBlocker(workflow, project.designWorkflowStages?.find(stage => stage.type === "existing_furniture_dimensions")?.id);
    if (executionChoiceIntegrityIssue(workflow)) return unavailable(current);
    if (!workflow.executionChoice) {
      if (input.designerHandoff?.initialEstimateApproved === false) return unavailable(current);
      add(current, "client-kickoff:execution-choice", "Choose an execution option before Client kickoff.", "client", clientIds);
    } else if (!kickoff.requestedAt) add(current, "client-kickoff:request", "Request Client Kick off.", "designer", designerIds);
    else if (!kickoff.scheduledAt) add(current, "client-kickoff:schedule", "Choose a date for Client Kick off.", "client", clientIds);
    else {
      const scheduledAt = recordedDate(kickoff.scheduledAt);
      if (!scheduledAt) return unavailable(current);
      const future = Date.parse(scheduledAt) > Date.parse(input.serverNow);
      if (future || !furnitureBlocker) add(current, "client-kickoff:complete", future ? "Client Kick off is scheduled." : "Confirm Client Kick off is complete.", "client", clientIds, { scheduledAt, ...(future ? { state: "scheduled" as const, blocker: furnitureBlocker } : {}) });
    }
    if (workflow.executionChoice && furnitureBlocker && !addClientFurnitureActions(current)) return unavailable(current);
  } else if (current === "key_collection") {
    if (!input.keyCollectionScheduleRequired || keys.appointment || keys.handedOverAt || keys.receivedAt) {
      if (!keys.handedOverAt) add(current, "keys:handover", "Confirm that the keys have been handed over.", "client", clientIds);
      if (!keys.receivedAt) add(current, "keys:receipt", "Confirm receipt of the keys.", "designer", designerIds);
    }
    if (keys.handedOverAt && keys.receivedAt && !keys.completedAt) return unavailable(current);
  } else if (current === "site_measurement" && !isPaused) {
    if (project.estimationWorkflowVersion === 3) {
      const ids = new Set(secondaryMeasurementDesignerIds(project));
      const owners = (input.measurementOwners ?? input.participants).filter(person => ids.has(person.id) && person.role === "designer")
        .filter((person, index, all) => all.findIndex(candidate => candidate.id === person.id) === index)
        .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
      if (owners.length) add(current, "measurement:complete", "Complete the site measurement and upload the site photos or videos.", "designer", [], {}, ["designer"], owners);
      else add(current, "measurement:assign-secondary", secondaryMeasurementAssignmentReason(project), "designer", [project.primaryDesignerId], { blocker: secondaryMeasurementAssignmentReason(project) });
    } else if (!measurement.assignedDesignerId) add(current, "measurement:assign", "Assign a project Designer to complete the site measurement.", "designer", designerIds);
    else add(current, "measurement:complete", "Complete the site measurement and upload the site photos or videos.", "designer", project.assignedDesignerIds.includes(measurement.assignedDesignerId) ? [measurement.assignedDesignerId] : []);
  } else if (current === "existing_furniture_dimensions") {
    if (input.issues?.furniture) return unavailable(current);
    if (quotation) {
      if (!addClientFurnitureActions(current)) return unavailable(current);
    } else if (!furniture.rooms || furniture.scopeReturn) {
      add(current, "furniture:prepare", furniture.scopeReturn ? "Revise and resubmit the existing-furniture requirements and dimensions." : "Declare existing-furniture requirements and submit the dimensions.", "designer", designerIds);
    } else if (!furniture.acceptedAt) {
      add(current, "furniture:requirements-review", furniture.requirementsSubmissionEventId ? "Review the existing-furniture requirements and dimensions." : "Review and accept the existing-furniture requirements.", "client", clientIds);
    } else {
      for (const room of furniture.rooms.filter(room => room.required)) {
        if (workflowFurnitureRoomReady(furniture, room)) continue;
        if (room.dimensions?.status === "pending") add(current, `furniture:${room.id}:review`, "Review the submitted furniture dimensions.", "client", clientIds);
        else if (!room.dimensions || room.dimensions.status === "changes_requested") {
          // Supported separate-submission path allows either the Client or project Designer to provide dimensions.
          add(current, `furniture:${room.id}:submit-client`, "Provide or resubmit the outstanding furniture dimensions.", "client", clientIds);
          add(current, `furniture:${room.id}:submit-designer`, "Provide or resubmit the outstanding furniture dimensions for the Client.", "designer", designerIds);
        } else return unavailable(current);
      }
      if (!result.pendingActions.length) return unavailable(current);
    }
  }

  if (isPaused) {
    add("site_measurement", "measurement:restore-access", "Confirm that site access has been restored.", "client", clientIds, { blocker: "The workflow is paused while site access is unavailable." });
    result.state = "paused";
  }
  // Assignment can proceed as soon as the commercial approval is recorded;
  // preparation/upload still follows the stage prerequisites below.
  if (designAssignmentPending) {
    if (invalidDesignSource) return unavailable("space_planning_tentative_look_feel");
    addDesignAssignment();
  }

  const designCanUpload = !isPaused && workflowSubmissionBlockers(workflow, undefined, "upload").length === 0;
  const designActive = current === "space_planning_tentative_look_feel" || designCanUpload;
  if (designActive) {
    const design = input.design;
    const designStatus = estimate.designPlanStatus;
    if (invalidDesignSource) return unavailable("space_planning_tentative_look_feel");
    if (!workflowEnabled && !designStatus) {
      if (design || input.tasks.length) return unavailable("space_planning_tentative_look_feel");
      result.currentStage = null;
      return finish();
    }
    const key = "space_planning_tentative_look_feel";
    if (!designStatus || designStatus === "pending_assignment") {
      addDesignAssignment();
    } else if (["assigned", "in_progress", "changes_requested"].includes(designStatus)) {
      if (!design || design.entryBlockingReasons.length) return unavailable(key);
      if (!isPaused) add(key, `estimate:${estimate.id}:prepare-design`, designStatus === "changes_requested" ? "Revise the Design plan and submit it again for Client review." : design.reviewStatus === "draft_renders" ? "Create and submit final renders for Client review." : current === "existing_furniture_dimensions" ? "Prepare and upload the Design plan while furniture confirmation is in progress." : "Prepare and submit the Design plan for Client review.", "designer", [estimate.designPlanDesignerId]);
    } else if (designStatus === "ready_for_client") {
      const layoutReview = design?.reviewStatus === "awaiting_client_layout_review";
      const submittedAt = layoutReview ? design?.layoutSubmittedAt : design?.submittedAt;
      if (!design || (!layoutReview && design.reviewStatus !== "awaiting_client_render_approval") || !recordedDate(submittedAt) ||
        Date.parse(submittedAt!) > Date.parse(input.serverNow) || design.entryBlockingReasons.length) return unavailable(key);
      if (current === key) result.currentStage = null;
      const stageLabel = layoutReview ? "Awaiting Client layout review" : "Awaiting Client render review";
      add(key, `estimate:${estimate.id}:design-review:${design.reviewRoundId}`, `${stageLabel}.`, "client", clientIds, { stageLabel });
    } else if (designStatus === "approved") {
      if (!design?.readyForCompletion || design.portalApproverId !== undefined && design.portalApproverId !== project.clientId) return unavailable(key);
      if (design.submittedAt) result.currentStage = null;
      else if (planning.completedAt && (planning.spacePlanningApproval?.estimateId !== estimate.id || planning.spacePlanningApproval.designPlanVersion !== design.designPlanVersion || planning.spacePlanningApproval.reviewRoundId !== design.reviewRoundId)) return unavailable(key);
    } else return unavailable(key);
  }

  if (project.status !== "completed" && estimate.designPlanStatus === "approved" && input.design?.readyForCompletion && !input.designSignoff?.procurementAllowed) {
    const earlierActions = result.pendingActions;
    result.pendingActions = [];
    result.currentStage = null;
    if (input.designSignoff?.state === "awaiting_designer_renders") {
      if (!isPaused) add("space_planning_tentative_look_feel", `design:${input.design.reviewRoundId}:prepare-renders`,
        "Create and submit final renders for Client review.", "designer", [estimate.designPlanDesignerId], { stageLabel: "Designer to submit renders" });
    } else if (input.designSignoff?.state === "awaiting_client_signoff") {
      add("space_planning_tentative_look_feel", `design:${input.design.reviewRoundId}:client-signoff`,
        "Awaiting Client signoff on the approved design.", "client", clientIds, { stageLabel: "Awaiting Client signoff" });
    } else {
      add("space_planning_tentative_look_feel", `design:${input.design.reviewRoundId}:designer-signoff`,
        "Sign off the Client-approved design before Procurement proceeds.", "designer", [estimate.designPlanDesignerId],
        { blocker: input.designSignoff?.blockers.map(item => item.message).join(" ") || "Awaiting designer signoff." });
    }
    result.pendingActions.push(...earlierActions);
    return finish();
  }

  if (lifecycle?.workflowVersion === 2 && !lifecycle.finalApproval) {
    if (estimate.designPlanStatus === "approved" && input.design?.readyForCompletion) {
      if (lifecycle.approvedDesignScopeRevision !== lifecycle.designScopeRevision) {
        add("space_planning_tentative_look_feel", `estimate:${estimate.id}:reconcile-design`, "Reconcile the Design plan with the revised estimate scope and obtain approval again.", "designer", [estimate.designPlanDesignerId]);
      } else if (lifecycle.status === "sent_to_client") {
        add("estimate_approval", `estimate:${estimate.id}:final-review`, "Review and approve the final estimate or request changes.", "client", clientIds);
      } else if (["draft", "designer_changes_requested", "client_changes_requested", "ready_for_client"].includes(lifecycle.status)) {
        add("estimate_submission", `estimate:${estimate.id}:final-submit`, "Complete the final estimate and submit it to the Client for approval.", "designer", [estimate.designPlanDesignerId]);
      } else if (lifecycle.status === "pending_manager_assignment") {
        add("estimate_internal_review", `estimate:${estimate.id}:assign-review`, "Assign a Designer to review the final estimate.", "design_manager", [estimate.assignedManagerId ?? project.managerId]);
      } else if (lifecycle.status === "pending_designer_approval") {
        add("estimate_internal_review", `estimate:${estimate.id}:designer-review`, "Review the final estimate and approve it or request corrections.", "designer", [estimate.assignedDesignerId]);
      } else return unavailable("estimate_approval");
    }
    if (input.execution?.hasCurrentProcurementItems) add("purchase_order", "purchase-order:prepare", "Prepare procurement and obtain internal approvals while final estimation is in progress.", "procurement", input.execution.procurementOwnerIds);
    if (workflowEnabled && !internal.calendarAcceptedAt) add("internal_kickoff", "internal-kickoff:calendar", "Accept the Internal Kick off calendar meeting.", "estimator_sales", [project.assignedEstimatorId]);
    return finish();
  }

  if (estimate.designPlanStatus === "approved" && input.design?.readyForCompletion) {
    if (input.issues?.execution) return unavailable("execution");
    if (project.completionAuthority !== "vendor_client" && input.execution?.hasCurrentProcurementItems) {
      const earlierActions = result.pendingActions;
      result.pendingActions = [];
      result.currentStage = null;
      add("purchase_order", "purchase-order:prepare", "Review section totals and send the project purchase order request to Super Admin.",
        "procurement", input.execution.procurementOwnerIds);
      result.pendingActions.push(...earlierActions);
      return finish();
    }
    if (project.completionAuthority === "vendor_client") {
      const completion = input.execution?.completion;
      if (!completion || completion.projectId !== project.id || completion.projectName !== project.name ||
          completion.projectStatus !== project.status || completion.completionAuthorityVersion !== project.completionAuthorityVersion ||
          completion.estimateSource.estimateId !== estimate.id || completion.estimateSource.estimateVersion !== commercial.estimateVersion ||
          completion.completedAt !== null && !recordedDate(completion.completedAt) ||
          (project.status === "completed") !== Boolean(completion.completedAt) ||
          (project.status === "completed") !== Boolean(completion.completionDecisionId) ||
          completion.completionDecisionId !== (project.completionDecisionId ?? null) ||
          completion.readyForCompletion && completion.pendingOwner !== "super_admin") return unavailable("execution");
      if (project.status === "completed") {
        result.pendingActions = [];
        result.currentStage = null;
        return finish();
      }
      // Keep outstanding design acknowledgements visible, with the active
      // purchase-order or vendor decision first once Design is approved.
      const earlierActions = result.pendingActions;
      result.pendingActions = [];
      result.currentStage = null;
      const owner = completion.pendingOwner;
      if (owner === "none") return unavailable("execution");
      if (owner === "procurement") {
        add("purchase_order", "purchase-order:prepare", completion.blockers.some(blocker => blocker.code === "ORDER_PENDING")
          ? "Revise and submit the purchase order for approval." : "Create purchase orders or record a scope decision for uncovered approved items.",
        "procurement", input.execution?.procurementOwnerIds ?? []);
      } else if (owner === "super_admin") {
        if (completion.readyForCompletion) add("final_completion", "project:complete", "Review the accepted work and mark the project complete.", "super_admin", input.participants.filter(person => person.role === "super_admin").map(person => person.id));
        else if (completion.blockers.some(blocker => blocker.code === "ORDER_PENDING")) add("purchase_order", "purchase-order:approve", "Review the submitted purchase order and approve it or request changes.", "super_admin", input.participants.filter(person => person.role === "super_admin").map(person => person.id));
        else if (completion.blockers.some(blocker => blocker.code === "PROJECT_NOT_ACTIVE")) add("execution", "project:resume", "Resolve the project hold before final completion.", "super_admin", input.participants.filter(person => person.role === "super_admin").map(person => person.id));
        else return unavailable("execution");
      } else if (owner === "vendor") {
        if (!completion.approvedOrders.length || completion.vendorWork.pendingAssignments < 1) return unavailable("vendor_work");
        const vendorIds = input.execution?.pendingVendorUserIds ?? [];
        add("vendor_work", "vendor-work:deliver", "Update and submit the assigned work with any supporting images.", "vendor", vendorIds,
          vendorIds.length ? {} : { blocker: "Invite an active user for the assigned Vendor." });
      } else if (owner === "site_manager") {
        add("site_execution", "site-completion:submit", "Update site progress to 100% and send completion to the Client.",
          "site_manager", input.tasks.filter(task => task.kind === "site_execution" && task.assigneeRole === "site_manager")
            .map(task => task.assigneeUserId));
      } else if (owner === "client") {
        if (completion.siteCompletion?.status === "pending_client") {
          add("client_completion", "site-completion:client-review", "Review the Site Manager completion and accept it or request changes.", "client", clientIds);
        } else {
          if (completion.vendorWork.openReviews < 1) return unavailable("client_vendor_review");
          add("client_vendor_review", "vendor-work:client-review", "Review submitted Vendor work and approve it or request changes.", "client", clientIds);
        }
      }
      result.pendingActions.push(...earlierActions);
      const primary = result.pendingActions[0];
      result.currentStage = primary ? { key: primary.stageKey, label: primary.stageLabel } : null;
      return finish();
    }
    if (!project.completionAuthority && project.status !== "completed") return unavailable("execution");
    let blueprints: ReturnType<typeof projectWorkflowBlueprints>;
    try { blueprints = projectWorkflowBlueprints({ estimateId: estimate.id, estimateVersion: commercial.estimateVersion!, lineItems: estimate.lineItems }); }
    catch { return unavailable("execution"); }
    const tasks = input.tasks.filter(task => task.kind !== "design_plan_upload" && !task.preparationOnly);
    const matchesBlueprint = (task: ChatWorkflowSource, blueprint: (typeof blueprints)[number]) => blueprint.kind === task.kind && blueprint.assigneeRole === task.assigneeRole && blueprint.sourceSectionId === task.sourceSectionId && blueprint.sourceLineItemKey === task.sourceLineItemKey;
    if (new Set(tasks.map(task => task.id)).size !== tasks.length || blueprints.some(blueprint => tasks.filter(task => matchesBlueprint(task, blueprint)).length !== 1) || tasks.some(task => task.projectId !== project.id || task.estimateId !== estimate.id || task.designPlanVersion !== input.design!.designPlanVersion || !["open", "in_progress", "completed"].includes(task.status ?? "") || !blueprints.some(blueprint => matchesBlueprint(task, blueprint)))) return unavailable("execution");
    for (const task of [...tasks].sort((a, b) => a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id))) {
      if (task.status === "completed") continue;
      const action = { procurement: "Prepare and complete procurement for the approved project.", finance: "Establish and complete the approved project budget controls.", site_execution: "Coordinate and complete site execution.", trade_execution: "Complete the assigned trade work." }[task.kind as Exclude<ChatWorkflowSource["kind"], "design_plan_upload">];
      add("execution", `task:${task.id}`, action, task.assigneeRole, [task.assigneeUserId], { deadlineAt: recordedDate(task.dueAt) });
    }
  }
  // An outstanding calendar acceptance remains visible, but the current stage's
  // action stays first when later work has already started.
  if (workflowEnabled && !internal.calendarAcceptedAt) add("internal_kickoff", "internal-kickoff:calendar", "Accept the Internal Kick off calendar meeting.", "estimator_sales", [project.assignedEstimatorId]);
  const primary = result.pendingActions[0];
  result.currentStage = primary ? { key: primary.stageKey, label: primary.stageLabel } : null;
  return finish();
}
