import { randomUUID } from "node:crypto";

import { LEAD_LOST_REASONS, LEAD_STAGE_LABELS, type LeadLostReason } from "../contracts/lead-follow-up.js";
import {
  HISTORICAL_DEAL_OUTCOMES,
  HISTORICAL_DEAL_PROPERTY_TYPE_MAX_LENGTH,
  HISTORICAL_DEAL_SOURCE_MAX_LENGTH,
  SCORED_LEAD_STAGES,
  type HistoricalDeal,
  type SalesBenchmarks,
  type ScoredLeadStage
} from "../contracts/lead-health.js";
import { LEAD_BUDGET_BANDS, isProjectCalendarDate, type LeadBudgetBand } from "../contracts/project-initiation.js";
import { hasPermission } from "../domain/authorization.js";
import { indiaLocalDate } from "../domain/chat-hours.js";
import { computeSalesBenchmarks } from "../domain/lead-benchmarks.js";
import { ApiError } from "../middleware/errors.js";
import type { AppRepository, HistoricalDealRecord } from "../repositories/types.js";
import type { AuditService } from "./audit.service.js";
import type { PublicUser } from "./auth.service.js";
import { loadClosedDealFacts } from "./sales-benchmark-data.js";
import { forbidden, requireActor, type Clock } from "./workflow.js";

export const HISTORICAL_DEAL_MAX_VALUE_RUPEES = 1_000_000_000;
const PAISE_PER_RUPEE = 100;
const HISTORICAL_DEAL_ID_PATTERN = /^historical-deal-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

/** The one place a past deal's whole-rupee form value becomes stored integer paise. */
export function historicalDealRupeesToPaise(rupees: number): number {
  return rupees * PAISE_PER_RUPEE;
}
/** The one place a past deal's stored integer paise becomes the rupee value the screens show. */
export function historicalDealPaiseToRupees(paise: number): number {
  return paise / PAISE_PER_RUPEE;
}

/** A past deal as the screens read it: value in rupees, and who entered it. */
export interface HistoricalDealView extends Omit<HistoricalDeal, "dealValuePaise"> {
  dealValueRupees: number | null;
  enteredByName: string | null;
}

/** Body of a create, or any subset of it for an edit. Shape is checked at the route; rules are checked here. */
export interface HistoricalDealInput {
  outcome?: string;
  source?: string;
  propertyType?: string;
  budgetBand?: string | null;
  stageDates?: Record<string, string | null>;
  closedDate?: string;
  lostReason?: string | null;
  dealValueRupees?: number | null;
}

export interface SalesBenchmarksService {
  benchmarks(actor: PublicUser): Promise<SalesBenchmarks>;
  listHistoricalDeals(actor: PublicUser): Promise<{ items: HistoricalDealView[] }>;
  createHistoricalDeal(actor: PublicUser, input: HistoricalDealInput): Promise<HistoricalDealView>;
  updateHistoricalDeal(actor: PublicUser, id: string, input: HistoricalDealInput): Promise<HistoricalDealView>;
  deleteHistoricalDeal(actor: PublicUser, id: string): Promise<{ deleted: true }>;
}

type DealFields = Pick<HistoricalDeal, "outcome" | "source" | "budgetBand" | "propertyType" | "stageDates" | "closedDate" | "lostReason" | "dealValuePaise">;
type Candidate = Required<HistoricalDealInput>;

const notFound = () => new ApiError(404, "NOT_FOUND", "The requested resource was not found.");
const includes = <T extends string>(values: readonly T[], value: unknown): value is T =>
  typeof value === "string" && (values as readonly string[]).includes(value);

/**
 * Checks a complete past deal (a create body, or an edit merged over the stored deal) against every rule.
 * Returns the fields to store, or a message per rejected field.
 */
