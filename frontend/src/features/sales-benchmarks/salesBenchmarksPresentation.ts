import { LEAD_LOST_REASON_LABELS, LEAD_STAGE_LABELS, type LeadLostReason } from "../../../../shared/leads/leadFollowUp";
import {
  HISTORICAL_DEAL_PROPERTY_TYPE_MAX_LENGTH,
  HISTORICAL_DEAL_SOURCE_MAX_LENGTH,
  SCORED_LEAD_STAGES,
  type HistoricalDealOutcome,
  type ScoredLeadStage
} from "../../../../shared/leads/leadHealth";
import { LEAD_BUDGET_BAND_LABELS, isProjectCalendarDate, type LeadBudgetBand } from "../../../../shared/projects/projectInitiation";
import type { PastDeal, PastDealInput } from "./salesBenchmarksApi";

const INDIA = "Asia/Kolkata";
const indiaDayFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: INDIA, year: "numeric", month: "2-digit", day: "2-digit" });
const rupeeFormatter = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const numberFormatter = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

const labelOf = (labels: Readonly<Record<string, string>>, key: string) =>
  Object.prototype.hasOwnProperty.call(labels, key) ? labels[key]! : key;

/** Keys are stored; an unknown key is shown as it is rather than guessed at. */
export const stageLabel = (stage: string) => labelOf(LEAD_STAGE_LABELS, stage);
export const budgetBandLabel = (band: string) => labelOf(LEAD_BUDGET_BAND_LABELS, band);
export const lostReasonLabel = (reason: string) => labelOf(LEAD_LOST_REASON_LABELS, reason);
export const outcomeLabel = (outcome: HistoricalDealOutcome) => (outcome === "won" ? "Won" : "Lost");

/** The Asia/Kolkata calendar date (YYYY-MM-DD) at the given instant. */
export const indiaToday = (now: Date = new Date()) => indiaDayFormatter.format(now);

