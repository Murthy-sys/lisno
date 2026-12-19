import { useId, useState } from "react";
import type { PlanFurniture } from "../../../../backend/src/contracts/plan-furniture";
import { Button } from "../../components/ui/Button";
import type { MissingItemDraft } from "./EstimateItemReviewPanel";
import { furnitureLabels, type PlanFurnitureKind } from "./planFurniture";
import "./planFurnitureRows.css";

interface Props {
  room: { id: string; label: string };
  items: PlanFurniture["items"];
  disabled: boolean;
  requestDisabled: boolean;
  onChange: (kind: PlanFurnitureKind, quantity: number) => void;
  onRequest: (draft: MissingItemDraft) => void;
}

type RowProps = Omit<Props, "items"> & { item: Props["items"][number] };

function FurnitureRow({ room, item, disabled, requestDisabled, onChange, onRequest }: RowProps) {
  const { kind, quantity, detected } = item;
  const name = furnitureLabels[kind];
  const label = name + " in " + room.label;
  const errorId = useId();
  // An unfinished edit stays in this input. Only whole piece counts reach the draft.
  const [invalid, setInvalid] = useState<string | null>(null);
  const restore = quantity !== detected;
  return <li>
    <div className="plan-furniture__item">
      <strong>{name}</strong>
      <small>{quantity === 0 ? "Removed · " : ""}{detected} detected</small>
    </div>
    <label>Qty (pieces)
      <input type="number" min={0} max={99} step={1} inputMode="numeric" disabled={disabled}
        aria-label={"Quantity (pieces) for " + label} aria-invalid={invalid !== null}
        aria-describedby={invalid !== null ? errorId : undefined} value={invalid ?? quantity}
        onChange={event => {
          const value = event.currentTarget.value;
          if (!/^(0|[1-9]\d?)$/.test(value)) {
            setInvalid(value);
            return;
          }
          setInvalid(null);
          onChange(kind, Number(value));
        }}
        onBlur={() => setInvalid(null)} />
    </label>
    <div className="plan-furniture__actions">
      <Button variant="quiet" size="compact" disabled={disabled}
        aria-label={(restore ? "Restore detected quantity for " : "Remove ") + label}
        onClick={() => onChange(kind, restore ? detected : 0)}>
        {restore ? "Restore " + detected : "Remove"}
      </Button>
      <Button variant="secondary" size="compact"
        disabled={disabled || requestDisabled || quantity === 0 || invalid !== null}
        aria-label={"Draft request for " + label}
        onClick={() => onRequest({ roomId: room.id, category: "Furniture", description: name, query: name, quantity, unit: "Nos" })}>
        Draft request
      </Button>
    </div>
    {invalid !== null && <p id={errorId} role="alert">Enter 1 to 99 whole pieces, or 0 to remove.</p>}
  </li>;
}

export function PlanFurnitureRows({ items, ...props }: Props) {
  const headingId = useId();
  if (!items.length) return null;
  return <section className="plan-furniture" aria-labelledby={headingId}>
    <header>
      <h2 id={headingId}>Furniture from floor plan</h2>
      <p>Unpriced items are excluded from the total. Enter 0 to remove.</p>
    </header>
    <ul>{items.map(item => <FurnitureRow key={props.room.id + ":" + item.kind} item={item} {...props} />)}</ul>
  </section>;
}
