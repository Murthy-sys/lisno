import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import type { MaterialVendorPrice, MaterialVendorPriceUpsert } from "../../../../shared/knowledge/materialVendorPricing";
import { ApiError } from "../../api/client";
import type { ProcurementVendorReference } from "../../api/types";
import { useAuth } from "../../auth/AuthProvider";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { Field, Input, Select } from "../../components/ui/Field";
import { InlineMessage } from "../../components/ui/InlineMessage";
import { formatKnowledgeMoney, formatPaiseForRupeeInput, parseRupeeInputToPaise } from "../ai-estimator-knowledge/knowledgePresentation";
import type { KnowledgeMaterialItem } from "../ai-estimator-knowledge/knowledgeTypes";
import { ProcurementVendorField } from "./ProcurementVendorField";
import { procurementBasketKeys } from "./procurementBasketApi";
import { procurementMaterialApi, procurementMaterialKeys } from "./procurementMaterialConfigurationApi";

const dateToday = () => new Date().toISOString().slice(0, 10);
const ignoreVendorState = () => {};
function dayAfter(date: string) {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return Number.isNaN(next.getTime()) ? undefined : next.toISOString().slice(0, 10);
}

interface Props {
  mainLineId: string;
  item: KnowledgeMaterialItem;
  disabled: boolean;
}

export function ProcurementMaterialVendorPrices({ mainLineId, item, disabled }: Props) {
  const { user } = useAuth();
  const client = useQueryClient();
  const queryKey = [...procurementMaterialKeys.vendorPrices(mainLineId, item.id), user?.id, user?.role];
  const prices = useQuery({ queryKey, queryFn: () => procurementMaterialApi.vendorPrices(mainLineId, item.id) });
  const [editor, setEditor] = useState<"new" | MaterialVendorPrice | null>(null);

  async function save(command: MaterialVendorPriceUpsert) {
    const saved = await procurementMaterialApi.saveVendorPrice(mainLineId, item.id, command);
    client.setQueryData(queryKey, saved);
    await Promise.all([
      client.invalidateQueries({ queryKey: procurementMaterialKeys.vendorPrices(mainLineId, item.id) }),
      client.invalidateQueries({ queryKey: procurementBasketKeys.details() })
    ]);
  }

  const today = dateToday();
  const canAdd = Boolean(item.packQuantity) && !disabled && prices.isSuccess;
  return <section className="knowledge-material-row-settings" aria-label="Vendor prices">
    <h4>Vendor prices</h4>
    {prices.isPending && <p role="status">Loading vendor prices…</p>}
    {prices.isError && <InlineMessage tone="error" role="alert">
      {prices.error instanceof ApiError && prices.error.status === 403 ? "You do not have access to these vendor prices." : <>Could not load vendor prices. <Button variant="quiet" onClick={() => void prices.refetch()}>Retry</Button></>}
    </InlineMessage>}
    {prices.isSuccess && (prices.data.items.length ? <ul>{prices.data.items.map(rate => {
      const expired = rate.effectiveTo !== null && rate.effectiveTo <= today;
      const basisLabel = rate.basis === "per_unit" ? `per ${rate.priceUnit}` :
        rate.packQuantity ? `per pack of ${rate.packQuantity.quantity} ${rate.packQuantity.unit}` : "per pack";
      return <li key={rate.id}><strong>{rate.vendorName}</strong> · {formatKnowledgeMoney(rate.pricePaise)} {basisLabel} · {rate.effectiveFrom}
        {rate.effectiveTo ? ` to ${rate.effectiveTo} (exclusive)` : " onward"}
        {expired ? " · Expired" :
          <Button variant="quiet" size="compact" disabled={disabled} aria-label={`Edit price for ${rate.vendorName} starting ${rate.effectiveFrom}`} onClick={() => setEditor(rate)}>Edit price</Button>}
      </li>;
    })}</ul> : <p>No vendor prices saved.</p>)}
    {!item.packQuantity && <p>Save a structured pack quantity and unit before adding a vendor price.</p>}
    <Button variant="secondary" size="compact" disabled={!canAdd} onClick={() => setEditor("new")}>Add vendor price</Button>
    {editor && <VendorPriceDialog price={editor === "new" ? undefined : editor} item={item} disabled={disabled} onSave={save}
      onReload={() => { setEditor(null); void prices.refetch(); }} onClose={() => setEditor(null)} />}
  </section>;
}

