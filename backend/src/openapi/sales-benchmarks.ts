import { LEAD_LOST_REASONS, LEAD_PIPELINE_STAGES } from "../contracts/lead-follow-up.js";
import {
  HISTORICAL_DEAL_OUTCOMES,
  HISTORICAL_DEAL_PROPERTY_TYPE_MAX_LENGTH,
  HISTORICAL_DEAL_SOURCE_MAX_LENGTH,
  LOST_REASON_FLAG_FROM,
  SALES_BENCHMARK_MINIMUM_SAMPLE,
  SCORED_LEAD_STAGES
} from "../contracts/lead-health.js";
import { LEAD_BUDGET_BANDS } from "../contracts/project-initiation.js";
import { HISTORICAL_DEAL_MAX_VALUE_RUPEES } from "../services/sales-benchmarks.service.js";

const ref = (name: string) => ({ $ref: `#/components/responses/${name}` });
const readErrors = { "400": ref("BadRequest"), "401": ref("AuthenticationRequired"), "403": ref("Forbidden"), "500": ref("InternalError") };
const writeErrors = { ...readErrors, "404": ref("NotFound") };

const count = { type: "integer", minimum: 0 };
const nullableDays = { type: "number", minimum: 0, nullable: true, description: `Days, to one decimal place. Null until ${SALES_BENCHMARK_MINIMUM_SAMPLE} closed deals feed the figure; the matching sample count says how many there are.` };
const nullableRate = { type: "number", minimum: 0, maximum: 100, nullable: true, description: `Percentage, to one decimal place. Null until ${SALES_BENCHMARK_MINIMUM_SAMPLE} closed deals feed the figure.` };
const scoredStage = { type: "string", enum: [...SCORED_LEAD_STAGES] };
const pipelineStage = { type: "string", enum: [...LEAD_PIPELINE_STAGES] };
const calendarDate = { type: "string", format: "date", description: "Asia/Kolkata calendar date, YYYY-MM-DD." };
const conversionRow = {
  type: "object", additionalProperties: false, required: ["key", "closed", "won", "rate"],
  properties: { key: { type: "string" }, closed: count, won: count, rate: nullableRate }
};

const stageDates = {
  type: "object", additionalProperties: false,
  description: "The date the deal entered each stage it passed through. At least one is required. Dates must not decrease in pipeline order, must not be in the future and must not be after closedDate. An edit replaces the whole map.",
  properties: Object.fromEntries(SCORED_LEAD_STAGES.map((stage) => [stage, calendarDate]))
};
const dealInputProperties = {
  outcome: { type: "string", enum: [...HISTORICAL_DEAL_OUTCOMES] },
  source: { type: "string", minLength: 1, maxLength: HISTORICAL_DEAL_SOURCE_MAX_LENGTH },
  propertyType: { type: "string", minLength: 1, maxLength: HISTORICAL_DEAL_PROPERTY_TYPE_MAX_LENGTH },
  budgetBand: { type: "string", enum: [...LEAD_BUDGET_BANDS, null], nullable: true },
  stageDates,
  closedDate: { ...calendarDate, description: "Asia/Kolkata calendar date the deal closed, YYYY-MM-DD. Not in the future." },
  lostReason: { type: "string", enum: [...LEAD_LOST_REASONS, null], nullable: true, description: "Required when outcome is lost; must be null or absent when won." },
  dealValueRupees: { type: "integer", minimum: 0, maximum: HISTORICAL_DEAL_MAX_VALUE_RUPEES, nullable: true,
    description: "Whole rupees. Won deals only; rejected on a lost deal. Stored as integer paise." }
};

