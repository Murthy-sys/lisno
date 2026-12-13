import { ProjectId } from "../../components/projects/ProjectId";
import { useInfiniteQuery } from "@tanstack/react-query";
import { ArrowUpRight, CalendarClock } from "lucide-react";
import { Link } from "react-router-dom";
import { useEffect } from "react";

import type { ProjectFinanceBucket } from "../../api/types";
import { useAuth } from "../../auth/AuthProvider";
import { Button } from "../../components/ui/Button";
import { PageHeader } from "../../components/ui/PageHeader";
import { PageState } from "../../components/ui/PageState";
import { StatusBadge, type StatusTone } from "../../components/ui/StatusBadge";
import { Surface } from "../../components/ui/Surface";
import { formatPaise } from "./financeFormat";
import { PortfolioFinanceChart } from "./ProjectFinanceChart";
import { getProjectFinanceBuckets, projectFinanceKeys } from "./projectFinanceApi";
import { DesignPaymentConfirmations } from "./DesignPaymentConfirmations";
import { SuperAdminProjectBudgets } from "./SuperAdminProjectBudgets";

const deadlineDate = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeZone: "UTC"
});

export function FinanceOverviewPage() {
  const auth = useAuth();
  return auth.user?.role === "super_admin" ? <SuperAdminProjectBudgets /> : <FinanceHeadOverview />;
}

function FinanceHeadOverview() {
  const query = useInfiniteQuery({
    queryKey: projectFinanceKeys.projects,
    queryFn: ({ pageParam }) => getProjectFinanceBuckets(pageParam),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => lastPage.pagination.hasMore
      ? lastPage.pagination.offset + lastPage.pagination.limit
      : undefined
  });
  const pages = query.data?.pages ?? [];
  const buckets = pages.flatMap((page) => page.items);
  const firstPage = pages[0];
  const summary = firstPage?.summary ?? null;

  useEffect(() => {
    if (query.hasNextPage && !query.isFetchingNextPage && !query.isFetchNextPageError) {
      void query.fetchNextPage();
    }
  }, [
    query.fetchNextPage,
    query.hasNextPage,
    query.isFetchNextPageError,
    query.isFetchingNextPage
  ]);

  return (
    <section className="finance-overview" aria-labelledby="finance-overview-title">
      <PageHeader
        id="finance-overview-title"
        eyebrow="Commercial control"
        title="Portfolio finance"
        description="Every client-approved estimate in one view, with GST, net revenue, the fixed 20% profit reserve, project expenses, and remaining cost budget shown separately."
        metadata={summary ? (
          <StatusBadge
            tone="info"
            label={`${summary.projectCount} client-approved ${summary.projectCount === 1 ? "project" : "projects"}`}
          />
        ) : undefined}
      />
      <DesignPaymentConfirmations />
      {query.isPending ? <PageState state="loading" message="Loading portfolio finance…" /> : null}
      {query.isError ? <PageState state="error" message="Portfolio finance could not be loaded." action={{ label: "Try again", onAction: () => void query.refetch() }} /> : null}
      {summary ? (
        <PortfolioFinanceChart summary={summary} />
      ) : null}
      {firstPage && buckets.length === 0 ? <PageState state="empty" message="Client-approved estimates will appear here with their project budgets." /> : null}
      {buckets.length ? (
        <Surface as="section" className="finance-projects" aria-labelledby="finance-projects-title">
          <div className="section-heading finance-projects__heading">
            <div>
              <p className="eyebrow">Project-level control</p>
              <h2 id="finance-projects-title">Client-approved project budgets</h2>
              <p>Select a project to open its complete financial details.</p>
            </div>
            <span>{query.hasNextPage ? `${buckets.length} of ${firstPage?.pagination.total ?? 0} loading` : `${buckets.length} ${buckets.length === 1 ? "project" : "projects"}`}</span>
          </div>
          <ul className="finance-projects__list" aria-label="Client-approved project budget list">
            {buckets.map((bucket) => <FinanceProjectCard bucket={bucket} key={bucket.id} />)}
          </ul>
          {query.isFetchingNextPage ? <p className="finance-projects__loading" role="status">Loading remaining approved projects…</p> : null}
          {query.isFetchNextPageError ? (
            <Button
              variant="secondary"
              className="finance-projects__load-more"
              busy={query.isFetchingNextPage}
              busyLabel="Retrying projects…"
              onClick={() => void query.fetchNextPage()}
            >
              Retry remaining projects
            </Button>
          ) : null}
        </Surface>
      ) : null}
    </section>
  );
}

