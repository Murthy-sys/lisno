import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useAuth } from "../../auth/AuthProvider";
import { getSalesBenchmarks, salesBenchmarkKeys } from "./salesBenchmarksApi";
import { lostReasonLabel, stageLabel } from "./salesBenchmarksPresentation";

export function SalesLossAlerts() {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: [...salesBenchmarkKeys.figures(), user?.id],
    queryFn: ({ signal }) => getSalesBenchmarks(signal),
    enabled: user?.role === "super_admin",
    retry: false
  });
  if (query.isError) return <p role="status">Loss patterns unavailable. <button type="button" onClick={() => void query.refetch()}>Retry</button></p>;
  if (!query.data?.lostReasonFlags?.length) return null;
  return <section aria-label="Recurring sales losses">
    <h2>Recurring sales losses</h2>
    <ul>{query.data.lostReasonFlags.map(flag => (
      <li key={flag.stage + flag.lostReason}>
        <strong>{stageLabel(flag.stage)}</strong> · {lostReasonLabel(flag.lostReason)} ({flag.count} losses)
      </li>
    ))}</ul>
    <Link to="/admin/sales-benchmarks">Review Sales benchmarks</Link>
  </section>;
}
