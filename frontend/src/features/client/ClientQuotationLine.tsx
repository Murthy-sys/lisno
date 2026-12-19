import { savedEstimateLinePayablePaise, PmcPaymentLine } from "../estimates/estimatePmcPaymentPresentation";
import { parseScaledQuantity } from "../../../../shared/knowledge/knowledgeSlabRate";
import { calculateDimensionQuantity } from "../../../../shared/estimation/estimateDimensions";
import { clientEstimateDescription } from "../../../../shared/estimation/estimateClientDescription";
import { estimatePriceIncludingGst } from "../../../../shared/estimation/estimateGstPresentation";
import { EstimateLineTierDetails } from "../estimates/EstimateLineTierDetails";
import { EstimateLineActions, EstimateLineChoice, EstimateLineLayout } from "../estimates/EstimateLineRow";
import { EstimateDimensionsFields } from "../leads/EstimateDimensionsFields";
import { EstimatePricingModeControl } from "../estimates/EstimatePricingModeControl";
import { quotationItemChoices, quotationPricePending, type QuotationItemDraft } from "./clientQuotationDraft";
import type { QuotationLine } from "./quotationApi";
import { hasGovernedInHousePrice, lineAggregatePrice } from "../estimates/estimateAggregatePresentation";

/** The shared Sales row, driven only by the scoped quotation response and commands. */
export function ClientQuotationLine({ item, currentLine, selected, disabled, useRecordedPmcRate = false, grouped, canChangePricingMode, onTogglePmc, onChange, money }: {
  item: QuotationItemDraft;
  currentLine: QuotationLine;
  selected: boolean;
  disabled: boolean;
  useRecordedPmcRate?: boolean;
  grouped: boolean;
  canChangePricingMode: boolean;
  onTogglePmc: () => void;
  onChange: (update: Partial<QuotationItemDraft>) => void;
  money: (paise: number | null) => string;
}) {
  const line = item.line;
  const { name } = clientEstimateDescription(currentLine);
  const label = `${name} in ${currentLine.roomName}`;
  const unavailable = !currentLine.source;
  const blocked = disabled || unavailable || grouped || Boolean(currentLine.roomMismatch && !currentLine.included);
  const fieldsDisabled = blocked || !selected || Boolean(currentLine.roomMismatch);
  const choices = quotationItemChoices({ ...item, line: { ...item.line, pricingMode: currentLine.pricingMode, choices: currentLine.choices, pricingModeChoices: currentLine.pricingModeChoices } });
  const choice = choices.find(option => option.modeTier === item.modeTier);
  const governed = hasGovernedInHousePrice(choice);
  const aggregate = choice ? lineAggregatePrice({ ...currentLine, pricingMode: item.pricingMode }, choice) : null;
  const components = governed ? undefined : choice?.inHouseComponents;
  const editableMode = canChangePricingMode && currentLine.classification === "special" &&
    Boolean(currentLine.pricingModeChoices?.length) && !unavailable;
  const modePricingUnavailable = Boolean(currentLine.pricingModeChoices?.length) && (!choice?.available || !choice.source);
  const quantity = Number(item.quantity);
  const measured = line.dimensionsMandatory ? calculateDimensionQuantity(line.dimensionRule, item.dimensions) : null;
  const schedule = item.pricingMode === "pmc" && choice?.available ? choice.vendorRateSchedule : undefined;
  const quantityForPrice = line.dimensionsMandatory ? String(measured?.quantity ?? "") : item.quantity;
  const pending = quotationPricePending(currentLine, item);
  const quantityPricePending = !pending && item.pricingMode !== "pmc" && (item.kind === "add" || Number(quantityForPrice) !== currentLine.quantity);
  let unitRatePaise = currentLine.priceReview === "approved" ? currentLine.ratePaise : choice?.ratePaise ?? null;
  if (useRecordedPmcRate && currentLine.pricingMode === "pmc" && item.kind === "update") {
    unitRatePaise = currentLine.ratePaise;
  } else if (schedule) {
    const quantityUnits = parseScaledQuantity(quantityForPrice, 18);
    const limitUnits = parseScaledQuantity(schedule.lowQuantityLimit, 18);
    unitRatePaise = quantityUnits.status !== "valid" ? null
      : limitUnits.status === "valid" ? (quantityUnits.scaledQuantity <= limitUnits.scaledQuantity ? schedule.lowQuantityRatePaise : schedule.standardRatePaise)
      : limitUnits.reason === "positive" ? schedule.standardRatePaise : null;
    if (unitRatePaise !== null && schedule.marginBps !== undefined) {
      unitRatePaise = Number((BigInt(unitRatePaise) * BigInt(schedule.marginBps) + 5000n) / 10000n);
    }
  }
  const unchangedSavedRate = item.kind === "update" && item.pricingMode === currentLine.pricingMode &&
    item.modeTier === currentLine.modeTier && (useRecordedPmcRate || quantity === currentLine.quantity && !line.dimensionsMandatory);
  const grossUnitRate = unchangedSavedRate && currentLine.taxInclusiveRatePaise !== undefined
    ? currentLine.taxInclusiveRatePaise : estimatePriceIncludingGst(unitRatePaise);
  const feeRate = item.pricingMode === "pmc" && (useRecordedPmcRate || currentLine.priceReview ? currentLine.pmcPaymentSplit?.version === 2 : schedule?.marginBps !== undefined);
  const rateLabel = feeRate ? "Lisno fee rate" : item.pricingMode === "pmc" && !useRecordedPmcRate ? "Vendor rate" : "Standard rate";
  const changeQuantity = (direction: -1 | 1) => {
    if (fieldsDisabled) return;
    const next = (Number.isFinite(quantity) ? quantity : 0) + direction;
    // Keep the entered precision when stepping; binary rounding must not create an invalid quantity.
    const [coefficient, exponent = "0"] = quantity.toString().split("e");
    const precision = Math.max(0, (coefficient?.split(".")[1]?.length ?? 0) - Number(exponent));
    if (next > 0 && Number.isFinite(next)) onChange({ quantity: String(Number(next.toFixed(Math.min(100, precision)))) });
  };
  return <EstimateLineLayout included={selected} label={`${name} ${currentLine.roomName}`} className="client-quotation__line"
    choice={<EstimateLineChoice name={name} unit={line.uomName} included={selected} disabled={blocked}
      accessibleLabel={`Include ${label}`} onToggle={included => onChange({ included })} />}
    type={selected ? <div className="configured-estimate-line__readonly"><span>Type</span><strong>{currentLine.classification === "standard" ? "Standard" : currentLine.classification === "special" ? "Special" : "Not recorded"}</strong></div> : null}
    pricing={selected ? <EstimatePricingModeControl mode={item.pricingMode} label={label} groupName={`client-line-pricing-mode-${line.id}`}
      editable={editableMode} disabled={fieldsDisabled} onTogglePmc={onTogglePmc}
      onChange={pricingMode => onChange({ pricingMode, components: [] })} /> : null}
    fields={<>
      {line.dimensionsMandatory
        ? <div className="configured-estimate-line__quantity configured-estimate-line__quantity--calculated"><span>Qty ({line.uomName})</span><output aria-label={`Quantity for ${label} ${line.uomName}`}>{measured?.quantity ?? "Pending"}</output></div>
        : <label className="configured-estimate-line__quantity"><span>Qty ({line.uomName})</span><span className="configured-estimate-line__stepper">
          <button type="button" aria-label={`Decrease quantity for ${label}`} disabled={fieldsDisabled || !Number.isFinite(quantity) || quantity <= 1} onClick={() => changeQuantity(-1)}>−</button>
          <input aria-label={`Quantity for ${label} ${line.uomName}`} type="number" inputMode="decimal" min="0" step="any" value={item.quantity} disabled={fieldsDisabled} onChange={event => onChange({ quantity: event.target.value })} />
          <button type="button" aria-label={`Increase quantity for ${label}`} disabled={fieldsDisabled} onClick={() => changeQuantity(1)}>+</button>
        </span></label>}
      <div className="configured-estimate-line__rate client-quotation__price"><span>{governed ? "Price incl. GST" : `${rateLabel} incl. GST (₹/${line.uomName})`}</span><output className={components ? "client-quotation__component-rate" : undefined} aria-label={`Configured price including GST for ${label}`}>{pending ? "To be confirmed" : quantityPricePending ? "After save" : governed ? money(estimatePriceIncludingGst(aggregate?.totalPaise)) : components ? "From components" : money(grossUnitRate)}</output></div>
      <div className="configured-estimate-line__amount"><span>{item.kind === "update" ? "Saved amount" : "Amount"} incl. GST</span><output aria-label={`${item.kind === "update" ? "Saved amount" : "Amount"} including GST for ${label}`}>{pending ? "To be confirmed" : item.kind === "update" ? money(savedEstimateLinePayablePaise(currentLine)) : "After save"}</output></div>
      <EstimateLineActions name={label} disabled={blocked} included={selected} onToggle={() => onChange({ included: !selected })}
        {...(!line.dimensionsMandatory && selected && !fieldsDisabled ? { onResetQuantity: () => onChange({ quantity: "1" }) } : {})} />
    </>}>
    {selected && !pending ? <PmcPaymentLine value={currentLine.pmcPaymentSplit} /> : null}
    {selected ? <EstimateLineTierDetails rowKey={line.id} label={label} tier={item.modeTier}
      description={unavailable ? null : choice?.description} details={undefined} /> : null}
    {currentLine.roomMismatch ? <p className="configured-estimate-line__message" role="status">Review this saved item. It no longer applies to {currentLine.roomName}.</p> : null}
    {unavailable ? <p className="configured-estimate-line__message" role="status">This saved item is unavailable in the current Configuration. Your team must review it before you can edit or remove it. Saved amounts are unchanged.</p> : null}
    {selected && line.dimensionsMandatory ? line.dimensionRule
      ? <EstimateDimensionsFields label={label} dimensions={item.dimensions} rule={line.dimensionRule} quantityUnit={line.uomName} disabled={fieldsDisabled} onChange={dimensions => onChange({ dimensions })} />
      : <p className="configured-estimate-line__message" role="status">Dimensions are unavailable until your team reviews the configured unit.</p> : null}
    {selected ? <>
      {modePricingUnavailable ? <p className="configured-estimate-line__message" role="status">{choice?.unavailableReason ?? "Price is unavailable for the selected mode and tier. Review the available options before saving."}</p> : null}
      {quantityPricePending ? <p className="configured-estimate-line__message" role="status">Save your changes to calculate the price for this quantity, including any configured low quantity impact.</p> : governed && item.modeTier !== currentLine.modeTier ? <p className="configured-estimate-line__message">The combined price is calculated for the saved quantity. Save your changes to update the amount.</p> : null}
      {components ? <fieldset className="client-quotation__components" aria-label={`Components for ${label}`} disabled={fieldsDisabled}><legend>In-house components</legend>{components.map(component => <label key={component.id}>
        <input type="checkbox" checked={item.components.includes(component.id)} disabled={fieldsDisabled || !component.available && !item.components.includes(component.id)} onChange={event => onChange({ components: event.target.checked ? [...item.components, component.id] : item.components.filter(id => id !== component.id) })} />
        <span className="client-quotation__component-copy"><span>{component.label}</span>{!component.available ? <span className="client-quotation__component-status">(unavailable)</span> : null}</span>
      </label>)}</fieldset> : null}
    </> : <p className="configured-estimate-line__classification-readonly client-quotation__line-status">{grouped || item.included !== line.included ? "Removed when you save." : item.kind === "add" ? "Select this item to add it to the room." : "Not included. Select it to restore the saved choices."}</p>}
  </EstimateLineLayout>;
}