function FinanceProjectCard({ bucket }: { bucket: ProjectFinanceBucket }) {
  const schedule = schedulePresentation(bucket);
  const workflowStatus = bucket.status === "pending_design"
    ? { label: "Awaiting design approval", tone: "warning" as const }
    : bucket.status === "open"
      ? { label: "Finance active", tone: "success" as const }
      : { label: "Finance closed", tone: "neutral" as const };
  const remaining = bucket.vendorExpenses?.unresolved ? null : bucket.remainingBudgetPaise;
  const overBudget = remaining !== null && bucket.overBudget;
  const showScheduleRisk = schedule.tone === "danger" || schedule.tone === "warning";
  return (
    <li className="finance-projects__item">
      <article className={`finance-project-card${overBudget ? " finance-project-card--risk" : ""}`}>
        <Link
          className="finance-project-card__link"
          to={`/finance/projects/${encodeURIComponent(bucket.projectId)}`}
          aria-label={`View ${bucket.projectName} financial details`}
        >
          <div className="finance-project-card__identity">
            <h3>{bucket.projectName}</h3><ProjectId projectNumber={bucket.projectNumber} />
            <div className="finance-project-card__badges">
              <StatusBadge tone={workflowStatus.tone} label={workflowStatus.label} />
              {overBudget ? <StatusBadge tone="danger" label="Over budget" /> : null}
              {showScheduleRisk ? <StatusBadge tone={schedule.tone} label={schedule.label} /> : null}
            </div>
          </div>
          <dl className="finance-project-card__summary">
            <div>
              <dt>Client-approved value</dt>
              <dd>{formatPaise(bucket.approvedContractTotalPaise)}</dd>
            </div>
            <div className={overBudget ? "finance-project-card__budget finance-project-card__budget--risk" : "finance-project-card__budget"}>
              <dt>{overBudget ? "Budget overrun" : "Remaining budget"}</dt>
              <dd>{remaining === null ? "Vendor payments need reconciliation" : formatPaise(Math.abs(remaining))}</dd>
            </div>
          </dl>
          <div className="finance-project-card__deadline">
            <CalendarClock aria-hidden="true" />
            <span>{schedule.detail}</span>
            {bucket.overdueTaskCount > 0 ? <strong>{bucket.overdueTaskCount} overdue {bucket.overdueTaskCount === 1 ? "task" : "tasks"}</strong> : null}
          </div>
          <span className="finance-project-card__action">View financial details <ArrowUpRight aria-hidden="true" /></span>
        </Link>
      </article>
    </li>
  );
}

function schedulePresentation(bucket: ProjectFinanceBucket): { label: string; detail: string; tone: StatusTone } {
  if (!bucket.deadlineAt || bucket.deadlineStatus === "unavailable") return { label: "Deadline unavailable", detail: "No verified project deadline is recorded", tone: "warning" };
  const formatted = deadlineDate.format(new Date(bucket.deadlineAt));
  switch (bucket.deadlineStatus) {
    case "overdue":
      return { label: `${bucket.overdueDays}d overdue`, detail: `Deadline passed on ${formatted}`, tone: "danger" };
    case "completed_late":
      return { label: "Completed late", detail: `Completed after the ${formatted} deadline`, tone: "warning" };
    case "completed_on_time":
      return { label: "Completed on time", detail: `Deadline was ${formatted}`, tone: "success" };
    case "completed_date_unknown":
      return { label: "Completion date unavailable", detail: "Project is complete, but its actual completion date was not recorded", tone: "warning" };
    case "on_track":
      return { label: "On track", detail: `Deadline ${formatted}`, tone: "info" };
  }
}
