const number = { type: "number", minimum: 0 };
const count = { type: "integer", minimum: 0 };
const text = { type: "string" };
const date = { type: "string", format: "date" };
const object = (properties: Record<string, unknown>) => ({
  type: "object",
  required: Object.keys(properties),
  properties,
});
const measure = object({
  passed: count,
  total: count,
  pending: count,
  unavailable: count,
  latestAt: { type: "string", format: "date-time", nullable: true },
});
const metrics = {
  assigned: count,
  won: count,
  visits: count,
  estimates: count,
  estimateValuePaise: count,
  medianDaysToWin: { ...number, nullable: true },
  wonValuePaise: count,
  missingWonValues: count,
  health: object({ green: count, amber: count, red: count, unknown: count }),
  feedback: object({ count, average: { ...number, nullable: true } }),
  process: object({ firstCall: measure, nextAction: measure, intake: measure, visitToEstimate: measure }),
};
const source = { id: text, at: { type: "string", format: "date-time" } };
const evidence = { ...object(source), nullable: true };
const contribution = object({ ...measure.properties, pointsBps: { ...count, nullable: true } });
const ledger = object({
  projectId: text,
  name: text,
  leadId: text,
  wonAt: source.at,
  ownership: { ...text, enum: ["consistent", "reassigned", "unknown"] },
  agreement: evidence,
  bookingAdvance: { ...text, enum: ["unavailable", "unmet", "verified"] },
  bookingReceipt: evidence,
  design: evidence,
  designStatus: { ...text, enum: ["verified", "unmet", "unavailable"] },
  feedback: { ...object({ ...source, average: number, eligibilityBps: count }), nullable: true },
  process: object({
    firstCall: contribution,
    nextAction: contribution,
    intake: contribution,
    visitToEstimate: contribution,
  }),
});
export const SALES_PERFORMANCE_SCHEMAS = {
  SalesPerformanceReport: object({
    from: date,
    to: date,
    quarterStart: date,
    asOf: { type: "string", format: "date-time" },
    employees: { type: "array", items: object({ id: text, name: text }) },
    totals: object(metrics),
    rows: { type: "array", items: object({ employeeId: text, name: text, ...metrics }) },
    unattributed: count,
    ledger: { type: "array", items: ledger },
  }),
};
export const SALES_PERFORMANCE_SUMMARIES = {
  "GET /sales-performance":
    "Sales performance for self or team. Optional India dates from and to (up to 366 days), employeeId only for Super Admin.",
} as const;
export function salesPerformanceResponsesFor(
  key: string,
): Readonly<Record<string, Readonly<Record<string, unknown>>>> | undefined {
  if (key !== "GET /sales-performance") return undefined;
  return {
    "200": {
      description: "Reporting period, live health, quarter-to-date won value and process evidence.",
      content: {
        "application/json": { schema: object({ data: { $ref: "#/components/schemas/SalesPerformanceReport" } }) },
      },
    },
    "400": { description: "Invalid reporting dates or filter." },
    "401": { description: "Authentication required." },
    "403": { description: "Only Sales self and Super Admin can access this report." },
  };
}
