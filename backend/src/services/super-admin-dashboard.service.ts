import { dashboardHeadlineHistory } from "../domain/dashboard-headline-history.js";
import type {
  DashboardPeriod,
  DashboardProjectFilters,
  DashboardWorkforceFilters,
  SuperAdminDashboardOverview,
  SuperAdminDashboardPeriodDays,
  SuperAdminDashboardProjectsPage,
  SuperAdminDashboardWorkforcePage
} from "../contracts/super-admin-dashboard.js";
import { ApiError } from "../middleware/errors.js";
import type { AppRepository, DashboardPageResult } from "../repositories/types.js";
import type { PublicUser } from "./auth.service.js";
import type { Clock } from "./workflow.js";
import { dashboardComparisonWindow } from "../domain/super-admin-dashboard.js";

export interface SuperAdminDashboardService {
  overview(actor: PublicUser, periodDays: SuperAdminDashboardPeriodDays): Promise<SuperAdminDashboardOverview>;
  projects(
    actor: PublicUser,
    periodDays: SuperAdminDashboardPeriodDays,
    filters: DashboardProjectFilters
  ): Promise<SuperAdminDashboardProjectsPage>;
  workforce(
    actor: PublicUser,
    periodDays: SuperAdminDashboardPeriodDays,
    filters: DashboardWorkforceFilters
  ): Promise<SuperAdminDashboardWorkforcePage>;
}

export function createSuperAdminDashboardService(
  repository: AppRepository,
  clock: Clock
): SuperAdminDashboardService {
  return {
    async overview(actor, periodDays) {
      await requireActiveSuperAdmin(repository, actor);
      const observedAt = clock();
      const comparisonWindow = dashboardComparisonWindow(observedAt, periodDays);
      const overview = await repository.readSuperAdminDashboardOverview({
        observedAt: observedAt.toISOString(),
        startAt: comparisonWindow.current.startAt,
        endAt: comparisonWindow.current.endAt,
        previousStartAt: comparisonWindow.previous.startAt,
        previousEndAt: comparisonWindow.previous.endAt,
        periodDays
      });
      const headlineHistory = await repository.listDashboardHeadlineObservations(comparisonWindow.previous.startAt, comparisonWindow.current.endAt)
        .then(observations => dashboardHeadlineHistory(comparisonWindow, observations), () => dashboardHeadlineHistory(comparisonWindow, [], "source_unavailable"));
      const numbers = await repository.findProjectNumbers(overview.risk.topProjects.map(project => project.projectId));
      return { ...overview, headlineHistory, risk: { ...overview.risk, topProjects: overview.risk.topProjects.map(project => ({
        ...project, projectNumber: numbers.get(project.projectId) ?? null
      })) } };
    },

    async projects(actor, periodDays, filters) {
      await requireActiveSuperAdmin(repository, actor);
      const observedAt = clock();
      const reportingPeriod = dashboardPeriod(observedAt, periodDays);
      const page = await repository.pageSuperAdminDashboardProjects(
        observedAt.toISOString(),
        filters
      );
      const numbers = await repository.findProjectNumbers(page.items.map(project => project.projectId));
      return dashboardPage(
        observedAt,
        reportingPeriod,
        filters,
        { ...page, items: page.items.map(project => ({ ...project, projectNumber: numbers.get(project.projectId) ?? null })) }
      );
    },

    async workforce(actor, periodDays, filters) {
      await requireActiveSuperAdmin(repository, actor);
      const observedAt = clock();
      const reportingPeriod = dashboardPeriod(observedAt, periodDays);
      const page = await repository.pageSuperAdminDashboardWorkforce({
        observedAt: observedAt.toISOString(),
        startAt: reportingPeriod.startAt,
        endAt: reportingPeriod.endAt,
        periodDays,
        filters
      });
      return dashboardPage(
        observedAt,
        reportingPeriod,
        filters,
        page
      );
    }
  };
}

async function requireActiveSuperAdmin(
  repository: AppRepository,
  actor: PublicUser
): Promise<void> {
  const stored = await repository.findUserById(actor.id);
  if (
    !stored ||
    !stored.active ||
    stored.deletedAt ||
    stored.role !== actor.role || stored.role !== "super_admin"
  ) {
    throw new ApiError(401, "INVALID_TOKEN", "Authentication token is invalid.");
  }
}

function dashboardPeriod(observedAt: Date, days: SuperAdminDashboardPeriodDays): DashboardPeriod {
  const start = new Date(Date.UTC(
    observedAt.getUTCFullYear(),
    observedAt.getUTCMonth(),
    observedAt.getUTCDate()
  ));
  start.setUTCDate(start.getUTCDate() - (days - 1));
  return {
    days,
    startAt: start.toISOString(),
    endAt: observedAt.toISOString()
  };
}

function dashboardPage<T>(
  observedAt: Date,
  period: DashboardPeriod,
  pagination: { limit: number; offset: number },
  page: DashboardPageResult<T>
) {
  return {
    observedAt: observedAt.toISOString(),
    period,
    items: page.items,
    pagination: {
      limit: pagination.limit,
      offset: pagination.offset,
      total: page.total,
      hasMore: pagination.offset + page.items.length < page.total
    },
    dataQuality: page.dataQuality
  };
}
