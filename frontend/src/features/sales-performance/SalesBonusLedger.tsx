import type { LedgerSource, SalesLedgerRow } from "../../../../backend/src/contracts/sales-performance";

const measures = [
  ["firstCall", "First call", 20],
  ["nextAction", "Timely next actions", 25],
  ["intake", "Fields before estimation", 15],
  ["visitToEstimate", "Estimate within three days of visit", 20],
] as const;
const when = (at: string) => new Date(at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
function Source({ source }: { source: LedgerSource }) {
  return (
    <small>
      {source.id} · {when(source.at)}
    </small>
  );
}
export function SalesBonusLedger({ rows }: { rows: SalesLedgerRow[] }) {
  return (
    <section className="sales-ledger">
      <h2>Project bonus ledger</h2>
      <p>
        Projects won in this period. Process evidence runs through the selected end date. Approvals and surveys reflect
        current records. All amounts and payment authority are pending.
      </p>
      {!rows.length && <p>No won projects available for this period.</p>}
      {rows.map((row) => {
        const scores = Object.values(row.process).flatMap((m) => (m.pointsBps === null ? [] : [m.pointsBps]));
        return (
          <details key={row.projectId}>
            <summary>
              {row.name} · Won {when(row.wonAt)} ·{" "}
              {row.ownership === "reassigned"
                ? "Reassigned · beneficiary pending"
                : row.ownership === "unknown"
                  ? "Ownership unavailable"
                  : "Pool pending"}
            </summary>
            <small>
              Project {row.projectId} · Lead {row.leadId} · India time
            </small>
            <dl>
              <dt>Bonus pool</dt>
              <dd>Pending decision</dd>
              <dt>Closing · 25%</dt>
              <dd>
                {row.agreement ? (
                  <>
                    <span>Agreement acceptance recorded</span>
                    <Source source={row.agreement} />
                  </>
                ) : (
                  "Signed agreement unavailable"
                )}
                {row.bookingAdvance === "verified" && row.bookingReceipt && row.agreement ? (
                  <>
                    <span>Signed agreement and booking advance verified</span>
                    <Source source={row.bookingReceipt} />
                  </>
                ) : <small>{row.bookingAdvance === "unmet" ? "Booking advance outstanding" : "Booking advance unavailable"}</small>}
              </dd>
              <dt>Design · 25%</dt>
              <dd>
                {row.design ? (
                  <>
                    Final client approval verified
                    <Source source={row.design} />
                  </>
                ) : row.designStatus === "unmet" ? (
                  "Current final approval required"
                ) : (
                  "Approval evidence unavailable"
                )}
              </dd>
              <dt>Process · 30%</dt>
              <dd>
                {scores.length
                  ? scores.reduce((a, b) => a + b, 0) / 100 + " points verified"
                  : "Verified points unavailable"}{" "}
                · Final score pending
                {measures.map(([key, label, weight]) => {
                  const m = row.process[key];
                  return (
                    <small key={key}>
                      {label} · {m.pointsBps === null ? (m.pending ? "Pending" : "Unavailable") : m.pointsBps / 100} /{" "}
                      {weight} points{m.total > 0 && " (" + m.passed + " of " + m.total + " met)"}
                      {m.unavailable > 0 && " · " + m.unavailable + " unavailable"}
                      {m.latestAt && " · " + when(m.latestAt)}
                    </small>
                  );
                })}
                <small>Design handover · 20 points pending criteria</small>
              </dd>
              <dt>Feedback · 20%</dt>
              <dd>
                {row.feedback ? (
                  <>
                    {row.feedback.average} / 5 · {row.feedback.eligibilityBps / 100}% of component
                    <Source source={row.feedback} />
                  </>
                ) : (
                  "Survey pending"
                )}
              </dd>
              <dt>Paid</dt>
              <dd>Pending decision</dd>
            </dl>
          </details>
        );
      })}
    </section>
  );
}
