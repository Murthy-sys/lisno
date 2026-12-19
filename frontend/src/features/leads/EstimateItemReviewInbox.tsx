import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import type { EstimateItemReview, ItemReviewDecision } from "../../../../backend/src/contracts/estimate-item-reviews";
import { isMainLineApplicableToRoom } from "../../../../shared/estimation/estimateRoomOptions";
import { useAuth } from "../../auth/AuthProvider";
import { Button } from "../../components/ui/Button";
import { configuredQuantityUnits } from "./configuredEstimate";
import { getEstimationCatalogue, type EstimationCatalogue } from "./estimationCatalogueApi";
import { isEstimationLinePriceVisible } from "./estimationCatalogueVisibility";
import { inboxPageSize, reviewError, useItemReviewCommand, useItemReviewInbox } from "./estimateItemReviewsApi";
import "./estimateItemReviews.css";

const currency = new Intl.NumberFormat("en-IN", { currency: "INR", style: "currency" });
const amount = (paise: number) => currency.format(paise / 100);

function PriceEvidence({ price }: { price: NonNullable<EstimateItemReview["price"]> }) {
  const pmc = price.pricingMode === "pmc";
  const dimensions = price.dimensions;
  return <>
    <p>Source revision {price.revisionId} · Version {price.sourceRevisionVersion} · Item version {price.sourceItemVersion}</p>
    <dl>
      <div><dt>Tier</dt><dd>{price.modeTier}</dd></div>
      <div><dt>Pricing method</dt><dd>{pmc ? "PMC" : price.pricingMode.replaceAll("_", " ")}</dd></div>
      {dimensions && <div><dt>Dimensions</dt><dd>{[dimensions.length, dimensions.width, dimensions.height].filter(Boolean).join(" × ")}</dd></div>}
      <div><dt>Source rate</dt><dd>{price.ratePaise === null ? "Calculated from components" : amount(price.ratePaise)}</dd></div>
      <div><dt>Adjustments</dt><dd>{amount(price.adjustmentPaise)}</dd></div>
      <div><dt>{pmc ? "Lisno fee" : "Calculated price"} before GST</dt><dd><strong>{amount(price.amountPaise)}</strong></dd></div>
      {price.vendorAmountPaise != null && <div><dt>Tentative vendor amount before GST</dt><dd>{amount(price.vendorAmountPaise)}</dd></div>}
    </dl>
  </>;
}

function matchChoices(catalogue: EstimationCatalogue, { roomTypeId, quantity, unit }: EstimateItemReview) {
  return catalogue.items.flatMap(basket => [
    ...(basket.directTemporaryItems ?? []).map(item => ({ item, group: basket.name })),
    ...basket.subBaskets.flatMap(sub => [...sub.mainLines, ...(sub.temporaryItems ?? [])]
      .map(item => ({ item, group: `${basket.name} / ${sub.name}` })))
  ]).filter(({ item }) => item.itemStatus === "active" && item.revisionStatus === "active" &&
    Boolean(item.name.trim() && item.revisionId && item.uom.id) && (!item.dimensionsMandatory || Boolean(item.dimensionRule)) &&
    (!unit || [item.uom.id, item.uom.code, item.uom.name].some(value => value.toLowerCase() === unit.toLowerCase())) &&
    (quantity == null || configuredQuantityUnits(quantity, item.uom.decimalScale, true) !== null) &&
    isMainLineApplicableToRoom(item.applicableRoomCategories, roomTypeId) && isEstimationLinePriceVisible(item))
    .map(({ item, group }) => ({ id: item.mainLineId, revisionId: item.revisionId,
      label: `${group} / ${item.name} · ${item.uom.name}${item.itemType === "temporary" ? " · Price approval required" : ""}` }));
}

