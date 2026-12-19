import { useEffect, useRef, useState } from "react";
import type { EstimateItemReview } from "../../../../backend/src/contracts/estimate-item-reviews";
import { Button } from "../../components/ui/Button";
import type { ConfiguredEstimateRoom, ConfiguredLineDraft } from "./configuredEstimate";
import { reviewError, temporaryPriceReview, useItemReviewCommand, type useEstimateItemReviews } from "./estimateItemReviewsApi";
import "./estimateItemReviews.css";

export interface MissingItemDraft {
  roomId: string;
  description?: string;
  query?: string;
  category?: string;
  quantity?: number;
  unit?: string;
}

const labels: Record<EstimateItemReview["status"], string> = {
  pending: "Pending review", waiting: "Waiting for catalogue", matched: "Matched", declined: "Declined",
  withdrawn: "Withdrawn", approved: "Approved", rejected: "Rejected", stale: "Needs fresh review"
};

interface ReviewPanelProps {
  reviews: ReturnType<typeof useEstimateItemReviews>;
  lines: readonly ConfiguredLineDraft[];
  rooms: readonly ConfiguredEstimateRoom[];
  editable: boolean;
  needsSave: boolean;
  missingDraft: MissingItemDraft | null;
  onMissingDraftChange: (draft: MissingItemDraft | null) => void;
  onMatch: (target: NonNullable<EstimateItemReview["match"]>, roomId: string) => boolean | void;
  onReviewLine: (roomId: string, mainLineId: string) => void;
}

function MissingRequestForm({ draft, rooms, disabled, busy, onChange, onSubmit }: {
  draft: MissingItemDraft; rooms: ReviewPanelProps["rooms"]; disabled: boolean; busy: boolean;
  onChange: ReviewPanelProps["onMissingDraftChange"]; onSubmit: () => void;
}) {
  const description = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const trigger = document.activeElement;
    const field = description.current;
    field?.focus();
    return () => {
      if (trigger instanceof HTMLElement && trigger.isConnected &&
          (document.activeElement === document.body || document.activeElement === field)) trigger.focus();
    };
  }, []);
  const room = rooms.find(option => option.id === draft.roomId);
  return <form aria-label="Request missing item" className="estimate-reviews__form" onSubmit={event => {
    event.preventDefault();
    if (room && draft.description?.trim() && !disabled && !busy) onSubmit();
  }}>
    <h3>Request missing item</h3>
    <p>The request stays outside the estimate total. You can add a matched item after review.</p>
    <fieldset disabled={busy} className="estimate-reviews__fields">
      <label>Room<select required value={room?.id ?? ""} onChange={event => onChange({ ...draft, roomId: event.target.value })}>
        {!room && <option value="">Original room unavailable. Select a room.</option>}
        {rooms.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
      </select></label>
      <label>Category<input maxLength={200} value={draft.category ?? ""} onChange={event => onChange({ ...draft, category: event.target.value })} /></label>
      <label>Search query<input maxLength={500} value={draft.query ?? ""} onChange={event => onChange({ ...draft, query: event.target.value })} /></label>
      <label className="estimate-reviews__wide">Requested work<textarea ref={description} required rows={2} maxLength={1000}
        value={draft.description ?? ""} onChange={event => onChange({ ...draft, description: event.target.value })} /></label>
      <label>Quantity (optional)<input type="number" min="0" max={Number.MAX_SAFE_INTEGER} step="any" inputMode="decimal" value={draft.quantity ?? ""}
        onChange={event => onChange({ ...draft, quantity: event.target.value === "" ? undefined : event.target.valueAsNumber })} /></label>
      <label>Unit (optional)<input maxLength={200} value={draft.unit ?? ""} onChange={event => onChange({ ...draft, unit: event.target.value })} /></label>
    </fieldset>
    {draft.quantity !== undefined && !(draft.quantity > 0) && <p role="alert">Enter a positive quantity or leave it blank.</p>}
    <div className="estimate-reviews__actions">
      <Button type="submit" disabled={disabled || !room || !draft.description?.trim() || (draft.quantity !== undefined && !(draft.quantity > 0))} busy={busy}>Send request</Button>
      <Button variant="quiet" disabled={busy} onClick={() => onChange(null)}>Cancel</Button>
    </div>
  </form>;
}