/** "2026-12-17" → "17 Dec 2026". A calendar date has no timezone, so none is applied. */
export function formatCalendarDate(value: string): string {
  if (!isProjectCalendarDate(value)) return value;
  const [year, month, day] = value.split("-").map(Number) as [number, number, number];
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

export const formatRupees = (rupees: number) => rupeeFormatter.format(rupees);
export const formatFigure = (value: number) => numberFormatter.format(value);
export const formatDays = (days: number) => `${formatFigure(days)} ${days === 1 ? "day" : "days"}`;
export const formatRate = (rate: number) => `${formatFigure(rate)}%`;
export const notEnough = (sample: number, minimum: number) => `Not enough closed deals yet (${sample} of ${minimum})`;
export const dealCount = (count: number) => `${count} ${count === 1 ? "deal" : "deals"}`;

export interface PastDealForm {
  outcome: HistoricalDealOutcome | "";
  source: string;
  budgetBand: LeadBudgetBand | "";
  propertyType: string;
  stageDates: Record<ScoredLeadStage, string>;
  closedDate: string;
  lostReason: LeadLostReason | "";
  /** Whole rupees as typed; converted to a number only for the request. */
  dealValueRupees: string;
}

export type PastDealFieldKey = "outcome" | "source" | "budgetBand" | "propertyType" | "stageDates" | "closedDate" | "lostReason" | "dealValueRupees";
export type PastDealErrorKey = PastDealFieldKey | `stageDates.${ScoredLeadStage}`;
export type PastDealErrors = Partial<Record<PastDealErrorKey, string>>;

const emptyStageDates = () => Object.fromEntries(SCORED_LEAD_STAGES.map((stage) => [stage, ""])) as Record<ScoredLeadStage, string>;

export const emptyPastDealForm = (): PastDealForm => ({
  outcome: "", source: "", budgetBand: "", propertyType: "", stageDates: emptyStageDates(), closedDate: "", lostReason: "", dealValueRupees: ""
});

export const pastDealFormFrom = (deal: PastDeal): PastDealForm => ({
  outcome: deal.outcome,
  source: deal.source,
  budgetBand: deal.budgetBand ?? "",
  propertyType: deal.propertyType,
  stageDates: { ...emptyStageDates(), ...deal.stageDates },
  closedDate: deal.closedDate,
  lostReason: deal.lostReason ?? "",
  dealValueRupees: deal.dealValueRupees === null ? "" : String(deal.dealValueRupees)
});

export const isStageErrorKey = (key: string): key is `stageDates.${ScoredLeadStage}` =>
  key.startsWith("stageDates.") && (SCORED_LEAD_STAGES as readonly string[]).includes(key.slice("stageDates.".length));

/** Mirrors the server rules for fast feedback; the server stays authoritative. */
export function validatePastDeal(form: PastDealForm, today: string): PastDealErrors {
  const errors: PastDealErrors = {};
  const source = form.source.trim();
  const propertyType = form.propertyType.trim();
  if (!form.outcome) errors.outcome = "Choose whether the deal was won or lost.";
  if (!source) errors.source = "Enter the source.";
  else if (source.length > HISTORICAL_DEAL_SOURCE_MAX_LENGTH) errors.source = `Source must be ${HISTORICAL_DEAL_SOURCE_MAX_LENGTH} characters or fewer.`;
  if (!propertyType) errors.propertyType = "Enter the property type.";
  else if (propertyType.length > HISTORICAL_DEAL_PROPERTY_TYPE_MAX_LENGTH) errors.propertyType = `Property type must be ${HISTORICAL_DEAL_PROPERTY_TYPE_MAX_LENGTH} characters or fewer.`;

  const closedValid = Boolean(form.closedDate) && isProjectCalendarDate(form.closedDate);
  if (!form.closedDate) errors.closedDate = "Choose the closed date.";
  else if (!closedValid) errors.closedDate = "Enter a valid calendar date.";
  else if (form.closedDate > today) errors.closedDate = "The closed date cannot be in the future.";

  let previous: { stage: ScoredLeadStage; date: string } | null = null;
  let entered = 0;
  for (const stage of SCORED_LEAD_STAGES) {
    const date = form.stageDates[stage];
    if (!date) continue;
    entered += 1;
    const key = `stageDates.${stage}` as const;
    if (!isProjectCalendarDate(date)) { errors[key] = "Enter a valid calendar date."; continue; }
    if (date > today) errors[key] = "A stage date cannot be in the future.";
    else if (closedValid && date > form.closedDate) errors[key] = "A stage date cannot be after the closed date.";
    else if (previous && date < previous.date) errors[key] = `This cannot be before the ${stageLabel(previous.stage)} date.`;
    previous = { stage, date };
  }
  if (entered === 0) errors.stageDates = "Enter the date for at least one stage.";

  if (form.outcome === "lost" && !form.lostReason) errors.lostReason = "Choose why the deal was lost.";
  if (form.outcome === "won" && form.dealValueRupees.trim()) {
    const text = form.dealValueRupees.trim();
    if (!/^\d+$/.test(text) || !Number.isSafeInteger(Number(text))) errors.dealValueRupees = "Enter the deal value as a whole number of rupees, 0 or more.";
  }
  return errors;
}

/** Only call with a form that passed `validatePastDeal`. */
export function pastDealInputFrom(form: PastDealForm): PastDealInput | null {
  if (!form.outcome) return null;
  const stageDates: Partial<Record<ScoredLeadStage, string>> = {};
  for (const stage of SCORED_LEAD_STAGES) if (form.stageDates[stage]) stageDates[stage] = form.stageDates[stage];
  const value = form.dealValueRupees.trim();
  return {
    outcome: form.outcome,
    source: form.source.trim(),
    propertyType: form.propertyType.trim(),
    budgetBand: form.budgetBand || null,
    stageDates,
    closedDate: form.closedDate,
    lostReason: form.outcome === "lost" ? form.lostReason || null : null,
    dealValueRupees: form.outcome === "won" && value ? Number(value) : null
  };
}
