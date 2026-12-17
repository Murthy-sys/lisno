import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { AsyncState } from "../../components/ui/AsyncState";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { PageHeader } from "../../components/ui/PageHeader";
import { PastDealPanel } from "./PastDealPanel";
import {
  deletePastDeal,
  getPastDeals,
  getSalesBenchmarks,
  salesBenchmarkKeys,
  type PastDeal,
  type SalesBenchmarks
} from "./salesBenchmarksApi";
import {
  budgetBandLabel,
  dealCount,
  formatCalendarDate,
  formatDays,
  formatFigure,
  formatRate,
  formatRupees,
  lostReasonLabel,
  notEnough,
  outcomeLabel,
  stageLabel
} from "./salesBenchmarksPresentation";
import "./salesBenchmarks.css";

const isDenied = (error: unknown) => error instanceof ApiError && (error.status === 401 || error.status === 403);

export function SalesBenchmarksPage() {
  const auth = useAuth();
  const canManage = hasFrontendPermission(auth.authorization ?? null, "sales.historical_deals.manage");
  const figures = useQuery({ queryKey: salesBenchmarkKeys.figures(), queryFn: ({ signal }) => getSalesBenchmarks(signal), retry: false });
  const pastDeals = useQuery({ queryKey: salesBenchmarkKeys.pastDeals(), queryFn: ({ signal }) => getPastDeals(signal), retry: false });

  return (
    <section className="sales-benchmarks" aria-labelledby="sales-benchmarks-title">
      <PageHeader id="sales-benchmarks-title" eyebrow="Sales" title="Sales benchmarks"
        description="How closed deals moved through the pipeline, from closed leads with recorded stage dates and the past deals entered below." />
      {isDenied(figures.error) || isDenied(pastDeals.error)
        ? <p role="alert">Sales benchmarks are not available to your account.</p>
        : <>
          {figures.isPending
            ? <AsyncState state="loading" message="Loading sales benchmarks…" />
            : figures.isError
              ? <AsyncState state="error" message="Sales benchmarks could not be loaded." actionLabel="Try again" onAction={() => void figures.refetch()} />
              : <BenchmarkFigures data={figures.data} />}
          <PastDeals query={pastDeals} canManage={canManage} />
        </>}
    </section>
  );
}

function Figure({ value, sample, minimum }: { value: string | null; sample: number; minimum: number }) {
  return value === null ? <span className="sales-benchmarks__not-enough">{notEnough(sample, minimum)}</span> : <>{value}</>;
}

function BenchmarkFigures({ data }: { data: SalesBenchmarks }) {
  const minimum = data.minimumSample;
  if (data.closedDeals === 0) {
    return <AsyncState state="empty" message="No closed deals yet. Benchmarks appear once leads are won or lost, or past deals are added below." />;
  }
  return <>
    <dl className="sales-benchmarks__summary" aria-label="Benchmark summary">
      <div><dt>Closed deals counted</dt><dd>{formatFigure(data.closedDeals)}</dd></div>
      <div><dt>Average deal value</dt><dd><Figure value={data.averageDealValueRupees === null ? null : formatRupees(data.averageDealValueRupees)} sample={data.dealValueSample} minimum={minimum} /></dd></div>
      <div><dt>Average days to close</dt><dd><Figure value={data.averageDaysToClose == null ? null : formatDays(data.averageDaysToClose)} sample={data.daysToCloseSample} minimum={minimum} /></dd></div>
      <div><dt>Median days to close</dt><dd><Figure value={data.medianDaysToClose === null ? null : formatDays(data.medianDaysToClose)} sample={data.daysToCloseSample} minimum={minimum} /></dd></div>
    </dl>

    <BenchmarkTable caption="Time in each stage" columns={["Stage", "Won median days", "Lost median days"]} empty="No stage times recorded yet."
      rows={data.stages.map((row) => ({
        key: row.stage,
        header: stageLabel(row.stage),
        cells: [
          <Figure key="won" value={row.wonMedianDays === null ? null : `${formatDays(row.wonMedianDays)} (${dealCount(row.wonSample)})`} sample={row.wonSample} minimum={minimum} />,
          <Figure key="lost" value={row.lostMedianDays === null ? null : `${formatDays(row.lostMedianDays)} (${dealCount(row.lostSample)})`} sample={row.lostSample} minimum={minimum} />
        ]
      }))} />

    <BenchmarkTable caption="Stage conversion" columns={["From → to", "Eligible", "Direct", "Skipped", "Insufficient evidence", "Rate"]} empty="No stage movements recorded yet."
      rows={data.stageConversion.map((row) => ({
        key: `${row.fromStage}:${row.toStage}`,
        header: <>{stageLabel(row.fromStage)} <span aria-hidden="true">→</span><span className="sr-only">to</span> {stageLabel(row.toStage)}</>,
        cells: [formatFigure(row.entered), formatFigure(row.advanced), formatFigure(row.skipped), formatFigure(row.insufficient), <Figure key="rate" value={row.rate === null ? null : formatRate(row.rate)} sample={row.entered} minimum={minimum} />]
      }))} />

    <ConversionTable caption="Conversion by source" keyHeading="Source" rows={data.bySource} label={(key) => key} minimum={minimum} empty="No closed deals with a source yet." />
    <ConversionTable caption="Conversion by budget band" keyHeading="Budget band" rows={data.byBudgetBand} label={budgetBandLabel} minimum={minimum} empty="No closed deals with a budget band yet." />

    <section className="sales-benchmarks__section" aria-labelledby="sales-benchmarks-patterns">
      <h2 id="sales-benchmarks-patterns">Patterns to look at</h2>
      {data.lostReasonFlags.length
        ? <ul className="sales-benchmarks__flags">{data.lostReasonFlags.map((flag) => (
          <li key={`${flag.stage}:${flag.lostReason}`}>{lostReasonLabel(flag.lostReason)} — {flag.count} losses at {stageLabel(flag.stage)}</li>
        ))}</ul>
        : <p className="sales-benchmarks__empty">No lost reason has repeated at one stage yet.</p>}
    </section>
  </>;
}