export const SALES_BENCHMARK_SCHEMAS = {
  SalesBenchmarks: {
    type: "object", additionalProperties: false,
    required: ["minimumSample", "closedDeals", "stages", "stageConversion", "bySource", "byBudgetBand", "averageDealValueRupees",
      "dealValueSample", "averageDaysToClose", "medianDaysToClose", "daysToCloseSample", "lostReasonFlags"],
    description: "Benchmarks derived by the backend from closed Leads with recorded stage history and entered past deals. A figure is null until minimumSample closed deals feed it.",
    properties: {
      minimumSample: { type: "integer", enum: [SALES_BENCHMARK_MINIMUM_SAMPLE] },
      closedDeals: count,
      stages: { type: "array", items: {
        type: "object", additionalProperties: false, required: ["stage", "wonMedianDays", "wonSample", "lostMedianDays", "lostSample"],
        properties: { stage: scoredStage, wonMedianDays: nullableDays, wonSample: count, lostMedianDays: nullableDays, lostSample: count }
      } },
      stageConversion: { type: "array", items: {
        type: "object", additionalProperties: false, required: ["fromStage", "toStage", "entered", "advanced", "skipped", "insufficient", "rate"],
        properties: { fromStage: pipelineStage, toStage: pipelineStage, entered: count, advanced: count, skipped: count, insufficient: count, rate: nullableRate }
      } },
      bySource: { type: "array", items: conversionRow },
      byBudgetBand: { type: "array", items: conversionRow },
      averageDealValueRupees: { type: "integer", minimum: 0, nullable: true, description: "Mean approved contract value of won deals, in whole rupees. Null until minimumSample won deals carry a value." },
      dealValueSample: count,
      averageDaysToClose: nullableDays,
      medianDaysToClose: nullableDays,
      daysToCloseSample: count,
      lostReasonFlags: { type: "array", description: `A lost reason recorded ${LOST_REASON_FLAG_FROM} or more times at one stage.`, items: {
        type: "object", additionalProperties: false, required: ["stage", "lostReason", "count"],
        properties: { stage: pipelineStage, lostReason: { type: "string", enum: [...LEAD_LOST_REASONS] }, count: { type: "integer", minimum: LOST_REASON_FLAG_FROM } }
      } }
    }
  },
  HistoricalDeal: {
    type: "object", additionalProperties: false,
    required: ["id", "outcome", "source", "budgetBand", "propertyType", "stageDates", "closedDate", "lostReason", "dealValueRupees",
      "enteredById", "enteredByName", "createdAt", "updatedAt"],
    description: "A closed deal entered by hand for benchmarks only. It is never a Lead, Client or project.",
    properties: {
      id: { type: "string", pattern: "^historical-deal-[0-9a-f-]{36}$" },
      ...dealInputProperties,
      dealValueRupees: { type: "number", minimum: 0, nullable: true, description: "Deal value in rupees; null when none was entered or the deal was lost." },
      enteredById: { type: "string" },
      enteredByName: { type: "string", nullable: true },
      createdAt: { type: "string", format: "date-time" },
      updatedAt: { type: "string", format: "date-time" }
    }
  },
  HistoricalDealList: {
    type: "object", additionalProperties: false, required: ["items"],
    properties: { items: { type: "array", items: { $ref: "#/components/schemas/HistoricalDeal" } } }
  },
  HistoricalDealCreate: {
    type: "object", additionalProperties: false, required: ["outcome", "source", "propertyType", "stageDates", "closedDate"],
    properties: dealInputProperties
  },
  HistoricalDealUpdate: {
    type: "object", additionalProperties: false,
    description: "Any subset of the create fields. The stored deal with these changes applied must satisfy every create rule, so changing outcome to won needs lostReason null, and changing it to lost needs dealValueRupees null.",
    properties: dealInputProperties
  },
  HistoricalDealDeleted: {
    type: "object", additionalProperties: false, required: ["deleted"],
    properties: { deleted: { type: "boolean", enum: [true] } }
  }
};

const jsonRequest = (schemaName: string) => ({
  required: true,
  content: { "application/json": { schema: { $ref: `#/components/schemas/${schemaName}` } } },
  "x-lisno-schema-completeness": "exact"
});

export const SALES_BENCHMARK_REQUESTS = {
  "POST /historical-deals": jsonRequest("HistoricalDealCreate"),
  "PATCH /historical-deals/:id": jsonRequest("HistoricalDealUpdate")
} as const;

export const SALES_BENCHMARK_OPERATIONS_WITHOUT_BODIES = ["DELETE /historical-deals/:id"] as const;

export const SALES_BENCHMARK_SUMMARIES = {
  "GET /sales-benchmarks": "Read Sales benchmarks from closed deals",
  "GET /historical-deals": "List entered past deals",
  "POST /historical-deals": "Add a past deal as Super Admin",
  "PATCH /historical-deals/:id": "Edit a past deal as Super Admin",
  "DELETE /historical-deals/:id": "Remove a past deal as Super Admin"
} as const;

const dataResponse = (schemaName: string, description: string) => ({
  description,
  content: { "application/json": { schema: {
    type: "object", required: ["data"], properties: { data: { $ref: `#/components/schemas/${schemaName}` } }
  } } }
});
const validation = "400 VALIDATION_ERROR carries one message per rejected field: outcome, source, propertyType, budgetBand, stageDates, stageDates.<stage>, closedDate, lostReason or dealValueRupees.";

/** Complete response maps for the five Sales benchmark operations; undefined for any other operation. */
export function salesBenchmarkResponsesFor(key: string): Readonly<Record<string, Readonly<Record<string, unknown>>>> | undefined {
  if (key === "GET /sales-benchmarks") return {
    "200": dataResponse("SalesBenchmarks", "Benchmark tables and lost-reason flags. Readable by Super Admin and Admin."),
    ...readErrors
  };
  if (key === "GET /historical-deals") return {
    "200": dataResponse("HistoricalDealList", "Every entered past deal, most recently closed first. Readable by Super Admin and Admin."),
    ...readErrors
  };
  if (key === "POST /historical-deals") return {
    "201": dataResponse("HistoricalDeal", `Past deal added and audited under the acting Super Admin. ${validation}`),
    ...readErrors
  };
  if (key === "PATCH /historical-deals/:id") return {
    "200": dataResponse("HistoricalDeal", `Past deal after the edit. An edit that changes nothing writes nothing. ${validation}`),
    ...writeErrors
  };
  if (key === "DELETE /historical-deals/:id") return {
    "200": dataResponse("HistoricalDealDeleted", "Returns `{ data: { deleted: true } }`. The past deal is removed and the removal audited."),
    ...writeErrors
  };
  return undefined;
}
