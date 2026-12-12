import type { DashboardComparisonWindow, DashboardHeadlineCounts, DashboardHeadlineHistory, DashboardHeadlineHistoryPoint, DashboardHeadlineObservation, DashboardPeriod } from "../contracts/super-admin-dashboard.js";

/** Version 2 excludes unproven project commitment dates from overdue counts. */
export const HEADLINE_DEFINITION_VERSION = 2 as const;

export const unavailableHeadlineCounts = (): DashboardHeadlineCounts => ({ total: null, completed: null, active: null, onHold: null, liveOverdue: null });
export function headlineObservationSlot(observedAt: string): string {
  const time = new Date(observedAt);
  if (!Number.isFinite(time.getTime())) throw new TypeError("Invalid observation timestamp.");
  time.setUTCMinutes(0, 0, 0);
  return time.toISOString();
}
export function dashboardHeadlineHistory(window: DashboardComparisonWindow, observations: DashboardHeadlineObservation[], unavailableReason: "not_observed" | "source_unavailable" = "not_observed"): DashboardHeadlineHistory {
  function points(period: DashboardPeriod): DashboardHeadlineHistoryPoint[] {
    const byDay = new Map<string, DashboardHeadlineObservation>();
    for (const observation of observations) {
      if (observation.definitionVersion !== HEADLINE_DEFINITION_VERSION || observation.observedAt < period.startAt || observation.observedAt > period.endAt) continue;
      const day = observation.observedAt.slice(0, 10);
      if (!byDay.has(day) || byDay.get(day)!.observedAt < observation.observedAt) byDay.set(day, observation);
    }
    return Array.from({ length: period.days }, (_, index) => {
      const day = new Date(period.startAt); day.setUTCDate(day.getUTCDate() + index);
      const date = day.toISOString().slice(0, 10); const observation = byDay.get(date);
      return { date, observedAt: observation?.observedAt ?? null, partialDay: date === period.endAt.slice(0, 10),
        source: observation ? "observation" : "unavailable", counts: observation?.counts ?? unavailableHeadlineCounts(), reason: observation ? observation.reason : unavailableReason };
    });
  }
  return { definitionVersion: HEADLINE_DEFINITION_VERSION, cadence: "hourly", window, current: points(window.current), previous: points(window.previous) };
}
