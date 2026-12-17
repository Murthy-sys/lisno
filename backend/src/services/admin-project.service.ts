import { salesEvidence } from "../domain/sales-evidence.js";
import { INITIATION_NEXT_ACTION_LABELS, type InitiationNextActionType, type LeadTemperature, type ProjectInitiationMetadata } from "../contracts/project-initiation.js";
import { LEAD_NEXT_ACTION_MAX_DAYS_AHEAD } from "../contracts/lead-follow-up.js";
import { indiaLocalDate } from "../domain/chat-hours.js";
import { addIndiaDays } from "../domain/lead-follow-up.js";
import { initiationNextActionTypeSchema, leadSiteColumnsShape, validateProjectInitiationIntake } from "../domain/project-initiation-metadata.js";
import { z } from "zod";
import type { ProjectClientInvitationService } from "./project-client-invitation.service.js";
import type { ProjectClientInvitationSummary } from "../domain/project-client-invitations.js";
import { createProjectDesignWorkflow } from "../domain/design-workflow.js";
import { createHash, randomUUID } from "node:crypto";

import { normalizeEmail } from "../domain/email.js";
import { isReservedDemoEmail, isReservedDevelopmentDemoIdentity } from "../domain/demo-identities.js";
import { confirmedCity } from "../domain/procurement-city.js";
import { ApiError } from "../middleware/errors.js";
import type {
  AdminProjectListInput,
  AdminProjectPage,
  AdminProjectSummary,
  AppRepository,
  EstimatorOption,
  PageResult,
  PaginationInput,
  ProjectRecord
} from "../repositories/types.js";
import type { AuditService } from "./audit.service.js";
import { newLeadStageTransition } from "./lead.service.js";
import { recalculateLeadHealth } from "./lead-health.service.js";
import type { PublicUser } from "./auth.service.js";
import { forbidden, requireActor, type Clock } from "./workflow.js";

export interface InitiateAdminProjectInput extends ProjectInitiationMetadata {
  initiationKey?: string;
  clientName: string;
  clientEmail: string;
  clientMobile: string;
  projectName: string;
  location?: string;
  cityName?: string | null;
  propertyType: string;
  source?: string;
  budgetMin?: number;
  budgetMax?: number;
  /** Required at creation; null exists only on leads saved before temperature was captured. */
  leadTemperature: LeadTemperature;
  /** Builder / project name, stored in the lead's existing `builder` column. */
  builder?: string | null;
  /** Carpet area in square feet, stored in the lead's existing `areaSqft` column. */
  areaSqft?: number | null;
  /** The lead's first next action; its label is stored on the lead. */
  nextActionType: InitiationNextActionType;
  /** ISO instant whose Asia/Kolkata date is today to today + 7 days. */
  nextActionAt: string;
  estimatorId?: string;
  salesManagerId?: string;
  /** Legacy compatibility field; initiation leaves the Project Manager unassigned. */
  projectManagerDefaultVersion?: number;
}

export interface SalesManagerOption {
  id: string;
  name: string;
  email: string;
  title?: string;
}

export interface AdminProjectService {
  list(actor: PublicUser, input: AdminProjectListInput): Promise<AdminProjectPage>;
  get(actor: PublicUser, projectId: string): Promise<AdminProjectSummary>;
  estimators(actor: PublicUser, search: string, pagination: PaginationInput): Promise<PageResult<EstimatorOption>>;
  salesManagers(actor: PublicUser, search: string, pagination: PaginationInput): Promise<PageResult<SalesManagerOption>>;
  initiate(actor: PublicUser, input: InitiateAdminProjectInput): Promise<AdminProjectSummary & { clientInvitation?: ProjectClientInvitationSummary }>;
}

