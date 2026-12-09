import type { WorkOrderIssueReadiness } from "../../api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import type { AutomaticModeLifecycle, LocalModeRefresh } from "./ProcurementAutomaticMode";

import { PageState } from "../../components/ui/PageState";
import { ProcurementBasketEnquiry } from "./ProcurementBasketEnquiry";
import { ProcurementBasketScopePanel } from "./ProcurementBasketScopePanel";
import { getProcurementBasket, procurementBasketKeys, type ProcurementBasketSummary, type ProcurementBasketDetail } from "./procurementBasketApi";
import { procurementError } from "./procurementPresentation";

export function ProcurementBasketDetailView({ projectId, projectName, basket, frozen, issueReadiness }: {
  issueReadiness?: WorkOrderIssueReadiness;
  projectId: string;
  projectName: string;
  basket: ProcurementBasketSummary;
  frozen: boolean;
}) {
  const client = useQueryClient();
  const active = useRef<{ id: string; lineKey: string; before: ProcurementBasketDetail } | null>(null);
  const [retryRefresh, setRetryRefresh] = useState<(() => Promise<void>) | null>(null);
  const [pendingLine, setPendingLine] = useState<string | null>(null);
  const [localModeRefresh, setLocalModeRefresh] = useState<LocalModeRefresh | null>(null);
  const detail = useQuery({ queryKey: procurementBasketKeys.detail(projectId, basket.id), queryFn: ({ signal }) => getProcurementBasket(projectId, basket.id, signal),
    refetchOnMount: "always", refetchOnWindowFocus: "always" });
  if (detail.isPending) return <PageState state="loading" message={`Loading ${basket.name}…`} />;
  if (detail.isError && !detail.data) return <PageState state="error" message={procurementError(detail.error, "This basket could not be loaded.")} action={{ label: "Try again", onAction: () => void detail.refetch() }} />;
  const current = detail.data!;
  const busy = frozen || detail.isFetching || detail.isError || pendingLine !== null;
  const lifecycle: AutomaticModeLifecycle = {
    begin: (id, lineKey) => {
      if (active.current || busy) return false;
      active.current = { id, lineKey, before: current };
      setRetryRefresh(null);
      setPendingLine(lineKey);
      return true;
    },
    finish: (id, decision) => {
      const operation = active.current;
      if (!operation || operation.id !== id) return;
      const after = client.getQueryData<ProcurementBasketDetail>(procurementBasketKeys.detail(projectId, basket.id));
      const changedLine = after?.lines.find(line => line.sourceLineItemKey === operation.lineKey);
      // Only our exact saved result may rebase an untouched BOQ. Other source/configuration changes remain conflicts.
      const unchangedBasis = (value: ProcurementBasketDetail) => JSON.stringify([value.estimateSource, value.preparationSource,
        value.lines.map(line => [line.sourceLineItemKey, line.mainLineId, line.approvedQuantity, line.included,
          line.mode?.revision, line.mode?.integrity, line.mode?.uom, line.mode?.executionPolicy, line.approvedUnit, line.projectRate, line.sourceLineItemKey === operation.lineKey ? null : line.mode?.decision])]);
      if (decision && after && changedLine?.mode?.decision?.id === decision.id &&
        changedLine.mode.decision.version === decision.version && changedLine.mode.decision.mode === decision.mode &&
        unchangedBasis(operation.before) === unchangedBasis(after))
        setLocalModeRefresh({ id, beforeDigest: operation.before.preparationDigest, afterDigest: after.preparationDigest, beforeLines: operation.before.lines });
      active.current = null;
      setPendingLine(null);
      setRetryRefresh(null);
    },
    refreshFailed: (id, retry) => {
      if (active.current?.id === id) setRetryRefresh(() => retry);
    }
  };

  return <div className="procurement-basket__detail">
    {busy ? <p className="procurement-basket__stale" role="status">Refreshing approved source. Changes are paused until it is current.</p> : null}
    {retryRefresh ? <button type="button" onClick={() => { setRetryRefresh(null); void retryRefresh(); }}>Refresh current pricing</button> : null}
    {detail.isError ? <p role="alert">Current basket pricing could not be refreshed.</p> : null}
    <ProcurementBasketScopePanel projectId={projectId} projectName={projectName} basket={current} frozen={busy} pendingLine={pendingLine} lifecycle={lifecycle} />
    <ProcurementBasketEnquiry projectId={projectId} projectName={projectName} basket={current} frozen={busy} localModeRefresh={localModeRefresh} issueReadiness={issueReadiness} />
  </div>;
}