function Decision({ item, actor, onDone }: { item: EstimateItemReview; actor: string; onDone: () => void }) {
  const mutation = useItemReviewCommand();
  const [reason, setReason] = useState("");
  const [selected, setSelected] = useState("");
  const [search, setSearch] = useState("");
  const missing = item.kind === "missing";
  const catalogue = useQuery({
    queryKey: ["estimate-item-review-matches", actor], enabled: missing, retry: false,
    queryFn: () => getEstimationCatalogue()
  });
  const choices = useMemo(() => catalogue.data && missing ? matchChoices(catalogue.data, item) : [],
    [catalogue.data, missing, item]);
  const filtered = choices.filter(choice => choice.label.toLowerCase().includes(search.trim().toLowerCase()));
  const source = filtered.find(choice => choice.id === selected);
  const unavailable = catalogue.isFetching || catalogue.isError;
  const decide = (decision: ItemReviewDecision["decision"]) => {
    if (mutation.isPending || (decision === "match" && (!source || unavailable))) return;
    mutation.mutate({ action: "decision", requestId: item.id, input: {
      expectedVersion: item.version, decision, reason: reason.trim() || undefined,
      mainLineId: decision === "match" ? source?.id : undefined
    } }, { onSuccess: onDone });
  };
  return <div className="estimate-reviews__decision">
    {!missing && (item.price ? <PriceEvidence price={item.price} /> : <p role="alert">Price unavailable. Refresh the review before approving.</p>)}
    {missing && <>
      {item.query && <p>Original search · {item.query}</p>}
      <div className="estimate-reviews__fields">
        <label>Find a catalogue item<input type="search" value={search} onChange={event => {
          setSearch(event.target.value); setSelected("");
        }} /></label>
        <label>Eligible item<select value={source?.id ?? ""} disabled={unavailable || !filtered.length || mutation.isPending}
          onChange={event => setSelected(event.target.value)}>
          <option value="">Select a match</option>
          {filtered.map(choice => <option key={choice.id} value={choice.id}>{choice.label}</option>)}
        </select></label>
      </div>
      {source && <p>Source {source.id} · Revision {source.revisionId}</p>}
      {catalogue.isFetching ? <p role="status">Loading eligible items…</p> : catalogue.isError ? <p role="alert">{reviewError(catalogue.error)}</p> :
        !filtered.length ? <p>No eligible match found. You can leave the request waiting for the catalogue.</p> : null}
      <Button size="compact" variant="quiet" disabled={catalogue.isFetching || mutation.isPending}
        onClick={() => { setSelected(""); void catalogue.refetch(); }}>Refresh available items</Button>
    </>}
    <label>Reason (required to {missing ? "decline" : "reject"})<textarea rows={2} maxLength={1000} value={reason}
      disabled={mutation.isPending} onChange={event => setReason(event.target.value)} /></label>
    {mutation.error && <p role="alert">{reviewError(mutation.error)}</p>}
    <div className="estimate-reviews__actions">
      {missing ? <>
        <Button disabled={!source || unavailable || mutation.isPending} onClick={() => decide("match")}>Return match to Sales</Button>
        {item.status !== "waiting" && <Button variant="secondary" disabled={mutation.isPending} onClick={() => decide("wait")}>Wait for catalogue</Button>}
      </> : <Button disabled={!item.price || mutation.isPending} onClick={() => decide("approve")}>Approve calculated price</Button>}
      <Button variant="destructive-outline" disabled={!reason.trim() || mutation.isPending}
        onClick={() => decide(missing ? "decline" : "reject")}>{missing ? "Decline request" : "Reject price"}</Button>
    </div>
  </div>;
}

export function EstimateItemReviewInbox() {
  const { user, reviewSession } = useAuth();
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState("");
  const [notice, setNotice] = useState("");
  const actor = user?.role === "super_admin" ? `${user.id}:${reviewSession?.id ?? ""}` : "";
  const inbox = useItemReviewInbox(actor, offset);
  if (!actor) return <p role="alert">You do not have access to estimate item reviews.</p>;
  const page = inbox.isError ? undefined : inbox.data;
  return <section className="estimate-reviews estimate-reviews--inbox" aria-label="Estimate item reviews">
    <header className="estimate-reviews__actions">
      <h1>Estimate item reviews{page ? ` (${page.total})` : ""}</h1>
      <Button size="compact" variant="secondary" disabled={inbox.isFetching} onClick={() => void inbox.refetch()}>Refresh reviews</Button>
    </header>
    {inbox.isLoading && <p role="status">Loading item reviews…</p>}
    {inbox.isError && <p role="alert">{reviewError(inbox.error)}</p>}
    {notice && <p role="status">{notice}</p>}
    {page && !page.items.length && <p>No open reviews on this page.</p>}
    {page?.items.map(item => <article key={item.id}>
      <div>
        <h2>{item.roomName} · {item.description}</h2>
        <p>{[item.kind === "price" ? "Temporary price" : "Missing item", item.status === "stale" ? "Needs fresh review" : item.status === "waiting" ? "Waiting for catalogue" : "Pending review",
          item.category, [item.quantity, item.unit].filter(Boolean).join(" ")].filter(Boolean).join(" · ")}</p>
        <p>Estimate {item.estimateId} · Version {item.estimateVersion}</p>
        {item.reason && <p>{item.reason}</p>}
      </div>
      {item.status !== "stale" && <Button variant="secondary" size="compact" aria-expanded={open === item.id}
        onClick={() => { setOpen(open === item.id ? "" : item.id); setNotice(""); }}>{open === item.id ? "Close review" : "Review"}</Button>}
      {item.status !== "stale" && open === item.id && <Decision key={item.version} actor={actor} item={item} onDone={() => {
        setOpen(""); setNotice(`Review recorded for ${item.description} in ${item.roomName}.`);
      }} />}
    </article>)}
    {page && (offset > 0 || page.total > inboxPageSize) && <nav aria-label="Review pages" className="estimate-reviews__actions">
      <Button variant="secondary" disabled={!offset} onClick={() => { setOpen(""); setOffset(offset - inboxPageSize); }}>Previous</Button>
      <span>Page {offset / inboxPageSize + 1}</span>
      <Button variant="secondary" disabled={offset + inboxPageSize >= page.total} onClick={() => { setOpen(""); setOffset(offset + inboxPageSize); }}>Next</Button>
    </nav>}
  </section>;
}