interface TableRow { key: string; header: ReactNode; cells: ReactNode[] }

function BenchmarkTable({ caption, columns, rows, empty }: { caption: string; columns: string[]; rows: TableRow[]; empty: string }) {
  return (
    <div className="sales-benchmarks__table-wrap">
      <table className="sales-benchmarks__table">
        <caption>{caption}</caption>
        <thead><tr>{columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr></thead>
        <tbody>
          {rows.length
            ? rows.map((row) => <tr key={row.key}><th scope="row">{row.header}</th>{row.cells.map((cell, index) => <td key={index}>{cell}</td>)}</tr>)
            : <tr><td colSpan={columns.length} className="sales-benchmarks__empty">{empty}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function ConversionTable({ caption, keyHeading, rows, label, minimum, empty }: {
  caption: string; keyHeading: string; rows: SalesBenchmarks["bySource"]; label: (key: string) => string; minimum: number; empty: string;
}) {
  return <BenchmarkTable caption={caption} columns={[keyHeading, "Closed", "Won", "Win rate"]} empty={empty}
    rows={rows.map((row) => ({
      key: row.key,
      header: label(row.key),
      cells: [formatFigure(row.closed), formatFigure(row.won), <Figure key="rate" value={row.rate === null ? null : formatRate(row.rate)} sample={row.closed} minimum={minimum} />]
    }))} />;
}

type PanelState = { mode: "add" } | { mode: "edit"; deal: PastDeal } | null;

function PastDeals({ query, canManage }: { query: ReturnType<typeof useQuery<{ items: PastDeal[] }>>; canManage: boolean }) {
  const queryClient = useQueryClient();
  const [panel, setPanel] = useState<PanelState>(null);
  const [removing, setRemoving] = useState<PastDeal | null>(null);
  const [notice, setNotice] = useState("");
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [removedId, setRemovedId] = useState<string | null>(null);
  const items = query.data?.items ?? [];

  // The removed row took its Remove button with it, so focus moves to the section instead of being lost.
  useEffect(() => {
    if (!removedId || removing || items.some((deal) => deal.id === removedId)) return;
    headingRef.current?.focus();
    setRemovedId(null);
  }, [items, removedId, removing]);

  const remove = useMutation({
    mutationFn: (deal: PastDeal) => deletePastDeal(deal.id),
    onSuccess: async (_result, deal) => {
      await queryClient.invalidateQueries({ queryKey: salesBenchmarkKeys.all });
      setRemoving(null);
      setRemovedId(deal.id);
      setNotice("Past deal removed.");
    }
  });
  const closeRemove = () => { if (!remove.isPending) { setRemoving(null); remove.reset(); } };
  const describe = (deal: PastDeal) => `${outcomeLabel(deal.outcome)} deal from ${deal.source}, closed ${formatCalendarDate(deal.closedDate)}`;

  return (
    <section className="sales-benchmarks__section" aria-labelledby="sales-benchmarks-past-deals">
      <div className="sales-benchmarks__section-head">
        <div>
          <h2 id="sales-benchmarks-past-deals" ref={headingRef} tabIndex={-1}>Past deals</h2>
          <p>Closed deals from before stage dates were recorded. They feed the benchmarks and appear nowhere else.</p>
        </div>
        {canManage ? <Button type="button" onClick={() => { setNotice(""); setPanel({ mode: "add" }); }}>Add past deal</Button> : null}
      </div>
      {notice ? <p role="status" className="sales-benchmarks__notice">{notice}</p> : null}
      {query.isPending
        ? <AsyncState state="loading" message="Loading past deals…" />
        : query.isError
          ? <AsyncState state="error" message="Past deals could not be loaded." actionLabel="Try again" onAction={() => void query.refetch()} />
          : items.length === 0
            ? <AsyncState state="empty" message={canManage ? "No past deals yet. Add one to give the benchmarks something to compare against." : "No past deals have been entered yet."} />
            : (
              <div className="sales-benchmarks__table-wrap">
                <table className="sales-benchmarks__table">
                  <caption className="sr-only">Past deals</caption>
                  <thead>
                    <tr>
                      <th scope="col">Outcome</th><th scope="col">Source</th><th scope="col">Budget band</th><th scope="col">Property type</th>
                      <th scope="col">Closed</th><th scope="col">Deal value</th><th scope="col">Entered by</th>
                      {canManage ? <th scope="col">Actions</th> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((deal) => (
                      <tr key={deal.id}>
                        <td>{outcomeLabel(deal.outcome)}{deal.outcome === "lost" && deal.lostReason ? <span className="sales-benchmarks__sub"> · {lostReasonLabel(deal.lostReason)}</span> : null}</td>
                        <th scope="row">{deal.source}</th>
                        <td>{deal.budgetBand ? budgetBandLabel(deal.budgetBand) : <NotRecorded />}</td>
                        <td>{deal.propertyType}</td>
                        <td><time dateTime={deal.closedDate}>{formatCalendarDate(deal.closedDate)}</time></td>
                        <td>{deal.dealValueRupees === null ? <NotRecorded /> : formatRupees(deal.dealValueRupees)}</td>
                        <td>{deal.enteredByName ?? <NotRecorded label="Unknown" />}</td>
                        {canManage ? (
                          <td>
                            <div className="sales-benchmarks__row-actions">
                              <Button type="button" variant="quiet" size="compact" aria-label={`Edit ${describe(deal)}`}
                                onClick={() => { setNotice(""); setPanel({ mode: "edit", deal }); }}>Edit</Button>
                              <Button type="button" variant="destructive-outline" size="compact" aria-label={`Remove ${describe(deal)}`}
                                onClick={() => { setNotice(""); remove.reset(); setRemoving(deal); }}>Remove</Button>
                            </div>
                          </td>
                        ) : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

      {panel && canManage ? (
        <PastDealPanel key={panel.mode === "edit" ? panel.deal.id : "new"} deal={panel.mode === "edit" ? panel.deal : undefined}
          onClose={() => setPanel(null)} onSaved={() => setNotice(panel.mode === "edit" ? "Past deal updated." : "Past deal added.")} />
      ) : null}

      {removing ? (
        <Dialog title="Remove this past deal?" eyebrow="Past deals" role="alertdialog" tone="danger" busy={remove.isPending} onClose={closeRemove}
          description={`${describe(removing)}. It will no longer count toward the benchmarks. This cannot be undone.`}>
          {remove.isError ? <p role="alert">{isDenied(remove.error) ? "Your account can no longer change past deals." : "The past deal could not be removed. Try again."}</p> : null}
          <div className="modal__actions">
            <Button type="button" variant="secondary" disabled={remove.isPending} data-dialog-initial-focus onClick={closeRemove}>Keep past deal</Button>
            <Button type="button" variant="destructive" busy={remove.isPending} busyLabel="Removing…" disabled={remove.isPending}
              onClick={() => remove.mutate(removing)}>Remove past deal</Button>
          </div>
        </Dialog>
      ) : null}
    </section>
  );
}

function NotRecorded({ label = "Not recorded" }: { label?: string }) {
  return <><span aria-hidden="true">—</span><span className="sr-only">{label}</span></>;
}