export function createAdminProjectService(
  repository: AppRepository,
  audit: AuditService,
  clock: Clock,
  clientInvitations?: ProjectClientInvitationService
): AdminProjectService {
  const readActor = async (actor: PublicUser) => {
    const stored = await requireActor(repository, actor);
    if (stored.role !== "admin" && stored.role !== "super_admin") forbidden();
    return stored;
  };

  return {
    async list(actor, input) {
      return repository.pageAdminProjects(await readActor(actor), input);
    },

    async get(actor, projectId) {
      const summary = await repository.findAdminProject(await readActor(actor), projectId);
      if (!summary) notFound();
      return summary;
    },

    async estimators(actor, search, pagination) {
      await readActor(actor);
      return repository.pageActiveEstimatorOptions(search, pagination);
    },

    async salesManagers(actor, search, pagination) {
      const stored = await requireActor(repository, actor);
      if (!["admin", "super_admin", "estimator_sales"].includes(stored.role)) forbidden();
      const page = await repository.pageUsers(
        { active: true, visibleRoles: ["admin"], search }, pagination
      );
      return {
        total: page.total,
        items: page.items.map(({ id, name, email, title }) => ({
          id, name, email, ...(title ? { title } : {})
        }))
      };
    },

    async initiate(actor, input) {
      const { initiationKey, ...projectInput } = input;
      const { metadata, site, nextActionType } = validateInitiationIntake(input);
      const nextAction = INITIATION_NEXT_ACTION_LABELS[nextActionType];
      if (initiationKey !== undefined && !/^[A-Za-z0-9_-]{8,128}$/.test(initiationKey)) validationError("initiationKey", "Use a valid initiation key.");
      const receiptId = initiationKey ? createHash("sha256").update(`${actor.id}:${initiationKey}`).digest("hex") : null;
      const effectiveInput = { ...projectInput, ...metadata, ...site, nextActionType,
        location: input.location ?? "", cityName: input.cityName ?? null,
        source: input.source ?? "admin_project", budgetMin: input.budgetMin ?? null, budgetMax: input.budgetMax ?? null,
        languagesKnown: [...metadata.languagesKnown].sort(), roomsInScope: [...metadata.roomsInScope].sort()
      };
      const fingerprint = initiationFingerprint(effectiveInput);
      // Receipts written before the site and scope values used one of two older
      // fingerprints. A request can replay one only when it adds nothing those
      // requests could not carry: every site and scope value is empty apart from
      // the now-required temperature, and its next action reads as the stored
      // text. Any other difference still conflicts.
      const siteScopeEmpty = site.builder === null && site.areaSqft === null &&
        SITE_SCOPE_METADATA_KEYS.every(key => isEmptyValue(metadata[key]));
      const priorInput: Record<string, unknown> = { ...effectiveInput, nextAction };
      for (const key of [...SITE_SCOPE_METADATA_KEYS, "leadTemperature", "builder", "areaSqft", "nextActionType"]) delete priorInput[key];
      // Oldest receipts predate all intake metadata and hashed the request as sent.
      const legacyInput: Record<string, unknown> = { ...projectInput, nextAction };
      for (const key of [...Object.keys(metadata), "builder", "areaSqft", "nextActionType"]) delete legacyInput[key];
      const earlierIntakeEmpty = EARLIER_METADATA_KEYS.every(key => isEmptyValue(metadata[key]));
      const priorFingerprints = siteScopeEmpty
        ? [initiationFingerprint(priorInput), ...(earlierIntakeEmpty ? [initiationFingerprint(legacyInput)] : [])]
        : [];
      const summary = await repository.runInTransaction(async (transaction) => {
        await transaction.coordinateAuthorizationMutation();
        const initiator = await requireActor(transaction, actor);
        if (!["admin", "super_admin", "estimator_sales"].includes(initiator.role)) forbidden();
        if (receiptId) {
          const receipt = await transaction.findProjectInitiationReceipt(receiptId);
          if (receipt) {
            if (receipt.actorId !== initiator.id || (receipt.fingerprint !== fingerprint && !priorFingerprints.includes(receipt.fingerprint))) throw new ApiError(409, "INITIATION_KEY_REUSED", "This initiation key belongs to a different project request.");
            const existing = initiator.role === "estimator_sales"
              ? await transaction.findSalesInitiatedProject(initiator, receipt.projectId)
              : await transaction.findAdminProject(initiator, receipt.projectId);
            if (!existing) notFound();
            return existing!;
          }
        }
        const occurredAt = clock();
        // Checked after the replay so a retry on a later day still returns its project.
        assertNextActionDateWindow(input.nextActionAt, occurredAt);
        const salesInitiated = initiator.role === "estimator_sales";
        if (salesInitiated && input.estimatorId !== undefined && input.estimatorId !== initiator.id) {
          validationError("estimatorId", "You can initiate a project only for yourself.");
        }
        if (!salesInitiated && input.salesManagerId !== undefined) {
          validationError("salesManagerId", "You are the Sales Manager for projects you initiate.");
        }
        const salesManager = salesInitiated && input.salesManagerId
          ? await transaction.findUserById(input.salesManagerId)
          : salesInitiated ? null : initiator;
        if ((!salesInitiated || input.salesManagerId !== undefined) &&
          (!salesManager || !salesManager.active || salesManager.deletedAt ||
          (salesInitiated && salesManager.role !== "admin"))) {
          validationError("salesManagerId", "Select an active Sales Manager.");
        }
        const estimator = salesInitiated ? initiator : input.estimatorId
          ? await transaction.findUserById(input.estimatorId) : null;
        if ((salesInitiated || input.estimatorId !== undefined) && (!estimator || !estimator.active || estimator.deletedAt || estimator.role !== "estimator_sales")) {
          validationError("estimatorId", "Select an active Sales user.");
        }

        const emailNormalized = normalizeEmail(input.clientEmail);
        await transaction.coordinateClientEmail(emailNormalized);
        const existingClient = await transaction.findUserByEmail(emailNormalized);
        if (existingClient && existingClient.role !== "client") {
          throw new ApiError(400, "VALIDATION_ERROR", "Request validation failed.", {
            clientEmail: "This email belongs to an internal account."
          });
        }
        if (isReservedDemoEmail(emailNormalized) || existingClient && (
          !existingClient.active || existingClient.deletedAt || existingClient.accountKind !== "standard" ||
          isReservedDevelopmentDemoIdentity(existingClient)
        )) validationError("clientEmail", "Use an active client account eligible for project access.");

        const city = confirmedCity(input.cityName);
        const timestamp = occurredAt.toISOString();
        const projectId = `project-${randomUUID()}`;
        const project: ProjectRecord = {
          id: projectId,
          designWorkflowStages: createProjectDesignWorkflow(projectId),
          name: input.projectName,
          clientId: existingClient?.id ?? null,
          estimationWorkflowVersion: 3,
          primaryDesignerId: null,
          secondaryDesignerIds: [],
          designTeamVersion: 0,
          estimateRequirementsVersion: 0,
          estimationFenceEpoch: 0,
          clientName: input.clientName,
          clientEmail: input.clientEmail,
          clientEmailNormalized: emailNormalized,
          clientMobile: input.clientMobile,
          clientAddress: input.location ?? "",
          initiatingDesignerId: null,
          assignedEstimatorId: estimator?.id ?? null,
          assignedDesignerIds: [],
          managerId: null,
          programManagerId: null,
          status: "planning",
          location: input.location ?? "",
          cityName: city?.name ?? null,
          cityKey: city?.key ?? null,
          plannedStartAt: timestamp,
          plannedEndAt: null,
          actualStartAt: null,
          actualEndAt: null,
          createdAt: timestamp,
          updatedAt: timestamp
        };
        const createdProject = await transaction.createProject(project);
        const grant = salesManager ? await transaction.createProjectAccessGrant({
          projectId: createdProject.id,
          userId: salesManager.id,
          module: "projects",
          source: "admin_initiator",
          accessRequestId: null,
          grantedById: initiator.id,
          grantedAt: timestamp,
          createdAt: timestamp,
          updatedAt: timestamp
        }) : null;
        const lead = await transaction.createLead({
          ...metadata,
          id: `lead-${randomUUID()}`,
          projectId: createdProject.id,
          ownerId: estimator?.id ?? null,
          clientName: input.clientName,
          clientEmail: input.clientEmail,
          clientMobile: input.clientMobile,
          projectName: input.projectName,
          location: input.location ?? "",
          cityName: city?.name ?? null,
          cityKey: city?.key ?? null,
          propertyType: input.propertyType,
          budgetMin: input.budgetMin ?? null,
          budgetMax: input.budgetMax ?? null,
          source: input.source ?? "admin_project",
          stage: "new_lead",
          nextAction,
          nextActionAt: input.nextActionAt,
          builder: site.builder,
          areaSqft: site.areaSqft,
          targetHandoverAt: null,
          notes: null,
          latestActivityAt: null,
          stageEnteredAt: timestamp,
          lostReason: null,
          competitorName: null,
          nextActionSource: "initiation",
          createdAt: timestamp,
          updatedAt: timestamp
        });
        await transaction.appendLeadStageTransition(newLeadStageTransition({
          leadId: lead.id,
          fromStage: null,
          toStage: lead.stage,
          actorId: initiator.id,
          source: "initiation",
          activityId: null
        }, timestamp), salesEvidence(lead, lead.stage));
        await recalculateLeadHealth({ tx: transaction, audit, leadId: lead.id, actorId: initiator.id, now: occurredAt, lead, created: true });

        await audit.append({
          actorId: initiator.id,
          action: "project_created",
          entityType: "project",
          entityId: createdProject.id,
          occurredAt: timestamp,
          newValues: { plannedEndAt: null, commitmentSource: "none", status: "planning", assignedEstimatorId: estimator?.id ?? null, programManagerId: null, ...(city ? { cityName: city.name, cityKey: city.key } : {}) }
        }, transaction);
        if (existingClient) await audit.append({
          actorId: initiator.id,
          action: "client_project_linked",
          entityType: "project",
          entityId: createdProject.id,
          occurredAt: timestamp,
          oldValues: { clientId: null },
          newValues: { clientId: existingClient.id }
        }, transaction);
        if (grant && salesManager) await audit.append({
          actorId: initiator.id,
          action: "project_access.granted",
          entityType: "project_access_grant",
          entityId: grant.id,
          occurredAt: timestamp,
          newValues: {
            projectId: createdProject.id,
            userId: salesManager.id,
            module: "projects",
            source: "admin_initiator"
          }
        }, transaction);
        await audit.append({
          actorId: initiator.id,
          action: "lead_created",
          entityType: "lead",
          entityId: lead.id,
          occurredAt: timestamp,
          oldValues: { ownerId: null },
          newValues: {
            assignmentKey: lead.id,
            stage: "new_lead",
            projectId: createdProject.id,
            ownerId: estimator?.id ?? null,
            // Field names only: site and scope text never enters the audit trail.
            capturedFields: capturedSiteScopeFields(metadata, site)
          }
        }, transaction);

        const summary = salesInitiated
          ? await transaction.findSalesInitiatedProject(initiator, createdProject.id)
          : await transaction.findAdminProject(initiator, createdProject.id);
        if (!summary) {
          throw new Error("The created Admin project could not be read in its transaction.");
        }
        if (receiptId) await transaction.createProjectInitiationReceipt({ id: receiptId, actorId: initiator.id, fingerprint, projectId: createdProject.id });
        return summary;
      });
      if (!clientInvitations) return summary;
      try {
        return { ...summary, clientInvitation: await clientInvitations.send(actor, summary.id) };
      } catch {
        // Project creation is durable independently of invitation delivery.
        try { return { ...summary, clientInvitation: await clientInvitations.get(actor, summary.id) }; }
        catch { return summary; }
      }
    }
  };
}

