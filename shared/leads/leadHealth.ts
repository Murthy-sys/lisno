// Keep runtime values inside the backend build root and share them with the UI.
export {
  LEAD_HEALTH_BANDS,
  LEAD_HEALTH_BAND_LABELS,
  LEAD_HEALTH_GREEN_FROM,
  LEAD_HEALTH_AMBER_FROM,
  LEAD_HEALTH_MAX,
  LEAD_HEALTH_FACTOR_LABELS,
  SCORED_LEAD_STAGES,
  LEAD_RED_DECISION_DAYS,
  SALES_BENCHMARK_MINIMUM_SAMPLE,
  LEAD_SUGGESTION_TEXT,
  HISTORICAL_DEAL_OUTCOMES,
  HISTORICAL_DEAL_SOURCE_MAX_LENGTH,
  HISTORICAL_DEAL_PROPERTY_TYPE_MAX_LENGTH
} from "../../backend/src/contracts/lead-health";
export type {
  LeadHealth,
  LeadHealthBand,
  LeadHealthProgressBasis,
  ScoredLeadStage,
  StageBenchmark,
  LeadBenchmarkComparison,
  LeadSuggestionRule,
  ConversionRow,
  SalesBenchmarks,
  HistoricalDeal,
  HistoricalDealOutcome
} from "../../backend/src/contracts/lead-health";