export function validateHistoricalDeal(candidate: Partial<Candidate>, today: string):
  { ok: true; value: DealFields } | { ok: false; fields: Record<string, string> } {
  const fields: Record<string, string> = {};
  const outcome = includes(HISTORICAL_DEAL_OUTCOMES, candidate.outcome) ? candidate.outcome : null;
  if (!outcome) fields.outcome = "Choose Won or Lost.";

  const text = (key: "source" | "propertyType", label: string, max: number) => {
    const value = typeof candidate[key] === "string" ? candidate[key].trim() : "";
    if (!value) fields[key] = `Enter the ${label}.`;
    else if (value.length > max) fields[key] = `Use at most ${max} characters.`;
    return value;
  };
  const source = text("source", "source", HISTORICAL_DEAL_SOURCE_MAX_LENGTH);
  const propertyType = text("propertyType", "property type", HISTORICAL_DEAL_PROPERTY_TYPE_MAX_LENGTH);

  const budgetBand = candidate.budgetBand ?? null;
  if (budgetBand !== null && !includes(LEAD_BUDGET_BANDS, budgetBand)) fields.budgetBand = "Choose a budget band from the list.";

  const closedDate = typeof candidate.closedDate === "string" ? candidate.closedDate : "";
  let closedDateValid = false;
  if (!closedDate) fields.closedDate = "Enter the closed date.";
  else if (!isProjectCalendarDate(closedDate)) fields.closedDate = "Enter a valid date.";
  else if (closedDate > today) fields.closedDate = "The closed date cannot be in the future.";
  else closedDateValid = true;

  const supplied = candidate.stageDates ?? {};
  const stageDates: Partial<Record<ScoredLeadStage, string>> = {};
  for (const [key, value] of Object.entries(supplied)) {
    if (value === null || value === undefined) continue;
    if (!includes(SCORED_LEAD_STAGES, key)) fields[`stageDates.${key}`] = "This stage cannot carry a date.";
  }
  let previous: { stage: ScoredLeadStage; date: string } | null = null;
  for (const stage of SCORED_LEAD_STAGES) {
    const value = supplied[stage];
    if (value === null || value === undefined) continue;
    const field = `stageDates.${stage}`;
    if (typeof value !== "string" || !isProjectCalendarDate(value)) { fields[field] = "Enter a valid date."; continue; }
    if (value > today) fields[field] = "A stage date cannot be in the future.";
    else if (previous && value < previous.date) fields[field] = `Must be on or after the ${LEAD_STAGE_LABELS[previous.stage]} date.`;
    else if (closedDateValid && value > closedDate) fields[field] = "Must be on or before the closed date.";
    stageDates[stage] = value;
    previous = { stage, date: value };
  }
  if (!previous && !Object.keys(fields).some((key) => key.startsWith("stageDates."))) {
    fields.stageDates = "Enter the date for at least one stage.";
  }

  const lostReason = candidate.lostReason ?? null;
  if (lostReason !== null && !includes(LEAD_LOST_REASONS, lostReason)) fields.lostReason = "Choose a lost reason from the list.";
  else if (outcome === "lost" && lostReason === null) fields.lostReason = "Choose why the deal was lost.";
  else if (outcome === "won" && lostReason !== null) fields.lostReason = "A won deal cannot have a lost reason.";

  const rupees = candidate.dealValueRupees ?? null;
  if (rupees !== null) {
    if (outcome === "lost") fields.dealValueRupees = "A lost deal cannot have a deal value.";
    else if (typeof rupees !== "number" || !Number.isInteger(rupees)) fields.dealValueRupees = "Enter the deal value in whole rupees.";
    else if (rupees < 0) fields.dealValueRupees = "The deal value cannot be negative.";
    else if (rupees > HISTORICAL_DEAL_MAX_VALUE_RUPEES) fields.dealValueRupees = "The deal value cannot be more than ₹1,000,000,000.";
  }

  if (Object.keys(fields).length > 0 || !outcome) return { ok: false, fields };
  return { ok: true, value: {
    outcome, source, propertyType, budgetBand: budgetBand as LeadBudgetBand | null, stageDates, closedDate,
    lostReason: lostReason as LeadLostReason | null,
    dealValuePaise: rupees === null ? null : historicalDealRupeesToPaise(rupees)
  } };
}

/** Keys and numbers only: no free text reaches the audit log. */
function auditValues(deal: DealFields) {
  return {
    outcome: deal.outcome, budgetBand: deal.budgetBand, lostReason: deal.lostReason,
    stages: SCORED_LEAD_STAGES.filter((stage) => deal.stageDates[stage] !== undefined),
    dealValuePaise: deal.dealValuePaise
  };
}

/** Every editable field in a fixed order, for telling a real edit from a resubmitted form. */
function comparable(deal: DealFields) {
  return [deal.outcome, deal.source, deal.propertyType, deal.budgetBand, deal.closedDate, deal.lostReason, deal.dealValuePaise,
    SCORED_LEAD_STAGES.map((stage) => deal.stageDates[stage] ?? null)];
}

