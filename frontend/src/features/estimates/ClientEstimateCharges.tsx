import { estimateGstLabel } from "../../../../shared/estimation/estimateGstPresentation";
import { estimateTotalsReconcile } from "../../../../shared/estimation/estimateTotalRounding";

interface SavedCharges {
  subtotal?: number;
  gst?: number;
  total?: number;
  subtotalPaise?: number;
  gstPaise?: number;
  totalPaise?: number | null;
  roundOffPaise?: number;
  pmcPaymentSummary?: { version: number };
  proposal?: { validUntil: string };
  provisionalValidUntil?: string;
  isIncomplete?: boolean;
}

const dateFormat = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
const readPaise = (paise: number | null | undefined, legacy?: number) =>
  paise === undefined && typeof legacy === "number" ? Math.round(legacy * 100) : paise;

/** Reuse saved charges, including aggregate tax on lines omitted from the customer view. */
export function ClientEstimateCharges({ value, money }: { value: SavedCharges; money: (paise: number) => string }) {
  if (value.isIncomplete) return null;
  const { roundOffPaise } = value;
  const subtotalPaise = readPaise(value.subtotalPaise, value.subtotal);
  const gstPaise = readPaise(value.gstPaise, value.gst);
  const totalPaise = readPaise(value.totalPaise, value.total);
  const reconciled = estimateTotalsReconcile({ subtotalPaise, gstPaise, totalPaise, roundOffPaise });
  const hasSavedTax = subtotalPaise !== undefined || gstPaise !== undefined;
  const expiry = value.proposal?.validUntil ?? value.provisionalValidUntil;
  const date = expiry ? new Date(`${expiry}T00:00:00+05:30`) : null;
  return <>
    {date && Number.isFinite(date.getTime()) ? <div><dt>{value.proposal ? "Valid until" : "Provisional expiry"}</dt><dd><time dateTime={expiry}>{dateFormat.format(date)}</time></dd></div> : null}
    {value.pmcPaymentSummary?.version !== 1 && <>
      {reconciled && subtotalPaise != null && gstPaise != null ? <>
        <div><dt>Subtotal before GST</dt><dd>{money(subtotalPaise)}</dd></div>
        <div><dt>{estimateGstLabel({ subtotalPaise, gstPaise })}</dt><dd>{money(gstPaise)}</dd></div>
      </> : null}
      {(reconciled || !hasSavedTax) && roundOffPaise && Number.isSafeInteger(roundOffPaise)
        ? <div><dt>Round off</dt><dd>{roundOffPaise < 0 ? "−" : "+"}{money(Math.abs(roundOffPaise))}</dd></div> : null}
    </>}
  </>;
}