export function EstimateItemReviewPanel({ reviews, lines, rooms, editable, needsSave, missingDraft, onMissingDraftChange, onMatch, onReviewLine }: ReviewPanelProps) {
  const command = useItemReviewCommand();
  const [matchError, setMatchError] = useState("");
  const temporary = lines.filter(line => line.included && line.itemType === "temporary");
  const items = reviews.data?.items ?? [];
  const missing = items.filter(item => item.kind === "missing");
  const { estimateId, version } = reviews;
  const unsaved = needsSave || !estimateId;
  const disabled = !editable || unsaved || !reviews.data || command.isPending;
  if (!temporary.length && !missing.length && !missingDraft && !reviews.isError && !command.error) return null;

  function submitMissing() {
    if (!missingDraft || disabled) return;
    const { roomId, description, query, category, quantity, unit } = missingDraft;
    if (!description?.trim() || (quantity !== undefined && !(quantity > 0))) return;
    command.mutate({ action: "request", estimateId, input: { kind: "missing", expectedEstimateVersion: version, roomId,
      description: description.trim(), query: query?.trim() || undefined, category: category?.trim() || undefined,
      quantity, unit: unit?.trim() || undefined } }, { onSuccess: () => onMissingDraftChange(null) });
  }
  return <section aria-label="Estimate item reviews" className="estimate-reviews">
    <header className="estimate-reviews__actions">
      <h2>Estimate item reviews</h2>
      {estimateId && <Button variant="quiet" size="compact" disabled={reviews.isFetching || command.isPending}
        onClick={() => void reviews.refetch()}>Refresh reviews</Button>}
    </header>
    {reviews.isError && <p role="alert">{reviewError(reviews.error)}</p>}
    {reviews.isLoading && <p role="status">Checking current item reviews…</p>}
    {unsaved && (missingDraft || temporary.some(line => line.temporaryPricePending)) &&
      <p role="status">Save the estimate draft before requesting review. Your request details will be kept.</p>}
    {missingDraft && <MissingRequestForm draft={missingDraft} rooms={rooms} onChange={onMissingDraftChange}
      disabled={disabled} busy={command.isPending} onSubmit={submitMissing} />}
    {command.error && <p role="alert">{reviewError(command.error)}</p>}
    {matchError && <p role="alert">{matchError}</p>}
    {temporary.length > 0 && <h3>Temporary prices</h3>}
    {temporary.some(line => line.temporaryPricePending) && <p>Totals are incomplete until all included temporary prices are approved.</p>}
    {temporary.map(line => {
      const review = temporaryPriceReview(line, items);
      const status = review?.status === "approved" && line.temporaryPricePending ? "stale" : review?.status;
      return <article key={line.key}>
        <div>
          <strong>{line.roomName} · {line.mainLineName}</strong>
          <p>{status ? labels[status] : "Price approval required"}{review?.reason ? ` · ${review.reason}` : ""}</p>
          {line.tierPending && <p>Select a tier and save the draft before requesting approval.</p>}
        </div>
        <div className="estimate-reviews__actions">
          <Button variant="quiet" size="compact" onClick={() => onReviewLine(line.roomId, line.mainLineId)}>View item</Button>
          {editable && status !== "approved" && status !== "pending" && <Button size="compact"
            disabled={disabled || !line.persistedId || line.tierPending || line.sourceMissing || Boolean(line.roomMismatch)}
            onClick={() => line.persistedId && command.mutate({ action: "request", estimateId,
              input: { expectedEstimateVersion: version, kind: "price", lineId: line.persistedId } })}>Request price approval</Button>}
        </div>
      </article>;
    })}
    {missing.length > 0 && <h3>Missing items</h3>}
    {missing.map(item => {
      const match = item.status === "matched" ? item.match : undefined;
      const included = match && lines.some(line => line.included && item.roomId === line.roomId && match.mainLineId === line.mainLineId);
      const roomExists = rooms.some(room => room.id === item.roomId);
      const pending = item.status === "pending" || item.status === "waiting";
      return <article key={item.id}>
        <div>
          <strong>{item.roomName} · {item.description}</strong>
          <p>{[labels[item.status], item.category, [item.quantity, item.unit].filter(Boolean).join(" "), item.reason].filter(Boolean).join(" · ")}</p>
          {match && <p>Matched with {match.mainLineName}. {included ? "Already included." : !roomExists ? "The original room is unavailable." : ""}</p>}
        </div>
        <div className="estimate-reviews__actions">
          {editable && pending && <Button variant="secondary" size="compact" disabled={disabled} onClick={() =>
            command.mutate({ action: "withdraw", requestId: item.id, input: { expectedVersion: item.version } })}>Withdraw request</Button>}
          {editable && ["withdrawn", "declined", "stale"].includes(item.status) && <Button variant="secondary" size="compact" disabled={!!missingDraft || command.isPending}
            onClick={() => onMissingDraftChange({ roomId: item.roomId, description: item.description, category: item.category,
              query: item.query, unit: item.unit, quantity: item.quantity })}>Correct and request again</Button>}
          {match && included && <Button variant="quiet" size="compact" onClick={() => onReviewLine(item.roomId, match.mainLineId)}>View item</Button>}
          {editable && match && !included && roomExists && <Button size="compact" disabled={command.isPending} onClick={() => {
            setMatchError("");
            if (onMatch(match, item.roomId) === false) {
              setMatchError(`${match.mainLineName} could not be added to ${item.roomName}. Refresh available items and check the match.`);
            }
          }}>Add {match.mainLineName} to {item.roomName}</Button>}
        </div>
      </article>;
    })}
  </section>;
}
