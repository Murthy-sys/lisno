import { SalesBonusLedger } from "./SalesBonusLedger";
import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import type { SalesMetrics, SalesPerformanceReport } from "../../../../backend/src/contracts/sales-performance";
import { apiClient } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { PageHeader } from "../../components/ui/PageHeader";
import { AsyncState } from "../../components/ui/AsyncState";
import { Button } from "../../components/ui/Button";
import { SalesLossAlerts } from "../sales-benchmarks/SalesLossAlerts";
import "./salesPerformance.css";

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0 });
const rupees = (paise: number) => money.format(paise / 100);
const ratio = (n: number, d: number) => d ? (100 * n / d).toLocaleString("en-IN", { maximumFractionDigits: 1 }) + "%" : "No data";
const date = (value: string) => new Date(value).toLocaleDateString("en-GB", {
  day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata"
});
const processLabels = {
  firstCall: "First call within 2 working hours",
  nextAction: "Next action on time",
  intake: "Required fields complete at first estimate",
  visitToEstimate: "Estimate sent within 72 hours of a visit"
} as const;
const bands = ["green", "amber", "red", "unknown"] as const;
const bandLabels = { green: "Green", amber: "Amber", red: "Red", unknown: "Unscored" };

function HealthMix({ health }: Pick<SalesMetrics, "health">) {
  const total = bands.reduce((sum, band) => sum + health[band], 0);
  return <section aria-label="Current lead health" className="sales-report__mix">
    <h2>Current lead health</h2>
    {total ? <>
      <div className="sales-report__bar" aria-hidden="true">{bands.map(band =>
        <span key={band} data-band={band} style={{ flexGrow: health[band] }} />)}</div>
      <dl>{bands.map(band => <div key={band}><dt>{bandLabels[band]}</dt><dd>{health[band]}</dd></div>)}</dl>
    </> : <p>No active leads.</p>}
  </section>;
}

function Process({ process }: Pick<SalesMetrics, "process">) {
  return <section>
    <h2>Process follow-through</h2>
    <p>For leads assigned in the selected period. Rates exclude pending deadlines and missing evidence.</p>
    <div className="sales-report__scroll" tabIndex={0} role="region" aria-label="Process measures">
      <table><thead><tr><th scope="col">Measure</th><th scope="col">Met</th><th scope="col">Rate</th>
        <th scope="col">Pending</th><th scope="col">Unavailable</th><th scope="col">Latest evidence</th></tr></thead>
        <tbody>{(Object.keys(processLabels) as (keyof typeof processLabels)[]).map(key => {
          const m = process[key];
          return <tr key={key}><th scope="row">{processLabels[key]}</th><td>{m.passed} / {m.total}</td>
            <td>{ratio(m.passed, m.total)}</td><td>{m.pending}</td><td>{m.unavailable}</td>
            <td>{m.latestAt ? date(m.latestAt) : "Unavailable"}</td></tr>;
        })}</tbody>
      </table>
    </div>
  </section>;
}