export function createSalesBenchmarksService(dependencies: {
  repository: AppRepository;
  audit: AuditService;
  clock: Clock;
}): SalesBenchmarksService {
  const { repository, audit, clock } = dependencies;

  const reader = async (actor: PublicUser) => {
    await requireActor(repository, actor);
    if (!hasPermission(actor.role, "sales.benchmarks.read")) forbidden();
  };
  /** Past deals are Super Admin data, not a personal record: only that role adds, edits or removes them. */
  const manager = async (actor: PublicUser) => {
    await requireActor(repository, actor);
    if (actor.role !== "super_admin" || !hasPermission(actor.role, "sales.historical_deals.manage")) forbidden();
  };
  const checked = (candidate: Partial<Candidate>): DealFields => {
    const result = validateHistoricalDeal(candidate, indiaLocalDate(clock()));
    if (!result.ok) throw new ApiError(400, "VALIDATION_ERROR", "Request validation failed.", result.fields);
    return result.value;
  };
  const views = async (deals: readonly HistoricalDealRecord[]): Promise<HistoricalDealView[]> => {
    const users = await repository.listUsersByIds([...new Set(deals.map((deal) => deal.enteredById))]);
    const names = new Map(users.map((user) => [user.id, user.name]));
    return deals.map(({ dealValuePaise, ...deal }) => ({
      ...deal,
      dealValueRupees: dealValuePaise === null ? null : historicalDealPaiseToRupees(dealValuePaise),
      enteredByName: names.get(deal.enteredById) ?? null
    }));
  };
  const view = async (deal: HistoricalDealRecord) => (await views([deal]))[0]!;

  return {
    async benchmarks(actor) {
      await reader(actor);
      const closedLeads = await repository.listClosedLeadsWithTransitions();
      const projectIds = closedLeads.flatMap(({ lead }) => lead.stage === "won" && lead.projectId ? [lead.projectId] : []);
      const dealValues = await repository.listApprovedContractTotalPaiseByProject(projectIds);
      const facts = await loadClosedDealFacts({
        listClosedLeadsWithTransitions: async () => closedLeads,
        listHistoricalDeals: () => repository.listHistoricalDeals()
      }, dealValues);
      return computeSalesBenchmarks(facts);
    },

    async listHistoricalDeals(actor) {
      await reader(actor);
      return { items: await views(await repository.listHistoricalDeals()) };
    },

    async createHistoricalDeal(actor, input) {
      await manager(actor);
      const fields = checked(input);
      const now = clock().toISOString();
      const record: HistoricalDealRecord = { id: `historical-deal-${randomUUID()}`, ...fields, enteredById: actor.id, createdAt: now, updatedAt: now };
      const created = await repository.runInTransaction(async (transaction) => {
        const saved = await transaction.createHistoricalDeal(record);
        await audit.append({
          actorId: actor.id, action: "historical_deal_created", entityType: "historical_deal", entityId: saved.id,
          occurredAt: now, newValues: auditValues(saved)
        }, transaction);
        return saved;
      });
      return view(created);
    },

    async updateHistoricalDeal(actor, id, input) {
      await manager(actor);
      if (!HISTORICAL_DEAL_ID_PATTERN.test(id)) throw notFound();
      const now = clock().toISOString();
      const updated = await repository.runInTransaction(async (transaction) => {
        const current = await transaction.findHistoricalDealById(id);
        if (!current) throw notFound();
        // An edit is judged as the whole deal it would leave behind, not field by field.
        const merged: Partial<Candidate> = {
          outcome: current.outcome, source: current.source, propertyType: current.propertyType, budgetBand: current.budgetBand,
          stageDates: current.stageDates, closedDate: current.closedDate, lostReason: current.lostReason,
          dealValueRupees: current.dealValuePaise === null ? null : historicalDealPaiseToRupees(current.dealValuePaise)
        };
        for (const [key, value] of Object.entries(input)) {
          if (value !== undefined) (merged as Record<string, unknown>)[key] = value;
        }
        const fields = checked(merged);
        // An edit that changes nothing writes nothing: no new timestamp and no audit row.
        if (JSON.stringify(comparable(fields)) === JSON.stringify(comparable(current))) return current;
        const saved = await transaction.updateHistoricalDeal(id, { ...fields, updatedAt: now });
        await audit.append({
          actorId: actor.id, action: "historical_deal_updated", entityType: "historical_deal", entityId: id,
          occurredAt: now, oldValues: auditValues(current), newValues: auditValues(saved)
        }, transaction);
        return saved;
      });
      return view(updated);
    },

    async deleteHistoricalDeal(actor, id) {
      await manager(actor);
      if (!HISTORICAL_DEAL_ID_PATTERN.test(id)) throw notFound();
      const now = clock().toISOString();
      await repository.runInTransaction(async (transaction) => {
        const current = await transaction.findHistoricalDealById(id);
        if (!current) throw notFound();
        await transaction.deleteHistoricalDeal(id);
        await audit.append({
          actorId: actor.id, action: "historical_deal_deleted", entityType: "historical_deal", entityId: id,
          occurredAt: now, oldValues: auditValues(current)
        }, transaction);
      });
      return { deleted: true };
    }
  };
}
