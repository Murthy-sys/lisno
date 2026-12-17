export interface SalesMeasure {
  passed: number;
  total: number;
  pending: number;
  unavailable: number;
  latestAt: string | null;
}
export interface SalesMetrics {
  assigned: number;
  won: number;
  visits: number;
  estimates: number;
  estimateValuePaise: number;
  medianDaysToWin: number | null;
  wonValuePaise: number;
  missingWonValues: number;
  health: { green: number; amber: number; red: number; unknown: number };
  feedback: { count: number; average: number | null };
  process: Record<"firstCall" | "nextAction" | "intake" | "visitToEstimate", SalesMeasure>;
}
export interface SalesPerformanceReport {
  from: string;
  to: string;
  quarterStart: string;
  asOf: string;
  employees: { id: string; name: string }[];
  totals: SalesMetrics;
  rows: (SalesMetrics & { employeeId: string; name: string })[];
  unattributed: number;
  ledger: SalesLedgerRow[];
}

export interface LedgerSource {
  id: string;
  at: string;
}
export interface SalesLedgerRow {
  projectId: string;
  name: string;
  leadId: string;
  wonAt: string;
  ownership: "consistent" | "reassigned" | "unknown";
  agreement: LedgerSource | null;
  bookingAdvance: "unavailable" | "unmet" | "verified";
  bookingReceipt?: LedgerSource | null;
  design: LedgerSource | null;
  designStatus: "verified" | "unmet" | "unavailable";
  feedback: (LedgerSource & { average: number; eligibilityBps: number }) | null;
  process: Record<keyof SalesMetrics["process"], SalesMeasure & { pointsBps: number | null }>;
}