function VendorPriceDialog({ price, item, disabled, onSave, onReload, onClose }: {
  price?: MaterialVendorPrice;
  item: KnowledgeMaterialItem;
  disabled: boolean;
  onSave: (command: MaterialVendorPriceUpsert) => Promise<void>;
  onReload: () => void;
  onClose: () => void;
}) {
  const id = useId();
  const today = dateToday();
  const current = Boolean(price && price.effectiveFrom <= today);
  const pack = current ? price?.packQuantity : item.packQuantity;
  const materialUnit = current ? price?.priceUnit : item.packQuantity?.unit;
  const [vendor, setVendor] = useState<ProcurementVendorReference | null>(null);
  const [amount, setAmount] = useState(price ? formatPaiseForRupeeInput(price.pricePaise) : "");
  const [basis, setBasis] = useState<MaterialVendorPriceUpsert["basis"] | "">(price?.basis ?? "");
  const [from, setFrom] = useState(price?.effectiveFrom ?? "");
  const [to, setTo] = useState(price?.effectiveTo ?? "");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const mutation = useMutation({ mutationFn: onSave, onSuccess: onClose });
  const conflict = mutation.error instanceof ApiError && mutation.error.status === 409;
  const blocked = disabled || mutation.isPending || conflict || confirmDiscard;
  const dirty = Boolean(vendor) || amount !== (price ? formatPaiseForRupeeInput(price.pricePaise) : "") ||
    basis !== (price?.basis ?? "") || from !== (price?.effectiveFrom ?? "") || to !== (price?.effectiveTo ?? "");

  function close() {
    if (dirty) setConfirmDiscard(true);
    else onClose();
  }
  function save() {
    if (blocked) return;
    const vendorId = price?.vendorId ?? vendor?.id;
    const parsed = parseRupeeInputToPaise(amount);
    if (!vendorId || parsed.status !== "valid" || !basis || !from) {
      setValidationError("Choose a vendor, enter the price in rupees, and set its basis and start date.");
      return;
    }
    if ((!current && from < today) || (to && (to <= from || (current && to <= today))) || (current && !to)) {
      setValidationError(current ? "Choose an end date after today." : "Choose a start date from today and an end date after the start date.");
      return;
    }
    setValidationError(null);
    mutation.mutate({
      ...(price ? { id: price.id } : {}), expectedVersion: price?.version ?? 0, vendorId,
      pricePaise: parsed.paise, basis, effectiveFrom: from, effectiveTo: to || null
    });
  }

  return <Dialog title={price ? "Edit vendor price" : "Add vendor price"} eyebrow="Material Configuration" busy={mutation.isPending} onClose={close}>
    <div className="ui-dialog__body knowledge-material-specifications">
      {price ? <p>Vendor: {price.vendorName}</p> :
        <fieldset disabled={blocked} className="knowledge-material-choice"><ProcurementVendorField variant="active-select" required value={vendor}
          onChange={setVendor} onBusyChange={ignoreVendorState} onUnresolvedChange={ignoreVendorState} /></fieldset>}
      {current && <p>Set the end date for this current price. Add a new entry for the next price.</p>}
      <div className="knowledge-material-grid">
        <Field id={`${id}-amount`} label="Price (₹ before GST)" required>{props => <Input {...props} inputMode="decimal" value={amount}
          disabled={blocked || current} onChange={event => setAmount(event.target.value)} />}</Field>
        <Field id={`${id}-basis`} label="Price basis" required>{props => <Select {...props} value={basis} disabled={blocked || current}
          onChange={event => setBasis(event.target.value as typeof basis)}>
          <option value="">Select price basis</option>
          <option value="per_pack">Per pack{pack ? ` (${pack.quantity} ${pack.unit})` : ""}</option>
          <option value="per_unit">Per {materialUnit ?? "unit"}</option>
        </Select>}</Field>
        <Field id={`${id}-from`} label="Effective from" required>{props => <Input {...props} type="date" min={today} value={from}
          disabled={blocked || current} onChange={event => setFrom(event.target.value)} />}</Field>
        <Field id={`${id}-to`} label="Effective until" required={current} hint="The price ends before this date.">{props => <Input {...props} type="date"
          min={dayAfter(current ? today : from || today)} value={to} disabled={blocked} onChange={event => setTo(event.target.value)} />}</Field>
      </div>
      {validationError && <InlineMessage tone="error" role="alert">{validationError}</InlineMessage>}
      {mutation.error && <InlineMessage tone="error" role="alert">
        {mutation.error.message} {conflict && <Button variant="quiet" onClick={onReload}>Discard and reload prices</Button>}
      </InlineMessage>}
      {confirmDiscard && <InlineMessage tone="warning" role="alert">Discard unsaved price changes?
        <div className="knowledge-material-actions"><Button variant="quiet" onClick={() => setConfirmDiscard(false)}>Keep editing</Button>
          <Button variant="secondary" onClick={onClose}>Discard changes</Button></div>
      </InlineMessage>}
    </div>
    <div className="ui-dialog__actions"><Button variant="quiet" disabled={mutation.isPending} onClick={close}>Close</Button>
      <Button disabled={blocked || !dirty} busy={mutation.isPending} onClick={save}>Save vendor price</Button></div>
  </Dialog>;
}
