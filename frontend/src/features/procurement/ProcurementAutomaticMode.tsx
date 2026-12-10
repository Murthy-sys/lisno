import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { previewPurchaseOrderMode, purchaseOrderKeys, savePurchaseOrderModeDecision,
  type PurchaseOrderModeDecision } from "./purchaseOrderApi";
import { procurementBasketKeys, type BasketEstimateSource, type ProcurementBasketLine } from "./procurementBasketApi";
import { procurementError, procurementRequestKey } from "./procurementPresentation";

export interface LocalModeRefresh {
  id: string;
  beforeDigest: string | null;
  afterDigest: string | null;
  beforeLines: ProcurementBasketLine[];
}
export interface AutomaticModeLifecycle {
  begin: (id: string, sourceLineItemKey: string) => boolean;
  finish: (id: string, decision?: PurchaseOrderModeDecision) => void;
  refreshFailed: (id: string, retry: () => Promise<void>) => void;
}

class ModeValidationError extends Error {}

/** Ordinary changes save automatically; exceptional Configuration recovery uses the existing reviewed flow. */
export function ProcurementAutomaticMode({ projectId, basketId, source, line, frozen, lifecycle }: {
  projectId: string; basketId: string; source: BasketEstimateSource; line: ProcurementBasketLine;
  frozen: boolean; lifecycle?: AutomaticModeLifecycle;
}) {
  const client = useQueryClient();
  const id = useId();
  const saved = line.mode?.decision;
  const policy = line.mode?.executionPolicy;
  const savedMode = saved?.mode && policy?.allowedModes.includes(saved.mode) ? saved.mode : null;
  const [selection, setSelection] = useState(savedMode);
  const [phase, setPhase] = useState<"saving" | "refreshing" | "refresh_failed" | null>(null);
  const [error, setError] = useState("");
  const container = useRef<HTMLDivElement>(null);
  const restoreRadioFocus = useRef(false);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  const attempt = useRef<{ signature: string; key: string } | null>(null);
  const outcome = useRef<{ id: string; decision?: PurchaseOrderModeDecision; error: string } | null>(null);
  const sourceSignature = JSON.stringify([source, line.sourceLineItemKey, line.approvedQuantity,
    line.mode?.revision, line.mode?.integrity, saved?.id, saved?.version, saved?.mode, policy, line.projectRate]);
  const currentSource = useRef(sourceSignature);
  currentSource.current = sourceSignature;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { if (!inFlight.current) setSelection(savedMode); }, [savedMode, sourceSignature]);
  useEffect(() => {
    if (phase || frozen || !restoreRadioFocus.current) return;
    restoreRadioFocus.current = false;
    const activeElement = document.activeElement;
    const checked = container.current?.querySelector<HTMLInputElement>('input[type="radio"]:checked');
    if (checked && !checked.matches(":disabled") &&
      (activeElement === document.body || activeElement instanceof HTMLElement && activeElement.matches(":disabled")))
      checked.focus({ preventScroll: true });
  }, [phase, frozen, selection]);
  const available = line.mode?.availability ?? line.mode?.options.map(option => ({ ...option, available: true, issues: [] })) ?? [];

  async function refresh() {
    const result = outcome.current;
    if (!result) return;
    if (mounted.current) setPhase("refreshing");
    try {
      const options = { throwOnError: true, cancelRefetch: true };
      await Promise.all([
        client.invalidateQueries({ queryKey: procurementBasketKeys.list(projectId) }, options),
        client.invalidateQueries({ queryKey: procurementBasketKeys.detail(projectId, basketId) }, options),
        client.invalidateQueries({ queryKey: purchaseOrderKeys.preparation(projectId) }, options),
        client.invalidateQueries({ predicate: query => query.queryKey[0] === "procurement" &&
          query.queryKey[2] === projectId && query.queryKey[3] === basketId &&
          ["basket-enquiries", "basket-enquiry", "basket-comparison", "basket-award", "basket-monitor", "basket-invitation-preview", "basket-vendors", "basket-vendor-suggestions"].includes(String(query.queryKey[1])) }, options)
      ]);
      // A failed/ambiguous write is reconciled by reading, never by blindly issuing another mutation.
      lifecycle?.finish(result.id, result.decision);
      if (!mounted.current) return;
      inFlight.current = false;
      setPhase(null);
      setError(result.error);
      if (result.decision) attempt.current = null;
      const latest = client.getQueryData<{ lines: ProcurementBasketLine[] }>(procurementBasketKeys.detail(projectId, basketId));
      const latestLine = latest?.lines.find(item => item.sourceLineItemKey === line.sourceLineItemKey);
      setSelection(latestLine ? latestLine.mode?.decision?.mode ?? null : savedMode);
    } catch (cause) {
      lifecycle?.refreshFailed(result.id, refresh);
      if (!mounted.current) return;
      setPhase("refresh_failed");
      setError(`${result.error ? `${result.error} ` : ""}${procurementError(cause, "Current pricing could not be refreshed.")} Refresh current pricing before continuing.`);
    }
  }

  async function select(mode: "sub_vendor" | "in_house") {
    if (frozen || inFlight.current || mode === savedMode || !policy?.allowedModes.includes(mode) || !available.find(option => option.key === mode)?.available) return;
    const signature = JSON.stringify([sourceSignature, mode]);
    if (attempt.current?.signature !== signature) attempt.current = { signature, key: procurementRequestKey() };
    const operationId = attempt.current.key;
    if (lifecycle && !lifecycle.begin(operationId, line.sourceLineItemKey)) return;
    restoreRadioFocus.current = document.activeElement instanceof HTMLInputElement && Boolean(container.current?.contains(document.activeElement));
    inFlight.current = true;
    setSelection(mode); setPhase("saving"); setError("");
    let decision: PurchaseOrderModeDecision | undefined;
    let failure = "";
    try {
      const preview = await previewPurchaseOrderMode(projectId, { estimateSource: source,
        sourceLineItemKey: line.sourceLineItemKey, expectedVersion: saved?.version ?? 0, mode,
        quantity: line.approvedQuantity, discountBps: saved?.discountBps ?? 0, markupBasis: saved?.markupBasis ?? "starting" });
      if (!mounted.current || currentSource.current !== sourceSignature) throw new ModeValidationError("The approved source changed while calculating. Review the refreshed choice.");
      if (!preview.preview || preview.issues.length || preview.preview.mode !== mode ||
        Number(preview.preview.quantity) !== Number(line.approvedQuantity))
        throw new ModeValidationError(preview.issues.map(issue => issue.message).join(" ") || "The calculation does not match the selected mode and approved quantity.");
      decision = await savePurchaseOrderModeDecision(projectId, { sourceLineItemKey: line.sourceLineItemKey,
        expectedVersion: saved?.version ?? 0, expectedEstimateSource: source,
        expectedRevisionDigest: line.mode?.revision?.contentDigest, idempotencyKey: operationId,
        mode, quantity: line.approvedQuantity, discountBps: saved?.discountBps ?? 0, markupBasis: saved?.markupBasis ?? "starting" });
    } catch (cause) {
      failure = cause instanceof ModeValidationError ? cause.message : procurementError(cause, "The mode change was not confirmed. Current pricing will be checked before you retry.");
      if (mounted.current) setSelection(savedMode);
    }
    outcome.current = { id: operationId, decision, error: failure };
    await refresh();
  }

  return <div ref={container} className="procurement-basket__automatic-mode" aria-busy={phase !== null}>
    <fieldset disabled={frozen || phase !== null}><legend>Execution source for {line.mainLineName}</legend>
      {(["sub_vendor", "in_house"] as const).map(mode => {
        const option = available.find(item => item.key === mode);
        const enabled = policy?.allowedModes.includes(mode) && option?.available;
        const reason = !enabled ? option?.issues.map(issue => issue.message).join(" ") || "Current Configuration is unavailable for this execution source." : null;
        return <div key={mode}><label><input type="radio" name={`${id}-execution-source`} checked={selection === mode}
          disabled={!enabled} aria-describedby={reason ? `${id}-${mode}-issue` : undefined}
          onChange={() => { void select(mode); }} /> {mode === "sub_vendor" ? "Sub-vendor" : "In-house"}</label>
          {reason ? <p id={`${id}-${mode}-issue`} className="procurement-basket__mode-issue">{reason}</p> : null}</div>;
      })}
    </fieldset>
    {phase ? <p role="status">{phase === "saving" ? "Calculating and saving…" : phase === "refreshing" ? "Refreshing bidding prices…" : "Pricing refresh is required."}</p> : null}
    {error ? <p role="alert" className="procurement-basket__error">{error}</p> : null}
    {phase === "refresh_failed" && !lifecycle ? <button type="button" onClick={() => { void refresh(); }}>Refresh current pricing</button> : null}
  </div>;
}