const SITE_SCOPE_METADATA_KEYS = ["siteAddress", "possessionDate", "roomsInScope", "decisionMakers", "referredByName", "budgetBand"] as const;
const EARLIER_METADATA_KEYS = ["nativePlace", "tentativeBudget", "closureTentativeDate", "category", "languagesKnown", "preferredLanguage"] as const;
const isEmptyValue = (value: unknown) => value == null || (Array.isArray(value) && value.length === 0);
const siteColumnsSchema = z.object(leadSiteColumnsShape);

/** Names of the site and scope values a new lead was created with. */
function capturedSiteScopeFields(metadata: Record<string, unknown>, site: Record<string, unknown>): string[] {
  return [...SITE_SCOPE_METADATA_KEYS, "leadTemperature", "builder", "areaSqft"]
    .filter(key => !isEmptyValue(key in site ? site[key] : metadata[key]));
}

/** Validate again at the service boundary for callers that do not use HTTP. */
function validateInitiationIntake(input: InitiateAdminProjectInput) {
  const fields: Record<string, string> = {};
  const raw = input as unknown as Record<string, unknown>;
  // The free-text next action was replaced by the nextActionType choice.
  const { nextAction: legacyNextAction, ...intake } = raw;
  // Null means "no rooms selected", as an empty array does.
  if (intake.roomsInScope === null) delete intake.roomsInScope;
  if (legacyNextAction !== undefined) fields.nextAction = "Unrecognized field: nextAction.";
  let metadata: ReturnType<typeof validateProjectInitiationIntake>["metadata"] | null = null;
  try { metadata = validateProjectInitiationIntake(intake).metadata; }
  catch (error) {
    if (!(error instanceof ApiError) || !error.fields) throw error;
    Object.assign(fields, error.fields);
  }
  const site = siteColumnsSchema.safeParse({ builder: raw.builder, areaSqft: raw.areaSqft });
  if (!site.success) for (const issue of site.error.issues) fields[String(issue.path[0])] ??= issue.message;
  if (raw.leadTemperature == null) fields.leadTemperature = "Choose the lead temperature.";
  const nextActionType = initiationNextActionTypeSchema.safeParse(raw.nextActionType);
  if (!nextActionType.success) fields.nextActionType = "Choose the next action.";
  if (Object.keys(fields).length > 0 || !metadata || !site.success || !nextActionType.success) {
    throw new ApiError(400, "VALIDATION_ERROR", "Request validation failed.", fields);
  }
  return {
    metadata,
    site: { builder: site.data.builder ?? null, areaSqft: site.data.areaSqft ?? null },
    nextActionType: nextActionType.data
  };
}

/** The first next action follows the follow-up window: today to today + 7 days in Asia/Kolkata. */
function assertNextActionDateWindow(nextActionAt: string, now: Date): void {
  const instant = new Date(nextActionAt);
  if (Number.isNaN(instant.getTime())) validationError("nextActionAt", "Enter a valid next action date.");
  const date = indiaLocalDate(instant);
  const today = indiaLocalDate(now);
  if (date < today) validationError("nextActionAt", "The next action date cannot be in the past.");
  if (date > addIndiaDays(today, LEAD_NEXT_ACTION_MAX_DAYS_AHEAD)) {
    validationError("nextActionAt", `The next action date must be within ${LEAD_NEXT_ACTION_MAX_DAYS_AHEAD} days.`);
  }
}

function validationError(field: string, message: string): never {
  throw new ApiError(400, "VALIDATION_ERROR", "Request validation failed.", { [field]: message });
}

function notFound(): never {
  throw new ApiError(404, "NOT_FOUND", "The requested resource was not found.");
}

function initiationFingerprint(input: object): string {
  const values = input as Record<string, unknown>;
  return createHash("sha256").update(JSON.stringify(Object.keys(values).sort().map(key => [key, values[key]]))).digest("hex");
}