function Report({ data, team }: { data: SalesPerformanceReport; team: boolean }) {
  const m = data.totals;
  const first = m.process.firstCall;
  const figures = [
    ["Leads assigned", m.assigned, "Distinct leads"],
    ["First call on time", ratio(first.passed, first.total), first.passed + " of " + first.total + " measured"],
    ["Site visits", m.visits, "Completed visits"],
    ["Estimates sent", m.estimates, rupees(m.estimateValuePaise) + " · latest verified send per estimate"],
    ["Lead conversion", ratio(m.won, m.assigned), m.won + " of " + m.assigned + " assignments won"],
    ["Median time to win", m.medianDaysToWin == null ? "No wins" : m.medianDaysToWin + " days", "Wins in this period"],
    ["Quarterly won value", m.missingWonValues && !m.wonValuePaise ? "Unavailable" : rupees(m.wonValuePaise),
      date(data.quarterStart) + " to " + date(data.to) + (m.missingWonValues ? " · Missing values: " + m.missingWonValues : "")],
    ["Client feedback", m.feedback.average == null ? "No ratings" : m.feedback.average.toFixed(2) + " / 5",
      m.feedback.count + (m.feedback.count === 1 ? " survey" : " surveys")]
  ] as const;
  return <>
    <header className="sales-report__period"><h2>{team ? data.rows.length === 1 ? data.rows[0]?.name : "Team overview" : "Your results"}</h2>
      <p>{date(data.from)} to {date(data.to)} · India time</p></header>
    {m.assigned === 0 && <p>No recorded assignments in this period. Activity on older leads is included below.</p>}
    <dl className="sales-report__figures">{figures.map(([name, value, note]) =>
      <div key={name}><dt>{name}</dt><dd>{value}</dd><dd>{note}</dd></div>)}</dl>
    {data.unattributed > 0 && <p>Leads without assignment evidence in this report: {data.unattributed}. They are excluded from assignment totals.</p>}
    <HealthMix health={m.health} />
    {team && <section><h2>Sales team</h2>
      <p>Choose an employee above to see their process measures and ratings.</p>
      <div className="sales-report__scroll" tabIndex={0} role="region" aria-label="Sales employee comparisons">
        <table><thead><tr>{["Employee", "Assigned", "Won", "Conversion", "First call on time", "Visits", "Sent", "Quarterly won value"].map(h =>
          <th scope="col" key={h}>{h}</th>)}</tr></thead>
          <tbody>{data.rows.map(row => <tr key={row.employeeId}><th scope="row">{row.name}</th>
            <td>{row.assigned}</td><td>{row.won}</td><td>{ratio(row.won, row.assigned)}</td>
            <td>{ratio(row.process.firstCall.passed, row.process.firstCall.total)}</td>
            <td>{row.visits}</td><td>{row.estimates}</td>
            <td>{row.missingWonValues && !row.wonValuePaise ? "Unavailable" : rupees(row.wonValuePaise)}
              {row.missingWonValues > 0 && <small> Missing values: {row.missingWonValues}</small>}</td></tr>)}</tbody>
        </table>
      </div>
    </section>}
    <Process process={m.process} />
    <SalesBonusLedger rows={data.ledger ?? []} />
    <p>Updated {date(data.asOf)}. Health reflects current ownership. Won values use approved contracts.</p>
  </>;
}

export function SalesPerformancePage() {
  const { user } = useAuth();
  const team = user?.role === "super_admin";
  const [filter, setFilter] = useState("");
  const [error, setError] = useState("");
  const query = useQuery({
    queryKey: ["sales-performance", user?.id, team, filter],
    queryFn: ({ signal }) => apiClient.get<SalesPerformanceReport>("/sales-performance" + filter, { signal, showGlobalLoader: false }),
    enabled: team || user?.role === "estimator_sales",
    placeholderData: (previous, prior) => prior?.queryKey[1] === user?.id && prior?.queryKey[2] === team ? previous : undefined,
    retry: false
  });
  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const from = String(form.get("from") ?? "");
    const to = String(form.get("to") ?? "");
    const employee = String(form.get("employeeId") ?? "");
    const days = (Date.parse(to) - Date.parse(from)) / 86400000;
    if (!!from !== !!to || days < 0 || days >= 366) {
      setError("Choose both dates in order, up to 366 days inclusive.");
      return;
    }
    setError("");
    const params = new URLSearchParams();
    if (from && to) { params.set("from", from); params.set("to", to); }
    if (team && employee) params.set("employeeId", employee);
    const next = params.size ? "?" + params.toString() : "";
    if (filter === next) void query.refetch();
    else setFilter(next);
  }
  const today = new Intl.DateTimeFormat("sv-SE", {timeZone:"Asia/Kolkata"}).format(new Date());
  return <section className="sales-report" aria-labelledby="sales-performance-title">
    <PageHeader id="sales-performance-title" eyebrow="Sales" title={team ? "Sales team performance" : "My performance"}
      description="Leave dates empty for this month. Dates and deadlines use India time." />
    <form onSubmit={apply} onReset={() => { setFilter(""); setError(""); }}>
      <label>From<input type="date" name="from" max={today} /></label>
      <label>To<input type="date" name="to" max={today} /></label>
      {team && <label>Employee<select name="employeeId"><option value="">Whole team</option>
        {query.data?.employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}</select></label>}
      <Button type="submit">Apply</Button><Button type="reset" variant="secondary">Reset</Button>
    </form>
    {error && <p role="alert">{error}</p>}
    <div aria-live="polite" className="sales-report__body">
      {query.isPending || query.isPlaceholderData ? <AsyncState state="loading" message="Loading performance…" />
        : query.isError ? <AsyncState state="error" message="Performance could not be loaded." actionLabel="Try again" onAction={() => void query.refetch()} />
        : <Report data={query.data} team={team} />}
    </div>
    {team && <SalesLossAlerts />}
  </section>;
}
